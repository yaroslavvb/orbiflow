// The copies of an open tile under Plain, at rest (src/open-plain.js): one draw, with every copy in it once.
// (Each was a draw of its own: 1,203 in every picture of the last fifth of *642, 237 and 433. A reader counted them, Thu 24 Dec 2026.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { shapeOf } from './_open-helpers.js';
import { createPrintPass } from '../src/gl3-printed.js';
import { createPlainPass } from '../src/open-plain.js';
import { torusCell } from '../src/torus-print.js';
import { torusSheet } from '../src/torus-unfold.js';
import { apply as applyTo, det, mul } from '../src/three-planes.js';
import { createEdgePass, depthOf } from '../src/open-edges.js';
import { drag, notches, openSheet } from './_open-hand-helpers.js';

/** A card that notes what is drawn: `ones`, the copies by themselves, by how deep each lies; `many`, [how many copies, from which on] of each draw of them together; `told`, how those stand: { rows, size, count, place }, of so many numbers each; `read`, of each by itself, where it stands and where it is read. */
function card() {
  const out = { ones: 0, many: [], rows: null, deep: [], told: [] };
  let from = 0, depth = 0, place = null, source = null, size = 0, last = null;
  const own = {
    createBuffer: () => ({}), createVertexArray: () => ({}),
    drawElements: () => { out.ones++; out.read?.push({ place, source }); }, drawElementsInstanced: (mode, n, type, at, count) => { out.many.push([count, from]); out.deep.push(depth); out.told.push({ rows: last, size, count, place }); },
    uniformMatrix3fv: (slot, turned, M) => { if (slot === 'uPlace') place = [...M]; else if (slot === 'uSource') source = [...M]; },
    uniform1f: (slot, v) => { if (slot === 'uDepth') depth = v; },
    bufferData: (to, data, use) => { if (!(data instanceof Float32Array)) return; if (data.length % 10 === 0) out.rows = data; if (use === 'DYNAMIC_DRAW' && data.length % 12 === 0) { last = data; size = 12; } else if (use === 'STATIC_DRAW' && data.length % 10 === 0) { last = data; size = 10; } },
    vertexAttribPointer: (i, size, type, norm, stride, at) => { if (stride === 40 && i === 1) from = at / 40; },
  };
  const gl = new Proxy(own, { get: (t, k) => (k in t ? t[k] : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) });
  const program = () => ({ p: {}, u: new Proxy({}, { get: (t, k) => String(k) }) });
  return { gl, out, program };
}
const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const surface = (name) => { const m = makeModel(parseSignature(name)); return { m, shape: name === 'o' ? torusSheet(m, torusCell(m, 'quotient')) : shapeOf(m) }; };

test('at the end, and as they come, the copies at rest under Plain are one draw', () => {
  for (const name of ['*642', '237', '433', 'oo', '632', '2222', 'o', '32*']) {
    const { m, shape } = surface(name), { gl, out, program } = card(), draw = createPrintPass(gl, program(), 3, null, createPlainPass(gl, program()));
    const whole = shape.whole?.() ?? shape.copies;
    for (const tile of [0.5, 0.95, 1]) {
      out.ones = 0; out.many = [];
      draw({ shape, t: 0, tile, plain: true, full: tile >= 0.8, zoom: 1, view: m.st.view, cell: null }, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, 1400, 1300, () => {}, 1400, { theme: THEME, px: 2 });
      assert.ok(out.many.length <= 2, `${name} at ${tile}: ${out.many.length} draws of many`);
      const drawn = out.many.reduce((n, [count]) => n + count, 0);
      if (tile === 1) {
        assert.equal(drawn, whole.count, `${name}: each copy is there`);
        out.many.reduce((n, [count, from]) => { assert.equal(from, n, `${name}: and once`); return n + count; }, 0);
        assert.equal(out.ones, 0, `${name}: ${out.ones} copies by themselves`);
        // (and it is told which of its sides it shows. The card told it by the way that a triangle lies round: along the rim of a tile that reaches far there were specks of the other colour, for the
        // triangles there are thinner than its numbers are fine)
        for (let i = 0; i < whole.count; i++) assert.equal(out.rows[10 * i + 9], Math.sign(det(whole.at(i, 1))), `${name}: the side of copy ${i}`);
      } else assert.ok(drawn > 0 && drawn <= whole.count, `${name} at ${tile}: ${drawn}`);
    }
  }
});

