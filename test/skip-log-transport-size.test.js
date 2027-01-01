// The same sealed record can be a direct POST, a batch member, an in-memory
// retry, or a JSON string in the smaller persistent outbox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeIngestPayload } from '../collector/src/stats-ingest.js';
import { rowToEpisode } from '../collector/src/stats-episodes.js';
import { slim } from '../tools/jerk-daily/lib/telemetry.mjs';
import { loadConfig } from '../tools/jerk-daily/lib/day.mjs';
import { createTelemetryTransport } from '../src/skip-log-capture.js';
import { SKIP_LOG_OUTBOX_KEY, formatUiEventStep } from '../src/skip-log-format.js';

test('tc preserves a deliberate clear and never saves a partial assignment', () => {
  const step = detail => formatUiEventStep('tc', detail, 100, 0);
  assert.equal(step({ from: 't2.1', to: '' }).to, '');
  assert.equal(step({ from: '', to: 'c2.1_t2.1' }).from, '');
  assert.equal(step({ to: 'c2.1'.repeat(12) }).to, undefined);
  assert.equal(step({ reason: 'open' }).to, undefined);
});

const bytes = str => Buffer.byteLength(str, 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const entry = id => ({
  episodeId: id, sealId: id, ts: 1800000000000, deviceId: 'test', app: 'orbiflow',
  sig: '3333', print: 'scrolls', frames: 97, skips: 9, pops: 2, anomalyCount: 2,
  diagnostics: { skipBreakdown: { cpuJs: 9 }, panDrift: { v: 1, samples: 7, flagged: 1 } },
  anomalies: [
    { kind: 'pan-drift', source: 'wheel', dxPx: -6, dyPx: 8, driftPx: 10 },
    { kind: 'surface-faceting', handleErrorPx: 4.2, handleSegments: 30 },
  ],
  popEvents: [{ kind: 'scrolls-copies', copies: 2 }],
});
function setup(opts = {}) {
  const values = new Map();
  const storage = {
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: k => values.delete(k),
  };
  return createTelemetryTransport({ searchStr: '?skiplog=https://telemetry.test/api/ingest', storage,
    batchDelayMs: 0, random: () => 0.5, backoffBaseMs: 60000, ...opts });
}

test('escaped outbox overflow retains smaller reports and exact in-memory retry, and drains after reboot', async () => {
  const items = new Map();
  const storage = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) };
  const bodies = [];
  const transport = setup({ storage, batchMaxBytes: 65536, fetchFn: async (_, { body }) => {
    bodies.push(body);
    return { ok: bodies.length > 1, status: bodies.length > 1 ? 200 : 503 };
  } });
  const old = entry('old');
  transport.sendToCollector(old);
  await settle();
  const latest = entry('latest');
  latest.trace = Array.from({ length: 40 }, (_, i) => ({ op: 'mark', t: i, note: '"'.repeat(240) + '雪'.repeat(20) }));
  const sealed = JSON.stringify(latest);
  assert.ok(bytes(sealed) < 32768 && bytes(JSON.stringify([sealed])) > 32768);
  transport.sendToCollector(latest, 'auto', sealed);
  latest.trace[0].note = 'changed since sealing';
  const raw = storage.getItem(SKIP_LOG_OUTBOX_KEY);
  assert.ok(bytes(raw) <= 32768);
  const saved = JSON.parse(raw).map(s => JSON.parse(s));
  assert.deepEqual(saved.map(s => s.episodeId), ['old', 'latest']);
  assert.deepEqual(saved[0], old);
  const trim = saved[1].diagnostics.transportTrim;
  assert.equal(trim.reason, 'outbox');
  assert.equal(trim.originalBytes, bytes(sealed));
  assert.equal(trim.traceDropped, 40 - saved[1].trace.length);
  assert.ok(trim.traceDropped > 0);
  assert.deepEqual(saved[1].anomalies, latest.anomalies);
  assert.deepEqual(saved[1].diagnostics.panDrift, latest.diagnostics.panDrift);
  assert.ok(transport.retryNow({ resetBackoff: true }));
  await settle();
  assert.equal(bodies[1], `{"episodes":[${JSON.stringify(old)},${sealed}]}`);
  assert.equal(storage.getItem(SKIP_LOG_OUTBOX_KEY), undefined);
  transport.close();

  storage.setItem(SKIP_LOG_OUTBOX_KEY, raw);
  const reloaded = [];
  const boot = setup({ storage, batchMaxBytes: 65536, fetchFn: async (_, { body }) => {
    reloaded.push(...JSON.parse(body).episodes);
    return { ok: true, status: 200 };
  } });
  boot.retryNow();
  await settle();
  assert.deepEqual(reloaded, saved);
  assert.equal(storage.getItem(SKIP_LOG_OUTBOX_KEY), undefined);
  boot.close();
});

