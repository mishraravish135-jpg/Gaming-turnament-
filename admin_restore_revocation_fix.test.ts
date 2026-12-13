import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { createApiRouter } from './server/routes.ts';
import { getDb, reloadDbFromDisk, saveDb } from './server/db.ts';
import {
  AUTHORIZED_OWNER_EMAIL,
  createAdminSession,
  hasAdminSection,
  hashPassword,
} from './server/auth.ts';
import type { AdminAccount, AdminSectionId } from './server/types.ts';
import type { AdminAccountInfo } from './src/types.ts';
import {
  deriveAdminEffectiveStatus,
  getAdminStableTargetKey,
  normalizeAdminAccountRecord,
  resolveAdminRecordCandidate,
  sanitizeAuditTargetId,
  sanitizeLookupToken,
} from './src/lib/adminRecordResolver.ts';

const DB_PATH = path.resolve(process.cwd(), 'data/booyah_arena_db.json');

const SECTIONS_03_15: AdminSectionId[] = [
  '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15',
];
const SECTIONS_01_15: AdminSectionId[] = [
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15',
];

test('Unit: adminRecordResolver preserves Firestore docId, resolves across docId/UID/email, and rejects ambiguous/missing lookups safely', () => {
  assert.strictEqual(sanitizeLookupToken('undefined'), '');
  assert.strictEqual(sanitizeLookupToken('null'), '');
  assert.strictEqual(sanitizeLookupToken('  adm_123  '), 'adm_123');
  assert.strictEqual(sanitizeAuditTargetId('a1.flash9098@gmail.com'), 'a1_flash9098_gmail_com');

  // Simulate Firestore doc where document data has NO `id` field (forbidden by firestore.rules)
  const hydratedRahul1 = normalizeAdminAccountRecord('adm_rahul_0315_doc', {
    uid: 'fb_uid_rahul_1',
    email: 'A1.Flash9098@Gmail.Com',
    displayName: 'Rahul',
    role: 'admin',
    isOwner: false,
    active: false,
    status: 'revoked',
    permissions: SECTIONS_03_15,
    grantedBy: AUTHORIZED_OWNER_EMAIL,
    revokedAt: '2026-12-10T10:00:00.000Z',
    revokedBy: AUTHORIZED_OWNER_EMAIL,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  } as Partial<AdminAccountInfo>);

  assert.strictEqual(hydratedRahul1.id, 'adm_rahul_0315_doc');
  assert.strictEqual(hydratedRahul1.uid, 'fb_uid_rahul_1');
  assert.strictEqual(hydratedRahul1.email, 'a1.flash9098@gmail.com');
  assert.strictEqual(deriveAdminEffectiveStatus(hydratedRahul1), 'revoked');
  assert.strictEqual(getAdminStableTargetKey(hydratedRahul1), 'adm_rahul_0315_doc');
  assert.deepStrictEqual(hydratedRahul1.permissions, SECTIONS_03_15);

  const hydratedRahul2 = normalizeAdminAccountRecord('fb_uid_rahul_2', {
    uid: 'fb_uid_rahul_2',
    email: 'sonudon40556@gmail.com',
    displayName: 'RAHUL',
    role: 'admin',
    isOwner: false,
    active: false,
    status: 'revoked',
    permissions: SECTIONS_01_15,
    grantedBy: AUTHORIZED_OWNER_EMAIL,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  } as Partial<AdminAccountInfo>);

  const records = [
    { docId: hydratedRahul1.id, data: hydratedRahul1 },
    { docId: hydratedRahul2.id, data: hydratedRahul2 },
  ];

  // Resolve by docId when docId !== uid
  const byDocId = resolveAdminRecordCandidate(records, { identifier: 'adm_rahul_0315_doc' });
  assert.strictEqual(byDocId.ok, true);
  if (byDocId.ok) {
    assert.strictEqual(byDocId.matchedBy, 'firestore_doc_id');
    assert.strictEqual(byDocId.match.docId, 'adm_rahul_0315_doc');
  }

  // Resolve by Firebase Auth UID even when docId !== uid
  const byUid = resolveAdminRecordCandidate(records, { identifier: 'fb_uid_rahul_1' });
  assert.strictEqual(byUid.ok, true);
  if (byUid.ok) {
    assert.strictEqual(byUid.matchedBy, 'firebase_auth_uid');
    assert.strictEqual(byUid.match.docId, 'adm_rahul_0315_doc');
  }

  // Resolve by normalized email
  const byEmail = resolveAdminRecordCandidate(records, { identifier: '  SONUDON40556@GMAIL.COM ' });
  assert.strictEqual(byEmail.ok, true);
  if (byEmail.ok) {
    assert.strictEqual(byEmail.matchedBy, 'normalized_email');
    assert.strictEqual(byEmail.match.docId, 'fb_uid_rahul_2');
  }

  // Resolve safely even if URL param was literal 'undefined' as long as hints are passed
  const byHints = resolveAdminRecordCandidate(records, {
    identifier: 'undefined',
    emailHint: 'a1.flash9098@gmail.com',
  });
  assert.strictEqual(byHints.ok, true);
  if (byHints.ok) {
    assert.strictEqual(byHints.match.docId, 'adm_rahul_0315_doc');
  }

  // Ambiguous duplicate email records must be rejected with 409 (never mutated)
  const duplicateRecords = [
    ...records,
    {
      docId: 'dup_rahul_doc',
      data: {
        ...hydratedRahul1,
        id: 'dup_rahul_doc',
        uid: 'other_uid',
      },
    },
  ];
  const ambiguous = resolveAdminRecordCandidate(duplicateRecords, {
    identifier: 'a1.flash9098@gmail.com',
  });
  assert.strictEqual(ambiguous.ok, false);
  if (!ambiguous.ok) {
    assert.strictEqual(ambiguous.reason, 'AMBIGUOUS_MATCH');
    assert.strictEqual(ambiguous.status, 409);
    assert.strictEqual(ambiguous.matchedDocIds?.length, 2);
  }

  // Missing lookup reports diagnostic 404 with attempted methods
  const missing = resolveAdminRecordCandidate(records, { identifier: 'missing@booyah.local' });
  assert.strictEqual(missing.ok, false);
  if (!missing.ok) {
    assert.strictEqual(missing.reason, 'NOT_FOUND');
    assert.strictEqual(missing.status, 404);
    assert.ok(missing.attemptedMethods.includes('normalized_email'));
    assert.ok(missing.message.includes('Admin record not found after searching'));
  }
});

