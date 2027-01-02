// worn-ink.test.js — the ink of the Jets and the Fluid while a closed figure of the hyperbolic plane wears it (src/plan-surface.js, coatInk).
//
// His words of the Surface: "it's actually quite blurry and pixelated" (Tue 22 Dec 2026, 12:02). The figure is read off several copies of the piece, and the Pattern's window of finer ink lies over one of them: so on the figure sharp
// ink ended in soft, and a stream's side had teeth where it went from the one copy to the next. Since Tue 29 Dec 2026 there is no window then: the piece's own ink is finer, its streams are laid as ribbons, as a window lays them, and
// the stars keep a layer of the size that they had.
//
// The engine itself runs here, on a card that draws nothing and keeps what each draw read, wrote and was told (_fluid-card.js), and the text of the ribbons' program is run with numbers of its own (_glsl-card.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine, readTheirTarget } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import * as INK from '../src/fluid-gl-ink.js';
import { SPARK_SHADERS } from '../src/fluid-gl.js';
import * as STEP_TEXTS from '../src/fluid-shaders-sim.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { cutsOf, makeModel, parseSignature, refresh, setLen, shift } from '../src/model.js';
import { goesOver } from '../src/fluid-loop-domain.js';
import { coatInk } from '../src/plan-surface.js';
import { coatPlace } from '../src/coat-place.js';
import { inv, mul, rot, tx } from '../src/hyp.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { isPainted } from '../src/skin-sheet.js';
import { skinParts, skinPrint } from '../src/skin-print.js';
import { resetFlags, setFlags } from '../src/flags.js';

const ends = (d, text) => !!text && d.src.endsWith(text), read = (d, name) => (typeof d.u[name] === 'number' ? d.units[d.u[name]] : null);
/** The draws that paint the ink on its ground. */
const paints = (draws) => draws.filter((d) => d.u.uDark !== undefined && d.u.uDye !== undefined);
/** How much of a window of finer ink a picture shows. */
const windowOf = (draws) => Math.max(...paints(draws).map((d) => d.u.uHypChildParams?.[1] || 0));

/** The Jets of `sig` as the page's loop runs them, where its Pattern opens or slid from there by `slid`. frame(zoom, more): a step and its picture. */
function jetsOn(sig, { device = 'desktop', gpuClass, slid = null } = {}) {
  const m = makeModel(parseSignature(sig)); if (slid) shift(m, slid);
  const piece = buildFluidDomain(m), set = buildJets(m, piece), e = flatEngine(device, undefined, gpuClass), [W, H] = e.size, picToDom = picToDomMatrix(m, piece);
  let t = 0;
  resetFlags(); setFlags({ 'fluid.bloom': false });
  e.f.setDomain(piece, { preserve: false, burst: false, chart: 'disc' }); e.f.setSpecks({ n: 8, size: 0.01 });
  return {
    ...e, m, piece, picToDom, end() { resetFlags(); e.restore(); },
    frame(zoom = 1, more = {}) {
      e.draws.length = 0; t += 1 / 60;
      for (const p of jetPackets(set, t, 1 / 60)) e.f.queueSplat(p);
      e.f.step(1 / 60); e.wait(16);
      e.f.render({ W, H, dpr: 2, chart: 'disc', zoom, dark: true, jets: true, picToDom, ...more });
      return { draws: e.draws.slice(), grid: e.f.stats().dyeRes, window: windowOf(e.draws) };
    },
    frames(n, ...how) { let last; for (let i = 0; i < n; i++) last = this.frame(...how); return last; },
  };
}
const WORN = coatInk('desktop_high', false, 0, 4000);
/** (the card of _glsl-card.js has no numbers without a sign) */
const plainInts = (text) => text.replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1');

