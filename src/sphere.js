// sphere.js — all 14 spherical orbifolds and infinite axial families (2 <= n <= 99) on S^2.
// Pure math module (no DOM, no circular imports).

import { half } from './vendor/sym/domains.js';
import { analyse, tiles as symTiles } from './vendor/sym/orbifold.js';
import { I3, mul, apply, det } from './vendor/sym/geom.js';
import { rot as rotZ } from './hyp.js';
import { wrapSheetPan } from './sphere-chart.js';
import { area2, lone, lift, isMotif } from './motifs.js';
import { dot3, cross3, norm3, quatOfRows, rodrigues, clamp, combine3 } from './gl-math.js';
import { COLORS, LETTERS, orderText } from './signature.js';
import { onBall } from './chart-common.js';

export const TAU = 2 * Math.PI;
export const OVERLAP = 1.08;
export const OWN = 0.84;
const RIB_WIDE = 0.055;
const RIB_THIN = 0.009;
export const RING_N = 72;
const BAND_N = 72;
const ROUND = 0.16;

export const PARTS = ['#0072B2', '#D55E00', '#882E72', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F'];
const SUB = '₀₁₂₃₄₅₆₇₈₉';
export const subNum = (n) => String(n).split('').map((d) => SUB[Number(d)] || d).join('');
/** What tells the k-th thing of a list from others of its sort: its number among them, or nothing if it is the only one. */
export const twinNum = (list, k) => {
  const nth = (to) => list.slice(0, to).filter((x) => x === list[k]).length;
  return nth(list.length) > 1 ? subNum(nth(k + 1)) : '';
};

export const SPHERE_FAMILIES = [
  '1', '*', 'x', 'nn', '*nn', 'n*', 'nx', '22n', '*22n', '2*n',
  '332', '*332', '3*2', '432', '*432', '532', '*532',
];

/** How far apart two points of the unit sphere are, along it. */
export const sdist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));

export function ribOf(room, overlap = OVERLAP, own = OWN, wide = RIB_WIDE, thin = RIB_THIN) {
  if (!room) return wide;
  const gap = Math.min(2 * (overlap - 1) * room.oth, 2 * (1 - own) * room.own);
  return Math.max(thin, Math.min(wide, 0.5 * gap));
}

export const fine = (v) => String(Math.round(v * 1e7) / 1e7);
export const ordStr = orderText;

/** The cone points of these orders, as `featList` takes them. */
export const coneDefs = (orders) => orders.map((order, f) => ({ key: 'f' + f, end: { f }, kind: 'cone', order, name: LETTERS[f] + ordStr(order), siteKind: 'point' }));

/** The corners of a mirror, as `featList` takes them. Two of one order are told apart by a number: ∗2₁ ∗2₂. */
export const cornerDefs = (orders) => orders.map((order, k) => ({ key: 'k' + k, end: { k }, kind: 'corner', order, name: '∗' + ordStr(order) + twinNum(orders, k), siteKind: 'point' }));

/** The mirror or the crosscap of the cut c, as `featList` takes it. */
export const rimDef = (c, kind, name) => ({ key: 'c' + c, end: { c }, kind, name, siteKind: 'band' });

/** A rigid surface's features, each with its place in the list and its colour. */
export function featList(defs) {
  return defs.map((d, i) => ({
    i,
    key: d.key,
    end: d.end,
    kind: d.kind,
    ...(d.order !== undefined ? { order: d.order } : {}),
    ...(d.o !== undefined ? { o: d.o } : {}),
    ...(d.cut !== undefined ? { cut: d.cut } : {}),
    name: d.name,
    color: COLORS[i % COLORS.length],
    siteKind: d.siteKind,
    // (an open end that a mirror runs out to: it is a stretch of that mirror's rim, not a rim of its own. And a
    // rosette's far end. zipword.js reads both: his note of Sat 5 Dec 2026, 22:54)
    ...(d.onMirror ? { onMirror: true } : {}),
    ...(d.rosette ? { rosette: true } : {}),
  }));
}

export function softenLoop(rs, v, open = false) {
  if (!(v > 0)) return rs.slice();
  const n = rs.length, P = 12 * Math.max(1, Math.min(40, Math.ceil(v / 6))), w = Math.min(0.25, v / (2 * P));
  let a = rs.slice();
  for (let p = 0; p < P; p++) {
    const b = open ? a.slice() : new Array(n);
    for (let i = open ? 1 : 0; i < (open ? n - 1 : n); i++) {
      b[i] = w * a[open ? i - 1 : (i + n - 1) % n] + (1 - 2 * w) * a[i] + w * a[open ? i + 1 : (i + 1) % n];
    }
    a = b;
  }
  return a;
}

export function clipHalfPlane(poly, nx, ny, rhs, eps = 0) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * ny - rhs, db = b[0] * nx + b[1] * ny - rhs;
    if (da <= eps) out.push(a);
    if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}
/** How far a polygon goes from the origin: a half plane whose line passes beyond that cuts nothing off it. */
export const farthest = (poly) => { let far = 0; for (const [x, y] of poly) far = Math.max(far, x * x + y * y); return Math.sqrt(far); };

export function buildCommaPoly({ rh, a, phi0, sweep, N, base, hand, rDecay, mapPt }) {
  const poly = [];
  for (let i = 0; i <= N; i++) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(mapPt(rh * (1 - rDecay * u) + w, base + hand * (phi0 + sweep * u))); }
  for (let i = N; i >= 0; i--) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(mapPt(rh * (1 - rDecay * u) - w, base + hand * (phi0 + sweep * u))); }
  for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6, hx = rh + a * Math.cos(t), hy = a * Math.sin(t) * 0.9; poly.push(mapPt(Math.hypot(hx, hy), base + hand * (phi0 + Math.atan2(hy, hx)))); }
  return poly;
}

export function finishCollar({ kind, key, order, n, open, rs, round, gap, reach, pt, room, overlap, own, ribWide, ribThin, make, extra, bounded = true, polyExtra = null }) {
  if (make) {
    const out = make({ kind, key, ...(order !== undefined ? { order } : {}), n, open, rs, round, gap, reach, pt, ...(extra || {}) });
    if (polyExtra) Object.assign(out, polyExtra);
    return out;
  }
  const sm = round(rs);
  const poly = open ? Array.from({ length: n + 1 }, (_, k) => pt(k, bounded ? sm[k] : sm[k % n])) : sm.map((r, k) => pt(k, r));
  poly.open = open;
  poly.reach = Math.max(...sm);
  poly.room = room;
  poly.rib = ribOf(room, overlap, own, ribWide, ribThin);
  poly.fine = true;
  if (polyExtra) Object.assign(poly, polyExtra);
  return poly;
}

export function cleanConwayStr(sig) {
  return sig.trim()
    .replace(/[\s,.·;]/g, '')
    .replace(/[∗＊⋆✱⁎]/g, '*')
    .replace(/[×✕✖X]/g, 'x')
    .replace(/[○◦∘◯O]/g, 'o');
}

export function copySigFields(sig) {
  return {
    orders: (sig.orders || sig.cones || []).slice(),
    handles: sig.handles || sig.o || 0,
    mirrors: (sig.mirrors || sig.stars || []).map((m) => m.slice()),
    cross: sig.cross || sig.x || 0,
    funnels: sig.funnels || 0,
    halfFunnels: sig.halfFunnels || 0,
    trivial: !!sig.trivial,
  };
}

