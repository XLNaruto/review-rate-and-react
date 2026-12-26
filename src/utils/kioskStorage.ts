// Everything the kiosk keeps on the tablet between reloads. All access is
// wrapped: a full or blocked localStorage must never white-screen the kiosk.

import { CONFIG_SCHEMA, type KioskConfig, type KioskDevice, type KioskSubmission } from "../api/kiosk";

const KEYS = {
  device: "kiosk.device",
  config: "kiosk.config",
  etag: "kiosk.config-etag",
  queue: "kiosk.submissions",
  queueOwner: "kiosk.submissions-kiosk",
  lockout: "kiosk.lockout-until",
} as const;

// Keys from earlier builds, removed on unpair.
const LEGACY_KEYS = ["kiosk.queue", "kiosk.trivia-pool", "kiosk.lockouts"];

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
// Answers kept from before a re-pair belong to one kiosk: paired to another,
// they can never be stored, so they are dropped.
export const saveDevice = (d: KioskDevice) => {
  const owner = read<string>(KEYS.queueOwner);
  if (owner && owner !== d.kiosk_id) write(KEYS.queue, null);
  write(KEYS.queueOwner, null);
  write(KEYS.device, d);
};

// The ETag belongs to the cached config: a 304 is only safe while that config
// is still on the tablet, so they are saved and cleared together.
// A copy cached by an older build has another shape: drop it and refetch.
export const loadConfig = () => {
  const c = read<KioskConfig>(KEYS.config);
  return c?.schema === CONFIG_SCHEMA ? c : null;
};
export const loadConfigEtag = () => (loadConfig() ? read<string>(KEYS.etag) : null);
export const saveConfig = (c: KioskConfig, etag: string | null) => {
  write(KEYS.config, c);
  write(KEYS.etag, etag);
};

// "Clear tablet cache": the config goes, the pairing and unsent answers stay.
export const clearConfig = () => {
  write(KEYS.config, null);
  write(KEYS.etag, null);
};

export const loadQueue = () =>
  (read<KioskSubmission[]>(KEYS.queue) ?? []).filter((s) => s?.client_submission_id && s.item_id);
export const saveQueue = (q: KioskSubmission[]) => write(KEYS.queue, q.length ? q : null);

// Epoch ms (device clock) until which the next visit can't start.
export const loadLockout = () => read<number>(KEYS.lockout) ?? 0;
export const saveLockout = (until: number) => write(KEYS.lockout, until > Date.now() ? until : null);

// Unpaired or revoked: forget everything tied to this device. `keepAnswers`
// leaves the unsent answers, marked with their kiosk, for after a re-pair.
export const clearKiosk = (keepAnswers = false) => {
  const owner = loadDevice()?.kiosk_id ?? read<string>(KEYS.queueOwner);
  const keep = keepAnswers && owner && loadQueue().length > 0;
  for (const k of [...Object.values(KEYS), ...LEGACY_KEYS]) if (!keep || k !== KEYS.queue) write(k, null);
  if (keep) write(KEYS.queueOwner, owner);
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
