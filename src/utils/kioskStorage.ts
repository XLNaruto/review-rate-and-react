// Everything the kiosk keeps on the tablet between reloads. All access is
// wrapped: a full or blocked localStorage must never white-screen the kiosk.

import type {
  KioskConfig,
  KioskDevice,
  KioskResponse,
  KioskTriviaQuestion,
} from "../api/kiosk";

const KEYS = {
  device: "kiosk.device",
  config: "kiosk.config",
  queue: "kiosk.queue",
  trivia: "kiosk.trivia-pool",
  lockouts: "kiosk.lockouts",
} as const;

const read = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
};

export const loadDevice = () => {
  const d = read<KioskDevice>(KEYS.device);
  return d?.device_token && d.kiosk_id ? d : null;
};
export const saveDevice = (d: KioskDevice) => write(KEYS.device, d);

export const loadConfig = () => read<KioskConfig>(KEYS.config);
export const saveConfig = (c: KioskConfig) => write(KEYS.config, c);

export const loadQueue = () => read<KioskResponse[]>(KEYS.queue) ?? [];
export const saveQueue = (q: KioskResponse[]) => write(KEYS.queue, q.length ? q : null);

// Item id → epoch ms until which that item can't be answered again.
export const loadLockouts = () => read<Record<string, number>>(KEYS.lockouts) ?? {};
export const saveLockouts = (l: Record<string, number>) => write(KEYS.lockouts, l);

// Recently served trivia, so the kiosk can still offer a question offline.
const TRIVIA_POOL_MAX = 20;
export const loadTriviaPool = () => read<KioskTriviaQuestion[]>(KEYS.trivia) ?? [];
export const rememberTrivia = (q: KioskTriviaQuestion) => {
  const pool = loadTriviaPool().filter((x) => x.question_id !== q.question_id);
  write(KEYS.trivia, [q, ...pool].slice(0, TRIVIA_POOL_MAX));
};

// Unpaired or revoked: forget everything tied to this device.
export const clearKiosk = () => {
  for (const k of Object.values(KEYS)) write(k, null);
};

// crypto.randomUUID needs a secure context; a tablet on a LAN http URL isn't one.
export const newClientId = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" && window.isSecureContext)
    return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
