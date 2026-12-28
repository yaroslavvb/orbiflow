// charts.js. The map of each chart, and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts, chartGLSL, tune } from '../charts.js';
import { close } from './kit.js';

test('a chart is invertible on its visible interior and defines both shader functions', () => {
  assert.equal(new Set(charts.map((c) => c.id + (c.kind === 'rosette'))).size, charts.length);
  for (const chart of charts) {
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

test('a chart with a number of its own opens with the one that suits the surface', () => {
  const log = charts.find((c) => c.id === 'log');
  for (const [cost, asked, value, chosen] of [
    [2.04, undefined, 2],
    [4, '', 4.4],
    [4, 'far', 4.4],
    [4, '4.4', 4.4],
    [4, '6.55', 6.55, 6.55],
    [4, 99, 12, 12],
    [2, undefined, 8],
  ]) {
    const { setting, uniforms, toModel } = tune(log, { cost }, asked);
    assert.deepEqual([setting.value, setting.chosen, uniforms.setting[0]], [value, chosen, value]);
    // The rim shows the reach.
    close(Math.acosh(toModel([0.99997, 0])[2]), value, String(asked), 1e-3);
  }
  const plane = charts.find((c) => c.id === 'plane');
  assert.equal(tune(plane, { cost: 2 }, 5), plane);
});
