// The plan of the Surface (src/plan-surface.js): how large the pictures are that it is made from. His note of Tue 22 Dec
// 2026, 12:04, at the laptop: "when I'm rotating, the surface gets pixelated a little bit … Maybe the quality could be
// improved on my laptop." What is held: on his laptop a moment has a pixel to a CSS pixel; on every other device it is as
// it was, to the pixel; and no picture is finer than the canvas it goes to.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coatGround, coatInk, coatPixels, edgesSwift, givesInk, inkAfterWorn, momentSize, sizedAhead } from '../src/plan-surface.js';
import { GPU_CLASSES } from '../src/device-profile.js';
import { DEVICES } from '../tools/lib/devices.mjs';

/** A moment's size as every card had it until then (blur3.js, SMALL = 800). */
const was = (w, h, cw, ch) => { const s = Math.min(1, 800 / Math.max(1, cw, ch)); return [Math.max(2, Math.min(w, Math.round(cw * s))), Math.max(2, Math.min(h, Math.round(ch * s)))]; };

test('on the laptop a moment of a turn has a pixel to a CSS pixel, whatever the window', () => {
  for (const [cw, ch] of [[1582, 885], [1705, 1082], [1100, 700]]) assert.deepEqual(momentSize('desktop_high', 2 * cw, 2 * ch, cw, ch), [cw, ch]);
  // (a screen wider than 1920 CSS px: that is the most, and the picture keeps its shape)
  assert.deepEqual(momentSize('desktop_high', 5120, 2880, 2560, 1440), [1920, 1080]);
});

test('on every other card it is as it was, and never finer than the canvas', () => {
  for (const gpu of [...GPU_CLASSES, 'another', undefined, null, '']) {
    for (const [cw, ch, dpr] of [[1582, 885, 2], [1376, 1032, 2], [430, 932, 3], [900, 500, 1], [800, 800, 1], [350, 350, 2], [2, 2, 1]]) {
      const w = Math.round(cw * dpr), h = Math.round(ch * dpr), got = momentSize(gpu, w, h, cw, ch);
      if (gpu !== 'desktop_high') assert.deepEqual(got, was(w, h, cw, ch), `${gpu} ${cw} by ${ch}`);
      assert.ok(got[0] <= w && got[1] <= h && got[0] >= was(w, h, cw, ch)[0], `${gpu} ${cw} by ${ch}`);
      // (a canvas with half a pixel to a CSS pixel)
      if (cw < 8) continue;
      const half = momentSize(gpu, cw >> 1, ch >> 1, cw, ch);
      assert.ok(half[0] <= cw >> 1 && half[1] <= ch >> 1);
    }
  }
});

test('the stage off the screen has the most pixels its texture takes on the laptop, and as many as it had on the rest and in WebKit', () => {
  assert.deepEqual(GPU_CLASSES.map((c) => [c, coatPixels(c), coatPixels(c, true)]), [['desktop_high', 2048, 0], ['desktop_igpu', 0, 0], ['mobile_low', 0, 0], ['tablet_high', 0, 0], ['mobile_mid', 0, 0]]);
  assert.equal(coatPixels(undefined), 0);
  // (no more than a picture that the device draws anyway: its own screen's Pattern)
  for (const d of DEVICES.filter((d) => !d.touch)) assert.ok(coatPixels('desktop_high') ** 2 <= d.viewport.width * d.viewport.height * d.dpr ** 2, d.id);
});

test('the ink that a figure wears has more cells on the laptop and nowhere else, as many as leave one of them no more than 1.4 px of the screen wide, or the most, and never fewer than the 1408 that nearly every one had; on each lower level of the quality it has a step fewer', () => {
  const asks = [0, 400, 1400, 1500, 1900, 2100, 2600, 9000], by = [[0, 1408, 1408, 1408, 1408, 1792, 2048, 2048], [0, 1408, 1408, 1408, 1408, 1792, 1792, 1792], [0, 1408, 1408, 1408, 1408, 1408, 1408, 1408], [0, 1024, 1024, 1024, 1024, 1024, 1024, 1024]];
  for (const gpu of [...GPU_CLASSES, 'another', undefined, '']) for (const webkit of [false, true]) for (const tier of [0, 1, 2, 3, 4, 5])
    assert.deepEqual(asks.map((n) => coatInk(gpu, webkit, tier, n)), gpu !== 'desktop_high' || webkit ? asks.map(() => 0) : by[Math.min(tier, 3)], `${gpu}${webkit ? ' in WebKit' : ''} on level ${tier}`);
});

