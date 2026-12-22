// folds/hinge.js — fold type 'hinge' (SPEC 5.3, 5.4, 7): 2222, 22*, 2*22, 442, 4*2, 333, 3*3, 632.
//
// The orbifold of these groups is two copies (front, back) of the kaleidoscope cell T, joined along the `glued`
// sides of T and open along its mirror sides. The tile is cut by the kaleidoscope's mirror lines into rigid pieces:
// a whole cell that stays where it is, the root, and the flaps hinged to it, which make another (src/mesh.js). The fold:
//
//   kinematics   M_root = identity,  M_c(theta) = Rot(hinge_c, theta): every flap turns about the crease it shares
//                with the root, by the same angle theta: 0 -> pi, lifting toward +z. At theta = pi every piece lies on
//                the root cell: the root face up, the flaps face down.
//   puff         a point x of piece c has T-coordinates u = g_c^-1 x and height
//                    h(u) = H · prod over glued sides s of sqrt(dist(u, side s) / D_s),      D_s = max of that distance over T
//                and sits at  M_c(theta) · (x, y, −beta·h(u)),  beta: 0 -> 1.  (The −z side of the flat tile is the
//                outside of the finished shape.) Near a glued side h ~ sqrt(distance): front and back join smoothly;
//                at a corner where two glued sides meet h is linear: a cone point; on a mirror side h does not
//                vanish: the rim opens like a mouth.
//
// The mesh the fold hands back (fold.mesh) is the mesh it was given with a FINER BOUNDARY: the outline samples of
// mesh.js are sqrt(domainArea)/40 apart, and where the puffed sheet is steep (the ends of a mouth, a seam running
// over the rim) a polyline that coarse shows its corners. Every edge is resampled to about sqrt(domainArea)/120;
// the old samples are kept (sample j becomes sample k·j, so the glued partners still correspond index by index) and
// each new one gets its piece the way mesh.js does it. Vertices, triangles and pieces are the same arrays.
//
// Exports
//   default createFold(group, domain, mesh) -> Fold                 (SPEC 5.3)
//   hingeKinematics(group, mesh, opts) -> { pose, pillow, ... }      (SPEC 5.4; the cross-cap builds on it)
//   hingeSchedule(t, out) -> [theta, beta]                          the timing of this fold, reusable
//   refineBoundary(group, domain, mesh) -> mesh                     the mesh with a finer outline
//
// A point that lies ACROSS a crease from its nominal piece. The callers hand over points with a piece index that can
// be off by one crease: a mesh vertex on a crease belongs to two pieces and its Float32 coordinates sit ~1e-7 to
// either side; a boundary sample gets the piece of the point nudged 1e-6 into the tile. The puff has a square-root
// profile at a crease, so "clamp the distance at 0" would cost sqrt(1e-7) there. Instead such a point moves exactly
// as the piece across the crease would: its T-coordinates are reflected back into T and the reflection is undone by
// the hinge rotation about that side (A_s(theta) below: the identity of the plane at theta = 0, the fold at
// theta = pi). So for every (x, cell) with x in or next to the cell:  at(1) is the G-invariant map of the plane,
// independent of `cell`, and at(t) is continuous in t and in x. Seams close to about 1e-8 tile sizes (on a glued
// side the height is the square root of a rounding error), well inside the 1e-6 of the SPEC.

import { inverse, flatMap, meanOf, reachFrom, boxOf, polyArea } from '../geom.js';

const PI = Math.PI;
const MAX_REFLECT = 8;   // a point next to its cell is at most 6 reflections away (around the 6-fold corner of *632)

/** t at which the hinges reach pi: from here on the seams are closed and the shape only puffs. */
const FOLD_END = 0.8;
/** t at which the puff starts (the flaps are then 45 degrees from closing). */
const PUFF_START = 0.48;

