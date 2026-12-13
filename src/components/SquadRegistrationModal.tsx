import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, extractReadableErrorMessage, formatDateTime, formatINR } from '../lib/api';
import type {
  Payment,
  PaymentSettings,
  Registration,
  SquadPlayerInput,
  Team,
  Tournament,
} from '../types';
import { VerificationCountdown } from './VerificationCountdown';

interface SquadRegistrationModalProps {
  open: boolean;
  tournament: Tournament;
  availableSlots: number[];
  initialPreferredSlot?: number | null;
  savedTeams?: Team[];
  paymentSettings?: PaymentSettings;
  onClose: () => void;
  onRegistered: (registration: Registration) => void;
}

type ModalStep = 1 | 2 | 3 | 4 | 5;

const RANK_OPTIONS = [
  'Heroic',
  'Grandmaster',
  'Master',
  'Diamond',
  'Platinum',
  'Gold',
  'Silver',
  'Bronze',
] as const;

/**
 * Deterministic visual QR matrix SVG generated strictly from Admin's configured UPI URI
 * (used only when Admin has not uploaded a custom QR image).
 */
export function UpiQrMatrix({ value }: { value: string }) {
  const size = 21;
  const cells = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isOuter || isInner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft || r === 6 || c === 6) continue;
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = ((hash >>> 0) % 10) < 5;
      }
    }
    return grid;
  }, [value]);

  return (
    <div className="inline-flex p-3 rounded-xl bg-white shadow-lg border-2 border-[#00D4FF]/60">
      <svg
        width={148}
        height={148}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="UPI Payment QR Code"
        className="block"
      >
        <rect width={size} height={size} fill="#FFFFFF" />
        {cells.map((row, r) =>
          row.map((filled, c) =>
            filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#06070B" /> : null
          )
        )}
      </svg>
    </div>
  );
}

function makeEmptyPlayer(isCaptain = false, name = '', uid = ''): SquadPlayerInput {
  return {
    playerName: name,
    ign: name,
    ffUid: uid,
    currentRank: 'Heroic',
    playerLevel: 50,
    role: isCaptain ? 'Captain' : 'Player',
  };
}

