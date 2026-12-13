import React, { useMemo, useState } from 'react';
import { Search, Trash2, RotateCcw, ShieldAlert, AlertTriangle, FileText, CheckCircle2, Trophy, Gamepad2, Users } from 'lucide-react';
import type { AdminOverviewData } from './adminTypes';
import type { TrashRecord, TrashRecordType } from '../../types';
import { adminApiFetch } from '../../lib/api';
import { SafeDeleteConfirmModal } from './SafeDeleteConfirmModal';

interface SectionTrashRecordsProps {
  overview: AdminOverviewData;
  onRefresh: () => void;
}

export const SectionTrashRecords: React.FC<SectionTrashRecordsProps> = ({ overview, onRefresh }) => {
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [expandedTrashId, setExpandedTrashId] = useState<string | null>(null);

  // Permanent deletion modal state
  const [targetPermanentTrash, setTargetPermanentTrash] = useState<TrashRecord | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trashList = overview.trashRecords || [];

  const filteredTrashRecords = useMemo(() => {
    return trashList.filter((item) => {
      if (selectedType !== 'ALL' && item.recordType !== selectedType) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (item.recordName || '').toLowerCase().includes(q);
        const matchTour = (item.tournamentName || '').toLowerCase().includes(q);
        const matchPlayer = (item.playerOrTeamName || '').toLowerCase().includes(q);
        const matchId = (item.originalId || item.id || '').toLowerCase().includes(q);
        if (!matchName && !matchTour && !matchPlayer && !matchId) {
          return false;
        }
      }
      return true;
    });
  }, [trashList, selectedType, searchQuery]);

  const handleRestore = async (trashId: string) => {
    setRestoringId(trashId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await adminApiFetch(`/api/admin/trash/${trashId}/restore`, {
        method: 'POST',
      });
      setSuccessMsg('Record restored successfully to its original operational collection.');
      setRestoringId(null);
      onRefresh();
    } catch (err) {
      setRestoringId(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePermanentDelete = async (reason: string, confirmPhrase?: string) => {
    if (!targetPermanentTrash) return;
    await adminApiFetch(`/api/admin/trash/${targetPermanentTrash.id}/permanent`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmPermanent: true, confirmPhrase, reason }),
    });
    setSuccessMsg(`Permanently erased "${targetPermanentTrash.recordName}" and logged tombstone.`);
    setTargetPermanentTrash(null);
    onRefresh();
  };

  const typeBadges: Record<TrashRecordType, string> = {
    tournament: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
    match: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    registration: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    match_result: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    team: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
    sponsor_match: 'bg-pink-500/10 text-pink-400 border-pink-500/30',
    announcement: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
    notification: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
    bracket_match: 'bg-violet-500/10 text-violet-400 border-violet-500/30',
    support_ticket: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
    dispute: 'bg-red-500/10 text-red-400 border-red-500/30',
    match_history: 'bg-teal-500/10 text-teal-400 border-teal-500/30',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-white tracking-tight">Trash & Deleted Records</h2>
          <p className="text-xs text-slate-400">
            Soft-deleted platform records are securely quarantined here. Admins can restore records or request permanent erasure.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
          >
            <option value="ALL">All Record Types ({trashList.length})</option>
            <option value="tournament">Tournaments</option>
            <option value="match">Matches</option>
            <option value="registration">Registrations</option>
            <option value="match_result">Match Results</option>
            <option value="team">Teams</option>
            <option value="sponsor_match">Sponsor Matches</option>
            <option value="announcement">Announcements</option>
            <option value="support_ticket">Support Tickets</option>
            <option value="dispute">Disputes</option>
            <option value="bracket_match">Bracket Matches</option>
          </select>
        </div>
      </div>

      {successMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-sm text-emerald-300 flex items-center space-x-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300 flex items-center space-x-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative w-full sm:w-80">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search trash by name, tournament, ID..."
          className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
        />
      </div>

      {/* Trash Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">Record Name & Type</th>
                <th className="py-3.5 px-4">Tournament / Match</th>
                <th className="py-3.5 px-4">Deleted By</th>
                <th className="py-3.5 px-4">Reason</th>
                <th className="py-3.5 px-4">Deleted At</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {filteredTrashRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    Trash is empty. No deleted records found.
                  </td>
                </tr>
              ) : (
                filteredTrashRecords.map((item) => {
                  const isExpanded = expandedTrashId === item.id;
                  return (
                    <React.Fragment key={item.id}>
                      <tr className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-white">{item.recordName}</div>
                          <div className="flex items-center space-x-2 mt-1">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${typeBadges[item.recordType] || 'bg-slate-800 text-slate-300'}`}>
                              {item.recordType.toUpperCase()}
                            </span>
                            <span className="font-mono text-xs text-slate-400">{item.originalId}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-slate-200 font-medium">{item.tournamentName || '—'}</div>
                          {item.matchTitle && <div className="text-xs text-slate-400">{item.matchTitle}</div>}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300 font-medium">
                          {item.deletedBy}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 max-w-xs truncate">
                          {item.reason || 'Moved to Trash'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 font-mono">
                          {new Date(item.deletedAt).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => handleRestore(item.id)}
                              disabled={restoringId === item.id}
                              className="rounded-lg bg-emerald-600/20 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-600/30 transition-colors flex items-center space-x-1"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{restoringId === item.id ? 'Restoring...' : 'Restore'}</span>
                            </button>
                            <button
                              onClick={() => setTargetPermanentTrash(item)}
                              title="Permanently Delete"
                              className="rounded-lg bg-red-600/20 border border-red-500/30 p-1.5 text-red-300 hover:bg-red-600/30 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => setExpandedTrashId(isExpanded ? null : item.id)}
                              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700 transition-colors"
                            >
                              {isExpanded ? 'Hide JSON' : 'Inspect'}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-950/80">
                          <td colSpan={6} className="p-4">
                            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                                Quarantined Snapshot Payload
                              </h4>
                              <pre className="max-h-60 overflow-y-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-300">
                                {JSON.stringify(item.snapshot, null, 2)}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <SafeDeleteConfirmModal
        isOpen={Boolean(targetPermanentTrash)}
        onClose={() => setTargetPermanentTrash(null)}
        onConfirm={handlePermanentDelete}
        recordName={targetPermanentTrash?.recordName || ''}
        recordId={targetPermanentTrash?.originalId || ''}
        tournamentName={targetPermanentTrash?.tournamentName}
        playerOrTeamName={targetPermanentTrash?.playerOrTeamName}
        recordTypeLabel={`Trash ${targetPermanentTrash?.recordType || 'record'}`}
      />
    </div>
  );
};
