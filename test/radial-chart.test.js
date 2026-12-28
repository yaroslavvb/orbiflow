// The radial views of the hyperbolic plane (src/radial-chart.js and their place in src/chart.js). His typed ask of
// Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds, with the central tile
// taking excessive space, such as oooooo, so maybe Azimuthal equidistant / log-radial disc ... Hyperbolic equal-area
// disc ... Soft radial pullback ... Give me an option to select some of those."
// Here: the four profiles and their inverses, the chart's projection and its way back, its two scales against the
// projection's own differences, the heading of a mark, a line drawn through its points, and the names the page goes by.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RADIAL_CHARTS, RADIAL_RANGE, RADIAL_STEP, RADIAL_SNAP, isRadialChart, radialIndex, radialParam, setRadialParam, resetRadialParams,
  radialStart, radialStartNow, startRadialParams,
  radialR, radialRho, radialDr, radialAcross, radialNorm, radialEnds, radialLeast, radialMost, radialLeastTo, radialScales,
  RADIAL_GLSL, RADIAL_PIXEL_GLSL,
} from '../src/radial-chart.js';
import { shader } from './_glsl-card.js';
import {
  CHARTS, CHARTS_OFFERED, CHARTS_MORE, CHART_NAMES, isHypChart, chartsListed, normChart, chartOf, chartZoomMin, chartZoomMax,
  chartGeom, project, projectInto, unproject, unprojectNearRim, scaleMax, scalesAt, projectIdeal, markAngleChart,
  cornerRadius, viewRadius, sightOf, funnelView, radialCurve, radialLineSeen, radialScaleAtPx, radialSeen,
} from '../src/chart.js';
import { RADIAL_ID } from '../src/chart-ids.js';
import { discMaxTravelPx } from '../src/chain-gl-geom.js';
import { axisSeen } from '../src/chain-gl-lines.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { featuresOf, fence, makeModel, parseSignature, shift } from '../src/model.js';
import { rims, scene } from '../src/pattern.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { apply, dist, inv, mul, rot, tx } from '../src/hyp.js';
import { inside } from '../src/pants.js';
import { areaOfState } from '../src/tree.js';
import { psuApplyDisc } from '../src/vendor/psu.js';
import { genExp } from '../src/vendor/motion/motion-60hz.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const W = 1000, H = 800;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
/** The point rho from the middle in the direction th. */
const at = (rho, th) => [Math.sinh(rho) * Math.cos(th), Math.sinh(rho) * Math.sin(th), Math.cosh(rho)];
/** The Lorentz product: a line's points are those with mdot(q, n) = 0. */
const mdot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const each = (fn) => { for (const chart of RADIAL_CHARTS) { resetRadialParams(); fn(chart, radialIndex(chart), radialParam(chart)); } resetRadialParams(); };

test('the four charts: their names, their numbers, and what a hand may set', () => {
  assert.deepEqual([...RADIAL_CHARTS], ['equi', 'log', 'area', 'soft']);
  assert.deepEqual([...CHARTS_MORE], ['klein', 'equi', 'area', 'soft']);
  for (const c of RADIAL_CHARTS) {
    // (not among CHARTS, the list the sweeps and the night's lab go through; 'log' is in CHARTS_OFFERED per n-1220-112435)
    assert.ok(isRadialChart(c) && isHypChart(c) && !CHARTS.includes(c), c);
    assert.equal(CHARTS_OFFERED.includes(c), c === 'log', c);
    assert.ok(CHART_NAMES[c] && /disc$/.test(CHART_NAMES[c]), c);
    const R = RADIAL_RANGE[c];
    assert.ok(R.min < R.start && R.start < R.max && (R.name === 'Reach' || R.name === 'Pull'), c);
    assert.equal(normChart(c), c);
    assert.equal(chartOf('#k=*642&chart=' + c + '&print=jets'), c);
    assert.equal(chartZoomMax(c), 8, 'a radial view is zoomed to 8 at most: the deep camera past 16 does not know it');
    assert.equal(chartZoomMin(c), 0.35);
  }
  for (const c of ['disc', 'klein', 'band', 'uhp']) { assert.ok(!isRadialChart(c) && isHypChart(c)); assert.equal(chartZoomMax(c), Infinity); }
  assert.deepEqual([...CHARTS], ['disc', 'uhp', 'klein', 'band']);
  assert.equal(isHypChart('globe'), false);
  assert.equal(normChart('nothing'), 'disc');
  // (the short list keeps its three, with the view in front where it is another: as the half-plane was listed before)
  assert.deepEqual(chartsListed('disc'), ['disc', 'log', 'band']);
  assert.deepEqual(chartsListed('uhp'), ['disc', 'log', 'band', 'uhp']);
  assert.deepEqual(chartsListed('klein'), ['disc', 'log', 'band', 'klein']);
  assert.deepEqual(chartsListed('equi'), ['disc', 'log', 'band', 'equi']);
  assert.deepEqual(chartsListed('soft'), ['disc', 'log', 'band', 'soft']);
  // (a hand's number is held to the chart's range, and a chart that has none has none)
  assert.equal(setRadialParam('equi', 100), RADIAL_RANGE.equi.max);
  assert.equal(setRadialParam('equi', -3), RADIAL_RANGE.equi.min);
  assert.equal(setRadialParam('soft', 2), 2);
  assert.equal(radialParam('soft'), 2);
  assert.equal(setRadialParam('disc', 4), undefined);
  assert.equal(radialParam('disc'), undefined);
  resetRadialParams();
  assert.equal(radialParam('soft'), RADIAL_RANGE.soft.start);
});

