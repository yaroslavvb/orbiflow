// The two controls of the card of Play, a slider and a dial.
import { bearingOf, clamp, degrees, mod, shortest } from '../math.js';
import { el } from './elements.js';
import { dot, draw } from './icons.js';

// One mouse notch, or enough accumulated trackpad travel, moves one step. A
// side-to-side slide moves in the direction of the thumb.
function notches(move) {
  let rest = 0;
  let last = 0;
  return (e) => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
    if (e.timeStamp - last > 180 || delta * rest < 0) rest = 0;
    last = e.timeStamp;
    rest += e.deltaMode ? Math.sign(delta) : clamp(delta / 36, -1, 1);
    const n = Math.trunc(rest);
    rest -= n;
    if (n) move(n);
  };
}

// A row with a name, a range and its value, and under it a key for each of its stops. read() gives the value
// and its text, and so does each stop. A dragged thumb catches on a stop that is near, but an arrow or a notch
// always takes one step.
export function slider(id, name, [min, max], read, update, stops) {
  let dragging = false;
  const settle = () => (dragging = false);
  const output = el('output.muted');
  const input = el('input', {
    ...{ id, type: 'range', ariaLabel: name, min, max, step: 0.01 },
    onpointerdown: () => (dragging = true),
    onpointerup: settle,
    onpointercancel: settle,
    onblur: settle,
    onkeydown: settle,
    oninput() {
      const x = input.valueAsNumber;
      const [near = x] = (dragging && stops.find(([at]) => Math.abs(at - x) < 0.075)) || [];
      update(near);
    },
  });
  function step(n) {
    const before = input.value;
    input.stepUp(n);
    if (input.value !== before) update(input.valueAsNumber);
  }
  function live() {
    const [value, text] = read();
    input.value = value;
    output.value = input.ariaValueText = text;
  }
  const keys = stops.map(([at, text]) =>
    el('button.stop', text, {
      label: name + ' ' + text,
      style: `--at:${(at - min) / (max - min)}`,
      ariaPressed: () => Math.abs(at - read()[0]) < 0.005,
      onclick: () => update(at),
    }),
  );
  const row = [el('span.muted', name), input, output, el('div.stops.keys', ...keys)];
  return el('div.line.slider', { onwheel: notches(step), live }, ...row);
}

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
    onwheel: notches(nudge),
  });
  return ring;
}
