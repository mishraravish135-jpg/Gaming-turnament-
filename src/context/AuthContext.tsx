import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { extractReadableErrorMessage, setAdminToken, setStoredToken } from '../lib/api';
import {
  auth,
  checkFirebaseConnection,
  consumeFirebaseOwnerRedirectResult,
  firebasePlayerGoogleRedirectSignIn,
  firebasePlayerGoogleSignIn,
  firebaseSignOutAll,
  getFirebaseStatus,
  mapFirebaseAuthError,
  PopupBlockedError,
  RedirectStartedError,
  subscribeFirebaseStatus,
  type FirebaseAuthCredentialResult,
  type FirebaseHealthState,
  type FirebaseRedirectIntent,
} from '../lib/firebase';
import {
  ensureUserAndWalletInFirestore,
  updateProfileAvatarAndInfo,
} from '../lib/firestoreStore';
import type { User } from '../types';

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

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  redirectResolving: boolean;
  redirectFeedback: RedirectFeedbackState | null;
  clearRedirectFeedback: () => void;
  firebaseStatus: FirebaseHealthState;
  refreshFirebaseStatus: () => Promise<FirebaseHealthState>;
  authModalOpen: boolean;
  authModalMode: 'login';
  needsProfileCompletion: boolean;
  openAuthModal: (mode?: 'login') => void;
  closeAuthModal: () => void;
  loginWithGoogle: () => Promise<{
    user: User;
    isNewAccount: boolean;
    needsProfileCompletion: boolean;
  } | null>;
  loginWithGoogleRedirect: () => Promise<void>;
  completeGoogleProfile: (payload: {
    ign?: string;
    ffUid: string;
    referralCode?: string;
  }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  setUserDirect: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [redirectResolving, setRedirectResolving] = useState<boolean>(true);
  const [redirectFeedback, setRedirectFeedback] = useState<RedirectFeedbackState | null>(null);
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseHealthState>(() => getFirebaseStatus());
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login'>('login');

  useEffect(() => {
    setStoredToken(null);
    setAdminToken(null);
    return subscribeFirebaseStatus(setFirebaseStatus);
  }, []);

  const clearRedirectFeedback = useCallback(() => setRedirectFeedback(null), []);

  const refreshFirebaseStatus = useCallback(async () => {
    return await checkFirebaseConnection();
  }, []);

  const refreshUser = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await ensureUserAndWalletInFirestore(fbUser);
      setUser(profile);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const completePlayerSocialFromCred = useCallback(
    async (fbCred: FirebaseAuthCredentialResult, providerName = 'Social') => {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        throw new Error(`Firebase Auth user missing after ${providerName} sign-in.`);
      }
      const profile = await ensureUserAndWalletInFirestore(fbUser, {
        ign: fbCred.displayName || undefined,
      });
      setUser(profile);
      setAuthModalOpen(false);
      const needsCompletion = Boolean(
        profile.needsProfileCompletion ?? !/^\d{8,12}$/.test((profile.ffUid || '').trim())
      );
      return {
        user: profile,
        isNewAccount: Boolean(profile.needsProfileCompletion),
        needsProfileCompletion: needsCompletion,
      };
    },
    []
  );

  useEffect(() => {
    let active = true;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      try {
        const profile = await ensureUserAndWalletInFirestore(fbUser);
        if (active) {
          setUser(profile);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    });

    const bootstrapRedirect = async () => {
      const redirectOutcome = await consumeFirebaseOwnerRedirectResult();

      if (redirectOutcome && active) {
        if (redirectOutcome.error) {
          setRedirectFeedback({
            type: 'error',
            target: redirectOutcome.intent,
            message: redirectOutcome.error,
          });
        } else if (redirectOutcome.cred && redirectOutcome.intent === 'player_google_login') {
          try {
            const result = await completePlayerSocialFromCred(redirectOutcome.cred, 'Google');
            setRedirectFeedback({
              type: 'notice',
              target: redirectOutcome.intent,
              message: result.isNewAccount
                ? `Welcome to BOOYAH ARENA, ${result.user.ign}!`
                : `Signed in as ${result.user.ign} (${result.user.booyahId}).`,
            });
          } catch (err) {
            setRedirectFeedback({
              type: 'error',
              target: redirectOutcome.intent,
              message: extractReadableErrorMessage(err, 'Google Sign-In failed.'),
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
  }, [completePlayerSocialFromCred]);

  const openAuthModal = useCallback((_mode: 'login' = 'login') => {
    setAuthModalMode('login');
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    let fbCred: FirebaseAuthCredentialResult;
    try {
      fbCred = await firebasePlayerGoogleSignIn({ fallbackToRedirectIfTopLevel: true });
    } catch (fbErr) {
      if (fbErr instanceof RedirectStartedError) {
        return null;
      }
      throw toFriendlyAuthError(fbErr, 'Google');
    }
    return await completePlayerSocialFromCred(fbCred, 'Google');
  }, [completePlayerSocialFromCred]);

  const loginWithGoogleRedirect = useCallback(async () => {
    try {
      await firebasePlayerGoogleRedirectSignIn();
    } catch (err) {
      if (err instanceof RedirectStartedError) return;
      throw toFriendlyAuthError(err, 'Google');
    }
  }, []);

  const completeGoogleProfile = useCallback(
    async (payload: { ign?: string; ffUid: string; referralCode?: string }) => {
      const updated = await updateProfileAvatarAndInfo({
        ign: payload.ign,
        ffUid: payload.ffUid,
      });
      setUser(updated);
      setAuthModalOpen(false);
      return updated;
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    void firebaseSignOutAll();
  }, []);

  const needsProfileCompletion = Boolean(user && !/^\d{8,12}$/.test((user.ffUid || '').trim()));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        redirectResolving,
        redirectFeedback,
        clearRedirectFeedback,
        firebaseStatus,
        refreshFirebaseStatus,
        authModalOpen,
        authModalMode,
        needsProfileCompletion,
        openAuthModal,
        closeAuthModal,
        loginWithGoogle,
        loginWithGoogleRedirect,
        completeGoogleProfile,
        logout,
        refreshUser,
        setUserDirect: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
