import { MENU_LABELS } from '../helpers/print-menu.mjs';
import {
  section, ok, waitFrames, aboutRest, open, state, pickPrint, pickWeave, checkedPrint, scissors, rest, pick, discAt,
  spikeAt,
} from '../harness.mjs';
import { endAt } from '../helpers/end-at.mjs';

// ---- the picture first
section('the picture first: phone', async () => {
  const phone = { viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const seenOn = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  const placeOf = (pg) => pg.evaluate(() => { const r = document.getElementById('slot-main').getBoundingClientRect(); return { top: Math.round((r.top + window.scrollY) * 10) / 10, left: Math.round(r.left * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; });
  const samePlace = (a, b) => Math.abs(a.top - b.top) < 0.6 && Math.abs(a.left - b.left) < 0.6 && Math.abs(a.w - b.w) < 0.6 && Math.abs(a.h - b.h) < 0.6;
  let st;
  let { ctx: xc, page: P } = await open(phone, '', true, true);
  const seen = (sel) => seenOn(P, sel);
  let g = await P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const m = r('#slot-main'), ctrl = r('.ctrl-bar'), bar = r('.win-bar'), s = window.orbiflow.state(); return { gap: m.top - ctrl.bottom, top: m.top, barUnder: bar.top - m.bottom, barBottom: bar.bottom, vh: window.innerHeight, sw: document.documentElement.scrollWidth, vw: window.innerWidth, dec: s.dec, info: s.info, address: s.address, chips: document.querySelectorAll('.chip').length, field: !!document.getElementById('custom-in'), head: [...document.querySelectorAll('.title-row > *')].filter((el) => !el.classList.contains('head-gap') && el.getBoundingClientRect().width > 0).map((el) => el.id || el.tagName.toLowerCase()).join(' '), gone: ['about-btn', 'about-more', 'dec-top', 'toy', 'theme'].filter((id) => document.getElementById(id)).concat(document.querySelector('#about:not(dialog)') ? ['about'] : []).join(' '), scissors: document.querySelectorAll('.btn-scissors').length }; });
  ok(g.gap >= 0 && g.gap < 20 && g.barUnder >= 0 && g.barUnder < 4 && g.barBottom <= g.vh && g.sw <= g.vw && g.chips === 0 && g.field, 'a phone, as the page opens: under the title only the field for the surface, with its book (no row of presets any more), then the picture, and the bar right under it; all of it in sight, nothing sticks out sideways', `(the picture begins ${Math.round(g.top)} px down; the bar ends at ${Math.round(g.barBottom)} of ${g.vh})`);
  // (his notes of that evening: "I probably don't need the question mark next to the toy. People can figure out by
  // clicking", and "The cut icon can move to the end in the bottom controls, and the Fenchel Nielsen at the top, it
  // can be removed. So have just one instance of the icon")
  ok(g.head === 'h1' && g.gone === '' && g.scissors === 1, 'the title\'s row holds the title and no more: the two faint arrows through the famous orbifolds, of Sun 6 Dec 2026, went at his later word (his note of Fri 11 Dec 2026, 18:10: "The two left and right arrows and the question mark in the main interface should be removed"); no word toy and no night mode beside it (his notes of Fri 4 Dec 2026, 20:13: "I don\'t need the light dark ... it can go away", "toy does nothing, so you can remove that"), no "?" and no paragraph for it to open, and no pair of scissors there (one pair on the page)', `(the title's row: ${g.head}; ${g.scissors} pair of scissors)`);
  ok(!g.dec && !(await seen('#feats')) && !(await seen('#cut')) && !(await seen('#cards')) && !(await seen('#status')) && !(await seen('#startover')), 'and so is what cuts the surface: no row of features, no Cut, no line of the page\'s, no cards');
  ok(g.address === 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1', 'its address is as short as it was, with the default surface, print, and Time + Color assignment', `(${g.address})`);
  g = await P.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect(), m = r('#slot-main'), bar = r('.win-bar');
    const tabs = [...document.querySelectorAll('.tab')].map((b) => ({ t: b.getAttribute('aria-label') || '', r: b.getBoundingClientRect(), on: b.getAttribute('aria-selected') })), info = r('#info-btn'), icon = r('#print-pick');
    const pick = document.getElementById('print-pick'), menu = document.getElementById('print-menu'), b2 = document.getElementById('reset2'), r2 = b2.getBoundingClientRect(), all = [...tabs.map((x) => x.r), info, icon];
    const hit = document.elementFromPoint(icon.left + icon.width / 2, icon.top + icon.height / 2);
    return { tabs: tabs.map((x) => x.t + ':' + x.on).join(' '), dec: (document.getElementById('dec').querySelector('svg') && !document.getElementById('dec').textContent.trim() ? 'scissors' : document.getElementById('dec').textContent) + ':' + document.getElementById('dec').getAttribute('aria-pressed'),
      under: all.every((q) => q.top >= m.bottom && q.bottom <= bar.bottom + 0.5 && q.left >= bar.left && q.right <= bar.right + 0.5),
      order: tabs[0].r.left - bar.left < 12 && tabs[0].r.right <= tabs[1].r.left + 1 && tabs[1].r.right <= icon.left && icon.right <= info.left + 1 && bar.right - info.right < 12, decGone: !document.getElementById('dec').checkVisibility({ visibilityProperty: true }),
      tall: all.map((q) => Math.round(q.height)), pickTag: pick.tagName, popup: pick.getAttribute('aria-haspopup'), menuHidden: !!menu && menu.hidden,
      iconW: icon.width, iconSvg: !!document.querySelector('#print-pick svg'), iconText: pick.textContent.replace(/\s+/g, ' ').trim().length > 0, hit: hit && (hit.closest('#print-pick')?.id || hit.id), opts: menu ? [...menu.querySelectorAll('.print-opt .print-name')].map((o) => o.textContent).join('|') : '',
      r2: (() => { const fld = document.querySelector('.custom-field').getBoundingClientRect(); return { w: r2.width, h: r2.height, svg: !!b2.querySelector('svg'), text: b2.textContent.trim(), label: b2.getAttribute('aria-label'), inRow: r2.bottom <= m.top + 0.5 && r2.left >= fld.right && r2.top < fld.bottom && r2.bottom > fld.top && Math.abs((r2.top + r2.bottom) / 2 - (fld.top + fld.bottom) / 2) <= 2 }; })() };
  });
  ok(g.tabs === '2D view:true 3D view:false' && g.dec === 'scissors:false' && g.decGone && g.under && g.order && Math.min(...g.tall) >= 36, '2D view and 3D view tabs are under the picture, at the left of one bar; at its far end the print and the ⓘ, each large enough to tap; the scissors are not in it while the pattern is up (his asks, Fri 4 Dec 2026 and Sun 20 Dec 2026, 11:40)', `(${g.tabs} ${g.dec}; ${g.tall.join(', ')} px tall)`);
  ok(g.pickTag === 'BUTTON' && g.popup === 'menu' && g.menuHidden && g.iconSvg && !g.iconText && g.iconW <= 44 && g.hit === 'print-pick' && g.opts === MENU_LABELS.join('|'), 'the print is behind an icon button in the bar that opens the custom print popover menu', `(the icon is ${Math.round(g.iconW)} px wide; the menu: ${g.opts})`);
  await pick(P, '3333'); await rest(P);
  await pickWeave(P); await waitFrames(P, 2);
  st = await state(P);
  ok(st.print === 'kagome' && /&print=kagome&marks=0$/.test(st.address) && (await checkedPrint(P)) === 'weave', 'and what is chosen there is drawn, and written in the address: "Weave" on 3333 is the Kagome weave, and the address names it (with marks=0: the page opened in the Jets, bare, and the key stays as it is)', `(${st.address})`);
  await pickPrint(P, 'chain'); await P.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving); await waitFrames(P, 2);
  ok(g.r2.svg && g.r2.text === '' && Math.abs(g.r2.w - g.r2.h) < 0.5 && g.r2.w >= 42 && g.r2.w <= 48 && g.r2.label === 'Center the pattern' && g.r2.inRow, 'Centre is a round arrow in the row of the field, after it and above the picture, with its name for a reader', `(${g.r2.w.toFixed(0)} by ${g.r2.h.toFixed(0)} px)`);
  {
    const c = await P.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await P.mouse.move(c[0], c[1]); await P.mouse.down(); await P.mouse.move(c[0] + 60, c[1] + 25, { steps: 6 }); await P.mouse.up(); await rest(P);
    const far = await P.evaluate(() => { const p = window.orbiflow.place(); return Math.acosh(Math.max(1, p[2])); });
    await P.tap('#reset2'); await rest(P);
    const back = await P.evaluate(() => { const p = window.orbiflow.place(); return Math.acosh(Math.max(1, p[2])); });
    ok(far > 0.2 && back < 1e-9, 'and a tap on it centres the pattern', `(the pattern was ${far.toFixed(2)} from where it opened, then ${back.toExponential(1)})`);
  }
  let a2 = await discAt(P, 0);
  await P.touchscreen.tap(a2[0], a2[1]); await waitFrames(P, 2);
  st = await state(P);
  ok(st.sel.length === 0 && !st.dec && !/[&]s=/.test(st.address), 'a tap on a feature chooses nothing while Decompose is not pressed');
  await rest(P);                                                            // (since Fri 4 Dec 2026 that tap plays the point's turn: it ends on the picture it began as)
  // (the notes, "What is drawn": a "?" beside the title opened a paragraph whose last words opened them, until the
  // evening of Thu 3 Dec 2026; then the last line of what the ⓘ said did, then the foot of the ⓘ's card. His note of
  // Sat 5 Dec 2026, 11:09: "Get rid of the what is drawn text at the bottom ... the what is drawn isn't needed anymore".)
  const before = await placeOf(P);
  await P.tap('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 2); await aboutRest(P);
  g = await P.evaluate(() => { const d = document.getElementById('about'), foot = d.querySelector('.ab-foot'); return { foot: foot ? foot.innerText.replace(/\s+/g, ' ').trim() : '', btn: !!d.querySelector('[data-notes]'), notes: !!document.getElementById('notes') || !!document.querySelector('.notes'), page: /What is drawn/.test(document.body.innerText), modal: d.matches(':modal') }; });
  ok((await seen('#about')) && g.modal && g.foot.length > 0 && !g.btn && !g.notes && !g.page && !/What is drawn/.test(g.foot), 'the ⓘ opens the card of this surface over the page; nothing on the card or the page is called "What is drawn" any more, and the page has no notes at its foot', `("${g.foot}")`);
  await P.tap('#about-close'); await P.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(P, 2);
  ok(!(await seen('#about')) && samePlace(before, await placeOf(P)), 'and the cross on the card puts it away: the picture is where it was');
  await scissors(P, 'tap'); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2);
  g = await P.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect(), m = r('#slot-main'), bar = r('.win-bar'), c = r('#cut'), f = r('#feats'), s = window.orbiflow.state();
    return { dec: s.dec, pressed: document.getElementById('dec').getAttribute('aria-pressed'), address: s.address, chips: document.querySelectorAll('.feat').length, featsUnder: f.top - bar.bottom, sub: document.getElementById('sub3').innerText, status: document.getElementById('status').innerText,
      cutOn: c.top >= m.top && c.bottom <= m.bottom && c.left >= m.left, cutFoot: m.bottom - c.bottom, cutLeft: c.left - m.left, cutSize: [c.width, c.height], cutHost: document.getElementById('cut').parentElement.id, empty: (document.querySelector('.cards .empty') || {}).innerText || '',
      inSight: r('#bench').bottom <= window.innerHeight, y: window.scrollY, sw: document.documentElement.scrollWidth, vw: window.innerWidth };
  });
  ok(g.dec && g.pressed === 'true' && /&dec=1$/.test(g.address) && g.chips === 4 && g.featsUnder >= 0 && g.featsUnder < 16 && /^Tap two features$/.test(g.sub) && /^A sphere with 4 cone points$/.test(g.status) && /^No cuts yet$/.test(g.empty) && (await seen('#startover')) && (await seen('#dec')), 'the scissors, pressed on the Surface tab, bring what cuts the surface, and it stays when the pattern is looked at again, and so do they, in its bar: the four features right under the bar, what to do, what the page says, Start over, and the place of the cards', `(the features ${Math.round(g.featsUnder)} px under the bar; ${g.address})`);
  ok(g.cutOn && g.cutHost === 'stage2' && g.cutFoot >= 0 && g.cutFoot < 20 && g.cutLeft >= 0 && g.cutLeft < 20 && g.cutSize[0] >= 60 && g.cutSize[1] >= 36, 'and Cut, on the picture: at its foot on the left, right over the bar and the features', `(${Math.round(g.cutFoot)} px from the foot, ${Math.round(g.cutLeft)} px from the left)`);
  ok(samePlace(before, await placeOf(P)) && g.inSight && g.y === 0 && g.sw <= g.vw, 'the picture has not moved and is as large as it was: nothing of all that stands over it; and it is all in sight');
  a2 = await discAt(P, 0); const b2 = await discAt(P, 1);
  await P.touchscreen.tap(a2[0], a2[1]); await P.touchscreen.tap(b2[0], b2[1]); await P.waitForFunction(() => window.orbiflow.state().sel.join() === 'f0,f1');
  st = await state(P);
  ok(st.sel.join() === 'f0,f1' && st.canCut && /[&]s=/.test(st.address) && !/dec=/.test(st.address), 'now two taps in the picture choose two features, and Cut is ready (the address says what is chosen, which says Decompose too)', `(${st.address})`);
  await P.tap('#cut'); await rest(P);
  st = await state(P);
  g = await P.evaluate(() => ({ cards: document.querySelectorAll('.card').length, sliders: document.querySelectorAll('.card input[type=range]').length, chips: document.querySelectorAll('.feat').length, cardsUnder: document.getElementById('cards').getBoundingClientRect().top >= document.getElementById('win').getBoundingClientRect().bottom }));
  ok(st.cuts.length === 1 && g.cards === 1 && g.sliders === 2 && g.chips === 5 && g.cardsUnder && samePlace(before, await placeOf(P)), 'Cut cuts: a card with a Length and a Twist under the window, a chip for the cut in the row, and the picture where it was');
  ok(!/dec=/.test(st.address), 'an address with a cut that was made says nothing of Decompose: it is pressed wherever there is such a cut', `(${st.address})`);
  const cutAddr = st.address;
  await scissors(P, 'tap'); await P.waitForFunction(() => window.orbiflow.state().dec === false); await waitFrames(P, 2);
  st = await state(P);
  ok(!st.dec && st.cuts.length === 1 && st.sel.length === 0 && /&dec=0$/.test(st.address) && !(await seen('#feats')) && !(await seen('#cut')) && !(await seen('.card')) && !(await seen('#status')) && samePlace(before, await placeOf(P)), 'pressed again on the Surface tab, the scissors put all of it away; the cut that was made stays, and the address says the page is plain', `(${st.address})`);
  const plainAddr = st.address;
  // (the ⓘ: since Sat 5 Dec 2026 a card over the page, which fn.about.state() reads. The page under it cannot be
  // touched while it is up, so each step here brings it up, reads it and puts it away.)
  const aboutOf = (pg) => pg.evaluate(() => {
    const d = document.getElementById('about'), s = window.orbiflow.about.state(), cut = d.querySelector('.ab-cut'), r = d.querySelector('.about-sheet').getBoundingClientRect();
    return { ...s, text: d.innerText.replace(/\s+/g, ' ').trim(), cutText: cut ? cut.innerText.replace(/\s+/g, ' ').trim() : '', names: [...d.querySelectorAll('.ab-names b')].map((b) => b.textContent + ':' + b.style.color).join(' '), btn: document.getElementById('info-btn').getAttribute('aria-expanded'), address: window.orbiflow.state().address, modal: d.matches(':modal'), inSight: r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 };
  });
  const aboutUp = async (pg) => { await pg.tap('#info-btn'); await pg.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(pg, 2); await aboutRest(pg); return aboutOf(pg); };
  const aboutDown = async (pg) => { await pg.tap('#about-close'); await pg.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(pg, 2); };
  g = await aboutUp(P);
  ok((await seen('#about')) && g.modal && g.btn === 'true' && g.inSight && g.id === '3333' && g.own && g.sig === '3333' && g.name.length > 3 && g.pills.includes('Hyperbolic') && g.pills.includes('2 numbers of shape') && g.hook.length > 40 && /A sphere with four cone points of order 3\./.test(g.text) && !g.cut && !/\barea\b/i.test(g.text) && !/scissors/i.test(g.text),
    'the ⓘ opens the card of this surface, over the page and all in sight: its signature, its name, what it is, a line of why it matters; nothing of how it is cut while the scissors are off (his word of Fri 4 Dec 2026: "The Fenchel-Nielsen functionality is advanced, so it\'s hidden away"), nothing of its area (his note: "in the descriptions, I don\'t need the area") and nothing of the scissors', `(${g.text.slice(0, 170)})`);
  ok(g.names === '' && /&info=1$/.test(g.address) && samePlace(before, await placeOf(P)), 'no names stand there while the scissors are off; the address says it is open; the picture has not moved', `(${g.address})`);
  await aboutDown(P);
  // (the scissors on: the card has one part more, how this surface comes apart, with the names that now stand in the pictures)
  await scissors(P, 'tap'); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2);
  const named = await aboutUp(P);
  await aboutDown(P);
  await scissors(P, 'tap'); await P.waitForFunction(() => window.orbiflow.state().dec === false); await waitFrames(P, 2);
  const unnamed = await aboutUp(P);
  ok(named.cut && named.cutText.toLowerCase().startsWith('cut into pairs of pants one cut parts it into two pairs of pants. its shape is two numbers: a length and a twist for the cut. the pictures name them: p3 q3 r3 s3 the cone points.') && !/scissors/i.test(named.text) && /^P3:rgb\(0, 114, 178\) Q3:rgb\(213, 94, 0\) R3:rgb\(0, 158, 115\) S3:rgb\(136, 46, 114\)$/.test(named.names) && !unnamed.cut && unnamed.names === '' && unnamed.text === g.text && unnamed.address === g.address,
    'while the scissors are on the card has one part more, "Cut into pairs of pants": how this surface comes apart, and "The pictures name them", with the names in their features\' colours; the scissors off again, it reads as it did', `(${named.cutText.slice(0, 160)})`);
  await aboutDown(P);
  await pick(P, 'o33'); await P.waitForFunction(() => window.orbiflow.state().sig === 'o33' && !window.orbiflow.state().moving); await waitFrames(P, 2);
  g = await aboutUp(P);
  ok(g.id === 'o33' && g.own && g.sig === 'o33' && /A torus with two cone points of order 3\./.test(g.text) && g.pills.includes('4 numbers of shape') && g.hook.length > 40 && !g.cut && !(await state(P)).dec, 'another surface chosen, the card is that one\'s (o33: a torus with two cone points; four numbers of shape)', `(${g.name}: ${g.hook})`);
  await aboutDown(P);
  await pick(P, '24f'); await P.waitForFunction(() => window.orbiflow.state().sig === '24f' && !window.orbiflow.state().moving); await waitFrames(P, 2);
  g = await aboutUp(P);
  ok(g.id === 'kind-funnel' && !g.own && g.sig === '24f' && g.name === 'A disc with cone points of orders 2 and 4' && /Its edge is an open funnel\./.test(g.text) && /^No story is told of this one alone\. Its kind: /.test(g.hook) && g.pills.includes('one number of shape') && g.events.length + g.links.length > 0, 'and one typed into the field that no card was written for has its kind\'s card under its own head (24f: a disc whose edge is an open funnel, one number of shape; the story is the funnels\')', `(${g.name}. ${g.hook.slice(0, 100)})`);
  await aboutDown(P);
  ok(!(await seen('#about')) && !(await state(P)).info && !/info=/.test((await state(P)).address), 'the cross puts it away, and the address says nothing of it');
  await P.tap('#tab-surface'); await P.waitForFunction(() => window.orbiflow.state().main === 'surface' && !window.orbiflow.state().moving); await waitFrames(P, 2);
  g = await P.evaluate(() => ({ hint: getComputedStyle(document.getElementById('hint3')).display === 'none' ? '' : document.getElementById('hint3').innerText.trim(), main: window.orbiflow.state().main, r3: (() => { const e = document.getElementById('reset2'), b = e.getBoundingClientRect(), f = document.querySelector('.custom-field').getBoundingClientRect(), m = document.getElementById('slot-main').getBoundingClientRect(); return b.width > 0 && getComputedStyle(e).visibility === 'visible' && e.title === 'Reset view' && /surface/.test(e.getAttribute('aria-label')) && b.left >= f.right && Math.abs(b.top - f.top) < 1 && b.bottom <= m.top && document.getElementById('reset3').getClientRects().length === 0; })() }));
  // (the arrow stood at the figure's top right corner till his note of Fri 11 Dec 2026, 16:40: "The pattern visualization
  //  has a play, reload, and full screen. I think I should still have the same, three buttons")
  ok(g.main === 'surface' && g.hint === '' && g.r3, 'the tab Surface puts the figure there, with the same round arrow in the row over it, where the pattern has its own; no line on it says how to turn it (his note of Sat 5 Dec 2026, 23:23), and none speaks of tapping', `("${g.hint}")`);
  {
    // (the cone points are found on the bare figure: since Tue 22 Dec 2026 it wears a print, and is one sheet)
    await P.evaluate(() => window.orbiflow.setPrint('plane')); await rest(P);
    const sp = await spikeAt(P, 0);
    if (sp) { await P.touchscreen.tap(sp[0], sp[1]); await waitFrames(P, 2); }
    ok(sp && (await state(P)).sel.length === 0 && !(await state(P)).dec, 'and a tap on a feature of the figure chooses nothing either');
    // (the next tap on the figure lands on the same place, and two within 0.38 s are one double tap, which zooms: two-taps.js. No hand presses the scissors between them that fast; this one did, in half of its runs)
    await P.evaluate(() => window.orbiflow.setPrint('quotient')); await rest(P); await P.waitForTimeout(400);
    await P.tap('#dec'); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2);
    const says = () => P.evaluate(() => ({ figure: document.getElementById('hint3').innerText.trim(), line: document.getElementById('sub3').innerText.trim() }));
    const asks = await says();
    // (with the scissors on the figure is the shape that they cut, since Thu 24 Dec 2026, in its print; until then they put the bare one there)
    const sp2 = await endAt(P, 'f0');
    if (sp2) { await P.touchscreen.tap(sp2[0], sp2[1]); await P.waitForFunction(() => window.orbiflow.state().sel.join() === 'f0'); }
    const next = await says();
    ok(sp2 && (await state(P)).sel.join() === 'f0' && /^One pair of pants: nothing to cut$/.test(asks.line) && /^P\S* · nothing is left to cut$/.test(next.line) && asks.figure + next.figure === '' && (await P.evaluate(() => document.getElementById('cut').parentElement.id === 'stage3')), 'with Decompose pressed it does, Cut stands on the figure, and the line by the features says which one it is (24f is one pair of pants, with nothing to cut)', `("${asks.line}", then "${next.line}"; on the figure: "${asks.figure + next.figure}")`);
  }
  await xc.close();
  ({ ctx: xc, page: P } = await open(phone, cutAddr, true, true));
  st = await state(P);
  ok(st.dec && st.cuts.length === 1 && (await seenOn(P, '.card .card-pick')) && (await seenOn(P, '.card .row')) && (await seenOn(P, '#feats')), 'a page opened on an address with a cut that was made has Decompose pressed, and the cut\'s card: an address written before this day opens as it did');
  await xc.close();
  ({ ctx: xc, page: P } = await open(phone, plainAddr + '&info=1', true, true));
  st = await state(P);
  ok(!st.dec && st.cuts.length === 1 && st.info && !(await seenOn(P, '.card')) && (await seenOn(P, '#about')), 'one opened on the address of the plain page with that cut is plain, with the cut kept; and info=1 opens the ⓘ\'s card');
  await xc.close();
  ({ ctx: xc, page: P } = await open(phone, 'k=3333&s=01', true, true));
  st = await state(P);
  ok(st.dec && st.sel.length === 2 && (await seenOn(P, '#cut')), 'and one whose address has two features chosen has Decompose pressed, with the two chosen', `(${st.address})`);
  await xc.close();
  // (600 px tall: without the row of presets, which left the page on Fri 4 Dec 2026, a screen 700 px tall holds it all)
  ({ ctx: xc, page: P } = await open({ viewport: { width: 390, height: 600 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333', true, true));
  await P.tap('#tab-surface'); await rest(P);
  await P.tap('#dec'); await P.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(P, 2);
  g = await P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { y: window.scrollY, bench: r('#bench').bottom, top: r('#slot-main').top, vh: window.innerHeight, toy: window.orbiflow.state().toy, h: r('#slot-main').height, page: document.documentElement.scrollHeight }; });
  // (until Sun 6 Dec 2026 the page moved up there, just far enough to show what the scissors brought; a phone that
  // cuts has its page on one screen since, his note of 16:58, and nothing is left to move)
  ok(g.toy && g.y === 0 && g.page <= g.vh + 0.5 && g.bench <= g.vh && g.top >= 0 && g.h >= 140, 'on a short screen (390 by 600), with the Surface up, the scissors bring the features and the line onto the one screen: nothing scrolls, they end inside the screen, and the picture, which gave way for them, is all in sight', `(the page ${Math.round(g.page)} px long and ${Math.round(g.y)} px down; the features and the line end at ${Math.round(g.bench)} of ${g.vh}; the picture from ${Math.round(g.top)}, ${Math.round(g.h)} px tall)`);
  await xc.close();
}, 22);
