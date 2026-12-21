import { section, ok, waitFrames, open, state, rest } from '../harness.mjs';

section('his notes of Sun 6 Dec 2026, 15:59 and 16:10: a pull down puts the book and the info sheet away (an open bag goes up to the kinds first); a down arrow at the head of the kinds; the info sheet is thinner at its margins', async () => {
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  const still = async (pg, id) => { try { await pg.waitForFunction((id) => { const d = document.getElementById(id); return d.getAnimations({ subtree: true }).length === 0 && !d.querySelector('[style*="transition"]'); }, id, { timeout: 3000 }); } catch { /* what the checks then read says so */ } await waitFrames(pg, 2); };
  const sheetOf = (pg, id) => pg.evaluate((id) => {
    const d = document.getElementById(id), sh = d.querySelector('.' + id + '-sheet'), r = sh.getBoundingClientRect(), hd = d.querySelector('.' + id + '-head').getBoundingClientRect(), bd = document.getElementById(id === 'famous' ? 'famous-body' : 'about-body');
    const m = /translateY\(([-\d.]+)px\)/.exec(sh.style.transform || '');
    // (by: how far down a finger has the board of an open bag, which is what a pull moves there since Mon 7 Dec 2026)
    const mb = id === 'famous' ? /translateY\(([-\d.]+)px\)/.exec(document.getElementById('famous-list').style.transform || '') : null;
    return { open: d.open, top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, headY: hd.top + hd.height / 2, dy: m ? +m[1] : 0, by: mb ? +mb[1] : 0, scroll: bd.scrollTop, more: bd.scrollHeight - bd.clientHeight, level: id === 'famous' ? window.orbiflow.famous.state().level : -1, cat: id === 'famous' ? window.orbiflow.famous.state().cat : '' };
  }, id);
  // a finger: down at (x, y), n moves to (x + dx, y + dy), ms apart; `mid` reads the sheet before the finger leaves
  const finger = async (pg, cdp, id, x, y, dx, dy, n, ms, leave = true) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x + (dx * i) / n), y: Math.round(y + (dy * i) / n), id: 1 }] }); await pg.waitForTimeout(ms); }
    const mid = await sheetOf(pg, id);
    if (leave) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(260); await still(pg, id); }
    return mid;
  };
  const lift = async (pg, cdp, id) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(260); await still(pg, id); };

  // ---- the book of famous orbifolds, on a phone
  let { ctx, page: F } = await open(phone, 'k=2222', true, true);
  await rest(F);
  let cdp = await ctx.newCDPSession(F);
  const openBook = async (cat) => { await F.waitForTimeout(0); const was = await F.evaluate((cat) => { if (cat) window.orbiflow.famous.go(cat); else if (window.orbiflow.famous.state().level) window.orbiflow.famous.back(); window.orbiflow.famous.open(); return JSON.stringify(window.orbiflow.famous.state().open) + ' ' + document.getElementById('famous').open; }, cat || ''); try { await F.waitForFunction(() => window.orbiflow.famous.state().open, null, { timeout: 4000 }); } catch (e) { const now = await F.evaluate(() => JSON.stringify({ o: window.orbiflow.famous.state().open, d: document.getElementById('famous').open, p: window.orbiflow.famous.state().pull })); throw new Error('the book did not open: at once ' + was + '; later ' + now); } await still(F, 'famous'); };
  await F.evaluate(() => window.orbiflow.famous.open()); await F.waitForFunction(() => window.orbiflow.famous.state().open); await still(F, 'famous');
  let s = await sheetOf(F, 'famous');
  const down = await F.evaluate(() => { const b = document.getElementById('famous-down'), r = b.getBoundingClientRect(), sh = document.querySelector('#famous .famous-sheet').getBoundingClientRect(), p = b.querySelector('path').getAttribute('d'); return { w: r.width, h: r.height, mid: Math.abs((r.left + r.right) / 2 - (sh.left + sh.right) / 2), top: r.top - sh.top, name: b.getAttribute('aria-label'), tag: b.tagName, d: p, cross: !!document.getElementById('famous-close') || !!document.querySelector('#famous .famous-shut'), grip: !!document.querySelector('#famous .famous-grip') }; });
  ok(s.level === 0 && down.tag === 'BUTTON' && down.w >= 44 && down.h >= 44 && down.mid < 1 && down.top >= 0 && down.top < 12 && /away/.test(down.name) && !down.cross && !down.grip, 'a phone, the kinds: at the head of the sheet, in its middle, stands a key with a name, 44 px or more each way ("a little maybe downward arrow at the top of the card"); there is no cross, and no grip that does nothing', `(${down.w} by ${down.h} px, ${down.top.toFixed(0)} px under the sheet's top; "${down.name}")`);
  const ys = (down.d.match(/-?[\d.]+/g) || []).map(Number);
  ok(ys.length === 6 && ys[3] > ys[1] && ys[3] > ys[5] && Math.abs(ys[1] - ys[5]) < 0.01, 'its drawing is an arrowhead that points down', `(${down.d})`);
  await F.tap('#famous-down'); await F.waitForTimeout(400);
  const tapped = await F.evaluate(() => window.orbiflow.famous.state().open);
  if (tapped) await F.evaluate(() => window.orbiflow.famous.close());
  ok(!tapped && (await state(F)).sig === '2222', 'a tap on it puts the book away, and the page is as it was');
  const again = await F.evaluate(async () => { const f = window.orbiflow.famous, d = document.getElementById('famous'); f.open(); f.close(); f.open(); await new Promise((r) => setTimeout(r, 120)); const a = [f.state().open, d.open]; f.close(); await new Promise((r) => setTimeout(r, 120)); return a.concat([f.state().open, d.open]); });
  ok(again.join() === 'true,true,false,false', 'opened, shut and opened again at once, the book knows that it stands open (the dialog\'s late word that it closed is passed over), and shut it knows that too', `(${again.join(' ')})`);

  await openBook('');
  s = await sheetOf(F, 'famous');
  const cx = Math.round((s.left + s.right) / 2);
  let mid = await finger(F, cdp, 'famous', cx, Math.round(s.headY), 0, 70, 7, 60);
  let after = await sheetOf(F, 'famous');
  ok(Math.abs(mid.dy - 60) < 1.5 && Math.abs(mid.top - s.top - mid.dy) < 1.5 && after.open && after.dy === 0 && Math.abs(after.top - s.top) < 0.5, 'a finger that pulls the head down 70 px, slowly: the sheet follows it (past the 10 px a tap may wander), and let go there it comes back to its place; the book stays', `(the sheet stood ${mid.dy} px down; after, at ${after.top.toFixed(1)} for ${s.top.toFixed(1)})`);
  mid = await finger(F, cdp, 'famous', cx, Math.round(s.headY), 0, 230, 10, 60);
  after = await sheetOf(F, 'famous');
  ok(mid.dy > 200 && !after.open && (await state(F)).sig === '2222', 'pulled 230 px down, slowly, and let go: the book is put away ("the swipe down gesture will work there"); no group is chosen', `(the sheet stood ${mid.dy} px down of ${s.h.toFixed(0)}; open ${after.open}, ${JSON.stringify(await F.evaluate(() => window.orbiflow.famous.state().pull))})`);
  await openBook('');
  // (a flick is told by its pace, and a browser at work for ten pages at once can be slow to hand a move over: up to three tries)
  for (let i = 0; i < 3 && (await sheetOf(F, 'famous')).open; i++) await finger(F, cdp, 'famous', cx, Math.round(s.top + s.h / 2), 4, 150, 1, 0);
  ok(!(await sheetOf(F, 'famous')).open, 'a flick down, 150 px at one go (short of the way a slow pull must make), from the middle of the kinds: the book is put away as well');
  await openBook('');
  await finger(F, cdp, 'famous', cx - 80, Math.round(s.top + s.h / 2), 170, 60, 6, 16);
  const slant = await sheetOf(F, 'famous');
  await finger(F, cdp, 'famous', cx, Math.round(s.top + s.h / 2), 3, -160, 6, 16);
  await F.waitForFunction(() => !window.orbiflow.famous.state().slide.on, null, { timeout: 4000 }).catch(() => null);
  const up = await sheetOf(F, 'famous');
  // (until Fri 11 Dec 2026 a sweep upward left the book where it was too. Since his note of that day, 10:18,
  //  "swiping up should bring me back to the original ... I was looking at", it goes down from the kinds into a bag:
  //  the one that was left by a pull, or, as here, the bag of the group on the page)
  ok(slant.open && slant.level === 0 && up.open && up.dy === 0 && Math.abs(up.top - s.top) < 0.5 && up.level === 1 && up.cat === 'wallpapers' && (await state(F)).sig === '2222',
    'a sweep mostly across leaves the book where it is; a sweep upward on the kinds goes down into the bag of the group on the page, the sheet in its place, and no group is chosen',
    `(after the sweep across: level ${slant.level}; after the sweep up: level ${up.level}, ${up.cat}, the sheet at ${up.top.toFixed(1)} for ${s.top.toFixed(1)})`);

  // in an open bag
  await openBook('friezes');
  s = await sheetOf(F, 'famous');
  mid = await finger(F, cdp, 'famous', cx, Math.round(s.top + s.h / 2), 0, 230, 10, 50);
  after = await sheetOf(F, 'famous');
  ok(s.level === 1 && mid.level === 1 && mid.by > 200 && mid.dy === 0 && after.open && after.level === 0 && after.dy === 0 && Math.abs(after.top - s.top) < 0.5, 'in an open bag, a pull down goes up to the kinds: the finger takes the bag\'s board down, under the head, while the sheet stays in its place (since his note of Mon 7 Dec 2026, 14:29; the whole sheet went down until then), and let go, the kinds are on the sheet ("swipe down to go up the category")', `(the board stood ${mid.by} px down and the sheet ${mid.dy}; level ${after.level}, the sheet at ${after.top.toFixed(1)})`);
  await finger(F, cdp, 'famous', cx, Math.round(s.top + s.h / 2), 0, 230, 10, 50);
  ok(!(await sheetOf(F, 'famous')).open && (await state(F)).sig === '2222', 'and a second pull puts the book away ("in the next one, swipe down just dismisses it completely")');
  // a board that has been scrolled
  await F.setViewportSize({ width: 390, height: 460 });
  const fat = await F.evaluate(() => window.orbiflow.famous.tree().cats.reduce((a, c) => (c.n > a.n ? c : a)).id);
  await openBook(fat);
  s = await sheetOf(F, 'famous');
  if (s.more > 60) {
    await F.evaluate(() => { document.getElementById('famous-body').scrollTop = 50; }); await waitFrames(F, 2);
    await finger(F, cdp, 'famous', cx, Math.round(s.top + s.h / 2), 0, 200, 8, 30);
    const kept = await sheetOf(F, 'famous');
    await F.evaluate(() => { document.getElementById('famous-body').scrollTop = 50; }); await waitFrames(F, 2);
    await finger(F, cdp, 'famous', cx, Math.round(s.headY), 0, 230, 10, 50);
    const byHead = await sheetOf(F, 'famous');
    ok(kept.open && kept.level === 1 && kept.dy === 0 && byHead.open && byHead.level === 0, 'a board that is scrolled down: a finger drawn down on it is the board\'s own (the bag stays); on the head it is a pull, and goes up to the kinds', `(the board had ${s.more.toFixed(0)} px more to show; after the finger on the board: level ${kept.level}; on the head: level ${byHead.level})`);
  } else ok(false, 'a board that is scrolled down: the fullest bag has more than a screen of 460 px shows', `(${fat}: ${s.more})`);
  await ctx.close();

  // less motion asked for: the sheet goes at once
  ({ ctx, page: F } = await open({ ...phone, reducedMotion: 'reduce' }, 'k=2222', true, true));
  await rest(F);
  cdp = await ctx.newCDPSession(F);
  await F.evaluate(() => window.orbiflow.famous.open()); await F.waitForFunction(() => window.orbiflow.famous.state().open); await waitFrames(F, 3);
  s = await sheetOf(F, 'famous');
  await finger(F, cdp, 'famous', Math.round((s.left + s.right) / 2), Math.round(s.headY), 0, 230, 10, 30, false);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await waitFrames(F, 2);
  ok(!(await F.evaluate(() => window.orbiflow.famous.state().open)), 'where less motion is asked for, the sheet is gone as the finger leaves, with no way out to wait for');
  await ctx.close();

  // ---- the information sheet, on a phone
  let P;
  ({ ctx, page: P } = await open({ ...phone, colorScheme: 'dark' }, 'k=*632', true, true));
  await rest(P);
  cdp = await ctx.newCDPSession(P);
  const openInfo = async () => { await P.tap('#info-btn'); await P.waitForFunction(() => window.orbiflow.about.state().open); await still(P, 'about'); };
  await openInfo();
  s = await sheetOf(P, 'about');
  const ax = Math.round((s.left + s.right) / 2);
  mid = await finger(P, cdp, 'about', ax, Math.round(s.headY), 0, 60, 6, 60);
  after = await sheetOf(P, 'about');
  ok(Math.abs(mid.dy - 50) < 1.5 && after.open && after.dy === 0 && Math.abs(after.top - s.top) < 0.5, 'the information sheet, a phone: pulled 60 px down by its head and let go, it follows and comes back', `(it stood ${mid.dy} px down)`);
  mid = await finger(P, cdp, 'about', ax, Math.round(s.headY), 0, 240, 10, 50);
  ok(mid.dy > 200 && !(await P.evaluate(() => window.orbiflow.about.state().open)) && (await state(P)).sig === '*632', 'pulled 240 px down and let go, it is put away ("I should be able to swipe down to dismiss it on my phone")');
  await openInfo();
  for (let i = 0; i < 3 && (await sheetOf(P, 'about')).open; i++) await finger(P, cdp, 'about', ax, Math.round(s.top + 0.45 * s.h), 0, 150, 1, 0);
  ok(!(await P.evaluate(() => window.orbiflow.about.state().open)), 'a flick down on the card, which stands at its top, puts it away as well');
  await openInfo();
  s = await sheetOf(P, 'about');
  if (s.more > 60) {
    await P.evaluate(() => { document.getElementById('about-body').scrollTop = 50; }); await waitFrames(P, 2);
    await finger(P, cdp, 'about', ax, Math.round(s.top + 0.45 * s.h), 0, 220, 8, 30);
    const kept = await sheetOf(P, 'about');
    ok(kept.open && kept.dy === 0, 'a card that is scrolled down: a finger drawn down on it is the card\'s own, and the sheet stays', `(${s.more.toFixed(0)} px more to show)`);
  } else ok(false, 'a card that is scrolled down: the card of *632 has more than the phone shows', `(${s.more})`);
  // the sheet's ground: thinner at the two margins, whole under the words and at the head
  await P.evaluate(() => { document.getElementById('about-body').scrollTop = 0; document.getElementById('about').style.background = 'rgb(255, 0, 0)'; }); await waitFrames(P, 3);
  const redAt = async () => {
    const b64 = (await P.screenshot()).toString('base64');
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const k = img.width / window.innerWidth, sh = document.querySelector('.about-sheet').getBoundingClientRect();
      const at = (x, y) => { const d = g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data; return d[0] - (d[1] + d[2]) / 2; };
      const y = sh.top + 0.6 * sh.height;
      return { edge: at(sh.left + 3, y), edgeR: at(sh.right - 4, y), col: at(sh.left + 24, y), head: at(sh.left + 90, sh.top + 6), deep: at(sh.left + 26, sh.top + 25) };
    }, b64);
  };
  const thin = await redAt();
  await P.evaluate(() => document.getElementById('about').style.setProperty('--a-side', '1')); await waitFrames(P, 3);
  const whole = await redAt();
  const side = await P.evaluate(() => { const sh = document.querySelector('.about-sheet'), b = getComputedStyle(sh, '::before'); return { own: getComputedStyle(sh).backgroundImage, ground: b.backgroundImage.slice(0, 40), mask: (b.maskImage || b.webkitMaskImage || 'none').slice(0, 30) }; });
  ok(side.own === 'none' && /gradient/.test(side.ground) && /gradient/.test(side.mask) && thin.edge > whole.edge + 25 && thin.edgeR > whole.edgeR + 25 && Math.abs(thin.head - whole.head) <= 3 && Math.abs(thin.col - whole.col) <= 3 && Math.abs(thin.deep - whole.deep) <= 3, 'with a red ground put behind it, the sheet lets more through at its two margins than it would whole, and no more under the words or in its head, just inside the margin ("find some area where I\'m not reading, maybe on the sides of the screen ... and decrease the opacity a little bit")', `(red through the left margin ${thin.edge.toFixed(0)} for ${whole.edge.toFixed(0)} whole, the right ${thin.edgeR.toFixed(0)} for ${whole.edgeR.toFixed(0)}, the head ${thin.head.toFixed(0)} for ${whole.head.toFixed(0)}; under the words ${thin.col.toFixed(0)} for ${whole.col.toFixed(0)})`);
  await ctx.close();

  // a desk: nothing has moved
  let D;
  ({ ctx, page: D } = await open({ viewport: { width: 1280, height: 800 } }, 'k=2222', true, true));
  await rest(D);
  await D.click('#famous-key', { button: 'right' }); await D.waitForFunction(() => window.orbiflow.famous.state().open); await still(D, 'famous');
  await D.click('#famous-down'); await D.waitForTimeout(300);
  const clicked = !(await D.evaluate(() => window.orbiflow.famous.state().open));
  if (!clicked) await D.evaluate(() => window.orbiflow.famous.close());
  await D.click('#famous-key', { button: 'right' }); await D.waitForFunction(() => window.orbiflow.famous.state().open); await still(D, 'famous');
  await D.keyboard.press('Shift+Tab'); await D.keyboard.press('Tab');
  await D.evaluate(() => window.orbiflow.famous.go('friezes')); await still(D, 'famous');
  const inBag = await D.evaluate(() => { const b = document.getElementById('famous-down'), u = document.getElementById('famous-back'); return { down: b.getBoundingClientRect().width, up: u.getBoundingClientRect().width }; });
  ok(clicked && inBag.down === 0 && inBag.up > 0, 'a desk: the arrow puts the book away at a click; in an open bag its place is the key Up\'s, and it is not shown', `(the arrow ${inBag.down} px wide, Up ${inBag.up.toFixed(0)})`);
  await ctx.close();
}, 15);
