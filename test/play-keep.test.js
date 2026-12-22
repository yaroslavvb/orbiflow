// His note of Mon 7 Dec 2026, 19:46, at ∗237 in the disc with Play on: "the thing was rotating, but I just zoomed in,
// zoomed out, and then changed directions. That was unexpected." Under a hand a slide that goes on stays on its line
// (src/play-keep.js; the controller's ride, handOnPlay and the choice it makes once the hand has let go).
import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { ORIGIN, mul, inv, tx, rot, tidy, dist, apply } from '../src/hyp.js';
import { KEEP, tooFar, lineAt, refoot, flowAt, reversed, snapTo, inSenseOf } from '../src/play-keep.js';
import { makeModel, parseSignature, shift, setLen, settle, encode } from '../src/model.js';
import { WEAVE } from '../src/page-scene.js';
import { looseWeave } from '../src/page-weave.js';
import { createPlayController } from '../src/play-controller.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const ty = (d) => mul(rot(Math.PI / 2), mul(tx(d), rot(-Math.PI / 2)));     // (a slide of the plane by d, upward)
const ang = (v) => Math.atan2(v[1], v[0]);
/** The angle between two ways on the screen, in degrees, 0 to 180. */
const apart = (a, b) => { const d = Math.abs(ang(a) - ang(b)) % (2 * Math.PI); return (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI; };
/** Is G the same line as F in the same sense: F⁻¹ G a slide along the frame's own line? */
const sameLine = (F, G, eps = 1e-7) => {
  const D = mul(inv(F), G);
  return D[0] > 0 && near(D[4], 1, eps) && near(D[1], 0, eps) && near(D[3], 0, eps) && near(D[5], 0, eps) && near(D[7], 0, eps);
};

test('where the middle stands by a line: how far from it, and how far along it the foot is', () => {
  let at = lineAt(tx(0));
  assert.ok(near(at.s, 0, 0) && near(at.d, 0, 0), JSON.stringify(at));
  // (the line y = 0 lifted by 0.7: the middle is 0.7 from it, its foot the frame's own point)
  at = lineAt(ty(0.7));
  assert.ok(near(at.d, 0.7) && near(at.s, 0), JSON.stringify(at));
  // (the same line, named from a point 1.3 further along it: the foot is 1.3 back)
  at = lineAt(mul(ty(0.7), tx(1.3)));
  assert.ok(near(at.d, 0.7) && near(at.s, -1.3), JSON.stringify(at));
  // (whichever side of the line the middle is on, the distance is counted the same)
  assert.ok(near(lineAt(ty(-0.7)).d, 0.7));
});

test('a line named from the foot of the middle is the same line in the same sense, and its point is the nearest to the middle', () => {
  for (const F of [mul(ty(0.7), tx(1.3)), mul(rot(0.9), mul(ty(-0.4), tx(-2.1))), tx(0.6)]) {
    const r = refoot(F);
    assert.ok(r && sameLine(F, r.F), 'the same line, the same way');
    const foot = [r.F[2], r.F[5], r.F[8]];
    assert.ok(near(dist(ORIGIN, foot), r.d, 1e-9), `its point is ${r.d} from the middle, as the line is`);
    // (the step of the slide is the same motion, whichever point of the line names it)
    const a = mul(F, mul(tx(0.3), inv(F))), b = mul(r.F, mul(tx(0.3), r.Fi));
    assert.ok(a.every((v, i) => near(v, b[i], 1e-9)));
  }
  // (how far the middle is from the line is told too)
  assert.ok(near(refoot(mul(ty(0.6), tx(2))).d, 0.6));
  assert.equal(refoot([1, 0, 0, 0, NaN, 0, 0, 0, 1]), null);
  assert.equal(refoot(null), null);
  // (a frame whose own point is 40 off along the line: its numbers no longer tell where the foot is)
  assert.equal(refoot(tx(40)), null);
});

test('which way the middle goes: along the line, as fast as cosh of its distance from it, and the other way on the line turned about', () => {
  assert.deepEqual(flowAt(tx(0)).map((v) => +v.toFixed(12)), [1, 0]);
  for (const F of [ty(0.7), mul(rot(0.9), mul(ty(-0.4), tx(-2.1))), mul(rot(-2), ty(1.5))]) {
    const v = flowAt(F), d = lineAt(F).d;
    assert.ok(near(Math.hypot(v[0], v[1]), Math.cosh(d), 1e-9), `speed ${Math.hypot(v[0], v[1])} for a line ${d} away`);
    // (against the step itself: where a small step takes the middle)
    const e = 1e-6, p = apply(mul(F, mul(tx(e), inv(F))), ORIGIN);
    assert.ok(near(p[0] / e, v[0], 1e-5) && near(p[1] / e, v[1], 1e-5), `${[p[0] / e, p[1] / e]} against ${v}`);
    const r = reversed(F), w = flowAt(r.F, r.Fi);
    assert.ok(near(w[0], -v[0], 1e-12) && near(w[1], -v[1], 1e-12), 'turned about, the other way');
    assert.ok(r.Fi.every((x, i) => near(x, inv(r.F)[i], 1e-12)), 'and its inverse is the inverse');
    const rr = reversed(r.F, r.Fi);
    assert.ok(rr.F.every((x, i) => near(x, F[i], 1e-12)), 'turned about twice: as it was');
  }
});

test('too far for a slide to stay on: beyond the bound, unless the line was as far before the hand; what is no number is too far', () => {
  assert.ok(KEEP.far > 0.5 && KEEP.far < 2 && KEEP.more > 0 && KEEP.more < KEEP.far);
  assert.equal(tooFar(0), false);
  assert.equal(tooFar(KEEP.far), false);
  assert.equal(tooFar(KEEP.far + 1e-9), true);
  assert.equal(tooFar(1.7, 1.5), false);
  assert.equal(tooFar(1.5 + KEEP.more + 1e-9, 1.5), true);
  assert.equal(tooFar(KEEP.far + 0.1, -3), true);
  assert.equal(tooFar(NaN), true);
  assert.equal(tooFar(-Infinity), true);
  assert.equal(tooFar(Infinity, Infinity), true);
  assert.equal(tooFar(0.4, 0, { far: 0.3, more: 0.05 }), true);
  // (a distance before the hand that is no number counts as none)
  assert.equal(tooFar(0.5, NaN), false);
  assert.equal(tooFar(KEEP.far + 0.01, NaN), true);
  assert.equal(tooFar(5, Infinity), true);
});

test('a line chosen anew goes the way the picture was going: turned about only if it would send the middle back', () => {
  const old = mul(rot(0.4), ty(0.3));                                       // (going right and a little up)
  const same = { F: mul(rot(0.9), ty(-0.2)), len: 2 }, back = { F: mul(rot(0.9 + Math.PI), ty(0.2)), len: 2 };
  same.Fi = inv(same.F); back.Fi = inv(back.F);
  assert.equal(inSenseOf(same, old), same, 'one that goes the same way is taken as it is');
  const was = back.F.slice();
  const t = inSenseOf(back, old);
  assert.notEqual(t, back);
  assert.ok(back.F.every((v, i) => v === was[i]), 'the line given is not changed');
  assert.equal(t.len, 2);
  const a = flowAt(old), b = flowAt(t.F, t.Fi);
  assert.ok(a[0] * b[0] + a[1] * b[1] > 0, 'turned about, it goes the way the picture went');
  assert.ok(sameLine(reversed(back.F).F, t.F), 'and it is the same line, the other way');
  assert.ok(t.Fi.every((x, i) => near(x, inv(t.F)[i], 1e-12)));
  // (at a right angle to the old way, to the last digit: as it is)
  const across = { F: [0, -1, 0, 1, 0, 0, 0, 0, 1] }, level = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  assert.deepEqual([flowAt(across.F), flowAt(level)], [[0, 1], [1, 0]]);
  assert.equal(inSenseOf(across, level), across);
  // (nothing to go by: as it is)
  assert.equal(inSenseOf(back, null), back);
  assert.equal(inSenseOf(null, old), null);
  const flat = { t: [1, 0], len: 1 };
  assert.equal(inSenseOf(flat, old), flat);
});

test('a carried line is held to the pattern\'s own: the nearest of the lines given, in the carried line\'s sense, and none if none is near', () => {
  const nOf = (F) => [F[1], F[4], F[7]];
  const A = mul(rot(0.9), mul(ty(-0.4), tx(-2.1))), A0 = refoot(A).F, B = mul(rot(-0.3), ty(0.2));
  const lines = [{ n: nOf(B) }, { n: nOf(A).map((v) => -v) }];              // (the second is A's line, its normal the other way)
  // (A's line as a long slide left it: known a thousandth of a turn wrong)
  const worn = tidy(mul(A0, rot(1e-3)));
  const r = snapTo(worn, lines);
  assert.ok(r && sameLine(A0, r.F, 1e-9), 'the line itself, the same way');
  assert.ok(r.off > 5e-4 && r.off < 2e-3, `the two were ${r.off} apart`);
  assert.ok(near(lineAt(r.F).s, 0, 1e-9) && near(r.d, 0.4, 1e-9) && near(lineAt(r.F).d, 0.4, 1e-9), 'from the foot of the middle on it');
  assert.ok(r.Fi.every((x, i) => near(x, inv(r.F)[i], 1e-12)));
  // (the other way along it: held in that sense)
  const rb = snapTo(reversed(worn).F, lines);
  assert.ok(rb && sameLine(reversed(A0).F, rb.F, 1e-9));
  // (a line that is none of them)
  assert.equal(snapTo(mul(rot(0.5), ty(0.1)), lines), null);
  // (two near: the nearer, whichever comes first)
  const A2 = tidy(mul(A0, rot(8e-3)));
  for (const two of [[{ n: nOf(A2) }, { n: nOf(A0) }], [{ n: nOf(A0) }, { n: nOf(A2) }]]) assert.ok(sameLine(A0, snapTo(worn, two).F, 1e-9));
  // (no further off than KEEP.snap)
  assert.ok(KEEP.snap > 0.005 && KEEP.snap < 0.05);
  const far = tidy(mul(A0, rot(0.05)));
  assert.equal(snapTo(far, [{ n: nOf(A0) }]), null);
  assert.ok(sameLine(A0, snapTo(far, [{ n: nOf(A0) }], { ...KEEP, snap: 0.2 }).F, 1e-9));
  assert.equal(snapTo(null, lines), null);
  assert.equal(snapTo(A, null), null);
  assert.equal(snapTo(A, []), null);
});

test('a line carried by a motion of the picture is the picture\'s line where it now lies', () => {
  const F = mul(rot(0.9), mul(ty(-0.4), tx(-2.1)));
  for (const P of [ty(0.5), mul(rot(1.1), tx(0.8)), mul(tx(-1.4), rot(-0.3))]) {
    const G = tidy(mul(P, F));
    // (the middle is as far from the carried line as the point that came to the middle was from the line)
    const from = apply(inv(P), ORIGIN), inF = apply(inv(F), from);
    assert.ok(near(lineAt(G).d, Math.asinh(Math.abs(inF[1])), 1e-9));
    // (and the carried slide is the slide, carried: P S P⁻¹)
    const S = mul(F, mul(tx(0.2), inv(F))), T = mul(G, mul(tx(0.2), inv(G))), PSP = mul(P, mul(S, inv(P)));
    assert.ok(T.every((v, i) => near(v, PSP[i], 1e-9)));
  }
});

// ---- the controller: a slide that goes on, and a hand ----

function rig(sig, o = {}) {
  const m = makeModel(parseSignature(sig));
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1], hand = false, chartKind = o.chartKind || 'disc';
  const made = [];
  let ctrl = null;
  // (as page.js makes a step: the picture goes by S, and Play is told of it)
  const moveStep = (step) => { gone = tidy(mul(step.S, gone)); if (o.real) shift(m, step.S); made.push(step.S); ctrl.ride(step.S); };
  ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => chartKind, getGone: () => gone }),
    getSphereChart: () => 'globe',
    getWeave: () => (o.weave ? o.weave(m) : null), getWeaveOpts: () => (o.lines ? WEAVE : { W0: 0.055 }), isFluidy: () => false,
    isRosette: () => false, isFrieze: () => false, activeEuclidChart: () => 'plane',
    isShown2: () => true, isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; }, resetHome: () => {},
    getSkipLog: () => null, getGoBtn: () => null, orderAt: () => 0, playable: () => null,
    moveStep, movePattern: () => {}, turnPattern: () => {}, fenceFlat: () => false, settleAll: () => {}, panePush: () => {},
    refreshPreview: () => {}, fluidMarkDirty: () => {}, markDirty2: () => {}, request: () => {}, address: () => {},
    // (lines: the page's own search for closed lines, as page-weave.js makes it; without, a surface that is not in
    // Play's table of surfaces as they open has no line)
    clearGlide: () => {}, unslide: () => {}, finishMoves: () => {}, looseWeave: () => (o.lines ? looseWeave(m) : { classes: [], lmin: 0 }),
  });
  let t = 0;
  return {
    ctrl, m, made,
    frames: (n) => { for (let i = 0; i < n; i++) { t += 16.67; ctrl.stepPlay(t, 16.67); } },
    /** A hand takes the picture, moves it by the steps given, and lets go. */
    hand: (steps, letGo = true) => { hand = true; for (const S of steps) { ctrl.handOnPlay(); moveStep({ S }); } if (letGo) hand = false; },
    letGo: () => { hand = false; },
    setChart: (c) => { chartKind = c; },
  };
}

