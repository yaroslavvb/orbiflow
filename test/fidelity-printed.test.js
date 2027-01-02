// The page's own count of how sharp a printed figure is (src/fidelity-printed.js). His note of Tue 22 Dec 2026, 12:02, of oo in the
// Surface: "it's actually quite blurry and pixelated"; the episode of that minute has one pixel to a texel, sharp. Principle
// 10: a fault that he saw and the page did not count is first the meter's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { torusCell } from '../src/torus-print.js';
import { skinParts, skinPrint } from '../src/skin-print.js';
import { nearCopies } from '../src/printed-near.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { createSurfaceQuality } from '../src/surface-quality.js';
import { finePlaces, fineParts } from '../src/fine-pictures.js';
import { whole } from '../src/in-steps.js';
import { finerParts, sightOf } from '../src/open-picture.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { setCoatDensity } from '../src/browser.js';
import { chartGeom } from '../src/chart.js';
import { resetFlags } from '../src/flags.js';
import { shapeOf } from './_open-helpers.js';
import { drag, notches, openSheet } from './_open-hand-helpers.js';
import { recordingGL } from './_fluid-card.js';
import { mountCanvas } from './_gl-mock.js';
import { withPage } from './support/page-of.js';

const HIS_OO = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0';
/** A camera on the closed figure, straight on: `px` of the canvas to one of the figure's own units, `turn` about the upright. */
function cameraOf(px, W, H, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), d = 40, vp = new Float64Array(16), rows = [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  // (from far away: the figure's depth changes nothing)
  for (let j = 0; j < 3; j++) { vp[4 * j] = rows[0][j] * (2 * px / W) * d; vp[4 * j + 1] = rows[1][j] * (2 * px / H) * d; vp[4 * j + 3] = -rows[2][j]; }
  vp[15] = d;
  return vp;
}
/** What the stage hands the meter, for a printed surface that wears a picture of `size` texels: `how`, as torus-print.js lays it. */
function sampleOf(m, size, how, turn = 0, px = 800) {
  const shape = printedUnfold(m, how.cell?.disc ? { disc: true } : how.cell), { pos } = shape.mesh.at(1), n = pos.length / 3, corners = new Float32Array(12 * n);
  for (let i = 0; i < n; i++) corners.set([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], 12 * i);
  return { vp: cameraOf(px, 3164, 1770, turn), corners, stride: 12, size, frame: { t: 1, tile: 0, shape, view: m.st.view, ...how } };
}

test('his oo as it was: a texel over some ten pixels, where the page counted one; as it is now, a third of that', () => {
  const m = decode(HIS_OO), shape = printedUnfold(m, { disc: true }), read = createPrintMeter();
  const was = read(sampleOf(m, 1160, { cell: { disc: true, reach: 4.4 } }), 3164, 1770);
  // (at the copy of the tile that lies nearest the middle, onto which oo opens since the same day; at the tile's own the worst was over 20)
  assert.ok(was.ppt > 7 && was.ppt < 16 && was.worstPpt > 14, JSON.stringify(was));
  const near = nearCopies(m, skinPrint(m, 'quotient'), shape.mesh.at(1), shape.home), lens = 1 / Math.tanh((near.reach + 0.3) / 2);
  const now = read(sampleOf(m, 2048, { near, cell: { disc: true, reach: 0, lens } }), 3164, 1770);
  assert.ok(now.ppt < was.ppt / 2.4 && now.worstPpt < was.worstPpt / 2.4, JSON.stringify({ was, now }));
});