test('a figure that wears the ink has the grid that it asks for in the next picture, and no window over it; its streams are ribbons, and the stars have a layer of their own, which every picture lays over the ink', () => {
  // (as near as the page has the picture for them, coat-place.js: there oo and 22f had a window, and 22f and 23∞ an ink of 512)
  let lights = 0;
  for (const [sig, zoom] of [['oo', 1.29], ['22f', 1.22], ['23∞', 1.1], ['3333', 1.69], ['ooo', 1.13]]) {
    const J = jetsOn(sig);
    try {
      J.frames(3, zoom);
      const first = J.frame(zoom, { worn: WORN }); assert.equal(first.grid, WORN, `${sig}: at once`);
      const { draws, window } = J.frames(40, zoom, { worn: WORN }), all = paints(draws);
      assert.ok(all.length && window === 0, `${sig}: a window, ${window}`);
      assert.deepEqual(readTheirTarget(draws), [], `${sig}: no draw reads what it writes`);
      assert.ok(draws.some((d) => ends(d, INK.INK_H_RIBBON_FS)) && !draws.some((d) => ends(d, INK.INK_H_FS)), `${sig}: ribbons, and no round spots`);
      assert.ok(!draws.some((d) => ends(d, SPARK_SHADERS.SPARK_LIT_FS)), `${sig}: no pass lays the stars over so many cells`);
      for (const d of all) {
        assert.equal(read(d, 'uDye').w, WORN, sig);
        assert.deepEqual([d.u.uHypSparkOver, d.u.uHypSparkGain, read(d, 'uHypSpark').w], [1, 1, 1024], `${sig}: the stars are laid over it by the picture`);
      }
      // (its light is the ink made coarser, where the picture asks for it)
      for (const d of draws.filter((d) => d.u.uStarGain !== undefined)) { lights++; assert.ok(d.u.uStarGain === 1 && read(d, 'uStars').w === 1024, `${sig}: and are in its light`); }
    } finally { J.end(); }
  }
  assert.ok(lights > 2, `${lights} of the lights`);
});

test('the Pattern has its own ink again once its window is as good as whole, and until then the finer one: no picture is of round spots on the coarser grid. On a lower level of the quality it goes at once', () => {
  // (about the middle of the fluid's piece)
  const slid = mul(rot(Math.PI / 2), mul(tx(0.64), rot(-Math.PI / 2))), J = jetsOn('oo', { slid }), own = jetsOn('oo', { slid });
  try {
    J.frames(20, 1.29, { worn: WORN });
    // (in front it has no window there, and its picture stays as the figure had it)
    for (let i = 0; i < 200; i++) { const { draws, grid } = J.frame(1); assert.ok(grid === 1408 && draws.some((d) => ends(d, INK.INK_H_RIBBON_FS)), `picture ${i}: on ${grid} cells`); }
    let went = 0;
    for (let i = 0; i < 200; i++) { const { grid, window } = J.frame(2.4); if (grid !== 1408 && !went) { went = i; assert.ok(window > 0.95, `the ink goes under ${window} of the window`); } }
    assert.ok(went > 0, 'the window is whole'); own.frames(220, 1); const { grid } = own.frames(200, 2.4);
    assert.equal(J.frame(2.4).grid, grid, 'as many cells as it has that was never worn');
    const back = J.frame(2.4).draws; assert.ok(back.some((d) => ends(d, INK.INK_H_FS)) && !back.some((d) => ends(d, INK.INK_H_RIBBON_FS)));
    J.frames(20, 1.29, { worn: WORN }); assert.equal(J.frame(1, { tier: 1 }).grid, own.frame(1, { tier: 1 }).grid, 'on level 1');
  } finally { J.end(); own.end(); }
});

