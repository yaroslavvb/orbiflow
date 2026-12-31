// shader-compile.js — Non-blocking asynchronous WebGL2 shader compilation and global progress tracking.
//
// Uses KHR_parallel_shader_compile (COMPLETION_STATUS_KHR) when available so heavy driver compilation
// (such as D3D11 FXC on Windows) runs on background threads while the browser UI stays fully responsive.
// Falls back to time-sliced macrotask yielding when the extension is absent so the main thread never locks.

import { nowMs } from './browser.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, isLinked } from './gl-utils.js';
import { isAtFirstDraw, turnsOf } from './first-draw.js';
import { theLinks } from './card-programs.js';

const LONGEST = 3;
/**
 * In which order the programs of a list are begun: as they stand there. `asTrial`: the longest first and the shortest behind it, by which a card
 * shows whether it links them side by side (card-programs.js, hasRoom). `isAwaited`: a picture waits for all of them, and they are given to it a few at a time (hasHand): the longest first, for they are the last to be through.
 */
function beginOrder(list, asTrial, isAwaited) {
  const order = list.map((_, i) => i), sizeOf = (i) => (Array.isArray(list[i]) ? list[i][0].length + list[i][1].length : 0);
  if (!asTrial && !isAwaited) return order;
  const bySize = [...order].sort((a, b) => sizeOf(b) - sizeOf(a)), first = new Set(asTrial ? [bySize[0], bySize.at(-1)] : bySize.slice(0, LONGEST));
  return [...first, ...order.filter((i) => !first.has(i))];
}

function getParallelExt(gl) {
  if (!gl || typeof gl.getExtension !== 'function') return null;
  try {
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    return (ext && typeof ext.COMPLETION_STATUS_KHR === 'number') ? ext : null;
  } catch {
    return null;
  }
}

function isGlLost(gl) {
  return !gl || (typeof gl.isContextLost === 'function' && gl.isContextLost());
}

/** Call a function of the caller's, where there is one: what it throws is not this module's. */
function tell(fn, ...args) {
  if (typeof fn !== 'function') return;
  try { fn(...args); } catch { /* ignore */ }
}

function safeDeleteProgram(gl, progObj) {
  if (!gl || !progObj) return;
  const p = progObj.prog || progObj;
  if (p && typeof gl.deleteProgram === 'function') {
    try { gl.deleteProgram(p); } catch { /* ignore */ }
  }
}

/**
 * Create an independent shader compilation coordinator that schedules non-blocking
 * async program batches and aggregates live progress across all active WebGL contexts.
 */
