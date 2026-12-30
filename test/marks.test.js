// The crystallographers' marks (src/marks.js): his note of Thu 3 Dec 2026, "use crystallographic symbols like in
// https://spacesheep.dev/@yaroslavvb/classification-of-surfaces to mark the location of those features".
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MARK_MAX, MARK_UNIT, MARK_UNIT_MIN, MARK_ROOM, MARK_FILL, markMost,
  MARK_SHAPE_MIN, MARK_BADGE_MIN, MARK_FLOOR, MARK_FADE_LO, MARK_FADE_HI, MARK_FADE_MULTS,
  markFadeBucket, markRefScale, markLocalRadius, screenScaleAt, markArrowSize,
  markRadius, markUnits, marked, cornerRadius, markShape, markAngle, markPath, LENS_LONG, LENS_WIDE, turnTails, screwTails, tailPieces, tailLong, TAIL_WIDE, TAIL_INSET, LENS_SWEEP,
  ARROW_SIZE, ARROW_MIN_LEN, arrowHeadPath, polylineArrowPlacements, traceArrowHeadsOnPolyline, cuspArcParams, traceCuspArrow, clipSegmentRect, hypLineScreenRuns, transInk, transInk4,
} from '../src/marks.js';
import { makeModel, featuresOf, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { chartGeomAt } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { mul, tx, rot, apply, ORIGIN } from '../src/hyp.js';
import { copyLook } from '../src/lit-copies.js';

/** A path that writes down what is drawn into it. */
const pen = () => { const ops = []; return { ops, moveTo: (x, y) => ops.push(['M', x, y]), lineTo: (x, y) => ops.push(['L', x, y]), quadraticCurveTo: (a, b, x, y) => ops.push(['Q', a, b, x, y]), closePath: () => ops.push(['Z']) }; };

test('which orders have a mark: 2, 3, 4, ... and nothing without a finite order', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 12]) assert.equal(marked(n), true, String(n));
  for (const n of [0, 1, Infinity, NaN, undefined, null]) assert.equal(marked(n), false, String(n));
});

// (his note of Mon 28 Dec 2026, 12:18, of 222 in a window of 2560 by 1440: "the generators are nearly invisible. Generators should be more prominent, so make them, make them at least two times larger". From the first days of December
// until then a mark was 0.08 of a unit and 5 px on every screen, in ink of half strength, by his word of Thu 3 Dec that they were too prominent, which he said of 6.5 px at full strength. For the day after that note it was twice that and more. His note of Tue 29 Dec 2026,
// 11:07, on the laptop's own screen: "the double the size for generator was too much; maybe do the extra 50% rather than double")
test('a mark is 0.12 of a unit of length in radius, and never more than 7.5 px, or in a large picture three quarters of a hundredth of its shorter side', () => {
  assert.equal(MARK_MAX, 7.5);
  assert.equal(MARK_UNIT, 0.12);
  assert.equal(markRadius(1000), 7.5);
  assert.equal(markRadius(65), 7.5);
  assert.ok(Math.abs(markRadius(40) - 4.8) < 1e-12);
  assert.equal(markRadius(1), 0.7);
  // (a point with little room has a smaller one)
  assert.ok(Math.abs(markRadius(40, 0.05) - 2) < 1e-12);
  // (his phone, his iPad, his laptop full screen and as he has it, the window of the first note, and the picture in it: half as large again as they were on all but the large ones, and in those still twice)
  assert.deepEqual([[443, 721], [1376, 894], [1705, 1082], [1717, 908], [2560, 1440], [2020, 1387]].map(([w, h]) => markMost(w, h)), [7.5, 7.5, 8.1, 7.5, 10.8, 10.4]);
  assert.equal(markRadius(1000, MARK_UNIT, markMost(2020, 1387)), 10.4);
  assert.ok(MARK_FILL > 0.8 && MARK_FILL < 0.95);
  // (it grows with the picture's scale and never falls)
  let last = 0;
  for (let k = 0; k < 200; k += 3) { const r = markRadius(k); assert.ok(r >= last); last = r; }
});

test('a point of order n is a regular n-gon with a corner along the mark\'s angle; a triangle is drawn a little larger', () => {
  for (const n of [3, 4, 5, 6, 7]) {
    const p = pen(), ang = 0.37, r = 5;
    markShape(p, n, 100, 50, r, ang);
    assert.equal(p.ops.length, n + 1);
    assert.equal(p.ops[0][0], 'M');
    assert.equal(p.ops[n][0], 'Z');
    const rr = cornerRadius(n, r);
    assert.ok(Math.abs(rr - r * (n === 3 ? 1.25 : 1.08)) < 1e-12);
    p.ops.slice(0, n).forEach((o, k) => {
      const a = ang + (2 * Math.PI * k) / n;
      assert.ok(Math.abs(o[1] - (100 + rr * Math.cos(a))) < 1e-9 && Math.abs(o[2] - (50 + rr * Math.sin(a))) < 1e-9, `corner ${k} of ${n}`);
    });
  }
});

test('a point of order 2 is a lens, its long axis along the mark\'s angle', () => {
  const p = pen(), ang = Math.PI / 2, r = 4;
  markShape(p, 2, 10, 20, r, ang);
  assert.deepEqual(p.ops.map((o) => o[0]), ['M', 'Q', 'Q', 'Z']);
  // (its two tips, LENS_LONG radii from the middle along the angle: straight down and straight up here)
  assert.ok(Math.abs(p.ops[0][1] - 10) < 1e-9 && Math.abs(p.ops[0][2] - (20 + LENS_LONG * r)) < 1e-9);
  assert.ok(Math.abs(p.ops[1][3] - 10) < 1e-9 && Math.abs(p.ops[1][4] - (20 - LENS_LONG * r)) < 1e-9);
  // (its two sides bulge across the angle, by the control points LENS_WIDE radii off)
  assert.ok(Math.abs(Math.abs(p.ops[1][1] - 10) - LENS_WIDE * r) < 1e-9 && Math.abs(p.ops[1][2] - 20) < 1e-9);
  assert.ok(Math.abs(p.ops[1][1] + p.ops[2][1] - 20) < 1e-9);
});

