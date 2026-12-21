import type { ScanQrReaction } from "../../api";
import type { KioskConfig, KioskItem, KioskTriviaQuestion } from "../../api/kiosk";

// The customer's path through the kiosk. "Nothing live" isn't a state: it's
// what Welcome shows when no item is live (see Kiosk.tsx).
export type KioskScreenName =
  | "welcome"
  | "choose"
  | "about"
  | "rate"
  | "trivia"
  | "triviaResult"
  | "thanks";

export type Flow = {
  screen: KioskScreenName;
  // Bumped on every screen change; keys the idle timer and error boundary.
  seq: number;
  itemId: string | null;
  // About-you is asked once per person, before their first item.
  aboutDone: boolean;
  about: Record<string, string>;
  reaction: string | null;
  intensity: number | null;
  consent: boolean;
  trivia: KioskTriviaQuestion | null;
  triviaFailed: boolean;
  triviaAnswer: number | null;
};

export const initialFlow = (seq = 0): Flow => ({
  screen: "welcome",
  seq,
  itemId: null,
  aboutDone: false,
  about: {},
  reaction: null,
  intensity: null,
  consent: false,
  trivia: null,
  triviaFailed: false,
  triviaAnswer: null,
});

// Clears the per-item answers (not the about-you answers).
const freshItem = {
  reaction: null,
  intensity: null,
  consent: false,
  trivia: null,
  triviaFailed: false,
  triviaAnswer: null,
};

export type FlowAction =
  | { type: "reset" }
  | { type: "choose" }
  | { type: "about"; itemId: string }
  | { type: "aboutAnswer"; fieldId: string; optionId: string }
  | { type: "aboutDone"; skip: boolean }
  | { type: "rate"; itemId: string }
  | { type: "trivia"; itemId: string }
  | { type: "triviaLoaded"; question: KioskTriviaQuestion }
  | { type: "triviaFailed" }
  | { type: "triviaAnswer"; index: number }
  | { type: "triviaSubmit" }
  | { type: "rateChange"; reaction: string | null; intensity: number | null; consent: boolean }
  | { type: "thanks" }
  | { type: "configChanged"; itemIds: string[] };

const go = (s: Flow, screen: KioskScreenName, patch: Partial<Flow> = {}): Flow => ({
  ...s,
  ...patch,
  screen,
  seq: s.seq + 1,
});

export const flowReducer = (s: Flow, a: FlowAction): Flow => {
  switch (a.type) {
    case "reset":
      return initialFlow(s.seq + 1);
    case "choose":
      return go(s, "choose", { itemId: null, ...freshItem });
    case "about":
      return go(s, "about", { itemId: a.itemId, ...freshItem });
    case "aboutAnswer":
      return { ...s, about: { ...s.about, [a.fieldId]: a.optionId } };
    case "aboutDone":
      return { ...s, aboutDone: true, about: a.skip ? {} : s.about };
    case "rate":
      return go(s, "rate", { itemId: a.itemId, ...freshItem });
    case "trivia":
      return go(s, "trivia", { itemId: a.itemId, ...freshItem });
    case "triviaLoaded":
      return s.screen === "trivia" ? { ...s, trivia: a.question, triviaFailed: false } : s;
    case "triviaFailed":
      return s.screen === "trivia" ? { ...s, triviaFailed: true } : s;
    case "triviaAnswer":
      return { ...s, triviaAnswer: a.index };
    case "triviaSubmit":
      return go(s, "triviaResult", { reaction: null });
    case "rateChange":
      return { ...s, reaction: a.reaction, intensity: a.intensity, consent: a.consent };
    case "thanks":
      return go(s, "thanks");
    case "configChanged":
      // A republish removed the item someone is answering: start over.
      return s.itemId && !a.itemIds.includes(s.itemId) ? initialFlow(s.seq + 1) : s;
  }
};

// The item's 2–6 reactions, in the item's order.
export const itemReactions = (all: ScanQrReaction[], types: string[]) =>
  types
    .map((t, i) => {
      const r = all.find((x) => x.type === t);
      return r ? { ...r, display_order: i } : null;
    })
    .filter((r): r is ScanQrReaction => r != null);

export const canSubmitRate = (
  item: KioskItem,
  config: KioskConfig,
  v: { reaction: string | null; intensity: number | null; consent: boolean },
) =>
  !!v.reaction &&
  (!item.intensity || v.intensity != null) &&
  (!config.consent.required || v.consent);
