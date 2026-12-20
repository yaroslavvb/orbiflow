// pants-flat.js — the Pants layer on the flat surfaces that a cut parts into two pairs of pants.
//
// His note, typed Sat 19 Dec 2026 once the layer was on the page: "why don't I have this view showing up for *2222?
// Pairs of pants should apply here no?" They do: the layer had been listed on the hyperbolic surfaces alone, because
// it drew the pairs of pants of their tree (tree.js), and a flat surface has no such tree. Three flat surfaces have
// four ends, and so two pairs of pants:
//   2222    the pillow (flat.js): four cone points. A cut round two of them leaves two pairs of pants, each a tube
//           folded flat at one end.
//   ∗2222   a rectangle of mirrors (euclidean.js): four corners. An arc from one side to the opposite one leaves two
//           rectangles, each with two corners and the arc: the halves of the pillow's two pairs of pants.
//   2∗22    a cone point and two corners: an arc round the cone point parts it from the two corners.
// Every other flat surface is one pair of pants (632, 22∗), a mirror's polygon that nothing cuts (∗632, 4∗2), a tube
// (o, ∗∗, ××) or a strip, and the layer is not listed there (pants-cuts.js, hasPants).
//
// A cut of a flat surface is a straight line and its pieces are bands, so nothing is searched for and nothing can be
// refused: every cut is a formula, and it moves without a leap under the surface's Length and Twist.
//   2222    own: round the pillow, where its waist is; linked: round a cone point of the one fold and one of the
//           other; cross: round the other such pair. In the lattice of the pattern (v1 once round the waist, v2 from
//           fold to fold and back) they are the closed straight lines of the classes v1, v2 and v1 + v2.
//   ∗2222   own: the arc that runs along the side whose length the slider sets; across: the arc across it.
//   2∗22    the same two, each an arc that leaves the cone point between its two halves.
//
// What is drawn. As on the hyperbolic surfaces: each pair of pants in its colour, the cut in ink. A pair of pants has
// a front and a back, in two tones, except where a mirror of the surface carries the one onto the other: there it has
// one tone (pants-print.js, toned), and the mirrors are drawn as thin lines, or ∗2222 cut in two would be plain
// stripes with no rectangle in them.
//
// The strands are laid as the flat painters take every print: one entry for each feature, round its model point, and
// the painters carry it to every copy of the feature (pattern.js, collars). A feature's entry is the part of the
// pieces that lies nearest it: a rectangle, its sides along the cut and across it.
//
//   hasPantsFlat(m)           is m one of the three
//   pantsCutNamesFlat(m)      the stops of the slider
//   pantsOfFlat(m, cut)       the layer's strands: [entry for each feature], with .cut
//   pantsInfoFlat(m, cut)     { cut, cuts, pants, pieces }
//   flatCells(m, cut)         the same as plain numbers, for the tests: every feature's rectangle

import { AREA, modelOf } from './flat.js';
import { PANTS_PALETTE, PANTS_INK, CUT_RIB, CUT_WMAX, MIRROR_RIB, MIRROR_WMAX } from './pants-look.js';

const PILLOW_CUTS = Object.freeze(['own', 'linked', 'cross']);
const PLATE_CUTS = Object.freeze(['own', 'across']);
/** A pillow's cuts as classes of the pattern's lattice: p times round the waist and q times from fold to fold and back. */
const CLASS = Object.freeze({ own: [1, 0], linked: [0, 1], cross: [1, 1] });

const isPillow = (m) => !!m && m.kind === 'E' && !m.euclid && !!m.st && Array.isArray(m.st.pair);
const isPlate = (m) => !!m && m.kind === 'E' && !!m.euclid && !!m.st && (m.st.key === '*2222' || m.st.key === '2*22');
export const hasPantsFlat = (m) => isPillow(m) || isPlate(m);
export const pantsCutNamesFlat = (m) => (isPillow(m) ? PILLOW_CUTS : isPlate(m) ? PLATE_CUTS : []);

