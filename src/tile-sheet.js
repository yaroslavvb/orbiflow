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
// radial views too, though those keep no angles). So a sheet has levels: at level 0 every side is one chord, at each next
// one no chord is longer than half the length before. The painter gives a copy the first level whose chords stand off by
// less than a fifth of a pixel (sheetLevelFor); a copy of a few pixels has the corners of its pieces and no more. What is
// drawn is the same picture at any level.
//
// The cutting. A piece is convex. Its corners are cut into triangles, a side that is halved halves the one triangle that has it, and
// the inside is then cut anew so that no triangle's circle holds another corner (Delaunay's rule, in the plane's own
// measure: `evenIn`). No corner ever stands inside a piece, so its triangles are as many as its rim has steps; and a
// triangle under that rule has a circle no larger than the piece has room for, so no chart and no motion turns it over
// (chain-gl-geom.js, evenTris, says why).
//
//   sheetOf(entry)             the entry's sheet, made once for the entry; null where it holds a strand that is none of these
//   starSheetsOf(collar, stars)   the sheets of the surface's stars (stars-kept.js): what all the tiles round a point hold, as one
//   sheetLevelFor(sheet, kPx)  the level for a copy with kPx device px to the unit where it is largest
//   leastOn(sheet.hull, a, b, c, of)  how near a copy comes: the least of a x + b y + c z on the tile (below)
//   levelMesh(sheet, level)    { bytes, index, corners, fills, thin, bold }: SHEET_STRIDE bytes a corner (see `emit`), and how many
//                              of the index's numbers are the pieces', the thin lines' and the bold lines', in that order

import { apply, det, dist, triArea, unitPt } from './hyp.js';
import { sampleHypSeg, madeOf, normalsOf } from './hyp-pieces.js';
import { hypOutwardPt } from './chain-gl-geom.js';

/** Three numbers for the place, three for the way (out of a piece at its rim, along a line), four small ones: what it is, its ink, its ink in a mirror image, its line's look. */
export const SHEET_STRIDE = 28;
/** The most inks and kinds of line a sheet may have: the lengths of the shader's lists. */
export const SHEET_INKS = 16, SHEET_LOOKS = 4;
/** How far a chord may stand off the side it stands for, device px. */
const OFF_PX = 0.2;
/** No chord is ever cut shorter than this, and no sheet has more levels. */
const FINEST = 0.01;
export const SHEET_LEVELS = 12;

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
  for (const { entry, at } of held) for (const s of entry) {
    const made = s && madeOf(s);
    if (!made || !s.color) return null;
    const over = !!at && det(at) < 0, ink = over ? s.flipColor || s.color : s.color, flip = over ? s.color : s.flipColor || s.color;
    const of = !at ? made : made.map(s.look === 'fill' ? (side) => carried(side, at) : (p) => apply(at, p));
    if (s.look === 'fill') {
      const piece = pieceOf(of, inkOf('fill', ink), inkOf('fill', flip));
      if (!piece) continue;
      pieces.push(piece);
      piece.P.forEach(rises);
      for (const e of piece.rim) longest = Math.max(longest, e.len * (e.t1 - e.t0));
      if (of.some((side) => !side.straight)) straight = false;
    } else if (s.look === 'edge' || s.look === 'plain') {
      const [a, b] = of, len = dist(a, b);
      rises(a); rises(b);
      longest = Math.max(longest, len);
      lines.push({ a, b, len, bold: s.look === 'plain', look: lookOf(s), ink: inkOf(s.look, ink), flip: inkOf(s.look, flip) });
    } else return null;
  }
  if (inks.length > SHEET_INKS || looks.length > SHEET_LOOKS) return null;
  lines.sort((p, q) => p.bold - q.bold);
  // (a side that is no line of the plane can stand out beyond the line between its ends)
  const round = pieces.flatMap((p) => p.rim.filter((e) => !e.side.straight).flatMap((e) => [0.25, 0.5, 0.75].map((u) => e.side.at(e.t0 + u * (e.t1 - e.t0)))));
  const maxR = Math.acosh(top), grow = Math.exp(maxR), corners = pieces.flatMap((p) => p.P).concat(lines.flatMap((l) => [l.a, l.b]), round);
  return {
    inks, looks, pieces, lines, longest, straight, many: held.length > 1,
    most: longest > FINEST ? Math.min(SHEET_LEVELS - 1, Math.ceil(Math.log2(longest / FINEST))) : 0,
    // (how far it goes from its tile's place, by the names the painter's cull reads: chain-gl-insts.js, cullHypBall)
    bounds: { maxR, maxScaleMul: grow, expNegMaxR: 1 / grow, coshMaxR: top, sinhMaxR: Math.sinh(maxR) },
    hull: hullOf(corners),
    cut: -1, levels: [],
  };
}

