// gl3-mesh.js — Procedural 3D mesh builders (icosphere, spikes, crosscaps, mirror plates,
// tubes/strips/rosettes, and WebGL-free buildExtendedMesh) extracted from gl3.js.

import { RAIL } from './drawing-lines.js';
import { roundPoint } from './round-plate.js';
import { CUSP_FADE, END_COLS, HORN_LEN, cuspHalf, cuspLeft, cuspTint, plateSheet } from './open-end.js';
import { bandPoint, bandRim, columnsFor, cornerFeats, cornerSpots, cupOf, endRows, skirtOf, tubePlace, tubeRims } from './rim.js';
import { add3 as add, sub3 as sub, scale3 as scale, dot3 as dot, cross3 as cross, norm3 as norm, mix3, smoothstep } from './gl-math.js';

export { MOBIUS_TILT, MOBIUS_FLARE } from './rim.js';
// (unfold-projective.js and test/gl-math.test.js take these from here, by these names)
export { dot, cross, norm };

export function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const mid = new Map(), next = [];
    const m = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; if (mid.has(k)) return mid.get(k); const p = [verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]], n = Math.hypot(...p); verts.push([p[0] / n, p[1] / n, p[2] / n]); mid.set(k, verts.length - 1); return verts.length - 1; };
    for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    faces = next;
  }
  return { pos: new Float32Array(verts.flat()), idx: new Uint32Array(faces.flat()) };
}

export const safeNorm = (a, fb = [0, 1, 0]) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-8 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : fb; };
const perp3 = (a) => safeNorm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
export const mirrorCol = (th) => (th && th.mirror ? th.mirror : [0.85, 0.23, 0.20]);
/** Whether the feature `key` is chosen: it is drawn lit. */
export const chosen = (deco, key) => !!(deco.selected && deco.selected.has(key));
/** What a rim that runs on pales into: a gray near the ground's, by day and by night. (Unfold's sheet pales into the same: unfold.js.) */
export const fadeCol = (th) => (th && th.ink && th.ink[0] + th.ink[1] + th.ink[2] > 1.5 ? [0.16, 0.19, 0.23] : [0.91, 0.93, 0.94]);
const fade4 = (th) => [...fadeCol(th), 1];
export const CROSSCAP_ANGLE_POWER = 0.72;
const crossProfile = (th) => 1 - 2 * Math.pow(Math.abs(Math.sin(th)), 3.2);
// Ends overlap the ball by OVER_EXT radians past the analytic hole so no crack shows.
// Seat that foot strictly inside the icosphere's minimum face plane radius
// (icosphere(4) >= 0.998862, icosphere(3) >= 0.995472) so polygonal sector chords never
// cross in and out of the ball mesh and chew teeth into highlighted rings (n-1214-131537).
export const BALL_FOOT_OVER = 0.008;
export function ballFootScale(coarseMesh = false) {
  return coarseMesh ? 0.9945 : 0.9982;
}
export const ballFootOver = (coarseMesh) => (coarseMesh ? BALL_FOOT_OVER * 1.75 : BALL_FOOT_OVER);

function triGrid(G, base, rows, cols, closedU = false, closedV = false, flip = false) {
  const maxI = closedU ? rows : rows - 1;
  const maxJ = closedV ? cols : cols - 1;
  for (let i = 0; i < maxI; i++) {
    const i1 = closedU ? (i + 1) % rows : i + 1;
    for (let j = 0; j < maxJ; j++) {
      const j1 = closedV ? (j + 1) % cols : j + 1;
      const p00 = base + i * cols + j, p01 = base + i * cols + j1;
      const p10 = base + i1 * cols + j, p11 = base + i1 * cols + j1;
      if (flip) { G.tri(p00, p01, p10); G.tri(p01, p11, p10); }
      else { G.tri(p00, p10, p01); G.tri(p01, p10, p11); }
    }
  }
}

/** The normal of a grid of points at (i, j), from its neighbours: the way on from row to row x the way on along the row. */
const gridNormal = (atFn, rows, cols, i, j) => safeNorm(cross(sub(atFn(Math.min(rows - 1, i + 1), j), atFn(Math.max(0, i - 1), j)), sub(atFn(i, Math.min(cols - 1, j + 1)), atFn(i, Math.max(0, j - 1)))), [0, 1, 0]);
/** (nFn: the normals, where they are known) */
function emitOpenGrid(G, rows, cols, atFn, col4, tFn, kind, nFn = null) {
  G.room(rows * cols, (rows - 1) * (cols - 1) * 6);
  const b0 = G.pn();
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) G.put(atFn(i, j), nFn ? nFn(i, j) : gridNormal(atFn, rows, cols, i, j), typeof col4 === 'function' ? col4(i) : col4, tFn(i, j), kind);
  triGrid(G, b0, rows, cols);
}

/** A grid of points: NU columns of NV each, at(i, j). */
const gridOf = (NU, NV, at) => Array.from({ length: NU }, (_, i) => Array.from({ length: NV }, (_, j) => at(i, j)));
/** The sheet on such a grid, open or (closedU) round from its last column to its first. nFn: the normals, where they are
 *  known: from a point's neighbours they are right only where the columns stand evenly. */
function emitSurfaceGrid(G, pts, closedU, colFn, tFn, kind, nFn = null) {
  const NU = pts.length, NV = pts[0].length;
  G.room(NU * NV, (closedU ? NU : NU - 1) * (NV - 1) * 6);
  const base = G.pn();
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const i0 = closedU ? (i + NU - 1) % NU : Math.max(0, i - 1), i1 = closedU ? (i + 1) % NU : Math.min(NU - 1, i + 1);
    const nrm = nFn ? nFn(i, j) : safeNorm(cross(sub(pts[i1][j], pts[i0][j]), sub(pts[i][Math.min(NV - 1, j + 1)], pts[i][Math.max(0, j - 1)])), [0, 1, 0]);
    G.put(pts[i][j], nrm, colFn(i, j), tFn(i, j), kind);
  }
  triGrid(G, base, NU, NV, closedU, false);
  G.sheet(base, NU, NV, closedU, false);
}

/** How much more of its colour a bell's inside has than the inside of a neck's rim (0.55 of it, the rest the sand of the
 *  surface's other side: gl3-shaders.js, patchFragment): one looks into a bell, and half sand and half blue is gray. */
export const BELL_IN = 1.35;
/** An open funnel's bell is wholly in its funnel's colour, from its cuff out to its lip, on a tube and on a plate as on a
 *  ball (gl3.js). And its cuff, where it begins, is a ring in ink, or lit while the funnel is chosen. */
const bellCol = (deco, th, key, a = BELL_IN) => { const who = deco.port ? deco.port(key) : null, c = (who && who.color) || th.ink; return [c[0], c[1], c[2], a]; };
const cuffCol = (deco, th, ...keys) => (keys.some((k) => chosen(deco, k)) ? th.hi : th.ink);
const CUFF = 0.03;
/** A cone point's own part is in its feature's colour. */
const coneCol = (deco, th, ic) => (ic.f !== undefined && deco.color && deco.color(ic.f)) || th.ink;
/** How large the bead is at a mirror's corner. (RAIL: how thick the mirror is drawn, a red rail along the edge of the sheet.) */
export { RAIL };
export const CORNER_BEAD = 0.048;
/** A corner is seen while a part of its bead is: to so far from the bead's middle (gl3-names.js, what hides a mark). */
export const BEAD_SEEN = 0.75 * CORNER_BEAD;

const NO_INK = [0, 0, 0, 0];

/** The last row of an open end that is all there: from it on the end is drawn in the fading pass. */
const fadeFrom = (rows) => { let k = 0; while (k + 1 < rows.length && rows[k + 1].left >= 1) k++; return k; };
/** The mirrors of an end from its mouth (row 1) as far as they are all there: [[point, thickness]], for the rail that
 *  runs on into them. */
const railInto = (rows, at, x) => rows.slice(1, fadeFrom(rows) + 1).map((w, k) => [at(k + 1, x), RAIL * w.thin]);
/** A mirror along a line of points, as thick all the way. */
const emitMirror = (G, pts, closed, col) => extrudeCurve(G, pts, closed, RAIL, col, 8);
/** A rail along [[point, thickness]]. */
const emitRail = (G, run, col) => { if (run.length >= 2) extrudeCurve(G, run.map((q) => q[0]), false, run.map((q) => q[1]), col, 8); };

