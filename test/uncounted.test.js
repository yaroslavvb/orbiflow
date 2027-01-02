// uncounted.test.js: what no count of skips holds is told in numbers of its own, so that all that was lost can be added up.
//
// The first pictures of a motion are let off (vsync.js, GRACE_FRAMES), and a stop of more than a second is no skip but a
// freeze. Both have been told of since they were found, one by one and by the worst of them, and stood in no total: in the
// week to Wed 23 Dec 2026 the freezes came to 5,500 pictures and more, and his iPad opened a globe with 808 ms of nothing in
// an episode of 0 skips (37049).
//
// A print that goes on by itself at half its pace was in none either: nobody had asked for the pictures that it left out.
//
// Swept here: every place among a motion's first pictures, the script, the handover, the clock and the browser's own times as
// the witness, screens of 60, 120 and 100 Hz, stops from 40 ms to ten seconds, and the last picture before he leaves the page.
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
  assert.deepEqual([ep.onsetPictures, ep.freezePictures, ep.coveredPictures, ep.missedPictures], [0, 0, 0, 0]);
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

test('the last picture before he leaves is not judged: his browser shows it when the page comes back', () => {
  // (Until Wed 23 Dec 2026 the time away was counted with it, and until Thu 31 Dec what the one before it had stood until the page went. But Chrome on Android gives the page no frame for 60 to 250 ms before it says "hidden", and slows it
  // down: of 38 returns of a week 20 began so with a loss, at 0 ms. Those are the times of nine of the reports: from the sight of the picture before to "hidden", how long the last one took, and how late its script began. 71.5 pictures were lost in them.)
  const HIS = [[259, 107.2, 56.4], [163, 68, 43.9], [196, 52.9, 20], [135, 46.8, 2.1], [94, 44.3, 28.3], [146, 37.8, 12.6], [109, 35, 14.3], [104, 31.5, 11.7], [134, 3, 0.5]];
  for (const slept of [250, 5000, 60000]) for (const [k, [went, took, late]] of HIS.entries()) {
    const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false }), page = monitorOnBeats(mon);
    let told = -1;
    const tell = (upTo) => { for (const [s, at] of mon.trace(told)) if (at <= upTo) { mon.presented(s, at + 46); told = s; } };      // (his browser says so three pictures later)
    for (let i = 0; i < 100; i++) { page.play(steady(2)); tell(page.t() - 46); }
    page.play([{ ms: T, waited: late, script: took - late - 1 }]);
    const last = page.t(), left = last - T + 46 + went;
    tell(last - 1);
    mon.away(left); mon.rest(); mon.away(left + slept);
    mon.presented(200, left + slept + 90);
    page.play([left + slept - last + 16, ...steady(40)]);
    assert.deepEqual([mon.skips(), sums(mon), mon.stats().events.length], [0, { counted: 0, first: 0, frozen: 0 }, 0], `report ${k + 1}, away for ${slept} ms`);
  }
  // (nor is one that he waited for, 600 ms: how long the one before it was looked at nobody can say. That the page was busy for so long the episode has as its longest work)
  const mon = createSyncMonitor({ targetHz: 60, trust: true, late: false }), page = monitorOnBeats(mon).play([...steady(39), { ms: T, script: 600 }]), last = page.t();
  mon.away(last + 610); mon.away(last + 5000);
  for (const [s, at] of mon.trace()) mon.presented(s, at === last ? last + 5020 : at + 30);
  assert.deepEqual([mon.skips(), Math.round(mon.stats().worstMs)], [0, 601]);
  // and what he saw before he left is counted, with its picture's own word
  const seen = createSyncMonitor({ targetHz: 60, trust: true, late: false }), then = monitorOnBeats(seen).play([...steady(30), { ms: T, script: 60 }, 60, T]), end = then.t();
  for (const [s, at] of seen.trace()) if (at < end) seen.presented(s, at + 30 + (s === 30 ? 60 - T : 0));
  seen.away(end + 90); seen.away(end + 5000); seen.presented(32, end + 5020);
  near(sums(seen).counted, 60 / T - 1, 0.26, 'the picture before took 60 ms');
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

