import { section, ok, waitFrames, open, rest } from '../harness.mjs';

section('his note of Mon 7 Dec 2026, 11:29: the views are chosen with the question mark under the picture; the key at the top that stepped through them is gone', async () => {
  const look = (pg) => pg.evaluate(() => {
    const $ = (id) => document.getElementById(id), seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const row = [...document.querySelectorAll('#ctrl-bar .seg button:not(#sig-cost)')].filter(seen).map((b) => b.id);   // (the price, in the field, is none of the row's keys)
    const store = $('chart-btn'), k = $('views-key'), f = document.querySelector('#ctrl-bar .custom-field').getBoundingClientRect(), v = window.orbiflow.views();
    const tabbable = [...document.querySelectorAll('button, [tabindex]')].filter((e) => seen(e) && e.tabIndex >= 0 && !e.disabled).map((e) => e.id);
    return { row, storeTag: store ? store.tagName : '', storeSeen: seen(store), storeIn: tabbable.includes('chart-btn'), pics: store ? store.querySelectorAll('svg.ic-chart').length : 0, key: seen(k) && !k.disabled, label: k.getAttribute('aria-label'), title: k.title, field: f.width, wide: document.documentElement.scrollWidth - window.innerWidth, open: v.open, head: v.head, rows: v.rows.map((r) => r.id).join(), says: [...document.querySelectorAll('#views-rows .views-row')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()), now: v.now, chart: window.orbiflow.state().chart, address: window.orbiflow.state().address };
  });
  const up = (pg) => pg.waitForFunction(() => { const v = window.orbiflow.views(); return v.open && !v.sliding; }, null, { timeout: 4000 }).catch(() => null);
  // (the key's name and the note's first line said how to choose until his note of Thu 10 Dec 2026, 12:44: "I don't need
  //  explanation for the view selector like Poincaré disk upper half-plane. I just need the, labels, like Poincaré disk.
  //  Drop the description". The key is called by the view in front, and the list has the views' names alone)
  for (const [name, view, sig, ids, names, fieldMin] of [
    // (on a desk the row is the card's, over the picture's corner, since his notes of Fri 11 Dec 2026, 16:38 and 18:24)
    ['a desk', { viewport: { width: 1280, height: 860 } }, '333', 'plane,proj,riemann,inverted', ['Flat plane', 'Projective disc', 'Riemann sphere', 'Inverted plane'], 170],
    ['a phone of 390 by 844', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '3333', 'disc,log,band', ['Poincaré disc', 'Log-radial disc', 'Band'], 210],
    ['a phone of 320 by 720', { viewport: { width: 320, height: 720 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '532', 'globe,stereo,peirce,mercator', ['3D globe', 'Stereographic', 'Peirce quincuncial', 'Mercator'], 140],
  ]) {
    const { ctx, page: P } = await open(view, 'k=' + sig + '&print=chain', true, true);
    await rest(P);
    const a = await look(P);
    ok(a.row.join() === 'famous-key,go2,reset2,full-btn' && !a.storeSeen && !a.storeIn && a.storeTag === 'SPAN' && a.pics >= 12 && a.field >= fieldMin && a.wide <= 0,
      `${name}, ${sig}: the field's row holds the book's key, Play, the round arrow and the whole screen's key, and no key for the views ("get rid of the view choice at the top"); the views' drawings are kept out of sight, where no key of the keyboard reaches them; the field has the room`,
      `(the row: ${a.row.join(' ')}; the field ${Math.round(a.field)} px; ${a.pics} drawings kept)`);
    ok(a.key && a.label === 'View: ' + names[0] && a.title === names[0] && !a.open, `${name}: the key under the picture is there, and its name is the view in front, with no word of what a press does`, `("${a.label}")`);
    if (view.hasTouch) await P.tap('#views-key'); else await P.click('#views-key');
    await up(P); await waitFrames(P, 4);
    const b = await look(P), second = ids.split(',')[1];
    if (view.hasTouch) await P.tap(`#views-rows .views-row[data-view="${second}"]`); else await P.click(`#views-rows .views-row[data-view="${second}"]`);
    await rest(P);
    const c = await look(P);
    ok(b.open && b.rows === ids && b.head === `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][names.length]} views of the pattern` && b.says.join('|') === names.join('|') && c.chart === second && c.now === second && c.open && c.label === 'View: ' + names[1] && new RegExp('(^|&)chart=' + second + '(&|$)').test(c.address),
      `${name}: a press opens the views (${ids.replace(/,/g, ', ')}), each a row with its name and no more; a tap on the second puts it in front, and the key's name and the address say so`,
      `("${b.head}": ${b.says.join(', ')}; then "${c.label}")`);
    await ctx.close();
  }
}, 8);
