// How small a moving picture is drawn (chain-gl-geom.js: DRS_TIERS, BLUR_MAX_SIDE, tierScaleOf): never under one pixel to
// the CSS pixel. His note of Thu 3 Dec 2026, late: "when scrolling, my lines are kind of broken ... Find a way to keep
// lines looking smooth and round without sacrificing speed performance". Under one pixel to the CSS pixel a ribbon's
// outline, 1 to 2 CSS px wide, comes out as dashes; on the iPad a fast frame was drawn at 0.55.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRS_TIERS, BLUR_MAX_SIDE, PX_PER_CSS_MIN, blurCapOf, tierScaleOf } from '../src/chain-gl-geom.js';

/** Pixels to the CSS pixel of tier i's picture on a canvas of w by h CSS px at `dpr`, blurred or not. */
const pxPerCss = (i, w, h, dpr, blurred) => { const cap = blurred ? blurCapOf(Math.round(w * dpr), Math.round(h * dpr), dpr) : 1; return dpr * cap * tierScaleOf(i, dpr, cap); };

test('the tiers and the cap are what they were: the rule is on top of them', () => {
  assert.deepEqual(DRS_TIERS, [1.0, 0.75, 0.55]);
  assert.equal(BLUR_MAX_SIDE, 800);
  assert.equal(PX_PER_CSS_MIN, 1);
});

test('the iPad (a canvas of 798 by 640 CSS px, two pixels to one): a blurred frame is one pixel to the CSS pixel at every tier', () => {
  const cap = blurCapOf(1596, 1280, 2);
  assert.ok(Math.abs(cap - 800 / 1596) < 1e-12);
  for (let i = 0; i < 3; i++) {
    assert.equal(tierScaleOf(i, 2, cap), 1, `tier ${i} takes nothing off what the cap left`);
    assert.ok(Math.abs(pxPerCss(i, 798, 640, 2, true) - 1) < 0.01);
  }
  // (what the tiers alone would make of it: 0.75 and 0.55 pixels to the CSS pixel, the dashes of his note)
  assert.ok(Math.abs(2 * cap * DRS_TIERS[2] - 0.551) < 0.001);
});

test('the same screen without blur: the tiers are their own, 1.5 and 1.1 pixels to the CSS pixel', () => {
  assert.deepEqual([0, 1, 2].map((i) => tierScaleOf(i, 2)), [1, 0.75, 0.55]);
  assert.deepEqual([0, 1, 2].map((i) => +pxPerCss(i, 798, 640, 2, false).toFixed(3)), [2, 1.5, 1.1]);
});

test('a plain screen (one pixel to the CSS pixel) is never drawn smaller, blurred or not', () => {
  for (const blurred of [false, true]) for (let i = 0; i < 3; i++) {
    assert.equal(tierScaleOf(i, 1, blurred ? blurCapOf(798, 683, 1) : 1), 1);
    assert.equal(pxPerCss(i, 798, 683, 1, blurred), 1);
  }
});

test('a phone (390 by 500 CSS px, two to one): the tiers hold as far as one pixel to the CSS pixel', () => {
  // (780 by 1000 device px: the cap takes it to 0.8, 1.6 pixels to the CSS pixel; tier 1 to 1.2; tier 2 would be 0.88)
  const got = [0, 1, 2].map((i) => +pxPerCss(i, 390, 500, 2, true).toFixed(3));
  assert.deepEqual(got, [1.6, 1.2, 1]);
  assert.deepEqual([0, 1, 2].map((i) => +pxPerCss(i, 390, 380, 2, true).toFixed(3)), [2, 1.5, 1.1], 'a canvas under the cap: the tiers alone');
});

test('whatever the screen and the canvas: never under one pixel to the CSS pixel by a tier, never over the picture at rest, and a faster tier never larger', () => {
  for (const dpr of [1, 1.25, 1.5, 1.75, 2]) for (const [w, h] of [[320, 300], [390, 500], [798, 640], [798, 497], [1200, 900], [1376, 894], [1705, 1082], [1920, 929]]) for (const blurred of [false, true]) {
    const cap = blurred ? blurCapOf(Math.round(w * dpr), Math.round(h * dpr), dpr) : 1;
    let before = Infinity;
    for (let i = 0; i < 3; i++) {
      const s = tierScaleOf(i, dpr, cap), px = dpr * cap * s;
      assert.ok(s <= 1 && s >= DRS_TIERS[i], `the tier's own scale at least, and never over 1 (${dpr}, ${w}x${h}, tier ${i}: ${s})`);
      assert.ok(s <= before + 1e-12, 'a faster tier is never drawn larger');
      before = s;
      // (one pixel to the CSS pixel, within the 3% under which a tier is not worth a picture of its own)
      assert.ok(px >= 0.97 - 1e-9, `${dpr}, ${w}x${h}, tier ${i}: ${px.toFixed(3)} pixels to the CSS pixel`);
    }
  }
});

test('the picture over the whole of a wide window (his notes of Fri 11 Dec 2026, 16:38 and 18:24): the blur\'s cap stops at one pixel to the CSS pixel, where 800 px alone would be about half of one', () => {
  // (the iPad in Chrome and in Safari, the laptop, the laptop in Spacesheep's wide frame: two pixels to one, all four)
  for (const [w, h, alone] of [[1376, 894, 0.581], [1376, 900, 0.581], [1705, 1082, 0.469], [1920, 929, 0.417]]) {
    assert.ok(Math.abs(2 * blurCapOf(2 * w, 2 * h) - alone) < 1e-3, 'the cap alone, with no screen named');
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(pxPerCss(i, w, h, 2, true) - 1) < 1e-9, `${w}x${h}, tier ${i}`);
  }
});
