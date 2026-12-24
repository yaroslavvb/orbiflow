// unfold-handle-mesh.js — the meshes of the tile of a surface with handles (unfold-handle-cell.js): the one that folds, with
// rows of points down every mouth, and the plain one of its copies. Pure: no DOM, no WebGL.

import { onSheet, apply, toDisc, toKlein, fromKlein, dist, offLine } from './vendor/folding/hyperbolic/h2.js';
import { COLLAR, COLLAR_ROWS, needleRows } from './vendor/folding/hyperbolic/mesh.js';
import { isMouth, alongSide, buildFanMesh, fan } from './unfold-handle-cell.js';

export const RINGS = Object.freeze({ least: 12, most: 24, per: 72, rows: 16 });

/** The numbers of a strip's points beyond a side of the cell: row 0 is the last ring's points on that side, the rows after it are N + 1 points each from `base` on. */
const rowsBeyond = (id, N, side, base) => (r, c) => (r === 0 ? id(N, side, c) : base + (r - 1) * (N + 1) + c);
/** The triangles between a strip's rows; the diagonals turn over at the side's middle. */
function joinRows(add, at, rows, N) {
  for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
    if (c < N / 2) { add(at(r, c), at(r, c + 1), at(r + 1, c)); add(at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)); }
    else { add(at(r, c), at(r, c + 1), at(r + 1, c + 1)); add(at(r, c), at(r + 1, c + 1), at(r + 1, c)); }
  }
}

/** The mesh { count, P, tri, onHinge, fade } with its needles' rows (mesh.js, needleRows), when the cell has a corner at infinity. */
function applyNeedles(W, F, N) {
  const { cell } = W;
  if (!cell.hasIdeal) return F;
  const P = [], rows = [];
  for (let i = 0; i < F.count; i++) P.push([F.P[2 * i], F.P[2 * i + 1]]);
  for (let i = 0; i < F.tri.length; i += 3) rows.push([F.tri[i], F.tri[i + 1], F.tri[i + 2]]);
  needleRows(cell, P, rows, N, 3);
  const count = P.length, tri = [], onHinge = new Uint8Array(count);
  for (const t of rows) {
    const a = P[t[0]], b = P[t[1]], c = P[t[2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) tri.push(t[0], t[1], t[2]);
    else tri.push(t[0], t[2], t[1]);
  }
  onHinge.set(F.onHinge);
  if (cell.ideal[cell.hinge] || cell.ideal[(cell.hinge + 1) % cell.k]) {
    for (let v = 0; v < count; v++) if (!onHinge[v] && Math.abs(apply(W.A, fromKlein(P[v][0], P[v][1]))[0]) < 1e-6) onHinge[v] = 1;
  }
  let fade = null;
  if (F.fade) { fade = new Float32Array(count); fade.set(F.fade); }
  return { count, P: Float64Array.from(P.flat()), tri, onHinge, fade };
}

/** Add COLLAR_ROWS flared collar rows beyond every open funnel side in T, tracking per-vertex fade (0 on T, 1 at rim). */
function addCollars(W, F, N, baseCount) {
  if (!W.funnels.length) return { count: baseCount, fade: null };
  const rows = COLLAR_ROWS, per = N + 1, fade = new Float32Array(baseCount + W.funnels.length * rows * per);
  const { P, id, add } = F;
  W.funnels.forEach((fn, fi) => {
    const at = rowsBeyond(id, N, fn.side, baseCount + fi * rows * per);
    for (let c = 0; c <= N; c++) {
      const v0 = at(0, c), u0 = fromKlein(P[2 * v0], P[2 * v0 + 1]);
      for (let r = 1; r <= rows; r++) {
        const kq = toKlein(offLine(u0, fn.n, -(COLLAR * r) / rows)), v = at(r, c);
        P[2 * v] = kq[0]; P[2 * v + 1] = kq[1];
        fade[v] = r / rows;
      }
    }
    joinRows(add, at, rows, N);
  });
  return { count: fade.length, fade };
}

export function sidePoints(W, s, steps) {
  const { VK, k } = W.cell, a = VK[s], b = VK[(s + 1) % k], out = [];
  for (let m = 0; m <= steps; m++) { const t = alongSide(m / steps); out.push(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))); }
  return out;
}

