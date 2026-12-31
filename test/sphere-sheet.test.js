// The two flat maps of the ball of his note of Sat 12 Dec 2026, 21:42 ("I kind of like the Pierce Quincuncial. Maybe add
// a couple of other flat visualizations which, lay out the three-dimensional ball onto a sphere, onto a plane"): Lee's
// triangle and Mercator's strip (src/sphere-sheet.js), and what the page asks of every sheet that covers the plane with
// the ball, Peirce's square among them (src/sphere-chart.js, sheetOf).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEE, MERCATOR, LEE_IN, LEE_SIDE, MERC_SLIDE, leeToS2, s2ToLee, s2ToLeeQuick, leeScale, mercToS2, s2ToMerc, mercScale,
} from '../src/sphere-sheet.js';
import {
  SPHERE_CHARTS, SPHERE_CHART_IDS, SPHERE_CHART_NAMES, sheetOf, isSheetChart, sheetCopies, sheetNear, sheetStep, sheetLift, sheetScreen, onKnot,
  wrapSheetPan, sphereChartGeom, projectSphere, unprojectSphere, sphereScaleAt, peirceVisibleTiles, peirceLiftCurve, PEIRCE_TILE, PEIRCE_PERIOD, PEIRCE_K,
} from '../src/sphere-chart.js';
import { standSphere, standOf, homeTokenSphere, panPeirce, recentreSphere, stepSphere } from '../src/sphere.js';
import { makeModel, decode, viewToken, recentre } from '../src/model.js';
import { baseFluidDomain, picToDomBefore, picToDomBeforeExact, picToDomMatrix } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply3, mul3 } from '../src/tc-group.js';
import { buildClocks, clockCopies, SCROLLS } from '../src/clocks.js';
import { createClocksLayout } from '../src/clocks-layout.js';
import { carrier } from '../src/chart-carrier.js';
import { liftInSquare } from '../src/clocks-square.js';
import { piecesInto } from '../src/clocks-rows.js';
import { sheetHand } from '../src/peirce-table.js';
import { createDrawInk } from '../src/draw-ink.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { DEVICES } from '../tools/lib/devices.mjs';

let seed = 20261213;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const onBall = () => { const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
const SHEETS = SPHERE_CHARTS.filter(isSheetChart);
// (a point of the plane: on Mercator's strip as far up and down as a screen shows)
const onPlane = (T) => [(rnd() - 0.5) * 40, (rnd() - 0.5) * (T === MERCATOR ? 10 : 40)];

test('the sheets are Peirce\'s square, Lee\'s triangle and Mercator\'s strip, each with a number, a name and the whole of what a painter asks', () => {
  assert.deepEqual(SHEETS, ['peirce', 'lee', 'mercator']);
  for (const c of SHEETS) {
    const T = sheetOf(c);
    assert.equal(sheetOf(SPHERE_CHART_IDS[c]), T, `${c}: by its number too`);
    assert.equal(T.name, c);
    assert.ok(SPHERE_CHART_NAMES[c].length > 3);
    for (const f of ['toBall', 'fromBall', 'scaleAt', 'at', 'near', 'wrap']) assert.equal(typeof T[f], 'function', `${c}.${f}`);
    for (const f of ['evenScale', 'reach', 'span', 'play']) assert.ok(T[f] > 0, `${c}.${f}`);
  }
  for (const c of ['globe', 'stereo', 'projdisc', 'lambert']) assert.equal(sheetOf(c), null, c);
});

test('round trip, plane to ball to plane and ball to plane to ball, to 1e-9, on the first copy and forty units away', () => {
  for (const c of ['lee', 'mercator']) {
    const T = sheetOf(c);
    let worst = 0;
    for (let i = 0; i < 4000; i++) {
      const Z = onPlane(T), p = T.toBall(...Z), N = sheetNear(c, Z, p);
      worst = Math.max(worst, Math.hypot(N[0] - Z[0], N[1] - Z[1]) / (T === MERCATOR ? Math.cosh(Z[1]) : 1));
      const q = onBall(), back = T.toBall(...T.fromBall(q, [0, 0]));
      worst = Math.max(worst, gap(q, back));
      assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-12);
    }
    assert.ok(worst < 1e-9, `${c}: ${worst}`);
  }
});

test('conformal, and turned as the ball is: the two ways of the plane go off at a right angle and at one length, which is what the scale says', () => {
  const h = 1e-5;
  for (const [c, scale] of [['lee', leeScale], ['mercator', mercScale]]) {
    const T = sheetOf(c);
    for (let i = 0; i < 2000; i++) {
      const [u, v] = onPlane(T), p = T.toBall(u, v);
      const d = (a, b) => a.map((x, k) => (x - b[k]) / (2 * h)), X = d(T.toBall(u + h, v), T.toBall(u - h, v)), Y = d(T.toBall(u, v + h), T.toBall(u, v - h));
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], E = dot(X, X), F = dot(X, Y), G = dot(Y, Y), s = scale(p, 1e-12);
      assert.ok(Math.abs(E - G) < 1e-7 && Math.abs(F) < 1e-7, `${c} at ${u}, ${v}: ${E}, ${F}, ${G}`);
      assert.ok(Math.abs(E * s * s - 1) < 1e-4, `${c}: the scale ${s} against ${1 / Math.sqrt(E)}`);
      const turn = dot([X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]], p);
      assert.ok(turn > 0, `${c}: not turned over`);
    }
  }
});

