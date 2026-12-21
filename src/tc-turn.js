// tc-turn.js — the film run backwards ("Time + Color" with a time reversal): its times and its colours. Pure.
//
// A value of the assignment may turn time round (tc-kernel.js). The law then asks of a copy g · piece whose value
// turns it:     ink(g x, s) = σ(g) · ink(x, τ(g) − s),
// the home copy's film run backwards. A fluid does not run backwards: it loses its motion to friction and its ink to
// mixing whichever way a film of it is shown. A film of it does. So the engine (fluid-turn-gl.js) runs one fluid
// forwards, keeps one period of it as a film, and shows that film in the copies that run backwards, each place y of
// such a copy having what the place ρ⁻¹ y showed at the time τ(ρ) − s, with ρ one symmetry that turns time round
// (tc-kernel.js, tcTurnOf). The film is shown and never laid into the fluid's ink ("The seam", below).
//
// The film is periodic where the fluid has settled, so of the times τ − s + k T the one read is the last that has
// been: s − lag, with lag = (2 s − τ) mod T. The lag grows twice as fast as the clock and comes round to nothing twice
// in a period, at the moments s = τ/2 and τ/2 + T/2: there a copy that runs backwards shows its partner as it is now,
// and the two sides of a mirror that turns time round agree. A fluid that never quite repeats makes the film jump
// where the lag comes round; the first TURN_FADE of lag after it the film of one period before is shown too, less
// and less of it.

/** How many walls of the surface's own piece the walk of a turn may have (fluid-turn-gl.js keeps them in a shader's arrays). */
export const TURN_MAX_WALLS = 40;
/** How many pictures of the fluid are kept in a period. Between two of them the ink is carried along the film's own flow. */
export const TURN_SHOTS = 36;
/** How much lag the film takes to change over where its time comes round (seconds of the film). */
export const TURN_FADE = 0.4;
/** How far past the newest picture the film may be read: the ink is carried on along the flow (seconds). */
export const TURN_AHEAD = 0.06;

/** The time between two kept pictures (seconds), and how many places the ring has. */
export const turnEvery = (period) => period / TURN_SHOTS;
export const turnSlots = (period) => TURN_SHOTS + Math.ceil(TURN_FADE / turnEvery(period)) + 3;
/** How much film must be kept before a copy can be shown backwards at every moment (seconds). */
export const turnNeed = (period) => period + TURN_FADE + turnEvery(period);

/** How long ago the film's time for the clock `s` was: (2 s − τ) mod T, in [0, T). */
export function turnLag(clock, tau, period) {
  const x = (2 * clock - tau) % period;
  return x < 0 ? x + period : x;
}

/**
 * What a copy that runs backwards shows at the clock's time: the film at `at`, and by `w2` of it the film one period
 * before (`at2`), while the lag has just come round. `tau`: the turn's own time, at · part (seconds).
 */
export function turnTimes(clock, tau, period) {
  const lag = turnLag(clock, tau, period), at = clock - lag, x = lag / TURN_FADE;
  return { lag, at, at2: at - period, w2: x < 1 ? 1 - x * x * (3 - 2 * x) : 0 };
}

/**
 * Which two kept pictures stand round the time `at`: { a, b, mix, da, db } with a and b places in the ring (a the
 * earlier), mix how far from a to b, and da = at − (a's time), db = (b's time) − at in seconds, the ways along which
 * the ink is carried from each. Past the newest picture by up to `ahead` the last two are given, with mix over 1 and
 * db below 0: the ink is carried on from the newest. Null where the ring does not hold the time.
 * `times[k]`: when the picture at the place k was taken; `newest`: the place of the last one; `count`: how many are kept.
 */
