import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getIdTokenResult,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { sanitizeFirestoreData } from './firestoreSanitizer';
import type {
  AdminMatch,
  Announcement,
  BracketMatch,
  MatchResult,
  Payment,
  PaymentSettings,
  Registration,
  SponsorMatch,
  SupportSettings,
  Tournament,
  TournamentRuleBlock,
  TournamentRuleVersionEntry,
  User,
} from '../types';
import firebaseConfig from '../../firebase-applet-config.json';
import { reportClientError } from './aiTelemetry';

export const AUTHORIZED_OWNER_EMAIL = 'mishraravish135@gmail.com';
export const AUTHORIZED_OWNER_EMAILS = new Set([
  'mishraravish135@gmail.com',
  'mishraravih135@gmail.com',
]);

export function isAuthorizedOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return AUTHORIZED_OWNER_EMAILS.has(email.trim().toLowerCase());
}
const REDIRECT_INTENT_KEY = 'byh_firebase_redirect_intent';
const REDIRECT_INTENT_TTL_MS = 5 * 60 * 1000;

export type FirebaseRedirectIntent =
  | 'player_google_login'
  | 'admin_login'
  | 'owner_verify_setup'
  | 'owner_verify_section'
  | 'admin_reauth';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
void setPersistence(auth, browserLocalPersistence).catch(() => undefined);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const firebaseCode =
    typeof (error as { code?: unknown })?.code === 'string'
      ? (error as { code: string }).code
      : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    ...(firebaseCode ? { code: firebaseCode } : {}),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  reportClientError('firebase', 'firebase_owner', `Firestore ${operationType} (${path || 'root'}) [${firebaseCode || 'unknown'}]: ${errInfo.error}`, error);
  throw new Error(JSON.stringify(errInfo));
}

export type FirebaseConnectionStatus =
  | 'checking'
  | 'connected'
  | 'offline'
  | 'permission_denied'
  | 'error';

export interface FirebaseHealthState {
  status: FirebaseConnectionStatus;
  message: string;
  checkedAt: string;
  projectId: string;
  databaseId: string;
  authUid: string | null;
  authEmail: string | null;
  emailVerified: boolean;
}

let firebaseHealth: FirebaseHealthState = {
  status: 'checking',
  message: 'Checking Firebase & Firestore connectivity...',
  checkedAt: new Date().toISOString(),
  projectId: firebaseConfig.projectId || '',
  databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
  authUid: auth.currentUser?.uid || null,
  authEmail: auth.currentUser?.email || null,
  emailVerified: Boolean(auth.currentUser?.emailVerified),
};

const healthListeners = new Set<(state: FirebaseHealthState) => void>();

function publishHealthState(next: Partial<FirebaseHealthState>) {
  firebaseHealth = {
    ...firebaseHealth,
    ...next,
    checkedAt: new Date().toISOString(),
    authUid: auth.currentUser?.uid || null,
    authEmail: auth.currentUser?.email || null,
    emailVerified: Boolean(auth.currentUser?.emailVerified),
  };
  healthListeners.forEach((fn) => fn(firebaseHealth));
}

onAuthStateChanged(auth, () => {
  publishHealthState({});
});

export function getFirebaseStatus(): FirebaseHealthState {
  return {
    ...firebaseHealth,
    authUid: auth.currentUser?.uid || null,
    authEmail: auth.currentUser?.email || null,
    emailVerified: Boolean(auth.currentUser?.emailVerified),
  };
}

export function subscribeFirebaseStatus(listener: (state: FirebaseHealthState) => void): () => void {
  healthListeners.add(listener);
  listener(getFirebaseStatus());
  return () => {
    healthListeners.delete(listener);
  };
}

export function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isLikelyMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ua = window.navigator?.userAgent || '';
    const narrow = window.matchMedia?.('(max-width: 767px)')?.matches ?? false;
    return narrow || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  } catch {
    return false;
  }
}

export class PopupBlockedError extends Error {
  code = 'auth/popup-blocked';
  inIframe: boolean;
  constructor(message: string, inIframe: boolean) {
    super(message);
    this.name = 'PopupBlockedError';
    this.inIframe = inIframe;
  }
}

export class RedirectStartedError extends Error {
  code = 'auth/redirect-started';
  constructor(providerName = 'Google') {
    super(`Redirecting to ${providerName} Sign-In...`);
    this.name = 'RedirectStartedError';
  }
}

