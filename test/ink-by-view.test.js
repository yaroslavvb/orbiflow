// The ink of the Jets by what a view shows of it. His notes n-1220-112435 ("I think the log radial disk should replace the client disk") and
// n-1217-163411 ("just keep the band view; it's nicer."): on a desk both views drew the Jets from half the grid that Poincaré's disc had, and their
// window of finer ink opened later, for the rules named the charts; and the band's window was a rectangle of Poincaré's disc, whose texels are three
// times as large at a wide picture's sides as in its middle, and larger there than those of the grid under it (Sun 27 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, makeModel, parseSignature, setLen } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { jetVelocityGrid } from '../src/jet-velocity-grid.js';
import { buildJets } from '../src/jets.js';
import { startRadialParams, resetRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { standOnBand, waistLength } from '../src/band-line.js';
import { isRingChart, ringRest, setRingRound } from '../src/ring-chart.js';
import { cornerFrom } from '../src/chart-common.js';
import { slideInWindow } from '../src/fluid-domain-slide.js';
import { goesOver } from '../src/fluid-loop-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { chartGeom, scaleMax, unproject } from '../src/chart.js';
import { liesLevel } from '../src/chart-kinds.js';
import { computeHypChildPlan, discDetailRadius, winResAtOne, WIN_PX } from '../src/fluid-child-plan.js';
import { computeViewportPptGrid, inkPitchH } from '../src/fluid-ppt.js';
import { WIN_BAND, WIN_DISC, WIN_UHP, fromWin, maxWinTravel, poincareToHyp, shrinkAt, toWin } from '../src/fluid-hyp-window.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-shaders.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { apply, inv, mdot, mul, rot, tx, ty } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';
import { byTiles } from './_slid.js';

const near = (a, b, by, what) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= by * Math.max(1, ...b.map(Math.abs)), `${what}: ${a.map((v) => v.toFixed(5))} for ${b.map((v) => v.toFixed(5))}`));
const PLACES = [[WIN_DISC, [[0, 0], [0.3, -0.5], [-0.62, 0.4]]], [WIN_UHP, [[0, 1], [0.8, 0.4], [-2.5, 3]]], [WIN_BAND, [[0, 0], [1.4, 0.9], [-3.1, -1.4]]]];
const columns = (m) => [0, 1, 2].map((c) => [m[c], m[3 + c], m[6 + c]]);

test('a window of finer ink lies on Poincaré\'s disc, on the half-plane or on the band, and the page and the card know the same three: a place, its directions, how long the plane\'s unit is there', () => {
  const sh = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), h = 1e-4;
  for (const [mode, places] of PLACES) for (const [x, y] of places) {
    const what = `chart ${mode} at ${x}, ${y}`, p = fromWin(mode, x, y, [0, 0, 0]), k = shrinkAt(mode, x, y);
    assert.ok(Math.abs(mdot(p, p) + 1) < 1e-9 * p[2] * p[2], `${what} is on the hyperboloid`);
    near(toWin(mode, ...p, [0, 0]), [x, y], 1e-9, `${what}, there and back`);
    near(sh.call('fromWin', [x, y], mode), p, 1e-5, `${what}, by the card`); near(sh.call('toWin', p, mode), [x, y], 1e-5, `${what}, by the card, back`);
    assert.ok(Math.abs(sh.call('shrinkWin', [x, y], mode) / k - 1) < 1e-4, `${what}: the unit`);
    ['e1Win', 'e2Win'].forEach((name, i) => {
      const on = (s) => fromWin(mode, x + (i ? 0 : s), y + (i ? s : 0), [0, 0, 0]), a = on(h), b = on(-h), e = a.map((v, j) => ((v - b[j]) * k) / (2 * h));
      assert.ok(Math.abs(mdot(e, e) - 1) < 1e-4, `${what}: a step of the chart's length ${k.toFixed(3)} is a unit of the plane`); near(sh.call(name, [x, y], mode), e, 1e-3, `${what}, ${name}`);
    });
  }
});

test('a flow goes from any of the window\'s charts to any other and stays the same vector of the plane', () => {
  const sh = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), S = mul(tx(0.4), mul(rot(0.7), ty(-0.3))), sum = (a, u, b, v) => u.map((x, i) => a * x + b * v[i]);
  for (const [from, places] of PLACES) for (const at of places) for (const [to] of PLACES) {
    const there = apply(S, fromWin(from, ...at, [0, 0, 0])), w = toWin(to, ...there, [0, 0]), v = [0.7, -0.4];
    const got = sh.call('pullBackVelWin', columns(S), 1, from, at, to, w, v);
    // (carried on by S it is the vector that it was read from)
    const e = (chart, place) => [sh.call('e1Win', place, chart), sh.call('e2Win', place, chart)], [a1, a2] = e(from, at), [b1, b2] = e(to, w);
    near(apply(S, sum(got[0], a1, got[1], a2)), sum(v[0], b1, v[1], b2), 2e-3, `from chart ${from} at ${at} to chart ${to}`);
  }
});

