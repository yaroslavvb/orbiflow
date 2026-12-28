// tile-sheet.js — a tile's whole picture as one mesh, as fine as the copy that wears it is large.
//
// The layers that are laid tile by tile (the Quotient and the Fan, subtiling.js; the Pants, pants-print.js: `.byTile`) hand
// the painter an entry for every kind of tile: a list of strands, its filled pieces and its lines. There are four on
// ∗842, thirty on oooo and a hundred and fifty at Klein's shape. Until Tue 22 Dec 2026 each strand was a mesh of its own, of three
// to five hundred corners whether the copy was as wide as the screen or a pixel, and every copy's place was written
// once for each of them. Klein's shape at the laptop's size came to 1917 draws and 76 million corners a frame; and the
// pool of meshes held 64, so every one of them was made again in every frame. His notes: "I'm looking at Klein Quartic
// in the quotient view, and it's kind of slow" (Tue 22 Dec 2026, 14:07), "the quotient view looks nice, but it's
// extremely slow; it's like 29 frames per second on my iPad" (Sat 19 Dec, 15:15, ooooooo).
//
// Here an entry becomes a SHEET: all its pieces and lines in one list of corners, the pieces first, then the thin
// lines, then the bold ones. A copy's place is written once, and all the copies of one kind and one fineness are three draws.
//
// HOW FINE. A side of a piece is a line of the plane, and a chart that keeps angles bends it: a chord h long stands
// off it by no more than k h² / 8 px where the picture has k px to the unit (on the disc, in the half-plane, and in the
// radial views too, though those keep no angles). So a sheet has levels: at level 0 every side is one chord, and at each
// next one the longest chord there may be stands off half as far. The painter gives a copy the first level whose chords stand
// off by less than a fifth of a pixel (sheetLevelFor); a copy of a few pixels has the corners of its pieces and no more. What is
// drawn is the same picture at any level.
//
// A side takes as many equal steps as its length asks for and no more. Until Thu 24 Dec 2026 a side was halved, and so was the chord from
// one level to the next: the one and the other round up to a power of two, and together they laid twice the corners that a
// fifth of a pixel needs, six million a picture for oo in the band on his iPad.
//
// The cutting. A piece is convex. Its corners are cut into triangles; then the middle one of the steps that a side has still to take halves
// the one triangle that lies along it, all round the rim and round again; and after each the triangles beside it are laid along
// the other diagonal where they must be, so that no triangle's circle holds another corner (Delaunay's rule, in the
// plane's own measure: `cutPiece`). No corner ever stands inside a piece, so its triangles are as many as its rim has steps; and a
// triangle under that rule has a circle no larger than the piece has room for, so no chart and no motion turns it over
// (chain-gl-geom.js, evenTris, says why).
//
// A CUSP. The arms of the tiles round one stand side by side up it, narrower and narrower, without end: a tile's own went seven deep (hyp-pieces.js, HORN) and was laid tile by tile, as many of them as the picture could tell apart, and
// some way beside the cusp they ended in bare ground. Now a sheet ends a little way up its cusps, and says what stands side by side from there on (`cusps`): the painter lays that as one disc for all the tiles round the cusp (chain-gl-cusps.js).
//
//   sheetOf(entry)             the entry's sheet, made once for the entry; null where it holds a strand that is none of these
//   starSheetsOf(collar, stars)   the sheets of the surface's stars (stars-kept.js): what all the tiles round a point hold, as one
//   sheetLevelFor(sheet, kPx)  the level for a copy with kPx device px to the unit where it is largest
//   stepAt(sheet, level)       how long a chord may be there
//   leastOn(sheet.hull, a, b, c, of)  how near a copy comes: the least of a x + b y + c z on the tile (below)
//   levelMesh(sheet, level)    { bytes, index, corners, fills, thin, bold }: SHEET_STRIDE bytes a corner (see `emit`), and how many
//                              of the index's numbers are the pieces', the thin lines' and the bold lines', in that order
//   indexAt(sheet, level)      { fills, lines }: those counts, before the mesh is made

