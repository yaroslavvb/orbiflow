// subtiling.js — "Quotient" layer: sub-tiling by a symmetric quotient.
//
// Fills hyperbolic, Euclidean, and spherical orbifolds (especially large-area surfaces such as oo, ooo, oooo,
// ooooooo, o∞∞∞, and fff whose internal pairs of pants carry no cones or ports) with a Γ-invariant reflection-quotient
// geodesic sub-tiling.
//
// On hyperbolic surfaces, scene(model, R) already exposes `sc.tiles`: every visible copy `{ y, par, M }` of each
// half-pants polygon `geo.hex[y]`. Subdividing a convex polygon (V_0..V_{m-1}) from its hyperbolic center O to its
// vertices V_i and edge midpoints E_i = mid(V_i, V_{i+1}) produces 2m triangles that alternate parity across every
// interior ray, every reflection seam/mirror (where `par` flips 0 <-> 1), AND every orientation-preserving cuff
// (where ROT_PI about E_i swaps V_i <-> V_{i+1}). Setting `out.byTile = true` lets both WebGL2 (chain-gl) and 2D
// (disc-paint-2d) instance those pre-centered sub-tiles natively with full One Shutter motion blur and zero new shaders.
//
// When a rigid 1-pants triangle cover is at its default geometry, exact symmetric triangle quotient subdivisions
// eliminate arbitrary fan diagonals.

import { I3, ORIGIN, apply, dist, mdot, mul, unitPt } from './hyp.js';
import { featuresOf } from './model.js';
import { collars, rims } from './pattern.js';

/**
 * Six harmonious, colorblind-friendly [lightHex, deepHex] stained-glass pairs.
 * Adjacent sub-triangles strictly alternate lightHex <-> deepHex across every ray, seam, mirror, and cuff.
 * On multi-pants hyperbolic surfaces, each pair of pants (area 2π) takes its own hue pair so the decomposition is legible.
 */
export const QUOTIENT_PALETTE = Object.freeze([
  Object.freeze(['#4A89B8', '#1F5580']), // cerulean
  Object.freeze(['#44A08C', '#1D6B5B']), // teal
  Object.freeze(['#D99445', '#A35E18']), // ochre
  Object.freeze(['#C46B6B', '#873A3A']), // terracotta
  Object.freeze(['#8869B0', '#543A78']), // plum
  Object.freeze(['#7AA36B', '#486C3B']), // sage
]);

const SUB_EDGE_RIB = 0.008;
const SUB_EDGE_WMAX = 1.6;
const BOUND_RIB = 0.014;
const BOUND_WMAX = 2.6;
const SEG_SAMPLES_FILL = 5;
const SEG_SAMPLES_LINE = 4;

/** Exact hyperbolic midpoint of two unit hyperboloid points. */
function hypMid(a, b) {
  const sx = a[0] + b[0], sy = a[1] + b[1], sz = a[2] + b[2];
  const nn = sz * sz - sx * sx - sy * sy;
  if (!(nn > 1e-18)) return null;
  const k = 1 / Math.sqrt(nn);
  return [sx * k, sy * k, sz * k];
}

/** Exact hyperbolic barycenter of an array of unit hyperboloid points. */
function hypCentroid(pts) {
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p) continue;
    sx += p[0]; sy += p[1]; sz += p[2];
  }
  const nn = sz * sz - sx * sx - sy * sy;
  if (!(nn > 1e-18)) return ORIGIN.slice();
  const k = 1 / Math.sqrt(nn);
  return [sx * k, sy * k, sz * k];
}

/** Sample a hyperbolic geodesic segment from `a` to `b` into `steps + 1` unit hyperboloid points. */
export function sampleHypSeg(a, b, steps = SEG_SAMPLES_LINE) {
  const ch = -mdot(a, b);
  if (!(ch > 1 + 1e-10)) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out.push(unitPt([a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t]));
    }
    return out;
  }
  const d = Math.acosh(ch);
  const sh = Math.sinh(d);
  if (!(sh > 1e-12) || !Number.isFinite(sh)) {
    return [a.slice(), b.slice()];
  }
  const out = new Array(steps + 1);
  out[0] = [a[0], a[1], a[2]];
  out[steps] = [b[0], b[1], b[2]];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const w0 = Math.sinh((1 - t) * d) / sh;
    const w1 = Math.sinh(t * d) / sh;
    out[i] = [w0 * a[0] + w1 * b[0], w0 * a[1] + w1 * b[1], w0 * a[2] + w1 * b[2]];
  }
  return out;
}