test('the display finds a pixel of the band in its window by the strip\'s own measure, on a wide picture and on a high one', () => {
  const sh = shader(FLUID_SHADERS.DISPLAY_H_FS);
  for (const [W, H] of [[1705, 1082], [443, 771]]) {
    const G = chartGeom('band', W, H), { winMode, winHalf, winCenter } = computeHypChildPlan('band', { W, H, G });
    sh.set({ uChart: G.chartId, uUhp: [G.y0, G.S, G.cosA, G.sinA], uBandUp: G.upright ? 1 : 0, uSize: [W, H], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uHypChildInvC: columns([1, 0, 0, 0, 1, 0, 0, 0, 1]), uFilter: 1,
      uHypChildParams: [1, 1], uHypChildDyeRes: 4096, uHypChildDyeSize: [4096, 4096], uHypChildFeather: 0.04, uHypChildMode: winMode, uHypChildCenter: winCenter, uHypChildInv2Half: winHalf.map((x) => 0.5 / x), uHypChildDye: (uv) => [uv[0], uv[1], 0, 1] });
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.4], [0.9, 0.7], [0.3, 0.1], [0.7, 0.9]]) {
      const x = u * W, y = v * H, w = toWin(winMode, ...unproject(G, x, y).p, [0, 0]);
      near(sh.call('applyHypChild', [0, 0, 0, 0], [x, y], 0).slice(0, 2), w.map((c, i) => (0.5 * c) / winHalf[i] + 0.5), 1e-4, `the band ${W} x ${H}, the pixel ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
});

test('the band\'s window holds the strip as far as the picture shows it, its texels as large at the sides as in the middle, and asks for the same grid at every zoom', () => {
  for (const [W, H] of [[1705, 1082], [1230, 908], [1376, 894], [443, 771]]) for (const zoom of [1, 1.3, 2, 6]) {
    const G = chartGeom('band', W, H, 0, zoom), p = computeHypChildPlan('band', { W, H, G, zoom }), what = `${W} x ${H} at ${zoom}`;
    assert.equal(p.winMode, WIN_BAND, what);
    // (whole to 0.91 of the way out. Beyond 0.84 of the strip's half, at the head and the foot of the picture, the piece's own ink takes over)
    for (const [u, v] of G.upright ? [[0.5, 0.001], [0.5, 0.999], [0.08, 0.5], [0.92, 0.5]] : [[0.001, 0.5], [0.999, 0.5], [0.5, 0.08], [0.5, 0.92]]) {
      const w = toWin(p.winMode, ...unproject(G, u * W, v * H).p, [0, 0]), out = Math.max(Math.abs(w[0]) / p.winHalf[0], Math.abs(w[1]) / p.winHalf[1]);
      assert.ok(out < 0.912, `${what}: the place ${u}, ${v} of the picture stands ${out.toFixed(2)} of the way out in the window`);
    }
    assert.equal(winResAtOne(G, W, H, p.wantHalfR, 2), winResAtOne(chartGeom('band', W, H), W, H, p.wantHalfR, 2), `${what}: the grid it asks for`);
  }
  // (and a shift of the camera is told in parts of the window, as on its other two charts)
  const win = { mode: WIN_BAND, center: [0, 0], half: [2.8, 1.45] };
  assert.ok(Math.abs(maxWinTravel(tx(0.28), win) - 0.05) < 0.002, `${maxWinTravel(tx(0.28), win)}`);
});

test('the window over the middle of a round view has no more px to it than it was given, in every chart, or the least reach that holds the middle', () => {
  for (const chart of ['disc', 'klein', 'log', 'equi', 'area', 'soft']) for (const [W, H] of [[1705, 1082], [1230, 908]]) for (const limit of [1280, 1536, 1536 * WIN_PX]) {
    // (told by a texel in the middle, and by one near the border: an equidistant disc shows that one larger)
    const G = chartGeom(chart, W, H), r = discDetailRadius(G, 2, limit), side = (at) => (4 * r * scaleMax(G, poincareToHyp([at, 0])) * 2) / (1 - at * at), px = Math.max(side(0), side(0.78 * r));
    assert.ok(r >= 0.61 && r <= 0.92 && (r === 0.61 || px <= 1.02 * limit), `${chart} ${W} x ${H}, ${limit}: ${r.toFixed(3)} of the disc, ${px.toFixed(0)} px`);
  }
});

/** The page's engine on a card that draws nothing, on his laptop, in a window W by H; or on another of his screens. `card`: what the card says it is. */
function desk(W, H, dpr = 2, { touch = false, gpuClass = 'desktop_high', card = '' } = {}) {
  const { gl } = createMockGl({ shaders: null, without: ['ONE_MINUS_SRC_ALPHA', 'deleteVertexArray', 'uniform2i'], own: (g) => ({ uniformBlockBinding() {}, bufferSubData() {}, texImage2D() {}, generateMipmap() {}, checkFramebufferStatus: () => g.FRAMEBUFFER_COMPLETE }) });
  if (card) Object.assign(gl, { RENDERER: 0x1F01, getParameter: (k) => (k === 0x1F01 ? card : undefined) });
  const was = { document: globalThis.document, window: globalThis.window, screen: globalThis.screen };
  const parentElement = { insertBefore() {} }, canvas = { width: 0, height: 0, style: {}, className: '', parentElement, setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (k) => (k === 'webgl2' ? gl : null) };
  globalThis.document = { createElement: () => canvas };
  globalThis.screen = { width: W, height: H };
  globalThis.window = { devicePixelRatio: dpr, innerWidth: W, innerHeight: H, matchMedia: (q) => ({ matches: touch && /coarse/.test(q) }) };
  const f = createFluidGL({ parentElement, setAttribute() {} }, { gpuClass });
  f.setVisible(true);
  return {
    f, W, H, dpr, gl,
    /** The surface as the page opens it in that chart; or as an address has it (k=…); in colors or times, `law`, as an address has them (tc=…). */
    open(sig, chart, law = null) {
      const m = sig.startsWith('k=') ? decode(sig) : makeModel(parseSignature(sig)); if (m.kind === 'H') startRadialParams(areaOfState(m.st), true); if (liesLevel(chart)) standOnBand(m); if (chart === 'geodesic' || isRingChart(chart)) setRingRound(waistLength(m));     // (as the page tells it: page-charts.js, syncRing)
      tcClear(); if (law) { tcSetRetryMs(0); tcSet({ ...tcParse(law), sig: tcSigOf(m) }); }
      // (with what the page's jets ask of the flow's grid: a piece with a narrow wedge has a window of its own reach)
      const d = buildFluidDomain(m), picToDom = picToDomMatrix(m, d);
      f.setDomain(d, { preserve: false, burst: false, chart, jetGrid: jetVelocityGrid(d, buildJets(m, d)) });
      return Object.assign((zoom = 1, more = {}) => { f.step(1 / 60, { tier: 0, ...more }); f.render({ W, H, dpr, chart, zoom, uhpAngle: 0, picToDom, tier: 0, ...more }); return f.getFidelityMetrics(); }, { picToDom });
    },
    close() { resetRadialParams(); tcClear(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; },
  };
}
const HYPERBOLIC = precoded().filter((sig) => makeModel(parseSignature(sig)).kind === 'H'), BALLS = precoded().filter((sig) => makeModel(parseSignature(sig)).kind === 'S');
/** The catalogue at rest in a chart: how fine its ink stands on the screen, by the page's own count, and that of the piece's ink alone. */
function atRest(on, chart, sigs = HYPERBOLIC) {
  return sigs.map((sig) => {
    const frame = on.open(sig, chart); let got = null;
    for (let i = 0; i < 40; i++) { got = frame(); if (i === 5 && !on.f.stats().hypZoomActive) break; }
    return { sig, chart, worst: got.worstPpt, piece: got.parentWorstPpt, ink: on.f.stats().dyeRes, window: on.f.stats().hypZoomWin };
  });
}
const told = (rows) => rows.map((r) => `${r.sig} ${r.worst.toFixed(2)}${r.window ? ` (the piece's ${r.piece.toFixed(2)})` : ''}`).join(', ');

// (his laptop's whole screen, and a window of it. Before: 12 of the 88 sharp on the band and 5 in the log-radial disc, a median of 5.2 and 1.9 px to a texel, and 79 in the disc; in the window 18, 61 and 82. In 29 of the band's 62
//  windows of finer ink on the whole screen the ink was coarser than the piece's own)
for (const { width, height } of [pick('laptop')[0].viewport, { width: 1230, height: 908 }]) {
  test(`over the catalogue the resting Jets are as fine in the log-radial disc and on the band as in the disc, ${width} x ${height}`, () => {
    const on = desk(width, height);
    try {
      const by = Object.fromEntries(['disc', 'log', 'band'].map((chart) => [chart, atRest(on, chart)])), soft = (chart) => by[chart].filter((r) => r.worst > (r.window ? 1.66 : 1.05 * 1.66));   // (no window opens that would be finer by less than that)
      assert.ok(HYPERBOLIC.length >= 88);
      assert.deepEqual(told(soft('band')), '', 'every surface is sharp on the band');
      // (what is left has a tube or an end that runs far out, which these two views show larger or smaller than the middle; and in none is it far off)
      const ends = /[oif]|\*\|/;
      for (const chart of ['disc', 'log']) assert.ok(soft(chart).length <= 13 && soft(chart).every((r) => ends.test(r.sig)), `${chart}: ${told(soft(chart))}`);
      for (const r of Object.values(by).flat()) {
        assert.ok(r.ink === 1024 || r.worst <= (r.window ? 1.66 : 1.05 * 1.66), `${r.sig} in ${r.chart}: ${r.ink} texels, ${r.worst.toFixed(2)} px to one`);
        assert.ok(r.worst <= r.piece + 0.02, `${r.sig} in ${r.chart}: ${r.worst.toFixed(2)} px to a texel with the window, and ${r.piece.toFixed(2)} without`);
      }
    } finally { on.close(); }
  });
}

test('the finer grid is given where the smaller one would be soft, or within a tenth of it, and nowhere else, whatever the chart is called', () => {
  let all = 0; const missed = [], idle = [];
  for (const chart of ['disc', 'log', 'band', 'klein']) for (const sig of HYPERBOLIC.filter((_, i) => i % 3 === 0)) for (const [W, H, dpr] of [[1100, 800, 1], [1280, 800, 2], [1582, 885, 2]]) {
    const m = makeModel(parseSignature(sig)); startRadialParams(areaOfState(m.st), true); if (chart === 'band') standOnBand(m);
    const d = buildFluidDomain(m), { worstPpt } = computeViewportPptGrid(d, chart, { W, H, zoom: 1, uhpAngle: 0, dpr, dyeRes: 512, maxFoldSteps: 48, ...picToDomMatrix(m, d) });
    const given = inkPitchH(chart, W * dpr, H * dpr, 1, Math.max(...d.domHalf), 512) > 1.5, what = `${sig} in ${chart}, ${W} x ${H} at ${dpr}: ${worstPpt.toFixed(2)}`;
    all++; if (given && worstPpt <= 1.48) idle.push(what); if (!given && worstPpt > 1.65) missed.push(what);
  }
  resetRadialParams();
  assert.deepEqual(idle, []);
  // (what it misses has the window of finer ink, as the disc had it)
  assert.ok(missed.length <= 0.045 * all, `${missed.length} of ${all}: ${missed.join('; ')}`);
});

// (from a zoom of 1.38 on a window was opened whichever was the finer, it or the piece's own ink, which on an iPad has 1,024 texels since 18 Dec 2026. In all of the 20 zoomed visits there of 20 to 26 Dec that could be told the
//  window was the coarser one: 2∗32 at 1.4 times had 1.9 px to a texel for 0.7, and 3∗4 at 3 times in the log-radial disc 3.4 for 2.2, for a minute)
test('a zoom opens the window of finer ink where it is the finer of the two, and nowhere is what is shown coarser than the piece\'s own ink, on each of his screens', () => {
  const some = ['*642', '3*4', '2*32', '3333', 'oo', 'ooo'].concat(HYPERBOLIC.filter((_, i) => i % 15 === 0)); let shut = 0, open = 0;
  for (const [id, gpuClass] of [['ipad-chrome', 'tablet_high'], ['laptop', 'desktop_high'], ['pixel-10', 'mobile_mid']]) {
    const { viewport: { width, height }, dpr, touch } = pick(id)[0], on = desk(width, height, dpr, { touch, gpuClass });
    try {
      // (and a rosette, with mirrors and without: on a Pixel 10 it opens with such a window)
      for (const [chart, sigs] of [['disc', some], ['log', some], ['band', some], ['plane', ['*5•', '4•']]]) for (const sig of sigs) {
        const frame = on.open(sig, chart), isOpen = () => { const q = on.f.stats(); return q.hypZoomActive || q.zoomActive; };
        for (const zoom of [1.4, 3]) {
          let got = null; for (let i = 0; i < 40; i++) { got = frame(zoom); if (i === 5 && !isOpen()) break; }
          if (isOpen()) open++; else shut++;
          assert.ok(got.worstPpt <= 1.03 * got.parentWorstPpt, `${sig} in ${chart} at ${zoom} on ${id}: ${got.worstPpt.toFixed(2)} px to a texel is shown, and the piece's own ink has ${got.parentWorstPpt.toFixed(2)}`);
        }
      }
    } finally { on.close(); }
  }
  assert.ok(shut > 60 && open > 60, `${open} views with a window, ${shut} without`);
});

