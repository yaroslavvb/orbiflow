// tc-kernel.js — a colouring and a timing of the surface's group, made into something the fluid can run on.
//
// The picture wanted: with φ the map from the group to pairs (a permutation of the colours, an offset in time),
//     ink(g x, t + τ(g) T) = σ(g) · ink(x, t)            for every g of the group.
// The symmetries that cost nothing, K = the kernel of φ, are a group of their own, and the fluid runs on ITS piece of
// surface: as many copies of the surface's own piece as φ has values. Each jet is laid once in each copy, in the
// colour and at the time its copy's value says. The engine itself is as it was: it is given a larger piece of
// surface, with more jets on it.
//
// A generator may also turn time round (tc-store.js, `rev`): its part in time is then t ↦ −t + τ(g) T, and the law is
//     ink(g x, ±t + τ(g) T) = σ(g) · ink(x, t),
// a space-time crystal's (Xu and Wu, arXiv:1703.03388). A value of φ then has a direction too ({ p, t, r }), the values
// multiply as motions of the period's circle (tc-group.js), and nothing else here changes: K is still what costs
// nothing, and a copy whose value turns time round runs its jets' round backwards (jets.js, clocks.js). What the fluid
// itself can be held to is the half of the group that keeps time's direction (heldSet). The other half it has another
// way: the jets of the copies that turn time round catch what those of the others blow, by a film of the last period
// (tcTurnOf, fluid-turn-gl.js).
//
// And time by itself may move the colours, without anything moving in space (tc-store.js, `step`):
//     ink(x, t + a beat) = ρˢ · ink(x, t),        ρ: every colour one on.
// His ask of Mon 28 Dec 2026, 18:27: "advancing by half a period, also rotates the colors". It needs no copy of the surface, for the flow has no
// colours: it comes round with every beat, and each blow of a jet is of the next colour. The period T of the law above is as many beats as it takes until the
// colours are back too, and what a copy does within a beat is told apart from what its offsets say (`flow` and `vals`: tc-group.js, flowValue).
//
// This module finds the generators (from the walls of the surface's own piece), checks an assignment, and gives
// fluid-domain.js what it needs to build the kernel's piece, and jets.js what it needs to lay the copies.
// Pure: no DOM, no WebGL.

import { ORIGIN, isBesideH, mulInto, tx } from './hyp.js';
import { invMove, isMark, markOf, modelOf } from './flat.js';
import { stepOf } from './tree.js';
import { wayTo } from './tile-locate.js';
import {
  I3, mul3, apply3, invIso, flipsIso, moveOf, fixOf, gapOf, inSteps, cayleyBall, cayleyBallBy, wordOf, mapBall, relationLatticeBy, latticeAdd, latticeHas, dirichletFaces, dirichletCell,
  standardGensBy, smallerSetsBy, rankBound, describeIso, imageOf, valKey, valMul, valInv, valIsId, flowValue, flowOf, permId, permShift, permCycles, permsWith, offsetsWith, offsetsFit, twistSums, turningsOf, wordText, reduceWord, gcd, mod,
} from './tc-group.js';
import { shapeOfKey, tcGet, tcImages, tcInfo, tcIsPlain, tcParse, tcText, tcSetInfo, tcLive, tcUid, tcRewrite, tcEffective, tcStep, tcBeats, TC_PERIOD } from './tc-store.js';
import { TURN_MAX_WALLS } from './tc-turn.js';
import { wallsTold } from './tc-walls.js';
import { inksCanCross } from './color-sym.js';
import { nowMs } from './browser.js';

/** Default bound on the number of copies of the surface's piece in the fluid's. */
export const TC_MAX_INDEX = 24;
// Bound the index of a wallpaper kernel, e.g. six permutations at six times.
const FLAT_MAX_INDEX = 36;
/** So many jets the piece has room for, all copies together, before jets.js leaves out some of those between the features. */
export const TC_MAX_JETS = 288;
// A compact hyperbolic piece can carry all 24 permutations of four
// colours at two independent times. The constructed piece still has
// to close and fit both the fluid grid and the wall table.
const COMPACT_H_MAX_INDEX = 48;
export function tcFluidLimit(base) {
  if (base.kind === 'H' && !base.hasFunnel && !base.allCusps?.length) return COMPACT_H_MAX_INDEX;
  return base.kind === 'E' && !base.frieze && !base.rosette ? FLAT_MAX_INDEX : TC_MAX_INDEX;
}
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

// (the surfaces whose links have the two generators that go equally far the other way round than the rule puts them, standardGens: ∗223,
//  in every browser, the torus, whose links say the sides of the square to five decimals, and ∗22(10), which is typed. Orbiflow Mini has
//  the three so too, mini/surface/presentation.js and wallpaper.js)
const OTHER_WAY = /^(S\|\*22(3|\(10\))|E\|o)(?![^#|])/;

// (the groups of the last few hyperbolic pieces, by their walls. The fluid makes its piece anew at each press on a chip
//  of the card, and it is the same piece to the bit: its generators, its relations and its smaller sets, 60 ms of work
//  on `oo` and 150 on `ooo` on an Intel Mac, were found again for each, until 23 Dec 2026)
const groups = new Map(), GROUPS_KEPT = 6;

/**
 * The group of a surface as the fluid's own domain `base` has it (not a kernel's): its point p0, the symmetries
 * across the walls of the piece round p0 (`faces`), and the standard generators. Kept on the domain; a hyperbolic
 * piece built again has the group it had.
 *   { kind, p0, scale, reach, els (E: the elements near p0, S: all; H: null), faces: [M…], std: [{ M, what, move }…],
 *     small: the smaller sets of generators, found: how far each of the two and the relations between `std` are found,
 *     walls: { all, own, whole }, the walls that the generators and their relations are read off (tc-walls.js): on the
 *     hyperbolic plane each of `faces` told to its last digits, and those that the fluid's piece lacks }
 */
export function tcGroup(base) {
  if (!base || base.tc) return null;
  if (base._tcGroup) return base._tcGroup;
  const kind = base.kind;
  let p0, scale = 1, far = Infinity, els = null, faces, walls = '';
  if (kind === 'H') {
    if (!base.walls || !base.walls.length) return null;
    p0 = [0, 0, 1];
    faces = base.walls.map((w) => Array.from(w.g));
    // (by its shape too: the fluid's piece of ff∗33∞ has the walls of that of ff∗4∞∞, to the last bit, and lacks those in which the two are not one)
    walls = `${shapeOfKey(base.key)} ${faces}`;
    if (groups.has(walls)) return keptOn(base, groups.get(walls));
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
    far = 12 * scale;
  } else return null;
  // (the standard generators are found when they are first asked for: the Clocks with no assignment on need the
  // walls alone, and on a surface of handles the generators took a third of a second to find, `ooo`, or most of
  // one, `oooo`: every step of a slider there waited that long for a print that never read them. The relations and the
  // smaller sets too; or each a step at a time before anybody asks, tcAhead, and it is gone on with from there)
  let told = null, slides = null;
  const found = {}, grp = {
    kind, p0, scale, els, faces, rows: new Map(), words: null, found,
    get walls() { return (told ||= base.geo ? wallsTold(base) : { all: faces, own: faces.map((_, i) => i), whole: true }); },
    get reach() { return kind === 'H' ? reachOf(grp) : far; },
    get std() { return found.std.get(); }, get small() { return found.small.get(); },
    get slides() { return (slides ||= slidesOf(grp, base)); },
  };
  found.std = inSteps((function* () { return yield* standardGensBy(kind, p0, ownWalls(grp), { scale, reach: grp.reach, otherWay: OTHER_WAY.test(base.key), told: grp.walls }); })());
  found.rows = inSteps(rowsBy(grp));
  found.small = inSteps(smallBy(grp, base.tcSig || ''));
  if (walls) {
    groups.set(walls, grp);
    if (groups.size > GROUPS_KEPT) groups.delete(groups.keys().next().value);
  }
  return keptOn(base, grp);
}
/** The motions across the sides of the group's piece, each once. */
export const ownWalls = ({ walls: { all, own } }) => own.map((i) => all[i]);
/** How far a walk over the words goes on the hyperbolic plane: by the farthest of those walls. */
const reachOf = (grp) => Math.min(13, 2.5 * Math.max(...ownWalls(grp).map((M) => moveOf('H', M, grp.p0))) + 2);
const keptOn = (base, grp) => { Object.defineProperty(base, '_tcGroup', { value: grp, enumerable: false, writable: true }); return grp; };

/**
 * Each wall of the surface's piece in the letters of the standard generators (null for one that was not found). They are
 * walked over, the nearest words first, and the walk ends as soon as it has the walls. Where it has not within 2000
 * elements, a wall is a product of two that it came to, which is twice as many letters as it has walked: on `oof`, two
 * handles and a funnel, and here and there along a slider of ∞∞∞∞, oo or o2222, the last wall did not come within 8000,
 * and the card then said that the generators did not reach every wall. It said so too of oooo and of seven handles with a
 * Length at its end, until Sun 27 Dec 2026: there a wall is up to 13.9 away and the walk ended at 13, so one more goes as
 * far as the walls are. In steps.
 */
function* wallWordsBy(grp) {
  const { all } = grp.walls, far = Math.max(...all.map((M) => moveOf(grp.kind, M, grp.p0))) + 0.1, tries = [[2000, grp.reach], [8000, grp.reach], ...(far > grp.reach ? [[8000, far]] : [])];
  let words = grp.words;
  for (const [most, reach] of words ? [] : tries) {
    const had = words, ball = yield* cayleyBallBy(grp.kind, grp.p0, grp.std.map((g) => g.M), {
      maxDepth: grp.kind === 'S' ? 60 : 12, maxCount: most, reach, scale: grp.scale, want: all, tell: grp.walls.tell, words: true,
    });
    words = all.map((M, i) => {
      if (had && had[i]) return had[i];
      if (ball.wantIdx[i] >= 0) return wordOf(ball, ball.wantIdx[i]);
      const left = ball.left(M);
      for (let e = 1; e < ball.n; e++) { const rest = left(e); if (rest >= 0) return wordOf(ball, e).concat(wordOf(ball, rest)); }
      return null;
    });
    if (words.every(Boolean)) break;
  }
  return (grp.words = words);
}

const wallWords = (grp) => inSteps(wallWordsBy(grp)).get();

/** The same for a piece, by its walls' order (for the checks: the product of each word is the wall). */
export const tcWallWords = (base) => { const grp = tcGroup(base); return grp && wallWords(grp).slice(0, grp.faces.length); };

/** Whether a motion is the one that moves nothing, to within `tol` in each of its entries (a plane's slide by `scale`). */
const isNothing = (kind, D, tol, scale = 1) => {
  for (let i = 0; i < 9; i++) {
    if (!(Math.abs(D[i] - I3[i]) <= tol * (kind === 'E' && (i === 2 || i === 5) ? Math.max(1, scale) : 1))) return false;
  }
  return true;
};

/**
 * The relations of the surface's group, read off its piece round p0 (Poincaré's theorem of the polygon): the symmetry
 * across a wall and the one across the wall it is paired with undo one another; and round each corner of the piece
 * the copies that meet there are walked through, wall by wall, until the walk is home. With the walls said in the
 * standard generators' letters, and each standard generator being the wall it is, these are all the relations there
 * are: every other is made of them. Each is a word in the standard generators.
 *
 * Why not the relations a ball of the group shows alone (tcRows, tcChecker): a ball of a few thousand elements does
 * not reach round a long relation. On 33∗23 a relation of eighteen letters holds the two mirrors' offsets together,
 * and neither ball closed it: a half of the period for one mirror alone went through, with no time turned round at
 * all. On a torus with two cone points, o33, the relation that the handle's two slides and a turn make between them
 * has fifteen letters, and the checker's ball did not close it: for offsets that only add up it says no more than
 * the turn's own order, but where a slide turns time round it says more, and offsets that break it went through
 * (24 of the 1260 assignments in 2, 3, 4 and 6 parts).
 *
 *   { words, whole }   whole: every wall has its word, and no corner was missed, nor a wall: the generators make all of
 *                      the group. (Not where the fluid's piece of a hyperbolic surface is open, for a wall stands too far
 *                      off: tc-walls.js. A sphere's piece can reach beyond the chart; its ball is the whole group.)
 */
export const tcRelations = (base) => { const grp = tcGroup(base); return grp ? relationsOf(grp) : { words: [], whole: false }; };
function relationsOf(grp) {
  if (grp.rels) return grp.rels;
  const { kind, std, walls } = grp, F = ownWalls(grp), nothing = nothingOf(grp, F), { mate, rounds, whole } = walls.mate ? walls : roundsBy(grp, F, nothing), said = wallWords(grp), of = walls.own.map((at) => said[at]), words = [];
  const cat = (list) => { const out = []; for (const w of list) { if (!w) return null; for (const x of w) out.push(x); } return out; };
  const add = (w) => { if (w && w.length) words.push(w); };
  // a wall and its partner
  mate.forEach((j, i) => { if (j >= i) add(cat([of[i], of[j]])); });
  // each standard generator is a wall
  const isOne = (M, X) => (kind === 'H' ? isOneH(M, X) : nothing(mul3(invIso(kind, M), X)));
  const at = std.map(({ M }) => F.findIndex((X) => isOne(M, X)));
  at.forEach((i, g) => { const w = of[i]; if (w && !(w.length === 1 && w[0][0] === g && w[0][1] === 1)) add(w.concat([[g, -1]])); });
  // the corners
  for (const word of rounds) add(cat(word.map((i) => of[i])));
  return (grp.rels = { words, whole: whole && walls.whole && of.every(Boolean) && !at.includes(-1) });
}

/** Whether two motions of the hyperbolic plane that a group has are one. */
const isOneH = (M, X) => isBesideH(M[2], M[5], X[2] - M[2], X[5] - M[5], 1e-6) && flipsIso('H', M) === flipsIso('H', X);
/** Whether a product of the motions across the walls F is nothing: another symmetry carries p0 a wall away at the least, and its entries are then that far from nothing's. */
function nothingOf({ kind, p0, scale }, F) {
  let least = Infinity;
  for (const M of F) least = Math.min(least, moveOf(kind, M, p0));
  const tol = kind === 'E' ? 1e-6 : 0.05 * Math.min(1, Math.sinh(Math.max(0, least)));
  return (D) => isNothing(kind, D, tol, scale);
}

/**
 * What the sides of the piece of a flat surface, a round one or a tube say of the group: { mate, rounds, whole }, as of the other hyperbolic ones (tc-walls.js, groupOf). `rounds` has a corner once for each of the piece's own that
 * it is. By the products of the motions, which lead nowhere far there.
 */
function roundsBy({ kind, p0 }, F, nothing) {
  const nF = F.length, mate = F.map((M) => F.findIndex((X) => nothing(mul3(M, X)))), flips = F.map((M) => flipsIso(kind, M)), rounds = [];
  // (the sides of the piece in order round it, a wall each; the chart's own far edges left out)
  const cell = dirichletCell(kind, p0, F, true), side = [];
  if (cell) {
    const P = cell.poly, own = cell.own, n = P.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (own[i] < 0 || Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) < 1e-9) continue;
      if (side.length && side[side.length - 1] === own[i]) continue;
      side.push(own[i]);
    }
    if (side.length > 1 && side[0] === side[side.length - 1]) side.pop();
  }
  const at = new Array(nF).fill(-1), nS = side.length;
  side.forEach((b, e) => { at[b] = e; });
  for (let u0 = 0; u0 < nS && nS > 1; u0++) {
    // (round the corner between the sides u0 − 1 and u0, across u0 first: in each copy the corner is one of the
    //  piece's own, `u`, and the walk goes on across the other side there; `d`: which way round, in that copy)
    let u = u0, d = 1, G = I3.slice();
    const walk = [];
    for (let step = 0; step < 720; step++) {
      const e = (((d > 0 ? u : u - 1) % nS) + nS) % nS, b = side[e], bp = mate[b];
      if (bp < 0 || at[bp] < 0) break;
      walk.push(b);
      G = mul3(G, F[b]);
      const ep = at[bp];
      if (flips[b]) { u = d > 0 ? ep : ep + 1; d = -d; } else u = d > 0 ? ep + 1 : ep;
      u = ((u % nS) + nS) % nS;
      if (u === u0 && d === 1 && nothing(G)) { rounds.push(walk); break; }
      // (no corner there: the walk runs off, out along a funnel)
      if (!(Math.abs(G[0]) < 1e7 && Math.abs(G[8]) < 1e7)) break;
    }
  }
  return { mate, rounds, whole: !mate.includes(-1) && !at.includes(-1) && new Set(side).size === side.length };
}