test('under a slider the figure wears the shape of now in every picture: the ink of the piece is read over to it once, and the stars beside it, in a layer as large as theirs is; and as the fluid goes over each has a spare of its own size. There is no window for it', () => {
  // (for some hours it had one for as long as a slider went: the piece was made anew once in nine pictures, its ink broke along the walls each time, and the figure had a comb of stripes where a stream went over one. It goes over whole by now, src/slide-map.js)
  // (where the two came together, Wed 30 Dec 2026, that layer was taken for one as large as the ink: a slider put the stars out for as long as it moved, and as the fluid went over the two changed places, a picture of 1408 cells a side and one of 1024)
  for (const sig of ['oo', 'ooo', '***']) {
    const J = jetsOn(sig), { m, f } = J, [{ id, len }] = cutsOf(m), passes = (draws) => draws.filter((d) => d.u.uAsk === 0), sizes = (draws) => [...new Set(passes(draws).map((d) => `${read(d, 'uSrc').w} to ${d.into.w}, a square of ${d.u.uNewSquare[2]}`))];
    try {
      J.frames(20, 1, { worn: WORN }); for (let i = 0; i < 20 && !f.canDress(); i++) J.frame(1, { worn: WORN }); assert.ok(f.canDress(), sig);
      let next = null; const each = [`${WORN} to ${WORN}, a square of ${WORN}`, '1024 to 1024, a square of 1024'];
      for (let i = 1; i <= 5; i++) {
        setLen(m, id, len * (1 + 0.02 * i), true); refresh(m); next = buildFluidDomain(m);
        const { draws, window } = J.frame(1, { worn: WORN, slide: { domain: next, over: goesOver(m, J.piece, next, null, true) }, picToDom: picToDomMatrix(m, J.piece) }), says = `${sig}, step ${i}`;
        assert.deepEqual(sizes(draws), each, says); assert.deepEqual(readTheirTarget(draws), [], `${says}: no draw reads what it writes`);
        const [ink, stars] = [WORN, 1024].map((w) => passes(draws).find((d) => d.into.w === w).into), all = paints(draws); assert.ok(all.length && window === 0, says);
        for (const d of all) { assert.ok(read(d, 'uDye') === ink && read(d, 'uHypSpark') === stars, `${says}: the picture has both of now`); assert.deepEqual([d.u.uHypSparkOver, d.u.uHypSparkGain], [1, 1], says); }
        for (const d of draws.filter((d) => d.u.uStarGain !== undefined)) assert.ok(read(d, 'uSrc') === ink && read(d, 'uStars') === stars, `${says}: and so has its light`);
      }
      const over = goesOver(m, J.piece, next, null); J.draws.length = 0;
      f.setDomain(next, { preserve: true, remapM: over.M, remapWays: over.ways, over, burst: false, chart: 'disc' });
      assert.deepEqual(sizes(J.draws), each, `${sig}: as the fluid goes over`); assert.deepEqual(readTheirTarget(J.draws), [], sig); const layer = passes(J.draws).at(-1).into;
      const { draws } = J.frame(1, { worn: WORN, picToDom: picToDomMatrix(m, next) }); for (const d of paints(draws)) assert.ok(read(d, 'uDye').w === WORN && read(d, 'uHypSpark') === layer, `${sig}: and the stars are there`);
    } finally { J.end(); }
  }
});

/** The picture that the closed figure of `sig` is read off, as the page's stage has it (coat-place.js, torus-print.js): what a frame is told of it. */
function pictureOn(sig, { m, piece }) {
  const laid = printedUnfold(m, { disc: true }), shape = isPainted(laid.id) ? printedUnfold(m) : laid, mesh = shape.mesh.at(1), plain = skinPrint(m, 'quotient', { dark: true });
  const p = coatPlace(m, shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home), mesh, shape.home, { scale: 850, side: 2048, across: 580, eye: [0.3, 0.3, 0.9], own: isPainted(shape.id) ? shape.from : null });
  const [W, H] = p.sides.map((v) => 580 * v), zoom = (p.lens * 580) / Math.min(W, H), to = picToDomMatrix(m, piece);
  return { zoom, p, W, H, more: { W, H, dpr: 2048 / 580, cx: W / 2 + 580 * p.off[0], cy: H / 2 + 580 * p.off[1], Rpx: 0.47 * 580 * p.lens, picToDom: { ...to, M: mul(to.M, mul(m.st.view, inv(p.from))) }, worn: WORN, wornWithin: p.within } };
}

