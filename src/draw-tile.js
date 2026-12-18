// draw-tile.js — the picture of one piece of the surface with all that is drawn in it (a tile), and the mesh that
// lays that picture into a copy of the piece.
//
// The Draw print laid every stroke into every copy point by point (draw-view.js), and a stroke that crosses walls
// is kept as one part for every piece it runs through. So a frame cost what the copies times the parts came to:
// on ∗237, where a short line crosses ten walls and the disc shows 1400 copies, six short strokes were 88 000
// lines and 42 ms a frame while the pattern played, and a dozen strokes stopped the page (Sun 13 Dec 2026, the
// mini). The starter drawing, one stroke long, had hidden it.
//
// What every copy shows is the same picture, so it is made once: the tile, which is the picture round one piece,
// with its own ink and what reaches in from the pieces round it, a little beyond the piece's rim on every side. A
// copy is then the tile's picture laid through the pane's chart on a mesh, by the graphics chip, and what a frame
// costs is what the copies come to, whatever was drawn.
//
// Where two copies meet. A copy's mesh is laid to a part of a pixel, not exactly, so two neighbours cut each at its
// own walls would leave a hair between them here and lie on each other there. So each is cut a pixel and a half
// beyond its walls (in the graphics chip, where the walls are circles of the tile's chart: tileWalls), and where
// two lie on each other the stronger of the two is kept, which is either, since both show the same picture there.
// Nothing is added up and nothing is drawn over: ink that lets the ground through comes out as it is.
//
// Here is what of that is geometry: the piece's rim, the chart a tile is painted in (round the piece's place,
// angles kept, as Poincaré's disc and the stereographic chart keep them), its walls in that chart, the copies whose
// ink a tile holds, the meshes, and how a copy's mesh is laid through a chart it knows nothing of.
// Pure: no DOM, no WebGL.

import { invIso } from './tc-group.js';
import { clockCopies, roomAt } from './clocks.js';
import { someDir, left, turned, step, dist, wallAhead } from './draw-geom.js';

/**
 * How much wider than the piece a tile's chart is. Its six-sided mesh must hold the piece's round reach with room
 * to spare for what the mesh is off by: a six-sided figure in a circle holds 0.866 of its radius, and the piece
 * reaches 1 / 1.25 = 0.8 of it.
 */
export const TILE_PAD = 1.25;
/** A tile's chart holds a piece that reaches no farther than this from its place (hyperbolic, where the chart is Poincaré's disc and ends; on a sphere). */
export const TILE_FAR_H = 2.1, TILE_FAR_S = 1.7;
/** The walls a tile is cut at, at most (the graphics chip is handed a list this long). */
export const TILE_WALLS_MOST = 32;
/** How far beyond its walls a copy is drawn (px of the screen): more than two meshes are off by together. */
export const TILE_BAND_PX = 1.5;
/** How far beyond the piece's rim a tile's picture is whole, as a part of the tile's side: what a small copy reads when it is shown many times smaller. */
export const TILE_MARGIN = 0.04;
/** How many rings the meshes have (the finest for the largest copies). */
export const TILE_RINGS = Object.freeze([1, 2, 4, 8, 16]);
/** How far a mesh may stand from where the chart has the tile's points, in pixels: as it is chosen, and as it is then found on its rim. */
export const TILE_FIT_PX = 0.3, TILE_RIM_FIT_PX = 0.45;
/** A copy that reaches no farther than this on the screen is asked along two lines only (px). */
export const TILE_SMALL_PX = 8;
const TAU = 2 * Math.PI;

/**
 * The rim of the piece round p0: its points [x, y, z, …], going round once (the last joins the first). A direction
 * in which the piece meets no wall within `far` gives the point `far` out: a piece that goes on for ever (a rosette's
 * wedge, a strip, a cusp) is cut where nothing is drawn any more. Corners are found, not stepped over.
 */
export function pieceRim(set, far, K = 240) {
  const kind = set.kind, p0 = set.p0, walls = set.walls, d0 = someDir(kind, p0);
  const cap = kind === 'S' ? Math.min(far, Math.PI - 1e-3) : far;
  const out = (a) => {
    const d = turned(kind, p0, d0, a);
    let s = cap, w = -1;
    for (let i = 0; i < walls.length; i++) { const t = wallAhead(kind, p0, walls[i].w, p0, d); if (t < s) { s = t; w = i; } }
    return { d, s, w };
  };
  const pts = [];
  const push = (r) => { const x = step(kind, p0, r.d, r.s); pts.push(x[0], x[1], x[2]); };
  let prev = out(0);
  push(prev);
  for (let i = 1; i <= K; i++) {
    const a = (TAU * i) / K, cur = out(a);
    if (cur.w !== prev.w) {
      // (a corner between the two: its direction, from either side)
      let lo = (TAU * (i - 1)) / K, hi = a;
      for (let k = 0; k < 44; k++) { const mid = 0.5 * (lo + hi); if (out(mid).w === prev.w) lo = mid; else hi = mid; }
      push(out(lo)); push(out(hi));
    }
    if (i < K) push(cur);
    prev = cur;
  }
  return pts;
}

