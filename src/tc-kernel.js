// tc-kernel.js — a colouring and a timing of the surface's group, made into something the fluid can run on.
//
// The picture wanted: with φ the map from the group to pairs (a permutation of the colours, an offset in time),
//     ink(g x, t + τ(g) T) = σ(g) · ink(x, t)            for every g of the group.
// The symmetries that cost nothing, K = the kernel of φ, are a group of their own, and the fluid runs on ITS piece of
// surface: as many copies of the surface's own piece as φ has values. Each jet is laid once in each copy, in the
// colour and at the time its copy's value says. The engine itself is as it was: it is given a larger piece of
// surface, with more jets on it.
//
// This module finds the generators (from the walls of the surface's own piece), checks an assignment, and gives
// fluid-domain.js what it needs to build the kernel's piece, and jets.js what it needs to lay the copies.
// Pure: no DOM, no WebGL.

import {
  I3, mul3, apply3, invIso, flipsIso, moveOf, cayleyBall, wordOf, mapBall, relationLattice, latticeAdd, dirichletFaces,
  standardGens, smallerSets, rankBound, describeIso, imageOf, valKey, valMul, valInv, valIsId, permId, wordText, reduceWord,
} from './tc-group.js';
import { tcGet, tcImages, tcIsPlain, tcText, tcSetInfo, tcLive, tcUid, tcRewrite, TC_PERIOD } from './tc-store.js';

/** At most this many values of φ (copies of the surface's piece in the fluid's). */
export const TC_MAX_INDEX = 24;
// Clocks count copies without simulating the fluid on each one. Allow
// the 60 rotations of 532 and the order-168 action of 237 on seven
// colours, while bounding the square multiplication table.
export const CLOCK_MAX_INDEX = 192;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

const slideE = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];

/** A point of the plane from the fluid's own coordinates on a flat domain. */
const planeOfUv = (d, uv) => (d.frieze
  ? [uv[0] * d.e1[0] + (uv[1] - 0.5) * d.e2[0], uv[0] * d.e1[1] + (uv[1] - 0.5) * d.e2[1], 1]
  : [uv[0] * d.e1[0] + uv[1] * d.e2[0], uv[0] * d.e1[1] + uv[1] * d.e2[1], 1]);

/** A flat domain's symmetry as a motion of the plane. */
function symPlane(d, s) {
  const A = s.A, t0 = s.t[0], t1 = d.frieze ? 0 : s.t[1];
  return [A[0], A[1], t0 * d.e1[0] + t1 * d.e2[0], A[2], A[3], t0 * d.e1[1] + t1 * d.e2[1], 0, 0, 1];
}

/**
 * The group of a surface as the fluid's own domain `base` has it (not a kernel's): its point p0, the symmetries
 * across the walls of the piece round p0 (`faces`), and the standard generators. Kept on the domain.
 *   { kind, p0, scale, reach, els (E: the elements near p0, S: all; H: null), faces: [M…], std: [{ M, what, move }…] }
 */
export function tcGroup(base) {
  if (!base || base.tc) return null;
  if (base._tcGroup) return base._tcGroup;
  const kind = base.kind;
  let p0, scale = 1, reach = Infinity, els = null, faces;
  if (kind === 'H') {
    if (!base.walls || !base.walls.length) return null;
    p0 = [0, 0, 1];
    faces = base.walls.map((w) => Array.from(w.g));
    let far = 0;
    for (const M of faces) far = Math.max(far, moveOf('H', M, p0));
    reach = Math.min(13, 2.5 * far + 2);
  } else if (kind === 'S') {
    if (!base.group || !base.group.length) return null;
    p0 = base.p0.slice();
    els = base.group.map((g) => Array.from(g));
    faces = dirichletFaces('S', p0, els).map((i) => els[i]);
    // (the sphere of a cross-cap alone, ×: its one symmetry carries every point to the point opposite, and the wall
    // between the two copies is the great circle all round p0, which the chart round p0 does not hold)
    if (!faces.length) {
      const far = els.find((g) => { const q = apply3(g, p0); return q[0] * p0[0] + q[1] * p0[1] + q[2] * p0[2] < -1 + 1e-9; });
      if (far) faces = [far];
    }
  } else if (kind === 'E') {
    if (!base.syms || !base.syms.length) return null;
    p0 = planeOfUv(base, base.pieceUV || base.uv0 || [0.137, 0.289]);
    scale = Math.hypot(base.e1[0], base.e1[1]) || 1;
    els = [];
    if (base.rosette) {
      // A rosette (n•, ∗n•): the turns about its one point, and with mirrors each turn followed by a mirror. No
      // slides: the group is these few. (His note of Fri 11 Dec 2026, 10:29, of 4•: "it says this surface has no
      // generators to give offsets to. … There is a generator. It's a quarter turn".) Its length is how far its own
      // point stands from the point that is kept, since its square's side is no step of the group.
      for (const s of base.syms) els.push(symPlane(base, s));
      const mid = [0.5 * (base.e1[0] + base.e2[0]), 0.5 * (base.e1[1] + base.e2[1])];
      scale = Math.hypot(p0[0] - mid[0], p0[1] - mid[1]) || scale;
    } else {
      const R = base.frieze ? 3 : 2;
      for (const s of base.syms) {
        const S = symPlane(base, s);
        // The same point on 2222 can lie outside the reduced cell. Centre
        // the search on the nearest translate of this image of the point.
        let di = 0, dj = 0;
        if (base.gaussU && base.pieceUV) {
          const [u, v] = base.pieceUV;
          di = Math.round(u - (s.M[0] * u + s.M[1] * v + s.t[0]));
          dj = Math.round(v - (s.M[2] * u + s.M[3] * v + s.t[1]));
        }
        for (let i = di - R; i <= di + R; i++) for (let j = base.frieze ? 0 : dj - R; j <= (base.frieze ? 0 : dj + R); j++) {
          els.push(mul3(slideE(i * base.e1[0] + j * base.e2[0], i * base.e1[1] + j * base.e2[1]), S));
        }
      }
    }
    faces = dirichletFaces('E', p0, els).map((i) => els[i]);
    reach = 12 * scale;
  } else return null;
  // (the standard generators are found when they are first asked for: the Clocks with no assignment on need the
  // walls alone, and on a surface of handles the generators take a third of a second to find, `ooo`, or most of
  // one, `oooo`: every step of a slider there waited that long for a print that never read them)
  const grp = { kind, p0, scale, reach, els, faces, small: undefined, rows: new Map(), words: null };
  let std = null;
  Object.defineProperty(grp, 'std', { enumerable: true, configurable: true, get: () => (std || (std = standardGens(kind, p0, faces, { scale, reach }))) });
  Object.defineProperty(base, '_tcGroup', { value: grp, enumerable: false, writable: true });
  return grp;
}

