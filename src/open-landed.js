// open-landed.js — the copies of an open tile that have come to rest (open-copies.js), as one mesh. Pure: no DOM, no GL.
//
// A small tile makes up to 700 copies of itself, and each was a draw of its own with some ten calls to the card: with all of them out a frame took the page's own thread
// 2 ms longer on an M4 than with one sheet, and a phone three to five times that. What is at rest lies in the pattern where the pattern has it, and is read there: so one mesh
// holds the tile at every place where a copy comes to rest, in the order that they do, and as many of them as are there by now are one draw.
//
//   landedOf(flat, copies, rest)   the disc's: the tile alone (open-shape.js, flat) and the copies of it. In steps (in-steps.js)  -> { mesh: { uv, tri }, at(share) }
//        at(share)                 so many of the copies are at rest by then, the tile among them, and so many numbers of `tri` draw them: { count, indices }

import { apply } from './hyp.js';

export function* landedOf({ uv: own, tri: of }, copies, rest) {
  const n = own.length / 2, m = of.length, N = copies.count, uv = new Float32Array(2 * n * N), tri = new (n * N > 65535 ? Uint32Array : Uint16Array)(m * N);
  for (let c = 0; c < N; c++) {
    const M = copies.at(c, 1);
    for (let i = 0; i < n; i++) {
      const x = own[2 * i], y = own[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), k = q[2] + 1 - r;
      uv[2 * (c * n + i)] = q[0] / k; uv[2 * (c * n + i) + 1] = q[1] / k;
    }
    for (let i = 0; i < m; i++) tri[c * m + i] = c * n + of[i];
    if (!(c & 7)) yield* rest();
  }
  return { mesh: { uv, tri }, at: (share) => { const count = copies.landed(share); return { count, indices: m * count }; } };
}
