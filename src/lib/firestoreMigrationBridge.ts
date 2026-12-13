import { collection, doc, getDoc, getDocs, limit, query, writeBatch } from 'firebase/firestore';
import { auth, db, isAuthorizedOwnerEmail } from './firebase';
import { DEFAULT_GAME_MODULES, sanitizePublicMatch, sanitizeTournamentPublic } from './firestoreStore';
import type {
  AdminMatch,
  Announcement,
  MatchResult,
  Payment,
  Registration,
  SponsorMatch,
  Tournament,
  User,
  WalletAccount,
  WalletTransaction,
} from '../types';

export interface LegacySnapshotPayload {
  available: boolean;
  sourcePath: string;
  counts: Record<string, number>;
  data: {
    users: User[];
    wallets: WalletAccount[];
    wallet_transactions: WalletTransaction[];
    tournaments: Tournament[];
    tournament_matches: AdminMatch[];
    registrations: Registration[];
    payments: Payment[];
    results: MatchResult[];
    announcements: Announcement[];
    sponsor_matches: SponsorMatch[];
  };
}

export interface MigrationDryRunSummary {
  checkedAt: string;
  legacyCounts: Record<string, number>;
  existingFirestoreCounts: Record<string, number>;
  missingToUpsertCounts: Record<string, number>;
  preservedExistingIds: string[];
  totalMissingToInsert: number;
}

export interface MigrationExecuteResult {
  executedAt: string;
  insertedCount: number;
  skippedExistingCount: number;
  details: Record<string, { inserted: number; skippedExisting: number }>;
}

async function requireOwnerToken(): Promise<string> {
  const cur = auth.currentUser;
  if (!cur || !cur.emailVerified || !isAuthorizedOwnerEmail(cur.email)) {
    throw new Error('Only the verified Project Owner (mishraravish135@gmail.com) can inspect or run migration.');
  }
  return await cur.getIdToken(true);
}

export async function fetchLegacyJsonSnapshot(): Promise<LegacySnapshotPayload> {
  const token = await requireOwnerToken();
  const res = await fetch('/api/owner/legacy-snapshot', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = (await res.json().catch(() => ({}))) as LegacySnapshotPayload & { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || `Failed to read legacy snapshot (${res.status})`);
  }
  return payload;
}

export async function previewLegacyFirestoreMigration(): Promise<{
  snapshot: LegacySnapshotPayload;
  summary: MigrationDryRunSummary;
}> {
  const snapshot = await fetchLegacyJsonSnapshot();
  const collectionsToCheck = [
    'tournaments',
    'tournament_matches',
    'users',
    'wallets',
    'wallet_transactions',
    'registrations',
    'payments',
    'results',
    'announcements',
    'sponsor_matches',
  ] as const;

  const existingIdsByCol: Record<string, Set<string>> = {};
  const existingCounts: Record<string, number> = {};
  const missingCounts: Record<string, number> = {};
  const preservedIds: string[] = [];

  await Promise.all(
    collectionsToCheck.map(async (colName) => {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      const idSet = new Set<string>(snap.docs.map((d) => d.id));
      existingIdsByCol[colName] = idSet;
      existingCounts[colName] = idSet.size;
      const legacyItems = (snapshot.data[colName] || []) as Array<{ id?: string; uid?: string; walletId?: string; userId?: string }>;
      let missing = 0;
      for (const item of legacyItems) {
        const docId =
          colName === 'users'
            ? item.uid || item.id
            : colName === 'wallets'
            ? item.userId || item.walletId
            : item.id;
        if (!docId) continue;
        if (idSet.has(docId)) {
          preservedIds.push(`${colName}/${docId}`);
        } else {
          missing += 1;
        }
      }
      missingCounts[colName] = missing;
    })
  );

  const totalMissingToInsert = Object.values(missingCounts).reduce((a, b) => a + b, 0);

  return {
    snapshot,
    summary: {
      checkedAt: new Date().toISOString(),
      legacyCounts: snapshot.counts,
      existingFirestoreCounts: existingCounts,
      missingToUpsertCounts: missingCounts,
      preservedExistingIds: preservedIds,
      totalMissingToInsert,
    },
  };
}

/**
 * Non-destructive idempotent upsert: ONLY creates documents whose IDs do not already exist in Cloud Firestore.
 * NEVER overwrites, edits, or deletes existing Firestore production documents (e.g. trn_70dd52839674 or m_live_1).
 */
export async function executeNonDestructiveLegacyMigration(): Promise<MigrationExecuteResult> {
  const { snapshot } = await previewLegacyFirestoreMigration();
  const details: Record<string, { inserted: number; skippedExisting: number }> = {};
  let insertedCount = 0;
  let skippedExistingCount = 0;

  const commitBatchChunk = async (
    colName: string,
    entries: Array<{ id: string; data: Record<string, unknown> }>
  ) => {
    details[colName] = { inserted: 0, skippedExisting: 0 };
    let batch = writeBatch(db);
    let opCount = 0;

    for (const entry of entries) {
      if (!entry.id) continue;
      const targetRef = doc(db, colName, entry.id);
      const existingSnap = await getDoc(targetRef);
      if (existingSnap.exists()) {
        details[colName].skippedExisting += 1;
        skippedExistingCount += 1;
        continue;
      }
      batch.set(targetRef, entry.data);
      details[colName].inserted += 1;
      insertedCount += 1;
      opCount += 1;
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }
    if (opCount > 0) {
      await batch.commit();
    }
  };

  await commitBatchChunk(
    'game_registry',
    DEFAULT_GAME_MODULES.map((g) => ({ id: g.id, data: g as unknown as Record<string, unknown> }))
  );

  await commitBatchChunk(
    'tournaments',
    (snapshot.data.tournaments || []).map((t) => ({
      id: t.id,
      data: sanitizeTournamentPublic(t) as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'tournament_matches',
    (snapshot.data.tournament_matches || []).map((m) => ({
      id: m.id,
      data: sanitizePublicMatch(m) as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'users',
    (snapshot.data.users || []).map((u) => {
      const uid = u.uid || u.id;
      return {
        id: uid,
        data: { ...u, uid, id: u.id || uid, role: 'player' } as unknown as Record<string, unknown>,
      };
    })
  );

  await commitBatchChunk(
    'wallets',
    (snapshot.data.wallets || []).map((w) => ({
      id: w.userId || w.walletId,
      data: { ...w, gameId: w.gameId || 'freefire' } as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'wallet_transactions',
    (snapshot.data.wallet_transactions || []).map((tx) => ({
      id: tx.id,
      data: { ...tx, gameId: tx.gameId || 'freefire' } as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'registrations',
    (snapshot.data.registrations || []).map((r) => ({
      id: r.id,
      data: r as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'payments',
    (snapshot.data.payments || []).map((p) => ({
      id: p.id,
      data: p as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'results',
    (snapshot.data.results || []).map((r) => ({
      id: r.id,
      data: r as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'announcements',
    (snapshot.data.announcements || []).map((a) => ({
      id: a.id,
      data: a as unknown as Record<string, unknown>,
    }))
  );

  await commitBatchChunk(
    'sponsor_matches',
    (snapshot.data.sponsor_matches || []).map((s) => ({
      id: s.id,
      data: s as unknown as Record<string, unknown>,
    }))
  );

  return {
    executedAt: new Date().toISOString(),
    insertedCount,
    skippedExistingCount,
    details,
  };
}
