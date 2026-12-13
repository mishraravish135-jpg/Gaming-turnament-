import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isInsideIframe, PopupBlockedError } from '../lib/firebase';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
  );
}

export function AuthModal() {
  const {
    authModalOpen,
    closeAuthModal,
    loginWithGoogle,
    loginWithGoogleRedirect,
  } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!authModalOpen) return;
    setError(null);
    setPopupBlocked(false);
  }, [authModalOpen]);

  useEffect(() => {
    if (!authModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const handleGoogleSignIn = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setPopupBlocked(false);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      if (err instanceof PopupBlockedError) {
        setPopupBlocked(true);
      }
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleGoogleRedirect = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogleRedirect();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google redirect sign-in failed.');
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const inIframe = isInsideIframe();

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => (!submitting ? closeAuthModal() : undefined)}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl border border-white/10 bg-[#0D1017] p-4 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Player Sign In</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              One-tap Google sign-in. Your permanent Player UID &amp; wallet open automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (!submitting ? closeAuthModal() : undefined)}
            aria-label="Close Authentication Modal"
            className="p-1.5 text-slate-400 hover:text-white rounded-md border border-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed">
            {error}
          </div>
        )}

        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-lg border border-white/15 bg-white hover:bg-slate-100 text-xs sm:text-sm font-bold text-[#0B0D14] transition-colors disabled:opacity-60 shadow-sm"
          >
            <GoogleMark />
            <span>{submitting ? 'Signing in with Google...' : 'Continue with Google'}</span>
          </button>

          {popupBlocked && !inIframe && (
            <button
              type="button"
              onClick={handleGoogleRedirect}
              disabled={submitting}
              className="w-full py-2.5 px-3 rounded-md border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-xs font-semibold text-[#00D4FF] transition-colors"
            >
              Use Full-Page Google Redirect Instead
            </button>
          )}

          {popupBlocked && inIframe && typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-xs font-semibold text-[#00D4FF] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open App in Full Browser Tab to Complete Login</span>
            </a>
          )}

          <div className="pt-2 border-t border-white/[0.08] space-y-1.5 text-center">
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>First-time Google login creates one permanent Player UID &amp; ₹0 wallet.</span>
            </p>
            <p className="text-[11px] text-slate-500">
              Your session stays signed in across browser restarts until you log out.
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
