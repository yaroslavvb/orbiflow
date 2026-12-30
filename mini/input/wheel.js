// The mouse wheel, the trackpad and, in Safari, its pinch and twist. A trackpad sends its
// own momentum, so follow its trail. The picture comes after all of this softly, as it
// does after a finger.
import { clamp, minus, sum, times } from '../math.js';
import { locate, reducedMotion } from './contacts.js';
import { none, pixels } from './grip.js';
import { pull, throwOf } from './release.js';
import { follower, trail } from './trail.js';

const turnPerPixel = Math.PI / 520;

// How many notches of a mouse's wheel an event is, up counting as more, and 0 for two fingers.
// Browsers also give an older count of 120 to a notch, be it the 4 pixels of Chrome on a Mac or the
// 100 of Windows, and a multiple of that for a quick one. Two fingers have exactly three to a
// pixel, or more where the page is magnified. With Shift a wheel can come sideways.
function notches({ deltaMode, shiftKey, deltaX, deltaY, wheelDeltaX, wheelDeltaY }) {
  const sideways = shiftKey && !deltaY;
  if (deltaX && !sideways) return 0;
  const [delta, count = 0] = sideways ? [deltaX, wheelDeltaX] : [deltaY, wheelDeltaY];
  const [size, fingers] = [Math.abs(count), 3 * Math.abs(delta)];
  const broken = size + 2 < 0.8 * fingers || size > 4.5 * fingers; // a part of a notch
  return deltaMode || (size % 120 ? broken : size !== fingers) ? clamp(count / 120, -3, 3) : 0;
}

export function wheel(canvas, emit, touch, midpoint) {
  const slide = trail();
  const soft = follower();
  const even = follower(3); // for the notches of a mouse, which come one by one
  let pivot, pinch, coast, slideEnd, quietEnd;
  function stop() {
    soft.clear();
    even.clear();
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
    const [x, y] = times(unit, [e.deltaX, e.deltaY]);
    if (!x && !y) return;
    coast = null;
    // A pinch comes with Ctrl, in small steps that each count as a notch.
    const steps = notches(e);
    const pinched = steps && e.ctrlKey && !e.deltaMode;
    // Once the fingers start a slide, its momentum packets can look like anything, and a key
    // that comes down meanwhile is about something else. So they stay a slide.
    const sliding = t <= slideEnd && !pinched;
    const zooms = !sliding && (e.ctrlKey || e.metaKey || e.altKey || (steps && !e.shiftKey));
    const turns = !sliding && !zooms && e.shiftKey;
    slideEnd = zooms || turns ? 0 : t + 120;
    pivot = locate(canvas, e);
    if (steps && !sliding && !pinched)
      even.take(turns ? [0, 0, (steps * Math.PI) / 12, 0] : [0, 0, 0, 0.14 * steps]);
    else if (turns) soft.take([0, 0, -(y || x) * turnPerPixel, 0]);
    else if (zooms) soft.take([0, 0, 0, clamp(-(y || x) * (e.ctrlKey ? 0.01 : 0.002), -0.7, 0.7)]);
    else {
      // The fingers went the way of the first event in the time before it.
      const { place } = slide.marks().at(-1);
      if (!sliding) slide.add(t - 8, place);
      slide.add(t, minus(place, [x, y, x, y]));
    }
  }

  // On an iPad no momentum comes after a slide, and a page does not hear when the fingers come
  // down on the trackpad or leave it. Our app tells its own. The picture then runs on as after a
  // finger, unless they stood, and stops where they land again.
  function land({ timeStamp }) {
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
    const act = acts[e.type];
    const { timeStamp, scale, rotation, clientX, clientY } = e;
    if (act === 'down') renew(timeStamp);
    if (act === 'down' && !touch.held()) {
      stop();
      const { left, top } = canvas.getBoundingClientRect();
      const [x, y] = clientX || clientY ? [clientX, clientY] : sum(midpoint(), [left, top]);
      pinch = { runs: 0, x, y, scale, rotation, half: 70, turn: 0 };
    }
    if (!pinch) return;
    pinch.heard = timeStamp;
    // A leap is the seam between two runs.
    const zoom = scale === 1 ? 0 : scale / pinch.scale;
    const turn = rotation && ((rotation - pinch.rotation) * Math.PI) / 180;
    if (zoom > 0.7 && zoom < 1.4) pinch.half *= zoom;
    if (Math.abs(turn) < 0.7) pinch.turn += turn;
    if (zoom) pinch.scale = scale;
    if (turn) pinch.rotation = rotation;
    // The first run brings the two down, and the last one lifts them.
    if (act === 'down' && pinch.runs++) return;
    if (act === 'up' && --pinch.runs) return;
    for (const side of [-1, 1]) {
      const x = pinch.x + side * pinch.half * Math.cos(pinch.turn);
      const y = pinch.y + side * pinch.half * Math.sin(pinch.turn);
      // No real pointer has a number below zero.
      const finger = { type: 'pointer' + act, pointerType: 'trackpad', pointerId: side - 2, timeStamp };
      touch[act]({ ...finger, clientX: x, clientY: y });
    }
    if (act === 'up') {
      pinch = null;
      quietEnd = timeStamp + 70;
    }
  }

  function step(now, dt) {
    const ms = 1000 * dt;
    coast = pull(soft, slide.read(now), coast, ms);
    const slow = reducedMotion() ? 0 : 1;
    const shown = sum(soft.step(ms, 24 * slow), even.step(ms, 52 * slow));
    if (pixels(shown)) emit({ source: 'wheel', at: pivot, end: pivot, way: shown, runs: true });
    return !!coast || !soft.rests() || !even.rests();
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  canvas.addEventListener('slidestart', land);
  canvas.addEventListener('slideend', lift);
  for (const type in acts) canvas.addEventListener(type, native, { passive: false });
  return { step, stop };
}