test('Lee\'s triangle: the ball in one triangle that stands in the middle, its corners one point, the point in front half way up', () => {
  const p = (u, v) => leeToS2(u, v), same = (a, b) => assert.ok(gap(a, b) < 1e-12, `${a} against ${b}`);
  same(p(0, 0), [0, 0, 1]);
  const corners = [[0, 1.5 * LEE_IN], [LEE_SIDE / 2, -1.5 * LEE_IN], [-LEE_SIDE / 2, -1.5 * LEE_IN]].map((z) => p(...z));
  same(corners[0], corners[1]); same(corners[0], corners[2]);
  assert.ok(Math.abs(LEE_SIDE * Math.sqrt(3) / 2 - 3 * LEE_IN) < 1e-12, 'equilateral');
  for (let i = 0; i < 4000; i++) {
    const [u, v] = s2ToLee(onBall());
    assert.ok(v >= -1.5 * LEE_IN - 1e-9 && (v - 1.5 * LEE_IN) * 0.5 + Math.abs(u) * Math.sqrt(3) / 2 <= 1e-9, `(${u}, ${v}) is outside the triangle`);
  }
  // (the four knots are the corners of a regular tetrahedron)
  for (const a of LEE.knots) for (const b of LEE.knots) if (a !== b) assert.ok(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + 1 / 3) < 1e-12);
});

test('the plane\'s own turns and slides that are nothing to the ball: the periods of each sheet, and on Lee\'s a half turn about every knot', () => {
  for (const c of SHEETS) {
    const T = sheetOf(c);
    for (let k = 0; k < 400; k++) {
      const [u, v] = onPlane(T), p = T.toBall(u, v), i = Math.round((rnd() - 0.5) * 6), j = Math.round((rnd() - 0.5) * 6), [x, y] = T.at(i, j);
      assert.ok(gap(p, T.toBall(u + x, v + y)) < 1e-9, `${c}: period ${i}, ${j}`);
      if (T.half) assert.ok(gap(p, T.toBall(T.half[0] - u + x, T.half[1] - v + y)) < 1e-9, `${c}: half turn ${i}, ${j}`);
      assert.deepEqual(T.near(x + 0.1, y - 0.1).map((n) => n + 0), [i, c === 'mercator' ? 0 : j].map((n) => n + 0), `${c}: the nearest period`);
      // (a slide is brought back by a period, and the way between two slides never goes round by one)
      const w = wrapSheetPan(c, u, v);
      if (c !== 'mercator') assert.ok(gap(T.toBall(0.2 - w[0], 0.1 - w[1]), T.toBall(0.2 - u, 0.1 - v)) < 1e-9, `${c}: the same slide`);
      const s = sheetStep(c, w, wrapSheetPan(c, w[0] + 0.3, w[1] - (c === 'mercator' ? 0 : 0.2)));
      assert.ok(Math.abs(s[0] - 0.3) < 1e-9 && Math.abs(s[1] + (c === 'mercator' ? 0 : 0.2)) < 1e-9, `${c}: a step of 0.3, -0.2 reads ${s}`);
    }
    assert.ok(gap(T.toBall(0.4, 0.3), T.toBall(0.4 + T.play, 0.3)) < 1e-9, `${c}: Play comes round after one period`);
  }
});

test('no point of the plane and none of the ball gives a number that is none: at the knots, at the poles, far away', () => {
  for (const c of SHEETS) {
    const T = sheetOf(c);
    for (const k of T.knots) {
      for (const e of [0, 1e-12, 1e-7, 1e-3]) {
        const q = [k[0] + e, k[1] - e, k[2] + 0.5 * e], l = Math.hypot(...q), p = q.map((x) => x / l), Z = T.fromBall(p, [0, 0]);
        assert.ok(Z.every(Number.isFinite) && Number.isFinite(T.scaleAt(p)) && T.scaleAt(p) > 1, `${c}: ${Z}`);
        assert.ok(gap(T.toBall(...Z), p) < 2e-6, `${c}: back at a knot`);
      }
      assert.ok(onKnot(c, k)); assert.ok(!onKnot(c, T.toBall(0.3, 0.2)));
    }
    for (const Z of [[1e6, 1e6], [-1e6, 3], [0, 1e9], [0, -1e9], [5, 700]]) assert.ok(T.toBall(...Z).every(Number.isFinite), `${c}: ${Z}`);
  }
  assert.deepEqual(s2ToMerc([0, 1, 0]).map(Math.sign), [0, 1]); assert.deepEqual(s2ToMerc([0, -1, 0]).map(Math.sign), [0, -1]);
});

test('Lee\'s table, for a ball that turns: within 1e-4 of a unit of the map itself, a hundredth of a pixel on every screen', () => {
  let worst = 0;
  for (let i = 0; i < 30000; i++) { const p = onBall(), a = s2ToLee(p, [0, 0]), b = s2ToLeeQuick(p, [0, 0]); worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1])); }
  assert.ok(worst < 1e-4, String(worst));
});

test('the copies of a sheet in sight: none is missed where the sheet is slid, zoomed out or on a tall window, and Peirce\'s are its tiles', () => {
  for (const c of SHEETS) {
    for (const [W, H] of [[1376, 894], [421, 421], [300, 700]]) for (const z of [0.5, 1, 3]) for (let k = 0; k < 4; k++) {
      const T = sheetOf(c), G = sphereChartGeom(c, W, H, T.wrap(...onPlane(T)), z), copies = sheetCopies(G, T.reach);
      for (let i = 0; i < 40; i++) {
        const x = rnd() * W, y = rnd() * H, at = unprojectSphere(G, x, y);
        if (c === 'mercator' && Math.abs(at.z[1]) > 13) continue;
        const Z = T.fromBall(at.p, [0, 0]);
        assert.ok(copies.some((t) => Math.hypot(t.s * Z[0] + t.u - at.z[0], t.s * Z[1] + t.v - at.z[1]) < 1e-5), `${c} ${W}x${H} zoom ${z}: no copy at ${at.z}`);
      }
    }
  }
  const G = sphereChartGeom('peirce', 900, 700, [0.4, -1.1], 1), A = peirceVisibleTiles(G, PEIRCE_K), B = sheetCopies(G, PEIRCE_K);
  assert.deepEqual(B, A.map((t) => ({ s: t.even ? 1 : -1, u: t.m * PEIRCE_TILE, v: t.n * PEIRCE_TILE, even: t.even })));
});

