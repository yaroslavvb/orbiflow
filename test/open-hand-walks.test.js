// What a hand has done with a surface that Unfold has laid open (src/open-hand.js), where hands tried at random on the built page, and in a browser, had found it wrong on the night to Fri 25 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { between, isNone, lessOf, moved } from '../src/open-hand.js';
import { wallOf } from '../src/open-wall.js';
import { I3, PLANES, mul } from '../src/three-planes.js';
import { apply, rot, tx } from '../src/hyp.js';
import { smooth } from '../src/gl-math.js';
import { flatFit } from '../src/euclid-rosette.js';
import { makeModel, parseSignature } from '../src/model.js';
import { createCylinder } from '../src/mirror-cylinder.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { openShape } from '../src/open-unfold.js';
import { eyeLeft, printFrame, printedUnfold } from '../src/printed-unfold.js';
import { torusSheet } from '../src/torus-unfold.js';
import { CELL, openedOf } from './_open-helpers.js';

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

// ---- how far a hand may take it

const W = 1344, H = 1026, FOOT = 0.08;
/** A surface as it opens, with what a hand has done with it: hand -> shape. */
function openShapeOf(name) {
  if (name === 'o') { const model = makeModel(parseSignature(name)), cell = { basis: [1.2, 0.3, 0.2, 1.1], inverse: [0.5, 0, 0, -0.5] }; return (hand) => torusSheet(model, cell, hand); }
  if (name === '**') { const model = makeModel(parseSignature(name)); return (hand) => createCylinder(model, undefined, hand); }
  const { model } = openedOf(name), shut = printedUnfold(model, CELL);
  return (hand) => openShape(model, shut, true, 1, hand);
}
const frameOf = (shape, tile, hand = null) => printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1, off: [0, 0], hand, foot: FOOT }, W, H);
/** Half the pane's shorter side, of the picture's radius or the unit that the plane is drawn in: as the stage tells it (gl3.js, sheetSeen). */
const paneOf = (f) => Math.min(W, H) / (f.x * W);
const wallAt = (shapeWith, hand, tile, own, given = 0) => { const shape = shapeWith(hand), f = frameOf(shape, tile, hand); return wallOf(shape, tile, f, own, given, paneOf(f)); };
/** The hand pushed on by a motion, and brought in as far as it has to be. */
function push(shapeWith, hand, step, tile, now, own) {
  const kappa = shapeWith(null).kappa ?? 0, left = kappa > 0 ? eyeLeft(shapeWith(null), own.camera) : null;
  // (it is told in the picture as that is seen; in the hyperbolic plane the Pattern lies past the rest of the eye's own way)
  hand = moved(hand, left ? mul(mul(PLANES[1].inv(left), step), left) : step, now);
  const wall = wallAt(shapeWith, hand, tile, own);
  return { hand: wall.back ? moved(hand, wall.back, now) : hand, wall };
}
/** A slide of the picture that way, by so much. */
const slid = (kappa, a, s) => {
  if (!kappa) return [1, 0, s * Math.cos(a), 0, 1, s * Math.sin(a), 0, 0, 1];
  const c = Math.cos(s), n = Math.sin(s), T = kappa > 0 ? tx(s) : [c, 0, n, 0, 1, 0, -n, 0, c];
  return mul(mul(rot(a), T), rot(-a));
};

