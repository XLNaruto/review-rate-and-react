import ExperienceHeader from "../../../components/ExperienceHeader";
import ProfilePromptField from "../../../components/ProfilePromptField";
import type { ProfilePrompt } from "../../../api";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  prompts: ProfilePrompt[];
  values: Record<string, string>;
  onChange: (fieldId: string, optionId: string) => void;
  onNext: () => void;
  onSkip: () => void;
};

// Optional "A little about you" — same pill pattern as the QR page's
// respondent-group questions. Every field is optional here.
const AboutScreen = ({ prompts, values, onChange, onNext, onSkip }: Props) => (
  <KioskScreen>
    <ExperienceHeader
      title="A little about you"
      description="Optional. Groups under 5 are never shown."
    />
    <div className="mt-1">
      {prompts.map((p) => (
        <ProfilePromptField
          key={p.field_id}
          prompt={{ ...p, mode: "optional" }}
          value={values[p.field_id] ?? ""}
          onChange={(v) => onChange(p.field_id, v)}
          idPrefix="kiosk"
          alwaysPills
        />
      ))}
    </div>
    <div className="mt-auto flex flex-col gap-3">
      <KioskButton onClick={onNext}>Next</KioskButton>
      <KioskButton variant="outline" onClick={onSkip}>
        Skip
      </KioskButton>
    </div>
  </KioskScreen>
);

export default AboutScreen;
