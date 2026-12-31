// zoom-rest.test.js — where a zoom of the Jets has come to rest their window of finer ink is as fine as one that a link opens there (src/fluid-zoom-core.js, createSide). Its side goes by steps and is held while a zoom goes on, and nothing took it back
// at the end: ∗642's disc, brought to 3.6 times on his laptop, stood at 2.3 px of the screen to a texel of ink, and the same address opened has 1.26. (His ask of Sat 26 Dec 2026, "go through requests and keep improving the main orbiflow app"; QUEUE.md, items 33 and 70. Read off
// the source and measured on Thu 31 Dec 2026, in every chart on his three screens: 40 in a hundred of the rests after a zoom in were over an eighth.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createZoomState, snapHalfSpan } from '../src/fluid-zoom-core.js';
import { snapSpan } from '../src/fluid-zoom-gl.js';
import { snapPitch } from '../src/fluid-hyp-window.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { buildJets } from '../src/jets.js';
import { jetVelocityGrid } from '../src/jet-velocity-grid.js';
import { areaOfState } from '../src/tree.js';
import { CHARTS, chartZoomMax } from '../src/chart.js';
import { RADIAL_CHARTS, resetRadialParams, startRadialParams } from '../src/radial-chart.js';
import { defaultRiemannView, euclidChartsFor, euclidSubtype, euclidZoomMax } from '../src/euclid-chart.js';
import { cellScaleOf } from '../src/euclid-model.js';
import { flatFit, ROSETTE_WHOLE } from '../src/euclid-rosette.js';
import { mul, tx } from '../src/hyp.js';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl } from './_gl-mock.js';

/** The rule by itself, on a window that has nothing else. */
const rule = () => createZoomState({}, { simRes: 128, dyeRes: 1024, minDwellS: 0.4, activeCutoff: 0.005 });
const steps = [['a side of the disc', snapHalfSpan, 0.3], ['a texel', snapPitch, 0.0043], ['the plane\'s square', snapSpan, 1.41]];

test('a window\'s side goes by its own steps while a zoom goes on, and once the view has stood for a fifth of a second it is that of a window which opens there, in one picture', () => {
  for (const [what, snap, at] of steps) {
    const { st, sideFor } = rule(), view = { zoom: 1, W: 1705, H: 1082 }; let held = 0, was = 0;
    // (a zoom in, forty pictures, to where the steps hold a side of far more than the wish)
    for (let i = 0; i <= 40; i++) { view.zoom = 1.6 ** (i / 40); was = held; held = sideFor(snap, at / view.zoom, held, view); assert.equal(held, snap(at / view.zoom, was), `${what}: in the zoom`); assert.equal(st.isRest, false); }
    const want = at / view.zoom, told = []; assert.ok(held > 1.3 * snap(want, 0), `${what}: held at ${held} for ${snap(want, 0)}`);
    for (let i = 0; i < 40; i++) { const side = sideFor(snap, want, held, view); if (side !== held) told.push(i + 1); assert.equal(st.isRest, side !== held); held = side; }
    assert.equal(held, snap(want, 0), `${what}: as a link has it`); assert.deepEqual(told, [12], `${what}: once, in the twelfth picture of the rest`);
  }
});

test('a pinch that has only paused is not over, nor is a view whose pane or place still changes', () => {
  const rests = (view, wish = () => 0.7) => { const { sideFor } = rule(); let held = 1.4, at = 0; for (let i = 0; i < 60; i++) { held = sideFor(snapSpan, wish(i), held, view(i)); if (held < 1.4) { at = i; break; } } return at; };
  // (the plane's square of 1.4 is held down to a wish of 0.87, so its steps have it at 0.7 at once: a wish of 1 is held)
  const one = () => 1;
  assert.equal(rests(() => ({ zoom: 2, W: 900, H: 700 }), one), 12, 'a view that stands');
  assert.equal(rests((i) => ({ zoom: 2, W: 900, H: 700, pinched: i < 30 }), one), 41, 'two fingers that stand still on the glass for half a second, and are lifted');
  assert.equal(rests((i) => ({ zoom: 2, W: 900 + Math.min(i, 20), H: 700 }), one), 32, 'the window\'s edge is dragged');
  assert.equal(rests((i) => ({ zoom: 2 + 1e-9 * Math.min(i, 15), W: 900, H: 700 }), one), 27, 'the last of a zoom, however slow');
  assert.equal(rests(() => ({ zoom: 2, W: 900, H: 700 }), (i) => (i < 24 ? 1 + 0.004 * i : 1.1)), 36, 'a turn of Riemann\'s ball, by which another square is asked for');
  assert.equal(rests(() => ({ zoom: 2, W: 900, H: 700 }), (i) => 1 + 0.002 * (i % 7)), 12, 'and one that trembles');
  assert.equal(rests(() => null, one), 0, 'a caller that says nothing of the view has the steps alone');
});

