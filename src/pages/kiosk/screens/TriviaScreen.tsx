import ExperienceHeader from "../../../components/ExperienceHeader";
import type { KioskTriviaQuestion } from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

const LETTERS = "ABCDEF";

type Props = {
  question: KioskTriviaQuestion | null;
  failed: boolean; // no question online or in the offline pool
  subtitle: string;
  answer: number | null;
  onAnswer: (index: number) => void;
  onSubmit: () => void;
  onBack: () => void;
};

// Full-width A–D answer pills.
export const TriviaAnswerPills = ({
  options,
  answer,
  onAnswer,
  labelledBy,
}: {
  options: string[];
  answer: number | null;
  onAnswer: (index: number) => void;
  labelledBy: string;
}) => (
  <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-col gap-3">
    {options.map((opt, i) => {
      const selected = answer === i;
      return (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => onAnswer(i)}
          className={`w-full flex items-center gap-4 rounded-full border-[1.5px] px-5 py-4 text-left text-[17px] font-semibold cursor-pointer transition-colors active:scale-[0.99] ${
            selected ? "bg-black border-black text-white" : "bg-white border-border-soft hover:border-black"
          }`}
        >
          <span className={`w-8 shrink-0 ${selected ? "text-white/70" : "text-placeholder"}`}>
            {LETTERS[i]}
          </span>
          {opt}
        </button>
      );
    })}
  </div>
);

const TriviaScreen = ({ question, failed, subtitle, answer, onAnswer, onSubmit, onBack }: Props) => (
  <KioskScreen>
    <ExperienceHeader title="Today's trivia" description={subtitle} />

    {question ? (
      <div className="animate-fade-in-up">
        <div className="flex items-center justify-between gap-2 mb-2">
          {question.category && (
            <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[12px] font-semibold">
              {question.category}
            </span>
          )}
        </div>
        <p id="kiosk-trivia-q" className="font-bold text-[20px] mb-5 required">
          {question.question}
        </p>
        <TriviaAnswerPills
          options={question.options}
          answer={answer}
          onAnswer={onAnswer}
          labelledBy="kiosk-trivia-q"
        />
      </div>
    ) : failed ? (
      <div className="survey-card text-center">
        <p className="font-bold text-[18px] mb-1">Trivia isn't available right now</p>
        <p className="text-[14px] text-placeholder">Please try again in a moment.</p>
      </div>
    ) : (
      <div aria-busy className="flex flex-col gap-3">
        <div className="h-7 w-3/4 rounded-full bg-surface-soft animate-pulse mb-2" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[60px] rounded-full bg-surface-soft animate-pulse" />
        ))}
      </div>
    )}

    {failed ? (
      <KioskButton className="mt-auto" onClick={onBack}>
        Back
      </KioskButton>
    ) : (
      <KioskButton className="mt-auto" disabled={!question || answer == null} onClick={onSubmit}>
        Submit answer
      </KioskButton>
    )}
  </KioskScreen>
);

export default TriviaScreen;