/**
 * Each wall of the surface's piece in the letters of the standard generators (null for one that was not found). They are
 * walked over, the nearest words first, and the walk ends as soon as it has the walls. Where it has not within 2000
 * elements, a wall is a product of two that it came to, which is twice as many letters as it has walked: on `oof`, two
 * handles and a funnel, and here and there along a slider of ∞∞∞∞, oo or o2222, the last wall did not come within 8000,
 * and the card then said that the generators did not reach every wall.
 */
function wallWords(grp) {
  for (const most of grp.words ? [] : [2000, 8000]) {
    const ball = cayleyBall(grp.kind, grp.p0, grp.std.map((g) => g.M), {
      maxDepth: grp.kind === 'S' ? 60 : 12, maxCount: most, reach: grp.reach, scale: grp.scale, want: grp.faces,
    });
    grp.words = grp.faces.map((M, i) => {
      if (ball.wantIdx[i] >= 0) return wordOf(ball, ball.wantIdx[i]);
      for (let e = 1; e < ball.list.length; e++) {
        const rest = ball.find(mul3(invIso(grp.kind, ball.list[e].M), M));
        if (rest >= 0) return wordOf(ball, e).concat(wordOf(ball, rest));
      }
      return null;
    });
    if (grp.words.every(Boolean)) break;
  }
  return grp.words;
}

/** The same for a piece, by its walls' order (for the checks: the product of each word is the wall). */
export const tcWallWords = (base) => { const grp = tcGroup(base); return grp && wallWords(grp); };

// (the surfaces on which a long search found no smaller set, and those on which one was found: a search that ran to
// its bound is not made again on the same surface reshaped, unless that surface has given a smaller set before)
const noSmall = new Set(), someSmall = new Set();

/** The smaller sets of generators of a surface, looked for once on each piece. */
function smallOf(base, grp) {
  if (grp.small === undefined) {
    const sig = base.tcSig || '';
    // (no use looking where the maps into Z/p already ask for every generator: a torus, ∗2222, a surface of handles)
    const k = grp.std.length, least = k >= 2 && k <= 5 ? rankBound(tcRows(base, 0), k) : k;
    if (!(least < k) || (sig && noSmall.has(sig))) grp.small = [];
    else {
      const stats = {};
      grp.small = smallerSets(grp.kind, grp.p0, grp.std.map((g) => g.M), { scale: grp.scale, reach: grp.reach, max: 1, stats });
      if (sig && grp.small.length) someSmall.add(sig);
      else if (sig && stats.capped && !someSmall.has(sig)) noSmall.add(sig);
    }
  }
  return grp.small;
}

/**
 * The sets of generators a surface offers: the standard one, and a smaller one where short products give one. Each
 * [{ M, what, name, word }…]; `word`: the generator in the standard ones' letters.
 */
export function tcGenSets(base) {
  const grp = tcGroup(base);
  if (!grp) return [];
  const named = (list) => list.map((g, i) => ({ ...g, name: LETTERS[i] }));
  const sets = [named(grp.std.map((g, i) => ({ M: g.M, what: g.what, move: g.move, word: [[i, 1]] })))];
  for (const s of smallOf(base, grp)) {
    sets.push(named(s.mats.map((M, i) => ({ M, what: describeIso(grp.kind, M), move: moveOf(grp.kind, M, grp.p0), word: s.words[i] }))));
  }
  return sets;
}

/** The generators of the set `set` (0 the standard one), or null. Asking for the standard set does not look for smaller ones. */
export function tcGens(base, set = 0) {
  const grp = tcGroup(base);
  if (!grp) return null;
  if (!set) return grp.std.map((g, i) => ({ M: g.M, what: g.what, move: g.move, word: [[i, 1]], name: LETTERS[i] }));
  return tcGenSets(base)[set] || null;
}

/** The relations that single generators and pairs of them show by what they are: a turn by 1/n, n times, is nothing. As words with a count. */
export function orderWords(kind, gens) {
  const out = [], k = gens.length;
  const take = (M, w) => {
    const d = describeIso(kind, M);
    if (d.type === 'mirror') out.push({ w, n: 2 });
    else if ((d.type === 'turn' || d.type === 'roto') && d.order > 0) out.push({ w, n: d.order });
  };
  for (let i = 0; i < k; i++) take(gens[i], [[i, 1]]);
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
    take(mul3(gens[i], gens[j]), [[i, 1], [j, 1]]);
    take(mul3(gens[i], invIso(kind, gens[j])), [[i, 1], [j, -1]]);
  }
  return out;
}

/** How many times each of k letters stands in a word (an inverse counts −1). */
const sums = (word, k) => { const v = new Array(k).fill(0); for (const [g, s] of word) v[g] += s; return v; };

/**
 * The lattice of relations between a set of generators, counted off (tc-group.js, relationLattice): offsets d fit
 * the group when r · d = 0 (mod n) for every row r. For the standard set: from a ball of the group and from what the
 * generators and their products are. For a smaller set: the standard set's rows, carried over by the words that
 * give each set in the other's letters. Rows of k numbers.
 */
export function tcRows(base, set = 0) {
  const grp = tcGroup(base);
  if (!grp) return [];
  if (grp.rows.has(set)) return grp.rows.get(set);
  const basis = [];
  if (!set) {
    const mats = grp.std.map((g) => g.M), k = mats.length;
    const ball = cayleyBall(grp.kind, grp.p0, mats, { maxDepth: grp.kind === 'S' ? 40 : 9, maxCount: 6000, reach: grp.reach, scale: grp.scale });
    for (const v of relationLattice(ball)) basis.push({ piv: v.findIndex((x) => x), v });
    for (const { w, n } of orderWords(grp.kind, mats)) latticeAdd(basis, sums(w, k).map((x) => x * n));
  } else {
    const small = smallOf(base, grp)[set - 1];
    if (!small) return [];
    const k = grp.std.length, ks = small.mats.length;
    const W = small.words.map((w) => sums(w, k)), B = small.back.map((w) => sums(w, ks));   // W: ks × k, B: k × ks
    for (const r of tcRows(base, 0)) latticeAdd(basis, Array.from({ length: ks }, (_, i) => r.reduce((a, x, j) => a + x * B[j][i], 0)));
    for (let i = 0; i < ks; i++) latticeAdd(basis, Array.from({ length: ks }, (_, l) => W[i].reduce((a, x, j) => a + x * B[j][l], 0) - (i === l ? 1 : 0)));
  }
  const rows = basis.map((r) => r.v);
  grp.rows.set(set, rows);
  return rows;
}

/** The value of a word, each letter's value given. */
export function valueOfWord(word, images, m) {
  const n = images.length ? images[0].p.length : 1;
  let v = { p: permId(n), t: 0 };
  for (const [g, s] of word) v = valMul(v, s > 0 ? images[g] : valInv(images[g], m), m);
  return v;
}

/**
 * Whether the values `images` (one { p, t } per generator of the set) respect the group's relations.
 * { ok, bad, std }: `bad` says what fails; `std` the values of the standard generators that they give.
 */