test('a line of the ball goes onto a sheet without a break, and comes back: shut, after two laps round a knot, or a period away', () => {
  const circle = (a, th, n = 96) => {
    const u = Math.abs(a[2]) < 0.9 ? [-a[1], a[0], 0] : [0, a[2], -a[1]], l = Math.hypot(...u), e = u.map((x) => x / l), f = [a[1] * e[2] - a[2] * e[1], a[2] * e[0] - a[0] * e[2], a[0] * e[1] - a[1] * e[0]];
    return Array.from({ length: n }, (_, k) => { const t = 2 * Math.PI * k / n, c = Math.cos(th), s = Math.sin(th); return a.map((x, i) => c * x + s * (Math.cos(t) * e[i] + Math.sin(t) * f[i])); });
  };
  for (const c of ['lee', 'mercator']) {
    const T = sheetOf(c), seen = new Set();
    for (let k = 0; k < 160; k++) {
      const a = onBall(), th = 0.15 + 1.4 * rnd(), pts = circle(a, th), inside = T.knots.filter((q) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2] > Math.cos(th));
      if (T.knots.some((q) => Math.abs(Math.acos(Math.max(-1, Math.min(1, a[0] * q[0] + a[1] * q[1] + a[2] * q[2]))) - th) < 0.03)) continue;
      const L = sheetLift(c, pts, true, false), n = inside.length;
      const want = c === 'mercator' ? (n === 1 ? 'wave' : 'closed') : n % 2 ? 'closed' : n === 2 ? 'wave' : 'closed';
      assert.equal(L.kind, want, `${c}: round ${n} knots`);
      assert.equal(L.evenOnly, c === 'lee' && n % 2 === 1, `${c}: round ${n}`);
      seen.add(`${c}${n}`);
      for (let i = 0; i < L.pts.length; i++) {
        assert.ok(gap(T.toBall(...L.pts[i]), L.s2[i]) < 1e-9, 'each point where the map has it');
        if (i) assert.ok(Math.hypot(L.pts[i][0] - L.pts[i - 1][0], L.pts[i][1] - L.pts[i - 1][1]) < 0.35, `${c}: a break of the line`);
      }
      if (L.kind === 'wave') { const [x, y] = L.period; assert.ok(Math.hypot(L.pts.at(-1)[0] - L.pts[0][0] - x, L.pts.at(-1)[1] - L.pts[0][1] - y) < 1e-6 && Math.hypot(x, y) > 3); }
    }
    assert.ok(seen.size >= (c === 'lee' ? 3 : 2), [...seen].join());
  }
  // (Peirce's is the one it was)
  const pts = circle([0.2, 0.3, 0.93].map((x) => x / Math.hypot(0.2, 0.3, 0.93)), 0.7);
  assert.deepEqual(sheetLift('peirce', pts, true, false), peirceLiftCurve(pts, true, false));
});

// ---- the first view, at each of his screens

test('the whole ball is in sight as each sheet opens, at every one of his screens but for the sides of Mercator\'s strip where the picture is no wider than high, and stands in the middle', () => {
  for (const d of DEVICES) {
    // (a wide window is all picture; an upright phone's picture is a square of the window's width less its margins)
    const W = d.viewport.width < 600 ? d.viewport.width - 22 : d.viewport.width, H = d.viewport.width < 600 ? W : d.viewport.height;
    for (const c of SHEETS) {
      const T = sheetOf(c), G = sphereChartGeom(c, W, H, [0, 0], 1), copies = sheetCopies(G, T.span);
      // (of Mercator's strip an upright phone shows some four fifths of a turn since Wed 30 Dec 2026, as Orbiflow Mini does: "match full to the mini". Until then all of one, a third smaller. And of 100 parts 97 are in the laptop's window in Spacesheep's frame, which is hardly wider than high)
      let seen = 0, n = 0; const part = c === 'mercator' ? Math.min(1, W / (T.play * G.S)) : 1;
      for (let i = 0; i < 1500; i++) {
        const p = onBall();
        // (Mercator's poles are out at infinity: what a first view holds of it ends at 80 degrees)
        if (c === 'mercator' && Math.abs(p[1]) > Math.sin(80 * Math.PI / 180)) continue;
        const Z = T.fromBall(p, [0, 0]);
        n++;
        if (copies.some((t) => Math.abs(G.S * (t.s * Z[0] + t.u)) <= W / 2 && Math.abs(G.S * (t.s * Z[1] + t.v)) <= H / 2)) seen++;
      }
      if (part < 1) assert.ok(part > (d.viewport.width < 600 ? 0.79 : 0.97) && Math.abs(seen / n - part) < 0.04, `${d.id}, ${c}: ${seen} of ${n} points are in sight`); else assert.equal(seen, n, `${d.id}, ${c}: ${n - seen} of ${n} points are out of sight`);
      // (and its features as large as Peirce's, which he likes, or not much smaller: Lee's have .89 of their size since those open 1.2 times as large)
      if (c !== 'peirce') assert.ok(G.S >= 0.89 * sphereScaleAt(sphereChartGeom('peirce', W, H, [0, 0], 1), [0, 0, 1]), `${d.id}, ${c}: ${G.S}`);
      const mid = unprojectSphere(G, W / 2, H / 2);
      assert.ok(gap(mid.p, [0, 0, 1]) < 1e-12, `${c}: the point in front is in the middle`);
    }
  }
});

const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]));
const turned = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const go = (M, p) => [0, 1, 2].map((i) => M[3 * i] * p[0] + M[3 * i + 1] * p[1] + M[3 * i + 2] * p[2]);
/** How many of the surface's motions, seen as it stands, carry a sheet's knots to its knots. */
const kept = (m, knots) => m.st.group.filter((g) => { const M = mul(mul(m.st.view, g.M), turned(m.st.view)); return knots.every((k) => knots.some((q) => gap(go(M, k), q) < 1e-6)); });

