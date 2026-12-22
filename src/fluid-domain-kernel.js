// fluid-domain-kernel.js — the piece of the symmetries that cost nothing ("Time + Color") on a hyperbolic surface: as many
// copies of the surface's own piece as the assignment has values, found over its walls, round a middle that the grid holds.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { FLIP_X, ORIGIN, mul, apply, inv, det, toOrigin, tidy, horo, ty } from './hyp.js';
import { acquireSeen, releaseSeen, foldPoint } from './fluid-domain-splats.js';
import { tcLocate, tcHoldMoved, tcTurnMoved } from './tc-kernel.js';
import { valKey } from './tc-group.js';
import { TIP_INK, FLARE_FADE } from './fluid-veil.js';
import { Z_FAR, o21Err, clipKleinDomain, isCompactExactArea, polyBend, sideEnds, collectPolyWalls, polyMaxRadii, polyBoundingBox } from './fluid-domain-poly.js';
import { FLARE_MAX, FLARE_MIN, pieceSides, pieceRows, ownCuffs, inkEnds } from './fluid-domain-ends.js';

/** The Poincaré disc's radius beyond which a piece of surface is too large for the fluid's one grid. */
const KERNEL_RMAX = 0.93;

/**
 * ... and how much farther out it may be seen on a piece than on the one before it, while a slider reshapes the surface.
 * Where a piece takes another middle the grid reaches farther at once: on fff, half a period on one cuff, the ink went
 * from 1.0 to 1.5 beyond every cuff in one step of a Length, a band that lit up by 50 of 255.
 */
const FLARE_STEP = 0.05;

/**
 * The piece of surface of the symmetries that cost nothing (hyperbolic surfaces): the Dirichlet piece of that
 * subgroup round the same point as the surface's own. Gives the domain, or a sentence that says why not.
 */
export function kernelDomainH(base, plan) {
  const tc = plan.tc, N = tc.N;
  if (!tc.walls.length) return 'This surface has no piece to copy.';
  const copies = 'The piece of surface that ' + N + ' copies make';
  if (base.hasFunnel || (base.allCusps && base.allCusps.length > 0)) return openDomainH(base, tc, copies);
  const found = closedKernelPiece(tc, base.area * N);
  if (!found) return copies + ' did not close.';
  const walls = collectPolyWalls(found.els, found.poly, false);
  if (!walls) return copies + ' has more than ' + MAX_FLUID_WALLS + ' walls.';
  const [, rMaxP] = polyMaxRadii(found.poly);
  if (!(rMaxP < KERNEL_RMAX)) return copies + ' is too large for the fluid.';
  const rBox = Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  const { domCenter, domHalf } = polyBoundingBox(found.poly, rBox, 0.98);
  return {
    kind: 'H', key: base.key, domPants: base.domPants, p0: base.p0, C0: base.C0, C0inv: base.C0inv,
    walls, rMaxP, rBox, domCenter, domHalf, hasIdeal: false, hasFunnel: false, cusps: [],
    splatRadius: base.splatRadius, area: base.area * N, tc,
  };
}

/** How many other middles are tried for a piece that the grid does not hold round the surface's own point. */
const MIDDLE_TRIES = 12;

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
  const { els, poly } = found, midInv = S ? inv(S) : null, own = [...new Set(poly.own)].filter((i) => i >= 0).map((i) => els[i].g);
  const sidesOf = S ? own.map((g) => mul(mul(midInv, g), S)) : own;
  const few = collectPolyWalls(els, poly, false, NEAT_Z), walls = few || own.map((g) => ({ w: [g[2], g[5], g[8]], g, gInv: inv(g), flip: det(g) < 0 }));
  const [, rMaxP] = polyMaxRadii(poly);
  const out = {
    kind: 'H', key: base.key, domPants: base.domPants, p0: base.p0, C0: S ? mul(S, base.C0) : base.C0, C0inv: S ? mul(base.C0inv, midInv) : base.C0inv,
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
 * through elements no farther. `area`: what the piece must have. { els, poly } or null.
 */
function closedKernelPiece(tc, area) {
  const N = tc.N, gw = tc.walls, nW = gw.length;
  if (!(area > 0)) return null;
  const els = [], all = [{ g: [1, 0, 0, 0, 1, 0, 0, 0, 1], vi: 0, flip: false }];
  const seen = acquireSeen(2e-3, 4096);
  let poly = null, exact = false;
  // (a round piece of this area reaches this far; the walls stand at up to twice that, and no piece is round)
  const round = Math.acosh(1 + area / (2 * Math.PI));
  try {
    seen.addXYZ(0, 0, 1, false);
    for (let R = Math.max(2.2, 2 * round + 0.6); R <= 11.5 && !exact; R += 1.3) {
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
          if (vi === 0 && gn[8] > 1 + 1e-6) els.push({ id: els.length, g: gn, w: [gn[2], gn[5], gn[8]], flip, hops: 0, err: o21Err(gn) });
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

/** No wall of a piece that the fluid can hold stands farther off than this (z of the copy across it). */
const KERNEL_ZMAX = 3000;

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
 * KERNEL_ZMAX, or null (a middle that a symmetry of the piece keeps, or all but keeps, is none).
 */
function openKernelPiece(tc, first, bend, hasFunnel, S = null, more = null) {
  const els = [], seen = acquireSeen(2e-3, 1024), Si = S && inv(S);
  const into = S ? (g) => mul(mul(S, g), Si) : (g) => g;
  const zMin = S ? 1 + 1e-3 : leastStep(tc);
  let far = false, fixed = false;
  const take = (g) => {
    if (!g.every(Number.isFinite)) return false;
    const h = S ? mul(mul(Si, g), S) : g;
    if (!(g[8] > zMin)) { if (S && tcLocate(tc, [h[2], h[5], h[8]]).g[8] > 1 + 1e-6) fixed = true; return false; }
    if (g[8] > KERNEL_ZMAX) { far = true; return false; }
    // (a long product has lost digits; where it puts the surface's point says which symmetry it is, and that one is
    // made again from the walls of the surface's piece)
    const at = tcLocate(tc, [h[2], h[5], h[8]]);
    if (at.vi !== 0) { far = true; return false; }
    const gn = neat(into(at.g));
    const flip = det(gn) < 0;
    if (!seen.addXYZ(gn[2], gn[5], gn[8], flip)) return false;
    els.push({ id: els.length, g: gn, w: [gn[2], gn[5], gn[8]], flip, hops: 0, err: o21Err(gn) });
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
      const n = poly.own.length, walls = [...new Set(poly.own)].filter((i) => i >= 0).map((i) => els[i]);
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
