// draw-motion.js — where the moving things of a drawing stand at a time, and what Solve makes of them.
//
// Every moving thing is a plain function of the time: a wheel's turn, how far a ball has gone along its way, how wide
// a ring has grown. So a copy of the piece whose value under "Time + Color" stands the part τ of the period later
// shows the thing as the home copy had it that much earlier, and nothing has to be stepped or kept. A copy whose
// value turns time round shows it as the home copy has it at the time −(t − τ): the same function, read backwards.
// There a wheel turns the other way and a ball flies back into its barrel.
//
// Free and looped (his words, Sat 12 Dec 2026: "Without constraints, the animation can just continue symmetrically
// without looping, but once I start adding constraints, looping kicks in … Maybe it animates approximately, but
// there is an extra button called 'Solve,' which does the Newton steps and solves for the orbit. Until then, it
// just shows something approximate."):
//   free     no offset in time is on. The time runs on; a wheel turns at whatever speed it was given, a ball flies
//            its way and fades out at the end of it.
//   looped   an offset in time is on, and the picture has to come round in one period for the copies to agree with
//            one another: the time is taken within the period. What does not fit shows as a seam: a wheel whose
//            speed is no whole number of spokes a period jumps when the period begins again, and a ball still ends
//            in mid air.
//   solved   Solve makes the things fit. A wheel's speed is taken to the nearest that closes. A cannon's place, its
//            aim and the length of the ball's way are moved, by Newton's steps, until the ball comes in at a copy
//            of the cannon along that copy's own aim; and its speed is set so that it comes in at the moment that
//            copy fires, the copy's own offset in time counted. From then on a ball never ends: each one arrives
//            as the next one leaves. Where no way can close (a flat pattern round one centre) nothing is asked.
//            A way never closes on a copy whose time runs the other way from the cannon's: that copy takes balls
//            in where the cannon sends them out, so the ball that comes in there has nothing to go on as.
// Pure: no DOM, no WebGL.

import { I3, apply3, mul3 } from './tc-group.js';
import { TC_PERIOD } from './tc-store.js';
import { len3, wrapPi } from './gl-math.js';
import { mink, dot3, fixPoint, fixDir, someDir, dist, step, heading, toward, left, turned, angleTo, flight, alongFlight, runLength } from './draw-geom.js';

export const DRAW_PERIOD = TC_PERIOD;
const TAU = 2 * Math.PI;

/**
 * The time a copy shows: the home copy's, the part `tau` of the period earlier; in a loop, within the period.
 * `back`: the copy's value turns time round, and it shows that time counted the other way.
 */
export function copyTime(t, tau, T, loop, back = false) {
  const u = back ? tau * T - t : t - tau * T;
  return loop ? u - T * Math.floor(u / T) : u;
}

/**
 * The part of the period by which a copy of a thing does what the thing does, later than the thing itself. `gv`: the
 * value of the symmetry that carries the thing to that copy, as the piece has the thing (closing); `hv`: the value of
 * the copy the thing was drawn in. Null where that symmetry turns time round: the copy then runs the other way, and
 * is never "later". Where the thing's own copy runs backwards, a copy that stands later by the home clock is
 * earlier by the thing's.
 */
export function copyLag(tc, gv, hv = 0) {
  if (!tc || !(tc.m > 1)) return 0;
  const g = tc.vals[gv], h = tc.vals[hv];
  if (!g || g.r) return g ? null : 0;
  return (h && h.r ? (tc.m - g.t) % tc.m : g.t) / tc.m;
}

/** A wheel's turn at the time u (radians, anticlockwise). */
export const wheelTurn = (el, u, T) => TAU * (el.phase + (el.speed * u) / T);

/** How far a wheel is from closing in a loop: the turn it jumps by when the period begins again (radians, within half a spoke's step), 0 where its speed fits. */
export function wheelSeam(el) {
  const k = el.speed * el.n, off = k - Math.round(k);
  return (TAU * off) / el.n;
}
/** The wheel with the nearest speed that closes (a whole number of spokes a period; never 0 unless it stood still). */
export function closeWheel(el) {
  if (el.speed === 0) return el;
  let k = Math.round(el.speed * el.n);
  if (k === 0) k = el.speed > 0 ? 1 : -1;
  return { ...el, speed: k / el.n };
}

/**
 * What a cannon may be. The model reads a cannon within these (draw-model.js) and Solve gives none outside them, so
 * that a cannon Solve has closed is the same cannon when the page is opened again. (Until Mon 14 Dec 2026 Solve kept
 * the ball's speed whatever the way: a slow cannon came out with a life of 50 periods and more, the model read it
 * back with 48, and it stood open; and it had 100 to 500 balls in the air in every copy.)
 *   life: the periods a ball lasts; speed: how far it goes in a period; n: the balls fired in a period
 *   flights: the largest shot index after the copy's offset that Solve considers
 *   inAir: the most balls of one cannon in the air at once, in each copy: n · life. A solved cannon has `flights`
 *     and n times its copy's offset, which is less than a period: no more than flights + nMost.
 */
