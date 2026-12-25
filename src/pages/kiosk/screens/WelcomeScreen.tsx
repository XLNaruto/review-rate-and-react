import ExperienceHeader from "../../../components/ExperienceHeader";
import SmartImage from "../../../components/SmartImage";
import type { KioskConfig, KioskItem } from "../../../api/kiosk";
import { BusinessBlock, KioskButton, KioskScreen } from "../KioskUi";
import { resolveSrc } from "../kioskTheme";
import { liveReactions } from "../kioskFlow";

type Props = {
  config: KioskConfig;
  live: KioskItem[]; // items live right now, in slot order
  // Seconds left of the pause between visits (timers.lockout_seconds).
  lockSeconds: number;
  onStart: () => void;
  maxReactions?: number; // shown before "+N more"
};

// Resting screen between customers. Everything shown comes from the config:
// welcome text, business, location, and the reactions the live items use. The whole screen starts the flow ("Tap anywhere"); the
// buttons inside have no handler of their own, so a tap bubbles up once.
const WelcomeScreen = ({ config, live, lockSeconds, onStart, maxReactions = 5 }: Props) => {
  const reactions = liveReactions(config.reactions, live);
  const shown = reactions.slice(0, maxReactions);
  const moreReactions = reactions.length - shown.length;

  return (
    <KioskScreen onClick={lockSeconds > 0 ? undefined : onStart}>
      <ExperienceHeader title={config.welcome.headline} description={config.welcome.line} />
      <BusinessBlock logo={config.business.logo_url} name={config.business.name} />

      <div className="survey-card mb-5 animate-fade-in-up [animation-delay:160ms]">
        <h2 className="font-bold text-[18px]">📍 {config.kiosk.location || config.kiosk.name}</h2>

        {shown.length > 0 && (
          <div className="mt-5 flex gap-2 justify-around">
            {shown.map((r) => (
              <button
                type="button"
                key={r.reaction_id}
                aria-label={`${r.label}: start`}
                className="flex flex-col items-center gap-1.5 min-w-0 cursor-pointer group"
              >
                <span
                  className="w-14 h-14 rounded-full grid place-items-center transition-transform duration-200 group-active:scale-90 group-hover:scale-105"
                  style={{ backgroundColor: r.background_color }}
                >
                  <SmartImage className="w-8.5 h-8.5 object-contain" src={resolveSrc(r.media_url)} alt="" />
                </span>
                <span className="text-[12px] text-muted-dark truncate max-w-16">{r.label}</span>
              </button>
            ))}
            {moreReactions > 0 && (
              <span className="flex flex-col items-center gap-1.5" aria-label={`${moreReactions} more reactions`}>
                <span className="w-14 h-14 rounded-full grid place-items-center bg-white border border-border-soft text-[15px] font-bold">
                  +{moreReactions}
                </span>
                <span className="text-[12px] text-muted-dark">more</span>
              </span>
            )}
          </div>
        )}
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