// (the surfaces on which a long search found no smaller set, and those on which one was found: a search that ran to
// its bound is not made again on the same surface reshaped, unless that surface has given a smaller set before)
const noSmall = new Set(), someSmall = new Set();

/** The smaller sets of generators of a surface, looked for once on each piece. In steps. */
function* smallBy(grp, sig) {
  // (no use looking where the maps into Z/p already ask for every generator: a torus, ∗2222, a surface of handles)
  const k = grp.std.length, least = k >= 2 && k <= 5 ? rankBound(grp.found.rows.get(), k) : k;
  if (!(least < k) || (sig && noSmall.has(sig))) return [];
  const stats = {}, small = yield* smallerSetsBy(grp.kind, grp.p0, grp.std.map((g) => g.M), { scale: grp.scale, reach: grp.reach, max: 1, stats, tell: grp.walls.tell });
  if (sig && small.length) someSmall.add(sig);
  else if (sig && stats.capped && !someSmall.has(sig)) noSmall.add(sig);
  return small;
}

/**
 * One step more of what the card asks first of a piece: its generators, the relations between them, its smaller sets.
 * Whether there was one to make.
 */
export function tcAhead(base) {
  const grp = tcGroup(base);
  return !!grp && [grp.found.std, grp.found.rows, grp.found.small].some((part) => part.on());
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
  for (const s of grp.small) {
    sets.push(named(s.mats.map((M, i) => ({ M, what: describeIso(grp.kind, M), move: moveOf(grp.kind, M, grp.p0), word: s.words[i] }))));
  }
  return sets;
}

/**
 * The text of an assignment by the standard generators, whichever set it is said in: the same at every wall. It is for Orbiflow Mini, which knows no others (page-url.js), and no colours that are permuted otherwise than all by so many places: those are
 * left out. std: what the standard ones do, where that is known already (tcTextOn).
 */
export function tcStandardText(base, a, std = tcCheck(base, a.set, tcImages(a), a.m).std) {
  if (!std) return tcText(a);
  const goRound = std.every(({ p }) => p.every((x, c) => x === (c + p[0]) % p.length));
  return tcText({ ...a, set: 0, generic: false, n: goRound ? a.n : 1, col: std.map((v) => v.p[0]), perms: [], time: std.map((v) => v.t), rev: std.map((v) => (v.r ? 1 : 0)) });
}
/**
 * The motions across the walls of a hyperbolic surface's piece in the order in which they stand round its middle. By these the two apps tell one another an assignment, "w_" before its text and an entry for each wall: Orbiflow Mini has the same cell to the last
 * wall, but on three in five of the surfaces that somebody may type it lists other generators than this page (mini/time-color.js, byWalls).
 */
const roundPiece = (grp) => ownWalls(grp).map((M) => ({ M, at: Math.atan2(M[5], M[2]) })).sort((a, b) => a.at - b.at);
/**
 * What the plan `tc` does, for Orbiflow Mini, on the piece `base` of the surface as its sliders have it elsewhere, and its cuts (`link`: tcPlan): there the generators stand in another order, or are other ones. By the walls of that piece, or by its generators
 * where these are the same in both apps. { text, copy }: the assignment and the copy that the view stands on there (tcCopyWord). Asking changes nothing. No text where the one piece cannot be laid over the other.
 */
export function tcTextOn(tc, base, link) {
  // (a tube has its one or two generators in one order however long it is. And what has no piece for the fluid, a rosette of many cells, has no slider)
  const as = !base || (tc.kind === 'H' && !link.frames) ? tc : null, byWalls = !as && tc.kind === 'H', list = link && tcStanding(link.st), own = list?.get(tc.uid), cut = own?.by ? own : null, from = cut?.tc ?? tc;
  let is = as;
  try { if (!as) { const grp = tcGroup(base); is = carryOver(from, base, grp, link, cut, byWalls ? roundPiece(grp) : grp.std); } } catch { /* as where it cannot */ }
  const text = is ? tcStandardText(base, { ...tcEffective(), step: 0 }, is.std) : '';
  return { text: text && byWalls ? 'w_' + text : text, copy: cut ? (is ? wordOfCopy(from.vals[is.stands]) : '') : tcCopyWord(list, tc) };
}
/** An assignment that is told so, by the standard generators of `base`: each of them is one of the walls. Null where it is told for other walls. */
export function tcOfWalls(base, text) {
  const a = tcParse(text.replace(/^w_/, '')), grp = base && tcGroup(base);
  if (!a || !grp) return null;
  const round = roundPiece(grp), at = grp.std.map(({ M }) => round.findIndex(({ M: X }) => isOneH(M, X))), of = (list) => (list.length ? at.map((i) => list[i]) : []);
  return at.includes(-1) || [a.col, a.time].some((l) => l.length && l.length !== round.length) ? null : { ...a, col: of(a.col), time: of(a.time), rev: of(a.rev) };
}

/**
 * The two shortest slides that make the lattice of e1 and e2: first the one that lies nearer to level, to the right, then the other, up. Where several pairs are as short it is the one whose first is the most level, and of two mirror
 * images the one that is turned farther against the clock: so among triangles the two are a third of a turn apart, as in the crystallographers' tables. They are told by how they lie and not by which is the shorter, for those two
 * change places as a slider goes over the square, where `2222` opens.
 */
export function shortSlides(e1, e2) {
  const steps = [-2, -1, 0, 1, 2], all = steps.flatMap((i) => steps.map((j) => ({ i, j, x: i * e1[0] + j * e2[0], y: i * e1[1] + j * e2[1] })));
  const size = Math.hypot(...e1), near = 1e-4;       // (a shape that an address says to five decimals has the two that it had)
  let best = null;
  for (const a of all) for (const b of all) {
    if (!(a.x > near * size && b.y > near * size) || Math.abs(a.i * b.j - a.j * b.i) !== 1) continue;
    const turn = Math.atan2(a.y, a.x), by = [(a.x * a.x + a.y * a.y + b.x * b.x + b.y * b.y) / (size * size), Math.abs(turn), -turn - Math.atan2(b.y, b.x)];
    const at = best ? by.findIndex((v, k) => Math.abs(v - best.by[k]) > near) : 0;
    if (at >= 0 && (!best || by[at] < best.by[at])) best = { by, two: [[a.x, a.y], [b.x, b.y]] };
  }
  return best.two;
}
/** The translations of a flat surface that its card lists, each with its word in the standard generators: a wallpaper's two (shortSlides), a strip's one. None on a rosette and on a ball, which have no such motion, and none on the hyperbolic plane. */
function slidesOf({ kind, p0, scale, std }, base) {
  const ways = kind !== 'E' || base.rosette ? [] : base.frieze ? [base.e1] : shortSlides(base.e1, base.e2);
  if (!ways.length) return [];
  const want = ways.map(([x, y]) => slideE(x, y)), reach = 3 * Math.max(scale, ...ways.map((v) => Math.hypot(...v)));
  const ball = cayleyBall(kind, p0, std.map((g) => g.M), { maxDepth: 12, maxCount: 3000, reach, scale, want, words: true });
  return want.map((M, i) => ({ M, what: describeIso(kind, M), move: moveOf(kind, M, p0), at: ball.wantIdx[i] })).filter(({ at }) => at >= 0).map(({ at, ...g }) => ({ ...g, word: wordOf(ball, at) }));
}

const WITH_SLIDES = 8;
/**
 * The set `set` as the card lists it, with the surface's translations behind its generators (his note of Thu 31 Dec 2026, 21:00, of 4∗2: "this is the case for all wallpapers. So in my color and time symmetries, also add the
 * translation generators"). To all that takes a set here it is one like the others, with members more than it needs: so what a translation can have, which way its time can run and what makes way for it are read off the relations, as
 * for any generator. The store and the address know the set alone, and what a translation has follows from that (tcListValues).
 */
export const withSlides = (set) => set + WITH_SLIDES;
/** How a set and the standard one are told by each other: { mats, words: its members in the standard generators, back: these in its own, own: how many of its members are generators }. Null for the standard one, which is told by itself. */
function setOf(base, grp, set) {
  if (set < WITH_SLIDES) return set ? grp.small[set - 1] : null;
  const list = tcGens(base, set), its = set - WITH_SLIDES, { back, mats } = its ? grp.small[its - 1] : { back: grp.std.map((_, i) => [[i, 1]]), mats: grp.std };
  return { mats: list.map((g) => g.M), words: list.map((g) => g.word), back, own: mats.length };
}
/** The values of all that such a list has, by those of the set's own generators, `images`. */
export function tcListValues(base, set, images, m) {
  const { words, back, own } = setOf(base, tcGroup(base), withSlides(set)), std = back.map((w) => valueOfWord(w, images, m));
  return words.map((w, i) => (i < own ? images[i] : valueOfWord(w, std, m)));
}

/**
 * The relations of such a list, for permsWith (tc-group.js): the group's, that each translation is its word, and what each generator makes of a translation by how it turns the plane. (The last follow from the others, but without them
 * the search is long: twenty thousand tries on `4∗2` with six colors, and some sixty with them)
 */
function listedWords(base, grp, set) {
  const { words, back } = setOf(base, grp, set), list = tcGens(base, set), undo = (w) => w.map(([g, s]) => [g, -s]).reverse(), say = (w) => w.flatMap(([g, s]) => (s > 0 ? back[g] : undo(back[g])));
  const slides = list.flatMap((g, i) => (g.what.type === 'slide' ? [{ i, v: g.what.dir }] : [])), [a, b] = slides, times = (i, by) => Array.from({ length: Math.abs(Math.round(by)) }, () => [i, Math.sign(by)]);
  const cross = ([x, y], [u, v]) => x * v - y * u, along = (v) => (b ? [...times(a.i, cross(v, b.v) / cross(a.v, b.v)), ...times(b.i, cross(a.v, v) / cross(a.v, b.v))] : times(a.i, v[0] / a.v[0]));
  const out = [...orderWords(grp.kind, grp.std.map((g) => g.M)).map(({ w, n }) => Array.from({ length: n }, () => w).flat()), ...tcRelations(base).words].map(say);
  words.forEach((w, i) => out.push([[i, -1], ...say(w)]));
  list.forEach(({ M }, g) => { for (const { i, v: [x, y] } of slides) if (i !== g) out.push([[g, 1], [i, 1], [g, -1], ...undo(along([M[0] * x + M[1] * y, M[3] * x + M[4] * y]))]); });
  return out.sort((v, w) => v.length - w.length).map((w) => w.map(([g, s]) => 2 * g + (s < 0 ? 1 : 0)).reverse());
}

/** The generators of the set `set` (0 the standard one; or with the translations behind them, withSlides), or null. Asking for the standard set does not look for smaller ones. */
export function tcGens(base, set = 0) {
  const grp = tcGroup(base);
  if (!grp) return null;
  if (set >= WITH_SLIDES) {
    // (none that the set has already: `o` has two of its own, `∗∗` the one along its mirrors, or that one backwards)
    const own = tcGens(base, set - WITH_SLIDES) || [], has = own.filter((g) => g.what.type === 'slide').map((g) => g.what.dir), isOwn = ({ what: { dir: [x, y] } }) => has.some(([u, v]) => Math.min(Math.hypot(x - u, y - v), Math.hypot(x + u, y + v)) < 1e-6 * grp.scale);
    return [...own, ...(has.length < grp.slides.length ? grp.slides.filter((g) => !isOwn(g)) : [])].map((g, i) => ({ ...g, name: LETTERS[i] }));
  }
  if (!set) return grp.std.map((g, i) => ({ M: g.M, what: g.what, move: g.move, word: [[i, 1]], name: LETTERS[i] }));
  return tcGenSets(base)[set] || null;
}

/**
 * The relations that single generators and pairs of them show by what they are: a turn by 1/n, n times, is nothing. As words with a count. `tell`: how a product of two is told again (tc-walls.js), for of two far ones no digit of the
 * angle is left. And where the two lead more than 14 units off together it is left out: what they make is said by the piece's corners, tcRelations. (Two mirrors of `∗4243∗8348` were a 569th of a turn)
 */