const dailyFile = path => fileURLToPath(new URL('../tools/jerk-daily/' + path, import.meta.url));
const config = loadConfig(dailyFile('config.json'), dailyFile('fixtures/no-such-private-config.json'));
const coverage = {
  cutBands: { checked: 2, jagged: 0, handleEnds: 2, jaggedEnds: 0, maxPx: 0 },
  skipMeter: { mode: 'on', account: 15, writes: 3, canvas: 13, pendingMs: 40, maxWaitMs: 80, carriedWaitMs: 151 },
  jetMotion: JSON.parse(readFileSync(dailyFile('fixtures/jet-motion.json'), 'utf8')),
  zoomRange: { start: 1, min: 1, max: 2, end: 2 }, ui: { focused: false },
  loadContext: { v: 1, cpuStatus: 'observed', cpuPeak: 'serious', longTaskSupported: true, longTaskTotalMs: 320 },
  visiblePanes: 'both', surfaceView: 'figure', patternViewportFits: 8, surfaceViewportFits: 4,
  surfaceAliasQueued: 5, surfaceAliasChecks: 3, surfaceAliasRisks: 2,
  copyChecks: 10, unalignedChecks: 0, layoutChecks: 3, figureChecks: 1,
};

test('a full swipe and tier window in a shared outbox keeps the detector readings', async () => {
  const entries = readFileSync(new URL('./fixtures/episode-entry/page.sent.jsonl', import.meta.url), 'utf8')
    .trim().split('\n').map(s => JSON.parse(s));
  const ep = entries[1];
  ep.swipes = Array(24).fill(entries[5].swipes[0]);
  ep.tierEvents = Array(24).fill(ep.tierEvents[0]);
  ep.tierChanges = ep.tierEvents.length;
  Object.assign(ep.diagnostics, coverage);
  const body = JSON.stringify(ep);
  assert.ok(bytes(body) < 65536 && bytes(JSON.stringify([body])) > 32768);
  const items = new Map();
  const storage = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) };
  const t = setup({ storage, fetchFn: async () => ({ ok: false, status: 503 }) });
  t.sendToCollector(entry('old'));
  await settle();
  t.sendToCollector(ep);
  const raw = items.get(SKIP_LOG_OUTBOX_KEY);
  t.close();
  assert.ok(bytes(raw) <= 32768);
  const [old, saved] = JSON.parse(raw).map(s => JSON.parse(s));
  assert.deepEqual(old, entry('old'));
  assert.equal(saved.diagnostics.transportTrim.reason, 'outbox');
  assert.deepEqual(saved.diagnostics.playBoundary, { atMs: 167, total: 14, before: 0 });
  for (const [k, v] of Object.entries(coverage)) assert.deepEqual(saved.diagnostics[k], v, k);
  assert.deepEqual(saved.diagnostics.play, ep.diagnostics.play);
  assert.deepEqual(saved.device, ep.device);
  assert.ok(saved.swipes.length);
});

