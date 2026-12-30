// The curves of a print are made of straight pieces, and brought near one saw them: the outline of a stone of 3333 or ∗237 was a polygon with corners of ten degrees (found Fri 25 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChainGL } from '../src/chain-gl.js';
import { buildCommaMeshData, ID3 } from '../src/chain-gl-geom.js';
import { GROUND_FS, RIBBON_VS } from '../src/chain-gl-shaders.js';
import { SHEET_LINE_VS } from '../src/chain-gl-sheets.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { chartGeom, project } from '../src/chart.js';
import { edgeAt } from '../src/clocks-ball-gl.js';
import { SCROLLS } from '../src/clocks.js';
import { isFrieze } from '../src/euclid-chart.js';
import { flatFit } from '../src/euclid-rosette.js';
import { apply, fromDisc, fromOrigin, inv, mul, toDisc, tx, ty } from '../src/hyp.js';
import { deepProjectInto, deepUnproject, enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { commaPolys, kaleidoPolys } from '../src/commas.js';
import { figureOn, kaleidoOn, lift, lone, scrollSpine } from '../src/motifs.js';
import { collars, rims, scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { FINE_PX, finerKept, subdivideE2, subdivideH2 } from '../src/smooth.js';
import { subdivideSphereSmooth } from '../src/sphere-cube-faces.js';
import { pick } from '../tools/lib/devices.mjs';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { glsl } from './_glsl-lines.js';

const PLANES = { H: ['3333', '*237', '2223', '23i', 'o2', '2'.repeat(17)], E: ['442', 'o', '*442', '2222', 'ii', '22i'], S: ['532', '*532', 'x', '*33'] };
/** The strands of a print, their fills aside. */
function strandsOf(m, print) {
  const got = print === 'chain' ? (m.kind === 'H' ? rims(m, {}, 1.08) : collars(m, 1.08, {})) : printOf(m, {}, print), out = [];
  for (const g of Object.values(got).filter(Boolean)) {
    const list = g.pts ? [Object.assign(g.pts.slice(), { open: g.open, prev: g.prev, next: g.next })] : g.strands ? [...g] : [g];
    out.push(...list.filter((p) => p && p.length > 2 && p.look !== 'fill'));
  }
  return out;
}
const key = (p) => p.join();
/** How far a place lies from the straight piece from a to b, by the plane's own measure. */
const away = { H: (a, b, q) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[1] * b[0] - a[0] * b[1]], l = Math.sqrt(Math.max(0, n[0] ** 2 + n[1] ** 2 - n[2] ** 2)); return l > 1e-9 ? Math.asinh(Math.abs(q[0] * n[0] + q[1] * n[1] - q[2] * n[2]) / l) : 0; },
  E: (a, b, q) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > 1e-9 ? Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l : 0; },
  S: (a, b, q) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n); return l > 1e-9 ? Math.abs(q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) / l : 0; } };
const curveOf = { H: (p, within) => subdivideH2(p, within === undefined ? {} : { within }).pts, E: (p, within) => subdivideE2(p, within === undefined ? {} : { within }).pts, S: (p, within = 0) => subdivideSphereSmooth(p, !p.open, 0.02, within) };
/** How far the farthest place of a curve, told by many of its points, lies from the pieces through some of them. */
function farthest(kind, pieces, curve) {
  const at = new Map(pieces.map((p, i) => [key(p), i]));
  let worst = 0, a = null, b = null;
  for (const q of curve) { const i = at.get(key(q)); if (i !== undefined) { a = q; b = pieces[(i + 1) % pieces.length]; } else if (a) worst = Math.max(worst, away[kind](a, b, q)); }
  return worst;
}
/** An iPad's px to the plane's unit at zoom 1, two to a CSS px, where a picture has most of them. */
const PX = { H: 0.47 * 820, E: (0.47 * 820 * 2) / 2.35, S: 0.47 * 820 * 2 };

test('no place of a curve is farther than a quarter of a px from the pieces that it is drawn in, however near a zoom has brought it', () => {
  let was = 0;
  for (const kind of ['H', 'E']) for (const sig of PLANES[kind]) for (const print of ['pebbles', 'rings', 'chain']) for (const p of strandsOf(makeModel(sig), print)) {
    const curve = curveOf[kind](p, 1e-9);
    let before = curveOf[kind](p);
    was = Math.max(was, farthest(kind, before, curve) * PX[kind] * 16);
    for (const zoom of [2, 4.7, 8, 16]) {
      const px = PX[kind] * zoom, pieces = curveOf[kind](p, FINE_PX / 2 ** Math.ceil(Math.log2(px))), has = new Set(pieces.map(key));
      assert.ok(farthest(kind, pieces, curve) * px < 1.05 * FINE_PX, `${sig} ${print} at ${zoom}: ${farthest(kind, pieces, curve) * px} px`);
      // (nothing leaps as a zoom goes from one fineness to the next: the finer goes through every point of the coarser)
      assert.ok(before.every((q) => has.has(key(q))), `${sig} ${print} at ${zoom} leaves a point of the coarser curve`);
      before = pieces;
    }
  }
  assert.ok(was > 5, `today's strips stand ${was} px off at 16 times`);
});

