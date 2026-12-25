// The mouse wheel, the trackpad and, in Safari, its pinch and twist. A trackpad sends its
// own momentum, so follow its trail. The picture comes after all of this softly, as it
// does after a finger, and so it does after what a card asks for.
import { clamp, minus, sum } from '../math.js';
import { locate, reducedMotion } from './contacts.js';
import { glide, throwOf, wayOf } from './release.js';
import { follower, none, pixels, trail } from './trail.js';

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
  let asked, spun, pivot, pinch, coast, slideEnd, quietEnd;
  const left = () => [asked, spun, soft.left(), even.left()].reduce(sum);
  const ask = (turn, zoom) => (asked = sum(asked, [0, 0, turn, zoom]));
  function stop() {
    asked = spun = none;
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
    const x = e.deltaX * unit;
    const y = e.deltaY * unit;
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
      spun = sum(spun, turns ? [0, 0, (-steps * Math.PI) / 12, 0] : [0, 0, 0, 0.14 * steps]);
    else if (turns) ask((y || x) * turnPerPixel, 0);
    else if (zooms) ask(0, clamp(-(y || x) * (e.ctrlKey ? 0.01 : 0.002), -0.7, 0.7));
    else {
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
    const slow = reducedMotion() ? 0 : 1;
    const shown = sum(soft.step(way, ms, 24 * slow), even.step(spun, ms, 52 * slow));
    [asked, spun, coast] = [none, none, further.rest];
    if (pixels(shown)) emit({ at: pivot, way: shown, holds: true, runs: true, source: 'wheel' });
    return !!coast || !soft.rests() || !even.rests();
  }
  function askInMiddle(turn, zoom) {
    pivot = midpoint();
    ask(turn, zoom);
  }

  canvas.addEventListener('wheel', scroll, { passive: false });
  canvas.addEventListener('slidestart', rest);
  canvas.addEventListener('slideend', lift);
  for (const type in acts) canvas.addEventListener(type, native, { passive: false });
  return { step, stop, askInMiddle, left };
}