test('a figure at rest is judged by the sharp pictures that it is read off, and not by the one that it has while it moves', () => {
  // (until Sun 27 Dec 2026 it was: a figure that stood still in the Chain was blurry by the page's count, for good, and sharp to the eye)
  for (const [sig, one, sharp] of [['oo', 1.7, 1.6], ['3333', 1.2, 1], ['ooo', 2.2, 2]]) {
    const m = makeModel(sig), shape = printedUnfold(m, { disc: true }), mesh = shape.mesh.at(1), plain = skinPrint(m, 'quotient', { dark: true }), made = shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home);
    let r = 0;
    for (let i = 0; i < mesh.pos.length; i += 3) r = Math.max(r, Math.hypot(mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]));
    const near = nearCopies(m, plain, mesh, shape.home), px = 800 / r, sample = sampleOf(m, 2048, { near, cell: { disc: true, reach: 0, lens: 1 / Math.tanh((near.reach + 0.3) / 2) } }, 0, px);
    const { pictures } = whole(finePlaces(m, made, mesh, { scale: px, side: 2048, most: 6 })), fine = whole(fineParts(m, made, pictures)), read = createPrintMeter(), moves = read(sample, 3164, 1770), rests = read({ ...sample, fine }, 3164, 1770);
    assert.ok(moves.ppt > one && rests.ppt < sharp && rests.ppt < 0.75 * moves.ppt && rests.worstPpt < moves.worstPpt, `${sig}: ${JSON.stringify({ moves, rests })}`);
    assert.deepEqual(read(sample, 3164, 1770), moves, `${sig}: and as it moves again by the one`);
  }
});

test('it goes by the picture and the screen: twice the texels halve it, twice the canvas doubles it, and a still eye is not read again', () => {
  const m = makeModel('3333'), cell = { disc: true, reach: 0, lens: 1.4 }, read = createPrintMeter(), one = sampleOf(m, 1024, { cell });
  const a = read(one, 3164, 1770), b = read({ ...one, size: 2048 }, 3164, 1770), c = read(one, 6328, 3540);
  assert.ok(Math.abs(b.ppt / a.ppt - 0.5) < 1e-6 && Math.abs(c.ppt / a.ppt - 2) < 1e-6);
  assert.ok(Math.abs(Math.log2(b.worstPpt / a.worstPpt) + 1) < 0.13 && a.worstPpt >= a.ppt);
  const d = read(one, 3164, 1770);
  assert.equal(read(one, 3164, 1770), d);
  const turned = read({ ...one, vp: cameraOf(800, 3164, 1770, 0.6) }, 3164, 1770);
  assert.ok(turned.ppt > 0 && turned.ppt !== d.ppt, 'another eye is');
});

test('the Jets are as sharp as the coarser of two: the picture that the figure is read off, and the ink that this is made of', () => {
  // (until Tue 29 Dec 2026 the meter went by the picture alone: the ink of 23∞ was seven px of the screen to a cell, and the page counted what its picture had)
  for (const sig of ['oo', '3333', '23i']) {
    const m = makeModel(sig), shape = printedUnfold(m, { disc: true }), mesh = shape.mesh.at(1), made = shape.partsOf ? shape.partsOf(skinPrint(m, 'quotient', { dark: true })) : skinParts(skinPrint(m, 'quotient', { dark: true }), mesh, shape.home), near = nearCopies(m, null, mesh, shape.home, made);
    const piece = buildFluidDomain(m), toPiece = (view) => mul(picToDomMatrix(m, piece).M, mul(m.st.view, PLANES[1].inv(view))), read = createPrintMeter(), bare = sampleOf(m, 2048, { near, cell: { disc: true, reach: 0, lens: 1 / Math.tanh((near.reach + 0.3) / 2) } }), at = (side) => read({ ...bare, ink: { piece, side, toPiece } }, 3164, 1770);
    const picture = read(bare, 3164, 1770), [fine, plain, coarse, more] = [65536, 1024, 128, 64].map(at);
    assert.ok(Math.abs(fine.ppt / picture.ppt - 1) < 0.02, `${sig}: ink that is finer than any picture takes nothing from it, ${JSON.stringify({ picture, fine })}`);
    // (the picture of 23∞, which runs up its horn, is coarser yet than an ink of 1024)
    assert.ok(plain.ppt >= (sig === '23i' ? 1 : 1.1) * picture.ppt && coarse.ppt > 3.5 * plain.ppt, `${sig}: ${JSON.stringify({ picture, plain, coarse })}`);
    assert.ok(Math.abs(more.ppt / coarse.ppt - 2) < 0.03, `${sig}: with half as many cells a side each is twice as wide, ${more.ppt / coarse.ppt}`);
    assert.deepEqual(read(bare, 3164, 1770), picture, `${sig}: and without any ink to go by, by the picture`);
  }
});

