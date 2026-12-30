// coat-place.js — where the one picture stands that a closed surface of the hyperbolic plane is read off while its print flows, and how fine the ink of that flow is to be for it.
//
// The Jets and the Fluid run on. The figure has one picture of them to be read off, drawn anew in every frame, where a print that stands has up to six (fine-pictures.js). Until Tue 29 Dec 2026 that picture stood where the Pattern or the
// figure's own sheet had its middle, and was as wide as the farthest place that is read in it, or as the disc whose radii are true (torus-print.js, ownCell): of 22f, whose sheet runs far out, one px of it lay over twelve of the laptop's screen.
// But the pattern is the same in every copy of the surface, and each triangle can be read in whichever copy lies nearest the picture's middle, wherever that is (printed-near.js). So the middle is sought from which the figure
// has the most pixels of all that the eye sees. By that alone, at his laptop's window, so many px of the screen to one of the picture, over what is seen of the figure as it opens:
//
//                   oo     ooo    22f    o33    oof    oooo   3333
//     before        2.3    4.4    11.8   5.2    6.4    17.7   1.4
//     now           1.3    1.8    2.8    2.1    2.0    2.9    1.1
//
// (Two pictures of half the pixels each would cost the card as much, and are better on a surface with a cusp alone, whose horn runs out as far as before from any middle: 23∞ has 7.5 with one, as before, and 2.9 with two.)
//
//   coatPlace(model, made, mesh, home, { scale, side, handed, eye, own })   -> { from, lens, near } or null, in 1 to 12 ms
//        made: the mesh in parts (skin-print.js, skinParts, for the Quotient);  home: the shape's own;  scale: the screen's pixels to a unit of the figure's own;  side: the picture's, px;  handed: no copy is read that is a mirror image
//        eye: the way to the eye, in the mesh's own directions: what it sees counts for more;  own: the view to begin at, in which the figure's own sheet lies in the middle; null: the Pattern's
//        from: the view that the print is painted by;  lens: how many times nearer than the whole disc;  near: which copy each triangle is read off (nearCopies)
//   inkAsks(mesh, toPiece, piece, scale)   how many texels a side the fluid's ink would have to have on its piece { domHalf, walls } for one of them to lie over one px of the screen on half of the figure
//        toPiece: the motion from the shape's own disc, in which the mesh is laid, to the piece
//
// Pure: no DOM, no GL.

import { apply, inv, mul } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { RADIUS, SHARP, WITHIN, copiesOf, lensOf, samplesOf, toMiddle } from './fine-pictures.js';
import { nearCopies } from './printed-near.js';
import { geoMaxHexR } from './tile-walk.js';

/** The place is sought by so many triangles of the figure at the most, in so many copies all told. */
const ASKED = 160, PLACES = 24000;
/** From so many places of the surface; and the best of them goes on by steps so long, each half as long as the one before, until they are no longer than the last. */
const STARTS = 24, STEP = 0.35, LEAST = 0.05;
/** The six ways that a step may go. */
const WAYS = Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
/** What the eye sees counts as it is seen, aslant or straight; and what it does not, for so much of what it is on the figure: he turns that, and most of the time he has it as it opened. */
const AWAY = 0.15;
/** What it sees is told by a picture so many cells a side, in which every triangle stands by its middle: what lies more than so many cells behind the foremost there is not seen. (By its normal the band of f× was half unseen, which has two faces) */
const CELLS = 48, BEHIND = 2.5;
/** So far copies are looked for, by turns, until none can lie nearer than those that are found: of a small tile thousands lie within the last of these, and a walk to them takes 30 ms and more. */
const FAR = [1.2, 1.8, 2.6, 3.6, 4.6, 5.6, 6.6];

/** The place that lies s from c the way w. */
function beside(c, [x, y], s) {
  const d = Math.sinh(s);
  return apply(inv(toMiddle(c)), [d * x, d * y, Math.cosh(s)]);
}

