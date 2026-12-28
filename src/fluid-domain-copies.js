// fluid-domain-copies.js — the copies of a splat that the piece's grid has to be given: every image of it that reaches into the
// box, with its push carried along (hyperbolic pieces and spheres).

import { I3, mdot, mul, apply, toDisc, fromDisc } from './hyp.js';
import { dot3, norm3, det3, apply3 } from './gl-math.js';
import { inkCode } from './color-sym.js';
import { foldPoint, foldSpherePoint } from './fluid-domain-fold.js';
import { acquireSeen, releaseSeen } from './fluid-domain-seen.js';

export const MAX_SPLAT_COPIES = 12;

/** The hyperboloid's point over the point x, y of the disc; from the rim on, one just inside it. */
export function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/** The push `vIn` carried by M, as a tangent of the sphere at q0. */
function projectTangentS2(M, q0, vIn) {
  const vRaw = apply3(M, vIn);
  const d = dot3(vRaw, q0);
  return [vRaw[0] - d * q0[0], vRaw[1] - d * q0[1], vRaw[2] - d * q0[2]];
}

/** Symmetric nearby copies of a folded spherical splat around `domain.p0`, the nearest first. */
function nearbySplatCopiesSImpl(domain, pIn, vAIn, vBIn, maxCopies) {
  const f = foldSpherePoint(domain, pIn);
  const q0 = f.q;
  const vA0 = projectTangentS2(f.M, q0, vAIn);
  const vB0 = vBIn ? projectTangentS2(f.M, q0, vBIn) : null;
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  const cands = new Array(group.length);
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const pk = norm3(apply3(g, q0));
    const isId = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) < 1e-9 && det3(g) > 0;
    const score = dot3(pk, p0) + (isId ? 1e-12 : 0);
    cands[k] = vB0
      ? { p: pk, a: apply3(g, vA0), l: apply3(g, vB0), score }
      : { p: pk, v: apply3(g, vA0), score };
  }
  cands.sort((a, b) => b.score - a.score);
  const n = Math.min(maxCopies, cands.length);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = vB0 ? { p: cands[i].p, a: cands[i].a, l: cands[i].l } : { p: cands[i].p, v: cands[i].v };
  }
  return out;
}

export function nearbySplatCopiesS(domain, pIn, vIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesSImpl(domain, pIn, vIn, null, maxCopies);
}

/**
 * Exact orthonormal Poincaré tangent basis in R^{2,1} at disc point `z = [x, y]`.
 */
export function tangentBasis(z) {
  const x = z[0];
  const y = z[1];
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x;
  const yy = y * y;
  const xy2 = 2 * x * y;
  return {
    e1: [s * (1 + xx - yy), s * xy2, s * (2 * x)],
    e2: [s * xy2, s * (1 - xx + yy), s * (2 * y)],
  };
}

/**
 * Exact hyperbolic tangent-vector pushforward under O(2,1) motion `M`.
 */
export function pushforwardVel(M, zFrom, vFrom) {
  const bFrom = tangentBasis(zFrom);
  const v3 = [
    vFrom[0] * bFrom.e1[0] + vFrom[1] * bFrom.e2[0],
    vFrom[0] * bFrom.e1[1] + vFrom[1] * bFrom.e2[1],
    vFrom[0] * bFrom.e1[2] + vFrom[1] * bFrom.e2[2],
  ];
  const vp = apply(M, v3);
  const qTo = apply(M, safeFromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const bTo = tangentBasis(zTo);
  const vTo = [mdot(vp, bTo.e1), mdot(vp, bTo.e2)];
  return { qTo, zTo, vTo };
}

/**
 * Symmetric nearby copies of a folded splat around `domain.p0`, pushing forward two basis vectors in one pass.
 */
export function nearbySplatCopiesS2(domain, pIn, vAIn, vBIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesSImpl(domain, pIn, vAIn, vBIn, maxCopies);
}

// ---- a hyperbolic piece

/**
 * Whether a splat at the point with the coordinates q0, q1 reaches into the box (`dc` its middle, `dh` its half sides).
 * `rHyp22`: the splat's reach, 2.2 of its radius. `slack`: how much more is let through, for a first look.
 */
function reachesBox(q0, q1, dc, dh, rHyp22, slack) {
  const k = 1 / (1 + Math.hypot(1, q0, q1));
  const z0 = q0 * k, z1 = q1 * k, r2 = z0 * z0 + z1 * z1;
  if (!(r2 < 0.996 + slack)) return false;
  const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2)) + slack;
  return Math.abs(z0 - dc[0]) <= dh[0] + margin && Math.abs(z1 - dc[1]) <= dh[1] + margin;
}

