import ExperienceHeader from "../../../components/ExperienceHeader";
import type { ReactNode } from "react";
import type { KioskTriviaResult } from "../../../api/kiosk";
import type { TriviaStatus } from "../kioskFlow";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  status: TriviaStatus;
  result: KioskTriviaResult | null;
  onDone: () => void;
  children?: ReactNode; // between the result and the buttons
  actions?: ReactNode; // replaces the Done button
};

// The result comes from the submission reply's trivia[]. correct_option,
// fun_fact and pct_right are null when the vendor turned that setting off.
// Offline (or no reply in time) the answer stays queued and this shows a plain
// "Thanks!".
const TriviaResultScreen = ({ status, result, onDone, children, actions }: Props) => {
  if (status === "sending") {
    return (
      <KioskScreen>
        <div className="flex-1 grid place-items-center text-center">
          <div>
            <div className="mx-auto mb-5 w-10 h-10 rounded-full border-4 border-surface-soft border-t-black animate-spin" />
            <p className="font-bold text-[18px]">Checking your answer…</p>
          </div>
        </div>
      </KioskScreen>
    );
  }

  // Refused (the survey closed, say): a neutral thanks, without claiming it was saved.
  if (status === "offline" || !result) {
    return (
      <KioskScreen>
        <ExperienceHeader variant="thanks" title="Thanks!" description={status === "rejected" ? "" : "Your answer was saved."} />
        <KioskButton className="mt-auto" onClick={onDone}>
          Done
        </KioskButton>
      </KioskScreen>
    );
  }

  const title = result.correct == null ? "Thanks for playing" : result.correct ? "Correct!" : "Not quite.";
  return (
    <KioskScreen>
      <ExperienceHeader
        variant={result.correct ? "thanks" : "intro"}
        title={title}
        description={result.correct_option ? `The answer is ${result.correct_option}.` : ""}
      />
      {(result.fun_fact || result.pct_right != null || result.pct_right_today != null) && (
        <div className="survey-card mb-5 animate-fade-in-up [animation-delay:80ms]">
          {result.fun_fact && (
            <p className="text-[16px]">
              <b>Fun fact: </b>
              {result.fun_fact}
            </p>
          )}
          {result.pct_right != null && (
            <p className="text-[14px] text-placeholder mt-2">{Math.round(result.pct_right)}% got it right.</p>
          )}
          {result.pct_right_today != null && (
            <p className="text-[14px] text-placeholder mt-2">
              {Math.round(result.pct_right_today)}% got it right today.
            </p>
          )}
        </div>
      )}
      {children}
      {actions ?? (
        <KioskButton className="mt-auto" onClick={onDone}>
          Done
        </KioskButton>
      )}
    </KioskScreen>
  );
};

export default TriviaResultScreen;
