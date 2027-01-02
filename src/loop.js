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
  onPress,
  askAtOnce,
  isFrameHandoverPending,
  lastWork,
} from './ahead.js';
import { createFrameEndClock as defaultCreateFrameEndClock, defaultMaxClockHz } from './vsync.js';
import { begunLate } from './rhythm.js';
import { perf as defaultPerf, readRealNow } from './perf.js';
import { defineFlag, flag } from './flags.js';

export const DEFAULT_SLACK_BUDGET_MS = 4.0;

defineFlag('pacer.fastStepUp', true, {
  desc: 'Take the clock for a fast one after 3 beats of 100 to 144 Hz on end (60->120 Hz touch bursts) and for 60 Hz again after 24 of those',
});

/**
 * Put the pacer's quicker eye for the clock's rate on (createMotionPacer's stepUp, motion-60hz.js, says what it sees), behind
 * `flag('pacer.fastStepUp')`, with the clock's highest rate: `maxClockHz`, or the screen's own (vsync.js). The loop puts it
 * on the pacer it is given, in place, so all who share it (`page.js`, `gl3.js`, `loop.getPacer()`) see the rate in force.
 * Once on, a second call changes nothing; a pacer that createMotionPacer did not make is left as it is.
 */
export function attachFastStepUpPacer(pacer, { maxClockHz } = {}) {
  if (pacer && typeof pacer.stepUp === 'function') pacer.stepUp(() => flag('pacer.fastStepUp'), maxClockHz > 0 ? maxClockHz : defaultMaxClockHz());
  return pacer;
}

const fnOrNull = (f) => (typeof f === 'function' ? f : null);

