// The dial of Play, a circle on which one picks a direction.
import { bearingOf, degrees, mod, shortest } from '../math.js';
import { el } from './elements.js';
import { dot, draw } from './icons.js';

// The face of the dial, on a grid of 112 units. It has a dot for each tick, a larger one for a way, small arrows
// outside and a large one, dotted when nobody has chosen it and bent for a turn.
const turned = (angle, body) => `<g transform="translate(56 56) rotate(${-angle})">${body}</g>`;
function compass({ angle, inherited, lit, ticks, ways }) {
  const dots = ticks.map((tick) => {
    const isWay = ways.includes(tick);
    const color = tick === lit ? 'var(--accent)' : isWay ? 'var(--muted)' : 'inherit';
    const r = tick === lit ? 4.6 : isWay ? 3.2 : 1.8;
    const outside = tick % 90 ? '' : '<path stroke-width="1" d="M46.5 0h6M50.5-2l2 2-2 2"/>';
    return turned(tick, `<g color="${color}">${dot(40, 0, r)}${outside}</g>`);
  });
  const look = inherited ? 'stroke="currentColor" stroke-dasharray="1 6"' : 'stroke="var(--accent)"';
  const arrow = angle == null ? 'M0-22A22 22 0 1 0 19 11M23.5 3.5 19 11 12 8' : 'M-22 0H26M17-6l9 6-9 6';
  const rim = '<circle cx="56" cy="56" r="40" stroke="var(--line)"/>';
  return rim + dots.join('') + turned(angle ?? 0, `<path stroke-width="3" ${look} d="${arrow}"/>`);
}

// The tick with the least of some number.
const least = (ticks, of) => ticks.reduce((a, b) => (of(b) < of(a) ? b : a));

// The dial shows the bearing of the selected path, and can set another.
export function directionDial({ state, eye, go }) {
  let held, drawn;
  // Its ticks, in whole degrees: the ways to the next centers, and the compass where there is room beside them.
  function read() {
    const ways = eye.ways().map(({ angle }) => angle);
    const free = (tick) => ways.every((way) => Math.abs(shortest(way - tick)) > 9);
    return { ways, ticks: [...ways, ...[0, 45, 90, 135, 180, 225, 270, 315].filter(free)] };
  }
  function live() {
    const { ways, ticks } = read();
    const angle = eye.bearing();
    const inherited = state.dir == null;
    // The dot by which Play goes is lit, and that of a way also while the view is still led over to it.
    const off = (tick) => (angle == null ? Infinity : Math.abs(shortest(tick - angle)));
    const next = least(ticks, off);
    const lit = !inherited && off(next) < (state.path.angle == null ? 1 : 20) ? next : null;
    ring.ariaValueNow = degrees(angle ?? 0);
    ring.ariaValueText = angle == null ? 'None' : degrees(angle) + '°';
    const body = compass({ angle, inherited, lit, ticks, ways });
    if (body !== drawn) ring.replaceChildren(draw((drawn = body), 112, 112));
  }
  // Go by the tick with the least of some number, unless Play does so already. A flick can have left a plain
  // way with the angle of a dot.
  function pick(of) {
    const { ways, ticks } = read();
    const angle = least(ticks, of);
    const { path, playing } = state;
    const isOn = angle === (ways.includes(angle) ? path.angle : path.bearing);
    if (!isOn || !playing) go(String(angle));
  }
  function follow(e) {
    const r = ring.getBoundingClientRect();
    const at = [e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY];
    if (Math.hypot(...at) > 6) pick((tick) => Math.abs(shortest(bearingOf(at) - tick)));
  }
  const arrows = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }; // counterclockwise above zero
  const title = 'Direction of Play. Light dots lead to the next centers.';
  const ring = el('div#direction.dial', {
    ...{ live, role: 'slider', tabIndex: 0, label: title, ariaValueMin: 0, ariaValueMax: 359 },
    onpointerdown(e) {
      if (held != null || e.button !== 0) return;
      held = e.pointerId;
      ring.setPointerCapture(held);
      follow(e);
    },
    onpointermove: (e) => e.pointerId === held && follow(e),
    onlostpointercapture(e) {
      if (e.pointerId === held) held = null;
    },
    // To the next tick.
    onkeydown(e) {
      const way = arrows[e.key];
      if (!way) return;
      e.preventDefault();
      const now = degrees(eye.bearing() ?? 0);
      pick((tick) => mod(way * (tick - now) - 0.5, 360));
    },
  });
  return ring;
}
