// scene.js — one surface for the renderer, assembled from PARTS whose vertices move while a zipper closes.
//
// A Scene owns a vertex count, a triangle list and a list of update functions. Building a part allocates its
// vertices, pushes its triangles (a part may use another part's vertices along a shared rim, so a tube foot and the
// hole it grows from are welded) and registers a function that writes the part's positions for the current state.
//
//   const S = new Scene();
//   const cell = addCell(S, {...});  addTubeHalf(S, {...});  addCrosscap(S, {...});
//   const { positions, indices, round } = S.finish();   // first full update, boundary welds applied; round: what stands on a ball
//   S.update()  -> positions                        // every animation frame
//   S.lines()   -> line specs for R.setLines        // built from the CURRENT positions, so rims ride the mesh
//
// Conventions (the renderer's): a triangle's FRONT is the side from which it is counter-clockwise. Cells are wound
// so the front is the outside of the body (the top of the flat patch). A tube half is wound to continue the cell it
// grows from; on a cross-handle the two halves therefore meet front to back, which is the whole point.

import { TAU, mod, cross, sub, norm, dot, scale, addScaled, len, smoother } from './vec.js';

export class Scene {
  constructor() {
    this.count = 0;
    this.tris = [];
    this.updaters = [];
    this.lineFns = [];
    this.markerFns = [];
    this.coneFns = [];
    this.weldRings = [];        // vertex indices to weld by position after the first update
    this.balls = [];            // { from, to, c }: the vertices that stay on a ball, and its middle (onBall)
    this.positions = null;
    this.indices = null;
  }
  alloc(n) { const base = this.count; this.count += n; return base; }
  tri(a, b, c) { this.tris.push(a, b, c); }
  quad(a, b, c, d) { this.tris.push(a, b, c, a, c, d); }
  onUpdate(fn) { this.updaters.push(fn); }
  addLines(fn) { this.lineFns.push(fn); }
  addMarkers(fn) { this.markerFns.push(fn); }
  addConeMarks(fn) { this.coneFns.push(fn); }
  weld(indices) { for (const i of indices) this.weldRings.push(i); }
  /** The vertices from .. to - 1 stay on the ball about c whatever moves: they are shaded as the ball is (render3d-mesh.js, roundNormals). */
  onBall(from, to, c) { this.balls.push({ from, to, c }); }

