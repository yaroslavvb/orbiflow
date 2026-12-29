// surface/paths.js, surface/places.js and names.js. What a camera can follow and stand
// at, and what it is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { PERIOD } from '../clock.js';
import { I3, apply, det, dot, mul, placeOf } from '../math.js';
import { motionTitle, placeName } from '../names.js';
import { surface } from '../surface.js';
import { along, close, same } from './kit.js';

test('each generator has a path that runs through it once in a period', () => {
  for (const sig of catalog) {
    const { generators, paths, figure, walls } = surface(sig);
    assert.equal(new Set(paths.map((p) => p.id)).size, paths.length);
    // A strip and a rosette have two ways to go, whatever their generators are.
    for (const [
      i,
      {
        name: { label: name },
        what,
        matrix,
      },
    ] of (figure ? [] : generators).entries()) {
      const path = paths.find((p) => p.generator === i);
      assert.ok(path, sig + ' ' + name);
      // In which sense, test/mini-full.test.js in the repository tells.
      const through = (way) => same(along(path, way * PERIOD), matrix, 1e-6);
      assert.ok(what.flip || through(1) || through(-1), sig + ' ' + name);
      if (what.type !== 'mirror') continue;
      const center = placeOf(path.frame);
      const q = apply(along(path, 0.5), center);
      assert.ok(!same(q, center, 1e-6) && same(apply(matrix, q), q, 1e-6), sig);
    }
    for (const path of paths) {
      const { id, frame } = path;
      const center = placeOf(frame);
      const motion = (seconds) => along(path, seconds);
      const label = sig + ' ' + id;
      close([det(frame)], [1], label, 1e-6);
      assert.ok(same(motion(0), I3, 1e-6) && !same(motion(0.5), I3, 1e-6), label);
      close(mul(motion(0.25), motion(0.25)), motion(0.5), label, 1e-6);
      if (!id.startsWith('orbit.')) continue;
      close(apply(motion(0.5), center), center, label, 1e-6);
      const inside = walls.every((w) => dot(w.normal, center) <= 1e-5);
      assert.ok(inside, label);
    }
  }
});

test('named paths centre on their features and distinguish repeated orders', () => {
  for (const [sig, ids] of Object.entries({
    '*642': ['orbit.6', 'orbit.4', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2'],
    733: ['orbit.7', 'orbit.3.0', 'orbit.3.1'],
    '*iii': ['horo.0', 'horo.1', 'horo.2'],
    '**': ['mirror.0', 'mirror.1', 'slide'],
    oo: ['handle.0', 'handle.1'],
  })) {
    const { paths, vertices } = surface(sig);
    const known = paths.map((p) => p.id);
    for (const id of ids) assert.ok(known.includes(id), sig + ' ' + id);
    if (sig !== '*642') continue;
    for (const { id, frame } of paths.filter((p) => p.id.startsWith('orbit.')))
      assert.ok(
        vertices.some((v) => same(placeOf(frame), v, 1e-6)),
        id,
      );
  }
});

test('a motion is named after the places that it keeps, and no two have one name', () => {
  for (const [sig, labels, first] of [
    ['*642', '∗6–∗4 ∗6–∗2 ∗4–∗2', 'mirror'],
    ['632', 'P6 Q3', '6-fold rotation'],
    ['22x', 'Q2 ×', '2-fold rotation'],
    ['o', 'o o′', 'translation'],
    ['**', '∗₂ ∗₁ Translation', 'mirror'],
    ['oo', 'o₁ o₂ Translation 1 Translation 2', 'translation'],
    ['ii', 'Translation', 'translation'],
    ['ix', '×', 'glide reflection'],
    ['*ii', '∗ ∗′', 'mirror'],
    ['2*i', '∗ P2', 'mirror'],
    ['*22i', '∗ ∗′ ∗2₁–∗2₂', 'mirror'],
    ['5.', 'P5', '5-fold rotation'],
    ['*5.', '∗ ∗′', 'mirror'],
    ['*.', '∗', 'mirror'],
  ]) {
    const scene = surface(sig);
    const names = scene.generators.map(({ name }) => name.label);
    assert.equal(names.join(' '), labels);
    assert.equal(motionTitle(scene.generators[0].what), first);
  }
  assert.deepEqual(
    surface('o').places.map((p) => p.label),
    ['o'],
  );
  assert.deepEqual(
    surface('632').paths.map((p) => (p.what ? motionTitle(p.what) : p.name.label)),
    ['6-fold rotation', '3-fold rotation', '2-fold rotation', 'Spin'],
  );
  for (const sig of catalog) {
    const scene = surface(sig);
    const names = scene.generators.map(({ name }) => name);
    for (const { label, parts } of names) assert.equal(parts.map((p) => p.text).join(''), label);
    const labels = new Set(names.map((name) => name.label));
    assert.equal(labels.size, scene.generators.length, sig + ' ' + [...labels]);
    assert.equal(new Set(scene.places.map((p) => placeName(p).label)).size, scene.places.length, sig);
  }
});