test('what lays and carries such an ink is made ahead where a card has it to give, and nowhere else', () => {
  for (const gpuClass of [...GPU_CLASSES, 'another']) for (const webkit of [false, true]) assert.equal(givesInk({ gpuClass }, webkit), gpuClass === 'desktop_high' && !webkit, `${gpuClass}${webkit ? ' in WebKit' : ''}`);
});

test('the Surface\'s canvas has its size, some 28 MB for each of its buffers on a laptop, as a hand is about to bring it: under a mouse that is over the key on a desk alone, and on every device once something has come down there', () => {
  for (const gpu of [...GPU_CLASSES, 'another']) assert.deepEqual([sizedAhead(gpu, false), sizedAhead(gpu, true)], [/^desktop/.test(gpu), true], gpu);
});

test('and once no figure wears it the ink keeps 1408 of those cells until the Pattern\'s window is as good as whole, or the quality goes down', () => {
  for (const window of [0, 0.3, 0.9]) for (const [has, stays] of [[1408, 1408], [1792, 1408], [2048, 1408], [1200, 1200]]) assert.equal(inkAfterWorn(1024, has, window, 0), stays, `${has} under ${window} of the window`);
  assert.equal(inkAfterWorn(1024, 2048, 0.98, 0), 1024); assert.equal(inkAfterWorn(1536, 2048, 0, 0), 1536, 'never fewer than it has that nobody wore');
  for (const window of [0, 0.5, 1]) assert.equal(inkAfterWorn(512, 2048, window, 1), 512);
});

test('a figure without a picture yet wears the ground that its print begins on: black under the Jets and the Waves in the dark, as the stage has it', () => {
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  // (and at the end of Unfold the pane goes over to it: each of the four rules is of these two)
  const theirs = css.split('\n').filter((line) => line.startsWith(':root[data-theme="dark"]') && line.includes('data-programme'));
  assert.equal(theirs.length, 4);
  for (const line of theirs) assert.ok(line.includes('.stage-disc[data-print="jets"]:is([data-programme="jets"], [data-programme="fields"])'), line);
  assert.match(css, /\[data-theme="dark"\] \.stage-disc\[data-print="jets"\]:is\(\[data-programme="jets"\], \[data-programme="fields"\]\) \{ background-color: #000; \}/);
  assert.deepEqual(['jets', 'fields', 'waves', 'weave'].map((print) => [coatGround(print, true), coatGround(print, false)]), [['#000000', '#ffffff'], ['#000000', '#ffffff'], ['#141418', '#ffffff'], ['#141418', '#ffffff']]);
});

test('the edges over the Pattern are drawn as fine as the canvas in a slow slide, on every card, and once they are not they stay so until the slide is well under that', () => {
  for (const gpu of [...GPU_CLASSES, 'another', undefined, '']) {
    assert.ok([0.4, 1, 3].every((px) => !edgesSwift(gpu, px, false) && !edgesSwift(gpu, px, true)), `${gpu}: a hand that sets out, or comes to rest`);
    // (what they cost as fine as the canvas an M4 has not beside the Pattern's own from some 14 px a picture on, and lesser cards sooner)
    assert.ok([12, 44, 150, 800].every((px) => edgesSwift(gpu, px, false) && edgesSwift(gpu, px, true)), `${gpu}: a swipe`);
    // (a pace that goes up and down by a tenth about where it changes has it change once)
    for (const at of [8, 10]) { let was = edgesSwift(gpu, at, false), turns = 0; for (let i = 0; i < 20; i++) { const now = edgesSwift(gpu, at * (1 + 0.1 * (i % 2 ? 1 : -1)), was); if (now !== was) turns++; was = now; } assert.ok(turns <= 1, `${gpu}, about ${at} px: ${turns}`); }
  }
});
