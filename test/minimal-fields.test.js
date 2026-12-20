import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../minimal/catalog.js';
import { surface } from '../minimal/surface.js';
import { kernel } from '../minimal/geometry.js';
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
