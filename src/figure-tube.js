// figure-tube.js — two balls that pinch apart, and the arch of a handle from one port to the other.

import { clamp, lerp, smooth } from './gl-math.js';
import { Q2, GAP } from './figure-sizes.js';

/** How two balls that started as one stand while they pinch apart (s from 0, one ball, to 1, two with the cut open). */
export function lensAt(s, { RX, alpha }, Rcap, Roth, rhoC) {
  const c0 = RX * Math.cos(alpha), yf = Math.sqrt(Rcap * Rcap + Q2), s0 = c0 / (c0 + yf);
  const ycap = -c0 + (c0 + yf) * s;
  const Rd = Math.min(Rcap, RX * Math.sin(alpha)) * 0.98;
  const rc = s <= s0 ? lerp(RX, Rd, smooth(s / s0)) : lerp(Rd, Rcap, smooth((s - s0) / (1 - s0)));
  const q = rc * rc - ycap * ycap, ro = lerp(RX, Roth, smooth(s));
  const xoth = Math.sqrt(Math.max(0, ro * ro - q));
  const b = smooth(s / 0.4);
  return { rc, ro, ycap, xoth, q, rim: Math.sqrt(Math.max(q, 0) + b * b * rhoC * rhoC), gap: GAP * smooth(clamp(-q / Q2, 0, 1)), b };
}

// Reusable scratch for the 7 control points (P0, P1, Q1, M, R1, P2, P3) of a C2 two-cubic handle arch.
export const _arch = new Float64Array(21);

/**
 * Fill `_arch` with the two C2-joined cubic Bezier halves (P0, P1, Q1, M) and (M, R1, P2, P3) for a handle arch from
 * port (p0, ad) to port (p3, bd). Joining with Q1 = M - (P2 - P1)/4 and R1 = M + (P2 - P1)/4 guarantees exact C0, C1
 * and C2 continuity across M in 3D and keeps curvature well below 1/rho (no inner-wall crease or boxy elbows on wide
 * 90–120 deg port pairs such as oo, o, o×, of). Preserves the y=0 plane whenever both ports lie in it (unfold-lead.js).
 */
export function fillTubeArch(p0x, p0y, p0z, adx, ady, adz, p3x, p3y, p3z, bdx, bdy, bdz) {
  const dx = p3x - p0x, dy = p3y - p0y, dz = p3z - p0z;
  const chord = Math.hypot(dx, dy, dz);
  const invC = chord > 1e-9 ? 1 / chord : 1;
  const ux = dx * invC, uy = dy * invC, uz = dz * invC;

  // Outward splay along the chord: +1 facing directly apart, 0 parallel, -1 facing each other.
  const sinA = clamp(0.5 * (-(adx * ux + ady * uy + adz * uz) + (bdx * ux + bdy * uy + bdz * uz)), -1, 1);
  const bulge = Math.max(0, sinA);

  // Arch lift direction perpendicular to the chord.
  // Scaling by 1 / hypot(sl, 0.48) instead of normalizing sx/sl makes the lift vector C-infinity smooth through
  // sl = 0 when two ports on separate balls rotate past opposition during a Twist, with zero 180-deg arch flip,
  // while keeping strong lift (0.90..0.97) on every same-ball handle (sl = 1.0..1.85).
  let sx = adx + bdx, sy = ady + bdy, sz = adz + bdz;
  const sd = sx * ux + sy * uy + sz * uz;
  sx -= ux * sd; sy -= uy * sd; sz -= uz * sd;
  const sl = Math.hypot(sx, sy, sz);
  const liftDen = Math.hypot(sl, 0.48);
  const lx = sx / liftDen, ly = sy / liftDen, lz = sz / liftDen;
  const liftMag = sl / liftDen;

  const H = clamp(chord * (0.50 + 0.36 * bulge) + 0.24, 0.54, 2.40);
  // Couple tangent arm h to both H and constant-speed cubic spacing so narrow-chord multi-handle balls (ooooo)
  // keep R_curv >> rho and near-uniform speed along the arch.
  const hConst = chord / Math.max(1.8, 4 - 2 * bulge);
  const h = clamp(0.42 * H * liftMag + 0.72 * hConst + (1 - liftMag) * 0.28 * chord, 0.38, 1.55);

  const asym = 0.12 * h * ((adx * ux + ady * uy + adz * uz) + (bdx * ux + bdy * uy + bdz * uz));
  const Mx = 0.5 * (p0x + p3x) + lx * H + ux * asym;
  const My = 0.5 * (p0y + p3y) + ly * H + uy * asym;
  const Mz = 0.5 * (p0z + p3z) + lz * H + uz * asym;

  const p1x = p0x + adx * h, p1y = p0y + ady * h, p1z = p0z + adz * h;
  const p2x = p3x + bdx * h, p2y = p3y + bdy * h, p2z = p3z + bdz * h;
  const qx = 0.25 * (p2x - p1x), qy = 0.25 * (p2y - p1y), qz = 0.25 * (p2z - p1z);

  _arch[0] = p0x; _arch[1] = p0y; _arch[2] = p0z;
  _arch[3] = p1x; _arch[4] = p1y; _arch[5] = p1z;
  _arch[6] = Mx - qx; _arch[7] = My - qy; _arch[8] = Mz - qz;
  _arch[9] = Mx; _arch[10] = My; _arch[11] = Mz;
  _arch[12] = Mx + qx; _arch[13] = My + qy; _arch[14] = Mz + qz;
  _arch[15] = p2x; _arch[16] = p2y; _arch[17] = p2z;
  _arch[18] = p3x; _arch[19] = p3y; _arch[20] = p3z;
}