// (The geodesic strip, Mon 28 Dec 2026. What the Jets lay farthest out is as tall there as it is, and where the piece's own ink shows it a nozzle has no side: told by the coarsest place alone, straight off the line, the window was worth nothing at zoom 1)
test('on a desk the geodesic strip has its window of finer ink where the band has it, at a short Length and at a long one', () => {
  const on = desk(1717, 908);
  try {
    for (const sig of ['k=ff&c=0.8_0_1', 'k=ff&c=2.4_0_1', 'k=ff&c=5_0_1', 'fx', 'f*', '22f']) for (const chart of ['band', 'geodesic']) {
      const frame = on.open(sig, chart); let got = null; for (let i = 0; i < 40; i++) got = frame();
      // (straight off the line, at the last of the Jets, a texel of the strip's window may be the taller: 4.2 px for 3.1 at a Length of .8)
      assert.ok(got.childActive && got.worstPpt < Math.max(1.66, 1.45 * got.parentWorstPpt), `${sig} in ${chart}: ${got.worstPpt.toFixed(2)} px to a texel at the worst, the piece's own ink has ${got.parentWorstPpt.toFixed(2)}, and the window is ${got.childActive ? 'open' : 'shut'}`);
    }
  } finally { on.close(); }
});

// (the ring has a tube's Jets a third as large as the band has them, or less, and eight times over. Brought nearer it has the band's window, over what is seen of one round of the picture; and where that is all of it the ink meets itself: fluid-child-plan.js, ringWindow)
test('on the ring of a tube the Jets are as fine as on the band, or nearly, and brought nearer finer than the piece\'s own ink, on each of his screens', () => {
  const said = []; let shut = 0, open = 0;
  for (const [id, gpuClass] of [['laptop', 'desktop_high'], ['ipad-chrome', 'tablet_high'], ['pixel-10', 'mobile_mid']]) {
    const { viewport: { width, height }, dpr, touch } = pick(id)[0], on = desk(width, height, dpr, { touch, gpuClass }), down = (zoom) => ringRest(zoom) * 0.47 * Math.min(width, height), settled = (frame, ...how) => { let got = null; for (let i = 0; i < 40; i++) got = frame(...how); return got; };
    try {
      for (const sig of ['k=ff&c=0.8_0_1', 'k=ff&c=2.4_0_1', 'k=ff&c=5_0_1', 'fx', 'f*', '22f']) {
        // (as near: where the band is laid as large as the ring's outermost ink in the pane. That is a third larger there than on the waist, and one window has to hold both: so it is up to that much coarser than the band's)
        const asNear = [1, 2, 3.5, 6].map((zoom) => { const m = sig.startsWith('k=') ? decode(sig) : makeModel(parseSignature(sig)); setRingRound(waistLength(m)); const G = chartGeom('ring', width, height, 0, zoom, width, 0, down(zoom)); return Math.max(1, (G.rn * Math.min(G.Rpx, cornerFrom(G.cx, G.cy, width, height))) / chartGeom('band', width, height).S); });
        const onBand = on.open(sig, 'band'), bands = asNear.map((z) => settled(onBand, z).worstPpt), frame = on.open(sig, 'ring');
        // (a third is what is said here: 1.3 was enough until Thu 31 Dec 2026, for the band beside it came from one zoom to the next, and was held coarser than a link has it. As links open them ff of a Length of .8 has 3.56 px on the Pixel 10 at 3.5 times, for 2.71 on the band)
        // (brought nearer by a key, about the top of the waist, as disc.js stands it; and beside it the band that shows the surface as large)
        for (const [i, zoom] of [1, 2, 3.5, 6].entries()) {
          const band = bands[i], got = settled(frame, zoom, { cx: width / 2, cy: height / 2 + down(zoom) }), is = `${sig} at ${zoom} times on ${id}: ${got.worstPpt.toFixed(2)} px to a texel, the piece's own ink has ${got.parentWorstPpt.toFixed(2)}, and as near, at ${asNear[i].toFixed(2)}, the band has ${band.toFixed(2)}`;
          if (got.childActive) open++; else shut++;
          if (!(got.worstPpt > 0) || got.worstPpt > 1.03 * got.parentWorstPpt || got.worstPpt > Math.max(1.66, 1.34 * band)) said.push(is);
        }
      }
    } finally { on.close(); }
  }
  assert.deepEqual(said, []); assert.ok(shut > 12 && open > 40, `${open} views with a window, ${shut} without`);
});

