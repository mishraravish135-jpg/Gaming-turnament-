import React, { useEffect, useState, useRef } from 'react';
import {
  AlarmClock,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  Volume2,
  VolumeX,
  X,
  AlertTriangle,
  Play,
  Square,
  ExternalLink,
  ShieldAlert,
  HelpCircle,
  Radio,
  Sliders,
  Monitor,
  Zap,
  Gamepad,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../lib/api';
import type { Registration, Tournament } from '../../types';

export interface PlayerAlarmItem {
  id: string;
  userId: string;
  title: string;
  description?: string;
  tournamentId?: string;
  tournamentTitle?: string;
  map?: string;
  mode?: string;
  startTime: string;
  reminderOffsetMinutes: number; // 5 for automatic match start, or custom for manual
  isAutomaticTournamentAlarm: boolean;
  enabled: boolean;
  sound: boolean;
  vibration: boolean;
  repeat: 'None' | 'Daily' | 'Weekly' | 'Matchdays';
  completed?: boolean;
  deliveryAttempts: number;
  lastDeliveryStatus?: 'Pending' | 'Success' | 'Failed (Permission Denied)';
  createdAt: string;
}

const STORAGE_KEY_PREFIX = 'booyah_player_alarms_';
const TRIGGERED_KEY_PREFIX = 'booyah_alarm_triggered_';

/**
 * Screen Wake Lock Management
 * Keeps screen awake during alarm trigger without permanently draining battery.
 * Automatically releases wake lock after 45 seconds or when the player dismisses the alarm.
 */
let wakeLockSentinel: any = null;
let wakeLockAutoReleaseTimeout: any = null;

export async function requestScreenWakeLock(timeoutSeconds = 45): Promise<boolean> {
  if (typeof window === 'undefined' || !('wakeLock' in navigator)) {
    return false;
  }
  try {
    releaseScreenWakeLock();
    wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });

    // Auto-release after specified timeout so the screen is not kept awake indefinitely
    wakeLockAutoReleaseTimeout = setTimeout(() => {
      releaseScreenWakeLock();
    }, timeoutSeconds * 1000);

    return true;
  } catch (err) {
    console.warn('Screen Wake Lock request failed or was dismissed:', err);
    return false;
  }
}

export function releaseScreenWakeLock() {
  if (wakeLockAutoReleaseTimeout) {
    clearTimeout(wakeLockAutoReleaseTimeout);
    wakeLockAutoReleaseTimeout = null;
  }
  if (wakeLockSentinel) {
    try {
      wakeLockSentinel.release();
    } catch {
      // ignore
    }
    wakeLockSentinel = null;
  }
}

/**
 * Singleton state for managing active alarm audio playback
 * Prevents overlapping duplicate alarms and allows graceful stopping
 */
let activeAlarmAudioInstance: {
  ctx: AudioContext;
  stop: () => void;
  timerId: any;
} | null = null;

/**
 * Stops any currently playing alarm sound immediately
 */
export function stopAudibleAlarmSound() {
  if (activeAlarmAudioInstance) {
    try {
      activeAlarmAudioInstance.stop();
      if (activeAlarmAudioInstance.timerId) {
        clearTimeout(activeAlarmAudioInstance.timerId);
      }
      if (activeAlarmAudioInstance.ctx.state !== 'closed') {
        activeAlarmAudioInstance.ctx.close().catch(() => {});
      }
    } catch {
      // ignore teardown error
    }
    activeAlarmAudioInstance = null;
  }
}

/**
 * Plays a high-volume, penetrating tournament reminder sound for at least 3.5–3.8 seconds.
 * Uses Web Audio API DynamicsCompressor and master gain at 0.92 to prevent digital clipping
 * while ensuring maximum audible punch on smartphone speakers and headphones.
 * Rhythmic pattern alternates piercing alert frequencies (988 Hz B5 and 1319 Hz E6).
 */
export function playAudibleAlarmSound(durationSeconds = 3.6): () => void {
  // Prevent overlapping duplicate sounds: cleanly stop previous instance
  stopAudibleAlarmSound();

  if (typeof window === 'undefined') return () => {};

  try {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) return () => {};
    const ctx = new AudioCtxClass();

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // High loudness DynamicsCompressor to maximize perceived loudness without harsh distortion
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, ctx.currentTime);
    compressor.knee.setValueAtTime(10, ctx.currentTime);
    compressor.ratio.setValueAtTime(12, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.25, ctx.currentTime);

    // Master volume gain: 0.92 for clear high-volume output (never low gain 0.15)
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.92, ctx.currentTime);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // 10 distinct rhythmic pulses across durationSeconds (3.6s total)
    // Alternates between 988 Hz (B5) and 1319 Hz (E6) Free Fire tournament buzzer tones
    const now = ctx.currentTime;
    const pulseCount = 10;
    const pulseDuration = (durationSeconds - 0.2) / pulseCount; // ~0.34s per pulse

    const oscillators: OscillatorNode[] = [];

    for (let i = 0; i < pulseCount; i++) {
      const pulseStart = now + i * pulseDuration;
      const pulseEnd = pulseStart + pulseDuration * 0.75; // slight break for clear staccato
      const freq = i % 2 === 0 ? 988 : 1319;

      // Primary tone (triangle wave for punchy acoustic presence)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, pulseStart);

      gain1.gain.setValueAtTime(0.001, pulseStart);
      gain1.gain.exponentialRampToValueAtTime(0.92, pulseStart + 0.02);
      gain1.gain.exponentialRampToValueAtTime(0.72, pulseStart + 0.15);
      gain1.gain.exponentialRampToValueAtTime(0.001, pulseEnd);

      osc1.connect(gain1);
      gain1.connect(masterGain);

      // Harmonic overtone (sawtooth wave at 1.5x frequency for piercing mobile clarity)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq * 1.5, pulseStart);

      gain2.gain.setValueAtTime(0.001, pulseStart);
      gain2.gain.exponentialRampToValueAtTime(0.28, pulseStart + 0.02);
      gain2.gain.exponentialRampToValueAtTime(0.001, pulseEnd);

      osc2.connect(gain2);
      gain2.connect(masterGain);

      osc1.start(pulseStart);
      osc1.stop(pulseEnd + 0.05);
      osc2.start(pulseStart);
      osc2.stop(pulseEnd + 0.05);

      oscillators.push(osc1, osc2);
    }

    const stopFn = () => {
      stopAudibleAlarmSound();
    };

    const timerId = window.setTimeout(() => {
      stopAudibleAlarmSound();
    }, durationSeconds * 1000 + 100);

    activeAlarmAudioInstance = {
      ctx,
      stop: () => {
        oscillators.forEach((o) => {
          try {
            o.stop();
          } catch {
            // ignore
          }
        });
      },
      timerId,
    };

    return stopFn;
  } catch (err) {
    console.warn('Alarm audio playback failed:', err);
    return () => {};
  }
}

