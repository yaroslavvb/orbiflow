// open-landed.js — the copies of an open tile that have come to rest (open-copies.js), as one mesh. Pure: no DOM, no GL.
//
// A small tile makes up to 700 copies of itself, and each was a draw of its own with some ten calls to the card: with all of them out a frame took the page's own thread
// 2 ms longer on an M4 than with one sheet, and a phone three to five times that. What is at rest lies in the pattern where the pattern has it, and is read there: so one mesh
// holds the tile at every place where a copy comes to rest, in the order that they do, and as many of them as are there by now are one draw.
//
//   landedOf(flat, copies, rest)   the disc's: the tile alone (open-shape.js, flat) and the copies of it. In steps (in-steps.js)  -> { mesh: { uv, tri }, worn, at(share) }
//        worn                      which copies the card cannot move there itself, by copy: 2 where it would tear them, 1 where it would leave a crack beside them (WORN); null where it can move them all
//        at(share)                 so many of the copies are at rest by then, the tile among them, and so many numbers of `tri` draw them: { count, indices }

import { apply } from './hyp.js';

/**
 * A copy that the card moves in its single numbers comes to lie as exactly as they are: 6 parts in a hundred million of the greatest that is added up. Where a tile reaches far, as that of ooooooo does, 7.5 of the plane's
 * own measure, a copy whose middle is far out comes back nearly to the picture's middle, and what tells where it lies there is the little that is left of two great numbers. Its corners stood up to a tenth of the
 * picture away (Thu 24 Dec 2026): black wedges round the points where 28 tiles meet, and a splinter out of the disc. A copy with a corner that may be so much of the radius off as TORN goes by its places in this mesh
 * instead, and on its way by places that the page reckons (gl3-printed.js, placed). One that may be as far off as WORN is well enough on its way; at rest it goes by this mesh too, for two copies side by side, each
 * a tenth of a pixel off in its own way, leave a crack between them, and there were dots of the ground along the edges.
 */
const TORN = 4e-4, WORN = 3e-5, SINGLE = 1.2e-7;

export function* landedOf({ uv: own, tri: of }, copies, rest) {
  const n = own.length / 2, m = of.length, N = copies.count, uv = new Float32Array(2 * n * N), worn = new Uint8Array(N), tri = new (n * N > 65535 ? Uint32Array : Uint16Array)(m * N);
  for (let c = 0; c < N; c++) {
    const M = copies.at(c, 1);
    for (let i = 0; i < n; i++) {
      const x = own[2 * i], y = own[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), k = q[2] + 1 - r;
      uv[2 * (c * n + i)] = q[0] / k; uv[2 * (c * n + i) + 1] = q[1] / k;
      const off = (SINGLE * (Math.abs(M[6] * 2 * x) + Math.abs(M[7] * 2 * y) + M[8] * (1 + r))) / k;
      if (off > WORN) worn[c] = Math.max(worn[c], off > TORN ? 2 : 1);
    }
    for (let i = 0; i < m; i++) tri[c * m + i] = c * n + of[i];
    if (!(c & 7)) yield* rest();
  }
  return { mesh: { uv, tri }, worn: worn.some(Boolean) ? worn : null, at: (share) => { const count = copies.landed(share); return { count, indices: m * count }; } };
}
