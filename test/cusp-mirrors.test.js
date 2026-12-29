// cusp-mirrors.test.js — the mirrors that run up a corner at infinity, in the radial views (src/radial-chart.js): a line has the ink that its room to the next one asks for at every place, whole at 6.4 px and gone at two, as in the other charts, and
// none is missing. (3.2 and one until the lines were twice as wide, Mon 28 Dec 2026: marks.js, crowdedAt.) Until Mon 28 Dec 2026 they went out along a circle about the corner's place at the rim, as in the charts that keep angles: a black half disc among lines 7 px apart in the log view of ∗23∞. And most of those whose ends both lie past the
// rim were left out: of ∗∞∞∞'s about a corner there stood a bundle in the middle and nothing beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { chartUniforms, listener } from './_weave-card.js';
import { ORIGIN, slide } from '../src/hyp.js';
import { depthIn, makeModel, parseSignature, settle, shift } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { chartGeom, projectInto, projectIdeal, radialSeen } from '../src/chart.js';
import * as radial from '../src/radial-chart.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { crowdedAt, markMost, mirrorInk } from '../src/marks.js';
import { setFadeZUniform } from '../src/chain-gl-insts.js';
import { LINE_FS } from '../src/chain-gl-shaders.js';
import { lineRecords } from './_line-records.js';
import { swapGlobals } from './_dom.js';

const { RADIAL_CHARTS, resetRadialParams, setRadialParam } = radial, W = 1376, H = 894, { lo: LO, hi: HI } = crowdedAt(markMost(W, H)), clamp = (v) => Math.max(0, Math.min(1, v));

/**
 * The lines up a corner at infinity X (its horocycle of length 1, as the null vector), told by where they stand along it: x turns from the one that passes the picture's middle. at(x, q): that line's place where a turn is q long. room(x, q): how
 * many px lie there between it and the next one, half a turn on, across the line; or null where the picture has ended. normal(x): its unit normal.
 */
function linesUp(G, X) {
  const T = X[2], e = [X[0] / T, X[1] / T], Y = [-e[0] / (2 * T), -e[1] / (2 * T), 1 / (2 * T)], w = [e[1], -e[0], 0], end = radialSeen(G), px = (p) => { const o = [0, 0, 0]; projectInto(G, p, o); return [o[0], o[1]]; };
  const at = (x, q) => X.map((c, i) => q * (Y[i] + x * w[i] + 0.5 * x * x * c) + c / (2 * q));
  const room = (x, q) => {
    const p = at(x, q); if (Math.acosh(p[2]) > end) return null;
    const [x0, y0] = px(p), [x1, y1] = px(at(x, 0.999 * q)), [u, v] = px(at(x + 1e-4, q));
    return 0.5e4 * Math.abs((u - x0) * (y1 - y0) - (v - y0) * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0);
  };
  return { at, room, px, normal: (x) => w.map((v, i) => v + x * X[i]) };
}

test('the px between two mirrors that run up a corner at infinity, by the formula and by measuring, at every place of the four views', () => {
  let looked = 0;
  for (const chart of RADIAL_CHARTS) for (const a of [1.5, 2.5, 5, 8]) {
    resetRadialParams(); setRadialParam(chart, a);
    const G = chartGeom(chart, W, H, 0, 1);
    for (const T of [0.05, 0.2, 0.55, 1.4, 6, 40]) for (const j of [0, 0.3, 1, 2.5, 6, 13.5, 30, 90]) {
      const x = j / 2, c = x * T, up = linesUp(G, [0, T, T]);
      for (let u = -9; u <= 9; u += 0.25) {
        const measured = up.room(x, (T * Math.exp(-u)) / Math.sqrt(1 + c * c)); if (measured === null || measured < 0.02) continue;
        const told = radial.radialRoom(G.rk, G.rn, G.Rpx, T, c, u); looked++;
        assert.ok(Math.abs(told / measured - 1) < 0.03, `${chart} ${a}, T ${T}, line ${j}, ${u.toFixed(2)} along it: ${told.toFixed(3)} px for ${measured.toFixed(3)}`);
      }
    }
  }
  resetRadialParams();
  assert.ok(looked > 5000, `${looked} places`);
});

