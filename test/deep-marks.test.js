// The marks of a hyperbolic picture past 16 times, where it has a camera of its own (src/hyp-deep-zoom.js): the mirrors, the cut lines, their dashes and arrows, and the points, as each of the two painters
// lays them, src/disc-paint-2d.js and src/chain-gl-lines.js. Until Fri 25 Dec 2026 none of the lines was there: they went at one stroke as the zoom passed 16, and the points' marks stood off where they had crossed.
// Here the page's own camera goes through the seam with a surface, and what the painters are told is laid on squared paper.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl, listener } from './_glsl-lines.js';
import { createDisc } from '../src/disc.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createPageCamera } from '../src/page-camera.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { CONE_FLOATS, LINE_FLOATS, setFadeZUniform } from '../src/chain-gl-insts.js';
import { CONE_FS, LINE_FS, LINE_VS } from '../src/chain-gl-shaders.js';
import { defaultUhpAngle, projectInto, unproject, unprojectNearRim } from '../src/chart.js';
import { figuresFor, framesOf, sizesFor } from '../src/commas.js';
import { I3, ORIGIN, apply, fromDisc, inv, mcross, mdot, mul, rot, toOrigin, tx } from '../src/hyp.js';
import { bindDeepUniforms, deepMiddle } from '../src/hyp-deep-zoom.js';
import { cornerRadius, hypArrowSpec, hypBasePx, hypDashSpec, hypLineArrowPlacements, hypLinePhase, hypLineScreenRuns, lineRoom, markMost, markUnits, plateInk, traceHypDashedLine } from '../src/marks.js';
import { depthIn, featuresOf, makeModel, settle, shift } from '../src/model.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { rims, scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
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
  let heard = null;   // (what the disc's own draw lays: drawn, below)
  const m = makeModel(sig), quiet = () => new Proxy({}, { get: (_, k) => (heard ? heard[k] : noop), set: (_, k, v) => { if (heard) heard[k] = v; return true; } }), canvas = () => fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  const page = swapGlobals({ document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, Path2D: Path });
  const disc = createDisc(canvas()), none = quiet(), uhpAngle = chart === 'uhp' ? defaultUhpAngle(m) : 0, round = chart === 'disc' || chart === 'klein';
  disc.kind = 'H'; disc.setChart(chart, uhpAngle);
  if (!round) { shift(m, toOrigin(fromDisc(kx, ky))); settle(m); }
  disc.setZoom(z); if (round) disc.setViewOffset(-kx * z, ky * z);
  const view = { m, chartKind: chart, patZoom: z, patLogZoom: Math.log(z), uhpAngle, home: ORIGIN.slice(), gone: I3.slice(), trip: 0, moves: 0, movedAt: 0, bandDepth: 0 };
  const camera = createPageCamera({
    page: { view, hand: { inTick: false, glide: null }, choice: { pv: null }, pane: {} },
    ask: { activeSphereChart: noop, activeEuclidChart: noop, lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => Infinity, clampPatZoom: (v) => Math.max(0.35, v) },
    parts: { disc, fluid: none, url: none, cuts: none, play: { getPlay: () => null, ride: noop, reframe: noop }, layout: { shown2: () => true }, print: { lent: () => false }, charts: { bandNow: () => 0, bandBack: () => null }, pane: { pane: none, settleAll: () => settle(m), panePush: noop }, meters: { governor: none }, loop: { camAcc: none, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: noop, torusPrint: {} }, openHand: none, aim: { railUhp: (a, b) => b, aimedDisc: () => null, railAlong: () => null, aims: () => false, aim: {}, aimKept: noop, aimNow: noop } },
  });
  const zoomTo = (to, x = W / 2, y = H / 2) => { while (Math.abs(Math.log(to) - view.patLogZoom) > 1e-9) { const by = Math.max(-0.4, Math.min(0.4, Math.log(to) - view.patLogZoom)); camera.zoomPattern(Math.exp(by), x, y, by); } };
  return { m, disc, chart, uhpAngle, zoomTo, G: () => disc.hypGeom(), hear: (ctx) => { heard = ctx; }, end: () => page.restore() };
}
/** All that stands within `far` of the middle, by the surface's features, and how its marks are told. */
function sceneOf({ m }, far) {
  const feats = featuresOf(m), frames = framesOf(m, feats.map(() => 0)), corners = mirrorCorners(m), n = feats.length + corners.length, sc = sceneByFeature(scene(m, far, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), frames);
  return { sc, n, feats, orders: ordersWith(feats, corners), unit: markUnits(sc.cones, n, true), frames: frames.concat(corners.map(() => I3)) };
}
/** A canvas's context that keeps what is laid: the squares of the lines, their places row by row, the middle of every small shape that is filled, how many larger ones there are, and the names, each with its ink and its plate's. */
function recorder() {
  const lines = new Set(), rows = [], points = [], large = [], names = [], stack = []; let path = new Path(), clip = null, st = { globalAlpha: 1, lineWidth: 1, strokeStyle: '', fillStyle: '' };
  const out = (x, y) => !!clip && clip.some((rows) => !rows.some((r) => within(r, x, y))), own = {
    save() { stack.push([{ ...st }, clip]); }, restore() { [st, clip] = stack.pop(); }, beginPath() { path = new Path(); }, clip() { clip = (clip || []).concat([path.rows]); },
    // (a mirror, a cut and an arrow are strokes a px wide and more; the rim itself is no mark)
    stroke(p) { if (st.strokeStyle !== '#5d6b68' && st.globalAlpha > 0.2) { squares((p || path).rows, out, lines); rows.push(...(p || path).rows); } },
    fill(p) { for (const r of (p || path).rows) { const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2; if (Math.max(...xs) - Math.min(...xs) >= 60) large.push(r); else if (!out(x, y)) points.push([x, y]); } },
    createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }), measureText: (t) => ({ width: 7 * t.length }), roundRect() { own.plate = st.fillStyle; }, fillText(t, x, y) { names.push([t, x, y, st.fillStyle, own.plate]); },
  };
  for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'quadraticCurveTo', 'rect']) own[k] = (...a) => path[k](...a);
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k] : k in st ? st[k] : noop), set: (t, k, v) => { st[k] = v; return true; } });
  return { ctx, lines, rows, points, large, names };
}
/** The lines and the points as the 2D painter lays them over a print with a canvas of its own. */
function by2D(pic, { sc, n, orders, unit, frames, feats }, named = false) {
  const { m, disc, chart, uhpAngle } = pic, G = pic.G(), got = recorder(), { ctx } = got, byF = Array.from({ length: n }, () => []); for (const c of sc.cones) byF[c.f].push(c);
  const o = { kind: 'H', model: m, scene: sc, orders, commas: { polys: [], frames, size: [] }, markUnit: unit, mark: null, names: named ? feats.map((x) => x.name) : null, colors: Array(n).fill('#ffffff'), collar: [], rest: true, preview: null }, straight = chart === 'uhp' || chart === 'band';
  const p = {
    o, G, W, H, cx: disc.cx(), cy: disc.cy(), Rpx: disc.Rpx(), scaleE: 1, zoom: disc.zoom, chart, uhpAngle, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', isRadial: false, isDisc: chart === 'disc' && !G.deep, chartScale: straight ? G.S : disc.Rpx(), baseS: G.SBase, baseR: G.RpxBase,
    collarWmax: 9, dark: true, ground: '#000', ink: '#e8e8ee', edge: '#000', isFluid: true, over: false, marksOff: false, lod: 0, fastLod: false, sc, n, byF, collarByF: null, selC: new Set(), selK: new Set(), RIB: 0.075, conesShown: sc.cones, linesShown: sc.lines, segsShown: sc.segs, glidesShown: null,
    idealShown: sc.ideal, funnels: sc.funnels?.length ? sc.funnels : null, showRungs: false, usedGL: false, isDomainGL: false, glWeave: false, glCommas: false, glDrewCones: false, glDrewLines: false, glDrewSegs: false, hasRingOrder: false, commaStats: {}, markStats: { n: {}, big: {}, dots: 0 },
    tags: { list: [], fresh: true, force: true, picked: false, carried: 0 },
  };
  const painter = createDiscPaint2D(); painter.paintOverlay(ctx, p, painter.paintPattern(ctx, p));
  return got;
}
/** … and as the page's own draw has them laid (src/disc.js), a flow under them, or with `more` a print of the 2D painter's own. */
function drawn(pic, { sc, n, orders, unit, frames, feats }, more = {}) {
  const got = recorder(); pic.hear(got.ctx);
  pic.disc.draw({ kind: 'H', chart: pic.chart, uhpAngle: pic.uhpAngle, model: pic.m, scene: sc, colors: Array(n).fill('#ffffff'), collar: [], orders, commas: { polys: [], frames, size: [] }, markUnit: unit, names: feats.map((x) => x.name), fluid: true, rest: true, marks: true, theme: 'dark', ...more });
  pic.hear(null); return got;
}
/** … and as the card's painter is handed them, its records laid by the shader's own arithmetic (src/chain-gl-shaders.js, LINE_VS). */
function byCard(pic, { sc, n, orders, unit, frames }, laid = 1) {
  const { m, disc } = pic, G = pic.G(), held = {}, records = [], points = [], dots = []; let bound = null;
  const gl = new Proxy({}, { get: (t, k) => (k === 'ARRAY_BUFFER' ? 1 : k === 'bindBuffer' ? (_, b) => { bound = b; } : k === 'bufferSubData' ? (_, off, d) => { held[bound] = Float32Array.from(d); } : k === 'useProgram' ? (p) => { t.prog = p; } : k === 'drawArraysInstanced' ? (mode, first, verts, count) => {
    for (let i = 0; i < count; i++) { if (t.prog === 'line') records.push(Array.from(held.line.subarray(i * LINE_FLOATS, (i + 1) * LINE_FLOATS))); else if (t.prog === 'cone') { points.push(Array.from(held.cone.subarray(i * CONE_FLOATS, i * CONE_FLOATS + 2))); dots.push(Array.from(held.cone.subarray(i * CONE_FLOATS, (i + 1) * CONE_FLOATS))); } } } : noop), set: (t, k, v) => { t[k] = v; return true; } });
  const prog = (name) => ({ prog: name, u: {} }), room = (key, floats) => function ensure(k) { if (this[key].length < k * floats) { const b = new Float32Array(2 * k * floats); b.set(this[key]); this[key] = b; } };
  renderSceneContent({ gl, _frame: {}, _rimByF: [], _sceneRes: {}, lineP: prog('line'), coneP: prog('cone'), groundP: prog('ground'), lineVbo: 'line', coneVbo: 'cone', lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0, 0], _pB: [0, 0, 0], _p3: [0, 0, 0], setChartUniforms: noop, sheets: { ground: () => null }, ensureLineCap: room('lineBuf', LINE_FLOATS), ensureConeCap: room('coneBuf', CONE_FLOATS) },
    { W, H, targetW: W, targetH: H, fboDpr: 1, G, isEuclid: false, sharpLinear: false, ground: '#000000', edge: '#0c1211', ink: '#e8e8ee', dark: true, ribbon: 0.075, collar: [], byF: [], colors: Array(n).fill('#ffffff'), selC: new Set(), selK: new Set(), n, cones: sc.cones, mark: null, mirrorInk: null, funnels: sc.funnels, orders, frames, markUnit: unit, lines: sc.lines, segs: sc.segs, glides: null, scene: sc, model: m, view: m.st.view, zoom: disc.zoom, scaleE: 1, sceneR: 0, drawCones: true, drawLines: true, useCull: true, drawGround: false, laid }, true);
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
/** What a program of the card's painter is told of the picture's chart: { G, told }, its uniforms by their names. to: how far out the picture's list goes; room: how wide a line is at the most on the surface (marks.js, lineRoom), or as wide as its pen everywhere. */
function toldOf(pic, source, to, room = 1e6) {
  const G = pic.G(), { gl, told } = listener(source); bindDeepUniforms(gl, { uDeepAxis: 'uDeepAxis', uDeepRim: 'uDeepRim' }, G); setFadeZUniform(gl, 'uFadeZ', false, G, to);
  return { G, told: Object.assign(told, { uChart: G.chartId, uCenter: [G.cx, G.cy], uRpx: G.deep ? 1 : G.Rpx, uDpr: 1, uSize: [W, H], uLineRoom: room, uUhp: [G.y0 ?? 0, G.S ?? 1, G.cosA ?? 1, G.sinA ?? 0] }) };
}
/** How strong the lines of these records are together at a place of the picture, each laid over the others, by the very text of the card's shader (run by _glsl-lines.js) */
function inkAt(pic, records, to = 6.6, room = 1e6) {
  const { G, told } = toldOf(pic, LINE_VS + LINE_FS, to, room); told.uArcStrip = +(G.chartId !== 2); told.aCorner = [0, 0];
  const corner = glsl(LINE_VS, told), pixel = glsl(LINE_FS, told), fours = (r, k) => r.slice(4 * k, 4 * k + 4);
  const runs = records.map((r) => { Object.assign(told, { aP0: fours(r, 0), aEndA: fours(r, 1), aColor: fours(r, 2), aDash: fours(r, 3), aTip0: fours(r, 4), aTip1: fours(r, 5), aTipLeast: r.slice(24, 26) }); return { r, told: corner('main') }; });
  // (a line 4 px off has no ink there; by Klein's rim the px of a unit that is told is the mean of two)
  const q = [0, 0, 0], near = ({ r: [a, b, c] }, p) => { const [n0, n1] = G.deep || G.chartId !== 1 && G.chartId !== 4 ? [a, b] : G.chartId === 1 ? [G.cosA * a + G.sinA * b, -G.sinA * a + G.cosA * b] : [b, -a]; return Math.abs(Math.asinh(n0 * p[0] + n1 * p[1] - c * p[2])) * q[2] < (G.chartId === 2 ? 25 : 4); };
  return (x, y) => {
    const u = unproject(G, x, y); if (!u) return 0; projectInto(G, u.p, q); let bare = 1;
    for (const l of runs) { if (!near(l, u.p)) continue; Object.assign(told, l.told, { vCssPos: [x, y], vUv: [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx] }); const got = pixel('main'); if (got) bare *= 1 - got.o[3]; }
    return 1 - bare;
  };
}
/** … and how strong each of these marks is in its own middle, by the card's own shader for them: { x, y, ink }. */
function dotInks(pic, dots, to = 6.6) {
  const { told } = toldOf(pic, CONE_FS, to), pixel = glsl(CONE_FS, told); told.uClipRim = 0;
  return dots.map((d) => { Object.assign(told, { vLocalPx: [0, 0], vCssPos: [d[0], d[1]], vRad: d[2], vStrokeW: d[3], vFill: d.slice(4, 8), vStroke: d.slice(8, 12), vShape: d.slice(12, 14) }); return { x: d[0], y: d[1], ink: pixel('main')?.o[3] ?? 0 }; });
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

// (The page tells the 2D painter which short ways it may take. With the plain disc's among them a corner's mark stood 90 px off its mirrors.)
test('past 16 times the page\'s own draw has the points where the camera has them, in all four charts', () => {
  let points = 0;
  for (const chart of Object.keys(PLACES)) {
    const pic = picture('3333', chart, PLACES[chart][1], 3), q = [0, 0, 0];
    try {
      // (about the point nearest the middle, which stays in the window)
      const near = sceneOf(pic, 6.2).sc.cones.map((c) => { projectInto(pic.G(), c.p, q); return [q[0], q[1]]; }).sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - H / 2) - Math.hypot(b[0] - W / 2, b[1] - H / 2))[0];
      for (const z of [15.9, 16.5]) {
        pic.zoomTo(z, ...near); const sc = sceneOf(pic, 6.2);
        const at = sc.sc.cones.map((c) => { projectInto(pic.G(), c.p, q); return [q[0], q[1]]; }).filter(([x, y]) => x > 8 && y > 8 && x < W - 8 && y < H - 8);
        // (the middle of a triangle's own box lies up to a quarter of its radius beside its place)
        for (const [x, y] of at) { points++; assert.ok(drawn(pic, sc).points.some((o) => Math.hypot(o[0] - x, o[1] - y) < 0.3 * cornerRadius(3, markMost(W, H))), `${chart} at ${z} times: the mark at ${x.toFixed(1)}, ${y.toFixed(1)} is not there`); }
      }
    } finally { pic.end(); }
  }
  assert.ok(points >= 8, `${points} points`);
});