import { apply, det, dist, triArea, unitPt } from './hyp.js';
import { HORN, sampleHypSeg, madeOf, normalsOf, raisedTo, straightSides, turnsUp } from './hyp-pieces.js';
import { hypOutwardPt } from './chain-gl-geom.js';

/** Three numbers for the place, three for the way (out of a piece at its rim, along a line), four small ones: what it is, its ink, its ink in a mirror image, its line's look. */
export const SHEET_STRIDE = 28;
/** The most inks and kinds of line a sheet may have: the lengths of the shader's lists. */
export const SHEET_INKS = 16, SHEET_LOOKS = 4;
/** How far a chord may stand off the side it stands for, device px. */
const OFF_PX = 0.2;
/** A sheet's last level is the first with no chord longer than this, and no sheet has more levels. */
const FINEST = 0.005;
export const SHEET_LEVELS = 24;
/** A side that is no line of the plane (a funnel's cuff) is bent there already: it stands off its chord as a line 1.8 times as long would. */
const ROUND = 1.8;

/**
 * How long the horocycle of a cusp is on which a sheet ends (1: that of X, hyp-pieces.js, cuspsOf). A tile's outline is cut off by a chord between two places of the one half as long (pants.js, CUSP_TRIM), which bulges
 * up the cusp to 0.496: so the sheets hold whatever an outline does, and what is in no outline is in the disc of a cusp from the one half as long on.
 */
export const ARM_LONG = 0.45;
/** The cusp of `cusps` that p, a corner of a piece or the end of a line, is an arm's end in, as far up as an entry goes (hyp-pieces.js); undefined for any other. */
const armEnd = (cusps, p) => cusps.find((c) => turnsUp(p, c).long < 2 * Math.exp(-HORN));

const sheets = new WeakMap();
/** An entry's sheet (above), or null. */
export function sheetOf(entry) {
  if (!entry) return null;
  let made = sheets.get(entry);
  if (made === undefined) sheets.set(entry, (made = entry.strands ? makeSheet([{ entry }]) : null));
  return made;
}

const starred = new WeakMap();
/**
 * The sheets of the kinds of stars that a surface has, for the print `collar` (an entry for every kind of tile; with byPar one for the
 * back of a pair of pants too, so many further on), each in its star's own frame; of a star of one tile that is the tile's own sheet. null
 * for one that has nothing to draw; and null for them all, where a strand of the print is no part of a sheet.
 */
export function starSheetsOf(collar, stars) {
  let got = starred.get(collar);
  if (!got || got.stars !== stars) {
    const back = collar.byPar | 0, entryOf = ({ y, par }) => collar[back && par ? y + back : y];
    const whole = Array.from(collar).every((entry) => !entry || !entry.length || sheetOf(entry));
    got = { stars, list: whole ? stars.map(({ tiles }) => { const held = tiles.map((t) => ({ entry: entryOf(t), at: t.at })).filter(({ entry }) => entry && entry.length); return tiles.length === 1 ? sheetOf(entryOf(tiles[0])) : held.length ? makeSheet(held) : null; }) : null };
    starred.set(collar, got);
  }
  return got.list;
}
/** A side of a piece as the motion `at` has it. */
const carried = (side, at) => ({ ...side, from: side.from && apply(at, side.from), at: (t) => apply(at, side.at(t)) });

