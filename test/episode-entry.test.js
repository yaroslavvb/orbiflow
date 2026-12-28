// test/episode-entry.test.js — the episode, pinned: what the logger sends and stores, byte for byte, keys in order.
//
// The meters' refactor rebuilds how src/skip-log.js and src/skip-log-format.js make each field of an episode (lanes E1
// and E2 of docs/reports/refactor/design/spec-meters.md) and changes none of them. This test runs the logger as the page
// runs it, on a stand-in clock, page and transport, and holds every body it hands the transport, and what it keeps in
// storage, to the bytes in test/fixtures/episode-entry/, which main wrote. Two hosts:
//   page  wired as src/page-telemetry.js wires it: the meters' windows and cursor, the card's GPU pipe, a window and a
//         document (errors, long tasks, hidden and back, pagehide, the no-op event);
//   bare  none of those, a card without a pipe, a transport that batches: every fallback the logger has for them.
// The meters are stand-ins written here (the shapes vsync.js, fidelity.js and the card answer with), so that what is held
// is the logger alone.
//
// Nothing here opens a socket: the logger's own `send` is the transport, and the endpoint is a name in `.invalid`, which
// no resolver answers. Nothing here reads a clock: the timers are this file's queue, and both clocks are read from it.
//
// EPISODE_PIN_WRITE=1 node --test test/episode-entry.test.js writes the fixture again from the tree it runs in. That is
// for a change of the episode itself (a new field), made on purpose; never for a step of the refactor.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSkipLogger, SKIP_LOG_STORAGE_KEY, SKIP_LOG_DEVICE_ID_KEY } from '../src/skip-log.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'episode-entry');
const WRITE = process.env.EPISODE_PIN_WRITE === '1';
const ENDPOINT = 'https://collector.invalid/api/ingest';
const T0 = 1797156000000;   // (Sun 13 Dec 2026, 10:00 UTC: any fixed time)
const PERF0 = 8123.25;      // (the page's own clock at T0)

// ---- the stand-in clock, globals, storage and targets ---------------------------------------------------------------

/** One clock for both of the logger's (`now`, `perfNow`) and the timers it sets: they run in order of time, then of setting. */
// quietTimer reads performance.now() on a reset. Both hosts must advance
// that clock with their fake setTimeout or a burst can outlive its idle cut.
function makeClock() {
  let t = T0, lastId = 0;
  const timers = new Map();
  return {
    now: () => t,
    perfNow: () => PERF0 + (t - T0),
    setTimeout: (fn, ms = 0, ...args) => { timers.set(++lastId, { at: t + Math.max(0, Math.round(Number(ms) || 0)), fn, args }); return lastId; },
    clearTimeout: (id) => { timers.delete(id); },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let id = 0, at = Infinity;
        for (const [k, v] of timers) if (v.at <= end && v.at < at) { id = k; at = v.at; }
        if (!id) break;
        const { fn, args } = timers.get(id);
        timers.delete(id);
        t = Math.max(t, at);
        fn(...args);
      }
      t = end;
    },
  };
}

/** Run `fn` with these globals in place, and put back what was there. */
function withGlobals(values, fn) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  try { return fn(); } finally {
    for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

/** The tokens of `randomToken()` (skip-log-format.js): a session's id, and a device's where storage has none. */
const stubCrypto = () => { let n = 0; return { randomUUID: () => `${(++n).toString(16).padStart(8, '0')}-5eed-4c0f-8a11-00000000e0de` }; };

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}

