// pattern.js — the pattern: Voronoi chainmail. Nothing in it is cut, so no slider can break it.
//
// After the "Intrinsic Voronoi Chainmail Collars" of the PQRS Weaves page (28 Nov 2026): round every copy of every
// cone point lies a COLLAR, the rim of that point's Voronoi cell among all cone points, pushed out by the factor
// `overlap` towards cone points of other kinds (so neighbouring collars link like mail) and held back from cone points
// of its own kind (so two collars of one colour never touch). Each cone point has its own colour and its own tier:
// where two collars cross, the same one is on top everywhere. A cut that has been made is a BELT along its geodesic,
// above all collars. The collars depend on the surface's shape alone, not on how it is cut, and they move
// continuously with every Length and Twist.
//
//   collars(model)            -> [polygon per cone point], round its model point (flat and spherical models; a
//                                hyperbolic model's are the rims of collars-h.js); a polygon is a closed list of points
//                                [x, y, z]
//   scene(model, R)           -> { kind, cones: [{ f, T, p }], rows: [{ c, s, F, p }], lines: [...] }
//
// A model is { kind: 'H', st, geo } or { kind: 'E', st } (model.js builds them).

import { I3, FLIP_X, mul, apply, det, flipOf, mdot, mcross, dist, neg, tangentToward, frameAt, pointOn, posOf, footOf, tx, ORIGIN } from './hyp.js';
import { describeIso } from './tc-group.js';
import { cuspArms, tilesNear, tilesRound, tilesAroundPoint, cullByDirection, geoMaxHexR } from './tile-walk.js';
import { tileHere } from './tile-locate.js';
import { acrossCut, cuspMiddle, twinBorder, seamsMirror } from './tree.js';
import { TileSet } from './tile-set.js';
import { createIncrementalTiler } from './tiler.js';
import { flag } from './flags.js';
import { featureScene } from './feature-scene.js';
import { alongRing, isOnceRound } from './ring-chart.js';
import { neighboursFlat, modelOf } from './flat.js';
import { collarsEuclid } from './euclid-collars.js';
import { collarsSphere, clipHalfPlane } from './sphere.js';
import {
  OVERLAP, OWN, RMAX, ROUND, CUSP_DEEP, FUNNEL_DEEP, NECK_SHARE,
  ringCount, softenArr, cornerFrame, cornerBase, neckDepth, rims, pick,
} from './collars-h.js';

const SAMPLES = 40;
export {
  OVERLAP, OWN, RMAX, CUSP_DEEP, FUNNEL_DEEP, NECK_SHARE,
  cornerFrame, neckDepth, rims, pick,
};
/**
 * How wide a feature's ribbon is in the chainmail (half of it, in units of the surface: what disc.js and chain-gl.js
 * take as `rib`).
 *
 * His note, Thu 3 Dec 2026, on 23∞: "the blue one is very thick and overlaps everything else. Everything else is
 * essentially not visible, redo the logic for ribbon widths to make colors more equally represented".
 *
 * Every ribbon was 0.15 wide. Two neighbouring rims run side by side along the wall between their cells, each pushed
 * past it by the same share of its distance to it: where the wall is h from both, their middle lines are
 * 2 (overlap - 1) h = 0.16 h apart (and 2 (1 - OWN) h = 0.32 h between two copies of one feature, which are held
 * back). On 3333 the nearest wall is 0.91 off and the gap is 0.15: the ribbons lie side by side. On 23∞ it is 0.27
 * off, the gap is 0.044, and the ribbon drawn last covered all but a sliver of its neighbours.
 *
 * So a ribbon is no wider than the narrowest gap its rim has to a neighbour: RIB_FILL of it, and RIB_WIDE at most (the
 * width it always had), RIB_THIN at least. One width for the whole rim, so it changes smoothly with every Length and
 * Twist (the nearest wall's distance does), and a rim with room all round is as it was.
 *   room: { own, oth }, what rims() measured for the feature: the distance to the nearest wall of its cell, to
 *   another copy of itself and to another feature.
 */
export const RIB_WIDE = 0.075, RIB_THIN = 0.011, RIB_FILL = 1;
export function ribOf(room, overlap = OVERLAP, own = OWN) {
  if (!room) return RIB_WIDE;
  const gap = Math.min(2 * (overlap - 1) * room.oth, 2 * (1 - own) * room.own);
  return Math.max(RIB_THIN, Math.min(RIB_WIDE, 0.5 * RIB_FILL * gap));
}

/**
 * A convex polygon round the origin as a ring of points, one in each of n evenly spaced directions starting from the
 * direction `phi0`, rounded off by a few passes of averaging. The directions are counted from phi0, the direction
 * to the nearest other cone point, and n is a multiple of the cone point's order: so the ring is the same set of
 * points whichever pair of pants' frame it is worked out in, and a re-cut leaves the chainmail pixel for pixel.
 */
function smooth(poly, order = 1, phi0 = 0, passes = 3) {
  const n = ringCount(order, SAMPLES), rs = raysTo(poly, n, phi0);
  let pts = rs.map((r, k) => { const phi = phi0 + (2 * Math.PI * k) / n; return [r * Math.cos(phi), r * Math.sin(phi)]; });
  for (let p = 0; p < passes; p++) pts = pts.map((c, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]]; });
  return pts;
}
/** The direction to count from: to the nearest other cone point (of equally near ones, the one of the lowest index). */
function countFrom(nbrs) {
  let best = null;
  for (const q of nbrs) if (!best || q.d < best.d - 1e-7 || (Math.abs(q.d - best.d) <= 1e-7 && q.f < best.f)) best = q;
  return best ? Math.atan2(best.u[1], best.u[0]) : 0;
}
/** So little of the way to a neighbour the collar goes, at the least, and the cell half of it. */
const leastShare = (overlap, own) => Math.min(1, overlap, own) / 2;
/** How far a convex polygon goes from the origin. */
const farthest = (poly) => { let far = 0; for (const [x, y] of poly) far = Math.max(far, x * x + y * y); return Math.sqrt(far); };
/**
 * The collar round the origin of a chart in which straight lines are geodesics (the Klein disc of the hyperbolic
 * plane, or the plane itself), given the other cone points there, the nearest first, as { f, u: unit direction, d: distance }.
 * tanhOf maps a distance to the chart's radius (tanh, or the identity). Returns { ring, reach, held }: held, how far the ring and the cell go at the most. A neighbour whose line passes beyond that cuts nothing off, nor does any after it.
 */
function collarIn(f, nbrs, tanhOf, big, overlap, own = OWN) {
  let ring = [], cell = [], held = Infinity;
  for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; ring.push([big * Math.cos(t), big * Math.sin(t)]); cell.push([big * Math.cos(t), big * Math.sin(t)]); }
  for (const q of nbrs) {
    if (held * (1 + 1e-9) < tanhOf(leastShare(overlap, own) * q.d)) break;
    cell = clipHalfPlane(cell, q.u[0], q.u[1], tanhOf(q.d / 2), 0);
    ring = clipHalfPlane(ring, q.u[0], q.u[1], tanhOf(((q.f === f ? Math.min(own, overlap) : overlap) * q.d) / 2), 0);
    if (ring.length < 3 || cell.length < 3) break;
    held = Math.max(farthest(ring), farthest(cell));
  }
  let reach = 0;
  for (const v of cell) reach = Math.max(reach, Math.hypot(v[0], v[1]));
  return { ring, reach, held };
}

/** How far a convex polygon round the origin lies in each of n evenly spaced directions, counted from phi0. */
function raysTo(poly, n, phi0) {
  const m = poly.length, rs = new Array(n).fill(0);
  if (m < 3) return rs;
  for (let k = 0; k < n; k++) {
    const phi = phi0 + (2 * Math.PI * k) / n, dx = Math.cos(phi), dy = Math.sin(phi);
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    rs[k] = Number.isFinite(best) ? best : 0;
  }
  return rs;
}
/** A closed run of numbers, blurred by the variance v (in steps squared), as `soften` in rims does. */
function softenRing(rs, v, fast = false) {
  return !(v > 0) ? rs : softenArr(rs, v, fast);
}
/** The rays a cone point of the flat model has, for the other prints (the mail keeps its 40 points). */
const RING_FLAT = 72;
function collarsE(model, overlap, starts, opts = {}) {
  const { st } = model, m = modelOf(st), out = [], fast = !!opts.fast;
  for (let f = 0; f < 4; f++) {
    // (the nearest say how far the collar goes. The others are asked only where those do not hold it on every side, or where there is not one of each sort among them)
    const c = m.pts[f], share = opts.own ?? OWN, all = 3 * Math.max(m.L, m.h * 2), near = all / 3;
    const within = (r) => neighboursFlat(st, f, r).map((q) => ({ f: q.f, u: [(q.p[0] - c[0]) / q.d, (q.p[1] - c[1]) / q.d], d: q.d })).sort((a, b) => a.d - b.d);
    let nbrs = within(near), got = collarIn(f, nbrs, (x) => x, 50, overlap, share);
    if (!(1.01 * got.held < leastShare(overlap, share) * near && nbrs.some((q) => q.f === f) && nbrs.some((q) => q.f !== f))) { nbrs = within(all); got = collarIn(f, nbrs, (x) => x, 50, overlap, share); }
    if (opts.make) {
      // (the cell as measured, for the other prints: see `rims`)
      const n = fast ? Math.max(24, RING_FLAT >> 1) : RING_FLAT, w = (2 * Math.PI) / n, phi0 = starts ? starts[f] || 0 : countFrom(nbrs);
      out.push(opts.make({ kind: 'cone', key: 'f' + f, order: 2, n, open: false, rs: raysTo(got.ring, n, phi0), round: (a) => (opts.raw ? a : softenRing(a, ((ROUND * n) / (2 * Math.PI)) ** 2, fast)), gap: (r) => w * r, reach: (r) => r,
        pt: (k, r) => { const phi = phi0 + w * k; return [c[0] + r * Math.cos(phi), c[1] + r * Math.sin(phi), 1]; } }));
      continue;
    }
    // (the ring's points are counted from the direction the cone point's comma is turned to, when the page gives it:
    // counted from the nearest other cone point they were dealt out anew whenever another one became the nearest,
    // and the ring's corners shifted at a stroke)
    const ring = smooth(got.ring, 2, starts ? starts[f] || 0 : countFrom(nbrs)).map(([u, v]) => [c[0] + u, c[1] + v, 1]);
    // (room: half the way to the nearest other cone point, and to the nearest copy of this one: what its ribbon's
    // width is taken from, as in rims)
    let oth = Infinity, own = Infinity;
    for (const q of nbrs) { if (q.f === f) { if (q.d / 2 < own) own = q.d / 2; } else if (q.d / 2 < oth) oth = q.d / 2; }
    ring.room = { oth, own };
    out.push(ring);
  }
  Object.defineProperty(out, 'fast', { value: !!(opts && opts.fast), enumerable: false, configurable: true, writable: true });
  return out;
}
/** The collars of a flat or a spherical model. A hyperbolic model's are its rims (collars-h.js), which the page takes. */
export function collars(model, overlap = OVERLAP, starts = null, opts = {}) {
  if (model.kind === 'B' || model.kind === 'H') return [];
  let res;
  if (model.kind === 'S') res = collarsSphere(model.st, overlap, opts);
  else if (model.kind === 'E' && model.euclid) res = collarsEuclid(model.st, overlap, starts, opts);
  else res = collarsE(model, overlap, starts, opts);
  if (opts && opts.fast && res && typeof res === 'object') {
    Object.defineProperty(res, 'fast', { value: true, enumerable: false, configurable: true, writable: true });
  }
  return res;
}

/**
 * What the pattern pane draws within the distance R of its centre.
 *   cones  [{ f, T, p }]       a copy of the cone point f at p; T carries its collar polygon there
 *   rows   [{ c, s, F, p }]    one end (side s) of a handle's waist c, once a turn of the waist: F is the frame on the
 *                              waist at p, heading along it with that end's pair of pants on its left
 *   lines  [{ c, n }] (H: a geodesic by its normal)  or  [{ c, p, t }] (E: a point and a direction)
 *   corners [{ k, T, p }]      a copy of the corner k of a crown; T: a frame there whose x axis runs along a mirror
 *                              A CORNER AT INFINITY is no point of the plane: the lines of the mirror that meet
 *                              there cross every horocycle round it, half a unit apart on the one of length 1 (the
 *                              double's, as for a cusp). It is listed once for every second of those lines: T is the
 *                              frame on that horocycle at the line's foot, heading along it with the corner on its
 *                              right; the print in that frame (commas.js, kaleidoPolys) fills the two strips beside
 *                              the line, and so every strip is printed once.
 *   tips   [{ k, X }]          each copy of a corner at infinity once: its ideal point and that horocycle (as `ideal`)
 *   segs   [[a, b], ...]       the stretches of mirror inside the collars of crowns (a mirror with corners is no one
 *                              line: it is made of the seams of the collar's pants, and of its top pants' middle line).
 *                              A stretch that runs to a corner at infinity ends at a point FAR along it, at the rim
 *                              of any picture, and has two more entries. Its SPREAD: how far apart it and the next
 *                              line through that corner are in the picture where they come nearest its middle, in
 *                              radii of the disc (`spreadOf`). And the corners it runs to (one; or two, in the order of its ends), each as its
 *                              horocycle of length 1: at a point p the next line to the corner X is -<p, X> / 2 off.
 *                              Infinitely many lines run to such a corner; whoever draws them lets the crowded ones go.
 *   cusps  [{ f, F, p }]       a cusp (a cone point of order infinity) is no point of the plane: once a turn of its
 *                              horocycle of length 1, the frame F on that horocycle at p, heading along it with the
 *                              cusp on its right (as a row is for a waist)
 *   ideal  [{ f, X }]          each copy of a cusp once: its ideal point, and that horocycle, as the null vector X
 */