test('on Lee\'s triangle 332, 432, 532 and their kin stand by their own axes, a wallpaper 632; and with its axis upright every sphere that has one is a frieze on Mercator\'s strip', () => {
  // (so the strip opened until Wed 30 Dec 2026, and a link that was made of it then says how the ball stands)
  const UPRIGHT = '-0.5_-0.5_-0.5_0.5', AXIAL = ['1', '*', 'x', '22', '33', '44', '55', '*22', '*33', '*55', '3*', '4*', '3x', '4x', '222', '223', '224', '225', '*222', '*223', '*225', '2*2', '2*3', '2*5'];
  for (const sig of AXIAL) { const m = decode(`k=${sig}&chart=mercator&v=${UPRIGHT}`); assert.equal(kept(m, MERCATOR.knots).length, m.st.group.length, `${sig}: all its motions are the strip's`); }
  for (const [sig, n] of [['332', 12], ['*332', 24], ['3*2', 12], ['432', 12], ['*432', 24], ['532', 12], ['*532', 12]]) {
    const m = makeModel(sig);
    standSphere(m.st, 'lee');
    const k = kept(m, LEE.knots);
    assert.equal(k.filter((g) => !g.flip).length, 12, `${sig}: the tetrahedron's twelve turns`); assert.equal(k.length, n, sig);
  }
  // (a surface with one axis has as many of them as there can be: a half of it, a third, or its twofold turns)
  for (const [sig, n] of [['22', 2], ['33', 3], ['222', 4], ['223', 3], ['224', 4], ['*33', 6], ['2*2', 8], ['*222', 4]]) { const m = makeModel(sig); standSphere(m.st, 'lee'); assert.equal(kept(m, LEE.knots).length, n, sig); }
});

// (Wed 30 Dec 2026, typed, of the strip in Orbiflow Mini, where the ball stands as on the globe: "I like the mini choice, make it backport the Mini choice back to full.")
test('Lee\'s triangle has a stand of its own, and every other chart, Mercator\'s strip too, has the ball as the globe has it, however it was turned; each sheet is slid as it was left', () => {
  const m = makeModel('532'), st = m.st, globe = st.view.slice(), slid = () => st.peircePan.map((x) => +x.toFixed(9));
  assert.deepEqual(SPHERE_CHARTS.map(standOf), SPHERE_CHARTS.map((c) => (c === 'lee' ? 'lee' : 'ball')));
  standSphere(st, 'peirce'); panPeirce(st, 0.7, -0.3);
  standSphere(st, 'lee'); panPeirce(st, 1.1, 0.4);
  const lee = { view: st.view.slice(), pan: st.peircePan.slice() };
  assert.equal(standSphere(st, 'mercator'), true, 'it stands another way than on Lee\'s'); assert.deepEqual(st.view, globe); assert.deepEqual(slid(), [0, 0]);
  panPeirce(st, -2, 9);
  assert.deepEqual(slid(), [-2, MERC_SLIDE], 'the strip is held where its middle line is in sight');
  standSphere(st, 'lee'); assert.deepEqual({ view: st.view, pan: st.peircePan }, lee);
  for (const c of ['stereo', 'peirce', 'globe']) { standSphere(st, c); assert.deepEqual(st.view, globe); assert.deepEqual(slid(), [0.7, -0.3], `${c} has the slide of Peirce's square`); }
  // (turned on the globe it is turned on the strip, and the other way round)
  stepSphere(st, 0.3, -0.5); const turned = st.view.slice();
  assert.equal(standSphere(st, 'mercator'), false, 'it stands as it stood'); assert.deepEqual(st.view, turned); assert.deepEqual(slid(), [-2, MERC_SLIDE]);
  stepSphere(st, 0, 0, 0.8); const again = st.view.slice();
  standSphere(st, 'globe'); assert.deepEqual(st.view, again);
  standSphere(st, 'lee'); assert.deepEqual({ view: st.view, pan: st.peircePan }, lee);
  // (and what a hand turns on Lee's triangle is that one's alone, there and back)
  stepSphere(st, 0.2, 0.1, -0.4); const own = st.view.slice();
  standSphere(st, 'mercator'); assert.deepEqual(st.view, again); standSphere(st, 'lee'); assert.deepEqual(st.view, own);
  standSphere(st, 'mercator'); recentre(m); assert.deepEqual([st.view, st.peircePan], [globe, [0, 0]]); assert.equal(viewToken(m), homeTokenSphere(st));
  // (the hand slides a sheet by whole periods least, whichever it is)
  for (const c of SHEETS) { standSphere(st, c); st.peircePan = [0, 0]; for (let i = 0; i < 100; i++) panPeirce(st, 1.3, 0); assert.ok(Math.abs(st.peircePan[0]) <= sheetOf(c).play / 2 + 1e-9, c); }
});

// (a slide is brought back by whole periods of its own sheet, and Mercator's strip has a lap of 6.28 where Peirce's square has 7.42. Told by the square's, as a ball that stands on the strip as on the globe could be, one picture in each lap of Play was exposed over 1.13 units, 245 px on
// the laptop, in the Jets. The second reader of the change of Wed 30 Dec 2026 put that back, and no test saw it)
test('once round and once more on every map of a ball, the fluid has the picture of a moment before one step behind, in every picture', () => {
  for (const chart of SPHERE_CHARTS) {
    const m = makeModel('532'), dom = baseFluidDomain(m), step = 0.07; standSphere(m.st, chart);
    let was = picToDomMatrix(m, dom), laps = 0, at = m.st.peircePan[0];
    for (let i = 0; i < 2.2 * (sheetOf(chart)?.play ?? 7) / step; i++) {
      panPeirce(m.st, -step, 0); if (m.st.peircePan[0] > at) laps++; at = m.st.peircePan[0];
      const now = picToDomMatrix(m, dom);
      for (const before of [picToDomBefore(now, was, dom), picToDomBeforeExact(now, was, { prevPeircePan: was.peircePan, prevSphereView: was.view }, dom)]) assert.ok(before && gap(before.peircePan, [now.peircePan[0] + step, now.peircePan[1]]) < 1e-9, `${chart}, slid to ${now.peircePan}: it was ${before?.peircePan}`);
      was = now;
    }
    assert.ok(laps >= 2, `${chart}: ${laps} laps`);
  }
});

