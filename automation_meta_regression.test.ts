/**
 * BOOYAH ARENA — Regression Suite for `cc.automationMeta.filter` Fix
 * and Integrity Drift Alert Deduplication (>120-char dedupeKey bug)
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import express from 'express';
import {
  normalizeAiDashboardSnapshot,
  normalizeAutomationMeta,
} from './src/components/admin/aiNormalizers.ts';
import { ALL_AUTOMATION_KEYS, AUTOMATION_META, getAutomationMetaList } from './server/aiControl.ts';
import { createAdminSession, hashPassword } from './server/auth.ts';
import { getDb, reloadDbFromDisk } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { raiseAiAlert } from './server/aiTelemetry.ts';

async function runSuite() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'booyah_arena_db.json');
  const baselinePath = path.join(dataDir, 'integrity_baseline.json');
  const baselineHistoryPath = path.join(dataDir, 'integrity_baseline_history.json');
  const ctrlPath = path.join(dataDir, 'ai_control_state.json');

  const backups = {
    db: fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf8') : null,
    baseline: fs.existsSync(baselinePath) ? fs.readFileSync(baselinePath, 'utf8') : null,
    baselineHistory: fs.existsSync(baselineHistoryPath) ? fs.readFileSync(baselineHistoryPath, 'utf8') : null,
    ctrl: fs.existsSync(ctrlPath) ? fs.readFileSync(ctrlPath, 'utf8') : null,
  };

  try {
    // 1. Unit tests for normalizeAutomationMeta edge cases
    const validList = getAutomationMetaList();
    assert.equal(Array.isArray(validList), true, 'getAutomationMetaList() must return an array');
    assert.equal(validList.length, ALL_AUTOMATION_KEYS.length, 'Must include all 11 automation keys');
    for (const k of ALL_AUTOMATION_KEYS) {
      assert.equal(
        validList.some((item) => item.key === k),
        true,
        `Missing automationMeta entry for ${k}`
      );
    }

    // Valid array
    const normValid = normalizeAutomationMeta(validList);
    assert.equal(normValid.length, ALL_AUTOMATION_KEYS.length);
    assert.equal(normValid.filter((m) => m.category === 'recovery').length, 5);
    assert.equal(normValid.filter((m) => m.category === 'operations').length, 6);

    // Empty array
    const normEmpty = normalizeAutomationMeta([]);
    assert.equal(Array.isArray(normEmpty), true);
    assert.equal(normEmpty.length, 0);
    assert.equal(normEmpty.filter((m) => m.category === 'recovery').length, 0);

    // Legacy object Record<AiAutomationKey, { label, description, riskLevel }>
    const normLegacyObj = normalizeAutomationMeta(AUTOMATION_META);
    assert.equal(Array.isArray(normLegacyObj), true);
    assert.equal(normLegacyObj.length, ALL_AUTOMATION_KEYS.length);
    const recoveryFromLegacy = normLegacyObj.filter((m) => m.category === 'recovery');
    assert.equal(recoveryFromLegacy.length, 5);
    const recItem = normLegacyObj.find((m) => m.key === 'autoRecovery');
    assert.ok(recItem);
    assert.equal(recItem.risk, 'critical');

    // Legacy object without category/risk (pure old backend shape)
    const pureOldShape = {
      autoRecovery: {
        label: 'Auto-Recovery Systems',
        description: 'Legacy desc',
        riskLevel: 'restricted',
      },
      backgroundAiTasks: {
        label: 'Background AI Tasks',
        description: 'Legacy ops desc',
        riskLevel: 'normal',
      },
    };
    const normOld = normalizeAutomationMeta(pureOldShape);
    assert.equal(normOld.length, 2);
    assert.equal(normOld.filter((m) => m.category === 'recovery').length, 1);
    assert.equal(normOld.filter((m) => m.category === 'operations').length, 1);
    assert.equal(normOld[0].risk, 'critical');
    assert.equal(normOld[1].risk, 'low');

    // JSON strings (valid array string, valid object string, malformed string)
    const normJsonArray = normalizeAutomationMeta(JSON.stringify(validList));
    assert.equal(normJsonArray.length, 11);
    const normJsonObj = normalizeAutomationMeta(JSON.stringify(pureOldShape));
    assert.equal(normJsonObj.length, 2);
    assert.deepEqual(normalizeAutomationMeta('{not-valid-json'), []);
    assert.deepEqual(normalizeAutomationMeta(''), []);

    // Null, undefined, primitives
    for (const bad of [null, undefined, 42, true, false, Symbol('x')]) {
      const normalized = normalizeAutomationMeta(bad);
      assert.equal(Array.isArray(normalized), true);
      assert.deepEqual(normalized.filter((m) => m.category === 'recovery'), []);
    }

    // Malformed array containing valid + corrupt entries
    const mixedArray = normalizeAutomationMeta([
      null,
      123,
      'corrupt',
      { description: 'missing key should skip' },
      { key: 'autoRepair', label: 'Auto-Repair Execution', riskLevel: 'high' },
    ]);
    assert.equal(mixedArray.length, 1);
    assert.equal(mixedArray[0].key, 'autoRepair');
    assert.equal(mixedArray[0].risk, 'high');
    assert.equal(mixedArray[0].category, 'operations');

    // Full snapshot boundary normalizer with malformed legacy/null fields
    const normSnap = normalizeAiDashboardSnapshot({
      controlCenter: {
        version: 3,
        globalAutonomousAi: false,
        automations: { autoRecovery: 1, backgroundAiTasks: 0 },
        automationMeta: pureOldShape,
        configHistory: [{ version: 1, createdAt: '2026-11-24T00:00:00.000Z', actor: 'owner@test.gg', reason: 'Init' }],
        auditLogs: [{ id: 'a1', moduleId: 'guardian', decision: 'BLOCKED', action: 'test', previousState: 'OFF', newState: 'OFF', actor: 'sys', actorRole: 'system', timestamp: '2026-11-24T00:00:00.000Z', executionResult: 'Blocked cleanly' }],
      },
    });
    assert.equal(normSnap.controlCenter.automationMeta.filter((m) => m.category === 'recovery').length, 1);
    assert.equal(normSnap.controlCenter.configHistory[0].createdBy, 'owner@test.gg');
    assert.equal(normSnap.controlCenter.auditLogs[0].module, 'guardian');

    // 2. Live Express API verification of /api/owner/ai/control
    const app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use('/api', createApiRouter());
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    try {
      const db = getDb();
      const nowIso = new Date().toISOString();
      const ownerAdmin = {
        id: `adm_reg_${crypto.randomBytes(3).toString('hex')}`,
        uid: `uid_reg_${crypto.randomBytes(3).toString('hex')}`,
        email: `owner.reg.${Date.now()}@booyah.test`,
        displayName: 'OWNER_REG',
        passwordHash: hashPassword(`RegOwn#${crypto.randomBytes(6).toString('hex')}`),
        role: 'admin' as const,
        isOwner: true,
        active: true,
        permissions: ['01', '12', '13', '14', '15'] as ('01' | '12' | '13' | '14' | '15')[],
        grantedBy: 'system',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.admin_accounts.push(ownerAdmin);
      const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

      const res = await fetch(`http://127.0.0.1:${port}/api/owner/ai/control`, {
        headers: { Authorization: `Bearer ${ownerSession.token}` },
      });
      assert.equal(res.status, 200);
      const payload = (await res.json()) as { controlCenter?: { automationMeta?: unknown } };
      assert.equal(Array.isArray(payload.controlCenter?.automationMeta), true, 'API controlCenter.automationMeta must be an array');
      assert.equal((payload.controlCenter?.automationMeta as unknown[]).length, 11);

      const normalizedFromApi = normalizeAiDashboardSnapshot(payload);
      assert.equal(normalizedFromApi.controlCenter.automationMeta.filter((m) => m.category === 'recovery').length, 5);
      assert.equal(normalizedFromApi.controlCenter.automationMeta.filter((m) => m.category === 'operations').length, 6);

      // 3. Long dedupeKey (>120 chars) deduplication regression test (prevents duplicate CODE_OR_CONFIG_DRIFT bursts)
      const longKey =
        'integrity_drift_server.ts(modified), server/routes.ts(modified), server/db.ts(modified), server/types.ts(modified), server/aiEcosystem.ts(modified), firestore.rules(modified)';
      assert.equal(longKey.length > 120, true);
      const firstAlert = raiseAiAlert(db, {
        dedupeKey: longKey,
        severity: 'critical',
        category: 'System Integrity',
        title: 'Drift Test 1',
        message: 'Test message',
        cooldownMinutes: 15,
      });
      assert.ok(firstAlert, 'First alert with long dedupeKey should be created');

      const secondAlert = raiseAiAlert(db, {
        dedupeKey: longKey,
        severity: 'critical',
        category: 'System Integrity',
        title: 'Drift Test 2',
        message: 'Duplicate within cooldown',
        cooldownMinutes: 15,
      });
      assert.equal(secondAlert, null, 'Second alert with identical >120-char dedupeKey within cooldown MUST be suppressed');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    console.log('✓ All automationMeta normalization & integrity alert deduplication regression tests passed');
  } finally {
    const restoreFile = (p: string, val: string | null) => {
      if (val !== null) fs.writeFileSync(p, val, 'utf8');
      else if (fs.existsSync(p)) fs.unlinkSync(p);
    };
    restoreFile(dbPath, backups.db);
    restoreFile(baselinePath, backups.baseline);
    restoreFile(baselineHistoryPath, backups.baselineHistory);
    restoreFile(ctrlPath, backups.ctrl);
    reloadDbFromDisk();
  }
}

runSuite().catch((err) => {
  console.error('AUTOMATION META REGRESSION TEST FAILED:', err);
  process.exit(1);
});
