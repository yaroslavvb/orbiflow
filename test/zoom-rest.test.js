// zoom-rest.test.js — where a zoom of the Jets has come to rest their window of finer ink is as fine as one that a link opens there (src/fluid-zoom-core.js, createSide). Its side goes by steps and is held while a zoom goes on, and nothing took it back
// at the end: ∗642's disc, brought to 3.6 times on his laptop, stood at 2.3 px of the screen to a texel of ink, and the same address opened has 1.26. (His ask of Sat 26 Dec 2026, "go through requests and keep improving the main orbiflow app"; QUEUE.md, items 33 and 70. Read off
// the source and measured on Thu 31 Dec 2026, in every chart on his three screens: 40 in a hundred of the rests after a zoom in were over an eighth.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createZoomState, snapHalfSpan } from '../src/fluid-zoom-core.js';
import { snapSpan } from '../src/fluid-zoom-gl.js';
import { ZOOM_SHADERS } from '../src/fluid-flat-zoom-shaders.js';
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
import { mul, rot } from '../src/hyp.js';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl } from './_gl-mock.js';
import { glsl } from './_glsl.js';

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

// (Play takes 442 round on Riemann's sphere, and what that asks of the window goes to and fro by a fifth each way, some two seconds long. With a rest told at every third of it the iPad's window was laid anew three times a round, once of them for a hundredth more. Found as this
// rule was read over, Thu 31 Dec 2026)
test('a zoom has one rest: where the picture goes on from there the window\'s side goes by its own steps, and once it lies still again it is that of a window which opens there', () => {
  const wish = (i) => 2.4 * 1.2 ** Math.sin((2 * Math.PI * i) / 230), { sideFor } = rule(), view = { zoom: 3, W: 1376, H: 894 }; let held = 4;
  for (let i = 0; i < 12; i++) held = sideFor(snapSpan, wish(0), held, view);
  assert.equal(held, snapSpan(wish(0), 0), 'the rest of the zoom');
  let alone = held; const sides = [], byItself = [];
  for (let i = 1; i <= 1150; i++) { const side = sideFor(snapSpan, wish(i), held, view), own = snapSpan(wish(i), alone); if (side !== held) sides.push(i); if (own !== alone) byItself.push(i); held = side; alone = own; }
  assert.deepEqual(sides, byItself, 'five rounds: laid anew where its steps say so'); assert.ok(sides.length <= 2, `${sides.length} times`);
  const laid = []; for (let i = 0; i < 40; i++) { const side = sideFor(snapSpan, 2.4 / 1.2, held, view); if (side !== held) laid.push(i + 1); held = side; }
  assert.equal(held, 2); assert.deepEqual(laid, [13], 'it is still again: once, in the twelfth picture after the first that stands');
  // (and on the plane Play turns through the places at which the wish stands for a while)
  held = 2.83; view.playing = true; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, 1.9, held, view); assert.equal(held, 2.83, 'no rest while it plays');
  view.playing = false; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, 1.9, held, view); assert.equal(held, 2, 'and one once it stands');
  Object.assign(view, { playing: true, chart: 'riemann' }); for (let i = 0; i < 40; i++) held = sideFor(snapSpan, 1.4, held, view); assert.equal(held, snapSpan(1.4, 0), 'another chart, taken while it plays, is a view of its own');
});

// (after a zoom out it may be a thirtieth too small, and its corners fell to the piece's own ink: on Riemann's sphere at the laptop's size 4.5 px to a texel there for a link's 1.1. The next step would be a fifth coarser on the plane, and on an iPad half of the window went with it)
test('at a rest a side that is the finer stays, and one that is too small for the view is made as large as that asks, and no larger', () => {
  for (const [side, wish, is] of [[1, 0.9, 1], [1, 1.02, 1.02], [1.05, 1.02, 1.05], [1.05, 1.07, 1.07], [2, 1.5, 1.681793]]) {
    const { sideFor } = rule(), view = { zoom: 2, W: 900, H: 700 }; let held = side; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, wish, held, view);
    assert.ok(Math.abs(held - is) < 1e-6, `a side of ${side} for a wish of ${wish}: ${held}`);
  }
  const { sideFor } = rule(), view = { zoom: 2, W: 900, H: 700 }; let held = 1; for (let i = 0; i < 40; i++) held = sideFor(snapSpan, 1.02, held, view, () => 1.02 / 1.03);
  assert.equal(held, 1, 'and where the wish has that to spare it stays');
});

