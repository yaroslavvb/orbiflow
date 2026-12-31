// figure-plate.js — a piece with a mirror: a plate, its outline (a disc, a drop, a lens, a polygon, with their mouths
// and their open ends), its cones and arcs, and how it stands.

import { layRound } from './round-plate.js';
import { MOUTH_AT, MOUTH_HALF, HORN_SLOPE, arcSides, hornsOf, openLayout, plateSheet } from './open-end.js';
import { clamp, len3, lerp } from './gl-math.js';
import { TAU, rhoOf } from './figure-sizes.js';
import { cutMap, isFlag, mapPieceCones } from './figure-layout.js';

const cubic2 = (a, b, c, d, t) => {
  const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]];
};
const rot2 = (v, a) => { const cs = Math.cos(a), sn = Math.sin(a); return [v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs]; };
const wrap2pi = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
/** Plate local (u right, v up, h toward eye) -> world right-handed frame U=[-1,0,0], V=[0,0,1], N=[0,1,0]. */
export const plateToWorld = (u, v, h = 0) => [-u, h, v];

/** Exact positive ray distance from (0, 0) along angle `th` to a star-shaped closed 2D contour. */
function rayRadius(contour, th) {
  const dx = Math.cos(th), dy = Math.sin(th), n = contour.length;
  let best = 0;
  for (let i = 0; i < n; i++) {
    const P = contour[i], Q = contour[(i + 1) % n], ex = Q.u - P.u, ey = Q.v - P.v, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (P.u * ey - P.v * ex) / den, u = (P.u * dy - P.v * dx) / den;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t > best) best = t;
  }
  return best > 1e-6 ? best : 1;
}

/** A plate's sides at a corner at infinity: how far in, in shares of the side, each keeps to the way of the end's own
 *  mirror. And '2*∞∞', whose two corners are both at infinity: how far its sides stand from the cone point between
 *  them, and how far they keep to the two ends' way and to the level at the middle, in shares of half its length. */
const END_HOLD = 0.42, EYE_HALF = 0.46, EYE_IN = 0.5, EYE_TOP = 0.42;

/** The length that `cuts` (by id) has now for the cut `id`, or `or` where it has none; and which cut a part of a spec stands on. */
const lenIn = (cuts, id, or) => (id !== undefined && cuts[id] && Number.isFinite(cuts[id].len) ? cuts[id].len : or);
const cutIdOf = (item) => (item.id !== undefined ? item.id : item.c);

/**
 * What a plate is made of, as its spec and the view's cuts say it: its slots round the rim in order (corners and
 * half-funnels), the cone points inside it, and its arcs; a half-funnel and an arc with the length its cut has now.
 */
function plateParts(p, view, L) {
  const cfg = p.spec || {}, cm = cutMap(view), vcuts = (view && view.cuts) || [], orders = (view && view.orders) || [];
  const liveLen = (item, def = 2.4) => {
    if (item && typeof item === 'object') return lenIn(L.cuts, cutIdOf(item), lenIn(cm, cutIdOf(item), Number.isFinite(item.len) ? item.len : def));
    return typeof item === 'number' && Number.isFinite(item) ? item : def;
  };
  // (a half-funnel or an arc of the spec, an object or its length alone, with the cut of its kind that comes at its place)
  const onCut = (item, cut, alone) => {
    const id = item && typeof item === 'object' ? cutIdOf(item) : cut ? cut.id : undefined;
    return { id, key: item && item.key ? item.key : (id !== undefined ? 'c' + id : alone), len: lenIn(L.cuts, id, liveLen(item, cut ? cut.len : 2.4)) };
  };
  const rawCorners = Array.isArray(cfg.corners) ? cfg.corners.slice() : [];
  const hfCuts = vcuts.filter((c) => isFlag(c.halfFunnel) || isFlag(c.open));
  let halfFunnels = [];
  if (Array.isArray(cfg.halfFunnels)) {
    halfFunnels = cfg.halfFunnels.map((item, j) => ({ idx: j, ...onCut(item, hfCuts[j], 'h' + j) }));
  } else if (typeof cfg.halfFunnels === 'number' && cfg.halfFunnels > 0) {
    for (let j = 0; j < cfg.halfFunnels; j++) {
      const c = hfCuts[j], len = c ? lenIn(L.cuts, c.id, c.len) : 2.4;
      halfFunnels.push({ idx: j, id: c ? c.id : undefined, key: c ? 'c' + c.id : 'h' + j, len: Number.isFinite(len) ? len : 2.4 });
    }
  }
  // Build cyclic boundary slots (corners and/or half-funnels)
  let slots = [];
  if (Array.isArray(cfg.boundary) && cfg.boundary.length) {
    let ci = 0, hi = 0;
    slots = cfg.boundary.map((b) => {
      if (b.kind === 'halfFunnel') {
        const len = liveLen(b, hfCuts[hi] ? hfCuts[hi].len : 2.4);
        return { kind: 'halfFunnel', len, id: b.id ?? b.c, idx: hi++, key: b.key || (b.id !== undefined ? 'c' + b.id : 'h' + (hi - 1)) };
      }
      return { kind: 'corner', order: b.order ?? 2, idx: ci++ };
    });
  } else {
    slots = rawCorners.map((m, ci) => ({ kind: 'corner', order: m, idx: cfg.are?.[ci] ?? ci }))
      .concat(halfFunnels.map((hf) => ({ kind: 'halfFunnel', len: hf.len, id: hf.id, idx: hf.idx, key: hf.key })));
  }
  // Interior cones (explicit cfg.interiorCones or { f } entries in piece.ends)
  const endCones = (p.ends || []).filter((e) => e.f !== undefined);
  const rawCones = mapPieceCones(endCones, cfg.interiorCones, orders, 'ic');
  // Orthogeodesic arcs (explicit cfg.arcs, cut.arc cuts, or cfg.arcs === true)
  const arcCuts = vcuts.filter((c) => isFlag(c.arc));
  let rawArcs = [];
  if (Array.isArray(cfg.arcs)) {
    rawArcs = cfg.arcs.map((a, j) => ({ ...(a && typeof a === 'object' ? a : {}), ...onCut(a, arcCuts[j], 'a' + j) }));
  } else if (arcCuts.length) {
    rawArcs = arcCuts.map((c) => ({ id: c.id, key: 'c' + c.id, len: lenIn(L.cuts, c.id, c.len) }));
  } else if (cfg.arcs === true) {
    const nArc = Math.max(1, slots.length - 3);
    for (let j = 0; j < nArc; j++) rawArcs.push({ id: vcuts[j] ? vcuts[j].id : undefined, key: vcuts[j] ? 'c' + vcuts[j].id : 'a' + j, len: vcuts[j] ? liveLen(vcuts[j], 2.4) : 2.4 });
  }
  return { rawCorners, slots, rawCones, rawArcs };
}

