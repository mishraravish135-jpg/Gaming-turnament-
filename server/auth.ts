import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { getDb, saveDb } from './db.ts';
import {
  getClientIp,
  getVaultKeys,
  isRuntimeAuthorizedOwnerEmail,
  trackUnauthorizedProbe,
} from './security.ts';
import {
  ALL_ADMIN_SECTIONS,
  DEFAULT_SUB_ADMIN_SECTIONS,
  type AdminAccount,
  type AdminSectionId,
  type AdminSessionRecord,
  type PublicAdminAccount,
  type PublicUser,
  type User,
} from './types.ts';

export function normalizeSectionPermissions(
  raw: unknown,
  isOwner: boolean
): AdminSectionId[] {
  if (isOwner) return [...ALL_ADMIN_SECTIONS];
  if (!Array.isArray(raw)) return [...DEFAULT_SUB_ADMIN_SECTIONS];
  const validSet = new Set<AdminSectionId>(ALL_ADMIN_SECTIONS);
  const filtered = raw
    .map((item) => String(item).trim() as AdminSectionId)
    .filter((id) => validSet.has(id));
  return Array.from(new Set(filtered));
}

export function getEffectiveAdminPermissions(admin: AdminAccount): AdminSectionId[] {
  if (admin.isOwner) return [...ALL_ADMIN_SECTIONS];
  if (Array.isArray(admin.permissions)) {
    return normalizeSectionPermissions(admin.permissions, false);
  }
  return [...DEFAULT_SUB_ADMIN_SECTIONS];
}

export function hasAdminSection(
  admin: AdminAccount | undefined,
  ...sections: AdminSectionId[]
): boolean {
  if (
    !admin ||
    !admin.active ||
    admin.status === 'suspended' ||
    admin.status === 'revoked' ||
    admin.role !== 'admin'
  ) {
    return false;
  }
  if (admin.isOwner) return true;
  const perms = getEffectiveAdminPermissions(admin);
  return sections.some((s) => perms.includes(s));
}

function getPlayerTokenSecret(): string {
  return getVaultKeys().playerTokenSecret;
}

function getAdminTokenSecret(): string {
  return getVaultKeys().adminTokenSecret;
}

export const AUTHORIZED_OWNER_EMAILS = new Set([
  'mishraravish135@gmail.com',
  'mishraravih135@gmail.com',
  ...(process.env.BOOYAH_OWNER_EMAIL ? [process.env.BOOYAH_OWNER_EMAIL.trim().toLowerCase()] : []),
]);

export function isAuthorizedOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return isRuntimeAuthorizedOwnerEmail(email);
}

export const AUTHORIZED_OWNER_EMAIL = (
  process.env.BOOYAH_OWNER_EMAIL || 'mishraravish135@gmail.com'
)
  .trim()
  .toLowerCase();

const firebaseAdminApp =
  firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id'
    ? getApps().length
      ? getApp()
      : initializeApp({ projectId: firebaseConfig.projectId })
    : null;

let customFirebaseTokenVerifierForTests:
  | ((idToken: string) => Promise<DecodedIdToken | null>)
  | null = null;

