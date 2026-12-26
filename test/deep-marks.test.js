// The marks of a hyperbolic picture past 16 times, where it has a camera of its own (src/hyp-deep-zoom.js): the mirrors, the cut lines, their dashes and arrows, and the points, as each of the two painters
// lays them, src/disc-paint-2d.js and src/chain-gl-lines.js. Until Fri 25 Dec 2026 none of the lines was there: they went at one stroke as the zoom passed 16, and the points' marks stood off where they had crossed.
// Here the page's own camera goes through the seam with a surface, and what the painters are told is laid on squared paper.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createPageCamera } from '../src/page-camera.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { CONE_FLOATS, LINE_FLOATS } from '../src/chain-gl-insts.js';
import { defaultUhpAngle, projectInto, unproject, unprojectNearRim } from '../src/chart.js';
import { framesOf } from '../src/commas.js';
import { I3, ORIGIN, fromDisc, mcross, mdot, toOrigin } from '../src/hyp.js';
import { markUnits } from '../src/marks.js';
import { depthIn, featuresOf, makeModel, settle, shift } from '../src/model.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { scene } from '../src/pattern.js';
import { mirrorCorners, ordersWith, sceneByFeature } from '../src/scene-by-feature.js';
import { swapGlobals, fakeCanvas } from './_dom.js';

const W = 640, H = 560, TAU = 2 * Math.PI, noop = () => {};