  finish() {
    this.positions = new Float32Array(3 * this.count);
    this.update();
    const idx = Uint32Array.from(this.tris);
    if (this.weldRings.length) {
      const seen = new Map(), map = new Map();
      const P = this.positions;
      for (const i of this.weldRings) {
        const key = Math.round(P[3 * i] * 1e5) + ',' + Math.round(P[3 * i + 1] * 1e5) + ',' + Math.round(P[3 * i + 2] * 1e5);
        if (seen.has(key)) map.set(i, seen.get(key)); else seen.set(key, i);
      }
      if (map.size) for (let k = 0; k < idx.length; k++) { const m = map.get(idx[k]); if (m !== undefined) idx[k] = m; }
    }
    this.indices = idx;
    // (the balls of a picture: five components at the most have one each)
    let round = null;
    if (this.balls.length) {
      const c = [];
      round = { of: new Uint8Array(this.count), c };
      for (const b of this.balls) {
        let k = c.findIndex((x) => x[0] === b.c[0] && x[1] === b.c[1] && x[2] === b.c[2]);
        if (k < 0) k = c.push(b.c) - 1;
        round.of.fill(k + 1, b.from, b.to);
      }
    }
    return { positions: this.positions, indices: this.indices, round };
  }
  update() {
    const P = this.positions;
    for (const fn of this.updaters) fn(P);
    return P;
  }
  point(i) { const P = this.positions; return [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; }
  lines() { return this.said(this.lineFns); }
  markers() { return this.said(this.markerFns); }
  coneMarks() { return this.said(this.coneFns); }
  /** What such functions say of the scene as it stands: each gives one thing, an array of them, or nothing. */
  said(fns) { const out = []; for (const fn of fns) { const r = fn(this); if (Array.isArray(r)) out.push(...r); else if (r) out.push(r); } return out; }
}

// ---------------------------------------------------------------------------------------------------------------
// A CELL: the piece of the bare sheet round one site, from its hole rim out to the cell's boundary.
//   boundary  n world points, counter-clockwise seen from outside, sample j roughly in the chart direction 2 pi j / n
//   Rs        the footprint radius: inside it the grid is radial in the site's chart
//   hole(j, theta, out)  writes the chart point (x, y) of rim sample j into out; called on every update, so a hole can
//             close, pinch or grow. A cell with no hole returns (0, 0).
//   ni        rings from the hole to the footprint; no more go from there to the boundary
export function addCell(scene, { site, boundary, Rs, ni = 4, hole }) {
  const n = boundary.length, no = 3, rings = ni + no + 1, base = scene.alloc(rings * n);
  const idx = (i, j) => base + i * n + mod(j, n);
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1));
  const h = [0, 0];
  scene.onBall(base, base + rings * n, site.c);
  scene.onUpdate((P) => {
    for (let j = 0; j < n; j++) {
      const th = (TAU * j) / n, fx = Rs * Math.cos(th), fy = Rs * Math.sin(th);
      hole(j, th, h);
      for (let i = 0; i <= ni; i++) { const w = i / ni; site.toWorld(h[0] + (fx - h[0]) * w, h[1] + (fy - h[1]) * w, 0, P, 3 * idx(i, j)); }
      const k0 = 3 * idx(ni, j), foot = [P[k0], P[k0 + 1], P[k0 + 2]];
      for (let k = 1; k <= no; k++) { const p = site.blend(foot, boundary[j], k / no); P[3 * idx(ni + k, j)] = p[0]; P[3 * idx(ni + k, j) + 1] = p[1]; P[3 * idx(ni + k, j) + 2] = p[2]; }
    }
  });
  const ring = [];
  for (let j = 0; j < n; j++) ring.push(idx(rings - 1, j));
  scene.weld(ring);
  return { rim: (j) => idx(0, j) };
}

export const noHole = (j, th, out) => { out[0] = 0; out[1] = 0; };
export const roundHole = (r) => (j, th, out) => { const rr = typeof r === 'function' ? r() : r; out[0] = rr * Math.cos(th); out[1] = rr * Math.sin(th); };

// ---------------------------------------------------------------------------------------------------------------
// WHERE THE RINGS OF A TUBE HALF STAND along its centre line: w[k] is ring k's distance from the foot as a fraction of
// the half's arc length (w[0] = 0 the hole's rim, w[m] = 1 the meeting point).
//   the fillet   NF rings evenly in the angle of its quarter circle (15 degrees apart)
//   beyond it    as many rings as the centre line needs: from one ring to the next it turns by at most TUBE_TURN, and no
//                step is longer than half the tube's radius. Steps change gradually (by GROW of their length at most):
//                up out of the fillet's short ones, and down again into the meeting end, whose last step is short.
//                The two halves meet there without sharing vertices, so each takes its normals from its own last step:
//                a short one keeps them true, and the zip leaves no crease in the shading.
// His note, Sat 28 Nov 2026, on o*632: "the handle looks a little angular ... improve the rendering so that the curves
// are smooth". Before, every half had nf = 5 and nine even steps whatever the bend: up to 30 degrees from one ring to
// the next at a handle's shoulders, which read as straight pieces joined at angles.
const TUBE_TURN = (5 * Math.PI) / 180, NF = 6, GROW = 0.3;
function tubeStations(curve, { from, meet, f, rt }) {
  const L = curve.length, half = from === 'A' ? meet : L - meet;
  const sig = [0];
  for (let k = 1; k <= NF; k++) sig.push(f * (1 - Math.cos((Math.PI / 2) * (k / NF))));
  // the centre line's curvature beyond the fillet, on a fine grid
  const G = 480, a = f, span = half - a, ds = span / G, tan = (x) => curve.at(from === 'A' ? x : L - x).t;
  const kap = new Float64Array(G);
  let prev = tan(a);
  for (let i = 0; i < G; i++) { const t = tan(a + (i + 1) * ds); kap[i] = Math.acos(Math.min(1, Math.max(-1, dot(prev, t)))) / ds; prev = t; }
  // the step length wanted at each place: the smallest of what the bend, the tube's radius and the two gradings allow
  const hmax = 0.5 * rt, h0 = (f * Math.PI) / (2 * NF), hEnd = 0.35 * Math.min(hmax, TUBE_TURN / Math.max(kap[G - 1], 1e-9));
  const dens = new Float64Array(G);
  let total = 0;
  for (let i = 0; i < G; i++) {
    const x = (i + 0.5) * ds;
    dens[i] = 1 / Math.min(hmax, TUBE_TURN / Math.max(kap[i], 1e-9), h0 + GROW * x, hEnd + GROW * (span - x));
    total += dens[i] * ds;
  }
  // as many steps as that asks for, each an equal share of it: ring j where the running total reaches j / M of it
  const M = Math.max(2, Math.ceil(total - 1e-9));
  let acc = 0, i = 0;
  for (let j = 1; j < M; j++) {
    const goal = (j * total) / M;
    while (i < G - 1 && acc + dens[i] * ds < goal) { acc += dens[i] * ds; i++; }
    sig.push(a + (i + Math.min(1, Math.max(0, (goal - acc) / (dens[i] * ds)))) * ds);
  }
  sig.push(half);
  return sig.map((x) => x / half);
}