export const CANNON = Object.freeze({ lifeLeast: 0.02, lifeMost: 25, speedLeast: 1e-3, speedMost: 200, nMost: 12, flights: 24, inAir: 36 });
/** The longest life of a cannon that fires n balls in a period. */
export const cannonLifeMost = (n) => Math.min(CANNON.lifeMost, CANNON.inAir / Math.max(1, n));
/** What a pulse may be, the same way: no more than `inAir` rings of one pulse at once. */
export const PULSE = Object.freeze({ lifeLeast: 0.05, lifeMost: 8, speedLeast: 1e-3, speedMost: 50, nMost: 12, inAir: 24 });
export const pulseLifeMost = (n) => Math.min(PULSE.lifeMost, PULSE.inAir / Math.max(1, n));

/**
 * The life and the speed of a cannon whose ball flies a closed way of the length `len` and comes in as the copy
 * there fires: after j of the times between two balls and that copy's offset `tau` (a part of the period), j whole.
 * The j that leaves the ball nearest the speed it had, of those a cannon may have (CANNON): { j, life, speed }, or
 * null where there is none (a way too long for the fastest ball, or too short for the slowest).
 */
export function cannonTiming(len, speedWas, n, tau = 0) {
  if (!(len > 0) || !Number.isInteger(n) || n < 1 || n > CANNON.nMost || !(tau >= 0) || !Number.isFinite(tau)) return null;
  // A destination firing at tau also fires every 1/n before it. An earlier
  // shot (j < 0) is usable whenever the ball gets there after it launched.
  // Rounding a travel time can miss the nearest speed, so try every fit.
  const before = Math.floor(tau * n), longest = cannonLifeMost(n);
  const target = Number.isFinite(speedWas) ? speedWas : 0;
  let best = null;
  for (let i = 0; i <= CANNON.inAir; i++) {
    const j = i - before;
    const life = j / n + tau;
    if (j > CANNON.flights || life > longest) break;
    if (life < CANNON.lifeLeast) continue;
    const speed = len / life;
    if (speed < CANNON.speedLeast || speed > CANNON.speedMost) continue;
    if (!best || Math.abs(speed - target) < Math.abs(best.speed - target)) best = { j, life, speed };
  }
  return best;
}

/**
 * A cannon's way: { legs (draw-geom.js, flight), len, life (seconds a ball lasts), v (a ball's speed, a second),
 * every (seconds between two balls) }. `T`: the period.
 */
export function cannonWay(set, el, T = DRAW_PERIOD) {
  const len = el.speed * el.life;
  return { legs: flight(set, el.q, el.dir, len), len, life: el.life * T, v: el.speed / T, every: T / el.n };
}

/**
 * The balls of a cannon in the air at the time u: [{ s (how far along the way), k (the part of its life it has
 * had, 0 to 1), j (which ball) }], the oldest first. Into `out`.
 */
export function ballsAt(el, way, u, out = []) {
  out.length = 0;
  const D = way.every, S = way.life;
  const j1 = Math.floor(u / D - el.phase + 1e-9), j0 = Math.ceil((u - S) / D - el.phase + 1e-9);
  for (let j = j0; j <= j1; j++) {
    const age = u - (j + el.phase) * D;
    if (age < 0 || age >= S) continue;
    out.push({ s: Math.min(way.len, way.v * age), k: age / S, j });
  }
  return out;
}

/** The rings of a pulse at the time u: [{ rho (how wide), k (the part of its life) }]. */
export function ringsAt(el, u, T, out = []) {
  out.length = 0;
  const D = T / el.n, S = el.life * T, v = el.speed / T;
  const j1 = Math.floor(u / D - el.phase + 1e-9), j0 = Math.ceil((u - S) / D - el.phase + 1e-9);
  for (let j = j0; j <= j1; j++) {
    const age = u - (j + el.phase) * D;
    if (age < 0 || age >= S) continue;
    out.push({ rho: v * age, k: age / S, j });
  }
  return out;
}

