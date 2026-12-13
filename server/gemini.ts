import type { BooyahDatabase, RegistrationTrendEntry } from './types.ts';

export interface DeterministicFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category:
    | 'Duplicate UID'
    | 'Suspicious UTR / Payment'
    | 'Slot Integrity'
    | 'Schedule & Room Readiness'
    | 'Security & Audit'
    | 'Platform Health';
  title: string;
  detail: string;
  affectedCount: number;
}

export interface DeterministicHealthReport {
  generatedAt: string;
  metrics: {
    totalPlayers: number;
    suspendedPlayers: number;
    activeTournaments: number;
    confirmedSquads: number;
    availableSlots: number;
    totalRegistrations: number;
    pendingPayments: number;
    pendingPlayerVerifications: number;
    liveSponsorMatches: number;
    openDisputes: number;
  };
  findings: DeterministicFinding[];
  registrationTrends: RegistrationTrendEntry[];
}

export interface AiAnalysisResponse {
  advisoryOnly: true;
  deterministicReport: DeterministicHealthReport;
  aiAvailable: boolean;
  aiStatusMessage: string;
  aiSummary: string | null;
  modelUsed: string | null;
}

export interface AiAskResponse {
  advisoryOnly: true;
  aiAvailable: boolean;
  aiStatusMessage: string;
  answer: string | null;
  deterministicHighlights: string[];
  modelUsed: string | null;
}


export function computeRegistrationTrends(db: BooyahDatabase): RegistrationTrendEntry[] {
  return db.tournaments.map((t) => {
    const tourRegs = db.registrations.filter(
      (r) => r.tournamentId === t.id && r.status !== 'Cancelled'
    );
    const confirmedSquads = tourRegs.filter((r) => r.status === 'Confirmed').length;
    const heldSlots = tourRegs.filter((r) => r.slotNumber !== null).length;
    const pendingSquads = tourRegs.filter(
      (r) => r.status === 'Pending Payment' || r.status === 'Pending Verification'
    ).length;
    const availableSlots = Math.max(0, t.maxSlots - heldSlots);
    const fillPercent = t.maxSlots > 0 ? Math.min(100, Math.round((confirmedSquads / t.maxSlots) * 100)) : 0;
    return {
      tournamentId: t.id,
      title: t.title,
      status: t.status,
      maxSlots: t.maxSlots,
      confirmedSquads,
      pendingSquads,
      availableSlots,
      fillPercent,
    };
  });
}

