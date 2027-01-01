import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createSkipLogger,
  parseSkipLogParam,
  normalizeEndpoint,
  summarizeSkipReports,
  DEFAULT_TELEMETRY_ENDPOINT,
  DEFAULT_DASHBOARD_URL,
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_OUTBOX_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  SKIP_LOG_DEVICE_ID_KEY,
  SKIP_LOG_DEVICE_NAME_KEY,
} from '../src/skip-log.js';
import { createTelemetryTransport, quietTimer } from '../src/skip-log-capture.js';
import { RELEASE_SOURCES } from '../src/release-turn.js';
import { createSkipLogServer } from '../tools/skip-log-server.mjs';
import { normalizeCause, compactReportForStorage, resolvePrimaryAction } from '../src/skip-log-format.js';
import { createPlayController } from '../src/play-controller.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { makeModel, parseSignature } from '../src/model.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { withPage } from './support/page-of.js';
import { pageSrc } from './support/page-src.js';

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _map: m,
  };
}

function makeFakeElement(rect = { left: 100, top: 50, width: 400, height: 400 }) {
  const listeners = new Map();
  let rectCalls = 0;
  return {
    rectCalls: () => rectCalls,
    getBoundingClientRect() {
      rectCalls++;
      return { ...rect };
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatch(type, ev) {
      for (const fn of (listeners.get(type) || []).slice()) fn(ev);
    },
  };
}

test('skip-log: parses ?skiplog= query/hash params and normalizes endpoints safely', () => {
  assert.equal(parseSkipLogParam('?skiplog=http://m5:31089/log', ''), 'http://m5:31089/log');
  assert.equal(parseSkipLogParam('', '#k=*432&skiplog=http://m5:31089/log'), 'http://m5:31089/log');
  assert.equal(parseSkipLogParam('?skiplog=off', ''), '');
  assert.equal(parseSkipLogParam('?skiplog=none', ''), '');
  assert.equal(parseSkipLogParam('?skiplog=default', ''), 'default');
  assert.equal(parseSkipLogParam('?foo=bar', '#k=3333'), null);
  assert.equal(normalizeEndpoint('https://log.example.com/log'), 'https://log.example.com/log');
  assert.equal(normalizeEndpoint('/log'), '/log');
  assert.equal(normalizeEndpoint('javascript:alert(1)'), '');
  assert.equal(DEFAULT_TELEMETRY_ENDPOINT, 'https://fn-telemetry.mathornament.workers.dev/api/ingest');
  assert.equal(DEFAULT_DASHBOARD_URL, 'https://fn-telemetry.mathornament.workers.dev/');
  assert.equal(SKIP_LOG_STORAGE_KEY, 'orbiflow.skipLog.v1');
  assert.equal(SKIP_LOG_ENDPOINT_KEY, 'orbiflow.skipLog.endpoint');
  assert.equal(SKIP_LOG_DISABLED_KEY, 'orbiflow.skipLog.disabled');
  assert.equal(SKIP_LOG_DEVICE_ID_KEY, 'fn.skipLog.deviceId');
  assert.equal(SKIP_LOG_DEVICE_NAME_KEY, 'fn.skipLog.deviceName');
});

test('skip-log: zero-skip fast path writes nothing, non-zero skips record deltas, actions, view transitions, and beacon delivery', () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 1000;
  let syncState = { skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: 0.7, slowFrames: 0, events: [] };
  let viewState = { sig: '*432', kind: 'S', print: 'jets', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=*432&print=jets' };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    search: '?skiplog=http://m5:31089/log',
    hash: '',
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => viewState,
    getDeviceClass: () => 'desktop',
    getGpuRenderer: () => 'Apple M5 Max',
    send: (ep, body) => sent.push({ ep, body: JSON.parse(body) }),
  });

  assert.equal(logger.getEndpoint(), 'http://m5:31089/log');
  assert.equal(storage.getItem(SKIP_LOG_ENDPOINT_KEY), 'http://m5:31089/log');

  // 0 skips -> no storage write, no beacon
  assert.equal(logger.flush('manual'), null);
  assert.equal(logger.list().length, 0);
  assert.equal(sent.length, 0);
  assert.equal(storage.getItem(SKIP_LOG_STORAGE_KEY), null);

  // Record user dragging and 3 skips occurring
  logger.onViewChange('init');
  clock += 500;
  logger.recordAction('drag');
  clock += 600;
  logger.recordAction('zoom');
  syncState = {
    skips: 3,
    fps: 57.2,
    clockHz: 60,
    by: 'handover',
    handoverMs: 14.2,
    slowFrames: 2,
    events: [
      { cause: 'handover', handoverMs: 12.1 },
      { cause: 'clock', handoverMs: 14.2 },
      { cause: 'handover', handoverMs: 8.4 },
    ],
  };

  // Switching views flushes the previous view's 3 skips automatically
  viewState = { sig: '*iii', kind: 'H', print: 'jets', chart: 'klein', zoom: 1, tier: 0, playing: true, url: '#k=*iii&print=jets&chart=klein' };
  logger.onViewChange('orbifold');

  assert.equal(logger.list().length, 1);
  assert.equal(sent.length, 1);
  const r0 = logger.list()[0];
  assert.equal(r0.sig, '*432');
  assert.equal(r0.print, 'jets');
  assert.equal(r0.chart, 'globe');
  assert.equal(r0.skips, 3);
  assert.equal(r0.causes.handover, 2);
  assert.equal(r0.causes.clock, 1);
  assert.equal(r0.maxHandoverMs, 14.2);
  assert.deepEqual(r0.actions, ['zoom', 'drag']);
  assert.equal(r0.device.gpu, 'Apple M5 Max');

  // Next 2 skips on *iii/klein record only delta=2 and include implicit 'play' action
  clock += 2000;
  syncState = {
    ...syncState,
    skips: 5,
    events: [...syncState.events, { cause: 'handover', handoverMs: 9.5 }, { cause: 'handover', handoverMs: 11.0 }],
  };
  logger.recordPlayMotion({ kind: 'start', v: 0.2025, ms: 1040, frames: 62, maxSide: 2.745, maxSpeed: 2.99, maxAccel: 25, maxJerk: 877.354 });
  const r1 = logger.flush('manual');
  assert.equal(r1.sig, '*iii');
  assert.equal(r1.chart, 'klein');
  assert.equal(r1.skips, 2);
  assert.ok(r1.actions.includes('play'));
  assert.ok(!r1.actions.includes('play-motion'));
  assert.equal(r1.trace.find(s => s.op === 'play-motion').maxJerk, 877.354);

  const sum = logger.summary();
  assert.equal(sum.totalSkips, 5);
  assert.equal(sum.episodes, 2);
  assert.equal(sum.byView[0].sig, '*432');
  assert.equal(sum.byView[0].skips, 3);

  // Turning off endpoint clears persisted endpoint
  assert.equal(logger.setEndpoint('off'), '');
  assert.equal(storage.getItem(SKIP_LOG_ENDPOINT_KEY), null);
  logger.clear();
  assert.equal(logger.list().length, 0);
  logger.close();
});

test('skip-log: reads real vsync.js handoverMs { usual, worst }, ev.handedMs, and array slowFrames accurately', () => {
  const storage = makeMemoryStorage();
  const syncState = {
    skips: 2,
    fps: 58.1,
    clockHz: 60,
    by: 'handover',
    handoverMs: { usual: 1.4, worst: 16.8 },
    slowFrames: [{ ms: 9.2, what: 'disc.draw' }, { ms: 16.8, what: 'fluid.render' }],
    events: [
      { cause: "handed over 11.4 ms after the frame's time", handedMs: 11.4, rafLagMs: 0 },
      { cause: "handed over 16.8 ms after the frame's time", handedMs: 16.8, rafLagMs: 12.3456 },
    ],
  };
  const logger = createSkipLogger({
    storage,
    now: () => 5000,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '*532', kind: 'S', print: 'chain', chart: 'peirce', zoom: 1, tier: 0, playing: false, url: '#k=*532&chart=peirce' }),
  });
  const entry = logger.flush('manual');
  assert.ok(entry);
  assert.equal(entry.maxHandoverMs, 16.8);
  assert.deepEqual(entry.skipEvents.map(e => e.rafLagMs), [0, 12.35]);
  assert.equal(entry.handoverMaxMs, 16.8);
  assert.equal(entry.handoverUsualMs, 1.4);
  assert.equal(entry.slowFrames, 2);
  assert.equal(entry.skips, 2);
  assert.deepEqual(entry.slowNotes, ['disc.draw', 'fluid.render']);
  logger.close();
});

test('skip-log: auto-endpoint resolution for live hosts, local/webdriver suppression, and disabled flag', () => {
  const common = {
    defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT,
    attachLifecycle: false,
    getSync: () => ({ skips: 0, frames: 0 }),
  };

  // Allowlisted live hosts auto-enable when not webdriver
  const gh = createSkipLogger({ ...common, storage: makeMemoryStorage(), hostname: 'yaroslavvb.github.io', webdriver: false });
  assert.equal(gh.getEndpoint(), DEFAULT_TELEMETRY_ENDPOINT);
  assert.equal(gh.getHost(), 'github-pages');
  gh.close();

  const ss = createSkipLogger({ ...common, storage: makeMemoryStorage(), hostname: 'app-123.spacesheep.app', webdriver: false });
  assert.equal(ss.getEndpoint(), DEFAULT_TELEMETRY_ENDPOINT);
  assert.equal(ss.getHost(), 'spacesheep');
  ss.close();

  // Webdriver / localhost / file: stay off by default
  const wd = createSkipLogger({ ...common, storage: makeMemoryStorage(), hostname: 'yaroslavvb.github.io', webdriver: true });
  assert.equal(wd.getEndpoint(), '');
  wd.close();

  const loc = createSkipLogger({ ...common, storage: makeMemoryStorage(), hostname: '127.0.0.1', webdriver: false });
  assert.equal(loc.getEndpoint(), '');
  assert.equal(loc.getHost(), 'local');
  loc.close();

  // ?skiplog=off sets disabled flag, ?skiplog=on clears it
  const st = makeMemoryStorage();
  const off = createSkipLogger({ ...common, storage: st, hostname: 'yaroslavvb.github.io', search: '?skiplog=off', webdriver: false });
  assert.equal(off.getEndpoint(), '');
  assert.equal(st.getItem(SKIP_LOG_DISABLED_KEY), '1');
  assert.equal(st.getItem(SKIP_LOG_ENDPOINT_KEY), null);
  off.close();

  // Subsequent visit without param respects disabled flag
  const stillOff = createSkipLogger({ ...common, storage: st, hostname: 'yaroslavvb.github.io', webdriver: false });
  assert.equal(stillOff.getEndpoint(), '');
  stillOff.close();

  // ?skiplog=on re-enables defaultEndpoint
  const backOn = createSkipLogger({ ...common, storage: st, hostname: 'yaroslavvb.github.io', hash: '#k=3333&skiplog=on', webdriver: false });
  assert.equal(backOn.getEndpoint(), DEFAULT_TELEMETRY_ENDPOINT);
  assert.equal(st.getItem(SKIP_LOG_DISABLED_KEY), null);

  // setEndpoint('off') vs setEndpoint(url) preserves disabled flag semantics
  assert.equal(backOn.setEndpoint('off'), '');
  assert.equal(st.getItem(SKIP_LOG_DISABLED_KEY), '1');
  assert.equal(st.getItem(SKIP_LOG_ENDPOINT_KEY), null);
  assert.equal(backOn.setEndpoint('https://custom.example/ingest'), 'https://custom.example/ingest');
  assert.equal(st.getItem(SKIP_LOG_DISABLED_KEY), null);
  assert.equal(st.getItem(SKIP_LOG_ENDPOINT_KEY), 'https://custom.example/ingest');
  backOn.close();
});

test('skip-log: device identity, ?device= persistence, and async userAgentData high-entropy hints', async () => {
  const storage = makeMemoryStorage();
  const fakeNav = {
    userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
    userAgentData: {
      async getHighEntropyValues() {
        return {
          model: 'Pixel 9 Pro XL',
          platform: 'Android',
          platformVersion: '17',
          fullVersionList: [{ brand: 'Google Chrome', version: '158.0.1.2' }],
        };
      },
    },
  };

  let syncState = { skips: 0, frames: 25, clockHz: 60, displayHz: 60, by: 'shown', events: [] };
  const logger = createSkipLogger({
    storage,
    navigator: fakeNav,
    search: '?device=Yaroslav-Pixel9',
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'E', print: 'jets', chart: 'plane', mode: 'pan', zoom: 1, tier: 0, playing: true, url: '#3333' }),
  });

  // Wait a microtask for async getHighEntropyValues to resolve
  await Promise.resolve();
  await Promise.resolve();

  assert.ok(logger.getDeviceId().startsWith('dev_'));
  assert.ok(logger.getSessionId().startsWith('ses_'));
  assert.equal(storage.getItem(SKIP_LOG_DEVICE_ID_KEY), logger.getDeviceId());
  assert.equal(storage.getItem(SKIP_LOG_DEVICE_NAME_KEY), 'Yaroslav-Pixel9');
  assert.equal(logger.getDeviceName(), 'Yaroslav-Pixel9');

  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.deviceName, 'Yaroslav-Pixel9');
  assert.equal(ep.device.model, 'Pixel 9 Pro XL');
  assert.equal(ep.device.os, 'Android 17');
  assert.equal(ep.device.browser, 'Chrome 158');
  assert.equal(ep.device.formFactor, 'phone');

  logger.setDeviceName('Renamed');
  assert.equal(storage.getItem(SKIP_LOG_DEVICE_NAME_KEY), 'Renamed');
  logger.close();
});

test('skip-log: smooth episodes, paused mode, topStages, skipEvents, normalized causes, and idle flush', async () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 10_000;
  let syncState = {
    skips: 0,
    frames: 120,
    clockHz: 120,
    displayHz: 120,
    by: 'handover',
    handoverMs: { usual: 0.9, worst: 2.1 },
    usualMs: 1.8,
    worstMs: 3.4,
    latencyMs: 0,
    slowFrames: [],
    events: [],
  };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 9000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 25,
    attachLifecycle: false,
    app: 'cut',
    getSync: () => syncState,
    getLatency: () => ({ recentFps: 59.9, medianMs: 16.67, p95Ms: 16.72, p99Ms: 16.8, worstMs: 17.1 }),
    getPerfStages: () => ({
      'fluid.render': { mean: 1.4, p95: 2.9, max: 4.1 },
      'disc.draw': { mean: 0.2, p95: 0.25, max: 0.28 }, // below 0.3ms threshold
      'fluid.advect': { mean: 0.6, p95: 1.1, max: 1.6 },
    }),
    getAddressHash: () => '#k=*432&print=jets&jets=fill',
    getView: () => ({
      sig: '*432',
      kind: 'S',
      print: 'jets',
      chart: 'globe',
      mode: 'draw',
      jetsLook: 'fill',
      zoom: 1.5,
      tier: 1,
      toy: true,
      decomposing: false,
      playing: true,
      url: '#k=*432&print=jets',
    }),
    send: (ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');
  clock += 2000;
  logger.onMotionEnd();
  await new Promise((r) => setTimeout(r, 45));

  assert.equal(logger.list().length, 1);
  assert.equal(sent.length, 1);
  const smooth = sent[0];
  assert.equal(smooth.skips, 0);
  assert.equal(smooth.frames, 120);
  assert.equal(smooth.fps, 59.9);
  assert.equal(smooth.hz, 120);
  assert.equal(smooth.mode, 'draw');
  assert.equal(smooth.jetsLook, 'fill');
  assert.equal(smooth.toy, true);
  assert.equal(smooth.decomposing, false);
  assert.equal(smooth.startUrlHash, '#k=*432&print=jets&jets=fill');
  assert.equal(smooth.intervalP95Ms, 16.72);
  assert.deepEqual(smooth.topStages.map((s) => s.name), ['fluid.render', 'fluid.advect']);

  // Paused mode skips network send while still returning local entry
  logger.setPaused(true);
  assert.equal(logger.isPaused(), true);
  clock += 1000;
  syncState = {
    ...syncState,
    frames: 180,
    skips: 2,
    events: [
      { at: clock - 9200, first: 140, last: 142, kinds: ['held'], shownMs: 9.4, refreshes: 1, cause: 'the picture came 9.4 ms late; fluid.render 12.1 ms' },
      { at: clock - 9050, first: 165, last: 165, kinds: ['lost'], refreshes: 1, cause: 'a picture never reached the screen' },
    ],
  };
  const pausedEntry = logger.flush('manual');
  assert.ok(pausedEntry);
  assert.equal(sent.length, 1); // no new network POST while paused
  assert.equal(pausedEntry.causes['shown-held'], 1);
  assert.equal(pausedEntry.causes['shown-lost'], 1);
  assert.equal(pausedEntry.maxShownLateMs, 9.4);
  assert.equal(pausedEntry.skipEvents.length, 2);
  assert.deepEqual(pausedEntry.slowNotes, ['fluid.render 12.1 ms']);

  logger.close();
});

test('skip-log: mouse, touch and pen share the pattern and Surface bounds after a scroll', () => {
  for (const ptr of ['mouse', 'touch', 'pen']) {
    for (const kind of ['surface', 'pattern']) {
      const target = makeFakeElement();
      let clock = 1000, left = 40;
      const logger = createSkipLogger({
        storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
        flushDelayMs: 0, idleFlushDelayMs: 0, attachLifecycle: false,
        getSync: () => ({ skips: 0, frames: 30, events: [] }),
        getView: () => ({ sig: '22*∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1 }),
      });
      const rect = () => ({ left, top: 10, width: 200, height: 160 });
      logger.attachGestureCapture(kind === 'surface'
        ? { surfaceEl: target, getSurfaceRect: rect }
        : { patternEl: target, getPatternRect: rect });
      logger.onViewChange('init');
      for (left of [40, 80]) {
        for (const [type, x] of [['pointerdown', 50], ['pointermove', 150], ['pointerup', 150]]) {
          target.dispatch(type, { pointerId: 1, pointerType: ptr, clientX: left + x, clientY: 90 });
          clock += 50;
        }
        const trace = logger.flush('marker').trace[0];
        assert.equal(target.rectCalls(), 0, kind + ' ' + ptr);
        assert.equal(trace.op, kind === 'surface' ? 'surface-drag' : 'drag');
        assert.deepEqual([trace.x0, trace.y0, trace.x1, trace.y1], [0.25, 0.5, 0.75, 0.5]);
      }
      logger.close();
    }
  }
});

test('gesture timers move the quiet deadline without replacing a timer on every input', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const timeouts = t.mock.method(globalThis, 'setTimeout');
  for (const delay of [260, 280, 360, 3500, 4000]) {
    const before = timeouts.mock.callCount();
    let calls = 0;
    const timer = quietTimer(delay, () => calls++, { unref: true, clock: Date.now });
    // At 125 events/s the 260 ms wheel timer wakes during the stream.
    for (let i = 0; i < 120; i++) {
      if (i) t.mock.timers.tick(8);
      timer.reset();
    }
    assert.ok(timer.pending());
    t.mock.timers.tick(delay - 1);
    assert.equal(calls, 0);
    t.mock.timers.tick(1);
    assert.equal(calls, 1);
    assert.ok(!timer.pending());
    assert.ok(timeouts.mock.callCount() - before <= 5);
    timer.reset();
    timer.reset();
    timer.cancel();
    timer.reset();
    t.mock.timers.tick(delay);
    assert.equal(calls, 2);
    timer.reset();
    timer.cancel();
    t.mock.timers.tick(delay);
    assert.equal(calls, 2);
  }
});

// His ask of Wed 23 Dec 2026 ("drops in frames, hitches"): a report made in a timer's own moment cost a picture, one in six
// on his Pixel. The page is asked for a moment, and says when it has one (page-telemetry.js: right after a picture).
test('a report that a timer calls for is made when the page has a moment for it, once, and not after another took its place', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  t.mock.method(performance, 'now', () => Date.now());       // (the quiet timer's own clock)
  const made = (opts) => {
    const page = { asked: 0, frames: 60, log: null };
    page.log = createSkipLogger({
      storage: null, sessionStorage: null, now: Date.now, perfNow: Date.now, attachLifecycle: false, batchDelayMs: 0,
      visitDwellMs: 2000, idleFlushDelayMs: 4000, flushDelayMs: 5000,
      getSync: () => ({ skips: 0, frames: page.frames, events: [] }),
      getView: () => ({ sig: '*642', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, playing: false }),
      send: () => {}, ...opts(page),
    });
    page.log.onViewChange('init');
    return page;
  };
  const page = made((p) => ({ onReportDue() { p.asked++; } }));
  t.mock.timers.tick(2000);
  assert.equal(page.asked, 1, 'the visit is due after 2 s, and the page is asked for a moment');
  assert.equal(page.log.list().length, 0, 'nothing is made in the timer');
  assert.equal(page.log.report().reason, 'visit');
  assert.equal(page.log.report(), null, 'it is made once');
  assert.deepEqual(page.log.list().map((r) => r.reason), ['visit']);

  page.frames = 400;
  page.log.onMotionEnd();
  t.mock.timers.tick(4000);
  assert.equal(page.asked, 2, 'the quiet after a motion too');
  page.log.flush('hidden');                               // (the tab went to the back before the page had its moment)
  assert.equal(page.log.report(), null, 'what was due is in the report that was made meanwhile');
  assert.deepEqual(page.log.list().map((r) => r.reason).sort(), ['hidden', 'visit']);
  page.log.close();

  const alone = made(() => ({}));
  t.mock.timers.tick(2000);
  assert.deepEqual(alone.log.list().map((r) => r.reason), ['visit'], 'whoever gives no moment has it made at once, as before');
  alone.log.close();
});

