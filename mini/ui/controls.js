// The two controls of the cards, a slider and a dial.
import { bearingOf, clamp, mod } from '../math.js';
import { el } from './elements.js';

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

// A row with a name, a range and its value. read() describes it, or gives
// nothing when it does not apply. A dragged thumb catches on a stop that is
// near, but an arrow or a notch always takes one step.
export function slider(id, read, update) {
  let dragging = false;
  const settle = () => (dragging = false);
  const caption = el('span.caption.muted');
  const output = el('output');
  const input = el('input', {
    id,
    type: 'range',
    onpointerdown: () => (dragging = true),
    onpointerup: settle,
    onpointercancel: settle,
    onblur: settle,
    onkeydown: settle,
    oninput() {
      const { stops = [], near } = read();
      const x = input.valueAsNumber;
      const stop = dragging ? stops.find((s) => Math.abs(s - x) < near) : undefined;
      update(stop ?? x);
    },
  });
  function step(n) {
    const before = input.value;
    input.stepUp(n);
    if (input.value !== before) update(input.valueAsNumber);
  }
  function live() {
    const range = read();
    row.hidden = !range;
    if (!range) return;
    const { name, text, min, max, step = 1, value, title = '', detent } = range;
    caption.textContent = input.ariaLabel = name;
    output.value = input.ariaValueText = text;
    // The ends have to be in place before the value.
    Object.assign(input, { title, min, max, step, value });
    if (detent == null) return;
    input.className = 'detent';
    input.style.setProperty('--detent', (100 * (detent - min)) / (max - min) + '%');
  }
  const row = el('label.slider', { onwheel: notches(step), live }, caption, input, output);
  return row;
}

// One circular control, to pick a bearing or, when relative, to turn by the
// angle the pointer sweeps. read() gives the angle to show, or null, and the
// ticks on the rim. move() gets the new angle and the step that led there.
export function dial(id, title, read, move, relative = false) {
  const hand = el('span.dial-hand');
  const output = el('output.muted');
  let value, drag;
  function live() {
    const { angle, inherited = false, ticks } = read();
    // Keep sub-degree turns during a drag. Only the caption rounds.
    value = mod(angle ?? 0, 360);
    hand.hidden = angle == null;
    ring.style.setProperty('--angle', -value + 'deg');
    ring.classList.toggle('inherited', inherited);
    ring.ariaValueNow = degrees(value);
    ring.ariaValueText = output.value = angle == null ? '—' : degrees(value) + '°';
    const rim = ticks.map((tick) => el('i.dial-tick', { style: `transform:rotate(${-tick}deg)` }));
    ring.replaceChildren(hand, ...rim);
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
  return el('div.dial-box', ring, output);
}