const boxCenter = (domain) => domain.domCenter || [0, 0];
const boxHalf = (domain) => domain.domHalf || [domain.rBox, domain.rBox];

const _nbQMats = new Float64Array(1024 * 9);
const _nbQFlip = new Uint8Array(1024);
const _nbQDepth = new Uint8Array(1024);
let _nbKCap = 1024;
let _nbKMats = new Float64Array(_nbKCap * 9);

/**
 * Lazily build and cache the domain-only nearby deck-group elements (`gn` != I) up to BFS depth 4
 * that can map any folded point `q` (`q[2] <= maxQ2`) inside the domain into the expanded splat box
 * (`rHyp <= maxRHyp`). Stored as a compact flat Float64Array (`count * 9`) on `domain._nearbyGroup`.
 */
function getNearbyGroup(domain, maxRHyp) {
  const cached = domain._nearbyGroup;
  if (cached && cached.maxRHyp >= maxRHyp) return cached;
  const walls = domain.walls || [], dc = boxCenter(domain), dh = boxHalf(domain);
  const reach = nearbyReach(domain, walls, dc, dh, maxRHyp);
  const count = walkNearbyGroup(walls, dc, dh, reach);
  const group = { mats: _nbKMats.slice(0, count * 9), count, maxQ2: reach.coshRhoQ, maxRHyp: reach.effRHyp, on: null };
  if (domain.colorSym?.sheets) group.on = Uint8Array.from({ length: count }, (_, i) => sheetsOver(domain, group.mats, 9 * i));
  domain._nearbyGroup = group;
  return group;
}

/** So many sheets on (fluid-sheets.js) the element whose matrix begins at `o` leads: told by where it carries the piece's middle, which no wall goes through. A place on a wall, or a cone point, is its own image over that, and says nothing of it. */
const sheetsOver = (domain, mats, o) => foldPoint(domain, [mats[o + 2], mats[o + 5], mats[o + 8]], 400).colorPerm[2];

/** How far that group is looked for: a point of the piece lies within rhoQ of its middle, the box within rhoBox. */
function nearbyReach(domain, walls, dc, dh, maxRHyp) {
  const nWalls = walls.length;
  const effRHyp = Math.max(maxRHyp, 0.35, 1.5 * (domain.splatRadius || 0.22));
  const rHyp22 = 2.2 * effRHyp;
  const compact = !domain.hasIdeal && domain.rMaxP > 0 && domain.rMaxP < 0.985;
  const rhoQ = compact ? 2 * Math.atanh(domain.rMaxP) + 0.08 : 6.91;
  const maxBoxR = Math.min(Math.sqrt(0.996), Math.hypot(Math.abs(dc[0]) + dh[0], Math.abs(dc[1]) + dh[1]));
  const rhoBox = Math.min(6.907, 2 * Math.atanh(Math.min(0.9985, maxBoxR)) + rHyp22 * 1.45);
  const wMax = nWalls > 0 ? walls[nWalls - 1].w[2] : 1;
  const expandLim = Math.cosh(11);
  const keepLim = Math.min(expandLim, Math.cosh(rhoQ + rhoBox + 0.05), Math.max(1200, wMax + 1));
  return {
    effRHyp, rHyp22, compact, coshRhoQ: Math.cosh(rhoQ), sinhRhoQ: Math.sinh(rhoQ), expandLim, keepLim,
    // Cap intermediate queue expansion so far depth-2/3 nodes don't bloat the leaf pass or amplify
    // float64 wall drift on huge multi-handle surfaces; depth-1 walls still enter up to keepLim.
    queueLim: Math.min(keepLim, 650),
    // Every non-identity deck element in a Dirichlet domain has gn[8] >= walls[0].w[2];
    // anything closer to ORIGIN is a floating-point-drifted copy of the identity.
    minWallZ: nWalls > 0 ? 1 + 0.5 * (walls[0].w[2] - 1) : 1,
  };
}

