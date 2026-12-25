import type { ScanQrReaction } from "../../api";
import type { KioskAnswer, KioskAnswerValue, KioskItem, KioskTriviaResult } from "../../api/kiosk";

// The customer's path through the kiosk (frontend guide §4.1):
//   Welcome → About you? → Choose (skipped with one live item) → item → Thank you
// Trivia: question → How fun was it? → Result (needs the server's reply).
// "Nothing live" isn't a state: it's what Welcome shows when no item is live.
export type KioskScreenName =
  | "welcome"
  | "about"
  | "choose"
  | "rate"
  | "survey"
  | "trivia"
  | "triviaFun"
  | "triviaResult"
  | "thanks";

export type TriviaStatus = "sending" | "done" | "offline";

export type Flow = {
  screen: KioskScreenName;
  // Bumped on every screen change; keys the idle timer and error boundary.
  seq: number;
  // One customer visit. "Rate something else" keeps it; a reset starts anew.
  sessionId: string | null;
  // Items answered in this visit: the server takes one answer per item per
  // session, so they can't be picked again.
  answered: string[];
  // About you, asked once per visit and sent with every answer of it.
  about: Record<string, string>; // profile field_id → option_id
  aboutBuiltin: Record<string, string>; // built-in key → value
  // The open item.
  itemId: string | null;
  shownAt: number; // Date.now() when the item opened, for completion_ms
  questionIds: string[]; // survey / trivia: the day's questions
  // Product / location.
  reaction: string | null;
  intensity: number | null;
  // Survey.
  step: number;
  answers: Record<string, KioskAnswerValue>;
  ratings: Record<string, number>; // 1–5 on reaction questions, when the item asks it
  // Trivia.
  triviaAnswer: string | null; // the option text
  funReaction: string | null;
  funIntensity: number | null;
  triviaStatus: TriviaStatus | null;
  triviaResult: KioskTriviaResult | null;
};

const freshItem = {
  itemId: null,
  shownAt: 0,
  questionIds: [] as string[],
  reaction: null,
  intensity: null,
  step: 0,
  answers: {} as Record<string, KioskAnswerValue>,
  ratings: {} as Record<string, number>,
  triviaAnswer: null,
  funReaction: null,
  funIntensity: null,
  triviaStatus: null,
  triviaResult: null,
};

export const initialFlow = (seq = 0): Flow => ({
  screen: "welcome",
  seq,
  sessionId: null,
  answered: [],
  about: {},
  aboutBuiltin: {},
  ...freshItem,
});

export type FlowAction =
  | { type: "reset" }
  | { type: "begin"; sessionId: string }
  | { type: "about" }
  | { type: "aboutAnswer"; fieldId: string; optionId: string }
  | { type: "aboutBuiltin"; key: string; value: string }
  | { type: "aboutSkip" }
  | { type: "choose" }
  | {
      type: "open";
      screen: "rate" | "survey" | "trivia";
      itemId: string;
      questionIds: string[];
      shownAt: number;
    }
  | { type: "rateChange"; reaction: string | null; intensity: number | null }
  | { type: "surveyAnswer"; questionId: string; value: KioskAnswerValue | null; rating?: number | null }
  | { type: "surveyStep"; step: number }
  | { type: "triviaAnswer"; option: string }
  | { type: "triviaFun" }
  | { type: "funChange"; reaction: string | null; intensity: number | null }
  | { type: "triviaSending" }
  | { type: "triviaDone"; itemId: string; result: KioskTriviaResult | null }
  | { type: "thanks" }
  | { type: "configChanged"; itemIds: string[] };

const go = (s: Flow, screen: KioskScreenName, patch: Partial<Flow> = {}): Flow => ({
  ...s,
  ...patch,
  screen,
  seq: s.seq + 1,
});

const markAnswered = (s: Flow) =>
  s.itemId && !s.answered.includes(s.itemId) ? [...s.answered, s.itemId] : s.answered;