/**
 * A print that goes on by itself on a screen of `hz`, whose pacer draws every `every`th beat: `had(n)`, has its pane a picture in the nth of these; where it has none the painter says that it had nothing to draw, as gl3.js does for 45 ms and then ends
 * the motion. `goes`: does it go on (vsync.js, owes). `late(n)`: so many beats of the screen late the browser is with it. `jitter`: and by up to so many ms with every beat, as WebKit. `other`: another pane has a picture in every one.
 */
function goingOn({ hz, every, had, goes = true, late = () => 0, jitter = 0, other = false, n = 600, pane = 'surface' }) {
  const mon = createSyncMonitor({ targetHz: 60, late: jitter > 0 }), H = 1000 / hz;
  let t = 1000, seed = 7, lastAt = 0, rests = false;
  const lot = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let k = 0; k < n; k++) {
    t += H * late(k);
    for (let i = 0; i < every; i++) {
      t += H;
      const at = t + jitter * lot();
      mon.clock(at);
      if (i) { mon.paced(at); continue; }
      if (other) mon.frame('pattern', at, hz, every);
      if (had(k)) { mon.frame(pane, at, hz, every); lastAt = at; rests = false; }
      else if (at - lastAt < 45) mon.idle(at, goes ? pane : '');
      else if (!rests) { rests = true; mon.rest(pane, goes); }
    }
  }
  const st = mon.stats();
  return { missed: st.missedPictures, skips: st.skips, lost: st.lostPictures, line: st.fpsLine, full: st.fpsFull, due: n };
}

test('a print that goes on at half its pace says so, in no count of skips: until Thu 31 Dec 2026 the Swirls on the Surface had 30 pictures a second on every screen of 120 Hz, and the line said 60', () => {
  for (const [hz, every] of [[60, 1], [120, 2], [100, 2], [90, 2], [144, 2], [50, 1]]) for (const other of [false, true]) {
    const of = (o) => goingOn({ hz, every, other, ...o }), what = `${hz} Hz${other ? ', beside a pane that has them all' : ''}`;
    const [half, third, sixth, all] = [2, 3, 6, 1].map((k) => of({ had: (n) => n % k === 0 }));
    // (on a screen that shows fewer than sixty the first of them are held against a sixtieth of a second, until its beats have told what it is)
    const more = hz / every === 60 ? 0 : 10;
    for (const [k, r, want] of [['every second', half, 299], ['every third', third, 398], ['every sixth', sixth, 495], ['each', all, 0]]) assert.ok(r.missed >= want && r.missed <= want + more, `${what}, ${k} picture: ${r.missed} missed, and ${want} were`);
    for (const [k, r] of [['half', half], ['a third', third], ['a sixth', sixth], ['all', all]]) assert.deepEqual([r.skips, r.lost, r.line], [0, 0, Math.floor(r.full + 0.02)], `${what}, ${k}: no skip, and the line at the top as ever`);
    // (a print that stands, or was stopped, owes none, however seldom its pane is drawn)
    assert.equal(of({ had: (n) => n % 2 === 0, goes: false }).missed, 0, `${what}: nothing goes on`);
    // (a picture that the browser is late with is lost, and has been asked for)
    const slow = of({ had: () => true, late: (n) => (n % 50 === 30 ? 2 : 0) });
    assert.deepEqual([slow.missed, slow.lost > 5], [0, true], `${what}: late now and then`);
  }
  // (WebKit begins a frame some ms after its time: iPad)
  for (const [k, want] of [[1, 0], [2, 299]]) assert.equal(goingOn({ hz: 120, every: 2, jitter: 4, had: (n) => n % k === 0 }).missed, want, `a jittering clock, every ${k}`);
});

