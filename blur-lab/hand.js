// The hand on the picture: a mouse, a finger, a pen, two fingers, a trackpad or a wheel.
//
// It drags the pattern, or turns it round the middle. Two fingers and a wheel also change the size.
import { locate } from '../mini/input/contacts.js';
import { trail } from '../mini/input/trail.js';
import { wheelUnit, wheelZoom } from '../src/wheel-kind.js';
import { createWheelReader } from '../src/wheel-route.js';

const rested = 50; // ms without news, after which a hand lets go of nothing
const slack = 5; // px that a press may move and still be a tap

/** `catches` tells whether a press alone stops the pattern. Otherwise only a hand that moves takes it. */
export function hand(canvas, { catches, pressed, tapped, thrown, zoomed }) {
  const points = new Map();
  const [path, scroll] = [trail(), trail()];
  const wheels = createWheelReader();
  let spread = 0;
  let tap; // where the first finger came down, as long as it may be a tap
  let takes = false;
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
    if (e.button > 0) return;
    points.set(e.pointerId, locate(canvas, e));
    tap = points.size === 1 ? { at: middle(), t: e.timeStamp } : null;
    takes = catches() || points.size > 1;
    path.start(e.timeStamp, middle());
    spread = apart();
    canvas.setPointerCapture(e.pointerId);
    pressed();
  }
  function move(e) {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, locate(canvas, e));
    if (tap && Math.hypot(...middle().map((x, i) => x - tap.at[i])) > slack) {
      tap = null;
      if (!takes) path.start(e.timeStamp, middle());
      takes = true;
    }
    path.add(e.timeStamp, middle());
    const now = apart();
    if (spread > 20 && now > 20) zoomed(now / spread);
    spread = now;
  }
  function up(e) {
    if (!points.delete(e.pointerId)) return;
    if (points.size) {
      path.start(e.timeStamp, middle());
      spread = apart();
      return;
    }
    const [a, b] = [path.marks()[0], path.marks().at(-1)];
    const way = [b.place[0] - a.place[0], b.place[1] - a.place[1]];
    const quick = !tap && e.type === 'pointerup' && e.timeStamp - b.t < rested && Math.hypot(...way) > 3;
    const seconds = Math.max(e.timeStamp - a.t, 12) / 1000;
    if (takes) thrown(quick ? way.map((d) => d / seconds) : null);
    if (tap && e.type === 'pointerup' && e.timeStamp - tap.t < 400) tapped();
    takes = false;
  }
  function wheel(e) {
    e.preventDefault();
    wheels.read(e, e.timeStamp);
    if (wheels.does === 'zoom') return zoomed(Math.exp(wheels.kind === 'mouse' ? wheelZoom(e) : -0.01 * e.deltaY * wheelUnit(e)));
    if (wheels.does !== 'slide') return;
    const { place } = scroll.marks().at(-1);
    if (e.timeStamp > rolling) scroll.add(e.timeStamp - 8, place);
    scroll.add(e.timeStamp, [place[0] - e.deltaX * wheelUnit(e), place[1] - e.deltaY * wheelUnit(e)]);
    rolling = e.timeStamp + 120;
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  for (const type of ['contextmenu', 'selectstart', 'gesturestart', 'gesturechange'])
    canvas.addEventListener(type, (e) => e.preventDefault());

  return {
    /** The way since the last picture, from one place to another, or null when no hand is on it. */
    step(now) {
      const [a, b] = path.read(now);
      const [p, q] = scroll.read(now);
      if (points.size && takes) return { from: a, to: b };
      const [x, y] = [q[0] - p[0], q[1] - p[1]];
      return now < rolling || x || y ? { by: [x, y] } : null;
    },
  };
}
