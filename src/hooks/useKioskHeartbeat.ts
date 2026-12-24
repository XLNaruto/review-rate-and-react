import { useEffect, useRef } from "react";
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
  onReply: (reply: KioskHeartbeatReply) => void;
  onUnpaired: () => void;
};

// POST kiosk/heartbeat every heartbeat_interval_seconds (frontend guide §4.4).
// It keeps the kiosk "online" in the vendor app (three minutes without one
// shows it offline), reports the unsent backlog, and returns server_time for
// the clock offset.
export const useKioskHeartbeat = ({ token, intervalSeconds, pending, onReply, onUnpaired }: Options) => {
  const latest = useRef({ pending, onReply, onUnpaired });

  useEffect(() => {
    latest.current = { pending, onReply, onUnpaired };
  });

  useEffect(() => {
    if (!token) return;

    const beat = async () => {
      // Offline: nothing to send. The server marks the kiosk offline when the
      // beats stop.
      if (!navigator.onLine) return;
      const res = await sendKioskHeartbeat(token, {
        app_version: APP_VERSION,
        battery_pct: await readBatteryPct(),
        queued_count: latest.current.pending,
      });
      if (res.status === "unpaired") latest.current.onUnpaired();
      else if (res.status === "ok") latest.current.onReply(res.data);
    };

    const first = window.setTimeout(beat, 1_000);
    const id = window.setInterval(beat, Math.max(15, intervalSeconds) * 1_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [token, intervalSeconds]);
};
