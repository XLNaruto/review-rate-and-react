import ExperienceHeader from "../../../components/ExperienceHeader";
import ReactionPicker from "../../../components/ReactionPicker";
import SurveyReactionRow from "../../../components/SurveyReactionRow";
import type { KioskConfig, KioskItem } from "../../../api/kiosk";
import { ItemTile, KioskButton, KioskScreen } from "../KioskUi";
import { canSubmitRate, itemReactions } from "../kioskFlow";

export type RateValue = {
  reaction: string | null;
  intensity: number | null;
};

type Props = {
  item: KioskItem;
  config: KioskConfig;
  value: RateValue;
  onChange: (next: RateValue) => void;
  onSubmit: () => void;
  large?: boolean; // tablet-size tap targets
  busy?: boolean; // the answer is being sent
};

const RateScreen = ({ item, config, value, onChange, onSubmit, large = true, busy = false }: Props) => {
  const reactions = itemReactions(config.reactions, item.reaction_ids);
  const ready = canSubmitRate(item, value);

  return (
    <KioskScreen>
      <ExperienceHeader
        title={item.title}
        description={[item.subtitle, config.kiosk.name].filter(Boolean).join(" · ")}
      />

      <ItemTile item={item} className="w-full h-28 rounded-[30px] text-[52px] mb-5 animate-fade-in-up" />

      <div className="question-card mb-5 animate-fade-in-up [animation-delay:80ms]">
        <p className="font-bold text-[18px] mb-5 required">{item.question || `How was ${item.title}?`}</p>

        {item.intensity ? (
          <>
            <SurveyReactionRow
              value={{ reaction: value.reaction, rating: value.intensity }}
              onChange={(n) => onChange({ ...value, reaction: n.reaction, intensity: n.rating })}
              reactions={reactions}
              visibleCount={6}
              large={large}
            />
            {value.reaction && (
              <p className="mt-4 text-[14px] text-placeholder">
                How strong is that feeling? Tap +1 to +5, or tap the reaction to change it.
              </p>
            )}
          </>
        ) : (
          <ReactionPicker
            reactions={reactions}
            selectedType={value.reaction}
            onSelect={(type) => onChange({ ...value, reaction: type })}
            visibleCount={6}
            large={large}
          />
        )}
      </div>

      <KioskButton className="mt-auto" disabled={!ready || busy} onClick={onSubmit}>
        {busy ? "Sending…" : "Submit feedback"}
      </KioskButton>
    </KioskScreen>
  );
};

export default RateScreen;
