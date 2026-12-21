import type {
  KioskConfig,
  KioskDevice,
  KioskHeartbeat,
  KioskItem,
  KioskResponse,
  KioskResult,
  KioskTriviaQuestion,
  PairResult,
} from "./kiosk";
import type { ScanQrReaction } from ".";

// ---------------------------------------------------------------------------
// Local stand-in for the kiosk API until the backend ships it. Sample data is
// taken from kios/Rate + React Kiosk Prototype. Delete this file (and the
// VITE_APP_KIOSK_MOCK switch) once the real endpoints are live.
//
// URL knobs (mock only), e.g. /kiosk?scenario=single&at=2026-12-21T07:00
//   scenario = cafe (default) | single | closed | about
//   at       = start the kiosk clock at this local date-time; it keeps ticking
//   unpair=1 = forget the pairing on load
// Pair codes: 123456 pairs, 000000 is "expired", anything else is "wrong".
// ---------------------------------------------------------------------------

const params = () => new URLSearchParams(window.location.search);

const loadedAt = Date.now();
const startAt = (() => {
  const raw = params().get("at");
  const t = raw ? new Date(raw).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
})();

export const mockNow = (): Date =>
  startAt == null ? new Date() : new Date(startAt + (Date.now() - loadedAt));

const delay = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const offline = () => typeof navigator !== "undefined" && !navigator.onLine;

const reaction = (
  type: string,
  label: string,
  file: string,
  background_color: string,
  display_order: number,
): ScanQrReaction => ({
  reaction_id: `rx-${type}`,
  type,
  label,
  media_url: `media/reactions/${file}`,
  background_color,
  display_order,
});

const REACTIONS: ScanQrReaction[] = [
  reaction("like", "Like", "like.gif", "#E1EBFF", 1),
  reaction("love", "Love", "love.gif", "#FFE1E2", 2),
  reaction("fire", "Fire", "fire.gif", "#FFBF97", 3),
  reaction("wow", "Wow", "wow.gif", "#CAFFE4", 4),
  reaction("haha", "Haha", "haha.gif", "#CBE1FF", 5),
  reaction("sad", "Sad", "sad.gif", "#E0FFA1", 6),
  reaction("angry", "Frustration", "angry.gif", "#F5DBFF", 7),
];

const D4 = ["like", "love", "fire", "wow"];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const item = (p: Partial<KioskItem> & Pick<KioskItem, "item_id" | "type" | "icon" | "title">): KioskItem => ({
  subtitle: "",
  question: "How would you rate it?",
  reactions: D4,
  intensity: true,
  manual_override: null,
  schedule: { mode: "always" },
  image_url: null,
  ...p,
});

const LIB: Record<string, KioskItem> = {
  special: item({
    item_id: "a", type: "PRODUCT", icon: "🌯", title: "Today's Special",
    subtitle: "Chicken Shawarma Wrap",
  }),
  coffee: item({
    item_id: "b", type: "PRODUCT", icon: "☕", title: "Coffee & Drinks",
    subtitle: "Espresso bar", question: "How was your drink?",
  }),
  counter: item({
    item_id: "c", type: "SERVICE", icon: "🙋", title: "Counter Service",
    subtitle: "Friendliness and speed", question: "How was the service?",
    reactions: ["like", "love", "angry", "sad"],
  }),
  weekly: item({
    item_id: "e", type: "SURVEY", icon: "💬", title: "This Week's Question",
    subtitle: "Do we listen to your ideas?", question: "Do we listen to your ideas?",
    reactions: ["like", "love", "wow", "angry", "sad", "haha"],
    // Mon, Wed, Fri — full business day 6 AM → 6 AM (overnight window)
    schedule: { mode: "window", days: [1, 3, 5], from: 6, to: 6 },
  }),
  trivia: item({
    item_id: "t", type: "TRIVIA", icon: "🧠", title: "Daily Trivia",
    subtitle: "Random question, no repeat", question: "",
    reactions: ["love", "wow", "haha", "fire"], intensity: false,
    // Sun, Tue, Thu, Sat — the days the weekly question is off
    schedule: { mode: "window", days: [0, 2, 4, 6], from: 6, to: 6 },
  }),
  event: item({
    item_id: "h", type: "SURVEY", icon: "🎉", title: "Saturday Event",
    subtitle: "Live music night", question: "How was the event?",
    reactions: ["love", "wow", "like", "fire"],
    schedule: { mode: "window", days: [6], from: 9, to: 16 },
  }),
  popup: item({
    item_id: "p", type: "SPACE", icon: "✨", title: "Pop-up Check",
    subtitle: "Tables and restrooms", question: "How clean does it feel?",
    schedule: { mode: "random", days: EVERY_DAY, seed: 42 },
  }),
};

const SCENARIOS: Record<string, { items: KioskItem[]; about: boolean }> = {
  cafe: { items: [LIB.special, LIB.coffee, LIB.counter, LIB.weekly, LIB.trivia], about: false },
  single: { items: [LIB.weekly, LIB.trivia], about: false },
  closed: { items: [LIB.event, LIB.popup], about: false },
  about: { items: [LIB.special, LIB.weekly, LIB.trivia], about: true },
};

const scenario = () => SCENARIOS[params().get("scenario") ?? ""] ?? SCENARIOS.cafe;

const PREFER_NOT = { id: "na", label: "Prefer not to say" };

