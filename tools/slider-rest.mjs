// Does merely entering and leaving a drag change the pattern?
// node tools/slider-rest.mjs --file docs/index.html --only 3333,oo --device laptop --check
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeModel, parseSignature, encode } from '../src/model.js';
import { contextOf, pick } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const src = pathToFileURL(resolve(arg('file', 'docs/index.html'))).href;
const surfaces = arg('only', '3333,4333,4444,333(30),33333,33ii,*3333,33x,oo,333f,ff,fx,f*,2222,22*,o').split(',');
const device = pick(arg('device', 'laptop'))[0];
const print = arg('print', 'chain');

async function measure({ sig, print }) {
  const api = window.orbiflow, clock = window.__gm;
  const wait = async (frames) => { for (let i = 0; i < frames; i++) await clock.step(1000 / 60); };
  await wait(24);
  if (api.state().print !== print) throw Error('unavailable print ' + print);
  const ids = [...document.querySelectorAll('.card input[type=range]')].filter(e => !e.disabled).map(e => e.id);
  if (!ids.length) throw Error('no active cut slider');
  const n = 384, canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  function picture() {
    const box = document.getElementById('c2').getBoundingClientRect();
    const { cx, cy, Rpx } = api.paintView();
    const r = Rpx || 0.5 * Math.min(box.width, box.height);
    ctx.clearRect(0, 0, n, n);
    for (const layer of document.querySelectorAll('canvas')) {
      const b = layer.getBoundingClientRect();
      if (b.width !== box.width || b.height !== box.height || b.x !== box.x || b.y !== box.y ||
          getComputedStyle(layer).visibility !== 'visible') continue;
      const x = layer.width / b.width, y = layer.height / b.height;
      ctx.drawImage(layer, (cx - r) * x, (cy - r) * y, 2 * r * x, 2 * r * y, 0, 0, n, n);
    }
    const pixels = ctx.getImageData(0, 0, n, n).data;
    if (!pixels.some((v, i) => i % 4 === 3 && v)) throw Error('blank frame');
    return pixels;
  }
  // A single image-wide score would hide changes in the outer rings.
  const band = new Int8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(2 * (x + 0.5) / n - 1, 2 * (y + 0.5) / n - 1);
    band[y * n + x] = r > 1 ? -1 : r > 0.78 ? 1 : 0;
  }
  function delta(a, b) {
    const sum = [0, 0], count = [0, 0];
    for (let i = 0; i < band.length; i++) {
      const k = band[i], j = 4 * i;
      if (k < 0) continue;
      for (let c = j; c < j + 3; c++) sum[k] += Math.abs(a[c] - b[c]);
      count[k] += 3;
    }
    return sum.map((value, i) => +(value / count[i]).toFixed(3));
  }
  const out = [];
  for (const id of ids) {
    const slider = () => document.getElementById(id);
    const set = (value, type = 'input') => {
      slider().value = value;
      slider().dispatchEvent(new Event(type, { bubbles: true }));
    };
    const values = [slider().value];
    // Check the short and long necks too. At zero Twist the four cones
    // form a symmetric picture where rounding the cell corners matters most.
    if (sig === '3333' && id.startsWith('len')) values.push(slider().min, slider().max);
    for (const value of values) {
      // Let the browser snap to the slider grid before taking the reference.
      set(value); await wait(1); set(value, 'change'); await wait(20);
      const before = picture();
      set(value); await wait(1);
      const held = picture();
      set(value, 'change'); await wait(20);
      const after = picture();
      out.push({ id, value, grab: delta(before, held), release: delta(held, after), roundTrip: delta(before, after) });
    }
    if (values.length > 1) { set(values[0]); await wait(1); set(values[0], 'change'); await wait(20); }
  }
  return out;
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin() });
let runs = 0, jumps = 0, errors = 0;
try {
  for (const sig of surfaces) {
    const model = makeModel(parseSignature(sig));
    let i = 0;
    for (const cut of Object.values(model.st.cuts || {})) cut.vis = ++i;
    if (model.kind === 'E' && !model.euclid) model.st.vis = 1;
    const page = await browser.newPage(contextOf(device));
    page.on('pageerror', e => { errors++; console.error(sig, e.message); });
    try {
      await page.addInitScript(clockInit);
      await page.goto(src + '#' + encode(model) + '&print=' + print + '&marks=0');
      const rows = await page.evaluate(measure, { sig, print });
      for (const row of rows) {
        runs++;
        if (Math.max(...row.grab, ...row.release, ...row.roundTrip) > 2) jumps++;
      }
      console.log(JSON.stringify({ sig, print, rows }));
    } catch (e) {
      errors++;
      console.error(sig, e.message);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
console.error(runs + ' poses, ' + jumps + ' above 2/255 mean RGB difference in centre or rim, ' + errors + ' errors');
if (!runs || errors || (jumps && process.argv.includes('--check'))) process.exitCode = 1;
