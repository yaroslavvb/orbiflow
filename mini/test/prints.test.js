// prints.js, the prints without a memory, the marks over them and the record of a
// picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { PERIOD } from '../clock.js';
import { homeOf } from '../fold.js';
import { apply, compose, dot, mul, near } from '../math.js';
import { describeIso } from '../motions.js';
import { prints } from '../prints.js';
import pebbles from '../prints/pebbles.js';
import { surface } from '../surface.js';
import { pictureOf } from '../viewer/picture.js';
import { update } from '../viewer/state.js';
import { load, pieceAt, sampleFor } from './kit.js';

test('each registered view and pattern supplies one exposure to its visible layers', () => {
  assert.equal(new Set(prints.map((p) => p.id)).size, prints.length);
  for (const chart of charts) {
    const start = load('#k=' + sampleFor(chart) + '&chart=' + chart.id);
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

test('Quotient paints a surface and not its cell, so its pieces go on across every wall', () => {
  for (const sig of [...catalog, '2*77777777', 'i2i2744oi', '99.99']) {
    const scene = surface(sig);
    const { G, center, walls } = scene;
    for (const { inward, outward } of walls) {
      // Places near the wall, off every line of symmetry, and where the fold takes them.
      const foot = G.lift(G.mix(center, apply(outward, center), 0.55));
      for (const angle of [0.3, 1.7, 2.9, 4.6]) {
        const frame = mul(foot, G.slide(0.0477, angle));
        assert.deepEqual(pieceAt(scene, mul(inward, frame)), pieceAt(scene, frame), sig);
      }
    }
  }
});

test('Quotient has a hue for each pair of pants, and flags from the middle of each', () => {
  const tiles = (sig) => surface(sig).tiles.list.map(({ hue, rays }) => [hue, rays.length]);
  // The middle of ooo stands in the middle of its cell, and each of the others holds a handle.
  assert.deepEqual(tiles('ooo'), [
    [3, 12],
    [0, 12],
    [1, 12],
    [2, 12],
  ]);
  assert.deepEqual(tiles('3333'), [
    [0, 8],
    [1, 8],
  ]);
  // One triangle is cut along its lines of symmetry, and the plane of 2222 has a cut.
  assert.deepEqual(['*642', '*552', '*333'].map(tiles), [[[0, 0]], [[0, 2]], [[0, 6]]]);
  assert.deepEqual(tiles('2222'), [
    [0, 2],
    [1, 2],
  ]);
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

test('every generator has its number on the picture, at a point, a line or a cusp that it keeps', () => {
  const numbers = (list) => list.map((mark) => mark.number).toSorted();
  // In 4*2 the turn takes one mirror to the other. In 632 the half turn is a product, and in
  // 2222 one of the turns.
  const { points, lines } = surface('4*2').marks;
  assert.deepEqual(
    [numbers(points), numbers(lines)],
    [
      [0, 2],
      [1, 1],
    ],
  );
  assert.deepEqual(new Set(numbers(surface('632').marks.points)), new Set([0, 1, 2]));
  assert.ok(numbers(surface('2222').marks.points).join().endsWith('1,2,3'));
  for (const sig of catalog) {
    const { G, generators, walls, vertices, marks } = surface(sig);
    const { points, lines, cusps } = marks;
    const own = (list, i) => list.filter((mark) => Math.abs(mark.number) === i + 1);
    generators.forEach(({ matrix, what }, i) => {
      const keptCusps = cusps.filter(([x, y, number]) => {
        const [u, v, w] = apply(matrix, [x, y, 1]);
        return number === i + 1 && near([u / w, v / w], [x, y]);
      });
      const keptPoints = own(points, i).filter(
        (p) => p.order === what.order && near(apply(matrix, p.at).map(Math.abs), p.at.map(Math.abs)),
      );
      const keptLines = own(lines, i).filter((l) => (l.every === 0) === (what.type === 'mirror'));
      const kept = { turn: keptPoints, limit: keptCusps }[what.type] ?? keptLines;
      assert.ok(kept.length, `${sig} ${what.type}`);
    });
    // Each mirror of the cell is a line, and each meeting of two is a corner.
    for (const { what, normal, to } of walls) {
      if (what.type !== 'mirror') continue;
      assert.ok(
        lines.some((l) => near(l.across, normal) && !l.every),
        sig,
      );
      const next = walls.find((w) => to && w.from === to);
      if (next?.what.type !== 'mirror' || to.ideal) continue;
      const corner = points.find((p) => near(p.at, to));
      const turn = compose(G.reflect(normal), G.reflect(next.normal));
      assert.equal(corner.order, describeIso(G, turn).order, sig);
    }
    assert.equal(cusps.length, vertices.filter((v) => v.ideal).length, sig);
  }
});

test('the axis of a slide or a glide runs through the picture without a gap', () => {
  // The waist of 33ff cuts a corner of its cell, so it runs through it twice.
  for (const sig of [...catalog, '33ff']) {
    const scene = surface(sig);
    scene.paths.forEach(({ generator, frame, motion }) => {
      const { type, flip } = scene.generators[generator]?.what ?? {};
      if (!['slide', 'glide'].includes(type) || (scene.kind === 'E' && !flip)) return;
      const lines = scene.marks.lines.filter((l) => Math.abs(l.number) === generator + 1);
      for (let i = 0; i < 100; i++) {
        const p = apply(homeOf(scene, mul(frame, motion((i * PERIOD) / 100))), scene.G.origin);
        assert.ok(
          lines.some((l) => Math.abs(dot(l.across, p)) < 1e-5),
          sig,
        );
      }
    });
  }
});
