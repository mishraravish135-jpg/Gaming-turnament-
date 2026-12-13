import type { AdminAccountInfo, AdminSectionId } from '../types';

export type AdminEffectiveStatus = 'active' | 'suspended' | 'revoked';

export type AdminMatchMethod =
  | 'firestore_doc_id'
  | 'internal_id_field'
  | 'firebase_auth_uid'
  | 'normalized_email';

export interface AdminLookupInput {
  identifier?: string | null;
  docIdHint?: string | null;
  uidHint?: string | null;
  emailHint?: string | null;
}

export interface AdminCandidateRecord<T = Partial<AdminAccountInfo>> {
  docId: string;
  data: T;
}

export type AdminLookupResolution<T = Partial<AdminAccountInfo>> =
  | {
      ok: true;
      match: AdminCandidateRecord<T>;
      matchedBy: AdminMatchMethod;
      attemptedMethods: AdminMatchMethod[];
    }
  | {
      ok: false;
      reason: 'NOT_FOUND' | 'AMBIGUOUS_MATCH';
      status: 404 | 409;
      code: 'ADMIN_RECORD_NOT_FOUND' | 'AMBIGUOUS_ADMIN_RECORD';
      message: string;
      attemptedMethods: AdminMatchMethod[];
      matchedDocIds?: string[];
    };

export const ADMIN_RESTORE_ACTION = 'restore' as const;
export const ADMIN_REMOVE_REVOCATION_ACTION = 'remove-revocation' as const;

export type AdminStatusActionType =
  | 'suspend'
  | 'unsuspend'
  | 'revoke'
  | 'restore'
  | 'remove-revocation';

export function sanitizeLookupToken(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'undefined' || lower === 'null' || lower === 'nan') {
    return '';
  }
  return trimmed;
}

export function normalizeAdminEmail(value: unknown): string {
  return sanitizeLookupToken(value).toLowerCase();
}

