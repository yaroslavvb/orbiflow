// turn.js — Drift-free quaternion 3D surface trackball with straight-stroke anchor advance, bounded loop leash, and damped spin inertia.
// Quaternions are [x, y, z, w]: v_eye = q v q*; composing a view-space rotation Q gives q -> Q q.

import { flingVelocity as flingOf, RUN_TAU, RUN_MIN, RUN_END, CATCH_SPEED } from './release.js';

export const STRAIGHT = 0.6, NEAR = 0.03, LEASH = 1.6, REST = 220, STORE = 0.012;
/** Shared 3D rotational flick inertia constants (uniform across Surface, Zip It Up, and Unfold). */
export const SPIN_TAU = RUN_TAU, SPIN_MIN = RUN_MIN, SPIN_MAX = 3, SPIN_END = RUN_END, SPIN_TURN = 0.008, SPIN_CATCH = CATCH_SPEED;

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qunit = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]); return l > 1e-300 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [0, 0, 0, 1]; };
/** v turned by q. */
export function qrot(q, v) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
/** The angle between two views (radians, 0 to pi): as good for the smallest angles as for the largest. */
export const qangle = (a, b) => { const d = qmul(a, qconj(b)); return 2 * Math.atan2(Math.hypot(d[0], d[1], d[2]), Math.abs(d[3])); };
/** q taken t times over (t may be a fraction, or negative): the same axis, t times the angle, the short way round. */
export function qpow(q, t) {
  const s = q[3] < 0 ? -1 : 1, w = Math.min(1, s * q[3]), l = Math.hypot(q[0], q[1], q[2]);
  if (l < 1e-12) return [0, 0, 0, 1];
  const a = Math.atan2(l, w) * t, k = (s * Math.sin(a)) / l;
  return [q[0] * k, q[1] * k, q[2] * k, Math.cos(a)];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The eye's own axes as they lie in the world: r to the right of the screen, u up it, e from the figure to the eye. */
export const axesOf = (q) => { const c = qconj(q); return { r: qrot(c, [1, 0, 0]), u: qrot(c, [0, 1, 0]), e: qrot(c, [0, 0, 1]) }; };
/** The view whose axes are r, u, e (orthonormal, right-handed). */
export function fromAxes(r, u, e) {
  const m00 = r[0], m01 = r[1], m02 = r[2], m10 = u[0], m11 = u[1], m12 = u[2], m20 = e[0], m21 = e[1], m22 = e[2], tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  return qunit([x, y, z, w]);
}
/** A turn of the picture about the line of sight, g radians counter-clockwise as the eye sees it. */
export const rollQ = (g) => [0, 0, Math.sin(g / 2), Math.cos(g / 2)];

/**
 * The view from the azimuth az and the elevation el, as the page had it before (the eye at
 * [-sin az cos el, cos az cos el, sin el] from the figure, the world's z up the screen), then turned by `roll` about
 * the line of sight (counter-clockwise). Every view is one of these: an elevation between -pi/2 and pi/2 will do.
 */
export function viewOf(az, el, roll = 0) {
  const ce = Math.cos(el), se = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az);
  const e = [-sa * ce, ca * ce, se], r = [-ca, -sa, 0], level = fromAxes(r, cross(e, r), e);
  return roll ? qunit(qmul(rollQ(roll), level)) : level;
}
/** A view as { az, el, roll }: el from -pi/2 to pi/2, az and roll from -pi to pi. Straight above or below, az is 0. */
export function azElRollOf(q) {
  const { u, e } = axesOf(q), el = Math.asin(Math.max(-1, Math.min(1, e[2])));
  const az = Math.hypot(e[0], e[1]) > 1e-9 ? Math.atan2(-e[0], e[1]) : 0;
  const rL = [-Math.cos(az), -Math.sin(az), 0], uL = cross(e, rL);
  return { az, el, roll: Math.atan2(dot(u, rL), dot(u, uL)) };
}

/**
 * One turn of the figure in front of the eye that takes the middle of what faces the eye h to the right and v down
 * (radians): about the axis of the screen across (h, v), by its length.
 */
export function swing(h, v) {
  const a = Math.hypot(h, v);
  if (a < 1e-14) return [0, 0, 0, 1];
  const s = Math.sin(a / 2) / a;
  return [v * s, h * s, 0, Math.cos(a / 2)];
}

/**
 * What turns the view under a hand. T.q is the view now.
 *   T.turn(h, v, t)   the hand has gone h to the right and v down (radians of turn) by the time t (ms)
 *   T.roll(g)         the picture is turned g about the line of sight (counter-clockwise)
 *   T.set(q)          another view altogether;  T.rest()  the hand has let go, or comes down anew
 *   T.lag()           how far behind the hand the anchor stands (radians)
 */