test('wheel and camera updates retain transient grade extremes without copying frame histories', async () => {
  const { createFidelityTracker } = await import('../src/fidelity.js');
  let clock = 1000, copies = 0, samples = 0;
  const tracker = createFidelityTracker({ nowFn: () => clock });
  const report = () => tracker.get({ episode: true });
  const patternEl = makeFakeElement({ left: 100, top: 50, width: 400, height: 400 });
  const logger = createSkipLogger({
    storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
    flushDelayMs: 0, idleFlushDelayMs: 0, attachLifecycle: false, send: () => {},
    getSync: () => ({ skips: 0, frames: 30, clockHz: 120, events: [] }),
    getView: () => ({ sig: '*642', kind: 'H', print: 'jets', chart: 'disc', zoom: 1 }),
    getFidelity: () => { copies++; return report(); },
    readFidelityGrade(note) { samples++; tracker.readFidelityGrade(note); },
  });
  try {
    logger.attachGestureCapture({ patternEl });
    logger.onViewChange('init');
    const wheel = () => patternEl.dispatch('wheel', { deltaX: 10, deltaY: 5, clientX: 300, clientY: 250 });
    wheel();
    const first = copies;
    for (let i = 0; i < 120; i++) {
      clock += 8;
      if (i === 60) tracker.resetReportWindow();
      tracker.sampleMetrics({ ppt: i === 40 ? 3.5 : 1, source: 'fluid' });
      const fid = report();
      tracker.readFidelityGrade((grade, pitch) => {
        assert.equal(grade, fid.grade);
        assert.equal(pitch, fid.worstPpt ?? fid.ppt);
      });
      wheel();
      logger.recordAction('pan');
      logger.tick();
    }
    assert.ok(samples >= 360);
    assert.equal(copies, first);
    const ep = logger.flush('manual');
    assert.ok(copies > first);
    assert.equal(ep.fidWorstGrade, 'blurry');
    assert.equal(ep.fidWorstPpt, 3.5);
    assert.equal(ep.trace.filter(s => s.op === 'wheel').length, 1);
  } finally {
    logger.close();
  }
});

test('skip-log: attachGestureCapture caches rect on pointerdown only and coalesces wheel/slide traces', async () => {
  const storage = makeMemoryStorage();
  let clock = 1000;
  const patternEl = makeFakeElement({ left: 100, top: 50, width: 400, height: 400 });
  const surfaceEl = makeFakeElement({ left: 520, top: 50, width: 300, height: 300 });
  const cardsEl = makeFakeElement();

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => ({ skips: 0, frames: 30, clockHz: 60, by: 'handover', events: [] }),
    getView: () => ({ sig: '3333', kind: 'E', print: 'chain', chart: 'plane', zoom: 1, tier: 0, playing: false, url: '#3333' }),
  });

  logger.attachGestureCapture({ patternEl, surfaceEl, cardsEl, isPainting: () => false });
  logger.onViewChange('init');

  // Pointer drag on pattern: getBoundingClientRect called ONCE on pointerdown, 0 times on move/up
  patternEl.dispatch('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 150 });
  assert.equal(patternEl.rectCalls(), 1);
  clock += 50;
  patternEl.dispatch('pointermove', { pointerId: 1, clientX: 260, clientY: 200 });
  clock += 50;
  patternEl.dispatch('pointermove', { pointerId: 1, clientX: 340, clientY: 250 });
  assert.equal(patternEl.rectCalls(), 1);
  clock += 30;
  patternEl.dispatch('pointerup', { pointerId: 1, clientX: 340, clientY: 250 });
  assert.equal(patternEl.rectCalls(), 1);

  // Coalesced wheel ticks
  clock += 100;
  patternEl.dispatch('wheel', { deltaX: 0, deltaY: 60, clientX: 300, clientY: 250, ctrlKey: false });
  clock += 30;
  patternEl.dispatch('wheel', { deltaX: 10, deltaY: 80, clientX: 300, clientY: 250, ctrlKey: false });

  // Slider drag + change
  const sliderEl = {
    tagName: 'INPUT',
    type: 'range',
    id: 'len2',
    defaultValue: '1.5',
    value: '1.8',
    closest: () => ({ dataset: { cut: '2' } }),
  };
  clock += 100;
  cardsEl.dispatch('input', { target: sliderEl });
  sliderEl.value = '2.4';
  clock += 80;
  cardsEl.dispatch('input', { target: sliderEl });
  cardsEl.dispatch('change', { target: sliderEl });

  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.trace.length, 3);
  assert.equal(ep.trace[0].op, 'drag');
  assert.equal(ep.trace[0].x0, 0.25);
  assert.equal(ep.trace[0].y0, 0.25);
  assert.equal(ep.trace[0].x1, 0.6);
  assert.equal(ep.trace[0].y1, 0.5);
  assert.equal(ep.trace[0].flick, true);
  assert.equal(ep.trace[1].op, 'wheel');
  assert.equal(ep.trace[1].dx, 10);
  assert.equal(ep.trace[1].dy, 140);
  assert.deepEqual(ep.trace[2], { op: 'slide', t: 360, dt: 80, cutId: '2', param: 'len', from: 1.5, to: 2.4 });

  logger.close();
});

