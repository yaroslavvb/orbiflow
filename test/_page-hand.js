// _page-hand.js — the page's own hand on a hyperbolic picture, in plain Node: its camera (src/page-camera.js), its account of the frame (src/camera-accumulator.js, src/page-motion.js) and its pane (src/disc.js), over a
// stand-in card that keeps what the pane's shutter is handed. So a test asks of a picture how far each of its places came since the one before, and where the shutter reads it (chain-gl-deep.test.js).
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { FLOW_DEEP_FS } from '../src/chain-gl-deep.js';
import { FLOW_CHART_FS, FLOW_DISC_FAST_FS } from '../src/chain-gl-shaders.js';
import { projectInto, toBand, unproject } from '../src/chart.js';
import { createDisc } from '../src/disc.js';
import { ORIGIN, apply, inv, mul } from '../src/hyp.js';
import { makeModel, settle } from '../src/model.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageMotion } from '../src/page-motion.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

const STEP = 1 / 60;

/**
 * A surface on a pane of W by H px, with the page's camera, for the test `t`. `hand(by, x, y)`: a zoom about a place; `slide(dx, dy)`: of the plane, px; `picture()`: the page draws one, and how its shutter opened; `went(x, y)`: how far what stood there in the picture
 * before has come; `reads(x, y)`: how far the last moment of the shutter's first pass reads that pixel from itself (by), and which share of the step it is.
 */
