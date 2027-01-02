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

import { I3, mul as mul3, apply as apply3, det as det3, flipOf, isBesideH, mdot, unitPt, unitLn } from './hyp.js';
import { dot3, cross3, norm3 as unit3, invIso, mod } from './gl-math.js';
import { solveOffsets } from './tc-offset-solve.js';
import { tsHash } from './tile-set.js';

// (the 3 x 3 products are hyp.js's, the same sums in the same order: the Time + Color files and the Clocks take them
// from here as mul3 and apply3; and the unit vector of three is gl-math.js's norm3)
export { I3, mul3, apply3, dot3, cross3, unit3, invIso, mod };
/** A point of the plane put on the hyperboloid (the model of the hyperbolic plane). */
export const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
/** H: the motion that carries the point c to the origin: a turn by −th, then a slide by −d along x. */
export function toMiddleH(c) {
  const r = Math.hypot(c[0], c[1]), th = Math.atan2(c[1], c[0]), d = Math.asinh(r);
  const cs = Math.cos(th), sn = Math.sin(th), ch = Math.cosh(d), sh = Math.sinh(d);
  return mul3([ch, 0, -sh, 0, 1, 0, -sh, 0, ch], [cs, sn, 0, -sn, cs, 0, 0, 0, 1]);
}
/** A unit vector at right angles to the unit vector n, the same one every time. */
export const squareTo = (n) => unit3(Math.abs(n[0]) < 0.9 ? cross3(n, [1, 0, 0]) : cross3(n, [0, 1, 0]));
const TAU = 2 * Math.PI;

/**
 * What takes long to find is found in steps, by a generator that yields where the page may put a picture between two of
 * them: `on()` makes the next step, and says whether there was one; `get()` is what was found, the steps that are left
 * made at once.
 */
export function inSteps(work) {
  let found;
  const on = () => {
    if (!work) return false;
    const { done, value } = work.next();
    if (done) { found = value; work = null; }
    return true;
  };
  return { on, get() { while (on()); return found; } };
}

/** Whether an isometry turns the surface over. */
export const flipsIso = (kind, M) => (kind === 'E' ? M[0] * M[4] - M[1] * M[3] < 0 : kind === 'H' ? flipOf(M) < 0 : det3(M) < 0);
/** A point of the model, put back on it exactly (tc-kernel.js and tc-copies.js take it). */
export const fixOf = (kind) => (kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1]);
/** How far apart the points a and b of the model are (in the geometry's own measure). */
export const gapOf = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
    : Math.hypot(a[0] - b[0], a[1] - b[1]));
/** How far an isometry carries the point p (in the geometry's own measure). */
export function moveOf(kind, M, p) { return gapOf(kind, apply3(M, p), p); }

const F = new Float64Array(1), W = new Int32Array(F.buffer), ONE = 0x3ff00000, NEAR2 = 4e-12, NEAR_H2 = 1e-6;
const LOST = 1e-15, SURE = 4e-3;   // (what rounding takes of a product of two motions, as a share of both their heights; and how far beside its place one may come out at the most)
const STEP = 250;   // (the motions looked at in one step of a walk, or of what is read off a ball)
/**
 * A number told by a whole one that grows with it, evenly near 0 and by its logarithm far out, as asinh does: a
 * million steps to the octave of 1 + |x|. (The upper half of that number as the machine holds it.)
 */
const stepOf = (x) => { F[0] = 1 + Math.abs(x); return x < 0 ? ONE - 1 - W[1] : W[1] - ONE; };

/**
 * Motions told apart by where they carry p0 and by whether they turn the surface over, numbered as they come; room
 * for `most`. Each is held in a frame where p0 is (0, 0, 1), and on the plane the piece's length is 1: its last
 * column is then the place it carries p0 to, in all three geometries, and one loop walks them all.
 *
 * Two places are one when they agree to two millionths, and on the hyperbolic plane when they are no farther apart than a
 * thousandth, by the way between them: no two copies of a place are so near, and two words for one far motion come out as
 * far apart as that. (Until Tue 29 Dec 2026 two millionths of x and of y were asked there too: on an axis ten units out a
 * millionth, across it a tenth, so that which of two words were one motion was another matter in every browser.) They are
 * looked up by a cell of a thousandth, there a sixteenth, in one flat table of numbers: a walk asks it tens of thousands
 * of times while a hand waits. (Until 23 Dec 2026 a Map of lists, by the two asinh themselves. Those and the Map were most
 * of what a walk cost.)
 */