/**
 * A point far on along the line from the point p to the ideal point of X (a null vector), beyond the rim of any
 * picture: FAR from the picture's middle or farther. It lies FAR along the line from p, and as much farther as p is
 * farther from the corner than the middle is (-<p, X> and X[2] are e to those two distances from X's horocycle).
 * Counted from p alone, a line that set out 5 away and passed the middle on its way ended 4 beyond it, short of
 * the rim.
 */
export const FAR = 9;
// Always retain features inside a small central hyperbolic disk around the picture's origin under UHP frustum pruning,
// so rotations around the center and callers inspecting nearby features (e.g. r < 2.6) see a complete neighborhood.
const UHP_CORE_R = 2.65;
const UHP_CORE_Z = Math.cosh(UHP_CORE_R);
const beyond = (p, X) => { const c = -mdot(p, X), t = FAR + Math.max(0, Math.log(c / X[2])), k = Math.exp(-t), s = Math.sinh(t) / c; return [k * p[0] + s * X[0], k * p[1] + s * X[1], k * p[2] + s * X[2]]; };
/**
 * How far apart the line through the point p towards the corner at infinity X (its horocycle of length 1, as a null
 * vector) and the next of the mirror's lines to that corner are in the picture where they come nearest its middle,
 * in radii of the disc. In the half plane with the corner at infinity and the picture's middle at height 1, those
 * lines stand upright, X[2] / 2 apart; the one at s comes nearest the middle at asinh |s|, which the disc shows at
 * tanh of half of that, s / (1 + w) with w = sqrt(1 + s^2): two neighbours are (X[2] / 2) / (w (1 + w)) apart
 * there. From there on to the corner they close in; the other way they open, to four times that at most at the rim.
 * (The measure goes with how near the line comes to the middle, as the walk that lists the stretches does: the lines
 * have faded out before the walk stops listing them.)
 */
export function spreadOf(p, X) {
  let n0 = p[1] * X[2] - p[2] * X[1], n1 = p[2] * X[0] - p[0] * X[2], n2 = -(p[0] * X[1] - p[1] * X[0]);
  const nn = n0 * n0 + n1 * n1 - n2 * n2;
  if (!(nn > 0)) return 0;
  const w = Math.sqrt(1 + (n2 * n2) / nn);
  return X[2] / (2 * w * (1 + w));
}
/**
 * The point half a unit to the left of a frame, where its band lies (in the frame's own coordinates). It tells a copy from the others where
 * the place alone does not: the two sides of a mirror have one place, and so have two strips where the horocycles of length 1 touch, as on
 * 2∞3 and ∗2∞3 at the point of order 2. (Until Fri 25 Dec 2026 one of those two was left out, and with it a turn of every rim there.)
 */
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

export const protoStats = {
  name: 'incremental',
  frames: 0,
  reusedTiles: 0,
  addedTiles: 0,
  evictedTiles: 0,
  fullRebuilds: 0,
  lastRebuildWhy: '',           // (what made the last walk inside a frame necessary: tiler.js)
  aheadSwaps: 0,                // (how often a set of tiles made ahead took the place of a walk inside a frame: tiler.js, makeAhead)
  get reuseRatio() {
    const total = this.reusedTiles + this.addedTiles;
    return total > 0 ? this.reusedTiles / total : 0;
  },
  reset() {
    this.frames = 0;
    this.reusedTiles = 0;
    this.addedTiles = 0;
    this.evictedTiles = 0;
    this.fullRebuilds = 0;
    this.aheadSwaps = 0;
  },
};

/**
 * The stretches of mirror in a collar's pair of pants: { segs: [{ a, b: the ends; ai, bi: which of `verts` they are; Xa, Xb:
 * the corner at infinity such an end runs to; aExt, bExt: how far it goes on where an open half-funnel lies beyond }],
 * verts }. The top pants of a collar have their middle line alone, the others the seams. Null where there is none.
 */
function collarStretches(st, H, pp) {
  const segs = [], verts = [];
  const vert = (p) => { const at = verts.indexOf(p); return at >= 0 ? at : verts.push(p) - 1; };
  const cuspOf = (E) => (E && E.kind === 'cusp' ? E.X : null);
  if (pp[1].twin) {
    const E = H.end[2];
    const far = E.kind === 'cone' ? E.P : E.kind === 'cusp' ? cuspMiddle(E) : pointOn(E.K, E.len / 4);
    if (dist(ORIGIN, far) > 1e-9) segs.push({ a: ORIGIN, b: far, ai: vert(ORIGIN), bi: vert(far), Xa: null, Xb: cuspOf(E), aExt: null, bExt: null });
  } else {
    const goesOn = (i) => st.mirrorDouble === 'half-funnel' && pp[i].c !== undefined && !!st.cuts[pp[i].c].open;
    const past = (a, b) => pointOn(frameAt(a, neg(tangentToward(a, b))), FAR);      // (beyond a, on the line from b)
    for (const sd of H.sides) {
      if (sd.seam === undefined) continue;
      const a = H.verts[sd.from], b = H.verts[(sd.from + 1) % H.verts.length], i = (sd.seam + 1) % 3, j = (sd.seam + 2) % 3;
      if (!(dist(a, b) > 1e-9)) continue;
      segs.push({ a, b, ai: vert(a), bi: vert(b), Xa: cuspOf(H.end[i]), Xb: cuspOf(H.end[j]), aExt: goesOn(i) ? past(a, b) : null, bExt: goesOn(j) ? past(b, a) : null });
    }
  }
  return segs.length ? { segs, verts } : null;
}

// what an end's record shows, by `kind`, beside its corner, row or edge (0: nothing more)
export const CUSP = 1, CONE = 2, FUNNEL = 3, LINE = 4;
/**
 * What the end i of the pair of pants y shows, in the frame of the pants as they lie (0) and of their mirror image (1), so
 * that a copy of it takes one matrix product: a corner, the row of a waist, the edge of a mirror, and its `kind`. Null for
 * an end that only stands for another's mirror image. `collar`: the pants belong to a crown's collar, whose mirrors are
 * drawn as stretches.
 */
function endRecord(geo, st, y, i, collar) {
  const H = geo.hex[y], pp = st.pants[y], top = !!pp[1].twin, e = pp[i], end = H.end[i], refl = H.refl[(i + 1) % 3];
  const twinCone = !!(e.twin && e.f !== undefined), border = twinBorder(st, e);
  if (e.twin && !twinCone && !border) return null;
  const cut = e.c !== undefined ? st.cuts[e.c] : null;
  const isMirror = !!(cut && cut.mir !== undefined), isCross = !!(cut && cut.cross !== undefined), isTrans = !!(cut && cut.o !== undefined);
  const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMirror || isCross));
  const isRow = e.s !== undefined, isEdge = !isRow && !!cut && edgeOk && (isMirror || cut.crown !== undefined || isCross);
  const isOpen = !!(cut && cut.open), isHalfFunnelOpen = isEdge && st.mirrorDouble === 'half-funnel' && isOpen;

  let cornerT0 = null, cornerT1 = null, cornerP0 = null, cornerP1 = null, beside0 = null, beside1 = null;
  const isCorner = e.k !== undefined, isCornerCusp = isCorner && end.kind === 'cusp';
  if (isCorner) {
    cornerT0 = cornerBase(H, i, top);
    cornerT1 = top ? mul(refl, cornerT0) : cornerT0;
    cornerP0 = posOf(cornerT0);
    cornerP1 = posOf(cornerT1);
    beside0 = isCornerCusp ? apply(cornerT0, BESIDE) : cornerP0;
    beside1 = isCornerCusp ? apply(cornerT1, BESIDE) : cornerP1;
  }

  // The frame it is laid in: its own, or for the twin of a cone point the first end's turned over.
  const E = twinCone ? H.end[0] : end, T0 = twinCone ? FLIP_X : null, T1 = twinCone ? mul(refl, FLIP_X) : refl;
  const kind = isCorner ? 0 : e.f !== undefined ? (E.kind === 'cusp' ? CUSP : CONE) : isOpen ? FUNNEL : cut && cut.vis ? LINE : 0;

  let K0 = null, K1 = null, Kp0 = null, Kp1 = null;
  let edgeFlip = 0, hfPr = null;
  if (kind === CUSP || (!isCorner && (isRow || isEdge))) {
    // Use the reflected origin of the first cuff. The twin's own frame
    // starts half a cuff away, so the nearer copy could move the source.
    K0 = border ? mul(FLIP_X, H.end[0].K) : T0 ? mul(T0, E.K) : E.K;
    K1 = mul(T1, T0 ? E.K : K0);
    Kp0 = posOf(K0);
    Kp1 = posOf(K1);
    beside0 = apply(K0, BESIDE);
    beside1 = apply(K1, BESIDE);
    if (isEdge) {
      edgeFlip = det(K0) < 0 ? 1 : 0;
      if (isHalfFunnelOpen) {
        hfPr = pointOn(end.K, 0.25 * (end.len || 2.4));
      }
    }
  }
  let P0 = null, P1 = null, X0 = null, X1 = null;
  if (kind === CUSP) { X0 = T0 ? apply(T0, E.X) : E.X; X1 = apply(T1, E.X); }
  else if (kind === CONE) { P0 = T0 ? apply(T0, E.P) : E.P; P1 = apply(T1, E.P); }

  // Precompute canonical side-0 origin for side-1 translation waists (tree.js glues s=0 onto s=1 with shift L/2 + tw*L)
  let transP0 = null, transP1 = null;
  if (isTrans && e.s === 1 && cut.len > 0 && K0) {
    transP0 = apply(mul(K0, tx(0.5 * cut.len + (cut.tw || 0) * cut.len)), ORIGIN);
    transP1 = apply(refl, transP0);
  }
  return {
    f: e.f,
    k: e.k,
    c: e.c,
    cInt: cut ? (Number(e.c) | 0) : 0,
    s: e.s,
    refl,
    end,
    isCorner,
    isCornerCusp,
    cornerT0, cornerT1, cornerP0, cornerP1,
    cornerX: isCornerCusp ? end.X : null,
    halfLenLim: cut ? cut.len / 2 + 0.6 : 0,
    isRow,
    isEdge,
    isHalfFunnelOpen,
    beside0, beside1, edgeFlip, hfPr,
    isMirror,
    isCross,
    isArc: !!(cut && cut.arc !== undefined),
    isTrans,
    baseOrient: kind === LINE && K0 && end.n && !(mdot([K0[0], K0[3], K0[6]], mcross(end.n, Kp0)) >= 0) ? -1 : 1,
    K0, K1, Kp0, Kp1,
    transP0, transP1,
    T0, T1, P0, P1, X0, X1,
    n: kind === FUNNEL || kind === LINE ? end.n : null,
    kind,
  };
}
/**
 * The closed line of a handle: what a waist's first end (s = 0) shows besides its row, or null. It goes from the one end of the handle to the
 * other over the middle of the seam that joins them, half of it on the front of the pants (n, loopOrigin) and half on their back (n1,
 * loopOrigin1). So every copy that it crosses tells it, and no other does. (Until 24 Dec 2026 a back had it where the front has it. Under a
 * Twist that is no line of the surface, and every back had its own: on o2 at a quarter of a turn four lines in five, which went and came
 * with their copies. And a handle whose two ends are on two pairs of pants has none here: what glues them closes no line by itself.)
 */