function fixO3(M, forcedFlip = null) {
  const flip = forcedFlip === null ? det(M) < 0 : !!forcedFlip;
  const c2 = norm3([M[2], M[5], M[8]]);
  let c0 = [M[0], M[3], M[6]];
  const d02 = dot3(c0, c2);
  c0 = norm3([c0[0] - d02 * c2[0], c0[1] - d02 * c2[1], c0[2] - d02 * c2[2]]);
  let c1 = cross3(c2, c0);
  if (flip) c1 = [-c1[0], -c1[1], -c1[2]];
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

const fixSO3 = (M) => fixO3(M, false);

const rotX = (ang) => { const c = Math.cos(ang), s = Math.sin(ang); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const rotY = (ang) => { const c = Math.cos(ang), s = Math.sin(ang); return [c, 0, s, 0, 1, 0, -s, 0, c]; };

const MZ = [1, 0, 0, 0, 1, 0, 0, 0, -1];
const MY = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const HX = [1, 0, 0, 0, -1, 0, 0, 0, -1];
const NEG_I3 = [-1, 0, 0, 0, -1, 0, 0, 0, -1];

function frameOnS2(p0, dir0 = null, flip = false) {
  const p = norm3(p0);
  let t;
  if (dir0) {
    const d = dot3(dir0, p);
    const v = [dir0[0] - d * p[0], dir0[1] - d * p[1], dir0[2] - d * p[2]];
    t = Math.hypot(v[0], v[1], v[2]) > 1e-9 ? norm3(v) : null;
  }
  if (!t) {
    const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    t = norm3(cross3(ref, p));
  }
  let n = cross3(p, t);
  if (flip) n = [-n[0], -n[1], -n[2]];
  return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]];
}

// ---------------------------------------------------------------------------------------------------------------
// Classification: sphereKey(sig)

function normalizeSig(sig) {
  if (!sig) return null;
  if (typeof sig === 'string') {
    const s = cleanConwayStr(sig);
    if (s === '1') return { orders: [], handles: 0, mirrors: [], cross: 0, funnels: 0, halfFunnels: 0, trivial: true };
    if (!s || /[fF|o∞iI]/.test(s)) return null;
    const parts = s.split('*'), head = parts[0], tails = parts.slice(1);
    const readOrds = (str) => {
      const out = [], clean = str.replace(/x/g, '');
      for (let i = 0; i < clean.length;) {
        if (clean[i] === '(') {
          const j = clean.indexOf(')', i + 1);
          if (j < 0) return null;
          const v = Number(clean.slice(i + 1, j));
          if (!Number.isInteger(v) || v < 2 || v > 99) return null;
          out.push(v);
          i = j + 1;
        } else if (/[2-9]/.test(clean[i])) {
          out.push(Number(clean[i++]));
        } else return null;
      }
      return out;
    };
    const cross = (s.match(/x/g) || []).length, orders = readOrds(head);
    if (!orders) return null;
    const mirrors = [];
    for (const t of tails) { const m = readOrds(t); if (!m) return null; mirrors.push(m); }
    return { orders, handles: 0, mirrors, cross, funnels: 0, halfFunnels: 0, trivial: false };
  }
  return copySigFields(sig);
}

/**
 * Identify which spherical orbifold `sig` is, or null if not a good spherical orbifold.
 * Returns { family, key, n?, order, orders, mirrors, cross, trivial, chi } | null.
 */
