// fluid-domain-cusps.js — the cusps of a surface's own piece: the frame each is told in, which of them the fluid keeps a grid
// for, and the box of the main grid drawn in to what is left.

import { mul, apply, inv, det, toDisc, tidy, horo } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { CORE_S_MAX } from './fluid-domain-ends.js';
import { kleinToPoincare, sampleIdealArc, clampDomBox } from './fluid-domain-poly.js';

export const MAX_FLUID_CUSPS = 4;

/**
 * Shrink `domCenter`/`domHalf` on cusped hyperbolic domains to tightly enclose the non-cusp core
 * (`bestS <= 1.25` under the active `domainOut.cusps` horocyclic frames). Deep cusp tips (`s > 0.95`)
 * are rendered and simulated exclusively by `fluid-cusp-gl.js`, so excluding them from the base
 * Poincaré box dramatically increases base dye/velocity resolution (e.g. `*∞∞∞` Klein & `23∞`). `beside`, `least`: how far it goes beside the piece (polyBoundingBox).
 */
export function tightenCuspedCoreBox(domainOut, finalPoly, { beside, least } = { beside: 0.06, least: 0.04 }) {
  const cusps = domainOut.cusps;
  if (!cusps || !cusps.length) return;
  // (CORE_S_MAX, fluid-domain-ends.js: coupling ends at s=0.56, display blends over TIP_INK)
  const bestCuspS = (pHyp) => {
    let best = -1e9;
    for (let k = 0; k < cusps.length; k++) {
      const q = apply(cusps[k].Finv, pHyp);
      const denom = q[1] + q[2];
      if (denom > 1e-9) {
        const s = Math.log(1 / denom);
        if (s > best) best = s;
      }
    }
    return best;
  };
  const poincareToHyp = (z) => {
    const r2 = z[0] * z[0] + z[1] * z[1];
    const denom = Math.max(1e-7, 1 - r2);
    return [(2 * z[0]) / denom, (2 * z[1]) / denom, (1 + r2) / denom];
  };

  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  const includeZ = (z) => {
    if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return;
    if (z[0] < minX) minX = z[0]; if (z[0] > maxX) maxX = z[0];
    if (z[1] < minY) minY = z[1]; if (z[1] > maxY) maxY = z[1];
  };
  const tryIncludeZ = (z) => {
    const r2 = z[0] * z[0] + z[1] * z[1];
    const p = r2 >= 0.9998 ? poincareToHyp([(0.999 / Math.sqrt(r2)) * z[0], (0.999 / Math.sqrt(r2)) * z[1]]) : poincareToHyp(z);
    if (bestCuspS(p) <= CORE_S_MAX) includeZ(z);
  };

  const P = finalPoly.P, own = finalPoly.own, nPoly = P.length;
  for (let i = 0; i < nPoly; i++) {
    const a = P[i], b = P[(i + 1) % nPoly];
    if (own[i] < 0) sampleIdealArc(a, b, 8, 0, 8, tryIncludeZ);
    else for (let k = 0; k <= 24; k++) tryIncludeZ(kleinToPoincare([a[0] + (k / 24) * (b[0] - a[0]), a[1] + (k / 24) * (b[1] - a[1])]));
  }

  // Also include every active cusp's s = 1.15 horocycle arc inside the Dirichlet domain.
  const yBand = Math.exp(1.15), inv2y = 0.5 / yBand, y2 = yBand * yBand;
  for (let k = 0; k < cusps.length; k++) {
    const F = cusps[k].F;
    for (let j = 0; j < 16; j++) {
      const x = (j + 0.5) / 16, x2 = x * x;
      const pDom = apply(F, [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y]);
      let inside = true;
      for (let w = 0; w < domainOut.walls.length; w++) {
        const ww = domainOut.walls[w].w;
        if (-(pDom[0] * ww[0] + pDom[1] * ww[1] - pDom[2] * ww[2]) < pDom[2] - 1e-4) { inside = false; break; }
      }
      if (inside) includeZ(toDisc(pDom));
    }
  }

  const [oldCx, oldCy] = domainOut.domCenter, [oldHx, oldHy] = domainOut.domHalf;
  const padX = Math.max(least, beside * (maxX - minX)), padY = Math.max(least, beside * (maxY - minY));
  const x0 = Math.max(oldCx - oldHx, -0.98, minX - padX), x1 = Math.min(oldCx + oldHx, 0.98, maxX + padX);
  const y0 = Math.max(oldCy - oldHy, -0.98, minY - padY), y1 = Math.min(oldCy + oldHy, 0.98, maxY + padY);
  if (!(x1 > x0 + 0.12) || !(y1 > y0 + 0.12)) return;

  const box = clampDomBox(x0, x1, y0, y1);
  if (box.hx * box.hy < oldHx * oldHy - 1e-4) {
    domainOut.domCenter = box.domCenter;
    domainOut.domHalf = box.domHalf;
  }
}

