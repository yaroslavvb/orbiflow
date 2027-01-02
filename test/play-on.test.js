import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, restand, setLen, setTw, rangeOf, cuspDepth, CUSP_DEPTH_MAX } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { defaultUhpAngle, chartGeom, toUhp } from '../src/chart.js';
import { weave, linesOf, cuspReach } from '../src/weave.js';
import { ORIGIN, apply, mul, inv, dist, mcross, tx, ty, rot, footOn, frameAt, tidy, matDiff, turnAbout, tangentToward } from '../src/hyp.js';
import { leadUpright, lapOf } from '../src/play.js';
import { UPRIGHT, frameOn, leadCost, leastLead, candidates, uprightLine } from '../src/play-line.js';

// His notes of Fri 4 Dec 2026 on what the page plays, as far as they are the plane's own business:
//   "Right now, when I press the play button, it stops after like a minute. it should be able to go for longer, like
//    five minutes."
//   "When I press play in the half plane, there, it should be an interesting animation which goes down zooming in."
// The page makes the slide a frame at a time (play-controller.js: goOn, stepPlay; play-laps.js: relap; play-lead.js: stepLead). What is tested here is what
// makes it right: that a slide made of steps leaves its line, that the picture told again by the numbers it set out
// with (model.js, restand) does not, and that the half-plane's lead ends with the line upright through the middle,
// where the slide is a zoom.

const model = (t) => makeModel(parseSignature(t));
/**
 * What a picture lists, each thing with what it is: the marked points [f, p] and the cusps [f, X] (as
 * test/play.test.js has them), and the middle of every tile in sight (a surface of handles alone has nothing else).
 */
const points = (m, R = 4.2) => {
  const sc = scene(m, R);
  return {
    pts: sc.cones.filter((c) => !c.port).map((c) => [c.f, c.p])
      .concat((sc.corners || []).filter((c) => !c.ideal).map((c) => ['k' + c.k, c.p]))
      .concat((sc.tiles || []).filter((t) => t.inView).map((t) => [`t${t.y}.${t.par}`, [t.cx, t.cy, t.cz]])),
    cusps: (sc.ideal || []).map((c) => [c.f, c.X]),
  };
};
/** How far the picture b is from the picture a: each point and cusp of b near the middle has one of a, of its own kind, on it. */
function apart(a, b, near = 2.4) {
  let worst = 0, n = 0;
  for (const [f, q] of b.pts) {
    if (q[2] > Math.cosh(near)) continue;
    let best = Infinity;
    for (const [g, p] of a.pts) if (g === f) best = Math.min(best, dist(p, q));
    worst = Math.max(worst, best); n++;
  }
  for (const [f, Y] of b.cusps) {
    if (Y[2] > 6) continue;
    let best = Infinity;
    for (const [g, X] of a.cusps) if (g === f) best = Math.min(best, Math.hypot(X[0] - Y[0], X[1] - Y[1], X[2] - Y[2]) / Y[2]);
    worst = Math.max(worst, best); n++;
  }
  return { worst, n };
}
/**
 * The line the page slides along: of the shortest closed geodesics the weave knows, the line nearest the middle
 * (play-own-line.js, goLine; where the surface has no simple one, as with three features, those that cross themselves:
 * looseWeave).
 */
function lineOf(m) {
  let W = weave(m, null, { W0: 0.055 });
  if (!(W.lmin > 0)) W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
  if (!W.classes || !W.classes.length) return null;
  const lines = linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2);
  let best = null;
  for (const l of lines) { const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, off = Math.abs(l.n[2]); if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) best = { len, off, n: l.n }; }
  if (!best) return null;
  const foot = footOn(ORIGIN, best.n);
  let T = mcross(foot, best.n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T);
  return { F, Fi: inv(F), len: best.len };
}
/** The page goes on standing on a pair of pants near the middle (page.js, standing). */
/**
 * One picture, told by two ways round the tiling, agrees with itself as far as the tiling's own numbers do: 4e-10 at
 * worst on these surfaces as they open (433333). What is asked of the laps is a hundred times coarser than that, and
 * ten thousand times finer than what a slide left to itself is off by.
 */
const SAME = 1e-7;
const stand = (m) => { if (m.st.elementary) return; const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre); if (!(c[2] < Math.cosh(2.2))) settle(m); };
/**
 * The slide as the page makes it: a frame's step at a time (0.45 a second at 60 frames a second), standing anew on
 * the way; and, with `laps`, told again by the numbers it set out with after each whole length (page.js, relap).
 * -> how many times it was stood anew that way.
 */
function slide(m, line, total, laps, by = 0.0075) {
  const view0 = m.st.view.slice(), root0 = m.st.root;
  let done = 0, at = 0, next = line.len, stood = 0;
  while (done < total - 1e-12) {
    const step = Math.min(by, total - done);
    shift(m, mul(line.F, mul(tx(step), line.Fi))); stand(m);
    done += step; at += step;
    if (laps && at >= next) {
      const l = lapOf(at, line.len);
      if (restand(m, tidy(mul(mul(line.F, mul(tx(l.into), line.Fi)), view0)), root0)) { at = l.into; next = line.len; stood += l.laps; } else next = (l.laps + 1) * line.len;
    }
  }
  return stood;
}

test('lapOf: whole lengths gone, and how far into the next', () => {
  assert.deepEqual(lapOf(0, 2), { laps: 0, into: 0 });
  assert.deepEqual(lapOf(4, 2), { laps: 2, into: 0 });
  const l = lapOf(5.25, 2);
  assert.equal(l.laps, 2); assert.ok(Math.abs(l.into - 1.25) < 1e-12);
  for (const [at, len] of [[1e-9, 1.9248], [1.9248, 1.9248], [137.4, 2.6339], [1e6 + 0.3, 0.984]]) { const q = lapOf(at, len); assert.ok(q.into >= 0 && q.into < len && Math.abs(q.laps * len + q.into - at) < 1e-9 * Math.max(1, at), `${at} of ${len}: ${q.laps} and ${q.into}`); }
  assert.deepEqual(lapOf(3, 0), { laps: 0, into: 3 }, 'a line with no length has no laps');
});