/** The outlines of the prints that are figures, by the plane they are for: the old commas (print=commas) and the Commas with their dark edge (print=drops), round points of several orders, alone and at a corner. */
const figuresOn = (kind) => [
  ...[1, 2, 3, 6].map((order) => commaPolys(order, 0.8, kind)[0]), ...(kind === 'H' ? [2, 3, Infinity].map((order) => kaleidoPolys(order, 0.62)[0]) : []),
  ...[...[2, 3, 4].map((order) => figureOn('drops', order, 0.8, kind)), kaleidoOn('drops', 3, 0.62, kind)].flatMap(({ polys, under }) => [polys[0], under[0]]), lift(lone('drops', 0.55).fill[0], kind),
];
/** The corners of a figure's outline in turn, out of its mesh: round it goes the edge that fades out, six corners to a side, of which the third is the first that lies outside. */
function outlineOf({ data, vertCount }) {
  let k = 0;
  while (data[8 * (k + 2) + 6] !== 1) k += 3;
  return Array.from({ length: (vertCount - k) / 6 }, (_, i) => Array.from(data.subarray(8 * (k + 6 * i), 8 * (k + 6 * i) + 3)));
}

// (his note of Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make it smoother". They were curves from then on, in as many pieces at every zoom)
test('and so it is with the figures: a comma that is brought near shows no angles, nor does its dark edge', () => {
  let was = 0;
  for (const kind of ['H', 'E']) for (const [i, poly] of figuresOn(kind).entries()) {
    const mesh = (within) => buildCommaMeshData([poly], ID3, kind === 'H', true, within), curve = outlineOf(mesh(1e-9));
    let before = outlineOf(mesh(0));
    was = Math.max(was, farthest(kind, before, curve) * PX[kind] * 16);
    for (const zoom of [2, 4.7, 8, 16]) {
      const px = PX[kind] * zoom, got = mesh(FINE_PX / 2 ** Math.ceil(Math.log2(px))), pieces = outlineOf(got), has = new Set(pieces.map(key)), off = farthest(kind, pieces, curve);
      assert.ok(off * px < 1.05 * FINE_PX, `figure ${i} of ${kind} at ${zoom}: ${off * px} px`);
      assert.ok(off <= 1.01 * got.off, `figure ${i} of ${kind} at ${zoom}: its pieces stand ${off} off, and it says ${got.off}`);
      assert.ok(before.every((q) => has.has(key(q))), `figure ${i} of ${kind} at ${zoom} leaves a point of the coarser curve`);
      before = pieces;
    }
  }
  assert.ok(was > 2, `the pieces of every picture stand ${was} px off at 16 times`);
});

test("the lines of a zoomed ball stand no farther than that from theirs, and go through today's points", () => {
  for (const sig of PLANES.S) for (const print of ['pebbles', 'chain']) for (const p of strandsOf(makeModel(sig), print)) {
    const curve = curveOf.S(p, 1e-9), pieces = curveOf.S(p, 3e-5), has = new Set(pieces.map(key));
    assert.ok(curve.length > 10 * p.length, 'the curve that it is held against is told by few points');
    assert.ok(farthest('S', pieces, curve) < 1.1 * 3e-5, `${sig} ${print}: ${farthest('S', pieces, curve)}`);
    assert.ok(curveOf.S(p).every((q) => has.has(key(q))));
  }
});

/** The painter on a stand-in card that keeps what it is sent: how many points each strip has as it is made, and the mesh of each fill as it is drawn. */
function painter(t) {
  const meshes = new Map(), strips = [], fills = [], drawn = [];
  let vao = null;
  const { gl } = createMockGl({ shaders: null, ext: 'parallel', own: (gl) => ({
    SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4, TRIANGLE_STRIP: 5, deleteBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, vertexAttribDivisor() {}, pixelStorei() {},
    bindVertexArray(v) { vao = v; },
    // (a card copies what it is sent: the page makes the next mesh in the same row of numbers)
    bufferData(_, data) { if (vao && data instanceof Float32Array) meshes.set(vao, data.slice()); },
    // (a strip has twelve numbers to a corner, and which side of the line it lies on is the tenth)
    bufferSubData(_, at, data) { if (data[9] === -1 && data[21] === 1) strips.push(data.length / 24); },
    drawArraysInstanced(mode, first, corners, many) { drawn.push(many); if (mode === gl.TRIANGLES) fills.push(meshes.get(vao)); },
  }) });
  const canvas = fakeCanvas({ gl }), page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) } });
  t.after(page.restore);
  // (the pane's own canvas, whose pen writes nothing)
  const pen = new Proxy({}, { get: (o, k) => o[k] ?? (() => ({ width: 10, addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } }), overlay = fakeCanvas({ parentElement: canvas.parentElement, getContext: () => pen, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1376, height: 894 }) });
  const chain = createChainGL(overlay), told = (collar, places) => ({ collar, byF: collar.map((_, f) => [{ f, p: apply(places, [0, 0, 1]), T: places }]), rims: [], colors: collar.map(() => '#0072B2'), n: collar.length, cones: [], lines: [], sceneR: 4, dark: true });
  return {
    strips, fills, drawn, overlay,
    /** One picture of these strands, each in one copy, at the place T. */
    draw(collar, { chart = 'disc', zoom = 1, W = 1376, H = 894, dpr = 2, T = tx(0), scaleE, ...more } = {}) {
      const { cx, cy, Rpx } = chartGeom(chart, W, H, 0, zoom);
      strips.length = fills.length = drawn.length = 0;
      assert.ok(chain.render({ ...told(collar, T), W, H, dpr, cx, cy, Rpx, zoom, chart, ...(scaleE ? { kind: 'E', scaleE, magnify: true } : { kind: 'H' }), ground: '#000000', edge: '#111817', ink: '#dddddd', ribbon: 0.075, selC: new Set(), selK: new Set(), motion: null, ...more }));
    },
    /** The picture of a cell without its lines, `size` px, for the moving half-plane. */
    bake(collar, size) { fills.length = 0; assert.ok(chain.renderToFbo({}, size, size, { ...told(collar, tx(0)), W: size, H: size, cx: size / 2, cy: size / 2, Rpx: size / 2, noLines: true, nearer: 1 })); },
  };
}