function eventTarget(extra = {}) {
  const ls = new Map();
  return {
    ...extra,
    addEventListener: (type, fn) => { if (!ls.has(type)) ls.set(type, []); ls.get(type).push(fn); },
    removeEventListener: (type, fn) => { const a = ls.get(type) || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    fire: (type, ev = {}) => { for (const fn of (ls.get(type) || []).slice()) fn({ type, ...ev }); },
  };
}

const paneTarget = (rect) => eventTarget({ clientWidth: rect.width, clientHeight: rect.height, getBoundingClientRect: () => ({ ...rect }) });

// ---- the stand-in meters -------------------------------------------------------------------------------------------

const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const ghostGrade = (s) => (s >= 0.70 ? 'severe' : s >= 0.40 ? 'moderate' : s >= 0.15 ? 'mild' : 'none');

/** The sync meter (vsync.js) as the logger reads it: `stats()`, `cursor()` and `windowMax()`; the script tells it its skips. */
function syncMeter(clock, opts = {}) {
  // (opts: `generation` false, a meter that has none; `causeCounts` false, none; `ids` false, skips without ids; `flags`
  //  false, windows without `hasHandover`/`hasWork`; `handover` 'number', one number for it; `fps`, a rate of its own)
  const m = { generation: 1, opts: { generation: true, causeCounts: true, handover: 'object', flags: true, fps: null, ...opts } };
  let serial, eventSeq, frames, skips, lostRefreshes, lostPictures, skipRuns, stoodBy, stoodMs, cc, events, slowFrames, answers, worstHand, worstMs;
  const perFrame = new Map();
  const clear = () => {
    serial = -1; eventSeq = 0; frames = skips = lostRefreshes = lostPictures = skipRuns = stoodMs = worstHand = worstMs = 0;
    stoodBy = [0, 0, 0, 0, 0]; cc = {}; events = []; slowFrames = []; answers = []; perFrame.clear();
  };
  clear();
  m.beat = ({ hand = 1.25, work = 4.1 } = {}) => {
    serial += 1; frames += 1; stoodBy[1] += 1; stoodMs += 1000 / 60;
    perFrame.set(serial, { hand, work });
    if (perFrame.size > 1024) perFrame.delete(serial - 1024);
    if (hand !== null) { answers.push(hand); if (answers.length > 64) answers.shift(); worstHand = Math.max(worstHand, hand); }
  };
  m.skip = ({ primary, n = 1, refreshes = n, ...ev }) => {
    eventSeq += 1;
    events.push({ ...(m.opts.ids === false ? {} : { id: eventSeq }), at: clock.perfNow(), first: serial, last: serial, refreshes, n, lost: n, primaryCause: primary, ...ev });
    if (events.length > 256) events.shift();
    skips += n; lostRefreshes += refreshes; lostPictures += n; skipRuns += 1; stoodBy[2] += n; stoodMs += (2000 / 60) * n;
    cc[primary] = (cc[primary] || 0) + n;
  };
  m.slow = (ms, what) => {
    slowFrames.push({ at: clock.perfNow(), frame: serial, ms, usualMs: 4.1, what });
    if (slowFrames.length > 16) slowFrames.shift();
    worstMs = Math.max(worstMs, ms);
  };
  // (as vsync.js's reopen(), for a screen of 48 or 50 Hz: the account from nothing, the frames going on; the log keeps
  //  its entries, each counted as none)
  m.restartAccount = () => {
    skips = lostPictures = stoodMs = lostRefreshes = 0; stoodBy = [0, 0, 0, 0, 0]; cc = {};
    for (const e of events) { e.n = 0; e.lost = 0; }
  };
  m.shiftCause = (from, to, k) => { cc[from] -= k; cc[to] = (cc[to] || 0) + k; };   // (a skip told again under another cause)
  // (as vsync.js's reset(): a new generation, its counts and log from nothing; the serial and the ring of frames go on)
  m.reset = () => {
    m.generation += 1;
    eventSeq = frames = skipRuns = worstHand = worstMs = 0; events = []; slowFrames = []; answers = [];
    m.restartAccount();
  };
  m.stats = () => ({
    ...(m.opts.generation ? { generation: m.generation } : {}), serial, eventSeq, lostRefreshes, frames, shown: 0, skips, slow: slowFrames.length,
    lostPictures, stood: { hz: 60, by: stoodBy.slice(), ms: stoodMs }, skipRule: 2, skipRuns,
    ...(m.opts.causeCounts ? { causeCounts: { ...cc } } : {}),
    displayHz: 60, every: 1, drawHz: 60, clockHz: 60, by: 'handover',
    handoverMs: m.opts.handover === 'number' ? worstHand : (answers.length ? { usual: median(answers), worst: worstHand } : null),
    usualMs: 4.1, worstMs, latencyMs: 7.25, ...(m.opts.fps ? { fps: m.opts.fps } : {}),
    events: events.map((e) => ({ ...e, ...(e.kinds ? { kinds: e.kinds.slice() } : {}) })),
    slowFrames: slowFrames.map((f) => ({ ...f })),
  });
  m.cursor = () => ({ generation: m.generation, serial, eventSeq, frames, skips, lostRefreshes });
  m.windowMax = (since = -1) => {
    const isObj = since && typeof since === 'object', raw = isObj ? since.serial : since;
    const sinceEvent = isObj && Number.isFinite(since.eventSeq) ? since.eventSeq : null;
    const reset = isObj && Number.isFinite(since.generation) && since.generation !== m.generation;
    const from = reset ? -1 : (Number.isFinite(raw) || raw === Infinity ? raw : -1);
    const flags = (hasHandover, hasWork) => (m.opts.flags ? { hasHandover, hasWork } : {});
    const head = { generation: m.generation, serial, eventSeq };
    if (from === Infinity) {
      return { ...head, frames: 0, skips: 0, lostRefreshes: 0, causeCounts: {}, causes: {}, handoverMaxMs: null, workMaxMs: null, ...flags(false, false), lostDetail: false, resetDetected: reset };
    }
    let nFrames = 0, hand = 0, work = 0, hasHand = false, hasWork = false, nSkips = 0, nLost = 0;
    const counts = {};
    for (const [s, f] of perFrame) {
      if (s <= from) continue;
      nFrames += 1;
      if (f.hand !== null) { hasHand = true; hand = Math.max(hand, f.hand); }
      if (f.work > 0) { hasWork = true; work = Math.max(work, f.work); }
    }
    for (const e of events) {
      if (sinceEvent !== null && !reset ? e.id <= sinceEvent : e.first <= from) continue;
      nSkips += e.n; nLost += e.refreshes; counts[e.primaryCause] = (counts[e.primaryCause] || 0) + e.n;
    }
    return {
      ...head, frames: nFrames, skips: nSkips, lostRefreshes: nLost, causeCounts: counts, causes: { ...counts },
      handoverMaxMs: hasHand ? hand : null, workMaxMs: hasWork ? work : null, ...flags(hasHand, hasWork), lostDetail: false, resetDetected: reset,
    };
  };
  return m;
}

/** The ghost meter of fidelity.js: its samples, `ghostWindowMax()` and the lifetime `ghost` of `get()`. */
function ghostMeter() {
  const g = { generation: 1 };
  let serial, list, life;
  const clear = () => { serial = 0; list = []; life = { score: 0, maxScore: 0, ghostFrames: 0, stepPx: 0, copies: 1, mprtBlurPx: 0, scrollVelPx: 0, moving: 0, covered: 0 }; };
  clear();
  g.sample = (score, { stepPx = 0, copies = 1, mprt = 0, vel = 0, covered = false } = {}) => {
    serial += 1;
    list.push({ serial, score, stepPx, copies, mprt, vel, covered });
    if (list.length > 512) list.shift();
    life.score = score; life.maxScore = Math.max(life.maxScore, score); if (score >= 0.40) life.ghostFrames += 1;
    life.stepPx = Math.max(life.stepPx, stepPx); life.copies = Math.max(life.copies, copies);
    life.mprtBlurPx = Math.max(life.mprtBlurPx, mprt); life.scrollVelPx = Math.max(life.scrollVelPx, vel);
    life.moving += 1; if (covered) life.covered += 1;
  };
  g.reset = () => { g.generation += 1; clear(); };
  g.windowMax = (since = -1, opts = null) => {
    const isObj = since && typeof since === 'object', raw = isObj ? since.serial : since;
    const gen = isObj && Number.isFinite(since.generation) ? since.generation : (opts && Number.isFinite(opts.generation) ? opts.generation : null);
    const reset = gen !== null && gen !== g.generation;
    const from = reset ? -1 : (Number.isFinite(raw) || raw === Infinity ? raw : -1);
    const empty = { serial, generation: g.generation, samples: 0, ghostFrames: 0, maxScore: null, grade: 'none', stepPx: 0, copies: 1, mprtBlurPx: 0, scrollVelPx: 0, shutterCoveredPct: 100, lostDetail: false, resetDetected: reset };
    const win = from === Infinity ? [] : list.filter((x) => x.serial > from);
    if (!win.length) return empty;
    let max = 0, nGhost = 0, step = 0, copies = 1, mprt = 0, vel = 0, covered = 0;
    for (const x of win) {
      if (x.score >= 0.40) nGhost += 1;
      max = Math.max(max, x.score); step = Math.max(step, x.stepPx); copies = Math.max(copies, x.copies);
      mprt = Math.max(mprt, x.mprt); vel = Math.max(vel, x.vel); if (x.covered) covered += 1;
    }
    return { serial, generation: g.generation, samples: win.length, ghostFrames: nGhost, maxScore: max, grade: ghostGrade(max), stepPx: step, copies, mprtBlurPx: mprt, scrollVelPx: vel, shutterCoveredPct: Math.round((covered * 100) / win.length), lostDetail: false, resetDetected: reset };
  };
  g.state = () => ({
    generation: g.generation, serial, samples: serial, score: life.score, maxScore: life.maxScore, grade: ghostGrade(life.maxScore),
    stepPx: life.stepPx, copies: life.copies, mprtBlurPx: life.mprtBlurPx, scrollVelPx: life.scrollVelPx, ghostFrames: life.ghostFrames,
    movingFrames: life.moving, shutterCoveredPct: life.moving > 0 ? Math.round((life.covered * 100) / life.moving) : 100,
  });
  return g;
}

/** The fidelity tracker's `get()`: pops, near misses, anomalies (each with its `seq`), the grade, the levels, the ghost. */
function fidelityMeter(ghost) {
  const f = {
    generation: 1, pops: 0, readbacks: 0, blankFrames: 0, blankProbes: 0, grade: 'sharp', ppt: 1, pptEma: 1, worstPpt: 1, simPpt: 1,
    drsScale: 1, simRes: 0, dyeRes: 0, canvasW: 2360, canvasH: 1640, displayFilter: 'linear', bloomLevels: 0, childActive: false,
    childSpan: 0, childBlend: 0, source: 'jets', lastScore: 0, gpuReady: true, spatial: { valid: false },
  };
  let popSeq = 0, nearSeq = 0, anomSeq = 0, events = [], nearMisses = [], anomalies = [];
  const meter = {
    f,
    pop: (ev) => { f.pops += 1; f.lastScore = ev.score; events.push({ seq: ++popSeq, ...ev }); if (events.length > 32) events.shift(); },
    near: (ev) => { nearMisses.push({ seq: ++nearSeq, suppressed: true, ...ev }); },
    anomaly: (ev) => { anomalies.push({ seq: ++anomSeq, ...ev }); },
    reset: () => { f.generation += 1; f.pops = f.readbacks = f.blankFrames = f.blankProbes = 0; popSeq = nearSeq = anomSeq = 0; events = []; nearMisses = []; anomalies = []; },
    get: () => ({
      ...structuredClone(f), ghostGeneration: ghost.generation, ghostSerial: ghost.state().serial,
      events: structuredClone(events), nearMisses: structuredClone(nearMisses), anomalies: structuredClone(anomalies), ghost: ghost.state(),
    }),
  };
  return meter;
}

/**
 * A pane's GPU card (gpu-monitor.js and the painters' own numbers). `piped`: the timer's pipe, read with `_readSamplesSince`
 * and counted by sequence; otherwise the card says its last numbers each time it is asked.
 */
function gpuCard({ piped = true } = {}) {
  const c = { gen: 1, frameSeq: 0, pollSeq: 0, fenceSeq: 0, sampleSeq: 0, samples: [], card: {} };
  c.frame = (ms) => {
    c.frameSeq += 1; c.pollSeq += 1;
    if (ms === null) return;
    c.fenceSeq += 1; c.sampleSeq += 1;
    c.samples.push({ seq: c.sampleSeq, ms, sourceFrame: c.frameSeq });
    if (c.samples.length > 64) c.samples.shift();
  };
  c.late = (ms, framesAgo) => { c.sampleSeq += 1; c.samples.push({ seq: c.sampleSeq, ms, sourceFrame: Math.max(1, c.frameSeq - framesAgo) }); };
  c.foreign = (ms, source) => { c.sampleSeq += 1; c.samples.push({ seq: c.sampleSeq, ms, sourceFrame: c.frameSeq, source }); };
  c.get = () => {
    if (!piped) return { ...c.card };
    const last = c.samples.length ? c.samples[c.samples.length - 1] : null;
    const read = (since, gen) => (gen === c.gen ? c.samples.filter((s) => s.seq > since).map((s) => ({ ...s })) : []);
    return {
      gpuGeneration: c.gen, gpuFenceGen: c.gen, gpuFrameSeq: c.frameSeq, gpuSampleSeq: c.sampleSeq, gpuFencePollSeq: c.pollSeq,
      gpuFenceSeq: c.fenceSeq, gpuMs: last ? last.ms : 0, gpuSampleFrame: last ? last.sourceFrame : 0, ...c.card,
      ...(c.readable === false ? {} : { _readSamplesSince: read }),   // (`readable` false: a pipe told by its last sample alone)
    };
  };
  return c;
}

// ---- the hosts -----------------------------------------------------------------------------------------------------

const PAGE_URL = 'https://yaroslavvb.github.io/orbiflow/#k=*632&print=jets';
const UA_TABLET = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 15; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

/** The skips of a troubled stretch: one of each kind the sync meter tells, and the slow frames beside them. */
const TROUBLE = [
  { kinds: ['late'], cause: "handed over 9.1 ms after the frame's time", handedMs: 9.1, primary: 'handover' },
  { kinds: ['held'], cause: 'the picture came late to the screen', shownMs: 12.4, primary: 'shown-held' },
  { kinds: ['lost'], cause: 'a picture never reached the screen', primary: 'shown-lost' },
  { kinds: ['gpu'], cause: 'the GPU missed the frame budget', gpuMs: 19.2, primary: 'gpu' },
  { kinds: ['late'], cause: 'frame work took 21.4 ms; disc.draw 14.1 ms', workMs: 21.4, budgetMs: 16.7, primary: 'work-overrun' },
  { kinds: ['late'], cause: 'the frame clock came 12 ms late', clockMs: 12, primary: 'clock' },
  { kinds: ['late', 'cadence'], cause: 'wheel-cadence: motion paused and caught up', primary: 'wheel-cadence' },
  { kinds: ['screen'], cause: 'the screen did not show a frame handed over in time', n: 2, refreshes: 2, primary: 'screen' },
  { kinds: ['work'], cause: 'frame work exceeded the frame budget', workMs: 18.9, primary: 'work-overrun' },
  { kinds: ['late'], cause: 'late', primary: 'unknown' },
  { kinds: ['cadence'], cause: 'drag-cadence', primary: 'drag-cadence' },
  { kinds: ['late', 'screen'], cause: 'the old picture stayed', primary: 'screen' },
  { kinds: ['handover'], cause: "handed over 11.6 ms after the frame's time", handedMs: 11.6, primary: 'handover' },
];

/** The causes an older meter told in words alone (no `kinds`): each way `normalizeCause` reads one. */
const WORDS = [
  { cause: 'gpu', primary: 'gpu' },
  { cause: 'frame work took 18.2 ms', primary: 'work-overrun' },
  { cause: 'below 60 Hz cadence', primary: 'drag-cadence' },
  { cause: 'shown late by the browser', primary: 'shown-held' },
  { cause: 'never reached the screen', primary: 'shown-lost' },
  { cause: 'the old picture stayed', primary: 'screen' },
  { cause: 'frame clock', primary: 'clock' },
  { cause: 'handed over late', primary: 'handover' },
  { cause: '', gpuQueueMs: 6.5, primary: 'gpu' },
  { cause: '', workMs: 22.5, budgetMs: 16.7, primary: 'work-overrun' },
  { cause: '', handoverMs: 8.25, primary: 'handover' },
  { cause: '', clockMs: 9.5, primary: 'clock' },
  { cause: 'zoom-cadence after a pinch', primary: 'zoom-cadence' },
  { cause: '', primary: 'unknown' },
];

/** The host wired as src/page-telemetry.js wires the logger, on a tablet's browser, as one visit of some minutes. */
function runPage() {
  const clock = makeClock();
  const win = eventTarget({ innerWidth: 1180, innerHeight: 820, devicePixelRatio: 2, matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) });
  const doc = eventTarget({ visibilityState: 'visible', hidden: false });
  let longTasks = null;
  class LongTaskObserver {
    static supportedEntryTypes = ['longtask'];
    constructor(cb) { longTasks = cb; }
    observe() {}
    disconnect() {}
  }
  const globals = {
    performance: { now: clock.perfNow }, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, crypto: stubCrypto(),
    window: win, document: doc, screen: { width: 1180, height: 820 }, PerformanceObserver: LongTaskObserver,
  };
  return withGlobals(globals, () => {
    const sent = [], calls = [];
    const storage = memoryStorage({ [SKIP_LOG_DEVICE_ID_KEY]: 'dev_pin0000000000a' });
    const session = memoryStorage({ 'orbiflow.lastHidden': JSON.stringify({ ts: T0 - 4200, sig: '*632', print: 'jets', url: PAGE_URL, sessionId: 'ses_before' }) });
    const sync = syncMeter(clock), ghost = ghostMeter(), fid = fidelityMeter(ghost);
    // (a pipe for each painter, as the page has one in fluid-gl.js and one in gpu-monitor.js's chain timer; `card` is the
    //  one the page reads now, as activeGpuMetrics() chooses)
    const chain = gpuCard(), fluid = gpuCard();
    let card = chain;
    const view = { sig: '*632', kind: 'S', print: 'jets', chart: 'globe', mode: 'pattern', jetsLook: 'ink', zoom: 1, tier: 0, toy: false, decomposing: false, playing: false, url: '#k=*632&print=jets' };
    const ui = { mainTab: 'pattern', theme: 'dark', framed: false, marksOn: true, full: false, visc: 0.0008, multiscale: true, fluidMode: '', toplineOn: true, sharpnessGrade: 'sharp', quality: 'auto', cssPx: '1180x760', catalogOpen: false, catalogCat: '', printMenuOpen: false, printTuning: false, viewsNoteOpen: false, infoOpen: false, zipOpen: false, unfoldOpen: false, focused: true, hidden: false, idleSleep: false };
    let hash = '#k=*632&print=jets', phase = { phase: 'rest', jsMs: 2.75, stage: 'disc.draw', resChanged: false }, play = null;
    const gov = { mode: 'auto', reason: 'steady', latched: false, gpuClass: 'tablet', recentGpuSkipPct: 1.256 };
    const pacer = { div: 1, drawHz: 60 };
    const latency = { medianMs: 16.67, p95Ms: 18.123, p99Ms: 25.5, worstMs: 41.2, recentFps: 59.4, medianFps: 60 };
    const stages = { 'disc.draw': { mean: 3.21, p95: 6.4, max: 11.2, n: 120 }, weave: { mean: 1.05, p95: 2.5, max: 4.75, n: 120 }, 'fluid.step': { mean: 0.12, p95: 0.2, max: 0.25, n: 120 } };
    const surface = { nonFiniteVerts: 0, zeroAreaTris: 3, maxCuffGap: 0.00125, glErr: 0 };
    const paint = { strokes: 0, radius: 18.5, force: 0.62, speed: 140.25, seen: [0.1, 0.5, 0.9], ink: '#ff8800', last: { radius: 17.25 } };

    const L = createSkipLogger({
      storage, sessionStorage: session, now: clock.now, perfNow: clock.perfNow,
      navigator: { userAgent: UA_TABLET, maxTouchPoints: 5, webdriver: false }, location: null,
      hostname: 'yaroslavvb.github.io', protocol: 'https:', origin: 'https://yaroslavvb.github.io',
      search: `?skiplog=${ENDPOINT}&device=pin-tablet`, hash, getLocationUrl: () => PAGE_URL,
      send: (endpoint, body) => { sent.push({ endpoint, body }); },
      getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(), getSyncWindowMax: (since, opts) => sync.windowMax(since, opts),
      getLatency: () => ({ ...latency }), getPerfStages: () => structuredClone(stages),
      getFidelity: () => fid.get(), getGhostWindowMax: (since, opts) => ghost.windowMax(since, opts),
      getGovernor: () => ({ ...gov }), getMarkFace: () => '60 fps · sharp', getPacer: () => ({ ...pacer }),
      getFluidStats: () => ({ swipeSurrogateActive: false, swipeSurrogateFrames: 0 }), getZoom: () => view.zoom,
      getWheelKind: () => 'trackpad', getPlaySummary: () => play, getPaintState: () => ({ ...paint }), getUiState: () => ({ ...ui }),
      getBuildId: () => 'build-pin', getBuildTs: () => '2026-12-13T09:00:00Z', getBuildMark: () => 'pin',
      getAddressHash: () => hash, getView: () => ({ ...view }), getDeviceClass: () => gov.gpuClass, getGpuRenderer: () => 'Apple GPU',
      getGpuMetrics: () => card.get(), getSurfaceStats: () => ({ ...surface }), getFramePhase: () => ({ ...phase }),
      onTabReturn: (info) => { calls.push(['tab-return', info]); }, onNoopClick: (detail) => { calls.push(['noop', detail]); },
    });
    const pattern = paneTarget({ left: 0, top: 60, width: 1180, height: 760 });
    let painting = false;
    L.attachGestureCapture({ patternEl: pattern, getPatternRect: () => pattern.getBoundingClientRect(), isPainting: () => painting });

    let beat = 0;
    const frames = (n, each = null) => {
      for (let i = 0; i < n; i++) {
        clock.advance(beat++ % 3 === 2 ? 16 : 17);
        const o = (each && each(i)) || {};
        sync.beat(o);
        if (o.ghost !== undefined) ghost.sample(o.ghost, o.ghostDetail);
        card.frame(o.gpuMs === undefined ? 3.4 + (beat % 5) * 0.25 : o.gpuMs);
        if (o.draw !== false) L.noteFrameRendered(card.get(), { pane: 'pattern', ...(o.seq ? { consumedInputSeq: o.seq } : {}) });
      }
    };
    const skip = (k) => { sync.skip(TROUBLE[k % TROUBLE.length]); L.onSkipsChanged(); };

    // 1. The tab comes back 4.2 s after it was hidden, as a reload; the view is the first: its visit's breadcrumb (2 s).
    chain.card = { source: 'chain-gl', timerSupported: true, fboPasses: 4, drawCalls: 18, cuspCount: 6, bloomLevels: 0, shutTaps: 0, renderW: 2360, renderH: 1640, totalCompiles: 14, totalFboAllocs: 9, gpuQueueMs: 0.75, gpuInFlight: 1, lifetimeGpuQueueMsMax: 2.5, gpuMsMax: 6.75 };
    L.onViewChange('init');
    frames(130, (i) => { if (i === 5) L.recordViewSwitchMs(41.27); if (i === 9) L.recordViewSwitchMs(12.5); return { ghost: 0.05 }; });

    // 2. Play, and every trouble the meters know, until the hand has rested 8 s (idle).
    view.playing = true;
    play = { kind: 'go', v: 0.2025, spin: 0.01234, pan: 0, kept: 41, anew: 3, slipped: 1, avoiding: true, laps: 2, led: { turn: 0.25 }, dirDeg: 37.25 };
    phase = { phase: 'play', jsMs: 6.25, stage: 'disc.draw', resChanged: false };
    L.recordEvent('play', { to: 'on', startedAt: clock.perfNow() - 2.5 });
    L.recordPlayControl();
    const seqPlay = L.getInputSeq();
    fluid.card = { source: 'fluid-gl', timerSupported: true, fboPasses: 9, drawCalls: 31, simRes: 256, dyeRes: 1024, childActive: true, childRes: 128, bloomLevels: 3, shutTaps: 6, renderW: 2360, renderH: 1640, compiledThisFrame: 2, totalCompiles: 5, fboAllocThisFrame: true, totalFboAllocs: 3, gpuQueueMs: 0.75, gpuInFlight: 1, lifetimeGpuQueueMsMax: 4.25, gpuMsMax: 9.5, gpuMissingResults: 1, gpuDisjointCount: 0, gpuTimedOutResults: 0 };
    card = fluid;
    fid.f.source = 'fluid-gl'; fid.f.simRes = 256; fid.f.dyeRes = 1024; fid.f.bloomLevels = 3; fid.f.childActive = true; fid.f.childSpan = 0.4567; fid.f.childBlend = 0.25;
    fid.f.spatial = { valid: true, imgSharpness: 0.8123, centerSharpness: 0.9, edgeSharpness: 0.7, centerBlurRatio: 1.05, lumaMean: 0.45, lumaStd: 0.2, flatFrac: 0.1, whiteFrac: 0.02, blackFrac: 0.01, seamScore: 0.003 };
    frames(250, (i) => {
      if (i === 0) L.noteCameraFrame(3.2, 0.0012);
      if (i === 1) L.noteFrameHanded({ pane: 'pattern', consumedInputSeq: seqPlay });
      if (i === 2) L.noteFrameShown({ pane: 'pattern', consumedInputSeq: seqPlay });
      if (i >= 30 && i < 225 && i % 15 === 0) skip((i - 30) / 15);
      if (i === 40) { sync.slow(21.4, 'disc.draw'); for (let k = 0; k < 8; k++) sync.slow(17.5 + k * 0.25, k % 2 ? 'fluid.step' : 'disc.draw'); }
      if (i === 41) sync.slow(25.5, 'weave');
      if (i === 50) {
        fid.pop({ t: clock.perfNow(), kind: 'visual-jump', score: 0.6234, thresh: 0.4, dL: 0.31, dHF: 0.125, dFine: 0.0712, speedPx: 14.25, ppt: 1.371, tier: 0, abrupt: true, dFg: 0.1234, dSat: 0.05, dRimL: 0.2, dRimSat: 0.1, dRimC: 0.3, cv: 0.4, zeroFrac: 0.1, direction: 'in', renderPathFrom: 'gl', renderPathTo: '2d', flicker: true });
        fid.f.readbacks += 3; L.onPopsChanged();
      }
      if (i === 52) fid.near({ t: clock.perfNow(), kind: 'visual-jump', score: 0.38, thresh: 0.4, dL: 0.2, dHF: 0.05, dFine: 0.01, speedPx: 9, ppt: 1.2, reason: 'refractory' });
      if (i === 60) {
        fid.anomaly({ t: clock.perfNow(), kind: 'drag-cadence-jerk', severity: 'low', cv: 0.41234, zeroFrac: 0.25, maxStepPx: 13.37, meanStepPx: 4.444, streak: 3 });
        L.onAnomalyChanged();
      }
      if (i === 64) {
        // (each of the card's numbers falls: those kept as the episode's most stay, those kept as its last follow)
        fluid.card = { ...fluid.card, shutTaps: 4, fboPasses: 7, drawCalls: 27, simRes: 192, dyeRes: 768, childRes: 96, bloomLevels: 2, renderW: 1888, renderH: 1312, compiledThisFrame: 0, totalCompiles: 7, fboAllocThisFrame: false, totalFboAllocs: 4, gpuMissingResults: 2, gpuDisjointCount: 1, gpuTimedOutResults: 1, gpuInFlight: 3, gpuQueueMs: 2.25 };
      }
      if (i === 70) win.fire('orbiflow:ui-noop', { detail: { control: 'print-menu', label: 'Print', reason: 'busy', sig: '*632' } });
      if (i === 75) {
        // (Safari says the page's address with it, as it was opened, and that may have somebody's drawing in it)
        win.fire('error', { message: 'Cannot read properties of null', filename: 'https://yaroslavvb.github.io/orbiflow/page.js#k=632&print=draw&drawn=1AbC', lineno: 42 });
        win.fire('unhandledrejection', { reason: new Error('context lost') });
      }
      if (i === 80) longTasks({ getEntries: () => [{ duration: 87.4 }, { duration: 132.25 }] });
      if (i === 90) {
        view.tier = 1; fid.f.drsScale = 0.8; fid.f.canvasW = 1888; fid.f.canvasH = 1312;
        L.recordTierChange({ kind: 'tier', fromTier: 0, toTier: 1, reason: 'gpu-slow', mode: 'auto', fromPx: '2360x1640', toPx: '1888x1312' });
      }
      if (i === 100) { fid.f.grade = 'soft'; fid.f.ppt = 1.62; fid.f.pptEma = 1.4; fid.f.worstPpt = 1.7; fid.f.simPpt = 1.85; L.noteGrade('soft', 1.62); }
      if (i === 110) L.recordZoom(1.18, 0.41, 0.58);
      if (i === 116) L.recordZoom(1.31, 0.42, 0.57);
      if (i === 130) L.recordViscosity(0.0008, 0.0012);
      if (i === 140) { ui.unfoldOpen = true; L.tick(); }
      if (i === 150) { hash = '#k=*632&print=jets&tc=open&rate=2'; L.tick(); }
      if (i === 170) { ui.unfoldOpen = false; L.onMotionEnd(); }
      if (i === 190) L.recordPlayMotion({ kind: 'start', v: 0.2025, ms: 1040.4, frames: 62, maxSide: 2.7451, maxSpeed: 2.99, maxAccel: 25, maxJerk: 877.3541 });
      if (i === 200) L.recordEvent('print-menu', { to: 'open' });
      return {
        ghost: i >= 120 && i < 140 ? 0.55 : 0.1, ghostDetail: { stepPx: 6.5, copies: 2, mprt: 3.25, vel: 840.5, covered: i % 2 === 0 },
        seq: seqPlay, hand: i % 15 === 0 ? 9.1 : 1.25, work: i === 40 ? 21.4 : 4.1,
      };
    });
    L.recordGhosting();
    frames(500);

    // 3. Two late answers of the fluid's timer (a frame of the episode before, another pane's), then play goes on under
    //    the chain's painter again; two skips, then the burst's 12 s.
    fluid.late(14.5, 600);
    fluid.foreign(3.25, 'surface');
    frames(5);
    chain.card = { source: 'chain-gl', timerSupported: true, fboPasses: 3, drawCalls: 12, cuspCount: 4, shutTaps: 2, renderW: 1888, renderH: 1312, totalCompiles: 16, totalFboAllocs: 11, gpuQueueMs: 1.5, gpuInFlight: 2, lifetimeGpuQueueMsMax: 3.75, gpuMsMax: 8.5 };
    card = chain;
    fid.f.source = 'jets'; fid.f.childActive = false;
    frames(800, (i) => { if (i === 60) skip(7); if (i === 90) skip(0); return { ghost: 0.08 }; });

    // 4. Another orbifold: the view's episode ends there, and the new view's visit follows.
    frames(30);
    Object.assign(view, { sig: '*2222', kind: 'S', chart: 'disc', url: '#k=*2222&print=jets', zoom: 1.31 });
    hash = '#k=*2222&print=jets';
    L.onViewChange('orbifold');
    frames(130);

    // 5. A drag with a flick and its coast, a skip in the coast, a wheel with a skip in it: rest until idle.
    pattern.fire('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 300, clientY: 400, timeStamp: clock.perfNow() });
    frames(12, (i) => { pattern.fire('pointermove', { pointerId: 7, clientX: 300 + 12 * (i + 1), clientY: 400 + 2 * (i + 1), timeStamp: clock.perfNow() }); });
    pattern.fire('pointerup', { pointerId: 7, clientX: 444, clientY: 424, timeStamp: clock.perfNow() });
    frames(20, (i) => { if (i === 8) skip(3); return { ghost: i < 10 ? 0.45 : 0.1, ghostDetail: { stepPx: 11.5, copies: 3, mprt: 5.5, vel: 1210.25 } }; });
    for (let k = 0; k < 6; k++) {
      pattern.fire('wheel', { deltaX: 0, deltaY: 4 + k, deltaMode: 0, clientX: 600, clientY: 300, timeStamp: clock.perfNow() });
      frames(1, () => (k === 2 ? (skip(5), {}) : {}));
    }
    frames(30);
    painting = true;
    pattern.fire('pointerdown', { pointerId: 9, pointerType: 'pen', clientX: 500, clientY: 500, timeStamp: clock.perfNow() });
    frames(6, (i) => { pattern.fire('pointermove', { pointerId: 9, clientX: 500 - 15 * (i + 1), clientY: 500 + 20 * (i + 1), timeStamp: clock.perfNow() }); });
    paint.strokes += 3;
    pattern.fire('pointerup', { pointerId: 9, clientX: 410, clientY: 620, timeStamp: clock.perfNow() });
    painting = false;
    frames(560);

    // 6. The governor goes up and down four times in two seconds; he marks the moment. (A meter whose windows do not
    //    say whether they hold a handover or a work time, through 7.)
    sync.opts.flags = false;
    frames(20);
    for (const [from, to] of [[1, 2], [2, 1], [1, 2], [2, 3]]) {
      view.tier = to;
      L.recordTierChange({ kind: 'drs', fromTier: from, toTier: to, reason: 'thrash', mode: 'auto', fromDrs: 1 - 0.1 * from, toDrs: 1 - 0.1 * to });
      frames(25);
    }
    fid.f.grade = 'blurry'; fid.f.ppt = 2.1; fid.f.worstPpt = 2.25;
    L.noteGrade('blurry', 2.1);
    L.recordMarker('pin-mark');
    // (a chart chosen three frames on: nothing to tell, so the logger only moves its marks on)
    frames(3);
    view.chart = 'band';
    L.onViewChange('chart');

    // 7. The tab is hidden for 1.5 s and shown again; the first frame after it closes the tab's return.
    frames(60, (i) => (i === 10 ? (L.recordAction('drag'), {}) : {}));
    doc.visibilityState = 'hidden'; doc.hidden = true;
    doc.fire('visibilitychange');
    clock.advance(1500);
    doc.visibilityState = 'visible'; doc.hidden = false;
    doc.fire('visibilitychange');
    frames(40);
    sync.opts.flags = true;

    // 8. Long play: the periodic episodes, one with a skip and one smooth. He names the device on the way.
    frames(4200, (i) => {
      if (i === 600) skip(1);
      if (i === 900) L.setDeviceName('pin-tablet-2');
      if (i === 1200) { sync.slow(19.5, 'disc.draw'); skip(4); }
      return {};
    });

    // 9. The meters begin again (as page-meter.js resets them: the logger first), and a skip in the new generation; the
    //    card's pipe now tells its last sample alone. Then two blank screens and nothing else: the bursts wait longer.
    L.onSyncReset();
    sync.reset(); ghost.reset(); fid.reset(); card.gen += 1; card.readable = false;
    frames(120, (i) => (i === 30 ? (skip(2), {}) : {}));
    frames(750);
    for (const wait of [800, 1900]) {
      fid.anomaly({ t: clock.perfNow(), kind: 'blank-screen', severity: 'high', source: 'jets' });
      L.onAnomalyChanged();
      frames(wait);
    }

    // 10. The page goes away; one episode is sent again (as a retry sends it), and the logger closes.
    frames(30, (i) => (i === 3 ? (skip(6), {}) : {}));
    win.fire('pagehide');
    const firstBurst = L.list().find((r) => r.reason === 'burst');
    if (firstBurst) L.retryEpisode(firstBurst.episodeId);
    L.close();
    return { sent, stored: storage.getItem(SKIP_LOG_STORAGE_KEY), calls };
  });
}

/** A host with none of the page's windows, cursor, pipe, window or document: a phone's browser, sending in batches. */
function runBare() {
  const clock = makeClock();
  return withGlobals({ performance: { now: clock.perfNow }, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, crypto: stubCrypto() }, () => {
    const sent = [];
    const storage = memoryStorage();
    const sync = syncMeter(clock, { handover: 'number', fps: 58.75, generation: false }), ghost = ghostMeter(), fid = fidelityMeter(ghost);
    const card = gpuCard({ piped: false });
    const view = { sig: '*333', kind: 'S', print: 'pebbles', chart: 'disc', mode: 'pattern', jetsLook: '', zoom: 1, tier: 0, toy: false, decomposing: false, playing: false, url: '#k=*333' };
    let ui = { mainTab: 'surface', theme: 'light', marksOn: false, noopClicks: 0 };

    const L = createSkipLogger({
      storage, sessionStorage: null, now: clock.now, perfNow: clock.perfNow,
      navigator: { userAgent: UA_PHONE, maxTouchPoints: 5, webdriver: false }, location: null,
      hostname: 'pin.spacesheep.app', protocol: 'https:', origin: 'https://pin.spacesheep.app', search: '', hash: '',
      defaultEndpoint: ENDPOINT, batchDelayMs: 15000, send: (endpoint, body) => { sent.push({ endpoint, body }); },
      getSync: () => sync.stats(), getFidelity: () => fid.get(), getView: () => ({ ...view }), getUiState: () => ui,
      getGpuMetrics: () => card.get(), getDeviceClass: () => 'phone', getGpuRenderer: () => 'ANGLE (ARM, Mali-G710, OpenGL ES 3.2)',
      getPerfStages: () => [{ name: 'pebbles', mean: 0.05, p95: 0.1, max: 0.2, n: 30 }, { name: 'idle', mean: 0, p95: 0, max: 0, n: 0 }],
    });
    const surface = paneTarget({ left: 10, top: 20, width: 400, height: 300 });
    const cut = { dataset: { cut: '3' } };
    const slider = { tagName: 'INPUT', type: 'range', id: 'len3', value: '1.5', defaultValue: '1.25', closest: () => cut };
    const cards = eventTarget();
    L.attachGestureCapture({ surfaceEl: surface, cardsEl: cards });

    let beat = 0;
    const frames = (n, each = null) => {
      for (let i = 0; i < n; i++) {
        clock.advance(beat++ % 3 === 2 ? 16 : 17);
        const o = (each && each(i)) || {};
        sync.beat(o);
        if (o.ghost !== undefined) {
          ghost.sample(o.ghost, o.ghostDetail);
          if (o.ghost >= 0.15) L.recordGhosting();
        }
      }
    };
    const skip = (ev) => { sync.skip(ev); L.onSkipsChanged(); };

    // 1. The first view, and its visit.
    card.card = { source: 'disc', gpuMs: 2.5, gpuMsMax: 4.25, gpuMsP95: 3.75, gpuQueueMs: 0.5, gpuQueueMsMax: 1.25, gpuInFlight: 1, fboPasses: 2, drawCalls: 7, compiles: 3, fboAllocs: 2, renderW: 800, renderH: 600 };
    L.onViewChange('init');
    frames(130);

    // 2. A turn of the surface by touch, a second finger that is cancelled, a slider: the frames say when it drew.
    surface.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 110, clientY: 120, timeStamp: clock.perfNow() });
    frames(10, (i) => { surface.fire('pointermove', { pointerId: 1, clientX: 110 + 9 * (i + 1), clientY: 120 + 3 * (i + 1), timeStamp: clock.perfNow() }); });
    surface.fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 200, timeStamp: clock.perfNow() });
    frames(3);
    surface.fire('pointercancel', { pointerId: 2, clientX: 300, clientY: 200, timeStamp: clock.perfNow() });
    surface.fire('pointerup', { pointerId: 1, clientX: 200, clientY: 150, timeStamp: clock.perfNow() });
    frames(15, (i) => { if (i === 4) skip({ kinds: ['late'], cause: "handed over 7.5 ms after the frame's time", handedMs: 7.5, primary: 'handover' }); });
    for (const v of ['1.5', '1.75', '2']) { slider.value = v; cards.fire('input', { target: slider }); frames(4); }
    cards.fire('change', { target: slider });
    card.card = { ...card.card, gpuMs: 6.5, gpuMsMax: 9.75, compiles: 5, compiledThisFrame: true, fboAllocs: 4, fboAllocThisFrame: 2 };
    L.noteFrameRendered(null, 'surface');
    frames(400);

    // 3. Two more handovers, with ghosts (seen through the tracker's own ghost, the host having no window of them); then
    //    one of the three told again as the clock's, and a skip of the clock: the account's causes are reconciled with
    //    the batch's.
    skip({ kinds: ['late'], cause: "handed over 8 ms after the frame's time", handedMs: 8, primary: 'handover' });
    skip({ kinds: ['late'], cause: "handed over 9 ms after the frame's time", handedMs: 9, primary: 'handover' });
    frames(800, (i) => ({ ghost: i < 40 ? 0.45 + 0.001 * i : 0.05, ghostDetail: { stepPx: 4.5, copies: 2, mprt: 1.5, vel: 320.5, covered: i % 3 === 0 } }));
    sync.shiftCause('handover', 'clock', 1);
    frames(800, (i) => (i === 30 ? (skip({ kinds: ['late'], cause: 'the frame clock came late', clockMs: 14, primary: 'clock' }), {}) : {}));

    // 4. The screen goes to 50 Hz: the skip account begins again while the frames go on. (The meter says its generation
    //    from here on.)
    sync.opts.generation = true;
    sync.restartAccount();
    frames(800, (i) => (i === 20 ? (skip({ kinds: ['screen'], cause: 'the screen did not show a frame handed over in time', primary: 'screen' }), {}) : {}));

    // 5. The meters begin again unannounced; the pops' count goes down without a new generation, then with one.
    sync.reset(); ghost.reset();
    fid.f.pops = 0;
    frames(800, (i) => {
      if (i === 15) {
        fid.pop({ t: clock.now(), kind: 'tile-pop', score: 0.45, thresh: 0.35, dL: 0.2, dHF: 0.1, dFine: 0.05, speedPx: 3.5, ppt: null });
        fid.f.blankFrames = 2; fid.f.blankProbes = 5; L.onPopsChanged();
      }
      if (i === 25) skip({ kinds: ['gpu'], cause: 'the GPU missed the frame budget', gpuMs: 22, primary: 'gpu' });
      return {};
    });
    fid.reset();
    frames(800, (i) => (i === 10 ? (fid.f.pops = 1, fid.f.blankProbes = 2, skip({ kinds: ['held'], cause: 'shown late', shownMs: 8.5, primary: 'shown-held' }), {}) : {}));

    // 6. An older meter (begun again): words for causes, no counts, skips without ids. Each word; a print changed; three
    //    frames on, a chart chosen with nothing to tell (the logger only moves its marks on); a tab.
    sync.reset();
    sync.opts.causeCounts = false; sync.opts.ids = false;
    frames(30, (i) => (i < WORDS.length ? (skip(WORDS[i]), {}) : {}));
    view.print = 'scrolls';
    L.onViewChange('print');
    frames(3);
    view.chart = 'band';
    L.onViewChange('chart');
    frames(30, (i) => (i === 5 ? (skip({ kinds: ['late', 'cadence'], cause: 'play-cadence', primary: 'play-cadence' }), {}) : {}));
    ui = { ...ui, mainTab: 'pattern' };
    L.onViewChange('tab');
    L.recordEvent('tab', { from: 'surface', to: 'pattern' });

    // 7. Smooth play for three minutes: the smooth periodic episodes, two at the period, then at the longer one. (The
    //    card stops timing: its p95 is the one it says.)
    card.card = { ...card.card, timerSupported: false };
    view.playing = true;
    L.recordEvent('play', { to: 'on' });
    frames(11000);

    // 8. Sleep after idling, and a flush asked by hand; then the logger closes, sending what waits.
    view.playing = false;
    frames(60);
    L.recordEvent('idle-sleep', { ms: 30000 });
    L.flush('idle-sleep');
    frames(30, (i) => (i === 2 ? (skip({ kinds: ['late'], cause: 'late', primary: 'unknown' }), {}) : {}));
    L.api().flush();
    L.close();
    return { sent, stored: storage.getItem(SKIP_LOG_STORAGE_KEY) };
  });
}

