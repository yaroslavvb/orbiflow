// tc-turn.js — time that runs backwards ("Time + Color" with a time reversal), for the Jets: the film's times, its colours, the page it is kept
// on for a ball, and the pace of its solve. Pure.
//
// A value of the assignment may turn time round (tc-kernel.js). The law then asks of a copy g · piece whose value
// turns it:     ink(g x, s) = σ(g) · ink(x, τ(g) − s),
// the home copy's film run backwards. A fluid cannot be solved backwards: it loses its motion to friction and its ink to
// mixing whichever way a film of it is shown. But the clocks of two copies that run opposite ways have a constant sum. So the
// jets of a copy that runs backwards catch: what one of them does to the fluid now is what its partner, which blows, did at the mirrored
// moment, turned round. With ρ one symmetry that turns time round (tc-kernel.js, tcTurnOf) and `blown` the flow that the jets that blow make,
//     caught(y, s) = − dρ · blown(ρ⁻¹ y, τ(ρ) − s),        wind = blown + caught,
// and the wind carries all there is: the flow, and the ink of both kinds. Only the blown flow is solved, for friction has to act on each kind
// in its own time; the engine (fluid-turn-gl.js) keeps one period of it as a film. The wind has the law at every place, whatever the flow does.
//
// The film is periodic where the fluid has settled, so of the times τ − s + k T the one read is the last that has
// been: s − lag, with lag = (2 s − τ) mod T. The lag grows twice as fast as the clock and comes round to nothing twice
// in a period, at the moments s = τ/2 and τ/2 + T/2: there a copy that runs backwards shows its partner as it is now.
// A fluid that never quite repeats makes the film jump where the lag comes round; the first TURN_FADE of lag after it the
// film of one period before is shown too, less and less of it.
//
// Where time by itself moves the colours as well (tc-store.js, `step`), that period is a beat, and the film is as long: the flow comes round with each. The colours do not. The mirrored
// moment lies a whole number of beats from the film's, and as many steps of the colours, of which only the odd one counts, for such a step is its own way back (turnOdd). As the lag comes
// round that number goes up by one just as the film's time falls back by a beat, and so the picture goes on.
//
// The ink is of two kinds too: what the jets that blow have laid, and what will be caught, which is the film's ink at the mirrored moment. They
// are two dyes in one fluid, and a place shows their mixture, nearly all of it the stronger one, which is nearer in time to its own jet (fluid-shaders-common.js, TURN_MEET_GLSL). Until Fri
// 25 Dec 2026 the fluid ran forwards everywhere and knew nothing of the film, which was laid over it in the copies that run backwards, with
// a soft seam between the two.

import { apply3, combine3, add3, sub3, scale3, len3, dot3, cross3, norm3, transpose3, wrapTurn, smooth, clamp01 } from './gl-math.js';
import { permId, permMul, permShift, squareTo } from './tc-group.js';

/** How many walls of the surface's own piece the walk of a turn may have (fluid-turn-gl.js keeps them in a shader's arrays). */
export const TURN_MAX_WALLS = 40;
/**
 * How many pictures of the fluid are kept in a period. Between two of them the ink is found by a walk along the wind to the one before (fluid-walk-shaders.js). In the same room fewer pictures are finer ones, and an ink is read that much less often from one to the next: with 24
 * for 36, until Mon 28 Dec 2026, there is a sixth more in it of what is fine on the screen. With 18 there is no more than with 24.
 */
export const TURN_SHOTS = 24;
/**
 * And so many pictures of the flow and of the wind to one of the ink. Between two of them the wind goes in a straight line from the one to the other, and at each the ink's pace changes by what that is off, which grows with the square of the time between: with one to an ink the plumes went by jerks, four times a
 * second. They are small, and a walk reads as many places of them however many there are.
 */
export const TURN_FLOWS = 3;
/** How much lag the film takes to change over where its time comes round (seconds of the film). */
export const TURN_FADE = 0.4;
/** How far past the newest picture the film may be read: the ink goes on with the wind (seconds). */
export const TURN_AHEAD = 0.06;

