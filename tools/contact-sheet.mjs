#!/usr/bin/env node
// contact-sheet.mjs — a still of every print at each of his screens, in the dark and the light theme, on one page.
//
// Why (docs/reports/why-you-find-problems-first, sections 2, 4 and 6): no browser check ran at his laptop's, his
// iPad's or his main phone's size, and the page's picture detectors fired near his complaints about as often as at
// any other moment, so the cross-device look at the picture was his alone. This makes that look one command: run
// it before a visual change ships and open the sheet (an agent can read the stills too).
//
//   node tools/contact-sheet.mjs                       the local build, each device's own window, both themes
//   node tools/contact-sheet.mjs --live                the live page on GitHub Pages
//   node tools/contact-sheet.mjs --url <page url>      any copy
//   node tools/contact-sheet.mjs --devices all         with Spacesheep's frame sizes (ids: tools/lib/devices.mjs)
//   node tools/contact-sheet.mjs --devices pixel-10,ipad-chrome --theme dark
//   node tools/contact-sheet.mjs --view 'k=23i&chart=uhp&print=drops' --view 'k=532&print=clocks&tab=surface'
//   node tools/contact-sheet.mjs --out <dir>           default tmp/contact-sheet (git ignores tmp/)
//   node tools/contact-sheet.mjs --settle 5000         how long a view is left before its still (default 2500 ms)
//   node tools/contact-sheet.mjs --engine webkit       the same stills by this Mac's own WebKit (his iPad's engine), at
//                                                      the iPad's sizes; default out tmp/contact-sheet-webkit
//
// Without --view the views are the page's own list of prints on its first surface, and that surface's 3D tab: a
// print added to the page is in the sheet the same day. Each still is also judged for the one thing a machine can
// say of a layout: nothing runs off the side of the screen, and the page logged no error. Exit 1 if one does.
//
// What it is not: his devices. The stills are made on this machine at the device's size and ratio, in Chromium, or with
// --engine webkit in the engine his iPad draws with (tools/lib/webkit.mjs), where a shader or a rule of style that
// WebKit refuses shows. A phone's GPU is its own, and so is an iPad's. A fault of the picture is still judged by eye.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { viewsOf, fileOf, sheetHtml } from './lib/contact-sheet.mjs';
import { openWebKit, whyNoWebKit } from './lib/webkit.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '..', 'docs');
const LIVE = 'https://yaroslavvb.github.io/orbiflow/';
const opt = { url: '', out: '', devices: '', theme: 'both', views: [], settle: 2500, engine: 'chromium' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--live') opt.url = LIVE;
  else if (a === '--url') opt.url = argv[++i] || '';
  else if (a === '--out') opt.out = path.resolve(argv[++i] || '');
  else if (a === '--devices') opt.devices = argv[++i] || '';
  else if (a === '--theme') opt.theme = argv[++i] || '';
  else if (a === '--view') opt.views.push(String(argv[++i] || '').replace(/^#/, ''));
  else if (a === '--settle') opt.settle = Math.max(0, Number(argv[++i]) || 0);
  else if (a === '--engine') opt.engine = argv[++i] || '';
  else { console.error(`unknown argument ${a}\nusage: node tools/contact-sheet.mjs [--live | --url URL] [--devices SPEC] [--theme both|dark|light] [--view HASH]... [--settle MS] [--engine chromium|webkit] [--out DIR]`); process.exit(2); }
}
const themes = opt.theme === 'both' ? ['dark', 'light'] : [opt.theme];
if (!themes.every((t) => t === 'dark' || t === 'light')) { console.error('--theme is both, dark or light'); process.exit(2); }
if (opt.engine !== 'chromium' && opt.engine !== 'webkit') { console.error('--engine is chromium or webkit'); process.exit(2); }
const webkit = opt.engine === 'webkit';
if (webkit && whyNoWebKit()) { console.error(`no WebKit here: ${whyNoWebKit()}`); process.exit(2); }
opt.out = opt.out || path.join(here, '..', 'tmp', webkit ? 'contact-sheet-webkit' : 'contact-sheet');
let devices;
try { devices = pick(opt.devices || (webkit ? 'ipad-chrome' : 'pages')); } catch (e) { console.error(e.message); process.exit(2); }

function startServer() {
  const indexHtml = fs.readFileSync(path.join(docs, 'index.html'));
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(indexHtml); });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/index.html` })));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The page at one address, come to rest: what it shows, and whether anything runs off the side. */
async function look(page, url) {
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.orbiflow && typeof window.orbiflow.state === 'function', null, { timeout: 30000 });
  const until = Date.now() + 8000;
  while (Date.now() < until) { if (!(await page.evaluate(() => { const s = window.orbiflow.state(); return s.moving || s.settling; }))) break; await sleep(250); }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await sleep(opt.settle);                               // (a fluid print has nothing to show in its first second)
  return page.evaluate(() => {
    const s = window.orbiflow.state(), de = document.documentElement;
    return {
      sig: s.sig, print: s.print, chart: s.chart, prints: s.prints, listed: s.listed, main: s.main, dark: s.dark, address: s.address,
      build: String(window.__ORBIFLOW_BUILD__ || ''), over: Math.max(0, de.scrollWidth - window.innerWidth), vw: window.innerWidth, vh: window.innerHeight,
    };
  });
}

let server = null, base = opt.url;
if (!base) {
  if (!fs.existsSync(path.join(docs, 'index.html'))) { console.error('no local build: run npm run build, or pass --live or --url'); process.exit(2); }
  const srv = await startServer(); server = srv.server; base = srv.url;
}
const browser = webkit ? null : await (await loadPlaywright()).chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
/** A page at a device's size, with what it has logged as errors since it was last asked, and the way to put it away. */
async function pageAt(device, theme) {
  if (webkit) { const page = await openWebKit({ device, hosts: [new URL(base).hostname] }); return { page, errors: () => page.said(), shut: () => page.close() }; }
  const context = await browser.newContext(contextOf(device, { colorScheme: theme })), page = await context.newPage(), got = [];
  page.on('pageerror', (e) => got.push(String((e && e.message) || e)));
  return { page, errors: async () => got.splice(0), shut: () => context.close() };
}
fs.mkdirSync(opt.out, { recursive: true });
const cells = [];
let views = opt.views.length ? opt.views.map((hash) => ({ hash, label: hash })) : null, build = '', bad = 0;
try {
  for (const device of devices) {
    for (const theme of themes) {
      const { page, errors, shut } = await pageAt(device, theme);
      if (!views) {                                        // the page's own list, asked once
        const first = await look(page, base);
        views = viewsOf(first);
      }
      let fails = 0;
      for (const view of views) {
        const cell = { device: device.id, theme, view: view.label, file: fileOf(device.id, theme, view.label), notes: [], ok: true };
        let said = [];
        await errors();
        try {
          const st = await look(page, `${base}#${view.hash}${theme === 'light' ? '&theme=light' : ''}`);
          build = build || st.build;
          if (view.print && st.print !== view.print) cell.notes.push(`shows ${st.print}: ${view.print} is not offered here`);
          if (st.dark !== (theme === 'dark')) cell.notes.push(`the page stayed ${st.dark ? 'dark' : 'light'}`);
          if (st.vw !== device.viewport.width || st.vh !== device.viewport.height) cell.notes.push(`the window was ${st.vw}×${st.vh}`);
          if (st.over > 1) { cell.ok = false; cell.notes.push(`runs ${Math.round(st.over)} px off the side`); }
          fs.mkdirSync(path.dirname(path.join(opt.out, cell.file)), { recursive: true });
          await page.screenshot({ path: path.join(opt.out, cell.file), type: 'jpeg', quality: 80, scale: 'css' });
          said = await errors();
        } catch (e) {
          cell.ok = false; cell.file = ''; cell.notes.push(`no still: ${String((e && e.message) || e).split('\n')[0].slice(0, 120)}`);
        }
        if (said.length) { cell.ok = false; cell.notes.push(`the page logged: ${said[0].slice(0, 160)}`); }
        if (!cell.ok) { fails += 1; bad += 1; }
        cells.push(cell);
      }
      await shut();
      console.log(`${fails ? 'FAIL' : 'ok  '} ${device.id}, ${theme}: ${views.length} stills${fails ? `, ${fails} with a fault: ${cells.filter((c) => c.device === device.id && c.theme === theme && !c.ok).map((c) => `${c.view} (${c.notes.join('; ')})`).join(' | ')}` : ''}`);
    }
  }
} finally {
  if (browser) await browser.close();
  if (server) server.close();
}
fs.writeFileSync(path.join(opt.out, 'index.html'), sheetHtml({ cells, devices, themes, views: views || [], build, source: `${opt.url || 'the local build'}${webkit ? ', by WebKit' : ''}`, at: new Date() }));
fs.writeFileSync(path.join(opt.out, 'cells.json'), JSON.stringify({ build, source: opt.url || 'local', cells }, null, 1));
console.log(`${cells.length} stills of build ${build || '?'} in ${opt.out} (open index.html)${bad ? `; ${bad} with a fault` : ''}`);
process.exit(bad ? 1 : 0);
