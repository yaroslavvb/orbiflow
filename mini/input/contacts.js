// The mouse, the fingers and the pen on the picture, in its CSS pixels, with positive
// angles clockwise. A pen owns the camera while down. Fingers can stay on the glass and
// take over from its last position. The picture should feel the same as in the full app,
// so the numbers here are those of its src/pattern-gestures.js.
import { minus, mix, sum } from '../math.js';
import { none, pixels, wayOf, whole } from './grip.js';
import { pull, throwOf } from './release.js';
import { follower, trail } from './trail.js';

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
  let taps; // whether it has not gone far enough yet to be more than a tap
  let slow = 24; // ms to a stage of the follower
  // How the hand has the picture:
  //   at        the place that it holds, or turns and zooms about
  //   half      half the distance of two fingers, which move its middle. One holds a point, and this is 0
  //   velocity  of what goes on when it has let go
  //   about     the place that stands still meanwhile, if it turned or zoomed
  let grasp;

  // Those that count. A finger beside a pen does not.
  function fingers() {
    const all = [...points.values()];
    const pen = all.find((p) => p.type === 'pen');
    return pen ? [pen] : all;
  }
  // Two that a trackpad made up, see wheel.js.
  const madeUp = () => fingers()[0]?.type === 'trackpad';
  function grip() {
    const [a = { at: [0, 0] }, b = a] = fingers();
    return [...a.at, ...b.at];
  }
  function track(e) {
    points.set(e.pointerId, { at: locate(canvas, e), type: e.pointerType });
    heard = e.timeStamp;
  }

  // Two fingers are steady enough with less delay, and so is a mouse.
  const steady = () => (grasp.half ? 8 : fingers()[0].type === 'mouse' ? 11 : 24);
  // The hand holds the picture where it is now, which is still some way behind.
  function hold(place) {
    const [x, y, half] = whole(place);
    // A trackpad turns all, wherever the pointer is.
    grasp = { at: minus([x, y], soft.left()), half: madeUp() ? 1e6 : half };
    taps &&= !half; // a tap is of one finger
    next = null;
  }
  // Take hold with the fingers that are down. The picture still goes all the way of the last grip,
  // unless it begins `anew`.
  function begin(anew) {
    const [a, b] = path.read();
    if (anew) {
      soft.clear();
      lifted = -Infinity;
    } else soft.take(wayOf(a, b));
    path.start(heard, grip());
    hold(grip());
  }
  function release(motion) {
    const { at, half } = grasp;
    grasp = { at, half, ...(!reducedMotion() && motion) };
  }

  function down(e) {
    if (e.button > 0) return;
    // A real one takes over from those.
    if (madeUp() && e.pointerType !== 'trackpad') stop();
    // A third finger does not count, and none does beside a pen.
    if (points.size > 1 && e.pointerType !== 'pen') return;
    const others = fingers();
    track(e);
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* it has ended already, or a trackpad made it up */
    }
    if (others[0]?.type === 'pen') return;
    // The first one stops the picture. It may be a tap.
    taps = true;
    begin(!others.length);
    // Another delay would make a picture leap that is still on its way.
    if (soft.rests()) slow = steady();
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
    const counts = fingers().includes(point);
    points.delete(e.pointerId);
    heard = e.timeStamp;
    if (!counts) return;
    const motion = e.type === 'pointerup' ? throwOf(next ?? path, heard, point.type === 'pen') : null;
    if (!points.size) {
      if (heard - lifted > 70) release(motion);
      else if (!next) release(thrown);
      next = null;
      return;
    }
    [lifted, thrown] = [heard, motion && { ...grasp, ...motion }];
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
      if (grasp.about) thrown = grasp;
      hold(from);
    }
    grasp.velocity = pull(soft, [from, to, took], grasp.velocity, ms);
    const runs = !points.size || !!next;
    if (!runs) slow = mix(slow, steady(), -Math.expm1(-ms / 80));
    const shown = soft.step(ms, slow);
    const way = grasp.about ? [0, 0, ...shown.slice(2)] : shown;
    if (pixels(shown)) emit({ source: grasp.half ? 'pinch' : 'drag', ...grasp, end: whole(to), way, runs });
    if (!runs) grasp.at = sum(grasp.at, shown);
    return points.size > 0 || !!grasp.velocity || !soft.rests();
  }

  // Those that are down take hold again. A page that is hidden does not hear them lift.
  function stop(hidden) {
    for (const [id, { type }] of points) if (hidden || type === 'trackpad') points.delete(id);
    begin(true);
  }
  path.start(0, none);
  stop();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, down, move, up: end, held: () => points.size > 0 };
}
