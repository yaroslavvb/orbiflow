// covered-clock.test.js: the second in which another window has covered the page's and Chrome has not said so yet
// (src/covered-clock.js): what its slow clock leaves out is no loss, in no number; and what may have been seen is counted.
//
// The class: the seconds of a slow clock. Swept here: a cover that ends in 'hidden', one that is taken away again, a page
// that is stuck with and without the focus, a long script, a rest that was told, a clock that stays slow for longer than
// Chrome's second, a motion that ends in it, and the browsers that have no such clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createCoveredClock, slowsWhenCovered } from '../src/covered-clock.js';
import { CHROME_MAC, monitorOnBeats, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60;
// Episode 37274 of his M5: the beats of its last second, as its events give them, and 'hidden' 115 ms after the last of them.
const COVERED = [112.8, 111, 111, 111.1, 120.9, 116.2, 100.5], HIDDEN_AFTER = 115;
const plain = () => createSyncMonitor({ absSlowShare: 0.45, targetHz: 60 });
const covered = (opts = {}) => createCoveredClock(plain(), { on: true, inFocus: () => false, ...opts });
/** All that the two monitors say of the same beats: nothing was let go. */
const told = (mon) => ({ stats: { coveredPictures: 0, ...mon.stats() }, runs: mon.runStats(), window: mon.windowMax({ serial: -1, peek: true }), trace: mon.trace(), line: mon.fpsLine() });
const eventsOf = (mon) => mon.stats().events.reduce((sum, e) => sum + e.n, 0);

test('his window under another one: the slow second before "hidden" is lost in no number, and the picture lost before it in every one', (t) => {
  const page = pageOnBeats(t, { inFocus: false }).play([...steady(200), 2 * T, ...steady(100), ...COVERED]);
  const ep = page.hide(HIDDEN_AFTER), st = page.meter.syncMon.stats();
  assert.equal(st.skips, 1, 'the line at the top');
  assert.equal(st.fpsLine, 60, 'and its rate: that picture was lost more than a second ago');
  assert.equal(page.meter.syncMon.runStats().skips, 1, 'what the governor goes by');
  assert.equal(eventsOf(page.meter.syncMon), 1, 'the log says what the total says');
  for (const [what, is] of [['skips', 1], ['hitches', 1], ['lostPictures', 1], ['skipRuns', 1], ['slowFrames', 1], ['verySlowFrames', 0], ['stallCount', 0]]) assert.equal(ep[what], is, `the episode: ${what}`);
  assert.equal(ep.skipEvents.reduce((sum, e) => sum + e.n, 0), 1, 'the episode: its events');
  assert.ok(Math.abs(ep.intervalWorstMs - 2 * T) < 0.1, `the episode: the worst picture took ${ep.intervalWorstMs} ms`);
  assert.deepEqual((ep.anomalies || []).filter((a) => a.kind === 'draw-gap'), []);
});

test('the pictures of a covered second keep their numbers, and the motion after it begins anew', () => {
  const mon = covered(), page = monitorOnBeats(mon).play([...steady(60), ...COVERED]);
  assert.ok(mon.holding());
  assert.equal(mon.cursor().serial, 59, 'seven pictures wait');
  mon.away(page.t() + HIDDEN_AFTER);
  assert.ok(!mon.holding());
  assert.equal(mon.cursor().serial, 66);
  assert.deepEqual(mon.trace(59).map(([s, at, due]) => [s, due]), [60, 61, 62, 63, 64, 65, 66].map((s) => [s, 0]), 'each follows none');
  mon.rest();
  page.play([5000, ...steady(60)]);
  assert.equal(mon.skips(), 0);
  assert.equal(mon.cursor().serial, 127);
});

test('a window that comes free again, a page that is stuck, and a clock that stays slow: counted as by the monitor alone, a little later', () => {
  const slow = (n, ms = 116.7) => Array(n).fill(ms);
  for (const [what, beats] of [
    ['free again after half a second', [...steady(60), ...COVERED.slice(0, 5), 41.2, ...steady(60)]],
    ['stuck once for 100 ms', [...steady(60), 100, ...steady(60)]],
    ['stuck three times', [...steady(60), 100, ...steady(20), 133.3, 116.7, ...steady(60)]],
    ['slow for three seconds', [...steady(60), ...slow(26), ...steady(60)]],
    ['a late handover and a drawing of 30 ms in the slow second', [...steady(60), 112, { ms: 111, late: 9 }, { ms: 113, script: 30 }, 111, ...steady(60)]],
    ['the motion ends in it, and another begins', [...steady(60), 112, 111, { ms: 111, rest: true }, 400, ...steady(60)]],
    ['two streams', [...steady(30), ...steady(30).map((ms) => ({ ms, stream: 'surface' })), 112, { ms: 0, stream: 'surface' }, 111, ...steady(40)]],
  ]) {
    const mon = covered(), alone = plain();
    monitorOnBeats(mon).play(beats); monitorOnBeats(alone).play(beats);
    assert.ok(!mon.holding(), what);
    assert.deepEqual(told(mon), told(alone), what);
  }
});

test('what is slow for longer than Chrome\'s second is told as it goes, and only the last second is let go of at "hidden"', () => {
  const mon = covered(), alone = plain(), beats = [...steady(60), ...Array(30).fill(110)];
  const page = monitorOnBeats(mon).play(beats);
  monitorOnBeats(alone).play(beats.slice(0, -10));                   // (the last ten came within 1.05 s)
  assert.equal(mon.skips(), alone.skips());
  mon.away(page.t());
  assert.equal(mon.skips(), alone.skips(), 'three seconds of a page that crawls stay counted');
  assert.ok(mon.skips() > 100);
});

test('with the focus, with a long script, after a told rest or over a longer gap nothing waits', () => {
  for (const [what, opts, beats] of [
    ['the page has the focus', { inFocus: () => true }, [...steady(60), 112]],
    ['the script took 90 ms', {}, [...steady(60), { ms: T, script: 90 }, 112]],
    ['the page was at rest', {}, [...steady(60), { ms: 112, rested: 95 }]],
    ['the clock stopped for 236 ms', {}, [...steady(60), 236.5]],
    ['an ordinary late picture', {}, [...steady(60), 50]],
  ]) {
    const mon = covered(opts), alone = plain();
    monitorOnBeats(mon).play(beats); monitorOnBeats(alone).play(beats);
    assert.ok(!mon.holding(), what);
    assert.deepEqual(told(mon), told(alone), what);
  }
});

test('a motion that ends in the slow second is told when no beat has come for a second', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let times = 0;
  const mon = covered({ onTold: () => times++ }), alone = plain(), beats = [...steady(60), { ms: 100, rest: true }];
  monitorOnBeats(mon).play(beats); monitorOnBeats(alone).play(beats);
  t.mock.timers.tick(1049);
  assert.deepEqual([mon.skips(), times], [0, 0]);
  t.mock.timers.tick(1);
  assert.deepEqual([mon.skips(), times], [5, 1]);
  assert.deepEqual(told(mon), told(alone));
});