// A plate's outline, written into `out`: { contour: the points of its rim in order, cornerPts: its corners, hfInfo: its
// half-funnels' mouths, edgeRanges: the first and the last point of every mirror side }.

/** A mirror polygon of the sphere, laid on the plate (round-plate.js). */
function ballOutline({ contour, cornerPts, edgeRanges }, ball, slots) {
  for (const q of ball.edge) contour.push({ u: q.u, v: q.v, h: q.h, x: q.x, mirror: true, ...(q.corner !== undefined ? { corner: slots[q.corner].order, cornerIdx: slots[q.corner].idx } : {}) });
  for (const r of ball.sides) edgeRanges.push([r[0], r[1]]);
  ball.corners.forEach((c, i) => cornerPts.push({ order: c.order, idx: slots[i].idx, u: c.u, v: c.v, h: c.h, p: plateToWorld(c.u, c.v, c.h), ideal: false, angle: c.angle, contourIdx: c.at }));
}
/** 0 corners: equatorial hemisphere '*' or smooth circular mirror disc 'n*'. */
function discOutline({ contour, edgeRanges }, sx, sy) {
  const N = 96, R0 = 1.0;
  for (let j = 0; j < N; j++) {
    const th = (TAU * j) / N;
    contour.push({ u: R0 * sx * Math.cos(th), v: R0 * sy * Math.sin(th), mirror: true });
  }
  edgeRanges.push([0, N - 1]);
}
/** A half-funnel and nothing else: a round disc, its mouth on +u. */
function mouthOutline({ contour, hfInfo, edgeRanges }, s0) {
  const N = 84, R0 = 0.96, hw = clamp(0.14 + 0.40 * rhoOf(s0.len), 0.18, 0.36);
  const aOpen = Math.asin(clamp(hw / R0, 0.12, 0.45)), aStart = aOpen, aEnd = TAU - aOpen;
  const pPlus = [R0 * Math.cos(aOpen), R0 * Math.sin(aOpen)], pMinus = [R0 * Math.cos(-aOpen), R0 * Math.sin(-aOpen)];
  const m0 = contour.length;
  for (let j = 0; j <= 8; j++) { const t = j / 8; contour.push({ u: lerp(pMinus[0], pPlus[0], t), v: lerp(pMinus[1], pPlus[1], t), mirror: false, halfFunnel: 0 }); }
  const e0 = contour.length;
  for (let j = 1; j < N; j++) { const a = aStart + ((aEnd - aStart) * j) / N; contour.push({ u: R0 * Math.cos(a), v: R0 * Math.sin(a), mirror: true }); }
  edgeRanges.push([e0, contour.length - 1]);
  hfInfo.push({ idx: 0, id: s0.id, key: s0.key, len: s0.len, width: 2 * hw, hw, R_hf: R0 * Math.cos(aOpen), rHat: [1, 0], tHat: [0, 1], start: pMinus, end: pPlus, mouthStart: m0, mouthEnd: m0 + 8 });
}
/** Ideal teardrop '*∞': its two sides come in to the open end on +u. */
function openDropOutline({ contour, cornerPts, edgeRanges }) {
  const tipU = 1.24 * MOUTH_AT / 1.15, tipV = MOUTH_HALF, backU = -0.78, N = 44, d0 = tipU - 0.22;
  const P0 = [tipU, tipV], P1 = [tipU - d0, tipV + d0 * HORN_SLOPE], P2 = [backU, 0.78], P3 = [backU, 0];
  const upper = [], lower = [];
  for (let j = 0; j <= N; j++) upper.push(cubic2(P0, P1, P2, P3, j / N));
  for (let j = 1; j <= N; j++) { const q = cubic2(P0, P1, P2, P3, 1 - j / N); lower.push([q[0], -q[1]]); }
  const all = upper.concat(lower);
  const cu = all.reduce((s, q) => s + q[0], 0) / all.length;
  const idx0 = 0;
  for (let j = 0; j < all.length; j++) contour.push({ u: all[j][0] - cu, v: all[j][1], mirror: j < all.length - 1, ideal: j === 0 || j === all.length - 1 });
  cornerPts.push({ order: Infinity, idx: 0, u: tipU - cu, v: 0, p: plateToWorld(tipU - cu, 0, 0), ideal: true, angle: 0, contourIdx: idx0 });
  edgeRanges.push([0, all.length - 2]);
}
/** Mirror teardrop '*p': exact wedge angle pi / p at apex. */
function dropOutline({ contour, cornerPts, edgeRanges }, s0) {
  const beta = clamp(Math.PI / (2 * s0.order), 0.04, Math.PI / 2 - 0.04);
  const a = 1.04, backU = -0.82, d1 = 0.90, N = 48;
  const P0 = [a, 0], P1 = [a - d1 * Math.cos(beta), d1 * Math.sin(beta)], P2 = [backU, 0.80], P3 = [backU, 0];
  const pts = [];
  for (let j = 0; j <= N; j++) pts.push(cubic2(P0, P1, P2, P3, j / N));
  for (let j = 1; j < N; j++) { const q = cubic2(P0, P1, P2, P3, 1 - j / N); pts.push([q[0], -q[1]]); }
  const cu = pts.reduce((s, q) => s + q[0], 0) / pts.length;
  for (let j = 0; j < pts.length; j++) contour.push({ u: pts[j][0] - cu, v: pts[j][1], mirror: true, ...(j === 0 ? { corner: s0.order, cornerIdx: 0 } : {}) });
  cornerPts.push({ order: s0.order, idx: 0, u: a - cu, v: 0, p: plateToWorld(a - cu, 0, 0), ideal: false, angle: 2 * beta, contourIdx: 0 });
  edgeRanges.push([0, pts.length - 1]);
}
/** Mirror spindle / lens ('*23', '*pq', '*nn', '2*32', '2*22', '*2∞', '*∞∞'). */
function lensOutline({ contour, cornerPts, edgeRanges }, slots, sx, sy) {
  const m0 = slots[0].order, m1 = slots[1].order, a = 1.02 * sx, d = 0.78 * a, N = 48;
  const inf0 = m0 === Infinity, inf1 = m1 === Infinity;
  // (at a corner at infinity the sides come in as its open end goes on: open-end.js)
  const bOpen = Math.atan(HORN_SLOPE / sy), b0 = inf0 ? bOpen : clamp(Math.PI / (2 * m0), 0.04, Math.PI / 2 - 0.04);
  const b1 = inf1 ? bOpen : clamp(Math.PI / (2 * m1), 0.04, Math.PI / 2 - 0.04);
  const r0 = inf0 ? a * MOUTH_AT : a, r1 = inf1 ? a * MOUTH_AT : a;
  const v0 = inf0 ? MOUTH_HALF : 0, v1 = inf1 ? MOUTH_HALF : 0;
  const P0 = [r0, v0], P1 = [r0 - d * Math.cos(b0), v0 + d * Math.sin(b0) * sy];
  const P2 = [-r1 + d * Math.cos(b1), v1 + d * Math.sin(b1) * sy], P3 = [-r1, v1];
  // (both at infinity, '2*∞∞': an eye, its sides round about the cone point in its middle)
  const eye = inf0 && inf1 ? EYE_HALF * sy : 0, e1 = EYE_IN * a, top = [0, eye];
  const sideAt = (t) => (!eye ? cubic2(P0, P1, P2, P3, t)
    : t <= 0.5 ? cubic2(P0, [r0 - e1, v0 + e1 * HORN_SLOPE], [EYE_TOP * a, eye], top, 2 * t)
      : cubic2(top, [-EYE_TOP * a, eye], [-r1 + e1, v1 + e1 * HORN_SLOPE], P3, 2 * t - 1));
  const c0Idx = 0;
  for (let j = 0; j <= N; j++) {
    const q = sideAt(j / N);
    contour.push({ u: q[0], v: q[1], mirror: j < N || !inf1, ...(j === 0 && !inf0 ? { corner: m0, cornerIdx: 0 } : {}), ...(j === N && !inf1 ? { corner: m1, cornerIdx: 1 } : {}), ...(j === 0 && inf0 ? { ideal: true } : {}), ...(j === N && inf1 ? { ideal: true } : {}) });
  }
  edgeRanges.push([0, N]);
  const c1Idx = N;
  const lowStart = contour.length;
  for (let j = inf1 ? 0 : 1; j < (inf0 ? N + 1 : N); j++) {
    const q = sideAt(1 - j / N);
    const isLast = j === N;
    contour.push({ u: q[0], v: -q[1], mirror: !(isLast && inf0), ...(j === 0 && inf1 ? { ideal: true } : {}), ...(isLast && inf0 ? { ideal: true } : {}) });
  }
  edgeRanges.push([lowStart, contour.length - 1]);
  cornerPts.push({ order: m0, idx: 0, u: r0, v: 0, p: plateToWorld(r0, 0, 0), ideal: inf0, angle: inf0 ? 0 : 2 * Math.atan2(Math.sin(b0) * sy, Math.cos(b0)), contourIdx: c0Idx });
  cornerPts.push({ order: m1, idx: 1, u: -r1, v: 0, p: plateToWorld(-r1, 0, 0), ideal: inf1, angle: inf1 ? 0 : 2 * Math.atan2(Math.sin(b1) * sy, Math.cos(b1)), contourIdx: c1Idx });
}
/**
 * General K >= 3 polygon (pure corners OR half-funnels OR mixed!): its vertices, { u, v, want: the angle wanted there,
 * kind: 'corner' | 'hfStart' | 'hfEnd', order?, cornerIdx?, ideal?, ax? (the axis of a corner at infinity), hf? }.
 * Of corners alone:
 */
