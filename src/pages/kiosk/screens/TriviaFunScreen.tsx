import ExperienceHeader from "../../../components/ExperienceHeader";
import SurveyReactionRow from "../../../components/SurveyReactionRow";
import type { ScanQrReaction } from "../../../api";
import { KioskButton, KioskScreen } from "../KioskUi";

type Props = {
  reactions: ScanQrReaction[];
  reaction: string | null;
  intensity: number | null;
  onChange: (reaction: string | null, intensity: number | null) => void;
  onSubmit: () => void;
};

// "How fun was it?" (trivia_settings.ask_fun_rating). Asked before the trivia
// answer is sent, because fun_reaction and fun_intensity travel with it.
const TriviaFunScreen = ({ reactions, reaction, intensity, onChange, onSubmit }: Props) => (
  <KioskScreen>
    <ExperienceHeader title="How fun was today's trivia?" description="Pick a reaction, then +1 to +5." />
    <div className="question-card mb-5 animate-fade-in-up">
      <SurveyReactionRow
        value={{ reaction, rating: intensity }}
        onChange={(n) => onChange(n.reaction, n.rating)}
        reactions={reactions}
        visibleCount={6}
        large
      />
    </div>
    <KioskButton className="mt-auto" disabled={!reaction} onClick={onSubmit}>
      See the answer
    </KioskButton>
  </KioskScreen>
);

export default TriviaFunScreen;