test('a slide made of steps leaves its line after a minute or so; told again by the numbers it set out with after each length, it does not', () => {
  // (140 units: what five minutes take at the page's 0.45 a second)
  const far = 140;
  for (const t of ['3333', '23∞', '∞∞∞', '433333', 'o33', '237', '22f', 'oo', '33*23', '23x']) {
    const m0 = model(t), line = lineOf(m0);
    assert.ok(line && line.len > 0.5, `${t}: a closed line to slide along`);
    const n = Math.ceil(far / line.len), before = points(m0);
    // with the laps: after n whole lengths the picture is the one it began as, and it was stood anew every length
    const a = model(t), stood = slide(a, line, n * line.len, true);
    settle(a);
    const got = apart(before, points(a));
    assert.ok(stood >= n - 1, `${t}: stood anew ${stood} times in ${n} lengths`);
    assert.ok(got.worst < SAME && got.n > 0, `${t}: after ${n} lengths (${(n * line.len).toFixed(1)}) the picture is ${got.worst} off, over ${got.n} points`);
    // and part-way into a length, far on: the picture is the one a single slide of that part gives
    const b = model(t), part = 0.37 * line.len, c = model(t);
    slide(b, line, (n - 1) * line.len + part, true); settle(b);
    shift(c, mul(line.F, mul(tx(part), line.Fi))); settle(c);
    const mid = apart(points(c), points(b));
    assert.ok(mid.worst < SAME && mid.n > 0, `${t}: ${part.toFixed(2)} into a length, ${n - 1} lengths on, the picture is ${mid.worst} off`);
    assert.ok(apart(before, points(c)).worst > 1e-3, `${t}: that part of a length is another picture (the test can tell)`);
  }
});

test('the reason: without the laps the same slide is off its line after 140 units', () => {
  let lost = 0;
  for (const t of ['3333', '23∞', '433333']) {
    const m0 = model(t), line = lineOf(m0), n = Math.ceil(140 / line.len), before = points(m0);
    const a = model(t);
    slide(a, line, n * line.len, false); settle(a);
    const got = apart(before, points(a));
    if (!(got.worst < 1e-6) || !got.n) lost++;
  }
  assert.equal(lost, 3, 'each of the three had left its line');
});

test('restand: the same picture told from the numbers it set out with, and nothing else', () => {
  for (const t of ['3333', '23∞', 'o33', '22f', '33*23', '23x', 'oo']) {
    const m = model(t), line = lineOf(m), view0 = m.st.view.slice(), root0 = m.st.root, before = points(m);
    // one length on, in steps, standing anew on the way
    slide(m, line, line.len, false);
    const cam = m.geo.cam ? m.geo.cam.slice() : null, here = points(m);
    assert.equal(restand(m, view0, root0), true, `${t}: after one length the picture is the one it set out as`);
    assert.deepEqual(Array.from(m.st.view), view0, `${t}: its view is the one it set out with`);
    assert.equal(m.st.root, root0, `${t}: and its pair of pants`);
    assert.deepEqual(m.geo.cam ? Array.from(m.geo.cam) : null, cam, `${t}: what goes by the picture is left as it was`);
    assert.deepEqual(Array.from(m.geo._expectedView), view0, `${t}: and is told the view is the one to go by`);
    assert.ok(apart(here, points(m)).worst < SAME && apart(before, points(m)).worst < SAME, `${t}: the picture did not move`);
    // not the same picture: part of a length on. Nothing changes.
    shift(m, mul(line.F, mul(tx(0.37 * line.len), line.Fi))); stand(m);
    const v = m.st.view.slice(), r = m.st.root, pic = points(m);
    assert.equal(restand(m, view0, root0), false, `${t}: part of a length on it is another picture`);
    assert.deepEqual(Array.from(m.st.view), v); assert.equal(m.st.root, r);
    assert.ok(apart(pic, points(m)).worst < SAME, `${t}: and is left as it stands`);
    // numbers that are no view, a pair of pants that is not there
    assert.equal(restand(m, [NaN, 0, 0, 0, 1, 0, 0, 0, 1], root0), false);
    assert.equal(restand(m, view0, 99), false);
  }
  // a tube: one tile along its line
  for (const t of ['ff', '*f', 'fx']) {
    const r = parseSignature(t);
    if (!r.orders) continue;
    const m = makeModel(r);
    if (m.kind !== 'H' || !m.st.elementary) continue;
    // (the tube's own line is the view's x-axis: slid along it by a whole length the picture is the same; with a
    // crosscap in it half a length is the picture turned over, and the whole length the picture again)
    const period = m.st.cuts[1].len, view0 = m.st.view.slice();
    const F = view0, Fi = inv(F);
    shift(m, mul(F, mul(tx(period), Fi)));
    assert.equal(restand(m, view0, m.st.root), true, `${t}: a whole length along the tube is the same picture`);
    assert.deepEqual(Array.from(m.st.view), view0);
    shift(m, mul(F, mul(tx(0.31 * period), Fi)));
    assert.equal(restand(m, view0, m.st.root), false, `${t}: a part of a length is not`);
  }
  // other geometries have nothing of the kind
  assert.equal(restand(model('2222'), [1, 0, 0, 0, 1, 0, 0, 0, 1], 0), false);
  assert.equal(restand(model('532'), [1, 0, 0, 0, 1, 0, 0, 0, 1], 0), false);
});

test('with its cuffs at their longest a surface still comes round: what its numbers are off by is within what restand allows', () => {
  // (o33 with both cuffs 7 long is the worst that was found: after one length of its line, 0.36, the tile the page
  // stands on is 3e-6 from where the first numbers put it. That is the tiling's own accuracy there, not the slide's.)
  for (const t of ['o33', '433333', 'oo']) {
    const m = model(t);
    for (const id of Object.keys(m.st.cuts)) setLen(m, id, rangeOf(m).hi);
    settle(m);
    const line = lineOf(m);
    assert.ok(line && line.len > 0.1, `${t}: a closed line`);
    const n = Math.ceil(40 / line.len), before = points(m), stood = slide(m, line, n * line.len, true);
    settle(m);
    const got = apart(before, points(m));
    assert.ok(stood >= n - 1, `${t}, cuffs ${rangeOf(m).hi} long: stood anew ${stood} times in ${n} lengths`);
    assert.ok(got.worst < 1e-4 && got.n > 0, `${t}: the picture after them is ${got.worst} off`);
  }
});