/**
 * An end that runs on for ever (open-end.js): its sheet between its two mirrors. at(k, x): its point at the row k, x from
 * one mirror (1) to the other (-1), the surface's front towards (the way out) x (the way from 1 to -1). As far as it is
 * all there it is the figure's own; from where it fades, its sheet and its two mirrors fade together, in a pass of
 * their own (G.faint, one end at a time). rail: the mirrors' colour; or glass: the colour of the edge of a cup, whose
 * mirrors are no rails. sheet: the sheet's one colour, where it has no front and no back (a Möbius band's). nrm(k, x): the
 * sheet's normal there as the figure's own sheet beside it has it, or null where the end's own points are to say: the two
 * are one sheet, and are lit as one over the mouth between them.
 */
function emitEnd(G, rows, at, { rail = null, glass = null, sheet = null, nrm = null }) {
  const K = rows.length - 1, k0 = fadeFrom(rows), S = END_COLS, x = (i) => 1 - (2 * i) / S;
  const P = rows.map((_, k) => Array.from({ length: S + 1 }, (_, i) => at(k, x(i)))), p = (k, i) => P[k][i];
  const N = P.map((row, k) => row.map((_, i) => (nrm && nrm(k, x(i))) || gridNormal(p, K + 1, S + 1, k, i)));
  const put = (from, to, faint) => {
    if (to <= from) return;
    const n = to - from + 1, q = (k, i) => P[from + k][i], m = (k, i) => N[from + k][i];
    if (!glass) { emitOpenGrid(G, n, S + 1, q, sheet ? (k) => [...sheet, rows[from + k].left] : NO_INK, (k) => rows[from + k].left, sheet ? 3 : 4, m); return; }
    // (the edge of a cup is told by how far it is, 8 to a unit: emitCrown. It thins as the end's mirrors do)
    emitOpenGrid(G, n, S + 1, q, (k) => [glass[0], glass[1], glass[2], faint ? rows[from + k].left : 1], (k, i) => Math.min(1, (8 * rows[from + k].half * (1 - Math.abs(x(i)))) / rows[from + k].thin), faint ? 5 : 1, m);
  };
  put(0, k0, false);
  G.faint(at(k0, 0));
  put(k0, K, true);
  if (rail) for (const side of [1, -1]) extrudeCurve(G, rows.slice(k0).map((_, k) => at(k0 + k, side)), false, rows.slice(k0).map((w) => RAIL * w.thin), rail, 8, rows.slice(k0).map((w) => w.left));
  G.faint(null);
}

/** How near a mirror, in shares of a mouth's half, a plate's sheet is asked which way it leans (at the mirror itself it
 *  is folded: it goes up on either side). */
const IN_MOUTH = 0.95;

/** The beads of a piece's mirrors' corners, each in the colour of its feature. */
export function emitCornerBeads(p, deco, col, beads) {
  const spots = cornerSpots(p), who = cornerFeats(spots, deco.port);
  spots.forEach((q, i) => beads.push({ c: q.at, r: CORNER_BEAD, col: (who[i] && who[i].color) || col }));
}

/**
 * A crown: beyond the gap of its neck, a cup that widens to a rim with a point for every corner one can reach (rim.js,
 * cupOf). The rim is the mirror (drawn like glass); the cup turns about the neck with the twist. At a corner at infinity
 * the rim comes up to the mouth of an open end, whose two edges never meet (open-end.js).
 */
export function emitCrown(G, p, e, deco, th, beads, sel) {
  const cup = cupOf(p, e), rim = cup.rim, K = 7, phis = columnsFor(2 * rim.k * Math.max(2, Math.ceil(20 / rim.k)), [rim]), SECT = phis.length;
  const g = th.glass || [0.8, 0.86, 0.92], ink = sel ? th.hi : th.ink;
  // How far a point of the cup is from its rim, 8 to a unit, to where the glass of the edge is told by: straight up to the
  // rim beside a tooth; beside a corner at infinity, where the rim stands steep, to the nearest point of it
  const edge = (u, phi) => {
    const top = cup.topAt(phi), [i, d] = rim.off(phi);
    if (!rim.far[i]) return Math.min(1, (1 - u) * 2.4);
    const s = Math.abs(d) * rim.r, z = top * u - cup.body, line = rim.rise[i].xs.map((x, j) => [x, rim.rise[i].zs[j]]);
    line.unshift([rim.half[i] * 0.8, rim.high + 0.2 * HORN_LEN]);
    let best = Infinity;
    for (let j = 0; j + 1 < line.length; j++) {
      const a = line[j], b = line[j + 1], vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((s - a[0]) * vx + (z - a[1]) * vy) / Math.max(1e-12, vx * vx + vy * vy)));
      best = Math.min(best, Math.hypot(s - a[0] - t * vx, z - a[1] - t * vy));
    }
    return Math.min(1, 8 * best);
  };
  // two bands: the lower inked at the gap (like the far rim of any cut), the upper edged in glass
  for (const [u0, u1, col, rimAt] of [[0, 0.5, ink, 0], [0.5, 1, g, 1]]) {
    G.room((K + 1) * SECT, K * SECT * 6);
    const base = G.pn(), c4 = [col[0], col[1], col[2], 1];
    for (let r = 0; r <= K; r++) for (let j = 0; j < SECT; j++) { const u = u0 + ((u1 - u0) * r) / K; G.put(cup.at(u, phis[j]), cup.out(phis[j]), c4, rimAt ? edge(u, phis[j]) : Math.min(1, u * 2.4), 1); }
    triGrid(G, base, K + 1, SECT, false, true, true);
    G.sheet(base, K + 1, SECT, false, true);
  }
  rim.far.forEach((far, i) => {
    if (!far) return;
    const rows = endRows(rim.half[i]), l = Math.hypot(1, cup.lean);
    emitEnd(G, rows, (k, x) => cup.past(i, rows[k].up / l, x * rows[k].half), { glass: g, nrm: (k, x) => cup.outPast(i, rows[k].up / l, x * rows[k].half) });
  });
  // the bead on the cup's side of the gap (it faces the neck's own bead when the twist is 0), and one at every point
  // (a corner at infinity has no point to put one at)
  const b0 = cup.axis(cup.h0);
  beads.push({ c: add(b0, scale(cup.e1, cup.rho)), r: 0.036, col: ink });
  e.top = cup.axis(cup.h0 + cup.body + rim.high + 0.22);
}

/**
 * The figure's sheets, coarse: what a label can stand behind (gl3-names.js, place). grids: the sheets as they were put
 * down (G.sheet: [first vertex, rows, columns, closed one way, closed the other]); verts: the vertices, 12 numbers each.
 * Returns { pos, n, tri, m }, a surface as hiddenBehind takes it (vendor/zipper/render3d-mesh.js), or null where there is none.
 * It is asked again in every frame of a turn: at most 40 pieces the long way of a grid, and 8 the other.
 */
