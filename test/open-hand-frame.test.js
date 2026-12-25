// open-hand-frame.test.js — the picture of an open tile and its copies with a hand on it (printed-unfold.js, printFrame; open-unfold.js, openShape; torus-unfold.js; mirror-cylinder.js). At the end of the way it is
// the Pattern itself as disc.js has it, on the way it is the picture that would have been there, moved as the hand has gone, and it is the same copy of the tile all the while.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternOf, apart } from './_open-hand-helpers.js';
import { CELL } from './_open-helpers.js';
import { makeModel, parseSignature, rootAt, settle, shift, ROOT_NEAR } from '../src/model.js';
import { between, farOf, moved } from '../src/open-hand.js';
import { backTo, farthest, printFrame, printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { torusSheet } from '../src/torus-unfold.js';
import { torusCell } from '../src/torus-print.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';
import { poincareOf, poleOf, seenAt } from '../src/disc-pole.js';
import { rot } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';

/** Surfaces of every kind that opens, in the chart that they open into: the two discs, the globe, the plane, a strip, a rosette that is turned about its point and one that slides, and the two that roll out. */
const SURFACES = [['3333', 'disc'], ['oo', 'disc'], ['*237', 'klein'], ['532', 'globe'], ['442', 'plane'], ['22i', 'plane'], ['*4.', 'plane'], ['.', 'plane'], ['o', 'plane'], ['**', 'plane']];
const KAPPA = { H: 1, E: 0, S: -1 }, size = [1000, 800], [W, H] = size, openW = 745, R = 0.47 * Math.min(openW, H), foot = 0.08;

let seed = 11;
const lot = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + ((b - a) * seed) / 2147483648; };
const slide = (kappa, d, a) => { const s = kappa > 0 ? Math.sinh(d) : kappa ? Math.sin(d) : d, plane = PLANES[kappa]; return plane.inv(plane.toOrigin([s * Math.cos(a), s * Math.sin(a), kappa > 0 ? Math.cosh(d) : kappa ? Math.cos(d) : 1])); };
/** A motion by lot that a hand can make of that surface: a strip goes along itself, and most rosettes turn about their point. */
const byLot = (m, far = 1) => (m.st.frieze ? slide(0, lot(-far, far), 0) : m.st.rosette && m.st.rosette !== '.' ? rot(lot(-3, 3)) : mul(slide(KAPPA[m.kind], lot(0, far), lot(0, 6)), rot(lot(-2, 2))));
/** The picture goes by M; the page then stands on a nearer tile where its own has gone far (page-camera.js, standing). */
function goes(m, M) { if (m.kind === 'H') { shift(m, M); if (rootAt(m)[2] >= ROOT_NEAR) settle(m); } else m.st.view = mul(M, m.st.view); }
const shapeIn = (m, { pole = 1, same = true, hand = null } = {}) => { if (m.st.key === 'o') return torusSheet(m, torusCell(m, 'pebbles'), hand); if (m.st.key === '**') return printedUnfold(m, CELL, hand); whole(makeOpen(m, pole)); return openShape(m, printedUnfold(m, CELL), same, pole, hand); };
/** That surface as he has it, and as it stands when a hand has gone by M over it. The part of the hand is told as page-open-hand.js tells it. */
function under(sig, chart, { M, was, now, same = true }) {
  const m = makeModel(parseSignature(sig)), pole = poleOf(chart);
  goes(m, byLot(m, 0.7));
  const before = shapeIn(m, { pole, same }), stood = { ...was, view: m.st.view.slice(), root: m.st.root, goes: before.goes, basis: before.basis }, hand = moved(null, M ?? byLot(m), stood), says = `${sig} in ${chart}`;
  const from = { shape: before, ...was };
  goes(m, hand.by);
  return { m, pole, hand, before, says, from, to: { shape: shapeIn(m, { pole, same, hand }), ...now, hand } };
}
const frameOf = (what, tile, t = 0) => printFrame({ cellScale: what.cellScale ?? 1, t, tile, foot, ...what }, W, H, openW);
/** Where a place of the tile's plane stands in a frame, px of the pane. */
const at = (f, p) => { const q = apply(f.camera, p), [x, y] = f.kappa > 0 ? seenAt(q, f.pole) : q; return [(W * (1 + x * f.x + f.shift[0])) / 2, (H * (1 - y * f.y - f.shift[1])) / 2]; };
/** Some places of the tile about its middle. */
const PLACES = [[0, 0], [0.3, 0.1], [-0.2, 0.35], [0.15, -0.4]], placesOf = (m) => PLACES.map(([a, b]) => (m.kind === 'H' ? [a, b, Math.hypot(1, a, b)] : m.kind === 'S' ? PLANES[-1].unit([a, b, 2]) : [a, b, 1]));
/** The measures of a flat surface in its pane, as the page sets them. */
const fitted = (disc) => ({ whole: disc.whole, cover: disc.cover, cellScale: disc.cellScale });
const MIDDLED = { H: true, S: false, E: false };
/** How near he has it and where its middle is, by lot: on the globe and on a pattern of the plane that stays in its pane's. */
const placed = (sig, kind) => ({ zoom: lot(0.7, 3), off: MIDDLED[kind] || /\.$/.test(sig) ? [lot(-0.6, 0.6), lot(-0.6, 0.6)] : [0, 0] });

