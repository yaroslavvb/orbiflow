// The signs of a cushion that no hand can cut (src/body-signs.js): 237 and its like stood without them, on the page and as they opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { cushionSigns } from '../src/body-signs.js';
import { createBodyFigure } from '../src/body-figure.js';

const modelOf = (sig) => makeModel(parseSignature(sig));

test('each cone point of a triangle\'s cushion has its sign beside it, off the shape and at its rim', () => {
  for (const sig of ['237', '238', '245', '334', '2.3.30', '777']) {
    const m = modelOf(sig), signs = cushionSigns(m), marks = signs.marks([0, 0, 1]), { pos, n, tri, m: many } = signs.hides();
    assert.deepEqual(marks.map((q) => q.key).sort(), ['f0', 'f1', 'f2'], sig);
    for (const [i, q] of marks.entries()) {
      const far = Math.hypot(...q.x);
      assert.ok(far > 0.4 && far <= 1 + 1e-6, `${sig} ${q.key}: ${far}`);
      assert.ok(Math.abs(Math.hypot(...q.at) - far - 0.085) < 1e-9);
      for (const other of marks.slice(i + 1)) assert.ok(Math.hypot(...q.x.map((v, k) => v - other.x[k])) > 0.4, `${sig}: ${q.key} and ${other.key} at one place`);
    }
    assert.ok(n > 20 && many > 20 && pos.length === 3 * n && tri.length === 3 * many && tri.every((i) => i < n), sig);
  }
});
test('they stand where the figure of a cushion that can be cut has its own', () => {
  const m = modelOf('3333'), own = cushionSigns(m).marks(), cut = createBodyFigure(m).marks([0, 0, 1]).filter((q) => q.f !== undefined);
  assert.equal(own.length, 4);
  for (const q of own) { const c = cut.find((x) => x.f === q.f); assert.ok(c && Math.hypot(...q.x.map((v, k) => v - c.x[k])) < 0.03, `${q.key}: ${q.x} and ${c?.x}`); }
});
test('no other surface has a cushion', () => { for (const sig of ['*237', 'o33', '2222', '532', '23x']) assert.equal(cushionSigns(modelOf(sig)), null, sig); });
