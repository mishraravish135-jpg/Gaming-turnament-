import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  Filter,
  Gamepad2,
  History,
  Image as ImageIcon,
  Info,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import type {
  HistoricalRankingAuditData,
  MatchHistoryEntry,
  MatchHistoryPlayerRecord,
  MostRegisteredPlayerEntry,
  Payment,
  Registration,
} from '../../types';
import type { AdminOverviewData } from './adminTypes';

interface SectionMatchHistoryArchiveProps {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

interface DeleteModalTarget {
  type: 'registration' | 'payment';
  id: string;
  title: string;
  subtitle: string;
  reg?: Registration;
  pay?: Payment;
}

interface MigrationReport {
  totalRecordsFound: number;
  successfullyMigrated: number;
  migratedMatchIds: string[];
  duplicatesIdentified: number;
  duplicateRecords: Array<{ type: string; id: string; tournamentId: string; note: string }>;
  unresolvedCount: number;
  unresolvedRecords: Array<{ matchId: string; tournamentId: string; status: string; reason: string }>;
}

export function SectionMatchHistoryArchive({
  data,
  onNotify,
  onError,
}: SectionMatchHistoryArchiveProps) {
  // MUST select an archived match first. By default null so unrelated records don't mix.
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [sectionMode, setSectionMode] = useState<'vault' | 'ranking_audit'>('vault');
  const [activeTab, setActiveTab] = useState<'matches' | 'payments'>('matches');

  const [searchQuery, setSearchQuery] = useState('');
  const [vaultTournamentFilter, setVaultTournamentFilter] = useState('ALL');
  const [vaultMatchFilter, setVaultMatchFilter] = useState('ALL');
  const [vaultDateFilter, setVaultDateFilter] = useState('');
  const [vaultSearchQuery, setVaultSearchQuery] = useState('');
  const [zoomedScreenshot, setZoomedScreenshot] = useState<{ url: string; label: string } | null>(null);
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState<string>('all');
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationReport, setMigrationReport] = useState<MigrationReport | null>(null);
  const [, setCopiedUtr] = useState<string | null>(null);

  const [previewEntry, setPreviewEntry] = useState<MatchHistoryEntry | null>(null);
  const [localVisibilityOverrides, setLocalVisibilityOverrides] = useState<Record<string, boolean>>({});
  const [localPublishedOverrides, setLocalPublishedOverrides] = useState<Record<string, boolean>>({});

  const [rescanningRankings, setRescanningRankings] = useState(false);
  const [localRankingAudit, setLocalRankingAudit] = useState<HistoricalRankingAuditData | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [inspectingAuditPlayer, setInspectingAuditPlayer] = useState<MostRegisteredPlayerEntry | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DeleteModalTarget | null>(null);
  const [deletedRegIds, setDeletedRegIds] = useState<Set<string>>(() => new Set());
  const [deletedPayIds, setDeletedPayIds] = useState<Set<string>>(() => new Set());

  const historyEntries = useMemo(() => {
    return [...(data.matchHistory || [])].sort((a, b) =>
      (b.publishedAt || b.completedAt || b.createdAt || '').localeCompare(
        a.publishedAt || a.completedAt || a.createdAt || ''
      )
    );
  }, [data.matchHistory]);