test('∗237 in the disc, Play on, and a hand that slides the picture a little: the slide goes on along the line it was on', () => {
  const h = rig('*237', { real: true });
  assert.equal(h.ctrl.goOn(true), true);
  h.frames(20);
  const q = h.ctrl.getPlay(), F0 = q.F.slice(), way0 = flowAt(F0);
  assert.ok(q.len > 0 && !q.resync);
  // (two fingers that begin a pinch: a slide of a twentieth of a unit, across the line, in three steps)
  const across = ang(way0) + Math.PI / 2, P = mul(rot(across), mul(tx(0.05 / 3), rot(-across)));
  h.hand([P, P, P], false);
  assert.ok(q.resync && q.why === 'hand' && q.rode === 3, `told of the hand: ${q.why}, ${q.rode} steps ridden`);
  const carried = tidy(mul(P, mul(P, mul(P, F0))));
  assert.ok(sameLine(carried, q.F, 1e-9), 'while the hand has it, the line rides along with the picture');
  assert.ok(near(lineAt(q.F).s, 0, 1e-9), 'named from the foot of the middle on it');
  // (the slide goes on under the hand, along the line as it was carried: its own steps carry nothing)
  h.frames(10);
  assert.equal(q.rode, 3);
  {
    const S = h.made[h.made.length - 1], along = mul(q.F, mul(tx(0.45 * 16.67 / 1000), inv(q.F)));
    assert.ok(S.every((v, i) => near(v, along[i], 1e-9)), 'under the hand the slide\'s step is along the carried line');
  }
  assert.ok(q.resync, 'and nothing is chosen while the hand is down');
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && q.kept === 1 && !q.anew, `kept ${q.kept}, anew ${q.anew}`);
  assert.ok(sameLine(carried, q.F, 1e-6), 'the hand let go: the slide is on the line it was on, the same way');
  assert.ok(apart(way0, flowAt(q.F)) < 5, `the middle goes on the way it went (${apart(way0, flowAt(q.F)).toFixed(1)} degrees off)`);
  assert.ok(q.lap && q.lap.at > 0 && q.lap.at < 0.01 && near(q.lap.len, q.len), 'and its lap is counted from here (one step of the slide into it)');
  // (what the page would choose from nothing there is another line, pointing another way: that is for the browser's
  // check, tools/check.mjs, where the page's own search for lines runs)
  // (it goes on sliding, along that line)
  const n0 = h.made.length;
  h.frames(5);
  assert.equal(h.made.length, n0 + 5);
  const S = h.made[h.made.length - 1], along = mul(q.F, mul(tx(0.45 * 16.67 / 1000), q.Fi));
  assert.ok(S.every((v, i) => near(v, along[i], 1e-9)));
});

