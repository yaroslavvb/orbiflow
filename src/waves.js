// waves.js — Ripples wavefield model: staggered expanding spiral waves by feature via method of images.
// Pure: no DOM, no WebGL (test/waves.test.js).
//   buildWaves(model, domain, sc, prev) -> wave set with sites & copies
//   stepWaves(set, dt), dropsAt(set, t), packWaves(set, t, A, B, C, D), waveAt(set, t, x), WAVE_TUNE

import { jetNozzles, jetFrames, jetRadius, JET_INKS } from './jets.js';
import { rippleStep, RIPPLES } from './prints.js';
import { sigText } from './model.js';
import { foldPoint } from './fluid-domain.js';
import { mul, rot, horo, det as det3, apply as apply3, mdot, inv as invH } from './hyp.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const wrap01 = (x) => { const r = x - Math.floor(x); return r >= 1 || r < 0 ? 0 : r; };
const TAU = 2 * Math.PI;
const MAX_SPIRAL_ARMS = 12;

/**
 * The numbers of the print.
 *   beat       seconds from one feature's pebble to the next feature's
 *   loopLeast  the loop is no shorter than this (a surface of one or two features: its pebbles fall evenly through
 *              it); loopMost: nor longer (where there are more features than fit, they come quicker)
 *   reach      how far a ring goes, in radii of the disc that has its feature's share of the pattern (of a point
 *              of order n, the n copies of the surface that meet there)
 *   far        and no farther than this in a hyperbolic plane's own measure: beyond it the copies of a pebble that
 *              must be drawn multiply as e to the distance
 *   life       seconds a ring is in the water, on the mean of a surface's pebbles. All of a surface's rings go at
 *              one speed, as waves of one water do: the mean of their reaches in this time. So a ring that goes
 *              farther than the mean lasts longer.
 *   crests     rings a pebble sends out, one behind another; gap: from one to the next, in the surface's unit,
 *              which is the mean of those radii; width: half the width of one, in units; fall: each as strong as
 *              this part of the one before it. On a surface of few features the unit is large and the rings would
 *              be bands: for the rings' make the unit levels off at `level` (of the hyperbolic plane's measure, of
 *              a flat surface's, of a sphere's radians), which is some twenty-odd pixels from ring to ring.
 *   rise       seconds in which a pebble's splash comes up; fade: the last part of a ring's way over which it
 *              thins to nothing; ebb: how much of its strength it has lost by then to its growing alone
 *   row        pebbles along a line that closes
 *   mouth      how far out of a cusp, beyond its horocycle of length 1, its pebble falls
 *   most       copies of pebbles a frame is drawn from, at most (waves-gl.js has room for WAVE_ROOM). Where a
 *              surface would need more, all its rings go less far.
 *   px         a crest is drawn no wider than this many pixels of the page either side of its line, however far
 *              the picture is zoomed in: a zoom finds the lines as fine as before, and farther apart
 *   wake       how strongly the water a ring has passed over is lit, as a part of the ring's own strength: the
 *              disc a pebble's rings have covered shows faintly, and where two discs lie over one another, more
 *   gain       how strong the whole picture is drawn; scale: the part of the screen's own pixels it is drawn at;
 *              time: for measuring, a frame's time (fn.waves().gl.ms) is the graphics card's time over it
 *   inks       `kind`: a kind of feature has one colour (the first such feature's); `own`: every feature has its
 *              own, as its mark and its jet have
 */