test('timing and visual coverage survive both metadata fallbacks for upload and outbox replay', async () => {
  for (const reason of ['request', 'outbox']) for (const bulky of ['extra', 'device']) {
    const image = { imageSamples: 7, imageSource: 'gpu', imgSharpness: 1, centerSharpness: 0.9,
      edgeSharpness: 1.1, centerBlurRatio: 0.8, lumaMean: 0.25, lumaStd: 0.07, flatFrac: 0.42,
      whiteFrac: 0.02, blackFrac: 0, seamScore: 0 };
    const ep = { ...entry('timed'), ...image, markFace: '60 fps* · 9 hitches · 2 pops', skips: 0, pops: 0, anomalies: [], popEvents: [], anomalyCount: 0,
      fidGrade: 'soft', fidWorstGrade: 'blurry', dyeFootprintCssPx: 1.6, peakDyeFootprintCssPx: 2.112,
      fidelity: { regionPpt: { top: 1.6, right: 0.753 }, peakRegionPpt: { top: 2.112, right: 1.96 } },
      by: 'shown', drawHz: 60, skipRule: 2, skipRuns: 1, lostPictures: 0.5, fpsMotion: 59.6, popRule: 2, pptRule: 2,
      stood: { hz: 120, by: [0, 0, 94, 2, 0], ms: 1617,
        presentation: { pairs: 96, ms: 1617, held: 2, lost: 0, gaps: 0, missing: 0, pending: 0, maxHeldMs: 25,
          spacing: { intervals: 1, within1s: 1, maxMs: 800 },
          samples: [167, 967].map(tRelMs => ({ kind: 'held', tRelMs, dtMs: 25, dueMs: 16.67 })) } },
      [bulky]: { padding: 'x'.repeat(reason === 'request' ? 68000 : 35000) } };
    Object.assign(ep, { print: bulky === 'extra' ? 'jets' : 'scrolls', decomposing: true, zoom: 2, jetsLook: 'glow',
      startUrlHash: '#k=3333&z=1', url: '#k=3333&z=2', playing: true, actions: ['play'], ghostSamples: 2, ghostFrames: 1,
      generatorMarks: { samples: 2, drawn: 1, empty: 1, sharp: 1, exposed: 0, ghostFrames: 1 } });
    ep.device = { ...ep.device, vp: '900x600', dpr: 2 };
    if (ep.print === 'jets') {
      ep.chart = 'uhp';
      ep.fidelity.uhpFold = { n: 10, left: 5, right: 3, unknown: 2, periodPx: 0, limit: 28, views: 4 };
    }
    // A later gesture can supply a peak even when the first never drew.
    // Explicit null peaks must not turn into first-draw values on retry.
    const timing = reason === 'request' ? {
      firstInteractionMs: null, inputToHandoffMs: 71, inputToShownMs: 126,
      firstDraw: { inputToDrawMs: null, inputToHandoffMs: null, inputToShownMs: null, missingReason: 'no-draw-before-flush' },
    } : {
      firstInteractionMs: 0, inputToHandoffMs: 0, inputToShownMs: null,
      firstDraw: { inputToDrawMs: 0, inputToHandoffMs: 0, inputToShownMs: 16 },
    };
    ep.diagnostics.ui = { paintedLine: '60 fps* · 8 hitches · 2 pops', screenHz: 120, pageTimingOnly: true, lateStarts: 0, hitches: 9, paintedHitches: 8 };
    Object.assign(ep.diagnostics, coverage, timing, { hitches: 1, cameraResponse: { kind: 'drag', actualMs: 97, ms: 0 } });
    const items = new Map(), bodies = [];
    const storage = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) };
    const transport = setup({ storage, fetchFn: async (_, { body }) => { bodies.push(body); return { ok: false, status: 503 }; } });
    transport.sendToCollector(ep);
    await settle();
    assert.ok(bytes(bodies[0]) <= 65536);
    const persisted = storage.getItem(SKIP_LOG_OUTBOX_KEY);
    assert.ok(bytes(persisted) <= 32768);
    transport.close();
    storage.setItem(SKIP_LOG_OUTBOX_KEY, persisted);
    const boot = setup({ storage, fetchFn: async (_, { body }) => { bodies.push(body); return { ok: true, status: 200 }; } });
    boot.retryNow();
    await settle();
    boot.close();
    for (const raw of bodies.slice(reason === 'request' ? 0 : 1)) {
      const payload = JSON.parse(raw), out = payload.episodes?.[0] ?? payload;
      assert.equal(out.diagnostics.transportTrim.reason, reason);
      assert.equal(out.markFace, ep.markFace);
      assert.deepEqual(out.diagnostics.ui, ep.diagnostics.ui);
      assert.equal(out.diagnostics.hitches, 1);
      assert.equal(out.device.vp, ep.device.vp);
      for (const [k, v] of Object.entries(image)) assert.equal(out[k], v, k);
      for (const [k, v] of Object.entries(ep.diagnostics)) assert.deepEqual(out.diagnostics[k], v, k);
      for (const k of ['skips', 'by', 'drawHz', 'skipRule', 'skipRuns', 'lostPictures', 'fpsMotion', 'stood', 'popRule', 'pptRule',
        'zoom', 'jetsLook', 'decomposing', 'playing', 'actions', 'generatorMarks', 'startUrlHash', 'url'])
        assert.deepEqual(out[k], ep[k]);
      const result = normalizeIngestPayload(raw);
      assert.ok(result.ok, result.error);
      const full = rowToEpisode(result.items[0].episode, null, { compact: false });
      const daily = slim(full, config);
      for (const key of ['inputToHandoffMs', 'inputToShownMs']) {
        assert.equal(full[key], timing[key], key);
        assert.equal(full.firstDraw[key], timing.firstDraw[key], key);
        assert.equal(daily[key], timing[key], key);
      }
      assert.equal(full.firstInteractionMs, timing.firstInteractionMs);
      assert.deepEqual(full.fidelity.generatorMarks, ep.generatorMarks);
      assert.equal(full.fidGrade, 'soft');
      assert.equal(full.fidWorstGrade, 'blurry');
      assert.equal(full.fidelity.dyeFootprintCssPx, 1.6);
      assert.equal(full.fidelity.peakDyeFootprintCssPx, 2.112);
      assert.deepEqual(full.fidelity.regionPpt, ep.fidelity.regionPpt);
      assert.deepEqual(full.fidelity.peakRegionPpt, ep.fidelity.peakRegionPpt);
      if (ep.print === 'jets') assert.deepEqual(daily.uhpFold, ep.fidelity.uhpFold);
      for (const key of ['skipMeter', 'cutBands', 'jetMotion', 'patternViewportFits', 'surfaceViewportFits',
        'surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks']) assert.deepEqual(daily[key], coverage[key], key);
      assert.equal(daily.loadContext.cpuPeak, 'serious');
      assert.equal(daily.focused, false);
      if (ep.print === 'jets') assert.equal(daily.jetsZoomChanged, true);
      else assert.equal(daily.figureChecks, 1);
    }
    assert.equal(bodies.length, 2);
  }
});

