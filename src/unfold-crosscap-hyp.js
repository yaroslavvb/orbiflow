// unfold-crosscap-hyp.js — Unfold for closed hyperbolic orbifolds with cone points and one cross-cap (p_1 ... p_k ×):
// 23× and its whole class (24×, 33×, 34×, 222×, 234×, ...). Pure: no DOM, no WebGL.
//
// Geometry. The orientable index-2 subgroup G^+ is the doubled 2k-gon T = tangentialPolygon([p_1,...,p_k, p_1,...,p_k]),
// rotated so that sides k-1 and 2k-1 cross the x-axis perpendicularly at (+-sinh rho, 0). The rotation R_pi(x, y) = (-x, -y)
// maps T onto itself, swapping V_j <-> V_{k+j} and side j <-> side k+j. For each side i of T, g_i = refl_i o R_pi is a
// glide reflection in G = G^+ U g_0 G^+; acting on the doubled pillow, G/G^+ is the antipodal map (u, sheet) -> (R_pi u, 1 - sheet).
//
// Therefore the tile D of the origin [0, 0, 1] under G is T itself, with all 2k edges paired by glide reflections.
// Stage 1 puffs T into a curved bowl (half of the hyperbolic pillow); Stage 2 runs the three acts of folds/crosscap.js
// (pinch along eta = 0, roll by pi, fold back) to close all 2k glide edges onto the cross-cap with no other self-intersection.

import { form, onSheet, apply, mul, boost, rotation, toDisc, toKlein, fromKlein, classify } from './vendor/folding/hyperbolic/h2.js';
import { makeKaleidoscope, tangentialPolygon, polygonVertices } from './vendor/folding/hyperbolic/kaleido.js';
import { RHO_MOST } from './vendor/folding/hyperbolic/orbifolds.js';
import { fineCell } from './vendor/folding/hyperbolic/mesh.js';
import { commaDiscs, printBox, bakeDiscs } from './vendor/folding/hyperbolic/print.js';
import { fanOf } from './vendor/folding/fan.js';
import { crosscapMap, crosscapTimes, crosscapSchedule, actsTiming, ACTS, DOUBLE_FROM, MIDDLE_LABEL } from './vendor/folding/folds/crosscap.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { clamp01, smooth, bakeDiscSize, mendPoint, settle, initHypScene, bookWorld, bookUnfoldKey, handleParts, buildUnfoldBook } from './unfold-handle.js';

const PI = Math.PI;
const KEY = /^h:(\d+(?:\.\d+)*)x$/;
const FAN_RINGS = 48;
const LINE_STEPS = 160;

/** Parse 'h:2.3x' -> [2, 3], or null. */
export function crosscapHypParts(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  const orders = m[1].split('.').map(Number);
  if (orders.length < 2 || !orders.every((n) => Number.isInteger(n) && n >= 2 && n <= 99)) return null;
  // Hyperbolic iff sum(1 - 1/p_i) > 1 <=> sum(1/p_i) < k - 1.
  if (!(orders.reduce((s, n) => s + 1 / n, 0) < orders.length - 1 - 1e-9)) return null;
  return orders;
}

const reachOf = (orders) => {
  const N = tangentialPolygon(orders).normals;
  return Math.max(...polygonVertices(N).map((v) => Math.acosh(Math.max(1, v[2]))));
};

const worlds = new Map();
export const crosscapHypErrors = new Map();

/** The geometry of a hyperbolic cross-cap key (made once), or null. */
export function crosscapHypWorld(key) {
  if (worlds.has(key)) return worlds.get(key);
  const orders = crosscapHypParts(key);
  let W = null;
  if (orders) {
    try {
      const o2 = [...orders, ...orders];
      if (!(reachOf(o2) <= RHO_MOST)) throw new Error(`${key}: corners too far (${reachOf(o2).toFixed(2)})`);
      W = makeWorld(key, orders, o2);
    } catch (e) {
      W = null;
      crosscapHypErrors.set(key, e);
    }
  }
  worlds.set(key, W);
  return W;
}