test('a view opens by the surface\'s tile: large tiles far out, small ones near, his 40 parts in a hundred for the equidistant disc', () => {
  // (a tile is taken for the disc of its area: its radius)
  const rhoOf = (area) => Math.acosh(1 + area / (2 * Math.PI));
  const AREAS = { '*642': Math.PI / 12, '23∞': Math.PI / 3, 3333: (4 * Math.PI) / 3, o: 2 * Math.PI, oo: 4 * Math.PI, ooo: 8 * Math.PI, oooooo: 20 * Math.PI };
  // his surface, oooooo: the equidistant disc opens with the tile's edge at 0.4 of the radius ("a tile of radius ρ=3.3
  // occupies ~40% of the disc instead of 93%"), where Poincaré's disc has it at 0.91
  const big = AREAS.oooooo, rho = rhoOf(big);
  assert.ok(near(rho, 3.0890, 1e-4), `the disc of oooooo's area has the radius ${rho}`);
  assert.ok(Math.abs(radialR(0, radialStart('equi', big), rho) - 0.4) < 0.005, 'equidistant: at 0.4');
  assert.ok(Math.tanh(rho / 2) > 0.9, 'Poincaré: past 0.9');
  assert.equal(radialStart('log', big), radialStart('equi', big), 'log-radial: the equidistant\'s reach, the same piece of the plane');
  assert.ok(radialR(1, radialStart('log', big), rho) < 0.7, 'log-radial: the tile\'s edge is well inside');
  assert.ok(Math.abs(radialR(3, radialStart('soft', big), rho) - 0.55) < 0.01, 'soft: at 0.55');
  assert.equal(radialStart('soft', big), 2.5, 'the soft disc\'s pull on oooooo is his "k ≈ 2–3"');
  // the equal-area disc opens with a dozen tiles' area inside its rim: 4 pi sinh^2(A/2) = 12 tiles
  for (const name of ['o', 'oo', 'ooo', 'oooooo']) {
    const A = radialStart('area', AREAS[name]), tiles = (4 * Math.PI * Math.sinh(A / 2) ** 2) / AREAS[name];
    assert.ok(Math.abs(tiles - 12) < 0.8, `${name}: ${tiles} tiles in the equal-area disc at ${A}`);
  }
  // small tiles open at the chart's least (the soft disc at 1.5: at 1 it is Poincaré's disc), filled and told apart
  for (const name of ['*642', '23∞']) {
    assert.deepEqual(RADIAL_CHARTS.map((c) => radialStart(c, AREAS[name])), [2, 2, 2, 1.5], name);
  }
  // a larger tile never opens nearer; every start is in the chart's range and is one of the slider's own numbers
  const names = Object.keys(AREAS).sort((a, b) => AREAS[a] - AREAS[b]);
  for (const c of RADIAL_CHARTS) {
    const R = RADIAL_RANGE[c];
    let was = -Infinity;
    for (const name of names) {
      const v = radialStart(c, AREAS[name]);
      assert.ok(v >= was, `${c}: ${name} opens at ${v}, a smaller tile at ${was}`);
      assert.ok(v >= R.min && v <= R.max, `${c} ${name}: ${v} is in its range`);
      assert.ok(Math.abs(v / RADIAL_STEP - Math.round(v / RADIAL_STEP)) < 1e-6, `${c} ${name}: ${v} is a step of the slider`);
      was = v;
    }
    assert.ok(radialStart(c, AREAS.oooooo) > radialStart(c, AREAS['*642']), `${c}: the large tile opens farther out than the small one`);
    assert.equal(radialStart(c, 1e9), R.max, `${c}: the largest tile is held to the range`);
    // (no area, or none that is a number: the chart's own start)
    for (const none of [undefined, null, NaN, 0, -1, Infinity, 'big']) assert.equal(radialStart(c, none), R.start, `${c}: ${String(none)}`);
  }
  assert.equal(radialStart('disc', 5), undefined);
});

test('a surface that is opened sets each view\'s number where no hand has; a hand\'s stays through the next surface, and a link forgets it', () => {
  const BIG = 20 * Math.PI, SMALL = Math.PI / 12, MID = (4 * Math.PI) / 3;
  resetRadialParams();
  for (const c of RADIAL_CHARTS) { assert.equal(radialParam(c), RADIAL_RANGE[c].start); assert.equal(radialStartNow(c), RADIAL_RANGE[c].start); }
  startRadialParams(BIG);
  for (const c of RADIAL_CHARTS) { assert.equal(radialParam(c), radialStart(c, BIG), c); assert.equal(radialStartNow(c), radialParam(c), c); }
  // a hand's number: the view's own start is left as it was, so the address can tell the two apart
  assert.equal(setRadialParam('equi', 4), 4);
  assert.equal(radialParam('equi'), 4);
  assert.equal(radialStartNow('equi'), radialStart('equi', BIG));
  assert.equal(radialParam('log'), radialStart('log', BIG), 'the other views keep theirs');
  // the next surface: the hand's number stays (a choice of his is his to change), the others go by the new tile
  startRadialParams(SMALL);
  assert.equal(radialParam('equi'), 4, 'the hand\'s reach is kept through a change of surface');
  assert.equal(radialStartNow('equi'), 2, 'and this surface\'s own is known beside it');
  assert.deepEqual(['log', 'area', 'soft'].map(radialParam), [2, 2, 1.5]);
  // and the one after: still the hand's
  startRadialParams(MID);
  assert.equal(radialParam('equi'), 4);
  assert.deepEqual(['log', 'area', 'soft'].map(radialParam), ['log', 'area', 'soft'].map((c) => radialStart(c, MID)));
  // put back on the surface's own, it is the surface's again: the next surface opens by its tile
  assert.equal(setRadialParam('equi', radialStartNow('equi')), radialStart('equi', MID));
  startRadialParams(BIG);
  assert.equal(radialParam('equi'), radialStart('equi', BIG));
  // a number that is none goes back to this surface's own, not to the chart's fixed one
  setRadialParam('area', 7);
  assert.equal(setRadialParam('area', 'x'), radialStart('area', BIG));
  // a link is opened: what it does not name is the surface's own, whatever a hand had set
  setRadialParam('soft', 3.5); setRadialParam('equi', 5);
  startRadialParams(SMALL, true);
  assert.deepEqual(RADIAL_CHARTS.map(radialParam), [2, 2, 2, 1.5]);
  assert.deepEqual(RADIAL_CHARTS.map(radialStartNow), [2, 2, 2, 1.5]);
  // (the slider rests on the surface's own within this much, in the same units)
  assert.ok(RADIAL_SNAP > 0 && RADIAL_SNAP <= 0.15 && RADIAL_SNAP >= RADIAL_STEP);
  resetRadialParams();
  assert.equal(radialParam('equi'), RADIAL_RANGE.equi.start);
});