test('skip-log-server: accepts POST /log, persists JSONL, and serves GET /reports + HTML dashboard', async () => {
  const tmpFile = path.join(os.tmpdir(), `orbiflow-skip-log-test-${Date.now()}.jsonl`);
  const { server } = createSkipLogServer({ filePath: tmpFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const postRes = await fetch(`${base}/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        ts: Date.now(),
        sig: '*532',
        kind: 'S',
        print: 'jets',
        chart: 'globe',
        skips: 4,
        fps: 56,
        hz: 60,
        maxHandoverMs: 13.5,
        actions: ['drag'],
        causes: { handover: 4 },
        device: { deviceClass: 'tablet', vp: '1194x834', dpr: 2, gpu: 'Apple M1' },
      }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.ok, true);
    assert.equal(postJson.count, 1);

    const repRes = await fetch(`${base}/reports`);
    assert.equal(repRes.status, 200);
    const rep = await repRes.json();
    assert.equal(rep.totalSkips, 4);
    assert.equal(rep.byView[0].sig, '*532');
    assert.equal(rep.recent.length, 1);

    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('*532') && html.includes('Apple M1'));

    assert.ok(fs.existsSync(tmpFile) && fs.readFileSync(tmpFile, 'utf8').includes('*532'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
  }
});

test('skip-log: captures pops, nearMissPops, tierEvents, per-episode windowMax, live view, and pop-only flush', () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 50_000;
  let syncWinIdx = 0;
  const syncWindows = [
    { serial: 120, frames: 60, handoverMaxMs: 2.1, workMaxMs: 4.5 },
    { serial: 180, frames: 60, handoverMaxMs: 1.4, workMaxMs: 3.1 },
  ];
  let syncState = {
    skips: 0,
    frames: 60,
    clockHz: 60,
    displayHz: 120,
    by: 'handover',
    handoverMs: { usual: 0.8, worst: 29.9 }, // lifetime worst spike must NOT leak when getSyncWindowMax is wired
    usualMs: 1.5,
    worstMs: 41.2,
    slowFrames: [],
    events: [],
  };
  let viewState = {
    sig: '*238',
    kind: 'H',
    print: 'jets',
    chart: 'uhp',
    mode: 'pan',
    jetsLook: 'glow',
    zoom: 1,
    tier: 0,
    toy: false,
    decomposing: false,
    playing: false,
    url: '#k=*238&chart=uhp&print=jets',
  };
  let fidState = {
    pops: 0,
    grade: 'sharp',
    ppt: 1.2,
    pptEma: 1.2,
    worstPpt: 1.2,
    simRes: 160,
    dyeRes: 512,
    drsScale: 1,
    canvasW: 1200,
    canvasH: 900,
    displayFilter: 'catmull',
    bloomLevels: 4,
    childActive: false,
    childSpan: 0,
    childBlend: 0,
    gpuReady: true,
    source: 'fluid-h',
    readbacks: 4,
    lastScore: 0.11,
    events: [],
    nearMisses: [
      { seq: 1, t: clock - 49800, kind: 'tier-change', score: 0.115, thresh: 0.14, dL: 0.04, dHF: 0.05, dFine: 0.09, speedPx: 10, ppt: 1.2, suppressed: false, reason: 'below-threshold' },
    ],
  };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 50000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getSyncWindowMax: () => syncWindows[Math.min(syncWinIdx++, syncWindows.length - 1)],
    getFidelity: () => fidState,
    getGovernor: () => ({ mode: 'auto', reason: 'motion-anticipate', latched: false, gpuClass: 'mobile_mid', recentGpuSkipPct: 1.2 }),
    getPacer: () => ({ div: 2, drawHz: 60 }),
    getMarkFace: () => '60 fps · 120 Hz · 0 skips · 1 pop · soft · MQ',
    getBuildId: () => 'abc1234@20261207-1600',
    getView: () => viewState,
    send: (_ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');

  // Quality tier drops 0 -> 1 and causes a pop (with 0 skips!)
  clock += 300;
  viewState = { ...viewState, tier: 1 };
  logger.recordTierChange({ kind: 'tier', fromTier: 0, toTier: 1, reason: 'motion-anticipate', mode: 'auto' });
  clock += 200;
  fidState = {
    ...fidState,
    pops: 1,
    grade: 'soft',
    ppt: 1.85,
    worstPpt: 2.1,
    canvasW: 980,
    canvasH: 735,
    displayFilter: 'bilinear',
    bloomLevels: 2,
    readbacks: 6,
    lastScore: 0.27,
    events: [
      { seq: 1, t: clock - 50000, kind: 'tier-change', score: 0.27, thresh: 0.14, dL: 0.09, dHF: 0.11, dFine: 0.21, speedPx: 14, ppt: 1.85, tier: 1 },
    ],
  };
  logger.onPopsChanged();

  const ep1 = logger.flush('burst');
  assert.ok(ep1);
  assert.equal(ep1.skips, 0);
  assert.equal(ep1.pops, 1);
  assert.equal(ep1.totalPops, 1);
  assert.equal(ep1.popReadbacks, 6);
  assert.equal(ep1.tier, 1);
  assert.equal(ep1.tierMin, 0);
  assert.equal(ep1.tierMax, 1);
  assert.equal(ep1.tierChanges, 1);
  assert.equal(ep1.tierEvents[0].fromTier, 0);
  assert.equal(ep1.tierEvents[0].toTier, 1);
  assert.equal(ep1.popEvents.length, 1);
  assert.equal(ep1.popEvents[0].kind, 'tier-change');
  assert.equal(ep1.nearMissPops.length, 1);
  assert.equal(ep1.fidGrade, 'soft');
  assert.equal(ep1.fidWorstPpt, 2.1);
  assert.equal(ep1.canvasPx, '980x735');
  assert.equal(ep1.displayFilter, 'bilinear');
  assert.equal(ep1.bloomLevels, 2);
  assert.equal(ep1.handoverMaxMs, 2.1, 'must use per-episode windowMax, not lifetime worst 29.9');
  assert.equal(ep1.frameWorkMaxMs, 4.5, 'must use per-episode windowMax, not lifetime worst 41.2');
  assert.equal(ep1.buildId, 'abc1234@20261207-1600');
  assert.equal(ep1.diagnostics.pacerDiv, 2);

  // Second episode uses window[1] cleanly + user marker flush
  clock += 500;
  syncState = { ...syncState, frames: 120 };
  const ep2 = logger.recordMarker('saw flicker');
  assert.ok(ep2);
  assert.equal(ep2.reason, 'marker');
  assert.equal(ep2.pops, 0);
  assert.equal(ep2.handoverMaxMs, 1.4);
  assert.equal(ep2.frameWorkMaxMs, 3.1);
  assert.ok(ep2.trace.some((s) => s.op === 'mark' && s.note === 'saw flicker'));
  logger.close();
});

const tierStart = 1796700000000;
function tierEpisode(events, times = events.map((_, i) => 100 * (i + 1)), end = times.at(-1) + 100) {
  let elapsed = 0;
  const logger = createSkipLogger({
    storage: makeMemoryStorage(), now: () => tierStart + elapsed, perfNow: () => elapsed,
    search: '?skiplog=https://collector.test/ingest', flushDelayMs: 0, idleFlushDelayMs: 0, attachLifecycle: false,
    getSync: () => ({ frames: Math.round(elapsed * 0.06), skips: 0, fps: 60, clockHz: 60, by: 'handover' }),
    getView: () => ({ sig: '22∞', kind: 'E', print: 'draw', chart: 'ring', playing: true, url: '#k=22i&print=draw&chart=ring&rate=16' }),
    getFidelity: () => ({ drsScale: 1, pops: 0 }), send: () => {},
  });
  logger.onViewChange('init');
  events.forEach((ev, i) => { elapsed = times[i]; logger.recordTierChange(ev); });
  elapsed = end;
  const ep = logger.flush('burst');
  logger.close();
  assert.equal(ep.tierChanges, events.length);
  assert.equal(ep.tierEvents.length, Math.min(24, events.length));
  return ep;
}
const scaleStep = (fromDrs, toDrs) => ({ kind: 'lod-switch', fromDrs, toDrs });
const thrashes = ep => ep.anomalies.filter(a => a.kind === 'drs-thrash');

test('skip-log: unchanged ring Draw scale, unmeasured tiers and one-way adjustment retain raw events without a DRS warning', () => {
  const flat = tierEpisode(Array(5).fill(scaleStep(1, 1)));
  assert.deepEqual(thrashes(flat), []);
  assert.ok(flat.tierEvents.every(e => e.detail === 'drs 1->1'));
  const down = scaleStep(1, 0.8), up = scaleStep(0.8, 1);
  for (const events of [
    [down, up, down, scaleStep(0.8, 0.8)],
    [down, up, down, scaleStep(undefined, 1)],
    [down, up, down, scaleStep(0, 1)],
    [down, up, down, scaleStep('0.8', 1)],
    [{ kind: 'tier', toTier: 1 }, { kind: 'tier', toTier: 0 }, { kind: 'quality-switch' }, { kind: 'child-init' }],
    [down, scaleStep(0.8, 0.7), scaleStep(0.7, 0.6), scaleStep(0.6, 0.5)],
    [down, up, down, scaleStep(0.8, 0.6)],
  ]) assert.deepEqual(thrashes(tierEpisode(events)), []);
});

test('skip-log: four alternating changes in six seconds use the actual burst time inside a longer episode', () => {
  const down = scaleStep(1, 0.8), up = scaleStep(0.8, 1);
  assert.deepEqual(thrashes(tierEpisode([down, up, down, up], [100, 200, 300, 6101])), []);
  const ep = tierEpisode([down, up, down, scaleStep(0.8, 0.8), up, down],
    [100, 8100, 8700, 9100, 12800, 14100], 25000);
  assert.deepEqual(thrashes(ep), [{ kind: 'drs-thrash', severity: 'medium', tierChanges: 4,
    tRelMs: 14100, ts: tierStart + 14100, t: tierStart + 14100, durationMs: 6000 }]);
  const late = tierEpisode([...Array(30).fill(scaleStep(1, 1)), down, up, down, up, down, up]);
  assert.equal(thrashes(late).length, 1);
  assert.equal(thrashes(late)[0].tRelMs, 3400);
  assert.equal(late.tierChanges, 36);
  assert.deepEqual(Object.keys(ep.tierEvents[0]), ['tRelMs', 'ts', 'kind', 'fromTier', 'toTier', 'reason', 'mode',
    'detail', 'dyeRes', 'drsScale', 'canvasPx', 'childActive']);
});

test('skip-log: fluid render size oscillation is independent of dye resolution and non-fluid scale', () => {
  const down = { kind: 'render-res', areaRatio: 0.64 }, up = { kind: 'render-res', areaRatio: 1.56 };
  assert.equal(thrashes(tierEpisode([down, up, down, up])).length, 1);
  assert.deepEqual(thrashes(tierEpisode([down, up, scaleStep(1, 0.8), scaleStep(0.8, 1)])), []);
  assert.deepEqual(thrashes(tierEpisode([down, up, down, { kind: 'dye-res', fromRes: 512, toRes: 1024 }])), []);
});

test('skip-log: captures ghostWindowMax without leak, spatial stats, simPpt, drs-thrash, viewSwitchMs, and anomaly flush', () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 1796700000000;
  const syncState = { frames: 60, skips: 0, fps: 60, clockHz: 60, by: 'handover', events: [], slowFrames: [], causes: {}, handoverMs: { usual: 0.9, worst: 1.4 } };
  const ghostWins = [
    { serial: 10, samples: 12, maxScore: 0.92, grade: 'severe', stepPx: 11.4, copies: 3.3, mprtBlurPx: 11.4, scrollVelPx: 684, shutterCoveredPct: 0 },
    { serial: 15, samples: 5, maxScore: 0.05, grade: 'none', stepPx: 0.5, copies: 1, mprtBlurPx: 0.5, scrollVelPx: 30, shutterCoveredPct: 100 },
  ];
  let gwIdx = 0;

  let fidState = {
    pops: 0,
    grade: 'sharp',
    worstGrade: 'sharp',
    ppt: 1.2,
    worstPpt: 1.2,
    simPpt: 3.8,
    dyeFootprintCssPx: 1.32, peakDyeFootprintCssPx: 2.112148,
    regionPpt: { top: 1.32418, bottom: 0.654, center: 0 }, peakRegionPpt: { top: 2.112148, bottom: 1.05 },
    simRes: 192,
    dyeRes: 512,
    drsScale: 1,
    childActive: false,
    gpuReady: true,
    source: 'fluid-s',
    readbacks: 3,
    events: [],
    nearMisses: [],
    blankFrames: 2,
    spatial: {
      valid: true,
      imgSharpness: 1.12,
      centerSharpness: 0.03,
      edgeSharpness: 0.09,
      centerBlurRatio: 0.33,
      lumaMean: 0.42,
      lumaStd: 0.18,
      flatFrac: 0.25,
      whiteFrac: 0.05,
      blackFrac: 0.08,
      seamScore: 0.02,
    },
    anomalies: [
      { seq: 1, t: clock - 50000, kind: 'center-pixelated', severity: 'medium', centerBlurRatio: 0.33 },
    ],
  };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 50000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getSyncWindowMax: () => ({ serial: gwIdx + 1, handoverMs: 1.2, frameWorkMs: 2.8, shownLateMs: 0 }),
    getGhostWindowMax: () => ghostWins[Math.min(gwIdx++, ghostWins.length - 1)],
    getFidelity: () => fidState,
    getView: () => ({ sig: '*432', kind: 'S', print: 'jets', chart: 'globe', zoom: 1, tier: 0, playing: true, url: '#k=*432&print=jets&chart=globe' }),
    send: (_ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');
  logger.recordViewSwitchMs(182);
  for (let i = 0; i < 4; i++) {
    clock += 100;
    logger.recordTierChange({ kind: 'drs-snap', fromDrs: i & 1 ? 0.75 : 1, toDrs: i & 1 ? 1 : 0.75 });
  }
  logger.onAnomalyChanged();

  const ep1 = logger.flush('burst');
  assert.ok(ep1, 'anomaly/tier episodes must bypass smooth skip gate');
  assert.equal(ep1.ghostMax, 0.92);
  assert.equal(ep1.ghostGrade, 'severe');
  assert.equal(ep1.ghostStepPx, 11.4);
  assert.equal(ep1.ghostCopies, 3.3);
  assert.equal(ep1.shutterCoveredPct, 0);
  assert.equal(ep1.fidelity.simPpt, 3.8);
  assert.equal(ep1.fidelity.dyeFootprintCssPx, 1.32);
  assert.equal(ep1.peakDyeFootprintCssPx, 2.112);
  assert.deepEqual(ep1.fidelity.regionPpt, { top: 1.324, bottom: 0.654 });
  assert.deepEqual(ep1.fidelity.peakRegionPpt, { top: 2.112, bottom: 1.05 });
  assert.equal(ep1.centerBlurRatio, 0.33);
  assert.equal(ep1.blankFrames, 2);
  assert.equal(ep1.viewSwitchMs, 182);
  assert.ok(ep1.anomalyCount >= 2);
  assert.ok(ep1.anomalies.some((a) => a.kind === 'center-pixelated'));
  assert.ok(ep1.anomalies.some((a) => a.kind === 'drs-thrash'));
  assert.ok(ep1.slowNotes.some((n) => n.startsWith('ghost:severe')));
  assert.ok(ep1.slowNotes.some((n) => n.startsWith('anom:center-pixelated')));
  assert.equal(sent.length, 1);

  // Second episode sees clean window without ghosting leak
  clock += 500;
  syncState.frames = 120;
  fidState = { ...fidState, blankFrames: 0 };
  const ep2 = logger.flush('manual');
  assert.ok(ep2);
  assert.equal(ep2.ghostMax, 0.05);
  assert.equal(ep2.ghostGrade, 'none');
  assert.equal(ep2.anomalyCount, 0);
  assert.equal(ep2.anomalies.length, 0);
  logger.close();
});

test('skip-log captures per-swipe kinematics, coast tail, surrogate state, and caps at 24 per episode', () => {
  let clock = 100_000;
  const listeners = new Map();
  const target = {
    clientWidth: 400,
    clientHeight: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      listeners.get(type)?.delete(fn);
    },
  };
  const fire = (type, ev) => {
    for (const fn of listeners.get(type) || []) fn(ev);
  };

  const syncState = {
    frames: 10,
    skips: 0,
    fps: 60,
    clockHz: 120,
    handoverMs: { usual: 0.9, worst: 1.4 },
    events: [],
    slowFrames: [],
  };
  const fidState = {
    pops: 0,
    grade: 'sharp',
    worstGrade: 'sharp',
    ghost: { score: 0.02, maxScore: 0.05 },
    events: [],
    nearMisses: [],
    anomalies: [],
  };
  let fullReads = 0, motionReads = 0;
  const fluidStats = { swipeSurrogateActive: false, swipeSurrogateFrames: 0 };

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock - 90_000,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getFidelity: () => fidState,
    getFluidStats: () => { fullReads++; return fluidStats; },
    getFluidMotion: () => { motionReads++; return fluidStats; },
    getView: () => ({ sig: '*∞∞∞', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: false }),
  });

  logger.attachGestureCapture({ patternEl: target });

  // 1) Curved vertical touch flick with surrogate active and a coast skip + pop
  const readsBefore = fullReads;
  fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 600 });
  clock += 20;
  syncState.frames += 2;
  fluidStats.swipeSurrogateActive = true;
  fidState.ghost.score = 0.21;
  fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 460 });
  fluidStats.swipeSurrogateActive = false; // active only on the first move
  const latchedAt = motionReads;
  assert.ok(latchedAt > 0);
  clock += 70;
  syncState.frames += 4;
  fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 280 });
  clock += 25;
  syncState.frames += 2;
  fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 200 });
  fire('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 200 });

  assert.equal(motionReads, latchedAt, 'a swipe already marked keeps its result');
  assert.equal(fullReads, readsBefore, 'pointer capture never snapshots the engine');

  // Coast tail after release
  clock += 180;
  syncState.frames += 10;
  syncState.skips += 1;
  syncState.events.push({ first: 1, at: clock - 90_000 - 40, handedMs: 8.6, cause: 'handover late' });
  fidState.pops += 1;
  fidState.events.push({ seq: 1, t: clock - 90_000 - 40, score: 0.61 });
  fidState.ghost.score = 0.44;
  fidState.ghost.maxScore = 0.44;

  // 2) Two-finger diagonal drag closes swipe #1's coast tail cleanly
  fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 80, clientY: 160 });
  clock += 15;
  fire('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 280, clientY: 160 });
  clock += 60;
  syncState.frames += 4;
  fire('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 160, clientY: 320 });
  fire('pointermove', { pointerId: 3, pointerType: 'touch', clientX: 320, clientY: 320 });
  fire('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 160, clientY: 320 });
  fire('pointerup', { pointerId: 3, pointerType: 'touch', clientX: 320, clientY: 320 });

  assert.equal(logger.swipes().length, 1);
  fluidStats.swipeSurrogateFrames++; // active between release and the last coast sample
  const beforeFlush = fullReads;

  const ep = logger.flush('manual');
  assert.ok(fullReads > beforeFlush, 'episode detail still takes the full snapshot');
  assert.ok(ep);
  assert.equal(ep.swipes.length, 2);

  const s1 = ep.swipes[0];
  assert.equal(s1.dir, 'vert');
  assert.equal(s1.flick, true);
  assert.equal(s1.ptr, 'touch');
  assert.equal(s1.fingers, 1);
  assert.ok(s1.dist > 0.45 && s1.dist < 0.55);
  assert.ok(s1.pathLen > s1.dist);
  assert.ok(s1.straightness > 0.7 && s1.straightness < 1);
  assert.ok(s1.vMean > 3 && s1.vRelease > 1);
  assert.ok(s1.vPeakPx > 1000 && s1.stepMaxPx > 100);
  assert.equal(s1.coastMs, 180);
  assert.equal(s1.frames, 18);
  assert.equal(s1.skips, 1);
  assert.equal(s1.pops, 1);
  assert.equal(s1.ghostMax, 0.44);
  assert.equal(s1.handedMaxMs, 8.6);
  assert.equal(s1.surrogate, true);
  assert.ok(s1.firstFrameMs !== null && s1.firstFrameMs >= 0);

  const s2 = ep.swipes[1];
  assert.equal(s2.surrogate, true, 'the last sample sees the cumulative count');
  assert.equal(s2.fingers, 2);
  assert.equal(logger.swipes().length, 2);

  // 3) Episode cap at 24 swipes
  for (let i = 0; i < 30; i++) {
    fire('pointerdown', { pointerId: 10 + i, pointerType: 'mouse', clientX: 40, clientY: 40 });
    clock += 40;
    syncState.frames += 2;
    fire('pointermove', { pointerId: 10 + i, pointerType: 'mouse', clientX: 200, clientY: 40 });
    clock += 20;
    fire('pointerup', { pointerId: 10 + i, pointerType: 'mouse', clientX: 200, clientY: 40 });
  }
  const epCap = logger.flush('manual');
  assert.equal(epCap.swipes.length, 24);
  assert.equal(epCap.swipes[0].dir, 'horiz');
  logger.close();
});

test('skip-log: late WebGL device re-classification via lazy flush and refreshDevice()', () => {
  let gpuStr = '';
  let devClass = 'desktop_high';
  let clock = 10_000;
  let syncState = { skips: 1, frames: 60, clockHz: 60, by: 'handover', events: [{ first: 5, kinds: ['late'], handedMs: 8.1 }] };

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0.0.0' },
    getSync: () => syncState,
    getView: () => ({ sig: '*432', kind: 'S', print: 'jets', chart: 'globe', tier: 0, url: '#k=*432' }),
    getDeviceClass: () => devClass,
    getGpuRenderer: () => gpuStr,
  });

  // First flush before WebGL initializes logs desktop_high with empty gpu
  const epBefore = logger.flush('manual');
  assert.equal(epBefore.device.deviceClass, 'desktop_high');
  assert.equal(epBefore.device.gpuClass, 'desktop_high');
  assert.equal(epBefore.device.gpuRenderer, '');
  assert.equal(epBefore.device.gpuLabel, '');

  // WebGL initializes late with Intel UHD 630 -> reclassified to desktop_igpu lazily on flush
  gpuStr = 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)';
  devClass = 'desktop_igpu';
  clock += 1000;
  syncState = { skips: 2, frames: 120, clockHz: 60, by: 'handover', events: [{ first: 5, kinds: ['late'], handedMs: 8.1 }, { first: 40, kinds: ['late'], handedMs: 9.4 }] };
  const epLazy = logger.flush('manual');
  assert.equal(epLazy.device.deviceClass, 'desktop_igpu');
  assert.equal(epLazy.device.gpuClass, 'desktop_igpu');
  assert.equal(epLazy.device.gpuRenderer, gpuStr);
  assert.equal(epLazy.device.gpu, gpuStr);
  assert.match(epLazy.device.gpuLabel, /Intel\(R\) UHD Graphics 630/);
  assert.match(epLazy.device.autoName, /Intel\(R\) UHD Graphics 630/);

  // Explicit refreshDevice() on both logger and api() picks up subsequent changes immediately
  gpuStr = 'Apple M5 Max';
  devClass = 'desktop_high';
  assert.equal(typeof logger.refreshDevice, 'function');
  assert.equal(typeof logger.api().refreshDevice, 'function');
  const refreshed = logger.api().refreshDevice();
  assert.equal(refreshed.gpuClass, 'desktop_high');
  assert.equal(refreshed.gpuRenderer, 'Apple M5 Max');
  assert.equal(refreshed.gpuLabel, 'M5 Max');

  logger.close();
});

test('skip-log: gpuMetrics sampling, per-skip enrichment, skipBreakdown classification, and drag-cadence-jerk', () => {
  let clock = 20_000;
  let syncState = {
    skips: 0,
    frames: 10,
    clockHz: 120,
    by: 'shown',
    events: [],
    slowFrames: [],
  };
  let viewState = { sig: '*432', kind: 'S', print: 'jets', chart: 'globe', zoom: 1, tier: 1, playing: true, url: '#k=*432' };
  let fidState = { pops: 0, grade: 'sharp', events: [], nearMisses: [], anomalies: [] };
  let gpuMetrics = {
    gpuMs: 2.0,
    gpuMsP95: 3.0,
    gpuMsMax: 3.0,
    fboPasses: 24,
    drawCalls: 40,
    renderW: 1280,
    renderH: 960,
    simRes: 192,
    dyeRes: 512,
    childActive: true,
    childRes: 256,
    cuspCount: 2,
    bloomLevels: 3,
    shutTaps: 6,
    compiledThisFrame: false,
    fboAllocThisFrame: false,
    totalCompiles: 1,
    totalFboAllocs: 2,
  };
  let framePhase = { phase: 'play', jsMs: 2.1, stage: 'fluid', resChanged: false };

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock - 15_000,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => viewState,
    getFidelity: () => fidState,
    getGpuMetrics: () => gpuMetrics,
    getFramePhase: () => framePhase,
  });

  logger.onViewChange('init');

  // Tick 1: baseline smooth sample
  logger.tick();

  // Skip 1: gpuBackpressure (low jsMs < 4 + shown-held)
  clock += 100;
  gpuMetrics = { ...gpuMetrics, gpuMs: 14.5, gpuMsP95: 14.5, gpuMsMax: 14.5, fboPasses: 48, drawCalls: 72 };
  framePhase = { phase: 'play', jsMs: 2.2, stage: 'fluid.advect', resChanged: false };
  syncState = {
    ...syncState,
    skips: 1,
    frames: 30,
    events: [{ first: 15, last: 15, at: clock - 15_000, kinds: ['held'], shownMs: 11.4, refreshes: 2 }],
  };
  logger.onSkipsChanged();

  // Work on a successful frame between two skips belongs to the episode.
  gpuMetrics = { ...gpuMetrics, totalCompiles: 2, totalFboAllocs: 3 };
  logger.tick();
  // Skip 2: cpuJs (jsMs >= 8)
  clock += 100;
  gpuMetrics = { ...gpuMetrics, gpuMs: 4.1 };
  framePhase = { phase: 'drag', jsMs: 12.6, stage: 'disc.draw', resChanged: false };
  syncState = {
    ...syncState,
    skips: 2,
    frames: 45,
    events: [
      ...syncState.events,
      { first: 32, last: 32, at: clock - 15_000, kinds: ['late'], handedMs: 13.8, refreshes: 1 },
    ],
  };
  logger.onSkipsChanged();

  // Skip 3: shaderCompile (compiledThisFrame)
  clock += 100;
  gpuMetrics = { ...gpuMetrics, gpuMs: 6.2, compiledThisFrame: true, totalCompiles: 3 };
  framePhase = { phase: 'view', jsMs: 5.0, stage: 'shader', resChanged: false };
  syncState = {
    ...syncState,
    skips: 3,
    frames: 60,
    events: [
      ...syncState.events,
      { first: 48, last: 48, at: clock - 15_000, kinds: ['late'], handedMs: 9.2, refreshes: 1 },
    ],
  };
  logger.onSkipsChanged();

  // Skip 4: fboAlloc (fboAllocThisFrame)
  clock += 100;
  gpuMetrics = { ...gpuMetrics, gpuMs: 5.0, compiledThisFrame: false, fboAllocThisFrame: true, totalFboAllocs: 4 };
  framePhase = { phase: 'resize', jsMs: 5.1, stage: 'alloc', resChanged: true };
  syncState = {
    ...syncState,
    skips: 4,
    frames: 75,
    events: [
      ...syncState.events,
      { first: 62, last: 62, at: clock - 15_000, kinds: ['late'], handedMs: 8.5, refreshes: 1 },
    ],
  };
  logger.onSkipsChanged();

  // Skip 5: displayExternal (screen)
  clock += 100;
  gpuMetrics = { ...gpuMetrics, fboAllocThisFrame: false };
  framePhase = { phase: 'play', jsMs: 1.5, stage: 'present', resChanged: false };
  syncState = {
    ...syncState,
    skips: 5,
    frames: 90,
    events: [
      ...syncState.events,
      { first: 80, last: 80, at: clock - 15_000, kinds: ['screen'], refreshes: 1 },
    ],
  };
  logger.onSkipsChanged();

  // Plus a drag-cadence-jerk anomaly -> inputCadence
  fidState = {
    ...fidState,
    anomalies: [
      { seq: 1, t: clock - 15_000, kind: 'drag-cadence-jerk', severity: 'medium', cv: 1.12, zeroFrac: 0.45, maxStepPx: 22.4, meanStepPx: 8.1, streak: 12 },
    ],
  };

  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.skipEvents.length, 5);
  assert.equal(ep.skipEvents[0].phase, 'play');
  assert.equal(ep.skipEvents[0].jsMs, 2.2);
  assert.equal(ep.skipEvents[0].stage, 'fluid.advect');
  assert.equal(ep.skipEvents[0].gpuMs, 14.5);
  assert.equal(ep.skipEvents[0].fboPasses, 48);
  assert.equal(ep.skipEvents[0].compiled, false);
  assert.equal(ep.skipEvents[0].resChanged, false);
  assert.equal(ep.skipEvents[0].tier, 1);

  assert.equal(ep.skipEvents[1].compiled, false);
  assert.equal(ep.skipEvents[1].fboAlloc, false);
  assert.equal(ep.skipEvents[2].compiled, true);
  assert.equal(ep.skipEvents[3].fboAlloc, true);
  assert.equal(ep.skipEvents[3].resChanged, true);

  assert.deepEqual(ep.diagnostics.skipBreakdown, {
    cpuJs: 1,
    shaderCompile: 1,
    fboAlloc: 1,
    gpuBackpressure: 1,
    inputCadence: 0,
    displayExternal: 1,
    unknown: 0,
  });
  assert.equal(Object.values(ep.diagnostics.skipBreakdown).reduce((a, b) => a + b, 0), ep.skips);

  assert.ok(ep.gpuMetrics);
  assert.equal(ep.gpuMetrics.gpuMsMax, 14.5);
  assert.equal(ep.gpuMetrics.fboPassesMax, 48);
  assert.equal(ep.gpuMetrics.drawCallsMax, 72);
  assert.equal(ep.gpuMetrics.simRes, 192);
  assert.equal(ep.gpuMetrics.dyeRes, 512);
  assert.equal(ep.gpuMetrics.childActive, true);
  assert.equal(ep.gpuMetrics.childRes, 256);
  assert.equal(ep.gpuMetrics.cuspCount, 2);
  assert.equal(ep.gpuMetrics.bloomLevels, 3);
  assert.equal(ep.gpuMetrics.shutTaps, 6);
  assert.equal(ep.gpuMetrics.compilesInEpisode, 2);
  assert.equal(ep.gpuMetrics.fboAllocsInEpisode, 2);
  assert.equal(ep.gpuMetrics.renderW, 1280);
  assert.equal(ep.gpuMetrics.renderH, 960);

  assert.equal(ep.anomalies.length, 1);
  assert.equal(ep.anomalies[0].kind, 'drag-cadence-jerk');
  assert.equal(ep.anomalies[0].cv, 1.12);
  assert.equal(ep.anomalies[0].zeroFrac, 0.45);
  assert.equal(ep.anomalies[0].streak, 12);

  // Episode 2: 0 skips + 1 drag-cadence-jerk anomaly still triggers anomaly flush and shows up in summarizeSkipReports
  clock += 500;
  gpuMetrics = { ...gpuMetrics, gpuMs: 3.1, compiledThisFrame: false, fboAllocThisFrame: false };
  syncState = { ...syncState, frames: 120 };
  fidState = {
    ...fidState,
    anomalies: [
      ...fidState.anomalies,
      { seq: 2, t: clock - 15_000, kind: 'drag-cadence-jerk', severity: 'medium', cv: 0.92, zeroFrac: 0.35, maxStepPx: 18, meanStepPx: 6.2, streak: 10 },
    ],
  };
  const ep2 = logger.flush('manual');
  assert.ok(ep2);
  assert.equal(ep2.skips, 0);
  assert.equal(ep2.gpuMetrics.compilesInEpisode, 0);
  assert.equal(ep2.gpuMetrics.fboAllocsInEpisode, 0);
  assert.equal(ep2.diagnostics.skipBreakdown.inputCadence, 0);
  assert.equal(Object.values(ep2.diagnostics.skipBreakdown).reduce((a, b) => a + b, 0), 0);

  const sum = logger.summary();
  assert.equal(sum.totalSkips, 5);
  assert.equal(sum.totalDragCadenceJerks, 2);
  assert.equal(sum.anomalyKinds['drag-cadence-jerk'], 2);
  assert.equal(sum.skipBreakdown.inputCadence, 0);
  assert.equal(sum.skipBreakdown.gpuBackpressure, 1);
  assert.equal(sum.byView[0].dragCadenceJerks, 2);

  logger.close();
});

test('skip-log: where the very read of the device\'s store is refused (another site\'s frame), the logger is made all the same, with no store', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error("Failed to read the 'localStorage' property from 'Window': Access is denied for this document."); } });
  try {
    assert.throws(() => typeof localStorage, /Access is denied/, 'typeof does not shield from a read that throws');
    let logger = null;
    assert.doesNotThrow(() => { logger = createSkipLogger({ hostname: 'ed8be094.spacesheep.app', protocol: 'https:', webdriver: false, send: () => {} }); });
    assert.ok(logger && typeof logger === 'object');
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage;
  }
});

test('skip-log: skips 0-frame empty hidden flushes, backs off repeated anomaly bursts, and batches outgoing payloads', async () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 200_000;
  let syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [] };
  let fidState = { pops: 0, readbacks: 0, grade: 'sharp', worstGrade: 'sharp', events: [], nearMisses: [], anomalies: [] };
  let view = { sig: '22∞', kind: 'H', print: 'jets', chart: 'ring', zoom: 1, tier: 0, playing: true, url: '#k=22%E2%88%9E' };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 100_000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 25,
    idleFlushDelayMs: 0,
    batchDelayMs: 100,
    batchMaxItems: 3,
    attachLifecycle: false,
    getSync: () => syncState,
    getFidelity: () => fidState,
    getView: () => view,
    send: (_ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');

  // 1. 0-frame playing hidden flush with no skips/pops/anoms/swipes is dropped
  const emptyHidden = logger.flush('hidden');
  assert.equal(emptyHidden, null, '0-frame empty hidden flush must be skipped');
  assert.equal(sent.length, 0);

  // 2. Repeated anomaly-only bursts enqueue into batch and back off (no infinite 4s burst loop)
  for (let i = 1; i <= 3; i++) {
    clock += 1000;
    syncState.frames += 120;
    fidState.anomalies.push({ seq: i, t: clock - 100_000, kind: 'center-pixelated', severity: 'medium' });
    logger.onAnomalyChanged();
    const ep = logger.flush('burst');
    assert.ok(ep);
  }
  // 3 items hit batchMaxItems=3 -> sent together as a single { episodes: [...] } POST!
  assert.equal(sent.length, 1, '3 flushed episodes must coalesce into 1 batched network request');
  assert.ok(Array.isArray(sent[0].episodes) && sent[0].episodes.length === 3);

  // 4th anomaly-only event on the same view is backed off (no fast 25ms burst flush fires!)
  clock += 1000;
  syncState.frames += 120;
  fidState.anomalies.push({ seq: 4, t: clock - 100_000, kind: 'center-pixelated', severity: 'medium' });
  logger.onAnomalyChanged();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(sent.length, 1, '4th repeated anomaly-only event on same view must not trigger fast burst flush');

  // View change resets anomaly backoff and flushes cleanly; marker flushes queue immediately
  view = { ...view, sig: '3333', url: '#k=3333' };
  logger.onViewChange('orbifold');
  logger.recordMarker('check');
  assert.ok(sent.length >= 2, 'marker must flush queued episodes immediately');
  logger.close();
});

const release = { v: 1, source: 'touch', at: 'rim', beforePx: 8, afterPx: 5, angleDeg: 45, samples: 2, flagged: 1 };

test('skip-log: one visible release turn survives a short visit, history saves and a change of pane', () => {
  for (const source of RELEASE_SOURCES) {
    const sync = { frames: 0, skips: 0 };
    let pane = source === 'wheel' ? 'both' : 'pattern', reading;
    const logger = createSkipLogger({
      storage: null, search: '?skiplog=off', attachLifecycle: false,
      getView: () => ({ sig: '3333', print: 'jets', chart: 'disc', mode: pane === 'surface' ? 'surface' : 'pattern' }),
      getSync: () => sync, getVisiblePanes: () => pane,
      releaseTurn: { snapshot: () => reading, reset: () => { reading = null; } },
    });
    try {
      logger.onViewChange('init');
      const expected = reading = { ...release, source };
      sync.frames++;
      logger.noteFrameRendered('pattern');
      if (source === 'wheel') { pane = 'surface'; logger.onViewChange('tab'); }
      else logger.flush('periodic');
      const [ep] = logger.list();
      assert.deepEqual(ep.diagnostics.releaseTurn, expected);
      assert.deepEqual([ep.frames, ep.skips, ep.pops, ep.anomalyCount], [1, 0, 0, 0]);
      const save = row => JSON.parse(JSON.stringify(compactReportForStorage(row)));
      const stored = save(save(ep));
      assert.deepEqual(stored.releaseTurn, expected);
      for (const row of [ep, stored]) assert.equal(summarizeSkipReports([row]).byView.length, 1);
      assert.equal(reading, null);
      sync.frames++;
      assert.equal(logger.flush('marker').diagnostics.releaseTurn, undefined);
    } finally { logger.close(); }
  }
});

test('skip-log: a clean release stays measurable, an undrawn or obscured turn cannot raise a warning', () => {
  const clean = { ...release, angleDeg: 44, flagged: 0 };
  for (const [pane, frames, reading] of [['pattern', 1, clean], ['both', 0, release],
    ...['surface', 'mixed', 'covered', 'unknown'].map(p => [p, 1, release])]) {
    const logger = createSkipLogger({
      storage: null, search: '?skiplog=off', attachLifecycle: false,
      getSync: () => ({ frames, skips: 0 }), getVisiblePanes: () => pane,
      getView: () => ({ sig: '3333', print: 'jets', chart: 'disc', mode: 'pattern' }),
      releaseTurn: { snapshot: () => reading, reset() {} },
    });
    try {
      assert.equal(logger.flush('periodic'), null);
      const ep = logger.flush('marker');
      assert.deepEqual(ep.diagnostics.releaseTurn, reading === clean ? clean : undefined);
      const saved = compactReportForStorage({ frames, diagnostics: { visiblePanes: pane, releaseTurn: reading } });
      assert.equal(summarizeSkipReports([saved]).byView.length, 0);
    } finally { logger.close(); }
  }
});

test('skip-log: oversized release reports keep the turn and ring reading when a request or offline retry drops metadata', async () => {
  const ringWrap = { v:1, copies:8, period:3, colors:3, moved:3, steps:1, shift:0, probes:3, rows:94, jumps:10, hits:2 };
  for (const reason of ['request', 'outbox']) {
    const storage = makeMemoryStorage();
    const transport = createTelemetryTransport({
      storage, searchStr: '?skiplog=https://collector.test/ingest', batchDelayMs: 0,
      fetchFn: async () => ({ ok: false, status: 503 }),
    });
    try {
      transport.sendToCollector({ episodeId: 'release', print: 'jets', chart: 'ring', frames: 30, skips: 0,
        device: { padding: 'x'.repeat(reason === 'request' ? 68000 : 35000) },
        diagnostics: { visiblePanes: 'pattern', releaseTurn: release, ringWrap } });
      await new Promise(resolve => setImmediate(resolve));
      const [sealed] = JSON.parse(storage.getItem(SKIP_LOG_OUTBOX_KEY));
      const { diagnostics } = JSON.parse(sealed);
      assert.equal(diagnostics.transportTrim.reason, reason);
      assert.equal(diagnostics.visiblePanes, 'pattern');
      assert.deepEqual(diagnostics.releaseTurn, release);
      assert.deepEqual(diagnostics.ringWrap, ringWrap);
    } finally { transport.close(); }
  }
});

test('skip-log: static Unfold reports keep seam counts when a request or offline retry drops metadata', async () => {
  const unfoldSeams = { v:1, phase:3, at:1000, checks:1, expected:15, missing:1, faint:1, sampled:8, weak:1 };
  for (const reason of ['request', 'outbox']) {
    const storage = makeMemoryStorage();
    const transport = createTelemetryTransport({
      storage, searchStr: '?skiplog=https://collector.test/ingest', batchDelayMs: 0,
      fetchFn: async () => ({ ok: false, status: 503 }),
    });
    try {
      transport.sendToCollector({ episodeId: 'static', mode: 'unfold', print: 'jets', chart: 'disc', frames: 0, skips: 0,
        device: { padding: 'x'.repeat(reason === 'request' ? 68000 : 35000) },
        diagnostics: { unfoldSeams } });
      await new Promise(resolve => setImmediate(resolve));
      const [sealed] = JSON.parse(storage.getItem(SKIP_LOG_OUTBOX_KEY));
      const { diagnostics } = JSON.parse(sealed);
      assert.equal(diagnostics.transportTrim.reason, reason);
      assert.deepEqual(diagnostics.unfoldSeams, unfoldSeams);
    } finally { transport.close(); }
  }
});

test('skip-log: always reports ghosting episodes, backs off recordGhosting, tracks swipe startGhostSerial, and logs wheel/zoom swipes', async () => {
  const { createFidelityTracker } = await import('../src/fidelity.js');
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 500_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const syncState = { frames: 2, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [], handoverMs: { usual: 0.7, worst: 1.1 } };
  let view = { sig: '**', kind: 'E', print: 'jets', chart: 'plane', zoom: 1, tier: 0, playing: false, url: '#k=**' };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 400_000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 25,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getFidelity: () => fid.get(),
    getGhostWindowMax: (sinceSerial) => fid.ghostWindowMax(sinceSerial),
    getView: () => view,
    send: (_ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');

  // 1. Ghosting-only episode with < 10 frames (deltaFrames=2, 0 skips, 0 pops, 0 swipes) is NOT dropped
  const patternEl = makeFakeElement({ left: 0, top: 0, width: 400, height: 600 });
  logger.attachGestureCapture({ patternEl });

  clock += 50;
  fid.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  logger.recordGhosting();
  const epGhostOnly = logger.flush('burst');
  assert.ok(epGhostOnly, 'ghosting-only episode with < 10 frames must not be dropped');
  assert.ok(epGhostOnly.ghostMax >= 0.70);
  assert.ok(epGhostOnly.ghostFrames >= 1, `ghosting-only episode must report ghostFrames >= 1 (got ${epGhostOnly.ghostFrames})`);
  assert.equal(epGhostOnly.ghostGrade, 'severe');
  assert.ok(epGhostOnly.anomalies.some((a) => a.kind === 'severe-ghosting'));

  // 2. recordGhosting() exponential backoff: 2nd burst flushes after 25ms, 4th burst on same view is backed off
  for (let i = 0; i < 2; i++) {
    clock += 1600;
    fid.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
    logger.recordGhosting();
    assert.ok(logger.flush('burst'));
  }
  const sentBeforeBackoff = sent.length;
  clock += 1600;
  fid.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  logger.recordGhosting();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(sent.length, sentBeforeBackoff, '4th ghost-only burst on same view must back off past 25ms');
  logger.flush('manual');

  // 3. Wheel/zoom gesture records ghostMax on trace step AND emits wheel swipe into episodeSwipes
  view = { ...view, sig: '3333', url: '#k=3333' };
  logger.onViewChange('orbifold');
  clock += 500;
  patternEl.dispatch('wheel', { deltaX: 0, deltaY: -120, clientX: 200, clientY: 300, ctrlKey: false });
  clock += 32;
  syncState.frames += 2;
  fid.sampleGhosting({ stepPx: 20, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  clock += 32;
  syncState.frames += 2;
  patternEl.dispatch('wheel', { deltaX: 0, deltaY: -120, clientX: 200, clientY: 300, ctrlKey: false });
  const epWheel = logger.flush('manual');
  assert.ok(epWheel);
  const wheelTrace = epWheel.trace.find((tr) => tr.op === 'wheel');
  assert.ok(wheelTrace && wheelTrace.ghostMax >= 0.70, 'wheel trace step must carry ghostMax');
  assert.equal(epWheel.swipes.length, 1, 'ghosted wheel gesture must emit swipe record');
  assert.equal(epWheel.swipes[0].op, 'wheel');
  assert.equal(epWheel.swipes[0].ptr, 'wheel');
  assert.ok(epWheel.swipes[0].ghostMax >= 0.70);
  assert.ok(epWheel.swipes[0].ghostFrames >= 1);

  // 4. Pointer swipe isolates ghostMax via startGhostSerial (earlier ghosting does not leak; subsequent ghosting is captured)
  clock += 300;
  patternEl.dispatch('pointerdown', { pointerId: 7, pointerType: 'mouse', clientX: 100, clientY: 200 });
  clock += 30;
  syncState.frames += 2;
  fid.sampleGhosting({ stepPx: 2.0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.85, blurActive: false, t: clock });
  patternEl.dispatch('pointermove', { pointerId: 7, clientX: 180, clientY: 200 });
  patternEl.dispatch('pointerup', { pointerId: 7, clientX: 180, clientY: 200 });
  const epCleanDrag = logger.flush('manual');
  assert.equal(epCleanDrag.swipes.length, 1);
  assert.ok(epCleanDrag.swipes[0].ghostMax < 0.15, `clean drag after ghosted wheel must not leak old ghostMax (got ${epCleanDrag.swipes[0].ghostMax})`);
  assert.equal(epCleanDrag.swipes[0].ghostFrames, 0);

  // 5. onSyncReset + fid.reset clears ghost serials cleanly
  logger.onSyncReset();
  fid.reset();
  clock += 100;
  syncState.frames += 1;
  const afterReset = logger.flush('manual');
  assert.equal(afterReset, null, '1-frame flush after reset with no issues should be skipped');

  logger.close();
});

test('skip-log: preserves ghostMax/ghostFrames across view-switch flush (#5652) and long-episode ring wraps', async () => {
  const { createFidelityTracker } = await import('../src/fidelity.js');
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 700_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const syncState = { frames: 5, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [], handoverMs: { usual: 0.7, worst: 1.1 } };
  let view = { sig: '**', kind: 'E', print: 'chain', chart: 'plane', zoom: 1, tier: 0, playing: false, url: '#k=**' };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 500_000,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getFidelity: () => fid.get(),
    getGhostWindowMax: (sinceSerial) => fid.ghostWindowMax(sinceSerial),
    getView: () => view,
    send: (_ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');

  // Record severe ghosting on view A, then switch views with onViewChange BEFORE resetMetrics
  clock += 40;
  fid.sampleGhosting({ stepPx: 24, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  clock += 20;
  fid.sampleGhosting({ stepPx: 24, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  logger.recordGhosting();

  view = { ...view, sig: '3333', url: '#k=3333' };
  logger.onViewChange('orbifold');
  fid.resetMetrics();

  assert.equal(sent.length, 1, 'view change must flush previous view episode');
  assert.ok(sent[0].ghostMax >= 0.70, `view-switch episode must preserve ghostMax (got ${sent[0].ghostMax})`);
  assert.ok(sent[0].ghostFrames >= 2, `view-switch episode must preserve ghostFrames (got ${sent[0].ghostFrames})`);
  assert.equal(sent[0].ghostGrade, 'severe');

  // The three ways to another view tell the meters by one call, and it closes the log's episode before the tracker forgets the ghosts that belong to it
  const src = pageSrc(), told = src.slice(src.indexOf('meters.viewChanged = (what) => {'));
  const order = ['getSkipLog()?.onViewChange(what);', 'fidelity.resetMetrics();', 'markViewSwitch();'].map((call) => told.indexOf(call));
  assert.ok(order[0] > 0 && order[1] > order[0] && order[2] > order[1], `viewChanged() must call onViewChange, then resetMetrics, then markViewSwitch (${order})`);
  for (const [fnName, reason] of [['setChart', 'chart'], ['load', 'orbifold'], ['setPrint', 'print']]) {
    const fnStart = src.indexOf(`function ${fnName}(`);
    assert.ok(fnStart >= 0, `the page must define ${fnName}`);
    assert.ok(src.slice(fnStart, src.indexOf('\n}\n', fnStart)).includes(`viewChanged('${reason}');`), `${fnName} must call viewChanged('${reason}')`);
  }

  // Long episode: ghosting followed by > 256 clean frames wrapping fidelity's ghost ring
  clock += 500;
  fid.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  logger.recordGhosting();
  for (let i = 0; i < 300; i++) {
    clock += 16;
    syncState.frames += 1;
    fid.sampleGhosting({ stepPx: 0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
    logger.tick();
  }
  const epWrapped = logger.flush('periodic');
  assert.ok(epWrapped, 'long episode after ring wrap must flush');
  assert.ok(epWrapped.ghostMax >= 0.70, `high-water epGhostMax must survive ring wrap (got ${epWrapped.ghostMax})`);
  assert.ok(epWrapped.ghostFrames >= 1, `high-water epGhostFrames must survive ring wrap (got ${epWrapped.ghostFrames})`);

  // Subsequent clean episode on the same view must NOT inherit epGhostMax from the previous episode
  for (let i = 0; i < 20; i++) {
    clock += 16;
    syncState.frames += 1;
    fid.sampleGhosting({ stepPx: 0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
    logger.tick();
  }
  const epCleanNext = logger.flush('manual');
  assert.ok(epCleanNext);
  assert.equal(epCleanNext.ghostMax, 0, 'next clean episode must not leak prior epGhostMax');
  assert.equal(epCleanNext.ghostFrames, 0, 'next clean episode must not leak prior epGhostFrames');

  logger.close();
});

test('skip-log-format & skip-log: forwards pop diagnostic fields and tracks non-fluid popReadbacks', async () => {
  const { formatPopAndNearMissBatch } = await import('../src/skip-log-format.js');
  const epStartMs = 800_000;
  const epStartPerfMs = 100_000;
  const batch = formatPopAndNearMissBatch(
    [
      {
        t: epStartPerfMs + 120,
        kind: 'render-path-switch',
        score: 0.62,
        thresh: 0.25,
        dL: 0.1234,
        dHF: 0.2345,
        dFine: 0.0987,
        speedPx: 14.2,
        ppt: 1.5,
        tier: 0,
        abrupt: false,
        dFg: 0.1116,
        dSat: 0.2226,
        dRimL: 0.3336,
        dRimSat: 0.4446,
        dRimC: 0.5556,
        direction: 'blur',
        flicker: true,
        renderPathFrom: 'chain-gl',
        renderPathTo: '2d',
        cv: 0.8764,
        zeroFrac: 0.3124,
      },
      {
        t: epStartPerfMs + 200,
        kind: 'visual-jump',
        score: 0.4,
        thresh: 0.25,
        dL: 0.1,
        dHF: 0.1,
        dFine: 0,
        speedPx: 0,
      },
    ],
    [
      {
        t: epStartPerfMs + 150,
        kind: 'drs-snap',
        score: 0.19,
        thresh: 0.22,
        dL: 0.05,
        dHF: 0.04,
        dFine: 0.03,
        speedPx: 5.5,
        suppressed: false,
        reason: 'below-threshold',
        dFg: 0.041,
        direction: 'sharpen',
        flicker: false,
        renderPathFrom: 'domain-gl',
        renderPathTo: 'domain-gl',
        cv: 0.4,
        zeroFrac: 0.1,
      },
    ],
    0,
    null,
    12,
    epStartMs,
    epStartPerfMs,
  );

  assert.equal(batch.popEvents.length, 2);
  const p0 = batch.popEvents[0];
  assert.equal(p0.dFg, 0.112);
  assert.equal(p0.dSat, 0.223);
  assert.equal(p0.dRimL, 0.334);
  assert.equal(p0.dRimSat, 0.445);
  assert.equal(p0.dRimC, 0.556);
  assert.equal(p0.direction, 'blur');
  assert.equal(p0.flicker, true);
  assert.equal(p0.renderPathFrom, 'chain-gl');
  assert.equal(p0.renderPathTo, '2d');
  assert.equal(p0.cv, 0.876);
  assert.equal(p0.zeroFrac, 0.312);

  const p1 = batch.popEvents[1];
  assert.equal('dFg' in p1, false, 'undefined diagnostic fields must be omitted');
  assert.equal('flicker' in p1, false);
  assert.equal('renderPathFrom' in p1, false);

  const nm0 = batch.nearMissPops[0];
  assert.equal(nm0.dFg, 0.041);
  assert.equal(nm0.direction, 'sharpen');
  assert.equal(nm0.flicker, false);
  assert.equal(nm0.renderPathFrom, 'domain-gl');
  assert.equal(nm0.renderPathTo, 'domain-gl');
  assert.equal(nm0.cv, 0.4);
  assert.equal(nm0.zeroFrac, 0.1);

  // Non-fluid popReadbacks delta across episodes
  const storage = makeMemoryStorage();
  let clock = 900_000;
  const fidMock = {
    pops: 0,
    readbacks: 0,
    grade: 'sharp',
    source: 'chain',
    events: [],
    nearMisses: [],
    anomalies: [],
    ghost: { maxScore: 0, ghostFrames: 0, grade: 'none' },
  };
  const syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [] };
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    perfNow: () => clock - 800_000,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getFidelity: () => ({ ...fidMock, events: fidMock.events.slice(), nearMisses: fidMock.nearMisses.slice() }),
    getView: () => ({ sig: '237', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=237' }),
  });

  logger.onViewChange('init');
  syncState.frames += 15;
  fidMock.readbacks += 3;
  fidMock.pops += 1;
  fidMock.events.push({ seq: 1, t: clock - 800_000, kind: 'render-path-switch', score: 0.55, renderPathFrom: 'domain-gl', renderPathTo: '2d' });
  const ep1 = logger.flush('manual');
  assert.ok(ep1);
  assert.equal(ep1.popReadbacks, 3);
  assert.equal(ep1.fidelity.readbacks, 3);
  assert.equal(ep1.popEvents[0].renderPathFrom, 'domain-gl');
  assert.equal(ep1.popEvents[0].renderPathTo, '2d');

  clock += 100;
  syncState.frames += 15;
  fidMock.readbacks += 2;
  const ep2 = logger.flush('manual');
  assert.ok(ep2);
  assert.equal(ep2.popReadbacks, 2);
  assert.equal(ep2.fidelity.readbacks, 2);

  logger.close();
});

test('skip-log: voice-note context (ui, prevView, zoomRange, play, lastPaint, wheel routing, catalog/UI trace, gpu cause, static visit)', async () => {
  // 1. normalizeCause collapses GPU timing strings into single "gpu" bucket
  assert.equal(normalizeCause({ cause: 'GPU 27.8 ms' }), 'gpu');
  assert.equal(normalizeCause({ cause: 'GPU 35.9 ms', kinds: ['gpu'] }), 'gpu');

  let clock = 1_000_000;
  let syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [] };
  let curView = { sig: 'ff', kind: 'H', print: 'domain', chart: 'uhp', mode: 'pattern', zoom: 1, tier: 0, playing: false, url: '#k=ff&v=uhp' };
  let curUi = {
    mainTab: 'pattern',
    theme: 'light',
    framed: true,
    marksOn: true,
    full: false,
    visc: 0.5,
    fluidMode: '',
    toplineOn: true,
    quality: 'High',
    cssPx: '390x600',
    catalogOpen: false,
    catalogCat: '',
    printMenuOpen: false,
    printTuning: false,
    viewsNoteOpen: false,
    infoOpen: false,
    zipOpen: false,
    unfoldOpen: false,
  };
  let curZoom = 1;
  let curWheelKind = 'mouse';
  let curPlay = { kind: 'go', v: 0.14, spin: 0, pan: 0, kept: 3, anew: 1, slipped: 0, avoiding: true, blocked: 0, laps: 2, led: { turn: 0.42 } };
  let curPaint = { strokes: 0, radius: 18, force: 0.6, speed: 240, seen: [0.1, 0.5, 0.9], ink: [0.95, 0.2, 0.3] };
  const sent = [];

  const patternEl = makeFakeElement({ left: 0, top: 0, width: 400, height: 400 });
  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock - 900_000,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    visitDwellMs: 25,
    batchDelayMs: 0,
    attachLifecycle: false,
    defaultEndpoint: 'https://fn-telemetry.mathornament.workers.dev/ingest',
    hostname: 'yaroslavvb.github.io',
    protocol: 'https:',
    webdriver: false,
    send: (_ep, body) => sent.push(JSON.parse(body)),
    getSync: () => syncState,
    getView: () => ({ ...curView, zoom: curZoom }),
    getUiState: () => ({ ...curUi }),
    getZoom: () => curZoom,
    getWheelKind: () => curWheelKind,
    getPlaySummary: () => ({ ...curPlay }),
    getPaintState: () => ({ ...curPaint }),
  });
  logger.attachGestureCapture({ patternEl, isPainting: () => curView.mode === 'paint' });
  logger.onViewChange('init');

  // 2. Settled static 0-frame view logs a "visit" breadcrumb automatically after dwell
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(sent.length, 1, '0-frame static view should emit 1 visit breadcrumb');
  assert.equal(sent[0].reason, 'visit');
  assert.equal(sent[0].sig, 'ff');
  assert.equal(sent[0].diagnostics.ui.theme, 'light');
  assert.equal(sent[0].diagnostics.ui.framed, true);
  assert.equal(sent[0].diagnostics.ui.marksOn, true);
  assert.equal(sent[0].diagnostics.ui.mainTab, 'pattern');

  // 3. Switch to a new view (O on disc, Jets, paint) -> prevView captures leaving view!
  clock += 3000;
  curView = { sig: 'O', kind: 'E', print: 'jets', chart: 'plane', mode: 'paint', zoom: 1, tier: 0, playing: true, url: '#k=O&p=jets' };
  curUi = { ...curUi, mainTab: 'surface', theme: 'dark', framed: false, fluidMode: 'paint', catalogOpen: true, catalogCat: 'wallpapers', visc: 0.72 };
  logger.onViewChange('sig');

  // Record UI events: catalog swipe, marks toggle, zoom-pinch, viscosity, wheel routed as zoom, and paint stroke
  clock += 50;
  logger.recordEvent('catalog', { kind: 'swipe', from: 'friezes', to: 'wallpapers', bag: 'wallpapers', dir: 1, v: 640, ms: 210 });
  clock += 40;
  logger.recordEvent('marks', { to: 'off' });
  clock += 40;
  curZoom = 2.4;
  logger.recordZoom(2.4, 0.5, 0.5);
  clock += 40;
  logger.recordViscosity(0.5, 0.72);
  clock += 40;
  // Wheel event where zoom actually changes from 2.4 -> 3.1
  patternEl.dispatch('wheel', { clientX: 200, clientY: 200, deltaX: 0, deltaY: -120, deltaMode: 1, ctrlKey: false, metaKey: false });
  curZoom = 3.1;
  // Easing can outlive the wheel capture timeout. Retain the end zoom
  // without appending a second gesture or extending the real pinch.
  clock += 410;
  logger.recordZoom(curZoom, 0.5, 0.5, false, 'wheel');
  // Paint stroke
  curPaint = { ...curPaint, strokes: 1, radius: 22.5, ink: [1, 0, 0.5], seen: [0, 0.5, 1] };
  patternEl.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
  clock += 30;
  patternEl.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 140 });
  clock += 30;
  patternEl.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 220, clientY: 160 });

  syncState.frames += 30;
  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.diagnostics.prevView.sig, 'ff');
  assert.equal(ep.diagnostics.prevView.chart, 'uhp');
  assert.equal(ep.diagnostics.prevView.mainTab, 'pattern');
  assert.equal(ep.diagnostics.ui.mainTab, 'surface');
  assert.equal(ep.diagnostics.ui.catalogOpen, true);
  assert.equal(ep.diagnostics.ui.catalogCat, 'wallpapers');
  assert.equal(ep.diagnostics.ui.visc, 0.72);
  assert.deepEqual(ep.diagnostics.zoomRange, { start: 1, min: 1, max: 3.1, end: 3.1 });
  assert.equal(ep.diagnostics.play.kind, 'go');
  assert.equal(ep.diagnostics.play.avoiding, true);
  assert.equal(ep.diagnostics.play.ledTurn, 0.42);
  assert.equal(ep.diagnostics.lastPaint.strokes, 1);
  assert.equal(ep.diagnostics.lastPaint.radius, 22.5);
  assert.equal(ep.diagnostics.lastPaint.ink, '#ff0080');
  assert.equal(ep.diagnostics.lastPaint.seen, '#0080ff');

  const catStep = ep.trace.find((s) => s.op === 'catalog');
  assert.ok(catStep);
  assert.equal(catStep.kind, 'swipe');
  assert.equal(catStep.bag, 'wallpapers');
  assert.equal(catStep.v, 640);
  const wheelStep = ep.trace.find((s) => s.op === 'wheel');
  assert.ok(wheelStep);
  assert.equal(wheelStep.kind, 'mouse');
  assert.equal(wheelStep.routed, 'zoom');
  assert.equal(wheelStep.deltaMode, 1);
  assert.equal(wheelStep.from, 2.4);
  assert.equal(wheelStep.to, 3.1);
  const paintStep = ep.trace.find((s) => s.op === 'paint');
  assert.ok(paintStep);
  assert.equal(paintStep.brushPx, 22.5);
  assert.equal(paintStep.ink, '#ff0080');
  assert.equal(ep.trace.filter(s => s.op === 'zoom-pinch').length, 1);
  const zoomStep = ep.trace.find((s) => s.op === 'zoom-pinch');
  assert.ok(zoomStep);
  assert.equal(zoomStep.from, 1);
  assert.equal(zoomStep.to, 2.4);
  const viscStep = ep.trace.find((s) => s.op === 'visc');
  assert.ok(viscStep);
  assert.equal(viscStep.from, 0.5);
  assert.equal(viscStep.to, 0.72);

  logger.close();
});

test('T1.5 + T1.7 + T1.8 + T1.9: wheel firstFrameMs/events/maxGapMs, inputCadence jerks, firstInteractionMs, tab-return/reload, play.dirDeg/flip, and surface diagnostics', () => {
  const storage = makeMemoryStorage();
  const sessStorage = makeMemoryStorage();
  let clock = 100_000;
  let perfClock = 5_000;
  const sent = [];
  const tabReturns = [];
  const syncState = {
    skips: 0, frames: 10, fps: 60, clockHz: 120, by: 'handover',
    usualMs: 1.5, handoverMs: { usual: 1.2, worst: 2.0 },
    slowFrames: [], events: [], causes: {},
  };
  const fidState = {
    pops: 0, readbacks: 1, grade: 'sharp', ppt: 1, worstPpt: 1,
    events: [], nearMisses: [],
    anomalies: [],
    ghost: { score: 0, maxScore: 0, ghostFrames: 0, grade: 'none' },
  };
  const listeners = new Map();
  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener: (type, fn) => {
      const arr = listeners.get(type);
      if (arr) listeners.set(type, arr.filter((f) => f !== fn));
    },
    dispatch: (type) => { for (const fn of listeners.get(type) || []) fn(); },
  };
  const makeTarget = () => {
    const map = new Map();
    return {
      addEventListener: (type, fn) => {
        if (!map.has(type)) map.set(type, []);
        map.get(type).push(fn);
      },
      removeEventListener: (type, fn) => {
        const arr = map.get(type);
        if (arr) map.set(type, arr.filter((f) => f !== fn));
      },
      dispatch: (type, ev = {}) => { for (const fn of map.get(type) || []) fn(ev); },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    };
  };
  const patternEl = makeTarget();
  const prevDoc = globalThis.document;
  const prevSess = globalThis.sessionStorage;
  globalThis.document = fakeDoc;
  globalThis.sessionStorage = sessStorage;

  try {
    const logger = createSkipLogger({
      search: '?skiplog=https://fn-telemetry.test/api/ingest',
      storage,
      sessionStorage: sessStorage,
      now: () => clock,
      perfNow: () => perfClock,
      send: (_url, body) => sent.push(JSON.parse(body)),
      getSync: () => syncState,
      getFidelity: () => fidState,
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', mode: 'pattern', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
      getPlaySummary: () => ({ kind: 'go', v: 0.45, dirDeg: -35.5, len: 1.2, laps: 0 }),
      getSurfaceStats: () => ({ nonFiniteVerts: 1, zeroAreaTris: 2, maxCuffGap: 0.125, glErr: 1282 }),
      onTabReturn: (info) => tabReturns.push(info),
      batchDelayMs: 0,
      persistIdleMs: 0,
      visitDwellMs: 0,
      attachLifecycle: true,
    });
    logger.attachGestureCapture({ patternEl });
    logger.onViewChange('init');

    // Emit wheel-cadence-jerk and motion-cadence-jerk anomalies inside this episode
    fidState.anomalies.push(
      { seq: 1, t: perfClock + 100, kind: 'wheel-cadence-jerk', severity: 'medium', cv: 1.05, zeroFrac: 0, maxStepPx: 21, meanStepPx: 7.5, streak: 8 },
      { seq: 2, t: perfClock + 200, kind: 'motion-cadence-jerk', severity: 'medium', cv: 0.95, zeroFrac: 0.2, maxStepPx: 16, meanStepPx: 5.0, streak: 6 },
    );

    // T1.5 + T1.7: multi-event wheel batch -> firstFrameMs + events + maxGapMs + firstInteractionMs
    clock += 100; perfClock += 100;
    patternEl.dispatch('wheel', { clientX: 200, clientY: 200, deltaX: 0, deltaY: -40, deltaMode: 0 });
    clock += 22; perfClock += 22;
    syncState.frames += 1;
    logger.noteFrameRendered();
    patternEl.dispatch('wheel', { clientX: 200, clientY: 200, deltaX: 0, deltaY: -45, deltaMode: 0 });
    clock += 65; perfClock += 65;
    patternEl.dispatch('wheel', { clientX: 200, clientY: 200, deltaX: 0, deltaY: -50, deltaMode: 0 });
    syncState.frames += 15;

    // T1.8: hide -> return within 30s records tab-return + tabReturnMs
    clock += 500; perfClock += 500;
    fakeDoc.visibilityState = 'hidden';
    fakeDoc.dispatch('visibilitychange');
    clock += 4200; perfClock += 4200;
    fakeDoc.visibilityState = 'visible';
    fakeDoc.dispatch('visibilitychange');
    clock += 38; perfClock += 38;
    syncState.frames += 1;
    logger.noteFrameRendered();

    const ep = logger.flush('manual');
    assert.ok(ep);
    // The hidden visibilitychange flushed the first episode (wheel + cadence jerks + firstInteractionMs)
    const ep1 = sent[0];
    assert.ok(ep1, 'hidden visibilitychange flushed episode 1');
    assert.equal(ep1.diagnostics.skipBreakdown.inputCadence, 0, 'zero-skip cadence-jerk anomalies must not inflate skipBreakdown above skips');
    assert.equal(Object.values(ep1.diagnostics.skipBreakdown).reduce((a, b) => a + b, 0), ep1.skips);
    assert.equal(ep1.diagnostics.firstInteractionMs, 22);
    assert.equal(ep.diagnostics.tabReturnMs, 38);
    assert.equal(ep.diagnostics.play.dirDeg, -35.5);
    assert.deepEqual(ep.diagnostics.surface, { nonFiniteVerts: 1, zeroAreaTris: 2, maxCuffGap: 0.125, glErr: 1282 });

    const wheelStep = ep1.trace.find((s) => s.op === 'wheel');
    assert.ok(wheelStep);
    assert.equal(wheelStep.events, 3);
    assert.equal(wheelStep.maxGapMs, 65);
    assert.equal(wheelStep.firstFrameMs, 22);
    assert.ok(tabReturns.some((tr) => tr.kind === 'tab-return' && !tr.reload && tr.hiddenMs === 4200));

    const sum = logger.summary();
    assert.equal(sum.totalDragCadenceJerks, 2);
    assert.equal(sum.skipBreakdown.inputCadence, 0);
    logger.close();

    // T1.8b: cold boot within 30s of orbiflow.lastHidden on same URL emits tab-return-reload surviving onViewChange('init')
    const reloadReturns = [];
    sessStorage.setItem('orbiflow.lastHidden', JSON.stringify({ ts: clock - 3500, sig: '3333', print: 'voronoi', url: '#k=3333', sessionId: 'prev-sess' }));
    const logger2 = createSkipLogger({
      search: '?skiplog=https://fn-telemetry.test/api/ingest',
      storage: makeMemoryStorage(),
      sessionStorage: sessStorage,
      now: () => clock,
      perfNow: () => perfClock,
      send: () => {},
      getSync: () => ({ ...syncState, frames: 20 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', mode: 'pattern', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
      getAddressHash: () => '#k=3333',
      onTabReturn: (info) => reloadReturns.push(info),
      batchDelayMs: 0,
      persistIdleMs: 0,
      visitDwellMs: 0,
      attachLifecycle: false,
    });
    logger2.onViewChange('init');
    const epReload = logger2.flush('manual');
    assert.ok(reloadReturns.some((tr) => tr.kind === 'tab-return-reload' && tr.reload === true));
    assert.ok(epReload && epReload.trace.some((s) => s.op === 'tab-return-reload'));
    logger2.close();
  } finally {
    globalThis.document = prevDoc;
    globalThis.sessionStorage = prevSess;
  }

  // T1.9a: computePlayDirDeg + play-dir-flip detection on consecutive play:on without drag
  assert.equal(computePlayDirDeg({ kind: 'go', F: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, 'H'), 0);
  assert.equal(computePlayDirDeg({ kind: 'go', t: [0, 1] }, 'E'), 90);
  assert.equal(computePlayDirDeg({ kind: 'go', axis: [0, 1, 0] }, 'S'), 0);

  const flips = [];
  const recordedEvents = [];
  const mockModel = makeModel(parseSignature('o'));
  const playCtrl = createPlayController({
    ...playState(() => mockModel),
    getSphereChart: () => 'globe',
    activeEuclidChart: () => 'plane',
    getWeave: () => ({ W: null }),
    getWeaveOpts: () => ({}),
    isFluidy: () => false,
    isRosette: () => false,
    isFrieze: () => false,
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }),
    getPaneState: () => ({ paneOn: false }),
    resetGone: () => {},
    resetHome: () => {},
    getSkipLog: () => ({ recordEvent: (op, detail) => recordedEvents.push({ op, detail }) }),
    getGoBtn: () => null,
    orderAt: () => 0,
    playable: () => null,
    moveStep: () => {},
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => {},
    settleAll: () => {},
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => false,
    onPlayDirFlip: (d) => flips.push(d),
  });
  assert.equal(playCtrl.goOn(true), true);
  const initialDir = playCtrl.playSummary().dirDeg;
  assert.ok(Number.isFinite(initialDir), `expected finite dirDeg, got ${initialDir}`);
  // Rotate heading 90 degrees while playing to simulate unexpected heading change on next play:on without drag
  // (the line of a stop is taken up again since Wed 30 Dec 2026, but for that of a slide which has yet to choose one)
  const q0 = playCtrl.getPlay();
  q0.t = [-q0.t[1], q0.t[0]]; q0.resync = true;
  playCtrl.stopPlay();
  assert.equal(playCtrl.goOn(true), true);
  assert.equal(flips.length, 1);
  assert.ok(flips[0].deltaDeg > 80 && flips[0].deltaDeg < 100, `expected ~90 deg flip, got ${flips[0].deltaDeg}`);
  assert.ok(recordedEvents.some((e) => e.op === 'play-dir-flip' && e.detail.deltaDeg > 80));

  const q1 = playCtrl.getPlay();
  q1.t = [-q1.t[1], q1.t[0]];
  playCtrl.handOnPlay();
  playCtrl.stopPlay();
  assert.equal(playCtrl.goOn(true), true);
  assert.equal(flips.length, 1, 'dragged Play must not emit false play-dir-flip');
});

test('skip-log: smooth Play emits 60s periodic heartbeats and backs off to 180s instead of going silent, plus gpuQueue & ui focus fields', async () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 10_000;
  const syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: { usual: 0.2, worst: 0.4 }, slowFrames: [], events: [] };
  const gpuMetrics = {
    source: 'chain-gl',
    gpuMs: 1.1,
    gpuMsP95: 1.4,
    gpuMsMax: 1.6,
    gpuQueueMs: 42.5,
    gpuQueueMsMax: 68.0,
    gpuInFlight: 3,
    fboPasses: 1,
    drawCalls: 1,
    renderW: 1596,
    renderH: 1326,
    simRes: 0,
    dyeRes: 0,
  };
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    search: '?skiplog=http://m5:31089/log',
    hash: '',
    maxEpisodeMs: 15,
    smoothPeriodicMs: 60_000,
    maxConsecutiveSmoothPeriodic: 2,
    visitDwellMs: 0,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    getSync: () => syncState,
    getView: () => ({ sig: '24∞', kind: 'H', print: 'pebbles', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=24i' }),
    getUiState: () => ({ mainTab: 'pattern', theme: 'dark', focused: false, hidden: false }),
    getGpuMetrics: () => gpuMetrics,
    send: (ep, body) => sent.push(JSON.parse(body)),
  });

  logger.onViewChange('init');
  logger.recordAction('play');

  // 1st smooth heartbeat after 60s
  clock += 60_000;
  syncState.frames += 3600;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].reason, 'periodic');
  assert.equal(sent[0].gpuMetrics.source, 'chain-gl');
  assert.equal(sent[0].gpuMetrics.gpuQueueMsMax, 68);
  assert.equal(sent[0].gpuMetrics.gpuInFlightMax, 3);
  assert.equal(sent[0].diagnostics.ui.focused, false);

  // 2nd smooth heartbeat after another 60s
  clock += 60_000;
  syncState.frames += 3600;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, 2);

  // After maxConsecutiveSmoothPeriodic (2), backs off to 180s (so +60s does not flush, +185s DOES flush)
  clock += 60_000;
  syncState.frames += 3600;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, 2, 'backed off past 60s after 2 smooth heartbeats');

  clock += 125_000;
  syncState.frames += 7500;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, 3, 'still emits 180s low-rate heartbeat instead of going permanently silent');
  assert.equal(sent[2].frames, 11100);

  logger.close();
});

test('skip-log: a page that is refused its session store (the read of `sessionStorage` itself throws) still gets its logger', () => {
  // (Chrome in the frame of a page of no site: "Failed to read the 'sessionStorage' property from 'Window': Access is
  // denied for this document", thrown by `typeof sessionStorage` too. Found Tue 8 Dec 2026: the page did not start.)
  const had = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Access is denied for this document.'); } });
  try {
    assert.throws(() => typeof sessionStorage, /Access is denied/, 'the stand-in refuses as Chrome does');
    let logger = null;
    assert.doesNotThrow(() => {
      logger = createSkipLogger({
        storage: makeMemoryStorage(),
        now: () => 1000,
        search: '?skiplog=http://m5:31089/log',
        hash: '',
        flushDelayMs: 0,
        attachLifecycle: false,
        getSync: () => ({ skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: 0.7, slowFrames: 0, events: [] }),
        getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
        getDeviceClass: () => 'desktop',
        getGpuRenderer: () => 'none',
        send: () => {},
      });
    });
    assert.equal(logger.getEndpoint(), 'http://m5:31089/log');
  } finally {
    if (had) Object.defineProperty(globalThis, 'sessionStorage', had); else delete globalThis.sessionStorage;
  }
});

test('skip-log: in-session flushes use fetch (keepalive+cors) while hidden/pagehide prefer sendBeacon', async () => {
  const storage = makeMemoryStorage();
  let clock = 10_000;
  let syncState = { frames: 60, skips: 1, fps: 59, clockHz: 60, by: 'handover', handoverMs: 8.5, slowFrames: 1, events: [] };
  const fetchCalls = [];
  const beaconCalls = [];
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    search: '?skiplog=https://fn-telemetry.mathornament.workers.dev/api/ingest',
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts });
      return {
        ok: true,
        status: 200,
        headers: new Map(),
        body: { cancel: async () => {} },
      };
    },
    sendBeacon: (url, blob) => {
      beaconCalls.push({ url, blob });
      return true;
    },
  });

  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCalls.length, 1);
  assert.equal(beaconCalls.length, 0);
  assert.equal(fetchCalls[0].opts.method, 'POST');
  assert.equal(fetchCalls[0].opts.mode, 'cors');
  assert.equal(fetchCalls[0].opts.keepalive, true);
  assert.equal(fetchCalls[0].opts.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.equal(logger.getTransportState().lastStatus, 200);
  assert.equal(logger.getTransportState().circuitOpen, false);

  clock += 1000;
  syncState = { ...syncState, frames: 120, skips: 2 };
  logger.flush('pagehide');
  assert.equal(beaconCalls.length, 1);
  assert.equal(fetchCalls.length, 1);
  logger.close();
});

test('skip-log: 429 Retry-After and 500 trigger exponential backoff, queue intermediate episodes, and recover on 200 OK', async () => {
  const storage = makeMemoryStorage();
  let clock = 100_000;
  let syncState = { frames: 60, skips: 1, fps: 59, clockHz: 60, by: 'handover', handoverMs: 8.5, slowFrames: 1, events: [] };
  const responses = [
    { ok: false, status: 429, headers: new Map([['retry-after', '120']]) },
    { ok: false, status: 503, headers: new Map() },
    { ok: true, status: 200, headers: new Map() },
  ];
  let fetchCount = 0;
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    random: () => 0.5, // jitter factor 1.0
    search: '?skiplog=https://fn-telemetry.mathornament.workers.dev/api/ingest',
    batchDelayMs: 0,
    backoffBaseMs: 60_000,
    backoffMaxMs: 300_000,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
    fetch: async () => responses[fetchCount++] || { ok: true, status: 200, headers: new Map() },
    sendBeacon: () => true,
  });

  // 1st attempt -> 429 with Retry-After: 120 (120s > 60s base); failed episode is retained in sendQueue
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 1);
  let ts = logger.getTransportState();
  assert.equal(ts.consecutiveFailures, 1);
  assert.equal(ts.circuitOpen, false);
  assert.equal(ts.backoffUntil, clock + 120_000);
  assert.equal(ts.queuedCount, 1);

  // During backoff, new episodes are queued (not dropped!) without hitting network
  clock += 60_000;
  syncState = { ...syncState, frames: 120, skips: 2 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 1);
  assert.equal(logger.getTransportState().droppedCount, 0);
  assert.equal(logger.getTransportState().queuedCount, 2);

  // Past 120s -> 2nd attempt -> 503 (2^1 * 60s = 120s backoff)
  clock += 65_000;
  syncState = { ...syncState, frames: 180, skips: 3 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 2);
  ts = logger.getTransportState();
  assert.equal(ts.consecutiveFailures, 2);
  assert.equal(ts.backoffUntil, clock + 120_000);
  assert.equal(ts.queuedCount, 3);

  // Past 120s -> 3rd attempt -> 200 OK recovers cleanly and drains queued episodes
  clock += 121_000;
  syncState = { ...syncState, frames: 240, skips: 4 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCount, 3);
  ts = logger.getTransportState();
  assert.equal(ts.consecutiveFailures, 0);
  assert.equal(ts.circuitOpen, false);
  assert.equal(ts.lastStatus, 200);
  assert.equal(ts.lastError, '');
  assert.equal(ts.queuedCount, 0);
  logger.close();
});

test('skip-log: repeated transient 500s never trip permanent circuit breaker, retain up to 16 episodes, and recover on 200 OK', async () => {
  const storage = makeMemoryStorage();
  let clock = 50_000;
  let syncState = { frames: 60, skips: 1, fps: 59, clockHz: 60, by: 'handover', handoverMs: 8.5, slowFrames: 1, events: [] };
  let fetchCalls = 0;
  let serverHealthy = false;
  const deliveredBodies = [];
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    random: () => 0.5,
    search: '?skiplog=https://fn-telemetry.mathornament.workers.dev/api/ingest',
    batchDelayMs: 0,
    backoffBaseMs: 1000,
    backoffMaxMs: 8000,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
    fetch: async (_url, opts) => {
      fetchCalls += 1;
      if (!serverHealthy) return { ok: false, status: 500, headers: new Map() };
      deliveredBodies.push(JSON.parse(opts.body));
      return { ok: true, status: 200, headers: new Map() };
    },
    sendBeacon: () => true,
  });

  for (let i = 1; i <= 4; i++) {
    clock += 10_000;
    syncState = { ...syncState, frames: i * 60, skips: i };
    logger.flush('burst');
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(fetchCalls, 4);
  assert.equal(logger.getTransportState().circuitOpen, false, 'transient 500 must NOT permanently trip circuitOpen');
  assert.equal(logger.getTransportState().lastStatus, 500);
  assert.equal(logger.getTransportState().queuedCount, 4);

  // Server recovers -> next flush delivers queued episodes cleanly
  serverHealthy = true;
  clock += 10_000;
  syncState = { ...syncState, frames: 300, skips: 5 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(logger.getTransportState().circuitOpen, false);
  assert.equal(logger.getTransportState().lastStatus, 200);
  assert.equal(logger.getTransportState().queuedCount, 0);
  const deliveredCount = deliveredBodies.reduce((acc, b) => acc + (Array.isArray(b.episodes) ? b.episodes.length : 1), 0);
  assert.equal(deliveredCount, 5, 'all 4 retained + 1 new episode delivered on recovery');
  logger.close();
});

test('skip-log: permanent 403/404 opens circuit immediately; 413 drops only oversized payload', async () => {
  const storage = makeMemoryStorage();
  let clock = 10_000;
  let syncState = { frames: 60, skips: 1, fps: 59, clockHz: 60, by: 'handover', handoverMs: 8.5, slowFrames: 1, events: [] };
  let mode = 413;
  let calls = 0;
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    search: '?skiplog=https://fn-telemetry.mathornament.workers.dev/api/ingest',
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
    fetch: async () => {
      calls += 1;
      return { ok: false, status: mode, headers: new Map() };
    },
    sendBeacon: () => true,
  });

  // 413 drops only the oversized batch without tripping circuit breaker or backoff
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 1);
  assert.equal(logger.getTransportState().circuitOpen, false);
  assert.equal(logger.getTransportState().consecutiveFailures, 0);
  assert.equal(logger.getTransportState().lastStatus, 413);
  assert.equal(logger.getTransportState().droppedCount, 1);

  // 404 opens circuit immediately on first failure
  mode = 404;
  clock += 1000;
  syncState = { ...syncState, frames: 120, skips: 2 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 2);
  assert.equal(logger.getTransportState().circuitOpen, true);
  assert.equal(logger.getTransportState().lastError, 'http-404');

  clock += 1000;
  syncState = { ...syncState, frames: 180, skips: 3 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 2);
  logger.close();
});

test('skip-log: stalled fetch aborts on timeout, caps inFlight=1, setEndpoint resets circuit, X-Telemetry-Sample: 0 disables sends', async () => {
  const storage = makeMemoryStorage();
  let clock = 10_000;
  let syncState = { frames: 60, skips: 1, fps: 59, clockHz: 60, by: 'handover', handoverMs: 8.5, slowFrames: 1, events: [] };
  let fetchMode = 'hang';
  let calls = 0;
  const logger = createSkipLogger({
    storage,
    now: () => clock,
    random: () => 0.5,
    search: '?skiplog=https://fn-telemetry.mathornament.workers.dev/api/ingest',
    batchDelayMs: 0,
    requestTimeoutMs: 25,
    backoffBaseMs: 5000,
    maxConsecutiveFailures: 2,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
    fetch: (url, opts) => {
      calls += 1;
      if (fetchMode === 'hang') {
        return new Promise((resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          }, { once: true });
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Map([['x-telemetry-sample', '0']]),
      });
    },
    sendBeacon: () => true,
  });

  // Start stalled request; concurrent 2nd flush queues cleanly instead of dropping when inFlight === 1
  logger.flush('burst');
  assert.equal(logger.getTransportState().inFlight, 1);
  clock += 10;
  syncState = { ...syncState, frames: 120, skips: 2 };
  logger.flush('burst');
  assert.equal(calls, 1);
  assert.equal(logger.getTransportState().droppedCount, 0);
  assert.equal(logger.getTransportState().queuedCount, 1);

  // Wait for abort timeout -> records 'timeout' failure cleanly without tripping permanent circuitOpen
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(logger.getTransportState().inFlight, 0);
  assert.equal(logger.getTransportState().lastError, 'timeout');
  assert.equal(logger.getTransportState().consecutiveFailures, 1);
  assert.equal(logger.getTransportState().circuitOpen, false);

  // 2nd timeout backs off without tripping permanent circuitOpen
  clock += 20_000;
  syncState = { ...syncState, frames: 180, skips: 3 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(logger.getTransportState().consecutiveFailures, 2);
  assert.equal(logger.getTransportState().circuitOpen, false);

  // setEndpoint resets transport health; server responds with X-Telemetry-Sample: 0
  fetchMode = 'sample0';
  logger.setEndpoint('https://fn-telemetry.mathornament.workers.dev/api/ingest');
  assert.equal(logger.getTransportState().circuitOpen, false);
  assert.equal(logger.getTransportState().consecutiveFailures, 0);

  clock += 1000;
  syncState = { ...syncState, frames: 240, skips: 4 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 3);
  assert.equal(logger.getTransportState().sampleRate, 0);
  assert.equal(logger.getTransportState().circuitOpen, true);

  clock += 1000;
  syncState = { ...syncState, frames: 300, skips: 5 };
  logger.flush('burst');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 3);
  logger.close();
});

test('skip-log: dead-click capture records enabled buttons with zero DOM/state/hash/telemetry change', async () => {
  const prevDoc = globalThis.document;
  const prevMO = globalThis.MutationObserver;
  const docListeners = new Map();
  let observerCb = null;

  globalThis.MutationObserver = class FakeMutationObserver {
    constructor(cb) { observerCb = cb; }
    observe() {}
    disconnect() { observerCb = null; }
  };
  globalThis.document = {
    body: {},
    documentElement: {},
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = docListeners.get(type);
      if (!arr) return;
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
    dispatchClick(ev) {
      for (const fn of (docListeners.get('click') || []).slice()) fn(ev);
    },
  };

  try {
    let clock = 1000;
    const logger = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => clock,
      flushDelayMs: 0,
      idleFlushDelayMs: 0,
      attachLifecycle: false,
      getSync: () => ({ skips: 0, frames: 120, clockHz: 60 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    const detach = logger.attachGestureCapture({});

    const deadBtn = {
      id: 'brokenBtn',
      disabled: false,
      isConnected: true,
      textContent: 'Broken',
      getAttribute: () => null,
      closest: (sel) => (sel.includes('button') ? deadBtn : null),
    };
    const liveBtn = {
      id: 'workingBtn',
      disabled: false,
      isConnected: true,
      textContent: 'Working',
      getAttribute: () => null,
      closest: (sel) => (sel.includes('button') ? liveBtn : null),
    };

    // 1. Dead click -> fires dead-click trace + action after 280 ms
    globalThis.document.dispatchClick({ target: deadBtn, defaultPrevented: false });
    await new Promise((r) => setTimeout(r, 320));
    const entry1 = logger.flush('manual');
    assert.ok(entry1, 'expected telemetry entry after dead click');
    assert.ok(entry1.trace.some((s) => s.op === 'dead-click' && s.id === 'brokenBtn' && s.label === 'brokenBtn'));

    // 2. Click that mutates DOM -> must NOT fire dead-click
    globalThis.document.dispatchClick({ target: liveBtn, defaultPrevented: false });
    if (observerCb) observerCb([{ type: 'attributes' }]);
    await new Promise((r) => setTimeout(r, 320));
    const entry2 = logger.flush('manual');
    assert.equal(entry2, null, 'live button click with DOM mutation must not log dead-click');

    detach();
    logger.close();
  } finally {
    globalThis.document = prevDoc;
    globalThis.MutationObserver = prevMO;
  }
});

test('skip-log: primaryAction fallbacks (play, coast, ambient, load, view), orbiflow:ui-noop telemetry, sub-0.3ms topStages, complete gpuMetrics, and drag-cadence breakdown', () => {
  const prevWin = globalThis.window;
  const winListeners = new Map();
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 2,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of (winListeners.get(ev?.type) || [])) fn(ev);
    },
  };

  try {
    let clock = 50_000;
    let syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, by: 'handover', events: [], slowFrames: [] };
    let viewState = { sig: '2*2', kind: 'S', print: 'jets', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=2*2' };
    let phaseState = { phase: 'rest', jsMs: 0.22, stage: 'fluid.render', resChanged: false };
    let fidState = { pops: 0, grade: 'sharp', drsScale: 1, source: 'fluid-s', anomalies: [] };
    let perfStages = {
      'fluid.render': { mean: 0.14, p95: 0.22, max: 0.26, n: 120 },
      'disc.draw': { mean: 0.05, p95: 0.08, max: 0.11, n: 120 },
    };
    let gpuState = {
      source: 'fluid-gl', gpuMs: 0, fboPasses: 27, drawCalls: 31,
      totalCompiles: 4, totalFboAllocs: 6, timerSupported: false,
      renderW: 1024, renderH: 768,
    };
    const noopCallbacks = [];

    const logger = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => clock,
      flushDelayMs: 0,
      idleFlushDelayMs: 0,
      attachLifecycle: false,
      getSync: () => syncState,
      getView: () => viewState,
      getFramePhase: () => phaseState,
      getFidelity: () => fidState,
      getPerfStages: () => perfStages,
      getGpuMetrics: () => gpuState,
      getUiState: () => ({ mainTab: 'pattern', theme: 'dark', marksOn: false }),
      onNoopClick: (d) => noopCallbacks.push(d),
    });
    const detach = logger.attachGestureCapture({});

    // 1. Initial static visit -> primaryAction falls back to 'load' (never ""), fidPpt/simPpt fallback to 1, topStages includes sub-0.3ms stages
    const epLoad = logger.flush('visit');
    assert.ok(epLoad);
    assert.equal(epLoad.primaryAction, 'load');
    assert.deepEqual(epLoad.actions, ['load']);
    assert.equal(epLoad.fidPpt, 1);
    assert.equal(epLoad.fidelity.simPpt, 1);
    assert.deepEqual(epLoad.topStages.map((s) => s.name), ['fluid.render', 'disc.draw']);
    assert.equal(epLoad.gpuMetrics.timerSupported, false);
    assert.equal(epLoad.gpuMetrics.fboPasses, 27);
    assert.equal(epLoad.gpuMetrics.drawCalls, 31);
    assert.equal(epLoad.gpuMetrics.compiles, 0);
    assert.equal(epLoad.gpuMetrics.fboAllocs, 0);

    // 2. Ambient fluid animation at rest (>12s with no UI events) -> primaryAction falls back to 'ambient'
    clock += 20_000;
    syncState = { ...syncState, frames: 180 };
    phaseState = { phase: 'fluid', jsMs: 0.19, stage: 'fluid.render', resChanged: false };
    gpuState = { ...gpuState, totalCompiles: 5, totalFboAllocs: 8, compiledThisFrame: 1, fboAllocThisFrame: 2 };
    const epAmbient = logger.flush('periodic');
    assert.ok(epAmbient);
    assert.equal(epAmbient.primaryAction, 'ambient');
    assert.equal(epAmbient.gpuMetrics.compiles, 1);
    assert.equal(epAmbient.gpuMetrics.fboAllocs, 2);

    // (and each of the other prints that go on by themselves in its seat, whatever the page says of the frame)
    for (const print of ['jets', 'fields', 'waves']) assert.equal(resolvePrimaryAction({ view: { print }, frames: 60, prevView: {} }), 'ambient', print);
    for (const source of ['fluid', 'fields', 'waves']) assert.equal(resolvePrimaryAction({ fid: { source }, frames: 60, prevView: {} }), 'ambient', source);
    assert.equal(resolvePrimaryAction({ view: { print: 'chain' }, fid: { source: 'chain' }, frames: 60, prevView: {} }), 'view');

    // 3. Coasting phase without recent actions -> primaryAction falls back to 'coast'
    clock += 15_000;
    syncState = { ...syncState, frames: 260 };
    phaseState = { phase: 'swipe', jsMs: 0.25, stage: 'disc.draw', resChanged: false };
    viewState = { ...viewState, print: 'chain' };
    fidState = { ...fidState, source: 'chain', ppt: null, simPpt: null, drsScale: 0.8 };
    const epCoast = logger.flush('periodic');
    assert.ok(epCoast);
    assert.equal(epCoast.primaryAction, 'coast');
    assert.equal(epCoast.fidPpt, 1.25);
    assert.equal(epCoast.fidelity.simPpt, 1.25);

    // 4. Playing view -> primaryAction falls back to 'play'
    clock += 15_000;
    syncState = { ...syncState, frames: 360 };
    phaseState = { phase: 'play', jsMs: 0.21, stage: 'disc.draw', resChanged: false };
    viewState = { ...viewState, playing: true };
    const epPlay = logger.flush('periodic');
    assert.ok(epPlay);
    assert.equal(epPlay.primaryAction, 'play');

    // 5. Static non-fluid view after view switch -> primaryAction falls back to 'view'
    viewState = { ...viewState, sig: '3*3', playing: false, print: 'chain', chart: 'plane' };
    phaseState = { phase: 'rest', jsMs: 0.12, stage: 'disc.draw', resChanged: false };
    logger.onViewChange('view');
    clock += 3_000;
    syncState = { ...syncState, frames: 375 };
    const epView = logger.flush('visit');
    assert.ok(epView);
    assert.equal(epView.primaryAction, 'view');

    // 6. Window 'orbiflow:ui-noop' event + noteNoopClick() -> increments ui.noopClicks and records 'noop-click' anomaly, plus drag-cadence skip
    clock += 2_000;
    globalThis.window.dispatchEvent({
      type: 'orbiflow:ui-noop',
      detail: { control: 'unfold-btn', sig: '2*2', reason: 'no-cuts' },
    });
    logger.noteNoopClick({ control: 'cut-btn', sig: '2*2', reason: 'elementary-sphere' });
    syncState = {
      ...syncState,
      frames: 450,
      skips: 3,
      events: [
        { first: 410, last: 410, at: clock - 400, kinds: ['cadence'], refreshes: 2, clockMs: 33.4, cause: 'drag-cadence (33.4 ms)' },
        { first: 430, last: 430, at: clock - 100, kinds: ['cadence'], refreshes: 1, clockMs: 33.2, cause: 'drag-cadence (33.2 ms)' },
      ],
    };
    logger.onSkipsChanged();
    const epNoop = logger.flush('manual');
    assert.ok(epNoop);
    assert.equal(noopCallbacks.length, 2);
    assert.equal(epNoop.diagnostics.ui.noopClicks, 2);
    assert.equal(epNoop.anomalies.filter((a) => a.kind === 'noop-click').length, 2);
    assert.ok(epNoop.anomalies.some((a) => a.kind === 'noop-click' && a.control === 'unfold-btn' && a.reason === 'no-cuts'));
    assert.ok(epNoop.trace.some((s) => s.op === 'noop-click' && s.control === 'cut-btn'));
    assert.equal(epNoop.causes['drag-cadence'], 2);
    assert.equal(epNoop.diagnostics.skipBreakdown.inputCadence, 2);

    detach();
    logger.close();
  } finally {
    globalThis.window = prevWin;
  }
});

test('debug top-line mode: owner device-ID allowlist, URL params, localStorage, local dev hosts, and #fps-hide control (14:38:04)', async () => {
  const {
    OWNER_DEVICE_IDS,
    TOPLINE_KEY,
    parseToplineParam,
    isLocalDevHost,
    resolveToplineDefault,
    createPageMeter,
  } = await import('../src/page-meter.js');

  assert.equal(TOPLINE_KEY, 'orbiflow-topline');
  const expectedOwners = [
    'dev_ff916c28cd724398',
    'dev_7c9b44cc6ffa46e5',
    'dev_a3c42aea241b4650',
    'dev_9a4067f647c343ed',
    'dev_917677e46a194b1f',
    'dev_4979a2998dd14bc6',
    'dev_237a763591744822',
    'dev_15a5141c7c6a4848',
    'dev_1918daf1024f403c',
    'dev_7b892b797c7b4252',
    'dev_b798d284fb4a43ce',
    'dev_9552f207cb6c4875',
  ];
  assert.deepEqual([...OWNER_DEVICE_IDS], expectedOwners);

  // 1. Public visitors on github.io / spacesheep.dev get clean page (OFF by default)
  for (const host of ['yaroslavvb.github.io', 'spacesheep.dev', 'abc123.spacesheep.app', 'example.com']) {
    assert.equal(resolveToplineDefault({ host, deviceId: 'dev_public_visitor_999' }), false, `${host} public visitor must be OFF`);
    assert.equal(resolveToplineDefault({ host, deviceId: '' }), false, `${host} blank deviceId must be OFF`);
  }

  // 2. Owner devices on production hosts get ON by default
  for (const id of expectedOwners) {
    assert.equal(resolveToplineDefault({ host: 'yaroslavvb.github.io', deviceId: id }), true, `owner ${id} on github.io must be ON`);
    assert.equal(resolveToplineDefault({ host: 'spacesheep.dev', deviceId: id }), true, `owner ${id} on spacesheep.dev must be ON`);
  }

  // 3. Local/dev hosts (localhost, 127.0.0.1, [::1], *.ts.net, file:) are ON by default even for unknown deviceId
  for (const host of ['localhost', 'localhost:8080', '127.0.0.1', '127.0.0.1:4173', '[::1]', '[::1]:3000', 'mini.tail123.ts.net', 'm5.ts.net:8000', 'file:']) {
    assert.equal(isLocalDevHost(host), true, `${host} is local/dev`);
    assert.equal(resolveToplineDefault({ host, deviceId: 'dev_public_visitor_999' }), true, `${host} default ON`);
  }
  assert.equal(resolveToplineDefault({ host: '', protocol: 'file:', deviceId: 'dev_public_visitor_999' }), true, 'file: protocol default ON');
  assert.equal(isLocalDevHost('yaroslavvb.github.io'), false);
  assert.equal(isLocalDevHost('spacesheep.dev'), false);

  // 4. localStorage explicit user choice ('0' / '1') overrides default allowlist/host
  assert.equal(resolveToplineDefault({ host: 'yaroslavvb.github.io', deviceId: expectedOwners[0], stored: '0' }), false);
  assert.equal(resolveToplineDefault({ host: '127.0.0.1', deviceId: 'dev_random', stored: '0' }), false);
  assert.equal(resolveToplineDefault({ host: 'yaroslavvb.github.io', deviceId: 'dev_public_visitor_999', stored: '1' }), true);

  // 5. Explicit URL params in ?query or #hash override localStorage, deviceId, and host
  for (const key of ['debug', 'topline', 'meter']) {
    assert.equal(parseToplineParam(`?${key}=1`, ''), true);
    assert.equal(parseToplineParam(`?${key}=0`, ''), false);
    assert.equal(parseToplineParam('', `#k=3333&${key}=1`), true);
    assert.equal(parseToplineParam('', `#k=3333&${key}=0`), false);
    assert.equal(resolveToplineDefault({ host: 'yaroslavvb.github.io', deviceId: 'dev_public', stored: '0', search: `?${key}=1` }), true);
    assert.equal(resolveToplineDefault({ host: 'yaroslavvb.github.io', deviceId: expectedOwners[0], stored: '1', hash: `#k=3333&${key}=0` }), false);
  }
  assert.equal(parseToplineParam('?k=3333', '#print=jets'), null);

  // 6. Clicking #fps-hide calls setTopline(false, true), persists TOPLINE_KEY='0', and hides via html.no-topline
  const classes = new Set();
  const rootEl = {
    classList: {
      toggle: (cls, on) => { if (on) classes.add(cls); else classes.delete(cls); },
      contains: (cls) => classes.has(cls),
    },
  };
  const fpsBtn = makeFakeElement();
  const fpsHideBtn = makeFakeElement();
  let fitCount = 0;
  const storage = makeMemoryStorage();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = storage;
  try {
    const meter = createPageMeter({
      rootEl,
      fpsBtn,
      fpsHideBtn,
      fpsCanvas: null,
      host: 'yaroslavvb.github.io',
      deviceId: expectedOwners[0],
      search: '',
      hash: '',
      isDark: () => false,
      getModel: () => null,
      getPrint: () => ({ kind: 'chain' }),
      getDisc: () => ({}),
      getFluid: () => ({}),
      getChainGl: () => null,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }) }),
      getGovernor: () => null,
      getSkipLog: () => null,
      getTimes: () => ({}),
      getC2El: () => null,
      getC3El: () => null,
      getFrameDrawCount: () => 0,
      isInTick: () => false,
      isShown2: () => true,
      isShown3: () => false,
      fluidy: () => false,
      activeChart: () => 'disc',
      fitMain: () => { fitCount++; },
      onEndPatternStreak: () => {},
    });
    assert.equal(meter.isToplineOff(), false, 'owner device starts with topline ON');
    assert.equal(classes.has('no-topline'), false);
    let stopped = false;
    fpsHideBtn.dispatch('click', { stopPropagation: () => { stopped = true; } });
    assert.equal(stopped, true);
    assert.equal(meter.isToplineOff(), true, 'clicking #fps-hide hides topline');
    assert.equal(classes.has('no-topline'), true);
    assert.equal(storage.getItem(TOPLINE_KEY), '0');
    assert.ok(fitCount >= 1);
    // Bringing it back on a default-ON device clears TOPLINE_KEY so reload stays ON (check.mjs contract)
    meter.setTopline(true, true);
    assert.equal(meter.isToplineOff(), false);
    assert.equal(storage.getItem(TOPLINE_KEY), null);
  } finally {
    globalThis.localStorage = prevLS;
  }

  // 7. Public visitor enabling via setTopline(true, true) persists '1'
  const pubClasses = new Set();
  const pubRoot = { classList: { toggle: (cls, on) => { if (on) pubClasses.add(cls); else pubClasses.delete(cls); }, contains: (cls) => pubClasses.has(cls) } };
  const pubStorage = makeMemoryStorage();
  globalThis.localStorage = pubStorage;
  try {
    const pubMeter = createPageMeter({
      rootEl: pubRoot,
      fpsBtn: makeFakeElement(),
      fpsHideBtn: makeFakeElement(),
      fpsCanvas: null,
      host: 'yaroslavvb.github.io',
      deviceId: 'dev_public_visitor_999',
      search: '',
      hash: '',
      isDark: () => false,
      getModel: () => null,
      getPrint: () => ({ kind: 'chain' }),
      getDisc: () => ({}),
      getFluid: () => ({}),
      getChainGl: () => null,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }) }),
      getGovernor: () => null,
      getSkipLog: () => null,
      getTimes: () => ({}),
      getC2El: () => null,
      getC3El: () => null,
      getFrameDrawCount: () => 0,
      isInTick: () => false,
      isShown2: () => true,
      isShown3: () => false,
      fluidy: () => false,
      activeChart: () => 'disc',
      fitMain: () => {},
      onEndPatternStreak: () => {},
    });
    assert.equal(pubMeter.isToplineOff(), true, 'public visitor on github.io starts hidden');
    assert.equal(pubClasses.has('no-topline'), true);
    pubMeter.setTopline(true, true);
    assert.equal(pubMeter.isToplineOff(), false);
    assert.equal(pubStorage.getItem(TOPLINE_KEY), '1', 'public visitor explicit ON is stored as 1');
  } finally {
    globalThis.localStorage = prevLS;
  }

  // 8. Template & CSS contract for #fps-hide inside 16px .fps-row
  const tpl = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  assert.match(tpl, /id="fps-hide"[^>]*aria-label="Hide debug bar"/);
  // (D alone brings it back since his note of Fri 11 Dec 2026, 21:51: "Pressing D on iPad and other keyboards should
  //  enable the debug mode, which shows the skips and ghosts"; the chord with Cmd or Ctrl is kept, page-meter.js)
  assert.match(tpl, /title="Hide debug bar \(press D to bring it back\)"/);
  const meterSrc = fs.readFileSync(new URL('../src/page-meter.js', import.meta.url), 'utf8');
  assert.match(meterSrc, /const alone = !ev\.altKey && !ev\.metaKey && !ev\.ctrlKey && !isTypingTarget\(document\.activeElement\);/, 'D alone, and not while a field has the keyboard');
  assert.match(meterSrc, /const chord = !ev\.altKey && !ev\.shiftKey && \(APPLE_KEYS \? ev\.metaKey && !ev\.ctrlKey : ev\.ctrlKey && !ev\.metaKey\);/, 'the chord as it was');
  assert.match(css, /\.fps-row\s*\{[^}]*height:\s*16px/);
  assert.match(css, /\.fps-hide\s*\{[^}]*pointer-events:\s*auto/);
  assert.match(css, /html\.full\s+\.fps-hide\s*\{\s*display:\s*none;\s*\}/);
});

