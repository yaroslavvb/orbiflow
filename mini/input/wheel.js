// The mouse wheel, the trackpad and, in Safari, its pinch and twist. A trackpad sends its
// own momentum, so follow its trail. The picture comes after all of this softly, as it
// does after a finger, and so it does after what a card asks for.
import { clamp, minus, sum } from '../math.js';
import { locate, reducedMotion } from './contacts.js';
import { glide, throwOf, wayOf } from './release.js';
import { follower, none, pixels, trail } from './trail.js';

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

export function wheel(canvas, emit, touch, midpoint) {
  const slide = trail();
  const soft = follower();
  let asked, pivot, pinch, coast, slideEnd, quietEnd;
  const left = () => sum(asked, soft.left());
  const ask = (turn, zoom) => (asked = sum(asked, [0, 0, turn, zoom]));
  function stop() {
    asked = none;
    soft.clear();
    slide.start(0, none);
    pinch = coast = null;
    slideEnd = quietEnd = 0;
  }
  stop();

  // The end of a pinch can get lost, in Safari when the pointer leaves the picture. What comes
  // long after the last news of it is something new.
  function renew(t) {
    if (!pinch || t - pinch.heard < 500) return;
    stop();
    touch.stop();
  }

  function scroll(e) {
    e.preventDefault();
    const t = e.timeStamp;
    renew(t);
    if (touch.held() || t < quietEnd) return;
    touch.stop();
    const unit = [1, 16, canvas.clientHeight][e.deltaMode];
    const x = e.deltaX * unit;
    const y = e.deltaY * unit;
    if (!x && !y) return;
    coast = null;
    const sliding = t <= slideEnd;
    const action = wheelAction(e, sliding);
    slideEnd = action === 'pan' ? t + 120 : 0;
    pivot = locate(canvas, e);
    if (action === 'turn') ask((y || x) * turnPerPixel, 0);
    else if (action === 'zoom') {
      const speed = e.ctrlKey && !e.deltaMode ? 0.01 : 0.002; // a pinch comes as small steps with Ctrl
      ask(0, clamp(-(y || x) * speed, -0.7, 0.7));
    } else {
      // The fingers went the way of the first event in the time before it.
      const { place } = slide.marks().at(-1);
      if (!sliding) slide.add(t - 8, place);
      slide.add(t, minus(place, [x, y, x, y]));
    }
  }

  // On an iPad no momentum comes after a slide, and a page does not hear when the fingers come
  // down on the trackpad or leave it. Our app tells its own. The picture then runs on as after a
  // finger, unless they stood, and stops where they rest again.
  function rest({ timeStamp }) {
    if (timeStamp > quietEnd) coast = null;
  }
  function lift({ timeStamp }) {
    const { t } = slide.marks().at(-1);
    if (timeStamp - t > 80 || touch.held() || reducedMotion()) return;
    coast = throwOf(slide, t)?.velocity;
    [slideEnd, quietEnd] = [0, timeStamp + 70];
  }

  // WebKit tells how far two fingers on a trackpad have parted and turned since they began.
  // Take them for two on the glass that began 140 px apart. A pinch and a twist can come as
  // two runs that overlap, each with the other's number at rest. Real touches come here too.
  const acts = { gesturestart: 'down', gesturechange: 'move', gestureend: 'up' };
  function native(e) {
    e.preventDefault();
    const { type, timeStamp, scale, rotation, clientX, clientY } = e;
    if (type === 'gesturestart') renew(timeStamp);
    if (type === 'gesturestart' && !touch.held()) {
      stop();
      const { left, top } = canvas.getBoundingClientRect();
      const [x, y] = clientX || clientY ? [clientX, clientY] : sum(midpoint(), [left, top]);
      pinch = { runs: 0, x, y, scale, rotation, half: 70, turn: 0 };
    }
    if (!pinch) return;
    pinch.heard = timeStamp;
    pinch.runs += { gesturestart: 1, gestureend: -1 }[type] ?? 0;
    // A leap is the seam between two runs.
    const zoom = scale === 1 ? 0 : scale / pinch.scale;
    const turn = rotation && ((rotation - pinch.rotation) * Math.PI) / 180;
    if (zoom > 0.7 && zoom < 1.4) pinch.half *= zoom;
    if (Math.abs(turn) < 0.7) pinch.turn += turn;
    if (zoom) pinch.scale = scale;
    if (turn) pinch.rotation = rotation;
    if (type !== 'gesturechange' && pinch.runs !== (type === 'gesturestart' ? 1 : 0)) return;
    const act = acts[type];
    for (const side of [-1, 1]) {
      const x = pinch.x + side * pinch.half * Math.cos(pinch.turn);
      const y = pinch.y + side * pinch.half * Math.sin(pinch.turn);
      touch[act]({ type: 'pointer' + act, pointerId: side - 2, clientX: x, clientY: y, timeStamp });
    }
    if (type === 'gestureend') {
      pinch = null;
      quietEnd = timeStamp + 70;
    }
  }

  function step(now, dt) {
    const ms = 1000 * dt;
    const [from, to, took] = slide.read(now);
    const further = glide(coast, ms - took);
    const way = [asked, wayOf(from, to), further.way].reduce(sum);
    [asked, coast] = [none, further.rest];
    const shown = soft.step(way, ms, reducedMotion() ? 0 : 24);
    if (pixels(shown)) emit({ at: pivot, way: shown, holds: true, runs: true, source: 'wheel' });
    return !!coast || !soft.rests();
  }
  function zoomBy(logScale) {
    pivot = midpoint();
    ask(0, logScale - left()[3]);
  }
  function turnBy(radians) {
    pivot = midpoint();
    ask(-radians, 0);
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  canvas.addEventListener('slidestart', rest);
  canvas.addEventListener('slideend', lift);
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    canvas.addEventListener(type, native, { passive: false });
  return { step, stop, zoomBy, turnBy, left };
}
