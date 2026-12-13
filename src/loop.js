// loop.js — Single coordinated frame loop, post-frame slack scheduler, and shared pacer lifecycle.
//
// Coordinates all animation work (Pattern, Fluid/Jets, 3D Surface) on one `ahead.js` draw-ahead loop
// (`requestFrame` + `onHandover` + `onClock` + `createFrameEndClock`), wrapping registered stages in
// `perf.js` spans in deterministic order and running deferred work via `later(key, fn, budgetMs)` on
// `frameEnd.after()` after the handover deadline is out of the way.

import {
  requestFrame as defaultRequestFrame,
  cancelFrame as defaultCancelFrame,
  onHandover as defaultOnHandover,
  onClock as defaultOnClock,
} from './ahead.js';
import { createFrameEndClock as defaultCreateFrameEndClock, defaultMaxClockHz } from './vsync.js';
import { perf as defaultPerf } from './perf.js';
import { defineFlag, flag } from './flags.js';

export const DEFAULT_SLACK_BUDGET_MS = 4.0;

defineFlag('pacer.fastStepUp', true, {
  desc: 'Immediately step pacer divider 1->2 on 3 consecutive high-Hz beats (60->120 Hz touch bursts) and release after 24 60-Hz beats',
});

const FAST_PACER_MARK = Symbol('orbiflow.fastStepUpPacer');
const FAST_DT_MIN = 6.5;
const FAST_DT_MAX = 10.5;
const SLOW_DT_MIN = 14.0;
const SLOW_DT_MAX = 20.0;
const FAST_LOCK_STREAK = 3;
const SLOW_RELEASE_STREAK = 24;
const FRESH_GAP_FRAMES = 6;
const FAST_SNAP_HZ = [100, 120, 144];

function snapHighHz(estHz, capHz = Infinity) {
  const est = estHz > capHz ? capHz : estHz;
  let best = FAST_SNAP_HZ[0];
  let bestDiff = Math.abs(best - est);
  for (let i = 1; i < FAST_SNAP_HZ.length; i++) {
    const r = FAST_SNAP_HZ[i];
    if (r > capHz) break;
    const d = Math.abs(r - est);
    if (d < bestDiff) { best = r; bestDiff = d; }
  }
  const got = bestDiff / best <= 0.08 ? best : Math.round(est);
  return got > capHz ? capHz : got;
}

/**
 * Attach a fast 60->120->60 Hz step-up/step-down guard in-place on a `motionPacer` instance
 * (behind `flag('pacer.fastStepUp')`). Preserves object identity so shared callers (`page.js`,
 * `gl3.js`, `loop.getPacer()`) all observe the exact effective `hz`, `div`, `drawHz`, `frameMs`,
 * `snapshot()`, and `info()` without waiting 0.8-1.1 s for the underlying 120-sample ring.
 */
