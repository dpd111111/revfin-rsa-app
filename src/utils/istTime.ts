import { useEffect, useState } from 'react';

export const IST_TIMEZONE = 'Asia/Kolkata';

export interface IstClockSnapshot {
  dateKey: string; // YYYY-MM-DD in IST
  timeLabel: string; // e.g. 04:15 PM IST
  hour: number; // 0..23
  minute: number; // 0..59
  minutesSinceMidnight: number;
  // Shift rules strictly enforced on real IST time:
  // 10:00 AM (600) to 6:30 PM (1110): Offline blocked
  isWithinNoOfflineWindow: boolean;
  // After 6:00 PM (1080): No new RSA ticket assignment
  isAfterTicketCutoff: boolean;
  // After 6:30 PM (1110): Shift login closed (no Go Online)
  isAfterOnlineCutoff: boolean;
  canGoOnline: boolean;
  canGoOfflineByTime: boolean;
  onlineBlockedMessage: string | null;
  offlineBlockedTimeMessage: string | null;
  ticketCutoffMessage: string | null;
}

export function getIstSnapshot(now: Date = new Date()): IstClockSnapshot {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  const minutesSinceMidnight = hour * 60 + minute;

  const timeLabel = `${new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now)} IST`;

  const dateKey = `${year}-${month}-${day}`;

  // 10:00 AM = 600, 6:00 PM = 1080, 6:30 PM = 1110
  const isWithinNoOfflineWindow =
    minutesSinceMidnight >= 600 && minutesSinceMidnight < 1110;
  const isAfterTicketCutoff = minutesSinceMidnight >= 1080;
  const isAfterOnlineCutoff = minutesSinceMidnight >= 1110;

  return {
    dateKey,
    timeLabel,
    hour,
    minute,
    minutesSinceMidnight,
    isWithinNoOfflineWindow,
    isAfterTicketCutoff,
    isAfterOnlineCutoff,
    canGoOnline: !isAfterOnlineCutoff,
    canGoOfflineByTime: !isWithinNoOfflineWindow,
    onlineBlockedMessage: isAfterOnlineCutoff
      ? 'Shift login closed after 6:30 PM'
      : null,
    offlineBlockedTimeMessage: isWithinNoOfflineWindow
      ? 'Offline allowed only after 6:30 PM'
      : null,
    ticketCutoffMessage: isAfterTicketCutoff
      ? 'New RSA ticket assignment closed after 6:00 PM IST'
      : null,
  };
}

export function getIstDateKey(now: Date = new Date()): string {
  return getIstSnapshot(now).dateKey;
}

export function getIstTimeDisplay(now: Date = new Date()): string {
  return getIstSnapshot(now).timeLabel;
}

export function getDaysPending(createdAtMs: number, nowMs: number = Date.now()): number {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return 0;
  return Math.max(0, Math.floor((nowMs - createdAtMs) / 86_400_000));
}

export function useIstClock(refreshMs = 30_000): IstClockSnapshot {
  const [snapshot, setSnapshot] = useState<IstClockSnapshot>(() => getIstSnapshot());

  useEffect(() => {
    const id = window.setInterval(() => {
      setSnapshot(getIstSnapshot());
    }, refreshMs);
    return () => window.clearInterval(id);
  }, [refreshMs]);

  return snapshot;
}
