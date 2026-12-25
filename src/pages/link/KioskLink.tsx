import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import ExperienceHeader from "../../components/ExperienceHeader";
import SkeletonReaction from "../../components/SkeletonReaction";
import SurveyReactionRow from "../../components/SurveyReactionRow";
import type { KioskConfig, KioskItem } from "../../api/kiosk";
import {
  checkKioskLinkTrivia,
  getKioskLinkConfig,
  sendKioskLinkAnswer,
  type KioskLinkBusiness,
  type KioskLinkSubmission,
  type LinkFailure,
} from "../../api/kioskLink";
import { ChangeTitle } from "../../utils/ChangeTitle";
import {
  businessDayName,
  currentQuestions,
  formatOpening,
  liveItems,
  nextOpening,
  zonedTime,
} from "../../utils/kioskSchedule";
import { newClientId } from "../../utils/kioskStorage";
import { buildAboutYou } from "../kiosk/aboutYou";
import { flowReducer, initialFlow, itemReactions, surveyAnswers } from "../kiosk/kioskFlow";
import { KioskButton, KioskScreen } from "../kiosk/KioskUi";
import AboutScreen from "../kiosk/screens/AboutScreen";
import ChooseScreen from "../kiosk/screens/ChooseScreen";
import ClosedScreen from "../kiosk/screens/ClosedScreen";
import RateScreen from "../kiosk/screens/RateScreen";
import SurveyScreen from "../kiosk/screens/SurveyScreen";
import TriviaResultScreen from "../kiosk/screens/TriviaResultScreen";
import TriviaScreen from "../kiosk/screens/TriviaScreen";
import WelcomeScreen from "../kiosk/screens/WelcomeScreen";
import LinkMessage, { LinkPage } from "./LinkMessage";

// How often items are checked for going live or closing.
const TICK_MS = 15_000;

type Page =
  | { status: "loading" }
  | { status: "open"; config: KioskConfig }
  | { status: "failed"; reason: LinkFailure; business: KioskLinkBusiness | null; kioskName: string | null };

// Phone clocks can be wrong: always work on the server's.
const serverNow = (config: KioskConfig) => Date.now() + config.clock_offset_ms;
const deviceNow = () => Date.now();

// The kiosk's business day, which starts at day_start_minute rather than
// midnight. One answer per slot counts per business day.
const businessDay = (config: KioskConfig, now: number) =>
  zonedTime(new Date(now - config.kiosk.day_start_minute * 60_000), config.business.timezone).dateKey;