test('each profile: 0 at the middle, 1 at its rim, growing all the way, and its inverse and its slope are its own', () => {
  each((chart, k, a) => {
    assert.equal(radialR(k, a, 0), 0, chart);
    if (radialEnds(k)) assert.ok(near(radialR(k, a, a), 1, 1e-12), chart + ' is 1 at its reach');
    else assert.ok(radialR(k, a, 40) > 0.9999 && radialR(k, a, 40) <= 1, chart + ' reaches its rim at infinity');
    let was = 0;
    for (let rho = 0.05; rho <= (radialEnds(k) ? a : 12); rho += 0.05) {
      const r = radialR(k, a, rho);
      assert.ok(r > was, `${chart} grows at ${rho}`);
      was = r;
      assert.ok(near(radialRho(k, a, r), rho, 1e-7), `${chart}: the way back from ${rho}`);
      const slope = (radialR(k, a, rho + 1e-5) - radialR(k, a, rho - 1e-5)) / 2e-5;
      assert.ok(near(radialDr(k, a, rho), slope, 1e-6), `${chart}: the slope at ${rho}`);
      assert.ok(near(radialAcross(k, a, rho), r / Math.sinh(rho), 1e-12));
      const two = radialScales(k, radialNorm(k, a), Math.sinh(rho), [0, 0]);
      assert.ok(near(two[0], radialDr(k, a, rho), 1e-12) && near(two[1], radialAcross(k, a, rho), 1e-12), `${chart} at ${rho}: told by the sinh of the way, ${two}`);
    }
    assert.ok(near(radialAcross(k, a, 0), radialDr(k, a, 0), 1e-12), chart + ': at the middle the two scales are one');
    for (const sh of [0, 1e-9, 1e-5, 1e-3]) for (const x of radialScales(k, radialNorm(k, a), sh, [0, 0])) assert.ok(near(x, radialDr(k, a, 0), 2 * sh + 1e-9), `${chart}, ${sh} from the middle: ${x}`);
    assert.ok(near(radialR(k, a, 1), [1 / a, Math.log(2) / Math.log1p(a), Math.sinh(0.5) / Math.sinh(a / 2), Math.tanh(1 / (2 * a))][k], 1e-12), chart + ': the profile as he wrote it');
    assert.ok(radialNorm(k, a) > 0);
  });
});

