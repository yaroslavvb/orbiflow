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
import { det } from '../src/three-planes.js';
import { depthOf } from '../src/open-edges.js';

/** A card that notes what is drawn: `ones`, the copies by themselves, by how deep each lies; `many`, [how many copies, from which on] of each draw of them together. */
function card() {
  const out = { ones: 0, many: [], rows: null, deep: [] };
  let from = 0, depth = 0;
  const own = {
    createBuffer: () => ({}), createVertexArray: () => ({}),
    drawElements: () => { out.ones++; }, drawElementsInstanced: (mode, n, type, at, count) => { out.many.push([count, from]); out.deep.push(depth); },
    uniform1f: (slot, v) => { if (slot === 'uDepth') depth = v; },
    bufferData: (to, data) => { if (data instanceof Float32Array && data.length % 10 === 0) out.rows = data; },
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
