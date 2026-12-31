import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';

// Two fingers that part on a trackpad magnify the picture. Until Wed 30 Dec 2026 they magnified the whole page where the pointer stood on the bar or on a card: the bar ran out of the window, and nothing over the picture brought it back, for the
// picture takes every pinch for itself. A pass over the live page found it (Hub #664). Here with Chrome's own pinch, which magnifies a page as a hand's does; that every key and every card is in it: test/keys-after-a-press.test.js, in Node.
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
/** Two fingers part over what `q` finds, on a trackpad or on the glass → how the page and its pictures stood before and after. */
async function pinchOver(page, q, onGlass = false) {
  const [x, y] = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, q), was = await read(page), cdp = await page.context().newCDPSession(page);
  if (onGlass) {
    const touch = (type, ...far) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: far.flatMap((d) => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }]) });
    await touch('touchStart', 30); for (let d = 36; d <= 90; d += 6) { await touch('touchMove', d); await waitFrames(page, 1); } await touch('touchEnd');
  } else {
    // (the harness makes two fingers that slide of every wheel that a check drives: this one comes as it is)
    await page.evaluate(() => { window.__fnWheelAsIs = true; }); await page.mouse.move(x, y);
    await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 1.5, relativeSpeed: 800, gestureSourceType: 'mouse' });
  }
  await waitFrames(page, 30);
  return [was, await read(page)];
}

section('a pinch on a trackpad magnifies the picture in front, also where the pointer stands on a key, a list or a card, and the page itself never grows; two fingers on the glass of a phone magnify the page over a card, as before', async () => {
  // (with one pixel to a CSS px: nothing here is judged by its pixels)
  const err0 = errors.length, bad = [], [laptop, phone] = ['laptop', 'pixel-10'].map((id) => ({ ...contextOf(pick(id)[0]), deviceScaleFactor: 1 }));
  const places = Object.entries(OVER), trackpad = async () => {
    let at = null;
    for (const [name, [hash, open, q, grows]] of places) {
      at ??= await openBare(laptop, hash);
      const { ctx, page } = at;
      await page.evaluate((h) => { const o = window.orbiflow; o.path.close(); o.tcCard(false); o.surfaceViews.close(); o.unfold.close(); o.zip.close(); o.famous.close(); o.about.close(); location.hash = h; }, hash); await rest(page);
      if (open) { await page.evaluate(`(${open})(window.orbiflow)`); await waitFrames(page, 30); }
      const [was, now] = await pinchOver(page, q), grew = ['zoom', 'eye', 'zip'].filter((k) => now[k] > 1.1 * was[k]).join();
      if (now.page !== 1 || !new RegExp(`^(${grows})$`).test(grew)) bad.push(`over ${name}: the page ${now.page}, and ${grew || 'nothing'} grew`);
      // (a page that has been magnified stays so: the next one is looked at in another)
      if (now.page !== 1) { await ctx.close(); at = null; }
    }
    await at?.ctx.close();
  };
  const fingers = async () => {
    const { ctx, page } = await openBare(phone, SWIRLS), [, picture] = await pinchOver(page, '#c2', true);
    await page.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(page, 30);
    const [, card] = await pinchOver(page, '#tc-pop', true);
    await ctx.close();
    return { picture, card };
  };
  const [glass] = await Promise.all([fingers(), trackpad()]);
  ok(!bad.length, `the laptop: over ${places.length} places the page keeps its size, and what is in front grows; over the book and the (i) card nothing does`, bad.join(' | '));
  ok(glass.picture.page === 1 && glass.picture.zoom > 1.1 && glass.card.page > 1.1, 'a phone: over the picture two fingers magnify the picture alone, over a card the page, which is the browser\'s', JSON.stringify(glass));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
