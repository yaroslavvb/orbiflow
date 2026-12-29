// figure-thumb.test.js: the small picture of the page's own shape of a surface, on the key and the board of the Surface (src/figure-thumb.js), and its name. What it shows is counted in its bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { figureThumb } from '../src/figure-thumb.js';
import { makeModel, parseSignature } from '../src/model.js';
import { figureOf } from '../src/printed-shapes.js';
import { printedNow } from '../src/body-figure.js';
import { wornShape } from '../src/skin-sheet.js';

/** The surface as it is cut when it opens (page-surface-views.js, homeOf). */
const homeOf = (m) => figureOf(m)?.home ?? m;
const INKS = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], mirror: [0.85, 0.23, 0.2], cord: [0.8, 0.86, 0.86] };
/** How many of its pixels are the outside, the inside and red. own: the shape that the surface opens with, or its figure. */
function counted(typed, own = false, px = 128) {
  const sig = parseSignature(typed), home = homeOf(makeModel(sig)), record = own ? printedNow(home, null) : wornShape(home);
  const pic = figureThumb(record, { oneSided: (sig.cross || 0) > 0, open: (sig.funnels || 0) > 0 }, px, INKS), n = { front: 0, back: 0, red: 0, pic };
  for (let q = 0; q < px * px; q++) {
    const [r, g, b, a] = [0, 1, 2, 3].map((i) => pic[4 * q + i]);
    if (a > 200) { if (g < 0.55 * r) n.red++; else if (b > r && g > r) n.front++; else if (g > 0.8 * r && b < 0.8 * r) n.back++; }
  }
  return n;
}

test('a cylinder has its two mirrors in its small picture, and one sees into it', () => {
  const n = counted('**', true);
  assert.ok(n.red > 100 && n.back > 100 && n.front > n.back, JSON.stringify({ ...n, pic: 0 }));
});

test('a funnel is open: its inside is in the inside\'s ink, whether there is a mirror or a cusp beside it or not', () => {
  for (const typed of ['ff', 'fff', '22f']) { const n = counted(typed); assert.ok(n.back > 60 && n.front > n.back && n.red === 0, `${typed}: ${JSON.stringify({ ...n, pic: 0 })}`); }
  const closed = counted('oo');
  assert.ok(closed.back === 0 && closed.front > 1000, 'a closed one has no inside to show');
});

test('a mirror that runs on for ever fades with its sheet: nothing red stands in the empty ground', () => {
  // (until this was mended a tenth of each rail of ∗5• stood beyond the end of the sheet, up to the picture's own edge)
  for (const typed of ['*ii', '*5.', '*23i']) {
    const px = 128, { pic, red } = counted(typed, false, px);
    let edge = 0;
    for (let i = 0; i < px; i++) for (const q of [i, px * (px - 1) + i, px * i, px * i + px - 1]) if (pic[4 * q + 3] > 40) edge++;
    assert.ok(red > 20 && edge === 0, `${typed}: ${edge} pixels at the picture's edge`);
  }
});
