import { section, ok, open, state, rest, discAt, named } from '../harness.mjs';

// ---- the scissors and the names (his note of the evening of Thu 3 Dec 2026: "The cut icon can move to the end in
// the bottom controls, and the Fenchel Nielsen at the top, it can be removed. So have just one instance of the icon.
// I think we're gradually refactoring this to a general or default atlas, so cutting is a secondary functionality.")
// And his ask of Fri 4 Dec 2026: "the "cut" button should be hidden and only appear when the "Surface" tab is
// active". The bar of the pattern is the print and the ⓘ, the bar of the Surface the scissors and the ⓘ. What goes
// is the button, not the cutting: pressed on the Surface, it stays on when the pattern is looked at again.
// (The bar of the Surface has the print's key too since the figure wears the print, 22 Dec 2026.)
// And his note of the same day, 14:18: "if I activate cutting and switch back to pattern, there is no way to turn it
// off from that view. So I think when I'm in the cutting view, it should appear in both the pattern and the surface
// views. Whereas, when the cutting is not activated, the pattern should not have it normally." While the cutting is
// on the scissors are in the pattern's bar too, pressed, and are let go there.
// And his notes of Sun 13 Dec 2026, 08:20 ("I'll have layers, views, colors, and then information"), and Thu 24 Dec, 11:03 ("the
// cut button disappears and is replaced by the layers. I need a better location for the cut button, so I can always activate it"):
// the scissors are the first of the icons and no more the last but the ⓘ, at one place on both tabs. Where they are not offered
// they are out of sight, and the place is empty: no other key comes to stand in it.
section('the scissors and the names', async () => {
  const phone = { viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const seen = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  const barOf = (pg) => pg.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), up = (el) => el.checkVisibility({ visibilityProperty: true }), d = r('#dec'), bar = r('.win-bar'), tabs = r('.win-bar .tabs'), b = document.getElementById('dec'), kids = [...document.querySelectorAll('.win-bar .tabs, .win-bar .btn-icon')].filter(up);
    const at = document.elementFromPoint(d.left + d.width / 2, d.top + d.height / 2);
    const inf = r('#info-btn');
    return { next: r('#print-pick').left - d.right, place: [d.left, d.top], iEnd: bar.right - inf.right, after: tabs.right <= d.left + 1, first: kids[1] === b && kids[kids.length - 1].id === 'info-btn', order: kids.filter((el) => el.id !== 'print-tc').map((el) => el.id || 'tabs').join(' '), inBar: d.top >= bar.top && d.bottom <= bar.bottom + 0.5, size: [d.width, d.height], seen: up(b), hit: !!at && !!at.closest('#dec'), svg: !!b.querySelector('svg'), text: b.textContent.trim(), label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), word: /Decompose/.test(document.querySelector('.win-bar').textContent), pairs: document.querySelectorAll('.btn-scissors').length, top: !!document.getElementById('dec-top'), head: [...document.querySelectorAll('.title-row > *')].filter((el) => !el.classList.contains('head-gap') && el.getBoundingClientRect().width > 0).map((el) => el.id || el.tagName.toLowerCase()).join(' '), flow: document.documentElement.scrollWidth <= window.innerWidth, main: window.orbiflow.state().main, dec: window.orbiflow.state().dec }; });
  const twoUp = (pg) => pg.evaluate(() => ['c2', 'c3'].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 50 && r.right > 0 && r.left < window.innerWidth; }));
  const { ctx: xc, page: P } = await open(phone, 'k=33333', true, true);
  await rest(P);
  const namesUp = () => P.evaluate(() => window.orbiflow.names().filter((t) => t.goal > 0).length);
  let g = await barOf(P);
  const kept = g.place;
  ok(g.main === 'pattern' && g.order === 'tabs print-pick views-key info-btn' && !g.seen && !g.hit && !g.word && g.pressed === 'false' && g.flow, 'while the pattern is the picture there are no scissors in the bar under it: its icons are the print, the views\' key and the ⓘ', `(the bar: ${g.order})`);
  ok(g.pairs === 1 && !g.top && g.head === 'h1', 'and the page has one pair, in that bar: none after the title any more', `(the title's row: ${g.head})`);
  ok((await namesUp()) === 0, 'until it is pressed the pattern carries no names');
  await P.tap('#tab-surface'); await rest(P);
  g = await barOf(P);
  ok(g.main === 'surface' && Math.hypot(g.place[0] - kept[0], g.place[1] - kept[1]) < 1 && g.next >= 0 && g.next < 12 && g.iEnd >= 0 && g.iEnd < 12 && g.after && g.first && g.order === 'tabs dec print-pick info-btn' && g.inBar && g.size[0] >= 30 && g.size[1] >= 36 && g.hit && g.svg && g.text === '' && !g.word && /^Cut the surface/.test(g.label) && g.pressed === 'false' && g.flow, 'a tap on the Surface tab brings a pair of scissors to the bar, to the place that was left empty for them there, the first of its icons (the last but the ⓘ until his note of Thu 24 Dec 2026, 11:03), with its name for a reader; the ⓘ keeps the corner', `(${Math.round(g.next)} px from the next key, the ⓘ ${Math.round(g.iEnd)} px from the bar's right; ${Math.round(g.size[0])} by ${Math.round(g.size[1])} px; the bar: ${g.order})`);
  ok((await named(P)) === '' && (await P.locator('#labels3 .fig-label.is-cut').count()) === 0, 'the figure carries no names yet either');
  await P.tap('#dec'); await rest(P);
  let st = await state(P);
  g = await barOf(P);
  ok(st.dec && g.pressed === 'true' && /[&]dec=1/.test(st.address), 'the scissors turn the cutting on: they show it, and the address says so', `(${st.address})`);
  ok((await named(P)) === 'P3 Q3 R3 S3 T3', 'now the figure names its cone points', `(${await named(P)})`);
  await P.tap('#tab-pattern'); await rest(P);
  g = await barOf(P); st = await state(P);
  ok((await namesUp()) === 5 && st.dec && g.dec && g.pressed === 'true' && g.order === 'tabs dec print-pick views-key info-btn' && g.seen && g.first && g.hit && g.inBar && g.next >= 0 && g.next < 12 && g.flow && (await seen(P, '#feats')) && (await seen(P, '#cut')) && /[&]dec=1/.test(st.address) && !/tab=/.test(st.address), 'back on the pattern the cutting is still on: the pattern names its cone points too, the features to tap and Cut are there; and the scissors are in its bar too, pressed (his note of Fri 4 Dec 2026, 14:18), the first of its icons as on the Surface', `(${await namesUp()} names; the bar: ${g.order}; ${st.address})`);
  {
    const a = await discAt(P, 0), b = await discAt(P, 1);
    await P.touchscreen.tap(a[0], a[1]); await P.touchscreen.tap(b[0], b[1]); await P.waitForFunction(() => window.orbiflow.state().sel.join() === 'f0,f1');
    await P.tap('#cut'); await rest(P);
    st = await state(P);
    ok(st.cuts.length === 1 && st.main === 'pattern' && (await seen(P, '.card .card-pick')) && (await seen(P, '.card .row')), 'and the surface is cut there as before: two taps in the pattern, then Cut', `(${st.cuts.length} cut)`);
  }
  const cutAddr = st.address;
  await P.tap('#tab-surface'); await rest(P);
  g = await barOf(P);
  ok(g.order === 'tabs dec print-pick info-btn' && g.pressed === 'true' && g.first && g.hit, 'on the Surface tab again they stand in the bar, pressed');
  await P.tap('#dec'); await rest(P);
  await P.tap('#tab-pattern'); await rest(P);
  st = await state(P);
  ok(!st.dec && (await namesUp()) === 0 && st.cuts.length === 1 && !(await seen(P, '#feats')), 'pressed again there, they turn the cutting off, and the names go from the pattern too (the cut that was made stays)');
  {
    // (the keyboard: scissors that are not in the bar are not a stop of the Tab key, and take no focus)
    const k = await P.evaluate(() => { const b = document.getElementById('dec'); b.focus(); const got = document.activeElement === b; const stops = [...document.querySelectorAll('.win-bar button, .win-bar select')].filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.tabIndex >= 0).map((el) => el.id); return { got, stops: stops.join(' ') }; });
    ok(!k.got && !/\bdec\b/.test(k.stops), 'while they are out of the bar they are out of the keyboard\'s way too: no stop of the Tab key, and they take no focus', `(the bar's stops: ${k.stops})`);
  }
  {
    // (and let go on the pattern: pressed on the Surface, looked at from the pattern, pressed again there)
    await P.tap('#tab-surface'); await rest(P);
    await P.tap('#dec'); await rest(P);
    await P.tap('#tab-pattern'); await rest(P);
    const on = await barOf(P), stOn = await state(P), namesOn = await namesUp();
    await P.tap('#dec'); await rest(P);
    const off = await barOf(P), stOff = await state(P);
    ok(stOn.dec && stOn.main === 'pattern' && on.order === 'tabs dec print-pick views-key info-btn' && on.pressed === 'true' && on.hit && namesOn === 5 && !stOff.dec && stOff.main === 'pattern' && off.order === 'tabs print-pick views-key info-btn' && !off.seen && off.pressed === 'false' && (await namesUp()) === 0 && !(await seen(P, '#feats')) && stOff.cuts.length === 1 && off.flow, 'a tap on the scissors in the pattern\'s bar lets them go there: the cutting is off, the names and the features are gone, the cut that was made stays, and the scissors leave that bar, since the plain pattern has none', `(${on.order} / ${off.order})`);
  }
  await xc.close();
  {
    // (a link that carries a cut opens with the cutting on, on the pattern: the cut's card and the features are
    // there, and the scissors, pressed; the Surface tab has them too)
    const { ctx: lc, page: L } = await open(phone, cutAddr, true, true);
    await rest(L);
    const l0 = await barOf(L), s0 = await state(L), feats0 = await seen(L, '#feats'), card0 = (await seen(L, '.card .card-pick')) && (await seen(L, '.card .row'));
    await L.tap('#tab-surface'); await rest(L);
    const l1 = await barOf(L);
    ok(s0.dec && s0.cuts.length === 1 && s0.main === 'pattern' && feats0 && card0 && l0.order === 'tabs dec print-pick views-key info-btn' && l0.pressed === 'true' && l0.hit && l1.order === 'tabs dec print-pick info-btn' && l1.pressed === 'true', 'a link that carries a cut opens on the pattern with the cutting on, its card and the features there, and the scissors in the bar, pressed; the Surface tab has them too', `(${cutAddr.slice(0, 44)}…: ${l0.order} / ${l1.order})`);
    await lc.close();
  }
  {
    // (a wide window: the same rule. With the scissors on both pictures are up, the main one large; the scissors
    // are in the bar while the Surface is the main one, and while the cutting is on)
    const { ctx: dc, page: D } = await open({ viewport: { width: 1280, height: 900 } }, 'k=33333', true, true);
    await rest(D);
    const b0 = await barOf(D);
    await D.click('#tab-surface'); await rest(D);
    const b1 = await barOf(D);
    await D.click('#dec'); await rest(D);
    const b2 = await barOf(D), two2 = await twoUp(D);
    await D.click('#tab-pattern'); await rest(D);
    const b3 = await barOf(D), two3 = await twoUp(D);
    ok(b0.order === 'tabs print-pick views-key info-btn' && !b0.seen && b1.order === 'tabs dec print-pick info-btn' && b1.hit && b2.order === 'tabs dec print-pick views-key info-btn' && b2.pressed === 'true' && two2 && b3.order === 'tabs dec print-pick views-key info-btn' && b3.pressed === 'true' && b3.hit && b3.dec && two3 && b3.flow,
      'a window 1280 px wide: the same. No scissors while the pattern is the main picture; with the Surface there they are in the bar, and pressed they bring the pattern beside it (and its print into the bar); the pattern made the main picture again, both pictures stay, with the cutting on, and the scissors stay too', `(${b0.order} / ${b1.order} / ${b2.order} / ${b3.order})`);
    await D.keyboard.press('ArrowRight');                                    // (the tab that was clicked has the focus: the arrow goes to the other tab)
    await D.waitForFunction(() => window.orbiflow.state().main === 'surface'); await rest(D);
    const b4 = await barOf(D);
    let hops = 0;
    while (hops < 6 && (await D.evaluate(() => document.activeElement && document.activeElement.id)) !== 'dec') { await D.keyboard.press('Tab'); hops++; }
    const onDec = (await D.evaluate(() => document.activeElement && document.activeElement.id)) === 'dec';
    await D.keyboard.press('Enter'); await rest(D);
    ok(b4.order === 'tabs dec print-pick views-key info-btn' && b4.pressed === 'true' && onDec && hops >= 1 && hops <= 4 && !(await state(D)).dec, 'with the keys: an arrow on the tabs goes to the Surface, Tab goes on to the scissors, and Enter lets them go', `(${hops} presses of Tab)`);
    await dc.close();
  }
}, 12);
