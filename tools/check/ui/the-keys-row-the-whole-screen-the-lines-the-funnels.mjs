import { section, ok, waitFrames, open, state, mainTab, rest, inked } from '../harness.mjs';

// ---- his notes of Sat 5 Dec 2026 (Hi-Q, 10:52 to 11:16): the keys of the pattern in the field's row, the picture alone
// on the whole screen, no dashed line while the marks are off, and a surface with a funnel scrolled up, or down, for
// ever.
section('his notes of Sat 5 Dec 2026: the keys\' row, the whole screen, the lines, the funnels', async () => {
  const phone = (w, h) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const desk = (w, h) => ({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  // -- "The play button looks larger than reload. They need to be the same size. Actually, both buttons need to be moved
  // ... in line with the box ... So all three buttons can be moved there. So that the top row in the half plane ... is
  // unobstructed" (10:52).
  const rowOf = (page) => page.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { x: r.left, y: r.top, w: r.width, h: r.height, shown: r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
    const seg = document.querySelector('#ctrl-bar .seg');
    const keys = ['go2', 'reset2', 'full-btn'].map((id) => { const el = document.getElementById(id), b = box(el); return { id, ...b, shown: b.shown && seg.contains(el), onPic: b.shown && document.getElementById('stage2').contains(el) }; });
    const field = box(document.querySelector('#ctrl-bar .custom-field')), c2 = box(document.getElementById('c2'));
    // (on a wide window the picture is the window, and the row stands in the column over its right side: his notes of
    // Fri 11 Dec 2026, 16:38, "the OrbiFlow, control can be on the top right", and 18:24)
    const wide = getComputedStyle(document.getElementById('slot-main')).position === 'fixed', col = document.querySelector('main.app').getBoundingClientRect().left;
    // (what lies over the top of the picture: at 19 places across it, 6, 16 and 30 px under its upper edge; left of the column where there is one)
    const over = new Set();
    if (c2.shown && c2.x >= 0) for (let i = 1; i <= 19; i++) for (const dy of [6, 16, 30]) { if (wide && c2.x + (c2.w * i) / 20 >= col) continue; const el = document.elementFromPoint(c2.x + (c2.w * i) / 20, c2.y + dy); if (el && el.id !== 'c2' && el.id !== 'p2') over.add(el.id || String(el.className)); }
    return { keys, field, over: [...over], fits: seg.scrollWidth <= seg.clientWidth + 0.5, right: seg.getBoundingClientRect().right, vw: innerWidth, picTop: c2.y, wide, col };
  });
  // (the keys named stand in one line with the field, each a square as tall as the field, in their order after it;
  // the others are put away; nothing is cut off at the right)
  const oneRow = (r, ids) => {
    const k = r.keys.filter((q) => ids.includes(q.id)), others = r.keys.filter((q) => !ids.includes(q.id));
    return k.length === ids.length && others.every((q) => !q.shown) && r.fits && r.right <= r.vw + 0.5
      && k.every((q, i) => q.shown && Math.abs(q.w - r.field.h) < 0.6 && Math.abs(q.h - r.field.h) < 0.6 && Math.abs(q.y - r.field.y) < 0.6 && q.x >= (i ? k[i - 1].x + k[i - 1].w : r.field.x + r.field.w) - 0.5);
  };
  const ALL4 = ['go2', 'reset2', 'full-btn'];   // (three since his note of Mon 7 Dec 2026, 11:29: the views are chosen under the picture)
  {
    const said = [];
    let good = true, clear = true;
    for (const [w, h] of [[360, 740], [390, 844], [448, 900], [1280, 800]]) {
      const { ctx, page: R } = await open(w < 900 ? phone(w, h) : desk(w, h), 'k=3333&chart=uhp', true, true);
      await rest(R);
      for (const chart of ['uhp', 'disc', 'klein']) {
        if (chart !== 'uhp') { await R.evaluate((c) => window.orbiflow.setChart(c), chart); await waitFrames(R, 3); }
        const r = await rowOf(R);
        if (!oneRow(r, ALL4) || !(r.field.w >= 130) || !(r.wide ? r.field.x >= r.col : r.field.y + r.field.h <= r.picTop)) { good = false; said.push(`${w} px, ${chart}: ${JSON.stringify(r.keys.map((q) => [q.id, Math.round(q.x), Math.round(q.y), Math.round(q.w), Math.round(q.h)]))}, the field ${Math.round(r.field.w)} by ${Math.round(r.field.h)}`); }
        if (r.over.length) { clear = false; said.push(`${w} px, ${chart}: over the picture's top ${r.over.join(' ')}`); }
        if (chart === 'uhp') said.push(`${w} px: keys of ${Math.round(r.field.h)} px, the field ${Math.round(r.field.w)} px wide`);
      }
      if (w === 390 || w === 1280) {
        // (with the Surface in front Play is put away and the other two stay, the round arrow as the figure's own: his
        // note of Fri 11 Dec 2026, 16:40, "I think I should still have the same, three buttons. the reload one just puts
        // it in the standard location"; till then the arrow went too. On a wide screen, where the scissors bring the
        // pattern up beside the surface, each picture has an arrow of its own, on it, and the row keeps the whole
        // screen's key alone; Play stays away: nothing slides on while the surface is cut)
        await mainTab(R, 'surface');
        const s = await rowOf(R);
        await R.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(R, 3);
        const d = await rowOf(R);
        const onPic = d.keys.filter((q) => q.onPic).map((q) => q.id).join();
        if (!oneRow(s, ['reset2', 'full-btn']) || !oneRow(d, w === 1280 ? ['full-btn'] : ['reset2', 'full-btn']) || onPic !== (w === 1280 ? 'reset2' : '')) { good = false; said.push(`${w} px, the Surface in front: ${JSON.stringify(s.keys.map((q) => [q.id, q.shown]))}; the scissors on: ${JSON.stringify(d.keys.map((q) => [q.id, q.shown]))}`); }
      }
      await ctx.close();
    }
    ok(good, 'Play, the round arrow and the whole screen\'s key stand in the field\'s row, after the field (the chart\'s key stood there too till his note of Mon 7 Dec 2026, 11:29): one line, each key a square as tall as the field, at 360, 390, 448 and 1280 px, in each chart, and nothing is cut off; with the Surface in front Play is put away, and the round arrow and the whole screen\'s key stay', `(${said.filter((t) => /keys of/.test(t)).join('; ')}${good ? '' : '; ' + said.filter((t) => !/keys of|over the/.test(t)).join('; ')})`);
    ok(clear, 'no key lies on the picture: its top, where the half-plane has the far end of the pattern, is the pattern alone, in each chart at each width (on a wide window, left of the column: his notes of Fri 11 Dec 2026, 16:38 and 18:24)', clear ? '' : `(${said.filter((t) => /over the/.test(t)).join('; ')})`);
  }

  // -- "I should have a full screen button which just maximizes the current view to occupy the whole screen with ... no
  // visible control, just the pattern ... and a way to get out of the full screen" (11:10).
  const seeFull = (page) => page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0; };
    const r4 = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    // (every key, field and link of the page that a pointer could reach at its middle)
    const reach = new Set();
    for (const b of document.querySelectorAll('button, input, select, a[href], [role="tab"], [role="slider"]')) {
      if (!vis(b)) continue;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && (top === b || b.contains(top))) reach.add(b.id || String(b.className));
    }
    const s = window.orbiflow.state(), root = document.documentElement, ex = document.getElementById('full-exit'), fr = document.querySelector('.fps-row');
    const pic = document.getElementById(s.main === 'surface' ? 'c3' : 'c2');
    return {
      full: s.full, cls: root.classList.contains('full'), seen: root.dataset.fullSeen || '', slot: r4(document.getElementById('slot-main')), pic: r4(pic), win: [0, 0, innerWidth, innerHeight],
      shape: pic.width / Math.max(1, pic.height), reach: [...reach], exit: ex.hidden ? null : { op: +getComputedStyle(ex).opacity, at: r4(ex) }, rate: fr ? +getComputedStyle(fr).opacity : -1,
      focus: document.activeElement ? document.activeElement.id : '', pressed: document.getElementById('full-btn').getAttribute('aria-pressed'), address: s.address, main: s.main, scrollY: Math.round(scrollY), fs: window.__fs || null,
    };
  });
  // (the browser's own full screen, which a headless window does not give: `grants`, as a computer's browser does;
  // or not, as an iPhone's, and as a frame that may not ask)
  const stubScreen = (page, grants) => page.evaluate((grants) => {
    window.__fs = { asked: 0, left: 0, on: false };
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => (window.__fs.on ? document.documentElement : null) });
    document.documentElement.requestFullscreen = () => { window.__fs.asked++; if (!grants) return Promise.reject(new TypeError('not allowed')); window.__fs.on = true; return Promise.resolve(); };
    document.exitFullscreen = () => { window.__fs.left++; window.__fs.on = false; return Promise.resolve(); };
  }, grants);
  const same4 = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1);
  const covers = (f) => f.full && f.cls && same4(f.slot, f.win) && same4(f.pic, f.win) && Math.abs(f.shape - f.win[2] / f.win[3]) < 0.03 * (f.win[2] / f.win[3]);
  const keyGone = async (page) => { await page.waitForFunction(() => document.documentElement.dataset.fullSeen === '0', null, { timeout: 12000 }); await page.waitForTimeout(420); };
  {
    // (a page that stands scrolled: a touch window 700 px wide with the scissors on, whose page is longer than the
    // screen. The picture is laid over the window, not over the page, and the page is found scrolled as it was.
    // Until Sun 6 Dec 2026 the phone below was that page; a phone that cuts has its page on one screen since.)
    const { ctx: wc8, page: W8 } = await open(phone(700, 800), 'k=3333', true, false);
    await rest(W8);
    await stubScreen(W8, false);
    await W8.evaluate(() => window.scrollTo(0, 24)); await waitFrames(W8, 2);
    const w0 = await seeFull(W8);
    await W8.tap('#full-btn'); await W8.waitForTimeout(420);
    const w1 = await seeFull(W8);
    await W8.tap('#full-exit'); await waitFrames(W8, 3);
    const w2 = await seeFull(W8);
    ok(!w0.full && w0.scrollY === 24 && covers(w1) && w1.scrollY === 24 && !w2.full && w2.scrollY === 24 && same4(w2.slot, w0.slot),
      'a page that stands scrolled (a touch window 700 px wide, the scissors on): the key lays the picture over the window, not over the page, and the way back finds the page scrolled as it was, the picture in its place', `(the page ${w0.scrollY} px down, then ${w1.scrollY}, then ${w2.scrollY}; ${w1.pic.join(' ')} of ${w1.win.join(' ')})`);
    await wc8.close();
  }
  {
    // (since Mon 28 Dec 2026 the key writes full=1 into the address, by which a link opens over the whole window: his ask of that day. All else of it is as it was)
    const but = (address) => address.replace(/[?&]full=1/, ''), says = (address) => /[?&#]full=1/.test(address);
    // (a phone, whose browser does not give a page the screen)
    const { ctx, page: P } = await open(phone(390, 650), 'k=3333', true, false);
    await rest(P);
    await stubScreen(P, false);
    // (the scissors are on: since Sun 6 Dec 2026 a phone that cuts has its page on one screen, so nothing is scrolled
    // here. A page that stands scrolled is looked at above, in a wider window)
    const before = await seeFull(P);
    await P.tap('#full-btn'); await P.waitForTimeout(420);
    const f1 = await seeFull(P), ink1 = await inked(P, 'c2');
    ok(covers(f1) && f1.pressed === 'true' && f1.fs.asked === 1 && but(f1.address) === but(before.address) && says(f1.address) && !says(before.address) && ink1 > 12 && !before.full && before.reach.length >= 8 && before.scrollY === 0 && f1.scrollY === 0,
      'a phone: the key at the end of the field\'s row lays the pattern over the whole window, drawn anew at that shape; the browser is asked for the screen once, and where it refuses, as an iPhone does, the picture has the window; the address says so with full=1, and is as it was but for that', `(${f1.pic.join(' ')} of ${f1.win.join(' ')}; ${before.reach.length} keys could be reached before; the page scrolled by ${before.scrollY}, then ${f1.scrollY}; asked ${f1.fs.asked}; ${ink1} colours; shape ${f1.shape.toFixed(3)})`);
    ok(f1.exit && f1.exit.op === 1 && f1.seen === '1' && f1.reach.includes('full-exit') && f1.reach.every((id) => id === 'full-exit' || id === 'fps-meter') && f1.focus === 'full-exit' && f1.exit.at[0] + f1.exit.at[2] <= f1.win[2] - 8 && f1.exit.at[1] >= 8 && f1.exit.at[2] >= 44 && before.reach.includes('dec'),
      'as it comes up the way back is in sight at its top right, a key of 44 px with the keyboard on it, and the line of the rate with it; no other key of the page can be reached, the scissors\' Cut no more than the rest', `(${f1.reach.join(' ')})`);
    await keyGone(P);
    const f2 = await seeFull(P);
    ok(covers(f2) && f2.reach.length === 0 && f2.exit && f2.exit.op === 0 && f2.rate === 0, 'after a moment they are gone: no visible control, just the pattern', `(reached: ${f2.reach.length}; the key\'s opacity ${f2.exit ? f2.exit.op : '?'}, the line\'s ${f2.rate})`);
    // (a finger that slides the pattern does not bring the key; a tap does)
    const cdp = await ctx.newCDPSession(P), touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x: 195, y: 300, id: 1 }]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: 195 + 14 * i, y: 300 + 9 * i, id: 1 }]); await P.waitForTimeout(16); }
    const held = await P.evaluate(() => document.documentElement.dataset.fullSeen);
    await touch('touchEnd', []);
    await rest(P);
    const f3 = await seeFull(P);
    ok(held === '0' && f3.seen === '0' && f3.address !== before.address && covers(f3), 'a finger slides the pattern there as on the page, and the key stays away while it does', `(${before.address.replace(/^.*[&]c=/, 'c=')} to ${f3.address.replace(/^.*[&]c=/, 'c=')})`);
    await P.touchscreen.tap(195, 380); await P.waitForTimeout(420);
    const f4 = await seeFull(P);
    ok(f4.seen === '1' && f4.exit && f4.exit.op === 1 && f4.reach.includes('full-exit') && f4.address === f3.address, 'a tap on the picture brings the way back, and moves nothing');
    await P.tap('#full-exit'); await waitFrames(P, 3);
    const f5 = await seeFull(P);
    ok(!f5.full && !f5.cls && f5.exit === null && same4(f5.slot, before.slot) && same4(f5.pic, before.pic) && f5.focus === 'full-btn' && f5.pressed === 'false' && f5.scrollY === before.scrollY && f5.reach.join() === before.reach.join() && f5.address === but(f3.address) && f5.fs.left === 0,
      'the key brings the page back as it was: the picture in its place at its size, every key where it stood, the keyboard on the key it came from; the pattern stays where it was slid to', `(${f5.pic.join(' ')})`);
    // (Spacesheep's viewer lays a band over the foot of a framed page: the picture ends above it)
    await P.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-ss-chrome', '1'); d.setAttribute('data-ss-colophon', ''); d.style.cssText = 'position:sticky;bottom:0;z-index:2147483000;pointer-events:none;height:50px;line-height:50px;text-align:center;font-size:13px'; d.textContent = 'Made by asking an agent'; document.body.appendChild(d); });
    await P.tap('#full-btn'); await P.waitForTimeout(420);
    const f6 = await seeFull(P), band = await P.evaluate(() => Math.round(document.querySelector('[data-ss-colophon]').getBoundingClientRect().top));
    ok(f6.full && f6.slot[1] === 0 && f6.slot[2] === f6.win[2] && band < f6.win[3] && Math.abs(f6.slot[1] + f6.slot[3] - band) <= 1, 'in Spacesheep\'s viewer the picture ends where the viewer\'s band begins', `(the picture ends at ${f6.slot[1] + f6.slot[3]}, the band begins at ${band})`);
    await P.tap('#full-exit'); await waitFrames(P, 3);
    // (the Surface in front: the figure has the window, and the zip that stands on it is put away)
    await P.evaluate(() => document.querySelector('[data-ss-colophon]').remove());
    await mainTab(P, 'surface'); await rest(P);
    const s0 = await seeFull(P);
    await P.tap('#full-btn'); await P.waitForTimeout(420);
    const s1 = await seeFull(P);
    await keyGone(P);
    const s2 = await seeFull(P);
    await P.touchscreen.tap(195, 300); await P.waitForTimeout(420);
    await P.tap('#full-exit'); await waitFrames(P, 3);
    const s3 = await seeFull(P);
    ok(s0.reach.includes('reset2') && s0.reach.includes('cut') && s1.main === 'surface' && covers(s1) && s1.reach.every((id) => id === 'full-exit' || id === 'fps-meter') && s2.reach.length === 0 && !s3.full && same4(s3.pic, s0.pic) && s3.reach.join() === s0.reach.join() && s3.main === 'surface',
      'with the Surface in front it is the figure that has the window, and the page\'s keys (its round arrow, the scissors\' Cut) are put away; a tap and the key bring the page back with the Surface in front', `(${s1.pic.join(' ')}; shape ${s1.shape.toFixed(3)}; before: ${s0.reach.join(' ')}; over the window: ${s1.reach.join(' ')}; later ${s2.reach.join(' ')}; back at ${s3.pic.join(' ')} from ${s0.pic.join(' ')}: ${s3.reach.join(' ')})`);
    await ctx.close();
  }
  {
    // (a computer, whose browser gives the screen)
    const { ctx, page: D } = await open(desk(1280, 800), 'k=3333', true, true);
    await rest(D);
    await stubScreen(D, true);
    const before = await seeFull(D);
    await D.click('#full-btn'); await D.waitForTimeout(420);
    const f1 = await seeFull(D);
    ok(covers(f1) && f1.fs.asked === 1 && f1.fs.on && f1.reach.every((id) => id === 'full-exit' || id === 'fps-meter') && f1.reach.includes('full-exit') && f1.focus === 'full-exit', 'a computer: the key asks the browser for the screen and lays the pattern over all of it', `(${f1.pic.join(' ')} of ${f1.win.join(' ')})`);
    await keyGone(D);
    // (a drag slides the pattern and brings no key; a pointer that moves with no button down brings it)
    await D.mouse.move(640, 400); await keyGone(D);
    await D.mouse.down();
    for (let i = 1; i <= 8; i++) { await D.mouse.move(640 + 12 * i, 400 + 8 * i); await D.waitForTimeout(16); }
    const held = await D.evaluate(() => document.documentElement.dataset.fullSeen);
    await D.mouse.up();
    await rest(D);
    const f2 = await seeFull(D);
    await D.mouse.move(700, 430); await D.waitForTimeout(420);
    const f3 = await seeFull(D);
    ok(held === '0' && f2.seen === '0' && f2.reach.length === 0 && f2.address !== before.address && f3.seen === '1' && f3.exit && f3.exit.op === 1 && f3.rate === 1 && f3.address === f2.address,
      'a drag slides the pattern and the picture stays alone; a pointer moved over it with no button down brings the way back and the line of the rate', `(${f3.reach.join(' ')})`);
    await D.keyboard.press('Escape'); await waitFrames(D, 3);
    const f4 = await seeFull(D);
    ok(!f4.full && f4.fs.left === 1 && !f4.fs.on && same4(f4.slot, before.slot) && same4(f4.pic, before.pic) && f4.focus === 'full-btn' && f4.reach.join() === before.reach.join(), 'Esc gives the screen back and brings the page back as it was, the keyboard on the key', `(${f4.pic.join(' ')})`);
    // (from the keyboard; and left by the browser's own way out of its full screen)
    await D.keyboard.press('Enter'); await D.waitForTimeout(420);
    const f5 = await seeFull(D);
    // (entered from the keyboard, the way back stays in sight for as long as the keyboard is on it: who has no
    // pointer is not left before a picture with no key to be seen)
    await D.waitForFunction(() => document.documentElement.dataset.fullSeen === '0', null, { timeout: 12000 }); await D.waitForTimeout(420);
    const f5k = await seeFull(D);
    await D.evaluate(() => { window.__fs.on = false; document.dispatchEvent(new Event('fullscreenchange')); }); await waitFrames(D, 3);
    const f6 = await seeFull(D);
    ok(covers(f5) && f5.fs.asked === 2 && f5.focus === 'full-exit' && f5k.focus === 'full-exit' && f5k.exit && f5k.exit.op === 1 && f5k.reach.join() === 'full-exit' && f5k.rate === 0 && !f6.full && !f6.cls && f6.fs.left === 1 && same4(f6.pic, before.pic) && f6.focus === 'full-btn',
      'Enter on the key does the same, and the way back stays in sight while the keyboard is on it; when the browser\'s full screen is left by the browser\'s own way, the page comes back with it', `(${f5k.reach.join(' ')})`);
    // (a print that moves by itself, and the scissors: whatever was on the page goes on under it)
    await D.evaluate(() => { window.orbiflow.setPrint('jets'); }); await D.waitForFunction(() => window.orbiflow.state().print === 'jets'); await rest(D);
    const j0 = await D.evaluate(() => window.orbiflow.jets().clock);
    await D.click('#full-btn'); await D.waitForTimeout(700);
    const f7 = await seeFull(D), j1 = await D.evaluate(() => window.orbiflow.jets().clock), ink7 = await inked(D, 'c2');
    ok(covers(f7) && j1 > j0 && ink7 > 12 && f7.reach.every((id) => id === 'full-exit' || id === 'fps-meter') && !f7.reach.includes('draw-btn'), 'the Jets go on streaming over the whole screen, and the pencil that stands on their picture is put away with the rest', `(the ink\'s clock ${j0.toFixed(2)} to ${j1.toFixed(2)})`);
    await D.mouse.move(640, 300); await D.waitForTimeout(420);
    await D.click('#full-exit'); await waitFrames(D, 3);
    ok(!(await state(D)).full, 'and the key at the top right brings the page back from there');
    await ctx.close();
  }
  {
    // (the toy has the key too)
    const { ctx, page: T } = await open(phone(390, 844), 'k=3333&toy=1', true, true);
    await rest(T);
    await stubScreen(T, false);
    const t0 = await seeFull(T), r0 = await rowOf(T);
    await T.tap('#full-btn'); await T.waitForTimeout(420);
    const t1 = await seeFull(T);
    await T.keyboard.press('Escape'); await waitFrames(T, 3);
    const t2 = await seeFull(T);
    ok(r0.keys.find((q) => q.id === 'full-btn').shown && covers(t1) && t1.reach.every((id) => id === 'full-exit' || id === 'fps-meter') && !t2.full && same4(t2.pic, t0.pic) && /[&]toy=1$/.test(t2.address) && (await state(T)).toy, 'the toy has the key in its row: the picture over the whole window, and Esc back to the toy', `(${t1.pic.join(' ')}; back at ${t2.pic.join(' ')})`);
    await ctx.close();
  }

  // Hidden flat marks leave an empty overlay. Moving the picture should reuse it, and the marks
  // must still come back at the new position as soon as they are requested.
  for (const view of ['2*i', '2*i&chart=ring', '*5.']) {
    const { ctx, page: L } = await open(desk(900, 800), 'k=' + view + '&print=jets', true, true);
    await rest(L);
    const check = await L.evaluate(async () => {
      const f = window.orbiflow, c = document.getElementById('c2'), r = c.getBoundingClientRect();
      const g = c.getContext('2d'), clear = g.clearRect, frame = () => new Promise(requestAnimationFrame);
      let clears = 0;
      g.clearRect = function (...args) { clears++; return clear.apply(this, args); };
      const hidden = () => f.marksShown()?.off && f.marksShown().lines === 0;
      const before = hidden();
      for (let i = 0; i < 20; i++) {
        await frame();
        c.dispatchEvent(new WheelEvent('wheel', { clientX: r.left + 0.45 * r.width, clientY: r.top + 0.35 * r.height,
          deltaX: -8, bubbles: true, cancelable: true }));
        if (i === 4) clears = 0;
      }
      g.clearRect = clear;
      const moving = f.state().moving;
      f.setMarks(true);
      for (let i = 0; i < 4; i++) await frame();
      const marked = f.marksShown();
      f.setMarks(false);
      for (let i = 0; i < 4; i++) await frame();
      return { before, moving, clears, shown: !marked?.off && marked?.lines > 0, after: hidden() };
    });
    ok(check.before && check.moving && check.clears === 0 && check.shown && check.after,
      `Jets on ${view}: no repaints of hidden lines during a slide, and the lines still switch on and off`, JSON.stringify(check));
    await ctx.close();
  }
  // -- "marks like this are only drawn when I turn on the generator visualization setting" (11:13, of the dashed arcs of
  // 2∗32 in the half-plane in the Jets; 11:16, of the dashed edges of a frieze). With the marks off no line of the
  // group is drawn, a dashed one no more than a mirror's; the Jets open with the marks off.
  {
    const said = [];
    let good = true;
    for (const [hash, kind, name, jets] of [['k=2*32&chart=uhp&print=jets', 'arcs', '2∗32 in the half-plane in the Jets', true], ['k=22i&print=jets', 'open', 'the frieze 22∞ in the Jets', true], ['k=*22i&print=jets', 'open', 'the frieze ∗22∞ in the Jets', true], ['k=*2223', 'arcs', '∗2223', false], ['k=ii&print=commas', 'open', 'the frieze ∞∞', false]]) {
      const { ctx, page: L } = await open(desk(900, 800), hash, true, true);
      await rest(L);
      // (the picture with the marks, or without them, is drawn a frame or more after the key: it is waited for)
      const read = () => L.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ shown: window.orbiflow.marksShown() })))));
      const marks = async (on) => { await L.evaluate((on) => window.orbiflow.setMarks(on), on); await L.waitForFunction((on) => { const q = window.orbiflow.marksShown(); return !!q && q.off === !on; }, on, { timeout: 8000 }); return read(); };
      const opened = await read();
      const on = await marks(true);
      const off = await marks(false);
      const fine = on.shown && off.shown && on.shown[kind] > 0 && on.shown.lines >= on.shown[kind] && off.shown.off && off.shown.lines === 0 && off.shown.arcs === 0 && off.shown.open === 0 && off.shown.segs === 0 && off.shown.cones === 0
        && (jets ? opened.shown.off && opened.shown.lines === 0 : !opened.shown.off && opened.shown[kind] > 0);
      if (!fine) good = false;
      said.push(`${name}: ${on.shown ? on.shown[kind] : '?'} with the marks on, ${off.shown ? off.shown.lines : '?'} with them off${jets ? `, ${opened.shown ? opened.shown.lines : '?'} as it opens` : ''}`);
      await ctx.close();
    }
    ok(good, 'the lines of a surface that are no mirrors (the dashed arcs between the mirrors of 2∗32 and ∗2223; the open edges of a frieze, which since his note of Mon 7 Dec 2026, 17:02, are shown by the tint beyond them and not as dashes) are in the picture with the marks and not without them: the Jets, which open with the marks off, open with none', `(${said.join('; ')})`);
  }
  {
    // (as he saw it: read from the screen. The frieze ∞∞ has no point and no mirror, so its marks are its two dashed
    // edges and the tint beyond them, and nothing else changes with the key: with the marks off the ground beyond
    // the band is the page's own ground)
    const { ctx, page: L } = await open(desk(900, 800), 'k=ii&print=commas', true, true);
    await rest(L);
    const beyond = async () => {
      const b64 = (await L.locator('#c2').screenshot()).toString('base64');
      return L.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data, w = cv.width, h = cv.height, seen = new Set();
        // (how many colours there are in the picture; and in a row of it near its top, beyond the band)
        const top = new Set();
        for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = 4 * (y * w + x), c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; seen.add(c); if (y > 0.03 * h && y < 0.09 * h && x > 0.2 * w && x < 0.8 * w) top.add(c); }
        return { all: seen.size, top: top.size, ground: [...top][0] };
      }, b64);
    };
    const marks = async (on) => { await L.evaluate((on) => window.orbiflow.setMarks(on), on); await L.waitForFunction((on) => { const q = window.orbiflow.marksShown(); return !!q && q.off === !on; }, on, { timeout: 8000 }); await waitFrames(L, 3); await rest(L); };
    await marks(true);
    const on = await beyond(), shownOn = await L.evaluate(() => window.orbiflow.marksShown());
    await marks(false);
    const off = await beyond();
    // (a first move, and the same again at rest: the renderer that draws a moving picture is given the same list)
    const box = await L.locator('#c2').boundingBox();
    await L.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await L.mouse.down();
    for (let i = 1; i <= 6; i++) { await L.mouse.move(box.x + box.width / 2 + 9 * i, box.y + box.height / 2); await L.waitForTimeout(16); }
    await L.mouse.up(); await rest(L); await L.waitForTimeout(300);
    const moved = await beyond();
    ok(shownOn.open === 2 && on.top >= 1 && on.ground !== off.ground && off.top === 1 && moved.top === 1 && moved.ground === off.ground && off.all <= on.all, 'read from the screen, the frieze ∞∞: with the marks on its two edges are there, by the tint beyond them (and as dashes until his note of Mon 7 Dec 2026, 17:02); with the marks off the ground beyond the band is one colour, at rest and after the pattern is slid', `(colours in the rows at the top: ${on.top} with the marks, ${off.top} without, ${moved.top} after a slide)`);
    await ctx.close();
  }

  // -- "for the Star 642 visualizer in half plane on our Pixel 10. The white lines that are drawn in the Voronoi
  // visualization, they're a little too bright. I think both the regular and the motion blurred one should be more
  // subdued gray type" (12:12). The mirrors' lines were near white by night (210, 222, 232 at four fifths), and
  // toward the foot of the half-plane, where they crowd, they made a white band. Read from the screen: the lightest
  // row of the picture is that band, and it is a gray now; so it is while the picture is dragged.
  // (Since Mon 28 Dec 2026 they make no band there: twice as wide in the middle, a line is no wider than so much of a
  // copy, marks.js, lineRoom, and the lightest row went from 148 of 255 to 93. More of the lines' gray than 60 is asked for)
  {
    const { ctx, page: K } = await open({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' }, 'k=*642&chart=uhp', true, true);
    await rest(K);
    await K.waitForTimeout(600);
    const read = async () => {
      const b64 = (await K.locator('#stage2').screenshot()).toString('base64');
      return K.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data, w = cv.width, h = cv.height;
        // (pixels with no colour in them and lighter than the ground: how many, and how many of them are light)
        let gray = 0, light = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 4 * (y * w + x), mn = Math.min(d[i], d[i + 1], d[i + 2]), mx = Math.max(d[i], d[i + 1], d[i + 2]); if (mx - mn < 22 && mn > 78) { gray++; if (mx > 190) light++; } }
        // (the lightest row: the mean of each pixel's least channel)
        let row = 0; for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x += 2) { const i = 4 * (y * w + x); t += Math.min(d[i], d[i + 1], d[i + 2]); } row = Math.max(row, t / (w / 2)); }
        return { gray, light, row };
      }, b64);
    };
    const still = await read(), marks = await K.evaluate(() => window.orbiflow.marksShown());
    const box = await K.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await K.mouse.move(cx, cy); await K.mouse.down();
    let moving = null;
    for (let i = 1; i <= 24; i++) { await K.mouse.move(cx + 9 * i, cy + 2 * i); await K.waitForTimeout(16); if (i === 16) moving = await read(); }
    await K.mouse.up(); await rest(K);
    ok(marks.segs > 1000 && still.gray > 20000 && still.row > 60 && still.row < 176 && still.light < 0.12 * still.gray && moving.gray > 20000 && moving.row > 60 && moving.row < 176 && moving.light < 0.12 * moving.gray,
      '∗642 in the half-plane by night: the mirrors\' lines are a gray, and at the foot, where they crowd, they make no white band, at rest and while the picture is dragged', `(the lightest row ${still.row.toFixed(0)} of 255 at rest, ${moving.row.toFixed(0)} dragged, where it was 210; of ${still.gray} gray pixels ${still.light} are lighter than 190, dragged ${moving.light} of ${moving.gray})`);
    await ctx.close();
  }

  // -- "for the OF, Orbifold. If I keep scrolling up, I hit the funnel and make it so that the default orientation is
  // made so that I keep scrolling up forever without hitting this funnel edge" (10:53). A surface with a funnel and
  // no cusp opens standing on a closed geodesic, upright: an end of it straight up, the other straight down. Both
  // are points of the limit set, so the way up and the way down go on for ever; a move that leans a little stays on
  // the line, one that leans more keeps the end it goes to.
  {
    const far = (page) => page.evaluate(() => { let d = 0; for (const l of window.orbiflow.scene().funnels || []) if (l.n[2] > 0) d = Math.max(d, Math.asinh(l.n[2])); const a = window.orbiflow.aim(), g = window.orbiflow.gone(); return { depth: d, far: Math.acosh(Math.max(1, g[8])), trip: window.orbiflow.trip(), aims: a.aims, top: a.top, bot: a.bot, off: a.off ? [Math.abs(a.off.top), Math.abs(a.off.bot)] : [9, 9], view: window.orbiflow.model().st.view.slice(), finite: window.orbiflow.model().st.view.every(Number.isFinite) }; });
    // (how far the picture was moved between two readings is read from the page's odometer, the lengths of the moves
    // made, added up. The product of the motions would tell how far it is from where it opened, but only to about 18:
    // beyond that its entries pass 3e7, their squares cancel, and the page starts the product again. On its line
    // every move is along the line, so there the sum is the distance)
    const went = (p, q) => q.trip - p.trip;
    const onLine = (p) => p.aims && p.top && p.bot && p.off[0] < 1e-9 && p.off[1] < 1e-9;
    for (const chart of ['disc', 'uhp']) {
      const { ctx, page: F } = await open(desk(900, 900), `k=of&chart=${chart}`, true, true);
      await rest(F);
      const box = await F.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      await F.mouse.move(cx, cy);
      // (n notches of a wheel that leans; the deepest the middle of the picture was in a funnel on the way)
      const wheel = async (dx, dy, n) => { const from = await far(F); let worst = 0, last = null; for (let i = 0; i < n; i++) { await F.mouse.wheel(dx, dy); await F.waitForTimeout(18); if (i % 8 === 7) { const p = await far(F); worst = Math.max(worst, p.depth); if (i < n - 1) last = p; } } await rest(F); const p = await far(F); return { ...p, worst: Math.max(worst, p.depth), by: went(from, p), late: last ? went(last, p) : -1 }; };
      const p0 = await far(F);
      const up = await wheel(12, -60, 40), down = await wheel(-12, 60, 80);
      ok(onLine(p0) && p0.depth === 0 && up.by > 6 && up.late > 0.5 && up.worst < 0.02 && onLine(up) && down.by - up.by > 6 && down.late > 0.5 && down.worst < 0.02 && onLine(down) && down.finite,
        `of, ${chart === 'disc' ? 'the disc' : 'the half-plane'}: it opens on a closed geodesic with an end of it straight up and the other straight down; a wheel that leans a little takes the pattern up 40 notches, and down 80, past where it began, still moving at the end and never in a funnel, and the picture is still on its line`,
        `(up ${up.by.toFixed(1)} along its line from where it opened, then down ${down.by.toFixed(1)}, which is ${(down.by - up.by).toFixed(1)} beyond it the other way; ${up.late.toFixed(1)} and ${down.late.toFixed(1)} over the last notches; deepest in a funnel ${Math.max(up.worst, down.worst).toFixed(3)}; the ends off by ${Math.max(...down.off).toExponential(0)})`);
      // (a wheel that leans more: 27 degrees from straight up. The picture leaves the line and keeps the end it goes to)
      const wide = await wheel(30, -60, 56);
      ok(wide.top && wide.off[0] < 1e-9 && wide.late > 0.5 && wide.worst < 0.5 && wide.finite, 'a wheel that leans 27° goes on as well: the picture leaves the line, and the end it goes to stays straight up', `(still moving over its last notches by ${wide.late.toFixed(1)}; deepest in a funnel ${wide.worst.toFixed(3)}; the lower end ${wide.bot ? 'kept too' : 'let go'})`);
      // (the round arrow puts it on the line again, as it opened)
      await F.click('#reset2'); await rest(F);
      const c = await far(F);
      ok(onLine(c) && c.far === 0 && c.trip === 0 && c.depth === 0 && c.view.every((v, i) => Math.abs(v - p0.view[i]) < 1e-9), 'the round arrow brings it back as it opened, on the line', `(the view differs by ${Math.max(...c.view.map((v, i) => Math.abs(v - p0.view[i]))).toExponential(0)})`);
      await ctx.close();
    }
    // (the others of the kind: one funnel or three, with points or handles)
    const others = [];
    let good = true;
    for (const sig of ['fff', '23f', 'oof', '222f', '33ff']) {
      const { ctx, page: F } = await open(desk(700, 700), `k=${sig}`, true, true);
      await rest(F);
      const p = await far(F);
      if (!onLine(p) || p.depth !== 0) good = false;
      others.push(`${sig}: ${p.aims ? `${p.top ? 'up' : '-'} ${p.bot ? 'down' : '-'}` : 'not aimed'}`);
      await ctx.close();
    }
    ok(good, 'every surface with a funnel and no cusp opens so: three funnels, a funnel with points, with handles', `(${others.join('; ')})`);
  }
}, 22);