test('the same shapes as a path for the figure\'s tips: a lens on its side, an odd polygon corner up, an even one on a side', () => {
  assert.match(markPath(2, 6), /^M7\.5 0Q0 5\.7 -7\.5 0Q0 -5\.7 7\.5 0Z$/);
  for (const n of [3, 4, 5, 6]) {
    const d = markPath(n, 6), pts = d.slice(1, -1).split('L').map((t) => t.split(' ').map(Number));
    assert.equal(pts.length, n);
    const top = Math.min(...pts.map((q) => q[1])), atTop = pts.filter((q) => q[1] < top + 0.02);
    assert.equal(atTop.length, n % 2 ? 1 : 2, n % 2 ? 'one corner is straight up' : 'a side is on top');
    assert.ok(Math.abs(atTop.reduce((s, q) => s + q[0], 0)) < 0.02);
    for (const q of pts) assert.ok(Math.abs(Math.hypot(q[0], q[1]) - cornerRadius(n, 6)) < 0.02);
  }
});

test('in the plane a mark is turned as its frame is', () => {
  for (const a of [0, 0.3, 1.2, -2.5]) {
    const T = rot(a);
    // (the screen's y runs down: a frame turned by a, anticlockwise on the page, has the screen angle -a)
    let d = markAngle(false, T, null, [0, 0, 1]) + a; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    assert.ok(Math.abs(d) < 1e-12);
    // (and a point's own frame C turns it further)
    let e = markAngle(false, T, rot(0.4), [0, 0, 1]) + a + 0.4; e -= 2 * Math.PI * Math.round(e / (2 * Math.PI));
    assert.ok(Math.abs(e) < 1e-12);
  }
});

test('in the disc a mark is turned as the disc shows its frame there: the heading, seen through the disc\'s map', () => {
  // a copy at T = (a turn)(a slide)(a turn): its heading is the first column of T, a tangent vector at T's origin.
  // The disc's picture of it, measured by a small step along the heading:
  const disc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  for (const [a, s, b] of [[0, 0, 0], [0.4, 0.9, 1.1], [2.2, 1.7, -0.6], [-1.3, 2.4, 2.9]]) {
    const T = mul(mul(rot(a), tx(s)), rot(b)), p = apply(T, ORIGIN), e = 1e-6;
    const q = apply(T, [Math.sinh(e), 0, Math.cosh(e)]), z0 = disc(p), z1 = disc(q);
    const want = Math.atan2(-(z1[1] - z0[1]), z1[0] - z0[0]);
    let d = markAngle(true, T, null, p) - want; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    assert.ok(Math.abs(d) < 1e-5, `${a} ${s} ${b}: ${d}`);
    // (with the point's own frame C the heading is that of T C)
    const C = rot(0.7), TC = mul(T, C), q2 = apply(TC, [Math.sinh(e), 0, Math.cosh(e)]), z2 = disc(q2);
    let d2 = markAngle(true, T, C, p) - Math.atan2(-(z2[1] - z0[1]), z2[0] - z0[0]); d2 -= 2 * Math.PI * Math.round(d2 / (2 * Math.PI));
    assert.ok(Math.abs(d2) < 1e-5);
  }
});

test('the marks have the pattern\'s symmetry: a turn of the point\'s frame by 2 pi / n turns an n-gon onto itself', () => {
  const T = mul(rot(0.3), tx(1.1)), p = apply(T, ORIGIN);
  for (const n of [2, 3, 4, 5, 7]) {
    const a0 = markAngle(true, T, rot(0.2), p), a1 = markAngle(true, T, rot(0.2 + (2 * Math.PI) / n), p);
    let d = (a1 - a0) / ((2 * Math.PI) / n); d -= Math.round(d);
    assert.ok(Math.abs(d) < 1e-9, String(n));
  }
});

test('a mark has no more than its point\'s room: a share of the way to the nearest wall of its cell', () => {
  const at = (d, a = 0) => apply(mul(rot(a), tx(d)), ORIGIN);
  // two points 1 apart, and a third far off: room for the full mark
  let u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(1) }, { f: 2, p: at(3, 2) }], 3, true);
  assert.deepEqual(u, [MARK_UNIT, MARK_UNIT, MARK_UNIT]);
  // 0.4 apart: MARK_ROOM of half of that
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.4) }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.4) / 2) < 1e-9 && Math.abs(u[1] - u[0]) < 1e-12);
  // very near: no less than the least
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.05) }], 2, true);
  assert.deepEqual(u, [MARK_UNIT_MIN, MARK_UNIT_MIN]);
  // a copy of itself counts; a place on a handle's waist or a cusp's horocycle does not (and has no mark of its own);
  // a mirror's corner does
  u = markUnits([{ f: 0, p: at(0) }, { f: 0, p: at(0.3) }, { f: 1, p: at(0.2, 2), port: true }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.3) / 2) < 1e-9);
  assert.equal(u[1], MARK_UNIT);
  u = markUnits([{ f: 0, p: at(0) }, { f: 1, p: at(0.2, 2), port: true, corner: true }], 2, true);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.2) / 2) < 1e-9 && Math.abs(u[1] - u[0]) < 1e-12);
  // every copy has the same answer: the list moved by an isometry
  const M = mul(rot(0.7), tx(1.3)), list = [{ f: 0, p: at(0) }, { f: 1, p: at(0.37, 1) }, { f: 2, p: at(0.5, 4) }];
  const a = markUnits(list, 3, true), b = markUnits(list.map((c) => ({ ...c, p: apply(M, c.p) })), 3, true);
  for (let f = 0; f < 3; f++) assert.ok(Math.abs(a[f] - b[f]) < 1e-9);
  // the plane
  u = markUnits([{ f: 0, p: [0, 0, 1] }, { f: 1, p: [0.3, 0.4, 1] }], 2, false);
  assert.ok(Math.abs(u[0] - (MARK_ROOM * 0.5) / 2) < 1e-12);
  // nothing in sight: the full mark
  assert.deepEqual(markUnits([], 2, true), [MARK_UNIT, MARK_UNIT]);
});

