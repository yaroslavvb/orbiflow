// open-landed.js — the copies of an open tile that have come to rest (open-copies.js), as one mesh. Pure: no DOM, no GL.
//
// A small tile makes up to 700 copies of itself, and each was a draw of its own with some ten calls to the card: with all of them out a frame took the page's own thread
// 2 ms longer on an M4 than with one sheet, and a phone three to five times that. What is at rest lies in the pattern where the pattern has it, and is read there: so one mesh
// holds the tile at every place where a copy comes to rest, in the order that they do, and as many of them as are there by now are one draw.
//
//   landedOf(flat, copies, rest, border)   the disc's: the tile alone (open-shape.js, flat), the copies of it, and the border that they are drawn with: { uv, sides }, places of the open tile, and between
//                                  which of them its stretches go (open-edges.js, edgesOf: flat). In steps (in-steps.js)  -> { mesh: { uv, tri }, worn, lines, tears, at(share) }
//        worn                      which copies the card cannot move there itself, by copy: 2 where it would tear them, 1 where it would leave a crack beside them (WORN); null where it can move them all
//        lines                     the border of those that it would tear, as it lies in the disc: { ends: of each stretch its two ends as open-edges.js has them, x y 0 1 each (−1, beyond a waist), kind: of each, as there,
//                                  from: with which stretch the border of each copy begins, and after the last where it ends }; null where it would tear none. What nobody sees, at the rim, is left out
//        tears(M)                  is a copy that stands by M, one that the opening had not planned and that comes with the end of the way, drawn out of its place by the card? Then it is left out: it lies at
//                                  the rim, on a sheet of its own colour. null where none is
//        at(share)                 so many of the copies are at rest by then, the tile among them, and so many numbers of `tri` draw them: { count, indices }

//
//   createStand()                  -> (camera) -> { by, back } or null: from where the card is told where the copies stand, once a hand has gone far out

import { apply, mul } from './hyp.js';
import { inv3 } from './gl-math.js';

/**
 * A copy that the card moves in its single numbers comes to lie as exactly as they are: 6 parts in a hundred million of the greatest that is added up. Where a tile reaches far, as that of ooooooo does, 7.5 of the plane's
 * own measure, a copy whose middle is far out comes back nearly to the picture's middle, and what tells where it lies there is the little that is left of two great numbers. Its corners stood up to a tenth of the
 * picture away (Thu 24 Dec 2026): black wedges round the points where 28 tiles meet, and a splinter out of the disc. A copy with a corner that may be so much of the radius off as TORN goes by its places in this mesh
 * instead, and on its way by places that the page reckons (gl3-printed.js, placed). One that may be as far off as WORN is well enough on its way; at rest it goes by this mesh too, for two copies side by side, each
 * a tenth of a pixel off in its own way, leave a crack between them, and there were dots of the ground along the edges.
 */
const TORN = 4e-4, WORN = 3e-5, SINGLE = 1.2e-7;
/** A stretch of a border is seen while one of its ends stands off the rim by more than so much of the radius: a pixel of a large screen. */
const RIM = 5e-4;
/** One that comes with the end of the way is torn where it is so much off; and of its points every so many are asked: there are a thousand such copies. */
const ASTRAY = 1e-3, SOME = 4;

/** By how much of the radius a place of the tile, moved by M, may be off in single numbers; k: what its first two are divided by to lie in the disc. */
const astray = (M, x, y, r, k) => (SINGLE * (Math.abs(M[6] * 2 * x) + Math.abs(M[7] * 2 * y) + M[8] * (1 + r))) / k;

