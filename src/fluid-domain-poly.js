// fluid-domain-poly.js — the polygon of a hyperbolic piece, in Klein's disc: cut out by the walls to the copies of one point,
// its area, its corners, the walls it keeps and the box of the fluid's grid round it.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { inv, invInto, tidyInto, triArea } from './hyp.js';
import { acquireSeen, releaseSeen } from './fluid-domain-seen.js';

/** No element is looked at that carries the piece's own point farther than this (z of its copy). */
export const Z_FAR = Math.cosh(14);

/** How far the matrix `g` is from a motion of the hyperboloid: a long product loses digits. */
export function o21Err(g) {
  return Math.max(
    Math.abs(g[0] * g[0] + g[3] * g[3] - g[6] * g[6] - 1),
    Math.abs(g[1] * g[1] + g[4] * g[4] - g[7] * g[7] - 1),
    Math.abs(g[2] * g[2] + g[5] * g[5] - g[8] * g[8] + 1),
    Math.abs(g[0] * g[1] + g[3] * g[4] - g[6] * g[7]),
    Math.abs(g[0] * g[2] + g[3] * g[5] - g[6] * g[8]),
    Math.abs(g[1] * g[2] + g[4] * g[5] - g[7] * g[8]),
  );
}

const kleinToHyp = (q) => {
  const k = 1 / Math.sqrt(Math.max(1e-300, 1 - q[0] * q[0] - q[1] * q[1]));
  return [q[0] * k, q[1] * k, k];
};

function polyAreaHyp(verts) {
  if (verts.length < 3) return 0;
  let sum = 0;
  for (let i = 1; i + 1 < verts.length; i++) {
    sum += triArea(verts[0], verts[i], verts[i + 1]);
  }
  return Math.abs(sum);
}

const CK_INIT_N = 128;
const CK_INIT_R = 1.0 / Math.cos(Math.PI / CK_INIT_N);
const CK_INIT_X = new Float64Array(CK_INIT_N);
const CK_INIT_Y = new Float64Array(CK_INIT_N);
for (let i = 0; i < CK_INIT_N; i++) {
  const a = (i * 2 * Math.PI) / CK_INIT_N;
  CK_INIT_X[i] = CK_INIT_R * Math.cos(a);
  CK_INIT_Y[i] = CK_INIT_R * Math.sin(a);
}
const CK_Z_INF = Math.cosh(36) * (1 + 1e-9);
let _ckCap = 512;
let _ckPx = new Float64Array(_ckCap), _ckPy = new Float64Array(_ckCap), _ckPo = new Int32Array(_ckCap);
let _ckQx = new Float64Array(_ckCap), _ckQy = new Float64Array(_ckCap), _ckQo = new Int32Array(_ckCap);
let _ckS = new Float64Array(_ckCap);
function ensureCkCap(need) {
  if (need <= _ckCap) return;
  let cap = _ckCap;
  while (cap < need) cap <<= 1;
  _ckCap = cap;
  _ckPx = new Float64Array(cap); _ckPy = new Float64Array(cap); _ckPo = new Int32Array(cap);
  _ckQx = new Float64Array(cap); _ckQy = new Float64Array(cap); _ckQo = new Int32Array(cap);
  _ckS = new Float64Array(cap);
}

/**
 * Clip an exact 128-gon circumscribing the Klein unit disc (`apothem = 1.0`) against `X*w0 + Y*w1 <= w2 - 1`, the wall of
 * each element, the nearest first (`preOrder`: the elements' numbers in that order, where the caller has it).
 */
