import type { ReceiptClosedReason } from "../../../api/square";
import { SquareButton, SquareScreen } from "../SquareUi";

const TEXT: Record<ReceiptClosedReason, { title: string; description?: string }> = {
  answered: { title: "This link already has a reaction." },
  expired: { title: "This link has expired.", description: "Links last 10 days after payment." },
  closed: { title: "Thanks, this link has closed." },
};

type Props = { business: string; reason: ReceiptClosedReason; onRestart: () => void };

const ClosedScreen = ({ business, reason, onRestart }: Props) => (
  <SquareScreen business={business} {...TEXT[reason]}>
    <SquareButton variant="outline" className="mt-6" onClick={onRestart}>
      Enter another receipt number
    </SquareButton>
  </SquareScreen>
);

export default ClosedScreen;
