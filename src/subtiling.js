// subtiling.js — the "Quotient" layer, and the "Fan" where a surface has no quotient to draw.
//
// His ask, Sun 20 Dec 2026, of the six steps picked on the page "A pattern for famous orbifolds: your choices":
// "Implement fixes for quotient. … Choice 2, use hues for different pants. Choice 3. mirror can give different shade".
// What the layer draws since:
//
//   A REAL QUOTIENT wherever the surface is made of whole copies of a bigger group's piece (`name: 'Quotient'`):
//     a rigid surface of the hyperbolic plane, one pair of pants with three points for ends (237, ∗237, 23∞, 4∗3):
//       the triangle itself, cut along its own lines of symmetry and no others: none where its three corners differ
//       (∗237 is its own triangles), one where two are alike, three where all are;
//     a flat surface and a round one: the triangles of the bigger group it opens in (kaleido.js);
//     a surface standing at a famous shape (Klein's, Bolza's …): the triangles of its group there (famous-shapes.js);
//     a tube (ff, f×, f∗) and a pair of pants squeezed onto its waist (22f): the half-strips between the mirror
//       along the waist and the mirrors across it, drawn as far from the waist as the tube's other prints reach.
//   THE FAN elsewhere (`name: 'Fan'`): each pair of pants' two hexagons cut from the middle to the corners and to the
//     middles of the sides. It is the fill of the first Quotient layer (Sat 19 Dec 2026); its pieces are the flags
//     of the hexagons, and copies of one another under no group, so it has a name of its own.
//
// In both: a HUE for each pair of pants (no two that share a cut alike), LIGHT AND DEEP for a piece and its mirror
// image, on a surface with a mirror too (his word: "mirror can give different shade"); the CUTS between the pairs of
// pants drawn in ink, as the Pants layer draws them, so that a hue has its key in the picture; and NO GROUND showing
// through: a piece is cut exactly, out to the end of a cusp's horn.
//
//   subtilingOf(model, starts)  -> the layer's strands: by tile (hyperbolic: an entry for each pair of pants, with
//                                  .byTile), by feature (flat, round, a bare tube)
//   subtilingInfo(model)        -> { name, label, quotient, tilesPerDomain, exact } for the page's state
//   subtilingName(model)        -> 'Quotient' | 'Fan': the name of the layer's line in the list, on this surface

import { I3, apply, dist, mdot, mul, unitPt, frameToward, leftOf } from './hyp.js';
import { clipConvex, normalsOf, partsOf, wholeOf, fillStrand, curveFill, hypLineStrand, sampleHypSeg, pantsColouring, shapeKey } from './hyp-pieces.js';
import { PANTS_INK, CUT_RIB, CUT_WMAX } from './pants-look.js';
import { kaleidoOf, kaleidoInfo } from './kaleido.js';
import { famousOf, famousInfo } from './famous-shapes.js';

export { sampleHypSeg, hypLineStrand };

/**
 * Six harmonious, colorblind-friendly [lightHex, deepHex] stained-glass pairs: a pair of pants' hue, light for a
 * piece and deep for its mirror image.
 */
export const QUOTIENT_PALETTE = Object.freeze([
  Object.freeze(['#4A89B8', '#1F5580']), // cerulean
  Object.freeze(['#44A08C', '#1D6B5B']), // teal
  Object.freeze(['#D99445', '#A35E18']), // ochre
  Object.freeze(['#C46B6B', '#873A3A']), // terracotta
  Object.freeze(['#8869B0', '#543A78']), // plum
  Object.freeze(['#7AA36B', '#486C3B']), // sage
]);

/** A line between two pieces: half its width on the surface, and its width on the screen at most (px). */
export const SUB_EDGE_RIB = 0.008, SUB_EDGE_WMAX = 1.6;
/** A seam, the side a hexagon shares with its own mirror image. */
export const BOUND_RIB = 0.014, BOUND_WMAX = 2.6;