export function tcCheck(base, set, images, m) {
  return tcChecker(base, set)(images, m);
}

// Keep the validation ball only for the duration of a batch of colourings.
export function tcChecker(base, set) {
  const grp = tcGroup(base), gens = tcGens(base, set);
  const mats = grp ? grp.std.map(g => g.M) : [], orders = grp ? orderWords(grp.kind, mats) : [];
  let ball;
  return (images, m) => {
    if (!grp || !gens || images.length !== gens.length) return { ok: false, bad: 'the generators are not these', std: null };
    const n = images.length ? images[0].p.length : 1;
    let std = images;
    if (set) {
      // (a smaller set: each standard generator is a word in it, and has that word's value; the set's own members,
      // words in the standard ones, must then come out with the values they were given)
      const small = smallOf(base, grp)[set - 1];
      std = small.back.map((w) => valueOfWord(w, images, m));
      for (let i = 0; i < images.length; i++) {
        if (valKey(valueOfWord(small.words[i], std, m)) !== valKey(images[i])) return { ok: false, bad: LETTERS[i] + ' does not come out with its own value', std: null };
      }
    }
    // what the generators and their products are
    const pow = (v, e) => { let out = { p: permId(n), t: 0 }; for (let i = 0; i < e; i++) out = valMul(out, v, m); return out; };
    const said = (w) => (set ? 'in the standard generators, ' : '') + wordText(w);
    for (const { w, n: ord } of orders) {
      if (!valIsId(pow(valueOfWord(w, std, m), ord))) return { ok: false, bad: said(Array.from({ length: ord }, () => w).flat()) + ' would not come back to where it began', std: null };
    }
    ball ??= cayleyBall(grp.kind, grp.p0, mats, { maxDepth: grp.kind === 'S' ? 40 : 8, maxCount: 5000, reach: grp.reach, scale: grp.scale });
    const r = mapBall(ball, std, m);
    return r.ok ? { ok: true, bad: '', std } : { ok: false, bad: said(reduceWord(r.bad, ball)) + ' would not come back to where it began', std: null };
  };
}

/**
 * The permutations at 0, 1, 2, ... transpositions from p, level by level, until `most` are listed or none is left.
 * [[p], [those one transposition off], ...]; `all`: every permutation of the colours is in the list.
 */
function permLevels(p, most) {
  const n = p.length, seen = new Set([p.join('.')]), levels = [[p.slice()]];
  let total = 1, whole = 1;
  for (let i = 2; i <= n; i++) whole *= i;
  while (total < whole && total < most) {
    const next = [];
    for (const q of levels[levels.length - 1]) {
      for (let i = 0; i < n && total < most; i++) for (let j = i + 1; j < n && total < most; j++) {
        const r = q.slice(); r[i] = q[j]; r[j] = q[i];
        const key = r.join('.');
        if (!seen.has(key)) { seen.add(key); next.push(r); total++; }
      }
    }
    if (!next.length) break;
    levels.push(next);
  }
  return { levels, all: total === whole };
}

/**
 * One generator's permutation has been set, and the set no longer fits the group: the other generators'
 * permutations changed as little as may be so that it does. His note of Fri 11 Dec 2026, 21:55, on 22× with three
 * colours: "I selected, an impossible coloring. the controls should automatically disallow that ... or it should
 * modify the other permutation to match. Like, do the simplest modification of the other permutation so that this
 * first modification makes it possible ... for cyclic coloring, if I select the first generator to advance by some
 * number of colors, sometimes it enforces a movement on the second generator. Do the similar thing with the
 * permutations".
 *
 * images: the values as they are to stand, one { p, t } for each generator of the set, images[gen].p the new one.
 * The simplest: the fewest transpositions in all, counted over the other generators; among those, the coloring
 * with the fewest kinds of copy (the fewest values of the map: on ∗632 with three colours, a = (2 3) is followed
 * by c = (2 3), two kinds of copy, and not by c = (1 2), six); and then the earlier generators keep theirs.
 * Returns
 *   { ok: true, perms, moved, changed }   perms: a permutation for each generator (perms[gen] as it was set);
 *                                          moved: how many transpositions were made; changed: which generators
 *   { ok: false, sure }                    none found. sure: every permutation of the others was tried, so the
 *                                          one that was set cannot stand, whatever the others are.
 * opts: { most: the permutations listed for one generator, tries: the sets weighed, checks: the sets checked in
 * full, ms: the time it may take }.
 */
export function tcMend(base, set, images, m, gen, { most = 720, tries = 60000, checks = 240, ms = 120 } = {}) {
  const grp = tcGroup(base), gens = tcGens(base, set), k = images.length;
  if (!grp || !gens || k !== gens.length || !(gen >= 0 && gen < k)) return { ok: false, sure: false };
  const first = tcCheck(base, set, images, m);
  if (first.ok) return { ok: true, perms: images.map((v) => v.p.slice()), moved: 0, changed: [] };
  const n = images[0].p.length, mats = grp.std.map((g) => g.M), small = set ? smallOf(base, grp)[set - 1] : null;
  const orders = orderWords(grp.kind, mats), id = { p: permId(n), t: 0 };
  // (what the generators and their products of two show by what they are: cheap, and no set that fails it fits)
  const quick = (vals) => {
    let std = vals;
    if (small) {
      std = small.back.map((w) => valueOfWord(w, vals, m));
      for (let i = 0; i < k; i++) if (valKey(valueOfWord(small.words[i], std, m)) !== valKey(vals[i])) return false;
    }
    for (const { w, n: ord } of orders) {
      const v = valueOfWord(w, std, m);
      let out = id;
      for (let i = 0; i < ord; i++) out = valMul(out, v, m);
      if (!valIsId(out)) return false;
    }
    return true;
  };
  const others = [];
  for (let i = 0; i < k; i++) if (i !== gen) others.push(i);
  const lists = others.map((i) => permLevels(images[i].p, most)), whole = lists.every((l) => l.all);
  const deepest = lists.reduce((a, l) => a + l.levels.length - 1, 0);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), t0 = now();
  let tried = 0, checked = 0, cut = false;
  const vals = images.map((v) => ({ p: v.p.slice(), t: v.t }));
  // (every way of spending `left` transpositions on the generators from `at` on, the earlier ones spending the
  //  least; each set that fits the group is kept, with how many values its map has)
  let fits = [];
  const spend = (at, left) => {
    if (cut) return;
    if (at === others.length) {
      if (left) return;
      if (++tried > tries || (tried % 256 === 0 && now() - t0 > ms)) { cut = true; return; }
      if (!quick(vals)) return;
      if (++checked > checks) { cut = true; return; }
      if (!tcCheck(base, set, vals, m).ok) return;
      const img = imageOf(vals, m, 4 * TC_MAX_INDEX);
      fits.push({ perms: vals.map((v) => v.p.slice()), kinds: img ? img.list.length : Infinity });
      return;
    }
    const L = lists[at].levels, i = others[at];
    let room = 0;
    for (let j = at + 1; j < others.length; j++) room += lists[j].levels.length - 1;
    for (let d = Math.max(0, left - room); d <= Math.min(left, L.length - 1) && !cut; d++) {
      for (const q of L[d]) {
        vals[i].p = q;
        spend(at + 1, left - d);
        if (cut) break;
      }
    }
    vals[i].p = images[i].p;
  };
  for (let D = 1; D <= deepest && !cut; D++) {
    fits = [];
    spend(0, D);
    // (a level that was cut short still gives what it found: the fewest transpositions it is, the simplest of them it may not be)
    if (fits.length) {
      let best = fits[0];
      for (const f of fits) if (f.kinds < best.kinds) best = f;
      return { ok: true, perms: best.perms, moved: D, changed: others.filter((i) => best.perms[i].some((x, c) => x !== images[i].p[c])) };
    }
  }
  return { ok: false, sure: whole && !cut };
}