test('Play\'s own steps do not carry its line, with or without a hand on the picture', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(30);
  const q = h.ctrl.getPlay(), F0 = q.F.slice();
  assert.ok(h.made.length >= 30 && !q.rode);
  h.hand([], false);                                                        // (a hand comes down and does not move)
  h.ctrl.handOnPlay();
  h.frames(30);
  assert.ok(q.resync && q.why === 'hand' && !q.rode);
  assert.ok(q.F.every((v, i) => v === F0[i]), 'thirty frames of the slide under a still hand: the line is where it was');
  // (a step that is not Play's own, with no hand told of: nothing rides, as before)
  const r = rig('*237');
  r.ctrl.goOn(true);
  r.frames(3);
  const p = r.ctrl.getPlay(), G0 = p.F.slice();
  r.ctrl.ride(ty(0.3));
  assert.ok(!p.rode && p.F.every((v, i) => v === G0[i]));
});

/** Steps of a hand that slide the picture across the slide's line, away from it: n of them, each `by` long. */
const awaySteps = (F, n, by) => {
  const across = ang(flowAt(F)) + Math.PI / 2;
  let P = mul(rot(across), mul(tx(by), rot(-across)));
  if (lineAt(tidy(mul(P, F))).d < lineAt(F).d) P = inv(P);
  return Array.from({ length: n }, () => P);
};