// ---- the hold ------------------------------------------------------------------------------------------------------

/** Where two parsed bodies first differ: a key out of order, a key missing or added, a value; null when they agree. */
function firstDifference(want, got, at = '') {
  const here = at || 'the body';
  if (want === null || got === null || typeof want !== 'object' || typeof got !== 'object') {
    return Object.is(want, got) ? null : `${here}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`;
  }
  if (Array.isArray(want) !== Array.isArray(got)) return `${here}: expected ${Array.isArray(want) ? 'a list' : 'an object'}, got ${JSON.stringify(got).slice(0, 80)}`;
  if (Array.isArray(want)) {
    for (let i = 0; i < Math.min(want.length, got.length); i++) {
      const d = firstDifference(want[i], got[i], `${at}[${i}]`);
      if (d) return d;
    }
    return want.length === got.length ? null : `${here}: expected ${want.length} items, got ${got.length}`;
  }
  const wk = Object.keys(want), gk = Object.keys(got);
  for (let i = 0; i < Math.max(wk.length, gk.length); i++) {
    if (wk[i] !== gk[i]) {
      const near = (keys) => keys.slice(Math.max(0, i - 2), i + 3).map((k) => JSON.stringify(k)).join(', ');
      const what = wk[i] === undefined ? `a key main has not, ${JSON.stringify(gk[i])}`
        : gk[i] === undefined ? `no key ${JSON.stringify(wk[i])}`
          : `${JSON.stringify(gk[i])} where main has ${JSON.stringify(wk[i])}`;
      return `${here}: key ${i + 1} is ${what} (keys in order; main's there: ${near(wk)}; these: ${near(gk)})`;
    }
    const d = firstDifference(want[wk[i]], got[gk[i]], `${at}.${wk[i]}`);
    if (d) return d;
  }
  return null;
}