test('the window stays where it has all that the figure reads, in the part of it that is whole, and is much finer than the piece\'s own ink could be: f× and 23f, whose funnels take most of the piece\'s box; and nowhere else', () => {
  // (for some hours of Wed 30 Dec 2026 f× and 23f had none: their picture has its disc aside, and the Pattern's window ended at the sides of the pane, a hair within what is read there. They had 4.8 and 5 px of the screen to one, for 2.3 and 2.7)
  for (const [sig, has] of [['fx', true], ['23f', true], ['3333', false], ['2223', false], ['o2', false], ['oo', false], ['22f', false], ['222f', false], ['oof', false], ['23i', false]]) {
    const J = jetsOn(sig), { zoom, more, p } = pictureOn(sig, J);
    try {
      const { draws, window, grid } = J.frames(90, zoom, more);
      if (!has) { assert.ok(window === 0 && grid === WORN, `${sig}: a window, ${window}, over ${grid} cells`); continue; }
      assert.ok(window > 0.97 && grid <= 1024, `${sig}: ${window} of its window, over ${grid} cells`);
      assert.deepEqual(readTheirTarget(draws), [], `${sig}: no draw reads what it writes`);
      // (its two halves, as the display is told of them, and where it is whole: 1 - 2 * (0.004 + 0.04) of each, HYP_WIN_OPAQUE)
      const { half } = J.f.stats().hypZoomWin, far = p.within.map((v, k) => v / half[k]); assert.ok(far.every((v) => v < 0.913), `${sig}: what is read reaches ${far.map((v) => v.toFixed(3))} of the way to its sides`);
      // (and it has the next copies of the nozzles too: what flows in over its side is the piece's own ink. With 0.08 between that side and what is read f× wore one of its bands sharp to a line across it, and soft from there on)
      const room = p.within.map((v, k) => half[k] - v); assert.ok(room.every((v) => v > 0.18), `${sig}: ${room.map((v) => v.toFixed(3))} between that and its sides`);
      // (and a figure that reads all of the disc has none)
      assert.equal(J.frames(120, zoom, { ...more, wornWithin: [1, 1] }).window, 0, `${sig}, all of the disc`);
    } finally { J.end(); }
  }
  // (nor has a small one, whose piece has fewer cells than it could: for some hours of that day ∗642 had one, over ink that was a pixel to a cell)
  for (const sig of ['*642', '248']) {
    const J = jetsOn(sig), { zoom, more } = pictureOn(sig, J);
    try { const { window, grid } = J.frames(90, zoom, { ...more, worn: 1408 }); assert.ok(window === 0 && grid === 1408, `${sig}: a window, ${window}, over ${grid} cells`); } finally { J.end(); }
  }
});

test('a card that is late keeps that window, on every level of the quality: f× and 23f have it as on the highest one, and the others have none on any', () => {
  // (it went by how many cells the figure is given, which are fewer on a lower level. For some hours of Wed 30 Dec 2026 f× lost its window with the first step of a late card, and had ink five times as coarse, and seven times with the second)
  for (const [sig, has] of [['fx', true], ['23f', true], ['222f', false], ['*642', false]]) {
    const J = jetsOn(sig), { zoom, more } = pictureOn(sig, J), asks = sig === '*642' ? 1400 : 6000;
    try {
      for (const tier of [0, 1, 2, 3, 0]) {
        const { window, grid } = J.frames(70, zoom, { ...more, tier, worn: coatInk('desktop_high', false, tier, asks), wornAtBest: coatInk('desktop_high', false, 0, asks) });
        assert.ok(has ? window > 0.97 && grid <= 1024 : window === 0, `${sig} on level ${tier}: ${window} of a window, over ${grid} cells`);
      }
    } finally { J.end(); }
  }
});

