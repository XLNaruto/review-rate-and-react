import type { SquarePrivacyMode, SquareReaction } from "../../../api/square";
import { resolveSrc } from "../../kiosk/kioskTheme";
import { SquareButton, SquareScreen } from "../SquareUi";

const PRIVACY: Record<SquarePrivacyMode, string> = {
  anonymous: "Your answer is anonymous. No one can see who answered.",
  confidential:
    "Your answer is confidential. Only a manager can see who answered, and only to follow up on a problem.",
  identifiable: "The business can see who answered.",
};

export type SquareReview = {
  itemId: string | null;
  target: string;
  reaction: SquareReaction;
  strength: number;
};

type Props = {
  business: string;
  /** false for a visit without a receipt. */
  verified: boolean;
  reviews: SquareReview[];
  rewardPoints: number | null;
  privacyMode: SquarePrivacyMode;
  /** Set while something is still left to review. */
  onReviewMore?: () => void;
};

const ThanksScreen = ({ business, verified, reviews, rewardPoints, privacyMode, onReviewMore }: Props) => (
  <SquareScreen
    business={business}
    eyebrow={verified && (
      <p className="self-start mb-3 flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-[14px] font-semibold text-success">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-4 h-4">
          <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Verified purchase
      </p>
    )}
    title="Thank you."
    description={reviews.length === 1 ? "Your review was sent." : `Your ${reviews.length} reviews were sent.`}
  >
    <ul className="mt-5 flex flex-col gap-2">
      {reviews.map((r) => (
        <li key={r.itemId ?? "purchase"} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3">
          <span className="w-10 h-10 shrink-0 rounded-full grid place-items-center" style={{ backgroundColor: r.reaction.color }}>
            <img src={resolveSrc(r.reaction.icon)} alt="" className="w-6 h-6 object-contain" />
          </span>
          <span className="min-w-0">
            <span className="block text-[16px] font-semibold wrap-break-word">{r.target}</span>
            <span className="block text-[14px] text-muted-dark">
              {r.reaction.label}, strength {r.strength}
            </span>
          </span>
        </li>
      ))}
    </ul>
    {/* Points need a real purchase and a known member, so they never show in Anonymous mode. */}
    {verified && rewardPoints !== null && privacyMode !== "anonymous" && (
      <p className="mt-5 rounded-2xl bg-brand/10 px-4 py-3 text-[16px] font-bold text-brand animate-pop">
        +{rewardPoints} Rate + React points
      </p>
    )}
    <p className="mt-5 text-[14px] leading-[1.45] text-muted-dark">{PRIVACY[privacyMode]}</p>
    {onReviewMore && (
      <SquareButton variant="outline" className="mt-6" onClick={onReviewMore}>
        Review another product
      </SquareButton>
    )}
  </SquareScreen>
);

export default ThanksScreen;
