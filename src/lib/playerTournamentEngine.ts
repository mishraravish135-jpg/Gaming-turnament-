import type {
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerTournamentInvitation,
  PlayerTournamentMatchFormat,
  PlayerTournamentPayment,
  PlayerTournamentRegistration,
  PlayerTournamentRequest,
  PlayerTournamentTeamMode,
  PlayerTournamentVisibility,
} from '../types';

export function normalizePrivateAccessCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export async function hashPrivateAccessCode(code: string): Promise<string> {
  const normalized = normalizePrivateAccessCode(code);
  if (!normalized) return '';
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for restricted non-WebCrypto environments
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface RequestValidationInput {
  requestType?: 'create' | 'update' | 'cancel';
  title?: string;
  teamMode?: PlayerTournamentTeamMode;
  matchFormat?: PlayerTournamentMatchFormat;
  customFormatLabel?: string;
  maxParticipants?: number;
  entryType?: 'Free' | 'Paid';
  entryFee?: number;
  prizePool?: number;
  firstPrize?: number;
  secondPrize?: number;
  perKillReward?: number;
  visibility?: PlayerTournamentVisibility;
  privateAccessCode?: string;
  startTime?: string;
  registrationCloseTime?: string;
}

export function validatePlayerTournamentRequestInput(input: RequestValidationInput): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const reqType = input.requestType || 'create';
  if (reqType !== 'cancel') {
    const title = String(input.title || '').trim();
    if (title.length < 3 || title.length > 80) {
      errors.push('Tournament Name must be between 3 and 80 characters.');
    }
    const maxP = Number(input.maxParticipants || 0);
    if (!Number.isFinite(maxP) || maxP < 2 || maxP > 100) {
      errors.push('Maximum Players / Teams must be between 2 and 100.');
    }
    if (input.matchFormat === 'Custom' && !String(input.customFormatLabel || '').trim()) {
      errors.push('Custom Format label is required when Custom format is selected.');
    }
    if (input.entryType === 'Paid') {
      const fee = Number(input.entryFee || 0);
      if (!Number.isFinite(fee) || fee < 1 || fee > 10000) {
        errors.push('Paid Entry Fee must be between ₹1 and ₹10,000.');
      }
    }
    if (input.visibility === 'Private') {
      const code = normalizePrivateAccessCode(input.privateAccessCode || '');
      if (reqType === 'create' && code.length < 4) {
        errors.push('Private Access Code must be at least 4 characters.');
      }
    }
    if (input.startTime && input.registrationCloseTime) {
      const startMs = Date.parse(input.startTime);
      const closeMs = Date.parse(input.registrationCloseTime);
      if (Number.isFinite(startMs) && Number.isFinite(closeMs) && closeMs > startMs) {
        errors.push('Registration Closing Time cannot be after Match Start Time.');
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function canPlayerRegisterForTournament(params: {
  tournament: PlayerCreatedTournament;
  accessCodeHashUsed?: string | null;
  invitation?: PlayerTournamentInvitation | null;
  confirmedCountOverride?: number;
}): { allowed: boolean; reason?: string } {
  const { tournament, accessCodeHashUsed, invitation, confirmedCountOverride } = params;
  if (!tournament.published || !['Published', 'Live'].includes(tournament.status)) {
    return { allowed: false, reason: 'This tournament is not open for registration.' };
  }
  const confirmed = Number(confirmedCountOverride ?? tournament.confirmedCount ?? 0);
  if (confirmed >= Number(tournament.maxParticipants || 0)) {
    return { allowed: false, reason: 'All slots for this tournament are already filled.' };
  }
  if (tournament.registrationCloseTime) {
    const closeMs = Date.parse(tournament.registrationCloseTime);
    if (Number.isFinite(closeMs) && Date.now() > closeMs) {
      return { allowed: false, reason: 'Registration window for this tournament has closed.' };
    }
  }
  if (tournament.visibility === 'Private') {
    const codeMatch = Boolean(
      accessCodeHashUsed &&
        tournament.privateAccessCodeHash &&
        accessCodeHashUsed === tournament.privateAccessCodeHash
    );
    const inviteMatch = Boolean(
      invitation &&
        invitation.tournamentId === tournament.id &&
        invitation.status !== 'Declined' &&
        invitation.status !== 'Cancelled'
    );
    if (!codeMatch && !inviteMatch) {
      return {
        allowed: false,
        reason: 'Valid Private Access Code or accepted tournament invitation is required.',
      };
    }
  }
  return { allowed: true };
}

export function buildOfficialPaymentForPlayerTournament(params: {
  paymentId: string;
  tournament: PlayerCreatedTournament;
  registrationId: string;
  payerUserId: string;
  payerIgn: string;
  teamName: string;
  paymentSettings: PaymentSettings;
  gatewayMethod: 'UPI' | 'QR Code';
  transactionRef: string;
  nowIso: string;
}): PlayerTournamentPayment {
  const officialUpi = String(params.paymentSettings?.upiId || '').trim() || 'booyaharena@upi';
  const cleanRef = String(params.transactionRef || '').trim().slice(0, 64);
  if (cleanRef.length < 6) {
    throw new Error('Transaction ID / UTR reference must be at least 6 characters.');
  }
  return {
    id: params.paymentId,
    tournamentId: params.tournament.id,
    tournamentTitle: params.tournament.title.slice(0, 80),
    creatorUserId: params.tournament.creatorUserId,
    registrationId: params.registrationId,
    payerUserId: params.payerUserId,
    payerIgn: (params.payerIgn || 'Player').slice(0, 48),
    teamName: (params.teamName || params.payerIgn || 'Team').slice(0, 48),
    amount: Math.max(0, Number(params.tournament.entryFee || 0)),
    officialUpiId: officialUpi.slice(0, 100),
    gatewayMethod: params.gatewayMethod === 'QR Code' ? 'QR Code' : 'UPI',
    transactionRef: cleanRef,
    status: 'Pending',
    adminNote: null,
    verifiedBy: null,
    verifiedAt: null,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

export function sanitizeTournamentFromRequest(params: {
  request: PlayerTournamentRequest;
  tournamentId: string;
  approvedBy: string;
  publishImmediately: boolean;
  overrides?: {
    entryFee?: number;
    prizePool?: number;
    firstPrize?: number;
    secondPrize?: number;
    perKillReward?: number;
  };
  nowIso: string;
}): PlayerCreatedTournament {
  const { request, tournamentId, approvedBy, publishImmediately, overrides, nowIso } = params;
  const entryFee =
    overrides?.entryFee !== undefined ? Math.max(0, Number(overrides.entryFee)) : Number(request.entryFee || 0);
  const entryType: 'Free' | 'Paid' = entryFee > 0 ? 'Paid' : 'Free';
  const prizePool =
    overrides?.prizePool !== undefined
      ? Math.max(0, Number(overrides.prizePool))
      : Number(request.prizePool || 0);
  const firstPrize =
    overrides?.firstPrize !== undefined
      ? Math.max(0, Number(overrides.firstPrize))
      : Number(request.firstPrize || 0);
  const secondPrize =
    overrides?.secondPrize !== undefined
      ? Math.max(0, Number(overrides.secondPrize))
      : Number(request.secondPrize || 0);
  const perKillReward =
    overrides?.perKillReward !== undefined
      ? Math.max(0, Number(overrides.perKillReward))
      : Number(request.perKillReward || 0);

  return {
    id: tournamentId,
    requestId: request.id,
    creatorUserId: request.creatorUserId,
    creatorIgn: request.creatorIgn || 'Creator',
    creatorFfUid: request.creatorFfUid || '',
    creatorBooyahId: request.creatorBooyahId || '',
    title: request.title.slice(0, 80),
    bannerUrl: request.bannerUrl || '/src/assets/images/hero_esports_arena_1795014632070.jpg',
    gameId: request.gameId || 'freefire',
    gameMode: request.gameMode || 'Battle Royale',
    teamMode: request.teamMode,
    matchFormat: request.matchFormat,
    customFormatLabel: request.customFormatLabel || '',
    maxParticipants: Number(request.maxParticipants || 16),
    confirmedCount: 0,
    pendingCount: 0,
    tournamentDate: request.tournamentDate || nowIso.slice(0, 10),
    startTime: request.startTime || nowIso,
    registrationCloseTime: request.registrationCloseTime || request.startTime || nowIso,
    entryType,
    entryFee,
    prizePool,
    firstPrize,
    secondPrize,
    perKillReward,
    description: (request.description || '').slice(0, 1500),
    rules: (request.rules || '').slice(0, 3000),
    visibility: request.visibility,
    privateAccessCodeHash: request.visibility === 'Private' ? request.privateAccessCodeHash || null : null,
    status: publishImmediately ? 'Published' : 'Approved',
    published: publishImmediately,
    approvedBy: approvedBy.slice(0, 160),
    approvedAt: nowIso,
    totalEntryCollected: 0,
    roomStatus: 'Unpublished',
    hasRoomCredentials: false,
    scheduledMatchTitle: `${request.title.slice(0, 50)} — Main Match`,
    scheduledMatchTime: request.startTime || nowIso,
    winnerSummary: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function summarizeRegistrationSlots(
  tournament: Pick<PlayerCreatedTournament, 'maxParticipants'>,
  registrations: PlayerTournamentRegistration[]
): {
  confirmedCount: number;
  pendingCount: number;
  cancelledCount: number;
  availableSlots: number;
} {
  let confirmedCount = 0;
  let pendingCount = 0;
  let cancelledCount = 0;
  for (const reg of registrations) {
    if (reg.status === 'Confirmed') confirmedCount += 1;
    else if (reg.status === 'Pending Payment') pendingCount += 1;
    else cancelledCount += 1;
  }
  const availableSlots = Math.max(0, Number(tournament.maxParticipants || 0) - confirmedCount);
  return { confirmedCount, pendingCount, cancelledCount, availableSlots };
}
