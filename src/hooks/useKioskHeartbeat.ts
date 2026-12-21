import { useEffect, useRef } from "react";
import { sendKioskHeartbeat } from "../api/kiosk";

type BatteryManager = { level: number; charging: boolean };
type NavigatorWithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> };

const APP_VERSION = import.meta.env.VITE_APP_VERSION || "dev";

const readBattery = async () => {
  try {
    const b = await (navigator as NavigatorWithBattery).getBattery?.();
    return b ? { level: b.level, charging: b.charging } : null;
  } catch {
    return null;
  }
};

type Options = {
  token: string | null;
  intervalSeconds: number;
  configVersion: number | null;
  pending: number;
  onNewVersion: (version: number) => void;
  onUnpaired: () => void;
};

// Tells the vendor panel this tablet is alive ("Online" / "Offline 42 min",
// the offline email alert) and picks up a newer published config.
export const useKioskHeartbeat = ({
  token,
  intervalSeconds,
  configVersion,
  pending,
  onNewVersion,
  onUnpaired,
}: Options) => {
  const latest = useRef({ configVersion, pending, onNewVersion, onUnpaired });

  useEffect(() => {
    latest.current = { configVersion, pending, onNewVersion, onUnpaired };
  });

  useEffect(() => {
    if (!token) return;

    const beat = async () => {
      // Offline: nothing to send. The server marks the kiosk offline when the
      // beats stop.
      if (!navigator.onLine) return;
      const battery = await readBattery();
      const { configVersion: v, pending: p } = latest.current;
      const res = await sendKioskHeartbeat(token, {
        online: true,
        battery_level: battery?.level ?? null,
        charging: battery?.charging ?? null,
        app_version: APP_VERSION,
        config_version: v,
        queue_pending: p,
      });
      if (res.status === "unpaired") latest.current.onUnpaired();
      else if (
        res.status === "ok" &&
        res.data.config_version != null &&
        (v == null || res.data.config_version > v)
      )
        latest.current.onNewVersion(res.data.config_version);
    };

    const first = window.setTimeout(beat, 1_000);
    const id = window.setInterval(beat, Math.max(15, intervalSeconds) * 1_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [token, intervalSeconds]);
};