// (That window lies over one round of the picture since Tue 29 Dec 2026, fluid-child-plan.js, and is read again and again. On an iPad it opened at ff's own Length with that, for it was asked on the band what it is worth: 768 texels a side for the 1,024 of the piece's own
//  ink, 4.8 px to a texel out in the funnels for 3.4)
test('over a round of the picture the geodesic strip has a window where that is the finer ink, on each of his screens, and never one that is coarser there than the piece\'s own', () => {
  let round = 0, none = 0;
  for (const [id, gpuClass] of [['ipad-chrome', 'tablet_high'], ['laptop', 'desktop_high'], ['pixel-10', 'mobile_mid']]) {
    const { viewport: { width, height }, dpr, touch } = pick(id)[0], on = desk(width, height, dpr, { touch, gpuClass });
    try {
      for (const sig of ['k=ff&c=2.4_0_1', 'k=ff&c=1.6_0_1', 'k=ff&c=3.2_0_1', 'fx', 'f*', '22f']) {
        const frame = on.open(sig, 'geodesic');
        for (const zoom of [0.65, 1, 1.5, 3]) {
          let got = null; for (let i = 0; i < 130; i++) { got = frame(zoom); if (i === 5 && !on.f.stats().hypZoomActive) break; }
          const win = on.f.stats().hypZoomWin; if (!(win?.round > 0)) { none++; continue; }
          round++; assert.ok(got.worstPpt <= 1.03 * got.parentWorstPpt, `${sig} at ${zoom} on ${id}: ${got.worstPpt.toFixed(2)} px to a texel is shown, and the piece's own ink has ${got.parentWorstPpt.toFixed(2)}`);
        }
      }
    } finally { on.close(); }
  }
  assert.ok(round > 40 && none > 8, `${round} views with such a window, ${none} without`);
  // (nor where it is the finer at the worst and the coarser everywhere else: ff at a Length of 4 on an iPad has 5.7 px out in the funnels without it and 5.4 with it, and 1.1 and 1.4 in the middle. Nor for what no screen shows: at half zoom and a Length of .8 it is as coarse
  //  out there with it as without, and has .32 px to a texel in the middle for .5)
  const on = desk(1376, 894, 2, { touch: true, gpuClass: 'tablet_high' });
  try { for (const [len, zoom] of [[4, 1], [0.8, 0.5]]) { const frame = on.open(`k=ff&c=${len}_0_1`, 'geodesic'); let got = null; for (let i = 0; i < 40; i++) got = frame(zoom); assert.ok(!got.childActive, `ff at a Length of ${len} and a zoom of ${zoom} on an iPad: a window, and ${got.centerPpt.toFixed(2)} px to a texel in the middle`); } } finally { on.close(); }
});

