// fluid-domain-fold.js — a point brought into the fluid's piece of surface: over the walls of a hyperbolic piece, or by the
// group of a sphere.

import { mulInto } from './hyp.js';
import { inkHome, crossInk } from './color-sym.js';
import { dot3, norm3, det3, transpose3, apply3 } from './gl-math.js';

export function bestFoldWall(walls, q0, q1, q2) {
  let bestWall = null, bestZn = q2;
  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i], w = wall.w;
    const zn = q2 * w[2] - q0 * w[0] - q1 * w[1];
    if (zn < bestZn) { bestZn = zn; bestWall = wall; }
  }
  return bestWall && bestZn < q2 - 1e-9 * q2 ? bestWall : null;
}

const _fpM0 = new Float64Array(9), _fpM1 = new Float64Array(9);
/**
 * Float64 greedy Dirichlet descent folding `q` into `domain`.
 */
export function foldPoint(domain, q, maxSteps = 48, colorPerm0 = null) {
  let q0 = q[0], q1 = q[1], q2 = Math.hypot(1, q0, q1);
  let flip = false;
  let steps = 0;
  let colorPerm = domain.colorSym ? (colorPerm0 ? colorPerm0.slice() : inkHome(domain.colorSym)) : null;
  const walls = domain.walls || [];
  let mCur = _fpM0, mNxt = _fpM1;
  mCur[0] = 1; mCur[1] = 0; mCur[2] = 0;
  mCur[3] = 0; mCur[4] = 1; mCur[5] = 0;
  mCur[6] = 0; mCur[7] = 0; mCur[8] = 1;

  for (let s = 0; s < maxSteps; s++) {
    const bestWall = bestFoldWall(walls, q0, q1, q2);
    if (!bestWall) break;
    const gi = bestWall.gInv;
    const n0 = gi[0] * q0 + gi[1] * q1 + gi[2] * q2;
    const n1 = gi[3] * q0 + gi[4] * q1 + gi[5] * q2;
    q0 = n0;
    q1 = n1;
    q2 = Math.hypot(1, n0, n1);
    mulInto(mNxt, gi, mCur);
    const tmp = mCur; mCur = mNxt; mNxt = tmp;
    flip = flip !== bestWall.flip;
    if (colorPerm && bestWall.colorSwap) colorPerm = crossInk(domain.colorSym, colorPerm, bestWall.colorSwap);
    steps++;
  }

  return {
    q: [q0, q1, q2],
    M: [mCur[0], mCur[1], mCur[2], mCur[3], mCur[4], mCur[5], mCur[6], mCur[7], mCur[8]],
    flip,
    steps,
    ...(colorPerm ? { colorId: colorPerm[0], colorPerm } : null),
  };
}

/**
 * Fold a unit vector `p` on S^2 into the spherical Dirichlet fundamental domain around `domain.p0`.
 */
export function foldSpherePoint(domain, p) {
  const pu = norm3(p);
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  let bestIdx = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const gp = apply3(g, p0);
    const d = dot3(pu, gp);
    if (d > bestDot) {
      bestDot = d;
      bestIdx = k;
    }
  }
  const gBest = group[bestIdx];
  const gInv = transpose3(gBest);
  const q = norm3(apply3(gInv, pu));
  return { q, M: gInv, g: gBest, flip: det3(gInv) < 0, idx: bestIdx };
}
