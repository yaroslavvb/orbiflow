// The copies that an open tile makes of itself (src/open-copies.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waysOf } from '../src/open-copies.js';
import { PLANES, apply } from '../src/three-planes.js';

test('the cross-cap\'s one copy goes through the plane of the tile\'s rim, and the rim stays in it', () => {
  const plane = PLANES[-1], ring = Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12), 0]), opposite = [-1, 0, 0, 0, -1, 0, 0, 0, -1];
  const [w, ...more] = waysOf(plane, [{ g: opposite }], [], ring);
  assert.equal(more.length, 0);
  assert.deepEqual(w.way(1).map((v) => v + 0), opposite);
  let before = 1;
  for (let k = 0; k <= 20; k++) {
    const M = w.way(k / 20), top = apply(M, [0, 0, 1]);
    for (const p of ring) { const q = apply(M, p); assert.ok(Math.abs(q[2]) < 1e-12 && Math.abs(Math.hypot(...q) - 1) < 1e-12); }
    assert.ok(Math.hypot(top[0], top[1]) < 1e-12 && top[2] <= before + 1e-12);
    before = top[2];
  }
  assert.ok(Math.abs(before + 1) < 1e-12);
});
