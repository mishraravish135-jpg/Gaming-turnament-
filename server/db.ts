import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hashPassword } from './auth.ts';
import { attachAuditChain } from './security.ts';
import { auditAndMigrateHistoricalData } from './matchHistory.ts';
import { dedupeDatabaseRecordsToTrash } from './dataManagement.ts';
import type {
  BooyahDatabase,
  BracketMatch,
  DurableEmergencyState,
  AdSenseSettings,
  GameModuleConfig,
  LeaderboardEntry,
  MatchPairing,
  PaymentSettings,
  PlayerIdentity,
  Registration,
  SponsorMatch,
  SupportSettings,
  TieBreakerRule,
  Tombstone,
  Tournament,
  TournamentRuleBlock,
  TournamentRuleBlockKind,
  User,
  WalletAccount,
  WalletIdentityHistoryEntry,
} from './types.ts';

export function buildDefaultSupportSettings(): SupportSettings {
  return {
    supportPhone: '',
    whatsappNumber: '',
    supportEmail: 'support@booyaharena.gg',
    whatsappEnabled: false,
    supportMessage:
      'Support desk operates daily from 10:00 AM to 10:00 PM IST. Always quote your Registration ID when contacting our team.',
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

export function buildDefaultPaymentSettings(): PaymentSettings {
  return {
    upiId: 'booyaharena@upi',
    qrCodeUrl: '',
    paymentInstructions:
      'Scan the official UPI QR code or pay directly to the UPI ID shown above. Enter your 12-digit UTR / Transaction Reference ID below to submit for Admin verification.',
    upiPaymentEnabled: true,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

export function buildDefaultAdSenseSettings(): AdSenseSettings {
  return {
    enabled: false,
    sandboxMode: true,
    publisherId: '',
    autoAdsEnabled: false,
    adUnits: [
      {
        unitId: 'unit_hp_top',
        name: 'Homepage Header Leaderboard',
        slotId: '1001001001',
        format: 'horizontal',
        responsive: true,
        enabled: true,
        placement: 'homepage_banner',
        deviceTarget: 'all',
      },
      {
        unitId: 'unit_tour_list',
        name: 'Tournament Listing Top Card',
        slotId: '2002002002',
        format: 'rectangle',
        responsive: true,
        enabled: true,
        placement: 'tournament_listing_header',
        deviceTarget: 'all',
      },
      {
        unitId: 'unit_content_footer',
        name: 'Public Guide & Rules Footer',
        slotId: '3003003003',
        format: 'auto',
        responsive: true,
        enabled: false,
        placement: 'content_page',
        deviceTarget: 'desktop_only',
      },
    ],
    verificationStatus: 'Unconfigured',
    policyCompliant: true,
    disallowOnSensitiveViews: true,
    lastVerifiedAt: null,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

export const DEFAULT_GAME_MODULES: GameModuleConfig[] = [
  {
    id: 'freefire',
    name: 'Free Fire MAX',
    shortName: 'FF MAX',
    genre: 'Battle Royale',
    status: 'active',
    publisher: 'Garena',
    gameIdFieldName: 'Free Fire UID',
    gameIdRegex: '^[0-9]{8,12}$',
    gameIgnFieldName: 'In-Game Name (IGN)',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'],
    bannerPresetUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
    financialIsolationKey: 'ledger_freefire',
  },
  {
    id: 'bgmi',
    name: 'Battlegrounds Mobile India',
    shortName: 'BGMI',
    genre: 'Battle Royale',
    status: 'coming_soon',
    publisher: 'Krafton',
    gameIdFieldName: 'BGMI Character ID',
    gameIdRegex: '^[0-9]{8,12}$',
    gameIgnFieldName: 'BGMI IGN',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Erangel', 'Miramar', 'Sanhok', 'Vikendi'],
    bannerPresetUrl: '/src/assets/images/hero_esports_arena_1795014632070.jpg',
    financialIsolationKey: 'ledger_bgmi',
  },
  {
    id: 'codm',
    name: 'Call of Duty: Mobile',
    shortName: 'CODM',
    genre: 'Tactical Shooter / Battle Royale',
    status: 'coming_soon',
    publisher: 'Activision',
    gameIdFieldName: 'CODM Player ID',
    gameIdRegex: '^[0-9A-Za-z]{6,16}$',
    gameIgnFieldName: 'CODM IGN',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Isolated', 'Blackout', 'Crash', 'Nuketown'],
    bannerPresetUrl: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg',
    financialIsolationKey: 'ledger_codm',
  },
];


const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'booyah_arena_db.json');
const TOMBSTONES_FILE = path.join(DATA_DIR, 'tombstones.json');
const EMERGENCY_SHUTDOWN_FILE = path.join(DATA_DIR, 'emergency_shutdown.json');

export function loadTombstones(): Tombstone[] {
  try {
    if (!fs.existsSync(TOMBSTONES_FILE)) return [];
    const raw = fs.readFileSync(TOMBSTONES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTombstones(tombstones: Tombstone[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${TOMBSTONES_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(tombstones, null, 2), 'utf8');
    fs.renameSync(tmp, TOMBSTONES_FILE);
  } catch (err) {
    console.error('[Tombstones] Failed to write tombstones file:', err);
  }
}

export function isTombstoned(id: string): boolean {
  if (!id) return false;
  const list = loadTombstones();
  return list.some((t) => t.id === id);
}

export function recordTombstone(id: string, type: string, deletedBy?: string): void {
  if (!id) return;
  const list = loadTombstones();
  if (!list.some((t) => t.id === id)) {
    list.push({
      id,
      type,
      deletedAt: new Date().toISOString(),
      deletedBy: deletedBy || 'admin',
    });
    saveTombstones(list);
  }
}

export function removeTombstone(id: string): void {
  if (!id) return;
  const list = loadTombstones();
  const next = list.filter((t) => t.id !== id);
  if (next.length !== list.length) {
    saveTombstones(next);
  }
}

export function loadEmergencyShutdownState(): DurableEmergencyState | null {
  try {
    if (!fs.existsSync(EMERGENCY_SHUTDOWN_FILE)) return null;
    const raw = fs.readFileSync(EMERGENCY_SHUTDOWN_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.emergencyShutdown === 'boolean') {
      return parsed as DurableEmergencyState;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveEmergencyShutdownState(state: Partial<DurableEmergencyState>): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const current = loadEmergencyShutdownState() || {
      emergencyShutdown: false,
      shutdownMessage: '',
      emergencyLockdown: false,
      lockdownReason: '',
      maintenanceMode: false,
      emergencyUpdatedBy: '',
      emergencyUpdatedAt: '',
    };
    const next: DurableEmergencyState = {
      emergencyShutdown:
        typeof state.emergencyShutdown === 'boolean'
          ? state.emergencyShutdown
          : current.emergencyShutdown,
      shutdownMessage:
        state.shutdownMessage !== undefined
          ? String(state.shutdownMessage)
          : current.shutdownMessage,
      emergencyLockdown:
        typeof state.emergencyLockdown === 'boolean'
          ? state.emergencyLockdown
          : current.emergencyLockdown,
      lockdownReason:
        state.lockdownReason !== undefined
          ? String(state.lockdownReason)
          : current.lockdownReason,
      maintenanceMode:
        typeof state.maintenanceMode === 'boolean'
          ? state.maintenanceMode
          : current.maintenanceMode,
      emergencyUpdatedBy: state.emergencyUpdatedBy || current.emergencyUpdatedBy || 'system',
      emergencyUpdatedAt: state.emergencyUpdatedAt || new Date().toISOString(),
    };
    const tmp = `${EMERGENCY_SHUTDOWN_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, EMERGENCY_SHUTDOWN_FILE);
  } catch (err) {
    console.error('[EmergencyShutdown] Failed to save state file:', err);
  }
}

export const DEFAULT_POSITION_POINTS: Record<string, number> = {
  '1': 12,
  '2': 9,
  '3': 8,
  '4': 7,
  '5': 6,
  '6': 5,
  '7': 4,
  '8': 3,
  '9': 2,
  '10': 1,
  '11': 0,
  '12': 0,
};

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function generateBooyahId(existingIds?: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const candidate = `BYH-${crypto.randomInt(100000, 999999)}`;
    if (!existingIds || !existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `BYH-${Date.now().toString().slice(-6)}`;
}

export function generateWalletId(existingIds?: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const candidate = `WAL-${crypto.randomInt(100000, 999999)}`;
    if (!existingIds || !existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `WAL-${Date.now().toString().slice(-6)}`;
}

const authLockQueues = new Map<string, Promise<unknown>>();

export async function withAuthLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = authLockQueues.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current, () => current);
  authLockQueues.set(key, chained);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (authLockQueues.get(key) === chained) {
      authLockQueues.delete(key);
    }
  }
}

export function ensurePlayerIdentityAndWallet(
  db: BooyahDatabase,
  user: User
): { identity: PlayerIdentity; wallet: WalletAccount; changed: boolean } {
  if (!Array.isArray(db.player_identities)) db.player_identities = [];
  if (!Array.isArray(db.wallets)) db.wallets = [];
  let changed = false;
  const nowIso = new Date().toISOString();

  const existingBooyahIds = new Set<string>(
    (db.users || []).filter((u) => u.id !== user.id).map((u) => u.booyahId).filter(Boolean)
  );
  if (!user.booyahId) {
    user.booyahId = generateBooyahId(existingBooyahIds);
    changed = true;
  }

  const existingWalletIds = new Set<string>(
    db.wallets.map((w) => w.walletId).filter(Boolean)
  );
  let identity = db.player_identities.find((i) => i.userId === user.id);
  let wallet = db.wallets.find((w) => w.userId === user.id);

  const chosenWalletId =
    wallet?.walletId ||
    identity?.walletId ||
    user.walletId ||
    generateWalletId(existingWalletIds);

  if (user.walletId !== chosenWalletId) {
    user.walletId = chosenWalletId;
    changed = true;
  }

  if (!identity) {
    identity = {
      userId: user.id,
      booyahId: user.booyahId,
      walletId: chosenWalletId,
      firebaseUid: user.firebaseUid ?? null,
      email: user.email,
      ign: user.ign,
      ffUid: user.ffUid,
      createdAt: user.createdAt || nowIso,
      updatedAt: nowIso,
    };
    db.player_identities.push(identity);
    changed = true;
  } else {
    if (identity.walletId !== chosenWalletId) {
      identity.walletId = chosenWalletId;
      changed = true;
    }
    if (identity.booyahId !== user.booyahId) {
      identity.booyahId = user.booyahId;
      changed = true;
    }
    if ((user.firebaseUid ?? null) !== identity.firebaseUid && user.firebaseUid) {
      identity.firebaseUid = user.firebaseUid;
      changed = true;
    }
    if (identity.email !== user.email || identity.ign !== user.ign || identity.ffUid !== user.ffUid) {
      identity.email = user.email;
      identity.ign = user.ign;
      identity.ffUid = user.ffUid;
      identity.updatedAt = nowIso;
      changed = true;
    }
  }

  const userBalance = Math.round(Number(user.walletBalance || 0) * 100) / 100;
  if (!wallet) {
    wallet = {
      walletId: chosenWalletId,
      userId: user.id,
      booyahId: user.booyahId,
      currency: 'INR',
      availableBalance: userBalance,
      reservedEntryBalance: 0,
      pendingWithdrawalBalance: 0,
      securityHoldAmount: 0,
      totalVerifiedWinning: 0,
      totalAdminFunding: userBalance > 0 ? userBalance : 0,
      adminFundingCount: 0,
      totalRefunds: 0,
      totalEntryFees: 0,
      totalCompletedWithdrawals: 0,
      openingBalance: 0,
      securityStatus: user.status === 'suspended' ? 'SUSPENDED' : 'ACTIVE',
      securityReason: null,
      securityUpdatedBy: null,
      securityUpdatedAt: null,
      createdAt: user.createdAt || nowIso,
      updatedAt: nowIso,
    };
    db.wallets.push(wallet);
    changed = true;
  } else if (Math.abs(wallet.availableBalance - userBalance) > 0.009) {
    wallet.availableBalance = userBalance;
    wallet.updatedAt = nowIso;
    changed = true;
  }

  return { identity, wallet, changed };
}

export function migrateIdentityAndWalletEcosystem(db: BooyahDatabase): boolean {
  let dirty = false;
  if (!Array.isArray(db.player_identities)) {
    db.player_identities = [];
    dirty = true;
  }
  if (!Array.isArray(db.wallets)) {
    db.wallets = [];
    dirty = true;
  }
  if (!Array.isArray(db.admin_fundings)) {
    db.admin_fundings = [];
    dirty = true;
  }
  if (!Array.isArray(db.match_winning_allocations)) {
    db.match_winning_allocations = [];
    dirty = true;
  }
  if (!Array.isArray(db.financial_disputes)) {
    db.financial_disputes = [];
    dirty = true;
  }
  if (!Array.isArray(db.wallet_fraud_alerts)) {
    db.wallet_fraud_alerts = [];
    dirty = true;
  }
  if (!Array.isArray(db.wallet_identity_history)) {
    db.wallet_identity_history = [];
    dirty = true;
  }
  if (!Array.isArray(db.wallet_transactions)) {
    db.wallet_transactions = [];
    dirty = true;
  }

  for (const user of db.users || []) {
    if (user.role !== 'player') continue;
    const { wallet, changed } = ensurePlayerIdentityAndWallet(db, user);
    if (changed) dirty = true;

    const userTxs = db.wallet_transactions.filter((tx) => tx.userId === user.id);
    if (userTxs.length === 0 && wallet.availableBalance > 0) {
      db.wallet_transactions.push({
        id: generateId('wtx'),
        userId: user.id,
        playerUid: user.booyahId,
        walletId: wallet.walletId,
        userIgn: user.ign,
        type: 'ADMIN_CREDIT',
        amount: wallet.availableBalance,
        grossAmount: wallet.availableBalance,
        currency: 'INR',
        balanceBefore: 0,
        balanceAfter: wallet.availableBalance,
        status: 'Completed',
        source: 'legacy_balance_migration',
        matchId: null,
        matchCode: null,
        tournamentId: null,
        adminId: 'system_migration',
        verificationStatus: 'Verified',
        referenceId: `MIG-${user.booyahId}`,
        referenceType: 'legacy_wallet_migration',
        auditRecordId: null,
        description: `Migrated verified legacy balance (₹${wallet.availableBalance}) into enterprise ledger`,
        actor: 'system_migration',
        createdAt: user.createdAt || new Date().toISOString(),
      });
      dirty = true;
    } else {
      for (const tx of userTxs) {
        if (!tx.playerUid) {
          tx.playerUid = user.booyahId;
          dirty = true;
        }
        if (!tx.walletId) {
          tx.walletId = wallet.walletId;
          dirty = true;
        }
        if (!tx.currency) {
          tx.currency = 'INR';
          dirty = true;
        }
      }
    }
  }

  // Assign deterministic permanent MATCH-000001.. codes to matches missing matchCode
  const usedMatchNumbers = new Set<number>();
  for (const m of db.tournament_matches || []) {
    if (m.matchCode && /^MATCH-(\d+)$/.test(m.matchCode)) {
      usedMatchNumbers.add(Number(m.matchCode.replace('MATCH-', '')));
    }
  }
  let seq = 1;
  for (const m of db.tournament_matches || []) {
    if (!m.matchCode) {
      while (usedMatchNumbers.has(seq)) seq++;
      m.matchCode = `MATCH-${String(seq).padStart(6, '0')}`;
      usedMatchNumbers.add(seq);
      seq++;
      dirty = true;
    }
  }

  return dirty;
}

export function calculateRankLevel(totalPoints: number): string {
  if (totalPoints >= 600) return 'Grandmaster';
  if (totalPoints >= 400) return 'Heroic';
  if (totalPoints >= 250) return 'Diamond';
  if (totalPoints >= 140) return 'Platinum';
  if (totalPoints >= 60) return 'Gold';
  if (totalPoints >= 20) return 'Silver';
  return 'Bronze';
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function buildSeedDatabase(): BooyahDatabase {
  const playerHash = hashPassword('Player@123');

  const users: User[] = [
    {
      id: 'usr_p2',
      booyahId: 'BYH-219044',
      email: 'raizer@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'RAIZER_X9',
      ffUid: '3918274610',
      avatarUrl: '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
      rankLevel: 'Grandmaster',
      pointsBalance: 820,
      walletBalance: 4800,
      referralCode: 'RAIZER99',
      referredBy: null,
      badges: ['Season 3 Champion', 'Headshot Specialist', 'Tournament MVP'],
      stats: { matchesPlayed: 26, wins: 9, kills: 112, totalPoints: 684, mvpCount: 5 },
      lastDailyClaimAt: daysAgo(1),
      createdAt: daysAgo(52),
    },
    {
      id: 'usr_p3',
      booyahId: 'BYH-334918',
      email: 'kaizen@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'KAIZEN_IGL',
      ffUid: '4829103847',
      avatarUrl: '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
      rankLevel: 'Grandmaster',
      pointsBalance: 690,
      walletBalance: 3100,
      referralCode: 'KAIZEN11',
      referredBy: null,
      badges: ['Tactical IGL', 'Top Fragger'],
      stats: { matchesPlayed: 24, wins: 7, kills: 94, totalPoints: 618, mvpCount: 2 },
      lastDailyClaimAt: daysAgo(1),
      createdAt: daysAgo(48),
    },
    {
      id: 'usr_p4',
      booyahId: 'BYH-448210',
      email: 'zenith@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'ZENITH_AWM',
      ffUid: '5192038475',
      avatarUrl: '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
      rankLevel: 'Heroic',
      pointsBalance: 540,
      walletBalance: 1950,
      referralCode: 'ZENITH77',
      referredBy: null,
      badges: ['Sniper Elite', 'Verified UID'],
      stats: { matchesPlayed: 21, wins: 6, kills: 86, totalPoints: 530, mvpCount: 2 },
      lastDailyClaimAt: daysAgo(3),
      createdAt: daysAgo(41),
    },
    {
      id: 'usr_p5',
      booyahId: 'BYH-552901',
      email: 'phantom@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'PHANTOM_RU',
      ffUid: '6729104822',
      avatarUrl: '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
      rankLevel: 'Heroic',
      pointsBalance: 410,
      walletBalance: 900,
      referralCode: 'PHANTOM4',
      referredBy: null,
      badges: ['Rusher Tier-1'],
      stats: { matchesPlayed: 19, wins: 4, kills: 78, totalPoints: 446, mvpCount: 1 },
      lastDailyClaimAt: daysAgo(2),
      createdAt: daysAgo(36),
    },
    {
      id: 'usr_p6',
      booyahId: 'BYH-663412',
      email: 'nova@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'NOVA_GLOO',
      ffUid: '7382910455',
      avatarUrl: '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
      rankLevel: 'Diamond',
      pointsBalance: 320,
      walletBalance: 650,
      referralCode: 'NOVAGLOO',
      referredBy: null,
      badges: ['Clutch Finisher'],
      stats: { matchesPlayed: 15, wins: 3, kills: 55, totalPoints: 342, mvpCount: 1 },
      lastDailyClaimAt: daysAgo(2),
      createdAt: daysAgo(30),
    },
    {
      id: 'usr_p7',
      booyahId: 'BYH-778921',
      email: 'blaze@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'BLAZE_MP40',
      ffUid: '8291048271',
      avatarUrl: '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
      rankLevel: 'Diamond',
      pointsBalance: 290,
      walletBalance: 400,
      referralCode: 'BLAZEMP4',
      referredBy: null,
      badges: ['Verified UID'],
      stats: { matchesPlayed: 14, wins: 2, kills: 51, totalPoints: 298, mvpCount: 0 },
      lastDailyClaimAt: daysAgo(4),
      createdAt: daysAgo(27),
    },
    {
      id: 'usr_p8',
      booyahId: 'BYH-881203',
      email: 'spectra@booyaharena.gg',
      passwordHash: playerHash,
      role: 'player',
      status: 'active',
      ign: 'SPECTRA_OP',
      ffUid: '9102938471',
      avatarUrl: '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
      rankLevel: 'Platinum',
      pointsBalance: 210,
      walletBalance: 300,
      referralCode: 'SPECTRA1',
      referredBy: null,
      badges: ['Early Adopter'],
      stats: { matchesPlayed: 11, wins: 2, kills: 36, totalPoints: 224, mvpCount: 0 },
      lastDailyClaimAt: daysAgo(5),
      createdAt: daysAgo(20),
    },
  ];

  const teams = [
    {
      id: 'team_1',
      name: 'APEX VANGUARD',
      tag: 'APX',
      captainId: 'usr_p5',
      mode: 'Squad' as const,
      members: [
        { userId: 'usr_p5', booyahId: 'BYH-552901', ign: 'PHANTOM_RU', ffUid: '6729104822', role: 'Captain' as const },
        { userId: 'usr_p7', booyahId: 'BYH-778921', ign: 'BLAZE_MP40', ffUid: '8291048271', role: 'Player' as const },
        { userId: 'usr_p8', booyahId: 'BYH-881203', ign: 'SPECTRA_OP', ffUid: '9102938471', role: 'Player' as const },
      ],
      createdAt: daysAgo(30),
    },
    {
      id: 'team_2',
      name: 'OBSIDIAN REAPERS',
      tag: 'OBR',
      captainId: 'usr_p2',
      mode: 'Squad' as const,
      members: [
        { userId: 'usr_p2', booyahId: 'BYH-219044', ign: 'RAIZER_X9', ffUid: '3918274610', role: 'Captain' as const },
        { userId: 'usr_p3', booyahId: 'BYH-334918', ign: 'KAIZEN_IGL', ffUid: '4829103847', role: 'Player' as const },
        { userId: 'usr_p4', booyahId: 'BYH-448210', ign: 'ZENITH_AWM', ffUid: '5192038475', role: 'Player' as const },
        { userId: 'usr_p6', booyahId: 'BYH-663412', ign: 'NOVA_GLOO', ffUid: '7382910455', role: 'Player' as const },
      ],
      createdAt: daysAgo(40),
    },
  ];

  const tournaments: Tournament[] = [
    {
      id: 'trn_live_apex',
      title: 'BOOYAH APEX SERIES S4',
      mode: 'Squad',
      entryType: 'Paid',
      entryFee: 150,
      prizePool: 25000,
      prizeDistribution: { first: 14000, second: 6500, third: 3000, mvp: 1500 },
      maxSlots: 12,
      map: 'Bermuda',
      status: 'Live',
      startTime: hoursFromNow(-0.5),
      registrationDeadline: hoursFromNow(-1),
      roomRevealMinutesBefore: 15,
      killPointValue: 1,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: [
        'Mobile devices only. Emulators and third-party triggers are strictly prohibited.',
        'All 4 squad members must match their registered Free Fire UIDs in the lobby.',
        'Teaming with rival squads results in instant disqualification and account suspension.',
        'Submit end-of-match scoreboard screenshot within 15 minutes of match completion.',
      ],
      featured: true,
      bannerUrl: '/src/assets/images/hero_esports_arena_1795014632070.jpg',
      createdBy: 'usr_admin_1',
      createdAt: daysAgo(7),
      updatedAt: hoursFromNow(-0.5),
    },
    {
      id: 'trn_up_bermuda',
      title: 'BERMUDA NIGHTFALL DUO',
      mode: 'Duo',
      entryType: 'Free',
      entryFee: 0,
      prizePool: 5000,
      prizeDistribution: { first: 2800, second: 1300, third: 600, mvp: 300 },
      maxSlots: 24,
      map: 'Purgatory',
      status: 'Upcoming',
      startTime: hoursFromNow(48),
      registrationDeadline: hoursFromNow(46),
      roomRevealMinutesBefore: 15,
      killPointValue: 2,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: [
        'Duo format — minimum Level 40 Free Fire account required.',
        'Room ID and password reveal automatically 15 minutes before Match 1.',
        '2 points per verified elimination; standard 12-pt Booyah placement table.',
      ],
      featured: true,
      bannerUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: 'usr_admin_1',
      createdAt: daysAgo(4),
      updatedAt: daysAgo(1),
    },
    {
      id: 'trn_up_solo',
      title: 'SOLO CLUTCH SHOWDOWN',
      mode: 'Solo',
      entryType: 'Paid',
      entryFee: 50,
      prizePool: 6000,
      prizeDistribution: { first: 3200, second: 1600, third: 800, mvp: 400 },
      maxSlots: 4,
      map: 'Kalahari',
      status: 'Upcoming',
      startTime: hoursFromNow(60),
      registrationDeadline: hoursFromNow(58),
      roomRevealMinutesBefore: 15,
      killPointValue: 2,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['kills', 'wins', 'bestPlacement', 'earliestReg'],
      rules: [
        'Fast-paced 4-slot showcase lobby (Waitlist enabled once full).',
        'No character skill restrictions; grenades & gloo walls enabled.',
        'Tie-breaker prioritizes highest elimination count first.',
      ],
      featured: false,
      bannerUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: 'usr_admin_1',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(1),
    },
    {
      id: 'trn_comp_neon',
      title: 'NEON PROTOCOL INVITATIONAL',
      mode: 'Squad',
      entryType: 'Free',
      entryFee: 0,
      prizePool: 15000,
      prizeDistribution: { first: 8500, second: 4000, third: 1800, mvp: 700 },
      maxSlots: 12,
      map: 'Alpine',
      status: 'Completed',
      startTime: daysAgo(3),
      registrationDeadline: daysAgo(3),
      roomRevealMinutesBefore: 15,
      killPointValue: 1,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: [
        '3-match championship series across Alpine & Bermuda.',
        'Official verified standings locked for Hall of Fame archive.',
      ],
      featured: true,
      bannerUrl: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg',
      createdBy: 'usr_admin_1',
      createdAt: daysAgo(12),
      updatedAt: daysAgo(2),
    },
    {
      id: 'trn_up_squad_pro',
      title: 'BOOYAH GRANDMASTER SQUAD CUP',
      mode: 'Squad',
      entryType: 'Paid',
      entryFee: 200,
      prizePool: 50000,
      prizeDistribution: { first: 27500, second: 12500, third: 6500, mvp: 3500 },
      maxSlots: 12,
      map: 'Bermuda',
      status: 'Upcoming',
      startTime: hoursFromNow(72),
      registrationDeadline: hoursFromNow(70),
      roomRevealMinutesBefore: 15,
      killPointValue: 1,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: [
        'Official 4-player Squad tournament — all 4 player IGNs & Free Fire UIDs are compulsory.',
        'Entry fee payment verification is mandatory before slot lock.',
        'Mobile devices only; emulators and third-party scripts result in permanent ban.',
        'Submit end-of-match scoreboard screenshot for verification.',
      ],
      featured: true,
      bannerUrl: '/src/assets/images/hero_esports_arena_1795014632070.jpg',
      createdBy: 'system',
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
    },
    {
      id: 'trn_up_squad_free',
      title: 'BERMUDA SQUAD SCRIM CUP',
      mode: 'Squad',
      entryType: 'Free',
      entryFee: 0,
      prizePool: 8000,
      prizeDistribution: { first: 4500, second: 2000, third: 1000, mvp: 500 },
      maxSlots: 16,
      map: 'Purgatory',
      status: 'Upcoming',
      startTime: hoursFromNow(96),
      registrationDeadline: hoursFromNow(94),
      roomRevealMinutesBefore: 15,
      killPointValue: 2,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: [
        'Free entry 4-player Squad scrimmage with verified prize pool.',
        'All 4 roster UIDs must be unique and verified prior to lobby start.',
      ],
      featured: true,
      bannerUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: 'system',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 'trn_canc_winter',
      title: 'KALAHARI WINTER SCRIM',
      mode: 'Duo',
      entryType: 'Free',
      entryFee: 0,
      prizePool: 2000,
      prizeDistribution: { first: 1200, second: 500, third: 300, mvp: 0 },
      maxSlots: 24,
      map: 'Kalahari',
      status: 'Cancelled',
      startTime: daysAgo(5),
      registrationDeadline: daysAgo(5),
      roomRevealMinutesBefore: 15,
      killPointValue: 1,
      positionPoints: { ...DEFAULT_POSITION_POINTS },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: ['Cancelled due to regional server maintenance window.'],
      featured: false,
      bannerUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: 'system',
      createdAt: daysAgo(10),
      updatedAt: daysAgo(5),
    },
  ];

  const tournament_matches = [
    {
      id: 'm_live_1',
      tournamentId: 'trn_live_apex',
      matchNumber: 1,
      title: 'Game 1 — Bermuda Drop',
      map: 'Bermuda',
      scheduledAt: hoursFromNow(-0.5),
      status: 'Completed' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Match 1 completed. Results verified on the live leaderboard.',
      updatedAt: hoursFromNow(-0.1),
    },
    {
      id: 'm_live_2',
      tournamentId: 'trn_live_apex',
      matchNumber: 2,
      title: 'Game 2 — Purgatory Decider',
      map: 'Purgatory',
      scheduledAt: hoursFromNow(0.15),
      status: 'Upcoming' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Lobby opens soon. Admin will release Room ID & Password exclusively to confirmed & verified slot holders.',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'm_up_1',
      tournamentId: 'trn_up_bermuda',
      matchNumber: 1,
      title: 'Game 1 — Purgatory Qualifier',
      map: 'Purgatory',
      scheduledAt: hoursFromNow(3.5),
      status: 'Scheduled' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Room ID & Password will be published by Admin exclusively for confirmed slot holders.',
      updatedAt: daysAgo(1),
    },
    {
      id: 'm_comp_1',
      tournamentId: 'trn_comp_neon',
      matchNumber: 1,
      title: 'Game 1 — Alpine Opener',
      map: 'Alpine',
      scheduledAt: daysAgo(3),
      status: 'Completed' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Match 1 verified.',
      updatedAt: daysAgo(3),
    },
    {
      id: 'm_comp_2',
      tournamentId: 'trn_comp_neon',
      matchNumber: 2,
      title: 'Game 2 — Bermuda Finale',
      map: 'Bermuda',
      scheduledAt: daysAgo(3),
      status: 'Completed' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Match 2 verified. Final podium locked.',
      updatedAt: daysAgo(2),
    },
    {
      id: 'm_up_squad_pro_1',
      tournamentId: 'trn_up_squad_pro',
      matchNumber: 1,
      title: 'Game 1 — Bermuda Squad Opener',
      map: 'Bermuda',
      scheduledAt: hoursFromNow(8),
      status: 'Scheduled' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Confirmed and verified 4-player squads receive Room ID & Password once released by Admin.',
      updatedAt: daysAgo(1),
    },
    {
      id: 'm_up_squad_free_1',
      tournamentId: 'trn_up_squad_free',
      matchNumber: 1,
      title: 'Game 1 — Purgatory Squad Drop',
      map: 'Purgatory',
      scheduledAt: hoursFromNow(14),
      status: 'Scheduled' as const,
      roomId: '',
      roomPassword: '',
      announcement: 'Free Squad Scrim — confirmed 4-player squads receive Room Details when Admin publishes.',
      updatedAt: daysAgo(1),
    },
  ];

  const registrations: Registration[] = [
    // Live tournament confirmed slots
    {
      id: 'reg_live_1',
      tournamentId: 'trn_live_apex',
      userId: 'usr_p5',
      teamId: 'team_1',
      teamName: 'APEX VANGUARD',
      roster: teams[0].members.map((m) => ({ userId: m.userId, ign: m.ign, ffUid: m.ffUid })),
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: 'pay_seed_1',
      createdAt: daysAgo(3),
    },
    {
      id: 'reg_live_2',
      tournamentId: 'trn_live_apex',
      userId: 'usr_p2',
      teamId: 'team_2',
      teamName: 'OBSIDIAN REAPERS',
      roster: teams[1].members.map((m) => ({ userId: m.userId, ign: m.ign, ffUid: m.ffUid })),
      slotNumber: 2,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: 'pay_seed_2',
      createdAt: daysAgo(3),
    },
    {
      id: 'reg_live_3',
      tournamentId: 'trn_live_apex',
      userId: 'usr_p3',
      teamId: null,
      teamName: 'CRIMSON PROTOCOL',
      roster: [{ userId: 'usr_p3', ign: 'KAIZEN_IGL', ffUid: '4829103847' }],
      slotNumber: 3,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(2),
    },
    {
      id: 'reg_live_4',
      tournamentId: 'trn_live_apex',
      userId: 'usr_p4',
      teamId: null,
      teamName: 'VALKYRIE SQUAD',
      roster: [{ userId: 'usr_p4', ign: 'ZENITH_AWM', ffUid: '5192038475' }],
      slotNumber: 4,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(2),
    },
    // Solo Showdown full 4 slots to demonstrate Waitlist!
    {
      id: 'reg_solo_1',
      tournamentId: 'trn_up_solo',
      userId: 'usr_p2',
      teamId: null,
      teamName: 'RAIZER_X9',
      roster: [{ userId: 'usr_p2', ign: 'RAIZER_X9', ffUid: '3918274610' }],
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(2),
    },
    {
      id: 'reg_solo_2',
      tournamentId: 'trn_up_solo',
      userId: 'usr_p3',
      teamId: null,
      teamName: 'KAIZEN_IGL',
      roster: [{ userId: 'usr_p3', ign: 'KAIZEN_IGL', ffUid: '4829103847' }],
      slotNumber: 2,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(2),
    },
    {
      id: 'reg_solo_3',
      tournamentId: 'trn_up_solo',
      userId: 'usr_p4',
      teamId: null,
      teamName: 'ZENITH_AWM',
      roster: [{ userId: 'usr_p4', ign: 'ZENITH_AWM', ffUid: '5192038475' }],
      slotNumber: 3,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(1),
    },
    {
      id: 'reg_solo_4',
      tournamentId: 'trn_up_solo',
      userId: 'usr_p5',
      teamId: null,
      teamName: 'PHANTOM_RU',
      roster: [{ userId: 'usr_p5', ign: 'PHANTOM_RU', ffUid: '6729104822' }],
      slotNumber: 4,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      paymentId: null,
      createdAt: daysAgo(1),
    },
    // Completed tournament registrations
    {
      id: 'reg_comp_1',
      tournamentId: 'trn_comp_neon',
      userId: 'usr_p2',
      teamId: 'team_2',
      teamName: 'OBSIDIAN REAPERS',
      roster: [{ userId: 'usr_p2', ign: 'RAIZER_X9', ffUid: '3918274610' }],
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Free',
      paymentId: null,
      createdAt: daysAgo(8),
    },
    {
      id: 'reg_comp_2',
      tournamentId: 'trn_comp_neon',
      userId: 'usr_p5',
      teamId: 'team_1',
      teamName: 'APEX VANGUARD',
      roster: [{ userId: 'usr_p5', ign: 'PHANTOM_RU', ffUid: '6729104822' }],
      slotNumber: 2,
      status: 'Confirmed',
      paymentStatus: 'Free',
      paymentId: null,
      createdAt: daysAgo(8),
    },
    {
      id: 'reg_comp_3',
      tournamentId: 'trn_comp_neon',
      userId: 'usr_p3',
      teamId: null,
      teamName: 'CRIMSON PROTOCOL',
      roster: [{ userId: 'usr_p3', ign: 'KAIZEN_IGL', ffUid: '4829103847' }],
      slotNumber: 3,
      status: 'Confirmed',
      paymentStatus: 'Free',
      paymentId: null,
      createdAt: daysAgo(7),
    },
    {
      id: 'reg_comp_4',
      tournamentId: 'trn_comp_neon',
      userId: 'usr_p4',
      teamId: null,
      teamName: 'VALKYRIE SQUAD',
      roster: [{ userId: 'usr_p4', ign: 'ZENITH_AWM', ffUid: '5192038475' }],
      slotNumber: 4,
      status: 'Confirmed',
      paymentStatus: 'Free',
      paymentId: null,
      createdAt: daysAgo(7),
    },
  ];

  const results = [
    // Live tournament Match 1 verified results
    {
      id: 'res_live_1',
      tournamentId: 'trn_live_apex',
      matchId: 'm_live_1',
      registrationId: 'reg_live_1',
      userId: 'usr_p5',
      teamName: 'APEX VANGUARD',
      ign: 'PHANTOM_RU',
      slotNumber: 1,
      placement: 1,
      kills: 9,
      killPoints: 9,
      positionPoints: 12,
      totalPoints: 21,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: hoursFromNow(-0.2),
      verifiedAt: hoursFromNow(-0.1),
    },
    {
      id: 'res_live_2',
      tournamentId: 'trn_live_apex',
      matchId: 'm_live_1',
      registrationId: 'reg_live_2',
      userId: 'usr_p2',
      teamName: 'OBSIDIAN REAPERS',
      ign: 'RAIZER_X9',
      slotNumber: 2,
      placement: 2,
      kills: 11,
      killPoints: 11,
      positionPoints: 9,
      totalPoints: 20,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: hoursFromNow(-0.2),
      verifiedAt: hoursFromNow(-0.1),
    },
    {
      id: 'res_live_3',
      tournamentId: 'trn_live_apex',
      matchId: 'm_live_1',
      registrationId: 'reg_live_3',
      userId: 'usr_p3',
      teamName: 'CRIMSON PROTOCOL',
      ign: 'KAIZEN_IGL',
      slotNumber: 3,
      placement: 3,
      kills: 6,
      killPoints: 6,
      positionPoints: 8,
      totalPoints: 14,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: hoursFromNow(-0.2),
      verifiedAt: hoursFromNow(-0.1),
    },
    {
      id: 'res_live_4',
      tournamentId: 'trn_live_apex',
      matchId: 'm_live_1',
      registrationId: 'reg_live_4',
      userId: 'usr_p4',
      teamName: 'VALKYRIE SQUAD',
      ign: 'ZENITH_AWM',
      slotNumber: 4,
      placement: 4,
      kills: 4,
      killPoints: 4,
      positionPoints: 7,
      totalPoints: 11,
      screenshotData: null,
      status: 'Pending' as const,
      verifiedBy: null,
      rejectionReason: null,
      submittedAt: hoursFromNow(-0.08),
      verifiedAt: null,
    },
    // Completed tournament verified results (2 matches)
    {
      id: 'res_comp_1',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_1',
      registrationId: 'reg_comp_1',
      userId: 'usr_p2',
      teamName: 'OBSIDIAN REAPERS',
      ign: 'RAIZER_X9',
      slotNumber: 1,
      placement: 1,
      kills: 12,
      killPoints: 12,
      positionPoints: 12,
      totalPoints: 24,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_2',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_1',
      registrationId: 'reg_comp_2',
      userId: 'usr_p5',
      teamName: 'APEX VANGUARD',
      ign: 'PHANTOM_RU',
      slotNumber: 2,
      placement: 2,
      kills: 8,
      killPoints: 8,
      positionPoints: 9,
      totalPoints: 17,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_3',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_1',
      registrationId: 'reg_comp_3',
      userId: 'usr_p3',
      teamName: 'CRIMSON PROTOCOL',
      ign: 'KAIZEN_IGL',
      slotNumber: 3,
      placement: 3,
      kills: 7,
      killPoints: 7,
      positionPoints: 8,
      totalPoints: 15,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_4',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_1',
      registrationId: 'reg_comp_4',
      userId: 'usr_p4',
      teamName: 'VALKYRIE SQUAD',
      ign: 'ZENITH_AWM',
      slotNumber: 4,
      placement: 4,
      kills: 5,
      killPoints: 5,
      positionPoints: 7,
      totalPoints: 12,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_5',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_2',
      registrationId: 'reg_comp_1',
      userId: 'usr_p2',
      teamName: 'OBSIDIAN REAPERS',
      ign: 'RAIZER_X9',
      slotNumber: 1,
      placement: 2,
      kills: 10,
      killPoints: 10,
      positionPoints: 9,
      totalPoints: 19,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_6',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_2',
      registrationId: 'reg_comp_2',
      userId: 'usr_p5',
      teamName: 'APEX VANGUARD',
      ign: 'PHANTOM_RU',
      slotNumber: 2,
      placement: 1,
      kills: 9,
      killPoints: 9,
      positionPoints: 12,
      totalPoints: 21,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
    {
      id: 'res_comp_7',
      tournamentId: 'trn_comp_neon',
      matchId: 'm_comp_2',
      registrationId: 'reg_comp_3',
      userId: 'usr_p3',
      teamName: 'CRIMSON PROTOCOL',
      ign: 'KAIZEN_IGL',
      slotNumber: 3,
      placement: 3,
      kills: 6,
      killPoints: 6,
      positionPoints: 8,
      totalPoints: 14,
      screenshotData: null,
      status: 'Verified' as const,
      verifiedBy: 'usr_admin_1',
      rejectionReason: null,
      submittedAt: daysAgo(3),
      verifiedAt: daysAgo(2),
    },
  ];

  const payments = [
    {
      id: 'pay_seed_1',
      userId: 'usr_p5',
      userIgn: 'PHANTOM_RU',
      type: 'Entry Fee' as const,
      amount: 150,
      tournamentId: 'trn_live_apex',
      tournamentTitle: 'BOOYAH APEX SERIES S4',
      transactionRef: 'WALLET-892014',
      gatewayMethod: 'Wallet' as const,
      status: 'Verified' as const,
      adminNote: 'Auto-debited from verified wallet balance',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: 'pay_seed_2',
      userId: 'usr_p2',
      userIgn: 'RAIZER_X9',
      type: 'Entry Fee' as const,
      amount: 150,
      tournamentId: 'trn_live_apex',
      tournamentTitle: 'BOOYAH APEX SERIES S4',
      transactionRef: 'UTR429019283741',
      gatewayMethod: 'UPI' as const,
      status: 'Verified' as const,
      adminNote: 'Verified UTR match',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: 'pay_seed_pending',
      userId: 'usr_p6',
      userIgn: 'NOVA_GLOO',
      type: 'Wallet Top-up' as const,
      amount: 500,
      tournamentId: null,
      tournamentTitle: null,
      transactionRef: 'UTR609182745110',
      gatewayMethod: 'UPI' as const,
      status: 'Pending' as const,
      adminNote: null,
      createdAt: hoursFromNow(-2),
      updatedAt: hoursFromNow(-2),
    },
  ];

  const disputes = [
    {
      id: 'dsp_1',
      tournamentId: 'trn_live_apex',
      matchId: 'm_live_1',
      resultId: 'res_live_3',
      reportedByUserId: 'usr_p3',
      reportedByIgn: 'KAIZEN_IGL',
      reportedPlayerIgn: null,
      type: 'Score Dispute' as const,
      reason: 'Final circle kill credit for 7th elimination appears missing on lobby summary.',
      evidenceData: null,
      status: 'Open' as const,
      resolutionNote: null,
      createdAt: hoursFromNow(-0.15),
      updatedAt: hoursFromNow(-0.15),
    },
  ];

  const announcements = [
    {
      id: 'ann_1',
      title: 'BOOYAH APEX SERIES S4 — Game 2 Room Live',
      message: 'Confirmed squads in Slot 1–12 can now view Game 2 Room ID & Password inside the Live Match Console. Lobby starts sharp at T-0.',
      category: 'Tournament' as const,
      pinned: true,
      createdBy: 'ARENA_COMMANDER',
      createdAt: hoursFromNow(-0.2),
    },
    {
      id: 'ann_2',
      title: 'NEON PROTOCOL INVITATIONAL Champions Crowned',
      message: 'OBSIDIAN REAPERS secured 1st place (43 pts) with RAIZER_X9 earning Tournament MVP (22 kills). Winner certificates are live.',
      category: 'Winners' as const,
      pinned: false,
      createdBy: 'ARENA_COMMANDER',
      createdAt: daysAgo(2),
    },
    {
      id: 'ann_3',
      title: 'Fair-Play & Anti-Emulator Verification Policy',
      message: 'All paid tournaments enforce UID cross-verification before prize payouts. Accounts using macro triggers face permanent suspension.',
      category: 'Rule Update' as const,
      pinned: false,
      createdBy: 'ARENA_COMMANDER',
      createdAt: daysAgo(4),
    },
  ];

  const notifications = [
    {
      id: 'not_1',
      userId: 'usr_p2',
      title: 'Slot Confirmed — BOOYAH APEX SERIES S4',
      message: 'Your confirmed slot for Game 2 (Purgatory) is active. Room ID & Password will unlock in your dashboard once published by Admin.',
      type: 'room' as const,
      readBy: [],
      createdAt: hoursFromNow(-0.1),
    },
    {
      id: 'not_2',
      userId: 'ALL',
      title: 'Daily Check-In Bonus Ready',
      message: 'Claim +50 Arena Points in your Player Dashboard to climb rank tiers.',
      type: 'info' as const,
      readBy: [],
      createdAt: hoursFromNow(-4),
    },
  ];

  const support_tickets = [
    {
      id: 'tkt_1',
      userId: 'usr_p5',
      userIgn: 'PHANTOM_RU',
      subject: 'Squad roster swap approval',
      category: 'Tournament' as const,
      message: 'Can we substitute our 4th player before Game 2 starts if their UID is already verified?',
      status: 'Resolved' as const,
      adminReply: 'Approved. As long as the substitute UID is listed on your APEX VANGUARD team roster.',
      createdAt: daysAgo(1),
      updatedAt: hoursFromNow(-6),
    },
  ];

  const audit_logs = [
    {
      id: 'aud_1',
      adminId: 'usr_admin_1',
      adminIgn: 'ARENA_COMMANDER',
      action: 'SCHEDULE_MATCH_LOBBY',
      targetType: 'tournament_match',
      targetId: 'm_live_2',
      details: 'Scheduled BOOYAH APEX SERIES S4 Game 2 lobby (awaiting Admin room credential release)',
      createdAt: hoursFromNow(-0.1),
    },
    {
      id: 'aud_2',
      adminId: 'usr_admin_1',
      adminIgn: 'ARENA_COMMANDER',
      action: 'VERIFY_MATCH_RESULT',
      targetType: 'result',
      targetId: 'res_live_1',
      details: 'Verified APEX VANGUARD (#1, 9 kills = 21 pts)',
      createdAt: hoursFromNow(-0.1),
    },
  ];

  const match_pairings: MatchPairing[] = [
    {
      id: 'pair_seed_1',
      tournamentId: 'trn_live_apex',
      roundName: 'Semi Finals',
      matchNumber: 1,
      teamARegId: 'reg_live_1',
      teamAName: 'APEX VANGUARD',
      teamASlot: 1,
      teamBRegId: 'reg_live_4',
      teamBName: 'VALKYRIE SQUAD',
      teamBSlot: 4,
      scheduledTime: hoursFromNow(0.25),
      status: 'Scheduled',
      winnerTeamName: null,
      shuffleDigest: 'auto-rng-9f41c8a2',
      generatedAt: hoursFromNow(-0.5),
    },
    {
      id: 'pair_seed_2',
      tournamentId: 'trn_live_apex',
      roundName: 'Semi Finals',
      matchNumber: 2,
      teamARegId: 'reg_live_2',
      teamAName: 'OBSIDIAN REAPERS',
      teamASlot: 2,
      teamBRegId: 'reg_live_3',
      teamBName: 'CRIMSON PROTOCOL',
      teamBSlot: 3,
      scheduledTime: hoursFromNow(0.75),
      status: 'Scheduled',
      winnerTeamName: null,
      shuffleDigest: 'auto-rng-9f41c8a2',
      generatedAt: hoursFromNow(-0.5),
    },
    {
      id: 'pair_seed_3',
      tournamentId: 'trn_comp_neon',
      roundName: 'Grand Finals',
      matchNumber: 1,
      teamARegId: 'reg_comp_1',
      teamAName: 'OBSIDIAN REAPERS',
      teamASlot: 1,
      teamBRegId: 'reg_comp_2',
      teamBName: 'APEX VANGUARD',
      teamBSlot: 2,
      scheduledTime: daysAgo(3),
      status: 'Completed',
      winnerTeamName: 'OBSIDIAN REAPERS',
      shuffleDigest: 'auto-rng-7c18e2b0',
      generatedAt: daysAgo(3),
    },
  ];

  const bracket_matches: BracketMatch[] = [
    {
      id: 'brk_seed_sf1',
      tournamentId: 'trn_comp_neon',
      round: 'Semifinals',
      roundOrder: 1,
      matchNumber: 1,
      label: 'SF #1',
      nextMatchId: 'brk_seed_fin',
      nextSlot: 'A',
      teamARegId: 'reg_comp_1',
      teamAName: 'OBSIDIAN REAPERS',
      teamASeed: 1,
      teamBRegId: 'reg_comp_4',
      teamBName: 'VALKYRIE SQUAD',
      teamBSeed: 4,
      scoreA: 24,
      scoreB: 12,
      winnerRegId: 'reg_comp_1',
      winnerName: 'OBSIDIAN REAPERS',
      status: 'Completed',
      scheduledAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
    {
      id: 'brk_seed_sf2',
      tournamentId: 'trn_comp_neon',
      round: 'Semifinals',
      roundOrder: 1,
      matchNumber: 2,
      label: 'SF #2',
      nextMatchId: 'brk_seed_fin',
      nextSlot: 'B',
      teamARegId: 'reg_comp_2',
      teamAName: 'APEX VANGUARD',
      teamASeed: 2,
      teamBRegId: 'reg_comp_3',
      teamBName: 'CRIMSON PROTOCOL',
      teamBSeed: 3,
      scoreA: 21,
      scoreB: 14,
      winnerRegId: 'reg_comp_2',
      winnerName: 'APEX VANGUARD',
      status: 'Completed',
      scheduledAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
    {
      id: 'brk_seed_fin',
      tournamentId: 'trn_comp_neon',
      round: 'Final',
      roundOrder: 2,
      matchNumber: 3,
      label: 'Grand Final',
      nextMatchId: null,
      nextSlot: null,
      teamARegId: 'reg_comp_1',
      teamAName: 'OBSIDIAN REAPERS',
      teamASeed: 1,
      teamBRegId: 'reg_comp_2',
      teamBName: 'APEX VANGUARD',
      teamBSeed: 2,
      scoreA: 43,
      scoreB: 38,
      winnerRegId: 'reg_comp_1',
      winnerName: 'OBSIDIAN REAPERS',
      status: 'Completed',
      scheduledAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
  ];

  const sponsor_matches: SponsorMatch[] = [
    {
      id: 'spm_seed_1',
      title: 'Creators Guild Clash — Invitational Showdown',
      sponsorName: 'Booyah Creators Guild',
      sponsorType: 'Guild',
      sponsorHandle: '@booyahcreators',
      sponsorDescription:
        'Community-sponsored 4v4 Clash Squad invitational showcasing top guild captains and verified streamers.',
      sponsorLogoUrl: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg',
      bannerLabel: 'Sponsored by Booyah Creators Guild',
      instagramUrl: 'https://instagram.com/',
      youtubeUrl: 'https://youtube.com/',
      youtubeLiveUrl: 'https://youtube.com/',
      isLive: false,
      attachedTournamentId: 'trn_live_apex',
      attachedTournamentTitle: 'BOOYAH APEX SERIES S4',
      scheduledAt: hoursFromNow(18),
      prizeInfo: '₹2,500 Creator Showcase Bonus',
      published: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
  ];

  return {
    users,
    admin_accounts: [],
    admin_settings: {
      sessionTimeoutMinutes: 30,
      reauthWindowMinutes: 10,
      requireVerifiedEmail: true,
      maintenanceMode: false,
      autoCloseFullTournaments: true,
      emergencyLockdown: false,
      emergencyShutdown: false,
      shutdownMessage: '',
      lockdownReason: '',
      updatedBy: 'system',
      updatedAt: new Date().toISOString(),
    },
    support_settings: buildDefaultSupportSettings(),
    payment_settings: buildDefaultPaymentSettings(),
    admin_sessions: [],
    teams,
    tournaments,
    tournament_matches,
    registrations,
    results,
    match_history: [],
    admin_trash: [],
    payments,
    payment_intents: [],
    disputes,
    announcements,
    notifications,
    support_tickets,
    audit_logs,
    match_pairings,
    bracket_matches,
    sponsor_matches,
    rule_acknowledgements: [],
    ai_system_logs: [],
    ai_error_events: [],
    ai_repair_proposals: [],
    ai_alerts: [],
    replacement_requests: [],
    pairing_change_approvals: [],
    prize_distributions: [],
    security_incidents: [],
    security_blocks: [],
    wallet_transactions: [],
    wallet_identity_history: [],
    wallet_identity_history_cleared_before: null,
    wallet_identity_player_cleared_before: {},
    refund_requests: [],
    withdrawal_requests: [],
    idempotency_records: [],
    backup_schedule: {
      enabled: true,
      intervalHours: 6,
      retentionDays: 30,
      maxSnapshots: 20,
      lastRunAt: null,
      lastRunStatus: 'idle',
      lastRunBackupId: null,
      lastError: null,
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
    },
  };
}

let cachedDb: BooyahDatabase | null = null;
let isWritingDb = false;
const writeQueue: Array<() => void> = [];

export function getDb(): BooyahDatabase {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    if (process.env.ALLOW_SEED_INIT === 'true') {
      const seed = buildSeedDatabase();
      saveDb(seed);
      cachedDb = seed;
      return cachedDb;
    }
    const emptyShell = buildSeedDatabase();
    emptyShell.users = [];
    emptyShell.tournaments = [];
    emptyShell.tournament_matches = [];
    emptyShell.registrations = [];
    emptyShell.results = [];
    emptyShell.match_history = [];
    emptyShell.admin_trash = [];
    emptyShell.payments = [];
    emptyShell.teams = [];
    emptyShell.notifications = [];
    emptyShell.announcements = [];
    emptyShell.support_tickets = [];
    emptyShell.disputes = [];
    emptyShell.match_kill_records = [];
    emptyShell.wallets = [];
    emptyShell.wallet_transactions = [];
    emptyShell.audit_logs = [];
    cachedDb = emptyShell;
    return cachedDb;
  }
  let raw = '';
  try {
    raw = fs.readFileSync(DB_FILE, 'utf8');
  } catch (err) {
    throw new Error(`CRITICAL: Failed to read booyah_arena_db.json: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!raw || raw.trim() === '') {
    console.error('[Database] CRITICAL: booyah_arena_db.json is empty or blank. Aborting startup to protect against data wipe.');
    throw new Error('CRITICAL DATABASE ERROR: booyah_arena_db.json is empty. Startup aborted to prevent data loss.');
  }
  let parsed: BooyahDatabase;
  try {
    parsed = JSON.parse(raw) as BooyahDatabase;
  } catch (err) {
    console.error('[Database] CRITICAL: booyah_arena_db.json is corrupted or unreadable:', err);
    throw new Error(`CRITICAL DATABASE CORRUPTION: booyah_arena_db.json failed JSON parsing. Aborting startup to protect production data: ${err instanceof Error ? err.message : String(err)}`);
  }
  let dirty = false;
  if (!Array.isArray(parsed.match_pairings)) {
    parsed.match_pairings = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.admin_accounts)) {
    parsed.admin_accounts = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.admin_sessions)) {
    parsed.admin_sessions = [];
    dirty = true;
  }
  if (!parsed.admin_settings) {
    parsed.admin_settings = {
      sessionTimeoutMinutes: 30,
      reauthWindowMinutes: 10,
      requireVerifiedEmail: true,
      maintenanceMode: false,
      autoCloseFullTournaments: true,
      emergencyLockdown: false,
      emergencyShutdown: false,
      shutdownMessage: '',
      lockdownReason: '',
      updatedBy: 'system',
      updatedAt: new Date().toISOString(),
    };
    dirty = true;
  }
  if (typeof parsed.admin_settings.emergencyLockdown !== 'boolean') {
    parsed.admin_settings.emergencyLockdown = false;
    dirty = true;
  }
  if (typeof parsed.admin_settings.emergencyShutdown !== 'boolean') {
    parsed.admin_settings.emergencyShutdown = false;
    dirty = true;
  }
  if (!Array.isArray(parsed.security_incidents)) {
    parsed.security_incidents = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.security_blocks)) {
    parsed.security_blocks = [];
    dirty = true;
  }
  if (!parsed.support_settings) {
    parsed.support_settings = buildDefaultSupportSettings();
    dirty = true;
  }
  if (!parsed.payment_settings) {
    parsed.payment_settings = buildDefaultPaymentSettings();
    dirty = true;
  }
  if (!parsed.adsense_settings) {
    parsed.adsense_settings = buildDefaultAdSenseSettings();
    dirty = true;
  }
  if (!Array.isArray(parsed.game_modules) || parsed.game_modules.length === 0) {
    parsed.game_modules = DEFAULT_GAME_MODULES;
    dirty = true;
  }
  if (!Array.isArray(parsed.payment_intents)) {
    parsed.payment_intents = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.rule_acknowledgements)) {
    parsed.rule_acknowledgements = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.ai_system_logs)) {
    parsed.ai_system_logs = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.ai_error_events)) {
    parsed.ai_error_events = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.ai_repair_proposals)) {
    parsed.ai_repair_proposals = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.ai_alerts)) {
    parsed.ai_alerts = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.bracket_matches)) {
    parsed.bracket_matches = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.sponsor_matches)) {
    parsed.sponsor_matches = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.replacement_requests)) {
    parsed.replacement_requests = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.pairing_change_approvals)) {
    parsed.pairing_change_approvals = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.prize_distributions)) {
    parsed.prize_distributions = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.wallet_transactions)) {
    parsed.wallet_transactions = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.refund_requests)) {
    parsed.refund_requests = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.withdrawal_requests)) {
    parsed.withdrawal_requests = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.idempotency_records)) {
    parsed.idempotency_records = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.match_kill_records)) {
    parsed.match_kill_records = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.match_history)) {
    parsed.match_history = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.admin_trash)) {
    parsed.admin_trash = [];
    dirty = true;
  }
  if (!parsed.backup_schedule) {
    parsed.backup_schedule = {
      enabled: true,
      intervalHours: 6,
      retentionDays: 30,
      maxSnapshots: 20,
      lastRunAt: null,
      lastRunStatus: 'idle',
      lastRunBackupId: null,
      lastError: null,
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
    };
    dirty = true;
  }

  // Tombstone enforcement: Ensure deleted tournaments stay deleted and never resurrect
  const tombstones = loadTombstones();
  if (tombstones.length > 0) {
    const tombstoneSet = new Set(tombstones.map((t) => t.id));
    const activeTournaments = (parsed.tournaments || []).filter((t) => !tombstoneSet.has(t.id));
    if (activeTournaments.length !== (parsed.tournaments || []).length) {
      parsed.tournaments = activeTournaments;
      parsed.tournament_matches = (parsed.tournament_matches || []).filter(
        (m) => !tombstoneSet.has(m.tournamentId)
      );
      dirty = true;
    }
  }

  // Durable Emergency State enforcement: ensure shutdown/lockdown never resets across sessions
  const durableEmergency = loadEmergencyShutdownState();
  if (durableEmergency) {
    if (parsed.admin_settings.emergencyShutdown !== durableEmergency.emergencyShutdown) {
      parsed.admin_settings.emergencyShutdown = durableEmergency.emergencyShutdown;
      dirty = true;
    }
    if (parsed.admin_settings.shutdownMessage !== durableEmergency.shutdownMessage) {
      parsed.admin_settings.shutdownMessage = durableEmergency.shutdownMessage;
      dirty = true;
    }
    if (parsed.admin_settings.emergencyLockdown !== durableEmergency.emergencyLockdown) {
      parsed.admin_settings.emergencyLockdown = durableEmergency.emergencyLockdown;
      dirty = true;
    }
    if (parsed.admin_settings.lockdownReason !== durableEmergency.lockdownReason) {
      parsed.admin_settings.lockdownReason = durableEmergency.lockdownReason;
      dirty = true;
    }
    if (
      typeof durableEmergency.maintenanceMode === 'boolean' &&
      parsed.admin_settings.maintenanceMode !== durableEmergency.maintenanceMode
    ) {
      parsed.admin_settings.maintenanceMode = durableEmergency.maintenanceMode;
      dirty = true;
    }
    if (durableEmergency.emergencyUpdatedBy) {
      parsed.admin_settings.emergencyUpdatedBy = durableEmergency.emergencyUpdatedBy;
    }
    if (durableEmergency.emergencyUpdatedAt) {
      parsed.admin_settings.emergencyUpdatedAt = durableEmergency.emergencyUpdatedAt;
    }
  }

  if (!parsed.seed_applied) {
    parsed.seed_applied = true;
    parsed.seed_initialized_at = parsed.seed_initialized_at || new Date().toISOString();
    dirty = true;
  }
  // Ensure upcoming tournaments have valid future deadlines & normalized registrationOpenAt relative to server start
  const nowMs = Date.now();
  for (const t of parsed.tournaments) {
    if (!t.registrationOpenAt) {
      t.registrationOpenAt = t.createdAt || new Date(nowMs).toISOString();
      dirty = true;
    }
    if (t.status === 'Upcoming') {
      const regDeadlineMs = new Date(t.registrationDeadline).getTime();
      const startTimeMs = new Date(t.startTime).getTime();
      if (isNaN(regDeadlineMs) || regDeadlineMs <= nowMs) {
        t.registrationDeadline = new Date(nowMs + 94 * 3600 * 1000).toISOString();
        if (isNaN(startTimeMs) || startTimeMs <= nowMs + 94 * 3600 * 1000) {
          t.startTime = new Date(nowMs + 96 * 3600 * 1000).toISOString();
        }
        dirty = true;
      } else if (isNaN(startTimeMs) || startTimeMs < regDeadlineMs) {
        t.startTime = new Date(regDeadlineMs + 2 * 3600 * 1000).toISOString();
        dirty = true;
      }
    }
  }
  // Remove any legacy hardcoded admin account and remove legacy VORTEX_FF/VORTEX26 branding
  const filteredUsers = (parsed.users || []).filter(
    (u) => u.id !== 'usr_admin_1' && u.role !== 'admin' && u.id !== 'usr_pro_1' && !/vortex/i.test(u.ign)
  );
  if (filteredUsers.length !== (parsed.users || []).length) {
    parsed.users = filteredUsers;
    dirty = true;
  }
  for (const u of parsed.users) {
    if (u.referredBy && /vortex/i.test(u.referredBy)) {
      u.referredBy = null;
      dirty = true;
    }
  }
  for (const tm of parsed.teams || []) {
    if (!tm.inviteCode) {
      tm.inviteCode = `BYH-T-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      dirty = true;
    }
    if (tm.captainId === 'usr_pro_1') {
      tm.captainId = 'usr_p5';
      dirty = true;
    }
    const nextMembers = tm.members.filter((m) => m.userId !== 'usr_pro_1' && !/vortex/i.test(m.ign));
    if (nextMembers.length !== tm.members.length) {
      tm.members = nextMembers.map((m, idx) => (idx === 0 ? { ...m, role: 'Captain' } : m));
      dirty = true;
    }
  }
  for (const reg of parsed.registrations || []) {
    if (reg.userId === 'usr_pro_1') {
      reg.userId = 'usr_p5';
      dirty = true;
    }
    const nextRoster = reg.roster.filter((m) => m.userId !== 'usr_pro_1' && !/vortex/i.test(m.ign));
    if (nextRoster.length !== reg.roster.length) {
      reg.roster = nextRoster;
      dirty = true;
    }
  }
  for (const r of parsed.results || []) {
    if (r.userId === 'usr_pro_1' || /vortex/i.test(r.ign)) {
      r.userId = 'usr_p5';
      r.ign = 'PHANTOM_RU';
      dirty = true;
    }
  }
  for (const p of parsed.payments || []) {
    if (p.userId === 'usr_pro_1' || /vortex/i.test(p.userIgn)) {
      p.userId = 'usr_p5';
      p.userIgn = 'PHANTOM_RU';
      dirty = true;
    }
  }
  for (const tkt of parsed.support_tickets || []) {
    if (tkt.userId === 'usr_pro_1' || /vortex/i.test(tkt.userIgn)) {
      tkt.userId = 'usr_p5';
      tkt.userIgn = 'PHANTOM_RU';
      dirty = true;
    }
  }
  for (const n of parsed.notifications || []) {
    if (n.userId === 'usr_pro_1') {
      n.userId = 'usr_p2';
      dirty = true;
    }
  }
  // Scrub any legacy hardcoded seed Room IDs & Passwords (matched by SHA-256 hash so real admin-set credentials remain untouched)
  const legacySeedMatchIds = new Set([
    'm_live_1',
    'm_live_2',
    'm_up_1',
    'm_comp_1',
    'm_comp_2',
    'm_up_squad_pro_1',
    'm_up_squad_free_1',
  ]);
  const legacySeedCredentialHashes = new Set([
    '23d954755dfd277db450ba89e6b23e327a377bfea910509173ca965c27c20d0f',
    '5e6ee53ac3f4da43fbb669075b3f6293d16822a009d79a4e9d6fabf7c8d640aa',
    '1d287e5261612bd28b63a06b2cf21f2a80f20762a135f1ce3beecb899b779371',
    '6d10031245676cf8c53d4ee706617e4a6a12e0a6bafc9f71d551a71b734c130e',
    '89b2357d1da8f33dffe01cfa8930680ddbc16d7d5e39c1f5bc109344e230722e',
    'e307b9e43f1d48fc23c620abce7d61d3f1073b7f3eb2bc2f241a8a346a232f01',
    '7ef68ca375c48acdb660eeb71f8769e45119f2a19a75228dd6f9196e5ee787cf',
  ]);
  for (const m of parsed.tournament_matches || []) {
    if (legacySeedMatchIds.has(m.id) && m.roomId && m.roomPassword) {
      const digest = crypto.createHash('sha256').update(`${m.roomId}:${m.roomPassword}`).digest('hex');
      if (legacySeedCredentialHashes.has(digest)) {
        m.roomId = '';
        m.roomPassword = '';
        if (m.status === 'Room Open' || m.status === 'Room Details Published') {
          m.status = 'Upcoming';
        }
        dirty = true;
      }
    }
  }
  for (const log of parsed.audit_logs || []) {
    if (log.id === 'aud_1' && /Published Room ID \d+/i.test(log.details)) {
      log.action = 'SCHEDULE_MATCH_LOBBY';
      log.details = 'Scheduled BOOYAH APEX SERIES S4 Game 2 lobby (awaiting Admin room credential release)';
      dirty = true;
    }
  }
  if (migrateIdentityAndWalletEcosystem(parsed)) {
    dirty = true;
  }
  const migrationReport = auditAndMigrateHistoricalData(parsed);
  if (migrationReport.successfullyMigrated.matchesToHistory > 0 || migrationReport.successfullyMigrated.registrationsArchived > 0) {
    dirty = true;
  }
  const dedupeReport = dedupeDatabaseRecordsToTrash(parsed);
  if (dedupeReport.duplicateRegistrationsQuarantined > 0 || dedupeReport.duplicateResultsQuarantined > 0) {
    dirty = true;
  }
  if (dirty) {
    saveDb(parsed);
  }
  cachedDb = parsed;
  return cachedDb;
}

export function saveDb(db: BooyahDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const performWrite = () => {
    isWritingDb = true;
    try {
      const tmpFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
      fs.renameSync(tmpFile, DB_FILE);
      cachedDb = db;
    } finally {
      isWritingDb = false;
      const next = writeQueue.shift();
      if (next) next();
    }
  };

  if (isWritingDb) {
    writeQueue.push(performWrite);
  } else {
    performWrite();
  }
}

export function reloadDbFromDisk(): BooyahDatabase {
  cachedDb = null;
  return getDb();
}

export function addAuditLog(
  db: BooyahDatabase,
  admin: User,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
  diff?: { oldValue?: string | null; newValue?: string | null }
): void {
  const entry = {
    id: generateId('aud'),
    adminId: admin.id,
    adminIgn: admin.ign,
    action,
    targetType,
    targetId,
    oldValue: diff?.oldValue ?? null,
    newValue: diff?.newValue ?? null,
    details,
    createdAt: new Date().toISOString(),
  };
  attachAuditChain(db, entry);
  db.audit_logs.unshift(entry);
}

export function recordWalletIdentityHistory(
  db: BooyahDatabase,
  input: {
    userId?: string | null;
    booyahId?: string | null;
    walletId?: string | null;
    playerIgn?: string | null;
    actionType: WalletIdentityHistoryEntry['actionType'];
    query?: string | null;
    summary: string;
    actor: string;
  }
): WalletIdentityHistoryEntry {
  if (!Array.isArray(db.wallet_identity_history)) {
    db.wallet_identity_history = [];
  }
  const latest = db.wallet_identity_history[0];
  const nowMs = Date.now();
  if (
    latest &&
    latest.actionType === input.actionType &&
    (latest.userId || null) === (input.userId || null) &&
    (latest.query || null) === (input.query || null) &&
    latest.actor === input.actor &&
    nowMs - new Date(latest.createdAt).getTime() < 10_000
  ) {
    return latest;
  }
  const entry: WalletIdentityHistoryEntry = {
    id: generateId('wih'),
    userId: input.userId ?? null,
    booyahId: input.booyahId ?? null,
    walletId: input.walletId ?? null,
    playerIgn: input.playerIgn ?? null,
    actionType: input.actionType,
    query: input.query ? input.query.slice(0, 80) : null,
    summary: input.summary.slice(0, 220),
    actor: input.actor.slice(0, 120),
    createdAt: new Date(nowMs).toISOString(),
  };
  db.wallet_identity_history.unshift(entry);
  if (db.wallet_identity_history.length > 200) {
    db.wallet_identity_history = db.wallet_identity_history.slice(0, 200);
  }
  return entry;
}

export function promoteWaitlistIfSpace(db: BooyahDatabase, tournamentId: string): void {
  const tournament = db.tournaments.find((t) => t.id === tournamentId);
  if (
    !tournament ||
    tournament.status === 'Cancelled' ||
    tournament.status === 'Completed' ||
    tournament.status === 'Paused'
  ) {
    return;
  }

  const confirmed = db.registrations.filter(
    (r) => !r.isDeleted && r.tournamentId === tournamentId && r.status === 'Confirmed'
  );
  const usedSlots = new Set(confirmed.map((r) => r.slotNumber).filter((s): s is number => s !== null));
  const waitlisted = db.registrations
    .filter((r) => !r.isDeleted && r.tournamentId === tournamentId && r.status === 'Waitlisted')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  for (const reg of waitlisted) {
    if (confirmed.length >= tournament.maxSlots) break;
    let nextSlot = 1;
    while (usedSlots.has(nextSlot) && nextSlot <= tournament.maxSlots) {
      nextSlot++;
    }
    if (nextSlot <= tournament.maxSlots) {
      reg.status = 'Confirmed';
      reg.slotNumber = nextSlot;
      usedSlots.add(nextSlot);
      confirmed.push(reg);

      db.notifications.unshift({
        id: generateId('not'),
        userId: reg.userId,
        title: `Promoted from Waitlist — Slot #${nextSlot}`,
        message: `A slot opened in ${tournament.title}. Your registration is now Confirmed at Slot #${nextSlot}.`,
        type: 'info',
        readBy: [],
        createdAt: new Date().toISOString(),
      });
    }
  }
}

