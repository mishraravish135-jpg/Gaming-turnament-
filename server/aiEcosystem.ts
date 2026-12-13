import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { AUTHORIZED_OWNER_EMAIL } from './auth.ts';
import {
  addAuditLog,
  generateId,
  loadEmergencyShutdownState,
  loadTombstones,
  saveDb,
} from './db.ts';
import {
  buildDeterministicHealthReport,
} from './gemini.ts';
import {
  appendAiLog,
  raiseAiAlert,
  sanitizeLogText,
} from './aiTelemetry.ts';
import {
  getOwnerAliasPolicy,
  inspectSystemIntegrity,
  inspectVaultHealth,
  isRuntimeAuthorizedOwnerEmail,
  purgeExpiredBlocks,
  verifyAuditChain,
} from './security.ts';
import {
  ALL_DEPARTMENT_IDS,
  evaluateAiExecutionGate,
  getAiControlState,
  getAutomationMetaList,
  normalizeDepartmentId,
  recordDepartmentExecutionOutcome,
} from './aiControl.ts';
import {
  ALL_MEMORY_LAYERS,
  dispatchRelayMessage,
  getAiInfrastructureState,
  recordDepartmentMemory,
  trackModelEngineUsage,
  writeDepartmentMemoryLayer,
} from './aiInfrastructure.ts';
import {
  listResearchReports,
  listTopicKnowledge,
} from './aiResearch.ts';
import {
  listSelfImprovementCycles,
} from './aiSelfImprove.ts';
import type {
  AiDepartmentId,
  AiErrorFeature,
  AiGuardianReview,
  AiIsolationCheckItem,
  AiIsolationTestResult,
  AiModuleId,
  AiRepairPatchHunk,
  AiRepairProposal,
  BooyahDatabase,
  GuardianSecurityBriefing,
  User,
} from './types.ts';

const execFileAsync = promisify(execFile);

const CHECKPOINTS_DIR = path.resolve(process.cwd(), 'data', 'ai_checkpoints');
const MAX_REPAIR_ATTEMPTS_PER_SIGNATURE = 3;

export interface AiModuleStatusInfo {
  id: AiModuleId;
  name: string;
  role: string;
  status: 'Operational' | 'Degraded' | 'Configuration Required';
  deterministicReady: boolean;
  aiSynthesisReady: boolean;
  lastRunAt: string | null;
  lastStatus: 'ok' | 'warning' | 'error' | null;
  lastSummary: string | null;
}

export interface AiModuleFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  target?: string;
}

export interface AiModuleAnalysisResult {
  advisoryOnly: true;
  moduleId: AiModuleId;
  moduleName: string;
  generatedAt: string;
  durationMs: number;
  metrics: Record<string, string | number | boolean>;
  findings: AiModuleFinding[];
  recommendations: string[];
  aiAvailable: boolean;
  aiStatusMessage: string;
  aiSummary: string | null;
  modelUsed: string | null;
}

const MODULE_META: { id: AiModuleId; name: string; role: string }[] = [
  { id: 'assistant', name: 'Analysis & Analytics AI', role: 'Operational Q&A, KPI Trends & Cross-Report Synthesis' },
  { id: 'tournament_ai', name: 'Tournament Management AI', role: 'Slots, Scheduling & Organization' },
  { id: 'registration_ai', name: 'Player & Registration AI', role: 'Duplicate UIDs, Incomplete Forms & Patterns' },
  { id: 'match_ai', name: 'Tournament Match Audit AI', role: 'Match Results, Progression & Inconsistencies' },
  { id: 'security_ai', name: 'Security AI', role: 'Access Anomalies, RBAC & Audit Risks' },
  { id: 'bug_ai', name: 'Bug Detection AI', role: 'JS/UI/API Errors & Broken Handlers' },
  { id: 'firebase_ai', name: 'Database & Firebase AI', role: 'Connection, Tombstones, Owner Verification & Rules' },
  { id: 'performance_ai', name: 'System Monitoring AI', role: 'Real Activity, Uptime, Memory & Telemetry' },
  { id: 'improvement_ai', name: 'Development AI', role: 'Admin-Reviewed Workflow & UX Upgrades' },
  { id: 'repair_engineer', name: 'Auto Repair AI', role: 'Root Cause, Isolated Patch & Checkpoints' },
  { id: 'system_guardian', name: 'Guardian AI', role: 'Independent Verification & Ecosystem Safety' },
  { id: 'research', name: 'Research AI', role: 'Live Web Research, Source Verification & Topic Knowledge' },
  { id: 'testing', name: 'Testing AI', role: 'Rules, TypeScript & Security Suite Readiness' },
  { id: 'emergency_response', name: 'Emergency Response AI', role: 'Critical Anomaly & Recovery Diagnostics' },
  { id: 'learning', name: 'Learning AI', role: '5-Layer Memory Curation & Feedback Optimization' },
];

const FORBIDDEN_PATCH_PATHS = [
  'firestore.rules',
  'DRAFT_firestore.rules',
  'firebase-applet-config.json',
  'firebase-blueprint.json',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  '.env.example',
  'server.ts',
  'server/auth.ts',
  'server/security.ts',
  'server/routes.ts',
  'server/db.ts',
  'server/types.ts',
  'server/gemini.ts',
  'server/aiEcosystem.ts',
  'server/aiTelemetry.ts',
  'server/aiControl.ts',
  'server/aiInfrastructure.ts',
  'server/aiMaster.ts',
  'server/firestoreSync.ts',
];

const FORBIDDEN_CODE_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\beval\s*\(/, reason: 'Dynamic eval() execution is forbidden' },
  { pattern: /\bnew\s+Function\s*\(/, reason: 'Dynamic Function() constructor is forbidden' },
  { pattern: /dangerouslySetInnerHTML/, reason: 'Unsafe raw HTML injection is forbidden' },
  { pattern: /child_process|execSync|spawnSync/, reason: 'Direct shell spawning cannot be injected via patch' },
  { pattern: /fs\.rmSync|fs\.unlinkSync/, reason: 'Destructive filesystem deletion cannot be injected via patch' },
  { pattern: /allow\s+read,\s*write:\s*if\s+true/, reason: 'Insecure wildcard Firestore rules are forbidden' },
  { pattern: /GEMINI_API_KEY/, reason: 'Direct GEMINI_API_KEY reference is forbidden in patches' },
];

export function resolveSafeWorkspaceFile(rawPath: string): { ok: true; relPath: string; absPath: string } | { ok: false; reason: string } {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.includes('..') || path.isAbsolute(rawPath.trim()) && !rawPath.startsWith('/src/') && !rawPath.startsWith('/server/')) {
    return { ok: false, reason: 'Invalid or out-of-bounds file path.' };
  }
  const rel = normalized.replace(/^app\/applet\//, '');
  if (!(rel.startsWith('src/') || rel.startsWith('server/'))) {
    return { ok: false, reason: 'Patches may only target files under src/ or server/.' };
  }
  if (!/\.(ts|tsx)$/.test(rel)) {
    return { ok: false, reason: 'Patches may only target .ts or .tsx TypeScript files.' };
  }
  if (FORBIDDEN_PATCH_PATHS.includes(rel)) {
    return { ok: false, reason: `Security policy protects "${rel}" from automated modification.` };
  }
  const workspaceRoot = path.resolve(process.cwd());
  const absPath = path.resolve(workspaceRoot, rel);
  if (!absPath.startsWith(workspaceRoot + path.sep)) {
    return { ok: false, reason: 'Path traversal rejected.' };
  }
  if (!fs.existsSync(absPath)) {
    return { ok: false, reason: `Target file "${rel}" does not exist.` };
  }
  return { ok: true, relPath: rel, absPath };
}


function getSafeDbFileSizeBytes(): number {
  try {
    const dbPath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
    return fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
  } catch {
    return 0;
  }
}

function readSafeFirebaseSummary(): {
  projectId: string | null;
  authDomain: string | null;
  firestoreDatabaseId: string | null;
  hasAppId: boolean;
  hasApiKey: boolean;
  hasMeasurementId: boolean;
  hasRecaptchaKey: boolean;
  rulesPresent: boolean;
  rulesHasOwnerGuard: boolean;
  rulesHasDefaultDeny: boolean;
  rulesHasValidRegistration: boolean;
} {
  let cfg: Record<string, string> = {};
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Record<string, string>;
    }
  } catch {
    cfg = {};
  }

  let rulesText = '';
  try {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    if (fs.existsSync(rulesPath)) {
      rulesText = fs.readFileSync(rulesPath, 'utf8');
    }
  } catch {
    rulesText = '';
  }

  return {
    projectId: cfg.projectId || null,
    authDomain: cfg.authDomain || null,
    firestoreDatabaseId: cfg.firestoreDatabaseId || null,
    hasAppId: Boolean(cfg.appId),
    hasApiKey: Boolean(cfg.apiKey),
    hasMeasurementId: Boolean(cfg.measurementId),
    hasRecaptchaKey: Boolean(cfg.recaptchaSiteKey),
    rulesPresent: rulesText.length > 0,
    rulesHasOwnerGuard: rulesText.includes('isOwner()') && rulesText.includes(AUTHORIZED_OWNER_EMAIL),
    rulesHasDefaultDeny: /allow\s+read,\s*write:\s*if\s+false/.test(rulesText),
    rulesHasValidRegistration: rulesText.includes('isValidRegistration('),
  };
}

