// tc-group.js — the generators of a surface's group, and the colourings and timings they carry ("Time + Color").
//
// His ask of Thu 10 Dec 2026 (REQUESTS.md has it word for word): a list of the group's generators, and for each an
// offset in colour (a cyclic colouring) or in time (a part of the period), or a permutation of the colours.
//
// An isometry is a 3×3 matrix, row by row, in each of the three geometries:
//   H  a Lorentz matrix on the hyperboloid x² + y² − z² = −1 (hyp.js), in the frame of the fluid's domain, whose own
//      point p0 is (0, 0, 1);
//   E  a motion of the plane [a b x; c d y; 0 0 1];
//   S  an orthogonal matrix on the unit sphere.
// A group element is known by where it carries p0, a point no symmetry keeps, and by whether it turns the surface over.
//
// A colouring is a map φ from the group to the permutations of n colours that respects products; a timing is a map
// to Z/m, the m-th parts of the period. Both are given on the generators and are right exactly when every relation
// between the generators holds for the values: for a map into Z/n those are linear equations (the relation lattice),
// for permutations they are checked on a ball of the Cayley graph, where every relation shows as a closed walk.
//
// A timing may also turn time round (his ask of Sat 19 Dec 2026: "not only that I have offsets, but I also can do
// negation of time", the space-time groups of Xu and Wu, arXiv:1703.03388). A symmetry's value in time is then a
// motion of the period's circle, t ↦ ±t + τ: the pair (r, τ), r = 1 where time is turned round. Such motions do not
// commute, (r, τ)(r′, τ′) = (r + r′, τ ± τ′), so the offsets no longer add up along a word. But the turnings alone
// do: r is a map into Z/2, held by the relation lattice as any offset is. And once they are given, a word's offset
// is still a sum of its letters' offsets, each with the sign of the turnings before it (twistSums): the relations
// are linear equations again, with those signs in them (relationLattice with `signs`).
// Pure: no DOM, no WebGL.

import { I3, mul as mul3, mulInto, apply as apply3, applyInto, det as det3 } from './hyp.js';
import { solveOffsets } from './tc-offset-solve.js';

// (the 3 x 3 products are hyp.js's, the same sums in the same order: the Time + Color files and the Clocks take them
// from here as mul3 and apply3)
export { I3, mul3, apply3 };
const transpose3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
/** Vectors of three (tc-over.js, tc-copies.js and euclid-chart.js take them too): the dot and cross products, the unit vector. */
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A point of the plane put on the hyperboloid (the model of the hyperbolic plane). */
export const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
const TAU = 2 * Math.PI;

/** The inverse of an isometry of the geometry `kind`. */
export function invIso(kind, M) {
  if (kind === 'H') return [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
  if (kind === 'S') return transpose3(M);
  const a = M[0], b = M[1], x = M[2], c = M[3], d = M[4], y = M[5], k = 1 / (a * d - b * c);
  return [d * k, -b * k, -(d * x - b * y) * k, -c * k, a * k, -(a * y - c * x) * k, 0, 0, 1];
}
/** Whether an isometry turns the surface over. */
export const flipsIso = (kind, M) => (kind === 'E' ? M[0] * M[4] - M[1] * M[3] < 0 : det3(M) < 0);
/** A point of the model, put back on it exactly (tc-kernel.js and tc-copies.js take it). */
export const fixOf = (kind) => (kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1]);
/** How far apart the points a and b of the model are (in the geometry's own measure). */
export const gapOf = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
    : Math.hypot(a[0] - b[0], a[1] - b[1]));
/** How far an isometry carries the point p (in the geometry's own measure). */
export function moveOf(kind, M, p) { return gapOf(kind, apply3(M, p), p); }
/** The numbers a point is told apart by (they change by about the distance the point moves, near and far). */
function coordsOf(kind, w, p0, scale) {
  if (kind === 'H') return [Math.asinh(w[0]), Math.asinh(w[1]), 0];
  if (kind === 'S') return [w[0], w[1], w[2]];
  return [(w[0] - p0[0]) / scale, (w[1] - p0[1]) / scale, 0];
}

/** Points told apart to a tolerance: a grid of cells, each with the list of what fell in it. */
class PointTable {
  constructor(h = 1e-3, tol = 2e-6) { this.h = h; this.tol = tol; this.map = new Map(); this.pts = []; }
  _cell(c) { return Math.round(c / this.h); }
  _key(i, j, k, f) { return (((i + 32768) * 65536 + (j + 32768)) * 65536 + (k + 32768)) * 2 + (f ? 1 : 0); }
  _match(i, j, k, flip, x, y, z) {
    const list = this.map.get(this._key(i, j, k, flip));
    if (!list) return -1;
    const pts = this.pts, tol = this.tol;
    for (let m = 0; m < list.length; m++) {
      const idx = list[m], b = idx * 3;
      if (Math.abs(pts[b] - x) < tol && Math.abs(pts[b + 1] - y) < tol && Math.abs(pts[b + 2] - z) < tol) return idx;
    }
    return -1;
  }
  find3(x, y, z, flip) {
    const ih = 1 / this.h, ax = x * ih, ay = y * ih, az = z * ih;
    const i0 = Math.round(ax), j0 = Math.round(ay), k0 = Math.round(az);
    const dx = ax - i0, dy = ay - j0, dz = az - k0;
    const hx = Math.abs(dx) > 0.5 - 4e-3, hy = Math.abs(dy) > 0.5 - 4e-3, hz = Math.abs(dz) > 0.5 - 4e-3;
    const hit = this._match(i0, j0, k0, flip, x, y, z);
    if (hit >= 0 || (!hx && !hy && !hz)) return hit;
    const i1 = i0 + (dx > 0 ? 1 : -1), j1 = j0 + (dy > 0 ? 1 : -1), k1 = k0 + (dz > 0 ? 1 : -1);
    const ni = hx ? 2 : 1, nj = hy ? 2 : 1, nk = hz ? 2 : 1;
    for (let a = 0; a < ni; a++) for (let b = 0; b < nj; b++) for (let c = 0; c < nk; c++) {
      if (a === 0 && b === 0 && c === 0) continue;
      const idx = this._match(a ? i1 : i0, b ? j1 : j0, c ? k1 : k0, flip, x, y, z);
      if (idx >= 0) return idx;
    }
    return -1;
  }
  add3(x, y, z, flip, idx) {
    const key = this._key(this._cell(x), this._cell(y), this._cell(z), flip), list = this.map.get(key);
    const b = idx * 3;
    this.pts[b] = x; this.pts[b + 1] = y; this.pts[b + 2] = z;
    if (list) list.push(idx); else this.map.set(key, [idx]);
  }
  find(c, flip) { return this.find3(c[0], c[1], c[2], flip); }
  add(c, flip, idx) { this.add3(c[0], c[1], c[2], flip, idx); }
}

