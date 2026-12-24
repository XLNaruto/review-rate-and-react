import { useEffect, useRef, useState } from "react";
import type { KioskBlockReason, KioskConfig } from "../../../api/kiosk";
import { BusinessBlock, KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  reason: KioskBlockReason;
  code: string; // KIOSK_NOT_PUBLISHED, KIOSK_DISABLED, VENDOR_SUSPENDED, …
  config: KioskConfig | null;
  kioskName: string | null;
  online: boolean;
  now: number; // ticks every second (Kiosk.tsx clock)
  lastCheckedAt: number | null;
  nextCheckAt: number | null;
  retryMs: number;
  checking: boolean;
  onCheckNow: () => void;
  onUnpair: () => void;
};

const UNPAIR_CONFIRM_MS = 4_000;

const TEXT: Record<KioskBlockReason, { icon: string; tint: string; title: string; description: string; status: string }> = {
  // 404 KIOSK_NOT_PUBLISHED: seen by staff right after pairing.
  not_published: {
    icon: "🛠️",
    tint: "#ece4ff",
    title: "Almost ready",
    description: "This tablet is paired. Publish the kiosk in the vendor panel and it starts here by itself.",
    status: "Waiting for publish",
  },
  // 403 KIOSK_DISABLED / VENDOR_SUSPENDED / VENDOR_SUBSCRIPTION_LOCKED: may be
  // seen by customers, so the main text stays simple.
  closed: {
    icon: "🌙",
    tint: "#FFE1E2",
    title: "Closed for feedback",
    description: "This kiosk isn't taking feedback right now. Thanks for stopping by!",
    status: "Kiosk closed",
  },
};

// Staff-only detail per error code.
const staffNote = (code: string, kioskName: string | null) => {
  if (code === "KIOSK_DISABLED")
    return `This kiosk is turned off in the vendor panel (Kiosks › ${kioskName ?? "this kiosk"}). Turn it back on and this screen updates by itself.`;
  if (code === "VENDOR_SUSPENDED" || code === "VENDOR_SUBSCRIPTION_LOCKED")
    return "The business account is paused. Check the subscription in the vendor panel, or contact Rate + React support.";
  return "The server isn't accepting feedback from this kiosk right now. It's checked again automatically.";
};

