import axios from "axios";
import { apiHeader } from "../utils/ApiHelper";
import type { ProfileAnswer, ProfilePrompt, ScanQrReaction } from ".";

// ---------------------------------------------------------------------------
// Kiosk tablet API. Source: the backend's frontend guide §4 (tablet app) and
// kios/KIOSK_TABLET_API.md.
//   POST kiosk/pair         (no token)               → device_token
//   GET  kiosk/config       (Authorization: Kiosk …) → published config, ETag/304
//   POST kiosk/heartbeat                             → server_time, interval, live_version, command
//   POST kiosk/commands/:id/ack                      → 204, the command was carried out
//   POST kiosk/submissions                           → one result per answer
//
// The screens use the internal KioskConfig below. toKioskConfig() maps the
// wire format onto it, so a backend rename only touches this file.
// ---------------------------------------------------------------------------

// Paths are relative to VITE_APP_API_URL, like every other call in the app.
const BASE = "kiosk";

export const APP_VERSION = (import.meta.env.VITE_APP_VERSION || "dev").slice(0, 50);

// Bumped when KioskConfig changes shape, so an older cached copy is dropped.
export const CONFIG_SCHEMA = 3;

export type KioskItemType = "product" | "location" | "survey" | "trivia";

export type KioskQuestion = {
  id: string;
  text: string;
  // Kiosk surveys never contain free text: multiple_choice, reaction, rating_1_5.
  type: string;
  options: string[];
};

export type KioskTriviaSettings = {
  show_answer: boolean;
  show_fun_fact: boolean;
  show_pct_right: boolean;
  ask_fun_rating: boolean;
};

export type KioskItem = {
  item_id: string;
  type: KioskItemType;
  icon: string; // the vendor's emoji, else one for the type
  has_own_icon: boolean; // the vendor picked `icon`: Choose shows it over the image
  image_url: string | null;
  title: string;
  subtitle: string;
  // Product and location items: the prompt above the reactions.
  question: string | null;
  // Product and location items: reaction ids in display order. null = the
  // vendor's whole active set (every reaction in the config).
  reaction_ids: string[] | null;
  intensity: boolean; // ask 1–5 (never on trivia)
  // Survey and trivia items: the question pool. Trivia comes without answers.
  questions: KioskQuestion[];
  trivia: KioskTriviaSettings | null;
};

// Epoch ms, server time.
export type KioskWindow = { start: number; end: number };

// Which questions a survey or trivia item asks on one business day.
export type KioskDayQuestions = {
  item_id: string;
  business_date: string; // YYYY-MM-DD
  start: number;
  end: number;
  pool: string | null;
  question_ids: string[];
};

// A built-in "About you" question (age, gender, visit type, …).
export type KioskAboutBuiltin = {
  key: string;
  label: string;
  kind: "number" | "choice";
  options: { value: string; label: string }[];
  // Number questions (age): also offer "Prefer not to say"
  // (about_you.age_prefer_not_to_say).
  prefer_not_to_say?: boolean;
};

// Stored as the answer when "Prefer not to say" is picked for a number question.
export const PREFER_NOT_TO_SAY = "prefer_not_to_say";

// Internal shape used by the screens.
export type KioskConfig = {
  schema: number;
  version: number;
  // server_time − device clock when the config was fetched. Liveness and
  // answered_at run on server time, not the tablet clock.
  clock_offset_ms: number;
  business: { name: string; logo_url: string | null; timezone: string };
  kiosk: {
    kiosk_id: string;
    name: string;
    location_id: string | null;
    location: string | null;
    day_start_minute: number; // 360 = the business day starts at 6:00 AM
  };
  welcome: { headline: string; line: string; button_label: string };
  items: KioskItem[]; // slot order, at most 5
  reactions: ScanQrReaction[];
  timers: { thanks_reset_s: number; idle_reset_s: number; lockout_s: number };
  about_you: {
    enabled: boolean;
    builtins: KioskAboutBuiltin[];
    profile: ProfilePrompt[]; // the vendor's own questions
    notice: string | null;
  };
  live_windows: Record<string, KioskWindow[]>; // item_id → windows
  questions: KioskDayQuestions[];
  next_opening_at: string | null; // ISO
};

