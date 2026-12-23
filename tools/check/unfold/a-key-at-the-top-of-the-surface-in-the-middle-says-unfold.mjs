import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';

// His notes on the way into Unfold (n-1220-112554). Sun 20 Dec 2026, 11:25: "when I open the shape view, there should be a
// prominent button which says 'Unfold?' which invites people to unfold the shape". Mon 21 Dec, 12:19, on the iPad: "the Unfold
// button should be at the very top, center, and the top should say something like 'Unfold!', exclamation mark, so that people
// know to click it." It stood at the lower right until then ("so that I can reach it on the phone", Mon 7 Dec, 10:46). The key
// is one with Zip it up's, which says "Zip it up!" in the same place. What the key says of every kind of surface is asked in
// test/guest-kinds.test.js; here, where it stands at each of his screens, and what a hand on it does.
section('his notes of Sun 20 and Mon 21 Dec 2026 ("there should be a prominent button which ... invites people to unfold the shape"; "the Unfold button should be at the very top, center, and the top should say something like \'Unfold!\', exclamation mark"): a key at the top of the Surface, in the middle over the figure, says Unfold! or Zip it up!, and a press on it opens the view and moves nothing', async () => {
  const err0 = errors.length;
  /** The key, what stands near it, and where the figure and the page are. */
  const read = (pg) => pg.evaluate(() => {
    const key = document.getElementById('unf-open'), pic = document.getElementById('stage3').getBoundingClientRect(), b = key.getBoundingClientRect(), css = getComputedStyle(key), wide = getComputedStyle(key, '::after');
    const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 3, mid = window.orbiflow.stage.project([0, 0, 0]);
    const lum = (s) => { const c = s.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }, [la, lb] = [lum(css.color), lum(css.backgroundColor)].sort((p, q) => q - p);
    // (how far it is to the nearest other thing a hand presses: a key, a field, a slider)
    const near = [...document.querySelectorAll('button, input, a[href], [role="slider"]')].filter((k) => k !== key && seen(k)).map((k) => { const r = k.getBoundingClientRect(); return [Math.hypot(Math.max(0, r.left - b.right, b.left - r.right), Math.max(0, r.top - b.bottom, b.top - r.bottom)), k.id || k.className]; }).sort((p, q) => p[0] - q[0])[0];
    // (the width the word takes, with the drawing beside it and the pill's two ends: is it all there?)
    const pen = document.createElement('canvas').getContext('2d'); pen.font = css.font;
    const needs = pen.measureText(key.dataset.says).width + 20 + parseFloat(css.columnGap) + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    const on = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), pics = [...key.querySelectorAll('svg')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.getAttribute('class')).join();
    return {
      seen: seen(key), says: getComputedStyle(key, '::before').content.replace(/^"|"$/g, ''), kind: key.dataset.kind, pics, w: b.width, h: b.height, top: b.top - pic.top, side: b.left + b.width / 2 - (pic.left + mid.x), hit: !!on && key.contains(on),
      target: [b.width - parseFloat(wide.left) - parseFloat(wide.right), b.height - parseFloat(wide.top) - parseFloat(wide.bottom)], near, contrast: (la + 0.05) / (lb + 0.05), font: parseFloat(css.fontSize), whole: b.width >= needs - 1.5,
      fits: document.documentElement.scrollWidth <= innerWidth && b.left >= 0 && b.right <= innerWidth, pic: [pic.left, pic.top, pic.width, pic.height].map(Math.round).join(), scroll: scrollY, fig: [mid.x, mid.y].map((v) => Math.round(10 * v) / 10).join(),
    };
  });
  const good = (s, word, kind) => s.seen && s.hit && s.says === word && s.pics === 'ic-' + kind && s.top >= 4 && s.top <= 16 && Math.abs(s.side) <= 3 && s.h >= 38 && s.w >= 100 && s.target[0] >= 44 && s.target[1] >= 44 && s.near[0] >= 6 && s.contrast >= 4.5 && s.font >= 15 && s.whole && s.fits;
  const go = async (pg, hash) => {
    await pg.evaluate((h) => { location.hash = h; }, hash);
    await pg.waitForFunction((h) => { const s = window.orbiflow.state(); return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/•/g, '.') === new URLSearchParams(h).get('k') && !s.moving && !s.settling && s.main === 'surface'; }, hash, { timeout: 15000 }).catch(() => null);
    await rest(pg);
  };

  // ---- at each of his screens, in his window and in Spacesheep's frame, the iPad upright and a phone on its side, by day and by night
  const turned = { id: 'the iPad upright', viewport: { width: 1032, height: 1238 }, dpr: 2, touch: true }, side = { id: 'a phone on its side', viewport: { width: 875, height: 412 }, dpr: 2.25, touch: true }, bad = [], said = [];
  for (const [i, device] of [...pickDevices('all'), turned, side].entries()) {
    const theme = i % 2 ? 'light' : 'dark', { ctx, page: P } = await openBare({ ...contextOf(device), colorScheme: theme }, `k=*642&tab=surface&theme=${theme}`);
    await rest(P);
    // (his iPad's own view, a surface whose drawings have a key at the upper left, one with a long figure, and one that can only be zipped)
    for (const [hash, word, kind] of [['k=*642&tab=surface', 'Unfold!', 'unf'], ['k=oo&tab=surface', 'Unfold!', 'unf'], ['k=3333&tab=surface', 'Unfold!', 'unf'], ['k=ff&tab=surface', 'Zip it up!', 'zip']]) {
      await go(P, `${hash}&theme=${theme}`);
      const s = await read(P);
      if (!good(s, word, kind)) bad.push(`${device.id}, ${theme}, ${hash}: ${JSON.stringify(s)}`);
      if (/642/.test(hash)) said.push(`${device.id} ${Math.round(s.w)} by ${Math.round(s.h)}, ${Math.round(s.near[0])} px to ${s.near[1]}`);
    }
    // a press: the view is up, its strip has the keys as before, and nothing moved under the hand
    await go(P, `k=*642&tab=surface&theme=${theme}`);
    const before = await read(P);
    if (device.touch) await P.tap('#unf-open'); else await P.click('#unf-open');
    const up = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn; }, null, { timeout: 30000 }).then(() => true, () => false);
    const open = await read(P), strip = await P.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), k = r('unf-open'), n = r('unf-nav'), pic = r('stage3'); return { key: [k.width, k.height, pic.bottom - k.bottom].map(Math.round), after: k.left >= n.right - 1, word: getComputedStyle(document.getElementById('unf-open'), '::before').content }; });
    if (!(up && open.pic === before.pic && open.fig === before.fig && open.scroll === before.scroll && strip.after && strip.word === 'none' && strip.key[0] <= 44 && strip.key[2] < 80)) bad.push(`${device.id}, a press: ${JSON.stringify({ up, before: [before.pic, before.fig, before.scroll], open: [open.pic, open.fig, open.scroll], strip })}`);
    await P.keyboard.press('Escape'); await P.waitForFunction(() => !window.orbiflow.unfold.state().open, null, { timeout: 8000 }).catch(() => null); await waitFrames(P, 4);
    const back = await read(P);
    if (!(good(back, 'Unfold!', 'unf') && back.pic === before.pic)) bad.push(`${device.id}, closed again: ${JSON.stringify(back)}`);
    await ctx.close();
  }
  ok(bad.length === 0, 'at every screen of his, in his window, in Spacesheep\'s frame, with the iPad upright and a phone on its side: the key stands at the top of the Surface, in the middle over the figure, and says "Unfold!", or "Zip it up!" where the surface can only be zipped; a target of 44 px at least, clear of the field, of the keys and of the drawings\' key; a press opens the view and moves neither the page nor the figure, the open view has its keys in the strip at the foot as before, and closed the key is back',
    bad.length ? `${bad.length}: ${bad.slice(0, 3).join(' | ')}` : `(${said.join('; ')})`);

  // ---- his choice, the scissors, the Pattern and the toy
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=3333&tab=surface&gk=zip');
    await rest(P);
    const zip = await read(P);
    await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3);
    const cutting = await read(P);
    await P.evaluate(() => window.orbiflow.setDecompose(false)); await go(P, 'k=3333&tab=surface');
    const unf = await read(P);
    await ctx.close();
    const { ctx: tc, page: T } = await openBare(contextOf(pickDevices('pixel-9')[0]), 'k=3333&tab=surface&toy=1');
    await rest(T);
    const toy = await read(T);
    await tc.close();
    ok(good(zip, 'Zip it up!', 'zip') && !cutting.seen && good(unf, 'Unfold!', 'unf') && good(toy, 'Unfold!', 'unf'), 'where Zip it up is the view he chose last the key says "Zip it up!", with the zipper; with the scissors on it is away; and the one-screen page of a phone has it in the same place',
      JSON.stringify({ zip: zip.says, cutting: cutting.seen, unf: unf.says, toy: [toy.says, toy.top, toy.side, toy.near] }));
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
