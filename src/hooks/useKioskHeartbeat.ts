import { useCallback, useEffect, useRef } from "react";
import { APP_VERSION, sendKioskHeartbeat, type KioskHeartbeatReply } from "../api/kiosk";

type BatteryManager = { level: number; charging: boolean };
type NavigatorWithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> };

// 0–100, or null where the browser can't read the battery (most of them).
const readBatteryPct = async () => {
  try {
    const b = await (navigator as NavigatorWithBattery).getBattery?.();
    return b ? Math.round(b.level * 100) : null;
  } catch {
    return null;
  }
};

type Options = {
  token: string | null;
  intervalSeconds: number;
  pending: number;
  configVersion: number | null; // the config the tablet runs
  onReply: (reply: KioskHeartbeatReply) => void;
  onUnpaired: () => void;
};

// POST kiosk/heartbeat every heartbeat_interval_seconds (frontend guide §4.4).
// It keeps the kiosk "online" in the vendor app (three minutes without one
// shows it offline), reports the unsent backlog and the config version, and
// returns server_time for the clock offset, the live version and any remote
// command. A newly loaded config is reported right away.
export const useKioskHeartbeat = ({
  token,
  intervalSeconds,
  pending,
  configVersion,
  onReply,
  onUnpaired,
}: Options) => {
  const latest = useRef({ pending, configVersion, onReply, onUnpaired });

  useEffect(() => {
    latest.current = { pending, configVersion, onReply, onUnpaired };
  });

  const beat = useCallback(async () => {
    if (!token) return;
    // Offline: nothing to send. The server marks the kiosk offline when the
    // beats stop.
    if (!navigator.onLine) return;
    const res = await sendKioskHeartbeat(token, {
      app_version: APP_VERSION,
      battery_pct: await readBatteryPct(),
      queued_count: latest.current.pending,
      config_version: latest.current.configVersion,
    });
    if (res.status === "unpaired") latest.current.onUnpaired();
    else if (res.status === "ok") latest.current.onReply(res.data);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const id = window.setInterval(() => void beat(), Math.max(15, intervalSeconds) * 1_000);
    return () => window.clearInterval(id);
  }, [token, intervalSeconds, beat]);

  // On start, and again whenever the tablet runs another version.
  useEffect(() => {
    if (!token) return;
    const id = window.setTimeout(() => void beat(), 1_000);
    return () => window.clearTimeout(id);
  }, [token, configVersion, beat]);
};
