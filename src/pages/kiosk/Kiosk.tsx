import { Component, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import Footer from "../../components/Footer";
import { ChangeTitle } from "../../utils/ChangeTitle";
import { buildProfilePayload } from "../../api";
import {
  KIOSK_MOCK,
  getKioskConfig,
  getNextTrivia,
  kioskNow,
  type KioskConfig,
  type KioskDevice,
  type KioskItem,
  type KioskResponse,
} from "../../api/kiosk";
import {
  clearKiosk,
  loadConfig,
  loadDevice,
  loadLockouts,
  loadTriviaPool,
  newClientId,
  rememberTrivia,
  saveConfig,
  saveDevice,
  saveLockouts,
} from "../../utils/kioskStorage";
import { DAY_NAMES, liveItems, nextOpen, zonedTime } from "../../utils/kioskSchedule";
import { useKioskTimers } from "../../hooks/useKioskTimers";
import { useKioskQueue } from "../../hooks/useKioskQueue";
import { useKioskHeartbeat } from "../../hooks/useKioskHeartbeat";
import { useKioskHardening } from "../../hooks/useKioskHardening";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import { flowReducer, initialFlow, itemReactions } from "./kioskFlow";
import { KioskScreen } from "./KioskUi";
import PairingScreen from "./screens/PairingScreen";
import ClosedScreen from "./screens/ClosedScreen";
import ChooseScreen from "./screens/ChooseScreen";
import AboutScreen from "./screens/AboutScreen";
import RateScreen from "./screens/RateScreen";
import WelcomeScreen from "./screens/WelcomeScreen";
import TriviaScreen from "./screens/TriviaScreen";
import TriviaResultScreen from "./screens/TriviaResultScreen";
import ThanksScreen from "./screens/ThanksScreen";

const CONFIG_RETRY_MS = 30_000;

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

// Locks `itemId` for `seconds` and drops expired locks.
const withLockout = (lockouts: Record<string, number>, itemId: string, seconds: number) => {
  const now = Date.now();
  const next = Object.fromEntries(Object.entries(lockouts).filter(([, until]) => until > now));
  next[itemId] = now + seconds * 1000;
  return next;
};

// Mock-only: /kiosk?unpair=1 forgets the pairing (strips the flag after).
const initialDevice = () => {
  if (KIOSK_MOCK && new URLSearchParams(window.location.search).get("unpair") === "1") {
    clearKiosk();
    const url = new URL(window.location.href);
    url.searchParams.delete("unpair");
    window.history.replaceState(null, "", url);
  }
  return loadDevice();
};

const Kiosk = () => {
  useKioskHardening();
  const { online } = useNetworkStatus();

  const [device, setDevice] = useState<KioskDevice | null>(initialDevice);
  const [config, setConfig] = useState<KioskConfig | null>(() => (loadDevice() ? loadConfig() : null));
  const [configFailed, setConfigFailed] = useState(false);
  const [flow, dispatch] = useReducer(flowReducer, undefined, () => initialFlow());
  const [lockouts, setLockouts] = useState<Record<string, number>>(loadLockouts);
  const [clock, setClock] = useState(() => ({ at: kioskNow(), real: Date.now() }));
  // Ignores trivia replies that arrive after the flow has moved on.
  const triviaRequest = useRef(0);

  ChangeTitle("Kiosk");

  // One clock for the schedule (re-evaluated every tick, so items switch on
  // and off without a reload) and the lockout countdowns.
  useEffect(() => {
    const id = window.setInterval(() => setClock({ at: kioskNow(), real: Date.now() }), 1_000);
    return () => window.clearInterval(id);
  }, []);

  // Back to Welcome for the next customer. Lockouts only stop the same person
  // re-rating an item ("Rate something else" on Thank you), so they end here:
  // the next customer can start straight away.
  const reset = useCallback(() => {
    triviaRequest.current++;
    saveLockouts({});
    setLockouts({});
    dispatch({ type: "reset" });
  }, []);

  const unpair = useCallback(() => {
    clearKiosk();
    setDevice(null);
    setConfig(null);
    setLockouts({});
    reset();
  }, [reset]);

  const refreshConfig = useCallback(
    async (token: string) => {
      const res = await getKioskConfig(token);
      if (res.status === "ok") {
        saveConfig(res.data);
        setConfig(res.data);
        setConfigFailed(false);
        dispatch({ type: "configChanged", itemIds: res.data.items.slice(0, 5).map((i) => i.item_id) });
      } else if (res.status === "unpaired") {
        unpair();
      } else {
        // With a cached config the kiosk keeps running; this only matters on
        // a first start with no cache.
        setConfigFailed(true);
      }
    },
    [unpair],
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

  const token = device?.device_token ?? null;
  const { enqueue, pending } = useKioskQueue(token, unpair);

  useKioskHeartbeat({
    token: config ? token : null,
    intervalSeconds: config?.heartbeat_interval_s ?? 60,
    configVersion: config?.version ?? null,
    pending,
    onNewVersion: () => token && void refreshConfig(token),
    onUnpaired: unpair,
  });

  // ---- schedule ------------------------------------------------------------
  const tz = config?.business.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zoned = useMemo(() => zonedTime(clock.at, tz), [clock.at, tz]);
  const items = useMemo(() => config?.items.slice(0, 5) ?? [], [config]);
  const live = useMemo(() => liveItems(items, zoned), [items, zoned]);
  const minuteKey = Math.floor(clock.at.getTime() / 60_000);
  const nextOpenLabel = useMemo(
    () => (live.length ? null : nextOpen(items, new Date(minuteKey * 60_000), tz)),
    [live.length, items, minuteKey, tz],
  );

  const lockedSeconds = useCallback(
    (itemId: string) => Math.max(0, Math.ceil(((lockouts[itemId] ?? 0) - clock.real) / 1000)),
    [lockouts, clock.real],
  );

  // ---- timers --------------------------------------------------------------
  const secondsLeft = useKioskTimers({
    screenKey: `${flow.screen}:${flow.seq}`,
    active: !!config && flow.screen !== "welcome",
    limitSeconds:
      flow.screen === "thanks" ? (config?.timers.thanks_reset_s ?? 8) : (config?.timers.idle_reset_s ?? 45),
    onExpire: reset,
  });

  // ---- flow handlers -------------------------------------------------------
  const startItem = (item: KioskItem) => {
    if (item.type !== "TRIVIA") {
      dispatch({ type: "rate", itemId: item.item_id });
      return;
    }
    dispatch({ type: "trivia", itemId: item.item_id });
    const req = ++triviaRequest.current;
    void (async () => {
      const res = token ? await getNextTrivia(token, item.item_id) : null;
      if (req !== triviaRequest.current) return;
      if (res?.status === "ok") {
        rememberTrivia(res.data);
        dispatch({ type: "triviaLoaded", question: res.data });
        return;
      }
      if (res?.status === "unpaired") {
        unpair();
        return;
      }
      // Offline: reuse a recently served question.
      const pool = loadTriviaPool();
      if (pool.length) {
        dispatch({ type: "triviaLoaded", question: pool[Math.floor(Math.random() * pool.length)] });
      } else {
        dispatch({ type: "triviaFailed" });
      }
    })();
  };

  const openItem = (item: KioskItem) => {
    // Lockouts are cleared on reset, so they only matter when the same person
    // picks again from Choose.
    if (lockedSeconds(item.item_id) > 0) return;
    const about = config?.about_you;
    if (about?.enabled && about.prompts.length && !flow.aboutDone) {
      dispatch({ type: "about", itemId: item.item_id });
      return;
    }
    startItem(item);
  };

  // Welcome → the item itself when only one is live, otherwise Choose.
  const start = () => {
    if (live.length === 1) openItem(live[0]);
    else if (live.length > 1) dispatch({ type: "choose" });
  };


  const finishAbout = (skip: boolean) => {
    dispatch({ type: "aboutDone", skip });
    const item = items.find((i) => i.item_id === flow.itemId);
    if (item) startItem(item);
    else reset();
  };

  const submit = (extra: Pick<KioskResponse, "reaction" | "intensity" | "consent" | "trivia">) => {
    if (!config || !device || !flow.itemId) return;
    enqueue({
      client_id: newClientId(),
      kiosk_id: device.kiosk_id,
      item_id: flow.itemId,
      config_version: config.version,
      created_at: new Date().toISOString(),
      profile: buildProfilePayload(config.about_you.prompts, flow.about),
      ...extra,
    });
    const next = withLockout(lockouts, flow.itemId, config.timers.lockout_s);
    saveLockouts(next);
    setLockouts(next);
    // Thank-you shows straight away; the queue sends in the background.
    dispatch({ type: "thanks" });
  };

  // ---- render --------------------------------------------------------------
  const renderScreen = () => {
    if (!device) {
      return (
        <PairingScreen
          mock={KIOSK_MOCK}
          onPaired={(d) => {
            saveDevice(d);
            setConfigFailed(false);
            setDevice(d);
          }}
        />
      );
    }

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
    const needsItem = flow.screen === "about" || flow.screen === "rate" || flow.screen === "trivia" || flow.screen === "triviaResult";

    if ((flow.screen === "welcome" || flow.screen === "choose") && !live.length) {
      return <ClosedScreen config={config} nextOpen={nextOpenLabel} />;
    }
    if (flow.screen === "welcome" || (needsItem && !item)) {
      return <WelcomeScreen config={config} onStart={start} />;
    }

    switch (flow.screen) {
      case "choose":
        return <ChooseScreen items={live} lockedSeconds={lockedSeconds} onPick={openItem} />;
      case "about":
        return (
          <AboutScreen
            prompts={config.about_you.prompts}
            values={flow.about}
            onChange={(fieldId, optionId) => dispatch({ type: "aboutAnswer", fieldId, optionId })}
            onNext={() => finishAbout(false)}
            onSkip={() => finishAbout(true)}
          />
        );
      case "rate":
        return (
          <RateScreen
            item={item!}
            config={config}
            value={{ reaction: flow.reaction, intensity: flow.intensity, consent: flow.consent }}
            onChange={(v) => dispatch({ type: "rateChange", ...v })}
            onSubmit={() =>
              submit({ reaction: flow.reaction, intensity: item!.intensity ? flow.intensity : null, consent: flow.consent })
            }
          />
        );
      case "trivia":
        return (
          <TriviaScreen
            question={flow.trivia}
            failed={flow.triviaFailed}
            subtitle={`${DAY_NAMES[zoned.day]} · ${config.kiosk.name}`}
            answer={flow.triviaAnswer}
            onAnswer={(index) => dispatch({ type: "triviaAnswer", index })}
            onSubmit={() => dispatch({ type: "triviaSubmit" })}
            onBack={reset}
          />
        );
      case "triviaResult": {
        const q = flow.trivia;
        if (!q || flow.triviaAnswer == null) return null;
        return (
          <TriviaResultScreen
            question={q}
            answer={flow.triviaAnswer}
            settings={config.trivia}
            funReactions={itemReactions(config.reactions, item!.reactions)}
            funReaction={flow.reaction}
            onFunReaction={(reaction) => dispatch({ type: "rateChange", reaction, intensity: null, consent: false })}
            onSubmit={() =>
              submit({
                reaction: flow.reaction,
                intensity: null,
                consent: false,
                trivia: {
                  question_id: q.question_id,
                  answer_index: flow.triviaAnswer!,
                  correct: flow.triviaAnswer === q.correct_index,
                },
              })
            }
          />
        );
      }
      case "thanks":
        return (
          <ThanksScreen
            businessName={config.business.name}
            secondsLeft={secondsLeft}
            canRateAnother={live.length > 1}
            onRateAnother={() => dispatch({ type: "choose" })}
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
