// tube-ring.test.js — the conformal ring of a surface that is all funnel, ff, f×, f∗ and 22f (src/ring-chart.js): its band, wound round, with eight repeats. His note of Mon 14 Dec 2026, 15:52: "also maybe add the conformal ring. Uh, it could make
// sense for FX, FF, and F*, the siblings", and his answer of Tue 29 Dec 2026, 07:14, whether one repeat goes round or eight: "better picture".
// Every question is asked over a list: his screens, the page's surfaces, the Lengths that a slider reaches.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARTS, CHARTS_OFFERED, CHART_NAMES, chartGeom, chartOf, chartZoomMax, chartZoomMin, chartsListed, chartsOffered, cornerRadius, defaultHypChart, hasHypChart, isAllFunnel, isHypChart, markAngleChart, project, projectIdeal, radialCurve,
  radialScaleAtPx, scaleMax, scalesAt, toBand, unproject, viewRadius,
} from '../src/chart.js';
import { RING_REPEATS, alongRing, holeRadius, isOnceRound, isRingChart, isRingGeom, isWaist, lineAlong, ringRadiusAt, ringRun, setRingRound, waistRadius } from '../src/ring-chart.js';
import { RADIAL_GLSL, RADIAL_PIXEL_GLSL, RADIAL_UNITS_GLSL, STRIP_SLIDE_GLSL, bindRadialUniform, isRadialChart, radialPlaceAt } from '../src/radial-chart.js';
import { ringCopies } from '../src/euclid-chart.js';
import { liesLevel, roundRim, straightRim } from '../src/chart-kinds.js';
import { isOpenCenteredView } from '../src/open-space.js';
import { nextChart } from '../src/page-views.js';
import { lookOf } from '../src/page-address.js';
import { areaOfState } from '../src/tree.js';
import { makeModel, parseSignature } from '../src/model.js';
import { apply, bandPoint, mdot, mul, rot, tx, ty } from '../src/hyp.js';
import { genExp4 } from '../src/chain-gl-geom.js';
import { precoded } from '../tools/jets-list.mjs';
import { DEVICES } from '../tools/lib/devices.mjs';
import { shader } from './_glsl-card.js';

const PANES = DEVICES.map(({ id, viewport: { width: W, height: H } }) => ({ id, W, H })), ZOOMS = [0.35, 1, 2.3, 8], LENGTHS = [0.6, 0.8, 2.4, 5, 7];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
/** The surfaces that are all funnel, as the page's list and the two that it has not name them. */
const TUBES = ['ff', 'fx', 'f*', '22f'];
const PAGE = [...new Set([...precoded(), ...TUBES])].filter((sig) => { const p = parseSignature(sig); return p && p.orders && makeModel(p).kind === 'H'; });
/** Every pane and zoom, at each Length, and once with three colors that come round after nine repeats; the picture stands aside by a tenth of the pane. */
const each = (go) => { for (const { id, W, H } of PANES) for (const [len, repeats] of [...LENGTHS.map((l) => [l, RING_REPEATS]), [2.4, 9]]) for (const z of ZOOMS) { setRingRound(len, repeats); go(chartGeom('ring', W, H, 0, z, 0.8 * W, 0.1 * W, -0.03 * H), `${id}, ${repeats} of ${len} at ${z}`); } };
/** A place of the ring, by the band's two numbers: anywhere round it, and as far off the waist as d of `off` at the most. */
const placeOf = (G, toss, off = 3) => [G.half * (2 * toss() - 1), Math.atan(Math.sinh(off * (2 * toss() - 1)))];

