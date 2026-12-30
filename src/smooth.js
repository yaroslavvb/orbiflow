// smooth.js — Curvature- and arc-length-adaptive Catmull-Rom subdivision on the hyperboloid H^2 and Euclidean plane E^2.
//
// Rims and collars are sampled along finitely many rays (e.g. RING = 72, BAND = 64). On stretched surfaces or near the
// center of the Poincare disc, adjacent samples can lie 0.25–0.35 hyperbolic units apart (> 25 CSS px on screen), making
// curved arcs visibly polygonal. Subdividing in R^{2,1} with Minkowski normalization is exact-isometry-invariant under
// all T in SO^+(2,1) while keeping exact ray-sample counts and test invariants in pattern.js untouched.

function evalCatmullH2(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const w0 = 0.5 * (-t + 2 * t2 - t3), w1 = 0.5 * (2 - 5 * t2 + 3 * t3);
  const w2 = 0.5 * (t + 4 * t2 - 3 * t3), w3 = 0.5 * (-t2 + t3);
  let x = w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0];
  let y = w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1];
  let z = w0 * p0[2] + w1 * p1[2] + w2 * p2[2] + w3 * p3[2];
  let n2 = z * z - x * x - y * y;
  if (!(n2 > 1e-6)) {
    const s = Math.max(0, Math.min(1, t));
    x = (1 - s) * p1[0] + s * p2[0];
    y = (1 - s) * p1[1] + s * p2[1];
    z = (1 - s) * p1[2] + s * p2[2];
    n2 = Math.max(1e-12, z * z - x * x - y * y);
  }
  const invN = 1 / Math.sqrt(n2);
  return [x * invN, y * invN, z * invN];
}

// Centripetal Catmull-Rom (alpha = 0.5, Barry-Goldman): never forms cusps or self-intersections
// across non-uniform segment lengths (e.g. short split-corner edges next to long flat sides).
function evalCatmullE2(p0, p1, p2, p3, u) {
  const d0 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
  const d1 = Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
  const d2 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
  if (!(d1 > 1e-9)) return [p1[0], p1[1], 1];
  const t0 = 0, t1 = d0, t2 = t1 + d1, t3 = t2 + d2;
  const t = t1 + u * d1;
  const has0 = d0 > 1e-9, has2 = d2 > 1e-9;
  const w0 = has0 ? (t - t0) / d0 : 1;
  const a1x = has0 ? p0[0] + w0 * (p1[0] - p0[0]) : p1[0];
  const a1y = has0 ? p0[1] + w0 * (p1[1] - p0[1]) : p1[1];
  const a2x = p1[0] + u * (p2[0] - p1[0]);
  const a2y = p1[1] + u * (p2[1] - p1[1]);
  const w2 = has2 ? (t - t2) / d2 : 0;
  const a3x = has2 ? p2[0] + w2 * (p3[0] - p2[0]) : p2[0];
  const a3y = has2 ? p2[1] + w2 * (p3[1] - p2[1]) : p2[1];
  const dt02 = t2 - t0;
  const u02 = dt02 > 1e-9 ? (t - t0) / dt02 : 1;
  const b1x = a1x + u02 * (a2x - a1x);
  const b1y = a1y + u02 * (a2y - a1y);
  const dt13 = t3 - t1;
  const u13 = dt13 > 1e-9 ? (t - t1) / dt13 : 0;
  const b2x = a2x + u13 * (a3x - a2x);
  const b2y = a2y + u13 * (a3y - a2y);
  return [b1x + u * (b2x - b1x), b1y + u * (b2y - b1y), 1];
}

/**
 * Has a picture been brought nearer than it opens? Then its strands are asked whether their pieces show; at zoom 1 and out from there every strip is what it has always been. In the half-plane they always are: it has
 * no zoom, and at its top a copy is four times as large as in the middle of the disc.
 */
export const isNearer = (zoom, straight) => straight || zoom > 1.02;
/** No place of a drawn curve is to be farther than this from the true one, in the picture's own pixels. */
export const FINE_PX = 0.25;
/**
 * The pieces of a strand for the copies that are so large that one sees those of every picture: as fine as FINE_PX asks where a unit of the plane has `px` pixels, in steps of a doubling. (Until Fri 25 Dec 2026 the
 * outline of a stone of 3333 or ∗237 was a polygon as soon as a zoom had brought it near, and with the open tile painted as sharp as the screen its corners were what one saw.) One is kept for a strand, in `kept`,
 * until it is too coarse, or was made for a zoom eight times as near: its copies in the other colour, which are drawn by themselves, may be a good deal smaller in the same picture.
 * make(within, was): the pieces, none of them farther than `within` from the curve; `was`: what is let go for them.
 */
