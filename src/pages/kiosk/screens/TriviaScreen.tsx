import ExperienceHeader from "../../../components/ExperienceHeader";
import type { KioskQuestion } from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

const LETTERS = "ABCDEF";

type Props = {
  question: KioskQuestion; // the day's trivia question, without the answer
  subtitle: string;
  answer: string | null; // the chosen option text
  onAnswer: (option: string) => void;
  onSubmit: () => void;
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

// The day's trivia question from the config (multiple choice, one choice).
// The right answer isn't on the tablet: it comes back with the submission.
const TriviaScreen = ({ question, subtitle, answer, onAnswer, onSubmit }: Props) => {
  const index = answer == null ? null : question.options.indexOf(answer);
  return (
    <KioskScreen>
      <ExperienceHeader title="Today's trivia" description={subtitle} />
      <div className="animate-fade-in-up">
        <p id="kiosk-trivia-q" className="font-bold text-[20px] mb-5 required">
          {question.text}
        </p>
        <TriviaAnswerPills
          options={question.options}
          answer={index}
          onAnswer={(i) => onAnswer(question.options[i])}
          labelledBy="kiosk-trivia-q"
        />
      </div>
      <KioskButton className="mt-auto" disabled={answer == null} onClick={onSubmit}>
        Submit answer
      </KioskButton>
    </KioskScreen>
  );
};

export default TriviaScreen;
