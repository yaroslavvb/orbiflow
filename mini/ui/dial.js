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

// A circular control to pick a tick, in whole degrees. read() gives what the compass shows.
export function dial(id, title, read, pick) {
  let value, held, drawn;
  function live() {
    const shown = read();
    value = degrees(shown.angle ?? 0);
    ring.ariaValueNow = value;
    ring.ariaValueText = shown.angle == null ? 'None' : value + '°';
    const body = compass(shown);
    if (body !== drawn) ring.replaceChildren(draw((drawn = body), 112, 112));
  }
  // The tick with the least of some number.
  const least = (of) => read().ticks.reduce((a, b) => (of(b) < of(a) ? b : a));
  // The next one, counterclockwise for a step above zero.
  function nudge(step) {
    pick(least((tick) => mod(Math.sign(step) * (tick - value) - 0.5, 360)));
    live();
  }
  function follow(e) {
    const r = ring.getBoundingClientRect();
    const at = [e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY];
    if (Math.hypot(...at) > 6) pick(least((tick) => Math.abs(shortest(bearingOf(at) - tick))));
  }
  const arrows = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
  const ring = el('div.dial', {
    ...{ id, live, role: 'slider', tabIndex: 0, label: title, ariaValueMin: 0, ariaValueMax: 359 },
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
    onkeydown(e) {
      if (!arrows[e.key]) return;
      e.preventDefault();
      nudge(arrows[e.key]);
    },
  });
  return ring;
}
