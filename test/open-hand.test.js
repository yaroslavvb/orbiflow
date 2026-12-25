// open-hand.test.js — what a hand has done with a surface that lies open (src/open-hand.js): how its motions add up, how it is taken back, and how the picture lay a part of a step ago. All of it on the plane, the
// globe and the hyperbolic plane.
import test from 'node:test';
import assert from 'node:assert/strict';
import { between, carried, farOf, goneBefore, isNone, lessOf, moved, wayOf } from '../src/open-hand.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';
import { rot } from '../src/hyp.js';

const KAPPAS = [1, 0, -1], NAMED = { 1: 'the hyperbolic plane', 0: 'the plane', '-1': 'the globe' };
/** The place that lies d from the middle, in the direction a. */
const placeAt = (kappa, d, a) => (kappa ? [(kappa > 0 ? Math.sinh(d) : Math.sin(d)) * Math.cos(a), (kappa > 0 ? Math.sinh(d) : Math.sin(d)) * Math.sin(a), kappa > 0 ? Math.cosh(d) : Math.cos(d)] : [d * Math.cos(a), d * Math.sin(a), 1]);
/** The slide that carries the middle there. */
const slide = (kappa, d, a) => { const plane = PLANES[kappa]; return plane.inv(plane.toOrigin(placeAt(kappa, d, a))); };
/** A slide, a turn about the middle, both, a turn about another place, and nearly half a turn of all of it. */
const motions = (kappa) => { const S = slide(kappa, 0.9, 0.7), T = rot(0.6); return { 'a slide': S, 'a turn': T, 'both': mul(S, T), 'a turn about another place': mul(S, mul(T, PLANES[kappa].inv(S))), 'nearly half a turn': mul(S, rot(3.1)) }; };
const same = (a, b, says, e = 1e-9) => { assert.equal(a.length, b.length, says); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= e * (1 + Math.abs(b[i])), `${says}: ${a.map((x) => +x.toFixed(6))}, and not ${b.map((x) => +x.toFixed(6))}`)); };
/** How the Pattern stood before a hand. */
const stood = (kappa, more = {}) => ({ zoom: 1.3, off: kappa > 0 ? [0.1, -0.2] : [0, 0], view: slide(kappa, 0.4, 2), root: 2, perm: [1, 2, 0], goes: mul(slide(kappa, 0.3, -1), rot(0.2)), ...more });
/** Every motion of each of the three, by its name. */
const each = (what) => { for (const kappa of KAPPAS) for (const [name, M] of Object.entries(motions(kappa))) what(kappa, M, `${NAMED[kappa]}, ${name}`); };

test('what a hand does adds up, and how the Pattern stood is kept as it was at its first touch', () => {
  each((kappa, M, says) => {
    const now = stood(kappa), had = structuredClone(now), first = moved(null, M, now), S = slide(kappa, 0.5, 1.9), later = moved(first, S, stood(kappa, { zoom: 9, off: [3, 3], view: I3, root: 7, perm: null, goes: I3 }));
    same(first.by, M, says); same(later.by, mul(S, M), `${says}, and a step more`);
    for (const hand of [first, later]) { const { by, ...before } = hand; assert.deepEqual(before, had, says); }
    // (neither record is written into: the shutter has the one of the picture before, gl3.js)
    assert.deepEqual(now, had); same(first.by, M, says);
  });
});

test('where the Pattern goes by itself, what the hand did stays on the tile, and the Pattern has it too', () => {
  // (only a chart of the hyperbolic plane has a rule of its own for how the Pattern stands in it)
  each((kappa, M, says) => {
    if (!(kappa > 0)) return;
    const hand = moved(null, slide(kappa, 0.8, 2.2), stood(kappa)), after = carried(hand, M), { inv } = PLANES[kappa], onTile = (h) => mul(inv(h.goes), mul(h.by, h.goes));
    assert.deepEqual([after.zoom, after.off, after.root, after.perm], [hand.zoom, hand.off, hand.root, hand.perm], says);
    same(onTile(after), onTile(hand), `${says}: on the tile`); same(mul(after.by, after.view), mul(M, mul(hand.by, hand.view)), `${says}: the Pattern`);
  });
});

test('where the Pattern goes as it stood before the hand, what lies slid stays where it is, and the way back leads there', () => {
  each((kappa, M, says) => {
    if (!(kappa > 0)) return;
    const hand = moved(null, slide(kappa, 0.8, 2.2), stood(kappa)), after = goneBefore(hand, M);
    same(mul(after.by, after.goes), mul(hand.by, hand.goes), `${says}: the open tile`); same(mul(after.by, after.view), mul(hand.by, hand.view), `${says}: the Pattern`);
    same(after.view, mul(M, hand.view), `${says}: before the hand`); assert.deepEqual([after.zoom, after.off, after.root, after.perm], [hand.zoom, hand.off, hand.root, hand.perm], says);
  });
});