/** How far the points [x, y, z, …] reach from the point c, at most. */
export function reachOfPoints(kind, c, pts) {
  let far = 0;
  for (let i = 0; i + 2 < pts.length; i += 3) far = Math.max(far, dist(kind, c, [pts[i], pts[i + 1], pts[i + 2]]));
  return far;
}

/**
 * The chart a tile is painted in: round the point q of the piece, out to the length `far` from it.
 * { kind, ok, q, far, into (the symmetry that stands q at the chart's middle), out (its inverse), rho (how far out the
 *   chart goes, its own measure), half (half the picture's side, px), k (px to the chart's measure),
 *   put(P, x, o) (the point x through P as the Clocks' carrier gives it: o = [px, py, px to a length there, 1]; 1,
 *   or 0 where the chart has no such point), at(u, v) (the point of the piece at the place u, v of the picture, each
 *   from −1 to 1) }
 * `ok` is false where the piece reaches too far for one chart to hold it.
 */
export function tileChart(kind, q, far, cell = 512) {
  const e1 = someDir(kind, q), e2 = left(kind, q, e1);
  const out = kind === 'E' ? [e1[0], e2[0], q[0], e1[1], e2[1], q[1], 0, 0, 1] : [e1[0], e2[0], q[0], e1[1], e2[1], q[1], e1[2], e2[2], q[2]];
  const into = invIso(kind, out);
  const ok = far > 0 && Number.isFinite(far) && (kind === 'H' ? far <= TILE_FAR_H : kind === 'S' ? far <= TILE_FAR_S : true);
  const r0 = kind === 'H' ? Math.tanh(far / 2) : kind === 'S' ? Math.tan(far / 2) : far, rho = TILE_PAD * r0;
  const half = cell / 2, k = half / rho;
  const put = (P, x, o) => {
    const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2];
    if (kind === 'E') { o[0] = half + k * a; o[1] = half + k * b; o[2] = k; o[3] = 1; return 1; }
    const z = kind === 'H' ? Math.sqrt(1 + a * a + b * b) : P[6] * x[0] + P[7] * x[1] + P[8] * x[2];
    if (!(1 + z > 1e-6)) return 0;
    const s = 1 / (1 + z);
    o[0] = half + k * a * s; o[1] = half + k * b * s; o[2] = k * s; o[3] = 1;
    return 1;
  };
  const at = (u, v) => {
    const a = rho * u, b = rho * v, r2 = a * a + b * b;
    let x;
    if (kind === 'E') x = [a, b, 1];
    else if (kind === 'H') { const m = 1 / Math.max(1e-9, 1 - r2); x = [2 * a * m, 2 * b * m, (1 + r2) * m]; } else { const m = 1 / (1 + r2); x = [2 * a * m, 2 * b * m, (1 - r2) * m]; }
    return [out[0] * x[0] + out[1] * x[1] + out[2] * x[2], out[3] * x[0] + out[4] * x[1] + out[5] * x[2], out[6] * x[0] + out[7] * x[1] + out[8] * x[2]];
  };
  // (nothing is torn in this chart, and a straight line bends in it unless the surface is flat)
  return { kind, ok, q, far, into, out, rho, half, k, cell, put, at, rigid: kind === 'E', whole: true, limb: null, peirce: null, period: 0, pieces: false };
}

/**
 * The walls of the piece round p0 as the tile's chart has them: for each, [A, B, C, D] with
 * A (u² + v²) + B u + C v + D greater than nothing on the piece's side of the wall, where u and v are the place in
 * the tile's picture, each from −1 to 1. (The line of the points as far from p0 as from its copy across the wall is
 * a circle of a chart that keeps angles, or a straight line.) Null where the piece has more walls than
 * TILE_WALLS_MOST.
 */
export function tileWalls(set, chart) {
  const kind = set.kind, walls = set.walls, n = walls.length, P = chart.into, rho = chart.rho;
  if (n > TILE_WALLS_MOST) return null;
  const to = (x) => [P[0] * x[0] + P[1] * x[1] + P[2] * x[2], P[3] * x[0] + P[4] * x[1] + P[5] * x[2], P[6] * x[0] + P[7] * x[1] + P[8] * x[2]];
  const a = to(set.p0), out = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const b = to(walls[i].w);
    let A, B, C, D;
    if (kind === 'E') { A = 0; B = -2 * rho * (b[0] - a[0]); C = -2 * rho * (b[1] - a[1]); D = b[0] * b[0] + b[1] * b[1] - a[0] * a[0] - a[1] * a[1]; } else {
      // (nearer p0 than its copy: the point's product with p0 − copy is greater than nothing, Minkowski's on the
      // hyperbolic plane; and the point of the chart at (a, b) is (2a, 2b, 1 ± r²) / (1 ∓ r²))
      const n0 = a[0] - b[0], n1 = a[1] - b[1], n2 = a[2] - b[2];
      A = -n2 * rho * rho; B = 2 * n0 * rho; C = 2 * n1 * rho; D = kind === 'H' ? -n2 : n2;
    }
    const k = 1 / Math.max(Math.abs(A), Math.abs(B), Math.abs(C), Math.abs(D), 1e-300);
    out[4 * i] = A * k; out[4 * i + 1] = B * k; out[4 * i + 2] = C * k; out[4 * i + 3] = D * k;
  }
  return out;
}

