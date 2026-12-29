import { section, errors, ok, waitFrames, aboutRest, open, state, rest } from '../harness.mjs';

// ---- his notes of Sat 5 Dec 2026, in the afternoon: the ⓘ's corner, and its sheet
// 15:57: "When I switch between the surface and the orbit fold view, the pattern and the surface view, the
// information button jumps. Uh, I think the I button should remain in the bottom right corner". The scissors come to
// the bar with the Surface tab and go with it, and they stood after the ⓘ, which a key's width therefore moved. The ⓘ
// is the bar's last key now, and the scissors stand before it. (Since his note of Thu 24 Dec 2026, 11:03, "I need a better
// location for the cut button, so I can always activate it", they stand before all the others, and their place stays empty
// where they are not offered.)
// 15:36 (after 15:32, which it takes back): "when I navigate in the catalog, it already updates the one, but currently
// I don't see it. Can you make the catalog pane slightly translucent so I can see, uh, it being rendered underneath?"
// The pane is the ⓘ's sheet: its cards are browsed without the page changing, and "Show ... on the page" on one of
// them puts that surface up while the sheet stays up, over the picture. Its ground lets the picture through; its
// words and keys keep their ink.
section('his notes of Sat 5 Dec 2026, afternoon: the ⓘ in its corner, its sheet seen through', async () => {
  const err0 = errors.length;
  const boxOf = (pg) => pg.evaluate(() => {
    const b = document.getElementById('info-btn'), r = b.getBoundingClientRect(), bar = document.querySelector('.win-bar').getBoundingClientRect();
    const kids = [...document.querySelectorAll('.win-bar .tabs, .win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true }));
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), s = window.orbiflow.state();
    return { l: r.left - bar.left, t: r.top - bar.top, x: r.left, w: r.width, end: bar.right - r.right, last: kids[kids.length - 1] === b, order: kids.filter((el) => el.id !== 'print-tc').map((el) => el.id || 'tabs').join(' '), hit: !!at && !!at.closest('#info-btn'), main: s.main, dec: s.dec };
  });
  const apart = (p, q) => Math.hypot(p.l - q.l, p.t - q.t);
  for (const [name, opts, how] of [
    ['on a desk (1440 by 900)', { viewport: { width: 1440, height: 900 } }, 'click'],
    ['on a phone (390 by 844)', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'tap'],
    ['at 320 px, where the icons have a line of their own', { viewport: { width: 320, height: 720 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'tap'],
  ]) {
    const { ctx, page: P } = await open(opts, 'k=33333', true, true);
    await rest(P);
    const a = await boxOf(P);                                                // the pattern
    await P[how]('#tab-surface'); await rest(P);
    const b = await boxOf(P);                                                // the Surface: the scissors have come
    await P[how]('#dec'); await rest(P);
    const c = await boxOf(P);                                                // the Surface, cutting
    await P[how]('#tab-pattern'); await rest(P);
    const d = await boxOf(P);                                                // the pattern, cutting: the scissors stay
    await P[how]('#dec'); await rest(P);
    const e = await boxOf(P);                                                // the pattern again
    const all = [a, b, c, d, e];
    // (in the bar the ⓘ never moves; on the screen it does not move when a tab is pressed: a to b, c to d. A wide
    // screen lays the two pictures side by side while the cutting is on, and there the whole window moves, b to c)
    const inBar = Math.max(...all.map((x) => apart(x, a))), tab = Math.max(Math.abs(a.x - b.x), Math.abs(c.x - d.x), Math.abs(a.x - e.x));
    ok(inBar < 0.6 && tab < 0.6 && all.every((x) => x.last && x.hit && x.end >= 0 && x.end < 12 && x.w >= 30) && a.main === 'pattern' && b.main === 'surface' && c.dec && d.dec && d.main === 'pattern' && !e.dec && /^tabs dec .*info-btn$/.test(b.order) && /^tabs dec .*info-btn$/.test(d.order) && !/dec/.test(a.order),
      `${name} the ⓘ keeps the far corner of the bar under the picture: a tap on the Surface tab or the Pattern tab does not move it, with the scissors pressed or not; it is the bar's last key each time, and the scissors come and go before it (his note of 15:57)`,
      `(moved in the bar ${inBar.toFixed(2)} px at most, on the screen at a tab ${tab.toFixed(2)}; ${Math.round(a.end)} px from the bar's end; the Surface's bar: ${b.order})`);
    await ctx.close();
  }
  // the keys follow what is seen: Tab goes from the scissors to the ⓘ, by the keys between them
  {
    const { ctx, page: D } = await open({ viewport: { width: 1100, height: 800 } }, 'k=33333', true, true);
    await rest(D);
    await D.click('#tab-surface'); await rest(D);
    const seen = await D.evaluate(() => [...document.querySelectorAll('.win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true })).sort((p, q) => p.getBoundingClientRect().left - q.getBoundingClientRect().left).map((el) => el.id).join(' '));
    await D.focus('#dec');
    const by = ['dec'];
    while (by.length < 6 && by[by.length - 1] !== 'info-btn') { await D.keyboard.press('Tab'); by.push(await D.evaluate(() => document.activeElement && document.activeElement.id)); }
    ok(by.join(' ') === seen && /^dec .*info-btn$/.test(seen), 'with the keys, Tab goes from the scissors on to the ⓘ: the order of the keys is the order they stand in', `(by ${by.join(', ')}; seen: ${seen})`);
    await ctx.close();
  }
  // the sheet, seen through. The picture is hidden and shown again under the open sheet, and the part of the screen
  // that is both sheet and picture is photographed each time: what differs is what the sheet lets through.
  const through = async (pg) => {
    const clip = await pg.evaluate(() => {
      const s = document.querySelector('.about-sheet').getBoundingClientRect(), m = document.getElementById('slot-main').getBoundingClientRect();
      const x0 = Math.max(s.left, m.left) + 26, x1 = Math.min(s.right, m.right) - 26, y0 = Math.max(s.top, m.top) + 26, y1 = Math.min(s.bottom, m.bottom) - 26;
      return x1 - x0 > 60 && y1 - y0 > 60 ? { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) } : null;
    });
    if (!clip) return { area: 0, mean: 0, share: 0 };
    const shot = async () => (await pg.screenshot({ clip })).toString('base64');
    const shown = await shot();
    await pg.evaluate(() => { document.getElementById('slot-main').style.visibility = 'hidden'; }); await waitFrames(pg, 2);
    const hidden = await shot();
    await pg.evaluate(() => { document.getElementById('slot-main').style.visibility = ''; }); await waitFrames(pg, 2);
    return pg.evaluate(async ([a, b, area]) => {
      const px = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, cv.width, cv.height).data; };
      const p = await px(a), q = await px(b);
      let sum = 0, n = 0, seen = 0;
      for (let i = 0; i < p.length; i += 4) { const d = (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; sum += d; n++; if (d > 4) seen++; }
      return { area, mean: sum / n, share: seen / n };
    }, [shown, hidden, clip.width * clip.height]);
  };
  const glass = (pg) => pg.evaluate(() => {
    const sheet = document.querySelector('.about-sheet'), dlg = document.getElementById('about'), cs = getComputedStyle(dlg);
    const alpha = (v) => { const m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return 1; const p = m[1].split(/[,\/\s]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
    const word = sheet.querySelector('#about-name') || sheet.querySelector('h2'), wc = word ? getComputedStyle(word) : null;
    return { top: alpha(cs.getPropertyValue('--a-top-g')), low: alpha(cs.getPropertyValue('--a-low-g')), card: alpha(cs.getPropertyValue('--a-card-g')), dim: alpha(cs.backgroundColor), blur: getComputedStyle(sheet).backdropFilter || 'none', ink: wc ? alpha(wc.color) : 0, opacity: +getComputedStyle(sheet).opacity, book: alpha(getComputedStyle(document.querySelector('.famous')).getPropertyValue('--f-top')) };
  });
  for (const [name, opts, how, hsh] of [
    ['on a desk by night', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }, 'click', 'k=*632'],
    ['on a desk by day', { viewport: { width: 1440, height: 900 }, colorScheme: 'light' }, 'click', 'k=*632&theme=light'],
    ['on a phone by night', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, 'tap', 'k=*632'],
  ]) {
    const { ctx, page: P } = await open(opts, hsh, true, true);
    await rest(P);
    await P[how]('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 2); await aboutRest(P);
    const g = await glass(P), t = await through(P);
    ok(g.top > 0.6 && g.top < 0.95 && g.low > 0.6 && g.low < 0.95 && g.dim < 0.3 && g.opacity === 1 && g.ink === 1 && /none/.test(g.blur) && t.area > 20000 && t.mean > 0.8 && t.mean < 45 && t.share > 0.05,
      `${name} the ⓘ's sheet is a little translucent: the pattern shows through its ground, faintly, where the sheet lies over the picture; its words keep their whole ink and nothing is blurred (his note of 15:36)`,
      `(the ground's alpha ${g.top} to ${g.low}, the dimmed page ${g.dim}; over ${Math.round(t.area / 1000)} thousand px of sheet over picture, hiding the picture changes a pixel by ${t.mean.toFixed(1)} of 255 on average, and ${Math.round(100 * t.share)} % of them by more than 4)`);
    // his note of 23:40 that evening: "it's a little too translucent. So make it ... less translucent". The ground
    // was 0.74 by night and 0.78 by day, and its cards 0.60 and 0.64 over that
    ok(g.top >= 0.85 && g.top <= 0.93 && g.low >= 0.85 && g.low <= 0.93 && g.card >= 0.72 && g.card < g.top,
      `${name} and less of it than there was: the ground lets through an eighth of the picture or so, where it let a quarter, and the sheet's own cards less again (his note of 23:40: "it's a little too translucent")`,
      `(the ground's alpha ${g.top}, where it was ${/night/.test(name) ? 0.74 : 0.78}; the cards' ${g.card} over that, where it was ${/night/.test(name) ? '0.60' : 0.64}; a pixel changes by ${t.mean.toFixed(1)} of 255)`);
    if (/desk by night/.test(name)) {
      // a relative's card, and "Show ... on the page" on it: that surface goes up, the sheet stays, and it is seen
      // through the sheet as the first was
      const was = (await state(P)).sig;
      const key = P.locator('#about-body .ab-kinkey[data-go]').first();
      const to = await key.getAttribute('data-go');
      await key.click(); await waitFrames(P, 2); await aboutRest(P);
      const mid = (await state(P)).sig, label = (await P.locator('#about .ab-show[data-show]').textContent()) || '';
      await P.click('#about .ab-show[data-show]'); await P.waitForFunction((s) => window.orbiflow.state().sig !== s, was); await rest(P); await aboutRest(P);
      const st = await state(P), t2 = await through(P);
      ok(mid === was && /^Show .+ on the page$/.test(label) && st.info === true && st.sig !== was && t2.area > 20000 && t2.mean > 0.8 && t2.share > 0.05, 'a relative\'s card is read with the page as it was; "Show ... on the page" on it puts its surface up while the sheet stays, and that surface is seen through the sheet', `(${was} to ${st.sig}, by the card ${to} and its key "${label}"; hiding the picture changes a pixel by ${t2.mean.toFixed(1)} of 255 on average, ${Math.round(100 * t2.share)} % of them by more than 4)`);
      ok(g.book === 1, 'the book of the famous ones is as it was, not translucent: a key of it puts its surface up and the book goes away', `(alpha ${g.book})`);
    }
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 8);