/**
 * The middle line of a handle's tube, from the rim of one port (centre a.rimC, heading out along a.dir) to the rim of
 * the other: a C2 two-cubic arch that leaves each port square to its rim, swings smoothly wide of the balls without
 * tight elbows or inner-wall pinching, and keeps even curvature around the loop.
 * 49 points (steps + 1), evenly spaced in the curve's own parameter.
 */
export function tubePath(a, b, steps = 48) {
  const P0 = a.rimC, P3 = b.rimC, ad = a.dir, bd = b.dir;
  fillTubeArch(P0[0], P0[1], P0[2], ad[0], ad[1], ad[2], P3[0], P3[1], P3[2], bd[0], bd[1], bd[2]);
  const p0x = _arch[0], p0y = _arch[1], p0z = _arch[2];
  const p1x = _arch[3], p1y = _arch[4], p1z = _arch[5];
  const q1x = _arch[6], q1y = _arch[7], q1z = _arch[8];
  const Mx = _arch[9], My = _arch[10], Mz = _arch[11];
  const r1x = _arch[12], r1y = _arch[13], r1z = _arch[14];
  const p2x = _arch[15], p2y = _arch[16], p2z = _arch[17];
  const p3x = _arch[18], p3y = _arch[19], p3z = _arch[20];
  const out = new Array(steps + 1);
  const invS = 1 / steps;
  for (let i = 0; i <= steps; i++) {
    const t = i * invS;
    if (t <= 0.5) {
      const s = 2 * t, u = 1 - s, k0 = u * u * u, k1 = 3 * u * u * s, k2 = 3 * u * s * s, k3 = s * s * s;
      out[i] = [k0 * p0x + k1 * p1x + k2 * q1x + k3 * Mx, k0 * p0y + k1 * p1y + k2 * q1y + k3 * My, k0 * p0z + k1 * p1z + k2 * q1z + k3 * Mz];
    } else {
      const s = 2 * t - 1, u = 1 - s, k0 = u * u * u, k1 = 3 * u * u * s, k2 = 3 * u * s * s, k3 = s * s * s;
      out[i] = [k0 * Mx + k1 * r1x + k2 * p2x + k3 * p3x, k0 * My + k1 * r1y + k2 * p2y + k3 * p3y, k0 * Mz + k1 * r1z + k2 * p2z + k3 * p3z];
    }
  }
  return out;
}
