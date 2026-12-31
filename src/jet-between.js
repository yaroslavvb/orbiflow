// jet-between.js — the nozzles between a surface's features: where there is room that no feature's nozzle comes near.
//
// His note of Sun 27 Dec 2026, 15:01, of oo in the Jets: "the surface is mostly black. There's not enough contents in it". And on
// 4 Dec, of all the famous orbifolds: "ideally avoid any black space". The jets stand at the features, one or two at each, and a
// surface of handles has few of them for its size: oo had four for 12.6 units of area, where 3333 has four for 4.2.
//
// So a surface has places besides, told by its shape:
//
//   the hyperbolic plane   A pair of pants (tree.js) has room for five nozzles, one at each of its three ends and one in the middle
//                          of each of its two hexagons. An end that is a feature has its own (jet-nozzles.js); one that is a cut has
//                          a place here, on either side of it. The flare of a funnel has two rings of them.
//   the plane              A wallpaper that a slider draws out has them a quarter, a half and three quarters of either of its steps
//                          on from its first nozzle.
//   what no slider moves   On a ball, in a strip, round a rosette's point and on a wallpaper of one shape the emptiest spot is one,
//                          then the emptiest with that filled, and so on (TUNE.ball).
//
// Which of the others have a nozzle: a place has as much of one as it is bare, none while the nearest of the features' nozzles is
// within TUNE.full, all of it from TUNE.bare on. So 3333, and all that is as full as that when it opens, has none more than it had,
// and gets them by degrees as a slider draws it out. A pair of pants that has too few of the features' for its area (TUNE.each) has
// one at a place that is nearer to them as well (TUNE.near).
//
// A place moves with the shape. A Length carries it along, a Twist turns the two sides of a cut past one another, and nothing throws
// a nozzle from one spot to another. Each has its number, its ink and its beat whichever others have a nozzle. A cut makes other pairs
// of pants, and with them other places; one that stands where one stood keeps all three, and has them in a link too (jet-place-names.js).

import { FLIP_Y, I3, ROT_PI, apply, dist, frameToward, mdot, mul, mulAll, pointOn, posOf, rot, tx, unitLn, unitPt } from './hyp.js';
import { clamp, cross3, dot3, mod, norm3 } from './gl-math.js';
import { acrossCut, geometry, seamsMirror } from './tree.js';
import { featuresOf, makeModel, sigOf, sigToken } from './model.js';
import { homeOfPiece } from './fluid-domain-hyp.js';
import { JET_INKS } from './ink-palette.js';
import { beyondOf, byName, dealt, flareName, hexName } from './jet-place-names.js';
import { pantsAround, roomBeside } from './jet-anchors-hyp.js';
import { invIso } from './tc-group.js';
import { tcToldFrom } from './tc-kernel.js';
import { ROSETTE_CELL } from './euclid-rosette.js';
import { TUNE } from './jet-look.js';

/** So many places a surface has at most, those near the middle of the fluid's piece first; and one that no slider moves. */
export const MAX_BETWEEN = 48, MAX_RIGID = 8;
/** Whether a jet is one of these, by its kind. */
export const isBetween = ({ kind }) => kind === 'cut' || kind === 'middle' || kind === 'flare';
/** A place that has a nozzle has this much of one at the least: a thinner stream is lost on the flow's grid. */
const LEAST = 0.2;

/** How much of a nozzle a place has where the nearest is `gap` off (in halves of the picture's radius, as it is in its middle): 0, or LEAST to 1. */
export function shareAt(gap) {
  const x = clamp((gap - TUNE.full) / Math.max(1e-6, TUNE.bare - TUNE.full), 0, 1);
  return x > 0 ? LEAST + (1 - LEAST) * x * x * (3 - 2 * x) : 0;
}
/** For how many jets such a place counts where the surface's room is shared out: it begins at none, so that no other jet changes its width at a stroke. */
export const countOf = (share) => Math.max(0, (share - LEAST) / (1 - LEAST));

/** How far off a cut the nozzle beside it stands, where there is so much room. */
export const awayFrom = (room) => clamp(TUNE.away * room, 0.1, 1.1);

// ---- the hyperbolic plane

