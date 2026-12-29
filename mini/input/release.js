// What a hand lets go of, and how that runs on. The picture should feel the same as in the full app, so
// the numbers here are those of its src/release.js.
import { TAU, apply, clamp, dot, inv, minus, quantile, range, sum, times, total } from '../math.js';
import { none, pixels } from './trail.js';

const least = 0.08; // the speed of a throw, in px a millisecond
const friction = 0.01; // what brings one to an end, in the same
const decay = [500, 500, 500, 250]; // the ms in which each part of it fades

// A grip is the places of two fingers, or twice the place of one. As a whole it is their
// middle, half their distance and the direction from one to the other.
const isPair = ([x, y, u, v]) => x !== u || y !== v;
export function whole([x, y, u, v]) {
  const [dx, dy] = [(u - x) / 2, (v - y) / 2];
  return [x + dx, y + dy, Math.hypot(dx, dy), Math.atan2(dy, dx)];
}
// The way from grip to grip. Less than 24 px apart two fingers have no reliable angle or
// spread.
export function wayOf(from, to) {
  const [x, y, r, a] = whole(from);
  const [u, v, s, b] = whole(to);
  const apart = Math.min(r, s) > 12;
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return [u - x, v - y, apart ? turn : 0, apart ? Math.log(s / r) : 0];
}

// The speed at the very end of a stroke, as a part of its mean. That is the slope there of the
// parabola that fits the stroke best, for a fingertip often rolls back a little as it lifts.
function slopeAtEnd(marks) {
  const [first, last] = [marks[0], marks.at(-1)];
  const took = last.t - first.t;
  if (marks.length < 4 || took < 30) return 1;
  const way = minus(last.place, first.place);
  const along = (a) => total(a.map((x, i) => x * way[i]));
  const powers = marks.map(({ t }) => (t - last.t) / took).map((u) => [1, u, u * u]);
  const parts = marks.map(({ place }) => along(minus(place, last.place)) / along(way));
  const squares = range(9).map((i) => total(powers.map((u) => u[i % 3] * u[Math.floor(i / 3)])));
  return apply(inv(squares), powers.map((u, i) => times(parts[i], u)).reduce(sum))[1];
}

// What a hand lets go of at the time t: a velocity, as a way in a millisecond, and for two fingers
// the place that they turned and zoomed about. The velocity is the mean of the last 90 ms.
export function throwOf(path, t, pen) {
  // The last report of two fingers may be of one alone, if the other has just left.
  const marks = path.marks().filter(({ place, t: at }) => !isPair(place) || at < t);
  if (marks.length < 2) return null;
  const { place, t: last } = marks.at(-1);
  const lately = (ms) => marks.filter((mark, i) => last - mark.t <= ms || i >= marks.length - 2);
  const speedOf = ([first]) => times(1 / Math.max(12, last - first.t), wayOf(first.place, place));
  const stroke = lately(90);
  const usual = speedOf(stroke);
  const rest = t - last;
  const [px, py, r] = whole(place);
  // Two fingers seldom lift together, so all that counts is whether they stood.
  let velocity = times(rest < 70 ? 1 : 0, usual);
  if (!r) {
    // One that slowed down has less, by its speed at the very end, and one that rested for
    // some reports has none. One that whipped has the speed of its last 35 ms. So has a pen
    // that seems to have stopped but went on the same way, for the news of its lift comes late.
    const late = speedOf(lately(35));
    const gaps = stroke.slice(1).map((mark, i) => mark.t - stroke[i].t);
    const report = clamp(quantile(gaps, 0.5), pen ? 12 : 4, 20);
    const stood = clamp((1.25 * report + 30 - rest) / 30, 0, 1);
    const share = stood * clamp(slopeAtEnd(stroke) / 0.85, 0, 1);
    const whips = pixels(late) > Math.max(1, 1.25 * pixels(usual));
    const goesOn = pen && share < 0.25 && rest < 100 && dot(late, usual) > 0;
    velocity = goesOn ? late : times(share, whips ? late : usual);
  }
  // They slide, or else turn and zoom about the place that stood still.
  const [x, y, spin, zoom] = velocity;
  const half = (r + whole(stroke[0].place)[2]) / 2; // half their distance on the way
  const [slid, arc, parted] = [Math.hypot(x, y), half * Math.abs(spin), half * Math.abs(zoom)];
  if (slid > 1.5 * Math.max(arc, parted))
    return slid < least ? null : { velocity: times(Math.min(1, 12 / slid), [x, y, 0, 0]) };
  const [dx, dy, angle, grown] = wayOf(stroke[0].place, place);
  const [c, d] = [1 - Math.cos(angle) * Math.exp(-grown), Math.sin(angle) * Math.exp(-grown)];
  const [u, v] = times(1 / (c * c + d * d), [c * dx + d * dy, c * dy - d * dx]);
  // How far from there the farther finger is. That one has to be fast enough, for the other
  // may rest. They go on at most once round in all, and to twice the size.
  const far = r + Math.hypot(u, v);
  const most = [TAU / 500, Math.LN2 / 250];
  const w = arc < parted / 2 || far * Math.abs(spin) < least ? 0 : clamp(spin, -most[0], most[0]);
  const z = parted < arc / 2 || far * Math.abs(zoom) < least ? 0 : clamp(zoom, -most[1], most[1]);
  return w || z ? { velocity: [0, 0, w, z], about: [px - u, py - v] } : null;
}
// Let a velocity go on for some milliseconds: the way that it takes, and what is left of it.
// It fades away, and a little friction brings it to an end.
function glide(velocity, ms) {
  if (!velocity || ms <= 0) return { way: none, rest: velocity };
  const rub = friction / pixels(velocity);
  const time = decay.map((d) => Math.min(ms, d * Math.log(1 + 1 / rub))); // until it stands
  const left = decay.map((d, i) => (1 + rub) * Math.exp(-time[i] / d) - rub);
  const rest = velocity.map((v, i) => v * left[i]);
  const way = velocity.map((v, i) => decay[i] * (v - rest[i]) - time[i] * rub * v);
  return { way, rest: pixels(rest) < 1e-6 ? null : rest };
}

// The picture is to go the way that a hand went, and for the rest of the time on by what that has let go of. Tell what
// is left of this.
export function pull(soft, [from, to, took], velocity, ms) {
  const { way, rest } = glide(velocity, ms - took);
  soft.take(sum(wayOf(from, to), way));
  return rest;
}