export function turnBracket(times, newest, count, at, ahead = TURN_AHEAD) {
  if (count < 2 || newest < 0) return null;
  const n = times.length, oldest = (newest - count + 1 + 2 * n) % n;
  if (!(at >= times[oldest]) || !(at <= times[newest] + ahead)) return null;
  let a = (newest - 1 + n) % n;
  if (at <= times[newest]) {
    for (let i = count - 2; i >= 0; i--) {
      const k = (oldest + i) % n;
      if (times[k] <= at) { a = k; break; }
    }
  }
  const b = (a + 1) % n, span = times[b] - times[a];
  return { a, b, mix: span > 1e-9 ? (at - times[a]) / span : 1, da: at - times[a], db: times[b] - at };
}

const hueOf = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!(d > 1e-4)) return null;
  const h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h / 6) % 1 + 1) % 1;
};

/**
 * How a turn that moves the colours changes an ink, as jets.js recolours a stroke (tcRecolour): the ink nearest in
 * hue to the colour c takes the hue of the colour perm[c]. [[hue of c, how far its hue is turned]…], in turns of the
 * colour wheel; null where the turn moves no colour. `inkOf(n, c)`: the ink of the colour c of n (jets.js, tcInk).
 */
export function turnHues(n, perm, inkOf) {
  if (!(n > 1) || !perm || typeof inkOf !== 'function') return null;
  const hues = [];
  for (let c = 0; c < n; c++) {
    const k = inkOf(n, c);
    hues.push(hueOf(0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2])));
  }
  const out = [];
  for (let c = 0; c < n && out.length < 8; c++) {
    const to = perm[c];
    if (hues[c] === null) continue;
    const shift = to === c || hues[to] === null || hues[to] === undefined ? 0 : ((hues[to] - hues[c]) % 1 + 1) % 1;
    out.push([hues[c], shift]);
  }
  return out.some((h) => h[1] !== 0) ? out : null;
}

/**
 * The turn of a piece of the fluid where the engine can work it (fluid-turn-gl.js), or null: a flat torus whose turn
 * is a whole shuffle of it, or a piece of the hyperbolic plane with walls. A sphere, a frieze and a rosette keep the
 * reversal in their sources alone.
 */
export function turnFor(domain) {
  const t = domain && domain.tc && domain.tc.turn ? domain.tc.turn : null;
  if (!t) return null;
  if (domain.kind === 'E') return !domain.frieze && !domain.rosette && t.flat && t.lat ? t : null;
  if (domain.kind === 'H') return t.kind === 'H' && Array.isArray(domain.walls) && domain.walls.length ? t : null;
  return null;
}

// The seam. A copy that runs forwards and one that runs backwards agree at the wall between them only where the fluid
// there is the same before and after the turn's moment: a puff that reaches the wall at the time s₀ is next seen
// leaving it at τ − s₀, and across a cut that no mirror stands on the two sides are not even of the same place. A
// picture that gave each side its own ink alone was cut at every such wall (his screenshots of Sun 20 Dec 2026: "some
// hard transition, which I think is a discontinuity, so this looks unphysical").
//
// So the fluid and its film are two exposures of one fluid, both of them at every place, and the picture has
//   - each side's own ink whole: the fluid's in a copy that runs forwards, the film's in one that runs backwards;
//   - the other's ink under it, all of it at the seam and less with the way in, none from TURN_REACH on;
//   - within TURN_ZONE of the seam, where the two sides change over, the two by halves at the seam itself
// (fluid-shaders-common.js, turnOver, has the sum). No ink ends at the seam: a jet that crosses it thins out over the
// reach, and the same jet run backwards comes to meet it. With `a` whose side a place is on (0 the fluid's, 1 the
// film's, a half on the seam) and `v` how much of the other's ink it still shows (1 on the seam),
//     a(ρ y) = 1 − a(y),      v(ρ y) = v(y),
// so the picture keeps the law at every place: what a copy that runs backwards shows is what its partner showed at
// the turn's own time. The band where both are shown looks the same played either way; on a mirror that turns time
// round it is a fluid and its own image run backwards.
// The fluid itself is left out of this: no ink of the film is ever laid into it. (It was, until Sun 20 Dec 2026, and
// ink that the flow then carried from a copy that runs backwards into one that runs forwards was filmed again,
// turned and recoloured again, and never left: stripes at a wall that grew by one in every period.)
//
// `a` and `v` go by the distance to the seam, which is the same at a place and at every copy of it. The seam is the
// sides of the surface's own piece across which time turns round, in every copy near the piece: turnSeams lists them
// in the piece's own frame, where the mark's walk ends (fluid-turn-gl.js).

