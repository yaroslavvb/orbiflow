// surface-shapes-balls.js: surfaces that are all the same to a topologist, a sphere, and to nobody else (pure: no page, no GL).
//
// First version, in work.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, mod, clamp } from './gl-math.js';
import { spreadMesh } from './surface-spread.js';

const { PI, SQRT1_2, abs, acos, atan, atan2, cbrt, cos, hypot, max, min, sign, sin, sqrt } = Math, TAU = 2 * PI, DEG = PI / 180, NO_SEAMS = () => [];
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------------------------------------------------------------------------------------------------------------
// Surfaces of revolution on which every geodesic closes: the metric (p + q cos t)² dt² + sin² t dφ², p = (m + n) / 2, q = (m - n) / 2.

/** The integral of f from a to b (Gauss's rule, five places to each of k pieces). */
const GAUSS = [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665], [0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]];
function integral(f, a, b, k = 6) {
  const h = (b - a) / k;
  let s = 0;
  for (let i = 0; i < k; i++) for (const [x, w] of GAUSS) s += w * f(a + h * (i + 0.5 + x / 2));
  return (s * h) / 2;
}
function spindle(m, n) {
  const p = (m + n) / 2, q = (m - n) / 2, long = (t) => p + q * cos(t), rise = (t) => sqrt(max(0, long(t) ** 2 - cos(t) ** 2)), at = (t, a) => [sin(t) * cos(a), sin(t) * sin(a), -integral(rise, 0, t)];
  const mesh = (k) => {
    const nu = 96 * k, nv = 72 * k, pos = [], nrm = [], tri = [], weld = [];
    for (let j = 0; j <= nv; j++) {
      const t = (PI * j) / nv, tip = j === 0 || j === nv, r = tip ? 0 : sin(t), z = at(t, 0)[2], out = rise(t) / long(t), up = cos(t) / long(t);
      for (let i = 0; i < nu; i++) {
        // (a tip has a point for every column, lit as the cone is there)
        const a = (TAU * (i + (tip ? 0.5 : 0))) / nu;
        weld.push(tip ? pos.length / 3 - i : pos.length / 3);
        pos.push(r * cos(a), r * sin(a), z); nrm.push(out * cos(a), out * sin(a), up);
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu;
      if (j) tri.push(a, c, b);
      if (j < nv - 1) tri.push(b, c, d); 
    }
    // (at the tips a cell is one triangle)
    return { pos, nrm, tri, weld };
  };
  /** The geodesic that comes as near to the tips as t0: over a great circle of the sphere, for every turn of it p turns here. */
  const geodesic = (t0, turns, N = 720) => () => [{ closed: true, points: list(N, (i) => {
    const s = (TAU * turns * i) / N, w = atan2(sin(s), sin(t0) * cos(s)), a = w + TAU * Math.round((s - w) / TAU);
    return at(acos(cos(t0) * cos(s)), p * a + q * atan(sin(s) / Math.tan(t0)));
  }) }];
  return { mesh, geodesic };
}
const PEAR = spindle(3, 1), LEMON = spindle(3, 2), SPINDLE2 = spindle(2, 2), SPINDLE3 = spindle(3, 3);

// ---------------------------------------------------------------------------------------------------------------
// Two solids that roll on the whole of their skin.

const roller = (A, B, n) => [{ name: 'band', f: (u, m) => mix(A(u), B(u), m), u: [0, 4], v: [0, 1], n: [n, 12], wrapU: true }];
const swing = (x) => 2 * sign(x) * acos(2 ** -(x * x));
const oloid = () => roller((u) => { const a = swing(sin((PI * u) / 2)); return [sin(a), -0.5 - cos(a), 0]; }, (u) => { const b = swing(cos((PI * u) / 2)); return [0, 0.5 + cos(b), sin(b)]; }, 192);
const swung = (u) => (PI / 2) * clamp(2 - 2 * abs(mod(u, 4) - 1.5), -1, 1);
const sphericon = () => roller((u) => { const a = swung(u); return [cos(a), sin(a), 0]; }, (u) => { const b = swung(u - 1); return [-cos(b), 0, sin(b)]; }, 192);

// ---------------------------------------------------------------------------------------------------------------
// Meissner.

const slerp = (a, b, t) => { const w = acos(clamp(dot(a, b), -1, 1)); return w < 1e-9 ? a : mul(add(mul(a, sin((1 - t) * w)), mul(b, sin(t * w))), 1 / sin(w)); };
function meissner(rounded) {
  const P = [[0, 0, sqrt(2 / 3)], ...list(3, (k) => [cos((TAU * k) / 3) / sqrt(3), sin((TAU * k) / 3) / sqrt(3), 0])], N = 24, charts = [];
  const isRound = (a, b) => rounded.some(([c, d]) => (a === c && b === d) || (a === d && b === c));
  for (let k = 0; k < 4; k++) {
    let [a, b, c] = [0, 1, 2, 3].filter((i) => i !== k);
    if (dot(cross(sub(P[a], P[k]), sub(P[b], P[k])), sub(P[c], P[k])) < 0) [b, c] = [c, b];
    const ring = [a, b, c], mid = norm(sub(add(add(P[a], P[b]), P[c]), mul(P[k], 3)));
    const side = (s) => {
      const i = min(2, Math.floor(mod(s, 3))), t = mod(s, 3) - i, from = ring[i], to = ring[(i + 1) % 3], other = ring[(i + 2) % 3];
      if (isRound(from, to)) return slerp(sub(P[from], P[k]), sub(P[to], P[k]), t);
      const m = mul(add(P[k], P[other]), 0.5), r = sqrt(3) / 2;
      return sub(add(m, mul(slerp(mul(sub(P[from], m), 1 / r), mul(sub(P[to], m), 1 / r), t), r)), P[k]);
    };
    charts.push({ name: 'ball ' + k, f: (s, v) => add(P[k], slerp(mid, side(s), v)), u: [0, 3], v: [0, 1], n: [3 * N, N], wrapU: true, pole0: true });
  }
  for (const [a, b] of rounded) {
    const [c, d] = [0, 1, 2, 3].filter((i) => i !== a && i !== b), m = mul(add(P[a], P[b]), 0.5), e = sub(P[b], P[a]), nc = norm(sub(m, P[c])), nd = norm(sub(m, P[d]));
    charts.push({ name: 'edge', f: (w, t) => add(add(m, mul(slerp(nc, nd, w), cos(t) - sqrt(3) / 2)), mul(e, sin(t))), u: [0, 1], v: [-PI / 6, PI / 6], n: [12, N] });
  }
  return charts;
}

// ---------------------------------------------------------------------------------------------------------------
// The Gömböc.

const GOM = [[1, 0, -0.0199, 0.1268, 0.0335, 0.0099, -0.0155, 0.0161, -0.0013], [-0.0330, 0.0129, 0.2030, -0.0195, -0.0622, 0.0021, 0.1103], [0.0033, 0.1062, -0.0015, 0.1163, -0.0079], [0.0764, -0.0130, -0.0088], [-0.0075]];
export function gombocAt([x, y, z]) {
  const q = x * x - y * y;
  let h = 0, hz = 0, hq = 0;
  for (let j = 4; j >= 0; j--) {
    let a = 0, b = 0;
    for (let i = 8 - 2 * j; i >= 0; i--) { b = b * z + a; a = a * z + GOM[j][i]; }
    hq = hq * q + h; h = h * q + a; hz = hz * q + b;
  }
  const s = h - 2 * q * hq - z * hz;
  return [s * x + 2 * x * hq, s * y - 2 * y * hq, s * z + hz];
}

export const BALLS = {
  oloid: { id: 'oloid', closed: true, weld: true, sides: 2, charts: oloid, front: 1, eye: { az: 55, el: 24 }, seams: NO_SEAMS },
  sphericon: { id: 'sphericon', closed: true, weld: true, sides: 2, charts: sphericon, front: 1, eye: { az: 35, el: 24 }, seams: NO_SEAMS },
  meissner: { id: 'meissner', closed: true, weld: true, sides: 2, charts: () => meissner([[0, 1], [0, 2], [0, 3]]), front: 1, eye: { az: 20, el: 24 }, seams: NO_SEAMS },
  meissner_f: { id: 'meissner_f', closed: true, weld: true, sides: 2, charts: () => meissner([[1, 2], [2, 3], [3, 1]]), front: 1, eye: { az: 20, el: 24 }, seams: NO_SEAMS },
  gomboc: { id: 'gomboc', closed: true, sides: 2, mesh: (k) => spreadMesh(gombocAt, { long: 0.075 / k }), front: 1, eye: { az: 40, el: 22 }, seams: NO_SEAMS },
  tannery_pear: { id: 'tannery_pear', closed: true, sides: 2, mesh: PEAR.mesh, front: 1, eye: { az: 20, el: 14 }, seams: NO_SEAMS, lines: PEAR.geodesic(35 * DEG, 1) },
  tannery_lemon: { id: 'tannery_lemon', closed: true, sides: 2, mesh: LEMON.mesh, front: 1, eye: { az: 20, el: 14 }, seams: NO_SEAMS, lines: LEMON.geodesic(35 * DEG, 2) },
  spindle_2: { id: 'spindle_2', closed: true, sides: 2, mesh: SPINDLE2.mesh, front: 1, eye: { az: 20, el: 14 }, seams: NO_SEAMS, lines: SPINDLE2.geodesic(35 * DEG, 1) },
  spindle_3: { id: 'spindle_3', closed: true, sides: 2, mesh: SPINDLE3.mesh, front: 1, eye: { az: 20, el: 14 }, seams: NO_SEAMS, lines: SPINDLE3.geodesic(35 * DEG, 1) },
};
