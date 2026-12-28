import type { SquareReaction } from "../../../api/square";
import SmartImage from "../../../components/SmartImage";
import { resolveSrc } from "../../kiosk/kioskTheme";
import { ReviewTarget, SquareScreen } from "../SquareUi";

type Props = {
  business: string;
  target: string;
  title: string;
  reactions: SquareReaction[];
  selectedId: string | null;
  onBack: () => void;
  onSelect: (id: string) => void;
};

const ReactionScreen = ({ business, target, title, reactions, selectedId, onSelect, onBack }: Props) => (
  <SquareScreen
    business={business}
    title={title}
    eyebrow={<ReviewTarget name={target} />}
    onBack={onBack}
  >
    <div className="mt-5 grid grid-cols-2 gap-3">
      {reactions.map((r) => (
        <button
          key={r.id}
          type="button"
          aria-pressed={selectedId === r.id}
          onClick={() => onSelect(r.id)}
          className={`flex flex-col items-center gap-2 rounded-3xl border-2 bg-surface px-2 py-4 cursor-pointer transition hover:border-brand active:scale-[0.97] ${
            selectedId === r.id ? "border-brand" : "border-transparent"
          }`}
        >
          <span className="w-14 h-14 rounded-full grid place-items-center" style={{ backgroundColor: r.color }}>
            <SmartImage
              wrapperClassName="block w-9 h-9 rounded-full"
              className="w-full h-full object-contain"
              src={resolveSrc(r.icon)}
              alt=""
            />
          </span>
          <span className="text-[16px] font-semibold">{r.label}</span>
        </button>
      ))}
    </div>
    <p className="mt-5 text-[14px] text-muted-dark">Takes about 10 seconds.</p>
  </SquareScreen>
);

export default ReactionScreen;