export function buildDeterministicHealthReport(db: BooyahDatabase): DeterministicHealthReport {
  const findings: DeterministicFinding[] = [];
  const activeRegs = db.registrations.filter((r) => r.status !== 'Cancelled');
  const trends = computeRegistrationTrends(db);

  // 1. Duplicate Free Fire UIDs across active squads within the same tournament
  const duplicateUidTournaments: string[] = [];
  for (const tour of db.tournaments) {
    const uidCounts = new Map<string, number>();
    const tourRegs = activeRegs.filter((r) => r.tournamentId === tour.id);
    for (const r of tourRegs) {
      const seenInReg = new Set<string>();
      for (const p of r.roster || []) {
        const uid = String(p.ffUid || '').trim();
        if (!uid) continue;
        if (seenInReg.has(uid)) {
          uidCounts.set(uid, (uidCounts.get(uid) || 0) + 1);
        } else {
          seenInReg.add(uid);
          uidCounts.set(uid, (uidCounts.get(uid) || 0) + 1);
        }
      }
    }
    const dups = Array.from(uidCounts.entries()).filter(([, c]) => c > 1);
    if (dups.length > 0) {
      duplicateUidTournaments.push(`${tour.title} (${dups.length} UID collision${dups.length > 1 ? 's' : ''})`);
    }
  }
  if (duplicateUidTournaments.length > 0) {
    findings.push({
      id: 'find_dup_uid',
      severity: 'critical',
      category: 'Duplicate UID',
      title: 'Duplicate Free Fire UID detected across active entries',
      detail: `Manual roster audit recommended in: ${duplicateUidTournaments.join('; ')}.`,
      affectedCount: duplicateUidTournaments.length,
    });
  }

  // 2. Duplicate / Reused UTR / Transaction Reference check
  const utrMap = new Map<string, number>();
  for (const p of db.payments) {
    if (p.status === 'Rejected' || p.gatewayMethod === 'System') continue;
    const ref = String(p.transactionRef || '').trim().toUpperCase();
    if (!ref || ref.startsWith('FREE-')) continue;
    utrMap.set(ref, (utrMap.get(ref) || 0) + 1);
  }
  const dupUtrs = Array.from(utrMap.entries()).filter(([, count]) => count > 1);
  if (dupUtrs.length > 0) {
    findings.push({
      id: 'find_dup_utr',
      severity: 'critical',
      category: 'Suspicious UTR / Payment',
      title: 'Reused or duplicate UPI UTR reference detected',
      detail: `${dupUtrs.length} transaction reference(s) appear more than once across non-rejected payments (${dupUtrs.map(([u]) => u).slice(0, 4).join(', ')}). Review manually before verifying.`,
      affectedCount: dupUtrs.length,
    });
  }

  // 3. Pending UPI Payments Queue & Old Pending Items
  const pendingPayments = db.payments.filter((p) => p.status === 'Pending');
  if (pendingPayments.length > 0) {
    const staleCount = pendingPayments.filter(
      (p) => Date.now() - new Date(p.createdAt).getTime() > 6 * 3600 * 1000
    ).length;
    findings.push({
      id: 'find_pending_pay',
      severity: staleCount > 0 ? 'warning' : 'info',
      category: 'Suspicious UTR / Payment',
      title: `${pendingPayments.length} Pending UPI payment(s) awaiting Admin review`,
      detail:
        staleCount > 0
          ? `${staleCount} submission(s) have waited over 6 hours. Verify UTRs in Pending Payments or request re-submission.`
          : 'Review submitted UTR references in Section 04 (Pending Payments).',
      affectedCount: pendingPayments.length,
    });
  }

  // 4. Slot Capacity & Same-Slot Conflict Checks
  for (const tour of db.tournaments) {
    const tourRegs = activeRegs.filter((r) => r.tournamentId === tour.id);
    const confirmedCount = tourRegs.filter((r) => r.status === 'Confirmed').length;
    if (confirmedCount > tour.maxSlots) {
      findings.push({
        id: `find_overbook_${tour.id}`,
        severity: 'critical',
        category: 'Slot Integrity',
        title: `Slot overbooking detected in ${tour.title}`,
        detail: `${confirmedCount} confirmed squads exceed maxSlots (${tour.maxSlots}). Reconcile in Slot Management.`,
        affectedCount: confirmedCount - tour.maxSlots,
      });
    }
    const slotHolders = new Map<number, number>();
    for (const r of tourRegs) {
      if (r.slotNumber !== null) {
        slotHolders.set(r.slotNumber, (slotHolders.get(r.slotNumber) || 0) + 1);
      }
    }
    const collisions = Array.from(slotHolders.entries()).filter(([, c]) => c > 1);
    if (collisions.length > 0) {
      findings.push({
        id: `find_slot_col_${tour.id}`,
        severity: 'critical',
        category: 'Slot Integrity',
        title: `Duplicate slot assignment in ${tour.title}`,
        detail: `Slot number(s) ${collisions.map(([s]) => `#${s}`).join(', ')} assigned to multiple active squads.`,
        affectedCount: collisions.length,
      });
    }
  }

  // 5. Missing Matches / Unreleased Room Credentials near Start Time
  const soonThresholdMs = Date.now() + 24 * 3600 * 1000;
  for (const tour of db.tournaments) {
    if (tour.status !== 'Upcoming' && tour.status !== 'Live') continue;
    const startMs = new Date(tour.startTime).getTime();
    const tourMatches = db.tournament_matches.filter((m) => m.tournamentId === tour.id);
    if (tourMatches.length === 0) {
      findings.push({
        id: `find_nomatch_${tour.id}`,
        severity: 'warning',
        category: 'Schedule & Room Readiness',
        title: `No lobby match scheduled for ${tour.title}`,
        detail: 'Create at least one match in Match Management before start time.',
        affectedCount: 1,
      });
    } else if (startMs <= soonThresholdMs) {
      const missingCreds = tourMatches.filter((m) => !m.roomId?.trim() || !m.roomPassword?.trim());
      if (missingCreds.length > 0) {
        findings.push({
          id: `find_noroom_${tour.id}`,
          severity: tour.status === 'Live' ? 'critical' : 'warning',
          category: 'Schedule & Room Readiness',
          title: `Room ID/Password not yet entered for ${tour.title}`,
          detail: `${missingCreds.length} match(es) starting within 24h are missing Room ID/Password in Room Security.`,
          affectedCount: missingCreds.length,
        });
      }
    }
  }

  // 6. Security & Audit Log Checks
  const recentLogs = db.audit_logs.slice(0, 100);
  const failedAdminLogins = recentLogs.filter((l) => /FAIL|DENIED|LOCK/i.test(l.action));
  if (failedAdminLogins.length > 0) {
    findings.push({
      id: 'find_sec_logins',
      severity: failedAdminLogins.length >= 3 ? 'warning' : 'info',
      category: 'Security & Audit',
      title: `${failedAdminLogins.length} recent Admin authentication warning(s)`,
      detail: 'Inspect Admin Audit Log for denied attempts or blocked sign-ins.',
      affectedCount: failedAdminLogins.length,
    });
  }

  // 7. Pending 4-Player Verifications & Open Disputes
  const pendingVerifs = activeRegs.filter(
    (r) => (r.playerVerificationStatus || 'PENDING') === 'PENDING'
  ).length;
  if (pendingVerifs > 0) {
    findings.push({
      id: 'find_pending_verif',
      severity: 'info',
      category: 'Platform Health',
      title: `${pendingVerifs} squad registration(s) awaiting 4-player verification`,
      detail: 'Review individual player Free Fire UIDs and IGNs in Player Verification before confirming slots.',
      affectedCount: pendingVerifs,
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'find_clean',
      severity: 'info',
      category: 'Platform Health',
      title: 'All integrity checks passed',
      detail: 'No duplicate UIDs, duplicate UTRs, slot conflicts, or overdue rooms were detected.',
      affectedCount: 0,
    });
  }

  const confirmedSquads = activeRegs.filter((r) => r.status === 'Confirmed').length;
  const availableSlots = trends.reduce((acc, t) => acc + (t.status === 'Upcoming' ? t.availableSlots : 0), 0);
  const sponsorMatches = db.sponsor_matches || [];

  return {
    generatedAt: new Date().toISOString(),
    metrics: {
      totalPlayers: db.users.filter((u) => u.role === 'player').length,
      suspendedPlayers: db.users.filter((u) => u.status === 'suspended').length,
      activeTournaments: db.tournaments.filter((t) => t.status === 'Upcoming' || t.status === 'Live').length,
      confirmedSquads,
      availableSlots,
      totalRegistrations: activeRegs.length,
      pendingPayments: pendingPayments.length,
      pendingPlayerVerifications: pendingVerifs,
      liveSponsorMatches: sponsorMatches.filter((s) => s.published && s.isLive).length,
      openDisputes: db.disputes.filter((d) => d.status === 'Open' || d.status === 'Under Review').length,
    },
    findings,
    registrationTrends: trends,
  };
}