export function shadeOf(grids, verts) {
  const pos = [], tri = [];
  const some = (count, closed, most) => { const n = closed ? count : count - 1, step = Math.max(1, Math.ceil(n / most)), out = []; for (let i = 0; i < n; i += step) out.push(i); out.push(closed ? 0 : n); return out; };
  for (const [base, rows, cols, closedU, closedV] of grids) {
    const long = rows > cols, I = some(rows, closedU, long ? 40 : 8), J = some(cols, closedV, long ? 8 : 40), b = pos.length / 3;
    for (const i of I) for (const j of J) { const o = 12 * (base + i * cols + j); pos.push(verts[o], verts[o + 1], verts[o + 2]); }
    for (let i = 0; i + 1 < I.length; i++) for (let j = 0; j + 1 < J.length; j++) { const p = b + i * J.length + j, q = p + J.length; tri.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  return tri.length ? { pos: new Float32Array(pos), n: pos.length / 3, tri: new Uint32Array(tri), m: tri.length / 3 } : null;
}

const SECTOR_TABLES = new Map();
export function sectorTable(n) {
  let t = SECTOR_TABLES.get(n);
  if (!t) {
    const cs = new Float64Array(n), sn = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const ph = (2 * Math.PI * j) / n;
      cs[j] = Math.cos(ph);
      sn[j] = Math.sin(ph);
    }
    t = { cs, sn };
    SECTOR_TABLES.set(n, t);
  }
  return t;
}
for (const n of [8, 16, 20, 24, 28, 32, 40, 48]) sectorTable(n);

/** A ball as thick as a line, where that ends (extrudeCurve leaves a tube open). It lies in the mesh, and is no call of its own to the card, as a bead is: a polyhedron has up to ninety. */
export function roundOff(G, q, r, col, sides = 8) {
  const rows = 5, { cs, sn } = sectorTable(sides), c4 = [col[0], col[1], col[2], 1];
  G.room(rows * sides, (rows - 1) * sides * 6);
  const base = G.pn();
  for (let i = 0; i < rows; i++) {
    const a = (Math.PI * i) / (rows - 1), s = Math.sin(a), z = -Math.cos(a);
    for (let j = 0; j < sides; j++) { const u = [s * cs[j], s * sn[j], z]; G.put([q[0] + r * u[0], q[1] + r * u[1], q[2] + r * u[2]], u, c4, 0, 3); }
  }
  triGrid(G, base, rows, sides, false, true, true);
}

/** Extrude a sleek circular-section 3D tube of radius `r` along polyline `rawPts` (`closed`: loop). */
export function extrudeCurve(G, rawPts, closed, r, col, sides = 8, left = null) {
  // (r: one thickness, or one for every point of rawPts: a mirror thins along an open end. left: how much of it is
  // left to see at each point: it fades there)
  const pts = [], rs = Array.isArray(r) ? [] : null, ls = left ? [] : null;
  for (let qi = 0; qi < rawPts.length; qi++) {
    const q = rawPts[qi];
    if (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1], q[2] - pts[pts.length - 1][2]) > 1e-6) { pts.push(q); if (rs) rs.push(r[qi]); if (ls) ls.push(left[qi]); }
  }
  if (closed && pts.length > 2) {
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 1e-6) pts.pop();
  }
  const n = pts.length;
  if (n < 2) return;
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)];
    const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    T.push(safeNorm(sub(b, a), [1, 0, 0]));
  }
  const rings = n + (closed ? 1 : 0), N = [perp3(T[0])];
  for (let i = 1; i < rings; i++) { const tg = T[i % n], from = N[i - 1]; N.push(safeNorm(sub(from, scale(tg, dot(from, tg))), null) ?? perp3(tg)); }
  // (carried once round a closed line, a frame comes home turned, by up to half a side of the tube: it stood open there, and one saw through. The turn is taken back evenly on the way)
  const side = (2 * Math.PI) / sides, turned = closed ? Math.atan2(dot(cross(N[0], N[n]), T[0]), dot(N[0], N[n])) : 0, back = turned - side * Math.round(turned / side);
  G.room(rings * sides, (rings - 1) * sides * 6);
  const base = G.pn();
  const { cs: csTab, sn: snTab } = sectorTable(sides);
  // (`put` takes the numbers at once: one list will do for all its points, and a slider lays a figure's rails anew in each picture)
  const c4 = [col[0], col[1], col[2], 1], u = [0, 0, 0], at = [0, 0, 0];
  for (let i = 0; i < rings; i++) {
    const k = i % n, tg = T[k];
    if (ls) c4[3] = ls[k];
    let nv = N[i], bv = safeNorm(cross(tg, nv), null) ?? perp3(tg);
    if (back) { const a = (-back * i) / n, c = Math.cos(a), s = Math.sin(a), x = nv; nv = [c * x[0] + s * bv[0], c * x[1] + s * bv[1], c * x[2] + s * bv[2]]; bv = [c * bv[0] - s * x[0], c * bv[1] - s * x[1], c * bv[2] - s * x[2]]; }
    const p = pts[k], rk = rs ? rs[k] : r;
    for (let j = 0; j < sides; j++) {
      const cs = csTab[j], sn = snTab[j];
      for (let q = 0; q < 3; q++) { u[q] = nv[q] * cs + bv[q] * sn; at[q] = p[q] + u[q] * rk; }
      G.put(at, u, c4, 0, 3);
    }
  }
  triGrid(G, base, rings, sides, false, true, true);
}

/** Emit a revolved local spike or open fading cusp horn seated at `base` pointing along unit `dir`. */
export function emitLocalSpike(G, base, dir, r0, h, col, cusp = false, openCusp = false) {
  const e1 = perp3(dir), e2 = safeNorm(cross(dir, e1), [0, 0, 1]);
  const sectors = 32, c4 = [col[0], col[1], col[2], 1];
  const { cs: csTab, sn: snTab } = sectorTable(sectors);
  const putRings = (rings, kind) => {
    G.room(rings.length * sectors, (rings.length - 1) * sectors * 6);
    const v0 = G.pn();
    for (const rg of rings) {
      const rc4 = rg.a !== undefined ? [col[0], col[1], col[2], rg.a] : c4;
      for (let j = 0; j < sectors; j++) {
        const cs = csTab[j], sn = snTab[j];
        const u = [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn];
        G.put([base[0] + dir[0] * rg.A + u[0] * rg.B, base[1] + dir[1] * rg.A + u[1] * rg.B, base[2] + dir[2] * rg.A + u[2] * rg.B],
          safeNorm([dir[0] * rg.nA + u[0] * rg.nB, dir[1] * rg.nA + u[1] * rg.nB, dir[2] * rg.nA + u[2] * rg.nB], dir), rc4, rg.t, kind);
      }
    }
    triGrid(G, v0, rings.length, sectors, false, true);
    return v0;
  };
  if (cusp && openCusp) {
    // Sink the foot 0.035 below `base` with a monotonic slope so the horn enters any curved plate dome cleanly without a shelf.
    const atS = (s) => ({ A: h * Math.pow(Math.max(0, s), 1.35) - 0.035 * (1 - s), B: r0 * cuspHalf(s) });
    const ringAt = (s) => {
      const { A, B } = atS(s), ds = 1e-4, p0 = atS(Math.max(0, s - ds)), p1 = atS(Math.min(1, s + ds));
      const dA = p1.A - p0.A, dB = p1.B - p0.B, l = Math.hypot(dA, dB) || 1;
      return { A, B, nA: -dB / l, nB: dA / l, t: cuspTint(s), a: cuspLeft(s) };
    };
    const mSolid = 10, mFaint = 14, solidRings = [], faintRings = [];
    for (let i = 0; i <= mFaint; i++) faintRings.push(ringAt(1 - ((1 - CUSP_FADE) * i) / mFaint));
    for (let i = 0; i <= mSolid; i++) solidRings.push(ringAt(CUSP_FADE * (1 - i / mSolid)));
    const v0 = putRings(solidRings, 7);
    G.sheet(v0, solidRings.length, sectors, false, true);
    G.faint(add(base, scale(dir, 0.7 * h)));
    putRings(faintRings, 7);
    G.faint(null);
    return;
  }
  const m = cusp ? 24 : 14, rings = [];
  if (cusp) {
    const T0 = 0.06, L = Math.log(1 / T0);
    for (let i = 0; i <= m; i++) {
      const s = 1 - i / m, t = Math.exp(-L * s), r = Math.max(1e-4, r0 * t), z = h * Math.pow(s, 1.5);
      const dz = (-1.5 * h * Math.sqrt(s)) / (t * L), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t: Math.min(1, 1 - s) });
    }
  } else {
    for (let i = 0; i <= m; i++) {
      const t = i / m, r = Math.max(i === 0 ? 1e-4 : 0, r0 * t), z = h * Math.pow(1 - t, 1.5);
      const dz = -1.5 * h * Math.sqrt(Math.max(0, 1 - t)), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t });
    }
  }
  putRings(rings, 0);
}

/** The same cross-cap for the Surface mesh and the sheet at the start of Unfold. */
export function crosscapPoint(p, e) {
  const dir = e.dir, fRaw = e.front ? sub(e.front, scale(dir, dot(e.front, dir))) : perp3(dir);
  const e1 = safeNorm(fRaw, perp3(dir)), e2 = safeNorm(cross(dir, e1), perp3(dir));
  const R = p.R, thB = e.thB, H = e.H, kAmp = e.k, rc = e.rc || R * Math.sin(thB);
  return (t, thA, out = [0, 0, 0]) => {
    const tt = Math.min(1, Math.max(0, t));
    // Orient lobes along +-e2 (side-by-side) and the deep cleft along +-e1 (facing FRONT) so the red seam reads clearly
    const prof = crossProfile(thA - Math.PI / 2);
    const phi = t <= 1 ? thB * Math.pow(tt, CROSSCAP_ANGLE_POWER) : thB + (t - 1) * thB;
    const g = t <= 1 ? Math.pow(Math.max(0, 1 - tt * tt), 1.45) : 0;
    const puff = t <= 1 ? Math.sin(Math.PI * tt) * 0.24 * rc * (0.5 + 0.5 * prof) : 0;
    const rad = R * Math.sin(phi) + puff, z = R * Math.cos(phi) + g * (H + kAmp * prof);
    const cs = Math.cos(thA), sn = Math.sin(thA);
    for (let i = 0; i < 3; i++) out[i] = p.c[i] + dir[i] * z + (e1[i] * cs + e2[i] * sn) * rad;
    return out;
  };
}