test('while the last copies come those that the opening had not planned come up behind them, and every edge is seen before its copy', () => {
  // (Thu 24 Dec 2026: the copies were as deep as so many among all twelve hundred, and their edges as so many among the seven hundred planned. The outer ones had none then for a tenth of the way)
  for (const name of ['*237', '*642', '237']) {
    const { m, shape } = surface(name), { gl, out, program } = card(), draw = createPrintPass(gl, program(), 3, null, createPlainPass(gl, program())), planned = shape.copies.count;
    for (const tile of [0.6, 0.76, 0.79]) {
      out.many = []; out.deep = [];
      draw({ shape, t: 0, tile, plain: true, zoom: 1, view: m.st.view, cell: null }, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, 1400, 1300, () => {}, 1400, { theme: THEME, px: 2 });
      const [[rested], outer] = out.many, [at, behind] = out.deep;
      assert.ok(rested > 20 && rested <= planned, `${name} at ${tile}: ${rested} at rest`);
      assert.ok(at > depthOf(rested - 1, planned, false) && at < depthOf(rested + 1, planned, false), `${name} at ${tile}: ${rested} copies at rest lie ${at} deep, and the last one's edges ${depthOf(rested - 1, planned, false)}`);
      if (tile < 0.74) assert.equal(outer, undefined, `${name}: none of the others as yet`);
      else assert.ok(outer[1] === planned && planned + outer[0] === shape.whole(null).count && behind > depthOf(planned - 1, planned, false) && behind < 0.9998, `${name} at ${tile}: ${outer} come up ${behind} deep`);
    }
  }
});

/** The card's seven digits: a product of two motions, and a place moved by one. */
const f32 = Math.fround, sum32 = (a, b, c) => f32(f32(a + b) + c);
const mul32 = (A, B) => Array.from({ length: 9 }, (_, i) => { const r = 3 * Math.floor(i / 3), c = i % 3; return sum32(f32(A[r] * B[c]), f32(A[r + 1] * B[3 + c]), f32(A[r + 2] * B[6 + c])); });
const apply32 = (M, v) => [0, 3, 6].map((r) => sum32(f32(M[r] * v[0]), f32(M[r + 1] * v[1]), f32(M[r + 2] * v[2])));

