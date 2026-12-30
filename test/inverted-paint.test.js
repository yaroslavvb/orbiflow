// What the painters on a canvas lay on the inverted plane (w = 1/z, src/euclid-chart.js), held to the plane's own measure of it: where the plane's origin lies in a thing or beside it, that is far larger than the pane and goes round it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultRiemannView, euclidChartGeom, projectEuclid, stepRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { createDrawInk } from '../src/draw-ink.js';
import { markRefScale, plainMarkSize, screenScaleAt } from '../src/marks.js';
import { chartTapPoint, chartTravelPx, echartOf } from '../src/e-chart-motion.js';
import { turnFrom } from '../src/ball-near.js';
import { carrier, isOutside } from '../src/chart-carrier.js';

const W = 1100, H = 760, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], HOME = defaultRiemannView('wallpaper', 'inverted');
/** The view as it opens, half as large, five times as large, and with infinity slid to a side and out of the pane. */
const views = () => [[1, 0, 0], [0.4, 0, 0], [5, 0, 0], [1, 400, 200], [2, -1500, 300]].map(([zoom, x, y]) => { const { Rpx } = euclidChartGeom('inverted', W, H, { zoom }); return euclidChartGeom('inverted', W, H, { zoom, riemannView: stepRiemannView(HOME, [0, 0], [x / Rpx, y / Rpx]) }); });

/** A path that keeps its outlines, and how often they go round a place, as a canvas fills it. */
class Path { rows = []; moveTo(x, y) { this.rows.push([[x, y]]); } lineTo(x, y) { this.rows.at(-1).push([x, y]); } closePath() {} arc() {} rect() {}
  round(x, y) { let n = 0; for (const r of this.rows) for (let i = 0; i < r.length; i++) { const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length]; if ((ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) n += by > ay ? 1 : -1; } return n; } }
/** What was filled in a colour. */
function painted(t, opts) {
  const was = globalThis.Path2D; globalThis.Path2D = Path; t.after(() => { globalThis.Path2D = was; });
  const fills = [], noop = () => {}, ctx = new Proxy({ measureText: () => ({ width: 24 }), createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }), fill(path) { if (path instanceof Path) fills.push({ path, color: this.fillStyle }); } }, { get: (o, k) => o[k] ?? noop, set: (o, k, v) => { o[k] = v; return true; } });
  createEuclidDrawer(null)(ctx, { marksOff: true, dark: true, colors: ['#ff0000'], names: [''], ...opts, scene: { cones: [], ...opts.scene } });
  return fills.filter((f) => f.color === '#ff0000').map((f) => f.path);
}
/** The part of a pane's places, among those not within a px and a half of an edge, that is filled otherwise than `inside` has the plane's place there. */
function wrong(G, paths, inside) {
  let off = 0, n = 0, full = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 30; j++) {
    const x = ((i + 0.37) / 40) * W, y = ((j + 0.61) / 30) * H, at = (dx, dy) => inside(unprojectEuclid(G, x + dx, y + dy).z), is = at(0, 0);
    if ([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dy]) => at(dx, dy) !== is)) continue;
    n++; if (is) full++; if ((paths.some((p) => p.round(x, y) !== 0)) !== is) off++;
  }
  return { off, n, full };
}

test('a band of the weave is filled on its own side, with the plane\'s origin in it and beside it, endless or cut off', (t) => {
  for (const G of views()) for (const [a, off] of [[0, 0], [0.7, 0.05], [2, 0.31], [1.1, -1.4]]) for (const ends of [null, [-0.8, 1.1], [0.2, 2]]) {
    const u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], half = 0.12, p = [off * n[0], off * n[1], 1], place = (s) => [p[0] + s * u[0], p[1] + s * u[1], 1];
    const line = { p, t: u, half, ...(ends && { a: place(ends[0]), b: place(ends[1]) }) }, paths = painted(t, { euclidGeom: G, weave: [{ color: '#ff0000', lines: [line] }] });
    const got = wrong(G, paths, ([x, y]) => { const s = x * u[0] + y * u[1]; return Math.abs(x * n[0] + y * n[1] - off) < half && (!ends || (s > ends[0] && s < ends[1])); });
    assert.equal(got.off, 0, `${G.zoom} times, ${off} from the origin, ${ends}: ${got.off} of ${got.n} places`);
  }
});