export function sphereKey(sig) {
  const s = normalizeSig(sig);
  if (!s) return null;
  if (s.handles > 0 || s.funnels > 0 || s.halfFunnels > 0) return null;
  if (s.orders.some((p) => !Number.isInteger(p) || p < 2 || p > 99)) return null;
  if (s.mirrors.some((m) => m.some((p) => !Number.isInteger(p) || p < 2 || p > 99))) return null;

  const cones = s.orders.slice().sort((a, b) => b - a);
  const mirrors = s.mirrors.map((m) => m.slice().sort((a, b) => b - a));
  const x = s.cross;

  // Bare sphere 1
  if (s.trivial || (cones.length === 0 && mirrors.length === 0 && x === 0)) {
    return { family: '1', key: '1', order: 1, orders: [], mirrors: [], cross: 0, trivial: true, chi: 2 };
  }
  if (mirrors.length > 1 || x > 1) return null;
  if (mirrors.length === 1 && x === 1) return null;

  // * (equatorial hemisphere)
  if (mirrors.length === 1 && mirrors[0].length === 0 && cones.length === 0 && x === 0) {
    return { family: '*', key: '*', order: 2, orders: [], mirrors: [[]], cross: 0, trivial: false, chi: 1 };
  }
  // x (RP^2)
  if (x === 1 && cones.length === 0 && mirrors.length === 0) {
    return { family: 'x', key: 'x', order: 2, orders: [], mirrors: [], cross: 1, trivial: false, chi: 1 };
  }
  // n* (C_nh)
  if (mirrors.length === 1 && mirrors[0].length === 0 && cones.length === 1 && x === 0) {
    const n = cones[0];
    return { family: 'n*', key: ordStr(n) + '*', n, order: 2 * n, orders: [n], mirrors: [[]], cross: 0, trivial: false, chi: 1 / n };
  }
  // nx (S_2n)
  if (x === 1 && cones.length === 1 && mirrors.length === 0) {
    const n = cones[0];
    return { family: 'nx', key: ordStr(n) + 'x', n, order: 2 * n, orders: [n], mirrors: [], cross: 1, trivial: false, chi: 1 / n };
  }
  // nn (C_n)
  if (mirrors.length === 0 && x === 0 && cones.length === 2 && cones[0] === cones[1]) {
    const n = cones[0];
    return { family: 'nn', key: ordStr(n) + ordStr(n), n, order: n, orders: [n, n], mirrors: [], cross: 0, trivial: false, chi: 2 / n };
  }
  // *nn (C_nv)
  if (mirrors.length === 1 && x === 0 && cones.length === 0 && mirrors[0].length === 2 && mirrors[0][0] === mirrors[0][1]) {
    const n = mirrors[0][0];
    return { family: '*nn', key: '*' + ordStr(n) + ordStr(n), n, order: 2 * n, orders: [], mirrors: [[n, n]], cross: 0, trivial: false, chi: 1 / n };
  }
  // 2*n (D_nd) or 3*2 (T_h)
  if (mirrors.length === 1 && x === 0 && cones.length === 1 && mirrors[0].length === 1) {
    const p = cones[0], q = mirrors[0][0];
    if (p === 3 && q === 2) {
      return { family: '3*2', key: '3*2', order: 24, orders: [3], mirrors: [[2]], cross: 0, trivial: false, chi: 1 / 12 };
    }
    if (p === 2) {
      return { family: '2*n', key: '2*' + ordStr(q), n: q, order: 4 * q, orders: [2], mirrors: [[q]], cross: 0, trivial: false, chi: 1 / (2 * q) };
    }
    return null;
  }
  // 22n, 332, 432, 532
  if (mirrors.length === 0 && x === 0 && cones.length === 3) {
    const [a, b, c] = cones; // sorted descending
    if (b === 2 && c === 2) {
      return { family: '22n', key: '22' + ordStr(a), n: a, order: 2 * a, orders: [2, 2, a], mirrors: [], cross: 0, trivial: false, chi: 1 / a };
    }
    if (a === 3 && b === 3 && c === 2) return { family: '332', key: '332', order: 12, orders: [3, 3, 2], mirrors: [], cross: 0, trivial: false, chi: 1 / 6 };
    if (a === 4 && b === 3 && c === 2) return { family: '432', key: '432', order: 24, orders: [4, 3, 2], mirrors: [], cross: 0, trivial: false, chi: 1 / 12 };
    if (a === 5 && b === 3 && c === 2) return { family: '532', key: '532', order: 60, orders: [5, 3, 2], mirrors: [], cross: 0, trivial: false, chi: 1 / 30 };
    return null;
  }
  // *22n, *332, *432, *532
  if (mirrors.length === 1 && x === 0 && cones.length === 0 && mirrors[0].length === 3) {
    const [a, b, c] = mirrors[0]; // sorted descending
    if (b === 2 && c === 2) {
      return { family: '*22n', key: '*22' + ordStr(a), n: a, order: 4 * a, orders: [], mirrors: [[2, 2, a]], cross: 0, trivial: false, chi: 1 / (2 * a) };
    }
    if (a === 3 && b === 3 && c === 2) return { family: '*332', key: '*332', order: 24, orders: [], mirrors: [[3, 3, 2]], cross: 0, trivial: false, chi: 1 / 12 };
    if (a === 4 && b === 3 && c === 2) return { family: '*432', key: '*432', order: 48, orders: [], mirrors: [[4, 3, 2]], cross: 0, trivial: false, chi: 1 / 24 };
    if (a === 5 && b === 3 && c === 2) return { family: '*532', key: '*532', order: 120, orders: [], mirrors: [[5, 3, 2]], cross: 0, trivial: false, chi: 1 / 60 };
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Exact finite O(3) group & orbifold data cache

const CACHE = new Map();

function dedupPoints(pts, tol = 1e-6) {
  const out = [];
  for (const item of pts) {
    let seen = false;
    for (const u of out) {
      if (sdist(item.p, u.p) < tol) { seen = true; break; }
    }
    if (!seen) out.push(item);
  }
  return out;
}

function dedupNormals(norms, tol = 1e-6) {
  const out = [];
  for (const n of norms) {
    const u = norm3(n);
    let seen = false;
    for (const v of out) {
      if (Math.abs(dot3(u, v)) > 1 - tol) { seen = true; break; }
    }
    if (!seen) out.push(u);
  }
  return out;
}

const POLY_DEFS = {
  '*532': [[5, 3, 2], ['m', 'm', 'm']], 532: [[5, 3, 2], ['s', 's', 's']],
  '*432': [[4, 3, 2], ['m', 'm', 'm']], 432: [[4, 3, 2], ['s', 's', 's']],
  '*332': [[3, 3, 2], ['m', 'm', 'm']], 332: [[3, 3, 2], ['s', 's', 's']],
  '3*2':  [[3, 2, 4], ['s', 'm', 's']],
};

function buildPolyhedralData(spec) {
  const D = half(...POLY_DEFS[spec.family]);

  const A = analyse(D);
  const rawTiles = symTiles(D, A, { radius: Infinity, max: 512 });
  const group = rawTiles.map((t) => ({ M: fixO3(t.M, t.flip), flip: !!t.flip }));

  // Build features: cones (sorted descending) then mirror corners (sorted descending)
  const orderOf = (cid) => A.classes[cid].n, descending = (a, b) => orderOf(b) - orderOf(a);
  const coneIds = A.cones.slice().sort(descending), cornerIds = A.stars.length ? A.stars[0].corners.slice().sort(descending) : [];
  const features = featList([...coneDefs(coneIds.map(orderOf)), ...cornerDefs(cornerIds.map(orderOf))]);
  const siteReps = [];
  coneIds.forEach((cid, f) => {
    const vIdx = A.classes[cid].verts[0];
    siteReps.push({ f, p0: norm3(D.verts[vIdx]), dir0: norm3(D.verts[(vIdx + 1) % D.n]), order: orderOf(cid), corner: false });
  });
  cornerIds.forEach((cid, idx) => {
    const vIdx = A.classes[cid].verts[0];
    const p0 = norm3(D.verts[vIdx]);
    // Find a mirror edge incident to vIdx to align the corner frame cleanly along a mirror ray
    const prevIdx = (vIdx + D.n - 1) % D.n;
    const nextIdx = (vIdx + 1) % D.n;
    const mDir = D.edges[vIdx].mirror ? D.verts[nextIdx] : D.edges[prevIdx].mirror ? D.verts[prevIdx] : D.verts[nextIdx];
    siteReps.push({ f: coneIds.length + idx, p0, dir0: norm3(mDir), order: orderOf(cid), corner: true });
  });

  // Expand all point-site orbits under G
  const pointSites = [];
  for (const rep of siteReps) {
    const F0 = frameOnS2(rep.p0, rep.dir0, false);
    const cand = group.map((g) => {
      const T = fixO3(mul(g.M, F0), g.flip);
      return { f: rep.f, p: [T[2], T[5], T[8]], T, flip: g.flip, order: rep.order, corner: rep.corner };
    });
    pointSites.push(...dedupPoints(cand, 1e-5));
  }

  // Extract mirror great-circle normals & segments
  const mirrorNormalsRaw = [];
  const mirrorSegs = [];
  const seenSeg = new Set();
  const qKey = (p) => `${Math.round(p[0] * 1e3)},${Math.round(p[1] * 1e3)},${Math.round(p[2] * 1e3)}`;
  for (let i = 0; i < D.n; i++) {
    if (!D.edges[i].mirror) continue;
    const a0 = norm3(D.verts[i]), b0 = norm3(D.verts[(i + 1) % D.n]);
    const n0 = norm3(cross3(a0, b0));
    for (const g of group) {
      mirrorNormalsRaw.push(apply(g.M, n0));
      const a = norm3(apply(g.M, a0)), b = norm3(apply(g.M, b0));
      const ka = qKey(a), kb = qKey(b);
      const sk = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (!seenSeg.has(sk)) { seenSeg.add(sk); mirrorSegs.push([a, b]); }
    }
  }
  const mirrorNormals = dedupNormals(mirrorNormalsRaw, 1e-5);

  // Great circles for weave: mirrors for reflection groups; perpendiculars to 2-fold & 4-fold axes for chiral groups!
  let weaveNormals = mirrorNormals.slice();
  if (!weaveNormals.length) {
    const axes = pointSites.filter((s) => s.order === 2 || s.order === 4);
    weaveNormals = dedupNormals(axes.map((s) => s.p), 1e-5);
  }

  return {
    spec, group, domain: D, features, pointSites, bandSites: [],
    mirrorNormals, mirrorSegs, glideNormals: [], weaveNormals,
    commaAt: norm3(D.at), commaClear: D.clear || 0.2,
    defaultView: fixSO3(mul(rotX(-0.34), rotY(0.28))),
  };
}

function buildAxialData(spec) {
  const fam = spec.family, n = spec.n || 1;
  const group = [], pointSites = [], bandSites = [], mirrorNormals = [], glideNormals = [];
  let features, weaveNormals, commaAt, commaClear;

  const pushG = (M, flip) => group.push({ M: fixO3(M, flip), flip });
  /** The n turns about the axis, each alone and then after every one of `also`: [a motion, whether it turns the sphere over]. */
  const pushTurns = (...also) => {
    for (let k = 0; k < n; k++) { const R = rotZ((TAU * k) / n); pushG(R, false); for (const [S, flip] of also) pushG(mul(R, S), flip); }
  };
  const pushPolar = (fN, fS, ord, corner, flipS = false, dirS = [1, 0, 0]) => {
    pointSites.push(
      { f: fN, p: [0, 0,  1], T: frameOnS2([0, 0,  1], [1, 0, 0], false), flip: false, order: ord, corner },
      { f: fS, p: [0, 0, -1], T: frameOnS2([0, 0, -1], dirS, flipS), flip: flipS, order: ord, corner },
    );
  };
  const pushEq2Folds = (fA, fB, corner) => {
    for (let k = 0; k < n; k++) {
      const a0 = (TAU * k) / n, a1 = ((2 * k + 1) * Math.PI) / n;
      const p0 = [Math.cos(a0), Math.sin(a0), 0], p1 = [Math.cos(a1), Math.sin(a1), 0];
      pointSites.push(
        { f: fA, p: p0, T: frameOnS2(p0, [0, 0, 1], false), flip: false, order: 2, corner },
        { f: fB, p: p1, T: frameOnS2(p1, [0, 0, 1], false), flip: false, order: 2, corner },
      );
    }
  };
  // (the Weave has them all, up to order 99. A part of them has not the surface's symmetry: 16 of 17 leave a gap, and the first 24 of 50 one side of the ball bare)
  const addMeridians = (arr, m) => { for (let k = 0; k < m; k++) { const a = (Math.PI * k) / m; arr.push([-Math.sin(a), Math.cos(a), 0]); } };
  const setPolarComma = (th, phi, clear) => { commaAt = norm3([Math.sin(th) * Math.cos(phi), Math.sin(th) * Math.sin(phi), Math.cos(th)]); commaClear = clear; };

  if (fam === '1') {
    pushG(I3.slice(), false);
    features = featList([{ key: 's0', end: { f: 0 }, kind: 'sphere', order: 1, name: '1', siteKind: 'point' }]);
    pointSites.push({ f: 0, p: [0, 0, 1], T: I3.slice(), flip: false, order: 1, corner: false, polarCap: 0.65 });
    weaveNormals = [norm3([0.25, -0.35, 0.9])];
    commaAt = norm3([0.28, 0.18, 0.94]); commaClear = 0.42;
  } else if (fam === '*') {
    pushG(I3.slice(), false); pushG(MZ.slice(), true);
    features = featList([rimDef(1, 'mirror', '∗')]);
    bandSites.push({ f: 0, T: I3.slice(), flip: false, reach0: 0.55, kind: 'mirror' }, { f: 0, T: MZ.slice(), flip: true, reach0: 0.55, kind: 'mirror' });
    mirrorNormals.push([0, 0, 1]); weaveNormals = [[0, 0, 1]];
    commaAt = norm3([0.35, 0.2, 0.85]); commaClear = 0.38;
  } else if (fam === 'x') {
    pushG(I3.slice(), false); pushG(NEG_I3.slice(), true);
    features = featList([rimDef(1, 'cross', '×')]);
    bandSites.push({ f: 0, T: I3.slice(), flip: false, reach0: 0.55, kind: 'cross' }, { f: 0, T: NEG_I3.slice(), flip: true, reach0: 0.55, kind: 'cross' });
    glideNormals.push([0, 0, 1]); weaveNormals = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
    commaAt = norm3([0.35, 0.2, 0.85]); commaClear = 0.38;
  } else if (fam === 'nn') {
    pushTurns();
    features = featList(coneDefs([n, n]));
    pushPolar(0, 1, n, false);
    weaveNormals = [[0, 0, 1]]; addMeridians(weaveNormals, n);
    setPolarComma(0.95, 0.45 * Math.min(0.6, Math.PI / n), Math.min(0.32, (0.7 * Math.PI) / n));
  } else if (fam === '*nn') {
    pushTurns([MY, true]);
    features = featList(cornerDefs([n, n]));
    pushPolar(0, 1, n, true);
    addMeridians(mirrorNormals, n);
    weaveNormals = mirrorNormals.slice();
    setPolarComma(1.05, (0.5 * Math.PI) / n, Math.min(0.28, (0.42 * Math.PI) / n));
  } else if (fam === 'n*') {
    pushTurns([MZ, true]);
    features = featList([...coneDefs([n]), rimDef(1, 'mirror', '∗')]);
    pushPolar(0, 0, n, false, true);
    bandSites.push({ f: 1, T: I3.slice(), flip: false, kind: 'mirror' }, { f: 1, T: MZ.slice(), flip: true, kind: 'mirror' });
    mirrorNormals.push([0, 0, 1]); weaveNormals = [[0, 0, 1]]; addMeridians(weaveNormals, n);
    setPolarComma(0.85, (0.45 * Math.PI) / n, Math.min(0.26, (0.65 * Math.PI) / n));
  } else if (fam === 'nx') {
    for (let m = 0; m < 2 * n; m++) { const R = rotZ((Math.PI * m) / n), flip = (m & 1) === 1; pushG(flip ? mul(R, MZ) : R, flip); }
    features = featList([...coneDefs([n]), rimDef(1, 'cross', '×')]);
    pushPolar(0, 0, n, false, true, [Math.cos(Math.PI / n), Math.sin(Math.PI / n), 0]);
    bandSites.push({ f: 1, T: I3.slice(), flip: false, kind: 'cross' }, { f: 1, T: mul(rotZ(Math.PI / n), MZ), flip: true, kind: 'cross' });
    glideNormals.push([0, 0, 1]); weaveNormals = [[0, 0, 1]]; addMeridians(weaveNormals, n);
    setPolarComma(0.85, (0.45 * Math.PI) / n, Math.min(0.26, (0.65 * Math.PI) / n));
  } else if (fam === '22n') {
    pushTurns([HX, false]);
    features = featList(coneDefs([n, 2, 2]));
    pushPolar(0, 0, n, false); pushEq2Folds(1, 2, false);
    weaveNormals = [[0, 0, 1]]; addMeridians(weaveNormals, n);
    setPolarComma(0.85, (0.5 * Math.PI) / n, Math.min(0.24, (0.45 * Math.PI) / n));
  } else if (fam === '*22n') {
    pushTurns([MY, true], [MZ, true], [HX, false]);
    // (the names of the last two are the same for every n: ∗222 has ∗2, ∗2₁ and ∗2₂)
    features = featList(cornerDefs([n, 2, 2]).map((d, k) => ({ ...d, name: k ? '∗2' + subNum(k) : '∗' + ordStr(n) })));
    pushPolar(0, 0, n, true); pushEq2Folds(1, 2, true);
    mirrorNormals.push([0, 0, 1]); addMeridians(mirrorNormals, n);
    weaveNormals = mirrorNormals.slice();
    setPolarComma(0.95, (0.5 * Math.PI) / n, Math.min(0.22, (0.35 * Math.PI) / n));
  } else if (fam === '2*n') {
    const halfStep = rotZ(Math.PI / n), S_rotRefl = mul(halfStep, MZ), S_halfTurn = mul(halfStep, HX);
    pushTurns([MY, true], [S_rotRefl, true], [S_halfTurn, false]);
    features = featList([...coneDefs([2]), ...cornerDefs([n])]);
    pushPolar(1, 1, n, true);
    for (let m = 0; m < 2 * n; m++) {
      const a = ((m + 0.5) * Math.PI) / n, p = [Math.cos(a), Math.sin(a), 0];
      pointSites.push({ f: 0, p, T: frameOnS2(p, [0, 0, 1], (m & 1) === 1), flip: (m & 1) === 1, order: 2, corner: false });
    }
    addMeridians(mirrorNormals, n);
    weaveNormals = mirrorNormals.slice();
    setPolarComma(0.85, (0.45 * Math.PI) / n, Math.min(0.22, (0.35 * Math.PI) / n));
  } else {
    throw new Error('sphere: unknown axial family ' + fam);
  }

  return {
    spec, group, domain: null, features, pointSites, bandSites,
    mirrorNormals, mirrorSegs: [], glideNormals, weaveNormals,
    commaAt, commaClear, defaultView: fixSO3(mul(rotX(-0.92), rotZ(-0.32))),
  };
}

function circleBasis(normal, pointSites = null) {
  const n = norm3(normal);
  if (Math.abs(n[2]) > 1 - 1e-6) {
    const e1 = [1, 0, 0];
    const e2 = norm3(cross3(n, e1));
    return { n, e1, e2 };
  }
  if (Math.abs(n[2]) < 1e-6) {
    const e1 = [0, 0, 1];
    const e2 = norm3(cross3(n, e1));
    return { n, e1, e2 };
  }
  let best = null;
  if (Array.isArray(pointSites)) {
    for (let i = 0; i < pointSites.length; i++) {
      const s = pointSites[i];
      if (!s || !s.p || Math.abs(dot3(s.p, n)) >= 1e-5) continue;
      if (!best) { best = s; continue; }
      const ordDiff = (s.order || 0) - (best.order || 0);
      if (ordDiff !== 0) { if (ordDiff > 0) best = s; continue; }
      const zDiff = s.p[2] - best.p[2];
      if (Math.abs(zDiff) > 1e-6) { if (zDiff > 0) best = s; continue; }
      const xDiff = s.p[0] - best.p[0];
      if (Math.abs(xDiff) > 1e-6) { if (xDiff > 0) best = s; continue; }
      if (s.p[1] > best.p[1]) best = s;
    }
  }
  if (best) {
    const d = dot3(best.p, n);
    const v = [best.p[0] - d * n[0], best.p[1] - d * n[1], best.p[2] - d * n[2]];
    if (Math.hypot(v[0], v[1], v[2]) > 1e-6) {
      const e1 = norm3(v);
      const e2 = norm3(cross3(n, e1));
      return { n, e1, e2 };
    }
  }
  const F = frameOnS2(n);
  return { n, e1: [F[0], F[3], F[6]], e2: [F[1], F[4], F[7]] };
}

function sampleCircleFromBasis(e1, e2, segments = 64) {
  const pts = new Array(segments);
  for (let i = 0; i < segments; i++) {
    const a = (TAU * i) / segments, c = Math.cos(a), s = Math.sin(a);
    pts[i] = combine3(c, e1, s, e2);
  }
  return pts;
}

function buildCanonicalCircles(normals, pointSites) {
  return (normals || []).map((n0) => {
    const { n, e1, e2 } = circleBasis(n0, pointSites);
    return { n, e1, e2, pts: sampleCircleFromBasis(e1, e2, 64) };
  });
}

function getGroupData(spec) {
  let cached = CACHE.get(spec.key);
  if (cached) return cached;
  cached = POLY_DEFS[spec.family] ? buildPolyhedralData(spec) : buildAxialData(spec);
  if (cached.group.length !== spec.order) {
    throw new Error(`sphere: group ${spec.key} built order ${cached.group.length}, expected ${spec.order}`);
  }
  cached.mirrorCircles = buildCanonicalCircles(cached.mirrorNormals, cached.pointSites);
  cached.glideCircles = buildCanonicalCircles(cached.glideNormals, cached.pointSites);
  CACHE.set(spec.key, cached);
  return cached;
}

// ---------------------------------------------------------------------------------------------------------------
// State, features, 3D pieces, and SO(3) camera controls

export function defaultSphere(sig) {
  const spec = sphereKey(sig);
  if (!spec) throw new Error('defaultSphere: not a good spherical orbifold');
  const data = getGroupData(spec);
  return {
    kind: 'S',
    key: spec.key,
    family: spec.family,
    spec,
    orders: spec.orders.slice(),
    mirrors: spec.mirrors.map((m) => m.slice()),
    cross: spec.cross,
    trivial: spec.trivial,
    group: data.group,
    domain: data.domain,
    view: data.defaultView.slice(),
    defaultView: data.defaultView.slice(),
    peircePan: [0, 0],
  };
}

export function featuresSphere(st) {
  return getGroupData(st.spec).features;
}

/** The points of symmetry of a ball as they stand on it, however it is turned: [{ f, p, order }]. (sceneSphere has them as they are seen.) */
export const centersSphere = (st) => getGroupData(st.spec).pointSites.filter(({ order }) => order > 1);

/**
 * Symmetry group & generic interior point on S^2 for fluid-domain.js:
 *   { group: [mat3...], p0: [x, y, z] }
 */
export function sphereGroup(st) {
  const data = getGroupData(st.spec);
  return {
    group: data.group.map((g) => g.M.slice()),
    p0: data.commaAt.slice(),
  };
}

/**
 * Contract E 3D surface descriptors for figure.js / gl3.js:
 *   ball (bare sphere, spindle, 3-cone ball, RP^2 / nx crosscap ball)
 *   plate (hemisphere, lune, triangle plate, coned disc plate). `round: true` marks a plate that is a mirror
 *   polygon of the sphere and nothing else (∗, ∗nn, ∗22n, ∗332, ∗432, ∗532): the figure draws the piece of the
 *   sphere itself (round-plate.js). The others stand for their surface: a ball with spikes for the cone points
 *   of a sphere (nn, 22n, 332, 432, 532), a plate with a spike (n∗, 2∗n, 3∗2), a cross-cap (×, n×).
 */
const BALL3 = [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }], shape: 'ball' }];
const SPHERE_PIECES = {
  1:     () => [{ ends: [], shape: 'ball' }],
  '*':   () => [{ ends: [], shape: 'plate', plate: { corners: [], round: true } }],
  x:     () => [{ ends: [{ c: 1, kind: 'cross' }], shape: 'ball' }],
  nn:    () => [{ ends: [{ f: 0 }, { f: 1 }], shape: 'ball' }],
  '*nn': (n) => [{ ends: [], shape: 'plate', plate: { corners: [n, n], round: true } }],
  'n*':  (n) => [{ ends: [], shape: 'plate', plate: { corners: [], interiorCones: [n] } }],
  nx:    () => [{ ends: [{ f: 0 }, { c: 1, kind: 'cross' }], shape: 'ball' }],
  '22n': () => BALL3, 332: () => BALL3, 432: () => BALL3, 532: () => BALL3,
  '*22n':(n) => [{ ends: [], shape: 'plate', plate: { corners: [2, 2, n], round: true } }],
  '2*n': (n) => [{ ends: [], shape: 'plate', plate: { corners: [n], interiorCones: [2] } }],
  '*332':() => [{ ends: [], shape: 'plate', plate: { corners: [3, 3, 2], round: true } }],
  '3*2': () => [{ ends: [], shape: 'plate', plate: { corners: [2], interiorCones: [3] } }],
  '*432':() => [{ ends: [], shape: 'plate', plate: { corners: [4, 3, 2], round: true } }],
  '*532':() => [{ ends: [], shape: 'plate', plate: { corners: [5, 3, 2], round: true } }],
};
export function piecesSphere(st) {
  const fn = SPHERE_PIECES[st.spec.family];
  return fn ? fn(st.spec.n) : [{ ends: [], shape: 'ball' }];
}

