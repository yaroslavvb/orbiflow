#!/usr/bin/env node
// The pictures of every shutter against the right ones: the mean of hundreds of sharp pictures, each of the pattern at
// its own moment. It needs a graphics card, so it is run by hand after a change of picture.js, aim.js or flow.js.
//
//   node blur-lab/check/frames.mjs          the errors, and what fails. With --all every motion from every place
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
    { px: 10, before: 40, blur: 2, hand: true },
    { px: 25, blur: 1, layer: 0.3, hand: true },
    ...[25, 90].flatMap((px) => [1, 2].map((blur) => ({ kind: 'spin', px, blur }))),
    { kind: 'spin', px: 25, blur: 1, follow: 1 },
    { kind: 'spin', px: 25, blur: 2, hand: true },
    { px: 1, before: 40, blur: 2, hand: true },
  ],
  '*642': [
    { px: 25, blur: 1 },
    { px: 60, blur: 2 },
    { px: 25, blur: 1, follow: 1 },
    { px: 45, blur: 2, follow: 1 },
    { px: 40, before: 15, blur: 2, hand: true },
    { px: 25, before: 40, blur: 2, follow: 1, hand: true },
    { kind: 'spin', px: 25, blur: 1 },
    { kind: 'spin', px: 60, blur: 2 },
    { kind: 'spin', px: 25, blur: 1, follow: 1 },
    { px: 1, before: 40, blur: 2, hand: true },
  ],
};
// What an eye adds up, on the plane, and what must stay black: all outside of the disc.
const sums = [
  { px: 25, blur: 0, moves: true },
  { px: 25, blur: 1, moves: true },
  { px: 25, blur: 1, moves: false },
];
const around = [
  { px: 90, blur: 2 },
  { px: 90, blur: 2, follow: 1 },
  { px: 90, blur: 2, follow: 1, hand: true },
  { kind: 'spin', px: 60, blur: 2, follow: 1 },
];
// The camera stands another way in each browser. The cell round the middle fits in the window from the first place alone.
const views = {
  '*632': [{}, { turn: 0.31, go: [130, 60] }, { zoom: 2.5, turn: -0.8, go: [-90, 200] }],
  '*642': [{}, { zoom: 3, turn: 0.4, go: [60, -20] }],
};
// Of 255. The disc is allowed more, because a dot is drawn anew at another size wherever it comes to be, and a smear
// reads all of its way from one drawing. More moments do not make that less. By hand the first pass goes by one of two
// steps, and here the other one is much shorter or, when a hand stops, much longer. That stands for a single picture.
const allowed = { '*632': [1.1, 7], '*642': [1.6, 8], hand: [2.2, 13], stop: [4.6, 24] };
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
async function run(sig, size, work, seen) {
  const browser = await chromium.launch({ headless: true, executablePath: resolveChromeBin(), args });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('ERROR', e.message, bad++));
  await page.goto(origin);
  await page.waitForFunction(() => window.check);
  await page.evaluate(([sig, size, seen]) => check.open(sig, size, 2, seen), [sig, size, seen]);
  await work(page);
  await browser.close();
}
const inside = [900, 560, 240, 180]; // beside the middle, where everything moves
const outer = [1120, 560, 240, 180]; // half way to the rim of the disc
const corners = [[0, 0], [1600, 0], [0, 1100], [1600, 1100]].map((at) => [...at, 200, 180]); // where ways lead out of it

async function compare(sig, seen, list) {
  const work = async (page) => {
    for (const [i, it] of list.entries())
      // (What an eye that follows sees beside the window is not on the canvas to be read.)
      for (const crop of it.follow || it.crisp ? [inside, ...(sig === '*642' ? [outer] : [])] : [inside, corners[i % 4]]) {
        const count = Math.round(Math.max(100, Math.min(400, 2 * it.px * (it.blur + 1))));
        const { rms, most, moments, reach } = await page.evaluate(([it, crop, n]) => check.compare(it, crop, n), [it, crop, count]);
        const [mean, top] = allowed[it.before > 10 * it.px ? 'stop' : it.hand ? 'hand' : sig];
        const fails = !(rms < mean && most < top);
        bad += fails;
        const where = `${sig} ${seen.zoom ? '×' + seen.zoom : seen.turn ? 'turned' : ''}`.padEnd(12) + (crop === inside ? 'inside' : crop === outer ? 'outer ' : 'corner');
        console.log(`${fails ? '✗' : ' '} ${where} ${named(it).padEnd(44)} rms ${rms.toFixed(2)}, 99 in 100 under ${most.toFixed(1)} (${moments} moments over ${reach.toFixed(0)} px)`);
      }
    if (sig === '*632' && !seen.turn)
      for (const it of sums) {
        const { rms, most } = await page.evaluate(([it, crop]) => check.added(it, crop), [it, inside]);
        const fails = !(rms < 1.5 && most < 5);
        bad += fails;
        console.log(`${fails ? '✗' : ' '} ${sig} Eye view, ${named(it)}: rms ${rms.toFixed(2)}, 99 in 100 under ${most.toFixed(1)}`);
      }
    if (sig === '*642' && !seen.zoom)
      for (const it of around) {
        const most = await page.evaluate((it) => check.outside(it, 3), it);
        const fails = most > 2; // (the grain is half a step of 255)
        bad += fails;
        console.log(`${fails ? '✗' : ' '} ${sig} after ×3, ${named(it)}: ${most} at the most outside of the disc`);
      }
  };
  await run(sig, [900, 640], work, seen);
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
  // On the plane a view takes every third of the motions, or all of them with --all. The disc has few of them.
  const every = process.argv.includes('--all') ? 1 : 3;
  const part = (sig, i) => (sig === '*642' ? cases[sig] : cases[sig].filter((_, j) => j % every === i % every));
  await Promise.all(Object.entries(views).flatMap(([sig, all]) => all.map((seen, i) => compare(sig, seen, part(sig, i)))));
  console.log(bad ? bad + ' wrong' : 'All as they should be.');
}
server.close();
process.exitCode = bad ? 1 : 0;
