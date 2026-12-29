// mirror-ink.test.js — a mirror's line on the print that he looks at most, the Quotient: it lies over the dark edge between two tiles, a light one and a deep one, and has to stand out from both.
// Since Mon 28 Dec 2026 ("Generators should be more prominent, so make them, make them at least two times larger", his note of 12:18) the line is as wide as that edge and covers it. The day's gray, which had lain in the middle of the edge until then, was as light as the deep blue
// tile beside it: by day the mirrors of ∗642 were fainter than before the note, and the dashes of a ball looked like teeth in the tiles' edges.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIRROR_INK, markMost, mirrorPen, themeOf } from '../src/marks.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { edgeInk } from '../src/paint-2d.js';
import { parseHexRgb } from '../src/gl-math.js';
import { DEVICES } from '../tools/lib/devices.mjs';

/** How light a color is, of 255. */
const light = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
const rgbOf = (c) => (c.startsWith('#') ? parseHexRgb(c).map((v) => 255 * v) : c.match(/[\d.]+/g).slice(0, 3).map(Number));
/** How wide the dark edge between two tiles is, px (on the page: 5.6 px at two to one). */
const EDGE = 2.8;

/** How far the edge with a mirror in it is from the light tile and from the deep one, the less of the two, of 255: the edge has the tone of the one tile on its one side and of the other on the other, and the line covers `wide` px of its middle. */
function standsOut([bright, deep], dark, [r, g, b, a], wide) {
  const { edge } = themeOf(dark), part = Math.min(1, wide / EDGE);
  const seen = [bright, deep].reduce((s, tile) => { const under = light(rgbOf(edgeInk(tile, edge))); return s + ((1 - part) * under + part * (a * light([r, g, b]) + (1 - a) * under)) / 2; }, 0);
  return Math.min(...[bright, deep].map((tile) => Math.abs(seen - light(rgbOf(tile)))));
}

test('by night and by day a mirror on the Quotient stands out from the tiles on both its sides at least twice as well as until the note of 28 Dec, in every hue and at each of his screens', () => {
  // (as it was: 1.3 px wide, in these inks)
  const was = { night: [150, 160, 168, 0.62], day: [70, 84, 104, 0.75] }, least = (dark, ink, wide) => Math.min(...QUOTIENT_PALETTE.map((pair) => standsOut(pair, dark, ink, wide)));
  for (const [theme, dark] of [['night', true], ['day', false]]) for (const { id, viewport: v } of DEVICES) {
    const now = least(dark, MIRROR_INK[theme], mirrorPen(false, markMost(v.width, v.height))), before = least(dark, was[theme], 1.3);
    assert.ok(now >= 2 * before && now > 6, `${theme}, ${id}: ${now.toFixed(1)} of 255 from the tile beside it that it is most like, where it was ${before.toFixed(1)}`);
  }
});