test('the half-plane\'s lead: the line comes upright through the middle, the shorter way round', () => {
  let seed = 7;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 400; k++) {
    const A = (R() - 0.5) * 6, up = [Math.sin(A), Math.cos(A), 0];
    const F = mul(rot(R() * 7), mul(tx((R() - 0.5) * 5), mul(rot(R() * 7), tx((R() - 0.5) * 3))));
    const L = leadUpright(F, up);
    assert.ok(Math.abs(L.turn) <= Math.PI / 2 + 1e-12, `turned by ${L.turn}`);
    // it sets out on the line, at the foot of the middle
    const n = [F[1], F[4], F[7]], n0 = [L.F0[1], L.F0[4], L.F0[7]], foot = footOn(ORIGIN, n);
    assert.ok(Math.min(Math.hypot(n0[0] - n[0], n0[1] - n[1], n0[2] - n[2]), Math.hypot(n0[0] + n[0], n0[1] + n[1], n0[2] + n[2])) < 1e-9 * Math.cosh(4), 'F0 is on the line');
    assert.ok(dist([L.F0[2], L.F0[5], L.F0[8]], foot) < 1e-9, 'at the foot of the middle');
    assert.ok(Math.abs(Math.abs(L.h) - dist(ORIGIN, foot)) < 1e-9, 'h is how far the line is from the middle');
    // it ends at the middle, heading up
    assert.deepEqual(L.F1.map((v) => +v.toFixed(12)), frameAt(ORIGIN, up).map((v) => +v.toFixed(12)));
    assert.ok(matDiff(L.frame(0), L.F0) < 1e-12 && matDiff(L.frame(1), L.F1) === 0);
    // the steps on the way make up the whole of it, whatever the parts
    const cuts = [0, R() * 0.4, 0.4 + R() * 0.5, 1];
    let P = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let i = 1; i < cuts.length; i++) P = mul(L.step(cuts[i - 1], cuts[i]), P);
    const whole = mul(L.F1, inv(L.F0));
    assert.ok(matDiff(P, whole) < 1e-9 * Math.max(1, Math.abs(whole[8])), `the steps: ${matDiff(P, whole)}`);
    assert.ok(matDiff(L.at(0.6), mul(L.frame(0.6), inv(L.F0))) < 1e-12);
    assert.ok(L.ms > 0 && L.ms <= 1500, `it takes ${L.ms} ms`);
  }
  // a line that is upright through the middle already: nothing to do
  for (const A of [0, 0.7, -2.1]) {
    const up = [Math.sin(A), Math.cos(A), 0], L = leadUpright(mul(frameAt(ORIGIN, up), tx(0.8)), up);
    assert.equal(L.ms, 0); assert.ok(Math.abs(L.h) < 1e-12 && Math.abs(L.turn) < 1e-12);
    const back = leadUpright(mul(frameAt(ORIGIN, [-up[0], -up[1], 0]), tx(0.8)), up);
    assert.equal(back.ms, 0, 'nor is one that heads straight down: it is the same line');
  }
});

test('in the half-plane the slide along the upright line through the middle is a zoom about the point of the rim under it', () => {
  for (const A of [0, 0.4, -1.3, 2.9]) {
    const up = [Math.sin(A), Math.cos(A), 0], F1 = frameAt(ORIGIN, up), G = chartGeom('uhp', 900, 700, A);
    for (const by of [0.0075, 0.3, 1.9248]) {
      const S = mul(F1, mul(tx(by), inv(F1)));
      assert.ok(matDiff(S, mul(rot(-A), mul(ty(by), rot(A)))) < 1e-12, 'the chart\'s own dilation (chart.js, uhpBorelMotion)');
      for (const p of [ORIGIN, apply(mul(rot(1.1), tx(0.8)), ORIGIN), apply(mul(rot(-2.3), tx(1.7)), ORIGIN), apply(mul(rot(4), tx(2.6)), ORIGIN)]) {
        const a = toUhp(G, p), b = toUhp(G, apply(S, p)), k = Math.exp(by);
        // (every point goes straight away from the point (0, 0) of the rim, e^by times as far: the picture grows, the eye goes down)
        assert.ok(Math.abs(b[0] - k * a[0]) < 1e-9 * Math.max(1, Math.abs(b[0])) && Math.abs(b[1] - k * a[1]) < 1e-9 * Math.max(1, b[1]), `A=${A}, by=${by}: (${a}) to (${b})`);
      }
    }
  }
});

test('the half-plane\'s play on real surfaces: after the lead the closed line is upright through the middle, and a length of zoom on the picture is the one it was', () => {
  for (const t of ['23∞', '2∞∞', '3333', 'o33', '237', '33∞']) {
    const m = model(t), A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0], line = lineOf(m);
    assert.ok(line && line.len > 0.5, `${t}: a closed line`);
    const L = leadUpright(line.F, up);
    // the lead, as the page makes it: eased, a frame at a time
    if (L.ms > 0) { const N = Math.max(2, Math.round(L.ms / 16.7)); let e0 = 0; for (let k = 1; k <= N; k++) { const u = k / N, e = k === N ? 1 : u * u * (3 - 2 * u); shift(m, L.step(e0, e)); stand(m); e0 = e; } }
    // now a line of the shortest class runs through the middle, upright
    const after = lineOf(m), n = [after.F[1], after.F[4], after.F[7]], head = [after.F[0], after.F[3], after.F[6]];
    assert.ok(Math.abs(after.len - line.len) < 1e-6 && Math.abs(n[2]) < 1e-9, `${t}: the line is ${Math.asinh(Math.abs(n[2]))} from the middle`);
    assert.ok(Math.abs(Math.abs(head[0] * up[0] + head[1] * up[1]) - 1) < 1e-9, `${t}: and heads ${head} where up is ${up}`);
    // the zoom: one length along F1, and the picture is the one the lead ended on
    const zoom = { F: L.F1, Fi: inv(L.F1), len: line.len }, before = points(m), view1 = m.st.view.slice(), root1 = m.st.root;
    slide(m, zoom, line.len, false);
    assert.equal(restand(m, view1, root1), true, `${t}: after a length of zoom the picture is the one it was`);
    assert.ok(apart(before, points(m)).worst < SAME);
    // and five minutes of it
    const far = model(t);
    if (L.ms > 0) shift(far, mul(L.F1, inv(L.F0)));
    settle(far);
    const start = points(far), laps = Math.ceil(140 / line.len), stood = slide(far, zoom, laps * line.len, true);
    settle(far);
    const got = apart(start, points(far));
    assert.ok(stood >= laps - 1 && got.worst < SAME && got.n > 0, `${t}: after ${laps} lengths of zoom the picture is ${got.worst} off (stood anew ${stood} times)`);
  }
});

