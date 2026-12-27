#!/usr/bin/env node
// page-check.mjs — walks through the built page as a visitor would, at his sizes, with a real mouse, real keys and real fingers, and says what is not as it should be.
//
//   node reverse-lab/build.mjs && node reverse-lab/check/page-check.mjs [--only part-of-a-name] [--page file.html]
//
// Stills go to $OUT when it is set. The page is served from this machine and asks for nothing else: a request that is not its own is a fault, and so is any line in the console. It judges by what the page
// does and never by how fast it does it, so a busy machine makes it slower and not redder. The rate of the pictures is told, and not judged.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// (from the repository, or from a folder on another machine that has tools/ and docs/ beside the script)
const root = existsSync('./tools/lib/playwright.mjs') ? process.cwd() : resolve(import.meta.dirname, '../..');
const { loadPlaywright, resolveChromeBin } = await import(join(root, 'tools/lib/playwright.mjs')), { servePage } = await import(join(root, 'tools/lib/serve.mjs'));
const { values } = parseArgs({ options: { only: { type: 'string' }, page: { type: 'string' } }, allowPositionals: true }), OUT = process.env.OUT;
const html = readFileSync(resolve(values.page ?? join(root, 'docs/reverse-flow-lab/index.html')), 'utf8');

const SIZES = {
  laptop: { viewport: { width: 1230, height: 908 }, deviceScaleFactor: 2 },
  frame: { viewport: { width: 1325, height: 1082 }, deviceScaleFactor: 2, bar: 52 },
  ipad: { viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, hasTouch: true },
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  'phone, in a frame': { viewport: { width: 443, height: 721 }, deviceScaleFactor: 2.44, hasTouch: true, isMobile: true, bar: 48 },
};
const { chromium } = await loadPlaywright(), browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const { server, origin } = await servePage(html), faults = []; let count = 0, now = '';
const should = (what, ok, more = '') => { count++; if (!ok) { faults.push(`${now}: ${what}${more ? ` (${more})` : ''}`); console.log(`  NOT: ${what}${more ? ` (${more})` : ''}`); } };
const near = (what, got, want, slack) => should(what, Math.abs(got - want) <= slack, `${got} and not ${want}, give or take ${slack}`);

/** A page of its own, at one of the sizes. `before`: what runs in it before its own script. */
async function visit(size, { hash = '', before = null, arg = null, quiet = true, ready = 2, ...more } = {}) {
  const { bar, ...how } = SIZES[size], ctx = await browser.newContext({ ...how, ...more }), p = await ctx.newPage(), said = [];
  p.on('console', (m) => said.push(`${m.type()}: ${m.text()}`)); p.on('pageerror', (e) => said.push(`error: ${e.message}`)); p.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) said.push(`asks for ${r.url()}`); });
  if (bar) await p.addInitScript((px) => addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--ss-top', `${px}px`); const b = document.body.appendChild(document.createElement('div')); b.style.cssText = `position:fixed;inset:0 0 auto;height:${px}px;z-index:99;background:#fff`; b.dataset.bar = ''; }), bar);
  if (before) await p.addInitScript(before, arg);
  await p.goto(`${origin}/${hash}`);
  const it = {
    p, ctx, said, state: () => p.evaluate(() => JSON.parse(JSON.stringify(lab.state))), at: () => p.evaluate(() => lab.stage.now), view: () => p.evaluate(() => JSON.parse(JSON.stringify(lab.stage.view))),
    until: (f, a, timeout = 45000) => p.waitForFunction(f, a, { timeout }).then(() => true, () => false),
    /** Two pictures later. */
    settle: () => p.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(go))))),
    async still(name) { if (OUT) await p.screenshot({ path: join(OUT, `check-${size.replace(/\W+/g, '-')}-${name}.png`) }); },
    async close() { if (quiet) should('the console is silent, and nothing is asked for', !said.length, said.slice(0, 4).join(' | ').slice(0, 500)); await ctx.close(); },
  };
  if (ready) should('both ways become ready', await it.until((n) => window.lab?.rack && [lab.state.left, lab.state.right].filter((id) => lab.rack.get(id)).length >= n, ready), said.join(' | '));
  return it;
}
/** What the picture shows, as a small table of colours: of the whole stage, or of the part between two parts of its width. */
const look = (p) => p.evaluate(async () => { lab.stage.wake(); await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))); const c = document.querySelector('main canvas'), s = document.createElement('canvas'); s.width = 48; s.height = 36; const x = s.getContext('2d', { willReadFrequently: true }); lab.stage.draw(); x.drawImage(c, 0, 0, 48, 36); return [...x.getImageData(0, 0, 48, 36).data]; });
const apart = (a, b, from = 0, to = 48) => { let sum = 0, n = 0; for (let y = 0; y < 36; y++) for (let x = Math.ceil(from); x < to; x++) for (let c = 0; c < 3; c++) { sum += Math.abs(a[4 * (48 * y + x) + c] - b[4 * (48 * y + x) + c]); n++; } return sum / n; };
const light = (a) => a.reduce((s, v, i) => s + (i % 4 < 3 ? v : 0), 0) / (0.75 * a.length);
const box = (p, at) => p.locator(at).first().boundingBox();