/** Something went wrong that the page goes on from: it is said where errors are, and not swallowed. */
export function reportErr(err) {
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

  let onFrameEnd = fnOrNull(initialOpts.onFrameEnd);
  let onHandoverEvent = fnOrNull(initialOpts.onHandoverEvent);
  let onClockEvent = fnOrNull(initialOpts.onClockEvent);
  let beforeFrame = fnOrNull(initialOpts.beforeFrame);
  let afterFrame = fnOrNull(initialOpts.afterFrame);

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
  const overdue = new Map();                             // of soon(): by its key, the timer after which the next step takes a turn of its own
  let slackScheduled = false;
  let slackWaitingNextFrame = false;
  let slackDeadline = Infinity;
  let expiredSlots = 0;
  // Only time work we ran. Neither waiting for a posted task nor a GPU
  // result arriving later establishes that JavaScript was busy.
  let drawT = -1, drawStart = 0, drawEnd = 0, drainStart = 0, drainEnd = 0, toldT = -1;      // (toldT: the frame of the picture that was told of last, whoever drew it)
  let beatT = 0, beatWas = 0, beatRested = 0;            // (the newest beat of the browser's frame clock, the one before it, and how long no loop of the page had waited for the newest when it was asked for)
  const overlap = (start, end, t, until) => Math.max(0, Math.min(end, until) - Math.max(start, t));
  /** The frame of time `t` may have been another loop's: the Swirls and Draw at rest have their own, and Zip it up. Theirs are timed as this one's. */
  function takeTimes(t) { const w = lastWork(); if (w.t === t && t !== drawT) { drawT = t; drawStart = w.from; drawEnd = w.to; } }
  let idleSlackTimer = 0;
  let anonSlackSeq = 0;
  let slackRuns = 0;
  let slackDefers = 0;

  // Visibility listener
  let unbindVisibilityFn = null;

  // Reusable per-frame context object (zero per-frame heap allocation)
  const ctx = {
    t: 0,
    pace: null,
    dtMs: 1000 / 60,
    dtSec: 1 / 60,
    handoverMs: NaN,
    keepGoing: false,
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
    const isTimeOfBeginning = begunLate();
    if (typeof hookHandover === 'function' && onHandoverEvent) {
      hookHandover((t, lateMs, rafLagMs) => {
        lastHandoverT = t;
        lastHandoverMs = lateMs;
        if (!onHandoverEvent) return;
        // (since when the frame had been due. In Chrome that is its own time, however late it begins. In WebKit its time is when it began, rhythm.js, and it was due a beat after the one before it, or after the page had asked for it again)
        const due = isTimeOfBeginning && t === beatT && beatWas > 0 ? Math.min(t, beatWas + beatRested + 1000 / (pacer?.hz?.() || 60)) : t;
        // End at native entry even when the old callback is rescued
        // before the new one runs. Keep the later post-commit wait separate.
        const until = t + rafLagMs;
        if (until - due >= 1.5 && rafLagMs <= lateMs) {
          takeTimes(beatWas);
          onHandoverEvent(t, lateMs, rafLagMs,
            overlap(drawStart, drawEnd, due, until), overlap(drainStart, drainEnd, due, until));
        } else onHandoverEvent(t, lateMs, rafLagMs);
      });
    }
    if (typeof hookClock === 'function' && onClockEvent) {
      hookClock((t, restedMs) => {
        beatWas = beatT; beatT = t; beatRested = restedMs;
        if (onClockEvent) onClockEvent(t, restedMs);
      });
    }
  }

  function ensureFrameEnd() {
    if (!frameEnd) {
      frameEnd = makeFrameEnd((serial, at) => {
        if (onFrameEnd) { takeTimes(toldT); onFrameEnd(serial, at, drawT, drawStart, drawEnd); }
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
    const given = {
      fn, order: Number.isFinite(order) ? order : 0, perfSpan: !!perfSpan, spanId: perfSpan && perf ? perf.registerStage(key) : -1, gpuFinish: fnOrNull(gpuFinish),
    };
    const existing = stageByName.get(key);
    if (existing) Object.assign(existing, given);
    else {
      const entry = { name: key, seq: nextSeq++, ...given };
      stageByName.set(key, entry);
      stages.push(entry);
    }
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
    const deadline = raf ? slackDeadline : Infinity;
    const allowOne = raf && expiredSlots >= 2;
    slackDeadline = Infinity;
    if (!slackQueue.length) return;
    // A continuation belongs to a later turn. Bound the drain even when
    // a fast poll sees the same clock value and GPU fence on every call.
    const tStart = now(), queued = slackQueue.length;
    let ran = 0;
    while (ran < queued && slackQueue.length > 0) {
      const item = slackQueue[0];
      const limit = Number.isFinite(item.budgetMs) && item.budgetMs > 0 ? item.budgetMs : defaultSlackBudgetMs;
      const at = now(), elapsed = at - tStart;
      if (ran > 0 && elapsed >= limit) break;
      // The previous frame's end task can arrive after the browser has
      // already queued the next draw, even at 60 Hz with no spare beat.
      // Leave the work in the queue until that draw has had its turn.
      if (at >= deadline || (raf && isFrameHandoverPending())) {
        if (!ran && deadline !== Infinity) expiredSlots++;
        break;
      }
      expiredSlots = 0;
      slackQueue.shift();
      slackByKey.delete(item.key);
      const remaining = Math.max(0, Math.min(limit - elapsed, deadline - at));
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
      drainStart = tStart;
      drainEnd = now();
      if (allowOne || drainEnd - tStart >= limit) break;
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
  const restPacer = () => { if (pacer && typeof pacer.resetCadence === 'function') pacer.resetCadence(); };

  function scheduleSlack(spareBeat) {
    if (slackScheduled || !slackQueue.length) return;
    const period = Number.isFinite(spareBeat) && typeof pacer?.nominalMs === 'function' ? pacer.nominalMs() : 0;
    slackDeadline = period > 0 ? spareBeat + period - 1 : Infinity;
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

  /**
   * As later(), for what a timer calls for: while pictures are being drawn it waits for the end of the next one, when the one
   * after it is furthest off, and a second at most (soon(), below). Where a timer's work ran at once it came at any moment of a
   * frame (23 Dec 2026); by later() alone the telemetry's report never came while pictures were late on a screen of 120 Hz. What
   * a hand asks for goes by later(), and is not put off.
   */
  function afterPicture(key, fn, budgetMs) {
    if (raf && !slackScheduled) slackWaitingNextFrame = true;
    return soon(key, fn, 1000, budgetMs);
  }

  /**
   * As later(), for what has to come although the pictures leave no time over: a step that has had no turn for `withinMs`
   * takes one of its own, and the next one that it asks for (by answering true) waits as long at most. On a screen of 120 Hz a
   * turn is a beat without a picture, and where one picture in sixteen comes a beat late there are none: a picture drawn the
   * slow way for want of this very work would have stayed slow for as long as it moved (24 Dec 2026). `ownMs`: how long a turn of its
   * own may be, where that is not as long as the others: it may cost a picture however short it is, and many short ones cost many.
   */
  function soon(key, fn, withinMs = 50, budgetMs, ownMs) {
    const k = String(key);
    const turn = (remainingMs) => {
      notOverdue(k);
      if (fn(remainingMs) !== true) return false;
      wait();
      return true;
    };
    const ownTurn = () => {
      let more = false;
      const from = now();
      try { more = turn(ownMs || budgetMs || defaultSlackBudgetMs); } catch (err) { reportErr(err); }
      drainStart = from; drainEnd = now();      // (a frame that waits for this has waited for the queue)
      if (!more && slackByKey.get(k)?.fn === turn) cancelLater(k);
    };
    const wait = () => { notOverdue(k); overdue.set(k, setTimeout(ownTurn, withinMs)); };
    wait();
    return later(k, turn, budgetMs);
  }
  const notOverdue = (k) => { clearTimeout(overdue.get(k)); overdue.delete(k); };

  /**
   * As later(), for what one sees change again and again while pictures move (the line at the top): it is done with the next picture, in the same task as the last of it, and goes over to the screen with it. later() has its turn in the beat without a picture, and there
   * such a change is a frame of its own to the browser, in which nothing is new but that, and it goes to macOS as one (Chrome's own trace on the mini: 17 paintings of 17). On his laptop, on a panel of 120 Hz, macOS then kept the next picture back for a refresh. The line told
   * of that loss, in red, was painted anew for the count, for the rate, for the color and once more as they went back, and so it went on by itself: from 01:28 to 01:39 on Fri 1 Jan 2027 some 1,270 pictures came a refresh late. Of those whose times were kept one by one nearly all stand nine or ten
   * pictures apart or a multiple of that, which is how often the line was painted. (That this was what cost them is read off those times. His screen has to show it.)
   * The picture may be drawn by another loop than this one, which then rests: the Swirls and Draw at rest have their own, and Zip it up. Each tells of its pictures by armFrameEnd.
   */
  const beside = new Map(), COMING_MS = 50;
  let besideTimer = 0, toldAt = -Infinity;      // (toldAt: when a picture was last told of, whoever drew it)
  const areComing = () => inTick || !!raf || now() - toldAt < COMING_MS;
  function withPicture(key, fn) {
    const k = String(key);
    if (typeof fn !== 'function') return () => {};
    if (!isMultiBeatPacing() || !areComing()) { notBeside(k); return later(k, fn); }
    if (slackByKey.has(k)) cancelLater(k);      // (asked for before the clock went up)
    beside.set(k, fn);
    // (where no picture comes any more)
    if (!besideTimer) besideTimer = setTimeout(layBeside, 250);
    return () => cancelLater(k);
  }
  const letBeside = () => { clearTimeout(besideTimer); besideTimer = 0; };
  function notBeside(k) { const waited = beside.delete(k); if (waited && !beside.size) letBeside(); return waited; }
  function layBeside() {
    if (!beside.size) return;
    const all = [...beside.values()];
    beside.clear(); letBeside();
    for (const fn of all) { try { fn(0); } catch (err) { reportErr(err); } }
  }

  function cancelLater(key) {
    const k = String(key);
    notOverdue(k);
    const waited = notBeside(k), existing = slackByKey.get(k);
    if (!existing) return waited;
    slackByKey.delete(k);
    const idx = slackQueue.indexOf(existing);
    if (idx >= 0) slackQueue.splice(idx, 1);
    if (!slackQueue.length) {
      slackWaitingNextFrame = false;
      expiredSlots = 0;
    }
    return true;
  }

  /** A picture is told of, as the last of its drawing: arm the end-of-frame clock for frame `serial`, of time `t`, do what goes over with it, and flush any slack waiting for the next frame. */
  function armFrameEnd(serial, t) {
    ensureFrameEnd().arm(serial);
    toldAt = now(); toldT = t;
    if (!inTick) layBeside();      // (this loop's own pictures: at the end of tick)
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
      // At 120 Hz the beat after a picture normally only advances the
      // pacer. Don't depend on its post-commit task to book the draw beat.
      raf = reqFrame(tick, reason === 'continue' && isMultiBeatPacing());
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
    const startedAt = now();

    let plan = null;
    try {
      plan = beforeFrame ? beforeFrame(t) : { run: true, pace: null, keepGoing: false, resetCadence: true, meta: null };
    } catch (err) {
      inTick = false;
      reportErr(err);
      return;
    }

    const deferredByPacer = !!(
      pendingExternalRequest && pacer && typeof pacer.wasDeferred === 'function' && pacer.wasDeferred()
    );

    if (!plan || plan.run === false) {
      inTick = false;
      if ((plan && plan.keepGoing) || requested || deferredByPacer) {
        if (!deferredByPacer) pendingExternalRequest = requested;
        scheduleNextTick(plan && plan.keepGoing ? 'keep' : 'deferred');
      } else {
        pendingExternalRequest = false;
        if (plan && plan.resetCadence) restPacer();
      }
      if (slackQueue.length > 0 && (slackWaitingNextFrame || isMultiBeatPacing())) {
        const paced = isMultiBeatPacing();
        if (!raf || !paced || plan?.keepGoing) {
          scheduleSlack(raf && paced ? t : undefined);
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
    ctx.handoverMs = lastHandoverT === t ? lastHandoverMs : NaN;
    ctx.keepGoing = !!plan.keepGoing;

    if (perf) perf.beginFrame(t, plan.meta || null);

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
      drawT = t;
      drawStart = startedAt;
      drawEnd = now();
    }

    if (ctx.keepGoing || requested) {
      scheduleNextTick('continue');
    } else if (plan.resetCadence !== false) restPacer();
    layBeside();      // (once it is known whether another picture follows: the line has the last count at the end of a motion)

    // If we turned away two spare slots, make progress on a pending rebuild
    // after the draw. Never force work onto continuous drawing with no
    // spare callbacks (slow Play has its own meter-only fallback): what
    // has to come all the same goes by soon().
    if (slackWaitingNextFrame && slackQueue.length > 0 && (!isMultiBeatPacing() || !raf || expiredSlots >= 2)) {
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
    restPacer();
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
    onPress(fingerTurned);
    return pacer;
  }

  /**
   * A press or a lift, and on Android the browser's clock turns with it (motion-60hz.js, A FINGER'S BEAT). A finger that comes down on a
   * picture brings a frame at every refresh from then on, and there is nothing to say yet. As it lifts that row ends, and the picture just
   * drawn goes on its way with the next frame: that is asked for now, or it comes a refresh late.
   */
  function fingerTurned(ev) {
    const comes = ev.type === 'pointerdown', lifts = /^pointer(?:up|cancel)$/.test(ev.type);
    if (comes && ev.target?.localName === 'canvas') return;
    if (pacer?.fingerTurned?.(comes) && lifts && isMultiBeatPacing()) askAtOnce();
  }

  function getPacer() {
    return pacer;
  }

  /** Reset the shared pacer display rate (e.g. after visibilitychange). */
  function resetPacer({ probe = 14 } = {}) {
    if (pacer) {
      if (typeof pacer.resetDisplayRate === 'function') pacer.resetDisplayRate();
      if (probe > 0 && typeof pacer.probeDisplayHz === 'function') pacer.probeDisplayHz(probe);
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
    beside.clear(); letBeside(); toldAt = -Infinity;
    paused = false;
    pausedWithPending = false;
    if (raf) { canFrame(raf); raf = 0; }
    requested = false;
    if (idleSlackTimer) { clearTimeout(idleSlackTimer); idleSlackTimer = 0; }
    slackQueue.length = 0;
    slackByKey.clear();
    for (const k of [...overdue.keys()]) notOverdue(k);
    expiredSlots = 0;
    slackDeadline = Infinity;
    drawT = -1;
    drawStart = drawEnd = drainStart = drainEnd = 0;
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
    soon,
    afterPicture,
    withPicture,
    cancelLater,
    armFrameEnd,
    setPacer,
    getPacer,
    resetPacer,
    bindVisibility,
    setPaused,
    isPaused: () => paused,
    isActive: () => !paused && (!!raf || inTick),
    isInTick: () => inTick,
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
export const afterPicture = (key, fn, budgetMs) => loop.afterPicture(key, fn, budgetMs);
export const soon = (key, fn, withinMs, budgetMs, ownMs) => loop.soon(key, fn, withinMs, budgetMs, ownMs);
export const withPicture = (key, fn) => loop.withPicture(key, fn);
export const cancelLater = (key) => loop.cancelLater(key);
/**
 * Whether the browser's frame of time `t` is a picture's turn, by the page's one pacer: for all that draws beside the
 * page's own loop (Unfold, Zip it up and the stage under them, the Clocks at rest). Each had a rule of its own until Sat
 * 12 Dec 2026, 13.0 ms after its last picture, or none: on a screen of 120 Hz Zip it up drew 120 pictures a second, and
 * Unfold's sheet and the figure under it changed by turns, one in each refresh. Now they draw in the same frames.
 */
export const pictureDue = (t) => { const pacer = loop.getPacer(); return !pacer || typeof pacer.step !== 'function' || pacer.step(t).draw; };
