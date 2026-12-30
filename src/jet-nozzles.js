// jet-nozzles.js — where a surface's nozzles stand and which way they blow, by the kind of feature (cones, corners, cusps, handles,
// mirrors, crosscaps, funnels, rosette dots, bare surfaces), aiming asymmetrically; and how wide they are.

import { ORIGIN, mul, apply, inv, mdot, toDisc, horo, rot, coordOn, tx, dist, posOf, TAU } from './hyp.js';
import { clamp, det3, dot3 } from './gl-math.js';
import { sigOf } from './model.js';
import { awayFrom, countOf, isBetween, placesBetween } from './jet-between.js';
import { nearbySplatCopies } from './fluid-domain-copies.js';
import { chiOf } from './signature.js';
import { foldPoint, foldSpherePoint } from './fluid-domain-fold.js';
import { alongWaist } from './tile-walk.js';
import { wrap01 } from './fluid-domain-flat.js';
import { tcLocate } from './tc-kernel.js';
import { flowOf, invIso } from './tc-group.js';
import { TUNE } from './jet-look.js';
import { anchorsIn, homesOf } from './jet-anchors.js';

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: tx,
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), s = Math.sin(d); return [c, 0, s, 0, 1, 0, -s, 0, c]; },
};
const SINE = { H: Math.sinh, E: (x) => x, S: Math.sin }, ASINE = { H: Math.asinh, E: (x) => x, S: (x) => Math.asin(Math.min(1, x)) };

/** The fluid's grid on a hyperbolic domain, as the engine lays it (fluid-gl.js: 128 cells across on a phone, 160 elsewhere). */
const GRID = 128;
/** How large one cell of that grid is at the point z of the domain's disc, in the surface's own measure. (`ownHalf`: a piece whose box was made larger for a square of its own, tc-inks.js, carries the jets that it did without) */
export const cellAt = (domain, z) => {
  const h = domain.ownHalf || domain.domHalf || [domain.rBox || 0.9, domain.rBox || 0.9];
  return ((h[0] + h[1]) / GRID) * (2 / (1 - Math.min(0.985, z[0] * z[0] + z[1] * z[1])));
};

/** Whether that grid can carry a stream from the point z of the domain's disc. */
export const gridCarries = (domain, z) => z[0] * z[0] + z[1] * z[1] < 0.985 && cellAt(domain, z) <= TUNE.coarse;

/** Rosette nozzle radius and dot-ring distance on the 6-unit open square. */
export const ROSETTE_NOZZLE = 0.13, ROSETTE_RING = 1.6;

/** Fluid nozzle radius scale for domain `domain`. */
export function jetRadius(domain) {
  if (!domain) return 0.05;
  if (domain.kind === 'S') return clamp(0.42 * domain.splatRadius, 0.016, 0.1);
  if (domain.kind === 'E' && domain.rosette) return ROSETTE_NOZZLE;
  if (domain.kind === 'E') return clamp(0.4 * domain.splatRadius, 0.03, 0.06);
  const base = domain.rMaxP > 0.05 && domain.rMaxP < 0.45 ? Math.max(0.03, Math.min(domain.splatRadius, 0.165 * domain.rMaxP)) : domain.splatRadius;
  return clamp(0.42 * base, 0.012, 0.075);
}

/** Nozzle radius scaled by per-jet body area (or domain brush on E, S, or pure-funnel domains). */
export function jetBase(model, domain, count, more = 0) {
  const r = jetRadius(domain);
  if (!domain || domain.kind !== 'H' || !model || model.kind !== 'H') return r;
  const area = bodyArea(model);
  if (!(area > 0.01)) return clamp(domain.splatRadius || r, 0.05, 0.11);
  return clamp(TUNE.room * Math.sqrt((area + Math.max(0, more)) / Math.max(1, count)), 0.012, 0.13);
}

/** The area of a hyperbolic surface's body (its funnels cut off at their cuffs): 0 where it is all funnel, as ff and 22f. */
export function bodyArea(model) {
  if (!model || model.kind !== 'H') return 0;
  try { const chi = chiOf(sigOf(model)); return Math.max(0, -TAU * (chi[0] / chi[1])); } catch { return 0; }
}

function toEuclidUV(domain, p) {
  const [ia, ib, ic, id] = domain.inv;
  return [ia * p[0] + ib * p[1], (domain.frieze ? 0.5 : 0) + ic * p[0] + id * p[1]];
}

export function euclidSymDist(domain, ua, ub, s) {
  let du = s.M[0] * ua[0] + s.M[1] * ua[1] + s.t[0] - ub[0];
  let dv = s.M[2] * ua[0] + s.M[3] * ua[1] + s.t[1] - ub[1];
  if (!domain.rosette) du -= Math.round(du);
  if (!domain.frieze && !domain.rosette) dv -= Math.round(dv);
  return Math.hypot(du * domain.e1[0] + dv * domain.e2[0], du * domain.e1[1] + dv * domain.e2[1]);
}