export function pageOn(t, sig, chart, { turn = 0, W = 900, H = 620 } = {}) {
  const none = () => {}, quiet = () => new Proxy({}, { get: (o, k) => (k === 'measureText' ? () => ({ width: 14 }) : /Gradient/.test(k) ? () => ({ addColorStop: none }) : none), set: () => true }), told = {}, box = () => ({ left: 0, top: 0, width: W, height: H });
  const { gl } = createMockGl({ uniforms: 'program', tagOf: (src) => (/uZoomSpan|uJitStep|uPivot/.test(src) && /uTapPhase|uJitStep/.test(src) ? 'shutter' : 'other'), own: () => ({
    ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4, LINEAR_MIPMAP_LINEAR: 0x2703, SRGB8_ALPHA8: 0x8c43, TRIANGLE_STRIP: 5, isContextLost: () => false, getExtension: () => null, getParameter: () => 4096, pixelStorei: none, generateMipmap: none,
    deleteBuffer: none, scissor: none, enableVertexAttribArray: none, vertexAttribPointer: none, vertexAttribDivisor: none, drawArraysInstanced: none, drawElements: none, drawElementsInstanced: none, uniformMatrix4fv: none }) });
  // (the first pass of a picture is the one that goes over the whole exposure)
  for (const k of ['uniform1i', 'uniform1f', 'uniform2f', 'uniform4f', 'uniform1fv', 'uniform4fv']) { const was = gl[k]; gl[k] = (loc, ...v) => { if (loc?.p?.tag === 'shutter' && !(loc.name in told)) told[loc.name] = v.length === 1 && v[0]?.length ? [...v[0]] : v.length === 1 ? v[0] : v; return was?.(loc, ...v); }; }
  const canvas = fakeCanvas({ gl, ctx2d: quiet, width: W, height: H, className: 'chain-gl', getBoundingClientRect: box }), overlay = fakeCanvas({ ctx2d: quiet, width: W, height: H, parentElement: canvas.parentElement, without: ['style', 'remove'], getBoundingClientRect: box });
  const globals = swapGlobals({
    document: { createElement: () => canvas, documentElement: { classList: { contains: () => false } }, getElementById: () => null, querySelector: () => null }, window: { devicePixelRatio: 1, addEventListener: none, matchMedia: () => ({ matches: false }) },
    Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} quadraticCurveTo() {} rect() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame: none,
  });
  t.after(globals.restore);
  let clock = 2000; const mocked = t.mock.method(globalThis.performance, 'now', () => clock); t.after(() => mocked.mock.restore());
  const disc = createDisc(overlay), m = makeModel(sig), camAcc = createCameraAccumulator(), all = new Proxy({}, { get: () => none }); let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  disc.kind = 'H'; disc.setChart(chart, turn); disc.cx();
  const view = { m, chartKind: chart, patZoom: 1, patLogZoom: 0, uhpAngle: turn, home: ORIGIN.slice(), gone: [1, 0, 0, 0, 1, 0, 0, 0, 1], trip: 0, moves: 0, movedAt: 0, bandDepth: 0 }, page = { view, hand: { inTick: false, glide: null }, choice: { pv: null }, pane: {}, print: { kind: 'chain' } };
  const hears = (S) => { gone = mul(S, gone); }, camera = createPageCamera({
    page, ask: { activeSphereChart: none, activeEuclidChart: none, lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => Infinity, clampPatZoom: (z) => Math.max(0.35, z) },
    parts: {
      disc, fluid: all, url: all, cuts: all, play: { getPlay: () => null, ride: hears, reframe: hears }, layout: { shown2: () => true }, print: { lent: () => false }, charts: { bandNow: () => view.bandDepth, bandBack: () => null }, pane: { pane: all, settleAll: () => settle(m), panePush: none }, meters: { governor: all },
      loop: { camAcc, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: () => camAcc.beforePan({}), torusPrint: {} }, openHand: all, aim: { railUhp: (a, b) => b, aimedDisc: () => null, railAlong: () => null, aims: () => false, aim: {}, aimKept: none, aimNow: none },
    },
  });
  const { buildFrameMotion } = createPageMotion({ page, activeEuclidChart: none, getSphereChart: none, motionPacer: { getConfig: () => ({ shutter: 2, gate: 0 }) }, disc, camAcc });
  let was = null, before = null;
  /** A picture that says where it was read, css px from the left top corner. */
  const places = ([u, v]) => [u * W, (1 - v) * H, 0, 1];
  return {
    disc, view, camera, told, z: () => Math.exp(view.patLogZoom), mode: () => disc.deep()?.mode || 0,
    hand: (by, x, y) => camera.zoomPattern(Math.exp(by), x, y, by),
    slide(dx, dy) {
      // (in the hand's own coordinates: a straight chart has others than the disc, hand-chart.js)
      const G = disc.hypGeom(), at = (x, y) => (G.deep || (chart !== 'uhp' && chart !== 'band') ? disc.toPoint(x, y).z : chart === 'uhp' ? [(x - G.cx) / G.S, (G.y0 - y) / G.S] : toBand(disc.toPoint(x, y).p));
      camera.movePattern(at(W / 2, H / 2), at(W / 2 + dx, H / 2 + dy), true, true);
    },
    picture(more = {}) {
      clock += 1000 / 60; for (const k of Object.keys(told)) delete told[k];
      camAcc.beginFrame({});
      disc.setChart(chart, turn);
      disc.draw({ kind: 'H', chart, uhpAngle: turn, print: 'chain', model: m, colors: ['#18a'], names: [null], collar: [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]], scene: { cones: [], lines: [], rims: [], funnels: [] },
        motion: buildFrameMotion({ openSec: 2 * STEP, stepSec: STEP, frameT: STEP, taps: 12 }), useDomainGL: false, zoom: disc.zoom, rest: false, ...more });
      const G = disc.hypGeom(); was = { G: before?.G, gone: before?.gone }; before = { G, gone: gone.slice() };
      return disc.blurInfo();
    },
    went(x, y) { const at = was.G && unproject(was.G, x, y); if (!at) return null; const [a, b] = projectInto(disc.hypGeom(), apply(mul(gone, inv(was.gone)), at.p), [0, 0, 0]); return [a - x, b - y]; },
    reads(x, y) {
      const n = told.uTaps, text = 'uPivot' in told ? FLOW_DEEP_FS : 'uUhp' in told ? FLOW_CHART_FS : FLOW_DISC_FAST_FS, sh = shader(text), fours = (v) => Array.from({ length: v.length / 4 }, (_, i) => v.slice(4 * i, 4 * i + 4)), one = { ...told, uSrc: places, uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uApplyRim: 0 };
      for (const k of ['uTapsMat', 'uWay']) if (told[k]) one[k] = fours(told[k]);
      // (its last moment alone: for the pass that tells its moments one by one, that one's own numbers)
      const last = (n - 1 + told.uTapPhase) / n;
      if (one.uTapsMat) { one.uTapsMat = one.uTapsMat.slice(n - 1); one.uZoomSpan = [told.uZoomSpan[0] + last * (told.uZoomSpan[1] - told.uZoomSpan[0]), 0].fill(0, 1); one.uZoomSpan = [one.uZoomSpan[0], one.uZoomSpan[0]]; } else one.uTapPhase = last;
      const o = (sh.set({ ...one, uTaps: 1 }), sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o);
      return { by: [o[0] - x, o[1] - y], share: last };
    },
  };
}