// ---- submissions --------------------------------------------------------------

export type KioskAnswerValue =
  | { type: "multiple_choice"; selected: string[] }
  | { type: "rating_1_5"; value: number }
  | { type: "reaction"; value: string };

export type KioskAnswer = {
  survey_question_id: string;
  answer: KioskAnswerValue;
  // Reaction questions repeat the reaction here, with its 1–5 when asked.
  reaction?: string;
  rating?: number;
};

export type KioskAboutYou = {
  age?: number;
  age_prefer_not_to_say?: boolean;
  profile: ProfileAnswer[];
  [builtin: string]: string | number | boolean | ProfileAnswer[] | undefined;
};

export type KioskSubmission = {
  client_submission_id: string; // made once per answer, kept across resends
  session_id: string; // the visit
  config_version: number;
  item_id: string;
  answered_at: string; // server time
  completion_ms?: number;
  reaction?: string; // product / location: the reaction's type slug
  intensity?: number | null;
  answers?: KioskAnswer[]; // survey / trivia
  about_you?: KioskAboutYou;
  fun_reaction?: string | null; // trivia
  fun_intensity?: number | null;
};

export type KioskTriviaResult = {
  survey_question_id: string | null;
  correct: boolean | null;
  correct_option: string | null; // null when show_answer is off
  fun_fact: string | null; // null when show_fun_fact is off
  pct_right: number | null; // null when show_pct_right is off
  pct_right_today: number | null; // same, today's answers only
};

export type KioskSubmissionStatus = "accepted" | "duplicate" | "rejected";

export type KioskSubmissionResult = {
  client_submission_id: string;
  status: KioskSubmissionStatus;
  review_id: string | null;
  trivia: KioskTriviaResult[];
  reason: string | null;
  detail: unknown;
};

// ---- device, results ----------------------------------------------------------

export type KioskDevice = {
  device_token: string;
  kiosk_id: string;
  kiosk_name?: string;
  location_id?: string | null;
  heartbeat_interval_s?: number;
};

// A remote command from the vendor app. It comes back on every heartbeat until
// it is acked.
export type KioskCommand = { id: string; type: "reload" | "clear_cache" | "unpair" };

export type KioskHeartbeatReply = {
  clock_offset_ms: number | null;
  heartbeat_interval_s: number | null;
  // The live config version; different from ours (higher after a publish, lower
  // after a rollback) means re-fetch. Null when nothing is published.
  live_version: number | null;
  command: KioskCommand | null;
};

// "closed": KIOSK_DISABLED / VENDOR_SUSPENDED. "not_published": KIOSK_NOT_PUBLISHED.
export type KioskBlockReason = "closed" | "not_published";

type Common =
  | { status: "unpaired" }
  | { status: "rate_limited" }
  | { status: "blocked"; reason: KioskBlockReason; code: string }
  | { status: "error" };
export type KioskResult<T> = { status: "ok"; data: T } | Common;

export type ConfigResult =
  | { status: "ok"; data: KioskConfig; etag: string | null }
  | { status: "not_modified"; clock_offset_ms: number | null }
  | Common;

export const PAIR_CODE_LENGTH = 6;
// Exactly 6 digits, as the API validates it.
export const isValidPairCode = (code: string) => new RegExp(`^\\d{${PAIR_CODE_LENGTH}}$`).test(code);

export type PairResult =
  | { status: "ok"; data: KioskDevice }
  | { status: "invalid_format" } // 400 VALIDATION_ERROR
  | { status: "invalid_code" } // 401 KIOSK_PAIRING_CODE_INVALID: wrong, expired or used
  | { status: "rate_limited"; retryAfterSeconds: number } // 10 tries / IP / 15 min
  | { status: "offline" } // no response at all
  | { status: "error" }; // 5xx or an unexpected reply

// ---- wire → internal ------------------------------------------------------------

const DEFAULT_WELCOME = {
  headline: "Tell us how we did!",
  line: "Tap anywhere to leave feedback. It's anonymous, with no app or login.",
  button_label: "Tap to begin",
};

