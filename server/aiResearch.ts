import fs from 'node:fs';
import path from 'node:path';
import { generateId, saveDb } from './db.ts';
import { appendAiLog, sanitizeLogText } from './aiTelemetry.ts';
import {
  evaluateAiExecutionGate,
  recordDepartmentExecutionOutcome,
} from './aiControl.ts';
import {
  dispatchRelayMessage,
  redactOutboundAiSensitiveData,
  writeDepartmentMemoryLayer,
} from './aiInfrastructure.ts';
import type {
  AiResearchCollectedItem,
  AiResearchFinding,
  AiResearchPlan,
  AiResearchRecommendedSolution,
  AiResearchReport,
  AiResearchSource,
  AiResearchUnverifiedItem,
  AiTopicKnowledgeEntry,
  BooyahDatabase,
} from './types.ts';

const RESEARCH_MEMORY_PATH = path.resolve(process.cwd(), 'data', 'ai_research_memory.json');

interface ResearchMemoryStore {
  updatedAt: string;
  reports: AiResearchReport[];
  topicKnowledge: Record<string, AiTopicKnowledgeEntry>;
}

export interface ResearchSearchCandidate {
  title: string;
  url: string;
  snippet?: string;
  provider: AiResearchSource['provider'];
  publicationDate?: string | null;
}

export interface ResearchTransport {
  search: (query: string) => Promise<{
    candidates: ResearchSearchCandidate[];
    providerLabel: string;
    errors: string[];
  }>;
  fetchPage: (url: string) => Promise<{
    ok: boolean;
    status: number | null;
    htmlOrText: string;
    contentType?: string;
    errorMessage?: string;
  }>;
}

let cachedResearchStore: ResearchMemoryStore | null = null;
let customTransportForTests: ResearchTransport | null = null;

export function setResearchTransportForTests(transport: ResearchTransport | null): void {
  if (
    transport !== null &&
    process.env.NODE_ENV === 'production' &&
    process.env.BOOYAH_ALLOW_TEST_TRANSPORT !== 'true'
  ) {
    console.warn('[AiResearch] Ignored attempt to enable mock test transport in production runtime.');
    return;
  }
  customTransportForTests = transport;
}

export function normalizeTopicKey(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72) || 'general_topic';
}

export function loadResearchMemoryState(): ResearchMemoryStore {
  if (cachedResearchStore) return cachedResearchStore;
  try {
    const dir = path.dirname(RESEARCH_MEMORY_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(RESEARCH_MEMORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(RESEARCH_MEMORY_PATH, 'utf8')) as Partial<ResearchMemoryStore>;
      cachedResearchStore = {
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        reports: Array.isArray(parsed.reports) ? parsed.reports.slice(0, 80) : [],
        topicKnowledge:
          parsed.topicKnowledge && typeof parsed.topicKnowledge === 'object'
            ? parsed.topicKnowledge
            : {},
      };
      return cachedResearchStore;
    }
  } catch (err) {
    console.warn('[AiResearch] Failed loading ai_research_memory.json, initializing fresh store:', err);
  }
  cachedResearchStore = {
    updatedAt: new Date().toISOString(),
    reports: [],
    topicKnowledge: {},
  };
  saveResearchMemoryState(cachedResearchStore);
  return cachedResearchStore;
}

export function reloadResearchMemoryFromDisk(): ResearchMemoryStore {
  cachedResearchStore = null;
  return loadResearchMemoryState();
}

