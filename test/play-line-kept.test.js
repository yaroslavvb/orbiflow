// The line that Play goes along stays the one that it is (src/play-set-path.js, goAlong, aimAgain and asChosen; src/play-controller.js, askedHere and lineAsTold): at another pace, in another round chart, by the lit dot pressed again; and a dot that he pressed leads from center to center again once Reload has
// brought the picture home.
//
// Found by the second reader of Wed 30 Dec 2026, after his notes of Sun 27 Dec, 20:27 ("I select the dot to go to the next six center … they both bloom in the center of the screen") and of Tue 8 Dec, 13:35 ("Every time I press play and stop, it starts scrolling in a different direction"). An angle in an
// address means a closed line that lies near the middle. A dot of the dial means a way from center to center, and between two of them its number alone finds no line, or another, in two rides of five on the hyperbolic plane.
//
// The class (principle 0): every hyperbolic surface and wallpaper of the catalogue; each dot that lies on a line, as he presses it (page-pops.js, onAimed), at home and as Play goes, the ways of the list, a swipe, a turn round a point; every pace; the disc and Klein's, the plane and its projective disc; and a view that Orbiflow Mini sends in the middle of a way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, kindsOf, bring, pointsOf } from './support/play-rig.js';
import { precoded } from '../tools/jets-list.mjs';
import { applyView, decode as readModel, parseSignature, makeModel, refreshView, viewToken } from '../src/model.js';
import { ORIGIN, apply, dist } from '../src/hyp.js';
import { lineAt } from '../src/play-keep.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { pathOf, pathTokens } from '../src/play-path.js';
import { wayOf } from '../src/play-told.js';
import { encode, fullLink } from '../mini/viewer/link.js';
import { github, stand } from '../mini/test/kit.js';