/**
 * A ball of the Cayley graph: every element that a word of at most `maxDepth` generators (or their inverses) gives,
 * nearest first, each with the generator it was reached by. `gens` are matrices. `reach`: elements that carry p0
 * farther than this are left out. `want`: matrices to look for; the walk stops as soon as it holds them all.
 *
 * Returns { kind, p0, k, steps: [{ M, g, sgn, flip }…] (the generators and the inverses of those that are not their
 * own), list: [{ M, par, via, depth, flip }…], edge: Int32Array (list.length × steps.length: where each step leads,
 * -1 if out of the ball), find(M) → index or -1, full: whether every element within the depth and reach is held }.
 */
export function cayleyBall(kind, p0, gens, { maxDepth = 6, maxCount = 6000, reach = Infinity, want = null, scale = 1 } = {}) {
  const steps = [];
  gens.forEach((M, g) => {
    const Mi = invIso(kind, M), fl = flipsIso(kind, M);
    steps.push({ M, g, sgn: 1, flip: fl });
    let own = true;
    const P = mul3(M, M);
    for (let i = 0; i < 9; i++) if (Math.abs(P[i] - I3[i]) > 1e-7) { own = false; break; }
    if (!own) steps.push({ M: Mi, g, sgn: -1, flip: fl });
  });
  const table = new PointTable(), list = [{ M: I3.slice(), par: -1, via: -1, depth: 0, flip: false }];
  const p00 = p0[0], p01 = p0[1], p02 = p0[2], invScale = 1 / scale;
  const isH = kind === 'H', isS = kind === 'S', hasReach = reach < Infinity, coshReach = isH && hasReach ? Math.cosh(reach) : Infinity;
  const addCoord = (wx, wy, wz, flip, idx) => {
    if (isH) table.add3(Math.asinh(wx), Math.asinh(wy), 0, flip, idx);
    else if (isS) table.add3(wx, wy, wz, flip, idx);
    else table.add3((wx - p00) * invScale, (wy - p01) * invScale, 0, flip, idx);
  };
  const findCoord = (wx, wy, wz, flip) => (
    isH ? table.find3(Math.asinh(wx), Math.asinh(wy), 0, flip)
      : isS ? table.find3(wx, wy, wz, flip)
        : table.find3((wx - p00) * invScale, (wy - p01) * invScale, 0, flip)
  );
  addCoord(p00, p01, p02, false, 0);
  const tmpM = new Array(9), tmpW = new Array(3);
  const find = (M, flip = flipsIso(kind, M)) => {
    applyInto(tmpW, M, p0);
    return findCoord(tmpW[0], tmpW[1], tmpW[2], flip);
  };
  const ns = steps.length;
  const useTypedEdges = maxCount <= 32768 && ns > 0;
  const edges = useTypedEdges ? new Int32Array(maxCount * ns) : [];
  let edgeLen = 0;
  const pushEdge = useTypedEdges ? (v) => { edges[edgeLen++] = v; } : (v) => { edges.push(v); };
  let full = true, missing = want ? want.length : 0;
  const wantIdx = want ? want.map(() => -1) : null;
  const note = (idx) => {
    if (!want || !missing) return;
    for (let i = 0; i < want.length; i++) {
      if (wantIdx[i] >= 0) continue;
      if (find(want[i]) === idx) { wantIdx[i] = idx; missing--; }
    }
  };
  if (want) note(0);
  let head = 0;
  for (; head < list.length; head++) {
    const el = list[head];
    if (el.depth >= maxDepth || (want && !missing)) break;
    for (let si = 0; si < ns; si++) {
      const s = steps[si];
      mulInto(tmpM, el.M, s.M);
      applyInto(tmpW, tmpM, p0);
      const wx = tmpW[0], wy = tmpW[1], wz = tmpW[2];
      if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)) { pushEdge(-1); continue; }
      if (hasReach) {
        if (isH) { if (wz * p02 - wx * p00 - wy * p01 > coshReach) { pushEdge(-1); continue; } }
        else if (!isS && Math.hypot(wx - p00, wy - p01) > reach) { pushEdge(-1); continue; }
      }
      const flip = el.flip !== s.flip;
      let idx = findCoord(wx, wy, wz, flip);
      if (idx < 0) {
        if (list.length >= maxCount) { full = false; pushEdge(-1); continue; }
        idx = list.length;
        list.push({ M: tmpM.slice(), par: head, via: si, depth: el.depth + 1, flip });
        addCoord(wx, wy, wz, flip, idx);
        note(idx);
      }
      pushEdge(idx);
    }
  }
  // (the elements that were not walked on from: where their steps lead, as far as that is in the ball)
  const expanded = head;
  for (let e = expanded; e < list.length; e++) {
    const el = list[e];
    for (let si = 0; si < ns; si++) {
      const s = steps[si];
      mulInto(tmpM, el.M, s.M);
      applyInto(tmpW, tmpM, p0);
      const wx = tmpW[0], wy = tmpW[1], wz = tmpW[2];
      pushEdge(Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz) ? findCoord(wx, wy, wz, el.flip !== s.flip) : -1);
    }
  }
  const edge = useTypedEdges ? edges.slice(0, edgeLen) : Int32Array.from(edges);
  return { kind, p0, k: gens.length, steps, list, edge, find, full, expanded, wantIdx };
}

/** The word of an element of a ball: the steps from the identity to it, as [generator, +1 or -1] pairs. */
export function wordOf(ball, idx) {
  const out = [];
  for (let e = idx; e > 0; e = ball.list[e].par) { const s = ball.steps[ball.list[e].via]; out.push([s.g, s.sgn]); }
  return out.reverse();
}

/** How many times each generator stands in each element's word, inverses counted off (one row of k numbers per element). */
export function exponentSums(ball) {
  const k = ball.k, n = ball.list.length, out = new Int32Array(n * k);
  for (let e = 1; e < n; e++) {
    const el = ball.list[e], s = ball.steps[el.via];
    for (let i = 0; i < k; i++) out[e * k + i] = out[el.par * k + i];
    out[e * k + s.g] += s.sgn;
  }
  return out;
}

