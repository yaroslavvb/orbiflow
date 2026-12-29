// fluid-domain-kernel.js — the piece of the symmetries that cost nothing ("Time + Color") on a hyperbolic surface: as many
// copies of the surface's own piece as the assignment has values, found over its walls, round a middle that the grid holds.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { FLIP_X, ORIGIN, mul, apply, inv, det, toOrigin, tidy, horo, ty } from './hyp.js';
import { acquireSeen, releaseSeen } from './fluid-domain-seen.js';
import { foldPoint } from './fluid-domain-fold.js';
import { tcLocate, tcHoldMoved, tcTurnMoved, tcFluidLimit } from './tc-kernel.js';
import { valKey } from './tc-group.js';
import { TIP_INK, FLARE_FADE } from './fluid-veil.js';
import {
  Z_FAR, elementOf, clipKleinDomain, wallOwners, isCompactExactArea, polyBend, sideEnds, collectPolyWalls, polyMaxRadii, polyBoundingBox, gridRadius,
} from './fluid-domain-poly.js';
import { FLARE_MAX, FLARE_MIN, pieceSides, pieceRows, ownCuffs, inkEnds } from './fluid-domain-ends.js';
import { inksCanCross } from './color-sym.js';
import { timesOf, noTimesOf, withInks, withSheets, canHaveSheets } from './tc-inks.js';

/** The Poincaré disc's radius beyond which a piece of surface is too large for the fluid's one grid, where it lies round the surface's own point. */
const KERNEL_RMAX = 0.93;
/** And round the best point that is found, as far as a piece with a funnel may go (KERNEL_FLARE_RMAX, fluid-domain-ends.js): a texel is coarse there, and it is that or nothing. */
const KERNEL_FAR_RMAX = 0.957;

/**
 * How much farther out in a funnel the ink may be seen on a piece than on the one before it, while a slider reshapes the surface.
 * Where a piece takes another middle the grid reaches farther at once: on fff, half a period on one cuff, the ink went
 * from 1.0 to 1.5 beyond every cuff in one step of a Length, a band that lit up by 50 of 255.
 */
const FLARE_STEP = 0.05;

/**
 * The assignment, by its surface and its number, that the grid held no copies for last, and what was made of it in their place: `inks`, the colours over the walls, or `sheets`, each time on one of its own. A slider leaves it so, for a piece of copies
 * and one without are not alike in their fineness, nor quite in their inks.
 */
let lastWay = { id: '', way: '' };

/**
 * The piece of surface of the symmetries that cost nothing (hyperbolic surfaces): the Dirichlet piece of that
 * subgroup round the same point as the surface's own. Gives the domain, or a sentence that says why not.
 *
 * Where the grid does not hold it: the piece of the times alone, with the colours carried over its walls (tc-inks.js), which without any times is the surface's own; or, where there are no colours, or such that cannot be carried, the piece round another
 * point. And where that is too large as well: the surface's own piece, with a sheet of the fluid's pictures for each time (fluid-sheets.js), which it always has room for. What cannot have sheets (tc-inks.js, canHaveSheets) is not shown.
 *
 * Where time alone moves the colours, and no symmetry does, there is one copy, and a closed surface's piece is its own as it stands. (Walked for anew it was refused as too large on seven handles, and there it is what the Jets without colours run on.)
 */
export function kernelDomainH(base, plan) {
  const { tc } = plan, id = tc.sig + '|' + tc.uid, canInk = inksCanCross(tc), way = lastWay.id === id ? lastWay.way : '';
  if (!tc.walls.length) return 'This surface has no piece to copy.';
  if (tc.N === 1 && !isOpen(base)) return { ...base, tc };
  const took = (by, d) => { lastWay = { id, way: by }; return d; }, onSheets = () => (canHaveSheets(tc) ? sheetedDomainH(base, tc) : '');
  // (under a slider what is on sheets stays there, and no piece of copies is looked for at each of its steps)
  const kept = way === 'sheets' ? onSheets() : '';
  if (kept && typeof kept !== 'string') return kept;
  const d = way === 'inks' || tc.N > tcFluidLimit(base) ? '' : isOpen(base) ? openDomainH(base, tc, madeOf(tc)) : closedDomainH(base, tc, madeOf(tc));
  if (typeof d !== 'string') return d;
  const beside = canInk ? inkedDomainH(base, tc) : isOpen(base) ? d : fartherDomainH(base, tc, madeOf(tc));
  if (typeof beside !== 'string') return canInk ? took('inks', beside) : beside;
  const sheets = kept || onSheets();
  return sheets && typeof sheets !== 'string' ? took('sheets', sheets) : beside;
}