test('whatever comes, a monitor that has been told all says what the monitor alone says', () => {
  let seed = 20261223;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, pick = (list) => list[Math.floor(rnd() * list.length)];
  for (let round = 0; round < 60; round++) {
    const beats = [];
    while (beats.length < 160) {
      if (rnd() < 0.8) beats.push(...steady(1 + Math.floor(12 * rnd())));
      else beats.push(...Array.from({ length: 1 + Math.floor(14 * rnd()) }, () => ({
        ms: 70 + 80 * rnd(), late: pick([0.4, 0.4, 7, 12]), script: pick([1, 2, 6, 25]), stream: pick(['pattern', 'surface']), rested: pick([0, 0, 0, 60]), rest: rnd() < 0.1,
      })));
    }
    beats.push(...steady(5));
    const mon = covered(), alone = plain();
    monitorOnBeats(mon).play(beats); monitorOnBeats(alone).play(beats);
    assert.deepEqual(told(mon), told(alone), `round ${round}`);
  }
});

test('only Chrome\'s engine on a Mac has such a clock: elsewhere the monitor is asked straight', () => {
  const ua = (s) => ({ userAgent: s });
  assert.ok(slowsWhenCovered(ua(CHROME_MAC)));
  for (const other of [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Safari/605.1.15',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.0.0 Version/11.1.1 Safari/605.1.15',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:148.0) Gecko/20100101 Firefox/148.0',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
  ]) assert.ok(!slowsWhenCovered(ua(other)), other);
  const mon = plain(), same = createCoveredClock(mon, { on: false });
  for (const name of ['frame', 'clock', 'handed', 'ended', 'away', 'rest']) assert.equal(same[name], mon[name]);
  assert.equal(same.holding(), false);
  assert.equal(same.inTurn(() => 7), 7);
});
