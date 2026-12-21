import { useCallback, useEffect, useRef, useState } from "react";
import { postKioskResponses, type KioskResponse } from "../api/kiosk";
import { loadQueue, saveQueue } from "../utils/kioskStorage";

const BATCH = 50;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
const SWEEP_MS = 60_000;

// Offline-first submit. A response is written to the local queue first and
// the customer moves on straight away; the queue is sent in the background and
// retried with backoff until the server accepts it. Each response carries a
// client_id, so a retry after a lost reply never creates a duplicate.
export const useKioskQueue = (token: string | null, onUnpaired: () => void) => {
  const [pending, setPending] = useState(() => loadQueue().length);
  const flushing = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const backoff = useRef(RETRY_MIN_MS);
  const flushRef = useRef<() => void>(() => {});
  const onUnpairedRef = useRef(onUnpaired);

  useEffect(() => {
    onUnpairedRef.current = onUnpaired;
  });

  const scheduleRetry = useCallback((ms: number) => {
    window.clearTimeout(retryTimer.current);
    retryTimer.current = window.setTimeout(() => flushRef.current(), ms);
  }, []);

  const flush = useCallback(async () => {
    if (!token || flushing.current) return;
    const queue = loadQueue();
    if (!queue.length) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return; // the "online" event retries

    flushing.current = true;
    try {
      const res = await postKioskResponses(token, queue.slice(0, BATCH));
      if (res.status === "ok") {
        const accepted = new Set(res.data.accepted);
        // Re-read: a response may have been queued while this was in flight.
        const rest = loadQueue().filter((r) => !accepted.has(r.client_id));
        saveQueue(rest);
        setPending(rest.length);
        backoff.current = RETRY_MIN_MS;
        if (rest.length) scheduleRetry(0);
      } else if (res.status === "unpaired") {
        onUnpairedRef.current();
      } else {
        scheduleRetry(backoff.current);
        backoff.current = Math.min(backoff.current * 2, RETRY_MAX_MS);
      }
    } finally {
      flushing.current = false;
    }
  }, [token, scheduleRetry]);

  useEffect(() => {
    flushRef.current = () => void flush();
  }, [flush]);

  useEffect(() => {
    if (!token) return;
    const kick = () => flushRef.current();
    const first = window.setTimeout(kick, 0);
    // navigator.onLine can be wrong on some tablets; sweep now and then too.
    const sweep = window.setInterval(kick, SWEEP_MS);
    window.addEventListener("online", kick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(sweep);
      window.clearTimeout(retryTimer.current);
      window.removeEventListener("online", kick);
    };
  }, [token]);

  const enqueue = useCallback((r: KioskResponse) => {
    const next = [...loadQueue(), r];
    saveQueue(next);
    setPending(next.length);
    flushRef.current();
  }, []);

  return { enqueue, pending };
};