// (a disc that stands beside the open controls, a zoom about a place at the side, Riemann's sphere: a link's window leaves the ends of the pane out, and the zoom's wider one had most of them. With a link's at the rest a tenth of the pane went soft in one picture)
test('where a link\'s window would leave the ends of the view out, one at a rest is laid no finer than so that it has them, and one that has them only just stays', () => {
  const view = { zoom: 2, W: 900, H: 700 }, wish = 0.0043, fine = snapPitch(wish, 0);
  const after = (steps, need) => { const { sideFor } = rule(); let held = 2 ** (steps / 6) * fine, laid = 0; for (let i = 0; i < 40; i++) { const side = sideFor(snapPitch, wish, held, view, () => need); if (Math.abs(side / held - 1) > 1e-9) laid++; held = side; } return [+(held / fine).toFixed(3), laid]; };
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => after(k, wish / 1.03)), [[1, 0], [1, 1], [1, 1], [1, 1], [1, 1]], 'one that has all of the view: how many times a link\'s its side is, and how often it was laid');
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => after(k, 1.15 * fine)), [[1, 0], [1.122, 0], [1.15, 1], [1.15, 1], [1.15, 1]], 'one that would have it at 1.15 times a link\'s');
  assert.deepEqual([1, 2, 3].map((k) => after(k, 1.24 * fine)), [[1.122, 0], [1.26, 0], [1.24, 1]], 'and at 1.24: for a sixtieth finer it is not laid anew');
});

