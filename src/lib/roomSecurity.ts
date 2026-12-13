import type { Registration, Tournament } from '../types';

export type RoomPublicationStatus = 'Unpublished' | 'Scheduled' | 'Published';

export function computeEffectiveRoomStatus(
  storedStatus: RoomPublicationStatus | undefined,
  roomPublishAt: string | null | undefined,
  hasCredentials: boolean,
  nowMs: number = Date.now()
): RoomPublicationStatus {
  if (!hasCredentials || storedStatus === 'Unpublished') {
    return 'Unpublished';
  }
  if (storedStatus === 'Scheduled') {
    if (roomPublishAt) {
      const pubMs = new Date(roomPublishAt).getTime();
      if (!Number.isNaN(pubMs) && nowMs < pubMs) {
        return 'Scheduled';
      }
      if (!Number.isNaN(pubMs) && nowMs >= pubMs) {
        return 'Published';
      }
    }
    return 'Scheduled';
  }
  if (roomPublishAt) {
    const pubMs = new Date(roomPublishAt).getTime();
    if (!Number.isNaN(pubMs) && nowMs < pubMs) {
      return 'Scheduled';
    }
  }
  return 'Published';
}

export function evaluateTournamentRoomEligibility(
  tournament: Pick<Tournament, 'status' | 'entryType'>,
  reg: Registration | undefined | null
): { eligible: boolean; reason: string } {
  if (!reg) {
    return {
      eligible: false,
      reason: 'Room Details are restricted to Confirmed squad holders for this tournament.',
    };
  }
  if (tournament.status === 'Cancelled' || reg.status === 'Cancelled') {
    return {
      eligible: false,
      reason: 'Room Details are unavailable because this booking or tournament was Cancelled.',
    };
  }
  if (reg.status === 'Waitlisted') {
    return {
      eligible: false,
      reason: 'Room Details are locked for Waitlisted entries until your slot is confirmed.',
    };
  }
  if (reg.status === 'Pending Payment' || reg.status === 'Pending Verification') {
    return {
      eligible: false,
      reason: 'Room Details are locked while your squad verification and payment review are Pending.',
    };
  }
  if (reg.status !== 'Confirmed') {
    return {
      eligible: false,
      reason: 'Access denied: Only Confirmed slot holders can view Room Details.',
    };
  }
  if (reg.playerVerificationStatus && reg.playerVerificationStatus !== 'VERIFIED') {
    return {
      eligible: false,
      reason: 'Room Details are locked until squad player verification is completed by Admin.',
    };
  }
  if (reg.teamApproved === false) {
    return {
      eligible: false,
      reason: 'Room Details are locked until Admin completes final Team Approval.',
    };
  }
  if (reg.paymentStatus === 'Rejected' || reg.paymentStatus === 'Refunded') {
    return {
      eligible: false,
      reason: `Access denied: Payment status is ${reg.paymentStatus}.`,
    };
  }
  const isPaidOk =
    tournament.entryType === 'Free'
      ? reg.paymentStatus === 'Free' || reg.paymentStatus === 'Verified'
      : reg.paymentStatus === 'Verified';
  if (!isPaidOk) {
    return {
      eligible: false,
      reason: 'Room Details are locked until Admin approves and verifies your booking payment.',
    };
  }
  return { eligible: true, reason: 'Confirmed & Approved slot holder' };
}

export function evaluateTournamentRoomRelease(
  tournament: Pick<Tournament, 'status' | 'roomStatus' | 'roomPublishAt' | 'roomUnlockAtMs' | 'hasCredentialsSet'>,
  credsPresent: boolean,
  nowMs: number = Date.now()
): { released: boolean; reason: string; statusCode?: number; effectiveStatus: RoomPublicationStatus } {
  const effectiveStatus = computeEffectiveRoomStatus(
    tournament.roomStatus,
    tournament.roomPublishAt,
    credsPresent,
    nowMs
  );
  if (tournament.status === 'Cancelled') {
    return {
      released: false,
      reason: 'This tournament has been cancelled by Admin.',
      statusCode: 400,
      effectiveStatus,
    };
  }
  if (tournament.status === 'Completed') {
    return {
      released: false,
      reason: 'Tournament has concluded; Room Details are closed.',
      statusCode: 403,
      effectiveStatus,
    };
  }
  if (!credsPresent) {
    return {
      released: false,
      reason: 'Admin has not published the Room ID & Password yet.',
      statusCode: 404,
      effectiveStatus: 'Unpublished',
    };
  }
  if (tournament.roomStatus === 'Unpublished') {
    return {
      released: false,
      reason: 'Room ID & Password are currently unpublished by Admin.',
      statusCode: 403,
      effectiveStatus: 'Unpublished',
    };
  }
  const publishMs =
    typeof tournament.roomUnlockAtMs === 'number' && Number.isFinite(tournament.roomUnlockAtMs)
      ? tournament.roomUnlockAtMs
      : tournament.roomPublishAt
      ? new Date(tournament.roomPublishAt).getTime()
      : null;

  if (publishMs !== null && !Number.isNaN(publishMs) && nowMs < publishMs) {
    const label = new Date(publishMs).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      released: false,
      reason: `Room credentials locked until scheduled release time (${label}).`,
      statusCode: 403,
      effectiveStatus: 'Scheduled',
    };
  }

  return {
    released: true,
    reason: 'Published by Admin',
    effectiveStatus: 'Published',
  };
}
