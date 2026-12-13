import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  Edit3,
  FileCode2,
  FileSpreadsheet,
  FlaskConical,
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAdminAuth, type OwnerVerificationSummary } from '../../admin-portal/AdminAuthContext';
import { adminApiFetch, formatDateTime, getAdminToken } from '../../lib/api';
import {
  deriveAdminEffectiveStatus,
  getAdminStableTargetKey,
  type AdminStatusActionType,
} from '../../lib/adminRecordResolver';
import { isInsideIframe } from '../../lib/firebase';
import {
  executeNonDestructiveLegacyMigration,
  previewLegacyFirestoreMigration,
  type MigrationDryRunSummary,
  type MigrationExecuteResult,
} from '../../lib/firestoreMigrationBridge';
import type {
  AdminAccountInfo,
  AdminSectionId,
  AuditIntegritySummary,
  BackupSandboxTestResult,
  GuardianSecurityBriefing,
  OwnerAliasPolicyState,
  OwnerSecurityOverview,
  VaultHealthSummary,
} from '../../types';
import { ADMIN_SECTIONS, type AdminOverviewData } from './adminTypes';

interface SectionsSecurityAdminsProps {
  section: '01' | '02';
  data: AdminOverviewData;
  currentAdmin: AdminAccountInfo;
  sessionRemaining: string;
  onOpenReauth: () => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const DEFAULT_SUBADMIN_PERMS: AdminSectionId[] = [
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
];

export function Section01SecurityControl({
  data,
  currentAdmin,
  sessionRemaining,
  onOpenReauth,
  onNotify,
  onError,
}: Omit<SectionsSecurityAdminsProps, 'section'>) {
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(
    data.settings?.sessionTimeoutMinutes ?? 30
  );
  const [reauthWindowMinutes, setReauthWindowMinutes] = useState(
    data.settings?.reauthWindowMinutes ?? 10
  );
  const [requireVerifiedEmail, setRequireVerifiedEmail] = useState(
    data.settings?.requireVerifiedEmail ?? true
  );
  const [maintenanceMode, setMaintenanceMode] = useState(
    data.settings?.maintenanceMode ?? false
  );
  const [autoCloseFullTournaments, setAutoCloseFullTournaments] = useState(
    data.settings?.autoCloseFullTournaments ?? true
  );
  const {
    firebaseStatus,
    refreshFirebaseStatus,
    verifyOwnerFirebase,
    verifyOwnerSectionRedirect,
    redirectFeedback,
    clearRedirectFeedback,
  } = useAdminAuth();
  const [saving, setSaving] = useState(false);
  const [verifyingOwner, setVerifyingOwner] = useState(false);
  const [ownerDiag, setOwnerDiag] = useState<OwnerVerificationSummary | null>(null);
  const [ownerPopupBlocked, setOwnerPopupBlocked] = useState(false);

  // Owner Security, Emergency, Integrity & Backup State
  const [ownerSec, setOwnerSec] = useState<OwnerSecurityOverview | null>(null);
  const [ownerSecLoading, setOwnerSecLoading] = useState(false);
  const [lockdownReasonInput, setLockdownReasonInput] = useState(
    data.settings?.lockdownReason || ''
  );
  const [shutdownMsgInput, setShutdownMsgInput] = useState(
    data.settings?.shutdownMessage || ''
  );
  const [backupLabelInput, setBackupLabelInput] = useState('Owner Security Snapshot');
  const [busyOwnerAction, setBusyOwnerAction] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [sandboxTestResult, setSandboxTestResult] = useState<BackupSandboxTestResult | null>(null);
  const [migrationPreview, setMigrationPreview] = useState<MigrationDryRunSummary | null>(null);
  const [migrationResult, setMigrationResult] = useState<MigrationExecuteResult | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);

  // Vault Recovery & Rotation controls
  const [vaultMode, setVaultMode] = useState<'rotate' | 'recover' | 'accept_current'>('rotate');
  const [vaultReasonInput, setVaultReasonInput] = useState('Owner explicit keyring verification');
  const [confirmVaultAction, setConfirmVaultAction] = useState(false);

  // Owner Email Alias Verification drafts
  const [aliasDrafts, setAliasDrafts] = useState<
    Array<{ email: string; active: boolean; notes: string }>
  >([]);

  // Security Incident filters & investigation expansion
  const [incSeverityFilter, setIncSeverityFilter] = useState<string>('all');
  const [incStatusFilter, setIncStatusFilter] = useState<string>('all');
  const [incTypeFilter, setIncTypeFilter] = useState<string>('all');
  const [incFromDate, setIncFromDate] = useState<string>('');
  const [incToDate, setIncToDate] = useState<string>('');
  const [expandedIncidentId, setExpandedIncidentId] = useState<string | null>(null);
  const [incidentNoteDraft, setIncidentNoteDraft] = useState<string>('');

  // Scheduled encrypted backup controls
  const [schedEnabled, setSchedEnabled] = useState<boolean>(true);
  const [schedIntervalHours, setSchedIntervalHours] = useState<number>(24);
  const [schedRetentionDays, setSchedRetentionDays] = useState<number>(30);
  const [schedMaxSnapshots, setSchedMaxSnapshots] = useState<number>(20);

  const loadOwnerOverview = useCallback(async () => {
    if (!currentAdmin.isOwner) return;
    setOwnerSecLoading(true);
    try {
      const ov = await adminApiFetch<OwnerSecurityOverview>('/api/owner/security/overview');
      setOwnerSec(ov);
      if (ov.ownerAliasPolicy?.aliases) {
        setAliasDrafts(
          ov.ownerAliasPolicy.aliases.map((a) => ({
            email: a.email,
            active: a.active,
            notes: a.notes || '',
          }))
        );
      }
      if (ov.backupSchedule) {
        setSchedEnabled(ov.backupSchedule.enabled);
        setSchedIntervalHours(ov.backupSchedule.intervalHours);
        setSchedRetentionDays(ov.backupSchedule.retentionDays);
        setSchedMaxSnapshots(ov.backupSchedule.maxSnapshots);
      }
    } catch {
      // ignore initial error if re-auth or permissions pending
    } finally {
      setOwnerSecLoading(false);
    }
  }, [currentAdmin.isOwner]);

  useEffect(() => {
    void loadOwnerOverview();
  }, [loadOwnerOverview]);

  useEffect(() => {
    if (data.settings?.lockdownReason !== undefined) {
      setLockdownReasonInput(data.settings?.lockdownReason || '');
    }
    if (data.settings?.shutdownMessage !== undefined) {
      setShutdownMsgInput(data.settings?.shutdownMessage || '');
    }
  }, [data.settings?.lockdownReason, data.settings?.shutdownMessage]);

  useEffect(() => {
    if (!redirectFeedback || redirectFeedback.target !== 'owner_verify_section') return;
    if (redirectFeedback.type === 'notice') {
      onNotify(redirectFeedback.message);
    } else {
      onError(new Error(redirectFeedback.message), redirectFeedback.message);
    }
    clearRedirectFeedback();
  }, [redirectFeedback, clearRedirectFeedback, onNotify, onError]);

  useEffect(() => {
    if (!data.settings) return;
    setSessionTimeoutMinutes(data.settings?.sessionTimeoutMinutes ?? 30);
    setReauthWindowMinutes(data.settings?.reauthWindowMinutes ?? 10);
    setRequireVerifiedEmail(Boolean(data.settings?.requireVerifiedEmail ?? true));
    setMaintenanceMode(Boolean(data.settings?.maintenanceMode));
    setAutoCloseFullTournaments(Boolean(data.settings?.autoCloseFullTournaments ?? true));
  }, [data.settings]);

