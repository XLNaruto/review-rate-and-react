import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  getSquareLocation,
  submitSquareReaction,
  type ReceiptClosedReason,
  type SquareLocation,
  type SquareSession,
} from "../../api/square";
import SkeletonReaction from "../../components/SkeletonReaction";
import { ChangeTitle } from "../../utils/ChangeTitle";
import LinkMessage, { LinkPage } from "../link/LinkMessage";
import ClosedScreen from "./screens/ClosedScreen";
import CommentScreen from "./screens/CommentScreen";
import DriverScreen from "./screens/DriverScreen";
import ItemsScreen from "./screens/ItemsScreen";
import ReactionScreen from "./screens/ReactionScreen";
import ReceiptScreen from "./screens/ReceiptScreen";
import StrengthScreen from "./screens/StrengthScreen";
import ThanksScreen, { type SquareReview } from "./screens/ThanksScreen";

type Step = "receipt" | "items" | "reaction" | "strength" | "driver" | "comment" | "thanks";

const Flow = ({ location }: { location: SquareLocation }) => {
  const [step, setStep] = useState<Step>("receipt");
  const [closed, setClosed] = useState<ReceiptClosedReason | null>(null);
  const [session, setSession] = useState<SquareSession | null>(null);
  // The item being reviewed; null is the whole purchase or visit.
  const [itemId, setItemId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<SquareReview[]>([]);
  const [reactionId, setReactionId] = useState<string | null>(null);
  const [strength, setStrength] = useState<number | null>(null);
  const [driver, setDriver] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const business = location.business_name;
  const reaction = location.reactions.find((r) => r.id === reactionId);

  const item = session?.items.find((i) => i.id === itemId);
  // Without a receipt there is no purchase to tie the answers to.
  const verified = session !== null && session.total_cents !== null;
  const target = item?.name ?? (verified ? "Whole purchase" : "Your visit");
  const drivers = verified
    ? { whole: location.drivers, item: location.item_drivers }
    : { whole: location.visit_drivers, item: location.visit_item_drivers };
  const reviewed = reviews.map((r) => r.itemId);

  const clearAnswers = () => {
    setReactionId(null);
    setStrength(null);
    setDriver(null);
    setComment("");
    setError(null);
  };

  const startReview = (id: string | null) => {
    // Going back and picking the same thing keeps the answers so far.
    if (id !== itemId) clearAnswers();
    setItemId(id);
    setStep("reaction");
  };

  const restart = () => {
    setClosed(null);
    setSession(null);
    setItemId(null);
    setReviews([]);
    clearAnswers();
    setStep("receipt");
  };

  const send = async (text: string | null) => {
    if (!session || !reaction || strength === null || driver === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await submitSquareReaction(session.token, {
        item_id: itemId,
        reaction_id: reaction.id,
        strength,
        driver,
        comment: text,
      });
      if (result.status === "ok") {
        const all = [...reviews, { itemId, target, reaction, strength }];
        setReviews(all);
        clearAnswers();
        // Back to the list while products are left, unless the whole purchase or visit was reviewed.
        const productsLeft = session.items.some((i) => all.every((r) => r.itemId !== i.id));
        setStep(itemId !== null && productsLeft ? "items" : "thanks");
      } else setClosed(result.status);
    } catch {
      setError("Your answer wasn't sent. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (closed) return <ClosedScreen business={business} reason={closed} onRestart={restart} />;

  if (step === "receipt" || !session)
    return (
      <ReceiptScreen
        business={business}
        locationCode={location.code}
        onVerified={(s) => {
          setSession(s);
          setStep("items");
        }}
        onClosed={setClosed}
      />
    );

  if (step === "items")
    return (
      <ItemsScreen
        business={business}
        totalCents={session.total_cents}
        items={session.items}
        reviewed={reviewed}
        onSelect={startReview}
        onFinish={reviews.length > 0 ? () => setStep("thanks") : undefined}
        onBack={!verified && reviews.length === 0 ? restart : undefined}
      />
    );

  if (step === "thanks")
    return (
      <ThanksScreen
        business={business}
        verified={verified}
        reviews={reviews}
        rewardPoints={location.reward_points}
        privacyMode={location.privacy_mode}
        onReviewMore={
          session.items.some((i) => !reviewed.includes(i.id)) ? () => setStep("items") : undefined
        }
      />
    );

  if (step === "reaction" || !reaction)
    return (
      <ReactionScreen
        business={business}
        target={target}
        title={item ? `How did the ${item.name} make you feel?` : "How did your visit make you feel?"}
        onBack={() => setStep("items")}
        reactions={location.reactions}
        selectedId={reactionId}
        onSelect={(id) => {
          // A strength belongs to the reaction it was given for.
          if (id !== reactionId) setStrength(null);
          setReactionId(id);
          setStep("strength");
        }}
      />
    );

  if (step === "strength" || strength === null)
    return (
      <StrengthScreen
        business={business}
        target={target}
        reaction={reaction}
        value={strength}
        onSelect={(n) => {
          setStrength(n);
          setStep("driver");
        }}
        onBack={() => setStep("reaction")}
      />
    );

  if (step === "driver")
    return (
      <DriverScreen
        business={business}
        target={target}
        drivers={item ? drivers.item : drivers.whole}
        value={driver}
        onSelect={(d) => {
          setDriver(d);
          setStep("comment");
        }}
        onBack={() => setStep("strength")}
      />
    );

  return (
    <CommentScreen
      business={business}
      target={target}
      value={comment}
      busy={busy}
      error={error}
      onChange={setComment}
      onSend={(text) => void send(text)}
      onBack={() => setStep("driver")}
    />
  );
};

const OpenLocation = ({ code }: { code: string }) => {
  const [failed, setFailed] = useState(false);
  // undefined while loading, null when the code is unknown.
  const [location, setLocation] = useState<SquareLocation | null | undefined>(undefined);
  ChangeTitle(location?.business_name ?? "Receipt");

  useEffect(() => {
    let cancelled = false;
    getSquareLocation(code).then(
      (l) => {
        if (!cancelled) setLocation(l);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (failed)
    return <LinkMessage reason="error" busy={false} onRetry={() => window.location.reload()} />;
  if (location === undefined) return <SkeletonReaction />;
  if (location === null) return <LinkMessage reason="invalid" busy={false} onRetry={() => {}} />;
  return (
    <LinkPage>
      <Flow location={location} />
    </LinkPage>
  );
};

// /s/:locationCode — the static link on a Square receipt. It names the store
// only; the customer proves the purchase with the
// receipt number, or continues without one.
const SquareReceipt = () => {
  const { locationCode = "" } = useParams<{ locationCode: string }>();
  return <OpenLocation key={locationCode} code={locationCode} />;
};

export default SquareReceipt;
