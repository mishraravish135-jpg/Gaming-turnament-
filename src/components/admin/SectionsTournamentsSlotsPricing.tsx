import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Download,
  Edit3,
  Gamepad2,
  KeyRound,
  Lock,
  Minus,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  XCircle,
} from 'lucide-react';
import { adminApiFetch, fileToCompressedBase64, formatDateTime, formatINR } from '../../lib/api';
import { uploadAdminMedia } from '../../lib/firebaseStorage';
import { isTournamentArchivedOrPublished } from '../../lib/firestoreStore';
import { computeEffectiveRoomStatus } from '../../lib/roomSecurity';
import type {
  AdminMatch,
  ExtraRewardSplit,
  MatchStatus,
  Registration,
  TieBreakerRule,
  Tournament,
  TournamentMode,
  TournamentStatus,
} from '../../types';
import { VerificationCountdown } from '../VerificationCountdown';
import { BANNER_PRESETS, toDatetimeLocalValue, type AdminOverviewData } from './adminTypes';

export function normalizeBannerUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
  }
  const driveIdMatch = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveIdMatch) {
    return `https://lh3.googleusercontent.com/d/${driveIdMatch[1]}`;
  }
  if (trimmed.includes('dropbox.com') && trimmed.includes('dl=0')) {
    return trimmed.replace('dl=0', 'raw=1');
  }
  return trimmed;
}

/* ============================================================================
 * SECTION 03 — TOURNAMENT MANAGEMENT
 * ==========================================================================*/
interface Section03Props {
  data: AdminOverviewData;
  onEditTournament: (t: Tournament) => void;
  onJumpToMatches: (tourId: string) => void;
  onRequestCompleteTournament?: (t: Tournament) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section03TournamentManagement({
  data,
  onEditTournament,
  onJumpToMatches,
  onRequestCompleteTournament,
  onNotify,
  onError,
}: Section03Props) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [confirmDeleteTourId, setConfirmDeleteTourId] = useState<string | null>(null);

  const [cGameId, setCGameId] = useState('freefire');
  const [cTitle, setCTitle] = useState('');
  const [cDescription, setCDescription] = useState('');
  const [cMode, setCMode] = useState<TournamentMode>('Squad');
  const [cGameMode, setCGameMode] = useState<'Battle Royale' | 'Clash Squad' | 'Lone Wolf'>(
    'Battle Royale'
  );
  const [cMap, setCMap] = useState<Tournament['map']>('Bermuda');
  const [cBannerUrl, setCBannerUrl] = useState(BANNER_PRESETS[0].url);
  const [cPublished, setCPublished] = useState(true);
  const [cEntryType, setCEntryType] = useState<'Free' | 'Paid'>('Free');
  const [cEntryFee, setCEntryFee] = useState('');
  const [cPrizePool, setCPrizePool] = useState('');
  const [cReward1, setCReward1] = useState('');
  const [cReward2, setCReward2] = useState('');
  const [cReward3, setCReward3] = useState('');
  const [cWinnerPrize, setCWinnerPrize] = useState('');
  const [cPayInstr, setCPayInstr] = useState('');
  const [cMaxSlots, setCMaxSlots] = useState('12');
  const [cStartTime, setCStartTime] = useState('');
  const [cRegOpenAt, setCRegOpenAt] = useState('');
  const [cRegCloseAt, setCRegCloseAt] = useState('');
  const [cRoomPublishAt, setCRoomPublishAt] = useState('');
  const [cKillPts, setCKillPts] = useState('1');
  const [cWinningType, setCWinningType] = useState<'BOOYAH_BASED' | 'KILL_BASED' | 'POINTS_BASED' | 'HYBRID'>('BOOYAH_BASED');
  const [cRewardPerKill, setCRewardPerKill] = useState('');
  const [cTiePreset, setCTiePreset] = useState<'wins_first' | 'kills_first'>('wins_first');
  const [cExtraSplits, setCExtraSplits] = useState<ExtraRewardSplit[]>([]);
  const [bannerUploading, setBannerUploading] = useState(false);

  const handleBannerFileUpload = async (file: File) => {
    setBannerUploading(true);
    try {
      try {
        const res = await uploadAdminMedia('banners', `tour_${Date.now()}`, file);
        if (res.url) {
          setCBannerUrl(res.url);
          onNotify('Banner uploaded successfully to Cloud Storage.');
          setBannerUploading(false);
          return;
        }
      } catch (storageErr) {
        console.warn('Storage upload fallback:', storageErr);
      }
      const b64 = await fileToCompressedBase64(file);
      setCBannerUrl(b64);
      onNotify('Banner image processed & set.');
    } catch (err) {
      onError(err, 'Failed to process banner file.');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim()) {
      onError(new Error('Please enter a Tournament Title.'), 'Title missing.');
      return;
    }
    const defaultStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const defaultOpen = new Date().toISOString();
    const defaultClose = new Date(Date.now() + 1.75 * 60 * 60 * 1000).toISOString();
    const startTimeIso = cStartTime ? new Date(cStartTime).toISOString() : defaultStart;
    const regOpenIso = cRegOpenAt ? new Date(cRegOpenAt).toISOString() : defaultOpen;
    const regCloseIso = cRegCloseAt ? new Date(cRegCloseAt).toISOString() : defaultClose;

    const tieBreakers: TieBreakerRule[] =
      cTiePreset === 'wins_first'
        ? ['wins', 'kills', 'bestPlacement', 'earliestReg']
        : ['kills', 'wins', 'bestPlacement', 'earliestReg'];
    try {
      const selectedGame = (data.gameModules || []).find((g) => g.id === cGameId);
      const cleanedExtra = cExtraSplits
        .map((x) => ({ label: x.label.trim(), amount: Math.max(0, Number(x.amount) || 0) }))
        .filter((x) => x.label.length > 0 && x.amount > 0);
      const res = await adminApiFetch<{ tournament: Tournament }>('/api/admin/tournaments', {
        method: 'POST',
        body: JSON.stringify({
          title: cTitle.trim(),
          gameId: cGameId,
          gameTitle: selectedGame?.name || 'Free Fire MAX',
          description: cDescription.trim(),
          mode: cMode,
          gameMode: cGameMode,
          map: cMap,
          bannerUrl: normalizeBannerUrl(cBannerUrl),
          published: cPublished,
          entryType: cEntryType,
          entryFee: cEntryType === 'Paid' ? Number(cEntryFee) : 0,
          prizePool: Number(cPrizePool || 0),
          firstPrize: Number(cReward1 || 0),
          secondPrize: Number(cReward2 || 0),
          prizeDistribution: {
            first: Number(cReward1 || 0),
            second: Number(cReward2 || 0),
            third: Number(cReward3 || 0),
            winnerPrize: Number(cWinnerPrize || 0),
            mvp: 0,
            extra: cleanedExtra,
          },
          winnerPrize: Number(cWinnerPrize || 0),
          paymentInstructions: cPayInstr,
          maxSlots: Number(cMaxSlots || 12),
          startTime: startTimeIso,
          registrationOpenAt: regOpenIso,
          registrationDeadline: regCloseIso,
          roomPublishAt: cRoomPublishAt ? new Date(cRoomPublishAt).toISOString() : null,
          killPointValue: Number(cKillPts || 1),
          winningType: cWinningType,
          rewardPerKill: Number(cRewardPerKill || 0),
          tieBreakers,
        }),
      });
      setCTitle('');
      setCDescription('');
      setCEntryFee('');
      setCPrizePool('');
      setCReward1('');
      setCReward2('');
      setCReward3('');
      setCWinnerPrize('');
      setCPayInstr('');
      setCStartTime('');
      setCRegOpenAt('');
      setCRegCloseAt('');
      setCRoomPublishAt('');
      setShowCreateForm(false);
      onNotify(`Tournament "${res.tournament.title}" created successfully.`);
    } catch (e) {
      onError(e, 'Failed to create tournament.');
    }
  };

