// figure.js — the surface as a 3D figure: where pieces stand, how cuts pinch/join, and plate/tube poses.
//
// Layout tree:
//   { root, next, pieces: { id: { id, parent: cutId | null, R, ends: [end] } },
//     cuts: { id: { id, a: pieceId, b: pieceId, roll, base, rho, sep, lens } } }
//   end: { key, f | c (, s), d, h, fr, hf }
//   roll = base - 2*pi*twist; sep in [0, 1] (1 = open, < 1 = pinching).

import { HOME_EYE, layRound } from './round-plate.js';
import { MOUTH_AT, MOUTH_HALF, HORN_SLOPE, arcSides, hornsOf, openLayout, plateSheet, roundAbout } from './open-end.js';
import { BAND_TOOTH, skirtOf, tubeTips } from './rim.js';

export const Q2 = 0.5, GAP = 0.17;
const TAU = 2 * Math.PI, DEG = Math.PI / 180;
// (the frame: how many points stand for a ring a blob goes round under a Twist, and how far the ring bulges out between two of them, as a part of its width)
const RING = 12, RING_SAG = 1 - Math.cos(Math.PI / RING);
/** The least room between two feet on a ball; between a foot and a loop about to pinch, inside it and outside. */
const PAD = 5 * DEG, CAP_IN = 3 * DEG, CAP_OUT = 5 * DEG;
/** The loop that pinches is a circle this far from its middle at most (so that the part inside is the smaller one). */
const ALPHA_MAX = 86 * DEG;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export { MOUTH_HALF, HORN_LEN, HORN_HAIR, HORN_STEPS, hornsOf } from './open-end.js';
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const keyOf = (e) => {
  if (e.f !== undefined) return 'f' + e.f;
  if (e.c !== undefined) return 'c' + e.c + (e.s === 0 ? '-' : e.s === 1 ? '+' : '');
  if (e.x !== undefined) return 'x' + e.x;
  if (e.cross !== undefined) return 'x' + e.cross;
  if (e.key !== undefined) return String(e.key);
  return 'e';
};

/** The pillow of 22∞ (tubeGeometry, and gl3.js emitTube): where its seam stands along the tube (of halfH) and how far
 *  it reaches to either side (of waistR); a corner's point: how long, which way it leans (along the tube, across it),
 *  how far round the corner the pillow is drawn out with it, and how far from the point its colour is told. */
export const PILLOW_SEAM_AT = 0.85, PILLOW_SEAM_HALF = 0.92;
const EAR_LEN = 0.2, EAR_DIR = Object.freeze([0.6, 0.8]);
export const EAR_REACH = 0.36, EAR_TINT = 0.34;
export const bodyR = (k) => (k < 3 ? 0.94 : k <= 10 ? 0.64 + 0.1 * k : 1.64 + 0.18 * (k - 10));
export const rhoOf = (len) => clamp(0.19 + 0.042 * len, 0.2, 0.5);
/**
 * An open funnel's bell: ff on one side of its waist, a surface of revolution of constant curvature -1 whose waist has
 * the radius `a` (its cuff is 2 pi a long). Space holds it as far as sinh(rho) = 1 / a, where its lip lies flat: the
 * shorter the cuff, the thinner the waist and the longer the bell. { rings, len, wide }, in shares of the waist's
 * radius. `close`: the rings closer and closer towards the lip, where the bell turns fastest.
 */
export function bellOf(a, m = 20, close = false) {
  const top = Math.asinh(1 / a), rings = [], w = (t) => Math.sqrt(Math.max(0, 1 - (a * Math.sinh(t)) ** 2)), at = (i) => (close ? top * Math.sin((Math.PI * i) / (2 * m)) : (top * i) / m);
  let A = 0;
  for (let i = 0; i <= m; i++) {
    const rho = at(i);
    // (the way along the axis: the integral of w, by Simpson's rule over eight parts of each step)
    if (i) { const r0 = at(i - 1), h = (rho - r0) / 8; let s = w(r0) + w(rho); for (let j = 1; j < 8; j++) s += (j % 2 ? 4 : 2) * w(r0 + j * h); A += (s * h) / 3; }
    rings.push({ A: A / a, B: Math.cosh(rho), nA: -a * Math.sinh(rho), nB: w(rho) });
  }
  return { rings, len: A / a, wide: Math.cosh(top) };
}
/** The bell a ball's rim wears, whatever its size, and a tube's that has a body below it (f∗23). */
export const BELL_A = 0.62, BELL = bellOf(BELL_A);
/**
 * A surface that is all funnel and nothing else (ff, its two ends; f∗, the one half of it) is drawn as itself, at the
 * length of its own cuff. His note of Fri 11 Dec 2026, 22:59: "on the FF surface is kind of weird looking": it was a
 * spool, as wide as it is high and the same at every Length, seen edge on, its lips paled to the gray of something that
 * is cut off. It fills the same room at every length (TUBE_REACH, from its middle), and stands leaned towards the eye
 * at home (TUBE_LEAN: rim.js, tubePlace), so that one sees into its mouth.
 */
export const TUBE_REACH = 1.55;
const TUBE_LEAN = 20 * DEG;
const TUBE_ROOM = 0.22;                                                            // (round it, for its ends' names)
const cuffA = (len) => clamp(len / TAU, 0.04, 1.4);
/** A bell on a body that reaches `down` below its waist (of radius r): the height on its axis that is in the middle of the
 *  picture at home, where both its ends are seen as rings, and how far the figure reaches from there. */
function bellMid(bell, r, down) {
  const lip = r * bell.wide, top = r * bell.len, z = Math.min(top, (top - down) / 2 + ((lip - r) / 2) * Math.tan(TUBE_LEAN + HOME_EYE.el));
  return { z, reach: Math.max(Math.hypot(lip, top - z), Math.hypot(r, down + z)) };
}
/** A cone point's spike on a ball of radius R: its foot's angular radius and its height (the tip is the cone of angle 2 pi / order). */
export function spikeOf(order, R) {
  // Cusp (order === Infinity): open pseudosphere horn rather than a closed cone tip.
  // Cap world foot growth above R = 1.64 (matching neckOf/crossOf) so 18..48-cone balls keep clean sphere surface between spikes.
  const Rs = R <= 1.64 + 1e-9 ? R : 1.64 + 0.28 * (R - 1.64);
  if (order === Infinity) return { th0: (0.17 * Rs) / R, h: 1.02 * Rs, cusp: true };
  const slope = Math.sqrt(order * order - 1), hmax = 0.62 * Rs, r0 = Math.min(0.26 * Rs, (1.5 * hmax) / slope);
  return { th0: r0 / R, h: (r0 * slope) / 1.5 };
}
/** An open neck of radius rho on a ball of radius R, the cut standing open: where its rim and its foot are. */
function neckOf(rho, R) {
  const x = R <= 1.64 + 1e-9 ? Math.sqrt(R * R + Q2) : R + 0.146;
  const flare = R <= 1.04 + 1e-9 ? 0.3 * R : Math.max(0.16, 0.3 * 1.04 * (1.04 / R) * (1.04 / R));
  const rb = Math.min(0.93 * R, rho + flare), zb = Math.sqrt(R * R - rb * rb);
  return { x, zb, thB: Math.acos(zb / R), delta: x - zb };
}
/** A crosscap cap of waist radius rho on a ball of radius R: its hole foot and pinched dome proportions. */
export function crossOf(rho, R) {
  const flare = R <= 1.64 + 1e-9 ? 0.16 * R : Math.max(0.12, 0.16 * 1.64 * (1.64 / R) * (1.64 / R));
  const rc = Math.min(0.88 * R, rho + flare), zb = Math.sqrt(Math.max(0, R * R - rc * rc));
  const thC = Math.acos(clamp(zb / R, -1, 1));
  return { rc, zb, thC, H: 0.95 * rc, k: 0.56 * rc };
}
const isCrossEnd = (e, cuts) => e.kind === 'cross' || e.x !== undefined || e.cross !== undefined || (e.c !== undefined && cuts[e.c] && !!cuts[e.c].cross);
const footOf = (view, cuts, R, e) => {
  if (e.f !== undefined) return spikeOf((view.orders && view.orders[e.f]) || e.order || 2, R).th0;
  if (isCrossEnd(e, cuts)) {
    const rho = e.c !== undefined && cuts[e.c] ? cuts[e.c].rho : (e.rho || rhoOf(e.len ?? 2.4));
    return crossOf(rho, R).thC;
  }
  return neckOf(cuts[e.c] ? cuts[e.c].rho : 0.3, R).thB;
};

// ---------------------------------------------------------------------------------------------------------------
// vectors, and points of a ball

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  /** v turned about the unit axis k by the angle t */
  turn: (v, k, t) => { const c = Math.cos(t), s = Math.sin(t), kv = V.cross(k, v), kd = V.dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; },
};
export { V };
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const FRONT = [0, 1, 0], UP = [0, 0, 1], DOWN = [0, 0, -1], I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** The angle between two unit vectors (exact for near ones and for opposite ones alike). */
const ang = (a, b) => Math.atan2(len3(V.cross(a, b)), V.dot(a, b));
/** Some unit vector across a. */
const perp = (a) => V.norm(V.cross(a, Math.abs(a[1]) < 0.9 ? FRONT : [1, 0, 0]));
/** From a to b along the great circle, t in [0, 1]. */
function slerp(a, b, t) { const k = V.cross(a, b), l = len3(k), w = Math.atan2(l, V.dot(a, b)); if (w < 1e-12) return a; return V.norm(V.turn(a, l < 1e-9 ? perp(a) : V.scale(k, 1 / l), w * t)); }
/** v, a vector across a, carried to b by the shortest turn (it stays across). */
function carry(v, a, b) { const k = V.cross(a, b), l = len3(k), r = l < 1e-12 ? v : V.turn(v, V.scale(k, 1 / l), Math.atan2(l, V.dot(a, b))); return V.norm(V.sub(r, V.scale(b, V.dot(r, b)))); }
/** In a frame F = [x, y, z] (unit vectors): where the direction v stands, and what stands at w. */
const span = (F, v) => V.norm(V.add(V.add(V.scale(F[0], v[0]), V.scale(F[1], v[1])), V.scale(F[2], v[2])));
const into = (F, w) => [V.dot(w, F[0]), V.dot(w, F[1]), V.dot(w, F[2])];
/** The frame of the piece that hangs at the neck e of a piece whose frame is F: its z along the neck, its front e.fr turned by the roll. */
function childFrame(F, e, roll) { const zq = span(F, e.d), yq = V.turn(span(F, e.fr), zq, roll); return [V.cross(yq, zq), yq, zq]; }

/** The angles of a piece's ends on a ring, in their order; with a parent the first end is the neck to it, at the bottom. */
function ring(view, cuts, ends, R, hasParent) {
  const k = ends.length, out = new Array(k);
  if (k === 0) return out;
  if (k === 1) { out[0] = hasParent ? Math.PI : 0; return out; }
  if (k === 2) {
    if (hasParent) { out[0] = Math.PI; out[1] = 0; return out; }
    if (ends[0].s !== undefined && ends[1].s !== undefined && ends[0].c === ends[1].c) {
      out[0] = -55 * DEG; out[1] = 55 * DEG;
      return out;
    }
    out[0] = -60 * DEG; out[1] = 120 * DEG;
    return out;
  }
  if (k === 3) { for (let i = 0; i < 3; i++) out[i] = Math.PI + (i * TAU) / 3; return out; }
  const fp = ends.map((e) => footOf(view, cuts, R, e)), room = TAU - 2 * fp.reduce((s, x) => s + x, 0);
  const a0 = hasParent ? Math.PI : Math.PI - Math.PI / k;
  if (room < 0) { for (let i = 0; i < k; i++) out[i] = a0 + (i * TAU) / k; return out; }
  out[0] = a0;
  for (let i = 1; i < k; i++) out[i] = out[i - 1] + fp[i - 1] + fp[i] + room / k;
  return out;
}

/** Place every end's home direction & front on a ball piece (single ring for <=10 ends; staggered +-20 deg rings for >10). */
function placeHomes(view, cuts, p) {
  const k = p.ends.length, hasParent = p.parent !== null;
  if (k <= 10) {
    const a = ring(view, cuts, p.ends, p.R, hasParent);
    p.ends.forEach((e, i) => { e.h = isUp(p, e) ? DOWN : [Math.sin(a[i]), 0, Math.cos(a[i])]; e.d = e.h; e.hf = FRONT; e.fr = FRONT; });
    return;
  }
  const LAT = 20 * DEG, a0 = hasParent ? Math.PI : Math.PI - Math.PI / k;
  if (!hasParent && k >= 16 && p.ends.every((e) => e.f !== undefined)) {
    const LAT3 = 36 * DEG;
    p.ends.forEach((e, i) => {
      const lon = a0 + (i * TAU) / k;
      const mod = i % 3;
      const lat = mod === 0 ? LAT3 : mod === 1 ? 0 : -LAT3;
      const eq = [Math.sin(lon), 0, Math.cos(lon)];
      e.h = V.norm([Math.cos(lat) * eq[0], Math.sin(lat), Math.cos(lat) * eq[2]]);
      e.d = e.h;
      e.hf = carry(FRONT, eq, e.h);
      e.fr = e.hf;
    });
    return;
  }
  const nTop = Math.ceil(k / 2), nBot = Math.floor(k / 2);
  p.ends.forEach((e, i) => {
    if (isUp(p, e)) { e.h = DOWN; e.d = DOWN; e.hf = FRONT; e.fr = FRONT; return; }
    let lon, lat;
    if (hasParent || k % 2 === 0) {
      lon = a0 + (i * TAU) / k;
      lat = ((hasParent ? i % 2 === 1 : i % 2 === 0) ? 1 : -1) * LAT;
    } else if (i % 2 === 0) {
      lon = Math.PI + ((i / 2) * TAU) / nTop;
      lat = LAT;
    } else {
      lon = Math.PI + ((((i - 1) / 2) + 0.5) * TAU) / nBot;
      lat = -LAT;
    }
    const eq = [Math.sin(lon), 0, Math.cos(lon)];
    e.h = V.norm([Math.cos(lat) * eq[0], Math.sin(lat), Math.cos(lat) * eq[2]]);
    e.d = e.h;
    e.hf = carry(FRONT, eq, e.h);
    e.fr = e.hf;
  });
}

/**
 * Where ends stand, given their homes: each at its home, pushed off only as far as the others' feet need.
 * home: [unit vector], feet: [angular radius], mob: [how readily it gives way: 0 never (the neck to the parent),
 * less for a neck (all that hangs on it swings with it) than for a spike],
 * wall: { u, alpha, inside: [bool] } | null: a loop about to pinch; the ends marked inside keep within the circle
 * round u, the others out of it.
 */
