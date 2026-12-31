// A dot of Play's dial that is pressed late, on the disc and on a plane, leads the picture over to its way (src/play-onto.js): from there each next center comes through the middle itself, on its beat and open.
//
// His word of Wed 30 Dec 2026, typed, to the question whether the full app should do so as Orbiflow Mini does: "yes to both". And of Sun 27 Dec, 20:27: "I want every time I switch, it switches from one to another, and they both bloom in the center of the screen". Until then Play followed the dot's line as it
// lay there: pressed a moment after a flower had gone by, the next ones went by beside the middle too. (On a ball it is so since the day before: test/play-ball.test.js.)
//
// The class (principle 0): every dot that leads to a next center, on the hyperbolic surfaces and the wallpapers of the list below, from each kind of center, in the charts whose dial is about a point; pressed at ten moments of the beat, at speeds 1 and 4 and backwards; a second dot on the way over, a stop and a
// start there, a hand; without "Time + Color", with halves, thirds and a time turned round; and by a link. In the page itself: tools/check/motion/play-keeps-step-with-the-print.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, kindsOf, bring, pointsOf } from './support/play-rig.js';
import { timesOf } from './support/times-of.js';
import { applyView, viewToken } from '../src/model.js';
import { ORIGIN, apply, dist } from '../src/hyp.js';
import { lineAt } from '../src/play-keep.js';
import { pathOf, pathTokens } from '../src/play-path.js';
import { wayOf } from '../src/play-told.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { TC_PERIOD, tcClear, tcFresh, tcParse, tcSet } from '../src/tc-store.js';

/** A dot is pressed: the lit one again, or another. */
const press = ({ ctrl }, rate, dir) => { if (dir === ctrl.getPath().dir) ctrl.aimAgain(); else ctrl.setPath({ rate, dir }); };
const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const CENTERS = [['*642', 'k0', 'k1', 'k2'], ['642', 'f0'], ['3333', 'f0'], ['*732', 'k0'], ['732', 'f0'], ['*542', 'k0'], ['*433', 'k0'], ['23i', 'f1'], ['*237', 'k2'], ['2*32', 'f0'], ['*552', 'k0'], ['3*4', 'f0'], ['2223', 'f3'],
  ['*632', 'f0', 'f1'], ['632', 'f0'], ['442', 'f0'], ['*442', 'f0'], ['4*2', 'f0'], ['2222', 'f0'], ['333', 'f0'], ['3*3', 'f0'], ['22*', 'f0'], ['22x', 'f0'], ['*333', 'f0'], ['2*22', 'f0']];
const isH = (sig) => createPlayRig(sig).m.kind === 'H';
/** A surface with that center in the middle, Play going along the dial's first dot from there, or another, as a link has it; `late` seconds on. */
function going(sig, id, { chart, rate = 1, late = 0, from = 0, more = {} } = {}) {
  const rig = createPlayRig(sig, { ...(chart && { chart }), ...more }), { m, ctrl } = rig; bring(m, kindsOf(m).find((x) => x.id === id).p);
  const dots = ctrl.pathLineTicks(); ctrl.setPath({ rate, dir: dots[from] }, true); assert.equal(ctrl.goOn(true), true); rig.run(1 + Math.round(60 * late)); return { ...rig, sig, id, dots };
}
/** How far beside the middle the center goes by that stands nearest to it, of the kind that the ride goes from and to: off the way, and from that to the middle. Infinity: it is not there in this picture. */
function besideMiddle({ m, id, ctrl }) {
  const q = ctrl.getPlay(), away = ({ p }) => (m.kind === 'H' ? Math.acosh(Math.max(1, p[2])) : Math.hypot(p[0], p[1])), here = pointsOf(m, 1.6).filter((c) => c.id === id).reduce((best, c) => (!best || away(c) < away(best) ? c : best), null); if (!here) return Infinity;
  let off = here.p[0] * q.t?.[1] - here.p[1] * q.t?.[0], on = here.p[0] * q.t?.[0] + here.p[1] * q.t?.[1], line = 0;
  if (m.kind === 'H') { const y = apply(q.Fi, here.p), o = apply(q.Fi, ORIGIN); off = Math.asinh(y[1]); on = Math.atanh(y[0] / y[2]) - Math.atanh(o[0] / o[2]); line = lineAt(q.F, q.Fi).d; }
  return Math.abs(on) < (2.6 * q.v) / 60 + 1e-6 ? Math.abs(off) + line : Infinity;          // (the ride is on its next leg two pictures after the last has ended)
}
/** Play goes on until so many legs have ended: how far beside the middle the center comes that each leads to. */
function comes(rig, many, most = 4000) {
  const out = []; let end = rig.ctrl.getPlay().legs?.end ?? null;
  for (let f = 0; f < most && out.length < many; f++) { rig.run(1); const L = rig.ctrl.getPlay()?.legs; if (!L?.list) return null; if (end !== null && L.end !== undefined && Math.abs(L.end - end) > 1e-9) out.push(besideMiddle(rig)); end = L.end ?? null; }
  return out;
}

