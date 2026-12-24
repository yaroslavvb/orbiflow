// pop-rule.test.js: what the meter calls a pop. A picture that steps out of its own motion, and nothing that a motion adds up to
// between two looks (his ask of Wed 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and pops").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';
import { explainedByMotion, outOfMotion } from '../src/fidelity-math.js';

const PICTURE_MS = 1000 / 60;

/** 32 by 32 px, the pixel at x, y as light as `light(i, x, y)` says. */
function pane(light) {
  const bytes = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 1024; i++) { const v = light(i, i % 32, i >> 5); bytes.set([v, v, v, 255], i * 4); }
  return bytes;
}
/** `lit` of the pixels light, spread over the whole picture: a print that covers more of its ground or less. */
const picture = (lit, ground, by = 1) => pane((i) => by * ((i * 613) % 1024 < lit ? 200 : ground));

/**
 * A motion of `n` pictures, looked at in runs of three every eleven (or as `looked` says): `lit(i)` is what picture i shows (or `draw(i)`
 * its pixels). -> the meter's report half a second later, each pop with the picture it was found at.
 */
function motion(n, lit, { looked = (i) => i % 11 < 3, meta = () => ({ moving: true, stepPx: 20 }), ground = 20, draw = (i) => picture(lit(i), ground) } = {}) {
  let now = 1000;
  const meter = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < n; i++, now += PICTURE_MS) {
    if (looked(i)) meter.sampleCanvasPixels(draw(i), 32, 32, { source: 'a print', renderPath: 'chain-gl', t: now, picture: i + 1, ...meta(i) });
  }
  now += 500;
  const got = meter.get();
  return { pops: got.pops, at: got.events.map((e) => Math.round((e.t - 1000) / PICTURE_MS)), events: got.events };
}

// 200 of 1,024 lit, and eight more with each picture: over nine pictures a third as much again, which was a pop of thickness at every run.
const steady = (i) => 200 + 8 * (i % 66);

test('what a motion adds up to between two looks is no pop', () => {
  assert.equal(motion(60, steady).pops, 0);
  // as little where it goes faster and slower, to and fro, or is looked at in every picture
  assert.equal(motion(60, (i) => 400 + Math.round(120 * Math.sin(i / 9))).pops, 0);
  // (from 60 pictures in a hundred on, the meter takes what is lit for the ground: that is no step of the picture either)
  assert.equal(motion(60, steady, { looked: () => true }).pops, 0);
});

test('one picture that steps out of its motion is a pop, once, wherever among the looks it comes', () => {
  // in a run of looks, before one, and at each place between two runs
  for (let s = 22; s < 33; s++) {
    const { pops, at, events } = motion(60, (i) => steady(i) + (i >= s ? 300 : 0));
    const first = s % 11 < 3 ? s : 33;
    assert.deepEqual([s, pops, at], [s, 1, [first]]);
    assert.equal(Math.round(events[0].dtMs / PICTURE_MS), s % 11 === 0 || first === 33 ? 9 : 1, 'the pictures from the look before it');
  }
});

test('a picture that is another one for one picture alone is one pop', () => {
  const { pops, at } = motion(60, (i) => steady(i) + (i === 23 ? 300 : 0));
  assert.deepEqual([pops, at], [1, [23]]);
});

test('a picture that comes back two or three pictures on has stepped, and one that flickers steps as long as it does', () => {
  const lit = (on) => motion(64, (i) => steady(i) + (i >= 30 && i < 60 && on(i - 30) ? 300 : 0), { looked: () => true }).at;
  assert.deepEqual([1, 2, 3, 4].map((n) => lit((q) => q < n)), [[30], [30], [30, 33], [30, 34]]);
  assert.deepEqual(lit((q) => q % 6 < 3), [30, 33, 36, 39, 42, 45, 48, 51, 54, 57]);
  assert.deepEqual(lit((q) => q % 4 < 2), [30, 36, 42, 48, 54, 60]);
});