/** How many sides of the seam the mark is told: the nearest to the piece. */
export const TURN_SEAM_MAX = 96;
/**
 * How wide the zone is where the two sides change over: so many nozzle radii to each side of the seam, and never
 * more than so much of the way from the seam to the middle of a copy.
 */
export const TURN_ZONE = Object.freeze({ radii: 1.5, depth: 0.5 });
/**
 * How far from the seam the other side's ink is still shown, under the side's own: so much of the way from the seam
 * to the middle of a copy (and never less than the zone). Past it a copy shows its own ink alone.
 */
export const TURN_REACH = Object.freeze({ depth: 0.75 });

const mink = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const mul3r = (A, B) => {
  const C = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j];
  return C;
};
const app3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The inverse of a motion of the model, by rows: of the plane (with its slide in the third column) or of the hyperboloid. */
function invMotion(H, M) {
  if (H) return [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
  const det = M[0] * M[4] - M[1] * M[3] || 1, a = M[4] / det, b = -M[1] / det, c = -M[3] / det, d = M[0] / det;
  return [a, b, -(a * M[2] + b * M[5]), c, d, -(c * M[2] + d * M[5]), 0, 0, 1];
}
/** How far the point x is from a side of the seam: a line from m along e over [lo, hi] (n: across it, on the hyperboloid). */
function sideDist(H, sd, x) {
  let t, h2;
  if (H) {
    const s = mink(x, sd.n), ratio = mink(x, sd.e) / Math.max(1e-300, -mink(x, sd.m));
    t = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, ratio)));
    const dt = t - Math.max(sd.lo, Math.min(sd.hi, t)), ch = s * s / (1 + Math.sqrt(1 + s * s)), sh = Math.sinh(0.5 * dt);
    // (cosh d − 1 = (cosh h − 1) cosh Δ + (cosh Δ − 1), each from what is small in it)
    const cd = 2 * sh * sh;
    return 2 * Math.asinh(Math.sqrt(0.5 * (ch * (1 + cd) + cd)));
  }
  const vx = x[0] - sd.m[0], vy = x[1] - sd.m[1];
  t = vx * sd.e[0] + vy * sd.e[1];
  h2 = vx * vx + vy * vy - t * t;
  const dt = t - Math.max(sd.lo, Math.min(sd.hi, t));
  return Math.sqrt(Math.max(0, h2) + dt * dt);
}

/**
 * The seam near the surface's own piece, in the piece's frame (a turn's own: tc-kernel.js, tcTurnOf):
 *   { n, data, reach, depth, sides }
 *   data    twelve numbers a side, for the mark's shader: (n or 0, lo), (m, hi), (e, 0), each three and one
 *   sides   the same as { m, e, n, lo, hi }: the side runs from m along e, from lo to hi of it
 *   reach   how far from p0 the piece goes;  depth: how far from the seam its middle is (the zone is held under it)
 * `zone`: how far from the seam the mark asks (the sides farther than that from every place of the piece are left out).
 * Null where the turn has no walls.
 */