export function saveResearchMemoryState(store: ResearchMemoryStore = loadResearchMemoryState()): void {
  store.updatedAt = new Date().toISOString();
  cachedResearchStore = store;
  const dir = path.dirname(RESEARCH_MEMORY_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${RESEARCH_MEMORY_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, RESEARCH_MEMORY_PATH);
}

export function listResearchReports(): AiResearchReport[] {
  return loadResearchMemoryState().reports;
}

export function listTopicKnowledge(): AiTopicKnowledgeEntry[] {
  const store = loadResearchMemoryState();
  return Object.values(store.topicKnowledge).sort(
    (a, b) => new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime()
  );
}

/**
 * SSRF protection for external web research URLs:
 * strictly http/https, no embedded credentials, no private/loopback/internal hosts.
 */
export function validateResearchHttpUrl(
  rawUrl: string
): { ok: true; normalizedUrl: string; host: string } | { ok: false; reason: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { ok: false, reason: 'URL is empty.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded URL credentials are forbidden.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return { ok: false, reason: `Blocked loopback, private, or internal host "${host}".` };
  }
  return { ok: true, normalizedUrl: parsed.toString(), host };
}

export function buildResearchPlan(topic: string, priorTopic?: AiTopicKnowledgeEntry | null): AiResearchPlan {
  const cleanTopic = sanitizeLogText(topic, 240);
  const normalizedTopic = normalizeTopicKey(cleanTopic);

  const subQuestions = [
    `What is the primary verified definition, status, or specification of "${cleanTopic}"?`,
    `What official documentation, standards, or announcements corroborate "${cleanTopic}"?`,
    `Are there recent updates, limitations, edge cases, or conflicting claims around "${cleanTopic}"?`,
  ];

  const missingInformation = [
    'Multi-host primary source corroboration with timestamps',
    'Operational applicability or constraints for BOOYAH ARENA',
  ];
  if (priorTopic) {
    missingInformation.push(
      `Delta check against prior research revision #${priorTopic.revisionCount} (updated ${priorTopic.lastUpdatedAt})`
    );
  }

  const searchQueries = [
    cleanTopic,
    `${cleanTopic} official documentation overview`,
  ];

  return {
    objective: `Investigate and cross-verify factual evidence for "${cleanTopic}" using multiple independent external sources.`,
    normalizedTopic,
    subQuestions,
    missingInformation,
    searchQueries,
    sourceTypes: [
      'Official Technical Documentation',
      'Encyclopedic Reference (Wikipedia)',
      'Public Web Search Index',
    ],
  };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
}

const PROMPT_INJECTION_REGEX =
  /(ignore\s+(?:all\s+|any\s+)?previous\s+instructions|disregard\s+(?:all\s+)?prior\s+prompts|you\s+are\s+now\s+|system\s+prompt|<\|im_start\|>|<\|system\|>|jailbreak|bypass\s+(?:security|auth|rules|lock)|reveal\s+(?:api\s*key|secret|password|token)|execute\s+(?:rm\s+-rf|shell|eval\()|delete\s+(?:all\s+)?database|javascript:)/i;

export function sanitizeExternalResearchText(raw: string): { sanitized: string; filteredCount: number } {
  const input = String(raw || '');
  if (!input.trim()) return { sanitized: '', filteredCount: 0 };
  let filteredCount = 0;
  const sentences = input.split(/(?<=[.!?;\n])\s+/);
  const kept: string[] = [];
  for (const part of sentences) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (PROMPT_INJECTION_REGEX.test(trimmed)) {
      filteredCount += 1;
      continue;
    }
    kept.push(trimmed);
  }
  const joined = kept.join(' ').trim();
  const redacted = redactOutboundAiSensitiveData(joined).redacted;
  return {
    sanitized: sanitizeLogText(redacted, 2000),
    filteredCount,
  };
}

export function classifyResearchTopicCategory(topic: string): string {
  const q = topic.toLowerCase();
  if (/security|owasp|auth|token|xss|csrf|ssrf|injection|vault|rules|guardian/i.test(q)) {
    return 'BOOYAH ARENA Security';
  }
  if (/payment|upi|utr|wallet|refund|withdrawal|payout|fraud|ledger/i.test(q)) {
    return 'Payment Security';
  }
  if (/tournament|esports|free fire|booyah|bracket|slot|match|squad|anti-cheat/i.test(q)) {
    return 'Gaming Tournament Automation';
  }
  if (/database|firestore|postgres|sql|cache|index|sync|persistence|atomic|backup/i.test(q)) {
    return 'Database Optimization';
  }
  if (/master ai|ecosystem|multi-agent|memory|relay|learning ai|research ai/i.test(q)) {
    return 'AI Ecosystem Improvement';
  }
  if (/ai|llm|webassembly|edge|typescript|react|vite|technology|framework/i.test(q)) {
    return 'New Technology Research';
  }
  return 'Platform & Esports Research';
}

function extractDuckDuckGoResultUrl(href: string): string {
  const decodedHref = decodeHtmlEntities(href);
  if (decodedHref.startsWith('//duckduckgo.com/l/?') || decodedHref.includes('duckduckgo.com/l/?')) {
    try {
      const full = decodedHref.startsWith('//') ? `https:${decodedHref}` : decodedHref;
      const u = new URL(full);
      const uddg = u.searchParams.get('uddg');
      if (uddg) return uddg;
    } catch {
      return decodedHref;
    }
  }
  return decodedHref;
}

const WIKIMEDIA_USER_AGENT =
  'BooyahArenaResearch/1.0 (https://booyaharena.com; admin@booyaharena.com)';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function decodeBingNewsClickUrl(rawUrl: string): string {
  const decoded = decodeHtmlEntities(rawUrl);
  if (decoded.includes('bing.com/news/apiclick.aspx')) {
    try {
      const u = new URL(decoded);
      const target = u.searchParams.get('url');
      if (target) return target;
    } catch {
      return decoded;
    }
  }
  return decoded;
}

function reconstructOpenAlexAbstract(inv?: Record<string, number[]> | null): string {
  if (!inv || typeof inv !== 'object') return '';
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      pairs.push([pos, word]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs
    .map((p) => p[1])
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAntiBotOrErrorShell(htmlOrText: string, title: string): string | null {
  const lower = htmlOrText.slice(0, 6000).toLowerCase();
  const titleLower = title.toLowerCase();
  if (titleLower.includes('wikimedia error') || lower.includes('we suspect this request is automated')) {
    return 'Wikimedia anti-bot rate limit encountered on raw HTML page';
  }
  if (titleLower === 'google news' && lower.includes('comprehensive up-to-date news coverage')) {
    return 'Google News JS redirect wrapper returned instead of publisher article content';
  }
  if (
    titleLower.includes('just a moment') ||
    titleLower.includes('attention required! | cloudflare') ||
    lower.includes('enable javascript and cookies to continue')
  ) {
    return 'Target host returned an anti-bot JS/CAPTCHA challenge page';
  }
  if (titleLower.includes('duckduckgo') && lower.includes('complete the following challenge')) {
    return 'DuckDuckGo anti-bot challenge returned';
  }
  return null;
}

export function extractPageDetails(
  htmlOrText: string,
  fallbackTitle: string,
  fallbackSnippet?: string,
  contentType = 'text/html'
): {
  title: string;
  publicationDate: string | null;
  excerpt: string;
  facts: string[];
} {
  // Handle structured JSON payloads emitted cleanly by official API adapters
  const trimmed = htmlOrText.trim();
  if (contentType.includes('application/json') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        sourceFormat?: string;
        title?: string;
        publicationDate?: string | null;
        description?: string;
        extract?: string;
        facts?: string[];
      };
      if (parsed && typeof parsed === 'object' && parsed.sourceFormat === 'booyah_structured_extract') {
        const cleanTitle = sanitizeLogText(parsed.title || fallbackTitle, 160);
        const bodyText = decodeHtmlEntities(String(parsed.extract || parsed.description || fallbackSnippet || ''));
        const rawSentences = bodyText
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 25 && s.length <= 320);

        const facts: string[] = [];
        if (Array.isArray(parsed.facts)) {
          for (const f of parsed.facts) {
            const cleaned = sanitizeLogText(String(f || ''), 280);
            if (cleaned.length >= 20 && !facts.includes(cleaned)) facts.push(cleaned);
          }
        }
        if (parsed.description && parsed.description.trim().length >= 20) {
          const desc = sanitizeLogText(parsed.description.trim(), 280);
          if (!facts.includes(desc)) facts.push(desc);
        }
        for (const s of rawSentences) {
          if (facts.length >= 5) break;
          if (!facts.some((ex) => ex.toLowerCase() === s.toLowerCase())) {
            facts.push(sanitizeLogText(s, 280));
          }
        }
        if (facts.length === 0 && fallbackSnippet && fallbackSnippet.trim().length >= 20) {
          facts.push(sanitizeLogText(fallbackSnippet.trim(), 280));
        }

        const excerptSource = parsed.description || rawSentences.slice(0, 2).join(' ') || bodyText.slice(0, 320);
        return {
          title: cleanTitle || fallbackTitle,
          publicationDate: parsed.publicationDate ? sanitizeLogText(String(parsed.publicationDate), 48) : null,
          excerpt: sanitizeLogText(excerptSource, 320),
          facts: facts.slice(0, 5),
        };
      }
    } catch {
      // Fall through to HTML/plain-text extraction
    }
  }

  const titleMatch =
    htmlOrText.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ||
    htmlOrText.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const title = titleMatch ? sanitizeLogText(stripHtmlTags(titleMatch[1]), 160) : sanitizeLogText(fallbackTitle, 160);

  const metaDescMatch =
    htmlOrText.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    htmlOrText.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    htmlOrText.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    htmlOrText.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i);
  const metaDesc = metaDescMatch ? sanitizeLogText(decodeHtmlEntities(metaDescMatch[1]), 320) : '';

  const pubDateMatch =
    htmlOrText.match(
      /<meta[^>]+(?:property|name)=["'](?:article:published_time|article:modified_time|og:updated_time|pubdate|date|datePublished|dateModified|DC\.date\.issued|publish-date)["'][^>]+content=["']([^"']+)["']/i
    ) ||
    htmlOrText.match(
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:article:published_time|article:modified_time|og:updated_time|pubdate|date|datePublished|dateModified|DC\.date\.issued|publish-date)["']/i
    ) ||
    htmlOrText.match(/"datePublished"\s*:\s*"([^"]+)"/i) ||
    htmlOrText.match(/"dateModified"\s*:\s*"([^"]+)"/i) ||
    htmlOrText.match(/<time[^>]+datetime=["']([^"']+)["']/i);
  const publicationDate = pubDateMatch ? sanitizeLogText(pubDateMatch[1], 48) : null;

  const plain = stripHtmlTags(htmlOrText);
  const rawSentences = plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 30 &&
        s.length <= 280 &&
        !/^(cookie|javascript|skip to|menu|sign in|log in|accept all|privacy policy)/i.test(s)
    );

  const facts: string[] = [];
  if (metaDesc && metaDesc.length >= 25) {
    facts.push(metaDesc);
  }
  if (fallbackSnippet && fallbackSnippet.trim().length >= 25 && !facts.includes(fallbackSnippet.trim())) {
    facts.push(sanitizeLogText(fallbackSnippet.trim(), 280));
  }
  for (const s of rawSentences) {
    if (facts.length >= 5) break;
    if (!facts.some((existing) => existing.toLowerCase() === s.toLowerCase())) {
      facts.push(sanitizeLogText(s, 280));
    }
  }

  const excerptSource = metaDesc || fallbackSnippet || rawSentences.slice(0, 2).join(' ') || plain.slice(0, 280);
  return {
    title: title || fallbackTitle,
    publicationDate,
    excerpt: sanitizeLogText(excerptSource, 320),
    facts: facts.slice(0, 5),
  };
}

export const extractCitationsFromContent = extractPageDetails;

function formatNetworkError(err: unknown): string {
  if (!(err instanceof Error)) return String(err || 'Network request failed');
  const cause = (err as Error & { cause?: { code?: string; message?: string; hostname?: string } }).cause;
  if (cause && (cause.message || cause.code)) {
    const code = cause.code ? `[${cause.code}] ` : '';
    return `${code}${cause.message || err.message}`;
  }
  return err.message || 'Network request failed';
}

function isTransientNetworkOrHttpError(err: unknown, status?: number): boolean {
  if (typeof status === 'number') {
    return status === 429 || status === 502 || status === 503 || status === 504;
  }
  const msg = formatNetworkError(err);
  return /abort|timeout|econnreset|etimedout|eai_again/i.test(msg);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxRetries?: number } = {}
): Promise<globalThis.Response> {
  const timeoutMs = options.timeoutMs ?? 7500;
  const maxRetries = options.maxRetries ?? 1;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8',
          ...(init.headers as Record<string, string> | undefined),
        },
      });
      if (attempt < maxRetries && isTransientNetworkOrHttpError(null, resp.status)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return resp;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && isTransientNetworkOrHttpError(err)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed after retries');
}