/**
 * Height of the puffed sheet at its highest point, as a fraction of the inradius of T. The closed pillows take the
 * default, except the two whose T is a thin triangle: 632 (30-60-90) and 442 (right isosceles) have a small inradius
 * for their size, and with the default their closed shape is only 0.20 and 0.23 of the longest side of T thick and
 * reads as a flat triangle from the default view (round 3, finding 37). 632 now 0.31, as 333 (0.32; 2222 0.43);
 * 442 at the reviewer's 0.75 since 10 Nov (it was 0.62, 0.25 thick: from 0.65 on the renderer's label test found the
 * "2" label on the comma line over the rim, notes/hinge-round3.md; under the label rule as amended for the big comma,
 * the comma's thin outline may touch a label where no spot is clean, at most 1 label in 40, and the whole suite is
 * green with 0.75: notes/integrator-final.md). On the open shapes the highest point is on the rim (half
 * the gape of the mouth); the two cone pouches and the pocket get a little more so that the mouth reads as open from
 * the default view.
 */
const PLUMP = 0.56, PLUMP_OF = { '632': 0.85, '442': 0.75, '2*22': 0.62, '4*2': 0.64, '3*3': 0.72 };

// The two ramps. A flap turns at a constant rate and lands softly: linear, then a parabola with zero slope at the
// end (the seams approach and close gently; nothing clacks shut). The puff is the mirror image: it starts with zero
// slope and then grows at a constant rate. The slopes at t = 0 and t = 1 are not zero on purpose: the scrubber
// answers at once, and when the fold is played the timeline eases the ends in real time.
const EASE = 0.4;                      // share of a ramp spent easing
const RATE = 1 / (1 - EASE / 2);       // slope of its linear part
const land = (s) => (s <= 0 ? 0 : s >= 1 ? 1 : s < 1 - EASE ? RATE * s : 1 - (RATE / (2 * EASE)) * (1 - s) * (1 - s));
const launch = (s) => (s <= 0 ? 0 : s >= 1 ? 1 : s < EASE ? (RATE / (2 * EASE)) * s * s : RATE * (s - EASE / 2));

/** The timing: out[0] = hinge angle theta in [0, pi], out[1] = puff beta in [0, 1]; both C1 in t on (0, 1). */
export function hingeSchedule(t, out = [0, 0]) {
  out[0] = PI * land(t / FOLD_END);
  out[1] = launch((t - PUFF_START) / (1 - PUFF_START));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The kaleidoscope cell T: its glued sides, the height profile
// ---------------------------------------------------------------------------------------------------------------

function cellGeometry(kaleido) {
  const T = kaleido.cell, n = T.length, area2 = 2 * polyArea(T);
  // side i runs T[i] -> T[i+1]; (nx, ny) is its unit normal pointing INTO T, so nx*u + ny*v - c >= 0 inside
  const nx = new Float64Array(n), ny = new Float64Array(n), c = new Float64Array(n), D = new Float64Array(n);
  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const p = T[i], q = T[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    nx[i] = -dy / l; ny[i] = dx / l; c[i] = nx[i] * p[0] + ny[i] * p[1];
    for (const v of T) D[i] = Math.max(D[i], nx[i] * v[0] + ny[i] * v[1] - c[i]);
    perimeter += l;
  }
  const glued = [];
  for (let i = 0; i < n; i++) if (kaleido.glued[i]) glued.push(i);
  const ng = glued.length;
  const gnx = Float64Array.from(glued, (i) => nx[i]), gny = Float64Array.from(glued, (i) => ny[i]);
  const gc = Float64Array.from(glued, (i) => c[i]), ginvD = Float64Array.from(glued, (i) => 1 / D[i]);
  /** prod over glued sides of d_s / D_s (distances clamped at 0): (h / H)^2. */
  const prod = (u, v) => {
    let p = 1;
    for (let j = 0; j < ng; j++) { const d = gnx[j] * u + gny[j] * v - gc[j]; p *= d > 0 ? d * ginvD[j] : 0; }
    return p;
  };
  // the largest value of prod over T: a pattern search from the centroid (prod is log-concave on T: one maximum,
  // possibly on an open side or at an open corner)
  const inside = (u, v) => { for (let i = 0; i < n; i++) if (nx[i] * u + ny[i] * v - c[i] < -1e-12) return false; return true; };
  const cen = meanOf(T);
  let [bu, bv] = cen;
  let best = prod(bu, bv), step = reachFrom(T, cen);
  for (const p of T) { const q = prod(p[0], p[1]); if (q > best) { best = q; bu = p[0]; bv = p[1]; } }
  const DIRS = 16;
  while (step > 1e-11) {
    let moved = false;
    for (let k = 0; k < DIRS; k++) {
      const a = (2 * PI * k) / DIRS, u = bu + step * Math.cos(a), v = bv + step * Math.sin(a);
      if (!inside(u, v)) continue;
      const q = prod(u, v);
      if (q > best * (1 + 1e-15)) { best = q; bu = u; bv = v; moved = true; }
    }
    if (!moved) step /= 2;
  }
  // inradius: triangle 2·area/perimeter; a rectangle (or parallelogram) half its smaller height
  let inradius = area2 / perimeter;
  if (n !== 3) { inradius = Infinity; for (let i = 0; i < n; i++) inradius = Math.min(inradius, D[i] / 2); }
  const [x0, y0, x1, y1] = boxOf(T);
  return { ng, gnx, gny, gc, ginvD, prod, zMax: Math.sqrt(best), inradius, box: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 } };
}

