import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// The equal-area disc of a ball is one hold away. His note of Wed 23 Dec 2026, 17:31 (n-1223-173149), on the iPad with ∗332
// before him: "you can hide the equal area disk selection in the view area under the extended view, so on a single click
// it will not show, but on a long press it will show."
// The class: every ball that has the disc (those whose group has no centre of symmetry), on each of his screens, by each
// hand that opens the list and the card, and by each way to the disc: the card, a link, a surface typed while the
// projective disc is in front. As with the half-plane and Klein's disc, the list has it while it is in front, in its own
// place and ticked, and no longer once another view is. No other ball loses a view. And with one view fewer the list is of
// another height, which on a phone slides the page: the key stays under the finger that pressed it.
const PRESS = ['globe', 'stereo', 'peirce', 'mercator'], HOLD = [...PRESS, 'lambert', 'lee'], CENTRED = [...PRESS, 'projdisc'];
/** The catalogue's balls: without a centre of symmetry, and with one. */
const PLAIN = ['532', '432', '*332', '332', '2*2', '222', '*225', '*', '1', '*33', '*22', '22', '*223', '223', '226', '225', '2x', '33'];
const WITH_CENTRE = ['*532', '*432', '3*2', '*222', 'x', '2*3', '*226', '3x', '2*'];

const listNow = (P) => P.evaluate(() => { const v = window.orbiflow.views(), note = document.getElementById('views-note'); return { open: v.open, ids: v.rows.map((r) => r.id), on: (v.rows.find((r) => r.on) || {}).id || '', head: v.head, cols: note.dataset.cols || '1', chart: window.orbiflow.state().chart, address: window.orbiflow.state().address, sig: window.orbiflow.state().sig }; });
/** The list has slid open or shut, and the page under it stands still: what is measured now stays where it is. */
async function calm(P) {
  await P.waitForFunction(() => !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null);
  for (let at = null, same = 0, i = 0; i < 90 && same < 4; i++) { const now = await P.evaluate(() => document.getElementById('views-key').getBoundingClientRect().top); same = now === at ? same + 1 : 0; at = now; await waitFrames(P, 1); }
}
const cardNow = (P) => P.evaluate(() => { const c = window.orbiflow.viewCard.state(); return { open: c.open, ids: (c.views || []).map((v) => v.id), on: ((c.views || []).find((v) => v.on) || {}).id || '', pics: (c.views || []).every((v) => v.pic) }; });
const put = async (P, sig) => {
  const was = await P.evaluate(() => window.orbiflow.state().sig);
  await P.fill('#custom-in', sig);
  await P.evaluate(() => document.getElementById('custom-in').blur());
  await P.waitForFunction((w) => window.orbiflow.state().sig !== w, was, { timeout: 8000 }).catch(() => null);
  await rest(P).catch(() => {});
};
const middleOf = async (P, sel) => { const b = await P.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** A finger or a mouse held on a thing, or on a spot of the window, until the view's card is up (on a busy machine the page may hear the press late). */
async function hold(P, on, touch) {
  const { x, y } = typeof on === 'string' ? await middleOf(P, on) : on;
  const cdp = touch ? await P.context().newCDPSession(P) : null;
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); else { await P.mouse.move(x, y); await P.mouse.down(); }
  await P.waitForFunction(() => window.orbiflow.viewCard.state().open, null, { timeout: 6000 }).catch(() => null);
  await P.waitForTimeout(150);
  if (touch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); } else await P.mouse.up();
  await waitFrames(P, 6);
}

