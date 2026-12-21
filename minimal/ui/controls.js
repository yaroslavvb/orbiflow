import { icon } from '../icons.js';
import { clamp, degrees } from '../navigation/config.js';

export function el(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export const button = (text, onclick, props = {}) =>
  el('button', { type: 'button', onclick, ...props }, text);

export const key = (id, name, label, onclick) =>
  el('button', {
    id,
    type: 'button',
    title: label,
    ariaLabel: label,
    onclick,
    innerHTML: icon(name),
  });

// One mouse notch or enough accumulated trackpad travel moves one notch.
// Keep a side-to-side trackpad slide moving in the direction of the thumb.
export function wheelSteps(node, move) {
  let remainder = 0,
    last = 0;
  node.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
      if (e.timeStamp - last > 180 || delta * remainder < 0) remainder = 0;
      last = e.timeStamp;
      remainder += e.deltaMode ? Math.sign(delta) : clamp(delta / 36, -1, 1);
      const n = Math.trunc(remainder);
      if (n) {
        move(n);
        remainder -= n;
      }
    },
    { passive: false },
  );
}

// The range element handles pointer capture and keyboard navigation. A
// detent may catch a dragged thumb, but an arrow always takes one step.
export function slider(id, title, update) {
  const label = el('span', { className: 'path-lab' }, title);
  const input = el('input', { id, type: 'range', ariaLabel: title });
  const output = el('output', { id: id + '-out', className: 'path-out' });
  const row = el('label', { id: id + '-row', className: 'path-row' }, label, input, output);
  let dragging = false;
  input.onpointerdown = () => {
    dragging = true;
  };
  input.onpointerup =
    input.onpointercancel =
    input.onblur =
    input.onkeydown =
      () => {
        dragging = false;
      };
  input.oninput = () => update(input.valueAsNumber, dragging);
  wheelSteps(row, (n) => {
    const before = input.valueAsNumber;
    input.stepUp(n);
    if (input.valueAsNumber !== before) update(input.valueAsNumber, false);
  });
  function set(value, text, { min, max, step = 1, name = title, detent } = {}) {
    input.ariaLabel = label.textContent = name;
    if (min != null) Object.assign(input, { min, max, step });
    input.value = value;
    input.ariaValueText = output.value = text;
    const marked = Number.isFinite(detent);
    row.classList.toggle('has-detent', marked);
    if (marked) input.style.setProperty('--detent', (100 * (detent - min)) / (max - min) + '%');
  }
  return { row, input, output, set };
}

// One circular control, used either to pick a bearing or to turn the
// picture relative to the previous pointer angle. Zero degrees is east.
export function dial(id, title, move, { relative = false, ticks = [] } = {}) {
  const hand = el('span', { className: 'dial-hand' });
  const ring = el(
    'div',
    {
      id,
      className: 'nav-dial',
      role: 'slider',
      tabIndex: 0,
      ariaLabel: title,
      ariaValueMin: '0',
      ariaValueMax: '359',
    },
    hand,
  );
  const output = el('output', { className: 'dial-output' });
  const root = el('div', { className: 'dial-wrap' }, ring, output);
  let value = 0,
    drag;
  const radians = Math.PI / 180;
  const shortest = (angle) => ((((angle + 540) % 360) + 360) % 360) - 180;
  function set(angle, own = false) {
    // Keep sub-degree turns during a drag. Only the caption rounds.
    value = (((angle ?? 0) % 360) + 360) % 360;
    ring.style.setProperty('--angle', -value + 'deg');
    ring.classList.toggle('inherited', own);
    ring.ariaValueNow = String(degrees(value));
    ring.ariaValueText = output.value = angle == null ? '—' : degrees(value) + '°';
    hand.hidden = angle == null;
  }
  function setTicks(values) {
    ticks = values;
    ring.replaceChildren(
      hand,
      ...ticks.map((d) => {
        const tick = el('i', { className: 'dial-tick' });
        tick.style.transform = 'rotate(' + -d + 'deg)';
        return tick;
      }),
    );
  }
  function aim(angle) {
    let target = angle,
      gap = 4;
    for (const tick of ticks) {
      const distance = Math.abs(shortest(angle - tick));
      if (distance <= gap) {
        target = tick;
        gap = distance;
      }
    }
    move(degrees(target));
  }
  function nudge(step) {
    if (!step) return;
    if (relative) {
      set(value + step);
      move(step * radians);
    } else move(degrees(value + step));
  }
  function position(e) {
    const r = ring.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = r.top + r.height / 2 - e.clientY;
    return Math.hypot(x, y) < 6 ? null : Math.atan2(y, x) / radians;
  }
  ring.onpointerdown = (e) => {
    if (drag || e.button !== 0) return;
    const angle = position(e);
    drag = { id: e.pointerId, angle };
    ring.setPointerCapture(e.pointerId);
    if (!relative && angle != null) aim(angle);
  };
  ring.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return;
    const angle = position(e);
    if (angle != null) {
      if (!relative) aim(angle);
      else if (drag.angle != null) nudge(shortest(angle - drag.angle));
    }
    drag.angle = angle;
  };
  ring.onpointerup =
    ring.onpointercancel =
    ring.onlostpointercapture =
      (e) => {
        if (e.pointerId === drag?.id) drag = null;
      };
  ring.onkeydown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1, PageUp: 15, PageDown: -15 }[
      e.key
    ];
    if (e.key === 'Home' || e.key === 'End') nudge(shortest((e.key === 'Home' ? 0 : 359) - value));
    else if (step) nudge(step * (e.shiftKey ? 5 : 1));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  wheelSteps(ring, (n) => nudge(5 * n));
  setTicks(ticks);
  set(0);
  return { root, set, setTicks };
}