const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
/** Some numbers by lot, the same at every run. */
function lot(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
/** The surfaces whose dial may have a dot at any angle. */
const PLANES = [...new Set(precoded())].filter((sig) => { const p = parseSignature(sig); if (!p || p.bad) return false; try { const m = makeModel(p); return (m.kind === 'H' || m.kind === 'E') && !m.st.frieze && !m.st.rosette; } catch { return false; } });
/** A dot of the dial is pressed: the page aims Play, and sets it going (path-dial.js; page-pops.js, onAimed). */
const press = ({ ctrl }, dir) => { ctrl.setPath({ rate: ctrl.getPath().rate, dir }); ctrl.aimAgain(); if (!ctrl.isOn()) ctrl.toggleByHand(); };
const DISC = { euclidGeom: () => null }, along = ({ m, ctrl }) => wayOf(ctrl.getPlay(), m, DISC);
const isSame = (a, b, eps = 1e-6) => !!a && !!b && Math.hypot(...a.map((v, i) => v - b[i])) < eps;
const goes = ({ m, ctrl }) => computePlayDirDeg({ kind: 'go', ...ctrl.getPlay() }, m.kind);
/** The legs of the way that Play goes, or '' where it goes from no place to another. */
const legsOf = ({ ctrl }) => (ctrl.getPlay().legs?.list ?? []).map(({ way, time }) => `${way.toFixed(4)} in ${time.toFixed(2)}`).sort().join(', ');
/** Play goes on over so many places: how far beside the middle the center of its kind comes to each, but for what the picture goes in half a frame. */
function beside(rig, many = 3) {
  const { m, ctrl } = rig, off = ({ p }) => (m.kind === 'H' ? Math.acosh(Math.max(1, p[2])) : Math.hypot(p[0], p[1])), out = []; let { end } = ctrl.getPlay().legs, last = [9, 9];
  for (let f = 0; f < 6000 && out.length < many; f++) {
    rig.run(1); const { legs, kin, v } = ctrl.getPlay(), far = Math.min(9, ...pointsOf(m, 2).filter((c) => c.id === (kin ?? legs.id)).map(off));
    if (legs.end !== end) out.push(Math.max(0, Math.min(far, ...last) - v / 118)); end = legs.end; last = [far, last[0]];
  }
  return out;
}
const told = (list) => `${list.map((d) => d.toFixed(3))} beside the middle`;

test('another pace is no other line: a dot pressed late leads the picture over to its way all the same, on the planes as on the disc, whatever is done to the pace meanwhile', () => {
  // (until this test a plane looked for its line anew by the angle, the picture was led no farther, and the centers went by up to 0.82 beside the middle for good)
  for (const [sig, id] of [['442', 'f0'], ['*632', 'f0'], ['2222', 'f0'], ['333', 'f0'], ['4*2', 'f0'], ['*642', 'k0'], ['3333', 'f0']]) for (const paces of [[4], [1.3, 1.6, 2]]) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; bring(m, kindsOf(m).find((x) => x.id === id).p); ctrl.setPath({ rate: 1, dir: ctrl.pathLineTicks()[0] }, true); ctrl.goOn(true); rig.run(150);
    const dots = ctrl.pathLineTicks(), dir = dots[Math.floor(dots.length / 3)]; press(rig, dir); rig.run(20); assert.ok(ctrl.getPlay().over, `${sig}: it is on its way over`);
    for (const rate of paces) { ctrl.setPath({ rate, dir }); rig.run(5); assert.ok(ctrl.getPlay().over, `${sig}, at ${rate}: and goes on over`); }
    rig.run(180); const far = beside(rig); assert.ok(!ctrl.getPlay().over && ctrl.getPlay().kin === id && far.length === 3 && far.every((d) => d < 1e-3), `${sig}, the dot at ${dir}, at ${paces}: ${told(far)}`);
  }
  // (and backwards it goes back from there, and does not turn about on the way)
  for (const sig of ['*642', '3333', '442']) {
    const rig = createPlayRig(sig), { ctrl } = rig; ctrl.setPath({ rate: 1, dir: ctrl.pathLineTicks()[0] }, true); ctrl.goOn(true); rig.run(150); const dots = ctrl.pathLineTicks(), dir = dots[Math.floor(dots.length / 3)]; press(rig, dir); rig.run(20); assert.ok(ctrl.getPlay().over, `${sig}: it is on its way over`);
    ctrl.setPath({ rate: -1, dir }); rig.run(1); const back = goes(rig); rig.run(90); assert.ok(!ctrl.getPlay().over && apart(goes(rig), back) < 0.01, `${sig}, backwards: it went at ${back}, and goes at ${goes(rig)}`);
  }
});

test('a way of some periods has as many beats, and the picture is led to the one from which it has the least to go: the centers come through the middle all the same', () => {
  // (∗552 has ways of 16 units, gone along in twelve seconds. By the first beat alone a dot pressed half way threw the picture on by up to 12 units in three seconds, 46 px from one picture to the next)
  const make = () => { const rig = createPlayRig('*552'); bring(rig.m, kindsOf(rig.m).find((x) => x.id === 'k0').p); return rig; }, dots = make().ctrl.pathLineTicks(); let rides = 0;
  const startOn = (dir) => { const rig = make(); rig.ctrl.setPath({ rate: 1, dir }, true); rig.ctrl.goOn(true); return rig; }, timeOf = (dir) => startOn(dir).ctrl.getPlay().legs?.list?.[0].time ?? 0, long = dots.filter((dir) => timeOf(dir) > 6).slice(0, 3); assert.equal(long.length, 3);
  for (const dir of long) for (const other of dots.filter((_, i) => i % 3 === 0)) {
    const rig = startOn(dir), { ctrl } = rig; rig.run(Math.round(0.45 * 60 * timeOf(dir))); const dot = ctrl.pathLineTicks().reduce((best, d) => (apart(d, other) < apart(best, other) ? d : best)); if (dot === ctrl.getPath().dir) continue;
    press(rig, dot); rig.run(1); const { over, legs } = ctrl.getPlay(); if (!over || !legs?.list) continue; const what = `${dir} and then ${dot}`; assert.ok(Math.abs(over.along) < 4, `${what}: ${over.along} units to go along the way`);
    const seen = beside(rig, 2); assert.ok(seen[1] < 1e-3, `${what}: ${told(seen)}`); rides++;
  }
  assert.ok(rides > 8, `${rides} rides`);
});

