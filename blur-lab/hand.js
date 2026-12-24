// The hand on the picture: a mouse, a finger, a pen, two fingers, a trackpad or a wheel.
//
// It drags the pattern, or turns it round the middle. Two fingers and a wheel also change the size.
import { locate } from '../mini/input/contacts.js';
import { trail } from '../mini/input/trail.js';
import { wheelUnit, wheelZoom } from '../src/wheel-kind.js';
import { createWheelReader } from '../src/wheel-route.js';

const rested = 50; // ms without news, after which a hand lets go of nothing
const parting = 100; // ms between two fingers that leave together
const slowest = 100; // px a second that still are a throw
const slack = { mouse: 5, touch: 10, pen: 5 }; // px that a press may move and still be a tap

/** `catches` tells whether a press alone stops the pattern. Otherwise only a hand that moves takes it. */
export function hand(canvas, { catches, pressed, tapped, thrown, zoomed }) {
  const points = new Map();
  const [path, scroll] = [trail(70), trail(70)];
  const wheels = createWheelReader();
  let pen; // a pen has the picture for itself, for the palm rests beside it
  let spread = 0;
  let tap; // where the first finger came down, as long as it may be a tap
  let takes = false;
  let parted = -Infinity; // when the last but one finger went
  let rolling = -Infinity; // until when a scroll goes on
  for (const way of [path, scroll]) way.start(0, [0, 0]);

  const middle = () => {
    const all = [...points.values()];
    return [0, 1].map((i) => all.reduce((sum, p) => sum + p[i], 0) / all.length);
  };
  const apart = () => {
    const [a, b] = [...points.values()];
    return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  };
  function down(e) {
    if (e.button > 0 || (pen !== undefined && e.pointerType !== 'pen')) return;
    if (e.pointerType === 'pen') {
      points.clear();
      pen = e.pointerId;
    }
    points.set(e.pointerId, locate(canvas, e));
    tap = points.size === 1 ? { at: middle(), t: e.timeStamp } : null;
    takes = catches() || points.size > 1;
    path.start(e.timeStamp, middle());
    spread = apart();
    pressed();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // The contact has ended already.
    }
  }
  function move(e) {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, locate(canvas, e));
    if (tap && Math.hypot(...middle().map((x, i) => x - tap.at[i])) > (slack[e.pointerType] ?? 5)) {
      tap = null;
      if (!takes) path.start(e.timeStamp, middle());
      takes = true;
    }
    path.add(e.timeStamp, middle());
    const now = apart();
    if (spread > 20 && now > 20) zoomed(now / spread, middle());
    spread = now;
  }
  function up(e) {
    if (!points.delete(e.pointerId)) return;
    if (e.pointerId === pen) pen = undefined;
    if (points.size) {
      parted = e.timeStamp;
      path.start(e.timeStamp, middle());
      spread = apart();
      return;
    }
    const marks = path.marks();
    const [a, b] = [marks[0], marks.at(-1)];
    const velocity = [0, 1].map((i) => (1000 * (b.place[i] - a.place[i])) / Math.max(b.t - a.t, 8));
    const quick = !tap && e.type === 'pointerup' && e.timeStamp - b.t < rested && e.timeStamp - parted > parting;
    if (takes) thrown(quick && Math.hypot(...velocity) > slowest ? velocity : null, b.place);
    if (tap && e.type === 'pointerup' && e.timeStamp - tap.t < 400) tapped();
    takes = false;
  }
  function wheel(e) {
    e.preventDefault();
    wheels.read(e, e.timeStamp);
    if (wheels.does === 'zoom') return zoomed(Math.exp(wheels.kind === 'mouse' ? wheelZoom(e) : -0.01 * e.deltaY * wheelUnit(e)), locate(canvas, e));
    if (wheels.does !== 'slide') return;
    const { place } = scroll.marks().at(-1);
    if (e.timeStamp > rolling) scroll.add(e.timeStamp - 8, place);
    scroll.add(e.timeStamp, [place[0] - e.deltaX * wheelUnit(e), place[1] - e.deltaY * wheelUnit(e)]);
    rolling = e.timeStamp + 120;
  }
  // Safari tells of two fingers on a trackpad in events of its own. Those on the glass are pointers there too.
  let size = 1;
  function pinch(e) {
    e.preventDefault();
    if (e.type === 'gesturechange' && !points.size) zoomed(e.scale / size, locate(canvas, e));
    size = e.type === 'gesturechange' ? e.scale : 1;
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) canvas.addEventListener(type, pinch);
  // Without a click of its own a finger presses nothing that comes to lie under it.
  for (const type of ['contextmenu', 'selectstart', 'touchstart']) canvas.addEventListener(type, (e) => e.preventDefault(), { passive: false });

  return {
    /** The way since the last picture, from one place to another, or null when no hand is on it. */
    step(now) {
      const [a, b] = path.read(now);
      const [p, q] = scroll.read(now);
      if (points.size && takes) return { from: a, to: b, pinch: points.size > 1 };
      const [x, y] = [q[0] - p[0], q[1] - p[1]];
      return now < rolling || x || y ? { by: [x, y] } : null;
    },
  };
}
