// A zoom has one place that stands still, the one under the hand, and everything else goes away from it: so it is exposed, by every painter
// and on every chart. The telemetry of Thu 24 Dec 2026 showed it was not: two in three pictures of a zoom into 632 on Riemann's sphere stood
// sharp and counted as ghosts. A sweep then found that most prints had no blur under a zoom, and that the others were smeared by the slide alone
// that brings the place under the hand back there, so that the one place that stood still was the one that was blurred.
import test from 'node:test';
import assert from 'node:assert/strict';
import { besideZoom } from '../src/exposure.js';
import { fillPlaneTapMats } from '../src/chain-gl-geom.js';
import { fillFlowTapMatsH } from '../src/fluid-gl-programs.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { measureFlatFlow } from '../src/fluid-display-flat-shut.js';
import { directSphereTaps, shutterWeight } from '../src/sphere-shutter.js';
import { exposeSphere, stepOnBall } from '../src/print-canvas.js';
import { eLog } from '../src/vendor/motion/motion-60hz.js';
import { PLANE_ID, RING_ID, PEIRCE_ID, LEE_ID, MERCATOR_ID } from '../src/chart-ids.js';
import { euclidChartGeom } from '../src/euclid-chart.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const STEP = 1 / 60;

test('a zoom, a slide and a turn made in one step are one motion about the place under the hand: on the plane it stands still at every moment', () => {
  const out = new Float64Array(4 * 12), jit = new Float64Array(4);
  for (const grown of [0.02, -0.02, 0.09, -0.2]) for (const turn of [0, 0.03, -0.2]) for (const [px, py] of [[1.6, 0.4], [-2.2, 1.9]]) {
    // (what the step made of the point (px, py), told at the size of now: it was carried off by the zoom and the turn, and the slide brought it back)
    const f = Math.exp(grown), c = Math.cos(turn), s = Math.sin(turn), S = [px - f * (c * px - s * py), py - f * (s * px + c * py)];
    const X = eLog([c, s, ...S], STEP);
    for (const [from, to] of [[0, STEP], [0, 2 * STEP], [0, STEP / 9]]) {
      fillPlaneTapMats(out, jit, X, from, to, 12, 0.5, 200, (grown * from) / STEP, (grown * to) / STEP, 0, STEP);
      for (let j = 0; j < 12; j++) {
        const [a, b, tx, ty] = out.subarray(4 * j), what = `${grown}, turned ${turn}, at ${px},${py}, moment ${j} of ${(to / STEP).toFixed(2)} steps`;
        near(a * px - b * py + tx, px, 1e-9, `${what}, x`); near(b * px + a * py + ty, py, 1e-9, `${what}, y`);
      }
    }
    // the whole step is what the page made
    fillPlaneTapMats(out, jit, X, 0, STEP, 1, 1, 200, 0, grown, 0, STEP);
    [f * c, f * s, ...S].forEach((v, k) => near(out[k], v, 1e-12, `the whole step, entry ${k}`));
  }
});

test('beside a zoom of the strip the slide goes with it: the place under the hand stands on the band too', () => {
  for (const grown of [0.03, -0.03, 0.15]) {
    near(besideZoom(0, grown), 0, 0, 'nothing at the start');
    for (const u of [0.1, 0.5, 1, 1.7]) near(Math.exp(grown * u) * (1.3 + besideZoom(u, grown) * 1.3 * -Math.expm1(grown)), 1.3, 1e-12, `${grown}, ${u} of a step`);
  }
  assert.equal(besideZoom(0.37, 0), 0.37);
  // (the slide along the strip in the fluid's maps: log(a / d) is the way, chart.js)
  const X = { k: 0, br: 0.02, bi: 0 }, one = new Float32Array(16), way = (o, j) => Math.log(o[4 * j] / o[4 * j + 3]);
  fillFlowTapMatsH(one, X, 0, 2, 4, true, 0, 1, 0.1);
  const plain = new Float32Array(16); fillFlowTapMatsH(plain, X, 0, 2, 4, true, 0, 1);
  for (let j = 0; j < 4; j++) near(way(one, j) / way(plain, j), besideZoom((j + 0.5) / 2, 0.1) / ((j + 0.5) / 2), 1e-5, `moment ${j}`);
});