/** How far inside the walls (tileWalls) the place (u, v) of a tile's picture is, as a length of the picture's own measure (the half side is 1); less than nothing outside. */
export function tileRoom(walls, u, v) {
  let least = Infinity;
  const r2 = u * u + v * v;
  for (let i = 0; i + 3 < walls.length; i += 4) {
    const A = walls[i], B = walls[i + 1], C = walls[i + 2], f = A * r2 + B * u + C * v + walls[i + 3];
    const g = Math.hypot(2 * A * u + B, 2 * A * v + C);
    least = Math.min(least, f / Math.max(g, 1e-300));
  }
  return least;
}

/**
 * The copies whose ink a tile holds: every copy of the piece that comes within the tile's margin of the piece, or
 * within `spill` of that (half the widest line: how far a copy's ink goes beyond its own piece). As the walk over
 * the copies gives them, [{ M, vi, p }], the piece's own copy first, `vi` the value a copy has where the piece's
 * own has the value 0. `rim`: the piece's rim (pieceRim). The list's `cut` says the walk was stopped at `most`.
 */
export function tileNeighbours(set, chart, rim, spill = 0, most = 400) {
  const kind = set.kind, p0 = set.p0, walls = set.walls, q = chart.q, n = Math.floor(rim.length / 3), o = [0, 0, 0, 0];
  const need = new Float64Array(n);
  let slack = 0, needMost = 0;
  for (let j = 0; j < n; j++) {
    const x = [rim[3 * j], rim[3 * j + 1], rim[3 * j + 2]], k = (j + 1) % n;
    // (the margin as a length of the surface, at this place of the rim: the chart shows a length there o[2] px long)
    const s = chart.put(chart.into, x, o) ? o[2] : chart.k;
    need[j] = (TILE_MARGIN * chart.cell) / Math.max(s, 1e-12) + spill;
    needMost = Math.max(needMost, need[j]);
    slack = Math.max(slack, 0.5 * dist(kind, x, [rim[3 * k], rim[3 * k + 1], rim[3 * k + 2]]));
  }
  const y = [0, 0, 0];
  const keep = (M, p) => {
    const d = dist(kind, q, p);
    if (d < 1e-9) return 2;
    if (d > 2 * chart.far + needMost + slack) return 0;
    const G = invIso(kind, M);
    for (let j = 0; j < n; j++) {
      const a = rim[3 * j], b = rim[3 * j + 1], c = rim[3 * j + 2];
      y[0] = G[0] * a + G[1] * b + G[2] * c; y[1] = G[3] * a + G[4] * b + G[5] * c; y[2] = G[6] * a + G[7] * b + G[8] * c;
      // (how far the rim's point is from the copy's piece, at least: less than the margin there, and the copy's ink is wanted)
      if (roomAt(kind, p0, walls, y) > -(need[j] + slack)) return 1 / (1 + d);
    }
    return 0;
  };
  return clockCopies(set, keep, null, most);
}

/**
 * A mesh of n rings over the chart's round reach: { n, uv: [u, v, …] (each from −1 to 1), idx (triangles) }. The
 * middle, then 6 points on the first ring, 12 on the second, and so on: 6 n² triangles.
 */
export function ringMesh(n) {
  const uv = [0, 0], start = [0];
  for (let k = 1; k <= n; k++) {
    start.push(uv.length / 2);
    for (let j = 0; j < 6 * k; j++) { const a = (TAU * j) / (6 * k), r = k / n; uv.push(r * Math.cos(a), r * Math.sin(a)); }
  }
  const idx = [];
  for (let k = 1; k <= n; k++) {
    const o = start[k], i0 = start[k - 1], no = 6 * k, ni = 6 * (k - 1);
    const outer = (j) => o + (j % no), inner = (j) => (ni ? i0 + (j % ni) : 0);
    for (let s = 0; s < 6; s++) {
      for (let i = 0; i < k; i++) idx.push(outer(s * k + i), outer(s * k + i + 1), inner(s * (k - 1) + i));
      for (let i = 0; i < k - 1; i++) idx.push(inner(s * (k - 1) + i), outer(s * k + i + 1), inner(s * (k - 1) + i + 1));
    }
  }
  return { n, uv: Float32Array.from(uv), idx: Uint16Array.from(idx) };
}