test('a picture that is lit by its pace, under a hand that goes now faster and now slower, is no flicker', () => {
  for (const seed of [7919, 15838, 31676]) {
    let r = seed; const pace = Array.from({ length: 64 }, () => { r = (r * 1103515245 + 12345) % 2147483648; const u = r / 2147483648; return u < 0.08 ? 0 : 4 + 36 * u; });
    assert.equal(motion(64, (i) => 200 + 6 * i + 12 * pace[i], { looked: () => true, meta: (i) => ({ moving: true, stepPx: pace[i] }) }).pops, 0);
  }
});

test('a print that moves faster, or shows more, from one picture on does not step: the pictures after it say so', () => {
  const quicker = (i) => 200 + (i < 23 ? 0 : 60 * (i - 22));
  assert.equal(motion(36, quicker, { looked: (i) => i >= 20 }).pops, 0);
  assert.equal(motion(36, (i) => quicker(Math.min(i, 23)), { looked: (i) => i >= 20 }).pops, 1, 'where it is one picture that did, and no more after it');
});

test('a motion that nobody measures, by a slider or by itself, is judged by pictures that come one after the other', () => {
  for (const meta of [() => ({ moving: true, sliding: true, stepPx: 0 }), () => ({ moving: true, alive: true, stepPx: 0 })]) {
    const step = (i) => (i >= 33 ? 460 : 200);
    assert.equal(motion(45, step, { looked: (i) => i === 22 || i === 33, meta }).pops, 0, 'two looks eleven pictures apart, and nothing beside them');
    assert.deepEqual(motion(45, step, { looked: (i) => i >= 30, meta }).at, [33]);
    assert.deepEqual(motion(45, step, { meta }).at, [33], 'in runs, the runs tell how much it moves');
  }
});

test('a picture that runs empty by its motion has not gone blank, and one that goes blank has', () => {
  const zoom = { looked: (i) => i % 28 < 8, meta: () => ({ moving: true, zooming: true, stepPx: 90 }), ground: 0 };
  assert.equal(motion(60, (i) => Math.max(0, 420 - 14 * i), zoom).pops, 0);
  assert.deepEqual(motion(60, (i) => (i >= 20 ? 0 : 420), { looked: () => true, ground: 0 }).events.map((e) => e.kind), ['blank-pop']);
});

test('a picture a tenth lighter than the one before it steps, at rest and in motion, and one that grows as light by and by does not', () => {
  const as = (by, stepPx) => motion(60, null, { looked: (i) => i >= 20, meta: () => ({ moving: stepPx > 0, stepPx }), draw: (i) => picture(300 + (stepPx ? i : 0), 20, by(i)) });
  for (const stepPx of [0, 10, 60]) {
    const { pops, at, events } = as((i) => (i >= 33 ? 1.1 : 1), stepPx);
    assert.deepEqual([stepPx, pops, at, events[0]?.kind], [stepPx, 1, [33], 'luma-pop']);
    assert.equal(as((i) => 1 + 0.1 * Math.min(1, Math.max(0, (i - 30) / 12)), stepPx).pops, 0);
  }
});

test('the brightest pixels at a rim jump as the figures pass over them: a pop is what the next picture holds', () => {
  // a disc, and at its right edge six pixels as light as `edge`
  const disc = (edge) => pane((_, x, y) => { const q = Math.hypot(x - 15.5, y - 15.5) / 14.4; return q > 1 ? 10 : x === 29 && Math.abs(y - 15.5) < 3 ? edge : 60; });
  const rim = (at, stepPx) => motion(40, null, {
    looked: () => true, draw: (i) => disc(at(i) ? 200 : 90), meta: () => ({ moving: true, stepPx, isHyperbolicDisc: true, discMask: [0.45, 0.45, 2, 0.5] }),
  });
  assert.equal(rim((i) => i === 20 || i === 29, 30).pops, 0);
  assert.deepEqual(rim((i) => i >= 20, 30).events.map((e) => [e.kind, Math.round((e.t - 1000) / PICTURE_MS)]), [['rim-intensity-pop', 20]]);
  assert.ok(rim((i) => i === 20, 2).pops > 0, 'at two px a picture no figure has passed');
});

