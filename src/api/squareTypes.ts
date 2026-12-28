// Kept apart from square.ts so dev/squareSandbox.ts (Node) can use them too.

export type SquareItem = {
  id: string;
  name: string;
  /** Size, modifiers and so on. */
  note: string | null;
  quantity: number;
  /** For the whole line, not each. null when a store product has several prices. */
  total_cents: number | null;
};

/**
 * One verified purchase, or a visit without a receipt. The whole purchase (or
 * visit) and each item take one review.
 */
export type SquareSession = {
  token: string;
  /** null without a receipt: reviews are then unverified and items are the store's products. */
  total_cents: number | null;
  items: SquareItem[];
};

export type ReceiptClosedReason = "answered" | "expired" | "closed";

/** A sale found by its receipt number. */
export type SquareSale = SquareSession & { state: "open" | ReceiptClosedReason };