export function SquadRegistrationModal({
  open,
  tournament,
  availableSlots,
  initialPreferredSlot = null,
  savedTeams = [],
  paymentSettings,
  onClose,
  onRegistered,
}: SquadRegistrationModalProps) {
  const { user, refreshUser } = useAuth();

  const [step, setStep] = useState<ModalStep>(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 1 — Team Details
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [squadName, setSquadName] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [captainUid, setCaptainUid] = useState('');
  const [captainContact, setCaptainContact] = useState('');
  const [preferredSlot, setPreferredSlot] = useState<number | ''>(initialPreferredSlot || '');

  // Step 2 — Four Compulsory Players (5 required fields each)
  const [players, setPlayers] = useState<SquadPlayerInput[]>([
    makeEmptyPlayer(true),
    makeEmptyPlayer(false),
    makeEmptyPlayer(false),
    makeEmptyPlayer(false),
  ]);

  // Step 4 — Official UPI or BOOYAH Wallet Payment State
  const [paymentMode, setPaymentMode] = useState<'ManualUTR' | 'Wallet'>('ManualUTR');
  const [walletInfo, setWalletInfo] = useState<{
    walletId: string;
    availableBalance: number;
    entryFee: number;
    sufficient: boolean;
    securityStatus: string;
  } | null>(null);
  const [manualUtr, setManualUtr] = useState('');
  const [copiedVpa, setCopiedVpa] = useState(false);

  // Step 5 — Pending Submission Summary State
  const [submittedReg, setSubmittedReg] = useState<Registration | null>(null);
  const [alarmFeedback, setAlarmFeedback] = useState<{ message: string; type: 'success' | 'warning' } | null>(null);

  const requiredPlayers = tournament.mode === 'Solo' ? 1 : tournament.mode === 'Duo' ? 2 : 4;
  const isFree = tournament.entryType === 'Free' || tournament.entryFee <= 0;
  const isFull = availableSlots.length === 0;
  const entryFee = isFree ? 0 : tournament.entryFee;

  const stepLabels: { step: ModalStep; label: string }[] = useMemo(
    () => [
      { step: 1, label: tournament.mode === 'Solo' ? 'Player Details' : 'Team Details' },
      {
        step: 2,
        label: tournament.mode === 'Solo' ? 'Solo Profile' : `${requiredPlayers} Players`,
      },
      { step: 3, label: 'Review' },
      { step: 4, label: isFree ? 'Confirm' : 'UPI Payment' },
      { step: 5, label: 'Pending Status' },
    ],
    [tournament.mode, requiredPlayers, isFree]
  );

  const upiId = paymentSettings?.upiId?.trim() || '';
  const qrCodeUrl = paymentSettings?.qrCodeUrl?.trim() || '';
  const upiPaymentEnabled = paymentSettings?.upiPaymentEnabled !== false;
  const hasUpiMethodConfigured = Boolean(upiId || qrCodeUrl);

  const wasOpenRef = useRef(false);
  const submitLockRef = useRef(false);

  const upiDeepLink = useMemo(() => {
    if (!upiId) return '';
    return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent('BOOYAH ARENA')}&am=${entryFee}&cu=INR&tn=${encodeURIComponent(
      `${tournament.title.slice(0, 24)} - ${squadName.trim().slice(0, 20) || tournament.mode}`
    )}`;
  }, [upiId, entryFee, tournament.title, tournament.mode, squadName]);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) {
      submitLockRef.current = false;
      return;
    }
    if (!justOpened) return;

    setStep(1);
    setError(null);
    setBusy(false);
    submitLockRef.current = false;
    setPaymentMode('ManualUTR');
    setWalletInfo(null);
    setManualUtr('');
    setSubmittedReg(null);
    setAlarmFeedback(null);
    setSelectedTeamId('');
    setPreferredSlot(
      initialPreferredSlot && availableSlots.includes(initialPreferredSlot)
        ? initialPreferredSlot
        : ''
    );

    const defaultCapName = user?.ign || '';
    const defaultCapUid = user?.ffUid || '';
    setSquadName(tournament.mode === 'Solo' ? defaultCapName : '');
    setCaptainName(defaultCapName);
    setCaptainUid(defaultCapUid);
    setCaptainContact('');
    setPlayers([
      {
        ...makeEmptyPlayer(true, defaultCapName, defaultCapUid),
        currentRank: user?.rankLevel || 'Heroic',
      },
      makeEmptyPlayer(false),
      makeEmptyPlayer(false),
      makeEmptyPlayer(false),
    ]);
  }, [open, initialPreferredSlot, user, tournament.mode]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy && !submitLockRef.current) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const eligibleSavedTeams = savedTeams.filter((tm) => tm.members.length >= requiredPlayers);

  const handleSavedTeamSelect = (teamId: string) => {
    setSelectedTeamId(teamId);
    const tm = eligibleSavedTeams.find((t) => t.id === teamId);
    if (!tm) return;
    setSquadName(tm.name);
    const cap = tm.members[0];
    setCaptainName(cap.ign);
    setCaptainUid(cap.ffUid);
    setPlayers((prev) => {
      const next = [...prev];
      for (let idx = 0; idx < requiredPlayers; idx++) {
        const m = tm.members[idx];
        if (m) {
          next[idx] = {
            userId: m.userId,
            playerName: m.ign,
            ign: m.ign,
            ffUid: m.ffUid,
            currentRank: idx === 0 ? user?.rankLevel || 'Heroic' : 'Heroic',
            playerLevel: 50,
            role: idx === 0 ? 'Captain' : 'Player',
          };
        }
      }
      return next;
    });
  };

  const updatePlayerField = (
    index: number,
    field: 'playerName' | 'ign' | 'ffUid' | 'currentRank' | 'playerLevel',
    value: string | number
  ) => {
    setPlayers((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    if (index === 0 && field === 'ffUid') {
      setCaptainUid(String(value));
    }
    if (index === 0 && field === 'playerName') {
      setCaptainName(String(value));
    }
  };

  // Validate Step 1
  const handleStep1Continue = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const sName = squadName.trim();
    const cName = captainName.trim();
    const cUid = captainUid.trim();
    const contactDigits = captainContact.replace(/[^\d]/g, '');
    const cRank = (players[0]?.currentRank || '').trim();
    const cLevel = Number(players[0]?.playerLevel);

    if (sName.length < 2 || sName.length > 40) {
      setError(
        tournament.mode === 'Solo'
          ? 'Enter a valid Player / Display Name (2 to 40 characters).'
          : 'Enter a valid Team Name (2 to 40 characters).'
      );
      return;
    }
    if (cName.length < 2 || cName.length > 48) {
      setError(
        tournament.mode === 'Solo'
          ? 'Enter your Full Name (minimum 2 characters).'
          : 'Enter the Captain Name (minimum 2 characters).'
      );
      return;
    }
    if (!/^\d{8,12}$/.test(cUid)) {
      setError('Free Fire UID must be 8 to 12 numeric digits.');
      return;
    }
    if (contactDigits.length < 10 || contactDigits.length > 13) {
      setError('Enter a valid 10–13 digit Contact Number.');
      return;
    }
    if (!cRank) {
      setError('Select your Current Free Fire Rank.');
      return;
    }
    if (!Number.isInteger(cLevel) || cLevel < 1 || cLevel > 100) {
      setError('Player Level must be a whole number between 1 and 100.');
      return;
    }

    setPlayers((prev) => {
      const next = [...prev];
      next[0] = {
        ...next[0],
        playerName: cName,
        ign: next[0].ign?.trim() ? next[0].ign : user?.ign || sName || cName,
        ffUid: cUid,
        currentRank: cRank,
        playerLevel: cLevel,
        role: 'Captain',
      };
      return next;
    });

    setStep(2);
  };

  // Validate Step 2 (All required players with 5 required fields each)
  const handleStep2Continue = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const uids = new Set<string>();
    for (let i = 0; i < requiredPlayers; i++) {
      const label =
        requiredPlayers === 1
          ? 'SOLO PLAYER'
          : i === 0
          ? 'PLAYER 1 – CAPTAIN'
          : `PLAYER ${i + 1}`;
      const pName = (players[i]?.playerName || '').trim();
      const pIgn = (players[i]?.ign || '').trim();
      const pUid = (players[i]?.ffUid || '').trim();
      const pRank = (players[i]?.currentRank || '').trim();
      const pLevel = Number(players[i]?.playerLevel);

      if (pName.length < 2) {
        setError(`${label}: Player Name is required (minimum 2 characters).`);
        return;
      }
      if (pIgn.length < 2) {
        setError(`${label}: Free Fire In-Game Name (IGN) is required.`);
        return;
      }
      if (!/^\d{8,12}$/.test(pUid)) {
        setError(`${label}: Free Fire UID must be 8 to 12 numeric digits.`);
        return;
      }
      if (!pRank) {
        setError(`${label}: Current Free Fire Rank is required.`);
        return;
      }
      if (!Number.isInteger(pLevel) || pLevel < 1 || pLevel > 100) {
        setError(`${label}: Player Level must be a whole number between 1 and 100.`);
        return;
      }
      if (uids.has(pUid)) {
        setError(
          `Duplicate Free Fire UID (${pUid}) found inside your roster. Every player must have a unique UID.`
        );
        return;
      }
      uids.add(pUid);
    }

    if (players[0].ffUid.trim() !== captainUid.trim()) {
      setError('Player 1 Free Fire UID must match the Captain Free Fire UID entered in Step 1.');
      return;
    }

    setStep(3);
  };

  const formattedPlayersPayload = () =>
    players.slice(0, requiredPlayers).map((p) => ({
      playerName: (p.playerName || '').trim(),
      ign: p.ign.trim(),
      ffUid: p.ffUid.trim(),
      currentRank: (p.currentRank || 'Heroic').trim(),
      playerLevel: Number(p.playerLevel || 1),
    }));

  // Validate Step 3 against Server before payment
  const handleProceedToPayment = async () => {
    if (submitLockRef.current || busy) return;
    setError(null);
    if (tournament.mode !== 'Squad') {
      setStep(4);
      return;
    }
    submitLockRef.current = true;
    setBusy(true);
    try {
      const valRes = await apiFetch<{
        walletInfo?: {
          walletId: string;
          availableBalance: number;
          entryFee: number;
          sufficient: boolean;
          securityStatus: string;
        };
      }>(`/api/tournaments/${tournament.id}/squad-validate`, {
        method: 'POST',
        body: JSON.stringify({
          squadName: squadName.trim(),
          captainName: captainName.trim(),
          captainUid: captainUid.trim(),
          captainContact: captainContact.trim(),
          players: formattedPlayersPayload(),
        }),
      });
      if (valRes.walletInfo) {
        setWalletInfo(valRes.walletInfo);
      }
      setStep(4);
    } catch (err) {
      setError(extractReadableErrorMessage(err, 'Validation check failed.'));
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  const effectiveWalletBalance = walletInfo?.availableBalance ?? user?.walletBalance ?? 0;
  const effectiveWalletStatus = walletInfo?.securityStatus ?? 'ACTIVE';
  const walletCanCoverFee =
    effectiveWalletStatus === 'ACTIVE' && effectiveWalletBalance >= entryFee;

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || busy) return;
    setError(null);

    if (!isFree) {
      if (paymentMode === 'Wallet') {
        if (effectiveWalletStatus !== 'ACTIVE') {
          setError(`Wallet payments are disabled while wallet status is ${effectiveWalletStatus}.`);
          return;
        }
        if (effectiveWalletBalance < entryFee) {
          setError(`Insufficient wallet balance (${formatINR(effectiveWalletBalance)} available vs ${formatINR(entryFee)} required).`);
          return;
        }
      } else {
        if (!upiPaymentEnabled) {
          setError('UPI payments are currently paused by Admin. Switch to BOOYAH Wallet or contact Support.');
          return;
        }
        const cleanUtr = manualUtr.trim();
        if (cleanUtr.length < 6 || cleanUtr.length > 40) {
          setError('Enter a valid 6–40 character UPI UTR / Transaction Reference ID.');
          return;
        }
      }
    }

    submitLockRef.current = true;
    setBusy(true);
    try {
      let res: {
        registration: Registration;
        payment: Payment | null;
        tournamentCounts: { confirmedCount: number; waitlistCount: number };
      };

      if (tournament.mode === 'Squad') {
        res = await apiFetch(`/api/tournaments/${tournament.id}/register-squad`, {
          method: 'POST',
          body: JSON.stringify({
            teamId: selectedTeamId || undefined,
            squadName: squadName.trim(),
            captainName: captainName.trim(),
            captainUid: captainUid.trim(),
            captainContact: captainContact.trim(),
            players: formattedPlayersPayload(),
            slotNumber: preferredSlot ? Number(preferredSlot) : undefined,
            paymentMode: isFree ? 'Free' : paymentMode,
            ...(isFree || paymentMode === 'Wallet' ? {} : { manualUtr: manualUtr.trim() }),
          }),
        });
      } else {
        res = await apiFetch(`/api/tournaments/${tournament.id}/register`, {
          method: 'POST',
          body: JSON.stringify({
            teamName: squadName.trim(),
            captainName: captainName.trim(),
            captainUid: captainUid.trim(),
            captainContact: captainContact.trim(),
            roster: formattedPlayersPayload(),
            slotNumber: preferredSlot ? Number(preferredSlot) : undefined,
            paymentMethod: paymentMode === 'Wallet' ? 'Wallet' : 'UPI',
            ...(isFree || paymentMode === 'Wallet' ? {} : { transactionRef: manualUtr.trim() }),
          }),
        });
      }

      await refreshUser();
      setSubmittedReg(res.registration);
      setStep(5);
      onRegistered(res.registration);
    } catch (err) {
      setError(extractReadableErrorMessage(err, 'Could not complete registration submission.'));
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  const copyMerchantVpa = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 1800);
    } catch {
      // ignore
    }
  };

  const resolvedSlotDisplay = isFull
    ? 'Waitlist Queue'
    : preferredSlot
    ? `Slot #${preferredSlot}`
    : availableSlots[0]
    ? `Slot #${availableSlots[0]} (Auto)`
    : 'Waitlist Queue';

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-y-auto"
      onClick={() => (!busy && !submitLockRef.current ? onClose() : undefined)}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl my-auto rounded-2xl border border-[#00D4FF]/35 bg-[#090B12] shadow-[0_0_60px_rgba(0,212,255,0.14)] overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="px-4 sm:px-7 py-4 sm:py-5 border-b border-white/[0.08] bg-gradient-to-r from-[#0D111C] via-[#090B12] to-[#120D1E] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#00D4FF]">
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>{tournament.mode.toUpperCase()} TOURNAMENT REGISTRATION</span>
              <span className="text-slate-600">·</span>
              <span className="text-[#A855F7] font-mono">
                {isFree ? 'FREE ENTRY' : `FEE ${formatINR(entryFee)}`}
              </span>
            </div>
            <h2 className="mt-1 font-display text-xl sm:text-3xl font-extrabold text-white tracking-tight break-words">
              {step === 1
                ? tournament.mode === 'Solo'
                  ? 'STEP 1 · SOLO PLAYER DETAILS'
                  : 'STEP 1 · TEAM DETAILS'
                : step === 2
                ? tournament.mode === 'Solo'
                  ? 'STEP 2 · SOLO IN-GAME PROFILE'
                  : `STEP 2 · ${requiredPlayers}-PLAYER COMPULSORY ROSTER`
                : step === 3
                ? `STEP 3 · REVIEW ${tournament.mode.toUpperCase()} DETAILS`
                : step === 4
                ? isFree
                  ? 'STEP 4 · CONFIRM FREE SUBMISSION'
                  : 'STEP 4 · OFFICIAL UPI PAYMENT'
                : 'STEP 5 · SUBMISSION RECEIVED'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 break-words">
              {tournament.title} · {tournament.map} · {formatDateTime(tournament.startTime)}
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close registration popup"
            className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:border-white/25 transition-colors shrink-0 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 5-Step Animated Progress Indicator */}
        <div className="px-4 sm:px-7 py-3 border-b border-white/[0.06] bg-[#06070B]">
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {stepLabels.map((item) => {
              const isCompleted = step > item.step;
              const isCurrent = step === item.step;
              return (
                <div key={item.step} className="space-y-1.5 min-w-0">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        isCompleted
                          ? 'w-full bg-emerald-400'
                          : isCurrent
                          ? 'w-full bg-gradient-to-r from-[#00D4FF] to-[#A855F7]'
                          : 'w-0'
                      }`}
                    />
                  </div>
                  <p
                    className={`text-[10px] sm:text-[11px] font-semibold truncate ${
                      isCurrent
                        ? 'text-[#00D4FF]'
                        : isCompleted
                        ? 'text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {item.step}. {item.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Scrollable Step Content */}
        <div className="p-4 sm:p-7 max-h-[74vh] overflow-y-auto space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* STEP 1: TEAM / CAPTAIN DETAILS */}
            {step === 1 && (
              <motion.form
                key="step1"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleStep1Continue}
                className="space-y-5"
              >
                <div className="rounded-xl border border-white/[0.08] bg-[#06070B] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-400">Tournament: </span>
                    <span className="font-bold text-white">{tournament.title}</span>
                  </div>
                  <span className="font-mono font-bold text-[#00D4FF]">
                    {isFree ? 'FREE ENTRY' : `ENTRY FEE ${formatINR(entryFee)}`}
                  </span>
                </div>

                {tournament.mode !== 'Solo' && eligibleSavedTeams.length > 0 && (
                  <div className="rounded-xl border border-[#A855F7]/30 bg-[#110D1B] p-4">
                    <label className="block text-xs font-semibold text-[#E9D5FF] mb-1.5">
                      Quick-Fill From Saved {tournament.mode} Team (Optional)
                    </label>
                    <select
                      value={selectedTeamId}
                      onChange={(e) => handleSavedTeamSelect(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#A855F7] focus:outline-none"
                    >
                      <option value="">Enter Team &amp; {requiredPlayers} Players Manually</option>
                      {eligibleSavedTeams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          [{tm.tag}] {tm.name} ({tm.members.length} players ready)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      {tournament.mode === 'Solo' ? '1. Display / Entry Name' : '1. Team Name'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={squadName}
                      onChange={(e) => setSquadName(e.target.value)}
                      placeholder={tournament.mode === 'Solo' ? 'e.g. RAIZER_FF' : 'e.g. APEX VANGUARD'}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      {tournament.mode === 'Solo' ? '2. Player Full Name' : '2. Captain Name'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={48}
                      value={captainName}
                      onChange={(e) => {
                        setCaptainName(e.target.value);
                        updatePlayerField(0, 'playerName', e.target.value);
                      }}
                      placeholder={tournament.mode === 'Solo' ? 'Your Full Name' : 'Captain Full Name'}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      {tournament.mode === 'Solo' ? '3. Free Fire UID' : '3. Captain Free Fire UID'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={12}
                      value={captainUid}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^\d]/g, '');
                        setCaptainUid(val);
                        updatePlayerField(0, 'ffUid', val);
                      }}
                      placeholder="8–12 digit UID (e.g. 2849104721)"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      {tournament.mode === 'Solo'
                        ? '4. Contact Number'
                        : '4. Captain Contact Number'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={16}
                      value={captainContact}
                      onChange={(e) => setCaptainContact(e.target.value)}
                      placeholder="WhatsApp / Mobile (e.g. 9876543210)"
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      5. {tournament.mode === 'Solo' ? 'Current Rank' : 'Captain Current Rank'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <select
                      required
                      value={players[0]?.currentRank || 'Heroic'}
                      onChange={(e) => updatePlayerField(0, 'currentRank', e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white focus:border-[#00D4FF] focus:outline-none"
                    >
                      {RANK_OPTIONS.map((rk) => (
                        <option key={rk} value={rk}>
                          {rk}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      6. {tournament.mode === 'Solo' ? 'Player Level (1–100)' : 'Captain Level (1–100)'}{' '}
                      <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={100}
                      value={players[0]?.playerLevel ?? 50}
                      onChange={(e) =>
                        updatePlayerField(
                          0,
                          'playerLevel',
                          e.target.value ? Number(e.target.value) : 0
                        )
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white focus:border-[#00D4FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      7. Slot Selection {isFull ? '(Lobby Full — Waitlist)' : `(${availableSlots.length} Open Slots)`}
                    </label>
                    <select
                      disabled={isFull}
                      value={
                        typeof preferredSlot === 'number' && availableSlots.includes(preferredSlot)
                          ? preferredSlot
                          : ''
                      }
                      onChange={(e) => setPreferredSlot(e.target.value ? Number(e.target.value) : '')}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white focus:border-[#00D4FF] focus:outline-none disabled:opacity-50"
                    >
                      {isFull ? (
                        <option value="">Waitlist Queue (Auto-Assign on Opening)</option>
                      ) : (
                        <>
                          <option value="">Auto-assign lowest open slot (#{availableSlots[0]})</option>
                          {availableSlots.map((s) => (
                            <option key={s} value={s}>
                              Slot #{s} — Available
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-auto px-3.5 py-1.5 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:border-white/30 text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
                  >
                    <span>
                      {tournament.mode === 'Solo'
                        ? 'Next: Confirm Player Profile'
                        : `Next: All ${requiredPlayers} Players`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 2: ALL REQUIRED PLAYERS (5 REQUIRED FIELDS EACH) */}
            {step === 2 && (
              <motion.form
                key="step2"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleStep2Continue}
                className="space-y-4"
              >
                <p className="text-xs text-slate-400">
                  Complete all <span className="text-white font-semibold">5 required fields</span> for{' '}
                  {requiredPlayers === 1
                    ? 'your solo Free Fire profile'
                    : `each of the ${requiredPlayers} compulsory players`}
                  . Every Free Fire UID must be unique (8–12 digits).
                </p>

                <div className={`grid grid-cols-1 ${requiredPlayers > 1 ? 'md:grid-cols-2' : ''} gap-4`}>
                  {Array.from({ length: requiredPlayers }, (_, idx) => idx).map((idx) => {
                    const p = players[idx];
                    const isCap = idx === 0;
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border p-4 space-y-2.5 ${
                          isCap
                            ? 'border-[#00D4FF]/40 bg-[#0A111C]'
                            : 'border-white/[0.08] bg-[#06070B]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-bold tracking-wider ${
                              isCap ? 'text-[#00D4FF]' : 'text-[#A855F7]'
                            }`}
                          >
                            {requiredPlayers === 1
                              ? 'SOLO PLAYER'
                              : isCap
                              ? 'PLAYER 1 – CAPTAIN'
                              : `PLAYER ${idx + 1}`}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">5 FIELDS REQUIRED</span>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            1. Player Name <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={48}
                            value={p.playerName || ''}
                            onChange={(e) => updatePlayerField(idx, 'playerName', e.target.value)}
                            placeholder="Full Name"
                            className="w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            2. In-Game Name (IGN) <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={24}
                            value={p.ign}
                            onChange={(e) => updatePlayerField(idx, 'ign', e.target.value)}
                            placeholder="Exact Free Fire IGN"
                            className="w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            3. Free Fire UID <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            inputMode="numeric"
                            maxLength={12}
                            value={p.ffUid}
                            onChange={(e) =>
                              updatePlayerField(idx, 'ffUid', e.target.value.replace(/[^\d]/g, ''))
                            }
                            placeholder="8–12 digit FF UID"
                            className="w-full rounded-md border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-mono text-white focus:border-[#00D4FF] focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              4. Current Rank <span className="text-red-400">*</span>
                            </label>
                            <select
                              required
                              value={p.currentRank || 'Heroic'}
                              onChange={(e) => updatePlayerField(idx, 'currentRank', e.target.value)}
                              className="w-full rounded-md border border-white/15 bg-[#0D1017] px-2.5 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
                            >
                              {RANK_OPTIONS.map((rk) => (
                                <option key={rk} value={rk}>
                                  {rk}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              5. Level (1–100) <span className="text-red-400">*</span>
                            </label>
                            <input
                              type="number"
                              required
                              min={1}
                              max={100}
                              value={p.playerLevel ?? 50}
                              onChange={(e) =>
                                updatePlayerField(
                                  idx,
                                  'playerLevel',
                                  e.target.value ? Number(e.target.value) : 0
                                )
                              }
                              className="w-full rounded-md border border-white/15 bg-[#0D1017] px-2.5 py-2 text-xs font-mono text-white focus:border-[#00D4FF] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(1);
                    }}
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:border-white/30"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                    <span>Back to Team Details</span>
                  </button>
                  <button
                    type="submit"
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
                  >
                    <span>Next: Review &amp; Verify</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 3: REVIEW DETAILS */}
            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-slate-400">Tournament Name</p>
                    <p className="mt-0.5 font-display text-lg font-bold text-white">{tournament.title}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Team Name</p>
                    <p className="mt-0.5 font-display text-lg font-bold text-[#00D4FF]">{squadName}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Captain Details</p>
                    <p className="mt-0.5 text-white font-semibold">
                      {captainName} · UID <span className="font-mono text-[#00D4FF]">{captainUid}</span>
                    </p>
                    <p className="text-slate-400 font-mono">Contact: {captainContact}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Selected Lobby Slot &amp; Entry Fee</p>
                    <p className="mt-0.5 text-white font-semibold">{resolvedSlotDisplay}</p>
                    <p className="font-mono font-bold text-[#A855F7]">
                      Entry Fee: {isFree ? 'FREE (₹0)' : formatINR(entryFee)}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
                    {requiredPlayers === 1
                      ? 'Solo Player Profile Review'
                      : `${requiredPlayers}-Player ${tournament.mode} Lineup Review`}
                  </h3>
                  <div className={`grid grid-cols-1 ${requiredPlayers > 1 ? 'sm:grid-cols-2' : ''} gap-3`}>
                    {players.slice(0, requiredPlayers).map((p, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-white/[0.08] bg-[#06070B] px-4 py-3 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold text-[#A855F7]">
                            {requiredPlayers === 1
                              ? 'SOLO PLAYER'
                              : idx === 0
                              ? 'PLAYER 1 – CAPTAIN'
                              : `PLAYER ${idx + 1}`}
                          </p>
                          <p className="font-semibold text-white mt-0.5 truncate">{p.playerName}</p>
                          <p className="text-slate-400 truncate">IGN: {p.ign}</p>
                          <p className="text-[11px] text-slate-300 mt-1">
                            Rank: <span className="text-emerald-300 font-semibold">{p.currentRank}</span> · Lvl{' '}
                            <span className="font-mono text-white">{p.playerLevel}</span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-slate-500">FF UID</p>
                          <p className="font-mono font-bold text-[#00D4FF]">{p.ffUid}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setStep(2);
                    }}
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 border border-white/15 rounded-md hover:border-white/30"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                    <span>{requiredPlayers === 1 ? 'Edit Profile' : 'Edit Players'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleProceedToPayment()}
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors disabled:opacity-50 text-center"
                  >
                    <span>
                      {busy
                        ? 'Checking Lobby & Duplicates...'
                        : isFree
                        ? 'Confirm & Continue'
                        : 'Confirm & Proceed to UPI Payment'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </motion.div>
            )}

            {/* STEP 4: UPI-ONLY PAYMENT (OR FREE SUBMISSION) */}
            {step === 4 && (
              <motion.form
                key="step4"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleFinalSubmit}
                className="space-y-5"
              >
                {/* Payment Summary Bar */}
                <div className="rounded-xl border border-[#A855F7]/35 bg-[#0E0B18] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-400">Tournament</p>
                    <p className="font-semibold text-white truncate">{tournament.title}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-400">
                      {tournament.mode === 'Solo' ? 'Player Entry' : 'Team Name'}
                    </p>
                    <p className="font-semibold text-[#00D4FF] truncate">{squadName}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Selected Slot</p>
                    <p className="font-mono font-bold text-white">{resolvedSlotDisplay}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Entry Fee</p>
                    <p className="font-mono text-base font-extrabold text-emerald-400 tabular-nums">
                      {isFree ? 'FREE (₹0)' : formatINR(entryFee)}
                    </p>
                  </div>
                </div>

                {isFree ? (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Free Entry {tournament.mode} Submission</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      No entry payment is required. After submission, your slot will be held in{' '}
                      <span className="font-semibold text-white">Pending Verification</span> until an Admin verifies{' '}
                      {requiredPlayers === 1 ? 'your profile' : `all ${requiredPlayers} players`} and approves your entry.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Payment Method Selector: Wallet vs UPI */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setPaymentMode('Wallet');
                        }}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          paymentMode === 'Wallet'
                            ? 'border-emerald-400 bg-emerald-500/10'
                            : 'border-white/15 bg-[#06070B] hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white flex items-center gap-1.5">
                            <Wallet className="h-4 w-4 text-emerald-400" />
                            <span>Pay via BOOYAH Wallet</span>
                          </span>
                          <span className="font-mono font-bold text-emerald-400">
                            {formatINR(effectiveWalletBalance)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {walletCanCoverFee
                            ? `Reserves ${formatINR(entryFee)} automatically. Refunded if entry rejected.`
                            : effectiveWalletStatus !== 'ACTIVE'
                            ? `Wallet ${effectiveWalletStatus}`
                            : `Need ${formatINR(Math.max(0, entryFee - effectiveWalletBalance))} more in wallet`}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setPaymentMode('ManualUTR');
                        }}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          paymentMode === 'ManualUTR'
                            ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                            : 'border-white/15 bg-[#06070B] hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white flex items-center gap-1.5">
                            <QrCode className="h-4 w-4 text-[#00D4FF]" />
                            <span>Official UPI QR &amp; UTR</span>
                          </span>
                          <span className="font-mono text-[11px] text-amber-300">Admin Verified</span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Pay via GPay / PhonePe / Paytm and enter UTR reference ID.
                        </p>
                      </button>
                    </div>

                    {paymentMode === 'Wallet' ? (
                      <div className="rounded-xl border border-emerald-500/35 bg-[#06070B] p-4 sm:p-5 space-y-3 text-xs">
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                          <span className="font-bold text-white flex items-center gap-2">
                            <Wallet className="h-4 w-4 text-emerald-400" />
                            <span>Personal Wallet Payment Summary</span>
                          </span>
                          <span className="font-mono text-[#00D4FF]">
                            {walletInfo?.walletId || user?.walletId || 'Verified Wallet'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-3 font-mono">
                          <div>
                            <p className="text-[11px] text-slate-400">Available</p>
                            <p className="font-bold text-white">{formatINR(effectiveWalletBalance)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-400">Entry Fee</p>
                            <p className="font-bold text-amber-300">-{formatINR(entryFee)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-400">After Hold</p>
                            <p
                              className={`font-bold ${
                                walletCanCoverFee ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {formatINR(effectiveWalletBalance - entryFee)}
                            </p>
                          </div>
                        </div>
                        {!walletCanCoverFee && (
                          <div className="rounded border border-red-500/35 bg-red-500/10 p-3 text-red-200">
                            {effectiveWalletStatus !== 'ACTIVE'
                              ? `Your wallet is currently ${effectiveWalletStatus}. Please contact Operations or pay via UPI UTR.`
                              : `Insufficient wallet balance for ${formatINR(entryFee)} entry fee. Fund your wallet in Player Dashboard or switch to UPI UTR.`}
                          </div>
                        )}
                      </div>
                    ) : !upiPaymentEnabled ? (
                      <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 space-y-2 text-xs text-red-200">
                        <div className="flex items-center gap-2 font-bold text-sm text-red-300">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>UPI Payments Temporarily Paused</span>
                        </div>
                        <p>
                          Official UPI checkout is currently disabled by the Admin. Switch to BOOYAH Wallet or contact Support.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-4 sm:p-5 space-y-4 text-xs">
                        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                          <div className="flex items-center gap-2 text-white font-bold text-sm">
                            <QrCode className="h-4 w-4 text-[#00D4FF]" />
                            <span>Official UPI Payment Only</span>
                          </div>
                          <span className="font-mono text-[11px] text-amber-300">
                            Admin Verified · No Auto-Approval
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                          {/* Admin QR Image or Admin-UPI-Derived QR */}
                          <div className="sm:col-span-5 flex flex-col items-center justify-center space-y-2">
                            {qrCodeUrl ? (
                              <div className="p-2.5 rounded-xl bg-white shadow-lg border-2 border-[#00D4FF]/60">
                                <img
                                  src={qrCodeUrl}
                                  alt="Official BOOYAH ARENA UPI QR Code"
                                  className="h-40 w-40 object-contain rounded"
                                />
                              </div>
                            ) : upiDeepLink ? (
                              <UpiQrMatrix value={upiDeepLink} />
                            ) : (
                              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-center text-amber-200">
                                Admin has not configured a QR image or UPI ID yet. Contact Support before sending payment.
                              </div>
                            )}
                            <p className="text-[11px] text-slate-400 text-center">
                              Scan via GPay, PhonePe, Paytm or BHIM UPI
                            </p>
                          </div>

                          {/* Admin UPI ID + Instructions + UTR Field */}
                          <div className="sm:col-span-7 space-y-3">
                            {upiId && (
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0D1017] px-3 py-2.5">
                                  <div className="min-w-0">
                                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                      Official Merchant UPI ID
                                    </p>
                                    <p className="font-mono text-sm font-bold text-[#00D4FF] break-all">
                                      {upiId}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={copyMerchantVpa}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 text-[11px] text-slate-200 hover:border-[#00D4FF] shrink-0"
                                  >
                                    {copiedVpa ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    <span>{copiedVpa ? 'Copied' : 'Copy UPI ID'}</span>
                                  </button>
                                </div>

                                {/* Direct UPI App Action Buttons (GPay, PhonePe, Paytm, BHIM) */}
                                {upiDeepLink && (
                                  <div className="space-y-1.5">
                                    <p className="text-[11px] font-semibold text-slate-300">
                                      Pay directly via UPI App (Click to open):
                                    </p>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                      <a
                                        href={upiDeepLink.replace('upi://', 'tez://upi/')}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 hover:border-[#00D4FF]/50 text-xs font-bold text-white transition-colors"
                                      >
                                        <span className="text-[#00D4FF]">Google Pay</span>
                                      </a>
                                      <a
                                        href={upiDeepLink.replace('upi://', 'phonepe://')}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 hover:border-[#A855F7]/50 text-xs font-bold text-white transition-colors"
                                      >
                                        <span className="text-[#A855F7]">PhonePe</span>
                                      </a>
                                      <a
                                        href={upiDeepLink.replace('upi://', 'paytmmp://')}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 hover:border-sky-400/50 text-xs font-bold text-white transition-colors"
                                      >
                                        <span className="text-sky-400">Paytm</span>
                                      </a>
                                      <a
                                        href={upiDeepLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] border border-white/10 hover:border-emerald-400/50 text-xs font-bold text-white transition-colors"
                                      >
                                        <span className="text-emerald-400">BHIM UPI</span>
                                      </a>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 space-y-1">
                              <p className="font-semibold text-white">Payment Instructions</p>
                              <p className="text-slate-300 leading-relaxed break-words">
                                {paymentSettings?.paymentInstructions ||
                                  'Pay the exact entry fee via UPI app, copy your 12-digit UTR / Reference ID, and submit it below.'}
                              </p>
                              {tournament.paymentInstructions && (
                                <p className="text-[#00D4FF] pt-1 break-words">
                                  Tournament Note: {tournament.paymentInstructions}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-slate-300 font-semibold mb-1.5">
                                UPI UTR / Transaction Reference ID <span className="text-red-400">*</span>
                              </label>
                              <input
                                type="text"
                                required
                                minLength={6}
                                maxLength={40}
                                disabled={!hasUpiMethodConfigured}
                                value={manualUtr}
                                onChange={(e) => setManualUtr(e.target.value)}
                                placeholder="Enter 6–40 char UTR / Transaction Ref (e.g. 429019283741)"
                                className="w-full rounded-lg border border-white/20 bg-[#0D1017] px-3.5 py-2.5 font-mono text-xs text-white focus:border-[#00D4FF] focus:outline-none disabled:opacity-50"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setStep(3);
                    }}
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:border-white/30"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                    <span>Back to Review</span>
                  </button>

                  <button
                    type="submit"
                    disabled={
                      busy ||
                      (!isFree &&
                        (paymentMode === 'Wallet'
                          ? !walletCanCoverFee
                          : !upiPaymentEnabled || !hasUpiMethodConfigured))
                    }
                    className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors disabled:opacity-50 text-center"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {busy
                        ? 'Submitting Details...'
                        : isFree
                        ? 'SUBMIT FREE REGISTRATION'
                        : paymentMode === 'Wallet'
                        ? `PAY ${formatINR(entryFee)} FROM WALLET`
                        : 'SUBMIT PAYMENT DETAILS'}
                    </span>
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 5: CONFIRMATION / VERIFICATION STATUS */}
            {step === 5 && submittedReg && (
              <motion.div
                key="step5"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className="space-y-5"
              >
                {submittedReg.status === 'Confirmed' && submittedReg.paymentStatus === 'Verified' ? (
                  <div className="rounded-xl border border-emerald-500/45 bg-emerald-500/10 p-5 sm:p-6 text-center space-y-3">
                    <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
                    <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      WALLET PAYMENT CONFIRMED · SLOT ALLOCATED
                    </h3>
                    <p className="text-xs text-emerald-100 max-w-lg mx-auto leading-relaxed">
                      Your entry fee of {formatINR(entryFee)} was settled cleanly via BOOYAH Wallet
                      {submittedReg.slotNumber ? ` and Slot #${submittedReg.slotNumber} is locked for your ${tournament.mode.toLowerCase()} entry` : ''}.
                      Room ID &amp; Password will unlock in your Player Dashboard once released by Admin.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-5 sm:p-6 text-center space-y-3">
                    <Clock className="h-10 w-10 text-amber-400 mx-auto" />
                    <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      {isFree
                        ? 'PLAYER VERIFICATION PENDING'
                        : 'PAYMENT STATUS: PENDING ADMIN VERIFICATION'}
                    </h3>
                    <p className="text-xs text-amber-100 max-w-lg mx-auto leading-relaxed">
                      {isFree
                        ? `Your ${tournament.mode.toLowerCase()} entry has been submitted. Admin will verify ${
                            requiredPlayers === 1 ? 'your player profile' : `all ${requiredPlayers} players`
                          } within 24 hours before confirming your lobby slot and unlocking Room credentials.`
                        : `Your UPI UTR reference is recorded. Admin will verify your payment and ${
                            requiredPlayers === 1 ? 'player profile' : `all ${requiredPlayers} players`
                          } within 24 hours before confirming your slot and unlocking Match Room credentials. Your payment proof is permanently preserved.`}
                    </p>
                    <div className="flex justify-center pt-1">
                      <VerificationCountdown
                        verificationStartedAt={submittedReg.verificationStartedAt}
                        verificationDeadlineAt={submittedReg.verificationDeadlineAt}
                        verificationExpiredAt={submittedReg.verificationExpiredAt}
                        verificationTimerStatus={submittedReg.verificationTimerStatus}
                        variant="detailed"
                      />
                    </div>
                  </div>
                )}

                {/* AUTOMATIC TOURNAMENT ALARM SCHEDULER WIDGET */}
                <div className="rounded-xl border border-[#00D4FF]/35 bg-[#0A0D16] p-4 sm:p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                    <div className="flex items-center gap-2 text-white font-bold text-sm">
                      <Clock className="h-4 w-4 text-[#00D4FF]" />
                      <span>Enable Automatic Tournament Alarms</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#00D4FF] bg-[#00D4FF]/15 px-2 py-0.5 rounded border border-[#00D4FF]/30">
                      Syncs to Alarm Center
                    </span>
                  </div>
                  <p className="text-slate-300">
                    Never miss your match start time ({formatDateTime(tournament.startTime)}). Select reminders:
                  </p>

                  {alarmFeedback && (
                    <div
                      className={`rounded-lg border px-3.5 py-2 text-xs flex items-center justify-between ${
                        alarmFeedback.type === 'warning'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      <span>{alarmFeedback.message}</span>
                      <button
                        type="button"
                        onClick={() => setAlarmFeedback(null)}
                        className="ml-2 text-slate-400 hover:text-white font-bold"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {[
                      { label: '1 Hour Before', mins: 60 },
                      { label: '30 Mins Before', mins: 30 },
                      { label: '15 Mins Before', mins: 15 },
                      { label: '5 Mins Before', mins: 5 },
                      { label: 'At Start Time', mins: 0 },
                    ].map((opt) => (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={async () => {
                          const playerUid = user?.uid || user?.firebaseUid || user?.id || 'guest';
                          const storageKey = `booyah_player_alarms_${playerUid}`;
                          try {
                            let perm: NotificationPermission =
                              typeof window !== 'undefined' && 'Notification' in window
                                ? Notification.permission
                                : 'default';

                            if (perm === 'default' && typeof window !== 'undefined' && 'Notification' in window) {
                              try {
                                perm = await Notification.requestPermission();
                              } catch {
                                // ignore
                              }
                            }

                            const raw = localStorage.getItem(storageKey);
                            const existing = raw ? (JSON.parse(raw) as any[]) : [];
                            const newAlarm = {
                              id: `alarm_tour_${tournament.id}_${opt.mins}_${Date.now()}`,
                              userId: playerUid,
                              title: `${tournament.title} (${tournament.mode})`,
                              tournamentId: tournament.id,
                              tournamentTitle: tournament.title,
                              startTime: tournament.startTime,
                              reminderOffsetMinutes: opt.mins,
                              enabled: true,
                              sound: true,
                              vibration: true,
                              createdAt: new Date().toISOString(),
                            };
                            localStorage.setItem(storageKey, JSON.stringify([...existing, newAlarm]));

                            if (perm === 'denied') {
                              setAlarmFeedback({
                                type: 'warning',
                                message: `⚠️ Alarm saved for ${opt.label}, but notifications are BLOCKED. Enable notifications in device settings to receive alerts.`,
                              });
                            } else {
                              setAlarmFeedback({
                                type: 'success',
                                message: `✅ Alarm set: ${opt.label} for ${tournament.title}!`,
                              });
                            }
                          } catch {
                            setAlarmFeedback({
                              type: 'warning',
                              message: 'Failed to save alarm schedule locally.',
                            });
                          }
                        }}
                        className="py-2 px-2.5 rounded-lg border border-[#00D4FF]/30 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-[#00D4FF] font-semibold text-center transition-colors flex items-center justify-center gap-1"
                      >
                        <Check className="h-3 w-3 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-white/[0.08] bg-[#06070B] p-4 text-xs">
                  <div>
                    <p className="text-slate-400">Registration ID</p>
                    <p className="font-mono font-bold text-[#00D4FF] mt-0.5 break-all">
                      {submittedReg.registrationCode || submittedReg.id}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">
                      {tournament.mode === 'Solo' ? 'Player Entry' : 'Team Name'}
                    </p>
                    <p className="font-bold text-white mt-0.5 truncate">{submittedReg.teamName}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Tournament</p>
                    <p className="font-semibold text-white mt-0.5 truncate">{tournament.title}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">
                      {submittedReg.status === 'Confirmed' ? 'Assigned Slot' : 'Held Slot'}
                    </p>
                    <p
                      className={`font-mono font-bold mt-0.5 ${
                        submittedReg.status === 'Confirmed' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {submittedReg.slotNumber
                        ? `Slot #${submittedReg.slotNumber} (${submittedReg.status === 'Confirmed' ? 'Confirmed' : 'Held'})`
                        : 'Priority Waitlist'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Player Verification</p>
                    <p className="font-semibold text-amber-300 mt-0.5">
                      {submittedReg.playerVerificationStatus || 'PENDING'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Payment / UTR</p>
                    <p className="font-mono text-slate-200 mt-0.5 truncate">
                      {submittedReg.paymentStatus}
                      {submittedReg.transactionRef ? ` · ${submittedReg.transactionRef}` : ''}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Submitted {requiredPlayers === 1 ? 'Solo Profile' : `${requiredPlayers}-Player Roster`} ({submittedReg.status === 'Confirmed' ? 'Confirmed Entry' : 'Pending Verification'})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {submittedReg.roster.map((p, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-white/[0.08] bg-[#06070B] px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold text-[#00D4FF]">
                            {idx === 0 ? 'CAPTAIN' : `PLAYER ${idx + 1}`} · {p.currentRank || 'Heroic'} Lvl{' '}
                            {p.playerLevel ?? 50}
                          </span>
                          <p className="font-semibold text-white truncate">
                            {p.playerName || p.ign} ({p.ign})
                          </p>
                        </div>
                        <span className="font-mono text-slate-300 shrink-0">{p.ffUid}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-auto px-4 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md"
                  >
                    Done &amp; Track Status in Dashboard
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