export function computeTournamentLeaderboard(
  db: BooyahDatabase,
  tournament: Tournament
): {
  entries: LeaderboardEntry[];
  mvp: { ign: string; teamName: string; kills: number; points: number; userId: string } | null;
  topThree: LeaderboardEntry[];
} {
  const regs = db.registrations.filter(
    (r) => !r.isDeleted && r.tournamentId === tournament.id && r.status === 'Confirmed'
  );
  const matches = db.tournament_matches
    .filter((m) => !m.isDeleted && m.tournamentId === tournament.id)
    .sort((a, b) => a.matchNumber - b.matchNumber);

  const verifiedResults = db.results.filter(
    (r) => !r.isDeleted && r.tournamentId === tournament.id && r.status === 'Verified'
  );

  const entriesMap = new Map<string, LeaderboardEntry>();

  for (const reg of regs) {
    entriesMap.set(reg.id, {
      registrationId: reg.id,
      userId: reg.userId,
      teamName: reg.teamName,
      ign: reg.roster[0]?.ign || reg.teamName,
      slotNumber: reg.slotNumber,
      matchesPlayed: 0,
      wins: 0,
      totalKills: 0,
      killPoints: 0,
      positionPoints: 0,
      totalPoints: 0,
      bestPlacement: 99,
      registeredAt: reg.createdAt,
      matchBreakdown: [],
    });
  }

  for (const res of verifiedResults) {
    let entry = entriesMap.get(res.registrationId);
    if (!entry) {
      entry = {
        registrationId: res.registrationId,
        userId: res.userId,
        teamName: res.teamName,
        ign: res.ign,
        slotNumber: res.slotNumber,
        matchesPlayed: 0,
        wins: 0,
        totalKills: 0,
        killPoints: 0,
        positionPoints: 0,
        totalPoints: 0,
        bestPlacement: 99,
        registeredAt: res.submittedAt,
        matchBreakdown: [],
      };
      entriesMap.set(res.registrationId, entry);
    }

    const match = matches.find((m) => m.id === res.matchId);
    const kp = res.kills * tournament.killPointValue;
    const pp = tournament.positionPoints[String(res.placement)] ?? 0;
    const tp = kp + pp;

    entry.matchesPlayed += 1;
    if (res.placement === 1) entry.wins += 1;
    entry.totalKills += res.kills;
    entry.killPoints += kp;
    entry.positionPoints += pp;
    entry.totalPoints += tp;
    if (res.placement < entry.bestPlacement) entry.bestPlacement = res.placement;

    entry.matchBreakdown.push({
      matchId: res.matchId,
      matchNumber: match?.matchNumber || 1,
      placement: res.placement,
      kills: res.kills,
      killPoints: kp,
      positionPoints: pp,
      totalPoints: tp,
    });
  }

  const tieBreakers: TieBreakerRule[] = tournament.tieBreakers?.length
    ? tournament.tieBreakers
    : ['wins', 'kills', 'bestPlacement', 'earliestReg'];

  const entries = Array.from(entriesMap.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    for (const rule of tieBreakers) {
      if (rule === 'wins' && b.wins !== a.wins) return b.wins - a.wins;
      if (rule === 'kills' && b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      if (rule === 'bestPlacement' && a.bestPlacement !== b.bestPlacement)
        return a.bestPlacement - b.bestPlacement;
      if (rule === 'earliestReg') {
        const diff = new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime();
        if (diff !== 0) return diff;
      }
    }
    return 0;
  });

  let mvp: { ign: string; teamName: string; kills: number; points: number; userId: string } | null = null;
  const activeWithMatches = entries.filter((e) => e.matchesPlayed > 0);
  if (activeWithMatches.length > 0) {
    const mvpSorted = [...activeWithMatches].sort((a, b) => {
      if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      return b.totalPoints - a.totalPoints;
    });
    const top = mvpSorted[0];
    mvp = {
      ign: top.ign,
      teamName: top.teamName,
      kills: top.totalKills,
      points: top.totalPoints,
      userId: top.userId,
    };
  }

  return {
    entries,
    mvp,
    topThree: activeWithMatches.slice(0, 3),
  };
}

