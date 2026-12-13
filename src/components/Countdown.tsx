import { useEffect, useState } from 'react';
import { formatTimeRemaining, getSegmentedCountdown } from '../lib/api';

export function Countdown({
  targetIso,
  label,
  variant = 'inline',
}: {
  targetIso: string;
  label?: string;
  variant?: 'inline' | 'segmented';
}) {
  const [text, setText] = useState(() => formatTimeRemaining(targetIso));
  const [seg, setSeg] = useState(() => getSegmentedCountdown(targetIso));

  useEffect(() => {
    setText(formatTimeRemaining(targetIso));
    setSeg(getSegmentedCountdown(targetIso));
    const timer = setInterval(() => {
      setText(formatTimeRemaining(targetIso));
      setSeg(getSegmentedCountdown(targetIso));
    }, 1000);
    return () => clearInterval(timer);
  }, [targetIso]);

  if (variant === 'segmented') {
    const blocks = [
      { value: seg.days, unit: 'Days' },
      { value: seg.hours, unit: 'Hrs' },
      { value: seg.minutes, unit: 'Min' },
      { value: seg.seconds, unit: 'Sec' },
    ];
    return (
      <div className="space-y-1.5 w-full sm:w-auto min-w-0">
        <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
          {label || 'TOURNAMENT STARTS IN'}
        </p>
        <div className="grid grid-cols-4 gap-1.5 sm:inline-flex sm:items-center sm:gap-1.5 font-mono tabular-nums max-w-full">
          {blocks.map((b, idx) => (
            <div key={b.unit} className="flex items-center gap-1.5 min-w-0">
              <div className="w-full sm:min-w-[52px] rounded-md border border-white/10 bg-[#06070B] px-1.5 sm:px-2.5 py-1.5 text-center">
                <p className="text-sm sm:text-base font-bold text-[#00D4FF] leading-none">
                  {b.value}
                </p>
                <p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">
                  {b.unit}
                </p>
              </div>
              {idx < blocks.length - 1 && (
                <span className="hidden sm:inline text-sm font-bold text-slate-600">:</span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <span className="font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
      {label ? <span className="text-slate-500 mr-1">{label}</span> : null}
      <span className="text-[#00D4FF] font-semibold">{text}</span>
    </span>
  );
}
