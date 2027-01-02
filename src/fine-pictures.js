// fine-pictures.js — the sharp pictures that a printed surface of the hyperbolic plane is read off once it has come to rest.
//
// A print that is a picture, and no rule (skin-print.js), is painted off the screen, and the figure reads it there, each
// triangle in the copy nearest the picture's middle (printed-near.js). In a picture of the disc a unit of the plane has
// 1 / (1 + cosh D) of the radius's pixels at D from the middle, and a surface cut open runs far out: 2.5 on oo, 4.1 on ooo.
// So however many pixels the picture has, the far ends of the surface have few of them. How many pixels of the screen one
// pixel of the picture covers, on his laptop (a picture 2048 px wide, a figure 1700 px tall; half of the surface, nine
// tenths, 99 % of it are under the number):
//
//                 one picture          two               three             four
//     oo        2.0   2.9   4.5    1.3  1.6  2.2     1.0  1.3  1.5     0.9  1.2  1.4
//     ooo       3.8  10.1  21.5    1.8  3.1  4.9     1.2  1.9  2.3     1.1  1.5  2.2
//
// His notes: "it's actually quite blurry and pixelated" (Tue 22 Dec 2026, 12:02), and of ooo at the cuts "the rendering feels
// of low quality" (Wed 23 Dec 2026, 19:36). So once nothing moves the print is painted a few times more, each time about another place of
// the surface and as near as what is read there lets it be, and each triangle is read in the picture that has the most pixels for
// it. (Where every copy of the surface is alike: printed-near.js. While a print runs, or a slider is held, the one picture does.)
//
//   finePlaces(model, made, mesh, { scale, side, most, handed })   steps -> { pictures, blur, one } or null: where the pictures are to stand
//                      made: the mesh in parts (skin-print.js, skinParts, for the Quotient); scale: the screen's pixels to a unit of the
//                      figure's own; side: the picture's, px; most: no more pictures than this; handed: no copy is read that is a mirror image, for the print has other colours there (pebbles.js, turnsInk).
//                      pictures: [{ from, lens }], from: the view that the print is painted by, lens: how many times nearer than the whole disc.
//                      blur: the screen's pixels to one of the pictures', by and large (none counts for less than SHARP); one: with one picture
//   fineParts(model, made, pictures, painted, handed)      steps -> { tri, places, parts: [{ first, count, start, from, picture, read }], pictures }
//                      the triangles sorted by the picture and the copy they are read in. read: from the part's own frame to that picture.
//                      The pictures come back with the lens that takes in all that is read there (painted: they stand as they are, and another mesh is read in them)
//
// Pure: no DOM, no GL.

import { det, inv, mul } from './hyp.js';
import { geoMaxHexR, tilesAbout } from './tile-walk.js';
import { areaOfState } from './tree.js';

/** The picture's radius, of its side: what gl3-printed.js reads it by (sampleAt). */
export const RADIUS = 0.47;
/** Sharp: so many of the screen's pixels to one of the picture's. */
export const SHARP = 1.1;
/** Another picture has to take away so much of what one picture leaves blurred, or there is no other. */
const WORTH = 0.05;
/** The places are chosen by so many triangles of the figure (fewer where each of them has many copies to look at: so many looks in all), and each new picture is tried about so many of them, this wide. */
const ASKED = 800, LOOKS = 120000, TRIED = 14, WIDTHS = [0.35, 0.6, 0.9, 1.2, 1.5, 1.8, 2.2, 2.6];
/** So many copies of the surface's hexagons are looked at, at the most. */
const COPIES = 2400;
/** So many looks at a copy make one step (a third of a millisecond, or thereabouts). */
const STEP = 30000;
/** What is read in a picture stands so far within its rim (a band has half its width beyond the place it is read at). */
export const WITHIN = 0.985;

