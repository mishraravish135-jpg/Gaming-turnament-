import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, ExternalLink, ShieldCheck, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AdminPWAInstallButtonProps {
  compact?: boolean;
}

const DEDICATED_ADMIN_HOST = 'https://bold-atlas-bc62s.web.app/';

function isDedicatedAdminHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host.startsWith('admin.') ||
    host === 'bold-atlas-bc62s.web.app' ||
    host === 'bold-atlas-bc62s.firebaseapp.com'
  );
}

export const AdminPWAInstallButton: React.FC<AdminPWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const currentAdminUrl = typeof window !== 'undefined' ? window.location.href : '/admin-portal/';
  const dedicatedOrigin = isDedicatedAdminHost(currentHostname);

  if (isInstalled) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      const success = await install();
      if (success) {
        return;
      }
    }
    setShowInstallModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentAdminUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard permissions blocked
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstall()}
        title="Install BOOYAH ARENA ADMIN App"
        className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#F59E0B]/55 bg-[#D71920]/20 hover:bg-[#D71920]/35 text-xs font-bold text-[#FDE68A] transition-colors whitespace-nowrap shrink-0 shadow-sm"
      >
        <Download className="h-3.5 w-3.5 text-[#F59E0B] shrink-0" />
        <span className={compact ? 'sm:hidden' : 'hidden'}>Install App</span>
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Install Admin App' : 'Download / Install Admin'}
        </span>
      </button>

      {showInstallModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => setShowInstallModal(false)}
          >
            <div
              className="w-full max-w-md rounded-xl border border-[#F59E0B]/35 bg-[#0B0B0F] p-5 shadow-2xl space-y-4 text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-md bg-[#D71920]/20 border border-[#D71920]/60 flex items-center justify-center">
                    <ShieldCheck className="h-4 w-4 text-[#F59E0B]" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Install BOOYAH ADMIN
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close Install Guide"
                  onClick={() => setShowInstallModal(false)}
                  className="p-1 text-slate-400 hover:text-white rounded border border-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] py-2.5 px-4 text-xs font-extrabold text-[#06070B] transition-colors shadow-md"
                >
                  <Download className="h-4 w-4" />
                  <span>Install Directly in Chrome</span>
                </button>
              )}

              <div className="rounded-lg border border-white/10 bg-[#121218] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-300">Current Admin URL</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F59E0B] hover:text-[#FDE68A]"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="font-mono text-[11px] text-slate-400 break-all">{currentAdminUrl}</p>
              </div>

              {isIOS ? (
                <div className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                  <Smartphone className="h-4 w-4 text-[#D71920] shrink-0 mt-0.5" />
                  <p>
                    1. Tap the <strong className="text-white">Share</strong> button in Safari.
                    <br />
                    2. Scroll down and tap{' '}
                    <strong className="text-[#F59E0B]">Add to Home Screen</strong>.
                    <br />
                    3. Confirm <strong className="text-white">Add</strong> to install BOOYAH ARENA
                    ADMIN as a separate app.
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                  <Smartphone className="h-4 w-4 text-[#D71920] shrink-0 mt-0.5" />
                  <p>
                    1. Open the <strong className="text-white">Chrome Menu</strong> (three vertical
                    dots at top right).
                    <br />
                    2. Tap <strong className="text-[#F59E0B]">Install app</strong> or{' '}
                    <strong className="text-[#F59E0B]">Add to Home screen</strong>.
                    <br />
                    3. Confirm to install{' '}
                    <strong className="text-white">BOOYAH ARENA ADMIN</strong> directly on your
                    device.
                  </p>
                </div>
              )}

              {!dedicatedOrigin && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-2 text-[11px] text-slate-300 leading-relaxed">
                  <p className="font-bold text-amber-300">
                    Building an Android APK or Seeing Player App Instead?
                  </p>
                  <p>
                    Android Chrome links one WebAPK per domain if you already installed the Player
                    app on <code className="text-white font-mono">{currentHostname}</code>. Use the
                    dedicated Firebase Admin domain once deployed for an independent app package:
                  </p>
                  <a
                    href={DEDICATED_ADMIN_HOST}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#F59E0B] hover:text-[#FDE68A] font-semibold"
                  >
                    <span>{DEDICATED_ADMIN_HOST}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                className="w-full rounded-lg bg-[#D71920] hover:bg-[#B9141A] border border-[#F59E0B]/40 py-2 text-xs font-bold text-white transition-colors"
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
