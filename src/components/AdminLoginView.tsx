import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAdminAuth } from '../admin-portal/AdminAuthContext';
import {
  AUTHORIZED_OWNER_EMAIL,
  firebaseOwnerGoogleSignIn,
  isInsideIframe,
  mapFirebaseAuthError,
  RedirectStartedError,
} from '../lib/firebase';

interface AdminLoginViewProps {
  accessDenied?: boolean;
  onAuthenticated: () => void;
  onReturnHome: () => void;
}

export function AdminLoginView({ accessDenied = false, onAuthenticated, onReturnHome }: AdminLoginViewProps) {
  const {
    admin,
    adminConfigured,
    setupSecretConfigured,
    redirectResolving,
    rejectedNonAdminEmail,
    pendingOwnerSetupToken,
    redirectFeedback,
    clearRedirectFeedback,
    firebaseStatus,
    refreshFirebaseStatus,
    clearRejectedNonAdmin,
    adminLoginWithEmailPassword,
    adminLoginWithOwnerGoogle,
    adminLoginWithOwnerRedirect,
    verifyOwnerSetupRedirect,
    adminSetupInitial,
  } = useAdminAuth();

  // Primary Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-Time Setup state
  const [setupDisplayName, setSetupDisplayName] = useState('ARENA_OWNER');
  const [setupEmail, setSetupEmail] = useState(AUTHORIZED_OWNER_EMAIL);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [showSetupConfirmPassword, setShowSetupConfirmPassword] = useState(false);
  const [setupSecret, setSetupSecret] = useState('');
  const [showSecretInput, setShowSecretInput] = useState(false);

  const [ownerVerifiedToken, setOwnerVerifiedToken] = useState<string | null>(null);
  const [ownerVerifiedEmail, setOwnerVerifiedEmail] = useState<string | null>(null);
  const [showRestrictedSetup, setShowRestrictedSetup] = useState(!adminConfigured);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [popupBlockedContext, setPopupBlockedContext] = useState<
    'admin_login' | 'owner_verify_setup' | null
  >(null);

  // Automatically keep setup open if admin is not configured yet
  useEffect(() => {
    if (!adminConfigured) {
      setShowRestrictedSetup(true);
    }
  }, [adminConfigured]);

  // Sync post-redirect Owner setup verification or error feedback cleanly
  useEffect(() => {
    if (pendingOwnerSetupToken) {
      setOwnerVerifiedToken(pendingOwnerSetupToken.idToken);
      setOwnerVerifiedEmail(pendingOwnerSetupToken.email);
      setShowRestrictedSetup(true);
      setSetupEmail(pendingOwnerSetupToken.email);
      setEmail((prev) => prev || pendingOwnerSetupToken.email);
    }
  }, [pendingOwnerSetupToken]);

  useEffect(() => {
    if (!redirectFeedback) return;
    if (redirectFeedback.target === 'admin_login' || redirectFeedback.target === 'owner_verify_setup') {
      if (redirectFeedback.type === 'error') {
        setError(redirectFeedback.message);
      } else {
        setNotice(redirectFeedback.message);
      }
      clearRedirectFeedback();
    }
  }, [redirectFeedback, clearRedirectFeedback]);

  // If Google Redirect just completed an Owner Admin login, automatically enter Admin Panel
  useEffect(() => {
    if (admin && !redirectResolving) {
      const t = window.setTimeout(() => {
        onAuthenticated();
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, [admin, redirectResolving, onAuthenticated]);

  // Strict Player Isolation: Never allow an active Player session to access Admin Login or Dashboard privileges
  if (rejectedNonAdminEmail) {
    return (
      <div className="mx-auto max-w-lg px-4 sm:px-6 py-12 sm:py-20">
        <div className="rounded-xl border border-red-500/45 bg-[#0D1017] p-5 sm:p-8 text-center space-y-4">
          <Lock className="h-10 w-10 text-red-400 mx-auto" />
          <div className="rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs font-mono font-bold tracking-wide text-red-200">
            ACCESS DENIED – ADMIN AUTHORIZATION REQUIRED.
          </div>
          <h1 className="font-display text-3xl font-bold text-white">
            Admin Access Restricted
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            The account <span className="font-semibold text-[#00D4FF]">{rejectedNonAdminEmail}</span> does not hold authorized Admin privileges. Normal players cannot access the Admin Dashboard.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onReturnHome}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#171C28] hover:bg-[#1F2636] rounded-md border border-white/10 transition-colors"
            >
              Return to Arena
            </button>
            <button
              type="button"
              onClick={() => void clearRejectedNonAdmin()}
              className="px-4 py-2 text-xs font-semibold text-red-300 border border-red-500/30 hover:bg-red-500/10 rounded-md transition-colors"
            >
              Sign Out Session
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (admin) {
    return (
      <div className="mx-auto max-w-lg px-4 sm:px-6 py-12 sm:py-20">
        <div className="rounded-xl border border-emerald-500/35 bg-[#0D1017] p-5 sm:p-8 text-center space-y-4">
          <ShieldCheck className="h-10 w-10 text-emerald-400 mx-auto" />
          <h1 className="font-display text-3xl font-bold text-white">
            Administrator Verified
          </h1>
          <p className="text-xs text-slate-300 break-words">
            Active Admin session verified for <span className="font-mono text-[#00D4FF] break-all">{admin.email}</span>.
          </p>
          <button
            type="button"
            onClick={onAuthenticated}
            className="px-4 py-2 text-xs font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md transition-colors shadow-lg shadow-[#A855F7]/25"
          >
            Enter Admin Dashboard
          </button>
        </div>
      </div>
    );
  }

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setNotice(null);
    setPopupBlockedContext(null);

    // If initial admin is not configured yet, direct the user straight to First-Time Setup
    if (!adminConfigured) {
      setShowRestrictedSetup(true);
      setError(
        'Initial Admin Account is not configured yet. Complete First-Time Owner Setup below to initialize your credentials.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await adminLoginWithEmailPassword(email.trim(), password);
      onAuthenticated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Incorrect administrator email or password.';
      if (msg.includes('Initial Admin Account not configured') || msg.includes('INITIAL_ADMIN_NOT_CONFIGURED')) {
        setShowRestrictedSetup(true);
      }
      setError(msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOwnerGoogleVerify = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setNotice(null);
    setPopupBlockedContext(null);
    setSubmitting(true);
    try {
      const cred = await firebaseOwnerGoogleSignIn({
        allowReuseCurrentUser: true,
        fallbackToRedirectIfTopLevel: true,
        intent: 'owner_verify_setup',
      });
      setOwnerVerifiedToken(cred.idToken);
      setOwnerVerifiedEmail(cred.email);
      setSetupEmail(cred.email);
      setEmail((prev) => prev || cred.email);
      setNotice(`Project Owner identity verified via Google (${cred.email}). Set your Admin credentials below.`);
    } catch (err) {
      if (err instanceof RedirectStartedError) {
        setNotice('Redirecting to Google Sign-In...');
        return;
      }
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-blocked') {
        setPopupBlockedContext('owner_verify_setup');
      }
      setError(mapFirebaseAuthError(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setNotice(null);

    const cleanEmail = setupEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please provide a valid Administrator Email address.');
      return;
    }

    if (cleanEmail !== AUTHORIZED_OWNER_EMAIL && !ownerVerifiedToken && !setupSecret.trim()) {
      setError(`Only the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}) can initialize the primary Admin account.`);
      return;
    }

    if (setupPassword.length < 10) {
      setError('Admin password must be at least 10 characters long.');
      return;
    }
    if (!/[A-Z]/.test(setupPassword) || !/[a-z]/.test(setupPassword) || !/[0-9]/.test(setupPassword)) {
      setError('Admin password must contain uppercase, lowercase, and numeric characters.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setError('Passwords do not match. Please verify both password fields.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await adminSetupInitial({
        adminEmail: cleanEmail,
        adminPassword: setupPassword,
        displayName: setupDisplayName.trim() || 'ARENA_OWNER',
        ownerFirebaseIdToken: ownerVerifiedToken || undefined,
        setupSecret: setupSecret.trim() || undefined,
      });
      if (res.firebaseWarning) {
        setNotice(res.firebaseWarning);
      }
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial Admin configuration failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOwnerFirebaseLogin = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setNotice(null);
    setPopupBlockedContext(null);
    setSubmitting(true);
    try {
      const loggedIn = await adminLoginWithOwnerGoogle();
      if (loggedIn) {
        onAuthenticated();
      } else {
        setNotice('Redirecting to Google Sign-In...');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-blocked') {
        setPopupBlockedContext('admin_login');
      }
      setError(err instanceof Error ? err.message : 'Owner verification failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRedirectFallback = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setNotice('Starting Google Redirect Sign-In...');
    setSubmitting(true);
    try {
      if (popupBlockedContext === 'owner_verify_setup') {
        await verifyOwnerSetupRedirect();
      } else {
        await adminLoginWithOwnerRedirect();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate Google Redirect Sign-In.');
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Password requirements calculation for setup UI
  const hasLength = setupPassword.length >= 10;
  const hasUpper = /[A-Z]/.test(setupPassword);
  const hasLower = /[a-z]/.test(setupPassword);
  const hasNumber = /[0-9]/.test(setupPassword);
  const passwordsMatch = setupPassword.length > 0 && setupPassword === setupConfirmPassword;

  return (
    <div className="mx-auto max-w-xl px-4 sm:px-6 py-8 sm:py-14">
      <button
        type="button"
        onClick={onReturnHome}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white mb-5 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Arena</span>
      </button>

      <div className="rounded-2xl border border-[#A855F7]/35 bg-[#0D1017] p-5 sm:p-7 shadow-2xl space-y-5 sm:space-y-6">
        {accessDenied && (
          <div className="rounded-lg border border-red-500/45 bg-red-500/15 px-4 py-3 text-xs font-mono font-bold tracking-wide text-red-200">
            ACCESS DENIED – ADMIN AUTHORIZATION REQUIRED.
          </div>
        )}

        <div className="flex items-start gap-3.5 pb-5 border-b border-white/[0.08]">
          <div className="h-11 w-11 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/15 flex items-center justify-center text-[#A855F7] shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A855F7]">
              Restricted Security Zone
            </p>
            <h1 className="font-display text-3xl font-extrabold text-white mt-0.5">
              Admin Login
            </h1>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Authorized administrators only. Authenticate with your dedicated Admin credentials or verified Firebase Project Owner identity.
            </p>
          </div>
        </div>

        {redirectResolving && (
          <div className="rounded-lg border border-[#00D4FF]/35 bg-[#00D4FF]/10 px-4 py-3 text-xs text-[#00D4FF] flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>Checking Google redirect sign-in session...</span>
          </div>
        )}

        {(firebaseStatus.status === 'offline' || firebaseStatus.status === 'error') && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{firebaseStatus.message}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshFirebaseStatus()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-100 hover:underline shrink-0"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {!adminConfigured && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-amber-300 flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Initial Admin Account Not Configured Yet</span>
              </p>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/30">
                Setup Required
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Use the <span className="font-semibold text-white">First-Time Owner Setup</span> section below to configure your dedicated Admin Email &amp; Password for <span className="font-mono text-[#00D4FF]">{AUTHORIZED_OWNER_EMAIL}</span>, or sign in directly with Firebase Owner Google Sign-In.
            </p>
            <button
              type="button"
              onClick={() => setShowRestrictedSetup(true)}
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] font-bold text-[11px] transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Open First-Time Owner Setup</span>
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300 leading-relaxed space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-red-400 hover:text-white p-0.5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {popupBlockedContext && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleRedirectFallback()}
                  className="px-3 py-1.5 rounded bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] font-bold text-[11px] disabled:opacity-60 transition-colors"
                >
                  Use Google Redirect Sign-In
                </button>
                {isInsideIframe() && (
                  <a
                    href="/admin-login"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white font-semibold text-[11px] transition-colors border border-white/15"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open in Full Browser Tab</span>
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {notice && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 leading-relaxed flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="text-emerald-400 hover:text-white p-0.5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Primary Admin Login Form */}
        <form onSubmit={handleAdminSignIn} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs font-medium text-slate-300 mb-1">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. mishraravish135@gmail.com"
              className="w-full rounded-md border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#A855F7] focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs font-medium text-slate-300 mb-1">
              Admin Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full rounded-md border border-white/15 bg-[#06070B] pl-3.5 pr-10 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#A855F7] focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-xs font-bold uppercase tracking-wider text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md transition-colors disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-[#A855F7]/25"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Verifying Credentials...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Login</span>
              </>
            )}
          </button>
        </form>

        {/* Secondary Firebase Owner Verification */}
        <div className="pt-4 border-t border-white/[0.08] space-y-3">
          <button
            type="button"
            disabled={submitting || redirectResolving}
            onClick={handleOwnerFirebaseLogin}
            className="w-full py-2.5 px-4 text-xs font-semibold text-slate-200 border border-white/15 bg-[#06070B] hover:border-[#00D4FF]/60 hover:text-white rounded-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {submitting ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crown className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{submitting ? 'Verifying Firebase Owner...' : 'Verified Project Owner Firebase Sign-In'}</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px]">
            <button
              type="button"
              disabled={submitting || redirectResolving}
              onClick={() => void adminLoginWithOwnerRedirect().catch((err) => setError(err instanceof Error ? err.message : 'Redirect failed.'))}
              className="text-slate-400 hover:text-[#00D4FF] underline transition-colors"
            >
              Sign in via Google Redirect
            </button>
            {isInsideIframe() && (
              <a
                href="/admin-login"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-400 hover:text-[#00D4FF] underline transition-colors"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open in Full Tab</span>
              </a>
            )}
          </div>

          {/* First-Time Owner Setup Toggle */}
          {!adminConfigured && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setShowRestrictedSetup((prev) => !prev)}
                className="text-xs font-mono font-semibold text-[#00D4FF] hover:text-[#38BDF8] underline transition-colors"
              >
                {showRestrictedSetup
                  ? '▲ Hide First-Time Owner Setup'
                  : '▼ First-Time Project Owner? Configure Dedicated Admin Password'}
              </button>
            </div>
          )}

          {/* First-Time Owner Setup Panel */}
          {!adminConfigured && showRestrictedSetup && (
            <div className="rounded-xl border border-[#00D4FF]/40 bg-[#06070B] p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>First-Time Project Owner Setup</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Authorized Owner: <span className="font-mono text-[#00D4FF] font-semibold">{AUTHORIZED_OWNER_EMAIL}</span>
                  </p>
                </div>
                {ownerVerifiedEmail && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30 shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Google Verified</span>
                  </span>
                )}
              </div>

              {/* Owner Verification Helper */}
              {!ownerVerifiedToken ? (
                <div className="rounded-lg border border-white/10 bg-[#0D1017] p-3 space-y-2">
                  <p className="text-[11px] text-slate-300">
                    Optionally verify ownership via Google Sign-In, or proceed directly using your authorized owner email below:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting || redirectResolving}
                      onClick={handleOwnerGoogleVerify}
                      className="py-1.5 px-3 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors disabled:opacity-60 flex items-center gap-1.5"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      <span>Verify via Google</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting || redirectResolving}
                      onClick={() => void verifyOwnerSetupRedirect()}
                      className="py-1.5 px-3 text-xs font-medium text-slate-300 border border-white/15 bg-[#171C28] hover:bg-[#1F2636] rounded-md transition-colors"
                    >
                      Google Redirect
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Project Owner verified via Google (<span className="font-mono font-semibold">{ownerVerifiedEmail}</span>).</span>
                </div>
              )}

              {/* Dedicated Owner Credentials Form — ALWAYS visible & functional */}
              <form onSubmit={handleInitialSetup} className="space-y-3.5">
                <div>
                  <label htmlFor="setup-display-name" className="block text-xs text-slate-300 mb-1">
                    Admin Display Name
                  </label>
                  <input
                    id="setup-display-name"
                    type="text"
                    required
                    value={setupDisplayName}
                    onChange={(e) => setSetupDisplayName(e.target.value)}
                    placeholder="e.g. ARENA_OWNER"
                    className="w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label htmlFor="setup-admin-email" className="block text-xs text-slate-300 mb-1">
                    Authorized Owner Email
                  </label>
                  <input
                    id="setup-admin-email"
                    type="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="e.g. mishraravish135@gmail.com"
                    className="w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none transition-colors"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Must match the authorized project owner email ({AUTHORIZED_OWNER_EMAIL}).
                  </p>
                </div>

                <div>
                  <label htmlFor="setup-admin-password" className="block text-xs text-slate-300 mb-1">
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      id="setup-admin-password"
                      type={showSetupPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Minimum 10 characters (upper, lower, number)"
                      className="w-full rounded-md border border-white/15 bg-[#0D1017] pl-3 pr-10 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupPassword((prev) => !prev)}
                      aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                    >
                      {showSetupPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-confirm-password" className="block text-xs text-slate-300 mb-1">
                    Confirm Admin Password
                  </label>
                  <div className="relative">
                    <input
                      id="setup-confirm-password"
                      type={showSetupConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      value={setupConfirmPassword}
                      onChange={(e) => setSetupConfirmPassword(e.target.value)}
                      placeholder="Re-enter password to confirm"
                      className="w-full rounded-md border border-white/15 bg-[#0D1017] pl-3 pr-10 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupConfirmPassword((prev) => !prev)}
                      aria-label={showSetupConfirmPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                    >
                      {showSetupConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Password strength checklist */}
                <div className="rounded-md border border-white/[0.08] bg-[#0D1017] p-2.5 space-y-1 text-[10px] font-mono">
                  <div className={`flex items-center gap-1.5 ${hasLength ? 'text-emerald-400' : 'text-slate-500'}`}>
                    <Check className="h-3 w-3" />
                    <span>At least 10 characters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasUpper && hasLower ? 'text-emerald-400' : 'text-slate-500'}`}>
                    <Check className="h-3 w-3" />
                    <span>Uppercase and lowercase letters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-emerald-400' : 'text-slate-500'}`}>
                    <Check className="h-3 w-3" />
                    <span>At least one number</span>
                  </div>
                  {setupConfirmPassword && (
                    <div className={`flex items-center gap-1.5 ${passwordsMatch ? 'text-emerald-400' : 'text-red-400'}`}>
                      <Check className="h-3 w-3" />
                      <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
                    </div>
                  )}
                </div>

                {/* Optional server setup secret toggle */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSecretInput((prev) => !prev)}
                    className="text-[11px] text-slate-400 hover:text-slate-200 underline"
                  >
                    {showSecretInput ? 'Hide Server Setup Key' : 'Have a BOOYAH_ADMIN_SETUP_SECRET key?'}
                  </button>
                  {showSecretInput && (
                    <input
                      type="password"
                      value={setupSecret}
                      onChange={(e) => setSetupSecret(e.target.value)}
                      placeholder="Enter server BOOYAH_ADMIN_SETUP_SECRET"
                      className="mt-1.5 w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                    />
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-xs font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-[#00D4FF]/25"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Configuring Owner Account...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Initialize Owner Admin Account</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          <p className="text-[11px] text-slate-500 text-center">
            Public admin registration is disabled. Normal player accounts cannot access admin routes or permissions.
          </p>
        </div>
      </div>
    </div>
  );
}
