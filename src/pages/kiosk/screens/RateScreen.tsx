import ExperienceHeader from "../../../components/ExperienceHeader";
import ReactionPicker from "../../../components/ReactionPicker";
import SurveyReactionRow from "../../../components/SurveyReactionRow";
import ContactConsentField from "../../../components/ContactConsentField";
import type { KioskConfig, KioskItem } from "../../../api/kiosk";
import { ItemTile, KioskButton, KioskScreen } from "../KioskUi";
import { canSubmitRate, itemReactions } from "../kioskFlow";

export type RateValue = {
  reaction: string | null;
  intensity: number | null;
  consent: boolean;
};

type Props = {
  item: KioskItem;
  config: KioskConfig;
  value: RateValue;
  onChange: (next: RateValue) => void;
  onSubmit: () => void;
};

const RateScreen = ({ item, config, value, onChange, onSubmit }: Props) => {
  const reactions = itemReactions(config.reactions, item.reactions);
  const ready = canSubmitRate(item, config, value);

  return (
    <KioskScreen>
      <ExperienceHeader
        title={item.title}
        description={[item.subtitle, config.kiosk.name].filter(Boolean).join(" · ")}
      />

      <ItemTile item={item} className="w-full h-28 rounded-[30px] text-[52px] mb-5 animate-fade-in-up" />

      <div className="question-card mb-5 animate-fade-in-up [animation-delay:80ms]">
        <p className="font-bold text-[18px] mb-5 required">{item.question}</p>

        {item.intensity ? (
          <>
            <SurveyReactionRow
              value={{ reaction: value.reaction, rating: value.intensity }}
              onChange={(n) => onChange({ ...value, reaction: n.reaction, intensity: n.rating })}
              reactions={reactions}
              visibleCount={6}
              large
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
            large
          />
        )}
      </div>

      {config.consent.required && (
        <ContactConsentField
          id="kiosk-consent"
          checked={value.consent}
          onChange={(consent) => onChange({ ...value, consent })}
          className="mb-5 flex items-start gap-3 text-[13px] leading-snug text-muted-dark cursor-pointer"
          label={<span className="required">{config.consent.text}</span>}
        />
      )}

      <KioskButton className="mt-auto" disabled={!ready} onClick={onSubmit}>
        Submit feedback
      </KioskButton>
    </KioskScreen>
  );
};

export default RateScreen;
