// telemetry-history.test.js: the telemetry writes the visit's history into the browser's storage without holding a picture.
//
// Until Thu 31 Dec 2026 it wrote all of it anew 80 ms after every report, by a timer that knows of no picture: forty reports made small again and joined, 6 ms on his Intel and more on a phone. On 26 Dec, while his Pixel 10 had no
// picture to spare, 26 of 41 such writings in minutes that nobody touched cost one, and the lost picture called for the next report, five seconds later.
//
// Held here: each report is made small once; the bytes in the storage are what they were; while the page stays it is written once a minute at the most and in the page's own time, a few reports in each slice of it; and at once as he leaves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetryTransport } from '../src/telemetry-transport.js';
import { compactReportForStorage, SKIP_LOG_STORAGE_KEY } from '../src/skip-log-format.js';
import { createFrameLoop } from '../src/loop.js';
import { visit } from './support/visual-report.js';

const HOUR = 3600e3, report = (k) => ({ episodeId: `ses_${k}`, producer: 'human', ts: 1798750000000 + 1000 * k, frames: 300, skips: k % 3, print: 'jets', chart: 'disc', actions: ['drag'], causes: { clock: k % 3 }, slowNotes: [`note ${k}`, 'é 𝔻'], device: { deviceClass: 'phone' } });
function storageOf() {
  const kept = new Map(), writes = [];
  return { writes, getItem: (k) => kept.get(k) ?? null, removeItem: (k) => { kept.delete(k); }, setItem(k, v) { kept.set(k, String(v)); if (k === SKIP_LOG_STORAGE_KEY) writes.push(String(v)); } };
}

test('ten writings of forty reports make each of them small once, and the storage has what it had', () => {
  const storage = storageOf(), made = [], reports = Array.from({ length: 40 }, (_, k) => report(k));
  const t = createTelemetryTransport({ storage, maxEntries: 40, persistIdleMs: 0 }, { compactReportForStorage: (r) => { made.push(r.episodeId); return compactReportForStorage(r); } });
  for (let n = 0; n < 10; n++) {
    if (n) { reports.push(report(40 + n)); reports.shift(); }
    t.schedulePersist(() => reports);
    assert.equal(storage.writes[n], JSON.stringify(reports.map(compactReportForStorage)), `writing ${n + 1}: the same bytes`);
  }
  assert.deepEqual([made.length, new Set(made).size, storage.writes.length], [49, 49, 10]);
  assert.deepEqual(t.loadStoredReports().map((r) => r.episodeId), reports.map((r) => r.episodeId));
  // (what somebody else has put there is no report, and is not in the way of the next writing)
  storage.setItem(SKIP_LOG_STORAGE_KEY, JSON.stringify([null, 7, 'x', report(1)]));
  const next = t.loadStoredReports();
  t.persistNow(next);
  assert.equal(storage.writes.at(-1), JSON.stringify([compactReportForStorage(report(1))]));
});

test('a minute goes by between two writings, and each waits for the page to have time; as he leaves it is written at once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1798750000000 });
  const storage = storageOf(), due = [], heard = {}, had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const document = { hidden: false, visibilityState: 'visible', addEventListener: (type, fn) => { (heard[type] ||= []).push(fn); }, removeEventListener() {} };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => (had ? Object.defineProperty(globalThis, 'document', had) : delete globalThis.document));
  let frames = 0;
  const at = () => performance.now() + (Date.now() - 1798750000000);
  const { logger } = visit({}, { storage, now: Date.now, perfNow: at, persistIdleMs: 800, attachLifecycle: true, maxEpisodeMs: 0, visitDwellMs: 0, onHistoryDue: () => due.push(Date.now()),
    getSync: () => ({ generation: 1, serial: frames, eventSeq: 0, frames, skips: 0, lostRefreshes: 0, slow: 0, events: [], slowFrames: [] }) });
  t.after(() => logger.close());
  const seal = () => { frames += 60; assert.ok(logger.flush('manual')); };
  const wrote = () => storage.writes.length, from = wrote();
  seal();
  t.mock.timers.tick(5000);
  assert.deepEqual([due.length, wrote() - from], [1, 0], 'the timer only says that it is due');
  while (logger.keepHistory(0)); // (one report in each slice)
  assert.equal(wrote() - from, 1);
  for (let k = 0; k < 11; k++) { seal(); t.mock.timers.tick(5000); }
  assert.deepEqual([due.length, wrote() - from], [1, 1], 'a report every five seconds, and none written for 55 s');
  t.mock.timers.tick(10000);
  assert.equal(due.length, 2, 'and then the next');
  logger.keepHistory(1000);
  assert.equal(wrote() - from, 2);
  seal();
  t.mock.timers.tick(5000);
  assert.equal(wrote() - from, 2);
  frames += 60;
  Object.assign(document, { hidden: true, visibilityState: 'hidden' });
  for (const fn of heard.visibilitychange) fn();
  assert.equal(wrote() - from, 3, 'he leaves');
  assert.deepEqual(JSON.parse(storage.writes.at(-1)).map((r) => r.episodeId), logger.list().map((r) => r.episodeId), 'with every report of the visit');
  assert.equal(logger.keepHistory(1000), false);
  assert.equal(wrote() - from, 3, 'what was due then is written already');
});

test('the page gives it slices between its pictures: forty reports of an earlier visit hold none of them', async () => {
  // (the page's own queue, as page-telemetry.js hands them: loop.afterPicture. Each report takes 0.4 ms to be made small here)
  const storage = storageOf(), reports = Array.from({ length: 40 }, (_, k) => report(k)), slices = [];
  let now = 1000, frame = null, end = null;
  const had = performance.now;
  performance.now = () => now;
  try {
    const transport = createTelemetryTransport({ storage, maxEntries: 40, now: () => now + HOUR }, { compactReportForStorage: (r) => { now += 0.4; return compactReportForStorage(r); } });
    const loop = createFrameLoop({ now: () => now, requestFrame: (fn) => { frame = fn; return 1; }, cancelFrame() {}, createFrameEndClock: () => ({ arm() {}, after(fn) { end = fn; }, close() {} }), beforeFrame: () => ({ run: true, keepGoing: true }) });
    loop.request('play');
    transport.schedulePersist(() => reports);                                            // (dirty: its own timer is far off)
    loop.afterPicture('history', (ms) => { const from = now, more = transport.persistSome(reports, ms); slices.push(now - from); return more; }, 0.5);
    for (let n = 0; n < 60 && !storage.writes.length; n++) {
      const at = now = 1000 + n * (1000 / 60);
      const draw = frame; frame = null; draw(at); loop.armFrameEnd(n);
      const drain = end; end = null; drain?.();
      assert.ok(now - at < 1.5, `picture ${n}: ${now - at} ms`);
      await null;
    }
    loop.close(); transport.close?.();
  } finally { performance.now = had; }
  assert.equal(storage.writes.length, 1);
  assert.equal(storage.writes[0], JSON.stringify(reports.map(compactReportForStorage)));
  assert.ok(slices.length >= 10 && Math.max(...slices) <= 0.9, `${slices.length} slices, ${Math.max(...slices)} ms the longest`);
});