/** The smallest convex tile that holds the points: its corners and its sides' normals, by their coordinates, and the cosh of how long each side is. null for fewer than three. */
export function hullOf(points) {
  // (on Klein's disc, where the plane's lines are straight: from the leftmost point round, below and then above)
  const all = points.map((p) => ({ p, x: p[0] / p[2], y: p[1] / p[2] })).sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => { const out = []; for (const q of list) { while (out.length > 1) { const [a, b] = out.slice(-2); if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 1e-12) break; out.pop(); } out.push(q); } return out.slice(0, -1); };
  const ring = half(all).concat(half(all.reverse())).map((q) => q.p);
  if (ring.length < 3) return null;
  const n = ring.length, N = normalsOf(ring), at = (list, i) => Float64Array.from({ length: n + 1 }, (_, k) => list[k % n][i]);
  return { n, x: at(ring, 0), y: at(ring, 1), z: at(ring, 2), nx: at(N, 0), ny: at(N, 1), nz: at(N, 2), long: Float64Array.from(ring, (p, k) => Math.cosh(dist(p, ring[(k + 1) % n]))), h: new Float64Array(n + 1) };
}

/**
 * The least of a x + b y + c z on a tile, for the three rows that tell how large a copy is drawn. `of` 1: how high it
 * stands, the cosh of how far its nearest place is from the middle of a round chart (1 where the middle lies in it);
 * 0: the same of a point at infinity, the half-plane's; -1: the sinh of how far it is from a line, the band's (0 where the line runs
 * through it). At a corner, or where the perpendicular meets a side, if it does so between the side's ends
 * (tile-walk.js, coshGapRow, asks the first of these of a hexagon).
 */
export function leastOn({ n, x, y, z, nx, ny, nz, long, h }, a, b, c, of) {
  let least = Infinity, inside = true;
  for (let k = 0; k < n; k++) { const v = (h[k] = a * x[k] + b * y[k] + c * z[k]); if (v < least) least = v; }
  if (of < 0 && least < 0) {
    for (let k = 0; k < n; k++) if (h[k] > 0) return 0;
    return leastOn({ n, x, y, z, nx, ny, nz, long, h }, -a, -b, -c, of);
  }
  h[n] = h[0];
  for (let k = 0; k < n; k++) {
    const s = -(a * nx[k] + b * ny[k] + c * nz[k]), w2 = of + s * s;
    if (s > 1e-12) inside = false;
    if (!(w2 > 0)) continue;
    const w = Math.sqrt(w2), most = long[k] * w * (1 + 1e-12);
    if (w < least && h[k] <= most && h[k + 1] <= most) least = w;
  }
  return inside && of > 0 ? 1 : least;
}

export function sheetLevelFor(sheet, kPx) {
  const x = (kPx * sheet.longest * sheet.longest) / (8 * OFF_PX);
  return x <= 1 ? 0 : x === Infinity ? sheet.most : Math.min(sheet.most, Math.ceil(0.5 * Math.log2(x)));
}