/** One sheet of what the entries hold, each as it stands, or where the motion `at` takes it: a mirror image wears its other ink. */
function makeSheet(held) {
  const inks = [], looks = [], pieces = [], lines = [];
  // (an ink is a colour and what it is laid as: a thin line's is mixed with the edge's, by the painter)
  const inkOf = (kind, hex) => { let i = inks.findIndex((q) => q.kind === kind && q.hex === hex); if (i < 0) i = inks.push({ kind, hex }) - 1; return i; };
  const lookOf = (s) => { let i = looks.findIndex((q) => q.look === s.look && q.rib === s.rib && q.wmax === s.wmax); if (i < 0) i = looks.push({ look: s.look, rib: s.rib, wmax: s.wmax }) - 1; return i; };
  let top = 1, longest = 0, straight = true;
  const rises = (p) => { if (p[2] > top) top = p[2]; };
  // (the cusps, and what runs up each: `strips` of pieces and the `lines` between them, by where they stand in the turn of it)
  const cusps = held.flatMap(({ entry, at }) => (entry.cusps || []).map(({ X, along }) => ({ X: at ? apply(at, X) : X, along: at ? apply(at, along) : along, strips: [], lines: [] })));
  /**
   * The sides of a piece as far as the sheet goes. (A corner at an arm's end stands on the line that runs up it from the corner before it or from the one after, and is told from that: seven up a cusp there are three digits less. An arm
   * narrower than a tenth of a turn ends there in one corner, for its two had come within hyp-pieces.js's MERGE of each other: here they are two again, one on either line. Taken for a point it left a wedge of ∞∞∞∞ bare by every cusp)
   */
  const sheetSides = (sides, inks) => {
    const verts = sides.map((side) => side.from), n = verts.length, up = cusps.length && sides.every((side) => side.straight) ? verts.map((p) => armEnd(cusps, p)) : [];
    if (!up.some(Boolean)) return sides;
    const by = (i) => verts[(i + n) % n], runs = (c, a, b) => { const [from, to] = [a, b].map((p) => turnsUp(p, c).at).sort((u, v) => u - v); c.strips.push({ from, to, ...inks }); };
    return straightSides(verts.flatMap((p, i) => {
      const c = up[i], before = up[(i + n - 1) % n] === c, after = up[(i + 1) % n] === c;
      if (!c) return [p];
      if (!before) runs(c, by(i - 1), by(after ? i + 2 : i + 1));
      return (before || after ? [by(before ? i + 1 : i - 1)] : [by(i - 1), by(i + 1)]).map((foot) => raisedTo(foot, c, ARM_LONG));
    }));
  };
  /** The same of a line. */
  const sheetLine = ([a, b], told) => [[a, b], [b, a]].map(([p, foot]) => { const c = armEnd(cusps, p); if (!c) return p; c.lines.push({ at: turnsUp(foot, c).at, ...told }); return raisedTo(foot, c, ARM_LONG); });
  for (const { entry, at } of held) for (const s of entry) {
    const made = s && madeOf(s);
    if (!made || !s.color) return null;
    const over = !!at && det(at) < 0, ink = over ? s.flipColor || s.color : s.color, flip = over ? s.color : s.flipColor || s.color;
    const of = !at ? made : made.map(s.look === 'fill' ? (side) => carried(side, at) : (p) => apply(at, p));
    if (s.look === 'fill') {
      const inks = { ink: inkOf('fill', ink), flip: inkOf('fill', flip) }, piece = pieceOf(sheetSides(of, inks), inks.ink, inks.flip);
      if (!piece) continue;
      pieces.push(piece);
      for (const e of piece.rim) { rises(e.from); longest = Math.max(longest, e.size); }
      if (of.some((side) => !side.straight)) straight = false;
    } else if (s.look === 'edge' || s.look === 'plain') {
      const look = { bold: s.look === 'plain', look: lookOf(s), ink: inkOf(s.look, ink), flip: inkOf(s.look, flip) }, [a, b] = sheetLine(of, look), len = dist(a, b);
      rises(a); rises(b);
      longest = Math.max(longest, len);
      lines.push({ a, b, len, ...look });
    } else return null;
  }
  if (inks.length > SHEET_INKS || looks.length > SHEET_LOOKS) return null;
  lines.sort((p, q) => p.bold - q.bold);
  coverSides(pieces);
  // (a side that is no line of the plane can stand out beyond the line between its ends)
  const round = pieces.flatMap((p) => p.rim.filter((e) => !e.side.straight).flatMap((e) => [0.25, 0.5, 0.75].map((u) => e.side.at(e.t0 + u * (e.t1 - e.t0)))));
  const maxR = Math.acosh(top), grow = Math.exp(maxR), corners = pieces.flatMap((p) => p.rim.map((e) => e.from)).concat(lines.flatMap((l) => [l.a, l.b]), round);
  const most = longest > FINEST ? Math.min(SHEET_LEVELS - 1, Math.ceil(2 * Math.log2(longest / FINEST))) : 0;
  return {
    inks, looks, pieces, lines, cusps, longest, straight, most, many: held.length > 1,
    // (how many times the fifth of a pixel a chord as long as the longest side stands off, for each px to the unit)
    over: (longest * longest) / (8 * OFF_PX),
    // (how far it goes from its tile's place, by the names the painter's cull reads: chain-gl-insts.js, cullHypBall)
    bounds: { maxR, maxScaleMul: grow, expNegMaxR: 1 / grow, coshMaxR: top, sinhMaxR: Math.sinh(maxR) },
    hull: hullOf(corners),
    counts: [], levels: [],
  };
}