/** Whether two points of the domain's own plane are the group's images of one another. */
function sameOrbit(domain, a, b) {
  if (domain.kind === 'H') {
    const fa = foldPoint(domain, a).q, fb = foldPoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) < 2e-5 * (1 + fa[2]);
  }
  if (domain.kind === 'S') {
    const fa = foldSpherePoint(domain, a).q, fb = foldSpherePoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1], fa[2] - fb[2]) < 2e-5;
  }
  const ua = toEuclidUV(domain, a), ub = toEuclidUV(domain, b);
  return (domain.syms || []).some((s) => euclidSymDist(domain, ua, ub, s) < 2e-5);
}

/**
 * How far a point of the fluid's ground, a plane, is from the nearest image of any of `points`: as a function of it, in the surface's units. (On the hyperbolic plane that is right up to TUNE.bare, and is
 * more than it wherever it ought to be, for every image that is so near to the piece is among those that are listed.)
 */
function nearestOf(domain, points) {
  const least = (list, way) => (p) => list.reduce((d, q) => Math.min(d, way(p, q)), Infinity);
  if (domain.kind === 'S') { const all = points.flatMap((q) => domain.group.map((g) => apply(g, q))); return (p) => Math.acos(clamp(all.reduce((c, q) => Math.max(c, dot3(p, q)), -1), -1, 1)); }
  if (domain.kind === 'E') {
    const f = least(points.map((q) => toEuclidUV(domain, q)), (a, b) => domain.syms.reduce((d, s) => Math.min(d, euclidSymDist(domain, a, b, s)), Infinity));
    return (p) => f(toEuclidUV(domain, p));
  }
  const f = least(points.flatMap((q) => nearbySplatCopies(domain, foldPoint(domain, q).q, [0, 0], TUNE.bare / 2.2, 600).map((c) => c.q)), dist);
  return (p) => f(foldPoint(domain, p).q);
}

/** How far the point p of a ball or of the plane is from its own nearest other image, the plane's lattice left out. */
function ownGap(domain, p) {
  if (domain.kind === 'S') return domain.group.reduce((d, g) => (g[0] + g[4] + g[8] > 3 - 1e-9 ? d : Math.min(d, Math.acos(clamp(dot3(p, apply(g, p)), -1, 1)))), Infinity);
  const u = toEuclidUV(domain, p);
  return domain.syms.reduce((d, s) => (s.M[0] > 1 - 1e-9 && s.M[3] > 1 - 1e-9 && Math.abs(s.t[0] - Math.round(s.t[0])) + Math.abs(s.t[1] - Math.round(s.t[1])) < 1e-9 ? d : Math.min(d, euclidSymDist(domain, u, u, s))), Infinity);
}

/** Whether x lies in a mirror-flipped image of the home fundamental domain. */
function mirrored(domain, x) {
  if (domain.kind === 'H') return !!foldPoint(domain, x).flip;
  if (domain.kind === 'S') return !!foldSpherePoint(domain, x).flip;
  const ua = toEuclidUV(domain, x), c = domain.uv0 || [0.5, 0.5];
  let best = Infinity, flip = false;
  for (const s of domain.syms || []) {
    const d = euclidSymDist(domain, ua, c, s);
    if (d < best - 1e-9) { best = d; flip = (s.det !== undefined ? s.det : s.M[0] * s.M[3] - s.M[1] * s.M[2]) < 0; }
  }
  return flip;
}

/** Whether p is fixed by a non-identity plane symmetry (lies on a mirror or rotation center). */
function fixedBySymmetry(domain, p) {
  if (domain.kind !== 'E' || !domain.syms) return false;
  const u = toEuclidUV(domain, p);
  let n = 0;
  for (const s of domain.syms) if (euclidSymDist(domain, u, u, s) < 2e-5) n++;
  return n > 1;
}

/**
 * Every feature's own frame on the fluid's ground, for a print that sets out from the features themselves
 * (waves.js): [{ kind, fi, order, sub, D, len, side, whole }].
 *   D      the frame (its columns: heading, left, place). A point's stands on the point. A line's (a mirror, a
 *          crosscap, a cuff, the waist of a handle, the edge of a frieze) stands on the line and heads along it,
 *          with the surface to its left. A cusp's stands on its horocycle of length 1 and heads along it, the cusp
 *          to its right.
 *   whole  a line's length before it closes on itself: where a point beside it comes back to itself (0 where it
 *          does not, or is not known)
 */