/** The surface with a corner at infinity straight below the middle of the picture, so deep in it; and that corner. */
function standing(sig, deep) {
  const m = makeModel(parseSignature(sig)), nearest = () => scene(m, 4, { cache: false }).tips.map((c) => c.X).sort((a, b) => a[2] - b[2])[0], near = nearest(), d = deep - depthIn(near), a = Math.atan2(near[1], near[0]);
  shift(m, slide([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)], ORIGIN)); settle(m);
  return { m, X: nearest() };
}
const pixel = shader(LINE_FS);
/** The ink of the strands' painter at a place of a line, by the card's own shader for the records that are that line's: how strong it is there, and not how narrow (uLineRoom). */
function cardInk(G, records) {
  const { u, gl, names } = listener(), four = (r, k) => r.slice(4 * k, 4 * k + 4), segs = records.filter((r) => r[14] === 1);
  chartUniforms(gl)(names, G); setFadeZUniform(gl, 'uFadeZ', false, G, 9); pixel.set({ ...u, uCenter: [G.cx, G.cy], uRpx: G.Rpx, uDpr: 1, uSize: [W, H], uLineRoom: 1e6, vColor: [1, 1, 1, 1], vEndDir: [0, 0, 0, 0] });
  return (N) => {
    const mine = segs.filter((r) => { const k = Math.sign(r[0] * N[0] + r[1] * N[1]) || 1; return Math.hypot(k * r[0] - N[0], k * r[1] - N[1], k * r[2] - N[2]) < 1e-4 * Math.hypot(...N); });
    return (x, y) => mine.reduce((most, r) => Math.max(most, pixel.run({ vP0: four(r, 0), vEndA: four(r, 1), vDash: [...r.slice(12, 15), 0], vTip0: four(r, 4), vTip1: four(r, 5), vTipLeast: r.slice(24, 26), vCssPos: [x, y], vUv: [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx] })?.o[3] ?? 0), 0);
  };
}
/** … and of the 2D painter, by the strokes that go over that place. */
function paintedInk(m, G, chart, segs) {
  class Path { constructor() { this.lines = []; } moveTo(x, y) { this.lines.push([[x, y]]); } lineTo(x, y) { this.lines.at(-1)?.push([x, y]); } arc() {} ellipse() {} rect() {} closePath() {} addPath() {} quadraticCurveTo() {} }
  const strokes = [], own = { strokeStyle: '', globalAlpha: 1 }, ink = mirrorInk(false, false), hears = {
    stroke: (path) => { if (path && (own.strokeStyle === ink || own.strokeStyle.about)) strokes.push({ about: own.strokeStyle.about ? own.strokeStyle : null, alpha: own.globalAlpha, path }); },
    createRadialGradient: (x, y, r0, u, v, r1) => ({ about: [x, y], r0, r1, addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  const ctx = new Proxy(own, { get: (o, k) => (k in o ? o[k] : hears[k] || (() => {})), set: (o, k, v) => { o[k] = v; return true; } });
  const sc = scene(m, 0.1, { cache: false }), page = swapGlobals({ Path2D: Path, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  try {
    createDiscPaint2D(null).paintPattern(ctx, {
      o: { kind: 'H', model: m, sel: {}, marks: true, colors: [], mirrorInk: ink }, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 1, zoom: 1, chart, uhpAngle: 0, isUhp: false, isKlein: false, isBand: false, isDisc: false, isRadial: true, chartScale: G.Rpx,
      baseS: G.S, baseR: G.Rpx, collarWmax: () => 11, dark: false, ground: '#f3faf8', ink: '#111111', edge: '#111111', isFluid: false, over: false, marksOff: false, lod: 0, fastLod: false, sc, n: 0, byF: [], selC: new Set(), RIB: 0.055, conesShown: [],
      linesShown: [], segsShown: segs, glidesShown: [], idealShown: [], sel: {}, funnels: [], markStats: { n: {}, big: {}, dots: 0 },
    });
  } finally { page.restore(); }
  // (by squares of 16 px, so that a place is asked of the few pieces near it)
  const grid = new Map(), key = (i, j) => 4096 * i + j;
  for (const s of strokes) for (const line of s.path.lines) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i]; if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > W || Math.max(ay, by) < 0 || Math.min(ay, by) > H) continue;
    const k = Math.ceil(Math.hypot(bx - ax, by - ay) / 8) + 1, on = new Set(); for (let t = 0; t <= k; t++) on.add(key(Math.floor((ax + ((bx - ax) * t) / k) / 16), Math.floor((ay + ((by - ay) * t) / k) / 16)));
    for (const c of on) { if (!grid.has(c)) grid.set(c, []); grid.get(c).push([ax, ay, bx, by, s]); }
  }
  return () => (x, y) => {
    let most = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, ay, bx, by, s] of grid.get(key(Math.floor(x / 16) + i, Math.floor(y / 16) + j)) || []) {
      const ux = bx - ax, uy = by - ay, t = clamp(((x - ax) * ux + (y - ay) * uy) / Math.max(1e-9, ux * ux + uy * uy)); if (Math.hypot(x - ax - t * ux, y - ay - t * uy) > 0.35) continue;
      most = Math.max(most, s.alpha * (s.about ? clamp(((x - s.about.about[0]) ** 2 + (y - s.about.about[1]) ** 2 - s.about.r0 ** 2) / (s.about.r1 ** 2 - s.about.r0 ** 2)) : 1));
    }
    return most;
  };
}

