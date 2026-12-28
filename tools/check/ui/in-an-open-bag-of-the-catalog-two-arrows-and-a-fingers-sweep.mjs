import { section, ok, waitFrames, open, state, rest } from '../harness.mjs';

// ---- the catalog: from one kind to the next (his notes of Sun 6 Dec 2026, 06:56 and 07:00)
section('his notes of Sun 6 Dec 2026, 06:56 and 07:00: in an open bag of the catalog two arrows and a finger\'s sweep go to the kind before and the next; no cross', async () => {
  const fs = (pg) => pg.evaluate(() => {
    const s = window.orbiflow.famous.state(), box = (id) => { const e = document.getElementById(id); if (!e) return null; const q = e.getBoundingClientRect(); return { w: q.width, h: q.height, left: q.left, right: q.right, top: q.top, off: !!e.disabled, seen: q.width > 0 && getComputedStyle(e).visibility !== 'hidden', name: e.getAttribute('aria-label') || '' }; };
    const sheet = document.querySelector('#famous .famous-sheet').getBoundingClientRect(), a = document.activeElement;
    return { open: s.open, level: s.level, cat: s.cat, before: s.before, after: s.after, from: s.from, keys: s.keys.length, prev: box('famous-prev'), next: box('famous-next'), back: box('famous-back'), cross: !!document.getElementById('famous-close') || !!document.querySelector('#famous .famous-shut'), sheet: { left: sheet.left, right: sheet.right, top: sheet.top, bottom: sheet.bottom }, focus: a ? a.id || (a.dataset && (a.dataset.id || a.dataset.open)) || '' : '', anim: document.getElementById('famous-list').getAnimations().length };
  });
  const still = async (pg) => { await pg.waitForFunction(() => document.getElementById('famous').getAnimations({ subtree: true }).length === 0 && !window.orbiflow.famous.state().slide.on && !window.orbiflow.famous.state().slide.ghosts, null, { timeout: 8000 }); await waitFrames(pg, 2); };
  let { ctx, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=2222', true, true);
  await rest(F);
  // (the whole book, by the key's right button: a press opens the short one since Sun 20 Dec 2026, his note of 11:43, "the single press should just give me these three, three tabs")
  const wholeBook = async () => { await F.click('#famous-key', { button: 'right' }); await F.waitForFunction(() => window.orbiflow.famous.state().open); await still(F); };
  await wholeBook();
  let s = await fs(F);
  ok(s.open && s.level === 0 && !s.cross && !s.prev.seen && !s.next.seen && s.sheet.top > 40 && s.sheet.left > 40, 'the catalog\'s first level has no cross and no arrows: the bags alone, on a card with the page round it to tap', `(the card from ${Math.round(s.sheet.left)}, ${Math.round(s.sheet.top)})`);
  await F.click('.famous-sign[data-open="friezes"]'); await still(F);
  s = await fs(F);
  ok(s.level === 1 && s.cat === 'friezes' && s.keys === 7 && s.prev.seen && s.next.seen && !s.prev.off && !s.next.off && s.prev.w >= 44 && s.prev.h >= 44 && s.next.w >= 44 && s.next.h >= 44 && s.prev.left >= s.sheet.left && s.prev.left < s.sheet.left + 30 && s.next.right <= s.sheet.right && s.next.right > s.sheet.right - 30 && s.back.seen && /^Up/.test(s.back.name) && s.back.left >= s.prev.right - 1 && s.back.right <= s.next.left + 1 && Math.abs((s.back.left + s.back.right) / 2 - (s.sheet.left + s.sheet.right) / 2) <= 1 && Math.abs(s.prev.top - s.next.top) <= 1 && !s.cross, 'the friezes\' bag opens (its seven groups), and its head is three keys in a line: an arrow at the left end, Up in the middle, an arrow at the right end, 44 px each (his note of 12:14: "There should be a left and right button and up in the middle")', `(the arrows ${Math.round(s.prev.left - s.sheet.left)} px and ${Math.round(s.sheet.right - s.next.right)} px from the card's sides; Up's place from ${Math.round(s.back.left - s.sheet.left)} to ${Math.round(s.back.right - s.sheet.left)} of ${Math.round(s.sheet.right - s.sheet.left)} px)`);
  ok(/^The kind before: Rosettes/.test(s.prev.name) && /^The next kind: Wallpaper Groups/.test(s.next.name) && s.before === 'rosettes' && s.after === 'wallpapers', 'they are named for a reader by where they lead: from the friezes, left to the rosettes and right to the wallpaper groups ("when in frieze groups, I wanna go right to get the wallpaper groups or left to go to rosette groups")', `("${s.prev.name}" | "${s.next.name}")`);
  // (the push is the page's own since Mon 7 Dec 2026: slide.js. It is looked for at every frame, from before the press: asked
  //  for after it, it was over already on a busy machine)
  await F.evaluate(() => { window.__pushed = 0; const look = () => { if (window.__pushed < 0) return; if (window.orbiflow.famous.state().slide.on) window.__pushed++; requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await F.click('#famous-next'); await F.waitForFunction(() => window.orbiflow.famous.state().cat === 'wallpapers'); await waitFrames(F, 1);
  await still(F); s = await fs(F);
  const pushed = await F.evaluate(() => { const n = window.__pushed; window.__pushed = -1; return n; });
  ok(s.cat === 'wallpapers' && s.keys === 17 && s.from === 'right' && pushed >= 1 && s.focus === 'famous-next' && s.level === 1, 'the right arrow: the wallpaper groups, their trays coming in from the right; the keyboard stays on the arrow', `(${s.keys} keys; focus on ${s.focus})`);
  await F.click('#famous-prev'); await still(F); await F.click('#famous-prev'); await still(F);
  s = await fs(F);
  // (how many rosettes there are is the catalogue's to say: twelve until his ask of Thu 10 Dec 2026, 10:39, "Augment the
  //  catalog with entries from bulatov", and sixteen since)
  const roses = await F.evaluate(() => window.orbiflow.famous.tree().entries.filter((e) => e.cat === 'rosettes').length);
  ok(s.cat === 'rosettes' && s.from === 'left' && s.focus === 'famous-prev' && roses >= 12 && s.keys === roses, 'the left arrow twice: the friezes, then the rosettes, each of the catalogue\'s a key, from the left', `(${s.keys} keys of ${roses})`);
  await F.click('#famous-prev'); await still(F);
  s = await fs(F);
  const first = s.cat === 'spherical' && s.prev.off && !s.next.off && /none, this is the first$/.test(s.prev.name) && s.focus === 'famous-next';
  await F.keyboard.press('PageUp'); await waitFrames(F, 2);
  const stays = (await fs(F)).cat === 'spherical';
  const seenCats = [s.cat];
  for (let i = 0; i < 7; i++) { await F.keyboard.press('PageDown'); await waitFrames(F, 2); seenCats.push((await fs(F)).cat); }
  await still(F); s = await fs(F);
  ok(first && stays && seenCats.join() === 'spherical,rosettes,friezes,wallpapers,hyperbolic-triangles,modular-cusped,funnels-schottky,surfaces-moduli' && s.next.off && !s.prev.off && /none, this is the last$/.test(s.next.name), 'the kinds are read in a line, from the first to the last and no further: at an end its arrow is gray; Page Down and Page Up step as the arrows do', `(${seenCats.join(' ')})`);
  await F.keyboard.press('PageDown'); await waitFrames(F, 2);
  // (his note of 12:14: "the keyboard left to right actions should go between categories")
  await F.keyboard.press('ArrowRight'); await waitFrames(F, 2);
  const kEnd = await fs(F);
  await F.keyboard.press('ArrowLeft'); await still(F);
  const kL = await fs(F);
  await F.keyboard.press('ArrowLeft'); await still(F);
  const kL2 = await fs(F);
  await F.keyboard.press('ArrowRight'); await still(F);
  const kR = await fs(F);
  ok(kEnd.cat === 'surfaces-moduli' && kL.cat === 'funnels-schottky' && kL.from === 'left' && kL2.cat === 'modular-cusped' && kR.cat === 'funnels-schottky' && kR.from === 'right' && kR.level === 1 && kR.focus && !/^famous-/.test(kR.focus), 'the keyboard\'s left and right arrows go between the kinds as the head\'s two do, and stop at the last; the keyboard is then on a key of the kind stepped to', `(${kEnd.cat}, ${kL.cat}, ${kL2.cat}, ${kR.cat}; focus on ${kR.focus})`);
  await F.keyboard.press('Home'); await waitFrames(F, 1);
  const f0 = (await fs(F)).focus;
  await F.keyboard.press('ArrowDown'); await waitFrames(F, 1);
  const f1 = (await fs(F)).focus;
  await F.keyboard.press('ArrowUp'); await waitFrames(F, 1);
  const f2 = await fs(F);
  await F.keyboard.press('ArrowUp'); await still(F);
  s = await fs(F);
  ok(f0 && f1 && f1 !== f0 && !/^famous-/.test(f1) && f2.level === 1 && f2.focus && !/^famous-/.test(f2.focus) && s.level === 0 && s.focus === 'funnels-schottky', 'the arrows down and up still go from line to line within the bag, and up from the top line is the key Up: the bags, with the keyboard on the sign of the bag it came out of', `(${f0}, down to ${f1}, up to ${f2.focus}, up again: level ${s.level}, on ${s.focus})`);
  await F.evaluate(() => window.orbiflow.famous.go('friezes')); await still(F);
  await F.click('#famous-back'); await still(F);
  s = await fs(F);
  ok(s.level === 0 && !s.prev.seen && !s.next.seen && s.from === 'above', 'the key Up leads to the bags, where the arrows are gone again (the bags come in from above since his note of Mon 7 Dec 2026, 14:29; from no side until then)', `(from "${s.from}")`);
  await F.evaluate(() => window.orbiflow.famous.go('rosettes')); await still(F);
  await F.click('#famous-next'); await still(F); await F.click('#famous-next'); await still(F);
  await F.click('.famous-tile[data-id="wp-333"]'); await F.waitForFunction(() => !window.orbiflow.famous.state().open); await rest(F);
  ok((await state(F)).sig === '333', 'a key of a bag stepped to chooses its group', `(${(await state(F)).sig})`);
  await wholeBook();
  s = await fs(F);
  await F.mouse.click(Math.round(s.sheet.left / 2), Math.round(s.sheet.top / 2)); await F.waitForFunction(() => !window.orbiflow.famous.state().open);
  ok(s.level === 1 && s.cat === 'wallpapers' && !(await fs(F)).open, 'opened again it is where it was left, and a click outside the card closes it ("clicking outside of the card closes the card")');
  await ctx.close();

  // a finger, on a screen the size of an iPad's and on a phone's
  for (const [what, view] of [['an iPad', { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true }], ['a phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]]) {
    ({ ctx, page: F } = await open(view, 'k=2222', true, true));
    await rest(F);
    await F.evaluate(() => { window.orbiflow.famous.go('friezes'); window.orbiflow.famous.open(); }); await still(F);
    const cdp = await ctx.newCDPSession(F);
    // (every event says when it happened, so that the hand's pace is the one meant here whatever the machine is doing. Told
    //  by the machine's own clock a quick sweep was a slow one on a busy machine, and this check failed by turns)
    let when = 0;
    const touch = (type, touchPoints, dt) => { when += dt / 1000; return cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: when }); };
    const sweep = async (x0, y0, dx, dy, n = 6, ms = 16) => {
      when = Math.max(when + 1, Date.now() / 1000);
      await touch('touchStart', [{ x: x0, y: y0, id: 1 }], 0);
      for (let i = 1; i <= n; i++) { await touch('touchMove', [{ x: Math.round(x0 + (dx * i) / n), y: Math.round(y0 + (dy * i) / n), id: 1 }], ms); await F.waitForTimeout(ms); }
      await touch('touchEnd', [], ms);
      await waitFrames(F, 2); await still(F);
    };
    s = await fs(F);
    const cx = Math.round((s.sheet.left + s.sheet.right) / 2), cy = Math.round((s.sheet.top + s.sheet.bottom) / 2);
    await sweep(cx + 70, cy, -150, 8);
    const a = await fs(F);
    await sweep(cx - 70, cy, 150, -6); await sweep(cx - 70, cy, 150, 4);
    const b = await fs(F);
    await sweep(cx, cy + 80, 10, -140);
    const c = await fs(F);
    await sweep(cx - 15, cy, 34, 0);
    const d = await fs(F);
    await sweep(cx + 70, cy, -90, 0, 6, 180);                              // (slow, and short of a third of the board: since Mon 7 Dec 2026 a slow one that goes far goes on)
    const e = await fs(F);
    ok(a.cat === 'wallpapers' && a.from === 'right' && b.cat === 'rosettes' && b.from === 'left' && c.cat === 'rosettes' && d.cat === 'rosettes' && e.cat === 'rosettes' && e.open && e.level === 1 && (await state(F)).sig === '2222', `${what}: a finger swept to the left goes to the next kind, swept to the right to the one before ("The swipe should work on iPad"); a sweep upward, a short one and a slow one do nothing (a pull down goes up to the kinds since his note of 15:59, which has its own section); no group is chosen by a sweep`, `(${a.cat}, ${b.cat}, ${c.cat}, ${d.cat}, ${e.cat})`);
    await F.tap('#famous-next'); await still(F);
    const t = await fs(F);
    await F.evaluate(() => window.orbiflow.famous.back()); await still(F);
    const l0 = await fs(F);
    await sweep(cx + 70, cy, -150, 0);
    const l1 = await fs(F);
    ok(t.cat === 'friezes' && t.prev.w >= 44 && t.next.w >= 44 && t.next.right <= view.viewport.width && l0.level === 0 && l1.level === 0 && l1.open, `${what}: the arrows are there to tap as well; on the bags a sweep does nothing`, `(arrows of ${Math.round(t.prev.w)} px)`);
    if (what === 'a phone') {
      ok(t.sheet.top >= 20, 'a phone: the page shows above the card, to tap and close it', `(${Math.round(t.sheet.top)} px)`);
      await F.touchscreen.tap(Math.round(view.viewport.width / 2), Math.max(4, Math.round(t.sheet.top / 2))); await F.waitForFunction(() => !window.orbiflow.famous.state().open);
      ok(!(await fs(F)).open, 'a phone: a tap there closes it');
    }
    await ctx.close();
  }
}, 16);