test('a figure is drawn wherever it stands: over the plane\'s origin, beside it, and far out', (t) => {
  const ring = (r) => Array.from({ length: 24 }, (_, i) => [r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12), 1]);
  for (const G of views()) for (const at of [[0, 0], [0.002, 0.001], [0.2, 0.1], [0.32, 0], [1.3, -0.8], [4, 3]]) {
    const r = 0.3, T = [1, 0, at[0], 0, 1, at[1], 0, 0, 1], paths = painted(t, { euclidGeom: G, commas: { polys: [[ring(r)]], frames: [I], size: [r] }, scene: { cones: [{ f: 0, p: [...at, 1], T }] } });
    // (a side of the outline is a little nearer to its middle than its corners are)
    const sided = ([x, y]) => { const a = Math.atan2(y - at[1], x - at[0]), step = Math.PI / 12, m = a - step * Math.floor(a / step) - step / 2; return Math.hypot(x - at[0], y - at[1]) * Math.cos(m) < r * Math.cos(step / 2); };
    const got = wrong(G, paths, sided), k = (0.47 * H * G.zoom * r) / (at[0] ** 2 + at[1] ** 2);
    if (k > 6) assert.equal(got.off, 0, `${G.zoom} times, at ${at}: ${got.off} of ${got.n} places`);
  }
});

test('what Draw lays there is as wide as the plane has it, and no dot or line by the plane\'s origin lies over the picture', () => {
  for (const G of views()) for (const [px, py, qx, qy] of [[0.01, 0, 0.3, 0.2], [-0.4, 0.01, 0.5, 0.02], [-0.3, 0, 0.3, 0], [0.6, 0.3, 0.9, -0.4], [2, 1, 2.4, 1.3]]) for (const dot of [false, true]) {
    const caps = [], ink = createDrawInk(), g = { cap: (x0, y0, x1, y1, r) => caps.push([x0, y0, x1, y1, r]) }, h = 0.03;
    ink.begin({ C: carrier({ euclidChart: 'inverted', euclidGeom: () => G }, 'E'), kind: 'E', W, H, arcs: false, peirce: null }, 4 * h, 1, { group: () => g, flush() {} });
    if (dot) ink.dot(I, [px, py, 1], null, h, '#fff', 1); else ink.line(I, 1e9, [px, py, 1, qx, qy, 1], 2 * h, '#fff', 1, 1, false, 1);
    assert.ok(caps.length < 400, `${caps.length} stretches`);
    let off = 0, n = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 30; j++) {
      const x = ((i + 0.37) / 40) * W, y = ((j + 0.61) / 30) * H, d = ([wx, wy]) => { const dx = qx - px, dy = qy - py, s = dot ? 0 : Math.max(0, Math.min(1, ((wx - px) * dx + (wy - py) * dy) / (dx * dx + dy * dy))); return Math.hypot(wx - px - s * dx, wy - py - s * dy) < h; }, at = (ex, ey) => d(unprojectEuclid(G, x + ex, y + ey).z), is = at(0, 0);
      if ([[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].some(([ex, ey]) => at(ex, ey) !== is)) continue;
      n++; if (is !== caps.some(([x0, y0, x1, y1, r]) => { const dx = x1 - x0, dy = y1 - y0, s = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x0 - s * dx, y - y0 - s * dy) < r; })) off++;
    }
    assert.ok(off <= 2, `${G.zoom} times, ${dot ? 'a dot at' : 'a line from'} ${px}, ${py}: ${off} of ${n} places`);
  }
});

test('no copy of a drawing is left out whose ink is in the picture, wherever infinity was slid to, and most of the others are', () => {
  let out = 0, all = 0;
  for (const G of [...views(), ...[[0.4, 900, 0], [1, 3000, 0], [10, -4000, 900]].map(([zoom, x, y]) => { const { Rpx } = euclidChartGeom('inverted', W, H, { zoom }); return euclidChartGeom('inverted', W, H, { zoom, riemannView: stepRiemannView(HOME, [0, 0], [x / Rpx, y / Rpx]) }); })]) {
    const C = carrier({ euclidChart: 'inverted', euclidGeom: () => G }, 'E'), seen = Array.from({ length: 1200 }, (_, i) => unprojectEuclid(G, (((i % 40) + 0.5) / 40) * W, ((Math.floor(i / 40) + 0.5) / 30) * H).z);
    for (const r of [0.25, 0.5, 0.8]) for (let i = 0; i < 400; i++) {
      const [x, y] = seen[(i * 487) % 1200], a = 2.4 * i, d = r * ((i * 0.618) % 1) * 3, p = [x + d * Math.cos(a), y + d * Math.sin(a), 1], at = [0, 0, 0, 0, 0, 0];
      if (C.put(I, p, at) !== 1) continue;
      all++;
      if (!isOutside(C, I, p, at, r, W, H)) continue;
      out++; assert.ok(!seen.some(([u, v]) => Math.hypot(u - p[0], v - p[1]) < r), `${G.zoom} times, at ${p}: ink ${r} about it is in the picture`);
    }
  }
  assert.ok(out > 0.05 * all, `${out} of ${all} left out`);
});