export function orderWords(kind, gens, tell = null) {
  const out = [], k = gens.length, told = (M) => { const T = tell(M); return T && T[8] < 1e6 ? T : null; };
  const take = (M0, w) => {
    const M = w.length > 1 && tell ? told(M0) : M0;
    if (!M) return;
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

/** The rows of the standard generators (tcRows says of what). `signs`: +1 for each, and −1 for one that turns time round. In steps. */
function* rowsBy(grp, signs = null) {
  const basis = [], mats = grp.std.map((g) => g.M), k = mats.length;
  yield* wallWordsBy(grp);
  const { words, whole } = relationsOf(grp);
  // (where the walls are told, tc-walls.js, the piece's corners say all the relations there are: no ball is made to look for them. On 586 surfaces the rows were the same, and a ball of six thousand took half of what the card asks)
  if (!whole || !grp.walls.mate) {
    const ball = yield* cayleyBallBy(grp.kind, grp.p0, mats, { maxDepth: grp.kind === 'S' ? 40 : 9, maxCount: 6000, reach: grp.reach, scale: grp.scale, tell: grp.walls.tell });
    for (const v of yield* relationLatticeBy(ball, signs)) basis.push({ piv: v.findIndex((x) => x), v });
    for (const { w, n } of orderWords(grp.kind, mats, grp.walls.tell)) {
      latticeAdd(basis, signs ? twistSums(Array.from({ length: n }, () => w).flat(), signs, k).c : twistSums(w, null, k).c.map((x) => x * n));
    }
  }
  // (and the relations the piece itself shows, tcRelations: a ball does not reach round the long ones. One that the
  //  rows have already is not put to them again: where nothing was missing they stay as they were)
  for (const w of words) {
    const v = twistSums(w, signs, k).c;
    if (!latticeHas(basis, v)) latticeAdd(basis, v);
  }
  return basis.map((r) => r.v);
}

/**
 * The lattice of relations between a set of generators, counted off (tc-group.js, relationLattice): offsets d fit
 * the group when r · d = 0 (mod n) for every row r. For the standard set: from the corners of the piece (tcRelations), and
 * where those may not be all, from a ball of the group and from what the generators and their products are. For a
 * smaller set: the standard set's rows, carried over by the words that give each set in the other's letters. Rows of k numbers.
 *
 * `rev`: which generators of the set turn time round (tc-store.js; nothing, or none: the rows above). The rows are then
 * those of the offsets in time under these turnings: a word's offset is made of its letters' with a sign for each,
 * minus after a part of the word that turns time round (tc-group.js, twistSums), and so a mirror that turns time
 * round may have any offset, where one that does not has a half of the period at most. The turnings themselves must
 * fit the plain rows in Z/2 (tcTurnings lists those that do): for others the rows mean nothing.
 */
export function tcRows(base, set = 0, rev = null) {
  const grp = tcGroup(base);
  if (!grp) return [];
  const turned = Array.isArray(rev) && rev.some(Boolean);
  if (!set && !turned) return grp.found.rows.get();
  const key = turned ? set + '|' + rev.map((x) => (x ? 1 : 0)).join('') : set;
  if (grp.rows.has(key)) return grp.rows.get(key);
  const sg = (list) => list.map((x) => (x ? -1 : 1));
  let rows;
  if (!set) rows = inSteps(rowsBy(grp, sg(Array.from({ length: grp.std.length }, (_, i) => rev[i])))).get();
  else {
    const basis = [], small = setOf(base, grp, set);
    if (!small) return [];
    const k = grp.std.length, ks = small.mats.length;
    // (each standard generator is a word in the set's, and turns time round as that word does)
    const sSmall = turned ? sg(Array.from({ length: ks }, (_, i) => rev[i])) : null;
    const back = small.back.map((w) => twistSums(w, sSmall, ks));
    const sStd = sSmall ? back.map((b) => b.sign) : null;
    const W = small.words.map((w) => twistSums(w, sStd, k).c), B = back.map((b) => b.c);   // W: ks × k, B: k × ks
    for (const r of tcRows(base, 0, sStd && sStd.map((x) => (x < 0 ? 1 : 0)))) latticeAdd(basis, Array.from({ length: ks }, (_, i) => r.reduce((a, x, j) => a + x * B[j][i], 0)));
    for (let i = 0; i < ks; i++) latticeAdd(basis, Array.from({ length: ks }, (_, l) => W[i].reduce((a, x, j) => a + x * B[j][l], 0) - (i === l ? 1 : 0)));
    rows = basis.map((r) => r.v);
  }
  grp.rows.set(key, rows);
  if (grp.rows.size > 80) grp.rows.delete([...grp.rows.keys()].find((x) => typeof x === 'string'));
  return rows;
}

/**
 * Every way the generators of a set can turn time round: { list, all, total } (tc-group.js, turningsOf), each of the
 * list a 0 or 1 for each generator, the one that turns nothing first. They are the maps of the group into Z/2: a
 * turn by an odd part of a round can never turn time round, and what is a product of two that do, does not.
 */
export function tcTurnings(base, set = 0, most = 64) {
  const gens = tcGens(base, set);
  if (!gens) return { list: [], all: true, total: 0 };
  return turningsOf(tcRows(base, set), gens.length, most);
}

/** Whether these turnings are some map of the group into Z/2 (the generators of the set `set`). */
export function tcTurnsFit(base, set, rev) {
  const gens = tcGens(base, set);
  return !!gens && offsetsFit(tcRows(base, set), Array.from({ length: gens.length }, (_, i) => (rev && rev[i] ? 1 : 0)), 2);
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
  const grp = tcGroup(base), gens = tcGens(base, set), small = set && gens ? setOf(base, grp, set) : null;
  const mats = grp ? grp.std.map(g => g.M) : [], orders = grp ? orderWords(grp.kind, mats, grp.walls.tell) : [];
  return (images, m) => {
    if (!grp || !gens || images.length !== gens.length) return { ok: false, bad: 'the generators are not these', std: null };
    const n = images.length ? images[0].p.length : 1;
    let std = images;
    if (small) {
      // (a smaller set: each standard generator is a word in it, and has that word's value; the set's own members,
      // words in the standard ones, must then come out with the values they were given)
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
    // (the relations the piece itself shows, tcRelations: the ball below does not reach round the long ones. On 33∗23
    //  a half of the period for one mirror alone went through it, against a relation of eighteen letters)
    const { words, whole } = tcRelations(base);
    for (const w of words) {
      if (!valIsId(valueOfWord(w, std, m))) return { ok: false, bad: said(reduceWord(w)) + ' would not come back to where it began', std: null };
    }
    // (and where its corners say them all, rowsBy, no ball is made: it was most of the first press on a color)
    if (whole && grp.walls.mate) return { ok: true, bad: '', std };
    let ball = grp._checkBall;
    if (!ball) {
      ball = cayleyBall(grp.kind, grp.p0, mats, { maxDepth: grp.kind === 'S' ? 40 : 8, maxCount: 5000, reach: grp.reach, scale: grp.scale, tell: grp.walls.tell });
      grp._checkBall = ball;
    }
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
export function tcMend(base, set, images, m, gen, { most = 720, tries = 60000, checks = 240, ms = 120, check = null } = {}) {
  const grp = tcGroup(base), gens = tcGens(base, set), k = images.length;
  if (!grp || !gens || k !== gens.length || !(gen >= 0 && gen < k)) return { ok: false, sure: false };
  const verify = check || tcChecker(base, set), small = setOf(base, grp, set), own = small?.own ?? k;
  // (a translation behind the generators follows from them, unless it is the one that was set)
  if (own < k) images = tcListValues(base, set - WITH_SLIDES, images, m).map((v, i) => (i === gen ? images[i] : v));
  const first = verify(images, m);
  if (first.ok) return { ok: true, perms: images.map((v) => v.p.slice()), moved: 0, changed: [] };
  const n = images[0].p.length, mats = grp.std.map((g) => g.M);
  const orders = orderWords(grp.kind, mats, grp.walls.tell), id = { p: permId(n), t: 0 };
  // (what the generators and their products of two show by what they are: cheap, and no set that fails it fits)
  const quick = (vals) => {
    let std = vals;
    if (small) {
      std = small.back.map((w) => valueOfWord(w, vals, m));
      for (let i = 0; i < k; i++) {
        const v = valueOfWord(small.words[i], std, m);
        if (i >= own && i !== gen) vals[i] = v; else if (valKey(v) !== valKey(vals[i])) return false;
      }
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
  for (let i = 0; i < own; i++) if (i !== gen) others.push(i);
  const changedIn = (perms) => others.filter((i) => perms[i].some((x, c) => x !== images[i].p[c]));
  const lists = others.map((i) => permLevels(images[i].p, most)), whole = lists.every((l) => l.all);
  const deepest = lists.reduce((a, l) => a + l.levels.length - 1, 0);
  const t0 = nowMs();
  let tried = 0, checked = 0, cut = false;
  const vals = images.map((v) => ({ ...v, p: v.p.slice() }));
  // (every way of spending `left` transpositions on the generators from `at` on, the earlier ones spending the
  //  least; each set that fits the group is kept, with how many values its map has)
  let fits = [];
  const spend = (at, left) => {
    if (cut) return;
    if (at === others.length) {
      if (left) return;
      if (++tried > tries || (tried % 256 === 0 && nowMs() - t0 > ms)) { cut = true; return; }
      if (!quick(vals)) return;
      if (++checked > checks) { cut = true; return; }
      if (!verify(vals, m).ok) return;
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
      return { ok: true, perms: best.perms, moved: D, changed: changedIn(best.perms) };
    }
  }
  // (there were too many to try. On a list with translations it is then some that fit, as near to what is on as they come: permsWith comes to its end there)
  const some = set >= WITH_SLIDES && !(whole && !cut) ? permsWith(listedWords(base, grp, set), k, n, gen, images[gen].p, images.map((v) => v.p), 5000) : null;
  return some ? { ok: true, perms: some, changed: changedIn(some) } : { ok: false, sure: whole && !cut };
}

/** Cycle lengths (>= 2, sorted descending) of a permutation, plus its order and parity (1 = odd, 0 = even). */
function permShape(p) {
  const n = p.length, seen = new Array(n).fill(false), lens = [];
  let order = 1, parity = 0, moved = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i] || p[i] === i) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; len++; }
    lens.push(len);
    order = (order / gcd(order, len)) * len;
    parity ^= (len - 1) & 1;
    moved += len;
  }
  lens.sort((a, b) => b - a);
  return { key: lens.join(',') || 'id', lens, order, parity, moved };
}

/**
 * Valid color permutations of `n` colors for generator `gen` of `base` (in generator set `set`).
 * Because conjugating any homomorphism φ: G → S_n by any σ ∈ S_n produces another homomorphism sending g_gen
 * to σ φ(g_gen) σ⁻¹, validity depends ONLY on a permutation's cycle type (at most 2..22 partitions for n = 2..8).
 * Returns an ordered array of permutations (simplest first: identity, transpositions, double transpositions, 3-cycles, ...),
 * capped at `cap` (default 40), always including valid cyclic shifts.
 * His notes of Mon 14 Dec 2026, 15:11 & 20:56: "In the 'Any Permutation,' I need a compact selector which gives me
 * a list of valid permutations ... when I click any permutation, I should get a choice between valid permutations."
 */
export function tcValidPerms(base, set, n, gen, { cap = 40, ms = 60 } = {}) {
  const grp = tcGroup(base), gens = tcGens(base, set);
  const id = permId(n);
  if (!grp || !gens || !(gen >= 0 && gen < gens.length) || !(n >= 2)) return [id];
  const mKey = `${set || 0}|${n}|${gen}|${cap}`;
  if (!grp.validPerms) grp.validPerms = new Map();
  if (grp.validPerms.has(mKey)) return grp.validPerms.get(mKey).map((p) => p.slice());

  const k = gens.length, g = gens[gen], w = g.what;
  const gOrd = w.type === 'mirror' ? 2 : ((w.type === 'turn' || w.type === 'roto') && w.order > 0 ? w.order : 0);
  const rows = tcRows(base, set), zero = new Array(k).fill(0);
  const canOdd = !!offsetsWith(rows, zero, 2, gen, 1);
  const check = tcChecker(base, set);
  // (a list with translations: whether a permutation can be had is found out to the end there, and in no time. By the clock of 60 ms one of four colors on a translation of `2222` was missed)
  const words = set >= WITH_SLIDES ? listedWords(base, grp, set) : null, near = gens.map(() => id);
  const t0 = nowMs();

  // Enumerate candidate permutations ordered by transposition distance from identity, then simplest cycle shape.
  const { levels } = permLevels(id, n <= 5 ? 120 : 320);
  const seen = new Set(), cands = [];
  const pushCand = (p, dist) => {
    const pk = p.join('.');
    if (seen.has(pk)) return;
    seen.add(pk);
    const sh = permShape(p);
    if (gOrd && gOrd % sh.order !== 0) return;
    if (sh.parity && !canOdd) return;
    cands.push({ p, dist, sh, cyc: permCycles(p) });
  };
  levels.forEach((lv, d) => { for (const p of lv) pushCand(p, d); });
  // Ensure every cyclic shift of n colors is considered even when n >= 6 and BFS capped before (1 2 ... n).
  for (let d = 1; d < n; d++) {
    const p = permShift(n, d), sh = permShape(p);
    pushCand(p, sh.moved - sh.lens.length);
  }
  cands.sort((a, b) => a.dist - b.dist || (a.sh.lens[0] || 0) - (b.sh.lens[0] || 0) || a.sh.moved - b.sh.moved || (a.cyc < b.cyc ? -1 : a.cyc > b.cyc ? 1 : 0));

  // Decide validity once per cycle type (conjugacy class).
  const typeOk = new Map([['id', true]]);
  const isTypeValid = (cand) => {
    const tk = cand.sh.key;
    if (typeOk.has(tk)) return typeOk.get(tk);
    // Abelian witness: if G -> Z/r sends gen -> 1, sending j -> p^(d[j]) is an exact homomorphism into <p>.
    if (offsetsWith(rows, zero, cand.sh.order, gen, 1)) {
      typeOk.set(tk, true);
      return true;
    }
    if (words) { typeOk.set(tk, !!permsWith(words, k, n, gen, cand.p, near)); return typeOk.get(tk); }
    const left = ms - (nowMs() - t0);
    if (left <= 1) { typeOk.set(tk, false); return false; }
    const imgs = Array.from({ length: k }, (_, i) => ({ p: i === gen ? cand.p : id, t: 0 }));
    const fix = tcMend(base, set, imgs, 1, gen, {
      most: n <= 4 ? 24 : 120,
      tries: 20000,
      checks: 80,
      ms: Math.min(24, left),
      check,
    });
    typeOk.set(tk, !!fix.ok);
    return !!fix.ok;
  };

  const out = [], outKeys = new Set();
  for (const cand of cands) {
    if (out.length >= cap) break;
    if (isTypeValid(cand)) {
      out.push(cand.p);
      outKeys.add(cand.p.join('.'));
    }
  }
  // Always keep valid cyclic shifts reachable even when capped on large n.
  if (out.length >= cap) {
    for (let d = 1; d < n; d++) {
      const p = permShift(n, d), pk = p.join('.');
      if (outKeys.has(pk)) continue;
      const sh = permShape(p);
      if (gOrd && gOrd % sh.order !== 0) continue;
      if (sh.parity && !canOdd) continue;
      if (isTypeValid({ p, sh })) { out.push(p); outKeys.add(pk); }
    }
  }
  grp.validPerms.set(mKey, out);
  return out.map((p) => p.slice());
}

/** The surface a domain belongs to, as the assignment names it (fluid-domain.js gives the text). */
export const tcApplies = (sig, waits = false) => { const a = tcGet(); return (waits || tcLive()) && !!a.sig && a.sig === sig && !tcIsPlain(a); };

// (what the check said of an assignment: kept with the piece it was made on, and, where it passed, by its words
//  for an assignment followed from one piece to the next: planOf)
const checked = new WeakMap(), checkedSaid = new Map();

// ---------------------------------------------------------------------------------------------------------------
// An assignment followed from one piece of surface to the next.
//
// A slider reshapes the surface, and its piece for the fluid is built anew: round another point perhaps, with other
// walls, and so with other generators (the list of them changes ten or twenty times along one slider). The
// assignment must stay the same map of the group all the while, or the picture would change under the hand. So the
// last piece's own account of it is kept (`last`), and the new piece is laid over the last one (linkOf: the reshaped
// surface is the same surface, moved); each new generator then has the value of the symmetry that it was on the last
// piece, by the copy that it carried that piece's own point into. If the new generators are other ones than the offsets
// were given for, the offsets are said anew for them (tc-store.js, tcRewrite).

// { sig, uid, tc, laid, first }   laid: the last that was made for the Clocks, the Scrolls or Draw (tcPlanOn); first: the
// first of this assignment
let last = null;

/**
 * What each jet has under an assignment (jet-copies.js has it), kept with that from piece to piece: { of, told, word, plain, had }. Pieces of the same pairs of pants have one. of: by the jet's name, what it has on its feature's own copy; told: the names of those that
 * there are now, in their order; word: that as an address says it, until the jets are first told; plain: on which shape a page that opens there has it so by itself; had: of the assignment before, what this one has in common with it: { of, plain, color, time }.
 */
const eachAnew = (word = '', had = null) => ({ of: new Map(), told: [], word, plain: '', had });
let asked = { uid: -1, word: '' };
/** An address has said it (page-load.js), for the assignment that is on now. */
export const tcEachAsked = (word) => { asked = { uid: tcUid(), word }; };
/** And as it stands now: { each, on }, on: the last plan (null: none was made of the assignment yet, and it is what the address has said). */
export const tcEachNow = () => (last?.uid === tcUid() ? { each: last.tc.each, on: last.tc } : { each: eachAnew(asked.uid === tcUid() ? asked.word : ''), on: null });
/** What of an assignment's text (tcText) is of the colours, and what of the time, with the generators that they are said in. (The step is of neither, for the offsets stay what they are as it comes and goes) */
const halvesOf = (text) => { const parts = text.split('_').map((x) => (x[0] === 'g' ? x.split('.')[0] : x)).filter((x) => x !== 'g0'), of = (kinds) => parts.filter((x) => kinds.includes(x[0])).join('_'); return { color: of('gcp'), time: of('gt') }; };
/** The assignment `tc` is another one than the last, on the same piece: a half of it that is the same, word for word, leaves the jets what they had of it. (After a cut the colours of 9 of 12 jets went with an offset in time that was put on beside them) */
function sharedWith(tc, before) {
  if (!before || before.uid === tc.uid || before.sig !== tc.sig || before.kind !== tc.kind || before.pantsKey !== tc.pantsKey || !before.each.of.size) return null;
  const a = halvesOf(before.text), b = halvesOf(tc.text), color = tc.n > 1 && a.color === b.color, time = tc.m > 1 && a.time === b.time;
  return color || time ? { of: before.each.of, plain: before.each.plain, color, time } : null;
}

const affInv = (A) => {
  const d = A[0] * A[4] - A[1] * A[3];
  return [A[4] / d, -A[1] / d, (A[1] * A[5] - A[4] * A[2]) / d, -A[3] / d, A[0] / d, (A[3] * A[2] - A[0] * A[5]) / d, 0, 0, 1];
};

/** How deep a piece's own point stands in it: half the least way to a copy of itself. */
export function tcDepth(tc) {
  if (!(tc.depth > 0)) { let d = Infinity; for (const wl of tc.walls) d = Math.min(d, 0.5 * moveOf(tc.kind, wl.g, tc.p0)); tc.depth = d; }
  return tc.depth;
}

/**
 * The new piece laid over the last one: { A, Ai } with A carrying the new piece's coordinates into the last
 * piece's, or null where the two cannot be laid over one another.
 *   the plane        a point keeps its place in the lattice (the lattices' own coordinates, U: the new lattice's
 *                    sides counted in the old one's); on 2222 the place that it had before a Cut told it anew (tcPillowAnew)
 *   the hyperbolic plane   through the pair of pants that each piece stands on. After a Cut the pairs of pants are other
 *                    ones, and the last piece is told by one of those since then (`cut`: tcCutAnew). The new piece's own point
 *                    is then laid within the last piece, and `stands` is the copy of that which it lay in: there the view
 *                    goes on (planOf)
 */
function linkOf(prev, base, link, cut) {
  const kind = base.kind, ob = prev.base;
  if (kind === 'S') return { A: I3.slice(), Ai: I3.slice() };
  if (kind === 'E') {
    if (!ob.inv || !base.inv || !!ob.frieze !== !!base.frieze) return null;
    let U = [1, 0, 0, 1];
    // (how a piece's two sides are made of the two slides that the sliders give, which stay themselves however far one is
    // pulled: the pillow's are the shortest two of its lattice, every other surface's are those)
    const sides = (d) => (d.euclidKey ? U : d.gaussU), P = sides(ob), Q = sides(base);
    let at = [0, 0];
    if (P && Q && ob.euclidKey === base.euclidKey) {
      const since = toldSince(prev, base, link);
      if (!since) return null;
      const [a, b, c, e, x, y] = since, d = P[0] * P[3] - P[1] * P[2], [q0, q1, q2, q3] = [a * Q[0] + b * Q[2], a * Q[1] + b * Q[3], c * Q[0] + e * Q[2], c * Q[1] + e * Q[3]];
      U = [(P[3] * q0 - P[1] * q2) / d, (P[3] * q1 - P[1] * q3) / d, (P[0] * q2 - P[2] * q0) / d, (P[0] * q3 - P[2] * q1) / d];
      at = [(P[3] * x - P[1] * y) / d, (P[0] * y - P[2] * x) / d];
    } else if (!base.frieze) {
      const oi = ob.inv, m00 = oi[0] * base.e1[0] + oi[1] * base.e1[1], m01 = oi[0] * base.e2[0] + oi[1] * base.e2[1];
      const m10 = oi[2] * base.e1[0] + oi[3] * base.e1[1], m11 = oi[2] * base.e2[0] + oi[3] * base.e2[1];
      U = [Math.round(m00), Math.round(m01), Math.round(m10), Math.round(m11)];
      if (Math.max(Math.abs(m00 - U[0]), Math.abs(m01 - U[1]), Math.abs(m10 - U[2]), Math.abs(m11 - U[3])) > 0.3 || Math.abs(U[0] * U[3] - U[1] * U[2]) !== 1) return null;
    }
    const bi = base.inv;
    const c = [U[0] * bi[0] + U[1] * bi[2], U[0] * bi[1] + U[1] * bi[3], U[2] * bi[0] + U[3] * bi[2], U[2] * bi[1] + U[3] * bi[3]];
    const A = [
      ob.e1[0] * c[0] + ob.e2[0] * c[2], ob.e1[0] * c[1] + ob.e2[0] * c[3], ob.e1[0] * at[0] + ob.e2[0] * at[1],
      ob.e1[1] * c[0] + ob.e2[1] * c[2], ob.e1[1] * c[1] + ob.e2[1] * c[3], ob.e1[1] * at[0] + ob.e2[1] * at[1], 0, 0, 1,
    ];
    return { A, Ai: affInv(A), U };
  }
  const frames = link && link.frames;
  if (!frames || !ob.C0 || !base.C0 || !base.C0inv || !frames[base.domPants]) return null;
  if (cut) {
    const X = overBy(cut, base, frames), { f, vi } = tcLocate(prev, apply3(X, ORIGIN)), A = mul3(f, X);
    return { A, Ai: invIso('H', A), stands: prev.mul[cut.vi * prev.N + vi] };
  }
  if (!prev.pantsKey || prev.pantsKey !== link.pantsKey || !frames[ob.domPants]) return null;
  const A = overBy({ tc: prev }, base, frames);
  return { A, Ai: invIso('H', A) };
}

// 2222 is told from two of its points (flat.js), and after a Cut from the two that this goes round: the same picture has other
// coordinates in the plane then, and the surface other slides. How these lie to those of the square pillow that the page opens with
// is kept with its state (`standings`), as { at, word }. `at`, [a, b, c, d, x, y]: the place that is u of the one slide and v of the
// other now is a u + b v + x and c u + d v + y of the square one's. Counted in the slides it stays so however the sliders pull the
// surface afterwards. `word`: the same for an address (tcCopyWord). Where nobody knows, as in a link that says nothing of it, the
// likeliest is taken (flat.js, markOf), and so an address has nothing to say where that is right.
//
// Until Sat 26 Dec 2026 an assignment went by the two points, as though the surface were another one with every pair of them, and a
// cut about any but the first two put out all its colours and times.
const AS_OPENED = [1, 0, 0, 1, 0, 0];
/** How the state `st` of 2222 is told: { at, word }, or the likeliest. */
export const tcToldFrom = (st) => standings.get(st)?.told || { at: likelyTold(st), word: '', turned: '' };
const likelyTold = (st) => { const [a, b, c, d, x, y] = markOf(st); return toldBack([a, b, c, d, x / 2, y / 2]); };
const keptTold = (st, at) => { const said = (n) => (likelyTold(st).every((v, i) => i >= n || v === at[i]) ? '' : at.map((v) => v || 0).join('_')); return { at, word: said(6), turned: said(4) }; };
/** The mark of it (flat.js), which counts in steps: two are a slide. */
export const tcPillowMark = (st) => { const [a, b, c, d, x, y] = toldBack(tcToldFrom(st).at); return [a, b, c, d, 2 * x, 2 * y]; };
/** Of two such q first, then p; what one makes of a place; and one the other way round. */
const thenTold = ([a, b, c, d, x, y], [e, f, g, h, z, w]) => [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h, a * z + b * w + x, c * z + d * w + y];
const toldAs = ([a, b, c, d, x, y], [u, v]) => [a * u + b * v + x, c * u + d * v + y];
const toldBack = ([a, b, c, d, x, y]) => { const k = a * d - b * c; return [d / k, -b / k, -c / k, a / k, (b * y - d * x) / k, (c * x - a * y) / k]; };
/** The place that is u, v in the slides of the square pillow, in those of 2222 as the state `st` has it. */
export const tcSquareIn = (st, uv) => toldAs(toldBack(tcToldFrom(st).at), uv);
/** And of two states of 2222, `was` and `now` (tcToldFrom): the place that is u, v in the slides of now, in those of was. */
export const tcToldSince = (was, now) => thenTold(toldBack(was.at), now.at);
/** Where a place counted in the slides of the piece `base` was counted in those of the last plan's: there too, but for a Cut of 2222 in between. Null where nobody knows what came between. */
function toldSince(prev, base, link) {
  const was = prev.told, now = link?.told;
  if (!was || !now) return prev.base.gaussPair === base.gaussPair ? AS_OPENED : null;
  return tcToldSince(was, now);
}

/** By which pair of pants the piece of a plan is told, and how it lies from there: its own, or since a Cut one of those that there are now (tcCutAnew). */
const toldBy = ({ tc: { base }, by }) => (by ? { y: by.y, C: mul3(base.C0, by.P) } : { y: base.domPants, C: base.C0 });
/** The motion from the coordinates of the piece `base` to those of another plan's, as the two stand in the picture (`frames`: geo.M). */
function overBy(other, base, frames) {
  const { y, C } = toldBy(other);
  return y === base.domPants ? mul3(C, base.C0inv) : mul3(mul3(C, invIso('H', frames[y])), mul3(frames[base.domPants], base.C0inv));
}

/**
 * The motion G of the pattern, told in the frame of the pair of pants that the plan's piece stands on, as it was in the shape
 * that the surface had as the plan was made. `geo`: the surface as it is now. The tiles that it leads over have names of their
 * own (tree.js, stepOf); a tube has whole turns. Null where its way is not found.
 */
function asIn({ shape, base: { domPants: y } }, geo, G) {
  if (!shape || shape.hex === geo.hex) return G;
  if (shape.turn) return mul3(tx(Math.asinh(G[2]) * (shape.turn / geo.len - 1)), G);
  const way = wayTo(geo, y, G);
  let M = I3, at = { y, par: 0 };
  if (way) for (const via of way) { at = stepOf(shape, at.y, at.par, via); M = mul3(M, at.M); }
  return way && at.y === y ? M : null;
}

/**
 * The values of the new piece's standard generators, read off the last piece: { A, Ai, std: [{ p, t }…] }, or null
 * where the new piece is not the last one reshaped (the offsets then stay with the generators' places in the list, as
 * when they were first given).
 */
function carryOver(prev, base, grp, link, cut, gens = grp.std) {
  const L = linkOf(prev, base, link, cut);
  if (!L) return null;
  const kind = grp.kind, fix = fixOf(kind), o = prev.p0, depth = tcDepth(prev), { C0, C0inv } = prev.base;
  const std = [];
  for (const g of gens) {
    // (the generator in the last piece's coordinates; and where a slider has reshaped the surface, the symmetry that it was
    // there. Until Fri 25 Dec 2026 that was looked for by the place where the last piece's own point comes to, which goes far
    // when a generator turns about a far point: after one long step of a slider, of a hand that is fast or a page that is slow,
    // most copies of oo and ooo had other colours, and on ∗3232 the offsets fitted no longer)
    const now = mul3(mul3(L.A, g.M), L.Ai), was = kind === 'H' && !cut ? asIn(prev, link.geo, mul3(mul3(C0inv, now), C0)) : null;
    const x = fix(apply3(was ? mul3(mul3(C0, was), C0inv) : now, o)), loc = tcLocate(prev, x);
    // (the copy of the last piece that the point came into: that copy's own point must stand close by)
    if (!(gapOf(kind, x, fix(apply3(loc.g, o))) < 0.7 * depth) || flipsIso(kind, loc.g) !== flipsIso(kind, g.M)) return null;
    std.push(prev.vals[loc.vi]);
  }
  return { ...L, std };
}

/** How many generators the offsets of the assignment `a` were given for: the longest of its lists. */
const saidFor = (a) => Math.max(a.col.length, a.time.length, a.generic ? a.perms.length : 0, (a.rev || []).length);

/**
 * The assignment `a` in force said in the generators of the piece `base`, their values given for the standard ones: as
 * it is, or the store rewritten (a half that is off keeps there the count and the box that the card shows).
 */
function expressIn(base, a, stdVals) {
  let set = a.set, images = stdVals;
  if (set) {
    const sets = tcGenSets(base);
    if (sets[set]) images = sets[set].map((g) => valueOfWord(g.word, stdVals, a.m)); else set = 0;
  }
  const k = images.length, cur = tcImages(a, Math.max(k, saidFor(a)));
  if (set === a.set && cur.length === k && cur.every((v, i) => valKey(v) === valKey(images[i]))) return a;
  const held = tcGet(), idle = a.n < held.n, same = Array.from({ length: held.n }, (_, c) => c);
  const generic = idle ? held.generic : a.generic || !images.every((v) => v.p.every((x, c) => x === (c + v.p[0]) % v.p.length));
  return tcEffective(tcRewrite({
    set, generic, time: images.map((v) => v.t), rev: images.some((v) => v.r) ? images.map((v) => (v.r ? 1 : 0)) : [],
    col: generic ? new Array(k).fill(0) : images.map((v) => v.p[0]), perms: generic ? images.map((v) => (idle ? same.slice() : v.p.slice())) : [],
  }));
}

/**
 * What the assignment that is on asks of the fluid's domain `base` of the surface `sig`. Null: nothing (no
 * assignment, another surface's, one that fits no map, or one too large), and tcInfo says which. Else
 *   { kind, index, tc, domain (E, S: the kernel's domain, ready; H: fluid-domain.js builds it from tc.walls) }
 * `tc` is what the kernel's domain carries for the jets and the view:
 *   n, m           how many colours, and how many parts of the period. 1 where no symmetry moves a
 *                  colour, or costs time, whatever count the card shows: `m > 1` is "there is a timing"
 *   step, beats    by how many colours all of the picture is on a beat later, and how many beats the period has (0 and 1: time moves none)
 *   period         a beat (seconds), after which the flow is back. The colours are too after `beats` of them, and that is the period that `m` cuts
 *   vals, N, mul, inv   the values φ takes ({ p, t } each), how many, and their table of products and inverses
 *   flow           what the copy of each value does within a beat, { p, t } with t in m-th parts of that (tc-group.js, flowValue); `vals` itself where time moves no colour
 *   reps[v]        one symmetry of the surface with the value v (a near one)
 *   walls          the walls of the surface's own piece: { g, gInv, w (where g carries p0), vi (g's value) }
 *   mirrors        those of them that are mirrors: { M, vi }
 *   lat (E)        the surface's own lattice, and the values of its two slides
 *   base           the surface's own domain (the jets are laid on it and then copied)
 *   uid, prev      the assignment's number, and where the piece is the last one reshaped: { tc, A, Ai } (see linkOf)
 *   each           what each jet has, by its name (jet-copies.js): one for all the pieces of the same pairs of pants
 * `link`: what fluid-domain.js knows of how the surface stands (hyperbolic surfaces: { st, geo, frames, pantsKey, shape }).
 */
export function tcPlan(base, sig, link = null, clocks = false) {
  const plan = planOf(base, sig, link, clocks);
  if (plan && plan.tc) goOnFrom(plan.tc);
  return plan;
}

/** The next piece is carried over from this plan's. */
function goOnFrom(tc) {
  const { laid = null, first = tc } = last?.uid === tc.uid ? last : {};
  last = { sig: tc.sig, uid: tc.uid, tc, laid: tc.clocks ? tc : laid, first };
}

/** The piece in whose generators the offsets in force are said, for the surface `sig`: the last plan's own. Null where none was made of them yet. */
export const tcSaidOn = (sig) => (last && last.sig === sig && last.uid === tcUid() ? last.tc.base : null);

/**
 * A plan is drawn by again, and others were made since: a slider is back at the number that it was made at, or its print is taken
 * again. The offsets are said in its piece's generators, and the next piece is carried over from it. (Until Fri 25 Dec 2026 the
 * card and the address went on saying them in the generators of the shape that the slider had come from: the link of o3 opened
 * another picture, and that of ∗3232 said "These offsets do not fit the group")
 */
export function tcTakeUp(tc) {
  if (!last || last.uid !== tc.uid || (last.tc === tc && !tcInfo().problem)) return;
  goOnFrom(tc);
  expressIn(tc.base, tcEffective(tcGet()), tc.std);
  tcSetInfo({ sig: tc.sig, problem: '', index: tc.N, gens: tc.gens.length });
}

/**
 * tcCheck of the assignment `a` on the piece `base`, kept by its words `ck`.
 *
 * What was found of these very values on these generators before (the text leaves out a half that changes nothing,
 * so the counts are said beside it). Kept with the piece and not with the surface's name: an assignment is said by
 * the generators' places, and a slider can change which generator stands at which place while the name and the
 * generators' kinds stay. On ∗3232 the four mirrors change places past a length of about 3. An assignment the page
 * could not follow there (one jump of the slider) was passed on the other shape's word, and the Clocks drew what is
 * no symmetry of the group with nothing said; and one followed there into words that had been refused on the first
 * shape was refused on that shape's word.
 *
 * An assignment followed from the last piece (`carry`) is that piece's map said in these generators, and a map it
 * stays: where its words have passed the check before, on whatever piece, the check is not made again. (A slider
 * makes a new piece at every step, and the first check on a piece of a surface with handles is some 4 ms of the
 * step's 20 to 50.) A smaller set of generators is checked on every piece: what the standard ones are worth goes
 * by words that are the piece's own.
 */
function checkKept(base, grp, a, images, ck, carry) {
  let kept = checked.get(grp);
  if (!kept) checked.set(grp, kept = new Map());
  let ok = kept.get(ck);
  if (!ok && carry && !a.set) { const said = checkedSaid.get(ck); if (said && said.ok) ok = said; }
  if (!ok) {
    ok = tcCheck(base, a.set, images, a.m);
    kept.set(ck, ok);
    if (kept.size > 50) kept.delete(kept.keys().next().value);
    if (ok.ok && !a.set) { checkedSaid.set(ck, ok); if (checkedSaid.size > 200) checkedSaid.delete(checkedSaid.keys().next().value); }
  }
  return ok;
}

/** The products and the inverses of the values Q (tc-group.js, imageOf), as tables of their numbers. */
export function tablesOf(Q, m) {
  const N = Q.list.length, mul = new Int16Array(N * N), inv = new Int16Array(N);
  for (let x = 0; x < N; x++) {
    inv[x] = Q.index.get(valKey(valInv(Q.list[x], m)));
    for (let y = 0; y < N; y++) mul[x * N + y] = Q.index.get(valKey(valMul(Q.list[x], Q.list[y], m)));
  }
  return { mul, inv };
}

/** The powers of the value v, v⁰, v¹, … up to its order, as numbers of the N values (`mul`: tablesOf). */
export function powersOf(v, N, mul) { const out = [0]; for (let x = v; x !== 0 && out.length <= N; x = mul[x * N + v]) out.push(x); return out; }
/** The value of the slide by i e1 + j e2, by the powers of the two slides' values (`pa`, `pb`: powersOf). */
export const slideValue = (mul, N, pa, pb) => (i, j) => mul[pa[mod(i, pa.length)] * N + pb[mod(j, pb.length)]];
/**
 * The walls of the surface's own piece, each with the value `vi` of the symmetry across it (undefined where the
 * generators do not give it), and after them those that the fluid's piece lacks (tc-walls.js), without which no piece of
 * its copies closes. Where one of the fluid's is right to eleven digits it stands here as it is, and else as it was told.
 * (Over a far one with seven, until Wed 30 Dec 2026, the way home from a far copy ended up to a unit beside the piece's own
 * point: after such a step of a slider the offsets were another map's, or fitted no more. It was so on 1,610 of 32,768
 * steps, over 55 surfaces, and is on none.) `words`: wallWords; `std`: the values of the standard generators (tcCheck).
 */
export const valuedWalls = (grp, base, words, std, Q, m) => grp.walls.all.map((M, i) => {
  const own = grp.kind === 'H' && base.walls[i], isRight = own && M.every((x, k) => Math.abs(x - own.g[k]) <= 1e-11 * M[8]), g = isRight ? Array.from(own.g) : M;
  return { g, gInv: isRight ? Array.from(own.gInv) : invIso(grp.kind, M), w: apply3(g, grp.p0), vi: Q.index.get(valKey(valueOfWord(words[i], std, m))) };
});

/** One symmetry of each of the N values, a near one: a walk over the walls. Null where the walls do not reach them all. */
function repsOf(walls, mulTab, N) {
  const reps = new Array(N).fill(null);
  reps[0] = I3.slice();
  const queue = [0];
  for (let h = 0; h < queue.length; h++) {
    const v = queue[h];
    for (const wl of walls) {
      const nv = mulTab[v * N + wl.vi];
      if (reps[nv]) continue;
      reps[nv] = mul3(reps[v], wl.g);
      queue.push(nv);
    }
  }
  return reps.some((r) => !r) ? null : reps;
}

const wrap = (x) => { const r = x - Math.floor(x); return r >= 1 - 1e-9 || r < 1e-9 ? 0 : r; };
/** A place of the plane in the coordinates of a cell, `inv` taking the plane's to them. */
const uvOf = (inv, x, y) => [inv[0] * x + inv[1] * y, inv[2] * x + inv[3] * y];
/** The linear part A of a motion of the plane (by rows) in the coordinates of the cell of the slides E1 and E2. */
function inCell(A, inv, E1, E2) {
  const AE = [A[0] * E1[0] + A[1] * E1[1], A[0] * E2[0] + A[1] * E2[1], A[2] * E1[0] + A[3] * E1[1], A[2] * E2[0] + A[3] * E2[1]];
  return [inv[0] * AE[0] + inv[1] * AE[2], inv[0] * AE[1] + inv[1] * AE[3], inv[2] * AE[0] + inv[3] * AE[2], inv[2] * AE[1] + inv[3] * AE[3]];
}
/** The motion G of the plane in that cell's coordinates: { M, t, A }, u ↦ M u + t up to whole slides (M by rows), with its linear part in the plane A (by rows). */
function onCell(G, inv, E1, E2) {
  const A = [G[0], G[1], G[3], G[4]];
  return { M: inCell(A, inv, E1, E2), t: uvOf(inv, G[2], G[5]).map((x) => x - Math.floor(x + 1e-12)), A };
}
/** The same on that cell's torus, M whole numbers. Null where the motion does not keep the torus. */
function onTorus(G, inv, E1, E2) {
  const on = onCell(G, inv, E1, E2), M = on.M.map((x) => Math.round(x));
  return on.M.some((x, j) => Math.abs(x - M[j]) > 1e-6) ? null : { ...on, M };
}

/**
 * The cell of the slides that cost nothing, a lattice of their own in the one of e1 and e2: its sides E1 and E2, and
 * the two counted in e1 and e2 (`ij`), or null where those slides make no lattice.
 *   valOfSlide(i, j)   the value of the slide by i e1 + j e2
 *   R                  how many of either side are looked at
 *   was                { U, ij } of the last piece's cell (linkOf), where this piece is that one reshaped
 */
function freeCell(e1, e2, valOfSlide, R, was) {
  const cand = [];
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    if ((!i && !j) || valOfSlide(i, j) !== 0) continue;
    const x = i * e1[0] + j * e2[0], y = i * e1[1] + j * e2[1];
    cand.push({ i, j, v: [x, y], far: x * x + y * y });
  }
  // (told by products and a sum, which every browser rounds alike, and not by Math.hypot, whose last digit is each one's own: two slides of a square torus are equally long, or one of them by a digit the longer. So the cell of o in two colors lay turned by a quarter in some browsers, and had no kept flow there, until Wed 30 Dec 2026)
  cand.sort((x, y) => x.far - y.far || y.i - x.i || y.j - x.j);
  const first = cand[0], second = first && cand.find((c) => Math.abs(c.i * first.j - c.j * first.i) > 0);
  if (!first || !second) return null;
  // (of the pairs that span it, the one with the least cell: the two shortest may span a part of it only)
  let best = second, least = Math.abs(second.i * first.j - second.j * first.i);
  for (const c of cand) {
    const d = Math.abs(c.i * first.j - c.j * first.i);
    if (d > 0 && d < least) { least = d; best = c; }
  }
  let E1 = first.v, E2 = best.v, ij = [[first.i, first.j], [best.i, best.j]];
  if (E1[0] * E2[1] - E1[1] * E2[0] < 0) { E2 = [-E2[0], -E2[1]]; ij[1] = [-best.i, -best.j]; }
  // (the old cell's own sides, where the new cell is the old one: nothing changes for a colouring that no slide feels)
  if (least === 1) { E1 = e1.slice(); E2 = e2.slice(); ij = [[1, 0], [0, 1]]; }
  // (and the cell the last piece had, where this piece is that one reshaped: the fluid's torus keeps its sides
  // while a slider moves, instead of taking whichever two slides are the shortest just then)
  if (was) {
    const U = was.U, dU = U[0] * U[3] - U[1] * U[2];
    const kept = was.ij.map(([I, J]) => [Math.round((U[3] * I - U[1] * J) / dU), Math.round((-U[2] * I + U[0] * J) / dU)]);
    const dk = kept[0][0] * kept[1][1] - kept[0][1] * kept[1][0];
    if (kept.every(([i, j]) => valOfSlide(i, j) === 0) && Math.abs(dk) === least) {
      ij = kept;
      E1 = [ij[0][0] * e1[0] + ij[0][1] * e2[0], ij[0][0] * e1[1] + ij[0][1] * e2[1]];
      E2 = [ij[1][0] * e1[0] + ij[1][1] * e2[0], ij[1][0] * e1[1] + ij[1][1] * e2[1]];
    }
  }
  return { E1, E2, ij };
}

/** The slides [i, j] by i e1 + j e2 that end within the cell of `inv`: `cells` of them, looked for up to R either way. */
function slidesIn(e1, e2, inv, cells, R) {
  const shifts = [];
  for (let i = -R; i <= R && shifts.length < cells; i++) for (let j = -R; j <= R && shifts.length < cells; j++) {
    const x = i * e1[0] + j * e2[0], y = i * e1[1] + j * e2[1], u = inv[0] * x + inv[1] * y, v = inv[2] * x + inv[3] * y;
    if (u > -1e-9 && u < 1 - 1e-9 && v > -1e-9 && v < 1 - 1e-9) shifts.push([i, j]);
  }
  return shifts;
}

/**
 * Every symmetry that costs nothing (`free`), up to the slides of the new cell: one of the old torus, then one of
 * `shifts`, a slide of the old lattice within the new cell. As the fluid's domain has them, in the cell's coordinates.
 */
function symsIn(base, shifts, free, inv, E1, E2) {
  const e1 = base.e1, e2 = base.e2, syms = [], snap = (v) => (Math.abs(v - Math.round(v)) < 1e-8 ? Math.round(v) : v);
  for (const s of base.syms) {
    const S = symPlane(base, s);
    for (const [i, j] of shifts) {
      const M = mul3(slideE(i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]), S);
      if (!free(M)) continue;
      const A = [M[0], M[1], M[3], M[4]];
      if (base.frieze) {
        const L = Math.hypot(E1[0], E1[1]), m11 = Math.round(A[3]);
        syms.push({ M: [Math.round(A[0]), 0, 0, m11], t: [wrap(M[2] / L), m11 < 0 ? 1 : 0], A, det: s.det });
        continue;
      }
      syms.push({ M: inCell(A, inv, E1, E2).map(snap), t: uvOf(inv, M[2], M[5]).map(wrap), A, det: s.det });
    }
  }
  return syms;
}

function planOf(base, sig, link, clocks) {
  let a = tcGet();
  if (!a.sig || a.sig !== sig) return null;
  if (tcIsPlain(a)) { tcSetInfo({ sig, problem: '', index: 1 }); return null; }
  a = tcEffective(a);               // (a half that changes nothing is off: no colouring, or no timing)
  const fail = (problem) => { tcSetInfo({ sig, problem, index: 1 }); return null; };
  const grp = tcGroup(base);
  if (!grp) return fail('This surface has no generators to give offsets to yet.');
  // (the same assignment as on the last piece: its values are read off that piece, and said in this piece's generators. Since a
  //  Cut: off the last one for the same prints. The scrolls and the jets may lie round two middles, scroll-frame.js, and a scroll
  //  has the colour of its copy)
  const uid = tcUid(), list = link ? standings.get(link.st) : null, own = list?.get(uid), from = own?.by && ((clocks && own.by.laid) || own.tc);
  const cut = from ? { tc: from, by: own.by, vi: numberOf(from, own.tc.vals[own.vi]) } : null;
  const came = last && last.sig === sig && last.uid === uid && last.tc.kind === grp.kind && last.tc.base !== base ? last : null;
  // (after Start over the surface has the pairs of pants of the beginning again, and the offsets that it had there. Until Fri
  //  25 Dec 2026 they stayed as a cut and its sliders had had them said, for other generators)
  const isBegun = came && link && came.tc.pantsKey !== link.pantsKey && came.first.pantsKey === link.pantsKey;
  const prev = cut ? from : isBegun ? came.first : came?.tc ?? null;
  let carry = null;
  if (prev) {
    try { carry = carryOver(prev, base, grp, link, cut); } catch { carry = null; }
    if (carry) a = expressIn(base, a, carry.std);
  }
  const gens = tcGens(base, a.set);
  if (!gens) return fail('This surface has no generators to give offsets to yet.');
  const k = gens.length;
  if (saidFor(a) > k) return fail('The offsets were given for other generators.');
  const images = tcImages(a, k), m = a.m, n = a.n, text = tcText(a);
  const ck = [sig, a.set, n, m, a.generic ? 'p' : 'c', text, gens.map((g) => g.what.type + (g.what.order || '')).join(',')].join('|');
  const ok = checkKept(base, grp, a, images, ck, carry);
  // (where the turnings of time themselves are no map of the group, that is what is wrong, whatever the offsets)
  if (!ok.ok) return fail((images.some((v) => v.r) && !tcTurnsFit(base, a.set, images.map((v) => (v.r ? 1 : 0))) ? 'This time reversal does not fit the group: ' : 'These offsets do not fit the group: ') + ok.bad + '.');
  const limit = clocks ? CLOCK_MAX_INDEX : tcFluidLimit(base);
  // Count only up to the existing Clocks bound even on an untrusted link.
  // This lets the card distinguish the requested count from the renderer limit.
  // (a surface with no generator has its colours too where time moves them)
  const Q = imageOf(images, m, CLOCK_MAX_INDEX, n), step = tcStep(a), beats = tcBeats(a), flow = Q && step ? Q.list.map((v) => flowValue(v, m, beats, step)) : Q?.list;
  if (!Q && clocks) return fail('More than ' + CLOCK_MAX_INDEX + ' different copies.');
  // (the fluid needs a copy for each time alone where its walls can carry the colours: tc-inks.js)
  const count = !Q ? 'over ' + CLOCK_MAX_INDEX : !clocks && inksCanCross({ kind: grp.kind, turns: Q.list.some((v) => v.r), vals: flow }) ? new Set(flow.map((v) => v.t)).size : Q.list.length;
  if (!Q || count > limit) {
    return fail('Too many different copies for Jets (' + count + ' needed). This surface allows no more than ' + limit + '. Try fewer colors or time steps.');
  }
  const N = Q.list.length, { mul: mulTab, inv: invTab } = tablesOf(Q, m);
  const kind = grp.kind, p0 = grp.p0;
  const tc = {
    kind, sig, text, uid, clocks, n, m, step, beats, period: TC_PERIOD, generic: !!a.generic, set: a.set,
    vals: Q.list, flow, index: Q.index, N, mul: mulTab, inv: invTab, reps: null, base, p0: Array.from(p0), scale: grp.scale,
    turns: Q.list.some((v) => v.r),   // (some copy runs its round backwards)
    gens: gens.map((g) => ({ M: g.M, what: g.what, name: g.name })), std: ok.std,
    pantsKey: link && link.pantsKey ? link.pantsKey : '', shape: (link && link.shape) || null, told: link?.told || null, prev: null, laid: null, each: null,
  };
  // (what each jet has goes along from piece to piece, to another print's plan on the same piece too, and after a Cut is told anew: jet-copies.js)
  const goesOn = carry && !cut ? prev : !prev && last?.uid === uid && last.tc.base === base ? last.tc : null;
  tc.each = goesOn ? goesOn.each : prev ? eachAnew() : asked.uid === uid ? eachAnew(asked.word) : eachAnew('', sharedWith(tc, last?.tc));
  if (carry) {
    // (the last piece's own account is kept for the jets, which take their colours and times over from it after a Cut; no farther back)
    tc.prev = { tc: prev, A: carry.A, Ai: carry.Ai };
    prev.prev = null;
  }

  // the walls of the surface's own piece, each with the value of the symmetry across it
  const words = wallWords(grp);
  if (!words.every(Boolean)) return fail('The generators did not reach every wall of the surface\'s piece.');
  tc.walls = valuedWalls(grp, base, words, ok.std, Q, m);
  if (tc.walls.some((wl) => wl.vi === undefined)) return fail('A wall of the surface\'s piece has a value the generators do not give.');
  tc.mirrors = tc.walls.filter((wl) => describeIso(kind, wl.g).type === 'mirror').map((wl) => ({ M: wl.g, vi: wl.vi }));
  tc.reps = repsOf(tc.walls, mulTab, N);
  if (!tc.reps) return fail('The walls do not reach every copy.');
  tcSetInfo({ sig, problem: '', index: N, gens: k });

  if (kind === 'H') {
    // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
    tc.hold = heldRound(tcHoldCurved(kind, gens, images, tc.period / m, uid, m, tc), tc);
    // (and what the jets of the copies that turn time round catch by: fluid-turn-gl.js)
    tc.turn = tcTurnOf(tc);
    // (the view stays on the copy it stood on, tcViewInto; also where the piece could not be laid over the last one: the
    // offsets then stay with the generators' places, and this with them. After a Cut it is the copy that the piece lies in: linkOf)
    if (cut) list.set(uid, { tc, vi: carry ? numberOf(tc, prev.vals[carry.stands]) : 0 }); else if (list) standsIn(list, tc, link.frames);
    return { kind, index: N, tc };
  }
  // (the value of a symmetry: the copy of the surface's piece that it carries p0 into)
  const valOf = (M) => tcLocate(tc, apply3(M, p0)).vi;

  if (kind === 'S') {
    const group = grp.els.filter((M) => valOf(M) === 0);
    if (group.length * N !== grp.els.length) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
    // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
    tc.hold = heldRound(tcHoldCurved(kind, gens, images, tc.period / m, uid, m, tc), tc);
    tc.turn = tcTurnOf(tc);
    return { kind, index: N, tc, domain: { ...base, group, tc } };
  }

  if (base.rosette) {
    // A rosette: no slides. The symmetries that cost nothing are a rosette of their own, about the same point, and
    // the fluid lives on the same square with those alone.
    const syms = base.syms.filter((s) => valOf(symPlane(base, s)) === 0);
    if (syms.length * N !== base.syms.length) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
    // (a turn about the square's middle is a map of the square whatever its angle: no shuffle in whole numbers, as on a torus)
    tc.hold = heldRound(tcHoldOf(gens, images, tc.period / m, base.inv, base.e1, base.e2, uid, m, onCell, tc), tc);
    tc.turn = tcTurnOf(tc, { inv: base.inv, E1: base.e1, E2: base.e2 });
    const turns = syms.filter((s) => s.det > 0).length;
    return { kind, index: N, tc, domain: { ...base, syms, rosette: { ...base.rosette, n: turns, mirror: syms.length > turns }, tc } };
  }

  // E: the slides that cost nothing are a lattice of their own, and the fluid's torus is its cell
  const e1 = base.e1, e2 = base.e2, frieze = !!base.frieze;
  const va = valOf(slideE(e1[0], e1[1])), vb = frieze ? 0 : valOf(slideE(e2[0], e2[1]));
  const pa = powersOf(va, N, mulTab), pb = powersOf(vb, N, mulTab), oa = pa.length, ob = pb.length;
  tc.lat = { e1: e1.slice(), e2: e2.slice(), inv: base.inv.slice(), frieze, pa, pb };
  const valOfSlide = slideValue(mulTab, N, pa, pb);
  const was = carry && carry.U && prev.lat && prev.lat.ij ? { U: carry.U, ij: prev.lat.ij } : null;
  const cell = frieze ? { E1: [oa * e1[0], oa * e1[1]], E2: e2.slice() } : freeCell(e1, e2, valOfSlide, Math.max(oa, ob) + 1, was);
  if (!cell) return fail('The slides that cost nothing do not make a lattice.');
  const { E1, E2 } = cell;
  if (!frieze) tc.lat.ij = cell.ij;
  const det = E1[0] * E2[1] - E1[1] * E2[0];
  if (!(Math.abs(det) > 1e-12)) return fail('The cell of the slides that cost nothing is flat.');
  const inv = [E2[1] / det, -E2[0] / det, -E1[1] / det, E1[0] / det];
  const baseDet = e1[0] * e2[1] - e1[1] * e2[0], cells = frieze ? oa : Math.round(Math.abs(det / baseDet));
  const shifts = frieze ? Array.from({ length: oa }, (_, i) => [i, 0]) : slidesIn(e1, e2, inv, cells, 2 * (Math.max(oa, ob) + 1));
  if (shifts.length !== cells) return fail('The cell of the slides that cost nothing was not filled.');
  const syms = symsIn(base, shifts, (M) => valOf(M) === 0, inv, E1, E2);
  if (syms.length * N !== base.syms.length * cells) return fail('The symmetries that cost nothing are not one in ' + N + ' of all.');
  // (the identity first, as the engine's own lists have it)
  const isId = (s) => s.A[0] === 1 && s.A[3] === 1 && Math.abs(s.A[1]) < 1e-12 && !s.t[0] && !s.t[1];
  syms.sort((x, y) => (isId(x) ? 0 : 1) - (isId(y) ? 0 : 1));
  const uv0 = uvOf(inv, p0[0], p0[1]).map(wrap);
  if (frieze) uv0[1] = base.uv0 ? base.uv0[1] : 0.289;
  // (`area`: the area of the surface that the symmetries that cost nothing make, N of the surface's own; `tcCells`:
  // how many of the old torus the new one holds)
  // (what the fluid may be held to, fluid-hold-gl.js: the generators that cost time or move a colour)
  tc.hold = tcHoldOf(gens, images, tc.period / m, inv, E1, E2, uid, m, onTorus, tc);
  // A map that does not preserve the simulation lattice cannot be enforced.
  // Keep the source schedule, but never present a partial hold as the full law.
  // (what is asked of the hold: heldSet's symmetries that cost time or move a colour; the generators themselves,
  // where none turns time round)
  if (!clocks && (tc.hold?.list.length || 0) !== heldIn('E', gens, images, m, tc).length) {
    tc.hold = null;
    tc.holdProblem = 'No loop found. A generator does not preserve this grid.';
  } else tc.hold = heldRound(tc.hold, tc);
  // (and what the jets of the copies that turn time round catch by: fluid-turn-gl.js)
  tc.turn = tcTurnOf(tc, { inv, E1, E2 });
  // (the two keep what has flowed, and know their piece by a key. After a Cut of 2222 that lies turned against the piece, or a slide aside, and is of no use, also where all the numbers of the new one are the old one's)
  if (tc.told) for (const kept of [tc.hold, tc.turn]) if (kept) kept.key += `|${tc.told.at}`;
  const domain = { ...base, e1: E1, e2: E2, inv, area: (base.area || Math.abs(baseDet)) * N, syms, uv0, tc, tcCells: cells };
  return { kind, index: N, tc, domain };
}

/**
 * The symmetries a flow can be held to, each with its value: [{ M, v }…]. Where no generator turns time round they
 * are the generators themselves, as they always were. Where one does, the law it stands for is not one a flow can
 * be held to: a fluid loses its motion to friction whichever way the film is run, so the film of it run backwards
 * is no flow of the same fluid, and a hand that drew it there would work against the jets all the time (that half is
 * the jets' own, some of which catch: tcTurnOf). What is held then is the half of the group that keeps time's
 * direction, which is a law of the ordinary kind. With r the
 * first generator that turns time round, that half is made by the generators g that keep time's direction and
 * r g r⁻¹ for each, by r g and g r⁻¹ for each g that turns it, and by r r. Of those, each whose value is no product of
 * the values before it (another symmetry of the same value says nothing new: the two differ by one that costs
 * nothing, and the fluid's piece has those already). `m`: the parts of the period.
 */
const heldCosts = (g) => !!g.v && !g.v.r && (g.v.t !== 0 || g.v.p.some((x, c) => x !== c));
export function heldSet(kind, gens, images, m) {
  const els = gens.map((g, i) => ({ M: g.M, v: images[i] }));
  const first = els.find((e) => e.v && e.v.r);
  if (!first || !(m > 0)) return els;
  const Ri = { M: invIso(kind, first.M), v: valInv(first.v, m) };
  const times = (a, b) => ({ M: mul3(a.M, b.M), v: valMul(a.v, b.v, m) });
  const cands = [];
  for (const e of els) if (e.v && !e.v.r) cands.push(e);
  for (const e of els) if (e.v && e.v.r) { cands.push(times(first, e)); if (e !== first) cands.push(times(e, Ri)); }
  for (const e of els) if (e.v && !e.v.r) cands.push(times(times(first, e), Ri));
  const id = { p: permId(first.v.p.length), t: 0 }, out = [];
  let seen = new Set([valKey(id)]);
  for (const c of cands) {
    if (seen.has(valKey(c.v))) continue;
    out.push(c);
    // (every product of the values kept so far)
    const list = [id];
    seen = new Set([valKey(id)]);
    for (let h = 0; h < list.length; h++) for (const e of out) {
      const v = valMul(list[h], e.v, m), key = valKey(v);
      if (!seen.has(key)) { seen.add(key); list.push(v); }
    }
  }
  return out;
}

/**
 * Those of them that cost something, each with what it is to the flow. (Their products are made of what the offsets say, and only what comes of that is told so: tc-group.js, flowValue. The other way round a product under a
 * reversal lost its colours.) Where that comes to nothing, as half of the period and one colour on does with two colours a step apart, it is asked for all the same: its two sides are two copies on the fluid's piece, and are to flow alike.
 * `rule`: a plan's { beats, step }, or nothing where time moves no colour.
 */
const heldIn = (kind, gens, images, m, { beats = 1, step = 0 } = {}) => heldSet(kind, gens, images, m).filter(heldCosts).map((g) => ({ ...g, v: flowValue(g.v, m, beats, step) }));

/**
 * The law of an assignment as the fluid's torus can be held to it (flat surfaces; fluid-hold-gl.js): for each
 * generator g that costs time or moves a colour, the flow now at x is the flow of τ(g) parts of the period ago at
 * g⁻¹ x, carried by g. Each entry is g⁻¹ in the torus's own coordinates, u ↦ M u + t (M whole numbers, by rows),
 * with its linear part in the plane A (by rows), the parts of the period that g costs, and how g moves the colours
 * (`p`, which the engine does not use: the flow has no colour; the checks of the law read it):
 *   { part (seconds), key, list: [{ M, t, A, parts, p }…] }   (all active generators, or null)
 * `gens`: the generators as motions of the plane; `images`: their values; `inv`, `E1`, `E2`: the torus's cell. `on`:
 * how a motion lies in it. A rosette's square takes a turn about its middle in any numbers, whole or not (onCell). `rule`: heldIn's.
 */
export function tcHoldOf(gens, images, part, inv, E1, E2, uid = 0, m = 0, on = onTorus, rule = undefined) {
  const list = [];
  // (one that costs nothing is not among them: the fluid's piece has it already)
  heldIn('E', gens, images, m, rule).forEach(({ M, v }) => {
    const laid = on(invIso('E', M), inv, E1, E2);
    if (laid) list.push({ ...laid, parts: v.t, p: v.p.slice() });        // (one that does not keep the torus is not held)
  });
  if (!list.length) return null;
  return { part, list, key: uid + '|' + list.map((g) => g.M.join(',') + '/' + g.t.map((x) => x.toFixed(6)).join(',') + '/' + g.parts).join(';') };
}

/**
 * The same law for a surface that is not flat (the hyperbolic plane, the sphere; fluid-hold-gl.js): each generator
 * g that costs time or moves a colour, as the motion g⁻¹ of the model in the frame of the fluid's piece (`G`, by
 * rows) and the parts of the period that g costs:
 *   { kind, part (seconds), key, list: [{ G, parts }…] }   (all active generators, or null)
 * On the hyperbolic plane the engine finds, for each place of its grid, where g⁻¹ takes it and which symmetry that
 * costs nothing brings that back into the fluid's piece; on the sphere, whose fluid holds the whole sphere, g⁻¹ is
 * used as it is.
 */
export function tcHoldCurved(kind, gens, images, part, uid = 0, m = 0, rule = undefined) {
  const list = heldIn(kind, gens, images, m, rule).map(({ M, v }) => ({ G: invIso(kind, M), parts: v.t, p: v.p.slice() }));
  return list.length ? heldTo(kind, part, list, uid) : null;
}
const heldTo = (kind, part, list, uid) => ({ kind, part, list, uid, key: uid + '|' + kind + '|' + list.map((g) => g.G.map((x) => x.toFixed(7)).join(',') + '/' + g.parts).join(';') });

/**
 * Where time moves the colours, one thing more, after the generators': the flow is what it was a beat ago. The next blow is then the same one in the next colours, and it is what the ink of now is measured by, too (tc-probes.js: `p`).
 * (Read off the running Jets of 442 with two colours, Mon 28 Dec 2026: a beat ago with its colours turned was 9.2 of 255 from now with this, and 11.6 without.) It costs what any offset in time does.
 */
function heldRound(hold, { kind, uid, period, m, n, step }) {
  if (!step) return hold;
  const flat = kind === 'E', beat = { ...(flat ? { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] } : { G: I3.slice() }), parts: m, p: permShift(n, step) };
  const { list, key, ...h } = hold || { ...(flat ? null : { kind, uid }), part: period / m, list: [], key: `${uid}|${flat ? '' : kind}` };
  return { ...h, list: [...list, beat], key: `${key}|beat` };
}

