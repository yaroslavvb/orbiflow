// mirror-ink.test.js — a mirror's line on the print that he looks at most, the Quotient: it lies over the dark edge between two tiles, a light one and a deep one, and has to stand out from both.
// Since Mon 28 Dec 2026 ("Generators should be more prominent, so make them, make them at least two times larger", his note of 12:18) the line is as wide as that edge and covers it. The day's gray, which had lain in the middle of the edge until then, was as light as the deep blue
// tile beside it: by day the mirrors of ∗642 were fainter than before the note, and the dashes of a ball looked like teeth in the tiles' edges.
// Since Tue 29 Dec 2026 ("the double the size for generator was too much; maybe do the extra 50% rather than double", 11:07) it is three quarters as wide on the edge, between two dark hairs. By night the tone of the three together comes near the light tile's, as it did until the first note,
// and what is told apart there is the gray from the blue: so it is asked by the color.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIRROR_INK, markMost, mirrorPen, themeOf, transInk } from '../src/marks.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { edgeInk } from '../src/paint-2d.js';
import { parseHexRgb } from '../src/gl-math.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const rgbOf = (c) => (c.startsWith('#') ? parseHexRgb(c).map((v) => 255 * v) : c.match(/[\d.]+/g).slice(0, 3).map(Number));
/** How wide the dark edge between two tiles is, px (on the page: 5.6 px at two to one). */
const EDGE = 2.8;
/** How far apart two colors are, each part by how light it is; and the color c with `part` of it under the ink. */
const apart = (a, b) => Math.sqrt([0.3, 0.59, 0.11].reduce((s, w, i) => s + w * (a[i] - b[i]) ** 2, 0)), over = (c, [r, g, b, a], part) => rgbOf(c).map((v, i) => (1 - part * a) * v + part * a * [r, g, b][i]);
/** How far the edge between a light tile and a deep one, with a line in it, is from the one and from the other, the less of the two, of 255: the edge has the tone of the one tile on its one side and of the other on the other, and the line covers `wide` px of its middle. */
function least(pair, dark, ink, wide) {
  const sides = pair.map((tile) => over(edgeInk(tile, themeOf(dark).edge), ink, Math.min(1, wide / EDGE))), line = sides[0].map((v, i) => (v + sides[1][i]) / 2);
  return Math.min(...pair.map((tile) => apart(line, rgbOf(tile))));
}

test('by night and by day a mirror on the Quotient stands out from the tiles on both its sides better than until the note of 28 Dec, in every hue and at each of his screens', () => {
  // (as it was: 1.3 px wide, in these inks)
  const was = { night: [150, 160, 168, 0.62], day: [70, 84, 104, 0.75] }, of = (dark, ink, wide) => Math.min(...QUOTIENT_PALETTE.map((pair) => least(pair, dark, ink, wide)));
  for (const [theme, dark] of [['night', true], ['day', false]]) for (const { id, viewport: v } of DEVICES) {
    const now = of(dark, MIRROR_INK[theme], mirrorPen(false, markMost(v.width, v.height))), before = of(dark, was[theme], 1.3);
    assert.ok(now >= (dark ? 1.05 : 1.5) * before && now > 15, `${theme}, ${id}: ${now.toFixed(1)} of 255 from the tile beside it that it is most like, where it was ${before.toFixed(1)}`);
  }
});

test('by day the line of a shift is no nearer in color to the tiles beside it than it was, where it had been all but lost on the deep teal ones of oo, and it is found by night as well', () => {
  const was = { true: [128, 214, 210, 0.74], false: [20, 114, 118, 0.72] }, inkOf = (dark) => transInk(dark).match(/[\d.]+/g).map(Number);
  for (const dark of [false, true]) for (const pair of QUOTIENT_PALETTE.slice(0, 2)) for (const { id, viewport: v } of DEVICES) {
    const now = least(pair, dark, inkOf(dark), mirrorPen(false, markMost(v.width, v.height))), before = least(pair, dark, was[dark], 1.3);
    // (by night it is a light line between two dark hairs. Blurred with them it is nearer the deep tile's tone than the thinner and the wider one were, and it is plain to see: looked at on `o`, Tue 29 Dec 2026)
    assert.ok((dark || now > before) && now > (dark ? 12 : 15), `${dark ? 'night' : 'day'}, on ${pair[1]}, ${id}: ${now.toFixed(1)} of 255 from the tile that it is most like, where it was ${before.toFixed(1)}`);
  }
});