/** What the 2D painter lays of a print, with none of the marks: how its shapes and lines run in the window (their squares), in what order they come: 'fill' or 'line', on what ground, and how many places they have, in the window and out of it. */
function printed(pic, kind, more = {}) {
  const reach = Math.min(6.2, pic.disc.radius() + 1.2), of = sceneOf(pic, reach), { m } = pic, feats = of.feats, n = of.n, blank = (l) => Array.from({ length: n }, (_, i) => l[i] ?? null), none = feats.map(() => 0);
  const figures = kind === 'drops' ? figuresFor(m, sizesFor(m, 'drops'), 'drops') : null, made = figures ? null : kind === 'chain' ? rims(m, Object.fromEntries(feats.map((f) => [f.key, 0]))) : printOf(m, {}, kind), collar = figures ? [] : Array.isArray(made) ? made : blank(feats.map((f) => made[f.key]));
  let ground = null, places = 0; const order = [], edges = new Set(), got = recorder(), keep = (name) => (p) => { if (!p) { ground ??= got.ctx.fillStyle; return; } order.push(name); places += p.rows.reduce((s, r) => s + r.length, 0); squares(p.rows, null, edges); }, ctx = new Proxy(got.ctx, { get: (t, k) => (k === 'fill' ? keep('fill') : k === 'stroke' ? keep('line') : t[k]) });
  pic.hear(ctx); try {
    pic.disc.draw({ kind: 'H', chart: pic.chart, uhpAngle: pic.uhpAngle, model: m, scene: { ...of.sc, tiles: scene(m, reach, { cache: false }).tiles }, colors: Array(Math.max(n, collar.length)).fill('#0072b2'), collar, orders: of.orders, markUnit: of.unit, names: Array(n).fill(''), rest: true, fluid: false, marks: false, theme: 'dark',
      commas: figures ? { polys: blank(figures.polys), frames: of.frames, size: blank(sizesFor(m, 'drops')).map((v) => v ?? 0), under: null } : { polys: [], frames: of.frames, size: [] }, ...more });
  } finally { pic.hear(null); }
  return { order, edges, ground, places };
}