export function turnSeams(turn, zone = 0, most = TURN_SEAM_MAX) {
  const walls = turn && Array.isArray(turn.walls) ? turn.walls : null;
  if (!walls || !walls.length || !turn.p0) return null;
  const H = turn.kind === 'H', FAR = 12;
  const p0 = H ? [turn.p0[0], turn.p0[1], turn.p0[2]] : [turn.p0[0], turn.p0[1], 1];
  const at = (sd, t) => (H
    ? [Math.cosh(t) * sd.m[0] + Math.sinh(t) * sd.e[0], Math.cosh(t) * sd.m[1] + Math.sinh(t) * sd.e[1], Math.cosh(t) * sd.m[2] + Math.sinh(t) * sd.e[2]]
    : [sd.m[0] + t * sd.e[0], sd.m[1] + t * sd.e[1], 1]);
  const far = (a, b) => (H ? Math.acosh(Math.max(1, -mink(a, b))) : Math.hypot(a[0] - b[0], a[1] - b[1]));
  // the piece's own sides: each the line half way to a neighbour, as far as the other neighbours leave it
  const own = walls.map((wl, k) => {
    const w = wl.w;
    let m, e, n;
    if (H) {
      const c = Math.max(1, -mink(p0, w)), s = Math.sqrt(2 * c + 2), d = Math.sqrt(Math.max(1e-30, 2 * c - 2));
      m = [(p0[0] + w[0]) / s, (p0[1] + w[1]) / s, (p0[2] + w[2]) / s];
      n = [(w[0] - p0[0]) / d, (w[1] - p0[1]) / d, (w[2] - p0[2]) / d];
      e = [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], -(m[0] * n[1] - m[1] * n[0])];
      const l = Math.sqrt(Math.max(1e-30, mink(e, e)));
      e = [e[0] / l, e[1] / l, e[2] / l];
    } else {
      const ux = w[0] - p0[0], uy = w[1] - p0[1], l = Math.hypot(ux, uy) || 1;
      m = [0.5 * (p0[0] + w[0]), 0.5 * (p0[1] + w[1]), 1];
      n = [ux / l, uy / l, 0];
      e = [-uy / l, ux / l, 0];
    }
    let lo = -FAR, hi = FAR;
    for (let j = 0; j < walls.length && lo < hi; j++) {
      if (j === k) continue;
      const wj = walls[j].w;
      let A, B;
      if (H) {
        const u = [wj[0] - p0[0], wj[1] - p0[1], wj[2] - p0[2]];
        A = mink(m, u); B = mink(e, u);
        if (Math.abs(B) <= Math.abs(A) * (1 + 1e-12)) { if (A > 1e-12) hi = lo; continue; }
        const t0 = Math.atanh(-A / B);
        if (B > 0) hi = Math.min(hi, t0); else lo = Math.max(lo, t0);
      } else {
        const ux = wj[0] - p0[0], uy = wj[1] - p0[1];
        A = (m[0] - 0.5 * (p0[0] + wj[0])) * ux + (m[1] - 0.5 * (p0[1] + wj[1])) * uy; B = e[0] * ux + e[1] * uy;
        if (Math.abs(B) < 1e-12 * (Math.abs(ux) + Math.abs(uy) + 1e-30)) { if (A > 1e-12) hi = lo; continue; }
        const t0 = -A / B;
        if (B > 0) hi = Math.min(hi, t0); else lo = Math.max(lo, t0);
      }
    }
    return { m, e, n, lo, hi, r: wl.r ? 1 : 0, ok: hi - lo > 1e-9 };
  });
  let reach = 0;
  for (const sd of own) if (sd.ok) reach = Math.max(reach, far(p0, at(sd, sd.lo)), far(p0, at(sd, sd.hi)));
  if (!(reach > 0)) return null;
  if (H) reach = Math.min(reach, 3.5);                     // (a piece with a cusp goes on for ever: its near part)
  // the copies near the piece, walked across the walls from it; which of them run the piece's own way
  const moves = walls.map((wl) => invMotion(H, wl.gInv));
  const want = 2 * reach + Math.max(0, zone), walk = 1.5 * want, seen = new Set(), key = (q) => q.map((x) => Math.round(x * 4096)).join(',');
  const cells = [{ M: [1, 0, 0, 0, 1, 0, 0, 0, 1], side: 0, d: 0 }];
  seen.add(key(p0));
  for (let i = 0; i < cells.length && cells.length < 4000; i++) {
    const c = cells[i];
    for (let k = 0; k < walls.length; k++) {
      const M = mul3r(c.M, moves[k]), q = app3(M, p0);
      if (H) q[2] = Math.hypot(1, q[0], q[1]);
      const d = far(p0, q);
      if (!(d <= walk)) continue;
      const id = key(q);
      if (seen.has(id)) continue;
      seen.add(id);
      cells.push({ M, side: c.side ^ walls[k].r, d });
    }
  }
  const sides = [];
  for (const c of cells) {
    if (c.side || c.d > want) continue;
    for (const sd of own) {
      if (!sd.ok || !sd.r) continue;
      const m = app3(c.M, sd.m), e = app3(c.M, [sd.e[0], sd.e[1], H ? sd.e[2] : 0]), n = app3(c.M, [sd.n[0], sd.n[1], H ? sd.n[2] : 0]);
      const out = { m, e, n, lo: sd.lo, hi: sd.hi };
      out.d = sideDist(H, out, p0);
      if (out.d <= reach + Math.max(0, zone)) sides.push(out);
    }
  }
  if (!sides.length) return null;
  sides.sort((a, b) => a.d - b.d);
  if (sides.length > most) sides.length = most;
  const data = new Float32Array(12 * most);
  sides.forEach((sd, i) => {
    const o = 12 * i;
    data[o] = sd.n[0]; data[o + 1] = sd.n[1]; data[o + 2] = sd.n[2]; data[o + 3] = sd.lo;
    data[o + 4] = sd.m[0]; data[o + 5] = sd.m[1]; data[o + 6] = sd.m[2]; data[o + 7] = sd.hi;
    data[o + 8] = sd.e[0]; data[o + 9] = sd.e[1]; data[o + 10] = sd.e[2]; data[o + 11] = 0;
  });
  // how far from the seam the piece's middle is: the farther of p0 and the middle of its corners
  const mid = [0, 0, 0];
  let corners = 0;
  for (const sd of own) if (sd.ok) for (const t of [sd.lo, sd.hi]) { const q = at(sd, t); mid[0] += q[0]; mid[1] += q[1]; mid[2] += q[2]; corners++; }
  if (H) { const l = Math.sqrt(Math.max(1e-30, -mink(mid, mid))); mid[0] /= l; mid[1] /= l; mid[2] /= l; } else { mid[0] /= corners; mid[1] /= corners; mid[2] = 1; }
  const seamAt = (x) => { let d = Infinity; for (const sd of sides) d = Math.min(d, sideDist(H, sd, x)); return d; };
  return { n: sides.length, data, reach, depth: Math.max(seamAt(p0), H && reach >= 3.5 ? 0 : seamAt(mid)), sides, kind: turn.kind };
}