const buildConfig = (kioskId: string): KioskConfig => {
  const s = scenario();
  return {
    version: 1,
    business: {
      name: "Sample Café",
      logo_url: "media/vendor/starbucks.svg",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    kiosk: { kiosk_id: kioskId, name: "Front Counter", location: "Main Street" },
    welcome: {
      headline: "Welcome to Rate + React",
      line: "Tap anywhere to share how you feel. Anonymous, with no app or login.",
      button_label: "Tap to begin",
    },
    items: s.items,
    reactions: REACTIONS,
    timers: { thanks_reset_s: 8, idle_reset_s: 45, lockout_s: 20 },
    about_you: {
      enabled: s.about,
      prompts: [
        {
          field_id: "employment", label: "Employment type", mode: "optional",
          options: [{ id: "salary", label: "Salary" }, { id: "hourly", label: "Hourly" }, { id: "union", label: "Union" }, PREFER_NOT],
        },
        {
          field_id: "department", label: "Department", mode: "optional",
          options: [{ id: "ops", label: "Operations" }, { id: "office", label: "Office" }, { id: "prod", label: "Production" }, PREFER_NOT],
        },
        {
          field_id: "shift", label: "Shift", mode: "optional",
          options: [{ id: "1", label: "1st" }, { id: "2", label: "2nd" }, { id: "3", label: "3rd" }, PREFER_NOT],
        },
      ],
    },
    trivia: { order: "random", show_answer: true, show_fun_fact: true, show_percent: true, ask_fun_rating: true },
    consent: {
      required: true,
      text: "I acknowledge the sharing of my personal information and consent to its collection, use, and processing for the intended purposes.",
    },
    heartbeat_interval_s: 60,
  };
};

const TRIVIA: KioskTriviaQuestion[] = [
  ["How many states are in the USA?", "Geography", ["48", "50", "51", "52"], 1, "Hawaii became the 50th state in 1959.", 71],
  ["What planet is known as the Red Planet?", "Science", ["Venus", "Jupiter", "Mars", "Saturn"], 2, "Iron oxide dust gives Mars its red color.", 88],
  ["How many minutes are in a day?", "Numbers", ["1,140", "1,240", "1,340", "1,440"], 3, "24 hours times 60 minutes.", 46],
  ["Which ocean is the largest?", "Geography", ["Pacific", "Atlantic", "Indian", "Arctic"], 0, "The Pacific covers about a third of Earth.", 74],
  ["How many sides does a hexagon have?", "Numbers", ["4", "5", "6", "8"], 2, "Honeycomb cells are hexagons.", 92],
].map(([question, category, options, correct_index, fun_fact, percent_correct], i) => ({
  question_id: `q${i + 1}`,
  question: question as string,
  category: category as string,
  options: options as string[],
  correct_index: correct_index as number,
  fun_fact: fun_fact as string,
  percent_correct: percent_correct as number,
}));

// Server-side "random, no repeat": least-seen question first.
const seen: Record<string, number> = {};

export const MOCK_RESPONSES_KEY = "kiosk.mock-responses";

export async function pair(code: string): Promise<PairResult> {
  await delay(600);
  if (offline()) return { status: "error" };
  if (code === "123456")
    return { status: "ok", data: { device_token: `mock-${Date.now()}`, kiosk_id: "kiosk-front-counter" } as KioskDevice };
  if (code === "000000") return { status: "expired_code" };
  return { status: "invalid_code" };
}

export async function getConfig(_token: string): Promise<KioskResult<KioskConfig>> {
  await delay();
  if (offline()) return { status: "error" };
  return { status: "ok", data: buildConfig("kiosk-front-counter") };
}

export async function getNextTrivia(_token: string, _itemId: string): Promise<KioskResult<KioskTriviaQuestion>> {
  await delay(250);
  if (offline()) return { status: "error" };
  let best = TRIVIA[0];
  let min = Infinity;
  for (const q of TRIVIA) {
    const score = (seen[q.question_id] ?? 0) + Math.random() * 0.5;
    if (score < min) {
      min = score;
      best = q;
    }
  }
  seen[best.question_id] = (seen[best.question_id] ?? 0) + 1;
  return { status: "ok", data: best };
}

export async function postResponses(
  _token: string,
  responses: KioskResponse[],
): Promise<KioskResult<{ accepted: string[] }>> {
  await delay();
  if (offline()) return { status: "error" };
  // Store like the server would: keyed by client_id, so a retry never duplicates.
  try {
    const stored: Record<string, KioskResponse> = JSON.parse(localStorage.getItem(MOCK_RESPONSES_KEY) ?? "{}");
    for (const r of responses) stored[r.client_id] = r;
    localStorage.setItem(MOCK_RESPONSES_KEY, JSON.stringify(stored));
    console.info(`[kiosk mock] stored ${responses.length} response(s); ${Object.keys(stored).length} total`, responses);
  } catch {
    /* storage full or blocked — still accept */
  }
  return { status: "ok", data: { accepted: responses.map((r) => r.client_id) } };
}

export async function heartbeat(
  _token: string,
  beat: KioskHeartbeat,
): Promise<KioskResult<{ config_version: number | null }>> {
  await delay(150);
  if (offline()) return { status: "error" };
  console.debug("[kiosk mock] heartbeat", beat);
  return { status: "ok", data: { config_version: 1 } };
}
