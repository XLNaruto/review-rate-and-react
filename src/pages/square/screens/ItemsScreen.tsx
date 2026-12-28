import type { SquareItem } from "../../../api/square";
import { formatCents } from "../formatCents";
import { SquareButton, SquareScreen } from "../SquareUi";

const Row = ({
  title,
  detail,
  price,
  done,
  highlight = false,
  onClick,
}: {
  title: string;
  detail: string | null;
  price: string | null;
  done: boolean;
  highlight?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    disabled={done}
    onClick={onClick}
    className={`w-full min-h-[68px] flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition enabled:cursor-pointer enabled:hover:border-brand enabled:active:scale-[0.99] ${
      done ? "border-border-soft bg-surface" : highlight ? "border-brand bg-brand/5" : "border-border-soft bg-white"
    }`}
  >
    <span className="flex-1 min-w-0">
      <span className="block text-[16px] font-semibold wrap-break-word">{title}</span>
      {detail && <span className="block mt-0.5 text-[14px] text-muted-dark wrap-break-word">{detail}</span>}
    </span>
    {done ? (
      <span className="shrink-0 rounded-full bg-success-soft px-3 py-1 text-[13px] font-semibold text-success">
        Reviewed
      </span>
    ) : (
      <>
        {price && <span className="shrink-0 text-[15px] text-muted-dark">{price}</span>}
        <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-4 h-4 shrink-0 text-muted-dark">
          <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </>
    )}
  </button>
);

type Props = {
  business: string;
  /** null for a visit without a receipt. */
  totalCents: number | null;
  items: SquareItem[];
  /** Item ids already reviewed; null stands for the whole purchase or visit. */
  reviewed: (string | null)[];
  onSelect: (itemId: string | null) => void;
  /** Set once something has been reviewed. */
  onFinish?: () => void;
  onBack?: () => void;
};

const ItemsScreen = ({ business, totalCents, items, reviewed, onSelect, onFinish, onBack }: Props) => (
  <SquareScreen
    business={business}
    eyebrow={
      <p className="mb-1 text-[15px] text-muted-dark">
        {totalCents === null ? "No receipt" : `Payment complete · ${formatCents(totalCents)}`}
      </p>
    }
    title="What would you like to review?"
    description={
      totalCents !== null
        ? "Review the whole purchase, or pick a product."
        : items.length > 0
          ? "Review your visit, or pick a product."
          : "Tell us about your visit."
    }
    onBack={onBack}
  >
    <div className="mt-5">
      <Row
        title={totalCents === null ? "Your visit" : "Whole purchase"}
        detail={
          totalCents === null
            ? "Staff, prices, atmosphere and more"
            : items.length === 1
              ? "1 product"
              : `${items.length} products`
        }
        price={totalCents === null ? null : formatCents(totalCents)}
        done={reviewed.includes(null)}
        highlight
        onClick={() => onSelect(null)}
      />
    </div>
    {items.length > 0 && (
      <h2 className="mt-6 mb-2 text-[15px] font-semibold">
        {totalCents === null ? "Products in this store" : "Products you bought"}
      </h2>
    )}
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <Row
          key={item.id}
          title={item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name}
          detail={item.note}
          price={item.total_cents === null ? null : formatCents(item.total_cents)}
          done={reviewed.includes(item.id)}
          onClick={() => onSelect(item.id)}
        />
      ))}
    </div>
    {onFinish && (
      <SquareButton className="mt-6" onClick={onFinish}>
        Finish
      </SquareButton>
    )}
  </SquareScreen>
);

export default ItemsScreen;