test('pressed at ten moments of the beat a dot leads the picture over: within three seconds, and from there each next center comes through the middle itself, on the disc and on the planes, at speeds 1 and 4 and backwards', () => {
  const seen = { rides: 0, over: 0, none: 0 };
  for (const [sig, ...ids] of CENTERS) for (const id of ids) for (const [i, chart] of (isH(sig) ? ['disc', 'log'] : ['plane', 'proj']).entries()) for (let k = i; k < 10; k += 3) {
    const rate = [1, 4, -2][(k + i + (k > 4)) % 3], rig = going(sig, id, { chart, rate, late: (0.6 * k) / Math.abs(rate) }), now = rig.ctrl.pathLineTicks(), dir = now[(1 + k) % now.length], what = `${sig}, ${id} on the ${chart} at ${rate}, moment ${k}, the dot at ${dir}`;
    press(rig, rate, dir); rig.run(1); const q = rig.ctrl.getPlay(), led = !!q.over; if (led) seen.over++;
    seen.rides++; if (!q.legs?.list) { seen.none++; continue; }
    let f = 0; while (rig.ctrl.getPlay().over && f++ < 200) rig.run(1); assert.ok(f < 185, `${what}: it is there within three seconds`); const beside = comes(rig, 3);
    assert.ok(!rig.ctrl.getPlay().over && (rig.ctrl.getPlay().kin ?? rig.ctrl.getPlay().legs.id) === id, `${what}: it leads from ${id} to ${id}, and is there`);
    assert.ok(beside.every((d) => d < 1e-4), `${what}: ${beside.map((d) => d.toFixed(4))} beside the middle`);
  }
  assert.ok(seen.rides > 150 && seen.over > 110 && seen.none < 0.05 * seen.rides, JSON.stringify(seen));
});

/** Where the middle of the picture goes in a frame, as it is seen, [x, y]. */
const stepOf = (rig) => { const { m, ctrl } = rig, was = m.st.view.slice(); rig.run(1); if (m.kind === 'E') return [m.st.view[2] - was[2], m.st.view[5] - was[5]]; const p = apply(ctrl.getPlay().lastS, ORIGIN), far = dist(ORIGIN, p) / (Math.hypot(p[0], p[1]) || 1); return [p[0] * far, p[1] * far]; };