// ---------------------------------------------------------------------------------------------------------------
// HALF A TUBE, growing from a hole rim along a centre line. Two halves meet at the arc length `meet`: the zip.
//   curve     bezier; W the unit normal of the plane it lies in (ring angle psi runs from U = W x T toward W)
//   rt, f     tube radius and the radius of the fillet where the tube flares into the sheet (hole radius = rt + f)
//   from      'A': grows from arc length 0 up to `meet`; 'B': from curve.length down to `meet`
//   foot(c)   vertex index of the hole rim under column c (the cell's rim sample that ring angle 2 pi c / n lands on)
//   grow()    0 .. 1, how far the half has grown
//   orient    +1: front = (d/dpsi) x (d/dring); -1 the other side. Chosen by the caller to continue the cell.
//   end       optional (c) -> { psi, back }: at the meeting end column c sits at ring angle psi (instead of 2 pi c / n)
//             and stops `back` short of the meeting point. That leaves an eyelet where part of a rim is not zipped
//             (the gaping case, Figure 8.9); the columns turn and shorten gradually along the tube.
//   site      the site of the hole (sites.js). The fillet is a quarter circle standing on a FLAT sheet; on a ball the
//             sheet falls away under it (by 0.026 at a handle's hole on the unit ball, a third of the fillet), and the
//             tube met the ball in a ridge. So near the foot every point is moved by what the site's chart does to the
//             flat sheet under it (its sag), in full up the fillet and fading out over two tube radii above it: the
//             fillet then meets the ball tangentially along the hole's rim, and the arch above is as it was.
// Rings: tubeStations above (how many follows from the bend of the centre line; fixed for the tube's life, so a zip
// only moves vertices).
export function addTubeHalf(scene, { curve, W, rt, f, n, from, meet, foot, grow, orient, end, site }) {
  const L = curve.length, s0 = from === 'A' ? 0 : L, span = from === 'A' ? meet : meet - L, half = Math.abs(span);
  const w = tubeStations(curve, { from, meet, f, rt }), m = w.length - 1;
  const base = scene.alloc(m * n);
  const idx = (k, c) => (k === 0 ? foot(mod(c, n)) : base + (k - 1) * n + mod(c, n));
  for (let k = 0; k < m; k++) for (let c = 0; c < n; c++) {
    const a = idx(k, c), b = idx(k, c + 1), d = idx(k + 1, c + 1), e = idx(k + 1, c);
    if (orient > 0) { scene.tri(a, b, d); scene.tri(a, d, e); } else { scene.tri(a, d, b); scene.tri(a, e, d); }
  }
  const flare = (z) => (z < f ? f - Math.sqrt(Math.max(0, f * f - (f - z) * (f - z))) : 0);
  const ends = end ? Array.from({ length: n }, (_, c) => { const e = end(c), p0 = (TAU * c) / n; let d = e.psi - p0; d -= TAU * Math.round(d / TAU); return { d, back: e.back || 0 }; }) : null;
  const dirSign = span >= 0 ? 1 : -1;
  const cosC = new Float64Array(n), sinC = new Float64Array(n);
  for (let c = 0; c < n; c++) { cosC[c] = Math.cos((TAU * c) / n); sinC[c] = Math.sin((TAU * c) / n); }
  // the foot on the ball: how far up the correction reaches, and the site's frame
  const fade = Math.min(2 * rt, 0.6 * (half - f)), reach = f + fade, { origin: O, e1: E1, e2: E2, n: N, R: SR } = site;
  // the foot's correction of the point just written at P[q], which lies at arc length sig from the foot: it moves by
  // b (S - F), S the ball's sheet under it in the site's chart, F the flat sheet under it (P less its height z)
  const toSheet = (P, q, sig) => {
    const b = sig <= f ? 1 : 1 - smoother((sig - f) / fade);
    const dx = P[q] - O[0], dy = P[q + 1] - O[1], dz = P[q + 2] - O[2];
    const x = dx * E1[0] + dy * E1[1] + dz * E1[2], y = dx * E2[0] + dy * E2[1] + dz * E2[2];
    // sites.js sphereSite, written out: S - F = R (cos a - 1) n + (R sin a / rho - 1) (x e1 + y e2), a = rho / R
    const rho = Math.hypot(x, y), a = rho / SR, h = b * SR * (Math.cos(a) - 1), r = b * (rho > 1e-12 ? (SR * Math.sin(a)) / rho - 1 : 0);
    P[q] += h * N[0] + r * (x * E1[0] + y * E2[0]); P[q + 1] += h * N[1] + r * (x * E1[1] + y * E2[1]); P[q + 2] += h * N[2] + r * (x * E1[2] + y * E2[2]);
  };
  scene.onUpdate((P) => {
    const g = Math.min(1, Math.max(0, grow()));
    for (let k = 1; k <= m; k++) {
      const sk = s0 + span * g * w[k], along = w[k] * w[k];
      if (!ends) {
        // one frame for the whole ring
        const { p, t } = curve.at(sk), U = cross(W, t), rho = rt + flare(sk) + flare(L - sk), sig = Math.abs(sk - s0), fix = sig < reach;
        for (let c = 0; c < n; c++) {
          const cu = rho * cosC[c], cw = rho * sinC[c], q = 3 * idx(k, c);
          P[q] = p[0] + cu * U[0] + cw * W[0]; P[q + 1] = p[1] + cu * U[1] + cw * W[1]; P[q + 2] = p[2] + cu * U[2] + cw * W[2];
          if (fix) toSheet(P, q, sig);
        }
        continue;
      }
      for (let c = 0; c < n; c++) {
        const s = sk - dirSign * ends[c].back * along * along * g, psi = (TAU * c) / n + ends[c].d * along;
        const { p, t } = curve.at(s), U = cross(W, t), rho = rt + flare(s) + flare(L - s);
        const cu = rho * Math.cos(psi), cw = rho * Math.sin(psi), q = 3 * idx(k, c);
        P[q] = p[0] + cu * U[0] + cw * W[0]; P[q + 1] = p[1] + cu * U[1] + cw * W[1]; P[q + 2] = p[2] + cu * U[2] + cw * W[2];
        const sig = Math.abs(s - s0);
        if (sig < reach) toSheet(P, q, sig);
      }
    }
  });
  return { end: (c) => idx(m, c) };
}

