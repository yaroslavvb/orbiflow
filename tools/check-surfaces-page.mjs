#!/usr/bin/env node
// check-surfaces-page.mjs: goes through "Surfaces in Orbiflow" (docs/surfaces/) as a visitor does, at every screen of tools/lib/devices.mjs and on a phone 320 px wide, in both themes; and opens its links in the app of this tree.
//
//   node tools/check-surfaces-page.mjs [--part 0/3]       the page (or a part of the screens, for several at once)
//   node tools/check-surfaces-page.mjs --links [--part 0/8]   every link of it in docs/index.html (or a part): does that model stand there, on that surface, the scissors away?
//   node tools/check-surfaces-page.mjs --url <address>    a page that is served elsewhere (of the live one a part, 0/10 say: it asks for 414 pictures a screen, and GitHub refuses a network that asks for some thousand in a minute)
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
  // (a press where the thing is: Playwright's own first scrolls the page)
  const press = async (l) => { const r = await l.boundingBox(); await (device.touch ? page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2) : page.mouse.click(r.x + r.width / 2, r.y + r.height / 2)); }, at0 = () => page.evaluate(() => Math.round(scrollY));
  const type = (words) => page.fill('#find', words), fits = () => page.evaluate(() => {
    const seen = [...document.querySelectorAll('a,button,input')].filter((e) => e.offsetWidth && getComputedStyle(e).visibility === 'visible');
    return { wide: document.documentElement.scrollWidth - innerWidth, low: seen.filter((e) => e.offsetHeight < 43.5).map((e) => e.textContent.trim().slice(0, 24) || e.id) };
  });
  const first = await page.evaluate(() => [...document.querySelectorAll('.model')].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length), at = await fits();
  ok(first >= (innerCount[device.id] ?? 2), `${name}: models are in the first window`, `${first}`);
  ok(at.wide <= 0 && !at.low.length, `${name}: nothing runs off the side, and every link and key is high enough for a finger`, `${at.wide} px; ${at.low.slice(0, 4)}`);
  // the whole way down: every picture comes, of the right theme
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); } });
  await page.waitForFunction(() => [...document.querySelectorAll('.model img')].every((i) => i.complete), null, { timeout: 20000 }).catch(() => null);
  const pictures = await page.evaluate((theme) => { const l = [...document.querySelectorAll('.model img')]; return { n: l.length, blank: l.filter((i) => !i.naturalWidth).length, other: l.filter((i) => !i.currentSrc.includes(`/${theme}/`)).length }; }, theme);
  ok(pictures.n === all.length && !pictures.blank && !pictures.other, `${name}: every model has its picture, made for this theme`, JSON.stringify(pictures));
  // (seen at some sizes until 29 Dec 2026: the row of symbols of the next model lay over an arrow)
  const covered = await page.evaluate(async () => {
    const bad = [];
    for (const tile of document.querySelectorAll('.model')) {
      const y = tile.getBoundingClientRect().top; if (y < 60 || y > innerHeight - 260) { scrollBy(0, y - 80); await new Promise(requestAnimationFrame); }
      for (const key of tile.querySelectorAll('a,button:not([hidden])')) { const r = key.getBoundingClientRect(); if (r.right > innerWidth + 1 || !key.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) bad.push(`${tile.id}: ${key.textContent || 'arrow'}`); }
      const name = document.createRange(); name.selectNodeContents(tile.querySelector('.go span')); const line = [...name.getClientRects()].at(-1);
      if (!tile.querySelector('.go').contains(document.elementFromPoint(line.right - 2, line.bottom - 2))) bad.push(`${tile.id}: the end of its name`);
    }
    return bad;
  });
  ok(!covered.length, `${name}: every picture, symbol and arrow answers in its middle, and every name to its end`, covered.slice(0, 5).join('; '));
  // a story, opened and closed from a tile in the middle of the page
  const some = all[Math.floor(all.length / 2)], key = page.locator(`[id="${some.id}"] .tell`);
  await key.scrollIntoViewIfNeeded(); const stood = (await key.boundingBox()).y; await press(key);
  const told = await page.evaluate(() => { const s = document.getElementById('story'); return { seen: !s.hidden && s.offsetHeight > 0, text: s.querySelector('.text').textContent, links: [...s.querySelectorAll('a')].map((a) => a.href) }; }), after = await fits();
  ok(told.seen && told.text.endsWith(some.text) && [...some.is, ...some.covers].every((x) => told.links.includes(new URL(x.href).href)) && some.sources.every((x) => told.links.includes(new URL(x.u).href)) && after.wide <= 0 && !after.low.length, `${name}: ${some.name} tells its story, with its surfaces and its sources`, `${told.links.length} links; ${after.low.slice(0, 3)}`);
  await page.keyboard.press('Escape');
  ok(await page.evaluate((id) => document.getElementById('story').hidden && document.activeElement === document.querySelector(`[id="${id}"] .tell`), some.id), `${name}: Escape closes it and gives the focus back`, `the tile stood at ${Math.round(stood)} px`);
  // the window turned while a story is read, and turned back: it is still in sight
  const size = page.viewportSize(), reads = () => page.evaluate(() => { const r = document.getElementById('story').getBoundingClientRect(); return r.top < innerHeight - 40 && r.bottom > 60; }), turn = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(250); return reads(); };
  const kept = []; for (const i of [20, 75, 130, 185]) {
    const other = page.locator('.model .tell').nth(i); await other.scrollIntoViewIfNeeded(); await press(other);
    kept.push(await reads() && await turn(size.height, size.width) && await turn(size.width, size.height)); await page.keyboard.press('Escape');
  }
  // (and turned right after a story was closed, with no scroll between: an error is told at the end)
  await press(key); await page.keyboard.press('Escape'); await turn(size.height, size.width); await turn(size.width, size.height);
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(100); await turn(size.height, size.width); const head = await at0(); await turn(size.width, size.height); kept.push(head === 0 && (await at0()) === 0);
  ok(kept.every(Boolean), `${name}: a story stays in sight when the window is turned, and the head of the page too`, kept.join());
  // (and the wall: of the models that were seen some are seen in the turned window; turned back, the first stands where it stood)
  const wall = []; for (const part of [0.2, 0.45, 0.7, 0.95]) {
    await page.evaluate((part) => scrollTo(0, part * (document.documentElement.scrollHeight - innerHeight)), part); await page.waitForTimeout(80);
    const see = () => page.evaluate(() => [...document.querySelectorAll('.model')].map((e) => [e.id, Math.round(e.getBoundingClientRect().top), e.getBoundingClientRect().bottom]).filter(([, top, end]) => end > 80 && top < innerHeight - 20)), seen = await see();
    await turn(size.height, size.width); const turned = (await see()).map(([id]) => id); await turn(size.width, size.height); const again = new Map(await see());
    if (!seen.some(([id]) => turned.includes(id)) || Math.abs((again.get(seen[0][0]) ?? 1e4) - seen[0][1]) > 2) wall.push(`${seen[0][0]}: ${turned[0]}, ${again.get(seen[0][0])} for ${seen[0][1]} px`);
  }
  ok(!wall.length, `${name}: a turned window shows the same part of the wall, and turned back the same place`, wall.join('; ')); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(60);
  // a story opened in a search, then another from the whole wall: it stands right under its own tile, with no hole in the row above it
  const astray = await page.evaluate((ids) => {
    const find = document.getElementById('find'), type = (v) => { find.value = v; find.dispatchEvent(new Event('input', { bubbles: true })); }, open = (id) => document.getElementById(id).querySelector('.tell').click(), band = document.getElementById('story'), wall = band.parentElement, box = (e) => e.getBoundingClientRect();
    return ids.filter((id) => {
      type('klein'); open('bottle'); type(''); open(id); const tile = document.getElementById(id), all = [...wall.children].filter((e) => e !== band && e.offsetWidth), row = all.filter((e) => Math.abs(box(e).top - box(tile).top) < 1);
      return Math.abs(box(band).top - box(tile).bottom) > 1 || (!row.includes(all.at(-1)) && box(wall).right - Math.max(...row.map((e) => box(e).right)) > 24);
    });
  }, all.filter((_, i) => i % 7 === 3).map((d) => d.id));
  ok(!astray.length, `${name}: each story opens right under its own model, after a search too`, astray.join()); await page.keyboard.press('Escape');
  // the bar lights the part that is asked for; the field moves nothing when it is pressed, and its cross brings the reader back
  const unlit = await page.evaluate(() => { const menu = document.getElementById('parts'), closed = getComputedStyle(menu).display === 'none'; return [...menu.querySelectorAll('a')].filter((a) => { if (closed) menu.showPopover(); a.focus(); a.click(); const y = document.querySelector(a.hash).getBoundingClientRect().top, foot = scrollY + innerHeight > document.documentElement.scrollHeight - 2; return a.ariaCurrent !== 'true' || !(foot || scrollY === 0 || (y > 40 && y < 130)); }).map((a) => `${a.hash} at ${Math.round(document.querySelector(a.hash).getBoundingClientRect().top)}`); });
  // (with a story open far above, which the search closes; and once more without)
  const moved = []; for (const story of [true, false]) {
    if (story) await page.evaluate(() => document.querySelector('.model .tell').click()); await page.evaluate(() => scrollTo(0, innerHeight * 3)); await page.waitForTimeout(60);
    const id = await page.evaluate(() => [...document.querySelectorAll('.model')].find((e) => e.getBoundingClientRect().top > 50).id), top = () => page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top, id), far = await top();
    await press(page.locator('#find')); moved.push(Math.round(await top() - far)); await type('klein'); await press(page.locator('.clear')); moved.push(Math.round(await top() - far));
    await page.evaluate(() => scrollTo(0, innerHeight * 2)); await page.waitForTimeout(60); const next = await top(); await type('"'); await type(''); await page.keyboard.press('Shift+Tab'); moved.push(Math.round(await top() - next));
  }
  ok(!unlit.length && moved.every((d) => Math.abs(d) < 2), `${name}: a jump lights its part, and a search leaves the reader where he was`, `${unlit.join()} ${moved.join()}`);
  // a press beside the open menu closes it, and goes no further
  if (await page.locator('.parts-key').isVisible()) {
    await press(page.locator('.parts-key')); await page.waitForTimeout(100);
    const spot = await page.evaluate(() => { const p = document.getElementById('parts').getBoundingClientRect(); for (const a of document.querySelectorAll('.model .go img')) { const r = a.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (y > 80 && y < innerHeight - 20 && (x > p.right + 5 || y > p.bottom + 5)) return [x, y]; } return null; });
    const was = page.url(); if (spot) await (device.touch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot)); await page.waitForTimeout(500);
    ok(spot && page.url() === was && !(await page.locator('#parts:popover-open').count()), `${name}: a press beside the open menu closes it, and opens no model`, page.url().slice(0, 80));
  }
  // the field: a symbol, and a word that nothing has
  await type('oo'); const oo = all.filter((d) => [...d.is, ...d.covers].some((s) => s.typed === 'oo')).map((d) => d.id), shown = () => page.evaluate(() => [...document.querySelectorAll('.model')].filter((e) => e.offsetWidth).map((e) => e.id));
  const lead = await page.evaluate(() => [...document.querySelectorAll('.model .go')].filter((a) => a.offsetWidth).map((a) => new URLSearchParams(new URL(a.href).hash.slice(1)).get('k')));
  ok(JSON.stringify(await shown()) === JSON.stringify(oo) && lead.every((x) => x === 'oo') && (await fits()).wide <= 0, `${name}: “oo” brings the ${oo.length} models with that symbol, and their pictures open them on it`, lead.join());
  // (Escape: first the story that was opened in the search, then the search)
  await page.evaluate(() => [...document.querySelectorAll('.model .tell')].find((e) => e.offsetWidth).click()); await page.focus('#find'); const steps = []; for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); steps.push(await page.evaluate(() => [document.getElementById('find').value, document.getElementById('story').hidden, [...document.querySelectorAll('.model')].filter((e) => e.offsetWidth).length].join(' '))); }
  ok(steps.join('|') === `oo true ${oo.length}| true ${all.length}`, `${name}: Escape closes the story and keeps the search, and once more empties field and wall together`, steps.join('|'));
  await type('nothing has this'); ok(!(await shown()).length && (await page.locator('.answer').innerText()).length > 10, `${name}: a word that nothing has is told so`);
  await type(''); ok((await shown()).length === all.length, `${name}: the empty field has them all again`);
  // the address of a part, as when its name in the bar is opened in another tab
  { const other = await context.newPage(); await other.goto(`${url}#infinity`, { waitUntil: 'load' }); await other.waitForTimeout(200); const [y, lit] = await other.evaluate(() => [Math.round(document.getElementById('infinity').getBoundingClientRect().top), document.querySelector('#parts [aria-current]')?.hash]); await other.close();
    ok(y > 40 && y < 130 && lit === '#infinity', `${name}: the address of a part opens at it`, `${y} px, ${lit}`); }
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