export function setFirebaseTokenVerifierForTests(
  verifier: ((idToken: string) => Promise<DecodedIdToken | null>) | null
): void {
  customFirebaseTokenVerifierForTests = verifier;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const trimmed = idToken.trim();
  if (!trimmed) return null;
  if (customFirebaseTokenVerifierForTests) {
    return await customFirebaseTokenVerifierForTests(trimmed);
  }
  if (!firebaseAdminApp) return null;
  if (trimmed.split('.').length !== 3) {
    return null;
  }
  try {
    return await getFirebaseAdminAuth(firebaseAdminApp).verifyIdToken(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('Decoding Firebase ID token failed')) {
      console.warn('[FirebaseAdminAuth] verifyIdToken failed:', msg);
    }
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface PlayerTokenPayload {
  userId: string;
  role: 'player';
  scope: 'player';
  exp: number;
}

interface AdminTokenPayload {
  sessionId: string;
  adminId: string;
  uid: string;
  role: 'admin';
  scope: 'admin';
  exp: number;
}

export function signToken(userId: string, _role?: string): string {
  // Player tokens are strictly scoped to 'player' and can NEVER grant Admin access
  const payload: PlayerTokenPayload = {
    userId,
    role: 'player',
    scope: 'player',
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getPlayerTokenSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token: string): PlayerTokenPayload | null {
  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getPlayerTokenSecret())
      .update(data)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as PlayerTokenPayload;
    if (!parsed.userId || parsed.scope !== 'player' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signAdminSessionToken(session: AdminSessionRecord): string {
  const payload: AdminTokenPayload = {
    sessionId: session.sessionId,
    adminId: session.adminId,
    uid: session.uid,
    role: 'admin',
    scope: 'admin',
    exp: session.expiresAt,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getAdminTokenSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminTokenPayload | null {
  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getAdminTokenSecret())
      .update(data)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!parsed.sessionId || !parsed.adminId || parsed.scope !== 'admin' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: User): PublicUser {
  const { passwordHash: _removed, ...rest } = user;
  return rest;
}

export function sanitizeAdmin(admin: AdminAccount): PublicAdminAccount {
  const { passwordHash, ...rest } = admin;
  return {
    ...rest,
    status: admin.status || (admin.active ? 'active' : 'revoked'),
    hasPassword: Boolean(passwordHash),
    permissions: getEffectiveAdminPermissions(admin),
  };
}

export function adminAccountToActorUser(admin: AdminAccount): User {
  return {
    id: admin.id,
    booyahId: 'BYH-ADMIN',
    email: admin.email,
    passwordHash: '',
    role: 'admin',
    status: 'active',
    ign: admin.displayName,
    ffUid: '0000000000',
    avatarUrl: '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
    rankLevel: 'Administrator',
    pointsBalance: 0,
    walletBalance: 0,
    referralCode: 'ADMIN',
    referredBy: null,
    badges: admin.isOwner ? ['Project Owner', 'Verified Admin'] : ['Verified Admin'],
    stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: admin.createdAt,
  };
}

export interface AuthedRequest extends Request {
  currentUser?: User;
  currentAdmin?: AdminAccount;
  adminSession?: AdminSessionRecord;
}

export function extractAuthUser(req: Request): User | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) return null;
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.userId);
  if (!user || user.role !== 'player') return null;
  return user;
}

export async function resolveAuthUser(req: Request): Promise<User | null> {
  const localUser = extractAuthUser(req);
  if (localUser) return localUser;

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || verifyAdminSessionToken(token)) return null;

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded || !decoded.uid || decoded.email_verified === false) return null;

  const cleanEmail = (decoded.email || '').trim().toLowerCase();
  const db = getDb();

  // Never resolve an Administrator / Project Owner account as an ordinary player
  if (
    (cleanEmail && isAuthorizedOwnerEmail(cleanEmail)) ||
    (cleanEmail && db.admin_accounts.some((a) => a.email.toLowerCase() === cleanEmail)) ||
    db.admin_accounts.some((a) => a.uid === decoded.uid)
  ) {
    return null;
  }

  const byUid = db.users.find((u) => u.role === 'player' && u.firebaseUid === decoded.uid);
  if (byUid) return byUid;

  const identity = (db.player_identities || []).find((i) => i.firebaseUid === decoded.uid);
  if (identity) {
    const linked = db.users.find((u) => u.role === 'player' && u.id === identity.userId);
    if (linked) return linked;
  }

  if (cleanEmail) {
    const byEmail = db.users.find(
      (u) => u.role === 'player' && u.email.toLowerCase() === cleanEmail
    );
    if (byEmail && (!byEmail.firebaseUid || byEmail.firebaseUid === decoded.uid)) {
      return byEmail;
    }
  }

  return null;
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = await resolveAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Account suspended for fair-play review. Contact support.' });
    return;
  }
  req.currentUser = user;
  next();
}

