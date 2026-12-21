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
 * Adaptively subdivide a closed or open hyperbolic polyline on the hyperboloid H^2 using uniform Catmull-Rom
 * interpolation in R^{2,1} followed by Minkowski normalization.
 * Returns { pts, sub, maxDs, maxZ }.
 */
export function subdivideH2(poly, opts = {}) {
  const maxSeg = opts.maxSeg ?? 0.035;
  const sagTarget = opts.sagTarget ?? 0.0012;
  const maxSub = opts.maxSub ?? 16;

  const m = poly ? poly.length : 0;
  if (m < 3) {
    return { pts: poly, sub: false, maxDs: 0, maxZ: poly && poly[0] ? poly[0][2] : 1 };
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

/**
 * Adaptively subdivide a closed or open Euclidean polyline in E^2 ([x, y, 1]) using centripetal Catmull-Rom
 * interpolation (alpha = 0.5) so non-uniform segment lengths never produce cusps or spikes. Returns { pts, sub }.
 */
export function subdivideE2(poly, opts = {}) {
  const maxSeg = opts.maxSeg ?? 0.03;
  const sagTarget = opts.sagTarget ?? 0.001;
  const maxSub = opts.maxSub ?? 8;

  const m = poly ? poly.length : 0;
  if (m < 3) return { pts: poly, sub: false };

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
