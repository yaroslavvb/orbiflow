#!/usr/bin/env node
// surface-pictures.mjs: a picture of every drawing of a surface, for docs/surfaces/ (tools/build-surfaces-page.mjs), taken from the page's own stage: cut out, on nothing, in the dark and the light theme's inks.
//
//   node tools/surface-pictures.mjs                       those that docs/surfaces/img/ does not have yet
//   node tools/surface-pictures.mjs --all | --only a,b     all of them, or these
//   node tools/surface-pictures.mjs --out <dir> --part 2/12   into another folder; every twelfth from the third on, for several at once
//
// The page is this tree's own build (docs/index.html, or --page <folder with an index.html>). A picture is SIDE px square: the drawing's own box, with a little room round it, from a stage three times as fine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listed } from '../src/surface-views.js';
import { drawings } from './lib/surfaces-data.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { serveFolder } from './lib/serve.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SIDE = 448, ROOM = 0.035, arg = (name, or) => { const i = process.argv.indexOf(name); return i < 0 ? or : process.argv[i + 1]; };
const out = path.resolve(arg('--out', path.join(ROOT, 'docs', 'surfaces', 'img'))), [part, of] = arg('--part', '0/1').split('/').map(Number), only = arg('--only', '').split(',').filter(Boolean);
const file = (theme, id) => path.join(out, theme, `${id}.webp`);
const want = ['dark', 'light'].flatMap((theme) => listed().map(({ id }) => ({ theme, id }))).filter(({ id }) => !only.length || only.includes(id)).filter((_, i) => i % of === part).filter(({ theme, id }) => only.length || process.argv.includes('--all') || !fs.existsSync(file(theme, id)));
for (const theme of ['dark', 'light']) fs.mkdirSync(path.join(out, theme), { recursive: true });

const srv = await serveFolder(path.resolve(arg('--page', path.join(ROOT, 'docs')))), browser = await (await loadPlaywright()).chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars'] });
const page = await (await browser.newContext({ viewport: { width: 1180, height: 800 }, deviceScaleFactor: 2 })).newPage();
page.on('pageerror', (e) => { console.error('the page:', e.message); process.exitCode = 1; });
const first = new Map(drawings().map((d) => [d.id, d.is[0] ?? d.covers[0]]));
let there = false;
for (const { theme, id } of want) {
  // (the first surface that it is listed under. The donut is the page's own shape and wears a print: plain, it stands in the ink of all the others)
  const { typed } = first.get(id), hash = `#k=${encodeURIComponent(typed)}&tab=surface&dec=0&marks=0&theme=${theme}&sv=${id}${id === 'torus' ? '&coat=plane' : ''}`;
  if (!there) { await page.goto(`${srv.origin}/index.html${hash}`, { waitUntil: 'load' }); there = true; } else await page.evaluate((h) => { location.hash = h; }, hash);
  const stands = await page.waitForFunction(([id, theme]) => { const o = window.orbiflow; if (!o?.surfaceViews || document.documentElement.dataset.theme !== theme) return false; const s = o.surfaceViews.state(), p = o.stage.pose; return s.shown === id && !s.coming && (id === 'torus' || p?.pieces[0].made?.fine) && !o.state().settling; }, [id, theme], { timeout: 30000 }).then(() => true, () => false);
  if (!stands) { console.error(`${id} (${theme}): the page did not show it`); process.exitCode = 1; continue; }
  await page.waitForTimeout(250);
  const got = await page.evaluate(async ([side, room]) => {
    const o = window.orbiflow, c = document.getElementById('c3'), all = document.createElement('canvas'), g = all.getContext('2d', { willReadFrequently: true });
    o.stage.dropLast?.(); o.stage.render(performance.now()); all.width = c.width; all.height = c.height; g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[4 * (y * c.width + x) + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return null;
    // (cut at the pane's edge: it would be a slice)
    const cut = x0 < 2 || y0 < 2 || x1 > c.width - 3 || y1 > c.height - 3, size = (Math.max(x1 - x0, y1 - y0) + 1) * (1 + 2 * room), p = document.createElement('canvas'), h = p.getContext('2d'); p.width = p.height = side; h.imageSmoothingQuality = 'high';
    // (by halves down to twice its size and then to it, so that no line is skipped)
    let from = all, X = (x0 + x1 + 1 - size) / 2, Y = (y0 + y1 + 1 - size) / 2, W = size;
    while (W > 2 * side) { const q = document.createElement('canvas'), n = Math.ceil(W / 2); q.width = q.height = n; const k = q.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(from, X, Y, W, W, 0, 0, n, n); from = q; X = Y = 0; W = n; }
    h.drawImage(from, X, Y, W, W, 0, 0, side, side);
    const blob = await new Promise((r) => p.toBlob(r, 'image/webp', 0.84)), b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return { cut, type: blob.type, bytes: btoa(s), px: Math.round(size) };
  }, [SIDE, ROOM]);
  if (!got || got.type !== 'image/webp') { console.error(`${id} (${theme}): no picture`); process.exitCode = 1; continue; }
  if (got.cut) { console.error(`${id} (${theme}): it reaches the pane's edge`); process.exitCode = 1; }
  fs.writeFileSync(file(theme, id), Buffer.from(got.bytes, 'base64'));
}
console.log(`${want.length} pictures of ${2 * listed().length} (part ${part}/${of})`);
await browser.close(); srv.server.close();
