// The mouse wheel, the trackpad and, in Safari, its pinch and twist. A trackpad sends
// its own momentum, so follow its trail. The notches of a wheel need a short glide, and
// so do the zoom and the turn that a card asks for.
import { clamp, minus } from '../math.js';
import { trail } from './trail.js';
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

// The part of what is left that one picture takes. The last one takes all of it, or
// the glide would go on unseen for half a minute and hold up Play.
function portion(left, dt) {
  const step = reducedMotion() ? left : left * -Math.expm1(-dt / 0.043);
  return Math.abs(left - step) < 1e-6 ? left : step;
}

export function wheel(canvas, emit, touch, midpoint) {
  const slide = trail();
  let left, pivot, gesture, slideEnd, quietEnd;
  function stop() {
    left = { zoom: 0, turn: 0 };
    slide.start(0, [0, 0]);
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
    const x = e.deltaX * unit;
    const y = e.deltaY * unit;
    if (!x && !y) return;
    const sliding = t <= slideEnd;
    const action = wheelAction(e, sliding);
    slideEnd = action === 'pan' ? t + 120 : 0;
    pivot = locate(canvas, e);
    if (action === 'turn') left.turn += (y || x) * turnPerPixel;
    else if (action === 'zoom') {
      const speed = e.ctrlKey && !e.deltaMode ? 0.01 : 0.002; // a pinch comes as small steps with Ctrl
      left.zoom += clamp(-(y || x) * speed, -0.7, 0.7);
    } else {
      // The fingers went the way of the first event in the time before it.
      const { place } = slide.marks().at(-1);
      if (!sliding) slide.add(t - 8, place);
      slide.add(t, minus(place, [x, y]));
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
      const turn = ((rotation - gesture.rotation) * Math.PI) / 180;
      const zoom = Math.log(scale / gesture.scale);
      if (Math.abs(turn) < Math.PI / 2) left.turn += turn;
      if (Math.abs(zoom) < 1.2) left.zoom += zoom;
      gesture = { scale, rotation };
    } else {
      gesture = null;
      quietEnd = e.timeStamp + 70;
    }
  }

  function step(now, dt) {
    const [a, b] = slide.read(now);
    const [x, y] = minus(b, a);
    const zoom = portion(left.zoom, dt);
    const turn = portion(left.turn, dt);
    const pan = x || y;
    if (!pan && !zoom && !turn) return !!gesture;
    left = { zoom: left.zoom - zoom, turn: left.turn - turn };
    const from = pan ? midpoint() : pivot;
    const to = [from[0] + x, from[1] + y];
    emit({ from, to, scale: Math.exp(zoom), angle: turn }, 'wheel');
    return true;
  }
  function zoomBy(logScale) {
    pivot = midpoint();
    left.zoom = logScale;
  }
  function turnBy(radians) {
    pivot = midpoint();
    left.turn -= radians;
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    canvas.addEventListener(type, native, { passive: false });
  return { step, stop, zoomBy, turnBy, left: () => left };
}