test('where the centers lie far apart the picture goes over no faster than it need, and comes there as smoothly: pressed half way between two of them, on 3333 and 2345 at speeds 2 and 4', () => {
  // (the farthest that it goes from one picture to the next, px. The way along the new line went on as fast while that lay two units aside, where the middle goes by nearly four times as much: 72, 121, 115 and 114. Play itself goes by 8 and 16 to 19)
  for (const [sig, first, frames, dir, rate, most] of [['3333', 15, 120, 317, 2, 54], ['3333', 15, 155, 317, 4, 82], ['3333', 75, 64, 131, 4, 82], ['2345', 285, 224, 25, 4, 92]]) {
    const rig = createPlayRig(sig), { ctrl } = rig; press(rig, first); ctrl.setPath({ rate, dir: first }); rig.run(frames); press(rig, dir); const what = `${sig}, ${dir} after ${first} at speed ${rate}`, goes = []; rig.run(1); assert.ok(ctrl.getPlay().over, `${what}: it is on its way over`);
    for (let f = 0; f < 190 && ctrl.getPlay().over; f++) { rig.run(1); const y = apply(ctrl.getPlay().lastS, ORIGIN), far = dist(ORIGIN, y) * rig.paintView().originScale, a = Math.atan2(y[1], y[0]); goes.push([far * Math.cos(a), far * Math.sin(a)]); }
    const fastest = Math.max(...goes.map((v) => Math.hypot(...v))), jolt = Math.max(...goes.slice(1).map((v, i) => Math.hypot(v[0] - goes[i][0], v[1] - goes[i][1]))); assert.ok(!ctrl.getPlay().over && fastest < most && jolt < 6, `${what}: ${fastest.toFixed(1)} px in a picture, and ${jolt.toFixed(1)} from the one before`);
    const far = beside(rig); assert.ok(far.every((d) => d < 1e-3), `${what}: ${told(far)}`);
  }
});

test('nor after a hand: Play goes on the way of a swipe over a plane, along a line that a hand has carried aside and round the very point that it went round, at any other pace', () => {
  let rides = 0;
  // (442, swiped to 62 degrees, turned to 45 at speed 2 and the dial still had 62)
  for (const sig of ['442', '2222', '*632', 'o', 'xx']) for (const at of [20, 62, 137, 251]) for (const rate of [2, 0.5, 8]) {
    const rig = createPlayRig(sig), { ctrl } = rig; ctrl.setPath({ rate: 1, dir: 0 }, true); ctrl.goOn(true); rig.run(40); const a = (at * Math.PI) / 180; rig.flick([Math.cos(a), Math.sin(a)]); rig.run(40);
    ctrl.setPath({ rate, dir: ctrl.getPath().dir }); rig.run(3); assert.ok(apart(goes(rig), at) < 0.01 && apart(ctrl.getPath().dir, at) < 0.51, `${sig}, swiped to ${at}, at ${rate}: it goes at ${goes(rig)}`); rides++;
  }
  const roll = lot(3);
  for (const sig of ['*642', '3333', '732', '23i', '442', '*632', '22x']) for (const id of createPlayRig(sig).ctrl.pathWays().map((w) => w.id).filter((w) => /^(orbit|mirror|glide|horo)/.test(w))) {
    const rig = createPlayRig(sig), { ctrl } = rig; ctrl.setPath({ rate: 1, dir: id }, true); ctrl.goOn(true); rig.run(40); rig.drag({ turn: 0.5 * roll(), far: 0.4 + 0.5 * roll(), way: 6 * roll() }); rig.run(30); const was = along(rig);
    ctrl.setPath({ rate: 3, dir: id }); rig.run(2); assert.ok(isSame(along(rig), was, 1e-5), `${sig}, ${id}: ${along(rig)}, and it went ${was}`); rides++;
  }
  assert.ok(rides > 85, `${rides} rides`);
});

