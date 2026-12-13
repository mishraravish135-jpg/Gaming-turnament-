import React from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { auth } from '../../lib/firebase';
import type { User } from '../../types';

interface SocialAccountLinkingPanelProps {
  user?: User | null;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
  onRefreshUser?: () => Promise<void>;
}

export function SocialAccountLinkingPanel({ user }: SocialAccountLinkingPanelProps) {
  const googleProvider = auth.currentUser?.providerData?.find(
    (p) => p.providerId === 'google.com'
  );
  const connectedEmail = googleProvider?.email || user?.email || auth.currentUser?.email || null;

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#00D4FF]">
            <ShieldCheck className="h-4 w-4" />
            <span>ACCOUNT SETTINGS · GOOGLE AUTHENTICATION</span>
          </div>
          <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white">
            Connected Google Account
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Your permanent BOOYAH ARENA Player UID, Winning Wallet, Bonus Points, and Match History stay linked to this Google account and remain signed in automatically across visits.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded font-mono text-[10px] font-bold uppercase border bg-emerald-500/15 text-emerald-300 border-emerald-500/35">
          Google Connected
        </span>
      </div>

      {user && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-white/[0.08] bg-[#06070B] p-3 text-xs">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Permanent Player ID</p>
            <p className="font-mono font-bold text-white mt-0.5">{user.booyahId}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Free Fire UID</p>
            <p className="font-mono font-bold text-[#00D4FF] mt-0.5">{user.ffUid}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Winning Amount</p>
            <p className="font-mono font-bold text-emerald-400 mt-0.5">
              ₹{Number(user.walletBalance || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Bonus Points</p>
            <p className="font-mono font-bold text-amber-300 mt-0.5">
              {Number(user.pointsBalance || 0).toLocaleString('en-IN')} PTS
            </p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Google</h3>
            <p className="text-[11px] text-slate-400">
              {connectedEmail || 'Authenticated via Firebase Google Sign-In'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
          <CheckCircle2 className="h-4 w-4" />
          <span>Active Persistent Login</span>
        </span>
      </div>
    </section>
  );
}
