// What a zoom has the browser allot. The marks of a ball under the Clocks, the Scrolls and Draw are brought to the card in a canvas and a texture as large as the ball is, and those were made anew for every picture of a zoom: 280 MB in 24 pictures
// on his laptop, 140 on his iPad; and on a phone, whose scrolls come from a canvas too, 62 MB in 24 pictures of any motion. The Jets have a window of finer ink over what a zoom shows, and its grid was made anew as its shape changed, 687 MB over Klein's
// disc. (His note of Tue 29 Dec 2026, 16:44, "it's a little, uh, jittery right now", for what else a picture asks for: QUEUE.md, item 70.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClocksShutter, overlayUploadBounds } from '../src/clocks-shutter-gl.js';
import { createFluidHypZoomGL } from '../src/fluid-hyp-zoom-gl.js';
import { computeHypChildPlan } from '../src/fluid-child-plan.js';
import { shapeOfPane } from '../src/fluid-display-hyp-child.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { chartGeom } from '../src/chart.js';
import { makeModel, parseSignature } from '../src/model.js';
import { createMockGl } from './_gl-mock.js';
import { made } from './support/made.js';
import { swapGlobals } from './_dom.js';

const MB = 1e6;
/** A shutter on a card and canvases that draw nothing and say what was allotted (as tools/lib/frame-count.mjs counts it: a canvas at each side that changes), what was told of the marks' texture, and where they were brought. */
async function shutterOn(t) {
  const said = { bytes: 0, used: [], ports: [], copies: [], fulls: 0 };
  const own = {
    FRAMEBUFFER_COMPLETE: 1, getProgramParameter: () => true, getActiveUniform: (_p, i) => ({ name: ['uUsed', 'uMode'][i] || 'uTex' }), getUniformLocation: (_p, name) => name, getAttribLocation: () => 0, checkFramebufferStatus: () => 1, getExtension: () => null,
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}), createTexture: () => ({}), createVertexArray: () => ({}), createFramebuffer: () => ({}), getParameter: () => 0, isContextLost: () => false,
    texImage2D(...a) { const src = a.length > 6 ? null : a[5], [w, h] = src ? [src.width, src.height] : [a[3], a[4]]; said.bytes += 4 * w * h; if (src) said.fulls++; }, uniform4f(at, ...v) { if (at === 'uUsed') said.used.push(v); }, viewport(...v) { said.ports.push(v); },
  };
  const gl = new Proxy(own, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? k : k === 'canvas' ? null : () => {}) });
  const canvasOf = (context) => { const size = { width: 0, height: 0 }; return Object.assign(Object.defineProperties(new EventTarget(), Object.fromEntries(['width', 'height'].map((side) => [side, { get: () => size[side], set(v) { if (v !== size[side]) said.bytes += 4 * v * (side === 'width' ? size.height : size.width); size[side] = v; } }]))), { tagName: 'CANVAS', setAttribute() {}, remove() {}, style: {}, getContext: () => context }); };
  let n = 0;
  const page = swapGlobals({ document: { createElement: () => canvasOf(n++ ? { globalCompositeOperation: '', drawImage: (...a) => said.copies.push(a.slice(1)) } : gl) } }); t.after(() => page.restore());
  const shutter = createClocksShutter({ parentElement: { insertBefore() {} } });
  assert.equal(await made(shutter.prepare), true);
  return { shutter, said };
}
/** The hand of the budgets: in for twelve pictures, and out again. */
const HAND = [...Array.from({ length: 12 }, (_, i) => 1.05 ** (i + 1)), ...Array.from({ length: 12 }, (_, i) => 1.05 ** (11 - i))];

test('a ball that a hand zooms in and out has the room its marks are brought in made three times at the most, and they lie where they did', async (t) => {
  for (const [who, W, H, R] of [['his laptop', 1705, 1082, 490], ['his iPad', 1376, 894, 400]]) for (const [chart, mode] of [['globe', 0], ['the projective disc', 3], ['the equal-area disc', 4]]) {
    const { shutter, said } = await shutterOn(t), w = 2 * W, h = 2 * H, overlay = { tagName: 'CANVAS', width: w, height: h };
    const picture = (zoom) => { said.used.length = said.copies.length = said.ports.length = 0; assert.equal(shutter.blur({ src: { width: w, height: h }, W, H, mode, geom: [W / 2, H / 2, zoom * R], grown: 0.03, taps: 12, soft: 0, paintMesh: () => true, overlay, dark: true }), true); return overlayUploadBounds(mode, W, H, w, h, [W / 2, H / 2, zoom * R]); };
    picture(1); picture(1);
    said.bytes = said.fulls = 0;
    for (const zoom of HAND) {
      const { x0, y0, sw, sh, tw, th } = picture(zoom), [across, down, lastX, lastY] = said.used[0], room = [tw / across, th / down];
      // (what is on the canvas from (0, 0) to (tw, th) is laid over that part of the picture, to the middle of its last points)
      assert.deepEqual(said.copies[0], [x0, y0, sw, sh, 0, 0, tw, th]);
      assert.ok(said.ports.some((v) => v.join() === [x0, y0, sw, sh].join()));
      assert.ok(room.every((x, i) => Math.abs(x - Math.round(x)) < 1e-6 && x >= [tw, th][i]) && Math.abs(lastX * room[0] - (tw - 0.5)) + Math.abs(lastY * room[1] - (th - 0.5)) < 1e-6, `${who}, ${chart}: ${room}`);
    }
    assert.ok(said.fulls <= 3 && said.bytes < 60 * MB, `${who}, ${chart}: ${said.fulls} textures, ${(said.bytes / MB).toFixed(0)} MB in ${HAND.length} pictures`);
    // (and once it stays as large there is no more room than it takes up, for all of that is sent with every picture)
    said.bytes = 0; let last = null;
    for (let i = 0; i < 4; i++) { const { tw, th } = picture(1.2), [across, down] = said.used[0]; last = (tw * th) / ((tw / across) * (th / down)); }
    assert.ok(last > 0.97, `${who}, ${chart}: ${(100 * last).toFixed(0)} in a hundred of its room`);
  }
});

