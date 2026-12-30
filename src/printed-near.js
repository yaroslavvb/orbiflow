// printed-near.js — a printed surface read off the copies nearest the middle of the Pattern's picture.
//
// The Quotient and the Pants are rules, and the Surface asks them for each of its pixels (skin-print.js). The other prints
// are pictures: the Pattern's own painters draw them on a stage off the screen, and the Surface reads them there
// (torus-print.js). In a picture of the hyperbolic plane a unit has ever fewer pixels toward the rim: whatever the disc's
// chart, across the radius it has H / sinh D of them at D from the middle, H half the stage. A surface cut open lies far out:
// oo as far as 3.4, where the picture had a seventh of the pixels that the figure shows, and ooo 4.7.
//
// But the pattern is the same in every copy of the surface. So each triangle of the figure is read where its own copy stands
// nearest the middle, and the picture is drawn only as large as those reach: oo 2.5 to 2.7, ooo 4.1 to 4.5. (Not where the
// copies differ, by an assignment of colours and times: torus-print.js asks.)
//
//   nearCopies(model, rule, mesh, home, ready, handed, seen, within)   -> { tri, places, parts: [{ first, count, start, from, at }], reach }
//        the mesh in parts, as skinParts lays it (ready: it is in parts already, as a shape that is cut is: body-figure.js) (from: where a part's places begin), its triangles sorted by the copy they are
//        read off. at: from the part's own frame to the model's home frame, at that copy. reach: how far from the middle of
//        the picture, as the view stands, the farthest of them lies. handed: no copy is read that is a mirror image, for such a one has other colours (pebbles.js, turnsInk).
//        seen: the view by which the picture is drawn, where that is none of the Pattern's (coat-place.js);  within: how far from its middle the copies are to be looked for first, where it is known that none is needed from farther off
//
// Pure: no DOM, no GL.

import { apply, det, inv, mul } from './hyp.js';
import { tilesAbout } from './tile-walk.js';
import { skinParts } from './skin-print.js';

/** The copies that are asked, by how far from the middle of the picture they stand. More are sought where one of the hexagons has none so near. */
const FAR = [3.6, 4.6, 5.6, 6.6];

export function nearCopies(model, rule, mesh, home, ready = null, handed = false, seen = null, within = 0) {
  const made = ready || skinParts(rule, mesh, home), { tri, places } = made, back = inv(seen ?? model.st.view);
  // (of which hand the surface's own copy is there is told by where its way begins, with the view in it as the copies have it: fine-pictures.js, copiesOf)
  const key = (y, side, over) => 4 * y + 2 * side + (handed && over ? 1 : 0), wanted = made.parts.map(({ start }) => key(start.at[0], start.at[2] & 1, start.at[1]));
  let by = null;
  for (const R of within > 0 ? [within, ...FAR] : FAR) {
    by = new Map();
    for (const t of tilesAbout(model, Math.cosh(R), seen)) if (t && t.y >= 0) { const k = key(t.y, t.par ? 1 : 0, det(t.M) < 0), l = by.get(k); if (l) l.push(t.M); else by.set(k, [t.M]); }
    if (wanted.every((k) => by.has(k))) break;
  }
  if (!wanted.every((k) => by.has(k))) return null;
  const of = new Uint16Array(tri.length / 3), runs = [], stood = { runs: 0, far: 1 };
  made.parts.forEach(({ first, count, start, from }, k) => {
    const list = by.get(wanted[k]), up = new Float64Array(3 * list.length), runOf = new Int32Array(list.length).fill(-1);
    list.forEach((M, j) => { up[3 * j] = M[6]; up[3 * j + 1] = M[7]; up[3 * j + 2] = M[8]; });
    choose(tri, places, first, first + count, 3 * from, up, runOf, of, stood);
    runOf.forEach((run, j) => { if (run >= 0) runs[run] = { from, start, M: list[j] }; });
  });
  const counts = new Int32Array(runs.length), firsts = new Int32Array(runs.length), out = sorted(tri, of, counts, firsts);
  return { tri: out, places, parts: runs.map(({ from, start, M }, k) => ({ from, first: firsts[k], count: counts[k], start, at: mul(back, M) })), reach: Math.acosh(stood.far) };
}
// (The two loops over the triangles have numbers alone, and are functions of their own: a slider asks for all of them again in each picture, and so the engine has them fast from the first ones on)
/**
 * Which copy each of a part's triangles is read off: the one in which its middle stands nearest over the picture's, by the least height; of two that have it at one height the first. up: what gives the height of a place in each copy,
 * three numbers. `of` is told the run of each triangle: the copies are numbered as they come, runOf, after those of the parts before (stood.runs); and stood.far, how high the farthest place stands.
 *
 * Its neighbour's copy is asked first, and beside that only those that can have it nearer still: each copy has one place of the part over the picture's middle, and one whose place is twice as far from the neighbour's as the triangle
 * is, or farther, is no nearer to the triangle than that. (A dozen copies stand about, and one to three of them are asked. Until Wed 30 Dec 2026 it was all of them for each triangle, a quarter of all that a slider had 5555 work out)
 */
