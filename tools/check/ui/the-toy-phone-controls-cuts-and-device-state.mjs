import {
  base, section, errors, ok, waitFrames, aboutRest, open, state, scissors, rest, pick, discAt, inked,
} from '../harness.mjs';
import { endAt } from '../helpers/end-at.mjs';
import { gvPressZip } from '../helpers/gv-press.mjs';
import { toyHelpers } from '../helpers/toy-helpers.mjs';

section('the toy: phone controls, cuts, and device state', async () => {
  const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const { lie, still, sameBox, px, rowOf, cardsOf, kept, cutPair } = toyHelpers();
  const { ctx: xc, page: P } = await open(phone, 'k=234567', true, true);
  await rest(P);
  let g = await P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), h = r('.title-row h1'), row = r('.title-row'); return { word: !!document.getElementById('toy'), said: /\btoy\b/i.test(document.querySelector('.top').textContent), oneLine: h.height < 34, rowH: row.height }; });
  const full = await lie(P); let st = await state(P);
  ok(!g.word && !g.said && g.oneLine, 'the main screen has no word "toy" any more (his note of Fri 4 Dec 2026, 20:13: "toy does nothing, so you can remove that"): nothing on the page leads to the toy, and the title keeps to one line', `(the row ${Math.round(g.rowH)} px tall)`);
  ok(!st.toy && !full.cls && !/toy/.test(st.address) && (await kept(P)) === null && (await rowOf(P)).says === '234567', 'the page is the full one: no word of the toy in the address, nothing kept on the device');
  let opensWith = '';                                                        // (the surface of a bare address, on a device that has never had the toy)
  {
    const { ctx: nc, page: N } = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '', true, true);
    const n = await N.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), h = r('.title-row h1'); return { oneLine: h.height < 34, rowH: r('.title-row').height, inScreen: h.left >= 0 && h.right <= window.innerWidth, sw: document.documentElement.scrollWidth, vw: window.innerWidth }; });
    ok(n.oneLine && n.rowH <= 37 && n.inScreen && n.sw <= n.vw, 'a phone 360 px wide: the title stands on one line, inside the screen (it took two lines there once)', `(the row ${Math.round(n.rowH)} px tall)`);
    opensWith = (await state(N)).sig;
    await nc.close();
  }
  await P.evaluate(() => window.orbiflow.setToy(true)); await rest(P);
  st = await state(P);
  const t0 = await lie(P);
  ok(st.toy && t0.cls && /[&]toy=1$/.test(st.address) && (await kept(P)) === null, 'asked for (fn.setToy, as an address that says toy=1 asks), the page is a toy: the address ends in toy=1, and the device keeps nothing of it', `(${st.address})`);
  ok(still(t0) && t0.out.length === 0, 'nothing of it scrolls, and everything shown is inside the screen', `(${t0.seen.length} controls${t0.out.length ? '; outside: ' + t0.out.join(' ') : ''})`);
  ok(Math.abs(t0.slot.w - t0.slot.h) < 1 && t0.slot.w >= 448 - 24 && Math.abs(t0.slot.w - full.slot.w) < 0.6, 'the picture is square and as wide as on the full page: the screen\'s width but for the page\'s own 10 px at either side (8 px until Sun 6 Dec 2026, when a phone that cuts took this layout: the picture may not grow when the scissors are pressed)', `(${px(t0.slot)}; on the full page ${px(full.slot)})`);
  g = await P.evaluate(() => { const h = document.querySelector('.lane-hint'); return { hint: !!h && getComputedStyle(h).display !== 'none', notes: !!document.getElementById('notes'), html: getComputedStyle(document.documentElement).overflowY }; });
  ok(!g.hint && !g.notes && g.html === 'hidden', 'no word "scroll" stands beside the picture, and the page has no notes');
  let row = await rowOf(P);
  ok(row.chips === 0 && !row.slides && row.inSight && row.says === '234567' && row.lit && row.h < 50, 'under the title stands the field, with the book at its end, and the keys after it: it says the surface that is up, and nothing in that row slides', `(the row ${Math.round(row.h)} px tall, the field ${Math.round(row.w)} px wide)`);
  await pick(P, '222f'); await rest(P);
  row = await rowOf(P);
  ok((await state(P)).sig === '222f' && row.says === '222f' && row.lit && row.inSight && still(await lie(P)), 'a surface typed into the field comes up, and the toy is still one screen', `(the field says ${row.says})`);
  await pick(P, '234567'); await rest(P);
  row = await rowOf(P);
  ok((await state(P)).sig === '234567' && row.says === '234567' && row.inSight, 'and so does the one that was up before');
  const plain = await lie(P);
  await scissors(P, 'tap'); await rest(P);
  const d0 = await lie(P);
  ok(still(d0) && d0.out.length === 0 && !!d0.bench && !!d0.cards, 'the scissors bring the features, what the page says and the cuts, all on the screen: nothing scrolls', `(${d0.seen.length} controls; the cuts' box ends ${Math.round(d0.H - d0.cards.b)} px above the foot of the screen)`);
  ok(sameBox(plain.slot, d0.slot), 'and on a screen this tall the picture is not moved or resized by them', `(${px(d0.slot)})`);
  g = await P.evaluate(() => { const fs = [...document.querySelectorAll('#feats .feat')], sub = document.getElementById('sub3').getBoundingClientRect(), e = document.querySelector('#cards .empty'); return { lines: new Set(fs.map((f) => Math.round(f.getBoundingClientRect().top))).size, n: fs.length, subH: sub.height, empty: e ? e.textContent : '' }; });
  ok(g.lines === 1 && g.n === 6 && g.subH <= 22 && /No cuts yet/.test(g.empty), 'the features stand in one row, what to tap is one line, and the cuts\' box says that there is no cut yet');
  {
    const a = await discAt(P, 2);
    await P.touchscreen.tap(a[0], a[1]); await P.waitForFunction(() => window.orbiflow.state().sel.join() === 'f2');
    ok((await state(P)).sel.join() === 'f2', 'a tap on a cone point in the picture, which is larger and stands higher than on the full page, lands on it');
    await P.evaluate(() => window.orbiflow.choose(null)); await waitFrames(P, 2);
  }
  await cutPair(P, 'f0', 'f1');
  st = await state(P);
  const d1 = await lie(P); let cs = await cardsOf(P);
  ok(st.cuts.length === 1 && cs.length === 1 && cs[0].open && cs[0].rows === 2 && cs[0].join && cs[0].says === '1' && cs[0].dots === 2 && !cs[0].names && /^Cut 1: P2 Q3 \| /.test(cs[0].called) && st.open === cs[0].id, 'a cut: its card is open, with its Length, its Twist and Join; its tab is its number and two dots, and the names of what it parts are what the tab is called', `(cut ${cs[0].no}: "${cs[0].called}")`);
  ok(sameBox(d0.slot, d1.slot) && sameBox(d0.cards, d1.cards) && sameBox(d0.bench, d1.bench) && still(d1) && d1.out.length === 0, 'and nothing on the screen has moved for it: the picture, the features\' box and the cuts\' box are where they were', `(the cuts' box ${px(d1.cards)})`);
  await cutPair(P, 'f2', 'f3'); await cutPair(P, 'f4', 'f5');
  st = await state(P);
  const d3 = await lie(P);
  cs = await cardsOf(P);
  ok(st.cuts.length === 3 && cs.filter((c) => c.open).length === 1 && cs.filter((c) => !c.open).every((c) => c.rows === 0 && !c.join && c.expanded === 'false') && cs.every((c) => !c.names && c.dots === 2 && Math.abs(c.tabW - cs[0].tabW) < 0.6 && Math.abs(c.tabH - cs[0].tabH) < 0.6) && cs[0].tabW >= 48 && cs[0].tabW <= 64.5 && new Set(cs.map((c) => Math.round(c.top))).size === 1, 'three cuts: their tabs stand side by side on one line, every one as wide as every other, each its number and two dots; the last made is open, and the other two are their tabs alone', `(${cs.map((c) => c.no + (c.open ? ' open' : '')).join(', ')}; ${cs.map((c) => Math.round(c.tabW)).join(', ')} px wide)`);
  ok(sameBox(d0.slot, d3.slot) && sameBox(d0.cards, d3.cards) && sameBox(d0.status, d3.status) && still(d3) && d3.out.length === 0, 'the whole page, cut into pairs of pants, is on one screen, and three cuts moved nothing', `(the picture ${px(d3.slot)}; what the page says ${Math.round(d3.status.h)} px tall throughout)`);
  {
    const was = cs.find((c) => c.open).id, other = cs.find((c) => !c.open).id;
    await P.tap(`.card[data-cut="${other}"] .card-pick`); await P.waitForFunction((o) => window.orbiflow.state().open === o, other); await waitFrames(P, 2);
    st = await state(P); cs = await cardsOf(P);
    const d = await lie(P);
    ok(st.open === other && cs.find((c) => c.id === other).rows === 2 && cs.find((c) => c.id === was).rows === 0 && st.sel.length === 0 && sameBox(d3.cards, d.cards) && sameBox(d3.slot, d.slot), 'a tap on a number opens that cut\'s card and shuts the other, chooses nothing, and moves nothing', `(cut ${cs.find((c) => c.open).no} open)`);
    await P.tap(`.card[data-cut="${other}"] .card-pick`); await P.waitForFunction(() => window.orbiflow.state().sel.length === 1); await waitFrames(P, 2);
    st = await state(P);
    ok(st.sel.length === 1 && st.open === other, 'a tap on the open card\'s head chooses, as it does on the full page (a cut that is used up: the cut round it)', `(${st.sel.join()})`);
    await P.evaluate(() => window.orbiflow.choose(null)); await waitFrames(P, 2);
    const before = await lie(P), len0 = (await state(P)).cuts.find((c) => c.id === other).len;
    const len1 = await P.evaluate((v) => { const el = document.querySelector('#cards .card[data-open="1"] input[type=range]'); el.value = String(Number(el.value) + v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return Number(el.value); }, -0.4);
    await rest(P);
    const after = await lie(P);
    ok(Math.abs((await state(P)).cuts.find((c) => c.id === other).len - len0) > 0.05 && sameBox(before.slot, after.slot) && sameBox(before.bench, after.bench) && sameBox(before.cards, after.cards) && sameBox(before.status, after.status) && still(after), 'its Length moved: the surface changes, and no box on the screen moves or changes its size', `(length ${len0.toFixed(2)} to ${len1.toFixed(2)})`);
    await P.tap('#cards .card[data-open="1"] .join'); await rest(P);
    st = await state(P); cs = await cardsOf(P);
    const dj = await lie(P);
    ok(st.cuts.length === 2 && cs.filter((c) => c.open).length === 1 && sameBox(d3.cards, dj.cards) && sameBox(d3.slot, dj.slot) && still(dj), 'Join on the open card: two cuts are left, one of them open, and again nothing moved');
  }
  {
    const before = await lie(P);
    await P.tap('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 2); await aboutRest(P);
    let o = await P.evaluate(() => { const d = document.getElementById('about'), r = d.querySelector('.about-sheet').getBoundingClientRect(); return { modal: d.matches(':modal'), inScreen: r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5, foot: window.innerHeight - r.bottom, top: r.top, text: d.innerText.length }; });
    let now = await lie(P);
    ok((await state(P)).info && o.modal && o.inScreen && o.foot < 1 && o.top >= 12 && o.text > 80 && sameBox(before.slot, now.slot) && sameBox(before.cards, now.cards) && still(now), 'the ⓘ: the card of this surface comes up from the foot of the screen, over the toy, and pushes nothing', `(the card from ${Math.round(o.top)} px down)`);
    await P.touchscreen.tap(Math.round(now.slot.x + now.slot.w / 2), 5); await P.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(P, 2);
    st = await state(P);
    ok(!st.info && st.sel.length === 0, 'a touch on the dimmed page above the card puts it away');
    // (the notes, "What is drawn", came up over the toy from the foot of the ⓘ's card until Sat 5 Dec 2026, when he
    // had them taken out of the page: "the what is drawn isn't needed anymore")
    await P.tap('#info-btn'); await P.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(P, 2); await aboutRest(P);
    o = await P.evaluate(() => ({ link: !!document.querySelector('#about [data-notes]'), said: /What is drawn/.test(document.getElementById('about').innerText), notes: !!document.getElementById('notes') }));
    await P.evaluate(() => window.orbiflow.about.close()); await P.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(P, 2);
    now = await lie(P);
    ok(!o.link && !o.said && !o.notes && sameBox(before.slot, now.slot) && still(now) && (await state(P)).cuts.length === 2, 'the card\'s foot has no "What is drawn", and the toy no sheet of notes; the card put away, the page is as it was');
  }
  await P.tap('#tab-surface'); await rest(P);
  st = await state(P);
  let s1 = await lie(P);
  ok(st.main === 'surface' && /tab=surface/.test(st.address) && /[&]toy=1$/.test(st.address) && still(s1) && s1.out.length === 0 && !s1.seen.includes('unf-open') && sameBox(d3.slot, s1.slot), 'Surface: the figure stands where the pattern stood; still one screen. With the scissors on there is no key of Unfold and Zip it up on it', `(${st.address.replace(/^.*[&]c=[^&]*/, '…')})`);
  {
    // (the check waits for what it looks at: two frames after the tap were not always enough on a machine that runs
    // ten browsers at once, where this check failed in 2 whole runs of 19 on Sat 5 Dec 2026. What it says when it
    // fails tells where the tap went and where the point stood after it.)
    // (the figure is the shape that is cut, in its pieces, since Thu 24 Dec 2026: a cone point is the point of it that its
    // name stands by. Until then it was the tip of a spike on a ball)
    const which = [3, 2, 5];
    let a = null, f = -1;
    for (const k of which) { a = await endAt(P, 'f' + k); if (a) { f = k; break; } }
    if (a) { await P.touchscreen.tap(a[0], a[1]); await P.waitForFunction(() => window.orbiflow.state().sel.length === 1, null, { timeout: 4000 }).catch(() => null); await waitFrames(P, 2); }
    const after = a ? await endAt(P, 'f' + f) : null, sel3 = (await state(P)).sel;
    ok(!!a && sel3.length === 1, 'a tap on a cone point of the figure lands on it', `(${sel3.join()}${sel3.length === 1 ? '' : a ? `; tapped the point f${f} at ${a.map((v) => v.toFixed(0)).join(', ')}; it stood at ${after ? after.map((v) => v.toFixed(0)).join(', ') : 'the far side'} after` : '; none of the three points is in sight'})`);
    await P.evaluate(() => window.orbiflow.choose(null)); await waitFrames(P, 2);
  }
  // (his note, Thu 3 Dec 2026: "when I'm cutting things, you can remove the zip it up button. it should only be
  // available in the original surface browser")
  await P.tap('#dec'); await rest(P);
  s1 = await lie(P);
  ok(!(await state(P)).dec && s1.seen.includes('unf-open') && still(s1) && s1.out.length === 0, 'the scissors let go: the key of Unfold and Zip it up is on the figure again; still one screen');
  await gvPressZip(P, 'tap'); await P.waitForFunction(() => window.orbiflow.zip.state().open && window.orbiflow.zip.state().drawn); await waitFrames(P, 2);
  // (since his notes of Sun 6 Dec 2026 the view plays in the Surface's box, here as on the full page: nothing covers the toy)
  g = await P.evaluate(() => {
    const z = window.orbiflow.zip.state(), b = (id) => document.getElementById(id).getBoundingClientRect(), r = b('zipview'), box = b('stage3'), nav = b('zip-nav'), key = b('unf-open');
    return { open: z.open, inBox: Math.abs(r.left - box.left) < 1.5 && Math.abs(r.top - box.top) < 1.5 && Math.abs(r.right - box.right) < 1.5 && Math.abs(r.bottom - box.bottom) < 1.5,
      strip: nav.width > 200 && nav.left >= box.left - 0.5 && nav.right <= key.left + 1 && key.right <= box.right + 0.5 && nav.bottom <= box.bottom + 0.5 && nav.top >= box.top, pressed: document.getElementById('unf-open').getAttribute('aria-pressed'), address: window.orbiflow.state().address };
  });
  s1 = await lie(P);
  ok(g.open && g.inBox && g.strip && g.pressed === 'true' && /[&]toy=1/.test(g.address) && /[&]zip=0/.test(g.address) && still(s1) && s1.out.length === 0, 'Zip it up opens in the toy\'s Surface box as in the full page\'s, its strip in the box, left of the key that shows the zipper; still one screen', `(${g.address.replace(/^.*[&]c=[^&]*/, '…')})`);
  await P.tap('#unf-open'); await P.waitForFunction(() => !window.orbiflow.zip.state().open); await waitFrames(P, 2);
  s1 = await lie(P);
  ok(!(await P.evaluate(() => window.orbiflow.zip.state().open)) && (await state(P)).toy && still(s1) && s1.out.length === 0, 'and shut by the zipper, the toy is as it was');
  await P.tap('#dec'); await rest(P);
  await P.tap('#tab-pattern'); await rest(P);
  await P.evaluate(() => window.orbiflow.setTheme('dark')); await P.waitForFunction(() => window.orbiflow.state().dark === true); await waitFrames(P, 2);
  ok((await state(P)).dark && (await inked(P, 'c2')) > 12 && still(await lie(P)), 'night mode: the toy paints, and is still one screen');
  await P.evaluate(() => window.orbiflow.setTheme('light')); await P.waitForFunction(() => window.orbiflow.state().dark === false); await waitFrames(P, 2);
  {
    const P2 = await xc.newPage();
    P2.on('pageerror', (e) => errors.push('toy: ' + e.message));
    const go = async (tail) => { await P2.goto('about:blank'); await P2.goto(base + tail, { waitUntil: 'load' }); await P2.waitForFunction(() => window.orbiflow && window.orbiflow.state); await waitFrames(P2, 2); };
    await go('');
    let s2 = await state(P2); const l2 = await lie(P2);
    // (which surface that is another section asks: ∗642 since Tue 15 Dec 2026, when he asked for that view, and 3333 until then)
    ok(!s2.toy && !l2.cls && opensWith !== '' && s2.sig === opensWith && !/toy/.test(s2.address), 'the page opened afresh on this device, at its bare address, is the full page, on the surface it opens with anywhere: no device remembers the toy any more', `(${s2.address})`);
    await go('#k=o33&toy=1');
    await go('');
    s2 = await state(P2);
    ok(!s2.toy && (await kept(P2)) === null, 'reopening at its bare address after toy=1 opens the full page too, and nothing is kept on the device');
    await go('#k=o33&toy=0');
    s2 = await state(P2);
    ok(!s2.toy && s2.sig === 'o33' && !/toy/.test(s2.address) && (await kept(P2)) === null, 'an address that says toy=0 opens the full page, and the device keeps nothing');
    await P2.evaluate(() => { location.hash = 'k=2345&toy=1'; }); await P2.waitForFunction(() => window.orbiflow.state().sig === '2345' && window.orbiflow.state().toy === true); await waitFrames(P2, 2);
    s2 = await state(P2);
    ok(s2.toy && s2.sig === '2345', 'an address handed to the open page (as the viewer round a framed page does) is read for the toy too: toy=1 makes it one');
    await P2.evaluate(() => { location.hash = 'k=2345&toy=0'; }); await P2.waitForFunction(() => window.orbiflow.state().toy === false); await waitFrames(P2, 2);
    ok(!(await state(P2)).toy, 'and toy=0 the full page again');
    await P2.close();
  }
  // (Since his note of Sun 6 Dec 2026, 16:58, a phone that cuts has its page on one screen whether an address asked
  // for the toy or not. With the scissors on, as they are here, letting the toy go takes the word out of the address
  // and leaves the screen as it is; the full page is back when the scissors are let go, or when the window is made
  // wider than a phone.)
  await P.evaluate(() => window.orbiflow.setToy(false)); await rest(P);
  st = await state(P);
  const back = await lie(P);
  ok(st.dec && st.toy && back.cls && !/toy/.test(st.address) && !/toy/.test(await P.evaluate(() => location.hash)) && (await kept(P)) === null && still(back) && st.cuts.length === 2, 'let go again (fn.setToy(false)) while the scissors are on: the address no longer says toy and nothing is kept on the device; the phone, which is cutting, has its one screen still, with what was cut', `(${st.address.replace(/^.*[&]c=[^&]*/, '…')}; the picture ${px(back.slot)})`);
  await P.tap('#dec'); await rest(P);
  st = await state(P);
  const off = await lie(P);
  ok(!st.dec && !st.toy && !off.cls && !/toy/.test(st.address) && Math.abs(off.slot.w - full.slot.w) < 1 && st.cuts.length === 2, 'the scissors let go: the full page is back, the picture as wide as it was there, and the two cuts are kept', `(the picture ${px(off.slot)})`);
  await scissors(P, 'tap'); await rest(P);      // (off, their key is in the Surface's bar only)
  await P.setViewportSize({ width: 700, height: 880 }); await waitFrames(P, 6); await rest(P);
  st = await state(P);
  // (his note of Fri 11 Dec 2026, 18:15: "I have to scroll to select the cuts. I want the tabbed interface like it's done on the phone": the full page's cards are tabs too where there is more than one cut)
  g = await P.evaluate(() => { const picks = [...document.querySelectorAll('#cards .card-pick')], cards = [...document.querySelectorAll('#cards .card')], shown = (c) => [...c.querySelectorAll('.row')].filter((r) => r.getClientRects().length > 0).length; return { open: cards.filter((c) => c.dataset.open === '1' && shown(c) >= 1).length, shut: cards.filter((c) => c.dataset.open !== '1' && shown(c) === 0).length, expanded: picks.filter((p) => p.getAttribute('aria-expanded') === 'true').length, tabs: document.documentElement.classList.contains('cut-tabs'), n: cards.length }; });
  ok(st.dec && !st.toy && g.n === 2 && g.tabs && g.open === 1 && g.shut === 1 && g.expanded === 1, 'and with the scissors on in a window wider than a phone (700 px) the page is the full one, and its two cuts are still two tabs of one card: one open with its sliders, the other its tab', `(${g.open} open, ${g.shut} shut, tabs ${g.tabs})`);
  await xc.close();
}, 24);