test('a phone\'s scrolls, a canvas of the same size in every picture of a motion, go into the texture that the last ones had', async (t) => {
  const { shutter, said } = await shutterOn(t), src = { width: 854, height: 772 }, picture = (grown) => assert.equal(shutter.blur({ src, W: 427, H: 386, mode: 0, geom: [213, 193, 180], grown, angle: 0.02, taps: 8, soft: 0 }), true);
  picture(0); picture(0.02);
  said.bytes = said.fulls = 0;
  for (let i = 0; i < 24; i++) picture(i % 2 ? 0.02 : 0);
  assert.equal(said.fulls, 0); assert.ok(said.bytes < MB, `${(said.bytes / MB).toFixed(1)} MB in 24 pictures`);
});

/**
 * The finer window of the Jets over a chart of 3333 on a desktop, about the chart's middle at each of the zooms: what its ink was allotted, in how many grids, and by how much the coarsest texel that stood for five pictures was larger than the wanted window needs with
 * as many. (`wantRes`: as the display has it. `open`: so much of the pane is beside the controls, and the chart is in the middle of that: 1345 of his laptop's 1705 px.)
 */
function windowOver(chart, zooms, wantRes, open, [W, H] = [1705, 1082]) {
  const { gl } = createMockGl({ shaders: null }), fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }, hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 2560 }), tex = { attach: (u) => u }, domain = buildFluidDomain(makeModel(parseSignature('3333')));
  const sizes = [[2560, 2560]], coarse = []; let bytes = 0, grids = 0;
  gl.texImage2D = (_t, _l, _i, w, h) => { if (w * h > MB) { bytes += 8 * w * h; grids += 1 / 3; sizes.push([w, h]); } };
  for (const zoom of zooms) {
    const { C, Cinv, wantHalfR, winMode = 0, winCenter = null, winHalf = null, feather = 0.085 } = computeHypChildPlan(chart, { W, H, zoom, G: { ...chartGeom(chart, W, H, 0, zoom), ...(chart === 'band' ? {} : { cx: open / 2 }) } });
    assert.equal(hz.syncWindow(domain, { C, Cinv, wantHalfR, winMode, winCenter, winHalf, feather, isBand: chart === 'band', zoom, parentPpt: 2.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 1 / 60, wantRes, paneAr: W / H }), true);
    // (the grid it has now: the last one made, or one of before that was taken back)
    const [w, h] = sizes.findLast((size) => Math.max(...size) === hz.dyeRes), side = zoom < 1.6 ? Math.max(1536, wantRes) : 2560;
    coarse.push(winHalf ? Math.max(winHalf[0] / w, winHalf[1] / h) / (Math.sqrt(winHalf[0] * winHalf[1]) / side) : 1);
  }
  hz.dispose();
  return { mb: bytes / MB, grids: Math.round(grids), coarsest: Math.max(...coarse.slice(4).map((_, i) => Math.min(...coarse.slice(i, i + 5)))) };
}

test('a zoom of the Jets in and out has as few grids of finer ink made as it has sizes to go through, and their texels are no coarser than a grid was let be before', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const to = (z, n) => Array.from({ length: n }, (_, i) => z ** ((i + 1) / n)), there = (z, n) => [...to(z, n), ...to(z, n).reverse(), 1.02];
  // (from the grid of a window at rest it goes over to 2560 texels a side at 1.6 times, 157 MB for its three pictures, and back. In a slow zoom Klein's shape has another one between, for it is a square no longer long before)
  for (const open of [1705, 1345]) for (const [chart, wantRes, zooms, most] of [['disc', 0, there(2.4, 12), 2], ['disc', 0, there(2.4, 40), 3], ['disc', 0, to(12, 40), 2], ['klein', 1728, there(2.4, 12), 2], ['klein', 1728, there(2.4, 40), 4], ['klein', 1728, to(12, 40), 2], ['band', 1936, there(2.4, 12), 2]]) {
    const { mb, grids, coarsest } = windowOver(chart, zooms, wantRes, open), line = `${chart} in ${open} px, ${zooms.length} pictures up to ${Math.max(...zooms).toFixed(1)} times: ${mb.toFixed(0)} MB in ${grids} grids, a texel ${coarsest.toFixed(2)} times as large as the window needs`;
    if (process.env.SAY) console.log(line);
    assert.ok(grids <= most, line); assert.ok(coarsest < 1.14, line);
  }
});