/** How far the farthest place of a line, told by many of its points, lies beyond the sides of its fill's mesh (chain-gl-geom.js, figureMesh: eight numbers to a corner, and the edge that fades out begins at the sides). */
function beyondFill(kind, mesh, line) {
  const own = (p) => p.slice(0, 2).map(Math.fround).join(), corners = new Set();
  for (let v = 0; v < mesh.length; v += 24) if (mesh[v + 22] === 1 && mesh[v + 14] === 0) for (const c of [v, v + 8]) corners.add(`${mesh[c]},${mesh[c + 1]}`);
  let worst = 0, a = null, between = [];
  for (const q of line.open ? line : [...line, ...line.slice(0, line.length >> 1)]) {
    if (!corners.has(own(q))) { between.push(q); continue; }
    if (a) for (const p of between) worst = Math.max(worst, away[kind](a, q, p));
    a = q; between = [];
  }
  assert.ok(a, 'no corner of the fill lies on its line');
  return worst;
}
/** How much of the ground shows between a stone and its line where the fill ends `short` CSS px inside of the line's middle: the line is 1.5 wide, and the edge of each fades over a px of the screen, the fill's over 0.65. */
function groundBetween(short, dpr) {
  const part = (x) => Math.max(0, Math.min(1, x));
  let most = 0;
  for (let d = 0; d < short; d += 0.01) most = Math.max(most, (1 - part(0.5 - (d - 0.75) * dpr)) * part(((short - d) * dpr) / 0.65));
  return most;
}
/** Each stone of a print of Pebbles by itself, its fill and its line: { stone, line: the line's curve by many points }. */
const stonesOf = (sig) => { const m = makeModel(sig); return Object.values(printOf(m, {}, 'pebbles')).filter(Boolean).flatMap((got) => got.flatMap((p, i) => (p.look === 'edge' && got[i - 1]?.look === 'fill' ? [{ stone: Object.assign([got[i - 1], p], { strands: true, reach: got.reach }), line: curveOf[m.kind](p, 1e-5) }] : []))); };

test("no ground shows between a stone and its line, whose finer pieces the fill has only where the line would not hide it: in every chart, near and far, at every size of his and in a larger window", (t) => {
  const { draw, bake, fills } = painter(t), sizes = [...pick('pages').map((d) => ({ W: d.viewport.width, H: d.viewport.height, dpr: d.dpr })), { W: 2560, H: 1440, dpr: 2 }];
  let worst = 0;
  for (const sig of [...PLANES.H, '642', '238']) for (const { stone, line } of stonesOf(sig)) {
    for (const { W, H, dpr } of sizes) for (const [chart, zoom] of [['uhp', 1], ['uhp', 3], ['disc', 1], ['disc', 4.7], ['klein', 2], ['band', 1]]) {
      const G = chartGeom(chart, W, H, 0, zoom);
      // (where that chart shows a copy largest: near the middle, or at the top of the half-plane)
      draw([stone], { chart, zoom, W, H, dpr, T: chart === 'uhp' ? ty(Math.log(G.y0 / G.S) - 0.7) : tx(0) });
      const short = beyondFill('H', fills[0], line) * (chart === 'uhp' ? G.y0 : chart === 'band' ? G.S : chart === 'klein' ? G.Rpx : G.Rpx / 2), shows = groundBetween(short / zoom, dpr * zoom);
      worst = Math.max(worst, shows);
      assert.ok(shows < 0.05, `${sig}, ${chart} at ${zoom}, ${W} x ${H}: the fill ends ${short} px inside of the line, and ${shows} of the ground is seen`);
    }
    // (a hand moves the half-plane by the picture of a cell, and lays the lines over that by themselves, as wide as ever)
    bake([stone], 2048);
    assert.ok(beyondFill('H', fills[0], line) * 512 < FINE_PX, `${sig}: the fill in its cell`);
  }
  // (the flat plane's fill has the corners of the cell itself, and its line goes round between them)
  for (const sig of [...PLANES.E, '632', '*632']) {
    // (as the page fits it, page-load.js)
    const m = makeModel(sig), det = m.euclid && !isFrieze(m) ? modelOfEuclid(m.st).det : 0, cellScale = det > 4.01 ? 2 / Math.sqrt(det) : 1;
    for (const { stone, line } of stonesOf(sig)) for (const { W, H, dpr } of sizes.slice(0, -1)) {
      const scaleE = flatFit(W, H, { cellScale });
      // (without its inks, for the strands to draw it: a stone with one of its own is in a mesh of the same corners, chain-gl-flat.test.js)
      draw([Object.assign(stone.map((p) => Object.assign(p.slice(), p, { color: undefined, flipColor: undefined })), { strands: true })], { W, H, dpr, scaleE });
      const shows = groundBetween(beyondFill('E', fills[0], line) * scaleE, dpr);
      assert.ok(shows < 0.05, `${sig}, ${W} x ${H}: ${shows} of the ground is seen`);
    }
  }
});

