// Far in on Riemann's sphere, where the ball's own middle and its edge are thousands of px outside the picture (n-1218-100234: up to a
// thousand times, by the place under the hand). Whoever draws a flat surface there or measures it goes by what is in the picture: the
// Fluid's shutter, its window of finer ink, what the page is told of the ink's fineness, the Clocks' painter, the end of Unfold, and
// what is lit over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { euclidChartGeom, euclidScaleAt, euclidZoomEnd, projectEuclid, spinRiemannView, stepRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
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
import { createTcOverlay } from '../src/tc-over.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { picToDomMatrix } from '../src/fluid-domain.js';
import { chartPane } from './support/chart-pane.js';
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
      const at = placeFlatWindow({ DYE_RES: 1024, inkPart: 1, currentDomain: dom }, { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, wholeDpr: 2, Ge: G, zoom, euclidChartId: RIEMANN_ID, scaleE: G.scaleE }, I, eMax);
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

/** A canvas that draws nothing and keeps the rows of points that are filled and stroked, and how often it was emptied. */
function sketch() {
  let rows = [], row = [], cleared = 0;
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'beginPath' ? () => { row = []; } : k === 'moveTo' || k === 'lineTo' ? (x, y) => { row.push([x, y]); }
      : k === 'clearRect' ? () => { cleared++; rows = []; } : k === 'fill' || k === 'stroke' ? () => { rows.push([k, row.slice()]); } : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { ctx, rows: (kind) => rows.filter(([k]) => k === kind).map(([, r]) => r), times: () => { const n = cleared; cleared = 0; return n; } };
}
/** A generator of the surface `sig` lit over the pane `disc`, with a slack that comes when it is let. */
function lit(sig, disc, pick, [W, H] = LAPTOP, m = makeModel(sig)) {
  const base = baseFluidDomain(m), grp = tcGroup(base), pen = sketch(), late = [];
  globalThis.window = { devicePixelRatio: 1 };
  const over = createTcOverlay({
    canvas: { getContext: () => pen.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true },
    getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => disc, picToDom: picToDomMatrix, defer: (fn) => late.push(fn), again() {},
  });
  const slack = () => { for (let i = 0; i < 20 && late.length; i++) for (const fn of late.splice(0)) while (fn()); };
  let t = 1000;
  over.show(tcGenSets(base).flat().find((g) => pick(g.what)).M); slack();
  return { over, pen, slack, late, frame: () => { over.frame(t += 17, null, true); slack(); } };
}
/** The pane of Riemann's sphere as `G()` says that it stands now. */
const ballPane = (G) => ({
  euclidChart: 'riemann', chart: 'disc', get riemannView() { return G().riemannView; }, get zoom() { return G().zoom; }, euclidGeom: G, radius: () => 40,
  toPoint: (x, y) => unprojectEuclid(G(), x, y), toScreen: (p) => projectEuclid(G(), p), unitAt: (p) => 1 / euclidScaleAt(G(), p),
  paintView: () => ({ cx: G().cx, cy: G().cy }), middle: () => [G().W / 2, G().H / 2],
});

test('a lit generator far in on the ball is as large as elsewhere, goes with every step of the hand, and has the copies that come in', () => {
  const [W, H] = LAPTOP, far = infinityOf(BALL), turn2 = (w) => w.type === 'turn' && w.order === 2, mirror = (w) => w.type === 'mirror';
  const inside = (r) => r.length > 2 && r.every(([x, y]) => x > 0 && x < W && y > 0 && y < H), wide = (r) => Math.max(...r.map((p) => p[0])) - Math.min(...r.map((p) => p[0])), tall = (r) => Math.max(...r.map((p) => p[1])) - Math.min(...r.map((p) => p[1]));
  for (const [sig, pick, zoom, step] of [['2222', turn2, 8, 24], ['2222', turn2, 60, 24], ['2222', turn2, 1000, 30], ['*442', mirror, 60, 2], ['*442', mirror, 300, 2], ['*442', mirror, 1000, 2]]) {
    let R = BALL;
    const at = [far[0] + 40 / 508.5 / (zoom > 500 ? 2 : 1), far[1] + 0.03], G = () => ({ ...standing(LAPTOP, zoom, R, at), W, H }), disc = ballPane(G), kind = pick === turn2 ? 'fill' : 'stroke', name = `${sig} at ${zoom} times`;
    const b = lit(sig, disc, pick), sizes = b.pen.rows('fill').filter(inside).map((r) => Math.hypot(wide(r), tall(r))).sort((x, y) => x - y);
    if (pick === turn2) assert.ok(sizes.length && sizes[sizes.length >> 1] > 8, `${name}: ${sizes.length} marks, ${sizes.length && sizes[sizes.length >> 1].toFixed(1)} px from corner to corner in the middle of their sizes`);
    // (a hand that takes the ball along under it, a few px a picture, for more than the window is wide where the copies are marks)
    const n = pick === turn2 ? 60 : 30;
    let drawn = 0; b.pen.times();
    for (let i = 0; i < n; i++) {
      const g = G(), on = (x, y) => onBall((x - g.cx) / g.Rpx, (g.cy - y) / g.Rpx);
      R = stepRiemannView(R, on(W / 2, H / 2), on(W / 2 + step, H / 2)); b.frame(); drawn += b.pen.times() > 0;
    }
    assert.equal(drawn, n, `${name}: drawn anew in ${drawn} of ${n} pictures of a hand of ${step} px`);
    // (what is there of it, against one that is lit where the hand has stopped: each thing by its middle in the window, where it is large enough to be seen)
    const things = (x) => x.pen.rows(kind).filter((r) => r.length > 1 && Math.hypot(wide(r), tall(r)) > 6).map((r) => [0, 1].map((k) => r.reduce((sum, p) => sum + p[k], 0) / r.length)).filter(([x, y]) => x > 40 && x < W - 40 && y > 40 && y < H - 40);
    const fresh = things(lit(sig, disc, pick)), own = things(b), lost = fresh.filter((p) => !own.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1));
    assert.ok(fresh.length > 0 && !lost.length, `${name}: after the hand ${lost.length} of ${fresh.length} are not there`);
  }
});

