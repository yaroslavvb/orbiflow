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
//
// Where time by itself moves the colours (tc-store.js, `step`) the times are those within a beat, for with each beat the flow comes round: an offset of a whole beat is another colour and no other time, and is carried over the walls as one (tc-group.js, flowValue).
//
// And where the copies for the times do not fit either, each time has a sheet of its own in the fluid's pictures (fluid-sheets.js): the piece is the surface's own again, and its walls lead from sheet to sheet as they lead from colour to colour.

import { ORIGIN, mul, apply, inv, toOrigin } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { tcLocate, tcHoldSheets } from './tc-kernel.js';
import { flowOf, mod, permMul, permShift } from './tc-group.js';
import { wheelOf, wheelOnSheets, wheelCode, wallCode, crossInk, inkOfCode, turnInk, turnInkBack } from './color-sym.js';
import { tcRecolour } from './ink-palette.js';
import { MOST_SHEETS } from './fluid-sheets.js';

/** How many copies of the surface's own piece the fluid keeps on the piece `d`: one for each value of its assignment, or where the colours are carried over its walls one for each time. */
export const copiesOn = (d) => d?.times?.N ?? d?.tc?.N ?? 1;
/** How many sheets its pictures have (fluid-sheets.js): each of those copies has one then. 0 where they have none. */
export const sheetsOf = (d) => d?.colorSym?.sheets || 0;
/** And how many of the copies lie on one grid, side by side in the plane. */
export const copiesOnGrid = (d) => (sheetsOf(d) ? 1 : copiesOn(d));

/** Whether that is one copy, or no assignment is on: the grid is the surface's own then, and what it cannot carry has no image in another copy that it could. */
export const isAlone = (d) => !d.tc || copiesOnGrid(d) === 1;

/**
 * The part of the assignment `tc` that is in time, told as a plan of its own: { …tc, N, vals, flow, mul, inv, reps, walls, hold }, one value to each time, with the least of its values in `tc` as `first`.
 * (A colour and a time are two factors, so times multiply by themselves; and the times within a beat do too.) Of what the fluid is held to (tc-kernel.js, tcHoldCurved) that is left which costs time.
 * `by`: the values whose times are meant, those within a beat, or the offsets' own (tc.vals).
 */
export function timesOf(tc, by = flowOf(tc)) {
  const { N, vals, mul: table } = tc, first = [], of = by.map(({ t }, v) => { const at = first.findIndex((x) => by[x].t === t); return at < 0 ? first.push(v) - 1 : at; }), n = first.length;
  const list = tc.hold ? tc.hold.list.filter((g) => g.parts) : [], inTime = (from) => first.map((v) => ({ p: from[v].p.map((_, c) => c), t: from[v].t }));
  return {
    ...tc, N: n, first, vals: inTime(vals), flow: inTime(flowOf(tc)),
    mul: Int16Array.from({ length: n * n }, (_, i) => of[table[first[Math.floor(i / n)] * N + first[i % n]]]), inv: Int16Array.from(first, (v) => of[tc.inv[v]]),
    reps: first.map((v) => tc.reps[v]), walls: tc.walls.map((wl) => ({ ...wl, vi: of[wl.vi] })), hold: list.length ? { ...tc.hold, list, key: tc.hold.key + '|times' } : null,
  };
}

/**
 * Whether each time of the assignment `tc` can have a sheet of its own, with its colours over the walls. (Not where time turns round: a copy that runs backwards catches what another blows, by a film of one grid.)
 * The sheets are for the times of the whole period, the offsets' own, also where that has several beats: they are counted round, and once round a beat alone every colour would have moved. So there are as many as the same offsets have without a step.
 */
export const canHaveSheets = (tc) => { const { N } = timesOf(tc, tc.vals); return tc.kind === 'H' && !tc.turns && N > 1 && N <= MOST_SHEETS && tc.vals.every(({ p }) => wheelCode(p) >= 0); };