function cornerVerts(slots, rawArcs, openK, sx, sy) {
  const K = slots.length, verts = [];
  let baseV = [], axes = null;
  const wants = slots.map((s) => (s.order === Infinity ? 0 : Math.PI / s.order));
  if (openK) {
    const at = openLayout(slots.map((s) => s.order), rawArcs.map((a) => a.len));
    baseV = at.map((q) => [q.u, q.v]);
    axes = at.map((q) => q.ax);
  } else if (K === 3) {
    const w = wants.map((x) => Math.max(0.55, x)), W = w[0] + w[1] + w[2];
    const e = w.map((x) => (Math.PI * x) / W);
    const s1 = Math.sin(e[1]), s2 = Math.sin(e[2]);
    baseV = [[0, 0], [s2, 0], [s1 * Math.cos(e[0]), s1 * Math.sin(e[0])]];
  } else if (K === 4 && slots.every((s) => s.order === slots[0].order)) {
    baseV = [[0.85 * sx, -0.85 * sy], [0.85 * sx, 0.85 * sy], [-0.85 * sx, 0.85 * sy], [-0.85 * sx, -0.85 * sy]];
    // (∗2222: from the corner below at the left on, as its pattern has them (euclid-model.js), and so the dashed line of its cut goes from side to side and is drawn out with the Length. Until Thu 31 Dec 2026 they began below at the right: each name stood one
    // corner on from the one that was lit in the print, and the line went from top to bottom, and grew shorter as the Length grew)
    if (slots[0].order === 2 && rawArcs.length < 2) baseV.unshift(baseV.pop());
  } else {
    const w = wants.map((x) => 1 / (x + 0.9)), W = w.reduce((s, x) => s + x, 0);
    let a = -Math.PI / 2 - (Math.PI * w[0]) / W;
    for (let i = 0; i < K; i++) {
      baseV.push([Math.cos(a) * sx, Math.sin(a) * sy]);
      a += (TAU * w[i]) / W;
    }
  }
  // Live arc deformation for K >= 5 (K=4 already deformed via sx/sy aspect)
  if (K >= 5 && rawArcs.length && !openK) {
    for (let j = 0; j < Math.min(rawArcs.length, K - 3); j++) {
      const shift = clamp(0.16 * ((rawArcs[j].len ?? 2.4) - 2.4), -0.32, 0.36);
      if (Math.abs(shift) < 1e-6) continue;
      let ax = 0, ay = 0, bx = 0, by = 0, na = j + 2, nb = K - na;
      for (let i = 0; i < na; i++) { ax += baseV[i][0] / na; ay += baseV[i][1] / na; }
      for (let i = na; i < K; i++) { bx += baseV[i][0] / nb; by += baseV[i][1] / nb; }
      const dx = bx - ax, dy = by - ay, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
      for (let i = 0; i < na; i++) { baseV[i][0] -= ux * shift * 0.5; baseV[i][1] -= uy * shift * 0.5; }
      for (let i = na; i < K; i++) { baseV[i][0] += ux * shift * 0.5; baseV[i][1] += uy * shift * 0.5; }
    }
  }
  // Center and normalize circumradius to 1.06
  let cu = 0, cv = 0;
  if (!openK) for (const q of baseV) { cu += q[0] / K; cv += q[1] / K; }
  let maxR = 0;
  for (const q of baseV) { q[0] -= cu; q[1] -= cv; maxR = Math.max(maxR, Math.hypot(q[0], q[1])); }
  const sc = 1.06 / Math.max(1e-6, maxR);
  for (let i = 0; i < K; i++) {
    const u = baseV[i][0] * sc, v = baseV[i][1] * sc, m = slots[i].order;
    verts.push({ u, v, want: m === Infinity ? 0 : Math.PI / m, kind: 'corner', order: m, cornerIdx: slots[i].idx, ideal: m === Infinity, ax: axes && m === Infinity ? axes[i] : null });
  }
  return verts;
}
/** and with half-funnels (e.g. '*|*|*', '*|*|*|*', '*2|*|*'), a mouth's two ends each a vertex. */
function funnelVerts(slots, rawArcs) {
  const K = slots.length, verts = [];
  for (let i = 0; i < K; i++) {
    const s = slots[i], ang = Math.PI / 2 + (i * TAU) / K;
    const rHat = [Math.cos(ang), Math.sin(ang)], tHat = [-Math.sin(ang), Math.cos(ang)];
    if (s.kind === 'halfFunnel') {
      const hw = clamp(0.11 + 0.44 * rhoOf(s.len), 0.16, 0.36);
      const R_hf = 0.88 + 0.10 * rhoOf(s.len);
      const pMinus = [R_hf * rHat[0] - hw * tHat[0], R_hf * rHat[1] - hw * tHat[1]];
      const pPlus = [R_hf * rHat[0] + hw * tHat[0], R_hf * rHat[1] + hw * tHat[1]];
      verts.push({ u: pMinus[0], v: pMinus[1], want: Math.PI / 2, kind: 'hfStart', hf: s, rHat, tHat, hw, R_hf });
      verts.push({ u: pPlus[0], v: pPlus[1], want: Math.PI / 2, kind: 'hfEnd', hf: s, rHat, tHat, hw, R_hf });
    } else {
      const R_c = 1.04;
      verts.push({ u: R_c * rHat[0], v: R_c * rHat[1], want: s.order === Infinity ? 0 : Math.PI / s.order, kind: 'corner', order: s.order, cornerIdx: s.idx, ideal: s.order === Infinity });
    }
  }
  // Optional live arc deformation for K >= 4 half-funnel polygons
  if (K >= 4 && rawArcs.length) {
    const shift = clamp(0.16 * ((rawArcs[0].len ?? 2.4) - 2.4), -0.25, 0.30);
    for (const vt of verts) { vt.u *= 1 + 0.35 * shift; vt.v *= 1 - 0.35 * shift; }
  }
  return verts;
}
/**
 * A corner at infinity: its mouth square to its axis, a little beyond where the corner stands, and the way each of
 * its two mirrors goes there, outward. (out: where the mirror that leaves the corner begins; in: where the mirror
 * that comes to it ends. At every other corner both are the corner)
 */