test('a dot that he pressed leads from center to center after Reload too: each of the dial\'s at home, over the catalogue, goes by the same legs from there; at rest the dot that is lit says so', () => {
  // (by its number alone, as an address has it, 400 of the 904 went straight on by the pixels, where 198 lead to no center however they are pressed)
  const seen = { dots: 0, inStep: 0, atRest: 0 };
  for (const sig of PLANES) for (const [i, dir] of createPlayRig(sig).ctrl.pathLineTicks().entries()) {
    if (i % 5 !== sig.length % 5) continue;
    const rig = createPlayRig(sig), { ctrl } = rig; press(rig, dir); rig.run(1); const first = legsOf(rig); rig.run(240); seen.dots++;
    if (i % 2) rig.drag({ turn: 0.6, far: 0.2, way: 2 });
    rig.goHome(); rig.run(1); assert.equal(legsOf(rig), first, `${sig}, the dot at ${dir}: after Reload`); if (first) seen.inStep++;
    // (with Play off: Reload, the card, and then Play's key)
    if (i % 2 || !first) continue;
    ctrl.stopPlay(); rig.goHome(); const { tickPoints, lit } = ctrl.pathDial(), dot = tickPoints.find(({ deg }) => deg === (lit ?? dir)); ctrl.toggleByHand(); rig.run(1); const q = ctrl.getPlay();
    const at = computePlayDirDeg({ kind: 'go', ...q, ...(q.over?.to && { F: q.over.to, Fi: undefined }) }, rig.m.kind); assert.ok(legsOf(rig) === first && dot && apart(dot.angle, at) < 0.6, `${sig}, the dot at ${dir}, set going from rest: ${JSON.stringify(dot)} was lit, and it goes at ${at}`); seen.atRest++;
  }
  assert.ok(seen.dots > 140 && seen.inStep > 100 && seen.atRest > 50, JSON.stringify(seen));
});

test('a hand that has moved the picture after Reload has it there: Play sets out by the angle alone, and is led nowhere; and an address goes where it went', () => {
  for (const [sig, dir] of [['237', 200], ['442', 45], ['3333', 105]]) {
    const rig = createPlayRig(sig), { ctrl } = rig; press(rig, dir); rig.run(60); ctrl.stopPlay(); rig.goHome(); rig.drag({ far: 0.3, way: 1 }); ctrl.toggleByHand(); assert.equal(ctrl.getPlay().over, null, `${sig} ${dir}: after a hand`);
    const other = createPlayRig(sig); other.ctrl.setPath({ rate: 1, dir }, true); other.ctrl.goOn(true); other.run(60); other.goHome(); assert.equal(other.ctrl.getPlay().over, null, `${sig} ${dir}: by an address, and Reload`);
  }
});

test('the dot that is lit is no dead press: on a page that an address opened, at rest and as Play goes, it leads from center to center as it does pressed for the first time', () => {
  const seen = { rides: 0, straight: 0 }, roll = lot(7), isH = ({ m }) => m.kind === 'H';
  for (const [sig, id] of [['*642', 'k0'], ['3333', 'f0'], ['732', 'f0'], ['*237', 'k2'], ['*542', 'k0'], ['442', 'f0'], ['2222', 'f0'], ['*632', 'f0'], ['333', 'f0']]) for (const isOn of [false, true]) for (let n = 0; n < 3; n++) {
    // (the middle stands beside a center, by less than to any other)
    const make = (seed) => { const rig = createPlayRig(sig); bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); rig.drag({ far: 0.12 + 0.1 * n, way: seed }); return rig; }, way = 6 * roll(), a = make(way), b = make(way), dots = b.ctrl.pathLineTicks(), dir = dots[Math.floor(dots.length * roll())];
    a.ctrl.setPath({ rate: 1, dir }, true);
    // (as Play goes by the number alone it may be on a way from center to center of another kind, which the dial is about then)
    if (isOn) { a.ctrl.goOn(true); a.run(20); if (isH(a) && a.ctrl.getPlay().len > 0) continue; }
    // (and the picture may have come so far by then that the dot is none of the center's that is nearest)
    const { tickPoints, lit } = a.ctrl.pathDial(), dot = tickPoints.find(({ deg }) => deg === (lit ?? dir)); if (!dot?.line) continue;
    press(a, dir); a.run(1); press(b, dir); b.run(1); const what = `${sig}, ${dir}, ${isOn ? 'as Play goes' : 'at rest'}, ${n}`; if (!legsOf(b)) continue;
    if (isOn) { assert.ok(legsOf(a), `${what}: it goes from one center to the next`); if (isH(a)) seen.straight++; } else assert.equal(legsOf(a), legsOf(b), what); seen.rides++;
    a.run(190); if (!a.ctrl.getPlay().kin) continue; const far = beside(a); assert.ok(far.length === 3 && far.every((d) => d < 1e-3), `${what}: ${told(far)}`);
  }
  assert.ok(seen.rides > 33 && seen.straight > 3, JSON.stringify(seen));
});