export function finerKept(kept, px, make) {
  const step = Math.ceil(Math.log2(px));
  if (!kept.fine || step > kept.step || step < kept.step - 2) { kept.fine = make(FINE_PX / 2 ** step, kept.fine); kept.step = step; }
  return kept.fine;
}
/** A piece of a curve may be halved so many times for a picture brought nearer: into sixteen. */
const HALVINGS = 4;
/**
 * Halves the piece of a curve from a, at t0, to b, at t1, where it lies farther than `within` from the straight line between them, by the places at its quarters (one that bends to both sides may go through that
 * line at its middle), and its halves in their turn: what comes between the two is laid into `pts`, and where along the curve it lies into `ts`. -> how far it lay off. A finer curve has every point of a coarser one, so a zoom goes from the one to the other and nothing leaps.
 */
export function halve(pts, ts, at, stands, within, a, b, t0, t1, left = HALVINGS) {
  const t = 0.5 * (t0 + t1), q = at(t), off = Math.max(stands(a, b, q), stands(a, b, at(0.5 * (t0 + t))), stands(a, b, at(0.5 * (t + t1))));
  if (left && within > 0 && off > within) {
    halve(pts, ts, at, stands, within, a, q, t0, t, left - 1);
    pts.push(q); ts.push(t);
    halve(pts, ts, at, stands, within, q, b, t, t1, left - 1);
  }
  return off;
}
/** How far q lies from the line through a and b of the hyperbolic plane; and what a chart that bends its lines, by a radius of one unit at the most, adds to that over the piece's length. */
function offH2(a, b, q) {
  const nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[1] * b[0] - a[0] * b[1], l2 = nx * nx + ny * ny - nz * nz;
  return l2 > 1e-18 ? Math.asinh(Math.abs(q[0] * nx + q[1] * ny - q[2] * nz) / Math.sqrt(l2)) + l2 / 8 : 0;
}
/** The same of the flat plane, whose lines are straight in the picture. */
function offE2(a, b, q) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  return l > 1e-9 ? Math.abs(dx * (q[1] - a[1]) - dy * (q[0] - a[0])) / l : 0;
}

// The outer neighbours of the piece from p1 = poly[i] to p2, the point after it: the point before p1, and the one after
// p2. Past the ends of an open strand they are its ghosts, or the end points themselves; a closed one wraps round.
function prevOf(poly, i, m, open, prevGhost, p1) {
  return i > 0 ? poly[i - 1] : (open ? (prevGhost || p1) : poly[m - 1]);
}
function nextOf(poly, i, m, open, nextGhost, p2) {
  return i + 2 < m ? poly[i + 2] : (open ? (nextGhost || p2) : poly[(i + 2) % m]);
}

function copyStrandMeta(out, poly, open, hiPrev, hiNext) {
  out.open = open;
  if (poly.reach !== undefined) out.reach = poly.reach;
  if (poly.h !== undefined) out.h = poly.h;
  if (poly.rib !== undefined) out.rib = poly.rib;
  if (poly.wmax !== undefined) out.wmax = poly.wmax;
  if (poly.look !== undefined) out.look = poly.look;
  if (hiPrev) out.prev = hiPrev;
  if (hiNext) out.next = hiNext;
  return out;
}

/**
 * The curve that `subs` cut into pieces, a number for each stretch of `poly`, each of them halved as often as it stands farther than `within` from the curve (halve). -> { pts, off }: how far the farthest of
 * them stood before that, which is all there is to say with a `within` of 0.
 * curve(p0, p1, p2, p3, t): a place of it; stands(a, b, q): how far the place q lies from the piece ab.
 */
function finerCurve(poly, subs, curve, stands, within) {
  const m = poly.length, open = !!poly.open, before = poly.prev || null, after = poly.next || null, lim = open ? m - 1 : m, pts = [];
  let off = 0, first = 1, last = 1;
  for (let i = 0; i < lim; i++) {
    const p1 = poly[i], p2 = poly[open ? i + 1 : (i + 1) % m], p0 = prevOf(poly, i, m, open, before, p1), p3 = nextOf(poly, i, m, open, after, p2), sub = subs[i], at = (t) => curve(p0, p1, p2, p3, t), ts = [];
    for (let s = 0, a = p1; s < sub; s++) {
      const b = s + 1 < sub ? at((s + 1) / sub) : p2;
      pts.push(a); ts.push(s / sub);
      off = Math.max(off, halve(pts, ts, at, stands, within, a, b, s / sub, (s + 1) / sub));
      a = b;
    }
    if (i === 0) first = ts[1] ?? 1;
    last = 1 - ts[ts.length - 1];
  }
  if (open) pts.push(poly[m - 1]);
  // (an open curve goes on into its own next turn: the point before its first is as near as the one before its last, and the other way round, so that the two are cut off alike where they meet)
  copyStrandMeta(pts, poly, open, open && before && curve(before, poly[0], poly[1], poly[2], -last), open && after && curve(poly[m - 3], poly[m - 2], poly[m - 1], after, 1 + first));
  return { pts, off };
}

