import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { fingerOn } from '../helpers/finger.mjs';

// A finger that taps one place twice opens what a key opens, and shuts it. On his phone the second tap was on what had come: over Time + Color's key lay that card, and a generator had another color; the page went up under the long list of prints,
// and the tap took Draw, or the Pants, or pulled the nozzle; under the book, the (i) and the scissors it chose a surface, a story or a feature. Found by a second pass over the page with a finger (Wed 30 Dec 2026). The rule: what a key opens
// leaves the key free, or under the finger; and where that cannot be, the key's place is the key's own for the next tap (src/float-place.js, ownPlaces). The class is every key that opens something, on every screen that a finger is on.
const HOLD = 640, UPRIGHT = { id: 'the iPad upright', viewport: { width: 1032, height: 1238 }, dpr: 2, touch: true }, ON_SIDE = { id: 'the phone on its side', viewport: { width: 940, height: 360 }, dpr: 2.44, touch: true };
const PATTERN = 'k=3333&print=jets&tab=pattern&dec=0', FLAT = 'k=*442&print=jets&tab=pattern&dec=0', CUT = 'k=222222&print=weave&tab=surface&dec=0', DRAWN = 'k=ooo&print=quotient&tab=surface&dec=0';
/** The keys: from which address, and whether it is held. */
const KEYS = [
  ['the prints', '#print-pick', PATTERN], ['the prints, held', '#print-pick', PATTERN, HOLD], ['the prints of a flat surface, held', '#print-pick', FLAT, HOLD], ['the views', '#views-key', PATTERN], ['the views, held', '#views-key', PATTERN, HOLD],
  ['Time + Color', '#print-tc', PATTERN], ['Time + Color of a flat surface', '#print-tc', FLAT], ['Play, held', '#go2', PATTERN, HOLD], ['Reload, held', '#reset2', PATTERN, HOLD], ['the book', '#famous-key', PATTERN], ['the book, held', '#famous-key', PATTERN, HOLD],
  ['the (i)', '#info-btn', PATTERN], ['the drawings', '#sv-key', DRAWN], ['the scissors', '#dec', CUT],
];
/** In the page: `__says()`, what it has and what of it is up; and `__watch()`, from when on `__wasUp` is the last that was up in one of its pictures. (Asked between the two taps from here, on a busy machine, the second would come later than it is meant to) */
const PUT = () => {
  window.__says = () => {
    const o = window.orbiflow, s = o.state(), up = ['#path-pop', '#centre-pop', '#print-menu', '#views-note', '#tc-pop', '#sv-board', '#famous', '#about'].filter((q) => { const e = document.querySelector(q); return e.localName === 'dialog' ? e.open : !e.hidden && e.checkVisibility(); });
    return { up: [...up, ...(s.dec ? ['the scissors'] : [])].join(' '), has: [s.sig, s.print, s.main, s.jetsNozzle, s.jetsViscosity, s.sel.join(), o.tc().text, o.surfaceViews.state().now].join(' | ') };
  };
  // (how long after the first tap the second came, by the browser's own clock: a busy machine sends it late, and a tap that comes later is another thing)
  let up = 0; window.__gap = 0;
  addEventListener('touchend', (ev) => { up = ev.timeStamp; }, true); addEventListener('touchstart', (ev) => { window.__gap = ev.timeStamp - up; }, true);
  // (and how often a sheet came up: once)
  for (const d of document.querySelectorAll('#famous, #about')) { const show = d.showModal; d.showModal = function () { window.__ups++; return show.call(this); }; }
  window.__watch = () => { window.__ups = 0; window.__wasUp = ''; const look = () => { if (window.__wasUp === null) return; window.__wasUp = window.__says().up || window.__wasUp; requestAnimationFrame(look); }; requestAnimationFrame(look); };
};
const says = (page) => page.evaluate(() => window.__says());