/**
 * Validates whether a tournament is eligible for blind matchmaking.
 * STRICT POLICY: Operates ONLY in Classic Squad mode.
 * Solo, Duo, Kalahari, and other unsupported modes are DISABLED.
 */
export function isMatchmakingEligible(tournament: Tournament): boolean {
  if (tournament.mode !== 'Squad') return false;
  const gm = (tournament.gameMode || '').trim().toLowerCase();
  const isSquadMode =
    gm === 'classic squad' ||
    gm === 'clash squad' ||
    tournament.title.toLowerCase().includes('classic squad');
  if (!isSquadMode) return false;
  if (tournament.map === 'Kalahari') return false;
  return true;
}

/**
 * Cryptographic Blind Matchmaking Generator.
 * Uses Node crypto.randomInt (Fisher-Yates shuffle) so neither Admin nor players
 * can predict or manually rig opponent pairings. Every generation produces a new shuffle.
 */
export function generateBlindPairings(
  db: BooyahDatabase,
  tournamentId: string,
  roundLabel?: string
): MatchPairing[] {
  const tournament = db.tournaments.find((t) => t.id === tournamentId && !t.isDeleted);
  if (!tournament || !isMatchmakingEligible(tournament)) return [];

  const confirmed = db.registrations.filter(
    (r) => !r.isDeleted && r.tournamentId === tournamentId && r.status === 'Confirmed'
  );
  if (confirmed.length < 2) return [];

  const prevScheduled = db.match_pairings.filter(
    (p) => p.tournamentId === tournamentId && p.status === 'Scheduled'
  );
  const prevSignature = prevScheduled
    .map((p) => `${p.teamARegId}-${p.teamBRegId ?? 'BYE'}`)
    .join('|');

  // Fisher-Yates shuffle with cryptographic randomness (retries up to 5 times if identical order when 4+ teams)
  const pool = [...confirmed];
  for (let attempt = 0; attempt < 5; attempt++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    if (pool.length < 4) break;
    const candidatePairs: string[] = [];
    for (let i = 0; i < pool.length; i += 2) {
      candidatePairs.push(`${pool[i].id}-${pool[i + 1]?.id ?? 'BYE'}`);
    }
    if (candidatePairs.join('|') !== prevSignature) break;
  }

  const prevRound = db.match_pairings.filter((p) => p.tournamentId === tournamentId);
  const digest = `auto-rng-${crypto.randomBytes(4).toString('hex')}`;
  const computedRoundName =
    roundLabel ||
    (pool.length <= 2
      ? 'Grand Finals'
      : pool.length <= 4
      ? 'Semi Finals'
      : pool.length <= 8
      ? 'Quarter Finals'
      : `Round ${Math.floor(prevRound.length / 4) + 1}`);

  // Replace unstarted Scheduled pairings for this tournament so the draw stays clean & fresh
  db.match_pairings = db.match_pairings.filter(
    (p) => !(p.tournamentId === tournamentId && p.status === 'Scheduled')
  );

  const baseTime = Math.max(Date.now() + 15 * 60000, new Date(tournament.startTime).getTime());
  const created: MatchPairing[] = [];
  let matchNo = 1;

  for (let i = 0; i < pool.length; i += 2) {
    const teamA = pool[i];
    const teamB = pool[i + 1] || null;
    const pairing: MatchPairing = {
      id: generateId('pair'),
      tournamentId,
      roundName: computedRoundName,
      matchNumber: matchNo,
      teamARegId: teamA.id,
      teamAName: teamA.teamName,
      teamASlot: teamA.slotNumber,
      teamBRegId: teamB ? teamB.id : null,
      teamBName: teamB ? teamB.teamName : 'BYE (Auto Advance)',
      teamBSlot: teamB ? teamB.slotNumber : null,
      scheduledTime: new Date(baseTime + (matchNo - 1) * 25 * 60000).toISOString(),
      status: teamB ? 'Scheduled' : 'Completed',
      winnerTeamName: teamB ? null : teamA.teamName,
      shuffleDigest: digest,
      generatedAt: new Date().toISOString(),
    };
    db.match_pairings.push(pairing);
    created.push(pairing);
    matchNo++;
  }

  return created;
}