/** The time between two kept pictures of the ink (seconds), and how many of these the ring has room for. */
export const turnEvery = (period) => period / TURN_SHOTS;
export const turnSlots = (period) => TURN_SHOTS + Math.ceil(TURN_FADE / turnEvery(period)) + 3;
/** How much film must be kept before a copy can be shown backwards at every moment (seconds). */
export const turnNeed = (period) => period + TURN_FADE + turnEvery(period);

/** How long ago the film's time for the clock `s` was: (2 s − τ) mod T, in [0, T). */
export function turnLag(clock, tau, period) {
  const x = (2 * clock - tau) % period;
  return x < 0 ? x + period : x;
}

/** Whether the film's time for the clock `s` lies an odd number of periods from the mirrored moment τ − s (1), or an even one (0). Of the film a period before, which is shown while that comes round, it is the other. */
export const turnOdd = (clock, tau, period) => Math.abs(Math.round((2 * clock - tau - turnLag(clock, tau, period)) / period)) % 2;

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
/** The turn `turn` (tc-kernel.js, tcTurnOf) told how it changes an ink: `hues`, and where time moves the colours too `huesOn`, the same a beat on. Once for each. */
export function tellHues(turn, inkOf) {
  const { n, p, step } = turn;
  if (p && turn.hues === undefined) turn.hues = turnHues(n, p, inkOf);
  if (step && turn.huesOn === undefined) turn.huesOn = turnHues(n, permMul(permShift(n, step), p || permId(n)), inkOf);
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

/** Whether the place x of the turn's surface lies past where the picture of a strip or a rosette ends. */
export const turnPastEnds = ({ ends }, x) => !!ends && (ends.at ? Math.hypot(x[0] - ends.at[0], x[1] - ends.at[1]) > ends.r : Math.abs(x[1]) > ends.y);

/** How strong an ink [r, g, b, a] is where two meet: as much as there is of it, and a dark one by its light. */
export const inkStrength = ([r, g, b, a]) => Math.min(a, 2 * Math.max(r, g, b)) + 1e-3 * a;
/**
 * What a place shows of the two inks y and f (what was blown, and what is going to be caught, by the share `g` of it that is there): their mixture. The shader's rule (fluid-shaders-common.js, meet), said
 * here for what it must keep: with nothing of the one the other as it is; the same picture when the two change places; and nothing but the two inks at the place itself decides.
 */
export function turnMeet(y, f, g = 1) {
  const film = f.map((x) => g * x), s = [inkStrength(y), inkStrength(film)], most = Math.max(1e-6, ...s), [a, b] = s.map((x) => x / most), p = a ** 3, q = b ** 3, all = Math.max(1e-6, p * a + q * b);
  return y.map((x, i) => (p * x + q * film[i]) / all);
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

// A side of a piece of the ball is an arc: the places as near to an image w of the piece's point p0 as to p0 itself, as far as the piece goes along
// them. { m, e, n, lo, hi }: from m, its place nearest to p0, as m cos t + e sin t over [lo, hi]; n is across it, towards w.
const arcAt = ({ m, e }, t) => combine3(Math.cos(t), m, Math.sin(t), e);
function arcOf(p0, w) {
  // (on × the image is the point opposite: the side is the whole circle about p0, and no place of it is nearer than another)
  const n = norm3(sub3(w, p0)), sum = add3(p0, w), m = len3(sum) > 1e-6 ? norm3(sum) : squareTo(n);
  return { m, e: cross3(m, n), n, lo: -Math.PI, hi: Math.PI };
}
/** The angle x, by that one of its turns which is nearest to `mid`. */
const about = (x, mid) => mid + wrapTurn(x - mid);
/** Takes off a side what is nearer to another image than to p0: that image leaves half of the circle, and the first of them cuts the whole of it, which has no ends to keep. */
function clipArc(side, p0, w) {
  const u = sub3(w, p0), A = dot3(side.m, u), B = dot3(side.e, u), whole = side.hi - side.lo > 6;
  if (Math.hypot(A, B) < 1e-9) return;
  const mid = about(Math.atan2(-B, -A), 0.5 * (side.lo + side.hi)), lo = mid - 0.5 * Math.PI, hi = mid + 0.5 * Math.PI;
  side.lo = whole ? lo : Math.max(side.lo, lo);
  side.hi = whole ? hi : Math.min(side.hi, hi);
}
/** The sides of the piece of all that is nearer to p0 than to any of its images. */
const arcsOf = (p0, images) => images.map((w, k) => {
  const side = arcOf(p0, w);
  for (let j = 0; j < images.length && side.lo < side.hi; j++) if (j !== k) clipArc(side, p0, images[j]);
  return side;
}).filter(({ lo, hi }) => hi - lo > 1e-9);

/** The frame whose third direction is c, the other two turned about it by the angle `by`: by rows, its directions the columns. */
function frameAbout(c, by = 0) {
  const a = squareTo(c), b = cross3(c, a), C = Math.cos(by), S = Math.sin(by);
  return transpose3([...combine3(C, a, S, b), ...combine3(C, b, -S, a), ...c]);
}

/** Of twelve hundred places spread over the ball, that one of the surface's own piece which is farthest from the walls where time turns round, and from every mouth. */
function deepestPlace({ p0, walls }, mouths) {
  const turning = walls.filter((wl) => wl.r).map(({ w }) => norm3(sub3(p0, w))), depth = (x) => Math.min(...turning.map((n) => dot3(x, n)), ...mouths.map((m) => len3(sub3(x, m)))), N = 1200;
  let best = p0, deep = depth(p0);
  for (let i = 0; i < N; i++) {
    const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)), x = [r * Math.cos(a), r * Math.sin(a), z];
    if (walls.some(({ w }) => dot3(x, w) > dot3(x, p0))) continue;             // (it lies in another copy)
    const d = depth(x);
    if (d > deep) { best = x; deep = d; }
  }
  return best;
}