export function jetFrames(model, domain, sc = null) {
  const K = domain?.kind, step = STEP[K];
  const lined = (k) => k === 'mirror' || k === 'cross' || k === 'funnel' || k === 'halfFunnel' || k === 'port' || k === 'round' || k === 'end';
  // (a point beside the line: `along` it from the frame's origin, then `off` to its left)
  const beside = (F, along, off) => apply(mul(F, mul(step(along), mul(rot(Math.PI / 2), step(off)))), [0, 0, 1]);
  if (!model || !domain || model.kind === 'B') return [];
  const { anchors, P2D } = anchorsIn(model, domain, sc);
  const out = [];
  for (const a of anchors || []) {
    const D = mul(P2D, a.B);
    if (!D.every(Number.isFinite)) continue;
    let whole = 0;
    if (lined(a.kind)) {
      // (the line's own length where the surface says it; on a flat surface the shortest translation along it; on
      // a sphere a great circle. A crosscap's glide brings a point back to its own side after twice its length,
      // and a mirror that a half turn stands on after half.)
      let base = a.len > 0 ? a.len : 0;
      if (K === 'S') base = TAU;
      else if (K === 'E' && !(base > 0)) {
        const tx = D[0], ty = D[3], tl = Math.hypot(tx, ty) || 1;
        let best = Infinity;
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
          if (!i && !j) continue;
          const vx = i * domain.e1[0] + j * domain.e2[0], vy = i * domain.e1[1] + j * domain.e2[1], l = Math.hypot(vx, vy);
          if (Math.abs(vx * ty - vy * tx) / tl < 1e-6 * (1 + l) && l < best) best = l;
        }
        base = best < Infinity ? best : 0;
      }
      // (a hyperbolic surface says how long each of its lines is, and that is where a point beside it comes back:
      // asked of the plane instead, far out where places are not known so well, the answer came out double at
      // one Length of a slider and the line's comb leapt)
      if (K === 'H' && base > 0) whole = base;
      else if (base > 0) {
        const off = K === 'S' ? 0.05 : Math.min(0.08, 0.05 * base), home = beside(D, 0, off);
        // (a great circle that a turn of the sphere slides along itself closes after a part of its round)
        const tries = K === 'S' ? Array.from({ length: 12 }, (_, i) => TAU / (12 - i)) : [0.5, 1, 2].map((k) => k * base);
        // (where none of them is found to close it, far out in the plane where places are not known so well, the
        // line's own length stands)
        whole = tries.find((w) => sameOrbit(domain, home, beside(D, w, off))) || (K === 'S' ? TAU : base);
      }
    }
    out.push({ kind: a.kind, fi: a.fi, order: a.order, sub: a.sub || 0, D, len: a.len || 0, side: a.side, whole });
  }
  return out;
}

/**
 * The nozzles of a surface, as frames in the plane the fluid's domain is drawn in (before folding): each
 * { kind, fi, J, sway, tilt, gain } with J the frame (origin where the ink enters, x axis the way it blows).
 * Those at the features come first, and after them those between (jet-between.js), each with the `share` of a nozzle that it
 * has. Under an assignment (`tc`) that may be 0: the place has none just now, and what it would have is told all the same.
 * Under an assignment each has a name besides, `id`, its feature's and its place among that one's nozzles, or its own (jet-between.js); `on`, the frame of its feature, which it stands beside, the farther the wider it is; and `way`: the symmetry that
 * has carried it here from the copy of its feature that is the feature's own (jet-anchors.js, homesOf; none where that has none).
 */
export function jetNozzles(model, domain, sc = null, tc = null) {
  if (!model || !domain || model.kind === 'B') return [];
  const found = anchorsIn(model, domain, sc), own = nozzlesAt(model, domain, found, null, []);
  // (the features' nozzles as they stand alone, whatever assignment is on, say where there is room for more; and with more of them all are smaller)
  const between = placesBetween(model, domain, found.P2D, firstAtHome(model, domain, found, own), { nearest: nearestOf, ownGap, carries: (d, p) => gridCarries(d, toDisc(foldPoint(d, p).q)) }, !!tc);
  return tc || between.length ? nozzlesAt(model, domain, found, tc, between) : own;
}
/**
 * The features' nozzles `own` with the first of a wallpaper's on its feature's own copy, whichever one the picture shows: the places of the cell are set out from there (jet-between.js). From the copy in sight two of them took each other's ink once a hand
 * had moved the picture and a slider the walls.
 */
function firstAtHome(model, domain, { anchors: [a], P2D }, own) {
  const D = domain.kind === 'E' && a && own.length ? mul(P2D, a.B) : null, F = D && homesOf(model, domain)(a, D);
  return F ? [{ ...own[0], J: mul(mul(F, invIso('E', D)), own[0].J) }, ...own.slice(1)] : own;
}