class Motions {
  constructor(kind, p0, scale, most, tell = null) {
    const [x, y] = p0, u = kind === 'S' ? squareTo(p0) : null;
    this.kind = kind; this.scale = scale; this.most = most; this.ball = kind === 'S'; this.curved = kind === 'H';
    // (a cell is so many steps wide, as a power of two, and a place may be known from the cell beside its own where it is no farther than `edge` steps from it)
    this.wide = this.curved ? 16 : 10; this.edge = this.curved ? 3000 : 6;
    this.into = u ? [...u, ...cross3(p0, u), ...p0] : kind === 'H' ? toMiddleH(p0) : [1 / scale, 0, -x / scale, 0, 1 / scale, -y / scale, 0, 0, 1];
    this.out = kind === 'E' ? [scale, 0, x, 0, scale, y, 0, 0, 1] : invIso(kind, this.into);
    this.M = new Float64Array(9 * most); this.flip = new Uint8Array(most);
    this.par = new Int32Array(most).fill(-1, 0, 1); this.via = new Uint8Array(most);
    // (how to tell a motion again to its last digits, tc-walls.js; how far off the numbers of each may be by now; and how many could not be told)
    this.tell = tell; this.off = tell && new Float64Array(most); this.vain = 0;
    // (a slot holds the number of a motion, `gone` and 1 more; `free`: the slot that `put` takes)
    this.slot = new Int32Array(2 ** Math.ceil(Math.log2(2 * most + 2))); this.n = 0; this.gone = 0; this.free = 0;
  }
  /** A motion in this frame, and whether it turns the surface over. */
  held(M) { return { M: mul3(mul3(this.into, M), this.out), flip: flipsIso(this.kind, M) ? 1 : 0 }; }
  /** The number of a motion as `held` gives it, or -1. */
  has({ M, flip }) { return this.find(M[2], M[5], M[8], flip); }
  add({ M, flip }) { this.M.set(M, 9 * this.n); return this.put(flip); }
  /** The number of the motion that carries p0 to (x, y, z), or -1: then it can be `put` in. */
  find(x, y, z, flip) {
    const { wide, edge } = this, side = (1 << wide) - 1, u = stepOf(x), v = stepOf(y), m = this._in(u >> wide, v >> wide, x, y, z, flip);
    // (hard by the edge of its cell it may be known from the cell beside it)
    return m >= 0 || (((u + edge) & side) >= 2 * edge && ((v + edge) & side) >= 2 * edge) ? m : this._beside(u, v, x, y, z, flip);
  }
  _in(i, j, x, y, z, flip) {
    const { slot, gone, M } = this, mask = slot.length - 1;
    let s = tsHash(i, j, flip) & mask;
    for (let t = slot[s]; t > gone; s = (s + 1) & mask, t = slot[s]) {
      const m = t - gone - 1;
      if (this.flip[m] === flip && this.isOne(M, 9 * m, x, y, z)) return m;
    }
    this.free = s;
    return -1;
  }
  /** Whether the motion that stands at `o` in the list M carries p0 to (x, y, z). */
  isOne(M, o, x, y, z) {
    const dx = M[o + 2] - x, dy = M[o + 5] - y;
    return this.curved ? isBesideH(x, y, dx, dy, NEAR_H2) : dx * dx < NEAR2 * (1 + x * x) && dy * dy < NEAR2 * (1 + y * y) && (!this.ball || M[o + 8] * z > 0 || Math.abs(M[o + 8] - z) < 1e-6);
  }
  _beside(u, v, x, y, z, flip) {
    const { wide, edge, free } = this, i = u >> wide, j = v >> wide, a = ((u + edge) >> wide) - i || ((u - edge) >> wide) - i, b = ((v + edge) >> wide) - j || ((v - edge) >> wide) - j;
    let m = a ? this._in(i + a, j, x, y, z, flip) : -1;
    if (m < 0 && b) m = this._in(i, j + b, x, y, z, flip);
    if (m < 0 && a && b) m = this._in(i + a, j + b, x, y, z, flip);
    this.free = free;
    return m;
  }
  /** The motion that `find` has just not found, written at the end of `M`, is known from now on: its number. */
  put(flip) { this.flip[this.n] = flip; this.slot[this.free] = this.gone + this.n + 1; return this.n++; }

  /**
   * Known are now those, and no others, that a word of at most `maxDepth` of the generators and their inverses gives,
   * nearest first, none that carries p0 farther than `reach`; of each `par`, the one it was come to from, and `via`,
   * by which of the `steps`. The walk ends when it holds every motion of `want`, or meets one it has no room for: then
   * it is not `full`, and nothing more can be come to. Returns the numbers of `want`'s, -1 for one not come to. (In
   * steps: some hundred motions each.)
   */
  *walk(gens, { maxDepth, reach, want = [] }) { this.from(gens, { maxDepth, reach }); return yield* this.on(want); }
  /** Such a walk stands at its beginning. */
  from(gens, { maxDepth, reach = Infinity }) {
    const { kind } = this, steps = this.steps = [];
    gens.forEach((G, g) => {
      const flip = flipsIso(kind, G), back = invIso(kind, G), { M: [, , x, , , y, , , z] } = this.held(G);
      steps.push({ M: G, g, sgn: 1, flip });
      if (!this.isOne(this.held(back).M, 0, x, y, z)) steps.push({ M: back, g, sgn: -1, flip });
    });
    const S = steps.map((s) => this.held(s.M));
    this.L = Float64Array.from(S.flatMap((s) => s.M)); this.fl = Uint8Array.from(S, (s) => s.flip); this.high = Math.max(...S.map((s) => s.M[8]));
    // (none is known any more: the numbers go on from the last ones, so what those left in the table counts as nothing)
    this.gone += this.n; this.n = 0; if (this.gone > 1e9) { this.slot.fill(0); this.gone = 0; }
    this.full = true; this.maxDepth = maxDepth; this.far = kind === 'H' ? Math.cosh(reach) : this.ball ? Infinity : (reach / this.scale) ** 2;
    const one = { M: I3, flip: 0 }; this.has(one); this.add(one);
    this.at = this.depth = 0; this.ring = 1;
  }
  /**
   * The motion `e` is told again where one of the steps from it that stay within the reach could come out beside its place. (Out to a wall ten units off and home again is a product of numbers of ten thousand that comes to one, and after two
   * such ways no digit is left. Most of the far steps leave the reach: with those told for too, the card of a slid `oo∗5∗8495` took half a second)
   */
  sure(e) {
    const { M, L, off, far } = this, o = 9 * e;
    if (this.tell && off[e] * this.high >= SURE) for (let q = 0; q < L.length; q += 9) { const n = L[q + 8]; if (off[e] * n >= SURE && M[o + 6] * L[q + 2] + M[o + 7] * L[q + 5] + M[o + 8] * n <= far + off[e] * n) { this.again(e); return; } }
  }
  /** It is told again: whether it was. (Where some twenty cannot be told the walls are beyond all digits, and no more are asked: a search over two hundred tiles for each of six thousand held the card up for three seconds) */
  again(e) {
    const o = 9 * e, told = this.vain > 20 ? null : this.tell(this.M.subarray(o, o + 9));
    if (told) { this.M.set(told, o); this.off[e] = LOST * told[8]; } else this.vain++;
    return !!told;
  }
  /** The number of what is left of the motion G (as `held` gives it) behind the motion `e`, or -1 where it is none that is known. */
  leftOf(e, { M: G, flip }) {
    const { kind, off, far } = this, left = () => mul3(invIso(kind, this.M.subarray(9 * e, 9 * e + 9)), G);
    let R = left();
    if (this.tell && off[e] * G[8] >= SURE && R[8] <= far + off[e] * G[8] && this.again(e)) R = left();
    return this.find(R[2], R[5], R[8], this.flip[e] ^ flip);
  }
  /** It goes on from where it stands, for the motions of `want`. (What it has come to for others is known: the generators of a surface are asked for one after another, over the same words) */
  *on(want) {
    const { M, flip, par, via, off, most, L, fl, far, maxDepth, curved: H } = this, ns = fl.length, goals = want.map((G) => this.held(G));
    let goal = 0;
    const come = () => { while (goal < goals.length && this.has(goals[goal]) >= 0) goal++; return goal > 0 && goal === goals.length; };
    for (; this.at < this.n && this.full && !come(); this.at++) {
      const e = this.at;
      if (e === this.ring) { this.depth++; this.ring = this.n; }
      if (this.depth >= maxDepth) break;
      if (e % STEP === STEP - 1) yield;
      this.sure(e);
      const o = 9 * e, a = M[o], b = M[o + 1], c = M[o + 2], d = M[o + 3], f = M[o + 4], g = M[o + 5], h = M[o + 6], i = M[o + 7], j = M[o + 8], fe = flip[e];
      for (let s = 0; s < ns; s++) {
        const q = 9 * s, l = L[q + 2], m = L[q + 5], n = L[q + 8], x = a * l + b * m + c * n, y = d * l + f * m + g * n, z = h * l + i * m + j * n, t = 9 * this.n;
        if (!((H ? z : x * x + y * y) <= far)) continue;
        if (this.find(x, y, z, fe ^ fl[s]) >= 0) continue;
        if (this.n >= most) { this.full = false; break; }
        const p = L[q], p1 = L[q + 1], r = L[q + 3], r1 = L[q + 4], u = L[q + 6], u1 = L[q + 7];
        M[t] = a * p + b * r + c * u; M[t + 1] = a * p1 + b * r1 + c * u1; M[t + 2] = x;
        M[t + 3] = d * p + f * r + g * u; M[t + 4] = d * p1 + f * r1 + g * u1; M[t + 5] = y;
        M[t + 6] = h * p + i * r + j * u; M[t + 7] = h * p1 + i * r1 + j * u1; M[t + 8] = z;
        par[this.n] = e; via[this.n] = s;
        if (off) off[this.n] = (off[e] + LOST * j) * n;
        this.put(fe ^ fl[s]);
      }
    }
    yield;
    return goals.map((G) => this.has(G));
  }
}