/**
 * The key of a closed hyperbolic orbifold with cone points and one cross-cap, or null.
 * Covers the whole class p_1 ... p_k × (k >= 2, finite orders, hyperbolic).
 */
export function crosscapHypUnfoldKey(sig) {
  if (!sig || sig.bad || sig.trivial || sig.handles || sig.funnels || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  if ((sig.cross | 0) !== 1 || (sig.mirrors && sig.mirrors.length)) return null;
  const orders = sig.orders || [];
  if (orders.length < 2 || !orders.every((x) => Number.isInteger(x) && x >= 2 && x <= 99)) return null;
  const key = 'h:' + orders.join('.') + 'x';
  return crosscapHypWorld(key) ? key : null;
}

export const canUnfoldCrosscapHyp = (key) => typeof key === 'string' && key.endsWith('x') && key.startsWith('h:') && !!crosscapHypWorld(key);

/**
 * The key of any other hyperbolic non-orientable surface without handles (g === 0, c >= 1: mixed with cusps,
 * mirrors, funnels, or multiple cross-caps such as ∞f∗×, 2∗×, ∗2×, 2f×, 2∞×, ×××, 2××, ∗××, ff×, ∞∞×).
 */
export function crosscapMixUnfoldKey(sig) {
  if (!sig || sig.handles) return null;
  if (crosscapHypUnfoldKey(sig)) return null;
  return bookUnfoldKey(sig);
}

export const canUnfoldCrosscapMix = (key) => (
  typeof key === 'string' && key.startsWith('h:') && key.endsWith('x')
  && !handleParts(key) && !crosscapHypWorld(key) && !!bookWorld(key)
);

export function buildUnfoldCrosscapMix(key, opts = {}) {
  return canUnfoldCrosscapMix(key) ? buildUnfoldBook(key, opts) : null;
}

function makeWorld(key, orders, o2) {
  const kk = orders.length;
  const poly = tangentialPolygon(o2);
  // Rotate so side kk-1 touches the incircle along +x (psi = 0) and side 2kk-1 along -x (psi = pi).
  // Then vertices kk .. 2kk-1 lie strictly in y > 0 (far half) and 0 .. kk-1 lie strictly in y < 0 (near half).
  const nSplit = poly.normals[kk - 1];
  const psi = Math.atan2(-nSplit[1], -nSplit[0]);
  const K = makeKaleidoscope(poly, { tight: true, turn: -psi });
  const Rpi = rotation(PI);

  const O = {
    id: orders.join('.') + 'x',
    K,
    kaleidoscope: false,
    opened: false,
    crosscap: true,
    glued: o2.map(() => true),
    area: K.area,
    features: o2.map((m) => ({ kind: 'cone', order: m, label: String(m) })),
    inG: () => true,
  };

  const edges = K.normals.map((n, i) => {
    const g = mul(K.refl[i], Rpi);
    const s = Math.hypot(n[0], n[1]) || 1;
    return {
      g, cell: null, kind: 'cut', motion: classify(g),
      partner: (i + kk) % (2 * kk), cls: i % kk, halfTurn: false,
      normal: n, h: [-n[0] / s, -n[1] / s, -n[2] / s], flip: 1,
    };
  });

  const D = {
    O,
    seed: [0, 0, 1],
    poly: K.verts.map((v) => toKlein(v)),
    verts: K.verts,
    edges,
    classes: kk,
    angles: o2.map((m) => PI / m),
    area: K.area,
    contains(x, eps = 0) { for (const e of edges) if (form(x, e.normal) < -eps) return false; return true; },
    centre: [0, 0, 1],
    radius: K.rho,
  };

  // Puff profile on T (symmetric under R_pi, 0 on dT, 1 at origin after normalization).
  const far = K.normals.map((n) => Math.max(...K.verts.map((v) => Math.asinh(Math.max(0, form(v, n))))));
  const profile = (u) => {
    let h = 1;
    for (let i = 0; i < 2 * kk; i++) {
      const d = Math.asinh(form(u, K.normals[i]));
      if (!(d > 0)) return 0;
      h *= Math.sqrt(d / far[i]);
    }
    return h;
  };
  const topProf = profile([0, 0, 1]) || 1;

  // R_pi-equivariant map from T (via Klein disc) onto the unit square [-1, 1]^2:
  // y = 0 maps to eta = 0; the kk far cone points V_kk .. V_{2kk-1} map to eta = +1, xi in [+1 .. -1].
  const VK = D.poly;
  const alphas = [];
  for (let j = 0; j < kk; j++) {
    const v = VK[kk + j];
    alphas.push(Math.atan2(v[1], v[0]));
  }
  const targets = [];
  for (let j = 0; j < kk; j++) {
    targets.push(PI / 4 + (j / (kk - 1)) * (PI / 2));
  }
  const mapAngleUpper = (th) => {
    if (th <= alphas[0]) return (th / alphas[0]) * targets[0];
    if (th >= alphas[kk - 1]) return targets[kk - 1] + ((th - alphas[kk - 1]) / (PI - alphas[kk - 1])) * (PI - targets[kk - 1]);
    for (let j = 0; j < kk - 1; j++) {
      if (th <= alphas[j + 1]) return targets[j] + ((th - alphas[j]) / (alphas[j + 1] - alphas[j])) * (targets[j + 1] - targets[j]);
    }
    return targets[kk - 1];
  };

  const mr = [Math.tanh(K.inradius), 0], ml = [-Math.tanh(K.inradius), 0];
  const Vfan = [];
  for (let i = 0; i < 2 * kk; i++) {
    Vfan.push(VK[i]);
    if (i === kk - 1) Vfan.push(mr);
    if (i === 2 * kk - 1) Vfan.push(ml);
  }
  const rayRim = (cx, sy) => {
    for (let i = 0; i < Vfan.length; i++) {
      const a = Vfan[i], b = Vfan[(i + 1) % Vfan.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], det = cx * dy - sy * dx;
      if (Math.abs(det) < 1e-14) continue;
      const r = (a[0] * dy - a[1] * dx) / det, s = (a[0] * sy - a[1] * cx) / det;
      if (r > 0 && s >= -1e-9 && s <= 1 + 1e-9) return r;
    }
    return 1;
  };

  const toSquare = (u) => {
    const kpt = toKlein(u), rad = Math.hypot(kpt[0], kpt[1]);
    if (rad < 1e-12) return [0, 0];
    const cx = kpt[0] / rad, sy = kpt[1] / rad;
    const r = Math.min(1, rad / rayRim(cx, sy));
    const th = Math.atan2(sy, cx);
    let psiSq;
    if (Math.abs(kpt[1]) < 1e-12) psiSq = kpt[0] >= 0 ? 0 : PI;
    else if (kpt[1] > 0) psiSq = mapAngleUpper(th);
    else psiSq = mapAngleUpper(th + PI) - PI;
    const c = Math.cos(psiSq), s = Math.sin(psiSq), m = Math.max(Math.abs(c), Math.abs(s));
    return [(r * c) / m, (r * s) / m];
  };

  const maxR = Math.max(...K.verts.map((v) => { const d = toDisc(v); return Math.hypot(d[0], d[1]); }));
  const hx = 0.85 * maxR, hy = maxR, hz = 0.45 * maxR;
  const map = crosscapMap('cleft');
  const TM = crosscapTimes(0); // work = 0 (Bowl: no creases, puff from t = 0)
  const FREE = (TM.halfStop - TM.zipStart) / (1 - TM.zipStart);
  const { L, D: Dprof, final } = map, gamma = map.gamma, mu = map.mu;

  const recOf = (u) => {
    const d = toDisc(u), [xi, eta] = toSquare(u), zeta = -profile(u) / topProf;
    return { dx: d[0], dy: d[1], xi, eta, zeta };
  };

  // Build boundary samples along each of the 2k edges of T (matching mesh.js / tiling.js boundary format).
  const edgeStep = Math.min(0.02, Math.sqrt(K.area) / LINE_STEPS);
  const buildBoundary = (step, minPts = 2) => K.verts.map((a, i) => {
    const b = K.verts[(i + 1) % (2 * kk)];
    const da = toDisc(a), db = toDisc(b);
    const m = Math.max(minPts, Math.ceil(Math.hypot(db[0] - da[0], db[1] - da[1]) / step) + 1);
    const X = new Float64Array(3 * m);
    for (let j = 0; j < m; j++) {
      const f = j / (m - 1);
      const q = onSheet([a[0] * (1 - f) + b[0] * f, a[1] * (1 - f) + b[1] * f, a[2] * (1 - f) + b[2] * f]);
      X[3 * j] = q[0]; X[3 * j + 1] = q[1]; X[3 * j + 2] = q[2];
    }
    return { edge: i, kind: 'cut', cls: i % kk, X, piece: new Uint16Array(m) };
  });

  // Main folding mesh: fan about [0, 0] with M_R and M_L inserted so NO triangle straddles y = 0 (eta = 0).
  const F = fanOf(Vfan, FAN_RINGS, 1, [0, 0], false);
  const n = F.P.length;
  const X = new Float64Array(3 * n), uv = new Float32Array(2 * n);
  for (let v = 0; v < n; v++) {
    const h = fromKlein(F.P[v][0], F.P[v][1]);
    X[3 * v] = h[0]; X[3 * v + 1] = h[1]; X[3 * v + 2] = h[2];
    const d = toDisc(h);
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
  }
  const tri = new Uint32Array(3 * F.tri.length);
  for (let i = 0; i < F.tri.length; i++) {
    const t = F.tri[i];
    const a = F.P[t[0]], b = F.P[t[1]], c = F.P[t[2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) {
      tri[3 * i] = t[0]; tri[3 * i + 1] = t[1]; tri[3 * i + 2] = t[2];
    } else {
      tri[3 * i] = t[0]; tri[3 * i + 1] = t[2]; tri[3 * i + 2] = t[1];
    }
  }
  const mesh = { n, X, uv, piece: new Uint16Array(n), tri, boundary: buildBoundary(edgeStep, 80), density: 'fan' };

  // Mesh ladder for tiling copies (uses fineCell(K, density) in T's frame).
  const meshOf = (density) => {
    const fc = fineCell(K, density), nv = fc.H.length;
    const Xm = new Float64Array(3 * nv), uvm = new Float32Array(2 * nv), tm = new Uint32Array(3 * fc.tri.length);
    for (let v = 0; v < nv; v++) {
      const h = fc.H[v], d = toDisc(h);
      Xm[3 * v] = h[0]; Xm[3 * v + 1] = h[1]; Xm[3 * v + 2] = h[2];
      uvm[2 * v] = d[0]; uvm[2 * v + 1] = d[1];
    }
    for (let i = 0; i < fc.tri.length; i++) {
      tm[3 * i] = fc.tri[i][0]; tm[3 * i + 1] = fc.tri[i][1]; tm[3 * i + 2] = fc.tri[i][2];
    }
    return { n: nv, X: Xm, uv: uvm, tri: tm, boundary: buildBoundary(Math.max(0.04, 0.25 / Math.max(1, density))), density };
  };

  return { key, orders, kk, K, O, D, Rpi, mesh, meshOf, recOf, hx, hy, hz, map, TM, FREE, L, Dprof, final, gamma, mu, maxR };
}

function makeFold(W) {
  const { hx, hy, hz, TM, FREE, L, Dprof, final, gamma, mu, map } = W;
  const DL = 9, c3 = [0, 0, 0], lineClosed = new Float32Array(3 * DL);
  for (let i = 0; i < DL; i++) {
    const u = i / (DL - 1);
    final(Math.sqrt(1 - u), 0, Math.sqrt(u), c3);
    lineClosed[3 * i] = hx * c3[0]; lineClosed[3 * i + 1] = hy * c3[1]; lineClosed[3 * i + 2] = -hz * c3[2];
  }
  const lineShare = (s) => (s >= 1 ? 1 : s * smooth((s - DOUBLE_FROM) / (1 - DOUBLE_FROM)));
  const sched = [0, 0, 0], tm = [0, 0, 0, 0, 0];

  const put = (rec, t, out, o) => {
    if (!(t > 0)) { out[o] = rec.dx; out[o + 1] = rec.dy; out[o + 2] = 0; return; }
    if (t >= 1) {
      final(rec.xi, rec.eta, rec.zeta, c3);
      out[o] = hx * c3[0]; out[o + 1] = hy * c3[1]; out[o + 2] = -hz * c3[2];
      return;
    }
    crosscapSchedule(t, sched, 0, TM);
    const beta = sched[1], sZip = sched[2];
    const bx = rec.dx + beta * (hx * rec.xi - rec.dx);
    const by = rec.dy + beta * (hy * rec.eta - rec.dy);
    const bz = beta * hz * rec.zeta;
    if (!(sZip > 0)) { out[o] = bx; out[o + 1] = by; out[o + 2] = -bz; return; }
    actsTiming((t - TM.zipStart) / (1 - TM.zipStart), 1, tm, ACTS, FREE);
    const sig = tm[0], kap = tm[1], del = tm[2], ws = 1 - sig, rr = 1 + sig * (gamma - 1);
    const liftK = ACTS.lift * hy * Math.sin(PI * del * del), back = tm[4];
    const xi = rec.xi, eta = rec.eta, zeta = rec.zeta, z2 = zeta * zeta;
    const a = hx * xi, b = hz * zeta * rr;
    let zx, zy, zz;
    if (eta >= 0) {
      const f = ws + sig * L(eta);
      zx = f * a; zy = hy * (ws * eta + sig * (Dprof(eta) + mu * z2)); zz = f * b;
    } else {
      const l = -L(eta), f = ws + sig * l, half = -ws * eta + sig * Dprof(eta);
      const gate = ws > 0 ? (sig * l) / (sig * l + ws) : 1, ang = PI * kap * smooth(gate);
      const co = Math.cos(ang), si = ang === PI ? 0 : Math.sin(ang);
      zx = f * (co * a - si * b);
      zz = f * (si * a + co * b) + liftK * half;
      const wn = 1 - smooth(-eta / ACTS.neck), shift = wn + (1 - wn) * del;
      zy = hy * (sig * mu * z2 * shift + (2 * back - 1) * half);
    }
    if (beta < 1) {
      zx += bx - hx * xi; zy += by - hy * eta; zz += bz - hz * zeta;
    }
    out[o] = zx; out[o + 1] = zy; out[o + 2] = -zz;
  };

  return {
    still: false,
    stops: [{ t: 0, label: 'flat' }, { t: TM.halfStop, label: MIDDLE_LABEL }, { t: 1, label: 'cross-cap' }],
    duration: 7,
    work: 0,
    times: TM,
    finalMap: map,
    frame: { xc: 0, yc: 0, hx, hy, hz, sx: 1, sy: 1 },
    put,
    doubleLine(t) {
      if (!(t > TM.zipStart)) return [];
      if (t >= 1) return [lineClosed.slice()];
      const s = actsTiming((t - TM.zipStart) / (1 - TM.zipStart), 1, tm, ACTS, FREE)[0];
      const k = lineShare(s);
      if (!(k > 0)) return [];
      const out = new Float32Array(3 * DL);
      for (let i = 0; i < DL; i++) {
        out[3 * i] = k * lineClosed[3 * i]; out[3 * i + 1] = k * lineClosed[3 * i + 1]; out[3 * i + 2] = k * lineClosed[3 * i + 2];
      }
      return [out];
    },
  };
}

/** Comma print baked over printBox(D), invariant under G = G^+ U g_0 G^+. */
function bakePrintOf(W, size) {
  const { K, D, Rpi } = W, box = printBox(D, 0.09), side = box[2], texel = side / size, range = 6 * texel;
  const cx = box[0] + side / 2, cy = box[1] + side / 2, half = side / 2 + range;
  const rIn = K.inradius;
  // Place a comma in the far half (y > 0) of T, so on the closed cross-cap it lies cleanly on the visible top sheet.
  const at = onSheet([0.12 * Math.sinh(rIn), 0.42 * Math.sinh(rIn), Math.cosh(0.44 * rIn)]);
  const B = mul(boost(at), rotation(0.75));
  const mark = { x: 0, y: 0, turn: 0, sigma: 0.34 * rIn, e: 0.72, stout: 0, tip: 0 };
  const discs = commaDiscs(mark, 96).map((d) => ({ c: onSheet(apply(B, d.c)), R: d.R }));
  let far = 0;
  for (const d of discs) far = Math.max(far, Math.acosh(Math.max(1, d.c[2])) + d.R);
  // Bound the hyperbolic reach by D itself (radius tanh(K.rho / 2) + 6 texels), not the corners of its bounding square
  // which can lie outside the Poincaré disc when K.rho > 1.76 (e.g. 234×, 2222×).
  const rMax = Math.min(0.995, Math.hypot(cx, cy) + Math.tanh(K.rho / 2) + range);
  const reach = 2 * Math.atanh(rMax);
  const cells = K.cellsNear([0, 0, 1], reach + far + 1e-6);
  const out = [];
  for (const cell of cells) {
    const g = (cell.word.length & 1) === 0 ? cell.M : mul(cell.M, Rpi);
    for (const d of discs) {
      const c = apply(g, d.c), w = c[2] > 1 ? c[2] : 1, dc = Math.acosh(w);
      const a = Math.tanh((dc - d.R) / 2), b = Math.tanh((dc + d.R) / 2);
      const l = Math.hypot(c[0], c[1]), mm = (a + b) / 2, r = (b - a) / 2;
      const x = l > 1e-300 ? (c[0] / l) * mm : 0, y = l > 1e-300 ? (c[1] / l) * mm : 0;
      if (Math.abs(x - cx) > half + r || Math.abs(y - cy) > half + r) continue;
      out.push(x, y, r);
    }
  }
  return bakeDiscs(Float64Array.from(out), box, size);
}

export function buildUnfoldCrosscapHyp(key) {
  const W = crosscapHypWorld(key);
  if (!W) return null;
  const { kk, K, O, D, mesh, recOf } = W, n = mesh.n;
  const fold = makeFold(W);
  const recs = new Array(n);
  for (let v = 0; v < n; v++) recs[v] = recOf([mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]]);
  const seamOf = new Map();
  const edges = mesh.boundary.map((b) => {
    const m = b.piece.length, rs = new Array(m);
    for (let i = 0; i < m; i++) rs[i] = recOf([b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]]);
    seamOf.set(b.edge, b.cls);
    return { edge: b.edge, mirror: false, color: hexToRgb(classColor(b.cls)), seam: b.cls, X: b.X, cells: b.piece, recs: rs, out: new Float32Array(3 * m) };
  });
  const cones = K.verts.map((q, i) => ({
    q, cell: 0, h: 0, rec: recOf(q), order: W.orders[i % kk], onMirror: false,
    label: String(W.orders[i % kk]), cls: i % kk, p: [0, 0, 0],
  }));
  let print = null;
  try { print = bakePrintOf(W, bakeDiscSize(D)); } catch { print = null; }
  const scene = {
    id: key,
    group: { id: key, fold: 'crosscap', shape: 'cross-cap' },
    domain: D,
    fold,
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece },
    n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n),
    edges, creases: [], cuts: [], cutsFlat: [], cones,
    stops: fold.stops, duration: fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    hyp: {
      O, D, mesh, def: { shape: 'cross-cap' }, flat: null, fold: null,
      crosscap: { W, recs, fold },
      map: mapUnfoldCrosscapHyp,
      meshOf: W.meshOf,
    },
  };
  return initHypScene(scene, mapUnfoldCrosscapHyp);
}

export function mapUnfoldCrosscapHyp(scene, t) {
  t = clamp01(t);
  const { recs, fold } = scene.hyp.crosscap, { pos, n } = scene;
  let bad = 0;
  const place = (rec, arr, o) => { fold.put(rec, t, arr, o); bad += mendPoint(arr, o); };
  for (let v = 0; v < n; v++) { fold.put(recs[v], t, pos, 3 * v); bad += mendPoint(pos, 3 * v); }
  for (const e of scene.edges) for (let i = 0; i < e.recs.length; i++) place(e.recs[i], e.out, 3 * i);
  for (const c of scene.cones) place(c.rec, c.p, 0);
  scene.axis = fold.doubleLine(t);
  return settle(scene, t, bad);
}