/** The dot that is lit, as the card has it (path-dial.js, reading). */
const litOf = ({ ctrl }) => { const { ticks, tickPoints, lit } = ctrl.pathDial(), { dir } = ctrl.getPath(), at = lit ?? ticks.reduce((best, x) => (apart(x, dir) < apart(best, dir) ? x : best)); return tickPoints.find(({ deg }) => deg === at); };

test('a dot that is pressed while the picture still runs on from a flick stills it, as any start of Play does, and is taken from there, not the way of the flick: on the planes, on a ball and on the disc', () => {
  // (on the planes and on a ball Play turned into the way of the flick, and the pressed dot was let go of; on the disc the picture ran on from the line, and the centers went by up to two units beside the middle)
  for (const [sig, id] of [['442', 'f0'], ['*632', 'f0'], ['2222', 'f0'], ['*532', 'f0'], ['432', 'f0'], ['*642', 'k0'], ['3333', 'f0'], ['732', 'f0'], ['2*i', null]]) for (const at of [40, 160, 290]) {
    const flips = [], rig = createPlayRig(sig, { deps: { onPlayDirFlip: (d) => flips.push(d) } }), { m, ctrl } = rig; if (id) bring(m, kindsOf(m).find((x) => x.id === id).p); ctrl.setPath({ rate: 1, dir: ctrl.pathLineTicks()[0] }, true); ctrl.goOn(true); rig.run(60); const a = (at * Math.PI) / 180; rig.flick([Math.cos(a), Math.sin(a)], false);
    const dots = ctrl.pathLineTicks().filter((d) => d !== ctrl.getPath().dir), dir = dots[at % dots.length], what = `${sig}, flicked to ${at}, the dot at ${dir}`; press(rig, dir); rig.rest(0.5); assert.equal(ctrl.getPath().dir, dir, `${what}: as it is pressed`);
    rig.run(230); assert.ok(ctrl.getPath().dir === dir && !ctrl.getPlay().steered && apart(goes(rig), litOf(rig).angle) < 0.8, `${what}: it goes at ${goes(rig)}, and the path has ${ctrl.getPath().dir}`);
    if (m.kind !== 'S' && id) { const far = beside(rig); assert.ok(far.length === 3 && far.every((d) => d < 1e-3), `${what}: ${told(far)}`); }
    assert.deepEqual(flips, [], `${what}: and the page counts no way that Play did not take from the hand`);
  }
});

test('and while a hand holds the picture it waits for that: from where the hand leaves it, it is led over to the way of the dot', () => {
  for (const sig of ['442', '*632', '2222', '333']) for (const at of [40, 160, 290]) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; bring(m, kindsOf(m).find((x) => x.id === 'f0').p); ctrl.setPath({ rate: 1, dir: ctrl.pathLineTicks()[0] }, true); ctrl.goOn(true); rig.run(60); const dots = ctrl.pathLineTicks().filter((d) => d !== ctrl.getPath().dir), dir = dots[at % dots.length];
    rig.drag({ far: 0.4, way: at, meanwhile: () => press(rig, dir) }); const { over, t } = ctrl.getPlay(); assert.ok(Math.abs(over.aside[0] * t[0] + over.aside[1] * t[1]) < 0.1, `${sig}, the dot at ${dir}: it goes over the shortest way, ${over.aside}`); rig.run(230); const far = beside(rig); assert.ok(ctrl.getPath().dir === dir && far.length === 3 && far.every((d) => d < 1e-3), `${sig}, the dot at ${dir}: ${told(far)}`);
  }
});

