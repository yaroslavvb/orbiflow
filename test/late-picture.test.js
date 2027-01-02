// late-picture.test.js: a lost picture is laid to what its own picture says of itself, and one that began late says what held it.
//
// Until Thu 31 Dec 2026 a loss was the script's wherever a slow frame stood within two frames of it: 304 of the 466 pictures that his
// Pixel 10 lost from 28 to 30 Dec, and script had been at work in some twenty. And 73 of the 91 that began late did not say what had
// held them: the words stood with the picture after it.
//
// The class: every loss of which the page knows its picture's own times. Swept here: the page's own work before, in and after the
// draw; the card's line beside what is usual there; a program or a target made in the picture, or in the one in which the loss was
// told; the browser's word, the handover and the frame clock as the witness; Chrome, which gives a frame its refresh's time, and WebKit,
// which gives it the time at which it began; screens of 60 and 120 Hz; and whole episodes of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { formatSkipEventsBatch, compactReportForStorage } from '../src/skip-log-format.js';
import { CHROME_MAC, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60, USUAL = 60;

/**
 * Sixty pictures, one that comes late and forty more, on a monitor alone. The late one: `lag`, so many ms after its time its frame began; `over`, what of the draw before it and of the
 * queue was at work then; `draw`, its own; `next`, the same two of the frame that takes it over, at 120 Hz the beat between; `shown`, so late it was on the screen (by the browser,
 * `trust`); `wait`, so late the browser's clock itself came; `line`, the card's as it was begun, and `usual`, as all others were; `made`, a program in it, or in the picture `madeAfter` later; `slow`, the draw of the one after it.
 */
function lost({ lag = 0.4, over = null, draw = 1.6, next = {}, shown = 0, wait = 0, line = 0, usual = 0, made = '', madeAfter = 0, slow = 1.6 }, { trust = true, hz = 60 } = {}) {
  const mon = createSyncMonitor({ targetHz: 60, trust, late: false, absSlowShare: 0.45 }), div = hz / 60, seen = [], context = new Map();
  const hand = (t, { lag = 0.4, over = null }) => { mon.clock(t); if (over) mon.overlap?.(t, ...over); mon.handed(t, lag, lag); };
  let t = 1000;
  for (let n = 0; n < USUAL + 41; n++) {
    const isIt = n === USUAL, late = isIt ? lag : n === USUAL + 1 && div === 1 ? next.lag ?? 0.4 : 0.4;
    t += T + (isIt ? wait : 0);
    hand(t, isIt ? { lag, over } : n === USUAL + 1 && div === 1 ? next : {});
    const s = mon.frame('pattern', t, hz, div), from = t + late, to = from + (isIt ? draw : n === USUAL + 1 ? slow : 1.6), behind = isIt ? line || usual : usual;
    if (behind) mon.noteGpuQueue(t, 2, behind, T);
    if (made && n === USUAL + madeAfter) mon.made?.(made, from + 0.5);
    mon.ended(s, to + 0.5, () => 'some words', t, from, to);
    if (div === 2) { hand(t + T / 2, isIt ? next : {}); mon.paced(t + T / 2); }
    seen.push([s, t + 30 + (isIt ? shown : 0)]);
    if (trust && n >= 3) mon.presented(...seen[n - 3]);                                  // (three pictures later, as on his phone)
    if (n === USUAL + 3) context.set('id:1', { compiled: made === 'compiled' && madeAfter === 3, fboAlloc: made === 'fboAlloc' && madeAfter === 3, jsMs: 1.7 });      // (what the page notes as it is told)
  }
  const st = mon.stats(), b = formatSkipEventsBatch(st.events, st.slowFrames, '', 0, 0, () => {}, { skipContextMap: context });
  return { bucket: Object.keys(b.skipBreakdown).filter((k) => b.skipBreakdown[k] > 0).join(' and '), events: b.skipEvents, n: st.skips };
}

const HELD = 11;       // ms late on the screen, where the browser tells
test('a loss goes by its own picture, whatever stands near it', (t) => {
  for (const [what, it, want] of [
    // the three of the phone, as it told them on 28 Dec (episodes 44735 and 44824): each has a slow frame beside it
    ['held for 51 ms before it, its own draw 2.5 ms, the card 86 ms behind', { lag: 51, over: [0.2, 0], draw: 2.5, shown: 51, line: 85.6, usual: 31, slow: 9 }, 'gpuBackpressure'],
    ['handed over 6.2 ms after its frame, its script 1.9 ms', { draw: 1.9, next: { lag: 6.2, over: [0, 0], draw: 9 }, shown: HELD }, 'unknown'],
    ['handed over in time, shown 11 ms late, its script 1.6 ms', { shown: HELD, slow: 9 }, 'unknown'],
    // the page's own work: before, in and after its draw
    ['its own draw 12 ms', { draw: 12, shown: HELD }, 'cpuJs'],
    ['the draw before it at work for 9 ms of its time', { lag: 9.5, over: [9, 0], shown: HELD }, 'cpuJs'],
    ['the page\'s queue at work for 9 ms of its time', { lag: 9.5, over: [0, 9], shown: HELD }, 'cpuJs'],
    ['the queue held the frame that takes it over', { next: { lag: 9.5, over: [0, 9] }, shown: HELD }, 'cpuJs'],
    ['3 ms of each', { lag: 3.5, over: [0, 3], draw: 3, next: { lag: 3.5, over: [0, 3] }, shown: HELD }, 'cpuJs'],
    ['7.8 ms in all', { lag: 3.5, over: [0, 2.6], draw: 2.6, next: { lag: 3.5, over: [0, 2.6] }, shown: HELD }, 'unknown'],
    ['begun 20 ms late, held by nothing of the page\'s', { lag: 20, over: [0, 0], shown: HELD }, 'unknown'],
    // the card's line beside what is usual there. Under a finger his phone's stands at 31 ms
    ['the card 33 ms behind where 31 is usual', { shown: HELD, line: 33, usual: 31 }, 'unknown'],
    ['41 where 31 is usual', { shown: HELD, line: 41, usual: 31 }, 'gpuBackpressure'],
    ['24 where it is through in time', { shown: HELD, line: 24 }, 'unknown'],
    ['26 where it is through in time', { shown: HELD, line: 26 }, 'gpuBackpressure'],
    ['always three pictures behind', { shown: HELD, line: 48, usual: 48 }, 'gpuBackpressure'],
    ['its own draw 12 ms, and the card behind', { draw: 12, shown: HELD, line: 60 }, 'cpuJs'],
    // what was made for the card: in the picture that was late, not in the one in which the page heard of it
    ['a program linked in it', { draw: 12, shown: HELD, made: 'compiled' }, 'shaderCompile'],
    ['a target made in it', { draw: 12, shown: HELD, made: 'fboAlloc' }, 'fboAlloc'],
    ['a program linked three pictures later', { shown: HELD, made: 'compiled', madeAfter: 3 }, 'unknown'],
    ['a target made three pictures later', { shown: HELD, made: 'fboAlloc', madeAfter: 3 }, 'unknown'],
  ]) for (const hz of [60, 120]) {
    const got = lost(it, { hz });
    assert.ok(got.n > 0 && got.events.length === 1, `${what}, ${hz} Hz: ${got.n} skips in ${got.events.length} entries`);
    assert.equal(got.bucket, want, `${what}, ${hz} Hz: ${got.events[0].cause}`);
  }
  const { events: [ev] } = lost({ shown: HELD, line: 41, usual: 31, draw: 2.5 });
  assert.deepEqual([ev.jsMs, ev.gpuQueueMs], [2.5, 41], 'and the event has those numbers');
  assert.match(ev.cause, /GPU queue 41 ms \(31 is usual\)/);
});

test('so it goes where the handover is the count, as on his laptop', () => {
  for (const [what, it, want] of [
    ['the queue held the frame that takes it over', { next: { lag: 9.5, over: [0, 9] } }, 'cpuJs'],
    ['its own draw ran on', { draw: 24, next: { lag: 7.8, over: [7.7, 0] } }, 'cpuJs'],
    ['nothing of the page\'s own did', { next: { lag: 9.5, over: [0.1, 0], draw: 9 } }, 'unknown'],
    // (held for longer than a picture has, a frame is told of as one that only waited. What held it is known all the same: until Fri 1 Jan 2027 it was the script's up to 14 ms of the queue, and from 18 on nobody's)
    ['the queue held that frame for 30 ms', { next: { lag: 30.5, over: [0, 30] } }, 'cpuJs'],
    ['something else held it for 30 ms, and it was long to draw', { next: { lag: 30.5, over: [0, 0], draw: 12 } }, 'unknown'],
    // (the browser's clock came 33 ms late, with nothing of the page's in its way. What is drawn in that beat has not held it)
    ['its clock came late and the card was behind', { wait: 2 * T, line: 48, usual: 14 }, 'gpuBackpressure'],
    ['its clock came late and the card was as ever', { wait: 2 * T, line: 14, usual: 14 }, 'unknown'],
    ['its clock came late, and it was long to draw', { wait: 2 * T, draw: 12 }, 'unknown'],
  ]) for (const hz of [60, 120]) assert.equal(lost(it, { trust: false, hz }).bucket, want, `${what}, ${hz} Hz`);
});

/**
 * WebKit's way of a picture (test/webkit-way.test.js has it from its source), as beats of the page (page-on-beats.js): a frame is asked for at a refresh, or as soon as the picture before has come and the card is through with it, and its time is when it began. The `i`th picture's
 * draw takes `own` ms and the page's queue behind it `queue`, in a beat without a picture where there is one; something else has the page for `other` ms as that frame is due; the card takes `card` ms.
 */
function inWebKit(hz, load) {
  const P = 1000 / hz, every = hz / 60, beats = [];
  let was = 0, free = 0, came = 0, drawn = -Infinity, waits = 0, through = 0, cardFree = 0;
  for (let k = 0, i = 0; i < 300;) {
    const draws = k - drawn >= every, { own = 2, queue = 0, other = 0, card = 5 } = draws ? load(i++) : {}, t = Math.max(k * P, came, free) + other + 0.1;
    beats.push({ ms: t - was, late: 3, lag: 0.1, ...(draws ? { own, script: 3 + own, queue, card } : { draw: false }) });
    was = t; free = t + 3; came = Math.max(free, through); through = 0;
    if (draws) { drawn = k; free += own; waits = queue; through = cardFree = Math.max(cardFree, free) + card; }
    if (every === 1 || !draws) { free += waits; waits = 0; }
    k = Math.max(k + 1, Math.floor(came / P));
  }
  return beats;
}

test('and in WebKit, which begins a frame as soon as the page is through and gives it that time', async (t) => {
  const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.0.0 Version/11.1.1 Safari/605.1.15', now = (it) => (i) => (i > 60 && i % 20 === 7 ? it : {});
  // (a loss of his iPad was the script's by main's rule where its draw was over the budget. By the first form of this one it was nobody's at 60 Hz, for the frame behind such a draw has the loss, and that one has 2 ms of its own)
  for (const [what, load, want, least, rates = [60, 120]] of [
    ['a draw of 30 ms now and then', now({ own: 30 }), 'cpuJs', 10], ['one of 45 ms, and the card is through with it late for that', now({ own: 45 }), 'cpuJs', 20], ['every draw takes 20 ms', () => ({ own: 20 }), 'cpuJs', 100],
    ['the page\'s queue for 30 ms now and then', now({ queue: 30 }), 'cpuJs', 10], ['something else for 30 ms', now({ other: 30 }), 'unknown', 10], // (at 120 Hz it takes the page's closer looks at its fences, by timers that stand still here: test/webkit-way.test.js has those)
    ['one picture in twenty takes the card 45 ms', now({ card: 45 }), 'gpuBackpressure', 10, [60]], ['each picture takes the card 20 ms', () => ({ card: 20 }), 'gpuBackpressure', 40, [60]],
  ]) for (const hz of rates) await t.test(`${what}, ${hz} Hz`, (tt) => {
    const ep = pageOnBeats(tt, { userAgent: IPAD, vendor: 'Apple Computer, Inc.', hz, div: hz / 60 }).play(inWebKit(hz, load)).sent('idle'), { [want]: its, ...rest } = ep.skipBreakdown;
    assert.ok(ep.skips >= least, `${ep.skips} skips`);
    assert.ok(its >= 0.95 * ep.skips, `${its} of ${ep.skips}, and ${JSON.stringify(rest)}: ${ep.skipEvents[0].cause}`);
  });
});

test('there a picture goes by the draw before it too, where that held it, and by the beat between the two: a program linked in the one, a turn of the queue\'s own behind the other', () => {
  // (on a monitor alone: sixty pictures, one behind which something goes on, and forty more. A turn of its own the queue takes by a timer, at any moment: loop.js, soon)
  const after = (hz, { draw = 2, made = false, turn = 0 }) => {
    const mon = createSyncMonitor({ targetHz: 60, late: true, maxClockHz: 120, slowScreens: false }), P = 1000 / hz, div = hz / 60;
    const beat = (t, over) => { mon.clock(t); if (over) mon.overlap(t, ...over); mon.handed(t, 3, 0.1); };
    let t = 1000;
    for (let n = 0, next = P; n < 101; n++) {
      const isIt = n === 60, long = isIt ? draw : 2, until = t + 3 + long;
      if (isIt && made) mon.made('compiled', t + 4);
      mon.ended(mon.frame('pattern', t, hz, div), until, () => 'some words', t, t + 3, until);
      const held = isIt ? Math.max(0, until + turn - t - P) : 0;
      if (div === 2) { const between = t + next + held; beat(between, held > 0 ? [0, held] : null); mon.paced(between); t = held > 0 ? between + 3.1 : between + P; next = held > 0 ? 2 * P - 3.1 : P; } else t += P + held;
      beat(t, div === 1 && held > 0 ? [held, 0] : null);
    }
    const st = mon.stats(), b = formatSkipEventsBatch(st.events, st.slowFrames, '', 0, 0, () => {}, {});
    return { n: st.skips, by: b.skipBreakdown, cause: b.skipEvents[0].cause };
  };
  for (const [what, hz, it, want] of [['a draw of 30 ms with a program linked in it', 60, { draw: 30, made: true }, 'shaderCompile'], ['a draw of 30 ms', 60, { draw: 30 }, 'cpuJs'], ['a turn of 22 ms', 120, { turn: 22 }, 'cpuJs']]) {
    const got = after(hz, it);
    assert.ok(got.n > 0 && got.by[want] === got.n, `${what}: ${got.n} skips, ${JSON.stringify(got.by)}: ${got.cause}`);
  }
  assert.match(after(120, { turn: 22 }).cause, /a beat [\d.]+ ms in deferred by the pacer, overlap with prior draw 0\.0 ms, queue 18\.7 ms/);
});

test('what a picture said of itself stays said: a report that comes seconds after the loss has it, however many beats were held since', () => {
  // (where every draw takes 9 ms WebKit begins each second beat late at 120 Hz, and the loop tells of each. Nobody asks between the loss and the report where the line at the top is put away)
  for (const asked of [true, false]) {
    const mon = createSyncMonitor({ targetHz: 60, late: true, maxClockHz: 120, slowScreens: false }), H = 1000 / 120, said = () => mon.stats().events.map((e) => e.ownMs);
    let t = 1000;
    for (let n = 0; n < 300; n++) {
      const held = n === 100 ? 30 : 0;
      mon.clock(t); mon.handed(t, 3, 0.1); mon.ended(mon.frame('pattern', t, 120, 2), t + 12, () => '', t, t + 3, t + 12);
      const between = t + 12.1;
      mon.clock(between); mon.overlap(between, 3.7, 0); mon.handed(between, 3, 0.1); mon.paced(between);
      t += 2 * H + held;
      if (held) mon.overlap(t, 0, held);
      if (asked && n === 101) assert.deepEqual(said(), [30], 'as it is told');
    }
    assert.deepEqual(said(), [30], `three seconds later${asked ? '' : ', for the first time'}`);
  }
});

test('a loss whose picture the loop did not time keeps the bucket that it had', () => {
  const mon = createSyncMonitor({ targetHz: 60, late: false });
  let t = 1000;
  for (let n = 0; n < 60; n++) {
    t += T;
    mon.handed(t, n === 40 ? 9.5 : 0.4, 0.4);
    mon.ended(mon.frame('pattern', t, 60, 1), t + (n === 39 ? 26 : 2));                  // (no draw's times: a picture of the hand's own event, as the Unfold's scrubber draws)
  }
  const st = mon.stats();
  assert.equal(st.events[0].ownMs, undefined);
  assert.equal(formatSkipEventsBatch(st.events, st.slowFrames, '', 0, 0, () => {}).skipBreakdown.cpuJs, st.skips);
});

test('what comes late in the last second before an Android phone puts the page away is nobody\'s, and says so: the phone slows a page down before it tells it', async (t) => {
  const PIXEL = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
  // (a picture of 30 ms of script, and so many beats after it the page is hidden; or the report is asked for, and nobody leaves)
  for (const [what, userAgent, beats, hides, want] of [
    ['half a second before', PIXEL, 30, true, 'unknown'], ['nine tenths of one', PIXEL, 54, true, 'unknown'], ['a second and a half', PIXEL, 90, true, 'cpuJs'],
    ['half a second before a report while he stays', PIXEL, 30, false, 'cpuJs'], ['a Mac says at once that a page is hidden', CHROME_MAC, 30, true, 'cpuJs'],
  ]) await t.test(what, (tt) => {
    const page = pageOnBeats(tt, { userAgent }).play([...steady(60), { ms: T, own: 30, script: 30 }, { ms: T, late: 13.7 }, ...steady(beats)]), ep = hides ? page.hide(5) : page.sent('idle');
    assert.ok(ep.skips > 0 && ep.skipEvents.length === 1, `${ep.skips} skips`);
    assert.equal(ep.skipBreakdown[want], ep.skips, JSON.stringify(ep.skipBreakdown));
    assert.equal(ep.skipEvents[0].cause.startsWith('as the page was put away: '), want === 'unknown', ep.skipEvents[0].cause);
  });
});

test('every picture whose script began late says what held it: the draw before, the page\'s queue, or neither', async (t) => {
  const words = /handed over [\d.]+ ms after the frame's time, overlap with prior draw ([\d.]+) ms, queue ([\d.]+) ms/;
  // [the ms of a picture's draw, of the queue after it, how late the frame after that began]: what held it, by the page's own clock
  const HOLDS = [[24, 0, 7.7], [2, 21, 6.7], [2, 1, 9], [12, 12, 7.7], [2, 0, 14], [40, 0, 23.7]];
  for (const trust of [false, true]) await t.test(trust ? 'by the browser' : 'by the handover', (tt) => {
    const page = pageOnBeats(tt), mon = page.meter.syncMon, beats = [...steady(60)];
    for (const [own, queue, late] of HOLDS) beats.push({ ms: T, own, script: own, queue }, { ms: T, late }, ...steady(12));
    mon.setTrust(trust);
    page.play(beats);
    if (trust) for (const [s, at, , , hand] of mon.trace()) mon.presented(s, at + 30 + (hand > 5.4 ? hand : 0));
    const ep = page.sent('idle'), late = ep.skipEvents.filter((e) => e.rafLagMs >= 5.3);
    assert.equal(late.length, HOLDS.length);
    late.forEach((e, k) => {
      const [own, queue, lag] = HOLDS[k], said = words.exec(e.cause), until = Math.min(T + lag, 0.4 + own);
      assert.ok(said, `held for ${lag} ms: "${e.cause}"`);
      assert.deepEqual([+said[1], +said[2]], [Math.max(0, until - T), Math.max(0, Math.min(T + lag, 0.4 + own + queue) - Math.max(T, 0.4 + own))].map((ms) => +ms.toFixed(1)), `${own} ms of drawing, ${queue} of the queue, late by ${lag}`);
      assert.ok(e.cause.length <= 240, 'no longer than the collector keeps it');
    });
    assert.deepEqual([ep.causeRule, compactReportForStorage(ep).causeRule], [2, 2], 'and the episode says by which rule');
    // (the third and the fifth began late by nothing of the page's own)
    const byNothing = late[2].n + late[4].n;
    assert.deepEqual([ep.skipBreakdown.cpuJs, ep.skipBreakdown.unknown], [ep.skips - byNothing, byNothing], JSON.stringify(ep.skipBreakdown));
  });
});
