// The teaching example in docs/orbiflow-mini, not Orbiflow Mini: node test/mini-classic.browser.mjs --probe
// Offline measurement. Compare a pan of frozen dye with 64 sharp views along
// the same path. Drive ordinary wheel events and read the actual canvas.
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';

function measure() {
  const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2');
  function draw(ms) {
    window.time += ms;
    window.tick(window.time);
  }
  for (let i = 0; i < 80; i++) draw(50);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
  const w = Math.round(canvas.width * 0.6), h = Math.round(canvas.width * 0.64);
  function read() {
    const data = new Uint8Array(w * h * 4);
    gl.readPixels((canvas.width - w) / 2, (canvas.height - h) / 2, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  }
  function pan(dx, ms) {
    window.time += ms;
    const event = new WheelEvent('wheel', { clientX: innerWidth / 2, clientY: innerHeight / 2, deltaX: -dx });
    Object.defineProperty(event, 'timeStamp', { value: window.time });
    canvas.dispatchEvent(event);
  }
  function reset() {
    canvas.dispatchEvent(new MouseEvent('dblclick'));
  }

  return [3, 12, 30].map(dx => {
    reset();
    for (let i = 0; i < 4; i++) { pan(dx, 15); draw(0); }
    const moving = read();
    draw(60);
    const still = read();
    draw(60);
    const settled = read();
    if (!still.every((v, i) => v === settled[i])) throw Error('Image changed after the shutter closed');

    const light = new Float32Array(still.length);
    for (let i = 0; i < 64; i++) {
      reset();
      const steps = 4 * (i + 0.5) / 64;
      for (let j = 0; j < steps; j++) pan(dx * Math.min(1, steps - j), 15);
      draw(61);
      const sharp = read();
      for (let k = 0; k < sharp.length; k++) light[k] += sharp[k] ** 2 / 64;
    }
    function error(frame) {
      let sum = 0;
      for (let k = 0; k < frame.length; k++) if (k % 4 !== 3) sum += (frame[k] - Math.sqrt(light[k])) ** 2;
      return Math.sqrt(sum / (w * h * 3));
    }
    return { dx, moving: error(moving), still: error(still), glError: gl.getError() };
  });
}

if (process.argv[2] === '--probe') {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath: resolveChromeBin(), args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: pick('pixel-10')[0].viewport });
    await page.route(/^http:\/\/127\.0\.0\.1\/[a-z-]+\.(html|js)$/, route => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ path: 'docs/orbiflow-mini' + path });
    });
    await page.addInitScript(() => {
      window.time = 0;
      performance.now = () => window.time;
      window.requestAnimationFrame = callback => { window.tick = callback; };
    });
    await page.goto('http://127.0.0.1/classic.html');
    const results = await page.evaluate(measure);
    console.table(results);
    for (const { moving, still, glError } of results) {
      assert.equal(glError, 0);
      assert.ok(still > 10, 'the pan must cross visible detail');
      assert.ok(moving < still / 4, 'moving pixels must follow the shutter reference');
    }
  } finally {
    await browser.close();
  }
}