/** The surface's own piece with a sheet for each of the times of `tc`, or the sentence. (One with a cusp or a funnel is laid as it is in colours, whole on its own grid, for the cusps' own pictures have no sheets.) */
export function sheetedDomainH(base, tc) {
  const d = isOpen(base) ? openDomainH(base, noTimesOf(tc), madeOf(noTimesOf(tc))) : base;
  if (typeof d === 'string') return d;
  const out = withSheets(d, tc);
  if (isOpen(base)) out.ends = kernelCusps(base, tc, out);
  return out;
}

/** What the piece of `tc` is called where it cannot be had: its copies, or where the walls carry the colours the surface's own, which then has no picture of its cusps beside it. */
const madeOf = (tc) => (tc.N > 1 ? 'The piece of surface that ' + tc.N + ' copies make' : "In colors the surface's own piece");
/** Whether a surface has a cusp or a funnel. */
const isOpen = (base) => base.hasFunnel || !!(base.allCusps && base.allCusps.length > 0);

/** The piece of the `times` of `tc` with its colours carried over the walls, or the sentence. (A test sets it beside the piece of all the copies, where there are both.) */
export function inkedDomainH(base, tc, times = timesOf(tc)) {
  if (!isOpen(base)) {
    const d = times.N === 1 ? base : closedDomainH(base, times, madeOf(times)), piece = typeof d === 'string' ? fartherDomainH(base, times, madeOf(times)) : d;
    return typeof piece === 'string' ? piece : withInks(piece, tc, times);
  }
  const d = openDomainH(base, times, madeOf(times));
  if (typeof d === 'string') return d;
  const out = withInks(d, tc, times);
  // (how far it is round a cusp until the colours have come round too, by which the half-plane's picture is brought home: fluid-display-hyp-uv.js)
  out.ends = kernelCusps(base, tc, out);
  return out;
}

/** The piece of a closed surface round the surface's own point, or the sentence (`found`, `most` and `neatTo`, from where on a wall stays the product it is: fartherDomainH's). */
function closedDomainH(base, tc, copies, found = closedKernelPiece(tc, base.area * tc.N), most = KERNEL_RMAX, neatTo = Infinity) {
  const N = tc.N;
  if (!found) return copies + ' is too large for the fluid.';
  const walls = collectPolyWalls(found.els, found.poly, false, neatTo);
  if (!walls) return copies + ' has more than ' + MAX_FLUID_WALLS + ' walls.';
  const [, rMaxP] = polyMaxRadii(found.poly);
  if (!(rMaxP < most)) return copies + ' is too large for the fluid.';
  const rBox = gridRadius(rMaxP);
  const { domCenter, domHalf } = polyBoundingBox(found.poly, rBox, 0.98);
  return {
    kind: 'H', key: base.key, geo: base.geo, len: base.len, domPants: base.domPants, p0: base.p0, C0: base.C0, C0inv: base.C0inv,
    walls, rMaxP, rBox, domCenter, domHalf, hasIdeal: false, hasFunnel: false, cusps: [],
    splatRadius: base.splatRadius, area: base.area * N, tc,
  };
}

/** How many other middles are tried for a piece that the grid does not hold round the surface's own point. */
const MIDDLE_TRIES = 12;

/** The middle of the last piece of a closed surface that lay round another point, for the same surface reshaped by a slider: { sig, uid, S }. */
let lastFar = null;

/**
 * The piece of a closed surface round another point than the surface's own, or the sentence. One of two copies reaches out to one side by the length of a whole
 * surface: on oo, half a period on one generator, to 0.946 to 0.986 of the disc's radius round its own point, and to 0.911 to 0.913 round one between the copies. So from its own
 * point a step is made towards the corner that is farthest out, and again from there, as long as that brings it nearer. While a slider moves the last middle stays for as long as the grid
 * holds the piece round it.
 */