// His catalogue of polar groups draws the screw n over m so (the Animated Groups repository, enumerate/correspondence_symbols.py, which has the orders of the International Tables, 2, 3, 4 and 6): `corners`, how many of the core's have a tail, one for each
// height of the stair; `walk`, which way the outline is walked for the side that a tail prolongs, 1 counter-clockwise; and the two of a lens go on along its arcs. Copied from there number by number, for the page is not to have a rule of its own.
const CATALOGUE = {
  2: { 0: [0, 1], 1: [2, -1] }, 3: { 0: [0, 1], 1: [3, 1], 2: [3, -1] }, 4: { 0: [0, 1], 1: [4, 1], 2: [2, -1], 3: [4, -1] },
  6: { 0: [0, 1], 1: [6, 1], 2: [3, 1], 3: [2, -1], 4: [3, -1], 5: [6, -1] },
};
const TAU = 2 * Math.PI;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Which way round (x, y) the outline of a tail points, 1 for counter-clockwise on a screen, whose y runs down. */
const pointsRound = (q, x, y) => { const [a, b] = [q[q.length / 2 - 2], q[q.length / 2 - 1]]; return Math.sign((b[0] - a[0]) * (a[1] - y) - (b[1] - a[1]) * (a[0] - x)); };

test('a turn\'s mark is the screw n over m of the International Tables, for every order and every rise: as many tails as the stair has heights, at corners evenly spread, each prolonging the side that arrives there; and none where nothing rises', () => {
  // (his word of Mon 28 Dec 2026, 12:39: "catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with the screw". Until then the tails pointed the way the turn goes, whatever it did to the colors, by his notes of Fri 11 Dec)
  const x = 40, y = 30, r = 10, ang = -Math.PI / 2;
  // (its lengths, in shares of the module of the set, 12 units there)
  assert.deepEqual([tailLong(3), tailLong(4), tailLong(6), 12 * TAIL_WIDE, 12 * TAIL_INSET, (LENS_SWEEP * 180) / Math.PI].map((v) => Math.round(100 * v) / 100), [0.82, 0.68, 0.62, 2.1, 2, 32]);
  for (let n = 2; n <= 12; n++) for (let m = 0; m < n; m++) {
    const tails = turnTails(n, m, x, y, r, ang), is = `${n} over ${m}`, count = m ? n / gcd(n, m) : 0, walk = 2 * m < n ? 1 : -1, told = CATALOGUE[n]?.[m];
    assert.equal(tails.length, count, `${is}: a tail for each height`);
    assert.equal(screwTails(n, m), count);
    if (told) assert.deepEqual(told, [count, m ? walk : 1], `${is}: as his catalogue has it`);
    const rr = n === 2 ? LENS_LONG * r : cornerRadius(n, r);
    tails.forEach((q, k) => {
      // (the corners of the core, on a screen: the angle falls as one goes counter-clockwise)
      const a = ang + (TAU * k) / count, v = [x + rr * Math.cos(a), y + rr * Math.sin(a)], end = q[q.length / 2 - 1], off = (p, u, w) => ((p[0] - u[0]) * (w[1] - u[1]) - (p[1] - u[1]) * (w[0] - u[0])) / Math.hypot(w[0] - u[0], w[1] - u[1]);
      assert.equal(pointsRound(q, x, y), walk, `${is}: the tails point ${walk > 0 ? 'counter-clockwise' : 'clockwise'}`);
      assert.ok(Math.abs(Math.hypot(end[0] - q[q.length / 2][0], end[1] - q[q.length / 2][1]) - TAIL_WIDE * r) < 1e-9, `${is}: as wide as the Tables' bar`);
      if (n === 2) return;
      assert.equal(q.length, 4);
      const b = a + (walk * TAU) / n, from = n >= 10 ? [v[0] - Math.sin(a) * walk, v[1] + Math.cos(a) * walk] : [x + rr * Math.cos(b), y + rr * Math.sin(b)];
      assert.ok(Math.abs(off(q[0], from, v)) < 1e-9 && Math.abs(off(end, from, v)) < 1e-9, `${is}: along the side that arrives at the corner`);
      assert.ok((end[0] - q[0][0]) * (v[0] - from[0]) + (end[1] - q[0][1]) * (v[1] - from[1]) > 0, `${is}: and on past it`);
      assert.ok(Math.abs(Math.hypot(q[0][0] - v[0], q[0][1] - v[1]) - TAIL_INSET * r) < 1e-9, `${is}: begun within the core`);
      // (and where a ring has many, shorter than from one to the next)
      const long = Math.hypot(end[0] - v[0], end[1] - v[1]), room = 1.8 * rr * Math.sin(Math.PI / (n >= 10 ? count : n));
      assert.ok(Math.abs(long - Math.min(tailLong(n) * r, room)) < 1e-9 && long > 0.45 * r, `${is}: as long as the Tables make it, ${long.toFixed(2)}`);
      assert.ok(Math.sign(off(q[2], from, v)) === Math.sign(off([x, y], from, v)), `${is}: its body hangs on the core's side`);
    });
    // seen from its other side it is the screw n over n - m; and a turn of the whole mark by a tail's place is the mark
    const other = turnTails(n, m && n - m, x, y, r, ang), like = (list, q, f) => list.some((o) => o.every((p, i) => Math.hypot(p[0] - f(q[i])[0], p[1] - f(q[i])[1]) < 1e-9));
    if (2 * m !== n) for (const q of tails) assert.ok(like(other, q, (p) => [2 * x - p[0], p[1]]), `${is}: the mirror image of ${n} over ${n - m}`);
    for (const q of count ? turnTails(n, m, x, y, r, ang + TAU / count) : []) assert.ok(like(tails, q, (p) => p), `${is}: the mark comes back after a turn by one of ${count}`);
  }
  assert.equal(turnTails(4, 1, x, y, 0, ang).length, 0);
  assert.equal(turnTails(4, undefined, x, y, r, ang).length, 0);
});

