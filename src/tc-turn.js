// tc-turn.js — the film run backwards ("Time + Color" with a time reversal): its times, its colours, the seam between it and
// the fluid, the page it is kept on for a ball, and the pace of its solve. Pure.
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

import { apply3, invIso, mul3, combine3, smooth, I3, add3, sub3, scale3, len3, dot3, cross3, norm3, transpose3, wrapTurn } from './gl-math.js';
import { squareTo } from './tc-group.js';
import { mdot as mink } from './hyp.js';

/** How many walls of the surface's own piece the walk of a turn may have (fluid-turn-gl.js keeps them in a shader's arrays). */
export const TURN_MAX_WALLS = 40;
/** How many pictures of the fluid are kept in a period. Between two of them the ink is carried along the film's own flow, except at a nozzle. */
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
 * How a turn that moves the colours changes an ink, as ink-palette.js recolours a stroke (tcRecolour): the ink nearest in
 * hue to the colour c takes the hue of the colour perm[c]. [[hue of c, how far its hue is turned]…], in turns of the
 * colour wheel; null where the turn moves no colour. `inkOf(n, c)`: the ink of the colour c of n (ink-palette.js, tcInk).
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
 * The turn of a piece of the fluid where the engine can work it (fluid-turn-gl.js), or null: the ball; a flat piece that
 * its turn keeps (a torus, a frieze's strip, a rosette's square); a piece of the hyperbolic plane with walls. (The
 * kernel gives none to a piece of more than TURN_MAX_WALLS walls, nor to one that its turn does not keep.)
 */
