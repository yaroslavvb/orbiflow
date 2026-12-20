import test from 'node:test';
import assert from 'node:assert/strict';
import { dot, lift, project, reflection, star642, transform } from '../docs/orbiflow-minimal-slow/geometry.js';
import { images } from '../docs/orbiflow-minimal-slow/domain.js';
import { sources } from '../docs/orbiflow-minimal-slow/sources.js';
import { fluid } from '../docs/orbiflow-minimal-slow/fluid.js';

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

test('six jets and four wells keep their timing across the whole cycle', () => {
  for (let frame = 60; frame < 420; frame++) {
    const t = frame * dt;
    const now = emit(t, dt), half = emit(t + 3, dt), repeat = emit(t + 6, dt);
    assert.equal(now.length, 10);
    now.forEach((packet, i) => {
      const partner = half[i < 8 ? i ^ 1 : i];
      close(transform(scene.partner, packet.point), partner.point);
      close(transform(scene.partner, [...packet.velocity, 0]), [...partner.velocity, 0]);
      close([packet.amount, packet.dyeRadius], [partner.amount, partner.dyeRadius]);
      close([...packet.color, ...packet.velocity], [...repeat[i].color, ...repeat[i].velocity]);
    });
  }
});

test('reflected nozzles keep their speed and corner wells are painted once', () => {
  for (const [index, packet] of emit(2, dt).entries()) {
    const copies = images(packet, scene.walls);
    if (index < 6) assert.ok(copies.length > 1);
    else assert.equal(copies.length, 1);
    for (const copy of copies) {
      close([Math.hypot(...copy.velocity)], [Math.hypot(...packet.velocity)]);
      close([dot(copy.point, copy.point)], [-1]);
    }
  }
});

test('feedback reads exactly half a cycle earlier, never its current render target', () => {
  // Track texture identities without a GPU. The arithmetic is exercised in Chromium.
  const steps = [];
  const gpu = {
    field: size => ({ size }),
    pass: () => (target, inputs) => {
      assert.ok(!Object.values(inputs).includes(target));
      if (inputs.past) steps.push(inputs);
    },
    filter() {},
  };
  const settings = { resolution: 160, dyeSize: 512, iterations: 2, dt };
  const solver = fluid(gpu, scene, settings);
  for (let frame = 1; frame <= 400; frame++) solver.step(emit(frame * dt, dt));
  assert.equal(steps.length, 400);
  for (const [i, step] of steps.entries()) {
    if (i < 180) assert.equal(step.pull, 0);
    else {
      assert.ok(step.pull > 0);
      assert.equal(step.past, steps[i - 180].velocity);
      assert.notEqual(step.past, step.velocity);
    }
  }
});