// (three colors have a round of 7.2 units, and a pane of 1376 x 760 shows 9.1. Asked beside the piece's own ink alone a window over that round was not worth opening there, and the one over all of the pane, which the strip had before, stood on: 1.19 px to a texel in the middle for 1.06)
test('and where the window over all that the pane shows would stand, the one over a round stands in its place, with the finer ink of the two', () => {
  const on = desk(1376, 760);
  try {
    for (const [sig, law] of [['ff', 'c3.1'], ['fx', 'c3.1'], ['f*', 'c3.0.1']]) for (const [zoom, px] of [[0.8, 0.9], [1, 1.1]]) {
      const frame = on.open(sig, 'geodesic', law); let got = null; for (let i = 0; i < 130; i++) got = frame(zoom);
      const { round, half } = on.f.stats().hypZoomWin ?? { half: [] }, what = `${sig} in ${law} at ${zoom}`;
      // (the wide one goes 7 units to either side there, and 5.75)
      assert.ok(Math.abs(round - 7.2) < 1e-9 && 2 * half[0] > round && half[0] < 5, `${what}: it lies over ${half[0]} to either side, for a round of ${round}`);
      assert.ok(got.centerPpt < px, `${what}: ${got.centerPpt.toFixed(2)} px to a texel in the middle`);
    }
  } finally { on.close(); }
});

/** Where the ring stands in the pane as the page brings it `zoom` times as near by a key: about the top of its waist. */
const atTop = ({ W, H }, zoom) => ({ cx: W / 2, cy: H / 2 + ringRest(zoom) * 0.47 * Math.min(W, H) });
/**
 * A tube on the strip, or on its ring, through a pull of its Length: the lines are of now at every picture, and the piece is made anew at every ninth, of the shape of three pictures ago, and comes by its ink as the page has it (goesOver). What is told of each picture.
 * (So the page went until the evening of Tue 29 Dec 2026. The fluid stays on the piece that a pull begins on by now, fluid-loop-slide.js: these are more goings over than a hand can make.)
 */