test('no press makes the picture leap, whatever moment it comes at, nor turn a corner: it bends from the way that it went into the new one, within three seconds, and it stands only where it is to go straight back', () => {
  const seen = { ways: 0, back: 0, longest: 0, least: 9 };
  for (const [sig, id] of [['*642', 'k0'], ['3333', 'f0'], ['*237', 'k2'], ['*632', 'f0'], ['442', 'f0'], ['2222', 'f0']]) for (let k = 0; k < 10; k++) for (const rate of [1, 4]) {
    const rig = going(sig, id, { rate, late: (0.6 * k) / rate + 0.5 }), size = (v) => Math.hypot(...v), before = stepOf(rig), pace = size(before), dial = rig.ctrl.pathLineTicks(), goes = (Math.atan2(before[1], before[0]) * 180) / Math.PI;
    const dir = dial[(2 + k) % dial.length]; rig.ctrl.setPath({ rate, dir }); const steps = [before, stepOf(rig)], q = rig.ctrl.getPlay(); if (!q.over) continue; const { ms } = q.over, h = isH(sig) ? lineAt(q.F, q.Fi).d : 0, left = isH(sig) ? Math.hypot(h, q.over.along) : size(q.over.aside);
    while (rig.ctrl.getPlay().over) steps.push(stepOf(rig)); assert.ok(steps.length < 183, `${sig}: ${steps.length} pictures`); for (let i = 0; i < 10; i++) steps.push(stepOf(rig));
    const what = `${sig} at ${rate}, moment ${k}, the dot at ${dir}`, off = apart(dir, goes), n = (60 * ms) / 1000, sizes = steps.map(size), after = sizes[sizes.length - 1], far = Math.cosh(h) * (left + 0.5 * 19 * (pace + after) + 0.5 * (1 - 1 / Math.cosh(h)) * after * n), most = Math.max(pace, after) + (2.3 * far) / n, least = Math.min(...sizes) / Math.min(pace, after);
    assert.ok(Math.max(...sizes) < most, `${what}: ${Math.max(...sizes)} in a picture, ${pace} before, ${left} to go in ${ms} ms`);
    for (let i = 1; i < steps.length; i++) assert.ok(size([steps[i][0] - steps[i - 1][0], steps[i][1] - steps[i - 1][1]]) < 0.11 * (pace + after) + (8 * far) / n ** 2, `${what}: ${steps[i - 1]} and then ${steps[i]}, ${i} of ${steps.length}`);
    if (off < 125) { assert.ok(least > 0.25, `${what}: ${least} of its pace at the least`); seen.least = Math.min(seen.least, least); } else seen.back++;
    seen.ways++; seen.longest = Math.max(seen.longest, ms);
  }
  assert.ok(seen.ways > 80 && seen.back > 10 && seen.longest > 1000, JSON.stringify(seen));
});

test('the picture finds itself again after each length of its line, however late the dot was pressed: along lines of eighteen units, and where the way over was longer than the line', () => {
  // (a slide of two units that is told at once costs three digits, and one of seven ten. By the end of a line of eighteen units there are a hundred million times as many)
  let long = 0, short = 0;
  for (const [sig, id] of [['*552', 'k0'], ['237', 'f1'], ['732', 'f0'], ['2,3,30', 'f1']]) for (const [late, from] of [[0.15, 0], [0.6, 0], [0.75, 1], [1.07, 1], [1.05, 0]]) for (const j of [3, 8, 10, 13, 20]) {
    const rig = going(sig, id, { rate: 4, late, from }), dial = rig.ctrl.pathLineTicks(); rig.ctrl.setPath({ rate: 4, dir: dial[j % dial.length] }); rig.run(1); const { len, over, v } = rig.ctrl.getPlay(); if (!(len > 0) || !over) continue;
    let gone = 0; while (rig.ctrl.getPlay().over) { ({ gone } = rig.ctrl.getPlay().over); rig.run(1); }
    rig.run(Math.round((2.3 * 60 * len) / v)); const q = rig.ctrl.getPlay(), what = `${sig}, ${late} s on, the dot at ${dial[j % dial.length]}, ${len} long`; assert.ok(q.lap && q.lap.miss === 0 && q.laps >= 1, `${what}: ${q.laps} laps, ${q.lap?.miss} missed`); if (len > 14) long++; if (gone > len) short++;
  }
  assert.ok(long > 5 && short > 0, `${long} long ones, ${short} short ones`);
});