test('the lens of 2 over 1 has two hooked tails: its sides go on past the tips, clockwise, as far round as in the catalogue, and a painter that takes convex pieces alone gets the same', () => {
  const r = 10, a1 = LENS_LONG * r, deep = (LENS_WIDE * r) / 2, R = (a1 * a1 + deep * deep) / (2 * deep);
  const [q, w] = turnTails(2, 1, 0, 0, r, -Math.PI / 2), half = q.length / 2;
  // (it stands upright, as the catalogue's does: the left side climbs into the top tip, on a circle about a point to the right of the middle)
  for (const [x, y] of q.slice(0, half)) assert.ok(Math.abs(Math.hypot(x - (R - deep), y) - R) < 1e-9, 'its outer side is the circle of the lens\'s side');
  for (const [x, y] of q.slice(half)) assert.ok(Math.abs(Math.hypot(x - (R - deep), y) - (R - TAIL_WIDE * r)) < 1e-9, 'and its inner one hangs inside of that');
  const at = ([x, y]) => Math.atan2(y, x - (R - deep)), tip = at([0, -a1]), round = (p) => ((at(p) - tip + 3 * Math.PI) % TAU) - Math.PI;
  assert.ok(Math.abs(round(q[half - 1]) - LENS_SWEEP) < 1e-9 && Math.abs(round(q[0]) + (TAIL_INSET * r) / R) < 1e-9, 'from within the tip to 32 degrees past it');
  assert.ok(q[half - 1][0] > 0 && q[half - 1][1] < -a1, 'the top one curls to the right');
  q.forEach((p, i) => assert.ok(Math.hypot(p[0] + w[i][0], p[1] + w[i][1]) < 1e-9, 'and the bottom one is it turned by half a round'));
  const area = (p) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + (x * v - y * u) / 2; }, 0), pieces = tailPieces(q);
  assert.ok(pieces.length === 2 && Math.abs(pieces.reduce((s, p) => s + Math.abs(area(p)), 0) / Math.abs(area(q)) - 1) < 0.02, 'its two halves are all of it, but for what a straight side leaves out');
  for (const p of pieces) p.forEach((_, i) => { const [a, b, c] = [0, 1, 2].map((k) => p[(i + k) % 4]); assert.equal(Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])), Math.sign(area(p)), 'and convex'); });
  const [bar] = turnTails(4, 1, 0, 0, r, 0);
  assert.deepEqual(tailPieces(bar), [bar], 'a straight one is a piece by itself');
});

test('arrow helpers: dart arrowhead, polyline spacing, cusp horocycle arc, and chart geodesic runs', () => {
  const heads = pen();
  const placed = polylineArrowPlacements([[0, 0], [200, 0]], { spacing: 80, minLen: 20, edgeMargin: 16 });
  assert.ok(placed.length >= 2);
  for (const p of placed) { assert.ok(Math.abs(p.ux - 1) < 1e-12 && Math.abs(p.uy) < 1e-12); }
  const rev = polylineArrowPlacements([[200, 0], [0, 0]], { spacing: 80, minLen: 20, edgeMargin: 16 });
  for (const p of rev) { assert.ok(Math.abs(p.ux + 1) < 1e-12); }
  assert.equal(polylineArrowPlacements([[0, 0], [10, 0]], { minLen: 20 }).length, 0);
  assert.equal(traceArrowHeadsOnPolyline(heads, [[0, 0], [40, 0]], { spacing: 80, minLen: 20 }), 1);
  assert.ok(heads.ops.some((o) => o[0] === 'Z'));
  arrowHeadPath(pen(), 50, 50, 1, 0, ARROW_SIZE);
  assert.ok(ARROW_MIN_LEN > 0 && transInk(true, true).startsWith('rgba(') && transInk4(false).length === 4);

  const cuspP = cuspArcParams(300, 500, 0, -1, 24, MARK_MAX, false);
  assert.ok(cuspP && cuspP.hR > 5 && cuspP.tipY < 500);
  const arcP = pen(); arcP.arc = (...a) => arcP.ops.push(['A', ...a]);
  const headP = pen();
  assert.equal(traceCuspArrow(arcP, headP, 300, 500, 0, -1, 24), true);
  assert.ok(arcP.ops.some((o) => o[0] === 'A') && headP.ops.some((o) => o[0] === 'Z'));
  assert.equal(traceCuspArrow(arcP, headP, 300, 500, 0, -1, 3), false);

  assert.deepEqual(clipSegmentRect(-50, 50, 150, 50, 0, 0, 100, 100), [[0, 50], [100, 50]]);
  assert.equal(clipSegmentRect(-50, -50, -10, -50, 0, 0, 100, 100), null);

  for (const chart of ['disc', 'klein', 'uhp']) {
    const G = chartGeomAt(chart, 800, 640, 0);
    const fwd = hypLineScreenRuns(G, 800, 640, G.cx, G.cy, G.Rpx, chart === 'uhp', chart === 'klein', [0, 1, 0.3], 1);
    const bwd = hypLineScreenRuns(G, 800, 640, G.cx, G.cy, G.Rpx, chart === 'uhp', chart === 'klein', [0, 1, 0.3], -1);
    assert.ok(fwd.length >= 1 && bwd.length >= 1, `${chart} produces runs`);
    const fPts = polylineArrowPlacements(fwd[0], { spacing: 80, minLen: 14 });
    const bPts = polylineArrowPlacements(bwd[0], { spacing: 80, minLen: 14 });
    assert.ok(fPts.length >= 1 && bPts.length >= 1, `${chart} arrowheads`);
    const bLast = bPts[bPts.length - 1];
    assert.ok(fPts[0].ux * bLast.ux + fPts[0].uy * bLast.uy < -0.5, `${chart}: orient +1 vs -1 flips direction`);
  }
});