// ---- the cells: for every feature the rectangle of the pieces that lies round it

/**
 * Every feature's cell for a cut, as numbers:
 *   { c: the feature's point (in the coordinates its entry is laid in), e, n: unit directions along the cut and
 *     across it, he, hn: half the cell's length along each, piece: 0 or 1 (which pair of pants),
 *     front: +1 or -1 for a pair of pants in two tones (its front lies in the quarters (+e,+n) and (-e,-n), or in the
 *     other two), 0 for one tone, mirrors: 'axes' (the two lines through c), 'walls' (the two walls across e) or null }
 * The cut lies on the two walls across n. A cell's neighbours along e are cells of the same pair of pants, with the
 * same tones on either side of the wall between them.
 */
export function flatCells(m, cut = 'own') {
  if (isPillow(m)) {
    const st = m.st, mo = modelOf(st), [p, q] = CLASS[cut] || CLASS.own;
    const w = [p * mo.v1[0] + q * mo.v2[0], p * mo.v1[1] + q * mo.v2[1]], len = Math.hypot(w[0], w[1]);
    const e = [w[0] / len, w[1] / len], n = [-e[1], e[0]], he = len / 4, hn = AREA / len / 2;
    // (the cone points stand at half the lattice's points: 0, v1/2, v2/2 and (v1 + v2)/2, in this order. A closed
    // line of the class (p, q) through the first runs through the one at (p v1 + q v2)/2 too, and through no other.)
    const order = [st.pair[0], st.pair[1], st.other[0], st.other[1]], partner = (p & 1) + 2 * (q & 1);
    const rows = [[0, partner], [1, 2, 3].filter((i) => i !== partner)], cells = new Array(4);
    rows.forEach((row, r) => row.forEach((i, k) => {
      const f = order[i];
      cells[f] = { c: [mo.pts[f][0], mo.pts[f][1]], e, n, he, hn, piece: r, front: (k === 0 ? 1 : -1) * (r === 0 ? 1 : -1), mirrors: null };
    }));
    return cells;
  }
  if (!isPlate(m)) return [];
  const st = m.st, across = cut === 'across', a = st.len, X = [1, 0], Y = [0, 1], NX = [-1, 0];
  const e = across ? Y : X, n = across ? NX : Y;
  if (st.key === '*2222') {
    // (the corners k0 (0,0), k1 (a,0), k2 (a,b), k3 (0,b): the surface's own arc, y = b/2, parts the first two from
    // the last two; the arc across it, x = a/2, parts k0 and k3 from k1 and k2)
    const b = AREA / a, piece = across ? [0, 1, 1, 0] : [0, 0, 1, 1];
    return piece.map((r) => ({ c: [0, 0], e, n, he: across ? b / 2 : a / 2, hn: across ? a / 2 : b / 2, piece: r, front: 0, mirrors: 'axes' }));
  }
  // (2∗22: the cone point at (a/2, b/2) in a rectangle of mirrors a by b whose corners are k0, k1 in turn. The own arc
  // is the pair of lines y = b/4 and y = 3b/4, one arc of length a on the surface; the arc across is x = a/4 and
  // x = 3a/4. Either leaves the corners in one piece and the cone point in the other, between its two halves.)
  const b = (2 * AREA) / a, he = across ? b / 2 : a / 2, hn = across ? a / 4 : b / 4;
  const corner = { c: [0, 0], e, n, he, hn, piece: 0, front: 0, mirrors: 'axes' };
  return [{ c: [0, 0], e, n, he, hn, piece: 1, front: -1, mirrors: 'walls' }, corner, { ...corner }];
}

/**
 * Which of the surface's own two pairs of pants holds the point x of the model's plane (0 or 1, as flatCells counts
 * them), and how far x is from the cut. For a layer that colours by pair of pants (subtiling.js). null where the
 * surface has none.
 */