function pulled(on, sig, from, to, n, rest, { zoom = 1, law = null, chart = 'geodesic', place = isRingChart(chart) ? atTop(on, zoom) : null } = {}) {
  const m = makeModel(sig), cut = Number(Object.keys(m.st.cuts)[0]), out = [], lens = []; setLen(m, cut, from); standOnBand(m); setRingRound(from); tcClear(); if (law) { tcSetRetryMs(0); tcSet({ ...tcParse(law), sig: tcSigOf(m) }); }
  let d = buildFluidDomain(m), had = from, over = null, went = null; on.f.setDomain(d, { preserve: false, burst: false, chart, jetGrid: jetVelocityGrid(d, buildJets(m, d)) });
  const show = (len) => { on.f.step(1 / 60, { tier: 0 }); on.f.render({ W: on.W, H: on.H, dpr: on.dpr, chart, zoom, uhpAngle: 0, picToDom: picToDomMatrix(m, d), tier: 0, ...(typeof place === 'function' ? place(out.length - 120) : place) }); out.push({ len, piece: had, over, went, win: on.f.stats().hypZoomWin, blend: on.f.getFidelityMetrics().childBlend, slid: on.f.stats().slid, told: on.told?.() }); over = went = null; };
  for (let i = 0; i < 120; i++) { on.f.canDress(); show(from); }
  for (let i = 1; i <= n + rest; i++) {
    const len = from + ((to - from) * Math.min(i, n)) / n; if (i <= n) { setLen(m, cut, len); setRingRound(len); } lens.push(len);
    if (i % 9 === 0 && had !== lens[i - 4]) {
      had = lens[i - 4]; setLen(m, cut, had); const next = buildFluidDomain(m); setLen(m, cut, len); over = goesOver(m, d, next, picToDomMatrix(m, d));
      on.f.setDomain(next, { preserve: true, remapM: over.M, remapWays: over.ways, over, burst: false, chart, jetGrid: jetVelocityGrid(next, buildJets(m, next)) }); d = next; went = on.f.stats().hypZoomWin;
    }
    show(len);
  }
  return out.slice(120);
}
// (while the piece is of a moment ago the strip shows each repeat as long as it is by now, fluid-ring-round.js, ownScale. For its first day it lay over all of the pane through a pull, or leapt with every new piece; and shut for one it left the piece's own ink, which under a window is laid softer.
//  In two colors, pulled from 4 to 4.8, the pane stops showing a whole round, and the window lies over what it shows)
// (the places of a picture that stands are kept, and are asked again when it is another picture. Of the strip nothing but this is another while a slider moves: its far repeats stood still from one new piece to the next. Seen in Chrome, Tue 29 Dec 2026)
test('and every picture of a pull is told how long a repeat is in the piece by now, on the ring and on the strip: none is painted from the places of the one before', () => {
  const on = desk(1376, 760), { uniform1f } = on.gl; let own = null; on.gl.uniform1f = (at, v) => { if (at?.name === 'uRingOwn') own = v; return uniform1f.call(on.gl, at, v); };
  try {
    for (const chart of ['ring', 'geodesic']) for (const sig of TUBE_LIST) {
      const m = makeModel(sig), cut = Number(Object.keys(m.st.cuts)[0]); tcClear(); setLen(m, cut, 2.4); standOnBand(m); setRingRound(2.4); const d = buildFluidDomain(m); on.f.setDomain(d, { preserve: false, burst: false, chart, jetGrid: jetVelocityGrid(d, buildJets(m, d)) });
      const show = () => { own = null; on.f.step(1 / 60, { tier: 0 }); on.f.render({ W: on.W, H: on.H, dpr: on.dpr, chart, zoom: 1, uhpAngle: 0, picToDom: picToDomMatrix(m, d), tier: 0 }); return own; };
      for (let i = 0; i < 30; i++) show(); assert.equal(show(), null, `${sig} on ${chart}: standing, its places are kept`);
      for (let i = 1; i <= 8; i++) { const len = 2.4 + 0.02 * i; setLen(m, cut, len); setRingRound(len); const is = show(); assert.ok(is !== null && Math.abs(is - 2.4 / len) < 1e-6, `${sig} on ${chart}, ${len.toFixed(2)} long: it is told ${is}, for ${2.4 / len}`); }
    }
  } finally { on.close(); }
});
const TUBE_LIST = ['ff', 'fx', 'f*', '22f'];

test('while a slider pulls the Length the strip\'s window stays over a round of the piece, whole in every picture, on a long tube and a short one, near and far', () => {
  for (const [W, H, zoom, pulls] of [[1717, 908, 1, [['ff', 2.4, 3.1], ['ff', 3, 2.3]]], [1376, 760, 1, [['f*', 2.4, 3], ['ff', 4, 4.8, 'c2.1'], ['22f', 2.4, 1.9], ['fx', 2.4, 2.9], ['ff', 1.2, 1.8], ['ff', 0.8, 2.6], ['ff', 2.4, 1.2]]], [1376, 760, 0.6, [['ff', 2.4, 3.1], ['ff', 1.2, 0.9], ['22f', 2.4, 1.9], ['fx', 2.2, 2.7]]]]) {
    const on = desk(W, H);
    try {
      for (const [sig, from, to, law = null] of pulls) {
        const all = pulled(on, sig, from, to, 40, 60, { law, zoom }), what = `${sig}${law ? ` ${law}` : ''} from ${from} to ${to} at ${zoom}`, many = law ? 2 : 1;
        assert.ok(all.every(({ win, blend, piece }) => win && blend > 0.9 && (law || (Math.abs(win.round - many * piece) < 1e-9 && 2 * win.half[0] > win.round))), `${what}: at the least ${Math.min(...all.map((x) => x.blend ?? 0))}, over ${all.at(-1).win?.half} for a round of ${all.at(-1).win?.round}`);
      }
    } finally { on.close(); }
  }
});

test('a zoom in and out again leaves the strip\'s window its ink, however often its grid is another', () => {
  const on = desk(1705, 1082);
  try {
    for (const sig of ['k=ff&c=2.4_0_1', 'k=ff&c=0.8_0_1', '22f']) {
      const frame = on.open(sig, 'geodesic'), sizes = new Set(); let least = 1; for (let i = 0; i < 120; i++) frame();
      for (let i = 0; i <= 160; i++) { const got = frame(6 ** (1 - Math.abs(i / 80 - 1)), { zooming: true }), w = on.f.stats().hypZoomWin; least = Math.min(least, got.childBlend); sizes.add(`${w?.dyeW} x ${w?.dyeH}`); }
      assert.ok(sizes.size >= 3 && least > 0.95, `${sig}: on ${[...sizes].join(', ')}, and at the least ${least.toFixed(2)} of it is there`);
    }
  } finally { on.close(); }
});