test('a hand that comes as the picture is led over to a dot has it where it is, and the number goes with the way that Play goes then: so the dot that was pressed is no dead press', () => {
  // (the number stayed, up to 17 degrees beside the way, and by it a press on that very dot was one on the lit one)
  let turned = 0;
  for (const sig of ['*22222', '3333', '*642', '732', '*542', '2223', '3ii']) for (const [i, j] of [[0, 3], [1, 4], [2, 5]]) {
    const rig = createPlayRig(sig), { ctrl } = rig, dots = ctrl.pathLineTicks(); ctrl.setPath({ rate: 1, dir: dots[i % dots.length] }, true); ctrl.goOn(true); rig.run(170); const now = ctrl.pathLineTicks().filter((d) => d !== ctrl.getPath().dir); if (!now.length) continue;
    const dir = now[(5 * j) % now.length]; press(rig, dir); rig.run(35); if (!ctrl.getPlay().over) continue; rig.drag({ turn: 0.15, far: 0.1, way: 2 }); rig.run(60); if (ctrl.getPlay().over || ctrl.getPlay().resync || ctrl.getPlay().blend) continue;
    const at = goes(rig), what = `${sig}, the dot at ${dir}`; assert.ok(apart(ctrl.getPath().dir, at) < 0.8 && apart(litOf(rig).angle, at) < 0.8, `${what}: it goes at ${at}, the path has ${ctrl.getPath().dir}, and ${JSON.stringify(litOf(rig))} is lit`); if (apart(at, dir) > 2) turned++;
  }
  assert.ok(turned > 5, `${turned} of them were turned aside`);
});

test('near a cusp or a funnel Play keeps clear of that, along another line than the number stands for: then the number goes with it, however he set it going', () => {
  // (it stayed, up to 150 degrees beside the way, and so an address said another one; the views are some that a hand had left there)
  const seen = { rides: 0, other: 0, bent: 0 };
  for (const [sig, v, dir] of [['*23i', '0_-1.09399303_1.3909624476_1.205231145', 285], ['*23i', '0_-1.2638831991_1.8863958862_1.1177287644', 352], ['23i', '0_1.7591370144_1.7213507454_-1.2591532188', 180], ['23i', '0_1.6543009784_1.9010503016_1.3240618953', 108], ['2ii', '0_-0.7056049066_2.2000202892_1.2062860528', 314],
    ['26i', '0_2.4444201581_1.9742934332_0.9661790859', 0], ['24i', '0_-1.4409029757_2.0573743181_1.237433372', 195], ['oi', '0_-0.8822752137_3.2639405016_-1.5722210636', 270],
    ['ff', '0_-2.0021728812_1.9664776709_2.342472226', 270], ['22f', '0_-0.4344793781_1.7957498155_0.8236177327', 270], ['22f', '0_-0.2919175919_2.1114759183_-1.1404522502', 0], ['fff', '0_-2.6107240541_2.7999037805_2.6355718802', 180], ['23f', '0_-0.2855971556_2.2136783455_0.7606047698', 45]]) for (const how of ['by an address', 'by a press at rest', 'as Play goes']) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; applyView(m, v);
    if (how === 'by an address') { ctrl.setPath({ rate: 1, dir }, true); ctrl.goOn(true); } else { if (how === 'as Play goes') { ctrl.setPath({ rate: 1, dir: (dir + 90) % 360 }, true); ctrl.goOn(true); rig.run(1); } press(rig, dir); }
    let bent = false; for (let i = 0; i < 60; i++) { rig.run(1); if (ctrl.getPlay()?.blend) bent = true; } const q = ctrl.getPlay(); if (!q || q.over || q.resync || q.blend) continue;
    const at = goes(rig), now = ctrl.getPath().dir; assert.ok(apart(at, now) < 1.6, `${sig} from ${v}, ${dir} ${how}: it goes at ${at}, and the path has ${now}`); seen.rides++; if (apart(at, dir) > 5) { seen.other++; if (bent) seen.bent++; }
  }
  assert.ok(seen.rides > 34 && seen.other > 28 && seen.bent > 3, JSON.stringify(seen));
});

