// fluid-paint-points.js — the points of a stroke of the pencil (fluid-paint.js): where one that was laid a frame ago stands in the
// picture now, how far apart two are, and where a tap's splash is thrown. No state here.

import { picToDomBefore } from './fluid-domain.js';
import { fromDisc, inv, apply, unitPt, dist } from './hyp.js';

/** Whether `xy` is a place of the picture, in CSS px. */
export const isPlace = (xy) => Array.isArray(xy) && Number.isFinite(xy[0]) && Number.isFinite(xy[1]);

/** Map a point from a prior frame's picture coordinates (`prevPt` under `prevPic`) into the current picture (`curPic`). */
export function mapHeldPrevPt(m, domain, prevPt, prevPic, curPic) {
  if (!m || !domain || !prevPt || !prevPic || !curPic || prevPic.kind !== curPic.kind) return null;
  const before = picToDomBefore(curPic, prevPic, domain);
  if (!before) return null;
  if (curPic.kind === 'H') {
    const pPrev = prevPt.p || (prevPt.z ? fromDisc(prevPt.z[0], prevPt.z[1]) : null);
    if (!pPrev) return null;
    const q = apply(before.M, pPrev);
    const pNow = unitPt(apply(inv(curPic.M), q));
    if (!pNow || !pNow.every(Number.isFinite) || !(pNow[2] >= 1) || pNow[2] > 1e4) return null;
    const k = 1 / (1 + pNow[2]);
    return { p: pNow, z: [pNow[0] * k, pNow[1] * k] };
  }
  if (curPic.kind === 'E') {
    const pPrev = prevPt.p || (prevPt.z ? [prevPt.z[0], prevPt.z[1], 1] : null);
    if (!pPrev) return null;
    const w = apply(before.Vi, pPrev);
    const pNow = apply(m.st.view, w);
    if (!pNow || !Number.isFinite(pNow[0]) || !Number.isFinite(pNow[1])) return null;
    return { p: [pNow[0], pNow[1], 1], z: [pNow[0], pNow[1]] };
  }
  if (curPic.kind === 'S') {
    const pPrev = prevPt.p;
    if (!pPrev || pPrev.length < 3) return null;
    const A = curPic.view, B = before.view;
    if (!A || !B) return null;
    const q0 = B[0] * pPrev[0] + B[3] * pPrev[1] + B[6] * pPrev[2];
    const q1 = B[1] * pPrev[0] + B[4] * pPrev[1] + B[7] * pPrev[2];
    const q2 = B[2] * pPrev[0] + B[5] * pPrev[1] + B[8] * pPrev[2];
    const r0 = A[0] * q0 + A[1] * q1 + A[2] * q2;
    const r1 = A[3] * q0 + A[4] * q1 + A[5] * q2;
    const r2 = A[6] * q0 + A[7] * q1 + A[8] * q2;
    const len = Math.hypot(r0, r1, r2);
    if (!(len > 1e-9)) return null;
    const pNow = [r0 / len, r1 / len, r2 / len];
    return { p: pNow, z: [pNow[0], pNow[1]] };
  }
  return null;
}

/** How far apart two such points are, in the surface's own measure (on the sphere, straight through it). */
export function paintPtDist(kind, a, b) {
  if (!a || !b || !a.p || !b.p) return 0;
  if (kind === 'H') return dist(a.p, b.p);
  if (kind === 'S') return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
}

/** Where a tap's splash at `pt` is thrown to: some pixels inwards on the screen, or where that is no place, a little way on the surface. */
export function splashEnd(kind, disc, pv, pt, screenXY) {
  if (isPlace(screenXY)) {
    const dxPx = screenXY[0] >= pv.W / 2 ? -10 : 10;
    const dyPx = screenXY[1] >= pv.H / 2 ? -10 : 10;
    const at = disc.toPoint(screenXY[0] + dxPx, screenXY[1] + dyPx) || disc.toPoint(screenXY[0] - dxPx, screenXY[1] - dyPx);
    if (at) return at;
  }
  if (kind === 'H') {
    const r2 = pt.z[0] * pt.z[0] + pt.z[1] * pt.z[1];
    const step = 0.045 * Math.max(0.15, 1 - r2);
    const dx = pt.z[0] >= 0 ? -step : step, dy = pt.z[1] >= 0 ? -step : step;
    const z2 = [pt.z[0] + dx, pt.z[1] + dy];
    return { z: z2, p: fromDisc(z2[0], z2[1]) };
  }
  if (kind === 'S') {
    const u = pt.z[0], v = pt.z[1], step = 0.06;
    const u2 = u + (u >= 0 ? -step : step), v2 = v + (v >= 0 ? -step : step);
    const r2 = u2 * u2 + v2 * v2, k = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
    const nu = u2 * k, nv = v2 * k;
    return { z: [nu, nv], p: [nu, nv, Math.sqrt(Math.max(0, 1 - nu * nu - nv * nv))] };
  }
  return { z: [pt.z[0] + 0.08, pt.z[1] + 0.06], p: [pt.p[0] + 0.08, pt.p[1] + 0.06, 1] };
}
