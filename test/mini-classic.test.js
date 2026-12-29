// The teaching example in docs/orbiflow-mini, not Orbiflow Mini.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dot, lift, project, reflection, star642, transform } from '../docs/orbiflow-mini/geometry.js';
import { images } from '../docs/orbiflow-mini/domain.js';
import { sources } from '../docs/orbiflow-mini/sources.js';
import { fluid } from '../docs/orbiflow-mini/fluid.js';
import { display } from '../docs/orbiflow-mini/display.js';
import { camera, samples } from '../docs/orbiflow-mini/camera.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const scene = star642();
const emit = sources(scene);
const dt = 1 / 60;

function close(a, b) {
  assert.equal(a.length, b.length);
  a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `${x} differs from ${b[i]}`));
}

test('the three vertices, mirrors and colour exchange survive a round trip', () => {
  for (const vertex of scene.vertices) {
    const p = transform(scene.matrix, vertex);
    close(lift(project(p)), p);
    for (const n of scene.walls) {
      assert.ok(dot(p, n) < 1e-10);
      const mirror = reflection(n);
      close(transform(mirror, transform(mirror, p)), p);
    }
  }
  const [a, b, c] = scene.vertices.map(p => transform(scene.matrix, p));
  for (const p of [b, c]) close(transform(scene.partner, p), p);
  assert.ok(dot(a, transform(scene.partner, a)) < -2.99);
});

test('pinching keeps the anchor fixed and reset restores the camera at every screen size', () => {
  for (const { viewport: { width, height } } of DEVICES) {
    const eye = camera({ clientWidth: width, clientHeight: height }, scene);
    const home = eye.view();
    const x = width / 2 - 0.17 * home.radius, y = height / 2 - 0.24 * home.radius;
    function underFinger() {
      const { center, radius, matrix } = eye.view();
      return transform(matrix, lift([(x - center[0]) / radius, (center[1] - y) / radius]));
    }
    const initial = underFinger();
    for (const factor of [2, 2, 32, 2, 1 / 128, 0.1]) {
      eye.move([x, y], [x, y], factor);
      close(underFinger(), initial);
    }
    assert.equal(eye.view().radius, home.radius * 0.35);
    eye.reset();
    assert.deepEqual(eye.view(), home);
  }
});

test('one 60 ms shutter follows a reversal across mirrors at uneven input intervals', () => {
  for (const { viewport: { width, height } } of DEVICES) {
    const eye = camera({ clientWidth: width, clientHeight: height }, scene, 60);
    const { center, radius } = eye.view();
    const pan = (dx, time) => eye.move(center, [center[0] + dx * radius, center[1]], 1, 0, time);
    pan(0, 0);
    const start = eye.view().matrix;
    pan(0.6, 35);
    const turn = eye.view().matrix;
    pan(-0.6, 60);
    const views = eye.exposure(60);
    assert.equal(views.length, samples);
    views.forEach(({ matrix }, i) => {
      const t = (i + 0.5) * 60 / samples;
      const dx = t < 35 ? 0.6 * t / 35 : -0.6 * (t - 35) / 25;
      // The point under the moving finger stays put, even when the endpoint
      // lands in a reflected tile and the next segment changes coordinates.
      close(transform(matrix, lift([dx, 0])), transform(t < 35 ? start : turn, lift([0, 0])));
    });
    assert.deepEqual(eye.exposure(120), [eye.view()]);
  }
});

test('reset, resize, idle and shutter=0 leave a single sharp view', () => {
  const { width, height } = DEVICES[0].viewport;
  const canvas = { clientWidth: width, clientHeight: height };
  for (const duration of [0, 60]) {
    const eye = camera(canvas, scene, duration);
    const { center } = eye.view();
    const move = t => eye.move(center, center, 1.5, 0.2, t);
    move(10);
    assert.equal(eye.exposure(10).length, duration ? samples : 1);
    eye.reset();
    assert.deepEqual(eye.exposure(11), [eye.view()]);
    move(12);
    canvas.clientWidth = height;
    assert.deepEqual(eye.exposure(13), [eye.view()]);
    canvas.clientWidth = width;
    move(1000);
    assert.deepEqual(eye.exposure(1061), [eye.view()]);
  }
});

