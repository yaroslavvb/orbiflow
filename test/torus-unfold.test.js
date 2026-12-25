import test from 'node:test';
import assert from 'node:assert/strict';
import { torusSheet } from '../src/torus-unfold.js';
import { torusCell } from '../src/torus-print.js';
import { printFrame } from '../src/printed-unfold.js';
import { meshOf } from '../src/surface-mesh.js';
import { SHAPES } from '../src/surface-shapes.js';
import { makeModel, refreshView } from '../src/model.js';
import { flatFit } from '../src/euclid-rosette.js';
import { axesOf } from '../src/turn.js';
import { apply, mul } from '../src/hyp.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { pick } from '../tools/lib/devices.mjs';

/** o as it stands with a Length, a Twist, turned by phi in the picture, and (side −1) looked at from behind. */
function donut({ len = Math.SQRT2, tw = 0, phi = 0, side = 1, at = [0.3, -0.2] } = {}) {
  const m = makeModel('o'), c = Math.cos(phi), s = Math.sin(phi);
  m.st.len = len; m.st.tw = tw;
  m.st.view = [c, -side * s, at[0], s, side * c, at[1], 0, 0, 1];
  refreshView(m);
  return m;
}
const MANY = [{}, { tw: 0.37, phi: 0.72 }, { len: 3, tw: -0.49, phi: -2.2 }, { len: 0.8, tw: 0.2, phi: 3 }, { tw: 0.2, phi: 0.3, side: -1 }, { len: 2, phi: -1.4, side: -1 }];
const sheetOf = (how, print = 'quotient') => { const m = donut(how); return torusSheet(m, torusCell(m, print)); };

test('closed, the sheet is the donut that the stage draws, point for point, however the pattern lies', () => {
  const own = meshOf(SHAPES.torus), [base, rows, cols] = own.grids[0];
  for (const how of MANY) {
    const { mesh, start, out } = sheetOf(how), { pos, norm } = mesh.at(1), { r, u, e } = axesOf(start);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const p = 3 * (j * (cols + 1) + i), q = 3 * (base + (j % rows) * cols + (i % cols));
      for (let k = 0; k < 3; k++) {
        assert.ok(Math.abs(out * (r[k] * pos[p] + u[k] * pos[p + 1] + e[k] * pos[p + 2]) - own.pos[q + k]) < 1e-6, `${JSON.stringify(how)}, row ${j}, column ${i}`);
        assert.ok(Math.abs(r[k] * norm[p] + u[k] * norm[p + 1] + e[k] * norm[p + 2] - own.nrm[q + k]) < 1e-6, `the light of ${JSON.stringify(how)}, row ${j}, column ${i}`);
      }
    }
  }
});

test('open, it lies in the picture as its places do, faces the eye with the donut’s inside, and half way it is a straight tube', () => {
  for (const how of MANY) {
    const { mesh, size, side } = sheetOf(how), { pos, uv, tri } = mesh.at(0);
    assert.equal(side, how.side === -1 ? 1 : 2);
    for (let p = 0; p < uv.length / 2; p++) assert.ok(Math.hypot(pos[3 * p] - size * uv[2 * p], pos[3 * p + 1] - size * uv[2 * p + 1], pos[3 * p + 2]) < 1e-6, JSON.stringify(how));
    for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [2 * tri[t], 2 * tri[t + 1], 2 * tri[t + 2]]; assert.ok((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) > (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a]), 'a triangle lies turned over'); }
    const tube = mesh.at(0.5).pos, cols = SHAPES.torus.charts()[0].n[0], rows = SHAPES.torus.charts()[0].n[1], at = (j, i) => [0, 1, 2].map((k) => tube[3 * (j * (cols + 1) + i) + k]);
    for (let j = 0; j <= rows; j += 8) for (let i = 1; i < cols; i += 7) {
      const [a, b, c] = [at(j, 0), at(j, cols), at(j, i)];
      a.forEach((v, k) => assert.ok(Math.abs(v + ((b[k] - v) * i) / cols - c[k]) < 1e-6, `line ${j} of the tube is straight and even: ${JSON.stringify(how)}`));
    }
  }
});

test('at the end one repeat of the print has the size and the place that the Pattern gives it, colours and all, on every page', () => {
  try {
    for (const assignment of [null, 'c2.1.0', 'c2.0.1']) for (const how of MANY) {
      const m = donut(how);
      if (assignment) tcSet({ ...tcParse(assignment), sig: tcSigOf(m) }); else tcClear();
      const cell = torusCell(m, 'jets'), shape = torusSheet(m, cell), [ax, ay, bx, by] = cell.basis;
      const wide = Math.abs(ax * by - ay * bx);
      assert.ok(Math.abs(wide - (assignment ? 4 : 2)) < 1e-6, `the donut wears ${wide} of the plane with ${assignment}`);
      for (const { viewport: { width, height } } of pick('pages')) for (const zoom of [0.35, 1, 3, 8]) {
        const f = printFrame({ shape, t: 0, tile: 1, zoom, cellScale: 1 }, width, height), px = flatFit(width, height) * zoom, on = (p) => { const q = apply(f.camera, [...p, 1]); return [(q[0] * f.x * width) / 2, (q[1] * f.y * height) / 2]; };
        const o = on([0, 0]);
        for (const [x, y, u, v] of [[ax, -ay, 1, 0], [bx, -by, 0, 1]]) {
          const [X, Y] = on([x, y]);
          assert.ok(Math.hypot(X - o[0] - x * px, Y - o[1] - y * px) < 1e-6 * px, `${width} × ${height}, zoom ${zoom}`);
          // (and the whole sheet reads that place of the picture where the repeat has it)
          const read = apply(f.read, [X / (f.x * width / 2), Y / (f.y * height / 2), 1]);
          assert.ok(Math.abs(read[0] - 0.5 - u) < 1e-6 && Math.abs(read[1] - 0.5 - v) < 1e-6);
        }
      }
    }
  } finally { tcClear(); }
});

