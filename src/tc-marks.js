// tc-marks.js — the words and the marks of Time + Color's card (tc-ui.js): a part of the period as a fraction, a generator
// in a word or three and as a small diagram, a permutation as its cycles, a colour as the Jets draw it.

import { permId, gcd } from './tc-group.js';
import { tcInk } from './jets.js';
import { genIconHtml } from './gen-chip.js';
import { KIND_WORDS, manyOf } from './gen-names.js';

const PART_WORDS = { 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' };
export const partWord = (x) => PART_WORDS[x] || x + 'ths';

const FRACS = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
export const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/** v parts of m, as a fraction of the whole: "0", "⅓", "5/12". */
export function fracText(v, m) {
  if (!v) return '0';
  const g = gcd(v, m), key = v / g + '/' + m / g;
  return FRACS[key] || key;
}

/** How long a beat is where each moves `n` colours on by `step`, as a part of the period, which brings them all back: "½". */
export const beatText = (n, step) => fracText(1, n / gcd(n, step));

/** The period as a small wheel, clockwise from the top: a sector for each beat, in the colour that the first of `n` has then (`css`), `step` on from one to the next. With no step a clock's face. */
export function wheelSvg(n, step, css) {
  const beats = step ? n / gcd(n, step) : 1, at = (i) => { const a = (2 * Math.PI * i) / beats; return `${(10 + 7.6 * Math.sin(a)).toFixed(2)} ${(10 - 7.6 * Math.cos(a)).toFixed(2)}`; };
  const drawn = beats < 2 ? '<path d="M10 5.4V10l3.1 1.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
    : Array.from({ length: beats }, (_, i) => `<path d="M10 10L${at(i)}A7.6 7.6 0 0 1 ${at(i + 1)}Z" fill="${css((i * step) % n)}"/>`).join('');
  return `<svg class="tc-wheel" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">${drawn}<circle cx="10" cy="10" r="7.6" fill="none" stroke="${beats < 2 ? 'currentColor' : 'rgba(0,0,0,0.25)'}" stroke-width="${beats < 2 ? 1.5 : 1}"/></svg>`;
}

/** The way time runs, as a mark: a filled triangle, to the right where it runs on and to the left where it runs back. */
export function timeDirSvg(back) {
  return `<svg class="tc-dirmark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${back ? 'M11.8 3v10L3.8 8z' : 'M4.2 3v10l8-5z'}" fill="currentColor"/></svg>`;
}

/** What a generator is, in a word or three: the word for its kind, with the order of a turn. */
export function genLabel(what) {
  if (what.type === 'roto' && what.antipodal) return 'point reflection';
  const word = KIND_WORDS[what.type] || what.type;
  return what.order && (what.type === 'turn' || what.type === 'roto') ? `${what.order}-fold ${word}` : word;
}

/** A set of generators in a few words: "3 mirrors", "mirror + 6-fold rotation", "3-fold rotation + two 2-fold rotations". */
export function setLabel(gens) {
  const count = new Map(), WORDS = ['', '', 'two', 'three', 'four', 'five', 'six'];
  for (const g of gens) { const l = genLabel(g.what); count.set(l, (count.get(l) || 0) + 1); }
  // (a count before a label that begins with a number is said in a word: "two 2-fold rotations")
  return [...count].map(([l, c]) => (c > 1 ? `${/^\d/.test(l) && WORDS[c] ? WORDS[c] : c} ${manyOf(l)}` : l)).join(' + ');
}

// The glyphs of the generator-set selector, in a square of 20.
const TURNED = '<path d="M16.5 13.5A7.4 7.4 0 1 1 15.7 5.2" stroke-width="1.55"/><path d="M13.1 5.3l2.7.1-.1-2.7" stroke-width="1.55"/>';
const wordAt = (x, y, size, word) => `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="currentColor" stroke="none" font-size="${size}" font-weight="700">${esc(word)}</text>`;
/** An order's number, if it has one, in the size of one figure or of two. */
const orderAt = (y, order, one, two) => (order ? wordAt(9.9, y, String(order).length >= 2 ? two : one, order) : '');
const GLYPHS = {
  // (the upright bar alone: his note of Wed 16 Dec 2026, 13:59. Until then an angle stood at each side of it.)
  mirror: () => '<path d="M10 2.5v15" stroke-width="2"/>',
  turn: ({ order }) => TURNED + orderAt(10.4, order, 9, 7.6),
  limit: () => TURNED + wordAt(9.9, 10.4, 8.8, '∞'),
  slide: () => '<path d="M3 10h13.8M12.2 5.8 16.8 10l-4.6 4.2" stroke-width="1.75"/>',
  glide: () => '<path d="M3 10h12.6" stroke-width="1.6" stroke-dasharray="2.4 2"/><path d="M12.6 6.3 16.6 10l-4 3.7" stroke-width="1.6"/>'
    + '<circle cx="5.8" cy="5.8" r="1.4" fill="currentColor" stroke="none"/><circle cx="10.8" cy="14.2" r="1.4" fill="currentColor" stroke="none"/>',
  roto: ({ antipodal, order }) => (antipodal
    ? '<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/><path d="M4 4l3.3 3.3M16 16l-3.3-3.3M16 4l-3.3 3.3M4 16l3.3-3.3" stroke-width="1.55"/>'
    : TURNED + '<path d="M7.2 5h5.6" stroke-width="1.35"/>' + orderAt(11.3, order, 8.6, 7.2)),
};
/** Compact SVG diagram for one generator (`what` from describeIso) inside the generator-set selector. */
export function genDiagramSvg(what) {
  const glyph = GLYPHS[what.type];
  return '<svg class="tc-gdiag" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'
    + (glyph ? glyph(what) : wordAt(10, 10.4, 8.5, what.type.slice(0, 2))) + '</svg>';
}

/**
 * Compact symbolic diagram for a set of generators: one glyph per generator in the set. With the generators' names
 * (gen-names.js) each glyph is the mark of the generator's own chip, so that a set reads as the rows under it do.
 */
export function setDiagramHtml(gens, names = null) {
  return `<span class="tc-setdiag" aria-hidden="true">${gens.map((g, i) => (names && names[i] && names[i].icon ? genIconHtml(names[i].icon, 'tc-gdiag') : genDiagramSvg(g.what))).join('')}</span>`;
}

/** A permutation typed in cycles, colours counted from 1: "(1 2)(3 4 5)", "(12)(345)", "e" or nothing. Null if it is not one of n colours. */
export function parseCycles(text, n) {
  const t = String(text || '').trim();
  const p = permId(n);
  if (!t || /^(e|id|1|\(\))$/i.test(t)) return p;
  if (!/^(\s*\([\d\s,]*\))+\s*$/.test(t)) return null;
  const seen = new Set();
  for (const part of t.match(/\(([^)]*)\)/g)) {
    const inner = part.slice(1, -1).trim();
    if (!inner) continue;
    let nums = inner.split(/[\s,]+/).filter(Boolean);
    if (nums.length === 1 && nums[0].length > 1 && n <= 9) nums = nums[0].split('');
    const cyc = nums.map((x) => parseInt(x, 10) - 1);
    if (cyc.some((x) => !(x >= 0 && x < n) || seen.has(x))) return null;
    cyc.forEach((x) => seen.add(x));
    if (new Set(cyc).size !== cyc.length) return null;
    for (let i = 0; i < cyc.length; i++) p[cyc[i]] = cyc[(i + 1) % cyc.length];
  }
  return p;
}

/** The colour number c of n, as the Jets draw it, for a swatch. */
export function inkCss(n, c) {
  const k = tcInk(n, c), mix = (i) => Math.round(255 * Math.min(1, 0.35 * k.a[i] + 0.65 * k.b[i]));
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
}