function relax(home, feet, mob, wall = null) {
  const n = home.length, P = home.slice();
  const dx = new Float64Array(n), dy = new Float64Array(n), dz = new Float64Array(n);
  for (let it = 0; it < 180; it++) {
    let worst = 0;
    dx.fill(0); dy.fill(0); dz.fill(0);
    if (wall) for (let i = 0; i < n; i++) {
      if (!mob[i]) continue;
      const a = P[i], th = ang(a, wall.u), lim = wall.inside[i] ? Math.max(0, wall.alpha - feet[i] - CAP_IN) : Math.min(Math.PI, wall.alpha + feet[i] + CAP_OUT);
      if (wall.inside[i] ? th > lim + 1e-10 : th < lim - 1e-10) {
        const step = lim - th;
        const k = V.cross(wall.u, a), kl = len3(k);
        const ax = kl < 1e-9 ? perp(a) : V.scale(k, 1 / kl);
        const tw = V.cross(ax, a);
        dx[i] += tw[0] * step; dy[i] += tw[1] * step; dz[i] += tw[2] * step;
        worst = Math.max(worst, Math.abs(step));
      }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (!mob[i] && !mob[j]) continue;
      const a = P[i], b = P[j], lack = feet[i] + feet[j] + PAD - ang(a, b);
      if (lack <= 1e-10) continue;
      const si = mob[i] / (mob[i] + mob[j]);
      const k = V.cross(b, a), kl = len3(k);
      const ax = kl < 1e-9 ? perp(a) : V.scale(k, 1 / kl);
      const ta = V.cross(ax, a), tb = kl < 1e-9 ? V.scale(ta, -1) : V.cross(b, ax);
      if (si > 0) { const s = lack * si; dx[i] += ta[0] * s; dy[i] += ta[1] * s; dz[i] += ta[2] * s; }
      if (si < 1) { const s = lack * (1 - si); dx[j] += tb[0] * s; dy[j] += tb[1] * s; dz[j] += tb[2] * s; }
      worst = Math.max(worst, lack);
    }
    if (worst < 1e-9) break;
    for (let i = 0; i < n; i++) {
      if (!mob[i]) continue;
      const a = P[i], dot = dx[i] * a[0] + dy[i] * a[1] + dz[i] * a[2];
      const tx = dx[i] - dot * a[0], ty = dy[i] - dot * a[1], tz = dz[i] - dot * a[2];
      const mag = Math.hypot(tx, ty, tz);
      if (mag <= 1e-12) continue;
      const alpha = Math.min(0.45, 0.65 * mag), cs = Math.cos(alpha), sn = Math.sin(alpha) / mag;
      P[i] = V.norm([a[0] * cs + tx * sn, a[1] * cs + ty * sn, a[2] * cs + tz * sn]);
    }
  }
  return P;
}
/** How readily each end of a piece gives way. */
const mobOf = (p, ends = p.ends) => ends.map((e) => (isUp(p, e) ? 0 : e.c !== undefined ? 0.3 : 1));

// ---------------------------------------------------------------------------------------------------------------
const cutMap = (view) => Object.fromEntries((view && view.cuts ? view.cuts : []).map((c) => [c.id, c]));
const cloneSpec = (s) => (s ? { ...s, corners: Array.isArray(s.corners) ? s.corners.slice() : s.corners, halfFunnels: Array.isArray(s.halfFunnels) ? s.halfFunnels.map((x) => (x && typeof x === 'object' ? { ...x } : x)) : s.halfFunnels, interiorCones: Array.isArray(s.interiorCones) ? s.interiorCones.map((x) => (x && typeof x === 'object' ? { ...x } : x)) : s.interiorCones, arcs: Array.isArray(s.arcs) ? s.arcs.map((x) => (x && typeof x === 'object' ? { ...x } : x)) : s.arcs, cones: Array.isArray(s.cones) ? s.cones.map((x) => (x && typeof x === 'object' ? { ...x } : x)) : s.cones, boundary: Array.isArray(s.boundary) ? s.boundary.map((x) => ({ ...x })) : s.boundary } : null);
/** (vectors are never changed in place, so a copy of a layout may share them) */
const cloneLayout = (L) => ({ root: L.root, next: L.next, pieces: Object.fromEntries(Object.entries(L.pieces).map(([id, p]) => [id, { ...p, ends: p.ends.map((e) => ({ ...e })), ...(p.spec ? { spec: cloneSpec(p.spec) } : {}) }])), cuts: Object.fromEntries(Object.entries(L.cuts).map(([id, c]) => [id, { ...c, lens: c.lens ? { ...c.lens } : null }])) });
const isUp = (p, e) => p.parent !== null && e.c === p.parent;

/** Stand a piece's ends: at their homes, as far as their feet allow. */
function stand(L, view, p) {
  if (!p.ends.length) return;
  const P = relax(p.ends.map((e) => e.h), p.ends.map((e) => footOf(view, L.cuts, p.R, e)), mobOf(p));
  p.ends.forEach((e, i) => { e.fr = carry(e.hf, e.h, P[i]); e.d = P[i]; });
}
/** Extract a normalized plate/tube spec from a model piece descriptor (accepts flat fields or nested piece.plate / piece.tube). */
function specOfPiece(mp) {
  if (!mp || (mp.shape !== 'plate' && mp.shape !== 'tube')) return null;
  const src = mp.shape === 'plate' ? (mp.plate && typeof mp.plate === 'object' ? { ...mp, ...mp.plate } : mp) : (mp.tube && typeof mp.tube === 'object' ? { ...mp, ...mp.tube } : mp);
  return cloneSpec(src);
}
const isFlag = (v) => v !== undefined && v !== false;
const newCutRec = (id, len, extra) => ({ id, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(len), len, sep: 1, lens: null, ...extra });
/** Register special non-tree cuts (waist, cross-cap, mirror, crown). Returns true if handled. */
function classifySpecialCut(cuts, e, mc) {
  if (e.s !== undefined) { cuts[e.c] = cuts[e.c] || newCutRec(e.c, mc ? mc.len : 2, { waist: true }); return true; }
  if (e.kind === 'cross' || (mc && isFlag(mc.cross))) {
    const cl = mc && Number.isFinite(mc.len) ? mc.len : (Number.isFinite(e.len) ? e.len : 2.4);
    cuts[e.c] = newCutRec(e.c, cl, { cross: true });
    return true;
  }
  if (mc && mc.mir !== undefined) { cuts[e.c] = newCutRec(e.c, mc.len, { mirror: true, flare: !!mc.open }); return true; }
  if (mc && mc.crown !== undefined) { cuts[e.c] = newCutRec(e.c, mc.len, { crown: mc.corners.slice() }); return true; }
  return false;
}
function mapPieceCones(endCones, explicitCones, orders, prefix) {
  if (!Array.isArray(explicitCones)) {
    return endCones.map((e) => ({ f: e.f, key: e.key, order: orders[e.f] !== undefined ? orders[e.f] : (e.order || 2) }));
  }
  return explicitCones.map((x, i) => {
    const fDef = endCones[i] ? endCones[i].f : (orders[i] !== undefined ? i : undefined);
    if (typeof x === 'number') return { order: x, f: fDef, key: fDef !== undefined ? 'f' + fDef : prefix + i };
    const f = x.f !== undefined ? x.f : fDef;
    return { ...x, f, order: x.order ?? (f !== undefined && orders[f] !== undefined ? orders[f] : 2), key: x.key || (f !== undefined ? 'f' + f : prefix + i) };
  });
}
/** Everything as it is at rest: every piece's size, every neck's width, every cut open and turned by its twist. */
function settle(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) {
    const m = cm[c.id];
    if (m) { c.rho = rhoOf(m.len); c.len = m.len; c.roll = (c.base || 0) - TAU * (m.tw || 0); }
    c.sep = 1; c.lens = null;
  }
  const vps = (view && view.pieces) || [];
  for (const p of Object.values(L.pieces)) {
    const mp = vps[p.mi !== undefined ? p.mi : 0];
    if (p.shape === 'plate' || p.shape === 'tube') {
      if (mp && mp.shape === p.shape) p.spec = specOfPiece(mp);
      p.R = 1.15;
      continue;
    }
    const mpEnds = mp && mp.ends ? mp.ends : [];
    for (const e of p.ends) {
      const me = mpEnds.find((x) => keyOf(x) === e.key);
      if (me && Number.isFinite(me.len)) e.len = me.len;
      if (isCrossEnd(e, L.cuts)) {
        if (e.c === undefined) e.rho = rhoOf(e.len ?? 2.4);
        else if (L.cuts[e.c] && !cm[e.c] && Number.isFinite(e.len)) { L.cuts[e.c].len = e.len; L.cuts[e.c].rho = rhoOf(e.len); }
      }
    }
    p.R = bodyR(p.ends.length); stand(L, view, p);
  }
  return L;
}
/** After a Cut or a Join the twists may read differently (the same surface, other coordinates): no piece turns for that. */
function rebase(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) { const m = cm[c.id]; if (m) c.base = c.roll + TAU * (m.tw || 0); }
  return L;
}

export function build(view) {
  const L = { root: 0, next: 0, pieces: {}, cuts: {} };
  if (!view || !view.pieces || !view.pieces.length) return L;
  const cm = cutMap(view);
  // the root: the piece with the most ends (the first of them)
  let r = 0;
  view.pieces.forEach((p, i) => { if ((p.ends ? p.ends.length : 0) > (view.pieces[r].ends ? view.pieces[r].ends.length : 0)) r = i; });
  const idOf = new Map(), todo = [[r, null]];
  while (todo.length) {
    const [mi, parentCut] = todo.shift(), id = L.next++;
    idOf.set(mi, id);
    const mp = view.pieces[mi], shape = mp.shape || 'ball';
    let ends = (mp.ends || []).map((e) => ({ key: keyOf(e), ...e }));
    if (parentCut !== null) { const i0 = ends.findIndex((e) => e.c === parentCut); if (i0 >= 0) ends = ends.slice(i0).concat(ends.slice(0, i0)); }
    const spec = specOfPiece(mp);
    L.pieces[id] = { id, parent: parentCut, ends, R: shape === 'ball' ? bodyR(ends.length) : 1.15, mi, ...(shape !== 'ball' ? { shape, spec } : {}) };
    if (parentCut !== null) L.cuts[parentCut].b = id;
    if (shape !== 'ball') continue;
    for (const e of ends) {
      if (e.c === undefined) { if (isCrossEnd(e, L.cuts)) e.rho = rhoOf(e.len ?? 2.4); continue; }
      if (e.c === parentCut) continue;
      if (classifySpecialCut(L.cuts, e, cm[e.c])) continue;
      const other = view.pieces.findIndex((q, j) => j !== mi && (q.ends || []).some((x) => x.c === e.c));
      if (other < 0) continue;
      L.cuts[e.c] = newCutRec(e.c, cm[e.c] ? cm[e.c].len : 2.6, { a: id });
      todo.push([other, e.c]);
    }
  }
  // also register non-ball cuts (arcs, half-funnels, tube length sliders) so mix/retarget track them
  for (const mc of view.cuts || []) {
    if (L.cuts[mc.id]) continue;
    if (isFlag(mc.arc) || isFlag(mc.halfFunnel) || Object.values(L.pieces).some((p) => p.shape === 'plate' || p.shape === 'tube')) {
      L.cuts[mc.id] = { id: mc.id, ...(isFlag(mc.arc) ? { arc: true } : {}), ...(isFlag(mc.halfFunnel) ? { halfFunnel: true } : {}), aux: true, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(mc.len ?? 2.4), len: mc.len ?? 2.4, sep: 1, lens: null };
    }
  }
  L.root = idOf.get(r);
  // every ball piece's ends on its ring (or staggered rings when > 10)
  for (const p of Object.values(L.pieces)) if (!p.shape || p.shape === 'ball') placeHomes(view, L.cuts, p);
  return settle(L, view);
}

/** The same pieces, with the model's current lengths and twists. */
export function retarget(L0, view) { return settle(cloneLayout(L0), view); }

/** Between two layouts of the same tree (every end along its great circle, every roll the short way round). */
export function mix(A, B, t) {
  const L = cloneLayout(B);
  for (const id of Object.keys(L.pieces)) {
    const pa = A.pieces[id], p = L.pieces[id];
    if (!pa) continue;
    p.R = lerp(pa.R, p.R, t);
    if (p.shape === 'plate' || p.shape === 'tube') {
      if (pa.spec && p.spec) {
        if (Number.isFinite(pa.spec.aspect) && Number.isFinite(p.spec.aspect)) p.spec.aspect = lerp(pa.spec.aspect, p.spec.aspect, t);
        if (Number.isFinite(pa.spec.len) && Number.isFinite(p.spec.len)) p.spec.len = lerp(pa.spec.len, p.spec.len, t);
      }
      continue;
    }
    for (const e of p.ends) {
      const ea = pa.ends.find((x) => x.key === e.key);
      if (!ea) continue;
      const d = slerp(ea.d, e.d, t), f0 = carry(ea.fr, ea.d, d), f1 = carry(e.fr, e.d, d);
      e.fr = V.turn(f0, d, Math.atan2(V.dot(V.cross(f0, f1), d), V.dot(f0, f1)) * t); e.d = d;
    }
  }
  for (const id of Object.keys(L.cuts)) {
    const ca = A.cuts[id], cb = B.cuts[id], c = L.cuts[id];
    if (!ca) continue;
    c.roll = ca.roll + wrapPi(cb.roll - ca.roll) * t; c.rho = lerp(ca.rho, cb.rho, t); c.sep = lerp(ca.sep, cb.sep, t);
    if (Number.isFinite(ca.len) && Number.isFinite(cb.len)) c.len = lerp(ca.len, cb.len, t);
    c.lens = cb.lens || ca.lens;
  }
  return L;
}