const keyOf = ({ start }) => 2 * start.at[0] + (start.at[2] & 1);
/** The motion that brings the place c to the middle. */
export function toMiddle([x, y, z]) {
  const k = 1 / (1 + z);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
}
/** How many times nearer than the whole disc a picture is that ends at a place so high over its middle (the cosh of its distance). */
export const lensOf = (h) => Math.min(20, Math.sqrt((h + 1) / Math.max(1e-6, h - 1)));

/**
 * For each part, the copies of its hexagon whose middle stands within R of the picture's, as the view stands (or `from`, the view of another picture): nine numbers to each. null: one of them has none so near.
 * handed: those alone that lie as the surface's own does. Where its way begins says how that is (skinStart), with the view in it as the copies have it. The frame that a part is told in does not say it: that of a
 * surface which is cut is its hexagon's own, and until Thu 24 Dec 2026 half of 22∗i was read in mirror images for it, and its points changed their colours as the page came to rest.
 */
export function copiesOf(model, parts, R, handed, from = null) {
  const { geo } = model, by = new Map(parts.map((p) => [keyOf(p), []])), area = areaOfState(model.st);
  // (a surface that is all funnel, ff, has no area of its own, and its copies stand in one row)
  const most = area > 1e-9 ? Math.acosh(1 + (COPIES * area) / geo.hex.length / (2 * Math.PI)) : R;
  for (const t of tilesAbout(model, Math.cosh(Math.min(R, most)), from, 2 * COPIES)) if (t && t.y >= 0) by.get(2 * t.y + (t.par ? 1 : 0))?.push(t.M);
  const out = parts.map((p) => { const l = by.get(keyOf(p)); return handed ? l.filter((M) => det(M) < 0 === !!p.start.at[1]) : l; });
  return out.every((l) => l.length) ? out : null;
}

const lor = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = ([x, y, z]) => { const n = Math.sqrt(z * z - x * x - y * y); return n > 0 ? [x / n, y / n, z / n] : null; };
/** So many triangles of the mesh as the places are chosen by: the part each lies in, its middle there, how large it is on the figure, how many of the screen's pixels a unit of the plane has there, the way it has the most, and one of its corners. With an `eye`, the way to it, also how large it is seen from there and how many pixels a unit has so (flat). */
export function samplesOf({ tri, places, parts }, pos, scale, asked, eye = null) {
  const every = Math.max(1, Math.ceil(tri.length / 3 / asked)), out = [];
  parts.forEach(({ first, count, from }, p) => {
    for (let i = first; i < first + count; i += 3 * every) {
      const v = [tri[i], tri[i + 1], tri[i + 2]], q = v.map((j) => { const o = 3 * (from + j); return [places[o], places[o + 1], places[o + 2]]; });
      const at = unit([0, 1, 2].map((k) => q[0][k] + q[1][k] + q[2][k]));
      if (!at) continue;
      // (its sides, laid in the plane that touches the hyperbolic one at its middle)
      const flat = q.map((x) => { const c = lor(x, at); return x.map((t, k) => t + c * at[k]); }), P = v.map((j) => [pos[3 * j], pos[3 * j + 1], pos[3 * j + 2]]);
      const a = less(flat[1], flat[0]), b = less(flat[2], flat[0]), A = less(P[1], P[0]), B = less(P[2], P[0]);
      const aa = lor(a, a), ab = lor(a, b), bb = lor(b, b), AA = dot(A, A), AB = dot(A, B), BB = dot(B, B), d = aa * bb - ab * ab, D = AA * BB - AB * AB;
      if (!(d > 1e-16) || !(D > 0)) continue;
      /** By what is seen of its two sides: its area, and how far a unit of the plane goes at the most. */
      const by = (AA, AB, BB) => { const D = Math.max(0, AA * BB - AB * AB), tr = (bb * AA - 2 * ab * AB + aa * BB) / d; return { area: Math.sqrt(D), long: Math.sqrt((tr + Math.sqrt(Math.max(0, tr * tr - 4 * D / d))) / 2) * scale }; };
      const u = eye ? dot(A, eye) : 0, w = eye ? dot(B, eye) : 0;
      out.push({ p, at, ...by(AA, AB, BB), flat: eye && by(AA - u * u, AB - u * w, BB - w * w), corner: v[0], k: 0, h: 1, x: null });
    }
  });
  return out;
}

