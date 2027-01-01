// try.mjs — the tutorial, tried as a reader would: node tenet/tutorial/try.mjs [laptop pixel-10 390x844 …] [--stills <folder>] [--page <file>]
//
// It opens the page in a headless browser at his screens (tools/lib/devices.mjs), goes from figure to figure, plays, pauses and drags each
// film, presses its jets and every one of its choices, and reads where its link leads. Then a page whose films are slow to come, the page in
// the frame of another site, with no motion wanted, and in a browser that cannot draw. --page docs/tenet/index.html tries the page that was built.
import fs from 'node:fs';
import path from 'node:path';
import { DEVICES, contextOf } from '../../tools/lib/devices.mjs';
import { REPO_ROOT, loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { serveFolder, servePage } from '../../tools/lib/serve.mjs';
import { CHOICES, filmKey, fromLink, real, toLink, why } from '../stage/model.js';
import { BALLS } from './balls.js';
import { FILMS, STRIPS } from './films.js';
import { solveParticles } from './particles.js';
import { RECIPES } from './recipes.js';

const args = process.argv.slice(2), take = (flag) => { const i = args.indexOf(flag); return i < 0 ? '' : args.splice(i, 2)[1]; };
const stills = take('--stills'), built = take('--page'), t0 = Date.now(), failed = [];
let said = 0;
const deviceOf = (id) => DEVICES.find((d) => d.id === id) ?? (([width, height]) => ({ id, viewport: { width, height }, dpr: 2, touch: true }))(id.split('x').map(Number));
const WALKS = (args.length ? args : ['laptop', 'ipad-chrome', 'pixel-10']).map(deviceOf);

function inPage() {
  const $ = (id, x) => document.querySelector(`[data-fig="${id}"] ${x}`), rect = (e) => { const { left: x, top: y, width: w, height: h } = e.getBoundingClientRect(); return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }; };
  window.Try = {
    go(id) { $(id, '.fig-frame').scrollIntoView({ block: 'center', behavior: 'instant' }); },
    here: (id) => !!$(id, '.stage.here'),
    /** What a figure says of itself: the moment, whether it plays, where its link leads, and its words. */
    say: (id) => ({ time: parseFloat($(id, '.decktime').textContent), plays: !!$(id, '.deckkey.on'), link: $(id, '.fig-open').getAttribute('href').split('#')[1], word: $(id, '.unsettled')?.textContent ?? '', jets: $(id, '.stage:not(.still)')?.querySelectorAll('.jet').length }),
    /** Where a jet stands on the screen, on the stage or on the still picture's own. */
    jet(id, i) { const e = $(id, '.stage:not(.still)')?.querySelectorAll('.jet .way')[i]; return e && rect(e); },
    frame: (id) => rect($(id, '.fig-frame')), bar: (id) => rect($(id, '.deckbar')), block: () => rect(document.querySelector('.fig-block')), words: () => rect(document.querySelector('[data-fig="block"] figcaption')),
    row: (id) => JSON.stringify(['.deckbar', '.fig-open'].map((x) => rect($(id, x)))), chart: () => rect(document.querySelector('.grains-chart')),
    time: (id) => parseFloat($(id, '.decktime').textContent), round: (id) => getComputedStyle($(id, '.deckbar')).outlineStyle,
    /** Press a choice, wherever on the page it stands. */
    choose(id, name) { [...document.querySelectorAll(`[data-fig="${id}"] .fig-under .chip`)].find((b) => b.textContent.replace(/\uFE0E/g, '') === name).click(); },
    chip(id, name) { const e = [...document.querySelectorAll(`[data-fig="${id}"] .fig-under .chip`)].find((b) => b.textContent === name && b.getClientRects().length); return e && { ...rect(e), on: e.getAttribute('aria-pressed') === 'true' }; },
    /** Every fault of the layout. */
    faults(finger) {
      const out = new Set(), W = document.documentElement.clientWidth, say = (good, text) => good || out.add(text), seen = (e) => e.getClientRects().length > 0 && !e.closest('.aside, [inert]');
      say(document.documentElement.scrollWidth <= W, `the page is ${document.documentElement.scrollWidth} wide in ${W}`);
      for (const e of document.querySelectorAll('main *')) if (seen(e) && !e.closest('svg, .stage, pre, .law, .fig-lens, .scroll')) { const b = rect(e); say(b.x > -0.6 && b.x + b.w < W + 0.6, `${e.tagName} ${e.className} runs off the side`); }
      for (const e of document.querySelectorAll('.scroll')) say(W > 640 || e.scrollWidth <= e.clientWidth + 21, `a table is ${e.scrollWidth} wide in ${e.clientWidth}`);
      if (finger) for (const e of document.querySelectorAll('main button, .fig-open, .button, .deckbar, .menu a, .ref')) if (seen(e)) say(e.getClientRects()[0].height > 38, `${e.textContent.trim() || e.getAttribute('aria-label')}: ${Math.round(e.getClientRects()[0].height)} high, too small for a finger`);
      for (const e of document.images) say(!e.complete || e.naturalWidth > 0, `${e.getAttribute('src')} is not there`);
      for (const e of document.querySelectorAll('.strip img, .recipe img')) { const b = rect(e); say(!e.naturalWidth || Math.abs(e.naturalWidth / e.naturalHeight / (b.w / b.h) - 1) < 0.03, `${e.getAttribute('src')} is stretched`); }
      return [...out];
    },
  };
}
function drawSmall() { // where nobody looks at the pictures
  for (const side of ['width', 'height']) {
    const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...own, set(v) { own.set.call(this, this.className === 'ink' ? Math.ceil(v / 4) : v); } });
  }
}