/** Put a vector into a basis of a lattice of integer vectors, kept in echelon form (rows with their first numbers in different places, positive). */
export function latticeAdd(basis, vIn) {
  let v = Array.from(vIn);
  const k = v.length;
  for (let c = 0; c < k; c++) {
    if (!v[c]) continue;
    const ri = basis.findIndex((r) => r.piv === c);
    if (ri < 0) {
      if (v[c] < 0) v = v.map((x) => -x);
      basis.push({ piv: c, v });
      basis.sort((a, b) => a.piv - b.piv);
      return true;
    }
    let b = basis[ri].v;
    while (v[c]) {
      const q = Math.floor(b[c] / v[c]);
      const nb = b.map((x, i) => x - q * v[i]);
      b = v; v = nb;
    }
    if (b[c] < 0) b = b.map((x) => -x);
    basis[ri].v = b;
  }
  return false;
}

/**
 * The lattice of relations of a ball, counted off: every closed walk in the ball gives the vector of how many times
 * it takes each generator. A map of the generators into Z/n by the offsets d respects products exactly when
 * b · d is 0 mod n for every row b (as far as the ball holds the group's relations: relationRows says how it is made
 * to).
 */
export function relationLattice(ball, signs = null) {
  if (signs && signs.some((x) => x < 0)) return twistedLattice(ball, signs);
  const k = ball.k, ns = ball.steps.length, sums = exponentSums(ball), basis = [], seen = new Set(), v = new Array(k);
  for (let e = 0; e < ball.list.length; e++) {
    for (let si = 0; si < ns; si++) {
      const t = ball.edge[e * ns + si];
      if (t < 0) continue;
      const s = ball.steps[si];
      let zero = true;
      for (let i = 0; i < k; i++) { v[i] = sums[e * k + i] + (i === s.g ? s.sgn : 0) - sums[t * k + i]; if (v[i]) zero = false; }
      if (zero) continue;
      const key = v.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      latticeAdd(basis, v);
    }
  }
  return basis.map((r) => r.v);
}

/**
 * How a word's offset in time is made of its letters' offsets, where the generators `signs` (+1, or −1 for one that
 * turns time round) say which way time runs after each letter: the numbers c with  τ(word) = Σ c[i] τ[i].
 * A letter g after a part of the word that turns time round counts −1; an inverse g⁻¹ has the offset −s(g) τ(g).
 * With every sign +1 these are the exponent sums. And `sign`: whether the whole word turns time round (−1).
 */
export function twistSums(word, signs, k) {
  const c = new Array(k).fill(0);
  let sg = 1;
  for (const [g, e] of word) {
    const s = signs && signs[g] < 0 ? -1 : 1;
    if (e > 0) { c[g] += sg; sg *= s; } else { sg *= s; c[g] -= sg; }
  }
  return { c, sign: sg };
}

/**
 * The relations of a ball for offsets in time under turnings `signs` (one per generator: −1 turns time round): every
 * closed walk gives the numbers its offset is made of (twistSums), and offsets τ fit exactly when r · τ is 0 mod m
 * for every row r. The turnings themselves must fit the plain lattice in Z/2: a ball on which they do not gives
 * rows that mean nothing.
 */
function twistedLattice(ball, signs) {
  const k = ball.k, ns = ball.steps.length, n = ball.list.length;
  const C = new Int32Array(n * k), sg = new Int8Array(n);
  sg[0] = 1;
  const sOf = (g) => (signs[g] < 0 ? -1 : 1);
  for (let e = 1; e < n; e++) {
    const el = ball.list[e], st = ball.steps[el.via], p = el.par, s = sOf(st.g);
    for (let i = 0; i < k; i++) C[e * k + i] = C[p * k + i];
    if (st.sgn > 0) { C[e * k + st.g] += sg[p]; sg[e] = sg[p] * s; } else { sg[e] = sg[p] * s; C[e * k + st.g] -= sg[e]; }
  }
  const basis = [], seen = new Set(), v = new Array(k);
  for (let e = 0; e < n; e++) {
    for (let si = 0; si < ns; si++) {
      const t = ball.edge[e * ns + si];
      if (t < 0) continue;
      const st = ball.steps[si], after = sg[e] * sOf(st.g);
      let zero = true;
      for (let i = 0; i < k; i++) { v[i] = C[e * k + i] + (i === st.g ? (st.sgn > 0 ? sg[e] : -after) : 0) - C[t * k + i]; if (v[i]) zero = false; }
      if (zero) continue;
      const key = v.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      latticeAdd(basis, v);
    }
  }
  return basis.map((r) => r.v);
}

const mod = (x, n) => ((x % n) + n) % n;
export const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };

/** Whether the offsets d (one per generator, in Z/n) respect every relation of the lattice. */
export function offsetsFit(rows, d, n) {
  for (const r of rows) {
    let s = 0;
    for (let i = 0; i < r.length; i++) s += r[i] * (d[i] || 0);
    if (mod(s, n)) return false;
  }
  return true;
}

/**
 * The offsets nearest to `d` that fit, with generator `i` given the offset `v`: as few of the others changed as can
 * be (none, then one, then two; then any that fit). Null if generator i cannot have the offset v at all.
 */
export function offsetsWith(rows, d, n, i, v) {
  const k = d.length, base = d.map((x) => mod(x || 0, n));
  base[i] = mod(v, n);
  if (offsetsFit(rows, base, n)) return base;
  const others = []; for (let j = 0; j < k; j++) if (j !== i) others.push(j);
  for (const j of others) for (let x = 0; x < n; x++) {
    if (x === base[j]) continue;
    const t = base.slice(); t[j] = x;
    if (offsetsFit(rows, t, n)) return t;
  }
  for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) {
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
      const t = base.slice(); t[others[a]] = x; t[others[b]] = y;
      if (offsetsFit(rows, t, n)) return t;
    }
  }
  const fit = solveOffsets(rows, base, others, n);
  return fit && offsetsFit(rows, fit, n) ? fit : null;
}

/** The offsets generator i can have in some fitting map into Z/n (a subgroup of Z/n, as a sorted list). */
export function offsetsOpen(rows, k, n, i) {
  const out = [0], zero = new Array(k).fill(0);
  for (let v = 1; v < n; v++) if (offsetsWith(rows, zero, n, i, v)) out.push(v);
  return out;
}

/** Whether some generator can have an offset other than 0 in a fitting map into Z/n: whether the count n has
 *  anything to set at all. */
export function countOpen(rows, k, n) {
  for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, n, i).length > 1) return true;
  return false;
}

/**
 * The relations of offsets in Z/n, made ready to be solved: the rows with n itself for every generator put among
 * them, in echelon form, one row for each generator with its first number at that generator's place. That number
 * divides n, and it is how many offsets the generator can have once those after it are chosen: whatever they are,
 * as long as they fit the rows after it. (The fitting offsets are as many as the product of those numbers, which is
 * all there could be if every choice went on: so none runs into a wall.) Rows of k numbers, by generator.
 */