// Compact base-36 layout encoding (tree, end order, homes/fronts, cut bases); settle() derives the rest.
const B36 = 46656;                                                        // three digits in base 36
const b36 = (q) => (((Math.round(q) % B36) + B36) % B36).toString(36).padStart(3, '0');
/** A unit vector in six characters: its angle from z (both poles exact) and its angle round z. */
const packDir = (v) => Math.min(B36 - 1, Math.max(0, Math.round((Math.acos(clamp(v[2], -1, 1)) / Math.PI) * (B36 - 1)))).toString(36).padStart(3, '0') + b36(((Math.atan2(v[1], v[0]) + Math.PI) / TAU) * B36);
function unpackDir(t) {
  const a = parseInt(t.slice(0, 3), 36), b = parseInt(t.slice(3, 6), 36);
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('figure: not a direction');
  const th = (a / (B36 - 1)) * Math.PI, ph = (b / B36) * TAU - Math.PI;
  return [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
}
/** A front in three characters: the angle of f about h, counted from a direction that h alone gives (h as it is read back). */
function packFront(hText, f) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1); return b36((Math.atan2(V.dot(f, e2), V.dot(f, e1)) / TAU) * B36); }
function unpackFront(hText, t) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1), q = parseInt(t, 36); if (!Number.isFinite(q)) throw new Error('figure: not a front'); const a = (q / B36) * TAU; return V.norm(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a)))); }
/** An end's place in nine characters (home, then front), and back. */
const packEnd = (e) => { const h = packDir(e.h); return h + packFront(h, e.hf); };
const PLACE = 9;
/**
 * A layout at rest, as text: its pieces from the root outward, each "ends-neck-places" (the ends by the names
 * `name` gives them, in their order; which of them is the neck to the parent piece, x for the root; nine
 * characters an end: home, then front), parted by dots; then _ and each cut's name with its base.
 */
export function layoutToken(L, name) {
  if (!L || !L.pieces[L.root]) return '';
  for (const p of Object.values(L.pieces)) if ((p.shape && p.shape !== 'ball') || !p.ends.length) return '';
  const order = [];
  const go = (id) => { order.push(id); for (const e of L.pieces[id].ends) { const c = e.c === undefined ? null : L.cuts[e.c]; if (c && c.a === id && L.pieces[c.b]) go(c.b); } };
  go(L.root);
  const pieces = order.map((id) => { const p = L.pieces[id], up = p.ends.findIndex((e) => isUp(p, e)); return p.ends.map(name).join('') + '-' + (up < 0 ? 'x' : String(up)) + '-' + p.ends.map(packEnd).join(''); });
  const cuts = Object.values(L.cuts).filter((c) => !c.aux).map((c) => [name(c.waist ? { c: c.id, s: 0 } : { c: c.id }), c]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([ch, c]) => ch + b36(((c.base || 0) / TAU) * B36)).join('');
  return pieces.join('.') + '_' + cuts;
}
/** The layout a layoutToken describes, for this view; null if it is not one of this view's (then build() it). */
export function layoutFrom(view, token, endOf) {
  try {
    const [body, bases = ''] = String(token || '').split('_'), groups = body.split('.'), cm = cutMap(view);
    if (!body || groups.length !== view.pieces.length) return null;
    if (view.pieces.some((p) => (p.shape && p.shape !== 'ball') || !(p.ends && p.ends.length))) return null;
    const L = { root: 0, next: 0, pieces: {}, cuts: {} }, used = new Set();
    for (const g of groups) {
      const [names, up, data] = g.split('-');
      if (!names || data === undefined || data.length !== PLACE * names.length) return null;
      const ends = [...names].map((ch, i) => {
        const e = endOf(ch);
        if (!e) throw new Error('figure: no such end');
        const at = data.slice(PLACE * i, PLACE * i + 6);
        return { key: keyOf(e), ...e, h: unpackDir(at), hf: unpackFront(at, data.slice(PLACE * i + 6, PLACE * i + PLACE)) };
      });
      // one of the model's pieces, each once
      const keys = ends.map((e) => e.key).sort().join(), mi = view.pieces.findIndex((q, i) => !used.has(i) && (q.ends || []).map(keyOf).sort().join() === keys);
      if (mi < 0) return null;
      used.add(mi);
      const id = L.next++, neck = up === 'x' ? null : ends[Number(up)];
      if (up !== 'x' && (!neck || neck.c === undefined || neck.s !== undefined)) return null;
      if ((up === 'x') !== (id === 0)) return null;
      L.pieces[id] = { id, parent: neck ? neck.c : null, ends, R: bodyR(ends.length) };
    }
    for (const p of Object.values(L.pieces)) for (const e of p.ends) {
      if (e.c === undefined) continue;
      const mc = cm[e.c];
      if (!mc) return null;
      if (classifySpecialCut(L.cuts, e, mc)) continue;
      const c = L.cuts[e.c] = L.cuts[e.c] || newCutRec(e.c, mc.len);
      if (p.parent === e.c) c.b = p.id; else c.a = p.id;
    }
    // every other cut has a piece on either side, and every piece hangs from the root
    for (const c of Object.values(L.cuts)) if (!c.waist && !c.mirror && !c.crown && !c.cross && !c.aux && (c.a < 0 || c.b < 0 || L.pieces[c.b].parent !== c.id)) return null;
    for (let i = 0; i + 4 <= bases.length; i += 4) { const e = endOf(bases[i]), q = parseInt(bases.slice(i + 1, i + 4), 36); if (e && e.c !== undefined && L.cuts[e.c] && Number.isFinite(q)) L.cuts[e.c].base = (q / B36) * TAU; }
    settle(L, view);
    if (Object.keys(frames(L)).length !== groups.length) return null;
    return L;
  } catch { return null; }
}

/** Every piece's own frame in space, by id. */
function frames(L) {
  const out = {};
  const go = (id, F) => { out[id] = F; for (const e of L.pieces[id].ends) { const cc = e.c === undefined ? null : L.cuts[e.c]; if (cc && cc.a === id && L.pieces[cc.b]) go(cc.b, childFrame(F, e, cc.roll)); } };
  if (L.pieces[L.root]) go(L.root, I3);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// where a ball is pinched

/**
 * How much a loop asks of the ends: the circle round u, as wide as suits it best. The ends marked inside must stand
 * within it and the others out of it, each by its foot and a little more; what they would have to move, squared and
 * weighted (a neck swings all that hangs on it: it counts for more; the neck to the parent cannot move at all).
 */
function scorer(dirs, feet, inside, pinned, neck, toward) {
  const n = dirs.length, w = dirs.map((_, i) => (pinned[i] ? 4000 : neck[i] ? 2.5 : 1)), ins = [], outs = [], th = new Array(n);
  for (let i = 0; i < n; i++) (inside[i] ? ins : outs).push(i);
  // the room the ends inside need between them
  const need = ins.length === 2 ? feet[ins[0]] + feet[ins[1]] + PAD / 2 + CAP_IN : ins.length === 1 ? feet[ins[0]] + CAP_IN : 0;
  let cen = [0, 0, 0];
  for (const i of ins) cen = V.add(cen, dirs[i]);
  const cl = len3(cen);
  const cost = (a) => {
    let s = need > a ? 30 * (need - a) * (need - a) : 0;
    for (const i of ins) { const x = th[i] + feet[i] + CAP_IN - a; if (x > 0) s += w[i] * x * x; }
    for (const o of outs) { const x = a + feet[o] + CAP_OUT - th[o]; if (x > 0) s += w[o] * x * x; }
    return s;
  };
  return (u) => {
    for (let i = 0; i < n; i++) th[i] = ang(dirs[i], u);
    // the narrowest circle that holds what is inside, the widest that keeps clear of what is outside
    let lo = Math.max(need, 0.15), hi = ALPHA_MAX;
    for (const i of ins) lo = Math.max(lo, th[i] + feet[i] + CAP_IN);
    for (const o of outs) hi = Math.min(hi, th[o] - feet[o] - CAP_OUT);
    let alpha = lo, s = 0;
    if (lo > hi) {
      // none fits as the ends stand: the width that asks least (the cost is convex in it)
      lo = 0.15; hi = ALPHA_MAX;
      for (let k = 0; k < 28; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (cost(m1) <= cost(m2)) hi = m2; else lo = m1; }
      alpha = (lo + hi) / 2; s = cost(alpha);
    }
    // of loops that ask the same: the narrower, the one nearer the middle of what it holds, the one that faces the eye
    s += 0.004 * alpha * alpha;
    if (cl > 0.3) s += 0.01 * (1 - V.dot(u, cen) / cl);
    if (toward) s -= 0.004 * V.dot(u, toward);
    return { s, alpha, u };
  };
}
/** The loop that asks least: a look all over the ball, then closer round the best few. */
function bestCap(dirs, feet, inside, pinned, neck, toward) {
  const score = scorer(dirs, feet, inside, pinned, neck, toward), seeds = [[0, 1, 0], [0, -1, 0]];
  const N = 320, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y); seeds.push([r * Math.cos(ga * i), y, r * Math.sin(ga * i)]); }
  let cen = [0, 0, 0];
  dirs.forEach((d, i) => { if (inside[i]) { cen = V.add(cen, d); seeds.push(d); } });
  if (len3(cen) > 1e-6) seeds.push(V.norm(cen));
  if (toward) seeds.push(toward);
  let best = null;
  for (let c of seeds.map(score).sort((p, q) => p.s - q.s).slice(0, 5)) {
    for (let step = 0.12; step > 2e-4; step *= 0.5) {
      for (let again = true; again;) {
        again = false;
        const e1 = perp(c.u), e2 = V.cross(c.u, e1);
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, t = score(V.norm(V.add(c.u, V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.tan(step)))));
          if (t.s < c.s - 1e-12) { c = t; again = true; }
        }
      }
    }
    if (!best || c.s < best.s) best = c;
  }
  return best;
}

/**
 * Where the piece X is pinched to part its ends kx and ky from the others (toward: a direction in X's own frame that
 * breaks a tie, or null).  -> { u, alpha, inside: [bool per end], dirs: [where each end stands when it is pinched], still }
 */
function capPlan(view, cuts, X, kx, ky, toward) {
  const ends = X.ends, n = ends.length, dirs = ends.map((e) => e.d), feet = ends.map((e) => footOf(view, cuts, X.R, e));
  const pinned = ends.map((e) => isUp(X, e)), neck = ends.map((e) => e.c !== undefined), pair = ends.map((e) => e.key === kx || e.key === ky);
  // 1. as they stand: the smallest circle round the two (or, of four ends, round the other two)
  const two = (inside) => {
    const i = inside.indexOf(true), j = inside.lastIndexOf(true), th = ang(dirs[i], dirs[j]);
    if (th > 3) return null;
    const t = clamp((th + feet[j] - feet[i]) / 2, 0, th), alpha = Math.max(t + feet[i], th - t + feet[j]) + CAP_IN;
    if (alpha > ALPHA_MAX) return null;
    const u = slerp(dirs[i], dirs[j], th > 1e-9 ? t / th : 0);
    return ends.every((_, q) => inside[q] || ang(dirs[q], u) >= alpha + feet[q] + CAP_OUT - 1e-9) ? { u, alpha, inside } : null;
  };
  const hit = two(pair) || (n === 4 ? two(pair.map((b) => !b)) : null);
  if (hit) return { ...hit, dirs, still: true };
  // 2. else the circle that asks the ends to move least, with the two inside it or outside it
  let best = null;
  for (const inside of [pair, pair.map((b) => !b)]) {
    const c = bestCap(dirs, feet, inside, pinned, neck, toward);
    if (!best || c.s < best.s - 1e-9) best = { ...c, inside };
  }
  const P = relax(dirs, feet, mobOf(X), { u: best.u, alpha: best.alpha, inside: best.inside });
  const still = Math.max(...P.map((p, i) => ang(p, dirs[i]))) < 0.2 * DEG;
  return { u: best.u, alpha: best.alpha, inside: best.inside, dirs: still ? dirs : P, still };
}

/**
 * Where Cut would pinch the figure for the ends x and y (keys), in space: the loop is the circle round u at the angle
 * alpha from it, on the ball of `piece`; still: nothing has to move first. toward: the direction of the eye, or null.
 */
export function capOf(L, view, x, y, toward = null) {
  const X = Object.values(L.pieces).find((p) => (!p.shape || p.shape === 'ball') && p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X || X.ends.length < 4) return null;
  const F = frames(L)[X.id];
  if (!F) return null;
  const cap = capPlan(view, L.cuts, X, x, y, toward ? V.norm(into(F, toward)) : null);
  return { piece: X.id, still: cap.still, u: span(F, cap.u), alpha: cap.alpha };
}

// ---------------------------------------------------------------------------------------------------------------
// a cut

/**
 * Where a new neck comes to rest so that the eye sees both of its pieces: null (where it is), or swung aside by as
 * little as does it, at most 40 degrees. It is seen well when the neck lies at least 45 degrees off the line of
 * sight and no cone point of either piece stands behind the other piece's ball. keep: the piece that stays (the
 * neck is its end), far: the one that hangs on it; eye: a unit vector in keep's own frame.
 */
function aside(view, L, keep, far, neck, eye) {
  const Rk = bodyR(keep.ends.length), Rf = bodyR(far.ends.length), rho = L.cuts[neck.c].rho;
  const D = neckOf(rho, Rk).x + neckOf(rho, Rf).x, nf = neckOf(rho, Rk).thB;
  const others = keep.ends.filter((e) => e !== neck).map((e) => ({ d: e.d, foot: footOf(view, L.cuts, Rk, e), mid: e.f !== undefined ? Rk + 0.5 * spikeOf(view.orders[e.f], Rk).h : 0 }));
  const mine = far.ends.filter((e) => e.f !== undefined).map((e) => ({ d: e.d, mid: Rf + 0.5 * spikeOf(view.orders[e.f], Rf).h }));
  // how far the point T is from being hidden by the ball of radius r round B (the eye is near: what is in front
  // looks larger, so the ball is taken a fifth wider than it is)
  const clear = (T, B, r) => { const v = V.sub(B, T), along = V.dot(v, eye); return along > 0 ? len3(V.sub(v, V.scale(eye, along))) - 1.2 * r : Infinity; };
  const look = (n) => {
    for (const o of others) if (ang(n, o.d) - nf - o.foot < PAD + 5 * DEG) return null;
    const C = V.scale(n, D), Ff = childFrame(I3, { d: n, fr: carry(neck.fr, neck.d, n) }, 0);
    let seen = Infinity;
    for (const o of others) if (o.mid) seen = Math.min(seen, clear(V.scale(o.d, o.mid), C, Rf));
    for (const q of mine) seen = Math.min(seen, clear(V.add(C, V.scale(span(Ff, q.d), q.mid)), [0, 0, 0], Rk));
    return { seen, ok: seen > 0.2 && Math.abs(V.dot(n, eye)) < Math.SQRT1_2 };
  };
  const here = look(neck.d);
  if (!here || here.ok) return null;
  let best = { ...here, n: null };
  const e1 = perp(neck.d), e2 = V.cross(neck.d, e1);
  for (let sw = 4; sw <= 40 && !best.ok; sw += 4) for (let k = 0; k < 24; k++) {
    const a = (k * TAU) / 24, n = V.norm(V.add(V.scale(neck.d, Math.cos(sw * DEG)), V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.sin(sw * DEG)))), t = look(n);
    // the first swing that does it, towards where the most is seen; if none does, the one that shows the most
    if (t && (t.ok ? !best.ok || t.seen > best.seen : !best.ok && Math.min(t.seen, 0.2) - Math.abs(V.dot(n, eye)) > Math.min(best.seen, 0.2) - Math.abs(V.dot(best.n || neck.d, eye)))) best = { ...t, n };
  }
  return best.n;
}

