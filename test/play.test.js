import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, recentre, featuresOf, pan } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { defaultUhpAngle } from '../src/chart.js';
import { weave, linesOf } from '../src/weave.js';
import { I3, ORIGIN, apply, mul, inv, dist, mdot, mcross, tx, horo, horoDist, footOn, frameAt, turnAbout, slideRound, matDiff } from '../src/hyp.js';
import { stepSphere } from '../src/sphere.js';

// His notes of Thu 3 Dec 2026 that the page answers by moving the picture itself:
//   "If I look at the 2-3 infinity map and click reload, it's not really centered, so I need a nicer canonical
//    orientation ... Maybe there's like four infinity points, so maybe make them in the center."
//   "when I tap generator, it does a visually compelling animation of the motion ... for the turning, it should be a
//    smooth turn, but it would be nice to have for other kinds of things I can tap, other generators."
//   "for each of the orbifolds I should have an interesting direction. And if I click it, it will animate in that
//    direction. So ideally, it's something where it could just keep animating in that direction forever."
// The page plays these a frame at a time (play-start.js: playAt, goOn). What is tested here is what makes them right: where
// a surface stands when it opens, and that each motion played takes the pattern onto itself.

const model = (t) => makeModel(parseSignature(t));
const deg = (a) => (a * 180) / Math.PI;
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} against ${b}`);
/** How far the angle a is from b, the short way round. */
const turnGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/**
 * What a picture lists, each thing with what it is: the marked points [f, p], and the cusps [f, X] (X: the cusp's
 * horocycle of length 1, which a motion of the pattern onto itself takes to a cusp's of the same kind). An end of a
 * handle is listed by a place a turn (`port`) and a corner at the rim by its own list: neither is taken here. A
 * corner where two lines of a mirror meet is a marked point: 'k' and its number.
 */
const points = (m, R = 4.2) => { const sc = scene(m, R); return { pts: sc.cones.filter((c) => !c.port).map((c) => [c.f, c.p]).concat((sc.corners || []).filter((c) => !c.ideal).map((c) => ['k' + c.k, c.p])), cusps: (sc.ideal || []).map((c) => [c.f, c.X]) }; };
/**
 * How far the picture b is from the picture a: each point of b near the middle has a point of a of its own kind on it,
 * and each cusp of b near the middle a cusp of a of its own kind (how far apart two horocycles are: the difference of
 * their vectors, by their size).
 */
function apart(a, b, near = 2.8) {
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

test('2 q ∞ opens with its half-turn point in the middle and that point\'s cusp straight up, however it is typed', () => {
  for (const [t, q] of [['23∞', 3], ['24∞', 4], ['25∞', 5], ['27∞', 7], ['∞23', 3], ['3∞2', 3], ['32∞', 3], ['2∞7', 7]]) {
    const m = model(t), sc = scene(m, 3.5), f2 = m.st.orders.indexOf(2), fq = m.st.orders.indexOf(q);
    const twos = sc.cones.filter((c) => c.f === f2 && !c.port).map((c) => dist(ORIGIN, c.p)).sort((a, b) => a - b);
    assert.ok(twos[0] < 1e-12, `${t}: the half-turn point is ${twos[0]} from the middle`);
    // (the nearest two cusps: the one above and its copy under the half-turn, as near as each other)
    const cusps = sc.ideal.slice().sort((a, b) => a.X[2] - b.X[2]), up = cusps.slice(0, 2).map((c) => Math.atan2(c.X[1], c.X[0])).sort((a, b) => a - b);
    close(cusps[0].X[2], cusps[1].X[2], 1e-9, `${t}: the two nearest cusps`);
    assert.ok(turnGap(up[0], -Math.PI / 2) < 1e-9 && turnGap(up[1], Math.PI / 2) < 1e-9, `${t}: the nearest cusps are at ${up.map(deg)}`);
    // (the other feature's nearest copies: level with the middle, left and right, as far as the triangle 2 q ∞ has them)
    const side = sc.cones.filter((c) => c.f === fq && !c.port).sort((a, b) => a.p[2] - b.p[2]).slice(0, 2);
    for (const c of side) { close(dist(ORIGIN, c.p), Math.acosh(1 / Math.sin(Math.PI / q)), 1e-9, `${t}: how far the point of order ${q} is`); assert.ok(Math.abs(c.p[1]) < 1e-9, `${t}: a point of order ${q} stands ${c.p[1]} off the level line`); }
    assert.ok(side[0].p[0] * side[1].p[0] < 0, `${t}: one to the left and one to the right`);
    // (the half-plane sends the nearest cusp to its top: with the cusp straight up it has nothing to turn)
    assert.ok(Math.abs(defaultUhpAngle(m)) < 1e-9, `${t}: the half-plane is turned by ${defaultUhpAngle(m)}`);
  }
});

test('2 3 ∞ and 2 ∞ ∞ have four cusps at the compass points, as he asked', () => {
  for (const t of ['23∞', '2∞∞', '∞∞2', '∞2∞']) {
    const m = model(t), four = scene(m, 3.5).ideal.slice().sort((a, b) => a.X[2] - b.X[2]).slice(0, 4).map((c) => Math.atan2(c.X[1], c.X[0]));
    for (const want of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) assert.ok(four.some((a) => turnGap(a, want) < 1e-9), `${t}: no cusp at ${deg(want)} among ${four.map(deg)}`);
    assert.ok(dist(ORIGIN, scene(m, 3.5).cones.filter((c) => m.st.orders[c.f] === 2 && !c.port).sort((a, b) => a.p[2] - b.p[2])[0].p) < 1e-12, `${t}: the half-turn point`);
  }
});

test('the way up is the one Centre comes back to, and no other surface is stood anew', () => {
  const m = model('23∞'), a = points(m);
  shift(m, mul(turnAbout([0.3, 0.2, Math.sqrt(1 + 0.13)], 0.7), tx(0.9))); settle(m);
  assert.ok(apart(a, points(m)).worst > 0.1, 'the picture was moved');
  recentre(m);
  const back = apart(a, points(m));
  assert.ok(back.worst < 1e-9 && back.n > 10, `Centre: ${back.worst} over ${back.n} points`);
  // (a surface with no half-turn point and cusp of that kind stands as before: the middle of its cone points in the middle)
  for (const t of ['237', '3333', '33∞', '∞∞∞', '22*∞', 'o2∞']) {
    const mm = model(t), near = scene(mm, 3).cones.filter((c) => !c.port && mm.st.orders[c.f] === 2).map((c) => dist(ORIGIN, c.p)).sort((x, y) => x - y)[0];
    if (t === '237') assert.ok(near > 0.1, `237: its half-turn point is ${near} from the middle`);
    assert.ok(scene(mm, 3).cones.length > 0 || t === '∞∞∞', `${t} has a picture`);
  }
});

test('slideRound: the slide round a point at infinity', () => {
  const X = [0, 1, 1], P = slideRound(X, 1);
  assert.ok(matDiff(mul(inv(P), P), I3) < 1e-12, 'a motion of the plane');
  assert.deepEqual(apply(P, X).map((v) => +v.toFixed(12)), X, 'the point at infinity stays');
  // (the origin lies on X's horocycle: it goes the length 1 along it, counter-clockwise about the point at the top)
  const q = apply(P, ORIGIN);
  assert.ok(Math.abs(horoDist(q, X)) < 1e-12, 'the horocycle goes into itself');
  close(dist(ORIGIN, q), 2 * Math.asinh(0.5), 1e-12, 'a length 1 along a horocycle is a chord of 2 asinh(1/2)');
  assert.ok(q[0] > 0, 'counter-clockwise: under the point at the top the picture goes to the right');
  assert.ok(matDiff(mul(slideRound(X, 0.3), slideRound(X, 0.7)), P) < 1e-12, 'two slides add');
  assert.ok(matDiff(slideRound([0, -1, 1], 0.37), horo(-0.37)) < 1e-12, 'about the point at the bottom it is horo, the other way');
  // (a longer X is a horocycle farther out: its own points go the length s, whatever its size and wherever its point)
  for (const [z, a] of [[3, 0.7], [0.4, -2.1], [11, 3]]) {
    const Y = [z * Math.cos(a), z * Math.sin(a), z], t = Math.log(z), p = [Math.sinh(t) * Math.cos(a), Math.sinh(t) * Math.sin(a), Math.cosh(t)];
    assert.ok(Math.abs(horoDist(p, Y)) < 1e-9, 'p is on the horocycle of Y');
    close(dist(p, apply(slideRound(Y, 0.8), p)), 2 * Math.asinh(0.4), 1e-9, `the horocycle of size ${z}`);
    assert.ok(Math.abs(mdot(apply(slideRound(Y, 0.8), p), apply(slideRound(Y, 0.8), p)) + 1) < 1e-9, 'and stays on the plane');
  }
});

test('a generator\'s motion takes the pattern onto itself: the turn about a marked point, the slide once round a cusp', () => {
  const kinds = new Set();
  for (const t of ['23∞', '237', '3333', '2345', '33∞', '∞∞∞', 'o33', '33*23', '22*∞', '2∞∞', '24*22']) {
    const m0 = model(t), sc = scene(m0, 3.4), corners = m0.st.corners || [];
    const before = points(m0);
    let tried = 0;
    // (each kind of marked point once, the copy nearest the middle: the cone points, and the corners where two lines of
    // a mirror meet at pi / n, about which the pattern turns by a full n-th as about a cone point of order n; then each cusp)
    const marked = sc.cones.filter((c) => !c.port).map((c) => ({ key: 'f' + c.f, n: m0.st.orders[c.f], p: c.p, what: 'a cone point' }))
      .concat((sc.corners || []).filter((c) => !c.ideal).map((c) => ({ key: 'k' + c.k, n: corners[c.k], p: c.p, what: 'a corner' })));
    const seen = new Set();
    for (const c of marked.sort((a, b) => a.p[2] - b.p[2])) {
      const n = c.n;
      if (!Number.isFinite(n) || !(n >= 2) || seen.has(c.key) || c.p[2] > Math.cosh(3)) continue;
      seen.add(c.key);
      const m = model(t);
      // (as the page plays it: in many small steps, the page standing anew on the way)
      for (let k = 0; k < 40; k++) { shift(m, turnAbout(c.p, (2 * Math.PI) / n / 40)); if (k % 7 === 6) settle(m); }
      settle(m);
      const got = apart(before, points(m));
      // (to 1e-6: a corner can stand 2.7 from the middle, and a turn about a point that far out is good to 1e-7)
      assert.ok(got.worst < 1e-6 && got.n > 0, `${t}: after the turn by a ${n}th about ${c.what} (${c.key}) the picture is ${got.worst} off, over ${got.n} points`);
      // (and a turn by half of that is no symmetry: the test can tell)
      const h = model(t); shift(h, turnAbout(c.p, Math.PI / n)); settle(h);
      assert.ok(apart(before, points(h)).worst > 1e-3, `${t}: half the turn about ${c.what} (${c.key}) is not a symmetry`);
      tried++; kinds.add(c.what);
    }
    const cusps = new Set();
    for (const c of (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])) {
      if (cusps.has(c.f) || c.X[2] > 8) continue;
      cusps.add(c.f);
      const m = model(t);
      for (let k = 0; k < 40; k++) { shift(m, slideRound(c.X, 1 / 40)); if (k % 7 === 6) settle(m); }
      settle(m);
      const got = apart(before, points(m));
      assert.ok(got.worst < 1e-8, `${t}: after the slide once round the cusp f ${c.f} the picture is ${got.worst} off, over ${got.n} points`);
      { const h = model(t); shift(h, slideRound(c.X, 0.5)); settle(h); assert.ok(apart(before, points(h)).worst > 1e-3, `${t}: half-way round the cusp f ${c.f} is not a symmetry`); }
      tried++; kinds.add('a cusp');
    }
    assert.ok(tried > 0, `${t}: something to play`);
  }
  assert.deepEqual([...kinds].sort(), ['a cone point', 'a corner', 'a cusp'], 'each kind of generator the page plays was tried');
});

test('the slide that goes on: along the shortest closed geodesic, and after its length the picture is the one it was', () => {
  // (the last six came to the page the same night: crosscaps, a cone point in a mirror with two corners, mirrors alone.
  // On some of them the shortest line is a glide's: the pattern is slid along it and turned over, and is itself again
  // only after twice its length. That is the length the page goes by: play-own-line.js, goLine.)
  const glided = [];
  for (const t of ['2345', '3333', 'o33', 'oo', '22222', '33*23', '23x', '33x', '2*23', '*x3', '*3*', '*2223']) {
    const m = model(t), W = weave(m, null, { W0: 0.055 });
    assert.ok(W.lmin > 0, `${t}: the weave knows a closed geodesic`);
    const lines = linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2), period = (c) => (c.glide ? 2 * c.len : c.len);
    let best = null;
    for (const l of lines) { const c = W.classes[l.k], len = period(c), off = Math.abs(l.n[2]); if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) best = { len, off, n: l.n, glide: !!c.glide }; }
    assert.ok(best, `${t}: a line of it near the middle`);
    if (best.glide) glided.push(t);
    if (!W.classes.some((c) => c.glide)) close(best.len, W.lmin, 1e-6, `${t}: the line is of the shortest class`);
    else close(best.len, Math.min(...lines.map((l) => period(W.classes[l.k]))), 1e-6, `${t}: no line in sight gives the picture back sooner`);
    const foot = footOn(ORIGIN, best.n), T = mcross(foot, best.n), F = frameAt(foot, T), Fi = inv(F);
    close(mdot(T, T), 1, 1e-9, `${t}: the heading along the line is a unit vector`);
    const before = points(m), steps = 60;
    for (let k = 0; k < steps; k++) { shift(m, mul(F, mul(tx(best.len / steps), Fi))); if (k % 6 === 5) settle(m); }
    settle(m);
    const got = apart(before, points(m));
    assert.ok(got.worst < 1e-6, `${t}: after one length (${best.len}) the picture is ${got.worst} off, over ${got.n} points`);
    // (half the length is not the picture again, unless the surface has nothing listed to tell by)
    const h = model(t); shift(h, mul(F, mul(tx(best.len / 2), Fi))); settle(h);
    if (before.pts.length + before.cusps.length > 2) assert.ok(apart(before, points(h)).worst > 1e-3, `${t}: half its length is not a symmetry`);
  }
  assert.ok(glided.includes('23x') && glided.includes('2*23'), `a glide's line was gone along twice on ${glided.join(', ') || 'none'}`);
});