const segsOf = (a, b) => Math.max(2, Math.min(16, Math.ceil(dist(a, b) / 0.4)));
const thinLine = (a, b, color) => hypLineStrand(a, b, { look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color, segs: segsOf(a, b) });
const seamLine = (a, b, color) => hypLineStrand(a, b, { look: 'plain', rib: BOUND_RIB, wmax: BOUND_WMAX, color, segs: segsOf(a, b) });
const cutLine = (a, b) => { const s = hypLineStrand(a, b, { look: 'plain', rib: CUT_RIB, wmax: CUT_WMAX, color: PANTS_INK, segs: segsOf(a, b) }); if (s) s.flipColor = PANTS_INK; return s; };
const entryOf = (strands) => {
  let reach = 0;
  for (const s of strands) if (s.reach > reach) reach = s.reach;
  return Object.assign(strands, { strands: true, reach });
};

// ---- a rigid surface: one pair of pants whose three ends are points

/**
 * What an end of a hexagon is, to be near to or far from: a cone point or a corner is its point, a cusp its null
 * vector (pants.js: the one whose horocycle of length 1 the hexagon holds). null for a cuff.
 */
const endThing = (e) => (e.kind === 'cusp' ? e.X : e.kind === 'cone' ? e.P : null);

/**
 * Is this surface rigid: one pair of pants with a point at each end (237, ∗237, 23∞, a cone point in a crown of one
 * corner)? Then its hexagon is a triangle, the surface has no slider, and it is made of whole triangles of a mirror
 * group: { H, things, orders }. null otherwise.
 */
export function rigidTriangle(st, geo) {
  if (!st || !geo || st.elementary || !st.pants || st.pants.length !== 1) return null;
  const H = geo.hex[0];
  if (!H || H.flat) return null;
  const things = H.end.map(endThing);
  if (things.some((w) => !w)) return null;
  return { H, things, orders: H.end.map((e) => (e.kind === 'cusp' ? Infinity : e.order)) };
}

/**
 * The pieces of a rigid surface's triangle, in the tile's own coordinates: the triangle cut along its lines of
 * symmetry. Each line is the set of points as near to one corner as to another of the same order (for a cusp: as deep
 * into the one's horocycle as into the other's). Where the three orders differ there is no such line, and the piece
 * is the triangle; two alike give one line and two pieces; three alike give three lines and six pieces, light and
 * deep in turn round the middle. Those are the triangles of the biggest group the surface is a quotient of: ∗pqr,
 * ∗2p(2r) for (p, p, r), ∗23(2p) for (p, p, p).
 */
function rigidPieces(tri, Ci) {
  const region = wholeOf(tri.H).map((v) => apply(Ci, v)), W = tri.things.map((w) => apply(Ci, w)), [a, b, c] = tri.orders;
  // (the inner side of this line: nearer to the corner i than to the corner j)
  const nearer = (i, j) => [W[j][0] - W[i][0], W[j][1] - W[i][1], W[j][2] - W[i][2]];
  if (a === b && b === c) {
    return [[0, 1, 2, 0], [1, 2, 0, 0], [2, 0, 1, 0], [0, 2, 1, 1], [2, 1, 0, 1], [1, 0, 2, 1]]
      .map(([i, j, k, odd]) => ({ poly: clipConvex(region, [nearer(i, j), nearer(j, k)]), odd }));
  }
  const apex = a === b ? 2 : b === c ? 0 : a === c ? 1 : -1;
  if (apex < 0) return [{ poly: region, odd: 0 }];
  const i = (apex + 1) % 3, j = (apex + 2) % 3;
  return [{ poly: clipConvex(region, [nearer(i, j)]), odd: 0 }, { poly: clipConvex(region, [nearer(j, i)]), odd: 1 }];
}
/** The mirror group a rigid surface is made of, by its sign, and how many of its triangles one triangle of the surface holds. */
function rigidGroup(orders) {
  const s = (n) => (n === Infinity ? '∞' : n >= 10 ? `(${n})` : String(n)), [a, b, c] = orders;
  if (a === b && b === c) return { sign: `∗23${s(2 * a)}`, pieces: 6 };
  const apex = a === b ? 2 : b === c ? 0 : a === c ? 1 : -1;
  if (apex < 0) return { sign: '∗' + [...orders].sort((p, q) => p - q).map(s).join(''), pieces: 1 };
  const p = orders[(apex + 1) % 3], r = orders[apex];
  return { sign: `∗2${s(p)}${s(2 * r)}`, pieces: 2 };
}