test('the soft disc with k = 1 is Poincaré\'s disc, point for point', () => {
  setRadialParam('soft', 1);
  const S = chartGeom('soft', W, H), D = chartGeom('disc', W, H);
  for (const [rho, th] of [[0.3, 0.4], [1.2, 2.5], [3.3, -1.1], [5, 0.2]]) {
    const p = at(rho, th), a = project(S, p), b = project(D, p);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${rho}`);
    assert.ok(near(a[2], b[2], 1e-6), 'and its scale is the disc\'s');
  }
  assert.ok(near(S.originScale, D.originScale, 1e-12));
  resetRadialParams();
});

test('the chart: its number, the middle\'s scale, a point there and back, and nothing beyond the rim', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H, 0, 1.3);
    assert.equal(G.chartId, RADIAL_ID);
    assert.equal(G.rk, k); assert.equal(G.ra, a);
    assert.ok(near(G.originScale, G.Rpx * radialDr(k, a, 0), 1e-12), chart);
    assert.ok(near(G.Rpx, 1.3 * 0.94 * 400, 1e-12), 'the rim is where every round chart has it, times the zoom');
    const far = Math.min(radialSeen(G), 7) * 0.97;
    for (const rho of [0, 0.01, 0.4, 1.7, far * 0.6, far]) for (const th of [0, 1.1, 2.9, -2.2]) {
      const p = at(rho, th), s = project(G, p);
      assert.ok(near(Math.hypot(s[0] - G.cx, s[1] - G.cy), G.Rpx * radialR(k, a, rho), 1e-7), `${chart}: the radius of ${rho}`);
      const back = unproject(G, s[0], s[1]);
      assert.ok(back, `${chart}: ${rho} is in the picture`);
      for (let i = 0; i < 3; i++) assert.ok(near(back.p[i], p[i], 1e-6), `${chart}: ${rho}, ${th} comes back`);
      const zr = Math.tanh(rho / 2);
      assert.ok(Math.hypot(back.z[0] - zr * Math.cos(th), back.z[1] - zr * Math.sin(th)) < 1e-7, 'and its place in Poincaré\'s disc, which the hand goes by');
    }
    // (y grows downward on the screen: a point above the middle is drawn above it)
    assert.ok(project(G, at(1, Math.PI / 2))[1] < G.cy);
    assert.equal(unproject(G, G.cx + G.Rpx * 1.01, G.cy), null, chart + ': nothing beyond the rim');
    assert.equal(unproject(G, G.cx + G.Rpx * 0.9999, G.cy), null, chart + ': nor on it');
    const rim = unprojectNearRim(G, G.cx + G.Rpx + 3, G.cy, 8);
    assert.ok(rim && rim.p[0] > 0 && Math.abs(rim.p[1]) < 1e-9, chart + ': a press just outside the rim is the point just inside it');
    assert.equal(unprojectNearRim(G, G.cx + 5, G.cy, 8), null);
  });
});

test('the two scales are the projection\'s own: a step along the radius and a step across it, measured on the screen', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H);
    const far = Math.min(radialSeen(G), 6) * 0.9;
    for (const rho of [0.2, 1, far * 0.5, far]) {
      const th = 0.7, e = 1e-5, p = at(rho, th);
      const s0 = project(G, p), sr = project(G, at(rho + e, th)), st = project(G, at(rho, th + e / Math.sinh(rho)));
      const along = Math.hypot(sr[0] - s0[0], sr[1] - s0[1]) / e, across = Math.hypot(st[0] - s0[0], st[1] - s0[1]) / e;
      const two = scalesAt(G, p);
      assert.ok(near(two[0], along, 1e-4) && near(two[1], across, 1e-4), `${chart} at ${rho}: ${two} against ${[along, across]}`);
      assert.ok(near(scaleMax(G, p), Math.max(along, across), 1e-4));
      assert.ok(near(s0[2], Math.sqrt(along * across), 1e-4), 'the scale it tells is what an area takes');
      assert.ok(near(radialScaleAtPx(G, s0[0], s0[1]), s0[2], 1e-6), 'and the same from the screen');
    }
    assert.equal(radialScaleAtPx(G, G.cx + 2 * G.Rpx, G.cy), 0);
  });
  // (Klein's disc has two as well; a chart that keeps angles has one, twice)
  const K = chartGeom('klein', W, H), D = chartGeom('disc', W, H), p = at(1.5, 0.3);
  assert.ok(scalesAt(K, p)[0] < scalesAt(K, p)[1]);
  assert.equal(scalesAt(D, p)[0], scalesAt(D, p)[1]);
});

test('a mark\'s heading is the way its tangent goes on the screen', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H);
    for (const [rho, th] of [[0, 0], [0.8, 0.5], [2.4, -1.9], [Math.min(radialSeen(G), 5) * 0.9, 2.2]]) {
      const p = at(rho, th);
      // (a tangent at p: along a line through it, by the point a little way on)
      for (const turn of [0, 1.3, 2.6]) {
        const ex = [Math.cos(th), Math.sin(th)], perp = [-Math.sin(th), Math.cos(th)], ca = Math.cos(turn), sa = Math.sin(turn);
        // (unit tangent: ca along the radius, sa across it)
        const v = [ca * Math.cosh(rho) * ex[0] + sa * perp[0], ca * Math.cosh(rho) * ex[1] + sa * perp[1], ca * Math.sinh(rho)];
        const e = 1e-6, q = [p[0] * Math.cosh(e) + v[0] * Math.sinh(e), p[1] * Math.cosh(e) + v[1] * Math.sinh(e), p[2] * Math.cosh(e) + v[2] * Math.sinh(e)];
        const s0 = project(G, p), s1 = project(G, q), want = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
        // (markAngleChart takes the heading as the first column of T, here T = [v | . | .] laid by rows)
        const T = [v[0], 0, 0, v[1], 0, 0, v[2], 0, 0];
        const got = markAngleChart(chart, 0, T, null, p);
        const d = Math.atan2(Math.sin(got - want), Math.cos(got - want));
        assert.ok(Math.abs(d) < 1e-3, `${chart} at ${rho}, ${th}, turned ${turn}: ${got} against ${want}`);
      }
    }
  });
});

test('a line is drawn through its points: every place of it is on the line, it runs from rim to rim, and a curve beside it keeps its distance', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H);
    // (lines at several distances from the middle: n = (cos t cosh d, sin t cosh d, sinh d) is d from it)
    for (const [d, t] of [[0, 0.3], [0.7, 2.1], [2, -1], [Math.min(radialSeen(G), 6) - 0.4, 0.9]]) {
      const n = [Math.cos(t) * Math.cosh(d), Math.sin(t) * Math.cosh(d), Math.sinh(d)];
      assert.ok(near(mdot(n, n), 1, 1e-9));
      assert.ok(radialLineSeen(G, n), `${chart}: a line ${d} away is seen`);
      const pts = radialCurve(G, n);
      assert.ok(pts.length >= 13, `${chart}: ${pts.length} places`);
      let inside = 0;
      for (const [x, y] of pts) {
        const q = unproject(G, x, y);
        if (!q) continue;                       // (its ends lie a little past a rim that ends the picture, or farther out than the soft disc's hand holds)
        inside++;
        assert.ok(Math.abs(mdot(q.p, n)) < 1e-6 * q.p[2], `${chart}: a place of the line is on it`);
      }
      assert.ok(inside >= 3, `${chart}: ${inside} of its ${pts.length} places are within the hand's reach`);
      const r0 = Math.hypot(pts[0][0] - G.cx, pts[0][1] - G.cy) / G.Rpx, r1 = Math.hypot(pts[pts.length - 1][0] - G.cx, pts[pts.length - 1][1] - G.cy) / G.Rpx;
      assert.ok(r0 > 0.99 && r1 > 0.99, `${chart}: from the rim to the rim (${r0}, ${r1})`);
      // (no piece of it is far from the curve: the middle of every piece lies within half a px, on the screen, of the
      //  same curve laid ten times as finely)
      const fine = radialCurve(G, n, 0, 0.02);
      const toFine = (x, y) => {
        let best = Infinity;
        for (let j = 1; j < fine.length; j++) {
          const ax = fine[j - 1][0], ay = fine[j - 1][1], bx = fine[j][0] - ax, by = fine[j][1] - ay, L = bx * bx + by * by;
          const u = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / L)) : 0;
          best = Math.min(best, Math.hypot(x - ax - u * bx, y - ay - u * by));
        }
        return best;
      };
      // (a line through the middle is straight in these views, and takes no more places laid finely)
      assert.ok(d === 0 ? fine.length === pts.length : fine.length > pts.length, `${chart}: ${fine.length} places laid finely, ${pts.length} as drawn`);
      for (let i = 1; i < pts.length; i++) {
        const off = toFine((pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2);
        assert.ok(off < 0.5, `${chart}: a chord's middle is ${off} px off the line`);
      }
      // (the curve half a unit beside it, on the side the normal shows)
      for (const [x, y] of radialCurve(G, n, 0.5)) { const q = unproject(G, x, y); if (q) assert.ok(Math.abs(Math.asinh(mdot(q.p, n)) - 0.5) < 1e-6, chart); }
    }
    if (radialEnds(k)) {
      const d = a + 0.5, n = [Math.cosh(d), 0, Math.sinh(d)];
      assert.equal(radialLineSeen(G, n), false, chart + ': a line beyond the rim is not seen');
      assert.deepEqual(radialCurve(G, n), []);
    }
  });
  assert.deepEqual(radialCurve(chartGeom('disc', W, H), [1, 0, 0]), [], 'only a radial view draws its lines so');
});