/**
 * The same where the fluid keeps each time on a sheet of its own (fluid-sheets.js). There a place has the same spot on every sheet, so what all the generators ask is one thing: that a sheet has what the one before it had one step of the times ago.
 * `on`: so many sheets on is that one, counted round. (The times are parts of the whole period, and where that has several beats the flow of one step ago is that of a part of a beat ago: tc-inks.js, withSheets. Once round the sheets it may be some beats, and
 * so the one ago is asked for besides.)
 */
export const tcHoldSheets = (tc, sheets) => {
  const { beats = 1, m } = tc, h = heldRound(heldTo('H', tc.period / m, [{ G: I3.slice(), parts: (beats * (m / sheets)) % m, on: sheets - 1, p: permId(tc.n) }], tc.uid), tc);
  return { ...h, key: `${h.key}|${sheets} sheets` };
};

/** The same for a piece of the hyperbolic plane whose frame is not the surface's own: S carries that one into it, Si back (fluid-domain-kernel.js, openDomainH). */
export const tcHoldMoved = (h, S, Si) => heldTo(h.kind, h.part, h.list.map((g) => ({ ...g, G: mul3(mul3(S, g.G), Si) })), h.uid);

/**
 * Time that runs backwards ("Time + Color" with a time reversal; fluid-turn-gl.js). Half of the copies of the surface's
 * piece have a value that turns time round. They are all in one flow: the jets of the copies that run forwards blow, and
 * those of the others catch, which is to do to the fluid what their partners did at the mirrored moment, turned round. The
 * engine keeps a film of the last period for it, carried over by one symmetry ρ that turns time round and read at the
 * time ρ's value says. What it needs of the assignment:
 *   { kind, vi, G, at, part, period, p, n, walls, p0, lat, flat, ends, pre, key }
 *   vi      the number of ρ's value: one that moves no colour where there is one, and of those the nearest copy
 *   G       ρ⁻¹ as a motion of the model, by rows, in the frame of the fluid's piece
 *   at      the parts of the period in ρ's value, each `part` seconds: a place y of a copy that runs backwards has at
 *           the time s what the place ρ⁻¹ y had at the time  at · part − s  (tc-group.js: a value's part in time)
 *   p       how ρ moves the colours (null: not at all), of `n`
 *   step    where time by itself moves them, by how many a beat (`at` and `p` are then the flow's own, `period` is a beat, and so is the film: tc-turn.js, turnOdd)
 *   walls   the walls of the surface's own piece: { w, gInv, r }, r = 1 where the symmetry across turns time round
 *   p0      the point they are the walls about
 *   lat     a flat surface's own lattice: { e1, e2, inv, ra, rb }, ra and rb = 1 where its slide turns time round. A strip
 *           has no slide across it, and a rosette none at all: `inv` is nought there, and the walk takes none off
 *   flat    a flat surface: ρ⁻¹ in the fluid's piece's own coordinates, u ↦ M u + t, and its linear part in the plane A (by rows)
 *   ends    where the picture of a flat piece ends that is no torus: a strip { y }, so far to each side of its middle line;
 *           a rosette { at, r }, so far round its point. Undefined on every other
 *   pre     where the fluid's piece has a frame of its own: the motion from that frame to the surface's (tcTurnMoved)
 * Null where no value turns time round, where the piece has more walls than the walk keeps, or where ρ does not keep
 * the fluid's torus. `cell`: the fluid's piece, { inv, E1, E2 }, on a flat surface.
 */
