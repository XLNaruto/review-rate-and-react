import ExperienceHeader from "../../../components/ExperienceHeader";
import ProfilePromptField from "../../../components/ProfilePromptField";
import { PREFER_NOT_TO_SAY, type KioskConfig } from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  about: KioskConfig["about_you"];
  values: Record<string, string>; // profile field_id → option_id
  builtinValues: Record<string, string>; // built-in key → value
  onChange: (fieldId: string, optionId: string) => void;
  onBuiltin: (key: string, value: string) => void;
  onNext: () => void;
  onSkip: () => void;
};

export const AGE_MIN = 1; // same range as the QR survey form
export const AGE_MAX = 120;

// "A little about you" (config.about_you): the built-in questions named in
// `prompts`, then the vendor's own `profile` questions. Everything is optional
// except a profile question with mode "required"; then there is no Skip.
const AboutScreen = ({ about, values, builtinValues, onChange, onBuiltin, onNext, onSkip }: Props) => {
  const required = about.profile.filter((p) => p.mode === "required");
  const age = builtinValues.age && builtinValues.age !== PREFER_NOT_TO_SAY ? Number(builtinValues.age) : null;
  const ageInvalid = age != null && (!Number.isInteger(age) || age < AGE_MIN || age > AGE_MAX);
  const ready = !ageInvalid && required.every((p) => values[p.field_id]);

  return (
    <KioskScreen>
      <ExperienceHeader
        title="A little about you"
        description={required.length ? "Groups under 5 are never shown." : "Optional. Groups under 5 are never shown."}
      />
      {about.notice && <p className="mb-4 text-[14px] text-muted-dark">{about.notice}</p>}

      <div className="mt-1">
        {about.builtins.map((b) =>
          b.kind === "number" ? (
            <div key={b.key} className="mb-5">
              <label htmlFor={`kiosk-about-${b.key}`} className="field-label block mb-2">
                {b.label}
              </label>
              <input
                id={`kiosk-about-${b.key}`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                value={builtinValues[b.key] === PREFER_NOT_TO_SAY ? "" : (builtinValues[b.key] ?? "")}
                onChange={(e) => onBuiltin(b.key, e.target.value.replace(/\D/g, ""))}
                aria-invalid={ageInvalid || undefined}
                className="w-full rounded-2xl border-[1.5px] border-border-soft px-4 py-3 text-[17px] focus:border-black outline-none"
              />
              {b.prefer_not_to_say && (
                <button
                  type="button"
                  aria-pressed={builtinValues[b.key] === PREFER_NOT_TO_SAY}
                  onClick={() =>
                    onBuiltin(b.key, builtinValues[b.key] === PREFER_NOT_TO_SAY ? "" : PREFER_NOT_TO_SAY)
                  }
                  className={`mt-3 rounded-full border-[1.5px] px-4 py-2.5 text-[15px] font-semibold cursor-pointer transition-colors ${
                    builtinValues[b.key] === PREFER_NOT_TO_SAY
                      ? "bg-black border-black text-white"
                      : "bg-white border-border-soft hover:border-black"
                  }`}
                >
                  Prefer not to say
                </button>
              )}
              {ageInvalid && (
                <p role="alert" className="mt-2 text-[13px] text-red-500">
                  Enter an age from {AGE_MIN} to {AGE_MAX}.
                </p>
              )}
            </div>
          ) : (
            <ProfilePromptField
              key={b.key}
              prompt={{
                field_id: b.key,
                label: b.label,
                mode: "optional",
                options: b.options.map((o) => ({ id: o.value, label: o.label })),
              }}
              value={builtinValues[b.key] ?? ""}
              onChange={(v) => onBuiltin(b.key, v)}
              idPrefix="kiosk-builtin"
              alwaysPills
            />
          ),
        )}
        {about.profile.map((p) => (
          <ProfilePromptField
            key={p.field_id}
            prompt={p}
            value={values[p.field_id] ?? ""}
            onChange={(v) => onChange(p.field_id, v)}
            idPrefix="kiosk"
            alwaysPills
          />
        ))}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <KioskButton disabled={!ready} onClick={onNext}>
          Next
        </KioskButton>
        {!required.length && (
          <KioskButton variant="outline" onClick={onSkip}>
            Skip
          </KioskButton>
        )}
      </div>
    </KioskScreen>
  );
};

export default AboutScreen;
