// The mouse, the fingers and the pen on the picture, in its CSS pixels, with positive
// angles clockwise. A pen owns the camera while down. Fingers can stay on the glass and
// take over from its last position. The picture should feel the same as in the full app,
// so the numbers here are those of its src/release.js and src/pattern-gestures.js.
import { TAU, apply, clamp, dot, inv, minus, mix, range, sum, times, total } from '../math.js';
import { follower, pixels, still, trail } from './trail.js';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function locate(canvas, { clientX, clientY }) {
  const { left, top } = canvas.getBoundingClientRect();
  return [clientX - left, clientY - top];
}

// A grip is the places of two fingers, or twice the place of one. As a whole it is their
// middle, half their distance and the direction from one to the other.
const isPair = ([x, y, u, v]) => x !== u || y !== v;
function whole([x, y, u, v]) {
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

// What a hand lets go of at the time t: a velocity, as a way in a millisecond, whether it held a
// point of the picture, and for two fingers the place that they turned and zoomed about. The
// velocity is the mean of the last 90 ms.
const least = 0.08; // px in a millisecond
export function throwOf(path, t, pen) {
  // The last report of two fingers may be of one alone, if the other has just left.
  const marks = path.marks().filter(({ place, t: at }) => !isPair(place) || at < t);
  if (marks.length < 2) return null;
  const { place, t: last } = marks.at(-1);
  function lately(ms) {
    const from = marks.findIndex((mark) => last - mark.t <= ms);
    return marks.slice(Math.min(from, marks.length - 2));
  }
  function speedOf([first]) {
    return times(1 / Math.max(12, last - first.t), wayOf(first.place, place));
  }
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
    const report = clamp(gaps.sort((a, b) => a - b)[gaps.length >> 1], pen ? 12 : 4, 20);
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
    return slid < least ? null : { velocity: times(Math.min(1, 12 / slid), [x, y, 0, 0]), holds: !r };
  const [dx, dy, angle, grown] = wayOf(stroke[0].place, place);
  const [c, d] = [1 - Math.cos(angle) * Math.exp(-grown), Math.sin(angle) * Math.exp(-grown)];
  const [u, v] = times(1 / (c * c + d * d), [c * dx + d * dy, c * dy - d * dx]);
  // How far from there the farther finger is. That one has to be fast enough, for the other
  // may rest. They go on at most once round in all, and to twice the size.
  const far = r + Math.hypot(u, v);
  const most = [TAU / 500, Math.LN2 / 250];
  const w = arc < parted / 2 || far * Math.abs(spin) < least ? 0 : clamp(spin, -most[0], most[0]);
  const z = parted < arc / 2 || far * Math.abs(zoom) < least ? 0 : clamp(zoom, -most[1], most[1]);
  return w || z ? { velocity: [0, 0, w, z], holds: false, about: [px - u, py - v] } : null;
}
// Let a velocity go on for some milliseconds: the way that it takes, and what is left of it.
// It fades away, and a little friction brings it to an end.
const decay = [500, 500, 500, 250];
const friction = 0.01; // px in a millisecond
export function glide(velocity, ms) {
  if (!velocity || ms <= 0) return { way: still, rest: velocity };
  const rub = friction / pixels(velocity);
  const time = decay.map((d) => Math.min(ms, d * Math.log(1 + 1 / rub))); // until it stands
  const left = decay.map((d, i) => (1 + rub) * Math.exp(-time[i] / d) - rub);
  const rest = velocity.map((v, i) => v * left[i]);
  const way = velocity.map((v, i) => decay[i] * (v - rest[i]) - time[i] * rub * v);
  return { way, rest: pixels(rest) < 1e-6 ? null : rest };
}

export function contacts(canvas, emit) {
  const points = new Map();
  const soft = follower();
  let path = trail();
  let next; // the trail of a finger that stays when the other one lifts
  let lifted, thrown; // when that was, and what the two let go of
  let heard = 0; // the time of the last event
  let at; // where the picture is held, or turns and zooms about
  let holds; // whether one finger holds a point of the picture. Two move its middle
  let taps; // whether it has not gone far enough yet to be more than a tap
  let slow = 24; // ms to a stage of the follower
  let coast, about; // the velocity that goes on without them, and the place that stands still

  // Those that count. A finger beside a pen does not.
  function fingers() {
    const all = [...points.values()];
    const pen = all.find((p) => p.type === 'pen');
    return pen ? [pen] : all;
  }
  function grip() {
    const [a = { at: [0, 0] }, b = a] = fingers();
    return [...a.at, ...b.at];
  }
  function track(e) {
    points.set(e.pointerId, { at: locate(canvas, e), type: e.pointerType });
    heard = e.timeStamp;
  }

  // Two fingers are steady enough with less delay, and so is a mouse.
  const steady = () => (!holds ? 8 : fingers()[0].type === 'mouse' ? 11 : 24);
  // The hand holds the picture where it is now, which is still some way behind.
  function hold(place) {
    holds = !isPair(place);
    taps &&= holds;
    at = minus(whole(place), soft.left()).slice(0, 2);
    next = coast = about = null;
  }
  // Take hold with the fingers that are down, once the last grip has come to its end.
  function begin() {
    const [a, b] = path.read();
    soft.step(wayOf(a, b), 0, slow);
    path.start(heard, grip());
    hold(grip());
  }
  function release(motion) {
    coast = null;
    if (motion && !reducedMotion()) ({ velocity: coast, holds, about, at = at } = motion);
  }

  function down(e) {
    if (e.button > 0) return;
    // A press takes over from the two that a trackpad made up, see wheel.js.
    if (e.pointerId >= 0 && points.has(-1)) stop();
    // A third finger does not count, and none does beside a pen.
    if (points.size > 1 && e.pointerType !== 'pen') return;
    const others = fingers();
    track(e);
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* contact already ended */
    }
    if (others[0]?.type === 'pen') return;
    // The first one stops the picture. It may be a tap.
    if (!others.length) stand();
    begin();
    // Another delay would make a picture leap that is still on its way.
    if (soft.rests()) slow = steady();
    taps = holds;
  }

  function move(e) {
    if (!points.has(e.pointerId)) return;
    track(e);
    const place = grip();
    const current = next ?? path;
    const last = current.marks().at(-1).place;
    if (taps && Math.abs(place[0] - last[0]) + Math.abs(place[1] - last[1]) <= 5) return;
    taps = false;
    current.add(heard, place);
  }

  // Two fingers seldom lift together. When one does the picture runs on as if both had. If
  // the other is still down a moment later it takes hold, and the run waits a little longer for
  // its lift. The finger itself keeps up a slide, but of a turn or a zoom only the rest is left.
  // When they stood it takes hold at once.
  function end(e) {
    const point = points.get(e.pointerId);
    if (!point) return;
    const counts = fingers().includes(point);
    points.delete(e.pointerId);
    heard = e.timeStamp;
    if (!counts) return;
    const lets = !taps && e.type === 'pointerup';
    const motion = lets ? throwOf(next ?? path, heard, point.type === 'pen') : null;
    if (!points.size) {
      if (heard - lifted > 70) release(motion);
      else if (!next) release(thrown);
      next = null;
      return;
    }
    [lifted, thrown] = [heard, motion && { ...motion, at }];
    if (motion) {
      release(motion);
      next = trail();
      next.start(heard, grip());
    } else begin();
  }

  // For each picture: what the hand did, or what it let go of, and what the picture shows of
  // that.
  function step(now, dt) {
    const ms = 1000 * dt;
    let [from, to, took] = path.read(now);
    const own = next?.read(now);
    if (next && now - lifted > 30) {
      [path, [from, to, took]] = [next, own];
      if (about) thrown = { ...thrown, velocity: coast };
      hold(from);
    }
    const { way: further, rest } = glide(coast, ms - took);
    const way = sum(wayOf(from, to), further);
    coast = rest;
    const runs = !points.size || !!next;
    if (!runs) slow = mix(slow, steady(), -Math.expm1(-ms / 80));
    const shown = soft.step(way, ms, slow);
    if (pixels(shown)) emit({ at, about, way: about ? [0, 0, ...shown.slice(2)] : shown, holds, runs });
    if (!runs) at = sum(at, shown.slice(0, 2));
    return points.size > 0 || !!coast || !soft.rests();
  }

  // Forget what the picture has still to go.
  function stand() {
    path.read();
    soft.clear();
    next = coast = about = null;
    lifted = -Infinity;
  }
  // Those that are down take hold again. A page that is hidden does not hear them lift.
  function stop(hidden) {
    for (const id of points.keys()) if (hidden || id < 0) points.delete(id);
    stand();
    begin();
  }
  path.start(0, still);
  stop();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, down, move, up: end, held: () => points.size > 0 };
}
