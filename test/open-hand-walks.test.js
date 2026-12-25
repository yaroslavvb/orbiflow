// What a hand has done with a surface that Unfold has laid open (src/open-hand.js), where hands tried at random on the built page, and in a browser, had found it wrong on the night to Fri 25 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { between, isNone, lessOf, moved } from '../src/open-hand.js';
import { I3, PLANES, mul } from '../src/three-planes.js';
import { apply, rot, tx } from '../src/hyp.js';
import { smooth } from '../src/gl-math.js';
import { flatFit } from '../src/euclid-rosette.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { printFrame } from '../src/printed-unfold.js';

const NOW = { zoom: 1, off: [0, 0], view: I3, goes: I3 };
const about = (axis, a) => { const c = Math.cos(a), s = Math.sin(a); return axis === 'z' ? [c, -s, 0, s, c, 0, 0, 0, 1] : [1, 0, 0, 0, c, -s, 0, s, c]; };
/** How far two motions are apart, in the largest of their numbers. */
const apart = (A, B) => Math.max(...A.map((v, i) => Math.abs(v - B[i])));

// (Three swipes over oo left its tile five units away. Each step of the way back took the one before it off by its inverse, and what that lacked of a true motion grew by the square of its length at each step: the
// tile went to pieces on its way home, and for a dozen pictures there was nothing. On the globe it doubled at each step. The way tells each step itself now, and what is left of the hand)
test('the way back takes a hand\'s part away step by step, and the Pattern goes as the way says to its end, on each of the three planes', () => {
  const HANDS = [
    ['the hyperbolic plane, a unit and a half away', 1, (i) => mul(mul(rot(0.3 * i), tx(0.2)), rot(0.01 - 0.3 * i)), 40],
    ['the hyperbolic plane, five units and a half away', 1, () => mul(mul(rot(0.9), tx(0.35)), rot(-0.9)), 16],
    ['the globe', -1, (i) => about(i % 2 ? 'z' : 'x', 0.11), 60],
    ['the flat plane', 0, () => [1, 0, 2, 0, 1, 1, 0, 0, 1], 30],
  ];
  for (const [name, kappa, step, n] of HANDS) {
    let hand = null;
    for (let i = 0; i < n; i++) hand = moved(hand, step(i), NOW);
    const less = lessOf(hand, kappa, NOW), size = Math.max(...hand.by.map(Math.abs)), steps = 84;            // (0.7 s of a screen of 120 Hz)
    // (P: the Pattern, which stood at I before the hand)
    let P = hand.by;
    for (let i = 1, from = 0; i <= steps; i++) {
      const s = smooth(i / steps), at = less(s, from);
      P = mul(at.step, P); from = s;
      assert.ok(apart(P, at.by) < 1e-9 * size, `${name}: at step ${i} of ${steps} it is ${apart(P, at.by)} off its place`);
    }
    assert.ok(isNone({ ...hand, by: less(1).by }, NOW) && apart(P, I3) < 1e-8, `${name}: nothing is left of it`);
  }
});

// (A pinch on the Pattern at the end of Unfold: the stage draws the edges over it, and its loop stopped for good)
test('where no hand has a part in the picture, a Pattern that is brought nearer or shifted asks for no shutter', () => {
  const was = { hand: null, zoom: 1, off: [0, 0] };
  for (const kappa of [1, 0, -1]) for (const now of [{ hand: null, zoom: 1.1, off: [0, 0] }, { hand: null, zoom: 1, off: [0.1, 0] }, { hand: null, zoom: 1.2, off: [0.1, -0.2] }]) assert.equal(between(was, now, kappa), null);
});

