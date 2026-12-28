import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

// -- his note of Mon 7 Dec 2026, 16:54: "the question mark now is in charge of surfaces, but the icon is wrong. You
// should use the same icon you used for the surface selection before. Uh, so just reuse the icon. I think it, it
// reflects the current, the current, uh, thing. So it should be, uh, it should be used down there." The key under
// the picture chooses the view since his note of 11:29 that day, and was a question mark; the key it replaced at
// the top showed the view in front. The key shows that drawing now, and its name says the view.
section('his note of Mon 7 Dec 2026, 16:54: the key under the picture shows the view in front, in the drawing the key at the top had for it', async () => {
  const key = (pg) => pg.evaluate(() => {
    const k = document.getElementById('views-key'), store = document.getElementById('chart-btn'), v = window.orbiflow.views();
    const seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const pic = k.querySelector('.views-keyic svg'), q = k.querySelector('.views-q');
    const want = store.querySelector('.ic-' + (v.family === 'frieze' && v.now === 'plane' ? 'strip' : v.now));
    const kb = k.getBoundingClientRect(), b = pic ? pic.getBoundingClientRect() : null;
    return {
      now: v.now, family: v.family, there: seen(k) && !k.disabled, open: v.open,
      pic: seen(pic), pics: k.querySelectorAll('.views-keyic svg').length, q: seen(q),
      same: !!pic && !!want && pic.innerHTML === want.innerHTML && pic.getAttribute('viewBox') === want.getAttribute('viewBox'),
      w: b ? b.width : 0, h: b ? b.height : 0,
      off: b ? Math.hypot(b.left + b.width / 2 - kb.left - kb.width / 2, b.top + b.height / 2 - kb.top - kb.height / 2) : 99,
      ink: pic ? getComputedStyle(pic).stroke : '', color: getComputedStyle(k).color,
      label: k.getAttribute('aria-label') || '', title: k.title || '',
      ids: v.rows.map((r) => r.id), names: Object.fromEntries(v.rows.map((r) => [r.id, r.name])),
    };
  });
  const up = (pg) => pg.waitForFunction(() => { const v = window.orbiflow.views(); return v.open && !v.sliding; }, null, { timeout: 4000 }).catch(() => null);
  const shows = (a, id) => a.there && a.now === id && a.pic && a.pics === 1 && !a.q && a.same;
  // (the key's name was a sentence, "The views of the pattern: … is in front; choose one …", until his note of Thu 10 Dec
  //  2026, 12:44: "I just need the, labels, like Poincaré disk. Drop the description")
  // (which views there are, and which is in front as the page opens, is the page's own list to say. Klein's disc went out of
  //  it, to the view's card, on Sun 20 Dec 2026: his note of 11:24, "the log radial disc should replace the Klein disc". This
  //  section went on looking for its line, and stopped there)
  for (const [name, view, sig, least] of [
    ['a desk', { viewport: { width: 1280, height: 860 } }, '333', 3],
    ['a phone of 390 by 844', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '3333', 3],
    ['a phone of 320 by 720', { viewport: { width: 320, height: 720 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '532', 3],
    ['a phone, a frieze', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '22i', 2],
    ['a desk, a rosette', { viewport: { width: 1280, height: 860 } }, '5.', 2],
  ]) {
    const { ctx, page: P } = await openBare(view, 'k=' + sig + '&print=chain');
    await rest(P);
    const a = await key(P), first = a.now;
    ok(shows(a, first) && Math.abs(a.w - 21) < 0.6 && Math.abs(a.h - 21) < 0.6 && a.off < 1 && a.ink === a.color,
      `${name}, ${sig}: as the page opens the key under the picture shows the drawing of the view in front, the one the key at the top had, and no question mark; it stands in the key's middle, in the key's ink`,
      `(${a.now}: ${a.pic ? Math.round(a.w) + ' px, ' + a.off.toFixed(1) + ' px off the middle' : 'no drawing'}${a.q ? '; the question mark shows' : ''}${a.same ? '' : '; not that drawing'})`);
    if (view.hasTouch) await P.tap('#views-key'); else await P.click('#views-key');
    await up(P); await waitFrames(P, 3);
    const b = await key(P), nm = b.names[first] || '';
    ok(b.open && b.ids.includes(first) && nm.length > 3 && b.label === 'View: ' + nm && b.title === nm && shows(b, first),
      `${name}: the key's name says which view is in front, and no more; a press opens the views as before`, `("${b.label}")`);
    const went = [];
    for (const id of b.ids.filter((v) => v !== first)) {
      if (view.hasTouch) await P.tap(`#views-rows .views-row[data-view="${id}"]`); else await P.click(`#views-rows .views-row[data-view="${id}"]`);
      await rest(P);
      const c = await key(P);
      went.push({ id, ok: shows(c, id) && c.label === 'View: ' + (c.names[id] || '?') && Math.abs(c.w - 21) < 0.6 && c.off < 1 });
    }
    await P.keyboard.press('Escape'); await waitFrames(P, 4);
    const d = await key(P);
    ok(b.ids.length >= least && went.length === b.ids.length - 1 && went.every((x) => x.ok) && shows(d, went[went.length - 1].id),
      `${name}: each view of the list, put in front, is the one the key shows and names, and it keeps it when the views are put away`,
      `(${went.map((x) => x.id + (x.ok ? '' : ' NOT')).join(', ')}; shut: ${d.now})`);
    await ctx.close();
  }
  // an address that names a view; another surface; a surface without views; the two schemes
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, 'k=3333&chart=klein&print=jets');
    await rest(P);
    const a = await key(P);
    ok(shows(a, 'klein') && /Klein/.test(a.label), 'an address that names a view (3333 in the Klein disc, in the Jets): the key shows it as the page opens', `(${a.now}; "${a.label}")`);
    await P.fill('#custom-in', '532'); await P.keyboard.press('Enter'); await rest(P);
    const b = await key(P);
    ok(shows(b, 'globe') && /Globe/i.test(b.label), '... another surface typed (532): the key shows that surface\'s view, the globe', `(${b.now}; "${b.label}")`);
    await P.fill('#custom-in', '23'); await P.keyboard.press('Enter'); await rest(P);
    const c = await key(P);
    await P.fill('#custom-in', '22i'); await P.keyboard.press('Enter'); await rest(P);
    const d = await key(P);
    ok(!c.there && shows(d, 'plane'), '... a bad orbifold has no views and no key; a frieze typed after it has its strip\'s drawing in the key', `(23: ${c.there ? 'the key is there' : 'no key'}; 22∞: ${d.now})`);
    await ctx.close();
  }
  {
    const inks = [];
    for (const scheme of ['light', 'dark']) {
      // (the page is dark whatever the device asks for, and light where its address says so: his notes of Fri 4 Dec 2026,
      //  20:13, and Mon 7 Dec, 21:16, and his words of Fri 11 Dec, 14:26, "it's showing us a white background, which is wrong")
      const { ctx: cx, page: P } = await openBare({ viewport: { width: 1280, height: 860 }, colorScheme: scheme }, 'k=333&print=chain' + (scheme === 'light' ? '&theme=light' : ''));
      await rest(P);
      const a = await key(P);
      const lum = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c); return m ? (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 : -1; };
      inks.push({ scheme, ok: shows(a, 'plane') && a.ink === a.color, lum: lum(a.ink) });
      await cx.close();
    }
    ok(inks.every((x) => x.ok) && inks[0].lum < 0.5 && inks[1].lum > 0.5, 'on a light page and on a dark one the drawing is in the key\'s ink: dark on light, light on dark', `(${inks.map((x) => `${x.scheme}: ${x.lum.toFixed(2)}`).join('; ')})`);
  }
}, 10);