/** And told so, no time at all: one copy, as the piece itself is that has a sheet for each. */
export const noTimesOf = (tc) => ({ ...tc, N: 1, first: [0], vals: [{ p: tc.vals[0].p, t: 0 }], flow: [{ p: tc.vals[0].p, t: 0 }], mul: Int16Array.of(0), inv: Int16Array.of(0), reps: [tc.reps[0]], walls: tc.walls.map((wl) => ({ ...wl, vi: 0 })), hold: null });

/**
 * The fluid's piece `d` of the times of `tc` alone (timesOf), with the colours of `tc` carried over its walls: each wall with the number of what the copy behind it has (`colorSwap`), and
 * `times`, which of the values of `tc` have a copy on it.
 */
export function withInks(d, tc, times) {
  tc.hold = times.hold;
  tc.turn = null;
  return carried(d, tc, { N: times.N, first: times.first }, wheelOf(tc.n), 0, flowOf(tc));
}
/** The surface's own piece `d` with the colours of `tc` over its walls, and a sheet for each of its times: the k-th has what the first shows k steps later. The least of the values at that time is its `first`. */
export function withSheets(own, tc) {
  const d = { ...own, ...clearOfSides(own) };
  const { N, vals, first } = timesOf(tc, tc.vals), step = tc.m / N;
  tc.hold = tcHoldSheets(tc, N);
  tc.turn = null;
  return carried(d, tc, { N, first: first.slice().sort((a, b) => vals[first.indexOf(a)].t - vals[first.indexOf(b)].t) }, wheelOnSheets(tc.n, N), step, tc.vals);
}
/**
 * The box of the disc that the pictures of the piece show, where each square has one. It ends by the rim of the disc, at RIM (polyBoundingBox), and where the piece comes as near to that as the box does a place by its side was read with what lies across it:
 * on the next sheet, another place at another time. There the box goes on to BEYOND, a fiftieth of its own side, over ground on which nothing is. (`ownHalf`: the half sides that it had, by which it is asked how far out a jet may stand: jet-nozzles.js, cellAt)
 */
