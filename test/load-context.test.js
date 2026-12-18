// Exercise transitions, stale samples, mixed-pressure windows, background,
// missing capabilities, policy refusal, lifecycle and full logger handoff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadContext } from '../src/load-context.js';
import { createSkipLogger } from '../src/skip-log.js';

function fake() {
  let t = 0, timer, observer, disconnects = 0;
  const doc = { hidden: false, visibilityState: 'visible' };
  const win = {
    PressureObserver: class {
      constructor(cb) { this.cb = cb; observer = this; }
      observe(source, opts) {
        assert.equal(source, 'cpu');
        assert.equal(opts.sampleInterval, 1000);
        this.queue = [];
      }
      takeRecords() { return this.queue.splice(0); }
      disconnect() { disconnects++; }
    },
    setTimeout(cb, ms) { assert.equal(ms, 250); timer = cb; return 11; },
    clearTimeout(id) { assert.equal(id, 11); timer = null; },
  };
  const now = () => t;
  const nav = { hardwareConcurrency: 12, deviceMemory: 8, platform: 'ignored' };
  const context = createLoadContext({ nav, win, doc, now });
  return { context, win, doc, now, nav, time(x) { t = x; }, fire() { timer(); },
    timer: () => timer, observer: () => observer, stops: () => disconnects,
    report: (state, time = t) => observer.cb([{source:'cpu', state, time}]) };
}

test('worst pressure and latest state are separate, with no stale high-pressure attribution', () => {
  const f = fake(), c = f.context;
  c.setActive(true);
  assert.equal(c.snapshot().cpuStatus, 'pending');
  f.time(200);
  f.report('serious', 80);
  f.report('critical', 120);
  f.report('nonsense');
  f.observer().queue.push({source: 'cpu', state:'nominal', time:180});
  assert.deepEqual(c.snapshot(), { v:1, logicalCores:12, memoryGiB:8, cpuStatus:'observed',
    cpuPeak:'critical', cpuLast:'nominal', cpuAgeMs:20, cpuUpdates:3, lagSamples:0, lagLate:0 });
  c.reset();
  assert.equal(c.snapshot().cpuPeak, 'nominal');
  assert.equal(c.snapshot().cpuUpdates, 0);
  f.report('serious', 150);
  assert.equal(c.snapshot().cpuPeak, 'nominal');
  f.time(5400); c.reset();
  assert.equal(c.snapshot().cpuStatus, 'stale');
  assert.equal(c.snapshot().cpuPeak, undefined);
  f.report('fair');
  assert.equal(c.snapshot().cpuPeak, 'fair');
});

test('a carried state expires at flush, while in-episode pressure stays in the peak', () => {
  for (const state of ['nominal', 'fair', 'serious', 'critical']) {
    const f = fake(), c = f.context;
    c.setActive(true);
    f.time(200); f.report(state);
    f.time(1200); c.reset();
    f.time(5200); assert.equal(c.snapshot().cpuPeak, state);
    f.time(5201); assert.equal(c.snapshot().cpuStatus, 'stale');
    f.time(30000); assert.equal(c.snapshot().cpuPeak, undefined);
    f.report(state);
    f.time(40000); assert.equal(c.snapshot().cpuPeak, state);
  }
});

test('foreground lag does not imply CPU pressure and is counted once across a late flush', () => {
  const f = fake(), c = f.context;
  delete f.win.PressureObserver;
  c.setActive(true);
  f.time(256); f.fire();
  assert.equal(c.snapshot().lagMaxMs, 6);
  assert.equal(c.snapshot().lagLate16, undefined);
  f.time(620);
  assert.deepEqual(c.snapshot(), {v:1, logicalCores:12, memoryGiB:8, cpuStatus:'unsupported', cpuUpdates:0, lagSamples:2, lagLate:1, lagLate16:1, lagMaxMs:114});
  c.reset(); f.fire();
  assert.equal(c.snapshot().lagSamples, 0);
  assert.equal(c.snapshot().lagMaxMs, undefined);
  f.time(890); f.fire();
  assert.equal(c.snapshot().lagLate, 0);
  assert.equal(c.snapshot().lagLate16, 1);
  f.time(1200); f.fire();
  assert.equal(c.snapshot().lagLate, 1);
  assert.equal(c.snapshot().lagLate16, 2);
});