/**
 * The phases of a cut that carves the ends x and y (keys) off the piece that has both, along the new cut `id`.
 * view is the model AFTER the cut; toward: the direction of the eye (a tie between two loops goes to the one that
 * faces it). Each phase: { from, to, seconds } (layouts of one tree); the last `to` is at rest.
 */
export function planCut(L0, view, { x, y, id, toward = null }) {
  const A = cloneLayout(L0), X = Object.values(A.pieces).find((p) => p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X) return [{ from: L0, to: build(view), seconds: 0 }];
  const m = cutMap(view)[id], rho = rhoOf(m ? m.len : 2.6), F = frames(A)[X.id] || I3;
  const eye = V.norm(into(F, toward || FRONT)), cap = capPlan(view, A.cuts, X, x, y, eye);
  // 1. the ends that have to make room for the loop lean out of its way
  const G = cloneLayout(A), Xg = G.pieces[X.id];
  Xg.ends.forEach((e, i) => { e.fr = carry(e.fr, e.d, cap.dirs[i]); e.d = cap.dirs[i]; });
  const far = Math.max(...X.ends.map((e, i) => ang(e.d, cap.dirs[i])));
  // 2. the same picture with the piece already in two: what is inside the loop and what is outside, one ball still.
  // The side that has the neck to the parent keeps the piece's place and its frame; the other hangs on it.
  const S0 = cloneLayout(G), Xs = S0.pieces[X.id], RX = Xs.R;
  const capEnds = Xs.ends.filter((_, i) => cap.inside[i]), restEnds = Xs.ends.filter((_, i) => !cap.inside[i]);
  const keepCap = capEnds.some((e) => isUp(X, e)), stay = keepCap ? capEnds : restEnds, go = keepCap ? restEnds : capEnds;
  const nk = keepCap ? V.scale(cap.u, -1) : cap.u;                 // where the new neck stands on the side that stays
  let fr = V.sub(FRONT, V.scale(nk, V.dot(FRONT, nk)));
  if (len3(fr) < 0.35) fr = V.sub(UP, V.scale(nk, V.dot(UP, nk)));
  fr = V.norm(fr);
  const neck = { key: 'c' + id, c: id, d: nk, h: nk, fr, hf: fr }, Fc = childFrame(I3, neck, 0), childId = S0.next++;
  // (where an end stands now is its home from here on)
  S0.pieces[X.id] = { id: X.id, parent: X.parent, R: RX, ends: stay.map((e) => ({ ...e, h: e.d, hf: e.fr })).concat([neck]) };
  S0.pieces[childId] = { id: childId, parent: id, R: RX, ends: [{ key: 'c' + id, c: id, d: DOWN, h: DOWN, fr: FRONT, hf: FRONT }].concat(go.map((e) => { const d = V.norm(into(Fc, e.d)), f = carry(V.norm(into(Fc, e.fr)), d, d); return { ...e, d, h: d, fr: f, hf: f }; })) };
  S0.cuts[id] = { id, a: X.id, b: childId, roll: 0, base: 0, rho, sep: 0, lens: { RX, alpha: cap.alpha, cap: keepCap ? X.id : childId } };
  for (const c of Object.values(S0.cuts)) if (c.id !== id && c.a === X.id && go.some((e) => e.c === c.id)) c.a = childId;
  // 3. at rest: the two apart, each of its own size. No piece turns: the twists are counted from here. When ends had
  // to lean, the loop may face the eye, and the far piece would come to rest in front of the other (or behind it):
  // then its neck swings aside as it comes off, just far enough that neither hides a cone point of the other.
  if (!cap.still) { const to = aside(view, S0, S0.pieces[X.id], S0.pieces[childId], neck, eye); if (to) { neck.hf = carry(neck.fr, neck.d, to); neck.h = to; } }
  rebase(S0, view);
  const S1 = settle(cloneLayout(S0), view);
  S1.cuts[id].lens = S0.cuts[id].lens;
  const phases = [];
  if (!cap.still) phases.push({ from: A, to: G, seconds: clamp(0.25 + 0.5 * far, 0.3, 0.7) });
  phases.push({ from: S0, to: S1, seconds: 1.15, ease: 'split' });
  return phases;
}

/**
 * The phases of joining the two pieces at the cut `id`: the two balls run together into one, every end keeping its
 * place (an end leans only if it would stand across the loop the two meet at).
 */
export function planJoin(L0, view, id) {
  const A = cloneLayout(L0), c = A.cuts[id], P = c && A.pieces[c.a], Q = c && A.pieces[c.b];
  if (!P || !Q) return [{ from: L0, to: build(view), seconds: 0 }];
  const neck = P.ends.find((e) => e.c === id), Fq = childFrame(I3, neck, c.roll);
  // every end as it stands on the one ball, in the near piece's frame
  const all = P.ends.filter((e) => e.c !== id).map((e) => ({ e, q: false, d: e.d, fr: e.fr })).concat(Q.ends.filter((e) => e.c !== id).map((e) => ({ e, q: true, d: span(Fq, e.d), fr: span(Fq, e.fr) })));
  const RX = bodyR(all.length), feet = all.map((o) => footOf(view, A.cuts, RX, o.e)), pinned = all.map((o) => !o.q && isUp(P, o.e)), necks = all.map((o) => o.e.c !== undefined), dirs = all.map((o) => o.d);
  // the loop they meet at: round the neck with the far piece's ends inside it, or round its opposite with the near piece's
  let best = null;
  for (const far of [true, false]) {
    const inside = all.map((o) => o.q === far), s = scorer(dirs, feet, inside, pinned, necks, null)(far ? neck.d : V.scale(neck.d, -1));
    if (!best || s.s < best.s - 1e-9) best = { ...s, inside, far };
  }
  const to = relax(dirs, feet, all.map((o) => (o.q ? mobOf(Q, [o.e])[0] : mobOf(P, [o.e])[0])), { u: best.u, alpha: best.alpha, inside: best.inside });
  all.forEach((o, i) => { if (ang(to[i], o.d) < 1e-9) to[i] = o.d; o.to = to[i]; o.tf = carry(o.fr, o.d, to[i]); });
  // S1: still two pieces, drawn as one ball
  const S1 = cloneLayout(A), P1 = S1.pieces[c.a], Q1 = S1.pieces[c.b];
  for (const o of all) {
    const e = (o.q ? Q1 : P1).ends.find((t) => t.key === o.e.key);
    if (o.to === o.d) continue;
    e.d = o.q ? V.norm(into(Fq, o.to)) : o.to; e.fr = o.q ? carry(V.norm(into(Fq, o.tf)), e.d, e.d) : o.tf;
  }
  S1.cuts[id] = { ...S1.cuts[id], sep: 0, lens: { RX, alpha: best.alpha, cap: best.far ? Q.id : P.id } };
  P1.R = RX; Q1.R = RX;
  // M0: the same picture as one piece
  const M0 = cloneLayout(S1);
  M0.pieces[c.a] = { id: P.id, parent: P.parent, R: RX, ends: all.map((o) => ({ ...o.e, d: o.to, h: o.to, fr: o.tf, hf: o.tf })) };
  delete M0.pieces[c.b]; delete M0.cuts[id];
  for (const cc of Object.values(M0.cuts)) if (cc.a === c.b) cc.a = c.a;
  rebase(M0, view);
  const M1 = settle(cloneLayout(M0), view);
  const moved = M1.pieces[c.a].ends.some((e, i) => ang(e.d, M0.pieces[c.a].ends[i].d) > 0.2 * DEG);
  const A1 = cloneLayout(A);
  A1.cuts[id].lens = S1.cuts[id].lens;
  return [{ from: A1, to: S1, seconds: 1.0, ease: 'join' }, { from: M0, to: M1, seconds: moved ? 0.4 : 0 }];
}

// ---------------------------------------------------------------------------------------------------------------
// where everything is

/** How two balls that started as one stand while they pinch apart (s from 0, one ball, to 1, two with the cut open). */
export function lensAt(s, { RX, alpha }, Rcap, Roth, rhoC) {
  const c0 = RX * Math.cos(alpha), yf = Math.sqrt(Rcap * Rcap + Q2), s0 = c0 / (c0 + yf);
  const ycap = -c0 + (c0 + yf) * s;
  const Rd = Math.min(Rcap, RX * Math.sin(alpha)) * 0.98;
  const rc = s <= s0 ? lerp(RX, Rd, smooth(s / s0)) : lerp(Rd, Rcap, smooth((s - s0) / (1 - s0)));
  const q = rc * rc - ycap * ycap, ro = lerp(RX, Roth, smooth(s));
  const xoth = Math.sqrt(Math.max(0, ro * ro - q));
  const b = smooth(s / 0.4);
  return { rc, ro, ycap, xoth, q, rim: Math.sqrt(Math.max(q, 0) + b * b * rhoC * rhoC), gap: GAP * smooth(clamp(-q / Q2, 0, 1)), b };
}

// Reusable scratch for the 7 control points (P0, P1, Q1, M, R1, P2, P3) of a C2 two-cubic handle arch.
const _arch = new Float64Array(21);

/**
 * Fill `_arch` with the two C2-joined cubic Bezier halves (P0, P1, Q1, M) and (M, R1, P2, P3) for a handle arch from
 * port (p0, ad) to port (p3, bd). Joining with Q1 = M - (P2 - P1)/4 and R1 = M + (P2 - P1)/4 guarantees exact C0, C1
 * and C2 continuity across M in 3D and keeps curvature well below 1/rho (no inner-wall crease or boxy elbows on wide
 * 90–120 deg port pairs such as oo, o, o×, of). Preserves the y=0 plane whenever both ports lie in it (unfold-lead.js).
 */
function fillTubeArch(p0x, p0y, p0z, adx, ady, adz, p3x, p3y, p3z, bdx, bdy, bdz) {
  const dx = p3x - p0x, dy = p3y - p0y, dz = p3z - p0z;
  const chord = Math.hypot(dx, dy, dz);
  const invC = chord > 1e-9 ? 1 / chord : 1;
  const ux = dx * invC, uy = dy * invC, uz = dz * invC;

  // Outward splay along the chord: +1 facing directly apart, 0 parallel, -1 facing each other.
  const sinA = clamp(0.5 * (-(adx * ux + ady * uy + adz * uz) + (bdx * ux + bdy * uy + bdz * uz)), -1, 1);
  const bulge = Math.max(0, sinA);

  // Arch lift direction perpendicular to the chord.
  // Scaling by 1 / hypot(sl, 0.48) instead of normalizing sx/sl makes the lift vector C-infinity smooth through
  // sl = 0 when two ports on separate balls rotate past opposition during a Twist, with zero 180-deg arch flip,
  // while keeping strong lift (0.90..0.97) on every same-ball handle (sl = 1.0..1.85).
  let sx = adx + bdx, sy = ady + bdy, sz = adz + bdz;
  const sd = sx * ux + sy * uy + sz * uz;
  sx -= ux * sd; sy -= uy * sd; sz -= uz * sd;
  const sl = Math.hypot(sx, sy, sz);
  const liftDen = Math.hypot(sl, 0.48);
  const lx = sx / liftDen, ly = sy / liftDen, lz = sz / liftDen;
  const liftMag = sl / liftDen;

  const H = clamp(chord * (0.50 + 0.36 * bulge) + 0.24, 0.54, 2.40);
  // Couple tangent arm h to both H and constant-speed cubic spacing so narrow-chord multi-handle balls (ooooo)
  // keep R_curv >> rho and near-uniform speed along the arch.
  const hConst = chord / Math.max(1.8, 4 - 2 * bulge);
  const h = clamp(0.42 * H * liftMag + 0.72 * hConst + (1 - liftMag) * 0.28 * chord, 0.38, 1.55);

  const asym = 0.12 * h * ((adx * ux + ady * uy + adz * uz) + (bdx * ux + bdy * uy + bdz * uz));
  const Mx = 0.5 * (p0x + p3x) + lx * H + ux * asym;
  const My = 0.5 * (p0y + p3y) + ly * H + uy * asym;
  const Mz = 0.5 * (p0z + p3z) + lz * H + uz * asym;

  const p1x = p0x + adx * h, p1y = p0y + ady * h, p1z = p0z + adz * h;
  const p2x = p3x + bdx * h, p2y = p3y + bdy * h, p2z = p3z + bdz * h;
  const qx = 0.25 * (p2x - p1x), qy = 0.25 * (p2y - p1y), qz = 0.25 * (p2z - p1z);

  _arch[0] = p0x; _arch[1] = p0y; _arch[2] = p0z;
  _arch[3] = p1x; _arch[4] = p1y; _arch[5] = p1z;
  _arch[6] = Mx - qx; _arch[7] = My - qy; _arch[8] = Mz - qz;
  _arch[9] = Mx; _arch[10] = My; _arch[11] = Mz;
  _arch[12] = Mx + qx; _arch[13] = My + qy; _arch[14] = Mz + qz;
  _arch[15] = p2x; _arch[16] = p2y; _arch[17] = p2z;
  _arch[18] = p3x; _arch[19] = p3y; _arch[20] = p3z;
}

/**
 * The middle line of a handle's tube, from the rim of one port (centre a.rimC, heading out along a.dir) to the rim of
 * the other: a C2 two-cubic arch that leaves each port square to its rim, swings smoothly wide of the balls without
 * tight elbows or inner-wall pinching, and keeps even curvature around the loop.
 * 49 points (steps + 1), evenly spaced in the curve's own parameter.
 */
