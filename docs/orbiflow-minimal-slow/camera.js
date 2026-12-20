import { boost, dot, lift, multiply, originOf, reflection, rotation, toOrigin } from './geometry.js';

// A camera maps screen pixels to a disc, then the disc to the simulated tile.
// Zoom changes the first map. Panning and turning change the second.
export function camera(canvas, scene) {
  let matrix, zoom, offset;
  function reset() {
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
    const [[a, b], [c, d]] = multiply(toOrigin(center), matrix);
    const turn = rotation(Math.atan2(c, a));
    const mirrored = a*d < b*c;
    matrix = multiply(boost(center), mirrored ? multiply(turn, reflection([0, 1, 0])) : turn);
  }

  function move(from, to, scale = 1, angle = 0) {
    const before = view();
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
    const end = point(to, view());
    const step = multiply(boost(start), multiply(rotation(angle), toOrigin(end)));
    matrix = multiply(matrix, step);
    rebase();
  }

  return { view, move, reset };
}

// Drag, pinch and twist all describe the same motion between two anchors.
export function gestures(canvas, { view, move, reset }, pause) {
  const fingers = new Map();
  let previous;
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

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || fingers.size === 2) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, position(event));
  });
  canvas.addEventListener('pointermove', event => {
    if (!fingers.has(event.pointerId)) return;
    const before = gesture();
    fingers.set(event.pointerId, position(event));
    const after = gesture();
    move(before.at, after.at, after.span / before.span, after.angle - before.angle);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => fingers.delete(event.pointerId));
  }

  // Safari exposes trackpad pinch and twist as absolute gesture readings.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    canvas.addEventListener(type, event => {
      event.preventDefault();
      if (type === 'gesturechange' && previous && !fingers.size) {
        const at = Number.isFinite(event.clientX) ? position(event) : view().center;
        const angle = ((event.rotation || 0) - (previous.rotation || 0)) * Math.PI / 180;
        move(at, at, event.scale / previous.scale, angle);
      }
      previous = type === 'gestureend' ? null : event;
    });
  }

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (previous || fingers.size) return;
    const at = position(event);
    const { deltaX: dx, deltaY: dy, deltaMode, wheelDeltaY } = event;
    // Browsers report trackpad scrolling and mouse notches through one event.
    const notch = deltaMode || (!dx && (wheelDeltaY ? wheelDeltaY % 120 === 0 : Math.abs(dy) >= 100));
    const unit = deltaMode === 1 ? 30 : deltaMode === 2 ? 100 : 1;
    if (event.shiftKey) move(at, at, 1, -(dy || dx) * unit * Math.PI / 520);
    else if (notch || event.ctrlKey || event.altKey || event.metaKey) {
      const speed = event.ctrlKey ? 0.01 : 0.0014;
      move(at, at, Math.exp(-dy * unit * speed));
    } else move(at, [at[0] - dx, at[1] - dy]);
  }, { passive: false });

  function home() {
    fingers.clear();
    previous = null;
    reset();
  }
  canvas.addEventListener('dblclick', home);
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyR') home();
    if (event.code === 'Space' && !event.repeat && !event.altKey) {
      event.preventDefault();
      pause();
    }
  });
}