const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const ago = (ms: number, now: number) => {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s} s ago`;
  return `at ${clockTime(ms)}`;
};

// Ring that empties as the next automatic check gets closer.
const CountdownRing = ({ fraction, seconds, busy }: { fraction: number; seconds: number | null; busy: boolean }) => {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-14 h-14 shrink-0" aria-hidden>
      <svg viewBox="0 0 56 56" className={`w-full h-full -rotate-90 ${busy ? "animate-spin" : ""}`}>
        <circle cx="28" cy="28" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-surface-soft" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={busy ? c * 0.75 : c * (1 - fraction)}
          className="text-black transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[13px] font-bold tabular-nums">
        {busy ? "" : seconds != null ? `${seconds}s` : "…"}
      </span>
    </div>
  );
};

// The server says this kiosk can't take feedback (403/404 on the config).
// Kiosk.tsx re-checks a minute after each check and leaves this screen as soon
// as the config loads.
const UnavailableScreen = ({
  reason,
  code,
  config,
  kioskName,
  online,
  now,
  lastCheckedAt,
  nextCheckAt,
  retryMs,
  checking,
  onCheckNow,
  onUnpair,
}: Props) => {
  const text = TEXT[reason];
  const [staffOpen, setStaffOpen] = useState(reason === "not_published");
  const [confirmUntil, setConfirmUntil] = useState(0);
  // Shown after a manual check that found nothing new.
  const [stillBlocked, setStillBlocked] = useState(false);
  const wasChecking = useRef(false);

  useEffect(() => {
    if (wasChecking.current && !checking) {
      // Still mounted after the check: the kiosk is still blocked.
      setStillBlocked(true);
      const t = window.setTimeout(() => setStillBlocked(false), 4_000);
      wasChecking.current = checking;
      return () => window.clearTimeout(t);
    }
    wasChecking.current = checking;
  }, [checking]);

  const confirming = confirmUntil > now;
  const secondsLeft = nextCheckAt ? Math.max(0, Math.ceil((nextCheckAt - now) / 1000)) : null;
  const fraction = secondsLeft != null ? Math.min(1, (secondsLeft * 1000) / retryMs) : 1;

  const askUnpair = () => {
    if (confirming) onUnpair();
    else setConfirmUntil(Date.now() + UNPAIR_CONFIRM_MS);
  };

  return (
    <KioskScreen>
      {/* Hero */}
      <div className="pt-6 pb-5 text-center animate-fade-in-up">
        <div className="relative mx-auto w-24 h-24 mb-5">
          <span
            aria-hidden
            className="absolute inset-0 rounded-full animate-ping opacity-40"
            style={{ backgroundColor: text.tint, animationDuration: "2.4s" }}
          />
          <div
            className="relative w-24 h-24 rounded-full grid place-items-center text-[44px] animate-pop"
            style={{ backgroundColor: text.tint }}
          >
            {text.icon}
          </div>
        </div>
        <h1 className="text-[26px] font-bold leading-tight">{text.title}</h1>
        <p className="mt-2 text-[15px] text-muted-dark max-w-[380px] mx-auto">{text.description}</p>
      </div>

      {config && <BusinessBlock logo={config.business.logo_url} name={config.business.name} />}

      {/* Live status */}
      <section
        aria-live="polite"
        className="rounded-[26px] border-[1.5px] border-border-soft p-4 flex items-center gap-4 animate-fade-in-up [animation-delay:80ms]"
      >
        <CountdownRing fraction={fraction} seconds={secondsLeft} busy={checking} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${online ? "bg-amber-400 animate-pulse" : "bg-red-500"}`}
            />
            <span className="font-bold text-[15px] truncate">{online ? text.status : "No internet connection"}</span>
          </div>
          {kioskName && <p className="text-[13px] text-placeholder truncate mt-0.5">📍 {kioskName}</p>}
          <p className="text-[13px] text-placeholder mt-0.5">
            {checking
              ? "Checking…"
              : !online
                ? "It checks again when the Wi-Fi is back."
                : secondsLeft != null
                  ? `Checks again automatically in ${secondsLeft} s`
                  : "Checking automatically"}
            {lastCheckedAt && !checking ? ` · last check ${ago(lastCheckedAt, now)}` : ""}
          </p>
        </div>
      </section>

      {stillBlocked && (
        <p role="status" className="mt-3 text-center text-[14px] font-semibold animate-pop">
          {reason === "not_published" ? "Not published yet. Still waiting…" : "Still closed. We'll keep checking."}
        </p>
      )}

      {/* Staff help */}
      <section className="mt-4 rounded-[26px] bg-surface-soft/60 animate-fade-in-up [animation-delay:160ms]">
        <button
          type="button"
          aria-expanded={staffOpen}
          onClick={() => setStaffOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-left font-bold text-[15px] cursor-pointer"
        >
          <span>{reason === "not_published" ? "How to publish this kiosk" : "For staff"}</span>
          <span aria-hidden className={`transition-transform duration-200 ${staffOpen ? "rotate-180" : ""}`}>
            ⌄
          </span>
        </button>
        {staffOpen && (
          <div className="px-4 pb-4 animate-fade-in">
            {reason === "not_published" ? (
              <ol className="space-y-3">
                {[
                  <>Open the vendor panel and go to <b>Kiosks</b>.</>,
                  <>Choose <b>{kioskName ?? "this kiosk"}</b> and add what to rate: items, schedule and screens.</>,
                  <>Tap <b>Publish</b>. This tablet picks it up on its next check, or tap <b>Check now</b>.</>,
                ].map((step, i) => (
                  <li key={i} className="flex gap-3 text-[14px]">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-black text-white grid place-items-center text-[12px] font-bold">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[14px]">{staffNote(code, kioskName)}</p>
            )}
            {code && <p className="mt-3 text-[12px] text-placeholder">Status code: {code}</p>}
          </div>
        )}
      </section>

      {/* Actions */}
      <div className="mt-auto pt-6 space-y-3">
        <KioskButton onClick={onCheckNow} disabled={checking || !online}>
          {checking ? "Checking…" : "Check now"}
        </KioskButton>
        <button
          type="button"
          onClick={askUnpair}
          className={`w-full py-2 text-[14px] font-semibold cursor-pointer transition-colors ${
            confirming ? "text-red-500" : "text-placeholder hover:text-black"
          }`}
        >
          {confirming ? "Tap again to unpair this tablet" : "Use a different pairing code"}
        </button>
      </div>
    </KioskScreen>
  );
};

export default UnavailableScreen;