/** The surface a domain belongs to, as the assignment names it (fluid-domain.js gives the text). */
export const tcApplies = (sig) => { const a = tcGet(); return tcLive() && !!a.sig && a.sig === sig && !tcIsPlain(a); };

const checked = new Map();

// ---------------------------------------------------------------------------------------------------------------
// An assignment followed from one piece of surface to the next.
//
// A slider reshapes the surface, and its piece for the fluid is built anew: round another point perhaps, with other
// walls, and so with other generators (the list of them changes ten or twenty times along one slider). The
// assignment must stay the same map of the group all the while, or the picture would change under the hand. So the
// last piece's own account of it is kept (`last`), and the new piece is laid over the last one (linkOf: the reshaped
// surface is the same surface a little moved); each new generator then has the value of the copy of the last piece
// that it carries the last piece's own point into. If the new generators are other ones than the offsets were
// given for, the offsets are said anew for them (tc-store.js, tcRewrite).

let last = null;   // { sig, uid, tc }

const affInv = (A) => {
  const d = A[0] * A[4] - A[1] * A[3];
  return [A[4] / d, -A[1] / d, (A[1] * A[5] - A[4] * A[2]) / d, -A[3] / d, A[0] / d, (A[3] * A[2] - A[0] * A[5]) / d, 0, 0, 1];
};
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; }
    : (x) => [x[0], x[1], 1]);
const gapOf = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
    : Math.hypot(a[0] - b[0], a[1] - b[1]));

/** How deep a piece's own point stands in it: half the least way to a copy of itself. */
export function tcDepth(tc) {
  if (!(tc.depth > 0)) { let d = Infinity; for (const wl of tc.walls) d = Math.min(d, 0.5 * moveOf(tc.kind, wl.g, tc.p0)); tc.depth = d; }
  return tc.depth;
}

/**
 * The new piece laid over the last one: { A, Ai } with A carrying the new piece's coordinates into the last
 * piece's, or null where the two cannot be laid over one another.
 *   the plane        a point keeps its place in the lattice (the lattices' own coordinates, U: the new lattice's
 *                    sides counted in the old one's)
 *   the hyperbolic plane   through the pair of pants that each piece stands on, as the picture has them now; after a
 *                    Cut or a Join, when the pairs of pants are other ones, through the picture as it was last drawn
 *                    (`screen`: the picture's frame in the new piece, and the view begins on the home copy)
 */
function linkOf(prev, base, link) {
  const kind = base.kind, ob = prev.base;
  if (kind === 'S') return { A: I3.slice(), Ai: I3.slice() };
  if (kind === 'E') {
    if (!ob.inv || !base.inv || !!ob.frieze !== !!base.frieze) return null;
    let U = [1, 0, 0, 1];
    if (!base.frieze) {
      const oi = ob.inv, m00 = oi[0] * base.e1[0] + oi[1] * base.e1[1], m01 = oi[0] * base.e2[0] + oi[1] * base.e2[1];
      const m10 = oi[2] * base.e1[0] + oi[3] * base.e1[1], m11 = oi[2] * base.e2[0] + oi[3] * base.e2[1];
      U = [Math.round(m00), Math.round(m01), Math.round(m10), Math.round(m11)];
      if (Math.max(Math.abs(m00 - U[0]), Math.abs(m01 - U[1]), Math.abs(m10 - U[2]), Math.abs(m11 - U[3])) > 0.3 || Math.abs(U[0] * U[3] - U[1] * U[2]) !== 1) return null;
    }
    const bi = base.inv;
    const c = [U[0] * bi[0] + U[1] * bi[2], U[0] * bi[1] + U[1] * bi[3], U[2] * bi[0] + U[3] * bi[2], U[2] * bi[1] + U[3] * bi[3]];
    const A = [ob.e1[0] * c[0] + ob.e2[0] * c[2], ob.e1[0] * c[1] + ob.e2[0] * c[3], 0, ob.e1[1] * c[0] + ob.e2[1] * c[2], ob.e1[1] * c[1] + ob.e2[1] * c[3], 0, 0, 0, 1];
    return { A, Ai: affInv(A), U };
  }
  const frames = link && link.frames;
  if (!frames || !ob.C0 || !base.C0 || !base.C0inv || !frames[base.domPants]) return null;
  if (prev.pantsKey && prev.pantsKey === link.pantsKey && frames[ob.domPants]) {
    const A = ob.domPants === base.domPants ? mul3(ob.C0, base.C0inv)
      : mul3(mul3(ob.C0, invIso('H', frames[ob.domPants])), mul3(frames[base.domPants], base.C0inv));
    return { A, Ai: invIso('H', A) };
  }
  if (prev.track) {
    const Tn = mul3(base.C0, invIso('H', frames[base.domPants]));
    const A = mul3(mul3(prev.reps[prev.track.vi], prev.track.T), invIso('H', Tn));
    return { A, Ai: invIso('H', A), screen: Tn };
  }
  return null;
}

/**
 * The values of the new piece's standard generators, read off the last piece: { A, Ai, std: [{ p, t }…] }, or null
 * where the new piece is not the last one a little reshaped (another shape of the surface altogether: the offsets
 * then stay with the generators' places in the list, as when they were first given).
 */
function carryOver(prev, base, grp, link) {
  const L = linkOf(prev, base, link);
  if (!L) return null;
  const kind = grp.kind, fix = fixOf(kind), o = prev.p0, depth = tcDepth(prev);
  const q = fix(apply3(L.Ai, o));            // (the last piece's own point, in the new coordinates)
  const std = [];
  for (const g of grp.std) {
    const x = fix(apply3(L.A, apply3(g.M, q))), loc = tcLocate(prev, x);
    // (the copy of the last piece that the point came into: that copy's own point must stand close by)
    if (!(gapOf(kind, x, fix(apply3(loc.g, o))) < 0.7 * depth) || flipsIso(kind, loc.g) !== flipsIso(kind, g.M)) return null;
    std.push(prev.vals[loc.vi]);
  }
  return { ...L, std };
}