test('an address keeps the sheet\'s stand and its slide: the view it names is read there, and one that names none opens as the sheet does', () => {
  for (const c of ['lee', 'mercator']) {
    const m = decode(`k=532&chart=${c}`);
    assert.equal(m.st.sheet, c); assert.equal(viewToken(m), homeTokenSphere(m.st)); assert.equal(viewToken(m) === viewToken(makeModel('532')), c === 'mercator', c);
    panPeirce(m.st, 0.8, c === 'lee' ? 2.9 : -1.2);
    const back = decode(`k=532&chart=${c}&v=${viewToken(m)}`);
    assert.ok(back.st.view.every((x, i) => Math.abs(x - m.st.view[i]) < 1e-6) && Math.hypot(back.st.peircePan[0] - m.st.peircePan[0], back.st.peircePan[1] - m.st.peircePan[1]) < 1e-6, `${c}: ${back.st.peircePan} against ${m.st.peircePan}`);
    recentreSphere(back.st); assert.equal(viewToken(back), homeTokenSphere(back.st));
  }
  assert.deepEqual(decode('k=532&chart=peirce').st.view, makeModel('532').st.view);
  // (a link that was made on the strip while the ball stood upright there says so, and how it was slid: by the strip's own period, of which Peirce's square has another)
  const old = decode('k=532&chart=mercator&v=-0.2201396_0.0299124_-0.2221015_0.949376_-3_1.4'), five = old.st.group.filter((g) => !g.flip && gap(go(mul(mul(old.st.view, g.M), turned(old.st.view)), [0, 1, 0]), [0, 1, 0]) < 1e-6);
  assert.equal(five.length, 5, 'its axis of order 5 is upright'); assert.deepEqual(old.st.peircePan, [-3, 1.4]);
});

test('where a sheet shows a point: the copy nearest the picture\'s middle wherever the sheet is slid, and no place for an end of the strip', () => {
  for (const c of SHEETS) {
    const T = sheetOf(c), G = sphereChartGeom(c, 1200, 800, T.wrap(2.6, 1.7), 1);
    for (let i = 0; i < 300; i++) {
      const p = onBall(), s = sheetScreen(G, p);
      if (c === 'mercator' && Math.abs(p[1]) > 0.999) continue;
      assert.ok(gap(unprojectSphere(G, s[0], s[1]).p, p) < 1e-7);
      const others = sheetCopies(G, T.span).map((t) => { const Z = T.fromBall(p, [0, 0]); return Math.hypot(G.S * (t.s * Z[0] + t.u + G.ox), G.S * (t.s * Z[1] + t.v + G.oy)); });
      assert.ok(Math.hypot(s[0] - 600, s[1] - 400) <= Math.min(...others) + 1e-6, c);
    }
  }
  const G = sphereChartGeom('mercator', 1200, 800, [0, 0], 1);
  assert.equal(sheetScreen(G, [0, 1, 0]), null); assert.equal(sheetScreen(G, [0, -1, 0]), null);
  assert.ok(projectSphere(G, [0, 1, 0]).every(Number.isFinite));
});

// ---- the prints that carry an outline onto a sheet point by point: the Scrolls, the Clocks, and what he draws
const PRINTED = ['532', '*532', '432', '332', '3*2', '22', '33', '*22', '2*', '3*', '2x', 'x', '*', '1', '222', '223', '2*2'];
/** The copies of the surface's piece as a chart of the ball has them: the motion of each, from the piece to the picture. */
const copiesOn = (sig, chart) => { const m = makeModel(sig); standSphere(m.st, chart); return baseFluidDomain(m).group.map((g) => mul3(m.st.view, g.M || g)); };
const carried = (chart) => ({ peirce: { chartId: SPHERE_CHART_IDS[chart] }, rigid: false, space: (P, x, o) => { const q = apply3(P, x), l = Math.hypot(...q); o[0] = q[0] / l; o[1] = q[1] / l; o[2] = q[2] / l; } });

test('a scroll is whole on every sheet: no piece of its band is left out for being long, by the ends of Mercator\'s strip as by a knot', () => {
  // (the second reading of Tue 22 Dec 2026: at 0.5 of the sheet's units the scrolls nearest the poles of 432, 3*2, 2*, x and eight
  // more came without their middles, and every still of 532 was whole)
  for (const chart of SHEETS) for (const sig of PRINTED) {
    const set = buildClocks(tcGroup(baseFluidDomain(makeModel(sig))), null, null, false), M = SCROLLS[3], src = set.bodies[3], n = src.length, far = sheetHand(SPHERE_CHART_IDS[chart]).far;
    for (const P of copiesOn(sig, chart)) {
      const { L, near } = liftInSquare(carried(chart), P, M, src), at = (i) => ((i % n) + n) % n;
      for (let k = 0; k + 1 < M.rl.length; k++) {
        if (near[k] === 1) continue;   // (round a knot, and by an end of the strip, a piece is laid in cells)
        const c = [M.tip + k, M.tip + k + 1, M.tip - k - 1, M.tip - k].map(at);
        for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], d = Math.abs(L[2 * a] - L[2 * b]) + Math.abs(L[2 * a + 1] - L[2 * b + 1]); assert.ok(d < far, `${sig} on ${chart}: a side of ${d.toFixed(2)} is torn at ${far.toFixed(2)}`); }
      }
    }
  }
});

