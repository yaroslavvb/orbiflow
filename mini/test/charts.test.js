// charts.js. The map of each chart, and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts, chartGLSL } from '../charts.js';
import { spaces } from '../math.js';
import { close, shaped } from './kit.js';

test('a chart is invertible on its visible interior and defines both shader functions', () => {
  assert.equal(new Set(charts.map((c) => c.id + (c.kind === 'rosette'))).size, charts.length);
  for (const chart of shaped) {
    assert.doesNotMatch(chartGLSL(chart), /undefined/);
    const places = [
      [0, 0],
      [0.23, -0.34],
      [-0.51, 0.4],
    ];
    const inside = places.filter((z) => chart.edge(z) > 0);
    assert.ok(inside.length > (chart.id === 'ring' ? 1 : 2), chart.id);
    for (const z of inside) {
      const p = chart.toModel(z);
      close(chart.toModel(chart.fromModel(p)), p, chart.id + ' ' + z, 1e-5);
    }
  }
});

test('a ball can stand any way under its model, also with the farthest point in front', () => {
  const half = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const balls = [half, ...[0.4, 1.7, 2.9].map((angle) => spaces.S.rotate([0.6, 0, 0.8], angle))];
  for (const chart of shaped.filter((c) => c.id === 'riemann'))
    for (const ball of balls) {
      for (const z of [
        [0.02, -0.01],
        [0.4, 0.5],
        [-0.7, 0.2],
      ])
        close(chart.fromModel(chart.toModel(z, ball), ball), z, `${chart.kind} ${ball}`, 1e-6);
      // That point itself is infinitely far, but no number.
      assert.ok(chart.toModel([0, 0], half).every(Number.isFinite), chart.kind);
    }
});

test('the log-radial disc shows as much as suits the surface', () => {
  const { on } = charts.find((c) => c.id === 'log');
  for (const [cost, reach] of [
    [2.04, 2],
    [4, 4.4],
    [40, 10.9],
    [90, 12],
    [2, 8],
  ])
    close(Math.acosh(on({ cost }).toModel([0.99997, 0])[2]), reach, String(cost), 1e-3);
});