/** The assignment said in the generators of the piece `base`, their values given for the standard ones: the store as it is, or rewritten. */
function expressIn(base, a, stdVals) {
  let set = a.set, images = stdVals;
  if (set) {
    const sets = tcGenSets(base);
    if (sets[set]) images = sets[set].map((g) => valueOfWord(g.word, stdVals, a.m)); else set = 0;
  }
  const k = images.length, len = Math.max(a.col.length, a.time.length, a.generic ? a.perms.length : 0), cur = tcImages(a, Math.max(k, len));
  if (set === a.set && cur.length === k && cur.every((v, i) => valKey(v) === valKey(images[i]))) return a;
  const generic = a.generic || !images.every((v) => v.p.every((x, c) => x === (c + v.p[0]) % v.p.length));
  return tcRewrite({
    set, generic, time: images.map((v) => v.t),
    col: generic ? new Array(k).fill(0) : images.map((v) => v.p[0]), perms: generic ? images.map((v) => v.p.slice()) : [],
  });
}

/**
 * What the assignment that is on asks of the fluid's domain `base` of the surface `sig`. Null: nothing (no
 * assignment, another surface's, one that fits no map, or one too large), and tcInfo says which. Else
 *   { kind, index, tc, domain (E, S: the kernel's domain, ready; H: fluid-domain.js builds it from tc.walls) }
 * `tc` is what the kernel's domain carries for the jets and the view:
 *   n, m, period   how many colours, how many parts of the period, the period (seconds)
 *   vals, N, mul, inv   the values φ takes ({ p, t } each), how many, and their table of products and inverses
 *   reps[v]        one symmetry of the surface with the value v (a near one)
 *   walls          the walls of the surface's own piece: { g, gInv, w (where g carries p0), vi (g's value) }
 *   mirrors        those of them that are mirrors: { M, vi }
 *   lat (E)        the surface's own lattice, and the values of its two slides
 *   base           the surface's own domain (the jets are laid on it and then copied)
 *   uid, prev      the assignment's number, and where the piece is the last one reshaped: { tc, A, Ai } (see linkOf)
 * `link`: what fluid-domain.js knows of how the surface stands (hyperbolic surfaces: { frames, pantsKey }).
 */
export function tcPlan(base, sig, link = null, clocks = false) {
  const plan = planOf(base, sig, link, clocks);
  if (plan && plan.tc) last = { sig, uid: plan.tc.uid, tc: plan.tc };
  return plan;
}