/** Is this a cut with surface on its other side? (A handle's waist is a feature, and so are a mirror, a crosscap and a funnel.) */
const isCut = (c) => !!c && [c.o, c.mir, c.cross].every((x) => x === undefined);

/** The mirrors in which a point of the hexagon of the pair of pants y has images of its own, as lines: the seams where they are mirrors, and the one that runs through the top of a collar (tree.js) and swaps its first two ends. */
function mirrorsOf({ st, hex }, y) {
  const pp = st.pants[y], { w } = hex[y];
  if (pp[1].twin) return [unitLn(w[0].map((v, i) => v - w[1][i]))];
  return seamsMirror(st) || pp.some((e) => e.k !== undefined) ? w : [];
}
/** How far the point p is from its nearest image in one of these lines. */
const acrossTo = (lines, p) => 2 * Math.asinh(Math.min(...lines.map((n) => Math.abs(mdot(p, n)))));

/** The middles of the hexagons of the pair of pants y that are places of their own, as frames there: of the one alone where the other is its image (`folded`), and in a collar's top, which has a mirror through it, of the half. */
function middlesOf({ st, hex, C }, y, folded) {
  const H = hex[y], e = H.end[0], side = e.kind === 'cuff' ? pointOn(e.K, e.len / 4) : e.P || posOf(e.K);
  const F = st.pants[y][1].twin ? frameToward(unitPt(H.centre.map((v, i) => v + side[i])), side) : C[y];
  return folded ? [F] : [F, mul(mul(H.refl[2], F), FLIP_Y)];
}

/** How many of the features' nozzles stand in the pair of pants y: one to an end that is a feature, and two to a cusp. Those of a flat pair count for the one that it is joined to, for it has no room of its own. */
function ownIn({ st, hex, sides }, y) {
  const at = (e) => (e.c !== undefined ? (isCut(st.cuts[e.c]) ? 0 : 1) : (e.f !== undefined ? st.orders[e.f] : st.corners[e.k]) === Infinity ? 2 : 1);
  return st.pants[y].reduce((n, e, i) => {
    // (a twin end is the first one's image in the mirror that runs through the pair)
    const over = isCut(st.cuts[e.c]) ? acrossCut(sides, e.c, y, e.twin ? 0 : i).y : y;
    return n + at(e) + (hex[over].flat && over !== y ? st.pants[over].reduce((k, x) => k + at(x), 0) : 0);
  }, 0);
}

/** The frame that is `along` a cut from its frame K, then `off` to its left (to its right, below 0), and turned from there by `tilt`. */
const beside = (K, along, off, tilt) => mulAll(K, tx(along), rot(off < 0 ? -Math.PI / 2 : Math.PI / 2), tx(Math.abs(off)), rot(tilt));

/**
 * The places out on the flare beyond the cuff K, `len` round, to its left (`side` 1) or its right (-1): two in a ring, and four in one twice as far out. `whole`: how much of a round there is, half of one between two mirrors, which no place may stand on.
 * The inner ring blows out, and the outer one back in: it stands by the edge of the fluid's ground, where what flows out is cut off along a straight line.
 */
function onFlare(K, len, side, whole = 1) {
  const ring = (away, n, first, tilt) => Array.from({ length: whole * n }, (_, k) => beside(K, ((k + first) / n) * len, side * away, tilt));
  return [...ring(TUNE.ring, 2, 0.5, 0.6), ...ring(2 * TUNE.ring, 4, whole < 1 ? 0.5 : 0, Math.PI - 0.6)];
}

/** The places of a surface that is all flare: on the one side of its waist, or on both. */
const placesOfTube = ({ st }, { C0 }) => (st.elementary === 'ff' ? [C0, mul(C0, ROT_PI)] : [C0]).flatMap((K) => onFlare(K, st.cuts[1].len, 1).map((J) => ({ kind: 'flare', J })));

/** The name of what stands at an end of a pair of pants. */
const nameOf = (e) => (e.f !== undefined ? `f${e.f}` : e.k !== undefined ? `k${e.k}` : `c${e.c}.${e.s ?? ''}`);

