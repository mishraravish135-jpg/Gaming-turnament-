import type { DeclaredWinnerPlacement } from '../types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively finds any dot/bracket paths containing `undefined` or `NaN`
 * values in a payload prior to a Firestore write.
 */
export function findUndefinedPaths(value: unknown, prefix = ''): string[] {
  const paths: string[] = [];

  if (value === undefined) {
    paths.push(prefix || '<root>');
    return paths;
  }
  if (typeof value === 'number' && Number.isNaN(value)) {
    paths.push(`${prefix || '<root>'} (NaN)`);
    return paths;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const childPath = `${prefix}[${i}]`;
      if (value[i] === undefined) {
        paths.push(childPath);
      } else {
        paths.push(...findUndefinedPaths(value[i], childPath));
      }
    }
    return paths;
  }
  if (isPlainObject(value)) {
    for (const [key, val] of Object.entries(value)) {
      const childPath = prefix ? `${prefix}.${key}` : key;
      if (val === undefined) {
        paths.push(childPath);
      } else {
        paths.push(...findUndefinedPaths(val, childPath));
      }
    }
  }
  return paths;
}

/**
 * Centralized Firestore-safe payload sanitizer.
 *
 * Guarantees:
 * - Removes keys whose value is `undefined` (or `NaN`) at all nesting levels.
 * - Recursively sanitizes nested plain objects and arrays.
 * - Preserves `null`, `0`, `false`, empty strings `""`, and empty arrays `[]`.
 * - Preserves non-plain objects such as `Date`, Firestore `Timestamp`, and `FieldValue`.
 */
export function sanitizeFirestoreData<T>(value: T): T {
  if (value === undefined) {
    return undefined as T;
  }
  if (value === null) {
    return value;
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return undefined as T;
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    const cleaned: unknown[] = [];
    for (const item of value) {
      if (item === undefined) continue;
      if (typeof item === 'number' && Number.isNaN(item)) continue;
      const sanitizedItem = sanitizeFirestoreData(item);
      if (sanitizedItem !== undefined) {
        cleaned.push(sanitizedItem);
      }
    }
    return cleaned as T;
  }
  if (!isPlainObject(value)) {
    return value;
  }

  const out: Record<string, unknown> = {};
  for (const [key, rawVal] of Object.entries(value)) {
    if (rawVal === undefined) continue;
    if (typeof rawVal === 'number' && Number.isNaN(rawVal)) continue;
    const sanitizedVal = sanitizeFirestoreData(rawVal);
    if (sanitizedVal !== undefined) {
      out[key] = sanitizedVal;
    }
  }
  return out as T;
}

export interface WinnerValidationInput {
  tournamentId: string;
  firstTeam: string;
  declaredAt: string;
  placements?: Array<Partial<DeclaredWinnerPlacement>>;
}

/**
 * Validates mandatory result-publication fields before sanitization so
 * missing required fields raise a clear, actionable error instead of being
 * silently dropped.
 */
export function validateWinnerPublicationPayload(input: WinnerValidationInput): void {
  const tid = typeof input.tournamentId === 'string' ? input.tournamentId.trim() : '';
  if (!tid) {
    throw new Error('Tournament ID is required before publishing results.');
  }

  const firstTeam = typeof input.firstTeam === 'string' ? input.firstTeam.trim() : '';
  if (!firstTeam) {
    throw new Error('1st Place Winner is required before publishing results.');
  }

  const declaredAt = typeof input.declaredAt === 'string' ? input.declaredAt.trim() : '';
  if (!declaredAt || Number.isNaN(Date.parse(declaredAt))) {
    throw new Error('A valid result publication timestamp is required.');
  }

  if (Array.isArray(input.placements)) {
    for (let i = 0; i < input.placements.length; i++) {
      const p = input.placements[i];
      if (!p || typeof p !== 'object') {
        throw new Error(`Placement entry #${i + 1} is invalid.`);
      }
      const teamName = typeof p.teamName === 'string' ? p.teamName.trim() : '';
      if (!teamName) {
        throw new Error(`Placement #${i + 1} is missing a valid team/player name.`);
      }
      const rank = Number(p.rank);
      if (!Number.isInteger(rank) || rank < 1 || rank > 100) {
        throw new Error(`Placement "${teamName}" has an invalid rank (${String(p.rank)}).`);
      }
      if (p.prizeAmount !== undefined && p.prizeAmount !== null) {
        const prize = Number(p.prizeAmount);
        if (!Number.isFinite(prize) || prize < 0) {
          throw new Error(`Placement "${teamName}" has an invalid prize amount.`);
        }
      }
    }
  }
}

export function validateBulkResultsPayload(input: {
  matchId: string;
  tournamentId: string;
  entries: Array<{ registrationId?: unknown; kills?: unknown; placement?: unknown }>;
}): void {
  if (!input.matchId?.trim()) {
    throw new Error('Match ID is required to publish match results.');
  }
  if (!input.tournamentId?.trim()) {
    throw new Error('Tournament ID is required to publish match results.');
  }
  if (!Array.isArray(input.entries) || input.entries.length === 0) {
    throw new Error('At least one registered player/squad result entry is required.');
  }
  for (let i = 0; i < input.entries.length; i++) {
    const entry = input.entries[i];
    const regId = typeof entry?.registrationId === 'string' ? entry.registrationId.trim() : '';
    if (!regId) {
      throw new Error(`Result row #${i + 1} is missing its registration ID.`);
    }
    const kills = Number(entry.kills ?? 0);
    if (!Number.isFinite(kills) || kills < 0) {
      throw new Error(`Result row #${i + 1} has an invalid kills value.`);
    }
    if (entry.placement !== undefined && entry.placement !== null) {
      const placement = Number(entry.placement);
      if (!Number.isFinite(placement) || placement < 1) {
        throw new Error(`Result row #${i + 1} has an invalid placement value.`);
      }
    }
  }
}
