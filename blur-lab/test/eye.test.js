import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeOf, ghostsOf } from '../eye.js';
import { shapeOf } from '../shutter.js';

const near = (a, b, error) => assert.ok(Math.abs(a - b) < error, `${a} is not ${b}`);
/** Within a part of what drawn pictures leave, or so little that nobody sees it. */
const like = (a, seen, part) => assert.ok(Math.abs(a - seen) < Math.max(part * seen, 1), `${a} is not like ${seen}`);
const shutter = (blur, more) => ({ ...shapeOf(blur), follow: 0, gap: 0, layer: 0, crisp: 0, ...more });

test('an eye at rest gets the ghosts that drawn pictures leave', () => {
  // As frames.mjs --ghosts reads them, on a slide of 1,400 pixels a second over ∗632 in the window of a laptop.
  const at = (rate, blur, crisp, more) => ghostsOf(shutter(blur, { crisp }), { step: 1400 / rate, rate, ...more });
  for (const [rate, blur, crisp, seen] of [
    ...[[60, 0, 0, 107], [60, 0.75, 0, 32.7], [60, 1, 0, 9.4], [60, 1.5, 0, 6.2], [60, 2, 0, 1.5]], // prettier-ignore
    ...[[120, 0, 0, 48.5], [120, 0.75, 0, 15], [120, 1, 0, 2.1], [120, 2, 0, 0.3]], // prettier-ignore
    ...[[60, 0, 1, 143], [60, 1, 1, 18.3], [60, 2, 1, 3.5], [120, 0, 2, 84.7], [120, 1, 2, 10.7]], // prettier-ignore
  ])
    like(at(rate, blur, crisp), seen, 0.2);
  // Thin lines, and cells half and twice as large.
  for (const [blur, seen] of [[0, 251.5], [1, 16.8], [2, 2.3]]) like(at(60, blur, 0, { print: 'lines' }), seen, 0.2); // prettier-ignore
  for (const [size, sharp, one] of [[0.5, 152.3, 14.4], [2, 72.1, 6.5]]) { // prettier-ignore
    like(at(60, 0, 0, { size }), sharp, 0.2);
    like(at(60, 1, 0, { size }), one, 0.2);
  }
});

test('an eye that follows a slide has no ghosts, whatever is drawn', () => {
  for (const blur of [0, 1, 2]) near(ghostsOf(shutter(blur), { step: 25, eye: 25, rate: 60 }), 0, 1e-9);
});

test('on a wheel it has, and a blur past the eye takes them away', () => {
  // The far side of a wheel of half a turn a second at 60 fps, which comes the other way while the eye is on the dot.
  // From drawn pictures, at three distances from it.
  for (const [aside, step, ...seen] of [[376, -4.9, 15.3, 12.2, 10.1, 0.3], [564, -14.8, 28.7, 16.8, 10.7, 0.6], [740, -24, 33.3, 14.5, 6.9, 0.6]]) { // prettier-ignore
    const far = { step, aside, dot: 14.8, eye: 14.8, guess: 14.8, rate: 60 };
    [shutter(0), shutter(1), shutter(2), shutter(2, { follow: 1 })].forEach((it, i) => like(ghostsOf(it, far), seen[i], 0.3));
  }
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
  const [one, two, crisp, much] = [at(1), at(2), at(2, { crisp: 1 }), at(2, { crisp: 2 })];
  assert.ok(crisp[0] < 0.5 * one[0] && crisp[0] > two[0]);
  assert.ok(crisp[1] < 0.9 * two[1] && crisp[1] < 1.05 * one[1]);
  // Twice as crisp it is sharper than one frame, and still has fewer.
  assert.ok(much[0] < 0.8 * one[0] && much[1] < 0.95 * one[1]);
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
  assert.ok(at(1) > at(0) + 5 && at(2) > at(1) + 5);
  near(at(2, { eye: 25 }), 0, 1e-9);
});

test('nothing is lighter than white, so crisp gives thin lines nothing', () => {
  const edge = (print, crisp) => edgeOf(shutter(0, { crisp }), { step: 25, print });
  assert.ok(edge('jets', 1) < 0.96 * edge('jets', 0) && edge('jets', 1) > 0.9 * edge('jets', 0));
  assert.ok(edge('lines', 1) > edge('jets', 1));
});