export function tcTurnOf(tc, cell = null) {
  if (!tc || !tc.turns || !tc.reps || tc.walls.length > TURN_MAX_WALLS) return null;
  const { kind, vals, reps, N, m } = tc, flow = flowOf(tc), still = (v) => v.p.every((x, c) => x === c);
  let vi = -1, least = Infinity;
  for (let v = 0; v < N; v++) {
    if (!vals[v].r) continue;
    const score = (still(flow[v]) ? 0 : 1e6) + moveOf(kind, reps[v], tc.p0);
    if (score < least) { least = score; vi = v; }
  }
  if (vi < 0) return null;
  const v = flow[vi], G = invIso(kind, reps[vi]);
  const turn = {
    kind, vi, G, at: v.t, part: tc.period / m, period: tc.period, p: still(v) ? null : v.p.slice(), n: tc.n, ...(tc.step ? { step: tc.step } : null),
    walls: tc.walls.map((wl) => ({ w: Array.from(wl.w), gInv: Array.from(wl.gInv), r: vals[wl.vi].r ? 1 : 0 })),
    p0: Array.from(tc.p0), lat: null, flat: null, pre: null, uid: tc.uid, key: '',
  };
  if (kind === 'E') {
    if (!cell) return null;
    Object.assign(turn, tc.base.rosette ? turnOnRosette(tc.base.rosette, G, cell) : turnOnTorus(tc, G, cell));
    if (!turn.flat) return null;
  }
  turn.key = turnKey(turn);
  return turn;
}
/** What of a turn a flat surface has besides, on the torus of a wallpaper or the strip of a frieze. */
function turnOnTorus({ lat: { e1, e2, inv, frieze, pa, pb }, vals, base }, G, cell) {
  // (a slide's value: the first power in its table, the identity where the table has no more)
  const back = (powers) => (powers.length > 1 && vals[powers[1]].r ? 1 : 0);
  return {
    lat: { e1: e1.slice(), e2: e2.slice(), inv: frieze ? [inv[0], inv[1], 0, 0] : inv.slice(), ra: back(pa), rb: back(pb) },
    flat: onTorus(G, cell.inv, cell.E1, cell.E2), ends: frieze ? { y: base.stripHalf } : undefined,
  };
}
/** The same on a rosette, whose square has its point in its middle: ρ turns the square's corners out of it, and nothing is kept there. */
function turnOnRosette({ cell: side, fade }, G, cell) {
  const mid = 0.5 * side;
  return { lat: { e1: [0, 0], e2: [0, 0], inv: [0, 0, 0, 0], ra: 0, rb: 0 }, flat: onCell(G, cell.inv, cell.E1, cell.E2), ends: { at: [mid, mid], r: mid * fade } };
}
const turnKey = (t) => t.uid + '|' + t.kind + '|' + t.vi + '|' + t.at + '|' + t.G.map((x) => x.toFixed(7)).join(',')
  + (t.flat ? '|' + t.flat.M.join(',') + '/' + t.flat.t.map((x) => x.toFixed(6)).join(',') : '') + (t.pre ? '|moved' : '');