/** The sample's middle in the copy that stands lowest over the place c. */
function lowest({ p, at: [x, y, z] }, copies, c) {
  let best = Infinity, M0 = null;
  for (const M of copies[p]) {
    const h = c[2] * (M[6] * x + M[7] * y + M[8] * z) - c[0] * (M[0] * x + M[1] * y + M[2] * z) - c[1] * (M[3] * x + M[4] * y + M[5] * z);
    if (h < best) { best = h; M0 = M; }
  }
  return [best, [M0[0] * x + M0[1] * y + M0[2] * z, M0[3] * x + M0[4] * y + M0[5] * z, M0[6] * x + M0[7] * y + M0[8] * z]];
}

export function* finePlaces(model, made, mesh, { scale, side, most, handed = false }) {
  let copies = null;
  for (const R of [3.6, 4.6, 5.6, 6.6]) if ((copies = copiesOf(model, made.parts, R, handed))) break;
  if (!copies) return null;
  const px = RADIUS * side, manyOf = () => copies.reduce((s, l) => s + l.length, 0) / copies.length;
  let samples = samplesOf(made, mesh.pos, scale, ASKED), looks = 0;
  if (!samples.length) return null;
  yield;
  /** After so many looks more: is it time for a rest? */
  const tired = (s) => (looks += copies[s.p].length) > STEP && !(looks = 0);
  /** How much is left to be sharper of a sample whose place stands h over the middle of a picture so many times nearer than the disc. */
  const left = (s, h, lens) => s.area * Math.max(0, Math.log((s.long * (1 + h)) / (px * lens * SHARP)));
  /** Each sample is read in the picture that has the most pixels for it, of those that reach to it; what is left then, all told. */
  function* share(pictures) {
    let sum = 0;
    for (const s of samples) {
      let best = Infinity;
      for (let k = 0; k < pictures.length; k++) {
        const q = pictures[k], [h, x] = lowest(s, copies, q.middle);
        if (tired(s)) yield;
        if (h > q.high) continue;
        const w = (1 + h) / q.lens;
        if (w < best) { best = w; s.k = k; s.h = h; s.x = x; }
      }
      s.left = best < Infinity ? left(s, s.h, pictures[s.k].lens) : 9 * s.area;
      sum += s.left;
    }
    return sum;
  }
  const picture = (middle, high) => ({ middle, high, lens: lensOf(high) });
  /** Each picture about the middle of what is read in it, and no wider than that: as long as less is left by it. */
  function* settled(pictures) {
    let sum = yield* share(pictures);
    for (let round = 0; round < 3; round++) {
      const next = pictures.map((q, k) => {
        const mine = samples.filter((s) => s.k === k);
        if (!mine.length) return null;
        const t = [0, 0, 0];
        for (const { x, area, long } of mine) for (let i = 0; i < 3; i++) t[i] += area * long * x[i];
        const middle = unit(t) || q.middle;
        return picture(middle, 1.02 * Math.max(...mine.map(({ x }) => -lor(x, middle))));
      }).filter(Boolean), now = yield* share(next);
      if (!(now < sum)) { yield* share(pictures); break; }
      pictures = next; sum = now;
    }
    return { pictures, sum, much: pictures.map((_, k) => samples.reduce((a, s) => a + (s.k === k ? s.area : 0), 0)) };
  }
  // (one for the whole surface: about its own middle, as near as it can be)
  let whole = 1;
  for (const s of samples) { const [h, x] = lowest(s, copies, [0, 0, 1]); s.x = x; s.k = 0; whole = Math.max(whole, h); if (tired(s)) yield; }
  copies = copiesOf(model, made.parts, Math.acosh(whole) + Math.min(Math.acosh(whole), 2.6) + 0.5, handed) || copies;
  yield;
  const every = Math.max(1, Math.ceil((samples.length * manyOf()) / LOOKS));
  samples = samples.filter((_, i) => i % every === 0);
  const all = samples.reduce((s, x) => s + x.area, 0);
  let got = yield* settled([picture([0, 0, 1], 1.02 * whole)]);
  const first = got.sum;
  while (got.pictures.length < most && got.sum > WORTH * all) {
    // (about the places that are the most blurred now, one here and one there, as wide as is best)
    const worst = [...samples].sort((a, b) => b.left - a.left), step = Math.max(1, Math.floor((0.5 * worst.length) / TRIED));
    let best = null;
    for (let t = 0; t < TRIED; t++) {
      const middle = worst[Math.min(worst.length - 1, t * step)].x, gain = new Float64Array(WIDTHS.length);
      for (const s of samples) {
        const [h] = lowest(s, copies, middle);
        for (let i = 0; i < WIDTHS.length; i++) { const high = Math.cosh(WIDTHS[i]); if (h <= high) gain[i] += Math.max(0, s.left - left(s, h, lensOf(high))); }
        if (tired(s)) yield;
      }
      gain.forEach((g, i) => { if (!best || g > best.g) best = { g, middle, high: Math.cosh(WIDTHS[i]) }; });
    }
    const next = yield* settled([...got.pictures, picture(best.middle, best.high)]);
    if (got.sum - next.sum < WORTH * first) break;
    got = next;
  }
  return { pictures: got.pictures.map(({ middle, lens }, k) => ({ from: mul(toMiddle(middle), model.st.view), lens, much: got.much[k] / all })), blur: Math.exp(got.sum / all) * SHARP, one: Math.exp(first / all) * SHARP };
}

