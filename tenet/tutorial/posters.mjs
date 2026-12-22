#!/usr/bin/env node
// posters.mjs — makes the pictures of the tutorial: the first picture of each live figure (one for a wide page and one for
// a phone, where jets are drawn with the same pen on a smaller stage), the strips, the two blocks of time and the recipes.
// It drives the real stage in a headless browser, four pages at a time.
//
//   node tenet/tutorial/posters.mjs              all of them, in about half a minute
//   node tenet/tutorial/posters.mjs hero strip   only those whose names begin so
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { fromLink } from '../stage/model.js';
import { FILMS, STRIPS, stripFile } from './films.js';
import { RECIPES } from './recipes.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = fileURLToPath(new URL('./posters/', import.meta.url)), PAGES = 4;

// ---- what there is to make
/** The stage's width on a wide page, and the picture's own width. */
const WIDE = { hero: [792, 1200], block: [546, 960], home: [560, 1040] }, OTHER = [948, 1200];
const WHOLE = [0, 0, 1, 1];
/** A picture: the state and the moment, the stage's size on the page, the part of it that is kept (left, top, wide, high,
 *  as fractions), and the picture's own width and quality. */
const job = (name, state, at, [w, h], cut, px, q = 0.8) =>
  ({ name, state: { home: false, block: false, stirs: [], ...state }, at, w: Math.round(w), h: Math.round(h), cut, px, q });
function jobs() {
  const all = [];
  for (const [id, { state, at, shape }] of Object.entries(FILMS)) {
    const [w, px] = WIDE[id] ?? OTHER;
    all.push(job(id, state(), at, [w, w / shape[0]], WHOLE, px), job(`${id}-s`, state(), at, [412, 412 / shape[1]], WHOLE, 824));
  }
  const { state, trim: [, , side] } = FILMS.block; // as wide as the frame beside it, to which its line belongs
  for (const wrap of ['take', 'loop']) {
    all.push(job(`block-${wrap}`, { ...state(), wrap, block: true, cut: 0 }, 0, [560, 560], [side, 0, 1 - 2 * side, 1], 760, 0.7));
  }
  for (const [id, { at, shape, cut, rows, px }] of Object.entries(STRIPS)) {
    rows.forEach(([, , make], r) => at.forEach((t, c) => all.push(job(stripFile(id, r, c), make(), t, [420, 420 / shape], cut, px))));
  }
  for (const { id, link, at } of RECIPES) all.push(job(`recipe-${id}`, fromLink(link), at, [420, 420], WHOLE, 480));
  // the gas takes a few seconds for each of its pictures: they come first, while the other pages do the rest
  return all.sort((a, b) => (b.state.medium === 'gas') - (a.state.medium === 'gas'));
}

// ---- the page that holds a stage
const PAGE = `<!doctype html>
<link rel="stylesheet" href="stage/stage.css">
<style>
body { margin: 0; background: #000; }
#box { position: absolute; left: 0; top: 0; width: 420px; height: 420px; }
.aim, .stem, .over { display: none; }
</style>
<div id="box"></div>
<script type="module">
import { createStage } from './stage/stage.js';
import { makeWorker } from './stage/make-worker.js';
import { fresh } from './stage/model.js';
import { makeGas } from './gas/gas-gl.js';
const box = document.getElementById('box'), next = () => new Promise(requestAnimationFrame);
const stage = createStage({ state: fresh('relay'), makeWorker, makeGas: (canvas) => makeGas(canvas, { fine: 224 }), edit: false, playing: false }); // the gas at its finest, however busy the chip is
box.append(stage.el);
window.show = async ({ state, at, w, h }) => {
  Object.assign(box.style, { width: w + 'px', height: h + 'px' });
  await next(); await next();
  stage.set({ cut: undefined, ...state }, { keepTime: false });
  await next();
  stage.seek(at);
  // a still is drawn over and over until it has settled: it is ready when the stage has been quiet for five pictures
  let quiet = 0;
  const off = stage.on(() => { quiet = 0; });
  for (const t0 = performance.now(); quiet < 5 && performance.now() - t0 < 25000;) { await next(); quiet = stage.solving ? 0 : quiet + 1; }
  off();
  return { late: quiet < 5, unsettled: state.medium !== 'gas' && !stage.film.settled };
};
window.webp = async (png, px, q) => {
  const from = await createImageBitmap(await (await fetch(png)).blob());
  const to = new OffscreenCanvas(px, Math.round(px * from.height / from.width)), g = to.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, to.width, to.height);
  const bytes = new Uint8Array(await (await to.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
};
</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(({ url }, answer) => {
  const file = path.join(ROOT, path.normalize(new URL(url, 'http://x').pathname)), type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  if (url === '/') answer.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  else if (file.startsWith(ROOT) && fs.existsSync(file)) answer.writeHead(200, { 'content-type': type }).end(fs.readFileSync(file));
  else answer.writeHead(404).end();
});

/** Make one picture on a page and write it. Gives its size in bytes. */
async function take(page, one) {
  const { name, w, h, cut: [x, y, wide, high], px, q } = one, { late, unsettled } = await page.evaluate((j) => window.show(j), one);
  if (late || unsettled) console.error(`${name}: ${late ? 'not drawn in time' : 'the film did not settle'}`);
  const png = await page.screenshot({ clip: { x: x * w, y: y * h, width: wide * w, height: high * h } });
  const webp = await page.evaluate(([a, b, c]) => window.webp(a, b, c), [`data:image/png;base64,${png.toString('base64')}`, px, q]);
  fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
  return Buffer.byteLength(webp, 'base64');
}

async function main(wanted) {
  const t0 = Date.now(), all = jobs(), list = all.filter(({ name }) => !wanted.length || wanted.some((w) => name.startsWith(w))), sizes = [];
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (!all.some(({ name }) => f === `${name}.webp`)) fs.rmSync(path.join(OUT, f)); // of a figure that is gone
  await new Promise((up) => { server.listen(0, '127.0.0.1', up); });
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
  await Promise.all(Array.from({ length: Math.min(PAGES, list.length) }, async () => {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 })).newPage();
    page.on('pageerror', (e) => console.error(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { timeout: 20000 });
    await page.waitForFunction(() => window.webp, null, { timeout: 20000 });
    for (let one; (one = list.shift());) sizes.push([one.name, await take(page, one)]);
  }));
  await browser.close(); server.close();
  const kb = (n) => `${(n / 1024).toFixed(0)} kB`, largest = sizes.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, b]) => `${n} ${kb(b)}`).join(', ');
  const there = fs.readdirSync(OUT), sum = there.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
  console.log(`${sizes.length} pictures in ${((Date.now() - t0) / 1000).toFixed(0)} s, the largest ${largest}; the folder holds ${there.length}, ${kb(sum)}`);
}
await main(process.argv.slice(2));