/**
 * Where two pieces of a sheet have a side in common, the one that is laid first needs no soft edge along it (`covered`): the other piece is
 * laid over all of that edge.
 */
function coverSides(pieces) {
  const later = new Map(), near = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-6 * p[2];
  for (let i = pieces.length - 1; i >= 0; i--) {
    const { rim } = pieces[i];
    rim.forEach((e, k) => {
      if (!e.side.straight) return;
      const a = e.from, b = rim[(k + 1) % rim.length].from, key = Math.round(1e5 * (a[0] + b[0])) * 1e7 + Math.round(1e5 * (a[1] + b[1])), other = later.get(key);
      if (!other) later.set(key, [a, b]); else e.covered = near(a, other[1]) && near(b, other[0]);
    });
  }
}

/** The smallest convex tile that holds the points: its corners and its sides' normals, by their coordinates, and the cosh of how long each side is. null for fewer than three. */
export function hullOf(points) {
  // (on Klein's disc, where the plane's lines are straight: from the leftmost point round, below and then above)
  const all = points.map((p) => ({ p, x: p[0] / p[2], y: p[1] / p[2] })).sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => { const out = []; for (const q of list) { while (out.length > 1) { const [a, b] = out.slice(-2); if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 1e-12) break; out.pop(); } out.push(q); } return out.slice(0, -1); };
  const ring = half(all).concat(half(all.reverse())).map((q) => q.p);
  if (ring.length < 3) return null;
  const n = ring.length, N = normalsOf(ring), at = (list, i) => Float64Array.from({ length: n + 1 }, (_, k) => list[k % n][i]);
  return { n, x: at(ring, 0), y: at(ring, 1), z: at(ring, 2), nx: at(N, 0), ny: at(N, 1), nz: at(N, 2), long: Float64Array.from(ring, (p, k) => Math.cosh(dist(p, ring[(k + 1) % n]))) };
}

/**
 * The least of a x + b y + c z on a tile, for the three rows that tell how large a copy is drawn. `of` 1: how high it
 * stands, the cosh of how far its nearest place is from the middle of a round chart (1 where the middle lies in it);
 * 0: the same of a point at infinity, the half-plane's; -1: the sinh of how far it is from a line, the band's (0 where the line runs
 * through it). At a corner, or where the perpendicular meets a side, if it does so between the side's ends
 * (tile-walk.js, coshGapRow, asks the first of these of a hexagon).
 */
export function leastOn({ n, x, y, z, nx, ny, nz, long }, a, b, c, of) {
  const first = a * x[0] + b * y[0] + c * z[0], sign = of < 0 && first < 0 ? -1 : 1;
  a *= sign; b *= sign; c *= sign;
  let least = sign * first, inside = true;
  for (let k = 0, here = least; k < n; k++) {
    const next = a * x[k + 1] + b * y[k + 1] + c * z[k + 1], s = -(a * nx[k] + b * ny[k] + c * nz[k]), w2 = of + s * s;
    if (next < least) { if (of < 0 && next < 0) return 0; least = next; }
    if (s > 1e-12) inside = false;
    if (w2 > 0 && w2 < least * least) {
      const w = Math.sqrt(w2), most = long[k] * w * (1 + 1e-12);
      if (here <= most && next <= most) least = w;
    }
    here = next;
  }
  return inside && of > 0 ? 1 : least;
}

