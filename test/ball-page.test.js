// The page's own questions to Riemann's sphere over a flat surface, however far in it is zoomed (src/euclid-chart.js by src/ball-near.js): where a pixel is on the plane and a place on the screen, how large a cell is there, how far a
// hand's turn takes the picture, what is listed of it, and the ball's edge on a canvas; against whole numbers with 190 places (test/_ball-truth.js). Until Sun 27 Dec 2026 a pixel's place was lost from a thousand million times on, a turn
// was none from a hundred million, and what is listed lay round the plane's own middle, thousands of cells out of the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { big, num, placeBig, stepsBig, spotBig, standing, angleFor } from './_ball-truth.js';
import { euclidChartGeom, euclidScaleAt, euclidZoomEnd, euclidZoomMax, listedRound, projectEuclid, riemannConeRadius, riemannLineRadius, riemannTurnPx, spinRiemannView, stepRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { ballOf, placeAt, turnFrom } from '../src/ball-near.js';
import { chartTravelPx, echartOf } from '../src/e-chart-motion.js';
import { layDisc, strokeDisc } from '../src/paint-2d.js';
import { markRefScale } from '../src/marks.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { sceneFlat, AREA } from '../src/flat.js';
import { makeModel } from '../src/model.js';
import { linesOf, weave } from '../src/weave.js';
import { WEAVE } from '../src/flat-weave.js';
import { riemannAxisStep } from '../src/play-step.js';

const W = 1705, H = 1082, S = 2.1, ZOOMS = [100, 1e4, 1e6, 1e8, 1e10];
const views = (Z) => [[60, 1], [700, 1], [60, -1], [300, -1]].map(([px, side]) => [angleFor(AREA, S, Z, px), side]).filter(([d]) => d !== null).map(([d, side]) => standing({ W, H, Z, d, side, stereoR: S }));
const pixels = Array.from({ length: 20 }, (_, k) => [((k * 0.37 + 0.05) % 1) * W, ((k * 0.61 + 0.09) % 1) * H]);

test('a pixel\'s place on the plane and a place\'s pixel, how large a cell is there, and the end of the zoom by it, from a hundred to ten thousand million times', () => {
  for (const Z of ZOOMS) {
    let off = 0, back = 0, large = 0, end = 0, n = 0;
    for (const v of views(Z)) {
      const G = euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: v.riemannView }); Object.assign(G, { cx: v.cx, cy: v.cy });
      for (const [x, y] of pixels) {
        const at = unprojectEuclid(G, x, y), T = placeBig(v, x, y), J = T && stepsBig(v, x, y); if (!T) { assert.equal(at, null); continue; }
        // (px: how many px of the ball the plane's unit has there. The two ways that the plane goes by a pixel are as long as each other only in the ball's middle: by their area)
        const per = Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])), px = Math.sqrt(1 / (per * per * T.up)), to = projectEuclid(G, at.p), w0 = ballOf(G).w0;
        off = Math.max(off, Math.hypot(num(big(at.near[0]) + big(w0[0]) - T.w[0]), num(big(at.near[1]) + big(w0[1]) - T.w[1])) / per);
        back = Math.max(back, Math.hypot(to[0] - x, to[1] - y)); large = Math.max(large, Math.abs(to[2] / (px * (0.82 + 0.18 * T.up)) - 1));
        const want = Math.max(8, Math.min(euclidZoomMax('riemann'), (Z * H) / (Math.sqrt(AREA) * px * (0.82 + 0.18 * T.up)))); end = Math.max(end, Math.abs(euclidZoomEnd(G, x, y) / want - 1)); n++;
      }
    }
    assert.ok(n > 30 && off < 0.01 && back < 0.01 && large < 1e-6 && end < 1e-6, `at ${Z}: a place ${off} px off, there and back ${back}, a cell's size ${large} of itself, the end ${end}, over ${n} pixels`);
  }
});