export async function resolveVerifiedAdmin(
  req: Request
): Promise<{ admin: AdminAccount; session: AdminSessionRecord } | null> {
  const adminTokenHeader =
    (req.headers['x-admin-authorization'] as string | undefined) || req.headers.authorization;
  if (!adminTokenHeader || !adminTokenHeader.startsWith('Bearer ')) return null;
  const token = adminTokenHeader.slice(7).trim();
  const db = getDb();

  // 1. Check server-tracked Admin Session Token (bound to verified Firebase Auth / Owner Setup)
  const sessionPayload = verifyAdminSessionToken(token);
  if (sessionPayload) {
    const session = db.admin_sessions.find((s) => s.sessionId === sessionPayload.sessionId);
    if (!session || session.revoked || session.expiresAt < Date.now()) {
      return null;
    }
    const admin = db.admin_accounts.find(
      (a) =>
        a.id === session.adminId &&
        a.active &&
        a.status !== 'suspended' &&
        a.status !== 'revoked' &&
        a.role === 'admin'
    );
    if (!admin) return null;
    const effectivePerms = getEffectiveAdminPermissions(admin);
    return {
      admin: { ...admin, permissions: effectivePerms },
      session: { ...session, permissions: effectivePerms },
    };
  }

  // 2. Fallback: Direct Firebase ID Token with Custom Claims / Verified Admin Registry
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) return null;
  const cleanEmail = (decoded.email || '').trim().toLowerCase();
  const emailVerified = Boolean(decoded.email_verified);
  const hasCustomAdminClaim = decoded.admin === true || decoded.role === 'admin';

  // Never allow a normal player account to escalate via Firebase token without admin verification
  const isPlayerOnly = db.users.some(
    (u) => u.email.toLowerCase() === cleanEmail && u.role === 'player'
  );
  if (isPlayerOnly && !hasCustomAdminClaim) return null;

  const matchedAdmin = db.admin_accounts.find(
    (a) =>
      a.active &&
      a.status !== 'suspended' &&
      a.status !== 'revoked' &&
      (a.uid === decoded.uid || (cleanEmail && a.email.toLowerCase() === cleanEmail))
  );
  const anyAdminMatch = db.admin_accounts.find(
    (a) => a.uid === decoded.uid || (cleanEmail && a.email.toLowerCase() === cleanEmail)
  );
  if (anyAdminMatch && (!anyAdminMatch.active || anyAdminMatch.status === 'suspended' || anyAdminMatch.status === 'revoked')) {
    return null;
  }
  const isOwnerUser = Boolean(cleanEmail && isAuthorizedOwnerEmail(cleanEmail) && emailVerified);
  if (!matchedAdmin && !hasCustomAdminClaim && !isOwnerUser) return null;

  const authTimeMs = (decoded.auth_time || Math.floor(Date.now() / 1000)) * 1000;
  const issuedAtMs = (decoded.iat || decoded.auth_time || Math.floor(Date.now() / 1000)) * 1000;
  const recentActivityMs = Math.max(authTimeMs, issuedAtMs);
  const timeoutMs = (db.admin_settings?.sessionTimeoutMinutes || 30) * 60 * 1000;
  if (Date.now() - recentActivityMs > timeoutMs) return null;

  const effectiveAdmin: AdminAccount = matchedAdmin
    ? { ...matchedAdmin, permissions: getEffectiveAdminPermissions(matchedAdmin) }
    : {
        id: `adm_${decoded.uid}`,
        uid: decoded.uid,
        email: cleanEmail,
        displayName: decoded.name || 'ARENA_ADMIN',
        passwordHash: '',
        role: 'admin',
        isOwner: isOwnerUser,
        active: true,
        permissions: isOwnerUser ? [...ALL_ADMIN_SECTIONS] : [...DEFAULT_SUB_ADMIN_SECTIONS],
        grantedBy: hasCustomAdminClaim ? 'firebase_custom_claim' : 'firebase_owner',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

  const syntheticSession: AdminSessionRecord = {
    sessionId: `fb_${decoded.uid}_${decoded.auth_time || 0}`,
    adminId: effectiveAdmin.id,
    uid: decoded.uid,
    email: cleanEmail,
    displayName: effectiveAdmin.displayName,
    isOwner: effectiveAdmin.isOwner,
    permissions: getEffectiveAdminPermissions(effectiveAdmin),
    authMethod: 'firebase_email',
    customClaimsVerified: hasCustomAdminClaim,
    createdAt: authTimeMs,
    expiresAt: authTimeMs + timeoutMs,
    reauthenticatedAt: authTimeMs,
    revoked: false,
  };

  return { admin: effectiveAdmin, session: syntheticSession };
}