function openMouths(verts) {
  const NV = verts.length;
  for (let i = 0; i < NV; i++) {
    const cur = verts[i];
    cur.in = cur.out = [cur.u, cur.v];
    if (!cur.ideal) continue;
    let ax = cur.ax;
    if (!ax) {
      // (beside half-funnels: halfway between the ways to its two neighbours)
      const p = verts[(i + NV - 1) % NV], q = verts[(i + 1) % NV], lp = Math.hypot(p.u - cur.u, p.v - cur.v) || 1, lq = Math.hypot(q.u - cur.u, q.v - cur.v) || 1;
      const x = (cur.u - p.u) / lp + (cur.u - q.u) / lq, y = (cur.v - p.v) / lp + (cur.v - q.v) / lq, l = Math.hypot(x, y);
      const r = Math.hypot(cur.u, cur.v) || 1;
      ax = l > 1e-6 ? [x / l, y / l] : [cur.u / r, cur.v / r];
    }
    const beyond = (MOUTH_AT - 1) * Math.hypot(cur.u, cur.v), m = [cur.u + ax[0] * beyond, cur.v + ax[1] * beyond], cs = 1 / Math.hypot(1, HORN_SLOPE), sn = HORN_SLOPE * cs;
    cur.mouth = m;
    cur.out = [m[0] - ax[1] * MOUTH_HALF, m[1] + ax[0] * MOUTH_HALF];
    cur.in = [m[0] + ax[1] * MOUTH_HALF, m[1] - ax[0] * MOUTH_HALF];
    cur.wayOut = [ax[0] * cs + ax[1] * sn, ax[1] * cs - ax[0] * sn];
    cur.wayIn = [ax[0] * cs - ax[1] * sn, ax[1] * cs + ax[0] * sn];
  }
}
/** The sides of a polygon from vertex to vertex, each bent as far as its two angles ask, and its half-funnels' mouths. */
function polygonOutline({ contour, cornerPts, hfInfo, edgeRanges }, verts) {
  const NV = verts.length;
  openMouths(verts);
  // Compute straight-chord interior angles & per-vertex Bézier deflections
  const deltas = new Array(NV).fill(0);
  for (let i = 0; i < NV; i++) {
    const prev = verts[(i + NV - 1) % NV].out, cur = verts[i], next = verts[(i + 1) % NV].in;
    const angOut = Math.atan2(next[1] - cur.v, next[0] - cur.u);
    const angIn = Math.atan2(prev[1] - cur.v, prev[0] - cur.u);
    const chordAng = wrap2pi(angIn - angOut);
    // On half-funnel endpoints, only the mirror side curves (the open mouth is straight), so put full deflection on the mirror side
    const isHF = cur.kind === 'hfStart' || cur.kind === 'hfEnd';
    deltas[i] = isHF ? clamp(cur.want - chordAng, -0.70, 0.45) : clamp((cur.want - chordAng) / 2, -0.85, 0.55);
  }
  const S_EDGE = Math.max(12, Math.round(96 / Math.max(3, NV)));
  for (let i = 0; i < NV; i++) {
    const cur = verts[i], next = verts[(i + 1) % NV];
    if (cur.kind === 'hfStart' && next.kind === 'hfEnd' && cur.hf === next.hf) {
      // Open half-funnel mouth (no red mirror rim)
      const m0 = contour.length, M = 8;
      for (let j = 0; j < M; j++) {
        const t = j / M;
        contour.push({ u: lerp(cur.u, next.u, t), v: lerp(cur.v, next.v, t), mirror: false, halfFunnel: cur.hf.idx });
      }
      const m1 = contour.length;
      hfInfo.push({ idx: cur.hf.idx, id: cur.hf.id, key: cur.hf.key, len: cur.hf.len, width: 2 * cur.hw, hw: cur.hw, R_hf: cur.R_hf, rHat: cur.rHat, tHat: cur.tHat, start: [cur.u, cur.v], end: [next.u, next.v], mouthStart: m0, mouthEnd: m1 });
      continue;
    }
    // Mirror edge from cur -> next
    const startIdx = contour.length;
    const A = cur.out, B = next.in;
    // Open ideal cusp tip bridge (from previous edge end to this edge start)
    if (cur.ideal && contour.length) contour[contour.length - 1].mirror = false;
    const dx = B[0] - A[0], dy = B[1] - A[1], Ledge = Math.hypot(dx, dy) || 1, T = [dx / Ledge, dy / Ledge];
    const dStart = cur.kind === 'hfStart' ? 0 : deltas[i];
    const dEnd = next.kind === 'hfEnd' ? 0 : deltas[(i + 1) % NV];
    // (a corner at infinity: along its own mirror, and further in, so that the side bends in the body and comes out straight)
    const tA = cur.ideal ? [-END_HOLD * cur.wayOut[0], -END_HOLD * cur.wayOut[1]] : rot2([0.32 * T[0], 0.32 * T[1]], -dStart);
    const tB = next.ideal ? [END_HOLD * next.wayIn[0], END_HOLD * next.wayIn[1]] : rot2([0.32 * T[0], 0.32 * T[1]], dEnd);
    const C1 = [A[0] + Ledge * tA[0], A[1] + Ledge * tA[1]];
    const C2 = [B[0] - Ledge * tB[0], B[1] - Ledge * tB[1]];
    if (cur.kind === 'corner') {
      const cuPos = cur.ideal ? cur.mouth : [cur.u, cur.v];
      cornerPts.push({ order: cur.order, idx: cur.cornerIdx, u: cuPos[0], v: cuPos[1], p: plateToWorld(cuPos[0], cuPos[1], 0), ideal: !!cur.ideal, angle: cur.want, contourIdx: startIdx });
    }
    for (let j = 0; j < S_EDGE; j++) {
      const q = cubic2(A, C1, C2, B, j / S_EDGE);
      contour.push({ u: q[0], v: q[1], mirror: true, ...(j === 0 && cur.kind === 'corner' ? { corner: cur.order, cornerIdx: cur.cornerIdx, ideal: !!cur.ideal } : {}) });
    }
    if (next.ideal) {
      // Add arrival sample on open ideal tip (its outgoing bridge to next edge will be mirror: false)
      contour.push({ u: B[0], v: B[1], mirror: false, ideal: true });
    }
    edgeRanges.push([startIdx, contour.length - 1]);
  }
  // If vertex 0 was ideal, ensure the closing segment from last contour point to point 0 is marked open
  if (verts[0] && verts[0].ideal && contour.length) contour[contour.length - 1].mirror = false;
}