// (Thu 31 Dec 2026: with the ball turned by two fingers a piece just outside of those that are cut into cells may be over 1.12 of the sheet's units long by an end of the strip, and what was longer than 1.11 was left out: a scroll without its tip, for as long as the ball stood so. Four such, found by small turns towards the longest)
test('nor is one with the ball turned any way: each piece of a scroll is in a run or in cells, however long the strip has it', () => {
  for (const [sig, lod, P] of [['x', 0, [0.89242, -0.441185, 0.094562, -0.002777, -0.214943, -0.976623, -0.451197, -0.871295, 0.193045]], ['223', 0, [-0.71564, -0.170564, 0.677324, 0.566232, 0.4261, 0.705564, -0.408951, 0.888452, -0.208356]], ['2*2', 0, [0.388074, -0.512149, -0.766225, 0.82425, 0.564815, 0.039937, 0.412322, -0.64706, 0.64133]], ['226', 1, [-0.444449, 0.894033, 0.056305, -0.716694, -0.317174, -0.621088, -0.537414, -0.316395, 0.781716]]]) {
    const m = makeModel(sig); standSphere(m.st, 'mercator'); const set = buildClocks(tcGroup(baseFluidDomain(m)), null, null, false), M = SCROLLS[lod], last = M.rl.length - 1, [W, H] = [1200, 800], rungs = new Uint8Array(last), { near } = liftInSquare(carried('mercator'), P, M, set.bodies[lod]);
    // (as the layout of the still print has it, at a size of the map at which it takes this fineness)
    let items = []; for (let zoom = 0.02; zoom < 20 && !items.length; zoom *= 1.2) {
      const G = sphereChartGeom('mercator', W, H, [0, 0], zoom), disc = { sphereChart: 'mercator', sphereGeom: () => G }, layout = createClocksLayout(); layout.lay({ set, disc, C: carrier(disc, 'S'), T: P, W, H, kind: 'S', chart: 'mercator', mesh: true, still: true, rests: true, closed: false, chartKey: 'mercator', zoom }, [{ M: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: set.q, vi: 0 }], 0.5, null);
      items = layout.laid.items.flat().filter((it) => it.lod === lod);
    }
    assert.ok(items.some((it) => it.runs), `${sig}: it is not laid at that fineness`);
    for (const { runs = [] } of items) for (let r = 0; r < runs.length; r += 2) rungs.fill(1, runs[r], runs[r + 1]);
    assert.deepEqual([...rungs].flatMap((x, k) => (x || near[k] ? [] : [k])), [], `${sig}: these pieces of ${last} are nowhere`);
  }
});

// (Wed 30 Dec 2026: the ball leans on the strip since that day, and a scroll lies over each of its ends. One was 8,000 to 14,000 cells, out to where no picture goes; a ball's took 40 to 85 ms to be laid, for 5 to 15 on Peirce's square)
test('a scroll that lies over an end of Mercator\'s strip is there from side to side as far up as a picture can show, in few enough cells; and one that does not has none above its outline', () => {
  const chart = 'mercator'; let over = 0, beside = 0;
  for (const sig of [...PRINTED, '*332', '*432', '*223', '2*3']) for (const lod of [1, 3]) {
    const set = buildClocks(tcGroup(baseFluidDomain(makeModel(sig))), null, null, false), M = SCROLLS[lod], src = set.bodies[lod]; let all = 0;
    for (const P of copiesOn(sig, chart)) {
      const { cells } = liftInSquare(carried(chart), P, M, src), n = src.length, foot = ((M.tip + M.rl.length - 1) % n + n) % n, on = src.map((x) => { const q = apply3(P, x), l = Math.hypot(...q); return q.map((v) => v / l); });
      // (its outline as it is drawn, clocks-outline.js, smoothRun: a curve through its places, and straight across the foot. Told by its chords it goes by the other side of an end that it comes within a hundredth of)
      const ball = on.flatMap((p, i) => { const [h, q, g] = [-1, 1, 2].map((d) => on[(i + d + n) % n]); return Array.from({ length: 16 }, (_, j) => { const t = j / 16, r = 1 - t; return p.map((x, k) => (i === foot ? r * x + t * q[k] : r * r * r * x + 3 * r * r * t * (x + (q[k] - h[k]) / 6) + 3 * r * t * t * (q[k] - (g[k] - x) / 6) + t * t * t * q[k])); }); }).map((q) => { const l = Math.hypot(...q); return q.map((x) => x / l); });
      all += cells.length / 12;
      for (const end of [1, -1]) {
        // (which way round the end the outline goes, and how near it comes: told on the ball)
        let round = 0, high = 0;
        ball.forEach((a, i) => { const [u, v] = s2ToMerc(a), d = s2ToMerc(ball[(i + 1) % ball.length])[0] - u; round += d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); high = Math.max(high, end * v); });
        // (round both ends at once goes a scroll that lies over neither)
        const inside = Math.abs(round) > 3 && ball.reduce((sum, p) => sum + p[1], 0) * end > 0;
        for (const v of [high + 0.4, 8.6, 9.9, 10.9]) if (v > high + 0.3) for (let u = -3.1; u < 3.14; u += 0.31) {
          // (a cell across the seam stands on one side of it, and the strip has it on the other a turn away; and one of a scroll that winds round the end as many turns on as that has gone)
          const here = [-2, -1, 0, 1, 2].some((k) => { const x = u + 2 * Math.PI * k; for (let q = 0; q < cells.length; q += 12) { let c = 0; for (let i = 0; i < 8; i += 2) c += Math.sign((cells[q + ((i + 2) & 7)] - cells[q + i]) * (end * v - cells[q + i + 1]) - (cells[q + ((i + 3) & 7)] - cells[q + i + 1]) * (x - cells[q + i])); if (Math.abs(c) >= 3) return true; } return false; });
          assert.equal(here, inside, `${sig}, ${lod}: ${inside ? 'nothing' : 'something'} at ${u.toFixed(2)}, ${(end * v).toFixed(1)}, where the outline goes up to ${high.toFixed(1)}`);
        }
        if (inside) over++; else beside++;
      }
      // (they are filled as one path, in which two that go round opposite ways are nothing where they lie over each other: the large ones by the lower end had a row of holes at their foot on the day that they were made)
      const ways = new Set(); for (let q = 0; q < cells.length; q += 12) { const c = cells.subarray(q, q + 8), turn = (c[4] - c[0]) * (c[7] - c[3]) - (c[5] - c[1]) * (c[6] - c[2]); if (Math.abs(turn) > 1e-9 && Math.max(Math.abs(c[4] - c[0]), Math.abs(c[6] - c[2])) < 1) ways.add(Math.sign(turn)); }
      assert.ok(ways.size <= 1, `${sig}, ${lod}: its cells go round both ways`);
      for (let q = 0; q < cells.length; q += 12) assert.ok(cells[q + 9] > cells[q + 8] && cells[q + 9] <= Math.floor(cells[q + 8] + 1e-6) + 1 + 1e-6 && cells[q + 8] >= 0 && cells[q + 9] < M.rl.length, 'each cell is on one rung');
    }
    assert.ok(all < 19000, `${sig}, ${lod}: ${all} cells`);          // (∗532 had 32,438)
  }
  assert.ok(over >= 30 && beside > 1000, `${over} over an end, ${beside} beside one`);
});