function planOf(base, sig, link, clocks) {
  let a = tcGet();
  if (!a.sig || a.sig !== sig) return null;
  if (tcIsPlain(a)) { tcSetInfo({ sig, problem: '', index: 1 }); return null; }
  const fail = (problem) => { tcSetInfo({ sig, problem, index: 1 }); return null; };
  const grp = tcGroup(base);
  if (!grp) return fail('This surface has no generators to give offsets to yet.');
  // (the same assignment as on the last piece: its values are read off that piece, and said in this piece's generators)
  const uid = tcUid(), prev = last && last.sig === sig && last.uid === uid && last.tc.kind === grp.kind && last.tc.base !== base ? last.tc : null;
  let carry = null;
  if (prev) {
    try { carry = carryOver(prev, base, grp, link); } catch { carry = null; }
    if (carry) a = expressIn(base, a, carry.std);
  }
  const gens = tcGens(base, a.set);
  if (!gens) return fail('This surface has no generators to give offsets to yet.');
  const k = gens.length, len = Math.max(a.col.length, a.time.length, a.generic ? a.perms.length : 0);
  if (len > k) return fail('The offsets were given for other generators.');
  const images = tcImages(a, k), m = a.m, n = a.n, text = tcText(a);
  // (what was found of these very values on these generators before: the text leaves out a half that changes nothing,
  // so the counts are said beside it)
  const ck = [sig, a.set, n, m, a.generic ? 'p' : 'c', text, gens.map((g) => g.what.type + (g.what.order || '')).join(',')].join('|');
  let ok = checked.get(ck);
  if (!ok) { ok = tcCheck(base, a.set, images, m); checked.set(ck, ok); if (checked.size > 200) checked.delete(checked.keys().next().value); }
  if (!ok.ok) return fail('These offsets do not fit the group: ' + ok.bad + '.');
  const Q = imageOf(images, m, clocks ? CLOCK_MAX_INDEX : TC_MAX_INDEX);
  if (!Q && clocks) return fail('More than ' + CLOCK_MAX_INDEX + ' different copies for the Clocks.');
  if (!Q) return fail('Too many different copies (more than ' + TC_MAX_INDEX + ') for the fluid to keep.');
  const N = Q.list.length, mulTab = new Int16Array(N * N), invTab = new Int16Array(N);
  for (let x = 0; x < N; x++) {
    invTab[x] = Q.index.get(valKey(valInv(Q.list[x], m)));
    for (let y = 0; y < N; y++) mulTab[x * N + y] = Q.index.get(valKey(valMul(Q.list[x], Q.list[y], m)));
  }
  const kind = grp.kind, p0 = grp.p0;
  const tc = {
    kind, sig, text, uid, n, m, period: TC_PERIOD, generic: !!a.generic, set: a.set,
    vals: Q.list, index: Q.index, N, mul: mulTab, inv: invTab, reps: null, base, p0: Array.from(p0), scale: grp.scale,
    gens: gens.map((g) => ({ M: g.M, what: g.what, name: g.name })),
    pantsKey: link && link.pantsKey ? link.pantsKey : '', prev: null, track: null, laid: null,
  };
  if (carry) {
    // (the last piece's own account is kept for the jets, which take their colours and times over from it; no farther back)
    tc.prev = { tc: prev, A: carry.A, Ai: carry.Ai };
    prev.prev = null;
    // the view stays on the copy it stood on (tcViewInto): the last frame's own frame, in this piece's coordinates
    if (kind === 'H' && prev.track) {
      const vi = Q.index.get(valKey(prev.vals[prev.track.vi]));
      tc.track = carry.screen ? { T: Array.from(carry.screen), vi: 0 } : { T: mul3(carry.Ai, prev.track.T), vi: vi === undefined ? 0 : vi };
    }
  }

  // the walls of the surface's own piece, each with the value of the symmetry across it
  const words = wallWords(grp);
  if (!words.every(Boolean)) return fail('The generators did not reach every wall of the surface\'s piece.');
  tc.walls = grp.faces.map((M, i) => ({
    g: M, gInv: kind === 'H' ? Array.from(base.walls[i].gInv) : invIso(kind, M), w: apply3(M, p0),
    vi: Q.index.get(valKey(valueOfWord(words[i], ok.std, m))),
  }));
  if (tc.walls.some((wl) => wl.vi === undefined)) return fail('A wall of the surface\'s piece has a value the generators do not give.');
  tc.mirrors = tc.walls.filter((wl) => describeIso(kind, wl.g).type === 'mirror').map((wl) => ({ M: wl.g, vi: wl.vi }));
  // one symmetry of each value, a near one: a walk over the walls
  const reps = new Array(N).fill(null);
  reps[0] = I3.slice();
  const queue = [0];
  for (let h = 0; h < queue.length; h++) {
    const v = queue[h];
    for (const wl of tc.walls) {
      const nv = mulTab[v * N + wl.vi];
      if (reps[nv]) continue;
      reps[nv] = mul3(reps[v], wl.g);
      queue.push(nv);
    }
  }
  if (reps.some((r) => !r)) return fail('The walls do not reach every copy.');
  tc.reps = reps;
  tcSetInfo({ sig, problem: '', index: N, gens: k });

  if (kind === 'H') {
    tc.deep = deepPoint(tc.walls);
    // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
    tc.hold = tcHoldCurved(kind, gens, images, tc.period / m, uid);
    return { kind, index: N, tc };
  }
  // (the value of a symmetry: the copy of the surface's piece that it carries p0 into)
  const valOf = (M) => tcLocate(tc, apply3(M, p0)).vi;

  if (kind === 'S') {
    const group = grp.els.filter((M) => valOf(M) === 0);
    if (group.length * N !== grp.els.length) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
    // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
    tc.hold = tcHoldCurved(kind, gens, images, tc.period / m, uid);
    return { kind, index: N, tc, domain: { ...base, group, tc } };
  }

  if (base.rosette) {
    // A rosette: no slides. The symmetries that cost nothing are a rosette of their own, about the same point, and
    // the fluid lives on the same square with those alone.
    const syms = base.syms.filter((s) => valOf(symPlane(base, s)) === 0);
    if (syms.length * N !== base.syms.length) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
    // (the engine holds no rosette's fluid to the law yet, fluid-gl.js: the jets alone lay it down)
    tc.hold = null;
    const turns = syms.filter((s) => s.det > 0).length;
    return { kind, index: N, tc, domain: { ...base, syms, rosette: { ...base.rosette, n: turns, mirror: syms.length > turns }, tc } };
  }

  // E: the slides that cost nothing are a lattice of their own, and the fluid's torus is its cell
  const e1 = base.e1, e2 = base.e2, frieze = !!base.frieze;
  const va = valOf(slideE(e1[0], e1[1])), vb = frieze ? 0 : valOf(slideE(e2[0], e2[1]));
  const powTab = (v) => { const out = [0]; for (let x = v; x !== 0 && out.length <= N; x = mulTab[x * N + v]) out.push(x); return out; };   // v⁰, v¹, … up to its order
  const pa = powTab(va), pb = powTab(vb), oa = pa.length, ob = pb.length;
  tc.lat = { e1: e1.slice(), e2: e2.slice(), inv: base.inv.slice(), frieze, pa, pb };
  const valOfSlide = (i, j) => mulTab[pa[((i % oa) + oa) % oa] * N + pb[((j % ob) + ob) % ob]];
  let E1 = null, E2 = null;
  if (frieze) { E1 = [oa * e1[0], oa * e1[1]]; E2 = e2.slice(); } else {
    const cand = [];
    const R = Math.max(oa, ob) + 1;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      if ((!i && !j) || valOfSlide(i, j) !== 0) continue;
      cand.push({ i, j, v: [i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]] });
    }
    cand.sort((x, y) => Math.hypot(x.v[0], x.v[1]) - Math.hypot(y.v[0], y.v[1]) || y.i - x.i || y.j - x.j);
    const first = cand[0], second = first && cand.find((c) => Math.abs(c.i * first.j - c.j * first.i) > 0);
    if (!first || !second) return fail('The slides that cost nothing do not make a lattice.');
    // (of the pairs that span it, the one with the least cell: the two shortest may span a part of it only)
    let best = second, least = Math.abs(second.i * first.j - second.j * first.i);
    for (const c of cand) {
      const d = Math.abs(c.i * first.j - c.j * first.i);
      if (d > 0 && d < least) { least = d; best = c; }
    }
    E1 = first.v; E2 = best.v;
    let ij = [[first.i, first.j], [best.i, best.j]];
    if (E1[0] * E2[1] - E1[1] * E2[0] < 0) { E2 = [-E2[0], -E2[1]]; ij[1] = [-best.i, -best.j]; }
    // (the old cell's own sides, where the new cell is the old one: nothing changes for a colouring that no slide feels)
    if (least === 1) { E1 = e1.slice(); E2 = e2.slice(); ij = [[1, 0], [0, 1]]; }
    // (and the cell the last piece had, where this piece is that one reshaped: the fluid's torus keeps its sides
    // while a slider moves, instead of taking whichever two slides are the shortest just then)
    const was = carry && carry.U && prev.lat && prev.lat.ij;
    if (was) {
      const U = carry.U, dU = U[0] * U[3] - U[1] * U[2];
      const kept = was.map(([I, J]) => [Math.round((U[3] * I - U[1] * J) / dU), Math.round((-U[2] * I + U[0] * J) / dU)]);
      const dk = kept[0][0] * kept[1][1] - kept[0][1] * kept[1][0];
      if (kept.every(([i, j]) => valOfSlide(i, j) === 0) && Math.abs(dk) === least) {
        ij = kept;
        E1 = [ij[0][0] * e1[0] + ij[0][1] * e2[0], ij[0][0] * e1[1] + ij[0][1] * e2[1]];
        E2 = [ij[1][0] * e1[0] + ij[1][1] * e2[0], ij[1][0] * e1[1] + ij[1][1] * e2[1]];
      }
    }
    tc.lat.ij = ij;
  }
  const det = E1[0] * E2[1] - E1[1] * E2[0];
  if (!(Math.abs(det) > 1e-12)) return fail('The cell of the slides that cost nothing is flat.');
  const inv = [E2[1] / det, -E2[0] / det, -E1[1] / det, E1[0] / det];
  const wrap = (x) => { const r = x - Math.floor(x); return r >= 1 - 1e-9 || r < 1e-9 ? 0 : r; };
  // every symmetry up to those slides: one of the old torus, then a slide of the old lattice within the new cell
  const baseDet = e1[0] * e2[1] - e1[1] * e2[0], shifts = [];
  const cells = frieze ? oa : Math.round(Math.abs(det / baseDet));
  if (frieze) for (let i = 0; i < oa; i++) shifts.push([i, 0]);
  else {
    const R = 2 * (Math.max(oa, ob) + 1);
    for (let i = -R; i <= R && shifts.length < cells; i++) for (let j = -R; j <= R && shifts.length < cells; j++) {
      const x = i * e1[0] + j * e2[0], y = i * e1[1] + j * e2[1], u = inv[0] * x + inv[1] * y, v = inv[2] * x + inv[3] * y;
      if (u > -1e-9 && u < 1 - 1e-9 && v > -1e-9 && v < 1 - 1e-9) shifts.push([i, j]);
    }
  }
  if (shifts.length !== cells) return fail('The cell of the slides that cost nothing was not filled.');
  const syms = [];
  for (const s of base.syms) {
    const S = symPlane(base, s);
    for (const [i, j] of shifts) {
      const M = mul3(slideE(i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]), S);
      if (valOf(M) !== 0) continue;
      const A = [M[0], M[1], M[3], M[4]];
      if (frieze) {
        const L = Math.hypot(E1[0], E1[1]), m11 = Math.round(A[3]);
        syms.push({ M: [Math.round(A[0]), 0, 0, m11], t: [wrap(M[2] / L), m11 < 0 ? 1 : 0], A, det: s.det });
        continue;
      }
      // the linear part in the new cell's own coordinates
      const c0 = [A[0] * E1[0] + A[1] * E1[1], A[2] * E1[0] + A[3] * E1[1]], c1 = [A[0] * E2[0] + A[1] * E2[1], A[2] * E2[0] + A[3] * E2[1]];
      const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-8 ? Math.round(v) : v);
      const Mu = [snap(inv[0] * c0[0] + inv[1] * c0[1]), snap(inv[0] * c1[0] + inv[1] * c1[1]), snap(inv[2] * c0[0] + inv[3] * c0[1]), snap(inv[2] * c1[0] + inv[3] * c1[1])];
      syms.push({ M: Mu, t: [wrap(inv[0] * M[2] + inv[1] * M[5]), wrap(inv[2] * M[2] + inv[3] * M[5])], A, det: s.det });
    }
  }
  if (syms.length * N !== base.syms.length * cells) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
  // (the identity first, as the engine's own lists have it)
  const isId = (s) => s.A[0] === 1 && s.A[3] === 1 && Math.abs(s.A[1]) < 1e-12 && !s.t[0] && !s.t[1];
  syms.sort((x, y) => (isId(x) ? 0 : 1) - (isId(y) ? 0 : 1));
  const uv0 = frieze
    ? [wrap(inv[0] * p0[0] + inv[1] * p0[1]), base.uv0 ? base.uv0[1] : 0.289]
    : [wrap(inv[0] * p0[0] + inv[1] * p0[1]), wrap(inv[2] * p0[0] + inv[3] * p0[1])];
  // (`area`: the area of the surface that the symmetries that cost nothing make, N of the surface's own; `tcCells`:
  // how many of the old torus the new one holds)
  // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
  tc.hold = tcHoldOf(gens, images, tc.period / m, inv, E1, E2, uid);
  const domain = { ...base, e1: E1, e2: E2, inv, area: (base.area || Math.abs(baseDet)) * N, syms, uv0, tc, tcCells: cells };
  return { kind, index: N, tc, domain };
}