export function turnFor(domain) {
  const t = domain?.tc?.turn;
  return t && t.kind === domain.kind && (t.kind !== 'H' || domain.walls?.length) ? t : null;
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

// What the seam asks of a geometry. A side of a piece is the line half way from the piece's point p0 to an image w of it,
// as far as the piece goes along that line:
//   { m, e, n, lo, hi }   from m, its place nearest to p0, along e, over [lo, hi] of it; n is across it, towards w
// On the ball it is an arc of a great circle, m cos t + e sin t, and lengths are angles.

/** How far a side is looked for along a line of the plane, or of the hyperbolic plane: past any piece that has an end. */
const FAR = 12;
/**
 * Takes off a side what is nearer to another image than to p0. A: how much nearer that image is at m; B: how that grows
 * along e; t0: where the two are as near. `level`: it grows by too little to change its sign anywhere.
 */
function cut(side, level, A, B, t0) {
  if (level) { if (A > 1e-12) side.hi = side.lo; } else if (B > 0) side.hi = Math.min(side.hi, t0); else side.lo = Math.max(side.lo, t0);
}
/** The angle x, by that one of its turns which is nearest to `mid`. */
const about = (x, mid) => mid + wrapTurn(x - mid);

const HYPERBOLIC = {
  at: ({ m, e }, t) => combine3(Math.cosh(t), m, Math.sinh(t), e),
  far: (a, b) => Math.acosh(Math.max(1, -mink(a, b))),
  side(p0, w) {
    const c = Math.max(1, -mink(p0, w)), s = Math.sqrt(2 * c + 2), d = Math.sqrt(Math.max(1e-30, 2 * c - 2));
    const m = [(p0[0] + w[0]) / s, (p0[1] + w[1]) / s, (p0[2] + w[2]) / s];
    const n = [(w[0] - p0[0]) / d, (w[1] - p0[1]) / d, (w[2] - p0[2]) / d];
    const e = [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], -(m[0] * n[1] - m[1] * n[0])];
    const l = Math.sqrt(Math.max(1e-30, mink(e, e)));
    return { m, e: [e[0] / l, e[1] / l, e[2] / l], n, lo: -FAR, hi: FAR };
  },
  clip(side, p0, w) {
    const u = sub3(w, p0), A = mink(side.m, u), B = mink(side.e, u);
    cut(side, Math.abs(B) <= Math.abs(A) * (1 + 1e-12), A, B, Math.atanh(-A / B));
  },
  dist({ m, e, n, lo, hi }, x) {
    const s = mink(x, n), ratio = mink(x, e) / Math.max(1e-300, -mink(x, m)), t = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, ratio)));
    const dt = t - Math.max(lo, Math.min(hi, t)), ch = s * s / (1 + Math.sqrt(1 + s * s)), sh = Math.sinh(0.5 * dt);
    // (cosh d − 1 = (cosh h − 1) cosh Δ + (cosh Δ − 1), each from what is small in it)
    const cd = 2 * sh * sh;
    return 2 * Math.asinh(Math.sqrt(0.5 * (ch * (1 + cd) + cd)));
  },
  // (a piece with a cusp goes on for ever: its near part is taken, and it has no middle)
  nearPart: 3.5,
  middle(sum, corners, reach) {
    const l = Math.sqrt(Math.max(1e-30, -mink(sum, sum)));
    return reach >= 3.5 ? null : [sum[0] / l, sum[1] / l, sum[2] / l];
  },
};
const FLAT = {
  at: ({ m, e }, t) => [m[0] + t * e[0], m[1] + t * e[1], 1],
  far: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  side(p0, w) {
    const ux = w[0] - p0[0], uy = w[1] - p0[1], l = Math.hypot(ux, uy) || 1;
    return { m: [0.5 * (p0[0] + w[0]), 0.5 * (p0[1] + w[1]), 1], e: [-uy / l, ux / l, 0], n: [ux / l, uy / l, 0], lo: -FAR, hi: FAR };
  },
  clip(side, p0, w) {
    const { m, e } = side, ux = w[0] - p0[0], uy = w[1] - p0[1];
    const A = (m[0] - 0.5 * (p0[0] + w[0])) * ux + (m[1] - 0.5 * (p0[1] + w[1])) * uy, B = e[0] * ux + e[1] * uy;
    cut(side, Math.abs(B) < 1e-12 * (Math.abs(ux) + Math.abs(uy) + 1e-30), A, B, -A / B);
  },
  dist({ m, e, lo, hi }, x) {
    const vx = x[0] - m[0], vy = x[1] - m[1], t = vx * e[0] + vy * e[1], h2 = vx * vx + vy * vy - t * t;
    const dt = t - Math.max(lo, Math.min(hi, t));
    return Math.sqrt(Math.max(0, h2) + dt * dt);
  },
  nearPart: Infinity,
  middle: (sum, corners) => [sum[0] / corners, sum[1] / corners, 1],
};
const BALL = {
  at: ({ m, e }, t) => combine3(Math.cos(t), m, Math.sin(t), e),
  far: (a, b) => 2 * Math.asin(Math.min(1, 0.5 * len3(sub3(a, b)))),
  side(p0, w) {
    // (on × the image is the point opposite: the side is the whole circle about p0, and no place of it is nearer than another)
    const n = norm3(sub3(w, p0)), sum = add3(p0, w), m = len3(sum) > 1e-6 ? norm3(sum) : squareTo(n);
    return { m, e: cross3(m, n), n, lo: -Math.PI, hi: Math.PI };
  },
  // (every other image leaves half of the circle; the first of them cuts the whole of it, which has no ends to keep)
  clip(side, p0, w) {
    const u = sub3(w, p0), A = dot3(side.m, u), B = dot3(side.e, u), whole = side.hi - side.lo > 6;
    if (Math.hypot(A, B) < 1e-9) return;
    const mid = about(Math.atan2(-B, -A), 0.5 * (side.lo + side.hi)), lo = mid - 0.5 * Math.PI, hi = mid + 0.5 * Math.PI;
    side.lo = whole ? lo : Math.max(side.lo, lo);
    side.hi = whole ? hi : Math.min(side.hi, hi);
  },
  dist({ m, e, n, lo, hi }, x) {
    const s = Math.max(-1, Math.min(1, dot3(x, n))), c = Math.sqrt(1 - s * s), t = about(Math.atan2(dot3(x, e), dot3(x, m)), 0.5 * (lo + hi));
    // (1 − cos d = (1 − cos h) + cos h (1 − cos Δ), each from what is small in it)
    const sh = Math.sin(0.5 * (t - Math.max(lo, Math.min(hi, t))));
    return 2 * Math.asin(Math.min(1, Math.sqrt(0.5 * (s * s / (1 + c) + 2 * c * sh * sh))));
  },
  nearPart: Infinity,
  // (a lune has none, for its two corners are opposite, and a half ball has no corners)
  middle: (sum, corners) => (len3(sum) < 0.05 * corners ? null : norm3(sum)),
};
const GEOMETRY = { H: HYPERBOLIC, E: FLAT, S: BALL };