test('a dot that is pressed with its center in the middle is what it was, and so is every link: by the number alone Play goes along the line that lies there', () => {
  let dots = 0, late = 0;
  for (const [sig, ...ids] of CENTERS) for (const id of ids) {
    const make = () => { const rig = createPlayRig(sig); bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); return rig; }, lineOf = ({ m, ctrl }) => { const q = ctrl.getPlay(); return m.kind === 'H' ? [...q.F, q.len] : [...q.t, q.len]; };
    for (const dir of make().ctrl.pathLineTicks()) {
      const [press, link] = [false, true].map((quiet) => { const rig = make(); rig.ctrl.setPath({ rate: 1, dir }, quiet); assert.equal(rig.ctrl.goOn(true), true); return rig; }), what = `${sig}, ${id}, ${dir}`;
      assert.equal(press.ctrl.getPlay().over, null, what); assert.ok(lineOf(press).every((v, i) => Math.abs(v - lineOf(link)[i]) < 1e-9), `${what}: ${lineOf(press)}, and by a link ${lineOf(link)}`); dots++;
    }
    // (a link that was made late, before or since: no picture is led anywhere)
    const rig = going(sig, id, { late: 2 }), said = viewToken(rig.m), other = createPlayRig(sig); applyView(other.m, said); other.ctrl.setPath({ rate: 1, dir: rig.dots[1 % rig.dots.length] }, true); other.ctrl.goOn(true); assert.equal(other.ctrl.getPlay().over, null, `${sig}, ${id}: a link leads nowhere`); late++;
  }
  assert.ok(dots > 200 && late > 25, `${dots} dots`);
});

const DISC = { euclidGeom: () => null }, along = (rig) => wayOf(rig.ctrl.getPlay(), rig.m, DISC);
const isSame = (a, b, eps = 1e-6) => !!a && !!b && Math.hypot(...a.map((v, i) => v - b[i])) < eps;

test('on the way over: a second dot leads on from where the picture is; stopped and set going it goes on to the same way; a hand has the picture where it puts it; and a link has the line that Play goes along', () => {
  let rides = 0;
  for (const [sig, id] of [['*642', 'k0'], ['3333', 'f0'], ['732', 'f0'], ['*632', 'f0'], ['442', 'f0'], ['2222', 'f0']]) for (const k of [1, 3, 6]) {
    const what = `${sig}, moment ${k}`, start = () => { const rig = going(sig, id, { late: 0.6 * k }), now = rig.ctrl.pathLineTicks(), at = computePlayDirDeg({ kind: 'go', ...rig.ctrl.getPlay() }, rig.m.kind); rig.ctrl.setPath({ rate: 1, dir: now.find((d) => apart(d, at) > 40 && apart(d, at) < 140) }); rig.run(6); assert.ok(rig.ctrl.getPlay().over, `${what}: it is on its way over`); return rig; };
    { const rig = start(), now = rig.ctrl.pathLineTicks(), dir = now.find((d) => d !== rig.ctrl.getPath().dir && apart(d, rig.ctrl.getPath().dir) > 40); rig.ctrl.setPath({ rate: 1, dir }); rig.run(1); const beside = comes(rig, 3); assert.ok(rig.ctrl.getPath().dir === dir && beside.slice(1).every((d) => d < 1e-4), `${what}, a second dot at ${dir}: ${beside}`); }
    // (his note of 8 Dec 2026: "Every time I press play and stop, it starts scrolling in a different direction")
    { const rig = start(), { dir } = rig.ctrl.getPath(); rig.ctrl.stopPlay(); assert.ok(rig.ctrl.pathDial().tickPoints.some(({ deg }) => deg === dir)); rig.ctrl.goOn(true); assert.ok(rig.ctrl.getPlay().over, `${what}: set going again it goes on over`); const beside = comes(rig, 3); assert.ok(beside.slice(1).every((d) => d < 1e-4), `${what}, stopped on the way: ${beside}`); }
    // (his word of 14 Dec: a hand that moves the picture under Play has it there, until a dot is pressed; and the lit dot, pressed again, leads it back)
    { const rig = start(); rig.drag({ turn: 0.2, far: 0.15, way: 2 }); assert.equal(rig.ctrl.getPlay().over, null, `${what}: a hand ends it`); rig.run(60); rig.ctrl.aimAgain(); rig.run(1); const beside = comes(rig, 3); assert.ok(beside.slice(1).every((d) => d < 1e-4), `${what}, the lit dot after a hand: ${beside}`); }
    // (a link that is made there, and one that is made once the picture is there)
    for (const more of [0, 200]) {
      const rig = start(); rig.run(more); const words = pathTokens(rig.ctrl.pathTold()), get = (w) => new URLSearchParams(words.join('&')).get(w), way = along(rig), other = createPlayRig(sig); applyView(other.m, viewToken(rig.m)); other.ctrl.setPath(pathOf(get), true); other.ctrl.goOn(true);
      assert.ok(isSame(along(other), way, 1e-4), `${what}, ${more} pictures on, opened at ${words.join('&')}: ${along(other)}, and it went ${way}`);
    }
    rides++;
  }
  assert.equal(rides, 18);
});