/** Which of the samples the eye does not see. */
function hiddenOf({ pos, tri }, eye, samples) {
  const up = Math.abs(eye[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const a = cross(up, eye), b = cross(eye, a), w = Math.hypot(...a), along = (v, i, u) => v[i] * u[0] + v[i + 1] * u[1] + v[i + 2] * u[2];
  let far = 1e-9;
  for (let i = 0; i < pos.length; i++) far = Math.max(far, Math.abs(pos[i]));
  // (as wide as the longest way through a cube that holds it)
  const cell = (3.5 * far) / CELLS, front = new Float64Array(CELLS * CELLS).fill(-Infinity), at = [0, 0, 0];
  const cellOf = (v, i) => CELLS * Math.floor(along(v, i, b) / w / cell + CELLS / 2) + Math.floor(along(v, i, a) / w / cell + CELLS / 2);
  for (let i = 0; i < tri.length; i += 3) {
    for (let q = 0; q < 3; q++) at[q] = (pos[3 * tri[i] + q] + pos[3 * tri[i + 1] + q] + pos[3 * tri[i + 2] + q]) / 3;
    const c = cellOf(at, 0), d = along(at, 0, eye); if (d > front[c]) front[c] = d;
  }
  return samples.map(({ corner }) => front[cellOf(pos, 3 * corner)] - along(pos, 3 * corner, eye) > BEHIND * cell);
}

/** Each sample in all the copies that are near: three numbers to each, and where a sample's begin. */
function laidOut(samples, copies) {
  const from = new Uint32Array(samples.length + 1);
  samples.forEach(({ p }, i) => { from[i + 1] = from[i] + copies[p].length; });
  const at = new Float64Array(3 * from[samples.length]);
  samples.forEach(({ p, at: [x, y, z] }, i) => {
    let o = 3 * from[i];
    for (const M of copies[p]) { at[o++] = M[0] * x + M[1] * y + M[2] * z; at[o++] = M[3] * x + M[4] * y + M[5] * z; at[o++] = M[6] * x + M[7] * y + M[8] * z; }
  });
  return { from, at };
}

export function coatPlace(model, made, mesh, home, { scale, side, handed = false, eye = null, own = null }) {
  const { parts } = made, seen = own ?? model.st.view, wide = Math.min(1.6, geoMaxHexR(model.geo) || 1.6), to = eye && eye.map((v) => v / Math.hypot(...eye));
  let samples = samplesOf(made, mesh.pos, scale, ASKED, to), copies = null, nearest = [], far = 0;
  if (!samples.length) return null;
  if (to) hiddenOf(mesh, to, samples).forEach((is, i) => { if (is) samples[i].area *= AWAY; else Object.assign(samples[i], samples[i].flat); });
  // (how far all of it lies from the middle of now, each triangle in its nearest copy: no place that lies farther off can be better, and none of its copies is asked for)
  for (const R of FAR) {
    const found = copiesOf(model, parts, R, handed, seen); if (!found) continue;
    let whole = 1;
    copies = found;
    nearest = samples.map(({ p, at }) => {
      let best = Infinity, there = null;
      for (const M of copies[p]) { const h = M[6] * at[0] + M[7] * at[1] + M[8] * at[2]; if (h < best) { best = h; there = M; } }
      whole = Math.max(whole, best);
      return apply(there, at);
    });
    far = Math.acosh(whole);
    if (far + wide <= R) break;
  }
  if (!copies) return null;
  copies = copiesOf(model, parts, far + Math.min(far, 1.4) + 0.5, handed, seen) || copies;
  const many = samples.reduce((n, { p }) => n + copies[p].length, 0), every = Math.max(1, Math.ceil(many / PLACES));
  if (every > 1) { samples = samples.filter((_, i) => i % every === 0); nearest = nearest.filter((_, i) => i % every === 0); }
  const { from: first, at } = laidOut(samples, copies), high = new Float64Array(samples.length), px = RADIUS * side * SHARP;
  /**
   * What is left blurred with the picture's middle at c, each triangle read in the copy that lies nearest to it, and the picture as near as the farthest of them lets it be; and how high that one stands over the middle. (By the logarithm of
   * how far a px is drawn out: by itself the few triangles round a cone point, and those that nobody sees, had the say, and o33 and ooooooo had a quarter fewer px over all of the rest)
   */
  function left([x, y, z]) {
    let top = 1, sum = 0;
    for (let i = 0; i < samples.length; i++) {
      let h = Infinity;
      for (let o = 3 * first[i]; o < 3 * first[i + 1]; o += 3) { const d = z * at[o + 2] - x * at[o] - y * at[o + 1]; if (d < h) h = d; }
      high[i] = h; if (h > top) top = h;
    }
    const lens = lensOf(1.02 * top);
    for (let i = 0; i < samples.length; i++) { const w = (samples[i].long * (1 + high[i])) / (px * lens); if (w > 1) sum += samples[i].area * Math.log(w); }
    return { sum, top };
  }
  let middle = [0, 0, 1], best = left(middle);
  const tries = (c) => { const now = left(c), is = now.sum < best.sum - 1e-9; if (is) { middle = c; best = now; } return is; };
  for (let k = 0; k < STARTS; k++) tries(nearest[Math.floor((k * nearest.length) / STARTS)]);
  for (let s = STEP; s > LEAST;) { const c = middle; let goes = false; for (const w of WAYS) goes = tries(beside(c, w, s)) || goes; if (!goes) s /= 2; }
  const from = middle[2] > 1 ? mul(toMiddle(middle), seen) : seen, near = nearCopies(model, null, mesh, home, made, handed, from, Math.acosh(best.top) + wide + 0.1);
  return near && { from, near, lens: Math.max(1, Math.min(20, WITHIN / Math.tanh(near.reach / 2))) };
}

export function inkAsks({ pos, uv, tri }, toPiece, piece, scale) {
  const places = new Float64Array((3 * uv.length) / 2);
  for (let i = 0; i < uv.length / 2; i++) { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, k = 1 / Math.max(1e-9, 1 - r); places[3 * i] = 2 * x * k; places[3 * i + 1] = 2 * y * k; places[3 * i + 2] = (1 + r) * k; }
  // (all texels are as wide on the grid, which lies in Poincaré's disc: on the surface one is 1 + cosh D times as wide as there, D from the middle of the piece)
  const list = samplesOf({ tri, places, parts: [{ first: 0, count: tri.length, from: 0 }] }, pos, scale, ASKED).map(({ area, long, at }) => ({ area, asks: long * (1 + foldPoint(piece, apply(toPiece, at)).q[2]) })).sort((a, b) => a.asks - b.asks);
  if (!list.length) return 0;
  // (by half of the figure and not by the mean of it: round a cone point a few triangles are drawn out twenty times as far as the others)
  let half = 0.5 * list.reduce((sum, { area }) => sum + area, 0);
  return (piece.domHalf[0] + piece.domHalf[1]) * list.find(({ area }) => (half -= area) <= 0).asks;
}
