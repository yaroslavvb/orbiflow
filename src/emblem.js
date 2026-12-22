// emblem.js — the small drawings of the ⓘ's card, each as a piece of SVG text. No document: about.js sets them in.
//
// A card has a sign beside its signature (cards.js, signOf): the sign of its tray in the book of famous ones
// (famous-signs.js, SIGNS: the icosahedron for ∗532, the heptagons for 237), for a frieze the footprints John Conway named
// the seven friezes after (hop, step, jump, sidle and the three that spin), drawn here by the frieze's own motions,
// for a rosette its own figure (roseOf: commas round a point, petals where it has mirrors), and a few signs of this
// file's own. Every connection has the sign of its field.

import { SIGNS, petalsPath } from './famous-signs.js';

const r2 = (v) => Math.round(v * 100) / 100;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const attrs = (o) => Object.entries(o).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');

/** Signs of this file's own, drawn like famous.js's: in a square of 24, with a round pen. */
export const MORE_SIGNS = {
  // the bad orbifolds: a drop with one point, a spindle with two unlike ones
  drop: [['path', { d: 'M12 2.6C9.3 7.5 5.6 11.1 5.6 15a6.4 6.4 0 0 0 12.8 0C18.4 11.1 14.7 7.5 12 2.6Z' }], ['path', { d: 'M9.1 15.6a3 3 0 0 0 2.2 2.6', 'stroke-width': 1.5 }]],
  spindle: [['path', { d: 'M12 2.4C17.4 7.2 15.6 17.2 12 21.6C8.4 17.2 6.6 7.2 12 2.4Z' }], ['path', { d: 'M12 2.4v19.2', 'stroke-width': 1.2, 'stroke-dasharray': '1.2 2.6' }]],
  // mirrors: three of them through one point, as in a kaleidoscope
  mirror: [['circle', { cx: 12, cy: 12, r: 8.8, 'stroke-width': 1.5 }], ['path', { d: 'M3.2 12h17.6M7.6 4.38l8.8 15.24M16.4 4.38 7.6 19.62', 'stroke-width': 1.6 }]],
  // a pair of pants: a waist and two cuffs
  pants: [['ellipse', { cx: 12, cy: 5, rx: 6.6, ry: 1.9 }], ['path', { d: 'M5.4 5C5.3 9.6 4.2 13.4 3.1 18.5M18.6 5C18.7 9.6 19.8 13.4 20.9 18.5M9.5 18.6C10.3 15.5 11 13.4 12 12.3C13 13.4 13.7 15.5 14.5 18.6' }], ['path', { d: 'M3.1 18.5a3.2 1.15 0 0 0 6.4 0.1M14.5 18.6a3.2 1.15 0 0 0 6.4-0.1', 'stroke-width': 1.6 }]],
  // an orbifold: a cone, the plane folded up about one point
  fold: [['path', { d: 'M12 3.2 4.8 18.2M12 3.2l7.2 15' }], ['ellipse', { cx: 12, cy: 18.3, rx: 7.2, ry: 2.4 }], ['path', { d: 'M12 3.2v15', 'stroke-width': 1.2, 'stroke-dasharray': '1.2 2.6' }]],
  // everyone: two heads
  people: [['circle', { cx: 9, cy: 8.2, r: 3.3 }], ['path', { d: 'M2.9 19.6c.4-3.9 2.8-6 6.1-6s5.7 2.1 6.1 6' }], ['path', { d: 'M15.2 5.3a3.3 3.3 0 0 1 0 5.9M17.6 13.9c2 .8 3.2 2.7 3.5 5.7', 'stroke-width': 1.7 }]],
};