/**
 * Emit a pinched cross-cap / Roman-cap dome on ball `p` at crosscap end `e`, plus its crisp red/accent
 * self-intersection seam capsule and two Whitney-umbrella pinch beads.
 */
export function emitCrosscap(G, p, e, deco, th, beads, sel, coarseMesh = false) {
  const dir = e.dir, R = p.R, thB = e.thB, H = e.H, kAmp = e.k, rc = e.rc || R * Math.sin(thB);
  const posAt = crosscapPoint(p, e);
  const seamCol = sel ? th.hi : mirrorCol(th), c4 = [seamCol[0], seamCol[1], seamCol[2], 0.95];
  const M = coarseMesh ? 10 : 18, N = coarseMesh ? 24 : 48, TAU2 = 2 * Math.PI;
  const rings = M + 2;
  G.room(rings * N, (rings - 1) * N * 6);
  const base = G.pn();
  const dt = 0.015, dth = 0.025;
  const foot = ballFootScale(coarseMesh), over = ballFootOver(coarseMesh);
  for (let i = 0; i < rings; i++) {
    const t = i <= M ? i / M : 1 + over / Math.max(0.05, thB);
    const tn = Math.max(0.03, Math.min(1, t));
    const rScale = 1 + (foot - 1) * smoothstep(0.5, 1, Math.min(1, t));
    for (let j = 0; j < N; j++) {
      const thA = (TAU2 * j) / N, pt = posAt(t, thA);
      if (rScale !== 1) {
        pt[0] = p.c[0] + (pt[0] - p.c[0]) * rScale;
        pt[1] = p.c[1] + (pt[1] - p.c[1]) * rScale;
        pt[2] = p.c[2] + (pt[2] - p.c[2]) * rScale;
      }
      const p1 = posAt(tn + dt, thA), p0 = posAt(Math.max(0.005, tn - dt), thA);
      const q1 = posAt(tn, thA + dth), q0 = posAt(tn, thA - dth);
      const nrm = safeNorm(cross(sub(p1, p0), sub(q1, q0)), dir);
      G.put(pt, nrm, c4, Math.min(1, Math.min(1, t) * 2.0), 1);
    }
  }
  triGrid(G, base, rings, N, false, true);
  G.sheet(base, rings, N, false, true);
  // Crisp red/accent self-intersection seam capsule & pinch-point beads
  const sA = add(p.c, scale(dir, R + H - kAmp)), sB = add(p.c, scale(dir, R + H + kAmp));
  const seamR = Math.max(0.024, 0.056 * rc);
  extrudeCurve(G, [sA, sB], false, seamR, seamCol, 8);
  const beadR = Math.max(0.032, 0.068 * rc);
  beads.push({ c: sA, r: beadR, col: seamCol }, { c: sB, r: beadR, col: seamCol });
}

/**
 * A plate's contour, for its grid. One with open mouths (*∞∞∞, *23∞, *∞, *|*|*) is resampled to smooth, uniform Euclidean
 * arclength so radial grid lines never bunch into dense spoke ridges at narrow ideal mouths while preserving exact corner &
 * mouth endpoints. mouthN: the sheet's own normal (tilt) at the points across a mouth, by their places in the contour.
 */
function plateContour(pl, hasMouths, tilt) {
  const rawContour = pl.contour, rawN = rawContour.length, mouthN = new Map();
  if (pl.round || pl.hemisphere || !hasMouths) return { contour: rawContour, mouthN };
  const contour = [];
  let perim = 0;
  for (let j = 0; j < rawN; j++) {
    const a = rawContour[j], b = rawContour[(j + 1) % rawN];
    perim += Math.hypot(b.u - a.u, b.v - a.v);
  }
  const dsTarget = Math.max(1e-3, perim / 144);
  for (let j = 0; j < rawN; j++) {
    const a = rawContour[j], b = rawContour[(j + 1) % rawN];
    const len = Math.hypot(b.u - a.u, b.v - a.v);
    const isOpenMouth = !a.mirror && a.ideal && b.ideal && a.halfFunnel === undefined;
    // (across the mouth of an open end as many parts as the end has, at the same places: with fewer, the ground showed
    // through between the two, a dark dashed line across every mouth of ∗∞∞∞)
    const steps = isOpenMouth ? END_COLS : Math.max(1, Math.round(len / dsTarget));
    if (isOpenMouth) for (let s = 0; s <= steps; s++) { const x = IN_MOUTH * (1 - (2 * s) / steps); mouthN.set(contour.length + s, tilt(((a.u + b.u) + x * (a.u - b.u)) / 2, ((a.v + b.v) + x * (a.v - b.v)) / 2)); }
    contour.push(a);
    for (let s = 1; s < steps; s++) {
      const tb = s / steps;
      contour.push({
        u: a.u + (b.u - a.u) * tb,
        v: a.v + (b.v - a.v) * tb,
        mirror: isOpenMouth ? false : !!a.mirror,
        ideal: isOpenMouth,
        halfFunnel: a.halfFunnel,
      });
    }
  }
  const N = contour.length;
  if (mouthN.has(N)) mouthN.set(0, mouthN.get(N));
  return { contour, mouthN };
}

/**
 * How high a plate stands over (u, v), a share r of the way from its middle out to its contour: its `sheet` or its dome, and the cone point at its middle if it has one; and how far down that one's
 * thorn it is (1 at the foot, and beyond). (skin-twin.js lays the painted sheet by it.)
 */
export function plateLaw(pl, contour, sheet, centerCone) {
  let maxR2 = 0.25;
  for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
  return (u, v, r) => {
    let tv = 1;
    let h = sheet ? sheet(u, v) : pl.dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2));
    if (centerCone) {
      const d = Math.hypot(u, v);
      if (d < centerCone.r0) {
        const frac = d / Math.max(1e-5, centerCone.r0);
        h += centerCone.h * Math.pow(1 - frac, 1.5);
        tv = frac;
      }
    }
    return { h, tv };
  };
}