export function solvedRows(rows, k, n) {
  const basis = [];
  for (const r of rows) latticeAdd(basis, r.map((x) => mod(x, n)));
  for (let i = 0; i < k; i++) latticeAdd(basis, Array.from({ length: k }, (_, j) => (j === i ? n : 0)));
  const out = new Array(k).fill(null);
  for (const r of basis) out[r.piv] = r.v;
  return out;
}

/**
 * The offsets nearest to `d` that fit the rows: as few generators changed as can be (none, one, two, …). `fixed`: a
 * generator whose offset in `d` must stand (−1: none must). Null where a fixed offset cannot stand at all.
 * `most`: beyond this many changes the search takes the first that fits, without counting.
 */
export function offsetsNear(rows, d, n, fixed = -1, most = 4) {
  const k = d.length, want = d.map((x) => mod(x || 0, n));
  if (offsetsFit(rows, want, n)) return want;
  const S = solvedRows(rows, k, n), t = new Array(k).fill(0);
  if (S.some((r) => !r)) return null;
  // (the offsets generator j may have, those after it chosen: one of them, then the others a step n / S[j][j] apart)
  const first = (j) => {
    let rest = 0;
    for (let i = j + 1; i < k; i++) rest += S[j][i] * t[i];
    return mod(-mod(rest, n) / S[j][j], n / S[j][j]);
  };
  // (with at most `left` generators changed, the later ones first)
  const go = (j, left) => {
    if (j < 0) return true;
    const step = n / S[j][j], f = first(j);
    if (mod(want[j] - f, step) === 0) { t[j] = want[j]; if (go(j - 1, left)) return true; }
    if (j === fixed || left <= 0) return false;
    for (let u = 0; u < S[j][j]; u++) {
      const v = f + u * step;
      if (v === want[j]) continue;
      t[j] = v;
      if (go(j - 1, left - 1)) return true;
    }
    return false;
  };
  for (let D = 0; D <= Math.min(k, most); D++) if (go(k - 1, D)) return t.slice();
  if (go(k - 1, k)) return t.slice();
  return null;
}

/**
 * Every way the generators can turn time round: the maps of the group into Z/2, each as k numbers 0 or 1, the one
 * that turns nothing first, then those that turn the fewest generators. At most `most` (a surface of many handles
 * has thousands); `all`: whether that is every one.
 */
export function turningsOf(rows, k, most = 64) {
  // the rows in Z/2, in echelon form: each pivot's generator is then fixed by the free ones
  const A = rows.map((r) => r.map((x) => mod(x, 2))), piv = [];
  let rank = 0;
  for (let c = 0; c < k && rank < A.length; c++) {
    let at = -1;
    for (let i = rank; i < A.length; i++) if (A[i][c]) { at = i; break; }
    if (at < 0) continue;
    [A[rank], A[at]] = [A[at], A[rank]];
    for (let i = 0; i < A.length; i++) if (i !== rank && A[i][c]) for (let j = 0; j < k; j++) A[i][j] ^= A[rank][j];
    piv.push(c);
    rank++;
  }
  const free = [];
  for (let c = 0; c < k; c++) if (!piv.includes(c)) free.push(c);
  const total = free.length < 30 ? 2 ** free.length : Infinity, count = Math.min(total, Math.max(1, most)), list = [];
  for (let b = 0; b < (free.length < 12 ? total : 4096); b++) {
    const v = new Array(k).fill(0);
    free.forEach((c, j) => { v[c] = (b >> j) & 1; });
    piv.forEach((c, i) => { let x = 0; for (const f of free) if (A[i][f] && v[f]) x ^= 1; v[c] = x; });
    list.push(v);
  }
  const weight = (v) => v.reduce((a, x) => a + x, 0);
  list.sort((a, b) => weight(a) - weight(b) || a.join('').localeCompare(b.join('')) * -1);
  return { list: list.slice(0, count), all: total <= count, total };
}

// ---------------------------------------------------------------------------------------------------------------
// permutations of the colours: p[c] is what the colour c becomes

export const permId = (n) => Array.from({ length: n }, (_, i) => i);
/** First q, then p. */
export const permMul = (p, q) => q.map((x) => p[x]);
export function permInv(p) { const out = new Array(p.length); for (let i = 0; i < p.length; i++) out[p[i]] = i; return out; }
export const permIsId = (p) => p.every((x, i) => x === i);
export const permShift = (n, d) => Array.from({ length: n }, (_, i) => mod(i + d, n));
/** A permutation in cycles, colours counted from 1: "(1 2)(3 4 5)", or "e". */
export function permCycles(p) {
  const seen = new Array(p.length).fill(false), out = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i] || p[i] === i) continue;
    const cyc = [];
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; cyc.push(j + 1); }
    out.push('(' + cyc.join(' ') + ')');
  }
  return out.length ? out.join('') : 'e';
}

/**
 * What each element of a ball becomes under the map that sends generator i to the pair { p: a permutation, t: a
 * number of Z/m }, and whether the map respects every relation the ball shows. Returns { ok, values: [{ p, t }…],
 * bad: the first closed walk that fails, as a word, or null }.
 */
export function mapBall(ball, images, m = 1) {
  const n = images.length ? images[0].p.length : 1, id = permId(n);
  const stepVal = ball.steps.map((s) => (s.sgn > 0 ? images[s.g] : valInv(images[s.g], m)));
  const values = new Array(ball.list.length);
  values[0] = { p: id, t: 0 };
  for (let e = 1; e < ball.list.length; e++) {
    const el = ball.list[e], a = values[el.par], b = stepVal[el.via];
    values[e] = valMul(a, b, m);
  }
  const ns = ball.steps.length;
  for (let e = 0; e < ball.list.length; e++) for (let si = 0; si < ns; si++) {
    const t = ball.edge[e * ns + si];
    if (t < 0) continue;
    const a = values[e], b = stepVal[si], c = values[t];
    let same = mod(a.r ? a.t - b.t : a.t + b.t, m) === c.t && (!a.r !== !b.r) === !!c.r;
    for (let i = 0; same && i < n; i++) if (a.p[b.p[i]] !== c.p[i]) same = false;
    if (!same) {
      const w = wordOf(ball, e).concat([[ball.steps[si].g, ball.steps[si].sgn]], wordOf(ball, t).reverse().map(([g, s]) => [g, -s]));
      return { ok: false, values, bad: reduceWord(w, ball) };
    }
  }
  return { ok: true, values, bad: null };
}