const describe = (body) => {
  try {
    const o = JSON.parse(body);
    if (Array.isArray(o)) return `the list of ${o.length} entries`;
    const eps = Array.isArray(o.episodes) ? o.episodes : [o];
    return eps.map((e) => `${e.episodeId} (${e.reason})`).join(', ');
  } catch { return 'a body that is not JSON'; }
};

function holdLines(file, got, what) {
  if (WRITE) { fs.mkdirSync(FIXTURES, { recursive: true }); fs.writeFileSync(file, got.map((s) => `${s}\n`).join('')); return; }
  const want = fs.readFileSync(file, 'utf8').split('\n').slice(0, -1);
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    if (want[i] === got[i]) continue;
    let why;
    if (want[i] === undefined) why = `one more than the ${want.length} pinned: ${describe(got[i])}`;
    else if (got[i] === undefined) why = `missing: the pinned ${describe(want[i])}`;
    else {
      let d = null;
      try { d = firstDifference(JSON.parse(want[i]), JSON.parse(got[i])); } catch { d = null; }
      const at = [...want[i]].findIndex((ch, k) => ch !== got[i][k]);
      why = `${describe(want[i])}: ${d || `the same parsed, the bytes differ from character ${at}`}`;
    }
    assert.fail(`${path.relative(process.cwd(), file)}: ${what} ${i + 1} of ${want.length} differs from main's: ${why}`);
  }
}

function hold(name, out) {
  assert.deepEqual([...new Set(out.sent.map((s) => s.endpoint))], [ENDPOINT], 'every body goes to the stand-in endpoint');
  holdLines(path.join(FIXTURES, `${name}.sent.jsonl`), out.sent.map((s) => s.body), 'body');
  holdLines(path.join(FIXTURES, `${name}.stored.json`), [String(out.stored)], 'stored list');
}

test('episode pin: a host wired as the page wires the logger: every body sent and the list stored, byte for byte', () => {
  const out = runPage();
  hold('page', out);
  assert.deepEqual(out.calls.map((c) => c[0]), ['tab-return', 'noop', 'tab-return'], 'the logger told the page of both tab returns and the no-op');
});

test('episode pin: a bare host (no windows, no GPU pipe, a batching transport): every body and the list, byte for byte', () => {
  hold('bare', runBare());
});
