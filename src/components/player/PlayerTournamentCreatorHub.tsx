import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  FileText,
  Filter,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Plus,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  Unlock,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, extractReadableErrorMessage, formatDateTime, formatINR } from '../../lib/api';
import { unlockPrivatePlayerTournamentByCode } from '../../lib/firestoreStore';
import { hashPrivateAccessCode } from '../../lib/playerTournamentEngine';
import { UpiQrMatrix } from '../SquadRegistrationModal';
import type {
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerTournamentInvitation,
  PlayerTournamentMatchFormat,
  PlayerTournamentMemberInput,
  PlayerTournamentPayment,
  PlayerTournamentRegistration,
  PlayerTournamentRequest,
  PlayerTournamentResult,
  PlayerTournamentStandingRow,
  PlayerTournamentTeamMode,
  PlayerTournamentVisibility,
  SupportSettings,
  Team,
  User,
} from '../../types';

export type CreatorHubSection =
  | 'create'
  | 'my_created'
  | 'discover'
  | 'private'
  | 'invitations'
  | 'matches'
  | 'results'
  | 'payments'
  | 'history'
  | 'creator_dashboard'
  | 'help';

interface PlayerTournamentCreatorHubProps {
  user: User;
  teams: Team[];
  requests: PlayerTournamentRequest[];
  tournaments: PlayerCreatedTournament[];
  registrations: PlayerTournamentRegistration[];
  invitations: PlayerTournamentInvitation[];
  payments: PlayerTournamentPayment[];
  results: PlayerTournamentResult[];
  paymentSettings?: PaymentSettings;
  supportSettings?: SupportSettings;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}

const HUB_SECTIONS: Array<{ id: CreatorHubSection; label: string; shortLabel: string }> = [
  { id: 'create', label: '1. Create Tournament', shortLabel: 'Create' },
  { id: 'my_created', label: '2. My Created Tournaments', shortLabel: 'My Created' },
  { id: 'discover', label: '3. Discover Tournaments', shortLabel: 'Discover' },
  { id: 'private', label: '4. Private Tournaments', shortLabel: 'Private' },
  { id: 'invitations', label: '5. Team Invitations', shortLabel: 'Invitations' },
  { id: 'matches', label: '6. Match Management', shortLabel: 'Matches' },
  { id: 'results', label: '7. Tournament Results', shortLabel: 'Results' },
  { id: 'payments', label: '8. Payment Records', shortLabel: 'Payments' },
  { id: 'history', label: '9. Tournament History', shortLabel: 'History' },
  { id: 'creator_dashboard', label: '10. Creator Dashboard', shortLabel: 'Analytics' },
  { id: 'help', label: '11. Help & Support', shortLabel: 'Help' },
];