/** A word with what cancels taken out, at the ends too (a closed walk may start anywhere). Generators that are their own inverses cancel themselves. */
export function reduceWord(word, ball = null) {
  const own = new Set();
  if (ball) { const cnt = new Map(); for (const s of ball.steps) cnt.set(s.g, (cnt.get(s.g) || 0) + 1); for (const [g, c] of cnt) if (c === 1) own.add(g); }
  const cancels = (a, b) => a[0] === b[0] && (own.has(a[0]) || a[1] === -b[1]);
  const out = [];
  for (const x of word) { if (out.length && cancels(out[out.length - 1], x)) out.pop(); else out.push(own.has(x[0]) ? [x[0], 1] : x); }
  while (out.length > 1 && cancels(out[0], out[out.length - 1])) { out.shift(); out.pop(); }
  return out;
}

/** A word in letters: a, b, c… with ⁻¹ for an inverse, and a repeat written as a power: (a b)³. */
export function wordText(word, names = 'abcdefghijklmnopqrstuvwxyz') {
  if (!word.length) return 'e';
  const letter = ([g, s]) => (typeof names === 'string' ? names[g] : names[g]) + (s < 0 ? '⁻¹' : '');
  const sup = (k) => String(k).split('').map((ch) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+ch]).join('');
  const L = word.length;
  for (let per = 1; per <= L / 2; per++) {
    if (L % per) continue;
    let rep = true;
    for (let i = per; rep && i < L; i++) if (word[i][0] !== word[i - per][0] || word[i][1] !== word[i - per][1]) rep = false;
    if (rep) {
      const base = word.slice(0, per).map(letter).join(' ');
      return (per > 1 ? '(' + base + ')' : base) + sup(L / per);
    }
  }
  return word.map(letter).join(' ');
}

// ---------------------------------------------------------------------------------------------------------------
// what a motion is

/** The smallest n (up to 720) with n·angle a whole turn, or 0. */
function orderOfAngle(a) {
  const x = Math.abs(a) / TAU;
  for (let n = 1; n <= 720; n++) if (Math.abs(x * n - Math.round(x * n)) < 1e-6 * n && Math.round(x * n) >= 1) return n;
  return 0;
}
const nullVec = (M, lam) => {
  // a vector N with (M − lam) N = 0: the cross product of the two rows of M − lam that are farthest from parallel
  const A = [M[0] - lam, M[1], M[2], M[3], M[4] - lam, M[5], M[6], M[7], M[8] - lam];
  const r = [[A[0], A[1], A[2]], [A[3], A[4], A[5]], [A[6], A[7], A[8]]];
  let best = null, bl = -1;
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) { const c = cross3(r[i], r[j]), l = Math.hypot(c[0], c[1], c[2]); if (l > bl) { bl = l; best = c; } }
  return best;
};

/**
 * What a motion is, by its geometry: { type, flip, … }.
 *   'identity'
 *   'turn'    a rotation: `centre` (a point), `angle` (signed, radians, counter-clockwise positive in the frame's own
 *             orientation), `order` (how many make a whole turn; 0 if none does);
 *   'mirror'  a reflection: `axis` (H: the unit normal n of the line { ⟨x, n⟩ = 0 }; E: { at, dir }; S: the unit
 *             normal of the great circle);
 *   'slide'   a translation: `length`, `axis` as for a mirror (the line it slides along), `dir` (E: the vector);
 *   'glide'   a glide reflection: `length`, `axis`;
 *   'limit'   H only, a turn about a point at infinity: `at`, a lightlike vector;
 *   'roto'    S only, a turn with a reflection in the plane across its axis: `centre`, `angle`, `order`.
 */
export function describeIso(kind, M) {
  const flip = flipsIso(kind, M);
  let off = 0;
  for (let i = 0; i < 9; i++) off = Math.max(off, Math.abs(M[i] - I3[i]));
  if (off < 1e-7) return { type: 'identity', flip: false };
  if (kind === 'E') {
    const a = M[0], b = M[1], x = M[2], c = M[3], d = M[4], y = M[5];
    if (!flip) {
      const angle = Math.atan2(c, a);
      if (Math.abs(angle) < 1e-7) return { type: 'slide', flip, length: Math.hypot(x, y), dir: [x, y], axis: { at: [0, 0], dir: unit3([x, y, 0]).slice(0, 2) } };
      // the centre: (1 − A) c = t
      const p = 1 - a, q = -b, r = -c, s = 1 - d, det = p * s - q * r;
      return { type: 'turn', flip, angle, order: orderOfAngle(angle), centre: [(s * x - q * y) / det, (-r * x + p * y) / det, 1] };
    }
    // A = [cos f, sin f; sin f, −cos f]: the line's direction is at the angle f / 2
    const f = Math.atan2(c, a), u = [Math.cos(f / 2), Math.sin(f / 2)], along = x * u[0] + y * u[1];
    const px = x - along * u[0], py = y - along * u[1];
    const axis = { at: [px / 2, py / 2], dir: u };
    return Math.abs(along) < 1e-7 * (1 + Math.hypot(x, y)) ? { type: 'mirror', flip, axis } : { type: 'glide', flip, length: Math.abs(along), axis, dir: [along * u[0], along * u[1]] };
  }
  if (kind === 'S') {
    if (!flip) {
      const ax = unit3(nullVec(M, 1)), u = unit3(Math.abs(ax[0]) < 0.9 ? cross3(ax, [1, 0, 0]) : cross3(ax, [0, 1, 0])), v = cross3(ax, u), Mu = apply3(M, u);
      const angle = Math.atan2(dot3(Mu, v), dot3(Mu, u));
      return { type: 'turn', flip, angle, order: orderOfAngle(angle), centre: ax };
    }
    const tr = M[0] + M[4] + M[8];
    if (Math.abs(tr - 1) < 1e-7) return { type: 'mirror', flip, axis: unit3(nullVec(M, -1)) };
    if (Math.abs(tr + 3) < 1e-7) return { type: 'roto', flip, angle: Math.PI, order: 2, centre: [0, 0, 1], antipodal: true };
    const ax = unit3(nullVec(M, -1)), u = unit3(Math.abs(ax[0]) < 0.9 ? cross3(ax, [1, 0, 0]) : cross3(ax, [0, 1, 0])), v = cross3(ax, u), Mu = apply3(M, u);
    const angle = Math.atan2(dot3(Mu, v), dot3(Mu, u));
    return { type: 'roto', flip, angle, order: orderOfAngle(angle) % 2 ? 2 * orderOfAngle(angle) : orderOfAngle(angle), centre: ax };
  }
  // H: by the trace
  const tr = M[0] + M[4] + M[8], mnorm = (v) => v[0] * v[0] + v[1] * v[1] - v[2] * v[2];
  // (the vector the matrix keeps, or turns over, for the form x² + y² − z²: a null vector of Mᵀ J − lam J is not needed —
  //  M N = lam N is asked for directly)
  if (!flip) {
    if (tr < 3 - 1e-9) {
      let c = nullVec(M, 1);
      const m2 = mnorm(c);
      if (m2 < 0) {
        const k = 1 / Math.sqrt(-m2) * (c[2] < 0 ? -1 : 1);
        c = [c[0] * k, c[1] * k, c[2] * k];
        // the turn's angle, in the frame that has the centre at the origin
        const r = Math.hypot(c[0], c[1]), th = Math.atan2(c[1], c[0]), d = Math.asinh(r);
        const cs = Math.cos(th), sn = Math.sin(th), ch = Math.cosh(d), sh = Math.sinh(d);
        // T carries the centre to the origin: a turn by −th, then a slide by −d along x
        const R = [cs, sn, 0, -sn, cs, 0, 0, 0, 1], Tx = [ch, 0, -sh, 0, 1, 0, -sh, 0, ch], T = mul3(Tx, R);
        const Q = mul3(mul3(T, M), invIso('H', T)), angle = Math.atan2(Q[3], Q[0]);
        return { type: 'turn', flip, angle, order: orderOfAngle(angle), centre: c };
      }
    }
    if (tr > 3 + 1e-7) {
      let n = nullVec(M, 1);
      const m2 = mnorm(n), k = 1 / Math.sqrt(Math.max(1e-300, m2));
      n = [n[0] * k, n[1] * k, n[2] * k];
      return { type: 'slide', flip, length: Math.acosh(Math.max(1, (tr - 1) / 2)), axis: n };
    }
    return { type: 'limit', flip, at: nullVec(M, 1) };
  }
  let n = nullVec(M, -1);
  const m2 = mnorm(n), k = 1 / Math.sqrt(Math.max(1e-300, m2));
  n = [n[0] * k, n[1] * k, n[2] * k];
  if (tr < 1 + 1e-7) return { type: 'mirror', flip, axis: n };
  return { type: 'glide', flip, length: Math.acosh(Math.max(1, (tr + 1) / 2)), axis: n };
}