// (joined with the strip's on the evening of that day the ring still began its window anew at each of these. A zoom in and out lost it at every grid; and a slider shut it, for it was asked for a round of the ring's own repeat of now, which the piece of a moment ago has not. Asked by the
//  piece's, it began again with every new one: on a short tube the ink was soft and sharp and soft again, nine pictures apart)
test('and the ring\'s window keeps its ink as well: through a zoom in and out, and while a slider pulls the Length, when it lies over a round of the piece', () => {
  const on = desk(1376, 760);
  try {
    for (const sig of ['k=ff&c=1.2_0_1', '22f', 'fx']) {
      const frame = on.open(sig, 'ring'), sizes = new Set(), at = (z) => frame(z, { zooming: true, ...atTop(on, z) }); let least = 1; for (let i = 0; i < 160; i++) frame(2.2, atTop(on, 2.2));
      for (let i = 0; i <= 160; i++) { const got = at(2.2 * 3 ** (1 - Math.abs(i / 80 - 1))), w = on.f.stats().hypZoomWin; least = Math.min(least, got.childBlend); sizes.add(`${w?.dyeW} x ${w?.dyeH}`); }
      assert.ok(least > 0.95, `${sig}: on ${[...sizes].join(', ')}, and at the least ${least.toFixed(2)} of it is there`);
    }
    for (const [sig, from, to, zoom] of [['ff', 1.2, 1.35, 1], ['ff', 1.2, 1.05, 1], ['ff', 2.4, 2.8, 3], ['22f', 2.4, 2.1, 3], ['fx', 1.6, 1.9, 3], ['f*', 2.4, 2, 6]]) {
      const all = pulled(on, sig, from, to, 40, 40, { zoom, chart: 'ring' }), whole = all.filter(({ win, blend, piece }) => win && blend > 0.9 && Math.abs(win.round - piece) < 1e-9);
      assert.ok(all.some((x) => x.piece !== x.len) && whole.length === all.length, `${sig} from ${from} to ${to} at ${zoom}: whole in ${whole.length} of ${all.length}, ${all.filter((x) => !x.win).length} have none, and the least is ${Math.min(...all.map((x) => x.blend ?? 0)).toFixed(2)}`);
    }
  } finally { on.close(); }
});

// (by the piece's images, as the strip's window took it over for some hours, all of ff's ink went along by a step of the slider where the window's middle stood half a round from the top and came out on the other side of that: the wall between the two is the new piece's. And in colors it goes by no
//  image, for a wall changes them, but by the place: there every new piece left a comb of the last one's lines. Seen in Chrome, Tue 29 Dec 2026. By the slider's map each place has what its like had, src/slide-map.js)
test('with every new piece a pixel of the ring, and of the strip, keeps what it showed in the window, however far round, in colors too, and wherever the window\'s middle comes out', () => {
  const on = desk(1376, 760), { uniform3f } = on.gl; let last = null;
  // (what the display is told of the window: how far along it the ring's top stands, its round, and how long a repeat is in the piece for one of the ring)
  on.gl.uniform3f = (at, ...v) => { if (at?.name === 'uHypChildRound') last = v; return uniform3f.call(on.gl, at, ...v); }; on.told = () => last;
  try {
    // (beside the page's panel ff's ring stands so that the pane's middle shows the place half a round on from the top, and a hair more with every picture)
    const beside = (i) => { const R = 3 * 0.47 * 760, a = (Math.PI / 8) * (0.985 + 0.0006 * i); return { cx: 688 - 0.62 * R * Math.sin(a), cy: 380 + 0.62 * R * Math.cos(a) }; };
    for (const [sig, from, to, zoom, law, place, chart = 'ring'] of [['ff', 2.4, 2.9, 3, null, beside], ['ff', 1.2, 1.05, 1, null], ['fx', 2.4, 2, 2.5, null], ['f*', 2.4, 2.9, 3, 'c2.0.1'], ['22f', 2.4, 2.1, 7, null], ['ff', 2.4, 3.1, 1, null, null, 'geodesic'], ['f*', 2.4, 2, 1, 'c2.0.1', null, 'geodesic'], ['22f', 2.4, 2.1, 2, null, null, 'geodesic'], ['fx', 1.2, 1.5, 1, null, null, 'geodesic']]) {
      const all = pulled(on, sig, from, to, 50, 20, { zoom, law, chart, ...(place ? { place } : null) }), what = `${sig}${law ? ` ${law}` : ''} on ${chart} from ${from} to ${to} at ${zoom}`; let news = 0;
      // (every repeat of the picture stands where the surface has it by now, whatever the piece has)
      for (const { len, told: [, round, own] } of all) { const many = round / own / len; assert.ok(Math.abs(many - Math.round(many)) < 1e-6 && many > 0.5, `${what}, at ${len}: the window's picture comes again after ${round / own}`); }
      for (const [i, { over, went, piece, slid, told: now }] of all.entries()) {
        if (!over) continue;
        const { win, piece: had, slid: before, told: [top, round] } = all[i - 1]; news++; assert.ok(over.slide && slid === before + 1, `${what}: the ink goes over tile by tile`); assert.ok(Math.abs(now[1] - (round * piece) / had) < 1e-9, `${what}, to ${piece}: a round of ${now[1]}, and it was ${round}`);
        // (a pixel k repeats from the top stands so many times the piece's own repeat along it: at the same texel as before, for the window is drawn out with the waist, fluid-hyp-zoom-sync.js. And that is where the piece's own ink goes, by the map)
        const onto = byTiles(slideInWindow(over.slide, { mode: WIN_BAND, center: win.center, half: win.half, Cinv: tx(top) })), back = mul(tx(top), inv(over.slide.pa.M));
        for (const h of [0.6, -0.4]) for (const k of [-3.9, -2.2, -0.4, 0, 0.7, 1.5, 3.8]) {
          const at = ({ center, half }, len) => (top + k * len - center[0]) / (2 * half[0]) + 0.5; assert.ok(Math.abs(at(went, piece) - at(win, had)) < 1e-9 && went.center[1] === win.center[1] && went.half[1] === win.half[1], `${what}, to ${piece}, ${k} repeats from the top: at ${at(went, piece)} of the window, and it was at ${at(win, had)}`);
          const it = onto(fromWin(WIN_BAND, top + k * piece, h, [0, 0, 0])); if (!it) { assert.ok(Math.abs(k * piece) > win.half[0], `${what}, to ${piece}, ${k} repeats from the top: no tile of the window holds it`); continue; }
          const then = top + k * had, [read, high] = toWin(WIN_BAND, ...apply(back, it), [0, 0]), off = then - read - round * Math.round((then - read) / round);
          assert.ok(Math.abs(off) < 1e-6 && Math.abs(high - h) < 1e-6, `${what}, to ${piece}, ${k} repeats from the top: it stood at ${then.toFixed(4)} and is read at ${read.toFixed(4)}, ${off.toFixed(4)} off, for a round of ${round}`);
        }
      }
      assert.ok(news >= 4, `${what}: ${news} new pieces`);
    }
  } finally { on.close(); }
});