test('a hand that carries the line far from the middle: the line rides as far as a slide stays on a line and no further, and a line is chosen anew, in the sense the picture was going', () => {
  for (const turn of [0, Math.PI]) {
    const h = rig('*237');
    h.ctrl.goOn(true);
    h.frames(5);
    const q = h.ctrl.getPlay(), was = lineAt(q.F).d, limit = Math.max(KEEP.far, was + KEEP.more);
    // (for one of the two the picture is turned upside down first, about its middle: the line rides, as far off as it was)
    if (turn) { h.hand([rot(turn)], false); assert.ok(q.rode === 1 && near(lineAt(q.F).d, was, 1e-9)); }
    const F1 = q.F.slice(), steps = awaySteps(F1, 44, 0.05);
    h.hand(steps, false);
    assert.ok(q.slipped, 'the line has slipped: it rides no further');
    assert.ok(q.rode < 44 + (turn ? 1 : 0) && q.rode > 3, `${q.rode} of the 44 steps were ridden`);
    const at = lineAt(q.F).d;
    assert.ok(at <= limit + 1e-9 && at > limit - 0.06, `it stopped ${at.toFixed(3)} from the middle, at the bound of ${limit.toFixed(3)}`);
    const slipped = q.F.slice();
    // (the hand goes on, and comes all the way back: the line stays where it slipped)
    h.hand(steps.map((P) => inv(P)), false);
    assert.ok(q.slipped && q.F.every((v, i) => v === slipped[i]));
    h.letGo();
    h.frames(1);
    assert.ok(!q.resync && !q.slipped && q.anew === 1 && !q.kept, `kept ${q.kept}, anew ${q.anew}`);
    assert.ok(!sameLine(slipped, q.F, 1e-3), 'the slide is on another line');
    const a = flowAt(slipped), b = flowAt(q.F);
    assert.ok(a[0] * b[0] + a[1] * b[1] >= 0, `and the middle does not turn back (${turn ? 'upside down' : 'as it was'}: ${apart(a, b).toFixed(0)} degrees off)`);
    // (it is the page's own line there, or that line turned about)
    const own = h.ctrl.goLine();
    assert.ok(sameLine(own.F, q.F, 1e-6) || sameLine(reversed(own.F).F, q.F, 1e-6));
  }
});

