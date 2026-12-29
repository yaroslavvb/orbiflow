// weave-copies.js — is a weave the same in every copy of a surface's tile?
//
//   weaveKeeps(model)   null: it is, whatever carries one copy to another. Else a question, asked of a motion of the pattern (3x3, in the pattern's own places, before any view): does the weave look the same after it?
//   wovenOn(model)      the weave of a round or a flat surface, as its Pattern has it; null on any other
//
// On a hyperbolic surface a band is a closed line of the surface, and has one colour in every copy. In the plane its colour goes by the way that it runs, and on the globe by its place in the list of great
// circles: three colours for the three ways of a basket, though a third of a turn carries each of them onto the next. So the copies of a tile have the same bands in other colours, and a mirror may lay
// another one on top. As a figure opens (torus-print.js) its copies are then read where they come to lie, and not off the one tile: until Thu 24 Dec 2026 they all wore that one's colours, and the whole
// pattern was coloured anew at one stroke as they had come (102 levels over a third of the pane on 442).

import { weaveEuclid } from './euclid-prints.js';
import { weaveSphere } from './sphere.js';
import { WEAVE } from './flat-weave.js';

/** Where each of n bands goes, told by `to(i)`, and which lies over which where two of them cross, `over(i, k)`: is all as it was, and every colour? */
function same(n, colour, to, over) {
  const at = Array.from({ length: n }, (_, i) => to(i));
  for (let i = 0; i < n; i++) if (at[i] < 0 || colour(at[i]) !== colour(i)) return false;
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) if (over(i, k) !== over(at[i], at[k])) return false;
  return true;
}

/** The plane: bands of one class all run one way, `v` of the pattern's repeat, and those of an earlier class lie over those of a later one. */
function keepsFlat(W) {
  const C = W.classes, place = new Map((W.drawOrder ?? C.map((_, i) => i)).map((k, i) => [k, i]));
  const parallel = ([a, b], [x, y]) => Math.abs(a * y - b * x) < 1e-6 * Math.hypot(a, b) * Math.hypot(x, y);
  return (G) => same(C.length, (i) => C[i].color, (i) => {
    const [x, y] = C[i].v, on = [G[0] * x + G[1] * y, G[3] * x + G[4] * y];
    // (a strip has two lines that run along it, of two lengths by their names)
    return C.findIndex((c) => Math.abs(c.len - C[i].len) < 1e-6 * c.len && parallel(c.v, on));
  }, (i, k) => place.get(i) < place.get(k));
}

/** The globe: a band is a great circle, told by the axis `n` that it runs about. */
function keepsRound(W) {
  const B = W.bands, pair = (i, k) => (i < k ? i * B.length + k : k * B.length + i), over = new Map(W.crossings.map((x) => [pair(x.a, x.b), x.over]));
  return (G) => same(B.length, (i) => B[i].color, (i) => {
    const [x, y, z] = B[i].n, on = [G[0] * x + G[1] * y + G[2] * z, G[3] * x + G[4] * y + G[5] * z, G[6] * x + G[7] * y + G[8] * z];
    return B.findIndex(({ n }) => Math.abs(n[0] * on[0] + n[1] * on[1] + n[2] * on[2]) > 1 - 1e-6);
  }, (i, k) => over.get(pair(i, k)) === i);
}

/** The last one asked for: it is asked in every picture of an opening, and is another one only as a slider changes the surface. */
let last = { word: '', W: null, keeps: null };
export function wovenOn({ kind, euclid, st }) {
  if (kind !== 'S' && !(kind === 'E' && euclid)) return null;
  const word = [kind, st.key, st.len, st.tw].join();
  if (last.word !== word) last = { word, W: kind === 'S' ? weaveSphere(st) : weaveEuclid(st, WEAVE), keeps: null };
  return last.W;
}
export function weaveKeeps(model) {
  const W = wovenOn(model);
  return W && (last.keeps ??= model.kind === 'S' ? keepsRound(W) : keepsFlat(W));
}