/** Ensure valid non-degenerate point triples in the Poincaré disc and return signed area. */
function triSignedAreaDisc(a, b, c) {
  const wa = 1 / (1 + a[2]), wb = 1 / (1 + b[2]), wc = 1 / (1 + c[2]);
  const ax = a[0] * wa, ay = a[1] * wa;
  const bx = b[0] * wb, by = b[1] * wb;
  const cx = c[0] * wc, cy = c[1] * wc;
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/**
 * Build a filled hyperbolic triangle strand `(a, b, c)` with densely sampled geodesic edges so Catmull-Rom smoothing
 * inside `buildHypFillMeshData` hugs the straight hyperbolic sides and sharp corners without leaving wedges.
 */
function hypTriFillStrand(a, b, c, color, flipColor, segs = SEG_SAMPLES_FILL) {
  const dAB = dist(a, b), dBC = dist(b, c), dCA = dist(c, a);
  if (!(dAB > 1e-5 && dBC > 1e-5 && dCA > 1e-5)) return null;
  const signed = triSignedAreaDisc(a, b, c);
  if (!(Math.abs(signed) > 1e-8)) return null;
  let v0 = a, v1 = b, v2 = c;
  if (signed < 0) { v1 = c; v2 = b; }

  const pts = [];
  const pushEdge = (p, q) => {
    const seg = sampleHypSeg(p, q, segs);
    // Keep corners crisp under closed Catmull-Rom subdivision by adding near-corner anchors.
    const d = dist(p, q);
    if (d > 1e-3 && segs >= 3) {
      const sh = Math.sinh(d);
      const tA = 0.04, tB = 0.96;
      const near = (t) => {
        const w0 = Math.sinh((1 - t) * d) / sh, w1 = Math.sinh(t * d) / sh;
        return [w0 * p[0] + w1 * q[0], w0 * p[1] + w1 * q[1], w0 * p[2] + w1 * q[2]];
      };
      pts.push(seg[0], near(tA));
      for (let i = 1; i < seg.length - 1; i++) pts.push(seg[i]);
      pts.push(near(tB));
    } else {
      for (let i = 0; i < seg.length - 1; i++) pts.push(seg[i]);
    }
  };
  pushEdge(v0, v1);
  pushEdge(v1, v2);
  pushEdge(v2, v0);
  if (pts.length < 3) return null;

  let maxZ = 1;
  for (let i = 0; i < pts.length; i++) if (pts[i][2] > maxZ) maxZ = pts[i][2];
  const reach = Math.acosh(Math.max(1, maxZ));
  return Object.assign(pts, {
    open: false,
    look: 'fill',
    color,
    flipColor,
    reach,
    h: Math.max(dAB, dBC, dCA) / Math.max(1, segs),
  });
}

/** Build an open hyperbolic geodesic line strand from `a` to `b`. */
export function hypLineStrand(a, b, { look = 'edge', rib = SUB_EDGE_RIB, wmax = SUB_EDGE_WMAX, color = null, segs = SEG_SAMPLES_LINE } = {}) {
  const d = dist(a, b);
  if (!(d > 1e-5)) return null;
  const pts = sampleHypSeg(a, b, segs);
  let maxZ = 1;
  for (let i = 0; i < pts.length; i++) if (pts[i][2] > maxZ) maxZ = pts[i][2];
  const obj = {
    open: true,
    look,
    rib,
    wmax,
    reach: Math.acosh(Math.max(1, maxZ)),
    h: d / segs,
  };
  if (color) obj.color = color;
  return Object.assign(pts, obj);
}

/** Maximum hyperbolic distance from ORIGIN across a list of unit hyperboloid points. */
function maxReachOf(pts) {
  let maxZ = 1;
  for (let i = 0; i < pts.length; i++) if (pts[i] && pts[i][2] > maxZ) maxZ = pts[i][2];
  return Math.acosh(Math.max(1, maxZ));
}

/**
 * Push 2-colored reflection-quotient subdivision of a convex hyperbolic polygon `(verts, center)`:
 *   - 2m alternating triangles `(O, E_{i-1}, V_i)` [light/deep] and `(O, V_i, E_i)` [deep/light]
 *   - thin interior rays `O -> V_i` and `O -> E_i` (`look: 'edge'`)
 *   - slightly stronger boundary segments `V_i -> V_{i+1}` (`look: 'plain'`)
 * Returns the strand array with `.strands = true` and `.reach`.
 */
function subdivideHypPolygon(verts, center, lightHex, deepHex, opts = {}) {
  const m = verts.length;
  const strands = [];
  if (m < 3) return Object.assign(strands, { strands: true, reach: 0 });
  const mids = new Array(m);
  for (let i = 0; i < m; i++) mids[i] = hypMid(verts[i], verts[(i + 1) % m]);
  const lineCol = opts.lineColor || deepHex;
  const boundCol = opts.boundColor || null;
  const boundRib = opts.boundRib ?? BOUND_RIB;
  const boundWmax = opts.boundWmax ?? BOUND_WMAX;
  const subRib = opts.subRib ?? SUB_EDGE_RIB;
  const subWmax = opts.subWmax ?? SUB_EDGE_WMAX;
  const fillSegs = opts.fillSegs ?? SEG_SAMPLES_FILL;
  const lineSegs = opts.lineSegs ?? SEG_SAMPLES_LINE;
  const emitBoundary = opts.emitBoundary !== false;
  const parityOffset = opts.parityOffset | 0;

  // Fill pass first (so ribs & boundaries draw cleanly on top in 2D and WebGL2).
  for (let i = 0; i < m; i++) {
    const v = verts[i];
    const ePrev = mids[(i - 1 + m) % m];
    const eNext = mids[i];
    if (ePrev) {
      const c0 = (parityOffset & 1) ? deepHex : lightHex;
      const f0 = (parityOffset & 1) ? lightHex : deepHex;
      const tri = hypTriFillStrand(center, ePrev, v, c0, f0, fillSegs);
      if (tri) strands.push(tri);
    }
    if (eNext) {
      const c1 = (parityOffset & 1) ? lightHex : deepHex;
      const f1 = (parityOffset & 1) ? deepHex : lightHex;
      const tri = hypTriFillStrand(center, v, eNext, c1, f1, fillSegs);
      if (tri) strands.push(tri);
    }
  }
  // Interior sub-tile rays.
  for (let i = 0; i < m; i++) {
    const rayV = hypLineStrand(center, verts[i], { look: 'edge', rib: subRib, wmax: subWmax, color: lineCol, segs: lineSegs });
    if (rayV) strands.push(rayV);
    if (mids[i]) {
      const rayE = hypLineStrand(center, mids[i], { look: 'edge', rib: subRib, wmax: subWmax, color: lineCol, segs: lineSegs });
      if (rayE) strands.push(rayE);
    }
  }
  // Outer parent-tile boundary lines.
  if (emitBoundary) {
    for (let i = 0; i < m; i++) {
      const edge = hypLineStrand(verts[i], verts[(i + 1) % m], {
        look: 'plain',
        rib: boundRib,
        wmax: boundWmax,
        color: boundCol || lineCol,
        segs: lineSegs,
      });
      if (edge) strands.push(edge);
    }
  }

  return Object.assign(strands, { strands: true, reach: maxReachOf(verts.concat([center])) });
}

/**
 * Exact altitude bisection + light/dark coloring for an isosceles hyperbolic triangle `(apex, base0, base1)`.
 * Splits along the geodesic from `apex` to `mid(base0, base1)`, giving 2 right triangles (and if `depth > 0`,
 * subdivides each right triangle from its barycenter for crisp visual richness on large triangles).
 */
function subdivideIsoscelesTriangle(apex, base0, base1, lightHex, deepHex, opts = {}) {
  const mBase = hypMid(base0, base1);
  if (!mBase) return subdivideHypPolygon([apex, base0, base1], hypCentroid([apex, base0, base1]), lightHex, deepHex, opts);
  const strands = [];
  const lineCol = opts.lineColor || deepHex;
  const boundCol = opts.boundColor || lineCol;
  const t0 = hypTriFillStrand(apex, base0, mBase, lightHex, deepHex, SEG_SAMPLES_FILL);
  const t1 = hypTriFillStrand(apex, mBase, base1, deepHex, lightHex, SEG_SAMPLES_FILL);
  if (t0) strands.push(t0);
  if (t1) strands.push(t1);
  const alt = hypLineStrand(apex, mBase, { look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: lineCol, segs: SEG_SAMPLES_LINE });
  if (alt) strands.push(alt);
  const sides = [[apex, base0], [base0, base1], [base1, apex]];
  for (const [a, b] of sides) {
    const e = hypLineStrand(a, b, { look: 'plain', rib: BOUND_RIB, wmax: BOUND_WMAX, color: boundCol, segs: SEG_SAMPLES_LINE });
    if (e) strands.push(e);
  }
  return Object.assign(strands, { strands: true, reach: maxReachOf([apex, base0, base1]) });
}

/** Order signature of a 1-pants triangle (cone/corner/cusp orders, sorted). */
function triangleOrders(st) {
  if (!st || st.pants.length !== 1 || st.H || st.X || st.F || st.halfFunnels) return null;
  if (st.mirrorDouble === 'poly' && (st.corners || []).length === 3) {
    return { orders: st.corners.slice(), mirror: true };
  }
  if (!st.mirrorDouble && (st.B || 0) === 0 && (st.orders || []).length === 3) {
    return { orders: st.orders.slice(), mirror: false };
  }
  return null;
}

/** Check if an array of 3 orders has an exact isosceles pair `[a, b, c]` and return apex index, or `-1`. */
function isoscelesApexIndex(orders) {
  const [a, b, c] = orders;
  if (a === b && b === c) return -1; // equilateral -> 6-fold barycentric
  if (b === c) return 0;
  if (a === c) return 1;
  if (a === b) return 2;
  return -1;
}

/** Build a feature-keyed quotient sub-tiling for elementary hyperbolic cylinders (`ff`, `fx`, `f*`). */
function subtilingElementary(model) {
  const [lightHex, deepHex] = QUOTIENT_PALETTE[0];
  return rims(model, {}, 1, {
    own: 1,
    make: (info) => {
      const { n, rs, open } = info;
      const strands = [];
      if (n < 2) return Object.assign(strands, { strands: true, reach: 0 });
      const steps = Math.max(4, Math.min(12, Math.floor(n / 2)));
      const innerR = 0.0;
      const stepN = n / steps;
      for (let i = 0; i < steps; i++) {
        const k0 = i * stepN, k1 = (i + 1) * stepN, km = 0.5 * (k0 + k1);
        const r0 = Math.max(0.08, rs[Math.min(n - 1, Math.round(k0))] * 0.96);
        const r1 = Math.max(0.08, rs[Math.min(n - 1, Math.round(k1))] * 0.96);
        const rm = Math.max(0.08, rs[Math.min(n - 1, Math.round(km))] * 0.96);
        const p0 = info.pt(k0, innerR);
        const p1 = info.pt(k1, innerR);
        const q0 = info.pt(k0, r0);
        const q1 = info.pt(k1, r1);
        const qm = info.pt(km, rm);
        const tA = hypTriFillStrand(p0, q0, qm, lightHex, deepHex, 2);
        const tB = hypTriFillStrand(p0, qm, p1, deepHex, lightHex, 2);
        const tC = hypTriFillStrand(p1, qm, q1, lightHex, deepHex, 2);
        if (tA) strands.push(tA);
        if (tB) strands.push(tB);
        if (tC) strands.push(tC);
        const l0 = hypLineStrand(p0, qm, { look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex, segs: 2 });
        const l1 = hypLineStrand(p1, qm, { look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex, segs: 2 });
        const b0 = hypLineStrand(q0, q1, { look: 'plain', rib: BOUND_RIB, wmax: BOUND_WMAX, color: deepHex, segs: 2 });
        if (l0) strands.push(l0);
        if (l1) strands.push(l1);
        if (b0) strands.push(b0);
        if (open && i === 0) {
          const e0 = hypLineStrand(p0, q0, { look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex, segs: 2 });
          if (e0) strands.push(e0);
        }
      }
      return Object.assign(strands, { strands: true, reach: info.reach(Math.max(0.1, ...rs)) });
    },
  });
}

/**
 * Hyperbolic quotient sub-tiling indexed by pants polygon (`out.byTile = true`), except for elementary cylinders
 * (`ff`, `fx`, `f*`) which return a feature-keyed map.
 */
function subtilingHyperbolic(model) {
  const { st, geo } = model;
  if (!st || !geo) return [];
  if (st.elementary) return subtilingElementary(model);

  const P = st.pants.length;
  const out = new Array(P);
  out.byTile = true;

  // 1. Exact 1-pants triangle cover (equilateral -> 6-fold barycentric, isosceles -> altitude bisection).
  const tri = triangleOrders(st);
  if (tri && geo.hex[0] && geo.hex[0].verts.length === 3) {
    const H0 = geo.hex[0];
    const Ci0 = geo.Ci[0] || I3;
    const verts = H0.verts.map((v) => unitPt(apply(Ci0, v)));
    const center = hypCentroid(verts);
    const [lightHex, deepHex] = QUOTIENT_PALETTE[0];
    const apex = isoscelesApexIndex(tri.orders);
    out[0] = apex >= 0
      ? subdivideIsoscelesTriangle(verts[apex], verts[(apex + 1) % 3], verts[(apex + 2) % 3], lightHex, deepHex, { lineColor: deepHex })
      : subdivideHypPolygon(verts, center, lightHex, deepHex, { lineColor: deepHex });
    return out;
  }

  // 2. General reflection-quotient subdivision on every pants polygon geo.hex[y] (handles, cusps, funnels, crosscaps, crowns).
  let totalFills = 0;
  for (let y = 0; y < P; y++) {
    const H = geo.hex[y];
    if (!H || !H.verts || H.verts.length < 3) {
      out[y] = Object.assign([], { strands: true, reach: 0 });
      continue;
    }
    const Ci = geo.Ci[y] || I3;
    const verts = H.verts.map((v) => unitPt(apply(Ci, v)));
    const center = ORIGIN.slice();
    const [lightHex, deepHex] = QUOTIENT_PALETTE[y % QUOTIENT_PALETTE.length];
    const tile = subdivideHypPolygon(verts, center, lightHex, deepHex, {
      lineColor: deepHex,
      boundColor: deepHex,
      boundRib: BOUND_RIB,
      boundWmax: BOUND_WMAX,
    });
    for (let i = 0; i < tile.length; i++) if (tile[i].look === 'fill') totalFills++;
    out[y] = tile;
  }
  // Zero-area waist degenerates (such as 22f, whose two order-2 cones sit on the funnel cuff) fall back to strip triangles.
  if (totalFills === 0) return subtilingElementary(model);
  return out;
}

/** Build a Euclidean Voronoi-cell reflection-quotient subdivision from `collars` `info`. */
function subtileCellE(info, paletteIdx = 0) {
  const { n, rs, open } = info;
  const [lightHex, deepHex] = QUOTIENT_PALETTE[paletteIdx % QUOTIENT_PALETTE.length];
  const strands = [];
  if (n < 3) return Object.assign(strands, { strands: true, reach: 0 });
  const center = [0, 0, 1];
  // Use a clean angular decimation (multiple of order if available) so triangles stay bold and crisp.
  const order = Math.max(1, info.order || 1);
  const kBase = order > 1 ? order * (order <= 3 ? 2 : 1) : 6;
  const count = open ? Math.max(3, Math.min(6, Math.round(n / 6))) : Math.max(4, Math.min(16, kBase));
  const step = n / count;
  const verts = new Array(open ? count + 1 : count);
  for (let i = 0; i < verts.length; i++) {
    const idx = Math.min(n - 1, Math.round(i * step));
    const r = Math.max(0.01, rs[open ? idx : idx % n]);
    verts[i] = info.pt(open ? idx : idx % n, r);
  }
  const lim = open ? count : count;
  for (let i = 0; i < lim; i++) {
    const a = verts[i];
    const b = verts[open ? i + 1 : (i + 1) % count];
    const mid = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 1];
    const t0 = [center, a, mid];
    const t1 = [center, mid, b];
    const tri0 = Object.assign(t0, { open: false, look: 'fill', color: lightHex, flipColor: deepHex });
    const tri1 = Object.assign(t1, { open: false, look: 'fill', color: deepHex, flipColor: lightHex });
    strands.push(tri0, tri1);
    strands.push(Object.assign([center, a], { open: true, look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex }));
    strands.push(Object.assign([center, mid], { open: true, look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex }));
    strands.push(Object.assign([a, b], { open: true, look: 'plain', rib: BOUND_RIB, wmax: BOUND_WMAX, color: deepHex }));
  }
  if (open && verts.length >= 2) {
    strands.push(Object.assign([center, verts[verts.length - 1]], { open: true, look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deepHex }));
  }
  let top = 0;
  for (let i = 0; i < rs.length; i++) if (rs[i] > top) top = rs[i];
  return Object.assign(strands, { strands: true, reach: info.reach(top) });
}