test('the Jets on the plane: the pose before says the size the picture had, and their shutter goes about the point under the hand', () => {
  const W = 1376, H = 894, base = 179;
  for (const [ratio, x, y, midGoes] of [[1.03, 948, 517, false], [0.94, 300, 200, false], [1.05, 688, 447, false], [1.04, 948, 517, true]]) {
    let zoom = 1.3, V = [1, 0, 0.2, 0, 1, -0.1, 0, 0, 1], cx = W / 2, cy = H / 2;
    const disc = { get zoom() { return zoom; }, cx: () => cx, cy: () => cy, Rpx: () => 420 * zoom, get scaleE() { return base * zoom; } };
    const shutter = createFluidShutter({
      deps: { getChartKind: () => 'plane', getUhpAngle: () => 0, getRiemannView: () => null, getDisc: () => disc, getMotionShutter: () => 2 },
      loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'E' } }, standsIn: () => false, devLoop: { isPhone: false },
    });
    const pace = { openSec: 2 / 60, stepSec: STEP, frameT: STEP }, pic = () => ({ kind: 'E', Vi: V, M: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    const placeOf = (px, py, vi, z, mx, my) => { const u = (px - mx) / (base * z), v = (my - py) / (base * z); return [vi[0] * u + vi[1] * v + vi[2], vi[3] * u + vi[4] * v + vi[5]]; };
    shutter.expose(pic(), pace, W, H, null);
    const was = { V, zoom, cx, cy }, held = placeOf(x, y, V, zoom, cx, cy);
    zoom *= ratio;
    let dx = 0, dy = 0;
    if (midGoes) { dx = (x - cx) * (1 - ratio); dy = (y - cy) * (1 - ratio); cx += dx; cy += dy; }   // (a rosette kept by its point: the chart's middle goes instead)
    else { const now = placeOf(x, y, V, zoom, cx, cy); V = [1, 0, V[2] + held[0] - now[0], 0, 1, V[5] + held[1] - now[1], 0, 0, 1]; }
    const step = midGoes ? null : [1, 0, was.V[2] - V[2], was.V[5] - V[5]];
    const said = shutter.expose(pic(), pace, W, H, { zoomLogDelta: Math.log(ratio), zoomDx: dx, zoomDy: dy, ...(step && { deltaE: step }) });
    assert.ok(said && said.before, `${ratio} about ${x},${y}: exposed`);
    for (const [px, py] of [[0, 0], [W, H], [x, y], [777, 111]]) placeOf(px, py, said.before.Vi, zoom, cx, cy).forEach((v, k) => near(v, placeOf(px, py, was.V, was.zoom, was.cx, was.cy)[k], 1e-9, `${ratio}: what the pixel ${px},${py} showed a step before`));
    const ctx = { currentDomain: { rosette: true }, ensureFlowPlaneFastP: () => true, ensureShutFbos: () => true };
    const f = measureFlatFlow(ctx, { W, H, wPx: W, hPx: H, cx, cy, scaleE: base * zoom, euclidChartId: PLANE_ID, before: said.before, picToDom: pic(), shut: true, shutOpen: 1, useFastShutter: true, Ge: null }, V);
    near(f.grownE, Math.log(ratio), 1e-9, 'what the picture grew by');
    const out = new Float64Array(4 * 5); fillPlaneTapMats(out, new Float64Array(4), f.flowXE, 0, 2, 5, 0.5, base * zoom, 0, 2 * f.grownE, 0, 1);
    const u = (x - cx) / (base * zoom), v = (cy - y) / (base * zoom);
    for (let j = 0; j < 5; j++) near(Math.hypot(out[4 * j] * u - out[4 * j + 1] * v + out[4 * j + 2] - u, out[4 * j + 1] * u + out[4 * j] * v + out[4 * j + 3] - v) * base * zoom, 0, 1e-6, `${ratio}: px that the held place goes by moment ${j}`);
    const corner = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([a, b]) => Math.hypot(a - x, b - y))) * Math.abs(1 - 1 / ratio) * ratio;
    near(f.flowTravelE, corner, 0.02 * corner, `${ratio}: the farthest corner's way`);
  }
});

test('the Jets in a frieze\'s ring have a zoom about the hand, and beside it the strip\'s own slide: one motion, and the hand\'s own place stands', () => {
  const W = 1376, H = 894, V = [1, 0, 0.4, 0, 1, 0, 0, 0, 1], ctx = { currentDomain: { frieze: true, stripHalf: 1.5 }, ensureFlowPlaneFastP: () => true, ensureShutFbos: () => true };
  for (const ratio of [1.03, 0.95, 1.12]) for (const turned of [0, 0.05]) {
    const Ge = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom: 1.4 }), x = 700, y = 150, cx = 660, cy = 480, scaleE = 233;
    // (the ring's middle went away from the hand with the zoom: before it stood at x - (x - cx) / ratio. The place that stands is told from the middle of now, x to the right and y down, the other way round)
    const grown = Math.log(ratio), before = { kind: 'E', Vi: [1, 0, V[2] + turned * Ge.ringKappa, 0, 1, 0, 0, 0, 1], zoomLogDelta: grown, zoomOffsetX: cx - x, zoomOffsetY: cy - y, zoomPx: Math.abs(1 - 1 / ratio) * 700 };
    const f = measureFlatFlow(ctx, { W, H, wPx: W, hPx: H, cx, cy, scaleE, euclidChartId: RING_ID, before, picToDom: { kind: 'E', Vi: V }, shut: true, shutOpen: 1, useFastShutter: true, Ge }, V);
    near(f.grownE, grown, 0, 'what it grew by'); assert.ok(f.canFlowBlurE && f.flowTravelE >= before.zoomPx, 'and it is exposed');
    if (turned) { near(f.flowXE.k, -0.5 * turned, 1e-12, 'the ring\'s turn'); continue; }
    const out = new Float64Array(4 * 7); fillPlaneTapMats(out, new Float64Array(4), f.flowXE, 0, 2, 7, 0.5, scaleE, 0, 2 * grown, 0, 1);
    const u = (x - cx) / scaleE, v = (cy - y) / scaleE;
    for (let j = 0; j < 7; j++) near(Math.hypot(out[4 * j] * u - out[4 * j + 1] * v + out[4 * j + 2] - u, out[4 * j + 1] * u + out[4 * j] * v + out[4 * j + 3] - v) * scaleE, 0, 1e-6, `${ratio}: px that the held place goes by moment ${j}`);
  }
});