export function levelMesh(sheet, level) {
  while (sheet.cut < level) {
    const l = ++sheet.cut, h = sheet.longest / 2 ** l;
    if (l > 0) for (const piece of sheet.pieces) refine(piece, h);
    sheet.levels[l] = emit(sheet, h);
  }
  return sheet.levels[level];
}

// ---- a piece, cut into triangles

/**
 * A piece as its rim stands at the coarsest: P its corners, rim the stretches of its sides from one corner to the
 * next ({ side, len, t0, t1, a }: a the corner it starts at), T its triangles, three corners each. A side that is no line
 * of the plane starts with its middle as a corner.
 */
function pieceOf(sides, ink, flip) {
  const P = [], rim = [];
  for (const side of sides) {
    if (!(side.len > 0) || !Number.isFinite(side.len) || side.point) continue;
    const from = side.from || side.at(0);
    if (side.straight) { rim.push({ side, len: side.len, t0: 0, t1: 1, a: P.push(from) - 1 }); continue; }
    rim.push({ side, len: side.len, t0: 0, t1: 0.5, a: P.push(from) - 1 });
    rim.push({ side, len: side.len, t0: 0.5, t1: 1, a: P.push(side.at(0.5)) - 1 });
  }
  const n = P.length;
  if (n < 3) return null;
  if (clockwise(P)) return pieceOf(turnedRound(sides), ink, flip);
  // (convex: the triangles from one corner to every side it is not on)
  const T = [];
  for (let i = 1; i + 1 < n; i++) T.push(0, i, i + 1);
  evenIn(T, P);
  let area = 0;
  for (let i = 0; i < T.length; i += 3) area += triArea(P[T[i]], P[T[i + 1]], P[T[i + 2]]);
  return { P, rim, T, ink, flip, area };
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

/** Is d under the plane through a, b and c, which run anticlockwise seen from above, by more than rounding? */
function under(a, b, c, d) {
  const u0 = b[0] - a[0], u1 = b[1] - a[1], u2 = b[2] - a[2], v0 = c[0] - a[0], v1 = c[1] - a[1], v2 = c[2] - a[2], w0 = d[0] - a[0], w1 = d[1] - a[1], w2 = d[2] - a[2];
  const vol = u0 * (v1 * w2 - v2 * w1) - u1 * (v0 * w2 - v2 * w0) + u2 * (v0 * w1 - v1 * w0);
  return vol < 0 && vol * vol > 1e-20 * (u0 * u0 + u1 * u1 + u2 * u2) * (v0 * v0 + v1 * v1 + v2 * v2) * (w0 * w0 + w1 * w1 + w2 * w2);
}

/**
 * The side between two triangles laid along the other diagonal of the two, as long as a corner of the one lies inside the
 * circle through the other three (Lawson's turns). On the hyperboloid the points of a circle lie in one plane, and those
 * inside it are cut off below that plane, so the question is a determinant, and it is asked right however a chart would bend the
 * two: evenTris (chain-gl-geom.js) asks it in the disc, where a long thin triangle can already lie turned over.
 */
function evenIn(T, P) {
  const E = T.length, n = P.length, nb = new Int32Array(E).fill(-1), seen = new Map(), next = (e) => (e % 3 === 2 ? e - 2 : e + 1);
  for (let e = 0; e < E; e++) {
    const a = T[e], b = T[next(e)], key = a < b ? a * n + b : b * n + a, f = seen.get(key);
    if (f === undefined) seen.set(key, e); else { nb[e] = f; nb[f] = e; }
  }
  const todo = [], join = (e, f) => { nb[e] = f; if (f >= 0) nb[f] = e; };
  for (let e = 0; e < E; e++) if (nb[e] > e) todo.push(e);
  for (let guard = 64 * E + 64; todo.length && guard > 0; guard--) {
    const e = todo.pop(), f = nb[e];
    if (f < 0) continue;
    const e1 = next(e), e2 = next(e1), f1 = next(f), f2 = next(f1), a = T[e], b = T[e1], c = T[e2], d = T[f2];
    if (T[f] !== b || T[f1] !== a) continue;
    if (!under(P[a], P[b], P[c], P[d])) continue;
    const nf1 = nb[f1], ne2 = nb[e2], ne1 = nb[e1], nf2 = nb[f2], t = e - (e % 3), s = f - (f % 3);
    T[t] = a; T[t + 1] = d; T[t + 2] = c;
    T[s] = b; T[s + 1] = c; T[s + 2] = d;
    join(t, nf1); join(t + 1, s + 1); join(t + 2, ne2); join(s, ne1); join(s + 2, nf2);
    todo.push(t, t + 2, s, s + 2);
  }
  return T;
}

/** Every stretch of the rim longer than h is halved, and the triangle that has it with it; the inside is then cut anew (evenIn). */
function refine(piece, h) {
  const { P, rim } = piece, cut = new Map(), out = [], n = P.length;
  for (let i = 0; i < rim.length; i++) {
    const e = rim[i], b = rim[(i + 1) % rim.length].a;
    if (!(e.len * (e.t1 - e.t0) > h * (1 + 1e-9))) { out.push(e); continue; }
    const t = 0.5 * (e.t0 + e.t1), m = P.push(unitPt(e.side.at(t))) - 1;
    cut.set(e.a * n + b, m);
    out.push({ ...e, t1: t }, { ...e, t0: t, a: m });
  }
  if (!cut.size) return;
  const T = [], put = (...q) => T.push(...q);
  for (let k = 0; k < piece.T.length; k += 3) {
    let [a, b, c] = [piece.T[k], piece.T[k + 1], piece.T[k + 2]], x = cut.get(a * n + b), y = cut.get(b * n + c), z = cut.get(c * n + a);
    const cuts = (x !== undefined) + (y !== undefined) + (z !== undefined);
    if (cuts === 0) { put(a, b, c); continue; }
    if (cuts === 3) { put(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
    // (turned so that a side that is cut is the first, and with two of them the other is the second)
    while (x === undefined || (cuts === 2 && y === undefined)) { [a, b, c] = [b, c, a]; [x, y, z] = [y, z, x]; }
    if (cuts === 1) put(a, x, c, x, b, c); else put(x, b, y, a, x, y, a, y, c);
  }
  piece.rim = out;
  piece.T = evenIn(T, P);
}

// ---- a level, as the card takes it

/**
 * The sheet as it is cut now, its lines in steps no longer than h. A corner is SHEET_STRIDE bytes: its place; the way; and
 * four small numbers. A piece's rim is laid twice, for the soft edge a pixel wide round it: once as it is (0) and once to be drawn
 * out along the way (1), which is a place a little beyond the rim. A line's corners come in pairs, one for either side of it
 * (0 and 2), and the way is the line's own direction there.
 */
function emit(sheet, h) {
  const { pieces, lines } = sheet, steps = lines.map((l) => 2 ** Math.max(0, Math.ceil(Math.log2(l.len / h) - 1e-9)));
  let corners = 0, fills = 0, thin = 0, bold = 0;
  for (const p of pieces) { corners += p.P.length + p.rim.length; fills += p.T.length + 6 * p.rim.length; }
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
  for (const { P, rim, T, ink, flip } of pieces) {
    const at = v, m = rim.length;
    for (const p of P) put(p, p, 0, ink, flip, 0);
    for (const t of T) index[q++] = at + t;
    const out = v;
    for (let i = 0; i < m; i++) put(P[rim[i].a], hypOutwardPt(P[rim[i].a], P[rim[(i + m - 1) % m].a], P[rim[(i + 1) % m].a], 1), 1, ink, flip, 0);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a = at + rim[i].a, b = at + rim[j].a;
      index[q++] = a; index[q++] = b; index[q++] = out + j;
      index[q++] = a; index[q++] = out + j; index[q++] = out + i;
    }
  }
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
