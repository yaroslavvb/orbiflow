import { section, errors, ok, browser, baseFor, recordError, rest, waitFrames } from '../harness.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';
import { fewContexts } from '../../lib/few-contexts.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

// QUEUE.md, item 54, read off the page's source on Wed 23 Dec 2026 and by nobody seen yet. Chrome keeps eight drawing contexts for a page on Android, and for a ninth it takes away the one that
// was drawn with longest ago. The page has fourteen painters with one of their own (src/rooms.js), and let none go: after a visit through its prints the Surface was a white box, Unfold with it, and the
// Jets a black one, until a reload. (Of 226 pictures of such a visit, in Chrome with room for eight, 30 stood empty: Mon 28 Dec 2026.)
//   1. The page itself keeps to seven, and its browser finds none to take.
//   2. Each painter comes back to its print: a second time round every picture is there, and is the one of the first time.
//   3. One that is taken from under a picture in sight, as a card that is reset takes it, comes back by itself, and the picture with it.
//   4. Where the browser takes some all the same, for the page took it for one that keeps sixteen, no picture stands empty either: what is taken is asked back, and from then on the page keeps to what that browser has room for.
//   5. The browser's graphics process ends, as a phone ends it for a page that was put away: all contexts go at once, and with them what was kept on 2D canvases. Each picture is the one of before. (Until Mon 28 Dec 2026 a drawing had
//      lost its strokes after that, the Clocks on a ball their outlines, the figure on the Surface its print, and the Jets in Peirce's square were black.)
// (Every painter, chart and figure, on five kinds of surface, is gone through without a browser: test/rooms-page.test.js.)

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', KEEPS = 8;
/** What the visit opens, so that each painter is met: its canvas, and where. `turns`: that one draws a ball only while a hand turns it. */
const TOUR = [
  ['fluid-gl', 'k=*642&print=jets'], ['c3', 'k=*642&print=quotient&tab=surface'], ['clocks-fold', 'k=*642&print=clocks&paused=1&time=1.3'], ['clocks-lines', 'k=*642&print=draw&paused=1&time=0.37'],
  ['waves-gl', 'k=*642&print=waves&paused=1&time=0.75'], ['fields-gl', 'k=*642&print=fields&paused=1&time=0.75'], ['pat-gl', 'k=*642&print=commas'], ['clocks-ball', 'k=442&print=clocks&chart=riemann&paused=1&time=1.3'],
  ['clocks-gl', 'k=532&print=clocks&paused=1&time=1.3', 'turns'], ['clocks-gl', 'k=532&print=draw&paused=1&time=0.37', 'turns'], ['zipc', 'k=*642&print=quotient&tab=surface&zip=1'], ['c3', 'k=oo&print=quotient&tab=surface&unf=0.5'],
];

/** How much of a still is not of the one color that most of it has: a canvas whose context is gone is white in Chrome, with a small sad face, and one that waits for its painter is as black as the page. */
const inkOf = (P, still) => P.evaluate((name) => {
  const d = window.__stills[name], many = new Map();
  for (let i = 0; i < d.length; i += 4) { const c = (d[i] >> 3 << 10) | (d[i + 1] >> 3 << 5) | (d[i + 2] >> 3); many.set(c, (many.get(c) || 0) + 1); }
  return 1 - Math.max(...many.values()) / (d.length / 4);
}, still);
async function openOn(ctxOpts, address, script = null) {
  const ctx = await browser.newContext(ctxOpts), P = await ctx.newPage();
  P.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
  if (script) await P.addInitScript(script, KEEPS);
  await P.goto(`${baseFor()}#${address}`);
  await P.waitForFunction(() => window.orbiflow?.state);
  await P.addStyleTag({ content: '#shader-progress { display: none !important }' });   // (it lies over a print whose programs are made for the first time)
  return { ctx, P };
}

/** One visit, twice round: how much of each picture is there, how far the second of each is from the first, and what became of the contexts. `takes`: and from under each picture of the second round its context is taken, and there is a third. */
async function visit(ctxOpts, takes = false) {
  const { ctx, P } = await openOn(ctxOpts, 'k=*642&print=quotient', fewContexts), pics = [];
  for (const round of [1, 2]) for (const [canvas, address, turns] of TOUR) {
    await P.evaluate((h) => { location.hash = h; }, address);
    await waitFrames(P, 4);
    await P.waitForFunction(() => !window.orbiflow.fluid().awaited, null, { timeout: 15000 });
    if (canvas === 'fluid-gl') await P.waitForTimeout(2500); else await rest(P);     // (the Jets have to grow)
    if (turns) {
      const b = await P.locator('#stage2').boundingBox(), y = b.y + b.height / 2;
      await P.mouse.move(b.x + 0.4 * b.width, y); await P.mouse.down();
      for (let i = 1; i <= 12; i++) { await P.mouse.move(b.x + (0.4 + 0.02 * i) * b.width, y); await waitFrames(P, 1); }
      for (let i = 11; i >= 0; i--) { await P.mouse.move(b.x + (0.4 + 0.02 * i) * b.width, y); await waitFrames(P, 1); }
      await P.waitForTimeout(150); await P.mouse.up(); await rest(P);
    }
    await look(round);
    if (round === 1 || !takes || !(await P.evaluate((name) => window.__contexts.take(name), canvas))) continue;
    await P.waitForTimeout(300);
    if (canvas === 'fluid-gl') await P.waitForTimeout(2500); else await rest(P);
    await look(3);

    async function look(n) {
      await waitFrames(P, 4);
      await still(P, `${n} ${address}`, /tab=surface/.test(address) ? '#stage3' : '#stage2');
      pics.push({ address, n, ink: await inkOf(P, `${n} ${address}`), apart: n > 1 && canvas !== 'fluid-gl' ? await stillsApart(P, `1 ${address}`, `${n} ${address}`) : 0 });
    }
  }
  const { most, taken } = await P.evaluate(() => window.__contexts), rooms = await P.evaluate(() => window.orbiflow.rooms?.() ?? { most: 0, told: {} });
  await ctx.close();
  const empty = (n) => pics.filter((p) => n.includes(p.n) && p.ink < 0.06).map((p) => `${p.address}, picture ${p.n}: ${(100 * p.ink).toFixed(1)} % of it`), other = (n) => pics.filter((p) => n.includes(p.n) && p.apart > 0.01).map((p) => `${p.address}, picture ${p.n}: ${(100 * p.apart).toFixed(1)} % of it`);
  return { pics, most, taken, rooms, empty, other };
}

