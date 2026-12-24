// Far in on Riemann's sphere, where the ball's own middle and its edge are thousands of px outside the picture (n-1218-100234: up to a
// thousand times, by the place under the hand). Whoever draws a flat surface there or measures it goes by what is in the picture: the
// Fluid's shutter, its window of finer ink, what the page is told of the ink's fineness, the Clocks' painter, and the end of Unfold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { euclidChartGeom, euclidScaleAt, euclidZoomEnd, projectEuclid, spinRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { onBall } from '../src/chart-common.js';
import { RIEMANN_ID } from '../src/chart-ids.js';
import { euclidChartTravelPx } from '../src/fluid-display-chart-shut.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { placeFlatWindow } from '../src/fluid-display-flat-child.js';
import { snapZoomWindow } from '../src/fluid-zoom-gl.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { baseFluidDomain, tcSetRetryMs } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { quatToMat3 } from '../src/sphere.js';
import { createClocksView } from '../src/clocks-view.js';
import { createTorusPrint } from '../src/torus-print.js';
import { createPageState } from '../src/page-state.js';
import { createProxyMockGl } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';

tcSetRetryMs(0);
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], IPAD = [1376, 894], LAPTOP = [1705, 1082];
/** The ball of the address that waits for his look: the plane's infinity a little right of the middle. */
const BALL = quatToMat3([0.9830407, 0, -0.1525878, 0.1017252]);
const infinityOf = (R) => [-R[2], -R[5], -R[8]];
/** Riemann's sphere `zoom` times as large with its place `p` (in radii from the ball's middle, up) at (x, y) of the picture. */
function standing([W, H], zoom, R, p, x = W / 2, y = H / 2) {
  const G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom, riemannView: R });
  return { ...G, cx: x - p[0] * G.Rpx, cy: y + p[1] * G.Rpx };
}
/** How far a place of the picture goes at the most between two such pictures, px. */
function shownWay(now, was, [W, H]) {
  let most = 0;
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
    const x = (W * i) / 24, y = (H * j) / 24, p = onBall((x - now.cx) / now.Rpx, (now.cy - y) / now.Rpx);
    if (!p[2]) continue;
    const R = now.riemannView, B = was.riemannView, q = [0, 1, 2].map((k) => R[k] * p[0] + R[3 + k] * p[1] + R[6 + k] * p[2]);
    const [u, v] = [0, 1].map((k) => B[3 * k] * q[0] + B[3 * k + 1] * q[1] + B[3 * k + 2] * q[2]);
    most = Math.max(most, Math.hypot(was.cx + u * was.Rpx - x, was.cy - v * was.Rpx - y));
  }
  return most;
}