// A kiosk on the phone of the person it was sent to. The same screens as the
// tablet, without pairing, heartbeats, lockout or idle resets: the phone
// belongs to one person. Nothing is stored on the phone.
const KioskLink = ({ token }: { token: string }) => {
  const [page, setPage] = useState<Page>({ status: "loading" });
  const [flow, dispatch] = useReducer(flowReducer, undefined, () => initialFlow());
  const [now, setNow] = useState(0); // server time, set with the config and on every tick
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, string>>({}); // item_id → business day answered
  const [duplicate, setDuplicate] = useState(false);

  // The open item's submission id: kept across retries, so a retry can't save
  // the answer twice. `mayBeSaved` is set when a try got no clear reply.
  const submissionId = useRef<string | null>(null);
  const mayBeSaved = useRef(false);

  ChangeTitle("Feedback");

  const config = page.status === "open" ? page.config : null;

  const load = useCallback(async (): Promise<Page> => {
    const res = await getKioskLinkConfig(token);
    if (res.status !== "ok") return { status: "failed", reason: res.status, business: null, kioskName: null };
    if (res.data.status === "closed")
      return { status: "failed", reason: "closed", business: res.data.business, kioskName: res.data.kiosk_name };
    return { status: "open", config: res.data.config };
  }, [token]);

  const show = useCallback((next: Page) => {
    if (next.status === "open") setNow(serverNow(next.config));
    setPage(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void load().then((next) => {
      if (!cancelled) show(next);
    });
    return () => {
      cancelled = true;
    };
  }, [load, show]);

  useEffect(() => {
    if (!config) return;
    const tick = () => setNow(serverNow(config));
    const id = window.setInterval(tick, TICK_MS);
    // Timers pause while the phone is locked or on another app.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [config]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [flow.seq]);

  const live = useMemo(() => (config ? liveItems(config, now) : []), [config, now]);

  if (page.status === "loading") return <SkeletonReaction />;

  const retry = async () => {
    setBusy(true);
    show(await load());
    setBusy(false);
  };

  if (page.status === "failed" || !config)
    return (
      <LinkMessage
        reason={page.status === "failed" ? page.reason : "error"}
        business={page.status === "failed" ? page.business : null}
        kioskName={page.status === "failed" ? page.kioskName : null}
        busy={busy}
        onRetry={() => void retry()}
      />
    );

  const today = businessDay(config, now);
  const answered = live.filter((i) => done[i.item_id] === today).map((i) => i.item_id);

  // ---- moving between screens ------------------------------------------------
  const openItem = (item: KioskItem) => {
    let questionIds: string[] = [];
    if (item.type === "survey" || item.type === "trivia") {
      const day = currentQuestions(config, item.item_id, serverNow(config));
      questionIds = (day?.question_ids ?? []).filter((id) => item.questions.some((q) => q.id === id));
      if (item.type === "trivia") questionIds = questionIds.slice(0, 1); // one question a day
      if (!questionIds.length) {
        setNow(serverNow(config)); // the day just ended: refresh the list
        return;
      }
    }
    submissionId.current = newClientId();
    mayBeSaved.current = false;
    dispatch({
      type: "open",
      screen: item.type === "survey" ? "survey" : item.type === "trivia" ? "trivia" : "rate",
      itemId: item.item_id,
      questionIds,
      shownAt: deviceNow(),
    });
  };

  // A single live item opens straight away.
  const proceed = () => {
    if (live.length === 1 && !answered.includes(live[0].item_id)) openItem(live[0]);
    else dispatch({ type: "choose" });
  };

  const start = () => {
    const about = config.about_you;
    if (about.enabled && (about.builtins.length || about.profile.length)) dispatch({ type: "about" });
    else proceed();
  };

  // ---- sending ---------------------------------------------------------------
  // True when the page switched to a message; otherwise the screen stays, with
  // the answer kept for another try.
  const blockedBy = (reason: LinkFailure): boolean => {
    if (reason === "offline" || reason === "error" || reason === "rate_limited") return false;
    setPage({ status: "failed", reason, business: config.business, kioskName: config.kiosk.name });
    dispatch({ type: "reset" });
    return true;
  };

  // The server refused the answer for good: say why, load the current config
  // and go back to the list.
  const rejected = async (reason: string, detail: unknown) => {
    if (reason === "not_live" || reason === "item_unavailable") toast.error("This isn't available right now.");
    else if (reason === "unknown_version" || reason === "item_not_in_version")
      toast.info("These questions were just updated. Please pick again.");
    else if (reason === "wrong_question") toast.info("A new question just opened. Please pick again.");
    else {
      console.error("[kiosk link] answer rejected:", reason, detail);
      toast.error("Something went wrong.");
    }
    const next = await load();
    // Without a reply, carry on with the config we have.
    if (next.status === "open" || (next.status === "failed" && !["offline", "error", "rate_limited"].includes(next.reason)))
      show(next);
    dispatch({ type: "choose" });
  };

  const sendAnswer = async (item: KioskItem, extra: Partial<KioskLinkSubmission>) => {
    if (!submissionId.current) return;
    toast.dismiss(); // the last try's error
    setBusy(true);
    const res = await sendKioskLinkAnswer(token, {
      client_submission_id: submissionId.current,
      config_version: config.version,
      item_id: item.item_id,
      completion_ms: Math.max(0, deviceNow() - flow.shownAt),
      about_you: buildAboutYou(config, flow),
      ...extra,
    });
    if (res.status !== "ok") {
      if (res.status === "offline" || res.status === "error") mayBeSaved.current = true;
      if (!blockedBy(res.status))
        toast.error(
          res.status === "rate_limited"
            ? "Too many tries. Wait a minute, then try again."
            : res.status === "offline"
              ? "Couldn't send your answer. Check your connection and try again."
              : "Something went wrong. Please try again.",
        );
    } else if (res.data.status === "rejected") {
      await rejected(res.data.reason, res.data.detail);
    } else {
      setDone((d) => ({ ...d, [item.item_id]: businessDay(config, serverNow(config)) }));
      // An earlier try that got no reply was saved after all: that's a success.
      setDuplicate(res.data.status === "duplicate" && !mayBeSaved.current);
      dispatch({ type: "thanks" });
    }
    setBusy(false);
  };

  const triviaAnswers = () =>
    flow.triviaAnswer == null
      ? []
      : [
          {
            survey_question_id: flow.questionIds[0],
            answer: { type: "multiple_choice" as const, selected: [flow.triviaAnswer] },
          },
        ];

  // The result first (this saves nothing), then the answer with the fun rating.
  const checkTrivia = async (item: KioskItem) => {
    dispatch({ type: "triviaSending" });
    const res = await checkKioskLinkTrivia(token, {
      config_version: config.version,
      item_id: item.item_id,
      answers: triviaAnswers(),
    });
    if (res.status !== "ok" && blockedBy(res.status)) return;
    const result = res.status === "ok" ? res.data : null;
    dispatch({ type: "triviaDone", itemId: item.item_id, result });
    // No result to show: the answer still counts.
    if (!result) await sendAnswer(item, { answers: triviaAnswers() });
  };

  const sendTrivia = (item: KioskItem, withFun: boolean) =>
    void sendAnswer(item, {
      answers: triviaAnswers(),
      ...(withFun && flow.funReaction ? { fun_reaction: flow.funReaction, fun_intensity: flow.funIntensity } : {}),
    });

  // ---- render ----------------------------------------------------------------
  const item = config.items.find((i) => i.item_id === flow.itemId) ?? null;
  const day = item ? currentQuestions(config, item.item_id, now) : null;
  const subtitle = [day ? businessDayName(day.business_date) : null, config.kiosk.name].filter(Boolean).join(" · ");
  const questions = item ? flow.questionIds.flatMap((id) => item.questions.filter((q) => q.id === id)) : [];

  const renderScreen = () => {
    if ((flow.screen === "welcome" || flow.screen === "choose") && !live.length)
      return (
        <ClosedScreen
          config={config}
          nextOpen={formatOpening(nextOpening(config, now), new Date(now), config.business.timezone)}
        />
      );
    if (flow.screen === "welcome")
      return <WelcomeScreen config={config} live={live} lockSeconds={0} onStart={start} maxReactions={3} />;
    if (flow.screen === "about")
      return (
        <AboutScreen
          about={config.about_you}
          values={flow.about}
          builtinValues={flow.aboutBuiltin}
          onChange={(fieldId, optionId) => dispatch({ type: "aboutAnswer", fieldId, optionId })}
          onBuiltin={(key, value) => dispatch({ type: "aboutBuiltin", key, value })}
          onNext={proceed}
          onSkip={() => {
            dispatch({ type: "aboutSkip" });
            proceed();
          }}
        />
      );
    if (flow.screen === "thanks") {
      const more = live.some((i) => !answered.includes(i.item_id));
      return (
        <KioskScreen>
          <ExperienceHeader
            variant={duplicate ? "intro" : "thanks"}
            title={duplicate ? "You've already answered this today" : "Thank you!"}
            description={
              duplicate
                ? "Each one can be answered once a day."
                : `Your feedback was sent to ${config.business.name}.`
            }
          />
          {more ? (
            <KioskButton className="mt-auto" onClick={() => dispatch({ type: "choose" })}>
              Rate something else
            </KioskButton>
          ) : (
            <p className="text-center text-[15px] text-muted-dark">You can close this page.</p>
          )}
        </KioskScreen>
      );
    }
    if (flow.screen === "choose" || !item)
      return <ChooseScreen items={live} answered={answered} onPick={openItem} />;

    const reactions = itemReactions(config.reactions, item.reaction_ids);
    switch (flow.screen) {
      case "rate":
        return (
          <RateScreen
            item={item}
            config={config}
            value={{ reaction: flow.reaction, intensity: flow.intensity }}
            onChange={(v) => dispatch({ type: "rateChange", ...v })}
            onSubmit={() =>
              void sendAnswer(item, {
                reaction: flow.reaction ?? undefined,
                ...(item.intensity ? { intensity: flow.intensity } : {}),
              })
            }
            large={false}
            busy={busy}
          />
        );
      case "survey":
        return (
          <SurveyScreen
            item={item}
            questions={questions}
            step={flow.step}
            answers={flow.answers}
            ratings={flow.ratings}
            reactions={reactions}
            subtitle={subtitle}
            onAnswer={(questionId, value, rating) => dispatch({ type: "surveyAnswer", questionId, value, rating })}
            onStep={(step) => dispatch({ type: "surveyStep", step })}
            onSubmit={() => void sendAnswer(item, { answers: surveyAnswers(item, flow) })}
            large={false}
            busy={busy}
          />
        );
      case "trivia":
        return questions[0] ? (
          <TriviaScreen
            question={questions[0]}
            subtitle={subtitle}
            answer={flow.triviaAnswer}
            onAnswer={(option) => dispatch({ type: "triviaAnswer", option })}
            onSubmit={() => void checkTrivia(item)}
          />
        ) : null;
      case "triviaResult": {
        // The check failed, and the answer is being sent without a result.
        if (flow.triviaStatus === "offline")
          return (
            <KioskScreen>
              <ExperienceHeader
                variant="thanks"
                title="Thanks!"
                description={busy ? "Sending your answer…" : "Your answer hasn't been sent yet."}
              />
              <KioskButton className="mt-auto" disabled={busy} onClick={() => sendTrivia(item, false)}>
                {busy ? "Sending…" : "Send my answer"}
              </KioskButton>
            </KioskScreen>
          );
        const askFun = !!item.trivia?.ask_fun_rating && reactions.length > 0;
        return (
          <TriviaResultScreen
            status={flow.triviaStatus ?? "sending"}
            result={flow.triviaResult}
            onDone={() => sendTrivia(item, false)}
            actions={
              <div className="mt-auto flex flex-col gap-3">
                <KioskButton
                  disabled={busy || (askFun && !flow.funReaction)}
                  onClick={() => sendTrivia(item, askFun)}
                >
                  {busy ? "Sending…" : askFun ? "Submit" : "Done"}
                </KioskButton>
                {askFun && (
                  <KioskButton variant="outline" disabled={busy} onClick={() => sendTrivia(item, false)}>
                    Skip
                  </KioskButton>
                )}
              </div>
            }
          >
            {askFun && (
              <div className="question-card mb-5 animate-fade-in-up">
                <p className="font-bold text-[18px] mb-5">How fun was it?</p>
                <SurveyReactionRow
                  value={{ reaction: flow.funReaction, rating: flow.funIntensity }}
                  onChange={(n) => dispatch({ type: "funChange", reaction: n.reaction, intensity: n.rating })}
                  reactions={reactions}
                  visibleCount={6}
                />
              </div>
            )}
          </TriviaResultScreen>
        );
      }
    }
    return null;
  };

  // There's no idle reset here, so a wrong pick needs a way back.
  const canGoBack = ["rate", "survey", "trivia"].includes(flow.screen) && live.length > 1;

  return (
    <LinkPage>
      {canGoBack && (
        <button
          type="button"
          disabled={busy}
          onClick={() => dispatch({ type: "choose" })}
          className="self-start mb-3 py-1 text-[14px] font-semibold text-muted-dark cursor-pointer disabled:opacity-40"
        >
          ‹ Back to the list
        </button>
      )}
      {renderScreen()}
    </LinkPage>
  );
};

export default KioskLink;