// The plane's window reads the picture that it had by a soft cubic, for under a zoom it does so again and again. At a rest it does it once, and by that the finest edges of the picture were a twelfth less steep for ten pictures.
test('the one laying anew of the plane\'s window at a rest leaves its finest edges as steep as they were', () => {
  // (a picture of 64 texels a side with an edge up and down its middle, as steep as a texel allows, and what a card reads between them)
  const N = 64, texel = (i) => { const x = Math.max(0, Math.min(N - 1, i)) + 0.5 - 32.3, v = 1 / (1 + Math.exp(-2.2 * x)); return [v, v, v, 1]; };
  const read = (x) => { const at = x * N - 0.5, i = Math.floor(at), f = at - i; return texel(i).map((v, k) => v * (1 - f) + texel(i + 1)[k] * f); };
  const picture = { at: ([x]) => read(x), fetch: ([i]) => texel(i), size: [N, N] }, none = Array(12).fill([0, 0, 0, 0]), noStep = Array(12).fill([0, 0]);
  // (its helpers are handed lists of the cell's symmetries, which the reader in Node takes without their length)
  const run = glsl(ZOOM_SHADERS.ZOOM_SHIFT_INIT_FS.replace(/(vec[24] \w+)\[12\](?=[,)])/g, '$1')), span = 1, finer = 2 ** -0.5;
  const laid = (how) => { const row = []; for (let i = 20; i < 44; i++) row.push(run({
    uSelf: picture, uParent: picture, uPrevTex: picture, uSize: [N, N], uShiftTexels: [0, 0], uForceInit: 1, uIsVel: 0, uParentRes: 64, uOrigin: [0.5 - finer / 2, 0.5 - finer / 2], uSpan: finer * span, uHasPrevChild: how, uPrevOrigin: [0, 0], uPrevSpan: span,
    uCurlScale: 0, uCascadeAmp: 0, uParentCrisp: 0.45, uVelBox: 0, uDomainType: 0, uRosette: [0, 0], uInv: [1, 0, 0, 1], uE1: [1, 0], uE2: [0, 1], uSymCount: 1, uDomCenter: [0.5, 0.5], uSymM: none, uSymT: noStep, uSymA: none, uTime: 0,
  }, [i + 0.5, 32.5]).o[0]); return Math.max(...row.slice(1).map((v, i) => v - row[i])) / (finer / N); };
  const had = Math.max(...Array.from({ length: 24 }, (_, i) => texel(i + 21)[0] - texel(i + 20)[0])) * N;
  // (and the page reads it again as it is shown: with 1.15 of the steepness here the finest detail of the shown picture is what it was, by its second differences)
  assert.ok(laid(1) < 0.87 * had, `under a zoom ${(laid(1) / had).toFixed(2)} of its steepness`);
  assert.ok(laid(2) > 1.05 * had && laid(2) < 1.25 * had, `at a rest ${(laid(2) / had).toFixed(2)} of it`);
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
/** A view of the Jets in that chart, brought through these zooms, a picture each: how many px of the screen a texel of ink has at the end, how large the window's own is, and what the last pictures at one zoom had made and laid. steps: how often the window's side was another there. `turns`: how far Play has turned the picture by the k-th of them, a ball rolled and any other about its middle; `alone`: from which on nobody tells the window of a rest; `cx`: its middle stands so far across the pane. */
function through(id, sig, chart, zooms, { turns = null, alone = Infinity, cx = 0.5 } = {}) {
  const { f, W, H, dpr, said, tier } = screenOf(id), { m, d, p, jetGrid } = pieceOf(sig), flat = m.kind === 'E', subtype = flat ? euclidSubtype(m) || 'wallpaper' : null, cellScale = flat ? cellScaleOf(m) : 1;
  const fit = flat ? flatFit(W, H, { whole: subtype === 'rosette' ? ROSETTE_WHOLE : 0, cellScale }) : 0, more = flat ? { subtype, cellScale, riemannView: defaultRiemannView(subtype, chart) } : {};
  f.setTuning({ multiscale: false, curl: 0 }); f.setDomain(d, { preserve: false, burst: false, chart, jetGrid });
  let was = null, stood = 99, laid = 0, made = 0, lays = 0, fades = false, shown = 0, steps = 0, side = 0;
  zooms.forEach((zoom, k) => {
    stood = zoom === was ? stood + 1 : 0; was = zoom;
    const a = turns?.(k) ?? 0, onBall = chart === 'riemann' || chart === 'inverted', pic = !a || onBall ? p : { ...p, Vi: mul(p.Vi, rot(a)) }, had = said.made, how = { tier, zooming: stood < 10, playing: !!turns, pinched: k >= alone };
    f.step(1 / 60, how); f.render({ W, H, dpr, chart, zoom, uhpAngle: 0, picToDom: pic, dark: true, jets: true, ...how, ...more, ...(a && onBall && { riemannView: mul([1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], more.riemannView) }), ...(cx !== 0.5 && { cx: cx * W, cy: H / 2 }), ...(flat && { scaleE: fit * zoom }) });
    const { dyeReprojections: n, childBlend } = f.getFidelityMetrics(); if (!stood) { made = lays = 0; fades = false; } else { made += said.made - had; lays += n - laid; if (childBlend < shown) fades = true; } laid = n; shown = childBlend;
    if (flat) { const { zoomSpan } = f.stats(); steps = !stood ? 0 : steps + (side > 0 && zoomSpan !== side ? 1 : 0); side = zoomSpan; }
  });
  const s = f.stats(), w = s.hypZoomWin, g = f.getFidelityMetrics();
  // (a ring has a hole in its middle, and in that of the inverted plane is infinity: there by the picture's worst place)
  return { px: chart === 'ring' || chart === 'inverted' ? g.worstPpt : g.centerPpt, texel: w ? Math.max(w.half[0] / w.dyeW, w.half[1] / w.dyeH) : s.zoomActive ? s.zoomSpan : 0, made, lays, fades, steps, dye: w ? Math.sqrt(w.dyeW * w.dyeH) : g.dyeRes };
}
/** A visit in which the window was there once and is gone again, for its programs are made then; and the way to a zoom, thirty pictures, and a second of rest. */
const visit = (near) => [...Array(14).fill(near), ...Array(165).fill(1)], way = (from, z) => Array.from({ length: 30 }, (_, i) => from * (z / from) ** ((i + 1) / 30)), rest = (z) => Array(60).fill(z);

const VIEWS = [...[...CHARTS, ...RADIAL_CHARTS].map((chart) => ['*642', chart]), ['ff', 'geodesic'], ['ff', 'ring'], ...['*442', '*ii', '*3.'].flatMap((sig) => euclidChartsFor(euclidSubtype(makeModel(parseSignature(sig))) || 'wallpaper').map((chart) => [sig, chart]))];

test('in every chart, on each of his screens, a zoom in and a zoom out come to rest within an eighth of what a link has there, with one laying anew, no grid made for it, and the window in sight all the while', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const was = ['document', 'window', 'screen'].map((k) => [k, globalThis[k]]), coarse = [], dear = [], anew = []; let rests = 0;
  try {
    for (const id of Object.keys(CARDS)) for (const [sig, chart] of VIEWS) {
      const flat = pieceOf(sig).m.kind === 'E', most = Math.min(8, flat ? euclidZoomMax(chart, euclidSubtype(pieceOf(sig).m)) : chartZoomMax(chart));
      for (const [from, part] of [[1, 0.45], [1, 0.7], [1, 0.93], [most, 0.4]]) {
        const z = part * most, got = through(id, sig, chart, [...visit(Math.min(6, most)), ...(from > 1 ? rest(from) : []), ...way(from, z), ...rest(z)]), link = through(id, sig, chart, rest(z));
        if (!got.texel && !link.texel) continue;
        rests++;
        // (a ball and a disc of the plane, where a link's window leaves the ends of the pane out: the test below. And left: the ring of a strip on an iPad, where the piece's own ink stays on the grid that it had in the zoom for as long as there is a window; see QUEUE.md)
        const times = ['riemann', 'proj', 'inverted'].includes(chart) ? 1.45 : 1.13;
        if (got.px > times * link.px && !(id === 'ipad-chrome' && sig === '*ii' && chart === 'ring')) coarse.push(`${sig} in ${chart} on ${id}, from ${from} to ${z.toFixed(2)}: ${got.px.toFixed(2)} px to a texel, a link has ${link.px.toFixed(2)}`);
        // (a tablet has its finer grid some six pictures into a rest: there the window came in anew, over the piece's own soft ink, for half a second after every zoom)
        if (!flat && got.fades) anew.push(`${sig} in ${chart} on ${id}, from ${from} to ${z.toFixed(2)}`);
        if (id === 'laptop' && (got.lays > 1 || got.made > (flat ? 0 : 8))) dear.push(`${sig} in ${chart}, ${z.toFixed(2)}: laid ${got.lays} times, ${got.made} pictures made`);
      }
    }
  } finally { resetRadialParams(); for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  assert.ok(rests > 150, `${rests} rests with a window`); assert.deepEqual(coarse, []); assert.deepEqual(dear, []); assert.deepEqual(anew, [], 'the window came in anew');
});

test('as Play takes a flat surface to and fro after the rest of a zoom its window is laid as large as another no oftener than by its steps alone', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const was = ['document', 'window', 'screen'].map((k) => [k, globalThis[k]]), told = []; let swung = 0;
  try {
    // (four rounds of 230 pictures, a ball rolled by 40 degrees and the plane turned by 45)
    for (const id of ['laptop', 'ipad-chrome']) for (const [sig, chart, z] of [['442', 'riemann', 3], ['442', 'inverted', 3], ['2222', 'proj', 3], ['442', 'plane', 2.4]]) {
      const zooms = [...visit(6), ...way(1, z), ...Array(40 + 920).fill(z)], from = zooms.length - 920, turns = (k) => (k < from ? 0 : (Math.PI / 9) * (1 - Math.cos((2 * Math.PI * (k - from)) / 230))), of = (how) => through(id, sig, chart, zooms, { turns, ...how }).steps;
      const steps = of(), alone = of({ alone: from }); swung += alone; if (steps > alone) told.push(`${sig} in ${chart} on ${id}: ${steps} times, and by its steps alone ${alone}`);
    }
  } finally { for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  assert.deepEqual(told, []); assert.ok(swung > 40, `${swung} steps in all: the wish goes to and fro`);
});

test('where a link\'s window leaves the ends of the pane out a rest is as fine as it can be with all of the pane in it', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const was = ['document', 'window', 'screen'].map((k) => [k, globalThis[k]]);
  // (how many times a link's the side of a texel is, how often the window was laid in the rest)
  const beside = (sig, chart, z, cx = 0.5, id = 'laptop') => { const got = through(id, sig, chart, [...visit(Math.min(6, 2 * z)), ...way(1, z), ...rest(z)], { cx }), link = through(id, sig, chart, rest(z), { cx }); return [+(got.texel / link.texel).toFixed(2), got.lays]; };
  try {
    // (the middle of the disc stands at 0.39 of his laptop's pane while the controls are open)
    assert.deepEqual(beside('*642', 'disc', 4.16, 0.39), [1, 1], 'the disc beside the controls: a zoom had it 1.26 times a link\'s');
    assert.deepEqual(beside('*642', 'disc', 8, 0.39), [1.04, 1], 'and nearer');
    assert.deepEqual(beside('*442', 'riemann', 4.09, 0.39), [1.2, 1], 'Riemann\'s sphere: 1.41 times in the zoom, and one as fine as a link\'s would leave the corners to the piece\'s own ink, soft at a stroke');
    assert.deepEqual(beside('*442', 'riemann', 3.35, 0.5), [1.19, 0], 'and here the zoom\'s has the pane only just');
    assert.deepEqual(beside('*642', 'disc', 3.35, 0.5), [1, 1], 'a disc in the middle of the pane, where a link\'s window has all of it');
    assert.deepEqual(beside('*442', 'plane', 4.09, 0.5), [1, 1], 'and the plane');
    // (on a piece of twelve walls or more a window has the pane's middle alone, as a link opens it at one and a half times. The one that a zoom has is wider, and cut to that at the rest it left a ring of the pane, 18 % of it, to the piece's own ink)
    const had = through('laptop', 'ooo', 'disc', [...Array(14).fill(3), ...Array(260).fill(1), ...way(1, 1.5), ...rest(1.5)]), link = through('laptop', 'ooo', 'disc', rest(1.5));
    assert.deepEqual([+(had.texel / link.texel).toFixed(2), had.lays], [1.12, 0], 'ooo, on a laptop, whose window for it has the middle of the pane alone');
    const home = through('laptop', 'ooo', 'disc', [...visit(6), ...rest(6), ...way(6, 1.5), ...rest(1.5)]);
    assert.deepEqual([+(home.texel / link.texel).toFixed(2), home.lays], [1.12, 0], 'and on the way out, where it is not laid the wider for ends that it never had');
    // (a tablet's window goes to its finer grid in the eighth picture, before the rest is told. Until it had the pane's ends too there a fifth of the pane went soft in that picture, to ink four times as coarse)
    assert.deepEqual(beside('*642', 'klein', 8, 0.3935, 'ipad-chrome'), [1.1, 1], 'an iPad, where another grid comes with the rest');
    // (and an end counts only where the window has it more than twice as fine as the piece's own ink. With all of them the whole pane was an eighth coarser than a link has it, for a fiftieth of it that is not much finer so)
    assert.deepEqual([4.2, 2.6].map((z) => beside('*642', 'klein', z, 0.3935, 'ipad-chrome')), [[1, 1], [1, 1]], 'the same at 4.2 and at 2.6 times');
    assert.deepEqual(beside('*642', 'uhp', 5.8, 0.5, 'ipad-chrome'), [1, 1], 'the half-plane, whose ends lie by the rim'); assert.deepEqual([beside('3333', 'uhp', 1.4), beside('3333', 'uhp', 4.3, 0.5, 'ipad-chrome')], [[1.12, 0], [1.12, 1]], 'and where they are of use, a tenth of the pane, on a laptop and on an iPad');
    // (a flat window is no wider for them than so that it has 1.6 times the piece's texels, for with fewer it is not shown whole: 4.2 px to a texel there for a link's 2.8)
    assert.deepEqual(beside('*442', 'riemann', 3.2, 0.5, 'ipad-chrome'), [1.05, 1], 'Riemann\'s sphere on an iPad');
  } finally { resetRadialParams(); for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
});

// Between 1.45 and 1.60 times a desk's window keeps the grid that it has, the lesser of two as one comes nearer, so that a zoom goes over them once (hypZoomDyeRes). A few notches of a wheel end there: 3333 at one and a half times stood at 1.8 px to a texel for a link's 1.1, and nine tenths of the pane were soft.
test('a rest between the zooms at which a desk\'s window has the lesser of its grids and the greater has the greater, and its ink goes over with it', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 1);
  const was = ['document', 'window', 'screen'].map((k) => [k, globalThis[k]]);
  try {
    for (const chart of ['disc', 'band', 'klein']) for (const z of [1.47, 1.5, 1.57]) {
      const got = through('laptop', '3333', chart, [...visit(z), ...way(1, z), ...rest(z)]), link = through('laptop', '3333', chart, rest(z)), at = `${chart}, ${z}`;
      assert.ok(Math.abs(got.texel / link.texel - 1) < 0.13, `${at}: a side of ${(got.texel / link.texel).toFixed(2)} times a link's`);
      assert.ok(got.px < 1.13 * link.px && got.px < 1.65, `${at}: ${got.px.toFixed(2)} px to a texel, a link has ${link.px.toFixed(2)}`);
      assert.ok(got.lays <= 1 && !got.fades, `${at}: laid ${got.lays} times${got.fades ? ', and it came in anew' : ''}`);
    }
    const nearer = through('laptop', '3333', 'disc', [...visit(1.5), ...way(1, 1.5), ...rest(1.5), ...way(1.5, 1.9)]), home = through('laptop', '3333', 'disc', [...visit(1.5), ...way(1, 1.5), ...rest(1.5), ...way(1.5, 1.3)]);
    assert.ok(nearer.dye > 2000 && home.dye < 2000, `on from there the grid is ${nearer.dye} a side, and on the way home ${home.dye}`);
  } finally { resetRadialParams(); for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
});