/** What must hold on every screen: nothing runs off the side, nothing lies on another key, a finger finds every key. */
async function layout({ p }, touch) {
  const bad = await p.evaluate((touch) => {
    const out = [], wide = document.documentElement.clientWidth, name = (n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''} “${(n.ariaLabel || n.textContent).trim().slice(0, 30)}”`;
    if (document.documentElement.scrollWidth > wide) out.push(`the page is ${document.documentElement.scrollWidth} px wide in a window of ${wide}`);
    for (const n of document.querySelectorAll('nav *, aside *, .names *')) { if (!n.checkVisibility() || n.closest('svg, .sign')) continue; const r = n.getBoundingClientRect(); if (r.width && (r.left < -0.5 || r.right > wide + 0.5)) out.push(`${name(n)} stands from ${r.left.toFixed(0)} to ${r.right.toFixed(0)}`); }
    const keys = [...document.querySelectorAll('button, a')].filter((n) => n.checkVisibility());
    for (const n of keys) { const r = n.getBoundingClientRect(); if (touch && (r.height < 43.5 || r.width < 40)) out.push(`${name(n)} is ${r.width.toFixed(0)} x ${r.height.toFixed(0)}`); if (n.scrollWidth > n.clientWidth + 1 && !n.matches('.name')) out.push(`the words of ${name(n)} do not fit`); }
    const deck = [...document.querySelectorAll('.deck button')].filter((n) => n.checkVisibility()).map((n) => [n, n.getBoundingClientRect()]);
    for (const [a, r] of deck) for (const [b, s] of deck) if (a !== b && r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5) out.push(`${name(a)} lies on ${name(b)}`);
    const top = document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 0; for (const n of document.querySelectorAll('.name, h1')) if (n.checkVisibility() && scrollY === 0 && n.getBoundingClientRect().top < top) out.push(`${name(n)} is under Spacesheep's bar`);
    return out;
  }, touch);
  should('the layout holds', !bad.length, bad.slice(0, 6).join('; '));
}