test('the ring: every place of it goes to a point of the plane and back, and it is the band\'s place there, wound round: the angle from the top is how far along the waist, the logarithm of the radius how high in the band', () => {
  const toss = tosses(11);
  let n = 0;
  each((G, what) => {
    assert.ok(isRingGeom(G) && G.chart === 'ring', what);
    for (let i = 0; i < 12; i++) {
      const [x, y] = placeOf(G, toss), p = bandPoint(x, y), [px, py, k] = project(G, p), at = unproject(G, px, py);
      n++;
      const turn = Math.atan2(px - G.cx, G.cy - py), r = Math.hypot(px - G.cx, py - G.cy);
      assert.ok(Math.abs(turn - (Math.PI * x) / G.half) < 1e-9 && Math.abs(Math.log(r / G.Rpx) - G.rn * (y - Math.PI / 2)) < 1e-9, `${what}: ${x}, ${y} stands at ${turn}, ${r}`);
      const [bx, by] = toBand(at.p);
      assert.ok(Math.abs(bx - x) < 1e-9 * (1 + Math.abs(x)) && Math.abs(by - y) < 1e-9, `${what}: ${x}, ${y} came back as ${bx}, ${by}`);
      assert.ok(Math.abs(k - r * G.rn * Math.cos(y)) < 1e-9 * k && Math.abs(scaleMax(G, p) - k) < 1e-9 * k && Math.abs(radialScaleAtPx(G, px, py) - k) < 1e-6 * k, `${what}: a unit has ${k} px`);
    }
    // (off it: beyond the rim, and in the hole)
    for (const r of [1.02 * G.Rpx, 0.98 * holeRadius(G), 0]) assert.equal(unproject(G, G.cx + r * Math.sin(1), G.cy - r * Math.cos(1)), null, `${what}: ${r} px from the middle there is nothing`);
  });
  assert.ok(n > 1000);
});

test('eight repeats go round and meet: what lies a whole round on stands on the same px, a slide by one repeat is an eighth of a turn, and at the top the picture stands as on the band', () => {
  const toss = tosses(4);
  each((G, what) => {
    assert.ok(Math.abs(2 * G.half - G.len * G.repeats) < 1e-12, what);
    for (let i = 0; i < 6; i++) {
      const [x, y] = placeOf(G, toss), [a, b] = project(G, bandPoint(x, y)), [c, d] = project(G, bandPoint(x - Math.sign(x) * 2 * G.half, y)), [e, f] = project(G, bandPoint(x + G.len, y)), s = (2 * Math.PI) / G.repeats, u = a - G.cx, v = b - G.cy;
      assert.ok(Math.hypot(a - c, b - d) < 1e-8 * G.Rpx, `${what}: a round on`);
      assert.ok(Math.hypot(e - G.cx - (u * Math.cos(s) - v * Math.sin(s)), f - G.cy - (u * Math.sin(s) + v * Math.cos(s))) < 1e-8 * G.Rpx, `${what}: a repeat on`);
    }
    const [mx, my, k] = project(G, [0, 0, 1]), right = project(G, bandPoint(1e-4, 0)), up = project(G, bandPoint(0, 1e-4));
    assert.ok(Math.abs(mx - G.cx) < 1e-9 && Math.abs(G.cy - my - waistRadius(G)) < 1e-9, `${what}: the middle of the plane stands at the top of the waist`);
    assert.ok(right[0] > mx && Math.abs(right[1] - my) < 1e-3 * (right[0] - mx) && up[1] < my && Math.abs(up[0] - mx) < 1e-9 && Math.abs((right[0] - mx) / 1e-4 - k) < 1e-3 * k && Math.abs(G.S - k) < 1e-9 * k && G.originScale === G.S, `${what}: along to the right, and up`);
  });
  // (how much wider it is outside than inside: what the Length does)
  for (const [len, wide] of [[0.8, 21.9], [2.4, 2.8], [5, 1.6]]) { setRingRound(len); const G = chartGeom('ring', 1717, 908, 0, 1); assert.ok(Math.abs(G.Rpx / holeRadius(G) - wide) < 0.1, `${len}: ${G.Rpx / holeRadius(G)}`); }
  for (const p of [1, 2, 3, 4, 5, 6, 8]) { setRingRound(2.4, ringCopies(p)); const { repeats } = chartGeom('ring', 800, 600, 0, 1); assert.ok(repeats % p === 0 && (8 % p ? true : repeats === 8), `${p}: ${repeats}`); }
});

