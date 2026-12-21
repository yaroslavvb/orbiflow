// weave.js — the weave: a band along every short SIMPLE closed geodesic of the surface, "every cut one could make".
//
// The bands belong to the surface alone: a closed geodesic is a conjugacy class of the surface's group, and neither
// the way the surface is cut into pairs of pants nor where the picture stands has a say in it. No DOM here, and no
// drawing: what is drawn, and how, is the caller's.
//
//   weave(model, prev, opts) -> W     the classes, their lengths, and where their lines cross each kind of tile
//   linesOf(model, W, tiles, R)       every line of every visible class that passes within R of the picture's centre
//   bandOf(W, k)                      how wide the band of class k is, and where its length stands for the colour
//   motionOf(model, c), kindOf(model, y, par)    a class's motion from its word; the kind of a tile (for the tests)
//
// HYPERBOLIC. The plane is tiled by hexagons (tree.js); the group carries each KIND of tile (a pair of pants y, front
// or back) onto itself. An element g that carries a tile to another of its kind is a closed geodesic when it slides
// along a line, its AXIS: by its length (a hyperbolic motion), or it slides and turns the plane over (a glide: where
// there are mirrors). The CLASS of g is the family of all the lines its axis is carried to; the class is SIMPLE when
// no two of those lines cross. On an orbifold that reads so:
//   - a line through a cone point of order 2 is carried onto itself by the half turn there: the closed geodesic round
//     two such points is the segment between them, there and back (the product of the two half turns), and it is
//     simple; a line through a cone point of a higher order crosses its own turned copies there and is not;
//   - a line that meets a mirror crosses its own mirror image there and is not simple, unless it meets it at a right
//     angle (then it is its own image) or is the mirror;
//   - no closed geodesic runs into a cusp: a motion that keeps a cusp slides along no line, and is no class.
// A class is KEPT BY A WORD: the names of the steps from tile to tile (tree.js stepOf) of a walk from a tile to the
// tile its motion carries it to. The names stay good whatever the lengths and twists are, so the same word gives the
// same class's motion, its length and its axis for new numbers with no search at all: that is what happens while a
// slider moves.
//
// WHICH classes: the simple ones no longer than CUT times the shortest simple one, lmin (so the measure is the
// surface's own: 2223 is tiny, 3333 is not). A band is as wide as W0 up to FADE0 * lmin and narrows smoothly to
// nothing at CUT * lmin, so a class comes into sight and leaves it with no width; classes up to (CUT + MARGIN) * lmin
// are kept and followed, so that one about to come into sight is already known.
//
// FLAT (2222). The closed geodesics of the pillow run in the directions of the pattern's lattice; the lines of a
// class are the straight lines in one primitive direction through the cone points (each the segment between two cone
// points, there and back), its length the length of that lattice vector. The same rule says which are shown.

import { mul, inv, apply, mdot, mcross, det, unitPt, reflect, matDiff } from './hyp.js';
import { geometry, TileSet, stepOf, locate } from './tree.js';
import { modelOf } from './flat.js';
import { weaveEuclid, linesWeaveEuclid } from './euclidean.js';
import { weaveSphere } from './sphere.js';
import { gcd } from './tc-group.js';

/** A class is shown while it is shorter than CUT times the shortest; its band is full up to FADE0 times; classes up to MARGIN more are followed. */
export const CUT = 1.9, FADE0 = 1.35, MARGIN = 0.2;
/** Half the width of a band at its fullest, as a distance on the surface. */
export const W0 = 0.03;
/**
 * No search looks for classes longer than this (the work grows as e^L). Where (CUT + MARGIN) * lmin is more, on large
 * surfaces whose shortest class is longer than 4.09, less is shown: classes shorter than LMAX - MARGIN * lmin.
 */
export const LMAX = 8.6;
const L_FIRST = 3.2, GROW = 1.5, MAX_CLASSES = 240;
/** Search safety limits (BFS tiles, candidate motions, word trace steps, per-class trace, linesOf tries/lines). */
const MAX_TILES = 2400, MAX_DROPPED = 200, MAX_TRACE = 400, MAX_TRIES = 2e7, MAX_LINES = 150000;
/** How near a line must pass to a tile to count as touching it (sinh of the distance). */
const TOUCH = 1e-8;
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const optsOf = (o = {}) => { const maxTiles = o.maxTiles || MAX_TILES; return { CUT: o.CUT || CUT, FADE0: o.FADE0 || FADE0, MARGIN: o.MARGIN === undefined ? MARGIN : o.MARGIN, W0: o.W0 || W0, LMAX: o.LMAX || LMAX, maxTiles, maxMotions: Math.round(2.5 * maxTiles), maxSteps: 25 * maxTiles, maxClasses: o.maxClasses || MAX_CLASSES, simple: o.simple !== false, between: !!o.between }; };

// ---------------------------------------------------------------------------------------------------------------
// what a geometry gives the weave: its tiles as polygons round their own centres, the kinds of tile, the steps

const KITS = new WeakMap();
export function kitOf(geo) {
  let kit = KITS.get(geo);
  if (kit) return kit;
  const st = geo.st, n = st.pants.length;
  // (every tile is taken in the frame at its own centre, geo.hc and the Mc of geo.nb: see tree.js geometry)
  const poly = geo.hc.map((h, y) => {
    const V = h.verts, m = V.length, real = [];
    // (the chord that cuts a cusp off for measuring is no side of the tile)
    geo.hex[y].sides.forEach((s, j) => { if (s.chord === undefined) real.push(j); });
    const sn = h.sides.map((s) => s.n);
    const snReal = new Float64Array(real.length * 3);
    for (let q = 0; q < real.length; q++) {
      const s = sn[real[q]];
      snReal[3 * q] = s[0]; snReal[3 * q + 1] = s[1]; snReal[3 * q + 2] = s[2];
    }
    return { V, sn, snReal, real, sideCosh: V.map((v, j) => -mdot(v, V[(j + 1) % m])), zs: new Float64Array(m), flat: !!h.flat, radius: h.radius };
  });
  // A crown's collar is built as the double of what it is (tree.js): the group there has more in it than the walk's
  // labels say. The seams of a collar's pants are mirrors, so the front and the back of such a pair of pants are ONE
  // kind of tile (`both`); the collar's top pants, whose seams are no mirrors, is carried onto itself by the mirror
  // through its middle (`flip`, a motion of the group that no step of a walk is).
  const top = st.pants.map((pp) => !!pp[1].twin);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  const both = st.pants.map((pp, y) => !top[y] && (allMirSeams || pp.some((e) => e.k !== undefined)));
  const flip = st.pants.map((pp, y) => (top[y] ? reflect(apply(geo.Ci[y], [1, 0, 0])) : null));
  const skipFlat = poly.some((p) => !p.flat);
  const bases = [];
  for (let y = 0; y < n; y++) { if (skipFlat && poly[y].flat) continue; bases.push({ y, par: 0 }); if (!both[y]) bases.push({ y, par: 1 }); }
  // the lines of a tile that a class may lie on: its cuts, and its mirrors
  const marks = st.pants.map((pp, y) => {
    const out = [];
    // (an open funnel's cuff is no mirror: nothing is reflected in it. A class that lies on it is the cuff itself, known by its cut)
    pp.forEach((e, i) => { if (e.c !== undefined) out.push({ n: geo.hc[y].end[i].n, cut: Number(e.c), mirror: st.cuts[e.c].mir !== undefined && !st.cuts[e.c].open }); });
    if (both[y]) for (let k = 0; k < 3; k++) out.push({ n: apply(geo.Ci[y], geo.hex[y].w[k]), mirror: true });
    if (top[y]) out.push({ n: apply(geo.Ci[y], [1, 0, 0]), mirror: true });
    return out;
  });
  // the cusps a tile runs into: each an ideal point X of the tile's frame, scaled so that the cusp's horocycle of
  // length 1 is the points p with -<p, X> = 1 (pants.js), and the one of length h those with -<p, X> = h
  const ideal = geo.hc.map((h) => h.end.filter((e) => e.kind === 'cusp').map((e) => e.X));
  kit = { poly, skipFlat, top, both, flip, bases, marks, ideal, cusped: ideal.some((a) => a.length > 0), steps: new Map(), typeOf: (y, par) => (both[y] ? 2 * y : 2 * y + par) };
  KITS.set(geo, kit);
  return kit;
}

/** Geometry rounding error (`rough`, max |M J M^T J - I|) and scaled tile/line tolerances (`eps`, `tol`). */
function exactOf(geo, kit) {
  if (kit.rough === undefined) {
    let d = 0, z = 1;
    for (const a of geo.nb) for (const l of a) for (const r of l) { const e = matDiff(mul(r.Mc, inv(r.Mc)), I); if (e > d) d = e; if (r.Mc[8] > z) z = r.Mc[8]; }
    kit.rough = d;
    kit.far = z;
    kit.eps = Math.min(3e-3, Math.max(1e-6, 1e3 * d * z));
    kit.tol = Math.min(2e-4, Math.max(1e-7, 8 * d * z));
  }
  return kit;
}

