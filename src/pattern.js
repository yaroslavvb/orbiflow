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

import { I3, mul, apply, inv, det, mdot, mcross, unitPt, dist, neg, tangentToward, frameAt, frameToward, pointOn, ROT_PI, horo, ORIGIN } from './hyp.js';
import { describeIso } from './tc-group.js';
import { tilesNear, tilesAroundPoint, tileHere, TileSet, createIncrementalTiler, elementaryTiles } from './tree.js';
import { flag } from './flags.js';
import { sceneFlat, neighboursFlat, modelOf } from './flat.js';
import { sceneEuclid, collarsEuclid } from './euclidean.js';
import { sceneSphere, collarsSphere, clipHalfPlane } from './sphere.js';
import {
  OVERLAP, OWN, RMAX, ROUND, CUSP_DEEP, FUNNEL_DEEP, NECK_SHARE,
  ringCount, softenArr, cornerFrame, neckDepth, around, rims, pick,
} from './collars-h.js';

const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1], FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];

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
/**
 * The collar round the origin of a chart in which straight lines are geodesics (the Klein disc of the hyperbolic
 * plane, or the plane itself), given the other cone points there as { f, u: unit direction, d: distance }.
 * tanhOf maps a distance to the chart's radius (tanh, or the identity). Returns { ring, reach }.
 */
function collarIn(f, nbrs, tanhOf, big, overlap, own = OWN) {
  let ring = [], cell = [];
  for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; ring.push([big * Math.cos(t), big * Math.sin(t)]); cell.push([big * Math.cos(t), big * Math.sin(t)]); }
  for (const q of nbrs) {
    cell = clipHalfPlane(cell, q.u[0], q.u[1], tanhOf(q.d / 2), 0);
    ring = clipHalfPlane(ring, q.u[0], q.u[1], tanhOf(((q.f === f ? Math.min(own, overlap) : overlap) * q.d) / 2), 0);
    if (ring.length < 3 || cell.length < 3) break;
  }
  let reach = 0;
  for (const v of cell) reach = Math.max(reach, Math.hypot(v[0], v[1]));
  return { ring, reach };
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
    const c = m.pts[f], nbrs = neighboursFlat(st, f, 3 * Math.max(m.L, m.h * 2)).map((q) => ({ f: q.f, u: [(q.p[0] - c[0]) / q.d, (q.p[1] - c[1]) / q.d], d: q.d })).sort((a, b) => a.d - b.d);
    const got = collarIn(f, nbrs, (x) => x, 50, overlap, opts.own);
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
function spreadOf(p, X) {
  let n0 = p[1] * X[2] - p[2] * X[1], n1 = p[2] * X[0] - p[0] * X[2], n2 = -(p[0] * X[1] - p[1] * X[0]);
  const nn = n0 * n0 + n1 * n1 - n2 * n2;
  if (!(nn > 0)) return 0;
  const w = Math.sqrt(1 + (n2 * n2) / nn);
  return X[2] / (2 * w * (1 + w));
}
/** The point half a unit to the left of a frame, where its band lies (in the frame's own coordinates). */
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