/** A stroke's parts with how far along the stroke each begins: [{ part, s0, len }], and the whole length. */
export function strokeWay(kind, st) {
  const legs = [];
  let s = 0;
  for (const part of st.parts) { const len = runLength(kind, part.pts); legs.push({ part, s0: s, len }); s += len; }
  return { legs, len: s };
}
/** The beads of a stroke at the time u: [{ s (how far along), k (the part of the way) }]. A bead runs the stroke `speed` times a period, from its first point to its last. */
export function beadsAt(st, way, u, T, out = []) {
  out.length = 0;
  for (let i = 0; i < st.beads; i++) {
    const f = (st.speed * u) / T + i / st.beads, k = f - Math.floor(f);
    out.push({ s: k * way.len, k });
  }
  return out;
}
/** The point of a stroke the length s along it: { x, d, part }. */
export function alongStroke(kind, way, s) {
  let leg = way.legs[0];
  for (const l of way.legs) { if (s >= l.s0) leg = l; else break; }
  const p = leg.part.pts;
  let rest = Math.max(0, s - leg.s0);
  for (let i = 3; i + 2 < p.length; i += 3) {
    const a = [p[i - 3], p[i - 2], p[i - 1]], b = [p[i], p[i + 1], p[i + 2]], to = toward(kind, a, b);
    if (!to.d) continue;
    if (rest <= to.s || i + 5 >= p.length) return { x: step(kind, a, to.d, Math.min(rest, to.s)), d: heading(kind, a, to.d, Math.min(rest, to.s)), part: leg.part };
    rest -= to.s;
  }
  const a = [p[0], p[1], p[2]];
  return { x: a, d: someDir(kind, a), part: leg.part };
}

// ---- Solve -------------------------------------------------------------------------------------------------------
/**
 * How far the state (x, d) is from the state (y, e), read at x: [along d, across it to the left, the turn from d to
 * e]. The last one is right where the two points are one, and that is where it is driven to.
 */
function offBy(kind, x, d, y, e) {
  const to = toward(kind, x, y), n = left(kind, x, d), ip = kind === 'H' ? mink : dot3;
  const along = to.d ? to.s * ip(to.d, d) : 0, across = to.d ? to.s * ip(to.d, n) : 0;
  return [along, across, Math.atan2(ip(e, n), ip(e, d))];
}

/**
 * Where the ball of a cannon stood at (q, d) ends after the length len, against the nearest copy of that cannon:
 * { off: [along, across, turn], gap (one number: how far off, the turn counted as a length by `reach`), hv (the
 * value of the symmetry that carries the cannon to that copy, as the piece has the cannon), hvs, legs }.
 * `hvs`: that value, and those of the other copies that the ball comes in at (closedWithin). A cannon that stands on a
 * mirror and is aimed along it has two copies in every place, one of them the other's mirror image, and a mirror may
 * turn time round or shift it. Which of the two is the nearer is the last digit's word. (Until Fri 25 Dec 2026 that
 * one alone was asked: 19 of 300 cannons that Solve closed on ∗432 under t6.r3.r3.r3 stood open once they were laid again.)
 * The cannon may stand in any copy: it is taken into the piece first, and its way is the way from there (the
 * picture of a way under a symmetry is the way of the picture).
 * `locate`: tc-kernel.js, tcLocate on the set's tc.
 */
export function closing(set, locate, q, d, len, reach = 1) {
  const kind = set.kind, N = set.N || 1, mulT = set.mul;
  // (the cannon as the piece has it, and as each piece next door has it: one of them is the nearest to where the ball ends)
  const loc = locate(fixPoint(kind, q)), q0 = fixPoint(kind, apply3(loc.f, q)), d0 = fixDir(kind, q0, apply3(loc.f, d)) || someDir(kind, q0);
  const legs = flight(set, q0, d0, len), end = alongFlight(kind, legs, len), last = legs[legs.length - 1];
  let best = null;
  const ends = [];
  const look = (g, gv) => {
    const y = g ? fixPoint(kind, apply3(g, q0)) : q0, e = g ? fixDir(kind, y, apply3(g, d0)) || d0 : d0;
    const off = offBy(kind, end.x, end.d, y, e), at = { off, gap: Math.hypot(off[0], off[1], reach * off[2]), gv };
    ends.push(at);
    if (!best || at.gap < best.gap) best = at;
  };
  look(null, 0);
  for (const wl of set.walls) look(wl.g, wl.vi);
  const valueOf = (gv) => (mulT ? mulT[last.hv * N + gv] : 0), within = closedWithin(set, len), hv = valueOf(best.gv);
  const hvs = [...new Set([hv, ...ends.filter((at) => at.gap <= within).map((at) => valueOf(at.gv))])];
  return { off: best.off, gap: best.gap, hv, hvs, legs };
}

/**
 * The step δ with (A + λ·scale) δ = b for a symmetric 3×3 A (JᵀJ), taken along A's own directions: a direction A
 * says nothing about (the place of a cannon across its aim, on a plane where every line of that heading closes) is
 * left alone, so that the step is the least one that does the work.
 */