/** M (12 numbers at offset m, rows r | t) := M ∘ (rotation by theta about the directed line (ax, ay) + s (dx, dy), its left side rising). */
function turnAbout(M, m, ax, ay, dx, dy, co, si) {
  const oc = 1 - co;
  const r00 = co + oc * dx * dx, r01 = oc * dx * dy, r02 = si * dy;
  const r10 = r01, r11 = co + oc * dy * dy, r12 = -si * dx;
  const r20 = -si * dy, r21 = si * dx, r22 = co;
  const t0 = ax - (r00 * ax + r01 * ay), t1 = ay - (r10 * ax + r11 * ay), t2 = -(r20 * ax + r21 * ay);
  for (let r = 0; r < 3; r++) {
    const k = m + 4 * r, a = M[k], b = M[k + 1], c = M[k + 2];
    M[k] = a * r00 + b * r10 + c * r20;
    M[k + 1] = a * r01 + b * r11 + c * r21;
    M[k + 2] = a * r02 + b * r12 + c * r22;
    M[k + 3] = a * t0 + b * t1 + c * t2 + M[k + 3];
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Kinematics
// ---------------------------------------------------------------------------------------------------------------

/**
 * hingeKinematics(group, mesh, { plump, root, walk }) ->
 *   pose(theta, beta) -> fn(x, y, cell, out)   position of the plane point (x, y) of piece `cell`: hinges at theta in
 *                                              [0, pi], puff beta in [0, 1]. pose(0, 0) is the exact identity.
 *   pillow(x, y, cell, out) -> out = (X, Y, Z) pillow coordinates of the point at theta = pi, beta = 1, in the root frame:
 *                                              (X, Y) = T-coordinates mapped so that the bounding box of T is [-1, 1]^2,
 *                                              Z = ∓ h / H = ∓ prod over glued sides of sqrt(d_s / D_s): minus on the
 *                                              sheet of the root (underneath), plus on the other sheet.
 *                                              |Z| <= zMax (1/4 for a rectangle with four glued sides, reached at X = Y = 0,
 *                                              where Z = ∓ sqrt((1 - X²)(1 - Y²)) / 4).
 *   hMax, zMax                                 h = H · |Z|; hMax = H · zMax = the greatest height
 *   box { cx, cy, hx, hy }                     centre and half-sizes of the bounding box of T (T-coordinates)
 * plump: the height (hMax / inradius of T). root: the piece that stays put (the mesh's own by default: the seed's).
 * walk: lines [ax, ay, dx, dy] that the whole tile turns about first, as the flaps do, each lifting its left side.
 */
export function hingeKinematics(group, mesh, { plump, root = mesh.root, walk = [] }) {
  const G = cellGeometry(group.kaleido), hMax = plump * G.inradius, H = hMax / G.zMax;
  const { ng, gnx, gny, gc, ginvD } = G;

  const cells = mesh.cells, P = cells.length;
  const gi = new Float64Array(6 * P);     // world -> T-coordinates, per piece: u = a x + b y + tx, v = c x + d y + ty
  const gf = new Float64Array(6 * P);     // T-coordinates -> world
  const hinge = new Float64Array(4 * P);  // per flap: ax, ay, unit direction (dx, dy); the flap lies to the left of the direction
  for (let i = 0; i < P; i++) {
    const g = cells[i].g, q = inverse(g);
    gi.set([q.a, q.b, q.tx, q.c, q.d, q.ty], 6 * i);
    gf.set([g.a, g.b, g.tx, g.c, g.d, g.ty], 6 * i);
    if (i === root) continue;
    // the mesh gives the crease of two pieces to the one that hangs on the other, directed so that it lies on its
    // left; where that one is the root, the same line is taken reversed
    const own = cells[i].parent === root, h = own ? cells[i].hinge : cells[root].hinge;
    const dx = h.bx - h.ax, dy = h.by - h.ay, l = Math.hypot(dx, dy);
    hinge.set(own ? [h.ax, h.ay, dx / l, dy / l] : [h.bx, h.by, -dx / l, -dy / l], 4 * i);
  }
  const seq = new Int32Array(MAX_REFLECT);

  function pose(theta, beta) {
    if (theta === 0 && beta === 0) return flatMap;
    const co = Math.cos(theta), si = theta === PI ? 0 : Math.sin(theta);
    // M[12 i ..]: rows (r00 r01 r02 t0 | r10 r11 r12 t1 | r20 r21 r22 t2) of the rigid motion of piece i
    const M = new Float64Array(12 * P), m0 = 12 * root;
    M[m0] = M[m0 + 5] = M[m0 + 10] = 1;
    for (const [ax, ay, dx, dy] of walk) turnAbout(M, m0, ax, ay, dx, dy, co, si);
    for (let i = 0; i < P; i++) {
      if (i === root) continue;
      M.copyWithin(12 * i, m0, m0 + 12);
      turnAbout(M, 12 * i, hinge[4 * i], hinge[4 * i + 1], hinge[4 * i + 2], hinge[4 * i + 3], co, si);
    }
    const bh = beta * H;
    return (x, y, cell, out) => {
      const k = 6 * cell, m = 12 * cell;
      let u = gi[k] * x + gi[k + 1] * y + gi[k + 2], v = gi[k + 3] * x + gi[k + 4] * y + gi[k + 5];
      let prod = 1, z, j = 0;
      for (; j < ng; j++) {
        const d = gnx[j] * u + gny[j] * v - gc[j];
        if (d < 0) break;
        prod *= d * ginvD[j];
      }
      if (j === ng) z = -bh * Math.sqrt(prod);
      else {
        // across a crease from its piece: reflect into T, take the height there, undo each reflection by the hinge
        let K = 0;
        for (; K < MAX_REFLECT; K++) {
          let hit = -1, worst = 0;
          for (j = 0; j < ng; j++) { const d = gnx[j] * u + gny[j] * v - gc[j]; if (d < worst) { worst = d; hit = j; } }
          if (hit < 0) break;
          u -= 2 * worst * gnx[hit]; v -= 2 * worst * gny[hit];
          seq[K] = hit;
        }
        prod = 1;
        for (j = 0; j < ng; j++) { const d = gnx[j] * u + gny[j] * v - gc[j]; prod *= d > 0 ? d * ginvD[j] : 0; }
        z = -bh * Math.sqrt(prod);
        while (K-- > 0) {
          // A_s(theta) = (rotation by theta about side s, lifting the outside of T) ∘ (mirror in the plane through s)
          j = seq[K];
          const d = gnx[j] * u + gny[j] * v - gc[j], d2 = z * si - d * co;
          z = d * si + z * co;
          u += (d2 - d) * gnx[j]; v += (d2 - d) * gny[j];
        }
        x = gf[k] * u + gf[k + 1] * v + gf[k + 2]; y = gf[k + 3] * u + gf[k + 4] * v + gf[k + 5];
      }
      out[0] = M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3];
      out[1] = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7];
      out[2] = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11];
      return out;
    };
  }

  const { cx, cy, hx, hy } = G.box;
  function pillow(x, y, cell, out) {
    const k = 6 * cell;
    let u = gi[k] * x + gi[k + 1] * y + gi[k + 2], v = gi[k + 3] * x + gi[k + 4] * y + gi[k + 5];
    let flips = cell === root ? 0 : 1;       // the sheet of the piece in the closed shape
    for (let K = 0; K < MAX_REFLECT; K++) {
      let hit = -1, worst = 0;
      for (let j = 0; j < ng; j++) { const d = gnx[j] * u + gny[j] * v - gc[j]; if (d < worst) { worst = d; hit = j; } }
      if (hit < 0) break;
      u -= 2 * worst * gnx[hit]; v -= 2 * worst * gny[hit];
      flips++;
    }
    const zz = Math.sqrt(G.prod(u, v));
    out[0] = (u - cx) / hx; out[1] = (v - cy) / hy; out[2] = flips & 1 ? zz : -zz;
    return out;
  }

  return { pose, pillow, hMax, zMax: G.zMax, box: G.box };
}