export function liftToS2(v) {
  if (!v || v.length < 2) return null;
  return v.length >= 3 && Number.isFinite(v[2]) ? norm3(v) : onBall(v[0], v[1]);
}

/** Rotate st.view in SO(3) carrying S^2 point (or 2D disc point) `from3` to `to3`. */
export function panSphere(st, from3, to3) {
  const a = liftToS2(from3), b = liftToS2(to3);
  if (!a || !b) return st;
  const k = cross3(a, b), kl = Math.hypot(k[0], k[1], k[2]);
  const ang = Math.atan2(kl, clamp(dot3(a, b), -1, 1));
  if (!(ang > 1e-12) || !(kl > 1e-12)) return st;
  const R = rodrigues((k[0] / kl) * ang, (k[1] / kl) * ang, (k[2] / kl) * ang);
  st.view = fixSO3(mul(R, st.view));
  return st;
}

/** Apply an incremental SO(3) Rodrigues rotation step (wx, wy, wz) in view coordinates. */
export function stepSphere(st, wx, wy, wz = 0, rotation = null) {
  if (!Number.isFinite(wx + wy + wz)) return st;
  const R = rotation || rodrigues(wx, wy, wz);
  st.view = fixSO3(mul(R, st.view));
  return st;
}

/** Slide the sheet the ball is laid out on by (dx, dy) of its own units, by whole periods least: Peirce's square, or the one the ball stands on (standSphere). */
export function panPeirce(st, dx, dy) {
  if (!st || !Number.isFinite(dx + dy)) return st;
  const cur = st.peircePan || [0, 0];
  st.peircePan = wrapSheetPan(st.stand, cur[0] + dx, cur[1] + dy);
  return st;
}

