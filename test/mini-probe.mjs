// A real browser on Orbiflow Mini. A probe builds the tree that it stands in and opens that, so a page that was
// built before the last edit cannot pass for it. Name another .html to look at that one instead.
//   node test/mini-<name>.browser.mjs [page.html]
// With HZ=120 before it the page draws 120 pictures a second, as in the iPad app.
// A check can come in parts with names. Words on the command line, or in ONLY before it, choose some of them:
//   node test/mini-view.browser.mjs nozzles book
// node --test runs every file of this folder, and gets nothing here.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from '../mini/build.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';

// Give the controller and the synthetic contacts the same clock. A slow
// frame on the test machine must not turn a fling into a stationary lift.
function clock(hz) {
  let now = 1000;
  const pending = [];
  // The page draws in a task after the frame, and draw() below would return before it. So
  // there is no scheduler here, and a message comes at once.
  Object.defineProperty(window, 'scheduler', { value: undefined });
  window.MessageChannel = function () {
    this.port1 = {};
    this.port2 = { postMessage: () => this.port1.onmessage() };
  };
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => pending.push(fn);
  window.draw = (n = 1) => {
    while (n-- > 0) {
      now += 1000 / hz;
      for (const fn of pending.splice(0)) fn(now);
    }
    return mini.frame();
  };
}

// A picture at rest is drawn once. Keep it in the canvas for a check that reads it later.
function keep() {
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    return getContext.call(this, kind, { ...options, preserveDrawingBuffer: true });
  };
  // Its pixels, row by row: the color of each, and where in the window its middle is.
  window.look = () => {
    const gl = document.querySelector('canvas').getContext('webgl2'),
      { drawingBufferWidth: w, drawingBufferHeight: h } = gl,
      bytes = new Uint8Array(4 * w * h),
      pixels = [];
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    if (gl.getError()) throw Error('an error of WebGL');
    for (let i = 0; i < w * h; i++) {
      const [x, y] = [(i % w) + 0.5, h - 0.5 - Math.floor(i / w)]; // the first row is the lowest
      const [r, g, b] = [bytes[4 * i], bytes[4 * i + 1], bytes[4 * i + 2]];
      pixels.push({ r, g, b, x: (x / w) * innerWidth, y: (y / h) * innerHeight });
    }
    return pixels;
  };
}

export const hz = +(process.env.HZ ?? 60);
// A long list of views can go to several machines: PART=2/3 takes the second third of it.
const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
export const share = (views) => views.filter((_, i) => i % parts === part - 1);
const words = [...process.argv.slice(2), ...(process.env.ONLY ?? '').split(' ')]
  .filter((word) => word && !word.endsWith('.html'))
  .map((word) => word.toLowerCase());
// Without a word every part is asked for.
const asked = (name) => !words.length || words.some((word) => name.toLowerCase().includes(word));
const args = ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'];
// A check is a function that gets open(), or an object of several, each under the name of its part.
export async function probe(check) {
  if (process.env.NODE_TEST_CONTEXT) return;
  const folder = await mkdtemp(join(tmpdir(), 'mini-')),
    given = process.argv.slice(2).find((name) => name.endsWith('.html')),
    file = given ? resolve(given) : join(folder, 'index.html');
  if (!given) await writeFile(file, (await bundle('probe')).html);
  const { chromium } = await loadPlaywright(),
    browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args }),
    errors = [];
  // A page that shows a view. Its time stands still until draw(), unless it runs.
  async function open(hash, { device = 'laptop', running = false, ...options } = {}) {
    const page = await browser.newPage({ viewport: pick(device)[0].viewport, offline: true, ...options });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(keep);
    if (!running) await page.addInitScript(clock, hz);
    await page.goto(pathToFileURL(file).href + (hz === 120 ? '?hz=120' : '') + hash);
    // The page waits for the picture of its landing, and the clock above counts no time.
    await page.waitForFunction(() => window.mini, null, { polling: 20 });
    return page;
  }
  // No page may throw.
  async function run(check) {
    errors.length = 0;
    await check(open);
    assert.deepEqual(errors, []);
  }
  // One part after another, also after one that fails. Its pages close, for the next one draws alone.
  async function runParts() {
    const all = Object.keys(check),
      names = all.filter(asked),
      failed = [];
    if (!names.length) throw Error(`No part is called ${words.join(' or ')}. There are: ${all.join(', ')}`);
    for (const name of names) {
      const start = performance.now();
      const error = await run(check[name]).catch((error) => error);
      const seconds = ((performance.now() - start) / 1000).toFixed(1);
      const told = error ? ' FAILS: ' + [error.stack, ...errors].join('\n') : '';
      console.log(`${seconds.padStart(5)} s  ${name}${told}`);
      if (error) failed.push(name);
      for (const context of browser.contexts()) await context.close();
    }
    if (!failed.length) return console.log(`OK, ${names.length} of ${all.length} parts`);
    console.log(`Error in ${failed.length} of ${names.length} parts: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
  try {
    await (typeof check === 'function' ? run(check) : runParts());
  } finally {
    await browser.close();
    await rm(folder, { recursive: true });
  }
}