test('skip-log: buildTs, topbarGrade/sharpnessGrade, Pixel 10 Pro XL Spacesheep visit/flush, catalog false-alarm guard, noop dedup, and full trace paths', async () => {
  const { resolveToplineDefault } = await import('../src/page-meter.js');
  assert.equal(resolveToplineDefault({ host: 'spacesheep.dev', deviceId: 'dev_7b892b797c7b4252' }), true, 'Pixel 10 Pro XL defaults topline ON on Spacesheep');
  assert.equal(resolveToplineDefault({ host: 'spacesheep.dev', deviceId: 'dev_b798d284fb4a43ce' }), true, 'M5 Chrome owner ID defaults topline ON');
  assert.equal(resolveToplineDefault({ host: 'spacesheep.dev', deviceId: 'dev_9552f207cb6c4875' }), true, 'iPad Safari owner ID defaults topline ON');

  const docListeners = new Map();
  const winListeners = new Map();
  let hashNow = '#2*2';
  let animRafCalls = 0;
  let famDialogOpen = false;
  let uiTextNow = '532 · jets · globe';
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setNavigator = (val) => Object.defineProperty(globalThis, 'navigator', { value: val, configurable: true, writable: true });
  const prevLS = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevMutObs = globalThis.MutationObserver;
  const prevBuild = globalThis.__ORBIFLOW_BUILD__;
  const prevBuildTs = globalThis.__ORBIFLOW_BUILD_TS__;
  const mutObsCallbacks = new Set();
  const triggerDomMutation = () => { for (const cb of mutObsCallbacks) cb([{ type: 'childList' }]); };

  const posted = [];
  let inFlightResolve = null;
  let fetchMode = 'blocking';
  const fakeFetch = (_url, init) => {
    posted.push(JSON.parse(init.body));
    if (fetchMode === 'blocking' && posted.length === 1) {
      return new Promise((res) => { inFlightResolve = () => res({ ok: true }); });
    }
    return Promise.resolve({ ok: true });
  };

  let clock = 10_000;
  let perf = 1000;
  const advance = (ms) => { clock += ms; perf += ms; };
  let playRate = 1;
  let playDir = 1;
  let cutOpen = false;
  let unfOpen = false;
  let zipOpen = false;
  let tcOpen = false;
  let viewState = { sig: '2*2', kind: 'S', print: 'chain', chart: 'globe', zoom: 1, tier: 0, playing: false };
  let syncState = {
    frames: 0, skips: 0, screenSkips: 0, clockSkips: 0, handoverSkips: 0,
    fps: 60, clockHz: 60, drawHz: 60, div: 1,
    handoverMs: { usual: 1.0, worst: 1.8 }, workMs: { usual: 2.0, worst: 3.1 },
    events: [], slowFrames: [],
  };
  let fidState = {
    grade: 'soft', worstGrade: 'soft', ppt: 1.32, worstPpt: 1.45, simPpt: 1.32, drsScale: 0.92,
    source: 'chain', canvasW: 800, canvasH: 600, pops: 0, anomalies: [], events: [], nearMisses: [],
  };

  const makeEl = (id, tag = 'BUTTON', extra = {}) => ({
    nodeType: 1,
    tagName: tag,
    type: extra.type || '',
    id,
    dataset: extra.dataset || {},
    open: !!extra.open,
    value: extra.value ?? '0',
    defaultValue: extra.defaultValue ?? extra.value ?? '0',
    disabled: false,
    title: extra.title || '',
    textContent: extra.textContent || '',
    classList: { contains: (c) => !!extra.classes?.has(c) },
    getAttribute: (k) => (k === 'aria-label' ? (extra.aria || '') : null),
    closest(sel) {
      if (sel.includes(`#${id}`)) return this;
      if (sel.includes('button') && tag === 'BUTTON') return this;
      if (sel.includes('dialog') && tag === 'DIALOG') return this;
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
  });

  const famBtn = makeEl('famous-key', 'BUTTON');
  const go2Btn = makeEl('go2', 'BUTTON');
  const resetBtn = makeEl('reset2', 'BUTTON');
  const unfNextBtn = makeEl('unf-next', 'BUTTON');
  const zipNextBtn = makeEl('zip-next', 'BUTTON');
  const unfRange = makeEl('unf-range', 'INPUT', { type: 'range', value: '0.1', defaultValue: '0.1' });
  const zipRange = makeEl('zip-range', 'INPUT', { type: 'range', value: '0.2', defaultValue: '0.2' });

  globalThis.window = {
    innerWidth: 412,
    innerHeight: 915,
    devicePixelRatio: 2.5,
    __ORBIFLOW_BUILD__: 'deadbeef',
    __ORBIFLOW_BUILD_TS__: '2026-12-12T04:00:00Z',
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, []);
      winListeners.get(ev).push(fn);
    },
    removeEventListener: () => {},
    dispatchEvent: (ev) => {
      for (const fn of (winListeners.get(ev.type) || [])) fn(ev);
    },
  };
  globalThis.location = { hostname: 'spacesheep.dev', protocol: 'https:', search: '', hash: hashNow };
  globalThis.document = {
    visibilityState: 'visible',
    title: 'Orbiflow',
    getElementById: (id) => (id === 'famous' ? { open: famDialogOpen } : null),
    body: { textContent: '' },
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
    removeEventListener: () => {},
  };
  Object.defineProperty(globalThis.document, 'body', {
    configurable: true,
    get: () => ({ textContent: uiTextNow }),
  });
  setNavigator({ userAgent: 'Pixel 10 Pro XL Android Chrome', hardwareConcurrency: 8, deviceMemory: 12 });
  globalThis.localStorage = makeMemoryStorage();
  globalThis.requestAnimationFrame = (fn) => { animRafCalls++; fn(); return animRafCalls; };
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() { mutObsCallbacks.add(this.cb); }
    disconnect() { mutObsCallbacks.delete(this.cb); }
  };

  try {
    const logger = createSkipLogger({
      defaultEndpoint: 'https://fn-telemetry.mathornament.workers.dev/api/ingest',
      now: () => clock,
      perfNow: () => perf,
      fetch: fakeFetch,
      attachLifecycle: false,
      visitDwellMs: 0,
      getSync: () => syncState,
      getFidelity: () => fidState,
      getView: () => viewState,
      getUiState: () => ({
        sharpnessGrade: 'soft',
        unfoldOpen: unfOpen,
        zipOpen: zipOpen,
        tcOpen: tcOpen,
        cutOpen: cutOpen,
        playRate,
        playDir,
      }),
      getBuildTs: () => '2026-12-12T04:00:00Z',
    });
    logger.attachGestureCapture();

    // 1. Visit on spacesheep sends immediately (does not wait 5s batch timer), carries buildTs & topbarGrade
    syncState = { ...syncState, frames: 30 };
    const visitEp = logger.flush('visit');
    assert.ok(visitEp);
    assert.equal(visitEp.buildTs, '2026-12-12T04:00:00Z');
    assert.equal(visitEp.diagnostics.topbarGrade, 'soft');
    assert.equal(visitEp.fidelity.topbarGrade, 'soft');
    assert.equal(visitEp.diagnostics.ui.sharpnessGrade, 'soft');
    assert.equal(compactReportForStorage(visitEp).buildTs, '2026-12-12T04:00:00Z');
    assert.equal(compactReportForStorage(visitEp).topbarGrade, 'soft');
    assert.equal(posted.length, 1, 'visit on spacesheep dispatches immediately even with batchDelayMs=5000');

    // 2. Worst topbar sharpness grade logged via noteGrade() & queued while visit POST is still inFlight
    logger.noteGrade('blurry', 2.4);
    advance(1000);
    syncState = { ...syncState, frames: 90 };
    const epBlurry = logger.flush('idle-sleep');
    assert.equal(epBlurry.fidWorstGrade, 'blurry');
    assert.equal(epBlurry.fidWorstPpt, 2.4);

    // 3. While posted[0] is still inFlight, idle-sleep batch is queued (NOT dropped!) and retries after resolution
    assert.equal(posted.length, 1, 'second batch held in queue while first POST is inFlight');
    inFlightResolve();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(posted.length, 2, 'queued batch flushed automatically once inFlight resolved');

    fetchMode = 'instant';

    // 4. famous-key double synthetic click while #famous dialog opens must NOT fire false dead-click
    const fireClick = (target, opts = {}) => {
      const listeners = docListeners.get('click') || [];
      const ev = { target, defaultPrevented: !!opts.defaultPrevented, isTrusted: opts.isTrusted !== false };
      for (const fn of listeners) fn(ev);
      return ev;
    };
    advance(500);
    famDialogOpen = true;
    fireClick(famBtn); // 1st synthetic click opens #famous
    advance(2);
    fireClick(famBtn); // 2nd synthetic click hits already-open #famous
    await new Promise((r) => setTimeout(r, 320));

    // 5. defaultPrevented set asynchronously by bubble handler (like go2 long-press) suppresses dead-click
    const go2Ev = fireClick(go2Btn);
    go2Ev.defaultPrevented = true;
    await new Promise((r) => setTimeout(r, 320));

    // 6. Real eval controls + tracked UI transitions + scrub sliders + view switches record full trace paths
    advance(200);
    viewState = { ...viewState, sig: '532', print: 'jets', chart: 'globe' };
    logger.onViewChange('view');
    viewState = { ...viewState, print: 'waves' };
    logger.onViewChange('view');
    viewState = { ...viewState, chart: 'peirce' };
    logger.onViewChange('view');

    advance(100);
    unfOpen = true;
    tcOpen = true;
    playRate = 4;
    playDir = -1;
    logger.onMotionEnd();
    advance(100);
    unfOpen = false;
    tcOpen = false;
    zipOpen = true;
    logger.onMotionEnd();

    // Cut slider / cut toggle hash change
    hashNow = '#532&p=0.5&c=1.2';
    globalThis.location.hash = hashNow;
    logger.onMotionEnd();

    // Unfold step / zip step / reset / scrub controls
    uiTextNow = '532 · waves · step2';
    fireClick(unfNextBtn);
    triggerDomMutation();
    await new Promise((r) => setTimeout(r, 10));
    uiTextNow = '532 · waves · zip3';
    fireClick(zipNextBtn);
    triggerDomMutation();
    await new Promise((r) => setTimeout(r, 10));
    uiTextNow = '532 · reset';
    fireClick(resetBtn);
    triggerDomMutation();
    await new Promise((r) => setTimeout(r, 10));

    const inputListeners = docListeners.get('input') || [];
    unfRange.value = '0.65';
    for (const fn of inputListeners) fn({ target: unfRange });
    zipRange.value = '0.80';
    for (const fn of inputListeners) fn({ target: zipRange });
    await new Promise((r) => setTimeout(r, 400));

    // Duplicate noop-click within 100ms deduplicates cleanly (Date.now vs perf.now fixed)
    advance(50);
    logger.noteNoopClick({ control: 'tc-m', sig: '532', reason: 'none' });
    fidState = {
      ...fidState,
      anomalies: [{ kind: 'noop-click', t: perf, severity: 'low', control: 'tc-m', reason: 'none' }],
    };

    advance(500);
    syncState = { ...syncState, frames: 200 };
    const epTrace = logger.flush('manual');
    assert.ok(epTrace);
    const ops = (epTrace.trace || []).map((s) => s.op);
    assert.equal(ops.includes('dead-click'), false, 'famous-key double click and defaultPrevented go2 must not emit dead-click');
    for (const expectedOp of ['chart', 'unfold', 'zip', 'tc', 'play-rate', 'play-dir', 'cut', 'unfold-step', 'zip-step', 'reset', 'unfold-scrub', 'zip-scrub']) {
      assert.ok(ops.includes(expectedOp), `trace must include ${expectedOp}; got ${JSON.stringify(ops)}`);
    }
    const noopAnoms = (epTrace.anomalies || []).filter((a) => a.kind === 'noop-click');
    assert.equal(noopAnoms.length, 1, 'single noop-click must not double-log across trace & anomalies');

    logger.close();
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.location = prevLoc;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete globalThis.navigator;
    globalThis.localStorage = prevLS;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.MutationObserver = prevMutObs;
    globalThis.__ORBIFLOW_BUILD__ = prevBuild;
    globalThis.__ORBIFLOW_BUILD_TS__ = prevBuildTs;
  }
});

