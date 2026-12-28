// tc-inks.js — "Time + Color" on the hyperbolic plane with the colours carried over the walls of the fluid's piece, in place of a copy of the
// surface for each of them.
//
// The fluid of an assignment runs on the piece of the symmetries that cost nothing: as many copies of the surface's own piece as the assignment has values
// (tc-kernel.js, fluid-domain-kernel.js). His note of Sun 27 Dec 2026, 15:01, of oo with two colours: "I just tried to make a colored version of the OO, and it
// said, No solution found. The piece of the surface that two copies make is too large for the fluid. Maybe try to solve it. I want to be able to see what it looks
// like." A surface with a handle is long, and two of it one behind the other reach out of the grid: of 883 settings on the 56 closed hyperbolic surfaces of the
// catalogue as they open (the least offset in 2, 3, 4, 5, 6 and 8 of each generator, and of all of them) 428 were refused for that.
//
// But a colour is nothing to the flow: a jet pushes as hard whatever its ink is. So copies are needed for the times alone. With colours and no times the piece is the
// surface's own, and the law, ink(g x) = σ(g) ink(x), is what happens at its walls: past a wall lies what the piece has at home, in the colours of the copy behind it, and as
// ink flows in over a wall it comes in those (color-sym.js: a linear map of colours for each). That is the flow that the many copies would have, and the ink too but for what the
// passes clamp of a single channel. It is no larger than the picture without colours, as sharp, and as quick; every closed surface that has a fluid has it in colours.
//
// The maps are those of a wheel of inks. An offset turns it, and so does what flips it: every permutation of two colours or three, and of more those that keep who stands beside
// whom. For another one, and where time turns round (the film of the last period holds its ink as it is: fluid-turn-gl.js), there are the copies alone.

import { ORIGIN, mul, apply, inv, toOrigin } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { tcLocate } from './tc-kernel.js';
import { wheelOf, wheelCode, turnInk, turnInkBack } from './color-sym.js';

/** How many copies of the surface's own piece the fluid's piece `d` holds: one for each value of its assignment, or where the colours are carried over its walls one for each time. */
export const copiesOn = (d) => d?.times?.N ?? d?.tc?.N ?? 1;

/** Whether that is one copy, or no assignment is on: what is laid on such a piece has no image in another copy that must be laid as well. */
export const isAlone = (d) => !d.tc || d.times?.N === 1;

const movesColors = (v) => v.p.some((x, c) => x !== c);
/** Whether the colours of the assignment `tc` can be carried over walls. */
export const inksCanCross = (tc) => tc.kind === 'H' && !tc.turns && tc.vals.some(movesColors) && tc.vals.every((v) => wheelCode(v.p) >= 0);

/**
 * The part of the assignment `tc` that is in time, told as a plan of its own: { …tc, N, vals, mul, inv, reps, walls, hold }, one value to each time, with the least of its values in `tc` as `first`.
 * (A colour and a time are two factors, so times multiply by themselves.) Of what the fluid is held to (tc-kernel.js, tcHoldCurved) that is left which costs time.
 */
export function timesOf(tc) {
  const { N, vals, mul: table } = tc, first = [], of = vals.map(({ t }, v) => { const at = first.findIndex((x) => vals[x].t === t); return at < 0 ? first.push(v) - 1 : at; }), n = first.length;
  const list = tc.hold ? tc.hold.list.filter((g) => g.parts) : [];
  return {
    ...tc, N: n, first, vals: first.map((v) => ({ p: vals[v].p.map((_, c) => c), t: vals[v].t })),
    mul: Int16Array.from({ length: n * n }, (_, i) => of[table[first[Math.floor(i / n)] * N + first[i % n]]]), inv: Int16Array.from(first, (v) => of[tc.inv[v]]),
    reps: first.map((v) => tc.reps[v]), walls: tc.walls.map((wl) => ({ ...wl, vi: of[wl.vi] })), hold: list.length ? { ...tc.hold, list, key: tc.hold.key + '|times' } : null,
  };
}

/** And told so, no time at all: one copy. For colours whose times the fluid's grid does not hold. */
export const noTimesOf = (tc) => ({ ...tc, N: 1, first: [0], vals: [{ p: tc.vals[0].p, t: 0 }], mul: Int16Array.of(0), inv: Int16Array.of(0), reps: [tc.reps[0]], walls: tc.walls.map((wl) => ({ ...wl, vi: 0 })), hold: null });

/**
 * The fluid's piece `d` of the times of `tc` alone (timesOf), with the colours of `tc` carried over its walls: each wall with the number of what the copy behind it has (`colorSwap`), and
 * `times`, which of the values of `tc` have a copy on it.
 */
export function withInks(d, tc, times) {
  const own = d.mid ? (g) => mul(mul(d.midInv, g), d.mid) : (g) => g;   // (a wall in the frame of the surface's own piece, in which `tc` knows its symmetries)
  tc.hold = times.hold;
  tc.turn = null;
  return {
    ...d, tc, cusps: [], times: { N: times.N, first: times.first }, colorSym: wheelOf(tc.n),
    walls: d.walls.map((wall) => ({ ...wall, colorSwap: wheelCode(tc.vals[tcLocate(tc, apply(own(wall.g), ORIGIN)).vi].p) })),
  };
}

/**
 * How the ink of the piece `a` is the ink of the piece `b` where the two lie under one picture (`pa` and `pb`: picToDomMatrix, with the colours of the copy that each has there): a linear map of
 * colours, column by column, or null where every colour stays.
 */
export function inkBetween(a, pa, b, pb) {
  if (!(a.colorSym && pa.colorPerm) && !(b.colorSym && pb.colorPerm)) return null;
  const seen = (rgb) => (a.colorSym ? turnInk(a.colorSym, rgb, pa.colorPerm) : rgb), home = (rgb) => (b.colorSym ? turnInkBack(b.colorSym, rgb, pb.colorPerm) : rgb);
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((rgb) => home(seen(rgb)));
}

/** Of the nozzles laid in every copy of the surface (jet-copies.js, tcNozzles) those that stand on the piece `d`. */
export const onPiece = (d, nozzles) => (d.times ? nozzles.filter((nz) => d.times.first.includes(nz.tcv)) : nozzles);

/** What the copies have (foldPoint) that lie round the place q of the piece `d`, as far from it as `far`: more than the piece's own where a wall goes by, a cone point's or a corner's own. */
export function inksRound(d, q, far) {
  const at = inv(toOrigin(q)), sh = Math.sinh(far), ch = Math.cosh(far);
  return Array.from({ length: 24 }, (_, i) => { const a = 0.1 + (Math.PI * i) / 12; return foldPoint(d, apply(at, [sh * Math.cos(a), sh * Math.sin(a), ch])).colorPerm; });
}

/** The number of the colour that a place of the piece `d` has at home, where it shows the colour c in the copy `perm` (foldPoint). */
export const colorAtHome = ({ colorSym: { mode: n } }, perm, c) => (((perm[1] ? perm[0] - c : c - perm[0]) % n) + n) % n;