export const protoStats = {
  name: 'incremental',
  frames: 0,
  reusedTiles: 0,
  addedTiles: 0,
  evictedTiles: 0,
  fullRebuilds: 0,
  lastRebuildWhy: '',           // (what made the last walk inside a frame necessary: tree.js)
  aheadSwaps: 0,                // (how often a set of tiles made ahead took the place of a walk inside a frame: tree.js, makeAhead)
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

function getSceneMeta(geo, st) {
  if (geo._sceneMeta) return geo._sceneMeta;
  const meta = new Array(st.pants.length);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  for (let y = 0; y < st.pants.length; y++) {
    const H = geo.hex[y], pp = st.pants[y], top = !!pp[1].twin, collar = top || allMirSeams || pp.some((e) => e.k !== undefined);
    let collarSegs = null, collarVerts = null;
    if (collar) {
      const E2 = H.end[2], nv = H.verts.length;
      const far = top ? (E2.kind === 'cone' ? E2.P : E2.kind === 'cusp' ? apply(mul(E2.K, horo(0.25)), ORIGIN) : apply(E2.K, [Math.sinh(E2.len / 4), 0, Math.cosh(E2.len / 4)])) : null;
      const rawSegs = [];
      const verts = [];
      const addVert = (pt) => {
        for (let vi = 0; vi < verts.length; vi++) if (verts[vi] === pt) return vi;
        verts.push(pt);
        return verts.length - 1;
      };
      if (top) {
        if (dist(ORIGIN, far) > 1e-9) {
          rawSegs.push({ a: ORIGIN, b: far, ai: addVert(ORIGIN), bi: addVert(far), Xa: null, Xb: E2 && E2.kind === 'cusp' ? E2.X : null, aExt: null, bExt: null });
        }
      } else if (st.mirrorDouble === 'half-funnel') {
        for (let si = 0; si < H.sides.length; si++) {
          const sd = H.sides[si];
          if (sd.seam === undefined) continue;
          const a = H.verts[sd.from], b = H.verts[(sd.from + 1) % nv];
          if (!(dist(a, b) > 1e-9)) continue;
          const eA = (sd.seam + 1) % 3, eB = (sd.seam + 2) % 3;
          const Ea = H.end[eA], Eb = H.end[eB];
          const openA = pp[eA].c !== undefined && !!st.cuts[pp[eA].c].open;
          const openB = pp[eB].c !== undefined && !!st.cuts[pp[eB].c].open;
          const aExt = openA ? pointOn(frameAt(a, neg(tangentToward(a, b))), FAR) : null;
          const bExt = openB ? pointOn(frameAt(b, neg(tangentToward(b, a))), FAR) : null;
          rawSegs.push({ a, b, ai: addVert(a), bi: addVert(b), Xa: Ea && Ea.kind === 'cusp' ? Ea.X : null, Xb: Eb && Eb.kind === 'cusp' ? Eb.X : null, aExt, bExt });
        }
      } else {
        for (let si = 0; si < H.sides.length; si++) {
          const sd = H.sides[si];
          if (sd.seam === undefined) continue;
          const a = H.verts[sd.from], b = H.verts[(sd.from + 1) % nv];
          if (!(dist(a, b) > 1e-9)) continue;
          const Ea = H.end[(sd.seam + 1) % 3], Eb = H.end[(sd.seam + 2) % 3];
          rawSegs.push({ a, b, ai: addVert(a), bi: addVert(b), Xa: Ea && Ea.kind === 'cusp' ? Ea.X : null, Xb: Eb && Eb.kind === 'cusp' ? Eb.X : null, aExt: null, bExt: null });
        }
      }
      if (rawSegs.length) { collarSegs = rawSegs; collarVerts = verts; }
    }
    const activeEnds = [];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
      if (e.twin && !twinCone && !twinBorder) continue;
      const end = H.end[i], refl = H.refl[(i + 1) % 3];
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const isArcCut = !!(cut && cut.arc !== undefined);
      const isTr = !!(cut && cut.o !== undefined);
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      const isRow = e.s !== undefined;
      const isEdge = !isRow && e.c !== undefined && edgeOk && (isMir || cut.crown !== undefined || isCr);
      const isOpen = !!(cut && cut.open);
      const isVis = !!(cut && !cut.open && cut.vis);
      const isHalfFunnelOpen = isEdge && st.mirrorDouble === 'half-funnel' && isOpen;

      let cornerT0 = null, cornerT1 = null, cornerP0 = null, cornerP1 = null;
      let cuspCornerF0 = null, cuspCornerF1 = null, cuspCornerP0 = null, cuspCornerP1 = null;
      const isCorner = e.k !== undefined;
      const isCornerCusp = isCorner && end.kind === 'cusp';
      if (isCorner) {
        if (isCornerCusp) {
          cuspCornerF0 = top ? mul(end.K, horo(0.25)) : end.K;
          cuspCornerF1 = top ? mul(refl, cuspCornerF0) : cuspCornerF0;
          cuspCornerP0 = [cuspCornerF0[2], cuspCornerF0[5], cuspCornerF0[8]];
          cuspCornerP1 = [cuspCornerF1[2], cuspCornerF1[5], cuspCornerF1[8]];
        } else {
          const P = end.P;
          if (top) {
            cornerT0 = frameToward(P, ORIGIN);
          } else {
            const idx = H.verts.indexOf(P);
            let q = P;
            for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
            cornerT0 = dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
          }
          cornerT1 = top ? mul(refl, cornerT0) : cornerT0;
          cornerP0 = [cornerT0[2], cornerT0[5], cornerT0[8]];
          cornerP1 = [cornerT1[2], cornerT1[5], cornerT1[8]];
        }
      }

      // Precompute parity-folded K / P / X / beside so par === 1 needs only ONE matrix multiply instead of TWO
      let K0 = null, K1 = null, Kp0 = null, Kp1 = null;
      let edgeBeside0 = null, edgeBeside1 = null, edgeFlip = 0, hfPr = null;
      if (!isCorner && (isRow || isEdge || (!twinCone && e.f !== undefined && end.kind === 'cusp'))) {
        // Use the reflected origin of the first cuff. The twin's own frame
        // starts half a cuff away, so the nearer copy could move the source.
        K0 = twinBorder ? mul(FLIP_X, H.end[0].K) : end.K;
        K1 = mul(refl, K0);
        Kp0 = [K0[2], K0[5], K0[8]];
        Kp1 = [K1[2], K1[5], K1[8]];
        if (isEdge) {
          edgeBeside0 = apply(K0, BESIDE);
          edgeBeside1 = apply(K1, BESIDE);
          edgeFlip = det(K0) < 0 ? 1 : 0;
          if (isHalfFunnelOpen) {
            const qh = 0.25 * (end.len || 2.4);
            hfPr = apply(end.K, [Math.sinh(qh), 0, Math.cosh(qh)]);
          }
        }
      }

      let P0 = null, P1 = null, X0 = null, X1 = null, twinT0 = null, twinT1 = null, twinK0 = null, twinK1 = null, twinKp0 = null, twinKp1 = null;
      let twinIsCusp = false;
      if (twinCone) {
        const E0 = H.end[0];
        twinIsCusp = E0.kind === 'cusp';
        twinT0 = FLIP_X;
        twinT1 = mul(refl, FLIP_X);
        if (twinIsCusp) {
          twinK0 = mul(twinT0, E0.K);
          twinK1 = mul(twinT1, E0.K);
          twinKp0 = [twinK0[2], twinK0[5], twinK0[8]];
          twinKp1 = [twinK1[2], twinK1[5], twinK1[8]];
          X0 = apply(twinT0, E0.X);
          X1 = apply(twinT1, E0.X);
        } else {
          P0 = apply(twinT0, E0.P);
          P1 = apply(twinT1, E0.P);
        }
      } else if (!isCorner && e.f !== undefined) {
        if (end.kind === 'cusp') {
          X0 = end.X;
          X1 = apply(refl, end.X);
        } else {
          P0 = end.P;
          P1 = apply(refl, end.P);
        }
      }

      // Main classification for phase 3 (mutually exclusive)
      // 0: none, 1: twinCusp, 2: twinCone, 3: cusp, 4: cone, 5: funnel, 6: line
      let kind3 = 0;
      if (!isCorner) {
        if (twinCone) kind3 = twinIsCusp ? 1 : 2;
        else if (e.f !== undefined) kind3 = end.kind === 'cusp' ? 3 : 4;
        else if (isOpen) kind3 = 5;
        else if (isVis) kind3 = 6;
      }

      const baseOrient = (kind3 === 6 && K0 && end && end.n)
        ? (mdot([K0[0], K0[3], K0[6]], mcross(end.n, Kp0)) >= 0 ? 1 : -1)
        : 1;

      const endObj = {
        e,
        f: e.f,
        k: e.k,
        c: e.c,
        cNum: e.c !== undefined ? Number(e.c) : 0,
        cInt: e.c !== undefined ? (Number(e.c) | 0) : 0,
        s: e.s,
        refl,
        end,
        isCorner,
        isCornerCusp,
        cornerT0, cornerT1, cornerP0, cornerP1,
        cuspCornerF0, cuspCornerF1, cuspCornerP0, cuspCornerP1,
        cornerX: isCornerCusp ? end.X : null,
        halfLenLim: cut ? cut.len / 2 + 0.6 : 0,
        isRow,
        isEdge,
        isHalfFunnelOpen,
        edgeBeside0, edgeBeside1, edgeFlip, hfPr,
        isMirror: isMir,
        isCross: isCr,
        isArc: isArcCut,
        isTrans: isTr,
        baseOrient,
        K0, K1, Kp0, Kp1,
        P0, P1, X0, X1,
        twinT0, twinT1, twinK0, twinK1, twinKp0, twinKp1,
        n: (kind3 === 5 || kind3 === 6) ? end.n : null,
        kind3,
      };
      activeEnds.push(endObj);
      if (isTr && e.s === 0 && geo.glueOf) {
        const G = geo.glueOf[y + ':' + i];
        const gd = G ? describeIso('H', G) : null;
        if (gd && gd.axis && (gd.type === 'slide' || gd.type === 'glide')) {
          const ax = gd.axis;
          const q = unitPt([ax[2] * ax[0], ax[2] * ax[1], 1 + ax[2] * ax[2]]);
          const loopOrient = mdot(apply(G, q), mcross(ax, q)) >= 0 ? 1 : -1;
          activeEnds.push({
            e, f: undefined, k: undefined, c: undefined, cNum: Number(e.c) + 10000, cInt: (Number(e.c) | 0) + 10000, s: undefined,
            isCorner: false, isRow: false, isEdge: false, isHalfFunnelOpen: false,
            isMirror: false, isCross: false, isArc: false, isTrans: true, isLoop: true,
            baseOrient: loopOrient, n: ax, kind3: 6,
          });
        }
      }
    }
    let lineEnds = null;
    for (let i = 0; i < activeEnds.length; i++) {
      const k3 = activeEnds[i].kind3;
      if (k3 === 5 || k3 === 6) {
        if (!lineEnds) lineEnds = [activeEnds[i]];
        else lineEnds.push(activeEnds[i]);
      }
    }
    meta[y] = { top, collar, collarSegs, collarVerts, activeEnds, lineEnds };
  }
  geo._sceneMeta = meta;
  return meta;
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
function tileLine(em, Ma, par, flip, n) {
  const line = { c: em.c, orient: flip * (em.baseOrient || 1), n };
  if (em.isMirror) line.mirror = true;
  if (em.isCross || em.isArc) {
    const p = par === 0 ? em.Kp0 || em.end.a
      : em.Kp1 || (em.refl && em.end.a ? apply3(em.refl, em.end.a) : em.end.a);
    if (p) line.dashOrigin = apply3(Ma, p);
    if (em.isCross) line.cross = true;
    if (em.isArc) line.arc = true;
  }
  if (em.isTrans) line.trans = true;
  if (em.isLoop) line.loop = true;
  return line;
}

const _extVerts = new Array(8);
/** Extract all tile-local features in the tile's anchor frame (t.Ma), attached to t.feats. */
export function extractTileFeats(geo, st, t) {
  const meta = geo._sceneMeta || getSceneMeta(geo, st);
  const m = meta[t.y], Ma = t.Ma || t.M, par = t.par;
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
      if (em.isCornerCusp) {
        const F = mul9(Ma, par === 0 ? em.cuspCornerF0 : em.cuspCornerF1);
        const ci = { k: em.k, T: F, p: [F[2], F[5], F[8]], ideal: true };
        if (corners) corners.push(ci); else corners = [ci];
        const ti = { k: em.k, X: apply3(Ma, em.cornerX) };
        if (tips) tips.push(ti); else tips = [ti];
      } else {
        const T = mul9(Ma, par === 0 ? em.cornerT0 : em.cornerT1);
        const ci = { k: em.k, T, p: [T[2], T[5], T[8]], ideal: false };
        if (corners) corners.push(ci); else corners = [ci];
      }
      continue;
    }
    if (em.isRow) {
      const F = mul9(Ma, par === 0 ? em.K0 : em.K1);
      const ri = { c: em.c, s: em.s, halfLenLim: em.halfLenLim, F, p: [F[2], F[5], F[8]] };
      if (rows) rows.push(ri); else rows = [ri];
    } else if (em.isEdge) {
      const F = mul9(Ma, par === 0 ? em.K0 : em.K1);
      const beside = apply3(Ma, par === 0 ? em.edgeBeside0 : em.edgeBeside1);
      const ei = { c: em.c, halfLenLim: em.halfLenLim, flip: em.edgeFlip, beside, F, p: [F[2], F[5], F[8]] };
      if (edges) edges.push(ei); else edges = [ei];
      if (em.isHalfFunnelOpen) {
        const Fr = mul9(Ma, em.K0);
        const pr = apply3(Ma, em.hfPr);
        const ri = { c: em.c, s: par ? 1 - em.edgeFlip : em.edgeFlip, halfLenLim: em.halfLenLim, F: Fr, p: pr };
        if (rows) rows.push(ri); else rows = [ri];
      }
    }
    const k3 = em.kind3;
    if (k3 === 4 || k3 === 2) {
      const T = k3 === 4
        ? (par === 0 ? (maCopy || (maCopy = Ma.slice(0, 9))) : mul9(Ma, em.refl))
        : mul9(Ma, par === 0 ? em.twinT0 : em.twinT1);
      const ci = { f: em.f, T, p: apply3(Ma, par === 0 ? em.P0 : em.P1) };
      if (cones) cones.push(ci); else cones = [ci];
    } else if (k3 === 3 || k3 === 1) {
      const F = mul9(Ma, par === 0 ? (k3 === 3 ? em.K0 : em.twinK0) : (k3 === 3 ? em.K1 : em.twinK1));
      const cui = { f: em.f, F, p: [F[2], F[5], F[8]] };
      if (cusps) cusps.push(cui); else cusps = [cui];
      const idi = { f: em.f, X: apply3(Ma, par === 0 ? em.X0 : em.X1) };
      if (ideal) ideal.push(idi); else ideal = [idi];
    } else if (k3 === 6) {
      const maFlip = det(Ma) < 0 ? -1 : 1;
      const li = tileLine(em, Ma, par, maFlip, apply3(Ma, em.n));
      if (lines) lines.push(li); else lines = [li];
    } else if (k3 === 5) {
      const maFlip = det(Ma) < 0 ? -1 : 1;
      const fi = { c: em.c, orient: maFlip, n: apply3(Ma, em.n) };
      if (funnels) funnels.push(fi); else funnels = [fi];
    }
  }
  return { segs, corners, tips, rows, edges, cusps, ideal, cones, funnels, lines };
}