// ---- the fan: a hexagon cut from its middle to its corners and to the middles of its sides

const unit2 = (v) => { const r = Math.hypot(v[0], v[1]) || 1; return [v[0] / r, v[1] / r]; };
const midOf = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/**
 * The directions of a fan's lines from the tile's middle (the origin of its own coordinates), counter-clockwise:
 * to every corner ('v') and to the middle of every side ('e'), in turn. A cusp is one corner, at the end of the
 * plane: one line runs to it, in place of the three to its chord's two ends and its middle (pants.js cuts a hexagon
 * off at a chord there, to measure it; the fan runs on into the horn).
 */
function fanRays(H, Ci) {
  const n = H.verts.length, V = H.verts.map((v) => apply(Ci, v)), rays = [];
  for (let k = 0; k < n; k++) {
    const side = H.sides.find((s) => s.from === k);
    if (side && side.chord !== undefined) {
      rays.push({ kind: 'v', dir: unit2(apply(Ci, H.end[side.chord].X)) });
      rays.push({ kind: 'e', dir: unit2(midOf(V[(k + 1) % n], V[(k + 2) % n])) });
      k++;
      continue;
    }
    rays.push({ kind: 'v', dir: unit2(V[k]) });
    rays.push({ kind: 'e', dir: unit2(midOf(V[k], V[(k + 1) % n])) });
  }
  return rays;
}
/** The fan's pieces of a hexagon: what of it lies between each two of the fan's lines, light and deep in turn. */
function fanPieces(H, Ci) {
  const region = wholeOf(H).map((v) => apply(Ci, v));
  if (region.length < 3) return [];
  const rays = fanRays(H, Ci), out = [];
  for (let i = 0; i < rays.length; i++) {
    const a = rays[i].dir, b = rays[(i + 1) % rays.length].dir;
    // (left of the one line and right of the next)
    out.push({ poly: clipConvex(region, [[a[1], -a[0], 0], [-b[1], b[0], 0]]), odd: rays[i].kind === 'e' ? 0 : 1 });
  }
  return out;
}

// ---- a tile's entry: its pieces, the lines between them, its seams and its cuts

/**
 * pieces: [{ poly, odd }] in the tile's own coordinates. Each is filled light (deep where odd), and deep (light) in
 * a copy that is a mirror image. The lines between the pieces are drawn thin, once each: every side of a piece that
 * is no side of the tile. Then the tile's seams, and over them its cuts, in ink. strips: what a tile with no area
 * shows beyond its cuff (squeezedStrips), under those lines.
 */
function tileEntry(H, Ci, pieces, [light, deep], strips = null) {
  const strands = strips ? strips.fills.slice() : [], lines = strips ? strips.lines.slice() : [], drawn = new Set(), whole = wholeOf(H).map((v) => apply(Ci, v));
  const sides = whole.length >= 3 ? normalsOf(whole) : [];
  const onRim = (m) => sides.some((n) => Math.abs(mdot(m, n)) < 1e-7 * (1 + m[2]));
  let fills = 0;
  for (const { poly, odd } of pieces) {
    const f = poly.length >= 3 ? fillStrand(poly, odd ? deep : light, odd ? light : deep) : null;
    if (!f) continue;
    strands.push(f); fills++;
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k], q = poly[(k + 1) % poly.length], m = midOf(p, q), s = Math.sqrt(Math.max(1e-300, m[2] * m[2] - m[0] * m[0] - m[1] * m[1]));
      if (onRim([m[0] / s, m[1] / s, m[2] / s])) continue;
      const [u, v] = p[0] + p[1] < q[0] + q[1] ? [p, q] : [q, p], key = [u[0], u[1], v[0], v[1]].map((z) => Math.round(z * 1e6)).join(':');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const ln = thinLine(p, q, deep);
      if (ln) lines.push(ln);
    }
  }
  const { cuffs, seams } = partsOf(H);
  for (const [a, b] of seams) { const ln = seamLine(apply(Ci, a), apply(Ci, b), deep); if (ln) lines.push(ln); }
  for (const [a, b] of cuffs) { const ln = cutLine(apply(Ci, a), apply(Ci, b)); if (ln) lines.push(ln); }
  return { entry: entryOf([...strands, ...lines]), fills: fills + (strips ? strips.fills.length : 0), strips: strips ? strips.fills.length : 0 };
}