/** The same for a piece of the hyperbolic plane whose frame is not the surface's own: S carries that one into it, Si back (fluid-domain-kernel.js, openDomainH). */
export function tcTurnMoved(turn, S, Si) {
  const out = { ...turn, G: mul3(mul3(S, turn.G), Si), pre: Array.from(Si) };
  out.key = turnKey(out);
  return out;
}

/**
 * Which way the copy of the surface's piece at the point x runs, by a turn's own account: 1 where its value turns
 * time round, 0 where it does not. (x in the frame of the fluid's piece.) tcLocate's walk, with nothing kept of it but
 * that: the shader that marks the copies (fluid-turn-gl.js) walks the same way, and this is what it is checked against.
 */
export function tcTurnSide(turn, x, most = 96) {
  const kind = turn.kind, walls = turn.walls, p0 = turn.p0;
  let qx = x[0], qy = x[1], qz = x[2] === undefined ? 1 : x[2], side = 0;
  if (turn.pre) { const P = turn.pre, a = P[0] * qx + P[1] * qy + P[2] * qz, b = P[3] * qx + P[4] * qy + P[5] * qz; qx = a; qy = b; }
  if (kind === 'H') qz = Math.hypot(1, qx, qy);
  else if (kind === 'S') { const l = Math.hypot(qx, qy, qz) || 1; qx /= l; qy /= l; qz /= l; }
  else {
    const L = turn.lat, dx = qx - p0[0], dy = qy - p0[1];
    const i = L ? Math.round(L.inv[0] * dx + L.inv[1] * dy) : 0, j = L ? Math.round(L.inv[2] * dx + L.inv[3] * dy) : 0;
    if (i || j) { qx -= i * L.e1[0] + j * L.e2[0]; qy -= i * L.e1[1] + j * L.e2[1]; side = (Math.abs(i) * L.ra + Math.abs(j) * L.rb) & 1; }
    qz = 1;
  }
  for (let s = 0; s < most; s++) {
    let best = null, bd;
    if (kind === 'H') bd = qz * (1 - 1e-9);
    else if (kind === 'S') bd = -(qx * p0[0] + qy * p0[1] + qz * p0[2]) - 1e-12;
    else bd = (qx - p0[0]) * (qx - p0[0]) + (qy - p0[1]) * (qy - p0[1]) - 1e-9;
    for (const wl of walls) {
      const w = wl.w;
      const d = kind === 'H' ? qz * w[2] - qx * w[0] - qy * w[1]
        : kind === 'S' ? -(qx * w[0] + qy * w[1] + qz * w[2])
        : (qx - w[0]) * (qx - w[0]) + (qy - w[1]) * (qy - w[1]);
      if (d < bd) { bd = d; best = wl; }
    }
    if (!best) break;
    const gi = best.gInv, nx = gi[0] * qx + gi[1] * qy + gi[2] * qz, ny = gi[3] * qx + gi[4] * qy + gi[5] * qz, nz = gi[6] * qx + gi[7] * qy + gi[8] * qz;
    qx = nx; qy = ny; qz = kind === 'H' ? Math.hypot(1, nx, ny) : nz;
    side ^= best.r;
  }
  return side;
}