test('only the copies that are large on the screen have the finer strip, and none where the picture stands as it opens', () => {
  const { width: W, height: H } = pick('ipad-chrome')[0].viewport, cell = printOf(makeModel('3333'), {}, 'pebbles').f0;
  const drawn = (zoom) => {
    const G = chartGeom('disc', W, H, 0, zoom), draws = {}, asked = [];
    let target, slot = '';
    const gl = { bindBuffer(_, b) { target = b; }, bufferSubData(_, at, data) { target.set(data, at / 4); }, drawArraysInstanced(_, first, count, n) { draws[slot] = (draws[slot] || 0) + n; }, useProgram() {}, uniform1f() {}, uniform2f() {}, uniform3f() {}, uniform4f() {} };
    const entry = { hi: { name: 'hi' }, lo: { name: 'lo' }, hiFactor: 0.1, maxR: 0.9, maxScaleMul: Math.exp(0.9), coshMaxR: Math.cosh(0.9), sinhMaxR: Math.sinh(0.9), expNegMaxR: Math.exp(-0.9), maxExtent: 3 };
    const bind = (s) => { slot = s.name; }, ctx = {
      gl, commaP: { u: {} }, ribbonP: { u: {} }, _strandCounts: {}, getFillPolyEntry: () => ({ slot: { name: 'fill' }, ...entry }), getPolyEntry: () => entry, bindCommaInstAttrib: bind, bindInstAttrib: bind, ensureInstCap() {}, setChartUniforms() {}, strandWmaxPad: () => 2, ribbonWmax: () => 2,
      standsOff: (e, poly) => subdivideH2(poly, { within: 0 }).off, finerStrip: (e, poly, flat, px) => { asked.push(px); return { name: 'fine' }; }, finerFill: () => ({ name: 'fill' }),
    };
    for (const t of ['inst', 'loInst', 'midInst', 'tinyInst', 'fineInst']) { ctx[t + 'Buf'] = new Float32Array(90); ctx[t + 'Vbo'] = new Float32Array(90); }
    drawRibbonsLayer(ctx, { collar: [cell], n: 1, byF: [[tx(0), tx(3.2)].map((T) => ({ p: [T[2], T[5], T[8]], T }))], W, H, G, isDisc: true, useCull: false, fboDpr: 2, nearer: zoom > 1 ? 1 : 0, lod: 0, colors: ['#0072B2'], edgeRgb: [0, 0, 0], selC: new Set() });
    return { fine: draws.fine || 0, others: (draws.hi || 0) + (draws.lo || 0), asked };
  };
  assert.deepEqual(drawn(1), { fine: 0, others: 2, asked: [] });
  const near = drawn(4);
  assert.deepEqual([near.fine, near.others], [1, 1]);
  // (as fine as the nearer one wants, whose middle is the picture's: half a radius to the unit there)
  assert.ok(Math.abs(near.asked[0] - chartGeom('disc', W, H, 0, 4).Rpx) < 1e-6);
});

