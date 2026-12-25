// The picture that a surface wears as it opens where its copies have colours of their own (src/open-picture.js): what is to be seen lies in it, and it is not much coarser than the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, rootAt, ROOT_NEAR, settle, shift } from '../src/model.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openOf, openShape, pictureOf } from '../src/open-unfold.js';
import { PARTS, finerAt, finerParts, roundPicture, sightOf } from '../src/open-picture.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { rot, tx } from '../src/hyp.js';
import { moved } from '../src/open-hand.js';
import { whole } from '../src/in-steps.js';
import { drag, notches, openSheet } from './_open-hand-helpers.js';

const shapes = new Map(['*642', '237', '532', '*532', '332', '*332', '3*2', 'x', '22', '2x'].map((name) => { const m = makeModel(parseSignature(name)); whole(makeOpen(m)); return [name, { o: openOf(m), shape: openShape(m, printedUnfold(m, { inverse: [1, 0, 0, 1] }), false) }]; }));
/** So much of the copies' way is made, and will be in a picture or two from now, when the one that is asked for is worn. */
const share = (kappa, tile, soon = 0) => Math.min(1, tile / (kappa > 0 ? 0.8 : 1) + soon);
const SOON = 1 / 30;

test('every copy that is on its way or at rest lies in the picture', () => {
  for (const [name, { o, shape }] of shapes) for (let k = 0; k <= 60; k++) {
    const tile = k / 60, { cell } = roundPicture(shape, tile), { kappa, copies } = shape, plane = PLANES[kappa];
    for (let i = 0; i < copies.count; i++) if (copies.at(i, share(kappa, tile, k ? SOON : 0))) for (const p of o.ring) {
      const q = plane.unit(apply(mul(cell.seen, copies.at(i, 1)), p)), r = kappa > 0 ? Math.hypot(q[0], q[1]) / (1 + q[2]) : Math.sqrt(Math.max(0, 1 - q[2]) / 2);
      assert.ok(r * cell.lens <= 1.0001, `${name}: copy ${i} at ${tile} lies ${r * cell.lens} from its middle`);
    }
  }
});

test('a pixel of the picture covers no more than two and a fifth of the screen, in the middle of the tile', () => {
  for (const [name, { shape }] of shapes) for (let k = 0; k <= 60; k++) {
    // (screen and picture as large as each other: the disc's radius is 0.47 of the picture, times the lens, and f.x of half the screen's width. The globe is twice as large on the screen as in the picture)
    const tile = k / 60, more = (shape.kappa < 0 ? 2 : 1) * printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1 }, 1000, 1000).x / (0.94 * roundPicture(shape, tile).zoom);
    assert.ok(more < 2.2, `${name} at ${tile}: ${more}`);
  }
});

test('while a few copies are out the globe\'s picture has its middle in the middle of them all, and holds them more closely than round the tile', () => {
  // (3∗2 goes over its shortest edge first, and the copy there ends nearly three times as far from the tile's middle as the tile itself)
  for (const [name, most] of [['3*2', 0.75], ['*532', 0.72], ['532', 0.85]]) {
    const { shape } = shapes.get(name), { cell } = roundPicture(shape, 1 / 60), alone = 0.96 / Math.sin(shape.copies.far(1 / 60 + 0.04) / 2);
    assert.ok(alone / cell.lens < most, `${name}: ${alone / cell.lens} of what it would take in round the tile`);
    const last = roundPicture(shape, 0.9);
    last.cell.seen.forEach((v, i) => assert.ok(Math.abs(v - shape.camera(0.9)[i]) < 1e-9, `${name}: and once there are many, what the eye has`));
  }
});

test('the picture is seen from where the screen is, from the page\'s own view at the end', () => {
  for (const [name, { shape }] of shapes) {
    const { from, cell } = roundPicture(shape, 1), view = mul(shape.near, shape.from);
    // (in the disc its middle is the tile's, and the Pattern's own picture comes before the copies do: torus-print.js, MOST_OUT)
    if (shape.kappa < 0) from.forEach((v, i) => assert.ok(Math.abs(v - view[i]) < 1e-6, name)); else assert.equal(from, shape.from);
    mul(cell.seen, shape.from).forEach((v, i) => assert.ok(Math.abs(v - from[i]) < 1e-9, name));
  }
});

test('the figure reads each place of the pattern where the picture has it', () => {
  // (the picture is drawn of the pattern as it is seen from `from`, and a place of the tile is in the pattern where `home` puts it)
  for (const [name, { shape }] of shapes) for (const tile of [0, 0.3, 0.7, 1]) {
    const { from, cell } = roundPicture(shape, tile), drawn = mul(pictureOf(cell), mul(from, shape.home));
    shape.seenIn(cell).forEach((v, i) => assert.ok(Math.abs(v - drawn[i]) < 1e-9, `${name} at ${tile}: ${v}, and it is drawn at ${drawn[i]}`));
  }
});