/** The signs of the fields a connection leads to (cards.js, FIELDS). */
export const FIELD_SIGNS = {
  number: [['path', { d: 'M5.2 9.2h13.6M5.2 14.8h13.6M9.6 4.6 8 19.4M16 4.6l-1.6 14.8' }]],
  algebra: [['path', { d: 'M4.6 8.6l8 10.8M12.6 8.6l-8 10.8', 'stroke-width': 2 }], ['path', { d: 'M15.4 6.3c.2-1.6 1.3-2.5 2.6-2.5 1.4 0 2.4.9 2.4 2.1 0 1.1-.6 1.9-2 3.1l-3 2.5h5.2', 'stroke-width': 1.6 }]],
  analysis: [['path', { d: 'M2.8 12h18.4', 'stroke-width': 1.2 }], ['path', { d: 'M3.2 12c2.2-8.4 4.4-8.4 6.6 0s4.4 8.4 6.6 0 3-6.3 4.4-2.6' }]],
  topology: [['circle', { cx: 8.9, cy: 12, r: 5.7 }], ['circle', { cx: 15.1, cy: 12, r: 5.7 }]],
  physics: [['ellipse', { cx: 12, cy: 12, rx: 9.2, ry: 3.6, 'stroke-width': 1.5 }], ['ellipse', { cx: 12, cy: 12, rx: 9.2, ry: 3.6, transform: 'rotate(60 12 12)', 'stroke-width': 1.5 }], ['ellipse', { cx: 12, cy: 12, rx: 9.2, ry: 3.6, transform: 'rotate(120 12 12)', 'stroke-width': 1.5 }], ['circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor', stroke: 'none' }]],
  chemistry: [['path', { d: 'M12 3.2l7.6 4.4v8.8L12 20.8l-7.6-4.4V7.6Z' }], ['path', { d: 'M12 6.7l4.6 2.65M16.6 14.65 12 17.3M7.4 9.35v5.3', 'stroke-width': 1.4 }]],
  biology: [['path', { d: 'M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9' }], ['path', { d: 'M9.3 6.6h5.4M9.3 17.4h5.4M10.6 12h2.8', 'stroke-width': 1.4 }]],
  crystals: [['path', { d: 'M8 3.6h8l4.4 5.6L12 20.6 3.6 9.2Z' }], ['path', { d: 'M3.6 9.2h16.8M8 3.6 12 9.2l4-5.6M12 9.2v11.4', 'stroke-width': 1.3 }]],
  art: [['path', { d: 'M12 3.4a8.6 8.6 0 1 0 0 17.2c1.5 0 2.1-1.1 1.6-2.3-.6-1.6.4-2.7 2-2.7h1.7a3.3 3.3 0 0 0 3.3-3.3c0-4.9-3.9-8.9-8.6-8.9Z' }], ['path', { d: 'M7.6 11.2h.01M10.2 7.5h.01M14.6 7.7h.01', 'stroke-width': 2.6 }]],
  craft: [['path', { d: 'M3.4 8h5.2M11 8h9.6M3.4 16h9.6M15.4 16h5.2', 'stroke-width': 2.2 }], ['path', { d: 'M8 3.4v9.6M8 15.4v5.2M16 3.4v5.2M16 11v9.6', 'stroke-width': 2.2 }]],
  building: [['path', { d: 'M3 20.4h18M5.6 20.4V11a6.4 6.4 0 0 1 12.8 0v9.4' }], ['path', { d: 'M9.4 20.4v-8.6a2.6 2.6 0 0 1 5.2 0v8.6', 'stroke-width': 1.4 }]],
  games: [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 3.4 }], ['path', { d: 'M8.4 8.4h.01M15.6 8.4h.01M12 12h.01M8.4 15.6h.01M15.6 15.6h.01', 'stroke-width': 2.5 }]],
  computing: [['path', { d: 'M8.2 7 3.6 12l4.6 5M15.8 7l4.6 5-4.6 5M13.6 5.2l-3.2 13.6' }]],
  music: [['path', { d: 'M9.2 17.6V5.6l9.6-2v11.6' }], ['ellipse', { cx: 6.9, cy: 17.8, rx: 2.5, ry: 2, fill: 'currentColor', stroke: 'none' }], ['ellipse', { cx: 16.5, cy: 15.4, rx: 2.5, ry: 2, fill: 'currentColor', stroke: 'none' }]],
  nature: [['path', { d: 'M4.6 19.4C4.6 10 10 4.6 19.4 4.6c0 9.4-5.4 14.8-14.8 14.8Z' }], ['path', { d: 'M4.6 19.4 14 10M9 15v-4.4M9 15h4.4', 'stroke-width': 1.4 }]],
  everyday: [['path', { d: 'M3.8 11.2 12 4l8.2 7.2M6.2 9.4V20h11.6V9.4' }], ['path', { d: 'M10.2 20v-5.4h3.6V20', 'stroke-width': 1.4 }]],
};