/** The plate's dome, with the cone point at its middle if it has one: a grid of rows from the middle out to the contour. */
function emitDome(G, pl, { contour, mouthN }, { toW, sheet, tilt, hasMouths }, centerCone, bodyCol) {
  const N = contour.length;
  // (a piece of the sphere itself, `pl.round`: its rows run along the great circles from its middle to its edge,
  // and each point has the sphere's own normal)
  const ball = pl.round || null;
  const M = ball ? 24 : hasMouths ? 28 : centerCone ? 24 : sheet ? 20 : 14;
  const grid = Array.from({ length: M + 1 }, () => new Array(N));
  const uGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const vGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const hGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const gridT = Array.from({ length: M + 1 }, () => new Array(N));
  const gridN = ball ? Array.from({ length: M + 1 }, () => new Array(N)) : null;
  const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax);
  const evalPlateH = plateLaw(pl, contour, sheet, centerCone);

  for (let i = 0; i <= M; i++) {
    const s = i / M;
    const r = centerCone ? Math.pow(s, 1.35) : s;
    for (let j = 0; j < N; j++) {
      const bj = contour[j];
      let u, v, h, tv = 1;
      if (ball) {
        const q = roundPoint(ball, bj, s);
        u = q.u; v = q.v; h = q.h;
        gridN[i][j] = [-q.n[0], q.n[2], q.n[1]];
      } else if (pl.hemisphere) {
        const thA = thMax * s, rad = Math.sin(thA) / sinMax;
        u = rad * bj.u; v = rad * bj.v;
        h = (Rcap * Math.cos(thA) - zOff) * (pl.dome / Math.max(0.1, Rcap - zOff));
      } else {
        u = r * bj.u; v = r * bj.v;
        const eh = evalPlateH(u, v, r);
        h = eh.h; tv = eh.tv;
      }
      uGrid[i][j] = u; vGrid[i][j] = v; hGrid[i][j] = h;
      gridT[i][j] = tv;
    }
  }
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j < N; j++) {
      grid[i][j] = toW(uGrid[i][j], vGrid[i][j], hGrid[i][j]);
    }
  }
  // (the grid's own normals: a ball knows its own, and a sheet with no mouth in it is asked for its tilt)
  const nAccum = !ball && !(sheet && !hasMouths) ? Array.from({ length: M + 1 }, () => Array.from({ length: N }, () => [0, 0, 0])) : null;
  if (nAccum) {
    const addTriN = (ia, ja, ib, jb, ic, jc) => {
      const c = cross(sub(grid[ib][jb], grid[ia][ja]), sub(grid[ic][jc], grid[ia][ja]));
      nAccum[ia][ja][0] += c[0]; nAccum[ia][ja][1] += c[1]; nAccum[ia][ja][2] += c[2];
      nAccum[ib][jb][0] += c[0]; nAccum[ib][jb][1] += c[1]; nAccum[ib][jb][2] += c[2];
      nAccum[ic][jc][0] += c[0]; nAccum[ic][jc][1] += c[1]; nAccum[ic][jc][2] += c[2];
    };
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const jn = (j + 1) % N;
      addTriN(i, j, i + 1, j, i, jn);
      addTriN(i, jn, i + 1, j, i + 1, jn);
    }
  }
  G.room((M + 1) * N, M * N * 6);
  const base = G.pn();
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j < N; j++) {
      let nrm;
      if (ball) nrm = gridN[i][j];
      else if (sheet && !hasMouths) nrm = tilt(uGrid[i][j], vGrid[i][j]);
      else if (i === 0) {
        if (centerCone) {
          const bj = contour[j], bl = Math.hypot(bj.u, bj.v) || 1;
          const sl = Math.sqrt(Math.max(1, (centerCone.order === Infinity ? 12 : centerCone.order) ** 2 - 1));
          nrm = safeNorm([(bj.u / bl) * sl, 1, -(bj.v / bl) * sl], [0, 1, 0]);
        } else nrm = sheet ? tilt(0, 0) : [0, 1, 0];
      } else nrm = (i === M && mouthN.get(j)) || safeNorm(nAccum[i][j], [0, 1, 0]);
      G.put(grid[i][j], nrm, bodyCol, gridT[i][j], 0);
    }
  }
  triGrid(G, base, M + 1, N, false, true);
  G.sheet(base, M + 1, N, false, true);
}

/** A half-funnel's flared open skirt, and its side mirrors' rails ('*|*|*' etc.). */
function emitSkirt(G, hf, toW, deco, th) {
  const Kbell = 12, Ns = 12, skirt = skirtOf(hf);
  const bellGrid = Array.from({ length: Kbell + 1 }, () => new Array(Ns + 1));
  const railL = [], railR = [];
  for (let k = 0; k <= Kbell; k++) {
    const t = k / Kbell, out = skirt.long * t, half = skirt.at(t);
    const lift = 0.08 * out;
    for (let sIdx = 0; sIdx <= Ns; sIdx++) {
      const s = (2 * sIdx) / Ns - 1;
      const u = hf.R_hf * hf.rHat[0] + out * hf.rHat[0] + s * half * hf.tHat[0];
      const v = hf.R_hf * hf.rHat[1] + out * hf.rHat[1] + s * half * hf.tHat[1];
      const pt = toW(u, v, lift * (1 - s * s));
      bellGrid[k][sIdx] = pt;
      if (sIdx === 0) railL.push(pt);
      if (sIdx === Ns) railR.push(pt);
    }
  }
  emitOpenGrid(G, Kbell + 1, Ns + 1, (k, sIdx) => bellGrid[k][sIdx], bellCol(deco, th, hf.key), () => 0, 1);
  extrudeCurve(G, bellGrid[0], false, 0.7 * CUFF, cuffCol(deco, th, hf.key), 8);
  const side = chosen(deco, hf.key) ? th.hi : mirrorCol(th);
  extrudeCurve(G, railL, false, 0.026, side, 8);
  extrudeCurve(G, railR, false, 0.026, side, 8);
}

/** Bright red mirror boundary rim runs (automatically splits across open ideal tips & half-funnel mouths). endAt(hn): the
 *  points of the open end hn. */
function emitPlateRim(G, pl, toW, endAt, red) {
  const rawContour = pl.contour, rawN = rawContour.length;
  if (rawContour.every((q) => q.mirror)) { emitMirror(G, rawContour.map((q) => toW(q.u, q.v, q.h || 0)), true, red); return; }
  // (a run of mirror: the contour's points from `from` to `to`. Where it ends at a mouth of a corner at infinity it
  // runs on along that side of the open end, thinner and thinner, and fades: open-end.js)
  const hornBefore = new Map((pl.horns || []).map((hn) => [(hn.gap + 1) % rawN, hn]));
  const hornAfter = new Map((pl.horns || []).map((hn) => [hn.gap, hn]));
  const rail = (from, count) => {
    const run = [], before = hornBefore.get(from), after = hornAfter.get((from + count) % rawN);
    if (before) run.push(...railInto(before.rows, endAt(before), -1).reverse());
    for (let k = 0; k <= count; k++) { const q = rawContour[(from + k) % rawN]; run.push([toW(q.u, q.v, 0), RAIL]); }
    if (after) run.push(...railInto(after.rows, endAt(after), 1));
    emitRail(G, run, red);
  };
  // (begun after a gap, so that no run is cut in two where the contour's count starts over)
  let j0 = 0;
  while (j0 < rawN && rawContour[j0].mirror) j0++;
  for (let s = 1; s <= rawN; ) {
    const from = (j0 + s) % rawN;
    if (!rawContour[from].mirror) { s++; continue; }
    let count = 0;
    while (count < rawN && rawContour[(from + count) % rawN].mirror) count++;
    rail(from, count);
    s += count;
  }
}

/**
 * Emit a domed 3D mirror plate piece (piece.shape === 'plate'): exact corners, open ends at infinity, flared half-funnels,
 * bright red mirror boundary rims, interior cone spikes, and live dashed orthogeodesic arc curves.
 */
export function emitPlate(G, p, deco, th, beads) {
  const pl = p.plate;
  if (!pl || !pl.contour || pl.contour.length < 3) return;
  const red = mirrorCol(th);
  const toW = (u, v, h) => [p.c[0] - u, p.c[1] + h, p.c[2] + v];
  // Pure mirror-polygon plates (*642, *237, *238, *333, *442, *632, ...) also use the C-infinity plateSheet dome
  // (n-1220-114650) so sharp polygon corners never induce a C1 ridge along rays from (0, 0) to the vertices.
  const hasMouths = !!((pl.horns && pl.horns.length) || (pl.halfFunnels && pl.halfFunnels.length));
  const useSheet = !pl.round && !pl.hemisphere && (hasMouths || !(pl.interiorCones && pl.interiorCones.length));
  const sheet = useSheet ? plateSheet({ ...pl, horns: pl.horns || [] }) : null;
  // (the sheet's normal at (u, v), from the sheet itself: on the mouths, where the plate's own grid ends and an open end's
  // begins, both have this one)
  const tilt = (u, v, e = 2e-3) => safeNorm([sheet(u + e, v) - sheet(u - e, v), 2 * e, sheet(u, v - e) - sheet(u, v + e)]);
  // Check if there is a single centered interior cone (for 3D Surface openCusps, cusps use open fading horns instead)
  const openCusps = !!(deco && deco.openCusps);
  const centerCone = pl.interiorCones.length === 1 && (!openCusps || !pl.interiorCones[0].cusp) && Math.hypot(pl.interiorCones[0].u, pl.interiorCones[0].v) < 1e-4 ? pl.interiorCones[0] : null;
  const mid = centerCone ? coneCol(deco, th, centerCone) : th.ink;
  emitDome(G, pl, plateContour(pl, hasMouths, tilt), { toW, sheet, tilt, hasMouths }, centerCone, [mid[0], mid[1], mid[2], centerCone ? 1 : 0]);
  // Off-center interior cone spikes
  for (const ic of pl.interiorCones) {
    if (ic === centerCone) continue;
    emitLocalSpike(G, ic.base, ic.dir, ic.r0, ic.h, coneCol(deco, th, ic), !!ic.cusp, openCusps);
  }
  for (const hf of pl.halfFunnels || []) emitSkirt(G, hf, toW, deco, th);
  const endAt = (hn) => (k, x) => { const w = hn.rows[k], u = w.mid[0] + hn.side[0] * w.half * x, v = w.mid[1] + hn.side[1] * w.half * x; return toW(u, v, Math.abs(x) === 1 ? 0 : sheet(u, v)); };
  emitPlateRim(G, pl, toW, endAt, red);
  // The open ends, beyond the mouths: the plate's own sheet, run on (open-end.js)
  for (const hn of pl.horns || []) emitEnd(G, hn.rows, endAt(hn), { rail: red, nrm: (k, x) => (k ? null : tilt(hn.mouth[0] + hn.side[0] * hn.half * IN_MOUTH * x, hn.mouth[1] + hn.side[1] * hn.half * IN_MOUTH * x)) });
  // A bead at every corner one can reach
  emitCornerBeads(p, deco, red, beads);
  // Live dashed orthogeodesic arc curves across the domed plate: the plate's cuts. Not while a guest stands in the
  // Surface's box (deco.guest: the Unfold view, Zip it up): the cuts are the scissors' own, and say nothing of an
  // unfolding. His note of Fri 11 Dec 2026, 23:02, on ∗222222: "there's, two dashed lines in the unfolding view. I
  // don't understand what they are."
  const onSheet = (q) => (sheet && !hasMouths ? p.c[1] + sheet(p.c[0] - q[0], q[2] - p.c[2]) : q[1]);
  for (const arc of deco.guest ? [] : pl.arcs || []) {
    const col = chosen(deco, arc.key) ? th.hi : (th.cut || th.ink), pts = arc.pts || [];
    for (let k = 0; k + 1 < pts.length; k += 2) {
      const a = add(p.c, pts[k]), b = add(p.c, pts[k + 1]), ay = onSheet(a), by = onSheet(b);
      for (const side of [0.016, -0.016]) extrudeCurve(G, [[a[0], ay + side, a[2]], [b[0], by + side, b[2]]], false, 0.016, col, 6);
    }
  }
}