test('and by the ink on a card alone that has finer ink for a figure: a phone and a tablet are asked nothing of it, and count as they did', () => {
  // (the way home of its 700 triangles was worked out there for every picture of Play and of a slider)
  const m = makeModel('oo'), shape = printedUnfold(m, { disc: true }), mesh = shape.mesh.at(1), near = nearCopies(m, skinPrint(m, 'quotient', { dark: true }), mesh, shape.home), piece = buildFluidDomain(m), said = [];
  const bare = sampleOf(m, 2048, { near, cell: { disc: true, reach: 0, lens: 1 / Math.tanh((near.reach + 0.3) / 2) } }), picture = createPrintMeter()(bare, 3164, 1770).ppt;
  let asked = 0, says = { childActive: false, dyeRes: 256, source: 'fluid-h' };
  const fluid = { isActive: () => true, hasDomain: () => true, getFidelityMetrics: () => says, getDomain: () => { asked++; return piece; } };
  const count = (card) => {
    asked = 0;
    const quality = createSurfaceQuality({ page: { view: { m } }, c3El: { width: 3164, height: 1770 }, getStage: () => null, guests: { active: () => false }, meter: { fidelity: { sampleMetrics: ({ ppt }) => said.push(ppt) } } });
    quality.sample({ stage: { card: () => card, printSampling: () => bare }, m, print: { kind: 'jets', torusMode: 'paint' }, fluid }); return said.pop();
  };
  const laptop = count('desktop_high'); assert.ok(asked > 0 && laptop > 2 * picture, `${laptop} by an ink of 256 cells, and ${picture} by the picture`);
  for (const card of ['tablet_high', 'mobile_mid', 'mobile_low', 'desktop_igpu']) { assert.equal(count(card), picture, card); assert.equal(asked, 0, card); }
  // (and by the pixels that the engine has drawn that picture with there: a fourth of the stage's on a lower level of the quality. Until Thu 31 Dec 2026 a late card's figure was said to be as sharp as ever)
  for (const [out, times] of [[1, 1], [2.048, 2.048], [3.3, 3.3], [undefined, 1]]) {
    says = { childActive: false, dyeRes: 65536, source: 'fluid-h', canvasUpscale: out }; const ppt = count('desktop_high');
    assert.ok(Math.abs(ppt / picture / times - 1) < 0.03, `${out}: ${ppt} for ${picture}`); assert.equal(count('tablet_high'), picture, `${out}, on a tablet`);
  }
});

test('and the figure is looked at again once the stage has laid its mesh, though neither it nor the eye is another', () => {
  // (the first look at ff after the donut was of the donut's corners: 156 px of the screen to one, and it stood there until the eye moved)
  const m = makeModel('3333'), read = createPrintMeter(), sample = sampleOf(m, 2048, { cell: { disc: true, reach: 0, lens: 1.4 } }), others = { ...sample, corners: sample.corners.map((v) => 9 * v), laid: 1 };
  const wrong = read(others, 3164, 1770), right = read({ ...sample, laid: 2 }, 3164, 1770);
  assert.ok(wrong.ppt > 3 * right.ppt, JSON.stringify({ wrong, right }));
  assert.equal(read({ ...sample, laid: 2 }, 3164, 1770), right);
});

test('the flat pillows and the cylinder are read by their own repeat; off the screen, and with no picture, there is nothing to say', () => {
  const read = createPrintMeter();
  const m = makeModel('o');
  assert.ok(torusCell(m, 'chain'), 'the donut has a meter of its own (fidelity-torus.js)');
  for (const sig of ['2222', '632', '**']) {
    const flat = makeModel(sig), basis = { inverse: [0.2, 0, 0, 0.2], basis: [5, 0, 0, 5] }, got = read(sampleOf(flat, 1160, { cell: basis }, 0.3, 500), 3164, 1770);
    assert.ok(got && got.ppt > 0.2 && got.ppt < 60 && got.worstPpt >= got.ppt, `${sig}: ${JSON.stringify(got)}`);
  }
  const oo = sampleOf(decode(HIS_OO), 1160, { cell: { disc: true, reach: 4.4 } }), away = { ...oo, vp: oo.vp.map((v, i) => (i === 12 ? 1e3 : v)) };
  assert.equal(read(away, 3164, 1770), null);
  assert.equal(read({ ...oo, size: 0 }, 3164, 1770), null);
  assert.equal(read(null, 3164, 1770), null);
});

