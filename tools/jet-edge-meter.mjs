// n-1210-172523, *642 fullscreen UHP on the Pixel. Change the fine detail in only the uppermost 1/16
// of a scrolling texture for one part of a mobile batch, then put it back before readback.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { contextOf, pick } from './lib/devices.mjs';

async function measure() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const W = innerWidth, H = innerHeight, image = new Uint8Array(4 * W * H);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const draw = (y0, amplitude, step) => {
    for (let y = 0; y < H; y++) {
      const edge = Math.abs((y + 0.5) / H - y0) < 1 / 32;
      for (let x = 0; x < W; x++) {
        const l = 122 + (edge ? amplitude : 4) * Math.sin((x - 6 * step) * 1.37 + y * 0.73);
        const i = 4 * (y * W + x);
        image[i] = image[i + 1] = image[i + 2] = l; image[i + 3] = 255;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
  };
  const run = async (y0, change, wide = false) => {
    let t = 1000;
    const tracker = window.edgeTracker.createFidelityTracker({ nowFn: () => t });
    if (!tracker.attachGL(gl)) throw Error('No GPU tracker');
    tracker.sampleMetrics({ source: 'fluid-h', ppt: 1 });
    for (let i = 0; i <= 24; i++) {
      const sharp = 34, soft = 4;
      const amp = change === 'steady' ? sharp : change === 'gradual' ? sharp - i : (i < 9 || i >= 16) === (change === 'blur') ? sharp : soft;
      draw(y0, amp, i);
      tracker.sampleFrame(tex, W, H, {
        t: t += 1000 / 60, moving: true, shuttering: true, speedPx: 20, shiftUv: [6 / W, 0],
        isUhPlane: !wide, maxBatchFrames: 24, deferReadback: true, skipStats: true,
      });
    }
    for (let i = 0; i < 40 && tracker.hasPendingReadback(); i++) {
      await new Promise(r => setTimeout(r, 5));
      tracker.pollReadback(t + i * 5);
    }
    const { events } = tracker.get();
    if (tracker.hasPendingReadback()) throw Error('Readback pending');
    tracker.dispose();
    return events.map(e => e.kind);
  };
  const out = [];
  for (const y of [31 / 32, 1 / 32]) {
    for (const change of ['blur', 'sharpen', 'steady', 'gradual']) out.push([y, change, await run(y, change)]);
  }
  out.push([0.5, 'interior', await run(0.5, 'blur')]);
  out.push([31 / 32, 'other chart', await run(31 / 32, 'blur', true)]);
  return out;
}

const pw = await loadPlaywright();
const browser = process.argv.includes('--webkit') ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: resolveChromeBin() });
try {
  const { outputFiles } = await build({ entryPoints: ['src/fidelity.js'], globalName: 'edgeTracker', bundle: true, write: false, format: 'iife' });
  for (const device of pick('pixel-10-frame,pixel-9')) {
    const page = await browser.newPage(contextOf(device));
    await page.addScriptTag({ content: outputFiles[0].text });
    const observations = await page.evaluate(measure);
    for (const [y, change, events] of observations) {
      const expected = ['blur', 'sharpen'].includes(change) ? [y > 0.5 ? 'uhp-top-pop' : 'uhp-bottom-pop'] : [];
      assert.deepEqual(events, expected, device.id + ' ' + y + ' ' + change);
    }
    console.log(device.id, observations.length, 'checks');
    await page.close();
  }
} finally { await browser.close(); }