test('the Jets in the half-plane have a zoom exposed as on every chart; two fingers that slid and stop fade as one does; and a zoom of a millionth beside a slide adds nothing to its way', () => {
  let zoom = 1.4, M = [1, 0, 0, 0, 1, 0, 0, 0, 1], clock = 5000;
  const disc = { get zoom() { return zoom; }, cx: () => 400, cy: () => 300, Rpx: () => 280 * zoom, deep: () => null }, now = performance.now; performance.now = () => clock;
  const shutter = createFluidShutter({ deps: { getChartKind: () => 'uhp', getUhpAngle: () => 0, getRiemannView: () => null, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'H' } }, standsIn: () => false, devLoop: { isPhone: false } });
  const pace = { openSec: 2 / 60, stepSec: STEP, frameT: STEP }, boost = (b) => { const c = Math.sqrt(1 + b * b); return [c, 0, b, 0, 1, 0, b, 0, c]; };
  const picture = (by, slid, holding = false) => { clock += 1000 / 60; zoom *= Math.exp(by); return shutter.expose({ kind: 'H', M }, pace, 800, 600, { zoomLogDelta: by, zoomDx: 0, zoomDy: 0, holding, ...(slid && { deltaH: boost(slid) }) }); };
  try {
    picture(0, 0);
    near(picture(0.04, 0).before.zoomLogDelta, 0.04, 1e-12, 'the half-plane\'s zoom');
    // a slide of two fingers that trembles, held as it stops: it fades over two pictures. A pinch that stops is sharp at once
    for (const [trembles, fades] of [[1e-3, true], [0.05, false]]) {
      const moving = picture(trembles, 0.02, true); assert.ok(moving, 'it moves');
      const stopped = [picture(0, 0, true), picture(0, 0, true), picture(0, 0, true)].map((x) => (x ? +(x.open / moving.open).toFixed(2) : 0));
      assert.deepEqual(stopped, fades ? [0.85, 0.6, 0] : [0, 0, 0], `a zoom of ${trembles} beside the slide`);
    }
  } finally { performance.now = now; }
  // (the plane's flow, as the loop's last pictures of a pinch give it)
  const W = 1376, H = 894, ctx = { currentDomain: { rosette: true }, ensureFlowPlaneFastP: () => true, ensureShutFbos: () => true };
  for (const grown of [0, 4e-7, 1.2e-7, 2e-6]) {
    const f = Math.exp(grown), said = measureFlatFlow(ctx, { W, H, wPx: W, hPx: H, cx: W / 2, cy: H / 2, scaleE: 233, euclidChartId: PLANE_ID, before: { kind: 'E', Vi: [f, 0, 0.06, 0, f, 0, 0, 0, 1] }, picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, shut: true, shutOpen: 1, useFastShutter: true, Ge: null }, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    near(said.flowTravelE, 0.06 * 233, 0.05, `a zoom by ${grown} beside a slide of 14 px: the way`);
  }
});

test('a ball\'s step for the prints with a canvas of their own: a zoom alone has a way, a turn or a slide beside it adds its own', () => {
  const G = { cx: 688, cy: 447, Rpx: 420, S: 210, originScale: 148 }, zoom = { kind: 'S', open: 2 / 60, step: STEP, zoomLog: 0.03 }, turn = { wx: 0, wy: 1.2, wz: 0, radPerSec: 1.2 };
  const alone = stepOnBall('globe', G, zoom, STEP, 1376, 894);
  assert.equal(alone.why, ''); near(alone.travel, 0.03 * 420, 1e-9, 'the globe\'s rim'); near(alone.grown, 0.03, 0, 'the whole of it'); assert.equal(alone.angle, 0);
  near(stepOnBall('globe', G, zoom, STEP / 2, 1376, 894).grown, 0.015, 1e-12, 'a shutter of half a step');
  near(stepOnBall('stereo', G, zoom, STEP, 1376, 894).travel, 0.03 * Math.hypot(688, 447), 1e-9, 'the window\'s corner');
  const both = stepOnBall('stereo', G, { ...zoom, omega: turn }, STEP, 1376, 894);
  near(both.angle, 1.2 * STEP, 1e-12, 'the turn'); assert.ok(both.travel > 0.03 * 800 + 1.2 * STEP * 200);
  assert.deepEqual(stepOnBall('peirce', G, zoom, STEP, 1376, 894).slide, [0, 0]);
  assert.equal(stepOnBall('peirce', G, { ...zoom, zoomLog: 0 }, STEP, 1376, 894).why, 'no slide');
  assert.equal(stepOnBall('globe', G, { ...zoom, zoomLog: 0 }, STEP, 1376, 894).why, 'no turn');
  // two fingers that part also turn a little, by a third of a degree a picture, and on the sheets that is a turn of the ball: a pinch is a pinch all the same. A turn that is seen is told
  // with the slide and the zoom beside it (until Sat 26 Dec 2026 such a picture had no exposure at all: *532 on Peirce's square stood sharp under two fingers that turned it)
  const twist = (deg) => { const r = (deg * Math.PI) / 180 / STEP; return { wx: 0, wy: 0, wz: r, radPerSec: r }; }, sheets = { peirce: PEIRCE_ID, lee: LEE_ID, mercator: MERCATOR_ID };
  for (const [sheet, chartId] of Object.entries(sheets)) {
    const at = { ...G, chartId, originScale: sheet === 'peirce' ? 210 / Math.SQRT2 : 210, ox: 0.3, oy: -0.2 };
    const pinched = stepOnBall(sheet, at, { ...zoom, omega: twist(0.4), peirceVel: [0.05, 0] }, STEP, 1376, 894);
    assert.ok(!pinched.why && !pinched.sheet && pinched.mode === 2 && pinched.grown === 0.03 && pinched.slide[0] > 0, `${sheet}: with a turn of 0.4 degrees it is exposed, along its slide`);
    const turned = stepOnBall(sheet, at, { ...zoom, omega: twist(8), peirceVel: [0.05, 0] }, STEP, 1376, 894), step = 0.05 * STEP * 210;
    assert.deepEqual([turned.why, turned.mode, turned.axis, turned.sheet, turned.grown], ['', 6, [0, 0, 1], { chart: chartId, pan: [0.3, -0.2] }, 0.03], `${sheet}: and a ball that is turned on it as a turn`);
    near(turned.angle, (8 * Math.PI) / 180, 1e-12, 'by all of it'); near(turned.slide[0], step, 1e-12, 'with the slide'); near(turned.travel, pinched.travel + turned.angle * at.originScale, 1e-9, 'and as far as the pane\'s own ball goes there');
    near(stepOnBall(sheet, at, { ...zoom, zoomLog: 0, omega: twist(8) }, STEP / 2, 1376, 894).angle, (4 * Math.PI) / 180, 1e-12, `${sheet}: alone, and by a shutter of half a step`);
  }
  // a zoom's way is the farthest place's already: no more moments for the stretch toward the corner of the stereographic chart, which a turn has
  const taps = (motion, travel) => { const step = stepOnBall('stereo', G, motion, STEP, 1376, 894); return exposeSphere({ W: 1376, H: 894, ...step }, { ...G, rVis: 3.9 }, motion, travel ?? step.travel, 0).taps; };
  assert.equal(taps({ ...zoom, zoomLog: 0.012 }), Math.ceil((0.012 * Math.hypot(688, 447)) / 0.75), 'a zoom of ten pixels'); assert.equal(taps({ ...zoom, zoomLog: 0, omega: turn }), Math.ceil((1.2 * STEP * 210 * 0.5 * (1 + 3.9 ** 2)) / 0.75), 'and a turn of four, by the stretch');
});

