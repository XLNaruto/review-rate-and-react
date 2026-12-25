import ExperienceHeader from "../../../components/ExperienceHeader";
import type { KioskItem } from "../../../api/kiosk";
import { ItemTile, KioskScreen } from "../KioskUi";

type Props = {
  items: KioskItem[]; // live items, vendor slot order
  answered: string[]; // items already answered in this visit
  onPick: (item: KioskItem) => void;
};

const ChooseScreen = ({ items, answered, onPick }: Props) => (
  <KioskScreen>
    <ExperienceHeader
      title="Choose what to Rate + React"
      description="Pick one. It takes about 15 seconds."
    />
    <div className="flex flex-col gap-3">
      {items.slice(0, 5).map((item, i) => {
        const done = answered.includes(item.item_id);
        return (
          <button
            key={item.item_id}
            type="button"
            disabled={done}
            onClick={() => onPick(item)}
            style={{ animationDelay: `${60 + i * 50}ms` }}
            className="flex items-center gap-4 w-full rounded-[24px] border border-border-mute bg-white p-3 pr-4 text-left cursor-pointer transition-all active:scale-[0.98] hover:border-black disabled:opacity-45 disabled:cursor-not-allowed animate-fade-in-up"
          >
            <ItemTile item={item} preferIcon />
            <span className="flex-1 min-w-0">
              <b className="block text-[17px] leading-tight truncate">{item.title}</b>
              {item.subtitle && (
                <span className="block text-[14px] text-placeholder truncate">{item.subtitle}</span>
              )}
            </span>
            <span className="shrink-0 rounded-full bg-chip px-2.5 py-1 text-[11px] font-bold tracking-wide">
              {done ? "DONE" : item.type.toUpperCase()}
            </span>
          </button>
        );
      })}
    </div>
  </KioskScreen>
);

export default ChooseScreen;