/**
 * What the copies' meshes are laid from, for one chart of a tile: the places a copy is first asked at (the middle;
 * the chart's reach to the right, up, left and down; the same between those; and half-way out along the first
 * four) and the meshes' points, each as a point of the piece. A mesh has also the middles of its rim's sides
 * (`mid`), where it is then tried.
 * { probes: [x, y, z] × 13, meshes: [{ n, uv, idx, pts: [x, y, z, …], rim (where its last ring begins), mid: [x, y, z, …],
 *   midUv, spoke, spokeUv, pair }] }
 */
export function tileTemplates(chart) {
  const h = Math.SQRT1_2;
  const probes = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [h, h], [-h, h], [-h, -h], [h, -h], [0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]].map(([u, v]) => chart.at(u, v));
  const meshes = TILE_RINGS.map((n) => {
    const m = ringMesh(n), nv = m.uv.length / 2, pts = new Float64Array(3 * nv), rim = nv - 6 * n, mid = new Float64Array(18 * n), midUv = new Float64Array(12 * n);
    for (let i = 0; i < nv; i++) { const x = chart.at(m.uv[2 * i], m.uv[2 * i + 1]); pts[3 * i] = x[0]; pts[3 * i + 1] = x[1]; pts[3 * i + 2] = x[2]; }
    for (let j = 0; j < 6 * n; j++) {
      const a = rim + j, b = rim + ((j + 1) % (6 * n)), u = 0.5 * (m.uv[2 * a] + m.uv[2 * b]), v = 0.5 * (m.uv[2 * a + 1] + m.uv[2 * b + 1]), x = chart.at(u, v);
      mid[3 * j] = x[0]; mid[3 * j + 1] = x[1]; mid[3 * j + 2] = x[2]; midUv[2 * j] = u; midUv[2 * j + 1] = v;
    }
    // (and half-way between the rim and the ring inside it, along the six lines where the two rings' points are in line)
    const inner = n > 1 ? rim - 6 * (n - 1) : 0, spoke = new Float64Array(18), spokeUv = new Float64Array(12), pair = new Int32Array(12);
    for (let k = 0; k < 6; k++) {
      const a = rim + k * n, b = n > 1 ? inner + k * (n - 1) : 0, u = 0.5 * (m.uv[2 * a] + m.uv[2 * b]), v = 0.5 * (m.uv[2 * a + 1] + m.uv[2 * b + 1]), x = chart.at(u, v);
      spoke[3 * k] = x[0]; spoke[3 * k + 1] = x[1]; spoke[3 * k + 2] = x[2]; spokeUv[2 * k] = u; spokeUv[2 * k + 1] = v; pair[2 * k] = a; pair[2 * k + 1] = b;
    }
    return { ...m, pts, rim, mid, midUv, spoke, spokeUv, pair };
  });
  return { probes, meshes };
}

/** How many rings a copy's mesh needs: `bend` is how far the chart has the reach's end from where a flat copy would have it, px. -1: none will do. */
export function ringsFor(bend, fit = TILE_FIT_PX) {
  // (a flat mesh over a patch as wide as the whole reach is off by the bend; one of n rings, with patches a n-th as
  // wide, by a quarter of it over n²)
  if (!(bend > fit)) return 0;
  for (const n of TILE_RINGS) if (bend / (4 * n * n) <= fit) return n;
  return -1;
}

/** A growing list of vertices [x, y, u, v, layer, alpha] and of triangles; `copies` laid, `formula` of them by the one formula, `rings` how many by each mesh. */
export function createTileList() {
  let verts = new Float32Array(6 * 4096), idx = new Uint32Array(3 * 8192);
  const L = { verts, idx, nv: 0, ni: 0, copies: 0, formula: 0, rings: new Array(1 + TILE_RINGS.length).fill(0) };
  L.reset = () => { L.nv = 0; L.ni = 0; L.copies = 0; L.formula = 0; L.rings.fill(0); };
  L.room = (v, i) => {
    if (6 * (L.nv + v) > verts.length) { const b = new Float32Array(Math.max(2 * verts.length, 6 * (L.nv + v))); b.set(verts.subarray(0, 6 * L.nv)); verts = b; L.verts = b; }
    if (L.ni + i > idx.length) { const b = new Uint32Array(Math.max(2 * idx.length, L.ni + i)); b.set(idx.subarray(0, L.ni)); idx = b; L.idx = b; }
  };
  return L;
}

const o4 = [0, 0, 0, 0], x3 = [0, 0, 0], SX = new Float64Array(13), SY = new Float64Array(13);