export function buildRuleBlocksFromRules(rules: string[]): TournamentRuleBlock[] {
  return (rules || [])
    .map((line) => String(line || '').trim())
    .filter(Boolean)
    .map((text, idx) => ({
      id: `rb_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
      kind: 'numbered' as TournamentRuleBlockKind,
      text: text.slice(0, 600),
    }));
}

export function buildRichTextFromBlocks(blocks: TournamentRuleBlock[]): string {
  let numCounter = 1;
  return (blocks || [])
    .map((b) => {
      const txt = String(b.text || '').trim();
      if (!txt) return '';
      if (b.kind === 'heading') {
        numCounter = 1;
        return `# ${txt}`;
      }
      if (b.kind === 'bullet') return `- ${txt}`;
      if (b.kind === 'notice') return `! ${txt}`;
      const line = `${numCounter}. ${txt}`;
      numCounter += 1;
      return line;
    })
    .filter(Boolean)
    .join('\n');
}

export function parseRichTextToBlocks(richText: string): TournamentRuleBlock[] {
  const lines = String(richText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 100);

  return lines.map((line, idx) => {
    let kind: TournamentRuleBlockKind = 'numbered';
    let text = line;

    if (/^#{1,3}\s+/.test(line)) {
      kind = 'heading';
      text = line.replace(/^#{1,3}\s+/, '').trim();
    } else if (/^(!|IMPORTANT:|NOTICE:)\s*/i.test(line)) {
      kind = 'notice';
      text = line.replace(/^(!|IMPORTANT:|NOTICE:)\s*/i, '').trim();
    } else if (/^[-*•]\s+/.test(line)) {
      kind = 'bullet';
      text = line.replace(/^[-*•]\s+/, '').trim();
    } else if (/^\d+[.)]\s+/.test(line)) {
      kind = 'numbered';
      text = line.replace(/^\d+[.)]\s+/, '').trim();
    }

    return {
      id: `rb_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
      kind,
      text: text.slice(0, 600),
    };
  });
}

export function blocksToPlainRules(blocks: TournamentRuleBlock[]): string[] {
  const nonHeading = blocks
    .filter((b) => b.kind !== 'heading' && b.text.trim())
    .map((b) => b.text.trim());
  if (nonHeading.length > 0) return nonHeading;
  return blocks.map((b) => b.text.trim()).filter(Boolean);
}

export function getNormalizedTournamentRules(t: Tournament): {
  rulesPublished: boolean;
  rulesVersion: number;
  rulesRequireAck: boolean;
  ruleBlocks: TournamentRuleBlock[];
  rulesRichText: string;
  rulesUpdatedAt: string;
  rulesUpdatedBy: string;
} {
  const ruleBlocks =
    Array.isArray(t.ruleBlocks) && t.ruleBlocks.length > 0
      ? t.ruleBlocks
      : buildRuleBlocksFromRules(t.rules || []);
  const rulesRichText =
    typeof t.rulesRichText === 'string' && t.rulesRichText.trim().length > 0
      ? t.rulesRichText
      : buildRichTextFromBlocks(ruleBlocks);
  return {
    rulesPublished: t.rulesPublished !== false,
    rulesVersion: typeof t.rulesVersion === 'number' && t.rulesVersion >= 1 ? t.rulesVersion : 1,
    rulesRequireAck: Boolean(t.rulesRequireAck),
    ruleBlocks,
    rulesRichText,
    rulesUpdatedAt: t.rulesUpdatedAt || t.updatedAt,
    rulesUpdatedBy: t.rulesUpdatedBy || 'Admin',
  };
}

export function sanitizeTournamentForPublic(t: Tournament): Tournament {
  const norm = getNormalizedTournamentRules(t);
  const {
    rulesHistory: _omittedHistory,
    roomId: _omittedRoomId,
    roomPassword: _omittedRoomPassword,
    ...rest
  } = t;
  const hasCredentialsSet = Boolean(t.hasCredentialsSet || (t.roomId && t.roomPassword));
  const publishMs = t.roomPublishAt ? new Date(t.roomPublishAt).getTime() : NaN;
  const roomStatus: 'Unpublished' | 'Scheduled' | 'Published' =
    !hasCredentialsSet || t.roomStatus === 'Unpublished'
      ? 'Unpublished'
      : t.roomStatus === 'Scheduled'
      ? !Number.isNaN(publishMs) && Date.now() >= publishMs
        ? 'Published'
        : 'Scheduled'
      : !Number.isNaN(publishMs) && Date.now() < publishMs
      ? 'Scheduled'
      : 'Published';
  const safeBase = {
    ...rest,
    hasCredentialsSet,
    roomStatus,
  };
  if (!norm.rulesPublished) {
    return {
      ...safeBase,
      rules: [],
      ruleBlocks: [],
      rulesRichText: '',
      rulesPublished: false,
      rulesVersion: norm.rulesVersion,
      rulesRequireAck: norm.rulesRequireAck,
      rulesUpdatedAt: norm.rulesUpdatedAt,
    };
  }
  return {
    ...safeBase,
    rules: rest.rules && rest.rules.length > 0 ? rest.rules : blocksToPlainRules(norm.ruleBlocks),
    ruleBlocks: norm.ruleBlocks,
    rulesRichText: norm.rulesRichText,
    rulesPublished: true,
    rulesVersion: norm.rulesVersion,
    rulesRequireAck: norm.rulesRequireAck,
    rulesUpdatedAt: norm.rulesUpdatedAt,
  };
}

/**
 * Knockout Bracket Generator (4-Team or 8-Team Single Elimination).
 * Automatically handles BYE slots when fewer than 4 or 8 confirmed squads exist.
 */
export function generateTournamentBracket(
  db: BooyahDatabase,
  tournamentId: string,
  requestedSize?: 4 | 8
): { matches?: BracketMatch[]; error?: string } {
  const tournament = db.tournaments.find((t) => t.id === tournamentId && !t.isDeleted);
  if (!tournament) return { error: 'Tournament not found.' };

  const confirmed = db.registrations
    .filter((r) => !r.isDeleted && r.tournamentId === tournamentId && r.status === 'Confirmed')
    .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  if (confirmed.length < 2) {
    return { error: 'At least 2 Confirmed teams are required to generate a Knockout Bracket.' };
  }

  const size: 4 | 8 = requestedSize === 8 || requestedSize === 4 ? requestedSize : confirmed.length > 4 ? 8 : 4;
  const seeded = confirmed.slice(0, size);
  const nowIso = new Date().toISOString();
  const baseMs = Math.max(Date.now() + 15 * 60000, new Date(tournament.startTime).getTime());

  if (!Array.isArray(db.bracket_matches)) db.bracket_matches = [];
  db.bracket_matches = db.bracket_matches.filter((m) => m.tournamentId !== tournamentId);

  const finalId = generateId('brk');
  const finalMatch: BracketMatch = {
    id: finalId,
    tournamentId,
    round: 'Final',
    roundOrder: size === 8 ? 3 : 2,
    matchNumber: size === 8 ? 7 : 3,
    label: 'Grand Final',
    nextMatchId: null,
    nextSlot: null,
    teamARegId: null,
    teamAName: 'TBD',
    teamASeed: null,
    teamBRegId: null,
    teamBName: 'TBD',
    teamBSeed: null,
    scoreA: null,
    scoreB: null,
    winnerRegId: null,
    winnerName: null,
    status: 'Pending',
    scheduledAt: new Date(baseMs + (size === 8 ? 120 : 60) * 60000).toISOString(),
    updatedAt: nowIso,
  };

  const created: BracketMatch[] = [];

  if (size === 4) {
    const pairings: [number, number][] = [
      [0, 3],
      [1, 2],
    ];
    pairings.forEach(([idxA, idxB], i) => {
      const a = seeded[idxA] || null;
      const b = seeded[idxB] || null;
      const hasA = Boolean(a);
      const hasB = Boolean(b);
      const autoByeWinner = hasA && !hasB ? a : !hasA && hasB ? b : null;

      const sfMatch: BracketMatch = {
        id: generateId('brk'),
        tournamentId,
        round: 'Semifinals',
        roundOrder: 1,
        matchNumber: i + 1,
        label: `SF #${i + 1}`,
        nextMatchId: finalId,
        nextSlot: i === 0 ? 'A' : 'B',
        teamARegId: a?.id || null,
        teamAName: a ? a.teamName : 'BYE',
        teamASeed: a ? idxA + 1 : null,
        teamBRegId: b?.id || null,
        teamBName: b ? b.teamName : 'BYE',
        teamBSeed: b ? idxB + 1 : null,
        scoreA: null,
        scoreB: null,
        winnerRegId: autoByeWinner ? autoByeWinner.id : null,
        winnerName: autoByeWinner ? autoByeWinner.teamName : null,
        status: autoByeWinner ? 'Completed' : hasA && hasB ? 'Scheduled' : 'Pending',
        scheduledAt: new Date(baseMs + i * 25 * 60000).toISOString(),
        updatedAt: nowIso,
      };
      created.push(sfMatch);

      if (autoByeWinner) {
        const seedNo = autoByeWinner.id === a?.id ? idxA + 1 : idxB + 1;
        if (i === 0) {
          finalMatch.teamARegId = autoByeWinner.id;
          finalMatch.teamAName = autoByeWinner.teamName;
          finalMatch.teamASeed = seedNo;
        } else {
          finalMatch.teamBRegId = autoByeWinner.id;
          finalMatch.teamBName = autoByeWinner.teamName;
          finalMatch.teamBSeed = seedNo;
        }
      }
    });

    if (finalMatch.teamARegId && finalMatch.teamBRegId) {
      finalMatch.status = 'Scheduled';
    }
    created.push(finalMatch);
  } else {
    // 8-team bracket: 4 Quarterfinals -> 2 Semifinals -> 1 Final
    const sf1Id = generateId('brk');
    const sf2Id = generateId('brk');
    const sfMatches: BracketMatch[] = [
      {
        id: sf1Id,
        tournamentId,
        round: 'Semifinals',
        roundOrder: 2,
        matchNumber: 5,
        label: 'SF #1',
        nextMatchId: finalId,
        nextSlot: 'A',
        teamARegId: null,
        teamAName: 'TBD',
        teamASeed: null,
        teamBRegId: null,
        teamBName: 'TBD',
        teamBSeed: null,
        scoreA: null,
        scoreB: null,
        winnerRegId: null,
        winnerName: null,
        status: 'Pending',
        scheduledAt: new Date(baseMs + 75 * 60000).toISOString(),
        updatedAt: nowIso,
      },
      {
        id: sf2Id,
        tournamentId,
        round: 'Semifinals',
        roundOrder: 2,
        matchNumber: 6,
        label: 'SF #2',
        nextMatchId: finalId,
        nextSlot: 'B',
        teamARegId: null,
        teamAName: 'TBD',
        teamASeed: null,
        teamBRegId: null,
        teamBName: 'TBD',
        teamBSeed: null,
        scoreA: null,
        scoreB: null,
        winnerRegId: null,
        winnerName: null,
        status: 'Pending',
        scheduledAt: new Date(baseMs + 95 * 60000).toISOString(),
        updatedAt: nowIso,
      },
    ];

    const qfPairings: { seeds: [number, number]; nextId: string; nextSlot: 'A' | 'B' }[] = [
      { seeds: [0, 7], nextId: sf1Id, nextSlot: 'A' },
      { seeds: [3, 4], nextId: sf1Id, nextSlot: 'B' },
      { seeds: [1, 6], nextId: sf2Id, nextSlot: 'A' },
      { seeds: [2, 5], nextId: sf2Id, nextSlot: 'B' },
    ];

    qfPairings.forEach((cfg, i) => {
      const [idxA, idxB] = cfg.seeds;
      const a = seeded[idxA] || null;
      const b = seeded[idxB] || null;
      const hasA = Boolean(a);
      const hasB = Boolean(b);
      const autoByeWinner = hasA && !hasB ? a : !hasA && hasB ? b : null;

      const qfMatch: BracketMatch = {
        id: generateId('brk'),
        tournamentId,
        round: 'Quarterfinals',
        roundOrder: 1,
        matchNumber: i + 1,
        label: `QF #${i + 1}`,
        nextMatchId: cfg.nextId,
        nextSlot: cfg.nextSlot,
        teamARegId: a?.id || null,
        teamAName: a ? a.teamName : 'BYE',
        teamASeed: a ? idxA + 1 : null,
        teamBRegId: b?.id || null,
        teamBName: b ? b.teamName : 'BYE',
        teamBSeed: b ? idxB + 1 : null,
        scoreA: null,
        scoreB: null,
        winnerRegId: autoByeWinner ? autoByeWinner.id : null,
        winnerName: autoByeWinner ? autoByeWinner.teamName : null,
        status: autoByeWinner ? 'Completed' : hasA && hasB ? 'Scheduled' : 'Pending',
        scheduledAt: new Date(baseMs + i * 20 * 60000).toISOString(),
        updatedAt: nowIso,
      };
      created.push(qfMatch);

      if (autoByeWinner) {
        const targetSf = sfMatches.find((s) => s.id === cfg.nextId)!;
        const seedNo = autoByeWinner.id === a?.id ? idxA + 1 : idxB + 1;
        if (cfg.nextSlot === 'A') {
          targetSf.teamARegId = autoByeWinner.id;
          targetSf.teamAName = autoByeWinner.teamName;
          targetSf.teamASeed = seedNo;
        } else {
          targetSf.teamBRegId = autoByeWinner.id;
          targetSf.teamBName = autoByeWinner.teamName;
          targetSf.teamBSeed = seedNo;
        }
      }
    });

    for (const sf of sfMatches) {
      if (sf.teamARegId && sf.teamBRegId) {
        sf.status = 'Scheduled';
      }
      created.push(sf);
    }
    created.push(finalMatch);
  }

  tournament.championTeam = null;
  tournament.updatedAt = nowIso;
  db.bracket_matches.push(...created);
  return { matches: created };
}