function loopRecord(geo, y, i, e) {
  const o = acrossCut(geo.sides, e.c, y, i), G = o.y === y ? geo.glueOf[y + ':' + i] : null, gd = G ? describeIso('H', G) : null;
  if (!(gd && gd.axis && (gd.type === 'slide' || gd.type === 'glide'))) return null;
  const ax = gd.axis, q = footOf(ax), over = geo.hex[y].refl[3 - i - o.i];
  return {
    f: undefined, k: undefined, c: undefined, cInt: (Number(e.c) | 0) + 10000, s: undefined,
    isCorner: false, isRow: false, isEdge: false, isHalfFunnelOpen: false,
    isMirror: false, isCross: false, isArc: false, isTrans: true, isLoop: true,
    loopOrigin: q, loopOrigin1: apply(over, q), loopLen: gd.length || 0,
    baseOrient: mdot(apply(G, q), mcross(ax, q)) >= 0 ? 1 : -1, n: ax, n1: apply(over, ax), kind: LINE,
  };
}
/** What each pair of pants shows: { collarSegs, collarVerts, activeEnds, lineEnds }; lineEnds: the ends that show a line or a funnel. */
export function getSceneMeta(geo, st) {
  if (geo._sceneMeta) return geo._sceneMeta;
  const allMirSeams = seamsMirror(st);
  geo._sceneMeta = st.pants.map((pp, y) => {
    const collar = !!pp[1].twin || allMirSeams || pp.some((e) => e.k !== undefined);
    const mirror = collar ? collarStretches(st, geo.hex[y], pp) : null, activeEnds = [];
    for (let i = 0; i < 3; i++) {
      const em = endRecord(geo, st, y, i, collar), loop = em && em.isTrans && em.s === 0 ? loopRecord(geo, y, i, pp[i]) : null;
      if (em) activeEnds.push(em);
      if (loop) activeEnds.push(loop);
    }
    const lineEnds = activeEnds.filter((em) => em.kind === FUNNEL || em.kind === LINE);
    return { collarSegs: mirror && mirror.segs, collarVerts: mirror && mirror.verts, activeEnds, lineEnds: lineEnds.length ? lineEnds : null };
  });
  return geo._sceneMeta;
}

function mul9(a, b) {
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
  const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8];
  return [
    a0 * b0 + a1 * b3 + a2 * b6, a0 * b1 + a1 * b4 + a2 * b7, a0 * b2 + a1 * b5 + a2 * b8,
    a3 * b0 + a4 * b3 + a5 * b6, a3 * b1 + a4 * b4 + a5 * b7, a3 * b2 + a4 * b5 + a5 * b8,
    a6 * b0 + a7 * b3 + a8 * b6, a6 * b1 + a7 * b4 + a8 * b7, a6 * b2 + a7 * b5 + a8 * b8,
  ];
}

function apply3(a, v) {
  const v0 = v[0], v1 = v[1], v2 = v[2];
  return [
    a[0] * v0 + a[1] * v1 + a[2] * v2,
    a[3] * v0 + a[4] * v1 + a[5] * v2,
    a[6] * v0 + a[7] * v1 + a[8] * v2,
  ];
}

// Carry the origin of each dashed line in the same frame as its normal.
// A walk made ahead of a pan starts from an earlier camera. Reconstructing
// this point later from the camera at draw time would move the dashes.
const cuffOrigin = (em, par) => (par === 0 ? em.Kp0 || em.end.a : em.Kp1 || (em.end.a && apply3(em.refl, em.end.a)));
/** The line of an end in the frame of the pants as they lie (par 0) or of their mirror image (1). A cut and a cuff lie the same way in both. */
export const endLine = (em, par) => (par && em.n1) || em.n;
/**
 * The line of an end as a copy has it. orient: which way its arrows point, the same whichever copy on it says so. The two halves of a
 * pair of pants run along a cut opposite ways, and so do its two sides: until Thu 24 Dec 2026 each told its own, and where the copies
 * were told anew under a hand, a dozen arrows and more turned round at once.
 */
export function tileLine(em, Ma, par, flip, n) {
  const line = { c: em.c, orient: flip * (em.baseOrient || 1) * (par === (em.s || 0) ? 1 : -1), n };
  if (em.isMirror) line.mirror = true;
  if (em.isCross || em.isArc || em.isTrans) {
    const p = em.isLoop ? (par ? em.loopOrigin1 : em.loopOrigin) : em.isTrans && em.s === 1 && em.transP0 ? (par === 0 ? em.transP0 : em.transP1) : cuffOrigin(em, par);
    if (p) line.dashOrigin = apply3(Ma, p);
    if (em.isCross) line.cross = true;
    if (em.isArc) line.arc = true;
    if (em.isTrans) line.trans = true;
  }
  if (em.isLoop) { line.loop = true; if (em.loopLen) line.loopLen = em.loopLen; }
  return line;
}

export function tileFunnel(em, Ma, par, flip, n) {
  const fn = { c: em.c, orient: par ? -flip : flip, n }, p = cuffOrigin(em, par);
  if (p) fn.dashOrigin = apply3(Ma, p);
  return fn;
}

const _extVerts = new Array(8);
/** The list with x added to it: a new one, where there was none yet. */
const add = (list, x) => { if (!list) return [x]; list.push(x); return list; };
/** Extract all tile-local features in the tile's anchor frame (t.Ma), attached to t.feats. */
export function extractTileFeats(geo, st, t) {
  const m = (geo._sceneMeta || getSceneMeta(geo, st))[t.y], Ma = t.Ma || t.M, par = t.par;
  let segs = null, corners = null, tips = null, rows = null, edges = null, cusps = null, ideal = null, cones = null, funnels = null, lines = null;
  let maCopy = null;
  const cSegs = m.collarSegs;
  if (cSegs) {
    const cVerts = m.collarVerts, nV = cVerts.length;
    for (let vi = 0; vi < nV; vi++) _extVerts[vi] = apply3(Ma, cVerts[vi]);
    const nS = cSegs.length;
    segs = new Array(nS);
    for (let s = 0; s < nS; s++) {
      const sg = cSegs[s];
      segs[s] = {
        a: _extVerts[sg.ai],
        b: _extVerts[sg.bi],
        Xa: sg.Xa ? apply3(Ma, sg.Xa) : null,
        Xb: sg.Xb ? apply3(Ma, sg.Xb) : null,
        aExt: sg.aExt ? apply3(Ma, sg.aExt) : null,
        bExt: sg.bExt ? apply3(Ma, sg.bExt) : null,
      };
    }
  }
  const activeEnds = m.activeEnds;
  for (let i = 0; i < activeEnds.length; i++) {
    const em = activeEnds[i];
    if (em.isCorner) {
      const T = mul9(Ma, par === 0 ? em.cornerT0 : em.cornerT1);
      corners = add(corners, { k: em.k, T, p: posOf(T), beside: apply3(Ma, par === 0 ? em.beside0 : em.beside1), ideal: em.isCornerCusp });
      if (em.isCornerCusp) tips = add(tips, { k: em.k, X: apply3(Ma, em.cornerX) });
      continue;
    }
    if (em.isRow) {
      const F = mul9(Ma, par === 0 ? em.K0 : em.K1);
      rows = add(rows, { c: em.c, s: em.s, halfLenLim: em.halfLenLim, F, p: posOf(F) });
    } else if (em.isEdge) {
      const F = mul9(Ma, par === 0 ? em.K0 : em.K1);
      const beside = apply3(Ma, par === 0 ? em.beside0 : em.beside1);
      edges = add(edges, { c: em.c, halfLenLim: em.halfLenLim, flip: em.edgeFlip, beside, F, p: posOf(F) });
      if (em.isHalfFunnelOpen) rows = add(rows, { c: em.c, s: par ? 1 - em.edgeFlip : em.edgeFlip, halfLenLim: em.halfLenLim, F: mul9(Ma, em.K0), p: apply3(Ma, em.hfPr) });
    }
    if (em.kind === CONE) {
      const T = par === 1 ? mul9(Ma, em.T1) : em.T0 ? mul9(Ma, em.T0) : maCopy || (maCopy = Ma.slice(0, 9));
      cones = add(cones, { f: em.f, T, p: apply3(Ma, par === 0 ? em.P0 : em.P1) });
    } else if (em.kind === CUSP) {
      const F = mul9(Ma, par === 0 ? em.K0 : em.K1);
      cusps = add(cusps, { f: em.f, F, p: posOf(F), beside: apply3(Ma, par === 0 ? em.beside0 : em.beside1) });
      ideal = add(ideal, { f: em.f, X: apply3(Ma, par === 0 ? em.X0 : em.X1) });
    } else if (em.kind === LINE) lines = add(lines, tileLine(em, Ma, par, flipOf(Ma), apply3(Ma, endLine(em, par))));
    else if (em.kind === FUNNEL) funnels = add(funnels, tileFunnel(em, Ma, par, flipOf(Ma), apply3(Ma, em.n)));
  }
  return { segs, corners, tips, rows, edges, cusps, ideal, cones, funnels, lines };
}

// How the tiler's walk ahead is run (tiler.js, makeAhead): after the frame that asked for it has been handed to the
// browser. In a page a timer does that; page.js gives its own clock instead (setSceneDefer), which also knows when the
// frame's work has been measured. Outside a browser nothing runs it, and the tiles are walked inside the frame.
let sceneDefer = typeof window !== 'undefined' && typeof setTimeout === 'function' ? (fn) => { setTimeout(fn, 0); } : null;
const defaultWarmTile = (geo, t) => { if (!t.feats) t.feats = extractTileFeats(geo, geo.st, t); };
const TILER_OPTS = { needM: false, defer: sceneDefer, warm: defaultWarmTile, uhpFrustum: null };
/** Say how work that may wait until a frame is over is to be run: fn => (run fn later), or null for never (the tiles are then walked inside a frame). */
export function setSceneDefer(fn) { sceneDefer = fn || null; TILER_OPTS.defer = sceneDefer; }

let _uhpViewport = null;
const _tilesGeoMap = new WeakMap();
/**
 * Sync the current Upper Half-Plane viewport geometry from disc.js so scene() can prune tiles and features
 * tightly to the visible screen rectangle without changing scene()'s external signature.
 */
export function setUhpViewport(vp) {
  _uhpViewport = vp && vp.S > 0 && vp.W > 0 && vp.H > 0 ? vp : null;
}
/** The window that the pane last told of the half-plane or the band (null in another chart). */
export const uhpViewport = () => _uhpViewport;
/**
 * Attach per-feature hyperbolic collar radii measured in disc.js to the geo that produced `tiles`,
 * enabling tight per-feature UHP frustum culling on subsequent frames while resetting automatically on geo rebuilds.
 */
export function setUhpCollarForTiles(tiles, info) {
  if (!tiles || !info) return;
  const geo = _tilesGeoMap.get(tiles);
  if (!geo) return;
  geo._uhpCollarR = {
    maxR: info.maxR,
    coneR: info.coneR,
    originR: info.originR,
    is2D: !!info.is2D,
    hasWeave: !!info.hasWeave,
    cullMaxDen: geo._lastUhpCullMaxDen || Infinity,
    cullS: geo._lastUhpCullS || 0,
  };
}

class NormKeySet {
  constructor(initialCap = 64) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.slotGen = new Int32Array(cap);
    this.slotTag = new Int32Array(cap);
    this.slotX = new Int32Array(cap);
    this.slotY = new Int32Array(cap);
    this.slotZ = new Int32Array(cap);
  }
  clear() {
    this.n = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }
  _hash(tag, x, y, z) {
    let h = (Math.imul(tag, 1597334677) + Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b | 0);
    h ^= h >>> 13;
    return h;
  }
  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldTag = this.slotTag, oldX = this.slotX, oldY = this.slotY, oldZ = this.slotZ, g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap; this.mask = cap - 1; this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap), slotTag = this.slotTag = new Int32Array(cap);
    const slotX = this.slotX = new Int32Array(cap), slotY = this.slotY = new Int32Array(cap), slotZ = this.slotZ = new Int32Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const tag = oldTag[i], x = oldX[i], y = oldY[i], z = oldZ[i];
      let s = this._hash(tag, x, y, z) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g; slotTag[s] = tag; slotX[s] = x; slotY[s] = y; slotZ[s] = z;
    }
  }
  add(tag, x, y, z) {
    const g = this.gen, mask = this.mask, slotGen = this.slotGen, slotTag = this.slotTag, slotX = this.slotX, slotY = this.slotY, slotZ = this.slotZ;
    const h0 = this._hash(tag, x, y, z);
    let s = h0 & mask;
    while (slotGen[s] === g) {
      if (slotTag[s] === tag && slotX[s] === x && slotY[s] === y && slotZ[s] === z) return false;
      s = (s + 1) & mask;
    }
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s = h0 & m2;
      while (sg2[s] === g) s = (s + 1) & m2;
    }
    this.slotGen[s] = g; this.slotTag[s] = tag; this.slotX[s] = x; this.slotY[s] = y; this.slotZ[s] = z;
    this.n++;
    return true;
  }
}

const _scenePool = [];
function acquireSceneScratch() {
  const s = _scenePool.pop();
  if (s) {
    s.seenP.clear(); s.seenR.clear(); s.seenK.clear(); s.seenE.clear();
    s.seenC.clear(); s.seenI.clear(); s.seenJ.clear(); s.seenS.clear();
    s.seenL.clear(); s.seenF.clear();
    return s;
  }
  return {
    seenP: new TileSet(512), seenR: new TileSet(256), seenK: new TileSet(128), seenE: new TileSet(128),
    seenC: new TileSet(128), seenI: new TileSet(128), seenJ: new TileSet(128), seenS: new TileSet(512),
    seenL: new NormKeySet(64), seenF: new NormKeySet(64),
    v3: new Float64Array(3), hm: new Float64Array(3),
  };
}

/**
 * Into out: a point of the plane that tells the horocycle of X from every other (X -> that point is one to one, and
 * near horocycles give near points): for lists that must hold each horocycle once. (Not the horocycle's point nearest
 * the origin: two horocycles that touch at the origin share that one.)
 */
