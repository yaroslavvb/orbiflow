// Compare two Jets films at the same simulation steps, one with a Pencil stroke.
// Comparing with the preceding frame alone mistakes the jets themselves for the
// stroke, and counting splats says nothing about the ink that survives to the next
// offset. This measures the stroke AND its effect on the moving fluid.
// node tools/paint-continuity.mjs [path/to/index.html] [--all] [--device=ipad-chrome]
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';
import { cardAtOnce } from './lib/pane-ready.mjs';

// Episode 13122 names paint but has no sampled path. Use a reproducible bright
// source in its own view, then the same gesture across other offset assignments.
const cases = [
  'k=632&print=jets&visc=1&tc=c2.1.0_t2.1.0&v=-0.9095808_-0.1021734_0&eye=-1.708_0.032_1_-0.41',
  'k=3*3&print=jets&tc=t2.1.0',
  'k=333&print=jets&tc=t3.1.2',
  'k=4*2&print=jets&tc=c6.3.3_t2.1.0',
  'k=*2223&print=jets&tc=t2.1.1.1.1',
  'k=*532&print=jets&tc=t2.1.1.1',
];

async function measure() {
  const paint = window.frames[0], clean = window.frames[1];
  const step = () => Promise.all([paint, clean].map(w => w.__gm.step(1000 / 60)));
  for (let i = 0; i < 400; i++) await step();
  const api = paint.orbiflow, tc = api.tc(), period = Math.round(60 * tc.period);
  if (!api.jets()?.on || !clean.orbiflow.jets()?.on || !period || !(tc.m > 1)) throw Error('No timed Jets');
  const sample = w => {
    w.orbiflow.setFluidMode('draw');
    const src = w.__gm.gls.map(gl => gl.canvas).reduce((a, b) => a.width * a.height > b.width * b.height ? a : b);
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const g = c.getContext('2d', { willReadFrequently: true });
    return () => {
      g.drawImage(src, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
  };
  const painted = sample(paint), plain = sample(clean);
  const contrast = () => {
    const a = painted(), b = plain();
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      sum += d * d;
    }
    return Math.sqrt(sum / (a.length / 4));
  };
  const baseline = contrast();
  const px = painted(), c = paint.document.getElementById('c2'), box = c.parentElement.getBoundingClientRect();
  let best = -1, x0, y0;
  for (let y = 50; y < 116; y++) for (let x = 56; x < 85; x++) {
    const i = (y * 192 + x) * 4, value = px[i] + px[i + 1] + px[i + 2];
    if (value > best) { x0 = x / 192; y0 = y / 192; best = value; }
  }
  const pointer = (type, t) => c.dispatchEvent(new paint.PointerEvent(type, {
    pointerId: 1, pointerType: 'pen', isPrimary: true, bubbles: true, cancelable: true,
    button: 0, buttons: type === 'pointerup' ? 0 : 1,
    clientX: box.left + (x0 + 0.27 * t) * box.width, clientY: box.top + (y0 + 0.22 * t) * box.height,
  }));
  const readings = [], duration = 33;
  let first = Infinity, fade;
  for (let k = 0; k <= 2 * period + duration; k++) {
    if (k === 0) pointer('pointerdown', 0);
    else if (k <= duration) pointer('pointermove', k / duration);
    else if (k === duration + 1) pointer('pointerup', 1);
    await step();
    const e = api.fluid().echoes;
    // Keep the background under the same dissipation as the painted film.
    if (e.cycle && e.dyeFade !== fade) {
      fade = e.dyeFade;
      clean.orbiflow.jetsTune({ engine: { dyeFade: fade } });
    }
    if (k === duration + 1) first = k + Math.round(60 * e.next);
    readings.push(contrast());
  }
  const e = api.fluid().echoes;
  if (!(first > duration + 1 && first < period && e.rounds > 0 && !e.lost && !e.let)) throw Error('Missing stroke or copies');
  const peak = Math.max(...readings.slice(0, first));
  const low = Math.min(...readings.slice(readings.indexOf(peak), first));
  const largestDrop = Math.max(...readings.slice(1).map((v, i) => readings[i] - v));
  const drift = Math.abs(api.jets().clock - clean.orbiflow.jets().clock);
  if (drift > 1e-4 || paint.__gm.errs.length || clean.__gm.errs.length || !(peak > 10 * baseline)) throw Error('Inconclusive control ' + JSON.stringify({ drift, peak, baseline, errors: [...paint.__gm.errs, ...clean.__gm.errs] }));
  return { sig: api.state().sig, tc: tc.text, splats: api.painted().splats, returns: e.rounds, first,
    baseline, peak, low, retained: low / peak, largestDrop: largestDrop / peak };
}

const args = process.argv.slice(2);
const html = readFileSync(args.find(x => !x.startsWith('--')) || 'docs/index.html');
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(req.url === '/pair' ? '<style>iframe{position:absolute;inset:0;width:100vw;height:100vh;border:0}</style><iframe></iframe><iframe></iframe>' : html);
});
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars'] });
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  for (const dev of pick(args.find(a => a.startsWith('--device='))?.slice(9) || 'ipad-chrome')) {
    for (const hash of args.includes('--all') ? cases : cases.slice(0, 1)) {
      const page = await browser.newPage(contextOf(dev));
      try {
        await page.addInitScript(cardAtOnce);
        await page.addInitScript(clockInit);
        await page.addInitScript(() => Object.defineProperty(PointerEvent.prototype, 'timeStamp', { get: () => performance.now() }));
        await page.goto(`http://127.0.0.1:${server.address().port}/pair`);
        await page.evaluate(h => Promise.all(Array.from(document.querySelectorAll('iframe'), frame => new Promise(r => {
          frame.onload = () => r();
          frame.src = '/index.html#' + h;
        }))), hash);
        const result = await page.evaluate(measure);
        // A half-amplitude warning measures a visible dip, not the user's verdict.
        console.log(dev.id, JSON.stringify(result), result.retained < 0.5 ? 'under half before the first offset' : '');
      } finally { await page.close(); }
    }
  }
} finally { await browser.close(); server.close(); }