// ---------------------------------------------------------------------------------------------------------------
// The fold
// ---------------------------------------------------------------------------------------------------------------

/** Outline samples at most this far apart (in units of sqrt(domainArea)) in the mesh the fold hands back. */
const BOUNDARY_STEP = 1 / 120;

/**
 * The mesh with every boundary edge resampled k times finer (k per edge, the same for the two partners of a glued
 * pair; old sample j = new sample k·j).
 */
export function refineBoundary(group, domain, mesh) {
  const { poly, edges: E, warp } = domain, step = BOUNDARY_STEP * Math.sqrt(group.domainArea);
  const H = poly.length, tmp = [0, 0];
  const [cx, cy] = meanOf(poly);
  const boundary = mesh.boundary.map((b) => {
    const i = b.edge, m = b.cells.length - 1;
    const r = E[i].partner >= 0 && E[i].partner < i ? E[i].partner : i;          // the pair's first edge sets the count
    const len = Math.hypot(poly[(r + 1) % H][0] - poly[r][0], poly[(r + 1) % H][1] - poly[r][1]);
    const isMirror = E[i].kind === 'mirror';
    const edgeStep = isMirror ? step * 0.1 : step;
    const k = Math.min(isMirror ? 36 : 8, Math.ceil(len / m / edgeStep - 1e-6));
    if (!(k > 1)) return b;
    const M = m * k, pts = new Float32Array(2 * (M + 1)), cells = new Uint16Array(M + 1);
    const a = poly[i], c = poly[(i + 1) % H];
    for (let j = 0; j <= M; j++) {
      if (j % k === 0) { pts[2 * j] = b.pts[(2 * j) / k]; pts[2 * j + 1] = b.pts[(2 * j) / k + 1]; cells[j] = b.cells[j / k]; continue; }
      const t = j / M, sx = (1 - t) * a[0] + t * c[0], sy = (1 - t) * a[1] + t * c[1];
      warp.fwd(sx, sy, tmp);
      pts[2 * j] = tmp[0]; pts[2 * j + 1] = tmp[1];
      // its piece: the one of the point nudged toward the inside of the tile (as mesh.js does for its own samples)
      const dx = cx - sx, dy = cy - sy, l = Math.hypot(dx, dy) || 1;
      warp.fwd(sx + (1e-6 * dx) / l, sy + (1e-6 * dy) / l, tmp);
      cells[j] = mesh.locate(tmp[0], tmp[1]);
    }
    return { ...b, pts, cells };
  });
  return { ...mesh, boundary };
}

export default function createFold(group, domain, mesh) {
  const kin = hingeKinematics(group, mesh, { plump: PLUMP_OF[group.id] ?? PLUMP });
  const sched = [0, 0], closed = kin.pose(PI, 1);
  return {
    mesh: refineBoundary(group, domain, mesh),
    stops: [{ t: 0, label: 'flat' }, { t: 1, label: 'closed' }],
    duration: 6,
    at(t) {
      if (!(t > 0)) return flatMap;
      if (t >= 1) return closed;
      hingeSchedule(t, sched);
      return kin.pose(sched[0], sched[1]);
    },
    /** How far the paper's two sides are swapped at t: never, for a tile that is not turned over on its way. */
    mirroredAt: () => 0,
  };
}