/**
 * Updates a bracket match score/schedule/winner with automatic next-round advancement
 * and clean downstream reset/replacement when an earlier winner is corrected.
 */
export function updateBracketMatchOutcome(
  db: BooyahDatabase,
  matchId: string,
  updates: {
    winnerSide?: 'A' | 'B' | 'CLEAR' | null;
    scoreA?: number | null;
    scoreB?: number | null;
    scheduledAt?: string | null;
    status?: BracketMatch['status'];
  }
): { match?: BracketMatch; affectedMatches?: BracketMatch[]; tournament?: Tournament; error?: string } {
  const allMatches = db.bracket_matches || [];
  const match = allMatches.find((m) => m.id === matchId);
  if (!match) return { error: 'Bracket match not found.' };

  const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
  if (!tournament) return { error: 'Tournament not found.' };

  const nowIso = new Date().toISOString();
  const affected: BracketMatch[] = [match];

  if (updates.scoreA !== undefined) {
    match.scoreA = updates.scoreA === null ? null : Math.max(0, Number(updates.scoreA) || 0);
  }
  if (updates.scoreB !== undefined) {
    match.scoreB = updates.scoreB === null ? null : Math.max(0, Number(updates.scoreB) || 0);
  }
  if (updates.scheduledAt !== undefined) {
    match.scheduledAt = updates.scheduledAt;
  }

  const clearDownstreamFrom = (sourceMatch: BracketMatch) => {
    let curr: BracketMatch | undefined = sourceMatch;
    while (curr && curr.nextMatchId && curr.nextSlot) {
      const next = allMatches.find((m) => m.id === curr!.nextMatchId);
      if (!next) break;

      if (curr.nextSlot === 'A') {
        next.teamARegId = null;
        next.teamAName = 'TBD';
        next.teamASeed = null;
      } else {
        next.teamBRegId = null;
        next.teamBName = 'TBD';
        next.teamBSeed = null;
      }
      next.winnerRegId = null;
      next.winnerName = null;
      next.scoreA = null;
      next.scoreB = null;
      next.status = next.teamARegId && next.teamBRegId ? 'Scheduled' : 'Pending';
      next.updatedAt = nowIso;
      if (!affected.some((a) => a.id === next.id)) affected.push(next);

      if (next.round === 'Final') {
        tournament.championTeam = null;
      }
      curr = next;
    }
    if (sourceMatch.round === 'Final') {
      tournament.championTeam = null;
    }
  };

  if (updates.winnerSide === 'CLEAR') {
    match.winnerRegId = null;
    match.winnerName = null;
    match.status = match.teamARegId && match.teamBRegId ? 'Scheduled' : 'Pending';
    match.updatedAt = nowIso;
    clearDownstreamFrom(match);
  } else if (updates.winnerSide === 'A' || updates.winnerSide === 'B') {
    const winRegId = updates.winnerSide === 'A' ? match.teamARegId : match.teamBRegId;
    const winName = updates.winnerSide === 'A' ? match.teamAName : match.teamBName;
    const winSeed = updates.winnerSide === 'A' ? match.teamASeed : match.teamBSeed;

    if (!winRegId || !winName || winName === 'TBD' || winName === 'BYE') {
      return { error: `Slot ${updates.winnerSide} does not have an assigned team yet.` };
    }

    const previousWinnerRegId = match.winnerRegId;
    if (previousWinnerRegId && previousWinnerRegId !== winRegId) {
      // Winner corrected! Reset any downstream results dependent on the old winner before advancing the new one
      clearDownstreamFrom(match);
    }

    match.winnerRegId = winRegId;
    match.winnerName = winName;
    match.status = 'Completed';
    match.updatedAt = nowIso;

    if (match.nextMatchId && match.nextSlot) {
      const next = allMatches.find((m) => m.id === match.nextMatchId);
      if (next) {
        if (match.nextSlot === 'A') {
          next.teamARegId = winRegId;
          next.teamAName = winName;
          next.teamASeed = winSeed;
        } else {
          next.teamBRegId = winRegId;
          next.teamBName = winName;
          next.teamBSeed = winSeed;
        }
        if (next.teamARegId && next.teamBRegId && next.status === 'Pending') {
          next.status = 'Scheduled';
        }
        next.updatedAt = nowIso;
        if (!affected.some((a) => a.id === next.id)) affected.push(next);

        const winReg = db.registrations.find((r) => r.id === winRegId);
        if (winReg) {
          db.notifications.unshift({
            id: generateId('not'),
            userId: winReg.userId,
            title: `Bracket Advancement — ${tournament.title}`,
            message: `${winName} won ${match.label} and advanced to ${next.round} (${next.label}).`,
            type: 'result',
            readBy: [],
            createdAt: nowIso,
          });
        }
      }
    } else if (match.round === 'Final') {
      tournament.championTeam = winName;
      tournament.updatedAt = nowIso;
      const winReg = db.registrations.find((r) => r.id === winRegId);
      if (winReg) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: winReg.userId,
          title: `Champion Crowned — ${tournament.title}`,
          message: `Congratulations! ${winName} won the Grand Final and is crowned Tournament Champion.`,
          type: 'result',
          readBy: [],
          createdAt: nowIso,
        });
      }
    }
  } else {
    if (updates.status) {
      match.status = updates.status;
    }
    match.updatedAt = nowIso;
  }

  return { match, affectedMatches: affected, tournament };
}