function fartherDomainH(base, tc, copies) {
  const large = copies + ' is too large for the fluid.';
  // (no piece is nearer round than a disc as large)
  if (!(diskRadius(base.area * tc.N) < KERNEL_FAR_RMAX)) return large;
  const gens = kernelGens(tc), was = lastFar && lastFar.sig === tc.sig && lastFar.uid === tc.uid ? lastFar.S : null;
  const at = (S, more) => {
    const found = openKernelPiece(tc, gens, base.bend * tc.N, false, S, more, FAR_ZMAX);
    if (!found || found.far) return null;
    const own = wallOwners(found.poly).map((i) => found.els[i].g), Si = S && inv(S), P = found.poly.P, far = P.reduce((a, p) => (Math.hypot(p[0], p[1]) > Math.hypot(a[0], a[1]) ? p : a));
    return { S, found, far, r: Math.hypot(far[0], far[1]), sides: S ? own.map((g) => mul(mul(Si, g), S)) : own };
  };
  const laid = (b) => (b ? closedDomainH(base, tc, copies, b.found, KERNEL_FAR_RMAX, NEAT_Z) : large);
  let best = was && at(was, null), d = best ? laid(best) : '';
  if (typeof d === 'string') {
    best = at(null, null);
    for (let k = 0, step = 0.5; best && k < MIDDLE_TRIES && step > 0.02; k++) {
      const [x, y] = best.far, sh = Math.sinh(step) / best.r, to = toOrigin([x * sh, y * sh, Math.cosh(step)]), next = at(best.S ? tidy(mul(to, best.S)) : to, best.sides);
      if (next && next.r < best.r) best = next; else step *= 0.6;
    }
    d = laid(best);
  }
  lastFar = typeof d === 'string' ? null : { sig: tc.sig, uid: tc.uid, S: best.S };
  if (!lastFar || !best.S) return d;
  const mid = best.S, midInv = inv(mid);
  if (tc.hold) tc.hold = tcHoldMoved(tc.hold, mid, midInv);
  if (tc.turn) tc.turn = tcTurnMoved(tc.turn, mid, midInv);
  return { ...d, C0: mul(mid, base.C0), C0inv: mul(base.C0inv, midInv), mid, midInv };
}
/** The Poincaré disc's radius of a disc of that area. */
const diskRadius = (area) => Math.tanh(0.5 * Math.acosh(1 + area / (2 * Math.PI)));

/**
 * What the last such piece had, for the same surface reshaped by a slider: its middle `S`, which is tried first (null: the
 * surface's own point), and how far the ink went in its funnels. { sig, uid, S, flare }
 */
let lastOpen = null;

/**
 * The same for a surface with a cusp or a funnel. The fluid's grid is a disc about the middle of the piece, and round
 * the surface's own point such a piece can run far out to one side: half a period on fff reached 0.966 of the disc's
 * radius there, and 0.92 round a better point. So where the grid does not hold the piece, another middle is looked
 * for: a step towards the place farthest out, and again from there, as long as that helps. The domain then has `mid`,
 * the motion from the frame of the surface's own piece (in which `tc` has its walls and its copies) to the frame of
 * this one, and `midInv`, the way back.
 */
function openDomainH(base, tc, copies) {
  const gens = kernelGens(tc), was = lastOpen && lastOpen.sig === tc.sig && lastOpen.uid === tc.uid ? lastOpen : null;
  const most = was ? Math.min(FLARE_MAX, was.flare + FLARE_STEP) : FLARE_MAX;
  let best = openPieceAt(base, tc, gens, was && was.S, null, most);
  if (best.S && !best.at) best = openPieceAt(base, tc, gens, null, null, most);
  for (let k = 0, step = 0.5; !best.out && best.at && k < MIDDLE_TRIES; k++) {
    const [x, y] = best.at, sh = Math.sinh(step) / Math.max(1e-9, Math.hypot(x, y)), to = toOrigin([x * sh, y * sh, Math.cosh(step)]);
    const next = openPieceAt(base, tc, gens, best.S ? tidy(mul(to, best.S)) : to, best.sides, most);
    if (next.out || next.z < best.z) best = next; else step *= 0.6;
  }
  lastOpen = best.out ? { sig: tc.sig, uid: tc.uid, S: best.S, flare: best.out.flare } : null;
  if (!best.out) return copies + best.why;
  if (best.S && tc.hold) tc.hold = tcHoldMoved(tc.hold, best.S, best.out.midInv);
  if (best.S && tc.turn) tc.turn = tcTurnMoved(tc.turn, best.S, best.out.midInv);
  return best.out;
}