// (One swipe at an ordinary pace, whose run goes 600 px on, had left nothing in the pane: on o, ∗∗, 3333, 532 and 22∞ at the tile, on ooo and 442 among the copies. And on the hyperbolic plane a second strong one had
// left nothing at all, with every copy out. For four hours the pane's middle had to lie on what is open: then ∗442, ∗632, ∗4∗2, 3∗3 and 2∗3 went next to nowhere one way from the flat tile on, for they open with a side of the
// tile there)
test('what lies open stays in sight, however far a hand goes: some of the tile, or of its copies as they come, is near the middle of the pane; and from the flat tile on it goes every way', () => {
  let aside = 0;
  for (const name of ['3333', '*237', '442', '*442', '*632', '3*3', '22i', 'o', '**', '532', 'x']) {
    const shapeWith = openShapeOf(name), bare = shapeWith(null), kappa = bare.kappa ?? 0, now = { ...NOW, goes: bare.goes, basis: bare.basis }, level = name === '22i';
    for (const tile of [1e-9, 0.2, 0.6, 0.95]) for (const a of level ? [0, Math.PI] : [0.3, 3.6]) {
      const own = frameOf(bare, tile), where = `${name} at ${tile.toFixed(2)}, ${a.toFixed(1)}`;
      let hand = null, met = 0;
      for (let i = 0; i < 7; i++) {
        const got = push(shapeWith, hand, slid(kappa, a, 1.7), tile, now, own);
        if (got.wall.back) met++;
        hand = got.hand;
        assert.ok(hand.by.every(Number.isFinite) && (kappa <= 0 || hand.by[8] < Math.cosh(7 + 4)), `${where}: ${i} steps on, its numbers are ${hand.by.map((v) => v.toPrecision(3))}`);
        if (got.wall.back) assert.equal(wallAt(shapeWith, hand, tile, own).back, null, `${where}: ${i} steps on, once brought in it is in`);
      }
      if (tile < 0.5) assert.ok(met > 0, `${where}: seven steps, and it has met no wall`);
      // (a hand that turns back has the picture at once)
      const back = push(shapeWith, hand, slid(kappa, a + Math.PI, kappa ? 0.1 : 0.2), tile, now, own);
      if (kappa >= 0) assert.equal(back.wall.back, null, `${where}: a hand that turns back is held`);
      if (tile > 0.01) continue;
      // at the tile alone some of its border is no farther from the pane's middle than 0.6 of half its shorter side, or all of that lies on it
      const shape = shapeWith(hand), f = frameOf(shape, tile, hand), plane = PLANES[kappa], ring = shape.copies.ring ?? Array.from({ length: shape.flat.uv.length / 2 }, (_, i) => [shape.flat.uv[2 * i], shape.flat.uv[2 * i + 1], 1]);
      const px = (q) => { const c = apply(f.camera, q), [u, v] = kappa > 0 ? plane.flat(c) : [c[0], c[1]]; return Math.hypot(((f.x * u + f.shift[0] - own.shift[0]) * W) / 2, ((f.y * v + f.shift[1] - own.shift[1]) * H) / 2); };
      // (does that middle lie on the tile? By how far its border goes round it)
      const m = [(own.shift[0] - f.shift[0]) / f.x, (own.shift[1] - f.shift[1]) / f.y], T = plane.toOrigin(apply(plane.inv(f.camera), kappa > 0 ? plane.lift(...m) : kappa ? [...m, Math.sqrt(1 - m[0] ** 2 - m[1] ** 2)] : [...m, 1])), ways = ring.map((q) => { const [u, v] = apply(T, q); return Math.atan2(v, u); });
      const round = ways.reduce((sum, w, i) => { const turn = ways[(i + 1) % ways.length] - w; return sum + turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI)); }, 0);
      if (Math.abs(round) > 3) continue;
      aside++;
      const least = Math.min(...ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length]; return Array.from({ length: 24 }, (_, k) => px(plane.unit(p.map((v, c) => v + ((q[c] - v) * k) / 24)))); }));
      assert.ok(least <= 0.6 * (Math.min(W, H) / 2) + 6, `${where}: the nearest of the tile is ${least.toFixed(0)} px from the middle of the pane`);
      assert.ok(least > 60, `${where}: and he may push it aside until then, not ${least.toFixed(0)} px`);
    }
  }
  assert.ok(aside > 14, `${aside} times the tile lay beside the pane's middle`);
});