section('tapped twice at one place, by a finger on his phone upright and on its side and on his iPad upright, and by a pencil there, every key that opens something opens it and shuts it, and nothing else on the page is changed', async () => {
  const err0 = errors.length, bad = [], shut = [];
  let tried = 0;
  const look = async (device, gaps, pen = false) => {
    const { ctx, page } = await openBare({ ...contextOf(device), isMobile: true, deviceScaleFactor: 1 }, PATTERN), finger = await fingerOn(page, { pen }), who = `${device.id}${pen ? ', a pencil' : ''}`;
    await page.evaluate(PUT);
    const once = async (name, key, hash, held, gap) => {
      await page.evaluate((h) => { const o = window.orbiflow; for (const d of document.querySelectorAll('dialog[open]')) d.close(); for (const k of document.querySelectorAll('#print-pick[aria-expanded=true], #views-key[aria-expanded=true]')) k.click(); o.tcCard(false); o.path.close(); o.centre.close(); o.surfaceViews.close(); document.activeElement?.blur?.(); location.hash = 'k=1'; location.hash = h; scrollTo(0, 0); }, hash);
      await rest(page).catch(() => null); await page.waitForTimeout(260);                        // (the picture may go on: what is asked is the keys)
      if (!(await finger.middleOf(key))) return { bad: `${who}: ${name} has no key` };
      const was = await says(page);
      await page.evaluate(() => window.__watch());
      const at = await finger.tap(key, held), first = performance.now();
      await page.waitForTimeout(gap); const late = performance.now() - first; await finger.tap(at);
      await page.waitForTimeout(520); await waitFrames(page, 2); await page.waitForFunction(() => !window.__says().up, null, { timeout: 2500 }).catch(() => null);
      const now = await says(page), [wasUp, came, ups] = await page.evaluate(() => { const up = window.__wasUp; window.__wasUp = null; return [up, window.__gap, window.__ups]; });
      return { came: pen ? late : came, shut: !wasUp, bad: now.up || now.has !== was.has || ups > 1 ? `${who}, ${name}, ${gap} ms after: ${now.up ? `${now.up} is up still` : `it is shut${ups > 1 ? `, and had come up ${ups} times` : ''}`}${now.has !== was.has ? `, and ${was.has} is ${now.has}` : ''}` : '' };
    };
    for (const [name, key, hash, held] of KEYS) for (const gap of gaps) {
      let s = null; for (let i = 0; i < 3 && (!s || s.came > gap + 130); i++) s = await once(name, key, hash, held, gap);
      tried++; if (s.shut) shut.push(`${who}, ${name}, ${gap} ms`); if (s.bad) bad.push(s.bad);
    }
    await ctx.close();
  };
  const [ten, frame, nine] = ['pixel-10', 'pixel-10-frame', 'pixel-9'].map((id) => pick(id)[0]);
  await Promise.all([look(ten, [110, 450]), (async () => { await look(ON_SIDE, [110]); await look(nine, [300]); })(), (async () => { await look(UPRIGHT, [110]); await look(frame, [450]); })(), look(UPRIGHT, [300], true)]);
  ok(tried === 7 * KEYS.length && bad.length === 0, `${KEYS.length} keys on five screens, and on the iPad with a pencil too, 110 to 450 ms between the two taps: after the second all is as it was before the first`, bad.length ? `${bad.length} of ${tried}: ${bad.slice(0, 5).join(' || ')}` : `(${tried} times)`);
  ok(shut.length === 0, 'and between them what the key opens was up', shut.slice(0, 6).join(' | '));

  // Turbulence, a key in the long list of prints that unrolls three sliders: it stays under the finger, so it is rolled up again by a tap at the place of the first
  const rolled = [];
  await Promise.all([ten, frame, ON_SIDE].map(async (device) => {
    const { ctx, page } = await openBare({ ...contextOf(device), isMobile: true, deviceScaleFactor: 1 }, PATTERN), finger = await fingerOn(page), isUp = () => page.evaluate(() => !document.getElementById('jet-style-panel').hidden && document.getElementById('jet-style-panel').checkVisibility());
    await finger.hold('#print-pick', '#jet-style-toggle'); await page.waitForTimeout(500);
    // (on a phone on its side all the prints there are since Jan 2027 do not fit over it: a finger slides the list to it first)
    await page.evaluate(() => document.getElementById('jet-style-toggle')?.scrollIntoView({ block: 'nearest' })); await waitFrames(page, 2);
    const at = await finger.middleOf('#jet-style-toggle'), ways = [];
    if (!at) { rolled.push(`${device.id}: a hold does not bring the long list`); await ctx.close(); return; }
    for (let i = 0; i < 3; i++) { await finger.tap(at); await page.waitForTimeout(450); const to = await finger.middleOf('#jet-style-toggle'); ways.push([await isUp(), to && Math.round(Math.hypot(to[0] - at[0], to[1] - at[1]))]); }
    if (JSON.stringify(ways.map(([up]) => up)) !== '[true,false,true]' || ways.some(([, far]) => far === null || far > 1)) rolled.push(`${device.id}: ${JSON.stringify(ways)}`);
    await ctx.close();
  }));
  // a mouse on the laptop, its second press a hair beside the key, on the bare ground of the bar: what goes as a press comes down beside it does not come back as that is let go
  const back = [];
  {
    const { ctx, page } = await openBare({ ...contextOf(pick('laptop')[0]), deviceScaleFactor: 1 }, PATTERN); await page.evaluate(PUT);
    for (const [name, key, button] of [['the prints', '#print-pick', 'left'], ['the prints, all of them', '#print-pick', 'right'], ['the views, all of them', '#views-key', 'right'], ['Time + Color', '#print-tc', 'left']]) for (const beside of [-3, 3]) {
      const { x, y, width, height } = await page.locator(key).boundingBox(), was = await says(page);
      await page.mouse.click(x + width / 2, y + height / 2, { button }); await page.waitForFunction(() => window.__says().up, null, { timeout: 3000 }).catch(() => null); const up = (await says(page)).up;
      await page.mouse.click(beside < 0 ? x + beside : x + width + beside, y + height / 2); await page.waitForTimeout(300);
      const now = await says(page); if (!up || now.up || now.has !== was.has) back.push(`${name}, ${beside} px beside its key: ${up || 'nothing came'}, then ${now.up || 'nothing'}`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    }
    await ctx.close();
  }
  ok(back.length === 0, 'a mouse on the laptop, whose second press is 3 px beside the key: the lists and the card go, and stay away', back.join(' | '));
  ok(rolled.length === 0, 'Turbulence in the long list, pressed three times at one place: unrolled, rolled up and unrolled, and its key has not moved by a pixel', rolled.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 34);