/** How far the one formula may be from the chart's own places where it is tried, px. */
export const TILE_FORMULA_PX = 0.02;
const MOB = new Float64Array(9), PROBE_UV = [0, 0, 1, 0, 0, 1, -1, 0, 0, -1, Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, 0.5, 0, 0, 0.5, -0.5, 0, 0, -0.5];
/**
 * The one formula that carries a tile's picture to the screen, where there is one: between two charts that keep
 * angles (the tile's, and Poincaré's disc, the half-plane, the stereographic chart, a flat one) a copy is carried by
 * z to (a z + b) / (c z + d), z the place in the tile's picture as a complex number, or its mirror image. It is
 * found from three of the places a copy is asked at (the chart's reach to the right, up and left) and tried at the
 * others: the first `n` (5 or 9: the middle and the reach's ends), and the four half-way out, which are what tells
 * a chart that bends a copy the same to every side (Klein's at its middle, the globe's) from one that keeps angles.
 * Into MOB as [a, b, c, d (each real, imaginary), s (1, or −1 for the mirror image)], true; or false where the
 * chart is not of that kind, or the formula has a place inside the tile it sends infinitely far off. A mesh's points then cost a few multiplications each and not a
 * question to the chart: on the half-plane the copies of ∗237 were 132 000 questions a frame.
 */
function formula(sx, sy, n) {
  const tried = (i) => i < n || i >= 9;
  const w1r = sx[1], w1i = sy[1], w2r = sx[2], w2i = sy[2], w3r = sx[3], w3i = sy[3];
  const m1r = w2r - w3r, m1i = w2i - w3i, m2r = w2r - w1r, m2i = w2i - w1i;
  for (let pass = 0; pass < 2; pass++) {
    // (z1 = 1, z2 = s i, z3 = −1: k1 = z2 − z3 = 1 + s i, k2 = z2 − z1 = −1 + s i)
    const s = pass === 0 ? 1 : -1, k1r = 1, k1i = s, k2r = -1, k2i = s;
    // p = m2 k1, q = m1 k2
    const pr = m2r * k1r - m2i * k1i, pi = m2r * k1i + m2i * k1r, qr = m1r * k2r - m1i * k2i, qi = m1r * k2i + m1i * k2r;
    // a = −w3 p + w1 q; b = w3 p z1 − w1 q z3 = w3 p + w1 q; c = −p + q; d = p z1 − q z3 = p + q
    const w3pr = w3r * pr - w3i * pi, w3pi = w3r * pi + w3i * pr, w1qr = w1r * qr - w1i * qi, w1qi = w1r * qi + w1i * qr;
    let ar = w1qr - w3pr, ai = w1qi - w3pi, br = w3pr + w1qr, bi = w3pi + w1qi, cr = qr - pr, ci = qi - pi, dr = pr + qr, di = pi + qi;
    const big = Math.max(Math.abs(ar), Math.abs(ai), Math.abs(br), Math.abs(bi), Math.abs(cr), Math.abs(ci), Math.abs(dr), Math.abs(di));
    if (!(big > 0) || !Number.isFinite(big)) return false;
    ar /= big; ai /= big; br /= big; bi /= big; cr /= big; ci /= big; dr /= big; di /= big;
    // (a place it sends infinitely far off, c z + d = 0, must lie well outside the tile's square: |d| > 1.5 |c|)
    if (!(dr * dr + di * di > 2.25 * (cr * cr + ci * ci))) continue;
    let ok = true;
    for (let i = 0; i < 13 && ok; i++) {
      if ((i >= 1 && i <= 3) || !tried(i)) continue;
      const u = PROBE_UV[2 * i], v = s * PROBE_UV[2 * i + 1];
      const nr = ar * u - ai * v + br, ni = ar * v + ai * u + bi, er = cr * u - ci * v + dr, ei = cr * v + ci * u + di, den = er * er + ei * ei;
      ok = Math.hypot((nr * er + ni * ei) / den - sx[i], (ni * er - nr * ei) / den - sy[i]) <= TILE_FORMULA_PX;
    }
    if (!ok) continue;
    MOB[0] = ar; MOB[1] = ai; MOB[2] = br; MOB[3] = bi; MOB[4] = cr; MOB[5] = ci; MOB[6] = dr; MOB[7] = di; MOB[8] = s;
    return true;
  }
  return false;
}
/**
 * One copy's mesh added to the list. `put`: the pane's chart as the Clocks' carrier has it; `PM`: the copy (the
 * piece's frame to the picture's); `tpl`: tileTemplates' answer; `layer`, `alpha`: which tile the copy shows, and
 * how strongly; `most`: the largest a copy's reach may be on the screen, px (a larger one would show the tile's
 * picture too coarse). Gives 'laid'; 'hidden' where the chart shows nothing of the copy; 'odd' where it shows a
 * part of it (a limb runs through it, or the chart has no place for one of its points); 'large'; 'bent' where no
 * mesh here follows the chart closely enough. Nothing is added unless it says 'laid'. `info`, if given, gets
 * { r (the reach on the screen, px), n (the rings), formula (whether the mesh was laid by the one formula) }. `plain`:
 * true to ask the chart for every point even where a formula would do (a check).
 *
 * How many rings: by how far the chart bends the copy (ringsFor), and then by trial: the mesh is laid and its rim
 * is asked, side by side, and where a side's middle is too far from the chart's own place for it the next finer
 * mesh is laid instead. (By the bend alone, asked along two lines, a mesh in Klein's chart was up to 8 px off and
 * one on the globe near its limb 5 px, of 2000 copies each: the pictures of two neighbours then do not meet.)
 */