export async function runAdminAiAnalysis(
  db: BooyahDatabase,
  focusTopic?: string
): Promise<AiAnalysisResponse> {
  const deterministicReport = buildDeterministicHealthReport(db);
  const criticalFindings = deterministicReport.findings.filter((f) => f.severity === 'critical');
  const warningFindings = deterministicReport.findings.filter((f) => f.severity === 'warning');
  const totalFindings = deterministicReport.findings.length;

  const lines: string[] = [
    `### Operational Health & Fair-Play Audit`,
    focusTopic ? `**Focus Area:** ${focusTopic}` : '',
    `**System Integrity Status:** ${criticalFindings.length > 0 ? 'CRITICAL ATTENTION REQUIRED' : warningFindings.length > 0 ? 'ATTENTION RECOMMENDED' : 'ALL PLATFORM CHECKS VERIFIED'}`,
    '',
    `**Key Metrics Snapshot:**`,
    `• Active Tournaments: **${deterministicReport.metrics.activeTournaments}**`,
    `• Confirmed Squads: **${deterministicReport.metrics.confirmedSquads}** (Available Slots: **${deterministicReport.metrics.availableSlots}**)`,
    `• Pending Verifications: **${deterministicReport.metrics.pendingPlayerVerifications}** | Pending Payments: **${deterministicReport.metrics.pendingPayments}**`,
    `• Open Disputes: **${deterministicReport.metrics.openDisputes}** | Live Sponsor Matches: **${deterministicReport.metrics.liveSponsorMatches}**`,
    '',
    `**Primary Findings & Advisory Priorities (${totalFindings} total):**`,
    ...deterministicReport.findings.slice(0, 8).map((f) => `• [${f.severity.toUpperCase()}] **${f.title}**: ${f.detail}`),
    '',
    `**Recommended Actions for Administrators:**`,
    criticalFindings.length > 0
      ? `• Immediately review and resolve ${criticalFindings.length} critical finding(s) in Section 02, 03, or 11.`
      : `• Routine operational checks clear. Continue monitoring registration queues and match progression.`,
    deterministicReport.metrics.pendingPayments > 0
      ? `• ${deterministicReport.metrics.pendingPayments} payment(s) pending manual UTR verification in Section 03.`
      : `• Payment queue clear.`,
    deterministicReport.metrics.openDisputes > 0
      ? `• ${deterministicReport.metrics.openDisputes} player dispute(s) require Admin review in Section 07.`
      : `• Dispute queue clear.`,
  ];

  return {
    advisoryOnly: true,
    deterministicReport,
    aiAvailable: true,
    aiStatusMessage: 'Deterministic operations report compiled successfully.',
    aiSummary: lines.filter(Boolean).join('\n'),
    modelUsed: 'deterministic-rules-engine',
  };
}

