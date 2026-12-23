// The mouse, the fingers and the pen on the picture, in its CSS pixels, with positive
// angles clockwise. A pen owns the camera while down. Fingers can stay on the glass and
// take over from its last position.
import { clamp, minus, near } from '../math.js';
import { trail } from './trail.js';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function locate(canvas, { clientX, clientY }) {
  const { left, top } = canvas.getBoundingClientRect();
  return [clientX - left, clientY - top];
}
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// A grip is the middle of the fingers, half their distance and the direction
// from one to the other. Less than 8 px apart they have no reliable angle or
// spread. This is the similarity from one grip to another.
function between([x, y, r, a], [u, v, s, b]) {
  const apart = Math.min(r, s) >= 4;
  return { from: [x, y], to: [u, v], scale: apart ? s / r : 1, angle: apart ? b - a : 0 };
}

// Compose around each new pivot. Even a handoff between display frames
// gives one transform, with no displacement between the two contacts.
function join(first, next) {
  const { from, to, scale, angle } = next;
  if (!first) return next;
  const [x, y] = minus(first.to, from);
  const c = scale * Math.cos(angle);
  const s = scale * Math.sin(angle);
  return {
    from: first.from,
    to: [to[0] + c * x - s * y, to[1] + s * x + c * y],
    scale: first.scale * scale,
    angle: first.angle + angle,
  };
}

// What a hand lets go of: a pivot and a velocity over its last 70 ms, across, down,
// in angle and in log scale. A hand that rested lets go of nothing.
function throwOf(marks, t) {
  const [a, b] = [marks[0], marks.at(-1)];
  if (t - b.t > 50) return null;
  const { from, to, scale, angle } = between(a.place, b.place);
  const zoom = Math.log(scale);
  const r = b.place[2];
  if (Math.hypot(distance(from, to), r * angle, r * zoom) < 2) return null;
  const dt = clamp(t - a.t, 12, 70);
  return { pivot: to, velocity: [...minus(to, from), angle, zoom].map((d) => d / dt) };
}
// Let it go on for some milliseconds: the way that it takes, and the throw that is
// left. Integrate exponential velocity exactly, independent of frame rate.
const decay = [500, 500, 500, 250];
function glide({ pivot, velocity }, ms) {
  const keep = decay.map((d) => Math.exp(-ms / d));
  const [dx, dy, angle, zoom] = velocity.map((v, i) => decay[i] * (1 - keep[i]) * v);
  const to = [pivot[0] + dx, pivot[1] + dy];
  const [vx, vy, spin, pinch] = velocity.map((v, i) => v * keep[i]);
  const slow = Math.hypot(vx, vy, 200 * spin, 200 * pinch) < 0.005;
  return {
    way: { from: pivot, to, scale: Math.exp(zoom), angle },
    rest: slow ? null : { pivot: to, velocity: [vx, vy, spin, pinch] },
  };
}

export function contacts(canvas, emit) {
  const points = new Map();
  const path = trail();
  let stagger, coast, pending;

  function grip() {
    const all = [...points.values()];
    const pen = all.find((p) => p.pen);
    const [a, b = a] = (pen ? [pen] : all).map((p) => p.at);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, distance(a, b) / 2, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  function track(e) {
    points.set(e.pointerId, { at: locate(canvas, e), pen: e.pointerType === 'pen' });
  }
  // Take what the hand did up to a time, or all of it, and tell how long that
  // took. A step that goes nowhere is left out. The first one is the anchor of all
  // that follow, and after a stop it would stand in the corner of the screen.
  function follow(now) {
    const [a, b, ms] = path.read(now);
    if (!near(a, b, 1e-9)) pending = join(pending, between(a, b));
    return ms;
  }

  function down(e) {
    if (e.button > 0) return;
    follow();
    coast = stagger = null;
    track(e);
    path.start(e.timeStamp, grip());
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* contact already ended */
    }
  }

  function move(e) {
    if (!points.has(e.pointerId)) return;
    track(e);
    const place = grip();
    const last = path.marks().at(-1).place;
    place[3] = last[3] + wrap(place[3] - last[3]);
    if (near(place, last, 1e-9)) return;
    // Two fingers that meet begin anew, for they may part in any direction.
    const radii = [place[2], last[2]];
    const meet = Math.max(...radii) && Math.min(...radii) < 4;
    if (meet) follow();
    path.add(e.timeStamp, place);
    if (meet) {
      follow();
      path.start(e.timeStamp, place);
    }
    if (stagger && distance(stagger.start, place) > 5) stagger = null;
  }

  function end(e) {
    if (!points.has(e.pointerId)) return;
    const up = e.type === 'pointerup';
    const t = e.timeStamp;
    if (up) move(e);
    const pair = up && points.size === 2 && ![...points.values()].some((p) => p.pen);
    const motion = up ? throwOf(path.marks(), t) : null;
    points.delete(e.pointerId);
    if (points.size) {
      follow();
      const place = grip();
      path.start(t, place);
      // Two fingers rarely lift together. Keep their joint velocity until
      // the remaining finger starts a new stroke or the grace period ends.
      stagger = pair ? { t, start: place, motion } : null;
    } else {
      coast = stagger ? (up && t - stagger.t <= 80 ? stagger.motion : null) : motion;
      stagger = null;
    }
  }

  // The picture comes after the hand. At a lift it goes on along the trail, and
  // glides for what is left of its time.
  function step(now, dt) {
    const left = 1000 * dt - follow(now);
    if (coast && reducedMotion()) coast = null;
    if (coast && left > 0) {
      const { way, rest } = glide(coast, left);
      pending = join(pending, way);
      coast = rest;
    }
    if (pending) emit(pending);
    pending = null;
    return points.size > 0 || !!coast;
  }

  function stop() {
    for (const id of points.keys()) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    points.clear();
    path.start(0, [0, 0, 0, 0]);
    pending = coast = stagger = null;
  }
  stop();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, held: () => points.size > 0 };
}