export function layTile(list, put, PM, tpl, layer, alpha, most = Infinity, info = null, plain = false) {
  const P = tpl.probes, sx = SX, sy = SY;
  let shown = 0, hidden = 0;
  for (let i = 0; i < 5; i++) { const st = put(PM, P[i], o4); if (st === 1) shown++; else if (st === 2) hidden++; sx[i] = o4[0]; sy[i] = o4[1]; }
  if (shown < 5) return hidden === 5 ? 'hidden' : 'odd';
  const cx = sx[0], cy = sy[0];
  const r = Math.max(Math.hypot(sx[1] - cx, sy[1] - cy), Math.hypot(sx[2] - cx, sy[2] - cy), Math.hypot(sx[3] - cx, sy[3] - cy), Math.hypot(sx[4] - cx, sy[4] - cy));
  let bend = 0.5 * Math.max(Math.hypot(sx[1] + sx[3] - 2 * cx, sy[1] + sy[3] - 2 * cy), Math.hypot(sx[2] + sx[4] - 2 * cx, sy[2] + sy[4] - 2 * cy));
  if (info) { info.r = r; info.n = 0; info.formula = false; }
  if (!(r <= most)) return 'large';
  if (!Number.isFinite(r) || !Number.isFinite(bend)) return 'odd';
  if (r > TILE_SMALL_PX) {
    // (a chart that keeps no angles bends a copy most between the two lines: Klein's near its rim, the globe near its limb)
    for (let i = 5; i < 9; i++) { if (put(PM, P[i], o4) !== 1) return 'odd'; sx[i] = o4[0]; sy[i] = o4[1]; }
    bend = Math.max(bend, 0.5 * Math.hypot(sx[5] + sx[7] - 2 * cx, sy[5] + sy[7] - 2 * cy), 0.5 * Math.hypot(sx[6] + sx[8] - 2 * cx, sy[6] + sy[8] - 2 * cy));
  }
  let n = ringsFor(bend);
  if (n < 0) return 'bent';
  const ax = 0.5 * (sx[1] - sx[3]), ay = 0.5 * (sy[1] - sy[3]), bx = 0.5 * (sx[2] - sx[4]), by = 0.5 * (sy[2] - sy[4]);
  if (n === 0 && r > TILE_SMALL_PX) {
    // (a copy at the middle of a chart is bent the same to either side, and the two ends of a line through it say
    // nothing of that: the globe's middle, Klein's. So a flat copy is tried half-way out as well)
    for (let i = 0; i < 4 && n === 0; i++) {
      if (put(PM, P[9 + i], o4) !== 1) return 'odd';
      const u = i === 0 ? 0.5 : i === 2 ? -0.5 : 0, w = i === 1 ? 0.5 : i === 3 ? -0.5 : 0;
      if (Math.hypot(cx + u * ax + w * bx - o4[0], cy + u * ay + w * by - o4[1]) > TILE_FIT_PX) n = 1;
    }
  }
  if (n === 0) {
    // (a copy small enough to be flat: the tile's square, by the chart's own slope at the middle)
    list.room(4, 6);
    const v = list.verts, b = list.nv;
    let o = 6 * b;
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v[o++] = cx + u * ax + w * bx; v[o++] = cy + u * ay + w * by; v[o++] = 0.5 + 0.5 * u; v[o++] = 0.5 + 0.5 * w; v[o++] = layer; v[o++] = alpha;
    }
    const ix = list.idx;
    let k = list.ni;
    ix[k++] = b; ix[k++] = b + 1; ix[k++] = b + 2; ix[k++] = b; ix[k++] = b + 2; ix[k++] = b + 3;
    list.nv += 4; list.ni = k; list.copies++; list.rings[0]++;
    return 'laid';
  }
  // (the one formula for this copy, where the chart has one: found from the places asked already)
  let one = false;
  if (!plain) {
    for (let i = 9; i < 13; i++) { if (put(PM, P[i], o4) !== 1) return 'odd'; sx[i] = o4[0]; sy[i] = o4[1]; }
    one = formula(sx, sy, r > TILE_SMALL_PX ? 9 : 5);
  }
  const fa = MOB[0], fb = MOB[1], fc = MOB[2], fd = MOB[3], fe = MOB[4], ff = MOB[5], fg = MOB[6], fh = MOB[7], fs = MOB[8];
  for (let at = TILE_RINGS.indexOf(n); at < TILE_RINGS.length; at++) {
    const m = tpl.meshes[at], nv = m.uv.length / 2;
    list.room(nv, m.idx.length);
    const v = list.verts, b = list.nv;
    let o = 6 * b;
    if (one) {
      for (let i = 0; i < nv; i++) {
        const u = m.uv[2 * i], w0 = m.uv[2 * i + 1], w = fs * w0;
        const nr = fa * u - fb * w + fc, ni = fa * w + fb * u + fd, er = fe * u - ff * w + fg, ei = fe * w + ff * u + fh, den = er * er + ei * ei;
        v[o++] = (nr * er + ni * ei) / den; v[o++] = (ni * er - nr * ei) / den; v[o++] = 0.5 + 0.5 * u; v[o++] = 0.5 + 0.5 * w0; v[o++] = layer; v[o++] = alpha;
      }
    } else {
      for (let i = 0; i < nv; i++) {
        x3[0] = m.pts[3 * i]; x3[1] = m.pts[3 * i + 1]; x3[2] = m.pts[3 * i + 2];
        if (put(PM, x3, o4) !== 1) return 'odd';
        v[o++] = o4[0]; v[o++] = o4[1]; v[o++] = 0.5 + 0.5 * m.uv[2 * i]; v[o++] = 0.5 + 0.5 * m.uv[2 * i + 1]; v[o++] = layer; v[o++] = alpha;
      }
    }
    // (tried where a mesh is worst, at its rim: the middle of each side, and of six of the lines that run in from
    // it, against where the chart has that place)
    let off = 0;
    const sides = 6 * m.n, r0 = 6 * (b + m.rim);
    for (let j = 0; j < sides && off <= TILE_RIM_FIT_PX; j++) {
      if (one) {
        const u = m.midUv[2 * j], w = fs * m.midUv[2 * j + 1];
        const nr = fa * u - fb * w + fc, ni = fa * w + fb * u + fd, er = fe * u - ff * w + fg, ei = fe * w + ff * u + fh, den = er * er + ei * ei;
        o4[0] = (nr * er + ni * ei) / den; o4[1] = (ni * er - nr * ei) / den;
      } else {
        x3[0] = m.mid[3 * j]; x3[1] = m.mid[3 * j + 1]; x3[2] = m.mid[3 * j + 2];
        if (put(PM, x3, o4) !== 1) return 'odd';
      }
      const a = r0 + 6 * j, c = r0 + 6 * ((j + 1) % sides);
      off = Math.max(off, Math.hypot(0.5 * (v[a] + v[c]) - o4[0], 0.5 * (v[a + 1] + v[c + 1]) - o4[1]));
    }
    for (let k = 0; k < 6 && off <= TILE_RIM_FIT_PX; k++) {
      if (one) {
        const u = m.spokeUv[2 * k], w = fs * m.spokeUv[2 * k + 1];
        const nr = fa * u - fb * w + fc, ni = fa * w + fb * u + fd, er = fe * u - ff * w + fg, ei = fe * w + ff * u + fh, den = er * er + ei * ei;
        o4[0] = (nr * er + ni * ei) / den; o4[1] = (ni * er - nr * ei) / den;
      } else {
        x3[0] = m.spoke[3 * k]; x3[1] = m.spoke[3 * k + 1]; x3[2] = m.spoke[3 * k + 2];
        if (put(PM, x3, o4) !== 1) return 'odd';
      }
      const a = 6 * (b + m.pair[2 * k]), c = 6 * (b + m.pair[2 * k + 1]);
      off = Math.max(off, Math.hypot(0.5 * (v[a] + v[c]) - o4[0], 0.5 * (v[a + 1] + v[c + 1]) - o4[1]));
    }
    if (off > TILE_RIM_FIT_PX) continue;
    const ix = list.idx;
    let k = list.ni;
    for (let i = 0; i < m.idx.length; i++) ix[k++] = b + m.idx[i];
    list.nv += nv; list.ni = k; list.copies++; list.rings[1 + at]++;
    if (one) list.formula++;
    if (info) { info.n = m.n; info.formula = !!one; }
    return 'laid';
  }
  return 'bent';
}

