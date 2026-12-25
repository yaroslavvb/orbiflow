// What a hand has done with a surface that Unfold has laid open (src/open-hand.js), where hands tried at random on the built page, and in a browser, had found it wrong on the night to Fri 25 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { between, isNone, lessOf, moved } from '../src/open-hand.js';
import { I3, PLANES, mul } from '../src/three-planes.js';
import { rot, tx } from '../src/hyp.js';
import { smooth } from '../src/gl-math.js';

const NOW = { zoom: 1, off: [0, 0], view: I3, goes: I3 };
const about = (axis, a) => { const c = Math.cos(a), s = Math.sin(a); return axis === 'z' ? [c, -s, 0, s, c, 0, 0, 0, 1] : [1, 0, 0, 0, c, -s, 0, s, c]; };
/** How far two motions are apart, in the largest of their numbers. */
const apart = (A, B) => Math.max(...A.map((v, i) => Math.abs(v - B[i])));

// (Three swipes over oo left its tile five units away. Each step of the way back takes the one before it off by its inverse, which is one only of a true motion: what that lacked grew by the square of its length at
// each step, the tile went to pieces on its way home, and for a dozen pictures there was nothing. On the globe it doubled at each step)
test('the way back takes a hand\'s part away step by step, and what is left stays a motion, on each of the three planes', () => {
  const HANDS = [
    ['the hyperbolic plane, a unit and a half away', 1, (i) => mul(mul(rot(0.3 * i), tx(0.2)), rot(0.01 - 0.3 * i)), 40],
    ['the hyperbolic plane, five units and a half away', 1, () => mul(mul(rot(0.9), tx(0.35)), rot(-0.9)), 16],
    ['the globe', -1, (i) => about(i % 2 ? 'z' : 'x', 0.11), 60],
    ['the flat plane', 0, () => [1, 0, 2, 0, 1, 1, 0, 0, 1], 30],
  ];
  for (const [name, kappa, step, n] of HANDS) {
    let hand = null;
    for (let i = 0; i < n; i++) hand = moved(hand, step(i), NOW, kappa);
    const less = lessOf(hand, kappa, NOW), size = Math.max(...hand.by.map(Math.abs)), steps = 84;            // (0.7 s of a screen of 120 Hz)
    for (let i = 1; i <= steps; i++) {
      const { by } = less(smooth(i / steps));
      hand = moved(hand, mul(by, PLANES[kappa].inv(hand.by)), NOW, kappa);
      assert.ok(apart(hand.by, by) < 1e-6 * size, `${name}: step ${i} of ${steps} is ${apart(hand.by, by)} off its place`);
    }
    assert.ok(isNone(hand, NOW), `${name}: nothing is left of it`);
  }
});

// (A pinch on the Pattern at the end of Unfold: the stage draws the edges over it, and its loop stopped for good)
test('where no hand has a part in the picture, a Pattern that is brought nearer or shifted asks for no shutter', () => {
  const was = { hand: null, zoom: 1, off: [0, 0] };
  for (const kappa of [1, 0, -1]) for (const now of [{ hand: null, zoom: 1.1, off: [0, 0] }, { hand: null, zoom: 1, off: [0.1, 0] }, { hand: null, zoom: 1.2, off: [0.1, -0.2] }]) assert.equal(between(was, now, kappa), null);
});