/**
 * The mirror round the edge of a tube or a band: closed, or from one corner at infinity round to the next (out of the one's
 * end, along the rim, into the other's), and those ends. ends: each { x (its middle along the rim), wide (half its mouth
 * there), rows, at, nrm }. The rim: turn round, a column of the sheet at each of cols, its point at(x); way: the side of
 * an end from which one goes on; sheet: as emitEnd has it.
 */
function emitRim(G, ends, { turn, cols, at, way = 1, sheet = null }, red) {
  if (!ends.length) emitMirror(G, cols.map((x) => at(x)), true, red);
  ends.forEach((a, n) => {
    const b = ends[(n + 1) % ends.length], from = a.x + a.wide, till = b.x - b.wide + (n + 1 === ends.length ? turn : 0), run = railInto(a.rows, a.at, way).reverse();
    const between = cols.flatMap((x) => [x - turn, x, x + turn]).filter((x) => x > from + 1e-6 && x < till - 1e-6).sort((x, y) => x - y);
    for (const x of [from, ...between, till]) run.push([at(x), RAIL]);
    run.push(...railInto(b.rows, b.at, -way));
    emitRail(G, run, red);
  });
  for (const a of ends) emitEnd(G, a.rows, a.at, { rail: red, sheet, nrm: a.nrm });
}

/** An open funnel's bell, up from the tube's waist (f.way 1) or down (-1), with its rings' own normals (figure-sizes.js, bellOf).
 *  Its rings go from the lower to the higher, so that its outside is its front. */
function emitBell(G, tb, { put: off, turn }, f, phis, c4) {
  const rows = f.way > 0 ? tb.bell.rings : tb.bell.rings.slice().reverse(), NU = phis.length, NV = rows.length, w = tb.waistR;
  G.room(NU * NV, NU * (NV - 1) * 6);
  const base = G.pn();
  for (const ph of phis) { const cs = Math.cos(ph), sn = Math.sin(ph); for (const q of rows) G.put(off([w * q.B * cs, w * q.B * sn, f.way * w * q.A]), turn([q.nB * cs, q.nB * sn, f.way * q.nA]), c4, 0, 1); }
  triGrid(G, base, NU, NV, true, false);
  G.sheet(base, NU, NV, true, false);
}

/** A tube open both ways: ∞∞'s, which fades out to its two ends, or ff's, with a bell at each. */
function emitHyperboloid(G, p, place, deco, th) {
  const tb = p.tube, { put: off } = place, fc4 = fade4(th);
  if (tb.style === 'cylinder') {
    const NU = 48, NV = 20, { cs, sn } = sectorTable(NU);
    emitSurfaceGrid(G, gridOf(NU, NV, (i, j) => off([tb.waistR * cs[i], tb.waistR * sn[i], tb.halfH * ((2 * j) / (NV - 1) - 1)])), true, () => fc4, (_, j) => 1 - Math.abs((2 * j) / (NV - 1) - 1), 2);
    return;
  }
  // ff: two bells, each in its own funnel's colour, and the one cut where they meet (figure-sizes.js, TUBE_REACH has the note)
  const phis = Array.from({ length: 64 }, (_, i) => (2 * Math.PI * i) / 64);
  for (const f of tb.funnels) emitBell(G, tb, place, f, phis, bellCol(deco, th, f.key));
  extrudeCurve(G, phis.map((ph) => off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), 0])), true, CUFF, cuffCol(deco, th, ...tb.funnels.map((f) => f.key)), 8);
}

/** An annulus: a mirror round each of its two edges, or (f∗) a bell in the place of one. */
function emitAnnulus(G, p, place, deco, th, beads) {
  const tb = p.tube, red = mirrorCol(th), { put: off, turn } = place;
  const NU = 56, NV = 18;
  // Its mirrors go round it level, with a tooth for every corner one can reach and an open end for one at infinity
  // (rim.js): '**' (no corner), '*3*' (on one), '*22*22' (on both), 'f*23' (on the one beside its bell)
  const rims = tubeRims(tb), phis = columnsFor(NU, rims.map((q) => q.rim));
  const wall = (ph, z) => off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), z]);
  const edgeZ = ({ rim, way, foot }, ph) => way * (foot + rim.highAt(ph)), wallN = (ph) => turn([Math.cos(ph), Math.sin(ph), 0]);
  const drawRims = () => {
    for (const q of rims) {
      const { rim, way, foot } = q, ends = [];
      rim.far.forEach((far, i) => {
        if (!far) return;
        const rows = endRows(rim.half[i]);
        const phiAt = (k, x) => rim.mid(i) + (way * x * rows[k].half) / tb.waistR;
        ends.push({ x: rim.mid(i), wide: rim.wide[i], rows, at: (k, x) => wall(phiAt(k, x), way * (foot + rim.high + rows[k].up)), nrm: (k, x) => wallN(phiAt(k, x)) });
      });
      emitRim(G, ends, { turn: 2 * Math.PI, cols: phis, at: (ph) => wall(ph, edgeZ(q, ph)), way }, red);
    }
    emitCornerBeads(p, deco, red, beads);
  };
  const bodyCol = [th.ink[0], th.ink[1], th.ink[2], 0];
  if (tb.style === 'funnel') {
    // Up from its mirror: the bell, in the funnel's colour (f∗). With corners on the mirror (f∗23), a body first, as far
    // as the funnel's cuff
    if (tb.body) {
      emitSurfaceGrid(G, phis.map((ph) => Array.from({ length: 9 }, (_, k) => wall(ph, edgeZ(rims[0], ph) * (1 - k / 8)))), true, () => bodyCol, () => 1, 0, (i) => wallN(phis[i]));
      // (the ring at the cuff hangs a hair low: at home a sliver of its far side stood over the near lip of the bell)
      extrudeCurve(G, phis.map((ph) => wall(ph, -0.6 * CUFF)), true, CUFF, cuffCol(deco, th, tb.funnels[0].key), 8);
    }
    emitBell(G, tb, place, tb.funnels[0], phis, bellCol(deco, th, tb.funnels[0].key));
    drawRims();
    return;
  }
  const pts = phis.map((ph) => { const z1 = edgeZ(rims[0], ph), z0 = edgeZ(rims[1], ph); return Array.from({ length: NV }, (_, j) => wall(ph, z0 + ((z1 - z0) * j) / (NV - 1))); });
  emitSurfaceGrid(G, pts, true, () => bodyCol, () => 1, 0, (i) => wallN(phis[i]));
  drawRims();
  if (rims[1].rim.k > 0) extrudeCurve(G, phis.map((ph) => wall(ph, 0)), true, 0.020, th.ink, 8);
}