export async function requireAdminAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Reject normal player tokens (HMAC or Firebase) immediately with 403 and log probe attempt
  const playerUser = await resolveAuthUser(req);
  if (playerUser) {
    try {
      const db = getDb();
      trackUnauthorizedProbe(db, {
        ip: getClientIp(req),
        actorId: playerUser.id,
        actorEmail: playerUser.email,
        route: req.originalUrl,
        detail: `Player token attempted Admin endpoint ${req.method} ${req.originalUrl}`,
      });
      saveDb(db);
    } catch {
      // Do not block 403 response if probe logging fails
    }
    res.status(403).json({
      error: 'Forbidden: Player accounts do not have Administrator privileges.',
    });
    return;
  }

  const resolved = await resolveVerifiedAdmin(req);
  if (!resolved) {
    res.status(401).json({
      error: 'Administrator authentication required or session expired.',
    });
    return;
  }

  const db = getDb();
  if (!resolved.admin.isOwner && db.admin_settings?.emergencyLockdown) {
    res.status(423).json({
      code: 'SYSTEM_LOCKDOWN',
      error:
        db.admin_settings.lockdownReason ||
        'Emergency System Lockdown is active. Only the verified Project Owner can access Admin controls.',
    });
    return;
  }

  req.currentAdmin = resolved.admin;
  req.adminSession = resolved.session;
  req.currentUser = adminAccountToActorUser(resolved.admin);
  next();
}

export function requireRecentReauth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.adminSession || !req.currentAdmin) {
    res.status(401).json({ error: 'Administrator session required.' });
    return;
  }
  const db = getDb();
  const reauthWindowMs = (db.admin_settings?.reauthWindowMinutes || 10) * 60 * 1000;
  const elapsed = Date.now() - req.adminSession.reauthenticatedAt;
  if (elapsed > reauthWindowMs) {
    res.status(401).json({
      code: 'REAUTH_REQUIRED',
      error: 'Reauthentication required: Please re-enter your Administrator password for this sensitive action.',
    });
    return;
  }
  next();
}

export function requireProjectOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.currentAdmin) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  if (!req.currentAdmin.isOwner) {
    try {
      const db = getDb();
      trackUnauthorizedProbe(db, {
        ip: getClientIp(req),
        actorId: req.currentAdmin.id,
        actorEmail: req.currentAdmin.email,
        route: req.originalUrl,
        detail: `Sub-Admin (${req.currentAdmin.email}) attempted Owner-exclusive route ${req.method} ${req.originalUrl}`,
      });
      saveDb(db);
    } catch {
      // ignore logging error
    }
    res.status(403).json({
      error: 'Forbidden: Only the authorized Project Owner can perform this operation.',
    });
    return;
  }
  next();
}

export function requireAdminSection(...sections: AdminSectionId[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentAdmin) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (!hasAdminSection(req.currentAdmin, ...sections)) {
      try {
        const db = getDb();
        trackUnauthorizedProbe(db, {
          ip: getClientIp(req),
          actorId: req.currentAdmin.id,
          actorEmail: req.currentAdmin.email,
          route: req.originalUrl,
          detail: `Sub-Admin (${req.currentAdmin.email}) attempted unauthorized section(s) [${sections.join(', ')}]`,
        });
        saveDb(db);
      } catch {
        // ignore logging error
      }
      res.status(403).json({
        error: `Forbidden: Your Admin account lacks permission for section(s) ${sections.join(', ')}. Contact the Project Owner.`,
      });
      return;
    }
    next();
  };
}

export function revokeAllNonOwnerSessions(db: ReturnType<typeof getDb>): number {
  let count = 0;
  for (const session of db.admin_sessions || []) {
    if (!session.isOwner && !session.revoked) {
      session.revoked = true;
      count += 1;
    }
  }
  return count;
}

export function createAdminSession(
  admin: AdminAccount,
  authMethod: AdminSessionRecord['authMethod'],
  customClaimsVerified: boolean
): { session: AdminSessionRecord; token: string } {
  const db = getDb();
  const timeoutMs = (db.admin_settings?.sessionTimeoutMinutes || 30) * 60 * 1000;
  const now = Date.now();
  const permissions = getEffectiveAdminPermissions(admin);
  const session: AdminSessionRecord = {
    sessionId: crypto.randomBytes(20).toString('hex'),
    adminId: admin.id,
    uid: admin.uid,
    email: admin.email,
    displayName: admin.displayName,
    isOwner: admin.isOwner,
    permissions,
    authMethod,
    customClaimsVerified,
    createdAt: now,
    expiresAt: now + timeoutMs,
    reauthenticatedAt: now,
    revoked: false,
  };
  db.admin_sessions = db.admin_sessions.filter((s) => !s.revoked && s.expiresAt > now).slice(-25);
  db.admin_sessions.push(session);
  saveDb(db);
  return { session, token: signAdminSessionToken(session) };
}

// Keep legacy middleware name alias for compatibility
export const requireAdmin = requireAdminAuth;