export function mapFirebaseAuthError(err: unknown, providerName = 'Google Sign-In'): string {
  const code = (err as { code?: string })?.code || '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const upperMsg = rawMsg.toUpperCase();
  if (rawMsg.toLowerCase().includes('requests-from-referer') || rawMsg.includes('403')) {
    return `Domain "${window.location.hostname}" is not authorized in Google Cloud / Firebase Authentication settings.`;
  }
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found' ||
    upperMsg.includes('CONFIGURATION_NOT_FOUND') ||
    upperMsg.includes('OPERATION_NOT_ALLOWED')
  ) {
    return `${providerName} is not enabled in Firebase Authentication Console. Enable Google under Firebase Console -> Authentication -> Sign-in method.`;
  }
  switch (code) {
    case 'auth/redirect-started':
      return `Redirecting to ${providerName}...`;
    case 'auth/popup-blocked':
      return isInsideIframe()
        ? `${providerName} popup was blocked inside the embedded preview. Allow popups for this site or open this page in a full browser tab.`
        : `${providerName} popup blocked by your browser. Please allow popups for this site and retry.`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return `${providerName} popup was closed before completing authentication.`;
    case 'auth/user-mismatch':
      return `The selected Google account does not match the active Project Owner account. Please sign in with ${AUTHORIZED_OWNER_EMAIL}.`;
    case 'auth/unauthorized-owner-email':
      return err instanceof Error && err.message
        ? err.message
        : `Access Denied: Only the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}) may verify.`;
    case 'auth/requires-recent-login':
      return 'Recent authentication is required. Please sign in again.';
    case 'auth/unauthorized-domain':
      return `Domain "${window.location.hostname}" is not added to Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/internal-error':
      return `${providerName} encountered a transient authentication error. Retry or open this page in a full browser tab.`;
    case 'auth/web-storage-unsupported':
    case 'auth/missing-or-invalid-nonce':
      return 'Browser storage/cookies for OAuth redirect were blocked. Open this page in a regular browser tab and retry.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Invalid authentication credentials.';
    case 'auth/invalid-email':
      return 'Please provide a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/user-not-found':
      return 'No account found for these credentials.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes before trying again.';
    case 'auth/email-already-in-use':
      return 'This Google account is already registered. Please sign in with Google.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your internet connection.';
    default:
      return err instanceof Error ? err.message : 'Firebase authentication failed.';
  }
}

export async function checkFirebaseConnection(): Promise<FirebaseHealthState> {
  publishHealthState({ status: 'checking', message: 'Verifying Firestore connection...' });
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    publishHealthState({
      status: 'connected',
      message: 'Connected to Firebase Firestore.',
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const lower = msg.toLowerCase();
    if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
      publishHealthState({
        status: 'offline',
        message: 'Firestore client appears offline or unreachable. Check network / Firebase config.',
      });
    } else if (lower.includes('permission') || lower.includes('missing or insufficient permissions')) {
      publishHealthState({
        status: 'permission_denied',
        message: 'Firestore reachable, but security rules denied read access on /test/connection.',
      });
    } else {
      publishHealthState({
        status: 'error',
        message: `Firebase connection issue: ${msg}`,
      });
      reportClientError('firebase', 'firebase_owner', `Firebase connection check failed: ${msg}`, error);
    }
  }
  return getFirebaseStatus();
}

export async function checkAdminFirestoreAccess(uid?: string): Promise<{
  ok: boolean;
  adminDocExists: boolean;
  settingsAccessible: boolean;
  error?: string;
}> {
  if (!auth.currentUser) {
    return {
      ok: false,
      adminDocExists: false,
      settingsAccessible: false,
      error: 'No active Firebase Auth user session in browser. Sign in with Owner Google Auth to verify Firestore rules.',
    };
  }
  const targetUid = uid || auth.currentUser.uid;
  try {
    const [adminSnap, settingsSnap] = await Promise.all([
      getDocFromServer(doc(db, 'admins', targetUid)),
      getDocFromServer(doc(db, 'admin_settings', 'security')).catch(() => null),
    ]);
    return {
      ok: true,
      adminDocExists: adminSnap.exists(),
      settingsAccessible: Boolean(settingsSnap?.exists() || settingsSnap !== null),
    };
  } catch (error) {
    return {
      ok: false,
      adminDocExists: false,
      settingsAccessible: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

void checkFirebaseConnection();

export interface FirebaseAuthCredentialResult {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  idToken: string;
  hasCustomAdminClaim: boolean;
}

async function buildCredResult(
  fbUser: NonNullable<typeof auth.currentUser>,
  fallbackEmail = ''
): Promise<FirebaseAuthCredentialResult> {
  const tokenResult = await getIdTokenResult(fbUser, true);
  const claims = tokenResult.claims || {};
  return {
    uid: fbUser.uid,
    email: fbUser.email || fallbackEmail,
    emailVerified: fbUser.emailVerified,
    displayName: fbUser.displayName || 'ARENA_OWNER',
    idToken: tokenResult.token,
    hasCustomAdminClaim: claims.admin === true || claims.role === 'admin',
  };
}

function savePendingRedirectIntent(intent: FirebaseRedirectIntent): void {
  try {
    window.sessionStorage.setItem(
      REDIRECT_INTENT_KEY,
      JSON.stringify({ intent, ts: Date.now() })
    );
  } catch {
    // ignore storage restriction
  }
}

function consumePendingRedirectIntent(): FirebaseRedirectIntent | null {
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_INTENT_KEY);
    window.sessionStorage.removeItem(REDIRECT_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { intent?: FirebaseRedirectIntent; ts?: number };
    if (!parsed.intent || !parsed.ts) return null;
    if (Date.now() - parsed.ts > REDIRECT_INTENT_TTL_MS) return null;
    return parsed.intent;
  } catch {
    return null;
  }
}

export async function firebasePlayerGoogleSignIn(options?: {
  fallbackToRedirectIfTopLevel?: boolean;
}): Promise<FirebaseAuthCredentialResult> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return await buildCredResult(cred.user);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const shouldTryRedirect =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      (isLikelyMobileBrowser() &&
        (code === 'auth/cancelled-popup-request' || code === 'auth/internal-error'));
    if (shouldTryRedirect) {
      const inFrame = isInsideIframe();
      if (!inFrame && options?.fallbackToRedirectIfTopLevel !== false) {
        savePendingRedirectIntent('player_google_login');
        await signInWithRedirect(auth, googleProvider);
        throw new RedirectStartedError('Google');
      }
      throw new PopupBlockedError(mapFirebaseAuthError(err, 'Google'), inFrame);
    }
    const mapped = new Error(mapFirebaseAuthError(err, 'Google')) as Error & { code?: string };
    if (code) mapped.code = code;
    throw mapped;
  }
}

export async function firebasePlayerGoogleRedirectSignIn(): Promise<never> {
  await setPersistence(auth, browserLocalPersistence).catch(() => undefined);
  savePendingRedirectIntent('player_google_login');
  await signInWithRedirect(auth, googleProvider);
  throw new RedirectStartedError('Google');
}

export async function firebaseAdminSignInWithEmail(
  email: string,
  password: string
): Promise<FirebaseAuthCredentialResult> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const res = await buildCredResult(cred.user, email.trim());
  return { ...res, displayName: cred.user.displayName || 'ARENA_ADMIN' };
}

export async function firebaseOwnerGoogleSignIn(options?: {
  allowReuseCurrentUser?: boolean;
  fallbackToRedirectIfTopLevel?: boolean;
  intent?: FirebaseRedirectIntent;
}): Promise<FirebaseAuthCredentialResult> {
  const current = auth.currentUser;
  if (
    options?.allowReuseCurrentUser &&
    current &&
    current.emailVerified &&
    isAuthorizedOwnerEmail(current.email)
  ) {
    return await buildCredResult(current);
  }

  const handleBlocked = async (err: unknown, useReauthRedirect: boolean): Promise<never> => {
    const inFrame = isInsideIframe();
    if (!inFrame && options?.fallbackToRedirectIfTopLevel !== false && options?.intent) {
      savePendingRedirectIntent(options.intent);
      if (useReauthRedirect && current) {
        await reauthenticateWithRedirect(current, googleProvider);
      } else {
        await signInWithRedirect(auth, googleProvider);
      }
      throw new RedirectStartedError();
    }
    throw new PopupBlockedError(mapFirebaseAuthError(err), inFrame);
  };

  let signedInUser: NonNullable<typeof auth.currentUser> | null = null;
  const hasGoogleProvider = Boolean(
    current?.providerData?.some((p) => p.providerId === 'google.com')
  );

  if (
    !options?.allowReuseCurrentUser &&
    current &&
    isAuthorizedOwnerEmail(current.email) &&
    hasGoogleProvider
  ) {
    try {
      const cred = await reauthenticateWithPopup(current, googleProvider);
      signedInUser = cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        (isLikelyMobileBrowser() &&
          (code === 'auth/cancelled-popup-request' || code === 'auth/internal-error'))
      ) {
        await handleBlocked(err, true);
      }
      if (
        code === 'auth/provider-already-linked' ||
        code === 'auth/credential-already-in-use' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/requires-recent-login'
      ) {
        // Fallback to fresh signInWithPopup below
      } else {
        throw err;
      }
    }
  }

  if (!signedInUser) {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      signedInUser = cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        (isLikelyMobileBrowser() &&
          (code === 'auth/cancelled-popup-request' || code === 'auth/internal-error'))
      ) {
        await handleBlocked(err, false);
      }
      throw err;
    }
  }

  if (!signedInUser.emailVerified || !isAuthorizedOwnerEmail(signedInUser.email)) {
    const wrongEmail = signedInUser.email || 'unknown Google account';
    if (!current || current.uid !== signedInUser.uid) {
      await signOut(auth).catch(() => undefined);
    }
    const mismatchErr = new Error(
      `Signed-in Google account (${wrongEmail}) is not the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}).`
    ) as Error & { code?: string };
    mismatchErr.code = 'auth/unauthorized-owner-email';
    throw mismatchErr;
  }

  return await buildCredResult(signedInUser);
}

export async function firebaseOwnerGoogleRedirectSignIn(
  intent: FirebaseRedirectIntent
): Promise<never> {
  savePendingRedirectIntent(intent);
  const current = auth.currentUser;
  const hasGoogleProvider = Boolean(
    current?.providerData?.some((p) => p.providerId === 'google.com')
  );
  if (intent === 'admin_reauth' && current && isAuthorizedOwnerEmail(current.email) && hasGoogleProvider) {
    await reauthenticateWithRedirect(current, googleProvider);
  } else {
    await signInWithRedirect(auth, googleProvider);
  }
  throw new RedirectStartedError();
}

export interface FirebaseRedirectOutcome {
  intent: FirebaseRedirectIntent;
  cred?: FirebaseAuthCredentialResult;
  error?: string;
}

let cachedRedirectOutcomePromise: Promise<FirebaseRedirectOutcome | null> | null = null;

export function consumeFirebaseOwnerRedirectResult(): Promise<FirebaseRedirectOutcome | null> {
  if (cachedRedirectOutcomePromise) return cachedRedirectOutcomePromise;
  cachedRedirectOutcomePromise = (async () => {
    const intent = consumePendingRedirectIntent();
    try {
      const result = await getRedirectResult(auth);
      if (result?.user) {
        const cred = await buildCredResult(result.user);
        return {
          intent: intent || 'admin_login',
          cred,
        };
      }
      if (intent && auth.currentUser && auth.currentUser.emailVerified) {
        const cred = await buildCredResult(auth.currentUser);
        return { intent, cred };
      }
      return null;
    } catch (err) {
      if (!intent) return null;
      return {
        intent,
        error: mapFirebaseAuthError(err, 'Google'),
      };
    }
  })();
  return cachedRedirectOutcomePromise;
}

export async function firebaseCreateEmailAdminUser(
  email: string,
  password: string
): Promise<FirebaseAuthCredentialResult> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return await buildCredResult(cred.user, email.trim());
}

export async function firebaseReauthenticatePassword(password: string): Promise<string | null> {
  const current = auth.currentUser;
  if (!current || !current.email) return null;
  const credential = EmailAuthProvider.credential(current.email, password);
  await reauthenticateWithCredential(current, credential);
  return await current.getIdToken(true);
}

export async function firebaseSignOutAll(): Promise<void> {
  try {
    window.sessionStorage.removeItem(REDIRECT_INTENT_KEY);
  } catch {
    // ignore
  }
  try {
    await signOut(auth);
  } catch {
    // ignore if already signed out
  }
}

export interface FirestoreSyncResult {
  ok: boolean;
  skippedReason?: string;
  error?: string;
}

export async function syncAdminDocToFirestore(params: {
  uid: string;
  email: string;
  displayName: string;
  grantedBy: string;
  permissions?: string[];
  active?: boolean;
}): Promise<FirestoreSyncResult> {
  if (!auth.currentUser) {
    return { ok: false, skippedReason: 'no_firebase_auth' };
  }
  const nowIso = new Date().toISOString();
  const adminRef = doc(db, 'admins', params.uid);
  try {
    const existingSnap = await getDoc(adminRef);
    if (existingSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        displayName: params.displayName.slice(0, 48),
        active: typeof params.active === 'boolean' ? params.active : true,
        updatedAt: nowIso,
      };
      if (Array.isArray(params.permissions)) {
        updatePayload.permissions = params.permissions.slice(0, 15);
      }
      await updateDoc(adminRef, updatePayload);
    } else {
      await setDoc(adminRef, {
        uid: params.uid,
        email: params.email.slice(0, 160),
        displayName: params.displayName.slice(0, 48),
        role: 'admin',
        grantedBy: params.grantedBy.slice(0, 160),
        active: typeof params.active === 'boolean' ? params.active : true,
        ...(Array.isArray(params.permissions) ? { permissions: params.permissions.slice(0, 15) } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Firestore admin doc sync failed (admins/${params.uid}):`, message);
    return { ok: false, error: message };
  }
}