test('and at rest: a dot that is pressed as the picture stands anywhere leads to the center that is nearest, the dial has the ways of that one, and the dot that is lit is the one that was pressed', () => {
  const roll = ((s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; })(31); let led = 0, past = 0;
  for (const [sig, ids] of [['*642', 6], ['3333', 4], ['732', 7], ['*237', 7], ['*632', 6], ['442', 4]]) for (let n = 0; n < 5; n++) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; rig.drag({ turn: 6 * roll(), far: 0.7 * roll(), way: 6 * roll() });
    const off = (c) => (m.kind === 'H' ? Math.acosh(Math.max(1, c.p[2])) : Math.hypot(c.p[0], c.p[1])), here = pointsOf(m, 3).reduce((best, c) => (off(c) < off(best) ? c : best)), dots = ctrl.pathDial().tickPoints.filter(({ line }) => line), what = `${sig}, ${here.id} at ${off(here).toFixed(2)}`; assert.ok(ids >= here.order);
    // (they stand evenly about it, as with that center in the middle)
    if (m.kind === 'H') for (const { angle } of dots) assert.ok(dots.some((d) => apart(d.angle, angle + 360 / here.order) < 0.02), `${what}: ${dots.map((d) => d.angle.toFixed(1))}`);
    const { deg, angle } = dots[Math.floor(dots.length * roll())]; ctrl.setPath({ rate: 1, dir: deg }); ctrl.goOn(true); rig.run(1); const lit = ctrl.pathDial(), at = lit.tickPoints.find((d) => d.deg === lit.lit); assert.ok(at && apart(at.angle, angle) < 1.5, `${what}: ${JSON.stringify(at)} is lit, and ${angle} was pressed`);
    for (let f = 0; ctrl.getPlay().over && f < 200; f++) rig.run(1);
    // (a few dots lead by that center and not over it, as they do with it in the middle: they go from one to the next of those that they lead over)
    const { kin, legs } = ctrl.getPlay(), beside = comes({ ...rig, id: kin ?? legs?.id }, 3); if (!beside) continue; if (kin !== here.id) { past++; continue; }
    led++; assert.ok(beside.slice(1).every((d) => d < 1e-4), `${what}, the dot at ${deg}: ${beside}`);
    // (of two dots so near to each other that one number means both it is the shorter way, as with the center in the middle)
    assert.ok(apart(computePlayDirDeg({ kind: 'go', ...ctrl.getPlay() }, m.kind), at.angle) < 0.6 && ctrl.getPath().dir === deg, `${what}: it goes at ${computePlayDirDeg({ kind: 'go', ...ctrl.getPlay() }, m.kind)}, the path says ${ctrl.getPath().dir}, and the lit dot stands at ${at.angle}`);
  }
  assert.ok(led > 20 && past < 5, `${led} led over, ${past} past`);
});