test('where a hand has taken the open copies far out, the card has each of them, and its edges, where it lies', () => {
  // (it was told of them from the tile that opened: a corner in the middle of the picture was 3 to 30 px off on 3333 seven units out, and hundreds by the rim. The edges flew apart as splinters, and the tiles of Plain with them)
  const W = 1200, H = 800, seen = (M, x, y, pole, apply = applyTo) => { const r = f32(x * x + y * y), q = apply(M, [f32(2 * x), f32(2 * y), f32(1 + r)]), k = q[2] + pole * f32(1 - r); return [q[0] / k, q[1] / k]; };
  for (const [name, chart, zoom] of [['3333', null, 1], ['3333', 'klein', 1], ['*237', null, 3], ['oo', null, 1], ['ooo', null, 1], ['oooo', null, 1], ['23oo', null, 1]]) {
    const S = openSheet(name, { tile: 1, mode: 'plane', chart, size: [W, H] }), { gl, out, program } = card(), draw = createPrintPass(gl, program(), 3, createEdgePass(gl, program()), createPlainPass(gl, program()));
    if (zoom > 1) notches(S, 6, [600, 400]);
    for (let n = 0; n < 4; n++) { drag(S, [200, 440], [900, 560], { moves: 12, stay: 6 })(); S.frames(60); }
    const { told } = S, { f } = S.picture(), { shape } = told, whole = shape.whole(f.mid), R = (f.x * W) / 2, { uv } = shape.flat, says = `${name}${chart ? ` in ${chart}` : ''}, ${Math.acosh(f.camera[8]).toFixed(1)} units out`;
    assert.ok(f.camera[8] > 60, says);
    out.many = []; out.ones = 0; out.told = [];
    draw(told, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, W, H, () => {}, W, { theme: { ...THEME, seams: [] }, px: 2 });
    const [tiles] = out.told.filter(({ size }) => size === 10), lines = out.told.find(({ size }) => size === 12), torn = [];
    const off = (M32, M) => { let most = 0; for (let i = 0; i < uv.length; i += 2) { const p = seen(M, uv[i], uv[i + 1], f.pole); if (Math.hypot(...p) > 0.995) continue; const q = seen(M32, f32(uv[i]), f32(uv[i + 1]), f.pole, apply32); most = Math.max(most, R * Math.hypot(p[0] - q[0], p[1] - q[1])); } return most; };
    const rows = ({ rows, size }, i) => (size === 10 ? rows.slice(10 * i, 10 * i + 9) : [0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => rows[12 * i + k])), all = Array.from({ length: whole.count }, (_, i) => mul(f.camera, whole.at(i, 1)));
    for (let i = 0; i < whole.count; i++) {
      const row = rows(tiles, i);
      // (one that it would tear from anywhere is none of these, and comes by itself, with its places reckoned here)
      if (row[8] === 0) { torn.push(i); continue; }
      const far = off(mul32(tiles.place.map(f32), row), all[i]);
      assert.ok(far < 0.6, `${says}: copy ${i} of Plain is ${far.toFixed(1)} px off`);
      assert.equal(Math.sign(tiles.rows[10 * i + 9] * det(tiles.place)), Math.sign(det(all[i])), `${says}: the side of copy ${i}`);
    }
    assert.ok(name === 'oooo' ? torn.length : !torn.length, `${says}: ${torn.length} are torn`); assert.ok(out.ones >= torn.filter((i) => i < shape.copies.count).length, `${says}: and come by themselves`);
    // (a small tile's edges are a net of thousands, told from the tile in the middle since it is there)
    const net = shape.net?.(f.mid), there = net ? Array.from({ length: net.count }, (_, i) => mul(mul(f.camera, net.by), net.at(i))) : all;
    for (let i = 0; i < lines.count; i += net ? 9 : 1) {
      const M = mul32(lines.place.map(f32), rows(lines, i)), near = there.reduce((a, b) => (Math.hypot(...b.map((v, k) => v - M[k])) < Math.hypot(...a.map((v, k) => v - M[k])) ? b : a)), far = off(M, near);
      assert.ok(far < 0.6, `${says}: the edges ${i} are ${far.toFixed(1)} px off`);
    }
    assert.ok(lines.count >= whole.count - 1 - torn.length, `${says}: ${lines.count} have edges, of ${whole.count}`);
  }
});

test('where all copies are alike and a hand has slid them, one on its way is read off the copy that the picture has nearest its middle', () => {
  // (each was read off the tile itself, and a hand slides that to the rim of the picture: on 3333 they were a blur there, and on oo grey in the Jets)
  for (const [name, chart] of [['3333', null], ['3333', 'klein'], ['oo', null], ['*237', null]]) {
    const S = openSheet(name, { tile: 0.72, chart }), { gl, out, program } = card(), draw = createPrintPass(gl, program(), 3), says = `${name}${chart ? ` in ${chart}` : ''}`;
    for (let n = 0; n < 4; n++) { drag(S, [200, 440], [900, 560], { moves: 12, stay: 6 })(); S.frames(60); S.print.rested(); S.frames(3); }
    const { told } = S, { f } = S.picture(), { shape } = told, high = [];
    assert.ok(shape.alike() && shape.view[8] > 6, `${says}: the tile lies ${Math.acosh(shape.view[8]).toFixed(1)} from the picture's middle`);
    out.read = high;
    draw(told, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, 1200, 800, () => {}, 1200, { theme: null, px: 2 });
    // (where the middle of each copy that is drawn by itself is read, by how high it lies over the picture's middle; the mesh of those at rest and the tile's own come first. Of those that can be seen: nine units out one has a tenth of a px, and at
    // eleven the card's numbers do not say any more where it is read. A hand comes so far since Mon 28 Dec 2026: open-wall.js)
    const ways = high.filter(({ place }) => place[8] < Math.cosh(9) && Math.abs(det(place)) > 0.5 && place.some((v, i) => Math.abs(v - f.camera[i]) > 1e-6)).map(({ place, source }) => applyTo(mul(source, place), [0, 0, 1])[2]), most = Math.max(...ways);
    assert.ok(ways.length > 5, `${says}: ${ways.length} copies are drawn by themselves`);
    assert.ok(most < 3.8, `${says}: one is read ${Math.acosh(most).toFixed(1)} from the picture's middle, where the tile lies ${Math.acosh(shape.view[8]).toFixed(1)}; the pane's middle ${Math.acosh(f.camera[8]).toFixed(1)} from the tile`);
  }
});