/**
 * A sign, as SVG text: `shapes` is a list of [tag, attributes] in a square of 24. `weight` thins or thickens every
 * stroke (a sign set large wants a finer pen than one set at 24 px).
 */
function svgOf(shapes, { weight = 1, box = '0 0 24 24', cls = '' } = {}) {
  const body = shapes.map(([tag, a]) => {
    const b = { ...a };
    if (b['stroke-width'] !== undefined) b['stroke-width'] = r2(Number(b['stroke-width']) * weight);
    return `<${tag}${attrs(b)}/>`;
  }).join('');
  return `<svg${cls ? ` class="${esc(cls)}"` : ''} viewBox="${box}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="${r2(1.9 * weight)}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

// ------------------------------------------------------------------------------------------------- Conway's footprints
// A foot, toes to the right, its big toe on the upper side (the smaller y): six long, in its own measure.
const FOOT = '<ellipse cx="-1.55" cy="0.05" rx="1.45" ry="1.02"/><ellipse cx="0.7" cy="0" rx="1.75" ry="1.32"/><circle cx="2.86" cy="-0.82" r="0.64"/><circle cx="3.02" cy="0.2" r="0.46"/><circle cx="2.74" cy="1.02" r="0.4"/>';
const FOOT_SCALE = 1.5;
/**
 * The seven friezes as footprints, each by its own motions: T is the step that brings the strip onto itself, `base`
 * where one foot stands (x, y, the way its toes point in degrees, 0 to the right and -90 across the strip), `ops` the
 * motions that with the steps make the whole group: I nothing, V a mirror across the strip (at x = 0), H the mirror
 * along it, R a half turn (about the middle), G the glide (half a step along and over the line), GV the two after
 * one another. (Hop ∞∞, step ∞×, jump ∞∗, sidle ∗∞∞, spinning hop 22∞, spinning sidle 2∗∞, spinning jump ∗22∞.)
 */
export const FEET = {
  'frieze-ii': { T: 12, base: [0, 0, 0], ops: ['I'] },
  'frieze-ix': { T: 20, base: [-5, -3.4, 0], ops: ['I', 'G'] },
  'frieze-istar': { T: 13, base: [0, -3.3, 0], ops: ['I', 'H'] },
  'frieze-star-ii': { T: 13, base: [2.6, 0, -90], ops: ['I', 'V'] },
  'frieze-22i': { T: 22, base: [-5.5, -3.4, 0], ops: ['I', 'R'] },
  'frieze-2stari': { T: 20, base: [2.5, -3.2, -90], ops: ['I', 'V', 'G', 'GV'] },
  'frieze-star-22i': { T: 22, base: [5.4, -3.3, 0], ops: ['I', 'V', 'H', 'R'] },
};
/** A motion of the strip as [a, b, c, d, e, f]: (x, y) to (a x + c y + e, b x + d y + f). */
const OPS = (T) => ({ I: [1, 0, 0, 1, 0, 0], V: [-1, 0, 0, 1, 0, 0], H: [1, 0, 0, -1, 0, 0], R: [-1, 0, 0, -1, 0, 0], G: [1, 0, 0, -1, T / 2, 0], GV: [-1, 0, 0, -1, T / 2, 0] });
const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
/** Where the feet of a frieze stand in a strip from -half to half: a list of motions, each taking FOOT to one print. */
export function feetOf(id, half = 24) {
  const f = FEET[id];
  if (!f) return [];
  const [x, y, deg] = f.base, a = (deg * Math.PI) / 180, s = FOOT_SCALE;
  const pose = [s * Math.cos(a), s * Math.sin(a), -s * Math.sin(a), s * Math.cos(a), x, y], ops = OPS(f.T), out = [];
  const reach = Math.ceil((half + 8) / f.T);
  for (const name of f.ops) for (let k = -reach; k <= reach; k++) {
    const m = mul([1, 0, 0, 1, k * f.T, 0], mul(ops[name], pose));
    if (Math.abs(m[4]) <= half + 5) out.push(m);
  }
  return out;
}
/** A frieze's footprints, as SVG text: a strip of 48 by 16. */
export function feetSvg(id, { cls = '' } = {}) {
  const prints = feetOf(id).map((m) => `<g transform="matrix(${m.map(r2).join(' ')})">${FOOT}</g>`).join('');
  return `<svg${cls ? ` class="${esc(cls)}"` : ''} viewBox="-24 -8 48 16" aria-hidden="true" focusable="false" fill="currentColor" stroke="none">${prints}</svg>`;
}

// ---------------------------------------------------------------------------------------------- a rosette's own figure
const COMMA = SIGNS.turn1[0][1].d;
/** A heart: the plainest figure with one mirror and nothing more. */
const HEART = 'M12 20.4C5.5 15.2 3.5 11.7 3.5 8.7a4.35 4.35 0 0 1 8.5-1.3 4.35 4.35 0 0 1 8.5 1.3c0 3-2 6.5-8.5 11.7Z';
/**
 * A rosette's figure, by its signature as it is typed ('5.', '*5.', '.', '*.', '(12).'): shapes for svgOf.
 * With no mirror, n commas round the middle, each the last one turned (one comma alone for the plain plane: the
 * mark of no turn, as in the book); with mirrors, a flower of n petals (a heart for the one mirror alone).
 */
export function roseOf(ascii) {
  const s = String(ascii || '.'), mirror = /^[*∗]/.test(s), m = /(\d+)/.exec(s), n = Math.max(1, Math.min(24, m ? Number(m[1]) : 1));
  if (mirror) return n === 1 ? [['path', { d: HEART, fill: 'currentColor', 'stroke-width': 1.4 }]] : [['path', { d: petalsPath(n, 9.6, n === 2 ? 34 : 150 / Math.max(3, n)), fill: 'currentColor', 'stroke-width': 1 }]];
  if (n === 1) return SIGNS.turn1;
  // (a comma lies along the ring, its head after the next one's tail: `size` of the book's comma, its middle `out`
  // from the middle of the square)
  const size = n <= 6 ? 0.74 - 0.058 * n : Math.max(0.22, 2.4 / n), out = 10.4 - 4.7 * size;
  return Array.from({ length: n }, (_, k) => ['path', { d: COMMA, fill: 'currentColor', 'stroke-width': r2(1 / size), transform: `rotate(${r2((360 * k) / n)} 12 12) translate(12 ${r2(12 - out)}) rotate(90) scale(${r2(size)}) translate(-12 -12.5)` }]);
}

/** The sign that cards.js names (signOf), as SVG text. 'feet:<id>' is a frieze's footprints, 'rose:<signature>' a rosette's figure. */
export function signSvg(name, opts = {}) {
  if (String(name).startsWith('feet:')) return feetSvg(String(name).slice(5), opts);
  if (String(name).startsWith('rose:')) return svgOf(roseOf(String(name).slice(5)), opts);
  return svgOf(SIGNS[name] || MORE_SIGNS[name] || SIGNS.dots, opts);
}
/** The sign of a field. */
export const fieldSvg = (field, opts = {}) => svgOf(FIELD_SIGNS[field] || SIGNS.dots, opts);
