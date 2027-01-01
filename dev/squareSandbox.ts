import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type { SquareItem, SquareSale } from "../src/api/squareTypes";

// Local testing only: lets the /s/:locationCode page read real sales from a
// Square account: a Sandbox one, or your own live one. It runs inside `npm run dev`, so the token stays on
// this computer and never reaches the browser or a build. The real project
// needs these answers from the backend.

const SANDBOX_URL = "https://connect.squareupsandbox.com";
const LIVE_URL = "https://connect.squareup.com";
const DAY_MS = 24 * 60 * 60 * 1000;
const LINK_DAYS = 10;
// Look back further than a link lasts, so an old receipt shows as expired.
const SEARCH_DAYS = 30;

type Money = { amount?: number };
type Payment = {
  id: string;
  status?: string;
  created_at: string;
  receipt_number?: string;
  order_id?: string;
  total_money?: Money;
  refunded_money?: Money;
};
type LineItem = {
  uid?: string;
  name?: string;
  variation_name?: string;
  quantity: string;
  modifiers?: { name?: string }[];
  gross_sales_money?: Money;
  total_money?: Money;
};
type CatalogItem = {
  id: string;
  is_deleted?: boolean;
  item_data?: {
    name?: string;
    is_archived?: boolean;
    variations?: { item_variation_data?: { price_money?: Money } }[];
  };
};

// The parts of Square's answers used here.
type SquareBody = {
  errors?: { code?: string; detail?: string }[];
  location?: { name?: string; business_name?: string };
  payments?: Payment[];
  cursor?: string;
  objects?: CatalogItem[];
  order?: { line_items?: LineItem[] };
};

type Options = { live?: boolean; token?: string; locationId?: string };

const toItem = (line: LineItem, index: number): SquareItem => {
  const details = [
    line.variation_name === "Regular" ? undefined : line.variation_name,
    ...(line.modifiers ?? []).map((m) => m.name),
  ].filter(Boolean);
  return {
    id: line.uid ?? String(index),
    name: line.name || "Custom item",
    note: details.join(", ") || null,
    quantity: Number(line.quantity),
    total_cents: line.gross_sales_money?.amount ?? line.total_money?.amount ?? 0,
  };
};

const toProduct = ({ id, item_data }: CatalogItem): SquareItem => {
  const prices = new Set(item_data?.variations?.map((v) => v.item_variation_data?.price_money?.amount));
  const [price] = prices;
  return {
    id,
    name: item_data?.name || "Unnamed product",
    note: null,
    quantity: 1,
    total_cents: prices.size === 1 ? (price ?? null) : null,
  };
};

const saleState = (payment: Payment): SquareSale["state"] => {
  const total = payment.total_money?.amount ?? 0;
  if (total > 0 && (payment.refunded_money?.amount ?? 0) >= total) return "closed";
  return Date.now() - Date.parse(payment.created_at) > LINK_DAYS * DAY_MS ? "expired" : "open";
};

export const squareSandbox = ({ live, token, locationId }: Options): Plugin => {
  const squareUrl = live ? LIVE_URL : SANDBOX_URL;

  const square = async (path: string): Promise<SquareBody> => {
    const res = await fetch(`${squareUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    const body = (await res.json()) as SquareBody;
    if (!res.ok) {
      const { code, detail } = body.errors?.[0] ?? {};
      throw new Error(`Square ${res.status} ${code ?? ""}: ${detail ?? "no detail"}`);
    }
    return body;
  };

  const getLocation = async () => {
    const { location } = await square(`/v2/locations/${encodeURIComponent(locationId || "main")}`);
    return {
      business_name: location?.business_name || location?.name || "Square store",
      location_name: location?.name ?? "",
    };
  };

  const findSales = async (receiptNumber: string): Promise<SquareSale[]> => {
    const matches: Payment[] = [];
    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({
        begin_time: new Date(Date.now() - SEARCH_DAYS * DAY_MS).toISOString(),
      });
      // Without a location, Square answers for the account's main one.
      if (locationId) query.set("location_id", locationId);
      if (cursor) query.set("cursor", cursor);
      const page = await square(`/v2/payments?${query}`);
      for (const p of page.payments ?? []) {
        if (p.status === "COMPLETED" && p.receipt_number?.toUpperCase() === receiptNumber) matches.push(p);
      }
      cursor = page.cursor;
    } while (cursor);

    return Promise.all(
      matches.map(async (p) => {
        const order = p.order_id
          ? (await square(`/v2/orders/${encodeURIComponent(p.order_id)}`)).order
          : undefined;
        return {
          token: p.id,
          total_cents: p.total_money?.amount ?? 0,
          items: (order?.line_items ?? []).map(toItem),
          state: saleState(p),
        };
      }),
    );
  };

  // Every product in the account, whichever store sells it: enough for testing.
  const getProducts = async (): Promise<SquareItem[]> => {
    const items: CatalogItem[] = [];
    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({ types: "ITEM" });
      if (cursor) query.set("cursor", cursor);
      const page = await square(`/v2/catalog/list?${query}`);
      items.push(...(page.objects ?? []));
      cursor = page.cursor;
    } while (cursor);
    return items.filter((i) => !i.is_deleted && !i.item_data?.is_archived).map(toProduct);
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("Content-Type", "application/json");
    // Not for other websites open in the same browser: these can be real sales.
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin") {
      res.statusCode = 403;
      res.end("null");
      return;
    }
    try {
      let data: unknown;
      if (url.pathname === "/location") data = await getLocation();
      else if (url.pathname === "/sales")
        data = await findSales((url.searchParams.get("receipt_number") ?? "").toUpperCase());
      else if (url.pathname === "/products") data = await getProducts();
      else res.statusCode = 404;
      res.end(JSON.stringify(data ?? null));
    } catch (e) {
      // The reason shows in the terminal; the page shows its normal error.
      console.error("[square]", e instanceof Error ? e.message : e);
      res.statusCode = 502;
      res.end("null");
    }
  };

  return {
    name: "square-sandbox",
    apply: "serve",
    config: () => ({
      define: { "import.meta.env.VITE_APP_SQUARE_SANDBOX": JSON.stringify(token ? "1" : "") },
    }),
    configureServer(server) {
      if (token) server.middlewares.use("/square-sandbox", (req, res) => void handle(req, res));
    },
  };
};