// (A page without WebGL has its prints from this painter, and one whose card is still making its programs has them from it for a moment. By the charts' own formulas they stood elsewhere past 16 times, and so were left out there:
// from Fri 25 to Sat 26 Dec 2026 such a page had the ground and the marks alone. And of the hundreds of tiles that the camera's list has by the rim those alone are laid that may come into the window.)
test('past 16 times a print goes on where it was by the 2D painter too, in all four charts, from the one camera into the other, and farther in', () => {
  let looks = 0, seen = 0, most = 0; const cameras = new Set();
  for (const [i, chart] of Object.keys(PLACES).entries()) for (const [k, kind] of ['pebbles', 'quotient', 'chain', 'drops'].entries()) {
    const pic = picture(['3333', '*642', '2223', '22*2'][(i + k) % 4], chart, PLACES[chart][(i + k) % 2], 12);
    try {
      for (const [z, on] of [[15.9, 16.5], [30, 31], [64, 66]]) {
        const [A, B] = [z, on].map((to) => { pic.zoomTo(to); const { edges, places } = printed(pic, kind); if (to > 16) most = Math.max(most, places); return edges; }), r = on / z, there = lost(A, B, r), back = lost(B, A, 1 / r), at = `${pic.m.st.key ?? ''} ${kind}, ${chart} from ${z} to ${on} times (camera ${pic.G().deep.mode})`; looks++; seen += there.n; cameras.add(pic.G().deep.mode);
        assert.ok(there.share < 0.02 && back.share < 0.02, `${at}: of the ${there.n} squares that its edges go over ${(100 * there.share).toFixed(0)} % are gone, and of the ${back.n} there ${(100 * back.share).toFixed(0)} % are new`);
      }
    } finally { pic.end(); }
  }
  assert.ok(looks === 48 && seen > 20000 && cameras.size === 4, `${looks} looks, ${seen} squares, cameras ${[...cameras]}`);
  assert.ok(most < 30000, `${most} places are laid for one picture`);
});