/** Euclidean quotient sub-tiling across all 17 wallpapers and 7 friezes (rosettes return []). */
function subtilingEuclid(model, starts) {
  if (model.euclid && model.st && model.st.rosette) return [];
  let idx = 0;
  return collars(model, 1, starts, {
    own: 1,
    make: (info) => subtileCellE(info, idx++),
  });
}

/** Normalize a 3D sphere vector to unit length. */
function sNorm(v) {
  const L = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / L, v[1] / L, v[2] / L];
}

/** Spherical Voronoi-cell reflection-quotient subdivision from `collars` `info`. */
function subtileCellS(info, paletteIdx = 0) {
  const { n, rs, open } = info;
  const [lightHex, deepHex] = QUOTIENT_PALETTE[paletteIdx % QUOTIENT_PALETTE.length];
  const strands = [];
  if (n < 3) return Object.assign(strands, { strands: true, reach: 0 });
  const center = sNorm(info.pt(0, 0));
  const order = Math.max(1, info.order || 1);
  const kBase = order > 1 ? order * (order <= 2 ? 4 : order <= 3 ? 2 : 1) : 12;
  const count = Math.max(6, Math.min(24, open ? Math.max(4, Math.round(n / 4)) : kBase));
  const step = n / count;
  const verts = new Array(open ? count + 1 : count);
  for (let i = 0; i < verts.length; i++) {
    const idx = Math.min(n - 1, Math.round(i * step));
    const r = Math.min(Math.PI * 0.48, Math.max(0.02, rs[open ? idx : idx % n]));
    verts[i] = sNorm(info.pt(open ? idx : idx % n, r));
  }
  for (let i = 0; i < count; i++) {
    const a = verts[i];
    const b = verts[open ? i + 1 : (i + 1) % count];
    const mid = sNorm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    // Sample midpoint along each edge slightly so spherical triangles hug great circles.
    const ca = sNorm([center[0] + a[0], center[1] + a[1], center[2] + a[2]]);
    const cm = sNorm([center[0] + mid[0], center[1] + mid[1], center[2] + mid[2]]);
    const cb = sNorm([center[0] + b[0], center[1] + b[1], center[2] + b[2]]);
    const tri0 = Object.assign([center, ca, a, mid, cm], { open: false, look: 'fill', color: lightHex, flipColor: deepHex });
    const tri1 = Object.assign([center, cm, mid, b, cb], { open: false, look: 'fill', color: deepHex, flipColor: lightHex });
    strands.push(tri0, tri1);
    strands.push(Object.assign([center, ca, a], { open: true, look: 'edge', rib: 0.012, wmax: 1.8, color: deepHex }));
    strands.push(Object.assign([center, cm, mid], { open: true, look: 'edge', rib: 0.012, wmax: 1.8, color: deepHex }));
    strands.push(Object.assign([a, mid, b], { open: true, look: 'plain', rib: 0.018, wmax: 2.6, color: deepHex }));
  }
  if (open && verts.length >= 2) {
    const last = verts[verts.length - 1];
    const cl = sNorm([center[0] + last[0], center[1] + last[1], center[2] + last[2]]);
    strands.push(Object.assign([center, cl, last], { open: true, look: 'edge', rib: 0.012, wmax: 1.8, color: deepHex }));
  }
  let top = 0;
  for (let i = 0; i < rs.length; i++) if (rs[i] > top) top = rs[i];
  return Object.assign(strands, { strands: true, reach: info.reach(top) });
}