/**
 * The law of an assignment as the fluid's torus can be held to it (flat surfaces; fluid-hold-gl.js): for each
 * generator g that costs time or moves a colour, the flow now at x is the flow of τ(g) parts of the period ago at
 * g⁻¹ x, carried by g. Each entry is g⁻¹ in the torus's own coordinates, u ↦ M u + t (M whole numbers, by rows),
 * with its linear part in the plane A (by rows), the parts of the period that g costs, and how g moves the colours
 * (`p`, which the engine does not use: the flow has no colour; the checks of the law read it):
 *   { part (seconds), key, list: [{ M, t, A, parts, p }…] }   (at most three generators; null if there is none)
 * `gens`: the generators as motions of the plane; `images`: their values; `inv`, `E1`, `E2`: the torus's cell.
 */
export function tcHoldOf(gens, images, part, inv, E1, E2, uid = 0) {
  const list = [];
  gens.forEach((g, i) => {
    const v = images[i];
    if (!v || (!v.t && v.p.every((x, c) => x === c))) return;          // (costs nothing: the fluid's piece has it already)
    const Gi = invIso('E', g.M), A = [Gi[0], Gi[1], Gi[3], Gi[4]];
    const AE = [A[0] * E1[0] + A[1] * E1[1], A[0] * E2[0] + A[1] * E2[1], A[2] * E1[0] + A[3] * E1[1], A[2] * E2[0] + A[3] * E2[1]];
    const M = [inv[0] * AE[0] + inv[1] * AE[2], inv[0] * AE[1] + inv[1] * AE[3], inv[2] * AE[0] + inv[3] * AE[2], inv[2] * AE[1] + inv[3] * AE[3]];
    const Mr = M.map((x) => Math.round(x));
    if (M.some((x, j) => Math.abs(x - Mr[j]) > 1e-6)) return;            // (it does not keep the torus: not held)
    const t = [inv[0] * Gi[2] + inv[1] * Gi[5], inv[2] * Gi[2] + inv[3] * Gi[5]].map((x) => x - Math.floor(x + 1e-12));
    list.push({ M: Mr, t, A, parts: v.t, p: v.p.slice() });
  });
  if (!list.length) return null;
  const kept = list.slice(0, 3);
  return { part, list: kept, key: uid + '|' + kept.map((g) => g.M.join(',') + '/' + g.t.map((x) => x.toFixed(6)).join(',') + '/' + g.parts).join(';') };
}

/**
 * The same law for a surface that is not flat (the hyperbolic plane, the sphere; fluid-hold-gl.js): each generator
 * g that costs time or moves a colour, as the motion g⁻¹ of the model in the frame of the fluid's piece (`G`, by
 * rows) and the parts of the period that g costs:
 *   { kind, part (seconds), key, list: [{ G, parts }…] }   (at most three generators; null if there is none)
 * On the hyperbolic plane the engine finds, for each place of its grid, where g⁻¹ takes it and which symmetry that
 * costs nothing brings that back into the fluid's piece; on the sphere, whose fluid holds the whole sphere, g⁻¹ is
 * used as it is.
 */
export function tcHoldCurved(kind, gens, images, part, uid = 0) {
  const list = [];
  gens.forEach((g, i) => {
    const v = images[i];
    if (!v || (!v.t && v.p.every((x, c) => x === c))) return;          // (costs nothing: the fluid's piece has it already)
    list.push({ G: invIso(kind, g.M), parts: v.t, p: v.p.slice() });
  });
  if (!list.length) return null;
  return heldTo(kind, part, list.slice(0, 3), uid);
}
const heldTo = (kind, part, list, uid) => ({ kind, part, list, uid, key: uid + '|' + kind + '|' + list.map((g) => g.G.map((x) => x.toFixed(7)).join(',') + '/' + g.parts).join(';') });

/** The same for a piece of the hyperbolic plane whose frame is not the surface's own: S carries that one into it, Si back (fluid-domain.js, openDomainH). */
export const tcHoldMoved = (h, S, Si) => heldTo(h.kind, h.part, h.list.map((g) => ({ ...g, G: mul3(mul3(S, g.G), Si) })), h.uid);