/**
 * The places of a hyperbolic surface: { kind, J, id, name, gain, inks, roomy, clear }. `first`: what is known of it as it opens (firstOf), where that is asked.
 *   id     which place it is, by its pair of pants: a cut makes other pairs, whose places are others, and the pairs that it leaves keep theirs
 *   name   what it is called by what it stands beside, for its number and its ink: a middle by its hexagon, one beside a cut by that and the end whose seam arrives there, and one on a flare by its cuff
 *   inks   those that their pair of pants has already
 *   roomy  whether it has few of the features' nozzles for its area
 *   clear  how far it is from its own images in the mirrors, and a middle from the places before it in its pair: on a long thin neck they run together
 */
function placesOfPants(model, { domPants, C0 }, first = null) {
  const { st } = model, geo = model.geo || geometry(st), ends = beyondOf(st, geo.sides), out = [];
  const inkAt = new Map(featuresOf(model).flatMap((x) => (x.corners ? x.corners.map((k) => ({ k })) : [x.end]).map((e) => [nameOf(e), x.i % JET_INKS.length])));
  for (const [y, M] of pantsAround(geo, domPants, C0)) {
    const H = geo.hex[y], pp = st.pants[y], inks = new Set(pp.map((e) => inkAt.get(nameOf(e)))), mirrors = mirrorsOf(geo, y), folded = mirrors.length === 3, roomy = (folded ? 1 : 2) * H.area > TUNE.each * ownIn(geo, y), pair = pp.map(nameOf).join('+'), called = ends[y].map((x) => x.join('')), [a, b, c] = called;
    let own = 0;
    const put = (kind, F, gain, clear, name, more) => out.push({ kind, J: mul(M, F), id: `${pair}.${own++}`, name, gain, inks, roomy, clear, ...more });
    if (!H.flat) {
      const middles = middlesOf(geo, y, folded), cuts = pp.flatMap((e, i) => {
        // (beside an arc, which runs from mirror to mirror, it is the middle: a quarter of the length on from a seam that is a mirror, and by the seam in a collar's top, whose mirror stands half way between two)
        const cut = e.twin ? null : st.cuts[e.c], part = cut?.arc === undefined || pp[1].twin ? TUNE.beside : 0.25, { K, len } = H.end[i];
        return isCut(cut) ? [{ F: beside(K, part * len, awayFrom(roomBeside(H, i, part)), 0.35), name: `${called[i]}<${called[(i + 2) % 3]}` }] : [];
      });
      for (const { F, name } of cuts) put('cut', F, 1.25, acrossTo(mirrors, posOf(F)), name);
      middles.forEach((F, i) => {
        const p = posOf(F);
        // (the second is the first one's image in each of the three seams)
        put('middle', mul(F, rot(0.5 + Math.PI * i)), 1, Math.min(acrossTo(mirrors, p), i ? acrossTo(H.w, posOf(middles[0])) : Infinity, ...cuts.map((C) => dist(p, posOf(C.F)))), i ? hexName(a, c, b) : hexName(a, b, c));
      });
    }
    pp.forEach((e, i) => {
      const cut = e.twin ? null : st.cuts[e.c], at = [ends[y][(i + 2) % 3], ends[y][(i + 1) % 3]];
      if (cut?.open) onFlare(H.end[i].K, cut.len, -1, cut.halfFunnel === undefined ? 1 : 0.5).forEach((F, k) => put('flare', F, 1, Infinity, flareName(called[i], k, at, first?.cuffs.get(called[i])), { cuff: called[i], at }));
    });
  }
  return out;
}

/** The last few surfaces as they open: { its, cuffs }, what each of their places has, by its name, and what lies about the beginning of each open cuff (flareName). */
const opened = new Map();
function firstOf(model, n) {
  const sig = sigToken(model);
  if (!opened.has(sig)) {
    const m = makeModel(sigOf(model)), list = placesOfPants(m, { domPants: homeOfPiece(m.st, m.geo), C0: I3 });
    opened.set(sig, { its: byName(list, n), cuffs: new Map(list.filter(({ cuff }) => cuff).map(({ cuff, at }) => [cuff, at])) });
    if (opened.size > 6) opened.delete(opened.keys().next().value);
  }
  return opened.get(sig);
}

