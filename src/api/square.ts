import { DEMO_LOCATIONS, DEMO_PRODUCTS, DEMO_RECEIPTS } from "../data/squareDemo";
import type { ReceiptClosedReason, SquareItem, SquareSale, SquareSession } from "./squareTypes";

export type * from "./squareTypes";

// Square receipt flow. Until the backend endpoints are ready, sales come from
// a Square Sandbox account in `npm run dev` when SQUARE_ACCESS_TOKEN is set
// (dev/squareSandbox.ts), and from sample data otherwise. Reviews aren't saved.

export type SquareReaction = {
  id: string;
  label: string;
  /** Completes "How strongly did you feel …?" */
  feeling: string;
  icon: string;
  color: string;
};

export type SquarePrivacyMode = "anonymous" | "confidential" | "identifiable";

export type SquareLocation = {
  code: string;
  business_name: string;
  location_name: string;
  reactions: SquareReaction[];
  /** Reasons offered when reviewing the whole purchase. */
  drivers: string[];
  /** Reasons offered when reviewing one product. */
  item_drivers: string[];
  /** The same two lists for customers without a receipt, who may not have bought anything. */
  visit_drivers: string[];
  visit_item_drivers: string[];
  privacy_mode: SquarePrivacyMode;
  /** null when rewards are off. */
  reward_points: number | null;
};

export type ReceiptResult =
  | { status: "ok"; session: SquareSession }
  | { status: "not_found"; tries_left: number }
  | { status: "need_total" }
  | { status: "paused"; retry_at: number }
  | { status: ReceiptClosedReason };

export type SquareAnswer = {
  /** null when the review is for the whole purchase or visit. */
  item_id: string | null;
  reaction_id: string;
  strength: number;
  driver: string;
  comment: string | null;
};

const SANDBOX = import.meta.env.DEV && !!import.meta.env.VITE_APP_SQUARE_SANDBOX;
const MAX_TRIES = 5;
const PAUSE_MS = 15 * 60 * 1000;

// The backend will keep these; here they reset on page reload.
let wrongTries = 0;
let pausedUntil = 0;
let visits = 0;
const openSales = new Map<string, SquareSale>();
const reviewedByToken = new Map<string, Set<string | null>>();

const wait = () => new Promise((resolve) => window.setTimeout(resolve, 500));

const fromSandbox = async <T>(path: string): Promise<T> => {
  const res = await fetch(`/square-sandbox${path}`);
  if (!res.ok) throw new Error(`Square Sandbox request failed (${res.status})`);
  return res.json();
};

const findSales = async (receiptNumber: string): Promise<SquareSale[]> => {
  if (SANDBOX) return fromSandbox(`/sales?receipt_number=${encodeURIComponent(receiptNumber)}`);
  await wait();
  return DEMO_RECEIPTS.filter((r) => r.number === receiptNumber).map(({ number, ...sale }) => ({
    ...sale,
    token: `${number}-${sale.total_cents}`,
  }));
};

// Everything on the receipt has been reviewed: the whole purchase and each item.
const isAnswered = (sale: SquareSale) =>
  (reviewedByToken.get(sale.token)?.size ?? 0) > sale.items.length;

export const getSquareLocation = async (code: string): Promise<SquareLocation | null> => {
  const location = DEMO_LOCATIONS[code.toUpperCase()];
  if (!SANDBOX) await wait();
  if (!location) return null;
  // Reactions, reasons, privacy and points are Rate + React settings, not Square's.
  return SANDBOX ? { ...location, ...(await fromSandbox<Partial<SquareLocation>>("/location")) } : location;
};

export const verifyReceipt = async (
  receiptNumber: string,
  totalCents: number | null,
): Promise<ReceiptResult> => {
  if (Date.now() < pausedUntil) return { status: "paused", retry_at: pausedUntil };

  const sales = await findSales(receiptNumber.toUpperCase());
  if (sales.length > 1 && totalCents === null) return { status: "need_total" };

  const sale = sales.length > 1 ? sales.find((s) => s.total_cents === totalCents) : sales[0];
  if (!sale) {
    wrongTries += 1;
    if (wrongTries >= MAX_TRIES) {
      wrongTries = 0;
      pausedUntil = Date.now() + PAUSE_MS;
      return { status: "paused", retry_at: pausedUntil };
    }
    return { status: "not_found", tries_left: MAX_TRIES - wrongTries };
  }

  if (sale.state !== "open") return { status: sale.state };
  if (isAnswered(sale)) return { status: "answered" };
  wrongTries = 0;
  openSales.set(sale.token, sale);
  return {
    status: "ok",
    session: { token: sale.token, total_cents: sale.total_cents, items: sale.items },
  };
};

/** For customers without a receipt: they can review their visit or any product the store sells. */
export const startVisit = async (code: string): Promise<SquareSession> => {
  if (!SANDBOX) await wait();
  const items = SANDBOX
    ? await fromSandbox<SquareItem[]>("/products")
    : (DEMO_PRODUCTS[code.toUpperCase()] ?? []);
  visits += 1;
  const session = { token: `visit-${visits}`, total_cents: null, items };
  openSales.set(session.token, { ...session, state: "open" });
  return session;
};

export const submitSquareReaction = async (
  token: string,
  answer: SquareAnswer,
): Promise<{ status: "ok" | ReceiptClosedReason }> => {
  await wait();
  const sale = openSales.get(token);
  if (!sale) return { status: "closed" };
  const reviewed = reviewedByToken.get(token) ?? new Set();
  if (reviewed.has(answer.item_id)) return { status: "answered" };
  reviewedByToken.set(token, reviewed.add(answer.item_id));
  return { status: "ok" };
};
