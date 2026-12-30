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
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { cutsOf, makeModel, parseSignature } from '../src/model.js';
import { I3 } from '../src/hyp.js';
import { coatInk } from '../src/plan-surface.js';
import { resetFlags, setFlags } from '../src/flags.js';

const ends = (d, text) => !!text && d.src.endsWith(text), read = (d, name) => (typeof d.u[name] === 'number' ? d.units[d.u[name]] : null);
/** The draws that paint the ink on its ground. */
const paints = (draws) => draws.filter((d) => d.u.uDark !== undefined && d.u.uDye !== undefined);
/** How much of a window of finer ink a picture shows. */
const windowOf = (draws) => Math.max(...paints(draws).map((d) => d.u.uHypChildParams?.[1] || 0));

/** The Jets of `sig` as the page's loop runs them. frame(zoom, more): a step and its picture. */
function jetsOn(sig, { device = 'desktop', gpuClass } = {}) {
  const m = makeModel(parseSignature(sig)), piece = buildFluidDomain(m), set = buildJets(m, piece), e = flatEngine(device, undefined, gpuClass), [W, H] = e.size, picToDom = picToDomMatrix(m, piece);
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
  const J = jetsOn('oo'), own = jetsOn('oo');
  try {
    J.frames(20, 1.29, { worn: WORN });
    // (in front, as it opens, it has no window, and its picture stays as the figure had it)
    for (let i = 0; i < 200; i++) { const { draws, grid } = J.frame(1); assert.ok(grid === WORN && draws.some((d) => ends(d, INK.INK_H_RIBBON_FS)), `picture ${i}`); }
    let went = 0;
    for (let i = 0; i < 200; i++) { const { grid, window } = J.frame(2.4); if (grid !== WORN && !went) { went = i; assert.ok(window > 0.95, `the ink goes under ${window} of the window`); } }
    assert.ok(went > 0, 'the window is whole'); own.frames(220, 1); const { grid } = own.frames(200, 2.4);
    assert.equal(J.frame(2.4).grid, grid, 'as many cells as it has that was never worn');
    const back = J.frame(2.4).draws; assert.ok(back.some((d) => ends(d, INK.INK_H_FS)) && !back.some((d) => ends(d, INK.INK_H_RIBBON_FS)));
    J.frames(20, 1.29, { worn: WORN }); assert.equal(J.frame(1, { tier: 1 }).grid, own.frame(1, { tier: 1 }).grid, 'on level 1');
  } finally { J.end(); own.end(); }
});

test('while a slider goes the figure has the window, whose ink does not break where the piece is made anew: it comes with the slider\'s first step, before the piece does; and once that has stood for half a second there is none', () => {
  for (const sig of ['oo', 'ooo']) {
    const J = jetsOn(sig), slid = { worn: WORN, slides: true };
    /** The next piece takes the place of this one, as the loop has it once in nine pictures: fluid-loop-domain.js, commitStaged. */
    const anew = (k) => J.f.setDomain({ ...J.piece, key: `${J.piece.key}|${k}` }, { preserve: true, remapM: I3, over: { from: I3, to: I3 }, burst: false, chart: 'disc' });
    try {
      assert.equal(J.frames(40, 1, { worn: WORN }).window, 0); assert.ok(cutsOf(J.m).length, sig);
      const seen = [];
      for (let k = 0; k < 12; k++) { const { window, grid } = J.frames(9, 1, slid); assert.equal(grid, WORN, `${sig}: the grid stays`); seen.push(window); anew(k); }
      assert.ok(seen[0] > 0.3 && Math.min(...seen.slice(2)) > 0.8, `${sig}: before each new piece so much of the window is shown: ${seen.map((w) => w.toFixed(2))}`);
      const after = J.frames(110, 1, { worn: WORN }); assert.equal(after.window, 0, `${sig}: and then ${after.window}`);
      // (a piece that comes by a cut, or by an assignment, brings none)
      anew('cut'); assert.equal(J.frames(20, 1, { worn: WORN }).window, 0, sig);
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