/** What a canvas path is told, as rows of places. */
class Path {
  constructor(p) { this.rows = p ? p.rows.slice() : []; this.row = null; }
  moveTo(x, y) { this.rows.push((this.row = [[x, y]])); }
  lineTo(x, y) { if (this.row) this.row.push([x, y]); else this.moveTo(x, y); }
  closePath() { if (this.row) this.row.push(this.row[0]); this.row = null; }
  arc(x, y, r, a, b, back = false) {
    let d = b - a; if (back) { while (d > 1e-12) d -= TAU; d = Math.max(-TAU, d); } else { while (d < -1e-12) d += TAU; d = Math.min(TAU, d); }
    const n = Math.max(2, Math.min(3000, Math.ceil(Math.abs(d) * Math.sqrt(Math.max(1, r) / 0.1))));
    for (let i = 0; i <= n; i++) this.lineTo(x + r * Math.cos(a + (d * i) / n), y + r * Math.sin(a + (d * i) / n));
  }
  quadraticCurveTo(cx, cy, x, y) { const [x0, y0] = this.row.at(-1); for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; this.lineTo(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y); } }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  addPath(p) { this.rows.push(...p.rows); }
}
/** The squares of the window that rows of places go over, those that `out` does not leave out. */
function squares(rows, out = null, on = new Set()) {
  for (const r of rows) for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], [bx, by] = r[i], dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, ax], [dx, W - ax], [-dy, ay], [dy, H - ay]]) { if (Math.abs(p) < 1e-12) { if (q < 0) t1 = -1; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); }
    if (!(t1 >= t0)) continue;
    const n = Math.ceil(((t1 - t0) * Math.hypot(dx, dy)) / 0.4) + 1;
    for (let k = 0; k <= n; k++) { const t = t0 + ((t1 - t0) * k) / n, x = Math.floor(ax + t * dx), y = Math.floor(ay + t * dy); if (x >= 0 && y >= 0 && x < W && y < H && !(out && out(x + 0.5, y + 0.5))) on.add(y * W + x); }
  }
  return on;
}
const within = (row, x, y) => { let odd = false; for (let i = 0, j = row.length - 1; i < row.length; j = i++) { const [xi, yi] = row[i], [xj, yj] = row[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd; } return odd; };

/** A surface in a chart with the page's own camera, the place (kx, ky) of the disc in the middle of the window (in the straight charts the pattern is moved). */
function picture(sig, chart, [kx, ky], z) {
  const m = makeModel(sig), quiet = () => new Proxy({}, { get: () => noop }), canvas = () => fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  const page = swapGlobals({ document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, Path2D: Path });
  const disc = createDisc(canvas()), none = quiet(), uhpAngle = chart === 'uhp' ? defaultUhpAngle(m) : 0, round = chart === 'disc' || chart === 'klein';
  disc.kind = 'H'; disc.setChart(chart, uhpAngle);
  if (!round) { shift(m, toOrigin(fromDisc(kx, ky))); settle(m); }
  disc.setZoom(z); if (round) disc.setViewOffset(-kx * z, ky * z);
  const view = { m, chartKind: chart, patZoom: z, patLogZoom: Math.log(z), uhpAngle, home: ORIGIN.slice(), gone: I3.slice(), trip: 0, moves: 0, movedAt: 0, bandDepth: 0 };
  const camera = createPageCamera({
    page: { view, hand: { inTick: false, glide: null }, choice: { pv: null }, pane: {} },
    ask: { activeSphereChart: noop, activeEuclidChart: noop, lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => Infinity, clampPatZoom: (v) => Math.max(0.35, v) },
    parts: { disc, fluid: none, url: none, cuts: none, play: { getPlay: () => null, ride: noop }, charts: { bandNow: () => 0 }, pane: { pane: none, settleAll: () => settle(m), panePush: noop }, meters: { governor: none }, loop: { camAcc: none, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: noop, torusPrint: {} }, openHand: none, aim: { railUhp: (a, b) => b, aimedDisc: () => null, railAlong: () => null, aims: () => false, aim: {}, aimKept: noop, aimNow: noop } },
  });
  const zoomTo = (to, x = W / 2, y = H / 2) => { while (Math.abs(Math.log(to) - view.patLogZoom) > 1e-9) { const by = Math.max(-0.4, Math.min(0.4, Math.log(to) - view.patLogZoom)); camera.zoomPattern(Math.exp(by), x, y, by); } };
  return { m, disc, chart, uhpAngle, zoomTo, G: () => disc.hypGeom(), end: () => page.restore() };
}
/** All that stands within `far` of the middle, by the surface's features, and how its marks are told. */
function sceneOf({ m }, far) {
  const feats = featuresOf(m), frames = framesOf(m, feats.map(() => 0)), corners = mirrorCorners(m), n = feats.length + corners.length, sc = sceneByFeature(scene(m, far, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), frames);
  return { sc, n, feats, orders: ordersWith(feats, corners), unit: markUnits(sc.cones, n, true), frames: frames.concat(corners.map(() => I3)) };
}
/** The lines and the points as the 2D painter lays them over a print with a canvas of its own. */
function by2D(pic, { sc, n, orders, unit, frames, feats }, named = false) {
  const { m, disc, chart, uhpAngle } = pic, G = pic.G(), lines = new Set(), points = [], names = [], stack = []; let path = new Path(), clip = null, st = { globalAlpha: 1, lineWidth: 1, strokeStyle: '', fillStyle: '' };
  const out = (x, y) => !!clip && clip.some((rows) => !rows.some((r) => within(r, x, y))), own = {
    save() { stack.push([{ ...st }, clip]); }, restore() { [st, clip] = stack.pop(); }, beginPath() { path = new Path(); }, clip() { clip = (clip || []).concat([path.rows]); },
    // (a mirror, a cut and an arrow are strokes a px wide and more; the rim itself is no mark)
    stroke(p) { if (st.strokeStyle !== '#5d6b68' && st.globalAlpha > 0.2) squares((p || path).rows, out, lines); },
    fill(p) { for (const r of (p || path).rows) { const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2; if (Math.max(...xs) - Math.min(...xs) < 60 && !out(x, y)) points.push([x, y]); } },
    createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }), measureText: (t) => ({ width: 7 * t.length }), fillText(t, x, y) { names.push([t, x, y]); },
  };
  for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'quadraticCurveTo', 'rect']) own[k] = (...a) => path[k](...a);
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k] : k in st ? st[k] : noop), set: (t, k, v) => { st[k] = v; return true; } }), byF = Array.from({ length: n }, () => []); for (const c of sc.cones) byF[c.f].push(c);
  const o = { kind: 'H', model: m, scene: sc, orders, commas: { polys: [], frames, size: [] }, markUnit: unit, mark: null, names: named ? feats.map((x) => x.name) : null, colors: Array(n).fill('#ffffff'), collar: [], rest: true, preview: null }, straight = chart === 'uhp' || chart === 'band';
  const p = {
    o, G, W, H, cx: disc.cx(), cy: disc.cy(), Rpx: disc.Rpx(), scaleE: 1, zoom: disc.zoom, chart, uhpAngle, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', isRadial: false, isDisc: chart === 'disc' && !G.deep, chartScale: straight ? G.S : disc.Rpx(), baseS: G.SBase, baseR: G.RpxBase,
    collarWmax: 9, dark: true, ground: '#000', ink: '#e8e8ee', edge: '#000', isFluid: true, over: false, marksOff: false, lod: 0, fastLod: false, sc, n, byF, collarByF: null, selC: new Set(), selK: new Set(), RIB: 0.075, conesShown: sc.cones, linesShown: sc.lines, segsShown: sc.segs, glidesShown: null,
    idealShown: sc.ideal, funnels: sc.funnels?.length ? sc.funnels : null, showRungs: false, usedGL: false, isDomainGL: false, glWeave: false, glCommas: false, glDrewCones: false, glDrewLines: false, glDrewSegs: false, glDrewIdeal: false, hasRingOrder: false, commaStats: {}, markStats: { n: {}, big: {}, dots: 0 },
    tags: { list: [], fresh: true, force: true, picked: false, carried: 0 },
  };
  const painter = createDiscPaint2D(); painter.paintOverlay(ctx, p, painter.paintPattern(ctx, p));
  return { lines, points, names };
}
/** … and as the card's painter is handed them, its records laid by the shader's own arithmetic (src/chain-gl-shaders.js, LINE_VS). */
function byCard(pic, { sc, n, orders, unit, frames }, laid = 1) {
  const { m, disc } = pic, G = pic.G(), held = {}, records = [], points = [], dots = []; let bound = null;
  const gl = new Proxy({}, { get: (t, k) => (k === 'ARRAY_BUFFER' ? 1 : k === 'bindBuffer' ? (_, b) => { bound = b; } : k === 'bufferSubData' ? (_, off, d) => { held[bound] = Float32Array.from(d); } : k === 'useProgram' ? (p) => { t.prog = p; } : k === 'drawArraysInstanced' ? (mode, first, verts, count) => {
    for (let i = 0; i < count; i++) { if (t.prog === 'line') records.push(Array.from(held.line.subarray(i * LINE_FLOATS, (i + 1) * LINE_FLOATS))); else if (t.prog === 'cone') { points.push(Array.from(held.cone.subarray(i * CONE_FLOATS, i * CONE_FLOATS + 2))); dots.push(Array.from(held.cone.subarray(i * CONE_FLOATS, (i + 1) * CONE_FLOATS))); } } } : noop), set: (t, k, v) => { t[k] = v; return true; } });
  const prog = (name) => ({ prog: name, u: {} }), room = (key, floats) => function ensure(k) { if (this[key].length < k * floats) { const b = new Float32Array(2 * k * floats); b.set(this[key]); this[key] = b; } };
  renderSceneContent({ gl, _frame: {}, _rimByF: [], _sceneRes: {}, lineP: prog('line'), coneP: prog('cone'), groundP: prog('ground'), lineVbo: 'line', coneVbo: 'cone', lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0, 0], _pB: [0, 0, 0], _p3: [0, 0, 0], setChartUniforms: noop, sheets: { ground: () => null }, ensureLineCap: room('lineBuf', LINE_FLOATS), ensureConeCap: room('coneBuf', CONE_FLOATS) },
    { W, H, targetW: W, targetH: H, fboDpr: 1, G, isEuclid: false, sharpLinear: false, ground: '#000000', edge: '#0c1211', ink: '#e8e8ee', dark: true, ribbon: 0.075, collar: [], byF: [], colors: Array(n).fill('#ffffff'), selC: new Set(), selK: new Set(), n, cones: sc.cones, mark: null, mirrorInk: null, funnels: sc.funnels, orders, frames, markUnit: unit, lines: sc.lines, segs: sc.segs, glides: null, ideal: sc.ideal, scene: sc, model: m, view: m.st.view, zoom: disc.zoom, scaleE: 1, sceneR: 0, drawCones: true, drawLines: true, useCull: true, drawGround: false, laid }, true);
  const lines = new Set(), at = [0, 0, 0];
  for (const [r0, r1, n2, , ax, ay, bx, by, , , , , , , isSeg] of records) {
    if (G.deep && G.deep.mode === 3) { squares([[[ax, ay], [bx, by]]], null, lines); continue; }
    // (the line's normal, turned with the half-plane or the band; and from where to where along it)
    const k = !G.deep && G.chartId === 1 ? [G.cosA * r0 + G.sinA * r1, -G.sinA * r0 + G.cosA * r1, n2] : !G.deep && G.chartId === 4 ? [r1, -r0, n2] : [r0, r1, n2], h = Math.hypot(k[0], k[1]);
    const along = (x, y) => { const u = unproject(G, x, y) || unprojectNearRim(G, x, y, 40); return u ? Math.asinh((k[1] * u.p[0] - k[0] * u.p[1]) / h) : null; }, ends = G.deep ? [ax, ay] : isSeg > 0.5 ? [along(ax, ay) ?? -9, along(bx, by) ?? 9].sort((a, b) => a - b) : [-9, 9], row = [];
    const put = (s) => { const c = Math.cosh(s) / h, t = Math.sinh(s) / h; projectInto(G, [k[2] * k[0] * c + k[1] * t, k[2] * k[1] * c - k[0] * t, h * h * c], at); return [at[0], at[1]]; };
    const part = (sa, a, sb, b, deep) => { const sm = (sa + sb) / 2, c = put(sm); if (deep > 0 && (deep > 9 || (Math.hypot(b[0] - a[0], b[1] - a[1]) > 3 && [a, c, b].some(([x, y]) => x > -300 && y > -300 && x < W + 300 && y < H + 300)))) { part(sa, a, sm, c, deep - 1); part(sm, c, sb, b, deep - 1); } else row.push(b); };
    const a = put(ends[0]); row.push(a); part(ends[0], a, ends[1], put(ends[1]), 16); squares([row], null, lines);
  }
  return { lines, points, records, dots };
}
/** … and of the places of the surface's points those that have their mark there (`at`). */
const marked = (pic, { sc }, got) => { const q = [0, 0, 0]; return { ...got, at: sc.cones.map((c) => { projectInto(pic.G(), c.p, q); return [q[0], q[1]]; }).filter(([x, y]) => x > 0 && y > 0 && x < W && y < H && got.points.some((o) => Math.hypot(o[0] - x, o[1] - y) < 0.6)) }; };
/** The share of the squares of A, magnified r times about the middle, that have none of B within 2 px. */
function lost(A, B, r) {
  let n = 0, gone = 0;
  for (const i of A) {
    const x = W / 2 + ((i % W) + 0.5 - W / 2) * r, y = H / 2 + (Math.floor(i / W) + 0.5 - H / 2) * r; if (!(x > 3 && y > 3 && x < W - 3 && y < H - 3)) continue;
    n++; let has = false; for (let dy = -2; dy <= 2 && !has; dy++) for (let dx = -2; dx <= 2 && !has; dx++) has = B.has((Math.floor(y) + dy) * W + Math.floor(x) + dx); if (!has) gone++;
  }
  return { n, share: n ? gone / n : 0 };
}