// (With the rim in the window the ball round it holds the whole of the camera's list, and every tile of that was laid: up to 3.2 million places for one picture where a fifth of them comes in. The reader of that mend, Sat 26 Dec 2026)
test('with the rim in the window too the 2D painter lays past 16 times what comes in, where it was, and leaves out what lies beside it', () => {
  let seen = 0; const said = [];
  for (const [sig, kind, chart, kx, ky] of [['3333', 'quotient', 'disc', 0.95, 0.25], ['oo', 'quotient', 'klein', -0.9, 0.38], ['*237', 'pebbles', 'klein', 0.6, -0.77], ['2223', 'chain', 'disc', -0.52, -0.84], ['*642', 'quotient', 'uhp', 0.6, -0.78], ['*642', 'pebbles', 'band', 0.6, -0.78],
    // (and the rim along the lower edge of the window, which has it whole)
    ['*237', 'pebbles', 'disc', 0, -0.94], ['*237', 'quotient', 'klein', 0, -0.94]]) {
    const pic = picture(sig, chart, [kx, ky], 12), round = chart === 'disc' || chart === 'klein', r = 16.5 / 15.9;
    try {
      const [A, B] = [15.9, 16.5].map((z) => {
        pic.zoomTo(z); const got = printed(pic, kind), R = (pic.disc.Rpx() / pic.disc.zoom) * z, C = [W / 2 - kx * R, H / 2 + ky * R];
        // (by the rim itself the lists of the two cameras end elsewhere)
        return { ...got, edges: round ? new Set([...got.edges].filter((i) => R - Math.hypot((i % W) + 0.5 - C[0], Math.floor(i / W) + 0.5 - C[1]) > 30)) : got.edges, all: got.edges };
      }), there = lost(A.edges, B.all, r), back = lost(B.edges, A.all, 1 / r), at = `${sig} ${kind}, ${chart} (camera ${pic.G().deep.mode})`; seen += there.n; said.push([B.places, at]);
      assert.ok(there.share < 0.02 && back.share < 0.02, `${at}: of the ${there.n} squares that its edges go over at 15.9 times ${(100 * there.share).toFixed(0)} % are gone at 16.5, and of the ${back.n} there ${(100 * back.share).toFixed(0)} % are new`);
    } finally { pic.end(); }
  }
  assert.ok(seen > 15000, `${seen} squares`);
  for (const [n, at] of said) assert.ok(n < 6e5, `${at}: ${n} places are laid for one picture`);
});