/** Motions told apart up to their inverses, by where they carry p0 (`most` of them at the most): whether the motion asked about is a new one (it is known from then on). */
function newMotions(kind, p0, scale, most) {
  const known = new Motions(kind, p0, scale, most);
  return (M) => {
    const it = known.held(M);
    if (known.has(known.held(invIso(kind, M))) >= 0 || known.has(it) >= 0) return false;
    known.add(it);
    return true;
  };
}

/**
 * A ball of the Cayley graph: every element that a word of at most `maxDepth` generators (or their inverses) gives,
 * nearest first, each with the generator it was reached by. `gens` are matrices. `reach`: elements that carry p0
 * farther than this are left out. `want`: matrices to look for; the walk stops as soon as it holds them all.
 *
 * Returns { kind, p0, k, steps: [{ M, g, sgn, flip }…] (the generators and the inverses of those that are not their
 * own), list: [{ M, par, via, depth, flip }…], par and via of them all (for wordOf), edge: Int32Array (list.length ×
 * steps.length: where each step leads, -1 if out of the ball), find(M) → index or -1, full: whether every element
 * within the depth and reach is held, wantIdx: the numbers of `want`'s, -1 for one that is not in it }.
 * `words`: only the words are asked for, and no list and no edges are made: there is { …, n (how many), left(M) → (e) → the
 * number of what is left of M behind the element e, or -1 }.
 */
export const cayleyBall = (...asked) => inSteps(cayleyBallBy(...asked)).get();
/** The same in steps. */
export function* cayleyBallBy(kind, p0, gens, { maxDepth = 6, maxCount = 6000, reach = Infinity, want = null, scale = 1, tell = null, words = false } = {}) {
  const known = new Motions(kind, p0, scale, maxCount, tell), got = yield* known.walk(gens, { maxDepth, reach, want: want || [] });
  if (words) return { kind, p0, k: gens.length, steps: known.steps, par: known.par, via: known.via, n: known.n, full: known.full, wantIdx: got, left: (M) => { const G = known.held(M); return (e) => known.leftOf(e, G); } };
  const { n, steps, par, via, full, M: at, flip } = known, ns = steps.length, list = [{ M: I3.slice(), par: -1, via: -1, depth: 0, flip: false }];
  for (let e = 1; e < n; e++) {
    const from = list[par[e]];
    known.sure(e);
    list.push({ M: kind === 'H' ? Array.from(at.subarray(9 * e, 9 * e + 9)) : mul3(from.M, steps[via[e]].M), par: par[e], via: via[e], depth: from.depth + 1, flip: flip[e] === 1 });
  }
  yield;
  const edge = new Int32Array(n * ns), S = steps.map((s) => known.held(s.M));
  for (let e = 0; e < n; e++) {
    if (e % STEP === STEP - 1) yield;
    for (let s = 0; s < ns; s++) {
      const o = 9 * e, [, , x, , , y, , , z] = S[s].M;
      edge[e * ns + s] = known.find(at[o] * x + at[o + 1] * y + at[o + 2] * z, at[o + 3] * x + at[o + 4] * y + at[o + 5] * z, at[o + 6] * x + at[o + 7] * y + at[o + 8] * z, flip[e] ^ S[s].flip);
    }
  }
  const find = (M, fl = flipsIso(kind, M)) => known.has({ ...known.held(M), flip: fl ? 1 : 0 });
  return { kind, p0, k: gens.length, steps, list, par, via, edge, find, full, wantIdx: want && got };
}

