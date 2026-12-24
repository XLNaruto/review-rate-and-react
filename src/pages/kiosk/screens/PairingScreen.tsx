import { useEffect, useRef, useState } from "react";
import ExperienceHeader from "../../../components/ExperienceHeader";
import {
  PAIR_CODE_LENGTH as LENGTH,
  isValidPairCode,
  pairKiosk,
  type KioskDevice,
} from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

// Messages per kios/KIOSK_TABLET_API.md, API 1.
const MESSAGES = {
  incomplete: `Enter the ${LENGTH}-digit code.`,
  too_long: `A pairing code has exactly ${LENGTH} digits. Check the code and enter it again.`,
  invalid_format: `Enter the ${LENGTH}-digit code.`,
  // The API answers the same for a wrong, expired or already-used code.
  invalid_code: "That code is wrong or has expired. Check the code in the vendor panel, or create a new one.",
  offline: "Can't reach Rate + React. Check the Wi-Fi and try again.",
  error: "Something went wrong on our side. Try again in a moment.",
} as const;

type Props = {
  onPaired: (device: KioskDevice) => void;
};

// First launch: enter the 6-digit code from the vendor panel. One real input
// sits over the six boxes, so typing, backspace and paste just work. Spaces
// and dashes in a pasted code ("482 916", "482-916") are ignored; anything
// that isn't exactly 6 digits is rejected here, before it costs one of the
// 10 tries the API allows per 15 minutes.
const PairingScreen = ({ onPaired }: Props) => {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Epoch ms until which the API is refusing tries (429).
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const lockSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = lockSeconds > 0;

  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= lockedUntil) {
        setLockedUntil(0);
        setError(null);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    }, 1_000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const onInput = (raw: string) => {
    const digits = raw.replace(/[\s-]/g, "");
    if (/\D/.test(digits)) return; // letters etc.: ignore the keystroke
    if (digits.length > LENGTH) {
      setError(MESSAGES.too_long);
      return; // keep what was there rather than silently cut a pasted code
    }
    setCode(digits);
    setError(null);
  };

  const submit = async () => {
    if (busy || locked) return;
    if (!isValidPairCode(code)) {
      setError(MESSAGES.incomplete);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const res = await pairKiosk(code);
    setBusy(false);
    if (res.status === "ok") {
      onPaired(res.data);
      return;
    }
    if (res.status === "rate_limited") {
      const t = Date.now();
      setNow(t);
      setLockedUntil(t + res.retryAfterSeconds * 1000);
      setError(null);
      setCode("");
      return;
    }
    setError(MESSAGES[res.status]);
    // A wrong code is cleared for a fresh try; after a network or server
    // error the code may be right, so keep it for "Try again".
    if (res.status === "invalid_code" || res.status === "invalid_format") setCode("");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const lockText = `Too many tries. Wait ${
    lockSeconds >= 60 ? `${Math.ceil(lockSeconds / 60)} min` : `${lockSeconds} s`
  }, then try again.`;
  const message = locked ? lockText : error;
  const disabled = busy || locked;

  return (
    <KioskScreen>
      <ExperienceHeader
        title="Set up this kiosk"
        description="Enter the 6-digit pairing code from the vendor panel (Kiosks › Pair device)."
      />

      <form
        className="flex-1 flex flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="kiosk-pair-code" className="field-label block text-center mt-4 mb-3">
          Pairing code
        </label>
        <div className="relative mx-auto flex gap-2 sm:gap-3" onClick={() => inputRef.current?.focus()}>
          {Array.from({ length: LENGTH }, (_, i) => {
            const active = i === Math.min(code.length, LENGTH - 1);
            return (
              <div
                key={i}
                aria-hidden
                className={`w-12 h-16 sm:w-14 sm:h-[72px] rounded-2xl border-2 grid place-items-center text-[28px] font-bold transition-colors ${
                  message ? "border-red-400" : active && !disabled ? "border-black" : "border-border-soft"
                } ${disabled ? "opacity-60" : ""}`}
              >
                {code[i] ?? ""}
              </div>
            );
          })}
          {/* No maxLength: the browser would silently cut a pasted 7+ digit
              code to 6. onInput rejects it with a message instead. */}
          <input
            ref={inputRef}
            id="kiosk-pair-code"
            autoFocus
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            value={code}
            disabled={disabled}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? "kiosk-pair-error" : undefined}
            onChange={(e) => onInput(e.target.value)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-text"
          />
        </div>

        {message && (
          <p id="kiosk-pair-error" role="alert" className="mt-4 text-center text-[14px] text-red-500">
            {message}
          </p>
        )}

        <KioskButton type="submit" className="mt-auto" disabled={code.length !== LENGTH || disabled}>
          {busy ? "Pairing…" : locked ? `Try again in ${lockSeconds} s` : "Pair kiosk"}
        </KioskButton>
      </form>
    </KioskScreen>
  );
};

export default PairingScreen;