test('it has come to nothing where the picture, its size and its middle are as they were, and only there', () => {
  assert.equal(isNone(null, { zoom: 3, off: [1, 1] }), true);
  each((kappa, M, says) => {
    const was = stood(kappa), hand = moved(null, M, was), back = moved(hand, PLANES[kappa].inv(M), was);
    assert.equal(isNone(hand, was), false, says); assert.equal(isNone(back, was), true, `${says}, and back`);
    for (const now of [{ ...was, zoom: 1.31 }, { ...was, off: [was.off[0] + 0.01, was.off[1]] }, { ...was, off: [was.off[0], was.off[1] - 0.01] }]) assert.equal(isNone(back, now), false, says);
  });
});

test('how far it has gone is the way of the picture’s middle', () => {
  for (const kappa of KAPPAS) {
    assert.equal(farOf(null, kappa), 0);
    for (const d of [0, 0.2, 1.4]) for (const T of [I3, rot(2)]) assert.ok(Math.abs(farOf({ by: mul(slide(kappa, d, 0.7), T) }, kappa) - d) < 1e-9, `${NAMED[kappa]}, ${d} away`);
  }
});

test('its way back is as long as it has gone, and as it was turned', () => {
  // (a rosette is only turned about its point. Half a turn of it came back in the time of a hand's width, until Fri 25 Dec 2026)
  for (const kappa of KAPPAS) {
    const way = (M) => wayOf({ by: M }, kappa);
    assert.ok(way(I3) < 1e-9 && Math.abs(way(rot(3)) - 3) < 1e-6 && Math.abs(way(rot(-0.4)) - 0.4) < 1e-6 && Math.abs(way(slide(kappa, 1.4, 0.7)) - 1.4) < 1e-6, `${NAMED[kappa]}: ${[I3, rot(3), rot(-0.4), slide(kappa, 1.4, 0.7)].map(way)}`);
    assert.ok(way(mul(slide(kappa, 0.5, 1), rot(1))) > 1 - 1e-9, NAMED[kappa]);
  }
});

/** Sizes that do not come back to 1 when they are multiplied by their own inverse. */
const ROUNDS = Array.from({ length: 150 }, (_, i) => (i + 11) / 10).filter((z) => z * (1 / z) !== 1);
test('taken back, it goes evenly along one way from where it is to nothing', () => {
  assert.ok(ROUNDS.length > 3, `${ROUNDS}`);
  each((kappa, M, says) => {
    const was = stood(kappa), hand = moved(null, M, was), now = { zoom: 2.6, off: kappa > 0 ? [0.7, 0.4] : [0, 0] }, less = lessOf(hand, kappa, now), at = (s) => less(s);
    same(at(0).by, M, `${says}: at the start`); same(at(1).by, I3, `${says}: at the end`);
    assert.ok(isNone({ ...hand, by: at(1).by }, at(1)), `${says}: at the end nothing is left`);
    assert.deepEqual([at(0).zoom, at(0).off, at(1).zoom, at(1).off], [now.zoom, now.off, was.zoom, was.off], `${says}: to the last digit`);
    // (1.9 times 1/1.9 is less than 1 by a hair, and a size of 1 less a hair is no size of 1 to the half-plane: page-camera.js, zoomPattern)
    for (const zoom of ROUNDS) assert.equal(lessOf({ ...hand, zoom: 1 }, kappa, { ...now, zoom })(1).zoom, 1, `${says}: home from ${zoom} times`);
    // (a step of the way is the same motion wherever on it: a fifth and then two of them are three)
    // (on the plane that is so where it was not brought nearer besides)
    const even = kappa ? less : lessOf(hand, kappa, { ...now, zoom: was.zoom });
    same(mul(even(0.8).by, even(0.6).by), even(0.4).by, `${says}: on the way`, 1e-7);
    for (const [from, to] of [[0, 0.3], [0.3, 0.45], [0.45, 1], [0, 1]]) same(mul(less(to, from).step, at(from).by), at(to).by, `${says}: the step from ${from} to ${to}`, 1e-7);
    for (const s of [0.2, 0.5, 0.9]) assert.ok(Math.abs(Math.log(at(s).zoom / now.zoom) - s * Math.log(was.zoom / now.zoom)) < 1e-9, `${says}: its size at ${s}`);
  });
});

/** The px of the picture's radius at zoom 1 where the place stands that has the coordinate c of the chart. */
const seen = ({ zoom, off }, c) => off.map((v, i) => v + zoom * c[i]);