// ---- His note of Sun 6 Dec 2026, 18:40, with 238 in the half-plane: "I pressed play and there's two things I don't
// like. First, it turned things ninety degrees before starting to play." The lead is told as the screen shows it (a
// pan and a zoom, and a turn: play.js, leadUpright), and the half-plane's Play takes the closed line whose lead
// costs the eye least (play-line.js), in place of the shortest one nearest the middle, wherever that pointed.

const degOf = (a) => (a * 180) / Math.PI;
const gd = (h) => 2 * Math.atan(Math.tanh(h / 2));
const placeOf = (F) => [F[2], F[5], F[8]];
/**
 * How far a line leans on the half-plane's screen at the place s along the frame F: the angle between the line and
 * the screen's upright there, read off the chart itself (chart.js, toUhp) from two points of the line a little apart.
 */
const leanOnScreen = (F, G, s = 0) => {
  const a = toUhp(G, apply(mul(F, tx(s - 1e-5)), ORIGIN)), b = toUhp(G, apply(mul(F, tx(s + 1e-5)), ORIGIN));
  const t = Math.abs(Math.atan2(b[0] - a[0], b[1] - a[1]));
  return t > Math.PI / 2 ? Math.PI - t : t;
};
/** A surface with every cut's length and twist set as its sliders would set them (null: as it opens). */
const tuned = (t, len = null, tw = null) => {
  const m = model(t);
  if (len !== null || tw !== null) { for (const id of Object.keys(m.st.cuts)) { if (len !== null) setLen(m, id, len); if (tw !== null) setTw(m, id, tw); } settle(m); }
  return m;
};
/** The line the half-plane takes, asked as the page asks (play-own-line.js, goLine): its weave, and wider ones on demand. */
function uprightOf(m, A = defaultUhpAngle(m), kept = new Map()) {
  let W = weave(m, null, { W0: 0.055 });
  if (!(W.lmin > 0)) W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
  const asked = [], made = [];
  // (asked: the cuts a wider weave was needed for; made: those of them for which none was kept, so that one was made)
  const wider = (cut, only) => { if (only) return kept.get(cut) || null; asked.push(cut); if (!kept.has(cut)) { made.push(cut); kept.set(cut, weave(m, null, { W0: 0.055, simple: false, CUT: cut, FADE0: cut - 0.1 })); } return kept.get(cut); };
  const pick = uprightLine(m, W, scene(m, 3.6, { cache: false }).tiles || [], [Math.sin(A), Math.cos(A), 0], wider);
  return pick ? { ...pick, asked, made, lmin: W.lmin } : null;
}

test('the half-plane\'s lead as the screen shows it: its turn is the angle the line leans at its foot, and the rest of it is a pan and a zoom', () => {
  let seed = 31;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 300; k++) {
    const A = (R() - 0.5) * 6, up = [Math.sin(A), Math.cos(A), 0], top = [up[0], up[1], 1], G = chartGeom('uhp', 900, 700, A);
    const F = mul(rot(R() * 7), mul(tx((R() - 0.5) * 4), mul(rot(R() * 7), tx((R() - 0.5) * 3))));
    const L = leadUpright(F, up);
    // the turn: what the chart itself shows of the line at the foot of the middle
    assert.ok(Math.abs(leanOnScreen(L.F0, G) - Math.abs(L.turn)) < 1e-6, `the line leans ${leanOnScreen(L.F0, G)} on the screen, the lead says it turns by ${L.turn}`);
    for (const e of [0.25, 0.5, 0.8]) {
      const Fe = L.frame(e), q = placeOf(Fe);
      // on the way the foot is the part e of the straight way to the middle, and the line leans by what is left
      assert.ok(Math.abs(dist(q, ORIGIN) - (1 - e) * Math.abs(L.h)) < 1e-9, `at ${e} the foot is ${dist(q, ORIGIN)} from the middle, of ${L.h}`);
      assert.ok(Math.abs(leanOnScreen(Fe, G) - (1 - e) * Math.abs(L.turn)) < 1e-6, `at ${e} the line leans ${leanOnScreen(Fe, G)}, of ${L.turn}`);
      // and the picture's motion, less its turn about the foot, keeps the half-plane's point at infinity: a pan and a zoom
      const w = apply(mul(turnAbout(q, -e * L.turn), L.at(e)), top);
      assert.ok(Math.abs(w[0] / w[2] - up[0]) < 1e-9 && Math.abs(w[1] / w[2] - up[1]) < 1e-9, `at ${e}: less its turn, the motion takes the top of the half-plane to ${w[0] / w[2]}, ${w[1] / w[2]}`);
    }
  }
  for (const A of [0, 0.6, -2.2]) {
    const up = [Math.sin(A), Math.cos(A), 0], top = [up[0], up[1], 1], U = frameAt(ORIGIN, up), G = chartGeom('uhp', 900, 700, A);
    // a line through the middle: its turn is the angle it makes with the upright there, and nothing else
    for (const t of [0.05, 0.7, -1.2]) { const L = leadUpright(mul(mul(U, rot(t)), tx(0.4)), up); assert.ok(Math.abs(Math.abs(L.turn) - Math.abs(t)) < 1e-12 && Math.abs(L.h) < 1e-12); }
    // the upright slid sideways along the hyperbolic plane by h: the half-plane shows it leaning by gd(h), the
    // angle whose cosine is 1 / cosh h (a slide of 0.114 leans it by 6.5 degrees)
    for (const h of [0.114, 0.5, -1.3]) { const L = leadUpright(mul(mul(U, ty(h)), tx(-0.3)), up); assert.ok(Math.abs(Math.abs(L.turn) - gd(Math.abs(h))) < 1e-12 && Math.abs(Math.abs(L.h) - Math.abs(h)) < 1e-12, `slid by ${h}: turned by ${L.turn}, gd is ${gd(Math.abs(h))}`); }
    assert.ok(Math.abs(degOf(gd(0.114)) - 6.5) < 0.05);
    // a line the half-plane shows upright (it runs to the point at infinity): no turn at all, however far aside;
    // its whole lead is a pan and a zoom
    for (const p of [apply(mul(rot(1.1), tx(0.8)), ORIGIN), apply(mul(rot(-2), tx(2.1)), ORIGIN)]) {
      const L = leadUpright(frameAt(p, tangentToward(p, top)), up), x = toUhp(G, p)[0];
      assert.ok(Math.abs(L.turn) < 1e-9 && Math.abs(Math.abs(L.h) - Math.asinh(Math.abs(x))) < 1e-9, `the upright at x = ${x}: turned by ${L.turn}, ${L.h} aside`);
      const w = apply(L.at(1), top);
      assert.ok(Math.abs(w[0] / w[2] - up[0]) < 1e-9 && Math.abs(w[1] / w[2] - up[1]) < 1e-9, 'its whole lead is a pan and a zoom');
    }
  }
});