function dampedStep(A, b, lam) {
  // (A's own directions and their weights, by Jacobi's turns)
  const a = [[A[0], A[1], A[2]], [A[3], A[4], A[5]], [A[6], A[7], A[8]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (!(off > 1e-300)) break;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (!(Math.abs(a[p][q]) > 1e-300)) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - sn * akq; a[k][q] = sn * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - sn * aqk; a[q][k] = sn * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - sn * vkq; v[k][q] = sn * vkp + c * vkq; }
    }
  }
  const w = [a[0][0], a[1][1], a[2][2]], top = Math.max(w[0], w[1], w[2]);
  if (!(top > 0)) return null;
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (!(w[i] > 1e-10 * top)) continue;
    const along = v[0][i] * b[0] + v[1][i] * b[1] + v[2][i] * b[2], k = along / (w[i] * (1 + lam));
    out[0] += k * v[0][i]; out[1] += k * v[1][i]; out[2] += k * v[2][i];
  }
  return out;
}

/**
 * How exactly the piece's walls make a group: the most that two ways round to one copy differ by, as a length. Most
 * surfaces have their symmetries to the last digit. One whose shape a solver worked out (a surface with handles)
 * has them to a part in a million, or in ten thousand: on `oooo` a wall's symmetry and its mate's undo one another
 * to 8·10⁻⁵ only, and a way folded through twenty walls comes back that far from where the plane itself has it.
 * What counts as closed there cannot be finer than the surface.
 */
const defectKept = new WeakMap();
export function pieceDefect(set) {
  const kept = defectKept.get(set);
  if (kept !== undefined) return kept;
  const kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1, p0 = fixPoint(kind, set.p0);
  // (a second point, off the first: a turn about the first is then told from no move at all)
  const p1 = fixPoint(kind, step(kind, p0, someDir(kind, p0), 0.3 * unit));
  const key = (y) => `${Math.round((y[0] / unit) * 1e3)},${Math.round((y[1] / unit) * 1e3)},${kind === 'E' ? 0 : Math.round(y[2] * 1e3)}`;
  const seen = new Map([[key(p0), I3]]);
  let worst = 0;
  const look = (H) => {
    const y = fixPoint(kind, apply3(H, p0)), k = key(y), was = seen.get(k);
    if (!was) { seen.set(k, H); return; }
    const e = dist(kind, fixPoint(kind, apply3(H, p1)), fixPoint(kind, apply3(was, p1)));
    if (e < 1e-2 * unit) worst = Math.max(worst, e, dist(kind, y, fixPoint(kind, apply3(was, p0))));
  };
  for (const a of set.walls) look(a.g);
  for (const a of set.walls) {
    if (a.gInv) look(mul3(a.g, a.gInv));
    for (const b of set.walls) look(mul3(a.g, b.g));
  }
  defectKept.set(set, worst);
  return worst;
}

/** How near a ball must come in for its way to count as closed, by the length of the way (1 for a shorter one). */
export const CLOSED_TOL = 1e-5;
/** The same as a length on this surface, for a way of the length len: no finer than the surface's own symmetries. */
export function closedWithin(set, len) {
  const unit = set.kind === 'E' ? (set.scale || 1) : 1;
  return Math.max(CLOSED_TOL, 20 * pieceDefect(set) / unit) * Math.max(unit, len);
}

/**
 * Whether any way closes on this surface. A ball's way closes along a line that a symmetry slides along itself, and
 * a flat pattern round one centre (a rosette: turns about the centre, mirrors through it) has no slide. There a
 * ball never comes in at a copy of its cannon along that copy's aim, wherever the cannon stands, and Solve has
 * nothing to do for it. Told by whether every wall's symmetry leaves one common point where it is.
 */
const slideKept = new WeakMap();
export function closesSomewhere(set) {
  if (set.kind !== 'E') return true;
  const kept = slideKept.get(set);
  if (kept !== undefined) return kept;
  // the point c that every symmetry (x → A x + t) moves the least: Σ (A − 1)ᵀ(A − 1) c = −Σ (A − 1)ᵀ t
  let m00 = 0, m01 = 0, m11 = 0, v0 = 0, v1 = 0;
  const rows = [];
  for (const wl of set.walls) {
    const g = wl.g, a = g[0] - 1, b = g[1], c = g[3], d = g[4] - 1, tx = g[2], ty = g[5];
    rows.push([a, b, c, d, tx, ty]);
    m00 += a * a + c * c; m01 += a * b + c * d; m11 += b * b + d * d;
    v0 -= a * tx + c * ty; v1 -= b * tx + d * ty;
  }
  // (where M says nothing about one direction, the line of a lone mirror, the point is left at 0 along it)
  const tr = m00 + m11, det = m00 * m11 - m01 * m01;
  let cx = 0, cy = 0;
  if (det > 1e-12 * tr * tr) { cx = (m11 * v0 - m01 * v1) / det; cy = (m00 * v1 - m01 * v0) / det; }
  else if (tr > 1e-300) {
    let ex = m00, ey = m01;
    if (m11 > m00) { ex = m01; ey = m11; }
    const n = Math.hypot(ex, ey) || 1, k = ((ex / n) * v0 + (ey / n) * v1) / tr;
    cx = k * ex / n; cy = k * ey / n;
  }
  let off = 0;
  for (const [a, b, c, d, tx, ty] of rows) off = Math.max(off, Math.hypot(a * cx + b * cy + tx, c * cx + d * cy + ty));
  const closes = off > 1e-9 * (set.scale || 1);
  slideKept.set(set, closes);
  return closes;
}