export function tubePath(a, b, steps = 48) {
  const P0 = a.rimC, P3 = b.rimC, ad = a.dir, bd = b.dir;
  fillTubeArch(P0[0], P0[1], P0[2], ad[0], ad[1], ad[2], P3[0], P3[1], P3[2], bd[0], bd[1], bd[2]);
  const p0x = _arch[0], p0y = _arch[1], p0z = _arch[2];
  const p1x = _arch[3], p1y = _arch[4], p1z = _arch[5];
  const q1x = _arch[6], q1y = _arch[7], q1z = _arch[8];
  const Mx = _arch[9], My = _arch[10], Mz = _arch[11];
  const r1x = _arch[12], r1y = _arch[13], r1z = _arch[14];
  const p2x = _arch[15], p2y = _arch[16], p2z = _arch[17];
  const p3x = _arch[18], p3y = _arch[19], p3z = _arch[20];
  const out = new Array(steps + 1);
  const invS = 1 / steps;
  for (let i = 0; i <= steps; i++) {
    const t = i * invS;
    if (t <= 0.5) {
      const s = 2 * t, u = 1 - s, k0 = u * u * u, k1 = 3 * u * u * s, k2 = 3 * u * s * s, k3 = s * s * s;
      out[i] = [k0 * p0x + k1 * p1x + k2 * q1x + k3 * Mx, k0 * p0y + k1 * p1y + k2 * q1y + k3 * My, k0 * p0z + k1 * p1z + k2 * q1z + k3 * Mz];
    } else {
      const s = 2 * t - 1, u = 1 - s, k0 = u * u * u, k1 = 3 * u * u * s, k2 = 3 * u * s * s, k3 = s * s * s;
      out[i] = [k0 * Mx + k1 * r1x + k2 * p2x + k3 * p3x, k0 * My + k1 * r1y + k2 * p2y + k3 * p3y, k0 * Mz + k1 * r1z + k2 * p2z + k3 * p3z];
    }
  }
  return out;
}

/**
 * pose(layout, view) -> {
 *   pieces: [{ id, c, F: [x, y, z] (unit vectors), R, ends: [end] }],
 *   end: { key, f | c, dir (world unit), kind: 'spike', th0, h, tip }
 *      | { key, c, dir, kind: 'neck', rimH, rimR, zb, thB, blend, rimC (centre of the rim), open (0..1: the gap),
 *          mark (a point of the rim: the bead. The beads of the two sides of a cut face each other when its twist is 0) },
 *      | the same with kind: 'port', s (0: o-, 1: o+), front: one end of a handle, where its tube sets out,
 *   tubes: [{ c, a, b (the two ports), rho, tw, path: [points of its middle line] }],
 *   centre, radius }
 */
// ---------------------------------------------------------------------------------------------------------------
// Mirror plate & tube/strip pieces (Contract E: piece.shape === 'plate' | 'tube')

const cubic2 = (a, b, c, d, t) => {
  const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]];
};
const rot2 = (v, a) => { const cs = Math.cos(a), sn = Math.sin(a); return [v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs]; };
const wrap2pi = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
/** Plate local (u right, v up, h toward eye) -> world right-handed frame U=[-1,0,0], V=[0,0,1], N=[0,1,0]. */
const plateToWorld = (u, v, h = 0) => [-u, h, v];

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