test('frameOn: a frame on the line, at the foot of the middle on it, heading to the left', () => {
  let seed = 23;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 300; k++) {
    const G = mul(rot(R() * 7), mul(tx((R() - 0.5) * 5), rot(R() * 7))), n = [G[1], G[4], G[7]];
    const F = frameOn(n), place = placeOf(F), head = [F[0], F[3], F[6]], n1 = [F[1], F[4], F[7]];
    assert.ok(dist(place, footOn(ORIGIN, n)) < 1e-9, 'it stands at the foot of the middle');
    assert.ok(Math.min(Math.hypot(n1[0] - n[0], n1[1] - n[1], n1[2] - n[2]), Math.hypot(n1[0] + n[0], n1[1] + n[1], n1[2] + n[2])) < 1e-9 * Math.cosh(3), 'on the line');
    assert.ok(head[0] < 1e-9 && (Math.abs(head[0]) > 1e-9 || head[1] > 0), `it heads to the left, or straight up: ${head}`);
  }
});

test('leastLead: of the lines given, the one whose lead costs least (three times its turn on the screen, and how far its foot is from the middle); of two that cost the same, the shorter', () => {
  // (the rule's numbers, as the README gives them)
  assert.deepEqual({ ...UPRIGHT }, { TURN: 3, FINE: 0.3, COARSE: 0.75, WIDE: 3.2, LONG: 5, WIDER: 4.5, LONGER: 7, NEAR: 3.2, NEAR_WIDE: 1.5, DEEP: 1.5, LEN_MAX: 12, STILL: 1e-6 });
  let seed = 5;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const A of [0, 0.6, -2.2]) {
    const up = [Math.sin(A), Math.cos(A), 0], top = [up[0], up[1], 1], U = frameAt(ORIGIN, up), G = chartGeom('uhp', 900, 700, A);
    // random lines: the one taken is the one a reckoning from the chart itself gives
    for (let k = 0; k < 40; k++) {
      const cands = [];
      for (let i = 0; i < 12; i++) cands.push({ F: mul(rot(R() * 7), mul(tx((R() - 0.5) * 3), mul(rot(R() * 7), tx((R() - 0.5) * 2)))), len: 1 + R() * 6 });
      let least = Infinity, who = -1;
      cands.forEach((c, i) => { const F0 = frameOn([c.F[1], c.F[4], c.F[7]]), cost = UPRIGHT.TURN * leanOnScreen(F0, G) + dist(placeOf(F0), ORIGIN); if (cost < least) { least = cost; who = i; } });
      const b = leastLead(cands, up);
      assert.equal(b.F, cands[who].F, 'the line the chart\'s own reckoning gives');
      assert.ok(Math.abs(b.cost - least) < 1e-5 && Math.abs(b.cost - leadCost(b.lead)) < 1e-12 && b.len === cands[who].len);
      assert.ok(Math.abs(leadCost(b.lead) - (UPRIGHT.TURN * Math.abs(b.lead.turn) + Math.abs(b.lead.h))) < 1e-12);
    }
    const through = (t, len) => ({ F: mul(mul(U, rot(t)), tx(0.4)), len }), slid = (h, len) => ({ F: mul(mul(U, ty(h)), tx(-0.3)), len });
    const upright = (x, len) => { const p = apply(mul(mul(U, rot(-Math.PI / 2)), tx(x)), ORIGIN); return { F: frameAt(p, tangentToward(p, top)), len }; };
    // a line the screen shows upright, a quarter of a unit aside, is taken before one through the middle that leans
    // by 6 degrees (0.315), and before the upright slid sideways by 0.2 along the plane, which the screen shows
    // leaning by 11 degrees (0.79)
    const a = upright(0.25, 3), pick = leastLead([through(0.105, 1), slid(0.2, 1), a], up);
    assert.equal(pick.F, a.F);
    assert.ok(Math.abs(pick.cost - Math.asinh(Math.tanh(0.25))) < 1e-9 && Math.abs(pick.lead.turn) < 1e-9, `it costs ${pick.cost}`);
    assert.ok(Math.abs(leadCost(leadUpright(through(0.105, 1).F, up)) - 0.315) < 1e-9 && Math.abs(leadCost(leadUpright(slid(0.2, 1).F, up)) - (3 * gd(0.2) + 0.2)) < 1e-9);
    // a line upright through the middle already: no lead, whatever else there is, however long it is
    const still = leastLead([through(0.02, 1), { F: mul(U, tx(1.1)), len: 7 }, a], up);
    assert.ok(still.len === 7 && still.cost < 1e-9 && still.lead.ms === 0);
    // the same cost: the shorter line (its picture comes round sooner)
    assert.equal(leastLead([through(0.3, 3), through(-0.3, 2), through(0.3, 5)], up).len, 2);
    // nothing to take
    assert.equal(leastLead([], up), null);
    assert.equal(leastLead(null, up), null);
    assert.equal(leastLead([{ F: a.F, len: 0 }, { F: null, len: 2 }], up), null, 'a line with no length, or none at all, is no line to slide along');
  }
});

