// covered-clock.test.js: the second in which another window has covered the page's and Chrome has not said so yet
// (src/covered-clock.js): what its slow clock leaves out is no loss, in no number; and what may have been seen is counted.
//
// The class: the seconds of a slow clock. Swept here: a cover that ends in 'hidden', one that is taken away again (counted as lost
// until Thu 31 Dec 2026), a page that is stuck with and without the focus, outside of its draws and in them, a card that is behind, a
// hand that wheels on a window without the focus or has just done so, a page that has just opened, a rest that was told, a clock that
// stays slow for longer than Chrome's second, a motion that ends in it, and the browsers that have no such clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createCoveredClock, slowsWhenCovered } from '../src/covered-clock.js';
import { CHROME_MAC, monitorOnBeats, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60;
// Episode 37274 of his M5: the beats of its last second, as its events give them, and 'hidden' 115 ms after the last of them.
const COVERED = [112.8, 111, 111, 111.1, 120.9, 116.2, 100.5], HIDDEN_AFTER = 115;
const plain = () => createSyncMonitor({ absSlowShare: 0.45, targetHz: 60 });
const covered = (opts = {}) => createCoveredClock(plain(), { on: true, inFocus: () => false, handAt: () => -Infinity, ...opts });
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

test('a window that comes free again within that second has lost nothing: his laptop, 24 to 30 December', async (t) => {
  // (the slow beats as the reports have them. Until Thu 31 Dec 2026 the first beat at the usual pace had all of them told as lost: 37, 41 and 36 skips of the three)
  for (const [name, beats, hide, covered] of [
    ['47611: two pictures at the usual pace, and "hidden"', [...steady(217), 123, 117, 117, 117, 117, 123, T, T], 8, 36.8],
    ['45060: six of them, and "hidden"', [...steady(27), 122, 117, 115, 116, 112, 105, 115, ...steady(6)], 5, 41.1],
    ['43534: free again, and it goes on', [...steady(300), 118, 117, 116, 117, 115, 115, ...steady(300)], 0, 35.9],
    ['three slow beats, the fewest that are let go of', [...steady(60), 112, 111, 113, 41.2, ...steady(60)], 0, 17.2],
  ]) await t.test(name, (tt) => {
    const page = pageOnBeats(tt, { inFocus: false }).play(beats), ep = hide ? page.hide(hide) : page.sent('periodic');
    assert.deepEqual([ep.skips, ep.hitches, ep.lostPictures, ep.stallCount, ep.verySlowFrames, ep.skipEvents.length], [0, 0, 0, 0, 0, 0]);
    assert.ok(Math.abs(ep.coveredPictures - covered) < 0.15, `${ep.coveredPictures} pictures not drawn while covered`);
    assert.ok(Math.abs(ep.intervalWorstMs - T) < 0.1, `the worst picture took ${ep.intervalWorstMs} ms`);
  });
  const mon = covered();
  monitorOnBeats(mon).play([...steady(60), ...COVERED.slice(0, 5), 41.2, ...steady(60), 3 * T, ...steady(10)]);
  assert.deepEqual([mon.skips(), mon.runStats().lost, mon.runStats().skips, mon.stats().eventSeq], [2, 2, 1, 1], 'and what is lost after it is counted, for the governor too');
  assert.equal(mon.cursor().serial, 136, 'each picture has kept its number');
});

test('a page that is stuck, and a clock that stays slow: counted as by the monitor alone, a little later', () => {
  const slow = (n, ms = 116.7) => Array(n).fill(ms);
  for (const [what, beats] of [
    ['free again after a fifth of a second: that may be a page that was stuck', [...steady(60), ...COVERED.slice(0, 2), 41.2, ...steady(60)]],
    ['stuck once for 100 ms', [...steady(60), 100, ...steady(60)]],
    ['stuck three times', [...steady(60), 100, ...steady(20), 133.3, 116.7, ...steady(60)]],
    ['stuck for 110 and 95 ms, and unevenly for 80, 130 and 90', [...steady(60), 110, 95, ...steady(40), 80, T, 130, T, 90, ...steady(60)]],
    ['slow for three seconds', [...steady(60), ...slow(26), ...steady(60)]],
    ['slow for a second and a tenth', [...steady(60), ...slow(11), ...steady(60)]],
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

test('a card that is two pictures behind is late with a covered window\'s pictures or with a page\'s in a strange frame: they stay counted', async (t) => {
  // (in Spacesheep's frame the page never has the focus. 69 of the 3,064 pictures of that week had such a card)
  for (const line of [0, 30, 40, 111]) await t.test(`${line} ms in its line`, (tt) => {
    const beats = [112, 111, 113, 112], ep = pageOnBeats(tt, { inFocus: false }).play([...steady(60), 112, { ms: 111, line }, 113, 112, ...steady(60)]).sent('periodic');
    const all = beats.reduce((sum, ms) => sum + ms / T - 1, 0), said = line < 2 * T ? [0, all] : [all, 0];
    assert.ok(Math.abs(ep.lostPictures - said[0]) <= 1.5 && Math.abs(ep.coveredPictures - said[1]) < 0.05, `${ep.lostPictures} lost and ${ep.coveredPictures} let go of, where ${all.toFixed(1)} were not drawn`);
  });
});

test('a window that a hand has been on within the minute is in sight, focus or not: what it loses there stays counted', async (t) => {
  // (three beats of 112 ms, and the hand on the first of them, the last, or all; or so long before the window is free again. Until Sat 2 Jan 2027 a hand counted in its own beat alone: one frame after the last turn of his wheel such a stop was nobody's)
  const SLOW = [112, 111, 113], FREE = 1000 + 61 * T + 336, before = (ms) => ({ hand: FREE - ms });
  for (const [what, beats, seen, opts] of [
    ['under the hand', SLOW.map((ms) => ({ ms, hand: true })), true], ['as it begins', [{ ms: 112, hand: true }, 111, 113], true], ['as it comes', [112, 111, { ms: 113, hand: true }], true],
    ['one frame after it', [{ ms: T, hand: true }, ...SLOW], true], ['half a second after it', [...steady(29), { ms: T, hand: true }, ...steady(30), ...SLOW], true],
    ['59 s after it', SLOW, true, before(59000)], ['61 s after it', SLOW, false, before(61000)], ['with no hand since the page has opened, a second ago', SLOW, true, { hand: 0 }], ['with no hand', SLOW, false],
  ]) await t.test(what, (tt) => {
    const ep = pageOnBeats(tt, { inFocus: false, ...opts }).play([...steady(60), ...beats, ...steady(60)]).sent('periodic'), all = 336 / T - 3;
    assert.ok(Math.abs(ep.lostPictures - (seen ? all : 0)) <= 1.5 && Math.abs(ep.coveredPictures - (seen ? 0 : all)) < 0.05, `${ep.lostPictures} lost and ${ep.coveredPictures} let go of`);
  });
  for (const [what, beats, lost, free] of [
    ['and where the page then hears that it is hidden nobody saw it, whenever the hand was there', [{ ms: T, hand: true }, ...SLOW], 0, 17.2],
    ['but what came until the hand\'s last turn', [112, { ms: 111, hand: true }, 113], 11, 5.8],
  ]) await t.test(what, (tt) => {
    const ep = pageOnBeats(tt, { inFocus: false }).play([...steady(60), ...beats]).hide(HIDDEN_AFTER);
    assert.ok(Math.abs(ep.lostPictures - lost) <= 1 && Math.abs(ep.coveredPictures - free) < 0.15, `${ep.lostPictures} lost and ${ep.coveredPictures} let go of`);
  });
});

test('a page that stops itself while it is in sight without the focus has lost what it has lost with the focus', async (t) => {
  // (his second display, or Spacesheep's frame before a press. Chrome gives the frame that waited its refresh's time and calls the page late for it: [the ms since the beat before, how late it was called, or what the page was at]. In the store of 23 to 30 Dec no beat of
  // the 65 stretches that ended in "hidden" was called more than 13 ms late, and 4 of the 49 that came free had one at 51 to 103. Until Sat 2 Jan 2027 only a long draw was known for a stop)
  const stops = (n, ms) => { const gap = Math.ceil((ms + 3) / T) * T; return [{ ms: T, waited: ms - T + 3 }, ...Array(n - 1).fill({ ms: gap, waited: ms - T + 3 }), gap]; };
  const between = (n) => [{ ms: T / 2, draw: false, waited: 90 }, ...Array.from({ length: n - 1 }, (_, i) => ({ ms: 100, draw: i % 2 === 0, waited: 90 })), 100];
  for (const [what, beats, opts = {}] of [
    ...[3, 5, 8].flatMap((n) => [80, 100, 120].map((ms) => [`${n} stops of ${ms} ms on end`, stops(n, ms)])),
    ['four pictures that begin 90 ms late', Array(4).fill([{ ms: T, late: 90, script: 92, own: 2 }, 100]).flat()],
    ['four on end', [{ ms: T, late: 90, script: 92, own: 2 }, ...Array(3).fill({ ms: 100, late: 90, script: 92, own: 2 }), 100]],
    ['five on end at 120 Hz, by turns in the beat between two pictures and in one of a picture', between(5), { hz: 120, div: 2 }],
  ]) await t.test(what, async (tt) => {
    const lead = opts.hz === 120 ? steady(120, T / 2).map((ms, i) => ({ ms, draw: i % 2 === 1 })) : steady(60), said = [];
    for (const inFocus of [true, false]) await tt.test(inFocus ? 'with the focus' : 'without it', (page) => {
      const ep = pageOnBeats(page, { inFocus, ...opts }).play([...lead, ...beats, ...lead]).sent('periodic');
      said.push([ep.skips, ep.hitches, ep.lostPictures, ep.coveredPictures]);
    });
    assert.ok(said[0][2] > 10 && said[0][3] === 0, `with the focus: ${said[0]}`);
    assert.deepEqual(said[1], said[0], 'skips, hitches, pictures lost, and let go of');
  });
  await t.test('one in the beat between two pictures, and a tenth of a second later the page is hidden', (tt) => {
    const ep = pageOnBeats(tt, { inFocus: false, hz: 120, div: 2 }).play([...steady(120, T / 2).map((ms, i) => ({ ms, draw: i % 2 === 1 })), ...between(1)]).hide(HIDDEN_AFTER);
    assert.ok(ep.lostPictures >= 5 && ep.coveredPictures === 0, `${ep.lostPictures} lost and ${ep.coveredPictures} let go of`);
  });
});

test('whatever comes, what was lost and what was let go of are what the monitor alone calls lost', () => {
  let seed = 20261231, freed = 0;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let round = 0; round < 40; round++) {
    const beats = steady(20);
    let slow = 0;
    while (beats.length < 200) {
      const n = Math.floor(9 * rnd());
      slow += n;
      beats.push(...Array.from({ length: n }, () => 76 + 60 * rnd()), ...steady(8 + Math.floor(12 * rnd())));      // (a motion's first pictures are in no count: eight at the usual pace after each stretch)
    }
    const mon = covered(), alone = plain();
    monitorOnBeats(mon).play(beats); monitorOnBeats(alone).play(beats);
    const { lostPictures, coveredPictures, serial } = mon.stats(), all = alone.stats();
    freed += coveredPictures;
    assert.equal(serial, all.serial, `round ${round}: every picture has its number`);
    assert.ok(Math.abs(lostPictures + coveredPictures - all.lostPictures) <= 0.5 * slow + 0.01, `round ${round}: ${lostPictures} lost and ${coveredPictures} let go of, ${all.lostPictures} by the monitor alone`);
  }
  assert.ok(freed > 1000, `${freed}: stretches were let go of`);
});

test('whatever comes, a monitor that has been told all says what the monitor alone says', () => {
  let seed = 20261223;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, pick = (list) => list[Math.floor(rnd() * list.length)];
  for (let round = 0; round < 60; round++) {
    const beats = [];
    while (beats.length < 160) {
      if (rnd() < 0.8) beats.push(...steady(1 + Math.floor(12 * rnd())));
      else beats.push(...Array.from({ length: 1 + Math.floor(2 * rnd()) }, () => ({
        ms: 70 + 80 * rnd(), late: pick([0.4, 0.4, 7, 12]), script: pick([1, 2, 6, 25]), stream: pick(['pattern', 'surface']), rested: pick([0, 0, 0, 60]), rest: rnd() < 0.1,
      })), T);                                                       // (three slow ones on end may be a covered window's, and are let go of)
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