/** What a page has kept from one picture to the next, before and after the browser's graphics process has ended with the last of these in front. → [address, how far the two pictures are apart (of the Jets: how much less of it is there)] */
async function processEnds(ctxOpts) {
  const KEPT = ['k=532&print=draw&paused=1&time=0.37', 'k=532&print=clocks&paused=1&time=1.3', 'k=532&print=jets&chart=peirce', 'k=442&print=weave&tab=surface'], { ctx, P } = await openOn(ctxOpts, KEPT[0]), out = [];
  const look = async (when, address) => {
    await P.evaluate((h) => { location.hash = h; }, address);
    await waitFrames(P, 4);
    await P.waitForFunction(() => !window.orbiflow.fluid().awaited, null, { timeout: 15000 });
    if (/jets/.test(address)) await P.waitForTimeout(2500); else await rest(P);
    await waitFrames(P, 4);
    await still(P, `${when} ${address}`, /tab=surface/.test(address) ? '#stage3' : '#stage2');
    return inkOf(P, `${when} ${address}`);
  };
  const inks = new Map(); for (const address of KEPT) inks.set(address, await look('before', address));
  const gls = () => P.evaluate(() => window.orbiflow.rooms?.().told.back ?? 9), was = await gls();
  await (await browser.newBrowserCDPSession()).send('Browser.crashGpuProcess').catch(() => { /* the session ends with it */ });
  // (they are given back a second later, and the 2D canvases somewhat after that)
  for (let k = 0; k < 100 && (await gls()) < was + 2; k++) await P.waitForTimeout(100);
  await P.waitForTimeout(1500);
  for (const address of [...KEPT].reverse()) { const ink = await look('after', address); out.push([address, /jets/.test(address) ? Math.max(0, 1 - ink / inks.get(address)) : await stillsApart(P, `before ${address}`, `after ${address}`), ink]); }
  await ctx.close();
  return out;
}

section('a phone\'s browser keeps eight drawing contexts, and no picture stands empty, whatever was opened before it: the page lets go of the painters that were put away, and has them back when their print is up again (QUEUE.md, item 54)', async () => {
  const err0 = errors.length, phone = contextOf(pick('pixel-10')[0]), said = ({ pics }) => `(${pics.length} pictures; the least that is there of one: ${(100 * Math.min(...pics.map((p) => p.ink))).toFixed(0)} %)`;
  const A = await visit({ ...phone, userAgent: ANDROID }, true), taken = A.pics.filter((p) => p.n === 3).length;
  ok(A.most <= KEEPS - 1 && !A.taken.length, 'on a phone the page has seven contexts at a time at the most, and its browser takes none', `(${A.most} at a time; let go of ${A.rooms.told.letGo ?? 0}, opened ${A.rooms.told.opened}, asked back ${A.rooms.told.back}${A.taken.length ? `; taken: ${A.taken}` : ''})`);
  ok(A.rooms.told.letGo >= 6, 'and lets go of the painters that were put away longest ago', `(${A.rooms.told.letGo ?? 0} times)`);
  ok(!A.empty([1, 2]).length, 'the Jets, the Surface, Unfold, Zip it up and the print of each painter are there both times round', A.empty([1, 2]).join('; ') || said(A));
  ok(!A.other([2]).length, 'and the second time each is the picture of the first', A.other([2]).join('; '));
  ok(taken >= 9 && !A.empty([3]).length && !A.other([3]).length, 'one whose context is taken while it is in sight has it back by itself, and is the picture that it was', [...A.empty([3]), ...A.other([3])].join('; ') || `(${taken} of them)`);

  const B = await visit(phone);
  ok(B.taken.length >= 1, 'a browser that keeps fewer than the page takes it for takes some', `(${B.taken.join(', ')})`);
  ok(!B.empty([1, 2]).length, 'and there no picture stands empty either: what was taken comes back when it is wanted', B.empty([1, 2]).join('; ') || said(B));
  ok(!B.other([2]).length, 'and is the picture that it was', B.other([2]).join('; '));
  ok(B.taken.length <= 2 && B.rooms.most > 0 && B.rooms.most <= KEEPS - 1, 'after the first that is taken the page keeps to what there is room for', `(${B.taken.length} taken; ${B.rooms.most} at a time from then on)`);

  const C = await processEnds({ ...phone, userAgent: ANDROID });
  ok(C.every(([address, apart]) => apart < (/jets/.test(address) ? 0.5 : 0.01)), 'where the browser\'s graphics process ends, and takes with it all that stood on a canvas, each picture is the one of before', C.map(([address, apart, ink]) => `(${address}: ${(100 * apart).toFixed(1)} %, ${(100 * ink).toFixed(0)} % is there)`).join(' '));
  ok(errors.length === err0, 'and the page ran without an error', errors.slice(err0).join(' | '));
}, 40);
