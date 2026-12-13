import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Check, Copy, Printer, X } from 'lucide-react';
import { formatINR } from '../lib/api';

interface CertificateModalProps {
  open: boolean;
  onClose: () => void;
  tournamentTitle: string;
  tournamentId: string;
  winnerName: string;
  captainIgn: string;
  rankLabel: string;
  totalPoints: number;
  totalKills: number;
  prizeAmount: number;
}

export function CertificateModal({
  open,
  onClose,
  tournamentTitle,
  tournamentId,
  winnerName,
  captainIgn,
  rankLabel,
  totalPoints,
  totalKills,
  prizeAmount,
}: CertificateModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const shareUrl = `${window.location.origin}/?t=${tournamentId}&cert=${encodeURIComponent(winnerName)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#090B11] p-4 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-white/[0.08]">
          <span className="text-sm font-semibold text-white">Verified Winner Certificate</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Winner Certificate"
            className="p-1.5 text-slate-400 hover:text-white rounded border border-white/10 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Certificate Frame */}
        <div className="mt-4 sm:mt-5 relative overflow-hidden rounded-lg border border-[#00D4FF]/30 bg-gradient-to-br from-[#0E1320] via-[#090B11] to-[#170F26] p-5 sm:p-8 text-center">
          <div className="mx-auto mb-3 sm:mb-4 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10">
            <Award className="h-6 w-6 sm:h-7 sm:w-7 text-[#00D4FF]" />
          </div>
          <p className="text-[11px] sm:text-xs font-medium tracking-widest text-[#00D4FF]">BOOYAH ARENA OFFICIAL ACHIEVEMENT</p>
          <h3 className="mt-2 font-display text-2xl sm:text-4xl font-extrabold text-white">
            {rankLabel}
          </h3>
          <p className="mt-1 text-sm text-slate-400">Awarded to</p>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#A855F7] break-words">{winnerName}</p>
          <p className="text-xs text-slate-400 mt-0.5 break-words">Captain / Player: {captainIgn}</p>

          <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-center">
            <div className="min-w-0">
              <p className="text-xs text-slate-400">Tournament</p>
              <p className="text-sm font-semibold text-white mt-0.5 truncate">{tournamentTitle}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Verified Score</p>
              <p className="text-sm font-mono font-bold text-[#00D4FF] mt-0.5">
                {totalPoints} pts · {totalKills} kills
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Prize Award</p>
              <p className="text-sm font-mono font-bold text-emerald-400 mt-0.5">
                {formatINR(prizeAmount)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white border border-white/15 rounded-md hover:border-[#00D4FF]/60 transition-colors"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Certificate Link Copied' : 'Copy Share Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