test('a globe that is zoomed is read straight from its map, however far it goes in a step', () => {
  assert.ok(directSphereTaps(45, 2, true) === 40 && directSphereTaps(200, 2, true) === 48, 'no two moments of an ordinary pinch more than 1.2 px apart');
  near(shutterWeight(40, 0), 40, 0, 'an even step'); near(shutterWeight(4000, 0.5) / 4000, 1 / 1.5, 1e-6, 'and one with a soft end weighs a step');
  assert.equal(directSphereTaps(20, 2), 0); assert.equal(directSphereTaps(20, 2, true), 24); assert.equal(directSphereTaps(5, 1, true), directSphereTaps(5, 1)); assert.equal(directSphereTaps(0.5, 2, true), 0);
});

// ---- the pane, told and drawn in the page's order, on a stand-in card that keeps what the shutters were handed

const { createDisc } = await import('../src/disc.js'), { makeModel } = await import('../src/model.js');
const { fakeCanvas, swapGlobals } = await import('./_dom.js'), { createMockGl } = await import('./_gl-mock.js');
const W = 800, H = 600, collar = [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]];

function paneOf(t, sig, chart, subtype) {
  const none = () => {}, quiet = () => new Proxy({}, { get: (o, k) => (k === 'measureText' ? () => ({ width: 14 }) : /Gradient/.test(k) ? () => ({ addColorStop: none }) : none), set: () => true }), told = {}, box = () => ({ left: 0, top: 0, width: W, height: H });
  const { gl } = createMockGl({ uniforms: 'program', tagOf: (src) => (/uniform vec2 uZoomSpan|uJitStep/.test(src) ? 'shutter' : 'other'), own: () => ({
    ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4, LINEAR_MIPMAP_LINEAR: 0x2703, SRGB8_ALPHA8: 0x8c43, TRIANGLE_STRIP: 5, isContextLost: () => false, getExtension: () => null, getParameter: () => 4096, pixelStorei: none, generateMipmap: none,
    deleteBuffer: none, scissor: none, enableVertexAttribArray: none, vertexAttribPointer: none, vertexAttribDivisor: none, drawArraysInstanced: none, drawElements: none, drawElementsInstanced: none, uniformMatrix4fv: none }) });
  // (the first pass of a picture is the one that goes over the whole exposure)
  for (const k of ['uniform1i', 'uniform1f', 'uniform2f', 'uniform4f', 'uniform4fv']) { const was = gl[k]; gl[k] = (loc, ...v) => { if (loc?.p?.tag === 'shutter' && !(loc.name in told)) told[loc.name] = v.length === 1 && v[0]?.length ? [...v[0]] : v; return was(loc, ...v); }; }
  const canvas = fakeCanvas({ gl, ctx2d: quiet, width: W, height: H, className: 'chain-gl', getBoundingClientRect: box }), overlay = fakeCanvas({ ctx2d: quiet, width: W, height: H, parentElement: canvas.parentElement, without: ['style', 'remove'], getBoundingClientRect: box });
  const page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 1, addEventListener: none, matchMedia: () => ({ matches: false }) }, Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} quadraticCurveTo() {} rect() {} } });
  t.after(page.restore);
  let clock = 2000; t.mock.method(globalThis.performance, 'now', () => clock);
  const disc = createDisc(overlay), model = makeModel(sig), kind = model.kind;
  disc.kind = kind; if (subtype) disc.setEuclidSubtype(subtype); if (subtype === 'rosette') disc.setWhole(3.2); disc.setChart(chart); disc.cx();
  /** A picture `ms` after the last one, with the frame's motion beside a zoom, or none. (`more`: what the page says otherwise of the draw) */
  const draw = (motion = null, ms = 1000 / 60, more = {}) => {
    clock += ms; for (const k of Object.keys(told)) delete told[k];
    disc.setChart(chart); disc.draw({ kind, chart, print: 'chain', model, colors: ['#18a'], names: [null], collar, scene: { cones: [], lines: [], rims: [], funnels: [] }, motion, useDomainGL: false, zoom: disc.zoom, ...more });
    return disc.blurInfo();
  };
  /** On the plane: how far the first pass's last moment reads the pixel (x, y) from itself, px. */
  const readsAside = (x, y) => {
    const [cx, cyUp, s] = told.uRect, n = told.uTaps[0], [a, b, tx, ty] = told.uTapsMat.slice(4 * (n - 1), 4 * n), u = (x - cx) / s, v = (H - y - cyUp) / s;
    return Math.hypot(a * u - b * v + tx - u, b * u + a * v + ty - v) * s;
  };
  return { disc, draw, told, readsAside };
}
const slide = (x, y) => ({ kind: 'E', X: { k: 0, br: x / STEP, bi: y / STEP }, open: 2 * STEP, step: STEP, shutter: 2, frameT: STEP, gate: 0, taps: 12, tent: true, lattice: null });