test('bursts cannot spend the upload or retry budget on repeats before other evidence', async () => {
  const ep = entry('burst');
  const timing = { inputToHandoffMs: 51, inputToShownMs: 95, firstInteractionMs: 7,
    firstDraw: { inputToDrawMs: 7, inputToHandoffMs: 9, inputToShownMs: 14 } };
  Object.assign(ep.diagnostics, timing);
  ep.diagnostics.transportTrim = { v: 1, reason: 'capture', traceDropped: 3 };
  ep.diagnostics.playBoundary = { atMs: 640, total: 9, before: 1 };
  ep.durationMs = 1100;
  ep.anomalies = Array.from({ length: 16 }, (_, t) =>
    ({ kind: 'visual-stall', mode: 'play', t, detail: '雪'.repeat(1490) }));
  ep.anomalyCount = 16;
  ep.popEvents = [...Array(15).fill(ep.popEvents[0]), { kind: 'cadence-jerk-pop', mode: 'play' }];
  ep.pops = 16;
  const motion = { op: 'pointer-motion', target: 'pattern', kind: 'drag', events: 2, ptr: 'touch' };
  ep.trace = [...Array.from({ length: 42 }, (_, t) => ({ op: 'wheel', t, note: '"'.repeat(700) })),
    { ...motion, actualMs: 310 }, { ...motion, actualMs: 12 }, { ...motion, events: 0, actualMs: 56 },
    { ...motion, ptr: 'mouse', actualMs: 25 }, { op: 'play', to: 'on', t: 640 }];
  ep.swipes = [{ op: 'drag', ptr: 'touch', target: 'pattern', t: 1 }];
  ep.skipEvents = [{ primaryCause: 'cpuJs', n: 8 }, { primaryCause: 'clock', n: 1 }];
  const sealed = JSON.stringify(ep), items = new Map(), sent = [];
  const storage = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) };
  const t = setup({ storage, fetchFn: async (_, { body }) => { sent.push(body); return { ok: false, status: 503 }; } });
  t.sendToCollector(ep);
  await settle();
  const saved = items.get(SKIP_LOG_OUTBOX_KEY);
  t.close();
  assert.ok(bytes(sent[0]) <= 65536 && bytes(saved) <= 32768);
  assert.equal(JSON.stringify(ep), sealed);
  for (const json of [sent[0], JSON.parse(saved)[0]]) {
    const out = JSON.parse(json), trim = out.diagnostics.transportTrim;
    for (const [k, v] of Object.entries(timing)) assert.deepEqual(out.diagnostics[k], v, k);
    assert.equal(trim.originalBytes, bytes(sealed));
    const result = normalizeIngestPayload(json);
    assert.ok(result.ok, result.error);
    const daily = slim(rowToEpisode(result.items[0].episode, null, { compact: false }), config);
    assert.deepEqual(daily.playBoundary, ep.diagnostics.playBoundary);
    assert.ok(out.anomalies.length && out.anomalies.length < ep.anomalies.length);
    assert.deepEqual(new Set(out.popEvents.map(p => p.kind)), new Set(ep.popEvents.map(p => p.kind)));
    for (const step of [ep.trace[0], ep.trace.at(-5), ...ep.trace.slice(-3)])
      assert.ok(out.trace.some(s => JSON.stringify(s) === JSON.stringify(step)), step.op);
    assert.deepEqual(out.swipes, ep.swipes);
    assert.deepEqual(out.skipEvents, ep.skipEvents);
    for (const [key, dropped] of Object.entries({ anomalies: 'anomaliesDropped', popEvents: 'popsDropped',
      trace: 'traceDropped', swipes: 'swipesDropped', skipEvents: 'skipsDropped' })) {
      assert.equal(trim[dropped], ep[key].length - out[key].length + (key === 'trace' ? 3 : 0), key);
      let i = 0;
      for (const row of ep[key]) if (JSON.stringify(row) === JSON.stringify(out[key][i])) i++;
      assert.equal(i, out[key].length, key);
    }
  }
});