test('a hand\'s drag takes the place under it along to a hundredth of a px at any of them, however small the turn; what the shutters are told of it is that way; and Play\'s step is no more too small to be made', () => {
  for (const Z of ZOOMS) for (const v of views(Z)) {
    const from = [820, 560], unit = (x, y) => { const p = [(x - v.cx) / v.Rpx, (v.cy - y) / v.Rpx]; return [...p, Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)]; };
    for (const by of [[0.3, -0.2], [40, 25], [-300, 120]]) {
      const next = stepRiemannView(v.riemannView, unit(...from), unit(from[0] + by[0], from[1] + by[1])), turn = turnFrom(v.riemannView, next), went = spotBig(v, ...from, turn, 1);
      assert.ok(Math.hypot(went.x - from[0] - by[0], went.y - from[1] - by[1]) < 0.01, `at ${Z}, by ${by}: to ${went.x - from[0]}, ${went.y - from[1]}`);
      const px = riemannTurnPx({ ...v, riemannView: next }, v.riemannView, W, H), far = Math.hypot(...by);
      assert.ok(px > 0.99 * far && px < 4 * far + 0.01, `at ${Z}: a drag of ${far.toFixed(2)} px is told as ${px}`);
    }
    // two fingers that turn it about a place between them: that stays
    const about = unit(700, 500), spun = turnFrom(v.riemannView, spinRiemannView(v.riemannView, 0.1, about)), stays = spotBig(v, 700, 500, spun, 1);
    assert.ok(Math.hypot(stays.x - 700, stays.y - 500) < 0.01, `at ${Z}: the place between two fingers went by ${stays.x - 700}, ${stays.y - 500}`);
    const step = riemannAxisStep([0.6, 0, 0.8], 1.6 / v.Rpx), goes = turnFrom(v.riemannView, stepRiemannView(v.riemannView, step.from, step.to));
    assert.ok(Math.abs((Math.hypot(...goes) * v.Rpx) / 1.6 - 1) < 0.01, `at ${Z}: Play's step of 1.6 px at the edge is one of ${Math.hypot(...goes) * v.Rpx}`);
  }
});

test('beside the ball\'s edge, where nearly all of a turn goes toward the eye, a shutter is told what of it lies in the picture: the atlas prints\' and all the others\'', () => {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const Z of [1, 8, ...ZOOMS.slice(0, 4)]) for (const way of [0.3, 2.2, 4.4]) for (const room of [60, 260]) for (const by of [[9, -7], [-14, 3], [2, 1]]) {
    // (the picture's middle is `room` px inside of the edge, and a hand takes hold of the ball there)
    const v = standing({ W, H, Z, d: 0.4, side: 1, stereoR: S }), cx = W / 2 - Math.cos(way) * (v.Rpx - room), cy = H / 2 + Math.sin(way) * (v.Rpx - room), at = (x, y) => { const a = [(x - cx) / v.Rpx, (cy - y) / v.Rpx], up2 = 1 - a[0] ** 2 - a[1] ** 2; return up2 > 0 ? [...a, Math.sqrt(up2)] : null; };
    const to = at(W / 2 + by[0], H / 2 + by[1]); if (!to) continue;
    const next = stepRiemannView(v.riemannView, at(W / 2, H / 2), to), w = turnFrom(v.riemannView, next), angle = Math.hypot(...w), G = { ...euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: next }), cx, cy, near: null };
    // (the truth: of 700 pixels of the ball, how far each one's spot stood off, in the picture, before that turn, where it was to be seen)
    let far = 0;
    for (let i = 0; i <= 30; i++) for (let j = 0; j <= 20; j++) {
      const p = at((i / 30) * W, (j / 20) * H); if (!p) continue;
      const a = cross(w, p), b = cross(w, a), s = Math.sin(angle) / angle, c = (2 * Math.sin(angle / 2) ** 2) / (angle * angle), d = a.map((x, k) => -s * x + c * b[k]); if (p[2] + d[2] > 0) far = Math.max(far, Math.hypot(d[0], d[1]) * v.Rpx);
    }
    const told = riemannTurnPx(G, v.riemannView, W, H), atlas = chartTravelPx(echartOf(G, 1), null, { wx: w[0], wy: w[1], wz: w[2], radPerSec: angle }, 1), what = `${Z} times, ${room} px from the edge at ${way}, a drag by ${by}: the farthest goes ${far.toFixed(1)} px`;
    assert.ok(told > 0.99 * far && told < 2.5 * far + 0.5, `${what}, and it is told as ${told.toFixed(1)}`);
    assert.ok(atlas > 0.7 * far && atlas < 1.3 * far + 0.5, `${what}, to the atlas prints as ${atlas.toFixed(1)}`);
  }
});

