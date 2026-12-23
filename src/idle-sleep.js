// idle-sleep.js — Automatically pause continuous rendering & telemetry after 5 minutes of no user input,
// regardless of window focus. Resumes cleanly on explicit user interaction or `wake()`.

export const DEFAULT_IDLE_SLEEP_MS = 5 * 60 * 1000;
export const DEFAULT_UNFOCUSED_IDLE_MS = DEFAULT_IDLE_SLEEP_MS;
/** A press this soon after the window's focus woke the page is one press with it: a click into a window that lay behind another. */
const SAME_PRESS_MS = 350;

function extractParamRaw(str, keyLower) {
  if (!str) return null;
  const trimmed = String(str).replace(/^[?#]/, '');
  if (!trimmed) return null;
  const parts = trimmed.split('&');
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    const k = (eq >= 0 ? parts[i].slice(0, eq) : parts[i]).trim().toLowerCase();
    if (k !== keyLower) continue;
    const v = eq >= 0 ? parts[i].slice(eq + 1) : '';
    try {
      return decodeURIComponent(v.replace(/\+/g, ' ')).trim();
    } catch {
      return v.trim();
    }
  }
  return null;
}

/**
 * Parse `?idleSleep=` / `#idleSleep=` override (`0`/`off`/`false`/`no` disables;
 * `<N>ms` sets milliseconds `>= 50`; bare positive `<S>` sets seconds).
 */
export function parseIdleSleepMs(search = '', hash = '', fallbackMs = DEFAULT_IDLE_SLEEP_MS) {
  const hashVal = extractParamRaw(hash, 'idlesleep');
  const searchVal = extractParamRaw(search, 'idlesleep');
  const raw = hashVal !== null ? hashVal : searchVal;
  if (raw === null || raw === '') return fallbackMs;
  const low = raw.toLowerCase();
  if (low === '0' || low === 'off' || low === 'false' || low === 'no') return 0;
  if (low.endsWith('ms')) {
    const ms = Number(low.slice(0, -2));
    return Number.isFinite(ms) && ms > 0 ? Math.max(50, Math.round(ms)) : fallbackMs;
  }
  const sec = Number(low);
  return Number.isFinite(sec) && sec > 0 ? Math.max(50, Math.round(sec * 1000)) : fallbackMs;
}

/**
 * Create an inactivity sleep controller that fires `onSleep` after `timeoutMs` (default 5 min)
 * with no user input (regardless of focus), and fires `onWake` on user activity, focus/visible return,
 * or explicit `wake()`.
 */
export function createIdleSleepController(opts = {}) {
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(0, opts.timeoutMs) : DEFAULT_IDLE_SLEEP_MS;
  const win = opts.win !== undefined ? opts.win : (typeof window !== 'undefined' ? window : null);
  const doc = opts.doc !== undefined ? opts.doc : (typeof document !== 'undefined' ? document : null);
  const setTimer = typeof opts.setTimeout === 'function' ? opts.setTimeout : setTimeout;
  const clearTimerFn = typeof opts.clearTimeout === 'function' ? opts.clearTimeout : clearTimeout;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const defaultMoveThrottle = timeoutMs > 0 ? Math.min(10_000, Math.max(50, Math.floor(timeoutMs / 4))) : 10_000;
  const moveThrottleMs = Number.isFinite(opts.moveThrottleMs) ? Math.max(50, opts.moveThrottleMs) : defaultMoveThrottle;
  const onSleep = typeof opts.onSleep === 'function' ? opts.onSleep : null;
  const onWake = typeof opts.onWake === 'function' ? opts.onWake : null;

  const hasDocFocus = () => {
    if (!doc) return true;
    const vis = typeof doc.hidden === 'boolean' ? !doc.hidden : true;
    const foc = typeof doc.hasFocus === 'function' ? !!doc.hasFocus() : true;
    return vis && foc;
  };

  let focused = hasDocFocus();
  let sleeping = false;
  let lastActivityAt = now();
  let unfocusedSince = focused ? null : lastActivityAt;
  let timer = null;
  let sleepCount = 0;
  let wakeCount = 0;
  let cameBackAt = -Infinity;                             // (when the window's focus last woke the page)
  let pressWoke = false;                                  // (the press that is down, or was last, is the one that woke the page)
  let upAt = null;                                        // (when that press was let go: its click comes right after)
  let lastMoveResetAt = -Infinity;
  let closed = false;
  const cleanups = [];

  function clearTimer() {
    if (timer !== null) {
      clearTimerFn(timer);
      timer = null;
    }
  }

  function arm() {
    clearTimer();
    if (closed || !(timeoutMs > 0) || sleeping) return;
    const remainingMs = Math.max(0, (lastActivityAt + timeoutMs) - now());
    timer = setTimer(() => {
      timer = null;
      if (closed || sleeping) return;
      if (now() - lastActivityAt < timeoutMs) {
        arm();
        return;
      }
      pauseNow('timeout');
    }, remainingMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  function pauseNow(reason = 'manual') {
    if (closed || sleeping) return false;
    clearTimer();
    sleeping = true;
    sleepCount += 1;
    const tNow = now();
    const afterMs = Math.max(0, tNow - lastActivityAt);
    const unfocusedMs = !focused && unfocusedSince !== null ? Math.max(0, tNow - unfocusedSince) : 0;
    if (onSleep) {
      try {
        onSleep({ reason, afterMs, idleMs: afterMs, unfocusedMs, unfocusedSince, at: tNow, focused });
      } catch { /* ignore */ }
    }
    return true;
  }

  function wake(reason = 'input') {
    if (closed || !sleeping) return false;
    sleeping = false;
    wakeCount += 1;
    clearTimer();
    const tNow = now();
    cameBackAt = reason === 'focus' || reason === 'visibility' ? tNow : -Infinity;
    lastActivityAt = tNow;
    focused = hasDocFocus();
    unfocusedSince = focused ? null : tNow;
    if (timeoutMs > 0) arm();
    if (onWake) {
      try {
        onWake({ reason, at: tNow, focused });
      } catch { /* ignore */ }
    }
    return true;
  }

  function handleBlur() {
    if (closed) return;
    focused = false;
    if (unfocusedSince === null) unfocusedSince = now();
    if (!sleeping) arm();
  }

  function handleFocus() {
    if (closed) return;
    focused = true;
    unfocusedSince = null;
    if (sleeping) {
      wake('focus');
      return;
    }
    lastActivityAt = now();
    arm();
  }

  function handleVisibility() {
    if (closed || !doc) return;
    if (doc.hidden) {
      handleBlur();
    } else if (hasDocFocus()) {
      handleFocus();
    } else if (sleeping) {
      wake('visibility');
    } else {
      focused = false;
      lastActivityAt = now();
      arm();
    }
  }

  function handleActiveInput(reason) {
    if (closed) return;
    if (reason === 'pointerdown' || reason === 'keydown') { pressWoke = sleeping || now() - cameBackAt < SAME_PRESS_MS; upAt = null; }
    if (sleeping) {
      wake(reason);
      return;
    }
    const tNow = now();
    lastActivityAt = tNow;
    if (!focused) unfocusedSince = tNow;
    arm();
  }

  function handlePointerMove() {
    if (closed || sleeping) return;
    const tNow = now();
    if (tNow - lastMoveResetAt < moveThrottleMs) return;
    lastMoveResetAt = tNow;
    lastActivityAt = tNow;
    if (!focused) unfocusedSince = tNow;
    arm();
  }

  function bind(target, type, fn, listenerOpts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, listenerOpts);
    cleanups.push(() => {
      try { target.removeEventListener(type, fn, listenerOpts); } catch { /* ignore */ }
    });
  }

  const passiveCap = { capture: true, passive: true };
  bind(win, 'blur', handleBlur, false);
  bind(win, 'focus', handleFocus, false);
  bind(doc, 'visibilitychange', handleVisibility, false);
  bind(win, 'pointerdown', () => handleActiveInput('pointerdown'), passiveCap);
  bind(win, 'wheel', () => handleActiveInput('wheel'), passiveCap);
  bind(win, 'keydown', () => handleActiveInput('keydown'), passiveCap);
  bind(win, 'touchstart', () => handleActiveInput('touchstart'), passiveCap);
  bind(win, 'input', () => handleActiveInput('input'), passiveCap);
  for (const type of ['pointerup', 'pointercancel', 'keyup']) bind(win, type, () => { upAt = now(); }, passiveCap);
  bind(win, 'pointermove', handlePointerMove, passiveCap);

  if (timeoutMs > 0) arm();

  function close() {
    if (closed) return;
    closed = true;
    clearTimer();
    while (cleanups.length) {
      const fn = cleanups.pop();
      fn();
    }
  }

  return {
    isSleeping: () => sleeping,
    /**
     * The press that a key hears now is the one that woke the page: what it asks of a motion that only slept is done already.
     * (A click with no press of its own, a screen reader's, is none of it: the press that woke the page is over soon after it is let go.)
     */
    wokenByPress: () => pressWoke && (upAt === null || now() - upAt < SAME_PRESS_MS),
    isFocused: () => focused,
    pauseNow,
    wake,
    stats: () => ({
      sleeping,
      focused,
      timeoutMs,
      sleepCount,
      wakeCount,
      idleMs: sleeping ? 0 : Math.max(0, now() - lastActivityAt),
      unfocusedMs: !focused && unfocusedSince !== null ? Math.max(0, now() - unfocusedSince) : 0,
    }),
    close,
    destroy: close,
  };
}

export const createUnfocusedIdleController = createIdleSleepController;