export function buildDeterministicModuleReport(
  db: BooyahDatabase,
  moduleId: AiModuleId
): {
  moduleName: string;
  metrics: Record<string, string | number | boolean>;
  findings: AiModuleFinding[];
  recommendations: string[];
} {
  const normalizedDept = normalizeDepartmentId(moduleId);
  const controlState = getAiControlState();
  const deptMeta = controlState.departments[normalizedDept];
  const meta = MODULE_META.find((m) => m.id === moduleId) || {
    id: moduleId,
    name: deptMeta?.name || MODULE_META[0].name,
    role: deptMeta?.role || MODULE_META[0].role,
  };
  const activeRegs = db.registrations.filter((r) => r.status !== 'Cancelled');
  const errors = db.ai_error_events || [];
  const unresolvedErrors = errors.filter((e) => !e.resolved);
  const proposals = db.ai_repair_proposals || [];

  switch (moduleId) {
    case 'tournament_mgmt':
    case 'tournament_ai': {
      const upcoming = db.tournaments.filter((t) => t.status === 'Upcoming');
      const live = db.tournaments.filter((t) => t.status === 'Live');
      const completed = db.tournaments.filter((t) => t.status === 'Completed');
      let totalSlots = 0;
      let occupiedSlots = 0;
      let availableSlots = 0;
      const findings: AiModuleFinding[] = [];
      const recommendations: string[] = [];

      let slotAnomalyCount = 0;
      let dateAnomalyCount = 0;
      for (const t of db.tournaments) {
        const tRegs = activeRegs.filter((r) => r.tournamentId === t.id);
        const heldRegs = tRegs.filter((r) => r.slotNumber !== null);
        const held = heldRegs.length;
        const confirmed = tRegs.filter((r) => r.status === 'Confirmed').length;
        const waitlisted = tRegs.filter((r) => r.status === 'Waitlisted').length;
        const open = Math.max(0, t.maxSlots - held);
        if (t.status === 'Upcoming' || t.status === 'Live') {
          totalSlots += t.maxSlots;
          occupiedSlots += held;
          availableSlots += open;
        }
        if (held > t.maxSlots) {
          slotAnomalyCount++;
          findings.push({
            id: `trn_slot_overflow_${t.id}`,
            severity: 'critical',
            title: `${t.title}: Slot overflow (${held}/${t.maxSlots})`,
            detail: `Active held slots (${held}) exceed maxSlots (${t.maxSlots}). Immediate Admin slot review required.`,
            target: t.id,
          });
        }
        const seenSlots = new Set<number>();
        for (const r of heldRegs) {
          if (r.slotNumber !== null && seenSlots.has(r.slotNumber)) {
            slotAnomalyCount++;
            findings.push({
              id: `trn_slot_dup_${t.id}_${r.slotNumber}`,
              severity: 'critical',
              title: `${t.title}: Duplicate slot #${r.slotNumber} assigned`,
              detail: `Multiple active entries reference slot #${r.slotNumber}.`,
              target: t.id,
            });
            break;
          }
          if (r.slotNumber !== null) seenSlots.add(r.slotNumber);
        }
        const regDeadlineMs = new Date(t.registrationDeadline).getTime();
        const startTimeMs = new Date(t.startTime).getTime();
        if (isNaN(regDeadlineMs) || isNaN(startTimeMs) || startTimeMs < regDeadlineMs) {
          dateAnomalyCount++;
          findings.push({
            id: `trn_date_inv_${t.id}`,
            severity: 'critical',
            title: `${t.title}: Invalid schedule timestamps`,
            detail: `registrationDeadline=${t.registrationDeadline}, startTime=${t.startTime}`,
            target: t.id,
          });
        }
        const tMatches = db.tournament_matches.filter((m) => m.tournamentId === t.id);
        if ((t.status === 'Upcoming' || t.status === 'Live') && tMatches.length === 0) {
          findings.push({
            id: `trn_nomatch_${t.id}`,
            severity: 'warning',
            title: `${t.title}: No match lobby scheduled`,
            detail: `${t.mode} tournament has ${confirmed}/${t.maxSlots} confirmed (${waitlisted} waitlisted) but 0 scheduled matches.`,
            target: t.id,
          });
        } else {
          findings.push({
            id: `trn_stat_${t.id}`,
            severity: t.published === false ? 'warning' : 'info',
            title: `${t.title} (${t.status} · ${t.mode})`,
            detail: `Slots: ${held}/${t.maxSlots} held (${confirmed} confirmed, ${open} available, ${waitlisted} waitlisted). Published: ${t.published !== false ? 'Yes' : 'No'}.`,
            target: t.id,
          });
        }
        if (t.status === 'Upcoming' && !isNaN(regDeadlineMs) && Date.now() > regDeadlineMs) {
          findings.push({
            id: `trn_overdue_${t.id}`,
            severity: 'warning',
            title: `${t.title}: Registration deadline passed while Upcoming`,
            detail: `Deadline ${t.registrationDeadline} has elapsed; verify start status or reschedule.`,
            target: t.id,
          });
        }
      }

      if (availableSlots > 0) {
        recommendations.push('Feature high-availability Upcoming tournaments or announce remaining slots in Section 19.');
      }
      if (findings.some((f) => f.severity === 'warning' || f.severity === 'critical')) {
        recommendations.push('Schedule missing match lobbies and review any slot, date, or unpublished tournament warnings.');
      }
      return {
        moduleName: meta.name,
        metrics: {
          totalTournaments: db.tournaments.length,
          upcoming: upcoming.length,
          live: live.length,
          completed: completed.length,
          activeTotalSlots: totalSlots,
          occupiedSlots,
          availableSlots,
          slotAnomalyCount,
          dateAnomalyCount,
        },
        findings,
        recommendations,
      };
    }

    case 'registration_ai': {
      const findings: AiModuleFinding[] = [];
      let duplicateUidFlags = 0;
      let duplicateSquadFlags = 0;
      let incompleteFormFlags = 0;
      let suspiciousBurstFlags = 0;

      for (const t of db.tournaments) {
        const tRegs = activeRegs.filter((r) => r.tournamentId === t.id);
        const uidMap = new Map<string, string[]>();
        const nameMap = new Map<string, string[]>();
        const userCounts = new Map<string, number>();

        for (const r of tRegs) {
          const expectedSize = t.mode === 'Solo' ? 1 : t.mode === 'Duo' ? 2 : 4;
          const normName = r.teamName.trim().toLowerCase();
          nameMap.set(normName, [...(nameMap.get(normName) || []), r.id]);
          userCounts.set(r.userId, (userCounts.get(r.userId) || 0) + 1);

          if ((r.roster || []).length < expectedSize) {
            incompleteFormFlags++;
            findings.push({
              id: `reg_inc_${r.id}`,
              severity: 'warning',
              title: `Incomplete roster: ${r.teamName} (${t.mode})`,
              detail: `Has ${(r.roster || []).length}/${expectedSize} players. Flagged for Admin review.`,
              target: r.id,
            });
          } else {
            const missingFields = (r.roster || []).filter(
              (p) => !p.ign?.trim() || !/^\d{8,12}$/.test(String(p.ffUid || '').trim())
            );
            if (missingFields.length > 0) {
              incompleteFormFlags++;
              findings.push({
                id: `reg_fld_${r.id}`,
                severity: 'warning',
                title: `Invalid/missing player UID or IGN in ${r.teamName}`,
                detail: `${missingFields.length} player slot(s) lack valid IGN or 8–12 digit FF UID.`,
                target: r.id,
              });
            }
          }

          for (const p of r.roster || []) {
            const uid = String(p.ffUid || '').trim();
            if (!uid) continue;
            uidMap.set(uid, [...(uidMap.get(uid) || []), `${r.teamName} (${r.id})`]);
          }
        }

        for (const [uid, holders] of uidMap.entries()) {
          if (holders.length > 1) {
            duplicateUidFlags++;
            findings.push({
              id: `reg_dupuid_${t.id}_${uid}`,
              severity: 'critical',
              title: `Duplicate FF UID ${uid} in ${t.title}`,
              detail: `Appears in ${holders.length} entries: ${holders.join(', ')}. Admin decision required.`,
              target: t.id,
            });
          }
        }

        for (const [tName, ids] of nameMap.entries()) {
          if (t.mode !== 'Solo' && ids.length > 1) {
            duplicateSquadFlags++;
            findings.push({
              id: `reg_dupname_${t.id}_${tName}`,
              severity: 'warning',
              title: `Duplicate squad name "${tName}" in ${t.title}`,
              detail: `${ids.length} active entries share the same team name (${ids.join(', ')}).`,
              target: t.id,
            });
          }
        }

        for (const [uid, count] of userCounts.entries()) {
          if (count > 1) {
            suspiciousBurstFlags++;
            findings.push({
              id: `reg_multiuser_${t.id}_${uid}`,
              severity: 'warning',
              title: `Multiple active entries by user ${uid}`,
              detail: `User submitted ${count} non-cancelled entries in ${t.title}. Inspect for multi-slot holding.`,
              target: uid,
            });
          }
        }
      }

      if (findings.length === 0) {
        findings.push({
          id: 'reg_clean',
          severity: 'info',
          title: 'Registration integrity check clean',
          detail: `Inspected ${activeRegs.length} active registrations: 0 duplicate UIDs, 0 duplicate squads, 0 incomplete rosters.`,
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          activeRegistrations: activeRegs.length,
          confirmed: activeRegs.filter((r) => r.status === 'Confirmed').length,
          pendingVerification: activeRegs.filter((r) => (r.playerVerificationStatus || 'PENDING') === 'PENDING').length,
          duplicateUidFlags,
          duplicateSquadFlags,
          incompleteFormFlags,
          suspiciousBurstFlags,
        },
        findings,
        recommendations: [
          'Flagged registrations are NEVER auto-rejected; verify suspicious UIDs/teams manually in Section 02 & 03.',
        ],
      };
    }

    case 'match_ai': {
      const findings: AiModuleFinding[] = [];
      let pendingResults = 0;
      let anomalyCount = 0;

      for (const m of db.tournament_matches) {
        const mResults = db.results.filter((r) => r.matchId === m.id);
        const pending = mResults.filter((r) => r.status === 'Pending');
        pendingResults += pending.length;

        const tour = db.tournaments.find((t) => t.id === m.tournamentId);
        const rankOnes = mResults.filter((r) => r.status !== 'Rejected' && r.placement === 1);
        if (rankOnes.length > 1) {
          anomalyCount++;
          findings.push({
            id: `match_dupwin_${m.id}`,
            severity: 'critical',
            title: `Multiple #1 Booyah claims in ${m.title}`,
            detail: `${rankOnes.length} non-rejected submissions claim Placement #1 (${rankOnes.map((r) => r.teamName).join(', ')}). Admin must verify screenshots.`,
            target: m.id,
          });
        }

        if (tour) {
          for (const res of mResults) {
            const expectedPosPts = tour.positionPoints[String(res.placement)] ?? 0;
            const expectedKillPts = res.kills * tour.killPointValue;
            if (res.totalPoints !== expectedPosPts + expectedKillPts) {
              anomalyCount++;
              findings.push({
                id: `match_pts_${res.id}`,
                severity: 'warning',
                title: `Score calculation mismatch (${res.teamName} in ${m.title})`,
                detail: `Stored ${res.totalPoints} pts vs formula ${expectedPosPts + expectedKillPts} pts.`,
                target: res.id,
              });
            }
          }
        }

        if ((m.status === 'Live' || m.status === 'Room Details Published' || m.status === 'Room Open') && (!m.roomId?.trim() || !m.roomPassword?.trim())) {
          anomalyCount++;
          findings.push({
            id: `match_room_${m.id}`,
            severity: 'critical',
            title: `${m.title} marked ${m.status} without Room ID/Password`,
            detail: 'Set Room ID & Password in Section 11 before players join.',
            target: m.id,
          });
        }
      }

      const openDisputes = db.disputes.filter((d) => d.status === 'Open' || d.status === 'Under Review');
      if (openDisputes.length > 0) {
        findings.push({
          id: 'match_disputes',
          severity: 'warning',
          title: `${openDisputes.length} open match dispute(s) awaiting Admin resolution`,
          detail: openDisputes.map((d) => `${d.type} by ${d.reportedByIgn}`).join('; '),
        });
      }

      if (findings.length === 0) {
        findings.push({
          id: 'match_clean',
          severity: 'info',
          title: 'Match data & scoring consistency verified',
          detail: `Analyzed ${db.tournament_matches.length} matches and ${db.results.length} submitted results with 0 discrepancies.`,
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          totalMatches: db.tournament_matches.length,
          liveOrOpenMatches: db.tournament_matches.filter((m) => m.status === 'Live' || m.status === 'Room Open' || m.status === 'Room Details Published').length,
          completedMatches: db.tournament_matches.filter((m) => m.status === 'Completed').length,
          totalResults: db.results.length,
          pendingScreenshots: pendingResults,
          openDisputes: openDisputes.length,
          anomaliesDetected: anomalyCount,
        },
        findings,
        recommendations: [
          'AI does not alter results or declare official winners. Review flagged duplicate #1 claims and pending screenshots in Section 16.',
        ],
      };
    }

    case 'security':
    case 'security_ai': {
      const findings: AiModuleFinding[] = [];
      purgeExpiredBlocks(db);
      const recentAudit = db.audit_logs.slice(0, 120);
      const authWarnings = recentAudit.filter((l) => /FAIL|DENIED|LOCK|REJECT|UNAUTHORIZED/i.test(l.action));
      const activeAdmins = db.admin_accounts.filter((a) => a.active);
      const activeSessions = db.admin_sessions.filter((s) => !s.revoked && s.expiresAt > Date.now());
      const authErrors = errors.filter((e) => e.statusCode === 401 || e.statusCode === 403 || e.feature === 'admin_login');
      const activeBlocks = (db.security_blocks || []).filter((b) => b.active && b.expiresAt > Date.now());
      const openIncidents = (db.security_incidents || []).filter((i) => !i.resolved);
      const auditIntegrity = verifyAuditChain(db);
      const vaultHealth = inspectVaultHealth();
      const sysIntegrity = inspectSystemIntegrity(db, { autoInitBaseline: false });

      if (vaultHealth.requiresOwnerRecovery) {
        findings.push({
          id: 'sec_vault_health',
          severity: 'critical',
          title: `Vault Keyring Attention (${vaultHealth.status.toUpperCase()})`,
          detail: vaultHealth.detail,
        });
      }
      if (!auditIntegrity.activeChainValid) {
        findings.push({
          id: 'sec_audit_tamper',
          severity: 'critical',
          title: `Audit Hash Chain Tamper Detected (${auditIntegrity.brokenLogIds.length} broken entry/entries)`,
          detail: auditIntegrity.detail,
        });
      } else if (auditIntegrity.unverifiableCount > 0) {
        findings.push({
          id: 'sec_audit_legacy_unverifiable',
          severity: 'info',
          title: `${auditIntegrity.unverifiableCount} Historical Audit Log(s) Explicitly Marked Unverifiable`,
          detail: auditIntegrity.detail,
        });
      }
      if (sysIntegrity.driftCount > 0) {
        const drifted = sysIntegrity.fileIntegrity.filter((f) => f.status === 'modified' || f.status === 'missing');
        findings.push({
          id: 'sec_code_drift',
          severity: 'critical',
          title: `${sysIntegrity.driftCount} core security/config file(s) changed from authorized baseline`,
          detail: drifted.map((d) => `${d.filePath} [${d.status}]`).join(', '),
        });
      }
      if (sysIntegrity.untrackedCount > 0) {
        findings.push({
          id: 'sec_code_untracked',
          severity: 'warning',
          title: `${sysIntegrity.untrackedCount} monitored file(s) awaiting Owner baseline authorization`,
          detail: sysIntegrity.fileIntegrity
            .filter((f) => f.status === 'untracked')
            .map((f) => f.filePath)
            .join(', '),
        });
      }
      if (activeBlocks.length > 0) {
        findings.push({
          id: 'sec_active_blocks',
          severity: 'warning',
          title: `${activeBlocks.length} active security lockout / probe restriction(s)`,
          detail: activeBlocks.slice(0, 4).map((b) => `${b.key} (${b.reason})`).join(' | '),
        });
      }
      if (openIncidents.length > 0) {
        findings.push({
          id: 'sec_open_incidents',
          severity: openIncidents.some((i) => i.severity === 'critical' || i.severity === 'high') ? 'critical' : 'warning',
          title: `${openIncidents.length} unresolved security incident(s) logged`,
          detail: openIncidents.slice(0, 4).map((i) => `[${i.severity.toUpperCase()}] ${i.type}: ${i.detail}`).join(' | '),
        });
      }
      if (db.admin_settings?.emergencyLockdown || db.admin_settings?.emergencyShutdown) {
        findings.push({
          id: 'sec_emergency_state',
          severity: 'warning',
          title: db.admin_settings?.emergencyShutdown ? 'Emergency System Shutdown ACTIVE' : 'Emergency System Lockdown ACTIVE',
          detail: db.admin_settings?.shutdownMessage || db.admin_settings?.lockdownReason || 'Owner emergency restriction currently enforced.',
        });
      }
      if (authWarnings.length > 0) {
        findings.push({
          id: 'sec_audit_warn',
          severity: authWarnings.length >= 3 ? 'warning' : 'info',
          title: `${authWarnings.length} security/denied event(s) in recent Admin Audit Log`,
          detail: authWarnings.slice(0, 4).map((l) => `${l.action}: ${l.details}`).join(' | '),
        });
      }
      if (authErrors.length > 0) {
        findings.push({
          id: 'sec_err_401',
          severity: 'warning',
          title: `${authErrors.length} captured authentication/permission error(s)`,
          detail: authErrors.slice(0, 3).map((e) => e.message).join(' | '),
        });
      }
      if (activeAdmins.length === 0) {
        findings.push({
          id: 'sec_noadmin',
          severity: 'warning',
          title: 'No Admin account configured in database yet',
          detail: `Authorized Owner (${AUTHORIZED_OWNER_EMAIL}) must complete initial Google or Setup authentication.`,
        });
      }
      const suspendedCount = db.users.filter((u) => u.status === 'suspended').length;
      if (findings.length === 0) {
        findings.push({
          id: 'sec_clean',
          severity: 'info',
          title: 'Access control, audit chain & file integrity healthy',
          detail: `${activeAdmins.length} active admin(s), ${activeSessions.length} active session(s), ${auditIntegrity.verifiedCount} active-key audit logs verified, 0 drift findings.`,
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          activeAdmins: activeAdmins.length,
          activeAdminSessions: activeSessions.length,
          auditChainValid: auditIntegrity.activeChainValid,
          auditVerifiedCount: auditIntegrity.verifiedCount,
          auditUnverifiableLegacyCount: auditIntegrity.unverifiableCount,
          vaultStatus: vaultHealth.status,
          codeConfigDriftCount: sysIntegrity.driftCount,
          untrackedIntegrityFiles: sysIntegrity.untrackedCount,
          activeSecurityBlocks: activeBlocks.length,
          openSecurityIncidents: openIncidents.length,
          auditWarnings: authWarnings.length,
          authPermissionErrors: authErrors.length,
          suspendedPlayers: suspendedCount,
        },
        findings,
        recommendations: [
          'Keep Admin Re-Authentication active before sensitive security, emergency, or recovery actions.',
          'Review Section 01 Security & Owner Control Center for vault keyring status, incident triage, and sandbox backup tests.',
        ],
      };
    }

    case 'guardian':
    case 'system_guardian': {
      const sysIntegrity = inspectSystemIntegrity(db, { autoInitBaseline: false });
      const auditIntegrity = verifyAuditChain(db);
      const vaultHealth = inspectVaultHealth();
      const openIncidents = (db.security_incidents || []).filter((i) => !i.resolved);
      const pendingProposals = proposals.filter(
        (p) => p.approvalStatus === 'Awaiting Guardian' || p.approvalStatus === 'Awaiting Admin Approval'
      );
      const findings: AiModuleFinding[] = [];

      if (vaultHealth.requiresOwnerRecovery) {
        findings.push({
          id: 'grd_vault_issue',
          severity: 'critical',
          title: `Vault Keyring Recovery Required (${vaultHealth.status})`,
          detail: vaultHealth.detail,
        });
      }
      if (sysIntegrity.driftCount > 0) {
        const drifted = sysIntegrity.fileIntegrity.filter((f) => f.status === 'modified' || f.status === 'missing');
        findings.push({
          id: 'grd_drift',
          severity: 'critical',
          title: `Code / Config Modification Detected (${sysIntegrity.driftCount} file(s))`,
          detail: drifted.map((d) => `${d.filePath} (${d.status})`).join(', '),
        });
      }
      if (!auditIntegrity.activeChainValid) {
        findings.push({
          id: 'grd_audit_broken',
          severity: 'critical',
          title: 'Audit Trail Hash-Chain Integrity Compromised',
          detail: auditIntegrity.detail,
        });
      }
      for (const conn of sysIntegrity.externalConnections) {
        if (conn.status === 'Warning') {
          findings.push({
            id: `grd_conn_${conn.name.replace(/\W+/g, '_').toLowerCase()}`,
            severity: 'critical',
            title: `External Connection Warning: ${conn.name}`,
            detail: conn.detail,
          });
        }
      }
      if (openIncidents.length > 0) {
        findings.push({
          id: 'grd_incidents',
          severity: 'warning',
          title: `${openIncidents.length} unresolved security incident(s) monitored`,
          detail: openIncidents.slice(0, 3).map((i) => `${i.type}: ${i.detail}`).join(' | '),
        });
      }
      if (findings.length === 0) {
        findings.push({
          id: 'grd_healthy',
          severity: 'info',
          title: 'AI System Guardian: All monitored files, vault keyring & audit chains verified',
          detail: `${sysIntegrity.fileIntegrity.length} protected files verified against baseline; ${sysIntegrity.externalConnections.length} integrations audited.`,
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          monitoredFiles: sysIntegrity.fileIntegrity.length,
          driftCount: sysIntegrity.driftCount,
          untrackedFiles: sysIntegrity.untrackedCount,
          auditChainValid: auditIntegrity.activeChainValid,
          vaultStatus: vaultHealth.status,
          externalConnectionsCount: sysIntegrity.externalConnections.length,
          pendingRepairProposals: pendingProposals.length,
          unresolvedIncidents: openIncidents.length,
        },
        findings,
        recommendations: [
          'Core security files (auth, security, routes, db, firestore.rules) remain strictly blocked from automated AI patches.',
          'Guardian operates read-only; sensitive Owner actions always require explicit Owner reauthentication.',
        ],
      };
    }

    case 'bug_detection':
    case 'bug_ai': {
      const findings: AiModuleFinding[] = unresolvedErrors.map((err) => ({
        id: err.id,
        severity: err.occurrences >= 3 || (err.statusCode && err.statusCode >= 500) ? 'critical' : 'warning',
        title: `[${err.source.toUpperCase()} · ${err.feature}] ${err.message}`,
        detail: `Occurrences: ${err.occurrences}x · Last seen: ${err.lastSeenAt}${err.url ? ` · URL: ${err.url}` : ''}${err.statusCode ? ` · HTTP ${err.statusCode}` : ''}`,
        target: err.id,
      }));
      const bugTickets = db.support_tickets.filter((t) => t.category === 'Bug Report' && t.status !== 'Resolved');
      for (const tkt of bugTickets) {
        findings.push({
          id: `tkt_bug_${tkt.id}`,
          severity: 'warning',
          title: `Player Bug Report: ${tkt.subject}`,
          detail: sanitizeLogText(tkt.message, 220),
          target: tkt.id,
        });
      }
      if (findings.length === 0) {
        findings.push({
          id: 'bug_none',
          severity: 'info',
          title: 'Zero unresolved runtime errors or bug reports',
          detail: 'All captured frontend, backend, API, and Firebase errors are either empty or marked resolved.',
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          totalCapturedErrors: errors.length,
          unresolvedErrors: unresolvedErrors.length,
          repeatedErrors: unresolvedErrors.filter((e) => e.occurrences >= 2).length,
          openBugTickets: bugTickets.length,
        },
        findings,
        recommendations: unresolvedErrors.length > 0
          ? ['Send any critical unresolved error to AI Auto Repair Engineer in the Repair & Guardian tab for isolated root-cause analysis.']
          : ['Runtime error buffers are clean.'],
      };
    }

    case 'database':
    case 'firebase_ai': {
      const fb = readSafeFirebaseSummary();
      const tombstones = loadTombstones();
      const durableEmergency = loadEmergencyShutdownState();
      const invalidDates = db.tournaments.filter((t) => {
        const regMs = new Date(t.registrationDeadline).getTime();
        const startMs = new Date(t.startTime).getTime();
        return isNaN(regMs) || isNaN(startMs) || startMs < regMs;
      }).length;
      const slotConsistencyErrors = db.tournaments.filter((t) => {
        const heldRegs = activeRegs.filter((r) => r.tournamentId === t.id && r.slotNumber !== null);
        const uniq = new Set(heldRegs.map((r) => r.slotNumber));
        return heldRegs.length > t.maxSlots || uniq.size !== heldRegs.length;
      }).length;
      const ownerAccount = db.admin_accounts.find(
        (a) => a.isOwner || a.email.toLowerCase() === AUTHORIZED_OWNER_EMAIL
      );
      const fbErrors = unresolvedErrors.filter((e) => e.source === 'firebase' || e.feature === 'firebase_owner');
      const findings: AiModuleFinding[] = [];

      if (!fb.projectId || !fb.firestoreDatabaseId || !fb.hasAppId || !fb.hasApiKey) {
        findings.push({
          id: 'fb_cfg_missing',
          severity: 'critical',
          title: 'Incomplete Firebase client configuration',
          detail: 'firebase-applet-config.json is missing projectId, firestoreDatabaseId, appId, or apiKey.',
        });
      } else {
        findings.push({
          id: 'fb_cfg_ok',
          severity: 'info',
          title: `Firebase Project Configured: ${fb.projectId}`,
          detail: `Auth Domain: ${fb.authDomain} · Firestore DB ID: ${fb.firestoreDatabaseId} · Rules Default-Deny: ${fb.rulesHasDefaultDeny ? 'Yes' : 'No'} · Owner Guard: ${fb.rulesHasOwnerGuard ? 'Yes' : 'No'}.`,
        });
      }

      findings.push({
        id: 'db_persistence_guard',
        severity: invalidDates > 0 || slotConsistencyErrors > 0 ? 'warning' : 'info',
        title: `Local DB & Tombstone Guard (${tombstones.length} deleted blocklist entries)`,
        detail: `Tournaments: ${db.tournaments.length} · Invalid dates: ${invalidDates} · Slot errors: ${slotConsistencyErrors} · Durable emergency record: ${durableEmergency ? 'Present' : 'Not written'}.`,
      });

      if (!ownerAccount) {
        findings.push({
          id: 'fb_owner_unconfigured',
          severity: 'warning',
          title: 'Owner Admin record not yet bound in server DB',
          detail: `Expected authorized owner (${AUTHORIZED_OWNER_EMAIL}) has not completed verified sign-in/setup yet. Never mark Owner Verification passed without real sign-in.`,
        });
      } else if (!ownerAccount.uid || ownerAccount.uid.startsWith('pending_') || ownerAccount.uid.startsWith('owner_local_')) {
        findings.push({
          id: 'fb_owner_uid_pending',
          severity: 'warning',
          title: 'Owner Firebase UID not yet verified via live Google token',
          detail: `Owner account (${ownerAccount.email}) currently uses local/placeholder UID "${ownerAccount.uid}". Click "Verify Owner via Firebase" in Section 24.`,
        });
      } else {
        findings.push({
          id: 'fb_owner_bound',
          severity: 'info',
          title: 'Owner record bound to Firebase UID',
          detail: `Owner email ${ownerAccount.email} is bound to verified UID prefix ${ownerAccount.uid.slice(0, 6)}...`,
        });
      }

      for (const fe of fbErrors) {
        findings.push({
          id: `fb_err_${fe.id}`,
          severity: 'critical',
          title: `Firebase Runtime Error (${fe.occurrences}x)`,
          detail: fe.message,
          target: fe.id,
        });
      }

      return {
        moduleName: meta.name,
        metrics: {
          projectIdConfigured: Boolean(fb.projectId),
          firestoreRulesPresent: fb.rulesPresent,
          ownerGuardInRules: fb.rulesHasOwnerGuard,
          tombstonesCount: tombstones.length,
          invalidTournamentDates: invalidDates,
          slotConsistencyErrors,
          emergencyStatePersisted: Boolean(durableEmergency),
          ownerFirebaseVerified: Boolean(
            ownerAccount &&
              ownerAccount.uid &&
              !ownerAccount.uid.startsWith('pending_') &&
              !ownerAccount.uid.startsWith('owner_local_')
          ),
          unresolvedFirebaseErrors: fbErrors.length,
        },
        findings,
        recommendations: [
          'Verify Google & Email/Password providers and Authorized Domains in Firebase Console.',
          'Run live Check Firestore inside Section 24 (Security & Access Control) after Owner Google sign-in.',
        ],
      };
    }

    case 'system_monitoring':
    case 'performance_ai': {
      const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
      const dbKb = Math.round(getSafeDbFileSizeBytes() / 1024);
      const pendingPay = db.payments.filter((p) => p.status === 'Pending').length;
      const verifiedPay = db.payments.filter((p) => p.status === 'Verified').length;
      const confirmedRegs = activeRegs.filter((r) => r.status === 'Confirmed').length;
      const completedMatches = db.tournament_matches.filter((m) => m.status === 'Completed').length;

      return {
        moduleName: meta.name,
        metrics: {
          serverUptimeSec: Math.round(process.uptime()),
          serverMemoryRssMb: memMb,
          databaseSizeKb: dbKb,
          totalPlayers: db.users.filter((u) => u.role === 'player').length,
          activeTournaments: db.tournaments.filter((t) => t.status === 'Upcoming' || t.status === 'Live').length,
          confirmedEntries: confirmedRegs,
          completedMatches,
          pendingPayments: pendingPay,
          verifiedPayments: verifiedPay,
          unresolvedErrors: unresolvedErrors.length,
        },
        findings: [
          {
            id: 'perf_server',
            severity: memMb > 512 ? 'warning' : 'info',
            title: `Node/Express runtime footprint: ${memMb} MB RSS · DB ${dbKb} KB`,
            detail: `Uptime ${Math.round(process.uptime())}s. Storage file data/booyah_arena_db.json is healthy.`,
          },
          {
            id: 'perf_ops',
            severity: pendingPay > 5 ? 'warning' : 'info',
            title: `Payment & Lobby Throughput`,
            detail: `${verifiedPay} verified payments, ${pendingPay} pending UPI UTRs, ${confirmedRegs} confirmed entries across ${db.tournaments.length} tournaments.`,
          },
          {
            id: 'perf_rum_note',
            severity: 'info',
            title: 'Browser latency telemetry scope',
            detail: 'Only real server metrics and captured error counts are reported; synthetic client FPS/LCP metrics are not fabricated.',
          },
        ],
        recommendations: [
          pendingPay > 0 ? `Clear ${pendingPay} pending UPI payment(s) in Section 04.` : 'Payment queue is caught up.',
          unresolvedErrors.length > 0 ? `Inspect ${unresolvedErrors.length} unresolved runtime error(s).` : 'Zero unresolved error spikes.',
        ],
      };
    }

    case 'development':
    case 'improvement_ai': {
      const health = buildDeterministicHealthReport(db);
      const findings: AiModuleFinding[] = health.findings.map((f) => ({
        id: `imp_${f.id}`,
        severity: f.severity,
        title: `[${f.category}] ${f.title}`,
        detail: f.detail,
      }));
      const recommendations: string[] = [
        'Require Admin review before applying any AI-suggested UI, workflow, or registration changes.',
        ...(health.metrics.pendingPayments > 0 ? ['Clear pending UPI UTR verifications promptly before tournament start times.'] : []),
        ...(health.metrics.pendingPlayerVerifications > 0 ? ['Complete 4-player UID/IGN verifications so confirmed squads can unlock room credentials on schedule.'] : []),
        ...(unresolvedErrors.length > 0 ? ['Triage unresolved client/server errors via AI Auto Repair Engineer + System Guardian cross-check.'] : []),
        'Review Firestore security rule health and Owner verification status periodically in Section 24.',
      ];
      return {
        moduleName: meta.name,
        metrics: {
          integrityFindings: health.findings.length,
          unresolvedErrors: unresolvedErrors.length,
          pendingRepairProposals: proposals.filter((p) => p.approvalStatus === 'Awaiting Admin Approval' || p.approvalStatus === 'Awaiting Guardian').length,
          openDisputes: health.metrics.openDisputes,
        },
        findings,
        recommendations,
      };
    }

    case 'player_reg': {
      return buildDeterministicModuleReport(db, 'registration_ai');
    }

    case 'auto_repair':
    case 'repair_engineer': {
      const pendingProps = proposals.filter(
        (p) => p.approvalStatus === 'Awaiting Guardian' || p.approvalStatus === 'Awaiting Admin Approval'
      );
      const rolledBackCount = proposals.filter(
        (p) => p.approvalStatus === 'Rolled Back' || p.approvalStatus === 'Apply Failed & Rolled Back'
      ).length;
      const findings: AiModuleFinding[] = pendingProps.map((p) => ({
        id: `rep_${p.id}`,
        severity: 'warning',
        title: `Repair Pending: ${p.title}`,
        detail: `Status: ${p.approvalStatus} · Sandbox Passed: ${p.isolationTestResult?.passed ? 'YES' : 'NO'} · Target: ${p.sourceFiles.join(', ') || 'diagnostic only'}`,
        target: p.id,
      }));
      if (findings.length === 0) {
        findings.push({
          id: 'rep_clean',
          severity: 'info',
          title: 'Zero pending code repair proposals',
          detail: `${proposals.length} total historical proposals (${rolledBackCount} rolled back). Auto-Repair requires Guardian verification + Owner approval.`,
        });
      }
      return {
        moduleName: 'Auto Repair AI',
        metrics: {
          totalProposals: proposals.length,
          pendingProposals: pendingProps.length,
          appliedRepairs: proposals.filter((p) => p.approvalStatus === 'Approved & Applied').length,
          rolledBackRepairs: rolledBackCount,
          autoRepairSwitchEnabled: controlState.automations.autoRepair,
        },
        findings,
        recommendations: [
          'Keep Auto-Repair Execution OFF until a Guardian-verified patch is explicitly reviewed by the Project Owner.',
        ],
      };
    }

    case 'research': {
      const fb = readSafeFirebaseSummary();
      const tombstones = loadTombstones();
      const packageJsonPath = path.resolve(process.cwd(), 'package.json');
      const pkgText = fs.existsSync(packageJsonPath) ? fs.readFileSync(packageJsonPath, 'utf8') : '';
      const hasGeminiPkg = /@google\/generative-ai|@google\/genai/i.test(pkgText);
      const researchReports = listResearchReports();
      const topicKnowledge = listTopicKnowledge();
      const failedResearch = researchReports.filter((r) => r.status === 'Failed').length;
      const latestReport = researchReports[0] || null;
      const searchApiConfigured = Boolean(
        process.env.BOOYAH_SEARCH_API_KEY?.trim() || process.env.SERPER_API_KEY?.trim()
      );

      const findings: AiModuleFinding[] = [
        {
          id: 'res_web_engine',
          severity: failedResearch > 0 && researchReports.length === failedResearch ? 'warning' : 'info',
          title: `Web Research Engine Ready (${researchReports.length} saved report(s), ${topicKnowledge.length} indexed topic(s))`,
          detail: `Live public search providers (Wikipedia Search, Liquipedia Free Fire, Bing News RSS, StackExchange, Wikidata & OpenAlex${searchApiConfigured ? ' + Serper API' : ''}) active with SSRF guards and retry limits. Latest report: ${latestReport ? `${latestReport.topic} [${latestReport.status}]` : 'None yet'}.`,
        },
        {
          id: 'res_arch',
          severity: hasGeminiPkg ? 'warning' : 'info',
          title: 'Architecture & Dependency Audit Verified',
          detail: `${ALL_DEPARTMENT_IDS.length} Specialized AI Departments registered. Legacy Gemini SDK dependency present: ${hasGeminiPkg ? 'YES' : 'NO'}. Firestore Default-Deny: ${fb.rulesHasDefaultDeny ? 'YES' : 'NO'}.`,
        },
        {
          id: 'res_tombstones',
          severity: 'info',
          title: `Tombstone & Persistence Guard (${tombstones.length} deleted record(s) permanently blocked)`,
          detail: 'Deleted tournaments are tracked in data/tombstones.json so sync jobs cannot regenerate them.',
        },
      ];
      return {
        moduleName: 'Research AI',
        metrics: {
          registeredDepartments: ALL_DEPARTMENT_IDS.length,
          savedResearchReports: researchReports.length,
          indexedTopicKnowledge: topicKnowledge.length,
          failedResearchRuns: failedResearch,
          searchApiConfigured,
          geminiDependencyRemoved: !hasGeminiPkg,
          tombstonesCount: tombstones.length,
          rulesPresent: fb.rulesPresent,
        },
        findings,
        recommendations: [
          'Use the Research Console tab to run live multi-source web research topics with SSRF-safe citation extraction.',
          'Keep Global Autonomous AI OFF except during explicitly authorized Owner operations.',
        ],
      };
    }

    case 'analysis':
    case 'assistant': {
      const health = buildDeterministicHealthReport(db);
      const infra = getAiInfrastructureState();
      const conflictMsgs = infra.relayMessages.filter((m) => m.conflictDetected);
      const verifiedRevenueInr = db.payments
        .filter((p) => p.status === 'Verified')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const researchReports = listResearchReports();
      const topicKnowledge = listTopicKnowledge();
      const findings: AiModuleFinding[] = health.findings.map((f) => ({
        id: f.id,
        severity: f.severity,
        title: `[${f.category}] ${f.title}`,
        detail: f.detail,
      }));
      if (conflictMsgs.length > 0) {
        findings.unshift({
          id: 'ana_conflicts',
          severity: 'warning',
          title: `${conflictMsgs.length} inter-department relay conflict(s) flagged`,
          detail: conflictMsgs.slice(0, 3).map((c) => `${c.senderAi}->${c.receiverAi}: ${c.payloadSummary}`).join(' | '),
        });
      }
      if (topicKnowledge.length > 0) {
        findings.push({
          id: 'ana_research_knowledge',
          severity: 'info',
          title: `${topicKnowledge.length} verified topic knowledge entries available for synthesis`,
          detail: topicKnowledge.slice(0, 3).map((k) => `${k.title} (${k.confidenceScorePct}%)`).join(' | '),
        });
      }
      return {
        moduleName: 'Analysis & Analytics AI',
        metrics: {
          ...health.metrics,
          verifiedRevenueInr,
          relayConflicts: conflictMsgs.length,
          missionsTracked: infra.missions.length,
          researchReportsCount: researchReports.length,
          indexedTopicKnowledge: topicKnowledge.length,
        },
        findings,
        recommendations: [
          'Review critical analytics & relay conflicts with Master AI Core before authorizing cross-department missions.',
        ],
      };
    }

    case 'learning': {
      const infra = getAiInfrastructureState();
      const researchReports = listResearchReports();
      const topicKnowledge = listTopicKnowledge();
      let totalMemoryEntries = 0;
      let totalFeedbackEntries = 0;
      let totalProceduralEntries = 0;
      let totalKnowledgeEntries = 0;
      const sparseDepts: string[] = [];

      for (const id of ALL_DEPARTMENT_IDS) {
        const mem = infra.departmentMemories[id];
        totalMemoryEntries += mem?.entryCount || 0;
        const fbCount = mem?.layers?.feedback?.entryCount || 0;
        const procCount = mem?.layers?.procedural?.entryCount || 0;
        const knCount = mem?.layers?.knowledge?.entryCount || 0;
        totalFeedbackEntries += fbCount;
        totalProceduralEntries += procCount;
        totalKnowledgeEntries += knCount;
        if ((mem?.entryCount || 0) === 0) sparseDepts.push(id);
      }

      const findings: AiModuleFinding[] = [
        {
          id: 'lrn_layers',
          severity: 'info',
          title: `5-Layer Memory Architecture Active Across ${ALL_DEPARTMENT_IDS.length} Departments`,
          detail: `Total combined records: ${totalMemoryEntries} (Knowledge: ${totalKnowledgeEntries}, Procedural: ${totalProceduralEntries}, Feedback: ${totalFeedbackEntries}).`,
        },
        {
          id: 'lrn_research_bridge',
          severity: topicKnowledge.length > 0 ? 'info' : 'warning',
          title: `Research-to-Knowledge Consolidation (${topicKnowledge.length} topics from ${researchReports.length} reports)`,
          detail: topicKnowledge.length > 0
            ? `Latest consolidated topic: "${topicKnowledge[0].title}" (${topicKnowledge[0].confidenceScorePct}% confidence).`
            : 'No verified web research topics consolidated into Learning memory yet.',
        },
      ];
      if (sparseDepts.length > 0) {
        findings.push({
          id: 'lrn_sparse',
          severity: 'info',
          title: `${sparseDepts.length} department(s) awaiting initial execution telemetry`,
          detail: sparseDepts.join(', '),
        });
      }

      return {
        moduleName: 'Learning AI',
        metrics: {
          departmentsTracked: ALL_DEPARTMENT_IDS.length,
          totalMemoryEntries,
          knowledgeEntries: totalKnowledgeEntries,
          proceduralEntries: totalProceduralEntries,
          feedbackEntries: totalFeedbackEntries,
          topicKnowledgeCount: topicKnowledge.length,
          departmentsWithEmptyMemory: sparseDepts.length,
        },
        findings,
        recommendations: [
          'Run Learning AI Memory Curation in Section 21 Memory Explorer to distill cross-department failures into procedural playbooks.',
        ],
      };
    }

    case 'testing': {
      const hasRules = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'));
      const hasBlueprint = fs.existsSync(path.resolve(process.cwd(), 'firebase-blueprint.json'));
      const hasRulesTest = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules.test.ts'));
      const hasEslint = fs.existsSync(path.resolve(process.cwd(), 'eslint.config.mjs'));
      const orphanRegs = activeRegs.filter((r) => !db.tournaments.some((t) => t.id === r.tournamentId)).length;
      const findings: AiModuleFinding[] = [
        {
          id: 'tst_artifacts',
          severity: hasRules && hasBlueprint && hasRulesTest && hasEslint ? 'info' : 'warning',
          title: 'Verification Suite & Rules Artifacts Check',
          detail: `firestore.rules=${hasRules}, blueprint=${hasBlueprint}, rules.test.ts=${hasRulesTest}, eslint.config.mjs=${hasEslint}.`,
        },
        {
          id: 'tst_referential',
          severity: orphanRegs > 0 ? 'warning' : 'info',
          title: orphanRegs > 0 ? `${orphanRegs} orphan registration(s) detected` : 'Registration -> Tournament referential integrity passed',
          detail: orphanRegs > 0 ? 'Some registrations reference deleted or missing tournament IDs.' : `All ${activeRegs.length} active registrations match valid tournaments.`,
        },
      ];
      return {
        moduleName: 'Testing AI',
        metrics: {
          firestoreRulesPresent: hasRules,
          blueprintPresent: hasBlueprint,
          rulesTestSuitePresent: hasRulesTest,
          eslintConfigured: hasEslint,
          orphanRegistrations: orphanRegs,
          failedProposalsCount: proposals.filter((p) => p.failureCount > 0).length,
        },
        findings,
        recommendations: [
          'Run automated integration & Firestore rules suites after configuration or rule modifications.',
        ],
      };
    }

    case 'emergency_response': {
      const durableEmergency = loadEmergencyShutdownState();
      const openCriticalIncidents = (db.security_incidents || []).filter((i) => !i.resolved && i.severity === 'critical');
      const findings: AiModuleFinding[] = [];
      if (db.admin_settings?.emergencyShutdown || durableEmergency?.emergencyShutdown) {
        findings.push({
          id: 'emg_shutdown_active',
          severity: 'critical',
          title: 'EMERGENCY SHUTDOWN IS CURRENTLY ACTIVE',
          detail: db.admin_settings?.shutdownMessage || durableEmergency?.shutdownMessage || 'Emergency shutdown active.',
        });
      }
      if (db.admin_settings?.emergencyLockdown || durableEmergency?.emergencyLockdown) {
        findings.push({
          id: 'emg_lockdown_active',
          severity: 'warning',
          title: 'Emergency Lockdown is ACTIVE (Sub-Admins locked out)',
          detail: db.admin_settings?.lockdownReason || durableEmergency?.lockdownReason || 'Owner lockdown active.',
        });
      }
      if (openCriticalIncidents.length > 0) {
        findings.push({
          id: 'emg_critical_inc',
          severity: 'critical',
          title: `${openCriticalIncidents.length} unresolved CRITICAL security incident(s)`,
          detail: openCriticalIncidents.slice(0, 3).map((i) => `${i.type}: ${i.detail}`).join(' | '),
        });
      }
      if (findings.length === 0) {
        findings.push({
          id: 'emg_normal',
          severity: 'info',
          title: 'Emergency Posture Normal · Zero active emergency flags',
          detail: `Auto-Recovery is ${controlState.automations.autoRecovery ? 'ON' : 'OFF'}. Recovery actions are strictly Owner-approved.`,
        });
      }
      return {
        moduleName: 'Emergency Response AI',
        metrics: {
          emergencyShutdown: Boolean(db.admin_settings?.emergencyShutdown || durableEmergency?.emergencyShutdown),
          emergencyLockdown: Boolean(db.admin_settings?.emergencyLockdown || durableEmergency?.emergencyLockdown),
          maintenanceMode: Boolean(db.admin_settings?.maintenanceMode),
          autoRecoveryEnabled: controlState.automations.autoRecovery,
          autoBackupRestoreEnabled: controlState.automations.autoBackupRestore,
          unresolvedCriticalIncidents: openCriticalIncidents.length,
        },
        findings,
        recommendations: [
          'Emergency Response AI only provides diagnostics & recovery plans; Owner must explicitly authorize Emergency Shutdown or Backup Restore.',
        ],
      };
    }

    default: {
      const health = buildDeterministicHealthReport(db);
      return {
        moduleName: meta.name,
        metrics: health.metrics,
        findings: health.findings.map((f) => ({
          id: f.id,
          severity: f.severity,
          title: f.title,
          detail: f.detail,
        })),
        recommendations: ['Use dedicated analysis modules or Master AI Core for specific operational insights.'],
      };
    }
  }
}

export async function runAiModuleAnalysis(
  db: BooyahDatabase,
  moduleId: AiModuleId,
  actorEmail: string,
  focusTopic?: string,
  options?: { isOwnerActor?: boolean; executionKind?: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' }
): Promise<AiModuleAnalysisResult & { blocked?: boolean; gateReason?: string }> {
  const started = Date.now();
  const normalizedDept = normalizeDepartmentId(moduleId);
  const execKind = options?.executionKind || 'manual_readonly';
  const gate = evaluateAiExecutionGate({
    departmentId: normalizedDept,
    actionType: 'inspect',
    capability: 'inspect',
    executionKind: execKind,
    actor: actorEmail,
    actorRole: options?.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: Boolean(options?.isOwnerActor),
  });

  if (!gate.allowed) {
    appendAiLog(db, {
      module: moduleId,
      eventType: 'execution_blocked',
      actor: actorEmail,
      summary: `Blocked ${normalizedDept} (${execKind})`,
      details: gate.reason,
      status: 'warning',
    });
    saveDb(db);
    return {
      advisoryOnly: true,
      blocked: true,
      gateReason: gate.reason,
      moduleId,
      moduleName: getAiControlState().departments[normalizedDept]?.name || String(moduleId),
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      metrics: { blocked: true },
      findings: [
        {
          id: 'gate_blocked',
          severity: 'warning',
          title: 'Execution Blocked by Backend AI Control Policy',
          detail: gate.reason,
        },
      ],
      recommendations: ['Review Section 21 Owner AI Control Center switches before running this department.'],
      aiAvailable: false,
      aiStatusMessage: gate.reason,
      aiSummary: `**BLOCKED:** ${gate.reason}`,
      modelUsed: null,
    };
  }

  const det = buildDeterministicModuleReport(db, moduleId);

  appendAiLog(db, {
    module: moduleId,
    eventType: 'request',
    actor: actorEmail,
    summary: `Executed ${det.moduleName}`,
    details: focusTopic ? `Focus: ${focusTopic}` : 'Full deterministic operations analysis',
    status: 'ok',
  });

  const durationMs = Date.now() - started;
  const criticalFindings = det.findings.filter((f) => f.severity === 'critical');
  const warningFindings = det.findings.filter((f) => f.severity === 'warning');

  const summaryLines: string[] = [
    `### ${det.moduleName} Operational Analysis`,
    focusTopic ? `**Focus:** ${focusTopic}` : '',
    `**Health Status:** ${criticalFindings.length > 0 ? 'CRITICAL ATTENTION REQUIRED' : warningFindings.length > 0 ? 'ATTENTION RECOMMENDED' : 'ALL PLATFORM METRICS VERIFIED'}`,
    '',
    `**Operational Metrics:**`,
    ...Object.entries(det.metrics).slice(0, 8).map(([k, v]) => `• ${k}: **${typeof v === 'boolean' ? (v ? 'YES' : 'NO') : String(v)}**`),
    '',
    `**Primary Findings (${det.findings.length}):**`,
    ...det.findings.slice(0, 6).map((f) => `• [${f.severity.toUpperCase()}] **${f.title}**: ${f.detail}`),
    '',
    `**Actionable Recommendations:**`,
    ...det.recommendations.map((r) => `• ${r}`),
  ];

  const summaryText = summaryLines.filter(Boolean).join('\n');

  recordDepartmentExecutionOutcome(normalizedDept, {
    ok: true,
    summary: `${det.findings.length} finding(s) (${criticalFindings.length} critical)`,
    durationMs,
    findingsCount: det.findings.length,
  });
  writeDepartmentMemoryLayer(normalizedDept, {
    layer: 'episodic',
    key: `scan_${Date.now()}`,
    summary: `${det.moduleName}: ${det.findings.length} findings (${criticalFindings.length} critical)`,
    data: det.metrics,
    accuracyTag: criticalFindings.length > 0 ? 'anomaly' : 'verified',
    sourceRef: `module_scan:${normalizedDept}`,
    writtenBy: actorEmail,
    allowWhenDisabled: true,
  });
  dispatchRelayMessage({
    senderAi: normalizedDept,
    receiverAi: 'guardian',
    missionId: `scan_${normalizedDept}`,
    taskId: `scan_${normalizedDept}_${Date.now()}`,
    priority: criticalFindings.length > 0 ? 'high' : 'normal',
    category: 'diagnostic',
    messageType: 'department_diagnostic',
    evidence: `${det.findings.length} deterministic findings checked by ${actorEmail}`,
    payloadSummary: `${det.moduleName} completed with ${criticalFindings.length} critical and ${warningFindings.length} warning finding(s).`,
    resultSummary: `${det.findings.length} finding(s) verified`,
    actor: actorEmail,
    actorRole: options?.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: Boolean(options?.isOwnerActor),
  });
  trackModelEngineUsage({ tokensEstimated: Math.max(120, Math.round(summaryText.length / 4)), costUsd: 0 });

  appendAiLog(db, {
    module: moduleId,
    eventType: 'response',
    actor: actorEmail,
    summary: `${det.moduleName} analysis completed`,
    details: `Findings: ${det.findings.length}`,
    modelUsed: 'local-deterministic',
    durationMs,
    status: 'ok',
  });
  saveDb(db);

  return {
    advisoryOnly: true,
    moduleId,
    moduleName: det.moduleName,
    generatedAt: new Date().toISOString(),
    durationMs,
    metrics: det.metrics,
    findings: det.findings,
    recommendations: det.recommendations,
    aiAvailable: true,
    aiStatusMessage: 'Analysis completed using live platform records.',
    aiSummary: summaryText,
    modelUsed: 'local-deterministic',
  };
}

function getDefaultFilesForFeature(feature: AiErrorFeature): string[] {
  switch (feature) {
    case 'admin_login':
      return ['src/components/AdminLoginView.tsx', 'src/context/AuthContext.tsx'];
    case 'registration_popup':
      return ['src/components/SquadRegistrationModal.tsx', 'src/components/TournamentDetailView.tsx'];
    case 'firebase_owner':
      return ['src/lib/firebase.ts', 'src/components/admin/SectionsSecurityAdmins.tsx'];
    case 'navigation':
      return ['src/App.tsx', 'src/components/Navbar.tsx'];
    case 'payments':
      return ['src/components/SquadRegistrationModal.tsx', 'src/components/admin/SectionsMatchesResultsPayments.tsx'];
    case 'database':
    case 'api':
      return ['server/routes.ts', 'src/lib/api.ts'];
    case 'ui':
    default:
      return ['src/App.tsx'];
  }
}

function copyDirRecursiveSync(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git' || entry.name === 'ai_checkpoints') {
        continue;
      }
      copyDirRecursiveSync(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export async function runIsolatedPatchTest(
  hunks: AiRepairPatchHunk[],
  proposalId: string
): Promise<AiIsolationTestResult> {
  const ranAt = new Date().toISOString();
  const checks: AiIsolationCheckItem[] = [];

  if (!Array.isArray(hunks) || hunks.length === 0) {
    return {
      ranAt,
      passed: false,
      checkType: 'Isolated Sandbox Verification',
      checks: [{ name: 'Patch Hunks Present', passed: false, output: 'No code patch hunks provided.' }],
      summary: 'Isolated verification failed: proposal contains zero patch hunks.',
    };
  }
  if (hunks.length > 5) {
    return {
      ranAt,
      passed: false,
      checkType: 'Isolated Sandbox Verification',
      checks: [{ name: 'Patch Scope Limit', passed: false, output: 'Max 5 hunks per repair proposal.' }],
      summary: 'Isolated verification failed: patch exceeds 5-hunk safety limit.',
    };
  }

  const patchedFileContents = new Map<string, string>();
  const workspaceRoot = path.resolve(process.cwd());

  for (let i = 0; i < hunks.length; i++) {
    const hunk = hunks[i];
    const resolved = resolveSafeWorkspaceFile(hunk.filePath);
    if (!resolved.ok) {
      checks.push({
        name: `Path Security Check (${hunk.filePath})`,
        passed: false,
        output: resolved.reason,
      });
      return {
        ranAt,
        passed: false,
        checkType: 'Isolated Sandbox Verification',
        checks,
        summary: `Security boundary check failed: ${resolved.reason}`,
      };
    }

    for (const rule of FORBIDDEN_CODE_PATTERNS) {
      if (rule.pattern.test(hunk.replaceText)) {
        checks.push({
          name: `Static Safety Scan (${resolved.relPath})`,
          passed: false,
          output: rule.reason,
        });
        return {
          ranAt,
          passed: false,
          checkType: 'Isolated Sandbox Verification',
          checks,
          summary: `Static security scan rejected hunk #${i + 1}: ${rule.reason}`,
        };
      }
    }

    const currentText = patchedFileContents.get(resolved.relPath) ?? fs.readFileSync(resolved.absPath, 'utf8');
    if (!hunk.findText || !currentText.includes(hunk.findText)) {
      checks.push({
        name: `Unique Hunk Match (${resolved.relPath})`,
        passed: false,
        output: 'findText did not match target file contents.',
      });
      return {
        ranAt,
        passed: false,
        checkType: 'Isolated Sandbox Verification',
        checks,
        summary: `Hunk #${i + 1} failed to match "${resolved.relPath}".`,
      };
    }
    const occurrences = currentText.split(hunk.findText).length - 1;
    if (occurrences !== 1) {
      checks.push({
        name: `Unique Hunk Match (${resolved.relPath})`,
        passed: false,
        output: `Expected exactly 1 match for findText, found ${occurrences}.`,
      });
      return {
        ranAt,
        passed: false,
        checkType: 'Isolated Sandbox Verification',
        checks,
        summary: `Ambiguous hunk #${i + 1} (${occurrences} matches) in "${resolved.relPath}".`,
      };
    }

    patchedFileContents.set(resolved.relPath, currentText.replace(hunk.findText, hunk.replaceText));
    checks.push({
      name: `Security & Hunk Match (${resolved.relPath})`,
      passed: true,
      output: 'Path safe, static scan clean, exact unique hunk matched.',
    });
  }

  // Create isolated temp sandbox and run tsc --noEmit on patched copy
  const sandboxDir = path.join(os.tmpdir(), `byh-sandbox-${proposalId}-${Date.now()}`);
  try {
    fs.mkdirSync(sandboxDir, { recursive: true });
    for (const dirName of ['src', 'server']) {
      const srcSub = path.join(workspaceRoot, dirName);
      if (fs.existsSync(srcSub)) {
        copyDirRecursiveSync(srcSub, path.join(sandboxDir, dirName));
      }
    }
    for (const fileName of ['tsconfig.json', 'package.json', 'firebase-applet-config.json']) {
      const srcFile = path.join(workspaceRoot, fileName);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, path.join(sandboxDir, fileName));
      }
    }
    const nmSrc = path.join(workspaceRoot, 'node_modules');
    const nmDest = path.join(sandboxDir, 'node_modules');
    if (fs.existsSync(nmSrc)) {
      fs.symlinkSync(nmSrc, nmDest, 'dir');
    }

    for (const [relPath, updatedContent] of patchedFileContents.entries()) {
      const targetInSandbox = path.join(sandboxDir, relPath);
      fs.mkdirSync(path.dirname(targetInSandbox), { recursive: true });
      fs.writeFileSync(targetInSandbox, updatedContent, 'utf8');
    }

    const tscBin = path.join(workspaceRoot, 'node_modules', '.bin', 'tsc');
    try {
      await execFileAsync(tscBin, ['--noEmit'], { cwd: sandboxDir, timeout: 30000 });
      checks.push({
        name: 'Isolated TypeScript Typecheck (tsc --noEmit)',
        passed: true,
        output: '0 TypeScript errors in isolated sandbox.',
      });
    } catch (tscErr) {
      const e = tscErr as { stdout?: string; stderr?: string; message?: string };
      const output = sanitizeLogText(`${e.stdout || ''}\n${e.stderr || ''}\n${e.message || ''}`, 600);
      checks.push({
        name: 'Isolated TypeScript Typecheck (tsc --noEmit)',
        passed: false,
        output: output || 'TypeScript check failed in isolated sandbox.',
      });
      return {
        ranAt,
        passed: false,
        checkType: 'Isolated Sandbox Verification',
        checks,
        summary: 'Isolated TypeScript check failed. Patch rejected before live apply.',
      };
    }

    return {
      ranAt,
      passed: true,
      checkType: 'Isolated Sandbox Verification',
      checks,
      summary: `All ${checks.length} isolated sandbox checks passed cleanly.`,
    };
  } finally {
    fs.rmSync(sandboxDir, { recursive: true, force: true });
  }
}

function createBackupCheckpoint(relPaths: string[], proposalId: string): string {
  if (!fs.existsSync(CHECKPOINTS_DIR)) {
    fs.mkdirSync(CHECKPOINTS_DIR, { recursive: true });
  }
  const checkpointId = `chk_${proposalId}_${Date.now()}`;
  const files: Record<string, string> = {};
  for (const rel of Array.from(new Set(relPaths))) {
    const resolved = resolveSafeWorkspaceFile(rel);
    if (resolved.ok) {
      files[resolved.relPath] = fs.readFileSync(resolved.absPath, 'utf8');
    }
  }
  const checkpointPath = path.join(CHECKPOINTS_DIR, `${checkpointId}.json`);
  fs.writeFileSync(
    checkpointPath,
    JSON.stringify({ checkpointId, createdAt: new Date().toISOString(), files }, null, 2),
    'utf8'
  );
  return checkpointId;
}

function restoreBackupCheckpoint(checkpointId: string): { ok: boolean; restoredFiles: string[]; error?: string } {
  const checkpointPath = path.join(CHECKPOINTS_DIR, `${checkpointId}.json`);
  if (!fs.existsSync(checkpointPath)) {
    return { ok: false, restoredFiles: [], error: `Checkpoint "${checkpointId}" not found.` };
  }
  const parsed = JSON.parse(fs.readFileSync(checkpointPath, 'utf8')) as {
    files: Record<string, string>;
  };
  const restored: string[] = [];
  for (const [relPath, content] of Object.entries(parsed.files || {})) {
    const resolved = resolveSafeWorkspaceFile(relPath);
    if (!resolved.ok) continue;
    fs.writeFileSync(resolved.absPath, content, 'utf8');
    restored.push(resolved.relPath);
  }
  return { ok: true, restoredFiles: restored };
}

export async function runGuardianVerification(
  db: BooyahDatabase,
  proposalId: string,
  actorEmail: string
): Promise<AiRepairProposal> {
  if (!Array.isArray(db.ai_repair_proposals)) db.ai_repair_proposals = [];
  const proposal = db.ai_repair_proposals.find((p) => p.id === proposalId);
  if (!proposal) {
    throw new Error('Repair proposal not found.');
  }

  const securityRisks: string[] = [];
  const sideEffects: string[] = [];
  const conflictingFindings: string[] = [];

  if (!proposal.codePatch || proposal.codePatch.length === 0) {
    securityRisks.push('Proposal has no verifiable code patch hunks.');
  }
  for (const h of proposal.codePatch) {
    const res = resolveSafeWorkspaceFile(h.filePath);
    if (!res.ok) securityRisks.push(res.reason);
    for (const rule of FORBIDDEN_CODE_PATTERNS) {
      if (rule.pattern.test(h.replaceText)) {
        securityRisks.push(`${h.filePath}: ${rule.reason}`);
      }
    }
  }

  if (!proposal.isolationTestResult?.passed) {
    conflictingFindings.push(
      `Isolated sandbox tests failed or were not passed: ${proposal.isolationTestResult?.summary || 'Missing test results'}`
    );
  }
  if (proposal.failureCount >= 2) {
    sideEffects.push(
      `Feature "${proposal.affectedFeature}" already has ${proposal.failureCount} previous failed repair attempt(s).`
    );
  }

  // Deterministic rejection gate — Guardian never approves failing/unsafe patches
  if (securityRisks.length > 0 || !proposal.isolationTestResult?.passed) {
    const review: AiGuardianReview = {
      reviewedAt: new Date().toISOString(),
      verdict: 'Rejected',
      modelUsed: null,
      aiVerified: false,
      securityRisks,
      sideEffects,
      testEvaluation: proposal.isolationTestResult?.summary || 'Isolated tests failed.',
      conflictingFindings,
      explanation:
        securityRisks[0] ||
        conflictingFindings[0] ||
        'Guardian blocked this repair because isolated tests or security checks failed.',
      independentAnalysis:
        'Independent deterministic Guardian verification blocked promotion due to failed isolated checks or security policy violation.',
    };
    proposal.guardianReview = review;
    proposal.approvalStatus = 'Guardian Rejected';
    proposal.updatedAt = review.reviewedAt;

    appendAiLog(db, {
      module: 'system_guardian',
      eventType: 'guardian_review',
      actor: actorEmail,
      summary: `Guardian REJECTED "${proposal.title}"`,
      details: review.explanation,
      status: 'warning',
    });
    raiseAiAlert(db, {
      dedupeKey: `guardian_reject:${proposal.id}`,
      severity: 'warning',
      category: 'Guardian Rejection',
      title: `Guardian rejected repair: ${proposal.title}`,
      message: review.explanation,
      cooldownMinutes: 5,
    });
    saveDb(db);
    return proposal;
  }

  const passed = proposal.isolationTestResult.passed;
  const verdict: AiGuardianReview['verdict'] =
    passed && sideEffects.length === 0 ? 'Approved' : 'Review Required';

  const review: AiGuardianReview = {
    reviewedAt: new Date().toISOString(),
    verdict,
    modelUsed: 'deterministic-rules-engine',
    aiVerified: true,
    securityRisks: [],
    sideEffects,
    testEvaluation: sanitizeLogText(proposal.isolationTestResult.summary, 400),
    conflictingFindings: [],
    explanation:
      verdict === 'Approved'
        ? 'Automated isolation sandbox verification, static type-check, and safety rule checks passed.'
        : 'Isolation sandbox check or safety rules identified concerns.',
    independentAnalysis: 'Static sandbox checks and policy verification passed with zero forbidden patterns.',
  };

  proposal.guardianReview = review;
  proposal.approvalStatus = verdict === 'Approved' ? 'Awaiting Admin Approval' : 'Guardian Rejected';
  proposal.updatedAt = review.reviewedAt;

  appendAiLog(db, {
    module: 'system_guardian',
    eventType: 'guardian_review',
    actor: actorEmail,
    summary: `Guardian ${verdict.toUpperCase()} "${proposal.title}"`,
    details: review.explanation,
    modelUsed: 'deterministic-rules-engine',
    status: verdict === 'Approved' ? 'ok' : 'warning',
  });

  raiseAiAlert(db, {
    dedupeKey: `guardian_done:${proposal.id}:${verdict}`,
    severity: verdict === 'Approved' ? 'info' : 'warning',
    category: verdict === 'Approved' ? 'Awaiting Admin Approval' : 'Guardian Rejection',
    title:
      verdict === 'Approved'
        ? `Repair awaiting Admin approval: ${proposal.title}`
        : `Repair ${verdict} by Guardian: ${proposal.title}`,
    message: review.explanation,
    cooldownMinutes: 5,
  });
  saveDb(db);
  return proposal;
}

export async function createAiRepairProposal(
  db: BooyahDatabase,
  admin: User,
  input: {
    errorId?: string;
    feature?: AiErrorFeature;
    targetFile?: string;
    issueDescription?: string;
    customPatchHunk?: AiRepairPatchHunk;
  }
): Promise<AiRepairProposal> {
  if (!Array.isArray(db.ai_repair_proposals)) db.ai_repair_proposals = [];

  const capturedErr = input.errorId
    ? (db.ai_error_events || []).find((e) => e.id === input.errorId) || null
    : null;
  const feature: AiErrorFeature = input.feature || capturedErr?.feature || 'other';
  const issueText = sanitizeLogText(
    input.issueDescription || capturedErr?.message || `Diagnostic repair check for ${feature}`,
    450
  );
  const signature = `${feature}:${(capturedErr?.message || issueText).slice(0, 80).toLowerCase()}`;

  // Prevent infinite repair loops (circuit breaker)
  const priorFailedCount = db.ai_repair_proposals.filter(
    (p) =>
      p.errorSignature === signature &&
      (p.approvalStatus === 'Guardian Rejected' ||
        p.approvalStatus === 'Apply Failed & Rolled Back' ||
        p.approvalStatus === 'Admin Rejected')
  ).length;

  if (priorFailedCount >= MAX_REPAIR_ATTEMPTS_PER_SIGNATURE && !input.customPatchHunk) {
    appendAiLog(db, {
      module: 'repair_engineer',
      eventType: 'failed_attempt',
      actor: admin.email,
      summary: `Circuit breaker stopped repeated repair attempts for "${feature}"`,
      details: `${priorFailedCount} prior failed attempts for signature "${signature}".`,
      status: 'error',
    });
    raiseAiAlert(db, {
      dedupeKey: `circuit_breaker:${signature}`,
      severity: 'critical',
      category: 'Repeated Repair Failure',
      title: `Repeated repair attempts halted (${feature})`,
      message: `${priorFailedCount} previous repair proposals failed for this issue. Manual Admin diagnosis required.`,
      cooldownMinutes: 20,
    });
    saveDb(db);
    throw new Error(
      `Repeated failed repair attempts detected (${priorFailedCount}x) for this issue. Automated proposals are paused for manual Admin intervention.`
    );
  }

  const proposalId = generateId('rep');
  let title = '';
  let rootCause = '';
  let explanation = '';
  let testingPlan = '';
  let codePatch: AiRepairPatchHunk[] = [];

  if (input.customPatchHunk) {
    title = `Manual/Drafted Repair: ${input.customPatchHunk.filePath}`;
    rootCause = issueText;
    explanation = input.customPatchHunk.rationale || 'Targeted code patch prepared for isolated testing & Guardian cross-check.';
    testingPlan = '1. Verify path safety & unique hunk match. 2. Run isolated tsc --noEmit sandbox check. 3. Submit to AI System Guardian.';
    codePatch = [input.customPatchHunk];
  } else {
    title = `Diagnostic Repair Proposal: ${feature}`;
    rootCause = sanitizeLogText(issueText, 500);
    explanation = `Automated analysis for ${feature}: ${capturedErr?.message || issueText}. Provide targeted customPatchHunk for isolated sandbox patch testing.`;
    testingPlan = 'Isolated sandbox compilation check & AST safety inspection.';
    codePatch = [];
  }

  const sourceFiles = Array.from(new Set(codePatch.map((h) => h.filePath)));
  const checkpointId = createBackupCheckpoint(sourceFiles, proposalId);
  const isolationTestResult = await runIsolatedPatchTest(codePatch, proposalId);

  const nowIso = new Date().toISOString();
  const proposal: AiRepairProposal = {
    id: proposalId,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdByAdminId: admin.id,
    createdByAdminEmail: admin.email,
    title,
    affectedFeature: feature,
    errorId: capturedErr?.id || null,
    errorSignature: signature,
    sourceFiles,
    rootCause,
    explanation,
    testingPlan,
    codePatch,
    checkpointId,
    isolationTestResult,
    guardianReview: null,
    approvalStatus: 'Awaiting Guardian',
    failureCount: priorFailedCount + (isolationTestResult.passed ? 0 : 1),
  };

  db.ai_repair_proposals.unshift(proposal);
  if (db.ai_repair_proposals.length > 50) {
    db.ai_repair_proposals = db.ai_repair_proposals.slice(0, 50);
  }

  appendAiLog(db, {
    module: 'repair_engineer',
    eventType: 'repair_proposal',
    actor: admin.email,
    summary: `Prepared repair proposal "${proposal.title}"`,
    details: `Isolated check: ${isolationTestResult.passed ? 'PASSED' : 'FAILED'} (${isolationTestResult.summary})`,
    modelUsed: input.customPatchHunk ? null : 'deterministic-rules-engine',
    status: isolationTestResult.passed ? 'ok' : 'warning',
  });
  appendAiLog(db, {
    module: 'repair_engineer',
    eventType: 'test_run',
    actor: admin.email,
    summary: `Isolated sandbox test ${isolationTestResult.passed ? 'PASSED' : 'FAILED'} for ${proposal.id}`,
    details: isolationTestResult.summary,
    status: isolationTestResult.passed ? 'ok' : 'error',
  });
  raiseAiAlert(db, {
    dedupeKey: `repair_created:${proposal.id}`,
    severity: 'info',
    category: 'Repair Proposal',
    title: `Repair proposal created: ${proposal.title}`,
    message: isolationTestResult.summary,
    cooldownMinutes: 5,
  });
  saveDb(db);

  // Immediately send to independent AI System Guardian
  return await runGuardianVerification(db, proposal.id, admin.email);
}

export async function applyApprovedRepair(
  db: BooyahDatabase,
  admin: User,
  proposalId: string,
  note?: string
): Promise<AiRepairProposal> {
  if (!Array.isArray(db.ai_repair_proposals)) db.ai_repair_proposals = [];
  const proposal = db.ai_repair_proposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Repair proposal not found.');

  const gate = evaluateAiExecutionGate({
    departmentId: 'auto_repair',
    actionType: 'apply_repair',
    capability: 'apply_patch',
    executionKind: 'owner_approved',
    automationKey: 'autoRepair',
    permissionLevel: 'OWNER_APPROVED_ACTION',
    actor: admin.email,
    actorRole: 'owner',
    isOwnerActor: true,
    ownerApproved: true,
    taskId: proposalId,
  });
  if (!gate.allowed) {
    throw new Error(gate.reason);
  }

  if (proposal.approvalStatus !== 'Awaiting Admin Approval' || proposal.guardianReview?.verdict !== 'Approved') {
    throw new Error(
      `Cannot apply repair: current status is "${proposal.approvalStatus}" (Guardian verdict: "${proposal.guardianReview?.verdict || 'Pending'}"). Guardian approval and Admin authorization are required.`
    );
  }

  // Refresh backup checkpoint right before live write
  const checkpointId = createBackupCheckpoint(proposal.sourceFiles, proposal.id);
  proposal.checkpointId = checkpointId;

  // Apply hunks cleanly
  try {
    for (const h of proposal.codePatch) {
      const resolved = resolveSafeWorkspaceFile(h.filePath);
      if (!resolved.ok) {
        throw new Error(resolved.reason);
      }
      const current = fs.readFileSync(resolved.absPath, 'utf8');
      const matches = current.split(h.findText).length - 1;
      if (matches !== 1) {
        throw new Error(`Live file "${resolved.relPath}" changed since proposal (expected 1 match, got ${matches}).`);
      }
      fs.writeFileSync(resolved.absPath, current.replace(h.findText, h.replaceText), 'utf8');
    }
  } catch (applyErr) {
    restoreBackupCheckpoint(checkpointId);
    const errMsg = applyErr instanceof Error ? applyErr.message : 'Failed writing live patch';
    proposal.approvalStatus = 'Apply Failed & Rolled Back';
    proposal.failureCount += 1;
    proposal.rolledBackAt = new Date().toISOString();
    proposal.updatedAt = proposal.rolledBackAt;
    appendAiLog(db, {
      module: 'repair_engineer',
      eventType: 'repair_rolled_back',
      actor: admin.email,
      summary: `Live patch apply aborted & rolled back for "${proposal.title}"`,
      details: errMsg,
      status: 'error',
    });
    saveDb(db);
    throw new Error(`Patch apply failed and rolled back cleanly: ${errMsg}`);
  }

  // Run final TypeScript verification after live apply
  const tscBin = path.join(process.cwd(), 'node_modules', '.bin', 'tsc');
  let finalPassed = false;
  let finalOutput = '';
  try {
    await execFileAsync(tscBin, ['--noEmit'], { cwd: process.cwd(), timeout: 30000 });
    finalPassed = true;
    finalOutput = 'Final TypeScript verification passed with 0 errors.';
  } catch (tscErr) {
    const e = tscErr as { stdout?: string; stderr?: string; message?: string };
    finalPassed = false;
    finalOutput = sanitizeLogText(`${e.stdout || ''}\n${e.stderr || ''}\n${e.message || ''}`, 600);
  }

  const nowIso = new Date().toISOString();
  proposal.finalTestResult = { ranAt: nowIso, passed: finalPassed, output: finalOutput };

  if (!finalPassed) {
    restoreBackupCheckpoint(checkpointId);
    proposal.approvalStatus = 'Apply Failed & Rolled Back';
    proposal.failureCount += 1;
    proposal.rolledBackAt = nowIso;
    proposal.updatedAt = nowIso;

    appendAiLog(db, {
      module: 'repair_engineer',
      eventType: 'repair_rolled_back',
      actor: admin.email,
      summary: `Final tests FAILED — automatically rolled back "${proposal.title}"`,
      details: finalOutput,
      status: 'error',
    });
    raiseAiAlert(db, {
      dedupeKey: `final_test_fail:${proposal.id}`,
      severity: 'critical',
      category: 'Repair Test Failed',
      title: `Final verification failed — patch rolled back (${proposal.title})`,
      message: finalOutput,
      cooldownMinutes: 5,
    });
    addAuditLog(db, admin, 'AI_REPAIR_ROLLED_BACK', 'ai_repair_proposal', proposal.id, `Rolled back ${proposal.title} after final test failure`);
    saveDb(db);
    return proposal;
  }

  proposal.approvalStatus = 'Approved & Applied';
  proposal.adminDecisionBy = admin.email;
  proposal.adminDecisionAt = nowIso;
  proposal.adminDecisionNote = sanitizeLogText(note || 'Approved by Admin after Guardian verification', 240);
  proposal.appliedAt = nowIso;
  proposal.updatedAt = nowIso;

  if (proposal.errorId) {
    const errRec = (db.ai_error_events || []).find((e) => e.id === proposal.errorId);
    if (errRec) errRec.resolved = true;
  }

  appendAiLog(db, {
    module: 'repair_engineer',
    eventType: 'admin_approval',
    actor: admin.email,
    summary: `Admin approved & applied "${proposal.title}"`,
    details: finalOutput,
    status: 'ok',
  });
  appendAiLog(db, {
    module: 'repair_engineer',
    eventType: 'repair_applied',
    actor: admin.email,
    summary: `Repair applied & verified (${proposal.sourceFiles.join(', ')})`,
    details: finalOutput,
    status: 'ok',
  });
  raiseAiAlert(db, {
    dedupeKey: `repair_verified:${proposal.id}`,
    severity: 'info',
    category: 'Repair Verified',
    title: `Repair verified & applied: ${proposal.title}`,
    message: finalOutput,
    cooldownMinutes: 5,
  });
  addAuditLog(db, admin, 'AI_REPAIR_APPLIED', 'ai_repair_proposal', proposal.id, `Applied AI repair "${proposal.title}"`);
  saveDb(db);
  return proposal;
}

export function rollbackAppliedRepair(
  db: BooyahDatabase,
  admin: User,
  proposalId: string,
  reason?: string
): AiRepairProposal {
  if (!Array.isArray(db.ai_repair_proposals)) db.ai_repair_proposals = [];
  const proposal = db.ai_repair_proposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Repair proposal not found.');
  if (!proposal.checkpointId) throw new Error('No backup checkpoint exists for this repair.');

  const restored = restoreBackupCheckpoint(proposal.checkpointId);
  if (!restored.ok) {
    throw new Error(restored.error || 'Checkpoint restore failed.');
  }

  const nowIso = new Date().toISOString();
  proposal.approvalStatus = 'Rolled Back';
  proposal.rolledBackAt = nowIso;
  proposal.updatedAt = nowIso;
  proposal.adminDecisionNote = sanitizeLogText(reason || 'Rolled back manually by Admin', 240);

  appendAiLog(db, {
    module: 'repair_engineer',
    eventType: 'repair_rolled_back',
    actor: admin.email,
    summary: `Admin rolled back "${proposal.title}"`,
    details: `Restored files: ${restored.restoredFiles.join(', ')}`,
    status: 'warning',
  });
  addAuditLog(db, admin, 'AI_REPAIR_MANUAL_ROLLBACK', 'ai_repair_proposal', proposal.id, `Rolled back ${proposal.title}`);
  saveDb(db);
  return proposal;
}

export function rejectRepairProposal(
  db: BooyahDatabase,
  admin: User,
  proposalId: string,
  note?: string,
  markManualReviewOnly = false
): AiRepairProposal {
  if (!Array.isArray(db.ai_repair_proposals)) db.ai_repair_proposals = [];
  const proposal = db.ai_repair_proposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Repair proposal not found.');

  const nowIso = new Date().toISOString();
  if (markManualReviewOnly) {
    proposal.manualReviewedBy = admin.email;
    proposal.manualReviewedAt = nowIso;
    proposal.adminDecisionNote = sanitizeLogText(note || 'Manually reviewed by Admin', 240);
    proposal.updatedAt = nowIso;
    appendAiLog(db, {
      module: 'system_guardian',
      eventType: 'admin_rejection',
      actor: admin.email,
      summary: `Admin logged manual review on Guardian-rejected proposal "${proposal.title}"`,
      details: proposal.adminDecisionNote,
      status: 'ok',
    });
  } else {
    proposal.approvalStatus = 'Admin Rejected';
    proposal.adminDecisionBy = admin.email;
    proposal.adminDecisionAt = nowIso;
    proposal.adminDecisionNote = sanitizeLogText(note || 'Rejected by Admin', 240);
    proposal.updatedAt = nowIso;
    appendAiLog(db, {
      module: 'repair_engineer',
      eventType: 'admin_rejection',
      actor: admin.email,
      summary: `Admin rejected repair proposal "${proposal.title}"`,
      details: proposal.adminDecisionNote,
      status: 'warning',
    });
  }
  saveDb(db);
  return proposal;
}

export function buildGuardianSecurityBriefing(db: BooyahDatabase): GuardianSecurityBriefing {
  const checkedAt = new Date().toISOString();
  const vaultHealth = inspectVaultHealth();
  const auditIntegrity = verifyAuditChain(db);
  const sysIntegrity = inspectSystemIntegrity(db, { autoInitBaseline: false });
  const ownerPolicy = getOwnerAliasPolicy();

  // Count duplicate open drift alerts without modifying anything
  const seenOpenDrift = new Set<string>();
  let duplicateAlertsCount = 0;
  for (const inc of db.security_incidents || []) {
    if (!inc.resolved && inc.type === 'CODE_OR_CONFIG_DRIFT') {
      const sig = `${inc.type}::${inc.route}::${inc.detail}`;
      if (seenOpenDrift.has(sig)) duplicateAlertsCount += 1;
      else seenOpenDrift.add(sig);
    }
  }

  // Detect any unexpected owner accounts or rule/policy drift (read-only!)
  const unexpectedOwners = (db.admin_accounts || []).filter(
    (a) => a.isOwner && a.active && !isRuntimeAuthorizedOwnerEmail(a.email)
  );
  const ownerAuthAnomaly = unexpectedOwners.length > 0;
  const unconfirmedAliases = ownerPolicy.aliases.filter((a) => !a.confirmedByOwner).length;
  const ownerAuthSummary = ownerAuthAnomaly
    ? `Unexpected Owner record detected: ${unexpectedOwners.map((o) => o.email).join(', ')}`
    : unconfirmedAliases > 0
    ? `${ownerPolicy.aliases.filter((a) => a.active).length} active Owner aliases (${unconfirmedAliases} awaiting explicit Owner verification confirmation).`
    : `All ${ownerPolicy.aliases.filter((a) => a.active).length} active Owner email alias(es) verified & confirmed.`;

  const deptReports: Array<{ id: AiDepartmentId; report: ReturnType<typeof buildDeterministicModuleReport> }> = [
    { id: 'security', report: buildDeterministicModuleReport(db, 'security') },
    { id: 'guardian', report: buildDeterministicModuleReport(db, 'guardian') },
    { id: 'database', report: buildDeterministicModuleReport(db, 'database') },
    { id: 'system_monitoring', report: buildDeterministicModuleReport(db, 'system_monitoring') },
  ];

  const departmentSignals = deptReports.map(({ id, report }) => {
    const critCount = report.findings.filter((f) => f.severity === 'critical').length;
    const warnCount = report.findings.filter((f) => f.severity === 'warning').length;
    const severity: 'info' | 'warning' | 'critical' =
      critCount > 0 ? 'critical' : warnCount > 0 ? 'warning' : 'info';
    const topFinding = report.findings[0]?.title || 'Healthy';
    return {
      departmentId: id,
      status: critCount > 0 ? 'Alert' : warnCount > 0 ? 'Attention' : 'Healthy',
      severity,
      summary: `${topFinding} (${report.findings.length} finding(s))`,
    };
  });

  const escalationsToOwner: string[] = [];
  if (vaultHealth.requiresOwnerRecovery) {
    escalationsToOwner.push(`Vault key action required: ${vaultHealth.detail}`);
  }
  if (!auditIntegrity.activeChainValid) {
    escalationsToOwner.push(`Audit hash chain tamper detected: ${auditIntegrity.detail}`);
  } else if (auditIntegrity.unverifiableCount > 0) {
    escalationsToOwner.push(
      `${auditIntegrity.unverifiableCount} pre-vault legacy audit log(s) marked Unverifiable (preserved read-only); active key chain intact.`
    );
  }
  if (sysIntegrity.driftCount > 0) {
    escalationsToOwner.push(
      `Integrity Monitor detected ${sysIntegrity.driftCount} modified/missing protected file(s). Verify before refreshing baseline.`
    );
  }
  if (sysIntegrity.untrackedCount > 0) {
    escalationsToOwner.push(
      `${sysIntegrity.untrackedCount} newly protected file(s) await Owner-reauthenticated baseline authorization.`
    );
  }
  if (duplicateAlertsCount > 0) {
    escalationsToOwner.push(
      `${duplicateAlertsCount} duplicate historical drift alert(s) can be safely triaged & marked dismissed-duplicate in Section 01.`
    );
  }
  if (ownerAuthAnomaly) {
    escalationsToOwner.push(ownerAuthSummary);
  } else if (unconfirmedAliases > 0) {
    escalationsToOwner.push(ownerAuthSummary);
  }

  let overallPosture: GuardianSecurityBriefing['overallPosture'] = 'Healthy';
  if (
    vaultHealth.requiresOwnerRecovery ||
    !auditIntegrity.activeChainValid ||
    sysIntegrity.driftCount > 0 ||
    ownerAuthAnomaly
  ) {
    overallPosture = 'Critical Alert';
  } else if (
    escalationsToOwner.length > 0 ||
    departmentSignals.some((s) => s.severity !== 'info')
  ) {
    overallPosture = 'Attention Required';
  }

  return {
    checkedAt,
    overallPosture,
    autonomousMutationsAllowed: false,
    vaultStatus: vaultHealth.status,
    auditChainStatus: auditIntegrity.statusLabel,
    integrityDriftCount: sysIntegrity.driftCount,
    untrackedIntegrityFiles: sysIntegrity.untrackedCount,
    duplicateAlertsCount,
    ownerAuthAnomaly,
    ownerAuthSummary,
    departmentSignals,
    escalationsToOwner,
  };
}

export function runMasterAiSecurityGuardian(
  db: BooyahDatabase,
  actorEmail: string,
  isOwnerActor: boolean,
  options?: { dispatchRelay?: boolean }
): GuardianSecurityBriefing {
  const briefing = buildGuardianSecurityBriefing(db);
  const scanMissionId = `sec_guard_${new Date().toISOString().slice(0, 13)}`;

  if (options?.dispatchRelay !== false) {
    for (const sig of briefing.departmentSignals) {
      dispatchRelayMessage({
        senderAi: sig.departmentId,
        receiverAi: 'master_ai',
        missionId: scanMissionId,
        priority: sig.severity === 'critical' ? 'critical' : sig.severity === 'warning' ? 'high' : 'normal',
        category: sig.severity === 'info' ? 'verification' : 'alert',
        evidence: `vault=${briefing.vaultStatus}; audit=${briefing.auditChainStatus}; drift=${briefing.integrityDriftCount}; dups=${briefing.duplicateAlertsCount}`,
        payloadSummary: sanitizeLogText(`[Guardian Watch] ${sig.departmentId}: ${sig.summary}`, 240),
        actor: actorEmail,
        actorRole: isOwnerActor ? 'owner' : 'admin',
        isOwnerActor,
        loopHops: 0,
      });

      recordDepartmentMemory(sig.departmentId, {
        key: `guardian_briefing_${briefing.checkedAt.slice(0, 10)}`,
        summary: sig.summary,
        data: {
          overallPosture: briefing.overallPosture,
          vaultStatus: briefing.vaultStatus,
          auditChainStatus: briefing.auditChainStatus,
          integrityDriftCount: briefing.integrityDriftCount,
        },
        accuracyTag: sig.severity === 'critical' ? 'anomaly' : 'verified',
      });
    }
  }

  appendAiLog(db, {
    module: 'system_guardian',
    eventType: 'guardian_review',
    actor: actorEmail,
    summary: `Master AI Security Guardian scan: ${briefing.overallPosture} (read-only)`,
    details: `${briefing.escalationsToOwner.length} Owner escalation(s); vault=${briefing.vaultStatus}; audit=${briefing.auditChainStatus}; drift=${briefing.integrityDriftCount}`,
    status:
      briefing.overallPosture === 'Critical Alert'
        ? 'error'
        : briefing.overallPosture === 'Attention Required'
        ? 'warning'
        : 'ok',
  });

  if (briefing.overallPosture === 'Critical Alert') {
    raiseAiAlert(db, {
      dedupeKey: `guardian_posture_${briefing.vaultStatus}_${briefing.auditChainStatus}_${briefing.integrityDriftCount}_${briefing.ownerAuthAnomaly}`,
      severity: 'critical',
      category: 'Master AI Security Guardian',
      title: 'Critical Security Posture Escalated to Project Owner',
      message: briefing.escalationsToOwner.slice(0, 2).join(' | ') || 'Owner review required.',
      cooldownMinutes: 15,
    });
  }

  return briefing;
}

export function runLearningCurationCycle(
  db: BooyahDatabase,
  actorEmail: string,
  isOwnerActor: boolean
): {
  ok: boolean;
  blocked?: boolean;
  reason: string;
  distilledCount: number;
  feedbackCount: number;
  knowledgeCount: number;
} {
  const started = Date.now();
  const gate = evaluateAiExecutionGate({
    departmentId: 'learning',
    actionType: 'knowledge_curation',
    capability: 'knowledge_curation',
    executionKind: 'manual_readonly',
    actor: actorEmail,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
  });
  if (!gate.allowed) {
    return {
      ok: false,
      blocked: true,
      reason: gate.reason,
      distilledCount: 0,
      feedbackCount: 0,
      knowledgeCount: 0,
    };
  }

  const infra = getAiInfrastructureState();
  const topicKnowledge = listTopicKnowledge();
  const anomalyEntries: string[] = [];
  let totalLayersScanned = 0;

  for (const deptId of ALL_DEPARTMENT_IDS) {
    const mem = infra.departmentMemories[deptId];
    if (!mem?.layers) continue;
    totalLayersScanned += ALL_MEMORY_LAYERS.length;
    for (const entry of mem.layers.feedback.entries.slice(0, 4)) {
      anomalyEntries.push(`[${deptId}] ${entry.summary}`);
    }
    for (const entry of mem.layers.episodic.entries.filter((e) => e.accuracyTag === 'anomaly').slice(0, 2)) {
      anomalyEntries.push(`[${deptId}] ${entry.summary}`);
    }
  }

  for (const topic of topicKnowledge.slice(0, 4)) {
    writeDepartmentMemoryLayer('learning', {
      layer: 'knowledge',
      key: `topic_sync_${topic.topicKey}`,
      summary: `Consolidated Research topic "${topic.title}" (${topic.confidenceScorePct}%): ${topic.summary.slice(0, 140)}`,
      data: { topicKey: topic.topicKey, sourceCount: topic.sourceUrls.length, confidence: topic.confidenceScorePct },
      accuracyTag: 'verified',
      sourceRef: `research_topic:${topic.topicKey}`,
      confidence: topic.confidenceScorePct,
      writtenBy: 'learning',
      allowWhenDisabled: true,
    });
  }

  if (anomalyEntries.length > 0) {
    writeDepartmentMemoryLayer('learning', {
      layer: 'procedural',
      key: `playbook_${Date.now()}`,
      summary: `Distilled ${anomalyEntries.length} cross-department error/feedback lesson(s) for triage prioritization.`,
      data: { sampleLessons: anomalyEntries.slice(0, 5) },
      accuracyTag: 'advisory',
      sourceRef: 'learning:curation',
      writtenBy: 'learning',
      allowWhenDisabled: true,
    });
  } else {
    writeDepartmentMemoryLayer('learning', {
      layer: 'procedural',
      key: `playbook_${Date.now()}`,
      summary: `Curated ${totalLayersScanned} memory layers across ${ALL_DEPARTMENT_IDS.length} departments with zero recurring anomalies.`,
      data: { totalLayersScanned, topicKnowledgeCount: topicKnowledge.length },
      accuracyTag: 'verified',
      sourceRef: 'learning:curation',
      writtenBy: 'learning',
      allowWhenDisabled: true,
    });
  }

  const learningMem = getAiInfrastructureState().departmentMemories.learning;
  const distilledCount = topicKnowledge.slice(0, 4).length + 1;
  const durationMs = Date.now() - started;

  recordDepartmentExecutionOutcome('learning', {
    ok: true,
    summary: `Curated ${totalLayersScanned} layers; distilled ${distilledCount} lesson(s)`,
    durationMs,
    findingsCount: distilledCount,
  });

  dispatchRelayMessage({
    senderAi: 'learning',
    receiverAi: 'master_ai',
    missionId: `lrn_curate_${Date.now()}`,
    priority: anomalyEntries.length > 0 ? 'high' : 'normal',
    category: 'learning',
    messageType: 'learning_curation_summary',
    evidence: `${totalLayersScanned} layers audited, ${topicKnowledge.length} topics synced, ${anomalyEntries.length} feedback alerts`,
    payloadSummary: `Learning AI curated 5-layer memory across ${ALL_DEPARTMENT_IDS.length} departments (${distilledCount} new insights).`,
    actor: actorEmail,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
  });

  appendAiLog(db, {
    module: 'learning',
    eventType: 'learning_cycle',
    actor: actorEmail,
    summary: `Learning AI curated 5-layer memory (${distilledCount} entries distilled)`,
    details: `Scanned ${totalLayersScanned} layers · Topic Knowledge synced: ${topicKnowledge.length} · Feedback alerts: ${anomalyEntries.length}`,
    durationMs,
    status: 'ok',
  });
  saveDb(db);

  return {
    ok: true,
    reason: `Curated ${totalLayersScanned} memory layers cleanly.`,
    distilledCount,
    feedbackCount: learningMem?.layers?.feedback?.entryCount || 0,
    knowledgeCount: learningMem?.layers?.knowledge?.entryCount || 0,
  };
}

export function getAiDashboardSnapshot(db: BooyahDatabase) {
  const logs = db.ai_system_logs || [];
  const errors = db.ai_error_events || [];
  const proposals = db.ai_repair_proposals || [];
  const alerts = db.ai_alerts || [];
  const controlState = getAiControlState();
  const infra = getAiInfrastructureState();
  const guardianSecurityBriefing = buildGuardianSecurityBriefing(db);
  const researchReports = listResearchReports();
  const topicKnowledge = listTopicKnowledge();
  const selfImprovementCycles = listSelfImprovementCycles();

  const modules: AiModuleStatusInfo[] = MODULE_META.map((m) => {
    const deptId = normalizeDepartmentId(m.id);
    const deptState = controlState.departments[deptId];
    const lastLog = logs.find((l) => l.module === m.id || l.module === deptId) || null;
    let status: AiModuleStatusInfo['status'] = 'Operational';
    if (!deptState?.enabled) {
      status = 'Configuration Required';
    } else if (lastLog?.status === 'error' || deptState?.healthStatus === 'error') {
      status = 'Degraded';
    }
    return {
      id: m.id,
      name: m.name,
      role: m.role,
      status,
      deterministicReady: Boolean(deptState?.enabled),
      aiSynthesisReady: Boolean(deptState?.enabled && controlState.globalAutonomousAi),
      lastRunAt: deptState?.lastExecutionAt || lastLog?.timestamp || null,
      lastStatus: lastLog?.status || null,
      lastSummary: deptState?.lastResult || lastLog?.summary || null,
    };
  });

  const unresolvedErrors = errors.filter((e) => !e.resolved);
  const failedRepairAttempts = proposals.filter(
    (p) =>
      p.approvalStatus === 'Guardian Rejected' ||
      p.approvalStatus === 'Apply Failed & Rolled Back' ||
      p.failureCount > 0
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    apiStatus: {
      configured: true,
      model: infra.modelEngine.activeEngine,
      statusText: controlState.globalAutonomousAi
        ? 'Global AI ON · Controlled Rules Engine Active'
        : 'Global AI PAUSED (OFF) · Core Platform Protected',
    },
    controlCenter: {
      version: controlState.version,
      updatedAt: controlState.updatedAt,
      updatedBy: controlState.updatedBy,
      globalAutonomousAi: controlState.globalAutonomousAi,
      automations: controlState.automations,
      automationMeta: getAutomationMetaList(),
      departments: Object.values(controlState.departments),
      configHistory: controlState.configHistory.slice(0, 30),
      auditLogs: controlState.auditLogs.slice(0, 120),
    },
    masterAi: {
      missions: infra.missions.slice(0, 40),
      relayMessages: infra.relayMessages.slice(0, 80),
    },
    research: {
      reports: researchReports.slice(0, 25),
      topicKnowledge: topicKnowledge.slice(0, 40),
      totalReports: researchReports.length,
      failedReports: researchReports.filter((r) => r.status === 'Failed').length,
      searchApiConfigured: Boolean(
        process.env.BOOYAH_SEARCH_API_KEY?.trim() || process.env.SERPER_API_KEY?.trim()
      ),
    },
    selfImprovementCycles: selfImprovementCycles.slice(0, 25),
    infrastructure: {
      taskQueue: infra.taskQueue.slice(0, 80),
      schedulerRunning: infra.schedulerRunning,
      schedulerIntervalSeconds: infra.schedulerIntervalSeconds,
      lastSchedulerTickAt: infra.lastSchedulerTickAt,
      lastSchedulerOutcome: infra.lastSchedulerOutcome,
      modelEngine: infra.modelEngine,
      departmentMemories: Object.values(infra.departmentMemories).map((mem) => ({
        departmentId: mem.departmentId,
        schemaVersion: mem.schemaVersion || 2,
        updatedAt: mem.updatedAt,
        entryCount: mem.entryCount,
        sizeBytes: mem.sizeBytes,
        integrityHash: mem.integrityHash,
        entries: mem.entries.slice(0, 25),
        layers: mem.layers
          ? {
              working: { ...mem.layers.working, entries: mem.layers.working.entries.slice(0, 12) },
              episodic: { ...mem.layers.episodic, entries: mem.layers.episodic.entries.slice(0, 12) },
              knowledge: { ...mem.layers.knowledge, entries: mem.layers.knowledge.entries.slice(0, 12) },
              procedural: { ...mem.layers.procedural, entries: mem.layers.procedural.entries.slice(0, 12) },
              feedback: { ...mem.layers.feedback, entries: mem.layers.feedback.entries.slice(0, 12) },
            }
          : undefined,
      })),
      memoryBackups: infra.memoryBackups,
    },
    guardianMonitoring: {
      guardianActive: controlState.departments.guardian.enabled,
      modulesOperational: Object.values(controlState.departments).filter((d) => d.enabled).length,
      totalModules: Object.values(controlState.departments).length,
      recentApiErrors: logs.filter((l) => l.status === 'error').length,
      unresolvedRuntimeErrors: unresolvedErrors.length,
      pendingProposalsCount: proposals.filter(
        (p) => p.approvalStatus === 'Awaiting Guardian' || p.approvalStatus === 'Awaiting Admin Approval'
      ).length,
      failedRepairAttempts,
      unacknowledgedAlerts: alerts.filter((a) => !a.acknowledged).length,
    },
    guardianSecurityBriefing,
    lastDetectedError: unresolvedErrors[0] || errors[0] || null,
    modules,
    capturedErrors: errors.slice(0, 40),
    repairProposals: proposals.slice(0, 30),
    alerts: alerts.slice(0, 40),
    logs: logs.slice(0, 80),
  };
}