test('Integration: Express Admin restore, remove-revocation, RBAC, ambiguity, and audit logs preserve exact sections', async () => {
  const originalDbRaw = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH, 'utf8') : null;
  let server: http.Server | null = null;

  try {
    reloadDbFromDisk();
    const db = getDb();
    const nowIso = new Date().toISOString();

    const ownerAdmin: AdminAccount = {
      id: 'adm_owner_restore_test',
      uid: 'uid_owner_restore_test',
      email: AUTHORIZED_OWNER_EMAIL,
      displayName: 'Project Owner',
      passwordHash: hashPassword('OwnerPass123!'),
      role: 'admin',
      isOwner: true,
      active: true,
      status: 'active',
      permissions: SECTIONS_01_15,
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const rahul1: AdminAccount = {
      id: 'adm_rahul_03_15',
      uid: 'fb_uid_rahul_03_15',
      email: 'a1.flash9098@gmail.com',
      displayName: 'Rahul',
      passwordHash: hashPassword('SubPass123!'),
      role: 'admin',
      isOwner: false,
      active: false,
      status: 'revoked',
      permissions: [...SECTIONS_03_15],
      grantedBy: AUTHORIZED_OWNER_EMAIL,
      revokedAt: nowIso,
      revokedBy: AUTHORIZED_OWNER_EMAIL,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const rahul2: AdminAccount = {
      id: 'adm_rahul_01_15',
      uid: 'fb_uid_rahul_01_15',
      email: 'sonudon40556@gmail.com',
      displayName: 'RAHUL',
      passwordHash: hashPassword('SubPass123!'),
      role: 'admin',
      isOwner: false,
      active: false,
      status: 'revoked',
      permissions: [...SECTIONS_01_15],
      grantedBy: AUTHORIZED_OWNER_EMAIL,
      revokedAt: nowIso,
      revokedBy: AUTHORIZED_OWNER_EMAIL,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const activeNonOwnerSubAdmin: AdminAccount = {
      id: 'adm_active_non_owner_test',
      uid: 'fb_uid_active_non_owner_test',
      email: 'moderator_test@booyah.local',
      displayName: 'Mod Test',
      passwordHash: hashPassword('ModPass123!'),
      role: 'admin',
      isOwner: false,
      active: true,
      status: 'active',
      permissions: ['03', '04'],
      grantedBy: AUTHORIZED_OWNER_EMAIL,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.admin_accounts.push(ownerAdmin, rahul1, rahul2, activeNonOwnerSubAdmin);
    saveDb(db);

    const ownerToken = createAdminSession(ownerAdmin, 'owner_configured_password', true).token;
    const rahul2Token = createAdminSession(rahul2, 'firebase_email', true).token;
    const modToken = createAdminSession(activeNonOwnerSubAdmin, 'firebase_email', true).token;

    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter());
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}/api`;

    const callOwner = async (urlPath: string, method = 'POST', body: Record<string, unknown> = {}) => {
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      });
      const json = (await res.json()) as Record<string, unknown>;
      return { status: res.status, json };
    };

    // 1a. Revoked Sub-Admin cannot authenticate (401)
    const revokedAttempt = await fetch(`${baseUrl}/admin/admins/${rahul1.id}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rahul2Token}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(revokedAttempt.status, 401);

    // 1b. Active non-Owner Sub-Admin is strictly forbidden from calling restore (403)
    const nonOwnerAttempt = await fetch(`${baseUrl}/admin/admins/${rahul1.id}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${modToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(nonOwnerAttempt.status, 403);

    // 2. Restore Rahul (a1.flash9098@gmail.com) via UID when docId !== uid, preserving 03-15
    const restoreRes = await callOwner(`/admin/admins/${rahul1.uid}/restore`, 'POST', {
      docId: rahul1.id,
      uid: rahul1.uid,
      email: rahul1.email,
    });
    assert.strictEqual(restoreRes.status, 200);
    const restored1 = restoreRes.json.admin as AdminAccount;
    assert.strictEqual(restored1.active, true);
    assert.strictEqual(restored1.status, 'active');
    assert.deepStrictEqual(restored1.permissions, SECTIONS_03_15);

    // 3. Remove Revocation on RAHUL (sonudon40556@gmail.com) via normalized email, clearing revokedAt/By & preserving 01-15
    const removeRevRes = await callOwner(
      `/admin/admins/${encodeURIComponent('SONUDON40556@GMAIL.COM')}/remove-revocation`,
      'POST',
      { email: rahul2.email }
    );
    assert.strictEqual(removeRevRes.status, 200);
    const restored2 = removeRevRes.json.admin as AdminAccount;
    assert.strictEqual(restored2.active, true);
    assert.strictEqual(restored2.status, 'active');
    assert.strictEqual(restored2.revokedAt, null);
    assert.strictEqual(restored2.revokedBy, null);
    assert.deepStrictEqual(restored2.permissions, SECTIONS_01_15);

    // 4. Verify database state, audit logs, and RBAC section checks
    const freshDb = getDb();
    const dbR1 = freshDb.admin_accounts.find((a) => a.id === rahul1.id)!;
    const dbR2 = freshDb.admin_accounts.find((a) => a.id === rahul2.id)!;
    assert.strictEqual(dbR1.status, 'active');
    assert.strictEqual(dbR1.active, true);
    assert.deepStrictEqual(dbR1.permissions, SECTIONS_03_15);
    assert.strictEqual(hasAdminSection(dbR1, '01'), false);
    assert.strictEqual(hasAdminSection(dbR1, '03'), true);
    assert.strictEqual(hasAdminSection(dbR1, '15'), true);

    assert.strictEqual(dbR2.status, 'active');
    assert.strictEqual(dbR2.active, true);
    assert.strictEqual(dbR2.revokedAt, null);
    assert.deepStrictEqual(dbR2.permissions, SECTIONS_01_15);
    assert.strictEqual(hasAdminSection(dbR2, '01'), true);
    assert.strictEqual(hasAdminSection(dbR2, '15'), true);

    const restoreAudit = freshDb.audit_logs.find(
      (l) => l.action === 'RESTORE_ADMIN_ACCESS' && l.targetId === rahul1.id
    );
    const removeRevAudit = freshDb.audit_logs.find(
      (l) => l.action === 'REMOVE_ADMIN_REVOCATION' && l.targetId === rahul2.id
    );
    assert.ok(restoreAudit, 'RESTORE_ADMIN_ACCESS audit log must be recorded');
    assert.ok(removeRevAudit, 'REMOVE_ADMIN_REVOCATION audit log must be recorded');

    // 5. Ambiguity check: duplicate email record triggers 409 without modifying either record
    freshDb.admin_accounts.push({
      ...rahul1,
      id: 'adm_rahul_duplicate',
      uid: 'fb_uid_rahul_duplicate',
      active: false,
      status: 'revoked',
    });
    saveDb(freshDb);

    const ambigRes = await callOwner(
      `/admin/admins/${encodeURIComponent(rahul1.email)}/restore`,
      'POST',
      {}
    );
    assert.strictEqual(ambigRes.status, 409);
    assert.strictEqual(ambigRes.json.code, 'AMBIGUOUS_ADMIN_RECORD');
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (originalDbRaw !== null) {
      fs.writeFileSync(DB_PATH, originalDbRaw, 'utf8');
      reloadDbFromDisk();
    }
  }
});