test('skip-log: an episode carries what its skips rest on: how long each picture stood, the pictures lost, and the older count beside it', async () => {
  // "It's showing 53 frames per second, but nothing is skipping, so I think the telemetry is wrong" (Fri 11 Dec 2026,
  // 22:04): the episode of that minute had 98 frames, a rate and 7 skips, and nothing to tell which of them was right
  const { createSyncMonitor } = await import('../src/vsync.js');
  const { formatSkipAccount } = await import('../src/skip-log-format.js');
  const storage = makeMemoryStorage(), sent = [];
  const mon = createSyncMonitor({ targetHz: 60, maxClockHz: 120 });
  const H = 1000 / 120;
  let clock = 1_000_000, t = 1000;
  const logger = createSkipLogger({
    storage, now: () => clock + t, perfNow: () => t, flushDelayMs: 0, attachLifecycle: false,
    getSync: () => mon.stats(), getLatency: () => ({ recentFps: 57.4 }),
    getView: () => ({ sig: 'oo', kind: 'H', print: 'scrolls', chart: 'disc', zoom: 1.5, tier: 0, playing: false, url: '#k=oo' }),
    search: '?skiplog=https://collector.test/ingest', send: (ep, body) => sent.push(JSON.parse(body)),
  });
  const play = (n, stands) => { for (let i = 0; i < n; i++) { t += stands(i) * H; mon.clock(t); mon.handed(t, 0.4); mon.frame('pattern', t, 120, 2); } };
  play(10, () => 2);
  logger.onViewChange('init');
  play(300, (i) => (i % 10 === 5 ? 3 : 2));      // every tenth picture stands 25 ms
  const a = logger.flush('manual');
  assert.equal(a.skipRule, 2);
  assert.equal(a.fps, 57.4, 'the rate of the frame clock stays as it was');
  assert.deepEqual([a.stood.hz, a.stood.by[0], a.stood.by[1], a.stood.by[3], a.stood.by[4]], [120, 0, 0, 30, 0]);
  const pictures = a.stood.by.reduce((x, y) => x + y, 0);
  assert.equal(a.lostPictures, 15);
  assert.equal(a.skips, 15, 'two halves within a second are one skip');
  assert.ok(Math.abs((60 * a.stood.ms) / 1000 - pictures - a.lostPictures) < 0.1, 'what was due in that time, less what came, is what was lost');
  assert.ok(Math.abs(a.fpsMotion - (1000 * pictures) / a.stood.ms) <= 0.05 && a.fpsMotion >= 57 && a.fpsMotion <= 57.3, `${a.fpsMotion} a second of the motion: 60 less three`);
  assert.equal(a.skipRuns, mon.runStats().skips);
  assert.equal(a.slowNotes.at(-1), `stood (steps of 120 a second) 2:${a.stood.by[2]} 3:30; lost 15; runs ${a.skipRuns}`);
  assert.equal(Object.values(a.causes).reduce((x, y) => x + y, 0), a.skips, 'and each skip has its cause');
  assert.equal(a.skipEvents.reduce((x, e) => x + e.n, 0) <= a.skips, true);
  assert.ok(a.skipEvents.every((e) => e.n >= 1 && e.lost >= 0.5), JSON.stringify(a.skipEvents[0]));
  assert.deepEqual(sent.at(-1).stood, a.stood);
  const kept = JSON.parse(JSON.stringify(compactReportForStorage(a)));
  assert.deepEqual([kept.skipRule, kept.skipRuns, kept.lostPictures, kept.fpsMotion, kept.stood], [2, a.skipRuns, 15, a.fpsMotion, a.stood]);

  // the next one has the difference alone, and a smooth one no note
  play(120, () => 2);
  const b = logger.flush('manual');
  assert.deepEqual([b.skips, b.lostPictures, b.skipRuns, b.fpsMotion, b.stood.by], [0, 0, 0, 60, [0, 0, 120, 0, 0]]);
  assert.ok(Math.abs(b.stood.ms - 2000) <= 1, `${b.stood.ms} ms`);
  assert.equal(b.slowNotes.some((n) => /stood/.test(n)), false);
  // from nothing after a reset
  mon.reset();
  play(60, (i) => (i === 30 ? 4 : 2));
  const c = logger.flush('manual');
  assert.deepEqual([c.skips, c.lostPictures, c.stood.by[4]], [1, 1, 1]);
  logger.close();

  // a state without the table (another page's meter, an older copy) leaves the episode as it was
  assert.deepEqual(formatSkipAccount({ skips: 3, frames: 100 }), { fields: {}, note: '', counts: null });
  // an entry of the log that only filled up the skip before it is no cause of its own
  const { formatSkipEventsBatch } = await import('../src/skip-log-format.js');
  const two = formatSkipEventsBatch([{ at: 5, kinds: ['late'], clockMs: 25, n: 1, lost: 0.5 }, { at: 600, kinds: ['late'], clockMs: 25, n: 0, lost: 0.5 }, { at: 900, kinds: ['late'], handedMs: 9, n: 3, lost: 3 }], [], 'handover', 0, 0, () => {});
  assert.deepEqual(two.causes, { clock: 1, handover: 3 });
  assert.equal(two.skipEvents.length, 2);
  // and one that does not say how many it holds is one, as before
  assert.deepEqual(formatSkipEventsBatch([{ at: 5, kinds: ['late'], clockMs: 25 }], [], 'clock', 0, 0, () => {}).causes, { clock: 1 });
});