test('a hidden tab, disconnect and resumed tab do not inherit measurements', () => {
  const f = fake(), c = f.context;
  c.setActive(true);
  const old = f.observer();
  f.time(400); f.report('critical');
  f.doc.hidden = true; c.setActive(false);
  assert.equal(f.stops(), 1);
  assert.equal(f.timer(), null);
  f.time(40000); f.doc.hidden = false; c.setActive(true);
  old.cb([{source:'cpu',state:'critical',time:40000}]);
  f.report('critical', 35000);
  assert.equal(c.snapshot().cpuStatus, 'pending');
  f.time(40250); f.fire();
  assert.equal(c.snapshot().lagMaxMs, 0);
  c.setActive(false); c.setActive(false);
  assert.equal(f.stops(), 2);
});

test('blocked and unsupported APIs are unknown, silent, and distinct from nominal', async () => {
  for (const [kind, expected] of [['NotAllowedError','blocked'], ['NotSupportedError','unsupported'], ['AbortError','error']]) {
    const f = fake();
    f.win.PressureObserver.prototype.observe = () => Promise.reject({ name:kind });
    f.context.setActive(true);
    await Promise.resolve();
    assert.equal(f.context.snapshot().cpuStatus, expected);
    assert.equal(f.context.snapshot().cpuLast, undefined);
  }
  const f = fake();
  f.doc.permissionsPolicy = { allowsFeature: () => false };
  f.context.setActive(true);
  assert.equal(f.context.snapshot().cpuStatus, 'blocked');
  assert.equal(f.observer(), undefined);
  const no = createLoadContext({ now:f.now, nav:{ hardwareConcurrency:0, get deviceMemory(){throw Error();} } });
  assert.equal(no.snapshot().logicalCores, undefined);
  assert.equal(no.snapshot().memoryGiB, undefined);
});