test('at the end it is the Pattern itself, wherever a hand has slid and turned it, brought it nearer and put its middle', () => {
  for (const [sig, chart] of SURFACES) for (let k = 0; k < 4; k++) {
    const { kind } = makeModel(parseSignature(sig)), { m, hand, before, says, from, to } = under(sig, chart, { was: placed(sig, kind), now: placed(sig, kind) });
    for (const [what, shape, by] of [[from, before, I3], [to, to.shape, hand.by]]) {
      const disc = patternOf(m, { size, openW, chart, ...what }), f = frameOf({ ...what, ...fitted(disc) }, 1);
      for (const p of placesOf(m)) {
        // (the place of the tile as it lies in the pattern before the hand, and what that has done with it)
        const q = apply(mul(by, before.goes), p), there = disc.toScreen(q);
        if (!there) continue;
        const px = at(f, p);
        assert.ok(apart(px, there) < 1e-6 * (1 + Math.hypot(...there)), `${says}${what === to ? ', under a hand' : ''}: a place stands at ${px.map((v) => v.toFixed(2))}, and the Pattern has it at ${there.map((v) => v.toFixed(2))}`);
        assert.ok(shape.view.every((v, i) => Number.isFinite(v)), says);
      }
    }
  }
});

test('on the whole way it is the picture without the hand, moved as that has gone: about the same px of the pane, wherever on the way. On the hyperbolic plane it is the Pattern as it stands, through what is left of the way', () => {
  for (const [sig, chart] of SURFACES) for (let k = 0; k < 4; k++) {
    const { kind } = makeModel(parseSignature(sig)), was = placed(sig, kind), now = placed(sig, kind), { m, hand, says, from, to } = under(sig, chart, { was, now }), disc = patternOf(m, { size, openW, chart, zoom: was.zoom }), fits = fitted(disc);
    for (const tile of [1e-9, 0.2, 0.5, 0.8, 0.9, 1]) {
      const f = frameOf({ ...from, ...fits }, tile), left = kind === 'H' ? mul(f.camera, PLANES[1].inv(from.shape.goes)) : null, g = frameOf({ ...to, ...fits }, tile), mid = [(W * (1 + f.shift[0])) / 2, (H * (1 - f.shift[1])) / 2], r = (f.x * W) / 2, nearer = now.zoom / was.zoom;
      // (a disc and the globe are moved in their own measure, as large as they are drawn; and on the plane a px is a px. `one`: so much of the Pattern's radius the middle's way is told in)
      const one = kind === 'E' ? 1 : r / (R * was.zoom), middle = mid.map((v, i) => v + one * R * (now.off[i] - was.off[i])), unit = disc.scaleE;
      for (const p of placesOf(m)) {
        const q = apply(f.camera, p); let u, v;
        if (kind === 'E') { const { by } = hand, x = r * q[0], y = r * q[1]; u = by[0] * x + by[1] * y + by[2] * unit; v = by[3] * x + by[4] * y + by[5] * unit; } else [u, v] = (kind === 'H' ? seenAt(apply(mul(left, mul(hand.by, from.shape.goes)), p), f.pole) : apply(hand.by, q)).map((c) => r * c);
        const there = [middle[0] + nearer * u, middle[1] - nearer * v], px = at(g, p);
        assert.ok(apart(px, there) < 1e-6 * (1 + Math.hypot(...there)), `${says} at ${tile}: a place stands at ${px.map((c) => c.toFixed(2))}, and not at ${there.map((c) => c.toFixed(2))}`);
      }
    }
  }
});