test('a rosette in the plane is kept by its point, and a zoom about the hand carries that along: the hand\'s own place is read where it is', (t) => {
  const p = paneOf(t, '5.', 'plane', 'rosette');
  p.draw();
  for (const by of [1.03, 0.97, 1.09]) {
    p.disc.setZoomAbout(p.disc.zoom * by, 620, 220);
    assert.ok(p.draw().blurActive, `${by}: exposed`); near(p.readsAside(620, 220), 0, 1e-3, `${by} about 620,220, px`);
    assert.ok(p.readsAside(100, 500) > 200 * Math.abs(1 - 1 / by), `${by}: and the far side goes`);
  }
});

// (his question of Sat 26 Dec 2026, 13:41, "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?": under a zoom every print in a frieze's ring stood sharp, for the exposure knew only its turn)
test('a zoom in a frieze\'s ring is exposed about the hand, with the ring\'s own turn beside it', (t) => {
  const p = paneOf(t, '22i', 'ring', 'frieze'), turn = (angle) => ({ ...slide(0, 0), X: { k: -0.5 * angle / STEP, br: 0, bi: 0 } });
  assert.ok(p.disc.exposesZoom('E'), 'it has a shutter for one');
  p.draw();
  for (const by of [1.03, 0.95, 1.1]) {
    p.disc.setZoomAbout(p.disc.zoom * by, 420, 150);
    assert.ok(p.draw().blurActive, `${by}: exposed`); near(p.readsAside(420, 150), 0, 1e-3, `${by}: the hand\'s place, px`);
    assert.ok(p.readsAside(400, 560) > 300 * Math.abs(1 - 1 / by), `${by}: and the far side of the ring goes`);
    p.disc.setZoomAbout(p.disc.zoom / by, 420, 150);
    assert.ok(p.draw(turn(0.04)).blurActive, 'with a turn beside it');
    const [a, b] = p.told.uTapsMat.slice(4 * (p.told.uTaps[0] - 1)), u = (p.told.uTaps[0] - 1) / p.told.uTaps[0];
    near(Math.hypot(a, b), by ** -u, 2e-3, 'it grew'); near(Math.atan2(b, a), -0.04 * u, 2e-3, 'and turned');
  }
  p.draw(null, 500); assert.ok(!p.draw().blurActive, 'and at rest it is sharp');
});

test('on Riemann\'s sphere and the projective disc a painted picture goes through the shutter of those charts, under a drag, a turn and a zoom', (t) => {
  for (const chart of ['riemann', 'proj']) {
    const p = paneOf(t, '632', chart, 'wallpaper'), ways = { drag: slide(0.05, 0.02), ball: { ...slide(0, 0), omega: { wx: 0, wy: 3, wz: 0.5, radPerSec: Math.hypot(3, 0.5) } } };
    p.draw(); assert.ok(!p.draw().blurActive, `${chart}: sharp at rest`);
    // (its program is made by the first who asks)
    for (const [name, motion] of Object.entries(ways)) {
      const goes = chart === 'riemann' || name === 'drag', got = p.draw(motion);
      assert.equal(got.blurActive, goes, `${chart}, ${name}`); if (goes) { assert.equal(p.told.uRect[3], chart === 'proj' ? 1 : 2, 'by its own geometry'); assert.equal(p.disc.renderPath(), '2d-blur'); }
    }
    p.disc.setZoomAbout(1.04, 620, 220); assert.ok(p.draw().blurActive, `${chart}: a zoom`);
    // (the place is told in the shutter's own unit from its own place: uRect, px from the left and from the foot, and the px of the unit)
    const { uRect: at, uZoomPivot: by } = p.told; near(at[0] + by[0] * at[2], 620, 1e-3, 'about the hand'); near(p.disc.rect().height - at[1] - by[1] * at[2], 220, 1e-3, 'about the hand');
    p.draw(); assert.ok(!p.draw().blurActive && p.disc.renderPath() === '2d', 'and sharp once it rests');
    // (zoomed in on, the ball's own middle is thirty thousand million px off, and a card has no digits for a place of the picture beside it: until it was told a near one a drag took all that lay outside the pane from one spot)
    if (chart === 'riemann') for (const zoom of [1e4, 1e8]) {
      p.disc.setZoomAbout(zoom, 420, 300); p.draw(null, 500); assert.ok(p.draw({ ...slide(0, 0), omega: { wx: 0, wy: 12 / p.disc.Rpx() / STEP, wz: 0, radPerSec: 12 / p.disc.Rpx() / STEP } }).blurActive, `${zoom} times: a drag`);
      assert.ok(Math.hypot(...p.told.uZoomPivot) < 1e4, `${zoom} times: what the zoom, of which there is none, goes about is ${p.told.uZoomPivot}`);
    }
  }
});