// ---- a wallpaper that a slider draws out

/** How far on from its first nozzle the places of its cell stand as it opens, in quarters of its two steps. The half first, for each is held against those before it: it is the farthest from the nozzles, and has filled by the time that the quarters have room. */
const CELL = ['2.0', '1.0', '3.0', '0.2', '0.1', '0.3'].map((name) => ({ name }));
/** Those places, on from its first nozzle J: { kind, J, id, name, number, ink }. */
function placesOfCell({ euclid, st }, domain, J, n) {
  // (by the two steps that the surface itself has: the piece may be told in others from one Length to the next. And 2222 is told by two others after a cut: how far on a place stands is counted in those that it opens with, in quarters, and that is its name)
  const [a, b, c, d] = domain.gaussU || [1, 0, 0, 1], { e1, e2 } = domain, k = a * d - b * c, steps = [[d / k, -c / k], [-b / k, a / k]].map(([u, v]) => [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1]]);
  const [p, q, r, s] = euclid ? [1, 0, 0, 1] : tcToldFrom(st).at, t = p * s - q * r, first = byName(CELL, n);
  const list = [[p, r], [q, s]].flatMap(([X, Y]) => [0.5, 0.25, 0.75].map((part) => {
    const x = mod(part * X, 1), y = mod(part * Y, 1), u = (s * x - q * y) / t, v = (p * y - r * x) / t, name = `${4 * x}.${4 * y}`;
    return { kind: 'middle', at: [0, 1].map((i) => u * steps[0][i] + v * steps[1][i]), id: `cell${name}`, name };
  }));
  return dealt(list, n, first).map((its, i) => ({ ...list[i], ...its, J: mulAll([1, 0, list[i].at[0], 0, 1, list[i].at[1], 0, 0, 1], J, rot(2.4 * (its.number + 1))) }));
}

// ---- what no slider moves: a ball, a strip, a rosette, a wallpaper of one shape

const isRigid = ({ kind, euclid, st }) => kind === 'S' || (kind === 'E' && euclid && !(st.dim > 0));

const sunflower = (n, at) => Array.from({ length: n }, (_, i) => at((i + 0.5) / n, i * Math.PI * (3 - Math.sqrt(5))));
/** Spots spread evenly over the ball, and over a disc of radius 1. */
const ON_BALL = sunflower(800, (x, a) => { const z = 1 - 2 * x, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
const ON_DISC = sunflower(500, (x, a) => [Math.sqrt(x) * Math.cos(a), Math.sqrt(x) * Math.sin(a)]);
/** Where a place of such a surface may stand: anywhere on a ball and in a cell, as near a rosette's point and a strip's middle line as the picture is sure to show it. */
function spotsOf({ kind, rosette, frieze, stripHalf, e1, e2 }) {
  if (kind === 'S') return ON_BALL;
  if (rosette) return ON_DISC.map(([x, y]) => [ROSETTE_CELL / 2 + 2.4 * x, ROSETTE_CELL / 2 + 2.4 * y, 1]);
  return Array.from({ length: 576 }, (_, i) => {
    const u = ((i % 24) + 0.5) / 24, row = (Math.floor(i / 24) + 0.5) / 24, v = frieze ? (0.95 / stripHalf) * (row - 0.5) : row;
    return [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1], 1];
  });
}
/** The k-th place of such a surface, at p, as the frame that its nozzle blows along. */
function frameOn({ kind, rosette }, p, k) {
  if (kind === 'S') {
    const t = norm3(cross3(Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], p)), l = cross3(p, t);
    return mul([t[0], l[0], p[0], t[1], l[1], p[1], t[2], l[2], p[2]], rot(0.5 + 2.4 * k));
  }
  // (about a rosette's point round it, one this way and the next that way, and a little inwards: what flows out of the picture is gone)
  const c = ROSETTE_CELL / 2, turn = rosette ? Math.atan2(p[1] - c, p[0] - c) + (k % 2 ? -1.9 : 1.9) : 0.4 + 2.4 * k;
  return mul([1, 0, p[0], 0, 1, p[1], 0, 0, 1], rot(turn));
}