const ICONS: Record<KioskItemType, string> = { product: "🛍️", location: "📍", survey: "💬", trivia: "🧠" };
const SUBTITLES: Record<KioskItemType, string> = {
  product: "",
  location: "",
  survey: "Today's question",
  trivia: "Today's trivia",
};

const BUILTIN_LABELS: Record<string, string> = {
  age: "Age",
  gender: "Gender",
  visit_type: "Visit type",
  budget: "Budget",
  budget_band: "Budget",
  ethnicity: "Ethnicity",
};

const ITEM_TYPES = new Set<string>(["product", "location", "survey", "trivia"]);

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const ms = (iso: unknown) => (typeof iso === "string" ? Date.parse(iso) : NaN);

const toQuestion = (q: any): KioskQuestion | null =>
  q && typeof q.id === "string"
    ? {
        id: q.id,
        text: String(q.text ?? q.question_text ?? ""),
        type: String(q.type ?? "multiple_choice"),
        options: arr(q.options).map(String),
      }
    : null;

const toItem = (x: any): KioskItem | null => {
  const id = x?.id ?? x?.item_id;
  const type = String(x?.item_type ?? "").toLowerCase();
  if (typeof id !== "string" || !ITEM_TYPES.has(type)) return null;
  const t = type as KioskItemType;
  const ts = x.trivia_settings;
  return {
    item_id: id,
    type: t,
    icon: str(x.icon) ?? ICONS[t],
    has_own_icon: str(x.icon) != null,
    image_url: str(x.image_url),
    title: str(x.title) ?? "",
    subtitle: str(x.subtitle) ?? SUBTITLES[t],
    question: str(x.question_text),
    reaction_ids: Array.isArray(x.reaction_ids) ? x.reaction_ids.map(String) : null,
    intensity: !!x.ask_intensity,
    questions: arr(x.questions).map(toQuestion).filter((q): q is KioskQuestion => q != null),
    trivia:
      t === "trivia"
        ? {
            show_answer: ts?.show_answer !== false,
            show_fun_fact: ts?.show_fun_fact !== false,
            show_pct_right: ts?.show_pct_right !== false,
            ask_fun_rating: !!ts?.ask_fun_rating,
          }
        : null,
  };
};

const toWindows = (list: unknown): Record<string, KioskWindow[]> => {
  const out: Record<string, KioskWindow[]> = {};
  for (const e of arr(list)) {
    if (typeof e?.item_id !== "string") continue;
    const windows = arr(e.windows)
      .map((w) => ({ start: ms(w?.start), end: ms(w?.end) }))
      .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start);
    out[e.item_id] = [...(out[e.item_id] ?? []), ...windows];
  }
  return out;
};

const toDayQuestions = (list: unknown): KioskDayQuestions[] =>
  arr(list).flatMap((e) => {
    const start = ms(e?.start);
    const end = ms(e?.end);
    if (typeof e?.item_id !== "string" || !Number.isFinite(start) || !Number.isFinite(end)) return [];
    return [
      {
        item_id: e.item_id,
        business_date: String(e.business_date ?? ""),
        start,
        end,
        pool: str(e.pool),
        question_ids: arr(e.question_ids).map(String),
      },
    ];
  });

const toOption = (o: any): { value: string; label: string } | null => {
  if (typeof o === "string" || typeof o === "number") return { value: String(o), label: String(o) };
  const value = o?.value ?? o?.id ?? o?.key;
  if (value == null) return null;
  return { value: String(value), label: String(o.label ?? o.name ?? value) };
};

// `prompts` names the built-in questions to show. Read a list of keys, a list
// of { key | field, mode } objects, or a { key: mode | boolean } map; "off"
// and false mean "don't ask".
const builtinKeys = (prompts: unknown): string[] => {
  const shown = (v: unknown) => v !== false && v !== "off" && v != null;
  if (Array.isArray(prompts))
    return prompts.flatMap((p) => {
      if (typeof p === "string") return [p];
      const key = p?.key ?? p?.field ?? p?.name ?? p?.id;
      return typeof key === "string" && shown(p.mode ?? p.enabled ?? true) ? [key] : [];
    });
  if (prompts && typeof prompts === "object")
    return Object.entries(prompts).flatMap(([k, v]) => (shown(v) ? [k.replace(/_mode$/, "")] : []));
  return [];
};

