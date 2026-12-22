// folds/roll.js — the three folds that roll, bend and twist the tile shut instead of folding it flat (SPEC 5.3, 5.5, 7):
//   torusFold (o)   cylinderFold (**)   mobiusFold (*x)
// (14 Nov 2026: the app folds xx into the classic bottle, src/folds/bottle.js. The figure-8 bottle that was the klein
// fold here, used by no group since, left this file on Sun 13 Dec 2026.)
//
// Every map here is "bend with growing curvature". Two building blocks, each analytic in its parameters and equal
// to the flat plane when they are 0 (sinc-type functions carry the limit, there is no division by a curvature):
//
//   roll      a coordinate x is wound onto a circle of curvature k that rests on the plane and opens upward:
//                 x -> (x sinc(kx), x cosc(kx)),     sinc(a) = sin a / a,   cosc(a) = (1 - cos a) / a.
//             Isometric. k = 2 pi / period closes it.
//   ring      a tube with axis coordinate y and cross-section (q1, q2) = (radial, up) is bent into a horizontal ring:
//                 ring angle Th = w 2 pi y / A  (w: 0 -> 1),   centre line length sigma y,   cross-section / sigma
//                 X = D(w) - sigma y cosc(Th) + (q1 / sigma) cos Th,   Y = sigma y sinc(Th) + (q1 / sigma) sin Th,   Z = q2 / sigma,
//             where D(w) = (sigma A / 2) g(pi w), g(a) = (1 - sinc a) / a, slides the ring so that it ends up centred on
//             the roll's centre. At w = 1 this is the circle of radius R = sigma A / (2 pi), exactly periodic in y with
//             period A. sigma = 1 + (sigma_f - 1) w is a gentle area-preserving change of proportions (longer by sigma,
//             thinner by sigma): it makes the ring sigma_f^2 times slimmer than the lattice alone would (sigma_f 1.10-1.14;
//             *x's band, from a 2 : 1 strip since 13 Nov 2026, 1.53).
//
//   cylinder  roll along the mirror direction (period b). The two mirror edges of the strip become the rims.
//   torus     roll along e1 (the tube), then ring along the tube, while the tube is twisted by -2 pi s/L per turn
//             (a shear x -> x - w s y / h2 before the roll), e2 = (s, h2) in the frame of e1 = (L, 0).
//             Final map = torus(2 pi (x - s y / h2) / L, 2 pi y / h2): invariant under e1 and e2.
//   mobius    the strip between two mirrors, c = distance from its centre line (a glide axis): ring along the strip
//             with the cross-section (c, 0) turned by Th / 2. Final: (R + c cos(Th/2)) (cos Th, sin Th), c sin(Th/2),
//             invariant under the glide (c, y) -> (-c, y + T).
//
// Nothing here assumes how the group sits in the plane: directions, periods and axes are read from group.e1, e2, reps
// (test: the group turned by 37 and 90 degrees). A line direction (mirror, glide axis) is taken pointing right or
// straight up. Each roll is centred on the tile's seed. All folds go toward +z; the folded shape stays on or above the
// plane z = 0.
//
// Timing. The timeline eases a whole play at both ends, so at(t) itself runs at constant speed: the scrubber answers
// at once at t = 0 and the steps are of one order throughout. Only the inner junction of the two-stage fold (the
// torus) is shaped (schedule): the first stage brakes into the inner stop while the ring is already picking up speed,
// so the motion slows there (to about a tenth of its mean speed, for a moment) but never rests, and at the stop the
// ring has turned only 6 degrees: the stop still shows a tube.
//
// The sheet never meets itself on the way (test "embedded"; no spiral offset is needed): a line across the tube's
// axis meets the tile in a chord no longer than the period, because the tile and its translate do not overlap, and
// the curvature only reaches 2 pi / period at the end.

import { classify, det, flatMap } from '../geom.js';

const PI = Math.PI, TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// Tuning. Proportions come from the lattices in src/groupdata/roll.js; these are the targets and the timing.
// ---------------------------------------------------------------------------------------------------------------