/**
 * Extract canonical horocyclic cusp / ideal-corner frames in domain hyperboloid coordinates (up to MAX_FLUID_CUSPS).
 * In each cusp's canonical frame F, the ideal tip sits at (0, -1, 1), horocycle height is y = 1 / (p.y + p.z) = e^s,
 * horizontal coordinate is x = p.x * y (period 1 for cusps; mirrors at x = 0 and x = 0.5 for ideal corners).
 */
export function extractDomainCusps(st, geo, domPants, C0, domain) {
  const M = new Array(st.pants.length).fill(null);
  M[domPants] = C0.slice();
  const todo = [domPants];
  for (let head = 0; head < todo.length; head++) {
    const y = todo[head];
    for (let i = 0; i < 3; i++) {
      const e = st.pants[y][i];
      if (e.c === undefined || e.twin || st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined) continue;
      const sPair = geo.sides[e.c];
      const o = sPair[0].y === y && sPair[0].i === i ? sPair[1] : sPair[0];
      if (M[o.y]) continue;
      M[o.y] = mul(M[y], geo.glueOf[y + ':' + i]);
      todo.push(o.y);
    }
  }
  const seen = new Set();
  const cusps = [];
  // Canonical test point at (x = 0.25, y = 3.0) inside the cusp: fromXY(0.25, 3.0)
  const testPt = [0.25 / 3, (1 - 0.0625 - 9) / 6, (1 + 0.0625 + 9) / 6];
  for (let y = 0; y < st.pants.length; y++) {
    const pp = st.pants[y];
    const H = geo.hex[y];
    if (!H || !H.end || !M[y]) continue;
    const top = !!(pp[1] && pp[1].twin);
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const end = H.end[i];
      if (!end || end.kind !== 'cusp' || e.twin) continue;
      const isIdeal = e.k !== undefined;
      const cKey = isIdeal ? `k:${e.k}` : `f:${e.f}`;
      if (seen.has(cKey)) continue;
      seen.add(cKey);
      const localK = isIdeal && top ? mul(end.K, horo(0.25)) : end.K;
      const Fraw = mul(M[y], localK);
      const folded = foldPoint(domain, apply(Fraw, testPt));
      const F = tidy(mul(folded.M, Fraw));
      if (!F.every(Number.isFinite)) continue;
      const Finv = tidy(inv(F));
      if (!Finv.every(Number.isFinite)) continue;
      const tip = apply(F, [0, -1, 1]);
      cusps.push({
        key: cKey,
        ideal: isIdeal,
        F,
        Finv,
        flip: det(F) < 0,
        tipZ: tip[2],
      });
    }
  }
  return cusps;
}

/** The cusps that the fluid keeps a grid of their own for: the nearest ones, MAX_FLUID_CUSPS of them at most. */
export function nearestCusps(cusps) {
  return cusps.length > MAX_FLUID_CUSPS ? cusps.slice().sort((a, b) => a.tipZ - b.tipZ).slice(0, MAX_FLUID_CUSPS) : cusps;
}
