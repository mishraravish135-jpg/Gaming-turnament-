export type ClientTelemetrySource = 'client_js' | 'ui_boundary' | 'api' | 'firebase';

export type ClientTelemetryFeature =
  | 'admin_login'
  | 'registration_popup'
  | 'firebase_owner'
  | 'navigation'
  | 'payments'
  | 'database'
  | 'api'
  | 'ui'
  | 'other';

const recentReports = new Map<string, number>();
let listenersInstalled = false;

function sanitizeClientText(input: string, maxLen = 260): string {
  return String(input || '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/(password|token|secret)\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1=[REDACTED]')
    .slice(0, maxLen);
}

function isIgnoredNoise(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('websocket') ||
    lower.includes('vite') ||
    lower.includes('hmr') ||
    lower.includes('resizeobserver loop')
  );
}

export function reportClientError(
  source: ClientTelemetrySource,
  feature: ClientTelemetryFeature,
  message: string,
  err?: unknown,
  statusCode?: number
): void {
  if (typeof window === 'undefined') return;
  const cleanMsg = sanitizeClientText(message, 260).trim();
  if (!cleanMsg || cleanMsg.length < 3 || isIgnoredNoise(cleanMsg)) return;

  const key = `${source}:${feature}:${cleanMsg.slice(0, 80)}`;
  const now = Date.now();
  const prev = recentReports.get(key) || 0;
  if (now - prev < 30000) return;
  recentReports.set(key, now);
  if (recentReports.size > 100) recentReports.clear();

  const stack =
    err instanceof Error && err.stack ? sanitizeClientText(err.stack, 700) : undefined;

  void fetch('/api/telemetry/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source,
      feature,
      message: cleanMsg,
      stack,
      url: sanitizeClientText(window.location.pathname + window.location.search, 180),
      statusCode,
    }),
    keepalive: true,
  }).catch(() => {
    // Telemetry should never throw into UI
  });
}

export function initGlobalErrorCapture(): void {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : 'Uncaught script error');
    reportClientError('client_js', 'ui', msg, event.error);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection';
    reportClientError('client_js', 'other', msg, reason);
  });
}