test('of those two, one takes the page\'s line as it is and the other turns it about', () => {
  const senses = [];
  for (const turn of [0, Math.PI]) {
    const h = rig('*237');
    h.ctrl.goOn(true);
    h.frames(5);
    const q = h.ctrl.getPlay();
    if (turn) h.hand([rot(turn)], false);
    h.hand(awaySteps(q.F.slice(), 44, 0.05));
    h.frames(1);
    assert.equal(q.anew, 1);
    senses.push(sameLine(h.ctrl.goLine().F, q.F, 1e-6));
  }
  assert.notEqual(senses[0], senses[1]);
});

test('one step that would carry the line too far is not ridden at all', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), F0 = q.F.slice();
  h.hand(awaySteps(F0, 1, 2.2), false);
  assert.ok(q.slipped && !q.rode && q.F.every((v, i) => v === F0[i]));
  // (the next hand begins anew: it may ride again)
  h.letGo();
  h.frames(1);
  assert.ok(!q.slipped && q.anew === 1);
  const F1 = q.F.slice();
  h.hand(awaySteps(F1, 1, 0.05), false);
  assert.ok(!q.slipped && q.rode === 1);
});

test('two fingers that slide the picture on and on along the line: the line is named from the foot of the middle all the way, and its numbers stay small', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), G0 = refoot(q.F).F;
  // (100 steps of a tenth along the line: 10 in all. No further here: two lines that part by 1e-16 at one place are
  // e^10 times that 10 further on, and e^25 times that 25 further on)
  const P = mul(G0, mul(tx(0.1), inv(G0)));
  let worst = 0, big = 0;
  for (let i = 0; i < 100; i++) { h.hand([P], false); worst = Math.max(worst, Math.abs(lineAt(q.F).s)); big = Math.max(big, ...q.F.map(Math.abs)); }
  assert.ok(q.rode === 100 && !q.slipped, `${q.rode} steps ridden`);
  assert.ok(worst < 1e-9 && big < 3, `the foot is ${worst} from the frame's own point at most; its largest number ${big}`);
  assert.ok(sameLine(G0, q.F, 1e-6), 'a slide along the line leaves the line where it is');
});

