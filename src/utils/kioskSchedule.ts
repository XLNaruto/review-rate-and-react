// Kiosk liveness — pure functions, no React. The server sends the schedule as
// absolute live_windows and per-day questions (frontend guide §4.5); the
// tablet only compares them with server-now. Times shown to people use the
// kiosk's time zone, never the tablet's.

import type { KioskConfig, KioskDayQuestions, KioskItem } from "../api/kiosk";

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

export const formatHour = (h: number) => {
  const hh = ((h % 24) + 24) % 24;
  return `${hh % 12 || 12} ${hh < 12 ? "AM" : "PM"}`;
};

// The day questions a survey or trivia item asks right now: the entry with
// start ≤ now < end. Null means the item asks nothing at the moment.
export const currentQuestions = (config: KioskConfig, itemId: string, now: number): KioskDayQuestions | null =>
  config.questions.find((q) => q.item_id === itemId && q.start <= now && now < q.end && q.question_ids.length) ??
  null;

// Live = server-now inside one of the item's live_windows. A survey or trivia
// item also needs that day's questions, or there is nothing to ask.
export const isLive = (config: KioskConfig, item: KioskItem, now: number): boolean => {
  const windows = config.live_windows[item.item_id] ?? [];
  if (!windows.some((w) => w.start <= now && now < w.end)) return false;
  if (item.type === "survey" || item.type === "trivia") {
    const day = currentQuestions(config, item.item_id, now);
    return !!day && day.question_ids.some((id) => item.questions.some((q) => q.id === id));
  }
  return true;
};

export const liveItems = (config: KioskConfig, now: number) => config.items.filter((x) => isLive(config, x, now));

// When does something next go live? The earliest window start after now from
// the cached config, else the server's next_opening_at.
export const nextOpening = (config: KioskConfig, now: number): string | null => {
  const ids = new Set(config.items.map((i) => i.item_id));
  let next = Infinity;
  for (const [id, windows] of Object.entries(config.live_windows)) {
    if (!ids.has(id)) continue;
    for (const w of windows) if (w.start > now && w.start < next) next = w.start;
  }
  return Number.isFinite(next) ? new Date(next).toISOString() : config.next_opening_at;
};

// "Monday" for a YYYY-MM-DD business date (the API labels business days; the
// device clock never decides which day it is).
export const businessDayName = (date: string): string | null => {
  const t = Date.parse(`${date}T12:00:00Z`);
  return Number.isNaN(t) ? null : DAY_NAMES[new Date(t).getUTCDay()];
};

// The server's next_opening_at, as "Today, 6 AM" / "Monday, 6 AM" in the
// business zone. Null when it's missing or already past.
export const formatOpening = (iso: string | null, now: Date, timeZone: string): string | null => {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime()) || t.getTime() <= now.getTime()) return null;
  const at = zonedTime(t, timeZone);
  const today = at.dateKey === zonedTime(now, timeZone).dateKey;
  const time = at.minute ? `${at.hour % 12 || 12}:${String(at.minute).padStart(2, "0")} ${at.hour < 12 ? "AM" : "PM"}` : formatHour(at.hour);
  return `${today ? "Today" : DAY_NAMES[at.day]}, ${time}`;
};