/** The sides of the piece of all that is nearer to p0 than to any of its images: one for each image, empty where that is no neighbour. */
const sidesOf = ({ side, clip }, p0, images) => images.map((w, k) => {
  const sd = side(p0, w);
  for (let j = 0; j < images.length && sd.lo < sd.hi; j++) if (j !== k) clip(sd, p0, images[j]);
  return sd;
});
const isSide = ({ lo, hi }) => hi - lo > 1e-9;

/** A side of a strip ends at the strip's two edges, and one of a rosette at the rim that is seen (`ends`: tc-kernel.js, tcTurnOf). */
function endSide(side, { y, at, r }) {
  const { m, e } = side;
  if (at) {
    const v = [m[0] - at[0], m[1] - at[1]], b = v[0] * e[0] + v[1] * e[1], half = Math.sqrt(Math.max(0, b * b + r * r - v[0] * v[0] - v[1] * v[1]));
    side.lo = Math.max(side.lo, -b - half); side.hi = Math.min(side.hi, half - b);
  } else if (Math.abs(e[1]) > 1e-9) {
    const a = (-y - m[1]) / e[1], b = (y - m[1]) / e[1];
    side.lo = Math.max(side.lo, Math.min(a, b)); side.hi = Math.min(side.hi, Math.max(a, b));
  }
}
/** Whether the place x of the turn's surface lies past where the picture of a strip or a rosette ends. */
export const turnPastEnds = ({ ends }, x) => !!ends && (ends.at ? Math.hypot(x[0] - ends.at[0], x[1] - ends.at[1]) > ends.r : Math.abs(x[1]) > ends.y);

/**
 * The copies of the surface's piece that run the piece's own way and whose point stands within `want` of p0, walked to
 * across the walls: the motions that carry the piece to them, its own first.
 */
function copiesNear(kind, p0, walls, want) {
  const { far } = GEOMETRY[kind], moves = walls.map((wl) => invIso(kind, wl.gInv));
  const cells = [{ M: I3, side: 0, d: 0 }], seen = new Set(), key = (q) => q.map((x) => Math.round(x * 4096)).join(',');
  seen.add(key(p0));
  for (let i = 0; i < cells.length && cells.length < 4000; i++) {
    const c = cells[i];
    for (let k = 0; k < walls.length; k++) {
      const M = mul3(c.M, moves[k]), q = apply3(M, p0);
      if (kind === 'H') q[2] = Math.hypot(1, q[0], q[1]);
      const d = far(p0, q);
      if (!(d <= 1.5 * want)) continue;
      const id = key(q);
      if (seen.has(id)) continue;
      seen.add(id);
      cells.push({ M, side: c.side ^ walls[k].r, d });
    }
  }
  return cells.filter((c) => !c.side && c.d <= want).map((c) => c.M);
}

/**
 * The seam near the surface's own piece, in the piece's frame (a turn's own: tc-kernel.js, tcTurnOf):
 *   { n, data, reach, depth, sides, kind }
 *   data    twelve numbers a side, for the mark's shader: (n or 0, lo), (m, hi), (e, 0), each three and one
 *   sides   the same as { m, e, n, lo, hi }: the side runs from m along e, from lo to hi of it
 *   reach   how far from p0 the piece goes;  depth: how far from the seam its middle is (the zone is held under it)
 * `zone`: how far from the seam the mark asks (the sides farther than that from every place of the piece are left out).
 * Null where the turn has no walls.
 */