test('nothing of it is on a phone, a tablet or another card: there the figure asks for none, and the engine is as it was', () => {
  for (const [device, gpuClass] of [['phone'], ['tablet'], ['desktop', 'desktop_igpu']]) {
    assert.equal(coatInk({ phone: 'mobile_mid', tablet: 'tablet_high', desktop: 'desktop_igpu' }[device], device === 'tablet', 0, 4000), 0);
    const J = jetsOn('oo', { device, gpuClass });
    try {
      const { draws, grid } = J.frames(30, 1.29, { worn: 0 });
      assert.ok(grid <= 1024 && draws.some((d) => ends(d, INK.INK_H_FS)) && !draws.some((d) => ends(d, INK.INK_H_RIBBON_FS)), device);
      assert.ok(draws.some((d) => ends(d, STEP_TEXTS.ADVECT_DYE_FS)) && !draws.some((d) => ends(d, STEP_TEXTS.ADVECT_DYE_MIDWAY_FS) || ends(d, STEP_TEXTS.MACCORMACK_DYE_MIDWAY_FS)), `${device}: and carries its ink as ever`);
      for (const d of paints(draws)) assert.ok(!d.u.uHypSparkOver, `${device}: the stars are in the ink`);
    } finally { J.end(); }
  }
});

test('a jet leaves its nozzle on a worn ink with a side of a few cells, where a round spot has one as wide as the nozzle', () => {
  const RES = 1408, half = 0.8, cell = (2 * half) / RES, r = 0.12, gap = 1 / 60, count = 1;
  // (fluid that goes sideways through the nozzle's middle, 0.7 radii in a step. The picture's middle is the piece's; a unit of the disc is half a unit of the surface there)
  const flow = Object.assign(() => [(0.7 * r) / gap, 0, 0, 0], { size: [224, 224] }), home = () => [-1000, 0, 1, 0];
  const set = {
    uRes: RES, uInkCount: count, uInkAt: [[0, 0, 1, 0]], uInkCol: [[1, 1, 1, -1]], uInkHow: [[r, r, 1, 0]], uFoldDye: Object.assign(home, { size: [RES, RES] }), uDomCenter: [0, 0], uDomHalf: [half, half], uColorSym: 0, uSheets: 0,
    uInkFlow: flow, uInkGap: gap, uInkLate: 1, uInkRate: 1, vAll: 1, vList: [0, 0, 0, 0],
  };
  /** Over how many cells the ink of one lay goes from nine tenths of what it has in the middle to one, across the stream. */
  const side = (src) => {
    const sh = shader(plainInts(src)), at = (d) => sh.run({ ...set, gl_FragCoord: [RES / 2 + 0.5, RES / 2 + d + 0.5, 0, 1] }).o[3], whole = at(0);
    let from = 0, to = 0; while (at(from) > 0.9 * whole) from++; while (at(to) > 0.1 * whole) to++;
    return { whole, wide: to - from, out: to };
  };
  const ribbon = side(INK.INK_H_RIBBON_FS), round = side(INK.INK_H_FS), nozzle = r / 2 / cell;
  assert.ok(ribbon.whole > 0.9 && ribbon.wide <= 5, `a side of ${ribbon.wide} cells`);
  assert.ok(round.wide > 0.5 * nozzle && round.wide > 8 * ribbon.wide, `and ${round.wide} of a round spot, whose nozzle is ${nozzle.toFixed(0)} wide`);
});

