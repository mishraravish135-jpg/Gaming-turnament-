import { reportClientError } from './aiTelemetry';
import { auth } from './firebase';
import { dispatchFirebaseApi, FirebaseRouterError } from './firebaseApiRouter';

const LEGACY_TOKEN_KEY = 'booyah_arena_token';
const LEGACY_ADMIN_TOKEN_KEY = 'booyah_arena_admin_session';

export class AdminApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  return auth.currentUser ? 'firebase_auth' : null;
}

export function setStoredToken(_token: string | null): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore storage access errors
  }
}

export function getAdminToken(): string | null {
  return auth.currentUser ? 'firebase_admin_auth' : null;
}

export function setAdminToken(_token: string | null): void {
  try {
    localStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
    sessionStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage access errors
  }
}

export function extractReadableErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string;
        code?: string;
        operationType?: string;
        path?: string | null;
        authInfo?: { emailVerified?: boolean | null; userId?: string | null };
      };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        const inner = parsed.error.trim();
        const opCtx = [parsed.operationType, parsed.path].filter(Boolean).join(' ');
        const codeTag = parsed.code || 'permission-denied';
        if (/missing or insufficient permissions|permission-denied/i.test(inner)) {
          if (parsed.authInfo?.emailVerified === false || (auth.currentUser && !auth.currentUser.emailVerified)) {
            return `Firestore [${codeTag}]${opCtx ? ` on ${opCtx}` : ''}: Please verify your email address first using the link sent to your inbox, then refresh verification status.`;
          }
          return `Firestore [${codeTag}]${opCtx ? ` on ${opCtx}` : ''}: Missing or insufficient permissions (${inner}).`;
        }
        return opCtx ? `[${parsed.code || 'firestore'}] (${opCtx}): ${inner}` : inner;
      }
    } catch {
      // Fall through if not valid JSON
    }
  }

  if (/missing or insufficient permissions|permission-denied/i.test(trimmed)) {
    const rawCode = (err as { code?: string })?.code || 'permission-denied';
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      return `Firestore [${rawCode}]: Please verify your email address first using the link sent to your inbox, then refresh verification status.`;
    }
    return `Firestore [${rawCode}]: ${trimmed}`;
  }

  return trimmed;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  try {
    const routed = await dispatchFirebaseApi<T>(path, options, false);
    if (routed.handled) {
      return routed.data as T;
    }
  } catch (err) {
    const readable = extractReadableErrorMessage(err);
    if (err instanceof FirebaseRouterError) {
      if (err.status >= 500) {
        reportClientError('firebase', 'database', `${path}: ${readable}`, err, err.status);
      }
      throw new Error(readable);
    }
    throw new Error(readable);
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (auth.currentUser && !headers.has('Authorization')) {
    const idToken = await auth.currentUser.getIdToken().catch(() => null);
    if (idToken) headers.set('Authorization', `Bearer ${idToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) throw new Error('Export failed');
    return (await res.text()) as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (data as { error?: string }).error || `Request failed (${res.status})`;
    if (res.status >= 500 && !path.includes('/telemetry/')) {
      reportClientError('api', 'api', `${path}: ${errMsg}`, undefined, res.status);
    }
    throw new Error(errMsg);
  }
  return data as T;
}

export async function adminApiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  try {
    const routed = await dispatchFirebaseApi<T>(path, options, true);
    if (routed.handled) {
      return routed.data as T;
    }
  } catch (err) {
    const readable = extractReadableErrorMessage(err);
    if (err instanceof FirebaseRouterError) {
      if (err.status >= 500) {
        reportClientError('firebase', 'database', `${path}: ${readable}`, err, err.status);
      }
      throw new AdminApiError(readable, err.status, err.code);
    }
    const rawCode = (err as { code?: string })?.code;
    const inferredStatus =
      rawCode === 'permission-denied' || /permission-denied|missing or insufficient permissions/i.test(readable)
        ? 403
        : rawCode === 'unauthenticated'
        ? 401
        : 500;
    throw new AdminApiError(readable, inferredStatus, rawCode);
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (auth.currentUser && !headers.has('Authorization')) {
    const idToken = await auth.currentUser.getIdToken().catch(() => null);
    if (idToken) headers.set('Authorization', `Bearer ${idToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) {
      throw new AdminApiError('Export failed', res.status);
    }
    return (await res.text()) as unknown as T;
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    const errMsg = data.error || `Request failed (${res.status})`;
    if (res.status >= 500 && !path.includes('/telemetry/')) {
      reportClientError('api', 'api', `${path}: ${errMsg}`, undefined, res.status);
    }
    throw new AdminApiError(errMsg, res.status, data.code);
  }
  return data as T;
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeRemaining(targetIso: string): string {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return '00:00:00';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${pad(days)}d ${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function getSegmentedCountdown(targetIso: string): {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  expired: boolean;
} {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) {
    return { days: '00', hours: '00', minutes: '00', seconds: '00', expired: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    days: pad(days),
    hours: pad(hrs),
    minutes: pad(mins),
    seconds: pad(secs),
    expired: false,
  };
}

export function fileToCompressedBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxWidth = 1200;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
