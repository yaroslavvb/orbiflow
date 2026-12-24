// uncounted.test.js: what no count of skips holds is told in numbers of its own, so that all that was lost can be added up.
//
// The first pictures of a motion are let off (vsync.js, GRACE_FRAMES), and a stop of more than a second is no skip but a
// freeze. Both have been told of since they were found, one by one and by the worst of them, and stood in no total: in the
// week to Wed 23 Dec 2026 the freezes came to 5,500 pictures and more, and his iPad opened a globe with 808 ms of nothing in
// an episode of 0 skips (37049).
//
// Swept here: every place among a motion's first pictures, the script, the handover, the clock and the browser's own times as
// the witness, screens of 60, 120 and 100 Hz, and stops from 40 ms to ten seconds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { compactReportForStorage, formatUncounted } from '../src/skip-log-format.js';
import { CHROME_MAC, monitorOnBeats, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60, FIREFOX = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0', vendor: '' };
const near = (got, want, by, what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, and ${want} were lost`);
const sums = (mon) => { const st = mon.stats(); return { counted: st.lostPictures, first: st.onsetPictures, frozen: st.freezePictures }; };

/** A motion of 60 pictures whose `k`th stops the page for `stop` ms, told by one witness or by all that a page has. */
function stopped({ k, stop, by, hz = 60, div = 1, trust = false }) {
  const mon = createSyncMonitor({ targetHz: 60, trust, late: false }), beat = 1000 / hz, page = monitorOnBeats(mon, { hz, div });
  const beats = [];
  for (let n = 0; n < 60; n++) for (let i = 0; i < div; i++) beats.push({ ms: beat, draw: i === 0 });
  const at = k * div, waits = Math.ceil(stop / beat) * beat;
  if (by !== 'clock') beats[at].script = stop - 2;                                    // (with the ms before it that page-on-beats gives a script)
  if (by === 'handover' || by === 'all') beats[at + 1].late = stop - beat;            // (Chrome: the frame that waited keeps the time it was asked at)
  if (by !== 'script') beats[at + (by === 'clock' ? div : 2)].ms = waits - (by === 'clock' ? 0 : beat) + (by === 'clock' ? beat * (1 - div) : 0);
  page.play(beats);
  if (trust) for (const [s, t] of mon.trace()) mon.presented(s, t + 30 + (by !== 'clock' && s === k ? stop - beat : 0));
  return mon;
}

test('a stop among the first pictures of a motion is lost time, once, whoever tells of it', () => {
  for (const [hz, div] of [[60, 1], [120, 2]]) for (const trust of [false, true]) for (const by of ['script', 'handover', 'clock', 'all']) for (const k of [0, 1, 2]) for (const stop of [60, 100, 300, 808, 960]) {
    const what = `${stop} ms at picture ${k}, by ${by}, ${hz} Hz, ${trust ? 'with' : 'without'} the browser's times`, got = sums(stopped({ k, stop, by, hz, div, trust }));
    near(got.first, stop / T - 1, 1.01, what);
    assert.deepEqual([got.counted, got.frozen], [0, 0], what);
  }
});

test('wherever in a motion a stop falls and however long it is, its time stands in one of the three numbers', () => {
  // (a stop of 1,000 to 1,017 ms is in two of them: over a second by the script's word, and under it by the handover's, a beat later)
  for (const [hz, div] of [[60, 1], [120, 2]]) for (const by of ['handover', 'clock', 'all']) for (const k of [0, 1, 2, 3, 4, 5, 6, 20]) for (const stop of [100, 475, 900, 980, 1030, 1200, 3667, 9500]) {
    const what = `${stop} ms at picture ${k}, by ${by}, ${hz} Hz`, got = sums(stopped({ k, stop, by, hz, div }));
    near(got.first + got.counted + got.frozen, stop / T - 1, 1.51, `${what} (${JSON.stringify(got)})`);
  }
});

