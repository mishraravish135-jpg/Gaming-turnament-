import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { apiFetch, extractReadableErrorMessage, setAdminToken, setStoredToken } from '../lib/api';
import {
  auth,
  checkAdminFirestoreAccess,
  checkFirebaseConnection,
  consumeFirebaseOwnerRedirectResult,
  firebaseAdminSignInWithEmail,
  firebaseCreateEmailAdminUser,
  firebaseOwnerGoogleRedirectSignIn,
  firebaseOwnerGoogleSignIn,
  firebaseReauthenticatePassword,
  firebaseSignOutAll,
  getFirebaseStatus,
  hasExistingAdminSettingsInFirestore,
  isAuthorizedOwnerEmail,
  mapFirebaseAuthError,
  PopupBlockedError,
  RedirectStartedError,
  subscribeFirebaseStatus,
  syncAdminDocToFirestore,
  syncAdminSettingsToFirestore,
  type FirebaseAuthCredentialResult,
  type FirebaseHealthState,
  type FirebaseRedirectIntent,
} from '../lib/firebase';
import { verifyAdminStatusInFirestore } from '../lib/firestoreStore';
import type { AdminAccountInfo, AdminSessionInfo } from '../types';

export interface OwnerVerificationSummary {
  verified: boolean;
  uid: string;
  email: string;
  emailVerified: boolean;
  customClaimsVerified: boolean;
  firestoreAdminSynced: boolean;
  firestoreSettingsAccessible: boolean;
  firestoreError?: string;
}

export interface RedirectFeedbackState {
  type: 'error' | 'notice';
  target: FirebaseRedirectIntent;
  message: string;
}

function toFriendlyAuthError(err: unknown, providerName?: string): Error {
  if (err instanceof PopupBlockedError || err instanceof RedirectStartedError) {
    return err;
  }
  const code = (err as { code?: string })?.code;
  const msg = code
    ? mapFirebaseAuthError(err, providerName)
    : extractReadableErrorMessage(err, mapFirebaseAuthError(err, providerName));
  const friendly = new Error(msg);
  if (code) {
    (friendly as Error & { code?: string }).code = code;
  }
  return friendly;
}

function buildFirebaseAdminSession(uid: string): AdminSessionInfo {
  const now = Date.now();
  const email = auth.currentUser?.email || '';
  return {
    sessionId: `fb_${uid}`,
    adminId: uid,
    uid,
    email,
    displayName: auth.currentUser?.displayName || email.split('@')[0] || 'Admin',
    isOwner: isAuthorizedOwnerEmail(email),
    authMethod: isAuthorizedOwnerEmail(email) ? 'firebase_owner_google' : 'firebase_email',
    customClaimsVerified: true,
    createdAt: now,
    expiresAt: now + 30 * 60 * 1000,
    reauthenticatedAt: now,
    revoked: false,
  };
}