/**
 * How a ball is laid out. Every chart but two shows it as the globe holds it (`ball`). Lee's triangle and Mercator's
 * strip are made from the surface's own axes, so that its symmetries are the sheet's: each has a stand of its own.
 */
export const standOf = (chart) => (chart === 'lee' || chart === 'mercator' ? chart : 'ball');

const rowsView = (x, y, z) => fixSO3([...x, ...y, ...z]);
const toSheet = (a, front) => { const z = norm3([0, 1, 2].map((i) => front[i] - dot3(front, a) * a[i])); return rowsView(cross3(a, z), a, z); };

/**
 * Where the ball of a surface stands when a chart of that stand opens.
 *   ball      as the globe: one of its axes tilted toward the eye.
 *   mercator  its axis of the highest order upright, and a point of its equator in the middle: the strip is then a
 *             frieze, the turns about the axis are its slides, and its pattern comes n times round. The seven kinds of
 *             sphere with one axis (nn, ∗nn, n∗, n×, 22n, ∗22n, 2∗n) give the seven friezes.
 *   lee       as many of its turns as can be are the tetrahedron's own, so that they are symmetries of the plane too:
 *             four points of order 3 of 332, 432, 532 and their kin stand on the sheet's knots, and the sheet is a
 *             wallpaper of the kind 632. A surface with one axis has it in the middle of an edge, in front; on an odd
 *             order that 3 divides it in the middle of a face.
 */