test('where three pictures are all there is to go by, the further they went the less they say of a step', () => {
  const three = (stepPx) => motion(30, (i) => [200, 250, 260][i - 10], { looked: (i) => i >= 10 && i < 13, meta: () => ({ moving: true, stepPx }) }).pops;
  assert.deepEqual([three(10), three(400)], [1, 0]);
});

test('a pair of looks that stands alone in a motion says less of the light than one with its neighbours', () => {
  const pair = (by, looked) => motion(40, null, { looked, meta: () => ({ moving: true, stepPx: 60 }), draw: (i) => picture(300, 20, i >= 21 ? by : 1) }).pops;
  const alone = (i) => i === 20 || i === 21, among = (i) => i >= 16;
  assert.deepEqual([pair(1.12, alone), pair(1.12, among), pair(1.25, alone)], [0, 1, 1]);
});

test('a picture reads lighter by its blur, as a hand sets out, and less light as it stops: that is no pop, and what goes the other way is one', () => {
  // (the light of a blurred picture is the same, but not the mean of the values it is stored in: a third more, of thin lines)
  const hand = (pace, by) => motion(60, null, { looked: (i) => i >= 14, draw: (i) => picture(300, 0, by(i)), meta: (i) => ({ moving: pace(i) > 0, stepPx: pace(i) }) }).at;
  const from = (n, there, before = 0) => (i) => (i >= n ? there : before);
  assert.deepEqual(hand(from(30, 60), from(30, 1.25, 1)), [], 'it sets out');
  assert.deepEqual(hand(from(30, 0, 60), from(30, 1, 1.25)), [], 'and stops');
  assert.deepEqual(hand(from(30, 60), from(30, 0.8, 1)), [30], 'it sets out, and is darker');
  assert.deepEqual(hand(from(30, 0, 60), from(30, 1.25, 1)), [30], 'it stops, and is lighter');
  assert.deepEqual(hand(() => 60, from(30, 1.25, 1)), [30], 'at one pace');
  assert.deepEqual(hand(from(30, 1), from(30, 1.25, 1)), [30], 'a hand that hardly moves makes no blur');
});

test('the hand\'s first picture of the Clocks is held against the last look at them, half a second ago at most', () => {
  // they go on by themselves as they stand, and are lighter from the first moving picture on: the pane's shutter came on
  const first = (from, by) => motion(80, null, { looked: (i) => i < 3 || i >= from, draw: (i) => picture(300 + i, 20, i >= from ? by : 1),
    meta: (i) => ({ source: 'clocks', moving: i >= from, stepPx: i >= from ? 20 : 0, renderPath: i >= from ? '2d-blur' : '2d' }) }).at;
  assert.deepEqual([first(22, 1.3), first(22, 1), first(60, 1.3)], [[22], [], []]);
});

test('a look at a view that is still being made is no measure of a picture later on, but it is of the next one', () => {
  for (const [picture2, pops] of [[2, 1], [9, 0]]) {
    let now = 1000;
    const meter = createFidelityTracker({ nowFn: () => now }), look = (lit, n) => meter.sampleCanvasPixels(picture(lit, 20), 32, 32, { source: 'a print', t: now, picture: n });
    meter.suppress(40);
    look(40, 1); now += 50; look(300, picture2); now += 17; look(300, picture2 + 1); now += 500;
    assert.equal(meter.get().pops, pops);
  }
});

test('a look at a whole pane and one at the disc in it measure two things, and are not held against each other', () => {
  // the disc covers a fifth of its pane, and the same picture is looked at with its rim known and without
  const disc = pane((i, x, y) => (Math.hypot(x - 15.5, y - 15.5) < 8 ? ((i * 613) % 1024 < 500 ? 200 : 20) : 20)), at = { isHyperbolicDisc: true, discMask: [0.25, 0.25, 2, 0.5] };
  const pops = (first) => motion(12, null, { looked: () => true, draw: () => disc, meta: (i) => ({ moving: i > 0, stepPx: i > 0 ? 20 : 0, ...(i > 0 ? at : first) }) }).pops;
  assert.deepEqual([pops(at), pops({})], [0, 0]);
});