// (The tile of ∗∗ stands above the strip of keys on an iPad and is drawn 0.94 as large there: what a finger held slipped by six px in a hundred, and what stood between two fingers by a quarter of the way that it had
// to go. And a rosette's, which is brought nearer about the hand's place by its middle's going, by as much as its tile is drawn larger than the Pattern has it)
test('on the plane a px of the hand is a px of the picture, wherever on its way that is, and above the strip of keys too', () => {
  const W = 1376, H = 700, shape = { id: 'any', copies: {}, view: I3, camera: () => mul([0.3, 0, 0.1, 0, 0.3, -0.2, 0, 0, 1], I3) }, on = { shape, t: 0, cellScale: 1.2 };
  const px = (f, p) => { const q = apply(f.camera, p); return [(W / 2) * (1 + f.shift[0] + f.x * q[0]), (H / 2) * (1 - f.shift[1] - f.y * q[1])]; };
  const under = (f, [x, y]) => { const [o, a, b] = [[0, 0, 1], [1, 0, 1], [0, 1, 1]].map((p) => px(f, p)); return [(x - o[0]) / (a[0] - o[0]), (y - o[1]) / (b[1] - o[1]), 1]; };
  for (const whole of [0, 1.4]) for (const foot of [0, 0.3]) for (const tile of [0, 0.4, 0.93, 1]) {
    const fit = { whole, cover: 0, cellScale: on.cellScale }, now = { ...on, ...fit, foot, tile, zoom: 1, off: [0, 0] }, plain = printFrame(now, W, H), scale = flatFit(W, H, fit), name = `${whole ? 'a rosette' : 'a flat surface'} at ${tile}, ${foot ? 'above the keys' : 'with none'}`;
    // a slide of 0.2 to the right and 0.1 up, in the Pattern's own unit
    const slid = printFrame({ ...now, hand: { ...NOW, by: [1, 0, 0.2, 0, 1, 0.1, 0, 0, 1] } }, W, H), [a, b] = [px(plain, [0.4, 0.3, 1]), px(slid, [0.4, 0.3, 1])];
    assert.ok(Math.hypot(b[0] - a[0] - 0.2 * scale, b[1] - a[1] + 0.1 * scale) < 1e-6, `${name}: a slide of ${(0.2 * scale).toFixed(1)} px is one of ${(b[0] - a[0]).toFixed(1)}`);
    // and it is brought 1.5 times nearer about a place of the pane: the Pattern slides for it, or a rosette's middle goes
    const middle = [(W / 2) * (1 + plain.shift[0]), (H / 2) * (1 - plain.shift[1])], hold = [middle[0] - 210, middle[1] + 90], from = [hold[0] - middle[0], hold[1] - middle[1]], f = 1.5, half = 0.47 * Math.min(W, H);
    const nearer = whole ? { by: I3, off: from.map((v) => ((1 - f) * v) / half) } : { by: [1, 0, (from[0] / scale) * (1 / f - 1), 0, 1, (-from[1] / scale) * (1 / f - 1), 0, 0, 1], off: [0, 0] };
    const at = px(printFrame({ ...now, zoom: f, off: nearer.off, hand: { ...NOW, by: nearer.by } }, W, H), under(plain, hold));
    assert.ok(Math.hypot(at[0] - hold[0], at[1] - hold[1]) < 1e-6, `${name}: brought nearer, the place under the hand is ${Math.hypot(at[0] - hold[0], at[1] - hold[1]).toFixed(1)} px off`);
  }
});

// (With a slide on the way there, another chart at the end of Unfold had the stage told of the closed figure, and it stood over the Pattern for a quarter of a second)
test('at the end another chart is the Pattern\'s own affair, and the stage is told nothing of it', () => {
  const told = [], canvas = { addEventListener() {} }, torusPrint = { flat: true, hand: { zoom: 2 }, standsAt: (...a) => { told.push(a); } };
  const { chartTaken } = createPageOpenHand({ page: { view: { m: { kind: 'H' } }, hand: {} }, ask: { clampPatZoom: (z) => z }, parts: { disc: {}, stage: {}, loop: { torusPrint } }, dom: { $: () => canvas, stage3El: canvas } });
  chartTaken();
  assert.deepEqual(told, [[2, [0, 0]]], 'on the way there the Pattern would have stood in the middle before the hand, too');
  torusPrint.flat = false;
  chartTaken();
  assert.equal(told.length, 1);
});
