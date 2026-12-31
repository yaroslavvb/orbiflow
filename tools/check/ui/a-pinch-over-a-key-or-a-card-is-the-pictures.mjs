import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';

// Two fingers that part on a trackpad magnify the picture. Until Wed 30 Dec 2026 they magnified the whole page where the pointer stood on the bar or on a card: the bar ran out of the window, and nothing over the picture brought it back, for the
// picture takes every pinch for itself. A pass over the live page found it (Hub #664). Here with Chrome's own pinch, which magnifies a page as a hand's does; that every key and every card is in it: test/keys-after-a-press.test.js, in Node.
// Two fingers on the glass of a phone went on doing so until Thu 31 Dec 2026, 2.3 to 5 times as large (Hub #680), with touches of Chrome's own here; and a page that is magnified all the same comes back under two fingers wherever they are.
const SWIRLS = 'k=632&print=clocks&dec=0', SURFACE = 'k=oo&print=clocks&tab=surface&dec=0';
/** Over what, how it comes up, and what grows: 'zoom' the pattern, 'eye' the figure, 'zip' the patch; '' nothing, where one thing lies over all of the page. (Unfold plays as it opens, and past its middle the pattern has the hand.) */
const OVER = {
  'the picture itself': [SWIRLS, null, '#c2', 'zoom'],
  'a key of the bar': [SWIRLS, null, '#print-pick', 'zoom'],
  'the frame meter': [SWIRLS, null, '#fps-meter', 'zoom'],
  'the list of the prints': [SWIRLS, () => document.getElementById('print-pick').click(), '#print-menu', 'zoom'],
  'Time + Color': [SWIRLS, (o) => o.tcCard('color'), '#tc-pop', 'zoom'],
  'Play\'s card': [SWIRLS, (o) => o.path.open(), '#path-pop', 'zoom'],
  'the book': [SWIRLS, () => document.getElementById('famous-key').click(), '#famous', ''],
  'the (i) card': [SWIRLS, () => document.getElementById('info-btn').click(), '#about', ''],
  'the bar, with the Surface in front': [SURFACE, null, '#tab-surface', 'eye'],
  'the board of the drawings': [SURFACE, (o) => o.surfaceViews.open(), '#sv-board', 'eye'],
  'the slider of Unfold': [SURFACE, (o) => o.unfold.open(), '#unf-range', 'eye|zoom'],
  'the bar, over Zip it up': ['k=o&print=clocks&tab=surface&dec=0', (o) => o.zip.open(), '#tab-surface', 'zip'],
};
const read = (page) => page.evaluate(() => { const o = window.orbiflow; return { page: +visualViewport.scale.toFixed(3), zoom: o.state().zoom, eye: o.stage.view.zoom, zip: o.zip.state().zoom || 0 }; });
/** Two fingers of glass at `x`, `y`, so far to either side of it at first and at last, px. */
async function fingers(page, cdp, x, y, from, to) {
  const touch = (type, ...far) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: far.flatMap((d) => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }]) });
  await touch('touchStart', from); for (let i = 1; i <= 10; i++) { await touch('touchMove', from + ((to - from) * i) / 10); await waitFrames(page, 1); } await touch('touchEnd');
}
/** Two fingers part over what `q` finds, on a trackpad or on the glass → how the page and its pictures stood before and after. */
async function pinchOver(page, q, onGlass = false) {
  const [x, y] = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, q), was = await read(page), cdp = await page.context().newCDPSession(page);
  if (onGlass) await fingers(page, cdp, x, y, 30, 90);
  else {
    // (the harness makes two fingers that slide of every wheel that a check drives: this one comes as it is)
    await page.evaluate(() => { window.__fnWheelAsIs = true; }); await page.mouse.move(x, y);
    await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 1.5, relativeSpeed: 800, gestureSourceType: 'mouse' });
  }
  await waitFrames(page, 30);
  return [was, await read(page)];
}

