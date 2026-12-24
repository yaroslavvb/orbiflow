// The pieces that the panel and the bar are made of.
import { el } from '../mini/ui/elements.js';
import { wheelSlide } from '../src/wheel-slide.js';

/** A row of keys of which one is down. Each is [its value, what it shows, props]. */
export function keys(label, options, read, write, more = {}) {
  const key = ([value, shows, props]) =>
    el('button', ...[shows].flat(), { role: 'radio', ariaChecked: () => String(read() === value), onclick: () => write(value), ...props });
  return el('div.keys', { role: 'radiogroup', ariaLabel: label, ...more }, ...options.map(key));
}

const same = (x) => x;
/**
 * A name, a slider and its value. It runs over [low, high] in even steps of what `to` makes of a value. `idle` says in a
 * word or two why it can do nothing now, and `hold` gives the way back for a finger that only came to scroll.
 */
export function slider(label, [low, high, step], { read, write, show, to = same, from = same, idle = () => '', says, hold, ...more }) {
  let back;
  const input = el('input', {
    type: 'range',
    ...{ min: low, max: high, step },
    ariaLabel: label,
    value: () => to(read()),
    disabled: () => !!idle(),
    ariaValueText: () => idle() || show(read()),
    oninput: () => write(from(+input.value)),
    onpointerdown: () => (back = hold()),
    onpointercancel: () => back?.(),
  });
  const row = el('label.row', { 'data-says': says, ...more }, el('span', label), input, el('output', () => idle() || show(read())));
  wheelSlide(input, { over: row });
  return row;
}

const icons = {
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  settings: 'M4 6h9v2H4zM19 6h1v2h-1zM14 4h4v6h-4zM4 16h1v2H4zM11 16h9v2h-9zM6 14h4v6H6z',
  again: 'M12 5a7 7 0 1 0 7 7h-2a5 5 0 1 1-5-5v3l5-4-5-4z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z',
};
export function icon(name) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.innerHTML = `<path d="${icons[name]}"/>`;
  return node;
}
