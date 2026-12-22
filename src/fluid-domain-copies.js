// fluid-domain-copies.js — the copies of a splat that the piece's grid has to be given: every image of it that reaches into the
// box, with its push carried along (hyperbolic pieces and spheres).

import { I3, mdot, mul, apply, toDisc, fromDisc } from './hyp.js';
import { dot3, norm3, det3, apply3 } from './gl-math.js';
import { foldSpherePoint } from './fluid-domain-fold.js';
import { acquireSeen, releaseSeen } from './fluid-domain-seen.js';

export const MAX_SPLAT_COPIES = 12;

export function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/**
 * Symmetric nearby copies of a folded spherical splat around `domain.p0`.
 */
function projectTangentS2(M, q0, vIn) {
  const vRaw = apply3(M, vIn);
  const d = dot3(vRaw, q0);
  return [vRaw[0] - d * q0[0], vRaw[1] - d * q0[1], vRaw[2] - d * q0[2]];
}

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

  const walls = domain.walls || [];
  const nWalls = walls.length;
  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const effRHyp = Math.max(maxRHyp, 0.35, 1.5 * (domain.splatRadius || 0.22));
  const rHyp22 = 2.2 * effRHyp;
  const gExpandLim = Math.cosh(11);

  const compact = !domain.hasIdeal && domain.rMaxP > 0 && domain.rMaxP < 0.985;
  const rhoQ = compact ? 2 * Math.atanh(domain.rMaxP) + 0.08 : 6.91;
  const coshRhoQ = Math.cosh(rhoQ);
  const sinhRhoQ = Math.sinh(rhoQ);
  const maxBoxR = Math.min(Math.sqrt(0.996), Math.hypot(Math.abs(dc0) + dh0, Math.abs(dc1) + dh1));
  const rhoBox = Math.min(6.907, 2 * Math.atanh(Math.min(0.9985, maxBoxR)) + rHyp22 * 1.45);
  const wMax = nWalls > 0 ? walls[nWalls - 1].w[2] : 1;
  const gKeepLim = Math.min(gExpandLim, Math.cosh(rhoQ + rhoBox + 0.05), Math.max(1200, wMax + 1));
  const minWallZ = nWalls > 0 ? 1 + 0.5 * (walls[0].w[2] - 1) : 1;
  // Cap intermediate queue expansion so far depth-2/3 nodes don't bloat the leaf pass or amplify
  // float64 wall drift on huge multi-handle surfaces; depth-1 walls still enter up to gKeepLim.
  const gQueueLim = Math.min(gKeepLim, 650);

  const seen = acquireSeen(1e-3, 1024);
  let kLen = 0;
  try {
    seen.addXYZ(0, 0, 1, false);
    _nbQMats[0] = 1; _nbQMats[1] = 0; _nbQMats[2] = 0;
    _nbQMats[3] = 0; _nbQMats[4] = 1; _nbQMats[5] = 0;
    _nbQMats[6] = 0; _nbQMats[7] = 0; _nbQMats[8] = 1;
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
      const lim = isLeaf ? gKeepLim : (depth === 0 ? gExpandLim : gKeepLim);

      for (let i = 0; i < nWalls; i++) {
        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > lim) continue;
        // Every non-identity deck element in a Dirichlet domain has gn[8] >= walls[0].w[2];
        // anything closer to ORIGIN is a floating-point-drifted copy of the identity.
        if (gn8 < minWallZ) continue;
        // Skip extreme cancellation products (e.g. w1*w2 with w[2]~1000 returning near origin)
        // where float64 wall drift would exceed Seen's 1e-3 dedup tolerance.
        if (depth >= 1 && g8 * w2 > 5e4 * gn8) continue;

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        let inBallBox = gn8 <= gKeepLim;
        if (inBallBox && compact) {
          const denom = gn8 + coshRhoQ;
          const cx = gn2 / denom, cy = gn5 / denom, re = sinhRhoQ / denom;
          const maxM = rHyp22 * 0.5 + 1e-6;
          if (Math.abs(cx - dc0) > dh0 + maxM + re || Math.abs(cy - dc1) > dh1 + maxM + re) {
            inBallBox = false;
          } else {
            const rc = Math.hypot(cx, cy);
            const rMin = rc > re ? rc - re : 0;
            const mEff = rHyp22 * Math.max(0.05, 0.5 * (1 - rMin * rMin)) + 1e-6;
            if (Math.abs(cx - dc0) > dh0 + mEff + re || Math.abs(cy - dc1) > dh1 + mEff + re) {
              inBallBox = false;
            }
          }
        }
        if (isLeaf && !inBallBox) continue;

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

        if (inBallBox) {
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

        if (!isLeaf && qLen < 1024 && gn8 <= gQueueLim && (depth < 2 || inBallBox)) {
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

  const mats = _nbKMats.slice(0, kLen * 9);
  const group = { mats, count: kLen, maxQ2: coshRhoQ, maxRHyp: effRHyp };
  domain._nearbyGroup = group;
  return group;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 * Uses the cached domain-only nearby group (`domain._nearbyGroup`) for fast flat-array scans
 * across all nozzles/wells on the same domain, falling back to direct BFS only for unfolded inputs.
 */
function pushHypCopy(
  g0, g1, g2, g3, g4, g5, g6, g7, g8,
  pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept
) {
  const qt0 = g0 * pf0 + g1 * pf1 + g2 * pf2;
  const qt1 = g3 * pf0 + g4 * pf1 + g5 * pf2;
  const qt2 = Math.hypot(1, qt0, qt1);
  const kt = 1 / (1 + qt2);
  const zt0 = qt0 * kt, zt1 = qt1 * kt;
  const st = 1 / Math.max(1e-9, 1 - (zt0 * zt0 + zt1 * zt1));
  const te10 = st * (1 + zt0 * zt0 - zt1 * zt1), te11 = st * (2 * zt0 * zt1), te12 = st * (2 * zt0);
  const te20 = te11, te21 = st * (1 - zt0 * zt0 + zt1 * zt1), te22 = st * (2 * zt1);
  const vpA0 = g0 * vA30 + g1 * vA31 + g2 * vA32;
  const vpA1 = g3 * vA30 + g4 * vA31 + g5 * vA32;
  const vpA2 = g6 * vA30 + g7 * vA31 + g8 * vA32;
  const outA = [vpA0 * te10 + vpA1 * te11 - vpA2 * te12, vpA0 * te20 + vpA1 * te21 - vpA2 * te22];
  if (vB) {
    const vpB0 = g0 * vB30 + g1 * vB31 + g2 * vB32;
    const vpB1 = g3 * vB30 + g4 * vB31 + g5 * vB32;
    const vpB2 = g6 * vB30 + g7 * vB31 + g8 * vB32;
    kept.push({ q: [qt0, qt1, qt2], a: outA, l: [vpB0 * te10 + vpB1 * te11 - vpB2 * te12, vpB0 * te20 + vpB1 * te21 - vpB2 * te22] });
  } else {
    kept.push({ q: [qt0, qt1, qt2], v: outA });
  }
}

function nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies) {
  const qB0 = qIn[0], qB1 = qIn[1], qB2 = Math.hypot(1, qB0, qB1);
  const qBase = [qB0, qB1, qB2];
  const kIn = 1 / (1 + qB2);
  const zIn0 = qB0 * kIn, zIn1 = qB1 * kIn;
  const walls = domain.walls || [];
  const nWalls = walls.length;

  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const rHyp22 = 2.2 * rHyp;

  // Hoist loop-invariant tangent basis & safeFromDisc(zIn) for pushforwardVel
  const r2In = zIn0 * zIn0 + zIn1 * zIn1;
  const sIn = 1 / Math.max(1e-9, 1 - r2In);
  const e10 = sIn * (1 + zIn0 * zIn0 - zIn1 * zIn1), e11 = sIn * (2 * zIn0 * zIn1), e12 = sIn * (2 * zIn0);
  const e20 = e11, e21 = sIn * (1 - zIn0 * zIn0 + zIn1 * zIn1), e22 = sIn * (2 * zIn1);
  const vA30 = vA[0] * e10 + vA[1] * e20, vA31 = vA[0] * e11 + vA[1] * e21, vA32 = vA[0] * e12 + vA[1] * e22;
  let vB30 = 0, vB31 = 0, vB32 = 0;
  if (vB) {
    vB30 = vB[0] * e10 + vB[1] * e20;
    vB31 = vB[0] * e11 + vB[1] * e21;
    vB32 = vB[0] * e12 + vB[1] * e22;
  }
  const pFrom = safeFromDisc(zIn0, zIn1);
  const pf0 = pFrom[0], pf1 = pFrom[1], pf2 = pFrom[2];

  const kept = vB
    ? [{ q: qBase, a: [vA[0], vA[1]], l: [vB[0], vB[1]] }]
    : [{ q: qBase, v: [vA[0], vA[1]] }];

  if (nWalls > 0) {
    const grp = getNearbyGroup(domain, rHyp);
    if (qB2 <= grp.maxQ2) {
      const mats = grp.mats;
      const count = grp.count;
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

        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K >= 0.996) continue;
        const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
        if (Math.abs(zK0 - dc0) > dh0 + margin || Math.abs(zK1 - dc1) > dh1 + margin) continue;

        pushHypCopy(g0, g1, g2, g3, g4, g5, g6, g7, g8, pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept);
      }
      // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
      kept.sort((a, b) => a.q[2] - b.q[2]);
      return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
    }
  }

  const seen = acquireSeen(1e-3, 1024);
  try {
    seen.addXYZ(0, 0, 1, false);

    // Fallback direct BFS for unfolded points outside `grp.maxQ2`.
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
      const nodeFlip = node.flip;

      for (let i = 0; i < nWalls; i++) {
        const wqx = wq[i * 3], wqy = wq[i * 3 + 1], wqz = wq[i * 3 + 2];
        const qN2 = g6 * wqx + g7 * wqy + g8 * wqz;
        if (qN2 > qExpandLim) continue;

        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > gExpandLim) continue;

        if (isLeaf) {
          const fk0 = g0 * wqx + g1 * wqy + g2 * wqz;
          const fk1 = g3 * wqx + g4 * wqy + g5 * wqz;
          const fk2 = Math.hypot(1, fk0, fk1);
          const fkk = 1 / (1 + fk2);
          const fz0 = fk0 * fkk, fz1 = fk1 * fkk;
          const fr2 = fz0 * fz0 + fz1 * fz1;
          if (fr2 >= 0.996 + 1e-6) continue;
          const fMargin = rHyp22 * Math.max(0.05, 0.5 * (1 - fr2)) + 1e-6;
          if (Math.abs(fz0 - dc0) > dh0 + fMargin || Math.abs(fz1 - dc1) > dh1 + fMargin) continue;
        }

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        const flipN = nodeFlip !== wall.flip;
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const gn = mul(g, wall.g);
        const qK0 = gn[0] * qB0 + gn[1] * qB1 + gn[2] * qB2;
        const qK1 = gn[3] * qB0 + gn[4] * qB1 + gn[5] * qB2;
        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K < 0.996) {
          const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
          if (Math.abs(zK0 - dc0) <= dh0 + margin && Math.abs(zK1 - dc1) <= dh1 + margin) {
            pushHypCopy(gn[0], gn[1], gn[2], gn[3], gn[4], gn[5], gn[6], gn[7], gn[8], pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept);
          }
        }

        if (!isLeaf) {
          queue.push({ g: gn, flip: flipN, depth: depth + 1 });
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((a, b) => a.q[2] - b.q[2]);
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