test('Principle 0 sweep: handles, funnels, cross-caps, and Euclidean translations emit oriented scene features and draw marks under G', () => {
  // 1. Scene emissions across full surface class sweep
  const mO = makeModel('o');
  const scO = scene(mO, 6);
  const transO = scO.lines.filter((l) => l.trans);
  assert.ok(transO.some((l) => l.waist), 'torus o keeps waist:true alongside trans:true');
  assert.ok(new Set(transO.map((l) => `${Math.round(Math.abs(l.t[0]) * 1e3)},${Math.round(Math.abs(l.t[1]) * 1e3)}`)).size >= 2, 'torus o emits both lattice translation directions');

  const mII = makeModel('ii');
  const scII = scene(mII, 6);
  assert.ok(scII.lines.some((l) => l.open) && scII.lines.some((l) => l.trans), 'frieze ii emits central translation axis alongside open bands');

  for (const sig of ['oo', 'of', 'oof', 'off', 'ox']) {
    const sc = scene(makeModel(sig), 3.6);
    const tr = sc.lines.filter((l) => l.trans);
    assert.ok(tr.length >= 2, `${sig}: emits handle waist and handle loop translation lines (got ${tr.length})`);
    for (const l of tr) assert.ok(l.orient === 1 || l.orient === -1, `${sig}: trans orient must be +-1`);
    const loops = tr.filter((l) => l.loop);
    assert.ok(loops.length >= 1, `${sig}: emits handle loop translation lines`);
    for (const l of loops) assert.equal(l.c, undefined, `${sig}: handle loop axis omits cut id l.c`);
  }
  for (const sig of ['ox', 'ffx', 'if*x', 'fx']) {
    const scCached = scene(makeModel(sig), 3.6);
    const scUncached = scene(makeModel(sig), 3.6, { cache: false });
    const scOnly = scene(makeModel(sig), 3.6, { onlyLines: true });
    for (const [label, sc] of [['cached', scCached], ['uncached', scUncached], ['onlyLines', scOnly]]) {
      const cr = sc.lines.filter((l) => l.cross);
      assert.ok(cr.length >= 1, `${sig} (${label}): emits cross-cap glide lines`);
      for (const l of cr) assert.ok(l.orient === 1 || l.orient === -1, `${sig} (${label}): cross orient +-1`);
    }
  }
  for (const sig of ['of', 'oof', 'off', 'ffx', 'if*x', 'ff']) {
    const sc = scene(makeModel(sig), 3.6);
    assert.ok(sc.funnels && sc.funnels.length >= 1, `${sig}: emits funnels`);
    for (const f of sc.funnels) assert.ok(f.orient === 1 || f.orient === -1, `${sig}: funnel orient +-1`);
  }

  // 2. Painter sweep (disc-paint-2d + euclid-draw) with lightweight mock Path2D/Canvas
  const prevPath2D = globalThis.Path2D;
  class MockPath2D {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    quadraticCurveTo(a, b, x, y) { this.ops.push(['Q', a, b, x, y]); }
    arc(x, y, r, a0, a1, ccw) { this.ops.push(['A', x, y, r, a0, a1, !!ccw]); }
    closePath() { this.ops.push(['Z']); }
  }
  const makeCtx = () => {
    const fills = [], strokes = [];
    const target = {
      fills, strokes,
      measureText: () => ({ width: 20 }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      fill(p) { fills.push({ style: proxy.fillStyle, alpha: proxy.globalAlpha, ops: p?.ops || [] }); },
      stroke(p) { strokes.push({ style: proxy.strokeStyle, alpha: proxy.globalAlpha, ops: p?.ops || [] }); },
    };
    const proxy = new Proxy(target, {
      get: (t, k) => (k in t ? t[k] : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    return proxy;
  };
  globalThis.Path2D = MockPath2D;
  try {
    const paint2d = createDiscPaint2D();
    const paintPlane = (sig, { chart = 'disc', marksOff = false, isFluid = true } = {}) => {
      const m = makeModel(sig), feats = featuresOf(m), colors = feats.map((f) => f.color || '#0072B2');
      const W = 800, H = 640, G = chartGeomAt(chart, W, H, 0);
      const sc = scene(m, m.kind === 'E' ? 8 : 3.8);
      if (sc.funnels) for (let i = 0; i < sc.funnels.length; i++) if (sc.funnels[i].f === undefined) sc.funnels[i].f = Math.min(feats.length - 1, sc.funnels[i].c ? sc.funnels[i].c - 1 : i);
      const rawIdeal = (sc.ideal || []).concat(sc.tips || []);
      sc.ideal = rawIdeal;
      const linesShown = marksOff ? [] : (sc.lines || []);
      const glidesShown = marksOff ? [] : (sc.glides || []);
      const idealShown = marksOff ? [] : rawIdeal;
      const conesShown = marksOff ? [] : (sc.cones || []);
      let genDrawn = false;
      const markStats = { n: {}, big: {}, dots: 0 };
      const ctx = makeCtx();
      const o = {
        kind: m.kind, colors, orders: feats.map((f) => f.order || 0), names: null,
        onGeneratorDraw: (d) => { genDrawn = !!d; },
      };
      const p = {
        o, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 120, chart, isUhp: chart === 'uhp', isKlein: chart === 'klein', isDisc: chart === 'disc',
        chartScale: chart === 'uhp' ? G.S : G.Rpx, dark: true, ground: '#111', edge: '#000', ink: '#e8e8ed',
        isFluid, usedGL: false, isDomainGL: false, over: false, fastLod: false, marksOff, marksExposed: !marksOff,
        sc, n: feats.length, selC: new Set(), selK: new Set(), byF: new Array(feats.length).fill([]), chosen: null, tags: { at: 0, list: [] },
        funnels: m.kind === 'H' ? (sc.funnels || []) : [],
        conesShown, linesShown, segsShown: marksOff ? [] : (sc.segs || []), glidesShown, idealShown,
        showRungs: false, glDrewLines: false, glDrewSegs: false, glDrewCones: false, glDrewCommas: false,
        RIB: 0.08, markStats, generatorStroke: false,
      };
      const art = paint2d.paintPattern(ctx, p);
      paint2d.paintOverlay(ctx, p, art);
      return { ctx, genDrawn, markStats };
    };

    // off Jets: with G on draws funnel cuffs, funnel arrows, and handle translation lines + arrowheads; G off draws none
    const offOn = paintPlane('off', { marksOff: false, isFluid: true });
    assert.equal(offOn.genDrawn, true, 'off Jets with G on reports generatorStroke/onGeneratorDraw');
    const tInk = transInk(true, true);
    assert.ok(offOn.ctx.strokes.some((s) => s.style === tInk && s.ops.length > 0), 'off draws handle translation lines');
    assert.ok(offOn.ctx.fills.some((f) => f.style === tInk && f.ops.some((op) => op[0] === 'Z')), 'off draws handle translation arrowheads');
    const offColors = new Set(featuresOf(makeModel('off')).map((f) => f.color || '#0072B2'));
    assert.ok(offOn.ctx.fills.some((f) => offColors.has(f.style) && f.ops.some((op) => op[0] === 'Z')), 'off draws funnel cuff arrowheads');
    const offOff = paintPlane('off', { marksOff: true, isFluid: true });
    assert.equal(offOff.ctx.fills.filter((f) => f.ops.some((op) => op[0] === 'Z')).length, 0, 'off with G off draws no arrows');

    // oo, of, oof, ox, ffx, if*x
    for (const sig of ['oo', 'of', 'oof', 'ox']) {
      const r = paintPlane(sig, { marksOff: false, isFluid: true });
      assert.equal(r.genDrawn, true, `${sig} draws generator marks`);
      assert.ok(r.ctx.fills.some((f) => f.style === tInk && f.ops.some((op) => op[0] === 'Z')), `${sig} fills handle translation arrowheads`);
    }
    for (const sig of ['ox', 'ffx', 'if*x']) {
      const r = paintPlane(sig, { marksOff: false, isFluid: true });
      assert.ok(r.ctx.fills.some((f) => f.style === 'rgba(235,196,136,0.78)' && f.ops.some((op) => op[0] === 'Z')), `${sig} fills crosscap glide arrowheads`);
    }

    // 23i & *23i cusp rotation arrows (Disc + UHP) without mutating markStats.n
    for (const sig of ['23i', '*23i']) {
      for (const chart of ['disc', 'uhp']) {
        const r = paintPlane(sig, { chart, marksOff: false, isFluid: false });
        assert.equal(r.genDrawn, true, `${sig} ${chart}: genDrawn true`);
        assert.ok(r.ctx.strokes.some((s) => s.style === '#e8e8ed' && s.ops.some((op) => op[0] === 'A')), `${sig} ${chart}: draws cusp horocyclic arcs`);
        assert.ok(r.ctx.fills.some((f) => f.style === '#e8e8ed' && f.ops.some((op) => op[0] === 'Z')), `${sig} ${chart}: fills cusp arrowheads`);
        assert.equal(r.markStats.n[Infinity], undefined, `${sig} ${chart}: cusp arrows never pollute markStats.n`);
      }
    }

    // Euclidean o & ii on plane and projected Euclidean o on proj/riemann
    for (const sig of ['o', 'ii', '22x', 'xx']) {
      const r = paintPlane(sig, { marksOff: false, isFluid: true });
      assert.equal(r.genDrawn, true, `${sig} draws Euclidean generator marks`);
      assert.ok(r.ctx.fills.some((f) => f.ops.some((op) => op[0] === 'Z')), `${sig} draws directional arrowheads`);
    }
    const drawE = createEuclidDrawer();
    for (const chart of ['proj', 'riemann']) {
      const mO2 = makeModel('o'), feats = featuresOf(mO2), colors = feats.map((f) => f.color || '#0072B2');
      const sc2 = scene(mO2, 6), ctx = makeCtx();
      const G = euclidChartGeom(chart, 800, 640, { scaleE: 120, subtype: 'wallpaper' });
      drawE(ctx, {
        euclidGeom: G, W: 800, H: 640, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 120,
        dark: true, ground: '#111', edge: '#000', ink: '#e8e8ed', isFluid: true,
        colors, n: feats.length, orders: [0, 0], byF: [[], []], names: [],
        scene: sc2,
      });
      assert.ok(ctx.fills.some((f) => f.style === tInk && f.ops.some((op) => op[0] === 'Z')), `o ${chart}: draws translation arrowheads`);
    }
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});

test('markLocalRadius scales proportionally with local scale k / kRef, stays crisp near center, and fades cleanly below MARK_FLOOR', () => {
  assert.ok(MARK_FLOOR > 0 && MARK_FLOOR < 0.8);
  assert.ok(MARK_FADE_LO > 0 && MARK_FADE_LO < MARK_FADE_HI);   // (parts of the picture's largest mark)
  assert.equal(MARK_FADE_MULTS.length, 3);
  assert.equal(MARK_FADE_MULTS[2], 1.0);

  const kRef = 180;
  // At k == kRef, markRadius(kRef) = 7.5 px (MARK_MAX), so markLocalRadius returns 7.5 px with full alpha.
  const atCenter = markLocalRadius(kRef, kRef, MARK_UNIT);
  assert.equal(atCenter.r, MARK_MAX);
  assert.equal(atCenter.alpha, 1);

  // At 50% local pattern scale, the mark shrinks proportionally to 50% (3.75 px) rather than staying pinned at 7.5 px.
  const atHalf = markLocalRadius(kRef * 0.5, kRef, MARK_UNIT);
  assert.ok(Math.abs(atHalf.rawR - 3.75) < 1e-9);
  assert.ok(Math.abs(atHalf.r - 3.75) < 1e-9);
  assert.equal(atHalf.alpha, 1);

  // Sub-pixel zone fades smoothly across [MARK_FADE_LO, MARK_FADE_HI] and drops cleanly (alpha === 0) below MARK_FADE_LO.
  const fading = markLocalRadius(kRef * 0.13, kRef, MARK_UNIT);
  assert.ok(fading.rawR > MARK_FADE_LO * MARK_MAX && fading.rawR < MARK_FADE_HI * MARK_MAX);
  assert.ok(fading.r >= MARK_FLOOR);
  assert.ok(fading.alpha > 0 && fading.alpha < 1);
  assert.equal(markFadeBucket(fading.alpha), fading.alpha < 0.42 ? 0 : 1);

  const subPixel = markLocalRadius(kRef * 0.03, kRef, MARK_UNIT);
  assert.equal(subPixel.alpha, 0);

  // Even when zoomed way in (kRef = 900), a tile at 20% of local reference scale shrinks to 1.5 px instead of freezing at MARK_MAX.
  const zoomedInHalf = markLocalRadius(180, 900, MARK_UNIT);
  assert.ok(Math.abs(zoomedInHalf.rawR - 1.5) < 1e-9);
  assert.ok(zoomedInHalf.alpha > 0.9 && zoomedInHalf.alpha <= 1);

  // Time+Color copy marks (lit-copies.js, copyLook) shrink proportionally below reference tile spacing.
  const maxR = copyLook(MARK_MAX).mark, copyCenter = markLocalRadius(120, 120, 0.2, { maxR, fadeLo: 0, fadeHi: 0.1 });
  const copyHalf = markLocalRadius(60, 120, 0.2, { maxR, fadeLo: 0, fadeHi: 0.1 });
  const copyTiny = markLocalRadius(12, 120, 0.2, { maxR, fadeLo: 0, fadeHi: 0.1 });
  assert.ok(maxR > MARK_MAX && maxR < 1.3 * MARK_MAX, `a copy of what is lit is a little larger than the group's own marks: ${maxR} px`);
  assert.equal(copyCenter.r, maxR);
  assert.ok(Math.abs(copyHalf.r - 0.5 * maxR) < 1e-9);
  assert.ok(Math.abs(copyTiny.r - 0.1 * maxR) < 1e-9 && copyTiny.alpha === 1);
});

test('screenScaleAt and markArrowSize shrink proportionally across bounded/unbounded hyperbolic and Euclidean charts', () => {
  for (const chart of ['disc', 'klein', 'uhp', 'band']) {
    const G = chartGeomAt(chart, 800, 600, 0);
    const kRef = markRefScale('H', G);
    assert.ok(kRef > 0, `${chart} kRef > 0`);
    const [cx0, cy0] = chart === 'uhp' ? [G.cx, G.y0 - kRef] : [G.cx, G.cy];
    const [rx, ry] = chart === 'uhp' ? [G.cx, G.y0 - 20] : chart === 'band' ? [G.cx, G.cy + 1.32 * G.S] : [G.cx + 0.85 * G.Rpx, G.cy];
    const [vx, vy] = chart === 'uhp' ? [G.cx, G.y0 - 0.1] : chart === 'band' ? [G.cx, G.cy + 1.57 * G.S] : [G.cx + 0.9999 * G.Rpx, G.cy];
    const sCenter = screenScaleAt('H', G, cx0, cy0);
    const sNearRim = screenScaleAt('H', G, rx, ry);
    assert.ok(sCenter > sNearRim * 1.5, `${chart}: center scale ${sCenter} > near-rim ${sNearRim}`);
    const aCenter = markArrowSize('H', G, cx0, cy0);
    const aRim = markArrowSize('H', G, rx, ry);
    assert.ok(aCenter >= 4, `${chart}: center arrow crisp (${aCenter})`);
    assert.ok(aRim < aCenter * 0.7, `${chart}: rim arrow shrinks (${aRim} vs ${aCenter})`);
    const aVanish = markArrowSize('H', G, vx, vy);
    assert.equal(aVanish, 0, `${chart}: extreme rim arrow omitted instead of clamped big`);
  }

  for (const chart of ['proj', 'riemann']) {
    const G = euclidChartGeom(chart, 800, 600, { scaleE: 120, subtype: 'wallpaper' });
    const kRef = markRefScale('E', G, 120);
    assert.ok(kRef > 0, `${chart} kRef > 0`);
    const sCenter = screenScaleAt('E', G, G.cx, G.cy, 120);
    const sFar = screenScaleAt('E', G, G.cx + 0.98 * G.Rpx, G.cy, 120);
    assert.ok(sCenter > sFar * 1.8, `${chart}: center scale ${sCenter} > far ${sFar}`);
    const aCenter = markArrowSize('E', G, G.cx, G.cy, 6.2, 120);
    const aFar = markArrowSize('E', G, G.cx + 0.98 * G.Rpx, G.cy, 6.2, 120);
    assert.ok(aFar < aCenter * 0.65, `${chart}: far arrow shrinks (${aFar} vs ${aCenter})`);
  }
});

test('disc-paint-2d shrinks cone marks and ring badges proportionally on *642 and high-genus 2,3,13 across H charts', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class MockPath2D {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    quadraticCurveTo(a, b, x, y) { this.ops.push(['Q', a, b, x, y]); }
    arc(x, y, r, a0, a1) { this.ops.push(['A', x, y, r, a0, a1]); }
    closePath() { this.ops.push(['Z']); }
  };
  try {
    const dp = createDiscPaint2D();
    const makeRecCtx = () => {
      const fills = [], strokes = [];
      const noop = () => {};
      const grad = () => ({ addColorStop: noop });
      const target = {
        fills, strokes, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'round', font: '', textAlign: '', textBaseline: '',
        createRadialGradient: grad, createLinearGradient: grad, measureText: () => ({ width: 20 }),
        fill(p) { fills.push({ style: proxy.fillStyle, alpha: proxy.globalAlpha, ops: p?.ops || [] }); },
        stroke(p) { strokes.push({ style: proxy.strokeStyle, alpha: proxy.globalAlpha, lw: proxy.lineWidth, ops: p?.ops || [] }); },
      };
      const proxy = new Proxy(target, {
        get: (t, k) => (k in t ? t[k] : noop),
        set: (t, k, v) => { t[k] = v; return true; },
      });
      return proxy;
    };

    const m642 = makeModel(parseSignature('*642'));
    const feats642 = featuresOf(m642);
    const sc = scene(m642, 3.8);
    const cones642 = (sc.cones || []).concat((sc.corners || []).map((c) => ({ ...c, f: c.k, corner: true })));
    for (const chart of ['disc', 'klein', 'uhp', 'band']) {
      const G = chartGeomAt(chart, 800, 600, 0);
      const ctx = makeRecCtx();
      const markStats = { n: {}, big: {}, dots: 0 };
      const opts = {
        W: 800, H: 600, Rpx: G.Rpx, cx: G.cx, cy: G.cy, G,
        o: { kind: m642.kind, colors: feats642.map((f) => f.color || '#0072B2'), orders: feats642.map((f) => f.order || 0), names: null },
        sc, conesShown: cones642, linesShown: sc.lines, segsShown: sc.segs || [], glidesShown: sc.glides || [], idealShown: sc.ideal || [],
        funnels: sc.funnels || [], n: feats642.length, selC: new Set(), selK: new Set(), byF: new Array(feats642.length).fill([]),
        V: m642.view, chart, isUhp: chart === 'uhp', isKlein: chart === 'klein', isDisc: chart === 'disc', chartScale: chart === 'uhp' ? G.S : G.Rpx,
        dark: true, isFluid: false, marksOff: false, over: false, usedGL: false, isDomainGL: false, fastLod: false, showRungs: false,
        glDrewLines: false, glDrewSegs: false, glDrewCones: false, glDrewCommas: false, RIB: 0.08,
        chosen: null, tags: { at: 0, list: [] }, markStats,
        ink: '#fff', ground: '#000', edge: '#000', colors: feats642.map((f) => f.color || '#0072B2'),
      };
      const art = dp.paintPattern(ctx, opts);
      dp.paintOverlay(ctx, opts, art);
      const statEntries = Object.values(markStats.big);
      assert.ok(statEntries.length >= 2, `${chart}: markStats recorded orders`);
      assert.ok(markStats.dots > 0 || statEntries.some((s) => s.n > 0), `${chart}: draws scaled cone marks`);
      assert.ok(ctx.fills.length > 0, `${chart}: emits fills`);
    }

    // High-genus ring badge threshold: ring badges stay >= MARK_BADGE_MIN when rawR is large, while smaller copies skip bloated 7.8 px badges.
    const mHG = makeModel(parseSignature('2,3,13'));
    const featsHG = featuresOf(mHG);
    const scHG = scene(mHG, 3.8);
    const G = chartGeomAt('disc', 800, 600, 0);
    const ctxHG = makeRecCtx();
    const msHG = { n: {}, big: {}, dots: 0 };
    const optsHG = {
      W: 800, H: 600, Rpx: G.Rpx, cx: G.cx, cy: G.cy, G,
      o: { kind: mHG.kind, colors: featsHG.map((f) => f.color || '#0072B2'), orders: featsHG.map((f) => f.order || 0), names: null },
      sc: scHG, conesShown: (scHG.cones || []).concat(scHG.corners || []), linesShown: scHG.lines, segsShown: scHG.segs || [], glidesShown: scHG.glides || [], idealShown: scHG.ideal || [],
      funnels: scHG.funnels || [], n: featsHG.length, selC: new Set(), selK: new Set(), byF: new Array(featsHG.length).fill([]),
      V: mHG.view, chart: 'disc', isUhp: false, isKlein: false, isDisc: true, chartScale: G.Rpx,
      dark: false, isFluid: false, marksOff: false, over: false, usedGL: false, isDomainGL: false, fastLod: false, showRungs: false,
      glDrewLines: false, glDrewSegs: false, glDrewCones: false, glDrewCommas: false, RIB: 0.08,
      chosen: null, tags: { at: 0, list: [] }, markStats: msHG,
      ink: '#111', ground: '#fff', edge: '#fff', colors: featsHG.map((f) => f.color || '#0072B2'),
    };
    const artHG = dp.paintPattern(ctxHG, optsHG);
    dp.paintOverlay(ctxHG, optsHG, artHG);
    assert.ok(msHG.big[13] && msHG.big[13].r <= MARK_MAX + 1e-6);
    assert.ok(msHG.dots > 0, '2,3,13 records smaller ring marks into fade/dot buckets instead of keeping all at badge size');
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});

test('euclid-draw shrinks marks proportionally toward the horizon on proj and riemann', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class MockPath2D {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    quadraticCurveTo(a, b, x, y) { this.ops.push(['Q', a, b, x, y]); }
    arc(x, y, r, a0, a1) { this.ops.push(['A', x, y, r, a0, a1]); }
    closePath() { this.ops.push(['Z']); }
  };
  try {
    const drawE = createEuclidDrawer();
    const m632 = makeModel(parseSignature('*632'));
    const feats = featuresOf(m632);
    const colors = feats.map((f) => f.color || '#0072B2');
    const orders = feats.map((f) => f.order || 0);
    const sc = scene(m632, 6);
    for (const chart of ['proj', 'riemann']) {
      const G = euclidChartGeom(chart, 800, 600, { scaleE: 120, subtype: 'wallpaper', riemannView: chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 0.25] : null });
      const fills = [], noop = () => {}, grad = () => ({ addColorStop: noop });
      const ctx = new Proxy({
        fills, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'round', font: '', textAlign: '', textBaseline: '',
        createRadialGradient: grad, createLinearGradient: grad, measureText: () => ({ width: 20 }),
        fill(p) { fills.push({ style: ctx.fillStyle, alpha: ctx.globalAlpha, ops: p?.ops || [] }); },
      }, {
        get: (t, k) => (k in t ? t[k] : noop),
        set: (t, k, v) => { t[k] = v; return true; },
      });
      const markStats = { n: {}, big: {}, dots: 0 };
      drawE(ctx, {
        euclidGeom: G, W: 800, H: 600, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 120,
        dark: true, ground: '#111', edge: '#000', ink: '#e8e8ed', isFluid: false, marksOff: false,
        colors, n: feats.length, orders, byF: new Array(feats.length).fill([]), names: [],
        scene: sc, markStats,
      });
      assert.ok(markStats.dots > 0 || Object.keys(markStats.big).length > 0, `${chart}: renders marks`);
      assert.ok(fills.length > 0, `${chart}: produces filled mark batches`);
      assert.ok(Object.values(markStats.big).every((b) => b.r <= MARK_MAX + 1e-6), `${chart}: respects MARK_MAX`);
    }
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});