// (Wed 30 Dec 2026: with a round nozzle laid for each here every check passed)
test('beside a mirror by itself a narrow nozzle is longer along its jet on a worn ink too: as many times farther out that way, by the line of a stream as many times slower, as in a window', () => {
  const RES = 1408, half = 0.8, cell = (2 * half) / RES, r = 0.12, size = 0.5, LONG = 1.9, gap = 1 / 60, k = Math.sqrt(1 - 1 / LONG), sh = shader(plainInts(INK.INK_H_RIBBON_FS));
  /** How many cells out the ink of one lay falls to a half along `u`, the mean of both ways, by a nozzle of the size `its` that is longer than wide by `l`, on fluid that goes so many radii of the full size in a step; `most`: how fast the fastest ink of that step is laid. */
  const reach = (u, l, pace, its = size, most = 1 / its) => {
    const flow = Object.assign(() => [...pace.map((x) => (x * r) / gap), 0, 0], { size: [224, 224] }), home = Object.assign(() => [-1000, 0, 1, 0], { size: [RES, RES] });
    const at = (d) => sh.run({ uRes: RES, uInkCount: 1, uInkAt: [[0, 0, 1, 0]], uInkCol: [[1, 1, 1, its < 1 ? -1 / its : 0]], uInkHow: [[its * r, r, 1, 0]], uInkLong: [[...l, 0, 0]], uFoldDye: home, uDomCenter: [0, 0], uDomHalf: [half, half], uColorSym: 0, uSheets: 0, uInkFlow: flow, uInkGap: gap, uInkLate: 1, uInkRate: most, vAll: 1, vList: [0, 0, 0, 0], gl_FragCoord: [RES / 2 + d * u[0], RES / 2 + d * u[1], 0, 1] }).o[3];
    return [1, -1].reduce((sum, way) => { let [a, b] = [0, 200]; while (b - a > 0.1) { const m = (a + b) / 2; if (at(way * m) >= 0.5) a = m; else b = m; } return sum + (a + b) / 4; }, 0);
  };
  const [along, across] = [[1, 0], [0, 1]], round = [0, 0], long = [k, 0], out = (size * r) / 2 / cell;
  // (and one of the full size, as black ink has it, is as wide beside narrow ones as by itself)
  assert.equal(reach(across, round, [0.6, 0], 1, 1 / size), reach(across, round, [0.6, 0], 1));
  for (const [what, got, want] of [['along its jet, the fluid across', reach(along, long, [0, 0.6]), LONG * reach(along, round, [0, 0.6 / LONG])], ['across its jet, the fluid along', reach(across, long, [0.9, 0]), reach(across, round, [0.9 / LONG, 0])]]) assert.ok(want > 0.6 * out && Math.abs(got - want) < 1 + 0.02 * want, `${what}: ${got.toFixed(1)} cells for ${want.toFixed(1)}, of a nozzle ${out.toFixed(1)} wide`);
});

/** The two programs by which the engine carries the ink of a piece that a figure wears, back along the flow and then mended by the way on: their texts, as the card is handed them. */
function carriersOf(sig) {
  const J = jetsOn(sig);
  try {
    J.frames(4, 1.3, { worn: WORN }); J.draws.length = 0; J.f.step(1 / 60, { dyeAdvect: 'maccormack' });
    const carry = J.draws.filter((d) => d.u.uDissip !== undefined && d.u.uDye !== undefined);
    return [false, true].map((mended) => Object.values(STEP_TEXTS).find((text) => carry.some((d) => (d.u.uDyeHat !== undefined) === mended && ends(d, text))));
  } finally { J.end(); }
}