interface AdminAuthContextValue {
  admin: AdminAccountInfo | null;
  adminSession: AdminSessionInfo | null;
  adminLoading: boolean;
  adminConfigured: boolean;
  setupSecretConfigured: boolean;
  redirectResolving: boolean;
  rejectedNonAdminEmail: string | null;
  pendingOwnerSetupToken: { idToken: string; email: string } | null;
  clearPendingOwnerSetupToken: () => void;
  redirectFeedback: RedirectFeedbackState | null;
  clearRedirectFeedback: () => void;
  firebaseStatus: FirebaseHealthState;
  refreshFirebaseStatus: () => Promise<FirebaseHealthState>;
  refreshAdminStatus: () => Promise<void>;
  refreshAdminSession: () => Promise<boolean>;
  adminLoginWithEmailPassword: (email: string, password: string) => Promise<AdminAccountInfo>;
  adminLoginWithOwnerGoogle: () => Promise<AdminAccountInfo | null>;
  adminLoginWithOwnerRedirect: () => Promise<void>;
  verifyOwnerSetupRedirect: () => Promise<void>;
  verifyOwnerSectionRedirect: () => Promise<void>;
  verifyOwnerFirebase: () => Promise<OwnerVerificationSummary | null>;
  setOwnerAdminPassword: (newPassword: string, displayName?: string) => Promise<AdminAccountInfo>;
  adminSetupInitial: (payload: {
    adminEmail: string;
    adminPassword: string;
    displayName: string;
    ownerFirebaseIdToken?: string;
    setupSecret?: string;
  }) => Promise<{ admin: AdminAccountInfo; firebaseWarning?: string }>;
  adminReauthenticate: (password: string) => Promise<AdminSessionInfo>;
  adminReauthenticateWithGoogle: () => Promise<AdminSessionInfo | null>;
  adminReauthenticateRedirect: () => Promise<void>;
  adminLogout: () => Promise<void>;
  clearRejectedNonAdmin: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminAccountInfo | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [adminLoading, setAdminLoading] = useState<boolean>(true);
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [setupSecretConfigured, setSetupSecretConfigured] = useState<boolean>(false);
  const [redirectResolving, setRedirectResolving] = useState<boolean>(true);
  const [rejectedNonAdminEmail, setRejectedNonAdminEmail] = useState<string | null>(null);
  const [pendingOwnerSetupToken, setPendingOwnerSetupToken] = useState<{
    idToken: string;
    email: string;
  } | null>(null);
  const [redirectFeedback, setRedirectFeedback] = useState<RedirectFeedbackState | null>(null);
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseHealthState>(() => getFirebaseStatus());

  useEffect(() => {
    setStoredToken(null);
    setAdminToken(null);
    return subscribeFirebaseStatus(setFirebaseStatus);
  }, []);

  const clearPendingOwnerSetupToken = useCallback(() => setPendingOwnerSetupToken(null), []);
  const clearRedirectFeedback = useCallback(() => setRedirectFeedback(null), []);

