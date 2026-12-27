// stars-in-a-zoom.test.js — the Jets keep their stars, the light of the sparks and the specks, through a zoom.
//
// The engine itself runs here, on a card that draws nothing and keeps what each draw read, wrote and was told (_fluid-card.js). As a zoom begins and ends the ink goes to a grid of
// another size, between a step and its picture, and until Sun 27 Dec 2026 that one picture was drawn without the stars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { SPARK_SHADERS } from '../src/fluid-gl.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidChartGeom, euclidSubtype } from '../src/euclid-chart.js';
import { resetFlags, setFlags } from '../src/flags.js';

const ends = (d, text) => d.src.endsWith(text), read = (d, name) => (typeof d.u[name] === 'number' ? d.units[d.u[name]] : null);
/** The draws that paint the ink on its ground, in their order. */
const paints = (draws) => draws.filter((d) => d.u.uDark !== undefined && d.u.uDye !== undefined);

/** The Jets' engine on the surface `sig`, with specks in its ink. frame(at, more): a step and its picture ({ step: false }: the picture alone), as the page has it at the zoom `at`. */
function inkOf(sig, chart, device = 'desktop', gpuClass = undefined) {
  const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), e = flatEngine(device, undefined, gpuClass), [W, H] = e.size, flat = piece.kind === 'E', subtype = flat ? euclidSubtype(model) : null;
  resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
  e.f.setDomain(piece, { preserve: false, burst: false, chart }); e.f.setSpecks({ n: 8, size: 0.01 });
  // (the picture that the ink was last laid into with the stars over it)
  let lit = null; const lits = new Set();
  const frame = (at, { step = true, chart: in_ = chart, ...more } = {}) => {
    e.draws.length = 0; if (step) e.f.step(1 / 60);
    const G = flat ? euclidChartGeom(in_, W, H, { subtype, zoom: at, cellScale: model.cellScale || 1 }) : null;
    assert.equal(e.f.render({ W, H, dpr: 2, chart: in_, zoom: at, dark: true, jets: true, picToDom: picToDomMatrix(model, piece), ...(flat ? { subtype, cellScale: model.cellScale || 1, scaleE: G.scaleE } : null), ...more }), true);
    for (const d of e.draws) if (ends(d, SPARK_SHADERS.SPARK_LIT_FS)) { lit = d.into; lits.add(lit); }
    return { draws: e.draws.slice(), lit, grid: e.f.stats().dyeRes };
  };
  return { ...e, W, H, model, piece, subtype, frame, lits, end() { resetFlags(); e.restore(); } };
}

test('where a zoom, on its way in and on its way home, or another chart takes the ink to another grid, the very picture in which it does has the stars, and so has the window over it', () => {
  const CASES = [['3333', 'disc'], ['∗237', 'disc'], ['∗237', 'klein'], ['23∞', 'disc'], ['2223', 'band'], ['632', 'plane', 'desktop', 'desktop_igpu'], ['442', 'plane', 'desktop', 'desktop_igpu'], ['22∞', 'plane', 'desktop', 'desktop_igpu'], ['632', 'plane', 'phone']];
  for (const [sig, chart, device, card] of CASES) {
    const J = inkOf(sig, chart, device, card);
    try {
      const phone = device === 'phone', name = `${sig}, ${chart}${phone ? ' and Riemann\'s sphere, on a phone' : ''}`, way = phone ? [[1, 4], [1, 4, 'riemann'], [1, 130]] : [[1, 4], [2.4, 40], [1, 130]];
      let was = 0, changes = 0, windows = 0;
      for (const [zoom, frames, other] of way) for (let i = 0; i < frames; i++) {
        const { draws, lit, grid } = J.frame(zoom, other ? { chart: other } : {}), all = paints(draws);
        assert.ok(all.length && lit, `${name}: a picture, and stars`);
        if (was && grid !== was) changes++;
        for (const d of all) {
          assert.equal(read(d, 'uDye'), lit, `${name}: at ${zoom} times, the ink on ${grid} cells, a moment ago on ${was}: the picture is of the ink with the stars`);
          assert.equal(lit.w, grid, name);
          if (d.u.uHypChildParams?.[1] > 0) { windows++; assert.equal(d.u.uHypSparkGain, 1, `${name}: the window has them`); assert.equal(read(d, 'uHypSpark').w, grid); }
        }
        was = grid;
      }
      assert.ok(changes === 2, `${name}: the grid changed ${changes} times`);
      assert.ok(chart !== 'disc' || windows > 30, `${name}: ${windows} pictures with the finer window`);
    } finally { J.end(); }
  }
});

test('a print that stands still keeps its stars where a zoom takes its ink to another grid', () => {
  for (const [sig, chart, card] of [['∗237', 'disc'], ['632', 'plane', 'desktop_igpu']]) {
    const J = inkOf(sig, chart, 'desktop', card);
    try {
      for (let i = 0; i < 3; i++) J.frame(1);
      const before = J.f.stats().dyeRes, { draws, lit, grid } = J.frame(1.8, { step: false });
      assert.ok(grid > before, `${sig}: ${before} and then ${grid}`);
      for (const d of paints(draws)) assert.equal(read(d, 'uDye'), lit, sig);
      for (const d of paints(J.frame(1.8, { step: false }).draws)) assert.equal(read(d, 'uDye'), lit, `${sig}: and in the pictures after it`);
    } finally { J.end(); }
  }
});
