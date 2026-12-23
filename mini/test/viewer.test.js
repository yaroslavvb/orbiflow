import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from '../build.mjs';
import { catalog, famous } from '../catalog.js';
import { surface } from '../surface.js';
import { dot, apply } from '../math.js';
import { decode, encode, update } from '../viewer/state.js';
import { prints } from '../prints.js';
import { charts } from '../charts.js';

test('the entire viewer is local, self-contained and within the line budget', async () => {
  const { html, size, inputs } = await bundle();
  assert.ok(
    inputs.every((file) => !file.startsWith('/') && !file.includes('..') && !file.includes('node_modules')),
  );
  assert.ok(size.total < 10000, 'Orbiflow Mini stays small. Make room before you add more.');
  assert.ok(html.includes(size.label));
  assert.doesNotMatch(html, /<script[^>]+\bsrc=|<link[^>]+rel="stylesheet"|__SOURCE_SIZE__|__BUILD__/i);
});

test('the famous surfaces are in the catalog, each in the book of its geometry', () => {
  const symbols = (kind) => famous[kind].flatMap(([, , lines]) => lines.match(/[^ /-]+/g));
  for (const kind of ['E', 'S', 'H'])
    for (const sig of symbols(kind)) assert.ok(catalog.includes(sig) && surface(sig).kind === kind, sig);
  const wallpapers = catalog.filter((sig) => surface(sig).kind === 'E');
  assert.deepEqual(symbols('E').sort(), wallpapers.sort());
  assert.equal(wallpapers.length, 17);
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
    assert.deepEqual(restored.scene.walls, scene.walls, sig);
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

test('invalid changes leave a valid view intact', () => {
  const s = update({}, decode('#k=3333&chart=log&marks=1&paused=1'), prints);
  const address = encode(s);
  for (const patch of [{ sig: '3a3' }, { print: 'unknown' }, { chart: 'plane' }, { tc: 'garbled' }]) {
    assert.throws(() => update(s, patch, prints));
    assert.equal(encode(s), address);
  }
  assert.deepEqual(
    update({}, decode('#k=o'), prints).places.map((p) => p.label),
    ['o⁻', 'o⁺'],
  );
});