export function sheetLevelFor({ over, most }, kPx) {
  // (the first level l with 2^l no less than x)
  const x = kPx * over;
  return x <= 1 ? 0 : x < 1 << most ? 32 - Math.clz32(Math.ceil(x) - 1) : most;
}
export const stepAt = (sheet, level) => sheet.longest / 2 ** (level / 2);
/** In how many steps no longer than h a side is laid. */
const stepsOf = (size, h) => Math.max(1, Math.ceil(size / h - 1e-9));

export const levelMesh = (sheet, level) => (sheet.levels[level] ||= emit(sheet, stepAt(sheet, level)));

export function indexAt(sheet, level) {
  const got = sheet.counts[level];
  if (got) return got;
  const h = stepAt(sheet, level);
  let fills = 0, lines = 0;
  for (const { rim } of sheet.pieces) { fills -= 6; for (const e of rim) fills += (e.covered ? 3 : 9) * stepsOf(e.size, h); }
  for (const l of sheet.lines) lines += 6 * stepsOf(l.len, h);
  return (sheet.counts[level] = { fills, lines });
}

// ---- a piece, cut into triangles

/**
 * A piece by its rim: the stretches of it from one corner to the next, { side, t0, t1, from: the corner it starts at, size: how long it is }.
 * A side that is no line of the plane has its middle as a corner too.
 */
function pieceOf(sides, ink, flip) {
  const rim = [];
  for (const side of sides) {
    if (!(side.len > 0) || !Number.isFinite(side.len) || side.point) continue;
    const from = side.from || side.at(0);
    if (side.straight) { rim.push({ side, t0: 0, t1: 1, from, size: side.len, covered: false }); continue; }
    rim.push({ side, t0: 0, t1: 0.5, from, size: 0.5 * ROUND * side.len, covered: false }, { side, t0: 0.5, t1: 1, from: side.at(0.5), size: 0.5 * ROUND * side.len, covered: false });
  }
  if (rim.length < 3) return null;
  if (clockwise(rim.map((e) => e.from))) return pieceOf(turnedRound(sides), ink, flip);
  let area = 0;
  for (let i = 1; i + 1 < rim.length; i++) area += triArea(rim[0].from, rim[i].from, rim[i + 1].from);
  return { rim, ink, flip, area };
}

/** Does the outline run clockwise, seen from above? On Klein's disc, where the plane's lines are straight. */
function clockwise(P) {
  let area = 0;
  for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; area += (p[0] * q[1] - q[0] * p[1]) / (p[2] * q[2]); }
  return area < 0;
}
/**
 * The same outline the other way round. The Pants' cross cuts lay mirror images of their tiles, and those pieces come clockwise.
 * Evened as it came, such a piece had triangles that lay over its neighbours, and its soft edge lay within it.
 */
const turnedRound = (sides) => sides.map((s) => ({ ...s, from: s.at(1), at: (t) => s.at(1 - t) })).reverse();

/** Is corner d under the plane through a, b and c, which run anticlockwise seen from above, by more than rounding? */
function under(P, a, b, c, d) {
  const x = P[3 * a], y = P[3 * a + 1], z = P[3 * a + 2], u0 = P[3 * b] - x, u1 = P[3 * b + 1] - y, u2 = P[3 * b + 2] - z;
  const v0 = P[3 * c] - x, v1 = P[3 * c + 1] - y, v2 = P[3 * c + 2] - z, w0 = P[3 * d] - x, w1 = P[3 * d + 1] - y, w2 = P[3 * d + 2] - z;
  const vol = u0 * (v1 * w2 - v2 * w1) - u1 * (v0 * w2 - v2 * w0) + u2 * (v0 * w1 - v1 * w0);
  return vol < 0 && vol * vol > 1e-20 * (u0 * u0 + u1 * u1 + u2 * u2) * (v0 * v0 + v1 * v1 + v2 * v2) * (w0 * w0 + w1 * w1 + w2 * w2);
}
const next = (e) => (e % 3 === 2 ? e - 2 : e + 1);