const BANNER_PRESETS = [
  { label: 'Esports Arena Stage', url: '/src/assets/images/hero_esports_arena_1795014632070.jpg' },
  { label: 'Bermuda Tactical', url: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg' },
  { label: 'Championship Trophy', url: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg' },
];

const DEFAULT_START_ISO = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
const DEFAULT_CLOSE_ISO = () => new Date(Date.now() + 22 * 60 * 60 * 1000).toISOString().slice(0, 16);

function statusPillClass(status: string): string {
  switch (status) {
    case 'Published':
    case 'Confirmed':
    case 'Verified':
    case 'Accepted':
    case 'Distributed':
    case 'Free':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'Approved':
    case 'Live':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'Pending':
    case 'Pending Payment':
    case 'Pending Admin Payout':
      return 'bg-amber-500/10 text-amber-200 border-amber-500/30';
    case 'Changes Requested':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
    case 'Rejected':
    case 'Failed':
    case 'Cancelled':
    case 'Declined':
      return 'bg-red-500/15 text-red-300 border-red-500/40';
    default:
      return 'bg-white/10 text-slate-300 border-white/15';
  }
}

export function PlayerTournamentCreatorHub({
  user,
  teams,
  requests,
  tournaments,
  registrations,
  invitations,
  payments,
  results,
  paymentSettings,
  supportSettings,
  onNotice,
  onError,
}: PlayerTournamentCreatorHubProps) {
  const playerUid = user.uid || user.firebaseUid || user.id;
  const [section, setSection] = useState<CreatorHubSection>('discover');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const reportSuccess = (msg: string) => {
    setLocalErr(null);
    setLocalMsg(msg);
    onNotice?.(msg);
  };
  const reportFailure = (err: unknown, fallback: string) => {
    const msg = extractReadableErrorMessage(err, fallback);
    setLocalMsg(null);
    setLocalErr(msg);
    onError?.(msg);
  };

  // --- CREATE / EDIT REQUEST FORM STATE ---
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [requestMode, setRequestMode] = useState<'create' | 'update'>('create');
  const [targetTournamentId, setTargetTournamentId] = useState<string | null>(null);
  const [formStep, setFormStep] = useState<1 | 2 | 3 | 4>(1);
  const [title, setTitle] = useState('');
  const [bannerUrl, setBannerUrl] = useState(BANNER_PRESETS[0].url);
  const [gameMode, setGameMode] = useState('Battle Royale · Bermuda');
  const [teamMode, setTeamMode] = useState<PlayerTournamentTeamMode>('Squad');
  const [matchFormat, setMatchFormat] = useState<PlayerTournamentMatchFormat>('4v4');
  const [customFormatLabel, setCustomFormatLabel] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('16');
  const [tournamentDate, setTournamentDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [startLocal, setStartLocal] = useState(DEFAULT_START_ISO);
  const [closeLocal, setCloseLocal] = useState(DEFAULT_CLOSE_ISO);
  const [entryType, setEntryType] = useState<'Free' | 'Paid'>('Free');
  const [entryFee, setEntryFee] = useState('50');
  const [prizePool, setPrizePool] = useState('1000');
  const [firstPrize, setFirstPrize] = useState('700');
  const [secondPrize, setSecondPrize] = useState('300');
  const [perKillReward, setPerKillReward] = useState('10');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('1. Fair play strictly enforced.\n2. No emulators or hacks.\n3. Join room 10 minutes before start.');
  const [visibility, setVisibility] = useState<PlayerTournamentVisibility>('Public');
  const [privateAccessCode, setPrivateAccessCode] = useState('');
  const [invitedText, setInvitedText] = useState('');

  // --- DISCOVER & REGISTER MODAL ---
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [discoverFormat, setDiscoverFormat] = useState<string>('ALL');
  const [discoverEntry, setDiscoverEntry] = useState<'ALL' | 'Free' | 'Paid'>('ALL');
  const [registerModalTour, setRegisterModalTour] = useState<PlayerCreatedTournament | null>(null);
  const [registerInviteId, setRegisterInviteId] = useState<string | null>(null);
  const [registerCodeInput, setRegisterCodeInput] = useState('');
  const [regTeamName, setRegTeamName] = useState(user.ign || '');
  const [regMembers, setRegMembers] = useState<PlayerTournamentMemberInput[]>([
    { ign: user.ign || '', ffUid: user.ffUid || '', role: 'Leader' },
  ]);
  const [regGatewayMethod, setRegGatewayMethod] = useState<'UPI' | 'QR Code'>('UPI');
  const [regTxRef, setRegTxRef] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // --- PRIVATE ACCESS CODE UNLOCK ---
  const [privateCodeSearch, setPrivateCodeSearch] = useState('');
  const [unlockedPrivateTours, setUnlockedPrivateTours] = useState<
    Record<string, { tournament: PlayerCreatedTournament; code: string }>
  >({});

  // --- MY CREATED DETAILS EXPAND ---
  const [expandedMyTourId, setExpandedMyTourId] = useState<string | null>(null);
  const [cancelReasonByTour, setCancelReasonByTour] = useState<Record<string, string>>({});

  // --- TEAM & INVITATIONS ---
  const [inviteType, setInviteType] = useState<'tournament' | 'team'>('team');
  const [inviteTourId, setInviteTourId] = useState('');
  const [inviteTeamName, setInviteTeamName] = useState(teams[0]?.name || '');
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<'Leader' | 'Member' | 'Player'>('Member');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteStatusFilter, setInviteStatusFilter] = useState<'ALL' | 'Pending' | 'Accepted' | 'Declined' | 'Cancelled'>('ALL');

  // --- MATCH MANAGEMENT (CREATOR ROOM & PARTICIPANT CREDENTIALS) ---
  const [roomDrafts, setRoomDrafts] = useState<
    Record<string, { roomId: string; roomPassword: string; scheduledMatchTitle: string; scheduledMatchTime: string; status: 'Published' | 'Live' }>
  >({});
  const [fetchedRooms, setFetchedRooms] = useState<Record<string, { roomId: string | null; roomPassword: string | null }>>({});

  // --- RESULTS DECLARATION ---
  const [resTourId, setResTourId] = useState('');
  const [resFirstTeam, setResFirstTeam] = useState('');
  const [resFirstIgn, setResFirstIgn] = useState('');
  const [resSecondTeam, setResSecondTeam] = useState('');
  const [resSecondIgn, setResSecondIgn] = useState('');
  const [resMvpIgn, setResMvpIgn] = useState('');
  const [resNotes, setResNotes] = useState('');
  const [resRows, setResRows] = useState<PlayerTournamentStandingRow[]>([]);

  // Derived data sets
  const myCreatedTournaments = useMemo(
    () => tournaments.filter((t) => t.creatorUserId === playerUid),
    [tournaments, playerUid]
  );

  const myRegistrationsByTourId = useMemo(() => {
    const map = new Map<string, PlayerTournamentRegistration>();
    for (const r of registrations) {
      if (r.userId === playerUid && r.status !== 'Cancelled') {
        map.set(r.tournamentId, r);
      }
    }
    return map;
  }, [registrations, playerUid]);

  const receivedInvitations = useMemo(() => {
    const idents = new Set([user.ffUid, user.booyahId, user.ign].filter(Boolean));
    return invitations.filter(
      (inv) =>
        inv.inviteeUserId === playerUid ||
        (inv.inviteeIdentifier && idents.has(inv.inviteeIdentifier))
    );
  }, [invitations, user, playerUid]);

  const sentInvitations = useMemo(
    () => invitations.filter((inv) => inv.senderUserId === playerUid || inv.creatorUserId === playerUid),
    [invitations, playerUid]
  );

  const publicDiscoverTournaments = useMemo(() => {
    return tournaments.filter((t) => {
      if (!t.published || t.visibility !== 'Public') return false;
      if (t.status !== 'Published' && t.status !== 'Live') return false;
      if (discoverFormat !== 'ALL' && t.matchFormat !== discoverFormat) return false;
      if (discoverEntry !== 'ALL' && t.entryType !== discoverEntry) return false;
      if (discoverSearch.trim()) {
        const q = discoverSearch.trim().toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.creatorIgn.toLowerCase().includes(q) ||
          t.gameMode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tournaments, discoverFormat, discoverEntry, discoverSearch]);

  const accessiblePrivateTournaments = useMemo(() => {
    const invitedTourIds = new Set(
      receivedInvitations
        .filter((i) => i.tournamentId && i.status !== 'Declined' && i.status !== 'Cancelled')
        .map((i) => String(i.tournamentId))
    );
    const mergedMap = new Map<string, PlayerCreatedTournament>();
    for (const entry of Object.values(unlockedPrivateTours)) {
      if (entry.tournament && entry.tournament.status !== 'Cancelled') {
        mergedMap.set(entry.tournament.id, entry.tournament);
      }
    }
    for (const t of tournaments) {
      if (t.visibility !== 'Private' || t.status === 'Cancelled') continue;
      const isCreator = t.creatorUserId === playerUid;
      const isReg = myRegistrationsByTourId.has(t.id);
      const isInvited = invitedTourIds.has(t.id);
      const isUnlocked = Boolean(unlockedPrivateTours[t.id]);
      if (isCreator || isReg || isInvited || isUnlocked) {
        mergedMap.set(t.id, t);
      }
    }
    return Array.from(mergedMap.values());
  }, [tournaments, playerUid, myRegistrationsByTourId, receivedInvitations, unlockedPrivateTours]);

  const historyTournaments = useMemo(() => {
    return tournaments.filter(
      (t) =>
        (t.status === 'Completed' || t.status === 'Cancelled') &&
        (t.creatorUserId === playerUid || myRegistrationsByTourId.has(t.id))
    );
  }, [tournaments, playerUid, myRegistrationsByTourId]);

  const analytics = useMemo(() => {
    const pendingReqs = requests.filter((r) => r.status === 'Pending' || r.status === 'Changes Requested').length;
    const liveOrPublished = myCreatedTournaments.filter((t) => t.status === 'Published' || t.status === 'Live').length;
    const totalParticipants = myCreatedTournaments.reduce((s, t) => s + Number(t.confirmedCount || 0), 0);
    const totalCollected = myCreatedTournaments.reduce((s, t) => s + Number(t.totalEntryCollected || 0), 0);
    const myResultsCount = results.filter((r) => r.creatorUserId === playerUid).length;
    return { pendingReqs, liveOrPublished, totalParticipants, totalCollected, myResultsCount };
  }, [requests, myCreatedTournaments, results, playerUid]);

  const resetForm = () => {
    setEditingRequestId(null);
    setRequestMode('create');
    setTargetTournamentId(null);
    setFormStep(1);
    setTitle('');
    setBannerUrl(BANNER_PRESETS[0].url);
    setGameMode('Battle Royale · Bermuda');
    setTeamMode('Squad');
    setMatchFormat('4v4');
    setCustomFormatLabel('');
    setMaxParticipants('16');
    setEntryType('Free');
    setEntryFee('50');
    setPrizePool('1000');
    setFirstPrize('700');
    setSecondPrize('300');
    setPerKillReward('10');
    setDescription('');
    setVisibility('Public');
    setPrivateAccessCode('');
    setInvitedText('');
  };

  const prefillEditFromRequest = (req: PlayerTournamentRequest) => {
    setEditingRequestId(req.id);
    setRequestMode('create');
    setTargetTournamentId(req.targetTournamentId || null);
    setFormStep(1);
    setTitle(req.title);
    setBannerUrl(req.bannerUrl || BANNER_PRESETS[0].url);
    setGameMode(req.gameMode || 'Battle Royale · Bermuda');
    setTeamMode(req.teamMode);
    setMatchFormat(req.matchFormat);
    setCustomFormatLabel(req.customFormatLabel || '');
    setMaxParticipants(String(req.maxParticipants || 16));
    setTournamentDate(req.tournamentDate || new Date().toISOString().slice(0, 10));
    setStartLocal(req.startTime ? req.startTime.slice(0, 16) : DEFAULT_START_ISO());
    setCloseLocal(req.registrationCloseTime ? req.registrationCloseTime.slice(0, 16) : DEFAULT_CLOSE_ISO());
    setEntryType(req.entryType);
    setEntryFee(String(req.entryFee || 0));
    setPrizePool(String(req.prizePool || 0));
    setFirstPrize(String(req.firstPrize || 0));
    setSecondPrize(String(req.secondPrize || 0));
    setPerKillReward(String(req.perKillReward || 0));
    setDescription(req.description || '');
    setRules(req.rules || '');
    setVisibility(req.visibility);
    setPrivateAccessCode(req.privateAccessCode || '');
    setInvitedText((req.invitedIdentifiers || []).join(', '));
    setSection('create');
  };

  const prefillUpdateRequestFromTour = (tour: PlayerCreatedTournament) => {
    setEditingRequestId(null);
    setRequestMode('update');
    setTargetTournamentId(tour.id);
    setFormStep(1);
    setTitle(tour.title);
    setBannerUrl(tour.bannerUrl || BANNER_PRESETS[0].url);
    setGameMode(tour.gameMode || 'Battle Royale · Bermuda');
    setTeamMode(tour.teamMode);
    setMatchFormat(tour.matchFormat);
    setCustomFormatLabel(tour.customFormatLabel || '');
    setMaxParticipants(String(tour.maxParticipants || 16));
    setTournamentDate(tour.tournamentDate || new Date().toISOString().slice(0, 10));
    setStartLocal(tour.startTime ? tour.startTime.slice(0, 16) : DEFAULT_START_ISO());
    setCloseLocal(tour.registrationCloseTime ? tour.registrationCloseTime.slice(0, 16) : DEFAULT_CLOSE_ISO());
    setEntryType(tour.entryType);
    setEntryFee(String(tour.entryFee || 0));
    setPrizePool(String(tour.prizePool || 0));
    setFirstPrize(String(tour.firstPrize || 0));
    setSecondPrize(String(tour.secondPrize || 0));
    setPerKillReward(String(tour.perKillReward || 0));
    setDescription(tour.description || '');
    setRules(tour.rules || '');
    setVisibility(tour.visibility);
    setPrivateAccessCode('');
    setInvitedText('');
    setSection('create');
  };

  const handleSubmitTournamentRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('submit_request');
    setLocalErr(null);
    setLocalMsg(null);
    try {
      const startIso = new Date(startLocal).toISOString();
      const closeIso = new Date(closeLocal).toISOString();
      const invitedIdentifiers = invitedText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 25);

      const payload = {
        requestType: editingRequestId ? 'create' : requestMode,
        targetTournamentId,
        title: title.trim(),
        bannerUrl: bannerUrl.trim() || BANNER_PRESETS[0].url,
        gameId: 'freefire',
        gameMode: gameMode.trim() || 'Battle Royale',
        teamMode,
        matchFormat,
        customFormatLabel: customFormatLabel.trim(),
        maxParticipants: Number(maxParticipants || 16),
        tournamentDate,
        startTime: startIso,
        registrationCloseTime: closeIso,
        entryType,
        entryFee: entryType === 'Paid' ? Number(entryFee || 0) : 0,
        prizePool: Number(prizePool || 0),
        firstPrize: Number(firstPrize || 0),
        secondPrize: Number(secondPrize || 0),
        perKillReward: Number(perKillReward || 0),
        description: description.trim(),
        rules: rules.trim(),
        visibility,
        privateAccessCode: visibility === 'Private' ? privateAccessCode.trim() : '',
        invitedIdentifiers,
      };

      if (editingRequestId) {
        await apiFetch(`/api/player-tournaments/requests/${encodeURIComponent(editingRequestId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        reportSuccess('Tournament request updated and re-submitted for Admin approval.');
      } else {
        await apiFetch('/api/player-tournaments/requests', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        reportSuccess(
          requestMode === 'update'
            ? 'Tournament Update Request sent to BOOYAH ARENA Admin for approval.'
            : 'Tournament Creation Request submitted! Status: Pending Admin Approval.'
        );
      }
      resetForm();
      setSection('my_created');
    } catch (err) {
      reportFailure(err, 'Failed to submit tournament request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestCancelTournament = async (tour: PlayerCreatedTournament) => {
    setBusyKey(`cancel_req_${tour.id}`);
    try {
      await apiFetch('/api/player-tournaments/requests', {
        method: 'POST',
        body: JSON.stringify({
          requestType: 'cancel',
          targetTournamentId: tour.id,
          title: tour.title,
          gameId: tour.gameId || 'freefire',
          gameMode: tour.gameMode || 'Battle Royale',
          teamMode: tour.teamMode,
          matchFormat: tour.matchFormat,
          customFormatLabel: tour.customFormatLabel || '',
          maxParticipants: tour.maxParticipants,
          tournamentDate: tour.tournamentDate,
          startTime: tour.startTime,
          registrationCloseTime: tour.registrationCloseTime,
          entryType: tour.entryType,
          entryFee: Number(tour.entryFee || 0),
          prizePool: Number(tour.prizePool || 0),
          firstPrize: Number(tour.firstPrize || 0),
          secondPrize: Number(tour.secondPrize || 0),
          perKillReward: Number(tour.perKillReward || 0),
          visibility: tour.visibility,
          description: cancelReasonByTour[tour.id] || 'Creator requested tournament cancellation.',
        }),
      });
      reportSuccess(`Cancel request submitted to Admin for "${tour.title}".`);
    } catch (err) {
      reportFailure(err, 'Could not submit cancel request.');
    } finally {
      setBusyKey(null);
    }
  };

  const openRegisterModal = (
    tour: PlayerCreatedTournament,
    options?: { invitationId?: string | null; code?: string }
  ) => {
    const slotsNeeded =
      tour.teamMode === 'Solo' || tour.matchFormat === '1v1'
        ? 1
        : tour.teamMode === 'Duo' || tour.matchFormat === '2v2'
        ? 2
        : 4;
    const defaultMembers: PlayerTournamentMemberInput[] = Array.from({ length: slotsNeeded }, (_, idx) =>
      idx === 0
        ? { ign: user.ign || '', ffUid: user.ffUid || '', role: 'Leader' }
        : { ign: '', ffUid: '', role: 'Member' }
    );
    setRegTeamName(tour.teamMode === 'Solo' ? user.ign || '' : teams[0]?.name || `${user.ign || 'Squad'} Pro`);
    setRegMembers(defaultMembers);
    setRegisterInviteId(options?.invitationId || null);
    setRegisterCodeInput(options?.code || unlockedPrivateTours[tour.id]?.code || '');
    setRegTxRef('');
    setRegGatewayMethod('UPI');
    setRegisterModalTour(tour);
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerModalTour) return;
    setBusyKey(`reg_${registerModalTour.id}`);
    try {
      await apiFetch(`/api/player-tournaments/${encodeURIComponent(registerModalTour.id)}/register`, {
        method: 'POST',
        body: JSON.stringify({
          teamName: regTeamName.trim(),
          members: regMembers.filter((m) => m.ign.trim() || m.ffUid.trim()),
          accessCode: registerCodeInput.trim(),
          invitationId: registerInviteId,
          gatewayMethod: regGatewayMethod,
          transactionRef: regTxRef.trim(),
        }),
      });
      reportSuccess(
        registerModalTour.entryType === 'Free'
          ? `Successfully registered for "${registerModalTour.title}"! Your slot is Confirmed.`
          : `Registration & Official UPI Reference submitted for "${registerModalTour.title}". Status: Pending Admin Verification.`
      );
      setRegisterModalTour(null);
    } catch (err) {
      reportFailure(err, 'Registration failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelMyRegistration = async (regId: string) => {
    setBusyKey(`cancel_reg_${regId}`);
    try {
      await apiFetch(`/api/player-tournaments/registrations/${encodeURIComponent(regId)}`, {
        method: 'DELETE',
      });
      reportSuccess('Your tournament registration has been cancelled.');
    } catch (err) {
      reportFailure(err, 'Could not cancel registration.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlockPrivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawInput = privateCodeSearch.trim();
    if (!rawInput) return;
    setBusyKey('unlock_private');
    try {
      const codeHash = await hashPrivateAccessCode(rawInput);
      const localMatch = tournaments.find(
        (t) =>
          t.visibility === 'Private' &&
          t.published &&
          t.status !== 'Cancelled' &&
          t.privateAccessCodeHash === codeHash
      );
      const matchedTour = localMatch || (await unlockPrivatePlayerTournamentByCode(codeHash));
      if (!matchedTour) {
        reportFailure(new Error('No active Private Tournament matches that Access Code.'), 'Invalid Private Access Code.');
      } else {
        setUnlockedPrivateTours((prev) => ({
          ...prev,
          [matchedTour.id]: { tournament: matchedTour, code: rawInput },
        }));
        reportSuccess(`Unlocked Private Tournament "${matchedTour.title}"! You can register directly below.`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteIdentifier.trim()) return;
    setBusyKey('send_invite');
    try {
      const tour = myCreatedTournaments.find((t) => t.id === inviteTourId) || null;
      await apiFetch('/api/player-tournaments/invitations', {
        method: 'POST',
        body: JSON.stringify({
          inviteType,
          tournamentId: tour?.id || (inviteTourId || null),
          tournamentTitle: tour?.title || null,
          creatorUserId: tour?.creatorUserId || playerUid,
          teamName: inviteTeamName.trim() || null,
          inviteeIdentifier: inviteIdentifier.trim(),
          role: inviteRole,
          message: inviteMessage.trim(),
        }),
      });
      setInviteIdentifier('');
      setInviteMessage('');
      reportSuccess('Invitation dispatched in real time.');
    } catch (err) {
      reportFailure(err, 'Could not send invitation.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRespondInvite = async (invId: string, status: 'Accepted' | 'Declined' | 'Cancelled') => {
    setBusyKey(`inv_${invId}`);
    try {
      await apiFetch(`/api/player-tournaments/invitations/${encodeURIComponent(invId)}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      reportSuccess(`Invitation marked as ${status}.`);
    } catch (err) {
      reportFailure(err, 'Failed to update invitation.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveMatchRoom = async (tour: PlayerCreatedTournament) => {
    const draft = roomDrafts[tour.id] || {
      roomId: '',
      roomPassword: '',
      scheduledMatchTitle: tour.scheduledMatchTitle || `${tour.title} Match`,
      scheduledMatchTime: (tour.scheduledMatchTime || tour.startTime || '').slice(0, 16),
      status: tour.status === 'Live' ? ('Live' as const) : ('Published' as const),
    };
    setBusyKey(`room_${tour.id}`);
    try {
      await apiFetch(`/api/player-tournaments/${encodeURIComponent(tour.id)}/room`, {
        method: 'POST',
        body: JSON.stringify({
          roomId: draft.roomId.trim(),
          roomPassword: draft.roomPassword.trim(),
          scheduledMatchTitle: draft.scheduledMatchTitle,
          scheduledMatchTime: draft.scheduledMatchTime ? new Date(draft.scheduledMatchTime).toISOString() : tour.startTime,
          status: draft.status,
          publish: Boolean(draft.roomId.trim() && draft.roomPassword.trim()),
        }),
      });
      reportSuccess(`Match schedule & room credentials updated for "${tour.title}".`);
    } catch (err) {
      reportFailure(err, 'Could not update match room.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleFetchParticipantRoom = async (tourId: string) => {
    setBusyKey(`fetch_room_${tourId}`);
    try {
      const res = await apiFetch<{ roomId: string | null; roomPassword: string | null }>(
        `/api/player-tournaments/${encodeURIComponent(tourId)}/room`
      );
      setFetchedRooms((prev) => ({
        ...prev,
        [tourId]: { roomId: res.roomId, roomPassword: res.roomPassword },
      }));
    } catch (err) {
      reportFailure(err, 'Room credentials not unlocked yet.');
    } finally {
      setBusyKey(null);
    }
  };

  const selectResultTournament = (tid: string) => {
    setResTourId(tid);
    const confirmed = registrations.filter((r) => r.tournamentId === tid && r.status === 'Confirmed');
    setResRows(
      confirmed.map((r, i) => ({
        rank: i + 1,
        teamName: r.teamName,
        ign: r.playerIgn,
        ffUid: r.playerFfUid,
        kills: 0,
        points: Math.max(0, 20 - i * 3),
        prizeAmount: 0,
      }))
    );
    if (confirmed[0]) {
      setResFirstTeam(confirmed[0].teamName);
      setResFirstIgn(confirmed[0].playerIgn);
    }
    if (confirmed[1]) {
      setResSecondTeam(confirmed[1].teamName);
      setResSecondIgn(confirmed[1].playerIgn);
    }
  };

  const handlePublishResults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTourId) return;
    setBusyKey(`res_${resTourId}`);
    try {
      await apiFetch(`/api/player-tournaments/${encodeURIComponent(resTourId)}/results`, {
        method: 'POST',
        body: JSON.stringify({
          firstPlaceTeam: resFirstTeam.trim(),
          firstPlaceIgn: resFirstIgn.trim() || resFirstTeam.trim(),
          secondPlaceTeam: resSecondTeam.trim(),
          secondPlaceIgn: resSecondIgn.trim() || resSecondTeam.trim(),
          mvpIgn: resMvpIgn.trim(),
          notes: resNotes.trim(),
          standings: resRows,
          totalPrizeDistributed: resRows.reduce((s, r) => s + Number(r.prizeAmount || 0), 0),
        }),
      });
      reportSuccess('Tournament Winners & Leaderboard published! Prize payout queued for Official Admin Settlement.');
    } catch (err) {
      reportFailure(err, 'Could not publish tournament results.');
    } finally {
      setBusyKey(null);
    }
  };

  const officialUpi = paymentSettings?.upiId || 'booyaharena@upi';

  return (
    <div className="space-y-6">
      {/* Creator Hub Header — Esports Red, Black & Gold Theme */}
      <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-[#0D1017] via-[#120A0C] to-[#06070B] p-5 sm:p-6 shadow-xl shadow-red-950/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-red-600/30 to-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  🏆 Create Your Own Tournament
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-red-600/20 text-red-300 border border-red-500/40">
                  Player Hosted Ecosystem
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-2xl">
                Design custom Public or Private tournaments, build teams, manage rooms, and publish standings — backed by BOOYAH ARENA Admin Approval &amp; Official Platform UPI Security.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('create')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white hover:brightness-110 transition-all shadow-md"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Tournament</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('my_created')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>My Hosted ({myCreatedTournaments.length})</span>
            </button>
          </div>
        </div>

        {/* 11-Section Responsive Sub-Navigation */}
        <div className="mt-5 pt-4 border-t border-white/[0.08] flex flex-wrap gap-1.5">
          {HUB_SECTIONS.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap border ${
                  active
                    ? 'bg-gradient-to-r from-red-600 to-red-500 text-white border-amber-400/60 shadow-sm'
                    : 'bg-[#06070B]/80 text-slate-300 border-white/10 hover:border-amber-500/40 hover:text-white'
                }`}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {localMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{localMsg}</span>
          </div>
          <button type="button" onClick={() => setLocalMsg(null)} className="text-emerald-300 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {localErr && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{localErr}</span>
          </div>
          <button type="button" onClick={() => setLocalErr(null)} className="text-red-300 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. CREATE TOURNAMENT                                                  */}
      {/* ===================================================================== */}
      {section === 'create' && (
        <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>
                  {editingRequestId
                    ? 'Revise & Resubmit Tournament Request'
                    : requestMode === 'update'
                    ? 'Request Update to Existing Tournament'
                    : 'Create New Player Tournament'}
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Every created tournament enters Pending Admin Review before publishing to players.
              </p>
            </div>
            {(editingRequestId || requestMode === 'update') && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/15 text-slate-300 hover:text-white"
              >
                Reset to New Tournament
              </button>
            )}
          </div>

          {/* Step Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { step: 1 as const, label: '1. Identity & Mode' },
              { step: 2 as const, label: '2. Format & Schedule' },
              { step: 3 as const, label: '3. Entry, Prizes & Rules' },
              { step: 4 as const, label: '4. Privacy, Invites & Submit' },
            ].map((s) => (
              <button
                key={s.step}
                type="button"
                onClick={() => setFormStep(s.step)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                  formStep === s.step
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitTournamentRequest} className="space-y-5">
            {formStep === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Tournament Name *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={80}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Sunday Clash Cup 4v4"
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Game Mode *</label>
                  <input
                    type="text"
                    required
                    value={gameMode}
                    onChange={(e) => setGameMode(e.target.value)}
                    placeholder="Battle Royale · Bermuda / Clash Squad"
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">Tournament Banner / Image</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {BANNER_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setBannerUrl(preset.url)}
                        className={`rounded-xl overflow-hidden border text-left transition-all ${
                          bannerUrl === preset.url
                            ? 'border-amber-400 ring-1 ring-amber-400/50'
                            : 'border-white/10 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img src={preset.url} alt={preset.label} className="w-full h-24 object-cover" />
                        <div className="px-2.5 py-1.5 bg-[#06070B] text-[11px] font-semibold text-white">
                          {preset.label}
                        </div>
                      </button>
                    ))}
                  </div>
                  <input
                    type="url"
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="Or paste custom banner image URL"
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-slate-200"
                  />
                </div>
              </div>
            )}

            {formStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Team Mode *</label>
                  <select
                    value={teamMode}
                    onChange={(e) => setTeamMode(e.target.value as PlayerTournamentTeamMode)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="Solo">Solo</option>
                    <option value="Duo">Duo</option>
                    <option value="Squad">Squad</option>
                    <option value="Custom Team">Custom Team</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Match Format *</label>
                  <select
                    value={matchFormat}
                    onChange={(e) => setMatchFormat(e.target.value as PlayerTournamentMatchFormat)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="1v1">1v1</option>
                    <option value="2v2">2v2</option>
                    <option value="4v4">4v4</option>
                    <option value="Custom">Custom Format</option>
                  </select>
                </div>
                {matchFormat === 'Custom' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Custom Format Label *</label>
                    <input
                      type="text"
                      required
                      value={customFormatLabel}
                      onChange={(e) => setCustomFormatLabel(e.target.value)}
                      placeholder="e.g., 6v6 / 3v3 Sniper Only"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Max Players / Teams *</label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={100}
                    value={maxParticipants}
                    onChange={(e) => setMaxParticipants(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Tournament Date *</label>
                  <input
                    type="date"
                    required
                    value={tournamentDate}
                    onChange={(e) => setTournamentDate(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Match Start Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Registration Closing Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={closeLocal}
                    onChange={(e) => setCloseLocal(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>
            )}

            {formStep === 3 && (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-300 shrink-0" />
                  <span>
                    All Paid Entry Fees are processed exclusively via BOOYAH ARENA&apos;s Official UPI/QR &amp; verified by Admin. Final prize/fee settings can also be reviewed by Admin before publish.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Entry Fee Type</label>
                    <select
                      value={entryType}
                      onChange={(e) => setEntryType(e.target.value as 'Free' | 'Paid')}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white"
                    >
                      <option value="Free">Free Entry</option>
                      <option value="Paid">Paid Entry (Official UPI/QR)</option>
                    </select>
                  </div>
                  {entryType === 'Paid' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">Entry Fee (INR ₹)</label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={entryFee}
                        onChange={(e) => setEntryFee(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Prize Pool (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={prizePool}
                      onChange={(e) => setPrizePool(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">1st Prize (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={firstPrize}
                      onChange={(e) => setFirstPrize(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">2nd Prize (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={secondPrize}
                      onChange={(e) => setSecondPrize(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Per-Kill Reward (INR ₹)</label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={perKillReward}
                      onChange={(e) => setPerKillReward(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Tournament Description</label>
                    <textarea
                      rows={4}
                      maxLength={1500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe match format, map rotation, and broadcast/room timing..."
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Tournament Rules</label>
                    <textarea
                      rows={4}
                      maxLength={3000}
                      value={rules}
                      onChange={(e) => setRules(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {formStep === 4 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setVisibility('Public')}
                    className={`rounded-xl border p-4 text-left transition-all ${
                      visibility === 'Public'
                        ? 'border-emerald-400/60 bg-emerald-500/10'
                        : 'border-white/10 bg-[#06070B]'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Unlock className="h-4 w-4 text-emerald-400" />
                      <span>Public Tournament</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Visible to all players in Discover Tournaments once approved and published by Admin.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('Private')}
                    className={`rounded-xl border p-4 text-left transition-all ${
                      visibility === 'Private'
                        ? 'border-amber-400/60 bg-amber-500/10'
                        : 'border-white/10 bg-[#06070B]'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Lock className="h-4 w-4 text-amber-400" />
                      <span>Private Tournament</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Hidden from public listing. Only invited players or players with your Private Access Code can join.
                    </p>
                  </button>
                </div>

                {visibility === 'Private' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-amber-500/30 bg-[#06070B] p-4">
                    <div>
                      <label className="block text-xs font-semibold text-amber-300 mb-1.5">
                        Private Access Code *
                      </label>
                      <input
                        type="text"
                        required={visibility === 'Private'}
                        minLength={4}
                        maxLength={32}
                        value={privateAccessCode}
                        onChange={(e) => setPrivateAccessCode(e.target.value)}
                        placeholder="e.g., BYH-VIP-2026"
                        className="w-full rounded-lg border border-amber-500/40 bg-[#0D1017] px-3 py-2 text-sm font-mono text-white"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Stored as a one-way SHA-256 hash on public tournament records so outsiders cannot inspect it.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Invite Players (IGN / FF UID / Booyah ID, comma-separated)
                      </label>
                      <textarea
                        rows={3}
                        value={invitedText}
                        onChange={(e) => setInvitedText(e.target.value)}
                        placeholder="BYH-123456, 2093847123, ProStriker"
                        className="w-full rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 text-xs text-slate-300 space-y-1">
                  <p className="font-bold text-white">Review Summary</p>
                  <p>
                    <span className="text-slate-400">Title:</span> {title || 'Untitled'} ·{' '}
                    <span className="text-slate-400">Format:</span> {teamMode} ({matchFormat === 'Custom' ? customFormatLabel : matchFormat}) ·{' '}
                    <span className="text-slate-400">Max Slots:</span> {maxParticipants}
                  </p>
                  <p>
                    <span className="text-slate-400">Entry:</span> {entryType === 'Paid' ? formatINR(Number(entryFee || 0)) : 'Free'} ·{' '}
                    <span className="text-slate-400">Prize Pool:</span> {formatINR(Number(prizePool || 0))} ·{' '}
                    <span className="text-slate-400">Visibility:</span> {visibility}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
              <div className="flex items-center gap-2">
                {formStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setFormStep((formStep - 1) as 1 | 2 | 3 | 4)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold border border-white/15 text-slate-200 hover:text-white"
                  >
                    Previous Step
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {formStep < 4 ? (
                  <button
                    type="button"
                    onClick={() => setFormStep((formStep + 1) as 1 | 2 | 3 | 4)}
                    className="px-5 py-2.5 rounded-lg text-xs font-bold bg-amber-500 text-[#06070B] hover:bg-amber-400"
                  >
                    Next Step
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={busyKey === 'submit_request'}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white hover:brightness-110 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {busyKey === 'submit_request'
                        ? 'Submitting...'
                        : editingRequestId
                        ? 'Update & Resubmit for Approval'
                        : 'Submit for Admin Approval'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 2. MY CREATED TOURNAMENTS                                             */}
      {/* ===================================================================== */}
      {section === 'my_created' && (
        <div className="space-y-6">
          {/* Approval Requests Queue */}
          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-amber-400" />
                <span>My Submitted Tournament Requests ({requests.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setSection('create')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600/20 text-red-200 border border-red-500/40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Request</span>
              </button>
            </div>
            {requests.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No tournament requests submitted yet. Create your first tournament to submit for Admin approval.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {requests.map((req) => (
                  <div key={req.id} className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{req.title}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          Type: {req.requestType.toUpperCase()} · {req.teamMode} ({req.matchFormat}) · {req.visibility} ·{' '}
                          {req.entryType === 'Paid' ? formatINR(req.entryFee) : 'Free'}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusPillClass(req.status)}`}>
                        {req.status}
                      </span>
                    </div>
                    {req.adminNote && (
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                        Admin Note: {req.adminNote}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>Submitted: {formatDateTime(req.createdAt)}</span>
                      {(req.status === 'Pending' || req.status === 'Changes Requested') && (
                        <button
                          type="button"
                          onClick={() => prefillEditFromRequest(req)}
                          className="inline-flex items-center gap-1 text-amber-300 font-semibold hover:underline"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit &amp; Resubmit</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Approved & Hosted Tournaments */}
          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Trophy className="h-4 w-4 text-red-400" />
              <span>My Approved &amp; Hosted Tournaments ({myCreatedTournaments.length})</span>
            </h3>
            {myCreatedTournaments.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                Once Admin approves a submitted request, your hosted tournament management console appears here.
              </p>
            ) : (
              <div className="space-y-4">
                {myCreatedTournaments.map((tour) => {
                  const tourRegs = registrations.filter((r) => r.tournamentId === tour.id);
                  const confirmedRegs = tourRegs.filter((r) => r.status === 'Confirmed');
                  const pendingRegs = tourRegs.filter((r) => r.status === 'Pending Payment');
                  const tourPays = payments.filter((p) => p.tournamentId === tour.id);
                  const availableSlots = Math.max(0, Number(tour.maxParticipants) - confirmedRegs.length);
                  const expanded = expandedMyTourId === tour.id;

                  return (
                    <div key={tour.id} className="rounded-xl border border-white/10 bg-[#06070B] overflow-hidden">
                      <div className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm sm:text-base font-bold text-white">{tour.title}</h4>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusPillClass(tour.status)}`}>
                              {tour.status}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono border border-white/15 text-slate-300">
                              {tour.visibility} · {tour.teamMode} {tour.matchFormat}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">
                            Starts: {formatDateTime(tour.startTime)} · Entry: {tour.entryType === 'Paid' ? formatINR(tour.entryFee) : 'Free'} · Prize Pool: {formatINR(tour.prizePool)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedMyTourId(expanded ? null : tour.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/15 text-white hover:bg-white/10"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{expanded ? 'Hide Management' : 'Manage Roster & Records'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => prefillUpdateRequestFromTour(tour)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/40 text-amber-200 hover:bg-amber-500/10"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Request Update</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSection('matches');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/10"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Room ID / Match</span>
                          </button>
                        </div>
                      </div>

                      {/* Slot & Collection Metrics Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 border-t border-white/[0.06] bg-[#0D1017]/60 divide-x divide-white/[0.06] text-center">
                        <div className="p-3">
                          <p className="text-[10px] uppercase text-slate-400">Confirmed Teams</p>
                          <p className="font-mono text-sm font-bold text-emerald-300">{confirmedRegs.length}</p>
                        </div>
                        <div className="p-3">
                          <p className="text-[10px] uppercase text-slate-400">Available Slots</p>
                          <p className="font-mono text-sm font-bold text-white">{availableSlots}</p>
                        </div>
                        <div className="p-3">
                          <p className="text-[10px] uppercase text-slate-400">Pending Payment</p>
                          <p className="font-mono text-sm font-bold text-amber-300">{pendingRegs.length}</p>
                        </div>
                        <div className="p-3">
                          <p className="text-[10px] uppercase text-slate-400">Verified Entry Pool</p>
                          <p className="font-mono text-sm font-bold text-amber-300">{formatINR(tour.totalEntryCollected)}</p>
                        </div>
                        <div className="p-3">
                          <p className="text-[10px] uppercase text-slate-400">Room Status</p>
                          <p className="font-mono text-sm font-bold text-slate-200">{tour.roomStatus}</p>
                        </div>
                      </div>

                      {expanded && (
                        <div className="p-4 sm:p-5 border-t border-white/[0.08] space-y-4">
                          {/* Registered Players & Confirmed Teams */}
                          <div>
                            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                              Registered Players &amp; Confirmed Teams ({tourRegs.length})
                            </h5>
                            {tourRegs.length === 0 ? (
                              <p className="text-xs text-slate-500">No teams have registered yet.</p>
                            ) : (
                              <div className="overflow-x-auto rounded-lg border border-white/10">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-[#0D1017] text-slate-400">
                                    <tr>
                                      <th className="px-3 py-2">Slot</th>
                                      <th className="px-3 py-2">Team / Leader</th>
                                      <th className="px-3 py-2">Members</th>
                                      <th className="px-3 py-2">Payment</th>
                                      <th className="px-3 py-2">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/[0.05]">
                                    {tourRegs.map((reg) => (
                                      <tr key={reg.id}>
                                        <td className="px-3 py-2 font-mono text-amber-300">
                                          {reg.slotNumber ? `#${reg.slotNumber}` : '—'}
                                        </td>
                                        <td className="px-3 py-2">
                                          <p className="font-semibold text-white">{reg.teamName}</p>
                                          <p className="text-[10px] text-slate-400">
                                            {reg.playerIgn} ({reg.playerFfUid || 'N/A'})
                                          </p>
                                        </td>
                                        <td className="px-3 py-2 text-slate-300">
                                          {(reg.members || []).map((m) => m.ign).filter(Boolean).join(', ') || reg.playerIgn}
                                        </td>
                                        <td className="px-3 py-2 font-mono">
                                          <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(reg.paymentStatus)}`}>
                                            {reg.paymentStatus}
                                          </span>
                                        </td>
                                        <td className="px-3 py-2">
                                          <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(reg.status)}`}>
                                            {reg.status}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>

                          {/* Entry Fee Collection Records */}
                          {tour.entryType === 'Paid' && (
                            <div>
                              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                                Official Platform Entry Fee Collection Records ({tourPays.length})
                              </h5>
                              {tourPays.length === 0 ? (
                                <p className="text-xs text-slate-500">No paid transactions submitted yet.</p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {tourPays.map((pay) => (
                                    <div key={pay.id} className="rounded-lg border border-white/10 bg-[#0D1017] p-3 text-xs flex items-center justify-between gap-2">
                                      <div>
                                        <p className="font-semibold text-white">{pay.teamName} · {formatINR(pay.amount)}</p>
                                        <p className="text-[10px] font-mono text-slate-400">Ref: {pay.transactionRef}</p>
                                      </div>
                                      <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(pay.status)}`}>
                                        {pay.status}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Winner Details if Completed */}
                          {tour.winnerSummary && (
                            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                              🏆 1st Place: <strong>{tour.winnerSummary.firstTeam}</strong>
                              {tour.winnerSummary.secondTeam ? ` · 2nd Place: ${tour.winnerSummary.secondTeam}` : ''}
                              {tour.winnerSummary.mvpIgn ? ` · MVP: ${tour.winnerSummary.mvpIgn}` : ''}
                            </div>
                          )}

                          {/* Cancel Request Action */}
                          {tour.status !== 'Cancelled' && tour.status !== 'Completed' && (
                            <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={cancelReasonByTour[tour.id] || ''}
                                onChange={(e) =>
                                  setCancelReasonByTour((prev) => ({ ...prev, [tour.id]: e.target.value }))
                                }
                                placeholder="Reason to request tournament cancellation..."
                                className="flex-1 min-w-[200px] rounded-lg border border-white/15 bg-[#0D1017] px-3 py-1.5 text-xs text-white"
                              />
                              <button
                                type="button"
                                disabled={busyKey === `cancel_req_${tour.id}`}
                                onClick={() => handleRequestCancelTournament(tour)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                              >
                                {busyKey === `cancel_req_${tour.id}` ? 'Sending...' : 'Request Cancel'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. DISCOVER TOURNAMENTS (PUBLIC ADMIN-APPROVED ONLY)                  */}
      {/* ===================================================================== */}
      {section === 'discover' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#0D1017] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={discoverSearch}
                onChange={(e) => setDiscoverSearch(e.target.value)}
                placeholder="Search Public Player Tournaments by title, host, or mode..."
                className="w-full rounded-lg border border-white/15 bg-[#06070B] pl-9 pr-3 py-2 text-xs sm:text-sm text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              {(['ALL', '1v1', '2v2', '4v4', 'Custom'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setDiscoverFormat(fmt)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                    discoverFormat === fmt
                      ? 'bg-red-600 text-white border-red-400'
                      : 'bg-[#06070B] text-slate-400 border-white/10'
                  }`}
                >
                  {fmt === 'ALL' ? 'All Formats' : fmt}
                </button>
              ))}
              {(['ALL', 'Free', 'Paid'] as const).map((ent) => (
                <button
                  key={ent}
                  type="button"
                  onClick={() => setDiscoverEntry(ent)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                    discoverEntry === ent
                      ? 'bg-amber-500 text-[#06070B] border-amber-400 font-bold'
                      : 'bg-[#06070B] text-slate-400 border-white/10'
                  }`}
                >
                  {ent === 'ALL' ? 'All Entry' : ent}
                </button>
              ))}
            </div>
          </div>

          {publicDiscoverTournaments.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0D1017] p-10 text-center space-y-2">
              <Trophy className="h-8 w-8 text-amber-400 mx-auto opacity-80" />
              <p className="text-sm font-bold text-white">No Public Player-Created Tournaments Live Yet</p>
              <p className="text-xs text-slate-400">
                Create your own tournament and submit it for Admin approval to launch it here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {publicDiscoverTournaments.map((tour) => {
                const existingReg = myRegistrationsByTourId.get(tour.id);
                const full = Number(tour.confirmedCount || 0) >= Number(tour.maxParticipants || 0);
                return (
                  <div key={tour.id} className="rounded-2xl border border-white/10 bg-[#0D1017] overflow-hidden flex flex-col">
                    <div className="relative h-36 bg-[#06070B]">
                      <img src={tour.bannerUrl} alt={tour.title} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0D1017] via-black/40 to-transparent" />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-600 text-white">
                          {tour.teamMode} · {tour.matchFormat === 'Custom' ? tour.customFormatLabel : tour.matchFormat}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#06070B]/85 text-amber-300 border border-amber-500/40">
                          {tour.entryType === 'Paid' ? `Entry ${formatINR(tour.entryFee)}` : 'FREE ENTRY'}
                        </span>
                      </div>
                      <span className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded text-[10px] font-bold border ${statusPillClass(tour.status)}`}>
                        {tour.status}
                      </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-white">{tour.title}</h4>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Hosted by <span className="text-amber-300 font-semibold">{tour.creatorIgn}</span> · {tour.gameMode}
                        </p>
                        {tour.description && (
                          <p className="mt-2 text-xs text-slate-300 line-clamp-2">{tour.description}</p>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#06070B] p-2.5 text-center text-[11px]">
                        <div>
                          <p className="text-slate-400">Prize Pool</p>
                          <p className="font-mono font-bold text-amber-300">{formatINR(tour.prizePool)}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Per Kill</p>
                          <p className="font-mono font-bold text-white">{formatINR(tour.perKillReward)}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Slots</p>
                          <p className="font-mono font-bold text-emerald-300">
                            {tour.confirmedCount}/{tour.maxParticipants}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatDateTime(tour.startTime)}
                        </span>
                      </div>
                      {existingReg ? (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${statusPillClass(existingReg.status)}`}>
                            {existingReg.status}
                          </span>
                          <button
                            type="button"
                            disabled={busyKey === `cancel_reg_${existingReg.id}`}
                            onClick={() => handleCancelMyRegistration(existingReg.id)}
                            className="text-xs font-semibold text-red-300 hover:underline"
                          >
                            Cancel Slot
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={full}
                          onClick={() => openRegisterModal(tour)}
                          className="w-full py-2.5 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white hover:brightness-110 disabled:opacity-40"
                        >
                          {full ? 'Tournament Full' : tour.entryType === 'Paid' ? `Join · Official UPI (${formatINR(tour.entryFee)})` : 'Register Free Slot'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* 4. PRIVATE TOURNAMENTS                                                */}
      {/* ===================================================================== */}
      {section === 'private' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-amber-500/35 bg-[#0D1017] p-5 space-y-3">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-400" />
              <span>Join Private Tournament via Access Code</span>
            </h3>
            <form onSubmit={handleUnlockPrivateCode} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                required
                value={privateCodeSearch}
                onChange={(e) => setPrivateCodeSearch(e.target.value)}
                placeholder="Enter Private Access Code (e.g., BYH-VIP-2026)"
                className="flex-1 min-w-[220px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2.5 text-sm font-mono text-white"
              />
              <button
                type="submit"
                disabled={busyKey === 'unlock_private'}
                className="px-5 py-2.5 rounded-lg text-xs font-bold bg-amber-500 text-[#06070B] hover:bg-amber-400"
              >
                {busyKey === 'unlock_private' ? 'Verifying Code...' : 'Unlock Tournament'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white">
              My Accessible &amp; Invited Private Tournaments ({accessiblePrivateTournaments.length})
            </h3>
            {accessiblePrivateTournaments.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No Private Tournaments unlocked or invited yet. Enter an Access Code above or accept an invitation.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {accessiblePrivateTournaments.map((tour) => {
                  const reg = myRegistrationsByTourId.get(tour.id);
                  const matchingInvite = receivedInvitations.find(
                    (i) => i.tournamentId === tour.id && i.status !== 'Declined' && i.status !== 'Cancelled'
                  );
                  return (
                    <div key={tour.id} className="rounded-xl border border-amber-500/30 bg-[#06070B] p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase text-amber-300">
                            Private Invite-Only · {tour.teamMode} {tour.matchFormat}
                          </span>
                          <h4 className="text-sm font-bold text-white mt-0.5">{tour.title}</h4>
                          <p className="text-xs text-slate-400">Host: {tour.creatorIgn}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(tour.status)}`}>
                          {tour.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">
                        Entry: {tour.entryType === 'Paid' ? formatINR(tour.entryFee) : 'Free'} · Prize Pool:{' '}
                        {formatINR(tour.prizePool)} · Slots: {tour.confirmedCount}/{tour.maxParticipants}
                      </p>
                      {reg ? (
                        <span className={`inline-block px-2.5 py-1 rounded text-xs font-bold border ${statusPillClass(reg.status)}`}>
                          Registered ({reg.status})
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            openRegisterModal(tour, {
                              invitationId: matchingInvite?.id || null,
                              code: unlockedPrivateTours[tour.id]?.code || '',
                            })
                          }
                          className="w-full py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white"
                        >
                          Join Private Tournament
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. TEAM INVITATIONS & TEAM MANAGEMENT                                 */}
      {/* ===================================================================== */}
      {section === 'invitations' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-400" />
              <span>Team Management &amp; Send Invitations</span>
            </h3>
            <form onSubmit={handleSendInvite} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Invitation Type</label>
                <select
                  value={inviteType}
                  onChange={(e) => setInviteType(e.target.value as 'tournament' | 'team')}
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                >
                  <option value="team">Team / Squad Invite</option>
                  <option value="tournament">Tournament Invite (Public / Private)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Target Player (FF UID / Booyah ID / IGN) *</label>
                <input
                  type="text"
                  required
                  value={inviteIdentifier}
                  onChange={(e) => setInviteIdentifier(e.target.value)}
                  placeholder="e.g., BYH-123456 or 2093847123"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Assigned Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'Leader' | 'Member' | 'Player')}
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                >
                  <option value="Leader">Team Leader</option>
                  <option value="Member">Squad Member</option>
                  <option value="Player">Tournament Player</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Team Name</label>
                <input
                  type="text"
                  value={inviteTeamName}
                  onChange={(e) => setInviteTeamName(e.target.value)}
                  placeholder="e.g., Team Phoenix"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tournament (Optional)</label>
                <select
                  value={inviteTourId}
                  onChange={(e) => setInviteTourId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                >
                  <option value="">-- Select Hosted Tournament --</option>
                  {myCreatedTournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.visibility})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Invite Message</label>
                <input
                  type="text"
                  value={inviteMessage}
                  onChange={(e) => setInviteMessage(e.target.value)}
                  placeholder="Join our 4v4 squad match!"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={busyKey === 'send_invite'}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{busyKey === 'send_invite' ? 'Sending...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Status Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Pending', 'Accepted', 'Declined', 'Cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setInviteStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  inviteStatusFilter === st
                    ? 'bg-red-600 text-white border-red-400'
                    : 'bg-[#0D1017] text-slate-400 border-white/10'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Mail className="h-4 w-4 text-emerald-400" />
                <span>Received Invitations ({receivedInvitations.length})</span>
              </h4>
              {receivedInvitations.filter((i) => inviteStatusFilter === 'ALL' || i.status === inviteStatusFilter).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No received invitations match this filter.</p>
              ) : (
                receivedInvitations
                  .filter((i) => inviteStatusFilter === 'ALL' || i.status === inviteStatusFilter)
                  .map((inv) => (
                    <div key={inv.id} className="rounded-xl border border-white/10 bg-[#06070B] p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-white">
                            From {inv.senderIgn} · Role: {inv.role}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {inv.tournamentTitle ? `Tournament: ${inv.tournamentTitle}` : ''}
                            {inv.teamName ? ` · Team: ${inv.teamName}` : ''}
                          </p>
                          {inv.message && <p className="text-xs text-slate-300 mt-1">{inv.message}</p>}
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(inv.status)}`}>
                          {inv.status}
                        </span>
                      </div>
                      {inv.status === 'Pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey === `inv_${inv.id}`}
                            onClick={() => handleRespondInvite(inv.id, 'Accepted')}
                            className="px-3 py-1 rounded text-xs font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `inv_${inv.id}`}
                            onClick={() => handleRespondInvite(inv.id, 'Declined')}
                            className="px-3 py-1 rounded text-xs font-bold bg-red-500/15 text-red-200 border border-red-500/40"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))
              )}
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Send className="h-4 w-4 text-amber-400" />
                <span>Sent Invitations ({sentInvitations.length})</span>
              </h4>
              {sentInvitations.filter((i) => inviteStatusFilter === 'ALL' || i.status === inviteStatusFilter).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No sent invitations match this filter.</p>
              ) : (
                sentInvitations
                  .filter((i) => inviteStatusFilter === 'ALL' || i.status === inviteStatusFilter)
                  .map((inv) => (
                    <div key={inv.id} className="rounded-xl border border-white/10 bg-[#06070B] p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-white">
                          To: {inv.inviteeIgn || inv.inviteeIdentifier} ({inv.role})
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          ID: {inv.inviteeIdentifier} {inv.tournamentTitle ? `· ${inv.tournamentTitle}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(inv.status)}`}>
                          {inv.status}
                        </span>
                        {inv.status === 'Pending' && inv.senderUserId === playerUid && (
                          <button
                            type="button"
                            disabled={busyKey === `inv_${inv.id}`}
                            onClick={() => handleRespondInvite(inv.id, 'Cancelled')}
                            className="text-[11px] text-red-300 hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. MATCH MANAGEMENT & ROOM CREDENTIALS                                */}
      {/* ===================================================================== */}
      {section === 'matches' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <span>Creator Match Scheduling &amp; Room ID / Password Publishing</span>
            </h3>
            {myCreatedTournaments.filter((t) => t.status !== 'Cancelled').length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No approved tournaments to schedule yet.
              </p>
            ) : (
              <div className="space-y-4">
                {myCreatedTournaments
                  .filter((t) => t.status !== 'Cancelled')
                  .map((tour) => {
                    const draft = roomDrafts[tour.id] || {
                      roomId: '',
                      roomPassword: '',
                      scheduledMatchTitle: tour.scheduledMatchTitle || `${tour.title} Match`,
                      scheduledMatchTime: (tour.scheduledMatchTime || tour.startTime || '').slice(0, 16),
                      status: tour.status === 'Live' ? ('Live' as const) : ('Published' as const),
                    };
                    return (
                      <div key={tour.id} className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-white">{tour.title}</p>
                            <p className="text-[11px] text-slate-400">
                              Room Status: <strong className="text-amber-300">{tour.roomStatus}</strong> · Confirmed:{' '}
                              {tour.confirmedCount}/{tour.maxParticipants}
                            </p>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(tour.status)}`}>
                            {tour.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                          <input
                            type="text"
                            value={draft.scheduledMatchTitle}
                            onChange={(e) =>
                              setRoomDrafts((prev) => ({
                                ...prev,
                                [tour.id]: { ...draft, scheduledMatchTitle: e.target.value },
                              }))
                            }
                            placeholder="Match Title"
                            className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="datetime-local"
                            value={draft.scheduledMatchTime}
                            onChange={(e) =>
                              setRoomDrafts((prev) => ({
                                ...prev,
                                [tour.id]: { ...draft, scheduledMatchTime: e.target.value },
                              }))
                            }
                            className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={draft.roomId}
                            onChange={(e) =>
                              setRoomDrafts((prev) => ({
                                ...prev,
                                [tour.id]: { ...draft, roomId: e.target.value },
                              }))
                            }
                            placeholder="Custom Room ID"
                            className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white"
                          />
                          <input
                            type="text"
                            value={draft.roomPassword}
                            onChange={(e) =>
                              setRoomDrafts((prev) => ({
                                ...prev,
                                [tour.id]: { ...draft, roomPassword: e.target.value },
                              }))
                            }
                            placeholder="Room Password"
                            className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white"
                          />
                          <select
                            value={draft.status}
                            onChange={(e) =>
                              setRoomDrafts((prev) => ({
                                ...prev,
                                [tour.id]: { ...draft, status: e.target.value as 'Published' | 'Live' },
                              }))
                            }
                            className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white"
                          >
                            <option value="Published">Published</option>
                            <option value="Live">Live Match</option>
                          </select>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={busyKey === `room_${tour.id}`}
                            onClick={() => handleSaveMatchRoom(tour)}
                            className="px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white"
                          >
                            {busyKey === `room_${tour.id}` ? 'Publishing...' : 'Publish Room & Schedule'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          {/* Participant View of Joined Matches & Room Access */}
          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-3">
            <h4 className="text-sm font-bold text-white">Joined Player-Tournament Room Access</h4>
            {registrations.filter((r) => r.userId === playerUid && r.status !== 'Cancelled').length === 0 ? (
              <p className="text-xs text-slate-500">You have not joined any player-created tournaments yet.</p>
            ) : (
              registrations
                .filter((r) => r.userId === playerUid && r.status !== 'Cancelled')
                .map((reg) => {
                  const creds = fetchedRooms[reg.tournamentId];
                  return (
                    <div key={reg.id} className="rounded-xl border border-white/10 bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-white">
                          {reg.tournamentTitle} — {reg.teamName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Status: {reg.status} · Slot #{reg.slotNumber || 'Pending'}
                        </p>
                      </div>
                      {reg.status === 'Confirmed' ? (
                        creds?.roomId ? (
                          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-mono text-emerald-200">
                            Room ID: <strong>{creds.roomId}</strong> · Pass: <strong>{creds.roomPassword}</strong>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyKey === `fetch_room_${reg.tournamentId}`}
                            onClick={() => handleFetchParticipantRoom(reg.tournamentId)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-500/40 text-amber-200"
                          >
                            {busyKey === `fetch_room_${reg.tournamentId}` ? 'Checking...' : 'Reveal Room ID & Pass'}
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] text-amber-300">Awaiting Admin Payment Verification</span>
                      )}
                    </div>
                  );
                })
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 7. TOURNAMENT RESULTS                                                 */}
      {/* ===================================================================== */}
      {section === 'results' && (
        <div className="space-y-5">
          {myCreatedTournaments.length > 0 && (
            <section className="rounded-2xl border border-amber-500/35 bg-[#0D1017] p-5 space-y-4">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-400" />
                <span>Publish Match Winners &amp; Leaderboard (Creator)</span>
              </h3>
              <form onSubmit={handlePublishResults} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Select Hosted Tournament *</label>
                    <select
                      required
                      value={resTourId}
                      onChange={(e) => selectResultTournament(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                    >
                      <option value="">-- Choose Tournament --</option>
                      {myCreatedTournaments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">1st Place Team / Player *</label>
                    <input
                      type="text"
                      required
                      value={resFirstTeam}
                      onChange={(e) => setResFirstTeam(e.target.value)}
                      placeholder="Winning Team / IGN"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">2nd Place Team / Player</label>
                    <input
                      type="text"
                      value={resSecondTeam}
                      onChange={(e) => setResSecondTeam(e.target.value)}
                      placeholder="Runner-up Team / IGN"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">MVP IGN</label>
                    <input
                      type="text"
                      value={resMvpIgn}
                      onChange={(e) => setResMvpIgn(e.target.value)}
                      placeholder="Top Fragger IGN"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-400 mb-1">Match Summary Note</label>
                    <input
                      type="text"
                      value={resNotes}
                      onChange={(e) => setResNotes(e.target.value)}
                      placeholder="Final standings & prize claim verification note"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                {resRows.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-white/10">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#06070B] text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Rank</th>
                          <th className="px-3 py-2">Team / Player</th>
                          <th className="px-3 py-2">Kills</th>
                          <th className="px-3 py-2">Points</th>
                          <th className="px-3 py-2">Prize (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {resRows.map((row, idx) => (
                          <tr key={`${row.teamName}_${idx}`}>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min={1}
                                value={row.rank}
                                onChange={(e) => {
                                  const next = [...resRows];
                                  next[idx] = { ...next[idx], rank: Number(e.target.value || 1) };
                                  setResRows(next);
                                }}
                                className="w-14 rounded border border-white/15 bg-[#06070B] px-2 py-1 text-xs font-mono text-white"
                              />
                            </td>
                            <td className="px-3 py-2 font-semibold text-white">{row.teamName}</td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min={0}
                                value={row.kills}
                                onChange={(e) => {
                                  const next = [...resRows];
                                  next[idx] = { ...next[idx], kills: Number(e.target.value || 0) };
                                  setResRows(next);
                                }}
                                className="w-16 rounded border border-white/15 bg-[#06070B] px-2 py-1 text-xs font-mono text-white"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min={0}
                                value={row.points}
                                onChange={(e) => {
                                  const next = [...resRows];
                                  next[idx] = { ...next[idx], points: Number(e.target.value || 0) };
                                  setResRows(next);
                                }}
                                className="w-16 rounded border border-white/15 bg-[#06070B] px-2 py-1 text-xs font-mono text-white"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min={0}
                                value={row.prizeAmount}
                                onChange={(e) => {
                                  const next = [...resRows];
                                  next[idx] = { ...next[idx], prizeAmount: Number(e.target.value || 0) };
                                  setResRows(next);
                                }}
                                className="w-20 rounded border border-white/15 bg-[#06070B] px-2 py-1 text-xs font-mono text-amber-300"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!resTourId || busyKey === `res_${resTourId}`}
                  className="px-5 py-2.5 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white disabled:opacity-50"
                >
                  {busyKey === `res_${resTourId}` ? 'Publishing Results...' : 'Publish Official Results'}
                </button>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white">Published Player Tournament Results ({results.length})</h3>
            {results.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No published player-created tournament results yet.</p>
            ) : (
              <div className="space-y-4">
                {results.map((res) => (
                  <div key={res.id} className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white">{res.tournamentTitle}</h4>
                        <p className="text-[11px] text-slate-400">
                          Published by {res.publishedBy} · {formatDateTime(res.publishedAt)}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold border ${statusPillClass(res.prizePayoutStatus)}`}>
                        {res.prizePayoutStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2.5">
                        <span className="text-[10px] text-amber-300 uppercase font-bold">🥇 1st Place</span>
                        <p className="font-bold text-white mt-0.5">{res.firstPlaceTeam}</p>
                      </div>
                      <div className="rounded-lg bg-white/5 border border-white/10 p-2.5">
                        <span className="text-[10px] text-slate-400 uppercase font-bold">🥈 2nd Place</span>
                        <p className="font-bold text-white mt-0.5">{res.secondPlaceTeam || '—'}</p>
                      </div>
                      <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-2.5">
                        <span className="text-[10px] text-red-300 uppercase font-bold">🔥 MVP</span>
                        <p className="font-bold text-white mt-0.5">{res.mvpIgn || '—'}</p>
                      </div>
                    </div>
                    {res.standings.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-white/10">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#0D1017] text-slate-400">
                            <tr>
                              <th className="px-3 py-1.5">#</th>
                              <th className="px-3 py-1.5">Team / Player</th>
                              <th className="px-3 py-1.5">Kills</th>
                              <th className="px-3 py-1.5">Points</th>
                              <th className="px-3 py-1.5">Prize</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {res.standings.map((row, idx) => (
                              <tr key={`${row.teamName}_${idx}`}>
                                <td className="px-3 py-1.5 font-mono text-amber-300">#{row.rank}</td>
                                <td className="px-3 py-1.5 font-semibold text-white">{row.teamName}</td>
                                <td className="px-3 py-1.5 font-mono">{row.kills}</td>
                                <td className="px-3 py-1.5 font-mono">{row.points}</td>
                                <td className="px-3 py-1.5 font-mono text-emerald-300">{formatINR(row.prizeAmount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 8. PAYMENT RECORDS (STRICT OFFICIAL PLATFORM UPI/QR)                  */}
      {/* ===================================================================== */}
      {section === 'payments' && (
        <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Security Enforcement: All Paid Player-Tournament Entry Fees go strictly to BOOYAH ARENA Official UPI (<strong className="font-mono">{officialUpi}</strong>). Only BOOYAH ARENA Admins can verify or fail entry payments.
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-amber-400" />
            <span>Player-Tournament Payment Records ({payments.length})</span>
          </h3>
          {payments.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No payment records found.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#06070B] text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Tournament</th>
                    <th className="px-3 py-2.5">Team / Payer</th>
                    <th className="px-3 py-2.5">Official UPI</th>
                    <th className="px-3 py-2.5">UTR / Ref</th>
                    <th className="px-3 py-2.5">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] bg-[#06070B]/40">
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-white">{pay.tournamentTitle}</p>
                        <p className="text-[10px] text-slate-400">{formatDateTime(pay.createdAt)}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-white">{pay.teamName}</p>
                        <p className="text-[10px] text-slate-400">{pay.payerIgn}</p>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">{pay.officialUpiId}</td>
                      <td className="px-3 py-2.5 font-mono text-amber-200">{pay.transactionRef}</td>
                      <td className="px-3 py-2.5 font-mono font-bold text-white">{formatINR(pay.amount)}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusPillClass(pay.status)}`}>
                          {pay.status}
                        </span>
                        {pay.adminNote && <p className="text-[10px] text-slate-400 mt-1">{pay.adminNote}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* 9. TOURNAMENT HISTORY                                                 */}
      {/* ===================================================================== */}
      {section === 'history' && (
        <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-4">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-400" />
            <span>Completed &amp; Cancelled Tournament History ({historyTournaments.length})</span>
          </h3>
          {historyTournaments.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Completed or cancelled player tournaments you hosted or joined will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {historyTournaments.map((tour) => (
                <div key={tour.id} className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-white">{tour.title}</h4>
                      <p className="text-[11px] text-slate-400">
                        Role: {tour.creatorUserId === playerUid ? 'Creator / Host' : 'Participant'} · {formatDateTime(tour.startTime)}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] border ${statusPillClass(tour.status)}`}>
                      {tour.status}
                    </span>
                  </div>
                  {tour.winnerSummary && (
                    <p className="text-xs text-amber-200">
                      🏆 Champion: <strong>{tour.winnerSummary.firstTeam}</strong>
                      {tour.winnerSummary.secondTeam ? ` · Runner-Up: ${tour.winnerSummary.secondTeam}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* 10. CREATOR DASHBOARD (ANALYTICS SUMMARY)                             */}
      {/* ===================================================================== */}
      {section === 'creator_dashboard' && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Hosted', val: myCreatedTournaments.length, color: 'text-white' },
              { label: 'Pending Review', val: analytics.pendingReqs, color: 'text-amber-300' },
              { label: 'Live / Published', val: analytics.liveOrPublished, color: 'text-emerald-300' },
              { label: 'Confirmed Entries', val: analytics.totalParticipants, color: 'text-white' },
              { label: 'Verified Official Pool', val: formatINR(analytics.totalCollected), color: 'text-amber-300' },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-white/10 bg-[#0D1017] p-4">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">{card.label}</p>
                <p className={`mt-1 font-mono text-2xl font-extrabold ${card.color}`}>{card.val}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-white">Creator Operations Quick Launch</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Results Published: {analytics.myResultsCount} · Invitations Sent: {sentInvitations.length}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSection('create')}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-red-600 text-white"
              >
                Create New Tournament
              </button>
              <button
                type="button"
                onClick={() => setSection('matches')}
                className="px-4 py-2 rounded-lg text-xs font-bold border border-amber-500/40 text-amber-200"
              >
                Manage Rooms
              </button>
              <button
                type="button"
                onClick={() => setSection('results')}
                className="px-4 py-2 rounded-lg text-xs font-bold border border-white/15 text-slate-200"
              >
                Publish Winners
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 11. HELP & SUPPORT                                                    */}
      {/* ===================================================================== */}
      {section === 'help' && (
        <section className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-amber-400" />
            <span>BOOYAH ARENA Player Tournament Rules &amp; Support</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300">
            <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
              <p className="font-bold text-white flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-red-400" />
                <span>Approval &amp; Publishing Policy</span>
              </p>
              <p>1. All Player-Created Tournaments require Admin inspection &amp; approval before appearing publicly.</p>
              <p>2. Edits or cancellations after approval go through an Admin Update / Cancel Request.</p>
              <p>3. Private Tournament codes are protected with SHA-256 verification and never exposed publicly.</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
              <p className="font-bold text-white flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Official Payment &amp; Prize Security</span>
              </p>
              <p>1. Creators can never collect entry fees directly. All Paid registrations route to BOOYAH ARENA Official UPI/QR.</p>
              <p>2. Only BOOYAH ARENA Admins verify transactions and authorize Prize Pool distribution.</p>
              <p>
                Need help? Contact Support Email:{' '}
                <strong className="text-amber-300">{supportSettings?.supportEmail || 'support@booyaharena.com'}</strong>
                {supportSettings?.whatsappNumber ? ` · WhatsApp: ${supportSettings.whatsappNumber}` : ''}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* REGISTRATION & OFFICIAL PAYMENT MODAL                                 */}
      {/* ===================================================================== */}
      {registerModalTour && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl border border-amber-500/40 bg-[#0D1017] p-5 sm:p-6 space-y-4 my-8">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <h4 className="text-base font-bold text-white">{registerModalTour.title}</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {registerModalTour.teamMode} ({registerModalTour.matchFormat}) ·{' '}
                  {registerModalTour.entryType === 'Paid'
                    ? `Official Entry Fee: ${formatINR(registerModalTour.entryFee)}`
                    : 'Free Entry'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRegisterModalTour(null)}
                className="text-slate-400 hover:text-white"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRegistration} className="space-y-4">
              {registerModalTour.visibility === 'Private' && !registerInviteId && (
                <div>
                  <label className="block text-xs font-semibold text-amber-300 mb-1">Private Access Code *</label>
                  <input
                    type="text"
                    required
                    value={registerCodeInput}
                    onChange={(e) => setRegisterCodeInput(e.target.value)}
                    placeholder="Enter Private Access Code"
                    className="w-full rounded-lg border border-amber-500/40 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {registerModalTour.teamMode === 'Solo' ? 'Player Display Name *' : 'Team / Squad Name *'}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={regTeamName}
                  onChange={(e) => setRegTeamName(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">Roster Members</label>
                  <button
                    type="button"
                    onClick={() =>
                      regMembers.length < 8 &&
                      setRegMembers([...regMembers, { ign: '', ffUid: '', role: 'Member' }])
                    }
                    className="text-[11px] font-semibold text-amber-300 hover:underline"
                  >
                    + Add Player
                  </button>
                </div>
                {regMembers.map((m, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      required={idx === 0}
                      value={m.ign}
                      onChange={(e) => {
                        const next = [...regMembers];
                        next[idx] = { ...next[idx], ign: e.target.value };
                        setRegMembers(next);
                      }}
                      placeholder={`Player ${idx + 1} IGN`}
                      className="col-span-5 rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      required={idx === 0}
                      value={m.ffUid}
                      onChange={(e) => {
                        const next = [...regMembers];
                        next[idx] = { ...next[idx], ffUid: e.target.value };
                        setRegMembers(next);
                      }}
                      placeholder="FF UID"
                      className="col-span-4 rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                    <select
                      value={m.role}
                      onChange={(e) => {
                        const next = [...regMembers];
                        next[idx] = { ...next[idx], role: e.target.value as 'Leader' | 'Member' | 'Player' };
                        setRegMembers(next);
                      }}
                      className="col-span-3 rounded-lg border border-white/15 bg-[#06070B] px-2 py-1.5 text-[11px] text-white"
                    >
                      <option value="Leader">Leader</option>
                      <option value="Member">Member</option>
                      <option value="Player">Player</option>
                    </select>
                  </div>
                ))}
              </div>

              {/* Official BOOYAH ARENA Paid Entry Gateway */}
              {registerModalTour.entryType === 'Paid' && (
                <div className="rounded-xl border border-amber-500/40 bg-[#06070B] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <QrCode className="h-4 w-4" />
                    <span>Pay Strictly to BOOYAH ARENA Official UPI / QR</span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    {paymentSettings?.qrCodeUrl ? (
                      <img
                        src={paymentSettings.qrCodeUrl}
                        alt="BOOYAH ARENA Official QR"
                        className="h-32 w-32 rounded-lg bg-white p-1.5 object-contain"
                      />
                    ) : (
                      <UpiQrMatrix
                        value={`upi://pay?pa=${encodeURIComponent(officialUpi)}&pn=BOOYAH+ARENA&am=${registerModalTour.entryFee}&cu=INR`}
                      />
                    )}
                    <div className="space-y-2 text-xs flex-1">
                      <p className="text-slate-300">
                        Amount Payable: <strong className="text-white text-sm font-mono">{formatINR(registerModalTour.entryFee)}</strong>
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="px-2.5 py-1 rounded bg-[#0D1017] border border-white/15 font-mono text-amber-200">
                          {officialUpi}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(officialUpi);
                            setCopiedUpi(true);
                            setTimeout(() => setCopiedUpi(false), 1500);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 text-[11px] text-slate-300 hover:text-white"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {paymentSettings?.paymentInstructions || 'Pay exact fee to official BOOYAH ARENA UPI and submit UTR below.'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={regGatewayMethod}
                      onChange={(e) => setRegGatewayMethod(e.target.value as 'UPI' | 'QR Code')}
                      className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white"
                    >
                      <option value="UPI">UPI App</option>
                      <option value="QR Code">QR Scan</option>
                    </select>
                    <input
                      type="text"
                      required
                      minLength={6}
                      maxLength={64}
                      value={regTxRef}
                      onChange={(e) => setRegTxRef(e.target.value)}
                      placeholder="Enter 12-digit UTR / Transaction Ref *"
                      className="sm:col-span-2 rounded-lg border border-amber-500/40 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRegisterModalTour(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-white/15 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === `reg_${registerModalTour.id}`}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white"
                >
                  {busyKey === `reg_${registerModalTour.id}`
                    ? 'Submitting...'
                    : registerModalTour.entryType === 'Paid'
                    ? 'Submit Payment & Register'
                    : 'Confirm Free Registration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