export function turnSeams(turn, zone = 0, most = TURN_SEAM_MAX) {
  const walls = turn?.walls;
  if (!walls?.length || !turn.p0) return null;
  const { kind, ends } = turn, geometry = GEOMETRY[kind], { at, far, dist, nearPart, middle } = geometry;
  const p0 = kind === 'E' ? [turn.p0[0], turn.p0[1], 1] : turn.p0.slice(0, 3);
  const own = sidesOf(geometry, p0, walls.map((wl) => wl.w)).map((side, k) => ({ ...side, r: walls[k].r }));
  if (ends) for (const side of own) endSide(side, ends);
  const piece = own.filter(isSide), corners = piece.flatMap((side) => [at(side, side.lo), at(side, side.hi)]);
  const reach = Math.min(nearPart, corners.reduce((d, q) => Math.max(d, far(p0, q)), 0));
  if (!(reach > 0)) return null;
  // (the sides across which time turns round, in every copy near the piece that runs the piece's own way)
  const past = Math.max(0, zone), sides = [];
  for (const M of copiesNear(kind, p0, walls, 2 * reach + past)) {
    for (const { m, e, n, lo, hi, r } of piece) {
      if (!r) continue;
      const side = { m: apply3(M, m), e: apply3(M, e), n: apply3(M, n), lo, hi };
      side.d = dist(side, p0);
      if (side.d <= reach + past) sides.push(side);
    }
  }
  if (!sides.length) return null;
  sides.sort((a, b) => a.d - b.d);
  if (sides.length > most) sides.length = most;
  const data = new Float32Array(12 * most);
  sides.forEach(({ m, e, n, lo, hi }, i) => data.set([...n, lo, ...m, hi, ...e, 0], 12 * i));
  // (the middle of a copy: of p0 and the middle of its corners the farther from the seam)
  const seams = { n: sides.length, data, reach, depth: 0, sides, kind }, mid = middle(corners.reduce(add3), corners.length, reach);
  seams.depth = Math.max(turnSeamDist(seams, p0), mid ? turnSeamDist(seams, mid) : 0);
  return seams;
}

/** How far the place x of the surface's own piece (in its frame) is from the seam: what the mark's shader works out. */
export function turnSeamDist(seams, x) {
  if (!seams || !seams.n) return Infinity;
  const { kind, sides } = seams, { dist } = GEOMETRY[kind];
  const q = kind === 'E' ? [x[0], x[1], 1] : [x[0], x[1], x[2] === undefined ? Math.hypot(1, x[0], x[1]) : x[2]];
  return sides.reduce((d, side) => Math.min(d, dist(side, q)), Infinity);
}

// The page. The ball's fluid is kept on the six faces of a cube, and all of it is copies of one piece, that of the
// symmetries K which cost nothing (domain.group). A film of the whole cube would keep every place |K| times over, in
// pictures a quarter as fine as the ink. So the film's pictures are of that piece alone, each a page: Lambert's map of the
// ball, in which equal areas are equal, about the piece's middle; a box of [-x, x] by [-y, y] that holds the piece, with a
// margin round it for what is read a little way off along the flow. The place s of the page is the direction
//     B d(s),   d(s) = (s q, 1 − s·s),   q = √(2 − s·s)
// of the ball; the point opposite the page's middle lies all round it, at s·s = 2. And the ring's pictures are taken at the
// partner's place, G B d(s): what a place of the page shows of the film stands at the same place of the ring, and no table
// of the partner is asked for.

/** How far the page goes past its piece: so many nozzle radii, and at least so many radians. */
export const TURN_PAGE_MARGIN = Object.freeze({ radii: 3, least: 0.06 });

/** The frame whose third direction is c, the other two turned about it by the angle `by`: by rows, its directions the columns. */
function frameAbout(c, by = 0) {
  const a = squareTo(c), b = cross3(c, a), C = Math.cos(by), S = Math.sin(by);
  return transpose3([...combine3(C, a, S, b), ...combine3(C, b, -S, a), ...c]);
}