test('what stood for a reason was not missed: a tab that was changed, a page out of sight, and a picture that another of the page\'s loops had in the same beat', () => {
  const T2 = 1000 / 120, play = (act) => {
    const mon = createSyncMonitor({ targetHz: 60, late: false });
    let t = 1000, slept = 0;                                 // (so long no loop of the page has waited for the next beat)
    const beat = (fn) => { t += T2; mon.clock(t, slept); slept = 0; fn(t); };
    for (let k = 0; k < 30; k++) { beat((at) => mon.frame('surface', at, 120, 2)); beat(mon.paced); }
    act({ mon, beat, wait: (ms) => { t += ms; }, sleep: (ms) => { t += ms; slept = ms; } });
    for (let k = 0; k < 30; k++) { beat((at) => mon.frame('surface', at, 120, 2)); beat(mon.paced); }
    return mon.stats().missedPictures;
  };
  const stands = ({ mon, beat }) => { beat((at) => mon.idle(at, 'surface')); beat(mon.paced); };
  assert.equal(play(stands), 1, 'one that nobody asked for');
  assert.equal(play((o) => { stands(o); o.mon.away(); o.wait(4000); o.mon.away(); }), 0, 'the page went out of sight');
  assert.equal(play((o) => { stands(o); o.mon.rest(); o.wait(700); }), 0, 'another view was put up: every motion has ended');
  assert.equal(play(({ mon, beat }) => { beat((at) => { mon.idle(at, 'surface'); mon.frame('surface', at, 120, 2); }); beat(mon.paced); }), 0, 'drawn in that beat all the same');
  assert.equal(play(({ mon, beat }) => { beat((at) => { mon.frame('surface', at, 120, 2); mon.idle(at, 'surface'); }); beat(mon.paced); }), 0, 'or before');
  // (a browser that gives no frame for a while, and what the page says in the beat after it, before that beat's picture or behind it: they were asked for. Such stops stood here at first, in a real Chrome on a busy machine with a hand on the Swirls)
  const stop = (say, before) => ({ mon, beat, wait }) => {
    wait(80);
    beat((at) => { if (before) say(mon, at); mon.frame('surface', at, 120, 2); if (!before) say(mon, at); });
    beat(mon.paced);
  };
  for (const [what, say] of [['nothing to draw', (mon, at) => mon.idle(at, 'surface')], ['the end of a motion', (mon) => mon.rest('surface', true)]]) for (const before of [true, false]) {
    const tell = `${what}, told ${before ? 'before' : 'behind'} the picture that comes late`;
    assert.equal(play(stop(say, before)), 0, tell);
    assert.equal(play((o) => { stands(o); stop(say, before)(o); }), 1, `one that nobody asked for, and then ${tell}`);
  }
  assert.equal(play((o) => { o.wait(80); stands(o); }), 1, 'and where the painter has nothing to draw as the browser is back, that beat is the one that nobody asked for, and not the stop before it');
  // (its loops all rest though it goes on: that is told as it comes back, a computer that slept is not)
  assert.equal(play(({ mon, sleep }) => { mon.rest('surface', true); sleep(500 - T2); }), 29);
  assert.equal(play(({ mon, wait }) => { mon.rest('surface', true); wait(500 - T2); }), 0, 'a browser that was asked, and gave no frame in all that time');
  assert.equal(play(({ mon, beat }) => { mon.rest('surface', true); for (let k = 0; k < 20; k++) beat(() => {}); }), 10, 'frames that the page had for something else');
  assert.equal(play(({ mon, sleep }) => { mon.rest('surface', true); sleep(60000); }), 0);
});

test('and its episode has them, in a number of their own', (t) => {
  const page = pageOnBeats(t, { hz: 120, div: 2 }), { meter } = page, H = 1000 / 120, half = [];
  for (let k = 0; k < 120; k++) half.push(H, { ms: H, draw: false }, { ms: H, still: 'pattern' }, { ms: H, draw: false });
  page.play(half);
  const ep = page.sent('idle');
  assert.deepEqual([ep.skips, ep.lostPictures, ep.missedPictures], [0, 0, 119]);
  assert.equal(ep.slowNotes.at(-1), 'in no count: 119 nobody asked for');
  assert.equal(compactReportForStorage(ep).missedPictures, 119, 'in the browser too');
  page.play(steady(120));
  assert.equal(page.sent('idle').missedPictures, 1, 'the last of them, and none after');
  meter.syncMon.reset();
  assert.equal(meter.syncMon.stats().missedPictures, 0);
});

test('each episode has its own part, over a reset of the meter and over an account that begins again too', () => {
  const st = (onsetPictures, freezePictures) => ({ onsetPictures, freezePictures, fpsFull: 60 });
  const one = formatUncounted(st(12, 300)), two = formatUncounted(st(12.5, 300), one.counts), three = formatUncounted(st(3, 0), two.counts);
  assert.deepEqual([one, two, three].map((r) => [r.fields.onsetPictures, r.fields.freezePictures]), [[12, 300], [0.5, 0], [3, 0]]);
  assert.deepEqual(formatUncounted({}).fields, {}, 'a meter that has no such number: nothing is said of it');
});
