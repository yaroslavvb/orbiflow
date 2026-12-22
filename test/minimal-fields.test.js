import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../minimal/catalog.js';
import { surface } from '../minimal/surface.js';
import { apply, kernel, rebase } from '../minimal/geometry.js';
import pebbles from '../minimal/prints/pebbles.js';
import quotient from '../minimal/prints/quotient.js';

test('Pebbles and Quotient fit the shader arrays on each catalog surface', () => {
  for (const sig of catalog) {
    const scene = kernel(surface(sig)), capacity = Math.max(3, scene.walls.length);
    const { stones, stoneCount } = pebbles.setup(scene);
    assert.ok(stoneCount > 0 && stoneCount <= Math.max(14, 2 * capacity + 1), sig);
    assert.equal(stones.length, 4 * stoneCount, sig);
    const { fanAxes, fanRays, rayCount } = quotient.setup(scene);
    assert.equal(fanAxes.length, 6, sig);
    assert.ok(rayCount <= 2 * capacity, sig);
    assert.equal(fanRays.length, 3 * Math.max(1, rayCount), sig);
    assert.ok([...stones, ...fanAxes, ...fanRays].every(Number.isFinite), sig);
  }
});

test('Quotient cuts mirror triangles only on their symmetry axes and labels decorative fans', () => {
  for (const [sig, rays] of [['*333', 6], ['*442', 2], ['*642', 0], ['*532', 0], ['*23i', 0]]) {
    const scene = kernel(surface(sig));
    assert.equal(quotient.setup(scene).rayCount, rays, sig);
    assert.equal(quotient.nameFor(scene), 'Quotient', sig);
  }
  const asymmetric = kernel(surface('*2345'));
  assert.equal(quotient.nameFor(asymmetric), 'Quotient · fan');
  assert.equal(quotient.setup(asymmetric).rayCount, 8);
});

test('Pebbles represents the single cusp of *23i by a unit direction', () => {
  const { stones } = pebbles.setup(kernel(surface('*23i')));
  const radii = [];
  for (let i = 0; i < stones.length; i += 4) {
    if (stones[i+2] < 0) radii.push(Math.hypot(stones[i], stones[i+1]));
  }
  assert.equal(radii.length, 1);
  assert.ok(Math.abs(radii[0] - 1) < 1e-8);
});

// The fluid reads across a wall at the home of each texel. A home outside the
// page answers with the ink of its border, and iff, iif, of, oof and 2f* blew up.
test('the page of a surface holds its whole cell, funnels and lunes included', () => {
  for (const sig of [...catalog, 'fx', 'f*', '*66']) {
    const scene = kernel(surface(sig)), { G, low, span } = scene;
    const homes = Array.from({ length: 900 }, (_, i) => {
      const u = (i + .5) / 900, far = { S: Math.acos(1 - 2 * u), E: 4 * Math.sqrt(u), H: 2 * Math.atanh(.99 * Math.sqrt(u)) };
      const { matrix } = rebase(scene, null, { matrix: G.lift(G.polar(far[G.kind], 2.399963 * i)) });
      return scene.project(apply(matrix, G.origin));
    });
    const outside = homes.filter(z => Math.hypot(...z) < 1.985 || G.kind !== 'H')
      .filter(z => z.some((x, k) => x < low[k] || x > low[k] + span[k]));
    // A sphere without walls has no far side here.
    if (sig === '1') assert.ok(outside.length < 150);
    else assert.equal(outside.length, 0, sig);
  }
});