test('how far the picture goes: its corner, its scene, a band\'s sight, a cusp and a funnel', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H);
    // (the whole rim is in the window: a view that ends at its reach shows as far as that, the soft one without end)
    assert.equal(cornerRadius(G), radialEnds(k) ? a : Infinity, chart);
    const vr = viewRadius(G);
    assert.ok(vr >= 1.8 && vr <= 9 && (!radialEnds(k) || vr <= a + 1e-9), `${chart}: the scene goes ${vr} out`);
    // (zoomed in, the corner of the window is nearer than the rim)
    const Z = chartGeom(chart, W, H, 0, 4);
    assert.ok(cornerRadius(Z) < (radialEnds(k) ? a : 20) && cornerRadius(Z) > 0);
    assert.ok(viewRadius(Z) <= viewRadius(G) + 1e-9);
    const s = sightOf(G, 0.05, 0.6);
    assert.ok(s > 0 && s <= radialSeen(G) + 1e-9, `${chart}: a band is seen ${s} out`);
    // (a cusp straight to the right: on the rim there; its size is half of what its horodisc takes of the radius)
    const X = [Math.cosh(2) * 1, 0, Math.cosh(2)], pt = projectIdeal(G, X);
    assert.ok(near(pt.x, G.cx + G.Rpx, 1e-9) && near(pt.y, G.cy, 1e-9) && pt.atInf === false);
    assert.ok(pt.rad >= 0 && pt.rad <= G.Rpx / 2);
    const out = [0, 0, 0];
    funnelView(G, [Math.cosh(1), 0, -Math.sinh(1)], G.Rpx, out);
    assert.ok(out[2] > 30 && out[0] === 0 && out[1] === 1, chart + ': a funnel whose cuff is near is shown, with its levels');
    if (radialEnds(k)) { funnelView(G, [Math.cosh(a + 1), 0, -Math.sinh(a + 1)], G.Rpx, out); assert.deepEqual([out[0], out[2]], [1, 0], chart + ': one beyond the rim is not'); }
  });
});

// His note of Tue 22 Dec 2026, 12:59, at o2 in the log-radial disc: "I'm seeing pops happening when I scroll, so I think it
// switches between the regular view and the approximate view, and there's something about approximation that changes the
// intensity." One of the three causes was the walk of the copies (page-scene-reach.js): it ended at the view's rim, so that
// the painters let the copies go over the last 0.65 inside it (chain-gl-insts.js, setFadeZUniform), and a moving picture's
// ended where a tile is 5 px wide, a resting one's where it is 3.
test('n-1222-125955: a radial view\'s copies are walked as far at rest as under a hand, out to its rim and as much further as a cell reaches; and none is let go in the picture while its tile is wider than 5 px', () => {
  const TILE = 4, SIGS = ['*642', '*2223', '23i', '3333', 'o2', 'oo', 'oooooo', 'of', 'fff', 'ff', '22f', '2*33', 'o×'];
  let whole = 0, cut = 0;
  for (const { viewport: { width, height } } of DEVICES) for (const sig of SIGS) {
    const m = makeModel(parseSignature(sig)), area = areaOfState(m.st); resetRadialParams(); startRadialParams(area);
    for (const chart of RADIAL_CHARTS) for (const zoom of [1, 3]) for (const [print, reach] of [['chain', 1.1], ['drops', 0.9], ['quotient', 0]]) {
      const Gz = chartGeom(chart, width, height, 0, zoom), rim = Math.min(radialSeen(Gz), cornerRadius(Gz)), what = `${sig} ${chart} ${print} at zoom ${zoom} on ${width} by ${height}`;
      const collar = Object.assign([{ reach }], { byTile: print === 'quotient' });
      const page = { view: { m, chartKind: chart }, print: { kind: print, size: [0.6], cornerSize: [] }, pane: { collar }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
      const disc = { Rpx: () => Gz.Rpx, cornerAt: () => cornerRadius(Gz), radius: () => viewRadius(Gz), chainGL: () => true, hasChainGL: () => true, rect: () => ({ width, height }) };
      const no = () => false, R = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: no, strandy: () => print === 'chain', figured: (p) => p === 'drops', marksOn: () => true, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null });
      const walk = (more) => R.walkOf({ m, disc, preRaw: null, sliding: false, moving: false, allowOnlyLines: false, marksAlone: false, paneOn: false, inLodStill: false, fluid: { hasDomain: no }, governor: { tier: 0 }, lodGov: { jsEma: 1, lod: 0, hasDir: false }, ...more });
      const rest = walk({}), hand = walk({ moving: true, lodGov: { jsEma: 9, lod: 1, hasDir: true, ux: 1, uy: 0 }, governor: { tier: 2 } }), slider = walk({ moving: true, sliding: true, lodGov: { jsEma: 9, lod: 1, hasDir: false }, governor: { tier: 2 } });
      const told = (w) => [w.rBase, w.rFade, w.scaleCull.kMin, w.scaleCull.segKMin, w.scaleCull.zOf(w.scaleCull.kMin), w.dirCull];
      assert.deepEqual(told(hand), told(rest), `${what}: a hand's walk is the walk at rest`);
      assert.deepEqual(told(slider), told(rest), `${what}: and a slider's`);
      assert.equal(rest.rBase, R.sceneRadius(), `${what}: the list of what is printed goes as far`);
      // (how wide a tile is across the radius, by its own size: the check's own reading of the rule)
      const wide = (rho) => Gz.Rpx * radialAcross(Gz.rk, Gz.ra, rho) * Math.sqrt(Math.max(0.05, area || 400)), goes = rest.rFade - 0.35;   // (ff and 22f have no area: their copies stand in a row, as far as it goes)
      assert.ok(goes >= rim - 1e-6 || wide(goes) < 5.01, `${what}: the copies are let go from ${goes.toFixed(2)} on, where a tile is ${wide(goes).toFixed(1)} px wide, and the picture goes to ${rim.toFixed(2)}`);
      const end = rest.rFade - 0.15, to = Math.min(rim, end), need = to + Math.max(print === 'drops' ? 0.83 * 0.6 : 0, reach);
      assert.ok(wide(end) > TILE - 0.01 && (wide(end) < TILE + 0.01 || end > 9.59), `${what}: a tile is told apart at ${TILE} px, and the copies are let go where it is ${wide(end).toFixed(2)}`);
      assert.ok(rest.rBase >= to - 1e-6 && rest.rBase + rest.beyond >= need - 1e-6, `${what}: the tiles are walked to ${rest.rBase.toFixed(2)} and their marks to ${(rest.rBase + rest.beyond).toFixed(2)}, the picture goes to ${to.toFixed(2)} and a cell that shows in it may be listed ${need.toFixed(2)} out`);
      if (goes >= rim) whole++; else cut++;
    }
  }
  resetRadialParams();
  assert.ok(whole > 200 && cut > 200, `both kinds were met: ${whole} views whole to their rim, ${cut} that end where a tile gives out`);
  // his own view: o2 in the log-radial disc on his laptop. (The walk ended at 2.55 and the copies went out from 1.9 on, 0.87 of the radius)
  const m = makeModel(parseSignature('o2')); startRadialParams(areaOfState(m.st)); const G = chartGeom('log', 1572, 934), rim = radialSeen(G); resetRadialParams();
  assert.ok(Math.abs(rim - 2.4) < 0.01, `o2's log-radial view ends at ${rim}`);
});

