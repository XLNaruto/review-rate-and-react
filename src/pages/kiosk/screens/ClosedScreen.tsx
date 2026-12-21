import ExperienceHeader from "../../../components/ExperienceHeader";
import type { KioskConfig } from "../../../api/kiosk";
import { BusinessBlock, KioskScreen } from "../KioskUi";

type Props = {
  config: KioskConfig;
  nextOpen: string | null;
};

// Nothing is live right now.
const ClosedScreen = ({ config, nextOpen }: Props) => (
  <KioskScreen>
    <ExperienceHeader
      title="No question right now"
      description="Check back soon. Thanks for stopping by."
    />
    <BusinessBlock logo={config.business.logo_url} name={config.business.name} />
    <div className="rounded-[30px] p-5 bg-[#ece4ff] text-center animate-fade-in-up [animation-delay:160ms]">
      <h3 className="font-bold text-[16px] mb-1">The next question opens</h3>
      <p className="text-[18px] font-bold">{nextOpen ?? "Soon"}</p>
    </div>
  </KioskScreen>
);

export default ClosedScreen;