/** A Möbius band: a mirror along its one edge (∗×), or fading out to it (∞×), or all of it a funnel (f×). */
function emitBand(G, p, { put: off }, deco, th, beads) {
  const tb = p.tube, red = mirrorCol(th), fCol = fadeCol(th);
  const NU = 96, NV = 16, isMirror = tb.style === 'mirror', P = bandPoint(tb), ptM = (u, s) => off(P(u, s));
  // (its one edge goes round twice, with a tooth for every corner one can reach and an open end for one at infinity)
  const rim = bandRim(tb), edgeS = (u) => 1 + rim.highAt(u / 2) / tb.halfH;
  const us = rim.cols.length ? columnsFor(NU, [{ cols: rim.cols.map((a) => 2 * a) }]).concat(2 * Math.PI) : Array.from({ length: NU + 1 }, (_, i) => (2 * Math.PI * i) / NU);
  const sAt = (u, j) => { const s0 = -edgeS(u + 2 * Math.PI), s1 = edgeS(u); return s0 + ((s1 - s0) * j) / (NV - 1); }, pts = us.map((u) => Array.from({ length: NV }, (_, j) => ptM(u, sAt(u, j))));
  const bandN = (u, s) => safeNorm(cross(sub(P(u + 1e-3, s), P(u - 1e-3, s)), sub(P(u, s + 1e-3), P(u, s - 1e-3))), [0, 1, 0]);
  // (f×: the band is all funnel, and its middle line, which goes round once, is what the funnel's cuff goes round twice)
  const bell = tb.funnels ? bellCol(deco, th, tb.funnels[0].key, 1) : null;
  if (bell) extrudeCurve(G, us.slice(0, -1).map((u) => ptM(u, 0)), true, CUFF, cuffCol(deco, th, tb.funnels[0].key), 8);
  // One-sided Möbius surface uses uniform th.front (kind=3) so there is zero artificial teal/sand seam!
  emitSurfaceGrid(G, pts, false, (_, j) => {
    if (bell) return bell;
    const s = Math.abs((2 * j) / (NV - 1) - 1);
    const rgb = isMirror ? th.front : mix3(th.front, fCol, smoothstep(0.64, 1.0, s) * 0.68);
    return [rgb[0], rgb[1], rgb[2], 1];
  }, () => 1, 3, (i, j) => bandN(us[i], sAt(us[i], j)));
  if (isMirror) {
    // Single red mirror boundary tracing u in [0, 4*pi]
    const ends = [], all = us.slice(0, -1).concat(us.slice(0, -1).map((u) => u + 2 * Math.PI));
    rim.far.forEach((far, i) => {
      if (!far) return;
      const rows = endRows(rim.half[i]), u0 = 2 * rim.mid(i), wide = 2 * rim.wide[i];
      const uAt = (k, x) => u0 + (x * wide * rows[k].half) / rim.half[i], sUp = (k) => 1 + (rim.high + rows[k].up) / tb.halfH;
      ends.push({ x: u0, wide, rows, at: (k, x) => ptM(uAt(k, x), sUp(k)), nrm: (k, x) => bandN(uAt(k, x), sUp(k)) });
    });
    emitRim(G, ends, { turn: 4 * Math.PI, cols: all, at: (u) => ptM(u, edgeS(u)), sheet: th.front }, red);
    emitCornerBeads(p, deco, red, beads);
  }
}