export function attachFastStepUpPacer(pacer, { maxClockHz } = {}) {
  if (!pacer || typeof pacer !== 'object' || typeof pacer.step !== 'function') return pacer;
  if (pacer[FAST_PACER_MARK]) return pacer;
  const capHz = maxClockHz > 0 ? maxClockHz : defaultMaxClockHz();

  const baseStep = pacer.step.bind(pacer);
  const baseObserveTs = typeof pacer.observeTs === 'function' ? pacer.observeTs.bind(pacer) : null;
  const baseResetCadence = typeof pacer.resetCadence === 'function' ? pacer.resetCadence.bind(pacer) : null;
  const baseResetDisplayRate = typeof pacer.resetDisplayRate === 'function' ? pacer.resetDisplayRate.bind(pacer) : null;
  const baseDiv = typeof pacer.div === 'function' ? pacer.div.bind(pacer) : () => 1;
  const baseHz = typeof pacer.hz === 'function' ? pacer.hz.bind(pacer) : () => 60;
  const baseDrawHz = typeof pacer.drawHz === 'function' ? pacer.drawHz.bind(pacer) : () => baseHz() / baseDiv();
  const baseNominalMs = typeof pacer.nominalMs === 'function' ? pacer.nominalMs.bind(pacer) : () => 1000 / baseHz();
  const baseFrameMs = typeof pacer.frameMs === 'function' ? pacer.frameMs.bind(pacer) : () => baseDiv() * baseNominalMs();
  const baseGetConfig = typeof pacer.getConfig === 'function' ? pacer.getConfig.bind(pacer) : () => ({ rate: '60hz', shutter: 2, gate: 0 });
  const baseSetConfig = typeof pacer.setConfig === 'function' ? pacer.setConfig.bind(pacer) : null;
  const baseSnapshot = typeof pacer.snapshot === 'function' ? pacer.snapshot.bind(pacer) : null;

  let prevT = 0;
  let prevStepTs = 0;
  let fastStreak = 0;
  let slowStreak = 0;
  const fastDts = new Float64Array(8);
  let fastDtCount = 0;
  let fastDtHead = 0;
  const slowTs = [];

  let overrideActive = false;
  let overrideHz = 60;
  let overrideDiv = 1;
  let lastStepRejected = false;
  let ovTick = 0;
  let ovLastDrawTick = -1e9;
  let lastDrawTs = 0;
  let lastCompletedDrawTs = 0;
  let drawStarted = false;
  // Hardware 60 Hz phase anchor observed during steady 60 Hz pacing (preserved across idle cadence
  // resets so Android 60->120->60 Hz touch bursts lock onto the true 60 Hz even phase instead of the
  // odd 120 Hz half-beat, avoiding a 25.0 ms skip when Chrome returns to 60 Hz after touch-boost).
  let phase60Ts = 0;

  const isNativeRate = () => {
    const cfg = baseGetConfig();
    return !!(cfg && cfg.rate === 'native');
  };

  const clearStreaks = () => {
    fastStreak = 0;
    slowStreak = 0;
    fastDtCount = 0;
    fastDtHead = 0;
    slowTs.length = 0;
  };

  const clearOverride = () => {
    overrideActive = false;
    overrideHz = 60;
    overrideDiv = 1;
  };

  const isOverrideLive = () => {
    if (!flag('pacer.fastStepUp')) {
      if (overrideActive) { clearOverride(); clearStreaks(); }
      return false;
    }
    return overrideActive && !isNativeRate();
  };

  function resetOverrideCadence() {
    prevT = 0;
    prevStepTs = 0;
    lastDrawTs = 0;
    drawStarted = false;
    ovTick = 0;
    ovLastDrawTick = -1e9;
    lastStepRejected = false;
    clearStreaks();
  }

  function resetAll() {
    clearOverride();
    phase60Ts = 0;
    lastCompletedDrawTs = 0;
    resetOverrideCadence();
  }

  function meanFastDt() {
    if (fastDtCount <= 0) return 1000 / 120;
    let sum = 0;
    for (let i = 0; i < fastDtCount; i++) sum += fastDts[i];
    return sum / fastDtCount;
  }

  const clampSnap = (s) => {
    if (!s || !(s.hz > capHz)) return s;
    const div = isNativeRate() ? 1 : Math.max(1, Math.round(capHz / 60));
    const nominalMs = 1000 / capHz;
    return { ...s, hz: capHz, div, drawHz: capHz / div, nominalMs, ...(s.frameMs !== undefined ? { frameMs: div * nominalMs } : null), ...(s.frameT !== undefined ? { frameT: (div * nominalMs) / 1000 } : null) };
  };

  function step(ts, opts = {}) {
    const validTs = Number.isFinite(ts) && ts > 0;
    if (!flag('pacer.fastStepUp')) {
      if (overrideActive) resetAll();
      const res = baseStep(ts, opts);
      lastStepRejected = !!(res && !res.draw);
      if (res && res.draw && validTs) { lastDrawTs = ts; drawStarted = true; }
      return res;
    }

    const prevBeatT = prevT;
    let releasedToBase = false;

    if (validTs) {
      if (prevT > 0) {
        const dt = ts - prevT;
        if (dt < 0 || dt > 100) {
          // Idle pause or non-monotonic jump: re-anchor without polluting streaks.
          prevT = ts;
          clearStreaks();
        } else if (dt >= 2) {
          prevT = ts;
          if (dt >= FAST_DT_MIN && dt <= FAST_DT_MAX) {
            fastStreak++;
            slowStreak = 0;
            slowTs.length = 0;
            fastDts[fastDtHead] = dt;
            fastDtHead = (fastDtHead + 1) & 7;
            if (fastDtCount < 8) fastDtCount++;
            if (fastStreak >= FAST_LOCK_STREAK && !isNativeRate()) {
              const estHz = 1000 / meanFastDt();
              const snappedHz = snapHighHz(estHz, capHz);
              const targetDiv = Math.max(2, Math.round(snappedHz / 60));
              if (!overrideActive) {
                ovTick = 0;
                ovLastDrawTick = 0;
              }
              overrideActive = true;
              overrideHz = snappedHz;
              overrideDiv = targetDiv;
            }
          } else if (dt >= SLOW_DT_MIN && dt <= SLOW_DT_MAX) {
            slowStreak++;
            if (slowStreak >= 2) phase60Ts = ts;
            fastStreak = 0;
            fastDtCount = 0;
            fastDtHead = 0;
            if (slowTs.length === 0 && prevBeatT > 0) slowTs.push(prevBeatT);
            if (slowStreak >= SLOW_RELEASE_STREAK) {
              if (overrideActive || baseDiv() > 1) {
                clearOverride();
                if (baseDiv() > 1 && baseResetDisplayRate && baseObserveTs) {
                  baseResetDisplayRate();
                  for (let i = 0; i < slowTs.length; i++) baseObserveTs(slowTs[i]);
                }
                releasedToBase = true;
              }
            }
            slowTs.push(ts);
            if (slowTs.length > 8) slowTs.shift();
          } else {
            // Single jitter/hiccup outside both bands: break streak, preserve active state (hysteresis).
            clearStreaks();
          }
        }
      } else {
        prevT = ts;
      }
    }

    if (!overrideActive || isNativeRate()) {
      prevStepTs = validTs ? ts : prevStepTs;
      const cfg = baseGetConfig() || { rate: '60hz', shutter: 2, gate: 0 };
      const force = !!(opts && opts.force);
      if (
        !isNativeRate() && cfg.rate === '60hz' && !force && validTs &&
        lastCompletedDrawTs > 0 && ts >= lastCompletedDrawTs && (ts - lastCompletedDrawTs) < (1000 / 60) * 0.78
      ) {
        if (baseObserveTs) baseObserveTs(ts);
        lastStepRejected = true;
        const r = curRate();
        return {
          draw: false,
          fresh: false,
          ticks: 1,
          tick: 0,
          gap: 0,
          div: r.div,
          hz: r.hz,
          drawHz: r.drawHz,
          nominalMs: r.nominalMs,
          frameT: r.frameMs / 1000,
          stepSec: 0,
          openSec: 0,
          taps: 12,
        };
      }
      const wasDrawStarted = drawStarted;
      const prevLastDrawTs = lastDrawTs;
      let res = baseStep(ts, opts);
      if (
        res && !res.draw && !isNativeRate() && cfg.rate === '60hz' && !force && validTs &&
        baseDiv() >= 2 && wasDrawStarted && lastCompletedDrawTs > 0 &&
        (ts - lastCompletedDrawTs) >= baseFrameMs() * 0.78
      ) {
        res = baseStep(ts, { ...opts, force: true });
      }
      if (res && res.draw && releasedToBase && res.fresh && wasDrawStarted && prevLastDrawTs > 0 && validTs) {
        const realGap = Math.max(1, Math.round((ts - prevLastDrawTs) / res.nominalMs));
        if (realGap <= FRESH_GAP_FRAMES * res.div) {
          res.fresh = false;
          const policy = opts && opts.policy === 'step' ? 'step' : 'catch';
          const shutterFrames = opts && Number.isFinite(opts.shutterFrames) ? opts.shutterFrames : cfg.shutter;
          if (policy !== 'step') {
            res.stepSec = (realGap * res.nominalMs) / 1000;
            res.openSec = shutterFrames > 0 ? Math.max(shutterFrames * res.frameT, res.stepSec) : 0;
            res.taps = res.openSec > 1.5 * res.frameT ? 12 : 8;
          }
        }
      }
      lastStepRejected = !!(res && !res.draw);
      if (res && validTs && res.draw) { lastDrawTs = ts; lastCompletedDrawTs = ts; drawStarted = true; }
      return clampSnap(res);
    }

    // Active fast step-up override: feed underlying pacer's timestamp ring passively,
    // and enforce exact effectiveDiv pacing with draw-ahead cadence intact.
    if (baseObserveTs && validTs) baseObserveTs(ts);

    const cfg = baseGetConfig() || { rate: '60hz', shutter: 2, gate: 0 };
    const effHz = overrideHz;
    const effDiv = cfg.rate === 'native' ? 1 : (cfg.rate === 'auto120' && typeof pacer.div === 'function' ? pacer.div() : overrideDiv);
    const effNominalMs = 1000 / effHz;
    const targetMs = effDiv * effNominalMs;
    const frameT = targetMs / 1000;

    const rawDt = validTs && prevStepTs > 0 && ts > prevStepTs ? ts - prevStepTs : effNominalMs;
    const ticks = rawDt > 250 ? 1 : Math.max(1, Math.min(12, Math.round(rawDt / effNominalMs)));
    if (validTs) prevStepTs = ts;
    ovTick += ticks;

    const force = !!(opts && opts.force);
    let due = !drawStarted || Math.floor(ovTick / effDiv) > Math.floor(ovLastDrawTick / effDiv);
    let phaseAligned = false;
    if (
      drawStarted && !force && lastDrawTs > 0 && validTs &&
      effDiv === 2 && Math.abs(effHz - 120) < 4 &&
      phase60Ts > 0 && ts > phase60Ts && (ts - phase60Ts) < 30000
    ) {
      const errOf = (tRef) => {
        const mod = (((tRef - phase60Ts) % targetMs) + targetMs) % targetMs;
        return Math.min(mod, targetMs - mod);
      };
      if (errOf(ts) <= 3.0 && errOf(lastDrawTs) >= 5.0) {
        due = true;
        phaseAligned = true;
      }
    }
    const minRefTs = lastDrawTs > 0 ? lastDrawTs : lastCompletedDrawTs;
    if (!force && minRefTs > 0 && validTs) {
      const elapsed = ts - minRefTs;
      if (cfg.rate === '60hz' && elapsed >= 0 && elapsed < targetMs * 0.78) {
        due = false;
      } else if (drawStarted && !phaseAligned && effDiv >= 2) {
        if (elapsed >= targetMs * (cfg.rate === '60hz' ? 0.78 : 0.85)) due = true;
        else if (elapsed > 0 && elapsed < targetMs * 0.65) due = false;
      }
    }

    if (!due && !force) {
      lastStepRejected = true;
      return {
        draw: false,
        fresh: false,
        ticks,
        tick: ovTick,
        gap: 0,
        div: effDiv,
        hz: effHz,
        drawHz: effHz / effDiv,
        nominalMs: effNominalMs,
        frameT,
        stepSec: 0,
        openSec: 0,
        taps: 12,
      };
    }

    const gap = drawStarted && lastDrawTs > 0 && validTs
      ? Math.max(1, Math.round((ts - lastDrawTs) / effNominalMs))
      : effDiv;
    const fresh = !drawStarted || gap > FRESH_GAP_FRAMES * effDiv;
    const policy = opts && opts.policy === 'step' ? 'step' : 'catch';
    const shutterFrames = opts && Number.isFinite(opts.shutterFrames) ? opts.shutterFrames : cfg.shutter;

    let stepSec;
    let openSec;
    if (policy === 'step') {
      stepSec = frameT;
      openSec = shutterFrames > 0 ? shutterFrames * frameT : 0;
    } else {
      const movedTicks = fresh ? effDiv : Math.max(1, gap);
      stepSec = (movedTicks * effNominalMs) / 1000;
      if (shutterFrames <= 0) openSec = 0;
      else if (fresh) openSec = shutterFrames * frameT;
      else openSec = Math.max(shutterFrames * frameT, stepSec);
    }

    ovLastDrawTick = ovTick;
    if (validTs) { lastDrawTs = ts; lastCompletedDrawTs = ts; }
    drawStarted = true;
    lastStepRejected = false;
    const taps = openSec > 1.5 * frameT ? 12 : 8;

    return {
      draw: true,
      fresh,
      ticks,
      tick: ovTick,
      gap,
      div: effDiv,
      hz: effHz,
      drawHz: effHz / effDiv,
      nominalMs: effNominalMs,
      frameT,
      stepSec,
      openSec,
      taps,
    };
  }

  const clampedBaseHz = () => Math.min(baseHz(), capHz);
  const clampedBaseDiv = () => (baseHz() > capHz ? (isNativeRate() ? 1 : Math.max(1, Math.round(capHz / 60))) : baseDiv());
  const curRate = () => {
    const live = isOverrideLive();
    const hz = live ? overrideHz : clampedBaseHz();
    const div = live ? overrideDiv : clampedBaseDiv();
    const nominalMs = 1000 / hz;
    return { live, hz, div, drawHz: hz / div, nominalMs, frameMs: div * nominalMs };
  };
  const effHz = () => curRate().hz;
  const effDiv = () => curRate().div;
  const effDrawHz = () => curRate().drawHz;
  const effNominalMs = () => curRate().nominalMs;
  const effFrameMs = () => curRate().frameMs;

  function snapshot() {
    const s = baseSnapshot ? baseSnapshot() : {
      ...baseGetConfig(),
      hz: baseHz(), drawHz: baseDrawHz(), div: baseDiv(), nominalMs: baseNominalMs(), frameMs: baseFrameMs(),
      known: typeof pacer.known === 'function' ? pacer.known() : false,
      lateRefreshes: typeof pacer.lateRefreshes === 'function' ? pacer.lateRefreshes() : 0,
    };
    const r = curRate();
    if (!r.live) return clampSnap(s);
    return { ...s, hz: r.hz, div: r.div, drawHz: r.drawHz, nominalMs: r.nominalMs, frameMs: r.frameMs };
  }

  function info() {
    const s = snapshot();
    return { ...s, every: s.div, paceHz: s.hz, fastStepUp: isOverrideLive() };
  }

  pacer.step = step;
  pacer.hz = effHz;
  pacer.div = effDiv;
  pacer.drawHz = effDrawHz;
  pacer.nominalMs = effNominalMs;
  pacer.frameMs = effFrameMs;
  pacer.snapshot = snapshot;
  pacer.info = info;
  pacer.resetCadence = () => {
    resetOverrideCadence();
    if (baseResetCadence) baseResetCadence();
  };
  pacer.wasDeferred = () => lastStepRejected;
  pacer.resetDisplayRate = () => {
    resetAll();
    if (baseResetDisplayRate) baseResetDisplayRate();
  };
  if (baseSetConfig) {
    pacer.setConfig = (next = {}) => {
      lastCompletedDrawTs = 0;
      resetOverrideCadence();
      if (next && (next.rate === 'native' || next.rate === 'full' || next.rate === '120hz' || next.rate === 'auto120' || next.rate === 'auto')) {
        clearOverride();
      }
      baseSetConfig(next);
    };
  }

  Object.defineProperty(pacer, FAST_PACER_MARK, { value: true, enumerable: false });
  return pacer;
}

