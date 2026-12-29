#!/usr/bin/env node
// check-surfaces-page.mjs: goes through "Surfaces in Orbiflow" (docs/surfaces/) as a visitor does, at every screen of tools/lib/devices.mjs and on a phone 320 px wide, in both themes; and opens its links in the app of this tree.
//
//   node tools/check-surfaces-page.mjs [--part 0/3]       the page (or a part of the screens, for several at once)
//   node tools/check-surfaces-page.mjs --links [--part 0/8]   every link of it in docs/index.html (or a part): does that model stand there, on that surface, the scissors away?
//   node tools/check-surfaces-page.mjs --url <address>    a page that is served elsewhere
//
// Exit 1 where something is not as it should be. (test/surfaces-page.test.js holds what needs no browser: the lists, the pictures, what the field finds.)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawings } from './lib/surfaces-data.mjs';
import { DEVICES, contextOf } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { serveFolder } from './lib/serve.mjs';
import { parseSignature, sigTextOf } from '../src/signature.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const arg = (name, or) => { const i = process.argv.indexOf(name); return i < 0 ? or : process.argv[i + 1]; }, all = drawings(), faults = [], [k, n] = arg('--part', '0/1').split('/').map(Number), share = (_, i) => i % n === k;
const ok = (good, what, more = '') => { if (!good) faults.push(what); console.log(`${good ? 'ok  ' : 'FAIL'} ${what}${more ? `  (${more})` : ''}`); };
const srv = await serveFolder(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs')), browser = await (await loadPlaywright()).chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });

async function links() {
  const mine = all.flatMap((d) => [...d.is, ...d.covers].map((s) => ({ ...s, id: d.id }))).filter(share), page = await (await browser.newContext(contextOf(DEVICES[0], {}))).newPage(), bad = [];
  for (const [i, { id, typed, href }] of mine.entries()) {
    const hash = href.slice(href.indexOf('#'));
    // (now and then a page that is opened anew, as a visitor's is; else the address alone is changed, which is quicker)
    if (i % 12 === 0) { await page.goto('about:blank'); await page.goto(`${srv.origin}/index.html${hash}`, { waitUntil: 'load' }); } else await page.evaluate((h) => { location.hash = h; }, hash);
    const stands = await page.waitForFunction((id) => { const o = window.orbiflow, s = o?.surfaceViews?.state(); return s?.shown === id && !s.coming && !o.state().settling; }, id, { timeout: 20000 }).then(() => true, () => false), s = await page.evaluate(() => { const { sig, dec } = window.orbiflow.state(); return { sig, dec }; });
    if (!stands || s.dec || sigTextOf(parseSignature(s.sig === '1' ? '' : s.sig)) !== sigTextOf(parseSignature(typed === '1' ? '' : typed))) bad.push(`${href}: ${JSON.stringify(s)}`);
  }
  ok(!bad.length, `each of ${mine.length} links opens its model in the app, on its surface, with the scissors away`, bad.slice(0, 5).join(' | '));
}

async function visit(device, theme) {
  const context = await browser.newContext(device.context ?? contextOf(device, {})), page = await context.newPage(), errors = [], name = `${device.id}, ${theme}`, url = arg('--url', `${srv.origin}/surfaces/index.html`);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('requestfailed', (r) => errors.push(`no answer: ${r.url()}`)); page.on('response', (r) => { if (r.status() > 399) errors.push(`${r.status()}: ${r.url()}`); });
  await page.addInitScript((light) => { try { if (light && !sessionStorage.seen) localStorage.setItem('fn_theme_v1', 'light'); sessionStorage.seen = 1; } catch { /* nothing kept */ } }, theme === 'light');
  await page.goto(url, { waitUntil: 'load' });
  const press = (l) => (device.touch ? l.tap() : l.click()), fits = () => page.evaluate(() => {
    const seen = [...document.querySelectorAll('a,button,input')].filter((e) => e.offsetWidth && getComputedStyle(e).visibility === 'visible');
    return { wide: document.documentElement.scrollWidth - innerWidth, low: seen.filter((e) => e.offsetHeight < 43.5).map((e) => e.textContent.trim().slice(0, 24) || e.id) };
  });
  const first = await page.evaluate(() => [...document.querySelectorAll('.model')].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length), at = await fits();
  ok(first >= (innerCount[device.id] ?? 2), `${name}: models are in the first window`, `${first}`);
  ok(at.wide <= 0 && !at.low.length, `${name}: nothing runs off the side, and every link and key is high enough for a finger`, `${at.wide} px; ${at.low.slice(0, 4)}`);
  // the whole way down: every picture comes, of the right theme
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } });
  await page.waitForFunction(() => [...document.querySelectorAll('.model img')].every((i) => i.complete), null, { timeout: 20000 }).catch(() => null);
  const pictures = await page.evaluate((theme) => { const l = [...document.querySelectorAll('.model img')]; return { n: l.length, blank: l.filter((i) => !i.naturalWidth).length, other: l.filter((i) => !i.currentSrc.includes(`/${theme}/`)).length }; }, theme);
  ok(pictures.n === all.length && !pictures.blank && !pictures.other, `${name}: every model has its picture, made for this theme`, JSON.stringify(pictures));
  // a story, opened and closed from a tile in the middle of the page
  const some = all[Math.floor(all.length / 2)], key = page.locator(`[id="${some.id}"] button.year`);
  await key.scrollIntoViewIfNeeded(); const stood = (await key.boundingBox()).y; await press(key);
  const told = await page.evaluate(() => { const s = document.getElementById('story'); return { seen: !s.hidden && s.offsetHeight > 0, text: s.querySelector('.text').textContent, links: [...s.querySelectorAll('a')].map((a) => a.href) }; }), after = await fits();
  ok(told.seen && told.text === some.text && [...some.is, ...some.covers].every((x) => told.links.includes(new URL(x.href).href)) && some.sources.every((x) => told.links.includes(new URL(x.u).href)) && after.wide <= 0 && !after.low.length, `${name}: ${some.name} tells its story, with its surfaces and its sources`, `${told.links.length} links; ${after.low.slice(0, 3)}`);
  await page.keyboard.press('Escape');
  ok(await page.evaluate((id) => document.getElementById('story').hidden && document.activeElement === document.querySelector(`[id="${id}"] button.year`), some.id), `${name}: Escape closes it and gives the focus back`, `the tile stood at ${Math.round(stood)} px`);
  // the field: a symbol, and a word that nothing has
  await page.fill('#find', 'oo'); const oo = all.filter((d) => [...d.is, ...d.covers].some((s) => s.typed === 'oo')).map((d) => d.id), shown = () => page.evaluate(() => [...document.querySelectorAll('.model')].filter((e) => e.offsetWidth).map((e) => e.id));
  ok(JSON.stringify(await shown()) === JSON.stringify(oo) && (await fits()).wide <= 0, `${name}: “oo” brings the ${oo.length} models of that surface`);
  await page.fill('#find', 'nothing has this'); ok(!(await shown()).length && (await page.locator('.answer').innerText()).length > 10, `${name}: a word that nothing has is told so`);
  await page.fill('#find', ''); ok((await shown()).length === all.length, `${name}: the empty field has them all again`);
  // the theme, changed and kept
  await page.evaluate(() => scrollTo(0, 0)); await press(page.locator('.theme')); const turned = () => page.evaluate(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')), now = await turned(); await page.reload({ waitUntil: 'load' });
  ok(now !== theme && (await turned()) === now, `${name}: the other theme is kept for the next visit`);
  ok(!errors.length, `${name}: no error, and nothing that did not come`, errors.slice(0, 3).join(' | '));
  await context.close();
}
/** How many models are to be whole in the first window. */
const innerCount = { laptop: 40, 'ipad-chrome': 25, 'ipad-safari': 25, 'pixel-10': 8, 'pixel-9': 8 };

if (process.argv.includes('--links')) await links();
else {
  const narrow = { id: '320 px', touch: true, context: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
  for (const device of [...DEVICES, narrow].filter(share)) await Promise.all(['dark', 'light'].map((theme) => visit(device, theme)));
  const bare = k ? null : await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1200, height: 900 } })).newPage(); await bare?.goto(arg('--url', `${srv.origin}/surfaces/index.html`));
  if (bare) ok(await bare.locator('.model a.go').count() === all.length && await bare.locator('.model a.go').first().isVisible(), 'without a script all models are there, each a link');
}
console.log(faults.length ? `${faults.length} not as it should be` : 'all as it should be'); await browser.close(); srv.server.close(); process.exit(faults.length ? 1 : 0);
