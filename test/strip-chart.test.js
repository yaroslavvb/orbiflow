// strip-chart.test.js — the geodesic strip (src/strip-chart.js): the view of a surface that is all funnel, ff, f×, f∗ and 22f. His comment of Mon 28 Dec 2026, 12:38, of ff on the band: "I wanted to get maybe a specialized view for this
// kind of surface, like Exact Geodesic Strip. Find an appropriate view and add it to show in the main menu, not the extended menu."
// Every question is asked over a list: his screens, the page's surfaces, the ways of a hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARTS, CHARTS_OFFERED, CHART_NAMES, chartGeom, chartOf, chartZoomMax, chartZoomMin, chartsListed, chartsOffered, cornerRadius, defaultHypChart, hasHypChart, isAllFunnel, isHypChart, markAngleChart, project, radialCurve, scaleMax, scalesAt,
  unproject, viewRadius,
} from '../src/chart.js';
import { STRIP_HALF, STRIP_REACH, STRIP_ZOOM_MIN, bandHeight, isStripChart, isStripGeom, stripAt, stripPoint, stripSeen, stripSides } from '../src/strip-chart.js';
import { RADIAL_GLSL, RADIAL_PIXEL_GLSL, RADIAL_UNITS_GLSL, STRIP_SLIDE_GLSL, bindRadialUniform, isRadialChart, radialPlaceAt } from '../src/radial-chart.js';
import { liesLevel, straightRim } from '../src/chart-kinds.js';
import { isOpenCenteredView } from '../src/open-space.js';
import { nextChart } from '../src/page-views.js';
import { lookOf } from '../src/page-address.js';
import { areaOfState } from '../src/tree.js';
import { makeModel, parseSignature } from '../src/model.js';
import { apply, dist, mcross, mdot, mul, rot, tx, ty } from '../src/hyp.js';
import { discMaxTravelPx, discTravelAt, genExp4 } from '../src/chain-gl-geom.js';
import { genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { precoded } from '../tools/jets-list.mjs';
import { DEVICES } from '../tools/lib/devices.mjs';
import { shader } from './_glsl-card.js';

const PANES = DEVICES.map(({ id, viewport: { width: W, height: H } }) => ({ id, W, H })), ZOOMS = [STRIP_ZOOM_MIN, 1, 2.3, 8];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
/** The surfaces that are all funnel, as the page's list and the two that it has not name them. */
const TUBES = ['ff', 'fx', 'f*', '22f'];
const PAGE = [...new Set([...precoded(), ...TUBES])].filter((sig) => { const p = parseSignature(sig); return p && p.orders && makeModel(p).kind === 'H'; });
/** Every pane and zoom, and three places for the strip's line in it. */
const each = (go) => { for (const { id, W, H } of PANES) for (const z of ZOOMS) for (const off of [0, 0.7, -1.9]) { const G = chartGeom('geodesic', W, H, 0, z, W, W < H ? off * (W / (2 * STRIP_HALF)) * z : 0, W < H ? 0 : off * (H / (2 * STRIP_HALF)) * z); go(G, `${id} at ${z}, ${off} off`, off); } };

test('the strip: every place of the picture goes to a point of the plane and back, and how far along the line and off it that is can be read off the picture, by one scale', () => {
  const toss = tosses(11);
  let n = 0;
  each((G, what, off) => {
    assert.ok(isStripGeom(G) && G.upright === G.H > G.W, what);
    for (let i = 0; i < 40; i++) {
      const x = toss() * G.W, y = toss() * G.H, at = unproject(G, x, y), [px, py] = project(G, at.p), [s, d] = stripAt(at.p);
      n++;
      assert.ok(Math.hypot(px - x, py - y) < 1e-9 * G.S * Math.cosh(s), `${what}: ${x}, ${y} came back as ${px}, ${py}`);
      assert.ok(Math.abs(mdot(at.p, at.p) + 1) < 1e-9 * at.p[2] ** 2, `${what}: a point of the plane`);
      // (the foot of its perpendicular on the line, how far that is from the middle's, and how far the point is from it)
      const foot = [Math.sinh(s), 0, Math.cosh(s)], [fx, fy] = project(G, foot), [mx, my] = project(G, [0, 0, 1]);
      assert.ok(Math.abs(Math.hypot(fx - mx, fy - my) / G.S - Math.abs(s)) < 1e-9 && Math.abs(dist([0, 0, 1], foot) - Math.abs(s)) < 1e-6, `${what}: along the line`);
      assert.ok(Math.abs(Math.hypot(px - fx, py - fy) / G.S - Math.abs(d)) < 1e-9 * Math.cosh(s) && Math.abs(Math.asinh(Math.abs(at.p[1])) - Math.abs(d)) < 1e-9, `${what}: straight off it`);
    }
    // (the middle of the pane is so far off the line as the picture has been shifted, and its nearer sides STRIP_HALF farther at zoom 1)
    const [lo, hi] = stripSides(G);
    assert.ok(Math.abs((lo + hi) / 2 - off) < 1e-9 && Math.abs((hi - lo) / 2 - STRIP_HALF / G.zoom) < 1e-9, `${what}: from ${lo} to ${hi}`);
  });
  assert.ok(n > 3000);
});

test('its two scales at a place are the picture\'s own, straight off the line and along it, whichever way the line lies; and a mark is turned as its tangent goes on the screen', () => {
  const toss = tosses(5), h = 1e-5;
  each((G, what) => {
    for (let i = 0; i < 12; i++) {
      const p = unproject(G, toss() * G.W, toss() * G.H).p, [s, d] = stripAt(p), a = project(G, p), off = project(G, stripPoint(s, d + h)), on = project(G, stripPoint(s + h / Math.cosh(d), d)), [first, across] = scalesAt(G, p);
      assert.ok(Math.abs(Math.hypot(off[0] - a[0], off[1] - a[1]) / h - first) < 1e-4 * first, `${what}: ${first} straight off the line`);
      assert.ok(Math.abs(Math.hypot(on[0] - a[0], on[1] - a[1]) / h - across) < 1e-4 * first, `${what}: ${across} along it`);
      assert.ok(first === G.S && Math.abs(across - G.S / Math.cosh(d)) < 1e-9 * G.S && scaleMax(G, p) === first && Math.abs(a[2] - Math.sqrt(first * across)) < 1e-9 * G.S, `${what}: the lesser, the greater and what an area takes`);
      // (markAngleChart turns a tangent of the piece's frame, C times T: the frames are the place itself and none)
      const w = toss() * 2 * Math.PI, F = mul(tx(s), ty(d)), v = [Math.cos(w), Math.sin(w), 0], q = apply(mul(F, mul(rot(w), tx(h))), [0, 0, 1]), b = project(G, q), t = apply(F, v);
      const want = Math.atan2(b[1] - a[1], b[0] - a[0]), got = markAngleChart('geodesic', 0, F, rot(w), p, G.upright);
      assert.ok(Math.abs(Math.sin((want - got) / 2)) < 1e-3, `${what}: a mark that goes along ${t} is turned by ${got}, and goes by ${want}`);
    }
  });
});

test('a surface has it whose ends flare out from one line and that is all, and no other: it stands in their list after the band, the key steps to it, and the others\' lists and first views are as they were', () => {
  const have = PAGE.filter((sig) => isAllFunnel(makeModel(parseSignature(sig))));
  assert.deepEqual(have.sort(), [...TUBES].sort());
  assert.ok(PAGE.length > 85, `${PAGE.length} surfaces`);
  for (const sig of PAGE) {
    const m = makeModel(parseSignature(sig)), is = TUBES.includes(sig), list = chartsOffered(m), way = ['disc'];
    assert.deepEqual(list, is ? ['disc', 'log', 'band', 'geodesic', 'ring'] : ['disc', 'log', 'band'], sig);     // (and after it, since Tue 29 Dec 2026, the ring: tube-ring.test.js)
    assert.equal(defaultHypChart(m), areaOfState(m.st) < 1e-9 ? 'band' : 'disc', `${sig} opens as it did`);
    while (way.length < list.length + 1) way.push(nextChart(way.at(-1), m));
    assert.deepEqual(way, [...list, 'disc'], `${sig}: the key's round`);
    assert.deepEqual(chartsListed('uhp', m), [...list, 'uhp'], sig);
    for (const c of CHARTS) assert.ok(hasHypChart(c, m));
    assert.equal(hasHypChart('geodesic', m), is, sig);
    // (a link that names it: there it is, and is his choice; on a surface that has it not it is as good as a link that names no view)
    const eye0 = { az: 0, el: 0, zoom: 1, roll: 0 }, of = (words) => { const { chart, chartHis } = lookOf(`#k=${sig}${words}`, m, { prints: ['chain'], eye0, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' }); return { chart, chartHis }; };
    assert.deepEqual(of('&chart=geodesic'), is ? { chart: 'geodesic', chartHis: 'geodesic' } : of('&print=chain'), sig);
  }
  assert.deepEqual(chartsListed('disc'), CHARTS_OFFERED);
});

test('its name, its zoom and its room: one more chart of the hyperbolic plane, that lies level as the band does and has no rim, straight or round; full in the pane, from half its size to eight times', () => {
  assert.ok(isHypChart('geodesic') && isStripChart('geodesic') && !isRadialChart('geodesic') && !CHARTS.includes('geodesic'));
  assert.equal(chartOf('#k=ff&chart=geodesic'), 'geodesic');
  assert.equal(CHART_NAMES.geodesic, 'Geodesic strip');
  assert.ok(liesLevel('geodesic') && liesLevel('band') && !liesLevel('uhp') && !liesLevel('disc') && !straightRim('geodesic'));
  assert.ok(!isOpenCenteredView({ kind: 'H', chart: 'geodesic' }) && !isOpenCenteredView({ kind: 'H', chart: 'band' }) && isOpenCenteredView({ kind: 'H', chart: 'disc' }));
  assert.deepEqual([chartZoomMin('geodesic'), chartZoomMax('geodesic')], [STRIP_ZOOM_MIN, 8]);
  // (how far the picture goes: to its farthest corner, and the copies, which stand on the line, to its two ends)
  each((G, what) => {
    const far = Math.max(...[[0, 0], [G.W, 0], [0, G.H], [G.W, G.H]].map(([x, y]) => Math.acosh(unproject(G, x, y).p[2])));
    assert.ok(Math.abs(cornerRadius(G) - far) < 1e-6, `${what}: ${cornerRadius(G)}, and a corner is ${far} away`);
    const ends = (G.upright ? [[G.cx, 0], [G.cx, G.H]] : [[0, G.cy], [G.W, G.cy]]).map(([x, y]) => Math.abs(stripAt(unproject(G, x, y).p)[0]));
    assert.ok(viewRadius(G) >= Math.max(...ends) && viewRadius(G) <= Math.max(1.8, Math.max(...ends) + 0.5), `${what}: ${viewRadius(G)}, and the line goes ${ends}`);
  });
});

test('no pane shows more of the line than a card has digits for, however long it is; and on his screens, and on a phone on its side, it opens with all of the Jets in sight', () => {
  for (const [W, H] of [...PANES.map(({ W, H }) => [W, H]), [930, 443], [448, 997], [930, 372], [1920, 700], [1920, 500], [2560, 420], [360, 1500]]) {
    const G = chartGeom('geodesic', W, H, 0, 1), [along, off] = stripSeen(G), far = Math.max(W, H) > 2.3 * Math.min(W, H);
    assert.ok(stripSeen(chartGeom('geodesic', W, H, 0, STRIP_ZOOM_MIN))[0] < 11.501, `${W} by ${H}: at half the size the picture goes ${stripSeen(chartGeom('geodesic', W, H, 0, STRIP_ZOOM_MIN))[0]} along the line`);
    assert.ok(far ? off < STRIP_HALF && along > 5.749 : Math.abs(off - STRIP_HALF) < 1e-9, `${W} by ${H}: ${off} off the line, and ${along} along it`);
  }
});

test('a line of the plane is drawn through its points: every place of it on the line, and out to beyond the pane', () => {
  const toss = tosses(3);
  each((G, what) => {
    for (let i = 0; i < 6; i++) {
      const a = unproject(G, toss() * G.W, toss() * G.H).p, b = unproject(G, toss() * G.W, toss() * G.H).p, c = mcross(a, b), l = Math.sqrt(mdot(c, c)), n = c.map((v) => v / l), pts = radialCurve(G, n, 0, 0.25);
      assert.ok(pts.length > 2, what);
      for (const [x, y] of pts) { const at = unproject(G, x, y); assert.ok(!at || Math.abs(Math.asinh(mdot(at.p, n))) < 1e-6 * at.p[2], `${what}: ${x}, ${y} is off it`); }
      for (const [x, y] of [pts[0], pts.at(-1)]) assert.ok(x < 1 || y < 1 || x > G.W - 1 || y > G.H - 1, `${what}: it ends at ${x}, ${y}`);
    }
  });
});

test('for the card the strip is what it is for the page: a pixel\'s point and that point\'s place, how far a px goes there, the two scales, and a slide along the line that takes every place as far', () => {
  const toss = tosses(7), sh = shader(RADIAL_GLSL + RADIAL_UNITS_GLSL + STRIP_SLIDE_GLSL + RADIAL_PIXEL_GLSL);
  let n = 0;
  each((G, what) => {
    bindRadialUniform({ uniform4f: (loc, ...v) => sh.set({ [loc]: v }) }, { uRadial: 'uRadial' }, G);
    for (let i = 0; i < 6; i++) {
      const x = toss() * G.W, y = toss() * G.H, { p } = unproject(G, x, y), k = [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx], [s, d] = stripAt(p), h = 0.01;
      if (Math.abs(s) + Math.abs(d) > 9) continue;                                        // (a corner at half the size, where a card has three digits left)
      n++;
      const q = sh.call('radialToQ', k), back = sh.call('radialFromQ', p), [first, across, wx, wy] = sh.call('radialUnits', p);
      q.forEach((v, j) => assert.ok(Math.abs(v - p[j]) < 1e-5 * p[2] * (1 + Math.abs(s) + Math.abs(d)), `${what}: ${q}, the chart has ${p}`));
      assert.ok(Math.hypot(back[0] - k[0], back[1] - k[1]) * G.Rpx < 0.02 + 1e-5 * G.S, `${what}: ${x}, ${y} is ${back.map((v) => v * G.Rpx)}`);
      const two = scalesAt(G, p);
      assert.ok(Math.abs(first * G.Rpx - two[0]) < 1e-4 * two[0] && Math.abs(across * G.Rpx - two[1]) < 1e-4 * two[0] && (G.upright ? wx === -1 && wy === 0 : wx === 0 && wy === 1), what);
      const place = sh.call('radialPlace', p[1]), own = radialPlaceAt(G, p[1]);
      place.forEach((v, j) => assert.ok(Math.abs(v - own[j]) < 1e-5 * (1 + Math.abs(own[j])), `${what}: ${place} and ${own}`));
      const [, , dx, dy] = sh.call('radialPixel', k, G.Rpx, [0, 0, 0], [0, 0, 0], [0, 0, 0]);
      [[dx, h, 0], [dy, 0, h]].forEach(([got, u, v]) => { const a = unproject(G, x + u, y + v).p, b = unproject(G, x - u, y - v).p, want = a.map((c, j) => (c - b[j]) / (2 * h)), long = Math.hypot(...want); got.forEach((c, j) => assert.ok(Math.abs(c - want[j]) < 2e-3 * long, `${what}: a px goes ${got}, and ${want} in the chart`)); });
      // (a slide by 0.3 along the line, as the shutters have a motion: two complex numbers)
      const psu = genExp4({ k: 0, br: 0.15, bi: 0 }, 1), slid = sh.call('slidOnStrip', psu, k), to = project(G, stripPoint(s + 0.3, d));
      assert.ok(sh.call('slidesStrip', psu) && Math.hypot(slid[0] * G.Rpx + G.cx - to[0], G.cy - slid[1] * G.Rpx - to[1]) < 0.02 + 1e-5 * G.S, `${what}: slid to ${slid.map((v) => v * G.Rpx)}, and the chart has ${to}`);
    }
  });
  assert.ok(n > 400, `${n} places`);
  sh.set({ uRadial: [0, 5, 0.2, 0] });
  assert.equal(sh.call('isStrip'), false, 'the equidistant disc is none');
});

test('how far a motion takes the picture in a frame is told within a twentieth: along the line, off it, and a turn, as 22f\'s own Play makes', () => {
  each((G, what) => {
    for (const S of [tx(0.2), ty(0.1), rot(0.05), mul(tx(0.1), rot(0.08))]) {
      const X = genLog(so21StepToPSU(S), 1), told = discMaxTravelPx(G, G.W, G.H, X, 1);
      let most = 0;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const x = (i / 12) * G.W, y = (j / 12) * G.H, [a, b] = project(G, apply(S, unproject(G, x, y).p)); most = Math.max(most, Math.hypot(a - x, b - y)); }
      assert.ok(told < 1.05 * most + 1 && told > 0.55 * most - 1, `${what}: ${told}, and the farthest goes ${most}`);
      const x = 0.3 * G.W, y = 0.6 * G.H, [a, b] = project(G, apply(S, unproject(G, x, y).p)), by = discTravelAt(G, genExp4(X, 1), (x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx);
      assert.ok(Math.abs(by - Math.hypot(a - x, b - y)) < 1e-3 * (1 + by), `${what}: a place goes ${by}`);
    }
  });
});

test('the band\'s height of a place is its height there', () => {
  const G = chartGeom('band', 1200, 700, 0, 1);
  for (const d of [-2, -0.4, 0, 0.9, 2.6]) { const [, y] = project(G, stripPoint(0.7, d)); assert.ok(Math.abs((G.cy - y) / G.S - bandHeight(d)) < 1e-9); }
});
