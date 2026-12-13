import React, { useMemo, useState } from 'react';
import { Search, Trophy, Users, CheckCircle2, Clock, XCircle, AlertCircle, FileText, Trash2, ArrowRight } from 'lucide-react';
import type { AdminOverviewData } from './adminTypes';
import type { Registration } from '../../types';
import { adminApiFetch } from '../../lib/api';
import { SafeDeleteConfirmModal } from './SafeDeleteConfirmModal';

interface SectionRegistrationRecordsProps {
  overview: AdminOverviewData;
  onRefresh: () => void;
}

export const SectionRegistrationRecords: React.FC<SectionRegistrationRecordsProps> = ({ overview, onRefresh }) => {
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'History'>('Pending');
  const [expandedRegId, setExpandedRegId] = useState<string | null>(null);

  // Trash deletion modal state
  const [targetTrashReg, setTargetTrashReg] = useState<Registration | null>(null);

  const tournaments = overview.allTournaments || overview.tournaments || [];
  const allRegs = overview.allRegistrations || overview.registrations || [];

  const filteredRegistrations = useMemo(() => {
    return allRegs.filter((reg) => {
      if (selectedTournamentId !== 'ALL' && reg.tournamentId !== selectedTournamentId) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTeam = (reg.teamName || '').toLowerCase().includes(q);
        const matchCaptain = (reg.captainName || '').toLowerCase().includes(q);
        const matchCode = (reg.registrationCode || reg.id || '').toLowerCase().includes(q);
        const matchUtr = (reg.paymentReference || '').toLowerCase().includes(q);
        const matchUid = reg.roster?.some((m) => (m.ffUid || '').includes(q) || (m.ign || '').toLowerCase().includes(q));
        if (!matchTeam && !matchCaptain && !matchCode && !matchUtr && !matchUid) {
          return false;
        }
      }
      return true;
    });
  }, [allRegs, selectedTournamentId, searchQuery]);

  const stats = useMemo(() => {
    let totalTeams = filteredRegistrations.length;
    let totalPlayers = filteredRegistrations.reduce((acc, r) => acc + (r.roster?.length || 1), 0);
    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let cancelledCount = 0;
    let waitlistedCount = 0;

    for (const r of filteredRegistrations) {
      if (r.status === 'Confirmed') approvedCount++;
      else if (r.status === 'Pending Verification' || r.status === 'Pending Payment') pendingCount++;
      else if (r.status === 'Rejected') rejectedCount++;
      else if (r.status === 'Cancelled') cancelledCount++;
      else if (r.status === 'Waitlisted') waitlistedCount++;
    }

    return { totalTeams, totalPlayers, pendingCount, approvedCount, rejectedCount, cancelledCount, waitlistedCount };
  }, [filteredRegistrations]);

  const tabFilteredRegistrations = useMemo(() => {
    return filteredRegistrations.filter((r) => {
      if (activeTab === 'Pending') {
        return r.status === 'Pending Verification' || r.status === 'Pending Payment' || r.status === 'Waitlisted';
      }
      if (activeTab === 'Confirmed') {
        return r.status === 'Confirmed';
      }
      if (activeTab === 'Rejected') {
        return r.status === 'Rejected';
      }
      if (activeTab === 'Cancelled') {
        return r.status === 'Cancelled';
      }
      return true; // History tab shows all
    });
  }, [filteredRegistrations, activeTab]);

  const selectedTournament = tournaments.find((t) => t.id === selectedTournamentId);

  const handleMoveToTrash = async (reason: string) => {
    if (!targetTrashReg) return;
    await adminApiFetch(`/api/admin/registrations/${targetTrashReg.id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
    setTargetTrashReg(null);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-white tracking-tight">Player & Team Registration Records</h2>
          <p className="text-xs text-slate-400">
            Dedicated database view for all squad and player registrations, separated from active operational queues.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <select
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
          >
            <option value="ALL">All Tournaments ({tournaments.length})</option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.mode})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Total Teams</div>
          <div className="mt-1 text-xl font-black text-white">{stats.totalTeams}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Total Players</div>
          <div className="mt-1 text-xl font-black text-amber-400">{stats.totalPlayers}</div>
        </div>
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
          <div className="text-xs font-medium text-amber-300">Pending / Waitlist</div>
          <div className="mt-1 text-xl font-black text-amber-400">{stats.pendingCount + stats.waitlistedCount}</div>
        </div>
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <div className="text-xs font-medium text-emerald-300">Confirmed Roster</div>
          <div className="mt-1 text-xl font-black text-emerald-400">{stats.approvedCount}</div>
        </div>
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4">
          <div className="text-xs font-medium text-red-300">Rejected</div>
          <div className="mt-1 text-xl font-black text-red-400">{stats.rejectedCount}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Cancelled</div>
          <div className="mt-1 text-xl font-black text-slate-300">{stats.cancelledCount}</div>
        </div>
        <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-4">
          <div className="text-xs font-medium text-indigo-300">Max Slots</div>
          <div className="mt-1 text-xl font-black text-indigo-400">{selectedTournament?.maxSlots || '—'}</div>
        </div>
      </div>

      {/* Search & Sub-Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-1 space-x-1">
          {(['Pending', 'Confirmed', 'Rejected', 'Cancelled', 'History'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
                activeTab === tab
                  ? 'bg-amber-600 text-white shadow-lg shadow-amber-900/40'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-white'
              }`}
            >
              {tab === 'Pending' && `Pending (${stats.pendingCount + stats.waitlistedCount})`}
              {tab === 'Confirmed' && `Confirmed Roster (${stats.approvedCount})`}
              {tab === 'Rejected' && `Rejected (${stats.rejectedCount})`}
              {tab === 'Cancelled' && `Cancelled (${stats.cancelledCount})`}
              {tab === 'History' && `Registration History (${filteredRegistrations.length})`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by team, captain, UID, UTR..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Registrations Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">Team & Code</th>
                <th className="py-3.5 px-4">Tournament</th>
                <th className="py-3.5 px-4">Captain & Roster</th>
                <th className="py-3.5 px-4">Slot & Status</th>
                <th className="py-3.5 px-4">Payment & UTR</th>
                <th className="py-3.5 px-4">Registration Time</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {tabFilteredRegistrations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No registration records found for this view.
                  </td>
                </tr>
              ) : (
                tabFilteredRegistrations.map((reg) => {
                  const tour = tournaments.find((t) => t.id === reg.tournamentId);
                  const isExpanded = expandedRegId === reg.id;
                  return (
                    <React.Fragment key={reg.id}>
                      <tr className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-white">{reg.teamName}</div>
                          <div className="font-mono text-xs text-amber-400/90">{reg.registrationCode || reg.id}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-slate-200 font-medium">{tour?.title || reg.tournamentId}</div>
                          <div className="text-xs text-slate-400">{tour?.mode || 'Squad'}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-slate-200 font-medium">{reg.captainName || reg.roster?.[0]?.ign || 'Captain'}</div>
                          <button
                            onClick={() => setExpandedRegId(isExpanded ? null : reg.id)}
                            className="mt-0.5 text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center space-x-1"
                          >
                            <span>{reg.roster?.length || 1} Player(s) Roster</span>
                            <span className="text-[10px]">{isExpanded ? '▲' : '▼'}</span>
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col space-y-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold w-fit ${
                                reg.status === 'Confirmed'
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                  : reg.status === 'Rejected'
                                  ? 'bg-red-500/10 text-red-400 border border-red-500/30'
                                  : reg.status === 'Waitlisted'
                                  ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/30'
                                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                              }`}
                            >
                              {reg.status}
                            </span>
                            {reg.slotNumber !== null && reg.slotNumber !== undefined ? (
                              <span className="font-mono text-xs text-slate-300">Slot #{reg.slotNumber}</span>
                            ) : (
                              <span className="text-xs text-slate-500">No slot assigned</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-slate-200 text-xs font-medium">{reg.paymentStatus || 'Free'}</div>
                          {reg.paymentReference && (
                            <div className="font-mono text-[11px] text-slate-400">UTR: {reg.paymentReference}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 font-mono">
                          {new Date(reg.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => setExpandedRegId(isExpanded ? null : reg.id)}
                              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 transition-colors"
                            >
                              {isExpanded ? 'Hide Details' : 'View Roster'}
                            </button>
                            <button
                              onClick={() => setTargetTrashReg(reg)}
                              title="Move to Trash"
                              className="rounded-lg bg-red-500/10 p-1.5 text-red-400 hover:bg-red-500/20 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-950/60">
                          <td colSpan={7} className="p-4">
                            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                                Squad Player Roster Details
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                                {(reg.roster || []).map((m, idx) => (
                                  <div key={idx} className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-1">
                                    <div className="flex justify-between items-center">
                                      <span className="text-xs font-bold text-white">{m.ign}</span>
                                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                                        {m.role || (idx === 0 ? 'Captain' : 'Player')}
                                      </span>
                                    </div>
                                    <div className="text-xs text-slate-400">Name: {m.playerName || m.ign}</div>
                                    <div className="font-mono text-xs text-slate-300">UID: {m.ffUid}</div>
                                    <div className="text-[11px] text-slate-500">
                                      Rank: {m.currentRank || 'Heroic'} • Lvl {m.playerLevel || 50}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {reg.rejectionReason && (
                                <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-2.5 text-xs text-red-300">
                                  <span className="font-bold">Rejection Note:</span> {reg.rejectionReason}
                                </div>
                              )}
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
        isOpen={Boolean(targetTrashReg)}
        onClose={() => setTargetTrashReg(null)}
        onConfirm={handleMoveToTrash}
        recordName={targetTrashReg?.teamName || ''}
        recordId={targetTrashReg?.id || ''}
        tournamentName={tournaments.find((t) => t.id === targetTrashReg?.tournamentId)?.title}
        playerOrTeamName={targetTrashReg?.captainName}
        recordTypeLabel="Squad Registration"
      />
    </div>
  );
};