// ---- beside the scissors, where the Pattern is in sight too and the shape wears the picture that stands there
/** The page's count of a flow on `sig` in a pane of W by H CSS px, as the page's own loop draws it and its host reads it, on a screen with two px to one of those. `wide`: how many the picture has across it (0: the screen's); `worn`: the cells of ink that the shape asks for. */
function countOfPane(sig, kind, [W, H], { wide = 0, worn = 0, zoom = 1 } = {}) {
  const canvas = mountCanvas(recordingGL().gl), was = globalThis.window, m = makeModel(sig), none = () => null, no = () => false, zero = () => 0, noop = () => {};
  canvas.overlayCanvas.setAttribute = noop; globalThis.window = { devicePixelRatio: 2, innerWidth: 1717, innerHeight: 908 }; resetFlags(); setCoatDensity(wide / W);
  try {
    const size = { width: W, height: H }, disc = {
      zoom, get scaleE() { return 200 * zoom; }, Rpx: () => chartGeom('disc', W, H, 0, zoom).Rpx, rect: () => size, stop: noop, paintView: () => ({ W, H, targetPx: 20, originScale: 200 }),
      moving: no, holding: no, renderPath: () => '', lodState: none, lodInfo: () => ({ drsScale: 1, patScale: 1 }), blurInfo: none, marksShown: () => ({}), names: () => [], isGlActive: no,
    };
    const loop = createFluidLoop({ canvas: canvas.overlayCanvas, getModel: () => m, getPrintKind: () => kind, getChartKind: () => 'disc', getUhpAngle: zero, isDark: () => true, isShown2: () => true, isDecomposing: () => true, getDisc: () => disc, getWornInk: () => worn, request: noop, later: noop, cancelLater: noop });
    loop.applyOnLoad(); for (let i = 0; i < 3; i++) assert.equal(loop.stepAndRender(1 / 60, { openSec: 1 / 60, stepSec: 1 / 60 }), true, `${sig}: a picture`);
    const host = createPageFidelity(withPage({
      rootEl: { classList: { toggle: noop, add: noop, contains: no } }, c2El: size, c3El: size, isDark: () => true, getModel: () => m, getPrint: () => ({ kind, torusMode: 'paint' }), getDisc: () => disc, getChainGl: none, getMotionPacer: none, getStage: none, getPaneBridge: () => ({ on: false, getGl: none }), getPane: none,
      getFluid: () => ({ hasDomain: () => true, isActive: () => true, standsIn: no, isPainting: no, isRunning: () => true, getGlContext: none, getSceneTex: none, getGpuMetrics: none, consumeTransitions: () => [], stats: () => ({}), getFidelityMetrics: () => loop.getFidelityMetrics() }),
      getPlayCtrl: () => ({ getPlay: none }), getFluidInitStats: () => ({}), getFstate: () => ({ fluidRunning: true }), getLodGov: () => ({}), getSlideSettleFrames: zero, decSlideSettleFrames: noop, getFrameDrawCount: zero, getLastFrameBlurred: no, isShown2: () => true, isShown3: () => true,
      fluidy: () => true, activeChart: () => 'disc', isRosette: no, getTimes: () => ({}), fitMain: noop, request: noop,
    }));
    host.afterFrameFidelity({ t: performance.now(), dtSec: 1 / 60 }, { blurNow: false, activeDraw: false, camAcc: createCameraAccumulator(), cameraSnap: { view: m.st.view } });
    const { ppt, worstPpt, simPpt, grade } = host.fidelity.get(); return { ppt, worstPpt, simPpt, grade };
  } finally { setCoatDensity(0); resetFlags(); canvas.restore(); if (was === undefined) delete globalThis.window; else globalThis.window = was; }
}

