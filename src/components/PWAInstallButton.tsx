import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'menu';
  onActionComplete?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onActionComplete,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
      onActionComplete?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-left text-xs font-bold uppercase tracking-wider text-[#00D4FF] transition-colors"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>{isIOS ? 'Install BOOYAH on iOS' : 'Install BOOYAH ARENA App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstall()}
          title="Install BOOYAH ARENA App"
          className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md border border-[#00D4FF]/45 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-xs font-semibold text-[#00D4FF] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{isIOS ? 'Get App' : 'Install App'}</span>
        </button>
      )}

      {showIOSGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0D1017] p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#00D4FF]" />
                  <h3 className="font-display text-lg font-bold text-white">
                    Install BOOYAH ARENA
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close iOS Install Guide"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-white rounded border border-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                1. Tap the <strong className="text-white">Share</strong> button in Safari.
                <br />
                2. Scroll down and select{' '}
                <strong className="text-[#00D4FF]">Add to Home Screen</strong>.
                <br />
                3. Tap <strong className="text-white">Add</strong> to launch BOOYAH ARENA in
                standalone mode.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowIOSGuide(false);
                  onActionComplete?.();
                }}
                className="w-full rounded-lg bg-[#00D4FF] hover:bg-[#38BDF8] py-2 text-xs font-bold text-[#06070B] transition-colors"
              >
                Got It
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
