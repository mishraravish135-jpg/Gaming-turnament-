import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutDashboard, LogOut, UserCircle, Wallet, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatINR } from '../lib/api';
import type { RefundRequest, Team, WithdrawalRequest } from '../types';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  onOpenDashboard: () => void;
}

export function ProfileModal({
  open,
  onClose,
  onOpenDashboard,
}: ProfileModalProps) {
  const { user, logout } = useAuth();
  const [teamCount, setTeamCount] = useState<number>(0);
  const [pendingFinanceCount, setPendingFinanceCount] = useState<number>(0);

  useEffect(() => {
    if (!open || !user) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    let active = true;
    apiFetch<{
      teams: Team[];
      refundRequests?: RefundRequest[];
      withdrawalRequests?: WithdrawalRequest[];
    }>('/api/player/dashboard')
      .then((res) => {
        if (!active) return;
        setTeamCount(res.teams.length);
        const pendingRefunds = (res.refundRequests || []).filter((r) => r.status === 'Pending').length;
        const pendingWithdrawals = (res.withdrawalRequests || []).filter(
          (w) => w.status === 'Pending' || w.status === 'Approved'
        ).length;
        setPendingFinanceCount(pendingRefunds + pendingWithdrawals);
      })
      .catch(() => {
        if (active) {
          setTeamCount(0);
          setPendingFinanceCount(0);
        }
      });
    return () => {
      active = false;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, user, onClose]);

  if (!open || !user) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-[#A855F7]/45 bg-[#0B0D14] p-4 sm:p-6 shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Profile Modal"
          className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-md border border-white/10"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3.5 mb-5">
          <div className="h-12 w-12 rounded-xl overflow-hidden border border-[#A855F7]/40 bg-[#A855F7]/15 flex items-center justify-center shrink-0">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.ign}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <UserCircle className="h-7 w-7 text-[#A855F7]" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-2xl font-bold text-white uppercase truncate">
              {user.ign}
            </h3>
            <p className="text-xs text-[#A855F7] truncate">{user.email}</p>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              {user.booyahId} · UID {user.ffUid || 'Pending'}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 mb-5 text-xs">
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] px-4 py-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-300">
              <Wallet className="h-4 w-4 text-emerald-400" />
              <span>Wallet Balance</span>
            </span>
            <span className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
              {formatINR(user.walletBalance)}
            </span>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] px-4 py-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-300">
              <Users className="h-4 w-4 text-[#00D4FF]" />
              <span>Registered Teams</span>
            </span>
            <span className="font-mono text-sm font-bold text-[#00D4FF] tabular-nums">
              {teamCount} {teamCount === 1 ? 'Squad' : 'Squads'}
            </span>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] px-4 py-3 flex items-center justify-between">
            <span className="text-slate-400">Rank &amp; Career Stats</span>
            <span className="font-mono text-white tabular-nums">
              {user.rankLevel} · {user.stats.wins} Wins · {user.stats.kills} Kills
            </span>
          </div>

          {pendingFinanceCount > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-center justify-between text-amber-200">
              <span>Pending Refund / Withdrawal</span>
              <span className="font-mono font-bold tabular-nums">{pendingFinanceCount}</span>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDashboard();
            }}
            className="w-full py-2.5 px-4 flex items-center justify-center gap-2 rounded-xl bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Open Player Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              logout();
              onClose();
            }}
            className="w-full py-2.5 px-4 flex items-center justify-center gap-2 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/40 text-red-300 text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
