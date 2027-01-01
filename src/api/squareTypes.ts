// Kept apart from square.ts so dev/squareSandbox.ts (Node) can use them too.

export type SquareItem = {
  id: string;
  name: string;
  /** Size, modifiers and so on. */
  note: string | null;
  quantity: number;
  /** For the whole line, not each. */
  total_cents: number;
};

/**
 * One verified purchase. The whole purchase and each item take one review per
 * receipt, whichever device sends it.
 */
export type SquareSession = {
  token: string;
  total_cents: number;
  items: SquareItem[];
  /** Item ids already reviewed, on any device; null stands for the whole purchase. */
  reviewed: (string | null)[];
};

export type ReceiptClosedReason = "answered" | "expired" | "closed";

/** A sale found by its receipt number. */
export type SquareSale = Omit<SquareSession, "reviewed"> & { state: "open" | ReceiptClosedReason };