test('the copies that a turn brings in come on a screen of 120 Hz whose pictures leave no time over: they are asked for once, and not anew at every picture', async () => {
  const m = makeModel('632'), pane = chartPane(m, 'plane', { W: LAPTOP[0], H: LAPTOP[1] }), base = baseFluidDomain(m), grp = tcGroup(base), pen = sketch(), asked = [];
  globalThis.window = { devicePixelRatio: 1 };
  pane.zoom = 35 / pane.euclidGeom().scaleE;
  const over = createTcOverlay({
    canvas: { getContext: () => pen.ctx, clientWidth: LAPTOP[0], clientHeight: LAPTOP[1], width: LAPTOP[0], height: LAPTOP[1], hidden: true },
    getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => pane, picToDom: picToDomMatrix, defer: () => {}, soon: (fn) => asked.push(fn), again() {},
  });
  let t = 1000;
  over.show(tcGenSets(base).flat().find((g) => g.what.type === 'turn').M);
  for (let i = 0; i < 9; i++) over.frame(t += 8, null, true);                      // (no slack comes: it is drawn in the seventh picture)
  const turn = (a) => { m.st.view = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1].reduce((M, _, i, T) => { const r = Math.floor(i / 3), c = i % 3, V = m.st.view; M[i] = T[3 * r] * V[c] + T[3 * r + 1] * V[3 + c] + T[3 * r + 2] * V[6 + c]; return M; }, []); };
  const copies = () => over.state().copies.marks, first = copies();
  for (let i = 0; i < 40; i++) { turn(Math.PI / 80); over.frame(t += 8, null, true); }
  assert.equal(asked.length, 1, `${asked.length} looks asked for in a turn of 90 degrees`);
  asked.shift()(); over.frame(t += 8, null, true);
  const b = lit('632', pane, (w) => w.type === 'turn', LAPTOP, m);
  assert.ok(first > 20 && Math.abs(copies() - b.over.state().copies.marks) <= 1, `${first} copies, then ${copies()}, and ${b.over.state().copies.marks} of one lit then`);
  for (let i = 0; i < 10; i++) { turn(Math.PI / 80); over.frame(t += 8, null, true); }
  assert.equal(asked.length, 1, 'and once more when it has gone on');
});

test('a lit glide has its lines near the plane\'s infinity as well, whichever way they run there', () => {
  const [W, H] = LAPTOP, far = infinityOf(BALL), glide = (w) => w.type === 'glide';
  for (const sig of ['22x', 'xx', '*x']) for (const [zoom, off] of [[60, 24], [300, 14], [1000, 10]]) {
    const seen = Array.from({ length: 8 }, (_, k) => {
      const a = (2 * Math.PI * (k + 0.3)) / 8, at = [far[0] + (off / 508.5) * Math.cos(a), far[1] + (off / 508.5) * Math.sin(a)];
      const G = () => ({ ...standing(LAPTOP, zoom, BALL, at), W, H }), b = lit(sig, ballPane(G), glide);
      return b.pen.rows('stroke').filter((r) => r.some(([x, y]) => x > 0 && x < W && y > 0 && y < H)).length;
    });
    assert.ok(seen.every((n) => n >= 2), `${sig} at ${zoom} times, ${off} px of zoom 1 from infinity on eight sides: ${seen} lines`);
  }
});

test('a lit mark is as large where a disc was zoomed in about a pointer, far from its own middle', () => {
  const [W, H] = LAPTOP, zoom = 8, m = makeModel('2223'), pane = chartPane(m, 'disc', { W, H, zoom }), size = (dx, dy) => {
    const G = { ...pane.hypGeom(), cx: W / 2 + dx, cy: H / 2 + dy }, back = (x, y) => pane.toPoint(x - dx, y - dy), disc = new Proxy(pane, { get: (t, k) => (k === 'hypGeom' ? () => G : k === 'paintView' ? () => ({ cx: G.cx, cy: G.cy }) : k === 'toPoint' ? back : k === 'toScreen' ? (q) => { const s = t.toScreen(q); return s && [s[0] + dx, s[1] + dy]; } : t[k]) });
    const b = lit('2223', disc, (w) => w.type === 'turn' && w.order === 2, LAPTOP, m), wide = b.pen.rows('fill').filter((r) => r.length > 2 && r.every(([x, y]) => x > 0 && x < W && y > 0 && y < H)).map((r) => Math.hypot(Math.max(...r.map((p) => p[0])) - Math.min(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])) - Math.min(...r.map((p) => p[1]))));
    return Math.max(...wide);
  };
  const out = size(-0.86 * pane.hypGeom().Rpx, 0);
  assert.ok(out > 10, `the largest by its rim is ${out.toFixed(1)} px from corner to corner`);
});
