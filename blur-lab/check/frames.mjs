#!/usr/bin/env node
// The pictures of every shutter against the right ones: the mean of hundreds of sharp pictures, each of the pattern at
// its own moment. It needs a graphics card, so it is run by hand after a change of picture.js, aim.js or flow.js.
//
//   node blur-lab/check/frames.mjs          the errors, and what fails
//   node blur-lab/check/frames.mjs --cost   what each shutter costs the card here
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runEsbuild } from '../../tools/lib/esbuild.mjs';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { servePage } from '../../tools/lib/serve.mjs';

const slides = [8, 25, 60, 160].flatMap((px) => [1, 2].map((blur) => ({ px, blur })));
const cases = {
  '*632': [
    ...slides,
    { px: 25, blur: 0.5 },
    { px: 25, blur: 1, gap: 4 },
    { px: 25, blur: 1, layer: 0.3 },
    { px: 25, blur: 2, crisp: 1 },
    { px: 25, blur: 1, follow: 1 },
    { px: 25, blur: 1, follow: 0.5 },
    { px: 40, before: 15, blur: 2, hand: true },
    ...[25, 90].flatMap((px) => [1, 2].map((blur) => ({ kind: 'spin', px, blur }))),
    { kind: 'spin', px: 25, blur: 1, follow: 1 },
    { kind: 'spin', px: 25, blur: 2, hand: true },
  ],
  '*642': [
    { px: 25, blur: 1 },
    { px: 60, blur: 2 },
    { px: 25, blur: 1, follow: 1 },
    { px: 40, before: 15, blur: 2, hand: true },
    { kind: 'spin', px: 25, blur: 1 },
    { kind: 'spin', px: 60, blur: 2 },
    { kind: 'spin', px: 25, blur: 1, follow: 1 },
  ],
};
// Of 255. The disc is allowed more, because a dot is drawn anew at another size wherever it comes to be, and a smear
// reads all of its way from one drawing. More moments do not make that less.
const allowed = { '*632': [1, 5.5], '*642': [1.6, 8] };
const costs = [
  { px: 25, blur: 0, sharp: true },
  { px: 25, blur: 0 },
  ...slides,
  { px: 25, blur: 2, crisp: 1 },
  { kind: 'spin', px: 25, blur: 1 },
  { kind: 'spin', px: 25, blur: 2 },
  { kind: 'spin', px: 60, blur: 2 },
];

const folder = mkdtempSync(join(tmpdir(), 'blur-lab-'));
const file = join(folder, 'page.js');
await runEsbuild([join(import.meta.dirname, 'frames-page.js'), '--bundle', '--format=esm', '--target=es2022', '--log-level=warning', '--outfile=' + file]);
const { server, origin } = await servePage(`<!doctype html><meta charset="utf-8"><script type="module">${readFileSync(file, 'utf8').replaceAll('</script', '<\\/script')}</script>`);
rmSync(folder, { recursive: true });
const { chromium } = await loadPlaywright();
const args = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const named = (it) => Object.entries(it).map(([key, value]) => key + ' ' + value).join(', ');
let bad = 0;
/** A browser of its own for a surface, which gives a part of the work to another core. */
async function run(sig, size, work) {
  const browser = await chromium.launch({ headless: true, executablePath: resolveChromeBin(), args });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('ERROR', e.message, bad++));
  await page.goto(origin);
  await page.waitForFunction(() => window.check);
  await page.evaluate(([sig, size]) => check.open(sig, size, 2), [sig, size]);
  await work(page);
  await browser.close();
}
const inside = [900, 560, 240, 180]; // beside the middle, where everything moves
const edge = [1560, 940, 200, 180]; // in a corner of the window, where a way comes in from outside

async function compare(sig, list) {
  await run(sig, [900, 640], async (page) => {
    for (const it of list)
      for (const crop of sig === '*632' && !it.follow && !it.crisp ? [inside, edge] : [inside]) {
        const count = Math.round(Math.max(100, Math.min(400, 2 * it.px * (it.blur + 1))));
        const { rms, most, moments, reach } = await page.evaluate(([it, crop, n]) => check.compare(it, crop, n), [it, crop, count]);
        const fails = !(rms < allowed[sig][0] && most < allowed[sig][1]);
        bad += fails;
        const where = crop === edge ? 'corner' : 'inside';
        console.log(`${fails ? '✗' : ' '} ${sig} ${where} ${named(it).padEnd(44)} rms ${rms.toFixed(2)}, 99 in 100 under ${most.toFixed(1)} (${moments} moments over ${reach.toFixed(0)} px)`);
      }
  });
}
if (process.argv.includes('--cost')) {
  for (const sig of Object.keys(cases))
    await run(sig, [1381, 1082], async (page) => {
      for (const it of costs) {
        const { ms, moments } = await page.evaluate((it) => check.cost(it), it);
        console.log(`${sig}  ${named(it).padEnd(32)} ${ms.toFixed(1)} ms, ${moments} moments`);
      }
    });
} else {
  const [flat, disc] = Object.values(cases);
  const part = (i) => flat.filter((_, j) => j % 3 === i);
  await Promise.all([compare('*632', part(0)), compare('*632', part(1)), compare('*632', part(2)), compare('*642', disc)]);
  console.log(bad ? bad + ' wrong' : 'All as they should be.');
}
server.close();
process.exitCode = bad ? 1 : 0;