/** Those at the features alone (the Ripples' pebbles fall there: waves.js). */
export function featureNozzles(model, domain, sc = null) {
  return !model || !domain || model.kind === 'B' ? [] : nozzlesAt(model, domain, anchorsIn(model, domain, sc), null, []);
}

/** The nozzles at the features, whose anchors were found, and at the places `between` them. */
function nozzlesAt(model, domain, { anchors: features, P2D }, tc, between) {
  const K = domain.kind, anchors = [...features, ...between];
  const bodiless = K === 'H' && ((model.st && !!model.st.elementary) || !(bodyArea(model) > 0.01));
  const all = { K, domain, tc, anchors: features, P2D, bodiless, ...framesIn(K) };
  const count = anchors.reduce((n, a) => n + (a.share !== undefined ? (a.kind === 'flare' ? 0 : countOf(a.share)) : a.kind === 'free' ? (K === 'S' ? 4 : 2) : twice(all, a) ? 2 : onLine(all, a)), 0);
  const flare = K !== 'H' ? 0 : anchors.reduce((s, a) => s + (isFunnel(a) && a.len > 0 ? (a.kind === 'halfFunnel' ? 0.5 : 1) * a.len * Math.sinh(TUNE.flare) : 0), 0);
  const r0 = jetBase(model, domain, count, flare) * TUNE.wide, out = [], home = tc ? homesOf(model, domain) : null;
  for (const a of anchors) {
    const D = mul(P2D, a.B);
    if (!D.every(Number.isFinite)) continue;
    const r = K === 'H' ? Math.min(2.2 * r0, Math.max(r0, 1.3 * cellAt(domain, toDisc(foldPoint(domain, [D[2], D[5], D[8]]).q)))) : r0;
    // (`r`: a nozzle's radius at this feature, `r0` anywhere on the surface. `push` lays one nozzle; what it is told in `more` stands over the rest)
    const push = (J, more) => out.push({ kind: a.kind, fi: a.fi, order: a.order, part: (a.kind === 'corner' || a.kind === 'ideal-corner') && a.sub ? a.sub : 0, J, radius: r, base: r0, sway: 0.45, gain: 1, ...more });
    const lay = LAY[a.kind], first = out.length;
    if (lay) lay({ ...all, a, D, r, r0, out, push });
    const F = home?.(a, D), way = F ? mul(D, invIso(K, F)) : null;
    if (home) for (let i = first; i < out.length; i++) Object.assign(out[i], { id: a.id ?? `${a.fi}.${a.sub || 0}.${i - first}`, on: D, way });
  }
  return model.st?.elementary ? atItsShare(model.st, domain, P2D, out) : out;
}
/**
 * The nozzles `out` of a tube as the fluid's piece has their places: each at the same share of the way round its waist as it has on the surface. Under a slider at the Length the piece is of a moment ago (fluid-domain-frame.js, pantsIn), and what stands half a
 * round on stands on its wall. By the Length of now it was a hair within that wall, or beyond it, and so of another copy: with colors or times on, one set of ff's balls had another color for as long as the slider moved, on every chart (Tue 29 Dec 2026).
 */
function atItsShare(st, { len, C0 }, P2D, out) {
  const own = len / st.cuts[1].len;
  if (!(Math.abs(own - 1) > 1e-9)) return out;
  // (`ahead`: how much farther along the piece than along the surface a feature stands, for the place that the slider holds is the same in both. The places between the features are told on the piece itself: jet-between.js)
  const ahead = (own - 1) * alongWaist(apply(inv(st.view), st.heldAt ?? ORIGIN)), feature = [mul(mul(P2D, st.view), tx(-ahead)), ahead], between = [C0, 0];
  const put = (F, [tube, by]) => { const at = mul(inv(tube), F), x = alongWaist([at[2], at[5], at[8]]); return mul(tube, mul(tx(own * (x - by) - x), at)); };
  return out.map((nz) => { const its = isBetween(nz) ? between : feature; return { ...nz, J: put(nz.J, its), ...(nz.on ? { on: put(nz.on, its) } : null) }; });
}

const isFunnel = (a) => a.kind === 'funnel' || a.kind === 'halfFunnel';
const isCusp = (a) => a.kind === 'cusp' || a.kind === 'ideal-corner';
/** How many jets stand along the line of the feature `a` (1 where it is no line). */
const onLine = ({ K, anchors }, a) => (a.kind !== 'mirror' && a.kind !== 'cross' ? 1 : anchors.length === 1 ? Math.max(1, Math.round(TUNE.few)) : anchors.length === 2 && K === 'H' && a.len > 0 ? 2 : 1);
/** Whether the feature has two jets: a cusp's in and out, a funnel's in and out along its flare. */
const twice = ({ K, bodiless }, a) => (isCusp(a) && TUNE.cusp === 'both') || (isFunnel(a) && TUNE.out && !bodiless && K === 'H');