test('the episode says how many pictures those were, and says it in its notes, which every collector keeps', (t) => {
  // (37049, his iPad: a view opened, and its one picture took 825 ms)
  const page = pageOnBeats(t).play([{ ms: T, script: 825, rest: true }]), ep = page.sent('visit');
  assert.deepEqual([ep.skips, ep.lostPictures, ep.onsetSkips, ep.onsetPictures, ep.freezePictures, ep.pictureMs], [0, 0, 1, 48.5, 0, 16.67]);
  assert.equal(ep.slowNotes.at(-1), 'in no count: 48.5 lost in first pictures');
  // (35988, a visitor's phone: 3.7 s at the first picture, and 84 ms at the second)
  page.play([{ ms: 5000, rested: 4900, script: 3667 }, { ms: 3650, script: 84 }, 84, ...steady(20)]);
  const next = page.sent('tab');
  assert.deepEqual([next.skips, next.onsetPictures, next.freezePictures], [0, 4.02, 219.02], 'and nothing of the episode before');
  assert.equal(next.slowNotes.at(-1), 'in no count: 4 lost in first pictures, 219 in freezes');
  assert.ok(next.slowNotes.every((note) => note.length <= 120));
  const kept = compactReportForStorage(next);
  assert.deepEqual([kept.onsetPictures, kept.freezePictures, kept.pictureMs], [4.02, 219.02, 16.67], 'in the browser too');
});

test('an even motion says none, and no note', (t) => {
  const ep = pageOnBeats(t).play(steady(300)).sent('idle');
  assert.deepEqual([ep.onsetPictures, ep.freezePictures, ep.coveredPictures], [0, 0, 0]);
  assert.ok(!ep.slowNotes.some((note) => note.startsWith('in no count')));
});

test('a page that nobody sees does not freeze: Firefox calls a hidden one after 1, 2, 4 and 8 seconds', (t) => {
  // (36927, 36928 and 38059: three visitors had such freezes and stalls)
  const page = pageOnBeats(t, FIREFOX).play(steady(40));
  assert.equal(page.hide(5).skips, 0);
  const ep = page.play([1000, 2000, 4000, 8000]).sent('visit');
  assert.deepEqual([ep.freezePictures, ep.stallCount, ep.maxStallMs, ep.anomalies.length], [0, 0, 0, 0]);
});

test('nor has it stood since the last of those calls when it comes back', (t) => {
  const page = pageOnBeats(t, FIREFOX).play(steady(40));
  page.hide(5);
  const ep = page.play([1000, 2000]).show(3000).play(steady(40)).sent('visit');
  assert.deepEqual([ep.skips, ep.freezePictures, ep.stallCount, ep.intervalWorstMs, ep.anomalies.map((a) => a.kind)], [0, 0, 0, 16.67, []]);
});

test('nor does one that was opened out of sight, as a link in a tab behind this one is: no word comes that it went', (t) => {
  const ep = pageOnBeats(t, { ...FIREFOX, hidden: true }).play([1000, 2000, 4000, 8000]).sent('visit');
  assert.deepEqual([ep.skips, ep.hitches, ep.freezePictures, ep.stallCount, ep.maxStallMs, ep.anomalies.length], [0, 0, 0, 0, 0, 0]);
});

test('a page that comes back has not been frozen while it was away, by the browser\'s own times either', () => {
  // (29685, 30273, 30277 and 37202, his Pixel: the picture drawn last before he left the tab reached the screen when he came back)
  for (const rested of [false, true]) for (const slept of [300, 900, 2552, 5988]) for (const hidAfter of [3, 20]) {
    const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false }), page = monitorOnBeats(mon).play(steady(40)), left = page.t();
    if (rested) mon.rest('pattern');                                                  // (the motion had ended with that picture)
    mon.away(left + hidAfter); mon.away(left + slept);
    page.play([slept + 8, ...steady(40)]);
    for (const [s, at] of mon.trace()) mon.presented(s, at === left ? left + slept + 20 : at + 30);
    assert.deepEqual([sums(mon), mon.stats().freezeStalls, mon.runStats().skips], [{ counted: 0, first: 0, frozen: 0 }, 0, 0], `away for ${slept} ms, ${hidAfter} ms after the picture${rested ? ', at rest' : ''}`);
  }
  // (and one that stood on a page in sight is a freeze)
  const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false });
  monitorOnBeats(mon).play(steady(80));
  for (const [s, at] of mon.trace()) mon.presented(s, at + (s < 40 ? 30 : 2030));
  near(sums(mon).frozen, 2000 / T, 1, 'a card that was stuck for 2 s');
});

