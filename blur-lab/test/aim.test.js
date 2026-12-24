// How a shutter is set for the way that the pattern came, and how far its smear reads beyond the window.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aim, bleedOf } from '../aim.js';
import { exp, goes, move, past } from '../flow.js';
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

test('the dot stays under an eye that goes with it, all along the smear', () => {
  const dot = [0.4, -0.3];
  for (const look of [flat, disc])
    for (const kind of ['slide', 'spin'])
      for (const ahead of [true, false]) {
        const [now, before] = [60, ahead ? 60 : 25].map((speed) => steady({ kind, speed, angle: 30 }, look));
        const { came, stretch, centre } = aim({ ...plain, blur: 2, follow: 1 }, { now, before, dot, moves: true, ahead }, look);
        const eye = move(look.k, exp(look.k, now, ahead ? 0.5 : 0), dot); // where it is when the picture stands
        for (let i = 0; i <= 8; i++) {
          const [x, y] = goes(came(stretch * (centre + i / 8)), eye);
          assert.ok(Math.hypot(x - dot[0], y - dot[1]) < 1e-9, `${kind} on ${look.k}: ${x}, ${y}`);
        }
      }
});

test('of two steps by the hand the first pass goes along the longer one', () => {
  const along = (blur, ...speeds) => {
    const [now, before] = speeds.map((speed) => steady({ kind: 'slide', speed, angle: 0 }, flat));
    return aim({ ...plain, blur }, { now, before, dot: [0, 0], moves: false }, flat).along[2] * flat.unit;
  };
  near([along(2, 10, 40), along(2, 40, 10), along(1, 10, 40)], [40, 40, 10], 1e-9);
});

test("Orbiflow's blur counts of the step before what went the same way", () => {
  const blur = (...angles) => {
    const [now, before] = angles.map((angle) => steady({ kind: 'slide', speed: 40, angle }, flat));
    return aim({ ...plain, blur: 'today' }, { now, before, dot: [0, 0], moves: true }, flat).blur;
  };
  assert.equal(blur(0, 0), 2);
  assert.ok(blur(0, 60) < 2 && blur(0, 60) > 1);
  near([blur(0, 90), blur(0, 180)], [1, 1], 1e-9);
});