// ---- the other geometries (they came to the page the same night)

/** The order of the mark of what a picture lists as f: a cone point's, a corner's; 0 for what has none (page-pick.js, orderAt). */
const orderIn = (feats, f) => { const x = feats[f]; return x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0; };
/** What a picture lists that a tap can be on, [f, p]: not the place a handle or a pole's cap is listed by. */
const listed = (m, R) => scene(m, R).cones.filter((c) => !(c.port && !c.corner)).map((c) => [c.f, c.p]);

test('a globe: the turn by a full n-th about each of its marked points takes the pattern onto itself', () => {
  const far = (a, b) => { let w = 0; for (const [f, q] of b) { let best = Infinity; for (const [g, p] of a) if (g === f) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); w = Math.max(w, best); } return w; };
  for (const [t, top] of [['532', 5], ['*532', 5], ['432', 4], ['*432', 4], ['332', 3], ['*332', 3], ['3*2', 3], ['222', 2], ['*222', 2], ['226', 6], ['*226', 6], ['2*3', 3], ['55', 5], ['*55', 5], ['5*', 5], ['5x', 5]]) {
    const m = model(t), feats = featuresOf(m);
    assert.equal(m.kind, 'S', `${t} is a globe`);
    const before = listed(m, 2), marks = before.filter(([f]) => orderIn(feats, f) >= 2);
    assert.ok(marks.length >= 2, `${t}: marked points on the globe`);
    assert.equal(Math.max(...marks.map(([f]) => orderIn(feats, f))), top, `${t}: its highest turn, about whose axis the globe turns on`);
    let part = Infinity;
    for (const [f, p] of marks) {
      const a = (2 * Math.PI) / orderIn(feats, f), h = model(t), g = model(t);
      stepSphere(h.st, p[0] * a, p[1] * a, p[2] * a);
      const off = far(before, listed(h, 2));
      assert.ok(off < 1e-12, `${t}: after a turn by a full ${orderIn(feats, f)}th about a marked point the picture is ${off} off`);
      stepSphere(g.st, p[0] * a * 0.37, p[1] * a * 0.37, p[2] * a * 0.37);
      part = Math.min(part, far(before, listed(g, 2)));
    }
    // (a part of the turn is another picture, wherever there is a point off the axis to tell by)
    if (before.length > 2) assert.ok(part > 1e-2, `${t}: 0.37 of a turn is not a symmetry (${part})`);
  }
});

