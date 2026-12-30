// euclid-collars.js — the collar of each feature of a flat group: how far it reaches in every direction before it
// meets a neighbour's, by rays to the walls between them, its corners rounded.

import { AREA } from './flat.js';
import { TAU, OVERLAP, OWN, RING_N, ribOf, softenLoop, clipHalfPlane, farthest, finishCollar } from './sphere.js';
import { frameE, invE, modelOfEuclid } from './euclid-model.js';
import { latticeRange } from './euclid-scene.js';

const RIB_WIDE = 0.075;
const RIB_THIN = 0.011;
const BAND_N = 64;
const ROUND = 0.192;
const SOFT = 0.0765;
const RMAX = 5;

// ---------------------------------------------------------------------------------------------------------------
// Unified Euclidean ray-Voronoi engine

/** What was gathered last: a slider's picture asks twice for one state of the surface, for its print and for its marks. */
let asked = { word: '', made: new Map() };
/**
 * What lies round a feature within `rad` of it, as that sees it: { pts: [{ x, y, own }], lines: [{ nx, ny, c, own }] }, and the points once more by themselves (byWay), those of its own copies and the others, each as rays ask for them.
 */
function gatherNeighbors(m, F0, selfFeature, selfKind, rad) {
  const word = `${m.key}|${m.L}|${m.tw}`, name = `${selfFeature}|${selfKind}|${rad}|${F0}`;
  if (asked.word !== word) asked = { word, made: new Map() };
  if (!asked.made.has(name)) asked.made.set(name, gathered(m, F0, selfFeature, selfKind, rad));
  return asked.made.get(name);
}
function gathered(m, F0, selfFeature, selfKind, rad) {
  const Fi = invE(F0);
  const o = [F0[2], F0[5]];
  const { a0, na, b0, nb } = latticeRange(m, o, rad);
  const pts = [], lines = [];
  // (a line by its feature, its normal and how far off it is, in ten-thousandths, as one whole number)
  const seenL = new Set(), whole = (x) => Math.round(x * 1e4);
  // Each band site represents the straight line passing through (b.x + tx, b.y + ty) with tangent (cos b.ang, sin b.ang).
  const bands = m.bandSites.map((b) => {
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
    const dx = Fi[0] * ca + Fi[1] * sa, dy = Fi[3] * ca + Fi[4] * sa, dl = Math.hypot(dx, dy) || 1;
    return { b, nx: -(dy / dl), ny: dx / dl };
  });

  for (let i = a0 - na; i <= a0 + na; i++) {
    for (let j = b0 - nb; j <= b0 + nb; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0);
      const ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);

      for (const s of m.pointSites) {
        const px = s.x + tx, py = s.y + ty, x = Fi[0] * px + Fi[1] * py + Fi[2], y = Fi[3] * px + Fi[4] * py + Fi[5];
        const d2 = x * x + y * y;
        if (d2 > rad * rad) continue;
        if (selfKind === 'point' && d2 < 1e-10) continue;
        pts.push({ x, y, own: s.f === selfFeature });
      }

      // Deduplicate identical lines (since two-sided bands share the same line!).
      for (const { b, nx: nx0, ny: ny0 } of bands) {
        const px = b.x + tx, py = b.y + ty;
        // Normal n pointing toward the origin (or +y if through origin)
        let nx = nx0, ny = ny0;
        let off = nx * (Fi[0] * px + Fi[1] * py + Fi[2]) + ny * (Fi[3] * px + Fi[4] * py + Fi[5]);
        if (off < -1e-9 || (Math.abs(off) <= 1e-9 && (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) {
          nx = -nx; ny = -ny; off = -off;
        }
        // Ignore the feature's own base line (y = 0 in local band frame)
        if (selfKind === 'band' && Math.abs(off) < 1e-7 && Math.abs(nx) < 1e-7 && b.f === selfFeature) continue;
        if (off > rad) continue;
        const lKey = ((b.f * 20001 + whole(nx) + 10000) * 20001 + whole(ny) + 10000) * 2097152 + whole(off);
        if (seenL.has(lKey)) continue;
        seenL.add(lKey);
        lines.push({ nx, ny, c: off, own: b.f === selfFeature });
      }
    }
  }
  // (in order for rays alone, when the first one asks: a cell that is a polygon, as each is on o, has none)
  let ways = null;
  return { pts, lines, get byWay() { return (ways ??= [byWay(pts.filter((p) => p.own)), byWay(pts.filter((p) => !p.own))]); } };
}
/** Points by how far they lie from the middle, the nearest first: three numbers each, x, y and that. */
function byWay(pts) {
  const far = pts.map((p) => Math.hypot(p.x, p.y)), order = far.map((_, i) => i).sort((a, b) => far[a] - far[b]);
  return Float64Array.from(order.flatMap((i) => [pts[i].x, pts[i].y, far[i]]));
}

