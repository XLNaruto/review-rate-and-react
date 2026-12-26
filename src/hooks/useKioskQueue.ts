import { useCallback, useEffect, useRef, useState } from "react";
import { postKioskSubmissions, type KioskSubmission, type KioskSubmissionResult } from "../api/kiosk";
import { loadQueue, saveQueue } from "../utils/kioskStorage";

const BATCH = 50;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
const SWEEP_MS = 60_000;
// A trivia answer waits this long for its result before the tablet shows a
// plain "Thanks!" (the answer stays queued).
const SEND_NOW_TIMEOUT_MS = 8_000;

const logRejected = (results: KioskSubmissionResult[]) => {
  for (const r of results)
    if (r.status === "rejected")
      console.warn(`[kiosk] answer ${r.client_submission_id} rejected: ${r.reason}`, r.detail);
};

// Appends to the persistent queue; returns its new length.
const store = (s: KioskSubmission) => {
  const next = [...loadQueue(), s];
  saveQueue(next);
  return next.length;
};

// Offline-first submit (frontend guide §4.8). An answer is written to the
// local queue first and the customer moves on; the queue is sent in batches of
// up to 50, oldest first. A 200 settles every answer in the batch (accepted,
// duplicate and rejected all leave the queue). Any other reply keeps the whole
// batch for a retry with backoff; the client_submission_id makes a resend safe.
export const useKioskQueue = (token: string | null, onUnpaired: () => void) => {
  const [pending, setPending] = useState(() => loadQueue().length);
  const flushing = useRef(false);
  // Sent by sendNow and not settled yet: the background flush leaves them out.
  const inFlight = useRef(new Set<string>());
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

  const failed = useCallback(() => {
    scheduleRetry(backoff.current);
    backoff.current = Math.min(backoff.current * 2, RETRY_MAX_MS);
  }, [scheduleRetry]);

  // Re-read before writing: an answer may have been queued meanwhile.
  const settle = useCallback((ids: Set<string>) => {
    const rest = loadQueue().filter((s) => !ids.has(s.client_submission_id));
    saveQueue(rest);
    setPending(rest.length);
    backoff.current = RETRY_MIN_MS;
    return rest;
  }, []);

  const flush = useCallback(async () => {
    if (!token || flushing.current) return;
    const batch = loadQueue()
      .filter((s) => !inFlight.current.has(s.client_submission_id))
      .slice(0, BATCH);
    if (!batch.length) {
      setPending(loadQueue().length); // a re-pair may have dropped old answers
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) return; // the "online" event retries

    flushing.current = true;
    try {
      const res = await postKioskSubmissions(token, batch);
      if (res.status === "ok") {
        logRejected(res.data);
        const rest = settle(new Set(batch.map((s) => s.client_submission_id)));
        if (rest.some((s) => !inFlight.current.has(s.client_submission_id))) scheduleRetry(0);
      } else if (res.status === "unpaired") {
        onUnpairedRef.current();
      } else {
        failed();
      }
    } finally {
      flushing.current = false;
    }
  }, [token, settle, scheduleRetry, failed]);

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

  const enqueue = useCallback((s: KioskSubmission) => {
    setPending(store(s));
    flushRef.current();
  }, []);

  // Queue first, then send this one answer straight away and return the
  // server's result for it (trivia needs it for the result screen). Null when
  // offline or the call failed: the answer stays queued and is retried.
  const sendNow = useCallback(
    async (s: KioskSubmission): Promise<KioskSubmissionResult | null> => {
      setPending(store(s));
      if (!token || (typeof navigator !== "undefined" && !navigator.onLine)) return null;
      const id = s.client_submission_id;
      inFlight.current.add(id);
      try {
        const res = await postKioskSubmissions(token, [s], SEND_NOW_TIMEOUT_MS);
        if (res.status === "ok") {
          logRejected(res.data);
          settle(new Set([id]));
          return res.data[0] ?? null;
        }
        if (res.status === "unpaired") onUnpairedRef.current();
        else failed();
        return null;
      } finally {
        inFlight.current.delete(id);
      }
    },
    [token, settle, failed],
  );

  return { enqueue, sendNow, pending };
};