export function createTurner(q0 = [0, 0, 0, 1]) {
  let q = qunit(q0), anchor = q;
  let px = 0, py = 0, ax = 0, ay = 0;      // the hand, and the anchor, in all the hand has gone since the stroke began
  let len = 0, last = -Infinity;           // the length of the hand's way; when it last moved
  let way = [[0, 0, 0]];                   // its way of late: [x, y, length so far], STORE apart at the least
  const fresh = () => { anchor = q; px = py = ax = ay = len = 0; way = [[0, 0, 0]]; };
  /** Has the last STRAIGHT of the way gone along one line? (A way that turns back on itself has not.) */
  function straight() {
    let j = -1;
    for (let i = way.length - 1; i >= 0; i--) if (len - way[i][2] >= STRAIGHT) { j = i; break; }
    if (j < 0) return false;
    if (j > 0) way.splice(0, j);            // (what lies further back is never looked at again)
    const bx = way[0][0], by = way[0][1], cx = px - bx, cy = py - by, c = Math.hypot(cx, cy);
    if (c < 0.9 * STRAIGHT) return false;
    for (let i = 1; i < way.length; i++) if (Math.abs(cx * (way[i][1] - by) - cy * (way[i][0] - bx)) > NEAR * c) return false;
    return true;
  }
  const T = {
    get q() { return q; },
    turn(h, v, t = last) {
      if (!(h || v) || !Number.isFinite(h + v)) return q;
      if (t - last > REST) fresh();
      last = t;
      px += h; py += v; len += Math.hypot(h, v);
      const end = way[way.length - 1];
      if (Math.hypot(px - end[0], py - end[1]) >= STORE) way.push([px, py, len]);
      let ox = px - ax, oy = py - ay, d = Math.hypot(ox, oy);
      if (d > LEASH) {
        // the anchor is drawn along the line to the hand: a turn about the same axis, so nothing jumps
        const pull = (d - LEASH) / d;
        anchor = qunit(qmul(swing(ox * pull, oy * pull), anchor));
        ax += ox * pull; ay += oy * pull; ox = px - ax; oy = py - ay;
      }
      q = qunit(qmul(swing(ox, oy), anchor));
      if (straight()) { anchor = q; ax = px; ay = py; }
      return q;
    },
    roll(g) { if (g && Number.isFinite(g)) { q = qunit(qmul(rollQ(g), q)); fresh(); } return q; },
    set(next) { q = qunit(next); fresh(); last = -Infinity; return q; },
    rest() { fresh(); last = -Infinity; },
    lag: () => Math.hypot(px - ax, py - ay),
  };
  return T;
}

/**
 * Compute initial fling velocity { vx, vy, speed } (css px / ms) from a recent pointer trail, or null if below threshold:
 * release.js flingVelocity (quadratic endpoint slope + rest decay + penThrowFrom fallback for styluses) with the 3D
 * views' least and most speed.
 */
export function flingVelocity(trail, up = NaN, { isPen = false } = {}) {
  return flingOf(trail, up, { isPen, min: SPIN_MIN, max: SPIN_MAX });
}

/**
 * Damped quaternion rotational coast stepper (decay time constant tau = SPIN_TAU = 500 ms).
 *   start(vx, vy, scale)  launch a coast from pointer velocity (css px / ms) and rad/px scale
 *   step(now, dtMs)       advance one frame -> { dh, dv, dq, more } or null when at rest
 *   applyTo(q, now, dtMs) advance and return { q, dh, dv, dq, more } or null
 */
export function createSpinStepper({ tau = SPIN_TAU, end = SPIN_END, turn = SPIN_TURN } = {}) {
  let vx = 0, vy = 0, prev = 0, scale = turn, live = false;
  const stop = () => { vx = 0; vy = 0; prev = 0; live = false; };
  const start = (nvx, nvy, nScale = turn) => {
    const s = Math.hypot(nvx, nvy);
    if (!Number.isFinite(s) || s < end || !(nScale > 0)) { stop(); return false; }
    vx = nvx; vy = nvy; prev = 0; scale = nScale; live = true;
    return true;
  };
  const step = (now, dtOverrideMs = NaN) => {
    if (!live) return null;
    const t = Number.isFinite(now) ? now : 0;
    const dt = Number.isFinite(dtOverrideMs) && dtOverrideMs > 0
      ? Math.min(50, Math.max(2, dtOverrideMs))
      : (prev > 0 && t > prev ? Math.min(50, Math.max(2, t - prev)) : 16.6667);
    prev = t;
    const k = Math.exp(-dt / tau), far = tau * (1 - k);
    const dh = vx * far * scale, dv = vy * far * scale;
    vx *= k; vy *= k;
    if (Math.hypot(vx, vy) < end) { live = false; vx = 0; vy = 0; }
    return { dh, dv, dq: swing(dh, dv), more: live };
  };
  const applyTo = (q, now, dtOverrideMs = NaN) => {
    const st = step(now, dtOverrideMs);
    if (!st) return null;
    return { ...st, q: qunit(qmul(st.dq, q)) };
  };
  return {
    start, stop, step, applyTo,
    active: () => live,
    speed: () => (live ? Math.hypot(vx, vy) : 0),
  };
}