test('two fingers that part and turn a little: the Fluid\'s shutter is as long as the way of the picture, and not of the ball\'s far edge', () => {
  const at = infinityOf(BALL), part = Math.exp(0.004);
  for (const zoom of [8, 50, 200, 1000]) for (const deg of [0.03, 0.1]) {
    const was = standing(IPAD, zoom / part, BALL, at, 708, 417), held = onBall((708 - was.cx) / was.Rpx, (was.cy - 417) / was.Rpx);
    const now = standing(IPAD, zoom, spinRiemannView(BALL, (deg * Math.PI) / 180, held), at, 708, 417), dZoom = Math.log(part), f = -Math.expm1(-dZoom);
    const before = { Vi: I, riemannView: BALL, zoomLogDelta: dZoom, zoomOffsetX: (now.cx - was.cx) / f, zoomOffsetY: (now.cy - was.cy) / f };
    const says = euclidChartTravelPx(now, RIEMANN_ID, I, before, 1, ...IPAD), goes = shownWay(now, was, IPAD);
    assert.ok(says > 0.95 * goes && says < 2.6 * goes + 0.2, `${zoom} times, ${deg} degrees: says ${says.toFixed(1)} px, and it goes ${goes.toFixed(1)}`);
  }
  // the loop's own shutter, over four pictures of such a hand at 200 times: told 92 px a picture by the edge, it halved the picture's size
  let R = BALL, zoom = 200, G = standing(IPAD, zoom, R, at);
  const disc = { get zoom() { return zoom; }, cx: () => G.cx, cy: () => G.cy, Rpx: () => G.Rpx, euclidGeom: () => G, scaleE: 179 * zoom };
  const shutter = createFluidShutter({
    deps: { getChartKind: () => 'riemann', getUhpAngle: () => 0, getRiemannView: () => R, getDisc: () => disc, getMotionShutter: () => 2 },
    loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'E' } }, isWaves: () => false, devLoop: { isPhone: false },
  });
  const pic = { kind: 'E', Vi: I, M: I }, pace = { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60 }, said = [];
  for (let i = 0; i < 4; i++) {
    const was = G, z = zoom;
    if (i) { zoom *= part; R = spinRiemannView(R, (0.06 * Math.PI) / 180, onBall((IPAD[0] / 2 - G.cx) / G.Rpx, (G.cy - IPAD[1] / 2) / G.Rpx)); G = standing(IPAD, zoom, R, at); }
    shutter.expose(pic, pace, ...IPAD, i ? { zoomLogDelta: Math.log(zoom / z), zoomDx: G.cx - was.cx, zoomDy: G.cy - was.cy } : null);
    if (i) said.push(shutter.framePx());
  }
  assert.ok(said.every((px) => px > 1 && px < 12), `px a picture: ${said.map((px) => px.toFixed(1))}`);
});

test('past eight times the window of finer ink stands where the picture is, up to the end of the zoom of every place', () => {
  const [W, H] = LAPTOP, far = infinityOf(BALL);
  for (const sig of ['442', '2222', '*632', 'o']) for (const [dx, dy] of [[0.055, 0.048], [0.2, 0.05], [-0.1, 0.02]]) {
    const dom = baseFluidDomain(makeModel(sig)), eMax = Math.max(Math.hypot(...dom.e1), Math.hypot(...dom.e2)), p = [far[0] + dx, far[1] + dy];
    const one = euclidChartGeom('riemann', W, H, { riemannView: BALL }), end = euclidZoomEnd(one, one.cx + p[0] * one.Rpx, one.cy - p[1] * one.Rpx);
    for (const zoom of [end / 4, end / 1.5, end].filter((z) => z > 8)) {
      const G = standing(LAPTOP, zoom, BALL, p);
      const at = placeFlatWindow({ DYE_RES: 1024, currentDomain: dom }, { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, curDpr: 2, Ge: G, zoom, euclidChartId: RIEMANN_ID, scaleE: G.scaleE }, I, eMax);
      const w = snapZoomWindow(at.camX, at.camY, at.wantSpan, 160);
      let coarse = 0, held = 0;
      for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
        const u = unprojectEuclid(G, (W * i) / 20, (H * j) / 20);
        // (where the piece's own ink is stretched past a pixel and a half: there the window has to be)
        if (!u || (eMax / 1024) * euclidScaleAt(G, u.p) * 2 < 1.5) continue;
        const x = u.p[0] - w.originX, y = u.p[1] - w.originY;
        coarse++; if (x > 0 && x < w.span && y > 0 && y < w.span) held++;
      }
      assert.ok(coarse < 20 || held > 0.8 * coarse, `${sig} at ${zoom.toFixed(0)} times, ${Math.hypot(at.camX, at.camY).toFixed(1)} units out: ${held} of ${coarse} coarse places are in the window`);
    }
  }
});