// (the Clocks and the Scrolls have a shutter of their own on Riemann's sphere, and the page says of a fluid alone that its marks are to be exposed: exposeGenerators is false for these two)
test('a rosette\'s marks go through that shutter as well, over the Clocks, which expose themselves there, and over what he drew, with the drawing', (t) => {
  const p = paneOf(t, '5.', 'riemann', 'rosette'), ball = { ...slide(0, 0), omega: { wx: 0, wy: 3, wz: 0.5, radPerSec: Math.hypot(3, 0.5) } };
  const over = { fluid: true, collar: null, marks: true, exposeGenerators: false, scene: { cones: [{ f: 0, p: [0.6, 0.2, 1], order: 5, T: [1, 0, 0.6, 0, 1, 0.2, 0, 0, 1] }], lines: [], rims: [], funnels: [] }, orders: [5] };
  for (const [name, under] of [['the Clocks', { underPaint: () => {} }], ['a drawing', { underPaint: () => {}, underLent: true, underPast: 3 }]]) {
    const heard = [], more = { ...over, ...under, onGeneratorDraw: (drawn, exposed) => heard.push(drawn && exposed) };
    p.draw(null, 500, more); assert.ok(!p.draw(null, 16, more).blurActive && p.disc.renderPath() === '2d', `${name}: sharp at rest`);
    heard.length = 0;
    assert.ok(p.draw(ball, 16, more).blurActive, `${name}: exposed as the ball turns`); assert.equal(p.disc.renderPath(), '2d-blur'); assert.equal(p.told.uRect[3], 2, 'by the ball\'s own geometry');
    assert.deepEqual(heard, [true], `${name}: and the page is told so`); assert.equal(p.told.uPast[0], under.underPast || 0, 'with how far ink stands over the edge');
  }
});

test('the first picture of a zoom from rest has the zoom and the slide beside it, however long the picture had stood', (t) => {
  const p = paneOf(t, '632', 'plane', 'wallpaper');
  for (const ms of [17, 700, 90000]) for (const by of [1.02, 1.12]) {
    p.disc.setZoom(1); p.draw(); p.draw(null, 500);
    p.disc.setZoomAbout(by);                                 // (about the middle, and the slide brings the place under the hand back)
    const s = p.disc.scaleE, x = (620 - p.disc.cx()) / s, y = (p.disc.cy() - 220) / s;
    assert.ok(p.draw(slide(x * (1 - by), y * (1 - by)), ms).blurActive); near(p.readsAside(620, 220), 0, 1e-3, `${by}, ${ms} ms after the last picture, px`);
  }
});

test('a zoom that the page sets is a leap and no way to show: Reload under Play exposes Play\'s step alone, and nothing where nothing plays', (t) => {
  for (const [sig, chart, sub] of [['632', 'plane', 'wallpaper'], ['3333', 'disc']]) {
    const p = paneOf(t, sig, chart, sub), play = sub ? slide(0.02, 0) : { ...slide(0.02, 0), kind: 'H' };
    p.disc.setZoomAbout(3); p.draw(play); p.draw(play);
    p.disc.setZoom(1); p.disc.setViewOffset(0, 0);
    assert.ok(p.draw(play).blurActive, `${chart}: Play goes on`);
    if (sub) { const [a, b] = p.told.uTapsMat.slice(4 * (p.told.uTaps[0] - 1)); near(Math.hypot(a, b), 1, 1e-6, 'nothing grows in it'); } else assert.deepEqual(p.told.uZoomSpan, [0, 0]);
    p.disc.setZoomAbout(3); p.draw(); p.disc.setZoom(1); p.disc.setViewOffset(0, 0);
    assert.ok(!p.draw().blurActive, `${chart}: and with nothing beside it the leap is sharp`);
  }
});

test('a zoom that dies away is itself to the last picture, far in too: what stands in the window is smeared by the way that it goes, and by no more', (t) => {
  // (a notch of the wheel, the pointer by the rim at 14 times: the disc's middle is thousands of px away, and goes by a px a picture as the zoom goes by some ten thousandths. Told as a hand's slide of the whole picture it was a zoom by more, about
  // another place, and what lay in the middle of the window went soft again for a quarter of a second)
  const steps = Array.from({ length: 22 }, (_, i) => 0.03 * 0.7 ** i), places = [[0, 0], [W, 0], [W / 2, H / 2], [100, 500], [W, H]], way = ([x, y], [px, py], log) => Math.hypot(x - px, y - py) * Math.abs(Math.expm1(-log));
  for (const [sig, chart, sub, z] of [['3333', 'disc', undefined, 14], ['3333', 'klein', undefined, 14], ['632', 'proj', 'wallpaper', 7.5], ['632', 'riemann', 'wallpaper', 160]]) {
    const p = paneOf(t, sig, chart, sub), { disc, told } = p, hand = [disc.cx() + 0.93 * disc.Rpx(), 280];
    // (where the zoom leaves the picture: in the rim's radii from the middle, or, by a flat surface's globes, in the shutter's own unit from its own place: uRect, px from the left and from the foot, and the px of the unit)
    const aboutNow = () => { const [x, y] = told.uZoomPivot, [left, foot, unit] = told.uRect; return sub ? [left + x * unit, disc.rect().height - foot - y * unit] : [x * disc.Rpx() + disc.cx(), disc.cy() - y * disc.Rpx()]; };
    p.draw();
    while (disc.zoom < z) disc.setZoomAbout(disc.zoom * 1.1, ...hand); p.draw(); p.draw(null, 500); let exposed = 0;
    for (const by of steps) {
      disc.setZoomAbout(disc.zoom * Math.exp(by), ...hand); if (!p.draw().blurActive) continue; exposed++;
      const about = aboutNow(), off = Math.max(...places.map((q) => way(q, about, told.uZoomSpan[1]) - way(q, hand, by)));
      assert.ok(off < 0.05, `${sig} on ${chart} at ${disc.zoom.toFixed(1)} times, a step by ${by.toExponential(1)}: a place in the window is smeared by ${off.toFixed(2)} px more than it goes`);
    }
    assert.ok(exposed > 3 && exposed < 14, `${sig} on ${chart}: ${exposed} of its pictures are exposed, and the last ones are sharp`);
    // (and a hand that takes the picture along meanwhile, by Alt, has the exposure of its way)
    p.draw(null, 500); disc.setZoomAbout(disc.zoom * Math.exp(4e-5), ...hand); disc.shiftBy(-18, 6); assert.ok(p.draw().blurActive, `${sig} on ${chart}: a slide beside the last of a zoom`);
    const about = aboutNow(), goes = way([about[0] + Math.hypot(18, 6) / told.uZoomSpan[1], about[1]], about, told.uZoomSpan[1]); near(goes, Math.hypot(18, 6), 0.1, 'by a zoom about a place so far off that it is one');
  }
  // the fluids' shutter, by the hand's own account
  let zoom = 14, cx = -3300, cy = 300, clock = 5000; const now = performance.now, hand = [660, 280], R = 282, pace = { openSec: 2 / 60, stepSec: STEP, frameT: STEP }, disc = { get zoom() { return zoom; }, cx: () => cx, cy: () => cy, Rpx: () => R * zoom, deep: () => null };
  const shutter = createFluidShutter({ deps: { getChartKind: () => 'disc', getUhpAngle: () => 0, getRiemannView: () => null, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'H' } }, standsIn: () => false, devLoop: { isPhone: false } });
  const picture = (by, slid = [0, 0]) => { const f = Math.exp(by), was = [cx, cy]; clock += 1000 / 60; zoom *= f; cx = hand[0] + f * (cx - hand[0]) + slid[0]; cy = hand[1] + f * (cy - hand[1]) + slid[1]; return shutter.expose({ kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, pace, W, H, { zoomLogDelta: Math.log(f), zoomDx: cx - was[0], zoomDy: cy - was[1] }); };
  performance.now = () => clock;
  try {
    picture(0); let exposed = 0;
    for (const by of steps) { const said = picture(by); if (!said) continue; exposed++; near(said.before.zoomLogDelta, by, 1e-12, 'the Jets: the zoom of the step'); near(cx - said.before.zoomOffsetX, hand[0], 1e-6, 'about the hand'); }
    assert.ok(exposed > 3 && exposed < 14, `the Jets: ${exposed} of its pictures are exposed`);
    const said = picture(4e-5, [-18, 6]); assert.ok(said, 'and a slide beside the last of it is'); near(said.before.zoomLogDelta * Math.hypot(said.before.zoomOffsetX, said.before.zoomOffsetY), Math.hypot(18, 6), 0.4, 'by its way');
  } finally { performance.now = now; }
});