export function horoMarkInto(out, X) {
  const x0 = X[0], x1 = X[1], x2 = X[2] + 1;
  const q = x2 * x2 - x0 * x0 - x1 * x1;
  const k = (x2 < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  out[0] = x0 * k; out[1] = x1 * k; out[2] = x2 * k;
  return out;
}

/** The lines met on the tiles walked, each once, in the coordinates of the tiles' anchor: kept from frame to frame. */
function createAnchorLineCache() {
  return {
    geo: null,
    epoch: 0,
    lastR: NaN,
    needsCompact: false,
    evictedSinceCompact: 0,
    seenL: new NormKeySet(64),
    seenF: new NormKeySet(64),
    lines: [],
    funnels: [],
  };
}

function resetAnchorLineCache(lc, geo) {
  lc.geo = geo;
  lc.epoch = (lc.epoch + 1) | 0;
  if (lc.epoch <= 0) lc.epoch = 1;
  lc.needsCompact = false;
  lc.evictedSinceCompact = 0;
  lc.seenL.clear();
  lc.seenF.clear();
  lc.lines.length = 0;
  lc.funnels.length = 0;
}

/** The same of all the marks. */
function createAnchorFeatureCache() {
  return {
    ...createAnchorLineCache(),
    seenP: new TileSet(512), seenR: new TileSet(256), seenK: new TileSet(128), seenE: new TileSet(128),
    seenC: new TileSet(256), seenI: new TileSet(128), seenJ: new TileSet(128), seenS: new TileSet(512),
    cones: [], cusps: [], ideal: [], corners: [], tips: [], rows: [], edges: [], segs: [],
    hm: new Float64Array(3),
  };
}

function resetAnchorFeatureCache(fc, geo) {
  resetAnchorLineCache(fc, geo);
  fc.seenP.clear(); fc.seenR.clear(); fc.seenK.clear(); fc.seenE.clear();
  fc.seenC.clear(); fc.seenI.clear(); fc.seenJ.clear(); fc.seenS.clear();
  fc.cones.length = 0; fc.cusps.length = 0; fc.ideal.length = 0;
  fc.corners.length = 0; fc.tips.length = 0; fc.rows.length = 0;
  fc.edges.length = 0; fc.segs.length = 0;
}

/** What is kept, ready for this frame's tiles: begun anew (`reset`) for another shape or anchor (walkKept says so), for a nearer reach, or once many of its tiles have gone. Returns its epoch. */
function keepOn(cache, reset, geo, R, tiles) {
  if (cache.geo !== geo || cache.needsCompact || R < cache.lastR || cache.evictedSinceCompact >= Math.max(256, tiles.length * 2)) reset(cache, geo);
  cache.lastR = R;
  return cache.epoch;
}

function addCanonicalLine(seenL, cInt, n0, n1, n2) {
  const invLen = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
  let a = n0 * invLen, b = n1 * invLen, c = n2 * invLen, sgn = 1;
  if (c < -1e-9 || (Math.abs(c) <= 1e-9 && (a < -1e-9 || (Math.abs(a) <= 1e-9 && b < 0)))) {
    a = -a; b = -b; c = -c; sgn = -1;
  }
  return seenL.add(cInt, Math.round(a * 2e5) | 0, Math.round(b * 2e5) | 0, Math.round(c * 2e5) | 0) ? sgn : 0;
}

function addFunnelNorm(seenF, cInt, n0, n1, n2) {
  const invLen = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
  return seenF.add(cInt, Math.round(n0 * invLen * 2e5) | 0, Math.round(n1 * invLen * 2e5) | 0, Math.round(n2 * invLen * 2e5) | 0);
}

function ingestCachedLinesAndFunnels(target, tf) {
  if (tf.funnels) {
    const arr = tf.funnels, out = target.funnels, seen = target.seenF;
    for (let k = 0; k < arr.length; k++) {
      const fn = arr[k], na = fn.n;
      if (addFunnelNorm(seen, Number(fn.c) | 0, na[0], na[1], na[2])) out.push(fn);
    }
  }
  if (tf.lines) {
    const arr = tf.lines, out = target.lines, seen = target.seenL;
    for (let k = 0; k < arr.length; k++) {
      const ln = arr[k], na = ln.n;
      if (addCanonicalLine(seen, (ln.loop ? 10000 : 0) + (Number(ln.c) | 0), na[0], na[1], na[2])) out.push(ln);
    }
  }
}

/** Can the tile touch the half plane's window? (asked here only where the walk was given no window to keep to) */
function tileInUhpFrustum(t, win) {
  let tcx, tcy, tcz;
  if (t.cz !== undefined) { tcx = t.cx; tcy = t.cy; tcz = t.cz; }
  else if (t.Mc) { tcx = t.Mc[2]; tcy = t.Mc[5]; tcz = t.Mc[8]; }
  if (tcz !== undefined && tcz > win.uTileCoreZ) {
    const rx = win.uCos * tcx - win.uSin * tcy;
    const den = tcz - (win.uSin * tcx + win.uCos * tcy);
    if (den > win.uTileMaxDen || rx < win.uXMin * den - win.uTileSh || rx > win.uXMax * den + win.uTileSh) return false;
  }
  return true;
}

/** A line (or a funnel) kept in the anchor's coordinates, as it lies now (rv); null where it comes not within the reach. */
export function movedLine(ln, shmax, rvIsId, rv) {
  const na = ln.n, n2 = rvIsId ? na[2] : (rv[6] * na[0] + rv[7] * na[1] + rv[8] * na[2]);
  if (Math.abs(n2) > shmax) return null;
  const entry = { c: ln.c, orient: ln.orient || 1, n: rvIsId ? na : [rv[0] * na[0] + rv[1] * na[1] + rv[2] * na[2], rv[3] * na[0] + rv[4] * na[1] + rv[5] * na[2], n2] };
  if (ln.dashOrigin) entry.dashOrigin = rvIsId ? ln.dashOrigin : apply3(rv, ln.dashOrigin);
  if (ln.mirror) entry.mirror = true;
  if (ln.cross) entry.cross = true;
  if (ln.arc) entry.arc = true;
  if (ln.trans) entry.trans = true;
  if (ln.loop) entry.loop = true;
  if (ln.loopLen) entry.loopLen = ln.loopLen;
  return entry;
}
function emitCachedLines(src, out, shmax, rvIsId, rv) {
  for (let k = 0; k < src.length; k++) { const l = movedLine(src[k], shmax, rvIsId, rv); if (l) out.push(l); }
}

/** The line or the funnel of an end's record as the tile Ma has it, where it comes within the reach and is not in the scene yet. */
function addTileLine(out, sc, em, Ma, par, shmax) {
  const na = endLine(em, par);
  const n2 = Ma[6] * na[0] + Ma[7] * na[1] + Ma[8] * na[2];
  if (Math.abs(n2) > shmax) return;
  const n0 = Ma[0] * na[0] + Ma[1] * na[1] + Ma[2] * na[2];
  const n1 = Ma[3] * na[0] + Ma[4] * na[1] + Ma[5] * na[2];
  if (em.kind === LINE) {
    const sgn = addCanonicalLine(sc.seenL, em.cInt, n0, n1, n2);
    if (sgn) out.lines.push(tileLine(em, Ma, par, sgn * flipOf(Ma), [sgn * n0, sgn * n1, sgn * n2]));
  } else if (addFunnelNorm(sc.seenF, em.cInt, n0, n1, n2)) out.funnels.push(tileFunnel(em, Ma, par, flipOf(Ma), [n0, n1, n2]));
}

function ingestTileLinesIntoCache(lc, meta, t) {
  const tf = t.feats;
  if (tf) { ingestCachedLinesAndFunnels(lc, tf); return; }
  const lEnds = meta[t.y].lineEnds;
  if (!lEnds) return;
  const Ma = t.Ma || t.M;
  const maFlip = flipOf(Ma);
  const m0 = Ma[0], m1 = Ma[1], m2 = Ma[2], m3 = Ma[3], m4 = Ma[4], m5 = Ma[5], m6 = Ma[6], m7 = Ma[7], m8 = Ma[8];
  const seenL = lc.seenL, seenF = lc.seenF, outL = lc.lines, outF = lc.funnels;
  for (let i = 0; i < lEnds.length; i++) {
    const em = lEnds[i], na = endLine(em, t.par);
    const n0 = m0 * na[0] + m1 * na[1] + m2 * na[2];
    const n1 = m3 * na[0] + m4 * na[1] + m5 * na[2];
    const n2 = m6 * na[0] + m7 * na[1] + m8 * na[2];
    if (em.kind === LINE) {
      if (addCanonicalLine(seenL, em.cInt, n0, n1, n2)) {
        outL.push(tileLine(em, Ma, t.par, maFlip, [n0, n1, n2]));
      }
    } else if (addFunnelNorm(seenF, em.cInt, n0, n1, n2)) {
      outF.push(tileFunnel(em, Ma, t.par, maFlip, [n0, n1, n2]));
    }
  }
}

/** Is the stretch of mirror from a to b not told yet, by its middle? (The tiles on its two sides both have it.) */
function newStretch(seen, a, b) {
  const x = a[0] + b[0], y = a[1] + b[1], z = a[2] + b[2], q = z * z - x * x - y * y, k = q > 1e-18 ? 1 / Math.sqrt(q) : 1;
  return seen.addXYZ(0, 0, x * k, y * k, z * k);
}

function ingestTileIntoCache(fc, tf) {
  if (tf.segs) {
    const arr = tf.segs, out = fc.segs, seen = fc.seenS;
    for (let k = 0; k < arr.length; k++) {
      const sg = arr[k];
      if (!sg.Xa && !sg.Xb && !sg.aExt && !sg.bExt && !newStretch(seen, sg.a, sg.b)) continue;
      out.push(sg);
    }
  }
  const addXYZList = (arr, out, seen, kField, sField, pField) => {
    if (!arr) return;
    for (let k = 0; k < arr.length; k++) {
      const it = arr[k], pa = it[pField];
      if (seen.addXYZ(Number(it[kField]), sField ? it[sField] : 0, pa[0], pa[1], pa[2])) out.push(it);
    }
  };
  const addHoroList = (arr, out, seen, kField) => {
    if (!arr) return;
    const hm = fc.hm;
    for (let k = 0; k < arr.length; k++) {
      const it = arr[k];
      horoMarkInto(hm, it.X);
      if (seen.add(it[kField], 0, hm)) out.push(it);
    }
  };
  addXYZList(tf.cones, fc.cones, fc.seenP, 'f', null, 'p');
  addXYZList(tf.cusps, fc.cusps, fc.seenC, 'f', null, 'beside');
  addHoroList(tf.ideal, fc.ideal, fc.seenI, 'f');
  addXYZList(tf.corners, fc.corners, fc.seenK, 'k', null, 'beside');
  addHoroList(tf.tips, fc.tips, fc.seenJ, 'k');
  addXYZList(tf.rows, fc.rows, fc.seenR, 'c', 's', 'p');
  addXYZList(tf.edges, fc.edges, fc.seenE, 'c', 'flip', 'beside');
  ingestCachedLinesAndFunnels(fc, tf);
}

export function pushCollarSeg(segs, A, Bp, Ae, Be, sgXa, sgXb, M) {
  if (!sgXa && !sgXb) { segs.push([Ae, Be]); return; }
  const Xa = sgXa ? (M ? apply3(M, sgXa) : sgXa) : null;
  const Xb = sgXb ? (M ? apply3(M, sgXb) : sgXb) : null;
  segs.push([
    Xa ? beyond(A, Xa) : Ae,
    Xb ? beyond(Bp, Xb) : Be,
    Math.min(Xa ? spreadOf(A, Xa) : Infinity, Xb ? spreadOf(Bp, Xb) : Infinity),
    Xa && Xb ? [Xa, Xb] : [Xa || Xb],
  ]);
}

const expOf = (radii, pad, k) => { const out = new Float64Array(radii.length); for (let i = 0; i < out.length; i++) out[i] = k * Math.exp(radii[i] + pad); return out; };
const sinhOf = (radii, pad) => { const out = new Float64Array(radii.length); for (let i = 0; i < out.length; i++) out[i] = Math.sinh(radii[i] + pad); return out; };
/**
 * The window of the half plane a scene is to fill, by the page's options (uhpCull, page-scene-reach.js; uhpViewport) and the size
 * the pane last told (setUhpViewport). With rx = uCos x - uSin y and den = z - (uSin x + uCos y) a place (x, y, z) stands at
 * rx / den along the axis and at the height 1 / den: what reaches sh from it is in sight while den <= uMaxDen, den >=
 * uMinDen and rx is no more than sh beyond uXMin den and uXMax den. (uTile..: the same of a tile, uSeg..: of a stretch of
 * mirror; cone.. and cusp..: by feature, where the pane has measured them; ideal..: of an ideal point, with the disc of a stone
 * about it, uhpCull.discs.) Nothing within uCoreZ of the middle is left out. tileFrustum: the window as the walk takes it
 * (tile-walk.js), or null.
 * The band's window (chart.js; tile-walk.js, bandWindow) is cut out by the same tests with other numbers in them: `den`
 * is the place's own height z, and what may not pass the bound is its distance from the band's line, the second of its
 * three numbers.
 */
export function windowOf(geo, opts) {
  const uhpCull = opts && opts.uhpCull ? opts.uhpCull : null;
  const uhpViewportOpt = opts && opts.uhpViewport ? opts.uhpViewport : null;
  const pruneOn = !!flag('uhp.frustumPrune');
  let hasUhp = false;
  let uCos = 0, uSin = 0;
  let uXMin = -Infinity, uXMax = Infinity;
  let uMaxDen = Infinity, uMinDen = 0, uFeatSh = 0;
  let uTileMaxDen = Infinity, uTileSh = 0;
  let uSegMaxDen = Infinity, uSegSh = 0;
  let uCoreZ = 0, uTileCoreZ = 0;
  let idealMaxDen = Infinity, idealSh = 0;
  let coneMaxDen = null, coneSh = null, cuspMaxDen = null, cuspSh = null;
  let tileFrustum = null, walled = false;
  if (uhpCull || (pruneOn && uhpViewportOpt)) {
    const maxHexR = geoMaxHexR(geo);
    uCoreZ = UHP_CORE_Z;
    uTileCoreZ = Math.cosh(UHP_CORE_R + maxHexR);
    if (pruneOn && uhpViewportOpt) {
      hasUhp = true;
      const isArr = Array.isArray(uhpViewportOpt);
      const rawXMin = isArr ? uhpViewportOpt[0] : uhpViewportOpt.xMin;
      const rawXMax = isArr ? uhpViewportOpt[1] : uhpViewportOpt.xMax;
      const rawYMin = isArr ? uhpViewportOpt[2] : uhpViewportOpt.yMin;
      const rawYMax = isArr ? uhpViewportOpt[3] : uhpViewportOpt.yMax;
      uCos = !isArr && Number.isFinite(uhpViewportOpt.cosA) ? uhpViewportOpt.cosA : (uhpCull ? uhpCull.cosA : 1);
      uSin = !isArr && Number.isFinite(uhpViewportOpt.sinA) ? uhpViewportOpt.sinA : (uhpCull ? uhpCull.sinA : 0);
      const S = !isArr && uhpViewportOpt.S > 0 ? uhpViewportOpt.S : 0;
      const padPx = !isArr && Number.isFinite(uhpViewportOpt.padPx) ? uhpViewportOpt.padPx : (S > 0 ? 80 : 0);
      const extraU = S > 0 ? padPx / S : 0;
      uXMin = Number.isFinite(rawXMin) ? rawXMin - extraU : -Infinity;
      uXMax = Number.isFinite(rawXMax) ? rawXMax + extraU : Infinity;
      const padR = !isArr && Number.isFinite(uhpViewportOpt.padR) ? uhpViewportOpt.padR : 0.25;
      const collarInfo = geo._uhpCollarR || null;
      const baseFeatR = collarInfo ? collarInfo.maxR : Math.max(0.6, maxHexR * 1.15);
      const yMin = rawYMin > 0 ? rawYMin : (S > 0 ? 0.96 / S : 0);
      uMaxDen = yMin > 0 ? Math.exp(baseFeatR + padR) / yMin : Infinity;
      uFeatSh = Math.sinh(baseFeatR + padR);
      if (rawYMax > 0 && Number.isFinite(rawYMax)) uMinDen = Math.exp(-(baseFeatR + padR)) / rawYMax;
      const tileSlackR = maxHexR + baseFeatR + padR + 0.16;
      uTileMaxDen = yMin > 0 ? Math.exp(tileSlackR) / yMin : Infinity;
      uTileSh = Math.sinh(tileSlackR);
      const segSlackR = maxHexR + 0.12;
      uSegMaxDen = yMin > 0 ? Math.min(uTileMaxDen, Math.exp(segSlackR) / (yMin * 0.45)) : Infinity;
      uSegSh = Math.sinh(segSlackR);
      idealMaxDen = yMin > 0 ? (S > 0 ? S / 1.5 : 1 / yMin) : Infinity;
      walled = true;
    } else if (uhpCull) {
      hasUhp = true;
      uCos = uhpCull.cosA;
      uSin = uhpCull.sinA;
      geo._lastUhpCullMaxDen = uhpCull.maxDen;
      geo._lastUhpCullS = 0;
      const vp = pruneOn && _uhpViewport && !!_uhpViewport.band === !!uhpCull.band
        && Math.abs(_uhpViewport.cosA - uCos) < 1e-4
        && Math.abs(_uhpViewport.sinA - uSin) < 1e-4
        ? _uhpViewport : null;
      if (vp) {
        const S = vp.S, padPx = 36;
        uXMin = -(vp.cx + padPx) / S;
        uXMax = (vp.W - vp.cx + padPx) / S;
        const ci = geo._uhpCollarR;
        geo._lastUhpCullS = S;
        // (what was measured holds until a longer reach is asked for. The least scale asked for goes with the zoom, and so
        // it is set beside the zoom it was measured at: until Sun 13 Dec 2026 a zoom in by more than a hundredth in a frame
        // took the estimate below instead, for that frame)
        const ciValid = !!(ci && !uhpCull.marksOnly && !(uhpCull.maxDen > ci.cullMaxDen * (ci.cullS > 0 ? S / ci.cullS : 1) * 1.01));
        if (uhpCull.marksOnly) {
          // Fluid/Jets with marks overlay (no collars/ribbons): marks vanish below k = 11.25 px,
          // so prune tile walks, mirror segments, and features cleanly below ~8 px above the real axis.
          // (linesTo: where the mirrors and the lines over a print that is laid by tiles end instead, for that goes on nearer the edge.
          // There is no room for more than that needs: with as much as the others have, half of 24,000 stretches on ∗642's band lay past the end)
          const kFeat = 9.0, kTile = uhpCull.linesTo || 8.0, featPad = 0.14;
          uMaxDen = Math.min(uhpCull.maxDen, (S / kFeat) * Math.exp(featPad));
          uFeatSh = Math.sinh(featPad);
          const tileSlackR = maxHexR + 0.14;
          uTileMaxDen = (S / kTile) * Math.exp(uhpCull.linesTo ? 0.6 * maxHexR : tileSlackR);
          uTileSh = Math.sinh(tileSlackR);
        } else if (ciValid) {
          const kMin = ci.is2D ? 0.90 : 1.01;
          const featPad = 0.04;
          const baseFeatR = ci.maxR;
          uMaxDen = (S / kMin) * Math.exp(baseFeatR + featPad);
          uFeatSh = Math.sinh(baseFeatR + featPad);
          if (ci.coneR && ci.coneR.length) { coneMaxDen = expOf(ci.coneR, featPad, S / kMin); coneSh = sinhOf(ci.coneR, featPad); }
          if (ci.originR && ci.originR.length) { cuspMaxDen = expOf(ci.originR, featPad, S / kMin); cuspSh = sinhOf(ci.originR, featPad); }
          const tileSlackR = maxHexR + baseFeatR + 0.08;
          uTileMaxDen = (S / kMin) * Math.exp(tileSlackR);
          uTileSh = Math.sinh(tileSlackR);
        } else {
          // (the reach the page asked by, page-scene-reach.js: the farthest band's, or 1.6 for a print without bands. It ended at
          // 2.2, and on the surface of seven handles, whose bands reach 3.2, the first still picture went without those
          // that come in from outside it, until something had it drawn again. And read off the least scale asked for it came
          // out 0.8 short in a moving picture, whose least scale is larger: on oo a band a hundred pixels out went from the
          // picture's side for a frame of a zoom, and came back. So the page names it)
          const asked = uhpCull.reach > 0 ? uhpCull.reach + 0.1 : Math.log(Math.max(1, uhpCull.maxDen / Math.max(1, S))) - 0.5;
          const estReach = Math.max(0.8, Math.min(3.6, asked));
          const kMin = 0.92, featPad = 0.12;
          uMaxDen = Math.min(uhpCull.maxDen, (S / kMin) * Math.exp(estReach + featPad));
          uFeatSh = Math.sinh(estReach + featPad);
          const tileSlackR = maxHexR + estReach + featPad + 0.1;
          uTileMaxDen = (S / kMin) * Math.exp(tileSlackR);
          uTileSh = Math.sinh(tileSlackR);
        }
        idealMaxDen = S / 1.8;
        // (past its rim a stone at a cusp is one disc, and that is laid where the cusp's point is listed. Until Fri 25 Dec 2026 a point beside the picture was left out, however far
        // its disc came in: zoomed in on ∞ff, the band's corners were black)
        idealSh = uhpCull.discs || 0;
        const segSlackR = maxHexR + 0.10;
        uSegMaxDen = uhpCull.marksOnly
          ? Math.min(uTileMaxDen, uhpCull.linesTo ? (1.05 * S) / uhpCull.linesTo : (S / 7.5) * Math.exp(segSlackR))
          : Math.min(uTileMaxDen, (S / 0.45) * Math.exp(segSlackR));
        uSegSh = Math.sinh(segSlackR);
        if (uhpCull.band) {
          // (the same reaches, as the band counts them: along its line by the tanh of how far the picture goes, and every
          // slack less by its cosh)
          const alongHalf = vp.xHalf > 0 ? vp.xHalf : Math.max(vp.cx, vp.W - vp.cx) / S;
          const X = alongHalf + padPx / S, T = Math.tanh(X), ch = Math.cosh(X);
          uXMin = -T; uXMax = T;
          tileFrustum = { band: true, xHalf: X, slack: Math.asinh(uTileSh), maxDen: uTileMaxDen, coreZ: uTileCoreZ, at: vp.at };
          uFeatSh /= ch; uTileSh /= ch; uSegSh /= ch; idealSh /= ch;
          if (coneSh) for (let i = 0; i < coneSh.length; i++) coneSh[i] /= ch;
          if (cuspSh) for (let i = 0; i < cuspSh.length; i++) cuspSh[i] /= ch;
        } else walled = true;
      } else if (uhpCull.band) {
        hasUhp = false;                                              // (no word of the picture's size: the whole round is walked)
      } else {
        uXMin = -uhpCull.uMax;
        uXMax = uhpCull.uMax;
        uMaxDen = uhpCull.maxDen;
        uFeatSh = 0;
        const tileSlackR = maxHexR + 0.5;
        uTileMaxDen = uMaxDen * Math.exp(tileSlackR);
        uTileSh = Math.sinh(tileSlackR);
        uSegMaxDen = uTileMaxDen;
        uSegSh = uTileSh;
        if (pruneOn) {
          walled = true;
        }
      }
    }
  }
  if (walled) tileFrustum = { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uTileMaxDen, sh: uTileSh, coreZ: uTileCoreZ };
  return {
    hasUhp, inBand: hasUhp && !!uhpCull && !!uhpCull.band, hasIdealCull: hasUhp && Number.isFinite(idealMaxDen),
    uCos, uSin, uXMin, uXMax, uMaxDen, uMinDen, uFeatSh, uTileMaxDen, uTileSh, uSegMaxDen, uSegSh, uCoreZ, uTileCoreZ, idealMaxDen, idealSh,
    coneMaxDen, coneSh, cuspMaxDen, cuspSh, tileFrustum,
  };
}
/** What a list by feature says for f, or `all` where it says nothing. */
const ofFeature = (list, f, all) => (list && f < list.length ? list[f] : all);

/**
 * How far out a scene goes: rWalk, the tiles; and as the cosh of a distance zFeatMax a mark, zCuspLim a cusp or a corner at
 * infinity, zSegMax a stretch of mirror, zmax all of it; shmax: the sinh, of a line. dirCull: a picture that moves reaches
 * less far behind it (page-scene-reach.js). scaleCull: the disc's far copies, too small to see, are left out. beyond: the
 * marks are taken so much farther out than the tiles (a radial view, page-scene-reach.js, radialReach): the middle of a cell
 * that shows may lie a good way past the tile it shows in, and the tiles as far as that would be ten times as many. lineR:
 * a line that comes no nearer than that is in no picture.
 */
export function reachOf(geo, R, opts, hasUhp) {
  const dirCull = opts && opts.dirCull ? opts.dirCull : null, beyond = opts && opts.beyond > 0 ? opts.beyond : 0;
  const rEff = dirCull ? dirCull.rFront : R + beyond, zmax = dirCull ? dirCull.zFront : Math.cosh(R + beyond);
  let zLut = null, shLut = null;
  if (dirCull && rEff > dirCull.rBack + 1e-6) ({ zLut, shLut } = cullByDirection(dirCull, rEff, rEff - dirCull.rBack));
  // Conformal disc scale pruning (`k = Rpx / (1 + pz)`): skips sub-pixel tiles/edges/cones in Disc/Klein fallbacks.
  const scaleCull = !hasUhp && opts && opts.scaleCull && opts.scaleCull.Rpx > 0 ? opts.scaleCull : null;
  let rWalk = R, zFeatMax = zmax, zSegMax = zmax, rFeatEff = rEff, rSegEff = rEff;
  if (scaleCull) {
    const scRpx = scaleCull.Rpx;
    const scKMin = scaleCull.kMin > 0 ? scaleCull.kMin : 0.75;
    const scSegKMin = scaleCull.segKMin > 0 ? scaleCull.segKMin : Math.max(0.25, scKMin * 0.65);
    // (`zOf`: a chart that is not the disc says itself how far out a unit still has so many px, as cosh of it: a radial
    //  view, page-scene-reach.js, where it is the scale across the radius that gives out first)
    const scZMax = scaleCull.zOf ? scaleCull.zOf(scKMin) : Math.max(1.0, scRpx / scKMin - 1.0);
    const scSegZMax = scaleCull.zOf ? scaleCull.zOf(scSegKMin) : Math.max(1.0, scRpx / scSegKMin - 1.0);
    const rScaleFeat = Math.acosh(scZMax);
    const rScaleSeg = Math.acosh(scSegZMax);
    const rScaleMax = Math.max(rScaleFeat, rScaleSeg);
    zFeatMax = Math.min(zmax, scZMax);
    zSegMax = Math.min(zmax, scSegZMax);
    rFeatEff = Math.min(rEff, rScaleFeat);
    rSegEff = Math.min(rEff, rScaleMax);
    rWalk = Math.min(R, Math.max(0.25, rScaleMax + 0.15));
  }
  return { dirCull, zLut, shLut, trig: zLut ? new Map() : null, zmax, zFeatMax, zSegMax, zCuspLim: Math.cosh(rFeatEff + 1.1), shmax: Math.sinh(opts && opts.lineR > 0 ? Math.min(opts.lineR, rSegEff) : rSegEff), rWalk, rFeatEff, zLims: new Map() };
}
/** The cosh of how far out what reaches `lim` beyond its place is taken (worked out once a scene for each lim). */
function zReach(reach, lim) {
  let z = reach.zLims.get(lim);
  if (z === undefined) { z = Math.cosh(reach.rFeatEff + lim); reach.zLims.set(lim, z); }
  return z;
}
/** Is the place out of reach: farther than zFull, or behind a picture that moves and farther than it goes there (what is there reaches `extra`)? */
function dirExceeds(reach, px, py, pz, extra, zFull) {
  if (pz > zFull) return true;
  const { zLut, shLut, dirCull } = reach;
  if (!zLut || pz <= 2.2) return false;
  const r2 = px * px + py * py;
  if (!(r2 > 1e-18)) return false;
  const dot = px * dirCull.ux + py * dirCull.uy;
  if (dot > 0 && dot * dot >= 0.04 * r2) return false;
  const dir = dot / Math.sqrt(r2);
  const backFrac = dir <= -1 ? 1 : (0.2 - dir) / 1.2;
  const li = (backFrac * 32 + 0.5) | 0;
  let zLim = zLut[li];
  if (extra > 0) {
    let et = reach.trig.get(extra);
    if (!et) { et = [Math.cosh(extra), Math.sinh(extra)]; reach.trig.set(extra, et); }
    zLim = zLut[li] * et[0] + shLut[li] * et[1];
  }
  if (pz > zLim) {
    if (dirCull.stats) dirCull.stats.culledTrailing++;
    return true;
  }
  return false;
}

function tellCache(cache, reset, evicted) {
  if (!cache) return;
  if (reset) cache.needsCompact = true;
  else cache.evictedSinceCompact += evicted;
}
/**
 * The tiles within R by the walk that is kept from frame to frame (tiler.js, createIncrementalTiler): its answer, { tiles,
 * relView: how the picture stands to the anchor the tiles are laid from, .. }. The caches of what was found in the tiles
 * are told of the tiles that went, and to begin anew where the anchor is another.
 */
function walkKept(kept, geo, R, uhpFrustum, onlyLines) {
  if (!kept._tiler) kept._tiler = createIncrementalTiler();
  // Keep tiler cached at stable base R so velocity/LOD ramps preserve 96%+ tile reuse.
  TILER_OPTS.uhpFrustum = uhpFrustum;
  TILER_OPTS.warm = onlyLines ? null : defaultWarmTile;
  let res;
  try {
    res = kept._tiler.update(geo, R, null, null, TILER_OPTS);
  } finally {
    TILER_OPTS.uhpFrustum = null;
    TILER_OPTS.warm = defaultWarmTile;
  }
  // (the marks kept below are in the coordinates of the tiles' anchor. The page walks the tiles at rest too
  // (page-tiler.js, tiler.epochSync), and where that walk moved the anchor this one says neither rebuilt nor swapped:
  // the marks stood where the old anchor had them, until Sat 12 Dec 2026)
  const reset = !!(res.rebuilt || res.swapped) || kept._anchorNo !== kept._tiler.anchorNo, evicted = res.evicted || 0;
  kept._anchorNo = kept._tiler.anchorNo;
  protoStats.frames++;
  if (res.rebuilt) { protoStats.fullRebuilds++; protoStats.lastRebuildWhy = res.why || ''; }
  if (res.swapped) protoStats.aheadSwaps++;
  protoStats.reusedTiles += res.reused;
  protoStats.addedTiles += res.added;
  protoStats.evictedTiles += evicted;
  tellCache(kept._featCache, reset, evicted);
  tellCache(kept._lineCache, reset, evicted);
  kept._keptOf = geo;
  return res;
}
/**
 * Is it a shape that a slider only passes? Its next step makes another, and nothing of this one's tiles is walked on from. To lay
 * out tiles and marks for keeping took twice as long as to tell them once, in every frame of a slider, until Thu 24 Dec 2026 (ooo at
 * his laptop's size: 3.3 ms of a frame's script and 1.8). Asked for a second time, because the slider stands still or something
 * else moves, the shape is kept like any other.
 */
function passes(kept, geo, opts) {
  if (!(opts && opts.sliding) || kept._keptOf === geo || kept._passed === geo) return false;
  kept._passed = geo;
  protoStats.frames++; protoStats.fullRebuilds++; protoStats.lastRebuildWhy = 'the shape changed';
  return true;
}

/** Is the motion the identity? (a scene whose tiles were walked from where the picture stands now) */
const isId = (M) => M === I3 || (M[0] === 1 && M[4] === 1 && M[8] === 1 && M[1] === 0 && M[2] === 0 && M[3] === 0 && M[5] === 0 && M[6] === 0 && M[7] === 0);

// Direct single-pass extraction for uncached walks (rv === I3):
// rejects 72-94% of features via 3-mul pz + spatial dedup BEFORE computing 27-mul T/F frames or allocating tile.feats!
// (once: a stretch of mirror that two tiles have is told once, as in what is kept. Who asks for no cache has it from both.)
function freshMarks(out, geo, st, tiles, win, reach, skipSegs, once) {
  const { hasUhp, inBand, hasIdealCull, uCos, uSin, uXMin, uXMax, uMaxDen, uMinDen, uFeatSh, uSegMaxDen, uSegSh, uCoreZ, idealMaxDen, idealSh, coneMaxDen, coneSh, cuspMaxDen, cuspSh, tileFrustum } = win;
  const { zLut, zmax, zFeatMax, zSegMax, zCuspLim, shmax } = reach;
  const { cones, rows, corners, segs, edges, cusps, ideal, tips } = out;
  // Is the place in the picture, with what reaches `extra` (and sh) from it?
  const shown = (px, py, pz, extra, zFull, maxDen = uMaxDen, sh = uFeatSh) => {
    if (zLut && dirExceeds(reach, px, py, pz, extra, zFull)) return false;
    if (!hasUhp || !(pz > uCoreZ)) return true;
    const rx = uCos * px - uSin * py, den = inBand ? pz : pz - (uSin * px + uCos * py);
    return (inBand ? Math.abs(py) <= maxDen : den <= maxDen && den >= uMinDen) && rx >= uXMin * den - sh && rx <= uXMax * den + sh;
  };
  const sc = acquireSceneScratch();
  const { seenP, seenR, seenK, seenE, seenC, seenI, seenJ, seenS, v3, hm } = sc;
  // Is this copy of a record told for the first time? By the point beside its place on the tile Ma (BESIDE).
  const first = (seen, key, s, em, par, Ma) => {
    const b = par === 0 ? em.beside0 : em.beside1, b0 = b[0], b1 = b[1], b2 = b[2];
    return seen.addXYZ(key, s, Ma[0] * b0 + Ma[1] * b1 + Ma[2] * b2, Ma[3] * b0 + Ma[4] * b1 + Ma[5] * b2, Ma[6] * b0 + Ma[7] * b1 + Ma[8] * b2);
  };
  // The ideal point X of a record on the tile Ma, once, where the window can show it.
  const isNew = (seen, key, X, Ma) => {
    const ix = Ma[0] * X[0] + Ma[1] * X[1] + Ma[2] * X[2];
    const iy = Ma[3] * X[0] + Ma[4] * X[1] + Ma[5] * X[2];
    const iz = Ma[6] * X[0] + Ma[7] * X[1] + Ma[8] * X[2];
    if (hasIdealCull) {
      if (inBand) { if (!(Math.abs(iy) <= idealMaxDen && ix >= uXMin * iz - idealSh && ix <= uXMax * iz + idealSh)) return false; }
      else {
        const rx = uCos * ix - uSin * iy, den = iz - (uSin * ix + uCos * iy);
        if (den > 1e-6 * iz && (den > idealMaxDen || rx < uXMin * den - idealSh || rx > uXMax * den + idealSh)) return false;
      }
    }
    v3[0] = ix; v3[1] = iy; v3[2] = iz;
    return seen.add(key, 0, horoMarkInto(hm, v3));
  };
  try {
    const meta = geo._sceneMeta || getSceneMeta(geo, st);
    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti];
      if (hasUhp && !tileFrustum && !tileInUhpFrustum(t, win)) continue;
      const m = meta[t.y], Ma = t.Ma || t.M, par = t.par;
      const m0 = Ma[0], m1 = Ma[1], m2 = Ma[2], m3 = Ma[3], m4 = Ma[4], m5 = Ma[5], m6 = Ma[6], m7 = Ma[7], m8 = Ma[8];
      const cSegs = m.collarSegs;
      if (cSegs && !skipSegs) {
        for (let s = 0; s < cSegs.length; s++) {
          const sg = cSegs[s], a = sg.a, b = sg.b;
          const az = m6 * a[0] + m7 * a[1] + m8 * a[2];
          const bz = m6 * b[0] + m7 * b[1] + m8 * b[2];
          if (az > zSegMax && bz > zSegMax) continue;
          const ax = m0 * a[0] + m1 * a[1] + m2 * a[2];
          const ay = m3 * a[0] + m4 * a[1] + m5 * a[2];
          const bx = m0 * b[0] + m1 * b[1] + m2 * b[2];
          const by = m3 * b[0] + m4 * b[1] + m5 * b[2];
          const plain = !sg.Xa && !sg.Xb && !sg.aExt && !sg.bExt;
          if (hasUhp && plain && az > uCoreZ && bz > uCoreZ) {
            const rxA = uCos * ax - uSin * ay, denA = inBand ? az : az - (uSin * ax + uCos * ay);
            const rxB = uCos * bx - uSin * by, denB = inBand ? bz : bz - (uSin * bx + uCos * by);
            if (inBand ? Math.min(Math.abs(ay), Math.abs(by)) > uSegMaxDen && ay * by > 0 : denA > uSegMaxDen && denB > uSegMaxDen) continue;
            if ((rxA < uXMin * denA - uSegSh && rxB < uXMin * denB - uSegSh)
              || (rxA > uXMax * denA + uSegSh && rxB > uXMax * denB + uSegSh)) continue;
          }
          if (zLut && plain && dirExceeds(reach, ax, ay, az, 0.3, zmax) && dirExceeds(reach, bx, by, bz, 0.3, zmax)) continue;
          const A = [ax, ay, az], Bp = [bx, by, bz];
          if (once && plain && !newStretch(seenS, A, Bp)) continue;
          const Ae = sg.aExt ? apply3(Ma, sg.aExt) : A;
          const Be = sg.bExt ? apply3(Ma, sg.bExt) : Bp;
          pushCollarSeg(segs, A, Bp, Ae, Be, sg.Xa, sg.Xb, Ma);
        }
      }
      const activeEnds = m.activeEnds;
      for (let i = 0; i < activeEnds.length; i++) {
        const em = activeEnds[i];
        if (em.isCorner) {
          const cusp = em.isCornerCusp, cp = par === 0 ? em.cornerP0 : em.cornerP1;
          const zLim = cusp ? zCuspLim : zFeatMax;
          const pz = m6 * cp[0] + m7 * cp[1] + m8 * cp[2];
          if (pz <= zLim) {
            const px = m0 * cp[0] + m1 * cp[1] + m2 * cp[2];
            const py = m3 * cp[0] + m4 * cp[1] + m5 * cp[2];
            if (shown(px, py, pz, cusp ? 1.1 : 0, zLim) && first(seenK, em.k, 0, em, par, Ma)) {
              const T = mul9(Ma, par === 0 ? em.cornerT0 : em.cornerT1);
              corners.push(cusp ? { k: em.k, T, p: [px, py, pz], ideal: true } : { k: em.k, T, p: [px, py, pz] });
            }
          }
          if (cusp && isNew(seenJ, em.k, em.cornerX, Ma)) tips.push({ k: em.k, X: [v3[0], v3[1], v3[2]] });
          continue;
        }
        if (em.isRow || em.isEdge) {
          const kp = par === 0 ? em.Kp0 : em.Kp1;
          const pz = m6 * kp[0] + m7 * kp[1] + m8 * kp[2];
          const zFull = zReach(reach, em.halfLenLim);
          if (pz <= zFull) {
            const px = m0 * kp[0] + m1 * kp[1] + m2 * kp[2];
            const py = m3 * kp[0] + m4 * kp[1] + m5 * kp[2];
            if (shown(px, py, pz, em.halfLenLim, zFull)) {
              if (em.isRow) {
                if (seenR.addXYZ(em.cInt, em.s, px, py, pz)) rows.push({ c: em.c, s: em.s, F: mul9(Ma, par === 0 ? em.K0 : em.K1), p: [px, py, pz] });
              } else {
                if (first(seenE, em.cInt, em.edgeFlip, em, par, Ma)) edges.push({ c: em.c, F: mul9(Ma, par === 0 ? em.K0 : em.K1), p: [px, py, pz] });
              }
            }
          }
          if (em.isHalfFunnelOpen) {
            const hp = em.hfPr;
            const pz2 = m6 * hp[0] + m7 * hp[1] + m8 * hp[2];
            if (pz2 <= zFull) {
              const px2 = m0 * hp[0] + m1 * hp[1] + m2 * hp[2];
              const py2 = m3 * hp[0] + m4 * hp[1] + m5 * hp[2];
              if (shown(px2, py2, pz2, em.halfLenLim, zFull)) {
                const s2 = par ? 1 - em.edgeFlip : em.edgeFlip;
                if (seenR.addXYZ(em.cInt, s2, px2, py2, pz2)) rows.push({ c: em.c, s: s2, F: mul9(Ma, em.K0), p: [px2, py2, pz2] });
              }
            }
          }
        }
        if (em.kind === CONE) {
          const P = par === 0 ? em.P0 : em.P1;
          const pz = m6 * P[0] + m7 * P[1] + m8 * P[2];
          if (pz > zFeatMax) continue;
          const px = m0 * P[0] + m1 * P[1] + m2 * P[2];
          const py = m3 * P[0] + m4 * P[1] + m5 * P[2];
          if (!shown(px, py, pz, 0, zFeatMax, ofFeature(coneMaxDen, em.f, uMaxDen), ofFeature(coneSh, em.f, uFeatSh))) continue;
          if (!seenP.addXYZ(em.f, 0, px, py, pz)) continue;
          const T = par === 1 ? mul9(Ma, em.T1) : em.T0 ? mul9(Ma, em.T0) : [m0, m1, m2, m3, m4, m5, m6, m7, m8];
          cones.push({ f: em.f, T, p: [px, py, pz] });
        } else if (em.kind === CUSP) {
          const kp = par === 0 ? em.Kp0 : em.Kp1;
          const pz = m6 * kp[0] + m7 * kp[1] + m8 * kp[2];
          if (pz <= zCuspLim) {
            const px = m0 * kp[0] + m1 * kp[1] + m2 * kp[2];
            const py = m3 * kp[0] + m4 * kp[1] + m5 * kp[2];
            if (shown(px, py, pz, 1.1, zCuspLim, ofFeature(cuspMaxDen, em.f, uMaxDen), ofFeature(cuspSh, em.f, uFeatSh)) && first(seenC, em.f, 0, em, par, Ma)) {
              cusps.push({ f: em.f, F: mul9(Ma, par === 0 ? em.K0 : em.K1), p: [px, py, pz] });
            }
          }
          if (isNew(seenI, em.f, par === 0 ? em.X0 : em.X1, Ma)) ideal.push({ f: em.f, X: [v3[0], v3[1], v3[2]] });
        } else if (em.kind) addTileLine(out, sc, em, Ma, par, shmax);
      }
    }
  } finally {
    _scenePool.push(sc);
  }
}

