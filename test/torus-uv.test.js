import test from 'node:test';
import assert from 'node:assert/strict';
import { createTorusTile } from '../src/gl3-torus-tile.js';
import { emitModel, modelPose } from '../src/gl3-model.js';
import { meshOf } from '../src/surface-mesh.js';
import { SHAPES } from '../src/surface-shapes.js';

test('the torus keeps every face and normal, even at both joins of the print', () => {
  const mesh = meshOf(SHAPES.torus), [cols, rows] = SHAPES.torus.charts()[0].n;
  const start = 7, points = [], indices = [];
  const G = {
    room(n, m) { assert.equal(n, (cols + 1) * (rows + 1)); assert.equal(m, mesh.tri.length); },
    pn: () => start + points.length,
    put(p, n, [x, y], t, kind) { points.push({ p: [...p], n: [...n], x, y, kind }); },
    tri(a, b, c) { indices.push(a - start, b - start, c - start); },
  };
  emitModel(G, modelPose('torus').pieces[0], {}, { front: [0, 1, 0] }, []);
  assert.equal(points.length, (cols + 1) * (rows + 1));
  assert.equal(indices.length, mesh.tri.length);
  for (const [i, point] of points.entries()) {
    const row = Math.floor(i / (cols + 1)), col = i % (cols + 1);
    assert.equal(point.kind, 6);
    assert.equal(point.x, row / rows, 'across the canvas is the short way round the tube');
    assert.equal(point.y, col / cols, 'down it is one long turn round the hole');
    const id = (row % rows) * cols + col % cols;
    for (let k = 0; k < 3; k++) {
      assert.equal(point.p[k], mesh.pos[3 * id + k]);
      assert.equal(point.n[k], mesh.nrm[3 * id + k]);
    }
    point.id = id;
  }
  for (let i = 0; i < indices.length; i++) {
    const a = points[indices[i]], b = points[indices[i % 3 === 2 ? i - 2 : i + 1]];
    assert.equal(a.id, mesh.tri[i], 'same triangle order and winding');
    assert.ok(Math.abs(a.x - b.x) <= 1 / rows + 1e-12 && Math.abs(a.y - b.y) <= 1 / cols + 1e-12,
      'no triangle interpolates across the whole print');
  }
});

test('the same tile canvas is copied anew, a clear frees it once, and the shutter keeps its units', () => {
  const events = new EventTarget(), copies = [], freed = [], sizes = [];
  let unit = 0, mipmaps = 0, changed = 0, lost = false, bound;
  const gl = {
    canvas: events, TEXTURE0: 0, isContextLost: () => lost,
    activeTexture(u) { unit = u; },
    createTexture: () => ({}),
    deleteTexture(tex) { freed.push(tex); },
    bindTexture(t, tex) { assert.ok(unit > 1); bound = tex; },
    texParameteri() {},
    texImage2D(t, level, format, w, h) { sizes.push([w, h]); },
    pixelStorei(name, flip) { assert.equal(flip, false); },
    texSubImage2D(t, level, x, y, format, type, canvas) { copies.push([bound, canvas.frame]); },
    generateMipmap() { mipmaps++; },
  };
  const set = createTorusTile(gl, () => { changed++; });
  set(null);
  assert.equal(changed, 0);
  const canvas = { width: 256, height: 512, frame: 1 };
  set(canvas);
  const first = bound;
  canvas.frame++; set(canvas);
  assert.equal(unit, 0);
  assert.equal(bound, first);
  assert.deepEqual(copies.map((c) => c[1]), [1, 2]);
  canvas.width = 512; set(canvas);
  assert.notEqual(bound, first);
  assert.ok(freed.includes(first));
  const second = bound;
  lost = true; events.dispatchEvent(new Event('webglcontextlost'));
  canvas.frame++; set(canvas);
  assert.equal(changed, 3);
  lost = false; events.dispatchEvent(new Event('webglcontextrestored'));
  const restored = bound;
  assert.notEqual(restored, second);
  assert.equal(copies.at(-1)[1], 3);
  assert.equal(mipmaps, 4);
  set(null); set(null);
  assert.equal(changed, 5);
  assert.ok(freed.includes(restored));
  assert.ok(!freed.includes(second), 'lost texture belongs to the old context');
  assert.deepEqual(sizes, [[1, 1], [256, 512], [512, 512], [512, 512], [1, 1]]);
  assert.equal(unit, 0);
});