test('so have the copies of a figure, and its dark edge with it: in the window and near, and in the picture after the first where the view moves', (t) => {
  const { polys, under } = figureOn('drops', 3, 0.8, 'H'), size = ({ data }) => data.length, all = [under, polys].map((p) => size(buildCommaMeshData(p, ID3, true)));
  const at = (paint, zoom, more = {}) => {
    const Ts = [tx(0), tx(3.2), ty(-2.4)];
    paint.draw([null], { zoom, commas: { polys: [polys], under: [under], frames: [ID3], size: [0.8] }, byF: [Ts.map((T) => ({ f: 0, T, p: apply(T, [0, 0, 1]) }))], ...more });
    return paint.fills.map((mesh, i) => [mesh.length, paint.drawn[i]]);
  };
  // (as the picture opens: the dark edge and the figure, each in the pieces of every picture, in all three copies)
  assert.deepEqual(at(painter(t), 1), all.map((n) => [n, 3]));
  // (brought near: the copy in the middle by itself, in finer pieces; the others lie beside the window, or are small)
  const near = at(painter(t), 8);
  assert.deepEqual(near.map(([, many]) => many), [2, 1, 2, 1]);
  assert.deepEqual([near[0][0], near[2][0]], all);
  assert.ok(near[1][0] > 1.9 * all[0] && near[3][0] > 1.9 * all[1], `${near}`);
  // (at the top of the half-plane a copy is as near as that at zoom 1)
  const G = chartGeom('uhp', 1376, 894, 0, 1), top = at(painter(t), 1, { chart: 'uhp', byF: [[ty(Math.log(G.y0 / G.S) - 0.7)].map((T) => ({ f: 0, T, p: apply(T, [0, 0, 1]) }))] });
  assert.ok(top.length === 2 && top[1][0] > 1.9 * all[1], `${top}`);
  // (while the view moves they come in the picture after the one that made the first meshes, and a slider's surfaces have none)
  const moving = painter(t), [first, next, third] = [0, 1, 2].map(() => at(moving, 8, { rest: false }).map(([n]) => n));
  assert.deepEqual(first, [all[0], all[0], all[1], all[1]]);
  assert.ok(next[1] > 1.9 * all[0] && next[3] === all[1] && third[3] > 1.9 * all[1], `${next}, then ${third}`);
  assert.deepEqual(at(painter(t), 8, { sliding: true }), all.map((n) => [n, 3]));
});

test('while the view moves the finer strips come a few to a picture, and the one at rest makes what is left; while a slider makes a new surface at every step there are none', (t) => {
  const { draw, strips } = painter(t), m = makeModel('2'.repeat(17)), stones = () => Object.values(printOf(m, {}, 'pebbles')), made = (collar, zoom, more) => { draw(collar, { zoom, ...more }); return strips.reduce((sum, n) => sum + n, 0); };
  const one = stones(), first = made(one, 1), whole = made(one, 2.8);
  assert.ok(whole > 5000, `${whole} points for seventeen stones`);
  const other = stones(); made(other, 1);
  // (the first of them ask how far their pieces stand off)
  const moving = Array.from({ length: 40 }, () => made(other, 2.8, { rest: false }));
  assert.ok(Math.max(...moving) < 2000, `one picture made ${Math.max(...moving)} points`);
  assert.equal(moving.reduce((sum, n) => sum + n, 0), whole);
  assert.equal(moving.at(-1), 0);
  assert.equal(made(other, 2.8), 0);
  // (a hand that lets go before all are made)
  made(other, 5.5, { rest: false });
  assert.ok(made(other, 5.5) > 5000);
  assert.equal(made(stones(), 2.8, { sliding: true }), first);
  // (nor in the picture that makes the first strips of these strands, as when this painter takes over from the folding one in the middle of a zoom: the next one has them)
  const late = stones();
  assert.equal(made(late, 2.8, { rest: false }), first);
  assert.ok(made(late, 2.8, { rest: false }) > 0);
});

test('a print of more outlines than the painter keeps of old ones has its strips made once, and not in every picture', (t) => {
  const { draw, strips } = painter(t), m = makeModel('2'.repeat(17)), collar = Object.values(printOf(m, {}, 'ripples')), many = (n, more) => { let made = 0; for (let i = 0; i < n; i++) { draw(collar, { zoom: 2.8, ...more }); made += strips.length; } return made; };
  assert.ok(collar.flat().length > 300);
  assert.ok(many(1) > 300);
  assert.equal(many(3), 0);
  assert.equal(many(3, { rest: false }), 0);
  // (and what no picture has had for a while makes room, as a slider makes other outlines at every step)
  const other = () => Object.values(printOf(m, {}, 'pebbles'));
  for (let i = 0; i < 12; i++) draw(other());
  assert.ok(many(1) > 300);
});

test('the pane tells its painter when a slider moves, and whether another picture follows at rest', async (t) => {
  const { createDisc } = await import('../src/disc.js'), { strips, overlay } = painter(t), disc = createDisc(overlay), m = makeModel('222222'), I = tx(0);
  disc.setZoom(4);
  const made = (more) => {
    const collar = Object.values(printOf(m, {}, 'pebbles')), draw = () => { strips.length = 0; disc.draw({ kind: 'H', chart: 'disc', scene: { cones: collar.map((_, f) => ({ f, p: [0, 0, 1], T: I })), lines: [], tiles: [] }, collar, colors: collar.map(() => '#0072B2'), names: collar.map(() => null), sel: { cones: new Set(), cuts: new Set() }, marks: false, dark: true, print: 'pebbles', model: m, sceneR: 4, useDomainGL: false, ...more }); return strips.length; };
    return [draw(), draw()];
  };
  const rest = made(), slider = made({ sliding: true }), moving = made({ rest: false });
  // (at rest all in one picture, one finer strip for each stone; under a slider none; of a view that moves some, and more in the picture after it)
  assert.equal(rest[1], 0);
  assert.equal(rest[0] - slider[0], 6, `${rest} and ${slider}`);
  assert.equal(slider[1], 0);
  assert.ok(moving[0] < rest[0] && moving[1] > 0, `${moving}`);
});

