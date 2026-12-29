// The ink of the Jets by what a view shows of it. His notes n-1220-112435 ("I think the log radial disk should replace the client disk") and
// n-1217-163411 ("just keep the band view; it's nicer."): on a desk both views drew the Jets from half the grid that Poincaré's disc had, and their
// window of finer ink opened later, for the rules named the charts; and the band's window was a rectangle of Poincaré's disc, whose texels are three
// times as large at a wide picture's sides as in its middle, and larger there than those of the grid under it (Sun 27 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { jetVelocityGrid } from '../src/jet-velocity-grid.js';
import { buildJets } from '../src/jets.js';
import { startRadialParams, resetRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { standOnBand, waistLength } from '../src/band-line.js';
import { isRingChart, ringRest, setRingRound } from '../src/ring-chart.js';
import { cornerFrom } from '../src/chart-common.js';
import { chartGeom, scaleMax, unproject } from '../src/chart.js';
import { liesLevel } from '../src/chart-kinds.js';
import { computeHypChildPlan, discDetailRadius, winResAtOne, WIN_PX } from '../src/fluid-child-plan.js';
import { computeViewportPptGrid, inkPitchH } from '../src/fluid-ppt.js';
import { WIN_BAND, WIN_DISC, WIN_UHP, fromWin, maxWinTravel, poincareToHyp, shrinkAt, toWin } from '../src/fluid-hyp-window.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-shaders.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { apply, mdot, mul, rot, tx, ty } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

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

/** The page's engine on a card that draws nothing, on his laptop, in a window W by H; or on another of his screens. */
function desk(W, H, dpr = 2, { touch = false, gpuClass = 'desktop_high' } = {}) {
  const { gl } = createMockGl({ shaders: null, without: ['ONE_MINUS_SRC_ALPHA', 'deleteVertexArray', 'uniform2i'], own: (g) => ({ uniformBlockBinding() {}, bufferSubData() {}, texImage2D() {}, checkFramebufferStatus: () => g.FRAMEBUFFER_COMPLETE }) });
  const was = { document: globalThis.document, window: globalThis.window, screen: globalThis.screen };
  const parentElement = { insertBefore() {} }, canvas = { width: 0, height: 0, style: {}, className: '', parentElement, setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (k) => (k === 'webgl2' ? gl : null) };
  globalThis.document = { createElement: () => canvas };
  globalThis.screen = { width: W, height: H };
  globalThis.window = { devicePixelRatio: dpr, innerWidth: W, innerHeight: H, matchMedia: (q) => ({ matches: touch && /coarse/.test(q) }) };
  const f = createFluidGL({ parentElement, setAttribute() {} }, { gpuClass });
  f.setVisible(true);
  return {
    f, W, H, dpr,
    /** The surface as the page opens it in that chart; or as an address has it (k=…). */
    open(sig, chart) {
      const m = sig.startsWith('k=') ? decode(sig) : makeModel(parseSignature(sig)); if (m.kind === 'H') startRadialParams(areaOfState(m.st), true); if (liesLevel(chart)) standOnBand(m); if (isRingChart(chart)) setRingRound(waistLength(m));
      // (with what the page's jets ask of the flow's grid: a piece with a narrow wedge has a window of its own reach)
      const d = buildFluidDomain(m), picToDom = picToDomMatrix(m, d);
      f.setDomain(d, { preserve: false, burst: false, chart, jetGrid: jetVelocityGrid(d, buildJets(m, d)) });
      return (zoom = 1, more = {}) => { f.step(1 / 60, { tier: 0, ...more }); f.render({ W, H, dpr, chart, zoom, uhpAngle: 0, picToDom, tier: 0, ...more }); return f.getFidelityMetrics(); };
    },
    close() { resetRadialParams(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; },
  };
}
const HYPERBOLIC = precoded().filter((sig) => makeModel(parseSignature(sig)).kind === 'H');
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
  assert.ok(missed.length <= 0.04 * all, `${missed.length} of ${all}: ${missed.join('; ')}`);
});