// What is kept lies as the view rv says, and the window is asked in the coordinates it is kept in: `w` has the window's rows
// there, ur for rx, ud for den, bw for the distance from the band's line. (The loops below write out what they share, and
// take nothing from a closure: they go over all that is kept, every frame.)
export function windowOfKept(win, rv, rvIsId) {
  const { inBand, uCos, uSin } = win, [rv0, rv1, rv2, rv3, rv4, rv5, rv6, rv7, rv8] = rv;
  return {
    ur0: rvIsId ? uCos : uCos * rv0 - uSin * rv3,
    ur1: rvIsId ? -uSin : uCos * rv1 - uSin * rv4,
    ur2: rvIsId ? 0 : uCos * rv2 - uSin * rv5,
    ud0: inBand ? (rvIsId ? 0 : rv6) : rvIsId ? -uSin : rv6 - (uSin * rv0 + uCos * rv3),
    ud1: inBand ? (rvIsId ? 0 : rv7) : rvIsId ? -uCos : rv7 - (uSin * rv1 + uCos * rv4),
    ud2: inBand ? (rvIsId ? 1 : rv8) : rvIsId ? 1 : rv8 - (uSin * rv2 + uCos * rv5),
    bw0: inBand && !rvIsId ? rv3 : 0, bw1: inBand ? (rvIsId ? 1 : rv4) : 0, bw2: inBand && !rvIsId ? rv5 : 0,
  };
}
/** Is what is kept at (a0, a1, a2) in the window, with what reaches sh from it? */
export function keptInWindow(win, w, a0, a1, a2, maxDen, sh) {
  const den = w.ud0 * a0 + w.ud1 * a1 + w.ud2 * a2;
  if (win.inBand ? Math.abs(w.bw0 * a0 + w.bw1 * a1 + w.bw2 * a2) > maxDen : den > maxDen || den < win.uMinDen) return false;
  const rx = w.ur0 * a0 + w.ur1 * a1 + w.ur2 * a2;
  return rx >= win.uXMin * den - sh && rx <= win.uXMax * den + sh;
}
/** Can the window show the ideal point kept at (a0, a1, a2), whose height is iz now, or the disc that a stone has there? */
export function idealInWindow(win, w, a0, a1, a2, iz) {
  const den = w.ud0 * a0 + w.ud1 * a1 + w.ud2 * a2;
  if (!(den > 1e-6 * iz)) return true;
  if ((win.inBand ? Math.abs(w.bw0 * a0 + w.bw1 * a1 + w.bw2 * a2) : den) > win.idealMaxDen) return false;
  const rx = w.ur0 * a0 + w.ur1 * a1 + w.ur2 * a2;
  return rx >= win.uXMin * den - win.idealSh && rx <= win.uXMax * den + win.idealSh;
}
/** The ideal points kept (of cusps, by `f`, or of corners, by `k`) that the window can show. */
function layIdeals(src, out, key, win, w, rv, rvIsId) {
  const rv0 = rv[0], rv1 = rv[1], rv2 = rv[2], rv3 = rv[3], rv4 = rv[4], rv5 = rv[5], rv6 = rv[6], rv7 = rv[7], rv8 = rv[8];
  for (let k = 0; k < src.length; k++) {
    const it = src[k], xa = it.X, a0 = xa[0], a1 = xa[1], a2 = xa[2];
    const iz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (win.hasIdealCull && !idealInWindow(win, w, a0, a1, a2, iz)) continue;
    const X = rvIsId ? xa : [rv0 * a0 + rv1 * a1 + rv2 * a2, rv3 * a0 + rv4 * a1 + rv5 * a2, iz];
    out.push(key === 'f' ? { f: it.f, X } : { k: it.k, X });
  }
}
/** All the marks, from the tiles that are kept: each tile's are taken in once (fc), and laid anew by the view rv every frame. */
function keptMarks(out, kept, geo, st, tiles, rv, win, reach, skipSegs) {
  const { hasUhp, uMaxDen, uFeatSh, uCoreZ, coneMaxDen, coneSh, cuspMaxDen, cuspSh } = win;
  const { zLut, zFeatMax, zCuspLim } = reach;
  const { cones, rows, corners, edges, cusps } = out;
  const rv0 = rv[0], rv1 = rv[1], rv2 = rv[2], rv3 = rv[3], rv4 = rv[4], rv5 = rv[5], rv6 = rv[6], rv7 = rv[7], rv8 = rv[8];
  const rvIsId = isId(rv), w = hasUhp ? windowOfKept(win, rv, rvIsId) : null;
  const fc = kept._featCache || (kept._featCache = createAnchorFeatureCache());
  const epoch = keepOn(fc, resetAnchorFeatureCache, geo, reach.rWalk, tiles);
  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    if (t._featEpoch === epoch) continue;
    t._featEpoch = epoch;
    if (!t.Ma) t.Ma = t.M;
    if (!t.feats) t.feats = extractTileFeats(geo, st, t);
    ingestTileIntoCache(fc, t.feats);
  }

  if (!skipSegs) {
    const { inBand, uXMin, uXMax, uSegMaxDen, uSegSh } = win, { zmax, zSegMax } = reach, fcSegs = fc.segs;
    for (let k = 0; k < fcSegs.length; k++) {
      const sg = fcSegs[k], a = sg.a, b = sg.b;
      const az = rvIsId ? a[2] : (rv6 * a[0] + rv7 * a[1] + rv8 * a[2]);
      const bz = rvIsId ? b[2] : (rv6 * b[0] + rv7 * b[1] + rv8 * b[2]);
      if (az > zSegMax && bz > zSegMax) continue;
      const plain = !sg.Xa && !sg.Xb && !sg.aExt && !sg.bExt;
      if (hasUhp && plain && az > uCoreZ && bz > uCoreZ) {
        const { ud0, ud1, ud2, ur0, ur1, ur2, bw0, bw1, bw2 } = w;
        const denA = ud0 * a[0] + ud1 * a[1] + ud2 * a[2];
        const denB = ud0 * b[0] + ud1 * b[1] + ud2 * b[2];
        if (inBand) {
          const hA = bw0 * a[0] + bw1 * a[1] + bw2 * a[2], hB = bw0 * b[0] + bw1 * b[1] + bw2 * b[2];
          if (Math.min(Math.abs(hA), Math.abs(hB)) > uSegMaxDen && hA * hB > 0) continue;
        } else if (denA > uSegMaxDen && denB > uSegMaxDen) continue;
        const rxA = ur0 * a[0] + ur1 * a[1] + ur2 * a[2];
        const rxB = ur0 * b[0] + ur1 * b[1] + ur2 * b[2];
        if ((rxA < uXMin * denA - uSegSh && rxB < uXMin * denB - uSegSh)
          || (rxA > uXMax * denA + uSegSh && rxB > uXMax * denB + uSegSh)) continue;
      }
      const ax = rvIsId ? a[0] : (rv0 * a[0] + rv1 * a[1] + rv2 * a[2]);
      const ay = rvIsId ? a[1] : (rv3 * a[0] + rv4 * a[1] + rv5 * a[2]);
      const bx = rvIsId ? b[0] : (rv0 * b[0] + rv1 * b[1] + rv2 * b[2]);
      const by = rvIsId ? b[1] : (rv3 * b[0] + rv4 * b[1] + rv5 * b[2]);
      if (zLut && plain && dirExceeds(reach, ax, ay, az, 0.3, zmax) && dirExceeds(reach, bx, by, bz, 0.3, zmax)) continue;
      const A = rvIsId ? a : [ax, ay, az], Bp = rvIsId ? b : [bx, by, bz];
      const rvM = rvIsId ? null : rv;
      const Ae = sg.aExt ? (rvM ? apply(rvM, sg.aExt) : sg.aExt) : A;
      const Be = sg.bExt ? (rvM ? apply(rvM, sg.bExt) : sg.bExt) : Bp;
      pushCollarSeg(out.segs, A, Bp, Ae, Be, sg.Xa, sg.Xb, rvM);
    }
  }
  const fcCones = fc.cones;
  for (let k = 0; k < fcCones.length; k++) {
    const cn = fcCones[k], pa = cn.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
    const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (pz > zFeatMax || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, a0, a1, a2, ofFeature(coneMaxDen, cn.f, uMaxDen), ofFeature(coneSh, cn.f, uFeatSh)))) continue;
    const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
    const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
    if (zLut && dirExceeds(reach, px, py, pz, 0, zFeatMax)) continue;
    cones.push({ f: cn.f, T: rvIsId ? cn.T : mul9(rv, cn.T), p: rvIsId ? pa : [px, py, pz] });
  }
  const fcCusps = fc.cusps;
  for (let k = 0; k < fcCusps.length; k++) {
    const cu = fcCusps[k], pa = cu.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
    const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (pz > zCuspLim || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, a0, a1, a2, ofFeature(cuspMaxDen, cu.f, uMaxDen), ofFeature(cuspSh, cu.f, uFeatSh)))) continue;
    const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
    const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
    if (zLut && dirExceeds(reach, px, py, pz, 1.1, zCuspLim)) continue;
    cusps.push({ f: cu.f, F: rvIsId ? cu.F : mul9(rv, cu.F), p: rvIsId ? pa : [px, py, pz] });
  }
  layIdeals(fc.ideal, out.ideal, 'f', win, w, rv, rvIsId);
  const fcCorners = fc.corners;
  for (let k = 0; k < fcCorners.length; k++) {
    const c = fcCorners[k], pa = c.p, a0 = pa[0], a1 = pa[1], a2 = pa[2], zFull = c.ideal ? zCuspLim : zFeatMax;
    const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (pz > zFull || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, a0, a1, a2, uMaxDen, uFeatSh))) continue;
    const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
    const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
    if (zLut && dirExceeds(reach, px, py, pz, c.ideal ? 1.1 : 0, zFull)) continue;
    const T = rvIsId ? c.T : mul9(rv, c.T), p = rvIsId ? pa : [px, py, pz];
    corners.push(c.ideal ? { k: c.k, T, p, ideal: true } : { k: c.k, T, p });
  }
  layIdeals(fc.tips, out.tips, 'k', win, w, rv, rvIsId);
  const fcRows = fc.rows;
  for (let k = 0; k < fcRows.length; k++) {
    const rw = fcRows[k], pa = rw.p, a0 = pa[0], a1 = pa[1], a2 = pa[2], zFull = zReach(reach, rw.halfLenLim);
    const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (pz > zFull || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, a0, a1, a2, uMaxDen, uFeatSh))) continue;
    const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
    const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
    if (zLut && dirExceeds(reach, px, py, pz, rw.halfLenLim, zFull)) continue;
    rows.push({ c: rw.c, s: rw.s, F: rvIsId ? rw.F : mul9(rv, rw.F), p: rvIsId ? pa : [px, py, pz] });
  }
  const fcEdges = fc.edges;
  for (let k = 0; k < fcEdges.length; k++) {
    const ed = fcEdges[k], pa = ed.p, a0 = pa[0], a1 = pa[1], a2 = pa[2], zFull = zReach(reach, ed.halfLenLim);
    const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (pz > zFull || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, a0, a1, a2, uMaxDen, uFeatSh))) continue;
    const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
    const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
    if (zLut && dirExceeds(reach, px, py, pz, ed.halfLenLim, zFull)) continue;
    edges.push({ c: ed.c, F: rvIsId ? ed.F : mul9(rv, ed.F), p: rvIsId ? pa : [px, py, pz] });
  }
  emitCachedLines(fc.funnels, out.funnels, reach.shmax, rvIsId, rv);
  emitCachedLines(fc.lines, out.lines, reach.shmax, rvIsId, rv);

  const cachedTotal = fcCones.length + fcCusps.length + fcCorners.length + fcRows.length + fcEdges.length;
  const emittedTotal = cones.length + cusps.length + corners.length + rows.length + edges.length;
  if (fc.evictedSinceCompact >= Math.max(128, tiles.length >> 1) && cachedTotal > 2.2 * emittedTotal + 512) {
    fc.needsCompact = true;
  }
}