/** What the layer is for a hyperbolic model with pairs of pants: built once for a shape, kept with the model while the shape stands. */
function builtHyperbolic(model) {
  const { st, geo } = model, key = shapeKey(st);
  if (model._quotient && model._quotient.key === key) return model._quotient.made;
  const keep = (made) => { model._quotient = { key, made }; return made; };
  const P = st.pants.length, out = new Array(P), hue = pantsColouring(st, geo.sides, QUOTIENT_PALETTE.length);
  out.byTile = true;
  const famous = famousOf(model, hue, QUOTIENT_PALETTE);
  if (famous) return keep(famous);
  const tri = rigidTriangle(st, geo);
  let fills = 0, strips = 0, filled = 0;
  for (let y = 0; y < P; y++) {
    const H = geo.hex[y], Ci = geo.Ci[y] || I3;
    const made = tileEntry(H, Ci, tri ? rigidPieces(tri, Ci) : fanPieces(H, Ci), QUOTIENT_PALETTE[hue[y]], P === 1 ? squeezedStrips(st, y, H, Ci, QUOTIENT_PALETTE[hue[y]]) : null);
    out[y] = made.entry; fills += made.fills; strips += made.strips;
    if (made.fills) filled++;
  }
  const group = tri ? rigidGroup(tri.orders) : null;
  return keep({ out, fills, strips, filled, name: tri || strips ? 'Quotient' : 'Fan', group });
}

// ---- a tube (ff, f×, f∗), and a pair of pants squeezed onto its waist (22f): half-strips along the waist
//
// A tube is the plane rolled up along one line, its waist; 22f is the plane folded up along one by two half turns.
// Neither has a piece with area between its features, but each is made of whole copies of one piece all the same:
// the half-strip between the mirror ALONG the waist and two mirrors ACROSS it. The mirrors across stand half a turn
// of the waist apart (a quarter where the waist is a crosscap's: its glide is half a turn long, and a glide is two
// mirrors across and the one along), and on 22f through its two points. A half-strip runs on to the end of the
// plane; it is drawn as far from the waist as the tube's other prints reach, and no line closes it there.

/** How far from the waist a half-strip is drawn: what the other prints of a tube reach (collars-h.js, rims). */
const stripHeight = (len) => Math.min(0.65, Math.max(0.28, 0.28 * len));
/** The point u along the waist (the first axis of the frame it is given in) and q off it, to the left. */
const offWaist = (u, q) => [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)];
/**
 * The half-strip between the mirrors across the waist at u0 and at u1, from the waist to h off it (to the right of
 * the waist where h < 0), in the frame F: its sides are the waist, the two mirrors, and the curve that keeps h off
 * the waist, which is no straight line.
 */
function stripFill(F, u0, u1, h, color, flipColor) {
  const [a, b] = h > 0 ? [u0, u1] : [u1, u0], w = Math.abs(u1 - u0), at = (u, q) => apply(F, offWaist(u, q));
  return curveFill([
    { len: w, at: (t) => at(a + t * (b - a), 0) },
    { len: Math.abs(h), at: (t) => at(b, t * h) },
    { len: w * Math.cosh(h), at: (t) => at(b + t * (a - b), h) },
    { len: Math.abs(h), at: (t) => at(a, (1 - t) * h) },
  ], color, flipColor);
}

/**
 * A tube's half-strips for one of its features, in the frame the painters lay the feature's entry in (the waist its
 * first axis, the feature's own side to the left, one turn of the waist long): `cells` of them, light and deep in
 * turn, the mirrors across as thin lines, and (once for a tube) the waist in ink.
 */
