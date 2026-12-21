import { apiHeader, getData, postData } from "../utils/ApiHelper";
import type { ProfileAnswer, ProfilePrompt, ScanQrReaction } from ".";
import * as mock from "./kioskMock";

// ---------------------------------------------------------------------------
// Kiosk API contract (PROPOSED — confirm names and shapes with the backend team,
// see kios/KIOSK_DEVELOPMENT.md §2). Until the endpoints exist the kiosk runs on
// the mock in ./kioskMock.ts. Set VITE_APP_KIOSK_MOCK=false to call the real API.
// ---------------------------------------------------------------------------

export const KIOSK_MOCK = import.meta.env.VITE_APP_KIOSK_MOCK !== "false";

export type KioskItemType = "PRODUCT" | "SERVICE" | "SPACE" | "SURVEY" | "TRIVIA";

// Hours are 0–23 in the business time zone. `from >= to` is an overnight
// window: 6 → 6 means "from 6 AM on a listed day until 6 AM the next day".
export type KioskSchedule =
  | { mode: "always" }
  | { mode: "window"; days: number[]; from: number; to: number }
  | {
      mode: "random";
      days: number[];
      // Server-provided so every kiosk agrees on the same 2-hour window.
      // `windows` (keyed YYYY-MM-DD) wins; otherwise the window is derived
      // from `seed` + the business date.
      seed: number;
      windows?: Record<string, { from: number; to: number }>;
    };

export type KioskItem = {
  item_id: string;
  type: KioskItemType;
  icon: string; // emoji shown when there's no image
  image_url?: string | null;
  title: string;
  subtitle: string;
  question: string;
  reactions: string[]; // reaction `type`s, 2–6, in display order
  intensity: boolean; // ask "+1 … +5"
  // Vendor's manual switch: "on"/"off" override the schedule, null follows it.
  manual_override: "on" | "off" | null;
  schedule: KioskSchedule;
};

export type KioskTriviaSettings = {
  order: "random" | "fixed";
  show_answer: boolean;
  show_fun_fact: boolean;
  show_percent: boolean;
  ask_fun_rating: boolean;
};

export type KioskConfig = {
  version: number;
  business: { name: string; logo_url: string; timezone: string };
  kiosk: { kiosk_id: string; name: string; location?: string | null };
  welcome: { headline: string; line: string; button_label: string };
  items: KioskItem[]; // vendor slot order, at most 5
  reactions: ScanQrReaction[];
  timers: { thanks_reset_s: number; idle_reset_s: number; lockout_s: number };
  about_you: { enabled: boolean; prompts: ProfilePrompt[] };
  trivia: KioskTriviaSettings;
  consent: { required: boolean; text: string };
  heartbeat_interval_s: number;
};

export type KioskTriviaQuestion = {
  question_id: string;
  question: string;
  category?: string | null;
  options: string[]; // A–D
  correct_index: number;
  fun_fact?: string | null;
  percent_correct?: number | null; // "% got it right today"
};

export type KioskResponse = {
  client_id: string; // client-generated, makes retries idempotent
  kiosk_id: string;
  item_id: string;
  config_version: number;
  created_at: string; // ISO
  reaction: string | null;
  intensity: number | null;
  consent: boolean;
  profile: ProfileAnswer[];
  trivia?: { question_id: string; answer_index: number; correct: boolean };
};

export type KioskHeartbeat = {
  online: boolean;
  battery_level: number | null; // 0–1
  charging: boolean | null;
  app_version: string;
  config_version: number | null;
  queue_pending: number;
};

export type KioskDevice = { device_token: string; kiosk_id: string };

type Common = { status: "unpaired" } | { status: "rate_limited" } | { status: "error" };
export type KioskResult<T> = { status: "ok"; data: T } | Common;

export type PairResult =
  | { status: "ok"; data: KioskDevice }
  | { status: "invalid_code" }
  | { status: "expired_code" }
  | { status: "rate_limited" }
  | { status: "error" };

// ---- real HTTP ------------------------------------------------------------

const deviceHeader = (token: string) => {
  const base = apiHeader(false)!;
  return { headers: { ...base.headers, "x-device-token": token } };
};

// Proposed error mapping: 401/410 or error KIOSK_UNPAIRED/KIOSK_REVOKED means
// this tablet must pair again.
const toResult = <T>(response: any, pick: (body: any) => T): KioskResult<T> => {
  const code = Number(response?.status);
  if (code >= 200 && code < 300) return { status: "ok", data: pick(response.data) };
  const err = String(response?.data?.error ?? "");
  if (code === 401 || code === 410 || err === "KIOSK_UNPAIRED" || err === "KIOSK_REVOKED")
    return { status: "unpaired" };
  if (code === 429) return { status: "rate_limited" };
  return { status: "error" };
};

// The kiosk handles 429 itself: the full-page rate-limit gate would take over
// a customer-facing tablet.
const quiet = { skipRateLimitGate: true };

const http = {
  async pair(code: string): Promise<PairResult> {
    const res: any = await postData("public/kiosk/pair", { code }, apiHeader(false), quiet);
    const status = Number(res?.status);
    if (status >= 200 && status < 300) return { status: "ok", data: res.data?.data ?? res.data };
    const err = String(res?.data?.error ?? "");
    if (err === "PAIR_CODE_EXPIRED" || status === 410) return { status: "expired_code" };
    if (status === 404 || status === 422 || err === "PAIR_CODE_INVALID")
      return { status: "invalid_code" };
    if (status === 429) return { status: "rate_limited" };
    return { status: "error" };
  },
  async getConfig(token: string): Promise<KioskResult<KioskConfig>> {
    const res = await getData("public/kiosk/config", {}, deviceHeader(token), quiet);
    return toResult(res, (b) => b?.data ?? b);
  },
  async getNextTrivia(token: string, itemId: string): Promise<KioskResult<KioskTriviaQuestion>> {
    const res = await getData("public/kiosk/trivia/next", { item_id: itemId }, deviceHeader(token), quiet);
    return toResult(res, (b) => b?.data ?? b);
  },
  async postResponses(
    token: string,
    responses: KioskResponse[],
  ): Promise<KioskResult<{ accepted: string[] }>> {
    const res = await postData("public/kiosk/responses", { responses }, deviceHeader(token), quiet);
    // Expected: { accepted: client_id[] } — ids already stored count as accepted.
    return toResult(res, (b) => ({
      accepted: (b?.data?.accepted ?? b?.accepted ?? responses.map((r) => r.client_id)) as string[],
    }));
  },
  async heartbeat(
    token: string,
    beat: KioskHeartbeat,
  ): Promise<KioskResult<{ config_version: number | null }>> {
    const res = await postData("public/kiosk/heartbeat", beat, deviceHeader(token), quiet);
    return toResult(res, (b) => ({ config_version: b?.data?.config_version ?? b?.config_version ?? null }));
  },
};

const api = KIOSK_MOCK ? mock : http;

export const pairKiosk = (code: string) => api.pair(code);
export const getKioskConfig = (token: string) => api.getConfig(token);
export const getNextTrivia = (token: string, itemId: string) => api.getNextTrivia(token, itemId);
export const postKioskResponses = (token: string, responses: KioskResponse[]) =>
  api.postResponses(token, responses);
export const sendKioskHeartbeat = (token: string, beat: KioskHeartbeat) =>
  api.heartbeat(token, beat);

// "Now" for the schedule engine. The mock can shift it with ?at= for testing.
export const kioskNow = (): Date => (KIOSK_MOCK ? mock.mockNow() : new Date());