export function maskLookupHint(value: string): string {
  const clean = value.trim();
  if (!clean) return 'empty';
  const atIdx = clean.indexOf('@');
  if (atIdx > 0) {
    const local = clean.slice(0, atIdx);
    const domain = clean.slice(atIdx + 1);
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (clean.length <= 6) {
    return `${clean.slice(0, 2)}***`;
  }
  return `${clean.slice(0, 4)}***${clean.slice(-4)}`;
}

export function isValidFirestoreDocumentId(value: string): boolean {
  return value.length > 0 && value.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(value);
}

export function sanitizeAuditTargetId(rawId: string): string {
  const sanitized = rawId
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return sanitized || 'admin_record';
}

export function deriveAdminEffectiveStatus(
  adm: Partial<Pick<AdminAccountInfo, 'isOwner' | 'active' | 'status'>>,
  isOwnerOverride = false
): AdminEffectiveStatus {
  if (adm.isOwner || isOwnerOverride) return 'active';
  if (adm.active === false) {
    return adm.status === 'suspended' ? 'suspended' : 'revoked';
  }
  if (adm.status === 'suspended' || adm.status === 'revoked') {
    return adm.status;
  }
  return 'active';
}

export function normalizeAdminAccountRecord<T extends Partial<AdminAccountInfo>>(
  docId: string,
  raw: T,
  options?: { isOwnerEmail?: boolean }
): AdminAccountInfo {
  const cleanDocId = sanitizeLookupToken(docId);
  const cleanDataId = sanitizeLookupToken(raw.id);
  const cleanUid = sanitizeLookupToken(raw.uid) || cleanDocId || cleanDataId;
  const id = cleanDocId || cleanDataId || cleanUid;
  const email = normalizeAdminEmail(raw.email);
  const isOwner = Boolean(raw.isOwner || options?.isOwnerEmail);
  const status = deriveAdminEffectiveStatus(raw, isOwner);
  const active = isOwner ? true : status === 'active';

  return {
    ...(raw as AdminAccountInfo),
    id,
    uid: cleanUid || id,
    email,
    displayName: typeof raw.displayName === 'string' && raw.displayName.trim() ? raw.displayName : email || id,
    role: 'admin',
    isOwner,
    active,
    status,
    permissions: Array.isArray(raw.permissions) ? ([...raw.permissions] as AdminSectionId[]) : raw.permissions,
    grantedBy: typeof raw.grantedBy === 'string' && raw.grantedBy.trim() ? raw.grantedBy : 'owner',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  };
}

export function getAdminStableTargetKey(adm: Partial<AdminAccountInfo>): string {
  return (
    sanitizeLookupToken(adm.id) ||
    sanitizeLookupToken(adm.uid) ||
    normalizeAdminEmail(adm.email)
  );
}

function uniqueNonEmpty(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function resolveAdminRecordCandidate<
  T extends {
    id?: unknown;
    uid?: unknown;
    email?: unknown;
  },
>(
  records: Array<AdminCandidateRecord<T>>,
  input: AdminLookupInput
): AdminLookupResolution<T> {
  const rawIdentifier = sanitizeLookupToken(input.identifier);
  const strippedSessionIdent = rawIdentifier.startsWith('fb_')
    ? sanitizeLookupToken(rawIdentifier.slice(3))
    : '';
  const docIdHint = sanitizeLookupToken(input.docIdHint);
  const uidHint = sanitizeLookupToken(input.uidHint);
  const emailHint = normalizeAdminEmail(input.emailHint);

  const docIdCandidates = uniqueNonEmpty([docIdHint, rawIdentifier, strippedSessionIdent]);
  const internalIdCandidates = uniqueNonEmpty([docIdHint, rawIdentifier, strippedSessionIdent]);
  const uidCandidates = uniqueNonEmpty([uidHint, rawIdentifier, strippedSessionIdent]);
  const emailCandidates = uniqueNonEmpty([
    emailHint,
    rawIdentifier.includes('@') ? rawIdentifier.toLowerCase() : '',
  ]);

  const attemptedMethods: AdminMatchMethod[] = [];

  const getRecordUid = (r: AdminCandidateRecord<T>) => sanitizeLookupToken(r.data.uid);
  const getRecordEmail = (r: AdminCandidateRecord<T>) => normalizeAdminEmail(r.data.email);
  const getRecordInternalId = (r: AdminCandidateRecord<T>) => sanitizeLookupToken(r.data.id);

  const checkCrossHintConflict = (matched: AdminCandidateRecord<T>): AdminCandidateRecord<T>[] => {
    const conflicts: AdminCandidateRecord<T>[] = [];
    const matchedDocId = sanitizeLookupToken(matched.docId);
    const matchedUid = getRecordUid(matched);
    const matchedEmail = getRecordEmail(matched);

    if (emailHint && matchedEmail && matchedEmail !== emailHint) {
      const emailDocs = records.filter((r) => getRecordEmail(r) === emailHint);
      for (const r of emailDocs) {
        if (sanitizeLookupToken(r.docId) !== matchedDocId) conflicts.push(r);
      }
    }
    if (uidHint && matchedUid && matchedUid !== uidHint) {
      const uidDocs = records.filter((r) => getRecordUid(r) === uidHint);
      for (const r of uidDocs) {
        if (sanitizeLookupToken(r.docId) !== matchedDocId) conflicts.push(r);
      }
    }
    return conflicts;
  };

  const makeAmbiguous = (
    method: AdminMatchMethod,
    matchedRecords: AdminCandidateRecord<T>[]
  ): AdminLookupResolution<T> => {
    const ids = uniqueNonEmpty(matchedRecords.map((r) => sanitizeLookupToken(r.docId) || 'unknown'));
    return {
      ok: false,
      reason: 'AMBIGUOUS_MATCH',
      status: 409,
      code: 'AMBIGUOUS_ADMIN_RECORD',
      attemptedMethods,
      matchedDocIds: ids,
      message: `Ambiguous Admin lookup via ${method}: matched ${ids.length} distinct Admin records (${ids.map(maskLookupHint).join(', ')}). Refusing automatic update to prevent modifying the wrong record.`,
    };
  };

  const evaluateTier = (
    method: AdminMatchMethod,
    candidates: string[],
    extract: (r: AdminCandidateRecord<T>) => string
  ): AdminLookupResolution<T> | null => {
    if (candidates.length === 0) return null;
    attemptedMethods.push(method);
    const matches = records.filter((r) => {
      const value = extract(r);
      return Boolean(value && candidates.includes(value));
    });
    if (matches.length === 0) return null;
    if (matches.length > 1) {
      return makeAmbiguous(method, matches);
    }
    const primary = matches[0];
    const conflicts = checkCrossHintConflict(primary);
    if (conflicts.length > 0) {
      return makeAmbiguous(method, [primary, ...conflicts]);
    }
    return {
      ok: true,
      match: primary,
      matchedBy: method,
      attemptedMethods,
    };
  };

  const byDocId = evaluateTier('firestore_doc_id', docIdCandidates, (r) => sanitizeLookupToken(r.docId));
  if (byDocId) return byDocId;

  const byInternalId = evaluateTier('internal_id_field', internalIdCandidates, getRecordInternalId);
  if (byInternalId) return byInternalId;

  const byUid = evaluateTier('firebase_auth_uid', uidCandidates, getRecordUid);
  if (byUid) return byUid;

  const byEmail = evaluateTier('normalized_email', emailCandidates, getRecordEmail);
  if (byEmail) return byEmail;

  const hintDetails = [
    rawIdentifier ? `param=${maskLookupHint(rawIdentifier)}` : 'param=missing',
    docIdHint ? `docId=${maskLookupHint(docIdHint)}` : '',
    uidHint ? `uid=${maskLookupHint(uidHint)}` : '',
    emailHint ? `email=${maskLookupHint(emailHint)}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return {
    ok: false,
    reason: 'NOT_FOUND',
    status: 404,
    code: 'ADMIN_RECORD_NOT_FOUND',
    attemptedMethods,
    message: `Admin record not found after searching ${records.length} admin record(s) via [${attemptedMethods.join(', ') || 'none'}] (${hintDetails}).`,
  };
}
