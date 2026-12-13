import { generateId } from './db.ts';
import type {
  AiAlertItem,
  AiCapturedError,
  AiErrorFeature,
  AiLogEventType,
  AiModuleId,
  AiSystemLogEntry,
  BooyahDatabase,
} from './types.ts';

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /("?(?:password|passwordHash|secret|token|apiKey|idToken|privateKey|credential)"?\s*:\s*)"[^"]*"/gi,
];

export function sanitizeLogText(raw: string | null | undefined, maxLen = 600): string {
  if (!raw) return '';
  let text = String(raw);
  for (const pat of SECRET_PATTERNS) {
    text = text.replace(pat, (match, prefix) =>
      prefix ? `${prefix}"[REDACTED]"` : '[REDACTED]'
    );
  }
  return text.trim().slice(0, maxLen);
}

export function appendAiLog(
  db: BooyahDatabase,
  entry: {
    module: AiModuleId;
    eventType: AiLogEventType;
    actor: string;
    summary: string;
    details?: string;
    modelUsed?: string | null;
    durationMs?: number;
    status?: 'ok' | 'warning' | 'error';
  }
): AiSystemLogEntry {
  if (!Array.isArray(db.ai_system_logs)) db.ai_system_logs = [];
  const log: AiSystemLogEntry = {
    id: generateId('ailog'),
    timestamp: new Date().toISOString(),
    module: entry.module,
    eventType: entry.eventType,
    actor: sanitizeLogText(entry.actor, 120) || 'system',
    summary: sanitizeLogText(entry.summary, 240),
    details: sanitizeLogText(entry.details || '', 1200),
    modelUsed: entry.modelUsed ?? null,
    durationMs: entry.durationMs,
    status: entry.status || 'ok',
  };
  db.ai_system_logs.unshift(log);
  if (db.ai_system_logs.length > 250) {
    db.ai_system_logs = db.ai_system_logs.slice(0, 250);
  }
  return log;
}

export function raiseAiAlert(
  db: BooyahDatabase,
  input: {
    dedupeKey: string;
    severity: 'critical' | 'warning' | 'info';
    category: string;
    title: string;
    message: string;
    cooldownMinutes?: number;
  }
): AiAlertItem | null {
  if (!Array.isArray(db.ai_alerts)) db.ai_alerts = [];
  const cooldownMs = (input.cooldownMinutes ?? 20) * 60 * 1000;
  const now = Date.now();
  const normalizedKey = sanitizeLogText(input.dedupeKey, 120);
  const recentSame = db.ai_alerts.find(
    (a) =>
      a.dedupeKey === normalizedKey &&
      !a.acknowledged &&
      now - new Date(a.createdAt).getTime() < cooldownMs
  );
  if (recentSame) {
    return null;
  }

  const alert: AiAlertItem = {
    id: generateId('aialrt'),
    dedupeKey: normalizedKey,
    severity: input.severity,
    category: sanitizeLogText(input.category, 80),
    title: sanitizeLogText(input.title, 180),
    message: sanitizeLogText(input.message, 500),
    createdAt: new Date().toISOString(),
    acknowledged: false,
    acknowledgedBy: null,
    acknowledgedAt: null,
  };
  db.ai_alerts.unshift(alert);
  if (db.ai_alerts.length > 100) {
    db.ai_alerts = db.ai_alerts.slice(0, 100);
  }
  return alert;
}

export function inferErrorFeature(rawMessage: string, url?: string | null): AiErrorFeature {
  const combined = `${rawMessage} ${url || ''}`.toLowerCase();
  if (/admin.*login|reauth|verify-owner|set-owner-password|session/.test(combined)) {
    return 'admin_login';
  }
  if (/squad|register|registration|utr|slot/.test(combined)) {
    return 'registration_popup';
  }
  if (/firebase|firestore|permission[-_ ]denied|auth\/|owner/.test(combined)) {
    return 'firebase_owner';
  }
  if (/upi|payment|wallet|refund/.test(combined)) {
    return 'payments';
  }
  if (/navigate|route|history|404|url/.test(combined)) {
    return 'navigation';
  }
  if (/db|database|json|read|write/.test(combined)) {
    return 'database';
  }
  if (/fetch|api|network|timeout|500|502|503/.test(combined)) {
    return 'api';
  }
  if (/render|react|undefined|null|typeerror|referenceerror/.test(combined)) {
    return 'ui';
  }
  return 'other';
}

export function recordRuntimeError(
  db: BooyahDatabase,
  input: {
    source: 'frontend' | 'backend' | 'firebase' | 'api';
    feature?: AiErrorFeature;
    message: string;
    stack?: string | null;
    url?: string | null;
    statusCode?: number | null;
  }
): AiCapturedError {
  if (!Array.isArray(db.ai_error_events)) db.ai_error_events = [];
  const cleanMsg = sanitizeLogText(input.message, 400) || 'Unknown runtime error';
  const feature = input.feature || inferErrorFeature(cleanMsg, input.url);
  const cleanStack = input.stack ? sanitizeLogText(input.stack, 1200) : null;
  const cleanUrl = input.url ? sanitizeLogText(input.url, 220) : null;
  const nowIso = new Date().toISOString();

  const existing = db.ai_error_events.find(
    (e) =>
      !e.resolved &&
      e.source === input.source &&
      e.feature === feature &&
      e.message.toLowerCase() === cleanMsg.toLowerCase()
  );

  if (existing) {
    existing.occurrences += 1;
    existing.lastSeenAt = nowIso;
    if (cleanStack) existing.stack = cleanStack;
    if (input.statusCode) existing.statusCode = input.statusCode;

    if (existing.occurrences >= 3) {
      raiseAiAlert(db, {
        dedupeKey: `repeated_bug:${feature}:${existing.id}`,
        severity: 'critical',
        category: 'Repeated Bug',
        title: `Repeated error in ${feature} (${existing.occurrences}x)`,
        message: cleanMsg,
        cooldownMinutes: 30,
      });
    }
    return existing;
  }

  const created: AiCapturedError = {
    id: generateId('err'),
    timestamp: nowIso,
    source: input.source,
    feature,
    message: cleanMsg,
    stack: cleanStack,
    url: cleanUrl,
    statusCode: input.statusCode ?? null,
    occurrences: 1,
    lastSeenAt: nowIso,
    resolved: false,
  };
  db.ai_error_events.unshift(created);
  if (db.ai_error_events.length > 150) {
    db.ai_error_events = db.ai_error_events.slice(0, 150);
  }

  if (input.source === 'firebase' || feature === 'firebase_owner') {
    raiseAiAlert(db, {
      dedupeKey: `firebase_err:${cleanMsg.slice(0, 60)}`,
      severity: 'warning',
      category: 'Firebase Alert',
      title: 'Firebase error detected',
      message: cleanMsg,
      cooldownMinutes: 15,
    });
  } else if (input.source === 'backend' || (input.statusCode && input.statusCode >= 500)) {
    raiseAiAlert(db, {
      dedupeKey: `server_err:${feature}:${cleanMsg.slice(0, 50)}`,
      severity: 'warning',
      category: 'Backend Error',
      title: `Server error in ${feature}`,
      message: cleanMsg,
      cooldownMinutes: 15,
    });
  }

  return created;
}