// ---------------------------------------------------------------------------------------------------------------
// the walls of the piece of surface round p0 (E and S; a hyperbolic surface's are the fluid domain's own)

/**
 * The piece of surface that is nearer to p0 than to any of its copies (its Dirichlet cell), in a chart centred on p0
 * where straight lines are straight: the plane measured from p0 (E); the sphere seen from its middle (S); the
 * hyperbolic plane in Klein's disc, p0 = (0, 0, 1) at its middle (H). There "nearer to p0 than to g p0" is a
 * half-plane, and the cell is what is left of a large square (H: of the disc) when every one is cut off.
 * { poly: its corners in order ([X, Y] each), own: for each corner, the number of the element whose cut the edge
 * that starts there lies on (-1: none, the chart's own edge) }, or null if nothing is left.
 */
export function dirichletCell(kind, p0, els) {
  const planes = [];
  let e1 = null, e2 = null;
  if (kind === 'S') { e1 = unit3(Math.abs(p0[0]) < 0.9 ? cross3(p0, [1, 0, 0]) : cross3(p0, [0, 1, 0])); e2 = cross3(p0, e1); }
  els.forEach((M, i) => {
    const w = apply3(M, p0);
    if (kind === 'S') {
      const c = 1 - dot3(w, p0);
      if (c < 1e-9) return;
      planes.push({ n: [dot3(w, e1), dot3(w, e2)], c, i, d: c });
    } else if (kind === 'H') {
      if (!(w[2] > 1 + 1e-9)) return;
      planes.push({ n: [w[0], w[1]], c: w[2] - 1, i, d: w[2] });
    } else {
      const n = [w[0] - p0[0], w[1] - p0[1]], l2 = n[0] * n[0] + n[1] * n[1];
      if (l2 < 1e-12) return;
      planes.push({ n, c: l2 / 2, i, d: l2 });
    }
  });
  planes.sort((a, b) => a.d - b.d);
  const BIG = 1e3;
  let P, own;
  if (kind === 'H') {
    // (Klein's disc itself, a hair inside its rim)
    P = Array.from({ length: 96 }, (_, k) => [0.99999 * Math.cos((TAU * k) / 96), 0.99999 * Math.sin((TAU * k) / 96)]);
    own = P.map(() => -1);
  } else { P = [[-BIG, -BIG], [BIG, -BIG], [BIG, BIG], [-BIG, BIG]]; own = [-1, -1, -1, -1]; }
  for (const pl of planes) {
    const val = P.map((p) => pl.n[0] * p[0] + pl.n[1] * p[1] - pl.c);
    if (val.every((v) => v <= 1e-11)) continue;
    const NP = [], NO = [], n = P.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = val[i], b = val[j];
      if (a <= 1e-11) { NP.push(P[i]); NO.push(own[i]); }
      if ((a <= 1e-11) !== (b <= 1e-11)) {
        const t = a / (a - b), x = [P[i][0] + t * (P[j][0] - P[i][0]), P[i][1] + t * (P[j][1] - P[i][1])];
        if (a <= 1e-11) { NP.push(x); NO.push(pl.i); }          // leaving the half-plane: the cut starts here
        else { NP.push(x); NO.push(own[i]); }                      // coming back in: the old edge goes on
      }
    }
    if (NP.length < 3) return null;
    P = NP; own = NO;
  }
  return { poly: P, own, e1, e2 };
}

/** The elements across the walls of that piece: their numbers in `els`, in order round the piece. */
export function dirichletFaces(kind, p0, els) {
  const cell = dirichletCell(kind, p0, els);
  if (!cell) return [];
  const P = cell.poly, own = cell.own;
  const out = [], seen = new Set();
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length, o = own[i];
    if (o < 0 || seen.has(o)) continue;
    if (Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) < 1e-9) continue;
    seen.add(o);
    out.push(o);
  }
  return out;
}

/** A point of that chart as a point of the surface's own model (the plane, the sphere, the hyperboloid). */
export function cellPoint(kind, p0, cell, P) {
  if (kind === 'E') return [p0[0] + P[0], p0[1] + P[1], 1];
  if (kind === 'S') { const e1 = cell.e1, e2 = cell.e2; return unit3([p0[0] + P[0] * e1[0] + P[1] * e2[0], p0[1] + P[0] * e1[1] + P[1] * e2[1], p0[2] + P[0] * e1[2] + P[1] * e2[2]]); }
  const k = 1 / Math.sqrt(Math.max(1e-12, 1 - P[0] * P[0] - P[1] * P[1]));
  return [P[0] * k, P[1] * k, k];
}