test('a line that lies farther aside than a hand may carry it, as where Play keeps clear of a cusp, has no beat: Play goes along it as fast once it is stopped and set going, in another chart, and by its own address', () => {
  // (it went by its legs then, and the middle of the picture as many times faster as the line lies aside: 3.5 times on o∞∞)
  const paceOf = (rig) => { rig.run(40); const q = rig.ctrl.getPlay(); return { px: dist(ORIGIN, apply(q.lastS, ORIGIN)) * rig.paintView().originScale, aside: lineAt(q.F, q.Fi).d }; };
  for (const [sig, dir, frames, ...hands] of [['oii', 180, 134, { turn: 0.29, far: 0.73, way: 5.31 }, { turn: -0.31, far: 0.41, way: 2.83 }], ['oi', 270, 109, { turn: 0.16, far: 0.18, way: 5.83 }, { turn: 0.05, far: 0.25, way: 0.48 }], ['*23i', 180, 186, { turn: -0.29, far: 0.03, way: 5.55 }, { turn: 0.37, far: 1.02, way: 1.03 }]]) {
    const make = () => { const rig = createPlayRig(sig); press(rig, dir); rig.run(frames); for (const hand of hands) { rig.drag(hand); rig.run(130); } return rig; }, rig = make(), { px, aside } = paceOf(rig); assert.ok(aside >= 1, `${sig}: ${aside} aside`);
    const again = make(), chart = make(), words = new URLSearchParams(pathTokens(rig.ctrl.pathTold()).join('&')), link = createPlayRig(sig); again.ctrl.stopPlay(); again.ctrl.toggleByHand(); chart.take('klein'); applyView(link.m, viewToken(rig.m)); link.ctrl.setPath(pathOf((w) => words.get(w)), true); link.ctrl.goOn(true);
    for (const [what, other] of [['stopped and set going', again], ['in the Klein disc', chart], ['by its address', link]]) { const is = paceOf(other); assert.ok(Math.abs(is.px / px - 1) < 0.1, `${sig}, ${what}: ${is.px.toFixed(1)} px in a picture, and it went by ${px.toFixed(1)}`); }
    // (the dot that is lit leads it back to the middle, at rest as well, and there it is in step)
    if (sig === '*23i') for (const isOn of [true, false]) { const back = make(), { ctrl } = back; if (!isOn) ctrl.stopPlay(); ctrl.aimAgain(); if (!isOn) ctrl.toggleByHand(); back.run(250); const q = ctrl.getPlay(); assert.ok(!q.over && lineAt(q.F, q.Fi).d < 1e-3 && legsOf(back), `${sig}, the lit dot pressed ${isOn ? 'as it goes' : 'at rest'}: ${lineAt(q.F, q.Fi).d} aside, ${legsOf(back) || 'out of step'}`); }
  }
});

test('a line that closes nowhere, and comes ever nearer to one that does, is itself in an address: Play goes on straight', () => {
  const rig = createPlayRig('*642'), { m, ctrl } = rig; let told = 0; ctrl.setPath({ rate: 4, dir: 135 }, true); ctrl.goOn(true); rig.run(60);
  for (let k = 0; k < 8; k++) {
    rig.run(23); const words = pathTokens(ctrl.pathTold()), get = (w) => new URLSearchParams(words.join('&')).get(w), other = createPlayRig('*642'); applyView(other.m, viewToken(m)); other.ctrl.setPath(pathOf(get), true); other.ctrl.goOn(true); if (get('way')) told++;
    assert.ok(isSame(along(other), along(rig), 1e-5) && !(other.ctrl.getPlay().len > 0), `opened at ${words.join('&')}: ${along(other)}, ${other.ctrl.getPlay().len} long, and it went ${along(rig)}`);
  }
  assert.ok(told > 3, `${told} of them say the way`);
});

