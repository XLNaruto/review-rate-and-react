// Personal links from a vendor's sends (/l/:token), and the kiosk a link can
// open on the person's phone.
//   GET  public/l/:token                       → what to open; records the click
//   GET  public/l/:token/kiosk                 → the published config, or closed
//   POST public/l/:token/kiosk/trivia/check    → the trivia result; saves nothing
//   POST public/l/:token/kiosk/answers         → one result per answer
//
// Anyone with the token can answer as that person: keep it in memory only,
// never in storage, analytics or logs.
import {
  baseHeaders,
  errorCode,
  ok,
  send,
  toKioskConfig,
  toTrivia,
  unwrap,
  type KioskAnswer,
  type KioskConfig,
  type KioskHttpResponse,
  type KioskSubmission,
  type KioskTriviaResult,
} from "./kiosk";

export type LinkFailure =
  | "invalid" // unknown link, or what it opened was deleted
  | "not_published"
  | "closed" // the vendor turned the kiosk off
  | "not_accepting" // plan limit used up, or the subscription is locked
  | "rate_limited"
  | "offline" // no reply at all
  | "error";
export type LinkResult<T> = { status: "ok"; data: T } | { status: LinkFailure };

export type SendLinkTarget =
  | { kind: "survey" | "qr"; slug: string; send_token: string }
  | { kind: "kiosk"; send_token: string };

export type KioskLinkBusiness = { name: string; logo_url: string | null };
export type KioskLinkConfig =
  | { status: "open"; config: KioskConfig }
  | { status: "closed"; business: KioskLinkBusiness; kiosk_name: string };

// The tablet's submission without the visit and the time: the server sets both.
export type KioskLinkSubmission = Omit<KioskSubmission, "session_id" | "answered_at">;

export type KioskLinkAnswerResult =
  | { status: "accepted" }
  | { status: "duplicate" }
  | { status: "rejected"; reason: string; detail: unknown };

const path = (token: string, rest = "") => `public/l/${encodeURIComponent(token)}${rest}`;

const failure = (res: KioskHttpResponse): { status: LinkFailure } => {
  if (res.status === 0) return { status: "offline" };
  if (res.status === 429) return { status: "rate_limited" };
  switch (errorCode(res)) {
    case "SEND_LINK_NOT_FOUND":
      return { status: "invalid" };
    case "KIOSK_NOT_PUBLISHED":
      return { status: "not_published" };
    case "KIOSK_CLOSED":
      return { status: "closed" };
    case "VENDOR_NOT_ACCEPTING":
    case "VENDOR_SUBSCRIPTION_LOCKED":
      return { status: "not_accepting" };
  }
  return { status: "error" };
};

const fetchLink = async (token: string): Promise<LinkResult<SendLinkTarget>> => {
  const res = await send({ method: "GET", path: path(token), headers: baseHeaders() });
  if (!ok(res)) {
    // A cut-off or mistyped token fails validation instead of the lookup.
    if (res.status === 400 || res.status === 404) return { status: "invalid" };
    return failure(res);
  }
  const d = unwrap(res.data);
  if (d?.kind === "kiosk") return { status: "ok", data: { kind: "kiosk", send_token: d.send_token ?? token } };
  if ((d?.kind === "survey" || d?.kind === "qr") && typeof d.slug === "string" && d.slug)
    return { status: "ok", data: { kind: d.kind, slug: d.slug, send_token: d.send_token ?? token } };
  return { status: "error" };
};

// Every call counts as a click, so concurrent calls (StrictMode's double
// effect) share one request.
const inflight = new Map<string, Promise<LinkResult<SendLinkTarget>>>();

export const openSendLink = (token: string): Promise<LinkResult<SendLinkTarget>> => {
  let pending = inflight.get(token);
  if (!pending) {
    pending = fetchLink(token).finally(() => inflight.delete(token));
    inflight.set(token, pending);
  }
  return pending;
};

// The tablet's default line promises anonymity; a personal link shouldn't.
const DEFAULT_LINE = "It only takes a few seconds, with no app or login.";

export const getKioskLinkConfig = async (token: string): Promise<LinkResult<KioskLinkConfig>> => {
  const res = await send({ method: "GET", path: path(token, "/kiosk"), headers: baseHeaders() });
  if (!ok(res)) return failure(res);
  const d = unwrap(res.data);
  if (d?.status === "closed")
    return {
      status: "ok",
      data: {
        status: "closed",
        business: { name: d.business?.name ?? "", logo_url: d.business?.logo_url ?? null },
        kiosk_name: d.kiosk_name ?? "",
      },
    };
  if (d?.status !== "open" || !d.config?.kiosk?.id) return { status: "error" };
  const config = toKioskConfig(d.config);
  if (!String(d.config.kiosk.welcome_subtext ?? "").trim()) config.welcome.line = DEFAULT_LINE;
  return { status: "ok", data: { status: "open", config } };
};

export const checkKioskLinkTrivia = async (
  token: string,
  body: { config_version: number; item_id: string; answers: KioskAnswer[] },
): Promise<LinkResult<KioskTriviaResult | null>> => {
  const res = await send({ method: "POST", path: path(token, "/kiosk/trivia/check"), body, headers: baseHeaders() });
  if (!ok(res)) return failure(res);
  const first = unwrap(res.data)?.trivia?.[0];
  return { status: "ok", data: first ? toTrivia(first) : null };
};

// Sends one answer. Reuse its client_submission_id on a retry.
export const sendKioskLinkAnswer = async (
  token: string,
  submission: KioskLinkSubmission,
): Promise<LinkResult<KioskLinkAnswerResult>> => {
  const res = await send({
    method: "POST",
    path: path(token, "/kiosk/answers"),
    body: { submissions: [submission] },
    headers: baseHeaders(),
  });
  if (!ok(res)) return failure(res);
  const r = unwrap(res.data)?.results?.[0];
  if (r?.status === "accepted" || r?.status === "duplicate") return { status: "ok", data: { status: r.status } };
  if (r?.status === "rejected")
    return { status: "ok", data: { status: "rejected", reason: String(r.reason ?? ""), detail: r.detail ?? null } };
  return { status: "error" };
};