/**
 * A piece with its sides in equal steps no longer than h: P its corners in their order round it, three numbers each; T its triangles, three
 * corners each; first[i] the corner that stretch i of the rim starts at, and after the last of them how many there are.
 *
 * Side e of the triangles runs from corner T[e] to corner T[next(e)]. `across` has the same side of the triangle beyond it, or -1 at the
 * rim, and `along` the side that runs from each corner along the rim.
 *
 * The side between two triangles is laid along the other diagonal of the two as long as a corner of the one lies inside the
 * circle through the other three (Lawson's turns). On the hyperboloid the points of a circle lie in one plane, and those
 * inside it are cut off below that plane, so the question is a determinant, and it is asked right however a chart would bend the
 * two: evenTris (chain-gl-geom.js) asks it in the disc, where a long thin triangle can already lie turned over.
 */
export function cutPiece({ rim }, h) {
  const m = rim.length, first = new Int32Array(m + 1);
  for (let i = 0; i < m; i++) first[i + 1] = first[i] + stepsOf(rim[i].size, h);
  const n = first[m], P = new Float64Array(3 * n), T = new Int32Array(3 * n - 6), across = new Int32Array(3 * n - 6).fill(-1), along = new Int32Array(n), todo = [];
  for (let i = 0; i < m; i++) {
    const { side, t0, t1, from } = rim[i], k = first[i + 1] - first[i];
    P.set(from, 3 * first[i]);
    for (let j = 1; j < k; j++) P.set(unitPt(side.at(t0 + ((t1 - t0) * j) / k)), 3 * (first[i] + j));
  }
  const join = (e, f) => { across[e] = f; if (f >= 0) across[f] = e; else along[T[e]] = e; };
  const settle = () => {
    for (let guard = 64 * T.length + 64; todo.length && guard > 0; guard--) {
      const e = todo.pop(), f = across[e];
      if (f < 0) continue;
      const e1 = next(e), e2 = next(e1), f1 = next(f), f2 = next(f1), a = T[e], b = T[e1], c = T[e2], d = T[f2];
      if (!under(P, a, b, c, d)) continue;
      const nf1 = across[f1], ne2 = across[e2], ne1 = across[e1], nf2 = across[f2], t = e - (e % 3), s = f - (f % 3);
      T[t] = a; T[t + 1] = d; T[t + 2] = c;
      T[s] = b; T[s + 1] = c; T[s + 2] = d;
      join(t, nf1); join(t + 1, s + 1); join(t + 2, ne2); join(s, ne1); join(s + 2, nf2);
      todo.push(t, t + 2, s, s + 2);
    }
  };
  // (convex: the triangles from one corner to every side it is not on)
  let E = 0;
  for (let i = 1; i + 1 < m; i++, E += 3) {
    T[E + 1] = first[i]; T[E + 2] = first[i + 1];
    along[first[i]] = E + 1;
    if (E) { join(E, E - 1); todo.push(E); }
  }
  along[first[m - 1]] = E - 1;
  settle();
  const wide = [];
  for (let i = 0; i < m; i++) if (first[i + 1] - first[i] > 1) wide.push(first[i]);
  for (let q = 0; q < wide.length; q++, E += 3) {
    const a = wide[q], e = along[a], e1 = next(e), e2 = next(e1), b = T[e1], c = T[e2], end = b || n, mid = (a + end) >> 1, beyond = across[e1];
    T[e1] = mid;
    T[E] = mid; T[E + 1] = b; T[E + 2] = c;
    along[mid] = E;
    join(E + 1, beyond); join(e1, E + 2);
    if (mid - a > 1) wide.push(a);
    if (end - mid > 1) wide.push(mid);
    todo.push(e2, E + 1);
    settle();
  }
  return { P, T, first };
}

// ---- a level, as the card takes it

