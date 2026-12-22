// pants-look.js — what the Pants layer is drawn in: the colours of the pairs of pants, the ink of the cuts, the
// widths of its lines. One place, for the hyperbolic layer (pants-print.js) and the flat one (pants-flat.js).

/** A pair of pants' colour: [front, back]. No two pairs of pants that share a cut have the same one. */
const HUES = ['#4A89B8', '#D99445', '#8869B0', '#7AA36B', '#C46B6B', '#44A08C'];   // cerulean, ochre, plum, sage, terracotta, teal
const BACK = 0.87;
const darker = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
export const PANTS_PALETTE = Object.freeze(HUES.map((h) => Object.freeze([h, darker(h, BACK)])));
/** The cuts' ink: one dark line over every colour, in the light page and the dark one. */
export const PANTS_INK = '#17212b';
/** A cut's line: half its width on the surface, and its width on the screen at most (px). */
export const CUT_RIB = 0.028, CUT_WMAX = 4.2;
/** ... as a flat surface's strand has it. */
export const CUT_LINE = Object.freeze({ open: true, look: 'plain', rib: CUT_RIB, wmax: CUT_WMAX, color: PANTS_INK, flipColor: PANTS_INK });
/**
 * A mirror's line: thin, in the cuts' ink. Where a pair of pants meets its own image in a mirror of the surface the
 * two have one tone (pants-print.js, toned), so nothing but a line can show where one ends: without it ∗2222 cut in
 * two is plain stripes, and no rectangle is seen.
 */
export const MIRROR_RIB = 0.011, MIRROR_WMAX = 1.7;