// (the lines about the one below the middle, each; and of those far to the sides some)
const NEAR = Array.from({ length: 31 }, (_, i) => i - 15), FAR = [19, 24, 30, 38, 46, 54, 62, 70, 78].flatMap((j) => [j, -j]);
test('every mirror that runs up a corner at infinity has the ink in a radial view that its room asks for, from the corner\'s horocycle to the rim, laid by either painter', () => {
  const said = []; let places = 0, lines = 0;
  for (const [sig, deep] of [['*23∞', 1.2], ['*∞∞∞', 0.6], ['*∞∞∞', 1.6], ['22*∞', 1], ['*2∞3∞', 0.4]]) for (const chart of RADIAL_CHARTS) {
    resetRadialParams(); setRadialParam(chart, chart === 'soft' ? 1.5 : 2.4);
    const { m, X } = standing(sig, deep), { G, scene: sc, records } = lineRecords(sig, chart, { W, H, model: m, cull: true, out: 5.8 }), up = linesUp(G, X), T = X[2], by = { 'the strands\' painter': cardInk(G, records), 'the 2D painter': paintedInk(m, G, chart, sc.segs) };
    // (where the first of them stands, told by any stretch that runs to that corner)
    const [a, b] = sc.segs.find(([, , , tips]) => tips && Math.hypot(...tips[0].map((v, i) => v - X[i])) < 1e-6 * T), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[1] * b[0] - a[0] * b[1]], l = Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2) * Math.sign(n[0] * X[1] - n[1] * X[0]), x0 = (n[2] / l / T) % 0.5;
    const off = {}, gone = {}; let asked = 0, all = 0;
    for (const name in by) off[name] = gone[name] = 0;
    for (const j of NEAR.concat(FAR)) {
      const x = x0 + j / 2, inks = Object.entries(by).map(([name, f]) => [name, f(up.normal(x))]), lost = new Set(); let seen = 0;
      for (let s = 0; s < 6; s += 0.15) {
        const room = up.room(x, Math.exp(-s)); if (room === null) continue;
        const [u, v] = up.px(up.at(x, Math.exp(-s))), want = clamp((room - LO) / (HI - LO)); if (Math.hypot(u - G.cx, v - G.cy) > G.Rpx - 2) continue;
        // (as many places are asked for as the line has where it can be seen, or should not be)
        asked++; if (want > 0.9) seen++;
        for (const [name, ink] of inks) { const d = Math.abs(ink(u, v) - want); if (d > 0.12) { off[name]++; if (want > 0.9 && d > 0.9) lost.add(name + s); } }
      }
      if (seen) { all++; for (const name in by) if ([...lost].filter((k) => k.startsWith(name)).length > 0.8 * seen) gone[name]++; }
    }
    places += asked; lines += all; assert.ok(all > 6, `${sig}, ${chart}: ${all} lines`);
    for (const name in by) if (off[name] > 0.01 * asked || gone[name]) said.push(`${sig}, ${chart}, ${name}: at ${off[name]} of ${asked} places the ink is off by more than an eighth, and ${gone[name]} of ${all} lines are missing`);
  }
  resetRadialParams();
  assert.deepEqual(said, [], `of ${lines} lines and ${places} places, asked of each`); assert.ok(lines > 300 && places > 6000, `${lines} lines, ${places} places`);
});
