import { useEffect, useRef, useState } from "react";

type Options = {
  // Changes whenever the kiosk moves to another screen; each new screen starts
  // a fresh countdown.
  screenKey: string;
  // False on resting screens (Welcome, Nothing live, Pairing).
  active: boolean;
  limitSeconds: number;
  onExpire: () => void;
};

// One countdown for the whole flow: the idle reset mid-flow and the Thank-you
// reset are the same timer with a different limit. Any tap or key press
// restarts it. Returns the whole seconds left, for the "Ready in N" label.
export const useKioskTimers = ({ screenKey, active, limitSeconds, onExpire }: Options) => {
  const lastActivity = useRef(0);
  const onExpireRef = useRef(onExpire);
  const [tick, setTick] = useState<{ key: string; left: number }>({
    key: "",
    left: limitSeconds,
  });

  useEffect(() => {
    onExpireRef.current = onExpire;
  });

  useEffect(() => {
    if (!active) return;
    lastActivity.current = Date.now();
    let fired = false;

    const onActivity = () => {
      lastActivity.current = Date.now();
    };
    const id = window.setInterval(() => {
      const left = Math.ceil(limitSeconds - (Date.now() - lastActivity.current) / 1000);
      if (left <= 0) {
        if (!fired) {
          fired = true;
          onExpireRef.current();
        }
        return;
      }
      setTick({ key: screenKey, left });
    }, 250);

    window.addEventListener("pointerdown", onActivity, true);
    window.addEventListener("keydown", onActivity, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pointerdown", onActivity, true);
      window.removeEventListener("keydown", onActivity, true);
    };
  }, [active, limitSeconds, screenKey]);

  // Until the first tick on a new screen, show the full limit.
  return tick.key === screenKey ? tick.left : limitSeconds;
};