// ---------------------------------------------------------------------------------------------------------------
// A CROSSCAP in the making: the collar of sheet round a hole, whose rim rises and is zipped to itself crosswise.
// Chart point of (t, theta), t = 0 the rim being zipped, t = 1 the cell's rim at radius rc:
//   open  (e = 0):  radius rh + (rc - rh) t, height 0                       a flat collar round a hole of radius rh
//   shut  (e = 1):  radius rc t, height (1 - t^2)^2 (H + k cos 2 theta)     the cross-cap: the rim lies on the vertical
//                   segment from H - k to H + k, each point of it met by FOUR rim points (two zipped pairs, crossing)
// In between the two are blended; the surface is a graph over the sheet until the last instant, when it meets itself.
export function addCrosscap(scene, { site, rc, rh, H, k, n, rim, progress, axis }) {
  const m = 14, base = scene.alloc(m * n);
  const idx = (i, j) => (i === m ? rim(mod(j, n)) : base + i * n + mod(j, n));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1));
  scene.onUpdate((P) => {
    const e = Math.min(1, Math.max(0, progress()));
    for (let i = 0; i < m; i++) {
      const t = i / m, g = Math.pow(1 - t * t, 1.6), rad = (1 - e) * (rh + (rc - rh) * t) + e * rc * t;
      for (let j = 0; j < n; j++) {
        const th = (TAU * j) / n;
        site.toWorld(rad * Math.cos(th), rad * Math.sin(th), e * g * (H + k * crossProfile(th - axis)), P, 3 * idx(i, j));
      }
    }
  });
  return { seam: (j) => idx(0, j) };
}