/**
 * Evaluate exact Euclidean Voronoi distance along a ray from (ax, ay) in unit direction (vx, vy)
 * against competing points `byWay` and lines `lines` (where line is { nx, ny, c } with nx*x + ny*y = c). → [to its own, to the others]
 */
function rayDistance(ax, ay, vx, vy, { byWay: [own, others], lines }) {
  const from = Math.hypot(ax, ay);
  let rOwn = nearestPoint(ax, ay, vx, vy, own, from), rOth = nearestPoint(ax, ay, vx, vy, others, from);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    // Signed distance from (ax, ay) to line ln: d = c - (nx*ax + ny*ay) (or flipped so d >= 0)
    let nx = ln.nx, ny = ln.ny, d = ln.c - (nx * ax + ny * ay);
    if (d < 0) { nx = -nx; ny = -ny; d = -d; }
    // Ray point (ax + r vx, ay + r vy) has distance |d - r*(nx*vx + ny*vy)| to the line.
    // Equidistant from foot (distance r) when d - r*(nx*vx + ny*vy) = r => r = d / (1 + nx*vx + ny*vy).
    const D = 1 + nx * vx + ny * vy;
    if (!(D > 1e-9)) continue;
    const r = d < 1e-12 ? 0 : d / D;
    if (ln.own) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; }
  }
  return [rOwn, rOth];
}
/** How far along the ray it is to where one of these points is as near as the ray's foot, which lies `from` from the middle. A point holds it back at half its way from the foot at the soonest: those that lie farther than that are not asked. */
function nearestPoint(ax, ay, vx, vy, pts, from) {
  let best = RMAX;
  for (let i = 0; i < pts.length && pts[i + 2] <= (2 * best + from) * (1 + 1e-9); i += 3) {
    const dx = pts[i] - ax, dy = pts[i + 1] - ay, B = dx * vx + dy * vy;
    if (!(B > 1e-9)) continue;
    const r = (dx * dx + dy * dy) / (2 * B);
    if (r < best) best = r;
  }
  return best;
}

/**
 * Ripple step for prints.js Ripples: a third of the radius of a disc with one feature's share of AREA.
 */
export function rippleStepEuclid(st) {
  const m = modelOfEuclid(st);
  if (m.rosette) return 0.25;
  if (m.frieze) return (m.L / 4) / 3;
  const active = m.features.filter((f) => f.siteKind !== 'none').length;
  return Math.sqrt(AREA / Math.max(1, active) / Math.PI) / 3;
}

function voronoiPolyE(pts, hold, overlap, big) {
  let poly = [];
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16;
    poly.push([big * Math.cos(a), big * Math.sin(a)]);
  }
  const sorted = pts.slice().sort((a, b) => (a.x * a.x + a.y * a.y) - (b.x * b.x + b.y * b.y));
  // (held: how far it goes by now. The wall to a neighbour that passes beyond that cuts nothing off, nor does any after it)
  let held = Infinity;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i], d = Math.hypot(p.x, p.y);
    if (!(d > 1e-9)) continue;
    if (held * (1 + 1e-9) < (Math.min(hold, overlap) * d) / 2) break;
    poly = clipHalfPlane(poly, p.x / d, p.y / d, ((p.own ? hold : overlap) * d) / 2, 0);
    if (poly.length < 3) break;
    held = farthest(poly);
  }
  // Each corner once. Where the walls of three neighbours meet in one point (a square cell on 442, a hexagon's on 632) the last of them cuts a hair off that corner or nothing, as the last digits have it, and a
  // side of no length left that corner sharp: until Thu 24 Dec 2026 a stone about a centre of order 4 had one round corner, or three, and no two copies of a tile the same stones.
  return poly.filter(([x, y], i) => { const [a, b] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - a, y - b) > 1e-6 * big; });
}