/**
 * That piece round the point which S brings to the middle (null: the surface's own). { S, z, at, sides, out } or, where
 * the grid does not hold it, { S, z, at, sides, why }: how far out it must reach, and the place there (null where the
 * piece was not found); `sides`: the symmetries across its sides, to start from round another middle. `most`: how far the
 * ink may go in a funnel.
 */
function openPieceAt(base, tc, gens, S, more, most) {
  const large = ' is too large for the fluid.', found = openKernelPiece(tc, gens, (base.bend || 0) * tc.N, !!base.hasFunnel, S, more);
  if (!found || found.far) return { S, z: Infinity, at: null, sides: null, why: found ? large : ' did not close.' };
  const { els, poly } = found, midInv = S ? inv(S) : null, own = wallOwners(poly).map((i) => els[i].g);
  const sidesOf = S ? own.map((g) => mul(mul(midInv, g), S)) : own;
  const few = collectPolyWalls(els, poly, false, NEAT_Z), walls = few || own.map((g) => ({ w: [g[2], g[5], g[8]], g, gInv: inv(g), flip: det(g) < 0 }));
  const [, rMaxP] = polyMaxRadii(poly);
  const out = {
    kind: 'H', key: base.key, geo: base.geo, len: base.len, domPants: base.domPants, p0: base.p0, C0: S ? mul(S, base.C0) : base.C0, C0inv: S ? mul(base.C0inv, midInv) : base.C0inv,
    walls, rMaxP, rBox: 0.97, domCenter: null, domHalf: null, hasIdeal: true, hasFunnel: !!base.hasFunnel, cusps: [],
    splatRadius: base.splatRadius, area: base.area * tc.N, tc, ...(S ? { mid: S, midInv } : null),
  };
  // (no cusp of a copied piece has a grid of its own, `cusps`: the display has the veil of fluid-veil.js instead)
  const sides = pieceSides(els, poly), over = (e) => e.Finv.slice(3, 6).map((x, i) => (x + e.Finv[6 + i]) / e.width);
  out.ends = kernelCusps(base, tc, out);
  const tips = pieceRows(out.ends.map(over), walls, sides, Math.exp(0.15 - TIP_INK[0])), seeds = [];
  for (const c of base.hasFunnel ? ownCuffs(base.walls) : []) {
    for (const rep of tc.reps) {
      const R = S ? mul(S, rep) : rep, B = inv(mul(foldPoint(out, apply(R, c.at), 400).M, R));
      seeds.push([0, 1, 2].map((j) => c.row[0] * B[j] + c.row[1] * B[3 + j] + c.row[2] * B[6 + j]));
    }
  }
  if (base.hasFunnel && !seeds.length) return { S, z: Infinity, at: null, sides: null, why: ' has a funnel the fluid cannot end.' };
  const cuffs = pieceRows(seeds, walls, sides, -Math.sinh(FLARE_MIN - FLARE_FADE - 0.15)), far = tips.far || cuffs.far;
  if (far) return { S, z: far[2], at: far, sides: sidesOf, why: large };
  out.tips = tips.rows; out.cuffs = cuffs.rows;
  const ink = inkEnds(out, sides, out.tips, out.cuffs, most), here = { S, z: ink.z, at: ink.at, sides: sidesOf };
  if (!ink.holds) return { ...here, why: large };
  if (!few) return { ...here, why: ' has more than ' + MAX_FLUID_WALLS + ' walls.' };
  out.flare = ink.flare; out.domCenter = ink.domCenter; out.domHalf = ink.domHalf;
  return { ...here, out };
}

/**
 * The elements of a closed surface's piece are found by walking over the walls of the surface's own piece, each wall
 * carrying the value of the symmetry across it (tc.walls); every element within a distance is reached by such a walk
 * through elements no farther. `area`: what the piece must have. { els, poly }, or null where it is larger than the grid: the walls of one
 * that reaches out to KERNEL_RMAX stand at twice that at the most, so when all within that have been walked to there is nothing more to look for. (Until Sun 27 Dec 2026
 * the walk went on to 11.5 or to 60000 elements, and a press on two copies of ooo took 65 to 110 ms of a processor to be refused, where it is now 2 to 7.)
 */
