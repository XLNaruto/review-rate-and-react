import ExperienceHeader from "../../../components/ExperienceHeader";
import ReactionPicker from "../../../components/ReactionPicker";
import type { ScanQrReaction } from "../../../api";
import type { KioskAnswerValue, KioskItem, KioskQuestion } from "../../../api/kiosk";
import { ItemTile, KioskButton, KioskScreen, PointsRow } from "../KioskUi";
import { TriviaAnswerPills } from "./TriviaScreen";
import { isAnswered } from "../kioskFlow";

type Props = {
  item: KioskItem;
  questions: KioskQuestion[]; // the day's questions, in order
  step: number;
  answers: Record<string, KioskAnswerValue>;
  reactions: ScanQrReaction[];
  subtitle: string;
  onAnswer: (questionId: string, value: KioskAnswerValue | null) => void;
  onStep: (step: number) => void;
  onSubmit: () => void;
};

// A survey item: each of the day's questions in turn, one per page. The
// answers go in one submission at the end.
const SurveyScreen = ({ item, questions, step, answers, reactions, subtitle, onAnswer, onStep, onSubmit }: Props) => {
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
        {q.type === "reaction" ? (
          <ReactionPicker
            reactions={reactions}
            selectedType={value?.type === "reaction" ? value.value : null}
            onSelect={(type) => onAnswer(q.id, { type: "reaction", value: type })}
            visibleCount={6}
            large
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
        <KioskButton disabled={!isAnswered(value)} onClick={() => (last ? onSubmit() : onStep(step + 1))}>
          {last ? "Submit feedback" : "Next"}
        </KioskButton>
        {step > 0 && (
          <KioskButton variant="outline" onClick={() => onStep(step - 1)}>
            Back
          </KioskButton>
        )}
      </div>
    </KioskScreen>
  );
};

export default SurveyScreen;
