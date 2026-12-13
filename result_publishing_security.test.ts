import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  findUndefinedPaths,
  sanitizeFirestoreData,
  validateBulkResultsPayload,
  validateWinnerPublicationPayload,
} from './src/lib/firestoreSanitizer.ts';

test('sanitizeFirestoreData eliminates undefined recursively while preserving null, 0, false, and []', () => {
  const input = {
    id: 'trn_932b076eeafa',
    championTeam: 'TEAM HAWK',
    secondTeam: undefined,
    notes: null,
    entryFee: 0,
    isArchived: false,
    extra: [],
    nested: {
      mvpUid: undefined,
      kills: 0,
      verified: false,
    },
    placements: [
      {
        rank: 1,
        label: '1st Place',
        teamName: 'TEAM HAWK',
        slotNumber: 1,
        captainUid: undefined,
        prizeAmount: 17,
      },
      undefined,
    ],
  };

  const sanitized = sanitizeFirestoreData(input);
  assert.equal(findUndefinedPaths(sanitized).length, 0);
  assert.equal('secondTeam' in sanitized, false);
  assert.equal(sanitized.notes, null);
  assert.equal(sanitized.entryFee, 0);
  assert.equal(sanitized.isArchived, false);
  assert.deepEqual(sanitized.extra, []);
  assert.equal('mvpUid' in sanitized.nested, false);
  assert.equal(sanitized.nested.kills, 0);
  assert.equal(sanitized.nested.verified, false);
  assert.equal(sanitized.placements.length, 1);
  const firstPlacement = sanitized.placements[0];
  assert.ok(firstPlacement);
  assert.equal('captainUid' in firstPlacement, false);
  assert.equal(firstPlacement.prizeAmount, 17);
});

test('validateWinnerPublicationPayload accepts valid 1V1 FREE (trn_932b076eeafa) winner payload', () => {
  const nowIso = new Date().toISOString();
  assert.doesNotThrow(() =>
    validateWinnerPublicationPayload({
      tournamentId: 'trn_932b076eeafa',
      firstTeam: 'PLAYER_ALPHA',
      declaredAt: nowIso,
      placements: [
        {
          rank: 1,
          label: '1st Place',
          teamName: 'PLAYER_ALPHA',
          slotNumber: 1,
          prizeAmount: 17,
        },
      ],
    })
  );

  assert.throws(
    () =>
      validateWinnerPublicationPayload({
        tournamentId: 'trn_932b076eeafa',
        firstTeam: '   ',
        declaredAt: nowIso,
      }),
    /1st Place Winner is required/i
  );
});

test('validateBulkResultsPayload rejects negative kills and accepts valid rows', () => {
  assert.doesNotThrow(() =>
    validateBulkResultsPayload({
      matchId: 'mat_1',
      tournamentId: 'trn_932b076eeafa',
      entries: [
        { registrationId: 'reg_1', kills: 0, placement: 1 },
        { registrationId: 'reg_2', kills: 3, placement: 2 },
      ],
    })
  );

  assert.throws(
    () =>
      validateBulkResultsPayload({
        matchId: 'mat_1',
        tournamentId: 'trn_932b076eeafa',
        entries: [{ registrationId: 'reg_1', kills: -1, placement: 1 }],
      }),
    /invalid kills value/i
  );
});

test('firestore.rules allows Result Publishing, Match History archive, and Sub-Admin self-read securely', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // Sub-admin self-get matches isAdmin() without lowering Owner verification
  assert.match(
    rules,
    /match \/admins\/\{adminUid\}[\s\S]*allow get: if isValidId\(adminUid\) && \(isOwner\(\) \|\| \(isSignedIn\(\) && request\.auth\.uid == adminUid\)\);/
  );
  assert.match(rules, /function isOwner\(\) \{\s*return isVerifiedUser\(\)/);

  // Tournaments update allowlist covers result publication & archive fields
  for (const field of ['declaredWinners', 'championTeam', 'resultsPublished', 'resultsPublishedAt', 'isArchived', 'archivedAt', 'leaderboardPublished', 'status']) {
    assert.equal(rules.includes(`'${field}'`), true, `firestore.rules must permit field ${field}`);
  }

  // Match history rule block exists and restricts writes to Section 07/08 admins or Owner
  assert.match(
    rules,
    /match \/match_history\/\{historyId\}[\s\S]*allow create, update: if isValidId\(historyId\) && isAdmin\(\) && \(hasAdminSection\('07'\) \|\| hasAdminSection\('08'\)\) && isValidMatchHistoryEntry\(incoming\(\)\)/
  );

  // Never publicly writable
  assert.equal(/allow write:\s*if\s*true/.test(rules), false);
  assert.equal(/allow create:\s*if\s*true/.test(rules), false);
  assert.equal(/allow update:\s*if\s*true/.test(rules), false);
});

test('api.ts error extractor preserves exact Firebase permission-denied code and path', () => {
  const apiSource = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/api.ts'), 'utf8');
  assert.equal(apiSource.includes('parsed.code'), true);
  assert.equal(apiSource.includes('Firestore [${codeTag}]'), true);
});