function closedKernelPiece(tc, area) {
  const N = tc.N, gw = tc.walls, nW = gw.length;
  if (!(area > 0)) return null;
  const els = [], all = [{ g: [1, 0, 0, 0, 1, 0, 0, 0, 1], vi: 0, flip: false }];
  const seen = acquireSeen(2e-3, 4096);
  let poly = null, exact = false;
  // (a round piece of this area reaches this far; the walls stand at up to twice that, and no piece is round)
  const round = Math.acosh(1 + area / (2 * Math.PI)), last = 4 * Math.atanh(KERNEL_RMAX);
  if (2 * round > last) return null;
  try {
    seen.addXYZ(0, 0, 1, false);
    for (let R = Math.max(2.2, 2 * round + 0.6), done = false; !done && !exact; R += 1.3) {
      done = R >= last;
      const zLim = Math.cosh(R);
      for (let h = 0; h < all.length && all.length < 60000; h++) {
        const a = all[h], g = a.g;
        for (let i = 0; i < nW; i++) {
          const wg = gw[i].g, z = g[6] * wg[2] + g[7] * wg[5] + g[8] * wg[8];
          if (!(z <= zLim)) continue;
          const flip = a.flip !== (det(wg) < 0);
          if (!seen.addXYZ(g[0] * wg[2] + g[1] * wg[5] + g[2] * wg[8], g[3] * wg[2] + g[4] * wg[5] + g[5] * wg[8], z, flip)) continue;
          const gn = tidy(mul(g, wg)), vi = tc.mul[a.vi * N + gw[i].vi];
          all.push({ g: gn, vi, flip });
          if (vi === 0 && gn[8] > 1 + 1e-6) els.push(elementOf(els.length, gn, flip));
        }
      }
      if (els.length < 3) continue;
      poly = clipKleinDomain(els);
      exact = !!poly && isCompactExactArea(poly, area);
      if (all.length >= 60000) break;
    }
  } finally {
    releaseSeen(seen);
  }
  return poly && exact ? { els, poly } : null;
}

/** No wall of a piece that the fluid can hold stands farther off than this (z of the copy across it); and none that is looked at round the surface's own point on the way to a better one. */
const KERNEL_ZMAX = 3000, FAR_ZMAX = 4e4;

/** A product put right (hyp.js: tidy). Far out that loses more than it mends: z⁴ roundings, where a product has z². */
const NEAT_Z = 40, neat = (g) => (g[8] < NEAT_Z ? tidy(g) : g);

/**
 * The same piece where the surface has a cusp or a funnel. Its walls there stand as far off as the piece is wide at
 * the cusp, and to walk to them over every element on the way takes tens of thousands of steps. So they are looked
 * for where they are missing (Voight 2009). The steps across the walls of the surface's piece, from each kind of
 * copy and home again by the nearest symmetry of its value, are a set of generators of the subgroup, and their walls
 * cut a first piece. It is the right one when it has the right area. Until then: a generator, brought back over the
 * walls of the piece, must come home, and the symmetry across a side must carry the side it comes from onto that
 * side; where one does not, what is left of it is a symmetry whose wall was missing. A funnel has no area, so there
 * every side has to fit first, and then the corners say that the piece is the right one (`bend`: what polyBend must
 * come to). `S`: the motion that brings the piece's middle to the origin, where that is not the surface's own point; the
 * elements are then said in the frame round it. `first`: those generators (kernelGens), and `more`: symmetries to start
 * from besides, both in the surface's frame. { els, poly, rounds }, or { far } where a wall would stand beyond
 * zMax, or null (a middle that a symmetry of the piece keeps, or all but keeps, is none).
 */