function homeViewSphere(st, stand) {
  const data = getGroupData(st.spec), V = data.defaultView;
  if (stand === 'ball') return V.slice();
  const sites = data.pointSites.filter((s) => s.order > 1), right = V.slice(0, 3), up = V.slice(3, 6), front = V.slice(6, 9);
  const polar = !data.domain, n = st.spec.n || 1;
  if (stand === 'mercator') {
    let a = [0, 0, 1], order = 0;
    if (!polar) for (const s of sites) if (s.order > order || (s.order === order && dot3(s.p, up) > dot3(a, up) + 1e-9)) { a = s.p; order = s.order; }
    let f = polar ? [1, 0, 0] : front, off = 0.9;
    if (!polar) for (const s of sites) {
      const d = Math.abs(dot3(s.p, a));
      if (d < off - 1e-6 || (d < off + 1e-6 && (s.order > order || dot3(s.p, front) > dot3(f, front) + 1e-9))) { f = s.p; off = d; order = s.order; }
    }
    return toSheet(a, f);
  }
  const R23 = Math.sqrt(2 / 3), R13 = Math.sqrt(1 / 3), R12 = Math.SQRT1_2;
  if (!polar) {
    let best = null, most = -Infinity;
    const threes = sites.filter((s) => s.order === 3 && s.f === sites.find((q) => q.order === 3).f);
    for (const a of threes) for (const b of threes) {
      if (Math.abs(dot3(a.p, b.p) + 1 / 3) > 1e-6) continue;
      const z = norm3([0, 1, 2].map((i) => -a.p[i] - b.p[i])), y = norm3([0, 1, 2].map((i) => a.p[i] - b.p[i]));
      const like = dot3(z, front) + dot3(y, up);
      if (like > most + 1e-9) { most = like; best = rowsView(cross3(y, z), y, z); }
    }
    if (best) return best;
  }
  // (where the surface's axis and its first equatorial direction go on the sheet's ball)
  const [axis, first] = n === 1 ? [[0, 1, 0], [0, 0, 1]]
    : n % 2 && n % 3 === 0 ? [[0, R23, R13], [1.5 * R13, -0.5 * R13, 0.5 * R23]]
      : [[0, 0, 1], st.spec.family === '22n' ? [R12, R12, 0] : [1, 0, 0]];
  const third = cross3(axis, first);
  return fixSO3([0, 1, 2].flatMap((i) => [first[i], third[i], axis[i]]));
}

/**
 * Stand the ball for a chart: as it stood there when that stand was left, or as it opens there. Between charts of one
 * stand nothing changes. `anew`: as it opens, whatever was there.
 */
export function standSphere(st, chart, anew = false) {
  const to = standOf(chart), from = st.stand || 'ball';
  if (to === from && !anew) return false;
  if (!anew) (st.stands || (st.stands = {}))[from] = { view: st.view, pan: st.peircePan };
  const was = anew || !st.stands ? null : st.stands[to];
  st.stand = to;
  st.view = was ? was.view.slice() : homeViewSphere(st, to);
  st.peircePan = was ? was.pan.slice() : [0, 0];
  return true;
}

/** The view a bare address of this stand opens with, for the page's own address (page-address.js). */
export const homeTokenSphere = (st) => viewTokenSphere({ view: homeViewSphere(st, st.stand || 'ball'), peircePan: [0, 0] });

export function recentreSphere(st) {
  standSphere(st, st.stand || 'ball', true);
  return st;
}

// ---------------------------------------------------------------------------------------------------------------
// Scene on S^2

function sampleGreatCircle(normal, segments = 64) {
  const F = frameOnS2(normal);
  return sampleCircleFromBasis([F[0], F[3], F[6]], [F[1], F[4], F[7]], segments);
}

/**
 * View-space scene on S^2:
 *   kind:    'S'
 *   key:     canonical key
 *   view:    9-element SO(3) matrix
 *   cones:   [{ f, T, p, order, corner, flip }] — all point features transformed by st.view
 *   rims:    [{ f, T, p, flip, kind }]          — all equatorial band features transformed by st.view
 *   corners: subset of cones where corner === true
 *   segs:    [[a, b], ...]                      — view-space mirror segments (or great-circle samples)
 *   mirrors: [{ n, e1, e2, pts }]               — view-space mirror great circles (body-fixed basis + sampled circle)
 *   glides:  [{ n, e1, e2, pts }]               — view-space antipodal/glide seams (for x, nx)
 *   tiles:   [{ M, flip }]                      — group elements transformed by st.view
 */