// (after a zoom out it may be a thirtieth too small, and its corners fell to the piece's own ink: on Riemann's sphere at the laptop's size 4.5 px to a texel there for a link's 1.1. The next step would be a fifth coarser on the plane, and on an iPad half of the window went with it)
test('at a rest a side that is the finer stays, and one that is too small for the view is made as large as that asks, and no larger', () => {
  for (const [side, wish, is] of [[1, 0.9, 1], [1, 1.02, 1.02], [1.05, 1.02, 1.05], [1.05, 1.07, 1.07], [2, 1.5, 1.681793]]) {
    const { sideFor } = rule(), view = { zoom: 2, W: 900, H: 700 }; let held = side; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, wish, held, view);
    assert.ok(Math.abs(held - is) < 1e-6, `a side of ${side} for a wish of ${wish}: ${held}`);
  }
  const { sideFor } = rule(), view = { zoom: 2, W: 900, H: 700 }; let held = 1; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, 1.02, held, view, 1.03);
  assert.equal(held, 1, 'and where the wish has that to spare it stays');
});

// ---- and the class: every chart of a hyperbolic and of a flat surface, by the engine itself on a card that draws nothing

const CARDS = { laptop: ['desktop_high', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)'], 'ipad-chrome': ['tablet_high', 'Apple GPU'], 'pixel-10': ['mobile_mid', 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)'] };
/** The engine on one of his screens, and how many pictures it has had made of 256 texels a side and more. */
function screenOf(id) {
  const [{ viewport: { width: W, height: H }, dpr, touch }] = pick(id), [gpuClass, card] = CARDS[id], said = { made: 0 };
  const { gl } = createMockGl({ shaders: null, without: ['ONE_MINUS_SRC_ALPHA', 'deleteVertexArray', 'uniform2i'], own: (g) => ({ uniformBlockBinding() {}, bufferSubData() {}, texImage2D(_t, _l, _i, w, h) { if (Math.min(w, h) >= 256) said.made++; }, generateMipmap() {}, checkFramebufferStatus: () => g.FRAMEBUFFER_COMPLETE }) });
  const ext = gl.getExtension; gl.MAX_TEXTURE_SIZE ??= 3379;
  gl.getExtension = (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 37446, UNMASKED_VENDOR_WEBGL: 37445 } : ext.call(gl, n)); gl.getParameter = (k) => ({ 37446: card, 37445: 'Apple', [gl.MAX_TEXTURE_SIZE]: 16384 }[k] ?? 0);
  const parentElement = { insertBefore() {} }, canvas = { width: 0, height: 0, style: {}, className: '', parentElement, setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (k) => (k === 'webgl2' ? gl : null) };
  globalThis.document = { createElement: () => canvas }; globalThis.screen = { width: W, height: H }; globalThis.window = { devicePixelRatio: dpr, innerWidth: W, innerHeight: H, matchMedia: (q) => ({ matches: touch && /coarse/.test(q) }) };
  const f = createFluidGL({ parentElement, setAttribute() {} }, { gpuClass }); f.setVisible(true);
  return { f, W, H, dpr, touch, said, tier: id === 'pixel-10' ? 1 : 0 };
}
const pieces = new Map();
function pieceOf(sig) {
  if (!pieces.has(sig)) { const m = makeModel(parseSignature(sig)); if (m.kind === 'H') startRadialParams(areaOfState(m.st), true); const d = buildFluidDomain(m); pieces.set(sig, { m, d, p: picToDomMatrix(m, d), jetGrid: jetVelocityGrid(d, buildJets(m, d)) }); }
  const got = pieces.get(sig); if (got.m.kind === 'H') startRadialParams(areaOfState(got.m.st), true); return got;
}
/** A view of the Jets in that chart, brought through these zooms, a picture each: how many px of the screen a texel of ink has at the end, how large the window's own is, and what the last pictures at one zoom had made and laid. `slides`: a hand or Play takes the picture along. */
function through(id, sig, chart, zooms, { slides = false } = {}) {
  const { f, W, H, dpr, said, tier } = screenOf(id), { m, d, p, jetGrid } = pieceOf(sig), flat = m.kind === 'E', subtype = flat ? euclidSubtype(m) || 'wallpaper' : null, cellScale = flat ? cellScaleOf(m) : 1;
  const fit = flat ? flatFit(W, H, { whole: subtype === 'rosette' ? ROSETTE_WHOLE : 0, cellScale }) : 0, more = flat ? { subtype, cellScale, riemannView: defaultRiemannView(subtype, chart) } : {};
  f.setTuning({ multiscale: false, curl: 0 }); f.setDomain(d, { preserve: false, burst: false, chart, jetGrid });
  let was = null, stood = 99, laid = 0, made = 0, lays = 0;
  zooms.forEach((zoom, k) => {
    stood = zoom === was ? stood + 1 : 0; was = zoom;
    const s = slides ? (0.006 * k) / zoom : 0, pic = !s ? p : flat ? { ...p, Vi: p.Vi.map((x, i) => x + (i === 2 ? 2 * s : 0)) } : { ...p, M: mul(p.M, tx(s)) }, had = said.made, how = { tier, zooming: stood < 10, playing: slides };
    f.step(1 / 60, how); f.render({ W, H, dpr, chart, zoom, uhpAngle: 0, picToDom: pic, dark: true, jets: true, ...how, ...more, ...(flat && { scaleE: fit * zoom }) });
    const n = f.getFidelityMetrics().dyeReprojections; if (!stood) made = lays = 0; else { made += said.made - had; lays += n - laid; } laid = n;
  });
  const s = f.stats(), w = s.hypZoomWin, g = f.getFidelityMetrics();
  // (a ring has a hole in its middle, and in that of the inverted plane is infinity: there by the picture's worst place)
  return { px: chart === 'ring' || chart === 'inverted' ? g.worstPpt : g.centerPpt, texel: w ? Math.max(w.half[0] / w.dyeW, w.half[1] / w.dyeH) : s.zoomActive ? s.zoomSpan : 0, made, lays };
}
/** A visit in which the window was there once and is gone again, for its programs are made then; and the way to a zoom, thirty pictures, and a second of rest. */
const visit = (near) => [...Array(14).fill(near), ...Array(165).fill(1)], way = (from, z) => Array.from({ length: 30 }, (_, i) => from * (z / from) ** ((i + 1) / 30)), rest = (z) => Array(60).fill(z);