test('with the page\'s own search for lines: the line kept is the pattern\'s own to the last digit, and a carried line that is a little off is held to it', () => {
  const h = rig('*237', { real: true, lines: true });
  h.ctrl.goOn(true);
  h.frames(20);
  const q = h.ctrl.getPlay();
  // (a hand slides the picture a twentieth of a unit, the line going from the middle)
  let P = awaySteps(q.F.slice(), 1, 0.05)[0], carried = tidy(mul(P, q.F));
  h.hand([P]);
  h.frames(1);
  assert.ok(q.kept === 1 && !q.anew && q.off >= 0 && q.off < 1e-9, `kept ${q.kept}; the carried line was ${q.off} from the pattern's own`);
  assert.ok(sameLine(carried, q.F, 1e-9));
  // (what the page would choose from nothing there is another line, pointing another way)
  const own = h.ctrl.goLine({ uncached: true });
  assert.ok(own && !sameLine(own.F, q.F, 1e-3) && !sameLine(reversed(own.F).F, q.F, 1e-3), 'from nothing the page would take another line');
  assert.ok(apart(flowAt(own.F), flowAt(q.F)) > 20 && apart(flowAt(own.F), flowAt(q.F)) < 160, `${apart(flowAt(own.F), flowAt(q.F)).toFixed(0)} degrees off`);
  // (a line carried a long way is known less well. The same, with the carried line a thousandth of a turn off)
  P = awaySteps(q.F.slice(), 1, 0.03)[0]; carried = tidy(mul(P, q.F));
  h.hand([P], false);
  q.F = tidy(mul(q.F, rot(1e-3))); q.Fi = inv(q.F);
  h.letGo();
  h.frames(1);
  assert.ok(q.kept === 2 && q.off > 5e-4 && q.off < 3e-3, `kept ${q.kept}; the carried line was ${q.off} from the pattern's own`);
  assert.ok(sameLine(carried, q.F, 1e-9), 'held to the pattern\'s own line');
  // (one that is further than KEEP.snap from every line of the pattern is taken as it is)
  h.hand([awaySteps(q.F.slice(), 1, 0.03)[0]], false);
  q.F = tidy(mul(q.F, rot(0.1))); q.Fi = inv(q.F);
  const odd = q.F.slice();
  h.letGo();
  h.frames(1);
  assert.ok(q.kept === 3 && q.off === -1 && sameLine(odd, q.F, 1e-9), `kept ${q.kept}, off ${q.off}`);
});