test('n-1222-125955: every copy of a band that comes into a radial view is in its scene, at the opening view and wherever a hand has taken it, and few that do not', () => {
  // (until Tue 22 Dec 2026 the walk ended at the rim: 3333's bands were gone wherever their cell's middle lay past it. A walk
  //  as far as the bands reach has them all, and on a large surface ten times the tiles: their marks go so far, the tiles do not)
  let copies = 0;
  for (const [sig, chart] of [['o2', 'log'], ['3333', 'equi'], ['3333', 'log'], ['23i', 'area'], ['2*33', 'log'], ['of', 'log'], ['oof', 'log'], ['oiii', 'log'], ['o×', 'equi'], ['2345', 'area']]) {
    const model = () => makeModel(parseSignature(sig)); resetRadialParams(); startRadialParams(areaOfState(model().st));
    const G = chartGeom(chart, 1705, 1082), feats = featuresOf(model()), of = new Map(feats.map((f, i) => [f.key, i])), no = () => false;
    const collar = rimsMapToCollar(rims(model(), Object.fromEntries(feats.map((f) => [f.key, 0]))), feats), reach = Math.max(...collar.map((c) => (c && c.reach) || 0));
    const band = collar.map((c) => (c ? (c.strands ? c.strands.flat() : [...c]) : []).filter((q) => Array.isArray(q) && q.length === 3));
    const disc = { Rpx: () => G.Rpx, cornerAt: () => cornerRadius(G), radius: () => viewRadius(G), chainGL: () => true, hasChainGL: () => true, rect: () => ({ width: 1705, height: 1082 }) };
    const list = (sc) => [...sc.cones, ...sc.rows.map((r) => ({ f: of.get('c' + r.c + (r.s === 0 ? '-' : r.s === 1 ? '+' : '')), T: r.F })), ...sc.cusps.map((r) => ({ f: r.f, T: r.F }))].filter((c) => c.T && band[c.f] && band[c.f].length);
    for (const [along, turned] of [[0, 0], [0.7, 0.4], [-1.1, 1.3]]) {
      const there = () => { const m = model(); if (along) { shift(m, mul(rot(turned), tx(along))); fence(m); } return m; }, m = there();
      const page = { view: { m, chartKind: chart }, print: { kind: 'chain', size: [], cornerSize: [] }, pane: { collar }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
      const walk = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: no, strandy: () => true, figured: no, marksOn: () => true, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null }).walkOf({ m, disc, fluid: { hasDomain: no }, governor: { tier: 0 }, lodGov: { jsEma: 1 } });
      const rim = Math.min(radialSeen(G), walk.rFade - 0.35), zr = Math.cosh(rim), got = scene(m, walk.rBase, { ...walk, cache: false }), have = list(got);
      const whole = scene(there(), Math.min(9.3, rim + reach + 0.15), { cache: false }), want = list(whole).filter((c) => band[c.f].some((q) => c.T[6] * q[0] + c.T[7] * q[1] + c.T[8] * q[2] <= zr));
      const missing = want.filter((c) => !have.some((h) => h.f === c.f && dist([h.T[2], h.T[5], h.T[8]], [c.T[2], c.T[5], c.T[8]]) < 1e-4)); copies += want.length;
      assert.equal(missing.length, 0, `${sig} ${chart}, ${along} along: ${missing.length} of the ${want.length} copies in sight are not in the scene`);
      assert.ok(got.tiles.length <= 2600 && got.tiles.length <= whole.tiles.length * 1.05, `${sig} ${chart}: ${got.tiles.length} tiles walked, ${whole.tiles.length} as far as the bands reach`);
    }
  }
  resetRadialParams();
  assert.ok(copies > 1500, `${copies} copies looked for`);
});