// (Wed 30 Dec 2026: a cell was laid only where its first corner stood within 80 px of the picture, and one of a zoomed map is larger than that. On Peirce's square a scroll by a knot had pieces missing at the edge in one view of four at four times, the largest some 180 px long)
test('a cell of a scroll that stands in the edge of the picture is laid, however near the picture is', () => {
  const [W, H] = [1717, 908], late = []; let laid = 0;
  for (const chart of SHEETS) for (const sig of ['432', 'x']) for (const zoom of [4, 8]) for (let i = 0; i < 5; i++) {
    const m = makeModel(sig); standSphere(m.st, chart);
    const G = sphereChartGeom(chart, W, H, sheetOf(chart).wrap((rnd() - 0.5) * 6, (rnd() - 0.5) * 4), zoom), disc = { sphereChart: chart, sphereGeom: () => G }, set = buildClocks(tcGroup(baseFluidDomain(m)), null, null, false), T = m.st.view, copies = clockCopies(set, () => 1, null, 3000);
    const layout = createClocksLayout();
    layout.lay({ set, disc, C: carrier(disc, 'S'), T, W, H, kind: 'S', chart, mesh: true, still: false, rests: false, closed: false, chartKey: chart, zoom }, copies, 0.5, null);
    // (each is there by its middle, for a cell is made a hair larger as it is laid)
    const mid = (c, q) => [0.25 * (c[q] + c[q + 2] + c[q + 4] + c[q + 6]), 0.25 * (c[q + 1] + c[q + 3] + c[q + 5] + c[q + 7])], name = ([x, y]) => `${Math.round(x)},${Math.round(y)}`, there = new Set(), lods = new Set();
    for (const it of layout.laid.items.flat()) if (it.cells) { lods.add(it.lod); for (let q = 0; q < it.cells.length; q += 12) { const [x, y] = mid(it.cells, q); for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) there.add(name([x + dx, y + dy])); } }
    for (const c of copies) for (const lod of lods) {
      if (lods.size > 1) continue;
      const { cells } = liftInSquare(carried(chart), mul3(T, c.M), SCROLLS[lod], set.bodies[lod]);
      for (const { s, u, v } of sheetCopies(G, sheetOf(chart).span)) for (let q = 0; q < cells.length; q += 12) {
        const p = [0, 2, 4, 6].map((k) => [G.cx + G.S * (s * cells[q + k] + u + G.ox), G.cy - G.S * (s * cells[q + k + 1] + v + G.oy)]), xs = p.map(([x]) => x), ys = p.map(([, y]) => y);
        if (Math.max(...xs) - Math.min(...xs) > 0.9 * G.S || Math.max(...xs) < 2 || Math.min(...xs) > W - 2 || Math.max(...ys) < 2 || Math.min(...ys) > H - 2) continue;
        laid++; if (!there.has(name([xs, ys].map((l) => 0.25 * l.reduce((a, b) => a + b))))) late.push(`${sig} on ${chart} at ${zoom}: one ${Math.round(Math.max(...xs) - Math.min(...xs))} px wide at ${Math.round(Math.min(...xs))}, ${Math.round(Math.min(...ys))}`);
      }
    }
  }
  assert.ok(laid > 1000 && !late.length, `${late.length} of ${laid} are not there: ${late.slice(0, 4).join('; ')}`);
});

test('the part of a scroll\'s cells between two places of its ladder, found by the row, covers what looking at every cell finds', () => {
  let parts = 0; const area = (c) => { let a = 0; for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) a += 0.5 * (c[j] * c[i + 1] - c[i] * c[j + 1]); return a; };
  for (const [sig, chart] of [['432', 'mercator'], ['*532', 'mercator'], ['332', 'peirce'], ['x', 'lee']]) for (const P of copiesOn(sig, chart)) {
    const M = SCROLLS[2], { cells } = liftInSquare(carried(chart), P, M, buildClocks(tcGroup(baseFluidDomain(makeModel(sig))), null, null, false).bodies[2]), last = M.rl.length - 1;
    if (!cells.length) continue;
    for (let i = 0; i < 40; i++) {
      const lo = i % 4 ? last * rnd() : 0, hi = i % 5 ? lo + (i % 3 ? 0.4 : 9) * rnd() : last, shapes = []; let all = 0, n = 0;
      // (S: with so many px to a unit the two copies of the ball by a knot are not laid over each other)
      const any = piecesInto({ moveTo: (x, y) => shapes.push([x, y]), lineTo: (x, y) => shapes.at(-1).push(x, y) }, { runs: [], cells, S: 1e9 }, M, lo, hi);
      for (let q = 0; q < cells.length; q += 12) {
        const [s0, s1] = [cells[q + 8], cells[q + 9]], from = Math.max(lo, s0), to = Math.min(hi, s1); if (!(to > from + 1e-9)) continue;
        const on = (a, b, f) => [0, 1].map((c) => cells[q + a + c] + f * (cells[q + b + c] - cells[q + a + c])), [f, g] = [from, to].map((s) => (s - s0) / (s1 - s0)); all += area([...on(0, 2, f), ...on(0, 2, g), ...on(6, 4, g), ...on(6, 4, f)]); n++;
      }
      assert.equal(any, n > 0); assert.ok(Math.abs(shapes.reduce((sum, c) => sum + area(c), 0) - all) < 1e-6 * (1 + Math.abs(all)), `${sig} on ${chart}, ${lo} to ${hi}`); parts += n;
    }
  }
  assert.ok(parts > 5000, String(parts));
});

