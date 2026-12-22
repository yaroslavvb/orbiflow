// Every symbol is drawn on the same 20-unit grid. A body is a path, or markup
// where one path will not do.
import { TAU, range } from '../math.js';
import { el } from './elements.js';

const line = (d) => `<path d="${d}"/>`;
const solid = (d) => `<path fill="currentColor" d="${d}"/>`;
const flat = (d) => `<path fill="currentColor" stroke="none" d="${d}"/>`;
const circle = (r, y = 10) => `<circle cx="10" cy="${y}" r="${r}"/>`;
const dot = (x, y, r, color = 'currentColor') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="none"/>`;
const draw = (body, size = 20) =>
  document
    .createRange()
    .createContextualFragment(
      `<svg aria-hidden="true" viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body[0] === '<' ? body : line(body)}</svg>`,
    );

const rim = circle(7.6);
const arrow = 'M16 7A7 7 0 1 0 16 13M16 2V7H11';
const symbols = {
  book: 'M10 5.6C8.4 4.5 6.4 4 3.4 4.1v10.6c3-.1 5 .4 6.6 1.5 1.6-1.1 3.6-1.6 6.6-1.5V4.1c-3-.1-5 .4-6.6 1.5zM10 5.6v10.6',
  bricks:
    '<rect x="2.8" y="2.8" width="14.4" height="14.4" rx="2.2"/>' +
    line('M2.8 7.6h14.4M2.8 12.4h14.4M10 2.8v4.8M6.4 7.6v4.8M13.6 7.6v4.8M10 12.4v4.8'),
  go: 'M7.4 10h9M12.8 6.2 16.6 10l-3.8 3.8M3.6 6.2h4.6M2 10h2.6M3.6 13.8h4.6',
  center: circle(5.2) + dot(10, 10, 1) + line('M10 1.8v3.2M10 15v3.2M1.8 10h3.2M15 10h3.2'),
  full: 'M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4',
  exit: 'M3.5 7.5h4v-4M12.5 3.5v4h4M16.5 12.5h-4v4M7.5 16.5v-4h-4',
  marks: 'M10 5 6.5 3 3 5v4l3.5 2L10 9zM10 5l3.5-2L17 5v4l-3.5 2L10 9M6.5 11v4l3.5 2 3.5-2v-4',
  play: solid('M6.5 4.25v11.5L15.75 10z'),
  stop: solid('M5 5h10v10H5z'),
  pause: solid('M5.75 4.5h2.5v11h-2.5zM11.75 4.5h2.5v11h-2.5z'),
  close: 'M5 5l10 10M15 5 5 15',
  layers: 'M10 2.8l7.2 3.7L10 10.2 2.8 6.5zM2.8 10l7.2 3.7 7.2-3.7M2.8 13.5l7.2 3.7 7.2-3.7',
  time:
    '<g stroke-width="2.2"><path stroke="#26abfb" d="M12.07 2.79A7.5 7.5 0 0 1 17.28 11.81"/><path stroke="#fd8223" d="M15.21 15.40A7.5 7.5 0 0 1 4.79 15.40"/><path stroke="#46cd7c" d="M2.72 11.81A7.5 7.5 0 0 1 7.93 2.79"/></g>' +
    line('M10 6.4V10l2.6 1.8'),
  info: rim + dot(10, 6.4, 1) + line('M10 9.3v4.5'),
  // The way that time runs.
  forward: flat('M5.25 3.75v12.5l10-6.25z'),
  backward: flat('M14.75 3.75v12.5l-10-6.25z'),

  // The projections, each by its horizon and a triangle or a line in it.
  disc:
    rim + line('M10 2.4A13.16 13.16 0 0 1 3.42 13.8A13.16 13.16 0 0 1 16.58 13.8A13.16 13.16 0 0 1 10 2.4'),
  klein: rim + line('M10 2.4 3.42 13.8h13.16z'),
  band: 'M2.4 3.2h15.2M2.4 16.8h15.2M3.94 16.8C3.94 10.52 16.06 10.52 16.06 16.8M3.94 16.8C3.94 11.19 10 8.81 10 3.2M16.06 16.8C16.06 11.19 10 8.81 10 3.2',
  equi: rim + circle(5.07) + circle(2.53),
  log: rim + circle(6.3) + circle(4.3),
  area: rim + circle(4.4) + circle(1.9),
  soft: rim + line('M10 5.29A8.16 8.16 0 0 1 5.92 12.36A8.16 8.16 0 0 1 14.08 12.36A8.16 8.16 0 0 1 10 5.29'),
  uhp: 'M2.5 16.5h15M6 3.5v13M14 3.5v13M6 16.5a4 4 0 0 1 8 0',
  plane: 'M10 3.5 3.07 15.5h13.86z',
  globe: rim + '<ellipse cx="10" cy="10" rx="3.3" ry="7.6"/>' + line('M2.4 10h15.2'),
  peirce:
    '<rect x="2.8" y="2.8" width="14.4" height="14.4"/>' +
    line('M10 2.8 17.2 10 10 17.2 2.8 10zM10 2.8v14.4M2.8 10h14.4'),
  stereo: circle(5.6, 9.8) + line('M2 15.4h16M10 4.2 2.6 15.4M10 4.2 17.4 15.4'),
};
export const icon = (name, size) => draw(symbols[name] ?? '', size);

function polygon(order) {
  const n = Math.min(order, 10);
  // With a corner at the top or, of an even number, a side.
  const corners = range(n).map((i) => {
    const a = (TAU * (i + (n % 2 ? 0 : 0.5))) / n;
    return (10 + 7 * Math.sin(a)).toFixed(1) + ' ' + (10 - 7 * Math.cos(a)).toFixed(1);
  });
  return 'M' + corners.join('L') + 'z';
}

// A place or a motion in the colors of its features. A mirror runs between
// two of them.
export function featureIcon({ shape, order, colors: [first = 'currentColor', second = first] }) {
  const body = {
    mirror: `<g stroke-width="2.6">${line('M10 3V10')}<g stroke="${second}">${line('M10 10V17')}</g></g>`,
    ideal: '<circle cx="10" cy="10" r="7" stroke-dasharray="3 3"/>',
    corner: line('M3 16L10 4L17 16M6 11Q10 9 14 11'),
    mark: `<path fill="${first}" d="${order === 2 ? 'M3 10Q10 4.5 17 10Q10 15.5 3 10z' : polygon(order)}"/>`,
    slide: line('M2 10H18M12 4L18 10L12 16'),
    glide: line('M2 7H13L9 3M18 13H7L11 17'),
  };
  return draw(`<g stroke="${first}" stroke-width="1.9">${body[shape] ?? line(arrow)}</g>`, 18);
}

// The words of a name, in the colors of the features they come from, after
// its symbol.
export function nameTag({ icon, parts }) {
  const words = parts.map(({ text, color }) =>
    color ? el('span', { style: 'color:' + color }, text) : text,
  );
  return el('span.gen-chip', icon ? featureIcon(icon) : '', el('span', ...words));
}