/**
 * How wide a tile's picture is made, px: wide enough that the largest copy shows it a little finer than the screen
 * is (`over`), stepped (a quarter at a time, so that a slow zoom does not make it anew every frame), and no wider
 * than `most`. `r`: the largest copy's reach on the screen, css px; `dpr`: the screen's pixels to a css pixel.
 */
export function tileCell(r, dpr, most, over = 1.25) {
  const want = Math.max(48, 2 * r * dpr * over), stepped = Math.pow(1.25, Math.ceil(Math.log(want) / Math.log(1.25) - 1e-9));
  return Math.max(32, Math.min(Math.floor(most), Math.ceil(stepped)));
}

/** The shortest two sides of the lattice that a and b span. */
function shortest(a, b) {
  const d = (u, v) => u[0] * v[0] + u[1] * v[1];
  for (let k = 0; k < 60; k++) {
    if (d(a, a) > d(b, b)) [a, b] = [b, a];
    const m = Math.round(d(a, b) / (d(a, a) || 1));
    if (!m) break;
    b = [b[0] - m * a[0], b[1] - m * a[1]];
  }
  return [a, b];
}

/**
 * The periodic cell of a flat wallpaper surface (`set`: buildClocks) for the Riemann sphere pole fill:
 * { o, a, b, Li, la, lb, det, reps } or null for non-wallpaper surfaces (frieze, rosette, hyperbolic, spherical).
 * Each `rep` in `reps` is a fundamental copy whose anchor lies in [0, 1)^2 of (o, a, b): { M, vi, u0, v0, si, sj }.
 */
