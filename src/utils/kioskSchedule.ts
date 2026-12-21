// Kiosk schedule engine — pure functions, no React. Ported from isLive /
// liveAt / nextOpen in kios/Rate + React Kiosk Prototype. Every evaluation
// happens in the BUSINESS time zone from the config, never the tablet's.

import type { KioskItem, KioskSchedule } from "../api/kiosk";

export type ZonedTime = {
  day: number; // 0 = Sunday
  hour: number; // 0–23
  minute: number;
  dateKey: string; // YYYY-MM-DD in the business zone
};

export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string) => {
  let f = formatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      // Unknown zone from the config: fall back to the tablet's zone rather
      // than crash the kiosk.
      f = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
    }
    formatters.set(timeZone, f);
  }
  return f;
};

export const zonedTime = (date: Date, timeZone: string): ZonedTime => {
  const parts: Record<string, string> = {};
  for (const p of formatterFor(timeZone).formatToParts(date)) parts[p.type] = p.value;
  return {
    day: WEEKDAY_INDEX[parts.weekday] ?? 0,
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
};

// FNV-1a — a tiny stable hash so every kiosk derives the same random window
// from the same server seed and date.
const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

// A 2-hour window that starts between 9 AM and 2 PM, so it always ends by 4 PM.
export const randomWindow = (
  schedule: Extract<KioskSchedule, { mode: "random" }>,
  dateKey: string,
): { from: number; to: number } => {
  const fixed = schedule.windows?.[dateKey];
  if (fixed) return fixed;
  const from = 9 + (hash(`${schedule.seed}:${dateKey}`) % 6);
  return { from, to: from + 2 };
};

export const isLive = (item: KioskItem, at: ZonedTime): boolean => {
  if (item.manual_override === "off") return false;
  if (item.manual_override === "on") return true;

  const s = item.schedule;
  if (s.mode === "always") return true;

  if (s.mode === "random") {
    const w = randomWindow(s, at.dateKey);
    return s.days.includes(at.day) && at.hour >= w.from && at.hour < w.to;
  }

  // Overnight (from >= to): live from `from` on a listed day until `to` the
  // next morning. 6 → 6 is the full business day.
  if (s.from >= s.to) {
    const prevDay = (at.day + 6) % 7;
    return (
      (at.hour >= s.from && s.days.includes(at.day)) ||
      (at.hour < s.to && s.days.includes(prevDay))
    );
  }
  return s.days.includes(at.day) && at.hour >= s.from && at.hour < s.to;
};

export const liveItems = (items: KioskItem[], at: ZonedTime) =>
  items.filter((x) => isLive(x, at));

export const formatHour = (h: number) => {
  const hh = ((h % 24) + 24) % 24;
  return `${hh % 12 || 12} ${hh < 12 ? "AM" : "PM"}`;
};

// When does something next go live? Steps hour by hour (on the business
// clock's hour boundaries) for up to a week. Returns e.g. "Monday, 6 AM", or
// null when nothing is scheduled at all (every item off).
export const nextOpen = (
  items: KioskItem[],
  now: Date,
  timeZone: string,
): string | null => {
  const z = zonedTime(now, timeZone);
  const minuteMs = 60_000;
  // Top of the next business-clock hour.
  const first =
    now.getTime() - (now.getTime() % minuteMs) + (60 - z.minute) * minuteMs;
  for (let k = 0; k < 24 * 7 + 1; k++) {
    const t = new Date(first + k * 60 * minuteMs);
    const zt = zonedTime(t, timeZone);
    if (liveItems(items, zt).length) {
      const today = zt.dateKey === z.dateKey;
      return `${today ? "Today" : DAY_NAMES[zt.day]}, ${formatHour(zt.hour)}`;
    }
  }
  return null;
};