/**
 * Which copy of the surface's own piece the point x lies in: { g, f, vi } with x in g · (the piece), f the inverse
 * of g, and vi the number of g's value. (x in the coordinates of the fluid's domain.) A walk across the walls,
 * each step to the nearer copy of p0; on a flat surface whole slides of the lattice are taken off first.
 */
export function tcLocate(tc, x) {
  const N = tc.N, kind = tc.kind, walls = tc.walls;
  let f = I3, vi = 0, q;
  if (kind === 'H') q = [x[0], x[1], Math.hypot(1, x[0], x[1])];
  else if (kind === 'S') { const l = Math.hypot(x[0], x[1], x[2]) || 1; q = [x[0] / l, x[1] / l, x[2] / l]; } else {
    const L = tc.lat, o = tc.p0, dx = x[0] - o[0], dy = x[1] - o[1];
    const i = L ? Math.round(L.inv[0] * dx + L.inv[1] * dy) : 0, j = !L || L.frieze ? 0 : Math.round(L.inv[2] * dx + L.inv[3] * dy);
    q = [x[0], x[1], 1];
    if (i || j) {
      const sx = i * L.e1[0] + j * L.e2[0], sy = i * L.e1[1] + j * L.e2[1], oa = L.pa.length, ob = L.pb.length;
      q = [x[0] - sx, x[1] - sy, 1];
      f = slideE(-sx, -sy);
      vi = tc.mul[L.pa[((i % oa) + oa) % oa] * N + L.pb[((j % ob) + ob) % ob]];
    }
  }
  const p0 = tc.p0, tol = kind === 'E' ? 1e-9 * tc.scale * tc.scale : 0;
  for (let s = 0; s < 400; s++) {
    // (how near q is to p0, and whether a wall's copy of p0 is nearer: the larger this measure, the farther)
    let best = null, bd;
    if (kind === 'H') bd = q[2] * (1 - 1e-9);
    else if (kind === 'S') bd = -(q[0] * p0[0] + q[1] * p0[1] + q[2] * p0[2]) - 1e-12;
    else bd = (q[0] - p0[0]) * (q[0] - p0[0]) + (q[1] - p0[1]) * (q[1] - p0[1]) - tol;
    for (const wl of walls) {
      const w = wl.w;
      const d = kind === 'H' ? q[2] * w[2] - q[0] * w[0] - q[1] * w[1]
        : kind === 'S' ? -(q[0] * w[0] + q[1] * w[1] + q[2] * w[2])
        : (q[0] - w[0]) * (q[0] - w[0]) + (q[1] - w[1]) * (q[1] - w[1]);
      if (d < bd) { bd = d; best = wl; }
    }
    if (!best) break;
    const gi = best.gInv;
    q = apply3(gi, q);
    if (kind === 'H') q[2] = Math.hypot(1, q[0], q[1]);
    f = mul3(gi, f);
    vi = tc.mul[vi * N + best.vi];
  }
  return { g: invIso(kind, f), f, vi };
}

/**
 * The symmetries that carry the copy of the surface's piece that holds the point x into every copy: [{ M, vi }…],
 * the copy of the value 0 first. A jet at x (and whatever belongs to it) laid through each M stands once in every
 * copy, and the one through the M of value v is the home one's image by a symmetry of that value, whichever copy the
 * page drew it in.
 */
export function tcMoves(tc, x) {
  const loc = tcLocate(tc, x), out = [];
  for (let v = 0; v < tc.N; v++) out.push({ M: mul3(tc.reps[v], loc.f), vi: v });
  return out;
}

/**
 * The mirror of the surface that the point x stands nearest to, among the walls of the surface's own piece, and
 * how far: { vi (the mirror's value), dist } or null where the piece has no mirror for a wall. (x in that piece.)
 */
export function tcMirrorBeside(tc, x) {
  let best = null, bd = Infinity;
  for (const mr of tc.mirrors || []) {
    const d = 0.5 * moveOf(tc.kind, mr.M, x);
    if (d < bd) { bd = d; best = mr; }
  }
  return best ? { vi: best.vi, dist: bd } : null;
}

/**
 * A point well inside the piece that the walls bound (each wall the bisector of the origin and its `w`): of a grid
 * of points of the disc, the one farthest from every wall. The origin itself, a point chosen to be off every axis,
 * may stand close to one.
 */
function deepPoint(walls) {
  const slack = (q) => {
    let least = Infinity;
    for (const wl of walls) {
      const w = wl.w, k = Math.sqrt(Math.max(1e-300, 2 * (w[2] - 1)));
      // (the sine of the distance to the wall, on the origin's side: the wall's normal is (w − o) / |w − o|)
      const sd = -(w[0] * q[0] + w[1] * q[1] - (w[2] - 1) * q[2]) / k;
      if (sd < least) least = sd;
    }
    return least;
  };
  let far = 0;
  for (const wl of walls) far = Math.max(far, Math.acosh(Math.max(1, wl.w[2])));
  let best = [0, 0, 1], bs = slack(best);
  const G = 28, R = Math.min(3, 0.75 * far + 0.2);
  for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) {
    const x = (R * i) / G, y = (R * j) / G, r = Math.hypot(x, y);
    if (!(r > 0) || r > R) continue;
    const sh = Math.sinh(r) / r, q = [x * sh, y * sh, Math.cosh(r)], sl = slack(q);
    if (sl > bs) { bs = sl; best = q; }
  }
  return best;
}

/**
 * The view, kept on one copy. `T` carries the picture into the frame of the fluid's domain; the page builds it
 * from whichever tile is under the middle, and that tile changes by a whole symmetry now and then. When it does, the
 * copy the middle stands on is counted on by that symmetry's value, so the picture does not change. Gives T with the
 * copy's own element in front. (Hyperbolic surfaces: the plane and the sphere are never stood anew.)
 *
 * The count is kept on the domain's own `tc`; a domain built anew for the same assignment (a slider moved) is given
 * the count of the last one when it is planned (planOf).
 */
export function tcViewInto(tc, T) {
  const N = tc.N, tr = tc.track;
  let vi = 0;
  if (tr) {
    // (the new frame is the old one after a symmetry of the surface, and a small motion besides: which symmetry is
    // read off a point deep inside the surface's piece, where the small motion cannot carry it across a wall)
    const D = mul3(T, invIso('H', tr.T)), q = tc.deep || [0, 0, 1], home = tcLocate(tc, q), loc = tcLocate(tc, apply3(D, q));
    vi = tc.mul[tr.vi * N + tc.mul[home.vi * N + tc.inv[loc.vi]]];
  }
  tc.track = { T: Array.from(T), vi };
  return mul3(tc.reps[vi], T);
}

/** The colour number and the part of the period of the copy `vi`, for a thing whose own colour number at home is `c`. */
export const tcColorOf = (tc, vi, c = 0) => tc.vals[vi].p[c % tc.n];
export const tcPhaseOf = (tc, vi) => tc.vals[vi].t / tc.m;
