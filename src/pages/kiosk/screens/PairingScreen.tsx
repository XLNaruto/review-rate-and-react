import { useRef, useState } from "react";
import ExperienceHeader from "../../../components/ExperienceHeader";
import { pairKiosk, type KioskDevice } from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

const LENGTH = 6;

const ERRORS = {
  invalid_code: "That code didn't work. Check the code in the vendor panel and try again.",
  expired_code: "That code has expired. Codes last 15 minutes. Create a new one in the vendor panel.",
  rate_limited: "Too many tries. Wait a minute, then try again.",
  error: "Can't reach Rate + React. Check the Wi-Fi and try again.",
} as const;

type Props = {
  onPaired: (device: KioskDevice) => void;
  mock: boolean;
};

// First launch: enter the 6-digit code shown in the vendor panel. One real
// input sits over the six boxes, so typing, backspace and paste just work.
const PairingScreen = ({ onPaired, mock }: Props) => {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (code.length !== LENGTH || busy) return;
    setBusy(true);
    setError(null);
    const res = await pairKiosk(code);
    setBusy(false);
    if (res.status === "ok") {
      onPaired(res.data);
      return;
    }
    setError(ERRORS[res.status]);
    setCode("");
    inputRef.current?.focus();
  };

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
        <div
          className="relative mx-auto flex gap-2 sm:gap-3"
          onClick={() => inputRef.current?.focus()}
        >
          {Array.from({ length: LENGTH }, (_, i) => {
            const active = i === Math.min(code.length, LENGTH - 1);
            return (
              <div
                key={i}
                aria-hidden
                className={`w-12 h-16 sm:w-14 sm:h-[72px] rounded-2xl border-2 grid place-items-center text-[28px] font-bold transition-colors ${
                  error
                    ? "border-red-400"
                    : active && !busy
                      ? "border-black"
                      : "border-border-soft"
                }`}
              >
                {code[i] ?? ""}
              </div>
            );
          })}
          <input
            ref={inputRef}
            id="kiosk-pair-code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={LENGTH}
            value={code}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "kiosk-pair-error" : undefined}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, LENGTH));
              setError(null);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-text"
          />
        </div>

        {error && (
          <p id="kiosk-pair-error" role="alert" className="mt-4 text-center text-[14px] text-red-500">
            {error}
          </p>
        )}
        {mock && (
          <p className="mt-4 text-center text-[13px] text-placeholder">
            Demo mode: <b>123456</b> pairs, <b>000000</b> shows an expired code.
          </p>
        )}

        <KioskButton type="submit" className="mt-auto" disabled={code.length !== LENGTH || busy}>
          {busy ? "Pairing…" : "Pair kiosk"}
        </KioskButton>
      </form>
    </KioskScreen>
  );
};

export default PairingScreen;