test('UTF-8 byte limit applies to a lone report, and keeps totals and distinct detector evidence', async () => {
  const bodies = [];
  const transport = setup({ fetchFn: async (_, { body }) => {
    bodies.push(body);
    return { ok: bodies.length > 1, status: bodies.length === 1 ? 500 : 200 };
  } });
  const ep = entry('huge');
  ep.diagnostics.jetMotion = { v: 1, pairs: 1, travelPx: 0, observedMs: 100 };
  ep.trace = Array.from({ length: 48 }, (_, i) => ({ op: 'mark', t: i, note: '🐏'.repeat(400) }));
  ep.skipEvents = Array.from({ length: 9 }, (_, i) => ({ t: i, kind: 'cpuJs' }));
  const full = JSON.stringify(ep);
  assert.ok(full.length < 65536 && bytes(full) > 65536);
  transport.sendToCollector(ep);
  await settle();
  assert.ok(bytes(bodies[0]) <= 65536);
  const out = JSON.parse(bodies[0]);
  assert.deepEqual(out.diagnostics.jetMotion, ep.diagnostics.jetMotion);
  for (const k of ['sealId', 'frames', 'skips', 'pops', 'anomalyCount', 'anomalies', 'popEvents']) assert.deepEqual(out[k], ep[k]);
  const trim = out.diagnostics.transportTrim;
  assert.equal(trim.reason, 'request');
  assert.equal(trim.originalBytes, bytes(full));
  assert.equal(trim.traceDropped, ep.trace.length - out.trace.length);
  assert.equal(trim.skipsDropped, ep.skipEvents.length - out.skipEvents.length);
  assert.equal(trim.anomaliesDropped, 0);
  assert.equal(JSON.stringify(ep), full);
  transport.retryNow({ resetBackoff: true });
  await settle();
  assert.equal(bodies[1], bodies[0]);
  transport.close();
});