// How the tiler's walk ahead is run (tree.js, makeAhead): after the frame that asked for it has been handed to the
// browser. In a page a timer does that; page.js gives its own clock instead (setSceneDefer), which also knows when the
// frame's work has been measured. Outside a browser nothing runs it, and the tiles are walked inside the frame.
let sceneDefer = typeof window !== 'undefined' && typeof setTimeout === 'function' ? (fn) => { setTimeout(fn, 0); } : null;
const defaultWarmTile = (geo, t) => { if (!t.feats) t.feats = extractTileFeats(geo, geo.st, t); };
const TILER_OPTS = { needM: false, defer: sceneDefer, warm: defaultWarmTile, uhpFrustum: null };
/** Say how work that may wait until a frame is over is to be run: fn => (run fn later), or null for never (the tiles are then walked inside a frame). */
export function setSceneDefer(fn) { sceneDefer = fn || null; TILER_OPTS.defer = sceneDefer; }

let _uhpViewport = null;
// The band's window (chart.js; tree.js, bandWindow) is cut out by the half-plane's tests with other numbers in them: `den`
// is the place's own height z, and what may not pass the bound is its distance from the band's line, the second of its
// three numbers. While a scene of the band is listed _bandRow is the row that gives that number in the kept features'
// coordinates, [0, 1, 0] where they are the picture's own; null otherwise.
let _bandRow = null;
const OWN_ROW = [0, 1, 0];
const _tilesGeoMap = new WeakMap();
/**
 * Sync the current Upper Half-Plane viewport geometry from disc.js so scene() can prune tiles and features
 * tightly to the visible screen rectangle without changing scene()'s external signature.
 */
export function setUhpViewport(vp) {
  _uhpViewport = vp && vp.S > 0 && vp.W > 0 && vp.H > 0 ? vp : null;
}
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
    s.seenC.clear(); s.seenI.clear(); s.seenJ.clear();
    s.seenL.clear(); s.seenF.clear();
    return s;
  }
  return {
    seenP: new TileSet(512), seenR: new TileSet(256), seenK: new TileSet(128), seenE: new TileSet(128),
    seenC: new TileSet(128), seenI: new TileSet(128), seenJ: new TileSet(128),
    seenL: new NormKeySet(64), seenF: new NormKeySet(64),
    v3: new Float64Array(3), hm: new Float64Array(3),
  };
}