export const flowReducer = (s: Flow, a: FlowAction): Flow => {
  switch (a.type) {
    case "reset":
      return initialFlow(s.seq + 1);
    case "begin":
      return { ...initialFlow(s.seq), sessionId: a.sessionId };
    case "about":
      return go(s, "about", freshItem);
    case "aboutAnswer":
      return { ...s, about: { ...s.about, [a.fieldId]: a.optionId } };
    case "aboutBuiltin": {
      const next = { ...s.aboutBuiltin };
      if (a.value) next[a.key] = a.value;
      else delete next[a.key];
      return { ...s, aboutBuiltin: next };
    }
    case "aboutSkip":
      return { ...s, about: {}, aboutBuiltin: {} };
    case "choose":
      return go(s, "choose", freshItem);
    case "open":
      return go(s, a.screen, {
        ...freshItem,
        itemId: a.itemId,
        questionIds: a.questionIds,
        shownAt: a.shownAt,
      });
    case "rateChange":
      return { ...s, reaction: a.reaction, intensity: a.intensity };
    case "surveyAnswer": {
      const answers = { ...s.answers };
      if (a.value) answers[a.questionId] = a.value;
      else delete answers[a.questionId];
      const ratings = { ...s.ratings };
      if (a.value && a.rating != null) ratings[a.questionId] = a.rating;
      else delete ratings[a.questionId];
      return { ...s, answers, ratings };
    }
    case "surveyStep":
      return go(s, "survey", { step: a.step });
    case "triviaAnswer":
      return { ...s, triviaAnswer: a.option };
    case "triviaFun":
      return go(s, "triviaFun");
    case "funChange":
      return { ...s, funReaction: a.reaction, funIntensity: a.intensity };
    case "triviaSending":
      return go(s, "triviaResult", { triviaStatus: "sending", answered: markAnswered(s) });
    case "triviaDone":
      // Ignore a reply that lands after the customer moved on.
      return s.screen === "triviaResult" && s.itemId === a.itemId && s.triviaStatus === "sending"
        ? { ...s, triviaStatus: a.result ? "done" : "offline", triviaResult: a.result }
        : s;
    case "thanks":
      return go(s, "thanks", { answered: markAnswered(s) });
    case "configChanged":
      // A republish removed the item someone is answering: start over.
      return s.itemId && !a.itemIds.includes(s.itemId) ? initialFlow(s.seq + 1) : s;
  }
};

// The reactions to show, in order: the item's reaction_ids, or (null) the
// vendor's whole active set in display order.
export const itemReactions = (all: ScanQrReaction[], ids: string[] | null): ScanQrReaction[] => {
  if (!ids) return [...all].sort((a, b) => a.display_order - b.display_order);
  return ids
    .map((id, i) => {
      const r = all.find((x) => x.reaction_id === id);
      return r ? { ...r, display_order: i } : null;
    })
    .filter((r): r is ScanQrReaction => r != null);
};

export const canSubmitRate = (item: KioskItem, v: { reaction: string | null; intensity: number | null }) =>
  !!v.reaction && (!item.intensity || v.intensity != null);

export const isAnswered = (v: KioskAnswerValue | undefined) =>
  !!v && (v.type === "multiple_choice" ? v.selected.length > 0 : v.value != null && v.value !== "");

// A survey item with ask_intensity also needs 1–5 on each reaction question.
export const isSurveyAnswered = (item: KioskItem, v: KioskAnswerValue | undefined, rating: number | undefined) =>
  isAnswered(v) && (v?.type !== "reaction" || !item.intensity || rating != null);

// The survey answers as the API takes them, in question order.
export const surveyAnswers = (item: KioskItem, flow: Pick<Flow, "questionIds" | "answers" | "ratings">): KioskAnswer[] =>
  flow.questionIds.flatMap((id): KioskAnswer[] => {
    const answer = flow.answers[id];
    if (!answer) return [];
    if (answer.type !== "reaction") return [{ survey_question_id: id, answer }];
    const rating = item.intensity ? flow.ratings[id] : undefined;
    return [{ survey_question_id: id, answer, reaction: answer.value, ...(rating != null ? { rating } : {}) }];
  });

// The reactions a customer can actually give right now, for the Welcome
// preview: each live item's reaction_ids, in item (slot) order, without
// repeats. A survey counts only when it has a reaction question, and trivia
// only when it asks the "how fun" rating, since otherwise no reactions are
// shown for them.
export const liveReactions = (all: ScanQrReaction[], live: KioskItem[]): ScanQrReaction[] => {
  const seen = new Set<string>();
  const out: ScanQrReaction[] = [];
  for (const item of live) {
    const shows =
      item.type === "product" ||
      item.type === "location" ||
      (item.type === "survey" && item.questions.some((q) => q.type === "reaction")) ||
      (item.type === "trivia" && !!item.trivia?.ask_fun_rating);
    if (!shows) continue;
    for (const r of itemReactions(all, item.reaction_ids)) {
      if (seen.has(r.reaction_id)) continue;
      seen.add(r.reaction_id);
      out.push({ ...r, display_order: out.length });
    }
  }
  return out;
};
