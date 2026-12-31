// charts.js. The map of each chart, and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts, chartGLSL, lean } from '../charts.js';
import { fold } from '../fold.js';
import { through } from '../lens.js';
import { I3, TAU, apply, mul, range, spaces, times } from '../math.js';
import { latticeOf } from '../render/swatch.js';
import { assign } from '../time-color.js';
import { functionsOf } from './glsl.js';
import { close, dice, load, sampleFor, screens, shaped, stand } from './kit.js';

test('a chart is invertible on its visible interior, and its maps in a shader are the same', () => {
  assert.equal(new Set(charts.map((c) => c.id + (c.kind === 'rosette'))).size, charts.length);
  for (const chart of shaped) {
    const { scene, tc } = load('#k=' + sampleFor(chart));
    const ball = chart.ball ? lean : I3;
    const given = { ...scene.uniforms(tc), ...chart.uniforms, ball };
    const shader = functionsOf(scene.glsl + chartGLSL(chart), given);
    const places = [
      [0, 0],
      [0.23, -0.34],
      [-0.51, 0.4],
    ];
    const inside = places.filter((z) => chart.edge(z) > 0);
    assert.ok(inside.length > (chart.id === 'ring' ? 1 : 2), chart.id);
    for (const z of inside) {
      const p = chart.toModel(z, ball);
      close(chart.toModel(chart.fromModel(p, ball), ball), p, chart.id + ' ' + z, 1e-5);
      close(
        shader.toModel(
          z,
          [0, 1, 2].map((i) => [ball[i], ball[3 + i], ball[6 + i]]),
        ),
        p,
        chart.id,
        1e-6,
      );
      close(shader.fromModel(p, z, p), z, chart.id, 1e-5);
      close(shader.chartEdge(z), chart.edge(z), chart.id);
    }
  }
});

// A hand can make the band of a tube so small that a wide window has more of it than a card has digits for. From some
// eleven units out on there was noise.
test('a band ends where the digits of a card do, and on his own screens that is out of sight', () => {
  for (const [size, isSeen] of [
    ...screens.map((s) => [s]),
    [{ width: 923, height: 412 }, true],
    [{ width: 2400, height: 500 }, true],
  ]) {
    const { state, eye, step } = stand('#k=ff&chart=band&paused=1', size);
    for (let i = 0; i < 20; i++) (eye.zoom(0.8), step());
    const [x] = through(eye.view(), [0, size.height / 2]);
    assert.equal(state.chart.edge([x, 0]) < 0, !!isSeen, `${size.width}`);
    // The farthest place that is in the picture, in units of the waist.
    const out = range(200).findLast((i) => state.chart.edge([-0.1 * i, 0]) > 0) * 0.1 * (Math.PI / 2);
    assert.ok(out > 10 && out < 11.1, `${out}`);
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

test('a ball tells how large the largest copies in sight are, for the marks', () => {
  const { largest, ball } = shaped.find((c) => c.largest);
  const rings = [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1].flatMap((r) => range(720).map((i) => [r, (i * TAU) / 720]));
  const places = rings.map(([r, angle]) => times(r, [Math.cos(angle), Math.sin(angle)]));
  for (const angle of [0, 0.56, 1.4, 1.7, 2.6, Math.PI]) {
    const turned = spaces.S.rotate([0.6, 0.8, 0], angle);
    // A copy is so much larger, the farther it is from the farthest point.
    const seen = places.map((z) => (1 + apply(turned, ball.toModel(z))[2]) / 2);
    close(largest(turned), Math.max(...seen), String(angle), 0.01);
  }
});

test('the swatch of a plane has one whole repeat of the pattern, with its inks and its clocks', () => {
  const { E } = spaces;
  const roll = dice(7);
  const some = (k, n) => range(k).map(() => Math.floor(n * roll()));
  // The same copy, but for whole turns of its inks and of its clock.
  function alike([shift, delay, ...signs], b, label) {
    const [x, y] = [shift - b[0], delay - b[1]];
    close([x, y], [x, y].map(Math.round), label, 1e-6);
    assert.deepEqual(signs, b.slice(2), label);
  }
  let told = 0;
  for (const sig of catalog.filter((sig) => load('#k=' + sig).chart.kind === 'E')) {
    const { scene } = load(`#k=${sig}`);
    const { length } = scene.generators;
    const all = [{}];
    for (let i = 0; i < 300 && all.length < 8; i++) {
      const [n, m] = [1 + Math.floor(8 * roll()), 1 + Math.floor(12 * roll())];
      try {
        all.push(assign(scene, { n, m, col: some(length, n), time: some(length, m), rev: some(length, 2) }));
      } catch {
        // The group does not allow that one.
      }
    }
    for (const input of all) {
      const tc = assign(scene, input);
      // One fold ends after a hundred walls, and seven inks and eleven ticks need more.
      const home = (pose) => range(5).reduce((p) => fold(scene, tc, p), pose);
      const { repeat, steps, drift } = latticeOf(scene, tc);
      told += repeat.some((d, i) => d > scene.repeat[i]);
      repeat.forEach((d, i) => {
        // The same place of the cell, in the same copy but for whole turns.
        const place = { matrix: E.lift([0.3, 1.1, 1]), copy: [0.1, 0.2, 1, 1] };
        const [here, there] = [place, { ...place, matrix: mul(E.slide(d, (i * TAU) / 4), place.matrix) }];
        const [a, b] = [here, there].map(home);
        close(b.matrix, a.matrix, sig, 1e-6);
        alike(b.copy, a.copy, `${sig} ${tc.token}`);
      });
      // A point that is far away goes home by whole steps, which only add to the shift and the delay.
      const [i, j] = some(2, 30).map((n) => n - 15);
      const place = E.lift([0.3, 1.1, 1]);
      const away = mul(E.lift([i * steps[0], j * steps[1], 1]), place);
      const [shift, delay] = [0, 1].map((k) => i * drift[k] + j * drift[k + 2]);
      const [over, by] = [
        { matrix: away, copy: [0, 0, 1, 1] },
        { matrix: place, copy: [shift, delay, 1, 1] },
      ].map(home);
      close(by.matrix, over.matrix, sig, 1e-6);
      alike(by.copy, over.copy, `${sig} ${tc.token} by ${[i, j]} steps`);
    }
  }
  assert.ok(told > 40, 'inks and clocks make it longer');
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