function readRealNow() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__perfRealNow === 'function') {
    return globalThis.__perfRealNow();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function reportErr(err) {
  if (typeof reportError === 'function') reportError(err);
  else console.error(err);
}

/**
 * Create a coordinated draw-ahead frame loop with deterministic stage ordering,
 * `perf.js` span wrapping, post-frame slack slicing (`later`), and shared pacer lifecycle.
 */
export function createFrameLoop(initialOpts = {}) {
  let perf = initialOpts.perf || defaultPerf;
  let pacer = initialOpts.pacer ? attachFastStepUpPacer(initialOpts.pacer) : null;
  let reqFrame = initialOpts.requestFrame || defaultRequestFrame;
  let canFrame = initialOpts.cancelFrame || defaultCancelFrame;
  let hookHandover = initialOpts.onHandover || defaultOnHandover;
  let hookClock = initialOpts.onClock || defaultOnClock;
  let makeFrameEnd = initialOpts.createFrameEndClock || defaultCreateFrameEndClock;
  let now = initialOpts.now || readRealNow;
  let defaultSlackBudgetMs = Number.isFinite(initialOpts.defaultSlackBudgetMs) && initialOpts.defaultSlackBudgetMs > 0
    ? initialOpts.defaultSlackBudgetMs
    : DEFAULT_SLACK_BUDGET_MS;

  let onFrameEnd = typeof initialOpts.onFrameEnd === 'function' ? initialOpts.onFrameEnd : null;
  let onHandoverEvent = typeof initialOpts.onHandoverEvent === 'function' ? initialOpts.onHandoverEvent : null;
  let onClockEvent = typeof initialOpts.onClockEvent === 'function' ? initialOpts.onClockEvent : null;
  let beforeFrame = typeof initialOpts.beforeFrame === 'function' ? initialOpts.beforeFrame : null;
  let afterFrame = typeof initialOpts.afterFrame === 'function' ? initialOpts.afterFrame : null;

  // Ordered stage table
  let nextSeq = 0;
  let stages = [];
  const stageByName = new Map();

  // Frame loop state
  let raf = 0;
  let requested = false;
  let pendingExternalRequest = false;
  let inTick = false;
  let paused = false;
  let pausedWithPending = false;
  let frameCount = 0;
  let lastReason = '';
  let lastHandoverT = -1;
  let lastHandoverMs = NaN;
  let hooksBound = false;

  // Post-frame slack queue (runs inside frameEnd.after(), after syncMon.ended reads end time)
  let frameEnd = null;
  const slackQueue = [];
  const slackByKey = new Map();
  let slackScheduled = false;
  let slackWaitingNextFrame = false;
  let idleSlackTimer = 0;
  let anonSlackSeq = 0;
  let slackRuns = 0;
  let slackDefers = 0;

  // Shared pacer reset subscribers & visibility listener
  const pacerResetListeners = new Set();
  let unbindVisibilityFn = null;

  // Reusable per-frame context object (zero per-frame heap allocation)
  const ctx = {
    t: 0,
    pace: null,
    dtMs: 1000 / 60,
    dtSec: 1 / 60,
    frame: 0,
    reason: '',
    handoverMs: NaN,
    keepGoing: false,
    meta: null,
    plan: null,
  };
  const _perfEnd = {
    handoverMs: NaN,
    skip: undefined,
    lateKind: undefined,
    cause: undefined,
    flags: undefined,
    knobs: undefined,
    gpuTotalMs: undefined,
    scriptTotalMs: undefined,
  };

  function bindAheadHooks() {
    if (hooksBound) return;
    hooksBound = true;
    if (typeof hookHandover === 'function' && onHandoverEvent) {
      hookHandover((t, lateMs) => {
        lastHandoverT = t;
        lastHandoverMs = lateMs;
        if (onHandoverEvent) onHandoverEvent(t, lateMs);
      });
    }
    if (typeof hookClock === 'function' && onClockEvent) {
      hookClock((t, restedMs) => {
        if (onClockEvent) onClockEvent(t, restedMs);
      });
    }
  }

  function ensureFrameEnd() {
    if (!frameEnd) {
      frameEnd = makeFrameEnd((serial, at) => {
        if (onFrameEnd) onFrameEnd(serial, at);
      });
    }
    return frameEnd;
  }

  function sortStages() {
    stages.sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
  }

  /**
   * Register a named stage that runs in deterministic `(order, registrationSeq)` order.
   * When `perfSpan` is true (default), wraps the stage in `perf.startSpan`/`perf.endSpan`.
   * Set `perfSpan: false` for container stages that emit their own finer sub-spans.
   */
  function registerStage(name, fn, { order = 0, perfSpan = true, gpuFinish = null } = {}) {
    const key = String(name);
    if (typeof fn !== 'function') {
      throw new TypeError(`loop.registerStage("${key}") requires a callback function`);
    }
    const existing = stageByName.get(key);
    const spanId = perfSpan && perf ? perf.registerStage(key) : -1;
    if (existing) {
      existing.fn = fn;
      existing.order = Number.isFinite(order) ? order : 0;
      existing.perfSpan = !!perfSpan;
      existing.spanId = spanId;
      existing.gpuFinish = typeof gpuFinish === 'function' ? gpuFinish : null;
      sortStages();
      return () => unregisterStage(key);
    }
    const entry = {
      name: key,
      fn,
      order: Number.isFinite(order) ? order : 0,
      seq: nextSeq++,
      perfSpan: !!perfSpan,
      spanId,
      gpuFinish: typeof gpuFinish === 'function' ? gpuFinish : null,
    };
    stageByName.set(key, entry);
    stages.push(entry);
    sortStages();
    return () => unregisterStage(key);
  }

  function unregisterStage(name) {
    const key = String(name);
    const existing = stageByName.get(key);
    if (!existing) return false;
    stageByName.delete(key);
    stages = stages.filter((s) => s !== existing);
    return true;
  }

  function drainSlack() {
    slackScheduled = false;
    slackWaitingNextFrame = false;
    if (!slackQueue.length) return;
    const tStart = now();
    let ran = 0;
    while (slackQueue.length > 0) {
      const item = slackQueue[0];
      const limit = Number.isFinite(item.budgetMs) && item.budgetMs > 0 ? item.budgetMs : defaultSlackBudgetMs;
      const elapsed = now() - tStart;
      if (ran > 0 && elapsed >= limit) break;
      slackQueue.shift();
      slackByKey.delete(item.key);
      const remaining = Math.max(0, limit - elapsed);
      let more = false;
      try {
        more = item.fn(remaining) === true;
      } catch (err) {
        reportErr(err);
      }
      ran++;
      slackRuns++;
      if (more && !slackByKey.has(item.key)) {
        const nextItem = { key: item.key, fn: item.fn, budgetMs: item.budgetMs };
        slackByKey.set(item.key, nextItem);
        slackQueue.push(nextItem);
      }
      if (now() - tStart >= limit) break;
    }
    if (slackQueue.length > 0) {
      slackDefers++;
      if (raf) {
        // An animation frame is already pending: wait until after its handover finishes.
        slackWaitingNextFrame = true;
      } else if (!idleSlackTimer) {
        // At rest: finish remaining slices in the next macrotask turn without blocking.
        idleSlackTimer = setTimeout(() => {
          idleSlackTimer = 0;
          scheduleSlack();
        }, 0);
      }
    }
  }

  const isMultiBeatPacing = () => !!(pacer && typeof pacer.div === 'function' && pacer.div() >= 2);

  function scheduleSlack() {
    if (slackScheduled || !slackQueue.length) return;
    slackScheduled = true;
    slackWaitingNextFrame = false;
    ensureFrameEnd().after(drainSlack);
  }

  /**
   * Queue a post-frame slack slice under `key` (deduplicated by key, FIFO order),
   * executed on `frameEnd.after()` after the frame's end time is measured and while
   * `budgetMs` remains. On high-Hz paced sessions (`pacer.div() >= 2`), active-frame
   * slack is dispatched on the empty odd (`!p.draw`) beat so it never stacks onto a
   * busy draw beat's 8.33 ms handover budget. Return `true` from `fn(remainingMs)`
   * to continue in a later slice.
   */
  function later(keyOrFn, fnOrBudget, maybeBudget) {
    let key, fn, budgetMs;
    if (typeof keyOrFn === 'function') {
      key = `__anon_${++anonSlackSeq}`;
      fn = keyOrFn;
      budgetMs = fnOrBudget;
    } else {
      key = String(keyOrFn);
      fn = fnOrBudget;
      budgetMs = maybeBudget;
    }
    if (typeof fn !== 'function') return () => {};
    const b = Number.isFinite(budgetMs) && budgetMs > 0 ? budgetMs : defaultSlackBudgetMs;
    const existing = slackByKey.get(key);
    if (existing) {
      existing.fn = fn;
      existing.budgetMs = b;
    } else {
      const entry = { key, fn, budgetMs: b };
      slackByKey.set(key, entry);
      slackQueue.push(entry);
    }
    if (isMultiBeatPacing() && (inTick || raf)) {
      slackWaitingNextFrame = true;
    } else if (!slackWaitingNextFrame) {
      scheduleSlack();
    }
    return () => cancelLater(key);
  }

  function cancelLater(key) {
    const k = String(key);
    const existing = slackByKey.get(k);
    if (!existing) return false;
    slackByKey.delete(k);
    const idx = slackQueue.indexOf(existing);
    if (idx >= 0) slackQueue.splice(idx, 1);
    if (!slackQueue.length) slackWaitingNextFrame = false;
    return true;
  }

  /** Arm the end-of-frame clock for frame `serial` and flush any slack waiting for the next frame. */
  function armFrameEnd(serial) {
    ensureFrameEnd().arm(serial);
    if (slackWaitingNextFrame && slackQueue.length > 0 && !isMultiBeatPacing()) {
      scheduleSlack();
    }
  }

  function scheduleNextTick(reason) {
    if (reason) lastReason = String(reason);
    if (paused) {
      pausedWithPending = true;
      return;
    }
    requested = true;
    if (!raf && !inTick) {
      raf = reqFrame(tick);
    }
  }

  function tick(t) {
    raf = 0;
    requested = false;
    if (paused) {
      pausedWithPending = true;
      return;
    }
    inTick = true;

    let plan = null;
    try {
      plan = beforeFrame ? beforeFrame(t) : { run: true, pace: null, keepGoing: false, resetCadence: true, meta: null };
    } catch (err) {
      inTick = false;
      reportErr(err);
      return;
    }

    const deferredByPacer = !!(
      pendingExternalRequest && (
        (plan && plan.deferred) ||
        (plan && plan.pace && plan.pace.draw === false) ||
        (pacer && typeof pacer.wasDeferred === 'function' && pacer.wasDeferred())
      )
    );

    if (!plan || plan.run === false) {
      inTick = false;
      if ((plan && plan.keepGoing) || requested || deferredByPacer) {
        if (!deferredByPacer) pendingExternalRequest = requested;
        scheduleNextTick(plan && plan.keepGoing ? 'keep' : 'deferred');
      } else {
        pendingExternalRequest = false;
        if (plan && plan.resetCadence && pacer && typeof pacer.resetCadence === 'function') {
          pacer.resetCadence();
        }
      }
      if (slackQueue.length > 0 && (slackWaitingNextFrame || isMultiBeatPacing())) {
        if (!raf || (plan && plan.keepGoing && isMultiBeatPacing())) {
          scheduleSlack();
        }
      }
      return;
    }

    pendingExternalRequest = false;

    const pace = plan.pace || null;
    const dtSec = pace && Number.isFinite(pace.stepSec) && pace.stepSec > 0 ? pace.stepSec : 1 / 60;
    ctx.t = t;
    ctx.pace = pace;
    ctx.dtSec = dtSec;
    ctx.dtMs = dtSec * 1000;
    ctx.frame = frameCount;
    ctx.reason = lastReason;
    ctx.handoverMs = lastHandoverT === t ? lastHandoverMs : NaN;
    ctx.keepGoing = !!plan.keepGoing;
    ctx.meta = plan.meta || null;
    ctx.plan = plan;

    if (perf) perf.beginFrame(t, ctx.meta);

    let endInfo;
    try {
      for (let i = 0; i < stages.length; i++) {
        const st = stages[i];
        if (st.perfSpan && perf) perf.startSpan(st.spanId);
        try {
          const keep = st.fn(ctx);
          if (keep === true) ctx.keepGoing = true;
        } finally {
          if (st.perfSpan && perf) perf.endSpan(st.spanId, st.gpuFinish);
        }
      }
      if (afterFrame) {
        endInfo = afterFrame(ctx);
        if (endInfo && endInfo.keepGoing) ctx.keepGoing = true;
      }
    } finally {
      inTick = false;
      if (perf) {
        if (endInfo && typeof endInfo === 'object') {
          _perfEnd.handoverMs = endInfo.handoverMs !== undefined ? endInfo.handoverMs : ctx.handoverMs;
          _perfEnd.skip = endInfo.skip;
          _perfEnd.lateKind = endInfo.lateKind;
          _perfEnd.cause = endInfo.cause;
          _perfEnd.flags = endInfo.flags;
          _perfEnd.knobs = endInfo.knobs;
          _perfEnd.gpuTotalMs = endInfo.gpuTotalMs;
          _perfEnd.scriptTotalMs = endInfo.scriptTotalMs;
          perf.endFrame(_perfEnd);
        } else if (Number.isFinite(ctx.handoverMs)) {
          _perfEnd.handoverMs = ctx.handoverMs;
          _perfEnd.skip = _perfEnd.lateKind = _perfEnd.cause = _perfEnd.flags = _perfEnd.knobs = _perfEnd.gpuTotalMs = _perfEnd.scriptTotalMs = undefined;
          perf.endFrame(_perfEnd);
        } else {
          perf.endFrame();
        }
      }
      frameCount++;
    }

    if (ctx.keepGoing || requested) {
      scheduleNextTick('continue');
    } else if (pacer && plan.resetCadence !== false && typeof pacer.resetCadence === 'function') {
      pacer.resetCadence();
    }

    if (slackWaitingNextFrame && slackQueue.length > 0 && (!isMultiBeatPacing() || !raf)) {
      scheduleSlack();
    }
  }

  /** Request a coordinated animation frame on the draw-ahead loop. */
  function request(reason = '') {
    if (reason) lastReason = String(reason);
    if (paused) {
      pausedWithPending = true;
      return;
    }
    pendingExternalRequest = true;
    requested = true;
    if (!raf && !inTick) {
      raf = reqFrame(tick);
    }
  }

  /** Pause/resume all rAF scheduling cleanly (e.g. after unfocused idle timeout). */
  function setPaused(on) {
    const want = !!on;
    if (want === paused) return paused;
    paused = want;
    if (pacer && typeof pacer.resetCadence === 'function') pacer.resetCadence();
    if (paused) {
      if (raf) {
        canFrame(raf);
        raf = 0;
        pausedWithPending = true;
      }
      if (requested || pendingExternalRequest) {
        requested = false;
        pendingExternalRequest = false;
        pausedWithPending = true;
      }
    } else if (pausedWithPending) {
      pausedWithPending = false;
      request('resume');
    }
    return paused;
  }

  /** Configure hooks/dependencies on an existing loop instance (e.g. the shared singleton). */
  function configure(patch = {}) {
    if (patch.perf !== undefined) {
      perf = patch.perf;
      if (perf) {
        for (let i = 0; i < stages.length; i++) {
          if (stages[i].perfSpan) stages[i].spanId = perf.registerStage(stages[i].name);
        }
      }
    }
    if (patch.pacer !== undefined) pacer = patch.pacer ? attachFastStepUpPacer(patch.pacer) : null;
    if (patch.requestFrame !== undefined) reqFrame = patch.requestFrame;
    if (patch.cancelFrame !== undefined) canFrame = patch.cancelFrame;
    if (patch.onHandover !== undefined) { hookHandover = patch.onHandover; hooksBound = false; }
    if (patch.onClock !== undefined) { hookClock = patch.onClock; hooksBound = false; }
    if (patch.createFrameEndClock !== undefined) makeFrameEnd = patch.createFrameEndClock;
    if (patch.now !== undefined) now = patch.now;
    if (Number.isFinite(patch.defaultSlackBudgetMs) && patch.defaultSlackBudgetMs > 0) {
      defaultSlackBudgetMs = patch.defaultSlackBudgetMs;
    }
    if (patch.onFrameEnd !== undefined) onFrameEnd = patch.onFrameEnd;
    if (patch.onHandoverEvent !== undefined) { onHandoverEvent = patch.onHandoverEvent; hooksBound = false; }
    if (patch.onClockEvent !== undefined) { onClockEvent = patch.onClockEvent; hooksBound = false; }
    if (patch.beforeFrame !== undefined) beforeFrame = patch.beforeFrame;
    if (patch.afterFrame !== undefined) afterFrame = patch.afterFrame;
    if (onHandoverEvent || onClockEvent) bindAheadHooks();
    return api;
  }

  function setPacer(nextPacer) {
    pacer = nextPacer ? attachFastStepUpPacer(nextPacer) : null;
    return pacer;
  }

  function getPacer() {
    return pacer;
  }

  function onPacerReset(cb) {
    if (typeof cb !== 'function') return () => {};
    pacerResetListeners.add(cb);
    return () => { pacerResetListeners.delete(cb); };
  }

  /** Reset the shared pacer display rate (and notify any secondary pacers, e.g. after visibilitychange). */
  function resetPacer({ probe = 14 } = {}) {
    if (pacer) {
      if (typeof pacer.resetDisplayRate === 'function') pacer.resetDisplayRate();
      if (probe > 0 && typeof pacer.probeDisplayHz === 'function') pacer.probeDisplayHz(probe);
    }
    for (const cb of [...pacerResetListeners]) {
      try { cb({ probe, pacer }); } catch (err) { reportErr(err); }
    }
  }

  /** Bind a single coordinated `visibilitychange` listener that resets the shared pacer on tab return. */
  function bindVisibility(doc = typeof document !== 'undefined' ? document : null, { onHide = null, onShow = null, probe = 14 } = {}) {
    if (unbindVisibilityFn) { unbindVisibilityFn(); unbindVisibilityFn = null; }
    if (!doc || typeof doc.addEventListener !== 'function') return () => {};
    const handler = () => {
      if (doc.hidden) {
        if (typeof onHide === 'function') onHide();
      } else {
        resetPacer({ probe });
        if (typeof onShow === 'function') onShow();
      }
    };
    doc.addEventListener('visibilitychange', handler);
    unbindVisibilityFn = () => { doc.removeEventListener('visibilitychange', handler); };
    return unbindVisibilityFn;
  }

  /** Release timers, pending frame, visibility listener, and MessageChannel (important in Node tests). */
  function close() {
    paused = false;
    pausedWithPending = false;
    if (raf) { canFrame(raf); raf = 0; }
    requested = false;
    if (idleSlackTimer) { clearTimeout(idleSlackTimer); idleSlackTimer = 0; }
    slackQueue.length = 0;
    slackByKey.clear();
    slackScheduled = false;
    slackWaitingNextFrame = false;
    if (unbindVisibilityFn) { unbindVisibilityFn(); unbindVisibilityFn = null; }
    if (frameEnd && typeof frameEnd.close === 'function') {
      frameEnd.close();
      frameEnd = null;
    }
  }

  if (onHandoverEvent || onClockEvent) bindAheadHooks();

  const api = {
    configure,
    registerStage,
    unregisterStage,
    stageNames: () => stages.map((s) => s.name),
    request,
    later,
    cancelLater,
    armFrameEnd,
    setPacer,
    getPacer,
    onPacerReset,
    resetPacer,
    bindVisibility,
    setPaused,
    isPaused: () => paused,
    isActive: () => !paused && (!!raf || inTick),
    isInTick: () => inTick,
    lastHandover: () => ({ t: lastHandoverT, ms: lastHandoverMs }),
    stats: () => ({
      frames: frameCount,
      paused,
      stages: stages.map((s) => s.name),
      slackPending: slackQueue.length,
      slackRuns,
      slackDefers,
      active: !!raf,
      inTick,
      lastReason,
    }),
    close,
  };

  return api;
}

/** Shared default frame loop singleton (lazy: creates no MessageChannel until used). */
export const loop = createFrameLoop();

export const request = (reason) => loop.request(reason);
export const later = (keyOrFn, fnOrBudget, maybeBudget) => loop.later(keyOrFn, fnOrBudget, maybeBudget);
export const cancelLater = (key) => loop.cancelLater(key);
export const registerStage = (name, fn, opts) => loop.registerStage(name, fn, opts);
export const unregisterStage = (name) => loop.unregisterStage(name);
export const getSharedPacer = () => loop.getPacer();
export const onPacerReset = (cb) => loop.onPacerReset(cb);