/** The frames that are set out from a frame F, in one geometry. */
function framesIn(K) {
  const step = STEP[K];
  return {
    step,
    /** The point `rho` from F's place, in the direction `phi` from its heading. */
    at: (F, rho, phi) => apply(mul(F, mul(rot(phi), step(rho))), [0, 0, 1]),
    /** The frame there, turned by `tilt` from straight away. */
    polar: (F, rho, phi, tilt = 0) => mul(F, mul(rot(phi), mul(step(rho), rot(tilt)))),
    /** The frame `along` F's line and then `off` to its left (to its right, below 0), turned by `tilt` from straight away from the line. */
    beside: (F, along, off, tilt = 0) => mul(F, mul(step(along), mul(rot(off >= 0 ? Math.PI / 2 : -Math.PI / 2), mul(step(Math.abs(off)), rot(tilt))))),
  };
}

/** The well of ink on a point feature. */
const wellOn = ({ D, r }) => (TUNE.well > 0 ? [{ J: D, radius: TUNE.well * r }] : []);
/** The streams of a corner of order n share its room. */
const slim = ({ r }, n) => r * clamp(TUNE.share / Math.max(1, n), TUNE.thin, 1);
/** Keep nozzle >= APART * rj from nearest copy (narrow down to THIN * r if tight) so fluid returns between copies. What stands at a rosette's point keeps to the inner half of the ring from which the dot's streams come in. */
function fit({ K, domain, a, r }, half, from = r) {
  const sn = SINE[K];
  const cap = sn(Math.min(0.42 * (a.room || Infinity), domain.rosette ? 0.49 * ROSETTE_RING : K === 'S' ? 1.2 : 2.2));
  let rj = from, sh = (TUNE.apart * sn(rj)) / (2 * half);
  if (sh > cap) { rj = Math.max(TUNE.thin * r, Math.min(rj, (cap * 2 * half) / TUNE.apart)); sh = Math.min(cap, (TUNE.apart * sn(rj)) / (2 * half)); }
  return { rj, rho: ASINE[K](Math.max(sh, 1.2 * sn(rj))) };
}
/** The wells up a cusp whose tip F heads for (TUNE.deep: none, as it stands). */
function deepWells({ step, r }, F, width = 1) {
  if (!(TUNE.well > 0)) return [];
  const d0 = Math.max(0.5, Math.log(width / Math.max(1e-6, TUNE.brim * r))), R = TUNE.bore, n = Math.max(0, Math.round(TUNE.deep));
  return Array.from({ length: n }, (_, k) => ({ J: mul(F, step(d0 + R * (1 + 1.5 * k))), radius: R, deep: k === n - 1 ? 2 : 1, tone: k % 2 }));
}

/** The nozzles by the kind of the feature `a`, whose frame on the fluid's ground is D. */
const LAY = {
  cone: coneNozzle, corner: cornerNozzle, cusp: cuspNozzles, 'ideal-corner': idealCornerNozzles,
  port: handleNozzle, round: handleNozzle, mirror: lineNozzles, cross: lineNozzles,
  funnel: funnelNozzles, halfFunnel: halfFunnelNozzles, dot: dotNozzles, end: endNozzle, free: freeNozzles,
  cut: betweenNozzle, middle: betweenNozzle, flare: betweenNozzle,
};

/**
 * A cone point wears a pinwheel: its n streams are turned from straight away from it. Their whirl grows with the square of their number, and a strong one shuts
 * itself, so that its ink goes round in a disc and no farther: with one turn for all, and thinner streams, `5•`, `442`, `532` and `732` had rings or black
 * discs there once no swirl was added to the flow (Sat 26 Dec 2026). So it is turned the less the more streams there are. And from six on they stand farther
 * apart, up to 1.75 times as far: the heads of their plumes ran together, and at the brightest moment of the beat `237`, `642` and `6•` had a ring for a flower.
 * (On a ball and in a rosette, whose middle would be bare, up to 1.25 times.)
 */
function coneNozzle(s) {
  const { K, domain, a, D, r, push, polar } = s, n = a.order, { rj, rho } = fit(s, Math.sin(Math.PI / n) / clamp((n - 1) / 4, 1, K === 'S' || domain.rosette ? 1.25 : 1.75), r);
  // Offset nozzle angle from mirror / midpoint axes by feature index to avoid false reflection symmetry.
  const phi = TUNE.spin ? (Math.PI / n) * ((a.fi % 2 ? 0.75 : 0.25) + 0.2 * (wrap01(0.37 + 0.618034 * a.fi) - 0.5)) : 0;
  push(polar(D, rho, phi, 4 * TUNE.tilt / (n * n)), { radius: rj, sway: 0.4, turn: 1, wells: wellOn(s) });
}

