import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import type { VerificationTimerStatus } from '../types';

interface VerificationCountdownProps {
  verificationStartedAt?: string | null;
  verificationDeadlineAt?: string | null;
  verificationExpiredAt?: string | null;
  verificationTimerStatus?: VerificationTimerStatus;
  variant?: 'compact' | 'detailed';
}

function formatHms(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VerificationCountdown({
  verificationStartedAt,
  verificationDeadlineAt,
  verificationExpiredAt,
  verificationTimerStatus,
  variant = 'compact',
}: VerificationCountdownProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (verificationTimerStatus === 'VERIFIED' || verificationTimerStatus === 'REJECTED') {
      return;
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [verificationTimerStatus]);

  if (verificationTimerStatus === 'VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        <span>SLA: VERIFIED</span>
      </span>
    );
  }

  if (verificationTimerStatus === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-red-500/35 bg-red-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-300">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-400" />
        <span>SLA: REJECTED</span>
      </span>
    );
  }

  const deadlineMs = verificationDeadlineAt ? Date.parse(verificationDeadlineAt) : NaN;
  const remainingMs = Number.isNaN(deadlineMs) ? 0 : deadlineMs - nowMs;
  const isExpired =
    verificationTimerStatus === 'EXPIRED' ||
    Boolean(verificationExpiredAt) ||
    (!Number.isNaN(deadlineMs) && remainingMs <= 0);
  const isUrgent = !isExpired && remainingMs > 0 && remainingMs <= 4 * 3600_000;

  if (isExpired) {
    return (
      <div
        className={`rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200 ${
          variant === 'compact' ? 'inline-flex items-center gap-1.5' : 'space-y-0.5'
        }`}
      >
        <div className="inline-flex items-center gap-1.5 font-mono font-bold text-red-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400" />
          <span>VERIFICATION SLA EXPIRED (24h+)</span>
        </div>
        {variant === 'detailed' && (
          <p className="text-[11px] text-red-100/80">
            Payment proof &amp; registration data safely preserved. Admin review required (+24h extend or resolve).
          </p>
        )}
      </div>
    );
  }

  if (!verificationDeadlineAt && !verificationStartedAt) {
    return null;
  }

  return (
    <div
      className={`rounded border px-2.5 py-1.5 font-mono text-[11px] tabular-nums ${
        isUrgent
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
          : 'border-[#00D4FF]/35 bg-[#00D4FF]/10 text-[#00D4FF]'
      } ${variant === 'compact' ? 'inline-flex items-center gap-1.5' : 'space-y-0.5'}`}
    >
      <div className="inline-flex items-center gap-1.5 font-bold">
        <Clock className={`h-3.5 w-3.5 shrink-0 ${isUrgent ? 'text-amber-300' : 'text-[#00D4FF]'}`} />
        <span>
          {isUrgent ? 'URGENT REVIEW SLA' : '24H REVIEW SLA'}: {formatHms(remainingMs)}
        </span>
      </div>
      {variant === 'detailed' && verificationDeadlineAt && (
        <p className="font-sans text-[11px] text-slate-300">
          Verification window ends {new Date(verificationDeadlineAt).toLocaleString()} (Proof &amp; data preserved if delayed)
        </p>
      )}
    </div>
  );
}
