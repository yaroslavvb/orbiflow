import { MENU_IDS, MENU_LABELS, menuIdsOn } from '../helpers/print-menu.mjs';
import {
  base, section, browser, errors, ok, waitFrames, aboutRest, openBare, open, openPrints, state, pickPrint, rest, inked,
} from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 16:31: "Make the jets the default view, so when I open the app, it opens in jets
// right away. And also make it, uh, rearrange it so jets is at the top, and I can get rid of the, the other one because
// the, the flow. So just have the jet, the jets, uh, and get rid of flow link". The page with no address opens in the
// Jets, and so does a surface typed or picked, until he chooses another print; the Jets head the list; the Fluid has
// left it (an address that names it still shows it, as with Rings and Ripples). An address with no print in it is a
// page in the chainmail, as it was when it was written, and still opens so.
section('his note of Sat 5 Dec 2026, 16:31: the page opens in the Jets, the Jets head the list, the Fluid has left it', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 } }, phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 }).then(() => true, () => false);
  const listOf = (pg) => pg.evaluate(() => ({ values: [...document.querySelectorAll('#print-menu .print-opt')].map((b) => b.dataset.print + (b.hidden ? ':no' : '')).join(' '), names: [...document.querySelectorAll('#print-menu .print-opt .print-name')].map((b) => b.textContent.trim()).join(', '), ticked: [...document.querySelectorAll('#print-menu .print-opt[aria-checked="true"]')].map((b) => b.dataset.print).join(' ') }));
  // (how much of the picture is coloured, in parts of a hundred)
  const coloured = (pg) => pg.evaluate(() => { const d = window.orbiflow.shot().data; let n = 0, col = 0; for (let i = 0; i < d.length; i += 4 * 7) { n++; if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 24) col++; } return (100 * col) / n; });
  const type = async (pg, text, sig) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await waitFrames(pg, 3);
    return state(pg);
  };
  // (the Geodesics stood at its foot from Wed 9 Dec 2026, his note of Tue 8 Dec, 22:40, "add it to the list of patterns",
  //  to Fri 11 Dec, his note of 12:09, "I can get rid of the geodesics")
  const LIST = MENU_IDS.map((id) => (id === 'checker' ? 'checker:no' : id)).join(' '), NAMES = MENU_LABELS.join(', ');
  // (a surface without pairs of pants to show hides the Pants: the page's own opening surface, a round one, a frieze.
  // BARE is the list as listOf says it there, the hidden line marked; SEEN the lines in sight. LIST is the same of a surface with pairs of pants, whose tile has sides that are no mirrors: that hides the Checkerboard)
  const BARE = MENU_IDS.map((id) => (id === 'pants' ? 'pants:no' : id)).join(' '), SEEN = menuIdsOn(false, true).join(' ');

  // -- the page with no address
  const { ctx, page: P } = await open(desk, '', true, true);
  const up = await jetsUp(P);
  const st = await state(P), l0 = await listOf(P);
  await P.evaluate(() => window.orbiflow.jetsStep(240)); await waitFrames(P, 2);
  const ink = await coloured(P);
  const keys = await P.evaluate(() => { const shown = (id) => { const el = document.getElementById(id); return !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden'; }; return { marks: window.orbiflow.state().marksOn, pencil: shown('draw-btn'), main: window.orbiflow.state().main }; });
  ok(up && st.sig === '*642' && st.print === 'jets' && l0.ticked === 'jets' && ink > 1 && keys.pencil && st.main === 'pattern', 'the page with no address opens in the Jets: *642 with its features streaming at once, nothing pressed, "Jets" ticked in the list and the pencil in the picture\'s corner (his note of 16:31: "when I open the app, it opens in jets right away")', `(print ${st.print}, ${ink.toFixed(1)} % of the picture coloured after 240 steps, the marks shown: ${keys.marks})`);
  ok(st.address === 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1', 'its address names the Jets and default Time + Color assignment: an address with no print in it is a page in the chainmail, as every one written before this day is', `(${st.address})`);

  // -- the list: the Jets at its head, no Fluid
  {
    await openPrints(P, true); await P.waitForFunction(() => !document.getElementById('print-menu').hidden); await waitFrames(P, 2);
    const g = await P.evaluate(() => { const m = document.getElementById('print-menu').getBoundingClientRect(); const o = [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { k: b.dataset.print, y: r.top, h: r.height }; }); return { top: o.map((x) => x.k).join(' '), rising: document.getElementById('print-menu').dataset.compact === '1' || o.every((x, i) => !i || (x.k === 'clocks' ? Math.abs(x.y - o[i - 1].y) < 1 : x.y > o[i - 1].y)), least: Math.min(...o.map((x) => x.h)), inside: m.top >= 0 && m.left >= 0 && m.right <= innerWidth + 0.5 && m.bottom <= innerHeight + 0.5, focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.print : '' }; });
    await P.keyboard.press('Escape'); await waitFrames(P, 2);
    // (in two columns where the window has not the height for a line to each: rising is then the columns' own matter. So it is here since the Checkerboard came, Fri 1 Jan 2027)
    ok(l0.values === BARE && l0.names === NAMES && g.top === SEEN && g.rising && g.inside && g.focus === 'jets', 'the list of prints has the Jets at its head, then the Waves, Voronoi, Scrolls and Clocks on one line, Weave, Pebbles and Draw; the Fluid is not in it, nor the Pinwheels since Sun 6 Dec 2026 ("rearrange it so jets is at the top, and ... get rid of the ... other one")', `(${l0.names}; opened by its key, the one in focus is ${g.focus})`);
  }

  // -- a surface typed, and one picked from the book, comes up in the Jets
  {
    const rows = [['237', '237', 'k=237&p=012&c=&print=jets'], ['*532', '*532', 'k=*532&print=jets'], ['2222', '2222', null], ['22i', '22∞', 'k=22i&print=jets'], ['5.', '5•', 'k=5.&print=jets']];
    const wrong = [], said = [];
    for (const [text, sig, address] of rows) {
      const s = await type(P, text, sig);
      const j = await jetsUp(P);
      const a = (await state(P)).address;
      said.push(`${sig}: ${s.print}`);
      if (!(s.sig === sig && s.print === 'jets' && j && (address === null ? /&print=jets$/.test(a) : a === address))) wrong.push(`${text}: ${s.sig}, ${s.print}, up ${j}, ${a}`);
    }
    // (one press opens the short book since Sun 20 Dec 2026, 11:43, "the single press should just give me these three, three
    //  tabs": the seventeen wallpapers are the first of the three, and ○ is a key there)
    await P.click('#famous-key'); await P.waitForFunction(() => window.orbiflow.famous.state().open); await waitFrames(P, 3);
    await P.click('.famous-tile[data-id="wp-o"]'); await P.waitForFunction(() => !window.orbiflow.famous.state().open); await rest(P);
    const b = await state(P), bj = await jetsUp(P);
    // (and one put up from the ⓘ's sheet: a relative's card, and "Show ... on the page" on it)
    await P.click('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await aboutRest(P);
    const kin = P.locator('#about-body .ab-kinkey[data-go]');
    let ab = { sig: '', print: '' }, abj = false;
    if (await kin.count()) {
      await kin.first().click(); await waitFrames(P, 2); await aboutRest(P);
      await P.click('#about .ab-show[data-show]'); await P.waitForFunction(() => window.orbiflow.state().sig !== 'o', null, { timeout: 15000 }).catch(() => null); await rest(P); await aboutRest(P);
      ab = await state(P); abj = await jetsUp(P);
    }
    await P.keyboard.press('Escape'); await P.waitForFunction(() => window.orbiflow.state().info !== true, null, { timeout: 5000 }).catch(() => null); await aboutRest(P);
    const shut = (await state(P)).info !== true;
    ok(wrong.length === 0 && b.sig === 'o' && b.print === 'jets' && bj && ab.sig && ab.sig !== 'o' && ab.print === 'jets' && abj && shut, 'a surface typed comes up in the Jets (a hyperbolic one, a sphere, a flat one, a frieze, a rosette), and so does one picked from the book, and one put up from the ⓘ\'s sheet', wrong.length ? `(${wrong.join('; ')})` : `(${said.join(', ')}; the book's ○: ${b.print}; from the sheet, ${ab.sig}: ${ab.print})`);
  }

  // -- his own choice stays: Voronoi chosen, the next surface typed comes up in it, and its address names it
  {
    await pickPrint(P, 'chain'); await P.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(P, 3);
    const c = await state(P), lc = await listOf(P);
    const t = await type(P, '237', '237');
    const { ctx: c2, page: Q } = await open(desk, t.address, true, true);
    await rest(Q);
    const q = await state(Q), lq = await listOf(Q);
    ok(c.print === 'chain' && lc.ticked === 'chain' && /(^|&)print=chain(&|$)/.test(c.address) && t.sig === '237' && t.print === 'chain' && /(^|&)print=chain(&|$)/.test(t.address) && q.print === 'chain' && lq.ticked === 'chain' && (await inked(Q, 'c2')) > 12, 'another print chosen from the list stays: with Voronoi ticked, the next surface typed comes up in the chainmail; its address names the chainmail, and opens in it', `(${c.sig}: ${c.address}; typed 237: ${t.print}, ${t.address})`);
    await c2.close();
  }
  await ctx.close();

  // -- an address with no print in it: the print the page opens in, the Jets, since his note of 17:25 that day ("when I
  // switch the orbifold, it reuses the same pattern type for the next one"). Until then it showed the chainmail, a
  // frieze's its commas: the one way a surface could come that lost the print he had chosen.
  {
    const got = [];
    for (const [hash, want] of [['k=3333', 'jets'], ['k=237', 'jets'], ['k=*532', 'jets'], ['k=22i', 'jets'], ['k=5.', 'jets']]) {
      const { ctx: ac, page: A } = await openBare(desk, hash);
      await jetsUp(A);
      const s = await state(A), l = await listOf(A);
      got.push([hash, s.print, want, l.ticked === want && new RegExp('(^|&)print=' + want + '(&|$)').test(s.address), l.values.replace(/ ?[a-z]+:no/g, '').trim()]);
      if (hash === 'k=3333') { const t = await type(A, '237', '237'); got.push(['typed 237 after it', t.print, 'jets', /(^|&)print=jets(&|$)/.test(t.address), (await listOf(A)).values.replace(/ ?[a-z]+:no/g, '').trim()]); }
      await ac.close();
    }
    ok(got.every(([hash, p, want, fine, menu]) => p === want && fine && menu === (hash === 'k=5.' ? 'jets fields scrolls clocks wheels triskele draw' : menuIdsOn(/3333|237/.test(hash), hash === 'k=*532').join(' '))), 'an address that names no print opens in the print the page opens in, the Jets (a hyperbolic surface, a sphere, a frieze, a rosette), with that print ticked and named in the address the page then writes; a surface typed on such a page comes up in the Jets too', `(${got.map(([h, p]) => `${h}: ${p}`).join('; ')})`);
  }

  // -- the Fluid: off the list, and still shown by an address that names it, which puts its name back in the list
  {
    const { ctx: fc, page: F } = await open(desk, 'k=3333&print=fluid', true, true);
    await F.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'fluid' && fl.ready && fl.active; }, null, { timeout: 20000 }).catch(() => null);
    const s = await state(F), l = await listOf(F);
    const pencil = await F.evaluate(() => !!document.getElementById('draw-btn')?.checkVisibility({ visibilityProperty: true }));
    await pickPrint(F, 'jets'); const j = await jetsUp(F);
    const l2 = await listOf(F);
    const { ctx: gc, page: G } = await open(desk, '', true, true);
    await jetsUp(G);
    await G.evaluate(() => window.orbiflow.setPrint('fluid'));
    await G.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'fluid' && fl.ready && fl.active; }, null, { timeout: 20000 }).catch(() => null);
    const gs = await state(G), gl = await listOf(G);
    ok(s.print === 'fluid' && /&print=fluid$/.test(s.address) && l.values === LIST + ' fluid' && l.names === NAMES + ', Fluid' && l.ticked === 'fluid' && pencil && j && l2.ticked === 'jets' && l2.values === LIST + ' fluid' && gs.print === 'fluid' && gl.values === BARE + ' fluid' && gl.ticked === 'fluid', 'the Fluid has left the list, and the page can still show it: an address that names it opens it, with the pencil, and the list then has its name at the foot (as with Rings and Ripples); the Jets are one tap away', `(${l.names}; ticked ${l.ticked}, then ${l2.ticked})`);
    await fc.close(); await gc.close();
  }

  // -- the old Pinwheels, which the page calls Planks since the new ones came on Fri 1 Jan 2027 (`wheels`): off the list since Sun 6 Dec 2026 (his note of 15:52: "Get rid of the pinwheels category. It's
  // not that informative"), and still shown by an address that names them, which puts their name back in the list
  {
    const { ctx: wc, page: Wp } = await open(desk, 'k=2345&print=pinwheels', true, true);
    await Wp.waitForFunction(() => { const s = window.orbiflow.state(); return s.print === 'pinwheels' && !s.moving; }, null, { timeout: 20000 }).catch(() => null);
    await rest(Wp);
    const s = await state(Wp), l = await listOf(Wp), ink = await inked(Wp, 'c2');
    await pickPrint(Wp, 'jets'); const j = await jetsUp(Wp);
    const l2 = await listOf(Wp);
    ok(s.print === 'pinwheels' && /&print=pinwheels(&|$)/.test(s.address) && !s.pane && ink > 6 && l.values === LIST + ' pinwheels' && l.names === NAMES + ', Planks' && l.ticked === 'pinwheels' && j && l2.ticked === 'jets' && l2.values === LIST + ' pinwheels',
      'the planks, the old Pinwheels, have left the list, and the page can still show them: a page opened on an address that names them (print=pinwheels) draws them itself, and its list then has their name at the foot, ticked; the Jets are one tap away', `(${l.names}; ticked ${l.ticked}, then ${l2.ticked}; ${ink} colours)`);
    await wc.close();
  }

  // -- a browser that gives no WebGL2 has no fluid: the page comes up all the same, in the chainmail
  {
    const nctx = await browser.newContext(desk);
    await nctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' ? null : g.call(this, kind, ...a); }; });
    const N = await nctx.newPage();
    N.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    N.on('pageerror', (e) => errors.push(e.message));
    await N.goto(base, { waitUntil: 'load' });
    const came = await N.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 15000 }).then(() => true, () => false);
    let s = {}, l = {}, paint = 0, t = {};
    if (came) { await rest(N); s = await state(N); l = await listOf(N); paint = await inked(N, 'c2'); t = await type(N, '237', '237'); }
    ok(came && s.sig === '*642' && s.print === 'chain' && l.ticked === 'chain' && /(^|&)print=chain(&|$)/.test(s.address) && paint > 12 && t.print === 'chain', 'with no WebGL2 the page comes up (it stopped while opening before: a stage that cannot draw had no setTheme), and in the chainmail, which needs none: no fluid can run there', came ? `(print ${s.print}, ${paint} colours in the picture; typed 237: ${t.print})` : '(the page did not come up)');
    await nctx.close();
  }

  // -- a phone
  {
    const { ctx: pc, page: M } = await open(phone, '', true, true);
    const upM = await jetsUp(M);
    const sm = await state(M);
    await openPrints(M, true); await M.waitForFunction(() => !document.getElementById('print-menu').hidden); await M.waitForTimeout(260);
    // (the page goes up smoothly by what the list lacks of room: float-place.js. On a busy machine that had not ended after a quarter of a second, three times in six on Wed 30 Dec 2026)
    await M.waitForFunction(() => document.getElementById('print-menu').getBoundingClientRect().bottom <= innerHeight + 0.5, null, { timeout: 2000 }).catch(() => {}); await waitFrames(M, 2);
    const g = await M.evaluate(() => { const m = document.getElementById('print-menu').getBoundingClientRect(); const o = [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { k: b.dataset.print, h: r.height }; }); const seg = document.querySelector('#ctrl-bar .seg'); return { top: o.map((x) => x.k).join(' '), least: Math.min(...o.map((x) => x.h)), inside: m.top >= 0 && m.left >= 0 && m.right <= innerWidth + 0.5 && m.bottom <= innerHeight + 0.5, wide: document.documentElement.scrollWidth, vw: innerWidth, row: seg.getBoundingClientRect().height }; });
    await M.tap('#print-menu .print-opt[data-print="chain"]'); await M.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(M, 3);
    const sc = await state(M);
    ok(upM && sm.print === 'jets' && g.top === SEEN && g.inside && g.least >= 40 && g.wide <= g.vw + 0.5 && g.row < 60 && sc.print === 'chain' && (await inked(M, 'c2')) > 12, 'on a phone too: the page opens in the Jets, the list has the Jets at its head and stands inside the screen with each name tall enough for a finger, and a tap on Voronoi brings the chainmail', `(${g.top}; each ${Math.round(g.least)} px tall)`);
    await pc.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
