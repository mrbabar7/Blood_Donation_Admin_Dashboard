// Tiny scheduling helpers that stop event bursts from turning into request storms.

/**
 * Wraps `fn` so a burst of calls becomes ONE run:
 *  - runs at most once per `minGapMs`,
 *  - calls made while waiting are merged into that single run (trailing),
 *  - never runs while another run's promise is still pending.
 * `cancel()` clears a pending run (call it on unmount).
 */
export function coalesce<A extends unknown[]>(fn: (...a: A) => unknown, minGapMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let running = false;
  let queuedArgs: A | null = null;
  const run = async () => {
    timer = undefined;
    if (running || !queuedArgs) return;
    const args = queuedArgs; queuedArgs = null;
    running = true; last = Date.now();
    try { await fn(...args); } catch { /* callers handle their own errors */ } finally {
      running = false;
      if (queuedArgs && !timer) timer = setTimeout(run, Math.max(0, minGapMs - (Date.now() - last)));
    }
  };
  const call = (...a: A) => {
    queuedArgs = a;
    if (timer || running) return;
    timer = setTimeout(run, Math.max(0, minGapMs - (Date.now() - last)));
  };
  call.cancel = () => { if (timer) clearTimeout(timer); timer = undefined; queuedArgs = null; };
  return call;
}
