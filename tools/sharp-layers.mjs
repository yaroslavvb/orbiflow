#!/usr/bin/env node
// sharp-layers.mjs: finds what rides sharp over a picture that moves, before he does.
//
// His question of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" Twenty-five of his notes since 3 Dec had
// each named one more layer that nobody had asked about: a cusp's dot, the mirrors' lines, the names, the Clocks, the edges at the end of Unfold. The page's own meter cannot find
// one: it reads no pixel, and takes each shutter's word for itself. This reads the picture.
//
// A cell is a view and a motion. The page stands on a clock of the tool's own (lib/stepped-page.mjs), a hand moves the picture evenly by 40 CSS px a frame, and in the middle of that one still is
// taken of the whole pane, every canvas and every label over it, as the screen would show it. Beside it stands the truth: the mean, as light, of sharp pictures (no shutter) at twenty even places
// of each of the last two steps. What goes through an exposure is as soft in the picture as it is in the truth. A layer that rides sharp keeps fine structure that the truth has not, and there the tool
// draws a box: how many px² of it, how far it stands out (steps of lightness), how much that is of what a picture with no shutter has there, and which canvas it is on.
//
//   node tools/sharp-layers.mjs --view 'scroll,zoom:k=442&print=pebbles'     a view in two motions; there are scroll, turn, zoom, place (Alt and a drag) and play (at x16)
//   node tools/sharp-layers.mjs --part 3/24                             a part of the grid (lib/sharp-layers.mjs, gridOf): some thirty cells, about a minute
//   node tools/sharp-layers.mjs --only 'unfold-end|scissors' --list     which cells of it have such a name (without --list they are run)
//     --out <dir>    where cells.json and a picture of every cell with a place go: the moving picture with the boxes, and the truth beside it
//     --html <file>  another build than docs/index.html;   --device <id>  one of his screens (lib/devices.mjs) in place of 1000 by 720;   --jobs 3   cells at a time;   --px 40   how far a frame moves the picture
//
// What is no fault and stays quiet: what is fixed on the screen, which is as sharp in the truth, and an edge along the way that the picture goes. What it does not see: a layer fainter than some eight
// steps of lightness; one that stands inside a sharp thing of its own kind (the box says how much of what would be there is); how a print moves by itself, for that is held still; and his devices.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { contextOf, pick } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { gridOf, partOf, takeView } from './lib/sharp-layers.mjs';
import { listsOf } from './lib/sharp-layers-lists.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), opt = { html: path.join(here, '..', 'docs', 'index.html'), out: '', jobs: 3, views: [], part: '', only: '', list: false, device: '', px: 40 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], key = a.replace(/^--/, '');
  if (a === '--view') opt.views.push(argv[++i]); else if (a === '--list') opt.list = true; else if (a === '--jobs' || a === '--px') opt[key] = Number(argv[++i]); else if (['--html', '--out', '--part', '--only', '--device'].includes(a)) opt[key] = argv[++i];
  else { console.error(`what is ${a}? (the head of this file has the options)`); process.exit(2); }
}
// (a view on the command line: <motion>[,<motion>…]:<address>[|<act>])
let views = opt.views.length ? opt.views.map((v) => { const at = v.indexOf(':'), [hash, act = ''] = v.slice(at + 1).split('|'); return { name: v.slice(at + 1), motions: v.slice(0, at).split(','), hash, act }; }) : gridOf(await listsOf());
if (opt.only) { const one = new RegExp(opt.only); views = views.map((v) => ({ ...v, motions: v.motions.filter((m) => one.test(`${v.name}/${m}`)) })).filter((v) => v.motions.length); }
if (opt.part) views = partOf(views, opt.part);
if (opt.list) { for (const v of views) console.log(`${v.name}/${v.motions.join(',')}   #${v.hash}${v.act ? `   ${v.act}` : ''}`); console.log(`${views.length} views, ${views.reduce((n, v) => n + v.motions.length, 0)} cells`); process.exit(0); }