test('with the scissors on a flow is counted by the px of the screen: in the small pane it is as sharp as it would be with no shape that wears it, however many px the picture has for that', () => {
  // (the shape has a picture of 2048 px, and with the scissors on that is in sight itself, across 334 CSS px of his laptop's window: 6 px to one of those, where the screen has two. By them the ink of ooo and oooo had 2.8 px to a cell in the page's count,
  // blurry, and 0.9 by the screen's. Found Tue 29 Dec 2026; until then a window of finer ink hid it)
  const SMALL = [334, 307], LARGE = [1357, 908], near = (a, b) => Math.abs(a / b - 1) < 1e-3;
  for (const kind of ['jets', 'fluid']) for (const sig of ['ooo', 'oooo', 'oo', '22f', '3333', '2223']) for (const zoom of [0.5, 1, 3]) {
    const more = { worn: 1408, zoom }, fine = countOfPane(sig, kind, SMALL, { ...more, wide: 2048 }), plain = countOfPane(sig, kind, SMALL, more), name = `${sig} in the ${kind}, ${zoom} times as near: ${JSON.stringify({ fine, plain })}`;
    assert.ok(plain.ppt > 0 && near(fine.ppt, plain.ppt) && near(fine.worstPpt, plain.worstPpt) && near(fine.simPpt, plain.simPpt) && fine.grade === plain.grade, name);
    if (zoom === 1) assert.equal(fine.grade, 'sharp', name);
    // (and in the large pane, where the picture has the screen's own px, the same ink is as many times wider as the pane is larger)
    const large = countOfPane(sig, kind, LARGE, more).ppt / plain.ppt; assert.ok(Math.abs(large / (LARGE[1] / SMALL[1]) - 1) < 0.03, `${name}, and ${large} times that in the large pane`);
  }
});

// ---- what lies open and a hand brings nearer
// Since the evening of Thu 24 Dec 2026 a hand slides what Unfold has laid open, and brings it nearer. The tile wears a picture that was drawn for it as it lies there by itself: eight times nearer a texel lay over eight
// pixels, and the page's count said one, sharp.
/** So many pixels a texel covers where the tile stands in the middle of the pane: its own triangles there, from the picture that it wears to the canvas, by area. */
function byTriangles({ lies: { kappa, pole, camera, x, y, shift }, frame: { shape, cell }, size }, W, H) {
  const { uv, tri } = shape.mesh.at(0), plane = PLANES[kappa], n = uv.length / 2, px = [], tx = [];
  for (let i = 0; i < n; i++) {
    const p = plane.lift(uv[2 * i], uv[2 * i + 1]), q = apply(camera, p), w = kappa > 0 ? (pole ? q[2] + 1 : q[2]) : 1, [a, b] = plane.flat(apply(shape.view, p)), r = Math.hypot(a, b);
    px.push([((q[0] / w) * x + shift[0]) * W / 2, ((q[1] / w) * y + shift[1]) * H / 2]);
    const k = !kappa ? size : 0.47 * size * cell.lens * (cell.pole === 0 ? 2 / (1 + r * r) : 1) * (cell.reach ? Math.log((1 + r) / (1 - r)) / cell.reach / r : 1) * (cell.even ? 1 / Math.hypot(1, r) : 1);
    tx.push([a * k, b * k]);
  }
  let all = 0, sum = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [i, j, k] = [tri[t], tri[t + 1], tri[t + 2]], mid = [0, 1].map((c) => (px[i][c] + px[j][c] + px[k][c]) / 3);
    if (Math.abs(mid[0]) > 0.05 * W || Math.abs(mid[1]) > 0.05 * W) continue;
    const [u, v, p, q] = [[px, j], [px, k], [tx, j], [tx, k]].map(([of, l]) => [of[l][0] - of[i][0], of[l][1] - of[i][1]]), D = p[0] * q[1] - p[1] * q[0], area = Math.abs(u[0] * v[1] - u[1] * v[0]);
    if (Math.abs(D) < 1e-9 || area < 1e-9) continue;
    const m = [u[0] * q[1] - v[0] * p[1], v[0] * p[0] - u[0] * q[0], u[1] * q[1] - v[1] * p[1], v[1] * p[0] - u[1] * q[0]].map((c) => c / D), two = m.reduce((c, d) => c + d * d, 0), det = m[0] * m[3] - m[1] * m[2];
    all += area; sum += area * Math.sqrt((two + Math.sqrt(Math.max(0, two * two - 4 * det * det))) / 2);
  }
  return all ? sum / all : 0;
}