/**
 * The outline of the piece round p0, as points of the model in order, each edge cut into `per` steps (an edge is
 * straight in the chart, and so the shortest line on the surface). And a small mark inside it that is not its own
 * mirror image (`flag`: three points), to show which way round a copy lies.
 */
export function cellOutline(kind, p0, els, per = 8) {
  const cell = dirichletCell(kind, p0, els);
  if (!cell) return null;
  // (corners that fall together are one; a chart's own far edge, where the piece is not closed, stays as it is)
  const P = cell.poly.filter((q, i, all) => { const r = all[(i + 1) % all.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9; });
  if (P.length < 3) return null;
  const pts = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    for (let k = 0; k < per; k++) { const t = k / per; pts.push(cellPoint(kind, p0, cell, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])); }
  }
  // the mark: from p0 a stroke towards the farthest corner, then a shorter one turned to the left of it
  let far = P[0];
  for (const q of P) if (Math.hypot(q[0], q[1]) > Math.hypot(far[0], far[1])) far = q;
  const cap = kind === 'S' ? 0.6 : kind === 'H' ? 0.7 : Infinity, len = Math.min(cap, 0.42 * Math.hypot(far[0], far[1])), l = Math.hypot(far[0], far[1]) || 1;
  const u = [far[0] / l, far[1] / l], B = [u[0] * len, u[1] * len];
  // (how far a ray from B runs before it leaves the piece: the side stroke stays well inside, on the left where
  // there is room for it, else on the right)
  const room = (d) => {
    let least = Infinity;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], den = d[0] * ey - d[1] * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = ((a[0] - B[0]) * ey - (a[1] - B[1]) * ex) / den, w = ((a[0] - B[0]) * d[1] - (a[1] - B[1]) * d[0]) / den;
      if (t > 0 && w >= -1e-9 && w <= 1 + 1e-9 && t < least) least = t;
    }
    return least;
  };
  const left = [-u[1], u[0]], right = [u[1], -u[0]], rl = room(left), rr = room(right);
  const side = rl >= 0.6 * rr ? left : right, reach = Math.min(0.45 * len, 0.6 * (side === left ? rl : rr));
  const C = [B[0] + reach * side[0], B[1] + reach * side[1]];
  const flag = [[0, 0], B, C].map((q) => cellPoint(kind, p0, cell, q));
  return { pts, flag, corners: P.map((q) => cellPoint(kind, p0, cell, q)) };
}

// ---------------------------------------------------------------------------------------------------------------
// the generators

const TYPE_RANK = { mirror: 0, turn: 1, roto: 2, limit: 3, glide: 4, slide: 5, identity: 9 };

/**
 * The surface's standard generators, from the elements across the walls of the piece of surface round p0 (`faces`:
 * matrices; with each, its inverse is among them or is itself). Mirrors first, then the turns, the greatest order
 * first, then turns about points at infinity, glides, slides, the shortest first; of a turn and its inverse the
 * counter-clockwise one. One that the ones before it already give is left out: so a sphere with three cone points
 * has the turns about two of them, and a torus its two shortest slides.
 *
 * Returns [{ M, what: describeIso(…), move: how far it carries p0 }…].
 */
export function standardGens(kind, p0, faces, { scale = 1, reach = Infinity } = {}) {
  const cands = [], table = new PointTable();
  const coords = (M) => coordsOf(kind, apply3(M, p0), p0, scale);
  faces.forEach((M0) => {
    let M = M0, what = describeIso(kind, M);
    if (what.type === 'identity') return;
    const Mi = invIso(kind, M);
    if ((what.type === 'turn' || what.type === 'roto') && what.angle < 0 && Math.abs(Math.abs(what.angle) - Math.PI) > 1e-7) { M = Mi; what = describeIso(kind, M); }
    if (what.type === 'slide' || what.type === 'glide' || what.type === 'limit') {
      const a = apply3(M, p0), b = apply3(Mi, p0);
      if (b[0] > a[0] + 1e-9 || (Math.abs(b[0] - a[0]) <= 1e-9 && b[1] > a[1])) { M = Mi; what = describeIso(kind, M); }
    }
    const fl = flipsIso(kind, M);
    if (table.find(coords(M), fl) >= 0 || table.find(coords(invIso(kind, M)), fl) >= 0) return;
    table.add(coords(M), fl, cands.length);
    cands.push({ M, what, move: moveOf(kind, M, p0) });
  });
  cands.sort((a, b) => (TYPE_RANK[a.what.type] - TYPE_RANK[b.what.type])
    || ((a.what.type === 'turn' || a.what.type === 'roto') ? (b.what.order || 1e9) - (a.what.order || 1e9) : 0)
    || ((a.what.length || 0) - (b.what.length || 0) > 1e-9 ? 1 : (b.what.length || 0) - (a.what.length || 0) > 1e-9 ? -1 : 0)
    || (a.move - b.move));
  const kept = [];
  let far = 0;
  for (const c of cands) far = Math.max(far, c.move);
  for (const c of cands) {
    if (kept.length) {
      const ball = cayleyBall(kind, p0, kept.map((g) => g.M), { maxDepth: 8, maxCount: 4000, reach: Math.min(reach, 2.5 * far + 1), want: [c.M], scale });
      if (ball.wantIdx[0] >= 0) continue;
    }
    kept.push(c);
  }
  // (and one that the others give, the later ones first: of the two mirrors of 3∗2 the turn carries one onto the
  //  other, so one mirror and the turn are enough)
  for (let i = kept.length - 1; i >= 0 && kept.length > 1; i--) {
    const rest = kept.filter((_, j) => j !== i);
    const ball = cayleyBall(kind, p0, rest.map((g) => g.M), { maxDepth: 8, maxCount: 4000, reach: Math.min(reach, 2.5 * far + 1), want: [kept[i].M], scale });
    if (ball.wantIdx[0] >= 0) kept.splice(i, 1);
  }
  return kept;
}

/**
 * The fewest generators any set can have, as far as the maps into Z/p show: a group with r independent maps onto
 * Z/p (or onto Z) needs r generators. `rows`: the relation lattice of k generators.
 */
export function rankBound(rows, k) {
  let best = 0;
  for (const p of [0, 2, 3, 5, 7]) {
    // the rank of the rows over Z/p (p = 0: over the rationals)
    const A = rows.map((r) => r.map((x) => (p ? mod(x, p) : x)));
    let rank = 0;
    for (let c = 0; c < k && rank < A.length; c++) {
      let piv = -1;
      for (let i = rank; i < A.length; i++) if (A[i][c]) { piv = i; break; }
      if (piv < 0) continue;
      [A[rank], A[piv]] = [A[piv], A[rank]];
      for (let i = 0; i < A.length; i++) {
        if (i === rank || !A[i][c]) continue;
        if (p) {
          let invp = 1; for (let x = 1; x < p; x++) if ((x * A[rank][c]) % p === 1) { invp = x; break; }
          const f = (A[i][c] * invp) % p;
          for (let j = 0; j < k; j++) A[i][j] = mod(A[i][j] - f * A[rank][j], p);
        } else {
          const f = A[i][c] / A[rank][c];
          for (let j = 0; j < k; j++) A[i][j] -= f * A[rank][j];
          A[i][c] = 0;
        }
      }
      rank++;
    }
    best = Math.max(best, k - rank);
  }
  return best;
}