const RIM = 0.98, BEYOND = 1.02;
function clearOfSides({ domCenter: c, domHalf: h }) {
  const side = (i, to) => { const x = to * (c[i] + to * h[i]); return x > RIM - 1e-6 ? BEYOND : x; }, ends = [0, 1].map((i) => [side(i, -1), side(i, 1)]);
  return { domCenter: ends.map(([a, b]) => (b - a) / 2), domHalf: ends.map(([a, b]) => (a + b) / 2), ownHalf: h };
}
/** (`step`: so many parts of the period from one sheet to the next; `by`: the values of the symmetries across the walls as this piece has them) */
function carried(d, tc, times, sym, step, by) {
  const own = d.mid ? (g) => mul(mul(d.midInv, g), d.mid) : (g) => g;   // (a wall in the frame of the surface's own piece, in which `tc` knows its symmetries)
  const over = (g) => { const { p, t } = by[tcLocate(tc, apply(own(g), ORIGIN)).vi]; return wallCode(sym, wheelCode(p), step ? t / step : 0); };
  return { ...d, tc, cusps: [], times, colorSym: sym, walls: d.walls.map((wall) => ({ ...wall, colorSwap: over(wall.g) })), _nearbyGroup: null };   // (what is kept of the walls' products says nothing of sheets: fluid-domain-copies.js)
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

/**
 * How the piece `b` comes by what the piece `a` had, the two under one picture: { M, ink, from }, once, or for each of b's sheets (fluid-gl-fold.js, runRemap). `M` leads from b's frame to a's, `ink` from a's colours to b's, and `from` is the sheet of `a`
 * that the picture stands on. To another sheet of `b` than the one it stands on there itself leads a symmetry that costs so many steps: a place has on that sheet what the place that the symmetry takes it to has on this one, in the colours that it gives.
 */
export function waysBetween(a, pa, b, pb) {
  const M = mul(pa.M, inv(pb.M)), from = sheetsOf(a) ? pa.colorPerm[2] : 0;
  if (!sheetsOf(b)) return [{ M, ink: inkBetween(a, pa, b, pb), from }];
  return Array.from({ length: sheetsOf(b) }, (_, s) => {
    const { g, code } = wayToSheet(b, pb, s);
    return { M: mul(M, g), ink: inkBetween(a, pa, b, { ...pb, colorPerm: crossInk(b.colorSym, pb.colorPerm, code) }), from };
  });
}
/** A symmetry that leads from the sheet that the picture stands on, `pic` (picToDomMatrix), to the sheet `s`, in the frame of the piece `d`; and what it does to the colours (wheelCode). */
export function wayToSheet({ tc, times: { N }, mid, midInv }, pic, s) {
  const v = tc.vals.findIndex(({ t }) => t === (tc.m / N) * ((s - pic.colorPerm[2] + N) % N));
  return { g: mid ? mul(mul(mid, tc.reps[v]), midInv) : tc.reps[v], code: wheelCode(tc.vals[v].p) };
}

/**
 * How the specks afloat on the piece `a` go over to the piece `b`, by the way of b's first sheet, or of all of it (waysBetween): { ways, spread }, where `ways` lead from a's frame to b's, for each of a's sheets, or once. Under one assignment a speck
 * goes to the sheet of its time. Under another (`spread`) it is as good on any, for it is seen at some of its places then, and they are laid out over all of b's (fluid-sparks-gl.js, remapH).
 */
export function specksBetween(a, b, { M, from = 0 }) {
  const back = M ? inv(M) : [1, 0, 0, 0, 1, 0, 0, 0, 1], stood = { colorPerm: [0, 0, from] };
  return { ways: sheetsOf(a) ? Array.from({ length: sheetsOf(a) }, (_, s) => mul(back, wayToSheet(a, stood, s).g)) : [back], spread: !!sheetsOf(b) && a.tc?.uid !== b.tc.uid };
}

/**
 * An ink that is laid on the piece `d`, as it is laid there again `beats` beats later (or, below 0, so many before): so many steps of its assignment on. Where the walls carry the colours the ink is as the piece has it at home, and that is a turn of their
 * wheel, which a wall's own turn does not mind. Elsewhere the hue is turned as a copy's is, `perm` first where it is a copy's (null: it is where it was laid).
 */
export function inkLater({ tc: { n, step = 0 }, times, colorSym: sym }, rgb, beats, perm = null) {
  const on = mod(step * beats, n), by = on ? permShift(n, on) : null;
  if (times) return by ? turnInk(sym, rgb, inkOfCode(sym, wheelCode(by))) : rgb;
  return tcRecolour(n, rgb, by && perm ? permMul(by, perm) : by || perm);
}

/** Of the nozzles laid in every copy of the surface (jet-copies.js, tcNozzles) those that stand on the piece `d`. */
export const onPiece = (d, nozzles) => (d.times ? nozzles.filter((nz) => d.times.first.includes(nz.tcv)) : nozzles);

/** What the copies have (foldPoint) that lie round the place q of the piece `d`, as far from it as `far`: more than the piece's own where a wall goes by, a cone point's or a corner's own. */
export function inksRound(d, q, far) {
  const at = inv(toOrigin(q)), sh = Math.sinh(far), ch = Math.cosh(far);
  return Array.from({ length: 24 }, (_, i) => { const a = 0.1 + (Math.PI * i) / 12; return foldPoint(d, apply(at, [sh * Math.cos(a), sh * Math.sin(a), ch])).colorPerm; });
}

/** The number of the colour that a place of the piece `d` has at home, where it shows the colour c in the copy `perm` (foldPoint). */
export const colorAtHome = ({ colorSym: { mode } }, perm, c) => { const n = mode || 1; return (((perm[1] ? perm[0] - c : c - perm[0]) % n) + n) % n; };
