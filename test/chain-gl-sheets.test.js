// chain-gl-sheets.test.js — what a frame of the Quotient, the Fan or the Pants asks of the card (src/chain-gl-sheets.js).
//
// His notes: "I'm looking at Klein Quartic in the quotient view, and it's kind of slow" (Tue 22 Dec 2026, 14:07); "the
// quotient view looks nice, but it's extremely slow; it's like 29 frames per second on my iPad" (Sat 19 Dec, 15:15).
// Until then Klein's shape was 1917 draws and 76 million corners a frame at his laptop's size, and 432 buffers made and
// thrown away in each. Counted here against a context that draws nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { chartGeom } from '../src/chart.js';
import { mul } from '../src/hyp.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { cullHypBall } from '../src/chain-gl-insts.js';
import { createTileSheets } from '../src/chain-gl-sheets.js';
import { sheetOf } from '../src/tile-sheet.js';
import { createProxyMockGl } from './_gl-mock.js';

const KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93594624883_0.375_1_o0/3.93594624883_0.375_2_o1/3.93594624883_0.375_3_o2/3.93594624883_0.375_0/3.93594624883_0.375_0/3.93594624883_0.375_0';
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const slide = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];

/** A context that draws nothing and counts, and the painter's own things as chain-gl.js hands them over. */
function card() {
  const gl = createProxyMockGl(), did = { made: 0, meshes: 0, places: [], draws: [] }, u = new Proxy({}, { get: (_t, k) => k });
  let bound = null, prog = null;
  Object.assign(gl, {
    createBuffer: () => { did.made++; return { made: did.made }; },
    bindBuffer: (what, b) => { if (what === gl.ARRAY_BUFFER) bound = b; },
    bufferSubData: (_w, _o, v) => { if (bound === ctx.sheetInstVbo) did.places.push(v.length / 9); },
    useProgram: (p) => { prog = p; },
    drawElementsInstanced: (_m, many, _t, from, n) => did.draws.push({ prog, many, from, n }),
  });
  const ctx = {
    gl, sheetInstVbo: { places: true }, sheetFillP: { prog: 'fill', u }, sheetLineP: { prog: 'line', u }, setChartUniforms() {},
    ribbonWmax: (poly, z) => (poly.wmax || 11) * z, bindCommaInstAttrib: (slot) => gl.bindVertexArray(slot.vao),
  };
  return { gl, ctx, did, clear: () => { did.made = 0; did.places = []; did.draws = []; } };
}

/** A frame as chain-gl.js lays it out for its layers: the view V before the model's own copies, the chart, the picture's size. */
function frameOf(m, collar, { chart = 'disc', W = 1212, H = 1082, dpr = 2, V = null, R = 6 } = {}) {
  const G = chartGeom(chart, W, H), sc = scene(m, R, { cache: false, onlyLines: true });
  const tiles = sc.tiles.map((t) => ({ ...t, Mc: V ? mul(V, t.Mc || mul(t.M, m.geo.C[t.y])) : t.Mc }));
  return {
    G, W, H, fboDpr: dpr, chartRpx: G.Rpx, sceneR: null, collar, scene: { ...sc, tiles }, model: m, useCull: true, isEuclid: false, noLines: false,
    isDisc: chart === 'disc', isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', sharpLinear: true, edgeRgb: [255, 255, 255], zWmax: 1, ribbon: 0.075,
  };
}

// (his three views, a surface with a cusp, whose tiles run out to the rim, and the Pants, which have other pieces on a tile's
// back; with the most draws and the most corners a frame of theirs may take in any chart. Before, in the disc: 1917 and 76
// million, 721 and 34, 11 and 8, 11 and 152)
const CASES = [
  ['Klein\'s shape in the Quotient', () => decode(KLEIN), subtilingOf, 200, 9e6],
  ['ooooooo in the Quotient', () => makeModel('ooooooo'), subtilingOf, 220, 7e6],
  ['*842 in the Quotient', () => makeModel('*842'), subtilingOf, 12, 1.5e6],
  ['23∞ in the Quotient', () => makeModel('23i'), subtilingOf, 20, 9e6],
  ['3333 in the Pants', () => makeModel('3333'), (m) => pantsOf(m, 'own'), 60, 9e6],
];
const R = 5.6;

