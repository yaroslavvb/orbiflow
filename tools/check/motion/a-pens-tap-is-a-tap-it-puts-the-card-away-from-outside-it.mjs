import { section, ok, waitFrames, open, state, rest } from '../harness.mjs';
import { endAt } from '../helpers/end-at.mjs';

// ---- his note of Sat 5 Dec 2026, 23:25: the pen ("When I click 'I' to get the information card, I should be able
// to get out of 'I' by clicking outside with the pen. Right now, clicking outside with a finger on my iPad dismisses
// the information card, but clicking with the pen does not. So normalize, more generally: the pen on an iPad should
// behave ... largely like the finger"). The browser makes no click of a pen's tap when the tip slid a little on its
// way up; so the page makes the click itself as the pen goes up, on every key and on the ground round a sheet, and
// drops the browser's own click if one comes after all. On the two pictures a pen's way is how far it is from where
// it came down, so that a tip that trembles has tapped. A pen made in the page sends no click, as Safari's does not
// when the tip slid; a pen made by the browser (its debugging port) sends the click a mouse would.
section('his note of Sat 5 Dec 2026, 23:25: a pen\'s tap is a tap: it puts the card away from outside it, presses a key once, and chooses on the pictures', async () => {
  const pad = { viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const { ctx, page: P } = await open(pad, 'k=3333&print=chain', true, true);
  await rest(P);
  /** A pen made in the page: down at (x, y), o.way (moves, px from there), up at the last of them after o.ms (60): pointer events only, no click. */
  const pen = (x, y, o = {}) => P.evaluate(async ([x, y, o]) => {
    const el = document.elementFromPoint(x, y), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const ev = (type, q) => el.dispatchEvent(new PointerEvent(type, { pointerId: 61, pointerType: 'pen', isPrimary: true, clientX: x + q[0], clientY: y + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.4 }));
    const way = o.way || [[2, 1], [5, 3]];
    ev('pointerdown', [0, 0]);
    for (const q of way) { await wait(o.each || 8); ev('pointermove', q); }
    await wait(o.ms || 60);
    ev('pointerup', way.length ? way[way.length - 1] : [0, 0]);
    await wait(30);
  }, [x, y, o]);
  /** A pen the browser makes: pressed and let go at (x, y). The browser sends its own click after it. */
  const cdp = await ctx.newCDPSession(P);
  const penReal = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, pointerType: 'pen' });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, pointerType: 'pen' });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen' });
    await P.waitForTimeout(120);
  };
  const info = async () => (await state(P)).info === true;
  const taps = () => P.evaluate(() => window.orbiflow.penTaps());
  const mid = (sel) => P.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  /** A place on the ground round the card's sheet: the dialog itself is under it. */
  const beside = () => P.evaluate(() => {
    const d = document.getElementById('about'), s = d.querySelector('.about-sheet').getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    for (const q of [[W / 2, s.top / 2], [s.left / 2, H / 2], [W / 2, (s.bottom + H) / 2], [(s.right + W) / 2, H / 2], [12, 12]]) if (q[0] > 2 && q[1] > 2 && q[0] < W - 2 && q[1] < H - 2 && document.elementFromPoint(q[0], q[1]) === d) return q;
    return null;
  });
  const up = async () => { await P.tap('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 4); await P.waitForTimeout(350); };

  // -- the card, from outside it
  await up();
  let at = await beside();
  const t0 = await taps();
  if (at) await pen(at[0], at[1]);
  await waitFrames(P, 2);
  const shut1 = !(await info()), t1 = await taps();
  ok(!!at && shut1 && t1.made === t0.made + 1, 'the ⓘ\'s card is up, and a pen taps beside it, its tip sliding 6 px on its way up, so that the browser makes no click of it: the card is put away', at ? `(tapped at ${at.map((v) => Math.round(v)).join(', ')}; the card is ${shut1 ? 'away' : 'STILL UP'})` : '(no ground round the sheet was found)');
  await up();
  at = await beside();
  if (at) await penReal(at[0], at[1]);
  const shut2 = !(await info());
  await P.waitForTimeout(500);
  const t2 = await taps(), st2 = await state(P);
  ok(!!at && shut2 && !st2.info && t2.made === t1.made + 1 && t2.dropped === t1.dropped + 1 && st2.sel.length === 0 && !st2.dec, 'a pen whose tip stood still, so that the browser sends its click too: the card is put away once, and the browser\'s click is dropped: nothing under the card is pressed by it',
    `(the page's clicks ${t1.made} then ${t2.made}; the browser's dropped ${t1.dropped} then ${t2.dropped})`);
  await up();
  at = await beside();
  if (at) await P.touchscreen.tap(at[0], at[1]);
  await waitFrames(P, 2);
  ok(!!at && !(await info()) && (await taps()).made === t2.made, 'a finger beside the card puts it away as it did, and the page made no click for it');

  // -- the keys
  {
    const ib = await mid('#info-btn');
    await penReal(ib[0], ib[1]);
    await P.waitForTimeout(500);
    const open1 = await info();
    ok(open1, 'a pen on the ⓘ: the card comes up and stays up (the browser\'s click, which lands on the ground round the card that has just come up, is dropped)');
    if (open1) { const cl = await mid('#about-close'); await pen(cl[0], cl[1]); await waitFrames(P, 2); }
    const row = await (async () => { await up().catch(() => {}); return P.evaluate(() => { const b = document.querySelector('#about-body [data-toggle]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2, on: b.getAttribute('aria-expanded') }; }); })();
    if (row) await pen(row.x, row.y);
    const rowNow = await P.evaluate(() => { const b = document.querySelector('#about-body [data-toggle]'); return b ? b.getAttribute('aria-expanded') : null; });
    const cl = await mid('#about-close');
    await pen(cl[0], cl[1]); await waitFrames(P, 2);
    ok(!open1 || (!!row && rowNow !== row.on && !(await info())), 'in the card a pen opens a row, and on the cross puts the card away', row ? `(the row was ${row.on}, then ${rowNow})` : '(no row in the card)');
    // (a key of the bar that one press turns on and the next turns off: the views' key, whose note is up or away.
    // Until Wed 9 Dec 2026 this was asked of the marks' key, which the letter G has replaced)
    // (held, the key has shown every view since Mon 28 Dec 2026, and from the 19th until then a card: a hold is no press, and is told apart here)
    const noteUp = () => P.evaluate(() => { const v = window.orbiflow.views(); return v.whole ? 'long' : v.open; });
    const mk = await mid('#views-key'), on0 = await noteUp();
    await pen(mk[0], mk[1], { way: [[3, 2], [6, 5]] }); await waitFrames(P, 3);
    const on1 = await noteUp();
    await penReal(mk[0], mk[1]);
    await P.waitForTimeout(500);
    const on2 = await noteUp();
    ok(on1 === !on0 && on2 === on0, 'the views\' key: a pen whose tip slid 8 px presses it, and a pen that stood still presses it once, not twice', `(its note ${on0 ? 'up' : 'away'}, then ${on1 ? 'up' : 'away'}, then ${on2 ? 'up' : 'away'})`);
    await pen(mk[0], mk[1], { way: [[10, 4], [22, 8], [30, 10]] }); await waitFrames(P, 3);
    const on3 = await noteUp();
    await pen(mk[0], mk[1], { ms: 900 }); await waitFrames(P, 3);
    const on4 = await noteUp();
    await pen(mk[0], mk[1]); await waitFrames(P, 3);
    const on5 = await noteUp();
    ok(on3 === on2 && on4 === 'long' && !on5, 'a pen that slid 30 px across the key has not pressed it; one that was held on it for most of a second has not either: that is a hold, which lists every view, and the next tap puts the list away', `(its note ${on3 ? 'up' : 'away'}, ${on4 || 'away'}, ${on5 ? 'up' : 'away'})`);
  }

  // -- the pictures: a tip that trembles has tapped
  {
    await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P);
    const tremble = Array.from({ length: 12 }, (_, i) => [i % 2 ? 1.5 : 0, i % 4 < 2 ? 0 : 1]);
    const pt = await P.evaluate(() => { window.orbiflow.shot(); const b = window.orbiflow.marks().big[3], r = document.getElementById('c2').getBoundingClientRect(); return b ? [r.left + b.x, r.top + b.y] : null; });
    if (pt) await pen(pt[0], pt[1], { way: tremble });
    await waitFrames(P, 3);
    const s1 = await state(P);
    ok(!!pt && s1.sel.length === 1, 'with the scissors on, a pen whose tip trembles on a point of the pattern (twelve moves of a pixel and a half, never 3 px from where it came down) has tapped it: the feature is chosen', `(chosen: ${s1.sel.join(' ') || 'nothing'})`);
    // (the Surface: each of its cone points that is in sight, one after another. Since Thu 24 Dec 2026 they are the corners of the shape that the scissors cut. Until then they were the tips of spikes, and
    // the first of them that stood clear was asked, where a tap would pick it)
    await P.evaluate(() => window.orbiflow.setDecompose(false)); await rest(P);
    await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P);
    if (await P.locator('#tab-surface').isVisible()) { await P.tap('#tab-surface'); await P.waitForFunction(() => window.orbiflow.state().main === 'surface' && !window.orbiflow.state().moving); }
    await waitFrames(P, 4);
    const got = [], turnNow = () => P.evaluate(() => JSON.stringify(window.orbiflow.stage.view || null));
    for (const key of (await state(P)).feats) {
      const at = await endAt(P, key), turn0 = await turnNow();
      if (!at) continue;
      await pen(at[0], at[1], { way: tremble });
      await waitFrames(P, 3);
      got.push({ key, sel: (await state(P)).sel.join(' '), still: (await turnNow()) === turn0 });
      await P.evaluate(() => window.orbiflow.choose(null)); await waitFrames(P, 3);
    }
    ok(got.length >= 2 && got.every((x) => x.sel === x.key && x.still), 'and on the Surface: the feature under the trembling tip is chosen, and the figure has not turned', `(${got.map((x) => `${x.key}: ${x.sel || 'nothing'}${x.still ? '' : ', and it turned'}`).join('; ') || 'no feature in sight'})`);
  }
  await ctx.close();
}, 6);