export function tileMesh(W, rings, steps = 0) {
  const extra = W.funnels.length * COLLAR_ROWS * (rings + 1);
  const F = fan(W, rings, extra, W.cell.hasIdeal), { count, fade } = addCollars(W, F, rings, F.count), onHinge = new Uint8Array(count);
  for (let m = 0; m <= rings; m++) onHinge[F.id(rings, W.cell.hinge, m)] = 1;
  return sheetOf(W, applyNeedles(W, { count, P: F.P, tri: F.tri, onHinge, fade }, rings), rings, steps || Math.max(12, rings));
}

export function geodesicAt(A, B, L, d) {
  const cL = Math.cosh(L), sL = Math.sinh(L), cd = Math.cosh(d), sd = Math.sinh(d);
  return [cd * A[0] + (sd * (B[0] - cL * A[0])) / sL, cd * A[1] + (sd * (B[1] - cL * A[1])) / sL, cd * A[2] + (sd * (B[2] - cL * A[2])) / sL];
}

function onSide(W, s, d) {
  const { verts, k } = W.cell, A = verts[s], B = verts[(s + 1) % k];
  return onSheet(geodesicAt(A, B, dist(A, B), d));
}

/** The point at the share `sig` of the mouth M, from its corner Pin on. */
const alongMouth = (M, sig) => geodesicAt(M.Pin, M.Pout, M.len, sig * M.len);