/**
 * Which of the spots that are alike such a place is at, by its number among them, for the first place and the second; the first of them where nothing is said. On a wallpaper or in a strip with mirrors two to eight spots are images of one another and equally empty, and it matters which is taken: from each a nozzle
 * blows the same way in the picture (frameOn), and so another way on the surface. Until Wed 30 Dec 2026 the last digit of their gaps had decided, which is another one in each browser, and where it fell otherwise the kept flow was not found (film-key.js). These are the ones that it gave in Chrome on a Mac, and with which those flows were solved.
 */
const ALIKE = { ix: [2], '*ii': [1], '2*i': [1], '*22i': [1], '*632': [2, 2], '*442': [1, 3], '*333': [3], '4*2': [2], '3*3': [0, 1] };

/**
 * The places of such a surface with nozzles at the points `taken`: the emptiest of its spots, then the emptiest with that filled, and so on, while the nearest nozzle is farther off than `limit`: { kind, J }. A place keeps half as far from its
 * own images as from the others: the emptiest spot is often on a mirror, or beside one, where the two would blow as one.
 */
function placesByEmptiness(domain, taken, { nearest, ownGap }, limit) {
  const spots = spotsOf(domain), alone = spots.map((p) => ownGap(domain, p)), told = ALIKE[domain.euclidKey] || [], out = [];
  let gaps = spots.map(nearest(domain, taken));
  while (out.length < MAX_RIGID) {
    const free = gaps.map((gap, i) => (alone[i] > 0.5 * gap ? gap : 0)), most = Math.max(...free), alike = spots.flatMap((_, i) => (free[i] >= most * (1 - 1e-7) ? [i] : [])), at = alike[told[out.length] ?? 0];
    if (!(free[at] > limit)) break;
    out.push({ kind: 'middle', J: frameOn(domain, spots[at], out.length) });
    const way = nearest(domain, [spots[at]]);
    gaps = gaps.map((gap, i) => Math.min(gap, way(spots[i])));
  }
  return out;
}

// ----

/**
 * The places of a surface that have a nozzle, as anchors (jet-anchors.js) in the picture's frame, which P2D takes to the fluid's ground `domain`: { kind, fi, id, ink, B, share, gain, index }.
 *   own      the features' nozzles, with J their frames on that ground
 *   nearest  from points there to a function that says how far a point is from the nearest image of any of them, and `ownGap` how far one is from its own
 *   carries  whether the flow's grid can carry a stream at a point there
 *   all      those that have none just now too, with the share 0
 */
export function placesBetween(model, domain, P2D, own, { nearest, ownGap, carries }, all = false) {
  const K = domain.kind, taken = own.map((nz) => posOf(nz.J)), n = featuresOf(model).length, back = invIso(K, P2D);
  let list, share = () => 1, its = null;
  if (isRigid(model)) list = placesByEmptiness(domain, taken, { nearest, ownGap }, K === 'S' ? TUNE.ball : domain.rosette ? TUNE.dot : TUNE.full);
  else if (K === 'E') {
    list = its = own.length ? placesOfCell(model, domain, own[0].J, n) : [];
    // (two of them may be images of one another, or nearly: each is held against those before it as well)
    share = ({ J }) => { const s = shareAt(nearest(domain, taken)(posOf(J))); if (s > 0) taken.push(posOf(J)); return s; };
  } else {
    const first = model.st.elementary ? null : firstOf(model, n);
    list = (first ? placesOfPants(model, domain, first) : placesOfTube(model, domain)).slice(0, MAX_BETWEEN);
    its = dealt(list, n, first?.its);
    const way = nearest(domain, taken);
    share = ({ J, roomy, clear = Infinity }) => (carries(domain, posOf(J)) ? shareAt(Math.min(way(posOf(J)) + (roomy ? TUNE.near : 0), clear + TUNE.twins)) : 0);
  }
  its ??= dealt(list, n);
  return list.map((place, i) => {
    const { kind, J, id, gain = 1 } = place, { number, ink } = its[i];
    return { kind, fi: n + i, id, ink, B: mul(back, J), share: share(place), gain, index: own.length + number };
  }).filter((a) => all || a.share > 0);
}
