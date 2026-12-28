import { Component, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import Footer from "../../components/Footer";
import { ChangeTitle } from "../../utils/ChangeTitle";
import { buildAboutYou } from "./aboutYou";
import {
  ackKioskCommand,
  getKioskConfig,
  kioskNow,
  setKioskClockOffset,
  type KioskBlockReason,
  type KioskCommand,
  type KioskConfig,
  type KioskDevice,
  type KioskItem,
  type KioskSubmission,
} from "../../api/kiosk";
import {
  clearConfig,
  clearKiosk,
  loadConfig,
  loadConfigEtag,
  loadDevice,
  loadLockout,
  newClientId,
  saveConfig,
  saveDevice,
  saveLockout,
} from "../../utils/kioskStorage";
import { businessDayName, currentQuestions, formatOpening, liveItems, nextOpening } from "../../utils/kioskSchedule";
import { useKioskTimers } from "../../hooks/useKioskTimers";
import { useKioskQueue } from "../../hooks/useKioskQueue";
import { useKioskHeartbeat } from "../../hooks/useKioskHeartbeat";
import { useKioskHardening } from "../../hooks/useKioskHardening";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import { flowReducer, initialFlow, itemReactions, surveyAnswers } from "./kioskFlow";
import { KioskScreen } from "./KioskUi";
import PairingScreen from "./screens/PairingScreen";
import ClosedScreen from "./screens/ClosedScreen";
import UnavailableScreen from "./screens/UnavailableScreen";
import ChooseScreen from "./screens/ChooseScreen";
import AboutScreen from "./screens/AboutScreen";
import RateScreen from "./screens/RateScreen";
import SurveyScreen from "./screens/SurveyScreen";
import WelcomeScreen from "./screens/WelcomeScreen";
import TriviaScreen from "./screens/TriviaScreen";
import TriviaFunScreen from "./screens/TriviaFunScreen";
import TriviaResultScreen from "./screens/TriviaResultScreen";
import ThanksScreen from "./screens/ThanksScreen";

const CONFIG_RETRY_MS = 30_000;
// Frontend guide §4.5: re-fetch "every few minutes"; an unchanged config is a
// cheap 304. A closed or unpublished kiosk retries every minute.
const CONFIG_REFRESH_MS = 5 * 60_000;
const BLOCKED_RETRY_MS = 60_000;

// Any render error falls back to Welcome instead of a white screen. Keyed on
// the flow's seq, so the reset that follows mounts a fresh boundary.
class KioskErrorBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[kiosk] screen crashed, resetting", error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Device clock, for durations (completion_ms). Called from event handlers only.
const deviceNow = () => Date.now();

const Kiosk = () => {
  useKioskHardening();
  const { online } = useNetworkStatus();

  const [device, setDevice] = useState<KioskDevice | null>(loadDevice);
  const [config, setConfig] = useState<KioskConfig | null>(() => {
    const cached = loadDevice() ? loadConfig() : null;
    setKioskClockOffset(cached?.clock_offset_ms); // before the first clock reading
    return cached;
  });
  // A config that has just loaded. It takes over between items only (Welcome,
  // Choose, Thank you): a publish must not swap the questions or the version
  // the customer is answering, but a survey that is over must leave Choose.
  const [nextConfig, setNextConfig] = useState<KioskConfig | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  // Set from a 403/404 on the config: the server says don't take feedback.
  const [blocked, setBlocked] = useState<{ reason: KioskBlockReason; code: string } | null>(null);
  // When the config was last asked for (any outcome), and whether staff
  // pressed "Check now" on the blocked screen.
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const [heartbeatSeconds, setHeartbeatSeconds] = useState<number | null>(null);
  const [flow, dispatch] = useReducer(flowReducer, undefined, () => initialFlow());
  if (nextConfig && ["welcome", "choose", "thanks"].includes(flow.screen)) {
    setConfig(nextConfig);
    setNextConfig(null);
  }
  // Device-clock ms until the next visit may start (timers.lockout_seconds).
  const [lockUntil, setLockUntil] = useState(loadLockout);
  const [clock, setClock] = useState(() => ({ at: kioskNow(), real: Date.now() }));

  // reset() runs from timers and callbacks; read the latest state from refs.
  const flowRef = useRef(flow);
  const configRef = useRef(config);
  const blockedRef = useRef(blocked);
  useEffect(() => {
    flowRef.current = flow;
    configRef.current = config;
    blockedRef.current = blocked;
  });

  ChangeTitle("Kiosk");

  // One clock (server time) for liveness, re-evaluated every tick so items
  // switch on and off without a reload, plus the lockout countdown.
  useEffect(() => {
    const id = window.setInterval(() => setClock({ at: kioskNow(), real: Date.now() }), 1_000);
    return () => window.clearInterval(id);
  }, []);

  // Back to Welcome. A visit that sent an answer is followed by the lockout
  // pause before the next customer can start (the server doesn't enforce it).
  const reset = useCallback(() => {
    const seconds = configRef.current?.timers.lockout_s ?? 0;
    if (flowRef.current.answered.length && seconds > 0) {
      const until = Date.now() + seconds * 1000;
      saveLockout(until);
      setLockUntil(until);
    }
    dispatch({ type: "reset" });
  }, []);

  const forgetDevice = useCallback((keepAnswers: boolean) => {
    clearKiosk(keepAnswers);
    setDevice(null);
    setConfig(null);
    setNextConfig(null);
    setBlocked(null);
    setLockUntil(0);
    dispatch({ type: "reset" });
  }, []);
  // Unpaired on purpose (staff button or remote command): wipe everything.
  const unpair = useCallback(() => forgetDevice(false), [forgetDevice]);
  // A 401: pair again. Unsent answers wait for that (frontend guide §4.8).
  const revoked = useCallback(() => forgetDevice(true), [forgetDevice]);

  const refreshConfig = useCallback(
    async (token: string) => {
      const res = await getKioskConfig(token, loadConfigEtag());
      setLastCheckedAt(Date.now());
      if (res.status === "ok") {
        saveConfig(res.data, res.etag);
        setKioskClockOffset(res.data.clock_offset_ms);
        setNextConfig(res.data);
        setConfigFailed(false);
        setBlocked(null);
      } else if (res.status === "not_modified") {
        // 304: the cached config is still current.
        setConfigFailed(false);
        setBlocked(null);
      } else if (res.status === "unpaired") {
        revoked();
      } else if (res.status === "blocked") {
        setBlocked({ reason: res.reason, code: res.code });
        // End any visit in progress, but only on the way in: a reset remounts
        // the screen, which would wipe the blocked screen's own state (open
        // staff guide, "still waiting" note) on every re-check.
        if (!blockedRef.current) dispatch({ type: "reset" });
      } else {
        // With a cached config the kiosk keeps running; this only matters on
        // a first start with no cache.
        setConfigFailed(true);
      }
    },
    [revoked],
  );

  // Load the published config on start (the cached copy shows meanwhile).
  useEffect(() => {
    if (!device) return;
    const t = window.setTimeout(() => void refreshConfig(device.device_token), 0);
    return () => window.clearTimeout(t);
  }, [device, refreshConfig]);

  // First start offline with nothing cached: keep trying.
  useEffect(() => {
    if (!device || config || !configFailed) return;
    const t = window.setTimeout(() => void refreshConfig(device.device_token), CONFIG_RETRY_MS);
    const onOnline = () => void refreshConfig(device.device_token);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", onOnline);
    };
  }, [device, config, configFailed, refreshConfig]);

  // Re-fetch every few minutes, or a minute after the last check while closed
  // or unpublished (timed from the last check, so "Check now" restarts it and
  // the blocked screen can count down to it).
  const isBlocked = !!blocked;
  const nextCheckAt = isBlocked && lastCheckedAt ? lastCheckedAt + BLOCKED_RETRY_MS : null;
  useEffect(() => {
    if (!device) return;
    const wait = isBlocked
      ? Math.max(1_000, (lastCheckedAt ?? Date.now()) + BLOCKED_RETRY_MS - Date.now())
      : CONFIG_REFRESH_MS;
    const t = window.setTimeout(() => void refreshConfig(device.device_token), wait);
    return () => window.clearTimeout(t);
  }, [device, isBlocked, lastCheckedAt, refreshConfig]);

  // "Check now" on the blocked screen.
  const checkNow = useCallback(async () => {
    if (!device || checking) return;
    setChecking(true);
    await refreshConfig(device.device_token);
    setChecking(false);
  }, [device, checking, refreshConfig]);

  const token = device?.device_token ?? null;
  const { enqueue, sendNow, pending } = useKioskQueue(token, revoked, () => {
    // A refused answer (not_live, …) is dropped; the slots may have changed.
    if (token) void refreshConfig(token);
  });

  // A remote command from the vendor app. One that arrives mid-visit waits: the
  // server repeats it on every heartbeat until it is acked.
  const commandRunning = useRef(false);
  const runCommand = async (command: KioskCommand) => {
    if (!token || commandRunning.current) return;
    if (flowRef.current.screen !== "welcome" && !blockedRef.current) return;
    commandRunning.current = true;
    try {
      if (command.type === "unpair") {
        // Wipe first; the ack then revokes the token.
        unpair();
        await ackKioskCommand(token, command.id);
        return;
      }
      // Ack first, or the reloaded page would get the same command again.
      if (!(await ackKioskCommand(token, command.id))) return;
      if (command.type === "clear_cache") clearConfig();
      window.location.reload();
    } finally {
      commandRunning.current = false;
    }
  };

  // Heartbeats keep going while the kiosk is closed or not set up.
  useKioskHeartbeat({
    token,
    intervalSeconds: heartbeatSeconds ?? device?.heartbeat_interval_s ?? 60,
    pending,
    configVersion: config?.version || null,
    onReply: (r) => {
      setKioskClockOffset(r.clock_offset_ms);
      if (r.heartbeat_interval_s) setHeartbeatSeconds(r.heartbeat_interval_s);
      if (r.command) void runCommand(r.command);
      // Another version is live (a publish or a rollback): load it now instead
      // of waiting for the 5-minute refresh.
      else if (device && r.live_version != null && r.live_version !== configRef.current?.version)
        void refreshConfig(device.device_token);
    },
    onUnpaired: revoked,
  });

  // ---- liveness (server time) ----------------------------------------------
  const now = clock.at.getTime();
  const tz = config?.business.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const items = useMemo(() => config?.items ?? [], [config]);
  const live = useMemo(() => (config ? liveItems(config, now) : []), [config, now]);
  const minuteKey = Math.floor(now / 60_000);
  const nextOpenLabel = useMemo(() => {
    if (!config || live.length) return null;
    const at = minuteKey * 60_000;
    return formatOpening(nextOpening(config, at), new Date(at), tz);
  }, [config, live.length, minuteKey, tz]);
  const lockSeconds = Math.max(0, Math.ceil((lockUntil - clock.real) / 1000));

  // ---- timers --------------------------------------------------------------
  const secondsLeft = useKioskTimers({
    screenKey: `${flow.screen}:${flow.seq}`,
    active: !!config && !blocked && flow.screen !== "welcome",
    limitSeconds:
      flow.screen === "thanks" ? (config?.timers.thanks_reset_s ?? 8) : (config?.timers.idle_reset_s ?? 45),
    onExpire: reset,
  });

  // ---- flow handlers -------------------------------------------------------
  const openItem = (item: KioskItem) => {
    if (!config || flow.answered.includes(item.item_id)) return;
    if (item.type === "product" || item.type === "location") {
      dispatch({ type: "open", screen: "rate", itemId: item.item_id, questionIds: [], shownAt: deviceNow() });
      return;
    }
    // Survey and trivia: the questions for this business day.
    const day = currentQuestions(config, item.item_id, now);
    const ids = (day?.question_ids ?? []).filter((id) => item.questions.some((q) => q.id === id));
    if (!ids.length) return;
    dispatch({
      type: "open",
      screen: item.type === "survey" ? "survey" : "trivia",
      itemId: item.item_id,
      // Trivia asks one question a day.
      questionIds: item.type === "trivia" ? ids.slice(0, 1) : ids,
      shownAt: deviceNow(),
    });
  };

  // One live item opens straight away; several show Choose.
  const proceed = (answered: string[]) => {
    const open = live.filter((i) => !answered.includes(i.item_id));
    if (open.length === 1) openItem(open[0]);
    else if (open.length > 1) dispatch({ type: "choose" });
    else reset();
  };

  const start = () => {
    if (!config || lockSeconds > 0 || !live.length) return;
    dispatch({ type: "begin", sessionId: newClientId() });
    const about = config.about_you;
    if (about.enabled && (about.builtins.length || about.profile.length)) dispatch({ type: "about" });
    else proceed([]);
  };

  const submission = (extra: Partial<KioskSubmission>): KioskSubmission | null => {
    if (!config || !flow.itemId || !flow.sessionId) return null;
    return {
      client_submission_id: newClientId(),
      session_id: flow.sessionId,
      config_version: config.version,
      item_id: flow.itemId,
      answered_at: kioskNow().toISOString(), // server time of the tap
      completion_ms: Math.max(0, deviceNow() - flow.shownAt),
      about_you: buildAboutYou(config, flow),
      ...extra,
    };
  };

  const submitRate = (item: KioskItem) => {
    const s = submission({
      reaction: flow.reaction ?? undefined,
      intensity: item.intensity ? flow.intensity : null,
    });
    if (!s) return;
    enqueue(s);
    // Thank-you shows straight away; the queue sends in the background.
    dispatch({ type: "thanks" });
  };

  const submitSurvey = (item: KioskItem) => {
    const answers = surveyAnswers(item, flow);
    const s = submission({ answers });
    if (!s || !answers.length) return;
    enqueue(s);
    dispatch({ type: "thanks" });
  };

  // Trivia goes online: the result screen needs the server's reply.
  const submitTrivia = () => {
    const qid = flow.questionIds[0];
    if (!qid || flow.triviaAnswer == null) return;
    const s = submission({
      answers: [{ survey_question_id: qid, answer: { type: "multiple_choice", selected: [flow.triviaAnswer] } }],
      fun_reaction: flow.funReaction,
      fun_intensity: flow.funReaction ? flow.funIntensity : null,
    });
    if (!s) return;
    const itemId = s.item_id;
    dispatch({ type: "triviaSending" });
    void sendNow(s).then((r) => {
      const result =
        r && r.status !== "rejected" ? (r.trivia.find((t) => t.survey_question_id === qid) ?? r.trivia[0] ?? null) : null;
      dispatch({ type: "triviaDone", itemId, result, rejected: r?.status === "rejected" });
    });
  };

  // ---- render --------------------------------------------------------------
  const renderScreen = () => {
    if (!device) {
      return (
        <PairingScreen
          onPaired={(d) => {
            saveDevice(d);
            setConfigFailed(false);
            setDevice(d);
          }}
        />
      );
    }

    if (blocked)
      return (
        <UnavailableScreen
          reason={blocked.reason}
          code={blocked.code}
          config={config}
          kioskName={config?.kiosk.name || device.kiosk_name || null}
          online={online}
          now={clock.real}
          lastCheckedAt={lastCheckedAt}
          nextCheckAt={nextCheckAt}
          retryMs={BLOCKED_RETRY_MS}
          checking={checking}
          onCheckNow={() => void checkNow()}
          onUnpair={unpair}
        />
      );

    if (!config) {
      return (
        <KioskScreen>
          <div className="flex-1 grid place-items-center text-center">
            <div>
              <div className="mx-auto mb-5 w-10 h-10 rounded-full border-4 border-surface-soft border-t-black animate-spin" />
              <p className="font-bold text-[18px]">{configFailed ? "Waiting for a connection" : "Loading kiosk…"}</p>
              {configFailed && (
                <p className="text-[14px] text-placeholder mt-1">This kiosk will start as soon as it's back online.</p>
              )}
            </div>
          </div>
        </KioskScreen>
      );
    }

    const item = items.find((i) => i.item_id === flow.itemId) ?? null;
    const needsItem = ["rate", "survey", "trivia", "triviaFun", "triviaResult"].includes(flow.screen);

    if ((flow.screen === "welcome" || flow.screen === "choose") && !live.length) {
      return <ClosedScreen config={config} nextOpen={nextOpenLabel} />;
    }
    if (flow.screen === "welcome" || (needsItem && !item)) {
      return <WelcomeScreen config={config} live={live} lockSeconds={lockSeconds} onStart={start} />;
    }

    const day = item ? currentQuestions(config, item.item_id, now) : null;
    const subtitle = [day ? businessDayName(day.business_date) : null, config.kiosk.name].filter(Boolean).join(" · ");
    const questions = item
      ? flow.questionIds.flatMap((id) => item.questions.filter((q) => q.id === id))
      : [];

    switch (flow.screen) {
      case "about":
        return (
          <AboutScreen
            about={config.about_you}
            values={flow.about}
            builtinValues={flow.aboutBuiltin}
            onChange={(fieldId, optionId) => dispatch({ type: "aboutAnswer", fieldId, optionId })}
            onBuiltin={(key, value) => dispatch({ type: "aboutBuiltin", key, value })}
            onNext={() => proceed(flow.answered)}
            onSkip={() => {
              dispatch({ type: "aboutSkip" });
              proceed(flow.answered);
            }}
          />
        );
      case "choose":
        return <ChooseScreen items={live} answered={flow.answered} onPick={openItem} />;
      case "rate":
        return (
          <RateScreen
            item={item!}
            config={config}
            value={{ reaction: flow.reaction, intensity: flow.intensity }}
            onChange={(v) => dispatch({ type: "rateChange", ...v })}
            onSubmit={() => submitRate(item!)}
          />
        );
      case "survey":
        return (
          <SurveyScreen
            item={item!}
            questions={questions}
            step={flow.step}
            answers={flow.answers}
            ratings={flow.ratings}
            reactions={itemReactions(config.reactions, item!.reaction_ids)}
            subtitle={subtitle}
            onAnswer={(questionId, value, rating) => dispatch({ type: "surveyAnswer", questionId, value, rating })}
            onStep={(step) => dispatch({ type: "surveyStep", step })}
            onSubmit={() => submitSurvey(item!)}
          />
        );
      case "trivia":
        if (!questions[0]) return null;
        return (
          <TriviaScreen
            question={questions[0]}
            subtitle={subtitle}
            answer={flow.triviaAnswer}
            onAnswer={(option) => dispatch({ type: "triviaAnswer", option })}
            onSubmit={() =>
              item!.trivia?.ask_fun_rating && itemReactions(config.reactions, item!.reaction_ids).length
                ? dispatch({ type: "triviaFun" })
                : submitTrivia()
            }
          />
        );
      case "triviaFun":
        return (
          <TriviaFunScreen
            reactions={itemReactions(config.reactions, item?.reaction_ids ?? null)}
            reaction={flow.funReaction}
            intensity={flow.funIntensity}
            onChange={(reaction, intensity) => dispatch({ type: "funChange", reaction, intensity })}
            onSubmit={submitTrivia}
          />
        );
      case "triviaResult":
        return (
          <TriviaResultScreen
            status={flow.triviaStatus ?? "sending"}
            result={flow.triviaResult}
            // Refused: back to what is still live, or Welcome.
            onDone={() => (flow.triviaStatus === "rejected" ? proceed(flow.answered) : dispatch({ type: "thanks" }))}
          />
        );
      case "thanks":
        return (
          <ThanksScreen
            businessName={config.business.name}
            secondsLeft={secondsLeft}
            canRateAnother={live.some((i) => !flow.answered.includes(i.item_id))}
            onRateAnother={() => proceed(flow.answered)}
            onDone={reset}
          />
        );
    }
  };
  return (
    <div className="h-dvh flex flex-col bg-white overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar">
        <div className="min-h-full w-full max-w-[520px] mx-auto px-5 pt-5 flex flex-col">
          <KioskErrorBoundary key={flow.seq} onError={reset}>
            {renderScreen()}
          </KioskErrorBoundary>
        </div>
      </div>
      <div className="relative shrink-0">
        <Footer />
        {/* Staff-only hint: offline or responses waiting to send. */}
        {device && (!online || pending > 0) && (
          <span
            title={`${online ? "Online" : "Offline"} · ${pending} waiting to send`}
            className={`absolute right-4 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ${online ? "bg-amber-400" : "bg-red-500"}`}
          />
        )}
      </div>
    </div>
  );
};

export default Kiosk;