test('the marks of its copies have the size that they have elsewhere: by a cell of the pane, and not by the plane\'s origin, far outside of it', () => {
  for (const G of views()) {
    const kRef = markRefScale('E', G, G.scaleE), sizes = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) sizes.push(plainMarkSize(screenScaleAt('E', G, (i / 8) * W, (j / 6) * H, G.scaleE), kRef, 0.08).r);
    assert.ok(Math.max(...sizes) > 4, `at ${G.zoom} times the largest mark of the picture is ${Math.max(...sizes).toFixed(2)} px`);
  }
});

test('a shutter follows every place on its way: under a hand that slides the picture, and as the plane turns by itself', () => {
  for (const G of views()) {
    const { Rpx } = G, was = stepRiemannView(G.riemannView, [0, 0], [-60 / Rpx, 25 / Rpx]), [wx, wy, wz] = turnFrom(was, G.riemannView), l = Math.hypot(wx, wy, wz), omega = { wx, wy, wz, radPerSec: l };
    const ech = echartOf(G, G.scaleE), old = { ...G, riemannView: was, near: null }, X = { k: 0.02, br: 0, bi: 0 };
    let most = 0;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 9; j++) {
      const x = ((i + 0.4) / 12) * W, y = ((j + 0.3) / 9) * H, by = chartTapPoint(ech, x, y, 1, { k: 0, br: 0, bi: 0 }, omega), { z } = unprojectEuclid(old, x, y), now = projectEuclid(G, z);
      assert.ok(Math.hypot(by.x - now[0], by.y - now[1]) < 0.05, `${G.zoom} times, ${x.toFixed(0)}, ${y.toFixed(0)}: ${by.x}, ${by.y}, and the place went to ${now}`);
      most = Math.max(most, Math.hypot(by.x - x, by.y - y));
      // (a turn of the plane about its origin by the angle 2k is one of the picture about infinity, the other way round)
      const on = chartTapPoint(ech, x, y, 1, X, null), fx = G.cx - Rpx * G.riemannView[2], fy = G.cy + Rpx * G.riemannView[5];
      assert.ok(Math.abs(Math.hypot(on.x - fx, on.y - fy) - Math.hypot(x - fx, y - fy)) < 0.1 && Math.abs(Math.hypot(on.x - x, on.y - y) - 2 * Math.sin(0.02) * Math.hypot(x - fx, y - fy)) < 0.1);
    }
    assert.ok(Math.abs(chartTravelPx(ech, { k: 0, br: 0, bi: 0 }, omega, 1) / most - 1) < 0.05);
  }
});

test('a mirror that goes straight through infinity fades there with its neighbours, and is no whole line across the crowd', (t) => {
  const was = globalThis.Path2D; globalThis.Path2D = Path; t.after(() => { globalThis.Path2D = was; });
  for (const G of views().slice(0, 4)) {
    const strokes = [], noop = () => {}, ctx = new Proxy({ stroke(path) { if (path) strokes.push({ path, alpha: this.globalAlpha }); } }, { get: (o, k) => o[k] ?? noop, set: (o, k, v) => { o[k] = v; return true; } });
    createEuclidDrawer(null)(ctx, { euclidGeom: G, dark: true, skipShade: true, names: null, scene: { cones: [], lines: [{ p: [0, 0, 1], t: [1, 1], mirror: true, step: 1 }] } });
    const x = G.cx - G.Rpx * G.riemannView[2], y = G.cy + G.Rpx * G.riemannView[5], full = strokes.filter((s) => s.alpha === 1).flatMap((s) => s.path.rows);
    let near = Infinity, long = 0;
    for (const r of full) for (let i = 1; i < r.length; i++) { const [ax, ay] = r[i - 1], [dx, dy] = [r[i][0] - ax, r[i][1] - ay], s = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); near = Math.min(near, Math.hypot(ax + s * dx - x, ay + s * dy - y)); long += Math.hypot(dx, dy); }
    // (where the step to the next is 6 px)
    const from = Math.sqrt(6 * 0.47 * H * G.zoom);
    assert.ok(long > 100 && near > 0.7 * from && near < 1.5 * from, `at ${G.zoom} times it is whole from ${near.toFixed(1)} px on, and should be from ${from.toFixed(1)}`);
  }
});