function openKernelPiece(tc, first, bend, hasFunnel, S = null, more = null, zMax = KERNEL_ZMAX) {
  const els = [], seen = acquireSeen(2e-3, 1024), Si = S && inv(S);
  const into = S ? (g) => mul(mul(S, g), Si) : (g) => g;
  const zMin = S ? 1 + 1e-3 : leastStep(tc);
  let far, fixed = false;
  const take = (g) => {
    if (!g.every(Number.isFinite)) return false;
    const h = S ? mul(mul(Si, g), S) : g;
    if (!(g[8] > zMin)) { if (S && tcLocate(tc, [h[2], h[5], h[8]]).g[8] > 1 + 1e-6) fixed = true; return false; }
    if (g[8] > zMax) { far = true; return false; }
    // (a long product has lost digits; where it puts the surface's point says which symmetry it is, and that one is
    // made again from the walls of the surface's piece)
    const at = tcLocate(tc, [h[2], h[5], h[8]]);
    if (at.vi !== 0) { far = true; return false; }
    const gn = neat(into(at.g));
    const flip = det(gn) < 0;
    if (!seen.addXYZ(gn[2], gn[5], gn[8], flip)) return false;
    els.push(elementOf(els.length, gn, flip));
    return true;
  };
  const both = (g) => { const x = take(g), y = take(inv(g)); return x || y; };
  try {
    const gens = first.map((g) => neat(into(g)));
    for (const g of gens) both(g);
    for (const g of more || []) both(neat(into(g)));
    for (let round = 0; round < 40 && els.length < 4000; round++) {
      if (fixed) return null;
      const poly = clipKleinDomain(els);
      if (!poly) return null;
      const right = Math.abs(polyBend(els, poly) - bend) < 1e-3 * (1 + Math.abs(bend));
      // (a missing wall that stands square on both its neighbours changes nothing in that sum, so every side must be a wall too)
      if (right && !hasFunnel && poly.own.every((i) => i >= 0)) return { els, poly, rounds: round };
      const n = poly.own.length, walls = wallOwners(poly).map((i) => els[i]);
      // (a point brought back over the walls it lies beyond, at most `most` of them; null if it lies in the piece)
      const back = (q0, tol, most) => {
        let q = q0, g = null;
        for (let steps = 0; steps < most; steps++) {
          let best = null, bz = q[2] * (1 - tol);
          for (const wl of walls) {
            const z = q[2] * wl.w[2] - q[0] * wl.w[0] - q[1] * wl.w[1];
            if (z < bz) { bz = z; best = wl; }
          }
          if (!best) break;
          q = apply(inv(best.g), q);
          g = g ? neat(mul(g, best.g)) : best.g;
        }
        return g;
      };
      let added = false;
      far = false;
      for (const e of gens) { const g = back([e[2], e[5], e[8]], 1e-8, 60); if (both(g ? mul(inv(g), e) : e)) added = true; }
      for (let i = 0; i < n; i++) {
        if (poly.own[i] < 0) continue;
        const e = els[poly.own[i]], gi = inv(e.g);
        for (const p of sideEnds(e.w, poly.P[i], poly.P[(i + 1) % n])) {
          // (a point of the rim can be brought back for ever: the first steps have the walls that cut the side there)
          const rim = Math.hypot(p[0], p[1]) > 1 - 1e-9, q = apply(gi, [p[0], p[1], 1]);
          for (let most = rim ? 1 : 60; most <= (rim ? 4 : 60); most++) {
            const g = back(q, 1e-6, most);
            if (g && both(mul(e.g, g))) added = true;
          }
        }
      }
      if (!added) return right ? { els, poly, rounds: round } : far ? { far } : null;
    }
  } finally {
    releaseSeen(seen);
  }
  return null;
}

/** No symmetry of the surface carries its point nearer to itself than the nearest wall says: less (z of the copy) is rounding. */
const leastStep = (tc) => 1 + 0.9 * (tc.walls.reduce((z, wl) => Math.min(z, wl.g[8]), Infinity) - 1);

/** Generators of the symmetries that cost nothing: from each kind of copy across a wall of the surface's piece, and home again by the nearest symmetry of the value which that gives. */
function kernelGens(tc) {
  const N = tc.N, near = nearOfValues(tc), home = near.map((g) => inv(g)), zMin = leastStep(tc), out = [];
  for (let v = 0; v < N; v++) {
    for (const wl of tc.walls) { const g = neat(mul(mul(near[v], wl.g), home[tc.mul[v * N + wl.vi]])); if (g[8] > zMin) out.push(g); }
  }
  return out;
}