export const WAVE_TUNE = {
  beat: 1.5,
  loopLeast: 4.5,
  loopMost: 13.5,
  reach: 2.1,
  far: 1.7,
  life: 4.2,
  crests: 3,
  gap: 0.27,
  width: 0.042,
  level: { H: 0.54, E: 0.63, S: 0.105 },
  fall: 0.58,
  rise: 0.09,
  fade: 0.55,
  ebb: 0.4,
  row: 2,
  mouth: 0.45,
  most: 240,
  px: 3.2,
  wake: 0.1,
  spiral: 1,
  gain: 1,
  scale: 1,
  time: false,
  inks: 'kind',
};
/** How many copies the shader has room for (waves-gl.js). */
export const WAVE_ROOM = 256;

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: (d) => { const c = Math.cosh(d), sh = Math.sinh(d); return [c, 0, sh, 0, 1, 0, sh, 0, c]; },
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), sn = Math.sin(d); return [c, 0, sn, 0, 1, 0, -sn, 0, c]; },
};
/** How many steps a place may take to come home to the fluid's ground. */
const FOLDS = 96;
/** The radius of the disc that has `own` times the area of the disc of radius r0. */
function radiusOf(K, r0, own) {
  if (K === 'H') return Math.acosh(1 + own * (Math.cosh(r0) - 1));
  if (K === 'S') return Math.acos(Math.max(-1, 1 - own * (1 - Math.cos(Math.min(Math.PI, r0)))));
  return Math.sqrt(own) * r0;
}
const placeOf = (F) => [F[2], F[5], F[8]];
const col0Of = (F) => [F[0], F[3], F[6]];
const col1Of = (F) => [F[1], F[4], F[7]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const invS = (m) => [
  m[0], m[3], m[6],
  m[1], m[4], m[7],
  m[2], m[5], m[8],
];
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Orthonormalize tangent basis (e1, e2) at hyperboloid point p, preserving handedness. */
function orthoH(p, e1, e2) {
  const d1 = mdot(e1, p);
  let x1 = e1[0] + d1 * p[0], y1 = e1[1] + d1 * p[1], z1 = e1[2] + d1 * p[2];
  let l1 = Math.sqrt(Math.max(0, x1 * x1 + y1 * y1 - z1 * z1));
  if (!(l1 > 1e-9)) {
    // Fallback tangent vector orthogonal to p
    const a = Math.abs(p[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0];
    const da = mdot(a, p);
    x1 = a[0] + da * p[0]; y1 = a[1] + da * p[1]; z1 = a[2] + da * p[2];
    l1 = Math.sqrt(Math.max(1e-18, x1 * x1 + y1 * y1 - z1 * z1));
  }
  const u1 = [x1 / l1, y1 / l1, z1 / l1];
  const d2 = mdot(e2, p), d12 = mdot(e2, u1);
  let x2 = e2[0] + d2 * p[0] - d12 * u1[0];
  let y2 = e2[1] + d2 * p[1] - d12 * u1[1];
  let z2 = e2[2] + d2 * p[2] - d12 * u1[2];
  let l2 = Math.sqrt(Math.max(0, x2 * x2 + y2 * y2 - z2 * z2));
  if (!(l2 > 1e-9)) {
    // Lorentz cross product p x_L u1 gives a unit vector orthogonal to both p and u1
    x2 = p[1] * u1[2] - p[2] * u1[1];
    y2 = p[2] * u1[0] - p[0] * u1[2];
    z2 = -(p[0] * u1[1] - p[1] * u1[0]);
    l2 = Math.sqrt(Math.max(1e-18, x2 * x2 + y2 * y2 - z2 * z2));
  }
  return [u1, [x2 / l2, y2 / l2, z2 / l2]];
}

/** Orthonormalize tangent basis (e1, e2) at unit sphere point p, preserving handedness. */
function orthoS(p, e1, e2) {
  const d1 = dot3(e1, p);
  let x1 = e1[0] - d1 * p[0], y1 = e1[1] - d1 * p[1], z1 = e1[2] - d1 * p[2];
  let l1 = Math.hypot(x1, y1, z1);
  if (!(l1 > 1e-9)) {
    const a = Math.abs(p[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0];
    const da = dot3(a, p);
    x1 = a[0] - da * p[0]; y1 = a[1] - da * p[1]; z1 = a[2] - da * p[2];
    l1 = Math.hypot(x1, y1, z1) || 1;
  }
  const u1 = [x1 / l1, y1 / l1, z1 / l1];
  const d2 = dot3(e2, p), d12 = dot3(e2, u1);
  let x2 = e2[0] - d2 * p[0] - d12 * u1[0];
  let y2 = e2[1] - d2 * p[1] - d12 * u1[1];
  let z2 = e2[2] - d2 * p[2] - d12 * u1[2];
  let l2 = Math.hypot(x2, y2, z2);
  if (!(l2 > 1e-9)) {
    x2 = p[1] * u1[2] - p[2] * u1[1];
    y2 = p[2] * u1[0] - p[0] * u1[2];
    z2 = p[0] * u1[1] - p[1] * u1[0];
    l2 = Math.hypot(x2, y2, z2) || 1;
  }
  return [u1, [x2 / l2, y2 / l2, z2 / l2]];
}

/** Orthonormalize 2D Euclidean basis (e1, e2), preserving handedness. */
function orthoE(e1, e2) {
  let l1 = Math.hypot(e1[0], e1[1]);
  const u1 = l1 > 1e-9 ? [e1[0] / l1, e1[1] / l1, 0] : [1, 0, 0];
  const d12 = e2[0] * u1[0] + e2[1] * u1[1];
  let x2 = e2[0] - d12 * u1[0], y2 = e2[1] - d12 * u1[1];
  const l2 = Math.hypot(x2, y2);
  const u2 = l2 > 1e-9 ? [x2 / l2, y2 / l2, 0] : [-u1[1], u1[0], 0];
  return [u1, u2];
}

function defaultFrameOf(K, P) {
  if (K === 'H') {
    const [e1, e2] = orthoH(P, [1, 0, 0], [0, 1, 0]);
    const detF = det3([e1[0], e2[0], P[0], e1[1], e2[1], P[1], e1[2], e2[2], P[2]]);
    return detF < 0 ? [e1, [-e2[0], -e2[1], -e2[2]]] : [e1, e2];
  }
  if (K === 'S') {
    const [e1, e2] = orthoS(P, [1, 0, 0], [0, 1, 0]);
    const detF = det3([e1[0], e2[0], P[0], e1[1], e2[1], P[1], e1[2], e2[2], P[2]]);
    return detF < 0 ? [e1, [-e2[0], -e2[1], -e2[2]]] : [e1, e2];
  }
  return [[1, 0, 0], [0, 1, 0]];
}

/** Extract right-handed tangent basis (e1, e2) at P in geometry K from frame matrix F. */
function basisFromFrame(K, P, F) {
  if (!F) return defaultFrameOf(K, P);
  if (K === 'H') {
    const [e1, e2] = orthoH(P, col0Of(F), col1Of(F));
    const detF = det3([e1[0], e2[0], P[0], e1[1], e2[1], P[1], e1[2], e2[2], P[2]]);
    return detF < 0 ? [e1, [-e2[0], -e2[1], -e2[2]]] : [e1, e2];
  }
  if (K === 'S') {
    const [e1, e2] = orthoS(P, col0Of(F), col1Of(F));
    const detF = det3([e1[0], e2[0], P[0], e1[1], e2[1], P[1], e1[2], e2[2], P[2]]);
    return detF < 0 ? [e1, [-e2[0], -e2[1], -e2[2]]] : [e1, e2];
  }
  const [e1, e2] = orthoE(col0Of(F), col1Of(F));
  return e1[0] * e2[1] - e1[1] * e2[0] < 0 ? [e1, [-e2[0], -e2[1], 0]] : [e1, e2];
}

const gcd = (a, b) => { a = Math.abs(a | 0); b = Math.abs(b | 0); while (b) { const t = a % b; a = b; b = t; } return a || 1; };
const lcm = (a, b) => (a && b ? Math.round((a * b) / gcd(a, b)) : a || b || 1);

/**
 * Given a stabilizer reflection acting on (e1, e2) with image r1 = h(e1), r2 = h(e2), return the unit angle alpha
 * of its fixed mirror axis in the (e1, e2) tangent plane.
 */
function reflectionAxisAngle(c11, c21, c12, c22) {
  // Reflection matrix in (e1, e2) coords is [[cos 2a, sin 2a], [sin 2a, -cos 2a]].
  // Fixed axis satisfies R u = u, i.e. 2a = atan2(sin 2a, cos 2a) = atan2(c21, c11).
  const a2 = Math.atan2(0.5 * (c21 + c12), 0.5 * (c11 - c22));
  return 0.5 * a2;
}

/** Update rotational stabilizer order from a rotation angle phi (radians). */
function updateRotOrder(order, phi) {
  let a = Math.abs(phi) % TAU;
  if (a > Math.PI) a = TAU - a;
  if (!(a > 1e-3)) return order;
  const k = Math.round(TAU / a);
  if (k >= 2 && k <= 64 && Math.abs(a - TAU / k) < 0.04) return lcm(order, k);
  // Check rational multiple p/q with small denominator q <= 24
  for (let q = 2; q <= 24; q++) {
    const p = Math.round((a * q) / TAU);
    if (p >= 1 && p < q && Math.abs(a - (TAU * p) / q) < 0.02) return lcm(order, Math.round(q / gcd(p, q)));
  }
  return order;
}

/** Rotate a tangent basis (e1, e2) by angle alpha in its own plane. */
function rotateBasis(e1, e2, alpha) {
  const c = Math.cos(alpha), s = Math.sin(alpha);
  return [
    [c * e1[0] + s * e2[0], c * e1[1] + s * e2[1], c * e1[2] + s * e2[2]],
    [-s * e1[0] + c * e2[0], -s * e1[1] + c * e2[1], -s * e1[2] + c * e2[2]],
  ];
}

/** Choose spiral arm count m for a site with rotational stabilizer order n: m = n for n >= 2 (<= MAX), 2 for n = 1. */
function spiralArmsFor(order) {
  const n = Math.max(1, Math.round(order) || 1);
  if (n > MAX_SPIRAL_ARMS) return 0;
  return n >= 2 ? n : 2;
}

// ---- how far a point is beyond the fluid's ground -------------------------------------------------------------------
// A hyperbolic fluid's ground is the points no farther from the middle than from any image of it (fluid-domain.js: a
// wall's w is that image). A point's distance beyond one wall is exact; beyond the ground it is at least the
// greatest of those (it is more only past a corner), which is all that is asked: a copy kept that is not needed
// costs a little, a copy dropped that is needed is a ring with a piece missing.
//
// A ground that closes (no cusp, no funnel) lies within the circle about the middle through its farthest corner
// (fluid-domain.js, rMaxP). The walls the fluid keeps are those that cut its own box, and out by the rim of the plane
// they leave strips between them that no wall closes: places there pass for ground and are not. So a point is also
// as far beyond the ground as it is beyond that circle.
function beyondH(domain, x) {
  let worst = 0;
  for (const wl of domain.walls || []) {
    const w = wl.w, out = x[2] - (x[2] * w[2] - x[0] * w[0] - x[1] * w[1]);
    if (out > 0) { const s = out / Math.sqrt(Math.max(1e-300, 2 * (w[2] - 1))); if (s > worst) worst = s; }
  }
  const far = Math.asinh(worst), core = coreOf(domain);
  return core < Infinity ? Math.max(far, Math.acosh(Math.max(1, x[2])) - core) : far;
}
/** How far from its middle a hyperbolic ground reaches, where it closes (Infinity where it has a cusp or a funnel, or is not known). */
function coreOf(domain) {
  if (!domain || domain.hasIdeal || domain.hasFunnel || !(domain.rMaxP > 0) || !(domain.rMaxP < 0.999)) return Infinity;
  return 2 * Math.atanh(domain.rMaxP) + 1e-6;
}

/**
 * Points of the hyperbolic plane kept once each. Two are one point when they are nearer than SAME, and far from the
 * middle than that many times the square of how far out they stand: a copy is reached by many ways, and out there,
 * where a motion's entries are in the hundreds, the ways disagree in the sixth decimal on three handles and in the
 * third on four. (Two copies that are truly two are a closed line's length apart, or a turn about a cone point.)
 */
const SAME = 1e-4;
function keeper() {
  const map = new Map(), cell = 2e-3;
  const key = (i, j) => i * 2097143 + j;
  return (p, idx) => {
    const k = 1 / (1 + p[2]), i = Math.round((p[0] * k) / cell), j = Math.round((p[1] * k) / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = map.get(key(i + a, j + b));
      if (!list) continue;
      for (const item of list) {
        const q = item.p;
        const dx = p[0] - q[0], dy = p[1] - q[1], dz = (dx * (p[0] + q[0]) + dy * (p[1] + q[1])) / (p[2] + q[2]);
        const same = SAME * Math.max(1, p[2] * p[2]);
        if (0.5 * (dx * dx + dy * dy - dz * dz) < 0.5 * same * same) return item.idx;
      }
    }
    const at = key(i, j), list = map.get(at);
    const entry = { p, idx };
    if (list) list.push(entry); else map.set(at, [entry]);
    return -1;
  };
}

/** The most copies one pebble is looked for: a ground that is not exact could hand back copies without end. */
const COPIES_MOST = 400;

/**
 * The copies of the point P of a hyperbolic fluid's ground that stand within `need` of that ground: P itself and
 * its images under the surface's own motions. Each copy carries the transported tangent frame (e1, e2) and orientation
 * parity det = ±1. Duplicate hits detect any reflection/rotation stabilizer at P and align e1 with the mirror axis.
 */
function copiesH(domain, P, need, frame = null) {
  const [baseE1, baseE2] = frame && frame.e1 && frame.e2 ? orthoH(P, frame.e1, frame.e2) : defaultFrameOf('H', P);
  const out = [{ p: [P[0], P[1], P[2]], e1: baseE1, e2: baseE2, det: 1, far: 0 }];
  const mats = [I3];
  const fresh = keeper(), walls = domain.walls || [];
  const wallDet = walls.map((wl) => (wl.flip ? -1 : det3(wl.g) < 0 ? -1 : 1));
  fresh(out[0].p, 0);
  let onMirror = !!(frame && frame.mirror);
  let stabOrder = Math.max(1, Math.round((frame && frame.order) || 1));
  let mirrorAlpha = null;
  const reflAngles = [];
  for (let at = 0; at < out.length && out.length < COPIES_MOST; at++) {
    const x = out[at].p, mAt = mats[at], detAt = out[at].det;
    for (let wi = 0; wi < walls.length; wi++) {
      const g = walls[wi].g;
      const y0 = g[0] * x[0] + g[1] * x[1] + g[2] * x[2], y1 = g[3] * x[0] + g[4] * x[1] + g[5] * x[2];
      const y = [y0, y1, Math.hypot(1, y0, y1)];
      if (!Number.isFinite(y[2])) continue;
      const far = beyondH(domain, y);
      if (far > need) continue;
      const hit = fresh(y, out.length);
      const mNew = mul(g, mAt), detNew = wallDet[wi] * detAt;
      if (hit >= 0) {
        // Stabilizer element h = M_hit^{-1} * mNew fixes P
        const h = mul(invH(mats[hit]), mNew);
        const detH = out[hit].det * detNew;
        const r1 = apply3(h, baseE1), r2 = apply3(h, baseE2);
        const c11 = mdot(r1, baseE1), c21 = mdot(r1, baseE2);
        const c12 = mdot(r2, baseE1), c22 = mdot(r2, baseE2);
        if (detH < 0) {
          onMirror = true;
          const alpha = reflectionAxisAngle(c11, c21, c12, c22);
          if (mirrorAlpha === null) mirrorAlpha = alpha;
          for (const prevA of reflAngles) stabOrder = updateRotOrder(stabOrder, 2 * (alpha - prevA));
          if (reflAngles.length < 16) reflAngles.push(alpha);
        } else {
          stabOrder = updateRotOrder(stabOrder, Math.atan2(c21, c11));
        }
        continue;
      }
      const [e1, e2] = orthoH(y, apply3(mNew, baseE1), apply3(mNew, baseE2));
      out.push({ p: y, e1, e2, det: detNew, far });
      mats.push(mNew);
      if (out.length >= COPIES_MOST) break;
    }
  }
  let finE1 = baseE1, finE2 = baseE2;
  if (mirrorAlpha !== null && Math.abs(mirrorAlpha) > 1e-9) {
    [finE1, finE2] = rotateBasis(baseE1, baseE2, mirrorAlpha);
    [finE1, finE2] = orthoH(P, finE1, finE2);
    for (let i = 0; i < out.length; i++) {
      const [e1, e2] = orthoH(out[i].p, apply3(mats[i], finE1), apply3(mats[i], finE2));
      out[i].e1 = e1; out[i].e2 = e2;
    }
  }
  out.onMirror = onMirror;
  out.stabOrder = stabOrder;
  out.e1 = finE1;
  out.e2 = finE2;
  return out;
}

/**
 * The same on a flat surface. A place is told in the fluid's own cell: (U, V) there, and U e1 + V e2 in the plane
 * (the cell's corner is the origin). Each copy carries its transported 2D tangent frame (e1, e2) under A = E * sy.M * inv.
 */
function copiesE(domain, P, need, frame = null) {
  const [a, b, c, d] = domain.inv, e1Lat = domain.e1, e2Lat = domain.e2;
  const U0 = a * P[0] + b * P[1], V0 = c * P[0] + d * P[1] + (domain.frieze ? 0.5 : 0);
  const syms = Array.isArray(domain.syms) && domain.syms.length ? domain.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
  const area = Math.abs(e1Lat[0] * e2Lat[1] - e1Lat[1] * e2Lat[0]) || 1;
  const hU = area / (Math.hypot(e2Lat[0], e2Lat[1]) || 1), hV = area / (Math.hypot(e1Lat[0], e1Lat[1]) || 1);
  const [baseE1, baseE2] = frame && frame.e1 && frame.e2 ? orthoE(frame.e1, frame.e2) : defaultFrameOf('E', P);
  const planeLin = (M) => {
    // A = E * M * inv: maps plane vector (vx, vy) to plane vector
    const m0 = M[0] * a + M[1] * c, m1 = M[0] * b + M[1] * d;
    const m2 = M[2] * a + M[3] * c, m3 = M[2] * b + M[3] * d;
    return [
      e1Lat[0] * m0 + e2Lat[0] * m2, e1Lat[0] * m1 + e2Lat[0] * m3,
      e1Lat[1] * m0 + e2Lat[1] * m2, e1Lat[1] * m1 + e2Lat[1] * m3,
    ];
  };
  const apply2 = (A, v) => [A[0] * v[0] + A[1] * v[1], A[2] * v[0] + A[3] * v[1], 0];
  const base = [];
  let onMirror = !!(frame && frame.mirror);
  let stabOrder = Math.max(1, Math.round((frame && frame.order) || 1));
  let mirrorAlpha = null;
  const reflAngles = [];
  for (const sy of syms) {
    let U = sy.M[0] * U0 + sy.M[1] * V0 + sy.t[0], V = sy.M[2] * U0 + sy.M[3] * V0 + sy.t[1];
    if (!domain.rosette) { U = wrap01(U); if (!domain.frieze) V = wrap01(V); }
    const A = planeLin(sy.M);
    const detA = A[0] * A[3] - A[1] * A[2] < 0 ? -1 : 1;
    let hit = -1;
    for (let qi = 0; qi < base.length; qi++) {
      const q = base[qi];
      let du = U - q.U, dv = V - q.V;
      if (!domain.rosette) { du -= Math.round(du); if (!domain.frieze) dv -= Math.round(dv); }
      if (Math.hypot(du * e1Lat[0] + dv * e2Lat[0], du * e1Lat[1] + dv * e2Lat[1]) < 1e-7 * Math.sqrt(area)) { hit = qi; break; }
    }
    if (hit >= 0) {
      // Orthogonal inverse of base[hit].A is transpose A_hit^T
      const Ah = base[hit].A;
      const h = [
        Ah[0] * A[0] + Ah[2] * A[2], Ah[0] * A[1] + Ah[2] * A[3],
        Ah[1] * A[0] + Ah[3] * A[2], Ah[1] * A[1] + Ah[3] * A[3],
      ];
      const detH = base[hit].det * detA;
      const r1 = apply2(h, baseE1), r2 = apply2(h, baseE2);
      const c11 = r1[0] * baseE1[0] + r1[1] * baseE1[1], c21 = r1[0] * baseE2[0] + r1[1] * baseE2[1];
      const c12 = r2[0] * baseE1[0] + r2[1] * baseE1[1], c22 = r2[0] * baseE2[0] + r2[1] * baseE2[1];
      if (detH < 0) {
        onMirror = true;
        const alpha = reflectionAxisAngle(c11, c21, c12, c22);
        if (mirrorAlpha === null) mirrorAlpha = alpha;
        for (const prevA of reflAngles) stabOrder = updateRotOrder(stabOrder, 2 * (alpha - prevA));
        if (reflAngles.length < 16) reflAngles.push(alpha);
      } else {
        stabOrder = updateRotOrder(stabOrder, Math.atan2(c21, c11));
      }
      continue;
    }
    base.push({ U, V, A, det: detA });
  }
  let finE1 = baseE1, finE2 = baseE2;
  if (mirrorAlpha !== null && Math.abs(mirrorAlpha) > 1e-9) {
    [finE1, finE2] = rotateBasis(baseE1, baseE2, mirrorAlpha);
    [finE1, finE2] = orthoE(finE1, finE2);
  }
  for (const q of base) {
    const [e1, e2] = orthoE(apply2(q.A, finE1), apply2(q.A, finE2));
    q.e1 = e1; q.e2 = e2;
  }
  const out = [];
  const ni = domain.rosette ? 0 : Math.min(6, Math.ceil(need / hU) + 1), nj = domain.rosette || domain.frieze ? 0 : Math.min(6, Math.ceil(need / hV) + 1);
  for (const q of base) {
    for (let i = -ni; i <= ni; i++) for (let j = -nj; j <= nj; j++) {
      const U = q.U + i, V = q.V + j;
      let far = 0;
      if (!domain.rosette) {
        far = Math.max(0, -U * hU, (U - 1) * hU);
        if (!domain.frieze) far = Math.max(far, -V * hV, (V - 1) * hV);
      }
      if (far > need) continue;
      out.push({ p: [U * e1Lat[0] + V * e2Lat[0], U * e1Lat[1] + V * e2Lat[1], 1], e1: q.e1, e2: q.e2, det: q.det, far });
    }
  }
  out.onMirror = onMirror;
  out.stabOrder = stabOrder;
  out.e1 = finE1;
  out.e2 = finE2;
  return out;
}

/** The same on a sphere: every image of the point under the surface's finite group, carrying tangent frame (e1, e2). */
function copiesS(domain, P, frame = null) {
  const out = [], n = Math.hypot(P[0], P[1], P[2]) || 1, p = [P[0] / n, P[1] / n, P[2] / n];
  const [baseE1, baseE2] = frame && frame.e1 && frame.e2 ? orthoS(p, frame.e1, frame.e2) : defaultFrameOf('S', p);
  const group = Array.isArray(domain.group) && domain.group.length ? domain.group : [I3];
  const mats = [];
  let onMirror = !!(frame && frame.mirror);
  let stabOrder = Math.max(1, Math.round((frame && frame.order) || 1));
  let mirrorAlpha = null;
  const reflAngles = [];
  for (const g of group) {
    const q = apply3(g, p);
    const detG = det3(g) < 0 ? -1 : 1;
    let hit = -1;
    for (let oi = 0; oi < out.length; oi++) {
      if (dot3(out[oi].p, q) > 1 - 1e-10) { hit = oi; break; }
    }
    if (hit >= 0) {
      const h = mul(invS(mats[hit]), g);
      const detH = out[hit].det * detG;
      const r1 = apply3(h, baseE1), r2 = apply3(h, baseE2);
      const c11 = dot3(r1, baseE1), c21 = dot3(r1, baseE2);
      const c12 = dot3(r2, baseE1), c22 = dot3(r2, baseE2);
      if (detH < 0) {
        onMirror = true;
        const alpha = reflectionAxisAngle(c11, c21, c12, c22);
        if (mirrorAlpha === null) mirrorAlpha = alpha;
        for (const prevA of reflAngles) stabOrder = updateRotOrder(stabOrder, 2 * (alpha - prevA));
        if (reflAngles.length < 16) reflAngles.push(alpha);
      } else {
        stabOrder = updateRotOrder(stabOrder, Math.atan2(c21, c11));
      }
      continue;
    }
    const [e1, e2] = orthoS(q, apply3(g, baseE1), apply3(g, baseE2));
    out.push({ p: q, e1, e2, det: detG, far: 0 });
    mats.push(g);
  }
  let finE1 = baseE1, finE2 = baseE2;
  if (mirrorAlpha !== null && Math.abs(mirrorAlpha) > 1e-9) {
    [finE1, finE2] = rotateBasis(baseE1, baseE2, mirrorAlpha);
    [finE1, finE2] = orthoS(p, finE1, finE2);
    for (let i = 0; i < out.length; i++) {
      const [e1, e2] = orthoS(out[i].p, apply3(mats[i], finE1), apply3(mats[i], finE2));
      out[i].e1 = e1; out[i].e2 = e2;
    }
  }
  out.onMirror = onMirror;
  out.stabOrder = stabOrder;
  out.e1 = finE1;
  out.e2 = finE2;
  return out;
}

/** The kind of the symmetry that keeps a feature still, as a word: features of one kind have one colour. */
function classOf(kind, order) {
  const k = kind === 'round' ? 'port' : kind;
  const n = order === Infinity ? 'inf' : Math.round(order) || 0;
  return k === 'cone' || k === 'corner' ? `${k}:${n}` : k;
}

/**
 * The pebbles of a surface. `sc`: jets.js's scene, where the caller has one. `prev`: the set these take the place
 * of, where there is one (the same surface under a slider): its clock goes on (carryWaves).
 */
export function buildWaves(model, domain, sc = null, prev = null) {
  const none = { kind: domain ? domain.kind : 'B', key: '', topo: '', radius: 0, step: 0, unit: 0, loop: 0, t: 0, gap: 0, width: 0, pad: 0, speed: 0, sites: [], count: 0, jets: [], wells: [], waves: true };
  if (!model || !domain || model.kind === 'B') return none;
  const K = domain.kind, step = STEP[K];
  let nozzles, frames;
  try { nozzles = jetNozzles(model, domain, sc) || []; } catch { nozzles = []; }
  try { frames = jetFrames(model, domain, sc) || []; } catch { frames = []; }
  const ripple = rippleStep(model);
  if (!(ripple > 0) || !nozzles.length) return none;
  // (the disc that has a feature's share of the surface: prints.js)
  const r0 = RIPPLES * ripple, sites = [];
  const add = (F, o, from, own) => {
    const P = placeOf(F);
    if (!P.every(Number.isFinite)) return;
    let Q = P, e1, e2;
    if (K === 'H') {
      const fp = foldPoint(domain, P, FOLDS);
      Q = fp.q;
      if (!Q.every(Number.isFinite)) return;
      [e1, e2] = basisFromFrame('H', Q, mul(fp.M, F));
    } else if (K === 'S') {
      Q = groundPoint(domain, P);
      if (!Q.every(Number.isFinite)) return;
      [e1, e2] = basisFromFrame('S', Q, F);
    } else {
      [e1, e2] = basisFromFrame('E', Q, F);
    }
    const order = (o.kind === 'cone' || o.kind === 'corner') && Number.isFinite(o.order) ? Math.max(1, Math.round(o.order)) : 1;
    const mirror = o.kind === 'corner' || o.kind === 'mirror';
    sites.push({
      index: sites.length, fi: o.fi, kind: o.kind, from, cls: classOf(o.kind, o.order),
      P: Q, e1, e2, order, mirror, arms: spiralArmsFor(order),
      own: radiusOf(K, r0, K === 'S' ? 1 : own),
    });
  };
  const row = Math.max(1, Math.round(WAVE_TUNE.row));
  const lined = new Set(), seen = new Set();
  for (const f of frames) {
    const D = f.D, k = f.kind;
    if (k === 'cusp' || k === 'ideal-corner') {
      if (K !== 'H') continue;
      // (in the cusp's mouth: on the far side of its horocycle of length 1 from the cusp, opposite the frame's own
      // place on it, which is the same place whichever copy of the frame this is. A corner at infinity has the
      // half of that horocycle between its two mirrors, and its pebble falls in the middle of that.)
      const u = k === 'cusp' ? 0.5 : 0.25;
      add(mul(D, mul(horo(u), mul(rot(Math.PI / 2), step(Math.max(0, WAVE_TUNE.mouth))))), f, 'cusp', 2);
      lined.add(`${k}:${f.fi}:${f.sub || 0}`);
    } else if (f.whole > 0 && (k === 'mirror' || k === 'cross' || k === 'port' || k === 'round' || k === 'funnel' || k === 'halfFunnel')) {
      // (evenly about the frame's own place, so that a frame that heads the other way has the same row. A handle's
      // second side has its pebbles half way between the first side's.)
      const W = f.whole, off = k === 'round' ? 0 : 0.5;
      for (let i = 0; i < row; i++) add(mul(D, step((W * (i + off)) / row)), f, 'line', k === 'mirror' ? 2 : 1);
      lined.add(`${k}:${f.fi}:0`);
    }
  }
  for (const nz of nozzles) {
    const point = (nz.kind === 'cone' || nz.kind === 'corner') ? (nz.wells || []).find((w) => w && !w.deep && w.J) : null;
    const id = `${nz.kind}:${nz.fi}:${nz.part || 0}`;
    if (point) {
      // (one pebble for each point of the surface, however many nozzles stand by it)
      if (seen.has(id)) continue;
      seen.add(id);
      const n = Math.max(1, Math.round(nz.order) || 1);
      add(point.J, nz, 'point', nz.kind === 'cone' ? n : 2 * n);
      continue;
    }
    if (lined.has(id) || lined.has(`${nz.kind}:${nz.fi}:0`) || (frames.length === 1 && lined.has(`${nz.kind}:${frames[0].fi}:0`))) continue;
    // (what is left: where the Jets' nozzle for it stands, once for each feature. The edge of a frieze is where
    // the picture of its band ends: its pebble falls a quarter of the band's width in from it.)
    const once = `${nz.kind}:${nz.fi}`;
    if (seen.has(once)) continue;
    seen.add(once);
    const inset = K === 'E' && domain.frieze && nz.kind === 'end' ? 0.5 * (domain.stripHalf || 0) : 0;
    add(inset > 0 ? mul(nz.J, step(inset)) : nz.J, nz, 'nozzle', 1);
  }
  if (!sites.length) return none;

  // ---- the surface's own unit, and how the rings are made
  const unit = sites.reduce((s, x) => s + x.own, 0) / sites.length;
  const level = (WAVE_TUNE.level && WAVE_TUNE.level[K]) || Infinity, made = level < Infinity ? level * Math.tanh(unit / level) : unit;
  const gap = Math.max(1e-6, WAVE_TUNE.gap) * made, width = Math.min(0.45 * gap, Math.max(1e-6, WAVE_TUNE.width) * made);
  // (waves-gl.js draws a crest no wider than this either side of its line, however far off it is seen)
  const pad = 0.5 * gap;
  const farMost = K === 'H' ? Math.max(0.2, WAVE_TUNE.far) : K === 'S' ? 0.72 : Infinity;
  const reachScale = K === 'S' ? 0.55 : 1.0;
  for (const s of sites) s.reach = Math.min(farMost, reachScale * Math.max(0.05, WAVE_TUNE.reach) * s.own);

  // ---- the copies every pebble's rings are drawn from
  for (const s of sites) {
    const need = s.reach + pad;
    const frame = { e1: s.e1, e2: s.e2, order: s.order, mirror: s.mirror };
    const got = K === 'H' ? copiesH(domain, s.P, need, frame) : K === 'E' ? copiesE(domain, s.P, need, frame) : copiesS(domain, s.P, frame);
    s.mirror = !!(s.mirror || got.onMirror);
    s.order = lcm(s.order, got.stabOrder || 1);
    s.arms = spiralArmsFor(s.order);
    if (got.e1 && got.e2) { s.e1 = got.e1; s.e2 = got.e2; }
    s.copies = got;
    s.copies.sort((x, y) => x.far - y.far);
    // (one pebble has no more than a quarter of the room: a ground that is not exact may hand back copies without end)
    if (s.copies.length > WAVE_ROOM / 4) s.copies.length = WAVE_ROOM / 4;
  }
  // Where there are more than the picture has room for, every ring goes less far, by one part for all: a copy at
  // the distance `far` beyond the ground is needed by a ring that reaches far - pad, so it is kept where
  // (far - pad) / reach is under that part, and the part is the least that leaves `most`. It changes evenly under a
  // slider, as the distances do. (A sphere's copies are all on its ground; so are the first of any surface's.)
  const most = Math.max(8, Math.min(WAVE_ROOM, Math.round(WAVE_TUNE.most)));
  let count = sites.reduce((n, s) => n + s.copies.length, 0), part = 1;
  if (count > most) {
    const ratios = [];
    for (const s of sites) for (const c of s.copies) ratios.push(Math.max(0, c.far - pad) / s.reach);
    ratios.sort((x, y) => x - y);
    part = Math.max(0.2, Math.min(1, ratios[most] * (1 - 1e-9)));
    for (const s of sites) {
      s.reach *= part;
      s.copies = s.copies.filter((c) => Math.max(0, c.far - pad) <= s.reach);
    }
    count = sites.reduce((n, s) => n + s.copies.length, 0);
    // (still too many: the surface has more places than the picture has room for. The last features go without.)
    while (count > most && sites.length > 1) { const s = sites.pop(); count -= s.copies.length; }
  }
  // (one speed for all the rings of a surface: the mean of their reaches in TUNE.life)
  const speed = sites.reduce((n, s) => n + s.reach, 0) / sites.length / Math.max(0.2, WAVE_TUNE.life);
  for (const s of sites) s.life = s.reach / speed;

  // ---- when: one feature at a time, in the page's order, evenly through the loop
  const fis = [...new Set(sites.map((s) => s.fi))].sort((x, y) => x - y);
  const beat = Math.min(Math.max(0.1, WAVE_TUNE.beat), WAVE_TUNE.loopMost / fis.length);
  const loop = Math.max(WAVE_TUNE.loopLeast, fis.length * beat);
  // ---- what colour: a kind has the colour of the first feature of that kind
  const first = new Map();
  for (const s of [...sites].sort((x, y) => x.fi - y.fi)) if (!first.has(s.cls)) first.set(s.cls, s.fi);
  for (const s of sites) {
    s.slot = fis.indexOf(s.fi);
    s.t0 = (s.slot * loop) / fis.length;
    s.ink = ((((WAVE_TUNE.inks === 'own' ? s.fi : first.get(s.cls)) % JET_INKS.length) + JET_INKS.length) % JET_INKS.length);
  }
  let topo;
  try { topo = `${model.kind}:${sigText(model)}`; } catch { topo = String(model.kind); }
  const set = { kind: K, key: domain.key || '', topo, radius: jetRadius(domain), step: ripple, unit, loop, beat: loop / fis.length, t: 0, gap, width, pad, speed, part, sites, count, jets: [], wells: [], waves: true };
  return carryWaves(prev, set);
}

/** A new set takes the old one's place: its clock goes on where the old one's was (a loop of another length, at the same part of it). */
export function carryWaves(prev, next) {
  if (!next || !next.waves) return next;
  if (prev && prev.waves && prev.loop > 0 && next.loop > 0 && prev.kind === next.kind) next.t = wrap01((prev.t || 0) / prev.loop) * next.loop;
  return next;
}

/** The set's clock goes on by dt seconds, round the loop. */
export function stepWaves(set, dt) {
  if (!set || !set.waves || !(set.loop > 0)) return 0;
  set.t = wrap01(((set.t || 0) + Math.max(0, dt)) / set.loop) * set.loop;
  return set.t;
}

/**
 * How strong a pebble's rings are at the age `age` of the `life` they have: up in TUNE.rise seconds, ebbing as they
 * grow, and thinning to nothing over the last TUNE.fade of their way.
 */
export function waveStrength(age, life) {
  if (!(age >= 0) || !(life > 0) || age >= life) return 0;
  const u = age / life, fade = clamp(WAVE_TUNE.fade, 0.01, 1);
  return smooth(age / Math.max(1e-3, WAVE_TUNE.rise)) * (1 - clamp(WAVE_TUNE.ebb, 0, 1) * u) * (1 - smooth((u - (1 - fade)) / fade));
}

/**
 * The pebbles whose rings are in the water at the time t of the loop: [{ site, age, r, amp }], `age` seconds since
 * it fell, `r` how far its first ring has gone, `amp` how strong its rings are. A ring that outlives the loop is
 * there twice, of two ages.
 */
export function dropsAt(set, t = null) {
  const out = [];
  if (!set || !set.waves || !(set.loop > 0)) return out;
  const now = t === null || t === undefined ? (set.t || 0) : t;
  for (const s of set.sites) {
    for (let age = wrap01((now - s.t0) / set.loop) * set.loop; age < s.life; age += set.loop) {
      const amp = waveStrength(age, s.life);
      if (amp > 1e-4) out.push({ site: s, age, r: set.speed * age, amp });
    }
  }
  return out;
}

/** The measure a ring is told in: of a distance d, what grows with it and needs no acosh, sqrt or acos to compare. */
function measureOf(K, d) {
  if (K === 'H') return Math.cosh(d) - 1;
  if (K === 'S') return 1 - Math.cos(Math.min(Math.PI, d));
  return d * d;
}

/**
 * This moment's ripples, for the shader: for every copy that can reach the ground now,
 *   A gets [x, y, z, r]        (where the copy stands, and how far its outer front has gone)
 *   B gets [lo, hi, amp, ink]  (distance-measure bounds, drop amplitude, ink index)
 *   C gets [e1x, e1y, e1z, arms]   (optional; transported tangent e1 and spiral arm count)
 *   D gets [e2x, e2y, e2z, mirror] (optional; transported tangent e2 and on-mirror flag)
 * -> how many copies were packed.
 */
export function packWaves(set, t, A, B, C = null, D = null) {
  if (!set || !set.waves) return 0;
  const K = set.kind, hasFrames = !!(C && D);
  const room = (hasFrames ? Math.min(A.length, B.length, C.length, D.length) : Math.min(A.length, B.length)) >> 2;
  const crests = Math.max(1, Math.round(WAVE_TUNE.crests));
  let n = 0;
  const wake = WAVE_TUNE.wake > 0;
  for (const dr of dropsAt(set, t)) {
    // (with a wake, all that is nearer the pebble than its first ring is drawn; with none, the rings alone)
    const s = dr.site, arms = s.arms || 0, mir = s.mirror ? 1 : 0;
    const spiral = !!(WAVE_TUNE.spiral > 0.5 && arms > 0.5);
    const loPad = spiral ? Math.max(set.pad, 0.66 * set.gap) : set.pad;
    const hiPad = spiral ? Math.max(set.pad, 0.46 * set.gap) : set.pad;
    const lo = wake ? 0 : measureOf(K, Math.max(0, dr.r - (crests - 1) * set.gap - loPad)), hi = measureOf(K, dr.r + hiPad);
    for (const c of s.copies) {
      if (c.far > dr.r + set.pad) break;
      if (n >= room) return n;
      const o = 4 * n;
      A[o] = c.p[0]; A[o + 1] = c.p[1]; A[o + 2] = c.p[2]; A[o + 3] = dr.r;
      B[o] = lo; B[o + 1] = hi; B[o + 2] = dr.amp; B[o + 3] = s.ink;
      if (hasFrames) {
        const e1 = c.e1 || [1, 0, 0], e2 = c.e2 || [0, 1, 0];
        C[o] = e1[0]; C[o + 1] = e1[1]; C[o + 2] = e1[2] || 0; C[o + 3] = arms;
        D[o] = e2[0]; D[o + 1] = e2[1]; D[o + 2] = e2[2] || 0; D[o + 3] = mir;
      }
      n++;
    }
  }
  return n;
}

/** How strong the circular rings of one pebble are at the distance d from it, when its first ring has gone r: one crest, the nearest. */
export function crestAt(d, r, gap, width, crests = WAVE_TUNE.crests, fall = WAVE_TUNE.fall) {
  const x = r - d, k = clamp(Math.floor(x / gap + 0.5), 0, Math.max(1, Math.round(crests)) - 1);
  const e = (x - k * gap) / width;
  if (!(Math.abs(e) < 1)) return 0;
  const bump = (1 - e * e) * (1 - e * e);
  // (a crest comes up out of the place the pebble fell: it is not there before its radius is)
  return bump * Math.pow(fall, k) * smooth((r - k * gap) / (0.6 * gap));
}

/** Local geodesic azimuth theta around copy (p, e1, e2) in geometry K. */
export function azimuthOf(K, x, p, e1, e2) {
  let c1, c2;
  if (K === 'H') {
    c1 = x[0] * e1[0] + x[1] * e1[1] - x[2] * e1[2];
    c2 = x[0] * e2[0] + x[1] * e2[1] - x[2] * e2[2];
  } else if (K === 'S') {
    c1 = x[0] * e1[0] + x[1] * e1[1] + x[2] * e1[2];
    c2 = x[0] * e2[0] + x[1] * e2[1] + x[2] * e2[2];
  } else {
    const dx = x[0] - p[0], dy = x[1] - p[1];
    c1 = dx * e1[0] + dy * e1[1];
    c2 = dx * e2[0] + dy * e2[1];
  }
  return c1 * c1 + c2 * c2 > 1e-18 ? Math.atan2(c2, c1) : 0;
}

/** Spiral crest amplitude at geodesic distance d and local azimuth theta, matching waves-gl.js. */
export function spiralCrestAt(K, d, r, theta, arms, mirror, gap, width, crests = WAVE_TUNE.crests, fall = WAVE_TUNE.fall) {
  const nCrests = Math.max(1, Math.round(crests));
  if (!(arms > 0.5) || !(WAVE_TUNE.spiral > 0.5)) {
    return crestAt(d, r, gap, width, nCrests, fall);
  }
  const back = r - d;
  const front = smooth((back + 0.45 * gap) / (0.45 * gap));
  const tail = 1 - smooth((back - (nCrests - 1.0) * gap) / (0.65 * gap));
  const decay = Math.pow(fall, clamp(back / gap, 0, nCrests));
  const coreR = clamp(0.10 * arms, 0.32, 0.72) * gap;
  const core = smooth(d / coreR);
  const circRaw = K === 'H' ? Math.sinh(d) : K === 'S' ? Math.sin(Math.min(Math.PI, d)) : d;
  const circ = Math.max(circRaw, 0.25 * gap);
  const kSlope = (arms * gap) / (TAU * circ);
  const slope = Math.sqrt(1 + kSlope * kSlope);
  const ws = Math.min(width * slope, 0.48 * gap);
  const thins = Math.min(1, (width * slope) / ws);
  const env = front * tail * decay * core * thins;
  if (!(env > 1e-5)) return 0;
  const ang = (arms * theta) / TAU;
  const p1 = wrap01(back / gap - ang + 0.5) - 0.5;
  const e1 = (p1 * gap) / ws;
  const b1 = Math.max(0, 1 - e1 * e1);
  const cr1 = b1 * b1;
  if (mirror) {
    const p2 = wrap01(back / gap + ang + 0.5) - 0.5;
    const e2 = (p2 * gap) / ws;
    const b2 = Math.max(0, 1 - e2 * e2);
    const cr2 = b2 * b2;
    const s1 = 0.85 * cr1, s2 = 0.85 * cr2;
    return env * (s1 + s2 - s1 * s2);
  }
  return env * cr1;
}

/** The distance between two points, in each geometry (of the hyperboloid, of the plane, of the sphere). */
export function distOf(K, a, b) {
  if (K === 'H') {
    const dx = a[0] - b[0], dy = a[1] - b[1], dz = (dx * (a[0] + b[0]) + dy * (a[1] + b[1])) / (a[2] + b[2]);
    return 2 * Math.asinh(Math.sqrt(Math.max(0, 0.25 * (dx * dx + dy * dy - dz * dz))));
  }
  if (K === 'S') return 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * What the ripples add up to at the point x of the fluid's ground at the time t: { a, rgb }, `a` their strength and
 * `rgb` their colour times it (the brighter tone of each ink). What waves-gl.js draws, worked out here for the
 * tests; x as the copies are told (of the hyperboloid, of the cell's plane, of the sphere).
 */
export function waveAt(set, t, x) {
  const out = { a: 0, rgb: [0, 0, 0] };
  if (!set || !set.waves) return out;
  const K = set.kind;
  for (const dr of dropsAt(set, t)) {
    const s = dr.site, ink = JET_INKS[s.ink].b, arms = s.arms || 0, mir = !!s.mirror;
    for (const c of s.copies) {
      if (c.far > dr.r + set.pad) break;
      const d = distOf(K, x, c.p);
      const theta = arms > 0 && c.e1 && c.e2 ? azimuthOf(K, x, c.p, c.e1, c.e2) : 0;
      const cr = spiralCrestAt(K, d, dr.r, theta, arms, mir, set.gap, set.width);
      const w = dr.amp * (cr + Math.max(0, WAVE_TUNE.wake || 0) * smooth((dr.r - d + set.width) / (2 * set.width)));
      if (w > 0) { out.a += w; out.rgb[0] += w * ink[0]; out.rgb[1] += w * ink[1]; out.rgb[2] += w * ink[2]; }
    }
  }
  return out;
}

/** The point of the fluid's ground that a point of its plane is a copy of, as the copies are told: for the tests and the checks. */
export function groundPoint(domain, p) {
  if (domain.kind === 'H') return foldPoint(domain, p, FOLDS).q;
  if (domain.kind === 'S') { const n = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / n, p[1] / n, p[2] / n]; }
  const [a, b, c, d] = domain.inv, e1 = domain.e1, e2 = domain.e2;
  let U = a * p[0] + b * p[1], V = c * p[0] + d * p[1] + (domain.frieze ? 0.5 : 0);
  if (!domain.rosette) { U = wrap01(U); if (!domain.frieze) V = wrap01(V); }
  return [U * e1[0] + V * e2[0], U * e1[1] + V * e2[1], 1];
}

export const WAVE_COPIES = { copiesH, copiesE, copiesS, beyondH };