/** Looks as the meter keeps them: `v` measured in pictures that each went `px`. */
const looks = (values, more = () => ({})) => values.map((v, i) => ({ v, t: 1000 + i * PICTURE_MS, ms: PICTURE_MS, pictures: 1, px: 20, moved: true, known: false, self: false, ...more(i) }));

test('the motion round a pair of looks says how much of its change is motion', () => {
  // 1 a picture on both sides, and 30 between the two
  const row = looks([0, 1, 2, 3, 33, 34, 35, 36]);
  assert.equal(explainedByMotion(row, 4, 'v'), 1);
  // a pair that is nine pictures long, or went nine times as far, is given nine times as much
  assert.equal(explainedByMotion(looks([0, 1, 2, 3, 33, 34, 35, 36], (i) => (i === 4 ? { pictures: 9, px: 180, ms: 150 } : {})), 4, 'v'), 9);
  // the step's own way back is no motion; what the pictures beside it do again and again is
  assert.equal(explainedByMotion(looks([0, 0, 0, 0, 30, 0, 0, 0]), 4, 'v'), 0);
  assert.equal(explainedByMotion(looks([0, 10, 20, 30, 40, 50, 60, 70]), 4, 'v'), 10);
  // looks from before the hand moved say nothing of the motion, and where there are no others nobody knows it
  assert.equal(explainedByMotion(looks([0, 0, 0, 0, 30], (i) => (i < 4 ? { px: 0, moved: false } : {})), 4, 'v'), null);
  // two measures that go together
  const both = looks([0, 0, 0, 0, 0, 0]).map((l, i) => ({ ...l, x: 3 * i, y: 4 * i }));
  assert.equal(explainedByMotion(both, 3, 'x', 'y'), 5);
});

test('a step is what stands out of the changes on both sides of it', () => {
  const out = (values, i, more) => { const v = outOfMotion(looks(values, more), i, 2.5, 'v'); return v === null ? null : +v.toFixed(6); };
  // 2 a picture on both sides, and 30 between the two; and at rest
  assert.equal(out([0, 2, 4, 6, 36, 38, 40, 42], 4), 28);
  assert.equal(out([5, 5, 5, 5, 35, 35, 35, 35], 4), 30);
  // a motion that sets out, that stops, that grows faster, and a step that takes two pictures
  assert.equal(out([0, 0, 0, 0, 10, 20, 30, 40], 4), 0);
  assert.equal(out([0, 10, 20, 30, 40, 40, 40, 40], 4), 0);
  assert.equal(out([0, 1, 3, 6, 10, 15, 21, 28], 4), 0);
  assert.equal(out([0, 0, 0, 0, 15, 30, 30, 30], 4), 0);
  // a picture alone is told once, where it comes, and one that comes again and again at its first
  assert.deepEqual([4, 5].map((i) => out([0, 0, 0, 0, 30, 0, 0, 0], i)), [30, 30]);
  assert.deepEqual([3, 4, 5, 6].map((i) => out([0, 0, 0, 30, 0, 30, 0, 30], i)), [30, 0, 0, 0]);
  // what neighbours lie off each other by counts for so much more
  assert.equal(out([0, 4, 6, 10, 42, 44, 48, 50], 4), 28 - 2.5 * 2);
  // three times as fast, three times as much
  assert.equal(out([0, 2, 4, 6, 12, 14, 16, 18], 4, (i) => (i === 4 ? { px: 60 } : {})), 0);
  // two looks alone, or two that are nine pictures apart, say nothing of it
  assert.equal(out([0, 30], 1), null);
  assert.equal(out([0, 2, 4, 6, 36, 38, 40, 42], 4, (i) => (i === 4 ? { pictures: 9 } : {})), null);
});