test('the place about which the picture was brought nearer, or farther, stands still on the way back; a middle that was only moved goes back evenly', () => {
  for (const [was, now] of [[1, 2.4], [3, 0.8]]) for (const at of [[0.5, -0.3], [-0.9, 0.2], [0, 0]]) {
    // (a zoom about `at`: disc.js, setZoomAbout)
    const before = stood(1, { zoom: was }), f = now / was, off = before.off.map((v, i) => at[i] + f * (v - at[i])), c = at.map((v, i) => (v - before.off[i]) / was), less = lessOf(moved(null, I3, before), 1, { zoom: now, off });
    for (let s = 0; s <= 1; s += 0.125) same(seen(less(s), c), at, `from ${now} to ${was} about ${at}, at ${s}`);
  }
  const less = lessOf(moved(null, I3, stood(1)), 1, { zoom: 1.3, off: [0.5, 0.6] });
  for (const s of [0, 0.25, 0.5, 1]) same(less(s).off, [0.5 - 0.4 * s, 0.6 - 0.8 * s], `at ${s}`);
  // (on the plane the middle stays, and the pattern has been slid: its place c went to where `at` is now)
  for (const [was, now] of [[1, 2.4], [3, 0.8]]) for (const at of [[0.5, -0.3], [-0.9, 0.2]]) {
    const T = at.map((v) => v / now - v / was), less = lessOf(moved(null, [1, 0, T[0], 0, 1, T[1], 0, 0, 1], stood(0, { zoom: was })), 0, { zoom: now, off: [0, 0] });
    for (let s = 0; s <= 1; s += 0.125) { const { by, zoom } = less(s); same([2, 5].map((i, k) => zoom * (at[k] / was + by[i])), at, `on the plane, from ${now} to ${was} about ${at}, at ${s}`); }
  }
});

test('how the picture lay a part of a step ago: as now, as in the picture before, and a step farther back by the same step', () => {
  each((kappa, M, says) => {
    const plane = PLANES[kappa], before = stood(kappa), a = moved(null, slide(kappa, 0.6, 2.5), before), b = moved(a, M, before), off = kappa > 0 ? [[0.3, 0.1], [0.5, -0.3]] : [[0, 0], [0, 0]];
    const was = { hand: a, zoom: 1.6, off: off[0] }, now = { hand: b, zoom: 2, off: off[1] }, lay = between(was, now, kappa);
    for (const [x, want] of [[0, now], [1, was]]) { const { hand, zoom, off: mid } = lay(x); same(hand.by, want.hand.by, `${says}, ${x} ago`, 1e-7); same([zoom, ...mid], [want.zoom, ...want.off], `${says}, ${x} ago`); assert.deepEqual([hand.zoom, hand.off, hand.goes], [before.zoom, before.off, before.goes], says); }
    const back = plane.inv(M);
    same(lay(2).hand.by, mul(back, a.by), `${says}, two ago`, 1e-7); same([lay(2).zoom], [1.6 * 1.6 / 2], says);
    // (the half of a step twice is the step; and so it is beyond the picture before)
    for (const x of [0, 1]) { const half = mul(lay(x + 0.5).hand.by, plane.inv(lay(x).hand.by)); same(mul(half, half), back, `${says}, half a step from ${x}`, 1e-6); }
    // the place that the zoom was about stood still, as far back as the shutter is open
    const c = [0, 1].map((i) => (now.off[i] - was.off[i]) / (was.zoom - now.zoom)), at = seen(now, c);
    for (const x of [0.3, 1, 1.7]) same(seen(lay(x), c), at, `${says}: what stood still, ${x} ago`);
  });
});

test('the first step of a hand is a step like any other, and where its part is dropped the picture stands', () => {
  // (it is dropped where the picture is home, and where the way sets out from the end as the Pattern stands there: one picture was smeared along 260 px for that)
  for (const kappa of KAPPAS) {
    const M = slide(kappa, 0.2, 1), before = stood(kappa), hand = moved(null, M, before), none = { hand: null, zoom: before.zoom, off: before.off }, on = { ...none, hand };
    const lay = between(none, on, kappa);
    same(lay(1).hand.by, I3, NAMED[kappa]); same(lay(2).hand.by, PLANES[kappa].inv(M), NAMED[kappa]); assert.deepEqual(lay(1).hand.goes, before.goes);
    assert.equal(between(on, none, kappa), null, NAMED[kappa]);
  }
});

test('where no hand has moved it since there is nothing to expose', () => {
  each((kappa, M, says) => {
    const before = stood(kappa), hand = moved(null, M, before), at = { zoom: 1.7, off: before.off };
    assert.equal(between({ hand: null, ...at }, { hand: null, ...at }, kappa), null, says);
    assert.equal(between({ hand, ...at }, { hand: moved(hand, I3, before), ...at }, kappa), null, says);
    // (the slider of the view's card, or an address, brings it nearer with no hand on the picture: until Fri 25 Dec 2026 the stage threw there, and drew no picture)
    assert.equal(between({ hand: null, ...at }, { hand: null, ...at, zoom: 2.2 }, kappa), null, says);
  });
});

test('a step as small as that of a slow hand has its way still', () => {
  for (const kappa of KAPPAS) for (const d of [1e-6, 4e-5, 1e-3]) {
    const plane = PLANES[kappa], before = stood(kappa), a = moved(null, slide(kappa, 0.6, 2.5), before), b = moved(a, slide(kappa, d, 0.3), before), off = [0, 0], lay = between({ hand: a, zoom: 1, off }, { hand: b, zoom: 1, off }, kappa);
    // (of the place that is in the middle now)
    const p = apply(plane.inv(b.by), [0, 0, 1]);
    for (const x of [0.5, 1, 2]) assert.ok(Math.abs(plane.dist(plane.unit(apply(lay(x).hand.by, p)), [0, 0, 1]) / (x * d) - 1) < 1e-3, `${NAMED[kappa]}: ${x} steps of ${d}`);
  }
});
