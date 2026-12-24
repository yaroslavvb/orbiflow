// The picture that a surface wears as it opens where its copies have colours of their own (src/open-picture.js): what is to be seen lies in it, and it is not much coarser than the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openOf, openShape, pictureOf } from '../src/open-unfold.js';
import { roundPicture } from '../src/open-picture.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';

const shapes = new Map(['*642', '237', '532', '*332', '3*2', 'x', '22', '2x'].map((name) => { const m = makeModel(parseSignature(name)); whole(makeOpen(m)); return [name, { o: openOf(m), shape: openShape(m, printedUnfold(m, { inverse: [1, 0, 0, 1] }), false) }]; }));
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

test('a pixel of the picture covers no more than two and a third of the screen, in the middle of the tile', () => {
  for (const [name, { shape }] of shapes) for (let k = 0; k <= 60; k++) {
    // (screen and picture as large as each other: the disc's radius is 0.47 of the picture, times the lens, and f.x of half the screen's width. The globe is twice as large on the screen as in the picture)
    const tile = k / 60, more = (shape.kappa < 0 ? 2 : 1) * printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1 }, 1000, 1000).x / (0.94 * roundPicture(shape, tile).zoom);
    assert.ok(more < 2.34, `${name} at ${tile}: ${more}`);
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