test('his note of 18:40: at 238 the half-plane turns the picture by a few degrees before the slide, where the shortest line nearest the middle asked for more than 45', () => {
  const m = model('238'), A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0];
  const old = leadUpright(lineOf(m).F, up), now = uprightOf(m);
  assert.ok(degOf(Math.abs(old.turn)) > 45 && old.ms > 700, `the shortest line nearest the middle: a turn of ${degOf(old.turn)} degrees in ${old.ms} ms`);
  assert.ok(now && degOf(Math.abs(now.lead.turn)) < 5 && Math.abs(now.lead.h) < 0.2 && now.lead.ms < 420, `now: ${degOf(now.lead.turn)} degrees, ${now.lead.h} aside, ${now.lead.ms} ms`);
  assert.ok(now.look === 1 && now.asked.length === 1 && now.len < 6, `it is a line of the wider look (${now.look}), ${now.len} long`);
});

test('the half-plane as the book\'s surfaces open: the lead turns the picture by less than 12 degrees and its line stands less than 0.45 aside; it never costs more than the shortest line\'s; a wider look is made only where the lines before it cost more than its bar', () => {
  // (those of these that need more: 23∞ and o∞ turn by 14 and 22 degrees; on ooooooo, seen from the middle of its tile, no line passes nearer than 1.3, and that one turns by 24)
  const bars = { '23∞': [16, 0.45], 'o∞': [25, 0.45], 'ooooooo': [25, 1.4] };
  const looks = [0, 0, 0, 0];
  for (const t of ['237', '245', '2,3,13', '642', '433', '23∞', '24∞', '25∞', '26∞', '33∞', '2∞∞', '3∞∞', '∞∞∞', '222∞', 'o∞', '2223', '3333', '22222', 'o33', 'o2', 'oo', '*3*', '4*3', '23x', 'ooooooo']) {
    const m = model(t), A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0], kept = new Map(), tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const old = leadUpright(lineOf(m).F, up), now = uprightOf(m, A, kept), bar = bars[t] || [12, 0.45];
    assert.ok(now, `${t}: a line`);
    assert.ok(degOf(Math.abs(now.lead.turn)) < bar[0] && Math.abs(now.lead.h) < bar[1], `${t}: a turn of ${degOf(now.lead.turn).toFixed(1)} degrees and ${now.lead.h.toFixed(3)} aside (the shortest line: ${degOf(old.turn).toFixed(1)} and ${old.h.toFixed(3)})`);
    assert.ok(now.cost <= leadCost(old) + 1e-9, `${t}: ${now.cost} against ${leadCost(old)}`);
    // The looks, each reckoned here by itself: the weave's own lines; the wider look; the look wider yet. A wider
    // look is made only where the least so far costs more than FINE, one wider yet only where it costs more than
    // COARSE, each as far as its own cut; and the line taken is the least of the looks made (the first of them,
    // where two cost the same).
    const cuts = [Math.max(UPRIGHT.WIDE, UPRIGHT.LONG / now.lmin), Math.max(UPRIGHT.WIDER, UPRIGHT.LONGER / now.lmin)];
    let W0 = weave(m, null, { W0: 0.055 });
    if (!(W0.lmin > 0)) W0 = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
    const own = leastLead(candidates(m, W0, tiles, UPRIGHT.NEAR), up), c0 = own ? own.cost : Infinity;
    const wide = (i) => { const b = leastLead(candidates(m, kept.get(cuts[i]) || weave(m, null, { W0: 0.055, simple: false, CUT: cuts[i], FADE0: cuts[i] - 0.1 }), tiles, UPRIGHT.NEAR_WIDE), up); return b ? b.cost : Infinity; };
    const c1 = c0 > UPRIGHT.FINE ? wide(0) : Infinity, sofar = Math.min(c0, c1), c2 = sofar > UPRIGHT.COARSE ? wide(1) : Infinity;
    const want = (c0 > UPRIGHT.FINE ? 1 : 0) + (sofar > UPRIGHT.COARSE ? 1 : 0), least = Math.min(c0, c1, c2), look = c0 <= least + 1e-9 ? 0 : c1 <= least + 1e-9 ? 1 : 2;
    assert.ok(now.asked.length === want && now.made.length === want && now.asked.every((c, i) => Math.abs(c - cuts[i]) < 1e-12), `${t}: its own lines cost ${c0}, with the wider look ${sofar}: ${want} wider looks are due, at ${cuts.slice(0, want)}; asked ${now.asked}`);
    assert.ok(Math.abs(now.cost - least) < 1e-9 && now.look === look, `${t}: the looks cost ${c0}, ${c1}, ${c2}; taken: look ${now.look} at ${now.cost}`);
    assert.ok(now.len <= UPRIGHT.LEN_MAX && now.reach <= UPRIGHT.DEEP, `${t}: ${now.len} long, climbs ${now.reach}`);
    looks[now.look]++; if (want === 2 && now.look < 2) looks[3]++;
  }
  // (each case is among these: a line of the weave itself, of the wider look, of the look wider yet; and a look
  // wider yet that found nothing better)
  assert.ok(looks.every((n) => n >= 1), `the looks taken: ${looks.slice(0, 3)}; a look wider yet that gave no better line: ${looks[3]}`);
});