/** A step's name as a short text, and back: s2 (a seam), m1 (the mirror at end 1), x1:2 (crosscap cut 1 at end 2), c0:-1:1 (across the cut at end 0), t0:1 (across a neck's twin), f (a collar's top pants turned over), p (front for back: stepBy). */
const codeOf = (via) => (
  via.seam !== undefined ? 's' + via.seam
    : via.cross !== undefined ? 'x' + via.cross + ':' + via.i
    : via.twin && via.i !== undefined && via.mirror !== undefined ? 'm' + via.i
    : via.twin ? 't' + via.m + ':' + via.d
    : via.mirror !== undefined ? 'm' + via.i
    : 'c' + via.i + ':' + via.m + ':' + via.d
);
function viaOf(code) {
  const k = code[0];
  if (k === 's') return { seam: Number(code.slice(1)) };
  if (k === 'f') return { flip: 1 };
  if (k === 'm') return { mirror: 0, i: Number(code.slice(1)) };
  const q = code.slice(1).split(':').map(Number);
  if (k === 'x') return { cross: q[0], i: q[1] };
  return k === 't' ? { mirror: 0, twin: 1, m: q[0], d: q[1] } : { cut: 0, i: q[0], m: q[1], d: q[2] };
}
function stepBy(geo, kit, y, par, code) {
  // (p: the same tile of a collar's pants, taken as the back where it was the front: one kind, kitOf)
  if (code === 'p') return { Mc: I, y, par: 1 - par };
  const key = y * 2 + par + '|' + code;
  let s = kit.steps.get(key);
  if (!s) { s = stepOf(geo, y, par, viaOf(code)); kit.steps.set(key, s); }
  return s;
}
/** The motion a word stands for, in the frame at the centre of its first tile; null if the word does not come back to that kind of tile. */
function elementOf(geo, kit, base, word) {
  let M = I, y = base.y, par = base.par;
  for (const code of word) { const s = stepBy(geo, kit, y, par, code); M = mul(M, s.Mc); y = s.y; par = s.par; }
  return y === base.y && (kit.both[y] || par === base.par) ? M : null;
}

/**
 * The motion of the class c (one of W.classes) for the model's present numbers, read from its word: in the frame at
 * the centre of the tile c.base = { y, par } (tree.js: geo.Ci[y] carries the pants' standard position there). It
 * slides along the class's line c.n by c.len. null if the word does not close (it is of another surface).
 */
export function motionOf(model, c) {
  const geo = model.geo || geometry(model.st);
  return elementOf(geo, kitOf(geo), c.base, c.word);
}
/**
 * How many times the word of the class c steps across each cut: { [cut's id]: count }. Whether a count is odd is the
 * class's own, whatever word it is kept by: across a closed curve that has two sides (a cut: a handle's waist) every
 * loop of one class goes an even number of times or every one an odd number. So an odd count says that the class's
 * geodesic runs through that handle, and that it does not divide the surface.
 */
export function crossingsOf(model, c) {
  const geo = model.geo || geometry(model.st), kit = kitOf(geo), out = {};
  let y = c.base.y, par = c.base.par;
  for (const code of c.word) {
    if (code[0] === 'c') { const e = geo.st.pants[y][Number(code.slice(1).split(':')[0])]; if (e && e.c !== undefined) out[e.c] = (out[e.c] || 0) + 1; }
    const s = stepBy(geo, kit, y, par, code);
    y = s.y; par = s.par;
  }
  return out;
}
/** The kind of the tile (y, par): the key of a class's chords (c.chords, a Map from kind to [{ n, span }], each n a line in the frame at the tile's centre). */
export const kindOf = (model, y, par) => kitOf(model.geo || geometry(model.st)).typeOf(y, par);

/** The topology a word belongs to: the pairs of pants and what their ends are. Lengths and twists are not in it. */
const sigOf = (st) => st.pants.map((pp) => pp.map((e) => (e.f !== undefined ? 'f' + e.f + (e.twin ? '~' : '') : e.k !== undefined ? 'k' + e.k : 'c' + e.c + (e.twin ? '~' : e.s === undefined ? '' : e.s ? '+' : '-'))).join(',')).join('|')
  + '#' + st.orders.join(',') + '#' + (st.corners || []).join(',') + '#' + Object.keys(st.cuts).map((c) => c + (st.cuts[c].halfFunnel !== undefined ? 'h' : st.cuts[c].mir !== undefined ? 'm' : st.cuts[c].cross !== undefined ? 'x' : st.cuts[c].crown !== undefined ? 'n' : st.cuts[c].arc !== undefined ? 'a' : st.cuts[c].o !== undefined ? 'o' : '')).join(',')
  + '#' + (st.mirrorDouble || '') + '#' + (st.elementary || '');

// ---------------------------------------------------------------------------------------------------------------
// a motion's axis; a line against a tile; how far two tiles are apart

/** { len, n, glide } of a motion that slides along a line (n: the line's unit normal); null for any other (a turn, a mirror, a motion that keeps a cusp). */
function axisOf(g) {
  const rev = det(g) < 0, tr = g[0] + g[4] + g[8], ch = rev ? (tr + 1) / 2 : (tr - 1) / 2;
  // (a motion that keeps a cusp has ch = 1, and after a long product a little more: no class is as short as 0.001)
  if (!(ch > 1 + 1e-6)) return null;
  // (g - g^-1 = 2 sinh(len) X, and X v = n x v; a glide's square slides twice as far along the same line)
  const len = Math.acosh(ch), h = rev ? mul(g, g) : g, k = 1 / (2 * Math.sinh(rev ? 2 * len : len));
  const a = -(h[5] + h[7]) * k, b = (h[2] + h[6]) * k, c = (h[3] - h[1]) * k, q = a * a + b * b - c * c;
  if (!(q > 0.25)) return null;
  const s = 1 / Math.sqrt(q);
  return { len, n: [a * s, b * s, c * s], glide: rev };
}
/** The foot of the origin on the line n, and the unit tangent there. */
const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
const alongPt = (p, T, s) => { const c = Math.cosh(s), h = Math.sinh(s); return [p[0] * c + T[0] * h, p[1] * c + T[1] * h, p[2] * c + T[2] * h]; };

/**
 * The stretch of the line p cosh s + T sinh s that lies in the tile P (both in the tile's frame): [lo, hi] in s, or
 * null if the line misses the tile. A line that touches the tile, at a corner or all along a side, is IN: a cut runs
 * along the sides of its tiles, and a line through a cone point touches every tile round it.
 */
function clip(P, p, T) {
  let lo = -Infinity, hi = Infinity;
  for (let q = 0; q < P.real.length; q++) {
    const m = P.sn[P.real[q]], A = p[0] * m[0] + p[1] * m[1] - p[2] * m[2], B = T[0] * m[0] + T[1] * m[1] - T[2] * m[2];
    if (Math.abs(A) <= 1e-9 && Math.abs(B) <= 1e-9) continue;              // along this side
    const d = B * B - A * A;                                               // (1 - <m, n>^2: the sine, squared, of the angle they cross at)
    if (d > 1e-14) {
      const s = Math.atanh(-A / B), slack = Math.min(1e-4, TOUCH / Math.sqrt(d));
      if (B > 0) { if (s + slack < hi) hi = s + slack; } else if (s - slack > lo) lo = s - slack;
    } else if (A > TOUCH) return null;                                     // never crosses this side, and lies beyond it
    if (lo > hi) return null;
  }
  return [lo, hi];
}