/**
 * The copies of the piece whose own point lies within `walk` of the piece's: [{ G, y (where G puts the piece's
 * point), d (how far that is), back (G turns time round, under the assignment that is on) }], the piece itself
 * first. Breadth first through the walls, each copy once (told by
 * where it puts the piece's point), no more than `most` of them. Kept with the piece: Solve asks again for every
 * cannon, and for a wider `walk` only where the nearer copies closed nothing.
 */
const copiesKept = new WeakMap();
function copiesNear(set, walk, most = 4000) {
  const kept = copiesKept.get(set);
  if (kept && (kept.walk >= walk || kept.full)) return kept.list;
  const kind = set.kind, walls = set.walls, p0 = fixPoint(kind, set.p0), list = [{ G: I3, y: p0, d: 0, back: false }];
  const key = (y) => `${Math.round(y[0] * 1e5)},${Math.round(y[1] * 1e5)},${Math.round(y[2] * 1e5)}`;
  const seen = new Set([key(p0)]);
  // (which walls turn time round: a copy does, where an odd number of the walls on the way to it do)
  const vals = set.on && set.tc ? set.tc.vals : null, turns = walls.map((wl) => !!(vals && vals[wl.vi] && vals[wl.vi].r));
  let layer = [list[0]], full = true;
  while (layer.length) {
    const next = [];
    for (const at of layer) {
      for (let i = 0; i < walls.length; i++) {
        const H = mul3(at.G, walls[i].g), y = fixPoint(kind, apply3(H, p0)), k = key(y);
        if (seen.has(k)) continue;
        seen.add(k);
        const d = dist(kind, p0, y);
        if (!(d <= walk)) { full = false; continue; }
        if (list.length >= most) { full = false; continue; }
        const c = { G: H, y, d, back: at.back !== turns[i] };
        next.push(c); list.push(c);
      }
    }
    layer = next;
  }
  copiesKept.set(set, { walk, list, full: full && list.length < most });
  return list;
}

/**
 * Newton's steps, damped the way Levenberg and Marquardt damp them, on a residual of three numbers in any number of
 * unknowns: from z0, each step taken only if it brings the residual nearer nothing. With more unknowns than three
 * the step is the least one that does the work (δ = S²Jᵀy with (JS²Jᵀ)(1 + λ) y = −r; `S`: what a step of each
 * unknown counts for), so a cannon is moved to the nearest place where its way closes, and no farther along it.
 * `resid(z)`: { r: [3 numbers], ... } or null where z stands for nothing; `hOf(z)`: the small steps the slopes are
 * read from. Gives { ok, z, f (the last residual), steps: [{ z, f }] (z0's first) }.
 */
function newton(resid, z0, hOf, S, { most = 40, tol = 1e-9 } = {}) {
  const n = z0.length;
  let z = z0.slice(), f = resid(z);
  if (!f) return { ok: false, z, f: null, steps: [] };
  const steps = [{ z: z.slice(), f }];
  let lam = 1e-3, ok = false;
  for (let it = 0; it < most; it++) {
    const g0 = len3(f.r);
    if (g0 < tol) { ok = true; break; }
    // (how the end moves with each unknown, from a small step either way)
    const J = new Array(3 * n), hs = hOf(z);
    let bad = false;
    for (let k = 0; k < n; k++) {
      const zp = z.slice(), zm = z.slice();
      zp[k] += hs[k]; zm[k] -= hs[k];
      const fp = resid(zp), fm = resid(zm);
      if (!fp || !fm) { bad = true; break; }
      for (let i = 0; i < 3; i++) J[n * i + k] = (fp.r[i] - fm.r[i]) / (2 * hs[k]);
    }
    if (bad) break;
    const A = new Array(9).fill(0), b = [-f.r[0], -f.r[1], -f.r[2]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let sum = 0; for (let k = 0; k < n; k++) sum += J[n * i + k] * S[k] * S[k] * J[n * j + k]; A[3 * i + j] = sum; }
    let moved = false;
    for (let tries = 0; tries < 12 && !moved; tries++) {
      const y = dampedStep(A, b, lam);
      if (y) {
        const zn = z.slice();
        for (let k = 0; k < n; k++) zn[k] += S[k] * S[k] * (J[k] * y[0] + J[n + k] * y[1] + J[2 * n + k] * y[2]);
        const fn = resid(zn);
        if (fn && len3(fn.r) < g0) { z = zn; f = fn; lam = Math.max(1e-9, lam / 4); moved = true; break; }
      }
      lam *= 6;
    }
    if (!moved) break;
    steps.push({ z: z.slice(), f });
  }
  if (!ok && len3(f.r) < 30 * tol) ok = true;               // (the last digits of a long way: as near as the numbers go)
  return { ok, z, f, steps };
}