export function flatPantsAt(m, x) {
  if (isPillow(m)) {
    const mo = modelOf(m.st), o = mo.pts[m.st.pair[0]], v = (x[1] - o[1]) / mo.h, r = Math.round(v);
    return { piece: ((r % 2) + 2) % 2, off: (0.5 - Math.abs(v - r)) * mo.h };
  }
  if (!isPlate(m)) return null;
  const a = m.st.len, plate = m.st.key === '*2222', b = ((plate ? 1 : 2) * AREA) / a;
  // (folded into the rectangle of mirrors, a by b)
  const u = ((x[1] % (2 * b)) + 2 * b) % (2 * b), Y = u > b ? 2 * b - u : u;
  if (plate) return { piece: Y < b / 2 ? 0 : 1, off: Math.abs(Y - b / 2) };
  const d = Math.abs(Y / b - 0.5);
  return { piece: d < 0.25 ? 1 : 0, off: Math.abs(d - 0.25) * b };
}

// ---- strands (the flat painters': points [x, y, 1])

/**
 * How far a filled cell reaches over the wall into its neighbour of the same pair of pants and the same tone. Two
 * fills that only touch are each smoothed at the edge on their own, and the ground shows between them as a hair.
 */
const LAP = 0.004;
const LOG4 = Math.log(4);

/**
 * A filled convex piece. The painters lay a smooth curve through a strand's points (smooth.js), so a side's points
 * close in on each corner by a quarter at a time, as the hyperbolic layer's do (hyp-pieces.js, fillStrand): a corner
 * stays a corner, and a side stays straight. flipColor: its colour in a copy that is a mirror image.
 */
export function flatFill(verts, color, flipColor = color) {
  const n = verts.length, len = new Array(n), step = new Array(n), segs = new Array(n), pts = [];
  for (let i = 0; i < n; i++) {
    const p = verts[i], q = verts[(i + 1) % n];
    len[i] = Math.hypot(q[0] - p[0], q[1] - p[1]); segs[i] = Math.max(2, Math.min(24, Math.ceil(len[i] / 0.45))); step[i] = len[i] / segs[i];
  }
  let top = 0;
  for (let i = 0; i < n; i++) {
    const p = verts[i], q = verts[(i + 1) % n], d = len[i], s = step[i];
    pts.push([p[0], p[1], 1]);
    if (!(d > 0)) continue;
    const at = (u) => [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1]), 1];
    const fine = (other) => Math.max(3, Math.min(10, Math.ceil(Math.log((64 * s) / Math.min(s, other)) / LOG4 - 1e-9)));
    const k0 = fine(step[(i + n - 1) % n]), k1 = fine(step[(i + 1) % n]);
    for (let k = k0; k >= 1; k--) pts.push(at(s / 4 ** k / d));
    for (let j = 1; j < segs[i]; j++) pts.push(at(j / segs[i]));
    for (let k = 1; k <= k1; k++) pts.push(at(1 - s / 4 ** k / d));
    if (s > top) top = s;
  }
  return Object.assign(pts, { open: false, look: 'fill', color, flipColor, h: top });
}
const fill = flatFill;
/**
 * A straight line from a to b: a cut (bold) or a mirror (thin). It runs on a little past both ends, along itself:
 * the next cell's stretch of the same line begins where this one ends, and two ends that only touch leave a nick in
 * the line (seen in the first still of 2222, at every wall).
 */
function line(a0, b0, bold) {
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]), ux = (b0[0] - a0[0]) / d0, uy = (b0[1] - a0[1]) / d0;
  const a = [a0[0] - LAP * ux, a0[1] - LAP * uy], b = [b0[0] + LAP * ux, b0[1] + LAP * uy];
  const d = d0 + 2 * LAP, k = Math.max(2, Math.min(24, Math.ceil(d / 0.4))), pts = [];
  for (let j = 0; j <= k; j++) pts.push([a[0] + (j / k) * (b[0] - a[0]), a[1] + (j / k) * (b[1] - a[1]), 1]);
  return Object.assign(pts, bold
    ? { open: true, look: 'plain', rib: CUT_RIB, wmax: CUT_WMAX, color: PANTS_INK, flipColor: PANTS_INK }
    : { open: true, look: 'edge', rib: MIRROR_RIB, wmax: MIRROR_WMAX, color: PANTS_INK, flipColor: PANTS_INK });
}

