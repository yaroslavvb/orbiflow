import { section, ok, waitFrames, settled, open, state, mainTab, rest, discAt } from '../harness.mjs';

section('a phone', async () => {
  // (its surface is named: a page at its bare address opens in ∗642 since Tue 15 Dec 2026, where nothing is to be cut, and this section broke off at Cut)
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'a phone: nothing sticks out sideways');
  ok(await page.evaluate(() => { const r = document.getElementById('cut').getBoundingClientRect(); return r.height >= 36 && r.width >= 60; }), 'a phone: Cut is large enough to tap');
  // (a phone shows the main picture only: the surface is looked at under its tab)
  await mainTab(page, 'surface');
  await page.locator('#c3').scrollIntoViewIfNeeded(); await waitFrames(page, 2);
  const c3Gutter = await page.evaluate(() => {
    const r = document.getElementById('c3').getBoundingClientRect();
    const midY = Math.max(20, Math.min(window.innerHeight - 20, r.top + r.height * 0.5));
    const el = document.elementFromPoint(window.innerWidth - 20, midY);
    return { gap: Math.round(window.innerWidth - r.right), hitsCanvas: !!(el && (el.tagName === 'CANVAS' || el.closest('.stage'))) };
  });
  await mainTab(page, 'pattern');
  await page.locator('#c2').scrollIntoViewIfNeeded(); await waitFrames(page, 2);
  const c2Gutter = await page.evaluate(() => {
    const r = document.getElementById('c2').getBoundingClientRect();
    const midY = Math.max(20, Math.min(window.innerHeight - 20, r.top + r.height * 0.5));
    const el = document.elementFromPoint(window.innerWidth - 20, midY);
    return { gap: Math.round(window.innerWidth - r.right), hitsCanvas: !!(el && (el.tagName === 'CANVAS' || el.closest('.stage'))) };
  });
  // (His note of Wed 2 Dec 2026, from the Pixel 10: "it was too hard to scroll, so the area on the right, the strip for
  // scrolling, should be wider, maybe another 50% wider": 60 px, from 40. And of the evening of Thu 3 Dec 2026: "You can
  // get rid of the scroll thing on the right since everything fits on a single window. I don't need to scroll in. No
  // phone anymore." So this page has no strip: the picture reaches the page's edge.)
  ok(c3Gutter.gap >= 8 && c3Gutter.gap <= 14 && c3Gutter.hitsCanvas && c2Gutter.gap >= 8 && c2Gutter.gap <= 14 && c2Gutter.hitsCanvas, 'a phone: no strip to scroll by any more, right of the main picture (the pattern, and the surface under its tab): the picture reaches the page\'s edge, 50 px further than it did', `(#c3=${c3Gutter.gap}px, #c2=${c2Gutter.gap}px from the screen's edge)`);
  const a = await discAt(page, 0), b = await discAt(page, 1);
  await page.touchscreen.tap(a[0], a[1]); await page.touchscreen.tap(b[0], b[1]);
  ok((await state(page)).sel.join() === 'f0,f1', 'a phone: two taps choose two features');
  await page.locator('#cut').scrollIntoViewIfNeeded(); await page.tap('#cut'); await settled(page);
  ok((await state(page)).cuts.length === 1, 'a phone: Cut cuts');
  await ctx.close();
  // Each picture keeps where it lies on the page, so that no layout is read while a hand moves
  {
    const tall = { viewport: { width: 390, height: 2200 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
    const { ctx: tc, page: T } = await open(tall, 'k=234567&tab=surface', true);
    const { ctx: pc, page: P } = await open(tall, 'k=234567', true);
    const top3 = () => T.evaluate(() => ({ c: document.getElementById('c3').getBoundingClientRect().top, kept: window.orbiflow.stage.rect().top, y: window.scrollY }));
    const top2 = () => P.evaluate(() => ({ c: document.getElementById('c2').getBoundingClientRect().top, kept: window.orbiflow.disc.rect().top, y: window.scrollY }));
    const threeCuts = async (pg) => {
      for (let i = 0; i < 3; i++) {
        await pg.evaluate(() => { const st = window.orbiflow.state(), open = st.pieces.find((p) => p.ends.length >= 4), item = (e) => (e.f !== undefined ? { f: e.f } : { c: e.c }); window.orbiflow.choose(null); window.orbiflow.choose(item(open.ends[0])); window.orbiflow.choose(item(open.ends[1])); });
        await pg.evaluate(() => window.orbiflow.cut());
        await settled(pg);
      }
      await pg.evaluate(() => window.orbiflow.choose(null));
      await waitFrames(pg, 2);
    };
    const rowH = (pg) => pg.evaluate(() => document.getElementById('feats').getBoundingClientRect().height);
    const h0 = await rowH(P);
    { const ts = await state(T); ok(ts.main === 'surface' && !ts.settling && !ts.moving, 'a phone with the surface in front: the pattern nobody sees is not waited for (the page is at rest)'); }
    const a0 = await top3(); await threeCuts(T); const a1 = await top3();
    const b0 = await top2(); await threeCuts(P); const b1 = await top2(), h1 = await rowH(P);
    // (Since his note of Sun 6 Dec 2026, 16:58, a phone that cuts has its page on one screen: the chips keep to their
    // one row, which slides sideways. Until then three cuts made the row take another line, under the picture.)
    ok(Math.abs(h1 - h0) < 0.6 && (await state(P)).toy && Math.abs(a1.c - a0.c) < 0.6 && Math.abs(b1.c - b0.c) < 0.6 && a1.y === 0 && b1.y === 0, 'a phone: three cuts, and the row of chips, nine of them now, keeps to its one line; the main picture, the surface or the pattern, stays where it is', `(the row ${Math.round(h0)} px tall, then ${Math.round(h1)}; the surface ${Math.round(a1.c - a0.c)} px lower, the pattern ${Math.round(b1.c - b0.c)})`);
    // (The line under the field, below. On a phone that cuts it comes up over the page and pushes nothing; since the
    // page was looked over on Mon 7 Dec 2026 it does so on the full page too. The two windows are made 620 px wide, a
    // small tablet's, where the page is the full one: the line comes up and the picture stays. What was asked here
    // before, that a picture which does go lower knows where it lies, is asked of the field's row made 40 px taller
    // by hand: how tall that row is, is what the page watches.)
    for (const pg of [T, P]) { await pg.setViewportSize({ width: 620, height: 2200 }); await waitFrames(pg, 6); await rest(pg); }
    const a1w = await top3(), b1w = await top2();
    // (What moved the picture here with no scroll and no resize was the paragraph under the title, which a "?" opened.
    // On the evening of Thu 3 Dec 2026 the "?" went with its paragraph: "I probably don't need the question mark next
    // to the toy". What is left to move it is the line under the field that says why a surface is refused: 23*f is
    // typed, which places a funnel after a mirror.)
    // (it is there for as long as the hand is at the field, since Wed 30 Dec 2026, and goes with it)
    const said = (pg) => pg.evaluate(() => { const e = document.getElementById('custom-pop'); return !e.hidden && e.textContent.trim().length > 0; });
    for (const pg of [T, P]) { await pg.fill('#custom-in', '23*f'); await pg.waitForFunction(() => { const e = document.getElementById('custom-pop'); return !!e && !e.hidden && e.textContent.trim().length > 0; }); await waitFrames(pg, 2); }
    { const a2p = await top3(), b2p = await top2();
      ok(Math.abs(a2p.c - a1w.c) < 0.6 && Math.abs(b2p.c - b1w.c) < 0.6 && a2p.y === 0 && b2p.y === 0 && (await state(T)).sig === '234567' && (await state(P)).sig === '234567', 'a touch window 620 px wide, the scissors on: the line under the field comes up (23*f is refused) over the page, and the main picture, the surface or the pattern, stays where it is', `(the surface ${Math.round(a2p.c - a1w.c)} px lower, the pattern ${Math.round(b2p.c - b1w.c)}; nothing scrolled)`); }
    for (const pg of [T, P]) { await pg.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }); await waitFrames(pg, 2); }
    { const a3p = await top3(), b3p = await top2(); ok(!(await said(T)) && !(await said(P)) && Math.abs(a3p.c - a1w.c) < 0.6 && Math.abs(b3p.c - b1w.c) < 0.6 && (await T.inputValue('#custom-in')).replace('∗', '*') === '23*f', 'and it goes as the field is left, with what was typed left as it is, and the picture stays where it is'); }
    for (const pg of [T, P]) { await pg.evaluate(() => { const b = document.getElementById('ctrl-bar'); b.style.minHeight = (b.getBoundingClientRect().height + 40) + 'px'; }); await waitFrames(pg, 3); }
    const a2 = await top3(), shift = Math.round(a2.c - a1w.c), b2 = await top2(), shift2 = Math.round(b2.c - b1w.c);
    ok(shift > 12 && shift2 > 12 && a2.y === 0 && b2.y === 0 && Math.abs(a2.kept - a2.c) < 0.6 && Math.abs(b2.kept - b2.c) < 0.6, 'the field\'s row is made 40 px taller, with no scroll and no resize: the main picture, the surface or the pattern, knows it now lies lower', `(the surface ${shift} px lower, the pattern ${shift2}; nothing scrolled)`);
    const spot = await T.evaluate((dy) => {
      const S = window.orbiflow.stage, b = S.canvas.getBoundingClientRect(), key = (e) => (e ? e.key : null);
      for (let y = 30; y < b.height - 30; y += 6) for (let x = 30; x < b.width - 30; x += 6) {
        const k = key(S.pick(x, y));
        if (!k || [[-5, 0], [5, 0], [0, -5], [0, 5]].some(([u, v]) => key(S.pick(x + u, y + v)) !== k)) continue;
        if (key(S.pick(x, y - dy)) === k || key(S.pick(x, y + dy)) === k) continue;
        if (document.elementFromPoint(b.left + x, b.top + y) !== S.canvas) continue;
        return { x: b.left + x, y: b.top + y, k };
      }
      return null;
    }, shift);
    if (spot) {
      await T.touchscreen.tap(spot.x, spot.y); await waitFrames(T, 2);
      const got = (await state(T)).sel.join();
      await T.evaluate(() => { window.orbiflow.choose(null); window.dispatchEvent(new Event('scroll')); });
      await T.waitForTimeout(500);                                          // (two taps on one place within a third of a second are a zoom: src/two-taps.js)
      await T.touchscreen.tap(spot.x, spot.y); await waitFrames(T, 2);
      const want = (await state(T)).sel.join();
      ok(want !== '' && got === want, 'a phone: a tap on the figure then chooses what is under the finger', `(${got || 'nothing'}; under the finger ${want || 'nothing'})`);
    } else ok(false, 'a phone: a place on the figure to tap after the line under the field came up');
    const at = await discAt(P, 0);
    await P.touchscreen.tap(at[0], at[1]); await waitFrames(P, 2);
    ok((await state(P)).sel.join() === 'f0', 'a phone: and a tap on a cone point of the pattern chooses it', `(${(await state(P)).sel.join() || 'nothing'})`);
    await tc.close(); await pc.close();
  }
  {
    const K = (await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=33*23&tab=surface')).page;
    await waitFrames(K, 2);
    const fit = await K.evaluate(() => {
      const S = window.orbiflow.stage, s = S.canvas.getBoundingClientRect(), labels = [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.textContent.trim());
      const out = labels.filter((el) => { const r = el.getBoundingClientRect(); return r.left < s.left + 1 || r.right > s.right - 1 || r.top < s.top + 1 || r.bottom > s.bottom - 1; }).map((el) => el.textContent);
      // (with the scissors on the figure is the shape that they cut, crown and all: how near it comes to the edge is told by its points. Until Thu 24 Dec 2026 it was a ball with a cup on it, and
      // the top of the cup was asked for)
      const { pos, n } = S.pose.named.shade(), at = Array.from({ length: n }, (_, i) => S.project([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]));
      const room = Math.min(...at.map((q) => (q ? Math.min(q.x, q.y, s.width - q.x, s.height - q.y) : -Infinity)));
      return { n: labels.length, out, room, crown: labels.some((el) => el.style.visibility !== 'hidden' && el.textContent.trim() === '∗23') };
    });
    ok(fit.n >= 3 && fit.out.length === 0 && fit.crown && fit.room > 12, 'a phone, 33*23: the whole figure is in view as the page opens on its tab, its crown and the crown\'s name too', `(${fit.n} names, ${fit.out.length} of them over the edge; the figure ${Math.round(fit.room)} px from it)`);
    await K.context().close();
  }
}, 14);