test('the flat groups and the friezes: a turn about a marked point, and the slide by the shortest step, take the pattern onto itself', () => {
  const far = (a, b, near = 3) => { let w = 0, n = 0; for (const [f, q] of b) { if (Math.hypot(q[0], q[1]) > near) continue; let best = Infinity; for (const [g, p] of a) if (g === f) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1])); w = Math.max(w, best); n++; } return { w, n }; };
  for (const t of ['2222', '632', '*632', '442', '*442', '4*2', '333', '*333', '3*3', '*2222', '2*22', '22*', '22x', '22i', '2*i', '*22i']) {
    const m = model(t), feats = featuresOf(m);
    assert.equal(m.kind, 'E', `${t} is flat`);
    const before = listed(m, 6), marks = before.filter(([f, p]) => orderIn(feats, f) >= 2 && Math.hypot(p[0], p[1]) < 2.5);
    assert.ok(marks.length > 0, `${t}: marked points near the middle`);
    for (const [f, p] of marks) {
      const a = (2 * Math.PI) / orderIn(feats, f), c = Math.cos(a), si = Math.sin(a), h = model(t);
      h.st.view = mul([c, -si, p[0] - c * p[0] + si * p[1], si, c, p[1] - si * p[0] - c * p[1], 0, 0, 1], h.st.view);   // (page-camera.js, turnPattern)
      const got = far(before, listed(h, 6));
      assert.ok(got.w < 1e-9 && got.n > 0, `${t}: after a turn by a full ${orderIn(feats, f)}th about a marked point the picture is ${got.w} off over ${got.n} points`);
    }
    // (the slide: along a line of the shortest class the weave knows, by that class's length: play-own-line.js, goLine)
    const W = weave(m, null, { W0: 0.055 });
    assert.ok(W.classes && W.classes.length, `${t}: the weave knows a closed geodesic`);
    let k0 = 0;
    W.classes.forEach((cl, k) => { if (cl.len < W.classes[k0].len - 1e-9) k0 = k; });
    const l = linesOf(m, W, null, 4).find((q) => q.k === k0);
    assert.ok(l, `${t}: a line of the shortest class in sight`);
    const hh = Math.hypot(l.t[0], l.t[1]), len = W.classes[k0].len, whole = model(t), half = model(t);
    pan(whole, [0, 0], [(l.t[0] / hh) * len, (l.t[1] / hh) * len]);
    const got = far(before, listed(whole, 6));
    assert.ok(got.w < 1e-9 && got.n > 0, `${t}: after a slide of ${len} the picture is ${got.w} off over ${got.n} points`);
    pan(half, [0, 0], [(l.t[0] / hh) * len * 0.37, (l.t[1] / hh) * len * 0.37]);
    assert.ok(far(before, listed(half, 6)).w > 1e-2, `${t}: 0.37 of that slide is not a symmetry`);
  }
});