export function createShaderCompileManager({
  schedule = (fn, ms) => setTimeout(fn, ms),
  clearSchedule = (id) => clearTimeout(id),
  now = nowMs,
} = {}) {
  let nextJobId = 1;
  const activeJobs = new Map();
  const listeners = new Set();
  const idleWaiters = [];

  // Session counters stay monotonic while overlapping jobs run so the progress bar never jumps backward.
  // (a quiet job is in none of them: what is made ahead of any picture is nobody's to wait for, and the bar says nothing of it)
  let sessionActive = false;
  let sessionTotal = 0;
  let sessionDone = 0;
  let sessionFailed = 0;
  let sessionStartedAt = 0;
  let lastLabel = 'Compiling shaders';

  function pickLabel() {
    let best = null;
    for (const j of activeJobs.values()) {
      if (j.quiet) continue;
      if (!best || j.priority > best.priority || (j.priority === best.priority && j.id < best.id)) {
        best = j;
      }
    }
    if (best && best.label) lastLabel = best.label;
    return best ? best.label : lastLabel;
  }

  function getState() {
    const active = activeJobs.size > 0, quiet = active && !sessionActive;
    const total = sessionTotal;
    const done = Math.min(total, sessionDone);
    const failed = sessionFailed;
    const percent = total > 0 ? Math.min(100, Math.round((done * 100) / total)) : (active ? 0 : 100);
    const label = pickLabel();
    const elapsedMs = sessionStartedAt > 0 ? Math.max(0, now() - sessionStartedAt) : 0;
    const jobs = [];
    for (const j of activeJobs.values()) {
      jobs.push({
        id: j.id,
        label: j.label,
        total: j.total,
        done: j.done,
        failed: j.failed,
        priority: j.priority,
        quiet: j.quiet,
      });
    }
    return { active, quiet, total, done, failed, percent, label, startedAt: sessionStartedAt, elapsedMs, jobs };
  }

  function notify() {
    const snap = getState();
    for (const fn of listeners) tell(fn, snap);
    if (!snap.active && idleWaiters.length) {
      const waiters = idleWaiters.splice(0, idleWaiters.length);
      for (const resolve of waiters) resolve(snap);
    }
  }

  function startSessionIfNeeded(label) {
    if (!sessionActive) {
      sessionActive = true;
      sessionTotal = 0;
      sessionDone = 0;
      sessionFailed = 0;
      sessionStartedAt = now();
      if (label) lastLabel = label;
    }
  }

  function endJobIfEmpty() {
    for (const j of activeJobs.values()) if (!j.quiet) return;
    sessionActive = false;
  }

  function subscribe(fn, { immediate = false } = {}) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    if (immediate) tell(fn, getState());
    return () => { listeners.delete(fn); };
  }

  /** Whether any program is being made, or made ready by its first draw: a question to the card waits until it is through. */
  const isActive = () => activeJobs.size > 0;

  function whenIdle() {
    if (activeJobs.size === 0) return Promise.resolve(getState());
    return new Promise((resolve) => { idleWaiters.push(resolve); });
  }

  /**
   * Track a custom multi-step GPU compilation or warmup task in the shared progress state. `quiet`: whenIdle() waits for
   * it as for any other, and the progress bar is not told (shader-progress-ui.js, firstBusy).
   */
  function beginTask(label = 'Compiling shaders', total = 1, { priority = 1, quiet = false } = {}) {
    const count = Math.max(1, Math.round(Number(total) || 1));
    const id = nextJobId++;
    if (!quiet) startSessionIfNeeded(label);
    const job = { id, label: String(label || 'Compiling shaders'), total: count, done: 0, failed: 0, priority, quiet: !!quiet };
    activeJobs.set(id, job);
    if (!quiet) sessionTotal += count;
    let closed = false;
    notify();

    const finishInternal = (markFailed = false, cancelled = false) => {
      if (closed) return;
      closed = true;
      const rem = Math.max(0, job.total - job.done);
      if (cancelled) {
        if (!quiet) sessionTotal = Math.max(sessionDone, sessionTotal - rem);
      } else {
        job.done = job.total;
        if (!quiet) sessionDone += rem;
        if (markFailed) {
          job.failed += Math.max(1, rem);
          if (!quiet) sessionFailed += Math.max(1, rem);
        }
      }
      activeJobs.delete(id);
      endJobIfEmpty();
      notify();
    };

    const advanceBy = (n, failed) => {
      if (closed) return;
      const step = Math.max(0, Math.min(job.total - job.done, Math.round(Number(n) || 0)));
      if (!step) return;
      job.done += step;
      if (!quiet) sessionDone += step;
      if (failed) {
        job.failed += step;
        if (!quiet) sessionFailed += step;
      }
      notify();
    };

    return {
      id,
      advance(n = 1) { advanceBy(n, false); },
      failItem(n = 1) { advanceBy(n, true); },
      setLabel(nextLabel) {
        if (closed || !nextLabel) return;
        job.label = String(nextLabel);
        notify();
      },
      finish() { finishInternal(false, false); },
      fail() { finishInternal(true, false); },
      cancel() { finishInternal(false, true); },
      isClosed: () => closed,
    };
  }

  /**
   * Compile and link a batch of `[vsSrc, fsSrc, uboOpts]` program specs asynchronously
   * without blocking the browser UI thread.
   * `firstDraws(idx, program)`: the draws by which the driver builds what the idx-th program draws with, as first-draw.js
   * takes them (its turnsOf). They are made while the others still link, and the batch is done when the card is through with all of
   * its own. `patient`: no picture waits for them, or another painter draws it meanwhile: a card that links in its line is given them one at
   * a time (card-programs.js, hasRoom). `atOnce()`: the first picture of a canvas waits for them. There is none yet that a question would hold up, and it is asked behind what an earlier visit made as well: to hear by a fence that the card is through with that takes
   * two pictures more on a phone, and the first picture of a figure that wears the Jets came so much later (Wed 30 Dec 2026). `isInFront`: they are for what stands in front (compileAside, want), and a card that links beside its line is given them at once (card-programs.js, hasHand).
   */
  function compileBatchAsync(gl, specs, {
    label = 'Compiling shaders',
    priority = 1,
    quiet = false,
    patient = quiet,
    stageSliceMs = 4,
    finalizeSliceMs = 6,
    pollIntervalMs = 16,
    allowItemError = false,
    isCancelled = null,
    firstDraws = null,
    atOnce = () => false,
    isInFront = false,
    onItem = null,
    onDone = null,
    onError = null,
    onCancel = null,
  } = {}) {
    const list = Array.isArray(specs) ? specs : [];
    if (list.length === 0) {
      if (typeof onDone === 'function') onDone([], []);
      return {
        cancel() {},
        isCancelled: () => false,
        promise: Promise.resolve({ cancelled: false, results: [], errors: [] }),
      };
    }

    const parallelExt = getParallelExt(gl);
    const hasParallel = Boolean(parallelExt);
    const task = beginTask(label, list.length, { priority, quiet });
    const results = new Array(list.length).fill(null);
    const errors = new Array(list.length).fill(null);
    const staged = [];
    const order = beginOrder(list, patient && !theLinks.isBeside(), !quiet && theLinks.worksBeside());
    let stageIdx = 0;                          // (so many of them are begun)
    let timerId = 0;
    let finished = false;
    let cancelled = false;
    let resolvePromise = null;
    const promise = new Promise((resolve) => { resolvePromise = resolve; });
    const turns = firstDraws ? turnsOf(gl) : null;
    let owed = 0;                              // (first draws of this batch that the card has not been given)

    function clearTimer() {
      if (timerId) {
        clearSchedule(timerId);
        timerId = 0;
      }
    }

    /** A program that linked: it is done when it has been drawn with, where it is to be. */
    function take(idx, compiled) {
      results[idx] = compiled;
      const draws = turns ? firstDraws(idx, compiled) : [], end = draws.length - 1;
      owed += draws.length;
      draws.forEach(({ draw, ...one }, i) => turns.add({
        ...one,
        draw() {
          if (finished) return false;
          owed -= 1;
          try { return draw(); } finally { if (i === end) task.advance(1); }
        },
      }));
      if (end < 0) task.advance(1);
      if (typeof onItem === 'function') onItem(idx, compiled, null);
    }

    /**
     * Whether the card is still at the first draws, or they are held: the batch comes back in a moment, which the browser has for its own
     * pictures. (Of those that are held the progress bar says no more, and nobody waits for them: a Surface may play for an hour.)
     */
    function drawing() {
      if (!turns) return false;
      // (what the card has linked for another picture that waits is taken before it is given more first draws. They follow one another without a gap: beside the Jets' the figure of a link that opens on the Surface
      //  came 1.7 s later than it could, on a card that links in its line. And beside its line what is still to be begun for such a picture is given to it in that gap: hasRoom)
      if (!isAtFirstDraw() && [...activeJobs.values()].some((job) => job.id !== task.id && (job.hasLinked?.() || job.isToBegin?.()))) { scheduleNext(2); return true; }
      if (!turns.busy()) return false;
      const held = turns.isHeld();
      if (held) task.finish();
      scheduleNext(held ? 50 : 4);
      return true;
    }

    /** Every program is there, and the card is through with the first draws of them all. (Those that nobody waits for may still be to come.) */
    const allDrawn = () => !staged.length && stageIdx >= list.length && !owed && (!turns || turns.isThrough());
    // (what the card has linked for a picture that waits, and what is done and nobody was told of yet, comes before the next that nobody waits for: hasRoom)
    Object.assign(activeJobs.get(task.id), { isDue: () => (!patient && staged.length > 0) || allDrawn(), hasLinked: () => !patient && staged.some(({ st }) => isLinked(gl, st)), isToBegin: () => !quiet && stageIdx < list.length && theLinks.worksBeside() && hasRoom() });

    /** The card is at a first draw, whichever context's: a question would wait there with the page. (As it would behind a link: isLinked.) */
    function cardAway() {
      if (!isAtFirstDraw(undefined, atOnce())) return false;
      scheduleNext(4);
      return true;
    }

    function cleanupAll(deleteFinalized = true) {
      if (staged.length) {
        cleanupStagedPrograms(gl, staged.map((it) => it.st));
        staged.length = 0;
      }
      if (deleteFinalized && !isGlLost(gl)) {
        for (let i = 0; i < results.length; i++) {
          if (results[i]) {
            safeDeleteProgram(gl, results[i]);
            results[i] = null;
          }
        }
      }
    }

    function abortCancelled() {
      if (finished) return;
      finished = true;
      cancelled = true;
      clearTimer();
      cleanupAll(true);
      task.cancel();
      tell(onCancel);
      resolvePromise({ cancelled: true, results: [], errors: [] });
    }

    function abortError(err) {
      if (finished) return;
      finished = true;
      clearTimer();
      cleanupAll(true);
      task.fail();
      tell(onError, err);
      resolvePromise({ cancelled: false, error: err, results: [], errors });
    }

    function completeAll() {
      if (finished) return;
      finished = true;
      clearTimer();
      // onDone may queue a follow-up warm-up. Keep the batch active
      // through that handoff so whenIdle() never observes a false gap.
      try { onDone?.(results, errors); } catch (err) { tell(onError, err); }
      task.finish();
      resolvePromise({ cancelled: false, results, errors });
    }

    function checkAborted() {
      if (finished) return true;
      if (isGlLost(gl) || (typeof isCancelled === 'function' && isCancelled())) {
        abortCancelled();
        return true;
      }
      return false;
    }

    function scheduleNext(ms) {
      if (finished) return;
      clearTimer();
      timerId = schedule(tick, ms);
    }

    function handleItemFailure(idx, st, err) {
      if (st) cleanupStagedPrograms(gl, [st]);
      errors[idx] = err;
      results[idx] = null;
      if (allowItemError) {
        task.failItem(1);
        tell(onItem, idx, null, err);
        return true;
      }
      abortError(err);
      return false;
    }

    /**
     * May the next be begun now? (Not while another batch is due that the card has linked in its line: with one more begun there it would wait for that too.) Beside its line it has a few at a time, or its first draws would wait for all of them (hasHand); what was begun before
     * this batch is at the card already.
     */
    function hasRoom() {
      const spec = list[order[stageIdx]], [vs = '', fs = ''] = Array.isArray(spec) ? spec : [];
      if (theLinks.worksBeside()) return !!spec?.st || (!isAtFirstDraw() && theLinks.hasHand(gl, vs, fs, !quiet, isInFront));      // (at a first draw it would hear of the next one behind that, and so would whoever asks how many it has)
      return !patient || (theLinks.hasRoom(vs, fs) && ![...activeJobs.values()].some((job) => job.isDue?.()));
    }

    /** Where all of it is there, whoever began it is told. He asks the card about his programs then: not while it links another's in its line. */
    function ended() {
      if (!allDrawn()) return false;
      if (theLinks.isInLine()) scheduleNext(4); else completeAll();
      return true;
    }

    function stageSlice() {
      const t0 = now();
      while (stageIdx < list.length && hasRoom()) {
        if (checkAborted()) return false;
        const idx = order[stageIdx++];
        try {
          staged.push({ idx, st: stageProgramSpec(gl, list[idx]) });
        } catch (err) {
          if (!handleItemFailure(idx, null, err)) return false;
        }
        if (stageIdx < list.length && now() - t0 >= stageSliceMs) {
          return true;
        }
      }
      return true;
    }

    function tick() {
      timerId = 0;
      if (checkAborted()) return;

      if (hasParallel) {
        // Phase 1: submit shader compiles/links to the driver's parallel worker pool in short slices.
        if (stageIdx < list.length) {
          if (!stageSlice()) return;
          if (stageIdx < list.length && hasRoom()) {
            scheduleNext(0);
            return;
          }
        }

        if (ended()) return;
        if (cardAway()) return;

        // Phase 2: finalize only the programs that the card is through with (isLinked: zero blocking). All of those, and then the
        // card's next first draws: a card that knows the programs has them all linked at once, and where it was given a few first draws
        // between every few questions the second visit's picture came 270 ms later than before (Thu 24 Dec 2026).
        const tFin = now();
        let anyReady = false;
        let i = 0;
        while (i < staged.length) {
          if (checkAborted()) return;
          const entry = staged[i];
          let readyNow;
          try {
            readyNow = isLinked(gl, entry.st, atOnce());
          } catch (err) {
            staged.splice(i, 1);
            if (!handleItemFailure(entry.idx, entry.st, err)) return;
            continue;
          }
          // (its context went and came back between two looks: nothing of this batch is there any more. Asked for on and on it kept the page from every program that nobody waits for)
          if (readyNow === null) { abortCancelled(); return; }
          if (!readyNow) {
            i++;
            continue;
          }
          staged.splice(i, 1);
          anyReady = true;
          try {
            take(entry.idx, finalizeStagedProgram(gl, entry.st));
          } catch (err) {
            if (!handleItemFailure(entry.idx, entry.st, err)) return;
          }
          if (staged.length > 0 && now() - tFin >= finalizeSliceMs) {
            scheduleNext(0);
            return;
          }
        }

        // (beside the card's line a hand that has come free has the next one before the card is given a first draw, behind which it would only come to it; and where a picture waits for them the free hand is looked for sooner)
        const comesBeside = stageIdx < list.length && theLinks.worksBeside();
        if (comesBeside && !stageSlice()) return;
        if (ended()) return;
        if (drawing()) return;
        if (staged.length || stageIdx < list.length) scheduleNext(anyReady ? 0 : comesBeside && !quiet ? 4 : pollIntervalMs);
        else completeAll();
        return;
      }

      // Fallback when KHR_parallel_shader_compile is unavailable: compile one program per macrotask
      // (or a short time slice for tiny shaders) so the browser paints progress and processes input.
      if (allDrawn()) { completeAll(); return; }
      if (cardAway()) return;
      const t0 = now();
      while (stageIdx < list.length) {
        if (checkAborted()) return;
        const idx = stageIdx++;
        let st = null;
        try {
          st = stageProgramSpec(gl, list[idx]);
          take(idx, finalizeStagedProgram(gl, st));
        } catch (err) {
          if (!handleItemFailure(idx, st, err)) return;
        }
        const elapsed = now() - t0;
        if (stageIdx < list.length) {
          // Always yield after a noticeable compile so the progress bar paints and UI stays responsive.
          if (elapsed >= finalizeSliceMs) {
            scheduleNext(elapsed >= 12 ? 16 : 0);
            return;
          }
        }
      }
      if (allDrawn() || !drawing()) completeAll();
    }

    // Start staging immediately when parallel compile is available (submit is ~0.1 ms so GPU worker threads
    // begin right away), then poll/finalize asynchronously so the caller always receives the handle first
    // and the browser never blocks. Without parallel compile, yield first so the progress bar paints.
    if (hasParallel) {
      if (stageSlice() && !finished) scheduleNext(0);
    } else {
      scheduleNext(0);
    }

    return {
      cancel() { abortCancelled(); },
      isCancelled: () => cancelled,
      promise,
    };
  }

  /**
   * Programs that are made before anybody waits for them, a little in each turn of the page's spare time (loop.js, afterPicture).
   *   begin(free)  one more of them is begun; false once all of them are, and while the card has as many beside its line as it may (card-programs.js, isFull). A card that links in its line holds every picture meanwhile, and
   *               is given there only what takes it no longer than one (mayBeAhead). `free`: nobody would see that, or
   *               somebody is about to need them: any.
   *   linking()   is one of them still being linked?
   *   finish()    one more is finished, which is to wait until none is being linked; false when there is nothing left to do.
   *   want()      somebody waits: what is left is made as fast as it can be beside the page's own work, and told of in the bar
   *               (compileBatchAsync). true once they are made.
   *   isBegun()   all of them are, or were.
   * onReady(programs, errors) is told once, when they are. Of a program that is being linked the driver is asked only whether it
   * is through: any other question waits in the browser's card process behind all that has been begun there, and the page's
   * pictures wait behind it. Where the browser cannot say that one is linked (Firefox), none is finished before it is wanted.
   */
  function compileAside(gl, specs, { onReady, ...opts } = {}) {
    const ext = getParallelExt(gl), items = specs.map((spec) => ({ spec, st: null, isBegun: false, isMade: false, made: null, error: null }));
    let asked = false, over = false;
    const end = () => { over = true; onReady(items.map((it) => it.made), items.map((it) => it.error)); };
    const rests = () => over || asked || isGlLost(gl);
    const put = (it, made, error) => { Object.assign(it, { isMade: true, made, error }); };
    function begin(free = true) {
      const it = rests() ? null : items.find(({ isBegun, spec }) => !isBegun && (free || !ext || theLinks.mayBeAhead(spec[0], spec[1])));
      if (!it || theLinks.isFull()) return false;
      it.isBegun = true;
      try { it.st = stageProgramSpec(gl, it.spec); } catch (err) { it.error = err; }
      gl.flush?.();                            // (the card's process has it now, and not all of them at the next question)
      return true;
    }
    const isUnmade = (it) => it.isBegun && !it.isMade;
    const linking = () => !rests() && !!ext && items.some((it) => isUnmade(it) && it.st && !isLinked(gl, it.st));
    function finish() {
      const it = rests() || !ext ? null : items.find(isUnmade);
      if (!it) return false;
      try { put(it, it.st && finalizeStagedProgram(gl, it.st), it.error); } catch (err) {
        cleanupStagedPrograms(gl, [it.st]);
        put(it, null, err);
      }
      if (items.every(({ isMade }) => isMade)) end();
      return true;
    }
    function want() {
      if (over || asked) return over;
      asked = true;
      const left = items.filter((it) => !it.isMade);
      compileBatchAsync(gl, left.map(({ spec, st }) => (st ? { st } : spec)), {
        ...opts,
        isInFront: true,
        allowItemError: true,
        onDone(list, errs) { left.forEach((it, i) => put(it, list[i], errs[i])); end(); },
      });
      return over;
    }
    return { begin, linking, finish, want, isBegun: () => rests() || items.every((it) => it.isBegun), isThere: () => over };
  }

  /**
   * Run an array of small synchronous warmup callbacks across macrotask slices so PSO warmup
   * draws never lock the main thread.
   */
  function runSlicedAsync(steps, {
    label = '',
    priority = 0,
    sliceMs = 6,
    isCancelled = null,
    onDone = null,
    onCancel = null,
  } = {}) {
    const list = Array.isArray(steps) ? steps : [];
    if (list.length === 0) {
      if (typeof onDone === 'function') onDone();
      return { cancel() {}, promise: Promise.resolve({ cancelled: false }) };
    }
    const task = label ? beginTask(label, list.length, { priority }) : null;
    let idx = 0;
    let timerId = 0;
    let finished = false;
    let resolvePromise = null;
    const promise = new Promise((resolve) => { resolvePromise = resolve; });

    function cancel() {
      if (finished) return;
      finished = true;
      if (timerId) { clearSchedule(timerId); timerId = 0; }
      if (task) task.cancel();
      tell(onCancel);
      resolvePromise({ cancelled: true });
    }

    function tick() {
      timerId = 0;
      if (finished) return;
      const t0 = now();
      while (idx < list.length) {
        if (finished || (typeof isCancelled === 'function' && isCancelled())) { cancel(); return; }
        try { list[idx](); } catch { /* ignore individual warmup failures */ }
        idx++;
        if (task) task.advance(1);
        if (idx < list.length && now() - t0 >= sliceMs) {
          timerId = schedule(tick, 0);
          return;
        }
      }
      finished = true;
      if (task) task.finish();
      tell(onDone);
      resolvePromise({ cancelled: false });
    }

    timerId = schedule(tick, 0);
    return { cancel, promise };
  }

  return {
    getState,
    subscribe,
    isActive,
    whenIdle,
    beginTask,
    compileBatchAsync,
    compileAside,
    runSlicedAsync,
  };
}

export const shaderCompile = createShaderCompileManager();