test('the same picture, the same line, whatever was asked before: a wider weave kept from an earlier ask gives a line only when that line stands upright through the middle already', () => {
  let tried = 0, lost = 0;
  for (const t of ['3333', '4*3', '222222', 'o33']) for (const [a, d, b] of [[0.05, 0.1, 0.4], [0.08, 0, 0]]) {
    // (a picture moved a little from the way it opens: the weave's own line now needs a small lead, no more than FINE)
    const m = model(t);
    shift(m, mul(rot(a), mul(rot(b), mul(tx(d), rot(-b))))); settle(m);
    const A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0], tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const now = uprightOf(m, A);
    assert.ok(now.asked.length === 0 && now.look === 0 && now.cost > 0.05 && now.cost <= UPRIGHT.FINE, `${t}: the weave's own line, at a cost of ${now.cost}; asked ${now.asked}`);
    // (wider weaves, as an earlier ask for this surface would have left them: they hold a line that costs less)
    const kept = new Map([Math.max(UPRIGHT.WIDE, UPRIGHT.LONG / now.lmin), Math.max(UPRIGHT.WIDER, UPRIGHT.LONGER / now.lmin)].map((cut) => [cut, weave(m, null, { W0: 0.055, simple: false, CUT: cut, FADE0: cut - 0.1 })]));
    let less = null;
    for (const W of kept.values()) { const c = leastLead(candidates(m, W, tiles, UPRIGHT.NEAR_WIDE), up); if (c && (!less || c.cost < less.cost)) less = c; }
    assert.ok(less && less.cost < now.cost - 1e-3 && less.cost > 100 * UPRIGHT.STILL, `${t}: a kept weave holds a line at a cost of ${less && less.cost}, the weave's own costs ${now.cost}`);
    // it is not taken: the line is the one this picture gets with nothing kept
    const then = uprightOf(m, A, kept);
    assert.ok(then.F.every((x, i) => x === now.F[i]) && then.len === now.len && then.cost === now.cost && then.look === 0 && then.made.length === 0, `${t}: with wider weaves kept, a line ${then.len} long at a cost of ${then.cost} (with none: ${now.len} long, ${now.cost})`);
    // but once that other line stands upright through the middle (as after Play has slid along it), it is the
    // line taken, and no lead is left to make: with the weaves kept. (With none kept it is found only where the
    // lines before it cost enough for its weave to be made: counted below.)
    shift(m, less.lead.step(0, 1)); settle(m);
    const stood = uprightOf(m, A, kept), bare = uprightOf(m, A);
    assert.ok(stood.cost < UPRIGHT.STILL && stood.lead.ms === 0 && Math.abs(stood.len - less.len) < 1e-9 && stood.look >= 1 && stood.made.length === 0, `${t}: the line stood upright: asked with the weaves kept, a line ${stood.len} long (it is ${less.len}) at a cost of ${stood.cost}, look ${stood.look}`);
    tried++; if (!(bare.cost < UPRIGHT.STILL)) lost++;
  }
  assert.ok(tried === 8 && lost >= 2, `of ${tried} such pictures, on ${lost} the line that stands upright is not found again with nothing kept: there Play, stopped and set going again, would make a second lead`);
});

test('the line the half-plane takes is a closed line of the length it says, and one the picture can follow: after its lead it stands upright through the middle; along its length the middle climbs no cusp deeper than DEEP; and a length on, the picture is the one it was', () => {
  let deepest = -Infinity;
  // (the last six: with every cut's length and twist moved, as the sliders move them)
  for (const [t, len, tw] of [['238'], ['237'], ['245'], ['23∞'], ['24∞'], ['25∞'], ['26∞'], ['2∞∞'], ['33∞'], ['∞∞∞'], ['o∞'], ['o*∞'], ['2223'], ['o33'], ['oo'], ['22222'], ['*3*'], ['23x'], ['4*3'],
    ['2223', 2.4, -0.8], ['o∞', 0.9, 0.6], ['∞∞∞∞', 1.7, 0.37], ['o33', 3.1, 0.5], ['222∞', 0.6, 0.25], ['oo', 1.2, -0.4]]) {
    const m = tuned(t, len, tw), kept = new Map(), pick = uprightOf(m, defaultUhpAngle(m), kept), L = pick.lead;
    assert.ok(pick.len > 0.5, `${t}: a closed line`);
    // the lead, as the page makes it: eased, a frame at a time
    if (L.ms > 0) { const N = Math.max(2, Math.round(L.ms / 16.7)); let e0 = 0; for (let k = 1; k <= N; k++) { const u = k / N, e = k === N ? 1 : u * u * (3 - 2 * u); shift(m, L.step(e0, e)); stand(m); e0 = e; } }
    // now the line is the half-plane's upright through the middle: asked again, with the wider weaves that were
    // made kept as the page keeps them, nothing is left to do, and no weave is made (Play, stopped and set going
    // again, goes on along the same line with no second lead)
    const again = uprightOf(m, defaultUhpAngle(m), kept);
    assert.ok(again.cost < 1e-6 && again.lead.ms < 361 && again.made.length === 0 && Math.abs(again.len - pick.len) < 1e-9, `${t}: asked again after the lead, a lead that costs ${again.cost} along a line ${again.len} long (it was ${pick.len}); weaves made: ${again.made}`);
    // the zoom: one length along F1, a frame's step at a time
    settle(m);
    const before = points(m), F1i = inv(L.F1);
    let deep = cuspDepth(m), done = 0;
    while (done < pick.len - 1e-12) { const step = Math.min(0.0075, pick.len - done); shift(m, mul(L.F1, mul(tx(step), F1i))); stand(m); done += step; deep = Math.max(deep, cuspDepth(m)); }
    settle(m);
    const got = apart(before, points(m));
    assert.ok(got.worst < SAME && got.n > 0, `${t}: after a length (${pick.len.toFixed(3)}) of zoom the picture is ${got.worst} off the one it was (${got.n} points)`);
    // (the page lets the middle go CUSP_DEPTH_MAX deep and refuses a step past it: a slide along a line that
    // climbed higher would stop there. The first cut of this rule took such lines on 23∞, 2∞∞, 25∞ and 26∞.)
    assert.ok(!(deep > UPRIGHT.DEEP + 1e-6) && UPRIGHT.DEEP < CUSP_DEPTH_MAX - 0.25, `${t}: the middle climbs ${deep} into a cusp on the way`);
    assert.ok(typeof pick.reach === 'number' && pick.reach <= UPRIGHT.DEEP && (deep <= pick.reach + 1e-6 || !Number.isFinite(pick.reach)), `${t}: it climbs ${deep}, and the line was said to climb ${pick.reach}`);
    deepest = Math.max(deepest, deep);
  }
  assert.ok(deepest > 1, `some line of these does climb a cusp (${deepest}): the limit is at work`);
});