test('in another round chart and back Play goes on along the very line, whatever it is: a dot\'s, the page\'s own, one of the list, and after a hand and a swipe', () => {
  // (of the rides from center to center on the hyperbolic plane two in five went straight on after a look at Klein's disc)
  const roll = lot(11), seen = { rides: 0, legs: 0 };
  for (const sig of [...PLANES.filter((_, i) => i % 2 === 0), '*642', '732', '3333']) for (const by of ['dot', 'own', 'name', 'swipe', 'drag']) {
    const rig = createPlayRig(sig), { m, ctrl } = rig, isH = m.kind === 'H', ways = by === 'own' ? [null] : by === 'name' ? ctrl.pathWays().map((w) => w.id) : ctrl.pathLineTicks(), dir = ways[Math.floor(ways.length * roll())]; if (dir === undefined) continue;
    if (by === 'dot') press(rig, dir); else { ctrl.setPath({ rate: 1, dir }, true); ctrl.goOn(true); } rig.run(200 + Math.floor(300 * roll()));
    if (by === 'swipe') { const a = 6 * roll(); rig.flick([Math.cos(a), Math.sin(a)]); rig.run(60); } else if (by === 'drag') { rig.drag({ turn: roll(), far: 0.3, way: 6 * roll() }); rig.run(60); }
    if (!ctrl.getPlay() || ctrl.getPlay().resync || ctrl.getPlay().blend) continue;
    const was = along(rig), legs = ctrl.getPlay().kin ? legsOf(rig) : '', what = `${sig}, ${by} ${dir ?? ''}`; if (!was) continue; seen.rides++; if (legs) seen.legs++;
    for (const chart of isH ? ['klein', 'log', 'disc'] : ['proj', 'plane']) { assert.equal(rig.take(chart), true); rig.run(20); assert.ok(isSame(along(rig), was), `${what}, on the ${chart}: ${along(rig)}, and it went ${was}`); if (legs) assert.equal(legsOf(rig), legs, `${what}, on the ${chart}`); }
  }
  assert.ok(seen.rides > 200 && seen.legs > 25, JSON.stringify(seen));
});

test('Orbiflow Mini goes from center to center, and in the middle of such a way the full app goes on along the very line, in step', () => {
  // (typed, Tue 29 Dec 2026, 07:14: "match full and mini". Mini's word, `way`, stood beside the angle, and the angle alone went straight on in every second of these)
  let rides = 0;
  for (const sig of ['*642', '642', '732', '*542', '433', '2223', '*2223', '442', '*632', '2222', '333']) {
    const home = createPlayRig(sig); bring(home.m, kindsOf(home.m)[0].p); const at = viewToken(home.m), ways = stand(`#k=${sig}&v=${at}`).play.ways();
    for (const { angle } of ways.filter((_, i) => i % 3 === 0).slice(0, 3)) for (const n of [40, 130, 300]) {
      const { state, eye, step, play } = stand(`#k=${sig}&v=${at}&dir=${angle}&play=1`); step(n); assert.ok(state.path.frame, `${sig} ${angle}: Mini goes along a way of its dial`);
      const said = new URLSearchParams(new URL(fullLink({ ...state, dir: play.dirNow(), way: play.wayNow() }, eye.pose(), new URL(github))).hash.slice(1)), way = said.get('way').split('_').map(Number);
      const rig = createPlayRig(new URLSearchParams(encode(state).slice(1)).get('k')), { root, view } = readModel(said).st; Object.assign(rig.m.st, { root, view: view.slice() }); refreshView(rig.m);
      rig.ctrl.setPath(pathOf((k) => said.get(k)), true); assert.equal(rig.ctrl.goOn(true), true); rig.run(1);
      assert.ok(isSame(along(rig), way, 1e-4) && legsOf(rig), `${sig} ${angle}, ${n} pictures on: ${along(rig)}, and there it goes ${way}; ${legsOf(rig)}`); rides++;
    }
  }
  assert.ok(rides > 80, `${rides} rides`);
});