  const handleTournamentUpdate = async (
    id: string,
    patch: {
      status?: TournamentStatus;
      maxSlots?: number;
      published?: boolean;
      registrationClosed?: boolean;
    }
  ) => {
    try {
      await adminApiFetch<{ tournament: Tournament }>(`/api/admin/tournaments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onNotify('Tournament updated.');
    } catch (e) {
      onError(e, 'Failed to update tournament.');
    }
  };

  const handleDeleteTournament = async (id: string) => {
    try {
      await adminApiFetch(`/api/admin/tournaments/${id}`, { method: 'DELETE' });
      setConfirmDeleteTourId(null);
      onNotify('Tournament deleted.');
    } catch (e) {
      onError(e, 'Delete failed.');
    }
  };

  const handleExportSquadsCsv = async (tourId: string) => {
    try {
      const csv = await adminApiFetch<string>(
        `/api/admin/tournaments/${tourId}/registrations/export`
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tourId}-squad-registrations.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Squad roster CSV exported.');
    } catch (e) {
      onError(e, 'Squad CSV export failed.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-slate-400">
          Create tournaments manually, control publication visibility, registration windows, slot capacities, and statuses.
        </p>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreateForm ? 'Hide Create Form' : 'Create Tournament'}</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateTournament}
          className="rounded-xl border border-[#00D4FF]/35 bg-[#06070B] p-5 space-y-4"
        >
          <h3 className="font-display text-xl font-bold text-white border-b border-white/[0.08] pb-2.5">
            Create New Tournament (100% Manual Controls)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Game Title *</label>
              <select
                value={cGameId}
                onChange={(e) => setCGameId(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                {(data.gameModules && data.gameModules.length > 0
                  ? data.gameModules
                  : [{ id: 'freefire', name: 'Free Fire MAX', status: 'active' as const }]
                ).map((g) => (
                  <option key={g.id} value={g.id} disabled={g.status !== 'active'}>
                    {g.name} {g.status !== 'active' ? `(${g.status.toUpperCase()})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Tournament Name *</label>
              <input
                type="text"
                required
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="e.g. Bermuda Saturday Championship"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Format *</label>
              <select
                value={cMode}
                onChange={(e) => setCMode(e.target.value as TournamentMode)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Squad">Squad</option>
                <option value="Duo">Duo</option>
                <option value="Solo">Solo</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Game Mode *</label>
              <select
                value={cGameMode}
                onChange={(e) => setCGameMode(e.target.value as typeof cGameMode)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Battle Royale">Battle Royale</option>
                <option value="Clash Squad">Clash Squad</option>
                <option value="Lone Wolf">Lone Wolf</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Map *</label>
              <select
                value={cMap}
                onChange={(e) => setCMap(e.target.value as Tournament['map'])}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Bermuda">Bermuda</option>
                <option value="Purgatory">Purgatory</option>
                <option value="Kalahari">Kalahari</option>
                <option value="Alpine">Alpine</option>
                <option value="NeXTerra">NeXTerra</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Total Slots *</label>
              <input
                type="number"
                min={2}
                max={100}
                required
                value={cMaxSlots}
                onChange={(e) => setCMaxSlots(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="lg:col-span-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-slate-400 font-medium">Tournament Banner (Upload Photo or Paste URL)</label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#00D4FF] border border-[#00D4FF]/35 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 rounded cursor-pointer transition-colors">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{bannerUploading ? 'Uploading Banner...' : 'Upload Image from Device'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={bannerUploading}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleBannerFileUpload(file);
                    }}
                  />
                </label>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                <select
                  value={BANNER_PRESETS.some((b) => b.url === cBannerUrl) ? cBannerUrl : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setCBannerUrl(e.target.value);
                  }}
                  className="w-full sm:w-auto rounded border border-white/15 bg-[#0D1017] px-2.5 py-2 text-white text-xs shrink-0"
                >
                  <option value="custom">Custom / Uploaded Image</option>
                  {BANNER_PRESETS.map((b) => (
                    <option key={b.url} value={b.url}>
                      Preset: {b.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={cBannerUrl}
                  onChange={(e) => setCBannerUrl(normalizeBannerUrl(e.target.value))}
                  placeholder="Paste image URL (https://...) or choose file above"
                  className="w-full flex-1 rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white text-xs"
                />
              </div>

              {cBannerUrl && (
                <div className="relative rounded-lg overflow-hidden border border-white/10 bg-[#06070B] h-28 sm:h-32 flex items-center justify-center group">
                  <img
                    src={cBannerUrl}
                    alt="Tournament Banner Preview"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = BANNER_PRESETS[0].url;
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end justify-between p-2.5">
                    <span className="text-[11px] font-mono text-emerald-400 bg-black/60 px-2 py-0.5 rounded">
                      Live Banner Preview Active
                    </span>
                    <button
                      type="button"
                      onClick={() => setCBannerUrl(BANNER_PRESETS[0].url)}
                      className="text-[11px] text-slate-300 hover:text-white bg-black/60 px-2 py-0.5 rounded hover:bg-black/90"
                    >
                      Reset to Preset
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-4">
              <label className="block text-slate-400 mb-1">Description</label>
              <textarea
                rows={2}
                value={cDescription}
                onChange={(e) => setCDescription(e.target.value)}
                placeholder="Match format, lobby rules, check-in protocol..."
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Entry Type</label>
              <select
                value={cEntryType}
                onChange={(e) => setCEntryType(e.target.value as 'Free' | 'Paid')}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Free">Free</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Entry Fee (₹)</label>
              <input
                type="number"
                min={0}
                disabled={cEntryType === 'Free'}
                value={cEntryType === 'Free' ? '0' : cEntryFee}
                onChange={(e) => setCEntryFee(e.target.value)}
                placeholder="0"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white disabled:opacity-40"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Total Prize Pool (₹)</label>
              <input
                type="number"
                min={0}
                value={cPrizePool}
                onChange={(e) => setCPrizePool(e.target.value)}
                placeholder="0"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Win Type / Format</label>
              <select
                value={cWinningType}
                onChange={(e) => setCWinningType(e.target.value as typeof cWinningType)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="BOOYAH_BASED">Booyah Base (Booyah priority)</option>
                <option value="KILL_BASED">Kill Base (Kills priority)</option>
                <option value="POINTS_BASED">Points Base (Placement + Kills)</option>
                <option value="HYBRID">Hybrid (Booyah + Kills + MVP)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Kill Value Per Kill Option (₹)</label>
              <input
                type="number"
                min={0}
                value={cRewardPerKill}
                onChange={(e) => setCRewardPerKill(e.target.value)}
                placeholder="0 (e.g. ₹10/kill)"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Kill Point Value</label>
              <input
                type="number"
                min={1}
                max={10}
                value={cKillPts}
                onChange={(e) => setCKillPts(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>

            {cWinningType !== 'KILL_BASED' && (
              <>
                <div>
                  <label className="block text-slate-400 mb-1">1st Place Prize (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cReward1}
                    onChange={(e) => setCReward1(e.target.value)}
                    placeholder="0"
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">2nd Place Prize (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cReward2}
                    onChange={(e) => setCReward2(e.target.value)}
                    placeholder="0"
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">3rd Place Prize (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cReward3}
                    onChange={(e) => setCReward3(e.target.value)}
                    placeholder="0"
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Winner Prize (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cWinnerPrize}
                    onChange={(e) => setCWinnerPrize(e.target.value)}
                    placeholder="0"
                    className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Head-to-Head &amp; Tournament winner payout.</p>
                </div>

                {/* Additional Prize Slots (4th, 5th, 6th... up to 10+ Places) */}
                <div className="lg:col-span-4 rounded-lg border border-white/[0.08] bg-[#090B11] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white text-xs">
                        Additional Prize Slots (4th, 5th, 6th... up to 10+ Places)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Add more winner positions beyond 3rd place with custom prize amounts.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = 4 + cExtraSplits.length;
                          const suffix = nextIdx === 4 ? '4th' : nextIdx === 5 ? '5th' : `${nextIdx}th`;
                          setCExtraSplits((prev) => [
                            ...prev,
                            { label: `${suffix} Place Prize`, amount: 0 },
                          ]);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Prize Slot (#{4 + cExtraSplits.length})</span>
                      </button>
                      {cExtraSplits.length < 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = [...cExtraSplits];
                            if (!cur.some((x) => x.label.includes('4th'))) cur.push({ label: '4th Place Prize', amount: 0 });
                            if (!cur.some((x) => x.label.includes('5th'))) cur.push({ label: '5th Place Prize', amount: 0 });
                            setCExtraSplits(cur);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
                        >
                          + Up to 5th Place
                        </button>
                      )}
                      {cExtraSplits.length < 7 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = [...cExtraSplits];
                            for (let i = cur.length + 4; i <= 10; i++) {
                              const s = i === 4 ? '4th' : i === 5 ? '5th' : `${i}th`;
                              cur.push({ label: `${s} Place Prize`, amount: 0 });
                            }
                            setCExtraSplits(cur);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
                        >
                          + Up to 10th Place
                        </button>
                      )}
                    </div>
                  </div>

                  {cExtraSplits.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                      {cExtraSplits.map((split, sIdx) => (
                        <div
                          key={sIdx}
                          className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0D1017] p-2"
                        >
                          <input
                            type="text"
                            value={split.label}
                            onChange={(e) =>
                              setCExtraSplits((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, label: e.target.value } : item
                                )
                              )
                            }
                            className="flex-1 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-xs text-white"
                            placeholder="Prize Title (e.g. 4th Place Prize)"
                          />
                          <input
                            type="number"
                            min={0}
                            value={split.amount}
                            onChange={(e) =>
                              setCExtraSplits((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, amount: Number(e.target.value) } : item
                                )
                              )
                            }
                            className="w-24 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-xs text-white"
                            placeholder="Amount (₹)"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCExtraSplits((prev) => prev.filter((_, i) => i !== sIdx))
                            }
                            className="p-1 text-slate-400 hover:text-red-400 border border-white/10 rounded"
                            title="Remove Slot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="lg:col-span-3">
              <label className="block text-slate-400 mb-1">Payment Instructions</label>
              <input
                type="text"
                value={cPayInstr}
                onChange={(e) => setCPayInstr(e.target.value)}
                placeholder="UPI / Wallet instructions for squad captains"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Tie-Breaker</label>
              <select
                value={cTiePreset}
                onChange={(e) => setCTiePreset(e.target.value as typeof cTiePreset)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="wins_first">Booyahs → Kills → Placement</option>
                <option value="kills_first">Kills → Booyahs → Placement</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 mb-1">Tournament Date & Time *</label>
              <input
                type="datetime-local"
                required
                value={cStartTime}
                onChange={(e) => setCStartTime(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Reg Opening Time *</label>
              <input
                type="datetime-local"
                required
                value={cRegOpenAt}
                onChange={(e) => setCRegOpenAt(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Reg Closing Time *</label>
              <input
                type="datetime-local"
                required
                value={cRegCloseAt}
                onChange={(e) => setCRegCloseAt(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Room Publish Time</label>
              <input
                type="datetime-local"
                value={cRoomPublishAt}
                onChange={(e) => setCRoomPublishAt(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={cPublished}
                onChange={(e) => setCPublished(e.target.checked)}
                className="accent-[#00D4FF]"
              />
              <span>Publish tournament live immediately</span>
            </label>
            <button
              type="submit"
              className="px-5 py-2 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md"
            >
              Create Tournament
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {data.tournaments.map((t) => {
          const confirmedCnt = data.registrations.filter(
            (r) => r.tournamentId === t.id && r.status === 'Confirmed'
          ).length;
          const matchCnt = data.matches.filter((m) => m.tournamentId === t.id).length;
          const isPub = t.published !== false;
          return (
            <div
              key={t.id}
              className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#00D4FF]">
                      {t.mode} · {t.gameMode || 'Battle Royale'} · {t.map}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className={isPub ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                      {isPub ? 'Published' : 'Unpublished Draft'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className={t.registrationClosed ? 'text-red-400' : 'text-slate-300'}>
                      {t.registrationClosed ? 'Reg Closed' : 'Reg Open'}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-bold text-white">{t.title}</h3>
                  <p className="text-slate-400 mt-1">
                    Date/Time:{' '}
                    <span className="font-mono text-slate-200">{formatDateTime(t.startTime)}</span>
                    {' · '}Entry Fee:{' '}
                    <span className="font-mono text-[#00D4FF] tabular-nums">
                      {t.entryType === 'Free' ? 'Free' : formatINR(t.entryFee)}
                    </span>
                    {' · '}Prize Pool:{' '}
                    <span className="font-mono text-emerald-400 tabular-nums">
                      {formatINR(t.prizePool)}
                    </span>
                    {' · '}Slots:{' '}
                    <span className="font-mono text-white tabular-nums">
                      {confirmedCnt}/{t.maxSlots}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEditTournament(t)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 rounded whitespace-nowrap"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>Edit Tournament</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToMatches(t.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#E9D5FF] border border-[#A855F7]/40 bg-[#A855F7]/15 hover:bg-[#A855F7]/25 rounded whitespace-nowrap"
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    <span>Matches ({matchCnt})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportSquadsCsv(t.id)}
                    className="p-2 text-slate-300 hover:text-[#00D4FF] border border-white/15 rounded"
                    title="Export Squad CSV"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {(() => {
                    const tourMatchList = data.matches.filter((m) => m.tournamentId === t.id);
                    const hasActiveLiveMatch = tourMatchList.some((m) =>
                      ['Live', 'Running', 'In Progress', 'Room Open', 'Result Pending', 'Verifying'].includes(m.status) ||
                      (m.status === 'Room Details Published' && t.status !== 'Completed' && t.status !== 'Cancelled')
                    );
                    const isDeleteBlocked = t.status === 'Live' || hasActiveLiveMatch;
                    if (isDeleteBlocked) {
                      return (
                        <button
                          type="button"
                          disabled
                          className="p-2 text-slate-600 border border-white/10 rounded cursor-not-allowed opacity-60"
                          title="Live/Active tournament cannot be deleted before completion or cancellation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      );
                    }
                    if (confirmDeleteTourId === t.id) {
                      return (
                        <div className="inline-flex items-center gap-1.5 rounded border border-red-500/45 bg-red-500/10 px-2 py-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteTournament(t.id)}
                            className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTourId(null)}
                            className="px-2 py-0.5 rounded border border-white/15 text-slate-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTourId(t.id)}
                        className="p-2 text-slate-400 hover:text-red-400 border border-white/15 rounded"
                        title="Delete Tournament"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    );
                  })()}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/[0.06]">
                <select
                  value={t.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as TournamentStatus;
                    if (
                      nextStatus === 'Completed' &&
                      t.status === 'Live' &&
                      onRequestCompleteTournament
                    ) {
                      onRequestCompleteTournament(t);
                      return;
                    }
                    void handleTournamentUpdate(t.id, {
                      status: nextStatus,
                    });
                  }}
                  className="rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                >
                  <option value="Upcoming">Upcoming</option>
                  <option value="Live">Live</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>

                {t.status === 'Live' && onRequestCompleteTournament && (
                  <button
                    type="button"
                    onClick={() => onRequestCompleteTournament(t)}
                    className="px-3 py-1.5 font-bold rounded border border-emerald-500/45 text-[#06070B] bg-emerald-400 hover:bg-emerald-300 whitespace-nowrap"
                  >
                    Complete &amp; Publish Result
                  </button>
                )}

                {t.status === 'Completed' &&
                  t.leaderboardPublished === false &&
                  onRequestCompleteTournament && (
                    <button
                      type="button"
                      onClick={() => onRequestCompleteTournament(t)}
                      className="px-3 py-1.5 font-bold rounded border border-amber-500/45 text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 whitespace-nowrap"
                    >
                      Publish Results Pending
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => void handleTournamentUpdate(t.id, { published: !isPub })}
                  className={`px-3 py-1.5 font-semibold rounded border whitespace-nowrap ${
                    isPub
                      ? 'border-emerald-500/35 text-emerald-300 bg-emerald-500/10'
                      : 'border-amber-500/35 text-amber-300 bg-amber-500/10'
                  }`}
                >
                  {isPub ? 'Unpublish' : 'Publish Live'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void handleTournamentUpdate(t.id, {
                      registrationClosed: !t.registrationClosed,
                    })
                  }
                  className={`px-3 py-1.5 font-semibold rounded border whitespace-nowrap ${
                    t.registrationClosed
                      ? 'border-red-500/35 text-red-300 bg-red-500/10'
                      : 'border-white/15 text-slate-300 hover:border-[#00D4FF]'
                  }`}
                >
                  {t.registrationClosed ? 'Open Registration' : 'Close Registration'}
                </button>

                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={() =>
                      void handleTournamentUpdate(t.id, { maxSlots: Math.max(2, t.maxSlots - 1) })
                    }
                    className="h-7 w-7 rounded border border-white/15 bg-[#0D1017] text-slate-300 flex items-center justify-center hover:border-red-400"
                    aria-label="Decrease slots"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="font-mono text-white px-2 tabular-nums">
                    {t.maxSlots} Slots
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleTournamentUpdate(t.id, { maxSlots: Math.min(100, t.maxSlots + 1) })
                    }
                    className="h-7 w-7 rounded border border-white/15 bg-[#0D1017] text-slate-300 flex items-center justify-center hover:border-emerald-400"
                    aria-label="Increase slots"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 04 — SLOT BOOKING & REGISTRATION
 * ==========================================================================*/
interface Section04Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section04SlotBookingRegistration({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: Section04Props) {
  const [regStatusFilter, setRegStatusFilter] = useState<'All' | 'Pending Payment' | 'Waitlisted'>('All');
  const [regSearchQuery, setRegSearchQuery] = useState('');
  const [busySlaId, setBusySlaId] = useState<string | null>(null);
  const [expandedRegIds, setExpandedRegIds] = useState<Record<string, boolean>>({});
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [rejectBusyId, setRejectBusyId] = useState<string | null>(null);
  const [purgingLegacy, setPurgingLegacy] = useState(false);

  const toggleExpand = (id: string) => {
    setExpandedRegIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const tourMap = new Map(data.tournaments.map((t) => [t.id, t]));
  const allForTour = data.registrations.filter((r) =>
    activeTour ? r.tournamentId === activeTour.id : true
  );
  const cancelledCount = allForTour.filter((r) => r.status === 'Cancelled').length;
  const activeRegistrationsForTour = allForTour.filter((r) => r.status !== 'Cancelled');
  const confirmedCount = activeRegistrationsForTour.filter((r) => r.status === 'Confirmed').length;
  const pendingCount = activeRegistrationsForTour.filter((r) => r.status === 'Pending Payment').length;
  const waitlistedCount = activeRegistrationsForTour.filter((r) => r.status === 'Waitlisted').length;
  const availableSlots = activeTour ? Math.max(0, activeTour.maxSlots - confirmedCount) : 0;

  // Duplicate UID live check across active (non-cancelled) registrations in tournament
  const duplicateUids = (() => {
    const seen = new Map<string, string[]>();
    for (const r of activeRegistrationsForTour) {
      for (const p of r.roster || []) {
        const uid = p.ffUid?.trim();
        if (!uid) continue;
        const arr = seen.get(uid) || [];
        arr.push(r.teamName);
        seen.set(uid, arr);
      }
    }
    return Array.from(seen.entries()).filter(([, teams]) => teams.length > 1);
  })();

  const matchesSearch = (r: Registration) => {
    if (!regSearchQuery.trim()) return true;
    const q = regSearchQuery.trim().toLowerCase();
    const game = (tourMap.get(r.tournamentId)?.gameTitle || activeTour?.gameTitle || 'Free Fire MAX').toLowerCase();
    return (
      r.teamName.toLowerCase().includes(q) ||
      game.includes(q) ||
      (r.registrationCode || '').toLowerCase().includes(q) ||
      (r.captainName || '').toLowerCase().includes(q) ||
      (r.captainUid || '').toLowerCase().includes(q) ||
      (r.captainContact || '').toLowerCase().includes(q) ||
      (r.transactionRef || '').toLowerCase().includes(q) ||
      (r.roster || []).some(
        (p) =>
          (p.playerName || '').toLowerCase().includes(q) ||
          (p.ign || '').toLowerCase().includes(q) ||
          (p.ffUid || '').toLowerCase().includes(q)
      )
    );
  };

  // Pending / Waitlisted entries stay in Squad Registration
  const squadRegistrationEntries = activeRegistrationsForTour
    .filter((r) => r.status !== 'Confirmed')
    .filter((r) => (regStatusFilter === 'All' ? true : r.status === regStatusFilter))
    .filter(matchesSearch)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  // Approved entries live in the dedicated Confirmed Roster section
  const confirmedRosterEntries = activeRegistrationsForTour
    .filter((r) => r.status === 'Confirmed')
    .filter(matchesSearch)
    .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));

  const handleApproveRegistration = async (reg: Registration) => {
    try {
      const res = await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Confirmed',
            userId: reg.userId,
            tournamentId: reg.tournamentId,
          }),
        }
      );
      setExpandedRegIds((prev) => {
        const next = { ...prev };
        delete next[reg.id];
        return next;
      });
      onNotify(
        `Approved ${reg.teamName} and moved to Confirmed Roster (${
          res.registration.slotNumber ? `Slot #${res.registration.slotNumber}` : 'Confirmed'
        }).`
      );
    } catch (e) {
      onError(e, 'Registration approval failed.');
    }
  };

  const handlePermanentReject = async (reg: Registration) => {
    if (rejectBusyId) return;
    setRejectBusyId(reg.id);
    try {
      await adminApiFetch<{ deleted: boolean; teamName?: string }>(
        `/api/admin/registrations/${encodeURIComponent(reg.id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            userId: reg.userId,
            tournamentId: reg.tournamentId,
            reason: 'Rejected and permanently removed from squad registration by Admin',
          }),
        }
      );
      setConfirmRejectId(null);
      setExpandedRegIds((prev) => {
        const next = { ...prev };
        delete next[reg.id];
        return next;
      });
      onNotify(`Rejected and permanently removed ${reg.teamName} from Squad Registrations.`);
    } catch (e) {
      onError(e, 'Could not reject and remove registration.');
    } finally {
      setRejectBusyId(null);
    }
  };

  const handlePurgeLegacyRejected = async () => {
    if (!activeTour || purgingLegacy) return;
    setPurgingLegacy(true);
    try {
      const res = await adminApiFetch<{ purgedCount: number }>(
        '/api/admin/registrations/purge-cancelled',
        {
          method: 'POST',
          body: JSON.stringify({ tournamentId: activeTour.id }),
        }
      );
      onNotify(`Permanently removed ${res.purgedCount} previously rejected registration(s).`);
    } catch (e) {
      onError(e, 'Failed to purge rejected registrations.');
    } finally {
      setPurgingLegacy(false);
    }
  };

  const handleAssignSlot = async (reg: Registration, slotNumber: number) => {
    try {
      await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Confirmed',
            slotNumber,
            userId: reg.userId,
            tournamentId: reg.tournamentId,
          }),
        }
      );
      onNotify(`Assigned Slot #${slotNumber} to ${reg.teamName}.`);
    } catch (e) {
      onError(e, 'Could not assign slot.');
    }
  };

  const handleExportSquadsCsv = async (tourId: string) => {
    try {
      const csv = await adminApiFetch<string>(
        `/api/admin/tournaments/${tourId}/registrations/export`
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tourId}-squad-registrations.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Squad registrations CSV exported.');
    } catch (e) {
      onError(e, 'Squad CSV export failed.');
    }
  };

  const handleSweepExpired = async () => {
    setBusySlaId('sweep');
    try {
      const res = await adminApiFetch<{
        summary: { expiredCount: number; initializedCount: number };
      }>('/api/admin/registrations/sweep-expired', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify(
        `Verification SLA sweep complete: ${res.summary.expiredCount} marked expired (payment proofs preserved), ${res.summary.initializedCount} initialized.`
      );
    } catch (e) {
      onError(e, 'Failed to sweep expired verifications.');
    } finally {
      setBusySlaId(null);
    }
  };

  const regHistory = (data.auditLogs || [])
    .filter((l) => l.targetType === 'registration' || l.action.includes('REGISTRATION'))
    .slice(0, 8);

  const renderExpandedDetails = (reg: Registration, isConfirmedSection: boolean) => {
    const maxSlots = activeTour?.maxSlots || 12;
    const roster = reg.roster || [];
    const captainDisplay =
      reg.captainName || roster[0]?.playerName || roster[0]?.ign || 'Unassigned';
    const captainUidDisplay = reg.captainUid || roster[0]?.ffUid || '—';
    const isConfirmingReject = confirmRejectId === reg.id;
    const isRejecting = rejectBusyId === reg.id;

    return (
      <div className="border-t border-white/[0.06] bg-[#090B11] px-4 py-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="font-bold text-[#00D4FF]">{reg.registrationCode || reg.id}</span>
              <span className="text-slate-600">·</span>
              <span
                className={`font-bold ${
                  reg.status === 'Confirmed'
                    ? 'text-emerald-400'
                    : reg.status === 'Pending Payment'
                    ? 'text-amber-300'
                    : 'text-[#A855F7]'
                }`}
              >
                {reg.status}
              </span>
              {reg.slotNumber ? (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-white font-semibold tabular-nums">
                    Slot #{reg.slotNumber}
                  </span>
                </>
              ) : null}
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">
                Payment: <span className="font-semibold text-white">{reg.paymentStatus}</span>
                {reg.transactionRef ? ` (${reg.transactionRef})` : ''}
              </span>
            </div>
            <p className="text-slate-400">
              Captain: <span className="text-white font-semibold">{captainDisplay}</span>
              {' · '}UID: <span className="font-mono text-[#00D4FF]">{captainUidDisplay}</span>
              {reg.captainContact ? (
                <>
                  {' · '}Contact: <span className="font-mono text-slate-200">{reg.captainContact}</span>
                </>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reg.slotNumber ?? ''}
              aria-label={`Assign slot for ${reg.teamName}`}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val) void handleAssignSlot(reg, val);
              }}
              className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 font-mono text-white"
            >
              <option value="">
                {reg.slotNumber ? `Slot #${reg.slotNumber}` : 'Assign Slot #'}
              </option>
              {Array.from({ length: maxSlots }, (_, i) => i + 1).map((s) => (
                <option key={s} value={s}>
                  Slot #{s}
                </option>
              ))}
            </select>

            {!isConfirmedSection && (
              <button
                type="button"
                onClick={() => void handleApproveRegistration(reg)}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Approve</span>
              </button>
            )}

            {isConfirmingReject ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={() => void handlePermanentReject(reg)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-white bg-red-600 hover:bg-red-500 rounded whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isRejecting ? 'Removing...' : 'Confirm Remove'}</span>
                </button>
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={() => setConfirmRejectId(null)}
                  className="px-2.5 py-1.5 text-slate-300 border border-white/15 hover:text-white rounded whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRejectId(reg.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-red-300 border border-red-500/30 hover:bg-red-500/10 rounded whitespace-nowrap shrink-0"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>{isConfirmedSection ? 'Reject & Remove' : 'Reject'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {roster.length === 0 ? (
            <p className="text-slate-500 col-span-full">No roster member records attached.</p>
          ) : (
            roster.map((p, idx) => (
              <div
                key={idx}
                className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-0.5"
              >
                <p className="text-[10px] font-bold text-[#A855F7]">
                  {idx === 0 ? 'PLAYER 1 – CAPTAIN' : `PLAYER ${idx + 1}`}
                </p>
                <p className="font-semibold text-white truncate">{p.playerName || p.ign}</p>
                <p className="text-slate-400 truncate">IGN: {p.ign}</p>
                <p className="font-mono text-[#00D4FF] tabular-nums">UID: {p.ffUid}</p>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Slot Availability & Duplicate UID Safeguard Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5">
          <p className="text-slate-400">Confirmed Roster</p>
          <p className="mt-1 font-mono text-lg font-bold text-[#00D4FF] tabular-nums">
            {confirmedCount}/{activeTour?.maxSlots ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5">
          <p className="text-slate-400">Available Slots</p>
          <p className="mt-1 font-mono text-lg font-bold text-emerald-400 tabular-nums">
            {availableSlots}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5">
          <p className="text-slate-400">Pending Approval</p>
          <p className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
            {pendingCount}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5">
          <p className="text-slate-400">Waitlisted</p>
          <p className="mt-1 font-mono text-lg font-bold text-[#A855F7] tabular-nums">
            {waitlistedCount}
          </p>
        </div>
        <div
          className={`rounded-lg border p-3.5 ${
            duplicateUids.length === 0
              ? 'border-emerald-500/25 bg-[#06070B]'
              : 'border-red-500/40 bg-red-500/10'
          }`}
        >
          <p className="text-slate-400">Duplicate UID Guard</p>
          <p
            className={`mt-1 font-mono text-sm font-bold ${
              duplicateUids.length === 0 ? 'text-emerald-400' : 'text-red-300'
            }`}
          >
            {duplicateUids.length === 0
              ? 'Active · 0 Collisions'
              : `${duplicateUids.length} UID Overlap(s)`}
          </p>
        </div>
      </div>

      {/* Filters & Export Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto min-w-0">
          <select
            value={activeTour?.id || ''}
            onChange={(e) => onSelectTourId(e.target.value)}
            className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          >
            {data.tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.mode})
              </option>
            ))}
          </select>

          <select
            value={regStatusFilter}
            onChange={(e) =>
              setRegStatusFilter(e.target.value as 'All' | 'Pending Payment' | 'Waitlisted')
            }
            className="w-full sm:w-auto max-w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          >
            <option value="All">
              All Pending Queue ({pendingCount + waitlistedCount})
            </option>
            <option value="Pending Payment">Pending Payment ({pendingCount})</option>
            <option value="Waitlisted">Waitlisted ({waitlistedCount})</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={regSearchQuery}
              onChange={(e) => setRegSearchQuery(e.target.value)}
              placeholder="Search squad, game, captain, UID..."
              className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
            />
          </div>
          {cancelledCount > 0 && (
            <button
              type="button"
              disabled={purgingLegacy}
              onClick={() => void handlePurgeLegacyRejected()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded whitespace-nowrap disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {purgingLegacy ? 'Removing...' : `Remove ${cancelledCount} Legacy Rejected`}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={busySlaId === 'sweep'}
            onClick={() => void handleSweepExpired()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-amber-300 border border-amber-500/35 hover:bg-amber-500/10 rounded whitespace-nowrap disabled:opacity-50"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{busySlaId === 'sweep' ? 'Sweeping...' : 'Sweep Expired (24h SLA)'}</span>
          </button>
          {activeTour && (
            <button
              type="button"
              onClick={() => void handleExportSquadsCsv(activeTour.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] rounded whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Squads CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* SECTION A: COMPACT SQUAD REGISTRATIONS (PENDING / WAITLISTED) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0A0C12]">
          <div>
            <h4 className="font-display text-base font-bold text-white">
              Squad Registrations ({squadRegistrationEntries.length})
            </h4>
            <p className="text-[11px] text-slate-400">
              Collapsed view displays Team Name &amp; Game Title. Expand any row to inspect roster, approve into Confirmed Roster, or permanently reject.
            </p>
          </div>
          <span className="font-mono text-[11px] text-amber-300 tabular-nums">
            Pending &amp; Waitlisted Queue
          </span>
        </div>

        {squadRegistrationEntries.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            No pending squad registrations match the current filters.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {squadRegistrationEntries.map((reg) => {
              const isExpanded = Boolean(expandedRegIds[reg.id]);
              const gameTitle =
                tourMap.get(reg.tournamentId)?.gameTitle ||
                activeTour?.gameTitle ||
                'Free Fire MAX';
              return (
                <div key={reg.id} className="transition-colors hover:bg-white/[0.015]">
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span className="font-display text-base font-bold text-white truncate">
                        {reg.teamName}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-[11px] font-medium text-[#00D4FF]">
                        {gameTitle}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(reg.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:text-white hover:border-[#00D4FF]/50 font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>{isExpanded ? 'Hide' : 'Details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && renderExpandedDetails(reg, false)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION B: SEPARATE CONFIRMED ROSTER */}
      <div className="rounded-xl border border-emerald-500/25 bg-[#06070B] overflow-hidden">
        <div className="px-4 py-3 border-b border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 bg-emerald-950/15">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <div>
              <h4 className="font-display text-base font-bold text-white">
                Confirmed Roster ({confirmedRosterEntries.length})
              </h4>
              <p className="text-[11px] text-slate-400">
                Approved squads with active tournament slots. Expand any entry to inspect players, reassign slots, or remove.
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-bold text-emerald-400 tabular-nums">
            {confirmedCount}/{activeTour?.maxSlots ?? 0} Slots Filled
          </span>
        </div>

        {confirmedRosterEntries.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            No squads confirmed in the roster yet. Approve registrations above to move them here.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {confirmedRosterEntries.map((reg) => {
              const isExpanded = Boolean(expandedRegIds[reg.id]);
              const gameTitle =
                tourMap.get(reg.tournamentId)?.gameTitle ||
                activeTour?.gameTitle ||
                'Free Fire MAX';
              return (
                <div key={reg.id} className="transition-colors hover:bg-white/[0.015]">
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums shrink-0">
                        {reg.slotNumber ? `Slot #${reg.slotNumber}` : 'Confirmed'}
                      </span>
                      <span className="font-display text-base font-bold text-white truncate">
                        {reg.teamName}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-[11px] font-medium text-[#00D4FF]">
                        {gameTitle}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(reg.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:text-white hover:border-emerald-400/50 font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>{isExpanded ? 'Hide' : 'Details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && renderExpandedDetails(reg, true)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Registration History */}
      {regHistory.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2">
          <h4 className="font-semibold text-white">Recent Registration History</h4>
          <div className="space-y-1.5">
            {regHistory.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-b border-white/[0.04] pb-1.5 last:border-b-0"
              >
                <span className="text-slate-300">{h.details}</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {formatDateTime(h.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * SECTION 05 — ROOM ID & PASSWORD SECURITY
 * ==========================================================================*/
interface Section05Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

function splitIsoToDateTimeParts(iso: string | null | undefined): {
  date: string;
  time: string;
} {
  if (!iso) return { date: '', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function combineDateTimeToIso(dateStr: string, timeStr: string): string | null {
  if (!dateStr.trim() || !timeStr.trim()) return null;
  const combined = new Date(`${dateStr.trim()}T${timeStr.trim()}`);
  if (Number.isNaN(combined.getTime())) return null;
  return combined.toISOString();
}

export function Section05RoomSecurity({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: Section05Props) {
  const roomEligibleTournaments = data.tournaments.filter(
    (t) =>
      !isTournamentArchivedOrPublished(t) &&
      t.status !== 'Completed' &&
      t.status !== 'Cancelled'
  );
  const activeTour =
    roomEligibleTournaments.find((t) => t.id === selectedTourId) ||
    roomEligibleTournaments[0] ||
    null;
  const storedCreds = activeTour
    ? data.tournamentRoomCredentials?.[activeTour.id]
    : undefined;

  const [roomIdInput, setRoomIdInput] = useState('');
  const [roomPassInput, setRoomPassInput] = useState('');
  const [publishMode, setPublishMode] = useState<'immediate' | 'schedule'>('immediate');
  const [releaseDate, setReleaseDate] = useState('');
  const [releaseTime, setReleaseTime] = useState('');
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const roomIdInputRef = React.useRef<HTMLInputElement | null>(null);
  const scheduleSectionRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeTour) {
      setRoomIdInput('');
      setRoomPassInput('');
      setPublishMode('immediate');
      setReleaseDate('');
      setReleaseTime('');
      return;
    }
    const existingId = storedCreds?.roomId || '';
    const existingPw = storedCreds?.roomPassword || '';
    const existingPublishIso =
      storedCreds?.roomPublishAt || activeTour.roomPublishAt || activeTour.startTime;
    const parts = splitIsoToDateTimeParts(existingPublishIso);
    const hasExistingSched =
      (storedCreds?.roomStatus || activeTour.roomStatus) === 'Scheduled';

    setRoomIdInput(existingId);
    setRoomPassInput(existingPw);
    setPublishMode(hasExistingSched ? 'schedule' : 'immediate');
    setReleaseDate(parts.date);
    setReleaseTime(parts.time);
    setPanelFeedback(null);
  }, [
    activeTour?.id,
    storedCreds?.roomId,
    storedCreds?.roomPassword,
    storedCreds?.roomPublishAt,
    storedCreds?.roomStatus,
  ]);

  const tourRegs = data.registrations.filter((r) =>
    activeTour ? r.tournamentId === activeTour.id : false
  );
  const qualifiedRegs = tourRegs.filter(
    (r) =>
      r.status === 'Confirmed' &&
      r.teamApproved !== false &&
      r.playerVerificationStatus !== 'PENDING' &&
      r.playerVerificationStatus !== 'REJECTED' &&
      (r.paymentStatus === 'Verified' || r.paymentStatus === 'Free')
  );
  const blockedRegs = tourRegs.filter((r) => !qualifiedRegs.some((q) => q.id === r.id));

  const savedRoomId = storedCreds?.roomId || '';
  const savedRoomPass = storedCreds?.roomPassword || '';
  const hasSavedCreds = Boolean(
    savedRoomId && savedRoomPass
  ) || Boolean(activeTour?.hasCredentialsSet);
  const savedPublishAt = storedCreds?.roomPublishAt ?? activeTour?.roomPublishAt ?? null;
  const effectiveStatus = activeTour
    ? computeEffectiveRoomStatus(
        storedCreds?.roomStatus || activeTour.roomStatus,
        savedPublishAt,
        hasSavedCreds
      )
    : 'Unpublished';

  const handleRoomSaveAction = async (
    mode: 'publish_now' | 'schedule' | 'update_time' | 'unpublish'
  ) => {
    if (!activeTour) {
      setPanelFeedback({
        type: 'error',
        text: 'Select a tournament first before updating Room Details.',
      });
      return;
    }

    const cleanId = roomIdInput.trim();
    const cleanPass = roomPassInput.trim();
    const effectiveId = cleanId || savedRoomId;
    const effectivePass = cleanPass || savedRoomPass;

    if (mode === 'publish_now' || mode === 'schedule') {
      if (cleanId.length < 3 || cleanId.length > 32) {
        setPanelFeedback({
          type: 'error',
          text: 'Custom Room ID must be between 3 and 32 characters.',
        });
        return;
      }
      if (cleanPass.length < 2 || cleanPass.length > 32) {
        setPanelFeedback({
          type: 'error',
          text: 'Room Password must be between 2 and 32 characters.',
        });
        return;
      }
    }

    let isoReleaseAt: string | null = null;
    if (mode === 'schedule' || mode === 'update_time') {
      isoReleaseAt = combineDateTimeToIso(releaseDate, releaseTime);
      if (!isoReleaseAt) {
        setPanelFeedback({
          type: 'error',
          text: 'Please choose both a valid Release Date and Release Time.',
        });
        return;
      }
    } else if (mode === 'publish_now') {
      isoReleaseAt = new Date().toISOString();
    }

    setSubmittingAction(mode);
    setPanelFeedback(null);
    try {
      const payload = {
        mode,
        roomId: effectiveId,
        roomPassword: effectivePass,
        roomPublishAt: isoReleaseAt,
      };
      const res = await adminApiFetch<{
        credentials?: {
          roomId?: string;
          roomPassword?: string;
          roomStatus?: 'Unpublished' | 'Scheduled' | 'Published';
          roomPublishAt?: string | null;
        };
      }>(`/api/admin/tournaments/${activeTour.id}/room-credentials`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      const msgMap: Record<typeof mode, string> = {
        publish_now: `Room ID & Password published for ${activeTour.title}. Confirmed & Approved players can now view credentials.`,
        schedule: `Room ID & Password scheduled for ${activeTour.title} (${formatDateTime(
          isoReleaseAt || ''
        )}).`,
        update_time: `Room release schedule updated for ${activeTour.title} (${formatDateTime(
          isoReleaseAt || ''
        )}).`,
        unpublish: `Room credentials unpublished and hidden for ${activeTour.title}.`,
      };
      setPanelFeedback({ type: 'success', text: msgMap[mode] });
      onNotify(msgMap[mode]);
      if (res.credentials?.roomPublishAt) {
        const parts = splitIsoToDateTimeParts(res.credentials.roomPublishAt);
        setReleaseDate(parts.date);
        setReleaseTime(parts.time);
      }
    } catch (err) {
      const text =
        err instanceof Error ? err.message : 'Failed to save Room ID & Password.';
      setPanelFeedback({ type: 'error', text });
      onError(err, text);
    } finally {
      setSubmittingAction(null);
    }
  };

  const handlePrimaryPublishClick = () => {
    void handleRoomSaveAction(publishMode === 'schedule' ? 'schedule' : 'publish_now');
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Strict Zero-Leak Security Notice */}
      <div className="rounded-xl border border-[#00D4FF]/35 bg-[#06070B] p-4 flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-[#00D4FF] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-white">
            Direct Tournament Room ID &amp; Password Control
          </p>
          <p className="text-slate-400 leading-relaxed">
            Publish Room ID &amp; Password directly for any tournament—no match creation required. Credentials are stripped from public listings and unlock only for{' '}
            <span className="text-emerald-400 font-semibold">Confirmed + Approved</span> squads after release time.
          </p>
        </div>
      </div>

      {/* Main 5-Step Room Publication Workflow */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-5">
        {/* Step 1 — Select Tournament */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="room-sec-tour-select"
              className="text-xs font-bold uppercase tracking-wider text-[#00D4FF]"
            >
              Step 1 · Select Tournament
            </label>
            {activeTour && (
              <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                Qualified Unlockers:{' '}
                <span className="text-emerald-400 font-bold">{qualifiedRegs.length}</span>
                {' · '}Blocked:{' '}
                <span className="text-amber-300 font-bold">{blockedRegs.length}</span>
              </div>
            )}
          </div>
          {roomEligibleTournaments.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-[#0D1017] p-4 text-slate-400">
              No active tournaments available for room credentials. Completed &amp; archived tournaments automatically clear their Room ID &amp; Password.
            </div>
          ) : (
            <select
              id="room-sec-tour-select"
              value={activeTour?.id || ''}
              onChange={(e) => onSelectTourId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#0D1017] px-3.5 py-2.5 text-sm font-medium text-white focus:border-[#00D4FF] focus:outline-none"
            >
              {roomEligibleTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} · {t.mode} ({t.status})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Step 2 & Step 3 — Enter Room ID & Password */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="custom-room-id-input"
              className="block text-xs font-bold uppercase tracking-wider text-[#00D4FF]"
            >
              Step 2 · Custom Room ID
            </label>
            <input
              ref={roomIdInputRef}
              id="custom-room-id-input"
              type="text"
              value={roomIdInput}
              onChange={(e) => setRoomIdInput(e.target.value)}
              placeholder="e.g. 94827103"
              autoComplete="off"
              className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#0D1017] px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="room-password-input"
              className="block text-xs font-bold uppercase tracking-wider text-[#00D4FF]"
            >
              Step 3 · Room Password
            </label>
            <input
              id="room-password-input"
              type="text"
              value={roomPassInput}
              onChange={(e) => setRoomPassInput(e.target.value)}
              placeholder="e.g. FF2026"
              autoComplete="off"
              className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#0D1017] px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
            />
          </div>
        </div>

        {/* Step 4 — Time & Schedule */}
        <div
          ref={scheduleSectionRef}
          className="rounded-lg border border-white/10 bg-[#0D1017] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#00D4FF]" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#00D4FF]">
                Step 4 · Set Time &amp; Schedule
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setPublishMode('immediate')}
                className={`min-h-[40px] px-3 py-1.5 rounded font-semibold transition-colors ${
                  publishMode === 'immediate'
                    ? 'bg-[#00D4FF] text-[#06070B]'
                    : 'bg-[#06070B] text-slate-300 border border-white/15 hover:text-white'
                }`}
              >
                Publish Immediately
              </button>
              <button
                type="button"
                onClick={() => setPublishMode('schedule')}
                className={`min-h-[40px] px-3 py-1.5 rounded font-semibold transition-colors ${
                  publishMode === 'schedule'
                    ? 'bg-amber-400 text-[#06070B]'
                    : 'bg-[#06070B] text-slate-300 border border-white/15 hover:text-white'
                }`}
              >
                Schedule Publication
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="room-release-date"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Room Release Date
              </label>
              <input
                id="room-release-date"
                type="date"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-sm text-white focus:border-[#00D4FF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="room-release-time"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Room Release Time
              </label>
              <input
                id="room-release-time"
                type="time"
                value={releaseTime}
                onChange={(e) => setReleaseTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-sm text-white focus:border-[#00D4FF] focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!activeTour || submittingAction !== null}
              onClick={() => void handleRoomSaveAction('update_time')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 font-bold transition-colors disabled:opacity-50"
            >
              <Clock className="h-4 w-4" />
              <span>{submittingAction === 'update_time' ? 'Updating...' : 'Update Time'}</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-400">
            {publishMode === 'immediate'
              ? 'Selecting Publish Immediately makes Room ID & Password visible right now to Confirmed & Approved squads.'
              : 'Scheduled publication keeps credentials locked and hidden until the selected date & time.'}
          </p>
        </div>

        {/* Step 5 — Publish Action */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00D4FF]">
              Step 5 · Save &amp; Publish Room Details
            </span>
            <button
              type="button"
              disabled={!activeTour || submittingAction !== null}
              onClick={handlePrimaryPublishClick}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#00D4FF] hover:bg-[#38BDF8] px-6 py-3 text-sm font-extrabold uppercase tracking-wider text-[#06070B] shadow-lg transition-colors disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {submittingAction === 'publish_now' || submittingAction === 'schedule'
                  ? 'Publishing...'
                  : 'PUBLISH ROOM DETAILS'}
              </span>
            </button>
          </div>

          {panelFeedback && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-start gap-2.5 ${
                panelFeedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              {panelFeedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              )}
              <span>{panelFeedback.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* Compact Room Details Display Card */}
      {activeTour && (
        <div className="rounded-xl border border-white/10 bg-[#0D1017] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Room Details Display Card
              </p>
              <h3 className="font-display text-lg font-bold text-white break-words">
                {activeTour.title}
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold border ${
                effectiveStatus === 'Published'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : effectiveStatus === 'Scheduled'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-300'
              }`}
            >
              {effectiveStatus === 'Published' ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : effectiveStatus === 'Scheduled' ? (
                <Clock className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span>Status: {effectiveStatus}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-white/10 bg-[#06070B] p-3">
              <p className="text-[11px] text-slate-400">Room ID</p>
              <p className="font-mono text-base font-bold text-white mt-0.5 break-all">
                {savedRoomId || 'Not published yet'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#06070B] p-3">
              <p className="text-[11px] text-slate-400">Password</p>
              <p className="font-mono text-base font-bold text-[#00D4FF] mt-0.5 break-all">
                {savedRoomPass || 'Not published yet'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#06070B] p-3">
              <p className="text-[11px] text-slate-400">Release Time</p>
              <p className="font-mono text-sm font-semibold text-slate-200 mt-0.5">
                {savedPublishAt ? formatDateTime(savedPublishAt) : 'Not scheduled'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setRoomIdInput(savedRoomId);
                setRoomPassInput(savedRoomPass);
                roomIdInputRef.current?.focus();
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit Room Details</span>
            </button>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleRoomSaveAction('update_time')}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#00D4FF]/35 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 px-3.5 py-2 text-xs font-semibold text-[#00D4FF] transition-colors disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Update Time</span>
            </button>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleRoomSaveAction('publish_now')}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 px-3.5 py-2 text-xs font-bold text-[#06070B] transition-colors disabled:opacity-50"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Publish</span>
            </button>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleRoomSaveAction('unpublish')}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-3.5 py-2 text-xs font-bold text-red-300 transition-colors disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Unpublish</span>
            </button>
          </div>
        </div>
      )}

      {/* Qualified vs Blocked Squads Audit View */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-500/25 bg-[#06070B] p-4 space-y-2">
          <h4 className="font-semibold text-emerald-400">
            Eligible to Unlock Room Details ({qualifiedRegs.length})
          </h4>
          {qualifiedRegs.length === 0 ? (
            <p className="text-slate-500">No confirmed &amp; verified squads in this tournament yet.</p>
          ) : (
            <ul className="space-y-1 max-h-40 overflow-y-auto">
              {qualifiedRegs.map((r) => (
                <li key={r.id} className="flex justify-between text-slate-300">
                  <span>
                    Slot #{r.slotNumber ?? '-'} · {r.teamName}
                  </span>
                  <span className="font-mono text-emerald-400">{r.paymentStatus}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-[#06070B] p-4 space-y-2">
          <h4 className="font-semibold text-amber-300">
            Blocked From Room Details ({blockedRegs.length})
          </h4>
          {blockedRegs.length === 0 ? (
            <p className="text-slate-500">Zero pending, waitlisted, or cancelled entries.</p>
          ) : (
            <ul className="space-y-1 max-h-40 overflow-y-auto">
              {blockedRegs.map((r) => (
                <li key={r.id} className="flex justify-between text-slate-400">
                  <span>{r.teamName}</span>
                  <span className="font-mono text-amber-300">
                    {r.status} · {r.paymentStatus}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 06 — PRIZE POOL & PRICING CONTROL
 * ==========================================================================*/
interface Section06Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section06PrizePoolPricing({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: Section06Props) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;

  const [entryType, setEntryType] = useState<'Free' | 'Paid'>('Free');
  const [entryFee, setEntryFee] = useState('0');
  const [prizePool, setPrizePool] = useState('0');
  const [reward1, setReward1] = useState('0');
  const [reward2, setReward2] = useState('0');
  const [reward3, setReward3] = useState('0');
  const [winnerPrize, setWinnerPrize] = useState('0');
  const [extraSplits, setExtraSplits] = useState<ExtraRewardSplit[]>([]);
  const [payInstr, setPayInstr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeTour) return;
    setEntryType(activeTour.entryType);
    setEntryFee(String(activeTour.entryFee));
    setPrizePool(String(activeTour.prizePool));
    setReward1(String(activeTour.prizeDistribution?.first ?? 0));
    setReward2(String(activeTour.prizeDistribution?.second ?? 0));
    setReward3(String(activeTour.prizeDistribution?.third ?? 0));
    setWinnerPrize(String(activeTour.winnerPrize ?? activeTour.prizeDistribution?.winnerPrize ?? 0));
    setExtraSplits(
      Array.isArray(activeTour.prizeDistribution?.extra)
        ? activeTour.prizeDistribution.extra.map((x) => ({ ...x }))
        : []
    );
    setPayInstr(activeTour.paymentInstructions || '');
  }, [activeTour]);

  if (!activeTour) {
    return (
      <p className="text-xs text-slate-400">
        Create a tournament in Section 03 first to configure entry fees and prize pool distributions.
      </p>
    );
  }

  const extraSum = extraSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
  const distributionSum =
    (Number(reward1) || 0) +
    (Number(reward2) || 0) +
    (Number(reward3) || 0) +
    (Number(winnerPrize) || 0) +
    extraSum;
  const poolNum = Number(prizePool) || 0;
  const mismatch = poolNum - distributionSum;

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedExtra = extraSplits
        .map((x) => ({ label: x.label.trim(), amount: Math.max(0, Number(x.amount) || 0) }))
        .filter((x) => x.label.length > 0 && x.amount > 0);
      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${activeTour.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            entryType,
            entryFee: entryType === 'Paid' ? Math.max(0, Number(entryFee) || 0) : 0,
            prizePool: Math.max(0, Number(prizePool) || 0),
            prizeDistribution: {
              first: Math.max(0, Number(reward1) || 0),
              second: Math.max(0, Number(reward2) || 0),
              third: Math.max(0, Number(reward3) || 0),
              winnerPrize: Math.max(0, Number(winnerPrize) || 0),
              mvp: Math.max(0, Number(activeTour.prizeDistribution?.mvp || 0)),
              extra: cleanedExtra,
            },
            winnerPrize: Math.max(0, Number(winnerPrize) || 0),
            paymentInstructions: payInstr.trim(),
          }),
        }
      );
      onNotify(`Live pricing & prize pool updated for "${res.tournament.title}".`);
    } catch (e) {
      onError(e, 'Failed to save pricing & prize pool.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSavePricing} className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#06070B] p-4">
        <div className="flex items-center gap-2.5">
          <Coins className="h-4 w-4 text-[#00D4FF] shrink-0" />
          <span className="font-semibold text-white">Select Tournament Pricing Ledger</span>
        </div>
        <select
          value={activeTour.id}
          onChange={(e) => onSelectTourId(e.target.value)}
          className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
        >
          {data.tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.mode} · {t.entryType === 'Free' ? 'Free' : formatINR(t.entryFee)})
            </option>
          ))}
        </select>
      </div>

      {/* Entry Fee & Total Prize Pool */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-white/[0.08] bg-[#06070B] p-5">
        <div>
          <label className="block text-slate-400 mb-1">Entry Type</label>
          <select
            value={entryType}
            onChange={(e) => setEntryType(e.target.value as 'Free' | 'Paid')}
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          >
            <option value="Free">Free Tournament</option>
            <option value="Paid">Paid Tournament</option>
          </select>
        </div>

        <div>
          <label className="block text-slate-400 mb-1">
            {activeTour.mode} Entry Fee (₹)
          </label>
          <input
            type="number"
            min={0}
            disabled={entryType === 'Free'}
            value={entryType === 'Free' ? '0' : entryFee}
            onChange={(e) => setEntryFee(e.target.value)}
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white disabled:opacity-40"
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Total Prize Pool (₹)</label>
          <input
            type="number"
            min={0}
            value={prizePool}
            onChange={(e) => setPrizePool(e.target.value)}
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono font-bold text-emerald-400"
          />
        </div>

        <div className="flex flex-col justify-center rounded border border-white/[0.06] bg-[#0D1017] px-3.5 py-2">
          <span className="text-slate-400">Allocated Total</span>
          <span className="font-mono text-sm font-bold text-white tabular-nums">
            {formatINR(distributionSum)}
          </span>
          {mismatch !== 0 ? (
            <span className="text-[11px] text-amber-300 flex items-center gap-1 mt-0.5">
              <AlertTriangle className="h-3 w-3" />
              <span>Diff: {formatINR(mismatch)}</span>
            </span>
          ) : (
            <span className="text-[11px] text-emerald-400">Matches Total Prize Pool</span>
          )}
        </div>
      </div>

      {/* Winner & MVP Distribution */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-white">Prize Distribution Breakdown</h4>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const nextIdx = 4 + extraSplits.length;
                const suffix = nextIdx === 4 ? '4th' : nextIdx === 5 ? '5th' : `${nextIdx}th`;
                setExtraSplits((prev) => [...prev, { label: `${suffix} Place Winner`, amount: 0 }]);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded transition-colors"
            >
              <Plus className="h-3 w-3" />
              <span>Add Prize Slot (#{4 + extraSplits.length})</span>
            </button>
            {extraSplits.length < 2 && (
              <button
                type="button"
                onClick={() => {
                  const cur = [...extraSplits];
                  if (!cur.some((x) => x.label.includes('4th'))) cur.push({ label: '4th Place Winner', amount: 0 });
                  if (!cur.some((x) => x.label.includes('5th'))) cur.push({ label: '5th Place Winner', amount: 0 });
                  setExtraSplits(cur);
                }}
                className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
              >
                + Up to 5th Place
              </button>
            )}
            {extraSplits.length < 7 && (
              <button
                type="button"
                onClick={() => {
                  const cur = [...extraSplits];
                  for (let i = cur.length + 4; i <= 10; i++) {
                    const s = i === 4 ? '4th' : i === 5 ? '5th' : `${i}th`;
                    cur.push({ label: `${s} Place Winner`, amount: 0 });
                  }
                  setExtraSplits(cur);
                }}
                className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
              >
                + Up to 10th Place
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-slate-400 mb-1">1st Place Winner (₹)</label>
            <input
              type="number"
              min={0}
              value={reward1}
              onChange={(e) => setReward1(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">2nd Place Winner (₹)</label>
            <input
              type="number"
              min={0}
              value={reward2}
              onChange={(e) => setReward2(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">3rd Place Winner (₹)</label>
            <input
              type="number"
              min={0}
              value={reward3}
              onChange={(e) => setReward3(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Winner Prize (₹)</label>
            <input
              type="number"
              min={0}
              value={winnerPrize}
              onChange={(e) => setWinnerPrize(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
            />
            <p className="text-[10px] text-slate-400 mt-0.5">Configures primary tournament &amp; Head-to-Head winner payout.</p>
          </div>
          {Number(activeTour.prizeDistribution?.mvp || 0) > 0 && (
            <div>
              <label className="block text-purple-400 mb-1">Legacy MVP Bonus (Read-Only)</label>
              <input
                type="number"
                disabled
                value={activeTour.prizeDistribution?.mvp || 0}
                className="w-full rounded border border-purple-500/30 bg-[#0D1017] px-3 py-2 font-mono text-purple-300 opacity-80 cursor-not-allowed"
              />
              <p className="text-[10px] text-purple-400/80 mt-0.5">Historical MVP bonus preserved separately.</p>
            </div>
          )}
        </div>

        {extraSplits.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <p className="text-slate-400 font-medium">Extra / Custom Reward Splits</p>
            {extraSplits.map((split, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={split.label}
                  onChange={(e) =>
                    setExtraSplits((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                    )
                  }
                  placeholder="Reward Title (e.g. Most Kills Bonus / 4th Place)"
                  className="flex-1 min-w-[180px] rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={split.amount}
                  onChange={(e) =>
                    setExtraSplits((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, amount: Number(e.target.value) } : item
                      )
                    )
                  }
                  placeholder="Amount (₹)"
                  className="w-32 rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    setExtraSplits((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-1.5 text-slate-400 hover:text-red-400 border border-white/15 rounded"
                  aria-label="Remove extra reward"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-slate-400 mb-1">Payment Instructions Shown to Squads</label>
          <input
            type="text"
            value={payInstr}
            onChange={(e) => setPayInstr(e.target.value)}
            placeholder="e.g. Pay via UPI QR or Arena Wallet and submit your 12-digit UTR..."
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-60"
          >
            {saving ? 'Syncing...' : 'Save Pricing & Sync Live'}
          </button>
        </div>
      </div>
    </form>
  );
}