test('n-1222-125955: a print laid tile by tile has a tile at every place of the view, beside a cusp that a hand has brought near as well', () => {
  // (a walk measures a tile by an outline cut off inside the cusp's horoball, and left out those whose arm alone shows: 23∞'s
  //  Quotient had two black holes by a cusp, a tenth of the log-radial view and a sixth of the equal-area one. Found while the
  //  radial views were looked over for his note of Tue 22 Dec 2026; as old as the views, and in Poincaré's disc by its rim)
  let looked = 0;
  for (const sig of ['23i', '*23i', 'iii', '2ii', '26i', 'o2', '3333']) for (const chart of ['disc', 'log', 'equi', 'area']) for (const [along, turned] of [[0, 0], [1.6, 2.2], [2.2, 4.1]]) {
    const m = makeModel(parseSignature(sig)); resetRadialParams(); startRadialParams(areaOfState(m.st)); if (along) { shift(m, mul(rot(turned), tx(along))); fence(m); }
    const G = chartGeom(chart, 1572, 934), no = () => false, collar = Object.assign([], { byTile: true });
    const page = { view: { m, chartKind: chart }, print: { kind: 'quotient', size: [], cornerSize: [] }, pane: { collar }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
    const disc = { Rpx: () => G.Rpx, cornerAt: () => cornerRadius(G), radius: () => viewRadius(G), chainGL: () => true, hasChainGL: () => true, rect: () => ({ width: 1572, height: 934 }) };
    const walk = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: no, strandy: no, figured: no, marksOn: no, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null }).walkOf({ m, disc, fluid: { hasDomain: no }, governor: { tier: 0 }, lodGov: { jsEma: 1 } });
    for (const cache of [false, true]) {
      const tiles = scene(m, walk.rBase, { ...walk, cache }).tiles.map((t) => [t.y, inv(t.Mc)]), rim = chart === 'disc' ? 3.4 : radialSeen(G); let bare = 0, n = 0;
      for (let i = 0; i < 240; i++) {
        const r = 0.995 * Math.sqrt((i + 0.5) / 240), th = i * 2.399963, u = unproject(G, G.cx + G.Rpx * r * Math.cos(th), G.cy + G.Rpx * r * Math.sin(th)); if (!u || u.p[2] > Math.cosh(rim)) continue;
        n++; looked++; if (!tiles.some(([y, M]) => inside(m.geo.hex[y], apply(m.geo.C[y], apply(M, u.p)), 1e-6))) bare++;
      }
      assert.equal(bare, 0, `${sig} ${chart}, ${along} along, ${cache ? 'the walk that is kept' : 'a walk of its own'}: ${bare} of ${n} places in no tile`);
    }
  }
  resetRadialParams();
  assert.ok(looked > 20000, `${looked} places looked at`);
});

test('n-1222-125955: a handle\'s axis is drawn in a radial view where a tile is 40 px wide, and gone where it is 20: on a large surface hundreds of them lay over the print at the rim', () => {
  each((chart, k, a) => {
    const G = chartGeom(chart, W, H), end = Math.min(9, 0.9 * radialSeen(G)), wide = (rho) => (4 * radialAcross(k, a, rho)) / radialAcross(k, a, end);   // (px, where a tile is 4 px wide at `end`)
    let last = 1;
    for (let rho = 0; rho < end; rho += 0.05) {
      const n = [Math.cosh(rho), 0, Math.sinh(rho)], seen = axisSeen(G, end + 0.15, n), w = wide(rho);
      assert.ok(seen >= 0 && seen <= last + 1e-12, `${chart}: an axis ${rho.toFixed(2)} from the middle is seen no more than a nearer one`); last = seen;
      if (w > 40.01) assert.equal(seen, 1, `${chart}: whole where a tile is ${w.toFixed(1)} px wide`);
      if (w < 19.99) assert.equal(seen, 0, `${chart}: gone where it is ${w.toFixed(1)}`);
      assert.equal(axisSeen(G, 0, n), 1, `${chart}: and there wherever it is, where the picture has no end`);
    }
    assert.equal(axisSeen(G, end + 0.15, [Math.cosh(0.6), 0, -Math.sinh(0.6)]), axisSeen(G, end + 0.15, [Math.cosh(0.6), 0, Math.sinh(0.6)]), `${chart}: alike on either side of the middle`);
  });
});