/** How far the place x of the surface's own piece (in its frame) is from the seam: what the mark's shader works out. */
export function turnSeamDist(seams, x) {
  if (!seams || !seams.n) return Infinity;
  const H = seams.kind === 'H', q = H ? [x[0], x[1], x[2] === undefined ? Math.hypot(1, x[0], x[1]) : x[2]] : [x[0], x[1], 1];
  let d = Infinity;
  for (const sd of seams.sides) d = Math.min(d, sideDist(H, sd, q));
  return d;
}

/** How much of the film a place shows, by its distance to the seam (in zones) and whether its copy runs backwards. */
export function turnShare(dist, zone, back) {
  const x = zone > 0 ? Math.max(0, Math.min(1, dist / zone)) : 1, r = 0.5 * x * (3 - x * x);
  return back ? 0.5 + 0.5 * r : 0.5 - 0.5 * r;
}

/** How much of the other side's ink a place still shows, by its distance to the seam and the reach: 1 at the seam, 0 from the reach on. */
export function turnVis(dist, reach) {
  if (!(reach > 0)) return 0;
  const x = Math.max(0, Math.min(1, dist / reach));
  return 1 - x * x * (3 - 2 * x);
}

/**
 * What a place shows of the two exposures: the fluid's own ink y and the film's f (each [r, g, b, a], the colour by
 * its strength), with `a` whose side the place is on, `v` how much of the other side's ink it still shows and `g` how
 * much of the film is there (it comes in by degrees after a solve). The shader's sum (fluid-shaders-common.js,
 * turnOver), said here for what it must keep: with nothing of the film the fluid's own; far inside a copy its own
 * ink alone; and the same picture when the two sides change places.
 */