test('what is listed of a flat surface goes out from the picture\'s own place, deep in: every feature that the picture shows is in it, in its true place; up to 8 times it is as it was', () => {
  for (const sig of ['2222', '442', '*632', 'o', '22×']) {
    const m = makeModel(sig), scene = (R, opts) => (m.euclid ? sceneEuclid(m.st, R, opts) : sceneFlat(m.st, R, opts)), near = scene(12);
    // (a list round the place p + L, L a step of the lattice, is the one round p and L farther: so what is listed far out is known)
    const steps = near.cones.filter((c) => c.f === 0 && c.T.slice(0, 2).every((t, i) => Math.abs(t - near.cones.find((d) => d.f === 0).T[i]) < 1e-9)).map((c) => c.p), L = [1, 2].map((k) => [steps[k][0] - steps[0][0], steps[k][1] - steps[0][1]]);
    const far = [0, 1].map((i) => 40013 * L[0][i] + 7001 * L[1][i]), at = [far[0] + 0.3, far[1] - 0.2], one = scene(6, { at: [0.3, -0.2], coneR: 9, lineR: 14 }), two = scene(6, { at, coneR: 9, lineR: 14 });
    for (const what of ['cones', 'lines', 'glides', 'rims']) {
      const a = one[what] || [], b = two[what] || []; assert.equal(a.length, b.length, `${sig}: ${what}`);
      for (const x of a) assert.ok(b.some((y) => (x.f ?? x.c) === (y.f ?? y.c) && Math.hypot(x.p[0] + far[0] - y.p[0], x.p[1] + far[1] - y.p[1]) < 1e-6 && (!x.t || Math.hypot(x.t[0] - y.t[0], x.t[1] - y.t[1]) < 1e-9)), `${sig}: a copy among the ${what} at ${x.p}`);
    }
    const wv = weave(m, null, WEAVE), bands = [[0.3, -0.2], at].map((p) => linesOf(m, wv, null, 7, p)); assert.equal(bands[0].length, bands[1].length, `${sig}: the weave's lines`);
    for (const x of bands[0]) assert.ok(bands[1].some((y) => x.k === y.k && Math.hypot(x.p[0] + far[0] - y.p[0], x.p[1] + far[1] - y.p[1]) < 1e-6), `${sig}: a line of the weave`);
  }
  const m = makeModel('2222');
  for (const Z of ZOOMS) for (const v of views(Z)) {
    const G = euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: v.riemannView }); Object.assign(G, { cx: v.cx, cy: v.cy });
    const at = listedRound(G), list = sceneFlat(m.st, 18 / 1.9, { at, coneR: riemannConeRadius(G), lineR: riemannLineRadius(G) }), N = ballOf(G); let seen = 0;
    if (!(placeAt(N, W / 2, H / 2).px > 60)) continue;
    // (every cone point that the picture has, found from the pixels' own places: 2222's stand a half lattice apart)
    for (let i = 0; i < 24; i++) for (let j = 0; j < 16; j++) {
      const w = unprojectEuclid(G, ((i + 0.5) / 24) * W, ((j + 0.5) / 16) * H)?.p; if (!w) continue; const near = list.cones.reduce((d, c) => Math.min(d, Math.hypot(c.p[0] - w[0], c.p[1] - w[1])), Infinity);
      assert.ok(near < 0.7072 + 1e-6, `at ${Z}: the nearest cone point of the list is ${near} units from a pixel's place`); seen++;
    }
    assert.ok(seen > 100 && list.cones.length < 12000, `at ${Z}: ${list.cones.length} listed`);
  }
  const low = euclidChartGeom('riemann', W, H, { zoom: 8 }); assert.equal(listedRound(low), null);
});

test('a mark over another canvas is as large by the plane\'s infinity as anywhere: by the largest cell that the picture has, from 32 times on, and by the ball\'s own up to 8; in the prints that a zoom enlarges it stays what it is', () => {
  for (const Z of [2, 8, 8.001, 12, 32, ...ZOOMS]) for (const v of views(Z)) {
    const G = euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: v.riemannView }); Object.assign(G, { cx: v.cx, cy: v.cy });
    const all = markRefScale('E', G, 0, true), one = markRefScale('E', G), most = Math.max(...pixels.map(([x, y]) => { const at = unprojectEuclid(G, x, y); return at ? euclidScaleAt(G, at.p) : 0; }));
    if (Z <= 8) assert.equal(one, all); else if (Z < 8.01) assert.ok(Math.abs(one / all - 1) < 0.01, 'no leap at 8');
    if (Z >= 32) assert.ok(one > 0.99 * most && one < 1.6 * most, `at ${Z}: ${one} px to the unit, and the picture has ${most} at the most`);
  }
});