export async function updateAdminDocInFirestore(params: {
  uid: string;
  displayName?: string;
  active?: boolean;
  permissions?: string[];
}): Promise<FirestoreSyncResult> {
  if (!auth.currentUser) {
    return { ok: false, skippedReason: 'no_firebase_auth' };
  }
  try {
    const payload: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (params.displayName) payload.displayName = params.displayName.slice(0, 48);
    if (typeof params.active === 'boolean') payload.active = params.active;
    if (Array.isArray(params.permissions)) payload.permissions = params.permissions.slice(0, 15);
    await updateDoc(doc(db, 'admins', params.uid), payload);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('Firestore admin update failed:', message);
    return { ok: false, error: message };
  }
}

export async function syncAdminSettingsToFirestore(settings: {
  sessionTimeoutMinutes: number;
  reauthWindowMinutes: number;
  requireVerifiedEmail: boolean;
  maintenanceMode: boolean;
  autoCloseFullTournaments: boolean;
  emergencyLockdown?: boolean;
  emergencyShutdown?: boolean;
  shutdownMessage?: string;
  lockdownReason?: string;
}): Promise<FirestoreSyncResult> {
  if (!auth.currentUser) {
    return { ok: false, skippedReason: 'no_firebase_auth' };
  }
  try {
    const payload: Record<string, unknown> = {
      sessionTimeoutMinutes: Math.max(5, Math.min(240, Number(settings.sessionTimeoutMinutes) || 30)),
      reauthWindowMinutes: Math.max(1, Math.min(60, Number(settings.reauthWindowMinutes) || 10)),
      requireVerifiedEmail: Boolean(settings.requireVerifiedEmail),
      maintenanceMode: Boolean(settings.maintenanceMode),
      autoCloseFullTournaments: Boolean(settings.autoCloseFullTournaments),
      updatedBy: auth.currentUser.uid,
      updatedAt: new Date().toISOString(),
    };
    if (typeof settings.emergencyLockdown === 'boolean') {
      payload.emergencyLockdown = settings.emergencyLockdown;
    }
    if (typeof settings.emergencyShutdown === 'boolean') {
      payload.emergencyShutdown = settings.emergencyShutdown;
    }
    if (typeof settings.shutdownMessage === 'string') {
      payload.shutdownMessage = settings.shutdownMessage.slice(0, 300);
    }
    if (typeof settings.lockdownReason === 'string') {
      payload.lockdownReason = settings.lockdownReason.slice(0, 300);
    }
    await setDoc(doc(db, 'admin_settings', 'security'), payload, { merge: true });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('Firestore admin_settings/security sync failed:', message);
    return { ok: false, error: message };
  }
}

