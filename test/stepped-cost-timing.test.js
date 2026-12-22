import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  STEPPED_METRIC_VERSION,
  STEPPED_MEASUREMENT_MODE,
  installSteppedClock,
  summarizeSteppedRun,
  startHtmlServer,
} from '../tools/perf/stepped-cost.mjs';
import { createFrameEndClock } from '../src/vsync.js';
import { createPerf } from '../src/perf.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';

let aheadImportSeq = 0;
async function importFreshAhead() {
  return import(`../src/ahead.js?t1_case=${++aheadImportSeq}_${Date.now()}`);
}

/**
 * Deterministic in-memory browser-like environment with a fake wall clock (`burn(ms)`),
 * a controllable FIFO task queue, fake `window` event listeners, fake `document.timeline`,
 * and configurable `scheduler.postTask` / `MessageChannel` transports (including nested
 * `postTask` implemented over `MessageChannel`).
 */
async function withFakeSchedulerEnv(opts, fn) {
  const {
    hasPostTask = true,
    hasMessageChannel = true,
    nestedPostTaskOverChannel = false,
    documentTimeline = 'normal', // 'normal' | 'non-configurable' | 'none'
    extraAnimations = [],
    getDrawCount = null,
    glSyncBurnMs = 0,
    catchRafErrors = true,
  } = opts || {};

  const saved = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    performance: Object.getOwnPropertyDescriptor(globalThis, 'performance'),
    scheduler: Object.getOwnPropertyDescriptor(globalThis, 'scheduler'),
    MessageChannel: Object.getOwnPropertyDescriptor(globalThis, 'MessageChannel'),
    MessagePort: Object.getOwnPropertyDescriptor(globalThis, 'MessagePort'),
    requestAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame'),
    cancelAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame'),
    setTimeout: Object.getOwnPropertyDescriptor(globalThis, 'setTimeout'),
    clearTimeout: Object.getOwnPropertyDescriptor(globalThis, 'clearTimeout'),
    setInterval: Object.getOwnPropertyDescriptor(globalThis, 'setInterval'),
    clearInterval: Object.getOwnPropertyDescriptor(globalThis, 'clearInterval'),
    HTMLCanvasElement: Object.getOwnPropertyDescriptor(globalThis, 'HTMLCanvasElement'),
    reportError: Object.getOwnPropertyDescriptor(globalThis, 'reportError'),
    __perfRealNow: Object.getOwnPropertyDescriptor(globalThis, '__perfRealNow'),
    __w: Object.getOwnPropertyDescriptor(globalThis, '__w'),
    dateNow: Date.now,
    eventTimeStamp: globalThis.Event && globalThis.Event.prototype
      ? Object.getOwnPropertyDescriptor(globalThis.Event.prototype, 'timeStamp')
      : null,
  };

  let wallMs = 0;
  const burn = (ms) => { wallMs += ms; };
  const taskQueue = [];
  const reportedErrors = [];
  const listeners = new Map();

  const fakeWindow = {
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      const s = listeners.get(type);
      if (s) s.delete(listener);
    },
    dispatchEvent(ev) {
      const s = listeners.get(ev && ev.type);
      if (!s) return true;
      for (const l of [...s]) {
        if (typeof l === 'function') l(ev);
        else if (l && typeof l.handleEvent === 'function') l.handleEvent(ev);
      }
      return true;
    },
  };

  let timelineObj = null;
  if (documentTimeline === 'normal') {
    timelineObj = { currentTime: 999999 };
  } else if (documentTimeline === 'non-configurable') {
    timelineObj = {};
    Object.defineProperty(timelineObj, 'currentTime', {
      configurable: false,
      enumerable: true,
      get: () => wallMs + 500,
    });
  }

  const fakeDocument = {
    timeline: timelineObj,
    createElement: () => ({}),
    getAnimations: () => extraAnimations,
  };

  const fakePerf = {
    now: () => wallMs,
  };

  class FakeMessageChannel {
    constructor() {
      let closed1 = false;
      let closed2 = false;
      const msgListeners1 = new Set();
      const msgListeners2 = new Set();

      const makePort = (isPort1) => {
        const selfListeners = isPort1 ? msgListeners1 : msgListeners2;
        const peerListeners = isPort1 ? msgListeners2 : msgListeners1;
        const port = {
          onmessage: null,
          addEventListener(type, fn) {
            if (type === 'message') selfListeners.add(fn);
          },
          removeEventListener(type, fn) {
            if (type === 'message') selfListeners.delete(fn);
          },
          unref() {},
          close() {
            if (isPort1) closed1 = true;
            else closed2 = true;
          },
          postMessage(data) {
            const target = isPort1 ? this._peer : this._peer;
            const isClosed = () => (isPort1 ? closed2 : closed1);
            taskQueue.push({
              kind: 'messageChannel',
              run() {
                if (isClosed()) return;
                const ev = { type: 'message', data };
                if (typeof target.onmessage === 'function') {
                  target.onmessage.call(target, ev);
                }
                for (const fn of [...peerListeners]) {
                  if (typeof fn === 'function') fn.call(target, ev);
                  else if (fn && typeof fn.handleEvent === 'function') fn.handleEvent(ev);
                }
              },
            });
          },
        };
        return port;
      };

      this.port1 = makePort(true);
      this.port2 = makePort(false);
      this.port1._peer = this.port2;
      this.port2._peer = this.port1;
    }
  }

  const postTaskCalls = [];
  const makeFakeScheduler = () => ({
    postTask(callback, options) {
      postTaskCalls.push({ receiver: this, options, argCount: arguments.length });
      if (typeof callback !== 'function') {
        return Promise.reject(new TypeError('callback must be a function'));
      }
      const signal = options && typeof options === 'object' ? options.signal : null;
      if (signal && signal.aborted) {
        return Promise.reject(signal.reason !== undefined ? signal.reason : new Error('AbortError'));
      }
      if (nestedPostTaskOverChannel) {
        // Implements postTask directly over the (wrapped) global MessageChannel!
        return new Promise((resolve, reject) => {
          let aborted = false;
          const ch = new globalThis.MessageChannel();
          const onAbort = () => {
            aborted = true;
            ch.port1.close();
            ch.port2.close();
            reject(signal.reason !== undefined ? signal.reason : new Error('AbortError'));
          };
          if (signal && typeof signal.addEventListener === 'function') {
            signal.addEventListener('abort', onAbort, { once: true });
          }
          ch.port1.onmessage = () => {
            if (aborted) return;
            if (signal && typeof signal.removeEventListener === 'function') {
              signal.removeEventListener('abort', onAbort);
            }
            try {
              resolve(callback());
            } catch (err) {
              reject(err);
            }
          };
          ch.port2.postMessage(0);
        });
      }
      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(signal.reason !== undefined ? signal.reason : new Error('AbortError'));
        };
        if (signal && typeof signal.addEventListener === 'function') {
          signal.addEventListener('abort', onAbort, { once: true });
        }
        taskQueue.push({
          kind: 'postTask',
          priority: options && options.priority ? options.priority : 'user-visible',
          run() {
            if (settled) return;
            settled = true;
            if (signal && typeof signal.removeEventListener === 'function') {
              signal.removeEventListener('abort', onAbort);
            }
            try {
              resolve(callback());
            } catch (err) {
              reject(err);
            }
          },
        });
      });
    },
  });

  const createdGls = [];
  class FakeCanvasElement {
    getContext(kind) {
      if (!/webgl/i.test(String(kind))) return {};
      const gl = {
        RGBA: 0x1908,
        UNSIGNED_BYTE: 0x1401,
        finishes: 0,
        reads: 0,
        isContextLost: () => false,
        finish() {
          gl.finishes++;
          if (glSyncBurnMs > 0) burn(glSyncBurnMs * 0.7);
        },
        readPixels() {
          gl.reads++;
          if (glSyncBurnMs > 0) burn(glSyncBurnMs * 0.3);
        },
      };
      createdGls.push(gl);
      return gl;
    }
  }

  let clock = null;
  try {
    Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: fakeDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'performance', { value: fakePerf, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'HTMLCanvasElement', { value: FakeCanvasElement, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'reportError', { value: (e) => reportedErrors.push(e), configurable: true, writable: true });
    Object.defineProperty(globalThis, 'MessagePort', { value: undefined, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'MessageChannel', {
      value: hasMessageChannel ? FakeMessageChannel : undefined,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'scheduler', {
      value: hasPostTask ? makeFakeScheduler() : undefined,
      configurable: true,
      writable: true,
    });

    const onDrainTick = () => {
      if (!taskQueue.length) return false;
      const nextTask = taskQueue.shift();
      nextTask.run();
      return true;
    };

    clock = installSteppedClock(globalThis, {
      realNow: () => wallMs,
      document: fakeDocument,
      onDrainTick,
      quietWarnings: true,
      catchRafErrors,
      getDrawCount,
    });

    return await fn({
      W: clock,
      burn,
      wallNow: () => wallMs,
      taskQueue,
      runNextTask: () => {
        if (!taskQueue.length) return false;
        taskQueue.shift().run();
        return true;
      },
      drainQueue: async () => {
        while (taskQueue.length) {
          taskQueue.shift().run();
          await Promise.resolve();
        }
      },
      fakeWindow,
      fakeDocument,
      postTaskCalls,
      reportedErrors,
      createdGls,
      importFreshAhead,
    });
  } finally {
    if (clock) clock.restore();
    Date.now = saved.dateNow;
    if (saved.eventTimeStamp && globalThis.Event && globalThis.Event.prototype) {
      Object.defineProperty(globalThis.Event.prototype, 'timeStamp', saved.eventTimeStamp);
    }
    for (const key of [
      'window', 'document', 'performance', 'scheduler', 'MessageChannel', 'MessagePort',
      'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout',
      'setInterval', 'clearInterval', 'HTMLCanvasElement', 'reportError', '__perfRealNow', '__w',
    ]) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
  }
}

/**
 * Run one controlled frame across the real `src/ahead.js` + `src/vsync.js` (`createFrameEndClock`)
 * charging `inputMs`, `drawMs`, and `endMs` across any of the 4 dispatch paths.
 */
async function runDispatchPathFixture(pathMode, { inputMs = 1, drawMs = 7, endMs = 2, nested = false, interTaskGapMs = 0, unrelatedTasks = [] } = {}) {
  const hasPostTask = pathMode !== 'messageChannel';
  let drawRuns = 0;
  let endRuns = 0;

  return withFakeSchedulerEnv({
    hasPostTask,
    hasMessageChannel: true,
    nestedPostTaskOverChannel: nested,
  }, async (fx) => {
    const ahead = await fx.importFreshAhead();
    ahead.setFramesAhead(pathMode !== 'raf+postTask');
    const frameEnd = createFrameEndClock((_serial, _t) => {
      endRuns++;
      fx.burn(endMs);
    });

    try {
      // Queue unrelated negative-control tasks outside owned scope (before step begins)
      const unrelatedRan = [];
      for (const u of unrelatedTasks) {
        if (u.kind === 'postTask' && globalThis.scheduler) {
          globalThis.scheduler.postTask(() => {
            unrelatedRan.push(u.id);
            fx.burn(u.ms);
          });
        } else if (u.kind === 'messageChannel') {
          const ch = new globalThis.MessageChannel();
          ch.port1.onmessage = () => {
            unrelatedRan.push(u.id);
            fx.burn(u.ms);
          };
          ch.port2.postMessage(0);
        } else if (u.kind === 'sentinel') {
          const rawCh = new fx.W.RawMC();
          rawCh.port1.onmessage = () => {
            unrelatedRan.push(u.id);
            fx.burn(u.ms);
          };
          rawCh.port2.postMessage(0);
        }
      }

      ahead.requestFrame((_t) => {
        drawRuns++;
        fx.burn(drawMs);
        frameEnd.arm(1);
      });

      const isRescue = pathMode === 'rescue+postTask' || pathMode === 'rescue+messageChannel';
      let onDrainTickCustom = undefined;
      if (interTaskGapMs > 0) {
        onDrainTickCustom = () => {
          if (!fx.taskQueue.length) return false;
          // Simulate wall-clock idle wait between tasks while ownedDepth === 0!
          fx.burn(interTaskGapMs);
          fx.taskQueue.shift().run();
          return true;
        };
      }

      const row = await fx.W.frame(
        isRescue ? null : () => { fx.burn(inputMs); },
        {
          afterAdvance: isRescue ? () => {
            // Trusted discrete input arrives after rAF commit and before postTask flush:
            // charges inputMs AND triggers ahead.js rescueOnInput -> synchronous flush() (drawMs)!
            fx.burn(inputMs);
            fx.fakeWindow.dispatchEvent({ type: 'pointerdown', isTrusted: true });
          } : null,
          onDrainTick: onDrainTickCustom,
        },
      );

      // Ensure any remaining unrelated tasks also drained
      await fx.drainQueue();

      return {
        row,
        meta: row[4],
        step: fx.W.lastStep,
        drawRuns,
        endRuns,
        unrelatedRan,
        depthAfter: fx.W.depth(),
      };
    } finally {
      frameEnd.close();
    }
  });
}

// ---- 1. Core 4 dispatch paths: recover exact 10 ms (1 input + 7 draw + 2 frame-end) ----

test('T1 core: all 4 real ahead.js + vsync.js dispatch paths recover exact 10 ms (1 + 7 + 2)', async () => {
  // (a) Both callbacks on postTask (previously measured 1 ms!)
  const a = await runDispatchPathFixture('postTask');
  assert.equal(a.meta.steppedScriptMs, 10);
  assert.equal(a.row[0], 1);
  assert.equal(a.row[1], 9);
  assert.equal(a.row[0] + a.row[1], 10);
  assert.equal(a.meta.postTaskCount, 2);
  assert.equal(a.meta.channelCount, 0);
  assert.equal(a.drawRuns, 1);
  assert.equal(a.endRuns, 1);
  assert.equal(a.meta.valid, true);
  assert.equal(a.depthAfter, 0);

  // (b) Both on MessageChannel (forced channel fallback)
  const b = await runDispatchPathFixture('messageChannel');
  assert.equal(b.meta.steppedScriptMs, 10);
  assert.equal(b.row[0], 1);
  assert.equal(b.row[1], 9);
  assert.equal(b.meta.channelCount, 2);
  assert.equal(b.meta.postTaskCount, 0);
  assert.equal(b.drawRuns, 1);
  assert.equal(b.endRuns, 1);
  assert.equal(b.meta.valid, true);

  // (c) Draw in rAF (setFramesAhead(false)) + frame-end on postTask (previously measured 8 ms!)
  const c = await runDispatchPathFixture('raf+postTask');
  assert.equal(c.meta.steppedScriptMs, 10);
  assert.equal(c.row[0], 8); // 1 ms input + 7 ms rAF draw
  assert.equal(c.row[1], 2); // 2 ms postTask frame-end
  assert.equal(c.meta.postTaskCount, 1);
  assert.equal(c.drawRuns, 1);
  assert.equal(c.endRuns, 1);
  assert.equal(c.meta.valid, true);

  // (d) Input rescues draw + frame-end on postTask, stale queued callback runs as no-op (previously 8 ms!)
  const d = await runDispatchPathFixture('rescue+postTask');
  assert.equal(d.meta.steppedScriptMs, 10);
  assert.equal(d.row[0], 8); // 1 ms input + 7 ms inline rescued draw in one outermost interval
  assert.equal(d.row[1], 2); // 0 ms stale postTask no-op + 2 ms frame-end postTask
  assert.equal(d.meta.postTaskCount, 2); // stale no-op + frame-end both executed
  assert.equal(d.drawRuns, 1, 'stale queued postTask must be a no-op (draw executes exactly once)');
  assert.equal(d.endRuns, 1);
  assert.equal(d.meta.valid, true);

  // (d2) Input rescues draw on MessageChannel fallback too
  const d2 = await runDispatchPathFixture('rescue+messageChannel');
  assert.equal(d2.meta.steppedScriptMs, 10);
  assert.equal(d2.row[0], 8);
  assert.equal(d2.row[1], 2);
  assert.equal(d2.drawRuns, 1);
  assert.equal(d2.endRuns, 1);
  assert.equal(d2.meta.valid, true);
});

// ---- 2. Perturbation sweep: inject 0, 2, 6 ms into each owned stage separately ----

test('T1 perturbation sweep: injecting 0, 2, and 6 ms into each owned stage raises sum by exact delta', async () => {
  const paths = ['postTask', 'messageChannel', 'raf+postTask', 'rescue+postTask'];
  const stages = ['input', 'draw', 'end'];
  const deltas = [0, 2, 6];

  for (const pathMode of paths) {
    for (const stage of stages) {
      for (const delta of deltas) {
        const res = await runDispatchPathFixture(pathMode, {
          inputMs: 1 + (stage === 'input' ? delta : 0),
          drawMs: 7 + (stage === 'draw' ? delta : 0),
          endMs: 2 + (stage === 'end' ? delta : 0),
        });
        assert.equal(
          res.meta.steppedScriptMs,
          10 + delta,
          `${pathMode} stage=${stage} +${delta}ms must equal ${10 + delta}ms (got ${res.meta.steppedScriptMs})`,
        );
        assert.equal(res.row[0] + res.row[1], 10 + delta);
        assert.equal(res.drawRuns, 1);
        assert.equal(res.endRuns, 1);
      }
    }
  }
});

// ---- 3. Negative controls: unrelated tasks, MessageChannels, inter-task waits, and harness sentinels ----

test('T1 negative controls: unrelated tasks/messages, inter-task waits, and harness sentinels add 0 ms', async () => {
  const unrelatedTasks = [
    { id: 'bg-postTask', kind: 'postTask', ms: 19 },
    { id: 'bg-channel', kind: 'messageChannel', ms: 23 },
    { id: 'harness-sentinel', kind: 'sentinel', ms: 11 },
  ];
  const res = await runDispatchPathFixture('postTask', {
    interTaskGapMs: 15,
    unrelatedTasks,
  });
  assert.deepEqual(res.unrelatedRan.sort(), ['bg-channel', 'bg-postTask', 'harness-sentinel']);
  assert.equal(res.meta.steppedScriptMs, 10, 'unrelated tasks, sentinels, and 15 ms inter-task waits add 0 ms');
  assert.equal(res.row[0], 1);
  assert.equal(res.row[1], 9);

  // Also test on MessageChannel-only path with unrelated MessageChannel traffic
  const resMc = await runDispatchPathFixture('messageChannel', {
    interTaskGapMs: 12,
    unrelatedTasks: [
      { id: 'bg-channel', kind: 'messageChannel', ms: 31 },
      { id: 'harness-sentinel', kind: 'sentinel', ms: 9 },
    ],
  });
  assert.deepEqual(resMc.unrelatedRan.sort(), ['bg-channel', 'harness-sentinel']);
  assert.equal(resMc.meta.steppedScriptMs, 10);
});

// ---- 4. Nested scheduler (postTask over MessageChannel) & reentrant callbacks ----

test('T1 nested schedulers: postTask implemented over wrapped MessageChannel charges outermost interval once', async () => {
  for (const pathMode of ['postTask', 'raf+postTask', 'rescue+postTask']) {
    const res = await runDispatchPathFixture(pathMode, { nested: true });
    assert.equal(res.meta.steppedScriptMs, 10, `nested ${pathMode} must recover 10 ms, not double-count`);
    assert.equal(res.drawRuns, 1);
    assert.equal(res.endRuns, 1);
    assert.equal(res.depthAfter, 0);
  }

  // Explicitly nested owned callbacks inside one outermost interval (sync -> sync -> sync)
  await withFakeSchedulerEnv({}, async (fx) => {
    const depths = [];
    const row = await fx.W.frame(() => {
      depths.push(fx.W.depth());
      fx.burn(2);
      fx.W.runOwned('nested-1', () => {
        depths.push(fx.W.depth());
        fx.burn(3);
        fx.W.runOwned('nested-2', () => {
          depths.push(fx.W.depth());
          fx.burn(5);
        });
      });
    });
    assert.deepEqual(depths, [1, 2, 3]);
    assert.equal(row[0], 10);
    assert.equal(row[4].steppedScriptMs, 10);
    assert.equal(fx.W.depth(), 0);
  });
});

// ---- 5. Receiver, arguments, return value, priority, abort/cancellation, and exception propagation ----

test('T1 semantics: postTask and MessageChannel preserve receiver, args, return, priority, abort, and exceptions', async () => {
  await withFakeSchedulerEnv({}, async (fx) => {
    const customReceiver = globalThis.scheduler;
    let taskPromise;
    let abortedBeforePromise;
    let abortedMidPromise;
    let throwingPromise;
    const midCtrl = new AbortController();
    const preCtrl = new AbortController();
    preCtrl.abort(new Error('already-aborted'));
    let midRan = false;
    let preRan = false;

    const row = await fx.W.frame(() => {
      // 1. Return value, priority, receiver preservation
      taskPromise = globalThis.scheduler.postTask.call(customReceiver, function () {
        fx.burn(4);
        return 'ok-value';
      }, { priority: 'user-blocking' });

      // 2. Pre-aborted signal
      abortedBeforePromise = globalThis.scheduler.postTask(() => {
        preRan = true;
        fx.burn(50);
      }, { priority: 'user-blocking', signal: preCtrl.signal });

      // 3. Mid-flight abort before execution
      abortedMidPromise = globalThis.scheduler.postTask(() => {
        midRan = true;
        fx.burn(50);
      }, { priority: 'background', signal: midCtrl.signal });

      // 4. Synchronous exception inside owned postTask callback
      throwingPromise = globalThis.scheduler.postTask(() => {
        fx.burn(3);
        throw new RangeError('boom-postTask');
      }, { priority: 'user-blocking' });

      // Abort mid-flight job before drain runs it
      midCtrl.abort(new Error('cancelled-midflight'));
    });

    assert.equal(await taskPromise, 'ok-value');
    await assert.rejects(abortedBeforePromise, /already-aborted/);
    await assert.rejects(abortedMidPromise, /cancelled-midflight/);
    await assert.rejects(throwingPromise, /boom-postTask/);
    assert.equal(preRan, false);
    assert.equal(midRan, false);
    assert.equal(fx.W.depth(), 0, 'exception in owned postTask must not corrupt depth');
    assert.equal(row[4].steppedScriptMs, 7, 'charges 4 ms ok task + 3 ms throwing task; 0 ms cancelled tasks');
    assert.equal(row[4].cancelledCount, 2);
    assert.equal(fx.postTaskCalls[0].receiver, customReceiver);
    assert.equal(fx.postTaskCalls[0].options.priority, 'user-blocking');

    // Verify MessageChannel receiver, args, addEventListener/removeEventListener, close cancellation, and exception propagation
    const seenEvents = [];
    let mcReceiver = null;
    const ch = new globalThis.MessageChannel();
    const extraListener = (e) => { seenEvents.push(`extra:${e.data}`); fx.burn(1); };
    const removedListener = () => { seenEvents.push('should-not-run'); fx.burn(99); };
    ch.port1.onmessage = function (e) {
      mcReceiver = this;
      seenEvents.push(`main:${e.data}`);
      fx.burn(2);
    };
    ch.port1.addEventListener('message', extraListener);
    ch.port1.addEventListener('message', removedListener);
    ch.port1.removeEventListener('message', removedListener);

    const mcRow = await fx.W.frame(() => {
      ch.port2.postMessage('hello');
    });
    assert.equal(mcReceiver, ch.port1);
    assert.deepEqual(seenEvents, ['main:hello', 'extra:hello']);
    assert.equal(mcRow[4].steppedScriptMs, 3, 'both listeners on same MessageEvent timed cleanly without dropping second');

    // MessageChannel exception propagation & close() cancellation
    const errCh = new globalThis.MessageChannel();
    errCh.port1.onmessage = () => {
      fx.burn(2.5);
      throw new Error('boom-channel');
    };
    const closeCh = new globalThis.MessageChannel();
    closeCh.port1.onmessage = () => { fx.burn(99); };

    const step = fx.W.beginStep();
    fx.W.runOwned('input', () => {
      errCh.port2.postMessage(1);
      closeCh.port2.postMessage(2);
      closeCh.port1.close(); // cancels queued job on closeCh
    });
    assert.throws(() => fx.runNextTask(), /boom-channel/);
    assert.equal(fx.W.depth(), 0, 'exception in MessageChannel must restore depth to 0');
    await fx.W.drain();
    const done = fx.W.endStep();
    assert.equal(done.steppedScriptMs, 2.5);
    assert.equal(done.cancelledCount, 1);
    assert.equal(done.valid, true);
  });
});

// ---- 6. Single virtual simulation clock (document.timeline, performance.now, Date.now, Event.timeStamp, timers) ----

test('T1 clocks: one virtual clock drives performance.now, Date.now, Event.timeStamp, timers, and document.timeline independently of wall clock', async () => {
  await withFakeSchedulerEnv({ documentTimeline: 'normal' }, async (fx) => {
    const startEpoch = Date.now();
    const startTimeline = document.timeline.currentTime;
    assert.equal(performance.now(), 0);
    assert.equal(startTimeline, 0);
    assert.equal(fx.W.clocks.documentTimeline, true);
    assert.deepEqual(fx.W.clocks.unsupported, []);

    // Verify setInterval fires at exact chronological timestamps (4, 8, 12, 16)
    const ticks = [];
    const iv = setInterval(() => ticks.push(performance.now()), 4);
    await fx.W.frame(() => { fx.burn(15); }); // heavy wall work must NOT shift virtual clock!
    clearInterval(iv);
    assert.deepEqual(ticks, [4, 8, 12, 16]);

    // Step 119 more frames (120 total = 2,000 ms virtual time) with varying wall-clock burn
    const eventTimes = [];
    for (let i = 1; i < 120; i++) {
      const r = await fx.W.frame(() => {
        fx.burn(i % 2 === 0 ? 12 : 1);
        if (typeof Event === 'function') {
          eventTimes.push(new Event('pointermove').timeStamp);
        }
      });
      assert.equal(r[4].valid, true);
      assert.ok(Math.abs(r[4].timelineDeltaMs - (1000 / 60)) < 1e-6);
    }

    const totalVirtual = performance.now();
    const totalTimeline = document.timeline.currentTime - startTimeline;
    const totalEpoch = Date.now() - startEpoch;
    assert.ok(Math.abs(totalVirtual - 2000) < 1e-6, `virtual clock must advance 2000 ms, got ${totalVirtual}`);
    assert.ok(Math.abs(totalTimeline - 2000) < 1e-6, `document.timeline.currentTime must advance 2000 ms, got ${totalTimeline}`);
    assert.ok(Math.abs(totalEpoch - 2000) < 1e-6, `Date.now must advance 2000 ms, got ${totalEpoch}`);
    assert.ok(fx.wallNow() < 1000, 'real costing wall clock stays completely independent of virtual 2000 ms');
    if (eventTimes.length > 0) {
      assert.ok(Math.abs(eventTimes[0] - (1000 / 60)) < 1e-6);
      assert.ok(Math.abs(eventTimes[eventTimes.length - 1] - (119 * 1000 / 60)) < 1e-6);
    }
  });

  // Explicit logging of unsupported animation clocks (non-configurable timeline + custom ScrollTimeline)
  class FakeScrollTimeline {}
  const customAnim = { timeline: new FakeScrollTimeline(), pause() {}, currentTime: 0 };
  await withFakeSchedulerEnv({
    documentTimeline: 'non-configurable',
    extraAnimations: [customAnim],
  }, async (fx) => {
    await fx.W.frame(null);
    assert.equal(fx.W.clocks.documentTimeline, false);
    const names = fx.W.clocks.unsupported.map((u) => u.clock);
    assert.ok(names.includes('document.timeline.currentTime'), 'must log non-overridable document.timeline');
    assert.ok(names.includes('FakeScrollTimeline'), 'must log animation backed by non-document timeline');
    assert.ok(fx.W.clocks.warnings.length >= 2);
  });
});

// ---- 7. Edge cases: idle frames, deadline expiration with pendingJobIds, late callbacks, superseded jobs, missing expected draw ----

test('T1 edge cases: idle frames, deadline timeout with pendingJobIds, late callback isolation, stale supersession, and missing expected draw', async () => {
  let fakePerfDraws = 0;
  await withFakeSchedulerEnv({ getDrawCount: () => fakePerfDraws }, async (fx) => {
    // 1. Idle frame (0 jobs, expectDraw: false) is valid with 0 ms
    const idleRow = await fx.W.frame(null);
    assert.equal(idleRow[4].valid, true);
    assert.equal(idleRow[4].steppedScriptMs, 0);
    assert.equal(idleRow[4].taskCount, 0);

    // 2. Missing expected draw invalidates the sample
    const missRow = await fx.W.frame(null, { expectDraw: true });
    assert.equal(missRow[4].valid, false);
    assert.equal(missRow[4].invalid, true);
    assert.equal(missRow[4].invalidReason, 'missing-expected-draw');
    assert.equal(missRow[4].perfDraws, 0);

    // 3. Deadline timeout invalidates sample with exact pendingJobIds, and late callback does NOT contaminate next frame!
    let lateRan = false;
    const stuckRow = await fx.W.frame(
      () => {
        fx.burn(1);
        globalThis.scheduler.postTask(() => {
          lateRan = true;
          fx.burn(50); // arrives late during next frame!
        }, { priority: 'user-blocking' });
      },
      {
        deadlineMs: 5,
        // Don't pump taskQueue so the job stays stuck until deadline!
        onDrainTick: () => false,
        scheduleDeadline: (cb) => { fx.burn(10); cb(); return 1; },
      },
    );
    assert.equal(stuckRow[4].valid, false);
    assert.equal(stuckRow[4].invalidReason, 'deadline-expired');
    assert.equal(stuckRow[4].pendingJobIds.length, 1);
    const stuckJobId = stuckRow[4].pendingJobIds[0];
    assert.equal(stuckRow[4].steppedScriptMs, 1);

    // Next frame runs while the late callback from stuckRow finally executes in taskQueue!
    const nextRow = await fx.W.frame(() => {
      fx.burn(2);
      globalThis.scheduler.postTask(() => {
        fx.burn(8);
        fakePerfDraws++;
      }, { priority: 'user-blocking' });
    }, { expectDraw: true });

    assert.equal(lateRan, true, 'late callback still executed');
    assert.equal(nextRow[4].valid, true);
    assert.equal(nextRow[4].steppedScriptMs, 10, '50 ms late callback from closed frame MUST NOT pollute next frame');
    assert.equal(nextRow[4].perfDraws, 1);
    assert.ok(fx.W.lateCallbacks.some((l) => l.jobId === stuckJobId && l.frameId === stuckRow[4].frameId));

    // 4. Superseded job settles immediately and later stale execution adds 0 ms
    let staleCalled = false;
    let supersededJobId = null;
    const supStep = fx.W.beginStep();
    fx.W.runOwned('input', () => {
      fx.burn(3);
      globalThis.scheduler.postTask(() => {
        staleCalled = true;
        // Simulates stale callback executing after supersession
        fx.burn(40);
      });
      supersededJobId = supStep.jobs[0].id;
      fx.W.supersedeJob(supersededJobId);
    });
    const drainRes = await fx.W.drain({ onDrainTick: () => false });
    assert.equal(drainRes.ok, true);
    const supDone = fx.W.endStep();
    assert.equal(supDone.valid, true);
    assert.equal(supDone.supersededCount, 1);
    assert.equal(supDone.steppedScriptMs, 3);
    // Running the stale queued callback afterward executes as no-op to accounting
    await fx.drainQueue();
    assert.equal(staleCalled, true);
    assert.equal(supDone.steppedScriptMs, 3);
  });
});

// ---- 8. Three clearly separated measurements (drawScriptMs, steppedScriptMs, gpuSyncMs) + run invalidation ----

test('T1 separation: drawScriptMs, steppedScriptMs, and gpuSyncMs stay strictly separate and missing expected draws invalidate run', async () => {
  await withFakeSchedulerEnv({ glSyncBurnMs: 4 }, async (fx) => {
    const perf = createPerf({ now: () => fx.wallNow() });
    globalThis.orbiflow = { perf };
    try {
      const ahead = await fx.importFreshAhead();
      const frameEnd = createFrameEndClock(() => { fx.burn(2); });
      const canvas = new globalThis.HTMLCanvasElement();
      canvas.getContext('webgl2');

      const rows = [];
      for (let i = 0; i < 5; i++) {
        ahead.requestFrame((t) => {
          perf.beginFrame(t);
          perf.startSpan('draw');
          fx.burn(7);
          perf.endSpan('draw');
          frameEnd.arm(i + 1);
          perf.endFrame();
        });
        rows.push(await fx.W.frame(() => { fx.burn(1); }, { expectDraw: true }));
      }
      frameEnd.close();

      const perfSummary = perf.summary(5);
      const runSummary = summarizeSteppedRun(rows, {
        hasPerf: true,
        perfSummary,
        clocks: fx.W.clocks,
      }, {
        frames: 5,
        stepMs: 1000 / 60,
        stepHz: 60,
        rateMode: '60hz',
        trace: { id: 'clocks-test', hash: 'k=*237&print=clocks&play=1', actions: [{ kind: 'play', startFrame: 0 }] },
      });

      assert.equal(runSummary.valid, true);
      assert.equal(runSummary.ok, true);
      assert.equal(runSummary.metricVersion, STEPPED_METRIC_VERSION);
      assert.equal(runSummary.measurementMode, STEPPED_MEASUREMENT_MODE);
      assert.equal(runSummary.schedulerPath, 'postTask');
      assert.equal(runSummary.perfFrames, 5);
      assert.equal(runSummary.expectedDraws, 5);

      // Three strictly separated metrics (draw script is NEVER added back into stepped script!)
      assert.equal(runSummary.steppedScriptMs.p50, 10);
      assert.equal(runSummary.scriptP50, 10);
      assert.equal(runSummary.drawScriptMs.p50, 7);
      assert.equal(runSummary.gpuSyncMs.p50, 4);
      assert.equal(runSummary.gpuSyncMs.includesReadbackWait, true);
      assert.equal(runSummary.gpuSyncMs.pureGpuExecutionTime, false);
      assert.ok(Math.abs(runSummary.timelineDeltaMs - (5 * 1000 / 60)) < 1e-6);
      assert.equal(runSummary.timelinePhaseOk, true);

      // Missing expected draws (e.g., expecting 10 draws when only 5 perf frames occurred) MUST invalidate run!
      const badRun = summarizeSteppedRun(rows, {
        hasPerf: true,
        perfSummary,
        clocks: fx.W.clocks,
      }, {
        frames: 5,
        expectedDraws: 10,
      });
      assert.equal(badRun.valid, false);
      assert.equal(badRun.ok, false);
      assert.ok(badRun.invalidReasons.includes('missing-expected-draw'));
      assert.equal(badRun.missingDrawFrames, 5);
    } finally {
      delete globalThis.orbiflow;
    }
  });
});

// ---- 9. Production src/ invariants preserved (13 ms spacing guard, 24-frame hysteresis, trusted input rescue) ----

test('T1 invariants: 13 ms 60 Hz spacing guard, 24-frame release hysteresis, and trusted-only input rescue stay intact', async () => {
  // 13 ms spacing guard + 24-frame release hysteresis on attachFastStepUpPacer
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz' }));
  let t = 100;
  // Establish steady 60 Hz draw
  const first = pacer.step(t);
  assert.equal(first.draw, true);
  // Sudden 120 Hz touch burst (8.33 ms later < 13.0 ms guard): Beat 1 MUST NOT draw!
  const beat1 = pacer.step(t + 8.33);
  assert.equal(beat1.draw, false, '13 ms spacing guard must block Beat 1 at 120 Hz');

  // Feed 120 Hz beats to lock div=2
  t += 8.33;
  for (let i = 0; i < 6; i++) {
    t += 8.33;
    pacer.step(t);
  }
  assert.equal(pacer.div(), 2, 'fast step-up must lock div=2 on 120 Hz burst');

  // Return to 60 Hz beats: must hold div=2 through 23 beats and release on 24th beat!
  for (let i = 1; i <= 23; i++) {
    t += 16.67;
    pacer.step(t);
    assert.equal(pacer.div(), 2, `hysteresis must hold div=2 at slow beat ${i} (< 24)`);
  }
  t += 16.67;
  pacer.step(t);
  assert.equal(pacer.div(), 1, 'hysteresis must release div=2 -> 1 at 24th 60 Hz beat');

  // Trusted vs untrusted input rescue in src/ahead.js
  await withFakeSchedulerEnv({}, async (fx) => {
    const ahead = await fx.importFreshAhead();
    let draws = 0;
    ahead.requestFrame(() => { draws++; });
    fx.W.advance(1000 / 60);
    assert.equal(ahead.isFrameHandoverPending(), true);
    // Untrusted event MUST NOT rescue flush
    fx.fakeWindow.dispatchEvent({ type: 'pointerdown', isTrusted: false });
    assert.equal(draws, 0);
    assert.equal(ahead.isFrameHandoverPending(), true);
    // Trusted discrete input MUST flush immediately
    fx.fakeWindow.dispatchEvent({ type: 'pointerdown', isTrusted: true });
    assert.equal(draws, 1);
    assert.equal(ahead.isFrameHandoverPending(), false);
  });
});

test('the page under the tool gets the trace player of src/perf.js with all that it imports, and nothing that is no source of the page', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepped-cost-')), html = path.join(dir, 'page.html'); fs.writeFileSync(html, '<!doctype html>');
  const srv = await startHtmlServer(html), at = (file) => fetch(`http://127.0.0.1:${srv.port}${file}`);
  try {
    const seen = new Set(), todo = ['/__src/perf.js'];
    while (todo.length) {
      const file = todo.pop(); if (seen.has(file)) continue; seen.add(file);
      const answer = await at(file), text = await answer.text();
      assert.equal(answer.status, 200, `${file} is asked for by the player`);
      assert.match(answer.headers.get('content-type'), /javascript/);
      for (const m of text.matchAll(/^(?:import|export)\b[^;]*? from '(\.[^']+)';/gm)) todo.push(new URL(m[1], `http://x${file}`).pathname);
    }
    assert.match(await (await at('/__src/perf.js')).text(), /export function playTrace\b/);
    for (const none of ['/__src/', '/__src/none.js', '/__src/page.css', '/__src/%2e%2e/package.json', '/__src/..%2ftools/build.mjs']) assert.equal((await at(none)).status, 404, none);
  } finally { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