export function sceneSphere(st) {
  const data = getGroupData(st.spec), V = st.view;
  const cones = [], corners = [], rims = [];

  for (const s of data.pointSites) {
    const T = mul(V, s.T);
    const entry = {
      f: s.f, T, p: [T[2], T[5], T[8]], order: s.order, corner: !!s.corner, flip: !!s.flip,
      ...(s.polarCap ? { port: true } : {}),
    };
    cones.push(entry);
    if (s.corner) corners.push(entry);
  }
  for (const b of data.bandSites) {
    const T = mul(V, b.T);
    rims.push({ f: b.f, T, p: [T[2], T[5], T[8]], flip: !!b.flip, kind: b.kind });
  }

  const mapCircles = (circles) => circles.map((c0) => ({
    n: norm3(apply(V, c0.n)),
    e1: norm3(apply(V, c0.e1)),
    e2: norm3(apply(V, c0.e2)),
    pts: c0.pts.map((p) => norm3(apply(V, p))),
  }));
  const mirrors = mapCircles(data.mirrorCircles);
  const glides = mapCircles(data.glideCircles);
  const segs = data.mirrorSegs.length
    ? data.mirrorSegs.map(([a, b]) => [norm3(apply(V, a)), norm3(apply(V, b))])
    : mirrors.map((m) => m.pts);
  const tiles = data.group.map((g) => ({ M: mul(V, g.M), flip: g.flip }));

  return {
    kind: 'S',
    key: st.key,
    view: V.slice(),
    cones,
    rims,
    corners,
    segs,
    mirrors,
    glides,
    tiles,
    lines: [],
    rows: [],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Exact spherical Voronoi polygons & prints on S^2

function gnomonicVoronoiS2(nbrs) {
  if (!nbrs.length) return null;
  const BIG = 20;
  let poly = [[-BIG, -BIG], [BIG, -BIG], [BIG, BIG], [-BIG, BIG]];
  for (const q of nbrs) {
    const l = Math.hypot(q.p[0], q.p[1]);
    if (l < 1e-9) continue;
    poly = clipHalfPlane(poly, q.p[0] / l, q.p[1] / l, (1 - q.p[2]) / l, 1e-12);
    if (poly.length < 3) return null;
  }
  if (poly.some(([u, v]) => Math.hypot(u, v) > BIG * 0.8)) return null;
  return poly.map(([u, v]) => norm3([u, v, 1]));
}

export function rippleStepSphere(st) {
  const data = getGroupData(st.spec);
  const totalCopies = Math.max(1, data.pointSites.length + data.bandSites.length);
  const areaEach = (4 * Math.PI) / totalCopies;
  const rad = Math.acos(clamp(1 - areaEach / (2 * Math.PI), -1, 1));
  return Math.max(0.05, rad / 3);
}

export function collarsSphere(st, overlap = OVERLAP, opts = {}) {
  const data = getGroupData(st.spec);
  const own = opts.own === undefined ? OWN : opts.own, hold = Math.min(own, overlap), raw = !!opts.raw, make = opts.make || null;

  return data.features.map((feat, f) => {
    if (feat.siteKind === 'point') {
      const s0 = data.pointSites.find((s) => s.f === f);
      if (!s0) return null;

      if (s0.polarCap) {
        const n = RING_N, w = TAU / n, rBase = s0.polarCap;
        const pt = (k, r) => { const a = w * k, sr = Math.sin(r); return [sr * Math.cos(a), sr * Math.sin(a), Math.cos(r)]; };
        return finishCollar({
          kind: 'cone', key: feat.key, order: 1, n, open: false,
          rs: new Array(n).fill(rBase * (make ? Math.min(1, overlap) : 1)),
          round: (a) => a.slice(), gap: (r) => w * Math.sin(r), reach: (r) => r, pt,
          room: { own: rBase, oth: rBase, hold, overlap }, overlap, own, ribWide: RIB_WIDE, ribThin: RIB_THIN, make,
          polyExtra: make ? null : { reach: rBase, rib: RIB_WIDE },
        });
      }

      const Ti = [s0.T[0], s0.T[3], s0.T[6], s0.T[1], s0.T[4], s0.T[7], s0.T[2], s0.T[5], s0.T[8]];
      const nbrs = [], bandPlanes = [], seenB = new Set();
      for (const q of data.pointSites) {
        const p = apply(Ti, q.p);
        if (sdist(p, [0, 0, 1]) >= 1e-6) nbrs.push({ p, own: q.f === f });
      }
      for (const b of data.bandSites) {
        const m = norm3(apply(Ti, [b.T[2], b.T[5], b.T[8]])), sgn = m[2] < 0 ? -1 : 1;
        const mn = [sgn * m[0], sgn * m[1], sgn * m[2]];
        const bk = `${b.f}:${Math.round(mn[0] * 1e3)},${Math.round(mn[1] * 1e3)},${Math.round(mn[2] * 1e3)}`;
        if (!seenB.has(bk)) { seenB.add(bk); bandPlanes.push({ m: mn, own: b.f === f }); }
      }

      const ord = feat.order || 1, n = Math.min(144, ord * Math.max(1, Math.round(RING_N / ord))), w = TAU / n;
      const rs = new Array(n);
      let minOwn = Math.PI, minOth = Math.PI;
      for (let k = 0; k < n; k++) {
        const a = w * k, vx = Math.cos(a), vy = Math.sin(a);
        let rOwn = Math.PI, rOth = Math.PI;
        const take = (isOwn, r) => { if (isOwn) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; } };
        for (let i = 0; i < nbrs.length; i++) {
          const q = nbrs[i].p, num = 1 - q[2], den = vx * q[0] + vy * q[1];
          if (den <= 1e-12) { if (num > 2 - 1e-9) take(nbrs[i].own, Math.PI / 2); continue; }
          take(nbrs[i].own, Math.atan2(num, den));
        }
        for (let i = 0; i < bandPlanes.length; i++) {
          const m = bandPlanes[i].m, den = 1 - (vx * m[0] + vy * m[1]);
          if (den > 1e-9) take(bandPlanes[i].own, Math.atan2(Math.max(0, m[2]), den));
        }
        if (rOwn < minOwn) minOwn = rOwn;
        if (rOth < minOth) minOth = rOth;
        rs[k] = Math.min(Math.PI - 0.05, Math.min(hold * rOwn, overlap * rOth));
      }

      const blur = ((ROUND * n) / TAU) ** 2;
      const voronoiVerts = !bandPlanes.length ? gnomonicVoronoiS2(nbrs) : null;
      return finishCollar({
        kind: 'cone', key: feat.key, order: ord, n, open: false, rs,
        round: (a) => (raw ? a.slice() : softenLoop(a, blur, false)),
        gap: (r) => w * Math.sin(r), reach: (r) => r,
        pt: (k, r) => { const a = w * k, sr = Math.sin(r); return [sr * Math.cos(a), sr * Math.sin(a), Math.cos(r)]; },
        room: { own: minOwn, oth: minOth, hold, overlap }, overlap, own, ribWide: RIB_WIDE, ribThin: RIB_THIN, make,
        polyExtra: { voronoiVerts },
      });
    }

    const b0 = data.bandSites.find((b) => b.f === f);
    if (!b0) return null;
    const N = BAND_N, w = TAU / N, latBase = b0.reach0 || Math.PI / 4;
    const rBand = Math.min(Math.PI / 2 - 0.05, latBase * (b0.reach0 ? (make ? Math.min(1, overlap) : 1) : overlap));
    return finishCollar({
      kind: 'band', key: feat.key, n: N, open: true, rs: new Array(N).fill(rBand),
      round: (a) => a.slice(), gap: (r) => w * Math.cos(r), reach: (r) => r,
      pt: (k, r) => { const a = w * k, cr = Math.cos(r); return [cr * Math.cos(a), cr * Math.sin(a), Math.sin(r)]; },
      room: { own: latBase, oth: latBase, hold, overlap }, overlap, own, ribWide: RIB_WIDE, ribThin: RIB_THIN, make,
      extra: { i0: 0, floor: 0 }, bounded: false, polyExtra: make ? null : { reach: rBand },
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Spherical Commas

function makeLocalCommaS2(size) {
  const rh = 0.42 * size, a = 0.36 * rh;
  return buildCommaPoly({
    rh, a, phi0: -0.8, sweep: 2.05, N: 12, base: 0, hand: 1, rDecay: 0.1,
    mapPt: (r0, phi0) => {
      const u = r0 * Math.cos(phi0) - 0.35 * rh, v = r0 * Math.sin(phi0);
      const r = Math.hypot(u, v), phi = Math.atan2(v, u);
      return [Math.sin(r) * Math.cos(phi), Math.sin(r) * Math.sin(phi), Math.cos(r)];
    },
  });
}

/**
 * Spherical commas: one asymmetric spherical polygon per group element g in G.
 * Returns { polys: [{ pts: [[x,y,z],...], center: [x,y,z], flip, colorIdx, M }], size }.
 * Points are in model S^2 coordinates; multiply by st.view to get view-space S^2 coordinates.
 */
export function commasSphere(st, style = 'commas') {
  const data = getGroupData(st.spec);
  const size = clamp(0.85 * data.commaClear, 0.035, 0.42);
  const F = frameOnS2(data.commaAt);
  const copies = (basePoly, extra) => data.group.map((g, idx) => ({
    pts: basePoly.map((q) => norm3(apply(g.M, q))),
    center: norm3(apply(g.M, data.commaAt)),
    flip: g.flip,
    colorIdx: g.flip ? 1 : 0,
    M: g.M,
    idx,
    ...extra,
  }));
  if (isMotif(style)) {
    // (a print of motifs.js: its lone figure where the comma stood, as large as the comma was (the comma reaches
    // 0.57 of its size from its place), and under each figure its dark edge, a little larger: `edge` marks those,
    // and they come first, so that every drawer paints them first)
    // (counterclockwise, as the comma goes: by that the canvas tells on a map which side of an outline is the figure's (sphere-draw.js, traceStereoFill). The planks of the Pinwheels go the other way round, and until Wed 30 Dec 2026 the first picture
    // of theirs on the stereographic map and on the two discs of a ball, until the card's painter is there, was all of one color)
    const got = lone(style, 0.57 * size), on = (poly) => lift(area2(poly) < 0 ? poly.slice().reverse() : poly, 'S').map((q) => norm3(apply(F, q)));
    const polys = [];
    for (const poly of got.edge) polys.push(...copies(on(poly), { edge: true }));
    for (const poly of got.fill) polys.push(...copies(on(poly), null));
    return { polys, size, count: polys.length, key: style };
  }
  const basePoly = makeLocalCommaS2(size).map((q) => norm3(apply(F, q)));
  const polys = copies(basePoly, null);
  return { polys, size, count: polys.length, key: '' };
}

// ---------------------------------------------------------------------------------------------------------------
// Great-circle weave on S^2

/**
 * Great-circle weave bands on S^2 with orbit-based color tiers and great-circle crossings for Kagome interlacing.
 * Returns { kind: 'S', bands: [{ n, pts, color, half, tier, index }], crossings: [{ a, b, p, over, under }], count, half }.
 */
export function weaveSphere(st) {
  const data = getGroupData(st.spec);
  const normals = data.weaveNormals;
  const count = normals.length;
  // (where many run through the poles, as wide as the room between two at the equator and no wider: from 39 on)
  const half = Math.min(clamp(0.052 * Math.sqrt(6 / Math.max(3, count)), 0.014, 0.055), Math.PI / (4 * count));
  const hasEq = normals.some((n) => Math.abs(n[2]) > 0.99);
  const polyAxis = st.spec && (st.spec.family === '432' || st.spec.family === '*432');

  // Group great circles into symmetry-consistent color tiers
  let merIdx = 0;
  const bands = normals.map((n0, idx) => {
    const n = norm3(n0);
    const isEq = Math.abs(n[2]) > 0.99;
    const isCoord = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) > 0.99;
    let tier;
    if (hasEq && count >= 3) {
      tier = isEq ? 0 : 1 + (merIdx++ % 2);
    } else if (polyAxis) {
      tier = isCoord ? 0 : 1 + (merIdx++ % 2);
    } else {
      tier = idx % Math.min(3, Math.max(1, count));
    }
    return {
      n,
      pts: sampleGreatCircle(n, 72),
      color: PARTS[tier % PARTS.length],
      half,
      tier,
      index: idx,
    };
  });

  // Precompute pairwise great-circle intersection axes for spherical Kagome interlacing
  const nTiers = new Set(bands.map((b) => b.tier)).size;
  const crossings = [];
  for (let i = 0; i < bands.length; i++) {
    for (let j = i + 1; j < bands.length; j++) {
      const a = bands[i], b = bands[j];
      const c = cross3(a.n, b.n);
      const cl = Math.hypot(c[0], c[1], c[2]);
      if (cl < 1e-5) continue;
      const p = [c[0] / cl, c[1] / cl, c[2] / cl];
      let aOver;
      if (nTiers >= 3 && a.tier !== b.tier) {
        aOver = (a.tier + 1) % 3 === b.tier;
      } else if (a.tier !== b.tier) {
        aOver = a.tier < b.tier;
      } else {
        aOver = ((i + j) & 1) === 0;
      }
      crossings.push({ a: i, b: j, p, over: aOver ? i : j, under: aOver ? j : i });
    }
  }
  return { kind: 'S', key: st.key, bands, crossings, count, half };
}

// ---------------------------------------------------------------------------------------------------------------
// Picking & URL view encoding

export function pickSphere(st, sc, p3, reach = 0.25, fullSphere = false) {
  const p = liftToS2(p3);
  if (!p || !sc) return null;
  const clipBack = !fullSphere && p[2] >= -0.05;
  let best = null;
  for (const c of sc.cones || []) {
    if (clipBack && c.p[2] < -0.05) continue;
    const d = sdist(c.p, p);
    if (d < reach && (!best || d < best.d)) best = { d, hit: { f: c.f } };
  }
  return best ? best.hit : null;
}

/** A turn as four numbers (x, y, z, w), w never below 0. */
export function mat3ToQuat(M) {
  const [x, y, z, w] = quatOfRows([M[0], M[1], M[2]], [M[3], M[4], M[5]], [M[6], M[7], M[8]]);
  const l = Math.hypot(x, y, z, w) || 1;
  const sgn = w < 0 ? -1 : 1;
  return [(sgn * x) / l, (sgn * y) / l, (sgn * z) / l, (sgn * w) / l];
}

/** The turn of four numbers of any length but 0, or null. */
export function quatToMat3(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(l > 1e-12)) return null;
  const x = q[0] / l, y = q[1] / l, z = q[2] / l, w = q[3] / l;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return fixSO3([
    1 - 2 * (yy + zz), 2 * (xy - wz),     2 * (xz + wy),
    2 * (xy + wz),     1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy),     2 * (yz + wx),     1 - 2 * (xx + yy),
  ]);
}

/** A turn as an address has it, four numbers. They have not quite the length 1 as they are written, and read back and written again the last digit of one could be another: they are written so that they come back as they are. */
export function turnToken(R) {
  let text = '';
  for (let k = 0; k < 8; k++) {
    const was = text;
    text = mat3ToQuat(R).map(fine).join('_');
    if (text === was) break;
    R = quatToMat3(text.split('_').map(Number));
  }
  return text;
}

export function viewTokenSphere(st) {
  if (!st || !st.view || !st.view.every(Number.isFinite)) return '';
  const q = mat3ToQuat(st.view);
  const pan = st.peircePan;
  const panned = Array.isArray(pan) && (Math.abs(pan[0]) > 1e-5 || Math.abs(pan[1]) > 1e-5);
  return panned
    ? `${fine(q[0])}_${fine(q[1])}_${fine(q[2])}_${fine(q[3])}_${fine(pan[0])}_${fine(pan[1])}`
    : `${fine(q[0])}_${fine(q[1])}_${fine(q[2])}_${fine(q[3])}`;
}

export function applyViewSphere(st, token) {
  const parts = String(token || '').split('_').map(Number);
  if ((parts.length !== 4 && parts.length !== 6) || !parts.every(Number.isFinite)) return false;
  const M = quatToMat3(parts);
  if (!M) return false;
  st.view = M;
  st.peircePan = parts.length === 6 ? wrapSheetPan(st.stand, parts[4], parts[5]) : [0, 0];
  return true;
}
