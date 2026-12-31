import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, waitFrames } from '../harness.mjs';
import { fingerOn } from '../helpers/finger.mjs';

// On the laptop and the iPad the picture is all of the window, and the title, the field and the keys stand over it on a panel. From 24 to 30 Dec 2026 the page was some 160 px taller than the window while the Surface wore a print: the pattern's
// pane, out of sight, is as large there as the figure's, and it stood in a column that begins under the keys. One flick up on the panel, or two fingers over it on a trackpad, carried the title, the field and every key out at the top, and nothing
// on the screen brought them back. A second pass over the page with a finger found it (Wed 30 Dec 2026). The class is every state of the page on those windows, and not the one that was too tall.
const SURFACES = ['3333', '*442', '532', '2*22', 'ff'], PRINTS = ['jets', 'weave', 'quotient'];
const over = (page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

section('on the laptop and the iPad no page is taller than its window, with any surface, print and tab, with the scissors and without them, and with any list or card open; a flick or two fingers on the bar of the keys leave them where they are', async () => {
  const err0 = errors.length, devices = pick('laptop,laptop-frame,laptop-frame-wide,ipad-chrome,ipad-frame'), tall = [], slid = [];
  let looked = 0;
  const look = async (device) => {
    const { ctx, page } = await openBare({ ...contextOf(device), deviceScaleFactor: 1 }, 'k=3333&print=weave&tab=surface&dec=0');
    const at = async (what) => { looked++; const px = await over(page); if (px > 0) tall.push(`${device.id}, ${what}: by ${px} px`); };
    for (const sig of SURFACES) for (const dec of [0, 1]) for (const tab of ['surface', 'pattern']) for (const print of PRINTS) {
      await page.evaluate((h) => { location.hash = h; }, `k=${sig}&print=${print}&tab=${tab}&dec=${dec}`); await page.waitForTimeout(90); await waitFrames(page, 3);
      await at(`${sig} in the ${print}, the ${tab}${dec ? ' and the scissors' : ''}`);
    }
    for (const [what, open] of Object.entries({ 'Time + Color': (o) => o.tcCard('coupled'), 'Play\'s card': (o) => o.path.open(), 'Reload\'s list': (o) => o.centre.open(), 'the drawings': (o) => { o.setMain('surface'); o.surfaceViews.open(); } })) {
      await page.evaluate((h) => { location.hash = h; }, 'k=3333&print=jets&tab=pattern&dec=0'); await page.waitForTimeout(150);
      await page.evaluate(`(${open})(window.orbiflow)`); await waitFrames(page, 12); await at(`${what} open`);
    }
    // the hand: a finger that comes down on the bar and flicks up, or two fingers of a trackpad over it
    await page.evaluate((h) => { window.__fnWheelAsIs = true; location.hash = h; }, 'k=3333&print=weave&tab=surface&dec=0'); await page.waitForTimeout(400);
    const stands = () => page.evaluate(() => { const top = (q) => Math.round(document.querySelector(q).getBoundingClientRect().top); return { title: top('.top h1'), field: top('.custom-field'), bar: top('.win-bar'), page: Math.round(scrollY) }; });
    const was = await stands(), finger = device.touch ? await fingerOn(page) : null, bar = await page.evaluate(() => { const r = document.querySelector('.win-bar').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    if (finger) await finger.drag(bar, 0, -110, 100); else { await page.mouse.move(...bar); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(16); } }
    await page.waitForTimeout(500);
    const now = await stands(); if (JSON.stringify(now) !== JSON.stringify(was)) slid.push(`${device.id}: ${JSON.stringify(was)} is ${JSON.stringify(now)}`);
    await ctx.close();
  };
  for (const some of [devices.slice(0, 3), devices.slice(3)]) await Promise.all(some.map(look));
  ok(looked === devices.length * (SURFACES.length * 4 * PRINTS.length + 4) && tall.length === 0, `${devices.length} windows of his laptop and his iPad, in Spacesheep's frame and out of it, each in ${looked / devices.length} states: none is taller than the window`, tall.length ? `${tall.length}: ${tall.slice(0, 6).join('; ')}` : '');
  ok(slid.length === 0, 'and a hand on the bar, a finger that flicks up or two fingers on a trackpad, moves nothing of the page', slid.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