/**
 * Height of the crosscap's seam in the chart direction th, from +1 (th = 0 or pi: the top of the crossing segment)
 * to -1 (th = +-pi/2: its bottom). cos 2 th would do; this one stays high over a wider fan of directions, so the two
 * lobes are full and the cleft between them is narrow, as in the book's drawing. Even and pi-periodic, as it must be:
 * th, -th, th + pi and pi - th land on the same point of the segment (two zipped pairs, crossing).
 */
export function crossProfile(th) { return 1 - 2 * Math.pow(Math.abs(Math.sin(th)), 3.2); }

// ---------------------------------------------------------------------------------------------------------------
// Lines that ride the mesh.

/** The polyline through ring(c) for c = c0 .. c1 (c1 may exceed n: it wraps), as a Float32Array for setLines. */
export function ringPoints(scene, ring, n, c0, c1) {
  const out = new Float32Array(3 * (c1 - c0 + 1)), P = scene.positions;
  for (let c = c0, o = 0; c <= c1; c++, o += 3) { const i = 3 * ring(mod(c, n)); out[o] = P[i]; out[o + 1] = P[i + 1]; out[o + 2] = P[i + 2]; }
  return out;
}

/** The middle of the ring's samples (the "inside" an arrowhead's barbs are measured from). */
export function ringCentre(scene, ring, n) {
  const c = [0, 0, 0];
  for (let j = 0; j < n; j++) { const q = scene.point(ring(j)); c[0] += q[0] / n; c[1] += q[1] / n; c[2] += q[2] / n; }
  return c;
}

/** The arrowhead at p that points along the unit vector t, its two barbs in the plane of t and of `side`: barb, tip, barb. */
export function arrowHead(p, t, side, size) {
  const s = norm(side), back = addScaled(p, t, -0.45 * size);
  return Float32Array.from([...addScaled(back, s, 0.5 * size), ...addScaled(p, t, 0.55 * size), ...addScaled(back, s, -0.5 * size)]);
}

/**
 * An arrowhead on the ring at sample cm, pointing along the ring (sense +1: toward larger c). Its two barbs lie in
 * the plane of the ring's tangent and of `side`, the direction from the ring's centroid to the sample.
 * Returns null where the ring has collapsed (a zipped rim has no room for an arrow).
 */
export function chevron(scene, ring, n, cm, sense, size) {
  const p = scene.point(ring(mod(cm, n))), a = scene.point(ring(mod(cm - 1, n))), b = scene.point(ring(mod(cm + 1, n)));
  let t = sub(b, a);
  if (len(t) < 1e-6) return null;
  t = scale(norm(t), sense);
  let side = sub(p, ringCentre(scene, ring, n));
  side = sub(side, scale(t, dot(side, t)));
  return len(side) < 0.25 * size ? null : arrowHead(p, t, side, size);
}