/**
 * The page of a ball's piece: { B, half: [x, y], edges }, B by rows; `edges`: the ways across the piece's sides, each a unit long, in the page's own frame (none where the page is of all of the ball). `group`: the symmetries that cost nothing; `radius`: the
 * nozzles'. The middle is the piece's centre of weight, and the box is turned so that it is the least of twelve. Where every
 * symmetry costs something the piece is the whole ball, and the point opposite the page's middle, which the map smears, is
 * put where the surface's own piece is deepest: in a copy whose jets blow, where the least is seen of the ink that is going to be caught, as the least of the other is at its partner. And away from the `mouths`, which are places of the ball: the ink that comes
 * to one that catches is seen up to its end, and was a spray where that point lay in it (on ∗, by the rim of Lambert's chart).
 */
export function turnPage(group, turn, radius = 0, mouths = []) {
  const { p0 } = turn, images = group.map((g) => apply3(g, p0)).filter((q) => dot3(q, p0) < 1 - 1e-9);
  if (!images.length) return { B: frameAbout(scale3(deepestPlace(turn, mouths), -1)), half: [Math.SQRT2, Math.SQRT2], edges: [] };
  // (the engine's fold brings a place to where p0 is the nearest of its images: a piece bounded by arcs, and the centre of
  // weight of such a piece lies along the sum of its sides' directions across, each by how long its side is)
  const sides = arcsOf(p0, images);
  const c = norm3(sides.reduce((sum, { n, lo, hi }) => combine3(1, sum, lo - hi, n), [0, 0, 0])), Bi = transpose3(frameAbout(c));
  const outline = [];                                                                     // (on the page, a place every tenth of a radian)
  for (const side of sides) {
    const steps = Math.ceil((side.hi - side.lo) / 0.1);
    for (let i = 0; i <= steps; i++) {
      const d = apply3(Bi, arcAt(side, side.lo + (side.hi - side.lo) * i / steps)), n = Math.sqrt(1 + d[2]);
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
  const margin = Math.SQRT1_2 * Math.max(TURN_PAGE_MARGIN.least, TURN_PAGE_MARGIN.radii * radius), B = frameAbout(c, box.by), back = transpose3(B);
  return { B, half: [Math.min(Math.SQRT2, box.x + margin), Math.min(Math.SQRT2, box.y + margin)], edges: sides.map(({ n }) => apply3(back, n)) };
}

// The solve. The flow of the jets that blow and its film are each given by the other: the film is of the flow, and the flow is carried by a wind
// that has the film in it. They are found by running the flow on, with the jets of the copies that run backwards silent from the first step: once
// round the period for a first film, and on, in each period with the film of the one before. Friction makes each round's change smaller
// than the last: after TURN_SOLVE.flow periods a second film is a tenth and less from the first (tools/jets-turn.mjs). The ink asks for
// nothing of that and costs the most, so it stands still under the bar until the flow is there, and then follows for the periods `ink`: what its own
// film needs, and the rest to come in. (Where there is no ink yet, as when a page opens, that would be a black picture for most of the bar: so there the
// jets of all copies blow first, for the periods `first`, with no film.)
// While the flow is far from what it will be a step of it is twice as long: in all of its periods but the last `fine` (fluid-turn-solve.js, stepOf). A flow of long steps settles too, some 6 % from that of short ones, so
// the last two are short. For as many steps as three periods of short ones take (Mon 28 Dec 2026) the flow is then 3.6 %, 5.8 % and 1.3 % from the settled one, on ∗442, ∗642 and 2222, and was 3.5, 12.3 and 3.6 % with those.
// The fluid is run at several steps to a frame for it, as many as the frames can take and stay on time; of the flow alone `light` times as many. (Such a
// step costs a tenth of a whole one where the ink is dear and three quarters where it is not, as on an M5's card: the pace finds what either can bear.)
export const TURN_SOLVE = Object.freeze({ rate: 60, first: 0.5, flow: 4, fine: 2, ink: 2, light: 3, ramp: 0.6, standMs: 350 });

/**
 * Where that is enough (fluid-gl-film.js, canWalkTurn) the ink follows with no step of the fluid: the winds of a whole period are known by then, so it is walked with them from picture to picture of the film (fluid-turn-gl.js, walk), so many times in the time of TURN_SOLVE.ink periods, while the clock
 * stands. Until Mon 28 Dec 2026 it took as many steps of the whole fluid as there are sixtieths of a second in them, 716 where these are 48.
 */
export const TURN_WALKS = TURN_SOLVE.ink * TURN_SHOTS;
/** After a film was given to a solve (fluid-turn-film.js) the fluid takes so many steps of the flow, for its pressure is not on the film (fluid-turn-solve.js, takeFilm). */
export const TURN_WARM = 30;

/** How many steps of the fluid the solve takes, for a period in seconds, once there is ink; with how many of them left the ink follows; and how many steps of ink there are to be before them. */
export const turnSolveSteps = (period) => Math.ceil((TURN_SOLVE.flow + TURN_SOLVE.ink) * period * TURN_SOLVE.rate);
export const turnInkSteps = (period) => Math.ceil(TURN_SOLVE.ink * period * TURN_SOLVE.rate);
export const turnFirstSteps = (period) => Math.ceil(TURN_SOLVE.first * period * TURN_SOLVE.rate);

/**
 * How many steps of the fluid a frame of the solve takes: it begins with a few, takes one more after six frames that
 * came on time, and one fewer after a frame that came late. `touch`: a phone or a tablet, which begins with fewer and
 * stops at fewer. `gently`: it begins with one.
 *   next(frameMs, dueMs)   the time since the last frame of the solve, and the time a picture is given (ms; a sixtieth
 *                          of a second where it is not said). Gives the steps to take. No reading for the first
 *                          frame, or for one after a rest.
 * A frame is on time or late beside the shortest frame this solve has had, where that is longer than a picture's
 * time: on a screen that gives 30 pictures a second every frame is late by the page's own measure, whatever the solve
 * asks of it, and a solve that took that for its own doing went at one step a frame, half as fast as the fluid itself
 * (39 s where a screen of 60 took 3; Sun 20 Dec 2026).
 */
export function createTurnPace(touch = false, gently = false) {
  const most = touch ? 4 : 8;
  let n = gently ? 1 : touch ? 2 : 3, good = 0, least = Infinity;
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