// Solve and reload must use the same offset, including for callers without a card.
// (`at`: the value of the copy the cannon was drawn in. Null where the symmetry turns time round: copyLag.)
function firingOffset(set, hv, at = 0) {
  return copyLag(set.on ? set.tc : null, hv, at);
}

/**
 * Solve for one cannon: its place moved, its aim turned and the ball's way made longer or shorter, until the ball
 * comes in at a copy of the cannon along that copy's own aim. Then the speed, so that it comes in as that copy
 * fires.
 *
 * A way that closes is a line that a symmetry of the surface slides along itself: the axis of a slide of the
 * hyperbolic plane, any line along a slide of the flat plane, a glide's own line, on a sphere the equator of a turn
 * (and any great circle, once round). So the copies of the cannon near where the ball goes are looked at one by
 * one, the nearest to what he drew first (the copy the aim points at, about as far as the ball flies). For each, the
 * cannon is first aimed at that copy, and then Newton's steps, damped the way Levenberg and Marquardt damp them,
 * move it until the ball arrives there along the copy's aim: on the plane itself, where the ball's line is not
 * folded and nothing jumps as a step is taken. Of the ways that close, the one that asks the least of the cannon as
 * he stood it is taken: moved no farther than its ball flies or the next copy stands, where such a way is; on a
 * surface that runs out without end (a funnel, a cusp) the nearest way that closes at all, however far. (Until Sun 13 Dec 2026 the steps were taken on the folded way, against whichever copy was
 * nearest the ball's end, from five lengths, and the cannon moved across its aim only: a short cannon on a surface
 * whose shortest closed way is long had no closed way within reach. Of 1120 cannons stood at random on 28 surfaces
 * 798 were closed, 8 of 40 on `ooo`.)
 *   { ok, steps: [{ q, dir, len, gap }] (as he stood it, then as it was aimed, then each of Newton's steps), el (the
 *     cannon as solved; the one given where it failed), gap, why }
 * `tauOf(gv, hv)`: the part of the period by which the copy that the symmetry of the value gv carries the cannon to
 * fires later than the cannon, which was drawn in a copy of the value hv (copyLag; 0 where no offset is on, null
 * where that symmetry turns time round: such a copy is not looked at, and a way that ends on one is not taken).
 */
