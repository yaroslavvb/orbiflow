import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Wed 23 Dec 2026, 17:30 (n-1223-173021), on the iPad with the short book of the catalogue open, Hyperbolic
// pressed and then Wallpaper: "in the catalog selection, the icons, the tops are cut off. When I select the icon to make it
// central, the very top is cut off."
// The class: everything in either book that can be pressed or that marks a group (the round tabs, the arrows, the bags'
// signs and small keys, the trays' signs and keys), at rest, chosen, under a mouse or a Pencil held over it and with the
// keyboard's ring, against whatever cuts at its edge: the sheet, and the room that scrolls in it. On each of his screens, the
// iPad upright, a phone on its side and a small one.
/**
 * How far inside the edges that cut it each thing stands, px, the least of them by the kind of thing (below 0: cut).
 * `ring`: with the keyboard on it, as the browser draws it. What the room scrolls to is not cut: its foot counts only
 * where there is nothing to scroll.
 */
const least = (P, { only = '', ring = false } = {}) => P.evaluate(({ only, ring }) => {
  const d = document.getElementById('famous'), out = {}, was = document.activeElement;
  let ringed = 0;
  const things = [...d.querySelectorAll(only || '.famous-head button, .famous-sign, .famous-mini, .famous-tile, .famous-mark')].filter((e) => e.getClientRects().length > 0);
  for (const e of things) {
    if (ring) { if (e.classList.contains('famous-mark') || e.disabled) continue; e.focus({ preventScroll: true }); }
    const r = e.getBoundingClientRect(), grown = r.width / (e.offsetWidth || r.width);
    // (the key back to the bags is a disc drawn before it, page.css: its own box is wider)
    const disc = e.id === 'famous-back' ? getComputedStyle(e, '::before') : null, cs = disc || getComputedStyle(e), num = (v) => parseFloat(v) || 0;
    const reach = ring && e.matches(':focus-visible') && cs.outlineStyle !== 'none' ? (num(cs.outlineWidth) + num(cs.outlineOffset)) * grown : 0;
    if (reach > 0) ringed++;
    const top = disc ? r.top + num(disc.top) : r.top, foot = disc ? top + num(disc.height) : r.bottom;
    const box = { l: r.left - reach, t: top - reach, r: r.right + reach, b: foot + reach };
    let room = Infinity;
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = a.getBoundingClientRect(), more = a.scrollHeight > a.clientHeight + 1;
      room = Math.min(room, box.l - q.left, q.right - box.r, box.t + (more ? a.scrollTop : 0) - q.top, more ? Infinity : q.bottom - box.b);
      if (a === d) break;
    }
    const kind = e.classList.contains('famous-tab') ? (e.getAttribute('aria-selected') === 'true' ? 'the chosen tab' : 'a tab') : e.id || [...e.classList].find((c) => c.startsWith('famous-')).slice(7);
    if (out[kind] === undefined || room < out[kind]) out[kind] = Math.round(room * 100) / 100;
  }
  if (ring && was && was.focus) was.focus({ preventScroll: true });
  return { out, ringed, n: things.length, scrolls: document.getElementById('famous-body').scrollHeight > document.getElementById('famous-body').clientHeight + 1 };
}, { only, ring });
/** What moves into its place has come to rest. */
const still = async (P) => { await P.evaluate(() => Promise.all(document.getElementById('famous').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))).then(() => true)); await waitFrames(P, 2); };

section('his note of Wed 23 Dec 2026, 17:30: nothing of the catalogue is cut at an edge, the chosen tab of the short book least of all', async () => {
  const err0 = errors.length;
  const SCREENS = [...pickDevices('all').map((d) => [d.name, contextOf(d)]),
    ['the iPad upright', { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'dark' }],
    ['a phone on its side', { viewport: { width: 771, height: 443 }, deviceScaleFactor: 2.44, hasTouch: true, isMobile: true, colorScheme: 'dark' }],
    ['a small phone, in the light', { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' }]];
  for (const [name, opts] of SCREENS) {
    const touch = !!opts.hasTouch, { ctx, page: P } = await openBare(opts, 'k=4*3&chart=log&print=quotient&marks=0' + (opts.colorScheme === 'light' ? '&theme=light' : ''));
    await rest(P).catch(() => {});
    const bad = [], tops = {}, press = async (sel, how = {}) => { if (touch && !how.button) await P.tap(sel); else await P.click(sel, how); };
    let ringed = 0, looks = 0;
    const look = async (what, opt) => {
      const g = await least(P, opt);
      looks += g.n; ringed += g.ringed;
      for (const [kind, room] of Object.entries(g.out)) {
        // (the grown disc of the short book has ground round it, and so has its ring)
        const want = kind === 'the chosen tab' && !(opt && opt.ring) ? 4 : /tab$/.test(kind) ? 2 : 0;
        if (room < want) bad.push(`${what}, ${kind}: ${room} px, not ${want}`);
        if (/tab$/.test(kind)) tops[kind + (opt && opt.ring ? ' ringed' : '')] = Math.min(room, tops[kind + (opt && opt.ring ? ' ringed' : '')] ?? Infinity);
      }
      return g;
    };
    // (the short book, each of its tabs chosen; each tab under a mouse, or under a Pencil held over it on the iPad)
    await press('#famous-key');
    await P.waitForSelector('#famous-tabs .famous-tab');
    const cdp = touch ? await ctx.newCDPSession(P) : null;
    for (const tab of ['hyperbolic', 'wallpapers', 'spherical']) {
      await press(`.famous-tab[data-tab="${tab}"]`);
      await still(P);
      const g = await look(`the short book, ${tab}`);
      if (g.scrolls) bad.push(`the short book, ${tab}: it scrolls`);
      for (const other of ['wallpapers', 'spherical', 'hyperbolic']) {
        if (touch && opts.viewport.width < 1000) break;
        const b = await P.locator(`.famous-tab[data-tab="${other}"]`).boundingBox(), at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        if (touch) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, pointerType: 'pen' }); else await P.mouse.move(at.x, at.y);
        await P.waitForTimeout(200);
        await look(`the short book, ${tab}, a ${touch ? 'Pencil' : 'mouse'} over ${other}`, { only: '.famous-tab' });
      }
      await P.keyboard.press('ArrowDown');
      await look(`the short book, ${tab}, the keyboard's ring`, { ring: true });
    }
    await P.keyboard.press('Escape');
    await waitFrames(P, 3);
    // (the long one: its bags, and each of them opened)
    await P.click('#famous-key', { button: 'right' });
    await P.waitForSelector('#famous .famous-bag');
    await still(P);
    await look('the bags');
    await P.keyboard.press('ArrowDown');
    await look('the bags, the keyboard\'s ring', { ring: true });
    for (const cat of await P.evaluate(() => window.orbiflow.famous.tree().cats.map((c) => c.id))) {
      await P.evaluate((c) => window.orbiflow.famous.go(c), cat);
      await still(P);
      await look(cat);
      await look(`${cat}, the keyboard's ring`, { ring: true });
    }
    await ctx.close();
    ok(bad.length === 0 && ringed > 100, `${name}: no tab, arrow, sign or key of either book stands past an edge that cuts it, chosen, hovered or ringed, and the short book does not scroll`,
      bad.length ? `${bad.length}: ${bad.slice(0, 6).join('; ')}` : `(${looks} looks, ${ringed} rings; the least room: ${Object.entries(tops).map(([k, v]) => `${k} ${v} px`).join(', ')})`);
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 20);