/** Of twelve hundred places spread over the ball, that one of the surface's own piece which is farthest from the seam. */
function deepestPlace(turn) {
  const seams = turnSeams(turn, Math.PI), N = 1200;
  let best = turn.p0, deep = turnSeamDist(seams, best);
  for (let i = 0; i < N; i++) {
    const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)), x = [r * Math.cos(a), r * Math.sin(a), z];
    if (turn.walls.some(({ w }) => dot3(x, w) > dot3(x, turn.p0))) continue;             // (it lies in another copy)
    const d = turnSeamDist(seams, x);
    if (d > deep) { best = x; deep = d; }
  }
  return best;
}

/**
 * The page of a ball's piece: { B, half: [x, y] }, B by rows. `group`: the symmetries that cost nothing; `radius`: the
 * nozzles'. The middle is the piece's centre of weight, and the box is turned so that it is the least of twelve. Where every
 * symmetry costs something the piece is the whole ball, and the point opposite the page's middle, which the map smears, is
 * put where the surface's own piece is deepest: in a copy that runs forwards, where the least of the film is shown.
 */
export function turnPage(group, turn, radius = 0) {
  const { p0 } = turn, images = group.map((g) => apply3(g, p0)).filter((q) => dot3(q, p0) < 1 - 1e-9);
  if (!images.length) return { B: frameAbout(scale3(deepestPlace(turn), -1)), half: [Math.SQRT2, Math.SQRT2] };
  // (the engine's fold brings a place to where p0 is the nearest of its images: a piece bounded by arcs, and the centre of
  // weight of such a piece lies along the sum of its sides' directions across, each by how long its side is)
  const sides = sidesOf(BALL, p0, images).filter(isSide);
  const c = norm3(sides.reduce((sum, { n, lo, hi }) => combine3(1, sum, lo - hi, n), [0, 0, 0])), Bi = transpose3(frameAbout(c));
  const outline = [];                                                                     // (on the page, a place every tenth of a radian)
  for (const side of sides) {
    const steps = Math.ceil((side.hi - side.lo) / 0.1);
    for (let i = 0; i <= steps; i++) {
      const d = apply3(Bi, BALL.at(side, side.lo + (side.hi - side.lo) * i / steps)), n = Math.sqrt(1 + d[2]);
      outline.push([d[0] / n, d[1] / n]);
    }
  }
  let box = { x: Infinity, y: Infinity, by: 0 };
  for (let k = 0; k < 12; k++) {
    const by = k * Math.PI / 24, C = Math.cos(by), S = Math.sin(by);
    let x = 0, y = 0;
    for (const [u, v] of outline) { x = Math.max(x, Math.abs(C * u + S * v)); y = Math.max(y, Math.abs(C * v - S * u)); }
    if (x * y < box.x * box.y) box = { x, y, by };
  }
  // (a radian is 1 / √2 of the page at its middle)
  const margin = Math.SQRT1_2 * Math.max(TURN_PAGE_MARGIN.least, TURN_PAGE_MARGIN.radii * radius);
  return { B: frameAbout(c, box.by), half: [Math.min(Math.SQRT2, box.x + margin), Math.min(Math.SQRT2, box.y + margin)] };
}

/** How much of the film a place shows, by its distance to the seam (in zones) and whether its copy runs backwards. */
export function turnShare(dist, zone, back) {
  const x = zone > 0 ? Math.max(0, Math.min(1, dist / zone)) : 1, r = 0.5 * x * (3 - x * x);
  return back ? 0.5 + 0.5 * r : 0.5 - 0.5 * r;
}

/** How much of the other side's ink a place still shows, by its distance to the seam and the reach: 1 at the seam, 0 from the reach on. */
export function turnVis(dist, reach) {
  if (!(reach > 0)) return 0;
  return 1 - smooth(dist / reach);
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