test('a size read anew in the middle of a pinch forgets nothing where it is the same size; the way into the deep camera and out of it stands sharp', (t) => {
  const p = paneOf(t, '3333', 'disc'), turn = { ...slide(0.01, 0.005), kind: 'H' };
  p.draw();
  p.disc.setZoomAbout(1.03, 620, 220); p.disc.invalidateSize(); p.draw(turn);
  assert.ok(p.told.uZoomSpan[1] > 0.01, `the zoom is in it: ${p.told.uZoomSpan}`);
  near(p.told.uZoomPivot[0] * p.disc.Rpx() + p.disc.cx(), 620, 1e-6, 'about the hand'); near(p.disc.cy() - p.told.uZoomPivot[1] * p.disc.Rpx(), 220, 1e-6, 'about the hand');
  // (as page-camera.js leaves it: the last picture was the deep camera's, the zoom is put back to where a chart has it, and the hand's step goes on from there)
  const deep = { mode: 1, logZ: Math.log(16.4), h0Px: 400, nx: 1, ny: 0, vRefPx: 400, scalePx: 400 }, pictures = [];
  p.disc.setDeep(deep); pictures.push(p.draw(turn).blurActive); p.disc.setDeep(null); p.disc.setZoom(15.6); p.disc.setZoomAbout(15.4, 620, 220); pictures.push(p.draw(turn).blurActive);
  p.disc.setZoomAbout(15, 620, 220); pictures.push(p.draw(turn).blurActive);
  assert.deepEqual(pictures, [false, false, true], 'into it, out of it, and on');
});

test('a zoom fades at both ends from the speed at which a drag does', (t) => {
  const p = paneOf(t, '632', 'plane', 'wallpaper');
  for (const px of [6, 16, 24, 40]) {
    const by = 1 / (1 - px / 460);                           // (the pane takes 460 px of the 500 to a corner for the farthest place)
    p.disc.setZoom(1); p.draw(null, 500); let zoomed, dragged;
    for (let i = 0; i < 3; i++) { p.disc.setZoomAbout(p.disc.zoom * by); zoomed = p.draw(); }
    p.draw(null, 500); for (let i = 0; i < 3; i++) dragged = p.draw(slide(px / p.disc.scaleE, 0));
    near(zoomed.blurSteps, dragged.blurSteps, 0.12, `${px} px in a step: the length of the exposure, in steps`);
  }
});

test('a ball that is zoomed out is told as far as its farthest place goes: the window\'s corner on the charts without a rim, and the rim on the others', (t) => {
  const p = paneOf(t, '*532', 'stereo'), shown = (chart, by) => {
    p.disc.setZoom(0.36); p.disc.setChart(chart);
    const picture = () => { const o = { kind: 'S', sphereChart: chart, scene: { cones: [], lines: [], rims: [], funnels: [], corners: [], pieces: [] }, collar: [], colors: ['#18a'], names: [null], orders: [], marks: false, underPaint() {}, motion: null, zoom: p.disc.zoom }; try { p.disc.draw(o); } catch { /* (the ball itself needs more than this stand-in has; what it is told is there) */ } return o.shown; };
    picture(); p.disc.setZoomAbout(p.disc.zoom * by); return picture()?.zoomTravelPx || 0;
  };
  const corner = Math.hypot(W / 2, H / 2), grown = 1 - 1 / 1.006, rim = 0.94 * 0.5 * H * 0.36 * 1.006;
  for (const chart of ['stereo', 'peirce', 'lee', 'mercator']) near(shown(chart, 1.006), 2 * grown * corner, 0.02, `${chart}: over the two steps that the shutter is open`);
  assert.equal(shown('globe', 1.006), 0, 'the rim of a small globe goes 0.6 px, and there it is a still one'); near(shown('globe', 1.02), 2 * (1 - 1 / 1.02) * rim * 1.02 / 1.006, 0.05, 'and by 2 % 2 px');
});