/**
 * A nozzle at the frame J that stands beside a mirror, and its image in that, which is at the point x: { to, off }, which way the mirror is from it, in parts of the frame's heading and of its left, and how far. Their inks just
 * meet on the mirror at the full size: at a corner the two are one plume along it, about a mirror by itself one ball, out of which they blow apart, and in a row along one a V. jet-packets.js keeps them one at every other size (inkPlaces). Null where the two are apart at
 * the full size too.
 */
function plumeWith(K, J, x, r) {
  const p = [J[2], J[5], J[8]], dot = K === 'H' ? mdot : dot3, long = K === 'E' ? Math.hypot(x[0] - p[0], x[1] - p[1]) : K === 'S' ? Math.acos(clamp(dot3(p, x), -1, 1)) : dist(p, x), off = long / 2;
  if (!(off > 1e-6 && off < 1.7 * r)) return null;
  // (the way there, a unit long: along the shortest line)
  const [c, s] = K === 'H' ? [Math.cosh(long), Math.sinh(long)] : K === 'S' ? [Math.cos(long), Math.sin(long)] : [1, long], way = x.map((v, i) => (v - c * p[i]) / s);
  return { to: [dot(way, [J[0], J[3], J[6]]), dot(way, [J[1], J[4], J[7]])], off };
}

function cornerNozzle(s) {
  const { K, domain, tc, a, D, r, push, at, polar } = s;
  const n = a.order, w = Math.PI / n, probe = Math.max(2.5 * r, 0.02);
  const onMirror = sameOrbit(domain, at(D, probe, 0.31 * w), at(D, probe, -0.31 * w));
  const lo = onMirror ? 0 : -w / 2, lean = clamp(TUNE.lean, 0.12, 0.5);
  let turned = mirrored(domain, at(D, probe, lo + w / 2)) !== (det3(D) < 0);
  // Avoid collapsing mirrored jets onto order-2 spherical 90-deg corners (fixes 2*2 / 3*2 saddle pinch).
  let effLean = K === 'S' && n === 2 ? Math.max(lean, 0.44) : lean;
  if (tc) {
    const costs = wedgeCosts(s, lo, w, 0.5 * fit(s, Math.sin((1 - effLean) * w), slim(s, n)).rho);
    if (costs.lo && costs.hi) effLean = 0.5;
    else if (costs.lo) turned = true;
    else if (costs.hi) turned = false;
  }
  const { rj, rho } = fit(s, Math.sin((1 - effLean) * w), slim(s, n));
  const J = polar(D, rho, lo + (turned ? 1 - effLean : effLean) * w, (turned ? -1 : 1) * (effLean < 0.5 ? TUNE.slant : 0));
  push(J, { radius: rj, sway: Math.min(0.55, 0.42 * w + 0.12), gain: 1, wells: wellOn(s), wedge: [lo, w], plume: effLean < 0.5 ? plumeWith(K, J, at(D, rho, lo + (turned ? 1 + effLean : -effLean) * w), rj) : null });
}

/**
 * Which of the two mirrors of a corner's wedge cost a plume that runs along them something, under an assignment (Time +
 * Color, `tc`: the surface's own piece, and the value of each of its copies). The wedge goes from `lo` to lo + w, and is
 * asked at the distance `near` from the corner. A
 * corner's nozzle leans to one of its wedge's two mirrors, so that the jet and its image in that mirror run
 * side by side as one plume. Where that mirror costs a part of the period, the two halves of the plume take
 * turns, and the eye cannot tell them: every corner of the surface then looks like every other at every
 * moment, as if the mirror cost nothing. (His note of Fri 11 Dec 2026, 18:08, of 3∗3 with half a period on
 * its mirror: "the blue jets are correctly offset but the orange jets are not". The picture had the law, to 3
 * of 255 where two moments half a period apart differ by 38; the corner's six jets stood in three pairs.)
 * Where it moves every colour on, the plume is of two colours. So the nozzle leans to a mirror that costs such
 * a plume nothing, if its wedge has one, and stands in the middle of the wedge if both cost: the jets round
 * the corner that are of two kinds are then a wedge apart or more, and take turns in plain sight.
 */
function wedgeCosts({ tc, D, at }, lo, w, near) {
  const own = at(D, near, lo + w / 2);
  return { lo: isOther(tc, own, at(D, near, lo - w / 2)), hi: isOther(tc, own, at(D, near, lo + 1.5 * w)) };
}
/**
 * Whether the copy that the place q is in is of another kind than that of p, so that a mirror between them costs a plume along it something: the one copy's value, as the other sees it.
 * (A colour that the mirror keeps costs nothing: such a plume is given it, tcNozzles.)
 * (And a mirror that turns time round costs too: the plume's two halves would run opposite ways in time.)
 * (What it costs is what the copies do within a beat: half of the period may be another colour and no other time, and with one colour on besides nothing at all. So one law that is said in two ways has its jets in the same places.)
 */