test('skip-log: 93-skip episode retains full skipBreakdown & causes attribution across incremental drains', () => {
  let clock = 10000;
  let viewState = { sig: '2222', kind: 'E', print: 'jets', chart: 'plane', zoom: 1, tier: 0, playing: true, url: '#k=2222&print=jets' };
  const events = [];
  const slowFrames = [];
  const syncState = { frames: 0, skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: 0.4, events, slowFrames };
  const gpuState = { source: 'fluid-gl', gpuMs: 0.3, fboPasses: 10, drawCalls: 12, totalCompiles: 0, totalFboAllocs: 0 };

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => viewState,
    getGpuMetrics: () => gpuState,
    getFramePhase: () => ({ phase: 'play', jsMs: 0.7, stage: 'fluid.render', resChanged: false }),
  });
  logger.onViewChange('init');

  for (let i = 0; i < 93; i++) {
    clock += 50;
    syncState.frames += 3;
    syncState.skips += 1;
    const kinds = i % 3 === 0 ? ['clock'] : i % 3 === 1 ? ['held'] : ['late'];
    const cause = i % 3 === 0 ? 'clock' : i % 3 === 1 ? 'shown-held' : 'late';
    events.push({
      frame: syncState.frames,
      t: clock,
      want: 16.67,
      clockMs: i % 3 === 0 ? 33.33 : 16.67,
      workMs: i % 3 === 2 ? 19.5 : 0.7,
      handedMs: 0.4,
      shownMs: i % 3 === 1 ? 25.0 : 16.67,
      kinds,
      cause,
      action: i < 40 ? 'play' : 'swipe',
    });
    logger.onSkipsChanged();
  }

  const ep = logger.flush('burst');
  assert.ok(ep);
  assert.equal(ep.skips, 93);
  const breakdownSum = Object.values(ep.diagnostics?.skipBreakdown || {}).reduce((a, b) => a + b, 0);
  assert.equal(breakdownSum, 93, `diagnostics.skipBreakdown must sum to 93, got ${breakdownSum}`);
  const causesSum = Object.values(ep.causes || {}).reduce((a, b) => a + b, 0);
  assert.equal(causesSum, 93, `causes must sum to 93, got ${causesSum}`);
  logger.close();
});