/** The chart of such a pane whose part `open` is beside the controls. */
const chartIn = (chart, zoom, W, H, open) => ({ ...chartGeom(chart, W, H, 0, zoom), ...(chart === 'band' ? {} : { cx: open / 2 }) });
/** The side of a texel of such a window at the last of the zooms, and its grid. */
function texelAt(chart, zooms, W, H, open) {
  const { gl } = createMockGl({ shaders: null }), fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }, hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 2560 }), tex = { attach: (u) => u }, domain = buildFluidDomain(makeModel(parseSignature('3333')));
  for (const zoom of zooms) {
    const G = chartIn(chart, zoom, W, H, open), { C, Cinv, wantHalfR, winMode = 0, winCenter = null, winHalf = null, feather = 0.085 } = computeHypChildPlan(chart, { W, H, zoom, G });
    hz.syncWindow(domain, { C, Cinv, wantHalfR, winMode, winCenter, winHalf, feather, isBand: chart === 'band', zoom, parentPpt: 2.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 1 / 60, wantRes: chart === 'klein' ? 1728 : 0, paneAr: shapeOfPane(G, W, H) });
  }
  const { half, dyeW, dyeH } = hz.winInfo(); hz.dispose();
  return { texel: Math.max((2 * half[0]) / dyeW, (2 * half[1]) / dyeH), grid: `${dyeW}x${dyeH}` };
}

test('the side of a texel of the Jets\' window is chosen anew wherever its shape has gone on by a fifth, whether the grid is another or stays', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  // (that side goes in sixths of an octave, and is held until it is far too large. Until Tue 29 Dec 2026 a shape that had gone on had another grid made, and with it the side chosen; for some hours of the night after, a grid that stayed kept the old one, and Klein's
  // disc stood at twice its size with a texel 1.4 times as large as before. And a band that stands upright, on a phone or in a high window, was told that it comes to the shape of the pane as that lies)
  const coarse = [], shapeAt = (chart, zoom, ...pane) => { const { winHalf } = computeHypChildPlan(chart, { W: pane[0], H: pane[1], zoom, G: chartIn(chart, zoom, ...pane) }); return winHalf ? Math.log(winHalf[0] / winHalf[1]) : 0; };
  for (const pane of [[1705, 1082, 1345], [1705, 1082, 1705], [900, 1300, 900]]) for (const chart of ['disc', 'klein', 'band']) for (const z of [1.4, 1.7, 2, 2.3]) for (const n of [10, 24, 60]) {
    const way = [...Array(4).fill(1.02), ...Array.from({ length: n }, (_, i) => 1.02 * (z / 1.02) ** ((i + 1) / n)), ...Array(40).fill(z)]; let at = 1.02, shape = shapeAt(chart, at, ...pane);
    for (const zoom of way) { const is = shapeAt(chart, zoom, ...pane); if (Math.abs(is - shape) >= 0.23) { shape = is; at = zoom; } }
    // (as in a window that is opened where the shape had gone on so far the last time)
    const is = texelAt(chart, way, ...pane), opened = texelAt(chart, Array(40).fill(at), ...pane), by = is.texel / opened.texel;
    if (by > 1.13) coarse.push(`${chart} in ${pane.join()}, in to ${z} times in ${n} pictures: a texel ${by.toFixed(2)} times as large as at ${at.toFixed(2)} (${is.grid}, ${opened.grid})`);
  }
  assert.deepEqual(coarse, []);
});

test('the shape of the pane that a window is told is the one it comes to: of a band along it by across it, also where it stands; and none where it lies over a round of a tube', () => {
  for (const [W, H] of [[1705, 1082], [443, 560], [900, 1300], [771, 380]]) for (const chart of ['disc', 'klein', 'band']) {
    const G = chartGeom(chart, W, H, 0, 9), { winHalf } = computeHypChildPlan(chart, { W, H, zoom: 9, G }), told = shapeOfPane(G, W, H);
    assert.ok(Math.abs(Math.log((winHalf[0] / winHalf[1]) / told)) < 0.05, `${chart} in ${W}x${H}: ${(winHalf[0] / winHalf[1]).toFixed(2)}, told ${told.toFixed(2)}`);
  }
  for (const chart of ['geodesic', 'ring']) assert.equal(shapeOfPane(chartGeom(chart, 1705, 1082, 0, 1.5), 1705, 1082), 0);
});