async function openAt(browser, device, url, { more = {}, before = null } = {}) {
  const context = await browser.newContext({ ...contextOf(device, { colorScheme: 'light' }), deviceScaleFactor: stills ? device.dpr : 1, hasTouch: device.touch, isMobile: device.touch, ...more }), page = await context.newPage();
  const ok = (what, good, detail = '') => { said++; if (!good) failed.push(`${device.id}: ${what}${detail === '' ? '' : ` (${JSON.stringify(detail)})`}`); return good; };
  page.setDefaultTimeout(30000); page.on('pageerror', (e) => ok('no error', false, e.message)); page.on('console', (m) => { if (m.type() === 'error') ok('no error', false, m.text()); });
  await page.addInitScript(inPage); if (!stills) await page.addInitScript(drawSmall); if (before) await page.addInitScript(before);
  await page.goto(url);
  const ask = (f, arg) => page.evaluate(f, arg), press = async ({ cx, cy }) => { if (device.touch) await page.touchscreen.tap(cx, cy); else await page.mouse.click(cx, cy); await page.waitForTimeout(40); };
  const me = { page, context, ok, ask, press, say: (id) => ask((i) => Try.say(i), id), jet: (id, i) => ask(([a, b]) => Try.jet(a, b), [id, i]), wait: (f, arg) => page.waitForFunction(f, arg, { polling: 30 }),
    /** Go to a figure, and wait until its own film is on it. */
    visit: async (id) => { await ask((i) => Try.go(i), id); await page.waitForFunction((i) => Try.here(i), id, { polling: 30 }); },
    /** A hand that comes to a key sooner than this after the film has started or stopped by itself means the key as it was. */
    late: () => page.waitForTimeout(320),
    /** Whether its time runs: a machine without a graphics chip may take a quarter of a minute for the first picture. */
    runs: async (id, patience = 40000) => { const was = await ask((i) => Try.time(i), id); return page.waitForFunction(([i, a]) => Try.time(i) !== a, [id, was], { polling: 30, timeout: patience }).then(() => true, () => false); },
    /** A mouse is held at a place that moves the film: the moment there, the moment a little later, and whether it plays on when it is let go. */
    hold: async (id, { cx, y, h }) => { const time = () => ask((i) => Try.time(i), id); await page.mouse.move(cx, y + h / 2); await page.mouse.down(); await page.waitForTimeout(120); const a = await time(); await page.waitForTimeout(300); const b = await time(); await page.mouse.up(); return [a, b, await me.runs(id)]; },
    step: async (what, f) => { try { await f(); } catch (e) { ok(what, false, e.message.split('\n')[0]); } } };
  return me;
}
const film = (link) => filmKey(fromLink(link)), way = (link, i) => fromLink(link).jets[i].time;

