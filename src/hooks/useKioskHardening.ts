import { useEffect } from "react";

type WakeLockSentinel = { release: () => Promise<void> };
type NavigatorWithWakeLock = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinel> };
};

const KIOSK_VIEWPORT =
  "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";

// Makes the page behave like an appliance while the kiosk is mounted: no
// pinch-zoom, text selection, long-press menu or pull-to-refresh, and the
// screen stays awake. Device lock-down (Android screen pinning, iPad Guided
// Access) is device setup, not code.
export const useKioskHardening = () => {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("kiosk-mode");

    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const prevViewport = viewport?.content;
    if (viewport) viewport.content = KIOSK_VIEWPORT;

    const prevent = (e: Event) => e.preventDefault();
    const multiTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("gesturestart", prevent); // iOS Safari pinch
    document.addEventListener("touchmove", multiTouch, { passive: false });

    // Wake Lock is released whenever the page is hidden; take it again on return.
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const l = await (navigator as NavigatorWithWakeLock).wakeLock?.request("screen");
        if (disposed) void l?.release();
        else lock = l ?? null;
      } catch {
        /* not supported or denied (needs HTTPS) */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);

    return () => {
      disposed = true;
      html.classList.remove("kiosk-mode");
      if (viewport && prevViewport != null) viewport.content = prevViewport;
      document.removeEventListener("contextmenu", prevent);
      document.removeEventListener("gesturestart", prevent);
      document.removeEventListener("touchmove", multiTouch);
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);
};