const TUNE = {
  // t1: the inner stop (the tube is closed). The first stage brakes over the last `brake` of t before it;
  // the ring starts `overlap` before it and reaches its constant speed `accel` later: the motion never rests,
  // and at the stop the ring has only just begun (a few degrees).
  // ratio: wanted ring radius / tube radius. The ring stage makes the shape longer by sigma and thinner by sigma
  // (sigma: 1 -> sigma_f, area kept); sigma_f = sqrt(ratio / the lattice's own ratio), between 1 and maxStretch.
  torus: { duration: 6, t1: 0.45, brake: 0.13, overlap: 0.06, accel: 0.13, ratio: 2.6, maxStretch: 1.2 },
  // ratio: wanted ring radius / half-width of the band. (13 Nov 2026: the strip is 2 : 1, so the lattice alone gives
  // 0.64; ratio 1.5 needs sigma 1.53, within maxStretch 1.6, and leaves a hole of half a half-width where the segment
  // lies flat; before, the 5.3 : 1 strip had ratio 2.3 with sigma 1.16.) twist: the sense of the half twist. The
  // page's own band is twisted the other way from The Folding's, and a band cannot be moved onto its mirror image.
  // The Folding offered either twist (+1, -1); this is the page's: unfold-lead.js.
  mobius: { duration: 5.5, ratio: 1.5, maxStretch: 1.6, twist: -1 },
};

// ---------------------------------------------------------------------------------------------------------------
// Small functions
// ---------------------------------------------------------------------------------------------------------------

/** sin(a) / a, smooth through 0. */
export function sinc(a) {
  const q = a * a;
  return q < 1e-8 ? 1 - q / 6 : Math.sin(a) / a;
}
/** (1 - cos a) / a, smooth through 0 (odd in a). */
export function cosc(a) {
  if (a * a < 1e-8) return a * (0.5 - (a * a) / 24);
  const h = Math.sin(a / 2);
  return (2 * h * h) / a;
}
/** (1 - sinc a) / a, smooth through 0 (odd in a). */
function gsinc(a) {
  const q = a * a;
  return q < 1e-4 ? a * (1 / 6 - q * (1 / 120 - q / 5040)) : (1 - Math.sin(a) / a) / a;
}
/** Integral of the velocity ramp 3y^2 - 2y^3 (0 before 0, 1 after 1). */
export const ramp = (y) => (y <= 0 ? 0 : y >= 1 ? y - 0.5 : y * y * y * (1 - y / 2));
/** 0 -> 1 on [0, 1]: a smooth start over the first fraction f, then constant speed. C2; zero velocity at 0 only. */
function easeIn(x, f) { return x <= 0 ? 0 : x >= 1 ? 1 : (f * ramp(x / f)) / (1 - f / 2); }
/** 0 -> 1 on [0, 1]: constant speed, then a smooth stop over the last fraction f. C2; zero velocity at 1 only. */
function easeOut(x, f) { return 1 - easeIn(1 - x, f); }

/** Unit vector along (x, y), with rounding dust (|component| < 1e-12) removed so that axis-parallel stays exact. */
function unit(x, y) {
  const l = Math.hypot(x, y);
  let ux = x / l, uy = y / l;
  if (Math.abs(ux) < 1e-12) { ux = 0; uy = uy < 0 ? -1 : 1; }
  if (Math.abs(uy) < 1e-12) { uy = 0; ux = ux < 0 ? -1 : 1; }
  return [ux, uy];
}
/** The direction of a LINE (a mirror, a glide axis) as a unit vector, with a fixed sense: pointing right, or straight up. */
export function lineDir(x, y) {
  const u = unit(x, y);
  return u[0] < 0 || (u[0] === 0 && u[1] < 0) ? [-u[0], -u[1]] : u;
}

/** Length of the shortest lattice vector parallel to the unit vector (ux, uy); Infinity if there is none nearby. */
export function latticePeriod(group, ux, uy) {
  const { e1, e2 } = group;
  let best = Infinity;
  for (let m = -6; m <= 6; m++) {
    for (let n = -6; n <= 6; n++) {
      if (!m && !n) continue;
      const x = m * e1[0] + n * e2[0], y = m * e1[1] + n * e2[1], l = Math.hypot(x, y);
      if (Math.abs(x * uy - y * ux) < 1e-9 * l && l < best) best = l;
    }
  }
  return best;
}

