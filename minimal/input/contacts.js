// Local CSS pixels, positive angles clockwise. A pen owns the camera while
// down. Fingers can stay on the glass and take over from its last position.
import { clamp } from '../math.js';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function locate(canvas, { clientX, clientY }) {
  const { left, top } = canvas.getBoundingClientRect();
  return [clientX - left, clientY - top];
}
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);

// The similarity from one grip to another. Fingers less than 8 px apart have
// no reliable angle or spread.
const apart = (a, b) => Math.min(a.radius, b.radius) >= 4;
function between(a, b) {
  const turn = apart(a, b) ? b.angle - a.angle : 0;
  return {
    from: a.at,
    to: b.at,
    scale: apart(a, b) ? b.radius / a.radius : 1,
    angle: Math.atan2(Math.sin(turn), Math.cos(turn)),
  };
}

// Compose around each new pivot. Even a handoff between display frames
// gives one transform, with no displacement between the two contacts.
function join(first, next) {
  const { from, to, scale, angle } = next;
  if (!first) return next;
  const [x, y] = first.to.map((v, i) => v - from[i]);
  const c = scale * Math.cos(angle),
    s = scale * Math.sin(angle);
  return {
    from: first.from,
    to: [to[0] + c * x - s * y, to[1] + s * x + c * y],
    scale: first.scale * scale,
    angle: first.angle + angle,
  };
}

export function contacts(canvas, emit) {
  const points = new Map();
  let history = [],
    stagger,
    coast,
    pending;

  function holding() {
    const all = [...points.values()],
      pen = all.find((p) => p.pen);
    return pen ? [pen] : all;
  }
  function grip(t) {
    const [a, b = a] = holding().map((p) => p.at);
    return {
      at: a.map((x, i) => (x + b[i]) / 2),
      radius: distance(a, b) / 2,
      angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
      t,
    };
  }
  function track(e) {
    points.set(e.pointerId, { at: locate(canvas, e), pen: e.pointerType === 'pen' });
    return grip(e.timeStamp);
  }

  function down(e) {
    if (e.button > 0) return;
    coast = stagger = null;
    history = [track(e)];
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* contact already ended */
    }
  }

  function move(e) {
    if (!points.has(e.pointerId)) return;
    const a = history.at(-1),
      b = track(e),
      change = between(a, b);
    if (!distance(a.at, b.at) && !change.angle && change.scale === 1) return;
    if (stagger && distance(stagger.start, b.at) > 5) stagger = null;
    pending = join(pending, change);
    if ((a.radius || b.radius) && !apart(a, b)) history = [];
    history.push(b);
    while (history.length > 2 && history[1].t <= b.t - 70) history.shift();
  }

  // The velocity over the last 70 ms across, down, in angle and log scale.
  function release(t) {
    const a = history[0],
      b = history.at(-1);
    if (a === b || t - b.t > 50) return null;
    const { from, to, scale, angle } = between(a, b),
      zoom = Math.log(scale);
    if (Math.hypot(distance(from, to), b.radius * angle, b.radius * zoom) < 2) return null;
    const dt = clamp(t - a.t, 12, 70);
    return { pivot: to, velocity: [to[0] - from[0], to[1] - from[1], angle, zoom].map((d) => d / dt) };
  }

  function end(e) {
    if (!points.has(e.pointerId)) return;
    const up = e.type === 'pointerup',
      t = e.timeStamp;
    if (up) move(e);
    const pair = up && points.size === 2 && holding().length === 2;
    const motion = up ? release(t) : null;
    points.delete(e.pointerId);
    if (points.size) {
      history = [grip(t)];
      // Two fingers rarely lift together. Keep their joint velocity until
      // the remaining finger starts a new stroke or the grace period ends.
      stagger = pair ? { t, start: history[0].at, motion } : null;
    } else {
      coast = stagger ? (up && t - stagger.t <= 80 ? stagger.motion : null) : motion;
      if (coast) coast.t = t;
      stagger = null;
    }
  }

  // Integrate exponential velocity exactly, independent of frame rate.
  const decay = [500, 500, 500, 250];
  function glide(now) {
    const { t, pivot, velocity } = coast;
    const keep = decay.map((ms) => Math.exp((t - now) / ms));
    const [dx, dy, angle, zoom] = velocity.map((v, i) => decay[i] * (1 - keep[i]) * v);
    const to = [pivot[0] + dx, pivot[1] + dy];
    pending = join(pending, { from: pivot, to, scale: Math.exp(zoom), angle });
    const [vx, vy, spin, pinch] = velocity.map((v, i) => v * keep[i]);
    const slow = Math.hypot(vx, vy, 200 * spin, 200 * pinch) < 0.005;
    coast = slow ? null : { t: now, pivot: to, velocity: [vx, vy, spin, pinch] };
  }
  function step(now) {
    if (coast && reducedMotion()) coast = null;
    if (coast && now > coast.t) glide(now);
    if (pending) emit(pending);
    pending = null;
    return points.size > 0 || !!coast;
  }

  function stop() {
    for (const id of points.keys()) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    points.clear();
    history = [];
    pending = coast = stagger = null;
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, held: () => points.size > 0 };
}