test('skip-log: view switch attribution, shutTaps peak tracking, and per-episode blankFrames delta', () => {
  let clock = 20000;
  let viewState = { sig: '442', kind: 'S', print: 'clocks', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=442&print=clocks' };
  let syncState = { frames: 60, skips: 1, fps: 60, clockHz: 60, by: 'handover', events: [{ frame: 60, t: clock, want: 16.67, kinds: ['clock'], cause: 'clock' }], slowFrames: [] };
  let gpuState = {
    source: '2d', gpuMs: 0, fboPasses: 0, drawCalls: 1,
    totalCompiles: 0, totalFboAllocs: 0, timerSupported: false,
    renderW: 800, renderH: 800, shutTaps: 0, childActive: false,
  };
  let fidState = { pops: 0, grade: 'sharp', drsScale: 1, source: '2d', blankFrames: 0, anomalies: [] };

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => viewState,
    getGpuMetrics: () => gpuState,
    getFidelity: () => fidState,
  });
  logger.onViewChange('init');

  // Peak shutTaps: 14 active during swipe, then drops to 0 when idle at flush
  clock += 100;
  logger.noteFrameRendered({ ...gpuState, shutTaps: 14, childActive: true });
  clock += 100;
  logger.noteFrameRendered({ ...gpuState, shutTaps: 0, childActive: false });
  fidState = { ...fidState, blankFrames: 2 };

  // Simulate page.setPrint(): applyPrint() mutates viewState & compiles fluid-gl for NEW view (jets) BEFORE calling onViewChange('print')
  clock += 200;
  viewState = { ...viewState, print: 'jets' };
  gpuState = {
    source: 'fluid-gl', gpuMs: 0.4, fboPasses: 18, drawCalls: 22,
    totalCompiles: 39, totalFboAllocs: 36, compiledThisFrame: 39, fboAllocThisFrame: 36,
    timerSupported: false, renderW: 512, renderH: 512, shutTaps: 0, childActive: false,
  };
  logger.onViewChange('print');
  const leavingEp = logger.list().at(-1);
  assert.ok(leavingEp, 'leaving clocks episode must flush on view change');
  assert.equal(leavingEp.print, 'clocks');
  assert.equal(leavingEp.gpuMetrics.source, '2d', 'leaving clocks episode must NOT be attributed fluid-gl');
  assert.equal(leavingEp.gpuMetrics.compiles, 0, 'leaving clocks episode must have 0 fluid compiles');
  assert.equal(leavingEp.gpuMetrics.fboAllocs, 0, 'leaving clocks episode must have 0 fluid fboAllocs');
  assert.equal(leavingEp.gpuMetrics.shutTaps, 14, 'peak shutTaps=14 preserved after dropping to 0');
  assert.equal(leavingEp.gpuMetrics.childActive, true, 'peak childActive preserved');
  assert.equal(leavingEp.fidelity.blankFrames, 2, 'first episode reports delta blankFrames=2');

  // Next episode is jets: inherits the 39 compiles / 36 fboAllocs without delta loss, and blankFrames delta resets to 0
  clock += 300;
  syncState = { ...syncState, frames: 120, skips: 2, events: [...syncState.events, { frame: 120, t: clock, want: 16.67, kinds: ['clock'], cause: 'clock' }] };
  const jetsEp = logger.flush('manual');
  assert.ok(jetsEp);
  assert.equal(jetsEp.print, 'jets');
  assert.equal(jetsEp.gpuMetrics.source, 'fluid-gl');
  assert.equal(jetsEp.gpuMetrics.compiles, 39, 'new jets episode owns all 39 fluid-gl compiles');
  assert.equal(jetsEp.gpuMetrics.fboAllocs, 36, 'new jets episode owns all 36 fluid-gl fboAllocs');
  assert.equal(jetsEp.fidelity.blankFrames, 0, 'second episode delta blankFrames=0 when cumulative counter unchanged');

  // Third episode sees +1 cumulative blankFrame -> delta 1
  clock += 300;
  fidState = { ...fidState, blankFrames: 3 };
  syncState = { ...syncState, frames: 180, skips: 3, events: [...syncState.events, { frame: 180, t: clock, want: 16.67, kinds: ['clock'], cause: 'clock' }] };
  const ep3 = logger.flush('manual');
  assert.equal(ep3.fidelity.blankFrames, 1, 'third episode reports delta blankFrames=1');
  logger.close();
});