export function foldMesh(W, rings, rows = RINGS.rows, steps = 0) {
  const { cell, mouths, depth } = W, k = cell.k, N = rings, hinge = cell.hinge, sides = cell.sides;
  const mouthOf = new Map(mouths.map((m) => [m.side, m]));
  const ends = [];
  for (let s = 0; s < k; s++) {
    if (isMouth(sides[s])) { ends.push(null); continue; }
    const sNext = (s + 1) % k;
    const pA = cell.ideal && cell.ideal[s] ? [cell.xi[s][0], cell.xi[s][1]] : toKlein(onSide(W, s, isMouth(sides[(s + k - 1) % k]) ? depth : 0));
    const pB = cell.ideal && cell.ideal[sNext] ? [cell.xi[sNext][0], cell.xi[sNext][1]] : toKlein(onSide(W, s, dist(cell.verts[s], cell.verts[sNext]) - (isMouth(sides[sNext]) ? depth : 0)));
    ends.push([pA, pB]);
  }
  const rim = (i, t) => {
    const M = mouthOf.get(i);
    if (M) return toKlein(offLine(alongMouth(M, M.role === 'a' ? 1 - t : t), M.n, depth));
    const [a, b] = ends[i];
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const kr = Math.tanh(cell.rho), pin = Math.tanh(cell.rho / 2), frac = new Float64Array(N + 1);
  for (let j = 0; j <= N; j++) { const p = pin * (1 - (1 - j / N) ** 1.7); frac[j] = (2 * p) / (1 + p * p) / kr; }
  const per = N + 1, mouthPoints = mouths.length * rows * per, collarPoints = W.funnels.length * COLLAR_ROWS * per;
  const F = buildFanMesh(k, N, frac, rim, mouthPoints + collarPoints), { count: fanCount, P, tri, id, add } = F, nbMouths = fanCount + mouthPoints, nb = nbMouths + collarPoints;
  const onHinge = new Uint8Array(nb);
  for (let m = 0; m <= N; m++) onHinge[id(N, hinge, m)] = 1;
  const prevSide = (hinge + k - 1) % k, nextSide = (hinge + 1) % k;
  mouths.forEach((M, mi) => {
    const at = rowsBeyond(id, N, M.side, fanCount + mi * rows * per);
    for (let c = 0; c <= N; c++) {
      const t = alongSide(c / N), foot = alongMouth(M, M.role === 'a' ? 1 - t : t), hinged = (M.side === prevSide && c === N) || (M.side === nextSide && c === 0);
      for (let r = 1; r <= rows; r++) {
        const v = at(r, c), q = toKlein(offLine(foot, M.n, depth * (1 - r / rows) ** 2));
        P[2 * v] = q[0]; P[2 * v + 1] = q[1];
        if (hinged) onHinge[v] = 1;
      }
    }
    joinRows(add, at, rows, N);
  });
  const { fade } = addCollars(W, F, N, nbMouths);
  return sheetOf(W, applyNeedles(W, { count: nb, P, tri, onHinge, fade }, N), N, steps || Math.max(2 * N, 40));
}
/** A mesh of the cell made the tile's: the cell and its mirror image, one sheet (the hinge's points are both pieces'). twin: the number of each point's mirror image, its own on the hinge. */
function sheetOf(W, F, density, per) {
  const nb = F.count, { cell, D } = W, k = cell.k, hinge = cell.hinge, twin = new Int32Array(nb);
  let n = nb;
  for (let v = 0; v < nb; v++) twin[v] = F.onHinge[v] ? v : n++;
  const X = new Float64Array(3 * n), U = new Float64Array(3 * n), uv = new Float32Array(2 * n), piece = new Uint16Array(n);
  const fade = F.fade ? new Float32Array(n) : null, u = [0, 0, 0], x = [0, 0, 0], d = [0, 0];
  for (let v = 0; v < nb; v++) {
    const w = twin[v];
    fromKlein(F.P[2 * v], F.P[2 * v + 1], u); apply(W.A, u, x);
    if (w === v) x[0] = 0;
    X[3 * v] = x[0]; X[3 * v + 1] = x[1]; X[3 * v + 2] = x[2]; U[3 * v] = u[0]; U[3 * v + 1] = u[1]; U[3 * v + 2] = u[2];
    toDisc(x, d);
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
    if (fade) fade[v] = F.fade[v];
    if (w !== v) {
      X[3 * w] = -x[0]; X[3 * w + 1] = x[1]; X[3 * w + 2] = x[2]; U[3 * w] = u[0]; U[3 * w + 1] = u[1]; U[3 * w + 2] = u[2];
      uv[2 * w] = -d[0]; uv[2 * w + 1] = d[1]; piece[w] = 1;
      if (fade) fade[w] = F.fade[v];
    }
  }
  const nt = F.tri.length, tri = new Uint32Array(2 * nt);
  for (let i = 0; i < nt; i += 3) {
    tri[i] = F.tri[i]; tri[i + 1] = F.tri[i + 1]; tri[i + 2] = F.tri[i + 2];
    tri[nt + i] = twin[F.tri[i]]; tri[nt + i + 1] = twin[F.tri[i + 2]]; tri[nt + i + 2] = twin[F.tri[i + 1]];
  }
  // the outline, edge by edge, each from its first corner to its second
  const boundary = [];
  for (let e = 0; e < D.edges.length; e++) {
    const E = D.edges[e], pts = sidePoints(W, E.side, per), us = [], ps = [];
    if (E.merged) {
      // a mouth beside the hinge, and its mirror image, one straight side: out to the hinge and back on the other piece
      const down = E.side === ((hinge + k - 1) % k);              // (the side that ends where the hinge starts)
      const first = down ? pts : pts.slice().reverse();
      // (down: the cell's corner, the hinge's foot, the mirror's corner; up: the mirror's corner, the hinge's top, the cell's)
      if (down) { for (const p of first) { us.push(p); ps.push(0); } for (let i = first.length - 2; i >= 0; i--) { us.push(first[i]); ps.push(1); } }
      else { for (const p of first) { us.push(p); ps.push(1); } for (let i = first.length - 2; i >= 0; i--) { us.push(first[i]); ps.push(0); } }
    } else if (E.mirrored) { for (let i = pts.length - 1; i >= 0; i--) { us.push(pts[i]); ps.push(1); } }
    else for (const p of pts) { us.push(p); ps.push(0); }
    const bx = new Float64Array(3 * us.length), bu = new Float64Array(3 * us.length);
    us.forEach((u, i) => {
      const x = apply(W.A, u);
      bx[3 * i] = ps[i] ? -x[0] : x[0]; bx[3 * i + 1] = x[1]; bx[3 * i + 2] = x[2]; bu[3 * i] = u[0]; bu[3 * i + 1] = u[1]; bu[3 * i + 2] = u[2];
    });
    boundary.push({ edge: e, kind: E.kind, cls: E.cls, hue: E.hue, X: bx, U: bu, piece: Uint16Array.from(ps) });
  }
  return { n, X, U, uv, piece, twin, tri, boundary, density, ...(fade ? { fade } : {}) };
}