test("past the zoom at which the deep camera takes over Klein's disc has its lines and bands still, as wide as before, and either disc its ground", () => {
  const W = 1180, H = 820;
  for (const [chart, id] of [['disc', 0], ['klein', 2]]) for (const [u, v] of [[0.1, 0], [0.5, 0.3], [-0.2, 0.93], [0.97, -0.1]]) {
    // (the window's middle at that place of the disc, twenty times nearer)
    const G = chartGeom(chart, W, H, 0, 20); G.cx = W / 2 - u * G.Rpx; G.cy = H / 2 + v * G.Rpx;
    const { deep, T_enter } = enterDeepFromChart(G, W, H, Math.log(20)), uniforms = { uChart: id, uSize: [W, H], uCenter: [G.cx, G.cy], uDpr: 2, uDeepAxis: [deep.nx, deep.ny, deep.mode, 0], uDeepRim: [deep.h0Px, deep.kap, Math.max(1, deep.vRefPx), deep.mode === 2 ? deep.scalePx : 0] };
    const inside = Math.hypot(u, v) < 1, ground = glsl(GROUND_FS, { ...uniforms, uRpx: 1, uUhp: [0, 0, 1, 0], uInvPxScale: [0.5, 0.5], uOpaqueRim: 0, uGround: [0, 0, 0], uPast: [0, 0, 0, 0], gl_FragCoord: [W, H, 0, 1] })('main');
    assert.equal(!!ground, inside, `${chart}, the pane about ${u}, ${v}: its middle has the ground`);
    if (id !== 2) continue;
    // (the ribbons and the lines of the sheets, each by its own program)
    for (const source of [RIBBON_VS, SHEET_LINE_VS]) for (const p of [[0, 0, 1], apply(ty(0.05), [0, 0, 1]), apply(tx(0.08), [0, 0, 1])]) {
      const wide = glsl(source, { ...uniforms, uRpx: 1 }), plain = glsl(source, { ...uniforms, uRpx: G.Rpx, uDeepAxis: [0, 1, 0, 0] }), [x, y, k] = deepProjectInto(deep, W, H, p, [0, 0, 0]), q = apply(T_enter, p), at = project(G, q);
      if (!(x > 0 && x < W && y > 0 && y < H)) continue;
      for (const bn of [[1, 0], [0, 1], [0.6, 0.8], [0.8, -0.6]]) {
        const now = wide('acrossPx', p, [x, y], bn, k), was = plain('acrossPx', q, at, bn, at[2]);
        // (far from the rim the deep camera draws the disc with one scale for every way, which is that along the radius)
        assert.ok(deep.mode === 2 ? Math.abs(now - k) < 1e-9 * k && now > 100 : Math.abs(now / was - 1) < 0.01, `about ${u}, ${v}, across ${bn}: ${now} px to the unit, and ${was} before`);
      }
    }
  }
});

test('deep in a zoom the outlines that cross the window have the finer strip, and those of the stones around it do not', (t) => {
  const { draw, strips } = painter(t), stones = Object.values(printOf(makeModel('222222'), {}, 'pebbles')), lineOf = (got) => got.find((p) => p.look === 'edge'), W = 1180, H = 820, copies = scene(makeModel('222222'), 4).cones;
  // (the window's middle on the outline of a stone, as a pointer that follows an edge has it: near the rim, by the camera's measure, and far from it)
  const middle = apply(copies.find((c) => c.f === 0).T, lineOf(stones[0])[5]), [u, v] = toDisc(middle), far = (p, q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]));
  for (const zoom of [21.7, 150]) {
    const G = chartGeom('disc', W, H, 0, zoom); G.cx = W / 2 - u * G.Rpx; G.cy = H / 2 + v * G.Rpx;
    const { deep, T_enter } = enterDeepFromChart(G, W, H, Math.log(zoom)), byF = stones.map((_, f) => copies.filter((c) => c.f === f).map((c) => { const T = mul(inv(T_enter), c.T); return { f, T, p: apply(T, [0, 0, 1]) }; }));
    const reach = Math.max(...[0, W].flatMap((x) => [0, H].map((y) => far(middle, fromDisc((x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx)))));
    const within = (r) => stones.filter((got, f) => copies.some((c) => c.f === f && lineOf(got).some((q) => far(middle, apply(c.T, q)) <= r))).length;
    assert.equal(deep.mode, zoom < 100 ? 1 : 2);
    draw(stones, { W, H, byF });
    draw(stones, { W, H, zoom, byF, deep });
    assert.ok(within(reach) >= 1 && within(reach + 0.2) < stones.length, `at ${zoom} ${within(reach)} and ${within(reach + 0.2)} outlines of ${stones.length}`);
    assert.ok(strips.length >= within(reach) && strips.length <= within(reach + 0.2), `at ${zoom} ${strips.length} finer strips, and ${within(reach)} outlines in the window`);
  }
  // (and a band whose middle line passes beside the window: its edge is in it. A ring about a cone, seen from a little outside of it, and the window's reach at 150 times)
  const longest = (p) => Math.max(...p.map((q, i) => far(q, p[(i + 1) % p.length]))), rings = Object.values(printOf(makeModel('238'), {}, 'rings')).flatMap((g) => (g.strands ? [...g] : [g])), ring = rings.reduce((a, b) => (longest(b) < longest(a) ? b : a));
  // (the half of the band is 5.5 px at zoom 1, and its border a third of that beyond it)
  const beside = 0.6 * Math.max(0.035, longest(ring)) + 0.003, half = (1.34 * 5.5 * 150) / 28905, [x, y] = ring[3], at = (r) => { const k = Math.sinh(r) / Math.hypot(x, y); return [x * k, y * k, Math.cosh(r)]; };
  let r = Math.asinh(Math.hypot(x, y)); while (Math.min(...ring.map((q) => far(at(r), q))) < Math.hypot(W, H) / 2 / 28905 + beside) r += 0.0005;
  const T = inv(fromOrigin(at(r)));
  assert.ok(beside < half, `its middle line ${beside} beside the window, and its edge at ${half}`);
  const deep = { mode: 2, chartId: 0, nx: 0, ny: 1, h0Px: 1e5, kap: 1e-5, vRefPx: 385, logZ: Math.log(150), logScalePx: Math.log(28905), scalePx: 28905 };
  draw([ring], { W, H, T });
  draw([ring], { W, H, zoom: 150, T, deep });
  assert.equal(strips.length, 1, 'the ring whose edge is in the window');
});