export function solveCannon(set, locate, el, T = DRAW_PERIOD, { tauOf = (gv, hv) => firingOffset(set, gv, hv), most = 40, tol = 1e-9, tries = 72, runs = 520 } = {}) {
  const kind = set.kind, q0 = el.q, d0 = el.dir, len0 = el.speed * el.life, unit = kind === 'E' ? (set.scale || 1) : 1;
  // (the turn counts as a length by how far a turn of the aim moves the end of the way)
  const reach = Math.max(0.05 * unit, Math.min(4 * unit, kind === 'E' ? len0 : kind === 'H' ? Math.sinh(Math.min(len0, 3)) : Math.abs(Math.sin(len0)) + 0.2));
  const n0 = left(kind, q0, d0);
  // z: the place moved by z[0] across the aim and z[1] along it, the aim turned by z[2], the way z[3] long
  const state = (z) => {
    const rho = Math.hypot(z[0], z[1]);
    if (!(rho > 1e-15)) return { q: q0, d: turned(kind, q0, d0, z[2]), len: z[3] };
    const v = [(z[0] * n0[0] + z[1] * d0[0]) / rho, (z[0] * n0[1] + z[1] * d0[1]) / rho, (z[0] * n0[2] + z[1] * d0[2]) / rho];
    const q = fixPoint(kind, step(kind, q0, v, rho)), hv = fixDir(kind, q, heading(kind, q0, v, rho)) || d0;
    // (the aim carried along with the place, at the angle it stood at to the way there, then turned)
    return { q, d: turned(kind, q, hv, z[2] - Math.atan2(z[0], z[1])), len: z[3] };
  };
  // (where the ball ends on the plane itself, against the copy G of the cannon)
  const residOf = (G) => (z) => {
    const s = state(z);
    if (!(s.len > 1e-6 * unit)) return null;
    const x = fixPoint(kind, step(kind, s.q, s.d, s.len)), dx = fixDir(kind, x, heading(kind, s.q, s.d, s.len));
    const y = G === I3 ? s.q : fixPoint(kind, apply3(G, s.q)), e = G === I3 ? s.d : fixDir(kind, y, apply3(G, s.d));
    if (!dx || !e) return null;
    const off = offBy(kind, x, dx, y, e);
    return { r: [off[0], off[1], reach * off[2]], s };
  };
  const hOf = (z) => [1e-6 * unit, 1e-6 * unit, 1e-6 / (1 + (kind === 'H' ? Math.sinh(Math.min(Math.abs(z[3]), 12)) : Math.abs(z[3]) / unit)), 1e-6 * unit];
  const S = [1, 1, unit / reach, 2];
  const costOf = (z) => Math.hypot(z[0], z[1]) + reach * Math.abs(wrapPi(z[2])) + 0.25 * Math.abs(z[3] - len0);
  const stood = closing(set, locate, q0, d0, len0, reach);
  const first = { q: q0, dir: d0, len: len0, gap: Math.hypot(stood.off[0], stood.off[1], reach * stood.off[2]) };
  const fail = (why) => ({ ok: false, steps: [first], el, gap: first.gap, why });
  if (!(len0 > 0)) return fail('the ball goes nowhere');
  if (!closesSomewhere(set)) return fail('no way closes on this surface');

  // -- the copies to try, nearer ones first; farther ones only where none of the nearer closes
  let next = 0;
  for (const wl of set.walls) next = Math.max(next, dist(kind, set.p0, wl.w));
  const span = Math.max(set.span || 0, 0.5 * unit), off0 = dist(kind, set.p0, q0);
  const fars = kind === 'S' ? [Math.PI + 1e-9] : kind === 'E' ? [Math.max(2.6 * len0, 3 * span), Math.max(5 * len0, 6 * span), Math.max(8 * len0, 12 * span)] : [Math.max(2.6 * len0, 1.5 * span, 2.4), Math.max(4 * len0, 2.5 * span, 4.4), Math.max(3.5 * span, 6.4)];
  // (how far the cannon may be moved: no farther than the ball flies, or than the next copy stands)
  const mostShift = Math.max(len0, span, 0.6 * unit);
  const near = [], farOff = [];
  let lookedAt = 0;
  for (let pass = 0; pass < fars.length && !near.length && lookedAt < runs; pass++) {
    const far = fars[pass], cands = [];
    if (kind === 'S' && pass === 0) cands.push({ G: I3, z: [0, 0, 0, 2 * Math.PI], est: 0.25 * Math.abs(2 * Math.PI - len0) });   // (once round, back to the cannon itself)
    for (const c of copiesNear(set, far + 2 * off0 + next)) {
      if (c.G === I3 || c.back || c.d > far + 2 * off0) continue;
      const y = fixPoint(kind, apply3(c.G, q0)), to = toward(kind, q0, y);
      if (!to.d || to.s > far || (pass > 0 && to.s <= fars[pass - 1])) continue;       // (too far, or looked at in the pass before)
      const turn = angleTo(kind, q0, d0, to.d);
      cands.push({ G: c.G, z: [0, 0, turn, to.s], est: reach * Math.abs(turn) + 0.25 * Math.abs(to.s - len0) });
    }
    cands.sort((u, v) => u.est - v.est);
    // (the likeliest `tries` of them; where none of those closes, the rest in turn, and a few past the first that does)
    let firstAt = -1;
    for (let i = 0; i < cands.length && lookedAt < runs; i++) {
      if (i >= tries && firstAt >= 0 && i > firstAt + 8) break;
      lookedAt++;
      const run = newton(residOf(cands[i].G), cands[i].z, hOf, S, { most, tol });
      if (!run.ok || !(run.z[3] > 1e-6 * unit)) continue;
      const way = { run, cost: costOf(run.z) };
      if (Math.hypot(run.z[0], run.z[1]) > mostShift) { farOff.push(way); continue; }
      near.push(way);
      if (firstAt < 0) firstAt = i;
    }
  }
  // -- of the ways that close, the one that asks the least; it has to close as the piece folds it too
  near.sort((u, v) => u.cost - v.cost);
  farOff.sort((u, v) => u.cost - v.cost);
  // (the way as the piece folds it, wall after wall: the one that is drawn)
  const foldResid = (z) => {
    const s = state(z);
    if (!(s.len > 1e-6 * unit)) return null;
    const c = closing(set, locate, s.q, s.d, s.len, reach);
    return { r: [c.off[0], c.off[1], reach * c.off[2]], s, c };
  };
  let untimed = 0;
  for (const w of [...near.slice(0, 8), ...(near.length ? [] : farOff.slice(0, 8))]) {
    let s = w.run.f.s, c = closing(set, locate, s.q, s.d, s.len, reach);
    if (!(c.gap <= closedWithin(set, s.len))) continue;
    // On a surface whose symmetries are right to a part in a million only, the folded way ends that far (times the
    // walls it went through) from where the plane has it. A few steps more, on the folded way itself, close that.
    if (c.gap > 1e-9 * Math.max(unit, s.len)) {
      const fine = newton(foldResid, w.run.z, hOf, S, { most: 12, tol });
      if (fine.ok && fine.f.c.gap < c.gap && fine.z[3] > 1e-6 * unit) { s = fine.f.s; c = fine.f.c; }
    }
    const steps = w.run.steps.map((st) => ({ q: st.f.s.q, dir: st.f.s.d, len: st.f.s.len, gap: len3(st.f.r) }));
    if (first.gap > steps[0].gap) steps.unshift(first);
    // the cannon as solved: stood in the piece again, and timed
    const back = restand(set, locate, el, s.q, s.d);
    // (the ball comes in as the copy fires: after a whole number of the times between two balls, and the copy's own
    // offset; as near the speed he gave it as a cannon may have. A way no such time fits is not this cannon's.)
    let timed = null, lags = 0;
    for (const hv of c.hvs) {
      const lag = tauOf(hv, back.hv);
      if (lag === null) continue;
      lags++;
      const fit = cannonTiming(s.len, el.speed, el.n, lag);
      if (fit && !(timed && Math.abs(timed.speed - el.speed) <= Math.abs(fit.speed - el.speed))) timed = { ...fit, hv };
    }
    if (!lags) continue;
    if (!timed) { untimed++; continue; }
    const { life, speed, hv } = timed;
    const solved = { ...back, life, speed, closed: { len: s.len, legs: c.legs.length, gap: c.gap, hv } };
    return { ok: true, steps, el: solved, gap: c.gap, why: '', moved: Math.hypot(w.run.z[0], w.run.z[1]) };
  }
  return fail(untimed ? 'No valid flight time found for the paths tried.' : 'No closed path found near this aim.');
}