function isOther(tc, p, q) {
  const v = flowOf(tc)[tc.mul[tc.inv[tcLocate(tc, p).vi] * tc.N + tcLocate(tc, q).vi]];
  return !!v.r || v.t !== 0 || !v.p.some((x, c) => x === c);
}

function cuspNozzles(s) {
  const { K, D, r, push, step } = s;
  if (K !== 'H') return;
  if (TUNE.cusp !== 'out') {
    const d = clamp(TUNE.depth, 0, Math.max(0, -Math.log(Math.min(1, TUNE.apart * r))));
    push(mul(D, mul(rot(-Math.PI / 2), mul(step(d), rot(TUNE.pitch)))), { sway: 0.45, gain: 1.1, up: 1, wells: deepWells(s, mul(D, rot(-Math.PI / 2))) });
  }
  if (TUNE.cusp !== 'in') {
    const h = Math.max(0.12, Math.log(Math.max(1, 3.2 * r)));
    push(mul(D, mul(horo(0.5), mul(rot(Math.PI / 2), mul(step(h), rot(0.35))))), { sway: 0.45, sub: 1 });
  }
}

function idealCornerNozzles(s) {
  const { K, D, r, push, step } = s;
  if (K !== 'H') return;
  const h = Math.max(0, Math.log(Math.max(1, 2 * TUNE.apart * r)));
  if (TUNE.cusp !== 'out') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), mul(step(h), rot(Math.PI))))), { sway: 0.3, up: 1, wells: deepWells(s, mul(D, mul(horo(0.25), rot(-Math.PI / 2))), 0.5) });
  if (TUNE.cusp !== 'in') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), step(h + Math.max(0.3, 5 * r))))), { sway: 0.3, gain: 0.85, sub: 1 });
}

/** The nozzle of a place between the features, whose own frame that is, as large as its share of one. (Its number is its own whatever others there are, for its beat goes by it.) */
function betweenNozzle({ a, D, r, r0, push }) {
  push(D, { radius: r * a.share, base: r0 * a.share, gain: a.gain, share: a.share, index: a.index, ink: a.ink, id: a.id });
}

/**
 * A handle: a nozzle on either side of its waist, each beside the seam that arrives there, a port's on the one side and a round one on the other. They stand on two seams of their pair of
 * pants and so by both of its hexagons, however long the waist is, and keep their places in it under a Twist. (Until Sun 27 Dec 2026 both stood in the one hexagon, and the other was black: half of the
 * picture of oo, and the more the longer the waist.)
 */
function handleNozzle({ a, D, push, beside }) {
  const L = a.len || 2, off = awayFrom(Number.isFinite(a.room) ? a.room : 1.5);
  if (a.kind === 'port') push(beside(D, TUNE.beside * L, off, 0.35), { sway: 0.45, gain: 1.25 });
  else push(beside(D, (0.5 + (a.tw || 0) - TUNE.beside) * L, -off, 0.42), { sway: 0.45, gain: 1.25 });
}

/** A mirror or a crosscap: one jet beside it, or where the surface has nothing else a row of them. */
function lineNozzles(s) {
  const { K, domain, tc, a, D, r, r0, out, push, at, beside } = s, n = onLine(s, a);
  /** The jet so far along the line and beside it, turned by `th` from straight away, with what it has with its image across a mirror. */
  const jet = (along, off, th) => {
    const J = beside(D, along, off, th), x = at(beside(D, along, -off, 0), 0, 0);
    return { J, plume: a.kind === 'mirror' && !(tc && isOther(tc, [J[2], J[5], J[8]], x)) ? plumeWith(K, J, x, r) : null };
  };
  if (n > 1) {
    const off = 1.6 * r, home = at(beside(D, 0, off, 0), 0, 0);
    const whole = K === 'S' ? TAU : [0.5, 1, 2].map((k) => k * (a.len || 2)).find((w) => sameOrbit(domain, home, at(beside(D, w, off, 0), 0, 0))) || a.len || 2;
    for (let k = 0; k < n; k++) out.push({ kind: a.kind, fi: a.fi + k, order: a.order, ...jet((whole * k) / n, off, 0.55), radius: r, base: r0, sway: 0.5, gain: 1 });
  } else {
    const { J, plume } = jet(0, 1.3 * r, 0);
    push(J, { sway: a.kind === 'mirror' ? 0.75 : 0.55, plume });
  }
}