test('the ink is as fine as the picture has it, and not as it would be at the ball\'s own middle outside it', () => {
  const far = infinityOf(BALL);
  for (const sig of ['442', '*632']) for (const [W, H] of [IPAD, LAPTOP]) for (const zoom of [1, 8, 20, 100, 1000]) {
    const dom = baseFluidDomain(makeModel(sig)), eMax = Math.max(Math.hypot(...dom.e1), Math.hypot(...dom.e2)), G = standing([W, H], zoom, BALL, far, W / 2 + 30);
    const says = computeViewportPptGrid(dom, 'riemann', { W, H, zoom, dpr: 2, dyeRes: 1024, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE, subtype: 'wallpaper', cellScale: 1, riemannView: BALL, Vi: I });
    let most = 0;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) { const u = unprojectEuclid(G, (W * i) / 40, (H * j) / 40); if (u) most = Math.max(most, (eMax / 1024) * euclidScaleAt(G, u.p) * 2); }
    assert.ok(Number.isFinite(says.worstPpt) && says.centerPpt <= 1.05 * most + 1e-9 && says.worstPpt <= 1.05 * most + 1e-9, `${sig} at ${zoom} times on ${W}: says ${says.centerPpt.toFixed(2)} in the middle and ${says.worstPpt.toFixed(2)}, the picture has ${most.toFixed(2)} at the most`);
  }
});

test('the first picture of the Clocks that far in is the painter\'s own: the canvas\'s walk, which has the pictures while it is made, finds no copy large enough there', () => {
  const none = () => {}, ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : none), set: (o, k, v) => { o[k] = v; return true; } }), gl = createProxyMockGl();
  const globals = swapGlobals({
    document: { createElement: () => ({ width: 0, height: 0, hidden: true, setAttribute: none, addEventListener: none, getContext: (kind) => (kind === 'webgl2' ? gl : null) }) },
    requestAnimationFrame: () => 1, cancelAnimationFrame: none, getComputedStyle: () => ({ backgroundColor: 'rgb(19, 19, 23)' }),
  });
  try {
    const m = makeModel('*632'), base = baseFluidDomain(m), far = infinityOf(BALL), first = (zoom) => {
      const [W, H] = IPAD, G = standing(IPAD, zoom, BALL, far);
      const disc = { kind: 'E', euclidChart: 'riemann', zoom, riemannView: BALL, euclidGeom: () => G, rect: () => ({ width: W, height: H }), toPoint: (x, y) => unprojectEuclid(G, x, y), toScreen: (p) => projectEuclid(G, p) };
      const canvas = { getContext: () => ctx, parentElement: { insertBefore: none }, nextSibling: null };
      const view = createClocksView({ canvas, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc });
      view.setOn(true); view.sync();
      const { ball, drawn, dots } = view.state();
      view.setOn(false);
      return { ball: !!ball, laid: drawn + dots };
    };
    const near = first(4), out = first(200);
    assert.ok(!near.ball && near.laid > 100, `at 4 times nothing is made inside a picture, and the walk has it: ${JSON.stringify(near)}`);
    assert.ok(out.ball, `at 200 times it is the painter's: ${JSON.stringify(out)}`);
  } finally { globals.restore(); }
});

test('Unfold of a flat surface ends as the plane has it, no nearer than the plane goes, however far in the ball stands', () => {
  const page = createPageState(), told = [];
  Object.assign(page.print, { torusMode: 'paint', kind: 'quotient' });
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  const globals = swapGlobals({ document: { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) } });
  try {
    const stage = { setTorusUnfold: (frame) => { told.push(frame); }, setTorusTile() {}, setSkin() {}, card: () => 'desktop_high' };
    const stage2 = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) };
    const wear = createTorusPrint({ stage, stage2, disc: { cellScale: 1, setChart() {}, setZoom() {}, invalidateSize() {} }, page, isDark: () => true, onCellChange() {} });
    for (const [sig, zoom, end] of [['o', 300, 8], ['o', 3, 3], ['442', 1000, 8], ['3333', 40, 40]]) {
      page.view.m = makeModel(sig); told.length = 0; wear.reset('paint', zoom); wear.unfold({ t: 0.9, tile: 0 });
      const frame = told.filter(Boolean).at(-1);
      assert.ok(frame && frame.zoom === end, `${sig} from ${zoom} times ends at ${frame && frame.zoom}`);
    }
  } finally { globals.restore(); }
});