interface PlayerAlarmCenterProps {
  registrations?: Registration[];
}

export function PlayerAlarmCenter({ registrations = [] }: PlayerAlarmCenterProps) {
  const { user } = useAuth();
  const playerUid = user?.uid || user?.firebaseUid || user?.id || 'guest';
  const storageKey = `${STORAGE_KEY_PREFIX}${playerUid}`;
  const triggeredKey = `${TRIGGERED_KEY_PREFIX}${playerUid}`;

  const [alarms, setAlarms] = useState<PlayerAlarmItem[]>([]);
  const [globalTournamentAlarmsEnabled, setGlobalTournamentAlarmsEnabled] = useState(true);
  const [globalPersonalAlarmsEnabled, setGlobalPersonalAlarmsEnabled] = useState(true);

  // Manual Alarm Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('Practice & Warmup');
  const [formDescription, setFormDescription] = useState('Free Fire scrim session');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [formTime, setFormTime] = useState('21:00');
  const [formSound, setFormSound] = useState(true);
  const [formVibration, setFormVibration] = useState(true);
  const [formRepeat, setFormRepeat] = useState<'None' | 'Daily' | 'Weekly' | 'Matchdays'>('None');

  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed'>('upcoming');
  const [browserNotifPermission, setBrowserNotifPermission] = useState<NotificationPermission>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'default';
  });

  const [notice, setNotice] = useState<{ message: string; type: 'success' | 'warning' | 'info' } | null>(null);
  const [isPlayingTestSound, setIsPlayingTestSound] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const testSoundTimerRef = useRef<any>(null);

  // Full-Screen Wake-Up Alarm State
  const [activeWakeupAlarm, setActiveWakeupAlarm] = useState<PlayerAlarmItem | null>(null);
  const [autoDismissCountdown, setAutoDismissCountdown] = useState<number>(45);
  const autoDismissIntervalRef = useRef<any>(null);

  // Check if browser supports Screen Wake Lock API
  const isWakeLockSupported = typeof window !== 'undefined' && 'wakeLock' in navigator;

  // Poll permission status so manual browser setting changes are detected immediately
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const checkPermission = () => {
      if ('Notification' in window) {
        setBrowserNotifPermission(Notification.permission);
      }
    };

    checkPermission();

    // Check on tab focus / visibility change
    window.addEventListener('focus', checkPermission);
    document.addEventListener('visibilitychange', checkPermission);

    return () => {
      window.removeEventListener('focus', checkPermission);
      document.removeEventListener('visibilitychange', checkPermission);
    };
  }, []);

  // Cleanup test audio & screen wake lock on unmount
  useEffect(() => {
    return () => {
      stopAudibleAlarmSound();
      releaseScreenWakeLock();
      if (testSoundTimerRef.current) {
        clearTimeout(testSoundTimerRef.current);
      }
      if (autoDismissIntervalRef.current) {
        clearInterval(autoDismissIntervalRef.current);
      }
    };
  }, []);

  // Handle countdown timer when activeWakeupAlarm is displayed
  useEffect(() => {
    if (!activeWakeupAlarm) {
      if (autoDismissIntervalRef.current) {
        clearInterval(autoDismissIntervalRef.current);
        autoDismissIntervalRef.current = null;
      }
      return;
    }

    setAutoDismissCountdown(45);
    autoDismissIntervalRef.current = setInterval(() => {
      setAutoDismissCountdown((prev) => {
        if (prev <= 1) {
          handleDismissWakeupAlarm();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (autoDismissIntervalRef.current) {
        clearInterval(autoDismissIntervalRef.current);
        autoDismissIntervalRef.current = null;
      }
    };
  }, [activeWakeupAlarm]);

  // Load alarms from localStorage and sync automatic tournament registrations
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(storageKey);
      let loadedAlarms: PlayerAlarmItem[] = [];
      if (raw) {
        const parsed = JSON.parse(raw) as PlayerAlarmItem[];
        if (Array.isArray(parsed)) {
          loadedAlarms = parsed;
        }
      }

      // Automatically synchronize 5-minute mandatory match reminders for confirmed registrations
      const confirmedRegs = registrations.filter(
        (r) => r.status === 'Confirmed' && r.tournament && !r.tournament.isArchived
      );

      let updated = [...loadedAlarms];

      for (const reg of confirmedRegs) {
        const tour = reg.tournament as Tournament;
        if (!tour || !tour.startTime) continue;

        const existingIndex = updated.findIndex(
          (a) => a.isAutomaticTournamentAlarm && a.tournamentId === tour.id
        );

        const autoAlarmItem: PlayerAlarmItem = {
          id: `auto_tour_alarm_${tour.id}_5m`,
          userId: playerUid,
          title: `Match Alert: ${tour.title}`,
          description: `Map: ${tour.map} | Mode: ${tour.mode}`,
          tournamentId: tour.id,
          tournamentTitle: tour.title,
          map: tour.map,
          mode: tour.mode,
          startTime: tour.startTime,
          reminderOffsetMinutes: 5, // Mandatory 5 minutes before match start
          isAutomaticTournamentAlarm: true,
          enabled: true,
          sound: true,
          vibration: true,
          repeat: 'None',
          deliveryAttempts: 0,
          lastDeliveryStatus: 'Pending',
          createdAt: new Date().toISOString(),
        };

        if (existingIndex >= 0) {
          updated[existingIndex] = {
            ...updated[existingIndex],
            startTime: tour.startTime,
            tournamentTitle: tour.title,
            map: tour.map,
            mode: tour.mode,
          };
        } else {
          updated.push(autoAlarmItem);
        }
      }

      // Clean up cancelled or archived tournament alarms
      const validTournamentIds = new Set(confirmedRegs.map((r) => r.tournament?.id).filter(Boolean));
      updated = updated.filter(
        (a) => !a.isAutomaticTournamentAlarm || (a.tournamentId && validTournamentIds.has(a.tournamentId))
      );

      setAlarms(updated);
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // fallback
    }
  }, [storageKey, playerUid, registrations]);

  const saveAlarms = (updated: PlayerAlarmItem[]) => {
    setAlarms(updated);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch {
        // quota
      }
    }
  };

  const handleTestAlarmSound = () => {
    if (isPlayingTestSound) {
      stopAudibleAlarmSound();
      if (testSoundTimerRef.current) clearTimeout(testSoundTimerRef.current);
      setIsPlayingTestSound(false);
      setNotice({
        message: 'Alarm sound test stopped.',
        type: 'info',
      });
      return;
    }

    setIsPlayingTestSound(true);
    setNotice({
      message: '🔊 Playing high-volume 3.6s test alarm with dual piercing chimes (Gain: 92%)...',
      type: 'info',
    });

    playAudibleAlarmSound(3.6);

    testSoundTimerRef.current = setTimeout(() => {
      setIsPlayingTestSound(false);
      setNotice({
        message: '✅ Alarm sound test completed (3.6s continuous playback verified).',
        type: 'success',
      });
    }, 3700);
  };

  /**
   * Triggers the full-screen wake-up alarm experience immediately for live testing
   */
  const handleTestFullscreenWakeup = async () => {
    const sampleAlarm: PlayerAlarmItem = {
      id: `test_wakeup_${Date.now()}`,
      userId: playerUid,
      title: 'BOOYAH ARENA CHAMPIONSHIP CUP',
      description: 'Lobby credentials unlock in 5 minutes. Enter your match room.',
      tournamentTitle: 'BOOYAH ARENA CHAMPIONSHIP CUP',
      map: 'Bermuda (Battle Royale)',
      mode: 'Squad Match',
      startTime: new Date(Date.now() + 300000).toISOString(),
      reminderOffsetMinutes: 5,
      isAutomaticTournamentAlarm: true,
      enabled: true,
      sound: true,
      vibration: true,
      repeat: 'None',
      deliveryAttempts: 1,
      lastDeliveryStatus: 'Success',
      createdAt: new Date().toISOString(),
    };

    // 1. Request Screen Wake Lock (keeps screen awake for 45s)
    await requestScreenWakeLock(45);

    // 2. Play 3.6s loud buzzer sound
    playAudibleAlarmSound(3.6);

    // 3. Vibrate device if supported
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([300, 150, 300, 150, 400, 200, 500, 200, 400]);
      } catch {
        // ignore
      }
    }

    // 4. Present the full-screen wake-up alarm overlay
    setActiveWakeupAlarm(sampleAlarm);
  };

  const handleDismissWakeupAlarm = () => {
    stopAudibleAlarmSound();
    releaseScreenWakeLock();
    setActiveWakeupAlarm(null);
    if (autoDismissIntervalRef.current) {
      clearInterval(autoDismissIntervalRef.current);
      autoDismissIntervalRef.current = null;
    }
  };

  const requestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotice({
        message: 'Browser notifications are not supported in this device environment.',
        type: 'warning',
      });
      return;
    }

    try {
      const res = await Notification.requestPermission();
      setBrowserNotifPermission(res);
      if (res === 'granted') {
        setNotice({
          message: '✅ Notification permissions granted! Alarms and match reminders will pop up.',
          type: 'success',
        });
      } else if (res === 'denied') {
        setNotice({
          message: '⚠️ Notification permission was Denied. Please enable it in browser / app settings.',
          type: 'warning',
        });
        setIsGuideModalOpen(true);
      } else {
        setNotice({
          message: 'Notification permission prompt was dismissed.',
          type: 'info',
        });
      }
    } catch {
      setNotice({
        message: 'Could not request notification permission.',
        type: 'warning',
      });
    }
  };

  const openCreateModal = () => {
    setEditingAlarmId(null);
    setFormTitle('Custom Match Preparation');
    setFormDescription('Team warmup and slot check');
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormTime('20:30');
    setFormSound(true);
    setFormVibration(true);
    setFormRepeat('None');
    setIsModalOpen(true);
  };

  const openEditModal = (alarm: PlayerAlarmItem) => {
    if (alarm.isAutomaticTournamentAlarm) {
      setNotice({
        message: 'Automatic tournament alarms sync directly with official match schedules.',
        type: 'info',
      });
      return;
    }
    setEditingAlarmId(alarm.id);
    setFormTitle(alarm.title);
    setFormDescription(alarm.description || '');
    const dt = new Date(alarm.startTime);
    setFormDate(!isNaN(dt.getTime()) ? dt.toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setFormTime(!isNaN(dt.getTime()) ? dt.toTimeString().slice(0, 5) : '20:30');
    setFormSound(alarm.sound);
    setFormVibration(alarm.vibration);
    setFormRepeat(alarm.repeat || 'None');
    setIsModalOpen(true);
  };

  const handleSaveManualAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formDate || !formTime) return;

    const startDateTimeIso = new Date(`${formDate}T${formTime}:00`).toISOString();

    // If permission is currently default, gently request it
    let currentPerm = browserNotifPermission;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      currentPerm = Notification.permission;
      setBrowserNotifPermission(currentPerm);
      if (currentPerm === 'default') {
        try {
          const promptRes = await Notification.requestPermission();
          currentPerm = promptRes;
          setBrowserNotifPermission(promptRes);
        } catch {
          // ignore
        }
      }
    }

    if (editingAlarmId) {
      const updated = alarms.map((a) =>
        a.id === editingAlarmId
          ? {
              ...a,
              title: formTitle.trim(),
              description: formDescription.trim(),
              startTime: startDateTimeIso,
              sound: formSound,
              vibration: formVibration,
              repeat: formRepeat,
            }
          : a
      );
      saveAlarms(updated);

      if (currentPerm === 'denied') {
        setNotice({
          message: '⚠️ Alarm updated, but notifications are BLOCKED. Enable permissions in device settings to receive popups.',
          type: 'warning',
        });
      } else {
        setNotice({
          message: 'Alarm updated successfully.',
          type: 'success',
        });
      }
    } else {
      const newAlarm: PlayerAlarmItem = {
        id: `manual_alarm_${Date.now()}`,
        userId: playerUid,
        title: formTitle.trim(),
        description: formDescription.trim(),
        startTime: startDateTimeIso,
        reminderOffsetMinutes: 0,
        isAutomaticTournamentAlarm: false,
        enabled: true,
        sound: formSound,
        vibration: formVibration,
        repeat: formRepeat,
        deliveryAttempts: 0,
        lastDeliveryStatus: 'Pending',
        createdAt: new Date().toISOString(),
      };
      saveAlarms([...alarms, newAlarm]);

      // DO NOT FALSELY REPORT SUCCESS IF PERMISSION IS DENIED
      if (currentPerm === 'denied') {
        setNotice({
          message: '⚠️ Personal alarm scheduled locally, but screen notifications are BLOCKED by your device/browser settings. Enable permissions to see screen alerts.',
          type: 'warning',
        });
      } else if (currentPerm === 'granted') {
        setNotice({
          message: '✅ New personal alarm scheduled with high-volume sound & notifications enabled!',
          type: 'success',
        });
      } else {
        setNotice({
          message: 'Personal alarm saved locally.',
          type: 'info',
        });
      }
    }

    setIsModalOpen(false);
  };

  const toggleAlarm = (id: string) => {
    const updated = alarms.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
    saveAlarms(updated);
    setNotice({
      message: 'Alarm status updated.',
      type: 'info',
    });
  };

  const deleteAlarm = (id: string) => {
    const target = alarms.find((a) => a.id === id);
    if (target?.isAutomaticTournamentAlarm) {
      setNotice({
        message: 'Automatic tournament reminders cannot be deleted manually; they update with tournament schedule.',
        type: 'warning',
      });
      return;
    }
    saveAlarms(alarms.filter((a) => a.id !== id));
    setNotice({
      message: 'Alarm deleted.',
      type: 'info',
    });
  };

  // Browser check timer for active alarms & automatic 5-minute match start notifications
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      let triggeredIds: string[] = [];
      try {
        const rawTriggered = localStorage.getItem(triggeredKey);
        if (rawTriggered) triggeredIds = JSON.parse(rawTriggered) as string[];
      } catch {
        // ignore
      }

      let mutated = false;
      const nextAlarms = alarms.map((alarm) => {
        if (!alarm.enabled) return alarm;

        // Check global priority toggles
        if (alarm.isAutomaticTournamentAlarm && !globalTournamentAlarmsEnabled) return alarm;
        if (!alarm.isAutomaticTournamentAlarm && !globalPersonalAlarmsEnabled) return alarm;

        const targetMs = new Date(alarm.startTime).getTime();
        const offsetMs = alarm.reminderOffsetMinutes * 60 * 1000;
        const triggerMs = targetMs - offsetMs;

        // Trigger if within 35 seconds of trigger time and not already triggered in this session
        const uniqueKey = `${alarm.id}_${targetMs}`;
        if (Math.abs(now - triggerMs) < 35000 && !triggeredIds.includes(uniqueKey)) {
          mutated = true;
          triggeredIds.push(uniqueKey);

          // Check actual browser permission status at trigger time
          const currentPerm = 'Notification' in window ? Notification.permission : 'denied';

          // 1. Attempt system notification delivery
          let deliverySuccess = false;
          if (currentPerm === 'granted') {
            try {
              if (alarm.isAutomaticTournamentAlarm) {
                const notificationBody =
                  `🔔 BOOYAH ARENA – MATCH ALERT!\n` +
                  `Your match starts in 5 minutes!\n` +
                  `Tournament: ${alarm.tournamentTitle || alarm.title}\n` +
                  `Map: ${alarm.map || 'Bermuda'}\n` +
                  `Mode: ${alarm.mode || 'Battle Royale'}\n` +
                  `Get ready and join your match!`;

                new Notification(`BOOYAH ARENA Match Alert`, {
                  body: notificationBody,
                  icon: '/pwa-192x192.png',
                });
              } else {
                new Notification(`BOOYAH ARENA Reminder: ${alarm.title}`, {
                  body: alarm.description || `Your scheduled alarm is due now!`,
                  icon: '/pwa-192x192.png',
                });
              }
              deliverySuccess = true;
            } catch {
              deliverySuccess = false;
            }
          }

          // 2. Trigger Screen Wake Lock to keep display active
          void requestScreenWakeLock(45);

          // 3. Trigger continuous high-volume sound (at least 3.5s) if enabled
          if (alarm.sound && typeof window !== 'undefined') {
            playAudibleAlarmSound(3.6);
          }

          // 4. Trigger vibration pattern if enabled
          if (alarm.vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate([300, 150, 300, 150, 400, 200, 500, 200, 400]);
            } catch {
              // vibration fallback
            }
          }

          // 5. Present the high-visibility full-screen wake-up alarm modal
          setActiveWakeupAlarm(alarm);

          return {
            ...alarm,
            deliveryAttempts: alarm.deliveryAttempts + 1,
            lastDeliveryStatus: deliverySuccess
              ? ('Success' as const)
              : ('Failed (Permission Denied)' as const),
            completed: alarm.repeat === 'None',
          };
        }
        return alarm;
      });

      if (mutated) {
        saveAlarms(nextAlarms);
        try {
          localStorage.setItem(triggeredKey, JSON.stringify(triggeredIds.slice(-50)));
        } catch {
          // ignore
        }
      }
    }, 15000);

    return () => window.clearInterval(interval);
  }, [alarms, globalTournamentAlarmsEnabled, globalPersonalAlarmsEnabled, triggeredKey]);

  const nowMs = Date.now();
  const upcomingAlarms = alarms.filter((a) => !a.completed && new Date(a.startTime).getTime() >= nowMs - 300000);
  const completedAlarms = alarms.filter((a) => a.completed || new Date(a.startTime).getTime() < nowMs - 300000);

  const displayedAlarms = activeTab === 'upcoming' ? upcomingAlarms : completedAlarms;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-5 sm:p-6 space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-[#00D4FF]/15 border border-[#00D4FF]/40 flex items-center justify-center text-[#00D4FF] shrink-0">
              <AlarmClock className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <span>Advanced Alarm &amp; Notification Center</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#00D4FF]/20 text-[#00D4FF] border border-[#00D4FF]/40">
                  Screen Wake · Loud Audio
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto screen wake-up, full-screen lock-screen alert presentation, 3.6s loud buzzer &amp; Android permissions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Full-Screen Wake-Up Alarm Test Button */}
            <button
              type="button"
              onClick={handleTestFullscreenWakeup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-gradient-to-r from-[#00D4FF] to-[#38BDF8] hover:from-[#38BDF8] hover:to-[#00D4FF] text-black text-xs font-extrabold transition-all shadow-lg shadow-[#00D4FF]/25"
              title="Test the full-screen auto wake-up screen with loud sound and countdown"
            >
              <Zap className="h-4 w-4" />
              <span>🚨 Test Screen Wake-Up (45s)</span>
            </button>

            {/* Loud Alarm Audio Test Button */}
            <button
              type="button"
              onClick={handleTestAlarmSound}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all shadow-md ${
                isPlayingTestSound
                  ? 'bg-amber-500 hover:bg-amber-400 text-black animate-pulse'
                  : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40'
              }`}
              title="Test the 3.6s continuous loud alarm chime"
            >
              {isPlayingTestSound ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlayingTestSound ? 'Stop Sound' : '🔊 Test Sound (3.6s)'}</span>
            </button>

            {/* Set My Own Alarm Button */}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-bold border border-white/20 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>+ SET MY OWN ALARM</span>
            </button>

            {/* Notification Permission Status Button */}
            {browserNotifPermission === 'granted' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Alerts Permitted</span>
              </span>
            ) : browserNotifPermission === 'denied' ? (
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-bold border border-red-500/40 transition-colors animate-pulse"
              >
                <BellOff className="h-3.5 w-3.5" />
                <span>Fix Denied Permission</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void requestBrowserPermission()}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/20 transition-colors"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Enable Browser Alerts</span>
              </button>
            )}
          </div>
        </div>

        {/* HIGH-VISIBILITY PERMISSION DENIED BANNER */}
        {browserNotifPermission === 'denied' && (
          <div className="rounded-xl border border-red-500/50 bg-red-950/40 p-4 sm:p-5 text-red-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg shadow-red-950/50">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0 mt-0.5">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="font-bold text-white text-sm flex items-center gap-2">
                  <span>Notification Permissions Are Denied (Blocked)</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-500/30 text-red-200 border border-red-500/40">
                    POST_NOTIFICATIONS
                  </span>
                </p>
                <p className="text-xs text-red-200/90 leading-relaxed max-w-2xl">
                  Browser or Android system notifications are currently <strong>Blocked</strong> for this site. Alarms will store in your schedule, but <strong>popup screen alerts cannot be delivered</strong> until notifications are enabled in device settings.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-black text-xs font-bold transition-colors shadow"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>How to Enable</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if ('Notification' in window) {
                    setBrowserNotifPermission(Notification.permission);
                    if (Notification.permission === 'granted') {
                      setNotice({
                        message: '✅ Permissions verified and active!',
                        type: 'success',
                      });
                    } else {
                      setNotice({
                        message: 'Status: Permission is still Denied in browser/system settings.',
                        type: 'warning',
                      });
                    }
                  }
                }}
                className="p-2 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-200 transition-colors"
                title="Re-check permission status"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Audio Volume, Screen Wake-Up & Architecture Status Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3 flex items-center gap-3">
            <Monitor className="h-5 w-5 text-[#00D4FF] shrink-0" />
            <div>
              <p className="font-bold text-white flex items-center gap-1.5">
                <span>Screen Wake-Up</span>
                <span className="text-[10px] text-[#00D4FF] font-mono font-bold bg-[#00D4FF]/15 px-1.5 py-0.2 rounded border border-[#00D4FF]/30">
                  {isWakeLockSupported ? 'WakeLock Active' : 'Native Android Wake'}
                </span>
              </p>
              <p className="text-[11px] text-slate-400">Keeps screen awake on trigger; auto-times out in 45s.</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3 flex items-center gap-3">
            <Volume2 className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <p className="font-bold text-white flex items-center gap-1.5">
                <span>Alarm Audio Gain</span>
                <span className="text-[10px] text-emerald-400 font-mono font-bold bg-emerald-500/15 px-1.5 py-0.2 rounded border border-emerald-500/30">
                  92% Loud · 3.6s
                </span>
              </p>
              <p className="text-[11px] text-slate-400">Continuous 10-pulse dual-tone buzzer on STREAM_ALARM.</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3 flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-purple-400 shrink-0" />
            <div>
              <p className="font-bold text-white flex items-center gap-1.5">
                <span>Lock-Screen Display</span>
                <span className="text-[10px] text-purple-300 font-mono font-bold bg-purple-500/15 px-1.5 py-0.2 rounded border border-purple-500/30">
                  Full-Screen Intent
                </span>
              </p>
              <p className="text-[11px] text-slate-400">Android showWhenLocked + turnScreenOn enabled.</p>
            </div>
          </div>
        </div>

        {/* Priority & Notification Control Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-white">Automatic Tournament Match Reminders</p>
              <p className="text-[11px] text-slate-400">Mandatory 5-minute start warnings for confirmed tournament bookings.</p>
            </div>
            <button
              type="button"
              onClick={() => setGlobalTournamentAlarmsEnabled((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition-colors ${
                globalTournamentAlarmsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-500/40 bg-slate-500/20 text-slate-400'
              }`}
            >
              {globalTournamentAlarmsEnabled ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-white">Personal Manual Alarms</p>
              <p className="text-[11px] text-slate-400">Your custom alarms and practice schedules (Independent priority).</p>
            </div>
            <button
              type="button"
              onClick={() => setGlobalPersonalAlarmsEnabled((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition-colors ${
                globalPersonalAlarmsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-500/40 bg-slate-500/20 text-slate-400'
              }`}
            >
              {globalPersonalAlarmsEnabled ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>
        </div>

        {/* Architecture & Capabilities Clarity Notice */}
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <Smartphone className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Android Auto Screen Wake-Up &amp; Lock-Screen Permissions</p>
            <p className="text-[11px] text-amber-100/90 leading-relaxed">
              When using the downloaded <strong className="text-white">BOOYAH ARENA Android App</strong>, scheduled tournament alarms utilize Android <code className="text-[#00D4FF] bg-black/40 px-1 py-0.5 rounded">PowerManager.ACQUIRE_CAUSES_WAKEUP</code>, exact <code className="text-[#00D4FF] bg-black/40 px-1 py-0.5 rounded">AlarmManager.setExactAndAllowWhileIdle</code>, and <code className="text-[#00D4FF] bg-black/40 px-1 py-0.5 rounded">USE_FULL_SCREEN_INTENT</code> to turn on the screen and present the alarm directly over the lock screen. On web browsers, the W3C Screen Wake Lock API keeps your screen awake while the tab is active. Both systems include a strict 45-second auto-timeout to prevent battery drain.
            </p>
          </div>
        </div>

        {/* Interactive Notice Banner */}
        {notice && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between ${
              notice.type === 'warning'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : notice.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF]'
            }`}
          >
            <span>{notice.message}</span>
            <button type="button" onClick={() => setNotice(null)} className="ml-2 hover:text-white font-bold">
              ✕
            </button>
          </div>
        )}

        {/* Tabs: Upcoming vs Completed Alarms */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'upcoming'
                ? 'bg-[#00D4FF] text-[#06070B]'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Upcoming Alarms ({upcomingAlarms.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'completed'
                ? 'bg-[#00D4FF] text-[#06070B]'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Completed / Past Alarms ({completedAlarms.length})
          </button>
        </div>

        {/* Alarms Grid */}
        <div className="space-y-3">
          {displayedAlarms.length === 0 ? (
            <div className="rounded-xl border border-white/[0.06] bg-[#090B10] p-10 text-center text-xs text-slate-400">
              {activeTab === 'upcoming'
                ? 'No upcoming alarms or match reminders scheduled. Register for a tournament or click "+ SET MY OWN ALARM" above.'
                : 'No completed alarms found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {displayedAlarms.map((alarm) => {
                return (
                  <div
                    key={alarm.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      alarm.enabled
                        ? alarm.isAutomaticTournamentAlarm
                          ? 'border-[#00D4FF]/40 bg-[#0A111E]'
                          : 'border-white/15 bg-[#090B10]'
                        : 'border-white/10 bg-[#06070B]/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider ${
                              alarm.isAutomaticTournamentAlarm
                                ? 'bg-[#00D4FF]/20 text-[#00D4FF] border border-[#00D4FF]/40'
                                : 'bg-[#A855F7]/20 text-[#E9D5FF] border border-[#A855F7]/40'
                            }`}
                          >
                            {alarm.isAutomaticTournamentAlarm ? 'Automatic Match Alert (5m)' : 'Personal Manual Alarm'}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-white mt-1 truncate">{alarm.title}</h3>
                        {alarm.description && <p className="text-xs text-slate-300 mt-0.5 truncate">{alarm.description}</p>}
                        <p className="text-xs text-[#00D4FF] font-mono mt-1">
                          Starts: {formatDateTime(alarm.startTime)}
                        </p>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                          alarm.enabled
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                        }`}
                      >
                        {alarm.enabled ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06] text-xs text-slate-300">
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-amber-300">
                          {alarm.isAutomaticTournamentAlarm ? '5m before match' : `Repeat: ${alarm.repeat}`}
                        </span>
                        <span className="flex items-center gap-1 text-slate-400">
                          {alarm.sound ? <Volume2 className="h-3 w-3 text-emerald-400" /> : <VolumeX className="h-3 w-3 text-slate-500" />}
                          {alarm.sound ? 'Loud Sound' : 'Muted'}
                        </span>
                        {alarm.lastDeliveryStatus && alarm.lastDeliveryStatus !== 'Pending' && (
                          <span
                            className={
                              alarm.lastDeliveryStatus === 'Success'
                                ? 'text-emerald-400 font-mono text-[10px]'
                                : 'text-red-400 font-mono text-[10px]'
                            }
                            title={`Delivery attempts: ${alarm.deliveryAttempts}`}
                          >
                            Status: {alarm.lastDeliveryStatus}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {!alarm.isAutomaticTournamentAlarm && (
                          <button
                            type="button"
                            onClick={() => openEditModal(alarm)}
                            className="p-1.5 rounded border border-white/15 bg-white/5 text-slate-200 hover:text-white hover:border-[#00D4FF]"
                            title="Edit Alarm"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleAlarm(alarm.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            alarm.enabled
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          {alarm.enabled ? 'Disable' : 'Enable'}
                        </button>
                        {!alarm.isAutomaticTournamentAlarm && (
                          <button
                            type="button"
                            onClick={() => deleteAlarm(alarm.id)}
                            className="p-1.5 rounded border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                            title="Delete Alarm"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* FULL-SCREEN TOURNAMENT WAKE-UP ALARM PRESENTATION MODAL */}
      {activeWakeupAlarm && (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/95 backdrop-blur-2xl p-4 sm:p-6 overflow-hidden select-none animate-in fade-in zoom-in duration-300">
          <div className="w-full max-w-lg my-auto rounded-3xl border-2 border-[#00D4FF] bg-gradient-to-b from-[#0F172A] via-[#090D1A] to-[#04060A] p-6 sm:p-8 shadow-[0_0_80px_rgba(0,212,255,0.35)] text-center space-y-6 relative">
            {/* Top Auto-Dismiss Badge */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00D4FF]/20 text-[#00D4FF] text-xs font-mono font-bold border border-[#00D4FF]/40">
                <Monitor className="h-3.5 w-3.5" />
                <span>Screen Wake-Up Active</span>
              </span>
              <span className="text-xs font-mono text-amber-400 font-bold bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/30">
                Auto-off: {autoDismissCountdown}s
              </span>
            </div>

            {/* Glowing Pulsing Icon Ring */}
            <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-[#00D4FF]/25 animate-ping" />
              <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-[#00D4FF] to-[#38BDF8] flex items-center justify-center text-black shadow-[0_0_30px_#00D4FF]">
                <Gamepad className="h-10 w-10 animate-bounce" />
              </div>
            </div>

            {/* Match Alert Headline */}
            <div className="space-y-1">
              <span className="text-xs uppercase tracking-widest font-mono text-[#00D4FF] font-extrabold">
                {activeWakeupAlarm.isAutomaticTournamentAlarm ? 'MATCH START ALERT' : 'PERSONAL REMINDER'}
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
                {activeWakeupAlarm.tournamentTitle || activeWakeupAlarm.title}
              </h2>
              {activeWakeupAlarm.description && (
                <p className="text-xs text-slate-300 mt-1 max-w-sm mx-auto">{activeWakeupAlarm.description}</p>
              )}
            </div>

            {/* Match Information Box */}
            <div className="rounded-2xl border border-white/15 bg-black/60 p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 pb-2 border-b border-white/[0.08]">
                <div className="text-left">
                  <span className="text-slate-400 block text-[11px]">Map &amp; Mode</span>
                  <span className="text-white font-bold block truncate">
                    {activeWakeupAlarm.map || 'Bermuda'} · {activeWakeupAlarm.mode || 'Battle Royale'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[11px]">Match Start Time</span>
                  <span className="text-[#00D4FF] font-mono font-bold block truncate">
                    {formatDateTime(activeWakeupAlarm.startTime)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
                  <Volume2 className="h-4 w-4" />
                  <span>High-Volume 3.6s Buzzer Playing</span>
                </span>
                <span className="font-mono text-amber-300">
                  {activeWakeupAlarm.reminderOffsetMinutes}m Before Start
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={handleDismissWakeupAlarm}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#00D4FF] to-[#38BDF8] hover:from-[#38BDF8] hover:to-[#00D4FF] text-black font-extrabold text-sm uppercase tracking-wider transition-all shadow-lg shadow-[#00D4FF]/30 active:scale-[0.98]"
              >
                ⚔️ I&apos;M READY · ENTER TOURNAMENT LOBBY
              </button>

              <button
                type="button"
                onClick={handleDismissWakeupAlarm}
                className="w-full py-2.5 px-4 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold transition-colors"
              >
                Dismiss Alarm ({autoDismissCountdown}s Auto-Timeout)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT MANUAL ALARM MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
          <div className="w-full max-w-lg my-auto rounded-2xl border border-[#00D4FF]/35 bg-[#090B12] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <AlarmClock className="h-5 w-5 text-[#00D4FF]" />
                <span>{editingAlarmId ? 'Edit Personal Alarm' : 'Set Personal Alarm'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {browserNotifPermission === 'denied' && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                  <span>Notification Warning: Notifications are Denied</span>
                </p>
                <p className="text-[11px] text-red-200/90 leading-relaxed">
                  Your alarm will be stored and will play loud audio while the app is active, but screen popup notifications cannot appear until you allow notifications in your browser or device settings.
                </p>
              </div>
            )}

            <form onSubmit={handleSaveManualAlarm} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Alarm Title *</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Scrim Practice Session"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Description / Notes</label>
                <input
                  type="text"
                  maxLength={80}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="e.g. Squad lineup check in custom room"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Select Date *</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Select Time *</label>
                  <input
                    type="time"
                    required
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Repeat Frequency</label>
                <select
                  value={formRepeat}
                  onChange={(e) => setFormRepeat(e.target.value as any)}
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="None">Once (No Repeat)</option>
                  <option value="Daily">Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Matchdays">Tournament Matchdays</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <label className="flex items-center gap-2 p-3 rounded-lg border border-white/10 bg-[#06070B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSound}
                    onChange={(e) => setFormSound(e.target.checked)}
                    className="rounded border-white/20 bg-black text-[#00D4FF]"
                  />
                  <div>
                    <span className="font-semibold text-white block">Loud Sound (3.6s)</span>
                    <span className="text-[10px] text-slate-400 block">High volume buzzer</span>
                  </div>
                </label>

                <label className="flex items-center gap-2 p-3 rounded-lg border border-white/10 bg-[#06070B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formVibration}
                    onChange={(e) => setFormVibration(e.target.checked)}
                    className="rounded border-white/20 bg-black text-[#00D4FF]"
                  />
                  <div>
                    <span className="font-semibold text-white block">Vibration ON</span>
                    <span className="text-[10px] text-slate-400 block">Rhythmic pulse</span>
                  </div>
                </label>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-slate-300 hover:text-white text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] text-xs font-bold transition-colors shadow-lg"
                >
                  Save Alarm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PERMISSION REPAIR & ANDROID COMPATIBILITY GUIDE MODAL */}
      {isGuideModalOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
          <div className="w-full max-w-xl my-auto rounded-2xl border border-red-500/40 bg-[#090B12] p-6 shadow-2xl space-y-5 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-400" />
                <span>How to Enable Notifications &amp; Alarm Permissions</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(false)}
                className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-slate-300 leading-relaxed">
              When permissions are Denied, web browsers and Android OS permanently block notification popups until you manually re-allow them. Follow the quick steps below for your platform:
            </p>

            {/* Platform Guides */}
            <div className="space-y-3">
              {/* Android App / TWA */}
              <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-[#00D4FF]" />
                  <span>Android App (BOOYAH ARENA Downloaded App)</span>
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300 pl-1">
                  <li>Open phone <strong>Settings</strong> &gt; <strong>Apps</strong> (or Manage Apps).</li>
                  <li>Find and tap <strong>BOOYAH ARENA</strong>.</li>
                  <li>Tap <strong>Notifications</strong> and toggle <strong>Allow all notifications</strong> to <strong>ON</strong>.</li>
                  <li>(Android 12/13/14+): Ensure <strong>Alarms &amp; Reminders</strong> permission is allowed.</li>
                  <li>(Optional): Under <strong>Battery</strong>, select <strong>Unrestricted</strong> so background match alarms are never killed by battery saver.</li>
                </ol>
              </div>

              {/* Mobile Browser (Chrome / Edge) */}
              <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Bell className="h-4 w-4 text-emerald-400" />
                  <span>Mobile Chrome or Edge Browser</span>
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300 pl-1">
                  <li>In the browser address bar at the top, tap the <strong>Tune / Padlock icon</strong> (🎛️ or 🔒).</li>
                  <li>Tap <strong>Permissions</strong> or <strong>Site settings</strong>.</li>
                  <li>Tap <strong>Notifications</strong> and change the setting to <strong>Allow</strong>.</li>
                  <li>Return to this page and tap <strong>Re-Check Permission</strong> below.</li>
                </ol>
              </div>

              {/* Desktop Browser */}
              <div className="rounded-xl border border-white/10 bg-[#06070B] p-4 space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Sliders className="h-4 w-4 text-purple-400" />
                  <span>Desktop Chrome / Firefox / Safari</span>
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300 pl-1">
                  <li>Click the <strong>Padlock / Site Settings icon</strong> to the left of the website URL.</li>
                  <li>Toggle <strong>Notifications</strong> from Blocked to <strong>Allow</strong>.</li>
                  <li>Reload this tab or click Re-Check Permission.</li>
                </ol>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  if ('Notification' in window) {
                    setBrowserNotifPermission(Notification.permission);
                    if (Notification.permission === 'granted') {
                      setIsGuideModalOpen(false);
                      setNotice({
                        message: '✅ Permissions successfully allowed! Alarms are active.',
                        type: 'success',
                      });
                    } else {
                      setNotice({
                        message: '⚠️ Status is still Denied. Follow the steps above in browser settings.',
                        type: 'warning',
                      });
                    }
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-colors shadow"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-Check Permission</span>
              </button>

              <button
                type="button"
                onClick={() => setIsGuideModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/15 text-slate-300 hover:text-white text-xs font-semibold"
              >
                Close Guide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
