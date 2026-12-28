// The signs of the catalog, as the full app draws them, each a path on a grid of 24 units.
import { TAU, blend, range } from '../math.js';
import { draw, solid } from './icons.js';

const oval = (rx, ry = rx, y = 12) =>
  `M${12 - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

// The polygon of a tiling. From each of its corners goes one more edge or, where four
// tiles meet, both sides go on.
function tile(n, four) {
  const corner = (i, r) => [12 + r * Math.sin((TAU * i) / n), 12 - r * Math.cos((TAU * i) / n)];
  const stroke = (a, b) => `M${a.map((x) => x.toFixed(1))}L${b.map((x) => x.toFixed(1))}`;
  function side(i) {
    const [a, b] = [corner(i, 6.9), corner(i + 1, 6.9)];
    return four ? stroke(blend(a, b, -0.36), blend(b, a, -0.36)) : stroke(a, b) + stroke(a, corner(i, 9.5));
  }
  return range(n).map(side).join('');
}

const signs = {
  // The kinds.
  globe: oval(8.6) + oval(3.7, 8.6) + 'M3.4 12h17.2',
  rose: 'M12 12C9 8 8.9 2.7 12 2.4 15.1 2.7 15 8 12 12c2.8-4.1 7.9-5.8 9.1-3 .7 3.1-4.4 4.7-9.1 3 4.8 1.4 8 5.7 5.6 7.8C14.9 21.3 11.9 17 12 12c.1 5-2.9 9.3-5.6 7.8C4 17.7 7.2 13.4 12 12c-4.7 1.7-9.8.1-9.1-3C4.1 6.2 9.2 7.9 12 12z',
  strip:
    'M2.6 6.6h18.8M2.6 17.4h18.8M4.9 9.6 7.7 12 4.9 14.4M10.6 9.6 13.4 12 10.6 14.4M16.3 9.6 19.1 12 16.3 14.4',
  bricks: 'M4.6 3.4h14.8v17.2H4.6zM4.6 9.1h14.8M4.6 14.9h14.8M12 3.4v5.7M8 9.1v5.8M16 9.1v5.8M12 14.9v5.7',
  triangle: oval(8.8) + 'M12 6.3Q11.3 11.5 7 15.3Q12 13.5 17 15.3Q12.7 11.5 12 6.3z',
  modular: 'M2.6 19.4h18.8M4.2 19.4a7.8 7.8 0 0 1 15.6 0M8.1 12.6V3.4M15.9 12.6V3.4',
  flare: oval(6.6, 1.9, 4.6) + 'M5.4 4.6q6 7.4 0 14.8a6.6 1.9 0 0 0 13.2 0q-6-7.4 0-14.8',
  torus: oval(9, 5.9) + 'M7.3 11.1q4.7 4 9.4 0M9.1 12.4q2.9-2.5 5.8 0',

  // The solids.
  icosahedron:
    'M12 2.7l8 4.7v9.2l-8 4.7-8-4.7V7.4zM12 6.3l5 8.6H7zM4 7.4l8-1.1 8 1.1-3 7.5-5 6.4-5-6.4zM12 2.7v3.6M20 16.6l-3-1.7M4 16.6l3-1.7',
  cube: 'M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4zM4 7.4l8 4.6 8-4.6M12 12v9.2',
  tetrahedron: 'M12 2.9L3.1 16.4l10.8 4.7 7-4.7zM12 2.9l1.9 18.2',
  prism: 'M12 3.2l8 2.3-3.1 3.7H7.1L4 5.5zM4 5.5v11.2l3.1 3.7h9.8l3.1-3.7V5.5M7.1 9.2v11.2M16.9 9.2v11.2',
  antiprism: 'M12 3.2l7.6 4.4v8.8L12 20.8l-7.6-4.4V7.6zM12 3.2l7.6 13.2H4.4zM19.6 7.6L12 20.8 4.4 7.6z',
  pentagon:
    'M12 3l8.6 6.2-3.3 10.1H6.7L3.4 9.2zM12 7.2l4.6 3.3-1.8 5.4H9.2l-1.8-5.4zM12 3v4.2M20.6 9.2l-4 1.3M17.3 19.3l-2.5-3.4M6.7 19.3l2.5-3.4M3.4 9.2l4 1.3',
  ball: oval(8.6) + 'M3.4 12a8.6 3.1 0 0 0 17.2 0M7.1 8.3a6 6 0 0 1 3.3-2.5',

  // The marks of a turn, as crystallographers have them, with a star from seven on and a comma for none.
  eighth: solid(
    'M15.6 3.3l.2 4.9 4.9.2-3.3 3.6 3.3 3.6-4.9.2-.2 4.9-3.6-3.3-3.6 3.3-.2-4.9-4.9-.2L6.6 12 3.3 8.4l4.9-.2.2-4.9L12 6.6z',
  ),
  seventh: solid(
    'M12 2.6l2.2 4.9 5.1-1.4-2.4 4.8 4.3 3.2-5.3 1 .2 5.4L12 17l-4.1 3.5.2-5.4-5.3-1 4.3-3.2-2.4-4.8 5.1 1.4z',
  ),
  sixth: solid('M20.1 12L16 19H8l-4.1-7L8 5h8z'),
  fifth: solid('M12 4.1l8.3 6-3.2 9.7H6.9l-3.2-9.7z'),
  quarter: solid('M5.6 5.6h12.8v12.8H5.6z'),
  third: solid('M12 5.3l7.4 12.9H4.6z'),
  half: solid('M12 3.1q7.6 8.9 0 17.8q-7.6-8.9 0-17.8z'),
  comma: solid('M12 4.4a5 5 0 0 1 5 5c0 5.2-3.2 9.2-8.8 11.2 2.6-2.4 3.7-4.4 3.6-6.6a4.8 4.8 0 0 1 .2-9.6z'),

  // The tilings.
  hexagons: tile(6, true),
  heptagons: tile(7),
  octagons: tile(8),
  thirty: tile(16),
  pentagons: tile(5, true),
  squares: tile(4),

  // With cusps and with funnels.
  ideal: oval(8.8) + 'M12 3.2a15.2 15.2 0 0 0 7.6 13.2a15.2 15.2 0 0 0-15.2 0A15.2 15.2 0 0 0 12 3.2z',
  pillow: 'M4.3 4.3q7.7 3.2 15.4 0q-3.2 7.7 0 15.4q-7.7-3.2-15.4 0q3.2-7.7 0-15.4z',
  horn: 'M7.6 12.3c3-1.4 4.1-4.7 4.4-9.7.3 5 1.4 8.3 4.4 9.7 2.7.8 4.4 2.2 4.4 3.9 0 2.7-3.9 4.8-8.8 4.8s-8.8-2.1-8.8-4.8c0-1.7 1.7-3.1 4.4-3.9M8.4 15.9q3.6 3 7.2 0M9.9 16.9q2.1-1.8 4.2 0',
  spike: oval(6.6, 1.9, 19.3) + 'M5.4 19.3q6-5.7 6.6-16.7q.6 11 6.6 16.7',
  cap:
    oval(6.6, 1.9, 19.3) +
    'M5.4 19.3c3.3-3.5 2.5-8.1 2.5-11.7a4.1 4.1 0 0 1 8.2 0c0 3.6-.8 8.2 2.5 11.7M9.7 7.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M13.3 7.5a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
  stand:
    oval(8.2, 4.7, 7.9) +
    'M8.5 7.5q3.5 3 7 0M9.9 8.5q2.1-1.8 4.2 0M9.5 12.4q.2 4.6-3.9 7.5a6.4 1.6 0 0 0 12.8 0q-4.1-2.9-3.9-7.5',

  // The closed surfaces.
  handles:
    'M2.6 12c0-3.3 2.5-5.3 5.3-5.3 1.7 0 2.8 1 4.1 1s2.4-1 4.1-1c2.8 0 5.3 2 5.3 5.3s-2.5 5.3-5.3 5.3c-1.7 0-2.8-1-4.1-1s-2.4 1-4.1 1c-2.8 0-5.3-2-5.3-5.3zM5.5 11.5q2.2 2.4 4.4 0M14.1 11.5q2.2 2.4 4.4 0',
  star: oval(8.8) + 'M12 4.6q-1.4 6-7.4 7.4q6 1.4 7.4 7.4q1.4-6 7.4-7.4q-6-1.4-7.4-7.4z',
  hexagon:
    'M12 3.2q2.7 4.1 7.6 4.4q-2.1 4.4 0 8.8q-4.9.3-7.6 4.4q-2.7-4.1-7.6-4.4q2.1-4.4 0-8.8q4.9-.3 7.6-4.4z',
  horned:
    oval(9, 5.8, 13.4) +
    'M7.3 12.5q4.7 4 9.4 0M9.1 13.8q2.9-2.5 5.8 0M6.8 6.6a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0M15.6 6.6a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0',
  crosscap: oval(8.6) + 'M8.3 8.3l7.4 7.4M15.7 8.3l-7.4 7.4',
};
export const sign = (name, size) => draw(signs[name], size, 24, 1.7);
