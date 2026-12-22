// Count visibly separate, compact islands of ink, including after a change
// of chart. Two unbroken strips (episode 13155) cannot pass this by being
// the right colour or by having enough painted pixels.
// node tools/pebble-shapes.mjs [path/to/index.html] [--all] [--device=ipad-chrome,pixel-10]
import { pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { contextOf, pick } from './lib/devices.mjs';
import { makeModel } from '../src/model.js';
import { FRIEZES, WALLPAPERS } from '../src/signature.js';
import { SPHERE_FAMILIES, sceneSphere } from '../src/sphere.js';
import { sphereChartsFor, sphereSubtype } from '../src/sphere-chart.js';
import { euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { CHARTS } from '../src/chart.js';

function countStones() {
  const o = window.orbiflow, { data, w } = o.shot(), h = data.length / (4 * w);
  const stride = Math.max(1, Math.floor(w / 400));
  const W = Math.ceil(w / stride) + 2, H = Math.ceil(h / stride) + 2;
  const coloured = new Uint8Array(W * H);
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    const i = 4 * (x + y * w), r = data[i], g = data[i + 1], b = data[i + 2];
    if (data[i + 3] && Math.max(r, g, b) - Math.min(r, g, b) > 70) {
      coloured[1 + x / stride + W * (1 + y / stride)] = 1;
    }
  }
  // A guide line through two stones (e.g. ff in Klein) must not join
  // their interiors. Keep only pixels with ink on all four sides.
  const ink = coloured.map((v, i) => v && coloured[i - 1] && coloured[i + 1] && coloured[i - W] && coloured[i + W]);
  let stones = 0;
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, area = 0;
    const stack = [i];
    ink[i] = 0;
    while (stack.length) {
      const j = stack.pop(), x = j % W, y = Math.floor(j / W);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      area++;
      for (const k of [j - 1, j + 1, j - W, j + W]) {
        if (ink[k]) { ink[k] = 0; stack.push(k); }
      }
    }
    const width = x1 - x0 + 1, height = y1 - y0 + 1;
    if (area > W * H * 0.0005 && area > width * height * 0.4 &&
        width < 0.55 * W && height < 0.55 * H && Math.min(width, height) > 0.35 * Math.max(width, height)) stones++;
  }
  const state = o.state();
  return { chart: state.chart, print: state.print, stones, theme: o.theme(), playing: !!o.play() };
}

const argv = process.argv.slice(2);
const url = pathToFileURL(argv.find(s => !s.startsWith('--')) || 'docs/index.html');
const devices = pick(argv.find(s => s.startsWith('--device='))?.slice(9) || 'ipad-chrome,pixel-10');
const cases = argv.includes('--all') ? [
  ...SPHERE_FAMILIES.flatMap(f => f.includes('n')
    ? [2, 3].map(n => f.replaceAll('n', String(n))) : [f]).filter(s => sceneSphere(makeModel(s).st).cones.length <= 2),
  ...Object.keys(FRIEZES),
  ...WALLPAPERS.filter(key => {
    const m = makeModel(key);
    return m.euclid && modelOfEuclid(m.st).bandSites.length;
  }),
  'ff', 'f*', 'fx',
] : ['22', '33', '*22', '3x', 'ii', '*ii', '**', 'ff'];
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
const failures = [];
let checks = 0;
try {
  for (const device of devices) for (const key of cases) {
    const m = makeModel(key);
    const charts = m.kind === 'S' ? sphereChartsFor(sphereSubtype(m))
      : m.kind === 'E' ? euclidChartsFor(euclidSubtype(m)) : CHARTS;
    const theme = device.id.startsWith('pixel') ? 'light' : 'dark';
    url.searchParams.set('theme', theme);
    const page = await browser.newPage(contextOf(device, { colorScheme: theme }));
    page.on('pageerror', e => failures.push(device.id + ' ' + key + ' ' + e.message));
    const pose = key === '22' ? '&v=0.4522596_-0.3184777_0.2059334_0.8072327&eye=-0.443_0.316_1_0.468' : '';
    await page.goto(url.href + '#k=' + key + '&print=pebbles&marks=0' + pose);
    await page.waitForFunction(() => window.orbiflow?.state);
    const counts = [];
    for (const chart of charts) {
      if (chart !== charts[0]) await page.evaluate(c => orbiflow.setChart(c), chart);
      await page.waitForFunction(() => !orbiflow.state().moving && !orbiflow.state().settling);
      const r = await page.evaluate(countStones);
      if (r.theme !== theme || r.chart !== chart || r.print !== 'pebbles' || r.stones < 4) failures.push(device.id + ' ' + key + ' ' + chart + ' ' + JSON.stringify(r));
      counts.push(chart + '=' + r.stones);
      checks++;
    }
    if (key === '22') {
      await page.goto(url.href + '#k=22&print=pebbles&marks=0' + pose + '&play=1');
      await page.waitForFunction(() => orbiflow.play()?.done > 0, undefined, { timeout: 5000 });
      const r = await page.evaluate(countStones);
      if (r.chart !== 'globe' || r.print !== 'pebbles' || !r.playing || r.stones < 4) failures.push(device.id + ' Play ' + JSON.stringify(r));
      counts.push('Play=' + r.stones);
      checks++;
    }
    console.log(device.id, key, counts.join(' '));
    await page.close();
  }
} finally { await browser.close(); }
console.log(checks, 'frames,', failures.length, 'failures');
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
