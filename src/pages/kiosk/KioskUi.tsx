import type { ButtonHTMLAttributes, ReactNode } from "react";
import SmartImage from "../../components/SmartImage";
import type { KioskItem } from "../../api/kiosk";
import { TYPE_COLORS, resolveSrc } from "./kioskTheme";

// One kiosk screen: fills the space above the footer so actions can sit at the
// bottom with `mt-auto`.
// `onClick` makes the whole screen a tap target (Welcome: "Tap anywhere").
export const KioskScreen = ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
  <div
    className={`flex-1 flex flex-col pb-4 animate-fade-in ${onClick ? "cursor-pointer" : ""}`}
    onClick={onClick}
  >
    {children}
  </div>
);

type KioskButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline";
};

export const KioskButton = ({
  variant = "primary",
  className = "",
  type = "button",
  ...rest
}: KioskButtonProps) => (
  <button
    type={type}
    {...rest}
    className={`w-full rounded-full py-5 text-[17px] font-semibold transition-all duration-200 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer ${
      variant === "primary"
        ? "bg-black text-white"
        : "bg-white text-black border-[1.5px] border-black"
    } ${className}`}
  />
);

// Logo + business name, as on the QR review page.
export const BusinessBlock = ({ logo, name }: { logo: string | null; name: string }) => (
  <div className="mb-5 animate-fade-in-up [animation-delay:80ms]">
    <h5 className="text-center text-muted-dark text-[14px] mb-2">Business</h5>
    {logo ? (
      <SmartImage
        wrapperClassName="block mx-auto w-[90px] h-[90px] rounded-full"
        className="w-full h-full object-cover rounded-full"
        src={resolveSrc(logo)}
        alt={name}
      />
    ) : (
      <div className="mx-auto w-[90px] h-[90px] rounded-full bg-brand" />
    )}
    <h2 className="text-[20px] font-bold text-center mt-2">{name}</h2>
  </div>
);

// Emoji or image tile for an item, coloured by type.
export const ItemTile = ({
  item,
  className = "w-14 h-14 rounded-2xl text-[28px]",
  preferIcon = false,
}: {
  item: KioskItem;
  className?: string;
  /** Show the vendor's own emoji instead of the image, when there is one. */
  preferIcon?: boolean;
}) => (
  <div
    aria-hidden
    className={`shrink-0 grid place-items-center overflow-hidden ${className}`}
    style={{ backgroundColor: TYPE_COLORS[item.type] }}
  >
    {item.image_url && !(preferIcon && item.has_own_icon) ? (
      <SmartImage
        wrapperClassName="block w-full h-full"
        className="w-full h-full object-cover"
        src={resolveSrc(item.image_url)}
        alt=""
      />
    ) : (
      item.icon
    )}
  </div>
);

// 1–5 points as large buttons (survey rating_1_5, trivia "how fun").
export const PointsRow = ({
  value,
  onChange,
  labelledBy,
}: {
  value: number | null;
  onChange: (v: number) => void;
  labelledBy: string;
}) => (
  <div role="radiogroup" aria-labelledby={labelledBy} className="flex gap-2 justify-between">
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        role="radio"
        aria-checked={value === n}
        onClick={() => onChange(n)}
        className={`flex-1 h-14 rounded-2xl border-[1.5px] text-[18px] font-bold cursor-pointer transition-colors active:scale-95 ${
          value === n ? "bg-black border-black text-white" : "bg-white border-border-soft hover:border-black"
        }`}
      >
        {n}
      </button>
    ))}
  </div>
);
