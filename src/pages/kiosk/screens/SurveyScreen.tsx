import ExperienceHeader from "../../../components/ExperienceHeader";
import ReactionPicker from "../../../components/ReactionPicker";
import SurveyReactionRow from "../../../components/SurveyReactionRow";
import type { ScanQrReaction } from "../../../api";
import type { KioskAnswerValue, KioskItem, KioskQuestion } from "../../../api/kiosk";
import { ItemTile, KioskButton, KioskScreen, PointsRow } from "../KioskUi";
import { TriviaAnswerPills } from "./TriviaScreen";
import { isSurveyAnswered } from "../kioskFlow";

type Props = {
  item: KioskItem;
  questions: KioskQuestion[]; // the day's questions, in order
  step: number;
  answers: Record<string, KioskAnswerValue>;
  ratings: Record<string, number>; // 1–5 per reaction question (item.intensity)
  reactions: ScanQrReaction[];
  subtitle: string;
  onAnswer: (questionId: string, value: KioskAnswerValue | null, rating?: number | null) => void;
  onStep: (step: number) => void;
  onSubmit: () => void;
  large?: boolean; // tablet-size tap targets
  busy?: boolean; // the answers are being sent
};

// A survey item: each of the day's questions in turn, one per page. The
// answers go in one submission at the end.
const SurveyScreen = ({
  item,
  questions,
  step,
  answers,
  ratings,
  reactions,
  subtitle,
  onAnswer,
  onStep,
  onSubmit,
  large = true,
  busy = false,
}: Props) => {
  const q = questions[Math.min(step, questions.length - 1)];
  if (!q) return null;
  const last = step >= questions.length - 1;
  const value = answers[q.id];
  const labelId = `kiosk-survey-q-${q.id}`;

  return (
    <KioskScreen>
      <ExperienceHeader
        title={item.title}
        description={[subtitle, questions.length > 1 ? `Question ${step + 1} of ${questions.length}` : null]
          .filter(Boolean)
          .join(" · ")}
      />
      <ItemTile item={item} className="w-full h-24 rounded-[30px] text-[44px] mb-5 animate-fade-in-up" />

      <div key={q.id} className="question-card mb-5 animate-fade-in-up [animation-delay:80ms]">
        <p id={labelId} className="font-bold text-[18px] mb-5 required">
          {q.text}
        </p>
        {q.type === "reaction" && item.intensity ? (
          <>
            <SurveyReactionRow
              value={{ reaction: value?.type === "reaction" ? value.value : null, rating: ratings[q.id] ?? null }}
              onChange={(n) => onAnswer(q.id, n.reaction ? { type: "reaction", value: n.reaction } : null, n.rating)}
              reactions={reactions}
              visibleCount={6}
              large={large}
            />
            {value && (
              <p className="mt-4 text-[14px] text-placeholder">
                How strong is that feeling? Tap +1 to +5, or tap the reaction to change it.
              </p>
            )}
          </>
        ) : q.type === "reaction" ? (
          <ReactionPicker
            reactions={reactions}
            selectedType={value?.type === "reaction" ? value.value : null}
            onSelect={(type) => onAnswer(q.id, { type: "reaction", value: type })}
            visibleCount={6}
            large={large}
          />
        ) : q.type === "rating_1_5" ? (
          <PointsRow
            value={value?.type === "rating_1_5" ? value.value : null}
            onChange={(n) => onAnswer(q.id, { type: "rating_1_5", value: n })}
            labelledBy={labelId}
          />
        ) : (
          <TriviaAnswerPills
            options={q.options}
            answer={value?.type === "multiple_choice" ? q.options.indexOf(value.selected[0]) : null}
            onAnswer={(i) => onAnswer(q.id, { type: "multiple_choice", selected: [q.options[i]] })}
            labelledBy={labelId}
          />
        )}
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <KioskButton
          disabled={!isSurveyAnswered(item, value, ratings[q.id]) || busy}
          onClick={() => (last ? onSubmit() : onStep(step + 1))}
        >
          {busy ? "Sending…" : last ? "Submit feedback" : "Next"}
        </KioskButton>
        {step > 0 && (
          <KioskButton variant="outline" disabled={busy} onClick={() => onStep(step - 1)}>
            Back
          </KioskButton>
        )}
      </div>
    </KioskScreen>
  );
};

export default SurveyScreen;