test('what lies open is as sharp as it is seen: brought nearer a texel covers as many more pixels, on the disc, the plane and the globe, wherever in the tile a hand has it', () => {
  const W = 3410, H = 2052, read = createPrintMeter(), I = [1, 0, 0, 0, 1, 0, 0, 0, 1], lie = (shape, zoom = 1, by = I) => printFrame({ shape, t: 0, tile: 1e-9, zoom, off: [0, 0], cellScale: 1, hand: { by, zoom: 1, off: [0, 0] } }, W / 2, H / 2);
  for (const [sig, pole, cells] of [['3333', 1, [{ lens: 1.6 }, { lens: 1, reach: 4 }]], ['3333', 0, [{ lens: 1, pole: 0 }]], ['442', 1, [{}]], ['532', 1, [{ lens: 2 }, { lens: 1.5, even: true }]]]) {
    const shape = shapeOf(makeModel(sig), pole), k = shape.kappa ?? 0, plane = PLANES[k], { uv, tri } = shape.mesh.at(0), own = lie(shape).camera;
    /** The motion that brings the middle of a triangle of the tile, that share of them on, to the middle of the pane. */
    const to = (part) => { const t = 3 * Math.floor((part * tri.length) / 3), mid = [0, 1].map((c) => (uv[2 * tri[t] + c] + uv[2 * tri[t + 1] + c] + uv[2 * tri[t + 2] + c]) / 3); return k ? plane.toOrigin(apply(own, plane.lift(...mid))) : I; };
    for (const cell of cells) {
      const of = (zoom, by, size = 2000) => ({ lies: lie(shape, zoom, by), frame: { shape, cell }, size }), one = read(of(1), W, H).ppt, what = `${sig}, ${JSON.stringify(cell)}`;
      assert.ok(Math.abs(read(of(8), W, H).ppt / one - 8) < 1e-3 && Math.abs(read(of(1, I, 4000), W, H).ppt / one - 0.5) < 1e-3, `${what}: eight times nearer, and of a picture twice as large`);
      for (const [zoom, part] of [[4, 0.5], [8, 0.13], [12, 0.37], [12, 0.93]]) {
        const got = read(of(zoom, to(part)), W, H).ppt, want = byTriangles(of(zoom, to(part)), W, H);
        assert.ok(want > 0 && Math.abs(got / want - 1) < 0.08, `${what}, ${zoom} times nearer, its triangle ${part} in the middle: ${got}, and by its triangles ${want}`);
      }
      // (where a copy stands there it has the tile's own ink, as sharp as in the tile's middle; and where a coloring tells the copies apart, that of its own place in the picture. A ball that is turned away draws back, and is by so much sharper: open-ball.js)
      const far = plane.lift(k > 0 ? 0.8 : 0.6, 0.1), gone = k ? plane.toOrigin(far) : I, large = (8 * one * lie(shape, 8, gone).x) / lie(shape, 8).x, away = read(of(8, gone), W, H).ppt / large, apart = read({ ...of(8, gone), frame: { shape: { ...shape, alike: () => false }, cell } }, W, H).ppt / large;
      assert.ok(Math.abs(away - 1) < 0.02, `${what}, slid away: ${away}`);
      const dense = (q) => { const [a, b] = plane.flat(apply(shape.view, q)); return 1 - k * (a * a + b * b); }, less = dense([0, 0, 1]) / dense(apply(plane.inv(own), far));
      if (cell.lens > 1 && !cell.even) assert.ok(Math.abs(apart / less - 1) < 0.01 && Math.abs(less - 1) > 0.15, `${what}, each in its own colours: ${apart} of ${less}`);
    }
    assert.equal(read({ lies: lie(shape), frame: { shape, cell: cells[0] }, size: 0 }, W, H), null, 'a print that is a rule has no texels');
    // (and where a hand has rested, a finer part of the picture may be read there: open-picture.js, finerParts, which finds the place and its softness by itself)
    const [cell] = cells, hand = { by: I, zoom: 1, off: [0, 0] }, frame = { shape, cell, t: 0, tile: 1e-9, zoom: 8, off: [0, 0], cellScale: 1, hand }, sample = { lies: lie(shape, 8), frame, size: 2000 }, { ppt } = read(sample, W, H);
    const { s, soft } = sightOf(frame, { width: W / 2, height: H / 2, openW: W / 2, density: 2 }, 2000)(0, 0), of = (mid) => read({ ...sample, frame: { ...frame, parts: [{ k: 5, mid, by: [5, 0, 0, 5] }] } }, W, H).ppt / ppt;
    assert.ok(Math.abs(soft / ppt - 1) < 0.01, `${sig}: ${ppt} px to a texel, and by the other count ${soft}`);
    assert.ok(Math.abs(of(s) - 0.2) < 1e-9 && of(s.map((v) => v + 0.3)) === 1, `${sig}: with a part five times finer there it is ${of(s)}, and with one elsewhere ${of(s.map((v) => v + 0.3))}`);
  }
  // (where a zoom about another place has brought the disc's middle out of the pane it is read at the place that is nearest to that. A copy lies there, by so much smaller than the tile in the middle, and as finely printed)
  const shape = shapeOf(makeModel('237')), at = (off) => { const lies = printFrame({ shape, t: 0, tile: 1e-9, zoom: 1, off: [off, 0], cellScale: 1, hand: { by: I, zoom: 1, off: [0, 0] } }, W / 2, H / 2); return { ppt: read({ lies, frame: { shape, cell: { lens: 1.6 } }, size: 2000 }, W, H).ppt, u: Math.min(0.65, Math.max(0, (-1 - lies.shift[0]) / lies.x)) }; };
  const middle = at(0), beside = at(-3); assert.deepEqual([middle.u, beside.u], [0, 0.65]);
  assert.ok(Math.abs(beside.ppt / middle.ppt / (1 - 0.65 ** 2) - 1) < 0.02, `${beside.ppt} of ${middle.ppt}`);
});