/** Interior cone spikes, standing on the dome. */
function plateCones(rawCones, contour, sx, domeZ) {
  return rawCones.map((ic, i) => {
    let cx = 0, cy = 0;
    if (Number.isFinite(ic.x) && Number.isFinite(ic.y)) { cx = ic.x; cy = ic.y; }
    else if (rawCones.length === 2) { cx = (i === 0 ? -0.34 : 0.34) * sx; cy = 0; }
    else if (rawCones.length >= 3) { const a = (i * TAU) / rawCones.length; cx = 0.34 * Math.cos(a); cy = 0.34 * Math.sin(a); }
    let minD = Infinity;
    for (const q of contour) minD = Math.min(minD, Math.hypot(q.u - cx, q.v - cy));
    const ord = ic.order || 2, cusp = ord === Infinity;
    let r0, h;
    if (cusp) { r0 = Math.min(0.15, 0.42 * minD); h = 0.82; }
    else {
      const slope = Math.sqrt(Math.max(1, ord * ord - 1)), hmax = 0.56;
      r0 = Math.min(0.24, 0.50 * minD, (1.5 * hmax) / slope);
      h = (r0 * slope) / 1.5;
    }
    const h0 = domeZ(cx, cy), dir = [0, 1, 0];
    return { order: ord, f: ic.f, key: ic.key, u: cx, v: cy, r0, h, cusp, base: plateToWorld(cx, cy, h0), dir, tip: plateToWorld(cx, cy, h0 + h) };
  });
}
/** Live dashed orthogeodesic arc curves across the domed plate of K sides. */
function plateArcs(rawArcs, { contour, edgeRanges }, K, hasHF, domeZ) {
  const sampleEdge = (ei, frac = 0.5) => {
    const r = edgeRanges[((ei % edgeRanges.length) + edgeRanges.length) % edgeRanges.length];
    if (!r) return [0, 0];
    const idx = Math.round(lerp(r[0], r[1], clamp(frac, 0.1, 0.9))) % contour.length;
    return [contour[idx].u, contour[idx].v];
  };
  // (from nine corners on the cuts are a tree: those that end on one side stand along it in the order that keeps them
  // from crossing)
  const tree = !hasHF && K > 8 ? arcSides(K) : null, round = (s, o) => (o - s + K) % K, ends = tree ? tree.flatMap(([a, b]) => [[a, b], [b, a]]) : [];
  const along = (s, o) => { const on = ends.filter((q) => q[0] === s).map((q) => round(s, q[1])).sort((x, y) => y - x); return (on.indexOf(round(s, o)) + 1) / (on.length + 1); };
  return rawArcs.map((a, j) => {
    let A, B;
    if (Array.isArray(a.from) && Array.isArray(a.to)) { A = a.from; B = a.to; }
    else if (tree && tree[j]) { const [s, o] = tree[j]; A = sampleEdge(s, along(s, o)); B = sampleEdge(o, along(o, s)); }
    else if (edgeRanges.length >= 4) {
      const eA = (j + 1) % edgeRanges.length, eB = edgeRanges.length - 1;
      A = sampleEdge(eA, 0.5);
      B = sampleEdge(eB, 1 - (j + 1) / (rawArcs.length + 1));
    } else if (edgeRanges.length === 2) {
      A = sampleEdge(0, 0.5); B = sampleEdge(1, 0.5);
    } else {
      const th = (j * Math.PI) / Math.max(1, rawArcs.length), rA = rayRadius(contour, th), rB = rayRadius(contour, th + Math.PI);
      A = [rA * Math.cos(th), rA * Math.sin(th)]; B = [-rB * Math.cos(th), -rB * Math.sin(th)];
    }
    const pts = [], M = 24;
    for (let k = 0; k <= M; k++) {
      const t = k / M, u = lerp(A[0], B[0], t), v = lerp(A[1], B[1], t);
      pts.push(plateToWorld(u, v, domeZ(u, v)));
    }
    return { id: a.id, key: a.key, len: a.len, from: A, to: B, pts, mid: pts[Math.floor(M / 2)] };
  });
}

