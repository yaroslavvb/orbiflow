import { icon } from '../icons.js';
import { wheelSlide } from '../../src/wheel-slide.js';

export function el(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export const button = (text, onclick, props = {}) =>
  el('button', { type: 'button', onclick, ...props }, text);

export const key = (id, name, label, onclick) => el('button', {
  id, type: 'button', title: label, ariaLabel: label, onclick, innerHTML: icon(name),
});

export function range(id, name, min, max, step, value, unit, update) {
  const label = el('span', { id:id+'-out' }, value + unit);
  const input = el('input', { type: 'range', ariaLabel: name, id, min, max, step, value });
  input.oninput = () => {
    label.textContent = input.value + unit;
    update(input.valueAsNumber);
  };
  const row = el('label', { className: 'range' }, name, input, label);
  wheelSlide(input, { over: row });
  return row;
}