test('an angle is what it is on the surface: one scale at a place, along the waist and off it, and a mark is turned as its tangent goes on the screen', () => {
  const toss = tosses(5), h = 1e-5;
  each((G, what) => {
    for (let i = 0; i < 6; i++) {
      const [x, y] = placeOf(G, toss, 2.5), d = Math.asinh(Math.tan(y)), F = mul(tx(x), ty(d)), p = apply(F, [0, 0, 1]), a = project(G, p), w = toss() * 2 * Math.PI, b = project(G, apply(mul(F, mul(rot(w), tx(h))), [0, 0, 1])), [first, across] = scalesAt(G, p);
      assert.ok(first === across && Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) / h - first) < 2e-4 * first, `${what}: ${first} px to the unit, and ${Math.hypot(b[0] - a[0], b[1] - a[1]) / h}`);
      const want = Math.atan2(b[1] - a[1], b[0] - a[0]), got = markAngleChart('ring', 0, F, rot(w), p, G.upright);
      assert.ok(Math.abs(Math.sin((want - got) / 2)) < 1e-3, `${what}: a mark is turned by ${got}, and goes by ${want}`);
    }
  });
});

test('a surface has it whose ends flare out from one line and that is all, and no other: it stands in their list after the strip, the key steps to it, and the others\' lists and first views are as they were', () => {
  const have = PAGE.filter((sig) => isAllFunnel(makeModel(parseSignature(sig))));
  assert.deepEqual(have.sort(), [...TUBES].sort());
  assert.ok(PAGE.length > 85, `${PAGE.length} surfaces`);
  for (const sig of PAGE) {
    const m = makeModel(parseSignature(sig)), is = TUBES.includes(sig), list = chartsOffered(m), way = ['disc'];
    assert.deepEqual(list, is ? ['disc', 'log', 'band', 'geodesic', 'ring'] : ['disc', 'log', 'band'], sig);
    assert.equal(defaultHypChart(m), areaOfState(m.st) < 1e-9 ? 'band' : 'disc', `${sig} opens as it did`);
    while (way.length < list.length + 1) way.push(nextChart(way.at(-1), m));
    assert.deepEqual(way, [...list, 'disc'], `${sig}: the key's round`);
    assert.deepEqual(chartsListed('uhp', m), [...list, 'uhp'], sig);
    assert.equal(hasHypChart('ring', m), is, sig);
    // (a link that names it: there it is, and is his choice; on a surface that has it not it is as good as a link that names no view)
    const eye0 = { az: 0, el: 0, zoom: 1, roll: 0 }, of = (words) => { const { chart, chartHis } = lookOf(`#k=${sig}${words}`, m, { prints: ['chain'], eye0, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' }); return { chart, chartHis }; };
    assert.deepEqual(of('&chart=ring'), is ? { chart: 'ring', chartHis: 'ring' } : of('&print=chain'), sig);
  }
  assert.deepEqual(chartsListed('disc'), CHARTS_OFFERED);
});

test('its name, its zoom and its room: one more chart of the hyperbolic plane, round, with a rim, in the middle of the room beside the controls, from .35 to eight times', () => {
  assert.ok(isHypChart('ring') && isRingChart('ring') && !isRadialChart('ring') && !CHARTS.includes('ring'));
  assert.equal(chartOf('#k=ff&chart=ring'), 'ring');
  assert.equal(CHART_NAMES.ring, 'Conformal ring');
  assert.ok(liesLevel('ring') && !straightRim('ring') && roundRim('H', 'ring') && !roundRim('E', 'ring'));
  assert.ok(isOpenCenteredView({ kind: 'H', chart: 'ring' }));
  assert.deepEqual([chartZoomMin('ring'), chartZoomMax('ring')], [0.35, 8]);
  each((G, what) => assert.ok(cornerRadius(G) === G.half && viewRadius(G) >= G.half && viewRadius(G) < G.half + 1, what));
});

test('once round: of a place and those a round on from it one is listed, wherever the picture stands and on the seam too; and a line is told by where it crosses the waist or comes nearest to it', () => {
  const toss = tosses(9);
  for (const [len, repeats] of [[0.6, 8], [2.4, 8], [2.4, 9], [7, 8]]) {
    const half = (len * repeats) / 2;
    for (let i = 0; i < 200; i++) {
      // (places a half repeat apart, as 22f's, from so far on; every fifth time one of them is on the seam)
      const from = i % 5 ? len * toss() : half, kept = [];
      for (let k = -3 * repeats; k <= 3 * repeats; k++) { const at = from + k * len; if (isOnceRound(half, at + 1e-9 * (toss() - 0.5))) kept.push(((at / len) % repeats + 2 * repeats) % repeats); }
      assert.equal(kept.length, repeats, `${repeats} of ${len}, from ${from}: ${kept.length}`);
      assert.equal(new Set(kept.map((v) => v.toFixed(6))).size, repeats);
    }
  }
  for (const x of [-24, -3.1, 0, 0.7, 18]) for (const S of [rot(1.1), rot(0.2), ty(0.8), ty(-1.7)]) {
    const n = apply(mul(tx(x), S), S[7] ? [0, 1, 0] : [1, 0, 0]);
    assert.ok(Math.abs(lineAlong(n) - x) < 1e-6 && Math.abs(lineAlong(n.map((v) => -v)) - x) < 1e-6, `${x}: ${lineAlong(n)}`);
  }
  assert.ok(isWaist([0, 1, 0]) && isWaist([1e-9, -1, 1e-9]) && !isWaist([0.01, 1, 0]) && Math.abs(alongRing(bandPoint(21, 1.2)) - 21) < 1e-9);
});

test('a line of the plane is drawn through its points: the waist once round, and any other from edge to edge', () => {
  const toss = tosses(3);
  each((G, what) => {
    const round = radialCurve(G, [0, 1, 0], 0, 0.25), r = waistRadius(G);
    assert.ok(round.every(([x, y]) => Math.abs(Math.hypot(x - G.cx, y - G.cy) - r) < 0.3) && Math.hypot(round[0][0] - round.at(-1)[0], round[0][1] - round.at(-1)[1]) < 1e-6 * G.Rpx, `${what}: the waist closes`);
    let turned = 0;
    for (let i = 1; i < round.length; i++) turned += Math.atan2((round[i][0] - G.cx) * (round[i - 1][1] - G.cy) - (round[i][1] - G.cy) * (round[i - 1][0] - G.cx), (round[i][0] - G.cx) * (round[i - 1][0] - G.cx) + (round[i][1] - G.cy) * (round[i - 1][1] - G.cy));
    assert.ok(Math.abs(Math.abs(turned) - 2 * Math.PI) < 1e-6, `${what}: it goes round ${turned / (2 * Math.PI)} times`);
    for (let i = 0; i < 4; i++) {
      // (a line that crosses the waist, and one beside it)
      const x = 0.8 * G.half * (2 * toss() - 1), at0 = i % 2 ? apply(rot((toss() - 0.5) * 2.4), [1, 0, 0]) : apply(ty(0.3 + toss()), [0, 1, 0]), n = apply(tx(x), at0), run = ringRun(G, n), pts = radialCurve(G, n, 0, 0.25);
      assert.ok(run && pts.length > 2, what);
      for (const [px, py] of pts) { const at = unproject(G, px, py); if (!at) continue; const [bx, by] = toBand(at.p); assert.ok([-1, 0, 1].some((k) => Math.abs(Math.asinh(mdot(bandPoint(bx + 2 * k * G.half - x, by), at0))) < 2e-4), `${what}: ${px}, ${py} is off it`); }
      for (const [px, py] of [pts[0], pts.at(-1)]) { const far = Math.hypot(px - G.cx, py - G.cy); assert.ok(Math.min(Math.abs(far - G.Rpx), Math.abs(far - holeRadius(G))) < 1e-3 * G.Rpx, `${what}: it ends ${far} px from the middle`); }
    }
  });
});

test('for the card the ring is what it is for the page: a pixel\'s point and that point\'s place, how far a px goes there, its scale, and a slide along the waist, which is a turn about the middle', () => {
  const toss = tosses(7), sh = shader(RADIAL_GLSL + RADIAL_UNITS_GLSL + STRIP_SLIDE_GLSL + RADIAL_PIXEL_GLSL);
  let n = 0;
  each((G, what) => {
    bindRadialUniform({ uniform4f: (loc, ...v) => sh.set({ [loc]: v }) }, { uRadial: 'uRadial' }, G);
    assert.ok(sh.call('isRing') && !sh.call('isStrip'));
    for (let i = 0; i < 6; i++) {
      const [x, y] = placeOf(G, toss, 2.6), p = bandPoint(x, y), [px, py] = project(G, p), k = [(px - G.cx) / G.Rpx, (G.cy - py) / G.Rpx], h = 0.01;
      n++;
      // (a place 28 units along has its own to a hundredth of a px: the numbers there are large, and their logarithm is not)
      const back = sh.call('radialFromQ', p), [first, across, wx, wy] = sh.call('radialUnits', p), far = Math.hypot(...k);
      assert.ok(Math.hypot(back[0] - k[0], back[1] - k[1]) * G.Rpx < 2e-6 * G.Rpx * (1 + Math.abs(x)), `${what}: ${px}, ${py} is ${back.map((v) => v * G.Rpx)}`);
      const unit = scaleMax(G, p);
      assert.ok(Math.abs(first * G.Rpx - unit) < 2e-5 * unit && first === across && Math.hypot(wx - k[0] / far, wy - k[1] / far) < 2e-5, what);
      const place = sh.call('radialPlace', p[1]), own = radialPlaceAt(G, p[1]);
      place.forEach((v, j) => assert.ok(Math.abs(v - own[j]) < 1e-5 * (1 + Math.abs(own[j])), `${what}: ${place} and ${own}`));
      assert.ok(Math.abs(own[2] - far) < 1e-9 && Math.abs(own[3] - Math.asinh(p[1])) < 1e-9);
      // (a slide by 0.3 along the waist, as the shutters have a motion: two complex numbers)
      const psu = genExp4({ k: 0, br: 0.15, bi: 0 }, 1), slid = sh.call('slidOnStrip', psu, k), to = project(G, bandPoint(x + 0.3, y));
      assert.ok(sh.call('slidesStrip', psu) && Math.hypot(slid[0] * G.Rpx + G.cx - to[0], G.cy - slid[1] * G.Rpx - to[1]) < 5e-6 * G.Rpx, `${what}: slid to ${slid.map((v) => v * G.Rpx)}, and the chart has ${to}`);
      if (Math.abs(x) > 6) continue;                                                          // (farther along a pixel's point has no digits left for a step of one: whoever wants them tells it from nearer by, clocks-fold-gl.js)
      const q = sh.call('radialToQ', k), [, , dx, dy] = sh.call('radialPixel', k, G.Rpx, [0, 0, 0], [0, 0, 0], [0, 0, 0]);
      q.forEach((v, j) => assert.ok(Math.abs(v - p[j]) < 2e-5 * p[2] * (1 + Math.abs(x)), `${what}: ${q}, the chart has ${p}`));
      [[dx, h, 0], [dy, 0, h]].forEach(([got, u, v]) => { const a = unproject(G, px + u, py + v).p, b = unproject(G, px - u, py - v).p, want = a.map((c, j) => (c - b[j]) / (2 * h)), long = Math.hypot(...want); got.forEach((c, j) => assert.ok(Math.abs(c - want[j]) < 3e-3 * long, `${what}: a px goes ${got}, and ${want} in the chart`)); });
    }
  });
  assert.ok(n > 700, `${n} places`);
});

test('a place at infinity is on the rim or on the hole\'s, over the place of the waist that it is nearest to', () => {
  each((G, what) => {
    for (const [x, up] of [[0.4, 1], [-1.3, -1]]) {
      const X = apply(tx(x), [0, up, 1]), at = projectIdeal(G, X), near = project(G, bandPoint(x, up * 1.5707));
      assert.ok(Math.hypot(at.x - near[0], at.y - near[1]) < 1e-3 * G.Rpx && Math.abs(Math.hypot(at.x - G.cx, at.y - G.cy) - ringRadiusAt(G, (up * Math.PI) / 2)) < 1e-9 * G.Rpx && at.up === up, what);
    }
  });
});
test.after(() => setRingRound(2.4));