const context = opt.device ? contextOf(pick(opt.device)[0]) : { viewport: { width: 1000, height: 720 }, deviceScaleFactor: 1, colorScheme: 'dark' };
const site = await servePage(fs.readFileSync(opt.html)), bin = resolveChromeBin();
const browser = await (await loadPlaywright()).chromium.launch({ headless: true, ...(bin ? { executablePath: bin } : {}), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
if (opt.out) fs.mkdirSync(opt.out, { recursive: true });
const n1 = (v) => Math.round(v * 10) / 10, all = [], queue = views.slice(), began = performance.now();
const fileOf = (name) => `${name.replace(/[^\w.=-]+/g, '-').slice(-90).replace(/^\W+/, '')}.png`;
const inside = (r) => r.places.filter((p) => !p.edge);
const say = (r) => { const p = inside(r)[0]; console.log(r.stands ? `    - ${r.name}: ${r.note}` : r.note ? `    ? ${r.name}: ${r.note}` : `${String(p ? r.score : 0).padStart(5)} ${r.name}${p ? `: ${inside(r).length} place${inside(r).length > 1 ? 's' : ''}, the worst ${p.w} by ${p.h} px at ${p.x}, ${p.y} on ${p.by || 'no one layer'}, ${p.strong} strong, ${p.kept < 2 ? `${Math.round(100 * p.kept)} % of it there` : 'where a sharp picture has none'}` : ''}${r.errors.length ? `   ERRORS ${r.errors.join(' | ')}` : ''}`); };

/** One cell read on the job's own thread, and told. */
async function read(view, motion, got, worker) {
  const name = `${view.name}/${motion}`, is = got.note ? { places: [], score: 0 } : await new Promise((r) => { worker.once('message', r); worker.postMessage({ cell: got, picture: !!opt.out }); }), note = got.note || is.note;
  const row = { name, motion, hash: view.hash, ...(view.act ? { act: view.act } : {}), says: got.says || '', ...(note ? { note } : {}), ...(got.stands ? { stands: true } : {}), score: Math.round(is.score || 0), places: (is.places || []).map((p) => ({ ...p, strong: n1(p.strong), kept: Math.round(p.kept * 100) / 100, score: Math.round(p.score) })), errors: [...new Set(got.errors || [])].slice(0, 3), off: Math.round(1000 * (got.off || 0)) / 1000 };
  if (is.picture && row.places.length) { row.picture = fileOf(name); fs.writeFileSync(path.join(opt.out, row.picture), is.picture); }
  all.push(row); say(row);
}
await Promise.all(Array.from({ length: Math.max(1, Math.min(opt.jobs, queue.length)) }, async () => {
  const worker = new Worker(new URL('./lib/sharp-layers-worker.mjs', import.meta.url));
  while (queue.length) {
    const view = queue.shift(), reads = [];
    // (the browser goes on while the thread reads: one cell waits for the one before it)
    await takeView(browser, `${site.origin}/`, view, { context, px: opt.px, each: async (motion, got) => { await reads.at(-1); reads.push(read(view, motion, got, worker)); } }).catch((e) => { for (const motion of view.motions) { const row = { name: `${view.name}/${motion}`, motion, hash: view.hash, note: `could not be opened: ${String(e.message).slice(0, 160)}`, score: 0, places: [], errors: [] }; all.push(row); say(row); } });
    await Promise.all(reads);
  }
  await worker.terminate();
}));
await browser.close(); site.server.close();
all.sort((a, b) => b.score - a.score);
if (opt.out) fs.writeFileSync(path.join(opt.out, 'cells.json'), JSON.stringify(all, null, 1));
const bad = all.filter((r) => inside(r).length), still = all.filter((r) => r.stands), dumb = all.filter((r) => r.note && !r.stands);
console.log(`${all.length} cells in ${((performance.now() - began) / 1000).toFixed(0)} s: something rides sharp in ${bad.length}; no such motion: ${still.length}, could not be read: ${dumb.length}`);
process.exit(bad.length || dumb.length ? 1 : 0);
