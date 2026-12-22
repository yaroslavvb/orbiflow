// fluid-cusp-frame.js — the frame that a cusp's fluid lives in: x once round the cusp, y towards its tip, and how far of each the two
// grids go.

import { apply, mdot, toDisc } from './hyp.js';
import { tangentBasis } from './fluid-domain-copies.js';
import { wrap01 } from './fluid-domain-flat.js';

// Velocity lives on an isotropic conformal cylinder (x in [0,1) periodic, y in [Y_MIN, Y_MAX],
// metric ds^2 = (dx^2 + dy^2) / y^2 so lambda = 1/y and Delta_H p = y^2 Delta_{xy} p).
// Dye lives on (x in [0,1) periodic, s = ln y in [S_MIN, S_MAX]), giving uniform hyperbolic
// resolution from outside the length-1 horocycle all the way deep into the cusp tip.
export const CUSP_Y_MIN = 0.80;
export const CUSP_Y_MAX = 4.80;
export const CUSP_Y_COUPLE_HI = 1.75;
export const CUSP_S_MIN = Math.log(CUSP_Y_MIN); // -0.22314...
export const CUSP_S_MAX = 6.60;                 // y = e^6.60 ~= 735
export const CUSP_S_COUPLE_HI = 0.56;           // y ~= 1.75 (display blends over s in [0.60, 0.95])

/** Pure math helpers (exported for unit tests). */
export function fromCuspXY(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y];
}

export function toCuspXY(p) {
  const den = Math.max(1e-12, p[1] + p[2]);
  const y = 1 / den;
  return [p[0] * y, y];
}

export function cuspBasis(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return {
    ex: [1, -x, x],
    ey: [-2 * x * inv2y, (-1 + x2 - y2) * inv2y, (-1 - x2 + y2) * inv2y],
  };
}

/**
 * Transform a domain hyperboloid tangent velocity (Poincaré orthonormal basis at z = toDisc(qDom))
 * into cusp canonical orthonormal basis (ex, ey) at (xs, ys) = toCuspXY(Finv * qDom).
 */
export function domainVelToCusp(Finv, qDom, vDom) {
  const pLoc = apply(Finv, qDom);
  const [xs, ys] = toCuspXY(pLoc);
  const z = toDisc(qDom);
  const tb = tangentBasis(z);
  const v3Dom = [
    vDom[0] * tb.e1[0] + vDom[1] * tb.e2[0],
    vDom[0] * tb.e1[1] + vDom[1] * tb.e2[1],
    vDom[0] * tb.e1[2] + vDom[1] * tb.e2[2],
  ];
  const v3Loc = apply(Finv, v3Dom);
  const { ex, ey } = cuspBasis(xs, ys);
  return { xs, ys, vx: mdot(v3Loc, ex), vy: mdot(v3Loc, ey) };
}

export function wrapDist(a, b) {
  const d = Math.abs(wrap01(a) - wrap01(b));
  return Math.min(d, 1 - d);
}