test('each next center is open as it comes: the very next one too, no later than it would have come on the way before, where that led by the same center; from a way that led past it the second one at the latest; and with halves, thirds, quarters and a time that is turned round the fourth', () => {
  // (a print that is in bloom a fifth of its round after the copy's own time, on a clock that the test turns. With an assignment that gives a turn about the center a time of its own the petals of a flower open by turns, and Play goes by one of them, for another dot by another)
  let rides = 0, first = 0;
  for (const [sig, id] of [['*642', 'k0'], ['3333', 'f0'], ['442', 'f0'], ['333', 'f0'], ['*632', 'f0'], ['2222', 'f0']]) for (const text of ['', ...timesOf(createPlayRig(sig).m)]) for (const k of text ? [2, 5, 8] : [0, 2, 4, 6, 9]) {
    const now = { t: 0 }, print = { tc: null }, beats = () => print.tc?.beats ?? 1, getTact = () => ({ tc: print.tc, beats: beats(), now: now.t, bloomAt: (_, v) => ({ every: TC_PERIOD, at: TC_PERIOD * (v ? (beats() * v.t) / print.tc.m + (v.r ? -0.2 : 0.2) : 0.2) }) });
    tcClear(); let own = null; const more = { deps: { getTact, tactMark: () => 1, getPageBase: () => baseFluidDomain(own.m) } }; own = createPlayRig(sig, more);
    if (text) { tcSet({ ...tcFresh(), sig: tcSigOf(own.m), ...tcParse(text) }); print.tc = tcPlanOn(own.m, baseFluidDomain(own.m))?.tc ?? null; assert.ok(print.tc, `${sig} takes ${text}`); }
    const { m, ctrl } = own, tick = (n) => { for (let i = 0; i < n; i++) { own.run(1); now.t += 1 / 60; } };
    /** Play goes on over so many places: when it comes to each of them, and how long after the print is in bloom there. */
    const places = (n) => { const out = []; let end = ctrl.getPlay().legs.end; for (let f = 0; f < 5400 && out.length < n; f++) { tick(1); const { legs: L, over } = ctrl.getPlay(), b = L.bloom - L.list[L.k].time; if (Math.abs(L.end - end) > 1e-9) out.push({ t: now.t, late: TC_PERIOD * (((((now.t - b) / TC_PERIOD + 0.5) % 1) + 1) % 1 - 0.5), isThere: !over }); end = L.end; } return out; };
    bring(m, kindsOf(m).find((x) => x.id === id).p); ctrl.setPath({ rate: 1, dir: ctrl.pathLineTicks()[0] }, true); ctrl.goOn(true); tick(1); places(5); const { legs: L0 } = ctrl.getPlay(), { time, way } = L0.list[L0.k]; tick(Math.round((6 * k + 3) * time));
    const left = L0.end - ctrl.getPlay().done, off = Math.min(...pointsOf(m, 3).filter((c) => c.id === id).map(({ p }) => (m.kind === 'H' ? Math.acosh(Math.max(1, p[2])) : Math.hypot(p[0], p[1])))), isBySame = !text && Math.abs(off - Math.min(left, way - left)) < 0.02;
    const at = now.t, dial = ctrl.pathLineTicks(), was = ctrl.getPlay().legs; ctrl.setPath({ rate: 1, dir: dial[(1 + k) % dial.length] }); tick(1); if (ctrl.getPlay().legs === was || !ctrl.getPlay().legs?.list) continue;
    const what = `${sig}, ${text || 'no time'}, moment ${k}`, isTurned = Number.isNaN(ctrl.getPlay().legs.bloom), next = places(6), told = next.map(({ late }) => late.toFixed(2)); rides++;
    if (!isTurned) for (const { late } of next.slice(isBySame ? 0 : text ? 3 : 1)) assert.ok(Math.abs(late) < 0.08, `${what}: ${told} s beside the bloom`);
    if (isBySame) { assert.ok(next[0].t - at < time + 0.05, `${what}: the next one comes after ${next[0].t - at} s, and a period has ${time}`); first += next[0].isThere; }
  }
  tcClear(); assert.ok(rides > 40 && first > 15, `${rides}, ${first} of them with the way over behind them by then`);
});