test('where a fast stream turns its side goes on evenly from one step to the next: a lay follows the fluid round the bend, the ink is carried round it and not across, and what the way back lost the way on mends', () => {
  // (each of them went straight, by the flow at the texel, and in a bend the way back and the way on are two: they missed each other by the step's square over its radius. The mending took that for ink that was lost, and the inner side of the bend beside
  //  2223's nozzle had a tooth to a step, 4 px apart and 10 levels deep and more. Found Tue 29 Dec 2026; 237 at nozzles of 0.8 had had one on the outer side, by a lay that went another way than the ink)
  const RES = 1408, half = 0.8, cell = (2 * half) / RES, gap = 1 / 60, mix = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
  const lam = (x, y) => 2 / (1 - x * x - y * y), home = Object.assign(() => [-1000, 0, 1, 0], { size: [RES, RES] }), run = (src) => { const sh = shader(plainInts(src)); return (more, [x, y]) => sh.run({ ...more, gl_FragCoord: [x, y, 0, 1] }).o[3]; };
  const ribbon = run(INK.INK_H_RIBBON_FS), [hat, mended] = carriersOf('2223').map(run);
  /** A picture whose cells are `of`, read as a card reads one. */
  const picture = (of) => {
    const known = new Map(), at = (i, j) => { const k = i + j * RES; if (!known.has(k)) { const v = of(i + 0.5, j + 0.5); known.set(k, [v, v, v, v]); } return known.get(k); };
    return Object.assign((uv, lod, exact) => { if (exact) return at(uv[0], uv[1]); const x = uv[0] * RES - 0.5, y = uv[1] * RES - 0.5, i = Math.floor(x), j = Math.floor(y); return mix(mix(at(i, j), at(i + 1, j), x - i), mix(at(i, j + 1), at(i + 1, j + 1), x - i), y - j); }, { size: [RES, RES] });
  };
  // (fluid that turns as a whole, so many cells from the middle that it turns about, by such an angle a step, past a nozzle so many cells wide)
  for (const [R, turn, r] of [[200, 0.15, 20], [120, 0.3, 14], [80, 0.35, 12]]) {
    const flow = Object.assign(([u, v]) => { const x = (2 * u - 1) * half, y = (2 * v - 1) * half, k = (lam(x, y) * turn) / gap; return [-k * y, k * x, 0, 0]; }, { size: [224, 224] });
    const piece = { uRes: RES, uFoldDye: home, uDomCenter: [0, 0], uDomHalf: [half, half], uColorSym: 0, uSheets: 0 }, x0 = R * cell, l = lam(x0, 0), wide = r * cell * l;
    const lay = { ...piece, uInkCount: 1, uInkAt: [[l * x0, 0, l - 1, 0]], uInkCol: [[1, 1, 1, -1.25]], uInkHow: [[wide, wide, 1, 0]], uInkFlow: flow, uInkGap: gap, uInkLate: 1, uInkRate: 1.25, vAll: 1, vList: [0, 0, 0, 0] };
    const step = { ...piece, uVelocity: flow, uMode: 0, uDt: gap, uDissip: 1, uFrieze: 0, uFuseSync: 0, uInv: [1, 0, 0, 1], uSeepRate: 0, uSeepCap: 0, uSeepReach: 1, uHasFunnel: 0 };
    /** How far out the ink falls to a half on a ray so many steps down the stream. */
    const sideOf = (ink, k) => { const c = Math.cos(k * turn), s = Math.sin(k * turn); let was = 1; for (let d = R; ; d += 0.25) { const v = ink([RES / 2 + d * c, RES / 2 + d * s]); if (v < 0.5) return d - (0.25 * (0.5 - v)) / (was - v); was = v; } };
    // (what one lay leaves, carried on for a step, and the next one over that: along the two steps the outline of both is as far out as the nozzle has it)
    const at0 = (at) => ribbon(lay, at), nozzle = sideOf(at0, 0), dye = picture((x, y) => at0([x, y])), there = picture((x, y) => hat({ ...step, uDye: dye }, [x, y])), after = picture((x, y) => mended({ ...step, uDye: dye, uDyeHat: there }, [x, y]));
    const both = (at) => { const now = at0(at); return now + (1 - now) * after([at[0] / RES, at[1] / RES])[0]; }, off = [0.3, 0.5, 0.7, 0.9, 1, 1.1, 1.3, 1.5, 1.7].map((k) => sideOf(both, k) - nozzle);
    assert.ok(Math.max(...off.map(Math.abs)) < 0.3, `${R} cells out, ${(R * turn).toFixed(0)} a step: the side of two lays is ${off.map((v) => v.toFixed(2)).join(' ')} cells off along the two steps`);
    // (the way on ends where the way back began: on ink that only rises across the picture nothing is lost by the way back, and nothing is there to mend. By the way back's own flow the way on missed that by 10 cells here, and the side above did not tell)
    const mends = [[1, 0], [0, 1]].flatMap(([a, b]) => { const rise = 1 / (4 * R), ramp = picture((x, y) => 0.5 + rise * (a * (x - RES / 2) + b * (y - RES / 2))), went = picture((x, y) => hat({ ...step, uDye: ramp }, [x, y])); return [0, 0.4, 0.8, 1.2].map((k) => { const at = [RES / 2 + R * Math.cos(k), RES / 2 + R * Math.sin(k)]; return (mended({ ...step, uDye: ramp, uDyeHat: went }, at) - went(at.map((v) => v / RES))[0]) / rise; }); });
    assert.ok(Math.max(...mends.map(Math.abs)) < 0.25, `${R} cells out, ${(R * turn).toFixed(0)} a step: ink that has lost nothing is mended by ${mends.map((v) => v.toFixed(2)).join(' ')} cells`);
  }
});