test('where a hand has slid the open tile, the picture holds all the copies that are out, and is as fine in the middle of the pane as it was: it is laid anew every half unit of the way, and not for every move', () => {
  const plane = PLANES[1];
  let asked = 0;
  for (const name of ['23i', '3333', 'o3', '*642']) for (const a of [0.3, 2.4]) {
    const m = makeModel(parseSignature(name)); whole(makeOpen(m));
    const o = openOf(m), first = openShape(m, printedUnfold(m), false), M = mul(rot(a), mul(tx(0.03), rot(-a)));
    let hand = null, laid = 0, last = first.from;
    for (let k = 1; k <= 100; k++) {
      const before = { view: m.st.view, root: m.st.root, zoom: 1, off: [0, 0], goes: first.goes };
      shift(m, M); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m);
      hand = moved(hand, M, before);
      const shape = openShape(m, printedUnfold(m, null, hand), false, 1, hand), now = mul(roundPicture(shape, 0.4).cell.seen, first.from);
      if (now.some((v, i) => Math.abs(v - last[i]) > 1e-6)) { laid++; last = now; }
      if (k % 25) continue;
      assert.equal(roundPicture(shape, 0).from, shape.from, `${name}: the tile alone fills its picture, wherever it lies`);
      for (const tile of [0.02, 0.15, 0.3, 0.45, 0.55]) {
        const { from, zoom, cell } = roundPicture(shape, tile), { copies } = shape, words = `${name}, ${(0.03 * k).toFixed(1)} toward ${a}, at ${tile}`;
        for (let i = 0; i < copies.count; i++) if (copies.at(i, share(1, tile, SOON))) for (const p of o.ring) {
          const q = plane.unit(apply(mul(cell.seen, copies.at(i, 1)), p));
          assert.ok((Math.hypot(q[0], q[1]) / (1 + q[2])) * cell.lens <= 1.0001, `${words}: copy ${i} lies in the picture`);
        }
        const drawn = mul(pictureOf(cell), mul(from, shape.home));
        shape.seenIn(cell).forEach((v, i) => assert.ok(Math.abs(v - drawn[i]) < 1e-6, `${words}: and is read where it is drawn`));
        // (the place in the middle of the pane, if a copy at rest is there: so many of the screen's pixels has one of the picture)
        const frame = printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1, hand }, 1000, 1000), mid = apply(plane.inv(frame.camera), [0, 0, 1]);
        if (!(plane.dist([0, 0, 1], mid) < copies.cover(share(1, tile)))) continue;
        const q = plane.unit(apply(cell.seen, mid)), r = Math.hypot(q[0], q[1]) / (1 + q[2]), more = frame.x / (0.94 * zoom * (1 - r * r));
        asked++;
        assert.ok(more < 1.7, `${words}: ${more.toFixed(2)} of the screen's pixels to one of the picture`);
      }
    }
    // (and where the tile lies beside the middle of the pattern the way to the pane's middle turns, too)
    assert.ok(laid >= 1 && laid <= 16, `${name}: laid anew ${laid} times on three units of the way`);
  }
  assert.ok(asked > 25, `${asked} places in the middle of the pane`);
});

// ---- the finer parts of a picture that a hand has brought nearer
const SIZE = 2048, PANE = { width: 1200, height: 800, openW: 1200, density: 2 };
/** A surface laid open under a hand, with its picture painted once; and the places of its pane: how many px of the screen one of the picture covers there, and one of what is read there with those parts. */
function sheet(sig, tile, how) { const S = openSheet(sig, { tile, size: [PANE.width, PANE.height], ...how }); S.page.pane.dirty2 = true; S.frames(2); return S; }
function softness({ told }, parts) {
  const look = sightOf(told, PANE, SIZE), { basis, fit } = told.cell, [a, b, c, d] = basis ? basis.map((v) => v * fit) : [1, 0, 0, 1], det = a * d - b * c, all = [];
  for (let i = 0; i < 80; i++) for (let j = 0; j < 53; j++) {
    const p = look(-1 + (i + 0.5) / 40, -1 + (2 * (j + 0.5)) / 53);
    if (!p) continue;
    // (from the place in the picture as it is painted to that in it as it is worn, by which the card finds the parts)
    const x = p.s[0] - 0.5, y = p.s[1] - 0.5; all.push([p.soft, p.soft / finerAt(parts, told.cell, [0.5 + (d * x - c * y) / det, 0.5 + (a * y - b * x) / det])]);
  }
  return all;
}