test('a frame writes one place for a tile that is in sight, sends them once, and draws the copies of one kind and fineness together', () => {
  for (const [name, model, print, mostDraws, mostCorners] of CASES) for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    const m = model(), collar = print(m), sheets = createTileSheets(), { ctx, did } = card(), f = frameOf(m, collar, { chart, R });
    assert.equal(sheets.draw(ctx, f), true, `${name}, ${chart}`);
    // the tiles in sight, by the rule the painter's culls go by: none is left out, none is drawn twice
    const back = collar.byPar | 0, seen = f.scene.tiles.filter((t) => { if (t.y < 0) return false; const e = collar[back && t.par ? t.y + back : t.y]; return e && e.length && t.Mc && cullHypBall(f, sheetOf(e).bounds, t.Mc, 0.92, 24) >= 0; }).length;
    assert.ok(seen > 50, `${name}, ${chart}: ${seen} tiles`);
    assert.equal(sheets.last().tiles, seen, `${name}, ${chart}`);
    assert.deepEqual(did.places, [seen], `${name}, ${chart}: sent ${did.places}`);
    assert.equal(did.draws.filter((d) => d.prog === 'fill').reduce((n, d) => n + d.n, 0), seen, `${name}, ${chart}: every copy's pieces are laid once`);
    assert.ok(did.draws.length <= mostDraws, `${name}, ${chart}: ${did.draws.length} draws`);
    assert.ok(sheets.last().corners < mostCorners, `${name}, ${chart}: ${(sheets.last().corners / 1e6).toFixed(1)} million corners`);
    // (the pieces of every kind lie under every line: no neighbour's piece covers half of one)
    const first = did.draws.findIndex((d) => d.prog === 'line');
    assert.ok(first > 0 && did.draws.slice(first).every((d) => d.prog === 'line'), `${name}, ${chart}: the lines come after the pieces`);
  }
});

test('while the picture moves nothing is made: what a view can come to need is made at rest', () => {
  for (const [name, model, print] of CASES) for (const chart of ['disc', 'klein']) {
    const m = model(), collar = print(m), sheets = createTileSheets(), { ctx, did, clear } = card();
    sheets.draw(ctx, frameOf(m, collar, { chart, R }));
    sheets.warm(ctx);
    clear();
    for (let i = 1; i <= 6; i++) sheets.draw(ctx, frameOf(m, collar, { chart, R, V: mul(turn(0.3 * i), slide(0.18 * i)) }));
    assert.equal(did.made, 0, `${name}, ${chart}: ${did.made} buffers were made under a drag`);
    assert.equal(did.places.length, 6);
    // (a zoom asks for finer ones: each is made once)
    sheets.draw(ctx, frameOf(m, collar, { chart, R, W: 4848, H: 4328 }));
    clear();
    sheets.draw(ctx, frameOf(m, collar, { chart, R, W: 4848, H: 4328 }));
    assert.equal(did.made, 0);
  }
});

test('a copy is as fine as it is large: the far ones are the corners of their pieces', () => {
  const m = makeModel('*842'), collar = subtilingOf(m), sheets = createTileSheets(), { ctx, did } = card(), f = frameOf(m, collar, { R: 6 });
  sheets.draw(ctx, f);
  const fills = did.draws.filter((d) => d.prog === 'fill'), least = Math.min(...fills.map((d) => d.many)), small = fills.filter((d) => d.many === least).reduce((n, d) => n + d.n, 0);
  assert.ok(fills.length >= 3, `${fills.length} finenesses`);
  assert.ok(small > 0.5 * sheets.last().tiles, `${small} of ${sheets.last().tiles} copies are at the coarsest`);
  // (his card of 22 Dec: 1848 corners a copy whatever its size)
  assert.ok(sheets.last().corners < 300 * sheets.last().tiles, `${(sheets.last().corners / sheets.last().tiles).toFixed(0)} corners a copy`);
});

test('a layer that is not laid by tiles, one with a strand that is no part of a sheet, the plane, and a card without the programs are left to the painter there was', () => {
  const m = makeModel('*842'), collar = subtilingOf(m), { ctx } = card(), sheets = createTileSheets(), f = frameOf(m, collar);
  assert.equal(sheets.lays(ctx, collar), true);
  assert.equal(sheets.draw(ctx, { ...f, isEuclid: true }), false);
  assert.equal(sheets.draw(ctx, { ...f, collar: Object.assign([...collar], { byTile: false }) }), false);
  assert.equal(sheets.draw({ ...ctx, sheetFillP: null }, f), false);
  const other = Object.assign([Object.assign([Object.assign([[0, 0, 1], [0.1, 0, Math.hypot(1, 0.1)]], { look: 'fill', color: '#123456' })], { strands: true })], { byTile: true });
  assert.equal(sheets.lays(ctx, other), false);
  assert.equal(sheets.draw(ctx, { ...f, collar: other }), false);
  // what was on the card is forgotten with it (webglcontextlost), and the next frame lays everything again
  sheets.draw(ctx, f);
  const next = card();
  sheets.forget();
  assert.equal(sheets.draw(next.ctx, f), true);
  assert.ok(next.did.made > 0);
});
