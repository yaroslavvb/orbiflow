// charts.js. The map of each chart, and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts, chartGLSL } from '../charts.js';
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