/** The lines and the funnels alone, from tiles walked afresh. */
function freshLines(out, geo, st, tiles, win, shmax) {
  const meta = geo._sceneMeta || getSceneMeta(geo, st), sc = acquireSceneScratch();
  try {
    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti], lEnds = meta[t.y].lineEnds;
      if (!lEnds) continue;
      if (win.hasUhp && !win.tileFrustum && !tileInUhpFrustum(t, win)) continue;
      for (let i = 0; i < lEnds.length; i++) addTileLine(out, sc, lEnds[i], t.Ma || t.M, t.par, shmax);
    }
  } finally {
    _scenePool.push(sc);
  }
}

/** The lines and the funnels alone, from the tiles that are kept. */
function keptLines(out, kept, geo, st, tiles, rv, reach) {
  const meta = geo._sceneMeta || getSceneMeta(geo, st);
  const lc = kept._lineCache || (kept._lineCache = createAnchorLineCache());
  const lineEpoch = keepOn(lc, resetAnchorLineCache, geo, reach.rWalk, tiles);
  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    if (t._lineEpoch === lineEpoch) continue;
    t._lineEpoch = lineEpoch;
    if (!t.Ma) t.Ma = t.M;
    ingestTileLinesIntoCache(lc, meta, t);
  }
  const rvIsId = isId(rv), { lines, funnels } = out;
  emitCachedLines(lc.funnels, funnels, reach.shmax, rvIsId, rv);
  emitCachedLines(lc.lines, lines, reach.shmax, rvIsId, rv);
  if (lc.evictedSinceCompact >= Math.max(128, tiles.length >> 1) && lc.lines.length + lc.funnels.length > 2.2 * (lines.length + funnels.length) + 512) {
    lc.needsCompact = true;
  }
}