test('where a hand has slid the open tile aside, and nothing lies in the middle of the pane, it is as sharp as what is seen nearest to that; and with nothing in sight there is nothing to say', () => {
  // (it was asked about a place beside the tile, which wears nothing: 19 px of the screen to one on ooo, whose picture was crisp. Found Fri 25 Dec 2026)
  const width = 1376, height = 894, size = 2048, pane = { width, height, openW: width, density: 2 }, read = (frame) => createPrintMeter()({ lies: printFrame({ ...frame, tile: frame.tile || 1e-9 }, width, height, width), frame, size }, 2 * width, 2 * height);
  for (const [sig, strokes] of [['ooo', [[688, 500, 1200, 860], [688, 500, 1100, 700]]], ['oo', [[688, 500, 1200, 860], [688, 500, 1100, 700]]], ['442', [[688, 500, 1200, 860]]]]) {
    const S = openSheet(sig, { size: [width, height] }); S.wake(); S.frames(2); notches(S, 3, [728, 507]); for (const [a, b, c, d] of strokes) { drag(S, [40 + a, 60 + b], [40 + c, 60 + d], { moves: 8, stay: 4 })(); S.frames(60); }
    const bare = { ...S.told, parts: null, partsIn: null }, frame = { ...bare, parts: finerParts(bare, pane, { size }) }, look = sightOf(frame, pane, size), seen = Array.from({ length: 60 * 40 }, (_, i) => look(-1 + ((i % 60) + 0.5) / 30, -1 + (Math.floor(i / 60) + 0.5) / 20)?.seen).filter((v) => v > 0), got = read(frame).ppt;
    assert.ok(!look(0, 0) && seen.length > 20, `${sig}: ${seen.length} places in sight, and one in the middle`); assert.ok(got >= 0.99 * Math.min(...seen) && got <= 1.01 * Math.max(...seen), `${sig}: ${got} px to one, and what is seen has ${Math.min(...seen)} to ${Math.max(...seen)}`);
    assert.equal(read({ ...frame, hand: { ...frame.hand, by: [1, 0, 0, 0, 1, 0, 0, 0, 1].map((v, i) => (S.m.kind === 'E' && i === 2 ? 90 : v)) }, ...(S.m.kind === 'E' ? {} : { hand: { ...frame.hand, by: PLANES[1].toOrigin([Math.sinh(14), 0, Math.cosh(14)]) } }) }), null, `${sig}: out of sight`);
  }
});