function choose(tri, places, first, end, base, up, runOf, of, stood) {
  const known = [besideOf(up, 0)], n = runOf.length - 1;
  let { runs, far } = stood, at = 0, { its, apart } = known[0];
  for (let i = first, t = first / 3; i < end; i += 3, t++) {
    const a = base + 3 * tri[i], b = base + 3 * tri[i + 1], c = base + 3 * tri[i + 2];
    const ax = places[a], ay = places[a + 1], az = places[a + 2], bx = places[b], by = places[b + 1], bz = places[b + 2], cx = places[c], cy = places[c + 1], cz = places[c + 2];
    const x = ax + bx + cx, y = ay + by + cy, z = az + bz + cz, long = z * z - x * x - y * y;
    let best = up[3 * at] * x + up[3 * at + 1] * y + up[3 * at + 2] * z, to = at;
    // (cosh of twice as far, and a little more, for the last digits)
    const twice = long > 0 ? 2.000002 * best * best / long - 0.999999 : Infinity;
    for (let k = 0; k < n && apart[k] < twice; k++) {
      const j = its[k], h = up[3 * j] * x + up[3 * j + 1] * y + up[3 * j + 2] * z;
      if (h < best || (h === best && j < to)) { best = h; to = j; }
    }
    if (to !== at) { at = to; ({ its, apart } = known[at] ??= besideOf(up, at)); }
    if (runOf[at] < 0) runOf[at] = runs++;
    of[t] = runOf[at];
    // (the heights of its corners come to `best` together, and none is under 1: most triangles have none that can be the highest)
    if (best <= far + 1.9) continue;
    const p = up[3 * at], q = up[3 * at + 1], r = up[3 * at + 2], ha = p * ax + q * ay + r * az, hb = p * bx + q * by + r * bz, hc = p * cx + q * cy + r * cz;
    if (ha > far) far = ha;
    if (hb > far) far = hb;
    if (hc > far) far = hc;
  }
  stood.runs = runs; stood.far = far;
}
/** The other copies by how far the place that each has over the picture's middle lies from that of the copy k, the nearest first: their numbers, and cosh of how far. */
function besideOf(up, k) {
  const n = up.length / 3 - 1, its = new Int32Array(n), apart = new Float64Array(n), p = up[3 * k], q = up[3 * k + 1], r = up[3 * k + 2];
  for (let j = 0, m = 0; j <= n; j++) {
    if (j === k) continue;
    const far = r * up[3 * j + 2] - p * up[3 * j] - q * up[3 * j + 1];
    let i = m++;
    for (; i > 0 && apart[i - 1] > far; i--) { apart[i] = apart[i - 1]; its[i] = its[i - 1]; }
    apart[i] = far; its[i] = j;
  }
  return { its, apart };
}
/** The triangles run by run: where each run begins, and how many numbers it has. */
function sorted(tri, of, counts, firsts) {
  const out = new tri.constructor(tri.length);
  for (let i = 0; i < of.length; i++) counts[of[i]] += 3;
  for (let k = 1; k < firsts.length; k++) firsts[k] = firsts[k - 1] + counts[k - 1];
  const put = firsts.slice();
  for (let i = 0, j = 0; i < of.length; i++, j += 3) { const o = put[of[i]]; out[o] = tri[j]; out[o + 1] = tri[j + 1]; out[o + 2] = tri[j + 2]; put[of[i]] = o + 3; }
  return out;
}

/** How high a place of a printed mesh stands over the middle of the picture (cosh of how far it lies from there), as it is laid in the mesh's own disc: M from there to the picture. */
const heightOf = (uv, i, M) => { const x = uv[i], y = uv[i + 1], r = x * x + y * y; return (2 * M[6] * x + 2 * M[7] * y + M[8] * (1 + r)) / Math.max(1e-9, 1 - r); };
/** How far from the middle of the picture they all lie at the most. */
export function reachOf({ uv }, M) {
  let far = 1;
  for (let i = 0; i < uv.length; i += 2) { const h = heightOf(uv, i, M); if (h > far) far = h; }
  return Math.acosh(far);
}
/** Does one of them lie farther than `reach`, by more than `more`? (A slider asks it in each picture, and one of the first places that do says so) */
export function reachesPast({ uv }, M, reach, more) {
  let far = 1;
  if (reach < Math.acosh(far) - more) return true;
  for (let i = 0; i < uv.length; i += 2) { const h = heightOf(uv, i, M); if (h > far) { far = h; if (reach < Math.acosh(far) - more) return true; } }
  return false;
}