/**
 * What a scene lists copy by copy, once round the ring of a tube (ring-chart.js): what stands within `half` a round of the picture's middle, along the waist. The lines are all the waist, and so are the cuffs, one to either side: the ring draws that once
 * round by itself, and each is listed as the first tile has it, for far round its numbers are others from tile to tile.
 */
function onceRound(sc, half) {
  const one = (list, keyOf) => { const seen = new Set(); return list.filter((l) => { const key = keyOf(l); return !seen.has(key) && seen.add(key); }); };
  sc.lines = one(sc.lines, (l) => `${l.c} ${!!l.loop}`); sc.funnels = one(sc.funnels, (l) => `${l.c} ${l.s} ${l.n[1] > 0}`);
  // (a rung stands across the waist: either end of it is as far along)
  const is = (p) => isOnceRound(half, alongRing(p)), at = (q) => q.p, end = (q) => q.a, inTile = (t) => (t.cz === undefined ? posOf(t.M) : [t.cx, t.cy, t.cz]);
  for (const [key, where] of [['cones', at], ['rows', at], ['corners', at], ['edges', at], ['rungs', end], ['tiles', inTile]]) if (sc[key]) sc[key] = sc[key].filter((q) => is(where(q)));
  return sc;
}

export function scene(model, R, opts = null) {
  if (model.kind === 'B') {
    return { kind: 'B', cones: [], rows: [], lines: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], rims: [] };
  }
  const useCache = !opts || opts.cache !== false;
  if (model.kind === 'S' || model.kind === 'E' || model.st.elementary) {
    if (useCache) protoStats.frames++;
    const sc = featureScene(model, opts && opts.beyond > 0 ? R + opts.beyond : R, opts);
    return opts?.round ? onceRound(sc, opts.round.half) : sc;
  }
  const { st, geo } = model, onlyLines = !!(opts && opts.onlyLines), skipSegs = !!(opts && opts.skipSegs), round = (opts && opts.round) || null;
  const win = windowOf(geo, opts), reach = reachOf(geo, R, opts, win.hasUhp);
  // (tiles: the walk itself, for what else is laid tile by tile: the weave's lines)
  // (funnels: the cuffs of the open funnels, each { c, n }: n towards the pattern)
  const out = { kind: 'H', cones: [], rows: [], lines: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], tiles: null, funnels: [] };
  if (useCache && !round && !passes(model, geo, opts)) {
    // (the copies walked and what was found in them are kept from frame to frame, with the model)
    const { tiles, relView: rv } = walkKept(model, geo, reach.rWalk, win.tileFrustum, onlyLines);
    out.tiles = tiles;
    if (onlyLines) keptLines(out, model, geo, st, tiles, rv, reach);
    else keptMarks(out, model, geo, st, tiles, rv, win, reach, skipSegs);
  } else {
    // (a kept walk leaves no tile out for the way the picture goes, so neither does the one that takes its place)
    // (tiles: the copies that the caller has found himself, page-scene.js, sceneRound: none of them is left out for where its middle lies. round: those round a tube's ring, { half, len }, which are listed anew each time, for there are few)
    const found = round ? tilesRound(geo, round) : opts && opts.tiles;
    if (found) reach.tileScaleZMax = Infinity;
    const tiles = out.tiles = found || tilesNear(geo, reach.rWalk, { from: opts && opts.from, dirCull: useCache ? null : reach.dirCull, uhpFrustum: win.tileFrustum });
    if (onlyLines) freshLines(out, geo, st, tiles, win, reach.shmax);
    else freshMarks(out, geo, st, tiles, win, reach, skipSegs, useCache);
  }
  // (up in a cusp, where no tile's outline comes near the picture, the tile that its middle stands in shows by its arm, and with it the disc of a stone. Until Fri 25 Dec 2026 the half-plane went black there under the Pebbles)
  if (win.idealSh > 0 && !out.tiles.length) { const t = tileHere(geo); if (t) freshMarks(out, geo, st, [t], win, reach, true, true); }
  // (arms: how far out the tiles that show by a cusp's arm alone are wanted, for a print that is laid tile by tile)
  const more = opts && opts.arms > 0 && out.tiles ? cuspArms(geo, out.tiles, opts.arms) : null;
  if (more && more.length) out.tiles = out.tiles.concat(more);
  if (round) onceRound(out, round.half);
  if (out.tiles) _tilesGeoMap.set(out.tiles, geo);
  return out;
}