/**
 * Which copy of the surface's own piece the point x lies in: { g, f, vi } with x in g · (the piece), f the inverse
 * of g, and vi the number of g's value. (x in the coordinates of the fluid's domain.) A walk across the walls,
 * each step to the nearer copy of p0; on a flat surface whole slides of the lattice are taken off first. most: so many walls and no more.
 */
const _locF = new Array(9);
const _locTmp = new Array(9);

export function tcLocate(tc, x, most = 400) {
  const N = tc.N, kind = tc.kind, walls = tc.walls;
  let stepped = false, vi = 0, qx, qy, qz;
  let fCur = _locF, fAlt = _locTmp;
  if (kind === 'H') { qx = x[0]; qy = x[1]; qz = Math.hypot(1, qx, qy); }
  else if (kind === 'S') { const l = Math.hypot(x[0], x[1], x[2]) || 1; qx = x[0] / l; qy = x[1] / l; qz = x[2] / l; }
  else {
    const L = tc.lat, o = tc.p0, dx = x[0] - o[0], dy = x[1] - o[1];
    const i = L ? Math.round(L.inv[0] * dx + L.inv[1] * dy) : 0, j = !L || L.frieze ? 0 : Math.round(L.inv[2] * dx + L.inv[3] * dy);
    qx = x[0]; qy = x[1]; qz = 1;
    if (i || j) {
      const sx = i * L.e1[0] + j * L.e2[0], sy = i * L.e1[1] + j * L.e2[1], oa = L.pa.length, ob = L.pb.length;
      qx = x[0] - sx; qy = x[1] - sy;
      fCur[0] = 1; fCur[1] = 0; fCur[2] = -sx;
      fCur[3] = 0; fCur[4] = 1; fCur[5] = -sy;
      fCur[6] = 0; fCur[7] = 0; fCur[8] = 1;
      stepped = true;
      vi = tc.mul[L.pa[((i % oa) + oa) % oa] * N + L.pb[((j % ob) + ob) % ob]];
    }
  }
  const p0 = tc.p0, p00 = p0[0], p01 = p0[1], p02 = p0[2];
  const tol = kind === 'E' ? 1e-9 * tc.scale * tc.scale : 0;
  const nw = walls.length;
  for (let s = 0; s < most; s++) {
    // (how near q is to p0, and whether a wall's copy of p0 is nearer: the larger this measure, the farther)
    let best = null, bd;
    if (kind === 'H') bd = qz * (1 - 1e-9);
    else if (kind === 'S') bd = -(qx * p00 + qy * p01 + qz * p02) - 1e-12;
    else bd = (qx - p00) * (qx - p00) + (qy - p01) * (qy - p01) - tol;
    for (let wi = 0; wi < nw; wi++) {
      const wl = walls[wi], w = wl.w;
      const d = kind === 'H' ? qz * w[2] - qx * w[0] - qy * w[1]
        : kind === 'S' ? -(qx * w[0] + qy * w[1] + qz * w[2])
        : (qx - w[0]) * (qx - w[0]) + (qy - w[1]) * (qy - w[1]);
      if (d < bd) { bd = d; best = wl; }
    }
    if (!best) break;
    const gi = best.gInv;
    const nx = gi[0] * qx + gi[1] * qy + gi[2] * qz;
    const ny = gi[3] * qx + gi[4] * qy + gi[5] * qz;
    const nz = gi[6] * qx + gi[7] * qy + gi[8] * qz;
    qx = nx; qy = ny;
    qz = kind === 'H' ? Math.hypot(1, nx, ny) : nz;
    if (!stepped) {
      for (let k = 0; k < 9; k++) fCur[k] = gi[k];
      stepped = true;
    } else {
      mulInto(fAlt, gi, fCur);
      const sw = fCur; fCur = fAlt; fAlt = sw;
    }
    vi = tc.mul[vi * N + best.vi];
  }
  if (!stepped) return { g: I3, f: I3, vi: 0 };
  const f = fCur.slice();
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

// ---------------------------------------------------------------------------------------------------------------
// Which copy of the pattern a view stands on. (Hyperbolic surfaces: the plane and the sphere are never stood anew.)
//
// A view is told from one tile of the pattern (tree.js: st.root and st.view). As long as it is, it stands on one copy,
// however far a hand, Play or a slider takes the picture, and from wherever that is looked at for a moment: the figure
// and the open tile of Unfold have a place of their own that they are seen from (torus-print.js, through). Told from
// another tile in the same picture (model.js: settle, restand, nameView), the view stands on the copy that the symmetry
// between the two leads to, and nothing else changes it.
//
// Until Thu 24 Dec 2026 the copy was looked for at every picture, by the motion since the picture before. Of 40 views
// by lot the open tile had another copy's colours in 16 to 20 (∗642, 3333, 23∞, o3), and after a hand's slides in every
// second one: the right ones came at a stroke, as the figure went over to the Pattern itself (0.56 of the copies' way).

/** So many assignments of one view are counted at the most: the one that is on, and those that were tried before it. */
const COUNTED = 8;
/**
 * By a surface's state (model.st): for each assignment that its view was looked at under, by its number, the plan that looked last
 * and the number of the copy's value there: { tc, vi }. Since a Cut, `by`: { y, P, laid }, the pair of pants of now that the
 * pieces of before are told by, the motion from its frame to that of the pair they stand on, and the last plan of before that
 * was made for the scrolls (tcCutAnew). A view told from another tile has a list of its own, and the one before stays as it was,
 * for who puts that view back.
 *
 * By the assignment, and not by the plan: a slider makes a plan at each step, and the Jets' and the Clocks' are two. Until Fri
 * 25 Dec 2026 each plan had a count of its own, and one that had been out of use for a while was drawn by again when the slider
 * came back to its number: the scrolls had other colours there, and nowhere beside it.
 */
const standings = new WeakMap();

const numberOf = (tc, v) => tc.index.get(valKey(v)) || 0;
/** The number of the copy that a view stands on for the plan `tc`: by its list, where this is kept. `frames`: where the pairs of pants stand in the picture, for who has them. */
function standsIn(list, tc, frames = null) {
  const own = list.get(tc.uid);
  if (own && own.tc === tc) return own.vi;
  const vi = own ? numberOf(tc, own.tc.vals[own.vi]) : beginsIn(list, tc, frames);
  list.set(tc.uid, { tc, vi });
  if (list.size > COUNTED) list.delete(list.keys().next().value);
  return vi;
}

/**
 * Where an assignment begins that the view was not looked at under before. One that was tried before and comes back: where it was.
 * Else it goes on from the one before it, by the near symmetry of the copy that this had the view on: so what the two have in
 * common stays as it was, the colours where the times alone are put on or taken off. (Until Fri 25 Dec 2026 each began on the
 * first copy, and after a slide all the colours changed with the times)
 */
function beginsIn(list, tc, frames) {
  const before = [...list.values()].reverse(), [one] = before, { base, text } = tc;
  // (nobody has looked yet: as an address has it, or as the surface opens)
  if (!one) return (list.since || []).reduce((vi, step) => toldOn({ tc, vi }, step), tc.index.get(list.named) || 0);
  const had = before.find((e) => e.tc.text === text && !e.by && tcGroup(e.tc.base) === tcGroup(base));
  if (had) return numberOf(tc, had.tc.vals[had.vi]);
  if (toldBy(one).y !== base.domPants && !frames) return 0;
  const A = overBy(one, base, frames);
  return tcLocate(tc, apply3(mul3(mul3(invIso('H', A), one.tc.reps[one.vi]), A), tc.p0)).vi;
}

/** What the view of the state `st` stands on: to be kept with st.view and st.root by whoever takes them away and puts them back (tcStandAgain). */
export const tcStanding = (st) => standings.get(st) || null;
/** And that is put back; null: the picture has leapt to a place that no motion led to, and stands on the first copy again, as when the surface was opened. */
export function tcStandAgain(st, list) { if (list) standings.set(st, list); else standings.delete(st); }

/**
 * That copy in an address (page-address.js, `copy=`): its value, for the plan `now` (null: the Jets' piece is still to be made, and the plan that another print had of this assignment says it), and '' for the one that the
 * surface opens on. A view is told from whatever tile its middle is on,
 * and until Fri 25 Dec 2026 a link made after a drag had it stand on the first copy there: all of the picture had other colours, or other times.
 */
export function tcCopyWord(list, now, shown = true) {
  // (of 2222 it is how that lies to the square pillow, which nothing else in an address says: with a guess the shape, and what Unfold lays open, had the colours of another copy. With no colours shown a slide of it is the same shape,
  // and is not said; turned, the names on its points stood on their heads in the link, and after a second cut the bands went round it another way)
  if (list?.told) return shown ? list.told.word : list.told.turned;
  if (!shown) return '';
  const tc = now ?? list?.get(tcUid())?.tc;
  // (a flat surface and a round one have none: they are told from one tile)
  const vi = list && tc?.kind === 'H' && standsIn(list, tc);
  return vi ? wordOfCopy(tc.vals[vi]) : tc || list?.since ? '' : (list?.named || '').replace('|', '_');
}
const wordOfCopy = (v) => (valIsId(v) ? '' : valKey(v).replace('|', '_'));
/** And read back ('': the first copy): the view of the state `st` stands there as it is told now, for whichever plan looks by it first. */
export function tcStandOn(st, word) {
  const list = new Map();
  standings.set(st, list);
  if (!st.pair) { list.named = word.replace('_', '|'); return; }
  // (2222: how it lies to the square one. Six numbers that somebody has typed may be those of no pillow, or of one that is told from other points)
  const at = word.split('_').map(Number), [a, b, c, d, x, y] = toldBack(at);
  if (isMark(st, [a, b, c, d, 2 * x, 2 * y])) list.told = keptTold(st, at);
}

/**
 * The view of the state `st` is told from another tile by now, and the picture is the same. `was`: where the surface's pairs of
 * pants stood in it, told from the tile before (geo.M); `geo`: the surface, told from the one now.
 */
export function tcToldAnew(st, was, geo) {
  const list = standings.get(st);
  if (!list) return;
  const next = new Map(), step = { was, now: geo.M, geo };
  for (const [uid, one] of list) next.set(uid, { ...one, vi: toldOn(one, step) });
  // (an address has said where it stands, and no plan has looked by it yet: the first is told of what came between)
  if (!list.size) {
    if (was.every((M, y) => M.every((v, i) => Math.abs(v - step.now[y][i]) < 1e-6 * (1 + Math.abs(v))))) return;
    // (and after so many nobody looks: a print without colours is up, and goes on for hours)
    if (list.since?.length >= 60) { standings.delete(st); return; }
    Object.assign(next, { named: list.named, since: [...(list.since || []), step] });
  }
  standings.set(st, next);
}
/** The number of the copy after such a step: { was, now, geo }. */
function toldOn({ tc, vi, by }, { was, now, geo }) {
  const { y, C } = toldBy({ tc, by });
  if (!was[y] || !now[y]) return vi;
  // (the symmetry that takes the piece's frame, told from the one, to the same told from the other: known by where it
  // carries the piece's own point. The plan may be one of another shape, that is still to be drawn by again)
  const G = mul3(invIso('H', now[y]), was[y]), D = mul3(mul3(C, by ? G : asIn(tc, geo, G) || G), invIso('H', C));
  // (all the way home, however far that is: deep in a cusp of the half-plane a step of a hand goes round it thousands of times. Until Wed 30 Dec 2026 the count ended after 400 walls, and the colors were others once the picture had come out again)
  return tc.mul[vi * tc.N + tc.inv[tcLocate(tc, apply3(D, tc.p0), 1e6).vi]];
}

/**
 * A Cut is made: the picture is the same, and the surface has other pairs of pants from now on. `M`: where those of the state `st`
 * stood in it; `next`: the state now, and `N` where its own stand. What the view stood on is told by one of these, so that the next
 * piece can be laid over the last one whatever the picture does until then (linkOf). `isAsked`: nobody cuts, and it is only asked how it would be (mini-shape.js).
 */
export function tcCutAnew(st, M, next, N, isAsked = false) {
  const list = standings.get(st);
  if (!list) return;
  const told = new Map(), y = next.root;
  for (const [uid, one] of list) {
    const { y: was, P, laid } = one.by || { y: one.tc.base.domPants, P: I3, laid: last?.uid === uid ? last.laid : null };
    told.set(uid, { ...one, by: { y, P: mul3(mul3(P, invIso('H', M[was])), N[y]), laid } });
  }
  if (last && !isAsked) last.laid = null;
  standings.set(next, told);
}

/**
 * What the view of the surface (`link`: tcPlan) stands on under the assignment that is on, told in the shape that its sliders have it in now: as the next plan would tell it, for who only asks how the surface would be and makes none (mini-shape.js). `pieceLike`: the piece
 * of that shape that is as another one. A Cut that is put away afterwards has the last piece in its own shape before it so; and once one has been put away (`by`) it is told by the pairs of pants that there are without it. What cannot be followed there is told no more.
 */
export function tcReshaped(link, pieceLike) {
  const own = standings.get(link.st)?.get(tcUid()), next = new Map();
  if (own && link.frames) {
    const { tc } = own, cut = own.by ? own : null, base = pieceLike(tc.base), grp = tcGroup(base), is = grp && carryOver(tc, base, grp, link, cut);
    if (is) next.set(tc.uid, { vi: cut ? is.stands : own.vi, tc: { ...tc, base, p0: Array.from(grp.p0), scale: grp.scale, walls: valuedWalls(grp, base, wallWords(grp), is.std, tc, tc.m), depth: 0, shape: link.shape, pantsKey: link.pantsKey } });
  }
  standings.set(link.st, next);
}

/**
 * The same of 2222 (tcToldFrom). `was` and `now`: its states before the Cut and after it, and the picture is the same; `base`: its
 * own piece now. Returns the view of `now`: told from another tile, where the point that this piece lies round would else be on
 * another copy than the last piece's own. (Which copy a flat surface stands on is said by its view and by nothing else.)
 */
export function tcPillowAnew(was, now, base) {
  const told = tcToldFrom(was), p = modelOf(was), q = modelOf(now), put = (s, [u, v]) => [u * s.v1[0] + v * s.v2[0], v * s.v2[1], 1];
  const count = ([x, y]) => { const v = y / p.v2[1]; return [(x - v * p.v2[0]) / p.v1[0], v]; };
  const own = ({ pieceUV: [u, v], gaussU: [a, b, c, d] }) => [a * u + b * v, c * u + d * v];
  let R = mul3(invMove(was.view), now.view), { view } = now;                  // (R: from the plane of now to that of before)
  const on = last?.uid === tcUid() && last.tc.told ? last.tc : null;
  if (on && base?.pieceUV) {
    const home = put(p, toldAs(thenTold(toldBack(told.at), on.told.at), own(on.base))), x = apply3(R, put(q, own(base)));
    let near = null, least = Infinity;
    for (const s of [1, -1]) {
      const [i0, j0] = count([home[0] - s * x[0], home[1] - s * x[1]]).map(Math.round);
      for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
        const [dx, dy] = put(p, [i, j]), far = Math.hypot(s * x[0] + dx - home[0], s * x[1] + dy - home[1]);
        if (far < least - 1e-9) { least = far; near = [s, 0, dx, 0, s, dy, 0, 0, 1]; }
      }
    }
    if (near[0] < 0 || near[2] || near[5]) { R = mul3(near, R); view = mul3(was.view, R); }
  }
  const at = (u, v) => count(apply3(R, put(q, [u, v]))), [o, e, f] = [at(0, 0), at(1, 0), at(0, 1)], half = (v) => Math.round(2 * v) / 2;
  const step = [e[0] - o[0], f[0] - o[0], e[1] - o[1], f[1] - o[1]].map(Math.round);
  standings.set(now, Object.assign(new Map(), { told: keptTold(now, thenTold(told.at, [...step, half(o[0]), half(o[1])])) }));
  return view;
}

/**
 * The view, kept on one copy. `T` carries the picture into the frame of the fluid's domain, as the page builds it from
 * the tile that the view of the state `st` is told from; given back with the copy's own element in front, so that the
 * picture is the same whichever tile that is.
 */
export function tcViewInto(tc, T, st) {
  let list = standings.get(st);
  if (!list) standings.set(st, list = new Map());
  return mul3(tc.reps[standsIn(list, tc)], T);
}

/** The colour number of the copy `vi`, for a thing whose own colour number at home is `c`. */
export const tcColorOf = (tc, vi, c = 0) => tc.vals[vi].p[c % tc.n];