/** The word of an element of a ball: the steps from the identity to it, as [generator, +1 or -1] pairs. */
export function wordOf(ball, idx) {
  const out = [];
  for (let e = idx; e > 0; e = ball.par[e]) { const s = ball.steps[ball.via[e]]; out.push([s.g, s.sgn]); }
  return out.reverse();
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

/** Whether a vector is in the lattice of a basis kept in echelon form (latticeAdd). */
export function latticeHas(basis, vIn) {
  const v = Array.from(vIn);
  for (let c = 0; c < v.length; c++) {
    if (!v[c]) continue;
    const row = basis.find((r) => r.piv === c);
    if (!row || v[c] % row.v[c]) return false;
    const q = v[c] / row.v[c];
    for (let i = c; i < v.length; i++) v[i] -= q * row.v[i];
  }
  return true;
}

/**
 * How a word's offset in time is made of its letters' offsets, where the generators `signs` (+1, or −1 for one that
 * turns time round) say which way time runs after each letter: the numbers c with  τ(word) = Σ c[i] τ[i].
 * A letter g after a part of the word that turns time round counts −1; an inverse g⁻¹ has the offset −s(g) τ(g).
 * With every sign +1 (or no `signs`) these are the exponent sums. And `sign`: whether the whole word turns time round (−1).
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
 * The lattice of relations of a ball, counted off: every closed walk in the ball gives the vector of how many times
 * it takes each generator. A map of the generators into Z/n by the offsets d respects products exactly when
 * b · d is 0 mod n for every row b (as far as the ball holds the group's relations: relationRows says how it is made
 * to).
 *
 * `signs` (one per generator: −1 turns time round): the relations for offsets in time under those turnings. Every
 * closed walk then gives the numbers its offset is made of (twistSums), and offsets τ fit exactly when r · τ is 0
 * mod m for every row r. The turnings themselves must fit the plain lattice in Z/2: a ball on which they do not
 * gives rows that mean nothing.
 */
export const relationLattice = (ball, signs) => inSteps(relationLatticeBy(ball, signs)).get();
/** The same in steps. */
export function* relationLatticeBy(ball, signs = null) {
  const k = ball.k, ns = ball.steps.length, n = ball.list.length;
  const C = new Int32Array(n * k), sg = new Int8Array(n), turn = ball.steps.map(({ g }) => (signs && signs[g] < 0 ? -1 : 1));
  sg[0] = 1;
  for (let e = 1; e < n; e++) {
    const el = ball.list[e], st = ball.steps[el.via], p = el.par, s = turn[el.via];
    for (let i = 0; i < k; i++) C[e * k + i] = C[p * k + i];
    if (st.sgn > 0) { C[e * k + st.g] += sg[p]; sg[e] = sg[p] * s; } else { sg[e] = sg[p] * s; C[e * k + st.g] -= sg[e]; }
  }
  const basis = [], seen = new Set(), v = new Array(k);
  for (let e = 0; e < n; e++) {
    if (e % STEP === STEP - 1) yield;
    const way = sg[e];
    for (let si = 0; si < ns; si++) {
      const t = ball.edge[e * ns + si];
      if (t < 0) continue;
      const st = ball.steps[si], own = st.sgn > 0 ? way : -way * turn[si];
      let zero = true;
      for (let i = 0; i < k; i++) { v[i] = C[e * k + i] + (i === st.g ? own : 0) - C[t * k + i]; if (v[i]) zero = false; }
      if (zero) continue;
      const key = v.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      latticeAdd(basis, v);
    }
  }
  return basis.map((r) => r.v);
}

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

/**
 * The offsets generator i can have in some fitting map into Z/n (a subgroup of Z/n, as a sorted list): the multiples of
 * the least of them, which divides n. (Whether one can be had is asked of the relations at once. Until 23 Dec 2026 each
 * was tried, with one and then two of the other generators changed beside it: that took a third of a second for the
 * sevenths of 33333333333333.)
 */
export function offsetsOpen(rows, k, n, i) {
  const d = new Array(k).fill(0), others = [];
  for (let j = 0; j < k; j++) if (j !== i) others.push(j);
  let least = 1;
  for (; least < n; least++) { d[i] = least; if (n % least === 0 && solveOffsets(rows, d, others, n)) break; }
  return Array.from({ length: n / least }, (_, x) => x * least);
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
 * `most`: beyond this many changes the search takes the first that fits, without counting. `own`: how many of them are generators. What stands behind those follows from them
 * (tc-kernel.js, withSlides): it does not count, and stays where it is if that costs no generator more.
 */
export function offsetsNear(rows, d, n, fixed = -1, most = 4, own = d.length) {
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
    const cost = j < own ? 1 : 0;
    if (j === fixed || left < cost) return false;
    for (let u = 0; u < S[j][j]; u++) {
      const v = f + u * step;
      if (v === want[j]) continue;
      t[j] = v;
      if (go(j - 1, left - cost)) return true;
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
    list.push({ v, turned: v.reduce((a, x) => a + x, 0), digits: v.join('') });
  }
  // (digits of 0 and 1 are compared as they are: the first localeCompare of a page reads in the tables of its language,
  //  3 ms of the first press on Time + Color on an M4, until 23 Dec 2026)
  list.sort((a, b) => a.turned - b.turned || (a.digits < b.digits ? 1 : -1));
  return { list: list.slice(0, count).map((l) => l.v), all: total <= count, total };
}

// ---------------------------------------------------------------------------------------------------------------
// permutations of the colours: p[c] is what the colour c becomes

export const permId = (n) => Array.from({ length: n }, (_, i) => i);
/** First q, then p. */
export const permMul = (p, q) => q.map((x) => p[x]);
export function permInv(p) { const out = new Array(p.length); for (let i = 0; i < p.length; i++) out[p[i]] = i; return out; }
export const permIsId = (p) => p.every((x, i) => x === i);
export const permShift = (n, d) => Array.from({ length: n }, (_, i) => mod(i + d, n));
/** The cycles of a permutation, each a list of colours counted from 0; a colour that stays is in none. */
export function permCycleGroups(p) {
  const seen = new Array(p.length).fill(false), out = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i] || p[i] === i) continue;
    const cyc = [];
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; cyc.push(j); }
    out.push(cyc);
  }
  return out;
}
/** A permutation in cycles, colours counted from 1: "(1 2)(3 4 5)", or "e". */
export const permCycles = (p) => permCycleGroups(p).map((cyc) => '(' + cyc.map((j) => j + 1).join(' ') + ')').join('') || 'e';

