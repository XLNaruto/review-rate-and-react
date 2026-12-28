import { ReviewTarget, SquareButton, SquareScreen } from "../SquareUi";

const MAX_LENGTH = 500;

type Props = {
  business: string;
  target: string;
  value: string;
  busy: boolean;
  error: string | null;
  onChange: (text: string) => void;
  onSend: (comment: string | null) => void;
  onBack: () => void;
};

const CommentScreen = ({ business, target, value, busy, error, onChange, onSend, onBack }: Props) => (
  <SquareScreen
    business={business}
    eyebrow={<ReviewTarget name={target} />}
    title="What could have made it better?"
    description="Optional"
    onBack={busy ? undefined : onBack}
  >
    <textarea
      aria-label="What could have made it better? Optional"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      maxLength={MAX_LENGTH}
      disabled={busy}
      placeholder="Write a short note"
      className="mt-4 w-full h-36 resize-none rounded-2xl border border-border-soft bg-surface px-4 py-3 text-[16px] placeholder:text-placeholder outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
    />
    <p className="mt-1 text-right text-[13px] text-muted-dark">
      {value.length}/{MAX_LENGTH}
    </p>
    <div role="alert" className="empty:hidden mt-2 text-[14px] text-red-600">
      {error}
    </div>
    <div className="mt-4 flex flex-col gap-3">
      <SquareButton disabled={busy || !value.trim()} onClick={() => onSend(value.trim())}>
        {busy ? "Sending…" : "Send"}
      </SquareButton>
      <SquareButton variant="outline" disabled={busy} onClick={() => onSend(null)}>
        Skip and send
      </SquareButton>
    </div>
  </SquareScreen>
);

export default CommentScreen;