/** The first of the group's coset representatives that turns the paper over and is of this type, classified: a mirror or a glide. */
export function findRep(group, type) {
  for (const r of group.reps) {
    if (det(r) > 0) continue;
    const c = classify(r);
    if (c.type === type) return c;
  }
  throw new Error(`roll fold: group ${group.id} has no ${type} among its coset representatives`);
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** [min, max] of the tile's outline projected on the unit vector (dx, dy). */
function extent(mesh, dx, dy) {
  let lo = Infinity, hi = -Infinity;
  for (const { pts } of mesh.boundary) {
    for (let i = 0; i < pts.length; i += 2) { const s = pts[i] * dx + pts[i + 1] * dy; if (s < lo) lo = s; if (s > hi) hi = s; }
  }
  return [lo, hi];
}

/** The mirrors of a group with one family of parallel mirrors: { dx, dy (along them, lineDir), nx, ny, m0, w }. */
function mirrorStrips(group) {
  const mir = findRep(group, 'reflection');
  const [dx, dy] = lineDir(mir.dir[0], mir.dir[1]);
  const nx = -dy, ny = dx;
  return { dx, dy, nx, ny, m0: mir.point[0] * nx + mir.point[1] * ny, w: latticePeriod(group, nx, ny) / 2 };
}

// ---------------------------------------------------------------------------------------------------------------
// cylinder (**)
// ---------------------------------------------------------------------------------------------------------------

export function cylinderFold(group, domain, mesh) {
  const { dx, dy } = mirrorStrips(group), p = domain.seed;       // the roll direction: along the mirrors
  const b = latticePeriod(group, dx, dy);                        // the translation that closes the tube
  const c0 = p[0] * dx + p[1] * dy, kf = TAU / b;
  return {
    mesh, type: 'cylinder', duration: 4,
    stops: [{ t: 0, label: 'flat' }, { t: 1, label: 'tube' }],
    params: { roll: [dx, dy], radius: b / TAU, center: [p[0], p[1], b / TAU] },
    mirroredAt: () => 0,
    at(t) {
      if (!(t > 0)) return flatMap;
      const k = (t >= 1 ? 1 : t) * kf;
      return (x, y, cell, out) => {
        const xi = x * dx + y * dy - c0, a = k * xi;
        const m = xi * sinc(a) - xi;                             // how far the point moves along the roll direction
        out[0] = x + m * dx; out[1] = y + m * dy; out[2] = xi * cosc(a);
        return out;
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// torus (o)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Stage parameters at time t, both C2 in t: a (stage 1: the tube closes, done at t1) and w (stage 2: the ring).
 * The play of the whole motion is eased by the timeline, so the stages run at constant speed and only the inner
 * junction is shaped: stage 1 brakes into t1 while stage 2 is already picking up speed.
 */
function schedule(T, t, out) {
  t = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const t2 = T.t1 - T.overlap;
  out.a = easeOut(t / T.t1, T.brake / T.t1);
  out.w = easeIn((t - t2) / (1 - t2), T.accel / (1 - t2));
  return out;
}

export function torusFold(group, domain, mesh) {
  const T = TUNE.torus, [x0, y0] = domain.seed;
  const L = Math.hypot(group.e1[0], group.e1[1]);
  const [ux, uy] = unit(group.e1[0], group.e1[1]);               // roll direction (around the tube); the ring's centre ends up on its far side
  const vx = -uy, vy = ux;                                       // tube axis
  let s = group.e2[0] * ux + group.e2[1] * uy, h2 = group.e2[0] * vx + group.e2[1] * vy;
  if (h2 < 0) { s = -s; h2 = -h2; }
  s -= L * Math.round(s / L);                                    // the smallest twist: |s| <= L / 2
  const sigF = clamp(Math.sqrt((T.ratio * L) / h2), 1, T.maxStretch), R = (sigF * h2) / TAU, r = L / (TAU * sigF);
  const k1f = TAU / L, shf = s / h2, kpf = TAU / h2;
  const sch = { a: 0, w: 0 };
  return {
    mesh, type: 'torus', duration: T.duration,
    stops: [{ t: 0, label: 'flat' }, { t: T.t1, label: 'tube' }, { t: 1, label: 'torus' }],
    params: { tubeRadius: r, ringRadius: R, center: [x0, y0, r] },
    at(t) {
      if (!(t > 0)) return flatMap;
      const { a, w } = schedule(T, t, sch);
      const k1 = a * k1f, sh = w * shf, kp = w * kpf;
      const sig = 1 + (sigF - 1) * w, del = 0.5 * sig * h2 * gsinc(PI * w);
      const thin = 1 / sig;
      return (x, y, cell, out) => {
        const px = x - x0, py = y - y0;
        const eta = px * vx + py * vy, xi = px * ux + py * uy - sh * eta;
        const th = k1 * xi, xs = thin * xi, rho = xs * sinc(th);
        const ph = kp * eta, se = sig * eta;
        const X = del - se * cosc(ph) + rho * Math.cos(ph), Y = se * sinc(ph) + rho * Math.sin(ph);
        out[0] = x0 + X * ux + Y * vx; out[1] = y0 + X * uy + Y * vy; out[2] = xs * cosc(th);
        return out;
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// mobius (*x)
// ---------------------------------------------------------------------------------------------------------------

/**
 * The largest |sin| over the turns [alLo, alHi] of the band's segments: 1 if an upright one is among them, else
 * the larger end's.
 */
function liftShare(alLo, alHi) {
  if (Math.ceil((alLo - PI / 2) / PI - 1e-12) * PI + PI / 2 <= alHi + 1e-12) return 1;
  return Math.max(Math.abs(Math.sin(alLo)), Math.abs(Math.sin(alHi)));
}

export function mobiusFold(group, domain, mesh) {
  const T = TUNE.mobius, p = domain.seed;
  const { dx, dy, nx, ny, m0, w: wS } = mirrorStrips(group);     // along the strip; across it: the seed's part of the ring ends up on this side; its width
  const Tg = latticePeriod(group, dx, dy) / 2;                   // the glide's translation
  const strip = Math.floor((p[0] * nx + p[1] * ny - m0) / wS);
  const cAxis = m0 + (strip + 0.5) * wS;                         // the strip's centre line: a glide axis
  const e0 = p[0] * dx + p[1] * dy;
  const bx = cAxis * nx + e0 * dx, by = cAxis * ny + e0 * dy;    // foot of the seed on the centre line
  const sigF = clamp(Math.sqrt((T.ratio * wS * PI) / Tg), 1, T.maxStretch), R = (sigF * Tg) / TAU, hw = wS / (2 * sigF);
  const ktf = TAU / Tg, chi = T.twist / 2;
  const ext = extent(mesh, dx, dy);                              // along the strip: the twist there decides how far the band must be lifted
  return {
    mesh, type: 'mobius', duration: T.duration,
    stops: [{ t: 0, label: 'flat' }, { t: 1, label: 'Möbius band' }],
    params: { along: [dx, dy], across: [nx, ny], glide: Tg, axis: cAxis, ringRadius: R, halfWidth: hw, twist: T.twist, center: [bx, by, hw] },
    mirroredAt: () => 0,
    at(t) {
      if (!(t > 0)) return flatMap;
      const w = t >= 1 ? 1 : t, kt = w * ktf;
      const sig = 1 + (sigF - 1) * w, del = 0.5 * sig * Tg * gsinc(PI * w), thin = 1 / sig;
      // the band's lowest corner stays on the plane: lift = half-width x the largest |sin| of the turn over the tile
      // (sin(pi w / 2) for a tile centred on the roll; 1 once the twist spans a half turn, so at t = 1)
      const a1 = chi * kt * (ext[0] - e0), a2 = chi * kt * (ext[1] - e0);
      const lift = 0.5 * wS * thin * liftShare(Math.min(a1, a2), Math.max(a1, a2));
      return (x, y, cell, out) => {
        const c = thin * (x * nx + y * ny - cAxis), eta = x * dx + y * dy - e0;
        const th = kt * eta, al = chi * th, se = sig * eta;
        const q1 = c * Math.cos(al);
        const X = del - se * cosc(th) + q1 * Math.cos(th), Y = se * sinc(th) + q1 * Math.sin(th);
        out[0] = bx + X * nx + Y * dx; out[1] = by + X * ny + Y * dy; out[2] = lift + c * Math.sin(al);
        return out;
      };
    },
  };
}