// (Brought in toward the tile's middle, which on ∗442 and ∗632 lies on a side of it, the picture leapt there by eighteen times the hand's step: 360 px for 20)
test('a hand that pushes against the wall goes on along it, and the picture never goes farther than the hand', () => {
  let seed = 7;
  const lot = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const name of ['*442', '*632', '*532', '3333', '*237', '23i', 'o']) {
    const shapeWith = openShapeOf(name), bare = shapeWith(null), kappa = bare.kappa ?? 0, plane = PLANES[kappa], now = { ...NOW, goes: bare.goes, basis: bare.basis };
    for (const tile of [1e-9, 0.3]) {
      const own = frameOf(bare, tile);
      let met = 0, most = 0;
      for (let k = 0; k < 6; k++) {
        let hand = null, a = 6.283 * lot();
        for (let i = 0; i < 90; i++) {
          a += 0.3 * (lot() - 0.5);
          const was = hand?.by ?? I3, got = push(shapeWith, hand, slid(kappa, a, 0.08), tile, now, own);
          hand = got.hand;
          if (!got.wall.back) continue;
          met++; most = Math.max(most, plane.dist([0, 0, 1], plane.unit(apply(mul(hand.by, plane.inv(was)), [0, 0, 1]))) / 0.08);
        }
      }
      assert.ok(met > (tile < 0.1 ? 20 : 0) && most < 1.5, `${name} at ${tile.toFixed(1)}: ${met} times at the wall, and at the most ${most.toFixed(1)} times as far as the hand`);
    }
  }
});

test('as the copies go in again the picture comes in with them by little at a time, and at the end of the way there is no end to the plane', () => {
  for (const name of ['3333', '442', 'o', '**', '532']) {
    const shapeWith = openShapeOf(name), bare = shapeWith(null), kappa = bare.kappa ?? 0, now = { ...NOW, goes: bare.goes, basis: bare.basis };
    let hand = null, most = 0, was = null;
    for (let i = 0; i < 30; i++) hand = push(shapeWith, hand, slid(kappa, 0.7, 0.2), 0.8, now, frameOf(bare, 0.8)).hand;
    for (let tile = 0.8; tile > 0; tile -= 0.004) {
      const { back } = wallAt(shapeWith, hand, tile, frameOf(bare, tile));
      if (back) hand = moved(hand, back, now);
      const far = PLANES[kappa].dist([0, 0, 1], PLANES[kappa].unit(apply(hand.by, [0, 0, 1])));
      if (was !== null) most = Math.max(most, Math.abs(far - was));
      was = far;
    }
    assert.ok(most < (kappa ? 0.2 : 0.5), `${name}: by ${most.toFixed(3)} at one of two hundred steps`);
    if (!kappa) { let far = null; for (let i = 0; i < 100; i++) { const got = push(shapeWith, far, slid(0, 0.7, 5), 1, now, frameOf(bare, 1)); assert.equal(got.wall.back, null); far = got.hand; } }
  }
});

// (On its way home from among copies that are in by now the picture is beyond the wall: a wheel that came then took it there at a stroke, 300 px. And a frieze's tile stands higher in the pane than its strip's own line:
// the wall had moved the strip down, and the Pattern, which goes along that line alone, had not gone with it)
test('a hand that takes hold beyond the wall has the picture where it is, and takes it no farther; and a frieze is brought in along its strip alone', () => {
  const shapeWith = openShapeOf('3333'), bare = shapeWith(null), now = { ...NOW, goes: bare.goes }, own = frameOf(bare, 1e-9), wallFor = (hand, given) => wallAt(shapeWith, hand, 1e-9, own, given);
  const hand = moved(null, slid(1, 0.7, 5), now), { over } = wallFor(hand);
  assert.ok(over > 1, `it stands ${over} beyond`);
  assert.equal(wallFor(hand, over).back, null);
  assert.equal(wallFor(moved(hand, slid(1, 0.7 + Math.PI, 0.3), now), over).back, null, 'nearer');
  const on = moved(hand, slid(1, 0.7, 0.3), now), { back } = wallFor(on, over);
  assert.ok(Math.abs(PLANES[1].dist([0, 0, 1], apply(back, [0, 0, 1])) - 0.3) < 0.02, 'and what goes farther is taken back');
  const strip = openShapeOf('22i'), flat = strip(null), far = moved(null, slid(0, 0, 9), { ...NOW, goes: flat.goes }), wall = wallAt(strip, far, 1e-9, frameOf(flat, 1e-9));
  assert.ok(wall.back[2] < -3 && wall.back[5] === 0, `the frieze is brought in by ${wall.back[2]}, ${wall.back[5]}`);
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