export function clipKleinDomain(els, preOrder = null) {
  let n = CK_INIT_N;
  let px = _ckPx, py = _ckPy, po = _ckPo;
  let qx = _ckQx, qy = _ckQy, qo = _ckQo;
  for (let i = 0; i < n; i++) {
    px[i] = CK_INIT_X[i];
    py[i] = CK_INIT_Y[i];
    po[i] = -1;
  }

  let order = preOrder;
  if (!order) {
    order = new Array(els.length);
    for (let i = 0; i < els.length; i++) order[i] = i;
    order.sort((a, b) => els[a].w[2] - els[b].w[2]);
  }
  let zCutoff = CK_Z_INF;
  let minX = -CK_INIT_R, maxX = CK_INIT_R, minY = -CK_INIT_R, maxY = CK_INIT_R;

  for (let idx = 0; idx < order.length; idx++) {
    const k = order[idx];
    const w = els[k].w;
    const w2 = w[2];
    if (w2 > zCutoff) break;

    const nx = w[0];
    const ny = w[1];
    const rhs = w2 - 1;
    const eps = 1e-11 * (1 + w2);
    // Exact AABB early-reject: if max corner of bounding box is <= rhs + eps, no vertex can exceed eps.
    if ((nx >= 0 ? maxX : minX) * nx + (ny >= 0 ? maxY : minY) * ny <= rhs + eps) continue;

    if (2 * n + 4 > _ckCap) {
      const oldPx = px, oldPy = py, oldPo = po;
      ensureCkCap(2 * n + 4);
      px = _ckPx; py = _ckPy; po = _ckPo;
      qx = _ckQx; qy = _ckQy; qo = _ckQo;
      for (let i = 0; i < n; i++) { px[i] = oldPx[i]; py[i] = oldPy[i]; po[i] = oldPo[i]; }
    }
    const s = _ckS;
    let cut = false;
    for (let i = 0; i < n; i++) {
      const sv = px[i] * nx + py[i] * ny - rhs;
      s[i] = sv;
      if (sv > eps) cut = true;
    }
    if (!cut) continue;

    let qn = 0;
    let nr2 = 0;
    let nMinX = Infinity, nMaxX = -Infinity, nMinY = Infinity, nMaxY = -Infinity;
    const pushQ = (vx, vy, own) => {
      qx[qn] = vx; qy[qn] = vy; qo[qn] = own; qn++;
      const v2 = vx * vx + vy * vy;
      if (v2 > nr2) nr2 = v2;
      if (vx < nMinX) nMinX = vx;
      if (vx > nMaxX) nMaxX = vx;
      if (vy < nMinY) nMinY = vy;
      if (vy > nMaxY) nMaxY = vy;
    };
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const si = s[i], sj = s[j];
      const ina = si <= eps;
      const inb = sj <= eps;
      if (ina) pushQ(px[i], py[i], po[i]);
      if (ina !== inb) {
        const t = si / (si - sj);
        pushQ(px[i] + t * (px[j] - px[i]), py[i] + t * (py[j] - py[i]), ina ? k : po[i]);
      }
    }
    if (qn < 3) return null;
    const tx0 = px; px = qx; qx = tx0;
    const ty0 = py; py = qy; qy = ty0;
    const to0 = po; po = qo; qo = to0;
    n = qn;
    minX = nMinX; maxX = nMaxX; minY = nMinY; maxY = nMaxY;
    if (nr2 < 1) {
      const rho = Math.atanh(Math.min(1 - 1e-15, Math.sqrt(nr2)));
      zCutoff = Math.cosh(2 * rho) * (1 + 1e-9);
    } else {
      zCutoff = CK_Z_INF;
    }
  }

  return trimmedPolygon(px, py, po, n);
}

/** The n corners as a polygon: { P, own }, own[i] the element whose wall the side from P[i] on lies on (−1: the rim). */
function trimmedPolygon(px, py, po, n) {
  // Drop zero-length degenerate edges and phantom wall slivers lying strictly on/outside the unit circle.
  const keepP = [];
  const keepO = [];
  for (let i = 0; i < n; i++) {
    const j = i + 1 < n ? i + 1 : 0;
    const ax = px[i], ay = py[i], bx = px[j], by = py[j];
    const dx = bx - ax, dy = by - ay;
    if (Math.hypot(dx, dy) < 1e-6) continue;
    const oi = po[i];
    if (oi >= 0) {
      const l2 = dx * dx + dy * dy;
      let mr2;
      if (l2 < 1e-24) mr2 = ax * ax + ay * ay;
      else {
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
        const mx = ax + t * dx, my = ay + t * dy;
        mr2 = mx * mx + my * my;
      }
      if (mr2 >= 1 - 1e-7) continue;
      const ar2 = ax * ax + ay * ay, br2 = bx * bx + by * by;
      if (ar2 < 1 - 1e-10 && br2 < 1 - 1e-10) {
        const ka = 1 / Math.sqrt(Math.max(1e-300, 1 - ar2));
        const kb = 1 / Math.sqrt(Math.max(1e-300, 1 - br2));
        const d0 = ax * ka - bx * kb, d1 = ay * ka - by * kb, d2 = ka - kb;
        const m = d0 * d0 + d1 * d1 - d2 * d2;
        if (2 * Math.asinh(Math.sqrt(m > 0 ? m : 0) / 2) <= 1e-7) continue;
      }
    }
    keepP.push([ax, ay]);
    keepO.push(oi);
  }
  if (keepP.length >= 3) return { P: keepP, own: keepO };
  const P = new Array(n), own = new Array(n);
  for (let i = 0; i < n; i++) { P[i] = [px[i], py[i]]; own[i] = po[i]; }
  return { P, own };
}

/** A motion `g` of the group as one of a piece's elements: it carries the piece's own point to `w`. */
export const elementOf = (id, g, flip) => ({ id, g, w: [g[2], g[5], g[8]], flip, hops: 0, err: o21Err(g) });