function funnelNozzles(s) {
  const { bodiless, anchors, P2D, a, D, r, push, beside } = s;
  if (bodiless) {
    // Pure funnels (e.g. 22f): place jet quarter-cuff past first cone point so choice doesn't flip under sliders.
    const on = anchors.filter((b) => b.kind === 'cone').map((b) => { const E = mul(P2D, b.B); return coordOn(D, [E[2], E[5], E[8]]); }).filter(Number.isFinite);
    const cuff = a.len > 0 ? a.len : on.length >= 2 ? 2 * Math.abs(on[1] - on[0]) : 2.4;
    const mid = on.length >= 2 ? on[0] + 0.25 * cuff : a.side ? 0.5 * (a.len || 2.4) : 0;
    push(beside(D, mid, 1.5 * r, -(Math.PI / 2 - clamp(TUNE.splay, 0, 1.2))), { sway: 0.35 });
    return;
  }
  push(beside(D, 0, 0.5 * r, 0.4), { sway: 0.45 });
  if (twice(s, a)) push(beside(D, 0.5 * (a.len || 2.4), -0.5 * r, -0.4), { sway: 0.45, sub: 1, up: 1 });
}

function halfFunnelNozzles(s) {
  const { a, D, r, push, beside } = s;
  push(beside(D, 0.25 * (a.len || 2.4), 0.5 * r, 0), { sway: 0.5, gain: 0.85 });
  if (twice(s, a)) push(beside(D, 0.25 * (a.len || 2.4), -1.2 * r, -0.3), { sway: 0.5, gain: 0.85, sub: 1, up: 1 });
}

/** A rosette's dot: its jets blow in from a ring round the kept point. */
function dotNozzles({ domain, a, D, r, r0, out, push, at, polar }) {
  const n = a.n || 1, ring = ROSETTE_RING, plain = (rho, phi, tilt, more) => push(polar(D, rho, phi, tilt), { sway: 0.4, gain: 1, ...more });
  if (a.mirror && n >= 2) {
    const Dc = mul(D, rot(Math.PI / 2)), w = Math.PI / n, lean = clamp(TUNE.lean, 0.12, 0.5), probe = Math.max(2.5 * r, 0.02);
    const turned = mirrored(domain, at(Dc, probe, w / 2)) !== (det3(Dc) < 0);
    push(polar(Dc, ring, (turned ? lean : 1 - lean) * w, Math.PI + (turned ? 1 : -1) * 0.3), { sway: Math.min(0.5, 0.42 * w + 0.12), gain: 1 });
  } else if (a.mirror) {
    plain(ring, Math.PI / 2 + 0.2, Math.PI + 0.25, { sway: 0.45 });
    plain(0.9 * ring, -Math.PI / 2 - 0.27, Math.PI - 0.35, { sway: 0.45, sub: 1 });
  } else if (n >= 2) {
    const turn = (2 * Math.PI) / n;
    plain(ring, 0.62 * turn, Math.PI + 0.8, {});
    if (n === 2) plain(0.82 * ring, 0.17 * turn, Math.PI + 0.65, { sub: 1 });
  } else {
    const three = [[1.0, 1.31, 0.62], [1.1, 3.32, 0.7], [0.92, 5.76, 0.55]];
    three.forEach(([rho, phi, past], k) => out.push({ kind: 'dot', fi: a.fi + k, order: a.order, part: 0, J: polar(D, rho * ring, phi, Math.PI - past), radius: r, base: r0, sway: 0.5, gain: 1 }));
  }
}

/** The edge of a frieze: one jet beside it, off any symmetry's own place. */
function endNozzle({ domain, D, r, push, beside }) {
  const J = beside(D, 0, 2.2 * r, 0.3);
  push(fixedBySymmetry(domain, [J[2], J[5]]) ? beside(D, 0.5 * TUNE.apart * r, 2.2 * r, 0.3) : J, { sway: 0.5 });
}

/** A surface with no features: four jets on a sphere, at the corners of a tetrahedron, or two on a torus. */
function freeNozzles({ K, domain, a, D, r, r0, out, polar }) {
  const n = K === 'S' ? 4 : 2, TET = Math.acos(1 / Math.sqrt(3));
  for (let k = 0; k < n; k++) {
    const J = K === 'S' ? polar(D, k % 2 ? Math.PI - TET : TET, 0.4 + (Math.PI * k) / 2, k % 2 ? Math.PI + 1.2 : 1.2) : polar(D, 0.42 * Math.sqrt(domain.area || 2), 0.4 + Math.PI * k, 1.75);
    out.push({ kind: 'free', fi: a.fi + k, order: 1, J, radius: r, base: r0, sway: 0.5, gain: 1 });
  }
}