/** Exact octahedral ∗432 quotient covering all 8 octants of S² (48 alternating spherical triangles). */
function octahedralQuotientStrands() {
  const [lightHex, deepHex] = QUOTIENT_PALETTE[0];
  const strands = [];
  const sampleArc = (p, q, steps = 4) => {
    const out = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out[i] = sNorm([p[0] * (1 - t) + q[0] * t, p[1] * (1 - t) + q[1] * t, p[2] * (1 - t) + q[2] * t]);
    }
    return out;
  };
  const fills = [];
  const subEdges = [];
  const boundEdges = [];
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      for (const sz of [1, -1]) {
        const X = [sx, 0, 0];
        const Y = [0, sy, 0];
        const Z = [0, 0, sz];
        // Outward CCW winding around the octant centroid.
        const [a, b, c] = (sx * sy * sz > 0) ? [X, Y, Z] : [X, Z, Y];
        const O = sNorm([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]);
        const mAB = sNorm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        const mBC = sNorm([b[0] + c[0], b[1] + c[1], b[2] + c[2]]);
        const mCA = sNorm([c[0] + a[0], c[1] + a[1], c[2] + a[2]]);
        const ring = [a, mAB, b, mBC, c, mCA];
        for (let i = 0; i < 6; i++) {
          const p = ring[i];
          const q = ring[(i + 1) % 6];
          const op = sNorm([O[0] + p[0], O[1] + p[1], O[2] + p[2]]);
          const pq = sNorm([p[0] + q[0], p[1] + q[1], p[2] + q[2]]);
          const qo = sNorm([q[0] + O[0], q[1] + O[1], q[2] + O[2]]);
          const col = (i & 1) === 0 ? lightHex : deepHex;
          const flip = (i & 1) === 0 ? deepHex : lightHex;
          fills.push(Object.assign([O, op, p, pq, q, qo], { open: false, look: 'fill', color: col, flipColor: flip }));
          subEdges.push(Object.assign(sampleArc(O, p, 3), { open: true, look: 'edge', rib: 0.012, wmax: 1.8, color: deepHex }));
        }
        boundEdges.push(
          Object.assign(sampleArc(a, b, 4), { open: true, look: 'plain', rib: 0.018, wmax: 2.6, color: deepHex }),
          Object.assign(sampleArc(b, c, 4), { open: true, look: 'plain', rib: 0.018, wmax: 2.6, color: deepHex }),
          Object.assign(sampleArc(c, a, 4), { open: true, look: 'plain', rib: 0.018, wmax: 2.6, color: deepHex }),
        );
      }
    }
  }
  strands.push(...fills, ...subEdges, ...boundEdges);
  return Object.assign(strands, { strands: true, reach: Math.PI });
}