/**
 * Round every corner of a convex Euclidean polygon in arc-length space (preserving full length of elongated
 * cells like stretched `o` instead of collapsing tips with polar-angle Gaussian blur).
 */
function roundConvexPolyE(poly, segsPerCorner = 6, cornerFrac = 0.25) {
  const m = poly.length;
  if (m < 3) return poly.map(([x, y]) => [x, y, 1]);
  const edges = new Array(m);
  let minEdge = Infinity;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    edges[i] = { dx, dy, len, ux: len > 1e-12 ? dx / len : 0, uy: len > 1e-12 ? dy / len : 0 };
    if (len > 1e-9 && len < minEdge) minEdge = len;
  }
  const maxStep = Math.max(0.12, 0.35 * (Number.isFinite(minEdge) ? minEdge : 0.4));
  const out = [];
  const cornersA = new Array(m), cornersB = new Array(m);
  for (let i = 0; i < m; i++) {
    const prev = edges[(i + m - 1) % m], next = edges[i];
    const s = cornerFrac * Math.min(prev.len, next.len);
    const v = poly[i];
    cornersA[i] = [v[0] - s * prev.ux, v[1] - s * prev.uy];
    cornersB[i] = [v[0] + s * next.ux, v[1] + s * next.uy];
  }
  for (let i = 0; i < m; i++) {
    const A = cornersA[i], V = poly[i], B = cornersB[i];
    for (let k = 0; k <= segsPerCorner; k++) {
      const t = k / segsPerCorner, u = 1 - t;
      const x = u * u * A[0] + 2 * u * t * V[0] + t * t * B[0];
      const y = u * u * A[1] + 2 * u * t * V[1] + t * t * B[1];
      out.push([x, y, 1]);
    }
    const nxtA = cornersA[(i + 1) % m];
    const sLen = Math.hypot(nxtA[0] - B[0], nxtA[1] - B[1]);
    const subs = Math.min(24, Math.floor(sLen / maxStep));
    for (let k = 1; k < subs; k++) {
      const t = k / subs;
      out.push([B[0] + t * (nxtA[0] - B[0]), B[1] + t * (nxtA[1] - B[1]), 1]);
    }
  }
  return out;
}

/**
 * On a movable lattice a corner can split into two separated by an arbitrarily
 * short edge. Rounding each by a fraction of its shorter side would sharpen
 * both at once. Instead average the boundary over a fixed arc to either side.
 * This is the same quadratic at an isolated rectangular corner. The turns
 * still contribute when the two arcs overlap, and add up as the side vanishes.
 */
function roundSlidingCell(poly, radius) {
  const edges = [];
  let length = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x, y] = poly[i], next = poly[(i + 1) % poly.length];
    const dx = next[0] - x, dy = next[1] - y, len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    edges.push({ x, y, t: length, dx: dx / len, dy: dy / len });
    length += len;
  }
  const h = radius / 2;  // one quarter of the shorter side of a rectangle
  if (edges.length < 3 || !(h > 0 && h < length / 2)) return roundConvexPolyE(poly);
  const ivs = [];
  for (const edge of edges) {
    const a = edge.t - h, b = edge.t + h;
    if (a < 0) ivs.push([a + length, length], [0, b]);
    else if (b > length) ivs.push([a, length], [0, b - length]);
    else ivs.push([a, b]);
  }
  ivs.sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const [a, b] of ivs) {
    if (merged.length && a <= merged.at(-1)[1] + 1e-9) merged.at(-1)[1] = Math.max(merged.at(-1)[1], b);
    else merged.push([a, b]);
  }
  // Sample each merged curved interval uniformly (even count keeps an isolated corner's midpoint exact),
  // so two corners meeting across a tiny edge never emit double-knots or faceted bends.
  const wrapped = merged.length > 1 && merged[0][0] <= 1e-9 && merged.at(-1)[1] >= length - 1e-9;
  const arcs = wrapped ? [[merged.at(-1)[0], length + merged[0][1]], ...merged.slice(1, -1)] : merged;
  const step = h / 6;
  const ts = [];
  for (const [a, b] of arcs) {
    const span = b - a;
    const n = Math.min(256, Math.max(2, 2 * Math.round(span / (2 * step))));
    for (let k = 0; k <= n; k++) ts.push((a + (span * k) / n) % length);
  }
  ts.sort((a, b) => a - b);
  const out = [];
  let side = 0;
  function at(t) {
    if (t < edges[side].t) side = 0;
    while (side + 1 < edges.length && t >= edges[side + 1].t) side++;
    const e = edges[side];
    let x = e.x + e.dx * (t - e.t), y = e.y + e.dy * (t - e.t);
    // The mean of a straight segment is its midpoint. Each bend within
    // distance h adds the triangular excess of the new tangent over the old.
    let prev = edges.at(-1);
    for (const v of edges) {
      const d = Math.abs(t - v.t), span = h - Math.min(d, length - d);
      if (span > 0) {
        const weight = span * span / (4 * h);
        x += weight * (v.dx - prev.dx);
        y += weight * (v.dy - prev.dy);
      }
      prev = v;
    }
    out.push([x, y, 1]);
  }
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i], gap = (i + 1 < ts.length ? ts[i + 1] : length + ts[0]) - t;
    if (gap < 1e-6) continue;
    const n = Math.min(24, Math.max(1, Math.floor(gap / Math.max(0.12, 0.7 * radius))));
    for (let j = 0; j < n; j++) at((t + (gap * j) / n) % length);
  }
  return out;
}

