import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from '../build.mjs';
import { catalog } from '../catalog.js';
import { surface } from '../surface.js';
import { cross, dot, apply } from '../math.js';
import { decode, encode, update } from '../view.js';
import { prints } from '../patterns.js';
import { charts } from '../charts.js';
import { createMotionPacer } from '../timing.js';
import { telemetry } from '../telemetry.js';

test('the entire viewer is local, self-contained and within the line budget', async () => {
  const { html, size, inputs } = await bundle();
  assert.ok(
    inputs.every((file) => !file.startsWith('/') && !file.includes('..') && !file.includes('node_modules')),
  );
  assert.ok(size.total < 15000);
  assert.ok(html.includes(size.label));
  assert.doesNotMatch(html, /<script[^>]+\bsrc=|<link[^>]+rel="stylesheet"|__SOURCE_SIZE__|__BUILD__/i);
});

test('every menu surface can be encoded, revisited, and used with all four patterns', () => {
  assert.equal(new Set(catalog).size, 126);
  assert.equal(new Set(charts.map((c) => c.id)).size, 12);
  assert.deepEqual(prints.map((p) => p.id).sort(), ['clocks', 'jets', 'pebbles', 'quotient']);
  for (const sig of catalog) {
    const state = update({}, decode('#k=' + sig), prints);
    const { scene } = state;
    const address = encode(state);
    const restored = update({}, decode(address), prints);
    assert.deepEqual(restored.scene.spec, scene.spec, sig);
    for (const { matrix, normal } of scene.walls) {
      assert.ok(dot(normal, scene.center) < 0, sig);
      assert.ok(apply(matrix, scene.center).every(Number.isFinite), sig);
    }
    for (const print of prints) {
      const next = update(state, { print: print.id }, prints);
      assert.equal(next.field.id, print.id, sig);
      assert.equal(next.scene, scene);
      for (const values of Object.values(print.setup?.(scene, next.tc) ?? {}))
        assert.ok([values].flat(Infinity).every(Number.isFinite), sig + ' ' + print.id);
    }
    for (const { id } of state.charts) {
      const next = update(state, { chart: id }, prints);
      assert.equal(next.projection.id, id);
    }
  }
});

test('flat lattice reduction and thin twisted cells preserve area', () => {
  for (const L of [0.15, 1, 2, 8, 20, 50])
    for (const twist of [0, 0.79, -0.39, 0.5, 0.995]) {
      for (const spec of [
        { sig: 'o', e: L + '_' + twist },
        { sig: '2222', e: '01.32_' + L + '_' + twist + '_1' },
      ]) {
        const { vertices: v } = surface(spec);
        const area = v.reduce((a, p, i) => a + 0.5 * cross(p, v[(i + 1) % v.length])[2], 0);
        assert.ok(Math.abs(area - 2) < 1e-5, spec.e);
      }
    }
});

test('invalid changes leave a valid parameterized view intact', () => {
  const s = update({}, decode('#k=3333&p=02a.a13&c=2.8_0.1_0&chart=log&marks=1&paused=1'), prints);
  const address = encode(s);
  for (const patch of [{ c: '2.8_42_0' }, { print: 'unknown' }, { chart: 'plane' }, { tc: 'garbled' }]) {
    assert.throws(() => update(s, patch, prints));
    assert.equal(encode(s), address);
  }
  assert.equal(update(s, { c: '2.8_0.2_0' }, prints).scene.spec.c, '2.8_0.2_0');
  assert.deepEqual(
    update({}, decode('#k=o'), prints).places.map((p) => p.label),
    ['o⁻', 'o⁺'],
  );
});

test('one cadence and one skip count for live, hidden and paused frames', () => {
  for (const hz of [60, 120]) {
    const clock = createMotionPacer();
    let beat;
    for (let i = 0; i <= 30; i++) beat = clock.step((i * 1000) / hz);
    assert.equal(beat.drawHz, 60);
    assert.equal(beat.div, hz / 60);
    const log = telemetry('test', { enabled: false });
    function tick(id, n, active = true) {
      const frame = {
        id,
        now: (n * 1000) / 60,
        active,
        beat,
        gpu: {},
        view: { zoom: 1 },
        cpuMs: 1,
        exposure: { samples: 1 },
      };
      assert.equal(log.record(frame), frame);
      return frame;
    }
    tick(1, 0);
    assert.equal(tick(2, 1).lost, 0);
    assert.equal(tick(3, 3).lost, 1);
    assert.equal(tick(4, 150, false).fps, null);
    assert.equal(tick(5, 200).skips, 1);
    log.close();
    assert.equal(log.episodes()[0].lostPictures, 1);
  }
});