test('what is left of the way goes as it does without a hand, however far that has gone', () => {
  // (Told as the way first and the hand after it, a half unit of the way was as long as what the hand had gone: after a flick of three units on oo the picture whirled six by itself on the last fifth of the way, and
  // after a strong one it went a thousand px in every frame. Found by a reader in the night of Thu 24 Dec 2026)
  for (const [sig, chart] of [['oo', 'disc'], ['*642', 'disc'], ['22*3', 'klein'], ['3333', 'disc']]) for (const d of [0.5, 3, 7]) {
    const M = slide(1, d, 0.8), { inv } = PLANES[1], { says, from, to } = under(sig, chart, { M, was: { zoom: 1, off: [0, 0] }, now: { zoom: 1, off: [0, 0] } });
    for (let tile = 0; tile < 0.99; tile += 0.1) {
      const [a, b] = [from, to].map((what) => mul(frameOf(what, tile + 0.1).camera, inv(frameOf(what, tile).camera)));
      a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9 * Math.cosh(d) ** 2, `${says}, ${d} units on: from ${tile.toFixed(1)} it goes another step, ${Math.abs(v - b[i])} off`));
    }
  }
});

test('a hand that has done nothing changes nothing, from the closed figure to the end', () => {
  for (const [sig, chart] of SURFACES) {
    const { kind } = makeModel(parseSignature(sig)), was = placed(sig, kind), { m, says, from, to, before } = under(sig, chart, { M: I3, was, now: was }), fits = fitted(patternOf(m, { size, openW, chart }));
    for (const [t, tile] of [[1, 0], [0.6, 0], [0.1, 0], [0, 0], [0, 0.3], [0, 0.6], [0, 0.85], [0, 1]]) {
      const { start: _, ...had } = frameOf({ ...from, ...fits }, tile, t), none = frameOf({ ...from, ...fits, hand: null }, tile, t), now = frameOf({ ...to, ...fits }, tile, t);
      for (const [key, v] of Object.entries(had)) { assert.deepEqual(none[key], v, `${says}, ${key} at ${t}, ${tile}`); if (v !== null) [now[key]].flat().forEach((x, i) => assert.ok(typeof x !== 'number' || Math.abs(x - [v].flat()[i]) < 1e-9, `${says}, ${key} at ${t}, ${tile}: ${x}, and it was ${[v].flat()[i]}`)); }
    }
    to.shape.view.forEach((v, i) => assert.ok(Math.abs(v - before.view[i]) < 1e-9, `${says}: the place that it opens as`));
  }
});

/** The motions onto the copies of a tile, as they lie at the end, and how far the farthest of them lies. */
const copiesOf = ({ copies, kappa }) => { const all = Array.from({ length: copies.count }, (_, i) => copies.at(i, 1)); return { all, far: Math.max(...all.map((g) => PLANES[kappa].dist([0, 0, 1], PLANES[kappa].unit([g[2], g[5], g[8]])))) }; };

test('the copy that is open stays, whatever tile the page tells its view from; and where another picture lies on every copy it wears its own', () => {
  for (const [sig, chart] of [['3333', 'disc'], ['oo', 'klein'], ['o3', 'disc'], ['22*3', 'disc'], ['*238c', 'disc'], ['442', 'plane'], ['532', 'globe']]) for (const same of [true, () => false]) {
    const m = makeModel(parseSignature(sig)), pole = poleOf(chart), kappa = KAPPA[m.kind], plane = PLANES[kappa], before = shapeIn(m, { pole, same }), stood = { zoom: 1, off: [0, 0], goes: before.goes }, { all, far } = copiesOf(before);
    let hand = null, V = m.st.view.slice();
    for (let k = 0; k < 40; k++) {
      const step = slide(kappa, 0.15, 0.4);
      hand = moved(hand, step, stood); goes(m, step); V = mul(step, V);
      const shape = shapeIn(m, { pole, same, hand }), says = `${sig}, ${same === true ? 'alike' : 'not alike'}, after ${k + 1} steps`, off = 1e-7 * (1 + Math.max(...hand.by.map(Math.abs)) ** 2);
      mul(hand.by, before.goes).forEach((v, i) => assert.ok(Math.abs(shape.view[i] - v) < off, `${says}: another copy is open`));
      assert.deepEqual(shape.goes, before.goes, says);
      // where the picture has the place that it wears: under itself, or, where all are alike, under another copy (as far out as they have been laid)
      const there = mul(m.st.view, shape.home), to = mul(plane.inv(shape.view), there);
      if (same === true) assert.ok(all.some((g) => g.every((v, i) => Math.abs(v - to[i]) < 1e-5 * (1 + Math.abs(v)))) || farOf({ by: to }, kappa) > far - 0.2, `${says}: it wears what lies under no copy`);
      else there.forEach((v, i) => assert.ok(Math.abs(shape.view[i] - v) < off, `${says}: it wears another copy's picture`));
      mul(shape.home, shape.from).forEach((v, i) => assert.ok(Math.abs(v - I3[i]) < off, `${says}: and a picture of it is seen from its own place`));
    }
    if (kappa > 0) assert.ok(V.some((v, i) => Math.abs(v - m.st.view[i]) > 0.1), `${sig}: the page has not told its view from another tile`);
  }
});