const PLACES = { disc: [[0, 0], [0.42, 0.2]], klein: [[0, 0], [0.5, 0.25]], uhp: [[0, 0], [0.3, 0.35]], band: [[0, 0], [0.3, 0.35]] };
test('the lines and the points go on in place as the zoom passes 16, in all four charts, by both painters', () => {
  let looked = 0, seen = 0, points = 0;
  for (const [i, sig] of ['*642', '*23∞', '22*∞', 'o2', '23f', '2*32'].entries()) for (const [k, chart] of Object.keys(PLACES).entries()) {
    const place = PLACES[chart][(i + k) % 2], pic = picture(sig, chart, place, 15.9);
    try {
      const told = [15.9, 16.5].map((z) => { pic.zoomTo(z); const sc = sceneOf(pic, 6.2); return { '2D': marked(pic, sc, by2D(pic, sc)), card: marked(pic, sc, byCard(pic, sc)) }; }), r = 16.5 / 15.9;
      assert.ok(pic.G().deep, 'the deep camera has it');
      for (const by of ['2D', 'card']) {
        const [A, B] = told.map((t) => t[by]), there = lost(A.lines, B.lines, r), back = lost(B.lines, A.lines, 1 / r), at = `${sig}, ${chart} about ${place}, by the ${by === '2D' ? '2D painter' : 'card'}`; looked++;
        assert.ok(there.share < 0.02 && back.share < 0.02, `${at}: of the lines' ${there.n} squares at 15.9 times ${(100 * there.share).toFixed(0)} % are gone at 16.5, and of the ${back.n} there ${(100 * back.share).toFixed(0)} % are new`); seen += there.n;
        for (const [x, y] of A.at) { const X = W / 2 + (x - W / 2) * r, Y = H / 2 + (y - H / 2) * r; if (!(X > 12 && Y > 12 && X < W - 12 && Y < H - 12)) continue; points++; assert.ok(B.at.some((q) => Math.hypot(q[0] - X, q[1] - Y) < 0.6), `${at}: the mark at ${x.toFixed(1)}, ${y.toFixed(1)} is not where it was`); }
      }
    } finally { pic.end(); }
  }
  assert.ok(looked === 48 && seen > 25000 && points > 12, `${looked} looks, ${seen} squares and ${points} points`);
});