test('and what stood still until the page went out of sight was seen to: its last picture took 600 ms to draw', () => {
  // (its browser shows that one when the page comes back: until Wed 23 Dec 2026 the time away was counted with it, or, of more than a second, nothing)
  for (const slept of [250, 5000]) for (const [ms, script, went] of [[T, 600, 610], [4 * T, 2, 5], [T, 2, 5]]) {
    const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false }), page = monitorOnBeats(mon).play([...steady(39), { ms, script }]), last = page.t(), left = last + went;
    mon.away(left); mon.away(left + slept);
    for (const [s, at] of mon.trace()) mon.presented(s, at === last ? left + slept + 20 : at + 30);
    near(sums(mon).counted, Math.max(0, (left - (last - ms + 30)) / T - 1), 0.26, `${ms.toFixed(0)} ms after the one before, a script of ${script} ms, away for ${slept} ms`);
    assert.deepEqual([sums(mon).first, sums(mon).frozen], [0, 0]);
  }
});

test('what a motion\'s last picture lost is counted too where its browser tells of it when the next one has begun', () => {
  // (until Wed 23 Dec 2026 the runs had it and the skips did not: 47 of the 2,626 episodes from phones in the telemetry say a run and no skip)
  for (const script of [2, 40, 300]) {
    const [before, after] = [false, true].map((late) => {
      const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false }), page = monitorOnBeats(mon).play([...steady(39), { ms: T, script, rest: true }]), last = page.t();
      const tell = () => { for (const [s, at] of mon.trace()) mon.presented(s, at + 30 + (at === last ? Math.ceil(script / T) * T - T : 0)); };
      if (!late) tell();
      page.play([{ ms: 500, rested: 480 }, ...steady(3)]);
      if (late) tell();
      return { ...sums(mon), runs: mon.stats().skipRuns };
    });
    near(before.counted, Math.max(0, Math.ceil(script / T) - 1), 0.01, `a last picture of ${script} ms`);
    assert.deepEqual(after, before, `${script} ms, told of late`);
  }
});

test('the pictures of a covered window are told apart: nobody lost them', (t) => {
  const page = pageOnBeats(t, { userAgent: CHROME_MAC, inFocus: false }).play([...steady(60), ...Array(7).fill(125)]), ep = page.hide(60);
  assert.equal(ep.skips, 0);
  near(ep.coveredPictures, 7 * (125 / T - 1), 0.05, 'covered');
  assert.match(ep.slowNotes.at(-1), /^in no count: 45\.5 not drawn while covered$/);
  page.meter.syncMon.reset();
  assert.equal(page.meter.syncMon.stats().coveredPictures, 0);
});

test('each episode has its own part, over a reset of the meter and over an account that begins again too', () => {
  const st = (onsetPictures, freezePictures) => ({ onsetPictures, freezePictures, fpsFull: 60 });
  const one = formatUncounted(st(12, 300)), two = formatUncounted(st(12.5, 300), one.counts), three = formatUncounted(st(3, 0), two.counts);
  assert.deepEqual([one, two, three].map((r) => [r.fields.onsetPictures, r.fields.freezePictures]), [[12, 300], [0.5, 0], [3, 0]]);
  assert.deepEqual(formatUncounted({}).fields, {}, 'a meter that has no such number: nothing is said of it');
});