test('deep in a zoom a copy that lies beside the window is not drawn, and costs its place in the list and no more: what the window is like is asked once for a picture, and no outline gone through but of those near it', (t) => {
  // (the Rings of ∗237 took half as long again at 58 times as before there were finer strips. Fri 25 Dec 2026)
  const { draw, drawn } = painter(t), m = makeModel('222222'), W = 1180, H = 820, far = (p, q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1])); let asked = 0, points = 0;
  const watched = (p) => new Proxy(p, { get(o, k) { if (typeof k === 'string' && /^\d+$/.test(k)) points++; return o[k]; } });
  const stones = Object.values(printOf(m, {}, 'pebbles')).map((got) => Object.assign(got.map(watched), { strands: true, reach: got.reach })), lines = stones.map((got) => got.find((p) => p.look === 'edge'));
  // (the window's middle on the outline of one stone or another)
  for (const zoom of [21.7, 58, 150]) for (const at of [0, 2, 5]) {
    const [u, v] = toDisc(apply(scene(m, 2).cones.find((c) => c.f === at).T, lines[at][7 * at])), G = chartGeom('disc', W, H, 0, zoom); G.cx = W / 2 - u * G.Rpx; G.cy = H / 2 + v * G.Rpx;
    const { deep, T_enter } = enterDeepFromChart(G, W, H, Math.log(zoom)), camera = new Proxy(deep, { get(o, k) { if (k === 'mode') asked++; return o[k]; } }), says = `at ${zoom}, about ${u.toFixed(2)}, ${v.toFixed(2)}`;
    const middle = deepUnproject(deep, W, H, W / 2, H / 2).p, inWindow = (p) => { const [x, y] = deepProjectInto(deep, W, H, p, [0, 0, 0]); return x >= 0 && y >= 0 && x <= W && y <= H; };
    const costOf = (reach) => {
      const byF = stones.map((_, f) => scene(m, reach).cones.filter((c) => c.f === f).map((c) => { const T = mul(inv(T_enter), c.T); return { f, T, p: apply(T, [0, 0, 1]) }; })), copies = byF.flat();
      // (those that come into the window, or have it all inside them)
      const seen = copies.filter(({ f, T }) => curveOf.H(lines[f], 1e-4).some((q) => inWindow(apply(T, q))) || far(apply(T, [0, 0, 1]), middle) < Math.min(...lines[f].map((q) => far(q, [0, 0, 1])))).length;
      for (let i = 0; i < 2; i++) { asked = points = 0; draw(stones, { W, H, zoom, byF, deep: camera }); }
      return { asked, points, copies: copies.length, seen, drawn: drawn.reduce((sum, n) => sum + n, 0) };
    };
    const few = costOf(4), many = costOf(7), more = many.copies - few.copies;
    assert.ok(more > 1000 && few.seen > 0 && many.seen === few.seen, `${says}: ${many.copies} copies and ${few.copies}, ${few.seen} of them to be seen`);
    // (each by its fill and its line)
    assert.ok(few.drawn >= 2 * few.seen && many.drawn >= 2 * many.seen && many.drawn < 0.03 * more, `${says}: ${few.drawn} drawn, and ${many.drawn} of the longer list`);
    assert.ok(many.asked - few.asked < 0.1 * more && many.points - few.points < 0.1 * more, `${says}: ${many.asked - few.asked} questions of the camera more, and ${many.points - few.points} points of outlines, for ${more} copies`);
  }
});