export async function askAdminAiAssistant(
  db: BooyahDatabase,
  question: string
): Promise<AiAskResponse> {
  const cleanQ = question.trim().slice(0, 600);
  const report = buildDeterministicHealthReport(db);
  const highlights = report.findings.map((f) => `[${f.severity.toUpperCase()}] ${f.title}: ${f.detail}`);

  const qLower = cleanQ.toLowerCase();
  let answer: string;

  if (qLower.includes('confirmed') || qLower.includes('squad') || qLower.includes('team')) {
    answer = `Currently there are **${report.metrics.confirmedSquads}** confirmed squads across active tournaments, with **${report.metrics.availableSlots}** open slots remaining. Pending payments: **${report.metrics.pendingPayments}**; Pending verifications: **${report.metrics.pendingPlayerVerifications}**.`;
  } else if (qLower.includes('tournament') || qLower.includes('active') || qLower.includes('slot')) {
    const tourSummaries = report.registrationTrends.slice(0, 5).map(
      (t) => `• **${t.title}** (${t.status}): ${t.confirmedSquads}/${t.maxSlots} squads (${t.fillPercent}% full, ${t.availableSlots} available)`
    );
    answer = `There are **${report.metrics.activeTournaments}** active tournaments currently listed:\n${tourSummaries.join('\n')}`;
  } else if (qLower.includes('payment') || qLower.includes('utr') || qLower.includes('money') || qLower.includes('fee')) {
    const payFindings = report.findings.filter((f) => f.category === 'Suspicious UTR / Payment');
    answer = `Payment status: **${report.metrics.pendingPayments}** payments awaiting verification. ${payFindings.length > 0 ? `Flagged payment items: ${payFindings.map((p) => p.title).join('; ')}` : 'No suspicious UTR collisions detected.'}`;
  } else if (qLower.includes('dispute') || qLower.includes('complaint') || qLower.includes('issue')) {
    answer = `There are **${report.metrics.openDisputes}** open match dispute(s) requiring review. Check Section 07 for player evidence and claims.`;
  } else if (qLower.includes('player') || qLower.includes('user') || qLower.includes('ban') || qLower.includes('suspended')) {
    answer = `Platform player metrics: **${report.metrics.totalPlayers}** registered players, **${report.metrics.suspendedPlayers}** suspended/restricted.`;
  } else if (qLower.includes('security') || qLower.includes('health') || qLower.includes('audit')) {
    const crit = report.findings.filter((f) => f.severity === 'critical');
    answer = `Platform health overview: **${report.findings.length}** findings detected (${crit.length} critical). System integrity checks, fail-closed security gates, and audit logging are active.`;
  } else {
    answer = `Operational query response for "${cleanQ}": Platform currently has **${report.metrics.activeTournaments}** active tournaments, **${report.metrics.confirmedSquads}** confirmed squads, **${report.metrics.pendingPayments}** pending payments, and **${report.findings.length}** active operational findings.`;
  }

  return {
    advisoryOnly: true,
    aiAvailable: true,
    aiStatusMessage: 'Operational intelligence query resolved.',
    answer,
    deterministicHighlights: highlights,
    modelUsed: 'deterministic-rules-engine',
  };
}