/**
 * Automated 24-hour player verification SLA sweep.
 * Marks pending-verification registrations whose 24-hour verification window expired
 * as EXPIRED while preserving ALL payment proof and registration records intact.
 * Never auto-approves, never auto-rejects, and never deletes player or payment records.
 */
export function runVerificationExpirySweep(
  db: BooyahDatabase,
  nowMs: number = Date.now()
): { expiredCount: number; initializedCount: number; expiredRegistrationIds: string[] } {
  const nowIso = new Date(nowMs).toISOString();
  let expiredCount = 0;
  let initializedCount = 0;
  const expiredRegistrationIds: string[] = [];
  const ONE_DAY_MS = 24 * 3600_000;

  for (const reg of db.registrations) {
    if (reg.status === 'Cancelled') continue;

    // Backfill timer fields accurately for awaiting-review registrations
    const isVerified =
      reg.playerVerificationStatus === 'VERIFIED' ||
      (reg.status === 'Confirmed' && reg.teamApproved === true);
    const isRejected = reg.playerVerificationStatus === 'REJECTED';

    if (isVerified) {
      if (reg.verificationTimerStatus !== 'VERIFIED') {
        reg.verificationTimerStatus = 'VERIFIED';
        initializedCount++;
      }
      continue;
    }

    if (isRejected) {
      if (reg.verificationTimerStatus !== 'REJECTED') {
        reg.verificationTimerStatus = 'REJECTED';
        initializedCount++;
      }
      continue;
    }

    if (!reg.verificationStartedAt || !reg.verificationDeadlineAt) {
      const started = reg.createdAt || nowIso;
      const startMs = new Date(started).getTime();
      const validStartMs = Number.isFinite(startMs) ? startMs : nowMs;
      reg.verificationStartedAt = new Date(validStartMs).toISOString();
      reg.verificationDeadlineAt = new Date(validStartMs + ONE_DAY_MS).toISOString();
      reg.verificationTimerStatus = 'ACTIVE';
      initializedCount++;
    }

    const deadlineMs = new Date(reg.verificationDeadlineAt).getTime();
    if (
      Number.isFinite(deadlineMs) &&
      nowMs > deadlineMs &&
      reg.verificationTimerStatus !== 'EXPIRED'
    ) {
      reg.verificationTimerStatus = 'EXPIRED';
      reg.verificationExpiredAt = nowIso;
      reg.verificationStatusReason =
        '24-hour verification SLA window elapsed awaiting Admin review. Registration and payment proof remain preserved intact.';
      if (!Array.isArray(reg.verificationHistory)) {
        reg.verificationHistory = [];
      }
      reg.verificationHistory.unshift({
        timestamp: nowIso,
        status: 'EXPIRED',
        actor: 'system_sla_sweep',
        note: reg.verificationStatusReason,
        deadlineAt: reg.verificationDeadlineAt,
      });

      const tour = db.tournaments.find((t) => t.id === reg.tournamentId);
      db.notifications.unshift({
        id: generateId('not'),
        userId: reg.userId,
        title: `Verification SLA Expired — ${tour?.title || reg.teamName}`,
        message:
          'Your 24-hour verification window expired while awaiting Admin review. Your registration and payment proof are safely preserved; an Admin can still review or extend +24h.',
        type: 'warning',
        readBy: [],
        createdAt: nowIso,
      });

      if (!Array.isArray(db.ai_alerts)) db.ai_alerts = [];
      const dedupeKey = `verification_sla_expired_${reg.id}`;
      if (!db.ai_alerts.some((a) => a.dedupeKey === dedupeKey && !a.acknowledged)) {
        db.ai_alerts.unshift({
          id: generateId('alrt'),
          dedupeKey,
          severity: 'warning',
          category: 'verification_sla',
          title: `24h Verification SLA Expired: ${reg.teamName}`,
          message: `Registration ${reg.id} (${tour?.title || reg.tournamentId}) exceeded its 24h verification deadline (${reg.verificationDeadlineAt}). Payment proof preserved; review or extend +24h in Admin Section 04.`,
          createdAt: nowIso,
          acknowledged: false,
          acknowledgedBy: null,
          acknowledgedAt: null,
        });
      }

      expiredCount++;
      expiredRegistrationIds.push(reg.id);
    }
  }

  return { expiredCount, initializedCount, expiredRegistrationIds };
}

export function recordTournamentStatusTransition(
  tournament: Tournament,
  toStatus: Tournament['status'],
  actor: string,
  note?: string | null
): void {
  if (tournament.status === toStatus) return;
  const nowIso = new Date().toISOString();
  if (!Array.isArray(tournament.statusHistory)) {
    tournament.statusHistory = [];
  }
  tournament.statusHistory.unshift({
    timestamp: nowIso,
    fromStatus: tournament.status,
    toStatus,
    actor,
    note: note || null,
  });
  tournament.status = toStatus;
  tournament.updatedAt = nowIso;
}

