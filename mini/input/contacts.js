// The mouse, the fingers and the pen on the picture, in its CSS pixels, with positive
// angles clockwise. A pen owns the camera while down. Fingers can stay on the glass and
// take over from its last position. The picture should feel the same as in the full app,
// so the numbers here are those of its src/pattern-gestures.js.
import { minus, mix, sum } from '../math.js';
import { glide, isPair, throwOf, wayOf, whole } from './release.js';
import { follower, none, pixels, trail } from './trail.js';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function locate(canvas, { clientX, clientY }) {
  const { left, top } = canvas.getBoundingClientRect();
  return [clientX - left, clientY - top];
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
    if (!others.length) halt();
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
  function halt() {
    path.read();
    soft.clear();
    lifted = -Infinity;
  }
  // Those that are down take hold again. A page that is hidden does not hear them lift.
  function stop(hidden) {
    for (const id of points.keys()) if (hidden || id < 0) points.delete(id);
    halt();
    begin();
  }
  path.start(0, none);
  stop();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, down, move, up: end, held: () => points.size > 0 };
}