/** The elements whose walls the polygon keeps, by their numbers, each once and in the order of its sides. */
export const wallOwners = (poly) => [...new Set(poly.own)].filter((i) => i >= 0);

/** How far out the fluid's grid goes for a closed piece that reaches out to rMaxP. */
export const gridRadius = (rMaxP) => Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));

/** Whether the polygon is closed and has the area `surfArea` of the surface, within `off` for 1 and that area. */
export function isCompactExactArea(poly, surfArea, off = 1e-3) {
  for (let i = 0; i < poly.own.length; i++) if (poly.own[i] < 0) return false;
  for (let i = 0; i < poly.P.length; i++) {
    const pp = poly.P[i];
    if (!(pp[0] * pp[0] + pp[1] * pp[1] < 1 - 1e-12)) return false;
  }
  return Math.abs(polyAreaHyp(poly.P.map(kleinToHyp)) - surfArea) < off * (1 + surfArea);
}

/** The outward unit normal of the wall half-way from a piece's own point (the origin) to its copy `w`. */
const wallNormal = (w) => { const k = 1 / Math.sqrt(Math.max(1e-300, 2 * (w[2] - 1))); return [w[0] * k, w[1] * k, (w[2] - 1) * k]; };

/**
 * The area of a piece of surface read off its corners: (sides − 2) π less the angles. A corner at infinity, which a
 * cusp has, has the angle nothing, so this holds where the corners' own coordinates do not (isCompactExactArea). A
 * piece that runs out in a funnel has no area: its sides on the rim are not counted, nor a corner where a wall
 * meets the rim, and what is left is −2π times the Euler characteristic of the surface that the walls make.
 */
export function polyBend(els, poly) {
  const own = poly.own, n = own.length;
  let sides = 0, turn = 0;
  for (let i = 0; i < n; i++) {
    const a = own[i ? i - 1 : n - 1], b = own[i];
    if (b < 0) continue;
    sides++;
    if (a < 0) continue;
    const u = wallNormal(els[a].w), v = wallNormal(els[b].w);
    turn += Math.acos(Math.max(-1, Math.min(1, -(u[0] * v[0] + u[1] * v[1] - u[2] * v[2]))));
  }
  return (sides - 2) * Math.PI - turn;
}

/** The two ends of a side on the wall to the copy `w`, from a to b in Klein's disc: an end beyond the rim is the wall's own point of the rim. */
export function sideEnds(w, a, b) {
  const l = Math.sqrt(Math.max(1e-300, w[2] * w[2] - 1)), fx = w[0] / (w[2] + 1), fy = w[1] / (w[2] + 1);
  const tx0 = -w[1] / l, ty0 = w[0] / l, h = Math.sqrt(2 / (w[2] + 1));
  return [a, b].map((p) => { const t = Math.max(-h, Math.min(h, (p[0] - fx) * tx0 + (p[1] - fy) * ty0)); return [fx + t * tx0, fy + t * ty0]; });
}

const _wTidy = new Float64Array(9);
const _wTmp = new Float64Array(9);

export function collectPolyWalls(els, finalPoly, fallbackAll, far = Infinity) {
  const wallSeen = acquireSeen(2e-3, 128);
  const selected = [];
  // (`far`: from this z on a wall is kept as the product it is, see `neat` in fluid-domain-kernel.js)
  const right = (g) => { if (g[8] < far) tidyInto(_wTidy, g); else for (let i = 0; i < 9; i++) _wTidy[i] = g[i]; };
  try {
    wallSeen.addXYZ(0, 0, 1, false);
    const addWall = (g, flip) => {
      right(g);
      const w0 = _wTidy[2], w1 = _wTidy[5], w2 = _wTidy[8];
      if (!(w2 > 1 + 1e-6)) return;
      if (!wallSeen.addXYZ(w0, w1, w2, flip)) return;
      // (from some twelve units on the set's product of two places has no digits left for so short a way, and their difference tells it)
      if (w2 > 5e4 && selected.some(({ w, flip: f }) => f === flip && (w[0] - w0) ** 2 + (w[1] - w1) ** 2 - (w[2] - w2) ** 2 < 4e-6)) return;
      const gm = [_wTidy[0], _wTidy[1], w0, _wTidy[3], _wTidy[4], w1, _wTidy[6], _wTidy[7], w2];
      right(invInto(_wTmp, gm));
      selected.push({ w: [w0, w1, w2], g: gm, gInv: Array.from(_wTidy), flip });
    };
    const both = (e) => { addWall(e.g, e.flip); addWall(inv(e.g), e.flip); };
    if (finalPoly) for (const i of wallOwners(finalPoly)) both(els[i]);
    if (fallbackAll && !selected.length) for (const e of els) both(e);
  } finally {
    releaseSeen(wallSeen);
  }
  return selected.length && selected.length <= MAX_FLUID_WALLS ? nearestFirst(selected) : null;
}
/** So near to one another two numbers of a piece are one: some last digits of a product of motions are less, and two that differ more. */
const ONE = 1e-7;
/**
 * The walls by how far off their copies are, and those that are equally far, as each is with the one that it is paired with, one after another to the left, the first of them behind the widest gap. (By the last digit alone, which is another one in each browser, either
 * came first. The motions that the copies of an assignment are told by go by this order, and so does the word of a kept flow, film-key.js: on 4∗3, 4∗22 and 22222 some browsers asked for one that was not there. Found Wed 30 Dec 2026)
 */
