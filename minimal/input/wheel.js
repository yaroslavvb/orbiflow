// A trackpad already sends its momentum tail. Integrate its pixel deltas
// exactly once. Discrete wheel zoom and dial actions need a short glide.
import { clamp } from '../math.js';
import { locate, reducedMotion } from './contacts.js';

const turnPerPixel = Math.PI / 520;

// A modifier decides first. Once the fingers start a slide, its momentum
// packets can have perfectly round pixel values too, so they stay a slide.
// Otherwise a line or page unit or a multiple of a common mouse notch is a
// wheel, and small and fractional deltas are more likely two fingers.
function wheelAction(e, sliding) {
  if (e.ctrlKey || e.metaKey || e.altKey) return 'zoom';
  if (e.shiftKey) return 'turn';
  if (sliding || e.deltaX) return 'pan';
  return e.deltaMode || [50, 53, 80, 120, 125].some((n) => e.deltaY % n === 0) ? 'zoom' : 'pan';
}

// One smooth increment of what is left per drawn frame. An exact final
// increment keeps an optical zoom pinned under the pointer.
function portion(left, dt) {
  const step = reducedMotion() ? left : left * -Math.expm1(-dt / 0.043);
  return Math.abs(left - step) < 1e-6 ? left : step;
}

export function wheel(canvas, emit, touch, midpoint) {
  let left, pivot, gesture, slideEnd, quietEnd;
  function stop() {
    left = { x: 0, y: 0, zoom: 0, turn: 0 };
    gesture = null;
    slideEnd = quietEnd = 0;
  }
  stop();

  function scroll(e) {
    e.preventDefault();
    const t = e.timeStamp;
    if (touch.held() || gesture || t < quietEnd) return;
    touch.stop();
    const unit = [1, 16, canvas.clientHeight][e.deltaMode];
    const x = e.deltaX * unit,
      y = e.deltaY * unit;
    if (!x && !y) return;
    const action = wheelAction(e, t <= slideEnd);
    slideEnd = action === 'pan' ? t + 120 : 0;
    pivot = locate(canvas, e);
    if (action === 'turn') left.turn += (y || x) * turnPerPixel;
    else if (action === 'zoom') {
      const speed = e.ctrlKey && !e.deltaMode ? 0.01 : 0.002;
      left.zoom += clamp(-(y || x) * speed, -0.7, 0.7);
    } else {
      left.x -= x;
      left.y -= y;
    }
  }

  // WebKit exposes simultaneous magnification and rotation as cumulative
  // values from gesturestart. Real touch pointers already report both.
  function native(e) {
    e.preventDefault();
    if (touch.held()) return;
    const { type, scale, rotation } = e;
    if (type === 'gesturestart') {
      touch.stop();
      stop();
      gesture = { scale, rotation };
      pivot = e.clientX || e.clientY ? locate(canvas, e) : midpoint();
    } else if (gesture && type === 'gesturechange') {
      const turn = ((rotation - gesture.rotation) * Math.PI) / 180,
        zoom = Math.log(scale / gesture.scale);
      if (Math.abs(turn) < Math.PI / 2) left.turn += turn;
      if (Math.abs(zoom) < 1.2) left.zoom += zoom;
      gesture = { scale, rotation };
    } else {
      gesture = null;
      quietEnd = e.timeStamp + 70;
    }
  }

  function step(dt) {
    const { x, y } = left,
      zoom = portion(left.zoom, dt),
      turn = portion(left.turn, dt),
      pan = x || y;
    if (!pan && !zoom && !turn) return !!gesture;
    left = { x: 0, y: 0, zoom: left.zoom - zoom, turn: left.turn - turn };
    const from = pan ? midpoint() : pivot;
    const to = [from[0] + x, from[1] + y];
    emit({ from, to, scale: Math.exp(zoom), angle: turn }, pan ? 'wheel' : 'gesture');
    return true;
  }
  function zoomBy(logScale, ...at) {
    pivot = at.length ? at : midpoint();
    left.zoom += logScale;
  }
  function targetZoom(logScale) {
    left.zoom = 0;
    zoomBy(logScale);
  }
  function turnBy(radians) {
    pivot = midpoint();
    left.turn -= radians;
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    canvas.addEventListener(type, native, { passive: false });
  return { step, stop, zoomBy, targetZoom, turnBy };
}