  const refreshFirebaseStatus = useCallback(async () => {
    return await checkFirebaseConnection();
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await apiFetch<{
        adminConfigured: boolean;
        setupSecretConfigured?: boolean;
      }>('/api/admin/auth/status');
      setAdminConfigured(status.adminConfigured);
      setSetupSecretConfigured(Boolean(status.setupSecretConfigured));
    } catch {
      // keep safe default if backend offline
    }
  }, []);

  const refreshAdminSession = useCallback(async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setAdmin(null);
      setAdminSession(null);
      return false;
    }
    const adminInfo = await verifyAdminStatusInFirestore(fbUser);
    if (!adminInfo) {
      setAdmin(null);
      setAdminSession(null);
      return false;
    }
    setRejectedNonAdminEmail(null);
    setAdmin(adminInfo);
    setAdminSession(buildFirebaseAdminSession(adminInfo.uid));
    return true;
  }, []);

  const completeOwnerLoginFromCred = useCallback(async (_fbCred: FirebaseAuthCredentialResult) => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.emailVerified || !isAuthorizedOwnerEmail(fbUser.email)) {
      await firebaseSignOutAll();
      throw new Error('Access Denied: Only the verified Project Owner can sign in.');
    }
    const adminInfo = await verifyAdminStatusInFirestore(fbUser, { throwOnFirestoreError: true });
    if (!adminInfo) {
      await firebaseSignOutAll();
      throw new Error('Administrator verification failed in Cloud Firestore.');
    }
    setRejectedNonAdminEmail(null);
    setAdmin(adminInfo);
    setAdminSession(buildFirebaseAdminSession(adminInfo.uid));
    setAdminConfigured(true);
    void checkFirebaseConnection();
    return adminInfo;
  }, []);

  useEffect(() => {
    let active = true;
    void checkFirebaseConnection();

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        setAdmin(null);
        setAdminSession(null);
        setRejectedNonAdminEmail(null);
        setAdminLoading(false);
        return;
      }

      try {
        // Strict admin-only verification: never auto-promote or admit player-only accounts
        const adminInfo = await verifyAdminStatusInFirestore(fbUser);
        if (!active) return;
        if (adminInfo && adminInfo.active) {
          setRejectedNonAdminEmail(null);
          setAdmin(adminInfo);
          setAdminSession(buildFirebaseAdminSession(adminInfo.uid));
        } else {
          setAdmin(null);
          setAdminSession(null);
          setRejectedNonAdminEmail(fbUser.email || fbUser.uid);
        }
      } catch {
        if (active) {
          setAdmin(null);
          setAdminSession(null);
        }
      } finally {
        if (active) {
          setAdminLoading(false);
        }
      }
    });

    const bootstrapRedirect = async () => {
      void refreshAdminStatus();
      const redirectOutcome = await consumeFirebaseOwnerRedirectResult();

      if (redirectOutcome && active) {
        if (redirectOutcome.error) {
          setRedirectFeedback({
            type: 'error',
            target: redirectOutcome.intent,
            message: redirectOutcome.error,
          });
        } else if (redirectOutcome.cred) {
          const cred = redirectOutcome.cred;
          try {
            if (redirectOutcome.intent === 'owner_verify_setup') {
              setPendingOwnerSetupToken({ idToken: cred.idToken, email: cred.email });
              setRedirectFeedback({
                type: 'notice',
                target: 'owner_verify_setup',
                message: `Project Owner identity verified (${cred.email}).`,
              });
            } else if (redirectOutcome.intent === 'owner_verify_section') {
              const ownerAdmin = await completeOwnerLoginFromCred(cred);
              setRedirectFeedback({
                type: 'notice',
                target: 'owner_verify_section',
                message: `Firebase Owner Verification passed (${ownerAdmin.email} · UID ${cred.uid}).`,
              });
            } else if (redirectOutcome.intent === 'admin_reauth') {
              const ownerAdmin = await completeOwnerLoginFromCred(cred);
              setAdmin(ownerAdmin);
              setAdminSession(buildFirebaseAdminSession(cred.uid));
              setRedirectFeedback({
                type: 'notice',
                target: 'admin_reauth',
                message: 'Owner identity reauthenticated via Google Redirect.',
              });
            } else {
              await completeOwnerLoginFromCred(cred);
              setRedirectFeedback({
                type: 'notice',
                target: 'admin_login',
                message: `Owner verified (${cred.email}). Entering Admin Portal.`,
              });
            }
          } catch (err) {
            setRedirectFeedback({
              type: 'error',
              target: redirectOutcome.intent,
              message: extractReadableErrorMessage(err, 'Redirect verification failed.'),
            });
          }
        }
      }

      if (active) {
        setRedirectResolving(false);
      }
    };

    void bootstrapRedirect();
    return () => {
      active = false;
      unsubAuth();
    };
  }, [completeOwnerLoginFromCred, refreshAdminStatus]);

  const adminLogout = useCallback(async () => {
    setAdminToken(null);
    setAdmin(null);
    setAdminSession(null);
    setRejectedNonAdminEmail(null);
    setPendingOwnerSetupToken(null);
    await firebaseSignOutAll();
  }, []);

  const clearRejectedNonAdmin = useCallback(async () => {
    setRejectedNonAdminEmail(null);
    setAdmin(null);
    setAdminSession(null);
    await firebaseSignOutAll();
  }, []);

  useEffect(() => {
    if (!adminSession) return;
    const timer = window.setInterval(() => {
      if (Date.now() >= adminSession.expiresAt) {
        void adminLogout();
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [adminSession, adminLogout]);

  const adminLoginWithEmailPassword = useCallback(async (email: string, password: string) => {
    try {
      await firebaseAdminSignInWithEmail(email, password);
    } catch (fbErr) {
      throw new Error(mapFirebaseAuthError(fbErr));
    }
    const fbUser = auth.currentUser;
    if (!fbUser) throw new Error('Administrator authentication failed.');
    const adminInfo = await verifyAdminStatusInFirestore(fbUser, { throwOnFirestoreError: true });
    if (!adminInfo) {
      await firebaseSignOutAll();
      throw new Error('Access Denied: This email is not registered as an active BOOYAH ARENA Administrator.');
    }
    setRejectedNonAdminEmail(null);
    setAdmin(adminInfo);
    setAdminSession(buildFirebaseAdminSession(adminInfo.uid));
    setAdminConfigured(true);
    return adminInfo;
  }, []);

  const adminLoginWithOwnerGoogle = useCallback(async (): Promise<AdminAccountInfo | null> => {
    let fbCred: FirebaseAuthCredentialResult;
    try {
      fbCred = await firebaseOwnerGoogleSignIn({
        allowReuseCurrentUser: true,
        fallbackToRedirectIfTopLevel: true,
        intent: 'admin_login',
      });
    } catch (fbErr) {
      if (fbErr instanceof RedirectStartedError) return null;
      throw toFriendlyAuthError(fbErr);
    }
    return await completeOwnerLoginFromCred(fbCred);
  }, [completeOwnerLoginFromCred]);

  const adminLoginWithOwnerRedirect = useCallback(async () => {
    try {
      await firebaseOwnerGoogleRedirectSignIn('admin_login');
    } catch (err) {
      if (err instanceof RedirectStartedError) return;
      throw toFriendlyAuthError(err);
    }
  }, []);

  const verifyOwnerSetupRedirect = useCallback(async () => {
    try {
      await firebaseOwnerGoogleRedirectSignIn('owner_verify_setup');
    } catch (err) {
      if (err instanceof RedirectStartedError) return;
      throw toFriendlyAuthError(err);
    }
  }, []);

  const verifyOwnerSectionRedirect = useCallback(async () => {
    try {
      await firebaseOwnerGoogleRedirectSignIn('owner_verify_section');
    } catch (err) {
      if (err instanceof RedirectStartedError) return;
      throw toFriendlyAuthError(err);
    }
  }, []);

  const adminReauthenticateRedirect = useCallback(async () => {
    try {
      await firebaseOwnerGoogleRedirectSignIn('admin_reauth');
    } catch (err) {
      if (err instanceof RedirectStartedError) return;
      throw toFriendlyAuthError(err);
    }
  }, []);

  const verifyOwnerFirebase = useCallback(async (): Promise<OwnerVerificationSummary | null> => {
    let fbUser = auth.currentUser;
    if (!fbUser || !fbUser.emailVerified || !isAuthorizedOwnerEmail(fbUser.email)) {
      try {
        await firebaseOwnerGoogleSignIn({
          allowReuseCurrentUser: true,
          fallbackToRedirectIfTopLevel: true,
          intent: 'owner_verify_section',
        });
        fbUser = auth.currentUser;
      } catch (fbErr) {
        if (fbErr instanceof RedirectStartedError) return null;
        throw toFriendlyAuthError(fbErr);
      }
    }
    if (!fbUser) throw new Error('Owner Firebase sign-in failed.');

    const adminInfo = await verifyAdminStatusInFirestore(fbUser);
    if (!adminInfo) throw new Error('Could not sync Owner admin record to Firestore.');

    setAdmin(adminInfo);
    setAdminSession(buildFirebaseAdminSession(adminInfo.uid));

    const docSync = await syncAdminDocToFirestore({
      uid: fbUser.uid,
      email: adminInfo.email,
      displayName: adminInfo.displayName,
      grantedBy: adminInfo.grantedBy,
      permissions: adminInfo.permissions,
      active: adminInfo.active,
    });
    const accessCheck = await checkAdminFirestoreAccess(fbUser.uid);
    void checkFirebaseConnection();

    return {
      verified: true,
      uid: fbUser.uid,
      email: fbUser.email || '',
      emailVerified: Boolean(fbUser.emailVerified),
      customClaimsVerified: false,
      firestoreAdminSynced: docSync.ok,
      firestoreSettingsAccessible: accessCheck.settingsAccessible,
      firestoreError: docSync.error || accessCheck.error,
    };
  }, []);

  const setOwnerAdminPassword = useCallback(async (_newPassword: string, displayName?: string) => {
    const fbUser = auth.currentUser;
    if (!fbUser) throw new Error('Sign in with Firebase first.');
    const adminInfo = await verifyAdminStatusInFirestore(fbUser);
    if (!adminInfo) throw new Error('Not authorized.');
    if (displayName?.trim()) {
      await syncAdminDocToFirestore({
        uid: fbUser.uid,
        email: adminInfo.email,
        displayName: displayName.trim(),
        grantedBy: adminInfo.grantedBy,
        permissions: adminInfo.permissions,
        active: true,
      });
    }
    return adminInfo;
  }, []);

  const adminSetupInitial = useCallback(
    async (payload: {
      adminEmail: string;
      adminPassword: string;
      displayName: string;
      ownerFirebaseIdToken?: string;
      setupSecret?: string;
    }) => {
      let cred: FirebaseAuthCredentialResult;
      try {
        cred = await firebaseCreateEmailAdminUser(payload.adminEmail, payload.adminPassword);
      } catch {
        cred = await firebaseAdminSignInWithEmail(payload.adminEmail, payload.adminPassword);
      }
      const fbUser = auth.currentUser;
      if (!fbUser || !isAuthorizedOwnerEmail(fbUser.email)) {
        throw new Error('Initial setup is restricted to verified Project Owner.');
      }
      const adminInfo = await verifyAdminStatusInFirestore(fbUser);
      if (!adminInfo) throw new Error('Failed to create admin document in Firestore.');

      const alreadyHasSettings = await hasExistingAdminSettingsInFirestore();
      if (!alreadyHasSettings) {
        await syncAdminSettingsToFirestore({
          sessionTimeoutMinutes: 30,
          reauthWindowMinutes: 10,
          requireVerifiedEmail: true,
          maintenanceMode: false,
          autoCloseFullTournaments: true,
        });
      }

      setRejectedNonAdminEmail(null);
      setPendingOwnerSetupToken(null);
      setAdmin(adminInfo);
      setAdminSession(buildFirebaseAdminSession(cred.uid));
      setAdminConfigured(true);
      return { admin: adminInfo };
    },
    []
  );

  const adminReauthenticate = useCallback(async (password: string) => {
    const refreshed = await firebaseReauthenticatePassword(password);
    if (!refreshed || !auth.currentUser) {
      throw new Error('Password reauthentication failed.');
    }
    const nextSession = buildFirebaseAdminSession(auth.currentUser.uid);
    setAdminSession(nextSession);
    return nextSession;
  }, []);

  const adminReauthenticateWithGoogle = useCallback(async (): Promise<AdminSessionInfo | null> => {
    let fbCred: FirebaseAuthCredentialResult;
    try {
      fbCred = await firebaseOwnerGoogleSignIn({
        allowReuseCurrentUser: false,
        fallbackToRedirectIfTopLevel: true,
        intent: 'admin_reauth',
      });
    } catch (fbErr) {
      if (fbErr instanceof RedirectStartedError) return null;
      throw toFriendlyAuthError(fbErr);
    }
    const nextSession = buildFirebaseAdminSession(fbCred.uid);
    setAdminSession(nextSession);
    return nextSession;
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        adminSession,
        adminLoading,
        adminConfigured,
        setupSecretConfigured,
        redirectResolving,
        rejectedNonAdminEmail,
        pendingOwnerSetupToken,
        clearPendingOwnerSetupToken,
        redirectFeedback,
        clearRedirectFeedback,
        firebaseStatus,
        refreshFirebaseStatus,
        refreshAdminStatus,
        refreshAdminSession,
        adminLoginWithEmailPassword,
        adminLoginWithOwnerGoogle,
        adminLoginWithOwnerRedirect,
        verifyOwnerSetupRedirect,
        verifyOwnerSectionRedirect,
        verifyOwnerFirebase,
        setOwnerAdminPassword,
        adminSetupInitial,
        adminReauthenticate,
        adminReauthenticateWithGoogle,
        adminReauthenticateRedirect,
        adminLogout,
        clearRejectedNonAdmin,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