// (Far in a zoom a ribbon is many windows wide, and the line that it is drawn along lies outside of them all. And a band of the Weave is told by the plain charts' formulas alone: past 16 times it is the card's)
test('past 16 times the 2D painter lays a ribbon that comes in by its width alone, and none of a weave', () => {
  const pic = picture('3333', 'disc', [0.1, 0.05], 12), ribbon = Object.assign([-0.01, 0.01].map((v) => [Math.sinh(v), 0, Math.cosh(v)]), { open: true, rib: 0.2 });
  try {
    for (const z of [12, 40, 300]) {
      pic.zoomTo(z); const of = sceneOf(pic, 3), [p, a, b] = [[W / 2, H / 2], [100, 250], [540, 300]].map(([x, y]) => unproject(pic.G(), x, y).p), n = mcross(a, b), l = Math.sqrt(mdot(n, n));
      // (a band through the picture, and what is laid of it beside the picture without)
      const weave = [{ color: '#ffffff', lines: [{ n: n.map((v) => v / l), half: 0.02 }] }], [bare, woven] = [{}, { weave }].map((more) => { const { large, points } = drawn(pic, of, { fluid: false, marks: false, ...more }); return large.length + points.length; });
      assert.equal(woven > bare, z < 16, `${z} times: ${woven - bare} shapes of a band`); if (z < 16) continue;
      /** The strokes of one short ribbon, 0.2 to either side of its line, that lies `far` from the middle of the picture. */
      const laid = (far) => { const T = mul(inv(toOrigin(p)), mul(rot(1), tx(far))); return drawn(pic, { ...of, n: 1, sc: { ...of.sc, cones: [{ f: 0, T, p: apply(T, ORIGIN) }], rims: [], lines: [], segs: [], corners: [] } }, { fluid: false, marks: false, names: [''], collar: [Object.assign([ribbon], { strands: true })] }).rows.length; };
      assert.ok(laid(0.15) > 0, `${z} times: a ribbon whose line is 0.15 off is over the picture`); assert.equal(laid(0.9), 0, `${z} times: one that is 0.9 off is not`);
    }
  } finally { pic.end(); }
});

test('where a print has two tones of its own, the names over it keep the features\' colours on the page\'s own plate', () => {
  // (about one of the surface's points, on both sides of 16 times)
  const [q0, q1, q2] = scene(makeModel('3333'), 3, { cache: false }).cones.sort((a, b) => a.p[2] - b.p[2])[0].p, place = [q0 / (1 + q2), q1 / (1 + q2)];
  for (const z of [3, 20]) {
    const pic = picture('3333', 'disc', place, 3);
    try {
      pic.zoomTo(z); const sc = sceneOf(pic, 6.2), names = (more) => [...new Set(drawn(pic, sc, { fluid: false, marks: false, dark: false, colors: Array(sc.n).fill('#4fa397'), ground: '#9ad5cc', ...more }).names.map(([, , , ink, plate]) => `${ink} on ${plate}`))];
      assert.deepEqual(names({ nameLook: { dark: true, colors: Array(sc.n).fill('#e69f00') } }), [`#e69f00 on ${plateInk(true)}`], `${z} times`); assert.deepEqual(names({}), [`#4fa397 on ${plateInk(false)}`], `${z} times, with no look of their own`);
    } finally { pic.end(); }
  }
});

test('a print is laid on the ground that the page gives with it, and on the page\'s own where it gives none', () => {
  for (const z of [3, 20]) { const pic = picture('3333', 'disc', [0, 0], z > 16 ? 12 : z); try { pic.zoomTo(z); assert.deepEqual([{ ground: '#9ad5cc' }, {}].map((more) => printed(pic, 'drops', { dark: true, ...more }).ground), ['#9ad5cc', '#000000'], `${z} times`); } finally { pic.end(); } }
});

// The colours of a print come in the order of its copies, and each colour's shapes were laid right before its own lines: with the middle of the picture in a mirrored tile of ∗642 the light tiles lay over half of every line. On 26 of 54
// looks at 2 times, on a page without WebGL. (Found Sat 26 Dec 2026, Hub #570, as it showed past 16 times, where the tile that is listed first is another.)
test('the 2D painter lays a print\'s lines over the tiles on both their sides, whichever tile the picture\'s middle stands in', () => {
  const first = new Set();
  for (const [sig, chart] of [['*642', 'disc'], ['*237', 'klein'], ['22*2', 'uhp'], ['*642', 'band'], ['23∞', 'disc'], ['4*3', 'disc']]) for (const place of [[0, 0], [0.1, 0.05], [-0.2, 0.1], [0.3, 0.3], [-0.4, -0.2]]) for (const z of [2, 17]) {
    const pic = picture(sig, chart, [0, 0], 1);
    try {
      shift(pic.m, toOrigin(fromDisc(...place))); settle(pic.m); pic.zoomTo(z); const { order } = printed(pic, 'quotient'), [tile] = scene(pic.m, 1, { cache: false }).tiles; if (tile.M) first.add(tile.M[0] * tile.M[4] - tile.M[1] * tile.M[3] < 0);
      assert.ok(order.includes('fill') && order.includes('line') && order.lastIndexOf('fill') < order.indexOf('line'), `${sig}, ${chart} at ${z} times about ${place}: ${order.join(' ').replace(/\b(\w+)( \1\b)+/g, '$1s')}`);
    } finally { pic.end(); }
  }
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
  // (and of the half-plane, whose walk had to go as far, on the surfaces with the longest sides: both the mirrors in the window were missing)
  for (const [sig, place, z] of [['*2266', [0.5, -0.4], 5], ['*2266', [-0.6, -0.3], 9]]) { const pic = picture(sig, 'uhp', place, z); try { const { seen, gone } = unlisted(pic, z); assert.ok(seen > 1 && gone === 0, `${sig}, the half-plane about ${place} at ${z} times: ${gone} of the ${seen} mirrors in the window are not in the list`); } finally { pic.end(); } }
  assert.ok(all > 200, `${all} mirrors looked for`);
});