test('UTF-8 batches respect the configured target and the server maximum while fitting lone entries stay exact', async () => {
  for (const [target, size] of [[1024, 130], [100000, 11000]]) {
    const sent = [];
    const t = setup({ batchDelayMs: 60000, batchMaxBytes: target, customSend: (_, body) => sent.push(body) });
    const one = { skips: 1, episodeId: 'a', text: '雪'.repeat(size + 50) };
    const two = { ...one, episodeId: 'b' };
    t.sendToCollector(one);
    t.sendToCollector(two);
    t.flushSendQueue();
    assert.deepEqual(sent, [JSON.stringify(one), JSON.stringify(two)]);
    assert.ok(sent.every(s => bytes(s) <= Math.min(65536, target)));
    t.close();
  }
  const sent = [];
  const t = setup({ batchDelayMs: 60000, batchMaxBytes: 1024, customSend: (_, body) => sent.push(body) });
  const larger = { text: 'x'.repeat(4096), skips: 0 };
  t.sendToCollector(larger);
  assert.deepEqual(sent, [JSON.stringify(larger)]);
  t.close();
});

test('the exact 64 KiB boundary includes every byte of the batch envelope', () => {
  for (const extra of [0, 1]) {
    const sent = [];
    const t = setup({ batchDelayMs: 60000, batchMaxBytes: 100000, customSend: (_, body) => sent.push(body) });
    const a = { skips: 0, note: '測'.repeat(9000) }, b = { skips: 0, note: '' };
    b.note = 'x'.repeat(65536 - bytes(JSON.stringify({ episodes: [a, b] })) + extra);
    t.sendToCollector(a);
    t.sendToCollector(b);
    t.flushSendQueue();
    assert.deepEqual(sent, extra ? [JSON.stringify(a), JSON.stringify(b)] : [JSON.stringify({ episodes: [a, b] })]);
    t.close();
  }
});