function horoMarkInto(out, X) {
  const x0 = X[0], x1 = X[1], x2 = X[2] + 1;
  const q = x2 * x2 - x0 * x0 - x1 * x1;
  const k = (x2 < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  out[0] = x0 * k; out[1] = x1 * k; out[2] = x2 * k;
  return out;
}

function createAnchorFeatureCache() {
  return {
    geo: null,
    epoch: 0,
    lastR: NaN,
    needsCompact: false,
    evictedSinceCompact: 0,
    hasSegs: false,
    seenP: new TileSet(512), seenR: new TileSet(256), seenK: new TileSet(128), seenE: new TileSet(128),
    seenC: new TileSet(256), seenI: new TileSet(128), seenJ: new TileSet(128), seenS: new TileSet(512),
    seenL: new NormKeySet(64), seenF: new NormKeySet(64),
    cones: [], cusps: [], ideal: [], corners: [], tips: [], rows: [], edges: [], funnels: [], lines: [], segs: [],
    hm: new Float64Array(3),
  };
}

function resetAnchorFeatureCache(fc, geo, R) {
  fc.geo = geo;
  fc.epoch = (fc.epoch + 1) | 0;
  if (fc.epoch <= 0) fc.epoch = 1;
  fc.lastR = R;
  fc.needsCompact = false;
  fc.evictedSinceCompact = 0;
  fc.hasSegs = false;
  fc.seenP.clear(); fc.seenR.clear(); fc.seenK.clear(); fc.seenE.clear();
  fc.seenC.clear(); fc.seenI.clear(); fc.seenJ.clear(); fc.seenS.clear();
  fc.seenL.clear(); fc.seenF.clear();
  fc.cones.length = 0; fc.cusps.length = 0; fc.ideal.length = 0;
  fc.corners.length = 0; fc.tips.length = 0; fc.rows.length = 0;
  fc.edges.length = 0; fc.funnels.length = 0; fc.lines.length = 0; fc.segs.length = 0;
}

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

function resetAnchorLineCache(lc, geo, R) {
  lc.geo = geo;
  lc.epoch = (lc.epoch + 1) | 0;
  if (lc.epoch <= 0) lc.epoch = 1;
  lc.lastR = R;
  lc.needsCompact = false;
  lc.evictedSinceCompact = 0;
  lc.seenL.clear();
  lc.seenF.clear();
  lc.lines.length = 0;
  lc.funnels.length = 0;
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

function tileInUhpFrustum(t, uTileCoreZ, uCos, uSin, uTileMaxDen, uXMin, uXMax, uTileSh) {
  let tcx, tcy, tcz;
  if (t.cz !== undefined) { tcx = t.cx; tcy = t.cy; tcz = t.cz; }
  else if (t.Mc) { tcx = t.Mc[2]; tcy = t.Mc[5]; tcz = t.Mc[8]; }
  if (tcz !== undefined && tcz > uTileCoreZ) {
    const rx = uCos * tcx - uSin * tcy;
    const den = tcz - (uSin * tcx + uCos * tcy);
    if (den > uTileMaxDen || rx < uXMin * den - uTileSh || rx > uXMax * den + uTileSh) return false;
  }
  return true;
}

function emitCachedFunnelsAndLines(srcFunnels, srcLines, funnels, lines, shmax, rvIsId, rv) {
  const rv0 = rv[0], rv1 = rv[1], rv2 = rv[2], rv3 = rv[3], rv4 = rv[4], rv5 = rv[5], rv6 = rv[6], rv7 = rv[7], rv8 = rv[8];
  for (let k = 0; k < srcFunnels.length; k++) {
    const fn = srcFunnels[k], na = fn.n;
    const n2 = rvIsId ? na[2] : (rv6 * na[0] + rv7 * na[1] + rv8 * na[2]);
    if (Math.abs(n2) > shmax) continue;
    funnels.push({ c: fn.c, orient: fn.orient || 1, n: rvIsId ? na : [rv0 * na[0] + rv1 * na[1] + rv2 * na[2], rv3 * na[0] + rv4 * na[1] + rv5 * na[2], n2] });
  }
  for (let k = 0; k < srcLines.length; k++) {
    const ln = srcLines[k], na = ln.n;
    const n2 = rvIsId ? na[2] : (rv6 * na[0] + rv7 * na[1] + rv8 * na[2]);
    if (Math.abs(n2) > shmax) continue;
    const entry = { c: ln.c, orient: ln.orient || 1, n: rvIsId ? na : [rv0 * na[0] + rv1 * na[1] + rv2 * na[2], rv3 * na[0] + rv4 * na[1] + rv5 * na[2], n2] };
    if (ln.dashOrigin) entry.dashOrigin = rvIsId ? ln.dashOrigin : apply3(rv, ln.dashOrigin);
    if (ln.mirror) entry.mirror = true;
    if (ln.cross) entry.cross = true;
    if (ln.arc) entry.arc = true;
    if (ln.trans) entry.trans = true;
    if (ln.loop) entry.loop = true;
    lines.push(entry);
  }
}

function ingestTileLinesIntoCache(lc, meta, t) {
  const tf = t.feats;
  if (tf) { ingestCachedLinesAndFunnels(lc, tf); return; }
  const lEnds = meta[t.y].lineEnds;
  if (!lEnds) return;
  const Ma = t.Ma || t.M;
  const maFlip = det(Ma) < 0 ? -1 : 1;
  const m0 = Ma[0], m1 = Ma[1], m2 = Ma[2], m3 = Ma[3], m4 = Ma[4], m5 = Ma[5], m6 = Ma[6], m7 = Ma[7], m8 = Ma[8];
  const seenL = lc.seenL, seenF = lc.seenF, outL = lc.lines, outF = lc.funnels;
  for (let i = 0; i < lEnds.length; i++) {
    const em = lEnds[i], na = em.n;
    const n0 = m0 * na[0] + m1 * na[1] + m2 * na[2];
    const n1 = m3 * na[0] + m4 * na[1] + m5 * na[2];
    const n2 = m6 * na[0] + m7 * na[1] + m8 * na[2];
    if (em.kind3 === 6) {
      if (addCanonicalLine(seenL, em.cInt, n0, n1, n2)) {
        outL.push(tileLine(em, Ma, t.par, maFlip, [n0, n1, n2]));
      }
    } else if (addFunnelNorm(seenF, em.cInt, n0, n1, n2)) {
      outF.push({ c: em.c, orient: maFlip, n: [n0, n1, n2] });
    }
  }
}

function ingestTileIntoCache(fc, tf) {
  if (tf.segs) {
    fc.hasSegs = true;
    const arr = tf.segs, out = fc.segs, seen = fc.seenS;
    for (let k = 0; k < arr.length; k++) {
      const sg = arr[k], a = sg.a, b = sg.b;
      if (!sg.Xa && !sg.Xb && !sg.aExt && !sg.bExt) {
        const sx = a[0] + b[0], sy = a[1] + b[1], sz = a[2] + b[2];
        const q = sz * sz - sx * sx - sy * sy;
        const inv = q > 1e-18 ? 1 / Math.sqrt(q) : 1;
        if (!seen.addXYZ(0, 0, sx * inv, sy * inv, sz * inv)) continue;
      }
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
  addXYZList(tf.cusps, fc.cusps, fc.seenC, 'f', null, 'p');
  addHoroList(tf.ideal, fc.ideal, fc.seenI, 'f');
  addXYZList(tf.corners, fc.corners, fc.seenK, 'k', null, 'p');
  addHoroList(tf.tips, fc.tips, fc.seenJ, 'k');
  addXYZList(tf.rows, fc.rows, fc.seenR, 'c', 's', 'p');
  addXYZList(tf.edges, fc.edges, fc.seenE, 'c', 'flip', 'beside');
  ingestCachedLinesAndFunnels(fc, tf);
}

function uhpOk(px, py, pz, uCos, uSin, uXMin, uXMax, uMinDen, maxDen, sh) {
  const rx = uCos * px - uSin * py, den = _bandRow ? pz : pz - (uSin * px + uCos * py);
  if (_bandRow) return Math.abs(py) <= maxDen && rx >= uXMin * den - sh && rx <= uXMax * den + sh;
  return den <= maxDen && den >= uMinDen && rx >= uXMin * den - sh && rx <= uXMax * den + sh;
}

function idealOk(ix, iy, iz, uCos, uSin, uXMin, uXMax, idealMaxDen) {
  if (_bandRow) return Math.abs(iy) <= idealMaxDen && ix >= uXMin * iz && ix <= uXMax * iz;
  const rx = uCos * ix - uSin * iy, den = iz - (uSin * ix + uCos * iy);
  return !(den > 1e-6 * iz && (den > idealMaxDen || rx < uXMin * den || rx > uXMax * den));
}

function cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, maxDen, sh) {
  const den = ud0 * a0 + ud1 * a1 + ud2 * a2;
  if (_bandRow ? Math.abs(_bandRow[0] * a0 + _bandRow[1] * a1 + _bandRow[2] * a2) > maxDen : den > maxDen || den < uMinDen) return false;
  const rx = ur0 * a0 + ur1 * a1 + ur2 * a2;
  return rx >= uXMin * den - sh && rx <= uXMax * den + sh;
}

function emitCachedIdeal(
  src, out, keyName, hasIdealCull, ud0, ud1, ud2, ur0, ur1, ur2,
  uXMin, uXMax, idealMaxDen, rvIsId, rv0, rv1, rv2, rv3, rv4, rv5, rv6, rv7, rv8,
) {
  for (let k = 0; k < src.length; k++) {
    const it = src[k], xa = it.X, a0 = xa[0], a1 = xa[1], a2 = xa[2];
    const iz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
    if (hasIdealCull) {
      const den = ud0 * a0 + ud1 * a1 + ud2 * a2;
      if (den > 1e-6 * iz) {
        if ((_bandRow ? Math.abs(_bandRow[0] * a0 + _bandRow[1] * a1 + _bandRow[2] * a2) : den) > idealMaxDen) continue;
        const rx = ur0 * a0 + ur1 * a1 + ur2 * a2;
        if (rx < uXMin * den || rx > uXMax * den) continue;
      }
    }
    const X = rvIsId ? xa : [rv0 * a0 + rv1 * a1 + rv2 * a2, rv3 * a0 + rv4 * a1 + rv5 * a2, iz];
    out.push(keyName === 'f' ? { f: it.f, X } : { k: it.k, X });
  }
}

function pushCollarSeg(segs, A, Bp, Ae, Be, sgXa, sgXb, M) {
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

function emitDirectIdeal(out, seen, key, idField, Xv, m0, m1, m2, m3, m4, m5, m6, m7, m8,
  hasIdealCull, uCos, uSin, uXMin, uXMax, idealMaxDen, v3, hm) {
  const ix = m0 * Xv[0] + m1 * Xv[1] + m2 * Xv[2];
  const iy = m3 * Xv[0] + m4 * Xv[1] + m5 * Xv[2];
  const iz = m6 * Xv[0] + m7 * Xv[1] + m8 * Xv[2];
  if (hasIdealCull && !idealOk(ix, iy, iz, uCos, uSin, uXMin, uXMax, idealMaxDen)) return;
  v3[0] = ix; v3[1] = iy; v3[2] = iz;
  horoMarkInto(hm, v3);
  if (seen.add(key, 0, hm)) out.push(idField === 'f' ? { f: key, X: [ix, iy, iz] } : { k: key, X: [ix, iy, iz] });
}

function sceneOnlyLinesH(
  kept, geo, st, tiles, R, tilerReset, useCache, shmax,
  rv, rvIsId,
  hasUhp, tileFrustum, uTileCoreZ, uCos, uSin, uTileMaxDen, uXMin, uXMax, uTileSh,
  lines, funnels,
) {
  const meta = geo._sceneMeta || getSceneMeta(geo, st);
  if (!useCache) {
    const sc = acquireSceneScratch();
    const { seenL, seenF } = sc;
    try {
      for (let ti = 0; ti < tiles.length; ti++) {
        const t = tiles[ti];
        const lEnds = meta[t.y].lineEnds;
        if (!lEnds) continue;
        if (hasUhp && !tileFrustum && !tileInUhpFrustum(t, uTileCoreZ, uCos, uSin, uTileMaxDen, uXMin, uXMax, uTileSh)) continue;
        const Ma = t.Ma || t.M;
        const maFlip = det(Ma) < 0 ? -1 : 1;
        const m0 = Ma[0], m1 = Ma[1], m2 = Ma[2], m3 = Ma[3], m4 = Ma[4], m5 = Ma[5], m6 = Ma[6], m7 = Ma[7], m8 = Ma[8];
        for (let i = 0; i < lEnds.length; i++) {
          const em = lEnds[i], na = em.n;
          const n2 = m6 * na[0] + m7 * na[1] + m8 * na[2];
          if (Math.abs(n2) > shmax) continue;
          const n0 = m0 * na[0] + m1 * na[1] + m2 * na[2];
          const n1 = m3 * na[0] + m4 * na[1] + m5 * na[2];
          if (em.kind3 === 6) {
            const sgn = addCanonicalLine(seenL, em.cInt, n0, n1, n2);
            if (!sgn) continue;
            lines.push(tileLine(em, Ma, t.par, sgn * maFlip, [sgn * n0, sgn * n1, sgn * n2]));
          } else if (addFunnelNorm(seenF, em.cInt, n0, n1, n2)) {
            funnels.push({ c: em.c, orient: maFlip, n: [n0, n1, n2] });
          }
        }
      }
    } finally {
      _scenePool.push(sc);
    }
    return;
  }
  let lc = kept._lineCache;
  if (!lc) lc = kept._lineCache = createAnchorLineCache();
  const evictLimit = Math.max(256, tiles.length * 2);
  if (tilerReset || lc.geo !== geo || lc.needsCompact || R < lc.lastR || (lc.evictedSinceCompact >= evictLimit)) {
    resetAnchorLineCache(lc, geo, R);
  } else {
    lc.lastR = R;
  }
  const lineEpoch = lc.epoch;
  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti];
    if (t._lineEpoch === lineEpoch) continue;
    t._lineEpoch = lineEpoch;
    if (!t.Ma) t.Ma = t.M;
    ingestTileLinesIntoCache(lc, meta, t);
  }
  emitCachedFunnelsAndLines(lc.funnels, lc.lines, funnels, lines, shmax, rvIsId, rv);
  if (lc.evictedSinceCompact >= Math.max(128, tiles.length >> 1) && lc.lines.length + lc.funnels.length > 2.2 * (lines.length + funnels.length) + 512) {
    lc.needsCompact = true;
  }
}

export function scene(model, R, opts = null) {
  const onlyLines = !!(opts && opts.onlyLines);
  if (model.kind === 'B') {
    return { kind: 'B', cones: [], rows: [], lines: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], rims: [] };
  }
  if (model.kind === 'S') {
    if (!opts || opts.cache !== false) protoStats.frames++;
    const r = sceneSphere(model.st);
    return onlyLines ? { ...r, cones: [], rows: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [] } : r;
  }
  if (model.kind === 'E') {
    if (!opts || opts.cache !== false) protoStats.frames++;
    const r = model.euclid ? sceneEuclid(model.st, R, opts) : { ...sceneFlat(model.st, R, opts), rows: [], corners: [], segs: [], cusps: [], ideal: [], tips: [] };
    return onlyLines ? { kind: 'E', cones: [], rows: [], lines: r.lines || [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], funnels: [] } : r;
  }
  if (model.st.elementary) {
    if (!opts || opts.cache !== false) protoStats.frames++;
    const st = model.st, geo = model.geo, elem = st.elementary, L = st.cuts[1].len, V = st.view;
    const nWaist = apply(V, [0, 1, 0]), nOpp = neg(nWaist);
    const tiles = elementaryTiles(geo, R);
    const lines = [elem === 'f*' ? { c: 1, n: nWaist, mirror: true } : elem === 'fx' ? { c: 1, n: nWaist, cross: true, orient: 1 } : { c: 1, n: nWaist, trans: true, orient: 1 }];
    const funnels = elem === 'ff'
      ? [{ c: 1, s: 0, orient: 1, n: nOpp }, { c: 1, s: 1, orient: 1, n: nWaist }]
      : [{ c: 1, orient: 1, n: nOpp }, { c: 1, orient: 1, n: nWaist }];
    if (onlyLines) {
      return { kind: 'H', cones: [], rows: [], lines, corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], tiles, funnels, rungs: [] };
    }
    const rows = [], edges = [], rungs = [];
    const rungH = Math.min(0.45, Math.max(0.18, 0.18 * L)), chH = Math.cosh(rungH), shH = Math.sinh(rungH);
    const seenK = new Set();
    for (const t of tiles) {
      const F = t.M, p = [F[2], F[5], F[8]];
      if (elem === 'ff') {
        const Fdn = mul(F, ROT_PI);
        edges.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
        rows.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
      } else {
        edges.push({ c: 1, F, p });
        rows.push({ c: 1, s: 0, F, p });
      }
      if (!seenK.has(t.k)) {
        seenK.add(t.k);
        rungs.push({ k: t.k, a: apply(F, [0, -shH, chH]), b: apply(F, [0, shH, chH]) });
      }
    }
    return { kind: 'H', cones: [], rows, lines, corners: [], segs: [], edges, cusps: [], ideal: [], tips: [], tiles, funnels, rungs };
  }
  const dirCull = opts && opts.dirCull ? opts.dirCull : null;
  const rEff = dirCull ? dirCull.rFront : R;
  const { st, geo } = model, zmax = dirCull ? dirCull.zFront : Math.cosh(R);
  let zLut = null, shLut = null;
  const dcUx = dirCull ? dirCull.ux : 0, dcUy = dirCull ? dirCull.uy : 0, dcStats = dirCull ? dirCull.stats : null;
  if (dirCull && rEff > dirCull.rBack + 1e-6) {
    zLut = dirCull.zLut;
    shLut = dirCull.shLut;
    if (!zLut) {
      const rSpan = rEff - dirCull.rBack;
      zLut = new Float64Array(33);
      shLut = new Float64Array(33);
      for (let i = 0; i <= 32; i++) {
        const rr = rEff - (rSpan * i) / 32;
        zLut[i] = Math.cosh(rr);
        shLut[i] = Math.sinh(rr);
      }
      dirCull.zLut = zLut;
      dirCull.shLut = shLut;
    }
  }
  const uhpCull = opts && opts.uhpCull ? opts.uhpCull : null;
  const uhpViewportOpt = opts && opts.uhpViewport ? opts.uhpViewport : null;
  const scaleCullOpt = opts && opts.scaleCull && opts.scaleCull.Rpx > 0 ? opts.scaleCull : null;
  const skipSegs = !!(opts && opts.skipSegs);
  const pruneOn = !!flag('uhp.frustumPrune');
  let hasUhp = false;
  let uCos = 0, uSin = 0;
  let uXMin = -Infinity, uXMax = Infinity;
  let uMaxDen = Infinity, uMinDen = 0, uFeatSh = 0;
  let uTileMaxDen = Infinity, uTileSh = 0;
  let uSegMaxDen = Infinity, uSegSh = 0;
  let uCoreZ = 0, uTileCoreZ = 0;
  let idealMaxDen = Infinity;
  let coneMaxDen = null, coneSh = null, cuspMaxDen = null, cuspSh = null;
  let tileFrustum = null;
  let maxHexR = geo._maxHexR;
  if ((uhpCull || (pruneOn && uhpViewportOpt) || scaleCullOpt) && maxHexR === undefined) {
    maxHexR = 0;
    for (let y = 0; y < geo.hc.length; y++) {
      if (geo.hc[y].radius > maxHexR) maxHexR = geo.hc[y].radius;
    }
    geo._maxHexR = maxHexR;
  }
  if (uhpCull || (pruneOn && uhpViewportOpt)) {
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
      tileFrustum = { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uTileMaxDen, sh: uTileSh, coreZ: uTileCoreZ };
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
          const kFeat = 9.0, kTile = 8.0, featPad = 0.14;
          uMaxDen = Math.min(uhpCull.maxDen, (S / kFeat) * Math.exp(featPad));
          uFeatSh = Math.sinh(featPad);
          const tileSlackR = maxHexR + 0.14;
          uTileMaxDen = (S / kTile) * Math.exp(tileSlackR);
          uTileSh = Math.sinh(tileSlackR);
        } else if (ciValid) {
          const kMin = ci.is2D ? 0.90 : 1.01;
          const featPad = 0.04;
          const baseFeatR = ci.maxR;
          uMaxDen = (S / kMin) * Math.exp(baseFeatR + featPad);
          uFeatSh = Math.sinh(baseFeatR + featPad);
          if (ci.coneR && ci.coneR.length) {
            coneMaxDen = new Float64Array(ci.coneR.length);
            coneSh = new Float64Array(ci.coneR.length);
            for (let fi = 0; fi < ci.coneR.length; fi++) {
              const r = ci.coneR[fi] + featPad;
              coneMaxDen[fi] = (S / kMin) * Math.exp(r);
              coneSh[fi] = Math.sinh(r);
            }
          }
          if (ci.originR && ci.originR.length) {
            cuspMaxDen = new Float64Array(ci.originR.length);
            cuspSh = new Float64Array(ci.originR.length);
            for (let fi = 0; fi < ci.originR.length; fi++) {
              const r = ci.originR[fi] + featPad;
              cuspMaxDen[fi] = (S / kMin) * Math.exp(r);
              cuspSh[fi] = Math.sinh(r);
            }
          }
          const tileSlackR = maxHexR + baseFeatR + 0.08;
          uTileMaxDen = (S / kMin) * Math.exp(tileSlackR);
          uTileSh = Math.sinh(tileSlackR);
        } else {
          // (the reach the page asked by, page-scene.js: the farthest band's, or 1.6 for a print without bands. It ended at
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
        const segSlackR = maxHexR + 0.10;
        uSegMaxDen = uhpCull.marksOnly
          ? Math.min(uTileMaxDen, (S / 7.5) * Math.exp(segSlackR))
          : Math.min(uTileMaxDen, (S / 0.45) * Math.exp(segSlackR));
        uSegSh = Math.sinh(segSlackR);
        if (uhpCull.band) {
          // (the same reaches, as the band counts them: along its line by the tanh of how far the picture goes, and every
          // slack less by its cosh)
          const alongHalf = vp.xHalf > 0 ? vp.xHalf : Math.max(vp.cx, vp.W - vp.cx) / S;
          const X = alongHalf + padPx / S, T = Math.tanh(X), ch = Math.cosh(X);
          uXMin = -T; uXMax = T;
          tileFrustum = { band: true, xHalf: X, slack: Math.asinh(uTileSh), maxDen: uTileMaxDen, coreZ: uTileCoreZ };
          uFeatSh /= ch; uTileSh /= ch; uSegSh /= ch;
          if (coneSh) for (let i = 0; i < coneSh.length; i++) coneSh[i] /= ch;
          if (cuspSh) for (let i = 0; i < cuspSh.length; i++) cuspSh[i] /= ch;
        } else tileFrustum = { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uTileMaxDen, sh: uTileSh, coreZ: uTileCoreZ };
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
          tileFrustum = { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uTileMaxDen, sh: uTileSh, coreZ: uTileCoreZ };
        }
      }
    }
  }
  const hasIdealCull = hasUhp && Number.isFinite(idealMaxDen);
  const inBand = hasUhp && !!uhpCull && !!uhpCull.band;
  _bandRow = inBand ? OWN_ROW : null;
  // Conformal disc scale pruning (`k = Rpx / (1 + pz)`): skips sub-pixel tiles/edges/cones in Disc/Klein fallbacks.
  const hasScaleCull = !hasUhp && !!scaleCullOpt;
  let rWalk = R, zFeatMax = zmax, zSegMax = zmax, rFeatEff = rEff, rSegEff = rEff, tileScaleZMax = Infinity;
  if (hasScaleCull) {
    const scRpx = scaleCullOpt.Rpx;
    const scKMin = scaleCullOpt.kMin > 0 ? scaleCullOpt.kMin : 0.75;
    const scSegKMin = scaleCullOpt.segKMin > 0 ? scaleCullOpt.segKMin : Math.max(0.25, scKMin * 0.65);
    // (`zOf`: a chart that is not the disc says itself how far out a unit still has so many px, as cosh of it: a radial
    //  view, page-scene.js, where it is the scale across the radius that gives out first)
    const scZMax = scaleCullOpt.zOf ? scaleCullOpt.zOf(scKMin) : Math.max(1.0, scRpx / scKMin - 1.0);
    const scSegZMax = scaleCullOpt.zOf ? scaleCullOpt.zOf(scSegKMin) : Math.max(1.0, scRpx / scSegKMin - 1.0);
    const rScaleFeat = Math.acosh(scZMax);
    const rScaleSeg = Math.acosh(scSegZMax);
    const rScaleMax = Math.max(rScaleFeat, rScaleSeg);
    zFeatMax = Math.min(zmax, scZMax);
    zSegMax = Math.min(zmax, scSegZMax);
    rFeatEff = Math.min(rEff, rScaleFeat);
    rSegEff = Math.min(rEff, rScaleMax);
    rWalk = Math.min(R, Math.max(0.25, rScaleMax + 0.15));
    tileScaleZMax = Math.cosh(rWalk + (maxHexR || 0) + 0.15);
  }
  const shmax = Math.sinh(rSegEff);
  const useCache = !opts || opts.cache !== false;
  let tiles, rv, tilerReset = false, tilerEvicted = 0;
  // (the copies walked and what was found in them are kept from frame to frame. A walk for the marks alone over another
  // painter's moving picture, page-scene.js, keeps its few apart: narrowed to them, the whole picture's thousands were
  // thrown out one by one in the first frame of a drag, and walked again when it stopped)
  const kept = uhpCull && uhpCull.apart ? (model._apart || (model._apart = {})) : model;
  if (useCache) {
    if (!kept._tiler) kept._tiler = createIncrementalTiler();
    // Keep tiler cached at stable base R so velocity/LOD ramps preserve 96%+ tile reuse.
    TILER_OPTS.uhpFrustum = tileFrustum;
    TILER_OPTS.warm = onlyLines ? null : defaultWarmTile;
    let res;
    try {
      res = kept._tiler.update(geo, rWalk, null, null, TILER_OPTS);
    } finally {
      TILER_OPTS.uhpFrustum = null;
      TILER_OPTS.warm = defaultWarmTile;
    }
    tiles = res.tiles;
    rv = res.relView;
    // (the marks kept below are in the coordinates of the tiles' anchor. The page walks the tiles at rest too
    // (page-loop.js, tiler.epochSync), and where that walk moved the anchor this one says neither rebuilt nor swapped:
    // the marks stood where the old anchor had them, until Sat 12 Dec 2026)
    tilerReset = !!(res.rebuilt || res.swapped) || kept._anchorNo !== kept._tiler.anchorNo;
    kept._anchorNo = kept._tiler.anchorNo;
    tilerEvicted = res.evicted || 0;
    protoStats.frames++;
    if (res.rebuilt) { protoStats.fullRebuilds++; protoStats.lastRebuildWhy = res.why || ''; }
    if (res.swapped) protoStats.aheadSwaps++;
    protoStats.reusedTiles += res.reused;
    protoStats.addedTiles += res.added;
    protoStats.evictedTiles += tilerEvicted;
    if (tilerReset) {
      if (kept._featCache) kept._featCache.needsCompact = true;
      if (kept._lineCache) kept._lineCache.needsCompact = true;
    } else if (tilerEvicted > 0) {
      if (kept._featCache) kept._featCache.evictedSinceCompact += tilerEvicted;
      if (kept._lineCache) kept._lineCache.evictedSinceCompact += tilerEvicted;
    }
  } else {
    tiles = tilesNear(geo, rWalk, { from: tileHere(geo) || undefined, dirCull, uhpFrustum: tileFrustum });
    rv = I3;
  }

  const funnels = [], cones = [], rows = [], lines = [], corners = [], segs = [], edges = [], cusps = [], ideal = [], tips = [];
  const rv0 = rv[0], rv1 = rv[1], rv2 = rv[2], rv3 = rv[3], rv4 = rv[4], rv5 = rv[5], rv6 = rv[6], rv7 = rv[7], rv8 = rv[8];
  const rvIsId = rv === I3 || (rv0 === 1 && rv4 === 1 && rv8 === 1 && rv1 === 0 && rv2 === 0 && rv3 === 0 && rv5 === 0 && rv6 === 0 && rv7 === 0);
  const zCuspLim = Math.cosh(rFeatEff + 1.1);
  const coshLimCache = new Map();
  const getCoshLim = (lim) => { let v = coshLimCache.get(lim); if (v === undefined) { v = Math.cosh(rFeatEff + lim); coshLimCache.set(lim, v); } return v; };
  const extraCache = new Map();
  const getExtraTrig = (extra) => {
    let e = extraCache.get(extra);
    if (!e) { e = [Math.cosh(extra), Math.sinh(extra)]; extraCache.set(extra, e); }
    return e;
  };
  const dirExceeds = (px, py, pz, extra, zFull) => {
    if (pz > zFull) return true;
    if (!zLut || pz <= 2.2) return false;
    const r2 = px * px + py * py;
    if (!(r2 > 1e-18)) return false;
    const dot = px * dcUx + py * dcUy;
    if (dot > 0 && dot * dot >= 0.04 * r2) return false;
    const dir = dot / Math.sqrt(r2);
    const backFrac = dir <= -1 ? 1 : (0.2 - dir) / 1.2;
    const li = (backFrac * 32 + 0.5) | 0;
    let zLim = zLut[li];
    if (extra > 0) {
      const et = getExtraTrig(extra);
      zLim = zLut[li] * et[0] + shLut[li] * et[1];
    }
    if (pz > zLim) {
      if (dcStats) dcStats.culledTrailing++;
      return true;
    }
    return false;
  };

  if (onlyLines) {
    sceneOnlyLinesH(
      kept, geo, st, tiles, rWalk, tilerReset, useCache, shmax,
      rv, rvIsId,
      hasUhp, tileFrustum, uTileCoreZ, uCos, uSin, uTileMaxDen, uXMin, uXMax, uTileSh,
      lines, funnels,
    );
  } else if (!useCache) {
    const sc = acquireSceneScratch();
    const { seenP, seenR, seenK, seenE, seenC, seenI, seenJ, seenL, seenF, v3, hm } = sc;
    try {
      // Direct single-pass extraction for uncached walks (rv === I3):
      // rejects 72-94% of features via 3-mul pz + spatial dedup BEFORE computing 27-mul T/F frames or allocating tile.feats!
      const meta = geo._sceneMeta || getSceneMeta(geo, st);
      for (let ti = 0; ti < tiles.length; ti++) {
        const t = tiles[ti];
        if (hasUhp && !tileFrustum && !tileInUhpFrustum(t, uTileCoreZ, uCos, uSin, uTileMaxDen, uXMin, uXMax, uTileSh)) continue;
        const m = meta[t.y], Ma = t.Ma || t.M, par = t.par;
        if (hasScaleCull && Ma[8] > tileScaleZMax) continue;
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
            if (zLut && plain && dirExceeds(ax, ay, az, 0.3, zmax) && dirExceeds(bx, by, bz, 0.3, zmax)) continue;
            const A = [ax, ay, az], Bp = [bx, by, bz];
            const Ae = sg.aExt ? apply3(Ma, sg.aExt) : A;
            const Be = sg.bExt ? apply3(Ma, sg.bExt) : Bp;
            pushCollarSeg(segs, A, Bp, Ae, Be, sg.Xa, sg.Xb, Ma);
          }
        }
        const activeEnds = m.activeEnds;
        for (let i = 0; i < activeEnds.length; i++) {
          const em = activeEnds[i];
          if (em.isCorner) {
            const cusp = em.isCornerCusp;
            const cp = cusp ? (par === 0 ? em.cuspCornerP0 : em.cuspCornerP1) : (par === 0 ? em.cornerP0 : em.cornerP1);
            const zLim = cusp ? zCuspLim : zFeatMax;
            const pz = m6 * cp[0] + m7 * cp[1] + m8 * cp[2];
            if (pz <= zLim) {
              const px = m0 * cp[0] + m1 * cp[1] + m2 * cp[2];
              const py = m3 * cp[0] + m4 * cp[1] + m5 * cp[2];
              if (!(zLut && dirExceeds(px, py, pz, cusp ? 1.1 : 0, zLim))
                && (!hasUhp || pz <= uCoreZ || uhpOk(px, py, pz, uCos, uSin, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh))
                && seenK.addXYZ(em.k, 0, px, py, pz)) {
                const T = mul9(Ma, par === 0 ? (cusp ? em.cuspCornerF0 : em.cornerT0) : (cusp ? em.cuspCornerF1 : em.cornerT1));
                corners.push(cusp ? { k: em.k, T, p: [px, py, pz], ideal: true } : { k: em.k, T, p: [px, py, pz] });
              }
            }
            if (cusp) emitDirectIdeal(tips, seenJ, em.k, 'k', em.cornerX, m0, m1, m2, m3, m4, m5, m6, m7, m8, hasIdealCull, uCos, uSin, uXMin, uXMax, idealMaxDen, v3, hm);
            continue;
          }
          if (em.isRow || em.isEdge) {
            const kp = par === 0 ? em.Kp0 : em.Kp1;
            const pz = m6 * kp[0] + m7 * kp[1] + m8 * kp[2];
            const zFull = getCoshLim(em.halfLenLim);
            if (pz <= zFull) {
              const px = m0 * kp[0] + m1 * kp[1] + m2 * kp[2];
              const py = m3 * kp[0] + m4 * kp[1] + m5 * kp[2];
              if (!(zLut && dirExceeds(px, py, pz, em.halfLenLim, zFull))
                && (!hasUhp || pz <= uCoreZ || uhpOk(px, py, pz, uCos, uSin, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh))) {
                if (em.isRow) {
                  if (seenR.addXYZ(em.cNum, em.s, px, py, pz)) {
                    rows.push({ c: em.c, s: em.s, F: mul9(Ma, par === 0 ? em.K0 : em.K1), p: [px, py, pz] });
                  }
                } else {
                  const ba = par === 0 ? em.edgeBeside0 : em.edgeBeside1;
                  const bx = m0 * ba[0] + m1 * ba[1] + m2 * ba[2];
                  const by = m3 * ba[0] + m4 * ba[1] + m5 * ba[2];
                  const bz = m6 * ba[0] + m7 * ba[1] + m8 * ba[2];
                  if (seenE.addXYZ(em.cNum, em.edgeFlip, bx, by, bz)) {
                    edges.push({ c: em.c, F: mul9(Ma, par === 0 ? em.K0 : em.K1), p: [px, py, pz] });
                  }
                }
              }
            }
            if (em.isEdge && em.isHalfFunnelOpen) {
              const hp = em.hfPr;
              const pz2 = m6 * hp[0] + m7 * hp[1] + m8 * hp[2];
              if (pz2 <= zFull) {
                const px2 = m0 * hp[0] + m1 * hp[1] + m2 * hp[2];
                const py2 = m3 * hp[0] + m4 * hp[1] + m5 * hp[2];
                if (!(zLut && dirExceeds(px2, py2, pz2, em.halfLenLim, zFull))
                  && (!hasUhp || pz2 <= uCoreZ || uhpOk(px2, py2, pz2, uCos, uSin, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh))) {
                  const s2 = par ? 1 - em.edgeFlip : em.edgeFlip;
                  if (seenR.addXYZ(em.cNum, s2, px2, py2, pz2)) {
                    rows.push({ c: em.c, s: s2, F: mul9(Ma, em.K0), p: [px2, py2, pz2] });
                  }
                }
              }
            }
          }
          const k3 = em.kind3;
          if (k3 === 4 || k3 === 2) {
            const P = par === 0 ? em.P0 : em.P1;
            const pz = m6 * P[0] + m7 * P[1] + m8 * P[2];
            if (pz > zFeatMax) continue;
            const px = m0 * P[0] + m1 * P[1] + m2 * P[2];
            const py = m3 * P[0] + m4 * P[1] + m5 * P[2];
            if (zLut && dirExceeds(px, py, pz, 0, zFeatMax)) continue;
            if (hasUhp && pz > uCoreZ) {
              const fDen = coneMaxDen && em.f < coneMaxDen.length ? coneMaxDen[em.f] : uMaxDen;
              const fSh = coneSh && em.f < coneSh.length ? coneSh[em.f] : uFeatSh;
              if (!uhpOk(px, py, pz, uCos, uSin, uXMin, uXMax, uMinDen, fDen, fSh)) continue;
            }
            if (!seenP.addXYZ(em.f, 0, px, py, pz)) continue;
            const T = k3 === 4
              ? (par === 0 ? [m0, m1, m2, m3, m4, m5, m6, m7, m8] : mul9(Ma, em.refl))
              : mul9(Ma, par === 0 ? em.twinT0 : em.twinT1);
            cones.push({ f: em.f, T, p: [px, py, pz] });
          } else if (k3 === 3 || k3 === 1) {
            const kp = par === 0 ? (k3 === 3 ? em.Kp0 : em.twinKp0) : (k3 === 3 ? em.Kp1 : em.twinKp1);
            const pz = m6 * kp[0] + m7 * kp[1] + m8 * kp[2];
            if (pz <= zCuspLim) {
              const px = m0 * kp[0] + m1 * kp[1] + m2 * kp[2];
              const py = m3 * kp[0] + m4 * kp[1] + m5 * kp[2];
              let ok = !(zLut && dirExceeds(px, py, pz, 1.1, zCuspLim));
              if (ok && hasUhp && pz > uCoreZ) {
                const fDen = cuspMaxDen && em.f < cuspMaxDen.length ? cuspMaxDen[em.f] : uMaxDen;
                const fSh = cuspSh && em.f < cuspSh.length ? cuspSh[em.f] : uFeatSh;
                if (!uhpOk(px, py, pz, uCos, uSin, uXMin, uXMax, uMinDen, fDen, fSh)) ok = false;
              }
              if (ok && seenC.addXYZ(em.f, 0, px, py, pz)) {
                const F = mul9(Ma, par === 0 ? (k3 === 3 ? em.K0 : em.twinK0) : (k3 === 3 ? em.K1 : em.twinK1));
                cusps.push({ f: em.f, F, p: [px, py, pz] });
              }
            }
            emitDirectIdeal(ideal, seenI, em.f, 'f', par === 0 ? em.X0 : em.X1, m0, m1, m2, m3, m4, m5, m6, m7, m8, hasIdealCull, uCos, uSin, uXMin, uXMax, idealMaxDen, v3, hm);
          } else if (k3 === 6) {
            const na = em.n;
            const n2 = m6 * na[0] + m7 * na[1] + m8 * na[2];
            if (Math.abs(n2) > shmax) continue;
            const n0 = m0 * na[0] + m1 * na[1] + m2 * na[2];
            const n1 = m3 * na[0] + m4 * na[1] + m5 * na[2];
            const sgn = addCanonicalLine(seenL, em.cInt, n0, n1, n2);
            if (!sgn) continue;
            const maFlip = det(Ma) < 0 ? -1 : 1;
            lines.push(tileLine(em, Ma, t.par, sgn * maFlip, [sgn * n0, sgn * n1, sgn * n2]));
          } else if (k3 === 5) {
            const na = em.n;
            const n2 = m6 * na[0] + m7 * na[1] + m8 * na[2];
            if (Math.abs(n2) > shmax) continue;
            const n0 = m0 * na[0] + m1 * na[1] + m2 * na[2];
            const n1 = m3 * na[0] + m4 * na[1] + m5 * na[2];
            const maFlip = det(Ma) < 0 ? -1 : 1;
            if (addFunnelNorm(seenF, em.cInt, n0, n1, n2)) funnels.push({ c: em.c, orient: maFlip, n: [n0, n1, n2] });
          }
        }
      }
    } finally {
      _scenePool.push(sc);
    }
  } else {
    let fc = kept._featCache;
    if (!fc) fc = kept._featCache = createAnchorFeatureCache();
    const evictLimit = Math.max(256, tiles.length * 2);
    if (tilerReset || fc.geo !== geo || fc.needsCompact || rWalk < fc.lastR || (fc.evictedSinceCompact >= evictLimit)) {
      resetAnchorFeatureCache(fc, geo, rWalk);
    } else {
      fc.lastR = rWalk;
    }
    const epoch = fc.epoch;
    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti];
      if (t._featEpoch === epoch) continue;
      t._featEpoch = epoch;
      if (!t.Ma) t.Ma = t.M;
      if (!t.feats) t.feats = extractTileFeats(geo, st, t);
      ingestTileIntoCache(fc, t.feats);
    }

    const ur0 = hasUhp ? (rvIsId ? uCos : (uCos * rv0 - uSin * rv3)) : 0;
    const ur1 = hasUhp ? (rvIsId ? -uSin : (uCos * rv1 - uSin * rv4)) : 0;
    const ur2 = hasUhp ? (rvIsId ? 0 : (uCos * rv2 - uSin * rv5)) : 0;
    const ud0 = hasUhp ? (inBand ? (rvIsId ? 0 : rv6) : rvIsId ? -uSin : (rv6 - (uSin * rv0 + uCos * rv3))) : 0;
    const ud1 = hasUhp ? (inBand ? (rvIsId ? 0 : rv7) : rvIsId ? -uCos : (rv7 - (uSin * rv1 + uCos * rv4))) : 0;
    const ud2 = hasUhp ? (inBand ? (rvIsId ? 1 : rv8) : rvIsId ? 1 : (rv8 - (uSin * rv2 + uCos * rv5))) : 0;
    if (inBand && !rvIsId) _bandRow = [rv3, rv4, rv5];
    const bw0 = inBand ? _bandRow[0] : 0, bw1 = inBand ? _bandRow[1] : 0, bw2 = inBand ? _bandRow[2] : 0;

    if (fc.hasSegs && !skipSegs) {
      const fcSegs = fc.segs;
      for (let k = 0; k < fcSegs.length; k++) {
        const sg = fcSegs[k], a = sg.a, b = sg.b;
        const az = rvIsId ? a[2] : (rv6 * a[0] + rv7 * a[1] + rv8 * a[2]);
        const bz = rvIsId ? b[2] : (rv6 * b[0] + rv7 * b[1] + rv8 * b[2]);
        if (az > zSegMax && bz > zSegMax) continue;
        const plain = !sg.Xa && !sg.Xb && !sg.aExt && !sg.bExt;
        if (hasUhp && plain && az > uCoreZ && bz > uCoreZ) {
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
        if (zLut && plain && dirExceeds(ax, ay, az, 0.3, zmax) && dirExceeds(bx, by, bz, 0.3, zmax)) continue;
        const A = rvIsId ? a : [ax, ay, az], Bp = rvIsId ? b : [bx, by, bz];
        const rvM = rvIsId ? null : rv;
        const Ae = sg.aExt ? (rvM ? apply(rvM, sg.aExt) : sg.aExt) : A;
        const Be = sg.bExt ? (rvM ? apply(rvM, sg.bExt) : sg.bExt) : Bp;
        pushCollarSeg(segs, A, Bp, Ae, Be, sg.Xa, sg.Xb, rvM);
      }
    }

    const fcCones = fc.cones;
    for (let k = 0; k < fcCones.length; k++) {
      const cn = fcCones[k], pa = cn.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
      const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
      if (pz > zFeatMax) continue;
      if (hasUhp && pz > uCoreZ) {
        const fDen = coneMaxDen && cn.f < coneMaxDen.length ? coneMaxDen[cn.f] : uMaxDen;
        const fSh = coneSh && cn.f < coneSh.length ? coneSh[cn.f] : uFeatSh;
        if (!cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, fDen, fSh)) continue;
      }
      const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
      const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
      if (zLut && dirExceeds(px, py, pz, 0, zmax)) continue;
      cones.push({ f: cn.f, T: rvIsId ? cn.T : mul9(rv, cn.T), p: rvIsId ? pa : [px, py, pz] });
    }

    const fcCusps = fc.cusps;
    for (let k = 0; k < fcCusps.length; k++) {
      const cu = fcCusps[k], pa = cu.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
      const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
      if (pz > zCuspLim) continue;
      if (hasUhp && pz > uCoreZ) {
        const fDen = cuspMaxDen && cu.f < cuspMaxDen.length ? cuspMaxDen[cu.f] : uMaxDen;
        const fSh = cuspSh && cu.f < cuspSh.length ? cuspSh[cu.f] : uFeatSh;
        if (!cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, fDen, fSh)) continue;
      }
      const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
      const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
      if (zLut && dirExceeds(px, py, pz, 1.1, zCuspLim)) continue;
      cusps.push({ f: cu.f, F: rvIsId ? cu.F : mul9(rv, cu.F), p: rvIsId ? pa : [px, py, pz] });
    }

    emitCachedIdeal(fc.ideal, ideal, 'f', hasIdealCull, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, idealMaxDen, rvIsId, rv0, rv1, rv2, rv3, rv4, rv5, rv6, rv7, rv8);

    const fcCorners = fc.corners;
    for (let k = 0; k < fcCorners.length; k++) {
      const c = fcCorners[k], pa = c.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
      const zFull = c.ideal ? zCuspLim : zFeatMax;
      const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
      if (pz > zFull) continue;
      if (hasUhp && pz > uCoreZ && !cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh)) continue;
      const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
      const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
      if (zLut && dirExceeds(px, py, pz, c.ideal ? 1.1 : 0, zFull)) continue;
      const T = rvIsId ? c.T : mul9(rv, c.T);
      const pOut = rvIsId ? pa : [px, py, pz];
      corners.push(c.ideal ? { k: c.k, T, p: pOut, ideal: true } : { k: c.k, T, p: pOut });
    }

    emitCachedIdeal(fc.tips, tips, 'k', hasIdealCull, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, idealMaxDen, rvIsId, rv0, rv1, rv2, rv3, rv4, rv5, rv6, rv7, rv8);

    const fcRows = fc.rows;
    for (let k = 0; k < fcRows.length; k++) {
      const rw = fcRows[k], pa = rw.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
      const zFull = getCoshLim(rw.halfLenLim);
      const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
      if (pz > zFull) continue;
      if (hasUhp && pz > uCoreZ && !cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh)) continue;
      const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
      const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
      if (zLut && dirExceeds(px, py, pz, rw.halfLenLim, zFull)) continue;
      rows.push({ c: rw.c, s: rw.s, F: rvIsId ? rw.F : mul9(rv, rw.F), p: rvIsId ? pa : [px, py, pz] });
    }

    const fcEdges = fc.edges;
    for (let k = 0; k < fcEdges.length; k++) {
      const ed = fcEdges[k], pa = ed.p, a0 = pa[0], a1 = pa[1], a2 = pa[2];
      const zFull = getCoshLim(ed.halfLenLim);
      const pz = rvIsId ? a2 : (rv6 * a0 + rv7 * a1 + rv8 * a2);
      if (pz > zFull) continue;
      if (hasUhp && pz > uCoreZ && !cachedUhpOk(a0, a1, a2, ud0, ud1, ud2, ur0, ur1, ur2, uXMin, uXMax, uMinDen, uMaxDen, uFeatSh)) continue;
      const px = rvIsId ? a0 : (rv0 * a0 + rv1 * a1 + rv2 * a2);
      const py = rvIsId ? a1 : (rv3 * a0 + rv4 * a1 + rv5 * a2);
      if (zLut && dirExceeds(px, py, pz, ed.halfLenLim, zFull)) continue;
      edges.push({ c: ed.c, F: rvIsId ? ed.F : mul9(rv, ed.F), p: rvIsId ? pa : [px, py, pz] });
    }

    emitCachedFunnelsAndLines(fc.funnels, fc.lines, funnels, lines, shmax, rvIsId, rv);

    const cachedTotal = fcCones.length + fcCusps.length + fcCorners.length + fcRows.length + fcEdges.length;
    const emittedTotal = cones.length + cusps.length + corners.length + rows.length + edges.length;
    if (fc.evictedSinceCompact >= Math.max(128, tiles.length >> 1) && cachedTotal > 2.2 * emittedTotal + 512) {
      fc.needsCompact = true;
    }
  }
  if (tiles) _tilesGeoMap.set(tiles, geo);
  // (tiles: the walk itself, for what else is laid tile by tile: the weave's lines)
  // (funnels: the cuffs of the open funnels, each { c, n }: n towards the pattern)
  return { kind: 'H', cones, rows, lines, corners, segs, edges, cusps, ideal, tips, tiles, funnels };
}