/**
 * The table of an action, filled in as far as the relations force it: `count` rows, one for each color, and two columns for each generator, where it takes the color and where that comes from (-1: not known yet). `words`: the
 * relations as such columns, the last letter of each first. Whether nothing speaks against the table.
 */
// Walk a relator forward and backward. A single missing arrow is forced.
// Forward and inverse columns make every completed generator a bijection.
export function propagate(table, width, count, words) {
  let altered;
  do {
    altered = false;
    for (const word of words) for (let c = 0; c < count; c++) {
      let i = 0, j = word.length - 1, a = c, b = c;
      while (i <= j && table[a * width + word[i]] >= 0) a = table[a * width + word[i++]];
      while (j >= i && table[b * width + (word[j] ^ 1)] >= 0) b = table[b * width + (word[j--] ^ 1)];
      if (i > j && a !== b) return false;
      if (i === j) {
        table[a * width + word[i]] = b;
        table[b * width + (word[i] ^ 1)] = a;
        altered = true;
      }
    }
  } while (altered);
  return true;
}

/**
 * Permutations of n colors, one for each of k generators, that keep the relations `words` (propagate) and have generator `gen` at p; null where there are none, or none within `most` tries. Where nothing speaks against it a
 * generator does to a color what `near` has it do.
 */
export function permsWith(words, k, n, gen, p, near, most = 1000) {
  const width = 2 * k, put = (table, c, g, to) => { table[c * width + 2 * g] = to; table[to * width + 2 * g + 1] = c; return table; };
  let left = most;
  const fill = (table) => {
    if (--left < 0 || !propagate(table, width, n, words)) return null;
    const at = table.findIndex((to, i) => to < 0 && i % 2 === 0), c = Math.floor(at / width), g = (at % width) / 2;
    if (at < 0) return Array.from({ length: k }, (_, j) => Array.from({ length: n }, (_, i) => table[i * width + 2 * j]));
    for (const to of [near[g][c], ...permId(n).filter((x) => x !== near[g][c])]) {
      const got = table[to * width + 2 * g + 1] < 0 ? fill(put(table.slice(), c, g, to)) : null;
      if (got || left < 0) return got;
    }
    return null;
  };
  return fill(p.reduce((table, to, c) => put(table, c, gen, to), new Int8Array(n * width).fill(-1)));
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
 * Of a motion of the hyperbolic plane that leads far: its trace, the vector that it keeps (or turns over, where it turns the plane over), and whether it turns to the `left`. Its own numbers have no digits left for these: a turn twelve units
 * off was one of no order in one browser and of the 688th part of a round in the next, and a mirror's trace was not 1. But the way that it goes, the way that it comes from and how high it leads are known to their last ones, and say them all:
 * the nearer the first two are to one another's opposite, the less it moves beside its point or its line. (Until Wed 30 Dec 2026 its own numbers were asked)
 */
function farOf(M, flip) {
  const side = flip ? -1 : 1, s = Math.hypot(M[2], M[5]), t = Math.hypot(M[6], M[7]), u = M[2] / s, v = M[5] / s, a = M[6] / t, b = M[7] / t;
  // (what it keeps lies across the sum of the two ways, along their difference: whichever of these is the longer tells the direction)
  const x = u + a, y = v + b, dx = u - a, dy = v - b, sum = x * x + y * y, l = Math.sqrt(sum > 2 ? sum : dx * dx + dy * dy), [p, q] = sum > 2 ? [-y / l, x / l] : [dx / l, dy / l];
  const k = [p, q, ((dx * p + dy * q) * (M[8] + side)) / (2 * s)], n = nullVec(M, side), up = k[0] * n[0] + k[1] * n[1] + k[2] * n[2] < 0 ? -1 : 1;
  return { tr: ((M[8] + side) * sum) / 2 - side, kept: k.map((z) => up * z), left: v * a - u * b >= 0 };
}
/** The angle a motion of the sphere turns by about the axis `ax`. */
function angleAbout(M, ax) {
  const u = squareTo(ax), v = cross3(ax, u), Mu = apply3(M, u);
  return Math.atan2(dot3(Mu, v), dot3(Mu, u));
}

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
      const ax = unit3(nullVec(M, 1)), angle = angleAbout(M, ax);
      return { type: 'turn', flip, angle, order: orderOfAngle(angle), centre: ax };
    }
    const tr = M[0] + M[4] + M[8];
    if (Math.abs(tr - 1) < 1e-7) return { type: 'mirror', flip, axis: unit3(nullVec(M, -1)) };
    if (Math.abs(tr + 3) < 1e-7) return { type: 'roto', flip, angle: Math.PI, order: 2, centre: [0, 0, 1], antipodal: true };
    const ax = unit3(nullVec(M, -1)), angle = angleAbout(M, ax), n = orderOfAngle(angle);
    return { type: 'roto', flip, angle, order: n % 2 ? 2 * n : n, centre: ax };
  }
  // H: by the trace, which is 3 for a turn about a cusp
  // (a far matrix has numbers of 2000, and the sum of three of them may be off by a thousandth. Nothing else comes so near to 3: a
  //  turn by a 99th of a round, the least there is, stands 4e-3 under it, and a slide of 0.05, the shortest that a cut may be, 2.5e-3
  //  over it. Until Fri 25 Dec 2026 a billionth made a plain turn of it, and those stand first in a list: of o∞∞∞ and ∞∞∞∞ after a Cut
  //  the page that made a link had other generators than the one that it opened)
  const far = M[8] > 1e3 ? farOf(M, flip) : null, tr = far ? far.tr : M[0] + M[4] + M[8], CUSP = 2e-3;
  // (the vector the matrix keeps, or turns over, for the form x² + y² − z²: a null vector of Mᵀ J − lam J is not needed —
  //  M N = lam N is asked for directly)
  if (!flip) {
    if (tr < 3 - CUSP) {
      const kept = far ? far.kept : nullVec(M, 1);
      if (mdot(kept, kept) < 0) {
        // the turn's angle, in the frame that has the centre at the origin
        const c = unitPt(kept), T = toMiddleH(c), Q = far || mul3(mul3(T, M), invIso('H', T)), angle = far ? (far.left ? 1 : -1) * Math.acos(Math.max(-1, (tr - 1) / 2)) : Math.atan2(Q[3], Q[0]);
        return { type: 'turn', flip, angle, order: orderOfAngle(angle), centre: c };
      }
    }
    const kept = far ? far.kept : nullVec(M, 1);
    if (tr > 3 + CUSP) return { type: 'slide', flip, length: Math.acosh(Math.max(1, (tr - 1) / 2)), axis: unitLn(kept) };
    return { type: 'limit', flip, at: kept };
  }
  const n = unitLn(far ? far.kept : nullVec(M, -1));
  if (tr < 1 + 1e-7) return { type: 'mirror', flip, axis: n };
  return { type: 'glide', flip, length: Math.acosh(Math.max(1, (tr + 1) / 2)), axis: n };
}

