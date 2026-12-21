import ExperienceHeader from "../../../components/ExperienceHeader";
import ReactionPicker from "../../../components/ReactionPicker";
import type { ScanQrReaction } from "../../../api";
import type { KioskTriviaQuestion, KioskTriviaSettings } from "../../../api/kiosk";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  question: KioskTriviaQuestion;
  answer: number;
  settings: KioskTriviaSettings;
  funReactions: ScanQrReaction[];
  funReaction: string | null;
  onFunReaction: (type: string) => void;
  onSubmit: () => void;
};

// Every part is a vendor option: verdict + answer, fun fact, % right today,
// and "How fun was today's trivia?".
const TriviaResultScreen = ({
  question,
  answer,
  settings,
  funReactions,
  funReaction,
  onFunReaction,
  onSubmit,
}: Props) => {
  const correct = answer === question.correct_index;
  const title = settings.show_answer ? (correct ? "Correct!" : "Not quite.") : "Thanks for playing";
  const askFun = settings.ask_fun_rating && funReactions.length > 0;

  return (
    <KioskScreen>
      <ExperienceHeader
        variant={settings.show_answer && correct ? "thanks" : "intro"}
        title={title}
        description={settings.show_answer ? `The answer is ${question.options[question.correct_index]}.` : ""}
      />

      {(settings.show_fun_fact && question.fun_fact) ||
      (settings.show_percent && question.percent_correct != null) ? (
        <div className="survey-card mb-5 animate-fade-in-up [animation-delay:80ms]">
          {settings.show_fun_fact && question.fun_fact && (
            <p className="text-[16px]">
              <b>Fun fact: </b>
              {question.fun_fact}
            </p>
          )}
          {settings.show_percent && question.percent_correct != null && (
            <p className="text-[14px] text-placeholder mt-2">
              {Math.round(question.percent_correct)}% got it right today.
            </p>
          )}
        </div>
      ) : null}

      {askFun && (
        <div className="question-card mb-5 animate-fade-in-up [animation-delay:160ms]">
          <p className="font-bold text-[18px] mb-5 required">How fun was today's trivia?</p>
          <ReactionPicker
            reactions={funReactions}
            selectedType={funReaction}
            onSelect={onFunReaction}
            visibleCount={6}
            large
          />
        </div>
      )}

      <KioskButton className="mt-auto" disabled={askFun && !funReaction} onClick={onSubmit}>
        {askFun ? "Submit feedback" : "Done"}
      </KioskButton>
    </KioskScreen>
  );
};

export default TriviaResultScreen;
