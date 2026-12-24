// How far a smear reads beyond the window, which is what the sharp picture is made wider by.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aim, bleedOf } from '../aim.js';
import { steady } from '../motion.js';
import { plain } from '../shutter.js';

const size = [900, 640];
const flat = { k: 0, size, dpr: 1, rim: 300, lens: [450, 320, 90], unit: 180 };
const disc = { k: -1, size, dpr: 1, rim: 300, lens: [450, 320, 300], unit: 300 };
const read = (look, motion, shutter, ahead = true) => {
  const now = steady({ kind: 'slide', angle: 0, ...motion }, look);
  return bleedOf(aim({ ...plain, ...shutter }, { now, dot: [0, 0], moves: true, ahead }, look), look);
};
const near = (got, want, slack) => got.forEach((n, i) => assert.ok(n >= want[i] && n <= want[i] + slack, `${got} is not ${want}`));

test('a slide reads as far beyond the window as it smears, and along its own way', () => {
  // A picture made ahead is half a step on, and its smear goes half its length to either side of that.
  near(read(flat, { speed: 60 }, { blur: 1 }), [60, 0], 6);
  near(read(flat, { speed: 60, angle: 90 }, { blur: 2 }), [0, 90], 9);
  near(read(flat, { speed: 60 }, { blur: 0 }), [30, 0], 3);
  // By hand it ends where the pattern is now.
  near(read(flat, { speed: 60 }, { blur: 2 }, false), [120, 0], 9);
});

test('a spin reads no further than its corners go round', () => {
  const [x, y] = read(flat, { kind: 'spin', speed: 180 }, { blur: 2 });
  const corner = Math.hypot(450, 320);
  assert.ok(x <= corner - 450 + 2 && y <= corner - 320 + 2 && y > 0.8 * (corner - 320), `${x}, ${y}`);
});

test('nothing lies beyond a disc that is all in the window, and a larger one goes on beyond it', () => {
  near(read(disc, { speed: 60 }, { blur: 2 }), [0, 0], 3);
  const large = { ...disc, lens: [450, 320, 900], unit: 900 };
  const [x, y] = read(large, { speed: 60 }, { blur: 1 });
  assert.ok(x > 20 && x < 70 && y < 70, `${x}, ${y}`);
});