function nearestFirst(walls) {
  const out = walls.sort((a, b) => a.w[2] - b.w[2]), angle = ({ w }) => (Math.atan2(w[1], w[0]) + 4 * Math.PI + ONE) % (2 * Math.PI);
  for (let i = 0, j; i < out.length; i = j) {
    for (j = i + 1; j < out.length && out[j].w[2] - out[j - 1].w[2] < ONE * out[j].w[2]; j++);
    if (j - i < 2) continue;
    const its = out.slice(i, j).map((w) => [angle(w), w]).sort(([a], [b]) => a - b), gaps = its.map(([a], k) => a - (k ? its[k - 1][0] : its.at(-1)[0] - 2 * Math.PI)), widest = Math.max(...gaps), first = gaps.findIndex((g) => g > widest - ONE);
    its.forEach((_, k) => { out[i + k] = its[(first + k) % its.length][1]; });
  }
  return out;
}

export function polyMaxRadii(finalPoly) {
  let rMaxKlein = 0, rMaxP = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.P.length; i++) {
      const p = finalPoly.P[i], rK = Math.hypot(p[0], p[1]);
      if (rK > rMaxKlein) rMaxKlein = rK;
      if (rK < 0.9999) {
        const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
        if (rP > rMaxP) rMaxP = rP;
      }
    }
  }
  return [rMaxKlein, rMaxP];
}

/** The box of the fluid's grid round the piece: as large as the piece and `beside` of its width more on every side of it, `least` of the disc at the least. */
export function polyBoundingBox(finalPoly, rBox, maxY = 0.98, { beside, least } = { beside: 0.07, least: 0.04 }) {
  if (!finalPoly || !finalPoly.P || !finalPoly.P.length) {
    return { domCenter: [0, 0], domHalf: [rBox, rBox] };
  }
  let minX = 0, maxX = 0, minY = 0, maxYVal = 0;
  const includePt = (pt) => {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxYVal) maxYVal = pt[1];
  };
  const P = finalPoly.P, own = finalPoly.own, nPoly = P.length;
  for (let i = 0; i < nPoly; i++) {
    const a = P[i], b = P[(i + 1) % nPoly];
    includePt(kleinToPoincare(a));
    if (own[i] < 0) sampleIdealArc(a, b, 5, 1, 4, includePt);
    else includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
  }
  const padX = Math.max(least, beside * (maxX - minX));
  const padY = Math.max(least, beside * (maxYVal - minY));
  return clampDomBox(Math.max(-0.98, minX - padX), Math.min(0.98, maxX + padX), Math.max(-maxY, minY - padY), Math.min(maxY, maxYVal + padY), maxY);
}

export function kleinToPoincare(p) {
  const r2 = p[0] * p[0] + p[1] * p[1];
  const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
  return [p[0] / d, p[1] / d];
}

export function sampleIdealArc(a, b, steps, kStart, kEnd, cb) {
  const ang0 = Math.atan2(a[1], a[0]);
  let dAng = Math.atan2(b[1], b[0]) - ang0;
  if (dAng <= -Math.PI) dAng += 2 * Math.PI;
  else if (dAng > Math.PI) dAng -= 2 * Math.PI;
  for (let k = kStart; k <= kEnd; k++) {
    const ang = ang0 + (k / steps) * dAng;
    cb([Math.cos(ang), Math.sin(ang)]);
  }
}

export function clampDomBox(x0, x1, y0, y1) {
  let cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1);
  let hx = Math.max(0.08, 0.5 * (x1 - x0)), hy = Math.max(0.08, 0.5 * (y1 - y0));
  const MAX_BOX_ASPECT = 2.5;
  if (hy > MAX_BOX_ASPECT * hx) {
    hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
    cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
  }
  if (hx > MAX_BOX_ASPECT * hy) {
    hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
    cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
  }
  return { domCenter: [cx, cy], domHalf: [hx, hy], hx, hy };
}