test('what the next picture\'s step is can be looked at before it is drawn: the zoom and its place, and nothing is noted by the look', (t) => {
  const p = paneOf(t, '3333', 'disc');
  p.draw(); p.disc.setZoomAbout(1.03, 620, 220);
  const step = p.disc.zoomStep(null), { zoomLog, zoomAbout: [x, y], zoomTravelPx, open } = step;
  near(zoomLog, Math.log(1.03), 1e-12, 'the hand\'s zoom'); near(p.disc.cx() + x, 620, 1e-9, 'about its place'); near(p.disc.cy() + y, 220, 1e-9, 'about its place');
  assert.ok(open === STEP && zoomTravelPx > 10, 'over the step and no longer');
  assert.deepEqual(p.disc.zoomStep(null), step, 'looked at twice');
  assert.ok(p.draw().blurActive, 'and the picture has it still'); near(p.told.uZoomSpan[1], Math.log(1.03), 1e-6, 'the whole step');
  assert.equal(p.disc.zoomStep(null), null, 'and the next one has none');
});

// The Commas on a disc are drawn by a pane of their own (page-pane.js), under the page's. It stood in the middle of the window whatever the hand did: a wheel
// at 260 px from the middle had the commas and the names over them 570 px apart by three times the size (found by a reader, Thu 24 Dec 2026).
test('the pane of the Commas stands where the page\'s disc stands, and its shutter has the zoom: about the hand\'s place, and as wide as the disc was', async (t) => {
  const { createPattern } = await import('../src/vendor/motion/pattern-ext.js'), { tileOf } = await import('../src/pane.js'), { settle } = await import('../src/model.js'), { createProxyMockGl } = await import('./_gl-mock.js');
  const gl = createProxyMockGl(), told = {}, made = [], flat = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}) });
  gl.uniform4f = (at, ...v) => { if (at) told[at.name] = v; };
  const over = fakeCanvas({ ctx2d: () => flat, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1376, height: 894 }) });
  const page = swapGlobals({
    document: { addEventListener() {}, createElement: () => { const c = fakeCanvas({ gl, ctx2d: () => flat }); made.push(c); return c; } },
    window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) }, Path2D: class { moveTo() {} lineTo() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} },
  });
  t.after(() => page.restore());
  t.mock.timers.enable({ apis: ['setTimeout'] });             // (it fills in what a moving picture left out some time after)
  let at = { cx: 688, cy: 447, R: 420 };
  const pane = createPattern(over, { externalPacer: true, stands: () => at }), m = makeModel('3333');
  settle(m);
  const { D, A } = tileOf(m), own = made.find((c) => c.className === 'pat-gl');
  pane.set({ D, A, design: () => [{ pts: [[0, 0, 1], [0.1, 0, Math.hypot(1, 0.1)], [0, 0.1, Math.hypot(1, 0.1)]] }], bare: false, center: [0, 0, 1] });
  for (const f of [1.03, 0.96]) {
    const was = at, P = [948, 517]; at = { cx: P[0] + f * (was.cx - P[0]), cy: P[1] + f * (was.cy - P[1]), R: was.R * f };
    pane.setView(pane.getView(), { moving: true, sync: true, motion: { kind: 'H', X: { k: 0, br: 0, bi: 0 }, open: 2 * STEP, step: STEP, frameT: STEP, gate: 0, taps: 12, zoomLog: Math.log(f), zoomTravelPx: 2 * Math.abs(1 - 1 / f) * 700, zoomAbout: [P[0] - at.cx, P[1] - at.cy] } });
    assert.ok(pane.state().blurActive, `${f}: exposed`);
    const left = parseFloat(own.style.left), top = parseFloat(own.style.top), [grows, x, y] = told.uZoom;
    near(left + told.uGeom[0], at.cx, 1e-9, `${f}: the middle`); near(top + told.uGeom[1], at.cy, 1e-9, `${f}: the middle`); near(told.uGeom[2], at.R, 1e-9, `${f}: its size`);
    near(grows * STEP, Math.log(f), 1e-9, `${f}: a step's growth`); near(at.cx + x * at.R, P[0], 1e-9, `${f}: the place that stands`); near(at.cy - y * at.R, P[1], 1e-9, `${f}: the place that stands`);
    assert.ok(left <= was.cx - was.R && left + parseFloat(own.style.width) >= Math.min(1376, was.cx + was.R), `${f}: the disc of the picture before is on the canvas whole`);
  }
  // (a turn alone has no zoom told, and one that nobody blurs is sharp)
  pane.setView(pane.getView(), { moving: true, sync: true, motion: { kind: 'H', X: { k: 0, br: 2, bi: 0 }, open: 2 * STEP, step: STEP, frameT: STEP, gate: 0, taps: 12 } });
  assert.ok(pane.state().blurActive); assert.equal(told.uZoom[0], 0);
  assert.match(await (await import('node:fs/promises')).readFile(new URL('../src/page-pane.js', import.meta.url), 'utf8'), /const stands = \(\) => \{ const d = deps\.getDisc\(\); return d && !d\.deep\(\) \? \{ cx: d\.cx\(\), cy: d\.cy\(\), R: d\.Rpx\(\) \} : null; \};[^]*createPattern\(canvas, \{ canWheel: \(\) => true, externalPacer: true, stands \}\)/);
});