/** Build the resolved 3D geometry descriptor for a mirror plate piece (piece.shape === 'plate'). */
function buildPlatePose(p, view, L) {
  const cfg = p.spec || {}, cm = cutMap(view), vcuts = (view && view.cuts) || [], orders = (view && view.orders) || [];
  const liveLen = (item, def = 2.4) => {
    if (item && typeof item === 'object') {
      const cid = item.id !== undefined ? item.id : item.c;
      if (cid !== undefined && L.cuts[cid] && Number.isFinite(L.cuts[cid].len)) return L.cuts[cid].len;
      if (cid !== undefined && cm[cid] && Number.isFinite(cm[cid].len)) return cm[cid].len;
      if (Number.isFinite(item.len)) return item.len;
    } else if (typeof item === 'number' && Number.isFinite(item)) return item;
    return def;
  };
  const rawCorners = Array.isArray(cfg.corners) ? cfg.corners.slice() : [];
  const hfCuts = vcuts.filter((c) => isFlag(c.halfFunnel) || isFlag(c.open));
  let halfFunnels = [];
  if (Array.isArray(cfg.halfFunnels)) {
    halfFunnels = cfg.halfFunnels.map((item, j) => {
      const cid = item && typeof item === 'object' ? (item.id !== undefined ? item.id : item.c) : (hfCuts[j] ? hfCuts[j].id : undefined);
      const len = cid !== undefined && L.cuts[cid] && Number.isFinite(L.cuts[cid].len) ? L.cuts[cid].len : liveLen(item, hfCuts[j] ? hfCuts[j].len : 2.4);
      return { idx: j, id: cid, key: item && item.key ? item.key : (cid !== undefined ? 'c' + cid : 'h' + j), len };
    });
  } else if (typeof cfg.halfFunnels === 'number' && cfg.halfFunnels > 0) {
    for (let j = 0; j < cfg.halfFunnels; j++) {
      const c = hfCuts[j];
      const len = c ? (L.cuts[c.id] && Number.isFinite(L.cuts[c.id].len) ? L.cuts[c.id].len : c.len) : 2.4;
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
    slots = rawCorners.map((m, ci) => ({ kind: 'corner', order: m, idx: ci }))
      .concat(halfFunnels.map((hf) => ({ kind: 'halfFunnel', len: hf.len, id: hf.id, idx: hf.idx, key: hf.key })));
  }
  // Interior cones (explicit cfg.interiorCones or { f } entries in piece.ends)
  const endCones = (p.ends || []).filter((e) => e.f !== undefined);
  const rawCones = mapPieceCones(endCones, cfg.interiorCones, orders, 'ic');
  // Orthogeodesic arcs (explicit cfg.arcs, cut.arc cuts, or cfg.arcs === true)
  const arcCuts = vcuts.filter((c) => isFlag(c.arc));
  let rawArcs = [];
  if (Array.isArray(cfg.arcs)) {
    rawArcs = cfg.arcs.map((a, j) => {
      const cid = a && typeof a === 'object' ? (a.id !== undefined ? a.id : a.c) : (arcCuts[j] ? arcCuts[j].id : undefined);
      const len = cid !== undefined && L.cuts[cid] && Number.isFinite(L.cuts[cid].len) ? L.cuts[cid].len : liveLen(a, arcCuts[j] ? arcCuts[j].len : 2.4);
      return { ...(a && typeof a === 'object' ? a : {}), id: cid, key: a && a.key ? a.key : (cid !== undefined ? 'c' + cid : 'a' + j), len };
    });
  } else if (arcCuts.length) {
    rawArcs = arcCuts.map((c, j) => ({ id: c.id, key: 'c' + c.id, len: L.cuts[c.id] && Number.isFinite(L.cuts[c.id].len) ? L.cuts[c.id].len : c.len }));
  } else if (cfg.arcs === true) {
    const nArc = Math.max(1, slots.length - 3);
    for (let j = 0; j < nArc; j++) rawArcs.push({ id: vcuts[j] ? vcuts[j].id : undefined, key: vcuts[j] ? 'c' + vcuts[j].id : 'a' + j, len: vcuts[j] ? liveLen(vcuts[j], 2.4) : 2.4 });
  }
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
  const ball = isFlag(cfg.round) && !hasHF && !rawCones.length && !rawArcs.length ? layRound(slots.map((sl) => sl.order), 1.06, K === 2 ? 48 : K === 3 ? 32 : 24) : null;
  const hemisphere = !ball && K === 0 && rawCones.length === 0 && cfg.hemisphere !== false;
  const dome = ball ? ball.R * (1 - ball.off) : Number.isFinite(cfg.dome) ? cfg.dome : (hemisphere ? 0.68 : 0.18);
  const contour = [], cornerPts = [], hfInfo = [], edgeRanges = [];

  if (ball) {
    for (const q of ball.edge) contour.push({ u: q.u, v: q.v, h: q.h, x: q.x, mirror: true, ...(q.corner !== undefined ? { corner: slots[q.corner].order, cornerIdx: slots[q.corner].idx } : {}) });
    for (const r of ball.sides) edgeRanges.push([r[0], r[1]]);
    ball.corners.forEach((c, i) => cornerPts.push({ order: c.order, idx: slots[i].idx, u: c.u, v: c.v, h: c.h, p: plateToWorld(c.u, c.v, c.h), ideal: false, angle: c.angle, contourIdx: c.at }));
  } else if (K === 0) {
    // 0 corners: equatorial hemisphere '*' or smooth circular mirror disc 'n*'
    const N = 96, R0 = 1.0;
    for (let j = 0; j < N; j++) {
      const th = (TAU * j) / N;
      contour.push({ u: R0 * sx * Math.cos(th), v: R0 * sy * Math.sin(th), mirror: true });
    }
    edgeRanges.push([0, N - 1]);
  } else if (K === 1) {
    const s0 = slots[0];
    if (s0.kind === 'halfFunnel') {
      const N = 84, R0 = 0.96, hw = clamp(0.14 + 0.40 * rhoOf(s0.len), 0.18, 0.36);
      const aOpen = Math.asin(clamp(hw / R0, 0.12, 0.45)), aStart = aOpen, aEnd = TAU - aOpen;
      const pPlus = [R0 * Math.cos(aOpen), R0 * Math.sin(aOpen)], pMinus = [R0 * Math.cos(-aOpen), R0 * Math.sin(-aOpen)];
      const m0 = contour.length;
      for (let j = 0; j <= 8; j++) { const t = j / 8; contour.push({ u: lerp(pMinus[0], pPlus[0], t), v: lerp(pMinus[1], pPlus[1], t), mirror: false, halfFunnel: 0 }); }
      const e0 = contour.length;
      for (let j = 1; j < N; j++) { const a = aStart + ((aEnd - aStart) * j) / N; contour.push({ u: R0 * Math.cos(a), v: R0 * Math.sin(a), mirror: true }); }
      edgeRanges.push([e0, contour.length - 1]);
      hfInfo.push({ idx: 0, id: s0.id, key: s0.key, len: s0.len, width: 2 * hw, hw, R_hf: R0 * Math.cos(aOpen), rHat: [1, 0], tHat: [0, 1], start: pMinus, end: pPlus, mouthStart: m0, mouthEnd: m0 + 8 });
    } else if (s0.order === Infinity) {
      // Ideal teardrop '*∞': its two sides come in to the open end on +u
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
    } else {
      // Mirror teardrop '*p': exact wedge angle pi / p at apex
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
  } else if (K === 2 && !hasHF) {
    // Mirror spindle / lens ('*23', '*pq', '*nn', '2*32', '2*22', '*2∞', '*∞∞')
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
  } else {
    // General K >= 3 polygon (pure corners OR half-funnels OR mixed!)
    const verts = []; // { u, v, want, kind, order?, cornerIdx?, ideal?, hf?, hfSide? }
    if (!hasHF) {
      let baseV = [], axes = null;
      const wants = slots.map((s) => (s.order === Infinity ? 0 : Math.PI / s.order));
      if (openK) {
        const at = openLayout(orderOf, rawArcs.map((a) => a.len));
        baseV = at.map((q) => [q.u, q.v]);
        axes = at.map((q) => q.ax);
      } else if (K === 3) {
        const w = wants.map((x) => Math.max(0.55, x)), W = w[0] + w[1] + w[2];
        const e = w.map((x) => (Math.PI * x) / W);
        const s1 = Math.sin(e[1]), s2 = Math.sin(e[2]);
        baseV = [[0, 0], [s2, 0], [s1 * Math.cos(e[0]), s1 * Math.sin(e[0])]];
      } else if (K === 4 && slots.every((s) => s.order === slots[0].order)) {
        baseV = [[0.85 * sx, -0.85 * sy], [0.85 * sx, 0.85 * sy], [-0.85 * sx, 0.85 * sy], [-0.85 * sx, -0.85 * sy]];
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
    } else {
      // Half-funnel polygon (e.g. '*|*|*', '*|*|*|*', '*2|*|*')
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
    }
    const NV = verts.length;
    // A corner at infinity: its mouth square to its axis, a little beyond where the corner stands, and the way each of
    // its two mirrors goes there, outward. (out: where the mirror that leaves the corner begins; in: where the mirror
    // that comes to it ends. At every other corner both are the corner)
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

  // Interior cone spikes
  const interiorCones = rawCones.map((ic, i) => {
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

  // Live dashed orthogeodesic arc curves across the domed plate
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
  const arcs = rawArcs.map((a, j) => {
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

/** Build the resolved 3D geometry descriptor for a tube/annulus/mobius/strip/rosette piece (piece.shape === 'tube'). */
function buildTubePose(p, view, L) {
  const cfg = p.spec || {}, cm = cutMap(view), vcuts = (view && view.cuts) || [], orders = (view && view.orders) || [];
  const variant = cfg.variant || 'annulus';
  const linked = cfg.cutId !== undefined ? (L.cuts[cfg.cutId] || cm[cfg.cutId]) : (vcuts.length === 1 ? (L.cuts[vcuts[0].id] || vcuts[0]) : null);
  const effLen = linked && Number.isFinite(linked.len) ? linked.len : (Number.isFinite(cfg.len) ? cfg.len : 2.4);
  const effTw = linked && Number.isFinite(linked.roll) ? -(linked.roll - (linked.base || 0)) / TAU : (Number.isFinite(cfg.tw) ? cfg.tw : 0);
  const corners = Array.isArray(cfg.corners) ? cfg.corners.slice() : [];
  const corners2 = Array.isArray(cfg.corners2) ? cfg.corners2.slice() : [];
  const cuff = 'c' + (cfg.cutId ?? (vcuts[0] ? vcuts[0].id : 1));                   // (the curve a funnel begins at, as the features name it)
  const endCones = (p.ends || []).filter((e) => e.f !== undefined);
  const rawCones = mapPieceCones(endCones, cfg.cones, orders, 'tc');

  if (variant === 'hyperboloid') {
    const isCyl = !!(cfg.cylinder || cfg.flat || cfg.frieze || cfg.sub === 'ii' || cfg.flare === false);
    if (isCyl) return { variant, style: 'cylinder', len: effLen, waistR: 0.56, halfH: 0.92, flare: [false, false], mirrors: [false, false], openEnds: [true, true], corners: [], cones: [], bell: BELL, boundR: Math.hypot(0.56, 0.92) + 0.16 };
    const bell = bellOf(cuffA(effLen), 26, true), waistR = TUBE_REACH / Math.hypot(bell.wide, bell.len);
    return { variant, style: 'hyperboloid', len: effLen, waistR, halfH: waistR * bell.len, flare: [true, true], mirrors: [false, false], openEnds: [true, true], corners: [], cones: [], bell, funnels: [{ key: cuff + '-', way: -1 }, { key: cuff + '+', way: 1 }], lean: TUBE_LEAN, mid: 0, boundR: TUBE_REACH + TUBE_ROOM };
  }
  if (variant === 'annulus') {
    if (cfg.flare || cfg.funnel || cfg.mirrors === 1) {
      // One end a mirror, the other a funnel. f∗: the mirror is the funnel's own cuff, so it is all bell. With corners on
      // the mirror (f∗23) there is a body between the mirror and the cuff, and the bell is the one a ball's funnel has.
      const body = corners.length > 0, bell = body ? BELL : bellOf(cuffA(effLen), 26, true);
      const waistR = body ? clamp(0.36 + 0.18 * effLen, 0.40, 1.02) : TUBE_REACH / bellMid(bell, 1, 0).reach, halfH = body ? clamp(0.45 + 0.08 * effLen, 0.42, 0.72) : waistR * bell.len;
      const { z, reach } = bellMid(bell, waistR, body ? halfH + 0.38 : 0);
      return { variant, style: 'funnel', len: effLen, tw: effTw, waistR, halfH, body: body ? halfH : 0, flare: [true, false], mirrors: [false, true], openEnds: [true, false], corners, corners2, cones: [], bell, funnels: [{ key: cuff, way: 1 }], lean: TUBE_LEAN, mid: z, boundR: reach + TUBE_ROOM };
    }
    const waistR = clamp(0.36 + 0.18 * effLen, 0.40, 1.02), halfH = clamp(0.56 / Math.max(0.42, waistR), 0.24, 0.78), toothed = corners.length || corners2.length;
    const boundR = Math.hypot(waistR, halfH + (toothed ? 0.38 : 0)) + 0.18;
    return { variant, style: toothed ? 'crown' : 'annulus', len: effLen, tw: effTw, waistR, halfH, flare: [false, false], mirrors: [true, true], openEnds: [false, false], corners, corners2, cones: [], bell: BELL, boundR };
  }
  if (variant === 'mobius') {
    const hasMirror = cfg.mirror === true || (typeof cfg.mirrors === 'number' && cfg.mirrors > 0) || cfg.mirrors === true;
    const isFlare = !!(cfg.flare || cfg.funnel);
    const style = hasMirror ? 'mirror' : isFlare ? 'funnel' : 'open';
    const waistR = clamp(0.58 + 0.14 * effLen, 0.62, 1.05);
    const halfH = clamp(0.30 / Math.max(0.62, waistR), 0.22, 0.42);
    const boundR = waistR + halfH * (isFlare ? 1.45 : 1.15) + 0.18 + (hasMirror && corners.length ? BAND_TOOTH : 0);
    return { variant, style, len: effLen, waistR, halfH, flare: [isFlare, isFlare], mirrors: [hasMirror, hasMirror], openEnds: [!hasMirror, !hasMirror], corners: hasMirror ? corners : [], cones: [], bell: BELL, ...(style === 'funnel' ? { funnels: [{ key: cuff, way: 0 }] } : {}), boundR };
  }
  if (variant === 'rosette') {
    // Rosette cone (sin a = 1/n), mirror wedge (pi/n), or open/half plane fading at rim `reach`.
    const n = Math.max(1, Math.round(cfg.n || 1)), mirror = !!cfg.mirror;
    const style = mirror ? (n >= 2 ? 'wedge' : 'half') : n >= 2 ? 'cone' : 'plane';
    const reach = style === 'cone' ? 2.1 : style === 'wedge' ? 1.9 : 1.25;      // (how far out it is drawn: along the cone's side, or from the middle)
    const sinA = style === 'cone' ? 1 / n : 1, cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
    const cones = [];
    let apex = [0, 0, 0];
    if (style === 'cone') {
      // (it stands point up, the middle of its height at the piece's middle; the point is the feature, in its colour)
      apex = [0, 0, 0.5 * reach * cosA];
      const ic = rawCones[0] || { order: n, key: 'f0', f: 0 }, s0 = 0.3 * reach;
      cones.push({ order: n, f: ic.f, key: ic.key || 'f0', base: [0, 0, apex[2] - s0 * cosA], dir: [0, 0, 1], r0: s0 * sinA, h: s0 * cosA, tip: apex.slice() });
    } else if (style === 'wedge') {
      apex = [0, 0, -0.5 * reach];                                               // (its corner below, the two mirrors up either side)
    }
    const boundR = (style === 'cone' ? Math.hypot(reach * sinA, 0.5 * reach * cosA) : style === 'wedge' ? Math.hypot(reach * Math.sin(Math.PI / (2 * n)), 0.5 * reach) : reach) + 0.18;
    return { variant, style, n, mirror, len: effLen, reach, sinA, cosA, apex, waistR: reach * sinA, halfH: 0.5 * reach, flare: [false, false], mirrors: [mirror, mirror], openEnds: [true, true], corners: [], cones, bell: BELL, boundR };
  }
  // variant === 'strip' (all 5 non-cylindrical friezes: ∞*, *∞∞, 22∞, 2*∞, *22∞)
  const mirrorCount = typeof cfg.mirrors === 'number' ? cfg.mirrors : (cfg.mirrors ? 1 : 0);
  let style = cfg.style || '';
  if (!style) {
    if (rawCones.length >= 2 && mirrorCount === 0) style = 'half-pillow';
    else if (mirrorCount >= 1 && rawCones.length >= 1) style = 'cone-strip';
    else if (corners.length >= 1) style = 'corner-strip';
    else if (mirrorCount >= 2) style = 'parallel';
    else style = 'half-cylinder';
  }
  const waistR = 0.56, halfH = 1.02;
  const cones = [];
  if (style === 'half-pillow') {
    // Flattened pillow seam: cone points sit at the seam corners with pointed ears along `dir`.
    const cList = rawCones.length >= 2 ? rawCones.slice(0, 2) : [{ order: 2, key: 'tc0' }, { order: 2, key: 'tc1' }];
    cList.forEach((ic, idx) => {
      const sg = idx === 0 ? 1 : -1, ord = ic.order || 2;
      const corner = [halfH * PILLOW_SEAM_AT, 0, sg * waistR * PILLOW_SEAM_HALF], dir = V.norm([EAR_DIR[0], 0, sg * EAR_DIR[1]]);
      cones.push({ order: ord, f: ic.f, key: ic.key, base: corner, corner, dir, r0: 0, h: EAR_LEN, tip: V.add(corner, V.scale(dir, EAR_LEN)) });
    });
  } else if (style === 'cone-strip') {
    const ic = rawCones[0] || { order: 2, key: 'tc0' }, ord = ic.order || 2, slope = Math.sqrt(Math.max(1, ord * ord - 1));
    const r0 = Math.min(0.22, 0.62 / slope), h = (r0 * slope) / 1.5;
    // (it stands at the middle of the strip's round end, as far from the mirror as half the strip is wide: gl3.js
    // draws that end round about this point. On the surface itself the near end is folded shut about it)
    const base = [0.85 * halfH - waistR, 0.16, 0.0], dir = [0, 1, 0];
    cones.push({ order: ord, f: ic.f, key: ic.key, base, dir, r0, h, tip: V.add(base, V.scale(dir, h)) });
  }
  const boundR = Math.hypot(halfH, waistR) + 0.24;
  return {
    variant: 'strip', style, len: effLen, waistR, halfH,
    // (the pillow's seam and its corners' points, for the one that draws it: gl3.js, emitTube)
    seamAt: PILLOW_SEAM_AT, seamHalf: PILLOW_SEAM_HALF, earReach: EAR_REACH, earTint: EAR_TINT,
    flare: [false, false],
    mirrors: style === 'parallel' ? [true, true] : style === 'half-pillow' ? [false, false] : [true, false],
    openEnds: style === 'parallel' ? [true, true] : [true, false],
    corners, cones, bell: BELL, boundR,
  };
}

/**
 * pose(layout, view) -> {
 *   pieces: [{ id, shape?, c, F: [x, y, z] (unit vectors), R, ends: [end], plate?, tube? }],
 *   end: { key, f | c, dir (world unit), kind: 'spike', th0, h, tip }
 *      | { key, c, dir, kind: 'neck', rimH, rimR, zb, thB, blend, rimC (centre of the rim), open (0..1: the gap),
 *          mark (a point of the rim: the bead. The beads of the two sides of a cut face each other when its twist is 0) },
 *      | { key, c?, x?, dir, kind: 'cross', rimR, rc, zb, thB, H, k, front, rimC, top },
 *      | the same with kind: 'port', s (0: o-, 1: o+), front: one end of a handle, where its tube sets out,
 *   tubes: [{ c, a, b (the two ports), rho, tw, path: [points of its middle line] }],
 *   centre, radius }
 */
/** Place pieces, tubes, and bounding blobs for a layout and view without running `frameOf` yet. */
export function poseFrameInput(L, view) {
  const out = [], byId = {}, ports = [], hung = {};                        // hung: the piece each piece hangs on, and by which cut
  const allCuts = Object.values(L.cuts);
  let hasAnyLens = false;
  for (let i = 0; i < allCuts.length; i++) if (allCuts[i].sep < 1 && allCuts[i].lens) { hasAnyLens = true; break; }
  const place = (id, c, F) => {
    const p = L.pieces[id];
    if (p.shape === 'plate') {
      const pl = buildPlatePose(p, view, L);
      const rec = { id, shape: 'plate', c, F, R: pl.boundR, ends: [], plate: pl };
      out.push(rec); byId[id] = rec;
      return;
    }
    if (p.shape === 'tube') {
      const tb = buildTubePose(p, view, L);
      const rec = { id, shape: 'tube', c, F, R: tb.boundR, ends: [], tube: tb };
      out.push(rec); byId[id] = rec;
      return;
    }
    let R = p.R;
    // while a cut of this piece is still pinching, the piece's radius is the lens's
    let myLens = null;
    if (hasAnyLens) {
      for (let i = 0; i < allCuts.length; i++) {
        const cc = allCuts[i];
        if (cc.sep < 1 && cc.lens && (cc.a === id || cc.b === id)) { myLens = cc; break; }
      }
    }
    let lens = null;
    if (myLens) {
      const capP = L.pieces[myLens.lens.cap], othP = L.pieces[myLens.a === myLens.lens.cap ? myLens.b : myLens.a];
      lens = lensAt(myLens.sep, myLens.lens, bodyR(capP.ends.length), bodyR(othP.ends.length), myLens.rho);
      R = id === myLens.lens.cap ? lens.rc : lens.ro;
    }
    const rec = { id, c, F, R, ends: [] };
    out.push(rec); byId[id] = rec;
    // where every end points, and how wide the feet of those at rest are (a neck that is pinching keeps off them)
    const dirs = p.ends.map((e) => span(F, e.d));
    const feet = p.ends.map((e) => {
      if (e.f !== undefined) return spikeOf((view.orders && view.orders[e.f]) || e.order || 2, R).th0;
      if (isCrossEnd(e, L.cuts)) { const cc = e.c !== undefined ? L.cuts[e.c] : null; return crossOf(cc ? cc.rho : (e.rho || rhoOf(e.len ?? 2.4)), R).thC; }
      const cc = L.cuts[e.c];
      return cc && cc.sep < 1 && cc.lens && lens ? null : neckOf(cc ? cc.rho : 0.3, R).thB;
    });
    for (const [i, e] of p.ends.entries()) {
      const dir = dirs[i];
      if (e.f !== undefined) {
        const sp = spikeOf((view.orders && view.orders[e.f]) || e.order || 2, R);
        rec.ends.push({ key: e.key, f: e.f, dir, kind: 'spike', th0: sp.th0, h: sp.h, cusp: !!sp.cusp, tip: V.add(c, V.scale(dir, R + sp.h)) });
        continue;
      }
      if (isCrossEnd(e, L.cuts)) {
        const cc = e.c !== undefined ? L.cuts[e.c] : null;
        const rho = cc ? cc.rho : (e.rho || rhoOf(e.len ?? 2.4));
        const cr = crossOf(rho, R);
        const bead = cc && cc.b === id ? V.turn(F[1], F[2], -(cc.base || 0)) : span(F, e.fr);
        rec.ends.push({
          key: e.key, ...(e.c !== undefined ? { c: e.c } : {}), ...(e.x !== undefined ? { x: e.x } : {}),
          dir, kind: 'cross', rimR: rho, rc: cr.rc, zb: cr.zb, thB: cr.thC, H: cr.H, k: cr.k, front: bead,
          rimC: V.add(c, V.scale(dir, R + cr.H)), top: V.add(c, V.scale(dir, R + cr.H + cr.k)),
        });
        continue;
      }
      const cc = L.cuts[e.c];
      let x, rimR, gap, blend, delta;
      if (cc.sep < 1 && cc.lens && lens) {
        x = id === cc.lens.cap ? lens.ycap : lens.xoth; rimR = lens.rim; gap = lens.gap; blend = lens.b;
        delta = blend * neckOf(cc.rho, id === cc.lens.cap ? bodyR(L.pieces[cc.lens.cap].ends.length) : bodyR(p.ends.length)).delta;
      } else { const nk = neckOf(cc.rho, R); x = nk.x; rimR = cc.rho; gap = GAP; blend = 1; delta = nk.delta; }
      let zb = clamp(x - delta, -0.995 * R, 0.995 * R);
      const rimH = x - gap / 2;
      if (feet[i] === null) {
        // half-way through a pinch the neck's flared foot is at its widest: it stops short of the other ends' feet
        let lim = Math.PI;
        for (let j = 0; j < dirs.length; j++) if (j !== i && feet[j] !== null) lim = Math.min(lim, ang(dir, dirs[j]) - feet[j] - 1.5 * DEG);
        zb = Math.max(zb, R * Math.cos(Math.max(0.05, lim)));
      } else if (dirs.length >= 4 && feet[i] !== null) {
        let maxThB = Math.PI;
        for (let j = 0; j < dirs.length; j++) {
          if (j === i || feet[j] === null) continue;
          const sep = ang(dir, dirs[j]);
          if (feet[i] + feet[j] > sep - 1.5 * DEG) {
            const share = feet[i] / Math.max(1e-6, feet[i] + feet[j]);
            maxThB = Math.min(maxThB, Math.max(0.05, (sep - 1.5 * DEG) * share));
          }
        }
        if (maxThB < Math.PI) zb = Math.max(zb, R * Math.cos(maxThB));
      }
      // the bead: on the near side at the front of what hangs there; on the far side where that front is when the twist is 0
      const bead = cc.b === id ? V.turn(F[1], F[2], -(cc.base || 0)) : span(F, e.fr);
      const end = { key: e.key, c: e.c, dir, kind: 'neck', x, rimH, rimR, zb, thB: Math.acos(zb / R), blend, open: gap / GAP, rimC: V.add(c, V.scale(dir, rimH)), mark: V.add(V.add(c, V.scale(dir, rimH)), V.scale(bead, rimR)) };
      // one end of a handle: a port, from which its tube sets out (front: a direction across it, to start the tube's own frame from)
      if (e.s !== undefined) { end.kind = 'port'; end.s = e.s; end.front = bead; end.piece = id; ports.push(end); }
      // a mirror: the surface ends there, at the rim (no gap: nothing lies across)
      // (an open funnel: a mirror's end with a bell in place of its pane of glass; flare, bell)
      else if (cc.mirror) { end.kind = 'mirror'; end.rimH = x; end.rimC = V.add(c, V.scale(dir, x)); if (cc.flare) { end.flare = true; end.bell = BELL; } }
      // a crown: across the neck's gap stands its collar, a cup whose rim is the mirror, with a point for every corner;
      // it is turned about the neck by the twist (roll), like any piece that hangs on a cut
      else if (cc.crown) { end.kind = 'crown'; end.corners = cc.crown; end.front = bead; end.roll = cc.roll; }
      rec.ends.push(end);
      // the piece across the cut, if this is the near side
      if (cc.a === id && L.pieces[cc.b]) {
        const child = L.pieces[cc.b];
        let y;
        if (cc.sep < 1 && cc.lens && lens) y = cc.b === cc.lens.cap ? lens.ycap : lens.xoth;
        else y = neckOf(cc.rho, child.R).x;
        // (a child that is itself pinching at another cut has that lens's radius; one cut pinches at a time)
        hung[cc.b] = { up: id, cut: cc };
        place(cc.b, V.add(c, V.scale(dir, x + y)), childFrame(F, e, cc.roll));
      }
    }
  };
  if (L.pieces[L.root]) place(L.root, [0, 0, 0], I3);
  // the handles: a tube from the port of o- to the port of o+, as wide as the waist is long; tw: its twist
  const tubes = [], cm = cutMap(view);
  for (const a of ports) {
    if (a.s !== 0) continue;
    const b = ports.find((q) => q.s === 1 && q.c === a.c);
    if (!b) continue;
    const path = tubePath(a, b);
    tubes.push({ c: a.c, a, b, rho: a.rimR, tw: cm[a.c] ? cm[a.c].tw : 0, path });
  }
  // What must stay in view: every ball, plate, tube, and all that stands out of one. Each is a blob [where, how far
  // round it, the piece it stands on].
  const blobs = [];
  for (const p of out) {
    if (p.shape === 'plate' && p.plate) {
      // (a plate with a corner at infinity reaches further one way than another: framed by what there is of it)
      // (and its half funnels' lips, which stand out past its sides: the lower one of ∗∞|∗|∗ lay at the edge of the picture)
      const lips = (hf) => [-1, 1].map((x) => { const { long, at } = skirtOf(hf), out = hf.R_hf + long, s = x * at(1); return [out * hf.rHat[0] + s * hf.tHat[0], out * hf.rHat[1] + s * hf.tHat[1], 0.16]; });
      const pl = p.plate, rd = pl.horns.length ? roundAbout([...pl.horns.map((h) => [...h.tip, 0.1]), ...pl.cornerPts.map((q) => [q.u, q.v, 0.16]), ...pl.contour.filter((q, i) => i % 4 === 0).map((q) => [q.u, q.v, 0.12]), ...pl.halfFunnels.flatMap(lips)]) : null;
      if (rd) { blobs.push([V.add(p.c, plateToWorld(rd.u, rd.v)), rd.r, p.id]); for (const ic of pl.interiorCones) blobs.push([ic.tip, 0.24, p.id]); continue; }
      blobs.push([p.c, p.R + 0.12, p.id]);
      for (const ic of p.plate.interiorCones) blobs.push([ic.tip, 0.24, p.id]);
      for (const cp of p.plate.cornerPts) { blobs.push([cp.p, 0.16, p.id]); if (cp.tip) blobs.push([cp.tip, 0.1, p.id]); }
      continue;
    }
    if (p.shape === 'tube' && p.tube) {
      blobs.push([p.c, p.R + 0.1, p.id]);
      for (const ic of p.tube.cones) blobs.push([ic.tip, 0.22, p.id]);
      for (const tip of tubeTips(p)) blobs.push([tip, 0.1, p.id]);
      continue;
    }
    blobs.push([p.c, p.R + 0.1, p.id]);
    for (const e of p.ends) {
      if (e.kind === 'spike') blobs.push([e.tip, 0.34, p.id]);
      else if (e.kind === 'cross' && e.top) blobs.push([e.top, e.rc + 0.14, p.id]);
      else if (e.kind === 'crown') {
        blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.77)), 1.42 * e.rimR + 0.3, p.id]);
        // (a corner at infinity: its open end runs on past the cup's rim, leaning out as the cup's wall does: rim.js, cupOf)
        if (e.corners.includes(Infinity)) blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.85)), 1.67 * e.rimR + 0.5, p.id]);
      }
      // (an open funnel's bell reaches BELL.len past its rim and widens to BELL.wide of it)
      else if (e.flare && e.rimC && Number.isFinite(e.rimR)) blobs.push([V.add(e.rimC, V.scale(e.dir, BELL.len * e.rimR)), BELL.wide * e.rimR + 0.12, p.id]);
      else if (e.rimC && Number.isFinite(e.rimR)) blobs.push([e.rimC, e.rimR + 0.12, p.id]);
    }
  }
  return { pieces: out, byId, tubes, hung, blobs };
}

/**
 * Standalone twist-invariant bounding frame (`{ centre, radius }`) for a posed figure.
 * Accepts either a precomputed `poseFrameInput(L, view)` object `(input, firm = false)` or `(L, view, firm = false)`.
 * `firm`: only the Twists of cuts that stand open count (a cut still pinching: the figure as it stands).
 */
// Precomputed trig / Bezier tables & reusable flat scratch buffers for frameOf()
const RING_COS = new Float64Array(RING);
const RING_SIN = new Float64Array(RING);
for (let j = 0; j < RING; j++) {
  const an = (TAU * j) / RING;
  RING_COS[j] = Math.cos(an);
  RING_SIN[j] = Math.sin(an);
}
const BEZ6_K0 = new Float64Array(7), BEZ6_K1 = new Float64Array(7), BEZ6_K2 = new Float64Array(7), BEZ6_K3 = new Float64Array(7);
for (let i = 0; i <= 6; i++) {
  const t = i / 6, u = 1 - t;
  BEZ6_K0[i] = u * u * u;
  BEZ6_K1[i] = 3 * u * u * t;
  BEZ6_K2[i] = 3 * u * t * t;
  BEZ6_K3[i] = t * t * t;
}

let _frCap = 4096;
let _frKx = new Float64Array(_frCap), _frKy = new Float64Array(_frCap), _frKz = new Float64Array(_frCap);
let _frUx = new Float64Array(_frCap), _frUy = new Float64Array(_frCap), _frUz = new Float64Array(_frCap);
let _frW = new Float64Array(_frCap), _frPad = new Float64Array(_frCap), _frHasU = new Uint8Array(_frCap);
function ensureFrCap(need) {
  if (need <= _frCap) return;
  let cap = _frCap;
  while (cap < need) cap <<= 1;
  const grow = (src, Ctor) => { const n = new Ctor(cap); n.set(src); return n; };
  _frKx = grow(_frKx, Float64Array); _frKy = grow(_frKy, Float64Array); _frKz = grow(_frKz, Float64Array);
  _frUx = grow(_frUx, Float64Array); _frUy = grow(_frUy, Float64Array); _frUz = grow(_frUz, Float64Array);
  _frW = grow(_frW, Float64Array); _frPad = grow(_frPad, Float64Array); _frHasU = grow(_frHasU, Uint8Array);
  _frCap = cap;
}

let _swCap = 256;
let _swAx = new Float64Array(_swCap), _swAy = new Float64Array(_swCap), _swAz = new Float64Array(_swCap), _swAp = new Float64Array(_swCap);
let _swBx = new Float64Array(_swCap), _swBy = new Float64Array(_swCap), _swBz = new Float64Array(_swCap), _swBp = new Float64Array(_swCap);
function ensureSwCap(need) {
  if (need <= _swCap) return;
  let cap = _swCap;
  while (cap < need) cap <<= 1;
  _swCap = cap;
  _swAx = new Float64Array(cap); _swAy = new Float64Array(cap); _swAz = new Float64Array(cap); _swAp = new Float64Array(cap);
  _swBx = new Float64Array(cap); _swBy = new Float64Array(cap); _swBz = new Float64Array(cap); _swBp = new Float64Array(cap);
}

/**
 * Standalone twist-invariant bounding frame (`{ centre, radius }`) for a posed figure.
 * Accepts either a precomputed `poseFrameInput(L, view)` object `(input, firm = false)` or `(L, view, firm = false)`.
 * `firm`: only the Twists of cuts that stand open count (a cut still pinching: the figure as it stands).
 */
export function frameOf(input, firm = false, optFirm = false) {
  if (input && input.pieces && !Array.isArray(input.pieces) && input.cuts && firm && typeof firm === 'object') {
    return frameOf(poseFrameInput(input, firm), !!optFirm);
  }
  const { blobs, tubes, byId, hung } = input;
  const lines = input.lines || new Map(), chains = input.chains || new Map();
  const chainsFirm = firm ? new Map() : null;
  /**
   * The line a piece is turned about by the Twist of the cut it hangs on (null: the root). at, u: a point of it and
   * its direction; e1, e2: two directions across it that stand still in the parent's frame; ph: how far round the
   * piece stands now, from e1 toward e2; up: the parent; soft: its cut is still pinching.
   */
  const lineOf = (id) => {
    if (lines.has(id)) return lines.get(id);
    let ln = null;
    const me = byId[id], up = hung[id] ? byId[hung[id].up] : null;
    if (me && up) {
      const d = V.sub(me.c, up.c), l = len3(d);
      if (l > 1e-9) {
        const u = V.scale(d, 1 / l);
        const across = (F) => { const f = Math.abs(V.dot(F[0], u)) < 0.9 ? F[0] : F[1]; return V.norm(V.sub(f, V.scale(u, V.dot(f, u)))); };
        const e1 = across(up.F), e2 = V.turn(e1, u, Math.PI / 2), w = across(me.F);
        ln = {
          at: me.c, u, e1, e2, ph: Math.atan2(V.dot(w, e2), V.dot(w, e1)), up: up.id, soft: hung[id].cut.sep < 1,
          // Precompute sin of angle to each coordinate axis for fast AABB projection
          su0: Math.sqrt(Math.max(0, 1 - u[0] * u[0])),
          su1: Math.sqrt(Math.max(0, 1 - u[1] * u[1])),
          su2: Math.sqrt(Math.max(0, 1 - u[2] * u[2])),
        };
      }
    }
    lines.set(id, ln);
    return ln;
  };
  const chainOf = (id) => {
    if (!chains.has(id)) { const ch = []; for (let at = id, n = 0; hung[at] && n < 64; at = hung[at].up, n++) { const ln = lineOf(at); if (ln) ch.push(ln); } chains.set(id, ch); }
    return chains.get(id);
  };
  const upsOf = (id) => { const ups = [id]; for (let at = id, n = 0; hung[at] && n < 64; at = hung[at].up, n++) ups.push(hung[at].up); return ups; };
  const chain2 = (id) => {
    if (!firm) return chainOf(id);
    let ch = chainsFirm.get(id);
    if (!ch) { ch = chainOf(id).filter((ln) => !ln.soft); chainsFirm.set(id, ch); }
    return ch;
  };

  let nRings = 0;
  let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity;
  let hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity;

  const pushPointRing = (kx, ky, kz, pad) => {
    if (nRings >= _frCap) ensureFrCap(nRings + 1);
    const i = nRings++;
    _frKx[i] = kx; _frKy[i] = ky; _frKz[i] = kz;
    _frW[i] = 0; _frPad[i] = pad; _frHasU[i] = 0;
    if (kx - pad < lo0) lo0 = kx - pad; if (kx + pad > hi0) hi0 = kx + pad;
    if (ky - pad < lo1) lo1 = ky - pad; if (ky + pad > hi1) hi1 = ky + pad;
    if (kz - pad < lo2) lo2 = kz - pad; if (kz + pad > hi2) hi2 = kz + pad;
  };

  const pushCircleRing = (kx, ky, kz, ln, wide, pad) => {
    if (nRings >= _frCap) ensureFrCap(nRings + 1);
    const i = nRings++;
    const u = ln.u;
    _frKx[i] = kx; _frKy[i] = ky; _frKz[i] = kz;
    _frUx[i] = u[0]; _frUy[i] = u[1]; _frUz[i] = u[2];
    _frW[i] = wide; _frPad[i] = pad; _frHasU[i] = 1;
    const w0 = pad + wide * ln.su0;
    const w1 = pad + wide * ln.su1;
    const w2 = pad + wide * ln.su2;
    if (kx - w0 < lo0) lo0 = kx - w0; if (kx + w0 > hi0) hi0 = kx + w0;
    if (ky - w1 < lo1) lo1 = ky - w1; if (ky + w1 > hi1) hi1 = ky + w1;
    if (kz - w2 < lo2) lo2 = kz - w2; if (kz + w2 > hi2) hi2 = kz + w2;
  };

  /** Zero-allocation sweep of point (qx, qy, qz, pad) along `chain`. */
  const sweepChain = (qx, qy, qz, pad, chain, spare = 2) => {
    const cLen = chain.length;
    if (cLen === 0) {
      pushPointRing(qx, qy, qz, pad);
      return;
    }
    if (cLen === 1) {
      const last = chain[0], at = last.at, u = last.u;
      const dx = qx - at[0], dy = qy - at[1], dz = qz - at[2];
      const z = dx * u[0] + dy * u[1] + dz * u[2];
      const kx = at[0] + u[0] * z, ky = at[1] + u[1] * z, kz = at[2] + u[2] * z;
      pushCircleRing(kx, ky, kz, last, Math.hypot(qx - kx, qy - ky, qz - kz), pad);
      return;
    }
    let ax = _swAx, ay = _swAy, az = _swAz, ap = _swAp;
    let bx = _swBx, by = _swBy, bz = _swBz, bp = _swBp;
    ax[0] = qx; ay[0] = qy; az[0] = qz; ap[0] = pad;
    let count = 1;
    for (let i = 0; i < cLen - 1; i++) {
      const ln = chain[i], ball = cLen - 1 - i > spare;
      const at = ln.at, u = ln.u, e1 = ln.e1, e2 = ln.e2;
      const at0 = at[0], at1 = at[1], at2 = at[2], u0 = u[0], u1 = u[1], u2 = u[2];
      const e10 = e1[0], e11 = e1[1], e12 = e1[2], e20 = e2[0], e21 = e2[1], e22 = e2[2];
      const maxOut = ball ? count : count * RING;
      if (maxOut > _swCap) {
        const oldAx = ax, oldAy = ay, oldAz = az, oldAp = ap;
        ensureSwCap(maxOut);
        ax = _swAx; ay = _swAy; az = _swAz; ap = _swAp;
        bx = _swBx; by = _swBy; bz = _swBz; bp = _swBp;
        for (let t = 0; t < count; t++) { ax[t] = oldAx[t]; ay[t] = oldAy[t]; az[t] = oldAz[t]; ap[t] = oldAp[t]; }
      }
      let nextN = 0;
      for (let pi = 0; pi < count; pi++) {
        const px = ax[pi], py = ay[pi], pz = az[pi], pd = ap[pi];
        const dx = px - at0, dy = py - at1, dz = pz - at2;
        const z = dx * u0 + dy * u1 + dz * u2;
        const kx = at0 + u0 * z, ky = at1 + u1 * z, kz = at2 + u2 * z;
        const wide = Math.hypot(px - kx, py - ky, pz - kz);
        if (wide < 1e-6) {
          bx[nextN] = px; by[nextN] = py; bz[nextN] = pz; bp[nextN] = pd; nextN++;
        } else if (ball) {
          bx[nextN] = kx; by[nextN] = ky; bz[nextN] = kz; bp[nextN] = pd + wide; nextN++;
        } else {
          const pdSag = pd + wide * RING_SAG;
          for (let j = 0; j < RING; j++) {
            const wc = wide * RING_COS[j], ws = wide * RING_SIN[j];
            bx[nextN] = kx + e10 * wc + e20 * ws;
            by[nextN] = ky + e11 * wc + e21 * ws;
            bz[nextN] = kz + e12 * wc + e22 * ws;
            bp[nextN] = pdSag;
            nextN++;
          }
        }
      }
      let tmp = ax; ax = bx; bx = tmp;
      tmp = ay; ay = by; by = tmp;
      tmp = az; az = bz; bz = tmp;
      tmp = ap; ap = bp; bp = tmp;
      count = nextN;
    }
    const last = chain[cLen - 1], at = last.at, u = last.u;
    const at0 = at[0], at1 = at[1], at2 = at[2], u0 = u[0], u1 = u[1], u2 = u[2];
    for (let pi = 0; pi < count; pi++) {
      const px = ax[pi], py = ay[pi], pz = az[pi], pd = ap[pi];
      const z = (px - at0) * u0 + (py - at1) * u1 + (pz - at2) * u2;
      const kx = at0 + u0 * z, ky = at1 + u1 * z, kz = at2 + u2 * z;
      pushCircleRing(kx, ky, kz, last, Math.hypot(px - kx, py - ky, pz - kz), pd);
    }
  };

  for (let bi = 0; bi < blobs.length; bi++) {
    const b = blobs[bi], q = b[0];
    sweepChain(q[0], q[1], q[2], b[1], chain2(b[2]), 2);
  }

  // Helper to precompute all n^len turned (rimC, dir) poses of one branch of a handle tube
  const precomputeBranch = (chain, n, e) => {
    const len = chain.length;
    let total = 1;
    for (let i = 0; i < len; i++) total *= n;
    const rx = new Float64Array(total), ry = new Float64Array(total), rz = new Float64Array(total);
    const dx = new Float64Array(total), dy = new Float64Array(total), dz = new Float64Array(total);
    if (len === 0) {
      rx[0] = e.rimC[0]; ry[0] = e.rimC[1]; rz[0] = e.rimC[2];
      dx[0] = e.dir[0]; dy[0] = e.dir[1]; dz[0] = e.dir[2];
      return { total, rx, ry, rz, dx, dy, dz };
    }
    // Precompute cos/sin for each step at each chain level
    const cs = new Float64Array(len * n), sn = new Float64Array(len * n);
    for (let i = 0; i < len; i++) {
      const ph = chain[i].ph;
      for (let s = 0; s < n; s++) {
        const an = (TAU * s) / n - ph;
        cs[i * n + s] = Math.cos(an);
        sn[i * n + s] = Math.sin(an);
      }
    }
    const idx = new Int32Array(len);
    for (let p = 0; p < total; p++) {
      let px = e.rimC[0], py = e.rimC[1], pz = e.rimC[2];
      let vx = e.dir[0], vy = e.dir[1], vz = e.dir[2];
      for (let i = 0; i < len; i++) {
        const ln = chain[i], at = ln.at, u = ln.u;
        const u0 = u[0], u1 = u[1], u2 = u[2];
        const c = cs[i * n + idx[i]], s = sn[i * n + idx[i]], omc = 1 - c;
        // about(ln, p, an)
        const ox = px - at[0], oy = py - at[1], oz = pz - at[2];
        const kpx = u1 * oz - u2 * oy, kpy = u2 * ox - u0 * oz, kpz = u0 * oy - u1 * ox;
        const kdp = (u0 * ox + u1 * oy + u2 * oz) * omc;
        px = at[0] + ox * c + kpx * s + u0 * kdp;
        py = at[1] + oy * c + kpy * s + u1 * kdp;
        pz = at[2] + oz * c + kpz * s + u2 * kdp;
        // turn(dir, u, an)
        const kvx = u1 * vz - u2 * vy, kvy = u2 * vx - u0 * vz, kvz = u0 * vy - u1 * vx;
        const kdv = (u0 * vx + u1 * vy + u2 * vz) * omc;
        const nvx = vx * c + kvx * s + u0 * kdv;
        const nvy = vy * c + kvy * s + u1 * kdv;
        const nvz = vz * c + kvz * s + u2 * kdv;
        vx = nvx; vy = nvy; vz = nvz;
      }
      rx[p] = px; ry[p] = py; rz[p] = pz;
      dx[p] = vx; dy[p] = vy; dz[p] = vz;
      let j = 0;
      while (j < len && ++idx[j] === n) { idx[j] = 0; j++; }
    }
    return { total, rx, ry, rz, dx, dy, dz };
  };

  for (let ti = 0; ti < tubes.length; ti++) {
    const t = tubes[ti];
    const pad = t.rho + 0.25;
    const ub = new Set(upsOf(t.b.piece)), stem = upsOf(t.a.piece).find((id) => ub.has(id)) ?? t.a.piece, shared = chainOf(stem).length;
    const stemChain = chain2(stem);
    let A = chainOf(t.a.piece), B = chainOf(t.b.piece);
    A = A.slice(0, A.length - shared); B = B.slice(0, B.length - shared);
    if (firm) { A = A.filter((ln) => !ln.soft); B = B.filter((ln) => !ln.soft); }
    const k = A.length + B.length;
    if (!k) {
      const path = t.path;
      for (let i = 0; i < path.length; i++) { const q = path[i]; sweepChain(q[0], q[1], q[2], pad, stemChain, 2); }
      continue;
    }
    if (k > 3) {
      for (const e of [t.a, t.b]) {
        const ch = chain2(e.piece), rc = e.rimC, ed = e.dir;
        sweepChain(rc[0], rc[1], rc[2], pad, ch, 2);
        sweepChain(rc[0] + ed[0] * 3.2, rc[1] + ed[1] * 3.2, rc[2] + ed[2] * 3.2, pad, ch, 2);
      }
      continue;
    }
    const n = k === 1 ? 24 : k === 2 ? 12 : 8;
    const padSlack = pad + 3.5 * k * (1 - Math.cos(Math.PI / n));
    const spareT = k < 2 ? 2 - k : 0;
    const pA = precomputeBranch(A, n, t.a);
    const pB = precomputeBranch(B, n, t.b);
    const aTotal = pA.total, bTotal = pB.total;
    const aRx = pA.rx, aRy = pA.ry, aRz = pA.rz, aDx = pA.dx, aDy = pA.dy, aDz = pA.dz;
    const bRx = pB.rx, bRy = pB.ry, bRz = pB.rz, bDx = pB.dx, bDy = pB.dy, bDz = pB.dz;
    for (let ib = 0; ib < bTotal; ib++) {
      const p3x = bRx[ib], p3y = bRy[ib], p3z = bRz[ib];
      const bdx = bDx[ib], bdy = bDy[ib], bdz = bDz[ib];
      for (let ia = 0; ia < aTotal; ia++) {
        const p0x = aRx[ia], p0y = aRy[ia], p0z = aRz[ia];
        const adx = aDx[ia], ady = aDy[ia], adz = aDz[ia];
        fillTubeArch(p0x, p0y, p0z, adx, ady, adz, p3x, p3y, p3z, bdx, bdy, bdz);
        const p1x = _arch[3], p1y = _arch[4], p1z = _arch[5];
        const q1x = _arch[6], q1y = _arch[7], q1z = _arch[8];
        const Mx = _arch[9], My = _arch[10], Mz = _arch[11];
        const r1x = _arch[12], r1y = _arch[13], r1z = _arch[14];
        const p2x = _arch[15], p2y = _arch[16], p2z = _arch[17];
        for (let s = 0; s <= 6; s++) {
          const k0 = BEZ6_K0[s], k1 = BEZ6_K1[s], k2 = BEZ6_K2[s], k3 = BEZ6_K3[s];
          sweepChain(
            k0 * p0x + k1 * p1x + k2 * q1x + k3 * Mx,
            k0 * p0y + k1 * p1y + k2 * q1y + k3 * My,
            k0 * p0z + k1 * p1z + k2 * q1z + k3 * Mz,
            padSlack, stemChain, spareT,
          );
        }
        for (let s = 1; s <= 6; s++) {
          const k0 = BEZ6_K0[s], k1 = BEZ6_K1[s], k2 = BEZ6_K2[s], k3 = BEZ6_K3[s];
          sweepChain(
            k0 * Mx + k1 * r1x + k2 * p2x + k3 * p3x,
            k0 * My + k1 * r1y + k2 * p2y + k3 * p3y,
            k0 * Mz + k1 * r1z + k2 * p2z + k3 * p3z,
            padSlack, stemChain, spareT,
          );
        }
      }
    }
  }

  const cx = nRings ? (lo0 + hi0) * 0.5 : 0;
  const cy = nRings ? (lo1 + hi1) * 0.5 : 0;
  const cz = nRings ? (lo2 + hi2) * 0.5 : 0;
  let radius = 1;
  for (let i = 0; i < nRings; i++) {
    const dx = cx - _frKx[i], dy = cy - _frKy[i], dz = cz - _frKz[i];
    let r;
    if (_frHasU[i]) {
      const u0 = _frUx[i], u1 = _frUy[i], u2 = _frUz[i];
      const z = dx * u0 + dy * u1 + dz * u2;
      const off = Math.hypot(dx - u0 * z, dy - u1 * z, dz - u2 * z);
      r = Math.hypot(z, off + _frW[i]) + _frPad[i];
    } else {
      r = Math.hypot(dx, dy, dz) + _frPad[i];
    }
    if (r > radius) radius = r;
  }
  return { centre: [cx, cy, cz], radius };
}

// Twist-invariant frameOf() memo cache (LRU of size 8) so pure Twist drags hit in <0.01ms even across retarget() clones,
// while ANY change to piece radii/end directions, cut lengths/rho, sep, orders, or topology invalidates cleanly.
const _frameCache = new Map();
const FRAME_CACHE_MAX = 8;

function frameMemoKey(L, view, out) {
  const orders = view && view.orders;
  let key = String(L.root);
  for (let pi = 0; pi < out.length; pi++) {
    const rec = out[pi];
    if (rec.shape === 'plate' || rec.shape === 'tube') return null;
    const p = L.pieces[rec.id];
    key += `|P${p.id}:${p.R}`;
    const ends = p.ends;
    for (let ei = 0; ei < ends.length; ei++) {
      const e = ends[ei], d = e.d, fr = e.fr;
      if (e.f !== undefined) {
        const ord = (orders && orders[e.f]) || e.order || 2;
        key += `;f${e.f}:${ord}:${d[0]},${d[1]},${d[2]}`;
      } else {
        const xRho = e.c === undefined && isCrossEnd(e, L.cuts) ? (e.rho || rhoOf(e.len ?? 2.4)) : 0;
        key += `;${e.key}:${e.s ?? ''}:${xRho}:${d[0]},${d[1]},${d[2]}:${fr ? `${fr[0]},${fr[1]},${fr[2]}` : ''}`;
      }
    }
  }
  const cids = Object.keys(L.cuts);
  for (let ci = 0; ci < cids.length; ci++) {
    const c = L.cuts[cids[ci]];
    // Exclude roll, base, tw: frameOf is twist-invariant for open cuts (sep >= 1)!
    key += `|C${c.id}:${c.a},${c.b}:${c.rho}:${c.sep}:${c.waist ? 1 : 0}${c.mirror ? 1 : 0}${c.flare ? 1 : 0}${c.cross ? 1 : 0}${c.crown ? c.crown.join('.') : ''}`;
  }
  return key;
}

export function pose(L, view) {
  const { pieces: out, byId, tubes, hung, blobs } = poseFrameInput(L, view);
  let open = 1;
  for (const id of Object.keys(hung)) if (hung[id].cut.sep < 1) open = Math.min(open, smooth(hung[id].cut.sep));
  let centre, radius;
  if (open >= 1) {
    const mk = frameMemoKey(L, view, out);
    const hit = mk !== null ? _frameCache.get(mk) : undefined;
    if (hit) {
      centre = [hit.cx, hit.cy, hit.cz];
      radius = hit.radius;
    } else {
      const ctx = { blobs, tubes, byId, hung, lines: new Map(), chains: new Map() };
      const res = frameOf(ctx, false);
      centre = res.centre;
      radius = res.radius;
      if (mk !== null) {
        if (_frameCache.size >= FRAME_CACHE_MAX) _frameCache.delete(_frameCache.keys().next().value);
        _frameCache.set(mk, { cx: centre[0], cy: centre[1], cz: centre[2], radius });
      }
    }
  } else {
    const ctx = { blobs, tubes, byId, hung, lines: new Map(), chains: new Map() };
    const full = frameOf(ctx, false);
    const firm = frameOf(ctx, true);
    centre = [lerp(firm.centre[0], full.centre[0], open), lerp(firm.centre[1], full.centre[1], open), lerp(firm.centre[2], full.centre[2], open)];
    radius = lerp(firm.radius, full.radius, open);
  }
  return { pieces: out, byId, centre, radius, tubes };
}

export { keyOf, cloneLayout, plateToWorld };