/** Whether the element that carries the middle to (gn2, gn5, gn8) can carry any point of a compact piece to where a splat reaches into the box: the piece's round neighbourhood, as a disc of Poincaré's, against the box. */
function ballReachesBox(gn2, gn5, gn8, dc, dh, { rHyp22, coshRhoQ, sinhRhoQ }) {
  const denom = gn8 + coshRhoQ;
  const cx = gn2 / denom, cy = gn5 / denom, re = sinhRhoQ / denom;
  const maxM = rHyp22 * 0.5 + 1e-6;
  if (Math.abs(cx - dc[0]) > dh[0] + maxM + re || Math.abs(cy - dc[1]) > dh[1] + maxM + re) return false;
  const rc = Math.hypot(cx, cy);
  const rMin = rc > re ? rc - re : 0;
  const mEff = rHyp22 * Math.max(0.05, 0.5 * (1 - rMin * rMin)) + 1e-6;
  return !(Math.abs(cx - dc[0]) > dh[0] + mEff + re || Math.abs(cy - dc[1]) > dh[1] + mEff + re);
}

/** The walk over the walls, four deep: the elements that may matter go into _nbKMats; how many there are. */
function walkNearbyGroup(walls, dc, dh, reach) {
  const { compact, expandLim, keepLim, queueLim, minWallZ } = reach;
  const seen = acquireSeen(1e-3, 1024);
  let kLen = 0;
  try {
    seen.addXYZ(0, 0, 1, false);
    _nbQMats.set(I3);
    _nbQFlip[0] = 0;
    _nbQDepth[0] = 0;
    let qLen = 1;

    for (let head = 0; head < qLen; head++) {
      const depth = _nbQDepth[head];
      if (depth >= 4) continue;
      const o = head * 9;
      const g0 = _nbQMats[o], g1 = _nbQMats[o + 1], g2 = _nbQMats[o + 2];
      const g3 = _nbQMats[o + 3], g4 = _nbQMats[o + 4], g5 = _nbQMats[o + 5];
      const g6 = _nbQMats[o + 6], g7 = _nbQMats[o + 7], g8 = _nbQMats[o + 8];
      const isLeaf = depth === 3;
      const nodeFlip = _nbQFlip[head];
      const lim = depth === 0 ? expandLim : keepLim;

      for (let i = 0; i < walls.length; i++) {
        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > lim) continue;
        if (gn8 < minWallZ) continue;
        // Skip extreme cancellation products (e.g. w1*w2 with w[2]~1000 returning near origin)
        // where float64 wall drift would exceed Seen's 1e-3 dedup tolerance.
        if (depth >= 1 && g8 * w2 > 5e4 * gn8) continue;

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        const kept = gn8 <= keepLim && (!compact || ballReachesBox(gn2, gn5, gn8, dc, dh, reach));
        if (isLeaf && !kept) continue;

        const flipN = nodeFlip ^ (wall.flip ? 1 : 0);
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const wg = wall.g;
        const m0 = g0 * wg[0] + g1 * wg[3] + g2 * wg[6];
        const m1 = g0 * wg[1] + g1 * wg[4] + g2 * wg[7];
        const m2 = g0 * wg[2] + g1 * wg[5] + g2 * wg[8];
        const m3 = g3 * wg[0] + g4 * wg[3] + g5 * wg[6];
        const m4 = g3 * wg[1] + g4 * wg[4] + g5 * wg[7];
        const m5 = g3 * wg[2] + g4 * wg[5] + g5 * wg[8];
        const m6 = g6 * wg[0] + g7 * wg[3] + g8 * wg[6];
        const m7 = g6 * wg[1] + g7 * wg[4] + g8 * wg[7];
        const m8 = g6 * wg[2] + g7 * wg[5] + g8 * wg[8];

        if (kept) {
          if (kLen >= _nbKCap) {
            _nbKCap <<= 1;
            const next = new Float64Array(_nbKCap * 9);
            next.set(_nbKMats);
            _nbKMats = next;
          }
          const ko = kLen * 9;
          _nbKMats[ko] = m0; _nbKMats[ko + 1] = m1; _nbKMats[ko + 2] = m2;
          _nbKMats[ko + 3] = m3; _nbKMats[ko + 4] = m4; _nbKMats[ko + 5] = m5;
          _nbKMats[ko + 6] = m6; _nbKMats[ko + 7] = m7; _nbKMats[ko + 8] = m8;
          kLen++;
        }

        if (!isLeaf && qLen < 1024 && gn8 <= queueLim && (depth < 2 || kept)) {
          const qo = qLen * 9;
          _nbQMats[qo] = m0; _nbQMats[qo + 1] = m1; _nbQMats[qo + 2] = m2;
          _nbQMats[qo + 3] = m3; _nbQMats[qo + 4] = m4; _nbQMats[qo + 5] = m5;
          _nbQMats[qo + 6] = m6; _nbQMats[qo + 7] = m7; _nbQMats[qo + 8] = m8;
          _nbQFlip[qLen] = flipN;
          _nbQDepth[qLen] = depth + 1;
          qLen++;
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }
  return kLen;
}

// The splat whose copies are being laid: its place, its push and its second one, as vectors of R^{2,1}. One splat at a
// time, so that a copy allocates only what it gives.
const _from = new Float64Array(3), _pushA = new Float64Array(3), _pushB = new Float64Array(3);

/** Set them, for a splat at the point z0, z1 of the disc with the pushes vA and vB (null: it has one). The bases are tangentBasis's. */
function liftSplat(z0, z1, vA, vB) {
  const s = 1 / Math.max(1e-9, 1 - (z0 * z0 + z1 * z1));
  const e10 = s * (1 + z0 * z0 - z1 * z1), e11 = s * (2 * z0 * z1), e12 = s * (2 * z0);
  const e20 = e11, e21 = s * (1 - z0 * z0 + z1 * z1), e22 = s * (2 * z1);
  _pushA[0] = vA[0] * e10 + vA[1] * e20; _pushA[1] = vA[0] * e11 + vA[1] * e21; _pushA[2] = vA[0] * e12 + vA[1] * e22;
  if (vB) { _pushB[0] = vB[0] * e10 + vB[1] * e20; _pushB[1] = vB[0] * e11 + vB[1] * e21; _pushB[2] = vB[0] * e12 + vB[1] * e22; }
  const p = safeFromDisc(z0, z1);
  _from[0] = p[0]; _from[1] = p[1]; _from[2] = p[2];
}

/** That splat carried by the motion g: { q, v }, or { q, a, l } where it has two pushes. */
function carriedSplat(g0, g1, g2, g3, g4, g5, g6, g7, g8, two) {
  const pf0 = _from[0], pf1 = _from[1], pf2 = _from[2];
  const qt0 = g0 * pf0 + g1 * pf1 + g2 * pf2;
  const qt1 = g3 * pf0 + g4 * pf1 + g5 * pf2;
  const qt2 = Math.hypot(1, qt0, qt1);
  const kt = 1 / (1 + qt2);
  const zt0 = qt0 * kt, zt1 = qt1 * kt;
  const st = 1 / Math.max(1e-9, 1 - (zt0 * zt0 + zt1 * zt1));
  const te10 = st * (1 + zt0 * zt0 - zt1 * zt1), te11 = st * (2 * zt0 * zt1), te12 = st * (2 * zt0);
  const te20 = te11, te21 = st * (1 - zt0 * zt0 + zt1 * zt1), te22 = st * (2 * zt1);
  const a0 = g0 * _pushA[0] + g1 * _pushA[1] + g2 * _pushA[2];
  const a1 = g3 * _pushA[0] + g4 * _pushA[1] + g5 * _pushA[2];
  const a2 = g6 * _pushA[0] + g7 * _pushA[1] + g8 * _pushA[2];
  const q = [qt0, qt1, qt2], a = [a0 * te10 + a1 * te11 - a2 * te12, a0 * te20 + a1 * te21 - a2 * te22];
  if (!two) return { q, v: a };
  const b0 = g0 * _pushB[0] + g1 * _pushB[1] + g2 * _pushB[2];
  const b1 = g3 * _pushB[0] + g4 * _pushB[1] + g5 * _pushB[2];
  const b2 = g6 * _pushB[0] + g7 * _pushB[1] + g8 * _pushB[2];
  return { q, a, l: [b0 * te10 + b1 * te11 - b2 * te12, b0 * te20 + b1 * te21 - b2 * te22] };
}

/** The copies of the splat kept[0] by the cached group, a flat scan. (`on`: so many sheets on each of them leads, where the piece has some: then of the images that fall on one place one is kept for each sheet.) */
function copiesFromGroup(kept, two, { mats, count, on }, dc, dh, rHyp22) {
  const q = kept[0].q, qB0 = q[0], qB1 = q[1], qB2 = q[2];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const looseMargin = rHyp22 * 0.5;
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    const g6 = mats[o + 6], g7 = mats[o + 7], g8 = mats[o + 8];
    const qN2 = g6 * qB0 + g7 * qB1 + g8 * qB2;
    if (qN2 > 500) continue;

    const onePlusZ = 1 + qN2;
    const g0 = mats[o], g1 = mats[o + 1], g2 = mats[o + 2];
    const qK0 = g0 * qB0 + g1 * qB1 + g2 * qB2;
    if (Math.abs(qK0 - dc0 * onePlusZ) > (dh0 + looseMargin) * onePlusZ + 1e-5) continue;
    const g3 = mats[o + 3], g4 = mats[o + 4], g5 = mats[o + 5];
    const qK1 = g3 * qB0 + g4 * qB1 + g5 * qB2;
    if (Math.abs(qK1 - dc1 * onePlusZ) > (dh1 + looseMargin) * onePlusZ + 1e-5) continue;
    if (!reachesBox(qK0, qK1, dc, dh, rHyp22, 0) || (on && kept.some((c) => (c.on || 0) === on[i] && Math.hypot(c.q[0] - qK0, c.q[1] - qK1) < 1e-6 * qN2))) continue;
    const copy = carriedSplat(g0, g1, g2, g3, g4, g5, g6, g7, g8, two);
    if (on) copy.on = on[i];
    kept.push(copy);
  }
}

/** The copies of the splat kept[0] by a walk of its own over the walls, for a point outside what the cached group is good for. */
function copiesByWalk(kept, two, walls, dc, dh, rHyp22) {
  const q = kept[0].q, qB0 = q[0], qB1 = q[1], qB2 = q[2], nWalls = walls.length;
  const seen = acquireSeen(1e-3, 1024);
  try {
    seen.addXYZ(0, 0, 1, false);
    const wq = new Float64Array(nWalls * 3);
    for (let i = 0; i < nWalls; i++) {
      const wg = walls[i].g;
      wq[i * 3] = wg[0] * qB0 + wg[1] * qB1 + wg[2] * qB2;
      wq[i * 3 + 1] = wg[3] * qB0 + wg[4] * qB1 + wg[5] * qB2;
      wq[i * 3 + 2] = wg[6] * qB0 + wg[7] * qB1 + wg[8] * qB2;
    }
    const qExpandLim = Math.max(400, 8 * qB2);
    const gExpandLim = Math.cosh(11);

    const queue = [{ g: I3, flip: false, depth: 0 }];
    for (let head = 0; head < queue.length && queue.length < 1024; head++) {
      const node = queue[head];
      const depth = node.depth;
      if (depth >= 4) continue;
      const g = node.g;
      const g0 = g[0], g1 = g[1], g2 = g[2], g3 = g[3], g4 = g[4], g5 = g[5], g6 = g[6], g7 = g[7], g8 = g[8];
      const isLeaf = depth === 3;

      for (let i = 0; i < nWalls; i++) {
        const wqx = wq[i * 3], wqy = wq[i * 3 + 1], wqz = wq[i * 3 + 2];
        if (g6 * wqx + g7 * wqy + g8 * wqz > qExpandLim) continue;

        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > gExpandLim) continue;
        if (isLeaf && !reachesBox(g0 * wqx + g1 * wqy + g2 * wqz, g3 * wqx + g4 * wqy + g5 * wqz, dc, dh, rHyp22, 1e-6)) continue;

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        const flipN = node.flip !== wall.flip;
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const gn = mul(g, wall.g);
        const qK0 = gn[0] * qB0 + gn[1] * qB1 + gn[2] * qB2;
        const qK1 = gn[3] * qB0 + gn[4] * qB1 + gn[5] * qB2;
        if (reachesBox(qK0, qK1, dc, dh, rHyp22, 0)) kept.push(carriedSplat(gn[0], gn[1], gn[2], gn[3], gn[4], gn[5], gn[6], gn[7], gn[8], two));
        if (!isLeaf) queue.push({ g: gn, flip: flipN, depth: depth + 1 });
      }
    }
  } finally {
    releaseSeen(seen);
  }
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box, with the one push vA or the two vA and vB.
 * Uses the cached domain-only nearby group (`domain._nearbyGroup`) for fast flat-array scans
 * across all nozzles/wells on the same domain, falling back to direct BFS only for unfolded inputs.
 */
function nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies) {
  const qB0 = qIn[0], qB1 = qIn[1], qB2 = Math.hypot(1, qB0, qB1);
  const q = [qB0, qB1, qB2], a = [vA[0], vA[1]], two = !!vB;
  const kept = [two ? { q, a, l: [vB[0], vB[1]] } : { q, v: a }];
  const kIn = 1 / (1 + qB2);
  liftSplat(qB0 * kIn, qB1 * kIn, vA, vB);

  const walls = domain.walls || [], dc = boxCenter(domain), dh = boxHalf(domain), rHyp22 = 2.2 * rHyp;
  const group = walls.length > 0 ? getNearbyGroup(domain, rHyp) : null;
  if (group && qB2 <= group.maxQ2) copiesFromGroup(kept, two, group, dc, dh, rHyp22);
  else copiesByWalk(kept, two, walls, dc, dh, rHyp22);

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((x, y) => x.q[2] - y.q[2]);
  return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 */
export function nearbySplatCopies(domain, qIn, vIn, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vIn, null, rHyp, maxCopies);
}

/**
 * Symmetric nearby copies of a folded splat pushing forward two tangent vectors (ahead, left) in one BFS walk.
 */
export function nearbySplatCopies2(domain, qIn, vA, vB, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies);
}

/** What a copy `c` of a splat is told by, its colours and its sheet (codeCopies), put on the copy `to` that is made of it. */
export function toldOf(c, to) {
  if (c.c !== undefined) to.c = c.c;
  if (c.s !== undefined) to.s = c.s;
  return to;
}

/**
 * Each copy told by the colours that the piece has where it stands (`c`, a number: color-sym.js, inkCode), on a piece whose walls change them. And where it has sheets, by the one that it is on (`s`), the splat itself being on the sheet `at`: a
 * place over a wall that leads so many sheets on is seen from the sheet that is so many before.
 */
export function codeCopies(domain, copies, at = 0) {
  const { colorSym: sym } = domain;
  if (sym) for (const c of copies) {
    const { colorPerm: perm } = foldPoint(domain, c.q);
    c.c = inkCode(sym, perm);
    if (sym.sheets) c.s = (at + sym.sheets - (c.on ?? perm[2])) % sym.sheets;
  }
  return copies;
}