async function walk(browser, device, url) {
  const me = await openAt(browser, device, url), { ok, ask, press, say, jet, visit, wait, late } = me;
  await ask(async () => { for (const e of document.images) e.loading = 'eager'; await Promise.all([...document.images].map((e) => e.decode().catch(() => {}))); });
  const faults = await ask((f) => Try.faults(f), device.touch); ok('nothing is cut off, too small or missing', !faults.length, faults.slice(0, 5));
  const all = await ask(() => ['.strip', '.recipe', '.chart'].map((one) => document.querySelectorAll(one).length).join()); ok('the strips, the recipes and the charts are there', all === [Object.keys(STRIPS).length, RECIPES.length, 2].join(), all);
  /** Every value of every row that this film can have is taken when it is pressed, and stands in the link. */
  const choices = async (id, rows) => { for (const key of rows) {
    const { of } = CHOICES[key], first = real(fromLink((await say(id)).link), key), others = Object.keys(of).filter((v) => v !== first);
    for (const value of [...others, first]) { // the first one last: the figure is left as it was found
      if (why(fromLink((await say(id)).link), key, value)) continue;
      await ask(([i, n]) => Try.choose(i, n), [id, of[value]]); const d = await say(id); ok(`${id}: ${of[value]} is taken`, real(fromLink(d.link), key) === value, d.link);
    }
  } };
  for (const [id, { state, stirs, fixed, rows = [] }] of Object.entries(FILMS)) await me.step(id, async () => {
    await visit(id); const own = film(toLink(state())), a = await say(id); // a link rounds the places
    ok(`${id}: its film plays, and the link opens it`, a.plays && film(a.link) === own && !/(^|&)t=/.test(a.link), a.link); ok(`${id}: its time runs`, await me.runs(id));
    if (stills) await me.page.screenshot({ path: path.join(stills, `${device.id}-${id}.png`) });
    // the first key of the deck that is on pauses; what stands is where the app would open it
    await wait((i) => Try.say(i).plays, id); await late(); await ask((i) => document.querySelector(`[data-fig="${i}"] .deckkey.on`).click(), id); const b = await say(id), at = fromLink(b.link).at;
    ok(`${id}: where it is paused the app opens it`, !b.plays && at != null && Math.abs(at - b.time) < 0.051, b);
    const bar = await ask((i) => Try.bar(i), id); await press({ cx: bar.x + 0.75 * bar.w, cy: bar.cy }); const c = await say(id), round = () => ask((i) => Try.round(i), id); ok(`${id}: a hand on its bar brings no frame round it`, await round() === 'none', await round());
    ok(`${id}: its bar moves the film, and the link with it`, !c.plays && Math.abs(c.time - 4.5) < 0.2 && Math.abs(fromLink(c.link).at - c.time) < 0.051, c);
    if (!device.touch) { await ask((i) => document.querySelector(`[data-fig="${i}"] .deckbar`).focus(), id); await me.page.keyboard.press('ArrowLeft'); const k = await say(id), by = fromLink(c.link).at - fromLink(k.link).at; ok(`${id}: an arrow key on its bar moves the film so that it is seen`, by > 0.04 && by < 0.2 && !k.plays, by); ok(`${id}: and then the frame says where the keys go`, await round() === 'solid', await round()); }
    if (fixed) { await press(await jet(id, 0)); const d = await say(id); ok(`${id}: its jets cannot be turned, and a press there plays`, film(d.link) === own && d.plays, d); const box = await ask(() => Try.block()); await press({ cx: box.cx, cy: box.y + 0.75 * box.h }); const e = await say(id); ok(`${id}: a press in the block of time goes to its moment`, e.time >= 1.4 && e.time < 2, e.time); if (!device.touch) { const [f, g, on] = await me.hold(id, box); ok(`${id}: a mouse that is held there holds the film at that moment`, Math.abs(f - 3) < 0.11 && f === g && on, [f, g, on]);
      const { mouse } = me.page; await mouse.move(box.x + 0.3 * box.w, box.cy); await mouse.down(); for (const [a, b] of [[0.7, 0.4], [0.6, -0.1], [0.5, -0.3]]) await mouse.move(box.x + a * box.w, box.y + b * box.h); const far = (await say(id)).time; await mouse.up(); ok(`${id}: a mouse draws the film to its end from beyond the block's edge`, far === 6, far); ok(`${id}: a mouse that is drawn over it, and past its edge, selects nothing`, await ask(() => { const s = getSelection(); return !s.rangeCount || s.isCollapsed; }));
      await late(); await ask(() => document.querySelector('[data-fig="block"] .deckkey.on')?.click()); const g0 = (await say(id)).time, words = await ask(() => Try.words()); await mouse.move(words.cx, words.cy); await mouse.down(); await mouse.move(box.cx, box.cy, { steps: 4 }); await mouse.up(); ok(`${id}: and one that is drawn over it from the words beside it leaves the film where it is`, (await say(id)).time === g0, g0); } await choices(id, rows); return; }
    for (const i of [0, 1]) { await press(await jet(id, i)); const d = await say(id); ok(`${id}: a press turns jet ${i}, in the link too`, way(d.link, i) !== state().jets[i].time && !d.plays, d); }
    if (stirs) { const f = await ask((i) => Try.frame(i), id), row = () => ask((i) => Try.row(i), id), rows = [await row()]; await press({ cx: f.cx, cy: f.y + 0.4 * f.h }); ok(`${id}: a press on the fluid stirs it`, fromLink((await say(id)).link).stirs.length === 1); rows.push(await row()); await ask((i) => Try.choose(i, 'Calm'), id); rows.push(await row()); ok(`${id}: Calm takes the stir away`, !fromLink((await say(id)).link).stirs.length); ok(`${id}: and nothing beside it moves`, new Set(rows).size === 1, rows); }
    else { const f = await ask((i) => Try.frame(i), id); await press({ cx: f.x + 0.04 * f.w, cy: f.y + 0.05 * f.h }); ok(`${id}: a press beside the jets plays it`, (await say(id)).plays); }
    await choices(id, rows);
  });
  await me.step('the ways to meet', async () => {
    await visit('meet');
    for (const [name, many] of [['Side by side', 4], ['In a ring', 8], ['In one mouth', 4], ['Across', 2]]) { await press(await ask((n) => Try.chip('meet', n), name)); const { jets, link } = await say('meet'); ok(`${name} is taken`, jets === many && fromLink(link).jets.length === many && (await ask((n) => Try.chip('meet', n), name)).on, jets); }
    await visit('meet'); await late(); await ask(() => document.querySelector('[data-fig="meet"] .deckkey.on')?.click()); const lit = () => ask(() => Try.chip('meet', 'Across').on), on = [await lit()];
    for (let i = 0; i < 3; i++) { await press(await jet('meet', 0)); on.push(await lit()); } ok('no way to meet is lit once a jet has been turned, until it is as it was', on.join() === 'true,false,false,true', on);
  });
  await me.step('no flow in one piece', async () => { // one of the jets of this figure turned, and the search ends with a blur
    await visit('medium'); await late(); await ask(() => { document.querySelector('[data-fig="medium"] .deckkey.on')?.click(); });
    for (let i = 0; i < 4 && (await say('medium')).word !== 'Approximate'; i++) { await press(await jet('medium', i)); await wait(() => Try.here('medium')); await me.page.waitForTimeout(stills ? 2500 : 1500); }
    ok('where no one sharp flow is found the figure says so', (await say('medium')).word === 'Approximate', await say('medium'));
  });
  await me.step('a figure without the stage', async () => {
    await visit('hero'); // the last one is far away now: its bar is moved, and it stays where it was put
    await ask(() => { const bar = document.querySelector('[data-fig="mirror"] .deckbar'); bar.value = 1.5; bar.dispatchEvent(new Event('input')); Try.go('mirror'); });
    await wait(() => Try.here('mirror')); await me.page.waitForTimeout(300); const a = await say('mirror'); ok('a moment looked for on a still picture is there when the film comes', !a.plays && a.time === 1.5 && fromLink(a.link).at === 1.5, a);
  });
  if (!device.touch) await me.step('held while he scrolls on', async () => {
    await visit('block'); await ask(() => { if (!document.querySelector('[data-fig="block"] .deckkey.on')) document.querySelectorAll('[data-fig="block"] .deckkey')[1].click(); }); await wait(() => Try.say('block').plays);
    const { cx, cy } = await ask(() => Try.block()), { mouse } = me.page; await mouse.move(cx, cy); await mouse.down(); await visit('cue'); await ask(() => { if (!document.querySelector('[data-fig="cue"] .deckkey.on')) document.querySelectorAll('[data-fig="cue"] .deckkey')[1].click(); });
    await mouse.up(); await me.page.waitForTimeout(600); ok('who lets go of a film after he has scrolled on leaves the one in view alone', await ask(() => Try.here('cue')) && await me.runs('cue'));
  });
  if (device.touch) await me.step('a finger on a film’s bar', async () => {
    const cdp = await me.context.newCDPSession(me.page), send = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) }), time = () => ask(() => Try.time('catch')), top = () => ask(() => Math.round(scrollY));
    const finger = async (part, dx, dy) => { // from a part of the bar's length, until the page stands again
      const b = await ask(() => Try.bar('catch')), x = b.x + part * b.w; await send('touchStart', [x, b.cy]);
      for (let i = 1; i <= 8; i++) { await send('touchMove', [x + dx * b.w * i / 8, b.cy + dy * i / 8]); await me.page.waitForTimeout(16); } await send('touchEnd');
      for (let was = -1, now = await top(); was !== now;) { was = now; await me.page.waitForTimeout(150); now = await top(); }
    };
    await visit('catch'); await wait(() => Try.say('catch').plays); await late(); await ask(() => document.querySelector('[data-fig="catch"] .deckkey.on')?.click());
    const b = await ask(() => Try.bar('catch')); await press({ cx: b.x + 0.25 * b.w, cy: b.cy }); const was = await time(), y = await top(); await finger(0.7, 0, -120); const is = await time(), on = await top() - y;
    ok('a finger that goes up from the bar scrolls the page, and leaves the film where it was', Math.abs(was - 1.5) < 0.2 && is === was && on > 60, [was, is, on]);
    await finger(0.5, 0.25, 24); ok('one that goes along it takes the film there, beside the knob too, and draws it', Math.abs(await time() - 4.5) < 0.2 && Math.abs(await top() - y - on) < 3, [await time(), await top() - y - on]);
  });
  if (device.touch) await me.step('a finger that scrolls', async () => {
    const cdp = await me.context.newCDPSession(me.page), send = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) }), ids = Object.keys(FILMS), high = device.viewport.height, tried = [];
    for (const [i, id] of ids.slice(0, -1).entries()) { // from the bar of a film while the next one has the stage: the page goes back until that bar is in sight
      const next = ids[i + 1]; await visit(id); await late(); await ask((k) => { if (!Try.say(k).plays) document.querySelector(`[data-fig="${k}"] .deckkey[aria-label="Play forward"]`)?.click(); }, id); await visit(next);
      let b = await ask((k) => Try.bar(k), id); for (let k = 0; k < 20 && b.y < 30; k++) { await ask(() => { scrollBy({ top: -40, behavior: 'instant' }); }); await me.page.waitForTimeout(60); b = await ask((n) => Try.bar(n), id); }
      if (b.y < 30 || b.y > high - 200 || !await ask((k) => Try.here(k), next)) continue;
      const x = b.x + 0.5 * b.w, from = await ask(() => scrollY); await late(); await send('touchStart', [x, b.cy]); for (let k = 1; k <= 8; k++) { await send('touchMove', [x, b.cy + 16 * k]); await me.page.waitForTimeout(16); } await send('touchEnd'); await me.page.waitForTimeout(400);
      const went = from - await ask(() => scrollY); await visit(id); const s = await say(id); tried.push(id); ok(`${id}: a scroll that begins on its bar beside the film that plays leaves it running`, went > 40 && s.plays && await me.runs(id), [went, s]);
    }
    ok('such a scroll was tried', tried.length > 0, tried); if (process.env.TIMES) console.log(`${device.id}: a scroll from the bar of ${tried.join(', ')}`);
    await visit('catch'); await late(); await ask(() => document.querySelector('[data-fig="catch"] .deckkey.on')?.click()); const was = await say('catch'), b = await ask(() => Try.bar('catch'));
    for (const zoomed of [false, true]) {
      await ask((it) => { Try.glides = setInterval(() => (it ? visualViewport : document).dispatchEvent(new Event('scroll', { bubbles: !it })), 16); }, zoomed); await me.page.waitForTimeout(60); await press(await jet('catch', 0)); await press({ cx: b.x + 0.9 * b.w, cy: b.cy }); const is = await say('catch'); await ask(() => clearInterval(Try.glides)); await me.page.waitForTimeout(200);
      ok(`one that comes down while the ${zoomed ? 'zoomed ' : ''}page glides only stops it`, is.link === was.link, [was.link, is.link]);
    }
    await press(await jet('catch', 0)); const then = await say('catch'); ok('and one that comes down when it has come to rest turns the jet', then.link !== was.link, then.link);
    await ask(() => { const g = document.querySelector('[data-fig="catch"] .stage:not(.still) .jet'); for (const type of ['pointerdown', 'pointerup', 'click']) g.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true })); }); await me.page.waitForTimeout(40);
    const told = await say('catch'); ok('and so does a screen reader’s press, which in Chrome names the jet and no place', told.link !== then.link && told.plays === then.plays, [then, told]);
  });
  await me.step('the discs', async () => {
    await ask(() => document.querySelector('[data-fig="particles"] .grains-box').scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(() => Try.time('particles') > 0); ok('the discs play', await me.runs('particles'));
    if (!device.touch) { const [a, b, on] = await me.hold('particles', await ask(() => Try.chart())); ok('a mouse that is held on their chart holds them at that moment', Math.abs(a - 3) < 0.11 && a === b && on, [a, b, on]);
      const c = await ask(() => Try.chart()), { mouse } = me.page; await ask(() => addEventListener('pointerup', () => setTimeout(() => { Try.then = Try.time('particles'); }, 120), { once: true }));
      await mouse.move(c.cx, c.y + c.h / 2); await mouse.down(); await mouse.move(c.x + c.w + 12, c.y + c.h + 30, { steps: 3 }); const end = await ask(() => Try.time('particles')); await mouse.up(); await wait(() => Try.then !== undefined); const then = await ask(() => Try.then);
      ok('drawn to their end from beside it, and let go, they stand there a moment', end === 6 && then === 6, [end, then]); }
    const nudge = async (says) => { // the words beside the curve follow when the other film has been worked out
      const pressed = await ask(() => { const b = document.querySelector('[data-fig="particles"] .fig-under > .chip'); b.click(); return [b.getAttribute('aria-pressed'), Try.time('particles')]; });
      return [...pressed, await wait((s) => document.querySelector('.grains-says-b')?.textContent.startsWith(s), says).then(() => says, () => 'something else')];
    };
    const off = await nudge('should end tidy'), goes = await me.runs('particles'), on = await nudge('ends tidy'); ok('the nudge shows its film from the start and says that blue should have ended tidy, and a second press brings the first film back', `${off}` === 'true,0,should end tidy' && goes && `${on}` === 'false,0,ends tidy', [off, goes, on]);
    const row = () => ask(() => { const f = document.querySelector('[data-fig="particles"]'); return [[...f.querySelectorAll('.choice .chip')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join(), f.querySelector('.choicelaw').textContent, Try.time('particles')]; });
    for (const size of [2, 1, 0]) { // the one that it begins with comes last
      const { n } = BALLS[size], { knocks, mixed } = solveParticles(BALLS[size]), says = `${knocks.length.toLocaleString('en')} knocks, ${mixed.length} of them between red and blue`;
      const at = await ask((name) => { [...document.querySelectorAll('[data-fig="particles"] .choice .chip')].find((b) => b.textContent === name).click(); return Try.time('particles'); }, `${2 * n}`);
      await wait((s) => document.querySelector('[data-fig="particles"] .choicelaw').textContent === s, says).catch(() => {}); const now = await row(); ok(`${2 * n} balls: their film begins from its start, says how often they knock together, and plays`, at === 0 && now[0] === `${2 * n}` && now[1] === says && await me.runs('particles'), [at, now, says]);
    }
    await ask(() => document.querySelector('[data-fig="particles"] .grains-box').click()); ok('a press holds the discs', !await me.runs('particles', 1500));
  });
  await me.step('the curves of the discs', async () => { // the discs stand here
    const go = (block) => ask((b) => document.querySelector('.grains-chart').scrollIntoView({ block: b, behavior: 'instant' }), block), time = () => ask(() => Try.time('particles'));
    if (device.touch) {
      const cdp = await me.context.newCDPSession(me.page), send = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) });
      const finger = async (from, dx, dy) => { await go('center'); const c = await ask(() => Try.chart()), x = c.x + from * c.w, y = c.cy; await send('touchStart', [x, y]); for (let i = 1; i <= 8; i++) { await send('touchMove', [x + dx * c.w * i / 8, y + dy * i / 8]); await me.page.waitForTimeout(16); } await send('touchEnd'); await me.page.waitForTimeout(200); return time(); };
      const was = await finger(0.2, 0.1, 0), scrolled = await finger(0.9, 0, -90); ok('a finger along the curves of the discs moves their film, and one that scrolls the page leaves it', Math.abs(was - 1.8) < 0.15 && scrolled === was, [was, scrolled]);
    }
    await ask(() => document.querySelector('[data-fig="particles"] .grains-box').click()); await go('start'); await ask(() => scrollBy(0, 4)); await me.page.waitForTimeout(100);
    ok('the discs go on while only their curves are seen', await ask(() => document.querySelector('.grains-box').getBoundingClientRect().bottom < 0) && await me.runs('particles', 6000));
  });
  await me.context.close();
}
/** A page whose films are slow to come, as on a phone: a picture is pressed before its film is there, and a figure is left before its own is. */
async function slow(browser, url) {
  const me = await openAt(browser, deviceOf('pixel-10'), url, { before: () => { const own = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...a) { setTimeout(() => own.apply(this, a), 1000); }; } }), { ok, ask, press, visit, say, page } = me;
  await me.step('pressed too soon', async () => { const f = await ask(() => Try.frame('hero')); await press({ cx: f.x + 0.04 * f.w, cy: f.y + 0.05 * f.h }); await visit('hero'); await page.waitForTimeout(300); ok('a picture that is pressed before its film has come plays', (await say('hero')).plays && await me.runs('hero')); });
  await me.step('left too soon', async () => {
    await ask(() => { if (!document.querySelector('[data-fig="hero"] .deckkey.on')) document.querySelectorAll('[data-fig="hero"] .deckkey')[1].click(); Try.go('catch'); }); await page.waitForTimeout(400); await ask(() => Try.go('hero')); await page.waitForTimeout(6000);
    ok('who comes back before the film of the next figure was there finds this one running', await ask(() => Try.here('hero')) && await me.runs('hero'));
  });
  await me.context.close();
}
/** A reader who wants no motion; the page in another site's frame; and a browser that cannot draw. */
async function others(browser, url) {
  const laptop = deviceOf('laptop-frame'), still = await openAt(browser, laptop, url, { more: { reducedMotion: 'reduce' } });
  await still.step('no motion', async () => { await still.visit('hero'); const a = await still.say('hero'); await still.page.waitForTimeout(300); const b = await still.say('hero'); still.ok('who wants no motion sees a film that stands, and the link opens it there', !b.plays && a.time === b.time && fromLink(b.link).at === FILMS.hero.at, b); });
  await still.context.close();
  const outer = await servePage(`<!doctype html><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe${built ? ' sandbox="allow-scripts allow-popups"' : ''} src="${url}"></iframe>`); // the sources are many files, which a sandbox does not get
  const framed = await openAt(browser, laptop, outer.origin);
  await framed.step('in a frame', async () => {
    const frame = framed.page.frames()[1]; await frame.waitForFunction(() => window.Try?.here('hero'), null, { polling: 50 });
    const was = await frame.evaluate(() => Try.time('hero')); await framed.page.waitForTimeout(400); framed.ok('in a frame the film runs', was !== await frame.evaluate(() => Try.time('hero')));
    const links = await frame.evaluate(() => [...document.links].map((a) => [a.host !== location.host, a.target]));
    framed.ok('in a frame a way out opens beside it', links.some(([out]) => out) && links.every(([out, target]) => out === (target === '_blank')), links.filter(([out, target]) => out !== (target === '_blank')).length);
  });
  await framed.context.close(); outer.server.close();
  const bare = await openAt(browser, laptop, url, { before: () => { const own = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return kind === 'webgl2' ? null : own.call(this, kind, ...more); }; } });
  await bare.step('it cannot draw', async () => {
    await bare.wait(() => document.documentElement.classList.contains('no-stage')); const seen = await bare.ask(() => ['hero', 'particles'].map((id) => document.querySelector(`[data-fig="${id}"] .deck`).getClientRects().length > 0));
    bare.ok('where nothing can be drawn the made pictures stay without a deck, and the dots keep theirs', seen.join() === 'false,true' && await bare.ask(() => document.querySelector('[data-fig="hero"] img').naturalWidth > 0), seen);
    await bare.ask(() => document.querySelector('[data-fig="particles"] .grains-box').scrollIntoView({ block: 'center', behavior: 'instant' })); await bare.wait(() => Try.time('particles') > 0); bare.ok('and the dots do play', await bare.runs('particles'));
  });
  await bare.context.close();
}

const { server, origin } = await serveFolder(built ? path.dirname(path.resolve(built)) : REPO_ROOT), url = `${origin}/${built ? path.basename(built) : 'tenet/tutorial/index.src.html'}`;
if (stills) fs.mkdirSync(stills, { recursive: true });
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all([...WALKS.map((device) => walk(browser, device, url)), ...(args.length ? [] : [others(browser, url), slow(browser, url)])]);
await browser.close(); server.close();
for (const line of [...new Set(failed)]) console.log(`FAILED  ${line}`);
console.log(`${said - failed.length} of ${said} right, in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exitCode = failed.length ? 1 : 0;
