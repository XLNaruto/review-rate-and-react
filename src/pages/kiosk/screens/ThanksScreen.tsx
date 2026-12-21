import ExperienceHeader from "../../../components/ExperienceHeader";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  businessName: string;
  secondsLeft: number;
  canRateAnother: boolean;
  onRateAnother: () => void;
  onDone: () => void;
};

const ThanksScreen = ({ businessName, secondsLeft, canRateAnother, onRateAnother, onDone }: Props) => (
  <KioskScreen>
    <ExperienceHeader
      variant="thanks"
      title="Thank you!"
      description={`Your feedback was sent to ${businessName}. It's anonymous.`}
    />
    <div className="flex flex-col items-center">
      <div
        aria-hidden
        className="w-[128px] h-[128px] rounded-full grid place-items-center bg-[#dff3e6] text-[#2f9e55] my-6 animate-pop"
      >
        <svg viewBox="0 0 24 24" fill="none" className="w-16 h-16">
          <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="text-[15px] text-muted-dark" aria-live="polite">
        Ready for the next person in <b className="text-black">{secondsLeft}</b>
      </p>
    </div>

    <div className="mt-auto flex flex-col gap-3">
      {canRateAnother && (
        <KioskButton variant="outline" onClick={onRateAnother}>
          Rate something else
        </KioskButton>
      )}
      <KioskButton onClick={onDone}>Done</KioskButton>
    </div>
  </KioskScreen>
);

export default ThanksScreen;