/** Spherical quotient sub-tiling across all spherical orbifolds including bare sphere `1`. */
function subtilingSphere(model, starts) {
  if (model.st && model.st.spec && (model.st.spec.trivial || model.st.spec.sig === '1')) {
    return [octahedralQuotientStrands()];
  }
  let idx = 0;
  return collars(model, 1, starts, {
    own: 1,
    make: (info) => subtileCellS(info, idx++),
  });
}

/**
 * Compute the "Quotient" layer sub-tiling for any orbifold model (`H`, `E`, `S`, or `B`).
 * For non-elementary hyperbolic surfaces, returns a pants-indexed array with `.byTile = true`.
 * For elementary hyperbolic cylinders (`ff`, `fx`, `f*`), returns a feature-keyed object.
 * For Euclidean and spherical orbifolds, returns a feature-indexed array.
 */
export function subtilingOf(model, starts = null) {
  if (!model || model.kind === 'B') return [];
  if (model.kind === 'H') return subtilingHyperbolic(model);
  if (model.kind === 'E') return subtilingEuclid(model, starts);
  if (model.kind === 'S') return subtilingSphere(model, starts);
  return [];
}

/** Known named exact quotient descriptors for read-only telemetry / API inspection. */
function exactQuotientName(st) {
  if (!st.mirrorDouble && (st.B || 0) === 0 && !st.H && !st.X && !st.F && !st.halfFunnels) {
    const os = (st.orders || []).slice().sort((a, b) => (a === Infinity ? 1e9 : a) - (b === Infinity ? 1e9 : b));
    if (os.length === 3) {
      if (os[0] === Infinity) return '∗23∞';
      if (os[0] === os[1] && os[1] === os[2]) return `∗23${2 * os[0]}`;
    }
  }
  return null;
}