test('farther in the two painters lay the same lines, and a corner stands where its mirrors cross', () => {
  let corners = 0;
  for (const [sig, chart] of [['*642', 'disc'], ['*23∞', 'disc'], ['*433', 'klein'], ['*2223', 'uhp'], ['22*22', 'band'], ['o2', 'klein']]) {
    const pic = picture(sig, chart, PLACES[chart][1], 3), spot = [0, 0, 0];
    try {
      // (about the corner nearest the middle, which stays in the window)
      const near = sceneOf(pic, 6.2).sc.cones.filter((c) => c.corner).map((c) => { projectInto(pic.G(), c.p, spot); return [spot[0], spot[1]]; }).sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - H / 2) - Math.hypot(b[0] - W / 2, b[1] - H / 2))[0] || [W / 2, H / 2];
      for (const z of [18, 25, 40, 70, 300]) {
        pic.zoomTo(z, ...near); const sc = sceneOf(pic, 6.2), A = by2D(pic, sc), B = byCard(pic, sc), one = lost(A.lines, B.lines, 1), two = lost(B.lines, A.lines, 1), at = `${sig}, ${chart} at ${z} times (camera ${pic.G().deep.mode})`;
        assert.ok(one.share < 0.02 && two.share < 0.02, `${at}: ${(100 * one.share).toFixed(0)} % of the 2D painter's ${one.n} squares are not the card's, ${(100 * two.share).toFixed(0)} % of the card's ${two.n} not the other's`);
        for (const c of sc.sc.cones) if (c.corner) { projectInto(pic.G(), c.p, spot); const [x, y] = spot; if (!(x > 8 && y > 8 && x < W - 8 && y < H - 8)) continue; corners++; assert.equal(lost(new Set([Math.floor(y) * W + Math.floor(x)]), B.lines, 1).share, 0, `${at}: the corner at ${x.toFixed(1)}, ${y.toFixed(1)} is off its lines`); }
      }
    } finally { pic.end(); }
  }
  assert.ok(corners >= 18, `${corners} corners`);
});