/**
 * The sheet with its sides and its lines in steps no longer than h. A corner is SHEET_STRIDE bytes: its place; the way; and
 * four small numbers. A piece's rim is laid twice, for the soft edge a pixel wide round it: once as it is (0) and once to be drawn
 * out along the way (1), which is a place a little beyond the rim. A line's corners come in pairs, one for either side of it
 * (0 and 2), and the way is the line's own direction there.
 */
function emit(sheet, h) {
  const { pieces, lines } = sheet, cut = pieces.map((p) => cutPiece(p, h)), steps = lines.map((l) => stepsOf(l.len, h));
  let corners = 0, fills = 0, thin = 0, bold = 0;
  pieces.forEach(({ rim }, i) => {
    const { T, first } = cut[i];
    corners += first[rim.length];
    fills += T.length;
    // (a stretch with a soft edge has its corners drawn out, and the next one's first corner where that stretch has none)
    rim.forEach((e, k) => { if (!e.covered) { const n = first[k + 1] - first[k]; fills += 6 * n; corners += n + (rim[(k + 1) % rim.length].covered ? 1 : 0); } });
  });
  lines.forEach((l, i) => { corners += 2 * (steps[i] + 1); if (l.bold) bold += 6 * steps[i]; else thin += 6 * steps[i]; });
  const bytes = new ArrayBuffer(corners * SHEET_STRIDE), num = new Float32Array(bytes), small = new Uint8Array(bytes);
  const index = new (corners > 65535 ? Uint32Array : Uint16Array)(fills + thin + bold);
  let v = 0, q = 0;
  const put = (p, way, what, ink, flip, look) => {
    const o = 7 * v, s = SHEET_STRIDE * v + 24;
    num[o] = p[0]; num[o + 1] = p[1]; num[o + 2] = p[2]; num[o + 3] = way[0]; num[o + 4] = way[1]; num[o + 5] = way[2];
    small[s] = what; small[s + 1] = ink; small[s + 2] = flip; small[s + 3] = look;
    return v++;
  };
  const here = [0, 0, 0], before = [0, 0, 0], after = [0, 0, 0];
  pieces.forEach(({ rim, ink, flip }, i) => {
    const { P, T, first } = cut[i], at = v, n = P.length / 3, out = new Int32Array(n).fill(-1);
    const corner = (k, to) => { to[0] = P[3 * k]; to[1] = P[3 * k + 1]; to[2] = P[3 * k + 2]; return to; };
    for (let k = 0; k < n; k++) put(corner(k, here), here, 0, ink, flip, 0);
    for (const t of T) index[q++] = at + t;
    const drawnOut = (k) => (out[k] >= 0 ? out[k] : (out[k] = put(corner(k, here), hypOutwardPt(here, corner((k || n) - 1, before), corner((k + 1) % n, after), 1), 1, ink, flip, 0)));
    rim.forEach((e, r) => {
      for (let k = first[r]; !e.covered && k < first[r + 1]; k++) {
        const l = (k + 1) % n, a = drawnOut(k), b = drawnOut(l);
        index[q++] = at + k; index[q++] = at + l; index[q++] = b;
        index[q++] = at + k; index[q++] = b; index[q++] = a;
      }
    });
  });
  lines.forEach(({ a, b, len, look, ink, flip }, i) => {
    const n = steps[i], pts = sampleHypSeg(a, b, n), at = v, sh = Math.sinh(len);
    for (let k = 0; k <= n; k++) {
      // (the way along the line there: the points' own rule, sampleHypSeg, by how it goes on)
      const ca = -Math.cosh((1 - k / n) * len) / sh, cb = Math.cosh((k / n) * len) / sh, way = [ca * a[0] + cb * b[0], ca * a[1] + cb * b[1], ca * a[2] + cb * b[2]];
      put(pts[k], way, 0, ink, flip, look); put(pts[k], way, 2, ink, flip, look);
      if (k < n) { const o = at + 2 * k; index[q++] = o; index[q++] = o + 1; index[q++] = o + 3; index[q++] = o; index[q++] = o + 3; index[q++] = o + 2; }
    }
  });
  return { bytes, index, corners, fills, thin, bold };
}