/** Build the resolved 3D geometry descriptor for a mirror plate piece (piece.shape === 'plate'). */
export function buildPlatePose(p, view, L) {
  const cfg = p.spec || {}, vcuts = (view && view.cuts) || [], { rawCorners, slots, rawCones, rawArcs } = plateParts(p, view, L);
  // (a polygon with a corner at infinity is laid out as it opens, and drawn out from there: open-end.js, openLayout)
  const orderOf = slots.map((sl) => sl.order), openK = slots.length >= 3 && orderOf.includes(Infinity) && slots.every((sl) => sl.kind === 'corner');
  // Effective aspect ratio (live from cfg.aspect or arc/cut length)
  let aspect = Number.isFinite(cfg.aspect) && cfg.aspect > 0 ? cfg.aspect : 0;
  if (!aspect) {
    if (slots.length === 4 && rawArcs.length >= 1 && !openK) aspect = Math.exp(0.28 * ((rawArcs[0].len ?? 2.4) - 2.4));
    else if (slots.length === 2 && (rawArcs.length >= 1 || vcuts.length === 1)) aspect = Math.exp(0.26 * ((((rawArcs[0] || vcuts[0]).len) ?? 2.4) - 2.4));
    else aspect = 1;
  }
  const effAspect = clamp(aspect, 0.35, 2.85), sx = Math.sqrt(effAspect), sy = 1 / sx;
  const K = slots.length, hasHF = slots.some((s) => s.kind === 'halfFunnel');
  // A mirror polygon of the sphere and nothing else: the piece of the sphere itself (round-plate.js, layRound says
  // how it is laid on the plate).
  const ball = isFlag(cfg.round) && !hasHF && !rawCones.length && !rawArcs.length ? layRound(orderOf, 1.06, K === 2 ? 48 : K === 3 ? 32 : 24) : null;
  const hemisphere = !ball && K === 0 && rawCones.length === 0 && cfg.hemisphere !== false;
  const dome = ball ? ball.R * (1 - ball.off) : Number.isFinite(cfg.dome) ? cfg.dome : (hemisphere ? 0.68 : 0.18);
  const out = { contour: [], cornerPts: [], hfInfo: [], edgeRanges: [] }, { contour, cornerPts, hfInfo } = out;

  if (ball) ballOutline(out, ball, slots);
  else if (K === 0) discOutline(out, sx, sy);
  else if (K === 1 && hasHF) mouthOutline(out, slots[0]);
  else if (K === 1 && slots[0].order === Infinity) openDropOutline(out);
  else if (K === 1) dropOutline(out, slots[0]);
  else if (K === 2 && !hasHF) lensOutline(out, slots, sx, sy);
  else polygonOutline(out, hasHF ? funnelVerts(slots, rawArcs) : cornerVerts(slots, rawArcs, openK, sx, sy));

  // The horns: one at every corner at infinity, beyond the mouth the two edges leave open there (hornsOf).
  const horns = hornsOf(contour);
  for (const cp of cornerPts) {
    if (!cp.ideal) continue;
    let best = null, bd = Infinity;
    for (const hn of horns) { const d = Math.hypot(hn.mouth[0] - cp.u, hn.mouth[1] - cp.v); if (d < bd) { bd = d; best = hn; } }
    if (best) cp.tip = plateToWorld(best.tip[0], best.tip[1], 0);
  }

  // Dome height helper at any interior (u, v)
  const sheet = horns.length || hasHF ? plateSheet({ contour, horns, dome }) : null;
  const domeZ = (u, v) => {
    if (sheet) return sheet(u, v);
    const rr = Math.hypot(u, v);
    if (rr < 1e-9) return dome;
    const rb = rayRadius(contour, Math.atan2(v, u));
    const rn = clamp(rr / Math.max(1e-6, rb), 0, 1);
    if (hemisphere) return dome * Math.sqrt(Math.max(0, 1 - rn * rn));
    return dome * (1 - rn * rn);
  };

  const interiorCones = plateCones(rawCones, contour, sx, domeZ), arcs = plateArcs(rawArcs, out, K, hasHF, domeZ);

  let boundR = 0.8;
  for (const q of contour) boundR = Math.max(boundR, Math.hypot(q.u, q.v, q.h || 0));
  if (ball) boundR = Math.max(boundR, ball.bound);
  if (hfInfo.length) boundR += 0.36;
  for (const hn of horns) boundR = Math.max(boundR, Math.hypot(hn.tip[0], hn.tip[1]));
  for (const ic of interiorCones) boundR = Math.max(boundR, len3(ic.tip));

  return {
    corners: rawCorners, halfFunnels: hfInfo, aspect: effAspect, dome, hemisphere,
    ...(ball ? { round: { R: ball.R, c: ball.c, mid: ball.mid, off: ball.off, area: ball.area } } : {}),
    contour, cornerPts, horns, interiorCones, arcs, boundR,
    frame: { U: [-1, 0, 0], V: [0, 0, 1], N: [0, 1, 0] },
  };
}