test('six jets and four wells keep their timing across the whole cycle', () => {
  for (let frame = 60; frame < 420; frame++) {
    const t = frame * dt;
    const now = emit(t, dt), half = emit(t + 3, dt), repeat = emit(t + 6, dt);
    assert.equal(now.jets.length, 6);
    assert.equal(now.wells.length, 4);
    now.jets.forEach((jet, i) => {
      const partner = half.jets[i ^ 1];
      close(transform(scene.partner, jet.point), partner.point);
      close(transform(scene.partner, [...jet.velocity, 0]), [...partner.velocity, 0]);
      close([jet.dyeRadius], [partner.dyeRadius]);
      close([...jet.color, ...jet.velocity], [...repeat.jets[i].color, ...repeat.jets[i].velocity]);
    });
    now.wells.forEach((well, i) => {
      const partner = half.wells[i < 2 ? i ^ 1 : i];
      close(transform(scene.partner, well.point), partner.point);
      close([well.amount, well.radius], [partner.amount, partner.radius]);
      close(well.color, repeat.wells[i].color);
    });
  }
});

test('reflections preserve jet speed and each corner well coincides with its own images', () => {
  const { jets, wells } = emit(2, dt);
  for (const jet of jets) {
    const copies = images(jet, scene.walls);
    assert.ok(copies.length > 1);
    for (const copy of copies) {
      close([Math.hypot(...copy.velocity)], [Math.hypot(...jet.velocity)]);
      close([dot(copy.point, copy.point)], [-1]);
    }
  }
  for (const well of wells) {
    const probe = { ...well, velocity: [0, 0], dyeRadius: well.radius };
    assert.equal(images(probe, scene.walls).length, 1);
  }
});

// Track the actual data flow. No shader may sample its current render target.
function trace() {
  const fields = [], draws = [];
  const gpu = {
    field(size) {
      const field = { size };
      fields.push(field);
      return field;
    },
    pass: () => (target, inputs) => {
      assert.ok(!Object.values(inputs).includes(target));
      draws.push({ target, ...inputs });
    },
    filter: field => draws.push({ filter: field }),
  };
  return { gpu, fields, draws };
}

test('redrawing a frozen field reuses its glow', () => {
  const { gpu, draws } = trace();
  const dye = gpu.field(512);
  const { refresh, draw } = display(gpu, scene, dye);
  refresh();
  assert.equal(draws.length, 3); // Mipmaps and two blur passes
  const { width, height } = DEVICES[0].viewport;
  const eye = camera({ clientWidth: width, clientHeight: height }, scene, 60);
  const { center } = eye.view();
  eye.move(center, center, 2, 0, 20);
  draw(eye.exposure(20));
  draw(eye.exposure(80));
  assert.equal(draws.length, 5);
  assert.equal(draws[3].target, null);
  assert.equal(draws[3].rows.length, 9 * samples);
  assert.equal(draws[3].lens.length, 3 * samples);
  assert.deepEqual(draws[4], { target: null, ...eye.view() });
});

for (const iterations of [3, 14]) {
  test(`feedback and pressure survive scratch reuse at ${iterations} iterations`, () => {
    const { gpu, fields, draws } = trace();
    const solver = fluid(gpu, scene, { resolution: 160, dyeSize: 512, iterations, dt });
    const history = [];
    let pressure;
    for (let frame = 0; frame < 400; frame++) {
      draws.length = 0;
      const input = emit((frame + 1) * dt, dt);
      solver.step(input);
      const [force, paint, hold] = draws;
      assert.equal(paint.count - force.count, input.wells.filter(w => w.amount > 0).length);
      assert.equal(hold.velocity, force.target);
      assert.equal(hold.pull > 0, frame >= 180);
      if (frame >= 180) assert.equal(hold.past, history[frame - 180]);
      history.push(force.target);
      const solves = draws.filter(d => d.retain);
      assert.equal(solves.length, iterations);
      for (const pass of solves) {
        if (pressure) assert.equal(pass.pressure, pressure);
        pressure = pass.target;
      }
      const projection = draws.find(pass => pass.pressure && pass.velocity);
      assert.equal(projection.pressure, pressure);
    }
    // Four live flow fields, half a cycle of snapshots, and a fresh force target.
    assert.equal(fields.filter(f => f.size === 160).length, 4 + 180 + 1);
  });
}
