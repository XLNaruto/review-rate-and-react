import { ReviewTarget, SquareScreen } from "../SquareUi";

type Props = {
  business: string;
  target: string;
  drivers: string[];
  value: string | null;
  onSelect: (driver: string) => void;
  onBack: () => void;
};

const DriverScreen = ({ business, target, drivers, value, onSelect, onBack }: Props) => (
  <SquareScreen business={business} eyebrow={<ReviewTarget name={target} />} title="What influenced it most?" onBack={onBack}>
    <div className="mt-5 flex flex-col gap-2">
      {drivers.map((driver) => (
        <button
          key={driver}
          type="button"
          aria-pressed={value === driver}
          onClick={() => onSelect(driver)}
          className={`min-h-12 rounded-2xl border px-4 py-2 text-left text-[16px] cursor-pointer transition hover:border-brand active:scale-[0.99] ${
            value === driver ? "border-brand bg-brand/5 font-semibold" : "border-border-soft bg-white"
          }`}
        >
          {driver}
        </button>
      ))}
    </div>
  </SquareScreen>
);

export default DriverScreen;