test('n-1222-125955: how far a motion takes the picture in a frame is told in a radial view by its own profile', () => {
  // (the moments of a moving frame's exposure are counted by it, chain-gl.js, blurPlanFor. Until Tue 22 Dec 2026 a radial view
  //  was measured as Poincaré's disc: 0.6 of the way in the middle of o2's log-radial view)
  each((chart, k, a) => {
    for (const [kk, br, bi] of [[0, 0.8, 0], [0, 0.3, -2.2], [0.9, 0, 0], [0.4, -1, 0.6]]) for (const zoom of [1, 3]) {
      const G = chartGeom(chart, W, H, 0, zoom), X = { k: kk, br, bi }, open = 1 / 60, went = genExp(X, open);
      let most = 0;
      for (let y = 4; y < H; y += 12) for (let x = 4; x < W; x += 12) {
        const u = unproject(G, x, y); if (!u || Math.hypot(x - G.cx, y - G.cy) > 0.96 * G.Rpx) continue;
        // (a point of the picture, and where the motion takes it: to the rim and no farther)
        const e = psuApplyDisc(went, [u.p[0] / (1 + u.p[2]), u.p[1] / (1 + u.p[2])]), c = 2 / (1 - e[0] * e[0] - e[1] * e[1]), s = project(G, [c * e[0], c * e[1], c - 1]);
        const far = Math.hypot(s[0] - G.cx, s[1] - G.cy), in1 = far > G.Rpx ? G.Rpx / far : 1;
        most = Math.max(most, Math.hypot(G.cx + in1 * (s[0] - G.cx) - x, G.cy + in1 * (s[1] - G.cy) - y));
      }
      const told = discMaxTravelPx(G, W, H, X, open);
      assert.ok(told > 0.85 * most && told < 1.15 * most, `${chart} at zoom ${zoom}, a motion ${JSON.stringify(X)}: ${told.toFixed(2)} px told, ${most.toFixed(2)} px gone`);
    }
  });
});

test('projectInto writes into the array it is handed and allocates nothing of its own', () => {
  const G = chartGeom('equi', W, H), out = [9, 9, 9];
  assert.equal(projectInto(G, at(1, 1), out), out);
  assert.ok(out.every(Number.isFinite));
  projectInto(G, [0, 0, 1], out);
  assert.deepEqual([out[0], out[1]], [G.cx, G.cy]);
});

test('the lesser of a view\'s two scales falls all the way out, over a way d to an e^d-th at the most; how far out it is still so much is found; and the most of either about a place is a bound', () => {
  for (const chart of RADIAL_CHARTS) {
    const kind = radialIndex(chart), { min, max } = RADIAL_RANGE[chart];
    for (const a of [min, (min + max) / 2, max]) {
      const end = radialEnds(kind) ? a : 11, least = (rho) => radialLeast(kind, a, rho);
      for (let i = 0; i < 80; i++) {
        const rho = (end * i) / 80, d = end / 80;
        assert.ok(near(least(rho), Math.min(radialDr(kind, a, rho), radialAcross(kind, a, rho))));
        assert.ok(least(rho + d) < least(rho) * (1 + 1e-12) && least(rho + d) >= least(rho) * Math.exp(-d) * (1 - 1e-9), `${chart} ${a}: ${least(rho)} at ${rho}, ${least(rho + d)} a little farther`);
        const to = radialLeastTo(kind, a, least(rho + d / 2));
        assert.ok(Math.abs(to - (rho + d / 2)) < 1e-5, `${chart} ${a}: ${to} for ${rho + d / 2}`);
        for (const by of [0.3, 1]) for (const at of [rho - by, rho - by / 2, rho, rho + by / 3, rho + by]) if (at >= 0) assert.ok(Math.max(radialDr(kind, a, at), radialAcross(kind, a, at)) <= radialMost(kind, a, rho, by) * (1 + 1e-9), `${chart} ${a} at ${at}, ${by} about ${rho}`);
      }
      assert.equal(radialLeastTo(kind, a, 1.01 * least(0)), 0, 'nowhere');
      assert.equal(radialLeastTo(kind, a, 0.99 * least(end)), radialEnds(kind) ? Infinity : radialLeastTo(kind, a, 0.99 * least(end)));
    }
  }
});

// (the scrolls' painter lays lines a px wide by it: src/clocks-fold-gl.js)
test('for the card a pixel of a radial view is the point that the chart has there, and it goes as far for a px as the chart has it go', () => {
  let n = 0;
  for (const chart of RADIAL_CHARTS) for (const reach of [0, RADIAL_RANGE[chart].max]) {
    resetRadialParams(); if (reach) setRadialParam(chart, reach);
    const G = chartGeom(chart, W, H, 0, 1), sh = shader(`${RADIAL_GLSL}${RADIAL_PIXEL_GLSL}`), h = 0.01;
    sh.set({ uRadial: [G.rk, G.ra, G.rn, 0] });
    for (const r of [0, 1e-7, 0.003, 0.2, 0.55, 0.8, 0.93]) for (const th of [0.1, 1.7, 3.9, 5.5]) {
      const x = G.cx + r * G.Rpx * Math.cos(th), y = G.cy - r * G.Rpx * Math.sin(th), p = unproject(G, x, y);
      if (!p || p.p[2] > 400) continue;
      const [, q, dx, dy] = sh.call('radialPixel', [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx], G.Rpx, [0, 0, 0], [0, 0, 0], [0, 0, 0]), z = p.p[2];
      const want = [[h, 0], [0, h]].map(([u, v]) => { const a = unproject(G, x + u, y + v).p, b = unproject(G, x - u, y - v).p; return a.map((c, i) => (c - b[i]) / (2 * h)); });
      n++;
      q.forEach((c, i) => assert.ok(Math.abs(c - p.p[i]) < 3e-6 * z * (1 + z / 40), `${chart} ${G.ra} at ${r}: ${q}, the chart has ${p.p}`));
      [dx, dy].forEach((d, k) => { const long = Math.hypot(...want[k]); d.forEach((c, i) => assert.ok(Math.abs(c - want[k][i]) < 2e-3 * long, `${chart} ${G.ra} at ${r}, ${k ? 'down' : 'to the right'}: ${d}, the chart goes ${want[k]}`)); });
      const [along, across, at, rho] = sh.call('radialPlace', -z), s = scalesAt(G, p.p);
      assert.ok(Math.abs(along * G.Rpx - s[0]) < 2e-4 * s[0] && Math.abs(across * G.Rpx - s[1]) < 1e-3 * s[1] && Math.abs(at - r) < 2e-4 && Math.abs(rho - Math.acosh(z)) < 1e-3, `${chart} at ${r}: ${[along, across, at, rho]}`);
    }
  }
  resetRadialParams();
  assert.ok(n > 150, `${n} places`);
});