function tubeEntry(len, cells, [light, deep], waist) {
  const d = len / cells, h = stripHeight(len), fills = [], lines = [];
  for (let j = 0; j < cells; j++) {
    const u0 = -len / 2 + j * d;
    fills.push(stripFill(I3, u0, u0 + d, h, j & 1 ? deep : light, j & 1 ? light : deep));
    lines.push(thinLine(offWaist(u0, 0), offWaist(u0, h), deep));
  }
  if (waist) lines.push(cutLine(offWaist(-len / 2, 0), offWaist(len / 2, 0)));
  return entryOf([...fills, ...lines].filter(Boolean));
}
/** How many half-strips one turn of a tube's waist holds on one side, and one copy of the tube in all. */
const TUBE = { ff: { cells: 2, perCopy: 4 }, 'f*': { cells: 2, perCopy: 2 }, fx: { cells: 4, perCopy: 4 } };

/** The layer on a bare tube, by feature: both funnels of ff (the painters lay the second turned half round), the one line of f∗ and of f×. */
function subtilingTube(model) {
  const st = model.st, len = st.cuts[1].len, kind = TUBE[st.elementary];
  if (!kind || !(len > 0)) return {};
  if (st.elementary === 'ff') return { 'c1-': tubeEntry(len, kind.cells, QUOTIENT_PALETTE[0], true), 'c1+': tubeEntry(len, kind.cells, QUOTIENT_PALETTE[0], false) };
  return { c1: tubeEntry(len, kind.cells, QUOTIENT_PALETTE[0], true) };
}

/**
 * What a pair of pants with no area shows where it is the whole surface (22f: two points of order 2 and a funnel,
 * the hexagon squeezed onto the stretch of the waist between the points): the half-strip beyond its cuff, between
 * the mirrors across the waist through the two points. The tile's copies lay one on each side of every stretch, a
 * mirror image deep. { fills, lines } in the tile's own coordinates; null for any other tile.
 */
function squeezedStrips(st, y, H, Ci, [light, deep]) {
  if (!H.flat) return null;
  const side = H.sides.find((x) => x.cuff !== undefined), end = side && st.pants[y][side.cuff], cut = end && end.c !== undefined ? st.cuts[end.c] : null;
  if (!side || !cut || !cut.open) return null;
  const n = H.verts.length, a = H.verts[side.from], b = H.verts[(side.from + 1) % n], w = dist(a, b);
  if (!(w > 1e-6)) return null;
  // (a frame at the middle of the stretch, heading along it; the funnel is beyond the cuff, where its normal points)
  const F0 = frameToward(unitPt([a[0] + b[0], a[1] + b[1], a[2] + b[2]]), b), F = mul(Ci, F0), out = mdot(leftOf(F0), side.n) > 0 ? 1 : -1;
  const h = out * stripHeight(cut.len), fill = stripFill(F, -w / 2, w / 2, h, light, deep);
  if (!fill) return null;
  const at = (u, q) => apply(F, offWaist(u, q));
  return { fills: [fill], lines: [thinLine(at(-w / 2, 0), at(-w / 2, h), deep), thinLine(at(w / 2, 0), at(w / 2, h), deep)].filter(Boolean) };
}

/**
 * Hyperbolic layer indexed by pair of pants (`out.byTile = true`), except for a bare tube (`ff`, `fx`, `f*`), which
 * has no pair of pants and returns a map by feature.
 */
function subtilingHyperbolic(model) {
  const { st, geo } = model;
  if (!st || !geo) return [];
  if (st.elementary) return subtilingTube(model);
  return builtHyperbolic(model).out;
}

/** The flat layer: the triangles of the bigger group (kaleido.js). A rosette has none. */
function subtilingEuclid(model) {
  if (model.euclid && model.st && model.st.rosette) return [];
  return kaleidoOf(model, QUOTIENT_PALETTE) || [];
}

/** The round layer: the triangles of the bigger group (kaleido.js). */
function subtilingSphere(model) {
  return kaleidoOf(model, QUOTIENT_PALETTE) || [];
}

