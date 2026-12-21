// Local CSS pixels, positive angles clockwise. A pen owns the camera while
// down. Fingers can stay on the glass and take over from its last position.
export function contacts(canvas, emit) {
  const points = new Map();
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let history = [],
    stagger,
    coast,
    pending;
  const time = (e) => e.timeStamp ?? performance.now();
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function pose(t) {
    const all = [...points.values()],
      pen = all.find((p) => p.pen);
    const [a, b] = pen ? [pen] : all;
    if (!b) return { x: a.x, y: a.y, radius: 0, angle: 0, t };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      radius: distance(a, b) / 2,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      t,
    };
  }

  // Compose around each new pivot. Even a handoff between display frames
  // gives one transform, with no displacement between the two contacts.
  function add(a, b, scale, angle) {
    const d = (pending ??= { from: [a.x, a.y], to: [a.x, a.y], scale: 1, angle: 0 });
    const x = d.to[0] - a.x,
      y = d.to[1] - a.y;
    const c = scale * Math.cos(angle),
      s = scale * Math.sin(angle);
    d.to = [b.x + c * x - s * y, b.y + s * x + c * y];
    d.scale *= scale;
    d.angle += angle;
  }

  function locate(e) {
    const rect = canvas.getBoundingClientRect();
    points.set(e.pointerId, {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pen: e.pointerType === 'pen',
    });
  }

  function down(e) {
    if (e.button > 0) return;
    coast = stagger = null;
    locate(e);
    history = [pose(time(e))];
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* contact already ended */
    }
  }

  function move(e) {
    if (!points.has(e.pointerId)) return;
    locate(e);
    const a = history.at(-1),
      b = pose(time(e));
    const separated = Math.min(a.radius, b.radius) >= 4;
    const turn = separated ? b.angle - a.angle : 0;
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
    const scale = separated ? b.radius / a.radius : 1;
    if (!distance(a, b) && !angle && scale === 1) return;
    if (stagger && distance(stagger.start, b) > 5) stagger = null;
    add(a, b, scale, angle);
    if (!separated && (a.radius || b.radius)) history = [];
    history.push(b);
    while (history.length > 2 && history[1].t <= b.t - 70) history.shift();
  }

  function release(t) {
    const a = history[0],
      b = history.at(-1);
    if (a === b || t - b.t > 50 || reduced?.matches) return null;
    const dt = Math.max(12, Math.min(70, t - a.t));
    const turn = b.angle - a.angle;
    const spin = Math.atan2(Math.sin(turn), Math.cos(turn));
    const zoom = a.radius && b.radius ? Math.log(b.radius / a.radius) : 0;
    if (Math.hypot(distance(a, b), b.radius * spin, b.radius * zoom) < 2) return null;
    return { t, pivot: b, vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt, spin: spin / dt, zoom: zoom / dt };
  }

  function end(e) {
    if (!points.has(e.pointerId)) return;
    const up = e.type === 'pointerup',
      t = time(e);
    if (up && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) move(e);
    const pair = points.size === 2 && ![...points.values()].some((p) => p.pen);
    const motion = up ? release(t) : null;
    points.delete(e.pointerId);
    if (points.size) {
      history = [pose(t)];
      // Two fingers rarely lift together. Keep their joint velocity until
      // the remaining finger starts a new stroke or the grace period ends.
      stagger = pair && up ? { t, start: history[0], motion } : null;
    } else {
      coast = stagger ? (up && t - stagger.t <= 80 ? stagger.motion : null) : motion;
      if (coast) coast.t = t;
      stagger = null;
    }
  }

  function step(now) {
    if (coast && reduced?.matches) coast = null;
    if (coast && now > coast.t) {
      const dt = now - coast.t,
        p = coast.pivot;
      // Integrate exponential velocity exactly, independent of frame rate.
      const pan = Math.exp(-dt / 500),
        pinch = Math.exp(-dt / 250),
        ms = 500 * (1 - pan);
      const q = { x: p.x + ms * coast.vx, y: p.y + ms * coast.vy };
      add(p, q, Math.exp(250 * (1 - pinch) * coast.zoom), ms * coast.spin);
      coast.t = now;
      coast.pivot = q;
      coast.vx *= pan;
      coast.vy *= pan;
      coast.spin *= pan;
      coast.zoom *= pinch;
      if (Math.hypot(coast.vx, coast.vy, 200 * coast.spin, 200 * coast.zoom) < 0.005) coast = null;
    }
    const change = pending;
    pending = null;
    if (change) emit(change);
    return points.size > 0 || !!coast;
  }

  function stop() {
    for (const id of points.keys()) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    points.clear();
    history = [];
    pending = coast = stagger = null;
  }

  if (canvas.style) canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, end);
  return { step, stop, held: () => points.size > 0 };
}