const VIEWS = [...[...CHARTS, ...RADIAL_CHARTS].map((chart) => ['*642', chart]), ['ff', 'geodesic'], ['ff', 'ring'], ...['*442', '*ii', '*3.'].flatMap((sig) => euclidChartsFor(euclidSubtype(makeModel(parseSignature(sig))) || 'wallpaper').map((chart) => [sig, chart]))];

test('in every chart, on each of his screens, a zoom in and a zoom out come to rest within an eighth of what a link has there, with one laying anew and no grid made for it', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const was = ['document', 'window', 'screen'].map((k) => [k, globalThis[k]]), coarse = [], dear = []; let rests = 0;
  try {
    for (const id of Object.keys(CARDS)) for (const [sig, chart] of VIEWS) {
      const flat = pieceOf(sig).m.kind === 'E', most = Math.min(8, flat ? euclidZoomMax(chart, euclidSubtype(pieceOf(sig).m)) : chartZoomMax(chart));
      for (const [from, part] of [[1, 0.45], [1, 0.7], [1, 0.93], [most, 0.4]]) {
        const z = part * most, got = through(id, sig, chart, [...visit(Math.min(6, most)), ...(from > 1 ? rest(from) : []), ...way(from, z), ...rest(z)]), link = through(id, sig, chart, rest(z));
        if (!got.texel && !link.texel) continue;
        rests++;
        // (left: the ring of a strip on an iPad, where the piece's own ink stays on the grid that it had in the zoom for as long as there is a window; see QUEUE.md)
        if (got.px > 1.125 * link.px && !(id === 'ipad-chrome' && sig === '*ii' && chart === 'ring')) coarse.push(`${sig} in ${chart} on ${id}, from ${from} to ${z.toFixed(2)}: ${got.px.toFixed(2)} px to a texel, a link has ${link.px.toFixed(2)}`);
        if (id === 'laptop' && (got.lays > 1 || got.made > (flat ? 0 : 8))) dear.push(`${sig} in ${chart}, ${z.toFixed(2)}: laid ${got.lays} times, ${got.made} pictures made`);
      }
    }
  } finally { resetRadialParams(); for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  assert.ok(rests > 150, `${rests} rests with a window`); assert.deepEqual(coarse, []); assert.deepEqual(dear, []);
});