test('the edge of a ball too large for a canvas\'s circle: a line of points on it, the ball on its own side; and where it does not cross the picture all of that, or none', () => {
  const recorded = () => { const pts = []; let rect = null, arc = null; return { pts, get asRect() { return rect; }, get asArc() { return arc; }, beginPath() {}, moveTo: (x, y) => pts.push([x, y]), lineTo: (x, y) => pts.push([x, y]), closePath() {}, rect: (...a) => { rect = a; }, arc: (...a) => { arc = a; }, stroke() {} }; };
  const inside = (pts, x, y) => { let is = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = [pts[i], pts[j]]; if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) is = !is; } return is; };
  for (const Z of [900, ...ZOOMS.slice(1)]) for (const way of [0.3, 2.2, 4.4]) for (const room of [500, 120, -200]) {
    // (the picture's middle is `room` px inside of the edge)
    const v = standing({ W, H, Z, d: 0.8, side: 1, stereoR: S }), G = euclidChartGeom('riemann', W, H, { zoom: Z, riemannView: v.riemannView });
    Object.assign(G, { cx: W / 2 - Math.cos(way) * (G.Rpx - room), cy: H / 2 + Math.sin(way) * (G.Rpx - room) });
    const c = recorded(), line = recorded(); layDisc(c, G); strokeDisc(line, G, 1.3, true); if (!(G.Rpx > 5e5)) { assert.ok(c.asArc); continue; }
    assert.ok(line.pts.length > 1 && line.pts.every(([x, y]) => !(x > 0 && x < W && y > 0 && y < H) || Math.abs(Math.hypot(x - G.cx, y - G.cy) - G.Rpx) < 0.06 + 3e-15 * G.Rpx), `at ${Z}: the line of the edge`);
    for (const [x, y] of pixels) { const from = Math.hypot(x - G.cx, y - G.cy) - G.Rpx; if (Math.abs(from) > 1) assert.equal(inside(c.pts, x, y), from < 0, `at ${Z}: ${x}, ${y} is ${from} px outside`); }
  }
  const all = recorded(), G = euclidChartGeom('riemann', W, H, { zoom: 1e6, riemannView: standing({ W, H, Z: 1e6, d: 0.01, stereoR: S }).riemannView }); layDisc(all, G); assert.deepEqual(all.asRect, [0, 0, W, H], 'a picture with none of the edge in it is all ball');
});

/**
 * Who may read the ball's own matrix, its middle and its radius, and make places of them. Everyone else asks src/euclid-chart.js or src/ball-near.js: with those numbers a place is good to 1/10^16 of the ball, in the doubles of the page to a
 * hundredth of a px at ten thousand million times, and in the 24 bits of a card or of a canvas's path to half a px at ten thousand. A reader that nobody thought of is what goes wrong first, one print or one mark in the wrong place.
 */
const READERS = {
  'ball-near.js': 'it makes the record of them', 'ball-words.js': 'in doubles: a scale, by the chart\'s own geometry', 'euclid-chart.js': 'the chart: its geometry, and a turn of the ball',
  'chart-carrier.js': 'in doubles: the places of copies, handed on in px', 'euclid-draw.js': 'in doubles: outlines on a canvas, each cut to the picture before it is laid (inSight); its edge by paint-2d.js', 'euclid-far.js': 'in doubles: the ring from which on a list has no copies, as an outline on a canvas, and only near by, where the list stands about the plane\'s own middle (listedRound)', 'tc-over.js': 'in doubles: how near the next copy of a line is; its edge by paint-2d.js',
  'marks.js': 'a scale, in doubles', 'draw-view.js': 'a scale, in doubles', 'draw-pole.js': 'where infinity is, for what stands in for the card\'s own picture', 'riemann-pole-meter.js': 'where infinity is, for the meter', 'page-pick.js': 'in doubles: the points and lines about the middle as places of the ball, for the turns at which they stand upright, and where a ring goes round one', 'play-way-line.js': 'an axis of Play',
  'clocks-ball-gl.js': 'a scale, and how the ball stood in the picture before', 'pixel-shutter.js': 'a scale; and in doubles how the ball stood two steps ago, of which a painter is told the turns', 'fluid-display-flat.js': 'whether infinity is towards the eye', 'fluid-display-flat-child.js': 'a scale', 'fidelity-math.js': 'a turn, for the meter',
  'play-told.js': 'in doubles: which point of the ball a ride goes round, for a link',
  'domain-gl.js': 'the plane, told as no ball', 'draw-tile-gl.js': 'a ball of 1 px, for the program\'s first draw',
};
test('nobody else makes places of the ball\'s matrix, middle and radius', () => {
  const src = new URL('../src/', import.meta.url), reads = /riemannView ?\??\.?\[|riemannView: (?!page|disc|D\b|o\b|opts|args|f\b|fr|deps|was|rv|look|null|line|ball|prev|riemann)[A-Z]\w*\b|\bstereoR\b|= \w+\.riemannView,|so3StepCenter\(/;
  const who = fs.readdirSync(src).filter((f) => f.endsWith('.js') && reads.test(fs.readFileSync(new URL(f, src), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''))).sort();
  assert.deepEqual(who, Object.keys(READERS).sort(), 'a file that reads them is named here, with why its numbers are good enough');
});
