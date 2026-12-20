import { boost, dot, lift, localAxes, multiply, originOf, reflection, rotation, toOrigin } from './geometry.js';

export const samples = 24;

// A camera maps screen pixels to a disc, then the disc to the simulated tile.
// Zoom changes the first map. Panning and turning change the second.
export function camera(canvas, scene, shutter = 0) {
  const path = [];
  let matrix, zoom, offset;
  function reset() {
    path.length = 0;
    matrix = scene.matrix;
    zoom = 1;
    offset = [0, 0];
  }
  reset();

  function view() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const unit = 0.47 * Math.min(w, h);
    const center = [w / 2 + unit * offset[0], h / 2 + unit * offset[1]];
    return { matrix, center, radius: unit * zoom, size: [w, h] };
  }

  // The rim is infinitely far away. Keep gesture anchors a little inside it.
  function point([x, y], { center, radius }) {
    const u = x - center[0], v = center[1] - y;
    const scale = Math.max(radius, Math.hypot(u, v) / 0.97, 1);
    return lift([u / scale, v / scale]);
  }

  // Every reflected tile looks identical. Walk back to the home tile after
  // each move, then remove roundoff by rebuilding the frame at its new origin.
  function rebase() {
    for (let i = 0; i < 80; i++) {
      const p = originOf(matrix);
      const wall = scene.walls.find(n => dot(n, p) > 1e-9);
      if (!wall) break;
      matrix = multiply(reflection(wall), matrix);
    }
    const [x, y] = originOf(matrix);
    const center = [x, y, Math.hypot(1, x, y)];
    const [[a, b], [c, d]] = localAxes(matrix, center);
    matrix = multiply(boost(center), rotation(Math.atan2(c, a), a*d < b*c ? -1 : 1));
  }

  // Only gestures inside this shutter and in the same viewport still matter.
  function snapshot(time) {
    const current = view();
    while (path.length && path[0].time <= time - shutter) path.shift();
    if (path.length && path[0].size.some((n, i) => n !== current.size[i])) path.length = 0;
    return current;
  }

  function move(from, to, scale = 1, angle = 0, time = performance.now()) {
    time = Math.max(time, path.at(-1)?.time ?? 0);
    const before = snapshot(time);
    if (!before.radius || !Number.isFinite(scale + angle)) return;
    const start = point(from, before);
    if (scale !== 1) {
      const next = Math.max(0.35, Math.min(128, zoom * scale));
      offset = offset.map((v, i) => v + (zoom - next) * (from[i] - before.center[i]) / before.radius);
      const limit = Math.max(1, Math.hypot(...offset) / (0.95 * next));
      offset = offset.map(v => v / limit);
      zoom = next;
    }
    // Carry the final anchor back to the initial one. Screen angles increase
    // clockwise, hence a positive angle in the inverse map with y up.
    const after = view();
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    // Follow the gesture itself. The rebased matrices can be mirror images.
    function pose(t) {
      const mix = (a, b) => a + (b - a) * t;
      const center = before.center.map((x, i) => mix(x, after.center[i]));
      const radius = mix(before.radius, after.radius);
      const anchor = point(from.map((x, i) => mix(x, to[i])), { center, radius });
      const matrix = multiply(before.matrix, boost(start), rotation(t * turn), toOrigin(anchor));
      return { matrix, center, radius, size: before.size };
    }
    // Only the first event lacks a previous timestamp. Assume one 60 Hz step.
    const begin = path.at(-1)?.time ?? time - 1000 / 60;
    const at = t => t <= begin ? before : pose((t - begin) / (time - begin));
    if (shutter) path.push({ time, at, size: before.size });
    matrix = pose(1).matrix;
    rebase();
  }

  // A fixed pixel sees equal intervals of time, even if events arrive in bursts.
  function exposure(now = performance.now()) {
    const current = snapshot(now);
    if (!path.length) return [current];
    return Array.from({ length: samples }, (_, i) => {
      const t = now - shutter + shutter * (i + 0.5) / samples;
      return path.find(move => move.time > t)?.at(t) ?? current;
    });
  }

  return { view, move, reset, exposure };
}

// Drag, pinch and twist all describe the same motion between two anchors.
export function gestures(canvas, { view, move, wheelZoom, reset }, pause) {
  const fingers = new Map();
  let previous;
  function on(events, listener) {
    for (const type of events.split(' ')) canvas.addEventListener(type, listener, { passive: false });
  }
  function apply(event, from, to, scale, angle) {
    const now = performance.now();
    move(from, to, scale, angle, event.timeStamp <= now ? event.timeStamp : now);
  }
  function position({ clientX, clientY }) {
    const { left, top } = canvas.getBoundingClientRect();
    return [clientX - left, clientY - top];
  }

  function gesture() {
    const [a, b = a] = fingers.values();
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const at = [a[0] + dx / 2, a[1] + dy / 2];
    return { at, span: Math.max(1, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
  }

  on('pointerdown', event => {
    if (event.button !== 0 || fingers.size === 2) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, position(event));
  });
  on('pointermove', event => {
    if (!fingers.has(event.pointerId)) return;
    const before = gesture();
    fingers.set(event.pointerId, position(event));
    const after = gesture();
    apply(event, before.at, after.at, after.span / before.span, after.angle - before.angle);
  });
  on('pointerup pointercancel lostpointercapture', event => fingers.delete(event.pointerId));

  // Safari exposes trackpad pinch and twist as absolute gesture readings.
  on('gesturestart gesturechange gestureend', event => {
    event.preventDefault();
    if (event.type === 'gesturechange' && previous && !fingers.size) {
      const at = Number.isFinite(event.clientX) ? position(event) : view().center;
      const angle = ((event.rotation || 0) - (previous.rotation || 0)) * Math.PI / 180;
      apply(event, at, at, event.scale / previous.scale, angle);
    }
    previous = event.type === 'gestureend' ? null : event;
  });

  on('wheel', event => {
    event.preventDefault();
    if (previous || fingers.size) return;
    const at = position(event);
    const { deltaX: dx, deltaY: dy, deltaMode, wheelDeltaY } = event;
    // Browsers report trackpad scrolling and mouse notches through one event.
    const notch = deltaMode || (!dx && (wheelDeltaY ? wheelDeltaY % 120 === 0 : Math.abs(dy) >= 100));
    const unit = deltaMode === 1 ? 30 : deltaMode === 2 ? 100 : 1;
    if (event.shiftKey) apply(event, at, at, 1, -(dy || dx) * unit * Math.PI / 520);
    else if (notch || event.ctrlKey || event.altKey || event.metaKey) {
      const speed = event.ctrlKey ? 0.01 : 0.0014;
      const amount = -dy * unit * speed;
      if (wheelZoom && notch && !event.ctrlKey) wheelZoom(at, amount);
      else apply(event, at, at, Math.exp(amount));
    } else apply(event, at, [at[0] - dx, at[1] - dy]);
  });

  function home() {
    fingers.clear();
    previous = null;
    reset();
  }
  on('dblclick', home);
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.target.closest?.('button,input,select,textarea,[contenteditable]')) return;
    if (event.code === 'KeyR') home();
    if (event.code === 'Space' && !event.repeat && !event.altKey) {
      event.preventDefault();
      pause();
    }
  });
}