/** A cell's strands: its fills first (a tone that lies under another before it), then its mirrors, then the cut. */
function cellEntry(cell) {
  const { c, e, n, he, hn } = cell, [front, back] = PANTS_PALETTE[cell.piece];
  const at = (u, v) => [c[0] + u * e[0] + v * n[0], c[1] + u * e[1] + v * n[1]];
  const rect = (u0, u1, v0, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const strands = [];
  let pieces = 0;
  if (!cell.front) {
    strands.push(fill(rect(-he - LAP, he + LAP, -hn, hn), front));
    pieces = 1;
  } else {
    // (the back's tone under the whole cell, and its two quarters once more with their reach over the walls; then
    // the front's two quarters over it: where the two tones meet inside the cell, one is painted over the other)
    const quarter = (su, sv) => (su > 0 ? (sv > 0 ? rect(0, he + LAP, 0, hn) : rect(0, he + LAP, -hn, 0)) : (sv > 0 ? rect(-he - LAP, 0, 0, hn) : rect(-he - LAP, 0, -hn, 0)));
    const f = cell.front;
    strands.push(fill(rect(-he, he, -hn, hn), back), fill(quarter(1, -f), back), fill(quarter(-1, f), back));
    strands.push(fill(quarter(1, f), front), fill(quarter(-1, -f), front));
    pieces = 4;
  }
  if (cell.mirrors === 'axes') strands.push(line(at(-he, 0), at(he, 0), false), line(at(0, -hn), at(0, hn), false));
  if (cell.mirrors === 'walls') strands.push(line(at(-he, -hn), at(-he, hn), false), line(at(he, -hn), at(he, hn), false));
  strands.push(line(at(-he, -hn), at(he, -hn), true), line(at(-he, hn), at(he, hn), true));
  let reach = 0;
  for (const s of strands) for (const x of s) { const r = Math.hypot(x[0] - c[0], x[1] - c[1]); if (r > reach) reach = r; }
  for (const s of strands) s.reach = reach;
  return { entry: Object.assign(strands, { strands: true, reach }), pieces };
}

// ---- the layer

const shapeKey = (m) => (isPillow(m) ? ['p', m.st.len, m.st.tw, m.st.pair.join(''), m.st.other.join('')] : ['e', m.st.key, m.st.len]).join(':');
/** What was made for a model's shape, kept with the model while the shape is the same: a slide of the picture makes nothing again. */
function built(m, cut) {
  const names = pantsCutNamesFlat(m), name = names.includes(cut) ? cut : 'own', key = shapeKey(m);
  if (!m._pantsFlat || m._pantsFlat.key !== key) m._pantsFlat = { key, made: new Map() };
  const made = m._pantsFlat.made;
  if (!made.has(name)) {
    const cells = flatCells(m, name).map(cellEntry);
    made.set(name, { cut: name, out: cells.map((x) => x.entry), pieces: cells.reduce((s, x) => s + x.pieces, 0) });
  }
  return made.get(name);
}

/** The Pants layer's strands for a flat model: an entry for each feature (pattern.js, collars), with .cut the cut shown. */
export function pantsOfFlat(m, cut = 'own') {
  if (!hasPantsFlat(m)) return [];
  const made = built(m, cut);
  made.out.cut = made.cut;
  return made.out;
}

/** What the layer shows, in numbers: the cut by its name, the cuts the surface has, its pairs of pants and its filled pieces. */
export function pantsInfoFlat(m, cut = 'own') {
  if (!hasPantsFlat(m)) return null;
  const made = built(m, cut);
  return { cut: made.cut, cuts: pantsCutNamesFlat(m).slice(), pants: 2, pieces: made.pieces };
}