/**
 * A folded thing stood at the point q with the heading d, both given as the copy it stands in has them (q need not
 * lie in the piece): the thing in the piece again, with the symmetry and the value of the copy it is in now.
 */
export function restand(set, locate, el, q, d) {
  const kind = set.kind, N = set.N || 1, loc = locate(fixPoint(kind, q));
  const q1 = fixPoint(kind, apply3(loc.f, q)), dir = fixDir(kind, q1, apply3(loc.f, d)) || someDir(kind, q1);
  return { ...el, q: q1, dir, h: mul3(el.h, loc.g), hv: set.mul ? set.mul[el.hv * N + loc.vi] : 0 };
}

/**
 * What the way of a folded cannon closes on, or null where it does not close: the ball comes in at a copy of the
 * cannon along that copy's aim, and at a moment that copy fires. { len, legs, gap, hv }. Worked out from the cannon
 * and the piece alone, so that a cannon is closed for as long as it is, and no longer: another shape of the surface
 * or another assignment of "Time + Color" opens it again.
 */
export function closedOf(set, locate, el) {
  const len = el.speed * el.life;
  if (!(len > 0)) return null;
  const c = closing(set, locate, el.q, el.dir, len, 1);
  if (!(c.gap <= closedWithin(set, len))) return null;
  // (the cannon as the piece has it: `closing` took it there, and its own value went with it)
  const N = set.N || 1, at = set.mul ? set.mul[(el.hv || 0) * N + locate(fixPoint(set.kind, el.q)).vi] : 0;
  for (const hv of c.hvs) {
    const tau = firingOffset(set, hv, at);
    if (tau === null) continue;
    const k = (el.life - tau) * el.n, whole = Math.round(k);
    if (!Number.isFinite(k) || Math.abs(k - whole) > 1e-6 * Math.max(1, Math.abs(k))) continue;
    return { len, legs: c.legs.length, gap: c.gap, hv };
  }
  return null;
}

/**
 * How far the drawing is from closing: { wheels: [{ id, seam }], cannons: [{ id, gap, closed, never }], worst }. A
 * wheel's seam counts in a loop only (free, any speed will do); a cannon on a surface where no way closes (`never`)
 * has nothing open.
 */
export function gapsOf(items, set, locate, loop) {
  const wheels = [], cannons = [], beads = [];
  let worst = 0;
  for (const it of items) {
    if (it.type === 'wheel') { const seam = loop ? Math.abs(wheelSeam(it)) : 0; wheels.push({ id: it.id, seam }); worst = Math.max(worst, seam * it.r); }
    if (it.type === 'stroke' && it.beads > 0) { const off = loop ? Math.abs(it.speed - Math.round(it.speed)) : 0; beads.push({ id: it.id, seam: off }); worst = Math.max(worst, off); }
    if (it.type === 'cannon') {
      if (it.closed) { cannons.push({ id: it.id, gap: it.closed.gap || 0, closed: true }); continue; }
      if (!closesSomewhere(set)) { cannons.push({ id: it.id, gap: 0, closed: false, never: true }); continue; }
      const c = closing(set, locate, it.q, it.dir, it.speed * it.life, 1);
      cannons.push({ id: it.id, gap: c.gap, closed: false });
      worst = Math.max(worst, c.gap);
    }
  }
  return { wheels, cannons, beads, worst };
}