  const uniqueVaultTournaments = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of historyEntries) {
      if (h.tournamentId && !map.has(h.tournamentId)) {
        map.set(h.tournamentId, h.tournamentName || h.tournamentId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [historyEntries]);

  const availableVaultMatches = useMemo(() => {
    return historyEntries.filter(
      (h) => vaultTournamentFilter === 'ALL' || h.tournamentId === vaultTournamentFilter
    );
  }, [historyEntries, vaultTournamentFilter]);

  const filteredVaultEntries = useMemo(() => {
    const q = vaultSearchQuery.trim().toLowerCase();
    return historyEntries.filter((h) => {
      if (vaultTournamentFilter !== 'ALL' && h.tournamentId !== vaultTournamentFilter) {
        return false;
      }
      if (vaultMatchFilter !== 'ALL' && h.matchId !== vaultMatchFilter && h.id !== vaultMatchFilter) {
        return false;
      }
      if (vaultDateFilter) {
        const dayStr = (h.publishedAt || h.completedAt || h.scheduledAt || h.createdAt || '').slice(0, 10);
        if (dayStr !== vaultDateFilter) return false;
      }
      if (q) {
        const hit =
          (h.tournamentName || '').toLowerCase().includes(q) ||
          (h.tournamentId || '').toLowerCase().includes(q) ||
          (h.matchName || '').toLowerCase().includes(q) ||
          (h.matchId || '').toLowerCase().includes(q) ||
          (h.matchCode || '').toLowerCase().includes(q) ||
          (h.championTeam || '').toLowerCase().includes(q) ||
          (h.winnerName || '').toLowerCase().includes(q) ||
          (h.loserName || '').toLowerCase().includes(q) ||
          (h.sideATeamName || '').toLowerCase().includes(q) ||
          (h.sideBTeamName || '').toLowerCase().includes(q) ||
          (h.publishedBy || '').toLowerCase().includes(q) ||
          (h.players || []).some(
            (p) =>
              (p.playerName || '').toLowerCase().includes(q) ||
              (p.playerUid || '').toLowerCase().includes(q) ||
              (p.teamName || '').toLowerCase().includes(q) ||
              (p.roster || []).some(
                (rm) =>
                  (rm.ign || '').toLowerCase().includes(q) ||
                  (rm.ffUid || '').toLowerCase().includes(q) ||
                  (rm.playerName || '').toLowerCase().includes(q)
              )
          );
        if (!hit) return false;
      }
      return true;
    });
  }, [
    historyEntries,
    vaultTournamentFilter,
    vaultMatchFilter,
    vaultDateFilter,
    vaultSearchQuery,
  ]);

  const unresolvedMatches = useMemo(() => {
    return data.unresolvedCompletedMatches || [];
  }, [data.unresolvedCompletedMatches]);

  const selectedEntry: MatchHistoryEntry | null = useMemo(() => {
    if (!selectedHistoryId) return null;
    return historyEntries.find((h) => h.id === selectedHistoryId) || null;
  }, [selectedHistoryId, historyEntries]);

  const filteredPlayers = useMemo(() => {
    if (!selectedEntry) return [];
    const players = (selectedEntry.players || []).filter(
      (p) => !(p.registrationId && deletedRegIds.has(p.registrationId))
    );
    if (!searchQuery.trim()) return players;
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      const rosterHit = (p.roster || []).some(
        (m) =>
          (m.ign || '').toLowerCase().includes(q) ||
          (m.ffUid || '').toLowerCase().includes(q) ||
          (m.playerName || '').toLowerCase().includes(q)
      );
      return (
        (p.teamName || '').toLowerCase().includes(q) ||
        (p.playerName || '').toLowerCase().includes(q) ||
        (p.playerUid || '').toLowerCase().includes(q) ||
        (p.transactionRef || '').toLowerCase().includes(q) ||
        rosterHit
      );
    });
  }, [selectedEntry, deletedRegIds, searchQuery]);

  const filteredPayments = useMemo(() => {
    if (!selectedEntry) return [];
    return (data.payments || []).filter((p: Payment) => {
      if (deletedPayIds.has(p.id)) return false;
      if (p.tournamentId !== selectedEntry.tournamentId) return false;
      if (selectedPaymentStatus !== 'all' && p.status !== selectedPaymentStatus) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        (p.transactionRef || '').toLowerCase().includes(q) ||
        (p.userIgn || '').toLowerCase().includes(q) ||
        (p.squadName || '').toLowerCase().includes(q) ||
        (p.id || '').toLowerCase().includes(q) ||
        (p.gatewayMethod || '').toLowerCase().includes(q)
      );
    });
  }, [data.payments, selectedEntry, deletedPayIds, selectedPaymentStatus, searchQuery]);

  const handleCopyUtr = (utr: string) => {
    navigator.clipboard.writeText(utr);
    setCopiedUtr(utr);
    onNotify(`Copied UTR: ${utr}`);
    setTimeout(() => setCopiedUtr(null), 2000);
  };

  const handleRunMigration = async () => {
    setMigrating(true);
    try {
      const res = await adminApiFetch<{ report: MigrationReport }>(
        '/api/admin/match-history/migrate',
        { method: 'POST', body: JSON.stringify({}) }
      );
      setMigrationReport(res.report);
      onNotify(
        `Historical migration completed: ${res.report.successfullyMigrated} archived, ${res.report.unresolvedCount} unresolved pending results.`
      );
    } catch (e) {
      onError(e, 'Historical migration failed.');
    } finally {
      setMigrating(false);
    }
  };

  const handleTogglePublicVisibility = async (entry: MatchHistoryEntry, nextVisible: boolean) => {
    const id = entry.id || entry.matchId;
    setBusy(true);
    try {
      await adminApiFetch(`/api/admin/match-history/${encodeURIComponent(id)}/public-visibility`, {
        method: 'POST',
        body: JSON.stringify({ showInPublicHistory: nextVisible }),
      });
      setLocalVisibilityOverrides((prev) => ({ ...prev, [id]: nextVisible }));
      onNotify(
        nextVisible
          ? `"${entry.matchName}" is now visible in Public Match History.`
          : `"${entry.matchName}" has been hidden from Public Match History.`
      );
    } catch (e) {
      onError(e, 'Failed to update public visibility.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishArchivedMatch = async (entry: MatchHistoryEntry) => {
    const id = entry.id || entry.matchId;
    setBusy(true);
    try {
      await adminApiFetch(`/api/admin/match-history/${encodeURIComponent(id)}/publish-archived`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setLocalVisibilityOverrides((prev) => ({ ...prev, [id]: true }));
      setLocalPublishedOverrides((prev) => ({ ...prev, [id]: true }));
      onNotify(`"${entry.matchName}" officially published to Public Match History!`);
    } catch (e) {
      onError(e, 'Failed to publish archived match.');
    } finally {
      setBusy(false);
    }
  };

  const handleRescanHistoricalRankings = async () => {
    setRescanningRankings(true);
    try {
      const res = await adminApiFetch<{ report: HistoricalRankingAuditData }>(
        '/api/admin/historical-ranking/re-scan',
        { method: 'POST', body: JSON.stringify({}) }
      );
      setLocalRankingAudit(res.report);
      onNotify(
        `Historical re-scan complete: ${res.report.totalUniquePlayers} unique players ranked across ${res.report.totalMatchesScanned} matches!`
      );
    } catch (e) {
      onError(e, 'Historical ranking re-scan failed.');
    } finally {
      setRescanningRankings(false);
    }
  };

  const activeAuditData = localRankingAudit || data.historicalRankingAudit || null;

  const filteredAuditRankings = useMemo(() => {
    if (!activeAuditData?.allRankings) return [];
    const q = auditSearch.trim().toLowerCase();
    if (!q) return activeAuditData.allRankings;
    return activeAuditData.allRankings.filter(
      (p) =>
        (p.playerName || '').toLowerCase().includes(q) ||
        (p.ffUid || '').toLowerCase().includes(q) ||
        (p.userId || '').toLowerCase().includes(q)
    );
  }, [activeAuditData, auditSearch]);

  const handleQuickVerifyPlayer = async (
    regId: string,
    playerIndex: number,
    status: 'VERIFIED' | 'REJECTED'
  ) => {
    setBusy(true);
    try {
      await adminApiFetch(`/api/admin/registrations/${regId}/verify-player`, {
        method: 'POST',
        body: JSON.stringify({ playerIndex, status, note: 'Updated from Match History Archive' }),
      });
      onNotify(`Player verification updated to ${status}.`);
    } catch (e) {
      onError(e, 'Failed to update player verification.');
    } finally {
      setBusy(false);
    }
  };

  const executeDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (deleteTarget.type === 'registration') {
        const reg = deleteTarget.reg;
        await adminApiFetch(`/api/admin/registrations/${deleteTarget.id}`, {
          method: 'DELETE',
          body: JSON.stringify({
            userId: reg?.userId,
            tournamentId: reg?.tournamentId,
          }),
        });
        setDeletedRegIds((prev) => new Set([...prev, deleteTarget.id]));
        onNotify(`Squad "${deleteTarget.title}" removed from registration records.`);
      } else if (deleteTarget.type === 'payment') {
        await adminApiFetch(`/api/admin/payments/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        setDeletedPayIds((prev) => new Set([...prev, deleteTarget.id]));
        onNotify(`Payment record ${deleteTarget.title} permanently deleted.`);
      }
      setDeleteTarget(null);
    } catch (e) {
      onError(e, 'Delete operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const totalVerifiedPaymentsAmount = filteredPayments
    .filter((p) => p.status === 'Verified')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  return (
    <div className="space-y-6 text-xs relative">
      {/* 1. TOP HEADER BANNER */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#00D4FF]/10 border border-[#00D4FF]/35 text-[#00D4FF] font-mono font-bold text-[11px] uppercase tracking-wider">
            <History className="h-3.5 w-3.5" />
            <span>Section 29 — Central Match History Vault</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-white">
            Published Match History &amp; Historical Archive
          </h2>
          <p className="text-slate-400 text-xs">
            केवल Result Publish होने के बाद ही मैच इस सेंट्रल हिस्ट्री वॉल्ट में मूव होता है। बिना Result वाले Completed मैच अलग Admin Pending Queue में सुरक्षित रहते हैं।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!selectedEntry && (
            <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-white/10 bg-[#0D1017]">
              <button
                type="button"
                onClick={() => setSectionMode('vault')}
                className={`px-3 py-1.5 rounded-md font-bold text-xs flex items-center gap-1.5 transition-colors ${
                  sectionMode === 'vault'
                    ? 'bg-[#00D4FF] text-[#06070B]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                <span>Match Vault ({historyEntries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSectionMode('ranking_audit')}
                className={`px-3 py-1.5 rounded-md font-bold text-xs flex items-center gap-1.5 transition-colors ${
                  sectionMode === 'ranking_audit'
                    ? 'bg-amber-500 text-[#06070B]'
                    : 'text-amber-300 hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Historical Ranking Audit</span>
              </button>
            </div>
          )}

          {!selectedEntry && sectionMode === 'vault' && (
            <button
              type="button"
              disabled={migrating}
              onClick={() => void handleRunMigration()}
              className="px-3.5 py-2 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-[#00D4FF] font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${migrating ? 'animate-spin' : ''}`} />
              <span>{migrating ? 'Migrating Legacy Data...' : 'Run Safe Historical Migration'}</span>
            </button>
          )}

          {!selectedEntry && sectionMode === 'ranking_audit' && (
            <button
              type="button"
              disabled={rescanningRankings}
              onClick={() => void handleRescanHistoricalRankings()}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-[#06070B] font-extrabold flex items-center gap-2 shadow-lg transition-all disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rescanningRankings ? 'animate-spin' : ''}`} />
              <span>{rescanningRankings ? 'Scanning Firebase...' : 'RE-SCAN HISTORICAL MATCH DATA'}</span>
            </button>
          )}

          {selectedEntry ? (
            <div className="inline-flex items-center gap-1.5 p-1 rounded-lg border border-white/10 bg-[#0D1017] shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('matches')}
                className={`px-4 py-2 rounded-md font-bold text-xs flex items-center gap-2 transition-colors ${
                  activeTab === 'matches'
                    ? 'bg-[#00D4FF] text-[#06070B] shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Gamepad2 className="h-4 w-4" />
                <span>Squads &amp; Results ({filteredPlayers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('payments')}
                className={`px-4 py-2 rounded-md font-bold text-xs flex items-center gap-2 transition-colors ${
                  activeTab === 'payments'
                    ? 'bg-[#A855F7] text-white shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <CreditCard className="h-4 w-4" />
                <span>Payments ({filteredPayments.length})</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* MIGRATION REPORT SUMMARY (when run manually) */}
      {migrationReport && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-emerald-300 flex items-center gap-2">
              <Database className="h-4 w-4" />
              <span>Historical Migration Report</span>
            </p>
            <button
              type="button"
              onClick={() => setMigrationReport(null)}
              className="text-slate-400 hover:text-white text-[11px]"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-[11px]">
            <div className="rounded bg-[#06070B] p-2.5">
              <p className="text-slate-400 text-[10px]">Records Audited</p>
              <p className="text-white font-bold text-sm">{migrationReport.totalRecordsFound}</p>
            </div>
            <div className="rounded bg-[#06070B] p-2.5">
              <p className="text-slate-400 text-[10px]">Newly Migrated</p>
              <p className="text-emerald-400 font-bold text-sm">{migrationReport.successfullyMigrated}</p>
            </div>
            <div className="rounded bg-[#06070B] p-2.5">
              <p className="text-slate-400 text-[10px]">Duplicates Flagged</p>
              <p className="text-amber-300 font-bold text-sm">{migrationReport.duplicatesIdentified}</p>
            </div>
            <div className="rounded bg-[#06070B] p-2.5">
              <p className="text-slate-400 text-[10px]">Unresolved (No Results)</p>
              <p className="text-[#00D4FF] font-bold text-sm">{migrationReport.unresolvedCount}</p>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN-ONLY UNRESOLVED COMPLETED MATCHES (NO PUBLISHED RESULTS YET) */}
      {!selectedEntry && unresolvedMatches.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-amber-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              <span>
                Pending Result Verification — Unresolved Completed Matches ({unresolvedMatches.length})
              </span>
            </p>
            <span className="font-mono text-[10px] text-amber-200/80">ADMIN ONLY · NOT IN PUBLIC ARCHIVE</span>
          </div>
          <p className="text-[11px] text-amber-100/90">
            These matches reached Completed status without final published results. Publish results in Section 16 (Results &amp; Leaderboard) to archive them into Match History.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {unresolvedMatches.map((um) => (
              <div
                key={um.id}
                className="rounded-lg border border-amber-500/30 bg-[#06070B] p-3 font-mono text-[11px] space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-white font-bold truncate">{um.title}</span>
                  <span className="text-amber-300">{um.status}</span>
                </div>
                <p className="text-slate-400 text-[10px] truncate">
                  Match: {um.id} · Tour: {um.tournamentId}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* HISTORICAL RANKING AUDIT & RE-SCAN PANEL */}
      {!selectedEntry && sectionMode === 'ranking_audit' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-[#0D1017] to-[#0D1017] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                <span>Historical Registration Data Recovery &amp; Audit</span>
              </p>
              <h3 className="font-display text-lg font-bold text-white">
                Top 10 Most Registered Players Synchronization
              </h3>
              <p className="text-slate-400 text-xs">
                Scans all registrations, player-created tournaments, match archives, and user records in Firebase to eliminate duplicate/invalid entries and update Homepage &amp; Leaderboard rankings.
                {activeAuditData?.scannedAt && (
                  <span className="ml-1.5 text-emerald-400 font-mono">
                    Last scanned: {formatDateTime(activeAuditData.scannedAt)}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={rescanningRankings}
              onClick={() => void handleRescanHistoricalRankings()}
              className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#06070B] font-extrabold text-xs flex items-center gap-2 shrink-0 shadow transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${rescanningRankings ? 'animate-spin' : ''}`} />
              <span>{rescanningRankings ? 'Re-Scanning Data...' : 'RE-SCAN HISTORICAL MATCH DATA'}</span>
            </button>
          </div>

          {!activeAuditData ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center space-y-3">
              <Database className="h-10 w-10 text-amber-400 mx-auto" />
              <h4 className="font-display text-lg font-bold text-white">No Historical Audit Cached Yet</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Click &ldquo;RE-SCAN HISTORICAL MATCH DATA&rdquo; above to scan all historical Firebase records and persist the authoritative Top 10 Registration Leaderboard.
              </p>
            </div>
          ) : (
            <>
              {/* 7 Required Audit Metrics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 font-mono">
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Total Historical Matches Scanned</p>
                  <p className="text-lg font-bold text-white mt-1 tabular-nums">{activeAuditData.totalMatchesScanned}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Total Registration Records Found</p>
                  <p className="text-lg font-bold text-[#00D4FF] mt-1 tabular-nums">{activeAuditData.totalRegistrationsFound}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Total Unique Players Detected</p>
                  <p className="text-lg font-bold text-amber-400 mt-1 tabular-nums">{activeAuditData.totalUniquePlayers}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Duplicate Records Excluded</p>
                  <p className="text-lg font-bold text-orange-400 mt-1 tabular-nums">{activeAuditData.duplicateRecordsExcluded}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Invalid Registrations Excluded</p>
                  <p className="text-lg font-bold text-red-400 mt-1 tabular-nums">{activeAuditData.invalidRegistrationsExcluded}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Historical Records Processed</p>
                  <p className="text-lg font-bold text-emerald-400 mt-1 tabular-nums">{activeAuditData.historicalRecordsProcessed}</p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3.5">
                  <p className="text-[10px] text-slate-400 font-sans">Records Could Not Be Matched</p>
                  <p className="text-lg font-bold text-slate-300 mt-1 tabular-nums">{activeAuditData.unmatchedRecords}</p>
                </div>
              </div>

              {/* Search & Ranked Players Audit Table */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-display text-base font-bold text-white">
                      Detected Players &amp; Source Registration Audit ({filteredAuditRankings.length})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Click &ldquo;Inspect Source Records&rdquo; to verify exact matches and registrations counted per player.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filter player IGN, FF UID..."
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] pl-8 pr-3 py-1.5 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-[#090B10] text-[11px] text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Rank</th>
                        <th className="py-2.5 px-4 font-medium">Player</th>
                        <th className="py-2.5 px-4 font-medium">FF UID</th>
                        <th className="py-2.5 px-4 font-medium text-right">Registered Matches</th>
                        <th className="py-2.5 px-4 font-medium text-right">Confirmed Regs</th>
                        <th className="py-2.5 px-4 font-medium text-right">Verified Wins</th>
                        <th className="py-2.5 px-4 font-medium text-right">Source Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {filteredAuditRankings.slice(0, 50).map((p) => (
                        <tr key={p.userId || p.ffUid} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 px-4 font-mono font-bold text-amber-400">#{p.rank}</td>
                          <td className="py-2.5 px-4 font-semibold text-white">{p.playerName}</td>
                          <td className="py-2.5 px-4 font-mono text-slate-300">{p.ffUid}</td>
                          <td className="py-2.5 px-4 font-mono text-right font-bold text-[#00D4FF]">
                            {p.totalRegisteredMatches}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-amber-300">
                            {p.totalConfirmedRegistrations}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-emerald-400">
                            {p.totalVerifiedWins}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setInspectingAuditPlayer(p)}
                              className="px-2.5 py-1 rounded bg-[#171C28] hover:bg-[#00D4FF]/20 text-[#00D4FF] border border-[#00D4FF]/30 text-[11px] font-semibold"
                            >
                              Inspect Source Records
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. MATCH SELECTION SCREEN */}
      {!selectedEntry && sectionMode === 'vault' ? (
        <div className="space-y-5">
          {/* Vault Filter Bar: Tournament, Match, Player/UID, Date */}
          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-[#00D4FF]/10 border border-[#00D4FF]/30 flex items-center justify-center text-[#00D4FF] shrink-0">
                  <Filter className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-semibold text-white">Filter &amp; Inspect Archived Matches</p>
                  <p className="text-slate-400 text-[11px]">
                    Showing <strong className="text-white">{filteredVaultEntries.length}</strong> of{' '}
                    <strong className="text-white">{historyEntries.length}</strong> archived record(s) with players, UIDs, entry fees, screenshots &amp; admin publish logs.
                  </p>
                </div>
              </div>
              {(vaultTournamentFilter !== 'ALL' ||
                vaultMatchFilter !== 'ALL' ||
                vaultDateFilter !== '' ||
                vaultSearchQuery !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultTournamentFilter('ALL');
                    setVaultMatchFilter('ALL');
                    setVaultDateFilter('');
                    setVaultSearchQuery('');
                  }}
                  className="px-3 py-1.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] font-semibold hover:bg-[#00D4FF]/20"
                >
                  Reset Filters
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                  <Trophy className="h-3 w-3 text-[#A855F7]" />
                  <span>Filter by Tournament</span>
                </label>
                <select
                  value={vaultTournamentFilter}
                  onChange={(e) => {
                    setVaultTournamentFilter(e.target.value);
                    setVaultMatchFilter('ALL');
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none"
                >
                  <option value="ALL">All Tournaments ({uniqueVaultTournaments.length})</option>
                  {uniqueVaultTournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                  <Gamepad2 className="h-3 w-3 text-[#00D4FF]" />
                  <span>Filter by Match</span>
                </label>
                <select
                  value={vaultMatchFilter}
                  onChange={(e) => setVaultMatchFilter(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none"
                >
                  <option value="ALL">All Matches ({availableVaultMatches.length})</option>
                  {availableVaultMatches.map((h) => (
                    <option key={h.id} value={h.matchId}>
                      {h.matchName} ({h.matchCode || h.matchId})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-emerald-400" />
                  <span>Filter by Publish Date</span>
                </label>
                <input
                  type="date"
                  value={vaultDateFilter}
                  onChange={(e) => setVaultDateFilter(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                  <Search className="h-3 w-3 text-slate-400" />
                  <span>Player Name, FF UID or Team</span>
                </label>
                <input
                  type="text"
                  value={vaultSearchQuery}
                  onChange={(e) => setVaultSearchQuery(e.target.value)}
                  placeholder="Player, UID, team, winner..."
                  className="w-full rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {historyEntries.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 text-center space-y-3">
              <Clock className="h-10 w-10 text-[#00D4FF] mx-auto" />
              <h3 className="font-display text-lg font-bold text-white">
                No Published Matches in Match History Yet
              </h3>
              <p className="text-slate-300 text-xs max-w-lg mx-auto leading-relaxed">
                Matches move into Match History automatically only after Admin publishes final results. Use &ldquo;Run Safe Historical Migration&rdquo; above if legacy completed records need to be migrated.
              </p>
            </div>
          ) : filteredVaultEntries.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 text-center space-y-3">
              <Info className="h-8 w-8 text-[#00D4FF] mx-auto" />
              <h3 className="font-display text-lg font-bold text-white">
                No Archived Matches Match Your Filters
              </h3>
              <button
                type="button"
                onClick={() => {
                  setVaultTournamentFilter('ALL');
                  setVaultMatchFilter('ALL');
                  setVaultDateFilter('');
                  setVaultSearchQuery('');
                }}
                className="px-4 py-2 rounded-lg bg-[#00D4FF] text-[#06070B] font-bold"
              >
                Show All Archived Matches
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredVaultEntries.map((h) => {
                const paysCount = (data.payments || []).filter(
                  (p) => p.tournamentId === h.tournamentId && !deletedPayIds.has(p.id)
                ).length;
                const resolvedWinner =
                  h.winnerName ||
                  (h.winningSide === 'A'
                    ? h.sideATeamName
                    : h.winningSide === 'B'
                    ? h.sideBTeamName
                    : h.championTeam) ||
                  h.declaredWinners?.firstTeam ||
                  '';
                const resolvedLoser =
                  h.loserName ||
                  (h.winningSide === 'A'
                    ? h.sideBTeamName
                    : h.winningSide === 'B'
                    ? h.sideATeamName
                    : h.declaredWinners?.secondTeam) ||
                  '';
                const prizeSum =
                  typeof h.totalPrizeDistributed === 'number'
                    ? h.totalPrizeDistributed
                    : h.players.reduce((s, p) => s + Number(p.totalAmountEarned || 0), 0);

                return (
                  <div
                    key={h.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 space-y-4 hover:border-[#00D4FF]/40 transition-all group"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {h.matchCategory === 'HEAD_TO_HEAD' ? `H2H ${String(h.matchFormat || '1v1').toUpperCase()} WINNER` : 'RESULT PUBLISHED'}
                        </span>
                        <span className="text-slate-400 font-mono text-[11px] truncate">
                          {h.gameMode} · {h.map}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-white group-hover:text-[#00D4FF] transition-colors truncate">
                        {h.matchName}
                      </h3>
                      <p className="text-[11px] text-slate-400 truncate">
                        {h.tournamentName} · {h.matchCode || h.matchId}
                      </p>
                      {resolvedWinner && (
                        <p className="text-xs text-emerald-300 font-medium flex items-center gap-1.5 truncate">
                          <Trophy className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          <span>
                            Winner: <strong>{resolvedWinner}</strong>
                            {resolvedLoser ? (
                              <span className="text-slate-400 font-normal"> · Runner-up: {resolvedLoser}</span>
                            ) : null}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.08] font-mono text-[11px]">
                      <div className="rounded bg-[#171C28]/60 p-2">
                        <p className="text-slate-400 text-[10px]">Participants / Entry</p>
                        <p className="text-white font-bold truncate">
                          {h.totalParticipants || h.players.length} Teams ·{' '}
                          {h.entryType === 'Free' || Number(h.entryFee || 0) === 0
                            ? 'Free'
                            : formatINR(h.totalEntryFeeCollected || h.entryFee || 0)}
                        </p>
                      </div>
                      <div className="rounded bg-[#171C28]/60 p-2">
                        <p className="text-slate-400 text-[10px]">Prize Distributed</p>
                        <p className="text-emerald-400 font-bold truncate">
                          {formatINR(prizeSum)}
                        </p>
                      </div>
                      <div className="rounded bg-[#171C28]/60 p-2">
                        <p className="text-slate-400 text-[10px]">Published By</p>
                        <p className="text-[#00D4FF] font-semibold truncate">
                          {h.publishedBy || h.declaredWinners?.declaredBy || 'Admin'}
                        </p>
                      </div>
                      <div className="rounded bg-[#171C28]/60 p-2">
                        <p className="text-slate-400 text-[10px]">Published At</p>
                        <p className="text-slate-200 font-bold truncate">
                          {formatDateTime(h.publishedAt || h.completedAt)}
                        </p>
                      </div>
                    </div>

                    {(() => {
                      const entryKey = h.id || h.matchId;
                      const isPublicVisible =
                        entryKey in localVisibilityOverrides
                          ? localVisibilityOverrides[entryKey]
                          : h.showInPublicHistory !== false;
                      const isPublished =
                        entryKey in localPublishedOverrides
                          ? localPublishedOverrides[entryKey]
                          : h.isPubliclyPublished !== false && h.resultsPublished !== false;

                      return (
                        <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span
                              className={`px-2 py-0.5 rounded font-bold border ${
                                isPublicVisible
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : 'bg-slate-700/40 text-slate-400 border-white/10'
                              }`}
                            >
                              {isPublicVisible ? 'PUBLIC IN HISTORY' : 'HIDDEN FROM PUBLIC'}
                            </span>
                            <span className="text-slate-400">
                              {isPublished ? 'Published' : 'Archived Draft'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTogglePublicVisibility(h, !isPublicVisible)}
                              className={`py-1.5 px-2.5 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1.5 border transition-colors ${
                                isPublicVisible
                                  ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                              }`}
                            >
                              {isPublicVisible ? (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  <span>Hide from Public</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Show in Public History</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setPreviewEntry(h)}
                              className="py-1.5 px-2.5 rounded-lg font-bold text-[11px] bg-[#171C28] hover:bg-white/10 text-slate-200 border border-white/15 flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#00D4FF]" />
                              <span>Preview Public</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            {(!isPublicVisible || !isPublished) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePublishArchivedMatch(h)}
                                className="flex-1 py-2 px-3 rounded-lg font-bold text-[11px] bg-emerald-500 hover:bg-emerald-400 text-[#06070B] flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <Send className="h-3.5 w-3.5" />
                                <span>Publish Archived Match</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHistoryId(h.id);
                                setSearchQuery('');
                              }}
                              className="flex-1 py-2 px-3 rounded-lg font-bold text-xs bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] flex items-center justify-center gap-1.5 shadow-md transition-all"
                            >
                              <span>Open Full ({paysCount})</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : selectedEntry ? (
        /* 3. SELECTED ARCHIVED MATCH FULL RECORD VIEW */
        <div className="space-y-5">
          <div className="rounded-xl border border-[#00D4FF]/30 bg-[#090B10] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedHistoryId(null);
                  setSearchQuery('');
                }}
                className="p-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white border border-white/10 flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="font-semibold text-xs hidden sm:inline">Back to Vault</span>
              </button>

              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    ARCHIVED RECORD
                  </span>
                  <h3 className="font-display text-lg font-bold text-white">
                    {selectedEntry.tournamentName} — {selectedEntry.matchName}
                  </h3>
                </div>
                <p className="text-slate-400 text-[11px] font-mono mt-0.5">
                  Match ID: {selectedEntry.matchId} · Tournament ID: {selectedEntry.tournamentId} · Published:{' '}
                  {formatDateTime(selectedEntry.publishedAt || selectedEntry.completedAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const entryKey = selectedEntry.id || selectedEntry.matchId;
                const isPublicVisible =
                  entryKey in localVisibilityOverrides
                    ? localVisibilityOverrides[entryKey]
                    : selectedEntry.showInPublicHistory !== false;
                return (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTogglePublicVisibility(selectedEntry, !isPublicVisible)}
                      className={`px-3 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 border transition-colors ${
                        isPublicVisible
                          ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                      }`}
                    >
                      {isPublicVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{isPublicVisible ? 'Hide from Public History' : 'Show in Public History'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewEntry(selectedEntry)}
                      className="px-3 py-2 rounded-lg font-bold text-xs bg-[#171C28] hover:bg-white/10 text-slate-200 border border-white/15 flex items-center gap-1.5"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#00D4FF]" />
                      <span>Preview Public Record</span>
                    </button>
                  </>
                );
              })()}
              <select
                value={selectedHistoryId || ''}
                onChange={(e) => {
                  setSelectedHistoryId(e.target.value);
                  setSearchQuery('');
                }}
                className="rounded-lg border border-white/15 bg-[#0D1017] px-3.5 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none min-h-[36px]"
              >
                {historyEntries.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.tournamentName} — {h.matchName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Preserved Audit Summary Bar: Winner, Loser, Entry Fee, Total Prize, Published By */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 font-mono text-xs">
            <div className="rounded-xl border border-emerald-500/25 bg-[#06070B] p-3">
              <p className="text-slate-400 text-[10px] font-sans">Winner / Champion</p>
              <p className="text-emerald-400 font-bold mt-0.5 truncate">
                {selectedEntry.winnerName ||
                  selectedEntry.championTeam ||
                  selectedEntry.declaredWinners?.firstTeam ||
                  (selectedEntry.winningSide === 'A'
                    ? selectedEntry.sideATeamName
                    : selectedEntry.winningSide === 'B'
                    ? selectedEntry.sideBTeamName
                    : '—')}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3">
              <p className="text-slate-400 text-[10px] font-sans">Runner-Up / Loser</p>
              <p className="text-slate-200 font-bold mt-0.5 truncate">
                {selectedEntry.loserName ||
                  selectedEntry.declaredWinners?.secondTeam ||
                  (selectedEntry.winningSide === 'A'
                    ? selectedEntry.sideBTeamName
                    : selectedEntry.winningSide === 'B'
                    ? selectedEntry.sideATeamName
                    : '—')}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3">
              <p className="text-slate-400 text-[10px] font-sans">Entry Fee Summary</p>
              <p className="text-[#00D4FF] font-bold mt-0.5 truncate">
                {selectedEntry.entryType === 'Free' || Number(selectedEntry.entryFee || 0) === 0
                  ? 'Free Entry'
                  : `${formatINR(selectedEntry.entryFee || 0)}/slot · Total ${formatINR(
                      selectedEntry.totalEntryFeeCollected || 0
                    )}`}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3">
              <p className="text-slate-400 text-[10px] font-sans">Total Prize Distributed</p>
              <p className="text-amber-300 font-bold mt-0.5">
                {formatINR(
                  typeof selectedEntry.totalPrizeDistributed === 'number'
                    ? selectedEntry.totalPrizeDistributed
                    : selectedEntry.players.reduce((s, p) => s + Number(p.totalAmountEarned || 0), 0)
                )}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3 col-span-2 sm:col-span-1">
              <p className="text-slate-400 text-[10px] font-sans flex items-center gap-1">
                <UserCheck className="h-3 w-3 text-[#00D4FF]" />
                <span>Admin Published By</span>
              </p>
              <p className="text-white font-bold mt-0.5 truncate">
                {selectedEntry.publishedBy || selectedEntry.declaredWinners?.declaredBy || 'Admin'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'matches'
                    ? 'Search squad, player IGN, UID, UTR...'
                    : 'Search UTR reference, player IGN, squad...'
                }
                className="w-full rounded border border-white/15 bg-[#0D1017] pl-9 pr-3 py-2 text-white focus:border-[#00D4FF] focus:outline-none"
              />
            </div>

            {activeTab === 'payments' && (
              <select
                value={selectedPaymentStatus}
                onChange={(e) => setSelectedPaymentStatus(e.target.value)}
                className="rounded border border-white/15 bg-[#0D1017] px-3.5 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none min-h-[36px]"
              >
                <option value="all">All Payment Statuses</option>
                <option value="Verified">Verified Only</option>
                <option value="Pending">Pending Only</option>
                <option value="Rejected">Rejected Only</option>
                <option value="Refunded">Refunded Only</option>
              </select>
            )}
          </div>

          {activeTab === 'matches' && (
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                <span className="font-semibold text-white flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#00D4FF]" />
                  <span>
                    Archived Squads, Slots, Rosters &amp; Published Leaderboard ({filteredPlayers.length})
                  </span>
                </span>
                {selectedEntry.championTeam && (
                  <span className="font-mono text-amber-300 text-[11px] font-bold">
                    Champion: {selectedEntry.championTeam}
                  </span>
                )}
              </div>

              {filteredPlayers.length === 0 ? (
                <div className="p-10 text-center text-slate-500">No participant records match your filter.</div>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {filteredPlayers.map((pl: MatchHistoryPlayerRecord, idx: number) => {
                    const rowKey = `${pl.registrationId || pl.userId}_${idx}`;
                    const isExpanded = expandedRowKey === rowKey;
                    const regFromArchive = (selectedEntry.registrations || []).find(
                      (r) => r.id === pl.registrationId || r.userId === pl.userId
                    );
                    const roster = pl.roster || regFromArchive?.roster || [];
                    const verifLog = pl.verificationHistory || regFromArchive?.verificationHistory || [];

                    return (
                      <div key={rowKey} className="transition-colors hover:bg-white/[0.01]">
                        <div
                          onClick={() => setExpandedRowKey(isExpanded ? null : rowKey)}
                          className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3.5">
                            <div className="h-9 w-9 rounded-lg border border-[#00D4FF]/30 bg-[#00D4FF]/10 flex items-center justify-center text-[#00D4FF] font-mono font-bold text-xs shrink-0">
                              #{pl.placement < 99 ? pl.placement : idx + 1}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="font-display text-sm font-bold text-white">{pl.teamName}</p>
                                {pl.slotNumber && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#171C28] text-[#00D4FF] border border-white/10">
                                    Slot #{pl.slotNumber}
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                  {pl.resultStatus}
                                </span>
                              </div>
                              <p className="text-slate-400 text-[11px]">
                                Captain: <span className="text-slate-200">{pl.playerName}</span> · UID{' '}
                                <span className="font-mono">{pl.playerUid}</span>
                                {pl.transactionRef && (
                                  <span>
                                    {' · UTR '}
                                    <span className="font-mono text-[#00D4FF]">{pl.transactionRef}</span>
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-5 font-mono text-xs">
                            <div className="text-right">
                              <p className="text-slate-400 text-[10px]">Kills</p>
                              <p className="text-amber-300 font-bold">{pl.kills}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-slate-400 text-[10px]">Earned</p>
                              <p className="text-emerald-400 font-bold">{formatINR(pl.totalAmountEarned)}</p>
                            </div>
                            <button
                              type="button"
                              className="p-1.5 rounded bg-[#171C28] text-slate-300 hover:text-white border border-white/10"
                            >
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-4 py-4 bg-[#090B10] border-t border-white/[0.08] space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {/* Squad Roster & Verification */}
                              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-2.5">
                                <p className="font-semibold text-white border-b border-white/[0.08] pb-2">
                                  Preserved Squad Roster ({roster.length})
                                </p>
                                {roster.length === 0 ? (
                                  <p className="text-slate-500">Single-entry record: {pl.playerName} ({pl.playerUid})</p>
                                ) : (
                                  roster.map((rm, rIdx) => (
                                    <div
                                      key={rIdx}
                                      className="p-2.5 rounded bg-[#171C28]/60 border border-white/10 flex items-center justify-between gap-2"
                                    >
                                      <div>
                                        <p className="font-semibold text-white">
                                          #{rIdx + 1} {rm.ign || rm.playerName}
                                        </p>
                                        <p className="font-mono text-[11px] text-[#00D4FF]">FF UID: {rm.ffUid}</p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#06070B] text-emerald-300 border border-white/10">
                                          {rm.verificationStatus || 'VERIFIED'}
                                        </span>
                                        {pl.registrationId && (
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              void handleQuickVerifyPlayer(pl.registrationId!, rIdx, 'VERIFIED')
                                            }
                                            className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]"
                                          >
                                            Verify
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>

                              {/* Payouts, Payment Reference & Verification History */}
                              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-2.5 font-mono text-[11px]">
                                <p className="font-sans font-semibold text-white border-b border-white/[0.08] pb-2">
                                  Payout, Payment &amp; Audit Metadata
                                </p>
                                <div className="flex justify-between text-slate-300">
                                  <span>Kill Reward ({pl.kills} × {formatINR(pl.rewardPerKill)}):</span>
                                  <span className="text-amber-300">{formatINR(pl.killRewardAmount)}</span>
                                </div>
                                <div className="flex justify-between text-slate-300">
                                  <span>Winning Prize:</span>
                                  <span className="text-emerald-400">{formatINR(pl.winningRewardAmount)}</span>
                                </div>
                                <div className="flex justify-between text-slate-300">
                                  <span>Payment ID / UTR:</span>
                                  <span className="text-[#00D4FF]">
                                    {pl.paymentId || '—'} / {pl.transactionRef || 'Free'}
                                  </span>
                                </div>
                                {pl.walletTransactionId && (
                                  <div className="flex justify-between text-slate-400">
                                    <span>Wallet Tx ID:</span>
                                    <span>{pl.walletTransactionId}</span>
                                  </div>
                                )}
                                {verifLog.length > 0 && (
                                  <div className="pt-2 border-t border-white/[0.06] space-y-1">
                                    <p className="text-slate-400 text-[10px]">Verification Audit ({verifLog.length})</p>
                                    {verifLog.slice(-3).map((v, vIdx) => (
                                      <p key={vIdx} className="text-[10px] text-slate-300 truncate">
                                        {v.status} · {(v as { actorEmail?: string; actor?: string }).actorEmail || v.actor} · {formatDateTime(v.timestamp)}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            {pl.registrationId && (
                              <div className="pt-2 flex items-center justify-between border-t border-white/[0.08]">
                                <span className="font-mono text-[10px] text-slate-500">
                                  Reg ID: {pl.registrationId}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'registration',
                                      id: pl.registrationId!,
                                      title: pl.teamName,
                                      subtitle: `Archived Match: ${selectedEntry.matchName}`,
                                      reg: regFromArchive,
                                    })
                                  }
                                  className="px-3 py-1 rounded bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30 text-[11px] font-bold flex items-center gap-1.5"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Remove Registration Record</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Preserved Result Screenshots & Scoreboard Proofs */}
          {(() => {
            const imgs: Array<{ url: string; label: string }> = [];
            const seen = new Set<string>();
            (selectedEntry.resultScreenshots || []).forEach((s, i) => {
              if (s.screenshotData && !seen.has(s.screenshotData)) {
                seen.add(s.screenshotData);
                imgs.push({
                  url: s.screenshotData,
                  label: `${s.teamName || s.ign || 'Proof'} ${
                    s.status ? `(${s.status})` : `#${i + 1}`
                  }`,
                });
              }
            });
            (selectedEntry.results || []).forEach((r, i) => {
              if (r.screenshotData && !seen.has(r.screenshotData)) {
                seen.add(r.screenshotData);
                imgs.push({
                  url: r.screenshotData,
                  label: `${r.teamName} · ${r.ign} (#${i + 1})`,
                });
              }
            });
            if (imgs.length === 0) return null;
            return (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
                <p className="font-semibold text-white flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-[#00D4FF]" />
                  <span>Preserved Result Screenshots ({imgs.length})</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {imgs.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setZoomedScreenshot(img)}
                      className="rounded-lg border border-white/10 bg-[#0D1017] p-2 text-left hover:border-[#00D4FF] transition-colors space-y-1.5"
                    >
                      <img
                        src={img.url}
                        alt={img.label}
                        className="w-full h-28 object-cover rounded border border-white/10"
                      />
                      <p className="text-[11px] font-mono text-slate-300 truncate">{img.label}</p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {activeTab === 'payments' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
                <div className="flex items-center gap-6">
                  <div>
                    <p className="text-slate-400 text-[10px]">Match Payments</p>
                    <p className="text-sm font-bold text-white">{filteredPayments.length} Records</p>
                  </div>
                  <div>
                    <p className="text-slate-400 text-[10px]">Verified Amount</p>
                    <p className="text-sm font-bold text-emerald-400">{formatINR(totalVerifiedPaymentsAmount)}</p>
                  </div>
                </div>
                <p className="text-slate-400 text-[11px] font-sans">
                  Historical UTR &amp; payment ledger records preserved strictly for auditability.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
                {filteredPayments.length === 0 ? (
                  <div className="p-10 text-center text-slate-500">
                    No separate payment records found for this archived match.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {filteredPayments.map((pay: Payment) => (
                      <div
                        key={pay.id}
                        className="px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-sm text-white">{formatINR(pay.amount)}</span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#171C28] text-emerald-400 border border-white/10">
                              {pay.status}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#171C28] text-slate-400 font-mono">
                              {pay.gatewayMethod || 'UPI'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-slate-400 font-mono text-[11px]">
                            <span>Squad: <strong className="text-white font-sans">{pay.squadName || pay.userIgn}</strong></span>
                            <span>·</span>
                            <span className="flex items-center gap-1.5">
                              UTR: <strong className="text-[#00D4FF]">{pay.transactionRef || 'N/A'}</strong>
                              {pay.transactionRef && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyUtr(pay.transactionRef)}
                                  className="text-slate-400 hover:text-white"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                            <span>·</span>
                            <span>{formatDateTime(pay.createdAt)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setDeleteTarget({
                              type: 'payment',
                              id: pay.id,
                              title: `Payment UTR: ${pay.transactionRef || pay.id}`,
                              subtitle: `${formatINR(pay.amount)} · ${pay.squadName || pay.userIgn} (${pay.status})`,
                              pay,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30 text-[11px] font-bold flex items-center gap-1.5 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Payment</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* PUBLIC RECORD PREVIEW MODAL */}
      {previewEntry && (
        <div
          className="fixed inset-0 z-[125] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-[#00D4FF]/40 bg-[#0D1017] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/30">
                  PLAYER PUBLIC MATCH HISTORY PREVIEW
                </span>
                <h3 className="mt-1.5 font-display text-xl font-bold text-white">
                  {previewEntry.tournamentName} — {previewEntry.matchName}
                </h3>
                <p className="text-xs font-mono text-slate-400">
                  Match Date: {formatDateTime(previewEntry.completedAt || previewEntry.publishedAt || previewEntry.createdAt)} · Mode: {previewEntry.gameMode} ({previewEntry.matchFormat || 'Squad'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
              <div className="rounded-xl border border-emerald-500/30 bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Winner</p>
                <p className="text-emerald-400 font-bold mt-0.5 truncate">
                  {previewEntry.winnerName || previewEntry.championTeam || previewEntry.declaredWinners?.firstTeam || 'TBD'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Runner-Up</p>
                <p className="text-slate-200 font-bold mt-0.5 truncate">
                  {previewEntry.loserName || previewEntry.declaredWinners?.secondTeam || '—'}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Prize Distributed</p>
                <p className="text-amber-300 font-bold mt-0.5">
                  {formatINR(
                    typeof previewEntry.totalPrizeDistributed === 'number'
                      ? previewEntry.totalPrizeDistributed
                      : (previewEntry.players || []).reduce((s, p) => s + Number(p.totalAmountEarned || 0), 0)
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-white text-xs">
                Participating Players &amp; Published Results ({(previewEntry.players || []).length})
              </p>
              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#06070B]">
                {(previewEntry.players || []).map((pl, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-white">
                        #{pl.placement < 99 ? pl.placement : idx + 1} {pl.teamName || pl.playerName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {pl.playerName} · Kills: {pl.kills}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-emerald-400">
                      {formatINR(pl.totalAmountEarned)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handlePublishArchivedMatch(previewEntry);
                  setPreviewEntry(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#06070B] font-bold text-xs flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Publish &amp; Show in Public History</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                className="px-4 py-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAYER HISTORICAL SOURCE RECORDS INSPECTOR MODAL */}
      {inspectingAuditPlayer && activeAuditData && (
        <div
          className="fixed inset-0 z-[126] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectingAuditPlayer(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-amber-500/40 bg-[#0D1017] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-mono text-amber-400 uppercase font-bold">
                  Rank #{inspectingAuditPlayer.rank} · Source Records Audit
                </p>
                <h3 className="font-display text-xl font-bold text-white mt-0.5">
                  {inspectingAuditPlayer.playerName}{' '}
                  <span className="text-xs font-mono font-normal text-slate-400">
                    (UID: {inspectingAuditPlayer.ffUid})
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingAuditPlayer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {(() => {
              const sourceInfo = activeAuditData.playerSourceRecords?.[inspectingAuditPlayer.userId];
              const records = sourceInfo?.records || [];
              return records.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 rounded-xl border border-white/[0.08] bg-[#06070B]">
                  No individual source match records attached to this profile ID.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {records.map((rec, idx) => (
                    <div
                      key={`${rec.matchId}_${idx}`}
                      className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">{rec.tournamentName}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {rec.matchName} · {formatDateTime(rec.date)}
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rec.isWin
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                              : 'bg-[#171C28] text-slate-300 border border-white/10'
                          }`}
                        >
                          {rec.isWin ? 'WIN' : rec.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* IN-APP DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!busy) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#0E111A] p-6 space-y-4 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0 mt-0.5">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="font-display text-lg font-bold text-white">Permanently Delete Record?</h3>
                <p className="text-xs font-semibold text-red-300 font-mono break-all">{deleteTarget.title}</p>
                <p className="text-[11px] text-slate-400">{deleteTarget.subtitle}</p>
              </div>
            </div>
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white border border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{busy ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCREENSHOT LIGHTBOX MODAL */}
      {zoomedScreenshot && (
        <div
          className="fixed inset-0 z-[130] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomedScreenshot(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl border border-[#00D4FF]/40 bg-[#0D1017] p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-xs text-white font-semibold truncate">
                {zoomedScreenshot.label}
              </p>
              <button
                type="button"
                onClick={() => setZoomedScreenshot(null)}
                className="p-1.5 rounded border border-white/15 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomedScreenshot.url}
              alt={zoomedScreenshot.label}
              className="w-full max-h-[78vh] object-contain rounded-lg bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