/** So far from the tile that opened a hand may have the picture's middle, as the hyperbolic cosine of it, before the copies are told from there; and so far that may go on from there. */
const OUT = 20, ON = 1.6;
/**
 * From where the card is told where the copies stand: { by, back }, the motion from there onto the tile that opened, as the picture's eye has it, and back; null: from that tile.
 *
 * That is well as long as it is near. Seven units out, where a hand may take what lies open, a copy in the middle of the picture stands by entries of five hundred, the eye undoes them by as great ones, and where a corner lies is the
 * little that is left. In the card's seven digits it stood 3 to 30 px off there on 3333 and hundreds by the rim: the edges flew apart as splinters, and under Plain the tiles with them (found Fri 25 Dec 2026). So it is told from the
 * place that the picture had in its middle, reckoned here, and anew once that has gone on by a unit.
 */
export function createStand() {
  let held = null;
  return (camera) => {
    if (!(camera[8] > OUT)) return (held = null);
    if (!held || !(mul(camera, held.by)[8] < ON)) held = { by: inv3(camera), back: camera.slice() };
    return held;
  };
}
/** Does the mesh of them all, whose places are told from the tile that opened, stand off by a third of a pixel and more there? radius: the disc's, px */
export const meshOff = (camera, radius) => (SINGLE / 2) * radius * camera[8] * camera[8] > 0.35;

export function* landedOf({ uv: own, tri: of }, copies, rest, border = null) {
  const n = own.length / 2, m = of.length, N = copies.count, uv = new Float32Array(2 * n * N), worn = new Uint8Array(N), tri = new (n * N > 65535 ? Uint32Array : Uint16Array)(m * N);
  for (let c = 0; c < N; c++) {
    const M = copies.at(c, 1);
    for (let i = 0; i < n; i++) {
      const x = own[2 * i], y = own[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), k = q[2] + 1 - r;
      uv[2 * (c * n + i)] = q[0] / k; uv[2 * (c * n + i) + 1] = q[1] / k;
      const off = astray(M, x, y, r, k);
      if (off > WORN) worn[c] = Math.max(worn[c], off > TORN ? 2 : 1);
    }
    for (let i = 0; i < m; i++) tri[c * m + i] = c * n + of[i];
    if (!(c & 7)) yield* rest();
  }
  return { mesh: { uv, tri }, worn: worn.some(Boolean) ? worn : null, lines: border && worn.includes(2) ? yield* linesOf(border, copies, worn, rest) : null, tears: worn.includes(2) ? tearing(own) : null, at: (share) => { const count = copies.landed(share); return { count, indices: m * count }; } };
}

function* linesOf({ uv, sides }, copies, worn, rest) {
  const ends = [], kind = [], from = new Uint32Array(worn.length + 1), inside = ([x, y]) => 1 - Math.hypot(x, y) > RIM;
  for (let c = 0; c < worn.length; c++) {
    from[c] = kind.length;
    if (worn[c] !== 2) continue;
    const M = copies.at(c, 1), at = (i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), k = q[2] + 1 - r; return [q[0] / k, q[1] / k]; };
    for (let i = 0; i < sides.kind.length; i++) {
      const a = at(sides.ends[2 * i]), b = at(sides.ends[2 * i + 1]);
      if (inside(a) || inside(b)) { const there = sides.past?.[i] ? -1 : 1; ends.push(...a, 0, there, ...b, 0, there); kind.push(sides.kind[i]); }
    }
    yield* rest();
  }
  from[worn.length] = kind.length;
  return { ends: Float32Array.from(ends), kind: Int16Array.from(kind), from };
}

function tearing(own) {
  // (each is asked once: a copy keeps its motion, whichever picture it is in)
  const known = new WeakMap();
  return (M) => {
    let torn = known.get(M);
    if (torn === undefined) {
      torn = false;
      for (let i = 0; !torn && i < own.length; i += 2 * SOME) { const x = own[i], y = own[i + 1], r = x * x + y * y; torn = astray(M, x, y, r, 2 * (M[6] * x + M[7] * y) + M[8] * (1 + r) + 1 - r) > ASTRAY; }
      known.set(M, torn);
    }
    return torn;
  };
}