// (a phone's half-plane has a larger window than its other views have, and which of the two stands was told by the window's longer side: one of 832 texels by 320 was taken for the half-plane's, thrown away and made anew in every frame, and never
//  seen. That was the band's on a phone in full screen, and the geodesic strip's on any. Mon 28 Dec 2026)
test('on a phone the window of finer ink stays from frame to frame however long the screen is', () => {
  for (const [id, height] of [['pixel-10', 771], ['pixel-10', 960], ['pixel-9', 875], ['pixel-9', 997]]) {
    const { viewport: { width }, dpr, touch } = pick(id)[0], on = desk(width, height, dpr, { touch, gpuClass: 'mobile_mid' });
    try {
      for (const sig of ['ff', 'of', '3333']) for (const chart of ['disc', 'log', 'band', ...(sig === 'ff' ? ['geodesic'] : [])]) {
        const frame = on.open(sig, chart); let got = null; for (let i = 0; i < 40; i++) got = frame();
        if (on.f.stats().hypZoomActive) assert.ok(got.childActive, `${sig} in ${chart} on a ${id} of ${width} by ${height}: a window is made, and not seen`);
      }
    } finally { on.close(); }
  }
});

// (The three flat maps of the ball had a cube of 512 a face on every device: 5.5, 3.8 and 3.8 px to a texel at the worst of the laptop's picture; and Peirce's 3.5 since it opens larger, Wed 30 Dec 2026, for the places that are asked lie farther from its four points. Peirce's square, of which his note n-1207-142805
// said "it's actually quite blurry", kept it until Fri 1 Jan 2027, and keeps it where time runs backwards and on every card that is none of Apple's largest: plan-fluid-sphere.js, dyeFaceRes, has what the finer one takes the card)
test('on his laptop the three flat maps of the ball are drawn from the cube that the globe has, half as fine again as they were, and Peirce\'s square from its own where time runs backwards, and on a desk with a smaller card', () => {
  const facesOf = (frame) => { let got = null; for (let i = 0; i < 8; i++) got = frame(); return [on.f.stats().sphereDyeFaceRes, got.worstPpt]; };
  let on = desk(1705, 1082, 2, { card: 'Apple M4' });
  try {
    for (const sig of BALLS) for (const [chart, was, face] of [['peirce', 3.46, 512], ['lee', 3.84, 768], ['mercator', 3.75, 768]]) {
      const [now, px] = facesOf(on.open(sig, chart));
      assert.ok(now === face && Math.abs(px - was * 512 / face) < 0.02, `an M4, ${sig} on ${chart}: ${now} a face, ${px.toFixed(2)} px to a texel`);
    }
  } finally { on.close(); }
  on = desk(1705, 1082, 2, { card: 'Apple M5 Max' });
  try {
    for (const sig of BALLS) for (const [chart, was] of [['peirce', 3.46], ['lee', 3.84], ['mercator', 3.75]]) {
      const [face, px] = facesOf(on.open(sig, chart));
      assert.ok(face === 768 && Math.abs(px - was * 512 / face) < 0.02, `${sig} on ${chart}: ${face} a face, ${px.toFixed(2)} px to a texel`);
    }
    for (const [sig, law] of [['432', 'c2.1.0_t2.r0.0'], ['226', 't2.r0.0'], ['44', 'c2.1_t2.r0'], ['2*3', 't2.r0.1'], ['*532', 't2.r0.r0.r0'], ['2x', 't2.r0'], ['*', 't2.r0']]) {
      const faces = ['globe', 'stereo', 'peirce', 'lee', 'mercator'].map((chart) => facesOf(on.open(sig, chart, law))[0]);
      assert.deepEqual(faces, [768, 768, 512, 768, 768], `${sig} under ${law}`);
    }
    // (an assignment that turns no time round is as good as none)
    assert.equal(facesOf(on.open('432', 'peirce', 'c2.1.0'))[0], 768);
  } finally { on.close(); }
});

test('in a zoom in and out again the grid of the window is made anew where its budget and its shape change, three times each way at the most, and not all the way', () => {
  const on = desk(1705, 1082);
  try {
    for (const chart of ['disc', 'log', 'band', 'klein']) for (const sig of ['3333', '*642']) {
      const frame = on.open(sig, chart), sizes = []; let was = '';
      const look = (zoom, zooming) => { frame(zoom, { zooming }); const w = on.f.stats().hypZoomWin, now = w ? `${w.dyeW} x ${w.dyeH}` : ''; if (now && now !== was) sizes.push(`${now} at ${zoom.toFixed(2)}`); if (now) was = now; };
      for (let i = 0; i < 60; i++) look(1, false);
      const opened = Math.max(1, sizes.length);   // (a surface that is sharp without one gets it on the way in)
      for (let i = 0; i <= 72; i++) look(2.2 ** (i / 72), true); for (let i = 0; i < 40; i++) look(2.2, false);
      const inwards = sizes.length;
      for (let i = 0; i <= 72; i++) look(2.2 ** (1 - i / 72), true); for (let i = 0; i < 40; i++) look(1, false);
      assert.ok(inwards - opened <= 3 && sizes.length - inwards <= 3, `${sig} in ${chart}: ${sizes.join(', ')}`);
    }
  } finally { on.close(); }
});