  const handleSaveSecuritySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !currentAdmin.isOwner) return;
    setSaving(true);
    try {
      const securityOnly = {
        sessionTimeoutMinutes: Number(sessionTimeoutMinutes),
        reauthWindowMinutes: Number(reauthWindowMinutes),
        requireVerifiedEmail,
        maintenanceMode,
        autoCloseFullTournaments,
      };
      await adminApiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          ...securityOnly,
          customExtensions: data.settings?.customExtensions || [],
        }),
      });
      onNotify('Security & access control policy updated.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to update security settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLockdown = async (enabled: boolean) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('lockdown');
    try {
      const res = await adminApiFetch<{
        revokedSessionsCount: number;
        systemStatus?: {
          emergencyShutdown: boolean;
          shutdownMessage: string;
          emergencyLockdown: boolean;
          lockdownReason: string;
          maintenanceMode: boolean;
        };
      }>('/api/owner/security/lockdown', {
        method: 'POST',
        body: JSON.stringify({ enabled, reason: lockdownReasonInput }),
      });
      onNotify(
        enabled
          ? `Emergency System Lockdown ENABLED (${res.revokedSessionsCount} Sub-Admin session(s) revoked).`
          : 'Emergency System Lockdown lifted.'
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to toggle Emergency System Lockdown.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleToggleShutdown = async (enabled: boolean) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('shutdown');
    try {
      const res = await adminApiFetch<{
        systemStatus?: {
          emergencyShutdown: boolean;
          shutdownMessage: string;
          emergencyLockdown: boolean;
          lockdownReason: string;
          maintenanceMode: boolean;
        };
      }>('/api/owner/security/shutdown', {
        method: 'POST',
        body: JSON.stringify({ enabled, message: shutdownMsgInput }),
      });
      onNotify(
        enabled && res.systemStatus?.emergencyShutdown !== false
          ? 'Emergency System Shutdown ACTIVATED. Public player writes are paused.'
          : 'Emergency System Shutdown recovered. Arena services resumed.'
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to toggle Emergency System Shutdown.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`sess_${sessionId}`);
    try {
      await adminApiFetch(`/api/owner/security/sessions/${sessionId}/revoke`, {
        method: 'POST',
      });
      onNotify('Admin session terminated immediately.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to revoke session.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleRevokeAllSubadmins = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('revoke_all_subadmins');
    try {
      const res = await adminApiFetch<{ revokedCount: number }>(
        '/api/owner/security/sessions/revoke-all-subadmins',
        { method: 'POST' }
      );
      onNotify(`Terminated ${res.revokedCount} active Sub-Admin session(s).`);
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to revoke Sub-Admin sessions.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleLiftBlock = async (blockId: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`blk_${blockId}`);
    try {
      await adminApiFetch(`/api/owner/security/blocks/${blockId}/lift`, {
        method: 'POST',
      });
      onNotify('Security restriction lifted.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to lift security block.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleInvestigateIncident = async (incidentId: string, note?: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`inv_${incidentId}`);
    try {
      await adminApiFetch(`/api/owner/security/incidents/${incidentId}/investigate`, {
        method: 'POST',
        body: JSON.stringify({ note: note || undefined }),
      });
      setIncidentNoteDraft('');
      onNotify('Security incident marked Investigating with audit entry.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to mark incident under investigation.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleResolveIncident = async (incidentId: string, note?: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`inc_${incidentId}`);
    try {
      await adminApiFetch(`/api/owner/security/incidents/${incidentId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: note || undefined }),
      });
      setIncidentNoteDraft('');
      onNotify('Security incident marked resolved while preserving forensic history.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to resolve incident.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleDismissDuplicateIncident = async (incidentId: string, reason?: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`dup_${incidentId}`);
    try {
      await adminApiFetch(`/api/owner/security/incidents/${incidentId}/dismiss-duplicate`, {
        method: 'POST',
        body: JSON.stringify({
          reason: reason || 'Duplicate operational alert dismissed by Owner; forensic record preserved.',
        }),
      });
      onNotify('Duplicate alert marked dismissed without deleting forensic record.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to dismiss duplicate incident.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleDismissDuplicateDriftAlerts = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('dismiss_dups');
    try {
      const res = await adminApiFetch<{
        dismissedCount: number;
        preservedSecurityCount: number;
      }>('/api/owner/security/incidents/dismiss-duplicates', {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Batch duplicate drift cleanup approved by Owner; auth/probe incidents preserved.',
        }),
      });
      onNotify(
        `Dismissed ${res.dismissedCount} duplicate drift alert(s). Preserved ${res.preservedSecurityCount} open auth/probe incident(s).`
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to dismiss duplicate drift alerts.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleExportIncidents = async (format: 'csv' | 'json') => {
    try {
      const token = getAdminToken();
      const params = new URLSearchParams({ format });
      if (incSeverityFilter !== 'all') params.set('severity', incSeverityFilter);
      if (incStatusFilter !== 'all') params.set('status', incStatusFilter);
      if (incTypeFilter !== 'all') params.set('type', incTypeFilter);
      if (incFromDate) params.set('from', incFromDate);
      if (incToDate) params.set('to', incToDate);
      const resp = await fetch(`/api/owner/security/incidents/export?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Incident report export failed.');
      }
      const text = await resp.text();
      const blob = new Blob([text], {
        type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `booyah-security-incidents.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Exported filtered incident report (${format.toUpperCase()}).`);
    } catch (e) {
      onError(e, 'Failed to export security incidents.');
    }
  };

  const handleRunGuardianScan = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('guardian_scan');
    try {
      const res = await adminApiFetch<{ briefing: GuardianSecurityBriefing }>(
        '/api/owner/ai/security-guardian/scan',
        { method: 'POST' }
      );
      setOwnerSec((prev) => (prev ? { ...prev, guardianBriefing: res.briefing } : prev));
      onNotify(`Master AI Security Guardian scan completed (${res.briefing.overallPosture}).`);
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to run Master AI Security Guardian scan.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleVaultRecovery = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('vault_recover');
    try {
      const res = await adminApiFetch<{
        vaultHealth: VaultHealthSummary;
        previousKeyId: string;
        newKeyId: string;
        auditIntegrity: AuditIntegritySummary;
      }>('/api/owner/security/vault/recover', {
        method: 'POST',
        body: JSON.stringify({
          mode: vaultMode,
          reason: vaultReasonInput || `Owner explicit vault ${vaultMode}`,
        }),
      });
      setConfirmVaultAction(false);
      onNotify(
        `Vault ${vaultMode} complete (${res.previousKeyId} -> ${res.newKeyId}). Retired keys archived securely.`
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Vault key recovery/rotation failed.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleSaveOwnerAliases = async () => {
    if (busyOwnerAction || aliasDrafts.length === 0) return;
    setBusyOwnerAction('owner_aliases');
    try {
      const res = await adminApiFetch<{ ownerAliasPolicy: OwnerAliasPolicyState }>(
        '/api/owner/security/owner-aliases/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ aliases: aliasDrafts }),
        }
      );
      setOwnerSec((prev) =>
        prev ? { ...prev, ownerAliasPolicy: res.ownerAliasPolicy } : prev
      );
      onNotify('Owner email alias authorization policy confirmed and persisted.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to confirm Owner email alias policy.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleRefreshBaseline = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('baseline');
    try {
      await adminApiFetch('/api/owner/security/integrity/refresh-baseline', {
        method: 'POST',
      });
      onNotify('Cryptographic file integrity baseline authorized (prior baseline archived).');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to authorize integrity baseline.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleCreateBackup = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('create_bkp');
    try {
      const res = await adminApiFetch<{ backup: { id: string; label: string } }>(
        '/api/owner/backups/create',
        {
          method: 'POST',
          body: JSON.stringify({ label: backupLabelInput }),
        }
      );
      onNotify(`Created HMAC-verified backup snapshot ${res.backup.id}.`);
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to create backup snapshot.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleVerifyBackup = async (backupId: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`ver_${backupId}`);
    try {
      const res = await adminApiFetch<{ verified: boolean }>(
        `/api/owner/backups/${backupId}/verify`,
        { method: 'POST' }
      );
      onNotify(
        res.verified
          ? `Backup ${backupId} passed SHA-256 & HMAC signature verification.`
          : `Backup ${backupId} verification failed.`
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Backup integrity verification failed.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleSandboxTestBackup = async (backupId: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`sbx_${backupId}`);
    try {
      const res = await adminApiFetch<{ result: BackupSandboxTestResult }>(
        `/api/owner/backups/${backupId}/sandbox-restore-test`,
        { method: 'POST' }
      );
      setSandboxTestResult(res.result);
      onNotify(
        res.result.passed
          ? `Sandbox restore dry-run PASSED for ${backupId} (production data untouched).`
          : `Sandbox restore dry-run FAILED for ${backupId}.`
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Sandbox restore test failed.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleDownloadBackup = async (backupId: string) => {
    try {
      const token = getAdminToken();
      const resp = await fetch(`/api/owner/backups/${backupId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Backup download failed.');
      }
      const text = await resp.text();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `booyah-arena-${backupId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      onError(e, 'Failed to download backup.');
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    if (busyOwnerAction) return;
    setBusyOwnerAction(`rst_${backupId}`);
    try {
      const res = await adminApiFetch<{
        restoredManifest: { id: string };
        safetyBackupManifest: { id: string };
      }>(`/api/owner/backups/${backupId}/restore`, {
        method: 'POST',
      });
      setConfirmRestoreId(null);
      onNotify(
        `Restored system state from ${res.restoredManifest.id} (Pre-restore checkpoint ${res.safetyBackupManifest.id} created).`
      );
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Backup restoration failed.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleSaveBackupSchedule = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('save_sched');
    try {
      await adminApiFetch('/api/owner/backups/schedule', {
        method: 'POST',
        body: JSON.stringify({
          enabled: schedEnabled,
          intervalHours: Number(schedIntervalHours),
          retentionDays: Number(schedRetentionDays),
          maxSnapshots: Number(schedMaxSnapshots),
        }),
      });
      onNotify('Automated AES-256-GCM backup schedule & retention policy saved.');
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Failed to update backup schedule.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleRunScheduledBackup = async () => {
    if (busyOwnerAction) return;
    setBusyOwnerAction('run_sched');
    try {
      const res = await adminApiFetch<{ backup: { id: string } }>(
        '/api/owner/backups/run-scheduled',
        { method: 'POST' }
      );
      onNotify(`Executed scheduled encrypted backup ${res.backup.id}.`);
      await loadOwnerOverview();
    } catch (e) {
      onError(e, 'Scheduled encrypted backup run failed.');
    } finally {
      setBusyOwnerAction(null);
    }
  };

  const handleVerifyOwner = async () => {
    if (verifyingOwner) return;
    setOwnerPopupBlocked(false);
    setVerifyingOwner(true);
    try {
      const summary = await verifyOwnerFirebase();
      if (!summary) {
        onNotify('Redirecting to Google Sign-In for Owner verification...');
        return;
      }
      setOwnerDiag(summary);
      if (summary.firestoreError) {
        onNotify(
          `Owner Firebase ID verified (${summary.email}). Firestore notice: ${summary.firestoreError}`
        );
      } else {
        onNotify(
          `Firebase Owner Verification passed (${summary.email} · UID ${summary.uid}).`
        );
      }
    } catch (e) {
      if ((e as { code?: string })?.code === 'auth/popup-blocked') {
        setOwnerPopupBlocked(true);
      }
      onError(e, 'Firebase Owner Verification failed.');
    } finally {
      setVerifyingOwner(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Status Readout Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4 space-y-1">
          <p className="text-slate-400">Firebase &amp; Firestore Health</p>
          <p
            className={`font-semibold ${
              firebaseStatus.status === 'connected'
                ? 'text-emerald-400'
                : firebaseStatus.status === 'checking'
                ? 'text-[#00D4FF]'
                : 'text-amber-400'
            }`}
          >
            {firebaseStatus.status === 'connected'
              ? 'Connected & Enforced'
              : firebaseStatus.status === 'checking'
              ? 'Checking Connection...'
              : firebaseStatus.status.toUpperCase()}
          </p>
          <p className="text-[11px] text-slate-500 break-words">{firebaseStatus.message}</p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4 space-y-1">
          <p className="text-slate-400">Active Session Countdown</p>
          <p className="font-mono text-base font-bold text-[#00D4FF] tabular-nums">
            {sessionRemaining}
          </p>
          <p className="text-[11px] text-slate-500">
            Policy: {sessionTimeoutMinutes}m auto-expiry
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4 space-y-1">
          <p className="text-slate-400">Verified Email Enforcement</p>
          <p className="font-semibold text-white">
            {requireVerifiedEmail ? 'Required (Strict)' : 'Optional'}
          </p>
          <p className="text-[11px] text-slate-500 font-mono truncate">{currentAdmin.email}</p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4 space-y-1">
          <p className="text-slate-400">Maintenance Lock</p>
          <p className={`font-semibold ${maintenanceMode ? 'text-red-400' : 'text-emerald-400'}`}>
            {maintenanceMode ? 'LOCKED (Maintenance Active)' : 'Arena Open'}
          </p>
          <p className="text-[11px] text-slate-500">
            Role: {currentAdmin.isOwner ? 'Project Owner (01–15)' : 'Sub-Admin'}
          </p>
        </div>
      </div>

      {/* Live Firebase Owner Verification Diagnostics */}
      <div className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              <span>Firebase Owner Verification &amp; Firestore Rules Check</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Project: <span className="font-mono text-slate-200">{firebaseStatus.projectId}</span> · Browser Firebase Auth:{' '}
              <span className={firebaseStatus.authUid ? 'text-emerald-400 font-mono' : 'text-amber-300 font-mono'}>
                {firebaseStatus.authUid ? `${firebaseStatus.authEmail} (${firebaseStatus.emailVerified ? 'verified' : 'unverified'})` : 'Not signed in via Google popup yet'}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshFirebaseStatus()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/15 text-slate-300 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Check Firestore</span>
            </button>
            {currentAdmin.isOwner && (
              <button
                type="button"
                disabled={verifyingOwner}
                onClick={() => void handleVerifyOwner()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{verifyingOwner ? 'Verifying Owner...' : 'Verify Owner via Firebase'}</span>
              </button>
            )}
            {currentAdmin.isOwner && ownerPopupBlocked && !isInsideIframe() && (
              <button
                type="button"
                onClick={() => void verifyOwnerSectionRedirect()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold text-amber-200 border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20"
              >
                <span>Retry via Redirect</span>
              </button>
            )}
          </div>
        </div>

        {ownerDiag && (
          <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <span className="text-slate-400">Owner UID:</span>
              <p className="font-mono text-white truncate">{ownerDiag.uid}</p>
            </div>
            <div>
              <span className="text-slate-400">Email Verified:</span>
              <p className={ownerDiag.emailVerified ? 'text-emerald-400 font-semibold' : 'text-red-400'}>
                {ownerDiag.emailVerified ? 'YES' : 'NO'}
              </p>
            </div>
            <div>
              <span className="text-slate-400">/admins/{'{uid}'} Sync:</span>
              <p className={ownerDiag.firestoreAdminSynced ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                {ownerDiag.firestoreAdminSynced ? 'Verified & Synced' : 'Pending'}
              </p>
            </div>
            <div>
              <span className="text-slate-400">admin_settings Read:</span>
              <p className={ownerDiag.firestoreSettingsAccessible ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                {ownerDiag.firestoreSettingsAccessible ? 'Accessible' : 'Restricted'}
              </p>
            </div>
            {ownerDiag.firestoreError && (
              <p className="sm:col-span-4 text-amber-300 font-mono">{ownerDiag.firestoreError}</p>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveSecuritySettings}
          className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#A855F7]" />
              <span>Session Timeout, Reauthentication & Access Controls</span>
            </h3>
            {!currentAdmin.isOwner && (
              <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                <Lock className="h-3 w-3" />
                Owner-Exclusive Policy
              </span>
            )}
          </div>

          {!currentAdmin.isOwner && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200 text-[11px]">
              Global security policy settings, Emergency Lockdown/Shutdown, Vault backups, and Security Incident logs are strictly restricted to the verified Project Owner.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 mb-1">Admin Session Timeout (Minutes)</label>
              <input
                type="number"
                min={5}
                max={240}
                disabled={!currentAdmin.isOwner}
                value={sessionTimeoutMinutes}
                onChange={(e) => setSessionTimeoutMinutes(Number(e.target.value))}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Reauthentication Window (Minutes)</label>
              <input
                type="number"
                min={1}
                max={60}
                disabled={!currentAdmin.isOwner}
                value={reauthWindowMinutes}
                onChange={(e) => setReauthWindowMinutes(Number(e.target.value))}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white disabled:opacity-50"
              />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0D1017] px-4 py-3 cursor-pointer">
            <span className="text-slate-200 font-medium">
              Verified Email Check (Require verified admin email before issuing session)
            </span>
            <input
              type="checkbox"
              disabled={!currentAdmin.isOwner}
              checked={requireVerifiedEmail}
              onChange={(e) => setRequireVerifiedEmail(e.target.checked)}
              className="accent-[#A855F7] disabled:opacity-50"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0D1017] px-4 py-3 cursor-pointer">
            <span className="text-slate-200 font-medium">
              Access Restrictions: Auto-Close Registration When Tournament Slots Fill
            </span>
            <input
              type="checkbox"
              disabled={!currentAdmin.isOwner}
              checked={autoCloseFullTournaments}
              onChange={(e) => setAutoCloseFullTournaments(e.target.checked)}
              className="accent-[#A855F7] disabled:opacity-50"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-red-500/20 bg-[#0D1017] px-4 py-3 cursor-pointer">
            <span className="text-red-200 font-medium">
              Maintenance Lock (Temporarily restrict public tournament entries & room unlocks)
            </span>
            <input
              type="checkbox"
              disabled={!currentAdmin.isOwner}
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="accent-red-500 disabled:opacity-50"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenReauth}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#00D4FF] border border-[#00D4FF]/35 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 rounded-md whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Verify / Refresh Reauthentication</span>
            </button>

            {currentAdmin.isOwner && (
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold uppercase tracking-wider text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md disabled:opacity-60 whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Security Policy'}
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-4 text-xs">
          <h3 className="font-display text-xl font-bold text-white flex items-center gap-2 border-b border-white/[0.08] pb-3">
            <Lock className="h-4 w-4 text-[#00D4FF]" />
            <span>Admin Permissions & Access Restrictions</span>
          </h3>
          <ul className="space-y-2.5 text-slate-300">
            <li className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="font-semibold text-white">Player Role Isolation</p>
              <p className="text-slate-400 mt-0.5">
                Normal player accounts are rejected with HTTP 403 at middleware and Firestore rules. Players cannot self-promote or view admin routes.
              </p>
            </li>
            <li className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="font-semibold text-white">Owner vs Sub-Admin Boundary</p>
              <p className="text-slate-400 mt-0.5">
                Sub-Admins only operate within Owner-granted sections and cannot edit security policies, trigger shutdowns, or inspect system secrets/backups.
              </p>
            </li>
            <li className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="font-semibold text-white">Cryptographic Audit & Reauth</p>
              <p className="text-slate-400 mt-0.5">
                Audit entries are HMAC hash-chained sequentially; deletions, payouts, emergency controls, and restores enforce recent Reauthentication.
              </p>
            </li>
          </ul>
        </div>
      </div>

      {/* OWNER-ONLY SECURITY COMMAND CENTER */}
      {currentAdmin.isOwner && (
        <div className="space-y-6 pt-2 border-t border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Crown className="h-5 w-5 text-amber-400" />
                <span>Owner Command Center: Emergency, Telemetry &amp; Recovery</span>
              </h3>
              <p className="text-xs text-slate-400">
                Server-enforced Owner controls — ordinary Sub-Admins cannot view, trigger, or override any setting below.
              </p>
            </div>
            <button
              type="button"
              disabled={ownerSecLoading}
              onClick={() => void loadOwnerOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/15 bg-[#06070B] text-xs text-slate-200 hover:border-[#00D4FF]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${ownerSecLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Owner Telemetry</span>
            </button>
          </div>

          {ownerSec?.syncStatus && (
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-white">
                  Authoritative Primary Store:{' '}
                  <span className="font-mono text-[#00D4FF]">
                    {ownerSec?.syncStatus?.authoritativeStore || 'Cloud Firestore'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">{ownerSec?.syncStatus?.note || ''}</p>
              </div>
              <span className="px-2.5 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 font-mono text-[10px] font-bold text-emerald-300">
                Server SDK Writes:{' '}
                {ownerSec?.syncStatus?.serverSdkWritesEnabled
                  ? 'Active'
                  : 'Disabled (Browser-Authenticated Sync Only)'}
              </span>
            </div>
          )}

          {/* 1. Emergency Lockdown & Emergency System Shutdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div
              className={`rounded-xl border p-5 space-y-3 ${
                ownerSec?.settings?.emergencyLockdown || data.settings?.emergencyLockdown
                  ? 'border-amber-500/60 bg-amber-950/20'
                  : 'border-white/[0.08] bg-[#06070B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  <span>Emergency System Lockdown</span>
                </h4>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                    ownerSec?.settings?.emergencyLockdown || data.settings?.emergencyLockdown
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                      : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  }`}
                >
                  {ownerSec?.settings?.emergencyLockdown || data.settings?.emergencyLockdown
                    ? 'LOCKDOWN ACTIVE'
                    : 'Normal'}
                </span>
              </div>
              <p className="text-slate-400">
                Immediately revokes all Sub-Admin sessions, blocks Sub-Admin logins with HTTP 423, and freezes player registrations/mutations while preserving Owner access.
              </p>
              <input
                type="text"
                value={lockdownReasonInput}
                onChange={(e) => setLockdownReasonInput(e.target.value)}
                placeholder="Reason / notice for Emergency Lockdown"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <div className="flex flex-wrap gap-2">
                {!(ownerSec?.settings?.emergencyLockdown || data.settings?.emergencyLockdown) ? (
                  <button
                    type="button"
                    disabled={busyOwnerAction !== null}
                    onClick={() => void handleToggleLockdown(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold bg-amber-500 hover:bg-amber-400 text-[#06070B] disabled:opacity-60"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Activate Emergency Lockdown</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyOwnerAction !== null}
                    onClick={() => void handleToggleLockdown(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold bg-emerald-500 hover:bg-emerald-400 text-[#06070B] disabled:opacity-60"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Lift Emergency Lockdown</span>
                  </button>
                )}
              </div>
            </div>

            <div
              className={`rounded-xl border p-5 space-y-3 ${
                ownerSec?.settings?.emergencyShutdown || data.settings?.emergencyShutdown
                  ? 'border-red-500/60 bg-red-950/20'
                  : 'border-white/[0.08] bg-[#06070B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Power className="h-4 w-4 text-red-400" />
                  <span>Emergency System Shutdown</span>
                </h4>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                    ownerSec?.settings?.emergencyShutdown || data.settings?.emergencyShutdown
                      ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                      : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  }`}
                >
                  {ownerSec?.settings?.emergencyShutdown || data.settings?.emergencyShutdown
                    ? 'SHUTDOWN ACTIVE'
                    : 'Online'}
                </span>
              </div>
              <p className="text-slate-400">
                Halts public player logins, registrations, payments, and writes (HTTP 503) and displays an emergency banner sitewide. Only the Project Owner can recover.
              </p>
              <input
                type="text"
                value={shutdownMsgInput}
                onChange={(e) => setShutdownMsgInput(e.target.value)}
                placeholder="Public notice displayed during Emergency Shutdown"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <div className="flex flex-wrap gap-2">
                {!(ownerSec?.settings?.emergencyShutdown || data.settings?.emergencyShutdown) ? (
                  <button
                    type="button"
                    disabled={busyOwnerAction !== null}
                    onClick={() => void handleToggleShutdown(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold bg-red-600 hover:bg-red-500 text-white disabled:opacity-60"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>Trigger Emergency Shutdown</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyOwnerAction !== null}
                    onClick={() => void handleToggleShutdown(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold bg-emerald-500 hover:bg-emerald-400 text-[#06070B] disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Recover System Online</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Audit Integrity, Vault Keyring Persistence & Active Admin Sessions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            {/* Key-Versioned Audit Hash Chain */}
            <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold text-white flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-[#00D4FF]" />
                  <span>Audit Chain Integrity</span>
                </h4>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    ownerSec?.auditIntegrity?.statusLabel === 'VERIFIED'
                      ? 'text-emerald-400'
                      : ownerSec?.auditIntegrity?.statusLabel === 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE'
                      ? 'text-amber-300'
                      : 'text-red-400'
                  }`}
                >
                  {ownerSec?.auditIntegrity?.statusLabel === 'VERIFIED'
                    ? 'Verified'
                    : ownerSec?.auditIntegrity?.statusLabel === 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE'
                    ? 'Active OK · Legacy Unverifiable'
                    : 'Tamper Alert'}
                </span>
              </div>
              <p className="text-slate-400 tabular-nums">
                Total Logs: <span className="text-white font-mono">{ownerSec?.auditIntegrity?.totalLogs ?? data.auditLogs.length}</span>
                {' · '}Verified: <span className="text-emerald-400 font-mono">{ownerSec?.auditIntegrity?.verifiedCount ?? 0}</span>
                {' · '}Unverifiable: <span className="text-amber-300 font-mono">{ownerSec?.auditIntegrity?.unverifiableCount ?? 0}</span>
                {' · '}Seq #<span className="text-white font-mono">{ownerSec?.auditIntegrity?.lastVerifiedSeq ?? 0}</span>
              </p>
              <p className="text-[11px] text-slate-400 break-words">
                Active Key ID: <span className="font-mono text-[#00D4FF]">{ownerSec?.auditIntegrity?.activeKeyId || 'loading'}</span>
              </p>
              {ownerSec?.auditIntegrity?.detail && (
                <p className="text-[11px] text-slate-300 leading-relaxed">{ownerSec?.auditIntegrity?.detail}</p>
              )}
              {(ownerSec?.auditIntegrity?.brokenLogIds || []).length > 0 && (
                <p className="text-red-300 font-mono text-[11px] break-all">
                  Broken entries: {(ownerSec?.auditIntegrity?.brokenLogIds || []).join(', ')}
                </p>
              )}
            </div>

            {/* Vault Keyring Persistence & Owner Recovery */}
            <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold text-white flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-[#A855F7]" />
                  <span>Vault Keyring Persistence</span>
                </h4>
                <span
                  className={`font-mono text-[11px] font-bold uppercase ${
                    ownerSec?.vaultHealth?.status === 'healthy' || ownerSec?.vaultHealth?.status === 'initialized'
                      ? 'text-emerald-400'
                      : 'text-red-400'
                  }`}
                >
                  {ownerSec?.vaultHealth?.status || 'checking'}
                </span>
              </div>
              {ownerSec?.vaultHealth && (
                <>
                  <p className="text-slate-400 tabular-nums font-mono text-[11px]">
                    Key {ownerSec?.vaultHealth?.activeKeyId || '—'} · Fingerprint{' '}
                    {ownerSec?.vaultHealth?.keyFingerprint || '—'} · Retired Keys{' '}
                    {ownerSec?.vaultHealth?.retiredAuditKeyCount ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {ownerSec?.vaultHealth?.detail || ''}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Silent key regeneration:{' '}
                    {ownerSec?.vaultHealth?.silentRegenerationBlocked
                      ? 'Blocked (Owner recovery required)'
                      : 'Disabled'}
                    {(ownerSec?.vaultHealth?.quarantineFiles || []).length > 0
                      ? ` · Quarantined files: ${(ownerSec?.vaultHealth?.quarantineFiles || []).length}`
                      : ''}
                  </p>
                </>
              )}
              <div className="pt-1 border-t border-white/[0.06] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={vaultMode}
                    onChange={(e) => setVaultMode(e.target.value as 'rotate' | 'recover' | 'accept_current')}
                    className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-[11px] text-white"
                  >
                    <option value="rotate">Rotate Audit Key (Archive Prior Key)</option>
                    <option value="recover">Recover Missing / Corrupted Vault</option>
                    <option value="accept_current">Accept Current Replaced Disk Vault</option>
                  </select>
                  {!confirmVaultAction ? (
                    <button
                      type="button"
                      onClick={() => setConfirmVaultAction(true)}
                      className="px-3 py-1.5 rounded border border-[#A855F7]/40 bg-[#A855F7]/15 text-[#E9D5FF] hover:bg-[#A855F7]/25 text-[11px] font-semibold whitespace-nowrap shrink-0"
                    >
                      Vault Action
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyOwnerAction !== null}
                        onClick={() => void handleVaultRecovery()}
                        className="px-3 py-1.5 rounded bg-[#A855F7] hover:bg-[#9333EA] text-white font-semibold text-[11px] whitespace-nowrap shrink-0"
                      >
                        Confirm {vaultMode}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmVaultAction(false)}
                        className="px-2.5 py-1.5 rounded border border-white/15 text-slate-300 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                {confirmVaultAction && (
                  <input
                    type="text"
                    value={vaultReasonInput}
                    onChange={(e) => setVaultReasonInput(e.target.value)}
                    placeholder="Audit reason for vault key action"
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-[11px] text-white"
                  />
                )}
              </div>
            </div>

            {/* Active Admin Sessions */}
            <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-white">
                  Active Admin Sessions ({ownerSec?.activeSessions?.length ?? 0})
                </h4>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleRevokeAllSubadmins()}
                  className="px-2.5 py-1 rounded border border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/20 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  Revoke Sub-Admins
                </button>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {(ownerSec?.activeSessions || []).map((sess) => (
                  <div
                    key={sess.sessionId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.06] bg-[#0D1017] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-white font-medium truncate">
                        {sess.displayName} ·{' '}
                        <span className="text-[11px] font-mono text-[#00D4FF]">
                          {sess.isOwner ? 'Owner' : 'Sub-Admin'}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {sess.email} · {sess.authMethod} · Exp {formatDateTime(new Date(sess.expiresAt).toISOString())}
                      </p>
                    </div>
                    {!sess.isOwner && (
                      <button
                        type="button"
                        disabled={busyOwnerAction !== null}
                        onClick={() => void handleRevokeSession(sess.sessionId)}
                        className="px-2.5 py-1 rounded border border-red-500/35 text-red-300 hover:bg-red-500/15 text-[11px]"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
                {(ownerSec?.activeSessions?.length ?? 0) === 0 && (
                  <p className="text-slate-500">No active session list loaded yet.</p>
                )}
              </div>
            </div>
          </div>

          {/* 2B. Owner Email Alias Verification & Master AI Security Guardian */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            {/* Owner Email Alias Verification Interface */}
            <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                <h4 className="font-semibold text-white flex items-center gap-1.5">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <span>Owner Email Alias Verification</span>
                </h4>
                <span className="text-[11px] text-slate-400">
                  {ownerSec?.ownerAliasPolicy?.requiresOwnerConfirmation
                    ? 'Awaiting Owner Confirmation'
                    : `Confirmed by ${ownerSec?.ownerAliasPolicy?.updatedBy || 'Owner'}`}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Both email aliases remain active by default to prevent accidental Owner lockout. Review each alias below and explicitly confirm before modifying backend authorization.
              </p>
              <div className="space-y-2">
                {(ownerSec?.ownerAliasPolicy?.aliases || []).map((alias) => {
                  const draft = aliasDrafts.find((d) => d.email === alias.email);
                  const checked = draft ? draft.active : alias.active;
                  const isCurrentOwner = alias.email.toLowerCase() === currentAdmin.email.toLowerCase();
                  return (
                    <div
                      key={alias.email}
                      className="rounded border border-white/[0.06] bg-[#0D1017] p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-white font-semibold truncate">
                            {alias.email}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {alias.roleLabel === 'primary' ? 'Primary Owner' : 'Legacy Alias'}
                            {' · '}
                            {alias.inFirestoreRules ? 'Listed in firestore.rules' : 'Backend Policy Only'}
                            {alias.confirmedAt ? ` · Confirmed ${formatDateTime(alias.confirmedAt)}` : ' · Pending Confirmation'}
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-200 shrink-0">
                          <input
                            type="checkbox"
                            disabled={isCurrentOwner}
                            checked={checked}
                            onChange={(e) => {
                              const nextActive = e.target.checked;
                              setAliasDrafts((prev) =>
                                prev.map((item) =>
                                  item.email === alias.email
                                    ? { ...item, active: nextActive }
                                    : item
                                )
                              );
                            }}
                            className="accent-[#00D4FF]"
                          />
                          <span>{isCurrentOwner ? 'Active (Signed-in)' : checked ? 'Authorized Active' : 'Disabled'}</span>
                        </label>
                      </div>
                      <p className="text-[11px] text-slate-500">{alias.notes}</p>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-500">
                  {ownerSec?.ownerAliasPolicy?.firestoreRulesNote}
                </p>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null || aliasDrafts.length === 0}
                  onClick={() => void handleSaveOwnerAliases()}
                  className="px-3.5 py-2 rounded font-semibold bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  Confirm Owner Alias Policy
                </button>
              </div>
            </div>

            {/* Master AI Security Guardian Panel */}
            <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                <h4 className="font-semibold text-white flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-[#00D4FF]" />
                  <span>Master AI Security Guardian (Read-Only Relay Watch)</span>
                </h4>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleRunGuardianScan()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3 w-3 ${busyOwnerAction === 'guardian_scan' ? 'animate-spin' : ''}`} />
                  <span>Run Security Guardian</span>
                </button>
              </div>

              {ownerSec?.guardianBriefing ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-bold ${
                        ownerSec?.guardianBriefing?.overallPosture === 'Healthy'
                          ? 'text-emerald-400'
                          : ownerSec?.guardianBriefing?.overallPosture === 'Attention Required'
                          ? 'text-amber-300'
                          : 'text-red-400'
                      }`}
                    >
                      Posture: {ownerSec?.guardianBriefing?.overallPosture || 'Checking'}
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      {ownerSec?.guardianBriefing?.checkedAt
                        ? `Checked ${formatDateTime(ownerSec.guardianBriefing?.checkedAt)} · `
                        : ''}
                      Autonomous Writes Blocked
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(ownerSec?.guardianBriefing?.departmentSignals || []).map((sig) => (
                      <div
                        key={sig.departmentId}
                        className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-white">{sig.departmentId}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              sig.severity === 'critical'
                                ? 'text-red-400'
                                : sig.severity === 'warning'
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {sig.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{sig.summary}</p>
                      </div>
                    ))}
                  </div>
                  {(ownerSec?.guardianBriefing?.escalationsToOwner || []).length > 0 && (
                    <div className="rounded border border-amber-500/30 bg-amber-950/15 p-2.5 space-y-1">
                      <p className="font-semibold text-amber-200 text-[11px]">
                        Owner Escalations ({(ownerSec?.guardianBriefing?.escalationsToOwner || []).length})
                      </p>
                      {(ownerSec?.guardianBriefing?.escalationsToOwner || []).map((esc, idx) => (
                        <p key={idx} className="text-[11px] text-amber-100">
                          {esc}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">Click Run Security Guardian to aggregate department reports via Bodyguard Relay.</p>
              )}
            </div>
          </div>

          {/* 3. Active Auto-Lockouts & Full Security Incident Management */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <h4 className="font-semibold text-white flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <span>
                  Automatic Lockouts &amp; Blocks ({(ownerSec?.blocks || []).filter((b) => b.active).length} active)
                </span>
              </h4>
              <div className="space-y-2 max-h-[28rem] overflow-y-auto">
                {(ownerSec?.blocks || []).map((blk) => (
                  <div
                    key={blk.id}
                    className={`rounded border p-2.5 space-y-1 ${
                      blk.active
                        ? 'border-red-500/35 bg-red-950/15'
                        : 'border-white/[0.06] bg-[#0D1017] opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-white truncate">
                        {blk.scope}: {blk.key}
                      </span>
                      {blk.active ? (
                        <button
                          type="button"
                          disabled={busyOwnerAction !== null}
                          onClick={() => void handleLiftBlock(blk.id)}
                          className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-semibold"
                        >
                          Lift Block
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500">Inactive</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">{blk.reason} ({blk.failureCount} fails)</p>
                  </div>
                ))}
                {(ownerSec?.blocks?.length ?? 0) === 0 && (
                  <p className="text-slate-500">No active brute-force or probe restrictions.</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              {(() => {
                const allIncidents = ownerSec?.incidents || [];
                const totalRecorded = ownerSec?.totalIncidentCount ?? allIncidents.length;
                const openCount = allIncidents.filter((i) => !i.resolved).length;
                const incidentTypes = Array.from(new Set(allIncidents.map((i) => i.type))).sort();
                const filteredIncidents = allIncidents.filter((inc) => {
                  const incState =
                    inc.status ||
                    (inc.dismissedDuplicate ? 'Dismissed' : inc.resolved ? 'Resolved' : 'New');
                  if (incSeverityFilter !== 'all' && inc.severity !== incSeverityFilter) return false;
                  if (incTypeFilter !== 'all' && inc.type !== incTypeFilter) return false;
                  if (incStatusFilter === 'open' && inc.resolved) return false;
                  if (incStatusFilter === 'investigating' && incState !== 'Investigating') return false;
                  if (incStatusFilter === 'resolved' && (!inc.resolved || inc.dismissedDuplicate)) return false;
                  if (incStatusFilter === 'dismissed_duplicate' && !inc.dismissedDuplicate) return false;
                  const createdMs = Date.parse(inc.createdAt);
                  if (incFromDate) {
                    const fromMs = Date.parse(incFromDate);
                    if (!Number.isNaN(fromMs) && !Number.isNaN(createdMs) && createdMs < fromMs) return false;
                  }
                  if (incToDate) {
                    const toMs = Date.parse(incToDate) + 86400000 - 1;
                    if (!Number.isNaN(toMs) && !Number.isNaN(createdMs) && createdMs > toMs) return false;
                  }
                  return true;
                });

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-white">
                          Security Incidents Triage &amp; Forensics
                        </h4>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          Showing {filteredIncidents.length} of {totalRecorded} preserved records · {openCount} open · Immutable history (never auto-closes probes/failed auth)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyOwnerAction !== null}
                          onClick={() => void handleDismissDuplicateDriftAlerts()}
                          className="px-3 py-1.5 rounded border border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 text-[11px] font-semibold whitespace-nowrap shrink-0"
                        >
                          Dismiss Duplicate Drift Alerts
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportIncidents('csv')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF] text-[11px] whitespace-nowrap shrink-0"
                        >
                          <FileSpreadsheet className="h-3 w-3" />
                          <span>Export CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportIncidents('json')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF] text-[11px] whitespace-nowrap shrink-0"
                        >
                          <Download className="h-3 w-3" />
                          <span>Export JSON</span>
                        </button>
                      </div>
                    </div>

                    {/* Filters Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <select
                        value={incSeverityFilter}
                        onChange={(e) => setIncSeverityFilter(e.target.value)}
                        className="rounded border border-white/15 bg-[#0D1017] px-2 py-1.5 text-[11px] text-white"
                      >
                        <option value="all">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                      <select
                        value={incStatusFilter}
                        onChange={(e) => setIncStatusFilter(e.target.value)}
                        className="rounded border border-white/15 bg-[#0D1017] px-2 py-1.5 text-[11px] text-white"
                      >
                        <option value="all">All Statuses</option>
                        <option value="open">Open Only</option>
                        <option value="investigating">Investigating Only</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed_duplicate">Dismissed Duplicate</option>
                      </select>
                      <select
                        value={incTypeFilter}
                        onChange={(e) => setIncTypeFilter(e.target.value)}
                        className="rounded border border-white/15 bg-[#0D1017] px-2 py-1.5 text-[11px] text-white"
                      >
                        <option value="all">All Incident Types</option>
                        {incidentTypes.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={incFromDate}
                        onChange={(e) => setIncFromDate(e.target.value)}
                        aria-label="Filter incidents from date"
                        className="rounded border border-white/15 bg-[#0D1017] px-2 py-1.5 text-[11px] text-white"
                      />
                      <input
                        type="date"
                        value={incToDate}
                        onChange={(e) => setIncToDate(e.target.value)}
                        aria-label="Filter incidents to date"
                        className="rounded border border-white/15 bg-[#0D1017] px-2 py-1.5 text-[11px] text-white"
                      />
                    </div>

                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {filteredIncidents.slice(0, 120).map((inc) => {
                        const isAuthOrProbe =
                          inc.type === 'UNAUTHORIZED_ACCESS_PROBE' ||
                          inc.type === 'FAILED_AUTH_ATTEMPT';
                        const isExpanded = expandedIncidentId === inc.id;
                        return (
                          <div
                            key={inc.id}
                            className={`rounded border p-3 space-y-1.5 ${
                              inc.resolved
                                ? 'border-white/[0.06] bg-[#0D1017] opacity-75'
                                : inc.severity === 'critical' || inc.severity === 'high'
                                ? 'border-red-500/40 bg-red-950/15'
                                : 'border-amber-500/30 bg-amber-950/10'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold text-white">
                                {inc.severity.toUpperCase()} · {inc.type} ·{' '}
                                {inc.status ||
                                  (inc.dismissedDuplicate
                                    ? 'Dismissed'
                                    : inc.resolved
                                    ? 'Resolved'
                                    : 'New')}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-slate-400 tabular-nums">
                                  {formatDateTime(inc.createdAt)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIncidentId(isExpanded ? null : inc.id)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/15 text-slate-300 hover:text-white text-[10px]"
                                >
                                  <span>History ({inc.investigationHistory?.length || 1})</span>
                                  {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                </button>
                                {!inc.resolved && inc.status !== 'Investigating' && (
                                  <button
                                    type="button"
                                    disabled={busyOwnerAction !== null}
                                    onClick={() =>
                                      void handleInvestigateIncident(inc.id, incidentNoteDraft || undefined)
                                    }
                                    className="px-2 py-0.5 rounded border border-[#A855F7]/40 text-[#E9D5FF] hover:bg-[#A855F7]/15 text-[10px]"
                                  >
                                    Investigate
                                  </button>
                                )}
                                {!inc.resolved && !isAuthOrProbe && (
                                  <button
                                    type="button"
                                    disabled={busyOwnerAction !== null}
                                    onClick={() => void handleDismissDuplicateIncident(inc.id)}
                                    className="px-2 py-0.5 rounded border border-amber-400/35 text-amber-200 hover:bg-amber-500/15 text-[10px]"
                                  >
                                    Dismiss Duplicate
                                  </button>
                                )}
                                {!inc.resolved && (
                                  <button
                                    type="button"
                                    disabled={busyOwnerAction !== null}
                                    onClick={() => void handleResolveIncident(inc.id, incidentNoteDraft || undefined)}
                                    className="px-2 py-0.5 rounded border border-[#00D4FF]/35 text-[#00D4FF] hover:bg-[#00D4FF]/15 text-[10px]"
                                  >
                                    Resolve
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-[11px] text-slate-300 break-words">{inc.detail}</p>
                            <p className="text-[10px] font-mono text-slate-500">
                              Origin: {inc.origin || inc.route} · IP: {inc.ip} {inc.actorEmail ? `· Actor: ${inc.actorEmail}` : ''}
                            </p>
                            {isExpanded && (
                              <div className="mt-2 pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px]">
                                {!inc.resolved && (
                                  <input
                                    type="text"
                                    value={incidentNoteDraft}
                                    onChange={(e) => setIncidentNoteDraft(e.target.value)}
                                    placeholder="Optional investigation note before resolving"
                                    className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-[11px] text-white"
                                  />
                                )}
                                {(inc.investigationHistory || [
                                  {
                                    timestamp: inc.createdAt,
                                    actor: inc.actorEmail || 'system',
                                    action: 'recorded' as const,
                                    note: inc.detail,
                                  },
                                ]).map((hist, idx) => (
                                  <p key={idx} className="font-mono text-[10px] text-slate-400">
                                    {formatDateTime(hist.timestamp)} · {hist.action} · {hist.actor} · {hist.note}
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {filteredIncidents.length === 0 && (
                        <p className="text-slate-500">No incidents match the selected filters.</p>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* 4. System Code Integrity & External/Google AI Studio Connections Review */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <div className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-white flex items-center gap-1.5">
                    <FileCode2 className="h-4 w-4 text-[#A855F7]" />
                    <span>Core Source &amp; Config Integrity Monitor</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Monitored files: {ownerSec?.fileIntegrity?.length ?? 0} · Archived baselines: {ownerSec?.baselineHistoryCount ?? 0}
                    {ownerSec?.baselineInitializedAt ? ` · Authorized ${formatDateTime(ownerSec.baselineInitializedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleRefreshBaseline()}
                  className="px-3 py-1.5 rounded border border-[#A855F7]/40 bg-[#A855F7]/15 text-[#E9D5FF] hover:bg-[#A855F7]/25 text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  Authorize Current Baseline
                </button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {(ownerSec?.fileIntegrity || []).map((f) => (
                  <div
                    key={f.filePath}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.06] bg-[#0D1017] px-3 py-1.5"
                  >
                    <span className="font-mono text-[11px] text-slate-200">{f.filePath}</span>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase ${
                        f.status === 'verified'
                          ? 'text-emerald-400'
                          : f.status === 'modified' || f.status === 'missing'
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {f.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <h4 className="font-semibold text-white">Google AI Studio &amp; External Connections</h4>
              <div className="space-y-2">
                {(ownerSec?.externalConnections || []).map((conn) => (
                  <div
                    key={conn.name}
                    className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{conn.name}</span>
                      <span
                        className={`text-[10px] font-mono font-bold ${
                          conn.status === 'Active'
                            ? 'text-emerald-400'
                            : conn.status === 'Warning'
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {conn.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{conn.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 5. Verified Backup & Recovery Vault + Sandbox Restore Dry-Run */}
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Archive className="h-4 w-4 text-[#00D4FF]" />
                  <span>Verified Backup &amp; Recovery Vault</span>
                </h4>
                <p className="text-[11px] text-slate-400">
                  Snapshots are SHA-256 + HMAC-signed, include security configuration metadata, protect vault keys separately, and support non-destructive sandbox restore verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={backupLabelInput}
                  onChange={(e) => setBackupLabelInput(e.target.value)}
                  placeholder="Snapshot label"
                  className="rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                />
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleCreateBackup()}
                  className="px-4 py-1.5 rounded font-bold bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  Create Encrypted Snapshot
                </button>
              </div>
            </div>

            {/* Automated Encrypted Backup Schedule & Retention Controls */}
            <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white">
                  Scheduled AES-256-GCM Encrypted Backup &amp; Retention Policy
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Last run: {ownerSec?.backupSchedule?.lastRunAt ? `${formatDateTime(ownerSec.backupSchedule.lastRunAt)} (${ownerSec.backupSchedule.lastRunStatus})` : 'Never'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                <label className="flex items-center gap-2 rounded border border-white/10 bg-[#06070B] px-2.5 py-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedEnabled}
                    onChange={(e) => setSchedEnabled(e.target.checked)}
                    className="accent-[#00D4FF]"
                  />
                  <span>Enabled</span>
                </label>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Interval (hrs)</label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={schedIntervalHours}
                    onChange={(e) => setSchedIntervalHours(Number(e.target.value))}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-2 py-1 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Retention (days)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={schedRetentionDays}
                    onChange={(e) => setSchedRetentionDays(Number(e.target.value))}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-2 py-1 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Max Snapshots</label>
                  <input
                    type="number"
                    min={3}
                    max={100}
                    value={schedMaxSnapshots}
                    onChange={(e) => setSchedMaxSnapshots(Number(e.target.value))}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-2 py-1 font-mono text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleSaveBackupSchedule()}
                  className="px-3 py-1.5 rounded border border-[#A855F7]/40 bg-[#A855F7]/15 text-[#E9D5FF] hover:bg-[#A855F7]/25 font-semibold whitespace-nowrap"
                >
                  Save Schedule
                </button>
                <button
                  type="button"
                  disabled={busyOwnerAction !== null}
                  onClick={() => void handleRunScheduledBackup()}
                  className="px-3 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 font-semibold whitespace-nowrap"
                >
                  Run Scheduled Now
                </button>
              </div>
              {ownerSec?.backupSchedule?.lastError && (
                <p className="text-[11px] text-red-300 font-mono">
                  Last backup failure: {ownerSec?.backupSchedule?.lastError}
                </p>
              )}
            </div>

            {sandboxTestResult && (
              <div
                className={`rounded-lg border p-3.5 space-y-2 ${
                  sandboxTestResult.passed
                    ? 'border-emerald-500/35 bg-emerald-950/15'
                    : 'border-red-500/35 bg-red-950/15'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <FlaskConical className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>Sandbox Restore Dry-Run Report: {sandboxTestResult.passed ? 'PASSED' : 'FAILED'}</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatDateTime(sandboxTestResult.testedAt)} · {sandboxTestResult.testedBy}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{sandboxTestResult.summary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {sandboxTestResult.checks.map((chk) => (
                    <div key={chk.name} className="rounded border border-white/[0.06] bg-[#0D1017] p-2 text-[11px]">
                      <p className={chk.passed ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {chk.passed ? 'PASS' : 'FAIL'} · {chk.name}
                      </p>
                      <p className="text-slate-400 text-[10px]">{chk.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(ownerSec?.backups || []).map((bkp) => (
                <div
                  key={bkp.id}
                  className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-semibold text-white">{bkp.label}</span>
                      <span
                        className={`font-mono font-bold ${
                          bkp.verified ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {bkp.verified ? 'HMAC Verified' : 'Integrity Error'}
                      </span>
                      {bkp.encrypted && (
                        <span className="px-1.5 py-0.5 rounded bg-[#00D4FF]/15 border border-[#00D4FF]/35 font-mono text-[10px] font-bold text-[#00D4FF]">
                          AES-256-GCM
                        </span>
                      )}
                      {bkp.lastSandboxTestAt && (
                        <span
                          className={`font-mono ${
                            bkp.lastSandboxTestPassed ? 'text-[#00D4FF]' : 'text-red-300'
                          }`}
                        >
                          · Sandbox {bkp.lastSandboxTestPassed ? 'Passed' : 'Failed'} ({formatDateTime(bkp.lastSandboxTestAt)})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono truncate tabular-nums">
                      {bkp.id} · {Math.round(bkp.sizeBytes / 1024)} KB · {formatDateTime(bkp.createdAt)} · SHA {bkp.sha256.slice(0, 12)}...
                      {bkp.retentionExpiresAt ? ` · Retains until ${formatDateTime(bkp.retentionExpiresAt)}` : ''}
                    </p>
                    {bkp.lastSandboxSummary && (
                      <p className="text-[10px] text-slate-400">{bkp.lastSandboxSummary}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyOwnerAction !== null}
                      onClick={() => void handleVerifyBackup(bkp.id)}
                      className="px-2.5 py-1 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={!bkp.verified || busyOwnerAction !== null}
                      onClick={() => void handleSandboxTestBackup(bkp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00D4FF]/35 text-[#00D4FF] hover:bg-[#00D4FF]/15 disabled:opacity-40 whitespace-nowrap"
                    >
                      <FlaskConical className="h-3 w-3" />
                      <span>Test Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadBackup(bkp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download</span>
                    </button>
                    {confirmRestoreId === bkp.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyOwnerAction !== null}
                          onClick={() => void handleRestoreBackup(bkp.id)}
                          className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-bold whitespace-nowrap"
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          className="px-2 py-1 rounded border border-white/15 text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!bkp.verified || busyOwnerAction !== null}
                        onClick={() => setConfirmRestoreId(bkp.id)}
                        className="px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 disabled:opacity-40 whitespace-nowrap"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {(ownerSec?.backups?.length ?? 0) === 0 && (
                <p className="text-slate-500">
                  No verified snapshots saved yet. Click Create Verified Snapshot above to archive a signed checkpoint.
                </p>
              )}
            </div>
          </div>

          {/* 7. Firebase-Only & Non-Destructive Legacy JSON Sync (Project Owner Only) */}
          <div className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-semibold text-white">
                  Firebase Cloud Firestore &amp; Non-Destructive Legacy Sync
                </h4>
                <p className="text-[11px] text-slate-400">
                  Compares read-only legacy JSON snapshot records against live Cloud Firestore (project{' '}
                  <span className="font-mono text-[#00D4FF]">bold-atlas-bc62s</span>) and inserts ONLY missing document IDs. Existing Firestore records are preserved untouched.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={migrationBusy}
                  onClick={async () => {
                    setMigrationBusy(true);
                    try {
                      const res = await previewLegacyFirestoreMigration();
                      setMigrationPreview(res.summary);
                      onNotify(`Dry-run complete: ${res.summary.totalMissingToInsert} missing records eligible for non-destructive upsert.`);
                    } catch (e) {
                      onError(e, 'Failed to inspect legacy JSON vs Firestore.');
                    } finally {
                      setMigrationBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded border border-[#00D4FF]/45 text-[#00D4FF] hover:bg-[#00D4FF]/15 text-[11px] font-semibold disabled:opacity-50"
                >
                  {migrationBusy ? 'Inspecting...' : 'Preview Legacy vs Firestore Diff'}
                </button>
                <button
                  type="button"
                  disabled={migrationBusy || !migrationPreview || migrationPreview.totalMissingToInsert === 0}
                  onClick={async () => {
                    setMigrationBusy(true);
                    try {
                      const res = await executeNonDestructiveLegacyMigration();
                      setMigrationResult(res);
                      const refreshed = await previewLegacyFirestoreMigration();
                      setMigrationPreview(refreshed.summary);
                      onNotify(`Upserted ${res.insertedCount} missing records; preserved ${res.skippedExistingCount} existing Firestore records.`);
                    } catch (e) {
                      onError(e, 'Non-destructive migration failed.');
                    } finally {
                      setMigrationBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[#06070B] text-[11px] font-bold disabled:opacity-40"
                >
                  Sync Missing Records (Non-Destructive)
                </button>
              </div>
            </div>

            {migrationPreview && (
              <div className="rounded border border-white/10 bg-[#0D1017] p-3 space-y-2 text-[11px]">
                <p className="text-slate-300">
                  Preserved existing Firestore docs:{' '}
                  <span className="font-mono text-emerald-400">
                    {migrationPreview.preservedExistingIds.length}
                  </span>{' '}
                  · Missing legacy records ready to insert:{' '}
                  <span className="font-mono text-[#00D4FF]">
                    {migrationPreview.totalMissingToInsert}
                  </span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[10px] text-slate-400">
                  {Object.keys(migrationPreview.missingToUpsertCounts).map((col) => (
                    <div key={col} className="rounded bg-[#06070B] p-2 border border-white/[0.06]">
                      <div className="text-slate-300 font-semibold truncate">{col}</div>
                      <div>
                        FS: {migrationPreview.existingFirestoreCounts[col] ?? 0} · +
                        {migrationPreview.missingToUpsertCounts[col] ?? 0}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {migrationResult && (
              <div className="rounded border border-emerald-500/35 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-300">
                Completed at {formatDateTime(migrationResult.executedAt)}: Inserted{' '}
                <span className="font-mono font-bold">{migrationResult.insertedCount}</span> new records, skipped{' '}
                <span className="font-mono font-bold">{migrationResult.skippedExistingCount}</span> existing records.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Section02AuthorizedAdmins({
  data,
  currentAdmin,
  onNotify,
  onError,
}: Omit<SectionsSecurityAdminsProps, 'section' | 'sessionRemaining' | 'onOpenReauth'>) {
  const { setOwnerAdminPassword } = useAdminAuth();
  const [newAdminDisplay, setNewAdminDisplay] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminPerms, setNewAdminPerms] = useState<AdminSectionId[]>(DEFAULT_SUBADMIN_PERMS);

  const [ownerPasswordInput, setOwnerPasswordInput] = useState('');
  const [ownerDisplayInput, setOwnerDisplayInput] = useState(currentAdmin.displayName);
  const [savingOwnerPass, setSavingOwnerPass] = useState(false);

  const [editingAdm, setEditingAdm] = useState<AdminAccountInfo | null>(null);
  const [editDisplay, setEditDisplay] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editPerms, setEditPerms] = useState<AdminSectionId[]>([]);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    admin: AdminAccountInfo;
    action: AdminStatusActionType;
  } | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const adminsList = data.admins || [currentAdmin];
  const ownerAccount = adminsList.find((a) => a.isOwner) || currentAdmin;

  const getAdminEffectiveStatus = (adm: AdminAccountInfo): 'active' | 'suspended' | 'revoked' =>
    deriveAdminEffectiveStatus(adm);

  const togglePerm = (list: AdminSectionId[], id: AdminSectionId): AdminSectionId[] =>
    list.includes(id) ? list.filter((p) => p !== id) : [...list, id].sort();

  const handleSaveOwnerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingOwnerPass) return;
    setSavingOwnerPass(true);
    try {
      await setOwnerAdminPassword(ownerPasswordInput, ownerDisplayInput);
      setOwnerPasswordInput('');
      onNotify(
        `Project Owner Admin Email/Password login credentials updated for ${currentAdmin.email}.`
      );
    } catch (err) {
      onError(err, 'Failed to update Owner Admin password.');
    } finally {
      setSavingOwnerPass(false);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApiFetch<{ admin: AdminAccountInfo }>('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify({
          email: newAdminEmail,
          displayName: newAdminDisplay,
          password: newAdminPassword,
          permissions: newAdminPerms,
        }),
      });
      setNewAdminEmail('');
      setNewAdminDisplay('');
      setNewAdminPassword('');
      setNewAdminPerms(DEFAULT_SUBADMIN_PERMS);
      onNotify(`Dedicated Sub-Admin "${res.admin.displayName}" provisioned.`);
    } catch (e) {
      onError(e, 'Failed to create Admin account.');
    }
  };

  const openEditAdmin = (adm: AdminAccountInfo) => {
    setEditingAdm(adm);
    setEditDisplay(adm.displayName);
    setEditActive(adm.active);
    setEditPerms(
      Array.isArray(adm.permissions) ? adm.permissions : DEFAULT_SUBADMIN_PERMS
    );
  };

  const handleSaveEditAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdm) return;
    const targetKey = getAdminStableTargetKey(editingAdm);
    if (!targetKey) {
      onError(new Error('Administrator identifier is missing.'), 'Failed to update administrator.');
      return;
    }
    try {
      const res = await adminApiFetch<{ admin: AdminAccountInfo }>(
        `/api/admin/admins/${encodeURIComponent(targetKey)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            docId: editingAdm.id || undefined,
            uid: editingAdm.uid || undefined,
            email: editingAdm.email || undefined,
            displayName: editDisplay,
            active: editActive,
            permissions: editPerms,
          }),
        }
      );
      setEditingAdm(null);
      onNotify(`Administrator "${res.admin.displayName}" updated.`);
    } catch (e) {
      onError(e, 'Failed to update administrator.');
    }
  };

  const executeAdminStatusAction = async (
    adm: AdminAccountInfo,
    action: AdminStatusActionType
  ) => {
    const targetKey = getAdminStableTargetKey(adm);
    if (!targetKey) {
      onError(
        new Error('Administrator identifier is missing for this record.'),
        `Failed to ${action} administrator.`
      );
      return;
    }
    setStatusBusyId(targetKey);
    try {
      await adminApiFetch<{ admin?: AdminAccountInfo; ok?: boolean }>(
        `/api/admin/admins/${encodeURIComponent(targetKey)}/${action}`,
        {
          method: 'POST',
          body: JSON.stringify({
            docId: adm.id || undefined,
            uid: adm.uid || undefined,
            email: adm.email || undefined,
          }),
        }
      );
      setStatusConfirmTarget(null);
      if (action === 'suspend') {
        onNotify(`Admin account "${adm.displayName}" suspended. Role and permissions preserved.`);
      } else if (action === 'unsuspend') {
        onNotify(`Admin account "${adm.displayName}" unsuspended and reactivated.`);
      } else if (action === 'revoke') {
        onNotify(`Admin privileges revoked for "${adm.displayName}". Identity & permissions preserved for recovery.`);
      } else if (action === 'remove-revocation') {
        onNotify(`Revocation removed for "${adm.displayName}". Admin access reactivated with preserved role & permissions.`);
      } else {
        onNotify(`Admin access restored for "${adm.displayName}" with preserved role & permissions.`);
      }
    } catch (e) {
      onError(e, `Failed to ${action} administrator.`);
    } finally {
      setStatusBusyId(null);
    }
  };

  const adminActivityLogs = data.auditLogs
    .filter(
      (l) =>
        l.action.includes('ADMIN') ||
        l.targetType === 'admin' ||
        l.targetType === 'admin_account' ||
        l.targetType === 'settings' ||
        l.adminId
    )
    .slice(0, 12);

  const activeAdminsCount = adminsList.filter((a) => getAdminEffectiveStatus(a) === 'active').length;
  const suspendedAdminsCount = adminsList.filter((a) => getAdminEffectiveStatus(a) === 'suspended').length;
  const revokedAdminsCount = adminsList.filter((a) => getAdminEffectiveStatus(a) === 'revoked').length;

  return (
    <div className="space-y-6 text-xs">
      {/* Project Owner Details */}
      <div className="rounded-xl border border-[#A855F7]/35 bg-[#06070B] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#A855F7] mt-0.5 shrink-0" />
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A855F7]">
              Project Owner Details
            </p>
            <h3 className="font-display text-2xl font-bold text-white">
              {ownerAccount.displayName}
            </h3>
            <p className="font-mono text-slate-300">{ownerAccount.email}</p>
            <p className="text-slate-500 mt-1">
              Full Authority: Sections 01–15 · Can create, edit, suspend, revoke, or restore Sub-Admins without losing permissions history.
            </p>
          </div>
        </div>
        <div className="font-mono text-right text-slate-400 space-y-0.5">
          <p className="text-emerald-400 font-bold">
            Active Admins: {activeAdminsCount}
          </p>
          <p className="text-amber-400">Suspended: {suspendedAdminsCount}</p>
          <p className="text-red-400">Revoked: {revokedAdminsCount}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Authorized Admins Roster + Edit Modal Drawer */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
            <h3 className="font-display text-xl font-bold text-white flex items-center gap-2 border-b border-white/[0.08] pb-3">
              <UserCheck className="h-4 w-4 text-[#00D4FF]" />
              <span>Admin Roles, Permissions & Access List ({adminsList.length})</span>
            </h3>

            <div className="space-y-2.5">
              {adminsList.map((adm) => {
                const targetKey = getAdminStableTargetKey(adm) || adm.email || adm.displayName;
                const isBusy = statusBusyId === targetKey;
                const effStatus = getAdminEffectiveStatus(adm);
                const perms = adm.isOwner
                  ? ADMIN_SECTIONS.map((s) => s.id)
                  : adm.permissions || DEFAULT_SUBADMIN_PERMS;
                const statusBadgeStyle =
                  effStatus === 'active'
                    ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10'
                    : effStatus === 'suspended'
                    ? 'text-amber-300 border-amber-500/40 bg-amber-500/10'
                    : 'text-red-300 border-red-500/40 bg-red-500/10';
                return (
                  <div
                    key={targetKey}
                    className={`rounded-lg border p-4 space-y-2.5 ${
                      effStatus === 'revoked'
                        ? 'border-red-500/25 bg-[#120A0D]'
                        : effStatus === 'suspended'
                        ? 'border-amber-500/25 bg-[#12100A]'
                        : 'border-white/[0.08] bg-[#0D1017]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-white">{adm.displayName}</span>
                          <span className="font-mono text-[#A855F7]">
                            {adm.isOwner ? 'Project Owner' : 'Sub-Admin'}
                          </span>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase font-bold ${statusBadgeStyle}`}>
                            {effStatus === 'active'
                              ? 'ACTIVE'
                              : effStatus === 'suspended'
                              ? 'SUSPENDED'
                              : 'REVOKED'}
                          </span>
                        </div>
                        <p className="font-mono text-slate-400 mt-0.5">{adm.email}</p>
                        {effStatus === 'suspended' && adm.suspendedAt && (
                          <p className="text-[11px] text-amber-300/90 mt-1">
                            Suspended {formatDateTime(adm.suspendedAt)}{adm.suspendedBy ? ` by ${adm.suspendedBy}` : ''}
                          </p>
                        )}
                        {effStatus === 'revoked' && adm.revokedAt && (
                          <p className="text-[11px] text-red-300/90 mt-1">
                            Revoked {formatDateTime(adm.revokedAt)}{adm.revokedBy ? ` by ${adm.revokedBy}` : ''}
                          </p>
                        )}
                        {effStatus === 'active' && adm.restoredAt && (
                          <p className="text-[11px] text-emerald-300/90 mt-1">
                            Restored {formatDateTime(adm.restoredAt)}{adm.restoredBy ? ` by ${adm.restoredBy}` : ''}
                          </p>
                        )}
                      </div>

                      {currentAdmin.isOwner && !adm.isOwner && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditAdmin(adm)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-200 border border-[#00D4FF]/35 hover:bg-[#00D4FF]/10 rounded whitespace-nowrap min-h-[34px]"
                          >
                            <Edit3 className="h-3 w-3 text-[#00D4FF]" />
                            <span>Edit Details</span>
                          </button>

                          {effStatus === 'active' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'suspend' })}
                                className="px-2.5 py-1.5 text-amber-300 border border-amber-500/35 rounded hover:bg-amber-500/10 whitespace-nowrap min-h-[34px] disabled:opacity-50"
                              >
                                Suspend
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'revoke' })}
                                className="px-2.5 py-1.5 text-red-300 border border-red-500/35 rounded hover:bg-red-500/10 whitespace-nowrap min-h-[34px] disabled:opacity-50"
                              >
                                Revoke
                              </button>
                            </>
                          )}

                          {effStatus === 'suspended' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'unsuspend' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-emerald-300 border border-emerald-500/40 rounded hover:bg-emerald-500/15 whitespace-nowrap min-h-[34px] font-semibold disabled:opacity-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Unsuspend / Reactivate</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'revoke' })}
                                className="px-2.5 py-1.5 text-red-300 border border-red-500/35 rounded hover:bg-red-500/10 whitespace-nowrap min-h-[34px] disabled:opacity-50"
                              >
                                Revoke
                              </button>
                            </>
                          )}

                          {effStatus === 'revoked' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'restore' })}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded font-bold whitespace-nowrap min-h-[34px] disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Restore Access</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setStatusConfirmTarget({ admin: adm, action: 'remove-revocation' })}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-cyan-200 border border-cyan-400/45 bg-cyan-500/10 hover:bg-cyan-500/20 rounded font-semibold whitespace-nowrap min-h-[34px] disabled:opacity-50"
                              >
                                <Unlock className="h-3.5 w-3.5" />
                                <span>Remove Revocation</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/[0.05] text-[11px] text-slate-400">
                      <span className="text-slate-500">Preserved Role &amp; Sections: </span>
                      <span className="font-mono text-slate-200">
                        {adm.isOwner ? 'ALL (01–15)' : perms.length ? perms.join(', ') : 'None'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {statusConfirmTarget && (() => {
            const modalTargetKey =
              getAdminStableTargetKey(statusConfirmTarget.admin) ||
              statusConfirmTarget.admin.email ||
              statusConfirmTarget.admin.displayName;
            const modalBusy = statusBusyId === modalTargetKey;
            return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#0D1017] p-5 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#00D4FF]">
                      Owner Confirmation Required
                    </p>
                    <h4 className="font-display text-lg font-bold text-white">
                      {statusConfirmTarget.action === 'suspend'
                        ? 'Confirm Admin Suspension'
                        : statusConfirmTarget.action === 'unsuspend'
                        ? 'Confirm Admin Unsuspend / Reactivate'
                        : statusConfirmTarget.action === 'revoke'
                        ? 'Confirm Admin Access Revocation'
                        : statusConfirmTarget.action === 'remove-revocation'
                        ? 'Confirm Remove Admin Revocation'
                        : 'Confirm Admin Access Restoration'}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatusConfirmTarget(null)}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <p>
                    Target Administrator:{' '}
                    <span className="font-bold text-white">{statusConfirmTarget.admin.displayName}</span>{' '}
                    (<span className="font-mono text-[#00D4FF]">{statusConfirmTarget.admin.email}</span>)
                  </p>
                  {statusConfirmTarget.action === 'suspend' && (
                    <p className="rounded border border-amber-500/30 bg-amber-950/20 p-2.5 text-amber-200">
                      Suspending temporarily blocks Admin sign-in and active sessions. Role and section permissions remain preserved so you can unsuspend anytime.
                    </p>
                  )}
                  {statusConfirmTarget.action === 'unsuspend' && (
                    <p className="rounded border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-emerald-200">
                      Unsuspending restores active Admin login immediately with previously assigned sections:{' '}
                      <span className="font-mono">
                        {(statusConfirmTarget.admin.permissions || DEFAULT_SUBADMIN_PERMS).join(', ') || 'None'}
                      </span>.
                    </p>
                  )}
                  {statusConfirmTarget.action === 'revoke' && (
                    <p className="rounded border border-red-500/30 bg-red-950/20 p-2.5 text-red-200">
                      Revoking blocks all Administrator access and terminates active sessions. The admin record, history, and section permissions are preserved (never deleted) and can be restored by the Owner later.
                    </p>
                  )}
                  {statusConfirmTarget.action === 'remove-revocation' && (
                    <p className="rounded border border-cyan-500/30 bg-cyan-950/20 p-2.5 text-cyan-200">
                      Removing revocation clears the revocation restriction and reactivates Admin sign-in with preserved role &amp; sections:{' '}
                      <span className="font-mono">
                        {(statusConfirmTarget.admin.permissions || DEFAULT_SUBADMIN_PERMS).join(', ') || 'None'}
                      </span>. Recorded under {currentAdmin.email} in the Audit Log.
                    </p>
                  )}
                  {statusConfirmTarget.action === 'restore' && (
                    <p className="rounded border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-emerald-200">
                      Restoring access re-enables Admin sign-in with preserved role &amp; sections:{' '}
                      <span className="font-mono">
                        {(statusConfirmTarget.admin.permissions || DEFAULT_SUBADMIN_PERMS).join(', ') || 'None'}
                      </span>. This action is recorded under {currentAdmin.email} in the Audit Log.
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => setStatusConfirmTarget(null)}
                    className="px-3.5 py-2 rounded border border-white/15 text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() =>
                      void executeAdminStatusAction(
                        statusConfirmTarget.admin,
                        statusConfirmTarget.action
                      )
                    }
                    className={`px-4 py-2 rounded font-bold ${
                      statusConfirmTarget.action === 'revoke'
                        ? 'bg-red-500 hover:bg-red-400 text-white'
                        : statusConfirmTarget.action === 'suspend'
                        ? 'bg-amber-400 hover:bg-amber-300 text-[#06070B]'
                        : statusConfirmTarget.action === 'remove-revocation'
                        ? 'bg-cyan-400 hover:bg-cyan-300 text-[#06070B]'
                        : 'bg-emerald-400 hover:bg-emerald-300 text-[#06070B]'
                    }`}
                  >
                    {modalBusy
                      ? 'Applying...'
                      : statusConfirmTarget.action === 'suspend'
                      ? 'Confirm Suspend'
                      : statusConfirmTarget.action === 'unsuspend'
                      ? 'Confirm Unsuspend'
                      : statusConfirmTarget.action === 'revoke'
                      ? 'Confirm Revoke'
                      : statusConfirmTarget.action === 'remove-revocation'
                      ? 'Confirm Remove Revocation'
                      : 'Confirm Restore Access'}
                  </button>
                </div>
              </div>
            </div>
            );
          })()}

          {/* Inline Edit Sub-Admin Panel */}
          {editingAdm && (
            <form
              onSubmit={handleSaveEditAdmin}
              className="rounded-xl border border-[#00D4FF]/45 bg-[#06070B] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <h4 className="font-display text-lg font-bold text-white">
                  Edit Admin Details — {editingAdm.email}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingAdm(null)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Admin Display Name</label>
                  <input
                    type="text"
                    required
                    value={editDisplay}
                    onChange={(e) => setEditDisplay(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                  />
                </div>
                <div className="flex items-end">
                  <label className="w-full flex items-center justify-between rounded border border-white/15 bg-[#0D1017] px-3 py-2 cursor-pointer">
                    <span className="text-slate-200">Account Active</span>
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                      className="accent-[#00D4FF]"
                    />
                  </label>
                </div>
              </div>

              <div>
                <p className="text-slate-300 font-semibold mb-2">Allowed Admin Sections (01–15)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ADMIN_SECTIONS.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0D1017] px-2.5 py-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editPerms.includes(s.id)}
                        onChange={() => setEditPerms((prev) => togglePerm(prev, s.id))}
                        className="accent-[#00D4FF]"
                      />
                      <span className="font-mono text-[#A855F7]">{s.id}</span>
                      <span className="text-slate-200 truncate">{s.title}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAdm(null)}
                  className="px-3.5 py-1.5 rounded border border-white/15 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8]"
                >
                  Save Admin Changes
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Add Dedicated Sub-Admin & Owner Password Controls (Owner Only) */}
        <div className="lg:col-span-5 space-y-4">
          {currentAdmin.isOwner && (
            <form
              onSubmit={handleSaveOwnerPassword}
              className="rounded-xl border border-[#A855F7]/35 bg-[#06070B] p-5 space-y-3"
            >
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2 border-b border-white/[0.08] pb-3">
                <KeyRound className="h-4 w-4 text-[#A855F7]" />
                <span>Set / Update Owner Login Password</span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Allows <span className="font-mono text-slate-200">{ownerAccount.email}</span> to sign in via the Admin Email &amp; Password form as well as Google Sign-In.
              </p>
              <input
                type="text"
                required
                value={ownerDisplayInput}
                onChange={(e) => setOwnerDisplayInput(e.target.value)}
                placeholder="Owner Display Name"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <input
                type="password"
                required
                minLength={10}
                value={ownerPasswordInput}
                onChange={(e) => setOwnerPasswordInput(e.target.value)}
                placeholder="New strong password (min 10 chars, upper+lower+digit)"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <button
                type="submit"
                disabled={savingOwnerPass}
                className="w-full py-2 font-bold uppercase tracking-wider text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md disabled:opacity-60"
              >
                {savingOwnerPass ? 'Saving Password...' : 'Save Owner Admin Password'}
              </button>
            </form>
          )}

          {currentAdmin.isOwner ? (
            <form
              onSubmit={handleGrantAdmin}
              className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3"
            >
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2 border-b border-white/[0.08] pb-3">
                <UserPlus className="h-4 w-4 text-[#00D4FF]" />
                <span>Add Dedicated Sub-Admin</span>
              </h3>

              <input
                type="text"
                required
                value={newAdminDisplay}
                onChange={(e) => setNewAdminDisplay(e.target.value)}
                placeholder="Display Name (e.g. MOD_ALPHA)"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="Dedicated Sub-Admin Email"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <input
                type="password"
                required
                minLength={10}
                value={newAdminPassword}
                onChange={(e) => setNewAdminPassword(e.target.value)}
                placeholder="Strong password (min 10 characters)"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />

              <div className="pt-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-slate-300 font-semibold flex items-center gap-1">
                    <CheckSquare className="h-3.5 w-3.5 text-[#A855F7]" />
                    <span>Section Permissions</span>
                  </span>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNewAdminPerms(DEFAULT_SUBADMIN_PERMS)}
                      className="text-[#00D4FF] hover:underline"
                    >
                      Ops Defaults (03–14)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewAdminPerms([])}
                      className="text-slate-400 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
                  {ADMIN_SECTIONS.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0D1017] px-2.5 py-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={newAdminPerms.includes(s.id)}
                        onChange={() => setNewAdminPerms((prev) => togglePerm(prev, s.id))}
                        className="accent-[#A855F7]"
                      />
                      <span className="font-mono text-[#A855F7]">{s.id}</span>
                      <span className="text-slate-200 truncate">{s.title}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md"
              >
                Create Verified Sub-Admin
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 text-slate-400 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <p>
                Only the authorized Project Owner ({ownerAccount.email}) can provision, edit permissions for, or revoke Sub-Admin accounts.
              </p>
            </div>
          )}

          {/* Recent Admin Activity History */}
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
            <h4 className="font-semibold text-white">Recent Admin Activity History</h4>
            {adminActivityLogs.length === 0 ? (
              <p className="text-slate-500">No recent administrator activity recorded.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {adminActivityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded border border-white/[0.06] bg-[#0D1017] px-3 py-2 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#A855F7]">{log.adminIgn}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#00D4FF]">{log.action}</p>
                    <p className="text-slate-300">{log.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