test('once a hand has rested no px of what is read covers more than 1.7 of the screen\'s, however near it has brought what lies open and wherever it has slid it, and no more parts are painted than there is room for', () => {
  // (442 and 22i have their numbers of the plane from the picture that is worn, once the copies have a picture of the pattern: in a test the disc's own scale is none)
  for (const [sig, tiles, how] of [['3333', [0, 0.5, 0.9]], ['*237', [0, 0.9], { chart: 'klein' }], ['532', [0, 0.5]], ['x', [0, 0.9]], ['o', [0, 0.5]], ['442', [0.9]], ['22i', [0.9]], ['oo', [0, 0.9]]]) for (const tile of tiles) {
    const S = sheet(sig, tile, how), says = `${sig} at ${tile}`;
    let worn = [];
    for (const [n, to] of [[5, [690, 470]], [9, [520, 380]], [6, [610, 500]]]) {
      notches(S, n, [560, 440]); drag(S, [600, 440], to)(); S.frames(150);
      const { told } = S, parts = finerParts(told, PANE, { size: SIZE, had: worn }), places = softness(S, parts), soft = places.filter(([, read]) => read > 1.7), bare = Math.max(...places.map(([own]) => own));
      assert.ok(places.length > 100 && parts.length <= PARTS, `${says}, ${told.zoom} times nearer: ${places.length} places seen, ${parts.length} parts`);
      // (between two parts a strip may be left, thinner than the places that were asked stand apart)
      assert.ok(soft.length <= 0.004 * places.length, `${says}, ${told.zoom.toFixed(1)} times nearer: ${soft.length} of ${places.length} places are soft, one ${Math.max(...soft.map(([, read]) => read))} px; without the parts ${bare}`);
      if (bare > 2) assert.ok(parts.length && parts.every(({ k, room, at }) => k > 0.5 && k < 1.01 * bare && room > 0 && room <= 1 && at.every(Number.isFinite)), says);
      // (asked again with nothing moved, those that are worn do: nothing is painted for that)
      assert.equal(finerParts(told, PANE, { size: SIZE, had: parts }) === parts || !parts.length, true, `${says}: the parts that are worn`);
      worn = parts;
    }
    assert.ok(worn.length > 0, `${says}: something was painted finer in the end`);
  }
});

test('a picture that is fine enough has no parts, and what stands on edge at the rim of a globe\'s picture asks for none', () => {
  for (const [sig, tile] of [['3333', 0], ['3333', 0.5], ['532', 0], ['*237', 0]]) assert.deepEqual(finerParts(sheet(sig, tile).told, PANE, { size: SIZE }), [], `${sig} at ${tile}, at home`);
  // (the cross-cap's tile is half a globe, seen from over its middle: a px at its rim covers any number of the screen's, and until Fri 25 Dec 2026 a part 260,000 times finer was painted for that)
  for (const n of [0, 5, 9]) {
    const S = sheet('x', 0.5); if (n) { notches(S, n, [560, 440]); S.frames(60); }
    const parts = finerParts(S.told, PANE, { size: SIZE }), all = softness(S, parts);
    if (n < 9) assert.ok(Math.max(...all.map(([own]) => own)) > 1000, 'its rim is in sight');
    assert.ok(parts.every(({ k }) => k <= 6 * S.told.zoom), `${S.told.zoom.toFixed(1)} times nearer: ${parts.map(({ k }) => k)}`);
    assert.ok(all.filter(([, read]) => read > 1.7).length < 0.08 * all.length, `${S.told.zoom.toFixed(1)} times nearer: ${all.filter(([, read]) => read > 1.7).length} of ${all.length} are soft`);
  }
});

test('a picture of the plane\'s repeat begins again beside itself, and so do its parts; not across a strip', () => {
  const part = { at: [0.9, 0.5], k: 4, turn: 0, room: 1, mid: [0.98, 0.5], by: [4, 0, 0, 4] }, cell = { inverse: [1, 0, 0, 1], basis: [1, 0, 0, 1] };
  for (const [at, more, k] of [[[0.98, 0.5], {}, 4], [[0.05, 0.5], {}, 4], [[0.87, 0.5], {}, 4], [[0.5, 0.5], {}, 1], [[3.98, -1.5], {}, 4], [[0.98, 0.63], {}, 1], [[0.05, 0.5], { ends: [1, 0] }, 1], [[0.98, 1.5], { ends: [1, 0] }, 4]]) assert.equal(finerAt([part], { ...cell, ...more }, at), k, `${at} ${JSON.stringify(more)}`);
  assert.equal(finerAt([part], { disc: true }, [0.05, 0.5]), 1, 'nor in the disc'); assert.equal(finerAt(null, cell, [0.98, 0.5]), 1);
});