/** Lines through two places of the window each, as a hand zooms about `spot`: what `look` says of each at those zooms, and that place. (The surface stands elsewhere before the camera from one zoom to the next: a line is told by its places) */
function throughLines(chart, spot, zooms, look, count = 120) {
  const pic = picture('3333', chart, [0, 0], 1); let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, at = spot(pic.G()), two = Array.from({ length: count }, () => [0, 1].map(() => [20 + rnd() * (W - 40), 20 + rnd() * (H - 40)]));
  try {
    return zooms.map((z) => {
      pic.zoomTo(z, ...at); const G = pic.G(), r = z / zooms[0], flags = { W, H, cx: pic.disc.cx(), cy: pic.disc.cy(), Rpx: pic.disc.Rpx(), isUhp: chart === 'uhp', isKlein: chart === 'klein', isBand: chart === 'band' };
      return two.map((places) => { const [p, q] = places.map(([x, y]) => unproject(G, at[0] + (x - at[0]) * r, at[1] + (y - at[1]) * r)?.p); if (!p || !q) return null; const n = mcross(p, q), l = Math.sqrt(mdot(n, n)), unit = n.map((v) => v / l); return look(G, flags, unit, hypLinePhase(unit, p, 0).s0, z); });
    }).concat([at]);
  } finally { pic.end(); }
}
/** How far a place of the picture lies from the line with that unit normal, px. */
const besideLine = (G, n, x, y) => { const u = unproject(G, x, y), at = [0, 0, 0]; if (!u) return 0; projectInto(G, u.p, at); return Math.abs(Math.asinh(n[0] * u.p[0] + n[1] * u.p[1] - n[2] * u.p[2])) * at[2]; };

// (By Klein's rim a unit has one length toward it and another along it: told by their mean, arrows of 5 px stood there past 16 times where below there were specks)
test('past 16 times a line\'s arrows have the places and the sizes that they had below, by the rim too', () => {
  let all = 0, going = 0;
  for (const [chart, spot] of [['disc', (G) => [G.cx + 0.995 * G.Rpx, G.cy]], ['klein', (G) => [G.cx + 0.99 * G.Rpx, G.cy]], ['klein', (G) => [G.cx + 0.7 * G.Rpx, G.cy - 0.7 * G.Rpx]], ['uhp', (G) => [W / 2, G.y0 - 3]], ['band', (G) => [W / 2, G.y0 - 3]]]) {
    const [below, past, at] = throughLines(chart, spot, [15.9, 16.5], (G, flags, n, s0) => hypLineArrowPlacements(G, flags, n, 1, hypArrowSpec(hypBasePx(G), 0, 85), s0, { size: 6.2 })), r = 16.5 / 15.9; let looked = 0, gone = 0;
    below.forEach((a, i) => { for (const [from, to, k] of [[a, past[i], r], [past[i], a, 1 / r]]) for (const o of from || []) {
      const x = at[0] + (o.x - at[0]) * k, y = at[1] + (o.y - at[1]) * k; if (!(o.size > 2 && x > 8 && y > 8 && x < W - 8 && y < H - 8)) continue; looked++; if (o.size < 6) going++;
      const there = (to || []).find((c) => Math.hypot(c.x - x, c.y - y) < 1); if (!there) gone++; else assert.ok(Math.abs(there.size - o.size) < 0.9, `${chart}: the arrow at ${o.x.toFixed(0)}, ${o.y.toFixed(0)} is ${o.size.toFixed(1)} px on one side of 16 times and ${there.size.toFixed(1)} on the other`);
    } });
    all += looked; assert.ok(looked > 100 && gone < 0.02 * looked, `${chart}: ${gone} of ${looked} arrows are on one side alone`);
  }
  assert.ok(all > 1000 && going > 60, `${all} arrows, ${going} of them on their way out`);
});

// (One dash may be as long as the picture there, and a line all but straight. Two chords stood half a px and more off their line; and of a line that is told by two places, both out of the window, no run was left to stand an arrow on)
test('past 16 times a dash is as round as its line however long it is, and the places along a line stand no farther apart than 14 px', () => {
  let rows = 0, straight = 0;
  for (const [chart, spot] of [['disc', (G) => [G.cx + 0.95 * G.Rpx, G.cy]], ['klein', (G) => [G.cx + 0.9 * G.Rpx, G.cy]], ['uhp', (G) => [W / 2, G.y0 - 40]], ['band', (G) => [W / 2, G.y0 - 40]]]) for (const z of [20, 100, 400]) throughLines(chart, spot, [z], (G, flags, n, s0) => {
    const dashes = new Path(), solid = new Path(), at = `${chart} at ${z} times (camera ${G.deep.mode})`, inside = (x, y) => x > 0 && y > 0 && x < W && y < H; traceHypDashedLine(dashes, solid, G, flags, n, hypDashSpec(hypBasePx(G), 0, false), s0);
    for (const row of [...dashes.rows, ...solid.rows]) { rows++; for (let i = 1; i < row.length; i++) { const x = (row[i - 1][0] + row[i][0]) / 2, y = (row[i - 1][1] + row[i][1]) / 2; if (inside(x, y)) assert.ok(besideLine(G, n, x, y) < 0.15, `${at}: a dash is ${besideLine(G, n, x, y).toFixed(2)} px off its line at ${x.toFixed(0)}, ${y.toFixed(0)}`); } }
    const runs = hypLineScreenRuns(G, W, H, flags.cx, flags.cy, flags.Rpx, flags.isUhp, flags.isKlein, n, 1); assert.ok(runs.length > 0, `${at}: a line through the window has no run there`); if (G.deep.mode > 1) straight++;
    for (const run of runs) for (let i = 1; i < run.length; i++) assert.ok(Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]) < 14.01, `${at}: ${Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]).toFixed(0)} px from one place to the next`);
  }, 40);
  assert.ok(rows > 1000 && straight > 100, `${rows} dashes and ${straight} lines`);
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