/** For each value, the symmetry of that value that carries the piece's own point the least way. */
function nearOfValues(tc) {
  const N = tc.N, out = new Array(N).fill(null), seen = acquireSeen(2e-3, 1024);
  // (a heap, the nearest element on top. Looked for along a list, it took half a second on a surface with a handle whose
  // period is cut in twelfths: some values lie beyond all the 4000 elements, and tens of thousands wait by then)
  const heap = [{ g: [1, 0, 0, 0, 1, 0, 0, 0, 1], vi: 0 }];
  const put = (e) => {
    let i = heap.length;
    for (heap.push(e); i > 0; ) { const up = (i - 1) >> 1; if (!(e.g[8] < heap[up].g[8])) break; heap[i] = heap[up]; i = up; }
    heap[i] = e;
  };
  const take = () => {
    const top = heap[0], e = heap.pop(), n = heap.length;
    if (!n) return top;
    let i = 0;
    for (let c = 1; c < n; c = 2 * i + 1) { if (c + 1 < n && heap[c + 1].g[8] < heap[c].g[8]) c++; if (!(heap[c].g[8] < e.g[8])) break; heap[i] = heap[c]; i = c; }
    heap[i] = e;
    return top;
  };
  let left = N;
  try {
    seen.addXYZ(0, 0, 1, false);
    for (let taken = 0; heap.length && taken < 4000 && left > 0; taken++) {
      const a = take();
      if (!out[a.vi]) { out[a.vi] = a.g; left--; }
      for (const wl of tc.walls) {
        const g = neat(mul(a.g, wl.g));
        if (g[8] <= Z_FAR && seen.addXYZ(g[2], g[5], g[8], det(g) < 0)) put({ g, vi: tc.mul[a.vi * N + wl.vi] });
      }
    }
  } finally {
    releaseSeen(seen);
  }
  return out.map((g, v) => g || tc.reps[v]);
}

/**
 * The cusps of the piece of the symmetries that cost nothing, each with the frame in which the fluid keeps a cusp
 * (extractDomainCusps: once round the cusp is x → x + 1, y grows towards its tip).
 *
 * Round a cusp of the surface go the slides along its horocycles, and where two mirrors meet at infinity, those
 * mirrors too. Of the slides, one in `o` costs nothing: o is how many times the slide once round is made before its
 * value is nothing. So the cusp is o times as wide on the fluid's piece, and its frame there is the surface's own with
 * both coordinates o times as long. One of the mirrors may cost nothing as well (they stand half a unit apart,
 * x = −j/2): then it is a corner of two mirrors still, and the frame is counted from that one; otherwise it is a
 * plain cusp. And there is one such cusp for each set of copies that those symmetries carry into one another.
 */
function kernelCusps(base, tc, domain) {
  const N = tc.N, out = [];
  const valOf = (M) => tcLocate(tc, apply(M, ORIGIN)).vi;
  // (a point inside the cusp, at x = 0.25 and y = 3 of its frame, as extractDomainCusps has it)
  const testPt = [0.25 / 3, (1 - 0.0625 - 9) / 6, (1 + 0.0625 + 9) / 6];
  for (const c of base.allCusps || []) {
    const round = (S) => valOf(mul(mul(c.F, S), c.Finv));
    const vp = round(horo(1)), pows = [0];
    for (let x = vp; x !== 0 && pows.length <= N; x = tc.mul[x * N + vp]) pows.push(x);
    const o = pows.length, stays = new Set(pows);
    let mirror = null;
    if (c.ideal) {
      const vm = round(FLIP_X);
      for (let j = 0; j < o; j++) {
        const v = tc.mul[vm * N + pows[j]];
        stays.add(v);
        if (v === 0 && mirror === null) mirror = -0.5 * j;
      }
    }
    const wide = mul(horo(mirror || 0), ty(-Math.log(o)));
    const done = new Uint8Array(N);
    for (let v = 0; v < N; v++) {
      if (done[v]) continue;
      const set = [...stays].map((r) => tc.mul[v * N + r]);
      for (const x of set) done[x] = 1;
      const raw = mul(mul(domain.mid ? mul(domain.mid, tc.reps[v]) : tc.reps[v], c.F), wide);
      let F = tidy(mul(foldPoint(domain, apply(raw, testPt), 400).M, raw));
      if (det(F) < 0) F = tidy(mul(F, FLIP_X));
      const Finv = tidy(inv(F));
      if (!F.every(Number.isFinite) || !Finv.every(Number.isFinite)) continue;
      out.push({ key: c.key + '/' + set.map((x) => valKey(tc.vals[x])).sort()[0], ideal: mirror !== null, F, Finv, flip: false, tipZ: apply(F, [0, -1, 1])[2], width: o });
    }
  }
  return out;
}
