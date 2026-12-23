// The two controls of the cards, a slider and a dial.
import { bearingOf, clamp, mod, range } from '../math.js';
import { el } from './elements.js';
import { draw } from './icons.js';

// Angles are shown in whole degrees from east.
export const degrees = (angle) => mod(Math.round(angle), 360);
const shortest = (angle) => mod(angle + 540, 360) - 180;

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

// A row with a name, a range and its value, and under it a key for each of its stops, a
// value and its text. read() describes the row, or gives nothing when it does not apply.
// A dragged thumb catches on a stop that is near or on its own value, if it has one, but an
// arrow or a notch always takes one step.
export function slider(id, read, update, stops = []) {
  let scale;
  let dragging = false;
  const settle = () => (dragging = false);
  const name = el('span.muted');
  const output = el('output.muted');
  const input = el('input', {
    id,
    type: 'range',
    onpointerdown: () => (dragging = true),
    onpointerup: settle,
    onpointercancel: settle,
    onblur: settle,
    onkeydown: settle,
    oninput() {
      const x = input.valueAsNumber;
      const catches = dragging ? [...stops.map(([at]) => at), scale.own] : [];
      update(catches.find((at) => Math.abs(at - x) < scale.near + 1e-6) ?? x);
    },
  });
  function step(n) {
    const before = input.value;
    input.stepUp(n);
    if (input.value !== before) update(input.valueAsNumber);
  }
  function live() {
    scale = read();
    row.hidden = !scale;
    if (!scale) return;
    const { text, min, max, value, title = '' } = scale;
    name.textContent = input.ariaLabel = scale.name;
    output.value = input.ariaValueText = text;
    // The ends have to be in place before the value.
    Object.assign(input, { title, min, max, step: scale.step, value });
  }
  const keys = stops.map(([at, text]) =>
    el('button.stop', text, {
      label: () => `${scale.name} ${text}`,
      hidden: () => at < scale.min,
      style: () => `--at:${(at - scale.min) / (scale.max - scale.min)}`,
      ariaPressed: () => Math.abs(at - scale.value) < 0.005,
      onclick: () => update(at),
    }),
  );
  const row = el('div.line.slider', { onwheel: notches(step), live }, name, input, output);
  if (stops.length) row.append(el('div.stops.keys', ...keys));
  return row;
}

// The faces of a dial, on a grid of 112 units. The compass has a dot for each tick, small
// arrows outside and a large one, dotted when nobody has chosen it and bent for a turn. The
// wheel has the marks of a clock and a knob that begins at the top.
const turned = (angle, body) => `<g transform="translate(56 56) rotate(${-angle})">${body}</g>`;
const spot = (r) => `<circle cx="40" r="${r}" fill="currentColor" stroke="none"/>`;
const rim = '<circle cx="56" cy="56" r="40" stroke="var(--line)"/>';
export function compass({ angle, inherited, ticks }) {
  const aimed = inherited || angle == null ? undefined : degrees(angle);
  const dots = ticks.map((tick) => {
    const [color, r] = tick === aimed ? ['var(--accent)', 4.6] : ['inherit', 2.4];
    const outside = tick % 90 ? '' : '<path stroke-width="1" d="M46.5 0h6M50.5-2l2 2-2 2"/>';
    return turned(tick, `<g color="${color}">${spot(r)}${outside}</g>`);
  });
  const look = inherited ? 'stroke="currentColor" stroke-dasharray="1 6"' : 'stroke="var(--accent)"';
  const arrow = angle == null ? 'M0-22A22 22 0 1 0 19 11M23.5 3.5 19 11 12 8' : 'M-22 0H26M17-6l9 6-9 6';
  return rim + dots.join('') + turned(angle ?? 0, `<path stroke-width="3" ${look} d="${arrow}"/>`);
}
export function wheel({ angle }) {
  const marks = range(12).map((i) => turned(30 * i, `<path d="M${i % 3 ? 35 : 32} 0H38"/>`));
  const knob = `<g color="var(--accent)"><path stroke-width="2.5" d="M0 0H40"/>${spot(6.5)}</g>`;
  return rim + marks.join('') + turned(angle + 90, knob);
}

// One circular control, to pick a bearing or, when relative, to turn by the angle that the
// pointer sweeps. read() gives what the face shows: the angle, or null, and the ticks of a
// bearing. move() gets the new angle and the step that led there.
export function dial(id, title, face, read, move, relative = false) {
  let value, drag;
  function live() {
    const shown = read();
    // Keep sub-degree turns during a drag. Only what is said of it rounds.
    value = mod(shown.angle ?? 0, 360);
    ring.ariaValueNow = degrees(value);
    ring.ariaValueText = shown.angle == null ? 'None' : degrees(value) + '°';
    ring.replaceChildren(draw(face(shown), 112, 112));
  }
  function nudge(step) {
    if (!step) return;
    move(value + step, step);
    live();
  }
  function snap(angle) {
    const gap = (tick) => Math.abs(shortest(angle - tick));
    const tick = read().ticks.reduce((a, b) => (gap(b) <= gap(a) ? b : a));
    return gap(tick) <= 4 ? tick : angle;
  }
  function follow(e) {
    const r = ring.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2;
    const y = r.top + r.height / 2 - e.clientY;
    const angle = Math.hypot(x, y) < 6 ? null : bearingOf([x, y]);
    if (angle != null) {
      if (!relative) move(snap(angle));
      else if (drag.angle != null) nudge(shortest(angle - drag.angle));
    }
    drag.angle = angle;
  }
  function release(e) {
    if (e.pointerId === drag?.id) drag = null;
  }
  const ring = el('div.dial', {
    id,
    live,
    role: 'slider',
    tabIndex: 0,
    ariaLabel: title,
    ariaValueMin: 0,
    ariaValueMax: 359,
    onpointerdown(e) {
      if (drag || e.button !== 0) return;
      drag = { id: e.pointerId };
      ring.setPointerCapture(e.pointerId);
      follow(e);
    },
    onpointermove(e) {
      if (e.pointerId === drag?.id) follow(e);
    },
    onkeydown(e) {
      const n = e.shiftKey ? 5 : 1;
      const step = {
        ArrowLeft: -n,
        ArrowDown: -n,
        ArrowRight: n,
        ArrowUp: n,
        PageDown: -15 * n,
        PageUp: 15 * n,
        Home: shortest(-value),
        End: shortest(359 - value),
      }[e.key];
      if (step == null) return;
      e.preventDefault();
      nudge(step);
    },
    onwheel: notches((n) => nudge(5 * n)),
  });
  // The card can shut under the finger, which then lifts somewhere else.
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
    document.addEventListener(end, release);
  return ring;
}
