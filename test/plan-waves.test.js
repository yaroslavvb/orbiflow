// How much of a card the Waves may take (src/plan-waves.js): the pixels of a picture, by the card's class and by how many fields each of them reads. (The steps that go into one: test/fields-gl.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_ROWS, GPU_CLASSES } from '../src/device-profile.js';
import { wavesPixels, wavesSteps } from '../src/plan-waves.js';
import { pick } from '../tools/lib/devices.mjs';

/** How many pixels to a css px his device `id` has of a picture whose pixels read so many fields. */
const perCss = (id, gpuClass, fields) => { const { viewport: { width, height }, dpr } = pick(id)[0], raw = width * height * dpr * dpr; return Math.min(1, Math.sqrt(wavesPixels({ gpuClass }, fields) / raw)) * dpr; };

test('a picture has the screen\'s own pixels on his laptop and his iPad, but where a pixel reads very many fields, and two of them to a css px on his phones', () => {
  for (const fields of [1, 2, 3, 4]) { assert.equal(perCss('laptop', 'desktop_high', fields), 2); assert.equal(perCss('ipad-chrome', 'tablet_high', fields), 2); }
  for (const id of ['pixel-9', 'pixel-10']) for (const fields of [1, 2, 3, 4]) { const n = perCss(id, 'mobile_mid', fields); assert.ok(n > 2 && n < 2.3, `${id}: ${n}`); }
  // eight colors under a reversal of time: sixteen fields
  assert.ok(perCss('laptop', 'desktop_high', 16) > 1.45 && perCss('ipad-chrome', 'tablet_high', 16) > 1.3);
});

test('on every device there is, more fields never have more pixels, and all of them together never cost more than seven megapixels of eight fields do', () => {
  for (const { id, view } of DEVICE_ROWS) {
    let was = Infinity;
    for (let n = 1; n <= 16; n++) { const most = wavesPixels(view, n); assert.ok(most > 4e5 && most <= was && most * (4 + n) <= 84e6 + 1, `${id}, ${n} fields: ${most}`); was = most; }
    const { passes, texels } = wavesSteps(view); assert.ok(passes >= 128 && texels >= 4e6, id);
  }
  assert.ok(GPU_CLASSES.every((c) => wavesPixels({ gpuClass: c }, 1) <= wavesPixels({ gpuClass: 'desktop_high' }, 1)));
  assert.equal(wavesPixels(null, 3), null, 'nobody knows the card yet: the renderer has a rule of its own then');
  assert.equal(wavesPixels({ gpuClass: '' }, 3), null);
});