export function* fineParts(model, made, pictures, painted = false, handed = false) {
  const { tri, places, parts } = made, { geo, st: { view } } = model, home = inv(view), K = pictures.length;
  // (the pictures' middles as the view stands now, and how high over them the farthest place stood that they are to have)
  const middles = pictures.map(({ from }) => { const M = mul(view, inv(from)); return [M[2], M[5], M[8]]; }), high = pictures.map(({ lens }) => { const l = lens * lens; return (l + 1) / Math.max(1e-9, l - 1); });
  const far = Math.max(...middles.map((c, k) => Math.acosh(Math.max(1, c[2])) + Math.acosh(Math.min(80, high[k]))));
  const copies = copiesOf(model, parts, far + 0.5, handed) || copiesOf(model, parts, far + 2, handed);
  if (!copies) return null;
  yield;
  const n = tri.length / 3, of = new Uint32Array(n), runs = [], tops = pictures.map(() => 1 + 1e-6), wide = geoMaxHexR(geo);
  let since = 0;
  /**
   * None of the pictures reaches a triangle, as the last of a spike or of a crown's point, which nobody was asked about as they were chosen. So one of them is made wide enough: the one that loses the least by it, by how much of the figure is read in it (much). Where they are
   * painted already it is read in the nearest. (Until Thu 31 Dec 2026 that was the one that was made wider, whatever else it had: for two triangles by the point of 22∗∞ the picture with nearly half of its closed shape in it was as wide as the disc, and had 7 px of the
   * laptop's screen to one of its own, for 1.4)
   */
  const reach = high.slice();
  function widened(pairs, over, a, b, c) {
    let least = Infinity, at = 0, top = 0;
    for (let q = 0; q < pairs.length; q++) {
      const { k } = pairs[q], [u, v, w] = [over[3 * q], over[3 * q + 1], over[3 * q + 2]];
      const h = Math.max(u * places[a] + v * places[a + 1] + w * places[a + 2], u * places[b] + v * places[b + 1] + w * places[b + 2], u * places[c] + v * places[c + 1] + w * places[c + 2]);
      const loss = (painted ? 0 : (pictures[k].much ?? 1) * Math.log(lensOf(reach[k]) / lensOf(Math.max(reach[k], h)))) + 1e-9 * h;
      if (loss < least) { least = loss; at = q; top = h; }
    }
    const { k } = pairs[at]; reach[k] = Math.max(reach[k], top);
    return at;
  }
  for (let p = 0; p < parts.length; p++) {
    // (the sheet of a surface that is all funnel has no hexagon, and no middle by which its copies could be told to be far from a picture)
    const { first, count, start, from } = parts[p], mid = geo.hex[start.at[0]]?.centre, seen = new Map();
    // (how high a place stands over the middle of a picture, in a copy, as three numbers: for those copies that come near the picture)
    const pairs = [];
    for (const M of copies[p]) middles.forEach((c, k) => {
      const row = [0, 1, 2].map((i) => c[2] * M[6 + i] - c[0] * M[i] - c[1] * M[3 + i]), h = mid ? row[0] * mid[0] + row[1] * mid[1] + row[2] * mid[2] : 1;
      if (K === 1 || Math.acosh(Math.max(1, h)) < Math.acosh(high[k]) + wide + 0.2) pairs.push({ M, k, row });
    });
    const m = pairs.length, over = new Float64Array(3 * m), lens = new Float64Array(m), most = new Float64Array(m);
    pairs.forEach(({ row, k }, q) => { over.set(row, 3 * q); lens[q] = pictures[k].lens; most[q] = 1.03 * high[k]; });
    for (let i = first; i < first + count; i += 3) {
      const a = 3 * (from + tri[i]), b = 3 * (from + tri[i + 1]), c = 3 * (from + tri[i + 2]);
      const x = places[a] + places[b] + places[c], y = places[a + 1] + places[b + 1] + places[c + 1], z = places[a + 2] + places[b + 2] + places[c + 2], len = Math.sqrt(Math.max(1e-12, z * z - x * x - y * y));
      let best = Infinity, at = -1;
      for (let q = 0, o = 0; q < m; q++, o += 3) {
        const h = over[o] * x + over[o + 1] * y + over[o + 2] * z, w = (len + h) / lens[q];
        if (w < best && h <= most[q] * len) { best = w; at = q; }
      }
      if (at < 0) { at = widened(pairs, over, a, b, c); since += m; }
      let run = seen.get(at);
      if (run === undefined) { run = runs.length; seen.set(at, run); runs.push({ from, start, M: pairs[at].M, picture: pairs[at].k, first: 0, count: 0 }); }
      of[i / 3] = run; runs[run].count += 3;
      const o = 3 * at, k = pairs[at].k;
      for (const e of [a, b, c]) { const h = over[o] * places[e] + over[o + 1] * places[e + 1] + over[o + 2] * places[e + 2]; if (h > tops[k]) tops[k] = h; }
      if (++since > 1500) { since = 0; yield; }
    }
  }
  // (one picture after another, so that the card is told of each once; and none that nothing is read in)
  const read = pictures.map((_, k) => painted || runs.some((r) => r.picture === k)), named = read.map((_, k) => read.slice(0, k).filter(Boolean).length);
  const order = runs.map((_, i) => i).sort((a, b) => runs[a].picture - runs[b].picture || a - b), out = new tri.constructor(tri.length), put = [];
  let first = 0;
  for (const i of order) { runs[i].first = put[i] = first; first += runs[i].count; }
  for (let i = 0; i < n; i++) { const o = put[of[i]]; out[o] = tri[3 * i]; out[o + 1] = tri[3 * i + 1]; out[o + 2] = tri[3 * i + 2]; put[of[i]] += 3; }
  return {
    tri: out, places,
    pictures: painted ? pictures : pictures.map(({ from }, k) => ({ from, lens: Math.max(1, WITHIN * lensOf(tops[k])) })).filter((_, k) => read[k]),
    parts: order.map((i) => { const { from, start, M, first: f, count, picture: k } = runs[i]; return { from, first: f, count, start, picture: named[k], read: mul(pictures[k].from, mul(home, M)) }; }),
  };
}