test('oversized reports keep probe coverage, edges and motion modes before repeated details', () => {
  const ep = entry('crowded');
  // Old outboxes can keep timing at the episode root, with extra detail.
  const firstDraw = { inputToDrawMs: 4, inputToHandoffMs: 0, inputToShownMs: null };
  Object.assign(ep, { firstInteractionMs: 4, inputToHandoffMs: 34, inputToShownMs: 56,
    firstDraw: { ...firstDraw, padding: 'x'.repeat(68000) } });
  ep.diagnostics = { ...ep.diagnostics, tcTabs: { checked: 3, jumps: 2, maxPx: 23.5 } };
  ep.generatorMarks = { samples: 2, drawn: 1, empty: 1, sharp: 1, exposed: 0, ghostFrames: 1 };
  Object.assign(ep, { blankFramesMode: 'window-delta', blankFrames: 1, blankProbes: 2, droppedComparisons: 3,
    ghostLostDetail: true, ghostSamples: 2, ghostFrames: 1, popReadbacks: 8, device: { gpu: 'x'.repeat(55000) } });
  const noise = { kind: 'visual-stall', mode: 'play', detail: 'x'.repeat(5700) };
  ep.anomalies = [...Array(12).fill(noise), { ...noise, mode: 'coast' }, ...['top', 'left'].map(edge =>
    ({ kind: 'viewport-clip', pane: 'surface', edge, detail: noise.detail })), noise];
  ep.anomalyCount = ep.anomalies.length;
  const sent = [];
  const t = setup({ customSend: (_, body) => sent.push(JSON.parse(body)) });
  t.sendToCollector(ep);
  t.flushSendQueue();
  const [saved] = sent;
  assert.ok(saved.diagnostics.transportTrim.anomaliesDropped > 0);
  assert.deepEqual(saved.diagnostics.tcTabs, ep.diagnostics.tcTabs);
  assert.deepEqual(saved.firstDraw, firstDraw);
  for (const k of ['firstInteractionMs', 'inputToHandoffMs', 'inputToShownMs']) assert.equal(saved[k], ep[k], k);
  for (const key of ['blankFramesMode', 'blankFrames', 'blankProbes', 'droppedComparisons', 'ghostLostDetail',
    'ghostFrames', 'ghostSamples', 'popReadbacks', 'anomalyCount']) assert.equal(saved[key], ep[key], key);
  assert.deepEqual(saved.generatorMarks, ep.generatorMarks);
  assert.deepEqual(new Set(saved.anomalies.map(x => x.mode || x.edge)), new Set(['play', 'coast', 'top', 'left']));
  t.close();
});

test('legacy outbox damage cannot mask distinct visual alerts or disrupt the next healthy item', async () => {
  const episode = entry('crowded');
  const noise = { kind: 'visual-stall', source: 'play', detail: '雪'.repeat(1640) };
  episode.anomalies = [...Array(14).fill(noise), ...episode.anomalies];
  episode.anomalyCount = episode.anomalies.length;
  episode.trace = [null, { op: 'pointer-motion', events: 2, kind: 'drag', target: 'pattern' }];
  episode.skipEvents = 'bad row';
  const first = JSON.stringify(episode);
  // A pre-upgrade item could pass the UTF-16 length check but need >64 KiB.
  assert.ok(first.length < 32768 && bytes(first) > 65536);
  const tail = entry('small');
  const storage = {
    getItem: k => k === SKIP_LOG_OUTBOX_KEY && JSON.stringify(['{', 'null', '[]', '{}', first, JSON.stringify(tail)]),
    setItem() {}, removeItem() {},
  };
  const sent = [];
  const t = setup({ storage, customSend: (_, body) => sent.push(JSON.parse(body)) });
  t.retryNow();
  t.flushSendQueue();
  assert.equal(sent.length, 2);
  const [trimmed, healthy] = sent;
  assert.deepEqual(healthy, tail);
  assert.equal(trimmed.anomalyCount, 16);
  assert.deepEqual(trimmed.anomalies.slice(-2), episode.anomalies.slice(-2));
  assert.ok(trimmed.anomalies.some(a => a.kind === 'visual-stall'));
  assert.equal(trimmed.diagnostics.transportTrim.anomaliesDropped, 16 - trimmed.anomalies.length);
  assert.ok(trimmed.diagnostics.transportTrim.anomaliesDropped > 0);
  t.close();
});