// A mirror that runs from one corner at infinity to another was left out where both of them lay beyond one side of the picture, though it bends into it: half of ∗∞∞∞'s in the band at 1.1 times, nearly all of ∗∞∞∞∞'s in the
// half-plane beside a cusp (seen on the way, on 25 Dec 2026: Hub #570).
test('a mirror from one corner at infinity to another is laid wherever it crosses the picture, by both painters', () => {
  let seen = 0;
  for (const [sig, chart, place, z] of [['*∞∞∞', 'band', [0, 0], 1.1], ['*∞∞∞∞', 'uhp', [0.3, 0.2], 1.5], ['*∞∞∞∞', 'uhp', [0.3, 0.2], 6], ['*∞∞∞', 'disc', [0.3, 0.1], 2], ['*∞∞∞', 'klein', [0.3, 0.1], 2], ['*23∞', 'band', [0.2, -0.5], 1.5]]) {
    const pic = picture(sig, chart, place, z), q = [0, 0, 0], on = new Set();
    try {
      const sc = sceneOf(pic, 6.2), G = pic.G(), at = `${sig}, ${chart} at ${z} times`;
      // (the places of these mirrors in the window, where the next one to that corner is 8 px off and more)
      for (const [a, b, , tips] of sc.sc.segs) {
        if (!tips) continue; const L = Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
        for (let t = 0; t <= L; t += 0.03) {
          const p = a.map((v, c) => (Math.sinh(L - t) * v + Math.sinh(t) * b[c]) / Math.sinh(L)); if (!(p[2] < 60)) continue; projectInto(G, p, q);
          if (q[0] > 4 && q[1] > 4 && q[0] < W - 4 && q[1] < H - 4 && tips.every((X) => 0.5 * (p[2] * X[2] - p[0] * X[0] - p[1] * X[1]) * q[2] > 8)) on.add(Math.floor(q[1]) * W + Math.floor(q[0]));
        }
      }
      for (const [by, got] of [['the 2D painter', by2D(pic, sc)], ['the card', byCard(pic, sc)]]) { const gone = lost(on, got.lines, 1); assert.ok(gone.share < 0.02, `${at}: ${(100 * gone.share).toFixed(0)} % of ${gone.n} squares have none by ${by}`); }
      seen += on.size;
    } finally { pic.end(); }
  }
  assert.ok(seen > 1500, `${seen} squares`);
});