/** Subdivide a raw convex Euclidean polygon to at least `minPts` points preserving exact vertices and edge midpoints. */
function subdividePolyE(poly, minPts = 72) {
  const m = poly.length;
  if (m < 3) return poly.map(([x, y]) => [x, y, 1]);
  const perEdge = Math.max(2, 2 * Math.ceil(minPts / (2 * m)));
  const out = [];
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    for (let k = 0; k < perEdge; k++) {
      const t = k / perEdge;
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1]);
    }
  }
  return out;
}

/** Ray distances from (0, 0) to a closed star-shaped polygon along n angles starting at phi0. */
function raysFromPolyE(poly, n, phi0) {
  const m = poly.length, out = new Array(n);
  for (let k = 0; k < n; k++) {
    const a = phi0 + (TAU * k) / n, dx = Math.cos(a), dy = Math.sin(a);
    let best = RMAX;
    for (let i = 0; i < m; i++) {
      const p0 = poly[i], p1 = poly[(i + 1) % m];
      const ex = p1[0] - p0[0], ey = p1[1] - p0[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (p0[0] * ey - p0[1] * ex) / den, u = (p0[0] * dy - p0[1] * dx) / den;
      if (t > 0 && u >= -1e-7 && u <= 1 + 1e-7 && t < best) best = t;
    }
    out[k] = best;
  }
  return out;
}

/**
 * Compute collars / Voronoi cells for all features of `st`, compatible with prints.js (`ringOf`,
 * `pebbleOf`, `rippleOf`) and disc.js.
 * Returns an array indexed by feature `f` (`0 .. features.length - 1`).
 */
export function collarsEuclid(st, overlap = OVERLAP, starts = null, opts = {}) {
  const m = modelOfEuclid(st);
  const own = opts.own === undefined ? OWN : opts.own;
  const hold = Math.min(own, overlap);
  const raw = !!opts.raw;
  const make = opts.make || null;
  const searchR = m.frieze ? 3 * m.L : 3.5 * Math.max(Math.hypot(m.v1[0], m.v1[1]), Math.hypot(m.v2[0], m.v2[1]));

  return m.features.map((feat, f) => {
    if (feat.siteKind === 'none') return null;

    if (feat.siteKind === 'point') {
      const s0 = m.pointSites.find((s) => s.f === f);
      if (!s0) return null;
      const F0 = frameE(s0.x, s0.y, s0.ang, s0.flip);
      const round = gatherNeighbors(m, F0, f, 'point', searchR), { pts, lines } = round;
      const ord = feat.order && Number.isFinite(feat.order) ? feat.order : 1;
      const phi0 = (starts && (Array.isArray(starts) ? starts[f] : starts[feat.key])) || 0;
      let minOwn = RMAX, minOth = RMAX;
      if (lines.length === 0 && pts.length >= 3) {
        for (let i = 0; i < pts.length; i++) {
          const d = Math.hypot(pts[i].x, pts[i].y) / 2;
          if (pts[i].own) { if (d < minOwn) minOwn = d; } else if (d < minOth) minOth = d;
        }
        const room = { own: minOwn, oth: minOth, hold, overlap };
        const clipped = voronoiPolyE(pts, hold, overlap, Math.max(RMAX, searchR));
        const rounded = raw ? subdividePolyE(clipped, RING_N)
          : st.dim ? roundSlidingCell(clipped, Math.min(hold * minOwn, overlap * minOth))
          : roundConvexPolyE(clipped);
        if (make) {
          const n = ord * Math.max(1, Math.round((ord === 1 ? 144 : RING_N) / ord));
          const w = TAU / n;
          const rs = raysFromPolyE(clipped, n, phi0);
          const roundRs = raw ? rs : raysFromPolyE(rounded, n, phi0);
          return make({
            kind: 'cone', key: feat.key, order: ord, n, open: false, rs,
            round: () => roundRs.slice(),
            gap: (r) => w * r,
            reach: (r) => r,
            pt: (k, r) => { const a = phi0 + w * k; return [r * Math.cos(a), r * Math.sin(a), 1]; },
          });
        }
        let reach = 0, perim = 0;
        for (let i = 0; i < rounded.length; i++) {
          const a = rounded[i], b = rounded[(i + 1) % rounded.length];
          const rr = Math.hypot(a[0], a[1]);
          if (rr > reach) reach = rr;
          perim += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
        rounded.open = false;
        rounded.reach = reach;
        rounded.room = room;
        rounded.rib = ribOf(room, overlap, own);
        rounded.fine = true;
        rounded.h = perim / Math.max(1, rounded.length);
        return rounded;
      }
      const n = ord * Math.max(1, Math.round(RING_N / ord)), w = TAU / n, rs = new Array(n);
      for (let k = 0; k < n; k++) {
        const a = phi0 + w * k, [rOwn, rOth] = rayDistance(0, 0, Math.cos(a), Math.sin(a), round);
        if (rOwn < minOwn) minOwn = rOwn;
        if (rOth < minOth) minOth = rOth;
        rs[k] = Math.min(hold * rOwn, overlap * rOth);
      }
      const blur = ((ROUND * n) / TAU) ** 2;
      const col = finishCollar({
        kind: 'cone', key: feat.key, order: ord, n, open: false, rs,
        round: (a) => (raw ? a.slice() : softenLoop(a, blur, false)),
        gap: (r) => w * r, reach: (r) => r,
        pt: (k, r) => { const a = phi0 + w * k; return [r * Math.cos(a), r * Math.sin(a), 1]; },
        room: { own: minOwn, oth: minOth, hold, overlap }, overlap, own, ribWide: RIB_WIDE, ribThin: RIB_THIN, make,
      });
      if (!make) col.h = w * 0.7 * col.reach;
      return col;
    }

    const b0 = m.bandSites.find((b) => b.f === f);
    if (!b0) return null;
    const F0 = frameE(b0.x, b0.y, b0.ang, b0.flip), round = gatherNeighbors(m, F0, f, 'band', searchR);
    const N = BAND_N, span = b0.span, h = span / N, u0 = -0.5 * span, rs = new Array(N + (b0.bounded ? 1 : 0));
    let minOwn = RMAX, minOth = RMAX;
    for (let k = 0; k < rs.length; k++) {
      const [rOwn, rOth] = rayDistance(u0 + k * h, 0, 0, 1, round);
      if (rOwn > 1e-6 && rOwn < minOwn) minOwn = rOwn;
      if (rOth > 1e-6 && rOth < minOth) minOth = rOth;
      rs[k] = Math.min(hold * rOwn, overlap * rOth);
    }
    const blur = (SOFT / h) ** 2, pt = (k, r) => [u0 + k * h, r, 1];
    const roundFn = (a) => (raw ? a.slice() : softenLoop(a, blur, b0.bounded));
    const col = finishCollar({
      kind: 'band', key: feat.key, n: N, open: true, rs: make && b0.bounded ? rs.slice(0, N) : rs,
      round: roundFn, gap: () => h, reach: (r) => r, pt,
      room: { own: minOwn, oth: minOth, hold, overlap }, overlap, own, ribWide: RIB_WIDE, ribThin: RIB_THIN, make,
      extra: { i0: 0, floor: 0 }, bounded: b0.bounded,
      polyExtra: make ? null : { h, i0: 0 },
    });
    if (!make && !b0.bounded) {
      const sm = roundFn(rs);
      col.prev = pt(-1, sm[N - 1]);
      col.next = pt(N + 1, sm[1 % N]);
    }
    return col;
  });
}
