// open-mates.js — what lies beyond each side of each triangle of a sheet. Pure: no DOM, no GL.
//
// A sheet is cleaned, cut, sewn, straightened and unrolled by asking, each time anew, which of its sides nothing lies beyond. Those are a few hundred of a hundred thousand, and
// a table by names of pairs takes longer to fill than all the rest of a step takes: here it is a row of numbers.
//
//   A side is told by one number, 3 f + k: of the triangle f, from its corner k to the next one.
//   matesOf(tri, n, rest)     in steps (in-steps.js): for each side the one that lies on it: ALONE where none does, MANY where more than one do. n: how many points there are
//   borderOf(tri, n)          the sides that are alone: [{ a, b, f, k }], from a to b as that triangle f runs, its side k
//   aloneOf(tri, mates)       the same, where the mates are known

import { whole } from './in-steps.js';

export const ALONE = -1, MANY = -2;
/** The next side of the same triangle, and so the number of the corner that a side goes to. */
export const nextOf = (x) => (x % 3 === 2 ? x - 2 : x + 1);

export function* matesOf(tri, n, rest) {
  const N = tri.length, first = new Int32Array(n).fill(-1), next = new Int32Array(N), far = new Int32Array(N), mates = new Int32Array(N).fill(ALONE);
  // (each side is kept with the lower of its two points, which a handful of others have too)
  for (let x = 0; x < N; x++) {
    const a = tri[x], b = tri[x % 3 === 2 ? x - 2 : x + 1], low = a < b ? a : b, high = a < b ? b : a;
    let y = first[low];
    while (y >= 0 && far[y] !== high) y = next[y];
    if (y < 0) { far[x] = high; next[x] = first[low]; first[low] = x; }
    else if (mates[y] === ALONE) { mates[y] = x; mates[x] = y; }
    else { if (mates[y] >= 0) mates[mates[y]] = MANY; mates[y] = mates[x] = MANY; }
    if (rest && !(x & 1023)) yield* rest();
  }
  return mates;
}

export function aloneOf(tri, mates) {
  const out = [];
  for (let x = 0; x < mates.length; x++) if (mates[x] === ALONE) { const k = x % 3; out.push({ a: tri[x], b: tri[k === 2 ? x - 2 : x + 1], f: (x - k) / 3, k }); }
  return out;
}

export const borderOf = (tri, n) => aloneOf(tri, whole(matesOf(tri, n)));
