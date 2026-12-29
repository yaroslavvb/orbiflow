import { section, ok, waitFrames, aboutRest, open, state, scissors, rest } from '../harness.mjs';
import { markAt } from '../helpers/mark-at.mjs';

section('the picture first: widths, desktop', async () => {
  const seenOn = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  const placeOf = (pg) => pg.evaluate(() => { const r = document.getElementById('slot-main').getBoundingClientRect(); return { top: Math.round((r.top + window.scrollY) * 10) / 10, left: Math.round(r.left * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; });
  const samePlace = (a, b) => Math.abs(a.top - b.top) < 0.6 && Math.abs(a.left - b.left) < 0.6 && Math.abs(a.w - b.w) < 0.6 && Math.abs(a.h - b.h) < 0.6;
  let xc, P, g;
  {
    const got = [];
    for (const w of [448, 430, 412, 393, 390, 375, 360, 320]) {
      ({ ctx: xc, page: P } = await open({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333', true, true));
      // (the key of Time + Color, beside the print's where the print takes an assignment, is left out of the order here and
      // in the sections below: the section of his note of Sat 12 Dec 2026, 21:31, has it)
      // (the bar of the pattern: the print, the views' key (since Mon 7 Dec 2026) and the ⓘ; the bar of the Surface:
      // the scissors, pressed here, the print (his note of Tue 22 Dec 2026, 12:23: "I don't see the pattern selector in the
      // 3D view") and the ⓘ; and the bar of the pattern again with the cutting on: the scissors, the
      // print, the views' key and the ⓘ, in the order of his notes of Sun 13 Dec, 08:20, and Thu 24 Dec, 11:03: what is
      // not there is out of sight, and its place is empty. The marks' key stood after the print from Fri 4 Dec to Wed 9 Dec 2026:
      // the letter G does its work since his note of Tue 8 Dec, 14:36)
      for (const tab of ['pattern', 'surface', 'cutting']) {
      if (tab === 'surface') { await P.tap('#tab-surface'); await rest(P); await P.tap('#dec'); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2); }
      if (tab === 'cutting') { await P.tap('#tab-pattern'); await rest(P); }
      got.push(await P.evaluate(([w, tab]) => { const bar = document.querySelector('.win-bar').getBoundingClientRect(), shown = [...document.querySelectorAll('.win-bar .tabs, .win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true })), kids = shown.map((el) => el.getBoundingClientRect()); const tops = kids.map((k) => k.top + k.height / 2); const word = (b) => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), o = b.getBoundingClientRect(); return t.left >= o.left + 2 && t.right <= o.right - 2; }; return { w, tab, has: shown.filter((el) => el.id !== 'print-tc').map((el) => el.id || 'tabs').join(' '), line: Math.max(...tops) - Math.min(...tops) < 3, inside: kids.every((k) => k.left >= bar.left - 0.5 && k.right <= bar.right + 0.5 && k.top >= bar.top && k.bottom <= bar.bottom), flow: document.documentElement.scrollWidth <= window.innerWidth, least: Math.round(Math.min(...kids.map((k) => k.width))), words: [...document.querySelectorAll('.win-bar .tab')].every(word), end: Math.round(bar.right - kids[kids.length - 1].right) }; }, [w, tab]));
      }
      await xc.close();
    }
    ok(got.length === 24 && got.every((x) => (x.line || x.w < 360) && x.inside && x.flow && x.words && x.least >= 30 && x.end >= 0 && x.end <= 8 && x.has === { pattern: 'tabs print-pick views-key info-btn', surface: 'tabs dec print-pick info-btn', cutting: 'tabs dec print-pick views-key info-btn' }[x.tab]), 'from 448 px down to 360 the bar is one line that ends at the window\'s edge: with the print, the views\' key and the ⓘ while the pattern is up, with the scissors, the print and the ⓘ while the Surface is, and with all four while the pattern is up and the cutting on (the ⓘ the last each time); its words are whole, with room round them, and everything in it is inside the window (at 320 px the icons take a line of their own)', `(${got.map((x) => x.w + x.tab[0] + (x.inside && x.flow && x.words ? '' : '!') + (x.line ? '' : ' in two lines') + ':' + x.least).join(' ')}: the narrowest thing to tap, px; p the pattern's bar, s the Surface's, c the pattern's with the cutting on)`);
  }
  const desk = { viewport: { width: 1440, height: 900 } };
  ({ ctx: xc, page: P } = await open(desk, 'k=3333&print=jets', true, true));
  const lay = () => P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), vis = (q) => { const el = document.querySelector(q), b = el.getBoundingClientRect(), cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.right > 0; }; const m = r('#slot-main'), w = r('#win'), app = r('.app'); const vw = document.documentElement.clientWidth, vh = window.innerHeight, b = r('.win-bar'), low = Math.max(0, ...['#win', '.win-bar', '#feats', '.status-row', '#slot-small', '#cards'].filter(vis).map((q) => r(q).bottom)); return { all: Math.abs(m.left) < 1 && Math.abs(m.top) < 1 && Math.abs(m.right - vw) < 1 && Math.abs(m.bottom - vh) < 1, mw: m.width, mh: m.height, left: m.left, right: m.right, col: app.left, low, vh, c3: vis('#c3'), c2: vis('#c2'), small: r('#slot-small'), cards: vis('#cards'), feats: vis('#feats'), cut: vis('#cut'), lede: !!document.querySelector('#about:not(dialog)'), corner: b.left >= app.left && b.right <= vw && b.top >= r('#ctrl-bar').bottom && b.bottom < 0.3 * vh }; });
  // (the picture stood in the middle of the page with the bar under it until Sat 12 Dec 2026. His notes of Fri 11 Dec,
  // 16:38 and 18:24: a wide screen's picture is the whole window, and the controls stand over its top right corner)
  const d0 = await lay();
  ok(d0.all && d0.c2 && !d0.c3 && !d0.cards && !d0.feats && !d0.cut && !d0.lede && d0.corner && d0.low <= d0.vh, 'a wide screen, as the page opens: one picture, over the whole window, with the field and the bar of keys over its top right corner; no paragraph, no second picture, nothing of the cutting', `(the picture ${Math.round(d0.mw)} by ${Math.round(d0.mh)} px; the keys from ${Math.round(d0.col)} px, to ${Math.round(d0.low)} of ${d0.vh})`);
  {
    // (where P stands the page says: a round picture has its middle in the room beside the panel since Wed 16 Dec 2026, his note of Sun 13 Dec, 09:03, and not in the window's)
    const pt = await markAt(P, 0);
    // (the page opens in the Jets, whose marks are hidden: since his notes of Mon 7 Dec 2026, 16:59 and 17:00, a
    // hidden point is no place to press, and the pointer is no hand over it)
    await P.mouse.move(pt[0], pt[1]); await waitFrames(P, 2);
    const curH = await P.evaluate(() => document.getElementById('c2').style.cursor), hid = !(await state(P)).marksOn;
    await P.mouse.click(pt[0], pt[1]); await waitFrames(P, 2);
    const noneH = (await state(P)).sel.length === 0, playsH = !!(await P.evaluate(() => window.orbiflow.play()));
    await rest(P);
    await P.evaluate(() => window.orbiflow.setMarks(true)); await rest(P);
    await P.waitForTimeout(600);                                            // (two clicks on one place within half a second are a zoom: src/two-taps.js)
    await P.mouse.move(pt[0] + 1, pt[1] + 1); await P.mouse.move(pt[0], pt[1]); await waitFrames(P, 2);
    const cur0 = await P.evaluate(() => document.getElementById('c2').style.cursor);
    await P.mouse.click(pt[0], pt[1]); await waitFrames(P, 2);
    const none = (await state(P)).sel.length === 0, plays = !!(await P.evaluate(() => window.orbiflow.play()));
    // (since Fri 4 Dec 2026 a tap on a mark plays that point's turn while the scissors are off, and the pointer is a
    // hand over it for that; until then the pointer stayed as it was. The turn ends on the picture it began as.)
    await rest(P);
    await P.evaluate(() => window.orbiflow.setMarks(false)); await rest(P);      // (as the page opened: what follows reads it so)
    await scissors(P); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2);
    const pt2 = await markAt(P, 0);
    await P.mouse.move(pt2[0] + 1, pt2[1] + 1); await P.mouse.move(pt2[0], pt2[1]); await waitFrames(P, 2);
    const cur1 = await P.evaluate(() => document.getElementById('c2').style.cursor);
    ok(hid && curH !== 'pointer' && noneH && !playsH && cur0 === 'pointer' && none && plays && cur1 === 'pointer', 'there too a feature is not to be chosen until Decompose is pressed: a click on it chooses nothing. As the page opens, the marks hidden, it plays nothing either and the pointer is no hand over it; with the marks shown it plays that point\'s turn, and the pointer is a hand for that', `(the pointer over P: "${curH}" with the marks hidden, "${cur0}" with them shown, then "${cur1}" with the scissors; a click with the marks hidden played ${playsH ? 'a turn' : 'nothing'})`);
  }
  const d1 = await lay();
  g = await P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), c = r('#cut'), m = r('#slot-main'), c2 = r('#c2'), c3 = r('#c3'); return { beside: c3.left >= c2.right, ratio: c2.width / c3.width, foot: m.bottom - c.bottom, left: c.left - m.left, under: r('#feats').top - r('.win-bar').bottom, cardsBeside: r('#cards').left >= m.right, status: r('#status').bottom }; });
  ok(d1.c3 && d1.c2 && d1.cards && d1.feats && d1.cut && g.beside && g.ratio > 1.5 && g.cardsBeside && Math.abs(d1.mh - d0.mh) < 1.5 && Math.abs(d1.left) < 1 && Math.abs(d1.right - d1.col) < 1.5 && d1.corner && d1.low <= d1.vh && g.foot >= 0 && g.foot < 20 && g.left >= 0 && g.left < 20 && g.under >= 0 && g.under < 16, 'Decompose pressed: the picture ends where the column of keys begins, as tall as it was; the other picture stands small in the column, over the cards; the features stand under the bar, which has not moved, Cut at the picture\'s foot; and all of it is in sight', `(the picture ${Math.round(d1.mw)} by ${Math.round(d1.mh)} px; the column from ${Math.round(d1.col)} px, to ${Math.round(d1.low)} of ${d1.vh})`);
  {
    const m0 = await placeOf(P);
    await P.click('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 2); await aboutRest(P);
    g = await P.evaluate(() => { const d = document.getElementById('about'), i = d.querySelector('.about-sheet').getBoundingClientRect(), s = window.orbiflow.about.state(); const m = document.getElementById('slot-main').getBoundingClientRect(); return { mid: Math.abs((i.left + i.right) / 2 - (m.left + m.right) / 2), inSight: i.top >= 0 && i.bottom <= window.innerHeight && i.left >= 0 && i.right <= document.querySelector('main.app').getBoundingClientRect().left, w: i.width, modal: d.matches(':modal'), id: s.id, cut: s.cut, text: d.innerText.replace(/\s+/g, ' ').trim() }; });
    ok(g.modal && g.mid < 1.5 && g.inSight && g.w >= 480 && g.w <= 1000 && g.id === '3333' && g.cut && /A sphere with four cone points of order 3\./.test(g.text) && samePlace(m0, await placeOf(P)), 'the ⓘ on a wide screen opens its card in the middle of the picture, in sight and beside the column, and moves nothing (the scissors are on here, so it says how the surface is cut too)', `(${Math.round(g.w)} px wide)`);
    await P.keyboard.press('Escape'); await P.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(P, 2);
    ok(!(await seenOn(P, '#about')) && !(await state(P)).info, 'Escape puts it away');
  }
  await scissors(P); await P.waitForFunction(() => window.orbiflow.state().dec === false); await waitFrames(P, 2);
  const d2 = await lay();
  ok(d2.all && Math.abs(d2.mw - d0.mw) < 1.5 && Math.abs(d2.mh - d0.mh) < 1.5 && d2.corner && !d2.c3 && !d2.cards, 'Decompose let go: the one picture, over the whole window again, as large as it opened');
  await xc.close();
}, 20);