// ---------------------------------------------------------------------------------------------------------------
// the walls of the piece of surface round p0 (E and S; a hyperbolic surface's are the fluid domain's own)

/**
 * The piece of surface that is nearer to p0 than to any of its copies (its Dirichlet cell), in a chart centred on p0
 * where straight lines are straight: the plane measured from p0 (E); the sphere seen from its middle (S); the
 * hyperbolic plane in Klein's disc, p0 = (0, 0, 1) at its middle (H). There "nearer to p0 than to g p0" is a
 * half-plane, and the cell is what is left of a large square (H: of the disc, a hair inside its rim, or of all of it: `whole`) when every one is cut off.
 * { poly: its corners in order ([X, Y] each), own: for each corner, the number of the element whose cut the edge
 * that starts there lies on (-1: none, the chart's own edge) }, or null if nothing is left.
 */
export function dirichletCell(kind, p0, els, whole = false) {
  const planes = [];
  let e1 = null, e2 = null;
  if (kind === 'S') { e1 = squareTo(p0); e2 = cross3(p0, e1); }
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
    // (Klein's disc itself, a hair inside its rim: the middles of the sides of this polygon are 4.1 away. The other one lies about all of the disc)
    const R = whole ? 1 / Math.cos(TAU / 192) : 0.99999;
    P = Array.from({ length: 96 }, (_, k) => [R * Math.cos((TAU * k) / 96), R * Math.sin((TAU * k) / 96)]);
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
 * How far apart two numbers of a piece may be and yet be one. An address says the sides of a surface to five decimals
 * (1.41421 for the square torus's), and in the shape that it opens equal ones have come up to 1.2e-5 apart, over the
 * catalogue and 400 more; the least that are not equal differ by 7e-5. A ball has no sides, and is known to the last digits.
 */
const slackOf = (kind, scale) => (kind === 'S' ? 1e-9 : 3e-5 * scale);
/** The places of the numbers `list` in their order, those that are one (within `slack` of the next) in one place. */
function placesOf(list, slack) {
  const at = new Map();
  let place = 0, last = -Infinity;
  for (const x of [...list].sort((a, b) => a - b)) { if (x - last > slack) place++; at.set(x, place); last = x; }
  return list.map((x) => at.get(x));
}
/**
 * Where the way round p0 begins by which those that go equally far are put in order, radians, and which way it goes. Links
 * were made by the orders of before, and these are chosen to leave them: on every surface of the catalogue, as it opens, the
 * order is the one of before in Chrome, with the two that go `otherWay` (tc-kernel.js). Not so on ∗22, which has the one that
 * the iPad's WebKit had, and Orbiflow Mini; and on `oooo` and `ooooooo`, whose far walls are too inexact for one list. (With a
 * slider moved about one shape in a hundred has another list than before, most of them of oof, ooo and o∞∞∞: there the last
 * digits had the order, and WebKit had another one of its own.)
 */
const ROUND = { E: [4.05, -1], S: [4.25, 1], H: [5.75, -1] };

/**
 * The numbers of each motion of a list in the group with its order forgotten, where a word is no more than how often each letter is in it. What no sum of the others comes to there no word of theirs gives either, and nothing has to
 * be walked over to know it: so are fourteen of the nineteen generators of seven handles, and a walk that finds nothing is the longest there is. `mate`: the place of each one's inverse in the list; `rounds`: the relations, as words
 * of their places (tc-walls.js, groupOf). `of(i)`: those numbers; `rows`: what is nothing among them.
 */
function sumsOf({ mate, rounds }) {
  const at = [], sign = [], rows = [];
  let k = 0;
  mate.forEach((j, i) => { at[i] = j < i ? at[j] : k++; sign[i] = j < i ? -1 : 1; });
  const sum = (word) => { const v = new Array(k).fill(0); for (const i of word) v[at[i]] += sign[i]; return v; };
  mate.forEach((j, i) => { if (j === i) latticeAdd(rows, sum([i, i])); });
  for (const word of rounds) latticeAdd(rows, sum(word));
  // (a relation that has a letter once says it by the others: that letter goes)
  const said = rows.filter((r) => r.v[r.piv] === 1), left = Array.from({ length: k }, (_, c) => c).filter((c) => !said.some((r) => r.piv === c));
  const short = (v) => { for (const r of said) { const q = v[r.piv]; if (q) v = v.map((x, c) => x - q * r.v[c]); } return left.map((c) => v[c]); };
  return { of: (i) => short(sum([i])), rows: rows.filter((r) => !said.includes(r)).map((r) => short(r.v)) };
}

/**
 * The surface's standard generators, from the elements across the walls of the piece of surface round p0 (`faces`:
 * matrices; with each, its inverse is among them or is itself). Mirrors first, then the turns, the greatest order
 * first, then turns about points at infinity, glides, slides, the shortest first; of a turn and its inverse the
 * counter-clockwise one. One that the ones before it already give is left out: so a sphere with three cone points
 * has the turns about two of them, and a torus its two shortest slides.
 *
 * An assignment is said by the places in this list, in a link too, so the list has to be the same in every browser and
 * in the page that the link opens. Those that are equally long and go equally far, as two mirrors of ∗222 do, differ by a
 * last digit there, which is another in each browser. They are one (slackOf), and come in the order in which they stand
 * round p0 (`otherWay`: in the other). (Until Fri 25 Dec 2026 the last digit put them in order: a link to ∗222 with half a
 * period on its first mirror had it on another one on the iPad, and the square torus's own link had its colours turned
 * by a quarter.)
 *
 * `told`: of the hyperbolic plane what is known of `faces` besides (tc-walls.js, wallsTold): the relations between them, how to tell a motion again, and how far off (`within`) one stands last of all, behind those that were in the list
 * before it was found.
 * Returns [{ M, what: describeIso(…), move: how far it carries p0 }…].
 */
export const standardGens = (...asked) => inSteps(standardGensBy(...asked)).get();
/** The same in steps. */
export function* standardGensBy(kind, p0, faces, { scale = 1, reach = Infinity, otherWay = false, told = null } = {}) {
  const cands = [], within = told?.within ?? Infinity, sums = told?.mate ? sumsOf(told) : null, numbers = new Map(), isNew = newMotions(kind, p0, scale, faces.length), slack = slackOf(kind, scale);
  faces.forEach((M0, i) => {
    let M = M0, what = describeIso(kind, M);
    if (what.type === 'identity') return;
    const Mi = invIso(kind, M);
    if ((what.type === 'turn' || what.type === 'roto') && what.angle < 0 && Math.abs(Math.abs(what.angle) - Math.PI) > 1e-7) { M = Mi; what = describeIso(kind, M); }
    if (what.type === 'slide' || what.type === 'glide' || what.type === 'limit') {
      const a = apply3(M, p0), b = apply3(Mi, p0);
      if (b[0] > a[0] + 1e-9 || (Math.abs(b[0] - a[0]) <= 1e-9 && b[1] > a[1])) { M = Mi; what = describeIso(kind, M); }
    }
    if (!isNew(M)) return;
    const c = { M, what, move: moveOf(kind, M, p0) };
    cands.push(c);
    if (sums) numbers.set(c, sums.of(i));
  });
  // (told by their places and not by the differences: with a slack one can be as long as the next, and that as the next but one, and those
  //  two not as long as one another)
  const lengths = placesOf(cands.map((c) => c.what.length || 0), slack), moves = placesOf(cands.map((c) => c.move), slack);
  const [from, way] = ROUND[kind], u = kind === 'S' ? squareTo(p0) : [1, 0, 0], v = kind === 'S' ? cross3(p0, u) : [0, 1, 0];
  const at = new Map(cands.map((c, i) => {
    const q = apply3(c.M, p0), d = kind === 'E' ? [q[0] - p0[0], q[1] - p0[1], 0] : q;
    return [c, { length: lengths[i], move: moves[i], round: mod((otherWay ? -way : way) * (Math.atan2(dot3(d, v), dot3(d, u)) - from), TAU) }];
  }));
  cands.sort((a, b) => (TYPE_RANK[a.what.type] - TYPE_RANK[b.what.type])
    || ((a.what.type === 'turn' || a.what.type === 'roto') ? (b.what.order || 1e9) - (a.what.order || 1e9) : 0)
    || at.get(a).length - at.get(b).length || at.get(a).move - at.get(b).move || at.get(a).round - at.get(b).round);
  let far = 0;
  for (const c of cands) far = Math.max(far, c.move);
  const known = new Motions(kind, p0, scale, 4000, told?.tell), room = { maxDepth: 8, reach: Math.min(reach, 2.5 * far + 1) };
  // (whether the motions of `set` give c: by their sums, where these say that they do not, else by a walk, which goes on where the last one stood if the set is the same)
  let over = null;
  const sumsBy = (set) => { const rows = []; if (sums) for (const v of [...sums.rows, ...set.map((g) => numbers.get(g))]) latticeAdd(rows, v); return rows; };
  const gives = function* (set, rows, c) {
    if (!set.length || (sums && !latticeHas(rows, numbers.get(c)))) return false;
    if (over !== set) { known.from(set.map((g) => g.M), room); over = set; }
    return (yield* known.on([c.M]))[0] >= 0;
  };
  let kept = [], rows = sumsBy(kept);
  for (const c of cands) if (c.move <= within && !(yield* gives(kept, rows, c))) { kept = [...kept, c]; if (sums) latticeAdd(rows, numbers.get(c)); }
  // (and one that the others give, the later ones first: of the two mirrors of 3∗2 the turn carries one onto the
  //  other, so one mirror and the turn are enough)
  for (let i = kept.length - 1; i >= 0 && kept.length > 1; i--) {
    const others = kept.filter((_, j) => j !== i);
    if (yield* gives(others, sumsBy(others), kept[i])) kept = others;
  }
  for (const c of cands) if (c.move > within && !(yield* gives(kept, sumsBy(kept), c))) kept = [...kept, c];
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
export const smallerSets = (...asked) => inSteps(smallerSetsBy(...asked)).get();
/** The same in steps. */
export function* smallerSetsBy(kind, p0, gens, { scale = 1, reach = Infinity, max = 1, budget = 80, work = 60000, stats = null, tell = null } = {}) {
  const k = gens.length;
  if (k < 2) return [];
  const inv = gens.map((M) => invIso(kind, M));
  // candidates: the generators, then products of two, then of three (with inverses), told apart up to inverse
  const cands = [], isNew = newMotions(kind, p0, scale, k + 4 * k * k + 8 * k ** 3);
  const push = (M, w) => { if (describeIso(kind, M).type !== 'identity' && isNew(M)) cands.push({ M, w }); };
  const letters = [];
  for (let g = 0; g < k; g++) { letters.push({ M: gens[g], l: [g, 1] }); letters.push({ M: inv[g], l: [g, -1] }); }
  for (let g = 0; g < k; g++) push(gens[g], [[g, 1]]);
  for (const a of letters) for (const b of letters) if (a.l[0] !== b.l[0]) push(mul3(a.M, b.M), [a.l, b.l]);
  for (const a of letters) {
    yield;
    for (const b of letters) for (const c of letters) {
      if (a.l[0] === b.l[0] || b.l[0] === c.l[0] || a.l[0] === c.l[0]) continue;
      push(mul3(mul3(a.M, b.M), c.M), [a.l, b.l, c.l]);
    }
  }
  let far = 0;
  for (const M of gens) far = Math.max(far, moveOf(kind, M, p0));
  // the sets of k − 1 candidates that are tried, those with the shortest words first: the sum of the indices grows
  const sets = [], size = k - 1, N = cands.length;
  const list = (set, start, left) => {
    if (set.length === size) { if (!left && sets.length < budget) sets.push(set); return; }
    for (let i = start; i < N && i <= left && sets.length < budget; i++) list([...set, i], i + 1, left - i);
  };
  for (let sum = 0; sum < size * N && sets.length < budget; sum++) list([], 0, sum);
  // (whether a set gives every generator; if it does, each generator as a word in the set)
  const known = new Motions(kind, p0, scale, 9000, tell), out = [];
  let tries = 0, walked = 0;
  for (const at of sets) {
    if (out.length >= max || walked >= work) break;
    tries++;
    const set = at.map((i) => cands[i]), got = yield* known.walk(set.map((c) => c.M), { maxDepth: 12, reach: Math.min(reach, 3 * far + 1), want: gens });
    walked += known.n;
    if (got.every((i) => i >= 0)) out.push({ words: set.map((c) => c.w), mats: set.map((c) => c.M), back: got.map((i) => wordOf(known, i)) });
  }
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

// Where time by itself moves the colours on, by `step` a beat (tc-store.js), the period is so many `beats`, and the flow comes round with each of
// them: it has no colours. So what a copy does within a beat is another thing than what its offsets say. An offset is some whole beats and a part of one, and
//     ink(g x, t + τ(g) T) = σ(g) · ink(x, t)   and   ink(x, t + a beat) = ρˢ · ink(x, t)
// make the copy of (σ, τ) the home one the part of a beat ago, in the colours of σ and as many steps back as there are whole beats in τ. Two offsets may say the same of
// it: with two colours a step apart, half of the period and one colour on is no change at all. (The colours are shifts wherever there is a step, so a value that
// turns time round has the same rule: such a step is its own way back.)
/** The value v, in m-th parts of the period, as a copy of it has it within a beat: { p, t, r } with t in m-th parts of a beat. v itself where time moves no colour. */
export function flowValue(v, m, beats, step) {
  if (!step) return v;
  const late = beats * v.t, t = mod(late, m), back = step * ((late - t) / m);
  return { ...v, p: v.p.map((c) => mod(c - back, v.p.length)), t };
}
/**
 * The values of a plan `tc` (tc-kernel.js) so: what asks what a copy shows, and when, reads these. What multiplies values, names copies or goes back into the store reads `vals`, for
 * these are no map of the group: of two offsets the parts of a beat may come to another whole one.
 */
export const flowOf = (tc) => tc.flow || tc.vals;

/**
 * How far round the permutation p takes the colours, as a share of their round: a shift by d of n colours, d / n. One
 * that is no shift has as many steps as it has to be made for every colour to be back, and it goes the way that the
 * first of its cycles goes that has one, of three colours or more: on, where the colour after its lowest is nearer to
 * that than the one before it.
 */
function shareOf(p) {
  if (p.every((x, c) => x === (c + p[0]) % p.length)) return p[0] / p.length;
  const cycles = permCycleGroups(p), long = cycles.find((c) => c.length > 2), steps = cycles.reduce((l, c) => (l * c.length) / gcd(l, c.length), 1);
  return long && long[1] > long[long.length - 1] ? 1 - 1 / steps : 1 / steps;
}
/**
 * The rise of a turn of order n under its value: the m of the crystallographers' screw n over m (marks.js, turnTails),
 * for a turn by an n-th of a round that takes the colours m n-ths of theirs on. His word, Mon 28 Dec 2026, 12:39:
 * "catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with the
 * screw". So the colours come first, and a turn that moves none rises by its offset in time, of `parts` a period
 * (`still`: the print has no times). 0: no rise. One that turns time round has none in time: made twice, it is back
 * where it was.
 */
export function riseOf(n, { p, t, r }, parts = 1, still = false) {
  const rise = n * (shareOf(p) || (still || r ? 0 : t / parts)), whole = Math.round(rise);
  return Math.abs(rise - whole) < 1e-9 * n ? whole % n : 0;
}

/** Every value the generators' values give by products (the image of the map), the identity first; null if more than `cap`. `colors`: how many there are, where no generator says it (a surface with none). */
export function imageOf(images, m = 1, cap = 96, colors = 1) {
  const n = images.length ? images[0].p.length : colors, id = { p: permId(n), t: 0 };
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
