import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  Gamepad2,
  Globe,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { adminApiFetch } from '../../lib/api';
import type { AdminAccountInfo, AdSenseSettings, AdSenseUnitConfig, GameModuleConfig } from '../../types';
import type { AdminOverviewData } from './adminTypes';

interface ProjectHealthCheck {
  id: string;
  label: string;
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'PENDING OWNER APPROVAL' | 'NOT CONFIGURED';
  detail: string;
}

interface ProjectHealthPayload {
  checkedAt: string;
  overallStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  checks: ProjectHealthCheck[];
}

interface SectionAdSenseManagementProps {
  data: AdminOverviewData;
  currentAdmin: AdminAccountInfo | null;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function SectionAdSenseManagement({
  data,
  currentAdmin,
  onNotify,
  onError,
}: SectionAdSenseManagementProps) {
  const isOwner = Boolean(currentAdmin?.isOwner);

  const [adsense, setAdsense] = useState<AdSenseSettings | null>(data.adsenseSettings || null);
  const [games, setGames] = useState<GameModuleConfig[]>(data.gameModules || []);
  const [health, setHealth] = useState<ProjectHealthPayload | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [publisherIdInput, setPublisherIdInput] = useState(data.adsenseSettings?.publisherId || '');
  const [savingAdsense, setSavingAdsense] = useState(false);
  const [updatingGameId, setUpdatingGameId] = useState<string | null>(null);

  useEffect(() => {
    if (data.adsenseSettings) {
      setAdsense(data.adsenseSettings);
      setPublisherIdInput(data.adsenseSettings.publisherId || '');
    }
    if (data.gameModules) {
      setGames(data.gameModules);
    }
  }, [data.adsenseSettings, data.gameModules]);

  const fetchHealth = async () => {
    setHealthLoading(true);
    try {
      const res = await adminApiFetch<ProjectHealthPayload>('/api/admin/project-health');
      setHealth(res);
    } catch (err) {
      onError(err, 'Failed to run project health check.');
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    void fetchHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveAdSensePatch = async (patch: Partial<AdSenseSettings>, successMsg: string) => {
    setSavingAdsense(true);
    try {
      const res = await adminApiFetch<{ adsenseSettings: AdSenseSettings }>('/api/admin/adsense/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setAdsense(res.adsenseSettings);
      setPublisherIdInput(res.adsenseSettings.publisherId || '');
      onNotify(successMsg);
      void fetchHealth();
    } catch (err) {
      onError(err, 'Failed to update Google AdSense settings.');
    } finally {
      setSavingAdsense(false);
    }
  };

  const handleUnitToggle = (unitId: string, field: keyof AdSenseUnitConfig, value: unknown) => {
    if (!adsense) return;
    const nextUnits = (adsense.adUnits || []).map((u) => (u.unitId === unitId ? { ...u, [field]: value } : u));
    void saveAdSensePatch({ adUnits: nextUnits }, 'Updated Google AdSense placement unit configuration.');
  };

  const handleGameStatusUpdate = async (
    gameId: string,
    status: 'active' | 'coming_soon' | 'maintenance'
  ) => {
    setUpdatingGameId(gameId);
    try {
      const res = await adminApiFetch<{ game: GameModuleConfig; games?: GameModuleConfig[] }>(
        `/api/owner/games/${encodeURIComponent(gameId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      if (Array.isArray(res.games)) {
        setGames(res.games);
      } else if (res.game) {
        setGames((prev) => prev.map((g) => (g.id === res.game.id ? res.game : g)));
      }
      onNotify(`Updated ${res.game.name} module status to ${status.toUpperCase()}.`);
      void fetchHealth();
    } catch (err) {
      onError(err, 'Failed to update game module status.');
    } finally {
      setUpdatingGameId(null);
    }
  };

  const statusColorClass = (st: ProjectHealthCheck['status']) => {
    if (st === 'HEALTHY') return 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10';
    if (st === 'CRITICAL') return 'text-rose-400 border-rose-500/30 bg-rose-500/10';
    if (st === 'WARNING' || st === 'PENDING OWNER APPROVAL') {
      return 'text-amber-400 border-amber-500/30 bg-amber-500/10';
    }
    return 'text-slate-400 border-slate-700 bg-slate-800/60';
  };

  return (
    <div className="space-y-8">
      {/* 1. FINAL PROJECT HEALTH CENTER */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#00D4FF]" />
              Project Health & Integrity Center
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Measured verification across persistence, double-entry wallets, cryptographic vault, AI control, and game partitions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchHealth()}
            disabled={healthLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            Run Live Check
          </button>
        </div>

        {health && Array.isArray(health.checks) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {health.checks.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{c.label}</span>
                  <span
                    className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${statusColorClass(
                      c.status
                    )}`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{c.detail}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-4 text-xs text-slate-400">
            Loading live system diagnostics...
          </div>
        )}
      </div>

      {/* 2. GOOGLE ADSENSE MANAGEMENT (OWNER PROTECTED + SANDBOX PREVIEW) */}
      <div className="border-t border-white/[0.08] pt-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Globe className="h-4 w-4 text-amber-400" />
              Google AdSense Management (Owner Protected)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Official AdSense code configuration and responsive placements. Ads remain strictly disabled on Wallet, Payments, Withdrawals, and Security screens.
            </p>
          </div>
          {!isOwner && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-rose-400 border border-rose-500/30 bg-rose-500/10 rounded px-2.5 py-1">
              <Lock className="h-3 w-3" /> Owner Verification Required to Edit
            </span>
          )}
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Official Google AdSense Publisher ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={publisherIdInput}
                  onChange={(e) => setPublisherIdInput(e.target.value)}
                  disabled={!isOwner || savingAdsense}
                  placeholder="ca-pub-1234567890123456"
                  className="flex-1 rounded-lg border border-white/10 bg-[#070A10] px-3 py-2 text-xs font-mono text-white focus:border-[#00D4FF] focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={!isOwner || savingAdsense}
                  onClick={() =>
                    void saveAdSensePatch(
                      { publisherId: publisherIdInput.trim() },
                      'Saved Google AdSense Publisher ID.'
                    )
                  }
                  className="rounded-lg bg-[#00D4FF] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-[#33ddff] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Save Publisher ID
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-[#070A10] p-3">
              <div className="text-[11px] text-slate-400">Verification Status</div>
              <div className="text-xs font-mono font-semibold text-white mt-0.5">
                {adsense?.verificationStatus || 'Unconfigured'} ·{' '}
                {adsense?.sandboxMode ? 'Sandbox Preview' : 'Live Code Ready'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={!isOwner || savingAdsense}
              onClick={() =>
                void saveAdSensePatch(
                  { sandboxMode: !(adsense?.sandboxMode ?? true) },
                  `Switched AdSense to ${!(adsense?.sandboxMode ?? true) ? 'Sandbox Preview' : 'Production Mode'}.`
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                adsense?.sandboxMode
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-slate-900 text-slate-300'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Sandbox Preview: {adsense?.sandboxMode ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              disabled={!isOwner || savingAdsense}
              onClick={() =>
                void saveAdSensePatch(
                  { enabled: !(adsense?.enabled ?? false) },
                  `AdSense placements ${!(adsense?.enabled ?? false) ? 'Enabled' : 'Disabled'}.`
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                adsense?.enabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-slate-900 text-slate-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Master AdSense Switch: {adsense?.enabled ? 'ACTIVE' : 'PAUSED'}
            </button>

            <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Policy Guard: Excluded from Wallet, Payment, Withdrawal & Security Views
            </span>
          </div>

          {/* Ad Units Table */}
          <div className="overflow-x-auto border border-white/[0.06] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#070A10] text-slate-400 border-b border-white/[0.06]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Placement Unit</th>
                  <th className="px-3 py-2.5 font-medium">Screen Zone</th>
                  <th className="px-3 py-2.5 font-medium">Slot ID</th>
                  <th className="px-3 py-2.5 font-medium">Device Target</th>
                  <th className="px-3 py-2.5 font-medium text-right">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {(adsense?.adUnits || []).map((unit) => (
                  <tr key={unit.unitId} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-2.5 text-white font-medium">
                      {unit.name} · <span className="text-slate-400 font-normal">{unit.format}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">{unit.placement}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">{unit.slotId}</td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <MonitorSmartphone className="h-3.5 w-3.5 text-slate-400" />
                        {unit.deviceTarget}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={!isOwner || savingAdsense}
                        onClick={() => handleUnitToggle(unit.unitId, 'enabled', !unit.enabled)}
                        className={`rounded px-2.5 py-1 text-[11px] font-mono font-semibold border transition-colors ${
                          unit.enabled
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-white/10 bg-slate-900 text-slate-400'
                        } disabled:opacity-50`}
                      >
                        {unit.enabled ? 'ENABLED' : 'OFF'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. MULTI-GAME ARCHITECTURE & ISOLATED LEDGERS */}
      <div className="border-t border-white/[0.08] pt-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Gamepad2 className="h-4 w-4 text-[#A855F7]" />
            Multi-Game Title Architecture & Ledger Isolation
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Free Fire MAX operates as the active launch title. BGMI and CODM maintain isolated financial keys and activate strictly on explicit Project Owner approval.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(games || []).map((g) => (
            <div
              key={g.id}
              className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{g.name}</span>
                  <span
                    className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      g.status === 'active'
                        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                        : g.status === 'maintenance'
                        ? 'text-rose-400 border-rose-500/30 bg-rose-500/10'
                        : 'text-amber-400 border-amber-500/30 bg-amber-500/10'
                    }`}
                  >
                    {g.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {g.publisher} · {g.genre}
                </p>
                <div className="text-[11px] font-mono text-slate-300 pt-1">
                  ID Field: {g.gameIdFieldName}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Ledger Scope: {g.financialIsolationKey}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
                {g.status !== 'active' && (
                  <button
                    type="button"
                    disabled={!isOwner || updatingGameId === g.id}
                    onClick={() => void handleGameStatusUpdate(g.id, 'active')}
                    className="flex-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
                  >
                    Activate Title (Owner)
                  </button>
                )}
                {g.id !== 'freefire' && g.status === 'active' && (
                  <button
                    type="button"
                    disabled={!isOwner || updatingGameId === g.id}
                    onClick={() => void handleGameStatusUpdate(g.id, 'coming_soon')}
                    className="flex-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 whitespace-nowrap"
                  >
                    Move to Staging
                  </button>
                )}
                {g.id === 'freefire' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                    <ShieldAlert className="h-3.5 w-3.5" /> Primary Launch Title Locked Active
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