test('the picture draws back for the copies and stays there, or comes nearer after them: never the one and then the other', () => {
  for (const how of MANY) for (const { viewport: { width, height } } of pick('pages')) for (const zoom of [0.35, 1, 3, 8]) {
    const shape = sheetOf(how), size = (tile) => { const f = printFrame({ shape, t: 0, tile, zoom, cellScale: 1 }, width, height); return (f.camera[0] * f.x * width) / 2; };
    let back = false, nearer = false;
    for (let k = 1, was = size(0); k <= 200; k++) {
      const now = size(k / 200);
      if (now < was * (1 - 1e-9)) { back = true; assert.ok(!nearer, `it draws back at ${k / 200} after it has come nearer`); } else if (now > was * (1 + 1e-9)) nearer = true;
      was = now;
    }
    assert.ok(size(0) / Math.min(width, height) < 0.51 * 2);
    assert.ok(back || nearer || Math.abs(size(1) / size(0) - 1) < 1e-6);
  }
});

test('the copies come one pair of edges after the other, the shorter first, in the colours of every other sheet, and fill the picture', () => {
  for (const how of MANY) {
    const shape = sheetOf(how), { copies, edges, uv, flat } = shape, long = (k) => { const [a, b] = [2 * edges.flat.ends[2 * k], 2 * edges.flat.ends[2 * k + 1]]; return Math.hypot(uv[b] - uv[a], uv[b + 1] - uv[a + 1]); };
    assert.equal(edges.sides, 4); assert.equal(edges.mirrors, 0); assert.equal(edges.goesOn, false);
    const kinds = [...edges.flat.kind];
    assert.deepEqual([...kinds].sort(), [0, 0, 1, 1]);
    const [pink, indigo] = [0, 1].map((c) => kinds.flatMap((k, i) => (k === c ? [long(i)] : [])));
    assert.ok(Math.abs(pink[0] - pink[1]) < 1e-5 && Math.abs(indigo[0] - indigo[1]) < 1e-5, 'the two sides of a cut are as long');
    assert.ok(pink[0] <= indigo[0] + 1e-4, 'the shorter is pink');
    // (the first pair lies over the pink edges: beside them, and no farther)
    const slid = (i) => { const g = copies.at(i, 1); return [g[2], g[5]]; }, [a, b] = [slid(1), slid(2)];
    assert.ok(Math.hypot(a[0] + b[0], a[1] + b[1]) < 1e-6, 'the first two go the opposite ways');
    const k = kinds.indexOf(0), [p, q] = [2 * edges.flat.ends[2 * k], 2 * edges.flat.ends[2 * k + 1]], over = [a, b].some(([x, y]) => [...Array(4)].some((_, i) => Math.hypot(flat.uv[2 * i] + x - uv[p], flat.uv[2 * i + 1] + y - uv[p + 1]) < 1e-5) && [...Array(4)].some((_, i) => Math.hypot(flat.uv[2 * i] + x - uv[q], flat.uv[2 * i + 1] + y - uv[q + 1]) < 1e-5));
    assert.ok(over, 'one of them has the pink edge too');
    // every place of the largest picture is on one copy: by the tile's own two directions
    const [x0, y0, x1, y1, , , x3, y3] = flat.uv, A = [x1 - x0, y1 - y0], B = [x3 - x0, y3 - y0], det = A[0] * B[1] - A[1] * B[0], there = new Set(Array.from({ length: copies.count }, (_, i) => { const [x, y] = slid(i); return [Math.round((x * B[1] - y * B[0]) / det), Math.round((A[0] * y - A[1] * x) / det)].join(); }));
    assert.equal(there.size, copies.count, 'no two in one place');
    if (!copies.capped) for (const { viewport: { width, height } } of pick('pages')) for (const zoom of [0.35, 1]) {
      const f = printFrame({ shape, t: 0, tile: 0.8 - 1e-9, zoom, cellScale: 1 }, width, height);
      for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) {
        const x = sx / (f.x * f.camera[0]) - x0, y = sy / (f.y * f.camera[4]) - y0, cell = [Math.floor((x * B[1] - y * B[0]) / det), Math.floor((A[0] * y - A[1] * x) / det)].join();
        assert.ok(there.has(cell), `${width} × ${height}, zoom ${zoom}: nothing at ${sx}, ${sy}`);
      }
    }
  }
});

test('a slide of the pattern moves the print on the sheet, and makes no sheet anew', () => {
  const m = donut(), first = torusSheet(m, torusCell(m, 'quotient'));
  assert.equal(torusSheet(m, null), null);
  m.st.view = mul([1, 0, 0.11, 0, 1, -0.4, 0, 0, 1], m.st.view);
  refreshView(m);
  const cell = torusCell(m, 'quotient'), next = torusSheet(m, cell);
  assert.notEqual(next, first);
  assert.equal(next.mesh, first.mesh); assert.equal(next.copies, first.copies); assert.equal(next.edges, first.edges);
  assert.equal(torusSheet(m, cell), next);
  // (home: from the tile, whose middle is the picture's, to the pattern with the view taken off)
  const back = apply(mul(m.st.view, next.home), [0.2, 0.1, 1]);
  assert.ok(Math.hypot(back[0] - 0.2, back[1] - 0.1) < 1e-9);
});