section('his note of Wed 23 Dec 2026, 17:31: the equal-area disc of a ball shows on a long press of the views\' key and not on a click', async () => {
  const err0 = errors.length;
  const openList = async (P, touch) => {
    if (!(await listNow(P)).open) { if (touch) await P.tap('#views-key'); else await P.click('#views-key'); }
    await P.waitForFunction(() => window.orbiflow.views().open, null, { timeout: 6000 }).catch(() => null);
    await calm(P);
    return listNow(P);
  };
  const shutAll = async (P) => { await P.evaluate(() => { window.orbiflow.viewCard.close(); if (window.orbiflow.views().open) document.getElementById('views-key').click(); }); await calm(P); };

  // 1. On each of his screens: a press, and a hold; the disc taken from the card; the list with it in front; another view.
  for (const device of pickDevices('all')) {
    const touch = !!device.touch, bad = [];
    const want = (cond, what, more) => { if (!cond) bad.push(what + ': ' + JSON.stringify(more)); };
    const { ctx, page: P } = await openBare(contextOf(device), 'k=*332&chart=stereo&print=quotient&marks=0');
    await rest(P).catch(() => {});
    const press = async (sel) => { if (touch) await P.tap(sel); else await P.click(sel); await rest(P).catch(() => {}); };
    const a = await openList(P, touch);
    want(a.ids.join() === PRESS.join() && a.on === 'stereo' && a.head === 'Four views of the pattern', 'a press', a);
    await shutAll(P);
    await hold(P, '#views-key', touch);
    const c = await cardNow(P);
    want(c.open && c.ids.join() === HOLD.join() && c.pics && !(await listNow(P)).open, 'a hold', c);
    await press('#view-pop .view-opt[data-view="lambert"]');
    const d = await cardNow(P);
    want(d.on === 'lambert', 'the disc taken from the card', d);
    await shutAll(P);
    const e = await openList(P, touch);
    want(e.chart === 'lambert' && /(^|&)chart=lambert(&|$)/.test(e.address) && e.ids.join() === [...PRESS, 'lambert'].join() && e.on === 'lambert' && e.head === 'Five views of the pattern', 'the list with the disc in front', e);
    await press('#views-rows .views-row[data-view="globe"]');
    const f = await openList(P, touch);
    want(f.chart === 'globe' && f.on === 'globe' && f.ids.join() === PRESS.join(), 'the list once the globe is', f);
    ok(bad.length === 0, device.name + ', ∗332: a press on the views\' key lists four views and a hold shows six; the equal-area disc, taken there, stands ticked in the list, and goes from it once another view is in front', bad.join('; '));

    // (the list with four views, five, six and three: what stands in the window where the key stood, all over its place; then
    //  a second tap on the spot of the first, which shuts the list, and a hold there after a tap, which opens the card)
    const under = [], slid = [];
    for (const [sig, chart] of [['*332', 'stereo'], ['*532', 'projdisc'], ['*532', 'lee'], ['4*3', 'log']]) {
      await shutAll(P);
      if ((await listNow(P)).sig.replace('∗', '*') !== sig) await put(P, sig);
      await P.evaluate((c) => window.orbiflow.setChart(c), chart);
      await rest(P).catch(() => {}); await calm(P);
      const key = await P.locator('#views-key').boundingBox(), spot = { x: key.x + key.width / 2, y: key.y + key.height / 2 };
      const tap = async () => {
        const up = (await listNow(P)).open;
        if (touch) await P.touchscreen.tap(spot.x, spot.y); else await P.mouse.click(spot.x, spot.y);
        await P.waitForFunction((was) => window.orbiflow.views().open !== was, up, { timeout: 3000 }).catch(() => null);
        await calm(P);
      };
      const now = async () => { const l = await listNow(P), c = await cardNow(P); return `${l.open ? 'the list' : ''}${c.open ? 'the card' : ''} ${l.chart}`.trim(); };
      await tap();
      const n = (await listNow(P)).ids.length;
      const seen = await P.evaluate((k) => {
        const rows = new Set();
        for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const e = document.elementFromPoint(k.x + (k.width * i) / 12, k.y + (k.height * j) / 12), r = e && e.closest('.views-row'); if (r) rows.add(r.dataset.view); }
        return { rows: [...rows], by: Math.round(k.y - document.getElementById('views-key').getBoundingClientRect().top) };
      }, key);
      const first = await now();
      await tap();
      const second = await now();
      await tap();
      await hold(P, spot, touch);
      const held = await now();
      slid.push(`${sig}, ${n} views, ${seen.by} px`);
      if (first !== 'the list ' + chart || second !== chart || held !== 'the card ' + chart || seen.rows.length) under.push(`${sig} in ${chart}, the page slid ${seen.by} px: ${JSON.stringify({ first, second, held, rows: seen.rows })}`);
    }
    ok(under.length === 0, device.name + ': where a tap on the views\' key came down no view of the list stands, with three to six in it: a second tap there shuts the list, and a hold there after a tap opens the card', under.length ? under.join('; ') : `(the page slides: ${slid.join('; ')})`);
    await ctx.close();
  }

  // 2. Every ball of the catalogue, by a mouse's press and its right button.
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=632&marks=0&print=pebbles');
    await rest(P).catch(() => {});
    const bad = [];
    for (const [sigs, press, card] of [[PLAIN, PRESS, HOLD], [WITH_CENTRE, CENTRED, [...CENTRED, 'lee']]]) for (const sig of sigs) {
      await put(P, sig);
      const l = await openList(P, false);
      await shutAll(P);
      await P.click('#views-key', { button: 'right' });
      await waitFrames(P, 4);
      const c = await cardNow(P);
      await shutAll(P);
      if (l.ids.join() !== press.join() || !c.open || c.ids.join() !== card.join()) bad.push(`${sig}: ${l.ids.join(' ')} | ${c.ids.join(' ')}`);
    }
    ok(bad.length === 0, `every ball of the catalogue: the ${PLAIN.length} without a centre of symmetry have the equal-area disc in the card alone, and the ${WITH_CENTRE.length} with one keep the projective disc in the list`, bad.join('; '));

    // 3. The other ways to the disc, and on from it: a link, a surface typed with the projective disc in front, the page's
    //    step, the arrow keys in the list, a held line of the list.
    const ways = [];
    await P.evaluate(() => { location.hash = '#k=532&chart=lambert&print=pebbles&marks=0'; });
    await P.waitForFunction(() => window.orbiflow.state().sig === '532', null, { timeout: 8000 }).catch(() => null);
    await rest(P).catch(() => {});
    let l = await openList(P, false);
    if (l.chart !== 'lambert' || l.ids.join() !== [...PRESS, 'lambert'].join() || l.on !== 'lambert') ways.push('a link: ' + JSON.stringify(l));
    await P.evaluate(() => window.orbiflow.nextView());
    await rest(P).catch(() => {});
    l = await listNow(P);
    if (l.chart !== 'globe' || l.ids.join() !== PRESS.join()) ways.push('the step from it: ' + JSON.stringify(l));
    const round = [];
    for (let i = 0; i < 4; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P).catch(() => {}); round.push((await listNow(P)).chart); }
    if (round.join() !== 'stereo,peirce,mercator,globe') ways.push('the steps go ' + round.join(', '));
    await P.focus('#views-rows .views-row[data-view="peirce"]');
    const down = [];
    for (let i = 0; i < 2; i++) { await P.keyboard.press('ArrowDown'); await rest(P).catch(() => {}); down.push((await listNow(P)).chart); }
    if (down.join() !== 'mercator,globe') ways.push('the arrow key after Peirce\'s line goes ' + down.join(', '));
    await hold(P, '#views-rows .views-row[data-view="peirce"]', false);
    const c = await cardNow(P);
    if (!c.open || c.on !== 'peirce' || !c.ids.includes('lambert')) ways.push('a held line: ' + JSON.stringify(c));
    await shutAll(P);
    await put(P, '*532');
    await P.evaluate(() => window.orbiflow.setChart('projdisc'));
    await rest(P).catch(() => {});
    await put(P, '532');
    l = await openList(P, false);
    if (l.chart !== 'lambert' || l.on !== 'lambert' || l.ids.length !== 5) ways.push('from the projective disc of ∗532: ' + JSON.stringify(l));
    ok(ways.length === 0, 'the equal-area disc opens by a link, and in the place of the projective disc on a ball that has none; the page\'s step and the arrow keys go round the four and on from it; a held line of the list opens the card with it', ways.join('; '));
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 20);
