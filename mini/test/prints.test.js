// prints.js, the prints without a memory, the marks over them and the record of a
// picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { apply, dot, near } from '../math.js';
import { prints } from '../prints.js';
import pebbles from '../prints/pebbles.js';
import quotient from '../prints/quotient.js';
import marks from '../render/marks.js';
import { surface } from '../surface.js';
import { pictureOf } from '../viewer/picture.js';
import { update } from '../viewer/state.js';
import { example, load } from './kit.js';

test('each registered view and pattern supplies one exposure to its visible layers', () => {
  assert.equal(new Set(prints.map((p) => p.id)).size, prints.length);
  for (const chart of charts) {
    const start = load('#k=' + example[chart.kind] + '&chart=' + chart.id);
    for (const { id } of prints) {
      const state = update(start, { print: id });
      assert.equal(state.chart.id, chart.id);
      assert.equal(state.print.id, id);
      const still = { views: [{}], step: 0, exposure: { instants: 1, pixels: 0 } };
      const rest = pictureOf(state, still, { delta: 0 });
      assert.deepEqual(rest.uniforms, { ...state.chart.uniforms, show: 0, highlight: 0 });
      assert.equal(rest.active, false);

      const views = [{}, {}, {}];
      const exposure = { instants: 3, pixels: 5 };
      for (const marks of [false, true]) {
        const f = pictureOf({ ...state, marks, preview: 0 }, { views, step: 5, exposure }, { delta: 0 });
        assert.equal(f.views, views);
        assert.equal(f.active, true);
        assert.equal(f.view.print, id);
        assert.equal(f.exposure, exposure);
        assert.deepEqual(f.uniforms, { ...state.chart.uniforms, show: +marks, highlight: 1 });
      }
    }
  }
});

test('Quotient cuts mirror triangles only on their symmetry axes and labels decorative fans', () => {
  for (const [sig, rays] of [
    ['*333', 6],
    ['*442', 2],
    ['*642', 0],
    ['*532', 0],
    ['*23i', 0],
  ]) {
    const scene = surface(sig);
    assert.equal(quotient.uniforms(scene).rayCount, rays, sig);
    assert.equal(quotient.nameFor(scene), 'Quotient', sig);
  }
  const asymmetric = surface('*2345');
  assert.equal(quotient.nameFor(asymmetric), 'Quotient · fan');
  assert.equal(quotient.uniforms(asymmetric).rayCount, 8);
});

test('Pebbles represents the single cusp of *23i by a unit direction', () => {
  const { stones } = pebbles.uniforms(surface('*23i'));
  const radii = [];
  for (let i = 0; i < stones.length; i += 4) {
    if (stones[i + 2] < 0) radii.push(Math.hypot(stones[i], stones[i + 1]));
  }
  assert.equal(radii.length, 1);
  assert.ok(Math.abs(radii[0] - 1) < 1e-8);
});

test('a wall has the number of its generator on the picture, and so has a copy of it', () => {
  const signs = (sig) => marks.uniforms(surface(sig)).numbers;
  // In 4*2 the turn takes one mirror to the other. In 632 the half turn is a product.
  assert.deepEqual(signs('4*2').toSorted(), [1, 1, 2, 2]);
  assert.deepEqual(new Set(signs('632')), new Set([1, 2, -1]));
  // One motion of 2222 is a product of three turns, and two walls are slides.
  assert.deepEqual(signs('2222').toSorted(), [-1, 0, 0, 1, 2, 3]);
  for (const sig of catalog) {
    const scene = surface(sig);
    const { numbers, centers } = marks.uniforms(scene);
    scene.walls.forEach(({ what, normal, outward }, i) => {
      const [x, y, z, order] = centers.slice(4 * i, 4 * i + 4);
      const generator = scene.generators[numbers[i] - 1];
      if (generator)
        assert.deepEqual([generator.what.type, generator.what.order], [what.type, what.order], sig);
      assert.equal(order > 0, what.type === 'turn', sig);
      if (!order) return assert.ok(what.type !== 'mirror' || numbers[i], sig);
      // The turn has its mark on its wall, at the point that it keeps.
      const point = [x, y, z];
      assert.ok(Math.abs(dot(normal, point)) < 1e-5 && near(apply(outward, point), point), sig);
    });
  }
});