/**
 * Adaptively subdivide a closed or open hyperbolic polyline on the hyperboloid H^2 using uniform Catmull-Rom
 * interpolation in R^{2,1} followed by Minkowski normalization.
 * Returns { pts, sub, maxDs, maxZ }. With opts.within the same curve in finer pieces, for a picture that has been brought nearer: { pts, off } (finerCurve).
 */
export function subdivideH2(poly, opts = {}) {
  const maxSeg = opts.maxSeg ?? 0.035;
  const sagTarget = opts.sagTarget ?? 0.0012;
  const maxSub = opts.maxSub ?? 16;

  const m = poly ? poly.length : 0;
  if (m < 3) {
    return { pts: poly, sub: false, maxDs: 0, maxZ: poly && poly[0] ? poly[0][2] : 1, off: 0 };
  }

  const open = !!poly.open;
  const prevGhost = poly.prev || null;
  const nextGhost = poly.next || null;
  const lim = open ? m - 1 : m;
  const subs = new Uint8Array(lim);

  let maxZ = 1;
  for (let i = 0; i < m; i++) {
    if (poly[i][2] > maxZ) maxZ = poly[i][2];
  }

  let maxDs = 0;
  let total = open ? 1 : 0;
  let anySub = false;

  for (let i = 0; i < lim; i++) {
    const p1 = poly[i];
    const p2 = poly[open ? i + 1 : (i + 1) % m];
    const p0 = prevOf(poly, i, m, open, prevGhost, p1);
    const p3 = nextOf(poly, i, m, open, nextGhost, p2);

    const dot12 = p1[2] * p2[2] - p1[0] * p2[0] - p1[1] * p2[1];
    const d = dot12 > 1 ? Math.acosh(dot12) : 0;
    if (d > maxDs) maxDs = d;

    let sub = d > maxSeg ? Math.ceil(d / maxSeg) : 1;
    if (d > 1e-4) {
      const mx = 0.5625 * (p1[0] + p2[0]) - 0.0625 * (p0[0] + p3[0]);
      const my = 0.5625 * (p1[1] + p2[1]) - 0.0625 * (p0[1] + p3[1]);
      const mz = 0.5625 * (p1[2] + p2[2]) - 0.0625 * (p0[2] + p3[2]);
      const mn2 = mz * mz - mx * mx - my * my;
      if (mn2 > 1e-6) {
        const lx = 0.5 * (p1[0] + p2[0]);
        const ly = 0.5 * (p1[1] + p2[1]);
        const lz = 0.5 * (p1[2] + p2[2]);
        const ln2 = Math.max(1e-12, lz * lz - lx * lx - ly * ly);
        const dotML = (mz * lz - mx * lx - my * ly) / Math.sqrt(mn2 * ln2);
        const sag = dotML > 1 ? Math.acosh(dotML) : 0;
        if (sag > sagTarget) {
          const sSag = Math.ceil(Math.sqrt(sag / sagTarget));
          if (sSag > sub) sub = sSag;
        }
      }
    }
    if (sub > maxSub) sub = maxSub;
    if (sub > 1) anySub = true;
    subs[i] = sub;
    total += sub;
  }

  if (opts.within >= 0) return finerCurve(poly, subs, evalCatmullH2, offH2, opts.within);
  if (!anySub) {
    return { pts: poly, sub: false, maxDs, maxZ };
  }

  const out = new Array(total);
  let ptr = 0;
  for (let i = 0; i < lim; i++) {
    const p1 = poly[i];
    const p2 = poly[open ? i + 1 : (i + 1) % m];
    const p0 = prevOf(poly, i, m, open, prevGhost, p1);
    const p3 = nextOf(poly, i, m, open, nextGhost, p2);
    const sub = subs[i];
    out[ptr++] = p1;
    for (let s = 1; s < sub; s++) {
      out[ptr++] = evalCatmullH2(p0, p1, p2, p3, s / sub);
    }
  }
  if (open) out[ptr] = poly[m - 1];

  let hiPrev = prevGhost;
  let hiNext = nextGhost;
  if (open && prevGhost && nextGhost && lim >= 2) {
    hiPrev = evalCatmullH2(prevGhost, poly[0], poly[1], poly[2], -1 / subs[0]);
    hiNext = evalCatmullH2(poly[m - 3], poly[m - 2], poly[m - 1], nextGhost, 1 + 1 / subs[lim - 1]);
  }

  copyStrandMeta(out, poly, open, hiPrev, hiNext);
  return { pts: out, sub: true, maxDs, maxZ };
}

