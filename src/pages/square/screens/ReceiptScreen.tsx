import { useEffect, useState, type SyntheticEvent } from "react";
import { startVisit, verifyReceipt, type ReceiptClosedReason, type SquareSession } from "../../../api/square";
import { SquareButton, SquareScreen } from "../SquareUi";

const INPUT =
  "w-full h-[52px] rounded-2xl border bg-surface px-4 text-[17px] placeholder:text-placeholder outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50";

// "$1,021.89" → 102189; null when it isn't an amount.
const toCents = (text: string) => {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

const formatLeft = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

type Props = {
  business: string;
  locationCode: string;
  onVerified: (session: SquareSession) => void;
  onClosed: (reason: ReceiptClosedReason) => void;
};

const ReceiptScreen = ({ business, locationCode, onVerified, onClosed }: Props) => {
  const [number, setNumber] = useState("");
  const [total, setTotal] = useState("");
  const [askTotal, setAskTotal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [startingVisit, setStartingVisit] = useState(false);
  const [visitError, setVisitError] = useState<string | null>(null);
  const [pause, setPause] = useState<{ until: number; left: number } | null>(null);

  const until = pause?.until;
  useEffect(() => {
    if (until === undefined) return;
    const timer = window.setInterval(() => {
      const left = until - Date.now();
      setPause(left > 0 ? { until, left } : null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const receipt = number.trim();
    if (!receipt || busy || pause) return;
    const cents = askTotal ? toCents(total) : null;
    if (askTotal && cents === null) {
      setError("Enter the total as printed, for example 21.89.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await verifyReceipt(receipt, cents);
      switch (result.status) {
        case "ok":
          onVerified(result.session);
          break;
        case "need_total":
          setAskTotal(true);
          break;
        case "paused":
          setPause({ until: result.retry_at, left: result.retry_at - Date.now() });
          break;
        case "not_found":
          setError(
            `We couldn't find that ${askTotal ? "receipt and total" : "receipt number"}. Check it and try again. ${
              result.tries_left === 1 ? "1 try" : `${result.tries_left} tries`
            } left.`,
          );
          break;
        default:
          onClosed(result.status);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const skipReceipt = async () => {
    if (busy) return;
    setBusy(true);
    setStartingVisit(true);
    setVisitError(null);
    try {
      onVerified(await startVisit(locationCode));
    } catch {
      setVisitError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setStartingVisit(false);
    }
  };

  const invalid = !!error;
  const border = invalid ? "border-red-500" : "border-border-soft";

  return (
    <SquareScreen
      business={business}
      title="Confirm your purchase"
      description="Enter the receipt number printed on your receipt. This keeps answers tied to real purchases."
    >
      <form onSubmit={(e) => void submit(e)} noValidate className="mt-6 flex flex-col gap-4">
        <div>
          <label htmlFor="receipt-number" className="block mb-2 text-[15px] font-semibold">
            Receipt number
          </label>
          <input
            id="receipt-number"
            value={number}
            onChange={(e) => {
              setNumber(e.target.value.toUpperCase());
              setAskTotal(false);
              setTotal("");
              setError(null);
            }}
            placeholder="for example CGP7"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            disabled={!!pause}
            aria-invalid={invalid}
            aria-describedby="receipt-message"
            className={`${INPUT} ${border}`}
          />
        </div>

        {askTotal && (
          <div className="animate-fade-in-up">
            <label htmlFor="receipt-total" className="block mb-2 text-[15px] font-semibold">
              Receipt total
            </label>
            <input
              id="receipt-total"
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                setError(null);
              }}
              placeholder="for example 21.89"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              maxLength={12}
              disabled={!!pause}
              aria-invalid={invalid}
              aria-describedby="receipt-total-hint receipt-message"
              className={`${INPUT} ${border}`}
            />
            <p id="receipt-total-hint" className="mt-2 text-[14px] text-muted-dark">
              More than one receipt has this number. The total tells us which is yours.
            </p>
          </div>
        )}

        <div id="receipt-message" role="alert" className="empty:hidden text-[14px] text-red-600">
          {pause ? "Too many tries. You can try again when the timer ends." : error}
        </div>

        <SquareButton type="submit" disabled={!number.trim() || (askTotal && !total.trim()) || busy || !!pause}>
          {pause ? `Try again in ${formatLeft(pause.left)}` : busy && !startingVisit ? "Checking…" : "Continue"}
        </SquareButton>
      </form>

      <div className="mt-8 border-t border-border-soft pt-6">
        <h2 className="text-[17px] font-semibold">Didn't buy anything?</h2>
        <p className="mt-1 text-[15px] leading-[1.45] text-muted-dark">
          You can still review your visit or a product.
        </p>
        <SquareButton variant="outline" className="mt-4" disabled={busy} onClick={() => void skipReceipt()}>
          {startingVisit ? "Opening…" : "Review without a receipt"}
        </SquareButton>
        <div role="alert" className="empty:hidden mt-2 text-[14px] text-red-600">
          {visitError}
        </div>
      </div>
    </SquareScreen>
  );
};

export default ReceiptScreen;