/**
 * Local playable-generator lookup around a single hyperbolic point `pt` (used on hover/tap
 * when the full scene is stale or skipped, e.g. bare Jets in UHP, so hovering or clicking a
 * generator never triggers a full viewport scene walk). Returns `{ cones, corners, ideal }`
 * within `reach` of `pt`, or `null` if the local walk cannot complete and callers should fall back.
 */
export function playableNearH(model, pt, reach) {
  if (!model || model.kind !== 'H' || !model.geo || !model.st || model.st.elementary || !pt) return null;
  const geo = model.geo, st = model.st;
  const rClamped = Math.max(0.15, reach);
  const tiles = tilesAroundPoint(geo, pt, rClamped + 0.35, 320);
  if (!tiles) return null;
  const meta = geo._sceneMeta || getSceneMeta(geo, st);
  const cones = [], corners = [], ideal = [];
  const sc = acquireSceneScratch();
  const { seenP, seenK, seenI, v3, hm } = sc;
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
          if (em.isCornerCusp) continue;
          const cp = par === 0 ? em.cornerP0 : em.cornerP1;
          const px = m0 * cp[0] + m1 * cp[1] + m2 * cp[2];
          const py = m3 * cp[0] + m4 * cp[1] + m5 * cp[2];
          const pz = m6 * cp[0] + m7 * cp[1] + m8 * cp[2];
          if (pz * pz0 - px * px0 - py * py0 <= zNear) {
            if (seenK.addXYZ(em.k, 0, px, py, pz, TileSet.slack(pz))) corners.push({ k: em.k, p: [px, py, pz] });
          }
          continue;
        }
        const k3 = em.kind3;
        if (k3 === 4 || k3 === 2) {
          const P = par === 0 ? em.P0 : em.P1;
          const px = m0 * P[0] + m1 * P[1] + m2 * P[2];
          const py = m3 * P[0] + m4 * P[1] + m5 * P[2];
          const pz = m6 * P[0] + m7 * P[1] + m8 * P[2];
          if (pz * pz0 - px * px0 - py * py0 <= zNear) {
            if (seenP.addXYZ(em.f, 0, px, py, pz, TileSet.slack(pz))) cones.push({ f: em.f, p: [px, py, pz] });
          }
        } else if (k3 === 3 || k3 === 1) {
          const Xv = par === 0 ? em.X0 : em.X1;
          const ix = m0 * Xv[0] + m1 * Xv[1] + m2 * Xv[2];
          const iy = m3 * Xv[0] + m4 * Xv[1] + m5 * Xv[2];
          const iz = m6 * Xv[0] + m7 * Xv[1] + m8 * Xv[2];
          v3[0] = ix; v3[1] = iy; v3[2] = iz;
          horoMarkInto(hm, v3);
          if (seenI.add(em.f, 0, hm)) ideal.push({ f: em.f, X: [ix, iy, iz] });
        }
      }
    }
  } finally {
    _scenePool.push(sc);
  }
  return { cones, corners, ideal };
}