/**
 * Return concise metadata about the Quotient sub-tiling for `model` (`window.orbiflow.state().subtiling`).
 * `{ label, quotient, tilesPerDomain, exact }` or `null` on bad orbifolds / rosettes.
 */
export function subtilingInfo(model) {
  if (!model || model.kind === 'B') return null;
  if (model.kind === 'E') {
    if (model.euclid && model.st && model.st.rosette) return null;
    const feats = featuresOf(model).length;
    return {
      label: `Cell reflection quotient (${Math.max(1, feats)} cells)`,
      quotient: '∗2',
      tilesPerDomain: Math.max(1, feats) * 12,
      exact: false,
    };
  }
  if (model.kind === 'S') {
    if (model.st && model.st.spec && (model.st.spec.trivial || model.st.spec.sig === '1')) {
      return {
        label: 'Octahedral ∗432 quotient (48 sub-tiles)',
        quotient: '∗432',
        tilesPerDomain: 48,
        exact: true,
      };
    }
    const feats = featuresOf(model).length;
    return {
      label: `Spherical cell quotient (${Math.max(1, feats)} cells)`,
      quotient: model.st && model.st.spec && model.st.spec.sig ? model.st.spec.sig : '∗',
      tilesPerDomain: Math.max(1, feats) * 12,
      exact: false,
    };
  }
  const { st, geo } = model;
  if (!st || !geo) return null;
  if (st.elementary) {
    return {
      label: 'Cylinder strip quotient (24 sub-tiles)',
      quotient: '∗2',
      tilesPerDomain: 24,
      exact: false,
    };
  }
  const P = st.pants.length;
  const tri = triangleOrders(st);
  if (tri && geo.hex[0] && geo.hex[0].verts.length === 3) {
    const apex = isoscelesApexIndex(tri.orders);
    const mult = tri.mirror ? 1 : 2;
    const subPerHex = apex >= 0 ? 2 : 6;
    const tilesPerDomain = subPerHex * mult;
    const q = exactQuotientName(st) || (apex >= 0 ? `∗2${tri.orders[apex]}${2 * tri.orders[(apex + 1) % 3]}` : '∗');
    return {
      label: `${apex >= 0 ? 'Isosceles altitude' : 'Triangle barycentric'} quotient (${tilesPerDomain} sub-tiles)`,
      quotient: q,
      tilesPerDomain,
      exact: !!exactQuotientName(st) || apex >= 0,
    };
  }
  let subPerHexSum = 0;
  for (let y = 0; y < P; y++) {
    const h = geo.hex[y];
    if (!h || !h.verts || h.verts.length < 3) continue;
    const Ci = geo.Ci[y] || I3;
    const verts = h.verts.map((v) => unitPt(apply(Ci, v)));
    const m = verts.length;
    for (let i = 0; i < m; i++) {
      const a = verts[i], b = verts[(i + 1) % m];
      const mid = hypMid(a, b);
      if (!mid) continue;
      if (dist(ORIGIN, a) > 1e-5 && dist(a, mid) > 1e-5 && dist(mid, ORIGIN) > 1e-5 && Math.abs(triSignedAreaDisc(ORIGIN, a, mid)) > 1e-8) subPerHexSum++;
      if (dist(ORIGIN, mid) > 1e-5 && dist(mid, b) > 1e-5 && dist(b, ORIGIN) > 1e-5 && Math.abs(triSignedAreaDisc(ORIGIN, mid, b)) > 1e-8) subPerHexSum++;
    }
  }
  if (subPerHexSum === 0) {
    return {
      label: 'Cylinder strip quotient (24 sub-tiles)',
      quotient: '∗2',
      tilesPerDomain: 24,
      exact: false,
    };
  }
  const tilesPerDomain = subPerHexSum * 2;
  return {
    label: `Pants reflection quotient (${tilesPerDomain} sub-tiles)`,
    quotient: '∗',
    tilesPerDomain,
    exact: false,
  };
}