function emitRosette(G, p, { put: off }, deco, th, beads) {
  const tb = p.tube, red = mirrorCol(th), fc4 = fade4(th);
  // A rosette's surface, out to a rim that fades (it runs on for ever): figure.js, buildTubePose. The world's z is
  // up the screen and its y towards the eye.
  const R = tb.reach, eps = 1e-3;
  if (tb.style === 'cone') {
    const NU = 48, NV = 26, NT = 12, sA = tb.sinA, cA = tb.cosA, ap = tb.apex, { cs, sn } = sectorTable(NU);
    const ptC = (i, s) => off([ap[0] + s * sA * cs[i], ap[1] + s * sA * sn[i], ap[2] - s * cA]);
    // (rows from the rim up to the point, so that the outside of the cone is its front. The side, fading to its
    // rim; then the point's own part, in the feature's colour at the very point.)
    const cone = (tb.cones || [])[0], s1 = cone ? cone.h / Math.max(1e-6, cA) : 0.3 * R;
    emitSurfaceGrid(G, gridOf(NU, NV, (i, j) => ptC(i, R - (R - s1) * (j / (NV - 1)))), true, () => fc4, (_, j) => j / (NV - 1), 2);
    const cc = !cone ? th.ink : chosen(deco, cone.key) ? th.hi : coneCol(deco, th, cone);
    const c4 = [cc[0], cc[1], cc[2], 1];
    emitSurfaceGrid(G, gridOf(NU, NT, (i, j) => ptC(i, s1 - (s1 - eps) * (j / (NT - 1)))), true, () => c4, (_, j) => 1 - j / (NT - 1), 0);
    return;
  }
  if (tb.style === 'wedge') {
    // (flat, facing the eye: the corner below, a mirror up either side, pi / n between them)
    const w = Math.PI / tb.n, NU = Math.max(4, 2 * Math.ceil(24 / tb.n)), NV = 22, ap = tb.apex;
    const ptW = (a, rho) => off([ap[0] - rho * Math.sin(a), ap[1], ap[2] + rho * Math.cos(a)]);
    emitSurfaceGrid(G, gridOf(NU + 1, NV, (i, j) => ptW(-w / 2 + (w * i) / NU, eps + (R - eps) * (j / (NV - 1)))), false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
    emitMirror(G, [ptW(-w / 2, 0), ptW(-w / 2, R)], false, red);
    emitMirror(G, [ptW(w / 2, 0), ptW(w / 2, R)], false, red);
    emitCornerBeads(p, deco, red, beads);
    return;
  }
  // (the plane: a disc that faces the eye. With one mirror: the half of it beside the mirror, which stands upright)
  const half = tb.style === 'half', NU = half ? 28 : 56, NV = 16;
  const ptD = (i, rho) => { const a = half ? -Math.PI / 2 + (Math.PI * i) / NU : (2 * Math.PI * i) / NU; return off([-rho * Math.cos(a), 0, -rho * Math.sin(a)]); };
  emitSurfaceGrid(G, gridOf(half ? NU + 1 : NU, NV, (i, j) => ptD(i, eps + (R - eps) * (j / (NV - 1)))), !half, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
  if (half) emitMirror(G, [off([0, 0, -R]), off([0, 0, R])], false, red);
}

/** ∞∗: a tube with a mirror round its near end, that runs out at the other. */
function emitHalfCylinder(G, p, { put: off }, th) {
  const tb = p.tube, red = mirrorCol(th), fc4 = fade4(th);
  const NU = 48, NV = 20, { cs, sn } = sectorTable(NU);
  const pts = gridOf(NU, NV, (i, j) => off([tb.halfH * (0.85 - 1.85 * (j / (NV - 1))), tb.waistR * sn[i], tb.waistR * cs[i]]));
  emitSurfaceGrid(G, pts, true, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
  emitMirror(G, pts.map((col) => col[0]), true, red);
}

function emitPillow(G, p, { put: off }, deco, th) {
  const tb = p.tube, fc4 = fade4(th);
  // 22∞: a tube pressed shut at its near end (s = 0) that opens into a round one and runs out (s = 1). Its two
  // cone points are the two ends of the seam, and they are drawn as that: the pillow's own corners, each drawn out
  // to a point along its cone's `dir` (figure.js, buildTubePose), the pillow round the corner going with it less
  // and less out to EAR_REACH. His note of Sun 6 Dec 2026, 11:57: "there's some caps, but they're overlapping the
  // pillow, which looks unpleasant": each cone point was a round spike of its own, set on the corner.
  // The grid is closer near the seam (s = (j / (NV - 1))^1.7). It is put down in two parts with the same points
  // and the same normals along the row they share: the near end, where a corner's point is told in its feature's
  // colour as a spike's is (kind 0: t is how far from the point), and the rest, which fades where the tube runs
  // out (kind 2). Along the shared row neither tints.
  const NU = 64, NV = 34, J0 = 14, { cs, sn } = sectorTable(NU);
  const PILLOW_SEAM_AT = tb.seamAt || 0.85, PILLOW_SEAM_HALF = tb.seamHalf || 0.92, EAR_REACH = tb.earReach || 0.36, EAR_TINT = tb.earTint || 0.34;
  const sOf = (j) => Math.pow(j / (NV - 1), 1.7);
  const ears = (tb.cones || []).filter((ic) => ic.corner).map((ic) => ({ c: ic.corner, d: sub(ic.tip, ic.corner), tip: ic.tip, col: coneCol(deco, th, ic) }));
  const loc = gridOf(NU, NV, (i, j) => {
    const s = sOf(j);
    // Plump rounded closed pillow nose on left (s=0) smoothly opening into cylinder on right (s=1)
    const nose = Math.sqrt(Math.max(0, Math.min(1, s * 6)));
    const open = 0.28 * nose + 0.72 * Math.pow(smoothstep(0, 1, s), 0.65);
    const zScale = PILLOW_SEAM_HALF + (1 - PILLOW_SEAM_HALF) * nose;
    const q = [tb.halfH * (PILLOW_SEAM_AT - (1 + PILLOW_SEAM_AT) * s), 0.42 * open * sn[i], tb.waistR * zScale * cs[i]];
    for (const e of ears) {
      const d = Math.hypot(q[0] - e.c[0], q[1] - e.c[1], q[2] - e.c[2]);
      if (d >= EAR_REACH) continue;
      const w = (1 - d / EAR_REACH) * (1 - d / EAR_REACH);
      return [q[0] + w * e.d[0], q[1] + w * e.d[1], q[2] + w * e.d[2]];
    }
    return q;
  });
  const pts = loc.map((col) => col.map(off));
  // (at the two ends of the seam the grid's own two ways are one: there the normal is the way the corner points)
  const endN = (i) => { const e = ears.length === 2 ? ears[i < NU / 4 || i >= (3 * NU) / 4 ? 0 : 1] : null; return e ? safeNorm(e.d, [1, 0, 0]) : [1, 0, 0]; };
  const nrmAt = (i, j) => safeNorm(cross(sub(pts[(i + 1) % NU][j], pts[(i + NU - 1) % NU][j]), sub(pts[i][Math.min(NV - 1, j + 1)], pts[i][Math.max(0, j - 1)])), endN(i));
  const part = (ja, jb, kind, colFn, tFn) => emitSurfaceGrid(G, pts.map((col) => col.slice(ja, jb + 1)), true, (i, j) => colFn(i, ja + j), (i, j) => tFn(i, ja + j), kind, (i, j) => nrmAt(i, ja + j));
  const earOf = (i, j) => { let best = null, bd = Infinity; for (const e of ears) { const q = loc[i][j], d = Math.hypot(q[0] - e.tip[0], q[1] - e.tip[1], q[2] - e.tip[2]); if (d < bd) { bd = d; best = e; } } return best ? { e: best, d: bd } : null; };
  part(0, J0, 0, (i, j) => { const n = earOf(i, j); return n ? [n.e.col[0], n.e.col[1], n.e.col[2], 1] : fc4; }, (i, j) => { const n = earOf(i, j); return n ? Math.min(1, n.d / EAR_TINT) : 1; });
  part(J0, NV - 1, 2, () => fc4, (_, j) => 1 - sOf(j));
}

function emitRibbon(G, p, { put: off }, deco, th, beads) {
  const tb = p.tube, red = mirrorCol(th), fc4 = fade4(th);
  // Curved horizontal ribbon styles: 'parallel' (*∞∞), 'cone-strip' (2*∞), 'corner-strip' (*22∞)
  const NU = 32, NV = 18, u0 = tb.style === 'parallel' ? -tb.halfH : -0.85 * tb.halfH, u1 = tb.halfH;
  const toW = (u, v, h) => off([-u, h, v]);
  // (2∗∞, his note of Sat 5 Dec 2026, 22:54, "check if it's correct". The strip's near end is folded shut about
  // the cone point, so its two long edges are one mirror, which runs round that end and has no corner. It was drawn
  // with a square end, a mirror across the end and along one long edge only. Now the end is round, and the cone
  // point stands at the middle of the round: as far from the mirror as half the strip is wide, as on the surface)
  const round = tb.style === 'cone-strip', NR = 9, uc = u0 + tb.waistR, TH0 = 0.12;
  const uOf = (i) => (!round ? u0 + (u1 - u0) * (i / (NU - 1)) : i < NR ? uc - tb.waistR * Math.cos(TH0 + (Math.PI / 2 - TH0) * (i / NR)) : uc + (u1 - uc) * ((i - NR) / (NU - 1 - NR)));
  const wOf = (u) => (round && u < uc ? Math.sqrt(Math.max(0, tb.waistR * tb.waistR - (uc - u) * (uc - u))) : tb.waistR);
  const pts = Array.from({ length: NU }, (_, i) => {
    const u = uOf(i), w = wOf(u);
    return Array.from({ length: NV }, (_, j) => {
      const sv = (2 * j) / (NV - 1) - 1, v = sv * w;
      const h = 0.16 * (w / tb.waistR) * (1 - sv * sv);
      return toW(u, v, h);
    });
  });
  emitSurfaceGrid(G, pts, false, () => fc4, (i) => {
    const su = round ? (uOf(i) - u0) / (u1 - u0) : i / (NU - 1);
    return tb.style === 'parallel' ? 1 - Math.abs(2 * su - 1) : 1 - su;
  }, 2);
  const topEdge = pts.map((col) => col[NV - 1]), botEdge = pts.map((col) => col[0]), leftEdge = pts[0];
  if (tb.style === 'parallel') {
    emitMirror(G, topEdge, false, red);
    emitMirror(G, botEdge, false, red);
  } else if (tb.style === 'corner-strip') {
    emitMirror(G, topEdge, false, red);
    emitMirror(G, leftEdge, false, red);
    emitMirror(G, botEdge, false, red);
    emitCornerBeads(p, deco, red, beads);
  } else {
    // 'cone-strip' (2*∞): one mirror, in along one long edge, round the near end and out along the other; the cone
    // point of order 2 in the round of it; faded where the strip runs out
    emitMirror(G, [...topEdge].reverse().concat([toW(u0, 0, 0)], botEdge), false, red);
    for (const ic of tb.cones || []) emitLocalSpike(G, off(ic.base), ic.dir, ic.r0, ic.h, coneCol(deco, th, ic), false);
  }
}

const TUBES = { hyperboloid: emitHyperboloid, annulus: emitAnnulus, mobius: emitBand, rosette: emitRosette };
/**
 * Emit a parametric 3D tube / annulus / Mobius / frieze strip / rosette piece (piece.shape === 'tube').
 */
export function emitTube(G, p, deco, th, beads) {
  if (!p.tube) return;
  const place = tubePlace(p), { variant, style } = p.tube;
  if (TUBES[variant]) TUBES[variant](G, p, place, deco, th, beads);
  // variant === 'strip' (5 non-cylindrical friezes: ∞*, *∞∞, 22∞, 2*∞, *22∞)
  else if (style === 'half-cylinder') emitHalfCylinder(G, p, place, th);
  else if (style === 'half-pillow') emitPillow(G, p, place, deco, th);
  else emitRibbon(G, p, place, deco, th, beads);
}

/**
 * Pure WebGL-free mesh generator for extended primitives (crosscaps, mirror plates, tubes/strips) —
 * shares exact code with createStage3 and lets unit tests verify finite geometry, unit normals, and indices.
 */
export function buildExtendedMesh(pose, deco = {}, theme = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }) {
  const verts = [], solid = [], faint = [], beads = [], grids = [];
  let idx = solid;
  const G = {
    room() {},
    pn: () => verts.length / 12,
    put(p, n, col, t, kind) { const v = verts.length / 12; verts.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind); return v; },
    tri(a, b, c) { idx.push(a, b, c); },
    faint(at) { idx = at ? faint : solid; },
    sheet(...grid) { grids.push(grid); },
  };
  for (const p of (pose && pose.pieces) || []) {
    if (p.shape === 'plate') { emitPlate(G, p, deco, theme, beads); continue; }
    if (p.shape === 'tube') { emitTube(G, p, deco, theme, beads); continue; }
    for (const e of p.ends || []) {
      if (e.kind === 'cross') emitCrosscap(G, p, e, deco, theme, beads, chosen(deco, e.key));
      if (e.kind === 'crown') emitCrown(G, p, e, deco, theme, beads, chosen(deco, e.key));
    }
    emitCornerBeads(p, deco, theme.ink, beads);
  }
  // (solid: how many of the indices are the figure's own; the rest fade, and are drawn after it)
  return { verts, idx: solid.concat(faint), beads, solid: solid.length, shade: shadeOf(grids, verts) };
}
