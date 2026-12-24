import ExperienceHeader from "../../../components/ExperienceHeader";
import SmartImage from "../../../components/SmartImage";
import type { KioskConfig } from "../../../api/kiosk";
import { BusinessBlock, KioskButton, KioskScreen } from "../KioskUi";
import { resolveSrc } from "../kioskTheme";

type Props = {
  config: KioskConfig;
  // Seconds left of the pause between visits (timers.lockout_seconds).
  lockSeconds: number;
  onStart: () => void;
};

// Resting screen between customers. The whole screen starts the flow, as the
// header promises ("Tap anywhere"). The buttons inside have no handler of their
// own: their tap bubbles up to the screen, so it fires once.
const WelcomeScreen = ({ config, lockSeconds, onStart }: Props) => {
  const preview = [...config.reactions]
    .sort((a, b) => a.display_order - b.display_order)
    .slice(0, 4);

  return (
    <KioskScreen onClick={lockSeconds > 0 ? undefined : onStart}>
      <ExperienceHeader title={config.welcome.headline} description={config.welcome.line} />
      <BusinessBlock logo={config.business.logo_url} name={config.business.name} />

      <div className="survey-card mb-5 animate-fade-in-up [animation-delay:160ms]">
        <h2 className="font-bold text-[18px] mb-5">📍 {config.kiosk.location || config.kiosk.name}</h2>
        <div className="flex gap-3 justify-around">
          {preview.map((r) => (
            <button
              type="button"
              key={r.reaction_id}
              aria-label={`${r.label}: start`}
              className="w-[56px] h-[56px] rounded-full grid place-items-center cursor-pointer transition-transform duration-200 active:scale-90"
              style={{ backgroundColor: r.background_color }}
            >
              <SmartImage className="w-[34px] h-[34px] object-contain" src={resolveSrc(r.media_url)} alt="" />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-auto">
        <p className="text-center font-bold text-[16px] mb-3">Your voice, in seconds</p>
        <KioskButton disabled={lockSeconds > 0}>
          {lockSeconds > 0 ? `Ready in ${lockSeconds}` : config.welcome.button_label || "Tap to begin"}
        </KioskButton>
      </div>
    </KioskScreen>
  );
};

export default WelcomeScreen;