// (from a zoom of 1.38 on a window was opened whichever was the finer, it or the piece's own ink, which on an iPad has 1,024 texels since 18 Dec 2026. In all of the 20 zoomed visits there of 20 to 26 Dec that could be told the
//  window was the coarser one: 2∗32 at 1.4 times had 1.9 px to a texel for 0.7, and 3∗4 at 3 times in the log-radial disc 3.4 for 2.2, for a minute)
test('a zoom opens the window of finer ink where it is the finer of the two, and nowhere is what is shown coarser than the piece\'s own ink, on each of his screens', () => {
  const some = ['*642', '3*4', '2*32', '3333', 'oo', 'ooo'].concat(HYPERBOLIC.filter((_, i) => i % 15 === 0)); let shut = 0, open = 0;
  for (const [id, gpuClass] of [['ipad-chrome', 'tablet_high'], ['laptop', 'desktop_high'], ['pixel-10', 'mobile_mid']]) {
    const { viewport: { width, height }, dpr, touch } = pick(id)[0], on = desk(width, height, dpr, { touch, gpuClass });
    try {
      for (const chart of ['disc', 'log', 'band']) for (const sig of some) {
        const frame = on.open(sig, chart);
        for (const zoom of [1.4, 3]) {
          let got = null; for (let i = 0; i < 40; i++) { got = frame(zoom); if (i === 5 && !on.f.stats().hypZoomActive) break; }
          if (on.f.stats().hypZoomActive) open++; else shut++;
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
        // (brought nearer by a key, about the top of the waist, as disc.js stands it; and beside it the band that shows the surface as large)
        for (const [i, zoom] of [1, 2, 3.5, 6].entries()) {
          const band = bands[i], got = settled(frame, zoom, { cx: width / 2, cy: height / 2 + down(zoom) }), is = `${sig} at ${zoom} times on ${id}: ${got.worstPpt.toFixed(2)} px to a texel, the piece's own ink has ${got.parentWorstPpt.toFixed(2)}, and as near, at ${asNear[i].toFixed(2)}, the band has ${band.toFixed(2)}`;
          if (got.childActive) open++; else shut++;
          if (!(got.worstPpt > 0) || got.worstPpt > 1.03 * got.parentWorstPpt || got.worstPpt > Math.max(1.66, 1.3 * band)) said.push(is);
        }
      }
    } finally { on.close(); }
  }
  assert.deepEqual(said, []); assert.ok(shut > 12 && open > 40, `${open} views with a window, ${shut} without`);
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

// (The three flat maps of the ball had a cube of 512 a face on every device: 5.5, 3.8 and 3.8 px to a texel at the worst of the laptop's picture. Peirce's square, of which his note n-1207-142805
// said "it's actually quite blurry", keeps it: the globe's cube takes the card 40 to 70 parts in a hundred longer there, and his laptop's had no room for that on Sun 27 Dec 2026: plan-fluid-sphere.js, dyeFaceRes)
test('on a desk Lee\'s triangle and Mercator\'s strip are drawn from the cube that the globe has, half as fine again as they were, and Peirce\'s square from its own', () => {
  const on = desk(1705, 1082);
  try {
    for (const sig of ['532', '432', '×']) for (const [chart, was, face] of [['peirce', 5.53, 512], ['lee', 3.84, 768], ['mercator', 3.75, 768]]) {
      const frame = on.open(sig, chart); let got = null; for (let i = 0; i < 8; i++) got = frame();
      assert.ok(on.f.stats().sphereDyeFaceRes === face && Math.abs(got.worstPpt - was * 512 / face) < 0.02, `${sig} on ${chart}: ${on.f.stats().sphereDyeFaceRes} a face, ${got.worstPpt.toFixed(2)} px to a texel`);
    }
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