/**
 * The layer's strands for any model. For a hyperbolic surface with pairs of pants an array by pair of pants with
 * `.byTile = true`; for a bare tube a map by feature; for a flat or a round one an array by feature. The pieces
 * stand where the surface's own points and lines are: where a feature's mark has been turned to changes nothing.
 */
export function subtilingOf(model) {
  if (!model || model.kind === 'B') return [];
  if (model.kind === 'H') return subtilingHyperbolic(model);
  if (model.kind === 'E') return subtilingEuclid(model);
  if (model.kind === 'S') return subtilingSphere(model);
  return [];
}

/**
 * 'Quotient' or 'Fan': what the layer is on this surface, for the name its line has in the list. It builds nothing
 * (the list asks at every surface, whatever is drawn), and says what subtilingInfo says. null where the layer draws
 * nothing.
 */
export function subtilingName(model) {
  if (!model || model.kind === 'B') return null;
  if (model.kind === 'E' || model.kind === 'S') return model.kind === 'E' && model.euclid && model.st && model.st.rosette ? null : 'Quotient';
  const { st, geo } = model;
  if (!st || !geo) return null;
  if (st.elementary) return TUBE[st.elementary] ? 'Quotient' : null;
  if (famousInfo(model) || rigidTriangle(st, geo)) return 'Quotient';
  // (a pair of pants squeezed onto its waist, where it is the whole surface: 22f, squeezedStrips)
  if (st.pants.length === 1 && geo.hex[0] && geo.hex[0].flat) return 'Quotient';
  return 'Fan';
}

/**
 * What the layer is on this surface, for the page's state (`window.orbiflow.state().subtiling`) and its list:
 *   name            'Fan' where the pieces are the flags of the hexagons, 'Quotient' everywhere else
 *   label           one line that says which, and of what
 *   quotient        the bigger group by its sign (∗237); '' for the fan, and for a tube's mirrors, whose group the
 *                   page has no sign for
 *   tilesPerDomain  how many pieces one copy of the surface holds
 *   exact           every piece is a copy of one piece under one group: not so for the fan, nor for a flat surface
 *                   whose slider has left the shape it opened in (its triangles are then the opening's, stretched)
 * null where the layer draws nothing (a rosette, a bad signature).
 */
export function subtilingInfo(model) {
  if (!model || model.kind === 'B') return null;
  if (model.kind === 'E' || model.kind === 'S') {
    if (model.kind === 'E' && model.euclid && model.st && model.st.rosette) return null;
    return kaleidoInfo(model);
  }
  const { st, geo } = model;
  if (!st || !geo) return null;
  // (a tube's mirrors make a group with no sign on this page: a half-strip has one open end, and the page writes
  // an open end between two mirrors only where there are two of them, ∗|∗)
  const strips = (n) => ({ name: 'Quotient', label: `Quotient: ${n} half-strips between the mirror along the waist and the mirrors across it`, quotient: '', tilesPerDomain: n, exact: true });
  if (st.elementary) return TUBE[st.elementary] ? strips(TUBE[st.elementary].perCopy) : null;
  const made = builtHyperbolic(model);
  if (made.info) return made.info;
  // (a copy of the surface is a front and a back tile of each pair of pants; where the back IS the front in a mirror
  // of the surface, a mirror's polygon and a crown's, it is the front tiles alone)
  const perCopy = made.fills * (st.mirrorDouble ? 1 : 2);
  if (made.strips) return strips(perCopy);
  if (made.group) return { name: 'Quotient', label: `Quotient: ${perCopy} ${perCopy === 1 ? 'triangle' : 'triangles'} of ${made.group.sign}`, quotient: made.group.sign, tilesPerDomain: perCopy, exact: true };
  // (a pair of pants with two points of order 2 has no area, and no flags: 22222 has three pairs of pants and one with area)
  const P = st.pants.length, of = made.filled === P ? (P === 1 ? 'the pair of pants' : `${P} pairs of pants`) : `the ${made.filled === 1 ? 'one pair of pants that has' : `${made.filled} pairs of pants that have`} area, of ${P}`;
  return { name: 'Fan', label: `Fan: ${perCopy} pieces, the flags of ${of}`, quotient: '', tilesPerDomain: perCopy, exact: false };
}