/**
 * Local playable-generator lookup around a single hyperbolic point `pt` (used on hover/tap
 * when the full scene is stale or skipped, e.g. bare Jets in UHP, so hovering or clicking a
 * generator never triggers a full viewport scene walk; and for how the mark at a point lies: commas.js, markHeadingAt).
 * Returns `{ cones, corners, ideal, tips }` within `reach` of `pt`, a point with its frame `T` as scene() has it, or `null` if
 * the local walk cannot complete and callers should fall back.
 */
export function playableNearH(model, pt, reach) {
  if (!model || model.kind !== 'H' || !model.geo || !model.st || model.st.elementary || !pt) return null;
  const geo = model.geo, st = model.st;
  const rClamped = Math.max(0.15, reach);
  const tiles = tilesAroundPoint(geo, pt, rClamped + 0.35, 320);
  if (!tiles) return null;
  const meta = geo._sceneMeta || getSceneMeta(geo, st);
  const cones = [], corners = [], ideal = [], tips = [];
  const sc = acquireSceneScratch();
  const { seenP, seenK, seenI, seenJ, v3, hm } = sc;
  /** Where the copy Ma has the ideal point X of the cusp, or the corner, numbered `key`; null: it is told already. */
  const newIdeal = (seen, key, X, Ma) => {
    v3[0] = Ma[0] * X[0] + Ma[1] * X[1] + Ma[2] * X[2]; v3[1] = Ma[3] * X[0] + Ma[4] * X[1] + Ma[5] * X[2]; v3[2] = Ma[6] * X[0] + Ma[7] * X[1] + Ma[8] * X[2];
    return seen.add(key, 0, horoMarkInto(hm, v3)) ? [v3[0], v3[1], v3[2]] : null;
  };
  const zNear = Math.cosh(rClamped + 0.05);
  const px0 = pt[0], py0 = pt[1], pz0 = pt[2];
  try {
    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti], m = meta[t.y], Ma = t.M, par = t.par;
      const m0 = Ma[0], m1 = Ma[1], m2 = Ma[2], m3 = Ma[3], m4 = Ma[4], m5 = Ma[5], m6 = Ma[6], m7 = Ma[7], m8 = Ma[8];
      const activeEnds = m.activeEnds;
      for (let i = 0; i < activeEnds.length; i++) {
        const em = activeEnds[i];
        if (em.isCorner) {
          if (em.isCornerCusp) { const X = newIdeal(seenJ, em.k, em.cornerX, Ma); if (X) tips.push({ k: em.k, X }); continue; }
          const cp = par === 0 ? em.cornerP0 : em.cornerP1;
          const px = m0 * cp[0] + m1 * cp[1] + m2 * cp[2];
          const py = m3 * cp[0] + m4 * cp[1] + m5 * cp[2];
          const pz = m6 * cp[0] + m7 * cp[1] + m8 * cp[2];
          if (pz * pz0 - px * px0 - py * py0 <= zNear) {
            if (seenK.addXYZ(em.k, 0, px, py, pz, TileSet.slack(pz))) corners.push({ k: em.k, T: mul9(Ma, par === 0 ? em.cornerT0 : em.cornerT1), p: [px, py, pz] });
          }
          continue;
        }
        if (em.kind === CONE) {
          const P = par === 0 ? em.P0 : em.P1;
          const px = m0 * P[0] + m1 * P[1] + m2 * P[2];
          const py = m3 * P[0] + m4 * P[1] + m5 * P[2];
          const pz = m6 * P[0] + m7 * P[1] + m8 * P[2];
          if (pz * pz0 - px * px0 - py * py0 <= zNear) {
            if (seenP.addXYZ(em.f, 0, px, py, pz, TileSet.slack(pz))) cones.push({ f: em.f, T: par === 1 ? mul9(Ma, em.T1) : em.T0 ? mul9(Ma, em.T0) : Ma.slice(), p: [px, py, pz] });
          }
        } else if (em.kind === CUSP) {
          const X = newIdeal(seenI, em.f, par === 0 ? em.X0 : em.X1, Ma);
          if (X) ideal.push({ f: em.f, X });
        }
      }
    }
  } finally {
    _scenePool.push(sc);
  }
  return { cones, corners, ideal, tips };
}
