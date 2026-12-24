import assert from 'node:assert/strict';
import test from 'node:test';
import { PRINT_EDGES, exposureGhost } from '../../src/ghost-model.js';
import { edgeOf, ghostsOf } from '../eye.js';
import { shapeOf } from '../shutter.js';

const near = (a, b, error) => assert.ok(Math.abs(a - b) < error, `${a} is not ${b}`);
const shutter = (blur, more) => ({ ...shapeOf(blur), follow: 0, gap: 0, layer: 0, crisp: 0, ...more });

test("an eye at rest gets the numbers of Orbiflow's own meter", () => {
  for (const step of [6, 12, 25, 60])
    for (const blur of [0, 0.5, 1, 2]) {
      const rest = PRINT_EDGES.jets * exposureGhost({ stepPx: step, steps: blur, ppd: 45, hz: 60 }).rest;
      near(ghostsOf(shutter(blur), { step, rate: 60 }), rest, 0.02 * rest + 0.02);
    }
});

test('an eye that follows a slide has no ghosts, whatever is drawn', () => {
  for (const blur of [0, 1, 2]) near(ghostsOf(shutter(blur), { step: 25, eye: 25, rate: 60 }), 0, 1e-9);
});

test('on a wheel it has, and a blur past the eye takes them away', () => {
  // The far side of a wheel: it comes the other way while the eye is on the dot. Worked out apart from this code.
  const far = { step: -25, eye: 15, guess: 15, rate: 60 };
  near(ghostsOf(shutter(0), far), 73.29, 0.3);
  near(ghostsOf(shutter(1), far), 34.77, 0.3);
  near(ghostsOf(shutter(1, { follow: 1 }), far), 7.41, 0.1);
  near(ghostsOf(shutter(2, { follow: 1 }), far), 1.22, 0.05);
});

test('the hold and the blur make an edge as wide as the sum of three boxes does', () => {
  const at = (blur, more) => edgeOf(shutter(blur, more), { step: 100 }) / 100;
  near(at(0), 0.8, 0.01);
  near(at(1), 2 * (1 - Math.sqrt(0.2)), 0.01);
  near(at(2), 2 * (1.5 - Math.cbrt(0.6)), 0.01);
  near(at(0.5) / at(0), 1.084, 0.01);
  // Twice the pictures, half the step, and that beats every shutter.
  assert.ok(at(1) / 2 < 0.7 * at(0));
});

test('a sharp layer in the middle of a smear narrows its edge step by step', () => {
  const widths = [0, 0.2, 0.4, 0.6, 0.8, 1].map((layer) => edgeOf(shutter(1, { layer }), { step: 25 }));
  for (let i = 1; i < widths.length; i++) assert.ok(widths[i] < widths[i - 1]);
  near(widths.at(-1), edgeOf(shutter(0), { step: 25 }), 1e-6);
});

test('two frames made crisp keep most of the edge of one frame, with fewer ghosts than it has', () => {
  const at = (blur, more) => [ghostsOf(shutter(blur, more), { step: 32, rate: 60 }), edgeOf(shutter(blur, more), { step: 32 }) / 32];
  const [one, two, crisp] = [at(1), at(2), at(2, { crisp: 1 })];
  assert.ok(crisp[0] < 0.4 * one[0] && crisp[0] > two[0]);
  assert.ok(crisp[1] < 0.92 * two[1] && crisp[1] < 1.08 * one[1]);
});

test('it makes crisp for the way of the dot, on the far side of a wheel too', () => {
  const far = { step: -40, dot: 24, rate: 60 };
  const [plain, crisp] = [0, 1].map((crisp) => ghostsOf(shutter(1, { crisp }), far));
  const [little, much] = [0, 1].map((crisp) => ghostsOf(shutter(1, { crisp }), { ...far, dot: 40 }));
  near(plain, little, 1e-9);
  assert.ok(crisp > plain && much > crisp);
});

test('crisp has ghosts of its own, but none where there were none', () => {
  const at = (crisp, more) => ghostsOf(shutter(1, { crisp }), { step: 25, rate: 60, ...more });
  assert.ok(at(1) > at(0) + 0.7 && at(2) > at(1) + 2);
  near(at(2, { eye: 25 }), 0, 1e-9);
});