test('the picture of a step ago is that of the frame before, and how far it has gone since is told by a dozen of its places', () => {
  for (const [sig, chart] of SURFACES) for (let k = 0; k < 3; k++) {
    const { kind, st } = makeModel(parseSignature(sig)), kappa = KAPPA[kind], was = placed(sig, kind), first = under(sig, chart, { was, now: { zoom: was.zoom * 1.1, off: was.off } }), { m, pole, says, to } = first, fits = fitted(patternOf(m, { size, openW, chart }));
    // the next step of the same hand: a little farther, turned a little, a little nearer about a place of the pane
    const S = st.frieze ? slide(0, 0.03, 0) : /^\*/.test(st.rosette || '') ? rot(0.04) : mul(slide(kappa, 0.03, lot(0, 6)), rot(0.02)), hand = moved(to.hand, S, null), f = 1.03, about = [0.2, -0.1];
    goes(m, S);
    const now = { shape: shapeIn(m, { pole, hand }), hand, zoom: to.zoom * f, off: MIDDLED[kind] || st.rosette ? to.off.map((v, i) => about[i] + f * (v - about[i])) : to.off }, lay = between(to, now, kappa);
    for (const tile of [1e-9, 0.4, 0.7, 0.95]) {
      const a = frameOf({ ...to, ...fits }, tile), b = frameOf({ ...now, ...fits }, tile), ago = (x) => frameOf({ ...now, ...lay(x), ...fits }, tile), g = ago(1);
      for (const p of placesOf(m)) assert.ok(apart(at(a, p), at(g, p)) < 1e-6, `${says} at ${tile}`);
      // (of half the pane's width. The places asked are of the picture: of its disc out to 0.7 of the radius, of the plane about its middle and one of its units from there)
      const go = backTo(a, b), far = farthest(go);
      let most = 0;
      for (let i = 0; i < 200; i++) {
        const r = (kappa ? 0.7 : 1) * Math.sqrt(lot(0, 1)), w = lot(0, 6.2832), u = r * Math.cos(w), v = r * Math.sin(w), q = kappa > 0 ? PLANES[1].lift(...poincareOf(u, v, b.pole)) : [u, v, kappa ? Math.sqrt(1 - r * r) : 1], p = apply(PLANES[kappa].inv(b.camera), q);
        most = Math.max(most, apart(at(a, p), at(b, p)) / (W / 2));
      }
      assert.ok(far > 0.9 * most && far < 1.12 * most, `${says} at ${tile}: ${(far * W / 2).toFixed(2)} px are told, and the farthest of two hundred places has gone ${(most * W / 2).toFixed(2)}`);
    }
  }
});

test('the last copies are those about the place that the pane has in its middle now, and not about the one that was there before the hand', () => {
  const was = { zoom: 2, off: [0.1, -0.2] }, now = { zoom: 2.5, off: [0.5, 0.3] }, { from, to } = under('3333', 'disc', { was, now });
  const mid = (o, z) => { const p = o.map((v, i) => (i ? 1 : -1) * v / z), q = p[0] ** 2 + p[1] ** 2; return [2 * p[0], 2 * p[1], 1 + q].map((v) => v / (1 - q)); };
  frameOf(from, 0.95).mid.forEach((v, i) => assert.ok(Math.abs(v - mid(was.off, was.zoom)[i]) < 1e-9));
  frameOf(to, 0.95).mid.forEach((v, i) => assert.ok(Math.abs(v - mid(now.off, now.zoom)[i]) < 1e-9));
});