/** Of the mirrors that cross the window, those that the page's own list has not (page-scene-reach.js), over a print with a canvas of its own: { seen, gone }. */
function unlisted(pic, zoom) {
  const none = () => false, { m, disc, chart, uhpAngle } = pic, G = pic.G(), page = { view: { m, chartKind: chart, uhpAngle, patZoom: zoom }, print: { kind: 'jets', size: [], cornerSize: [] }, pane: { collar: null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
  const walk = createPageSceneReach({ page, getDisc: () => disc, both: none, fluidy: () => true, strandy: none, figured: none, marksOn: () => true, isFrieze: none, activeEuclidChart: () => null, fluidHasStructuralOverlay: none, getProtoStats: () => null, printHasMirrors: none })
    .walkOf({ m, disc, preRaw: null, sliding: false, moving: true, allowOnlyLines: false, marksAlone: false, paneOn: false, inLodStill: false, fluid: { hasDomain: () => true }, governor: { tier: 0 }, lodGov: { jsEma: 1, lod: 0, hasDir: false } });
  const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => unproject(G, x, y)).filter(Boolean).map((u) => u.p), q = [0, 0, 0];
  // (by its line's unit normal, where a place of the stretch lies in the window)
  const crossing = (segs) => [...segs].map(([a, b]) => {
    const x = mcross(a, b), l = Math.sqrt(mdot(x, x)), n = x.map((v) => v / l), side = corners.map((p) => Math.sign(mdot(n, p))); if (side.length === 4 && Math.abs(side[0] + side[1] + side[2] + side[3]) === 4) return null;
    const h = Math.hypot(n[0], n[1]), at = (p) => Math.asinh((n[1] * p[0] - n[0] * p[1]) / h), from = Math.max(-8, Math.min(at(a), at(b))), to = Math.min(8, Math.max(at(a), at(b)));
    for (let t = from; t <= to; t += 0.02) { const c = Math.cosh(t) / h, w = Math.sinh(t) / h; projectInto(G, [n[2] * n[0] * c + n[1] * w, n[2] * n[1] * c - n[0] * w, h * h * c], q); if (q[0] > 2 && q[1] > 2 && q[0] < W - 2 && q[1] < H - 2) return n; }
    return null;
  }).filter(Boolean);
  const have = crossing(scene(m, walk.rBase, walk).segs), seen = crossing(scene(m, 6.6, { cache: false }).segs);
  return { seen: seen.length, gone: seen.filter((n) => !have.some((o) => [1, -1].some((k) => o.every((v, i) => Math.abs(k * v - n[i]) < 1e-4 * (1 + Math.abs(n[2])))))).length };
}

// Beside a cusp the page's own list had none of the mirrors that run up it once the window lay past where the tiles' outlines are cut off (test/cusps.test.js), and past 16 times it was so too; in the half-plane and the band
// one of them could be missing whose tile lies far to the side of a window high over the cusp.
test('past 16 times beside a cusp the page lists every mirror that runs up it through the window, in all four charts', () => {
  let all = 0;
  for (const sig of ['*23∞', '22*∞', '333*∞']) for (const chart of Object.keys(PLACES)) {
    const X = scene(makeModel(sig), 4, { cache: false }).tips.map((c) => c.X).sort((a, b) => a[2] - b[2])[0], r = Math.tanh((1.98 - depthIn(X)) / 2) / Math.hypot(X[0], X[1]), pic = picture(sig, chart, [r * X[0], r * X[1]], 12);
    try {
      for (const z of [16.5, 40, 150]) { pic.zoomTo(z, 0.7 * W, 0.4 * H); const { seen, gone } = unlisted(pic, z); all += seen; assert.equal(gone, 0, `${sig}, ${chart} at ${z} times (camera ${pic.G().deep.mode}): ${gone} of the ${seen} mirrors in the window are not in the list`); }
    } finally { pic.end(); }
  }
  assert.ok(all > 60, `${all} mirrors looked for`);
});

// (On ∗288's band one was missing at 15.9 times and came at 16: the straight charts walked an arm's length where the round ones walk 1.8.)
test('and before that, from twice nearer on, the half-plane and the band list every mirror that crosses the window, also where both its ends lie far outside', () => {
  let all = 0;
  for (const sig of ['*288', '*248', '*3333', '*222222']) for (const chart of ['uhp', 'band']) for (const place of [[0.3, 0.35], [0.72, 0.1], [-0.2, 0.55]]) for (const z of [2.2, 3, 5, 15.9]) {
    const pic = picture(sig, chart, place, z); try { const { seen, gone } = unlisted(pic, z); all += seen; assert.equal(gone, 0, `${sig}, ${chart} about ${place} at ${z} times: ${gone} of the ${seen} mirrors in the window are not in the list`); } finally { pic.end(); }
  }
  assert.ok(all > 200, `${all} mirrors looked for`);
});

test('a generator that is lit, and a point\'s name, go on in the picture as the zoom passes 16', async () => {
  const { createTcOverlay } = await import('../src/tc-over.js'), { baseFluidDomain, picToDomMatrix, tcSetRetryMs } = await import('../src/fluid-domain.js'), { tcGenSets, tcGroup } = await import('../src/tc-kernel.js'); tcSetRetryMs(0);
  for (const chart of Object.keys(PLACES)) {
    const pic = picture('*642', chart, chart === 'klein' ? [0.05, 0.02] : [0, 0], 15.9), { m, disc } = pic, said = [];
    try {
      for (const z of [15.9, 16.5, 22]) {
        pic.zoomTo(z);
        // (the lit mirror: the places of its strokes in the window, that the overlay's clip leaves in)
        let row = [], clip = null; const on = new Set(), late = [];
        const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'beginPath' ? () => { row = []; } : k === 'moveTo' || k === 'lineTo' ? (x, y) => { row.push([x, y]); } : k === 'arc' ? (x, y, r) => { clip = null; row = []; void r; } : k === 'clip' ? () => { clip = row.length > 2 ? row : null; } : k === 'stroke' ? () => { squares([row], clip && ((x, y) => !within(clip, x, y)), on); } : noop), set: (t, k, v) => { t[k] = v; return true; } });
        const base = baseFluidDomain(m), grp = tcGroup(base), over = createTcOverlay({ canvas: { getContext: () => ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => disc, picToDom: picToDomMatrix, defer: (fn) => late.push(fn), again() {} });
        over.show(tcGenSets(base).flat().find((g) => g.what.type === 'mirror').M); for (let i = 0; i < 20 && late.length; i++) for (const fn of late.splice(0)) while (fn()); over.frame(1017, null, true);
        const names = by2D(pic, sceneOf(pic, 6.2), true).names.filter(([, x, y]) => x > 0 && y > 0 && x < W && y < H).length; said.push([on.size, names]);
      }
      const [[lines, names], ...past] = said; assert.ok(lines > 60 && names > 0, `${chart}: at 15.9 times ${lines} squares of the lit mirror, and ${names} names`);
      for (const [n, k] of past) assert.ok(n > 40 && k >= names, `${chart}: ${lines} squares of the lit mirror and ${names} names at 15.9 times, ${past.map((p) => p.join(' and ')).join(', then ')} at 16.5 and 22`);
    } finally { pic.end(); }
  }
});