/**
 * Smaller sets of generators: each of the standard ones is a word in them (`back`: those words, one per standard
 * generator; `words`: the set's own members as words in the standard ones). Looked for among the standard generators
 * and their short products (two or three letters), with one generator fewer than the standard set; the first found of
 * each is kept. `gens`: matrices. Returns [{ words: [[ [g, sgn]… ]…], mats: [M…] }…], at most `max` of them.
 *
 * The search is bounded by what it does, not by the clock, so that it finds the same on every machine: at most
 * `budget` sets are tried (the groups that have a smaller set give it within 24), and at most `work` elements are
 * walked over in all (a set that does not give the group may still give a large part of it, and each such try is
 * a long walk: ∗3333 took five seconds before this). `stats`, if given, is told { tries, cands, work, capped }.
 */
export function smallerSets(kind, p0, gens, { scale = 1, reach = Infinity, max = 1, budget = 80, work = 60000, stats = null } = {}) {
  const k = gens.length;
  if (k < 2) return [];
  const inv = gens.map((M) => invIso(kind, M));
  // candidates: the generators, then products of two, then of three (with inverses), told apart up to inverse
  const table = new PointTable(), cands = [];
  const coords = (M) => coordsOf(kind, apply3(M, p0), p0, scale);
  const push = (M, w) => {
    const fl = flipsIso(kind, M), what = describeIso(kind, M);
    if (what.type === 'identity') return;
    if (table.find(coords(M), fl) >= 0 || table.find(coords(invIso(kind, M)), fl) >= 0) return;
    table.add(coords(M), fl, cands.length);
    cands.push({ M, w });
  };
  const letters = [];
  for (let g = 0; g < k; g++) { letters.push({ M: gens[g], l: [g, 1] }); letters.push({ M: inv[g], l: [g, -1] }); }
  for (let g = 0; g < k; g++) push(gens[g], [[g, 1]]);
  for (const a of letters) for (const b of letters) if (a.l[0] !== b.l[0]) push(mul3(a.M, b.M), [a.l, b.l]);
  for (const a of letters) for (const b of letters) for (const c of letters) {
    if (a.l[0] === b.l[0] || b.l[0] === c.l[0] || a.l[0] === c.l[0]) continue;
    push(mul3(mul3(a.M, b.M), c.M), [a.l, b.l, c.l]);
  }
  let far = 0;
  for (const M of gens) far = Math.max(far, moveOf(kind, M, p0));
  // (whether the set gives every generator; if it does, each generator as a word in the set)
  let walked = 0;
  const gives = (set) => {
    const ball = cayleyBall(kind, p0, set.map((c) => c.M), { maxDepth: 12, maxCount: 9000, reach: Math.min(reach, 3 * far + 1), want: gens, scale });
    walked += ball.list.length;
    return ball.wantIdx.every((i) => i >= 0) ? ball.wantIdx.map((i) => wordOf(ball, i)) : null;
  };
  const out = [], size = k - 1, idx = [];
  let tries = 0;
  // sets of `size` candidates, those with the shortest words first: the sum of the indices grows
  const N = cands.length;
  const walk = (start, left, sum, cap) => {
    if (out.length >= max || tries >= budget || walked >= work) return;
    if (!left) {
      if (sum !== cap) return;
      tries++;
      const set = idx.map((i) => cands[i]), back = gives(set);
      if (back) out.push({ words: set.map((c) => c.w), mats: set.map((c) => c.M), back });
      return;
    }
    for (let i = start; i < N && sum + i <= cap; i++) { idx.push(i); walk(i + 1, left - 1, sum + i, cap); idx.pop(); }
  };
  for (let cap = 0; cap < size * N && out.length < max && tries < budget && walked < work; cap++) walk(0, size, 0, cap);
  if (stats) { stats.tries = tries; stats.cands = N; stats.work = walked; stats.capped = out.length < max && (tries >= budget || walked >= work); }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the values of a colouring and a timing: { p, t } and, where the symmetry turns time round, r: 1
//
// A value's part in time is the motion  x ↦ ±x + t  of the period's circle (in m-th parts; the minus where r is 1):
// the copy of that value shows at the time a(x) what the home copy shows at x. The product is first b, then a, as
// for the permutations:  (a b)(x) = a(b(x)),  so its offset is a.t ± b.t and it turns time round when one of the two
// does. A value that turns nothing has no `r` at all, as before there were any: its key and its tables are the same.

export const valKey = (v) => v.p.join('.') + '|' + v.t + (v.r ? 'r' : '');
export const valMul = (a, b, m) => {
  const t = mod(a.r ? a.t - b.t : a.t + b.t, m);
  return !a.r !== !b.r ? { p: permMul(a.p, b.p), t, r: 1 } : { p: permMul(a.p, b.p), t };
};
export const valInv = (a, m) => (a.r ? { p: permInv(a.p), t: a.t, r: 1 } : { p: permInv(a.p), t: mod(-a.t, m) });
export const valIsId = (a) => a.t === 0 && !a.r && permIsId(a.p);
/** Which way time runs in the copies of a value: +1, or −1 where it turns time round. */
export const valDir = (v) => (v && v.r ? -1 : 1);
/**
 * The time (in periods) the home copy shows while a copy of the value v shows the time x (in periods): the value's
 * motion undone, ±(x − t/m).
 */
export const valTime = (v, m, x) => (v && v.r ? -1 : 1) * (x - (m > 0 ? (v ? v.t : 0) / m : 0));

/** Every value the generators' values give by products (the image of the map), the identity first; null if more than `cap`. */
export function imageOf(images, m = 1, cap = 96) {
  const n = images.length ? images[0].p.length : 1, id = { p: permId(n), t: 0 };
  const list = [id], seen = new Map([[valKey(id), 0]]);
  for (let h = 0; h < list.length; h++) {
    for (const g of images) {
      const v = valMul(list[h], g, m), key = valKey(v);
      if (seen.has(key)) continue;
      if (list.length >= cap) return null;
      seen.set(key, list.length);
      list.push(v);
    }
  }
  return { list, index: seen };
}