test('only a line of the slide\'s own length holds it: where the pattern\'s lines are of other lengths, the carried line is taken as it is', () => {
  // (the picture's weave as the page hands it over, every class of it one unit longer than it is)
  let wv = null;
  const longer = (m) => { if (!wv) { const W = looseWeave(m); wv = { at: encode(m), W: { ...W, classes: W.classes.map((c) => ({ ...c, len: c.len + 1 })) } }; } return wv; };
  const h = rig('*237', { real: true, lines: true, weave: longer });
  h.ctrl.goOn(true);
  h.frames(20);
  const q = h.ctrl.getPlay(), P = awaySteps(q.F.slice(), 1, 0.05)[0], carried = tidy(mul(P, q.F));
  h.hand([P]);
  h.frames(1);
  assert.ok(q.kept === 1 && q.off === -1 && sameLine(carried, q.F, 1e-9), `kept ${q.kept}, off ${q.off}`);
});

test('a line that was far from the middle before the hand may be carried a little further, and no more', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), d0 = lineAt(q.F).d;
  // (a first hand carries it to 0.9 from the middle: the slide stays on it)
  h.hand(awaySteps(q.F.slice(), Math.round((0.9 - d0) / 0.02), 0.02));
  h.frames(1);
  const d1 = lineAt(q.F).d;
  assert.ok(q.kept === 1 && !q.anew && near(d1, 0.9, 0.011), `kept ${q.kept}, anew ${q.anew}, ${d1} from the middle`);
  // (a second hand carries it 0.2 further, past KEEP.far: it was 0.9 off before this hand, so it rides)
  h.hand(awaySteps(q.F.slice(), 10, 0.02), false);
  assert.ok(!q.slipped && near(q.farWas, d1, 1e-9) && lineAt(q.F).d > KEEP.far && near(lineAt(q.F).d, d1 + 0.2, 1e-6));
  // (and KEEP.more is as much further as it goes)
  h.hand(awaySteps(q.F.slice(), 10, 0.02), false);
  const d2 = lineAt(q.F).d;
  assert.ok(q.slipped && d2 <= d1 + KEEP.more + 1e-9 && d2 > d1 + KEEP.more - 0.021, `it slipped ${d2} from the middle`);
  // (let go there, the slide is on a line chosen anew)
  h.letGo();
  h.frames(1);
  assert.ok(q.kept === 1 && q.anew === 1);
});

test('a surface the page finds no closed line on: its slide stays where it is on the screen under a hand, as before', () => {
  const h = rig('*255');                                                    // (not in Play's table, and this rig looks for no lines)
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), F0 = q.F.slice();
  assert.equal(q.len, 0);
  h.hand([ty(0.05)], false);
  assert.ok(q.resync && q.why === 'hand' && !q.rode && q.F.every((v, i) => v === F0[i]));
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && !q.kept && !q.anew && q.F.every((v, i) => v === F0[i]), `kept ${q.kept}, anew ${q.anew}`);
});

test('a lead that is still on (the half-plane\'s turn to upright) is not ridden, and a hand ends it with a line chosen anew', () => {
  const h = rig('2223', { chartKind: 'uhp' });
  h.ctrl.goOn(true);
  h.frames(2);
  const q = h.ctrl.getPlay();
  assert.ok(q.lead, 'the lead is on');
  h.setChart('disc');
  const F0 = q.F.slice();
  h.hand([ty(0.05)], false);
  assert.ok(q.resync && q.farWas === 0 && !q.rode && q.F.every((v, i) => v === F0[i]));
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && !q.kept && q.anew === 1 && !q.lead, `kept ${q.kept}, anew ${q.anew}`);
});

test('the surface\'s numbers change while a hand has the picture: the line of the surface it was is not kept', () => {
  const h = rig('2223', { real: true });
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay();
  assert.ok(q.len > 0);
  h.hand([ty(0.02)], false);
  assert.ok(q.why === 'hand' && q.rode === 1);
  const id = Object.keys(h.m.st.cuts)[0];
  setLen(h.m, id, h.m.st.cuts[id].len * 1.1);
  settle(h.m);
  h.frames(1);                                                              // (the hand is still down: nothing is chosen yet)
  assert.ok(q.resync && q.why === 'numbers');
  h.ctrl.ride(ty(0.02));
  assert.equal(q.rode, 1, 'and nothing rides from here');
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && !q.kept, `kept ${q.kept}`);
});