const drawn = new WeakMap(), isOneLine = (a, b) => a.length === b.length && !a.open === !b.open && a.prev === b.prev && a.next === b.next && a.every((p, i) => p === b[i]);
/** The curve that a strand is drawn by in every picture (subdivideH2 with nothing asked), made once for the line of a stone and for the fill within it, which have the same points. (Known by the first of these) */
export function curveOf(poly) {
  const had = drawn.get(poly[0]);
  if (had && isOneLine(had.poly, poly)) return had.curve;
  const curve = subdivideH2(poly);
  drawn.set(poly[0], { poly, curve });
  return curve;
}

/**
 * Adaptively subdivide a closed or open Euclidean polyline in E^2 ([x, y, 1]) using centripetal Catmull-Rom
 * interpolation (alpha = 0.5) so non-uniform segment lengths never produce cusps or spikes. Returns { pts, sub }, and with opts.within what subdivideH2 does.
 */
export function subdivideE2(poly, opts = {}) {
  const maxSeg = opts.maxSeg ?? 0.03;
  const sagTarget = opts.sagTarget ?? 0.001;
  const maxSub = opts.maxSub ?? 8;

  const m = poly ? poly.length : 0;
  if (m < 3) return { pts: poly, sub: false, off: 0 };

  const open = !!poly.open;
  const prevGhost = poly.prev || null;
  const nextGhost = poly.next || null;
  const lim = open ? m - 1 : m;
  const subs = new Uint8Array(lim);

  let total = open ? 1 : 0;
  let anySub = false;

  for (let i = 0; i < lim; i++) {
    const p1 = poly[i];
    const p2 = poly[open ? i + 1 : (i + 1) % m];
    const p0 = prevOf(poly, i, m, open, prevGhost, p1);
    const p3 = nextOf(poly, i, m, open, nextGhost, p2);

    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    let sub = d > maxSeg ? Math.ceil(d / maxSeg) : 1;
    if (d > 1e-4) {
      const mid = evalCatmullE2(p0, p1, p2, p3, 0.5);
      const sag = Math.hypot(mid[0] - 0.5 * (p1[0] + p2[0]), mid[1] - 0.5 * (p1[1] + p2[1]));
      if (sag > sagTarget) {
        const sSag = Math.ceil(Math.sqrt(sag / sagTarget));
        if (sSag > sub) sub = sSag;
      }
    }
    if (sub > maxSub) sub = maxSub;
    if (sub > 1) anySub = true;
    subs[i] = sub;
    total += sub;
  }

  if (opts.within >= 0) return finerCurve(poly, subs, evalCatmullE2, offE2, opts.within);
  if (!anySub) return { pts: poly, sub: false };

  const out = new Array(total);
  let ptr = 0;
  for (let i = 0; i < lim; i++) {
    const p1 = poly[i];
    const p2 = poly[open ? i + 1 : (i + 1) % m];
    const p0 = prevOf(poly, i, m, open, prevGhost, p1);
    const p3 = nextOf(poly, i, m, open, nextGhost, p2);
    const sub = subs[i];
    out[ptr++] = p1;
    for (let s = 1; s < sub; s++) {
      out[ptr++] = evalCatmullE2(p0, p1, p2, p3, s / sub);
    }
  }
  if (open) out[ptr] = poly[m - 1];

  copyStrandMeta(out, poly, open, null, null);
  return { pts: out, sub: true };
}

/** Shared WeakMap cache for subdivided Euclidean polygons and their bounding radii. */
export function createSubE2Cache() {
  const ptsCache = new WeakMap();
  const radCache = new WeakMap();
  return {
    getPts(poly) {
      let pts = ptsCache.get(poly);
      if (!pts) { pts = subdivideE2(poly).pts; ptsCache.set(poly, pts); }
      return pts;
    },
    getRad(sp) {
      let r = radCache.get(sp);
      if (r === undefined) {
        r = 0;
        for (let i = 0; i < sp.length; i++) {
          const d = Math.hypot(sp[i][0], sp[i][1]);
          if (d > r) r = d;
        }
        radCache.set(sp, r);
      }
      return r;
    },
  };
}