function loggingFixture(t) {
  const f = fake(), old = {window:globalThis.window, document:globalThis.document, PerformanceObserver:globalThis.PerformanceObserver};
  t.after(() => { for(const [k, v] of Object.entries(old)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; });
  globalThis.window = Object.assign(new EventTarget(), f.win);
  globalThis.document = Object.assign(new EventTarget(), f.doc);
  const queue = [];
  let callback;
  globalThis.PerformanceObserver = class {
    static supportedEntryTypes = ['longtask'];
    constructor(cb) { callback = cb; }
    observe() {}
    takeRecords() { return queue.splice(0); }
    disconnect() {}
  };
  const sync = {frames:0, skips:0, events:[], slowFrames:[]};
  const logger = createSkipLogger({now:() => 1800000000000+f.now(), perfNow:f.now, navigator:f.nav,
    getSync:()=>sync, getView:()=>({sig:'3333',kind:'H',print:'jets',chart:'disc',mode:'pattern',zoom:1,tier:0}),
    send:()=>{}, search:'?skiplog=https://collector.test/ingest', flushDelayMs:0, batchDelayMs:0 });
  t.after(()=>logger.close());
  logger.onViewChange('init');
  return { f, logger, queue, sync, deliver: (...entries) => callback({ getEntries: () => entries }) };
}

test('long tasks, foreground lag and CPU state follow the episode without erasing raw skips', t => {
  const { f, logger, queue, sync } = loggingFixture(t);
  f.time(450); f.report('serious');
  queue.push({startTime:60,duration:100},{startTime:200,duration:85.5});
  Object.assign(sync,{frames:60,skips:3});
  const first = logger.flush('manual');
  assert.equal(first.skips,3);
  assert.equal(first.diagnostics.longTasks,2);
  assert.equal(first.diagnostics.maxLongTaskMs,100);
  const load = first.diagnostics.loadContext;
  assert.equal(load.cpuPeak,'serious');
  assert.equal(load.longTaskSupported,true);
  assert.equal(load.longTaskTotalMs,185.5);
  assert.equal(load.lagMaxMs,200);
  assert.equal(load.lagLate,1);
  assert.equal(load.lagLate16,1);
  f.time(1000); f.report('nominal');
  queue.push({startTime:10,duration:130},{startTime:420,duration:60});
  sync.frames+=60;
  const next = logger.flush('manual');
  assert.equal(next.diagnostics.longTasks,1);
  assert.equal(next.diagnostics.loadContext.longTaskTotalMs,30);
  assert.equal(next.skips,0);
  assert.equal(next.diagnostics.loadContext.cpuLast,'nominal');
  logger.setPaused(true);
  assert.equal(f.timer(), null);
});

test('only foreground intervals of long tasks belong to the report, even with delayed delivery', t => {
  const { f, logger, queue, sync, deliver } = loggingFixture(t);
  const visibility = hidden => {
    document.hidden = hidden;
    document.visibilityState = hidden ? 'hidden' : 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  };
  f.time(1200); f.report('critical');
  queue.push({ startTime: 800, duration: 120 });
  Object.assign(sync, { frames: 60, skips: 3 });
  visibility(true);
  const last = logger.list().at(-1);
  assert.equal(last.diagnostics.loadContext.longTaskTotalMs, 120);
  assert.equal(last.skips, 3);
  f.time(2400); deliver({ startTime: 1600, duration: 600 });
  f.time(8000); visibility(false);
  f.time(9000); f.report('nominal');
  deliver({ startTime: 3000, duration: 900 }, { startTime: 7980, duration: 80 });
  sync.frames += 60;
  const resumed = logger.flush('manual').diagnostics;
  assert.equal(resumed.longTasks, 1);
  assert.equal(resumed.loadContext.longTaskTotalMs, 60);
  assert.equal(resumed.loadContext.cpuPeak, 'nominal');
  f.time(10000); logger.setPaused(true);
  f.time(12000); logger.setPaused(false);
  f.time(13000); sync.frames += 60;
  queue.push({ startTime: 10500, duration: 240 }, { startTime: 11990, duration: 85 });
  assert.equal(logger.flush('manual').diagnostics.loadContext.longTaskTotalMs, 75);
});

test('external rAF and script-entry lags are recorded on loadContext while heavy JS and heavy GPU draws stay excluded', t => {
  const { f, logger, sync } = loggingFixture(t);
  f.time(150); f.report('nominal');
  Object.assign(sync, {
    frames: 300, skips: 5,
    events: [
      // External rAF delay like ep 26852 / 26889: light JS & light GPU, big rafLagMs.
      { id: 1, at: 50, n: 2, lost: 2, handedMs: 25.9, rafLagMs: 25.7, workMs: 30.4, jsMs: 4.5, gpuMs: 4.1, gpuMsSource: 'frame', kinds: ['late', 'clock'], cause: 'clock' },
      // Real heavy JS like ep 26926: must NOT be flagged as external load.
      { id: 2, at: 80, n: 2, lost: 2, handedMs: 18, rafLagMs: 15, workMs: 148, jsMs: 141, kinds: ['work'], cause: 'work-overrun' },
      // Real heavy GPU like ep 26919: must NOT be flagged as external load.
      { id: 3, at: 110, n: 2, lost: 2, handedMs: 40.9, rafLagMs: 40.9, workMs: 41.7, jsMs: 0.5, gpuMs: 20.9, gpuQueueMs: 49.8, gpuMsSource: 'frame', kinds: ['gpu', 'late'], cause: 'gpu' },
    ],
    slowFrames: [
      // Duplicate at same frame time as event 1 (must not double count) + separate quiet slowFrame.
      { at: 50, frame: 10, ms: 30.4, usualMs: 4.7, what: 'overlap with prior draw 0.0 ms, queue 0.0 ms, its script began 25.7 ms late' },
      { at: 140, frame: 20, ms: 25.1, usualMs: 0.8, what: 'overlap with prior draw 0.0 ms, queue 0.0 ms, its script began 24.6 ms late' },
    ],
  });
  const ep = logger.flush('manual');
  assert.equal(ep.diagnostics.loadContext.cpuPeak, 'nominal');
  assert.equal(ep.diagnostics.loadContext.schedLagCount, 2);
  assert.equal(ep.diagnostics.loadContext.schedLagMaxMs, 25.7);

  // Heavy JS / GPU only must not emit schedLagCount.
  f.time(200);
  sync.frames += 60; sync.skips += 2;
  sync.events.push(
    { id: 4, at: 180, n: 1, lost: 1, handedMs: 18, rafLagMs: 16, workMs: 22, jsMs: 12, kinds: ['work'], cause: 'work-overrun' },
    { id: 5, at: 190, n: 1, lost: 1, handedMs: 20, rafLagMs: 19, compiled: true, jsMs: 2, kinds: ['late'], cause: 'shader' },
  );
  const clean = logger.flush('manual');
  assert.equal(clean.diagnostics.loadContext.schedLagCount, undefined);
  assert.equal(clean.diagnostics.loadContext.schedLagMaxMs, undefined);
});