export function poleCell(set) {
  if (!set || set.kind !== 'E' || !set.walls || !set.walls.length || !set.tc || !set.tc.lat || set.tc.lat.frieze) return null;
  const lat = set.tc.lat, N = set.N || 1, mul = set.mul;
  const { e1, e2, pa, pb } = lat, oa = pa.length, ob = pb.length;
  const home = (i, j) => mul[pa[i % oa] * N + pb[j % ob]] === 0;
  let i0 = 1, j0 = 1, i1 = 0;
  while (i0 < oa && !home(i0, 0)) i0++;
  out: for (; j0 <= ob; j0++) for (i1 = 0; i1 < i0; i1++) if (home(i1, j0)) break out;
  if (j0 > ob) return null;
  const [a, b] = shortest([i0 * e1[0], i0 * e1[1]], [i1 * e1[0] + j0 * e2[0], i1 * e1[1] + j0 * e2[1]]);
  const o = [set.p0[0] - 0.5 * (a[0] + b[0]), set.p0[1] - 0.5 * (a[1] + b[1])];
  const det = a[0] * b[1] - a[1] * b[0];
  if (!(Math.abs(det) > 1e-12)) return null;
  const Li = [b[1] / det, -b[0] / det, -a[1] / det, a[0] / det];
  const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  const reach = la + lb + 2 * (set.span || 0) + 1;
  const near = clockCopies(set, (M, p) => (Math.hypot(p[0] - set.p0[0], p[1] - set.p0[1]) < reach ? 1 : 0), null, 60000);
  const seen = new Map(), reps = [];
  const there = (fu, fv) => {
    for (const i of [Math.floor(fu), Math.ceil(fu)]) for (const j of [Math.floor(fv), Math.ceil(fv)]) if (seen.has(i * 65536 + j)) return true;
    return false;
  };
  for (const k of near) {
    const dx = k.p[0] - o[0], dy = k.p[1] - o[1];
    const u = Li[0] * dx + Li[1] * dy, v = Li[2] * dx + Li[3] * dy;
    const mi = Math.floor(u + 1e-6), mj = Math.floor(v + 1e-6);
    const u0 = u - mi, v0 = v - mj;
    const fu = 8192 * u0 + 0.25, fv = 8192 * v0 + 0.25;
    if (there(fu, fv)) continue;
    seen.set(Math.round(fu) * 65536 + Math.round(fv), k);
    reps.push({ M: k.M, vi: k.vi, u0, v0, si: -mi, sj: -mj });
  }
  return { o, a, b, Li, la, lb, det: Math.abs(det), reps };
}

/**
 * Every copy of the piece whose ink (reaching `reach` from its place) can touch the periodic cell [0, 1)^2,
 * formatted for `paint()` with scale `scale` (cell-canvas pixels per world unit).
 */
export function poleCopies(cell, reach, scale) {
  const { a, b, la, lb, det, reps } = cell;
  const pad = Math.max(0.05, reach + 0.05);
  const ru = (pad * lb) / det, rv = (pad * la) / det;
  const out = [];
  for (let r = 0; r < reps.length; r++) {
    const rep = reps[r], M = rep.M;
    const di0 = Math.ceil(-ru - rep.u0), di1 = Math.floor(1 + ru - rep.u0);
    const dj0 = Math.ceil(-rv - rep.v0), dj1 = Math.floor(1 + rv - rep.v0);
    for (let di = di0; di <= di1; di++) {
      for (let dj = dj0; dj <= dj1; dj++) {
        const si = rep.si + di, sj = rep.sj + dj;
        const tx = si * a[0] + sj * b[0], ty = si * a[1] + sj * b[1];
        const PM = M.slice();
        PM[2] += tx; PM[5] += ty;
        out.push({ PM, vi: rep.vi, px: 1e9, off: false, k: scale });
      }
    }
  }
  return out;
}