test('deep in a zoom a rim that is one point is a dot in the window, and none beside it', (t) => {
  const { draw, drawn } = painter(t), W = 1180, H = 820, dot = Array.from({ length: 24 }, () => [0, 0, 1]), deep = { mode: 2, chartId: 0, nx: 0, ny: 1, h0Px: 1e5, kap: 1e-5, vRefPx: 385, logZ: Math.log(150), logScalePx: Math.log(28905), scalePx: 28905 };
  for (const [T, seen] of [[tx(0), true], [tx(0.01), true], [tx(0.3), false]]) { draw([dot], { W, H, zoom: 150, T, deep }); assert.equal(drawn.length > 0, seen, `${T[2]} from the middle`); }
});

test('deep in a zoom the light round a chosen band is there as long as any of it is in the window, though the band itself is not', (t) => {
  // (it reaches 1.9 of the band's half widths from its middle line, and a copy was let go 1.4 from the window: found Fri 25 Dec 2026)
  const { draw, drawn } = painter(t), W = 1180, H = 820, deep = { mode: 2, chartId: 0, nx: 0, ny: 1, h0Px: 1e5, kap: 1e-5, vRefPx: 385, logZ: Math.log(150), logScalePx: Math.log(28905), scalePx: 28905 }, corner = Math.hypot(W, H) / 2 / 28905;
  const ring = Object.assign(Array.from({ length: 96 }, (_, k) => { const a = (2 * Math.PI * k) / 96; return [Math.sinh(0.5) * Math.cos(a), Math.sinh(0.5) * Math.sin(a), Math.cosh(0.5)]; }), { rib: 0.1 });
  for (const [far, seen] of [[0, true], [1.85, true], [3.5, false]]) { draw([ring], { W, H, zoom: 150, T: tx(-(0.5 + corner + far * 0.1)), deep }); assert.equal(drawn.length > 0, seen, `${far} half widths from the window`); }
});

test('deep in a zoom a stone that runs into a cusp or a funnel is filled there too, far beyond its line', (t) => {
  const { draw, fills } = painter(t), W = 1180, H = 820, deep = { mode: 2, chartId: 0, nx: 0, ny: 1, h0Px: 1e5, kap: 1e-5, vRefPx: 385, logZ: Math.log(150), logScalePx: Math.log(28905), scalePx: 28905 }, reach = (p) => Math.acosh(Math.max(...p.map((q) => q[2]))); let asked = 0;
  for (const sig of ['23i', '2ii', 'oi', '33f', '23f', '22*i']) for (const got of Object.values(printOf(makeModel(sig), {}, 'pebbles')).filter(Boolean)) got.forEach((fill, i) => {
    if (!(fill.half > 0)) return;
    const line = got[i + 1], beyond = fill.filter((q) => Math.acosh(q[2]) > reach(line) + 0.02);
    // (the window's middle on the fill's own edge out there: at the first of those points and at the last)
    for (const q of beyond.length ? [beyond[0], beyond.at(-1)] : []) { asked++; draw([Object.assign([fill, line], { strands: true, reach: got.reach })], { W, H, zoom: 150, T: inv(fromOrigin(q)), deep }); assert.ok(fills.length > 0, `${sig}: nothing at ${Math.acosh(q[2]).toFixed(2)}, and its line goes to ${reach(line).toFixed(2)}`); }
  });
  assert.ok(asked >= 12, `${asked} places`);
});

test('a strand keeps the pieces it was cut into until they are too coarse, or finer than the picture wants by a good deal', () => {
  const kept = {}, made = [], at = (px) => finerKept(kept, px, (within) => { made.push(within); return {}; });
  const first = at(900);
  assert.equal(made[0], FINE_PX / 1024);
  assert.equal(at(1000), first);
  assert.notEqual(at(1100), first);
  const near = at(8000);
  // (zoomed out again: what was made for eight times as near is let go)
  assert.equal(at(1100), near);
  assert.notEqual(at(1000), near);
  assert.deepEqual(made.map((w) => FINE_PX / w), [1024, 2048, 8192, 1024]);
});

test("the Scroll is baked about the arcs of its middle line, so its coil has no sides however near it is", () => {
  const { frame: { cx, cy, far } } = SCROLLS[0], S = scrollSpine([0.17, -0.2], 0.72, Math.PI, 1.05 * 0.72, 64), way = [0];
  for (let i = 1; i < S.pts.length; i++) way.push(way[i - 1] + Math.hypot(S.pts[i][0] - S.pts[i - 1][0], S.pts[i][1] - S.pts[i - 1][1]));
  let all = 0, off = 0;
  // (the outer side of the coil's first turn, where the scroll reaches 3,000 px. A straight piece stands half a px off there; what is left is by the bend at which the band begins to thin)
  for (let i = 1; i + 1 < S.pts.length; i++) {
    const u = way[i] / way.at(-1), a = S.pts[i - 1], b = S.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = S.half(u);
    if (u < 0.3 || u > 0.6) continue;
    all++;
    if (Math.abs(edgeAt((S.pts[i][0] + ((b[1] - a[1]) / l) * h - cx) / far, -(S.pts[i][1] - ((b[0] - a[0]) / l) * h - cy) / far)) * 3000 > 0.3) off++;
  }
  assert.ok(all > 500 && off < 0.05 * all, `${off} of ${all} places are more than 0.3 px off`);
});