test('a line he drew goes on over the edge of a copy of the ball and round a knot: a wheel is whole wherever it stands on a sheet', () => {
  const ink = createDrawInk(), row = (list) => Float64Array.from(list.flat());
  for (const chart of SHEETS) {
    const G = sphereChartGeom(chart, 1705, 1082, [0, 0], 1);
    // (a line that passes an end of Mercator's strip goes half way round it in less than a stretch, and is broken there: within a hundredth of a radian, farther up than the strip can be slid into the picture. As the ball stands since Wed 30 Dec 2026, one spoke of 3∗ does)
    const far = chart === 'mercator' ? MERC_SLIDE * G.S + 541 : Infinity, isBroken = ([, , x0, y0], [x1, y1]) => Math.hypot(x1 - x0, y1 - y0) > 1e-3 && Math.min(Math.abs(y0 - 541), Math.abs(y1 - 541)) < far;
    let laid = 0, torn = 0, long = 0;
    for (const sig of PRINTED) for (const q of [[0.36, 0.48, 0.8], [0.8, -0.36, 0.48]]) {
      const u = [0.8, -0.6, 0], a = [u[0] - q[0] * (u[0] * q[0] + u[1] * q[1]), u[1] - q[1] * (u[0] * q[0] + u[1] * q[1]), -q[2] * (u[0] * q[0] + u[1] * q[1])], l = Math.hypot(...a), e = a.map((x) => x / l), f = [q[1] * e[2] - q[2] * e[1], q[2] * e[0] - q[0] * e[2], q[0] * e[1] - q[1] * e[0]];
      const on = (r, t) => q.map((x, i) => Math.cos(r) * x + Math.sin(r) * (Math.cos(t) * e[i] + Math.sin(t) * f[i]));
      const rim = row(Array.from({ length: 40 }, (_, i) => on(0.2, (2 * Math.PI * i) / 40))), spokes = [0, 1, 2, 3, 4].map((i) => row([q, on(0.2, (2 * Math.PI * i) / 5)]));
      for (const PM of copiesOn(sig, chart)) for (const [pts, closed] of [[rim, true], ...spokes.map((s) => [s, false])]) {
        const caps = [], sink = { group: () => ({ cap: (x0, y0, x1, y1) => { caps.push([x0, y0, x1, y1]); }, line() {}, tri() {} }), flush() {} };
        ink.begin({ C: carried(chart), kind: 'S', peirce: G, tiles: [{ s: 1, u: 0, v: 0, even: true }], W: 1e6, H: 1e6, arcs: false }, 0.02, 0.3, sink);
        ink.line(PM, 300, pts, 0.01, '#fff', 1, 1, closed, 1);
        laid++;
        // (all of one line, in one copy: each stretch begins where the one before it ended)
        for (let i = 1; i < caps.length; i++) if (isBroken(caps[i - 1], caps[i])) torn++;
        if (caps.length < (closed ? 40 : 1)) torn++;
        // (and none of them leaps: a stretch of the ball is no longer on the sheet than the sheet's scale has it)
        for (const c of caps) { const p = unprojectSphere(G, c[0], c[1]).p, r = unprojectSphere(G, c[2], c[3]).p, px = G.S * Math.max(sheetOf(chart).scaleAt(p, 1e-4), sheetOf(chart).scaleAt(r, 1e-4)); if (Math.hypot(c[2] - c[0], c[3] - c[1]) > 40 + 6 * px * gap(p, r)) long++; }
      }
    }
    assert.ok(laid > 2000 && torn === 0 && long === 0, `${chart}: of ${laid} lines ${torn} are torn, and ${long} stretches leap`);
  }
});

// (Tue 22 Dec 2026: on an upright phone half of the strip's picture is its two poles, which are one texel of the ball spread
// over hundreds of px. Read with the rest they made the Jets on it 28 to 49 px a texel, and the page's telemetry, and the daily
// page made from it, would have had every minute on the strip as a blurry one)
// (Peirce's square is the measure where a knot of its stands in the middle: at five places by five, what it reads elsewhere goes
// from 1.4 to 3 with the place where one of the twenty-five falls)
test('the page tells the sharpness of the two maps by where they have a pattern: at every screen of his no worse than Peirce\'s square by a knot, to a tenth', () => {
  const read = (chart, d, pan = [0, 0], zoom = 1) => computeViewportPptGrid({ kind: 'S' }, chart, { W: d.viewport.width, H: d.viewport.height, zoom, dpr: d.dpr, dyeRes: 1024, dyeFaceRes: 512, peircePan: pan, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  for (const d of DEVICES) for (const zoom of [1, 1.3]) {
    const knot = (chart) => read(chart, d, [-sheetOf(chart).half[0] / 2, 0], zoom), square = knot('peirce'), lee = knot('lee');
    for (const [name, m] of [['Mercator', read('mercator', d, [0, 0], zoom)], ['Lee', read('lee', d, [0, 0], zoom)], ['a knot of Lee', lee]]) {
      assert.ok(m.worstPpt <= 1.1 * square.worstPpt && m.dyeFootprintCssPx <= 1.1 * square.dyeFootprintCssPx, `${name}, ${d.id} at ${zoom}: ${m.worstPpt.toFixed(1)} px a texel, ${square.worstPpt.toFixed(1)} by a knot of Peirce's`);
    }
    assert.ok(lee.centerPpt > 5 * read('lee', d, [0, 0], zoom).centerPpt, `${d.id} at ${zoom}: a knot in the middle is told as one`);
    // the strip slid up to its end: its places are on the picture, and within 80 degrees
    const up = read('mercator', d, [0, 2.2], zoom), G = sphereChartGeom('mercator', d.viewport.width, d.viewport.height, [0, 2.2], zoom);
    assert.ok(up.samples.length === 81 && up.samples.every((q) => q.sy >= 0 && q.sy <= d.viewport.height && Math.abs(Math.asin(unprojectSphere(G, q.sx, q.sy).p[1])) < 80.2 * Math.PI / 180), `${d.id} at ${zoom}, slid up: read where there is a pattern`);
  }
});