section('a pinch magnifies the picture in front, also over a key, a list or a card, on a trackpad and on the glass of a phone, and the page itself never grows; and one that is magnified all the same comes back under two fingers over the picture', async () => {
  // (with one pixel to a CSS px: nothing here is judged by its pixels)
  const err0 = errors.length, bad = [], [laptop, phone] = ['laptop', 'pixel-10'].map((id) => ({ ...contextOf(pick(id)[0]), deviceScaleFactor: 1 }));
  const places = Object.entries(OVER), over = async (device, onGlass) => {
    let at = null;
    for (const [name, [hash, open, q, grows]] of places) {
      at ??= await openBare(device, hash);
      const { ctx, page } = at;
      await page.evaluate((h) => { const o = window.orbiflow; o.path.close(); o.tcCard(false); o.surfaceViews.close(); o.unfold.close(); o.zip.close(); o.famous.close(); o.about.close(); location.hash = h; }, hash); await rest(page);
      if (open) { await page.evaluate(`(${open})(window.orbiflow)`); await waitFrames(page, 30); }
      // (a finger on a slider draws it, whatever the other does)
      const [was, now] = await pinchOver(page, q, onGlass), grew = ['zoom', 'eye', 'zip'].filter((k) => now[k] > 1.1 * was[k]).join(), due = onGlass && q === '#unf-range' ? '|eye|zoom' : grows;
      if (now.page !== 1 || !new RegExp(`^(${due})$`).test(grew)) bad.push(`${onGlass ? 'fingers' : 'a trackpad'} over ${name}: the page ${now.page}, and ${grew || 'nothing'} grew`);
      // (a page that has been magnified stays so: the next one is looked at in another)
      if (now.page !== 1) { await ctx.close(); at = null; }
    }
    await at?.ctx.close();
  };
  /** A page that the browser has magnified, and two fingers that close over the picture: how large it is then, and how near the picture. */
  const magnified = async () => {
    const { ctx, page } = await openBare(phone, SWIRLS), cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 }); await waitFrames(page, 20);
    const was = await read(page), [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
    await fingers(page, cdp, w / 2, 0.45 * h, 150, 30); await waitFrames(page, 30);
    const now = await read(page); await fingers(page, cdp, w / 2, 0.45 * h, 30, 90); await waitFrames(page, 30);
    const then = await read(page); await ctx.close();
    return { was, now, then };
  };
  /** How far the (i) card of a phone goes, px, while the hand goes 60: under one finger, under that one and a second that comes down beside it, and under two that come down together, back again. */
  const slid = async () => {
    const { ctx, page } = await openBare(phone, SWIRLS), cdp = await ctx.newCDPSession(page); await page.evaluate(() => document.getElementById('info-btn').click()); await waitFrames(page, 30);
    const [x, y] = await page.evaluate(() => { const r = document.querySelector('.about-body').getBoundingClientRect(); return [r.x + 0.3 * r.width, r.y + 0.8 * r.height]; }), top = () => page.evaluate(() => document.querySelector('.about-body').scrollTop), went = [];
    const touch = (type, n, dy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: x + 120 * i, y: y + dy })) });
    const go = async (n, from, to) => { const was = await top(); await touch('touchStart', n, from); for (let i = 1; i <= 10; i++) { await touch('touchMove', n, from + ((to - from) * i) / 10); await waitFrames(page, 1); } await waitFrames(page, 12); went.push(Math.round((await top()) - was)); };
    await go(1, 0, -60); await go(2, -60, -120); await touch('touchEnd', 0, 0); await waitFrames(page, 20); await go(2, -120, -60); await touch('touchEnd', 0, 0);
    await ctx.close(); return went;
  };
  const [glass, went] = await Promise.all([magnified(), slid(), over(laptop, false).then(() => over(phone, true))]);
  ok(!bad.length, `a laptop and a phone: over ${places.length} places the page keeps its size, and what is in front grows; over the book and the (i) card nothing does`, bad.join(' | '));
  ok(glass.was.page > 1.9 && glass.now.page === 1 && glass.now.zoom === glass.was.zoom && glass.then.page === 1 && glass.then.zoom > 1.1 * glass.now.zoom, 'a phone whose page is twice as large: two fingers that close over the picture bring the page back and leave the picture as near as it was, and the next two are the picture\'s', JSON.stringify(glass));
  // (the browser goes on with a scroll that one finger has begun, and the page scrolled as well when a second came down: twice as fast as the hand)
  ok(went[0] > 30 && went[1] > 40 && went[1] < 75 && went[2] < -30 && went[2] > -75, 'the (i) card goes as far as the hand under one finger, under a second beside it and under two', went.join(', '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 26);
