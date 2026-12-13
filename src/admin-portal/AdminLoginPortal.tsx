import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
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
  X,
} from 'lucide-react';
import { useAdminAuth } from './AdminAuthContext';
import { AdminPWAInstallButton } from './AdminPWAInstallButton';
import {
  AUTHORIZED_OWNER_EMAIL,
  firebaseOwnerGoogleSignIn,
  isInsideIframe,
  mapFirebaseAuthError,
  RedirectStartedError,
} from '../lib/firebase';

interface AdminLoginPortalProps {
  onAuthenticated: () => void;
}

export function AdminLoginPortal({ onAuthenticated }: AdminLoginPortalProps) {
  const {
    admin,
    adminConfigured,
    redirectResolving,
    rejectedNonAdminEmail,
    pendingOwnerSetupToken,
    redirectFeedback,
    clearRedirectFeedback,
    firebaseStatus,
    refreshFirebaseStatus,
    adminLoginWithEmailPassword,
    adminLoginWithOwnerGoogle,
    adminLoginWithOwnerRedirect,
    verifyOwnerSetupRedirect,
    adminSetupInitial,
    clearRejectedNonAdmin,
  } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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

  useEffect(() => {
    if (!adminConfigured) {
      setShowRestrictedSetup(true);
    }
  }, [adminConfigured]);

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

  useEffect(() => {
    if (admin && !redirectResolving) {
      const t = window.setTimeout(() => {
        onAuthenticated();
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [admin, redirectResolving, onAuthenticated]);

  if (rejectedNonAdminEmail) {
    return (
      <div className="min-h-screen bg-[#06070B] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg rounded-xl border border-red-500/40 bg-[#0C0F16] p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-xl border border-red-500/40 bg-red-500/10 flex items-center justify-center text-red-400">
            <Lock className="h-6 w-6" />
          </div>
          <p className="font-mono text-xs font-semibold text-red-300">
            ACCESS DENIED · ADMIN AUTHORIZATION REQUIRED
          </p>
          <h1 className="font-display text-3xl font-bold text-white">
            Unauthorized Account Detected
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            The active account (<span className="font-mono text-[#FF6B00]">{rejectedNonAdminEmail}</span>) is not registered as an authorized Owner, Admin, or Staff operator in Cloud Firestore. Player accounts can never access Admin operations.
          </p>
          <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#141925] hover:bg-[#1C2334] rounded-lg border border-white/10 transition-colors"
            >
              <span>Open Player Website</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => void clearRejectedNonAdmin()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#FF6B00] hover:bg-[#EA580C] rounded-lg transition-colors"
            >
              Sign Out &amp; Switch Admin Account
            </button>
          </div>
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

    if (!adminConfigured) {
      setShowRestrictedSetup(true);
      setError('Initial Admin Account is not configured yet. Complete First-Time Owner Setup below.');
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

  const handleOwnerGoogleLogin = async () => {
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

  const handleOwnerGoogleVerifySetup = async () => {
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
      setNotice(`Project Owner verified (${cred.email}). Complete credentials below.`);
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
      setError(`Only the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}) can initialize the Admin portal.`);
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
      setError('Passwords do not match.');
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
      if (res.firebaseWarning) setNotice(res.firebaseWarning);
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial Admin configuration failed.');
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

  const hasLength = setupPassword.length >= 10;
  const hasUpper = /[A-Z]/.test(setupPassword);
  const hasLower = /[a-z]/.test(setupPassword);
  const hasNumber = /[0-9]/.test(setupPassword);
  const passwordsMatch = setupPassword.length > 0 && setupPassword === setupConfirmPassword;

  return (
    <div className="min-h-screen bg-[#0B0B0F] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#D71920]/30 bg-[#0F0F15]">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#D71920]/20 border border-[#F59E0B]/55 flex items-center justify-center text-[#F59E0B] shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
              BOOYAH <span className="text-[#D71920]">ADMIN</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <AdminPWAInstallButton compact />
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#121218] hover:border-[#F59E0B]/50 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>Player Website</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#F59E0B]" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#0C0F16] p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-xl border border-[#FF6B00]/40 bg-[#FF6B00]/15 flex items-center justify-center text-[#FF6B00] shrink-0">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#FF6B00]">
                  Dedicated Command Portal
                </p>
                <h1 className="font-display text-3xl font-extrabold text-white mt-0.5 text-balance">
                  Operator &amp; Owner Sign In
                </h1>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Isolated administrative console connected to BOOYAH ARENA production Firebase services.
                </p>
              </div>
            </div>
          </div>

          {/* Real Connection Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#07090E] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-slate-300 min-w-0">
              <span
                className={`text-[11px] font-mono font-semibold ${
                  firebaseStatus.status === 'connected'
                    ? 'text-emerald-400'
                    : firebaseStatus.status === 'checking'
                    ? 'text-amber-300'
                    : 'text-red-400'
                }`}
              >
                {firebaseStatus.status === 'connected'
                  ? 'Firebase Connected'
                  : firebaseStatus.status === 'checking'
                  ? 'Checking Connection...'
                  : 'Connection Issue'}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-slate-400 truncate">
                {firebaseStatus.projectId || 'bold-atlas-bc62s'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refreshFirebaseStatus()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-[#FF6B00] transition-colors shrink-0"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Verify</span>
            </button>
          </div>

          {redirectResolving && (
            <div className="rounded-lg border border-[#FF6B00]/35 bg-[#FF6B00]/10 px-4 py-3 text-xs text-orange-200 flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Checking Google redirect verification...</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300 space-y-2.5">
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
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isInsideIframe() ? (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/admin-portal'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#FF6B00] hover:bg-[#EA580C] text-[#06070B] font-bold text-[11px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Admin Portal in New Tab</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRedirectFallback()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#FF6B00] hover:bg-[#EA580C] text-[#06070B] font-bold text-[11px]"
                    >
                      <span>Continue with Google Redirect</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {notice && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Primary Owner Google One-Tap Sign-In */}
          <div className="rounded-xl border border-[#FF6B00]/35 bg-[#FF6B00]/[0.07] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#FF6B00]" />
                <span className="text-xs font-bold text-white">
                  Project Owner Verification
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Owner Only
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Full access to all 29 administrative modules and Owner Control Center using verified Google credentials.
            </p>
            <button
              type="button"
              disabled={submitting || redirectResolving}
              onClick={() => void handleOwnerGoogleLogin()}
              className="w-full py-2.5 px-4 text-xs font-bold text-[#06070B] bg-[#FF6B00] hover:bg-[#FB923C] rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting ? 'Verifying Owner Credentials...' : 'Continue with Owner Google Sign-In'}
            </button>
          </div>

          {/* Dedicated Admin / Staff Email & Password Form */}
          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Admin &amp; Authorized Staff Sign In
              </span>
              <span className="text-[11px] text-slate-500">Role-based access enforced</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@booyaharena.com"
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white focus:border-[#FF6B00] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] pl-3.5 pr-10 py-2.5 text-sm text-white focus:border-[#FF6B00] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#171C28] hover:bg-[#222A3C] border border-white/15 hover:border-[#FF6B00]/60 rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting ? 'Authenticating...' : 'Sign In with Admin / Staff Credentials'}
            </button>
          </form>

          {/* First-Time Owner Setup */}
          {!adminConfigured && (
            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <button
                type="button"
                onClick={() => setShowRestrictedSetup((v) => !v)}
                className="text-xs font-semibold text-[#FF6B00] hover:underline flex items-center gap-1.5"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{showRestrictedSetup ? 'Hide First-Time Owner Setup' : 'Open First-Time Owner Setup'}</span>
              </button>

              {showRestrictedSetup && (
                <form onSubmit={handleInitialSetup} className="rounded-xl border border-white/10 bg-[#07090E] p-4 space-y-3 text-xs">
                  <p className="text-slate-300 leading-relaxed">
                    Initialize Project Owner credentials for <span className="font-mono text-[#FF6B00]">{AUTHORIZED_OWNER_EMAIL}</span>.
                  </p>
                  {ownerVerifiedEmail ? (
                    <div className="rounded border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-emerald-300 flex items-center gap-2">
                      <Check className="h-3.5 w-3.5" />
                      <span>Verified via Google: {ownerVerifiedEmail}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleOwnerGoogleVerifySetup()}
                      className="w-full py-2 px-3 rounded-lg border border-[#FF6B00]/40 bg-[#FF6B00]/10 text-[#FF6B00] font-semibold hover:bg-[#FF6B00]/20"
                    >
                      Verify Owner Identity with Google First
                    </button>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">Owner Display Name</label>
                      <input
                        type="text"
                        required
                        value={setupDisplayName}
                        onChange={(e) => setSetupDisplayName(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Owner Email</label>
                      <input
                        type="email"
                        required
                        value={setupEmail}
                        onChange={(e) => setSetupEmail(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                      />
                    </div>
                    <div className="relative">
                      <label className="block text-slate-400 mb-1">Admin Password</label>
                      <input
                        type={showSetupPassword ? 'text' : 'password'}
                        required
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#06070B] pl-3 pr-9 py-2 text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSetupPassword((v) => !v)}
                        className="absolute right-2.5 top-7 text-slate-400 hover:text-white"
                      >
                        {showSetupPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <div className="relative">
                      <label className="block text-slate-400 mb-1">Confirm Password</label>
                      <input
                        type={showSetupConfirmPassword ? 'text' : 'password'}
                        required
                        value={setupConfirmPassword}
                        onChange={(e) => setSetupConfirmPassword(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#06070B] pl-3 pr-9 py-2 text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSetupConfirmPassword((v) => !v)}
                        className="absolute right-2.5 top-7 text-slate-400 hover:text-white"
                      >
                        {showSetupConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                    <span className={hasLength ? 'text-emerald-400' : ''}>10+ chars</span>
                    <span aria-hidden="true">·</span>
                    <span className={hasUpper ? 'text-emerald-400' : ''}>Uppercase</span>
                    <span aria-hidden="true">·</span>
                    <span className={hasLower ? 'text-emerald-400' : ''}>Lowercase</span>
                    <span aria-hidden="true">·</span>
                    <span className={hasNumber ? 'text-emerald-400' : ''}>Number</span>
                    <span aria-hidden="true">·</span>
                    <span className={passwordsMatch ? 'text-emerald-400' : ''}>Match</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSecretInput((v) => !v)}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    {showSecretInput ? 'Hide Setup Secret Key' : 'Have a Server Setup Secret Key?'}
                  </button>
                  {showSecretInput && (
                    <input
                      type="password"
                      value={setupSecret}
                      onChange={(e) => setSetupSecret(e.target.value)}
                      placeholder="Optional BOOYAH_ADMIN_SETUP_SECRET"
                      className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-[#FF6B00] hover:bg-[#FB923C] text-[#06070B] font-bold"
                  >
                    Initialize Owner Admin Account
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
