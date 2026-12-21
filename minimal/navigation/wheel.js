// A trackpad already sends its momentum tail. Integrate its pixel deltas
// exactly once. Discrete wheel zoom and dial actions need a short glide.
import { clamp } from './config.js';

const linePx = 16;
const turnPerPixel = Math.PI / 520;
const reduce = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

function wheelAction(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return 'zoom';
  if (event.shiftKey) return 'turn';
  if (event.deltaX) return 'pan';
  if (event.deltaMode) return 'zoom';
  const amount = Math.abs(event.deltaY);
  // A line/page unit or a recurring, integer mouse notch. In pixel mode
  // small and fractional deltas are more likely a two-finger slide.
  if (!Number.isInteger(amount)) return 'pan';
  return [50, 53, 80, 100, 120, 125].some((n) => amount >= n && amount % n === 0) ? 'zoom' : 'pan';
}

// Consume one smooth increment per drawn frame. An exact final increment
// keeps an optical zoom pinned under the pointer even on a slow frame.
function glide() {
  let left = 0;
  return {
    push(delta) {
      left += delta;
    },
    take(dt) {
      const step = reduce() ? left : left * -Math.expm1(-dt / 0.043);
      if (Math.abs(left - step) < 1e-6) {
        const rest = left;
        left = 0;
        return rest;
      }
      left -= step;
      return step;
    },
    reset() {
      left = 0;
    },
  };
}

export function wheel(canvas, emit, { busy, catchMotion, midpoint }) {
  const zoom = glide(),
    turn = glide();
  let pivot,
    dx = 0,
    dy = 0;
  let route,
    last = -Infinity,
    gesture,
    nativeEnd = -Infinity;

  function local(e) {
    const r = canvas.getBoundingClientRect();
    return Number.isFinite(e.clientX) && Number.isFinite(e.clientY)
      ? [e.clientX - r.left, e.clientY - r.top]
      : midpoint();
  }
  function zoomBy(logScale, x, y) {
    pivot = Number.isFinite(x) && Number.isFinite(y) ? [x, y] : midpoint();
    zoom.push(logScale);
  }
  function targetZoom(logScale) {
    zoom.reset();
    zoomBy(logScale);
  }
  function turnBy(radians) {
    pivot = midpoint();
    turn.push(-radians);
  }
  function stop() {
    zoom.reset();
    turn.reset();
    dx = dy = 0;
    gesture = route = null;
    last = nativeEnd = -Infinity;
  }

  function scroll(e) {
    e.preventDefault();
    if (busy() || gesture || e.timeStamp - nativeEnd < 70) return;
    catchMotion();
    const mode = e.deltaMode;
    const unit = mode === 1 ? linePx : mode === 2 ? canvas.clientHeight : 1;
    const x = e.deltaX * unit,
      y = e.deltaY * unit;
    if (!x && !y) return;
    const action = wheelAction(e);
    const modified = e.ctrlKey || e.altKey || e.metaKey || e.shiftKey;
    // Once the fingers start a slide, its momentum packets can have
    // perfectly round pixel values too. Keep them on the same route.
    if (!route || e.timeStamp - last > 120 || modified || route !== 'pan') route = action;
    last = e.timeStamp;
    pivot = local(e);
    if (route === 'turn') turn.push((y || x) * turnPerPixel);
    else if (route === 'zoom') {
      const speed = e.ctrlKey && !mode ? 0.01 : 0.002;
      zoom.push(clamp(-(y || x) * speed, -0.7, 0.7));
    } else {
      dx -= x;
      dy -= y;
    }
  }

  // WebKit exposes simultaneous magnification and rotation as cumulative
  // values from gesturestart. Real touch pointers already report both.
  function native(e) {
    e.preventDefault();
    if (busy()) return;
    const scale = e.scale > 0 ? e.scale : 1;
    const angle = Number.isFinite(e.rotation) ? e.rotation : 0;
    if (e.type === 'gesturestart') {
      catchMotion();
      stop();
      gesture = { scale, angle };
      pivot = e.clientX || e.clientY ? local(e) : midpoint();
    } else if (gesture && e.type === 'gesturechange') {
      const delta = ((angle - gesture.angle) * Math.PI) / 180;
      const magnify = Math.log(scale / gesture.scale);
      if (Math.abs(delta) < Math.PI / 2) turn.push(delta);
      if (Math.abs(magnify) < 1.2) zoom.push(magnify);
      gesture = { scale, angle };
    } else {
      nativeEnd = e.timeStamp;
      gesture = null;
    }
  }

  function step(dt) {
    const logScale = zoom.take(dt),
      angle = turn.take(dt);
    if (!dx && !dy && !logScale && !angle) return !!gesture;
    const from = dx || dy ? midpoint() : pivot;
    const to = [from[0] + dx, from[1] + dy];
    emit({ from, to, scale: Math.exp(logScale), angle }, dx || dy ? 'wheel' : 'gesture');
    dx = dy = 0;
    return true;
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    canvas.addEventListener(type, native, { passive: false });
  }
  return { step, stop, zoomBy, targetZoom, turnBy };
}