// (It is the copy nearest the middle of the chart that is lit below 16 times, and past them the one in the middle of the window. From the one to the other it leapt to another mirror of the picture as the zoom passed 16, half of the times on ∗642)
test('what is lit stays lit on its own copy as a hand zooms in past 16 times and out again', async () => {
  const { createTcOverlay, OWN } = await import('../src/tc-over.js'), { baseFluidDomain, picToDomMatrix, tcSetRetryMs } = await import('../src/fluid-domain.js'), { tcGenSets, tcGroup } = await import('../src/tc-kernel.js'); tcSetRetryMs(0);
  let looks = 0, seen = 0, gone = 0;
  for (const [chart, place, sig] of [['disc', [0, 0]], ['disc', [0.42, 0.2]], ['disc', [-0.3, 0.12]], ['klein', [0.05, 0.02]], ['klein', [0.5, 0.25]], ['uhp', [0.3, 0.35]], ['band', [0.3, 0.35]], ...Object.keys(PLACES).map((c) => [c, [0.3, 0.2], '*237'])].map((l) => [...l, '*642'])) for (const g of [0, 1, 2]) {
    const pic = picture(sig, chart, place, 15.2), { m, disc } = pic, late = [];
    try {
      // (its own stroke is the one over the dark one that is wider; the arrowheads and the ghosts of what moves have others)
      let row = [], clip = null, on = new Set(), under = 0;
      const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'clearRect' ? () => { on = new Set(); } : k === 'beginPath' ? () => { row = []; } : k === 'moveTo' || k === 'lineTo' ? (x, y) => { row.push([x, y]); } : k === 'arc' ? () => { clip = null; row = []; } : k === 'clip' ? () => { clip = row.length > 2 ? row : null; } : k === 'stroke' ? () => { const wide = t.lineWidth, own = [OWN.line, OWN.wall].some((k) => Math.abs(wide - k * markMost(W, H)) < 1e-6); if (under > wide && own) squares([row], clip && ((x, y) => !within(clip, x, y)), on); under = wide; } : noop), set: (t, k, v) => { t[k] = v; return true; } });
      const base = baseFluidDomain(m), grp = tcGroup(base), lit = () => {
        const over = createTcOverlay({ canvas: { getContext: () => ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => disc, picToDom: picToDomMatrix, defer: (fn) => late.push(fn), again() {} });
        over.show(tcGenSets(base).flat()[g].M); for (let i = 0; i < 20 && late.length; i++) for (const fn of late.splice(0)) while (fn()); return over;
      };
      let was = null, at = 1000; const over = lit();
      for (const z of [15.6, 15.95, 16.3, 16.8, 16.3, 15.95, 15.1, 14.6]) {
        pic.zoomTo(z); over.frame((at += 17), null, true); looks++;
        // (where a good part of it is in the picture)
        if (was && was.on.size > 60) { seen++; const gone = lost(was.on, on, z / was.z); assert.ok(gone.n < 40 || gone.share < 0.1, `${sig}, ${chart} about ${place}, generator ${g}: from ${was.z} to ${z} times ${(100 * gone.share).toFixed(0)} % of the ${gone.n} squares that were lit are not`); }
        was = { on: new Set(on), z };
      }
      // (then slid round past 16 times by a hand's strides. In the very picture in which what is lit goes out the copy in the middle is lit, as on a page that opens there: `apart`, one that is kept lies elsewhere)
      pic.zoomTo(17); over.frame((at += 17), null, true); let apart = false;
      for (let i = 0; i < 24; i++) {
        const G = pic.G(), T = deepMiddle(G.deep, W, H).T, q = [0, 0, 0], turn = 1 + g + 1.7 * Math.floor(i / 8); projectInto(G, [T[2], T[5], T[8]], q);
        shift(m, mul(mul(T, mul(rot(turn), mul(tx(110 / q[2]), rot(-turn)))), inv(T))); settle(m); over.frame((at += 17), null, true); const here = on.size; lit().frame((at += 17), null, true); const there = on.size;
        assert.ok(here > 0 || there < 90, `${sig}, ${chart} about ${place}, generator ${g}: after ${i + 1} strides nothing is lit in the picture, where a page that opens there has ${there} squares of it`); if (apart && here === there) gone++; apart = here !== there;
      }
    } finally { pic.end(); }
  }
  assert.ok(looks > 100 && seen > 50 && gone > 5, `${looks} looks, ${seen} of them with something lit before, and ${gone} times it went out of the picture`);
});