test('laid over the folding painter\'s picture by and by the marks have so much of their ink as that says, and their own size: the lines, the points, their arrows, and the dots and arcs at the cusps', () => {
  let most = 0;
  for (const [sig, z] of [['*642', 1.3], ['o2', 1.3], ['*23∞', 1.6]]) {
    const pic = picture(sig, 'disc', [0, 0], z);
    try {
      const sc = sceneOf(pic, 5), all = byCard(pic, sc), some = byCard(pic, sc, 0.3), kinds = { line: 0, point: 0, arrow: 0, arc: 0 };
      assert.ok(all.records.length > 3 && all.dots.length > 3 && all.records.length === some.records.length && all.dots.length === some.dots.length, `${sig}: ${all.records.length} lines and ${all.dots.length} marks`);
      // (of a line's record the ink is the numbers from the ninth on, of a mark's from the fifth, and the last of its four is how strong it is; a mark says at its thirteenth what it is)
      for (const [name, at, A, B] of [['line', 8, all.records, some.records], ['mark', 4, all.dots, some.dots]]) for (const [i, a] of A.entries()) {
        const b = B[i], kind = name === 'line' ? 'line' : a[12] === -1 ? 'arrow' : a[12] === -2 ? 'arc' : 'point'; kinds[kind]++;
        for (let k = 0; k < a.length; k++) assert.ok(Math.abs(b[k] - (k === at + 3 ? 0.3 : 1) * a[k]) < 1e-5 * (1 + Math.abs(a[k])), `${sig}, ${kind} ${i}: its number ${k} is ${b[k]} where three tenths are laid, ${a[k]} where all is`);
      }
      most += Object.values(kinds).filter(Boolean).length; assert.ok(kinds.line && kinds.point, `${sig}: ${JSON.stringify(kinds)}`);
    } finally { pic.end(); }
  }
  assert.ok(most >= 8, `${most} kinds of marks`);
});