/** cosh of the distance from the point x to the polygon P (as tree.js coshGap, for a point of the tile's own frame). */
function gapPt(P, x) {
  const V = P.V, S = P.sn, m = V.length, zs = P.zs;
  let inside = !P.flat, best = Infinity;
  for (let k = 0; k < m; k++) { const v = V[k], z = v[2] * x[2] - v[0] * x[0] - v[1] * x[1]; zs[k] = z; if (z < best) best = z; }
  for (let k = 0; k < m; k++) {
    const n = S[k], s = x[0] * n[0] + x[1] * n[1] - x[2] * n[2];
    if (s > 1e-12) inside = false;
    const w = Math.sqrt(1 + s * s), lim = P.sideCosh[k] * w * (1 + 1e-12);
    if (zs[k] <= lim && zs[(k + 1) % m] <= lim && w < best) best = w;
  }
  return inside ? 1 : best;
}
/** cosh of the distance between the tile A and the tile B carried by M (A's frame); stops as soon as it is known to be no more than `stop`. */
function polyGap(A, B, M, stop) {
  let best = Infinity;
  for (let k = 0; k < B.V.length; k++) {
    const v = B.V[k], z = gapPt(A, [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]]);
    if (z < best) { best = z; if (best <= stop) return best; }
  }
  for (let k = 0; k < A.V.length; k++) {
    const u = A.V[k], z = gapPt(B, [M[0] * u[0] + M[3] * u[1] - M[6] * u[2], M[1] * u[0] + M[4] * u[1] - M[7] * u[2], -M[2] * u[0] - M[5] * u[1] + M[8] * u[2]]);
    if (z < best) { best = z; if (best <= stop) return best; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// lines, looked up by their normals whichever way round those are written

class Lines {
  /** Two lines are one if their normals agree to eps times the normal's size, 1 + |a| + |b| (a line far from the middle has a large normal). */
  constructor(eps = 1e-7) { this.maps = []; this.eps = eps; }
  find(type, n) {
    const map = this.maps[type];
    if (!map) return undefined;
    // (the cells are of the normal over its size, which a line that agrees shares to 3 eps: one cell, or two)
    const s = n[2] < 0 ? -1 : 1, a = s * n[0], b = s * n[1], c = s * n[2], w = 1 + Math.abs(a) + Math.abs(b), tol = this.eps * w, Q = 1024, t = 3 * this.eps + 1e-12;
    const x0 = Math.floor((a / w - t) * Q), x1 = Math.floor((a / w + t) * Q), y0 = Math.floor((b / w - t) * Q), y1 = Math.floor((b / w + t) * Q);
    for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) {
      const cell = map.get((ix + 2048) * 4096 + (iy + 2048));
      if (!cell) continue;
      for (let q = 0; q < cell.length; q += 4) if (Math.abs(cell[q] - a) < tol && Math.abs(cell[q + 1] - b) < tol && Math.abs(cell[q + 2] - c) < tol) return cell[q + 3];
    }
    return undefined;
  }
  add(type, n, id) {
    const s = n[2] < 0 ? -1 : 1;
    this.put(type, s * n[0], s * n[1], s * n[2], id);
    if (Math.abs(n[2]) < 20 * this.eps) this.put(type, -s * n[0], -s * n[1], -s * n[2], id);      // (through the middle: either way round)
  }
  put(type, a, b, c, id) {
    const map = this.maps[type] || (this.maps[type] = new Map()), w = 1 + Math.abs(a) + Math.abs(b), key = (Math.floor((a / w) * 1024) + 2048) * 4096 + (Math.floor((b / w) * 1024) + 2048), cell = map.get(key);
    if (cell) cell.push(a, b, c, id); else map.set(key, [a, b, c, id]);
  }
}
const sameLine = (a, b, eps = 1e-7) => { const tol = eps * (1 + Math.abs(a[0]) + Math.abs(a[1])), s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1; return Math.abs(a[0] - s * b[0]) < tol && Math.abs(a[1] - s * b[1]) < tol && Math.abs(a[2] - s * b[2]) < tol; };

/**
 * Tiles already met, by where their centres lie: two tiles of one pair of pants and one side whose centres are within
 * about `near` of each other (a distance) are one tile. What tree.js TileSet does, for any `near`: TileSet's cells
 * hold for a millionth, and where the geometry is rough (exactOf) a tile comes back a thousandth off. The tiles are
 * kept in rings round the middle, half a unit wide, and a ring is read through: a search has a few hundred tiles.
 */
class Spots {
  constructor() { this.map = new Map(); }
  /** true if the tile was new (and is now remembered). c: its centre, on the hyperboloid. */
  add(y, par, c, near) {
    const z = c[2] > 1 ? c[2] : 1, k = 1 / (1 + z), x = c[0] * k, w = c[1] * k, tol = 1e-10 + 2 * near * k;
    const d = Math.log(z + Math.sqrt(z * z - 1)), tag = (y * 2 + par) * 128, ring = Math.min(127, Math.floor(2 * d));
    const lo = Math.max(0, Math.floor(2 * (d - 2 * near) - 1e-6)), hi = Math.min(127, Math.floor(2 * (d + 2 * near) + 1e-6));
    for (let q = lo; q <= hi; q++) {
      const cell = this.map.get(tag + q);
      if (!cell) continue;
      for (let j = 0; j < cell.length; j += 2) if (Math.abs(cell[j] - x) < tol && Math.abs(cell[j + 1] - w) < tol) return false;
    }
    const cell = this.map.get(tag + ring);
    if (cell) cell.push(x, w); else this.map.set(tag + ring, [x, w]);
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the search: every motion of the group, no longer than L, whose axis touches the tile the search sets out from

/**
 * The tiles within rho of the tile (y0, par0), measured tile to tile, exactly (tiles can be long): each with its
 * motion in that tile's frame, and with the step it was reached by, so that its motion can be written as a word.
 */
function near(geo, kit, y0, par0, rho, maxTiles) {
  const A = kit.poly[y0], nb = geo.nb, zR = Math.cosh(rho) * (1 + 1e-9), zIn = Math.cosh(rho);
  const zFar = kit.poly.map((P) => Math.cosh(rho + A.radius + P.radius + 0.01));
  const nodes = [{ y: y0, par: par0, Mc: I, up: -1, r: null, rev: false }], seen = new Spots(), eps = exactOf(geo, kit).eps;
  seen.add(y0, par0, [0, 0, 1], eps);
  let capped = false;
  for (let q = 0; q < nodes.length; q++) {
    if (nodes.length >= maxTiles) { capped = true; break; }
    const t = nodes[q], M = t.Mc, list = nb[t.y][t.par];
    for (let j = 0; j < list.length; j++) {
      const r = list[j], R = r.Mc, cz = M[6] * R[2] + M[7] * R[5] + M[8] * R[8];
      if (cz > zFar[r.y]) continue;
      if (!seen.add(r.y, r.par, [M[0] * R[2] + M[1] * R[5] + M[2] * R[8], M[3] * R[2] + M[4] * R[5] + M[5] * R[8], cz], Math.max(TileSet.slack(cz), eps))) continue;
      const Mn = mul(M, R);
      if (cz > zIn && !(polyGap(A, kit.poly[r.y], Mn, zR) <= zR)) continue;
      nodes.push({ y: r.y, par: r.par, Mc: Mn, up: q, r, rev: det(Mn) < 0 });
    }
  }
  return { nodes, capped };
}

/**
 * The motions. Let g, of length len <= L, slide along an axis that touches the base tile at x, and let m be the point
 * of the axis half way from x to g x. The tile t that holds m is within len / 2 of the base tile, and so is g^-1 t,
 * which holds g^-1 m, half way back; and they are tiles of one kind. So every such g is M_t M_t'^-1 for two tiles of
 * one kind among those within L / 2 of the base tile: a few hundred tiles, where the tiles within L are tens of
 * thousands. (Where the group has more in it than the walk's labels say, kitOf: a collar's top pants may be turned
 * over in between, and of a collar's other pants the front and the back are one kind.)
 */
function motions(kit, base, L, nodes, most) {
  const A = kit.poly[base.y], zL = Math.cosh(L) * (1 + 1e-9), groups = new Map(), cands = [];
  // (an axis that touches the base tile passes within the tile's radius of its centre, and a motion of length len
  // moves a point at the distance r from its axis by d, cosh d - 1 = cosh^2 r (cosh len - 1); a glide, turning the
  // plane over: cosh d + 1 = cosh^2 r (cosh len + 1). So most pairs are let go by one number more, how far the centre
  // is moved. A tile that runs into a cusp has no radius.)
  const zA = A.real.length < A.V.length ? Infinity : Math.cosh(A.radius) ** 2 * (1 + 1e-9);
  nodes.forEach((t, q) => { if (kit.skipFlat && kit.poly[t.y].flat) return; const k = kit.typeOf(t.y, t.par); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(q); });
  // (one motion comes of many pairs of tiles. A motion is known by where it carries the base tile's centre, and by
  // whether it turns the plane over: no two tiles' centres are as near as the cells here are wide, 1 / 65536.)
  const met = new Map();
  let over = false, cusps = null;
  // A motion that keeps a cusp slides along no line, and its trace is a parabolic's, 3; after a long product of rough
  // steps the trace may come out a little more, and the motion then looks like a very short class whose line lies deep
  // in the cusp. No class's line does: the cusp's horoball of length 1 is carried off itself by every motion that does
  // not keep the cusp, so a closed geodesic of length len goes no deeper than the horocycle of length sech(len / 2),
  // and a short one stays out of the horoball altogether. (The line with unit normal n goes down to the horocycle of
  // length |<n, X>|.)
  const deep = (n) => {
    if (!cusps) {
      cusps = [];
      const seen = new Set();
      for (const t of nodes) for (const X of kit.ideal[t.y]) {
        const z = apply(t.Mc, X), key = Math.round((z[0] / z[2]) * 1e6) * 4194304 + Math.round((z[1] / z[2]) * 1e6);
        if (!seen.has(key)) { seen.add(key); cusps.push(z); }
      }
    }
    for (let q = 0; q < cusps.length; q++) { const z = cusps[q]; if (Math.abs(n[0] * z[0] + n[1] * z[1] - n[2] * z[2]) < 0.6) return true; }
    return false;
  };
  const take = (a, b, flip, g) => {
    if (cands.length >= most) { over = true; return; }
    const ka = Math.round(g[2] * 65536), kb = Math.round(g[5] * 65536) * 2 + ((nodes[a].rev !== nodes[b].rev) !== flip ? 1 : 0);
    let set = met.get(ka);
    if (!set) met.set(ka, set = new Set()); else if (set.has(kb)) return;
    set.add(kb);
    const ax = axisOf(g);
    if (!ax) return;
    if (ax.len < 1 && kit.cusped && deep(ax.n)) return;
    const p = footOf(ax.n), T = mcross(ax.n, p), iv = clip(A, p, T);
    if (iv) cands.push({ a, b, flip, len: ax.len, n: ax.n, glide: ax.glide, p, T, lo: iv[0], hi: iv[1] });
  };
  for (const list of groups.values()) {
    const F = kit.flip[nodes[list[0]].y];
    for (let i = 0; i < list.length && !over; i++) {
      const t = nodes[list[i]], X = t.Mc, Y = F ? mul(X, F) : null;
      for (let j = i + 1; j < list.length; j++) {
        const u = nodes[list[j]], Z = u.Mc, rev = t.rev !== u.rev;
        // (the trace of X Z^-1, and with it the length, before anything else is made of the pair)
        const tr = X[0] * Z[0] + X[1] * Z[1] - X[2] * Z[2] + X[3] * Z[3] + X[4] * Z[4] - X[5] * Z[5] - X[6] * Z[6] - X[7] * Z[7] + X[8] * Z[8], ch = rev ? (tr + 1) / 2 : (tr - 1) / 2;
        if (ch > 1 + 1e-6 && ch <= zL) { const d = X[8] * Z[8] - X[6] * Z[6] - X[7] * Z[7]; if (rev ? d + 1 <= zA * (ch + 1) : d - 1 <= zA * (ch - 1)) take(list[i], list[j], false, mul(X, inv(Z))); }
        if (Y) {
          const tf = Y[0] * Z[0] + Y[1] * Z[1] - Y[2] * Z[2] + Y[3] * Z[3] + Y[4] * Z[4] - Y[5] * Z[5] - Y[6] * Z[6] - Y[7] * Z[7] + Y[8] * Z[8], cf = rev ? (tf - 1) / 2 : (tf + 1) / 2;
          if (cf > 1 + 1e-6 && cf <= zL) { const d = Y[8] * Z[8] - Y[6] * Z[6] - Y[7] * Z[7]; if (rev ? d - 1 <= zA * (cf - 1) : d + 1 <= zA * (cf + 1)) take(list[i], list[j], true, mul(Y, inv(Z))); }
        }
      }
    }
  }
  return { cands, over };
}

/** The steps to a tile of the search, and the kind of tile each sets out from. */
function pathTo(nodes, q) {
  const path = [];
  for (; nodes[q].up >= 0; q = nodes[q].up) { const from = nodes[nodes[q].up]; path.push({ y: from.y, par: from.par, via: nodes[q].r.via }); }
  return path.reverse();
}
/**
 * The same step the other way: from the tile it leads to, back. A seam and a mirror are their own way back; across a
 * cut it is the tile along it of the same number m, seen from the other side (pants.js glue: a twist reads the same
 * from both sides), and what was the far tile's side is now the near one's; back from across a neck's twin it is the
 * step across the neck, and the collar's top pants turned over.
 */
function backOf(geo, s) {
  const v = s.via;
  if (v.seam !== undefined) return ['s' + v.seam];
  if (v.cross !== undefined) return ['x' + v.cross + ':' + v.i];
  if (v.twin && v.i !== undefined && v.mirror !== undefined) return ['m' + v.i];
  if (v.twin) { const c = geo.st.pants[s.y][0].c, o = geo.sides[c][0].y === s.y && geo.sides[c][0].i === 0 ? geo.sides[c][1] : geo.sides[c][0]; return ['c' + o.i + ':' + v.m + ':' + s.par, 'f']; }
  if (v.mirror !== undefined) return ['m' + v.i];
  const c = geo.st.pants[s.y][v.i].c, o = geo.sides[c][0].y === s.y && geo.sides[c][0].i === v.i ? geo.sides[c][1] : geo.sides[c][0];
  return ['c' + o.i + ':' + v.m + ':' + s.par];
}
/** The word of the motion M_a (turned over, if flip) M_b^-1: the steps to the tile a, then those to the tile b, back. */
function wordOf(geo, nodes, cand) {
  const word = pathTo(nodes, cand.a).map((s) => codeOf(s.via)), back = pathTo(nodes, cand.b);
  if (nodes[cand.a].par !== nodes[cand.b].par) word.push('p');             // (one kind, front and back: kitOf)
  if (cand.flip) word.push('f');
  for (let q = back.length - 1; q >= 0; q--) word.push(...backOf(geo, back[q]));
  return word;
}

// ---------------------------------------------------------------------------------------------------------------
// one class: where its lines cross each kind of tile

/**
 * Follow the line n (through p, heading T) over one turn of its closed geodesic, from the tile `seed` that holds p,
 * over every tile it touches on the way. In each tile's own frame the line is a CHORD of that kind of tile; and every
 * line of the class that touches a tile of some kind is, in that tile's frame, one of these chords (it is carried there
 * from somewhere on this one turn). So the chords say where the class's lines run in any tile of the picture, and two
 * chords of one kind that cross say that two lines of the class cross: the class is not simple.
 *   -> { chords: Map(kind -> [{ n, span }]), simple, mirror, cut, tiles }, or null if the line runs over more tiles than
 *      any class's does (MAX_TRACE: what was followed is no class's line, or geometry's steps are too rough to go by)
 */
function trace(geo, kit, seed, n, p, T, len) {
  const nb = geo.nb, seen = new Spots(), todo = [seed], chords = new Map(), ws = 1e-6, { eps, tol } = exactOf(geo, kit);
  let mirror = false, cut;
  const note = (y, par, Mi, span) => {
    const P = kit.poly[y];
    if (kit.skipFlat && P.flat) return;
    const type = kit.typeOf(y, par), F = kit.flip[y];
    let list = chords.get(type);
    if (!list) chords.set(type, list = []);
    const put = (m) => { for (const c of list) if (sameLine(c.n, m, tol)) { if (span > c.span) c.span = span; return; } list.push({ n: m, span }); };
    const m = apply(Mi, n);
    put(m);
    if (F) put(apply(F, m));
    for (const mk of kit.marks[y]) if (sameLine(mk.n, m, tol)) { if (mk.mirror) mirror = true; if (mk.cut !== undefined && cut === undefined) cut = mk.cut; }
  };
  seen.add(seed.y, seed.par, [seed.Mc[2], seed.Mc[5], seed.Mc[8]], eps);
  { const Mi = inv(seed.Mc), iv = clip(kit.poly[seed.y], apply(Mi, p), apply(Mi, T)); note(seed.y, seed.par, Mi, iv ? iv[1] - iv[0] : 0); }
  for (let q = 0; q < todo.length; q++) {
    if (todo.length > MAX_TRACE) return null;
    const t = todo[q], list = nb[t.y][t.par];
    for (let j = 0; j < list.length; j++) {
      const r = list[j], Mn = mul(t.Mc, r.Mc), Mi = inv(Mn), iv = clip(kit.poly[r.y], apply(Mi, p), apply(Mi, T));
      if (!iv || iv[1] < -ws || iv[0] > len + ws) continue;
      if (!seen.add(r.y, r.par, [Mn[2], Mn[5], Mn[8]], Math.max(TileSet.slack(Mn[8]), eps))) continue;
      todo.push({ y: r.y, par: r.par, Mc: Mn });
      note(r.y, r.par, Mi, iv[1] - iv[0]);
    }
  }
  // (two lines cross where |<n, n'>| < 1; two that are one line as far as the geometry can tell are no crossing)
  let simple = true;
  const under = 1 - Math.max(1e-9, 8 * tol * tol);
  for (const list of chords.values()) for (let a = 0; a < list.length && simple; a++) for (let b = a + 1; b < list.length; b++) if (Math.abs(mdot(list[a].n, list[b].n)) < under) { simple = false; break; }
  return { chords, simple, mirror, cut, tiles: todo.length };
}

/** The chords of a class for the numbers of geo, from its axis in its base tile's frame (found again from the tile under it if the axis has left that tile). */
function chordsOf(geo, kit, c) {
  const P = kit.poly[c.base.y], p = footOf(c.n), T = mcross(c.n, p), iv = clip(P, p, T);
  let tr = null;
  if (iv && Number.isFinite(iv[0] + iv[1])) { const mid = (iv[0] + iv[1]) / 2; tr = trace(geo, kit, { y: c.base.y, par: c.base.par, Mc: I }, c.n, alongPt(p, T, mid), alongPt(T, p, mid), c.len); }
  else { const t = locate(geo, p, { y: c.base.y, par: c.base.par, M: geo.Ci[c.base.y] }); if (t) tr = trace(geo, kit, { y: t.y, par: t.par, Mc: mul(t.M, geo.C[t.y]) }, c.n, p, T, c.len); }
  return tr ? tr.chords : null;
}

/**
 * Every class no longer than L: from each kind of tile the motions whose axes touch it, the shortest first, and each
 * class followed once, when it is first met. A motion's word is read back before it is trusted: it must give the
 * motion it was written for (`dropped` counts those that do not: there should be none), and what the class keeps
 * is what its word gives, the very length and line a refresh will read from it.
 */
function survey(geo, kit, L, o) {
  const { tol } = exactOf(geo, kit), idx = new Lines(tol), classes = [];
  let tiles = 0, most = 0, capped = false, dropped = 0, steps = 0;
  const worded = (base, nodes, c) => {
    const word = wordOf(geo, nodes, c), g = elementOf(geo, kit, base, word), ax = g && axisOf(g);
    steps += word.length;
    return ax && Math.abs(ax.len - c.len) < tol * (1 + c.len) && sameLine(ax.n, c.n, tol) ? { word, len: ax.len, n: ax.n } : null;
  };
  for (const base of kit.bases) {
    // (a search that has lost its footing stops: the classes found so far stand, and the result says it was cut short)
    if (dropped > MAX_DROPPED || steps > o.maxSteps) { capped = true; break; }
    const w = near(geo, kit, base.y, base.par, L / 2, o.maxTiles), type = kit.typeOf(base.y, base.par), mo = motions(kit, base, L, w.nodes, o.maxMotions), cands = mo.cands;
    tiles += w.nodes.length;
    if (w.nodes.length > most) most = w.nodes.length;
    capped = capped || w.capped || mo.over;
    // (the shortest first: the first motion met along a line is then the one that goes once round)
    cands.sort((a, b) => a.len - b.len);
    for (const c of cands) {
      if (steps > o.maxSteps) break;
      const hit = idx.find(type, c.n);
      if (hit !== undefined) {
        // a class already known: keep the word whose tile the line goes deepest through (it stays in that tile longest
        // as the numbers move). Along a mirror two motions of one length slide, one of them turning the plane over:
        // the one that does not is kept, so that `glide` says the same thing however the surface is cut.
        const cls = classes[hit], span = c.hi - c.lo;
        if (Math.abs(c.len - cls.len) < tol * (1 + cls.len) && (cls.glide === c.glide ? span > cls.span * 1.001 + 1e-9 : cls.glide)) {
          const wd = worded(base, w.nodes, c);
          if (wd) { cls.base = base; cls.word = wd.word; cls.len = wd.len; cls.n = wd.n; cls.span = span; cls.glide = c.glide; }
        }
        continue;
      }
      const wd = worded(base, w.nodes, c);
      if (!wd) { if (++dropped > MAX_DROPPED) break; continue; }
      const mid = (c.lo + c.hi) / 2, tr = trace(geo, kit, { y: base.y, par: base.par, Mc: I }, c.n, alongPt(c.p, c.T, mid), alongPt(c.T, c.p, mid), c.len);
      if (!tr) { if (++dropped > MAX_DROPPED) break; continue; }
      let id = classes.length;
      for (const [ty, list] of tr.chords) for (const ch of list) { const was = idx.find(ty, ch.n); if (was !== undefined) id = was; }
      for (const [ty, list] of tr.chords) for (const ch of list) if (idx.find(ty, ch.n) === undefined) idx.add(ty, ch.n, id);
      if (id < classes.length) continue;                                   // (met before after all)
      classes.push({ base, word: wd.word, len: wd.len, n: wd.n, span: c.hi - c.lo, glide: c.glide, simple: tr.simple, mirror: tr.mirror, cut: tr.cut, chords: tr.chords });
    }
  }
  classes.sort((a, b) => a.len - b.len);
  return { classes, tiles, most, capped: capped || dropped > MAX_DROPPED || steps > o.maxSteps, dropped };
}

// ---------------------------------------------------------------------------------------------------------------
// W

const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/**
 * The band of class k: half its width as a distance on the surface (W0 while the class is shorter than FADE0 * lmin,
 * narrowing smoothly to 0 at CUT * lmin), and t in [0, 1]: where its length stands between lmin and CUT * lmin, for
 * its colour. Both move with the numbers without a jump.
 */
export function bandOf(W, k) {
  const c = W.classes[k];
  if (!c || !(W.lmin > 0) || c.lost) return { half: 0, t: 0 };
  const x = c.len / W.lmin;
  return { half: W.W0 * (1 - smooth((x - W.fade0) / (W.cut - W.fade0))), t: Math.max(0, Math.min(1, (x - 1) / (W.CUT - 1))) };
}
const shown = (W, k) => bandOf(W, k).half > 0;

/** Effective 2-sided length scale on crosscap surfaces: a 1-sided crosscap core has half its 2-sided collar length. */
const effLen = (c, hasX) => (hasX && c.glide ? 2 * c.len : c.len);

/** lmin, and the chords of the classes in sight laid out for linesOf. */
function settle(W, geo, kit, all = false) {
  const hasX = !!(geo && geo.st && geo.st.X > 0);
  let lmin = Infinity;
  for (const c of W.classes) if (!c.lost) { const el = effLen(c, hasX); if (el < lmin) lmin = el; }
  W.lmin = Number.isFinite(lmin) ? lmin : null;
  // The CUT in force. Where (CUT + MARGIN) * lmin is beyond LMAX the search stopped at LMAX, and what is in sight ends
  // at LMAX - MARGIN * lmin: a rule of the surface's own numbers still, and one that moves with them without a jump.
  if (W.lmin) {
    const o = W.opt, free = Math.max(1.02, Math.min(o.CUT, o.LMAX / W.lmin - o.MARGIN));
    W.cut = W.hold === undefined ? free : Math.min(free, W.hold);
    W.fade0 = 1 + (o.FADE0 - 1) * ((W.cut - 1) / (o.CUT - 1));
    if (W.capped === null || W.capped === 'length') W.capped = W.cut < o.CUT ? 'length' : null;
  }
  const lists = new Map();
  W.classes.forEach((c, k) => {
    const vis = shown(W, k);
    if (!c.lost && !c.chords && (vis || all)) { c.chords = chordsOf(geo, kit, c); if (!c.chords) c.lost = true; }
    if (!vis || !c.chords) return;
    for (const [ty, list] of c.chords) { let a = lists.get(ty); if (!a) lists.set(ty, a = []); for (const ch of list) a.push(ch.n[0], ch.n[1], ch.n[2], k); }
  });
  W.pack = new Map([...lists].map(([ty, a]) => [ty, { m: a.length / 4, a: Float64Array.from(a) }]));
  W.geo = geo;
  W._kagomeClr = null;
  return W;
}

/**
 * How far the numbers have gone since the last walk, as a share of what they may: at 1 a class that the walk did not
 * keep may have come into sight, and it is time to walk again. Three measures, the largest counts: how far the kept
 * classes' own lengths have moved (half of what parts "in sight" from "kept"); how far a cut has been twisted (a class
 * that crosses it four times at most changes by that much, against MARGIN * lmin); how far a cut's length has moved.
 */
function staleOf(W, st) {
  if (!(W.lmin > 0)) return 0;
  const o = W.opt, room = o.MARGIN * W.lmin, half = 0.5 * Math.log((W.cut + o.MARGIN) / W.cut);
  let s = 0;
  for (const c of W.classes) if (!c.lost) s = Math.max(s, Math.abs(Math.log(c.len / c.len0)) / half);
  for (const id of Object.keys(st.cuts)) {
    const a = st.cuts[id], b = W.at[id];
    if (!b) continue;
    s = Math.max(s, (Math.abs(a.tw - b.tw) * a.len * 4) / room, (Math.abs(Math.log(a.len / b.len)) * 8) / room);
  }
  return s;
}

/** The same classes for new numbers: every word read again, no walk. */
function again(geo, kit, prev, all = false) {
  const classes = prev.classes.map((c) => {
    const g = elementOf(geo, kit, c.base, c.word), ax = g && axisOf(g);
    return ax ? { ...c, len: ax.len, n: ax.n, chords: null, lost: false } : { ...c, chords: null, lost: true };
  });
  const W = settle({ ...prev, classes, pack: null, fresh: false }, geo, kit, all);
  W.stale = staleOf(W, geo.st);
  return W;
}

function afresh(geo, kit, sig, o, was) {
  const st = geo.st, t0 = now(), reach = o.CUT + o.MARGIN;
  const base = { kind: 'H', sig, opt: o, CUT: o.CUT, MARGIN: o.MARGIN, W0: o.W0, cut: o.CUT, fade0: o.FADE0, stale: 0, capped: null, fresh: true, at: Object.fromEntries(Object.entries(st.cuts).map(([id, c]) => [id, { len: c.len, tw: c.tw }])) };
  // A sphere with three cone points has no simple closed geodesic at all (a simple closed curve on it goes round one
  // cone point): nothing to look for.
  const cutLens = Object.values(st.cuts).map((c) => c.len);
  if (!cutLens.length && o.simple) return settle({ ...base, classes: [], walk: { L: 0, tiles: 0, round: 0, passes: 0, ms: 0, dropped: 0, rough: exactOf(geo, kit).rough } }, geo, kit);
  const hasX = !!(st && st.X > 0);
  // (every cut of the surface, shown or hidden, is a simple class: the shortest simple class is no longer than they are)
  const upper = cutLens.length && o.simple ? Math.min(...cutLens) : Infinity, most = Math.min(o.LMAX, reach * upper * (1 + 1e-9));
  let L = Math.min(most, L_FIRST), got, pool, passes = 0, tiles = 0, round = 0, capped = null, lmin = null, lid = Infinity, less = 0;
  for (;;) {
    passes++;
    got = survey(geo, kit, L, o);
    tiles += got.tiles;
    round = Math.max(round, got.most);
    pool = o.simple ? got.classes.filter((c) => c.simple) : got.classes;
    lmin = pool.length ? Math.min(...pool.map((c) => effLen(c, hasX))) : null;
    if (got.capped) {
      // Cut short. If it found a class all the same, the rule asks for no more than (CUT + MARGIN) times that class's
      // length: where that is less than this pass went, the search is made again that far and no farther, and is then
      // whole (the first pass goes to 3.2 whatever the surface, and a surface whose shortest class is a hundredth
      // long has thousands of tiles within 1.6 of a tile).
      lid = Math.min(lid, L);
      const far = lmin === null ? Infinity : reach * lmin * (1 + 1e-9);
      if (far < 0.9 * L && less < 4) { less++; L = far; continue; }
      capped = 'tiles'; break;
    }
    const need = lmin === null ? Math.min(most, L * GROW) : reach * lmin * (1 + 1e-9);
    if (need <= L * (1 + 1e-7) || L >= o.LMAX) break;
    if (need >= 0.9 * lid) { capped = 'tiles'; break; }
    L = Math.min(o.LMAX, need);
  }
  // (nothing as short as the search may go: every cut is longer than LMAX)
  if (lmin === null) capped = capped || 'length';
  const W = { ...base, classes: [], walk: { L, tiles, round, passes, ms: 0, dropped: got.dropped, rough: kit.rough }, capped };
  if (lmin !== null) {
    // (a search that was stopped short shows less, and says so: the rule's CUT comes down to what was looked at, and
    // stays there until the next search)
    if (capped && reach * lmin > L * (1 + 1e-6)) W.hold = Math.max(1.02, L / lmin - o.MARGIN);
    let keep = pool.filter((c) => c.len <= Math.min(reach * lmin, o.LMAX) * (1 + 1e-7));
    if (keep.length > o.maxClasses) { keep = keep.slice(0, o.maxClasses); W.hold = Math.max(1.02, Math.min(W.hold === undefined ? o.CUT : W.hold, keep[keep.length - 1].len / lmin - o.MARGIN)); W.capped = W.capped || 'classes'; }
    W.classes = keep.map((c) => ({ key: c.base.y + '.' + c.base.par + ':' + c.word.join(' '), len: c.len, len0: c.len, simple: c.simple, glide: c.glide, mirror: c.mirror, cut: c.cut, base: c.base, word: c.word, n: c.n, chords: c.chords, born: false, lost: false }));
  }
  settle(W, geo, kit);
  // a class the walk before did not keep, already in sight: it is born, to be faded in; the others keep their names
  if (was) {
    const idx = new Lines(kit.tol);
    was.classes.forEach((c, k) => { if (c.chords) for (const [ty, list] of c.chords) for (const ch of list) idx.add(ty, ch.n, k); });
    W.classes.forEach((c, k) => {
      let hit;
      for (const [ty, list] of c.chords) { for (const ch of list) { hit = idx.find(ty, ch.n); if (hit !== undefined) break; } if (hit !== undefined) break; }
      if (hit !== undefined) c.key = was.classes[hit].key; else c.born = shown(W, k);
    });
  }
  W.walk.ms = now() - t0;
  return W;
}

/**
 * The weave of a surface.
 *   weave(model)                     a full walk: every simple class up to (CUT + MARGIN) * lmin
 *   weave(model, prev)               prev's classes for the model's present lengths and twists, with no walk: each
 *                                    word is read again (its motion, its length, its axis), and the classes in sight
 *                                    are followed over the present tiles. The classes are prev's, in prev's order,
 *                                    under prev's keys. For a slider's every frame. If prev is of another surface or
 *                                    other cuts, a full walk is made instead (W.fresh says which it was).
 *   weave(model, null, { was: W })   a full walk that knows what was kept before: a class it finds that W did not
 *                                    have and that is already in sight carries born: true; the others keep W's keys.
 * W.stale: how far the numbers have gone since the last full walk, as a share of what they may (staleOf): from 1 on a
 * class the walk did not keep may be in sight, so walk again (off the frame: a walk takes tens of milliseconds).
 * W.capped: null, or why less is shown than the rule asks: 'length' (lmin is so long that (CUT + MARGIN) * lmin is
 * beyond LMAX: W.cut, the CUT in force, is LMAX / lmin - MARGIN, which moves with the numbers as smoothly as lmin
 * does), 'tiles' (a search was cut short, at maxTiles tiles round a tile or at what a search may cost otherwise:
 * classes may be missing), 'classes' (more than maxClasses: the shortest are kept). The last two hold W.cut where the
 * search left it until the next search: a jump there. Neither happens for numbers the sliders reach.
 * W.walk: what the last search did. L (how long the classes it looked for), tiles, round (the most tiles round one
 * tile), passes, ms, dropped (motions given up: none, unless geometry's steps are too rough to go by) and rough (how
 * exact geometry's steps were, exactOf: 1e-14 for a surface as it starts, 1e-9 at worst in the corners of the sliders;
 * from 1e-7 on, with a cut 12 long and more, a length is good to a few digits, and a class may be listed twice or
 * missed).
 * opts: CUT, FADE0, MARGIN, W0, LMAX, maxTiles, maxClasses; simple: false keeps the classes that are not simple too
 * (each says which it is), and lmin is then the shortest of all; between (2222 only): the lines half way between
 * the rows of cone points instead of through them. A refresh keeps the options of the W it is given.
 */
export function weave(model, prev = null, opts = {}) {
  if (model.kind === 'B') {
    const o = optsOf(opts);
    return { kind: 'B', opt: o, CUT: o.CUT, MARGIN: o.MARGIN, W0: o.W0, cut: o.CUT, fade0: o.FADE0, stale: 0, capped: null, fresh: true, lmin: null, classes: [], walk: { L: 0, tiles: 0, round: 0, passes: 0, ms: 0, dropped: 0, rough: 0 } };
  }
  if (model.kind === 'S') return weaveSphere(model.st);
  if (model.kind === 'E') {
    if (model.euclid) return weaveEuclid(model.st, opts);
    const old = prev && prev.kind === 'E' ? prev : opts.was && opts.was.kind === 'E' ? opts.was : null;
    return weaveFlat(model, old ? { ...old.opt, ...opts } : opts);
  }
  if (model.st.elementary) {
    const o = optsOf(opts), len = model.st.cuts[1].len;
    return {
      kind: 'H', elementary: model.st.elementary, opt: o, CUT: o.CUT, MARGIN: o.MARGIN, W0: o.W0,
      cut: o.CUT, fade0: o.FADE0, stale: 0, capped: null, fresh: true, lmin: len,
      classes: [{ key: 'elem:1', len, len0: len, simple: true, glide: model.st.elementary === 'fx', mirror: model.st.elementary === 'f*', cut: 1, born: false, lost: false }],
      walk: { L: len, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
    };
  }
  const geo = model.geo || geometry(model.st), kit = kitOf(geo), sig = sigOf(geo.st);
  if (prev && !opts.full && prev.kind === 'H' && prev.sig === sig) return again(geo, kit, prev);
  const old = opts.was || (opts.full ? prev : null), was = old && old.kind === 'H' && old.sig === sig ? again(geo, kit, old, true) : null;
  return afresh(geo, kit, sig, optsOf({ ...(was ? was.opt : {}), ...opts }), was);
}

/**
 * How fast the length of class a grows as the surface is twisted along class g, per turn of g: Wolpert's formula, the
 * length of g times the sum, over the points where a and g cross on the surface, of the cosine of the angle from a to g
 * there, turned anticlockwise (for lines, which have no direction, a turn of less than a half). It is the surface's own:
 * no cut of the page enters it, and the page turns no slider to read it. A crossing is where a chord of a and a chord of
 * g in one kind of tile meet inside the tile, so each crossing on the surface is counted once; a tile of the mirror
 * image (par 1) is read in a mirrored frame, so its angles count the other way round; a tile that is its own mirror
 * image (along a seam or a mirror: `both`, `flip`) has no way round, and counts nothing. In the flat plane two
 * directions cross 2 |det| times, the determinant of their lattice vectors in the lattice's basis, all at one angle.
 *   rateOf(model, W) -> (ka, kg) -> the rate for W.classes[ka] and W.classes[kg]; NaN where a class has no chords.
 */
const EDGE = 1e-9;
export function rateOf(model, W) {
  if (W.kind === 'E') {
    return (ka, kg) => {
      const a = W.classes[ka], g = W.classes[kg];
      if (!a || !g || !a.v || !g.v || !(W.D > 0) || !(a.len > 0)) return NaN;
      const dt = a.v[0] * g.v[1] - a.v[1] * g.v[0], dp = a.v[0] * g.v[0] + a.v[1] * g.v[1];
      // (the sign as the page's Twist turns: a positive Twist along g lengthens a where this is positive)
      return (-2 * dt * dp) / (W.D * a.len);
    };
  }
  const geo = model.geo || geometry(model.st), kit = kitOf(geo), memo = new Map();
  return (ka, kg) => {
    const key = ka + ',' + kg;
    let r = memo.get(key);
    if (r !== undefined) return r;
    r = NaN;
    const a = W.classes[ka], g = W.classes[kg];
    if (a && g && !a.lost && !g.lost && a.chords && g.chords) {
      let s = 0;
      for (const [ty, la] of a.chords) {
        const lg = g.chords.get(ty), y = ty >> 1;
        if (!lg || kit.both[y] || kit.flip[y]) continue;
        const P = kit.poly[y], sg = ty & 1 ? -1 : 1;
        for (const x of la) for (const z of lg) {
          const nx = x.n, nz = z.n, c = mdot(nx, nz) / Math.sqrt(mdot(nx, nx) * mdot(nz, nz));
          if (!(Math.abs(c) < 1 - 1e-12)) continue;
          const X0 = mcross(nx, nz), q = -mdot(X0, X0);
          if (!(q > 0)) continue;
          const k = (X0[2] < 0 ? -1 : 1) / Math.sqrt(q), X = [X0[0] * k, X0[1] * k, X0[2] * k];
          // (a crossing on a side of the tile, as where a class crosses a cut or a seam, is in the tile beyond it too:
          // half in each, a quarter at a corner)
          let part = 1;
          for (const j of P.real) { const v = mdot(X, P.sn[j]); if (v > EDGE) { part = 0; break; } if (v > -EDGE) part *= 0.5; }
          if (!part) continue;
          const ua = mcross(nx, X), ug = mcross(nz, X), w = mdot(ua, ug) * mdot(mcross(X, ua), ug);
          if (w) s += part * sg * Math.abs(c) * Math.sign(w);
        }
      }
      r = g.len * s;
    }
    memo.set(key, r);
    return r;
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the lines in the picture

function feetHash(ix, iy, k) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(k, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

/** Lines already listed, by class and by the foot of the picture's centre on them (and their direction: at the centre itself a foot says nothing). */
class Feet {
  constructor(initialCap = 4096) {
    let cap = 256;
    while (cap < initialCap) cap <<= 1;
    this.gen = 1;
    this.n = 0;
    this.crowded = 0;
    this._alloc(cap);
  }
  _alloc(cap) {
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.slotGen = new Int32Array(cap);
    this.slotIx = new Int32Array(cap);
    this.slotIy = new Int32Array(cap);
    this.slotK = new Int32Array(cap);
    this.slotX = new Float64Array(cap);
    this.slotY = new Float64Array(cap);
    this.slotDx = new Float64Array(cap);
    this.slotDy = new Float64Array(cap);
  }
  reset() {
    this.n = 0;
    this.crowded = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }
  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldIx = this.slotIx, oldIy = this.slotIy, oldK = this.slotK;
    const oldX = this.slotX, oldY = this.slotY, oldDx = this.slotDx, oldDy = this.slotDy;
    const g = this.gen;
    this._alloc(oldCap << 1);
    const { slotGen, slotIx, slotIy, slotK, slotX, slotY, slotDx, slotDy, mask } = this;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const ix = oldIx[i], iy = oldIy[i], k = oldK[i];
      let s = feetHash(ix, iy, k) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g;
      slotIx[s] = ix; slotIy[s] = iy; slotK[s] = k;
      slotX[s] = oldX[i]; slotY[s] = oldY[i]; slotDx[s] = oldDx[i]; slotDy[s] = oldDy[i];
    }
  }
  addXYZ(k, n0, n1, n2) {
    const w = Math.sqrt(1 + n2 * n2), q = n2 / (w + w * w), x = n0 * q, y = n1 * q, dx = n0 / w, dy = n1 / w;
    const Q = 8192, tol = 1e-9 + 1e-6 * (1 - x * x - y * y), fx = x * Q, fy = y * Q, ix = Math.floor(fx), iy = Math.floor(fy), tq = tol * Q;
    const g = this.gen, mask = this.mask;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotK = this.slotK;
    const slotX = this.slotX, slotY = this.slotY, slotDx = this.slotDx, slotDy = this.slotDy;
    const h0 = feetHash(ix, iy, k);
    let s = h0 & mask;
    let cellCnt = 0;
    while (slotGen[s] === g) {
      if (slotIx[s] === ix && slotIy[s] === iy && slotK[s] === k) {
        if (Math.abs(slotX[s] - x) < tol && Math.abs(slotY[s] - y) < tol && Math.abs(Math.abs(slotDx[s] * dx + slotDy[s] * dy) - 1) < 1e-6) return false;
        cellCnt++;
      }
      s = (s + 1) & mask;
    }
    const rx = fx - ix, ry = fy - iy;
    if (rx < tq || rx >= 1 - tq || ry < tq || ry >= 1 - tq) {
      const x0 = rx < tq ? -1 : 0, x1 = rx >= 1 - tq ? 1 : 0, y0 = ry < tq ? -1 : 0, y1 = ry >= 1 - tq ? 1 : 0;
      for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) {
        if (a === 0 && b === 0) continue;
        const cx = ix + a, cy = iy + b;
        let ns = feetHash(cx, cy, k) & mask;
        while (slotGen[ns] === g) {
          if (slotIx[ns] === cx && slotIy[ns] === cy && slotK[ns] === k) {
            if (Math.abs(slotX[ns] - x) < tol && Math.abs(slotY[ns] - y) < tol && Math.abs(Math.abs(slotDx[ns] * dx + slotDy[ns] * dy) - 1) < 1e-6) return false;
          }
          ns = (ns + 1) & mask;
        }
      }
    }
    // (lines of one class whose feet fall in one cell, a ten-thousandth wide, are the few that cross at one point. A
    // cell that fills up holds one line over and over, each time a little off: tiles that geometry's rough steps
    // have doubled. Those are let go, and the list says it is not to be trusted.)
    if (cellCnt >= 64) { this.crowded++; return false; }
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s = h0 & m2;
      while (sg2[s] === g) s = (s + 1) & m2;
    }
    this.slotGen[s] = g;
    this.slotIx[s] = ix; this.slotIy[s] = iy; this.slotK[s] = k;
    this.slotX[s] = x; this.slotY[s] = y; this.slotDx[s] = dx; this.slotDy[s] = dy;
    this.n++;
    return true;
  }
}
const sharedFeet = new Feet();

/**
 * Every line of every class in sight that passes within R of the picture's centre, each once.
 *   hyperbolic: linesOf(model, W, tiles, R) -> [{ n, k }]: n the line's unit normal in the picture, k its class in
 *     W.classes; tiles: tree.js tilesNear(geo, R, ...), the tiles that meet that disc, however they were walked.
 *   flat:       linesOf(model, W, null, R)  -> [{ p, t, k }]: a point (the foot of the picture's centre) and a unit
 *     direction, as flat.js sceneFlat gives the cut's lines.
 * W must be of the model's present numbers (weave(model, W) first, after a slider moved). A line is listed from the
 * tile that holds the foot of the picture's centre on it: one tile, or the few that share that point.
 * The list carries capped: true where it is not to be trusted (never for numbers the sliders reach): it was handed
 * more tiles than a picture has, or tiles that are the same tile over and over (tilesNear, where a cut is 12 long
 * and more, runs to its own limit of 60 000 tiles).
 */
export function linesOf(model, W, tiles, R) {
  if (!W || W.kind === 'B') return [];
  if (W.kind === 'S') return W.bands || [];
  if (W.kind === 'E') return model.euclid ? linesWeaveEuclid(model.st, W, R) : linesFlat(model, W, R);
  if (model.st.elementary) {
    const n = apply(model.st.view, [0, 1, 0]);
    return Math.abs(Math.asinh(n[2])) <= R + 1 ? [{ n, k: 0 }] : [];
  }
  const geo = model.geo || geometry(model.st), kit = kitOf(geo), sh = Math.sinh(R), out = [];
  if (!W.pack || !W.pack.size) return out;
  const seen = sharedFeet;
  seen.reset();
  const both = kit.both, polys = kit.poly, pack = W.pack, hc = geo.hc;
  const nY = hc.length;
  const pkArr = new Array(nY * 2);
  const zTileLim = new Float64Array(nY);
  for (let y = 0; y < nY; y++) {
    zTileLim[y] = Math.cosh(R + hc[y].radius + 1e-4);
    const p0 = pack.get(2 * y);
    pkArr[2 * y] = p0 || null;
    pkArr[2 * y + 1] = both[y] ? (p0 || null) : (pack.get(2 * y + 1) || null);
  }
  let work = 0;
  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    const pk = pkArr[2 * t.y + t.par];
    if (!pk) continue;
    const M = t.Mc || mul(t.M, geo.C[t.y]);
    const m8 = M[8];
    if (m8 > zTileLim[t.y]) continue;
    // (a picture is a few thousand tiles and a few hundred lines to try in each: a million tries, and some tens of
    // thousands of lines. Where the numbers are far beyond the sliders tilesNear may hand over its 60 000 tiles, most
    // of them twice: the list then stops short, and says so)
    if ((work += pk.m) > MAX_TRIES || out.length > MAX_LINES) { out.capped = true; break; }
    const P = polys[t.y], snReal = P.snReal, snLen = snReal.length, a = pk.a, pm = pk.m;
    const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7];
    const o0 = -m6, o1 = -m7, o2 = m8;                                       // the picture's centre, in the tile's frame
    for (let j = 0, aj = 0; j < pm; j++, aj += 4) {
      const n0 = a[aj], n1 = a[aj + 1], n2 = a[aj + 2], s = o0 * n0 + o1 * n1 - o2 * n2;
      if (s > sh || s < -sh) continue;
      const f0 = o0 - s * n0, f1 = o1 - s * n1, f2 = o2 - s * n2, tol = 1e-9 * f2;     // its foot on the line
      let inside = true;
      for (let q = 0; q < snLen; q += 3) { if (f0 * snReal[q] + f1 * snReal[q + 1] - f2 * snReal[q + 2] > tol) { inside = false; break; } }
      if (!inside) continue;
      const nx = m0 * n0 + m1 * n1 + m2 * n2, ny = m3 * n0 + m4 * n1 + m5 * n2, nz = -s, k = a[aj + 3];
      if (seen.addXYZ(k, nx, ny, nz)) out.push({ n: [nx, ny, nz], k });
    }
  }
  if (seen.crowded) out.capped = true;
  return out;
}

/**
 * How deep each class's line climbs into a cusp: out[k], for W.classes[k], is the most that model.js cuspDepth would
 * say of a point of that line (the depth below the cusp's own horocycle, as the page measures the middle of the
 * picture, which it lets go CUSP_DEPTH_MAX deep and no deeper); -Infinity for a class that meets no tile with a cusp.
 * It is the class's own: every line of a class climbs every cusp it meets as far.
 * A line of unit normal n and a cusp X (a null vector): along the line -<p, X> is least where the line is nearest
 * the cusp, and there it is |<n, X>|. Each chord of the class (W.pack: the class's lines through a kind of tile, in
 * the frame at the tile's centre) is tried against the cusps that are ends of that tile, as cuspDepth tries the
 * tile the middle stands on.
 * (page.js, the half-plane's Play: a closed line that climbs a cusp further than the picture may follow is no line
 * to slide along, and where the cusp is the top of the half-plane those are the very lines that stand upright.)
 */
export function cuspReach(model, W) {
  const out = new Float64Array(W && W.classes ? W.classes.length : 0).fill(-Infinity);
  if (!W || W.kind !== 'H' || !W.pack || !W.pack.size || model.st.elementary) return out;
  const geo = model.geo || geometry(model.st), kit = kitOf(geo);
  for (let y = 0; y < geo.hex.length; y++) {
    const ends = [];
    for (const e of geo.hex[y].end) if (e.kind === 'cusp') ends.push(apply(geo.Ci[y], e.X));
    if (!ends.length) continue;
    for (let par = 0; par < 2; par++) {
      const pk = W.pack.get(kit.both[y] ? 2 * y : 2 * y + par);
      if (!pk) continue;
      for (let j = 0, aj = 0; j < pk.m; j++, aj += 4) {
        const k = pk.a[aj + 3];
        for (const X of ends) {
          const d = -Math.log(Math.abs(pk.a[aj] * X[0] + pk.a[aj + 1] * X[1] - pk.a[aj + 2] * X[2]));
          if (d > out[k]) out[k] = d;
        }
      }
      if (kit.both[y]) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// 2222

/**
 * The classes of the pillow: the primitive vectors a v1 + b v2 of the pattern's lattice (one of each pair v, -v), by
 * length. Nothing is followed here and nothing can be missed: the list is made anew each time, a class's key is its
 * (a, b), which names the same class while the Length and the Twist move, and W.stale is 0.
 */
function weaveFlat(model, opts) {
  const o = optsOf(opts), m = modelOf(model.st), v1 = m.v1, v2 = m.v2, D = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]);
  const reach = o.CUT + o.MARGIN, first = Math.min(Math.hypot(v1[0], v1[1]), Math.hypot(v2[0], v2[1])), far = reach * first * (1 + 1e-9);
  const A = Math.ceil((far * Math.hypot(v2[0], v2[1])) / D), B = Math.ceil((far * Math.hypot(v1[0], v1[1])) / D), list = [];
  for (let a = 0; a <= A; a++) for (let b = a === 0 ? 1 : -B; b <= B; b++) {
    if (gcd(a, b) !== 1) continue;
    const v = [a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]], len = Math.hypot(v[0], v[1]);
    if (len <= far) list.push({ key: a + ',' + b, len, len0: len, simple: true, glide: false, mirror: false, cut: a === 1 && b === 0 ? 1 : undefined, v, born: false, lost: false });
  }
  list.sort((p, q) => p.len - q.len);
  const lmin = list[0].len;
  return { kind: 'E', opt: o, CUT: o.CUT, MARGIN: o.MARGIN, W0: o.W0, cut: o.CUT, fade0: o.FADE0, stale: 0, capped: null, fresh: true, lmin, D, classes: list.filter((c) => c.len <= reach * lmin * (1 + 1e-9)), walk: { L: far, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 } };
}
function linesFlat(model, W, R) {
  const V = model.st.view, a = V[0], b = V[1], c = V[3], d = V[4], dt = a * d - b * c, out = [];
  const ox = (b * V[5] - d * V[2]) / dt, oy = (c * V[2] - a * V[5]) / dt;          // the picture's centre, in the model's plane
  W.classes.forEach((cls, k) => {
    if (!shown(W, k)) return;
    // the lines in the direction v through the cone points (which are half the lattice) stand D / (2 |v|) apart, one
    // through the model's origin; with opts.between, the lines half way between those (where the page draws 2222's cut)
    const ux = cls.v[0] / cls.len, uy = cls.v[1] / cls.len, nx = -uy, ny = ux, step = W.D / (2 * cls.len), off = W.opt.between ? 0.5 : 0, co = nx * ox + ny * oy;
    const t = [a * ux + b * uy, c * ux + d * uy], np = [a * nx + b * ny, c * nx + d * ny];
    for (let j = Math.ceil((co - R) / step - off); j <= Math.floor((co + R) / step - off); j++) { const e = (j + off) * step - co; out.push({ p: [e * np[0], e * np[1], 1], t, k }); }
  });
  return out;
}
