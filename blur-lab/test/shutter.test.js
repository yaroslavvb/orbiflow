import assert from 'node:assert/strict';
import test from 'node:test';
import { softEnd } from '../../src/exposure.js';
import { along, blurOf, gainOf, momentsFor, openOf, shapeOf } from '../shutter.js';

const near = (a, b, error = 1e-9) => assert.ok(Math.abs(a - b) < error, `${a} is not ${b}`);

test('a blur of one step is a box and one of two a tent', () => {
  assert.deepEqual(shapeOf(0.4), { length: 0.4, soft: 0 });
  assert.deepEqual(shapeOf(1), { length: 1, soft: 0 });
  assert.deepEqual(shapeOf(2), { length: 1, soft: 1 });
});

test('from one step on nothing is left of the waves that would stand', () => {
  for (const blur of [1, 1.25, 1.5, 2])
    for (const phi of [1, 2, 3]) {
      const { length, soft } = shapeOf(blur);
      near(gainOf(phi, length, soft), 0);
    }
  assert.ok(gainOf(1, 0.5, 0) > 0.6); // half a step leaves most of the first
});

test("Orbiflow's rule is that of src/exposure.js", () => {
  // It goes by the fastest place of the picture, wherever the dot is.
  for (const fast of [5, 14, 20, 60])
    near(blurOf({ blur: 'today' }, { step: 9, fast, side: 1082 }), 1 + softEnd(fast, 2, fast, 1082));
  near(blurOf({ blur: 'today' }, { step: 40, before: 0, side: 1082 }), 1); // the first picture after a rest
});

test('the blurs that are just enough join up over the steps', () => {
  const curve = [[8, 0.8], [16, 1], [32, 1.4]]; // prettier-ignore
  near(along(curve, 2), 0.8);
  near(along(curve, 8), 0.8);
  near(along(curve, Math.sqrt(16 * 32)), 1.2);
  near(along(curve, 999), 1.4);
  near(blurOf({ blur: 'least' }, { step: 16, curve }), 1);
  near(blurOf({ blur: 'least' }, { step: 16, curve: [] }), 1); // until they are known
  near(blurOf({ blur: 0.35 }, { step: 16, curve }), 0.35);
});

test('a gap leaves out what moves less, and shortens the rest by as much', () => {
  near(openOf(1, 3, 2), 0);
  near(openOf(1, 3, 30) * 30, 27);
  near(openOf(1, 0, 0), 0);
});

test('moments lie closer than a gap can be seen, up to a fast fling', () => {
  for (const reach of [3, 20, 100, 320]) assert.ok(reach / momentsFor(reach) <= 1.3);
  assert.equal(momentsFor(0), 2);
  assert.equal(momentsFor(5000), 256);
});
