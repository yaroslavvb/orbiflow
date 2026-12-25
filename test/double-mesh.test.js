import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, geometry } from '../src/tree.js';
import { doubleDomain } from '../src/double-domain.js';
import { createDoubleMesh } from '../src/double-mesh.js';

const st = defaultState([], 2);
const domain = doubleDomain({ kind: 'H', st, geo: geometry(st) });

test('the closed oo sheet has two handles, no open edges and continuous normals at every cut', () => {
  const { pos, tri, norm } = createDoubleMesh(domain).at(1);
  const seen = new Map(), weld = [], edges = new Map();
  // Positions must coincide exactly, even though each side owns its own UV.
  for (let j = 0; j < pos.length; j += 3) {
    const key = pos[j] + ',' + pos[j + 1] + ',' + pos[j + 2];
    if (!seen.has(key)) seen.set(key, j);
    const i = seen.get(key);
    if (i !== j) assert.deepEqual(norm.subarray(i, i + 3), norm.subarray(j, j + 3));
    weld.push(i / 3);
  }
  for (let j = 0; j < tri.length; j += 3) for (let k = 0; k < 3; k++) {
    const a = weld[tri[j + k]], b = weld[tri[j + (k + 1) % 3]];
    assert.notEqual(a, b);
    const id = Math.min(a, b) * weld.length + Math.max(a, b);
    const count = edges.get(id) || 0;
    edges.set(id, count + 1);
  }
  for (const n of edges.values()) assert.equal(n, 2);
  assert.equal(seen.size - edges.size + tri.length / 3, -2, 'Euler characteristic of a double torus');
});
