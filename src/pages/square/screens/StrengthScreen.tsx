import type { SquareReaction } from "../../../api/square";
import { ReviewTarget, SquareScreen } from "../SquareUi";

const STRENGTHS = ["Slight", "Mild", "Moderate", "Strong", "Very strong"];

type Props = {
  business: string;
  target: string;
  reaction: SquareReaction;
  value: number | null;
  onSelect: (strength: number) => void;
  onBack: () => void;
};

const StrengthScreen = ({ business, target, reaction, value, onSelect, onBack }: Props) => (
  <SquareScreen business={business} eyebrow={<ReviewTarget name={target} />} title={`How strongly did you feel ${reaction.feeling}?`} onBack={onBack}>
    <div className="mt-6 grid grid-cols-5 gap-2">
      {STRENGTHS.map((label, i) => (
        <button
          key={label}
          type="button"
          aria-label={`${i + 1}, ${label}`}
          aria-pressed={value === i + 1}
          onClick={() => onSelect(i + 1)}
          className={`h-14 rounded-2xl border text-[18px] font-bold cursor-pointer transition active:scale-95 ${
            value === i + 1
              ? "bg-brand border-brand text-white"
              : "bg-surface border-border-soft hover:border-brand"
          }`}
        >
          {i + 1}
        </button>
      ))}
    </div>
    <div aria-hidden className="mt-3 flex justify-between text-[14px] text-muted-dark">
      <span>{STRENGTHS[0]}</span>
      <span>{STRENGTHS[4]}</span>
    </div>
  </SquareScreen>
);

export default StrengthScreen;