const walks = {
  async 'laptop: a first look'() {
    const v = await visit('laptop'), { p } = v;
    should('it plays at full speed, today on the left and traced on the right', await p.evaluate(() => lab.state.playing && lab.state.speed === 1 && lab.state.left === 'today' && lab.state.right === 'traced'));
    should('the ring points at the 4-fold centre', await p.locator('.ring').isVisible());
    const cut = await box(p, '.cut'), centre = await p.evaluate(() => { const r = document.querySelector('.ring').getBoundingClientRect(); return r.left; }); near('the divider goes through it', cut.x + cut.width / 2, centre, 1.5);
    const a = await v.at(); await p.waitForTimeout(300); const b = await v.at(); should('the clock goes', b !== a);
    await layout(v, false); await v.still('first');
    should('the strips become whole', await v.until(() => lab.slices.whole)); await v.still('whole');
    should('the ring goes by itself', await v.until(() => document.querySelector('.ring').hidden, null, 20000));
    const pic = await look(p); should('there is a picture', light(pic) > 15 && light(pic) < 200, `its light is ${light(pic).toFixed(0)}`);
    await v.close();
  },
  async 'laptop: the clock'() {
    const v = await visit('laptop'), { p } = v; await p.click('#play'); should('a press stops it', !(await v.state()).playing);
    const a = await v.at(); await p.waitForTimeout(250); near('and it stands', await v.at(), a, 0);
    await p.click('#next'); near('one frame on', await v.at(), Math.round(a * 60 + 1) / 60, 0.009); await p.keyboard.press(','); near('a frame back by a key', await v.at(), Math.round(a * 60) / 60, 0.009);
    await p.click('#back'); should('it runs backwards', (await v.state()).back); const c = await v.at(); await p.click('#next'); near('and then a frame on is one back', (c - (await v.at()) + 6) % 6, 1 / 60, 0.001);
    await p.click('#play'); const d = await v.at(); await v.until((t) => Math.abs(lab.stage.now - t) > 0.05, d); should('and the clock goes down', ((d - (await v.at()) + 6) % 6) < 3); await p.click('#back');
    for (const [label, speed] of [['Half speed', 0.5], ['A quarter of the speed', 0.25], ['An eighth of the speed', 0.125], ['Full speed', 1]]) {
      await p.click(`[aria-label="${label}"]`);
      const went = await p.evaluate(async () => { const w = () => new Promise((go) => requestAnimationFrame(go)); await w(); const t0 = await w(), a = lab.stage.now; let t = t0, late = 0, was = t0; while (t - t0 < 700) { t = await w(); late += Math.max(0, t - was - 100); was = t; } return ((((lab.stage.now - a) % 6) + 6) % 6) / ((t - t0 - late) / 1000); });
      near(`${label}: seconds of the film in a second`, went, speed, 0.2 * speed); should(`${label} is down`, (await p.getAttribute(`[aria-label="${label}"]`, 'aria-checked')) === 'true');
    }
    await p.keyboard.press(' '); should('the space bar stops it', !(await v.state()).playing); await p.keyboard.press('b'); should('B turns the clock round', (await v.state()).back); await v.close();
  },
  async 'laptop: the inks'() {
    const v = await visit('laptop', { hash: '#at=1.5' }), { p } = v, both = await look(p), [w] = await p.evaluate(() => lab.stage.size), x = (48 * (await p.evaluate(() => lab.stage.split * lab.stage.size[0]))) / w;
    await p.click('[aria-label="Only the forward ink"]'); const fore = await look(p); await p.click('[aria-label="Only the backward ink"]'); const back = await look(p); await v.still('backward');
    for (const [side, from, to] of [['left', 0, x - 1], ['right', x + 1, 48]]) { should(`${side}: the forward ink alone is another picture`, apart(both, fore, from, to) > 3); should(`${side}: and so is the backward ink alone`, apart(fore, back, from, to) > 8); }
    await p.click('text=Both inks'); near('both again are as before', apart(both, await look(p)), 0, 0.5); await v.close();
  },
  async 'laptop: the divider and the names'() {
    const v = await visit('laptop', { hash: '#at=1.5' }), { p } = v, g = await box(p, '.grip'), x = g.x + g.width / 2, y = g.y + g.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 100, y, { steps: 5 }); await p.mouse.move(x + 200, y + 10, { steps: 5 }); await p.mouse.up();
    const h = await box(p, '.grip'); near('the divider goes with the mouse', h.x - g.x, 200, 1.5);
    const [l, r] = [await box(p, '#left-name'), await box(p, '#right-name')], cut = h.x + h.width / 2; should('each name is on its side of it', l.x + l.width < cut && r.x > cut, `${(l.x + l.width).toFixed(0)}, ${cut.toFixed(0)}, ${r.x.toFixed(0)}`);
    await p.focus('.cut'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); near('two arrows bring it back a little', (await box(p, '.grip')).x - h.x, -24, 1.5);
    for (const to of [3, 880]) { const at = await box(p, '.grip'); await p.mouse.move(at.x + 22, at.y + 22); await p.mouse.down(); await p.mouse.move(to, at.y + 22, { steps: 4 }); await p.mouse.up(); await layout(v, false); const all = [await box(p, '#left-name'), await box(p, '#right-name')]; should(`with the divider at ${to} the names do not cover each other`, all[0].x + all[0].width <= all[1].x + 0.5, JSON.stringify(all.map((b) => [b.x, b.width]))); }
    await p.click('#home'); await p.click('#right-name'); should('a name opens its list', await p.locator('.side.right .pick').isVisible()); await v.still('list'); await p.keyboard.press('Escape'); should('Escape closes it', !(await p.locator('.side.right .pick').isVisible()));
    await p.click('#right-name'); await p.mouse.click(200, 700); should('and so does a press elsewhere', !(await p.locator('.side.right .pick').isVisible()));
    const ids = await p.evaluate(() => lab.ways.map((w) => w.id)), was = await look(p);
    for (const id of ids) { await p.click('#right-name'); await p.click(`.side.right [data-way="${id}"]`); should(`${id} becomes ready on the right`, await v.until((id) => lab.state.right === id && !!lab.rack.get(id), id), await p.evaluate(() => document.querySelector('output').textContent)); should(`and ${id} draws a picture`, light(await look(p)) > 10); await v.still(`way-${id}`); }
    await p.click('#right-name'); await p.click('.side.right [data-way="traced"]'); await v.until(() => !!lab.rack.get('traced')); near('back at the start the picture is the same', apart(was, await look(p)), 0, 0.6);
    await p.click('[data-put="left traced"]'); should('the panel puts a way on the left', (await v.state()).left === 'traced'); await p.click('[data-put="left today"]'); should('and another', (await v.state()).left === 'today'); await v.close();
  },
  async 'laptop: slide and zoom'() {
    const v = await visit('laptop', { hash: '#at=1.5' }), { p } = v, under = (x, y) => p.evaluate(([x, y]) => lab.stage.placeAt(x, y), [x, y]);
    const a = await under(600, 300); await p.mouse.move(600, 300); await p.mouse.down(); await p.mouse.move(560, 360, { steps: 6 }); await p.waitForTimeout(150); await p.mouse.move(560, 360); const b = await under(560, 360); near('the sheet goes with the hand', Math.hypot(b[0] - a[0], b[1] - a[1]), 0, 0.01); await p.mouse.up();
    should('the divider stays where it was', (await v.state()).split !== null);
    const c = await v.view(); await p.mouse.move(600, 300); await p.mouse.down(); await p.mouse.move(500, 300, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(400); const d = await v.view(); should('a throw goes on', c.pan[0] - d.pan[0] > 1.1 * (100 / 860), `${((c.pan[0] - d.pan[0]) * 860).toFixed(0)} px`);
    await v.until(() => { const w = window; const x = lab.stage.view.pan[0]; const same = w.was === x; w.was = x; return same; });
    await p.waitForTimeout(300); const e = await under(300, 500); await p.mouse.move(300, 500); for (let i = 0; i < 5; i++) await p.mouse.wheel(0, -100); await p.waitForTimeout(700); const f = await under(300, 500), z = (await v.view()).zoom; should('a wheel zooms', z > 1.2, String(z)); near('about the pointer', Math.hypot(f[0] - e[0], f[1] - e[1]), 0, 0.004); await v.still('zoomed');
    await p.waitForTimeout(400); const line = await box(p, '.line'); should('the line of the strips is still in the picture', line.x > 0 && line.x + line.width < 882 && line.y > 0 && line.y < 900, JSON.stringify(line));
    await p.click('#home'); const home = await v.state(); should('his view comes back, with the divider and the line', home.view === null && home.split === null && home.line === null); should('and there the key is grey', await p.locator('#home').isDisabled()); await v.close();
  },
  async 'laptop: the line and the strips'() {
    const v = await visit('laptop', { hash: '#at=0.5' }), { p } = v; should('the strips become whole', await v.until(() => lab.slices.whole)); await v.still('strips');
    const strip = () => p.evaluate(() => lab.slices.sides.map((s) => { const c = document.createElement('canvas'); c.width = s.paper.width; c.height = s.paper.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(s.paper, 0, 0); return [c.width, c.height, [...x.getImageData(0, 0, c.width, c.height).data].filter((_, i) => i % 41 === 0)]; })), one = await strip(); should('each has a dot of the screen for each dot, and a row for each sixtieth of a second', one.every(([w, h]) => h === 120 && w > 250), JSON.stringify(one.map(([w, h]) => [w, h])));
    const l = await box(p, '.line'); await p.mouse.move(l.x + l.width / 2, l.y + l.height / 2); await p.mouse.down(); await p.mouse.move(l.x + l.width / 2 + 60, l.y - 40, { steps: 8 }); await p.mouse.up(); const m = await box(p, '.line'); near('the line goes with the mouse, across', m.x - l.x, 60, 1.5); near('and up', m.y - l.y, -54, 1.5);
    should('and is drawn anew', await v.until(() => lab.slices.whole)); const two = await strip(); should('as another picture', one.some(([, , d], i) => d.reduce((s, x, k) => s + Math.abs(x - two[i][2][k]), 0) / d.length > 4));
    const s = await box(p, '.strips'); await p.mouse.click(s.x + 80, s.y + s.height * 0.75); near('a press on the strips sets the clock', await v.at(), 1.5, 0.03); await v.settle(); near('and the mark stands there', (await box(p, '.now')).y - s.y, 0.75 * s.height, 3);
    await p.evaluate(() => { lab.stage.seek(3); }); await v.settle(); should('the next two seconds have strips of their own', await v.until(() => lab.slices.whole)); const three = await strip(); should('which are other ones', two.some(([, , d], i) => d.reduce((s, x, k) => s + Math.abs(x - three[i][2][k]), 0) / d.length > 4)); await v.close();
  },
  async 'laptop: the address'() {
    const v = await visit('laptop', { hash: '#left=traced&right=today&speed=0.25&show=backward&run=back&view=0.1_-0.2_2&cut=0.7&at=2.5' }), { p } = v, s = await v.state();
    should('it brings all of it back', s.left === 'traced' && s.right === 'today' && s.speed === 0.25 && s.show === 2 && s.back && s.view.zoom === 2 && s.view.pan[0] === 0.1 && s.split === 0.7 && !s.playing, JSON.stringify(s)); near('and the moment', await v.at(), 2.5, 1e-6);
    await p.click('[aria-label="Half speed"]'); should('it follows what is changed', await v.until(() => /speed=0.5&/.test(location.hash))); await p.evaluate(() => { location.hash = '#left=today&right=traced&speed=1'; }); should('and what is typed there', await v.until(() => lab.state.left === 'today' && lab.state.speed === 1 && lab.state.playing));
    await v.ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await p.click('#play'); await p.click('#copy'); await v.until(() => document.querySelector('.told').textContent !== ''); const url = await p.evaluate(() => navigator.clipboard.readText()); should('a link is copied', url.startsWith(origin) && /left=today&right=traced&speed=1/.test(url) && /at=/.test(url), url);
    await v.close(); const w = await visit('laptop', { hash: url.slice(url.indexOf('#')) }); near('which opens at the same moment', await w.at(), +/at=([\d.]+)/.exec(url)[1], 1e-6); await w.close();
    const x = await visit('laptop', { hash: '#left=nobody&speed=7&view=a_b&cut=9&at=' }); should('nonsense in it does no harm', await x.p.evaluate(() => lab.state.left === 'today' && lab.state.speed === 1 && lab.state.view === null && lab.state.split === null)); await x.close();
  },
  async 'laptop: the window'() {
    const v = await visit('laptop', { hash: '#at=1' }), { p } = v, shape = () => p.evaluate(() => { const c = document.querySelector('main canvas'), r = c.getBoundingClientRect(); return [c.width, c.height, Math.round(r.width), Math.round(r.height)]; }), a = await shape();
    await p.click('#panel'); const b = await shape(); should('the panel makes room', b[2] === 1230, String(b)); await layout(v, false); await v.still('bare'); await p.keyboard.press('p'); should('and comes back', (await shape())[2] === a[2]);
    await p.setViewportSize({ width: 1000, height: 700 }); await v.settle(); const c = await shape(); should('the picture takes the new size', c[3] === 700 && Math.abs(c[0] / c[2] - c[1] / c[3]) < 0.02, String(c)); await layout(v, false); should('and is there', light(await look(p)) > 10); await v.close();
  },
  async 'laptop: when something is missing'() {
    const none = await visit('laptop', { ready: 0, before: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' ? null : g.call(this, kind, ...a); }; } }); await none.until(() => window.lab && document.querySelector('output').textContent); should('no WebGL 2: a sentence says so', /WebGL 2/.test(await none.p.textContent('output'))); should('and the words are there', await none.p.locator('#why').isVisible()); await none.still('no-webgl'); await none.close();
    const flat = await visit('laptop', { ready: 0, before: () => { const g = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (name) { return /color_buffer/.test(name) ? null : g.call(this, name); }; } }); await flat.until(() => window.lab && document.querySelector('output').textContent); should('no tables of fractions: a sentence says so', /fractions/.test(await flat.p.textContent('output'))); await flat.close();
    const still = await visit('laptop', { reducedMotion: 'reduce' }); should('less motion asked for: it starts stopped', !(await still.state()).playing); should('with a picture', light(await look(still.p)) > 10); await still.close();
    const lost = await visit('laptop', { quiet: false }), { p } = lost; await p.evaluate(() => { window.off = document.querySelector('main canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); off.loseContext(); }); should('the card is taken away: a sentence says so', await lost.until(() => /taken the picture away/.test(document.querySelector('output').textContent))); await p.evaluate(() => off.restoreContext());
    should('and it comes back by itself', await lost.until(() => lab.rack?.get(lab.state.left) && lab.rack.get(lab.state.right) && !document.querySelector('output').textContent)); should('with a picture', light(await look(p)) > 10); should('and strips', await lost.until(() => lab.slices.whole)); should('and no error', !lost.said.some((s) => /^error/.test(s)), lost.said.join(' | ').slice(0, 300)); await lost.close();
  },
  async 'frame: under Spacesheep’s bar'() { const v = await visit('frame'); await layout(v, false); await v.until(() => lab.slices.whole); await v.still('first'); await v.close(); },
  async 'ipad: fingers'() {
    const v = await visit('ipad', { hash: '#at=1.5' }), { p } = v, cdp = await v.ctx.newCDPSession(p), touch = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) }); await layout(v, true); await v.still('first');
    const placeAt = (x, y) => p.evaluate(([x, y]) => lab.stage.placeAt(x, y), [x, y]), a = await placeAt(500, 300); await touch('touchStart', [500, 300]); for (let i = 1; i <= 6; i++) await touch('touchMove', [500 + 10 * i, 300 + 5 * i]); await v.settle(); const b = await placeAt(560, 330); await touch('touchEnd'); near('a finger slides the sheet', Math.hypot(a[0] - b[0], a[1] - b[1]), 0, 0.01);
    await p.waitForTimeout(1500); const z = (await v.view()).zoom; await touch('touchStart', [400, 400], [500, 400]); for (let i = 1; i <= 8; i++) await touch('touchMove', [400 - 6 * i, 400], [500 + 6 * i, 400]); await v.settle(); near('two fingers zoom', (await v.view()).zoom / z, 1.96, 0.12); await touch('touchEnd');
    const g = await box(p, '.grip'), x = g.x + 22, y = g.y + 22; await touch('touchStart', [x, y]); for (let i = 1; i <= 5; i++) await touch('touchMove', [x + 20 * i, y]); await touch('touchEnd'); near('a finger drags the divider', (await box(p, '.grip')).x - g.x, 100, 2);
    await p.tap('#home'); await p.tap('#left-name'); should('a tap opens the list', await p.locator('.side.left .pick').isVisible()); const low = await p.evaluate(() => Math.min(...[...document.querySelectorAll('.side.left .pick button')].map((n) => n.getBoundingClientRect().height))); should('whose lines are for a finger', low >= 43.5, String(low)); await v.close();
  },
  async 'phone: all of it'() {
    const v = await visit('phone'), { p } = v; await layout(v, true); await v.still('first'); const deck = await box(p, '.deck'), stage = await box(p, 'main'); should('the keys stand below the picture', deck.y >= stage.y + stage.height - 1); should('and in the first screen', deck.y + deck.height < 852);
    const order = await p.evaluate(() => ['main', '.deck', '#strips', '#ways', '#why'].map((at) => document.querySelector(at).getBoundingClientRect().top)); should('then the strips, the list and the words', order.every((y, i) => !i || y > order[i - 1]), String(order));
    await p.locator('#strips').scrollIntoViewIfNeeded(); await v.until(() => lab.slices.whole); await p.evaluate(() => document.querySelector('#strips').scrollIntoView()); await v.still('strips'); await layout(v, true);
    const s = await box(p, '.strips'); await p.tap('.strips', { position: { x: 60, y: s.height / 4 } }); const t = await v.at(); should('a tap on the strips sets the clock', (((t % 2) + 2) % 2) < 1.7, String(t));
    await p.evaluate(() => document.querySelector('#ways').scrollIntoView()); await v.still('ways'); await p.evaluate(() => document.querySelector('#why').scrollIntoView()); await v.still('why'); await p.evaluate(() => scrollTo(0, 0)); await p.tap('#right-name'); await v.still('list'); await layout(v, true); await v.close();
  },
  async 'phone, in a frame: the first screen'() { const v = await visit('phone, in a frame'); await layout(v, true); await v.still('first'); await v.close(); },
};

const t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s`;
for (const [name, walk] of Object.entries(walks)) {
  if (values.only && !values.only.split(',').some((part) => name.includes(part))) continue;
  now = name; console.log(`${at()}  ${name}`);
  try { await walk(); } catch (e) { faults.push(`${name}: it broke off: ${e.message.split('\n')[0]}`); console.log(`  BROKE OFF: ${e.message.split('\n').slice(0, 3).join(' ').slice(0, 400)}`); }
}
{ // how the pictures come, told and not judged
  if (!values.only) { const v = await visit('laptop', { quiet: false }); await v.until(() => lab.slices.whole && !lab.rack.busy); const r = await v.p.evaluate(async () => { let was = await new Promise(requestAnimationFrame), late = 0, n = 0; const from = was; while (was - from < 4000) { const t = await new Promise(requestAnimationFrame); n++; if (t - was > 25) late++; was = t; } return { n, late, fine: document.querySelector('.fine').textContent }; }); console.log(`${at()}  the pictures of four seconds here: ${r.n}, of which ${r.late} came late${r.fine ? `; ${r.fine}` : ''}`); await v.ctx.close(); }
}
await browser.close(); server.close();
console.log(faults.length ? `\n${faults.length} of ${count} are not as they should be:\n  ${faults.join('\n  ')}` : `\nAll ${count} are as they should be.`); process.exitCode = faults.length ? 1 : 0;