test('where every line is too long or climbs a cusp too deep, the least of them is taken all the same (look -1): a slide that stops is more than no slide', () => {
  const was = { ...UPRIGHT };
  try {
    for (const [t, set] of [['23∞', { DEEP: -1 }], ['238', { LEN_MAX: 0.1 }], ['2∞∞', { LEN_MAX: 0.1 }]]) {
      const m = model(t), A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0], tiles = scene(m, 3.6, { cache: false }).tiles || [];
      Object.assign(UPRIGHT, was);
      const W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
      const all = leastLead(candidates(m, W, tiles, UPRIGHT.NEAR, Infinity, Infinity), up), free = uprightOf(m, A);
      Object.assign(UPRIGHT, set);
      const pick = uprightOf(m, A);
      assert.ok(candidates(m, W, tiles, UPRIGHT.NEAR).length === 0 && candidates(m, W, tiles, UPRIGHT.NEAR, Infinity, Infinity).length > 3, `${t}: no line is let through`);
      assert.ok(pick && pick.look === -1 && pick.len > 0.5 && free.look >= 0, `${t}: a line all the same, look ${pick && pick.look} (with the limits as they are: look ${free.look})`);
      const own = leastLead(candidates(m, (() => { let w = weave(m, null, { W0: 0.055 }); if (!(w.lmin > 0)) w = W; return w; })(), tiles, UPRIGHT.NEAR, Infinity, Infinity), up);
      assert.ok(Math.abs(pick.cost - own.cost) < 1e-12 && pick.len === own.len && all.cost <= own.cost + 1e-9, `${t}: the least of the weave's own lines (${own.cost}); it costs ${pick.cost}`);
    }
  } finally { Object.assign(UPRIGHT, was); }
  assert.deepEqual({ ...UPRIGHT }, was);
});

test('cuspReach: how deep a class\'s line climbs a cusp is what the middle of the picture reads when it is slid along the line', () => {
  // (222∞, ∞∞∞∞ and o∞∞ are of two tiles, with a cusp on the second; the last four have their cuts' lengths and
  // twists moved, so that a tile's two sides are no mirror images of one another; and of 22∗∞ so moved, among the
  // first twelve classes is one that crosses the cusp's tile on one of its two sides only, a little further from
  // the cusp on the other: a reach reckoned from one side of each tile says too little of it)
  for (const [t, len0, tw] of [['23∞'], ['∞∞∞'], ['2∞∞'], ['o∞'], ['222∞'], ['∞∞∞∞'], ['o∞∞'], ['∞∞∞∞', 1.7, 0.37], ['o∞', 0.9, 0.6], ['222∞', 1.5, 0.25], ['22∗∞', 2.9, 0.3]]) {
    // (classes up to 2.6 times the shortest; with the cuts moved, where the shortest is short, up to 5 times)
    const cut = len0 ? 5 : 2.6, m = tuned(t, len0, tw), W = weave(m, null, { W0: 0.055, simple: false, CUT: cut, FADE0: cut - 0.1 }), reach = cuspReach(m, W);
    assert.equal(reach.length, W.classes.length);
    const seen = new Set();
    let tried = 0, high = 0;
    for (const l of linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2)) {
      if (seen.has(l.k) || tried >= 12) continue;
      seen.add(l.k); tried++;
      const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, m2 = tuned(t, len0, tw);
      // (the line's foot is brought to the middle with the line along the x-axis; then the picture is slid along
      // it, a step at a time, over the line's whole length)
      shift(m2, inv(frameOn(l.n))); stand(m2);
      let deep = cuspDepth(m2), done = 0;
      while (done < len - 1e-12) { const step = Math.min(0.01, len - done); shift(m2, tx(-step)); stand(m2); done += step; deep = Math.max(deep, cuspDepth(m2)); }
      assert.ok(deep <= reach[l.k] + 1e-9, `${t}, a class ${len.toFixed(2)} long: read ${deep}, said ${reach[l.k]}`);
      if (reach[l.k] > 0.5) { high++; assert.ok(Math.abs(deep - reach[l.k]) < 2e-3, `${t}, a class ${len.toFixed(2)} long: read ${deep}, said ${reach[l.k]}`); }
    }
    assert.ok(tried >= 5, `${t}${len0 ? ', its cuts moved' : ''}: ${tried} classes tried`);
    if (t === '23∞') assert.ok(high >= 1, 'and of 23∞ some climb more than 0.5');
  }
  // no cusp, nothing to climb
  { const m = model('238'), W = weave(m, null, { W0: 0.055 }), reach = cuspReach(m, W); assert.ok(reach.length === W.classes.length && reach.every((d) => d === -Infinity)); }
});

test('from a picture a hand has left anywhere, 238 turns by a few degrees: sixty pictures', () => {
  const m = model('238'), kept = new Map();
  let seed = 11, worst = 0, sum = 0, aside = 0;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 60; i++) {
    shift(m, mul(rot(R() * 7), mul(tx(R() * 1.5), rot(R() * 7)))); settle(m);
    const p = uprightOf(m, 0, kept);
    assert.ok(p, 'a line');
    const turn = degOf(Math.abs(p.lead.turn));
    worst = Math.max(worst, turn); sum += turn; aside = Math.max(aside, Math.abs(p.lead.h));
  }
  assert.ok(worst < 8 && sum / 60 < 3 && aside < 0.6, `the largest turn ${worst.toFixed(1)} degrees, ${(sum / 60).toFixed(1)} on average; ${aside.toFixed(3)} aside at the most`);
});