// (Nobody had asked for this in a test, and the reader of these mends took it out unseen: without it every line went on to the rim itself, and they crowded there into one band of light)
test('by the disc\'s rim the lines go out over the same px past 16 times as below, and are as narrow there; and on Klein\'s chart they stand to its last px', () => {
  for (const [chart, inside, narrow] of [['disc', [12, 17, 24, 32], false], ['klein', [3, 6], false], ['disc', [17, 24, 32], true], ['klein', [6, 12], true]]) {
    const place = [0.97, 0], pic = picture('*3333', chart, place, 15.9), room = narrow ? lineRoom(pic.m) : undefined;
    try {
      const told = [15.9, 16.5].map((z) => {
        pic.zoomTo(z); const G = pic.G(), light = inkAt(pic, byCard(pic, sceneOf(pic, 7.6)).records, chart === 'klein' ? 5.2 : 6.6, room);
        // (the rim's circle: where its middle is, and how large it is; a row of places along it, so many px inside)
        const R = (pic.disc.Rpx() / pic.disc.zoom) * z, C = [W / 2 - place[0] * R, H / 2 + place[1] * R], from = Math.atan2(H / 2 - C[1], W / 2 - C[0]);
        return inside.map((d) => { let sum = 0, n = 0; for (let along = -240; along <= 240; along += 1.5) { const a = from + along / R, x = C[0] + (R - d) * Math.cos(a), y = C[1] + (R - d) * Math.sin(a); if (!(x > 1 && y > 1 && x < W - 1 && y < H - 1)) continue; n++; sum += light(x, y); } return n > 200 ? sum / n : NaN; });
      }), [below, past] = told, at = `${chart}, ${inside.join(', ')} px inside the rim: ${below.map((v) => v.toFixed(3)).join(' ')} of the ink at 15.9 times, ${past.map((v) => v.toFixed(3)).join(' ')} at 16.5`;
      // (narrow: as the page has them, no wider than so much of a copy. The rest is told of lines as wide as the pen, or there would be little to see going out)
      if (narrow) assert.ok(below[0] > 0.004 && below[0] < 0.25, at); else if (chart === 'disc') assert.ok(below[0] < 0.01 && past[0] < 0.01 && below[1] > 0.04, at); else assert.ok(below[0] > 0.2, at);
      for (const [i, v] of below.entries()) assert.ok(Math.abs(past[i] - v) < 0.02 + 0.15 * v, at);
    } finally { pic.end(); }
  }
});

// (The dots of the cusps, which stand on the rim itself, are the pane's own since Mon 28 Dec 2026, below 16 times and past it: test/cusp-marks.test.js)
test('so do the points; and none of the card\'s marks stands on the rim itself', () => {
  for (const [chart, kx, ky] of [['disc', 0.93, 0.29], ['klein', 0.88, 0.42]]) {
    const pic = picture('*23∞', chart, [kx, ky], 15.9), r = 16.5 / 15.9; let both = 0;
    try {
      const [below, past] = [15.9, 16.5].map((z) => {
        pic.zoomTo(z); const R = (pic.disc.Rpx() / pic.disc.zoom) * z, C = [W / 2 - kx * R, H / 2 + ky * R];
        return dotInks(pic, byCard(pic, sceneOf(pic, 6.6)).dots, chart === 'klein' ? 5.2 : 6.6).map((o) => ({ ...o, in: R - Math.hypot(o.x - C[0], o.y - C[1]) })).filter(({ x, y }) => x > 0 && y > 0 && x < W && y < H);
      });
      for (const [z, l] of [[15.9, below], [16.5, past]]) for (const o of l) assert.ok(!(o.in < 1), `${chart} at ${z} times: a mark on the rim at ${o.x.toFixed(0)}, ${o.y.toFixed(0)}`);
      // (a mark and the line round it have one place: the stronger of the two)
      const most = (l, x, y) => l.reduce((m, o) => (Math.hypot(o.x - x, o.y - y) < 0.6 ? Math.max(m, o.ink) : m), -1);
      for (const o of below) { const x = W / 2 + (o.x - W / 2) * r, y = H / 2 + (o.y - H / 2) * r; if (!(o.in > 1 && x > 4 && y > 4 && x < W - 4 && y < H - 4)) continue; both++; const a = most(below, o.x, o.y), b = most(past, x, y); assert.ok(Math.abs(a - b) < 0.05, `${chart}: the mark ${o.in.toFixed(0)} px inside the rim has ${a.toFixed(2)} of its ink at 15.9 times and ${b.toFixed(2)} at 16.5`); }
    } finally { pic.end(); }
    assert.ok(both > 3, `${chart}: ${both} marks`);
  }
});

test('laid over the folding painter\'s picture by and by the marks have so much of their ink as that says, and their own size: the lines, the points and their arrows', () => {
  let most = 0;
  for (const [sig, z] of [['*642', 1.3], ['o2', 1.3], ['*23∞', 1.6]]) {
    const pic = picture(sig, 'disc', [0, 0], z);
    try {
      const sc = sceneOf(pic, 5), all = byCard(pic, sc), some = byCard(pic, sc, 0.3), kinds = { line: 0, point: 0, arrow: 0 };
      assert.ok(all.records.length > 3 && all.dots.length > 3 && all.records.length === some.records.length && all.dots.length === some.dots.length, `${sig}: ${all.records.length} lines and ${all.dots.length} marks`);
      // (of a line's record the ink is the numbers from the ninth on, of a mark's from the fifth, and the last of its four is how strong it is; a mark says at its thirteenth what it is)
      for (const [name, at, A, B] of [['line', 8, all.records, some.records], ['mark', 4, all.dots, some.dots]]) for (const [i, a] of A.entries()) {
        const b = B[i], kind = name === 'line' ? 'line' : a[12] === -1 ? 'arrow' : 'point'; kinds[kind]++;
        // (and the line round a mark goes with it, whose own four are the next)
        for (let k = 0; k < a.length; k++) assert.ok(Math.abs(b[k] - (k === at + 3 || (name === 'mark' && k === at + 7) ? 0.3 : 1) * a[k]) < 1e-5 * (1 + Math.abs(a[k])), `${sig}, ${kind} ${i}: its number ${k} is ${b[k]} where three tenths are laid, ${a[k]} where all is`);
      }
      most += Object.values(kinds).filter(Boolean).length; assert.ok(kinds.line && kinds.point, `${sig}: ${JSON.stringify(kinds)}`);
    } finally { pic.end(); }
  }
  assert.ok(most >= 7, `${most} kinds of marks`);
});