test('in the half-plane a hand\'s slide still brings a line anew, as before: nothing rides, nothing is kept', () => {
  const h = rig('*237', { chartKind: 'uhp' });
  h.ctrl.goOn(true);
  h.frames(400);                                                            // (past the lead)
  const q = h.ctrl.getPlay();
  assert.ok(q && !q.lead, 'the lead is over');
  const F0 = q.F.slice();
  h.hand([ty(0.05)], false);
  assert.ok(q.resync && !q.rode && q.F.every((v, i) => v === F0[i]), 'the line stays where it is on the screen');
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && !q.kept && q.anew === 1);
});

test('the half-plane\'s line heads upward whichever way the slide was going', () => {
  const h = rig('2223', { chartKind: 'uhp' });
  h.ctrl.goOn(true);
  h.frames(400);                                                            // (past the lead)
  const q = h.ctrl.getPlay();
  assert.ok(q && !q.lead && q.len > 0);
  h.hand([ty(0.05)], false);
  // (the line the slide was on, made to point down: the page's own line comes all the same, heading up, and its lead
  // has no more to turn than it had)
  const r = reversed(q.F, q.Fi);
  q.F = r.F; q.Fi = r.Fi;
  h.letGo();
  h.frames(1);
  assert.ok(!q.resync && q.anew === 1 && !q.kept);
  const own = h.ctrl.goLine();
  assert.ok(q.lead && (sameLine(own.F, q.lead.F0, 1e-9) || sameLine(reversed(own.F).F, q.lead.F0, 1e-9)), 'the line the lead sets out from is the page\'s own');
  assert.ok(flowAt(q.lead.F0)[1] > 0 && Math.abs(q.lead.turn) < 0.3, `heading up, with ${q.lead.turn} to turn`);
});

test('the path turned about while a slide goes on: the slide turns about, whichever way the picture was going', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), way0 = flowAt(q.F), F0 = q.F.slice();
  assert.equal(h.ctrl.setPath({ rate: -1 }), true);
  // (the slide turns about at once, on the line it is on. Until Wed 9 Dec 2026 it waited for a line looked for
  // anew, `resync` with why 'path': on 433 that was another line as soon as a stop had told the picture from
  // another tile. His note of Tue 8 Dec 2026, 13:35; test/play-controller.test.js has the rest.)
  assert.ok(!q.resync && q.why !== 'path' && sameLine(reversed(F0).F, q.F, 1e-12), 'the same line, turned round, with nothing looked for');
  // (a step of the picture that is no hand's: nothing rides)
  { const was = q.F.slice(); h.ctrl.ride(ty(0.1)); assert.ok(!q.rode && q.F.every((v, i) => v === was[i])); }
  h.frames(1);
  const way1 = flowAt(q.F);
  assert.ok(!q.resync && way0[0] * way1[0] + way0[1] * way1[1] < 0, 'the other way along the line');
  // (and a hand on it does not undo the path)
  h.hand([ty(0.02)]);
  h.frames(1);
  const way2 = flowAt(q.F);
  assert.ok(q.kept === 1 && way1[0] * way2[0] + way1[1] * way2[1] > 0);
});

test('a hand that comes down twice before the slide has chosen: the distance before the first is the one that counts', () => {
  const h = rig('*237');
  h.ctrl.goOn(true);
  h.frames(5);
  const q = h.ctrl.getPlay(), was = lineAt(q.F).d;
  const across = ang(flowAt(q.F)) + Math.PI / 2;
  let P = mul(rot(across), mul(tx(0.2), rot(-across)));
  if (lineAt(tidy(mul(P, q.F))).d < was) P = inv(P);
  h.hand([P], false);
  assert.ok(near(q.farWas, was, 1e-12));
  h.hand([P], false);
  assert.ok(near(q.farWas, was, 1e-12), 'not the distance it was carried to');
});