const toBuiltins = (about: any): KioskAboutBuiltin[] =>
  builtinKeys(about?.prompts).flatMap((key): KioskAboutBuiltin[] => {
    const label = BUILTIN_LABELS[key] ?? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    if (key === "age")
      return [{ key, label, kind: "number", options: [], prefer_not_to_say: about?.age_prefer_not_to_say === true }];
    const options = arr(about?.options?.[key])
      .map(toOption)
      .filter((o): o is { value: string; label: string } => o != null);
    // A choice question with nothing to pick from can't be asked.
    return options.length ? [{ key, label, kind: "choice", options }] : [];
  });

const toProfile = (list: unknown): ProfilePrompt[] =>
  arr(list).flatMap((p): ProfilePrompt[] => {
    const options = arr(p?.options)
      .map((o) => (o && o.id != null ? { id: String(o.id), label: String(o.label ?? o.id) } : null))
      .filter((o): o is { id: string; label: string } => o != null);
    if (typeof p?.field_id !== "string" || p.mode === "off" || !options.length) return [];
    return [{ field_id: p.field_id, label: String(p.label ?? ""), mode: p.mode === "required" ? "required" : "optional", options }];
  });

export const toKioskConfig = (w: any, receivedAt = Date.now()): KioskConfig => {
  const serverTime = ms(w.server_time);
  const t = w.timers ?? {};
  const about = w.about_you ?? {};
  return {
    schema: CONFIG_SCHEMA,
    version: num(w.version, 0),
    clock_offset_ms: Number.isNaN(serverTime) ? 0 : serverTime - receivedAt,
    business: {
      name: w.business?.name ?? "",
      logo_url: w.business?.logo_url ?? null,
      timezone: w.kiosk?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    kiosk: {
      kiosk_id: w.kiosk?.id,
      name: w.kiosk?.name ?? "",
      location_id: w.kiosk?.location_id ?? null,
      location: w.kiosk?.location_name ?? null,
      day_start_minute: num(w.kiosk?.business_day_start_minute, 360),
    },
    welcome: {
      ...DEFAULT_WELCOME,
      headline: str(w.kiosk?.welcome_text)?.trim() ?? DEFAULT_WELCOME.headline,
      line: str(w.kiosk?.welcome_subtext)?.trim() ?? DEFAULT_WELCOME.line,
    },
    // Slot order is the vendor's `position` (1–5), not the array order.
    items: arr(w.items)
      .map((x, i) => ({ x, pos: num(x?.position, i + 1) }))
      .sort((a, b) => a.pos - b.pos)
      .map(({ x }) => toItem(x))
      .filter((i): i is KioskItem => i != null)
      .slice(0, 5),
    reactions: arr(w.reactions)
      .filter((r) => r?.reaction_id && r?.type)
      .map((r, i) => ({ ...r, display_order: num(r.display_order, i) })),
    timers: {
      idle_reset_s: num(t.idle_reset_seconds, 45),
      thanks_reset_s: num(t.thank_you_reset_seconds, 8),
      lockout_s: num(t.lockout_seconds, 20),
    },
    about_you: {
      enabled: !!about.ask,
      builtins: toBuiltins(about),
      profile: toProfile(about.profile),
      notice: str(about.notice),
    },
    live_windows: toWindows(w.live_windows),
    questions: toDayQuestions(w.questions),
    next_opening_at: str(w.next_opening_at),
  };
};

const toDevice = (w: any): KioskDevice => ({
  device_token: w?.device_token,
  kiosk_id: w?.kiosk?.id,
  kiosk_name: w?.kiosk?.name,
  location_id: w?.kiosk?.location_id ?? null,
  heartbeat_interval_s: w?.heartbeat_interval_seconds,
});

export const toTrivia = (t: any): KioskTriviaResult => ({
  survey_question_id: t?.survey_question_id ?? t?.question_id ?? null,
  correct: typeof t?.correct === "boolean" ? t.correct : null,
  correct_option: t?.correct_option ?? null,
  fun_fact: t?.fun_fact ?? null,
  pct_right: typeof t?.pct_right === "number" ? t.pct_right : null,
  pct_right_today: typeof t?.pct_right_today === "number" ? t.pct_right_today : null,
});

// One result per answer, in the order sent. Ids are matched when present,
// otherwise by position.
const toResults = (body: any, sent: KioskSubmission[]): KioskSubmissionResult[] => {
  const list = arr(body?.results ?? body?.submissions ?? body);
  return sent.map((s, i) => {
    const r = list.find((x) => x?.client_submission_id === s.client_submission_id) ?? list[i];
    const status: KioskSubmissionStatus =
      r?.status === "duplicate" || r?.status === "rejected" ? r.status : "accepted";
    return {
      client_submission_id: s.client_submission_id,
      status,
      review_id: r?.review_id ?? null,
      trivia: arr(r?.trivia).map(toTrivia),
      reason: r?.reason ?? null,
      detail: r?.detail ?? null,
    };
  });
};

// ---- transport ----------------------------------------------------------------

type KioskRequest = {
  method: "GET" | "POST";
  path: string; // e.g. "kiosk/config"
  body?: unknown;
  headers: Record<string, string>;
  timeoutMs?: number;
};
export type KioskHttpResponse = { status: number; data: any; headers: Record<string, string> };

const API_URL = import.meta.env.VITE_APP_API_URL;

// No ApiHelper here: the kiosk must handle 429 itself (the full-page rate-limit
// gate would take over a customer-facing tablet) and must see 304 + ETag.
export const send = async (req: KioskRequest): Promise<KioskHttpResponse> => {
  try {
    const res = await axios.request({
      method: req.method,
      url: `${API_URL}${req.path}`,
      data: req.body,
      headers: req.headers,
      timeout: req.timeoutMs ?? 20_000,
      validateStatus: () => true,
    });
    return { status: res.status, data: res.data, headers: (res.headers ?? {}) as Record<string, string> };
  } catch {
    return { status: 0, data: null, headers: {} }; // network down, CORS, timeout
  }
};

export const baseHeaders = (): Record<string, string> => ({ ...(apiHeader(false)!.headers as Record<string, string>) });
const authHeaders = (token: string): Record<string, string> => ({ ...baseHeaders(), Authorization: `Kiosk ${token}` });

export const unwrap = (body: any) => (body && typeof body === "object" && "data" in body && body.data ? body.data : body);
export const errorCode = (res: KioskHttpResponse) => String(res.data?.error ?? "");

// Shared error mapping for every call made with a device token.
const common = (res: KioskHttpResponse): Common => {
  const code = errorCode(res);
  // KIOSK_TOKEN_MISSING / KIOSK_TOKEN_INVALID: the tablet was unpaired.
  if (res.status === 401) return { status: "unpaired" };
  if (code === "KIOSK_NOT_PUBLISHED") return { status: "blocked", reason: "not_published", code };
  // KIOSK_DISABLED, VENDOR_SUSPENDED, VENDOR_SUBSCRIPTION_LOCKED.
  if (res.status === 403) return { status: "blocked", reason: "closed", code };
  if (res.status === 429) return { status: "rate_limited" };
  return { status: "error" };
};

export const ok = (res: KioskHttpResponse) => res.status >= 200 && res.status < 300;

// server_time − device clock, or null when the reply has none.
const offsetFrom = (serverTime: unknown, receivedAt: number) => {
  const t = ms(serverTime);
  return Number.isNaN(t) ? null : t - receivedAt;
};

// ---- calls ----------------------------------------------------------------------

// Seconds until a 429 lifts: x-ratelimit-reset or Retry-After, else 60.
const retryAfter = (res: KioskHttpResponse) => {
  const raw = Number(res.headers?.["x-ratelimit-reset"] ?? res.headers?.["retry-after"]);
  return Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : 60;
};

export const pairKiosk = async (code: string): Promise<PairResult> => {
  // Same rule as the API; never send a code it would reject anyway.
  if (!isValidPairCode(code)) return { status: "invalid_format" };
  const res = await send({
    method: "POST",
    path: `${BASE}/pair`,
    body: { code, app_version: APP_VERSION },
    headers: baseHeaders(),
  });
  if (ok(res)) {
    const device = toDevice(unwrap(res.data));
    return device.device_token && device.kiosk_id ? { status: "ok", data: device } : { status: "error" };
  }
  if (res.status === 0) return { status: "offline" };
  // 401 KIOSK_PAIRING_CODE_INVALID covers a wrong, expired or used code.
  if (res.status === 401 || errorCode(res) === "KIOSK_PAIRING_CODE_INVALID") return { status: "invalid_code" };
  if (res.status === 400 || errorCode(res) === "VALIDATION_ERROR") return { status: "invalid_format" };
  if (res.status === 429) return { status: "rate_limited", retryAfterSeconds: retryAfter(res) };
  return { status: "error" };
};

// `etag`: send only when a config is cached, since 304 has no body.
export const getKioskConfig = async (token: string, etag?: string | null): Promise<ConfigResult> => {
  const headers = authHeaders(token);
  if (etag) headers["If-None-Match"] = etag;
  const res = await send({ method: "GET", path: `${BASE}/config`, headers });
  if (res.status === 304) return { status: "not_modified", clock_offset_ms: null };
  if (ok(res)) {
    const wire = unwrap(res.data);
    if (!wire?.kiosk?.id) return { status: "error" };
    return { status: "ok", data: toKioskConfig(wire), etag: res.headers?.etag ?? null };
  }
  return common(res);
};

const toCommand = (c: any): KioskCommand | null =>
  typeof c?.id === "string" && ["reload", "clear_cache", "unpair"].includes(c.type) ? { id: c.id, type: c.type } : null;

export const sendKioskHeartbeat = async (
  token: string,
  beat: { app_version: string; battery_pct: number | null; queued_count: number; config_version: number | null },
): Promise<KioskResult<KioskHeartbeatReply>> => {
  const body: Record<string, unknown> = { app_version: beat.app_version, queued_count: beat.queued_count };
  if (beat.battery_pct != null) body.battery_pct = beat.battery_pct;
  if (beat.config_version) body.config_version = beat.config_version;
  const res = await send({ method: "POST", path: `${BASE}/heartbeat`, body, headers: authHeaders(token) });
  if (!ok(res)) return common(res);
  const data = unwrap(res.data);
  return {
    status: "ok",
    data: {
      clock_offset_ms: offsetFrom(data?.server_time, Date.now()),
      heartbeat_interval_s: typeof data?.heartbeat_interval_seconds === "number" ? data.heartbeat_interval_seconds : null,
      live_version: typeof data?.live_version === "number" ? data.live_version : null,
      command: toCommand(data?.command),
    },
  };
};

// Tell the server a command was carried out. False = it will come back.
export const ackKioskCommand = async (token: string, id: string): Promise<boolean> =>
  ok(
    await send({
      method: "POST",
      path: `${BASE}/commands/${encodeURIComponent(id)}/ack`,
      headers: authHeaders(token),
    }),
  );

// 1–50 answers. Any non-2xx keeps the whole batch for a retry.
export const postKioskSubmissions = async (
  token: string,
  submissions: KioskSubmission[],
  timeoutMs?: number,
): Promise<KioskResult<KioskSubmissionResult[]>> => {
  const res = await send({
    method: "POST",
    path: `${BASE}/submissions`,
    body: { submissions },
    headers: authHeaders(token),
    timeoutMs,
  });
  if (!ok(res)) return common(res);
  return { status: "ok", data: toResults(unwrap(res.data), submissions) };
};

// ---- clock ------------------------------------------------------------------------

// "Now" on the server's clock: device time corrected by the last server_time
// from a config or heartbeat reply.
let clockOffsetMs = 0;
export const setKioskClockOffset = (offsetMs: number | null | undefined) => {
  if (typeof offsetMs === "number" && Number.isFinite(offsetMs)) clockOffsetMs = offsetMs;
};
export const kioskNow = (): Date => new Date(Date.now() + clockOffsetMs);