export async function hasExistingAdminSettingsInFirestore(): Promise<boolean> {
  if (!auth.currentUser) return false;
  try {
    const snap = await getDoc(doc(db, 'admin_settings', 'security'));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function syncSystemStatusToFirestoreClient(status: {
  emergencyShutdown: boolean;
  shutdownMessage: string;
  emergencyLockdown: boolean;
  lockdownReason: string;
  maintenanceMode: boolean;
}): Promise<FirestoreSyncResult> {
  if (!auth.currentUser) {
    return { ok: false, skippedReason: 'no_firebase_auth' };
  }
  try {
    const nowIso = new Date().toISOString();
    const actorStr = String(auth.currentUser.email || auth.currentUser.uid).slice(0, 160);
    const cleanShutdownMsg = String(status.shutdownMessage || '').slice(0, 300);
    const cleanLockdownReason = String(status.lockdownReason || '').slice(0, 300);

    await setDoc(
      doc(db, 'platform_settings', 'system_status'),
      {
        emergencyShutdown: Boolean(status.emergencyShutdown),
        shutdownMessage: cleanShutdownMsg,
        emergencyLockdown: Boolean(status.emergencyLockdown),
        lockdownReason: cleanLockdownReason,
        maintenanceMode: Boolean(status.maintenanceMode),
        updatedBy: actorStr,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    const secSnap = await getDoc(doc(db, 'admin_settings', 'security')).catch(() => null);
    const prevSec = secSnap?.exists() ? (secSnap.data() as Record<string, unknown>) : {};
    await setDoc(
      doc(db, 'admin_settings', 'security'),
      {
        sessionTimeoutMinutes: Math.max(
          5,
          Math.min(240, Number(prevSec.sessionTimeoutMinutes) || 30)
        ),
        reauthWindowMinutes: Math.max(
          1,
          Math.min(60, Number(prevSec.reauthWindowMinutes) || 10)
        ),
        requireVerifiedEmail:
          typeof prevSec.requireVerifiedEmail === 'boolean' ? prevSec.requireVerifiedEmail : true,
        maintenanceMode: Boolean(status.maintenanceMode),
        autoCloseFullTournaments:
          typeof prevSec.autoCloseFullTournaments === 'boolean'
            ? prevSec.autoCloseFullTournaments
            : true,
        emergencyShutdown: Boolean(status.emergencyShutdown),
        shutdownMessage: cleanShutdownMsg,
        emergencyLockdown: Boolean(status.emergencyLockdown),
        lockdownReason: cleanLockdownReason,
        emergencyUpdatedBy: actorStr,
        emergencyUpdatedAt: nowIso,
        updatedBy: auth.currentUser.uid,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('Firestore platform_settings/system_status sync failed:', message);
    return { ok: false, error: message };
  }
}

export async function syncSquadRegistrationToFirestore(params: {
  tournament: Tournament;
  registration: Registration;
  payment: Payment | null;
  user: User;
  confirmedCount: number;
}): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);

    const mappedPlayers = params.registration.roster.slice(0, 4).map((p) => ({
      name: p.playerName || p.ign,
      ign: p.ign,
      ffUid: p.ffUid,
      ...(p.currentRank ? { currentRank: p.currentRank } : {}),
      ...(typeof p.playerLevel === 'number' ? { playerLevel: p.playerLevel } : {}),
      verificationStatus: p.verificationStatus || 'PENDING',
    }));

    const regDocId = `${uid}_${params.tournament.id}`;
    const safeTeamName = (params.registration.teamName || params.user.ign || 'Player').trim().slice(0, 40);
    const safeCaptainContact = params.registration.captainContact?.trim();
    batch.set(doc(db, 'registrations', regDocId), {
      id: params.registration.id,
      registrationCode: params.registration.registrationCode || params.registration.id,
      tournamentId: params.tournament.id,
      userId: uid,
      teamName: safeTeamName.length >= 2 ? safeTeamName : `${safeTeamName} Team`,
      captainName: (params.registration.captainName || params.user.ign).slice(0, 48),
      captainUid: params.registration.captainUid || params.user.ffUid,
      ...(safeCaptainContact && safeCaptainContact.length >= 8
        ? { captainContact: safeCaptainContact.slice(0, 20) }
        : {}),
      players: mappedPlayers,
      slotNumber: params.registration.slotNumber ?? null,
      status: params.registration.status,
      paymentStatus: params.registration.paymentStatus,
      playerVerificationStatus: params.registration.playerVerificationStatus || 'PENDING',
      teamApproved: Boolean(params.registration.teamApproved),
      resubmissionAllowed: Boolean(params.registration.resubmissionAllowed),
      paymentId: params.registration.paymentId ?? null,
      transactionRef: params.registration.transactionRef ?? null,
      entryFee: params.registration.entryFee ?? params.tournament.entryFee,
      ...(params.registration.verificationStartedAt ? { verificationStartedAt: params.registration.verificationStartedAt } : {}),
      ...(params.registration.verificationDeadlineAt ? { verificationDeadlineAt: params.registration.verificationDeadlineAt } : {}),
      ...(params.registration.verificationTimerStatus ? { verificationTimerStatus: params.registration.verificationTimerStatus } : {}),
      createdAt: params.registration.createdAt || nowIso,
    });

    if (params.payment && params.payment.status === 'Pending') {
      batch.set(doc(db, 'payments', params.payment.id), {
        id: params.payment.id,
        userId: uid,
        tournamentId: params.tournament.id,
        squadName: params.registration.teamName,
        type: params.payment.type,
        amount: params.payment.amount,
        gatewayMethod: params.payment.gatewayMethod,
        transactionRef: params.payment.transactionRef,
        status: params.payment.status,
        resubmissionAllowed: Boolean(params.payment.resubmissionAllowed),
        createdAt: params.payment.createdAt,
        updatedAt: params.payment.updatedAt,
      });
    }

    await batch.commit();
  } catch (error) {
    // Non-blocking sync: log diagnostic info if Firebase rules disallow direct client write for unverified session
    console.warn('Firestore client sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncAdminRegistrationToFirestore(params: {
  registrationId: string;
  userId?: string;
  tournamentId?: string;
  status: Registration['status'];
  paymentStatus?: Registration['paymentStatus'];
  playerVerificationStatus?: Registration['playerVerificationStatus'];
  teamApproved?: boolean;
  resubmissionAllowed?: boolean;
  slotNumber: number | null;
  confirmedCount?: number;
}): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const targetDocId =
      params.userId && params.tournamentId
        ? `${params.userId}_${params.tournamentId}`
        : params.registrationId;
    const payload: Record<string, unknown> = {
      status: params.status,
      slotNumber: params.slotNumber,
    };
    if (params.paymentStatus) {
      payload.paymentStatus = params.paymentStatus;
    }
    if (params.playerVerificationStatus) {
      payload.playerVerificationStatus = params.playerVerificationStatus;
    }
    if (typeof params.teamApproved === 'boolean') {
      payload.teamApproved = params.teamApproved;
    }
    if (typeof params.resubmissionAllowed === 'boolean') {
      payload.resubmissionAllowed = params.resubmissionAllowed;
    }
    await updateDoc(doc(db, 'registrations', targetDocId), payload);
    if (params.tournamentId && typeof params.confirmedCount === 'number') {
      await updateDoc(doc(db, 'tournaments', params.tournamentId), {
        confirmedCount: params.confirmedCount,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.warn('Firestore admin registration sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncTournamentToFirestore(tournament: Tournament): Promise<void> {
  if (!auth.currentUser) return;
  const path = `tournaments/${tournament.id}`;
  try {
    await setDoc(
      doc(db, 'tournaments', tournament.id),
      sanitizeFirestoreData({
        id: tournament.id,
        title: tournament.title.slice(0, 80),
        gameId: tournament.gameId || 'freefire',
        gameTitle: (tournament.gameTitle || 'Free Fire MAX').slice(0, 64),
        description: (tournament.description || '').slice(0, 1000),
        mode: tournament.mode,
        gameMode: tournament.gameMode || 'Battle Royale',
        entryType: tournament.entryType,
        entryFee: tournament.entryFee,
        prizePool: tournament.prizePool,
        firstPrize: tournament.firstPrize ?? tournament.prizeDistribution?.first ?? 0,
        secondPrize: tournament.secondPrize ?? tournament.prizeDistribution?.second ?? 0,
        ...(typeof tournament.winnerPrize === 'number' ? { winnerPrize: tournament.winnerPrize } : {}),
        prizeDistribution: tournament.prizeDistribution,
        paymentInstructions: (tournament.paymentInstructions || '').slice(0, 500),
        maxSlots: tournament.maxSlots,
        confirmedCount: tournament.confirmedCount ?? 0,
        waitlistCount: tournament.waitlistCount ?? 0,
        map: tournament.map,
        status: tournament.status,
        published: tournament.published !== false,
        featured: Boolean(tournament.featured),
        registrationClosed: Boolean(tournament.registrationClosed),
        leaderboardPublished: tournament.leaderboardPublished !== false,
        ...(typeof tournament.resultsPublished === 'boolean'
          ? { resultsPublished: tournament.resultsPublished }
          : {}),
        ...(tournament.resultsPublishedAt
          ? { resultsPublishedAt: tournament.resultsPublishedAt }
          : {}),
        registrationOpenAt: tournament.registrationOpenAt || tournament.createdAt,
        registrationDeadline: tournament.registrationDeadline,
        startTime: tournament.startTime,
        roomPublishAt: tournament.roomPublishAt || null,
        roomRevealMinutesBefore:
          typeof tournament.roomRevealMinutesBefore === 'number'
            ? tournament.roomRevealMinutesBefore
            : 15,
        killPointValue: typeof tournament.killPointValue === 'number' ? tournament.killPointValue : 1,
        ...(tournament.positionPoints ? { positionPoints: tournament.positionPoints } : {}),
        ...(Array.isArray(tournament.tieBreakers) ? { tieBreakers: tournament.tieBreakers } : {}),
        ...(Array.isArray(tournament.rules) ? { rules: tournament.rules } : {}),
        bannerUrl: (tournament.bannerUrl || '').slice(0, 1000),
        rulesPublished: tournament.rulesPublished !== false,
        rulesVersion: typeof tournament.rulesVersion === 'number' ? tournament.rulesVersion : 1,
        rulesRequireAck: Boolean(tournament.rulesRequireAck),
        rulesUpdatedAt: tournament.rulesUpdatedAt || tournament.updatedAt,
        ...(tournament.declaredWinners ? { declaredWinners: tournament.declaredWinners } : {}),
        championTeam: tournament.championTeam ?? null,
        winningType: tournament.winningType || 'BOOYAH_BASED',
        rewardPerKill: typeof tournament.rewardPerKill === 'number' ? tournament.rewardPerKill : 0,
        specificMatchRules: tournament.specificMatchRules ? tournament.specificMatchRules.slice(0, 4000) : '',
        createdBy: tournament.createdBy || auth.currentUser.uid,
        createdAt: tournament.createdAt,
        updatedAt: tournament.updatedAt,
      }),
      { merge: true }
    );
  } catch (error) {
    console.warn(`Firestore tournament sync skipped (${path}):`, error instanceof Error ? error.message : String(error));
  }
}

export async function deleteTournamentFromFirestore(tournamentId: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'tournaments', tournamentId));
  } catch (error) {
    console.warn('Firestore tournament delete skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncMatchToFirestore(match: AdminMatch): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'tournament_matches', match.id),
      {
        id: match.id,
        ...(match.matchCode ? { matchCode: match.matchCode } : {}),
        tournamentId: match.tournamentId,
        matchNumber: match.matchNumber,
        title: match.title.slice(0, 80),
        map: match.map.slice(0, 32),
        matchType: (match.matchType || 'Battle Royale').slice(0, 40),
        scheduledAt: match.scheduledAt,
        roomPublishAt: match.roomPublishAt || null,
        status: match.status,
        announcement: (match.announcement || '').slice(0, 280),
        ...(match.startedAt ? { startedAt: match.startedAt } : {}),
        ...(match.endedAt ? { endedAt: match.endedAt } : {}),
        ...(match.finishedAt ? { finishedAt: match.finishedAt } : {}),
        ...(typeof match.killResultsPublished === 'boolean'
          ? { killResultsPublished: match.killResultsPublished }
          : {}),
        ...(match.killResultsPublishedAt ? { killResultsPublishedAt: match.killResultsPublishedAt } : {}),
        hasCredentialsSet: Boolean(match.hasCredentialsSet || (match.roomId && match.roomPassword)),
        ...(match.winnerAnnouncement ? { winnerAnnouncement: match.winnerAnnouncement } : {}),
        ...(match.matchCategory ? { matchCategory: match.matchCategory } : {}),
        ...(match.h2hFormat !== undefined ? { h2hFormat: match.h2hFormat } : {}),
        ...(match.sideA !== undefined ? { sideA: match.sideA } : {}),
        ...(match.sideB !== undefined ? { sideB: match.sideB } : {}),
        ...(typeof match.winnerPrize === 'number' ? { winnerPrize: match.winnerPrize } : {}),
        ...(match.prizeDistributionRule ? { prizeDistributionRule: match.prizeDistributionRule } : {}),
        ...(match.winningSide !== undefined ? { winningSide: match.winningSide } : {}),
        ...(typeof match.winnerDeclared === 'boolean' ? { winnerDeclared: match.winnerDeclared } : {}),
        ...(match.winnerDeclaredAt ? { winnerDeclaredAt: match.winnerDeclaredAt } : {}),
        ...(match.winnerDeclaredBy ? { winnerDeclaredBy: match.winnerDeclaredBy } : {}),
        ...(typeof match.payoutDistributed === 'boolean' ? { payoutDistributed: match.payoutDistributed } : {}),
        ...(match.payoutDistributedAt ? { payoutDistributedAt: match.payoutDistributedAt } : {}),
        ...(Array.isArray(match.payoutRecipients) ? { payoutRecipients: match.payoutRecipients } : {}),
        ...(match.rewardLockKey ? { rewardLockKey: match.rewardLockKey } : {}),
        ...(match.resultPublicationStatus ? { resultPublicationStatus: match.resultPublicationStatus } : {}),
        updatedAt: match.updatedAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore match sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

const PUBLISHED_MATCH_STATUSES = new Set([
  'Room Details Published',
  'Room Open',
  'Live',
  'In Progress',
]);

export async function syncRoomCredentialToFirestore(match: AdminMatch): Promise<void> {
  if (!auth.currentUser) return;
  const credRef = doc(db, 'tournament_matches', match.id, 'credentials', match.id);
  try {
    if (
      !PUBLISHED_MATCH_STATUSES.has(match.status) ||
      !match.roomId?.trim() ||
      !match.roomPassword?.trim()
    ) {
      await deleteDoc(credRef).catch(() => undefined);
      return;
    }
    await setDoc(
      credRef,
      {
        matchId: match.id,
        tournamentId: match.tournamentId,
        roomId: match.roomId.trim().slice(0, 32),
        roomPassword: match.roomPassword.trim().slice(0, 32),
        publishedBy: auth.currentUser.uid,
        updatedAt: match.updatedAt || new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore room credentials sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncResultToFirestore(result: MatchResult): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'results', result.id),
      {
        id: result.id,
        tournamentId: result.tournamentId,
        matchId: result.matchId,
        ...(result.registrationId ? { registrationId: result.registrationId } : {}),
        userId: result.userId,
        ...(result.teamName ? { teamName: result.teamName } : {}),
        ...(result.ign ? { ign: result.ign } : {}),
        ...(typeof result.slotNumber === 'number' ? { slotNumber: result.slotNumber } : {}),
        placement: result.placement,
        kills: result.kills,
        ...(typeof result.killPoints === 'number' ? { killPoints: result.killPoints } : {}),
        ...(typeof result.positionPoints === 'number' ? { positionPoints: result.positionPoints } : {}),
        totalPoints: result.totalPoints,
        status: result.status,
        ...(result.verifiedBy ? { verifiedBy: result.verifiedBy } : {}),
        ...(result.verifiedAt ? { verifiedAt: result.verifiedAt } : {}),
        submittedAt: result.submittedAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore result sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncPaymentToFirestore(payment: Payment): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'payments', payment.id),
      {
        id: payment.id,
        userId: payment.userId,
        ...(payment.userIgn ? { userIgn: payment.userIgn } : {}),
        tournamentId: payment.tournamentId ?? null,
        ...(payment.tournamentTitle ? { tournamentTitle: payment.tournamentTitle } : {}),
        ...(payment.matchId !== undefined ? { matchId: payment.matchId } : {}),
        ...(payment.matchTitle !== undefined ? { matchTitle: payment.matchTitle } : {}),
        ...(payment.slotNumber !== undefined ? { slotNumber: payment.slotNumber } : {}),
        squadName: payment.squadName ?? null,
        type: payment.type,
        amount: payment.amount,
        gatewayMethod: payment.gatewayMethod,
        transactionRef: payment.transactionRef.slice(0, 64),
        status: payment.status,
        ...(payment.adminNote !== undefined ? { adminNote: payment.adminNote } : {}),
        ...(typeof payment.resubmissionAllowed === 'boolean'
          ? { resubmissionAllowed: payment.resubmissionAllowed }
          : {}),
        ...(typeof payment.archivedFromQueue === 'boolean'
          ? { archivedFromQueue: payment.archivedFromQueue }
          : {}),
        ...(payment.archivedAt !== undefined ? { archivedAt: payment.archivedAt } : {}),
        ...(payment.archivedBy !== undefined ? { archivedBy: payment.archivedBy } : {}),
        createdAt: payment.createdAt,
        updatedAt: payment.updatedAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore payment sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncAnnouncementToFirestore(announcement: Announcement): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'announcements', announcement.id),
      {
        id: announcement.id,
        title: announcement.title.slice(0, 100),
        message: announcement.message.slice(0, 600),
        category: announcement.category,
        pinned: Boolean(announcement.pinned),
        createdBy: auth.currentUser.uid,
        createdAt: announcement.createdAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore announcement sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncTournamentRulesToFirestore(params: {
  tournament: Tournament;
  ruleBlocks: TournamentRuleBlock[];
  richText: string;
  published: boolean;
  version: number;
  requireAck: boolean;
  action: TournamentRuleVersionEntry['action'];
  deletedRuleText?: string;
}): Promise<void> {
  if (!auth.currentUser) return;
  const nowIso = params.tournament.rulesUpdatedAt || new Date().toISOString();
  const cleanBlocks = params.ruleBlocks.slice(0, 100).map((b) => ({
    id: b.id,
    kind: b.kind,
    text: b.text.slice(0, 600),
    updatedAt: b.updatedAt || nowIso,
  }));
  const cleanRichText = params.richText.slice(0, 15000);
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'tournament_rules', params.tournament.id),
      {
        tournamentId: params.tournament.id,
        published: params.published,
        version: params.version,
        requireAck: params.requireAck,
        richText: cleanRichText,
        ruleBlocks: cleanBlocks,
        updatedBy: auth.currentUser.uid,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    batch.set(
      doc(db, 'tournament_rules', params.tournament.id, 'history', `v${params.version}_${Date.now()}`),
      {
        tournamentId: params.tournament.id,
        version: params.version,
        action: params.action,
        published: params.published,
        requireAck: params.requireAck,
        richTextSnapshot: cleanRichText,
        ruleBlocksSnapshot: cleanBlocks,
        deletedRuleText: params.deletedRuleText ? params.deletedRuleText.slice(0, 600) : null,
        updatedBy: auth.currentUser.uid,
        updatedByName: (params.tournament.rulesUpdatedBy || 'Admin').slice(0, 48),
        updatedAt: nowIso,
      }
    );
    await batch.commit();
  } catch (error) {
    console.warn('Firestore tournament rules sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncRuleAcknowledgementToFirestore(params: {
  tournamentId: string;
  version: number;
  acceptedAt: string;
}): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const ackId = `${uid}_${params.tournamentId}`;
  try {
    await setDoc(
      doc(db, 'rule_acknowledgements', ackId),
      {
        id: ackId,
        tournamentId: params.tournamentId,
        userId: uid,
        version: params.version,
        acceptedAt: params.acceptedAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore rule acknowledgement sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncSupportSettingsToFirestore(settings: SupportSettings): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'platform_settings', 'support'),
      {
        supportPhone: settings.supportPhone.slice(0, 24),
        whatsappNumber: settings.whatsappNumber.slice(0, 24),
        supportEmail: settings.supportEmail.slice(0, 120),
        whatsappEnabled: Boolean(settings.whatsappEnabled),
        supportMessage: settings.supportMessage.slice(0, 500),
        updatedAt: settings.updatedAt,
        updatedBy: settings.updatedBy.slice(0, 160),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore support settings sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncPaymentSettingsToFirestore(settings: PaymentSettings): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'platform_settings', 'payment'),
      {
        upiId: settings.upiId.slice(0, 100),
        qrCodeUrl: settings.qrCodeUrl.slice(0, 140000),
        paymentInstructions: settings.paymentInstructions.slice(0, 600),
        upiPaymentEnabled: Boolean(settings.upiPaymentEnabled),
        updatedAt: settings.updatedAt,
        updatedBy: settings.updatedBy.slice(0, 160),
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore payment settings sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncUtrResubmissionToFirestore(params: {
  registration: Registration;
  payment: Payment;
}): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  try {
    const batch = writeBatch(db);
    const regDocId = `${uid}_${params.registration.tournamentId}`;
    batch.update(doc(db, 'registrations', regDocId), {
      paymentStatus: 'Pending',
      paymentId: params.payment.id,
      transactionRef: params.payment.transactionRef,
      resubmissionAllowed: false,
      status: 'Pending Payment',
    });
    batch.set(doc(db, 'payments', params.payment.id), {
      id: params.payment.id,
      userId: uid,
      tournamentId: params.registration.tournamentId,
      squadName: params.registration.teamName,
      type: params.payment.type,
      amount: params.payment.amount,
      gatewayMethod: params.payment.gatewayMethod,
      transactionRef: params.payment.transactionRef,
      status: params.payment.status,
      resubmissionAllowed: false,
      resubmittedFromPaymentId: params.payment.resubmittedFromPaymentId ?? null,
      createdAt: params.payment.createdAt,
      updatedAt: params.payment.updatedAt,
    });
    await batch.commit();
  } catch (error) {
    console.warn('Firestore UTR resubmission sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncBracketMatchesToFirestore(
  matches: BracketMatch[],
  championTeam?: string | null,
  tournamentId?: string
): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    for (const m of matches.slice(0, 30)) {
      batch.set(
        doc(db, 'bracket_matches', m.id),
        {
          id: m.id,
          tournamentId: m.tournamentId,
          round: m.round,
          roundOrder: m.roundOrder,
          matchNumber: m.matchNumber,
          label: m.label.slice(0, 60),
          nextMatchId: m.nextMatchId ?? null,
          nextSlot: m.nextSlot ?? null,
          teamARegId: m.teamARegId ?? null,
          teamAName: m.teamAName.slice(0, 60),
          teamASeed: m.teamASeed ?? null,
          teamBRegId: m.teamBRegId ?? null,
          teamBName: m.teamBName.slice(0, 60),
          teamBSeed: m.teamBSeed ?? null,
          scoreA: m.scoreA ?? null,
          scoreB: m.scoreB ?? null,
          winnerRegId: m.winnerRegId ?? null,
          winnerName: m.winnerName ? m.winnerName.slice(0, 60) : null,
          status: m.status,
          scheduledAt: m.scheduledAt ?? null,
          updatedAt: m.updatedAt || new Date().toISOString(),
        },
        { merge: true }
      );
    }
    if (tournamentId && championTeam !== undefined) {
      batch.update(doc(db, 'tournaments', tournamentId), {
        championTeam: championTeam ? championTeam.slice(0, 60) : null,
        updatedAt: new Date().toISOString(),
      });
    }
    await batch.commit();
  } catch (error) {
    console.warn('Firestore bracket sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function deleteTournamentBracketFromFirestore(
  matchIds: string[],
  tournamentId?: string
): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const batch = writeBatch(db);
    for (const id of matchIds.slice(0, 30)) {
      batch.delete(doc(db, 'bracket_matches', id));
    }
    if (tournamentId) {
      batch.update(doc(db, 'tournaments', tournamentId), {
        championTeam: null,
        updatedAt: new Date().toISOString(),
      });
    }
    await batch.commit();
  } catch (error) {
    console.warn('Firestore bracket delete skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function syncSponsorMatchToFirestore(match: SponsorMatch): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(
      doc(db, 'sponsor_matches', match.id),
      {
        id: match.id,
        title: match.title.slice(0, 100),
        sponsorName: match.sponsorName.slice(0, 80),
        sponsorType: match.sponsorType,
        sponsorHandle: (match.sponsorHandle || '').slice(0, 80),
        sponsorDescription: (match.sponsorDescription || '').slice(0, 600),
        sponsorLogoUrl: (match.sponsorLogoUrl || '').slice(0, 140000),
        bannerLabel: (match.bannerLabel || `Sponsored by ${match.sponsorName}`).slice(0, 120),
        instagramUrl: (match.instagramUrl || '').slice(0, 300),
        youtubeUrl: (match.youtubeUrl || '').slice(0, 300),
        youtubeLiveUrl: (match.youtubeLiveUrl || '').slice(0, 300),
        isLive: Boolean(match.isLive),
        attachedTournamentId: match.attachedTournamentId ?? null,
        attachedTournamentTitle: match.attachedTournamentTitle
          ? match.attachedTournamentTitle.slice(0, 100)
          : null,
        scheduledAt: match.scheduledAt,
        prizeInfo: (match.prizeInfo || '').slice(0, 160),
        published: Boolean(match.published),
        createdAt: match.createdAt,
        updatedAt: match.updatedAt,
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('Firestore sponsor match sync skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function deleteSponsorMatchFromFirestore(matchId: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'sponsor_matches', matchId));
  } catch (error) {
    console.warn('Firestore sponsor match delete skipped:', error instanceof Error ? error.message : String(error));
  }
}