export function turnOverOf(y, f, a, v, g = 1) {
  const ya = Math.max(0, Math.min(1, y[3])), fa = Math.max(0, Math.min(1, g * f[3])), m = 1 + (v - 1) * g, out = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) out[i] = (1 - a) * (y[i] + v * g * f[i] * (1 - ya)) + a * (g * f[i] + m * y[i] * (1 - fa));
  return out;
}

/** How far the other side's ink is shown: TURN_REACH.depth of the way to a copy's middle, and at least the zone. */
export function turnReach(seams, zone = 0, scale = 1) {
  const want = seams && seams.depth > 0 ? TURN_REACH.depth * seams.depth * Math.max(0, scale) : 0;
  return Math.max(0, zone, want);
}

/** The zone's width for a nozzle of the radius r, held under TURN_ZONE.depth of the way to a copy's middle. */
export function turnZone(seams, radius, scale = 1) {
  const want = TURN_ZONE.radii * Math.max(0, radius) * Math.max(0, scale);
  const most = seams && seams.depth > 0 ? TURN_ZONE.depth * seams.depth : want;
  return Math.max(0, Math.min(want, most));
}

// The solve. The two halves are one fluid and its film, and each is given by the other: the film is of the fluid, and
// the fluid feels the film's flow across every wall between the two. It is found by running the fluid on: once round
// the period and a little for a first film (the copies that run backwards are fluid as the others are till then), the
// film faded in over TURN_SOLVE.ramp seconds, and then `sweeps` periods more, in each of which the film is of a fluid
// that had the last film beside it. Friction and the fading of the ink make each round's change smaller than the last.
// The fluid is run at several steps to a frame for it, as many as the frames can take and stay on time.
export const TURN_SOLVE = Object.freeze({ rate: 60, sweeps: 2, ramp: 0.6, standMs: 350 });

/** How many steps of the fluid the solve takes, for a period in seconds. */
export const turnSolveSteps = (period, sweeps = TURN_SOLVE.sweeps) =>
  Math.ceil((turnNeed(period) + TURN_SOLVE.ramp + sweeps * period) * TURN_SOLVE.rate);

/**
 * How many steps of the fluid a frame of the solve takes: it begins with a few, takes one more after six frames that
 * came on time, and one fewer after a frame that came late. `touch`: a phone or a tablet, which begins with fewer and
 * stops at fewer.
 *   next(frameMs, dueMs)   the time since the last frame of the solve, and the time a picture is given (ms; a sixtieth
 *                          of a second where it is not said). Gives the steps to take. No reading for the first
 *                          frame, or for one after a rest.
 * A frame is on time or late beside the shortest frame this solve has had, where that is longer than a picture's
 * time: on a screen that gives 30 pictures a second every frame is late by the page's own measure, whatever the solve
 * asks of it, and a solve that took that for its own doing went at one step a frame, half as fast as the fluid itself
 * (39 s where a screen of 60 took 3; Sun 20 Dec 2026).
 */
export function createTurnPace(touch = false) {
  const most = touch ? 4 : 8;
  let n = touch ? 2 : 3, good = 0, least = Infinity;
  return {
    get n() { return n; },
    next(frameMs, dueMs = 1000 / 60) {
      if (!(frameMs > 0) || frameMs > 250) return n;
      const due = dueMs > 4 ? dueMs : 1000 / 60;
      least = Math.min(least, Math.max(due, frameMs));
      if (frameMs > 1.6 * least) { n = Math.max(1, n - 1); good = 0; }
      else if (frameMs < 1.25 * least && ++good >= 6) { n = Math.min(most, n + 1); good = 0; }
      return n;
    },
  };
}