test('page-fidelity: pre-swap waves-gl probe ignores post-swap clear, catches true black render, and suppresses on tab return', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevPerf = globalThis.performance;
  const prevLS = globalThis.localStorage;
  let hidden = false;
  let nowMs = 1000;
  const scheduledLater = [];
  const docListeners = new Map();
  let skipLogInstance = null;

  const makeMockCanvas = (w = 400, h = 400, kind = 'main') => {
    const ctx2d = {
      fillStyle: '#fff',
      clearRect() {},
      drawImage(src) {
        if (src && src._kind === 'waves') {
          this._capturedFill = src._preSwapFill;
        }
      },
      getImageData(_x, _y, cw, ch) {
        const len = cw * ch * 4;
        const data = new Uint8ClampedArray(len);
        const v = this._capturedFill === 'black' ? 0 : 210;
        for (let i = 0; i < len; i += 4) {
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }
        return { data };
      },
      fillRect() {},
      setTransform() {},
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      arc() {},
      fill() {},
      fillText() {},
      measureText: () => ({ width: 10 }),
    };
    return {
      _kind: kind,
      _preSwapFill: 'white',
      width: w,
      height: h,
      style: {},
      classList: { toggle() {}, add() {}, remove() {} },
      getContext(type) {
        return type === '2d' ? ctx2d : null;
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
      addEventListener() {},
      removeEventListener() {},
      querySelector: () => null,
      appendChild() {},
    };
  };

  const c2El = makeMockCanvas(400, 400, 'main');
  const c3El = makeMockCanvas(0, 0, '3d');
  const wavesCanvas = makeMockCanvas(400, 400, 'waves');
  const rootEl = {
    querySelector: (sel) => (sel === 'canvas.waves-gl' ? wavesCanvas : null),
    appendChild() {},
    classList: { toggle() {}, add() {}, remove() {} },
  };
  const fpsCanvas = makeMockCanvas(120, 40, 'fps');
  const noopBtn = { addEventListener() {}, style: { setProperty() {}, removeProperty() {} }, textContent: '', setAttribute() {}, classList: { toggle() {} } };

  try {
    globalThis.localStorage = makeMemoryStorage();
    globalThis.performance = { ...prevPerf, now: () => nowMs };
    globalThis.document = {
      get hidden() { return hidden; },
      get visibilityState() { return hidden ? 'hidden' : 'visible'; },
      createElement: (tag) => (tag === 'canvas' ? makeMockCanvas(32, 32, 'probe') : { style: {}, appendChild() {}, addEventListener() {} }),
      addEventListener: (t, fn) => {
        if (!docListeners.has(t)) docListeners.set(t, []);
        docListeners.get(t).push(fn);
      },
      removeEventListener() {},
    };
    globalThis.window = {
      addEventListener() {},
      removeEventListener() {},
      location: { search: '', hash: '', href: 'https://example.test/' },
    };

    const pf = createPageFidelity(withPage({
      rootEl,
      fpsBtn: noopBtn,
      fpsHideBtn: noopBtn,
      fpsCanvas,
      c2El,
      c3El,
      isDark: () => false,
      getModel: () => ({ sig: '442', kind: 'S' }),
      getPrint: () => ({ kind: 'waves', base: 'solid' }),
      getDisc: () => ({
        isBlankRender: () => false,
        getGpuMetrics: () => null,
        holding: () => false,
        moving: () => false,
        rect: () => ({ R: 180, cx: 200, cy: 200 }),
        Rpx: () => 180,
        scaleE: 1,
        cellScale: 1,
        renderPath: () => 'waves',
      }),
      getFluid: () => ({ isRunning: () => false, hasDomain: () => false, isActive: () => false }),
      getChainGl: () => null,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, rate: '60hz', drawHz: 60 }) }),
      getStage: () => null,
      getPaneBridge: () => ({ on: false, getGl: () => null }),
      getPane: () => 'pattern',
      getPlayCtrl: () => ({ isPlaying: () => false, getPlay: () => null }),
      getFluidInitStats: () => null,
      getFstate: () => ({ didMove: false, zoomChanged: false }),
      getLodGov: () => ({ justRestored: false, clearPending() {}, update() {} }),
      getGlide: () => null,
      getPendingSlide: () => null,
      getSlideUntil: () => 0,
      getSlideSettleFrames: () => 0,
      decSlideSettleFrames: () => {},
      getFrameDrawCount: () => 10,
      getLastFrameBlurred: () => false,
      getLastWheelAt: () => 0,
      isInTick: () => false,
      isShown2: () => true,
      isShown3: () => false,
      fluidy: () => false,
      activeChart: () => 'globe',
      isRosette: () => false,
      getPatZoom: () => 1,
      getUhpAngle: () => 0,
      getRiemannView: () => null,
      getTimes: () => [],
      fitMain: () => {},
      request: (reason) => scheduledLater.push({ type: 'request', reason }),
      onKnobsRefresh: () => {},
      onTierInvalidate: () => {},
    }));

    skipLogInstance = pf.initTelemetry({
      currentView: () => ({ sig: '442', kind: 'S', print: 'waves', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=442&print=waves' }),
      buildSnapshot: () => ({}),
      buildFramePhase: () => ({}),
      readFidelity: () => pf.fidelity.get(),
    });
    assert.ok(pf.fidelity);
    assert.ok(skipLogInstance);
    hidden = true;
    for (const fn of (docListeners.get('visibilitychange') || [])) fn();
    hidden = false;
    nowMs = 1500;
    for (const fn of (docListeners.get('visibilitychange') || [])) fn();
    assert.ok(scheduledLater.some((e) => e.type === 'request'), 'tab return requests redraw');
    // During 450 ms suppression window, blank-screen anomaly does NOT fire even across repeated blank samples
    const zeroPixels = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 0; i < 6; i++) {
      pf.fidelity.sampleCanvasPixels(zeroPixels, 32, 32, { ts: 1600 + i, source: 'waves', viewKey: '442:waves:globe' });
    }
    assert.equal(pf.fidelity.get().anomalies.some((a) => a.kind === 'blank-screen'), false, 'tab-return 450ms window suppresses blank-screen anomaly');

    // Past suppression window, solid black waves pixels MUST be caught as blank-screen!
    nowMs = 2500;
    const black = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 3; i < black.length; i += 4) black[i] = 255;
    const beforeBlankFrames = pf.fidelity.get().blankFrames;
    for (let i = 0; i < 6; i++) {
      nowMs = 2500 + i;
      pf.fidelity.sampleCanvasPixels(black, 32, 32, { ts: nowMs, source: 'waves', viewKey: '442:waves:globe' });
    }
    assert.equal(pf.fidelity.get().blankFrames, beforeBlankFrames + 6, 'real solid black renders after suppression count as blankFrames');
    assert.ok(pf.fidelity.get().anomalies.some((a) => a.kind === 'blank-screen'), 'real solid black render after suppression MUST trigger blank-screen anomaly');

    wavesCanvas._preSwapFill = 'white';
    pf.afterFrameFidelity(
      { t: 2600, p: { draw: true, stepSec: 1 / 60, rate: '60hz', div: 1 }, force: false, resChanged: false },
      { blurNow: false, activeDraw: true, camAcc: { fid: { slideDelta: 0 }, resetFidelity() {} }, cameraSnap: {} },
    );
    wavesCanvas._preSwapFill = 'black';
    assert.equal(pf.fidelity.get().blankFrames, beforeBlankFrames + 6, 'post-swap canvas clear does not trigger synchronous blank frame');
  } finally {
    try { skipLogInstance?.close?.(); } catch {}
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.performance = prevPerf;
    globalThis.localStorage = prevLS;
  }
});

test('skip-log: records solver settings (simRes, dyeRes, tier, pxPerTexel, tc, visc, rate) on flushed episodes', () => {
  const storage = makeMemoryStorage();
  const sent = [];
  const logger = createSkipLogger({
    storage,
    now: () => 5000,
    search: '?skiplog=http://m5:31089/log',
    hash: '#k=444&p=012&c=&chart=uhp&print=jets&tc=c4.1.2_t2.0.1&rate=16&play=1',
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => ({ frames: 120, skips: 1, fps: 60, displayHz: 60 }),
    getView: () => ({
      sig: '444', kind: 'H', print: 'jets', chart: 'uhp', mode: 'fluid', zoom: 1, tier: 1, playing: true,
      url: '#k=444&p=012&c=&chart=uhp&print=jets&tc=c4.1.2_t2.0.1&rate=16&play=1',
    }),
    getUiState: () => ({ visc: 0.75, cssPx: '421x421' }),
    getFluidStats: () => ({ simRes: 160, dyeRes: 512, tier: 1, pxPerTexel: 1.85, tc: 'c4.1.2_t2.0.1', viscosity: 0.75 }),
    getFidelity: () => ({ grade: 'soft', worstGrade: 'soft', ppt: 1.85, worstPpt: 5.1, simRes: 160, dyeRes: 512, pops: 0, blankFrames: 0 }),
    getGpuMetrics: () => ({ simRes: 160, dyeRes: 512, tier: 1, childActive: true, childRes: 1280 }),
    getDeviceClass: () => 'phone',
    getGpuRenderer: () => 'PowerVR D-Series DXT-48-1536',
    send: (ep, body) => sent.push({ ep, body: JSON.parse(body) }),
  });

  const entry = logger.flush('manual');
  assert.ok(entry && entry.solver, 'flushed episode carries solver summary');
  assert.deepEqual(entry.solver, {
    simRes: 160,
    dyeRes: 512,
    tier: 1,
    pxPerTexel: 1.85,
    tc: 'c4.1.2_t2.0.1',
    visc: 0.75,
    rate: 16,
  });
  assert.deepEqual(entry.diagnostics.solver, entry.solver, 'diagnostics.solver mirrors entry.solver');
});

test('skip-log: setIdleSleeping(true) cuts off all periodic/burst/idle/lifecycle telemetry while asleep and resumes cleanly on wake', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevPerf = globalThis.performance;
  const prevSendBeacon = globalThis.navigator?.sendBeacon;
  const winListeners = new Map();
  const docListeners = new Map();
  let nowMs = 1_000_000;
  let perfMs = 1_000;
  let visibility = 'visible';
  const beacons = [];
  const posted = [];
  let fetchOk = true;

  globalThis.window = {
    location: { origin: 'https://yaroslavvb.github.io', pathname: '/orbiflow/', search: '', hash: '#k=*2223&play=1' },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const a = winListeners.get(type);
      if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    },
    dispatchEvent() {},
  };
  globalThis.document = {
    hidden: false,
    visibilityState: visibility,
    hasFocus: () => true,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const a = docListeners.get(type);
      if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    },
  };
  globalThis.performance = { now: () => perfMs };

  let syncState = { frames: 60, skips: 0, fps: 60, displayHz: 60, events: [], slowFrames: [] };
  let fidState = { grade: 'sharp', worstGrade: 'sharp', ppt: 1, worstPpt: 1, pops: 0, anomalyCount: 0, anomalies: [], events: [], nearMisses: [] };
  const storage = makeMemoryStorage();

  const logger = createSkipLogger({
    storage,
    now: () => nowMs,
    perfNow: () => perfMs,
    hostname: 'yaroslavvb.github.io',
    protocol: 'https:',
    origin: 'https://yaroslavvb.github.io',
    webdriver: false,
    defaultEndpoint: 'https://fn-telemetry.mathornament.workers.dev',
    search: '',
    hash: '#k=*2223&play=1',
    flushDelayMs: 30,
    idleFlushDelayMs: 30,
    maxEpisodeMs: 40,
    visitDwellMs: 0,
    batchDelayMs: 20,
    backoffBaseMs: 25,
    fetch: async (_url, init) => {
      posted.push(JSON.parse(init.body));
      return { ok: fetchOk, status: fetchOk ? 200 : 503, headers: new Map(), body: { cancel: async () => {} } };
    },
    sendBeacon: (_url, body) => { beacons.push(body); return true; },
    getSync: () => syncState,
    getFidelity: () => fidState,
    getView: () => ({ sig: '*2223', kind: 'H', print: 'jets', chart: 'disc', mode: 'fluid', zoom: 1, tier: 0, playing: true, url: '#k=*2223&play=1' }),
    getUiState: () => ({ mainTab: 'pattern', theme: 'dark', marksOn: false, focused: true, hidden: false }),
  });

  try {
    // Active play before sleep
    logger.recordAction('play');
    nowMs += 50; perfMs += 50;
    syncState = { ...syncState, frames: 180, skips: 1, events: [{ at: nowMs, first: 100, last: 101, n: 1, kinds: ['late'] }] };
    logger.onSkipsChanged();
    await new Promise((r) => setTimeout(r, 80));
    const preSleepCount = posted.length;
    assert.ok(preSleepCount >= 1, 'sends active telemetry before sleep');

    // Transition to idle-sleep: record + flush transition, then cut off telemetry
    nowMs += 300_000; perfMs += 300_000;
    logger.recordEvent('idle-sleep', { ms: 300_000 });
    const sleepEp = logger.flush('idle-sleep');
    assert.ok(sleepEp);
    assert.equal(sleepEp.reason, 'idle-sleep');
    logger.setIdleSleeping(true);
    assert.equal(logger.isIdleSleeping(), true);

    await new Promise((r) => setTimeout(r, 60));
    const atSleepCount = posted.length;
    assert.equal(atSleepCount, preSleepCount + 1, 'only the single idle-sleep transition episode is sent');

    // Trigger every kind of telemetry event/timer while asleep: periodic, skips, pops, anomalies, ghosting, hidden, pagehide, online
    syncState = { ...syncState, frames: 300, skips: 5, events: [...syncState.events, { at: nowMs + 100, first: 200, last: 204, n: 4, kinds: ['late'] }] };
    fidState = { ...fidState, pops: 3, anomalyCount: 2 };
    logger.onSkipsChanged();
    logger.onPopsChanged();
    logger.onAnomalyChanged();
    logger.recordGhosting();
    logger.onSkipMeterSubmitted();
    logger.recordAction('drag');
    logger.noteFrameRendered(null, { pane: 'pattern' });
    assert.equal(logger.flush('periodic'), null, 'manual/periodic flush is blocked while sleeping');

    // Lifecycle hidden + pagehide + online must NOT send beacons or fetches while asleep
    globalThis.document.hidden = true;
    globalThis.document.visibilityState = 'hidden';
    for (const fn of (docListeners.get('visibilitychange') || [])) fn();
    for (const fn of (winListeners.get('pagehide') || [])) fn();
    for (const fn of (winListeners.get('online') || [])) fn();

    // Wait well past maxEpisodeMs (40ms), flushDelayMs (30ms), idleFlushDelayMs (30ms)
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(posted.length, atSleepCount, 'ZERO fetches sent while asleep');
    assert.equal(beacons.length, 0, 'ZERO beacons sent while asleep');

    // Wake up after a long sleep; verify episodeStartMs resets so sleep gap does not inflate next episode durationMs
    globalThis.document.hidden = false;
    globalThis.document.visibilityState = 'visible';
    nowMs += 600_000; perfMs += 600_000;
    logger.setIdleSleeping(false);
    logger.recordEvent('idle-wake', { reason: 'pointerdown' });
    nowMs += 50; perfMs += 50;
    syncState = { ...syncState, frames: 360 };
    const wakeEp = logger.flush('manual');
    assert.ok(wakeEp, 'resumes flushing cleanly after wake');
    assert.ok(wakeEp.durationMs < 1000, `post-wake episode durationMs must not include sleep gap (got ${wakeEp.durationMs})`);
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(posted.length > atSleepCount, 'telemetry resumes sending after wake');
  } finally {
    logger.close();
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.performance = prevPerf;
    if (prevSendBeacon !== undefined && globalThis.navigator) globalThis.navigator.sendBeacon = prevSendBeacon;
  }
});

test('skip-log: zoom cadence telemetry preserves effectiveFps, staleFrames, and sampled-scene-repeat idempotently', () => {
  let clock = 50_000;
  let syncState = { skips: 0, frames: 60, clockHz: 60, by: 'handover', events: [], slowFrames: [] };
  let fidState = {
    pops: 0, grade: 'sharp', events: [], nearMisses: [],
    anomalies: [{ seq: 1, t: 50_200, kind: 'sampled-scene-repeat', severity: 'medium', effectiveFps: 30, freshFrames: 6, staleFrames: 6, samples: 12, zeroFrac: 0.5, streak: 1, displayHz: 60 }],
    cadence: {
      frames: 12, freshFrames: 6, staleFrames: 6, cadenceRatio: 0.5, effectiveFps: 30,
      displayHz: 60, maxStaleRun: 1, subRate: 'half', cadenceDrop: true,
      parentEffectiveFps: 10, childEffectiveFps: 30, pixelEffectiveFps: 30,
    },
  };
  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '532', kind: 'S', print: 'jets', chart: 'globe', zoom: 4, tier: 0, playing: true, url: '#k=532' }),
    getFidelity: () => fidState,
  });

  clock += 500;
  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.effectiveFps, 30);
  assert.equal(ep.staleFrames, 6);
  assert.equal(ep.cadenceFrames, 12);
  assert.equal(ep.cadenceDrop, true);
  assert.equal(ep.fidelity.effectiveFps, 30);
  assert.equal(ep.fidelity.parentEffectiveFps, 10);
  assert.equal(ep.fidelity.childEffectiveFps, 30);
  assert.ok(ep.slowNotes.some(n => n.startsWith('cadence:30fps 6/12held')));
  const repAnom = ep.anomalies.find(a => a.kind === 'sampled-scene-repeat');
  assert.ok(repAnom);
  assert.equal(repAnom.effectiveFps, 30);
  assert.equal(repAnom.staleFrames, 6);

  const c1 = compactReportForStorage(ep);
  const c2 = compactReportForStorage(c1);
  assert.deepEqual(c2, c1, 'compactReportForStorage must remain idempotent with cadence fields');
  assert.equal(c1.effectiveFps, 30);
  assert.equal(c1.staleFrames, 6);
  assert.equal(c1.cadenceFrames, 12);
  assert.equal(c1.cadenceDrop, true);
  logger.close();
});

test('an episode says what its pops count, by which rule it tells px to a texel, and how long lay between the two pictures of each pop', async () => {
  const { createFidelityTracker } = await import('../src/fidelity.js');
  let clock = 900_000;
  const fidelity = createFidelityTracker({ nowFn: () => clock - 800_000 });
  assert.equal(fidelity.get().popRule, 4, 'pictures that step out of their own motion, and each of a flow by itself');
  assert.equal(fidelity.get().pptRule, 2, 'by the ink that is seen: under a zoom a film counts by the edges that are drawn');
  const sync = { frames: 0, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [] }, sent = [];
  const logger = createSkipLogger({
    storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock - 800_000,
    flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
    getSync: () => sync, getFidelity: () => fidelity.get({ episode: true }),
    getView: () => ({ sig: '237', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=237' }),
    search: '?skiplog=https://collector.test/ingest', send: (ep, body) => sent.push(JSON.parse(body)),
  });
  logger.onViewChange('init');
  sync.frames += 15; clock += 500;
  fidelity.injectPop({ kind: 'chroma-pop', dtMs: 16.66667 });
  const ep = logger.flush('manual');
  assert.deepEqual([ep.pops, ep.popRule, ep.pptRule, ep.popEvents[0].dtMs], [1, 4, 2, 16.667]);
  assert.deepEqual([sent.at(-1).popRule, sent.at(-1).pptRule, sent.at(-1).popEvents[0].dtMs], [4, 2, 16.667]);
  const kept = compactReportForStorage(ep);
  assert.deepEqual([kept.popRule, kept.pptRule, kept.popEvents[0].dtMs], [4, 2, 16.667]);
});

test('an event of the hand asks the page which sheets are open and nothing else of its state, and tells what has opened', () => {
  let clock = 900_000, asked = 0, isOpen = false;
  const sync = { frames: 0, skips: 0, fps: 60, clockHz: 60, events: [], slowFrames: [] }, logger = createSkipLogger({
    storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock - 800_000,
    flushDelayMs: 0, idleFlushDelayMs: 1e6, batchDelayMs: 0, attachLifecycle: false,
    getSync: () => sync, getView: () => ({ sig: '2222', kind: 'E', print: 'pebbles', chart: 'plane', zoom: 1, tier: 0, playing: false, url: '#k=2222' }),
    // (the whole of it reads the top line anew: a slider's event was a fiftieth of a picture of 5555 dearer for it, until Wed 30 Dec 2026)
    getUiState: () => { asked++; return { unfoldOpen: isOpen, zipOpen: false, theme: 'dark' }; }, getOpenNow: () => ({ unfoldOpen: isOpen, zipOpen: false }),
    search: '?skiplog=https://collector.test/ingest', send() {},
  });
  logger.onViewChange('init');
  logger.onMotionEnd();
  asked = 0;
  for (let k = 0; k < 20; k++) { clock += 16; logger.recordAction('slide'); logger.onMotionEnd(); }
  assert.equal(asked, 0);
  isOpen = true; clock += 16; logger.onMotionEnd();
  sync.frames += 30; clock += 500;
  const ep = logger.flush('manual');
  assert.match(JSON.stringify(ep), /"op":"unfold"[^}]*"to":"open"/, 'and says what has opened');
  assert.equal(ep.diagnostics.ui.theme, 'dark', 'the episode has all of it');
  logger.close();
});