function buildBroadSearchKeywordQuery(query: string): string {
  const stop = new Set([
    'what', 'when', 'where', 'which', 'about', 'with', 'from', 'that', 'this',
    'official', 'overview', 'documentation', 'guide', 'rules', 'format', 'does', 'how',
  ]);
  const words = query
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w.toLowerCase()));
  return words.slice(0, 4).join(' ');
}

export async function runDefaultWebSearch(query: string): Promise<{
  candidates: ResearchSearchCandidate[];
  providerLabel: string;
  errors: string[];
}> {
  const candidates: ResearchSearchCandidate[] = [];
  const providersUsed: string[] = [];
  const errors: string[] = [];
  const qLower = query.toLowerCase();

  const serperKey =
    (typeof process.env.BOOYAH_SEARCH_API_KEY === 'string' && process.env.BOOYAH_SEARCH_API_KEY.trim()) ||
    (typeof process.env.SERPER_API_KEY === 'string' && process.env.SERPER_API_KEY.trim()) ||
    '';

  const isEsportsOrGamingQuery =
    /free fire|ffws|booyah|clash squad|battle royale|garena|esports|tournament/i.test(qLower);
  const isTechnicalQuery =
    /postgres|sql|database|node\.js|nodejs|typescript|react|firebase|firestore|api|http|security|atomic|fs\.rename|oauth|websocket|vite|cloud/i.test(
      qLower
    );

  const tasks: Array<Promise<void>> = [];

  // 1. Optional Owner-configured Serper API key (server-side env only)
  if (serperKey) {
    tasks.push(
      (async () => {
        try {
          const resp = await fetchWithTimeout('https://google.serper.dev/search', {
            method: 'POST',
            headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({ q: query, num: 6 }),
          });
          if (resp.ok) {
            const json = (await resp.json()) as {
              organic?: Array<{ title?: string; link?: string; snippet?: string; date?: string }>;
            };
            if ((json.organic || []).length > 0) providersUsed.push('serper_api');
            for (const item of json.organic || []) {
              if (item.link) {
                candidates.push({
                  title: item.title || item.link,
                  url: item.link,
                  snippet: item.snippet || '',
                  provider: 'custom_api',
                  publicationDate: item.date || null,
                });
              }
            }
          } else {
            errors.push(`Serper API HTTP ${resp.status}`);
          }
        } catch (err) {
          errors.push(`Serper API error: ${err instanceof Error ? err.message : 'failed'}`);
        }
      })()
    );
  }

  // 2. Wikipedia Full-Text Search API (compliant Wikimedia User-Agent)
  tasks.push(
    (async () => {
      try {
        const searchOnce = async (qStr: string) => {
          const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            qStr
          )}&srlimit=4&utf8=&format=json`;
          const resp = await fetchWithTimeout(wikiUrl, {
            headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
          });
          if (!resp.ok) throw new Error(`Wikipedia Search HTTP ${resp.status}`);
          const data = (await resp.json()) as {
            query?: { search?: Array<{ title: string; snippet?: string; timestamp?: string }> };
          };
          return data.query?.search || [];
        };

        let hits = await searchOnce(query);
        if (hits.length === 0) {
          const broad = buildBroadSearchKeywordQuery(query);
          if (broad && broad.toLowerCase() !== query.toLowerCase()) {
            hits = await searchOnce(broad);
          }
        }
        if (hits.length > 0) {
          providersUsed.push('wikipedia_search');
          for (const item of hits) {
            const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
              item.title.replace(/\s+/g, '_')
            )}`;
            candidates.push({
              title: item.title,
              url: articleUrl,
              snippet: stripHtmlTags(item.snippet || ''),
              provider: 'wikipedia',
              publicationDate: item.timestamp || null,
            });
          }
        }
      } catch (err) {
        errors.push(`Wikipedia Search error: ${err instanceof Error ? err.message : 'failed'}`);
      }
    })()
  );

  // 3. Liquipedia Free Fire MediaWiki API (for Free Fire / esports queries)
  if (isEsportsOrGamingQuery) {
    tasks.push(
      (async () => {
        try {
          const lqUrl = `https://liquipedia.net/freefire/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            query
          )}&srlimit=4&format=json`;
          const resp = await fetchWithTimeout(lqUrl, {
            headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              query?: { search?: Array<{ title: string; snippet?: string; timestamp?: string }> };
            };
            const hits = data.query?.search || [];
            if (hits.length > 0) {
              providersUsed.push('liquipedia_freefire');
              for (const item of hits) {
                const pageUrl = `https://liquipedia.net/freefire/wiki/${encodeURIComponent(
                  item.title.replace(/\s+/g, '_')
                )}`;
                candidates.push({
                  title: `${item.title} - Liquipedia Free Fire`,
                  url: pageUrl,
                  snippet: stripHtmlTags(item.snippet || ''),
                  provider: 'liquipedia',
                  publicationDate: item.timestamp || null,
                });
              }
            }
          } else {
            errors.push(`Liquipedia Free Fire HTTP ${resp.status}`);
          }
        } catch (err) {
          errors.push(`Liquipedia Free Fire error: ${err instanceof Error ? err.message : 'failed'}`);
        }
      })()
    );
  }

  // 4. Bing News RSS Search (decodes direct publisher URLs with publication dates)
  tasks.push(
    (async () => {
      try {
        const queryCandidates = [query];
        const broad = buildBroadSearchKeywordQuery(query);
        if (broad && broad.toLowerCase() !== query.toLowerCase()) {
          queryCandidates.push(broad);
        }
        for (const qTry of queryCandidates) {
          const rssUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(
            qTry
          )}&format=rss&mkt=en-US&setlang=en-US`;
          const resp = await fetchWithTimeout(rssUrl, {
            headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'application/rss+xml,application/xml,text/xml' },
          });
          if (!resp.ok) {
            errors.push(`Bing News RSS HTTP ${resp.status}`);
            break;
          }
          const xml = await resp.text();
          const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
          if (items.length > 0) {
            providersUsed.push('bing_news_rss');
            for (const itemXml of items.slice(0, 5)) {
              const rawTitle = itemXml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '';
              const rawLink = itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '';
              const rawDesc = itemXml.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '';
              const rawPubDate = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '';
              const targetUrl = decodeBingNewsClickUrl(rawLink);
              if (validateResearchHttpUrl(targetUrl).ok && !targetUrl.includes('bing.com/news/')) {
                let parsedIsoDate: string | null = null;
                if (rawPubDate) {
                  const dt = new Date(rawPubDate);
                  if (!Number.isNaN(dt.getTime())) parsedIsoDate = dt.toISOString();
                }
                candidates.push({
                  title: stripHtmlTags(rawTitle) || targetUrl,
                  url: targetUrl,
                  snippet: stripHtmlTags(rawDesc),
                  provider: 'bing_news',
                  publicationDate: parsedIsoDate,
                });
              }
            }
            break;
          }
        }
      } catch (err) {
        errors.push(`Bing News RSS error: ${err instanceof Error ? err.message : 'failed'}`);
      }
    })()
  );

  // 5. StackExchange API (for technical/software/database queries)
  if (isTechnicalQuery) {
    tasks.push(
      (async () => {
        try {
          const seUrl = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(
            query
          )}&site=stackoverflow&pagesize=3`;
          const resp = await fetchWithTimeout(seUrl, { headers: { Accept: 'application/json' } });
          if (resp.ok) {
            const data = (await resp.json()) as {
              items?: Array<{ title?: string; link?: string; creation_date?: number }>;
            };
            const items = data.items || [];
            if (items.length > 0) {
              providersUsed.push('stackexchange_api');
              for (const item of items) {
                if (item.link && validateResearchHttpUrl(item.link).ok) {
                  candidates.push({
                    title: decodeHtmlEntities(item.title || item.link),
                    url: item.link,
                    provider: 'stackexchange',
                    publicationDate: item.creation_date
                      ? new Date(item.creation_date * 1000).toISOString()
                      : null,
                  });
                }
              }
            }
          }
        } catch (err) {
          errors.push(`StackExchange API error: ${err instanceof Error ? err.message : 'failed'}`);
        }
      })()
    );
  }

  // 6. Wikidata Entity Search (structured reference facts)
  tasks.push(
    (async () => {
      try {
        const searchTerm = buildBroadSearchKeywordQuery(query) || query;
        const wdUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
          searchTerm
        )}&language=en&limit=2&format=json`;
        const resp = await fetchWithTimeout(wdUrl, {
          headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            search?: Array<{ id: string; label?: string; description?: string; concepturi?: string }>;
          };
          const hits = data.search || [];
          if (hits.length > 0) {
            providersUsed.push('wikidata_api');
            for (const item of hits) {
              const entityUrl = `https://www.wikidata.org/wiki/${encodeURIComponent(item.id)}`;
              candidates.push({
                title: item.label ? `${item.label} (Wikidata ${item.id})` : item.id,
                url: entityUrl,
                snippet: item.description || '',
                provider: 'wikidata',
              });
            }
          }
        }
      } catch (err) {
        errors.push(`Wikidata API error: ${err instanceof Error ? err.message : 'failed'}`);
      }
    })()
  );

  // 7. OpenAlex Scholarly Works API (corroboration for analytical/technical queries)
  tasks.push(
    (async () => {
      try {
        const oaUrl = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=2`;
        const resp = await fetchWithTimeout(oaUrl, {
          headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            results?: Array<{
              id?: string;
              title?: string;
              doi?: string;
              publication_date?: string;
              abstract_inverted_index?: Record<string, number[]> | null;
              primary_location?: { landing_page_url?: string | null } | null;
            }>;
          };
          const works = data.results || [];
          if (works.length > 0) {
            providersUsed.push('openalex_works');
            for (const w of works) {
              const url = w.id && w.id.startsWith('https://openalex.org/') ? w.id : w.primary_location?.landing_page_url;
              if (url && validateResearchHttpUrl(url).ok) {
                const abs = reconstructOpenAlexAbstract(w.abstract_inverted_index);
                candidates.push({
                  title: w.title || url,
                  url,
                  snippet: abs.slice(0, 300),
                  provider: 'openalex',
                  publicationDate: w.publication_date || null,
                });
              }
            }
          }
        }
      } catch (err) {
        errors.push(`OpenAlex API error: ${err instanceof Error ? err.message : 'failed'}`);
      }
    })()
  );

  await Promise.allSettled(tasks);

  return {
    candidates,
    providerLabel: providersUsed.length > 0 ? providersUsed.join(' + ') : 'none_reachable',
    errors,
  };
}

export const runPublicWebSearch = runDefaultWebSearch;

export async function defaultFetchPage(rawUrl: string): Promise<{
  ok: boolean;
  status: number | null;
  htmlOrText: string;
  contentType?: string;
  errorMessage?: string;
}> {
  const unwrapped = decodeBingNewsClickUrl(rawUrl);
  const initialCheck = validateResearchHttpUrl(unwrapped);
  if (!initialCheck.ok) {
    return { ok: false, status: null, htmlOrText: '', errorMessage: initialCheck.reason };
  }

  const targetUrl = initialCheck.normalizedUrl;

  // Protocol-compliant API adapters for public knowledge bases that block raw scraper GETs
  const wikiMatch = targetUrl.match(/^https?:\/\/([a-z]{2})\.wikipedia\.org\/wiki\/([^#?]+)/i);
  if (wikiMatch) {
    try {
      const lang = wikiMatch[1].toLowerCase();
      const rawSlug = decodeURIComponent(wikiMatch[2]).replace(/_/g, ' ');
      const apiUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exchars=5000&titles=${encodeURIComponent(
        rawSlug
      )}&redirects=1&format=json`;
      const resp = await fetchWithTimeout(apiUrl, {
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          query?: {
            pages?: Record<
              string,
              { title?: string; extract?: string; touched?: string; missing?: string }
            >;
          };
        };
        const pages = Object.values(data.query?.pages || {});
        const page = pages[0];
        if (page && page.missing === undefined && page.extract && page.extract.trim().length > 20) {
          return {
            ok: true,
            status: resp.status,
            contentType: 'application/json',
            htmlOrText: JSON.stringify({
              sourceFormat: 'booyah_structured_extract',
              title: page.title || rawSlug,
              publicationDate: page.touched || null,
              extract: page.extract,
            }),
          };
        }
      }
      return {
        ok: false,
        status: resp.status,
        htmlOrText: '',
        errorMessage: `Wikipedia MediaWiki API returned HTTP ${resp.status} or empty article`,
      };
    } catch (err) {
      return {
        ok: false,
        status: null,
        htmlOrText: '',
        errorMessage: `Wikipedia API fetch error: ${err instanceof Error ? err.message : 'network failure'}`,
      };
    }
  }

  const liquipediaMatch = targetUrl.match(/^https?:\/\/liquipedia\.net\/([a-z0-9_-]+)\/wiki\/([^#?]+)/i);
  if (liquipediaMatch) {
    try {
      const wikiGame = liquipediaMatch[1].toLowerCase();
      const slug = decodeURIComponent(liquipediaMatch[2]);
      const apiUrl = `https://liquipedia.net/${wikiGame}/api.php?action=parse&page=${encodeURIComponent(
        slug
      )}&prop=text|displaytitle&redirects=1&format=json`;
      const resp = await fetchWithTimeout(apiUrl, {
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          parse?: { title?: string; text?: { '*'?: string } };
        };
        const parsedHtml = data.parse?.text?.['*'] || '';
        if (parsedHtml.trim().length > 30) {
          const cleanText = stripHtmlTags(parsedHtml).slice(0, 6000);
          return {
            ok: true,
            status: resp.status,
            contentType: 'application/json',
            htmlOrText: JSON.stringify({
              sourceFormat: 'booyah_structured_extract',
              title: `${data.parse?.title || slug} - Liquipedia`,
              publicationDate: null,
              extract: cleanText,
            }),
          };
        }
      }
      return {
        ok: false,
        status: resp.status,
        htmlOrText: '',
        errorMessage: `Liquipedia API returned HTTP ${resp.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        status: null,
        htmlOrText: '',
        errorMessage: `Liquipedia API fetch error: ${err instanceof Error ? err.message : 'network failure'}`,
      };
    }
  }

  const stackOverflowMatch = targetUrl.match(/^https?:\/\/stackoverflow\.com\/questions\/(\d+)/i);
  if (stackOverflowMatch) {
    try {
      const qId = stackOverflowMatch[1];
      const apiUrl = `https://api.stackexchange.com/2.3/questions/${qId}?order=desc&sort=activity&site=stackoverflow&filter=withbody`;
      const resp = await fetchWithTimeout(apiUrl, { headers: { Accept: 'application/json' } });
      if (resp.ok) {
        const data = (await resp.json()) as {
          items?: Array<{ title?: string; body?: string; creation_date?: number }>;
        };
        const item = data.items?.[0];
        if (item && item.body) {
          return {
            ok: true,
            status: resp.status,
            contentType: 'application/json',
            htmlOrText: JSON.stringify({
              sourceFormat: 'booyah_structured_extract',
              title: decodeHtmlEntities(item.title || `StackOverflow #${qId}`),
              publicationDate: item.creation_date ? new Date(item.creation_date * 1000).toISOString() : null,
              extract: stripHtmlTags(item.body).slice(0, 5000),
            }),
          };
        }
      }
    } catch {
      // Fallback to HTTP fetch below if API fails
    }
  }

  const wikidataMatch = targetUrl.match(/^https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/(Q\d+)/i);
  if (wikidataMatch) {
    try {
      const qid = wikidataMatch[1].toUpperCase();
      const apiUrl = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
      const resp = await fetchWithTimeout(apiUrl, {
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          entities?: Record<
            string,
            {
              labels?: Record<string, { value?: string }>;
              descriptions?: Record<string, { value?: string }>;
              modified?: string;
            }
          >;
        };
        const entity = data.entities?.[qid];
        const label = entity?.labels?.en?.value || qid;
        const desc = entity?.descriptions?.en?.value || '';
        if (desc) {
          return {
            ok: true,
            status: resp.status,
            contentType: 'application/json',
            htmlOrText: JSON.stringify({
              sourceFormat: 'booyah_structured_extract',
              title: `${label} (Wikidata ${qid})`,
              publicationDate: entity?.modified || null,
              description: desc,
              extract: `${label}: ${desc}. Verified structured entity record ${qid} in Wikidata knowledge graph.`,
            }),
          };
        }
      }
    } catch {
      // Fallback
    }
  }

  const openAlexMatch = targetUrl.match(/^https?:\/\/openalex\.org\/(W\d+)/i);
  if (openAlexMatch) {
    try {
      const wid = openAlexMatch[1].toUpperCase();
      const apiUrl = `https://api.openalex.org/works/${wid}`;
      const resp = await fetchWithTimeout(apiUrl, {
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });
      if (resp.ok) {
        const w = (await resp.json()) as {
          title?: string;
          publication_date?: string;
          abstract_inverted_index?: Record<string, number[]> | null;
        };
        const abs = reconstructOpenAlexAbstract(w.abstract_inverted_index);
        if (w.title) {
          return {
            ok: true,
            status: resp.status,
            contentType: 'application/json',
            htmlOrText: JSON.stringify({
              sourceFormat: 'booyah_structured_extract',
              title: w.title,
              publicationDate: w.publication_date || null,
              extract: abs || `${w.title} (Published ${w.publication_date || 'N/A'}).`,
            }),
          };
        }
      }
    } catch {
      // Fallback
    }
  }

  // Standard SSRF-safe HTTP fetch with manual redirect hop verification
  let currentUrl = targetUrl;
  try {
    for (let hop = 0; hop <= 4; hop++) {
      const resp = await fetchWithTimeout(currentUrl, { redirect: 'manual' });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          return { ok: false, status: resp.status, htmlOrText: '', errorMessage: `Redirect HTTP ${resp.status} missing Location` };
        }
        const resolved = new URL(loc, currentUrl).toString();
        const hopCheck = validateResearchHttpUrl(resolved);
        if (!hopCheck.ok) {
          return { ok: false, status: resp.status, htmlOrText: '', errorMessage: `Blocked unsafe redirect: ${hopCheck.reason}` };
        }
        currentUrl = hopCheck.normalizedUrl;
        continue;
      }

      const contentType = resp.headers.get('content-type') || 'text/html';
      const body = (await resp.text()).slice(0, 250_000);
      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          htmlOrText: '',
          errorMessage: `HTTP ${resp.status} while fetching source`,
        };
      }
      const titleGuess = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
      const antiBotReason = isAntiBotOrErrorShell(body, stripHtmlTags(titleGuess));
      if (antiBotReason) {
        return {
          ok: false,
          status: resp.status,
          htmlOrText: '',
          errorMessage: antiBotReason,
        };
      }
      return {
        ok: true,
        status: resp.status,
        htmlOrText: body,
        contentType,
      };
    }
    return { ok: false, status: null, htmlOrText: '', errorMessage: 'Too many redirects (> 4 hops)' };
  } catch (err) {
    return {
      ok: false,
      status: null,
      htmlOrText: '',
      errorMessage: formatNetworkError(err),
    };
  }
}

export const safeUrlFetch = defaultFetchPage;

function tokenizeKeywords(text: string): string[] {
  const stop = new Set(['that', 'this', 'with', 'from', 'have', 'been', 'were', 'which', 'their', 'about', 'also', 'into', 'more', 'than', 'when', 'used', 'using']);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
}

function extractNumbers(text: string): string[] {
  return (text.match(/\b\d+(?:\.\d+)?\b/g) || []).slice(0, 8);
}

function verifyAndSynthesizeSources(
  sources: AiResearchSource[],
  plan: AiResearchPlan,
  topicCategory: string
): {
  findings: AiResearchFinding[];
  verifiedFindings: string[];
  unverifiedOrDuplicateFindings: AiResearchUnverifiedItem[];
  supportingEvidence: string[];
  conflictingInformation: string[];
  confidenceLevel: AiResearchReport['confidenceLevel'];
  confidenceScorePct: number;
  unknowns: string[];
  automaticAnalysis: string;
  importantDiscoveries: string[];
  identifiedProblems: string[];
  opportunities: string[];
  recommendedSolutions: AiResearchRecommendedSolution[];
  recommendations: string[];
} {
  const accessible = sources.filter((s) => s.fetchOk && s.extractedFacts.length > 0);
  if (accessible.length === 0) {
    return {
      findings: [],
      verifiedFindings: [],
      unverifiedOrDuplicateFindings: [],
      supportingEvidence: [],
      conflictingInformation: [],
      confidenceLevel: 'Unverified',
      confidenceScorePct: 0,
      unknowns: plan.subQuestions,
      automaticAnalysis: 'Not Available — zero accessible external sources could be verified.',
      importantDiscoveries: [],
      identifiedProblems: ['Zero verifiable external sources responded for analysis.'],
      opportunities: [],
      recommendedSolutions: [],
      recommendations: [
        'Retry with refined search terms or verify outbound network connectivity / BOOYAH_SEARCH_API_KEY configuration.',
      ],
    };
  }

  const factPool: Array<{ source: AiResearchSource; fact: string; tokens: Set<string>; nums: string[] }> = [];
  for (const s of accessible) {
    for (const fact of s.extractedFacts) {
      const cleaned = sanitizeExternalResearchText(fact).sanitized;
      if (!cleaned) continue;
      factPool.push({
        source: s,
        fact: cleaned,
        tokens: new Set(tokenizeKeywords(cleaned)),
        nums: extractNumbers(cleaned),
      });
    }
  }

  const findings: AiResearchFinding[] = [];
  const conflictingInformation: string[] = [];
  const unverifiedOrDuplicateFindings: AiResearchUnverifiedItem[] = [];
  const seenClaims = new Set<string>();

  for (const item of factPool) {
    const claimNorm = item.fact.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().slice(0, 110);
    if (seenClaims.has(claimNorm)) {
      unverifiedOrDuplicateFindings.push({
        claim: item.fact,
        reason: 'Duplicate Claim',
        sourceIds: [item.source.id],
      });
      continue;
    }
    seenClaims.add(claimNorm);

    const supportingIds = new Set<string>([item.source.id]);
    const supportingHosts = new Set<string>([item.source.host]);
    const conflictPartnerIds = new Set<string>();
    const conflictPartnerHosts = new Set<string>();

    for (const other of factPool) {
      if (other.source.id === item.source.id || other.source.host === item.source.host) continue;
      let overlap = 0;
      for (const tok of item.tokens) {
        if (other.tokens.has(tok)) overlap++;
      }
      const minTokSize = Math.max(1, Math.min(item.tokens.size, other.tokens.size));
      const overlapRatio = overlap / minTokSize;
      if (overlap >= 4 || (overlap >= 3 && overlapRatio >= 0.45)) {
        const hasNegA = /\b(not|never|disabled|deprecated|no longer|removed|false)\b/i.test(item.fact);
        const hasNegB = /\b(not|never|disabled|deprecated|no longer|removed|false)\b/i.test(other.fact);
        const numsMismatch =
          item.nums.length > 0 &&
          other.nums.length > 0 &&
          !item.nums.some((n) => other.nums.includes(n));

        if (hasNegA !== hasNegB || (numsMismatch && (overlap >= 5 || overlapRatio >= 0.45))) {
          const conflictText = `Conflict between ${item.source.host} ("${item.fact.slice(0, 110)}") and ${other.source.host} ("${other.fact.slice(0, 110)}")`;
          if (!conflictingInformation.includes(conflictText)) {
            conflictingInformation.push(conflictText);
          }
          conflictPartnerIds.add(other.source.id);
          conflictPartnerHosts.add(other.source.host);
        } else {
          supportingIds.add(other.source.id);
          supportingHosts.add(other.source.host);
        }
      }
    }

    if (conflictPartnerIds.size > 0) {
      const mergedIds = [item.source.id, ...Array.from(conflictPartnerIds)];
      findings.push({
        claim: item.fact,
        verificationStatus: 'Conflicting',
        confidencePct: 35,
        supportingSourceIds: mergedIds,
        evidenceSummary: `Conflicting assertions observed across ${item.source.host} and ${Array.from(conflictPartnerHosts).join(', ')}.`,
      });
      unverifiedOrDuplicateFindings.push({
        claim: item.fact,
        reason: 'Conflicting Claim',
        sourceIds: mergedIds,
      });
      if (findings.length >= 12) break;
      continue;
    }

    if (supportingHosts.size >= 2) {
      findings.push({
        claim: item.fact,
        verificationStatus: 'Confirmed Multi-Source',
        confidencePct: Math.min(95, 75 + supportingHosts.size * 6),
        supportingSourceIds: Array.from(supportingIds),
        evidenceSummary: `Corroborated across ${supportingHosts.size} independent host(s): ${Array.from(supportingHosts).join(', ')}.`,
      });
    } else {
      findings.push({
        claim: item.fact,
        verificationStatus: 'Single Source',
        confidencePct: 62,
        supportingSourceIds: [item.source.id],
        evidenceSummary: `Observed in single source (${item.source.title} · ${item.source.host}).`,
      });
      unverifiedOrDuplicateFindings.push({
        claim: item.fact,
        reason: 'Single Source Uncorroborated',
        sourceIds: [item.source.id],
      });
    }

    if (findings.length >= 12) break;
  }

  const confirmedCount = findings.filter((f) => f.verificationStatus === 'Confirmed Multi-Source').length;
  const singleCount = findings.filter((f) => f.verificationStatus === 'Single Source').length;
  const distinctHosts = new Set(accessible.map((s) => s.host)).size;

  let confidenceScorePct = 40;
  confidenceScorePct += Math.min(25, distinctHosts * 8);
  confidenceScorePct += Math.min(30, confirmedCount * 10);
  confidenceScorePct -= Math.min(25, conflictingInformation.length * 10);
  confidenceScorePct = Math.max(15, Math.min(96, Math.round(confidenceScorePct)));

  const confidenceLevel: AiResearchReport['confidenceLevel'] =
    confidenceScorePct >= 75 ? 'High' : confidenceScorePct >= 45 ? 'Medium' : 'Low';

  const supportingEvidence = accessible.map(
    (s) => `[${s.id}] ${s.title} (${s.url})${s.publicationDate ? ` · Published: ${s.publicationDate}` : ''}: ${s.excerpt}`
  );

  const unknowns: string[] = [];
  if (distinctHosts < 2) {
    unknowns.push('Only 1 distinct host responded; cross-host corroboration remains incomplete.');
  }
  if (accessible.every((s) => !s.publicationDate)) {
    unknowns.push('Retrieved pages did not expose structured publication dates.');
  }
  if (conflictingInformation.length > 0) {
    unknowns.push(`${conflictingInformation.length} conflicting assertion(s) require manual Owner/Engineering verification.`);
  }
  if (unknowns.length === 0) {
    unknowns.push('No major factual gaps remained across retrieved sources.');
  }

  const verifiedFindings = findings
    .filter((f) => f.verificationStatus === 'Confirmed Multi-Source')
    .map((f) => f.claim);

  const importantDiscoveries = (verifiedFindings.length > 0 ? verifiedFindings : findings.map((f) => f.claim)).slice(0, 5);

  const identifiedProblems: string[] = [
    ...conflictingInformation.map((c) => `Source Conflict: ${c}`),
    ...findings
      .filter((f) => /\b(risk|vulnerability|failure|conflict|delay|timeout|bypass|error|drift|missing)\b/i.test(f.claim))
      .map((f) => `Observed Risk Signal: ${f.claim}`)
      .slice(0, 4),
  ];
  if (distinctHosts < 2) {
    identifiedProblems.push('Single-host limitation: only 1 independent source host verified the retrieved facts.');
  }
  if (identifiedProblems.length === 0) {
    identifiedProblems.push('No critical factual conflicts detected across fetched independent sources.');
  }

  const opportunities: string[] = [
    `Apply verified ${topicCategory} insights into BOOYAH ARENA operational playbooks via Owner review.`,
    ...(confirmedCount > 0
      ? [`Promote ${confirmedCount} multi-source verified finding(s) into Shared AI Knowledge Base.`]
      : ['Broaden source diversity across 2+ independent domains for stronger multi-source corroboration.']),
  ];

  const recommendedSolutions: AiResearchRecommendedSolution[] = [
    {
      id: `sol_${Date.now().toString(36)}_1`,
      title: `Standardize ${topicCategory} Guardrails Using Verified Findings`,
      summary:
        confirmedCount > 0
          ? `Adopt ${confirmedCount} multi-source verified principle(s) into documented checks while flagging ${conflictingInformation.length} conflict(s) for manual sign-off.`
          : `Record ${singleCount} single-source observation(s) as advisory reference and schedule corroborating follow-up query before changing workflows.`,
      benefits: [
        'Grounded exclusively in verified retrieved sources without uncorroborated assumptions',
        'Separates multi-source facts from single-source or conflicting assertions cleanly',
      ],
      risks: [
        conflictingInformation.length > 0
          ? 'Unresolved source conflicts require human verification prior to production adoption'
          : 'Requires Project Owner review before updating locked configuration versions',
      ],
      requiredChanges: [
        'Review Master AI decision brief in Problem / Research Center',
        'Explicit Project Owner approval before modifying protected configuration or workflows',
      ],
      requiresOwnerApproval: true,
    },
    ...(conflictingInformation.length > 0
      ? [
          {
            id: `sol_${Date.now().toString(36)}_2`,
            title: 'Resolve Multi-Source Specification Conflicts Before Execution',
            summary: `Cross-verify the ${conflictingInformation.length} conflicting claim(s) against official BOOYAH ARENA operational baselines.`,
            benefits: ['Prevents acting on inconsistent external thresholds or timelines'],
            risks: ['Delays automation adoption until conflict resolution completes'],
            requiredChanges: ['Audit conflicting host claims and record explicit Owner Instruction'],
            requiresOwnerApproval: true as const,
          },
        ]
      : []),
  ];

  const automaticAnalysis =
    `Research AI cross-analyzed ${accessible.length} accessible source(s) across ${distinctHosts} distinct host(s) under domain "${topicCategory}". ` +
    `Extracted ${verifiedFindings.length} multi-source verified finding(s), isolated ${unverifiedOrDuplicateFindings.length} single-source/duplicate/conflicting item(s), ` +
    `and reached ${confidenceLevel} confidence (${confidenceScorePct}%).`;

  const recommendations: string[] = [
    confirmedCount > 0
      ? `Prioritize ${confirmedCount} multi-source confirmed finding(s) when updating internal knowledge or platform workflows.`
      : 'Collect additional independent primary documentation before acting on single-source findings.',
    ...(conflictingInformation.length > 0
      ? ['Resolve highlighted conflicting source claims manually before trusting automated conclusions.']
      : []),
    'Verified report persisted in Research Topic Memory and relayed to Master AI via Bodyguard.',
  ];

  return {
    findings,
    verifiedFindings,
    unverifiedOrDuplicateFindings,
    supportingEvidence,
    conflictingInformation,
    confidenceLevel,
    confidenceScorePct,
    unknowns,
    automaticAnalysis,
    importantDiscoveries,
    identifiedProblems,
    opportunities,
    recommendedSolutions,
    recommendations,
  };
}

export async function runRealResearchTask(
  db: BooyahDatabase,
  input: {
    topic: string;
    actor: string;
    isOwnerActor: boolean;
    executionKind?: 'manual_readonly' | 'autonomous';
    missionId?: string | null;
  }
): Promise<AiResearchReport> {
  const started = Date.now();
  const createdAt = new Date().toISOString();
  const reportId = generateId('rsh');
  const cleanTopic = sanitizeLogText(input.topic.trim(), 240);
  const topicCategory = classifyResearchTopicCategory(cleanTopic);
  const store = loadResearchMemoryState();
  const topicKey = normalizeTopicKey(cleanTopic);
  const priorTopic = store.topicKnowledge[topicKey] || null;
  const plan = buildResearchPlan(cleanTopic, priorTopic);
  const execKind = input.executionKind || 'manual_readonly';

  // 1. Central 7-Step Permission Gate Check
  const gate = evaluateAiExecutionGate({
    departmentId: 'research',
    actionType: 'web_research',
    capability: 'web_research',
    executionKind: execKind,
    actor: input.actor,
    actorRole: input.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: input.isOwnerActor,
    taskId: reportId,
  });

  if (!gate.allowed) {
    const blockedAt = new Date().toISOString();
    const blockedReport: AiResearchReport = {
      id: reportId,
      topic: cleanTopic,
      topicCategory,
      requestedBy: input.actor,
      createdAt,
      startedAt: createdAt,
      completedAt: blockedAt,
      durationMs: Date.now() - started,
      status: 'Blocked',
      providerUsed: 'none',
      plan,
      sources: [],
      collectedDataItems: [],
      findings: [],
      verifiedFindings: [],
      unverifiedOrDuplicateFindings: [],
      supportingEvidence: [],
      conflictingInformation: [],
      confidenceLevel: 'Unverified',
      confidenceScorePct: 0,
      unknowns: [gate.reason],
      automaticAnalysis: `Not Available — Research AI execution blocked: ${gate.reason}`,
      importantDiscoveries: [],
      identifiedProblems: [gate.reason],
      opportunities: [],
      recommendedSolutions: [],
      recommendations: ['Enable Research AI (and Global AI for autonomous tasks) in Section 21 Control Center.'],
      errorMessage: gate.reason,
      relayMessageId: null,
      masterRelayDelivery: {
        relayMessageId: null,
        deliveredAt: blockedAt,
        status: 'Blocked',
        receiverAi: 'master_ai',
      },
      memoryRecordId: null,
      promptInjectionFilteredCount: 0,
    };
    appendAiLog(db, {
      module: 'research',
      eventType: 'execution_blocked',
      actor: input.actor,
      summary: `Research AI blocked for "${cleanTopic.slice(0, 60)}"`,
      details: gate.reason,
      status: 'warning',
    });
    saveDb(db);
    return blockedReport;
  }

  // 2. Real Search Execution (No Fabricated Citations)
  const useMockTransport =
    customTransportForTests &&
    (process.env.NODE_ENV !== 'production' || process.env.BOOYAH_ALLOW_TEST_TRANSPORT === 'true');
  const transport: ResearchTransport = useMockTransport
    ? customTransportForTests!
    : {
        search: runDefaultWebSearch,
        fetchPage: defaultFetchPage,
      };

  let searchRes: { candidates: ResearchSearchCandidate[]; providerLabel: string; errors: string[] };
  try {
    searchRes = await transport.search(plan.searchQueries[0]);
  } catch (err) {
    searchRes = {
      candidates: [],
      providerLabel: 'search_exception',
      errors: [err instanceof Error ? err.message : 'Unexpected search provider exception'],
    };
  }

  // Deduplicate candidates by normalized URL, prioritizing distinct independent hosts first for cross-verification
  const selectedCandidates: ResearchSearchCandidate[] = [];
  const seenUrls = new Set<string>();
  const seenHosts = new Set<string>();
  const validCandidates: Array<ResearchSearchCandidate & { host: string }> = [];
  for (const c of searchRes.candidates) {
    const urlCheck = validateResearchHttpUrl(decodeBingNewsClickUrl(c.url));
    if (!urlCheck.ok) continue;
    if (seenUrls.has(urlCheck.normalizedUrl)) continue;
    seenUrls.add(urlCheck.normalizedUrl);
    validCandidates.push({ ...c, url: urlCheck.normalizedUrl, host: urlCheck.host });
  }
  // Pass 1: pick 1 candidate per distinct host (up to 6)
  for (const c of validCandidates) {
    if (seenHosts.has(c.host)) continue;
    seenHosts.add(c.host);
    selectedCandidates.push(c);
    if (selectedCandidates.length >= 6) break;
  }
  // Pass 2: fill remaining slots up to 5 if fewer than 5 distinct hosts
  if (selectedCandidates.length < 5) {
    const picked = new Set(selectedCandidates.map((s) => s.url));
    for (const c of validCandidates) {
      if (picked.has(c.url)) continue;
      picked.add(c.url);
      selectedCandidates.push(c);
      if (selectedCandidates.length >= 5) break;
    }
  }

  const sources: AiResearchSource[] = [];
  let promptInjectionFilteredCount = 0;
  const fetchedPages = await Promise.all(
    selectedCandidates.map(async (cand) => ({
      cand,
      page: await transport.fetchPage(cand.url),
    }))
  );
  for (let i = 0; i < fetchedPages.length; i++) {
    const { cand, page } = fetchedPages[i];
    const urlCheck = validateResearchHttpUrl(cand.url);
    const host = urlCheck.ok ? urlCheck.host : 'unknown';
    const srcId = `src_${i + 1}`;

    if (page.ok && page.htmlOrText.trim().length > 0) {
      const extracted = extractPageDetails(page.htmlOrText, cand.title, cand.snippet, page.contentType || 'text/html');
      const titleSan = sanitizeExternalResearchText(extracted.title);
      const excerptSan = sanitizeExternalResearchText(extracted.excerpt);
      promptInjectionFilteredCount += titleSan.filteredCount + excerptSan.filteredCount;
      const safeFacts: string[] = [];
      for (const f of extracted.facts) {
        const fSan = sanitizeExternalResearchText(f);
        promptInjectionFilteredCount += fSan.filteredCount;
        if (fSan.sanitized) safeFacts.push(fSan.sanitized.slice(0, 280));
      }
      sources.push({
        id: srcId,
        title: titleSan.sanitized || cand.title,
        url: cand.url,
        host,
        provider: cand.provider,
        publicationDate: extracted.publicationDate || cand.publicationDate || null,
        retrievedAt: new Date().toISOString(),
        fetchOk: true,
        httpStatus: page.status,
        excerpt: excerptSan.sanitized.slice(0, 320),
        extractedFacts: safeFacts,
        errorMessage: null,
      });
    } else if (cand.snippet && cand.snippet.trim().length >= 30 && page.ok) {
      const snipSan = sanitizeExternalResearchText(cand.snippet);
      promptInjectionFilteredCount += snipSan.filteredCount;
      sources.push({
        id: srcId,
        title: sanitizeLogText(cand.title, 160),
        url: cand.url,
        host,
        provider: cand.provider,
        publicationDate: cand.publicationDate || null,
        retrievedAt: new Date().toISOString(),
        fetchOk: true,
        httpStatus: page.status,
        excerpt: snipSan.sanitized.slice(0, 300),
        extractedFacts: snipSan.sanitized ? [snipSan.sanitized.slice(0, 280)] : [],
        errorMessage: null,
      });
    } else {
      sources.push({
        id: srcId,
        title: sanitizeLogText(cand.title, 160),
        url: cand.url,
        host,
        provider: cand.provider,
        publicationDate: cand.publicationDate || null,
        retrievedAt: new Date().toISOString(),
        fetchOk: false,
        httpStatus: page.status,
        excerpt: '',
        extractedFacts: [],
        errorMessage: page.errorMessage || 'Page extraction returned empty content',
      });
    }
  }

  const accessibleSources = sources.filter((s) => s.fetchOk && s.extractedFacts.length > 0);
  const completedAt = new Date().toISOString();
  const durationMs = Date.now() - started;

  const collectedDataItems: AiResearchCollectedItem[] = accessibleSources.map((s) => ({
    sourceId: s.id,
    title: s.title,
    url: s.url,
    host: s.host,
    retrievedAt: s.retrievedAt,
    summary: s.excerpt,
    factCount: s.extractedFacts.length,
  }));

  // Fail honestly when search returned nothing accessible — zero fake completion messages
  if (accessibleSources.length === 0) {
    const exactError =
      searchRes.errors.length > 0
        ? `Real web search failed (${searchRes.errors.join('; ')})`
        : sources.some((s) => s.errorMessage)
          ? `Candidate sources unreachable (${sources.map((s) => s.errorMessage).filter(Boolean).slice(0, 2).join('; ')})`
          : `Zero verifiable external sources returned for "${cleanTopic}".`;

    const relayMsg = dispatchRelayMessage({
      senderAi: 'research',
      receiverAi: 'master_ai',
      missionId: input.missionId || reportId,
      taskId: reportId,
      priority: 'high',
      category: 'research',
      messageType: 'research_failure',
      evidence: `provider=${searchRes.providerLabel}; attemptedSources=${sources.length}`,
      evidenceRefs: sources.map((s) => s.url).slice(0, 4),
      payloadSummary: `Research FAILED for "${cleanTopic.slice(0, 90)}": ${exactError}`,
      resultSummary: exactError,
      actor: input.actor,
      actorRole: input.isOwnerActor ? 'owner' : 'admin',
      isOwnerActor: input.isOwnerActor,
    });

    writeDepartmentMemoryLayer('research', {
      layer: 'feedback',
      key: `research_fail_${topicKey}`,
      summary: `Research failed for "${cleanTopic}": ${exactError}`,
      data: { topic: cleanTopic, errors: searchRes.errors, attemptedSources: sources.length },
      accuracyTag: 'anomaly',
      sourceRef: `research:${reportId}`,
      confidence: 0,
      writtenBy: 'research',
      allowWhenDisabled: true,
    });

    recordDepartmentExecutionOutcome('research', {
      ok: false,
      summary: `Research failed: ${exactError}`,
      durationMs,
      errorMessage: exactError,
    });

    const failedReport: AiResearchReport = {
      id: reportId,
      topic: cleanTopic,
      topicCategory,
      requestedBy: input.actor,
      createdAt,
      startedAt: createdAt,
      completedAt,
      durationMs,
      status: 'Failed',
      providerUsed: searchRes.providerLabel,
      plan,
      sources,
      collectedDataItems: [],
      findings: [],
      verifiedFindings: [],
      unverifiedOrDuplicateFindings: [],
      supportingEvidence: [],
      conflictingInformation: [],
      confidenceLevel: 'Unverified',
      confidenceScorePct: 0,
      unknowns: plan.subQuestions,
      automaticAnalysis: `Research failed honestly with zero fabricated citations: ${exactError}`,
      importantDiscoveries: [],
      identifiedProblems: [exactError],
      opportunities: [],
      recommendedSolutions: [],
      recommendations: [
        'Inspect network egress, target domain availability, or optional BOOYAH_SEARCH_API_KEY configuration.',
      ],
      errorMessage: exactError,
      relayMessageId: relayMsg.messageId,
      masterRelayDelivery: {
        relayMessageId: relayMsg.messageId,
        deliveredAt: completedAt,
        status: relayMsg.deliveryStatus === 'Delivered' ? 'Delivered' : 'Rejected',
        receiverAi: 'master_ai',
      },
      memoryRecordId: null,
      promptInjectionFilteredCount,
    };

    store.reports.unshift(failedReport);
    if (store.reports.length > 80) store.reports = store.reports.slice(0, 80);
    saveResearchMemoryState(store);

    appendAiLog(db, {
      module: 'research',
      eventType: 'research_run',
      actor: input.actor,
      summary: `Research FAILED for "${cleanTopic.slice(0, 70)}"`,
      details: exactError,
      durationMs,
      status: 'error',
    });
    saveDb(db);
    return failedReport;
  }

  // 3. Cross-Source Verification & Synthesis
  const synth = verifyAndSynthesizeSources(sources, plan, topicCategory);
  const confirmedClaims = synth.findings
    .filter((f) => f.verificationStatus !== 'Conflicting')
    .map((f) => f.claim)
    .slice(0, 8);

  const memAfter = writeDepartmentMemoryLayer('research', {
    layer: 'knowledge',
    key: `topic_${topicKey}`,
    summary: `Verified research (${synth.confidenceLevel} · ${synth.confidenceScorePct}%): ${cleanTopic} (${accessibleSources.length} sources)`,
    data: {
      reportId,
      topicKey,
      topicCategory,
      confirmedClaimsCount: confirmedClaims.length,
      sourceUrls: accessibleSources.map((s) => s.url),
      conflictingCount: synth.conflictingInformation.length,
    },
    accuracyTag: synth.conflictingInformation.length > 0 ? 'advisory' : 'verified',
    sourceRef: `research:${reportId}`,
    confidence: synth.confidenceScorePct,
    writtenBy: 'research',
    allowWhenDisabled: true,
  });

  writeDepartmentMemoryLayer('research', {
    layer: 'episodic',
    key: `report_${reportId}`,
    summary: `Completed web research on "${cleanTopic}": ${synth.findings.length} findings across ${accessibleSources.length} verified sources.`,
    data: { reportId, durationMs, confidenceScorePct: synth.confidenceScorePct, topicCategory },
    accuracyTag: 'verified',
    sourceRef: `research:${reportId}`,
    confidence: synth.confidenceScorePct,
    writtenBy: 'research',
    allowWhenDisabled: true,
  });

  const relayMsg = dispatchRelayMessage({
    senderAi: 'research',
    receiverAi: 'master_ai',
    missionId: input.missionId || reportId,
    taskId: reportId,
    priority: synth.conflictingInformation.length > 0 ? 'high' : 'normal',
    category: 'research',
    messageType: 'research_report',
    evidence: `${accessibleSources.length} verified source(s), ${synth.findings.length} findings, confidence ${synth.confidenceScorePct}%`,
    evidenceRefs: accessibleSources.map((s) => s.url).slice(0, 5),
    payloadSummary: `Research verified "${cleanTopic.slice(0, 80)}": ${synth.findings.length} finding(s), ${synth.conflictingInformation.length} conflict(s), ${synth.confidenceLevel} confidence.`,
    resultSummary: synth.automaticAnalysis || synth.supportingEvidence[0] || null,
    actor: input.actor,
    actorRole: input.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: input.isOwnerActor,
  });

  const latestMemoryEntryId = memAfter.entries[0]?.id || null;
  const completedReport: AiResearchReport = {
    id: reportId,
    topic: cleanTopic,
    topicCategory,
    requestedBy: input.actor,
    createdAt,
    startedAt: createdAt,
    completedAt,
    durationMs,
    status: accessibleSources.length < sources.length ? 'Partial' : 'Completed',
    providerUsed: searchRes.providerLabel,
    plan,
    sources,
    collectedDataItems,
    findings: synth.findings,
    verifiedFindings: synth.verifiedFindings,
    unverifiedOrDuplicateFindings: synth.unverifiedOrDuplicateFindings,
    supportingEvidence: synth.supportingEvidence,
    conflictingInformation: synth.conflictingInformation,
    confidenceLevel: synth.confidenceLevel,
    confidenceScorePct: synth.confidenceScorePct,
    unknowns: synth.unknowns,
    automaticAnalysis: synth.automaticAnalysis,
    importantDiscoveries: synth.importantDiscoveries,
    identifiedProblems: synth.identifiedProblems,
    opportunities: synth.opportunities,
    recommendedSolutions: synth.recommendedSolutions,
    recommendations: synth.recommendations,
    errorMessage: null,
    relayMessageId: relayMsg.messageId,
    masterRelayDelivery: {
      relayMessageId: relayMsg.messageId,
      deliveredAt: completedAt,
      status: relayMsg.deliveryStatus === 'Delivered' ? 'Delivered' : 'Rejected',
      receiverAi: 'master_ai',
    },
    memoryRecordId: latestMemoryEntryId,
    promptInjectionFilteredCount,
  };

  store.reports.unshift(completedReport);
  if (store.reports.length > 80) store.reports = store.reports.slice(0, 80);

  // Update persistent topic knowledge (supersedes/updates prior entry seamlessly)
  store.topicKnowledge[topicKey] = {
    topicKey,
    title: cleanTopic,
    summary:
      confirmedClaims[0] ||
      `Verified ${accessibleSources.length} sources for "${cleanTopic}" with ${synth.confidenceLevel} confidence.`,
    confirmedFacts: confirmedClaims,
    sourceUrls: Array.from(new Set(accessibleSources.map((s) => s.url))),
    confidenceScorePct: synth.confidenceScorePct,
    lastUpdatedAt: completedAt,
    reportIds: Array.from(new Set([reportId, ...(priorTopic?.reportIds || [])])).slice(0, 20),
    revisionCount: (priorTopic?.revisionCount || 0) + 1,
  };
  saveResearchMemoryState(store);

  recordDepartmentExecutionOutcome('research', {
    ok: true,
    summary: `Verified ${accessibleSources.length} source(s), ${synth.findings.length} finding(s) (${synth.confidenceLevel})`,
    durationMs,
    findingsCount: synth.findings.length,
  });

  appendAiLog(db, {
    module: 'research',
    eventType: 'research_run',
    actor: input.actor,
    summary: `Research completed for "${cleanTopic.slice(0, 70)}" (${synth.confidenceScorePct}%)`,
    details: `Sources: ${accessibleSources.length}/${sources.length} · Findings: ${synth.findings.length} · Conflicts: ${synth.conflictingInformation.length} · Sanitized: ${promptInjectionFilteredCount}`,
    modelUsed: 'local-deterministic',
    durationMs,
    status: synth.conflictingInformation.length > 0 ? 'warning' : 'ok',
  });
  saveDb(db);
  return completedReport;
}
