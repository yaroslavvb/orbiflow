// figure-homes.js — points of a ball, and where the ends of a piece stand on it: each at its home, moved as little as
// keeps their feet apart.

import { add3, cross3, dot3, len3, norm3, scale3, sub3 } from './gl-math.js';
import { DEG, TAU, CAP_IN, CAP_OUT, PAD, footOf } from './figure-sizes.js';

export const V = {
  add: add3, sub: sub3, scale: scale3, dot: dot3, cross: cross3, norm: norm3,
  /** v turned about the unit axis k by the angle t */
  turn: (v, k, t) => { const c = Math.cos(t), s = Math.sin(t), kv = V.cross(k, v), kd = V.dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; },
};
export const FRONT = [0, 1, 0], UP = [0, 0, 1], DOWN = [0, 0, -1], I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Is the end e of the piece p the one it hangs by? */
export const isUp = (p, e) => p.parent !== null && e.c === p.parent;
/** The angle between two unit vectors (exact for near ones and for opposite ones alike). */
export const ang = (a, b) => Math.atan2(len3(V.cross(a, b)), V.dot(a, b));
/** Some unit vector across a. */
export const perp = (a) => V.norm(V.cross(a, Math.abs(a[1]) < 0.9 ? FRONT : [1, 0, 0]));
/** From a to b along the great circle, t in [0, 1]. */
export function slerp(a, b, t) { const k = V.cross(a, b), l = len3(k), w = Math.atan2(l, V.dot(a, b)); if (w < 1e-12) return a; return V.norm(V.turn(a, l < 1e-9 ? perp(a) : V.scale(k, 1 / l), w * t)); }
/** v, a vector across a, carried to b by the shortest turn (it stays across). */
export function carry(v, a, b) { const k = V.cross(a, b), l = len3(k), r = l < 1e-12 ? v : V.turn(v, V.scale(k, 1 / l), Math.atan2(l, V.dot(a, b))); return V.norm(V.sub(r, V.scale(b, V.dot(r, b)))); }
/** In a frame F = [x, y, z] (unit vectors): where the direction v stands, and what stands at w. */
export const span = (F, v) => V.norm(V.add(V.add(V.scale(F[0], v[0]), V.scale(F[1], v[1])), V.scale(F[2], v[2])));
export const into = (F, w) => [V.dot(w, F[0]), V.dot(w, F[1]), V.dot(w, F[2])];
/** The frame of the piece that hangs at the neck e of a piece whose frame is F: its z along the neck, its front e.fr turned by the roll. */
export function childFrame(F, e, roll) { const zq = span(F, e.d), yq = V.turn(span(F, e.fr), zq, roll); return [V.cross(yq, zq), yq, zq]; }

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

/** An end's home at the longitude lon and the latitude lat of its ball, and the front that goes with it. */
function homeAt(e, lon, lat) {
  const eq = [Math.sin(lon), 0, Math.cos(lon)];
  e.h = V.norm([Math.cos(lat) * eq[0], Math.sin(lat), Math.cos(lat) * eq[2]]);
  e.d = e.h;
  e.hf = carry(FRONT, eq, e.h);
  e.fr = e.hf;
}
/** Place every end's home direction & front on a ball piece (single ring for <=10 ends; staggered +-20 deg rings for >10). */
export function placeHomes(view, cuts, p) {
  const k = p.ends.length, hasParent = p.parent !== null;
  if (k <= 10) {
    const a = ring(view, cuts, p.ends, p.R, hasParent);
    p.ends.forEach((e, i) => { e.h = isUp(p, e) ? DOWN : [Math.sin(a[i]), 0, Math.cos(a[i])]; e.d = e.h; e.hf = FRONT; e.fr = FRONT; });
    return;
  }
  const LAT = 20 * DEG, a0 = hasParent ? Math.PI : Math.PI - Math.PI / k;
  if (!hasParent && k >= 16 && p.ends.every((e) => e.f !== undefined)) {
    const LAT3 = 36 * DEG;
    p.ends.forEach((e, i) => homeAt(e, a0 + (i * TAU) / k, i % 3 === 0 ? LAT3 : i % 3 === 1 ? 0 : -LAT3));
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
    homeAt(e, lon, lat);
  });
}

/**
 * Where ends stand, given their homes: each at its home, pushed off only as far as the others' feet need.
 * home: [unit vector], feet: [angular radius], mob: [how readily it gives way: 0 never (the neck to the parent),
 * less for a neck (all that hangs on it swings with it) than for a spike],
 * wall: { u, alpha, inside: [bool] } | null: a loop about to pinch; the ends marked inside keep within the circle
 * round u, the others out of it.
 */
export function relax(home, feet, mob, wall = null) {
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
export const mobOf = (p, ends = p.ends) => ends.map((e) => (isUp(p, e) ? 0 : e.c !== undefined ? 0.3 : 1));
