import { section, ok, waitFrames, aboutRest, open, state, rest } from '../harness.mjs';

// ---- the ⓘ's card (his ask, Fri 4 Dec 2026: "when clicking on i, it should pop up some information explaining why
// that orbifold is significant. Maybe make it a larger card, which pops up on the screen and has compelling lay out
// explaining why it's significant, personal connections, maybe connections with other fields. Actually, you can make
// this card interactive, so it pops up, and then people can click to view more things … This information card should
// be viewable on mobile … It shouldn't be very heavy on text, but heavy on history, connection, and people"; and his
// word that evening on the cutting into pairs of pants: "The Fenchel-Nielsen functionality is advanced, so it's hidden
// away, and instead they should have more generally available information there". Until then the ⓘ told a story in a
// paragraph under the bar, with two accounts folded under it: his ask of 20:20 that day.)
section('the ⓘ\'s card', async () => {
  const card = (P) => P.evaluate(() => {
    const d = document.getElementById('about'), r = d.querySelector('.about-sheet').getBoundingClientRect(), body = document.getElementById('about-body'), s = window.orbiflow.about.state();
    const box = (q) => { const e = d.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const up = (e) => e.getClientRects().length > 0;
    return {
      ...s, text: d.innerText.replace(/\s+/g, ' ').trim(), modal: d.matches(':modal'), back: !document.getElementById('about-back').hidden,
      // (the middle is the root's: where a desk's browser keeps a gutter for the scrollbar, the root is narrower than the window, and the sheet stands in the root.
      // Where the controls have a column of the window, his notes of Fri 11 Dec 2026, 16:38 and 18:24, it is the middle of what the column leaves, or of the 980 px the sheet and its margins take)
      sheet: { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }, vw: window.innerWidth, vh: window.innerHeight, mid: (() => { const b = document.documentElement.getBoundingClientRect(), wide = getComputedStyle(document.getElementById('slot-main')).position === 'fixed'; return wide ? Math.max(980, document.querySelector('main.app').getBoundingClientRect().left) / 2 : b.left + b.width / 2; })(),
      a: box('.ab-a'), b: box('.ab-b'), scrolls: body.scrollHeight > body.clientHeight + 1, at: body.scrollTop, wide: document.documentElement.scrollWidth - window.innerWidth,
      years: [...d.querySelectorAll('.ab-history:not(.ab-kindstory) .ab-y')].map((y) => y.textContent), rows: [...d.querySelectorAll('.ab-row')].filter(up).map((b) => b.getBoundingClientRect().height),
      chips: [...d.querySelectorAll('.ab-chip')].filter(up).map((c) => c.getBoundingClientRect().height), kindline: !!d.querySelector('.ab-kindline'), tile: (d.querySelector('.ab-tile[data-go^="kind-"]') || { dataset: {} }).dataset.go || '',
      labels: [...d.querySelectorAll('.ab-label')].map((l) => l.textContent), address: window.orbiflow.state().address, page: window.orbiflow.state().sig, expanded: document.getElementById('info-btn').getAttribute('aria-expanded'),
    };
  });
  const shown = (P, sig) => P.waitForFunction((s) => window.orbiflow.state().sig === s, sig).then(() => waitFrames(P, 2));
  // (the card is over the page, and the page under it cannot be typed in: it is put away, the surface typed, and brought up again)
  const tell = async (P, typed, sig = typed) => { await P.evaluate(() => window.orbiflow.about.close()); await P.fill('#custom-in', typed); await P.evaluate(() => document.getElementById('custom-in').blur()); await shown(P, sig); await P.evaluate(() => window.orbiflow.about.open()); await waitFrames(P, 2); await aboutRest(P); return card(P); };
  const press = async (P, sel) => { await P.click(sel); await waitFrames(P, 2); return card(P); };

  // ---- a desk
  const { ctx: dc, page: D } = await open({ viewport: { width: 1280, height: 860 } }, 'k=237&info=1', true, true);
  await rest(D); await aboutRest(D);
  let g = await card(D);
  ok(g.open && g.modal && g.id === '237' && g.own && g.base && g.sig === '237' && /Hurwitz/.test(g.name) && g.hook.length > 40 && g.pills.includes('Hyperbolic') && g.pills.includes('one shape only') && g.expanded === 'true', 'an address with info=1 opens the card of the surface on the page: its signature on a key, its name, what it is, and a line of why it matters (237: the Hurwitz orbifold; hyperbolic; one shape only)', `(${g.name}: ${g.hook})`);
  ok(g.people.includes('hurwitz') && g.people.includes('klein') && g.years.includes('1893') && g.events.length >= 3 && g.links.length >= 2 && g.kin.length >= 2 && g.tile === 'kind-triangle' && g.labels.join(', ') === 'People, Models, History, Connections, Relatives, Its kind', 'it is of people, models, history and connections: who (Klein and Hurwitz among them), a line of years (1893 among them), the fields it turns up in, its relatives, its kind', `(${g.people.length} people; ${g.years.join(' ')}; ${g.links.join(', ')}; ${g.kin.join(' ')})`);
  ok(Math.abs((g.sheet.x + g.sheet.r) / 2 - g.mid) < 1.5 && g.sheet.y >= 0 && g.sheet.b <= g.vh && g.a && g.b && g.b.x >= g.a.r - 1 && Math.abs(g.a.y - g.b.y) < 40 && g.wide <= 0, 'on a wide screen the card stands in the middle of what the column of controls leaves, as far as it has the room, in two columns: the surface and its people on the left, its history and connections on the right', `(the sheet ${Math.round(g.sheet.w)} by ${Math.round(g.sheet.h)} px)`);
  ok(!/\barea\b/i.test(g.text) && !/scissors/i.test(g.text) && !g.cut && !g.labels.includes('Cut into pairs of pants'), 'nothing on it of the area or of the scissors, and nothing of how this surface is cut: that is put away with the scissors');
  // (a year of the history opens in place)
  const before = await state(D), k93 = g.years.indexOf('1893');
  g = await press(D, `#about [data-toggle="237:events:${k93}"]`);
  const more = await D.evaluate((k) => { const li = document.querySelector(`#about [data-item="237:events:${k}"]`), m = li.querySelector('.ab-more'), b = li.querySelector('.ab-row'); return { open: b.getAttribute('aria-expanded'), seen: m.getClientRects().length > 0, text: m.querySelector('p').textContent, who: [...m.querySelectorAll('.ab-chip')].map((c) => c.dataset.go) }; }, k93);
  ok(more.open === 'true' && more.seen && /Hurwitz/.test(more.text) && more.text.length <= 240 && more.who.includes('p-hurwitz') && g.opened.includes(`237:events:${k93}`) && (await state(D)).address === before.address, 'a year pressed opens what happened then, in a sentence or two, with who did it; the address is as it was', `("${more.text}")`);
  // (a person)
  g = await press(D, `#about [data-item="237:events:${k93}"] .ab-chip[data-go="p-hurwitz"]`);
  ok(g.place === 'person' && g.id === 'hurwitz' && g.name === 'Adolf Hurwitz' && /1859–1919/.test(g.text) && g.depth === 1 && g.back && g.events.length >= 1 && /&info=p-hurwitz$/.test(g.address) && g.page === '237', 'a person pressed: their page, with their years and where they come in on these cards; the address says where the card stands, and the page under it has not changed', `(${g.text.slice(0, 110)})`);
  g = await press(D, '#about .ab-ev .ab-row[data-go="237"]');
  ok(g.place === 'card' && g.id === '237' && g.depth === 2 && !g.base && !g.put && g.opened.some((x) => /^237:events:\d+$/.test(x)), 'a line of theirs pressed leads to the card it is on, with that line open (and no offer to show 237 on the page: it is there)');
  await D.click('#about-back'); await waitFrames(D, 2); await D.keyboard.press('Backspace'); await waitFrames(D, 2);
  g = await card(D);
  ok(g.depth === 0 && g.base && g.id === '237' && !g.back && /&info=1$/.test(g.address) && g.opened.includes(`237:events:${k93}`), 'Back, and then the Backspace key, lead the way he came: the first card again, the line he opened still open');
  // (a connection, and its field)
  await D.click('#about [data-toggle="237:links:0"]'); await waitFrames(D, 2);
  const field = await D.evaluate(() => { const li = document.querySelector('#about [data-item="237:links:0"]'), b = li.querySelector('.ab-more [data-go^="f-"]'); return { seen: li.querySelector('.ab-more').getClientRects().length > 0, go: b ? b.dataset.go : '', text: li.querySelector('.ab-more p').textContent }; });
  g = await press(D, `#about [data-item="237:links:0"] .ab-more [data-go="${field.go}"]`);
  ok(field.seen && /^f-[a-z]+$/.test(field.go) && field.text.length > 40 && field.text.length <= 240 && g.place === 'field' && 'f-' + g.id === field.go && g.links.length >= 1 && g.depth === 1 && g.address.endsWith('&info=' + field.go), 'a connection pressed opens what it is; "More in" its field leads to every place the cards meet that field', `(${field.go}: ${g.links.length} places)`);
  await D.click('#about-back'); await waitFrames(D, 2);
  // (a relative: its card is read without the page changing, until he asks for it)
  g = await card(D);
  const rel = g.kin[0];
  g = await press(D, `#about .ab-kinkey[data-go="${rel}"]`);
  ok(g.place === 'card' && g.id === rel && g.own && !g.base && g.put && g.depth === 1 && g.page === '237', 'a relative pressed: its card, and the page under it still has 237', `(${rel}: ${g.name})`);
  await D.click('#about .ab-show[data-show]'); await D.waitForFunction(() => { const s = window.orbiflow.about.state(); return s.base && s.depth === 0; }); await rest(D); await aboutRest(D);
  g = await card(D);
  ok(g.open && g.id === rel && g.base && g.depth === 0 && !g.put && !g.back && g.page !== '237' && /&info=1$/.test(g.address) && (await D.evaluate((id) => window.orbiflow.famous.tree().entries.find((e) => e.id === id).text === window.orbiflow.state().sig, rel)), '"Show it on the page" puts that surface up: the card is now of the surface on the page', `(${g.page})`);
  // (its kind; everyone)
  g = await tell(D, '237');
  g = await press(D, '#about .ab-tile[data-go="kind-triangle"]');
  ok(g.id === 'kind-triangle' && !g.own && g.sig === '' && g.name.length > 3 && g.events.length >= 3 && g.kin.length >= 3 && g.labels.includes('Among them') && g.depth === 1, 'its kind has a card too: the kind\'s own history, and surfaces of that kind to go to', `(${g.name}: ${g.events.length} years; ${g.kin.join(' ')})`);
  g = await press(D, '#about .ab-foot [data-go="people"]');
  ok(g.place === 'people' && g.depth === 2 && g.chips.length >= 100 && g.labels[0] === 'Born before 1800' && /&info=people$/.test(g.address), '"Everyone": all the people of the cards, by the half century they were born in', `(${g.chips.length} people; ${g.labels.join(', ')})`);
  await D.keyboard.press('Escape'); await D.waitForFunction(() => window.orbiflow.state().info === false); await waitFrames(D, 2);
  ok(!(await D.locator('#about').isVisible()) && !/info=/.test((await state(D)).address) && (await D.evaluate(() => document.getElementById('info-btn').getAttribute('aria-expanded') === 'false' && document.activeElement === document.getElementById('info-btn'))), 'Escape puts the card away from wherever it stands; the address says nothing of it, and the keys are back on the ⓘ');
  // (surfaces with no card of their own, and one written another way)
  g = await tell(D, '732');
  ok(g.id === '237' && g.own && /Hurwitz/.test(g.name), 'the same surface written another way has the same card (732 is 237)');
  const t2346 = await tell(D, '2346'), tri = await tell(D, '2,3,11', '23(11)');
  g = await tell(D, 'ooooo');
  ok(t2346.id === 'kind-cone' && !t2346.own && t2346.kindline && t2346.name === 'A sphere with cone points of orders 2, 3, 4 and 6' && t2346.pills.includes('2 numbers of shape') && t2346.events.length >= 2 && tri.id === 'kind-triangle' && tri.kindline && tri.pills.includes('one shape only') && g.id === 'kind-closed' && g.kindline && g.pills.includes('24 numbers of shape'), 'a surface that is not on the list has its kind\'s card under its own head: what it is and how many numbers its shape takes are its own, the story its kind\'s (2346; 2,3,11, a triangle; five handles, 24 numbers)', `(${t2346.name}; ${tri.name}; ${g.name})`);
  // (a sample of the list, one or two of each kind: each opens with a card of its own, and none speaks of the area or the scissors)
  const sample = ['star-532', 'cross-rp2', 'frieze-ix', 'wp-2star22', 'wp-o', 'star-642', '2-3-30', '23i', '25i', 'fff', 'star-bar-3', 'ooo', '22222', 'xxx'];
  const list = await D.evaluate(() => window.orbiflow.famous.tree().entries.map((e) => ({ id: e.id, ascii: e.ascii, text: e.text })));
  const bad = [];
  for (const id of sample) {
    const e = list.find((x) => x.id === id);
    if (!e) { bad.push(id + ': not on the list'); continue; }
    const c = await tell(D, e.ascii, e.text);
    if (c.id !== id || !c.own || c.name.length < 3 || c.hook.length < 40 || c.events.length + c.kindEvents + c.links.length < 1 || /\barea\b/i.test(c.text) || /scissors/i.test(c.text) || /What is drawn/.test(c.text)) bad.push(`${id}: ${c.id}, "${c.name}"`);
  }
  ok(bad.length === 0, 'fourteen of the list, one or two of each kind, each open with a card of their own: a name, a line of why, and some history or connection; none speaks of the area or of the scissors', bad.length ? `(${bad.join('; ')})` : `(${sample.join(' ')})`);
  const newCardsBad = [];
  for (const [id, minEvents] of [['rosette-star-8', 3], ['star-226', 3], ['248', 3], ['star-2223', 3], ['rosette-7', 0], ['o22', 1]]) {
    const e = list.find((x) => x.id === id);
    if (!e) { newCardsBad.push(id + ': missing'); continue; }
    const c = await tell(D, e.ascii, e.text);
    if (c.id !== id || !c.own || c.events.length < minEvents) newCardsBad.push(`${id}: got ${c.id} ev=${c.events.length}`);
  }
  ok(newCardsBad.length === 0, 'new Bulatov catalog groups open their own information cards with verified histories', newCardsBad.join('; '));
  await dc.close();

  // ---- a phone
  const { ctx: pc, page: P } = await open({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=23i&info=1', true, true);
  await rest(P); await aboutRest(P);
  g = await card(P);
  ok(g.id === '23i' && g.own && g.sheet.x <= 0.5 && g.sheet.r >= g.vw - 0.5 && Math.abs(g.sheet.b - g.vh) < 1 && g.sheet.y >= 12 && g.wide <= 0 && g.rows.length > 2 && g.rows.every((h) => h >= 40) && g.chips.every((h) => h >= 40) && (!g.a || !g.b || g.b.y >= g.a.b - 1), 'on a phone the card comes up from the foot of the screen, as wide as the screen, in one column; nothing is wider than the screen, and every line and every person is tall enough for a finger', `(${g.name}; lines ${Math.round(Math.min(...g.rows))} px tall or more)`);
  const y0 = await P.evaluate(() => window.scrollY);
  await P.evaluate(() => { document.getElementById('about-body').scrollTop = 240; }); await waitFrames(P, 2);
  g = await card(P);
  ok(g.scrolls && g.at >= 200 && (await P.evaluate(() => window.scrollY)) === y0, 'it scrolls within itself, and the page under it keeps still', `(the card at ${Math.round(g.at)} px)`);
  await P.evaluate(() => window.orbiflow.about.go('people')); await waitFrames(P, 2);
  const there = await card(P);
  await P.tap('#about-back'); await waitFrames(P, 2);
  g = await card(P);
  ok(there.place === 'people' && there.at === 0 && there.back && g.place === 'card' && g.id === '23i' && g.at >= 200, 'another place is read from its head; Back brings the card again, where it was being read', `(at ${Math.round(g.at)} px)`);
  await P.tap('#about .ab-people .ab-chip[data-go]'); await waitFrames(P, 2);
  g = await card(P);
  ok(g.place === 'person' && g.depth === 1 && g.back && g.events.length >= 1 && g.wide <= 0, 'a person tapped: their page');
  await pc.close();

  // ---- an address that names a place of the card
  const { ctx: ac, page: A } = await open({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=237&info=p-klein', true, true);
  await rest(A); await aboutRest(A);
  g = await card(A);
  ok(g.open && g.place === 'person' && g.id === 'klein' && g.depth === 1 && g.back && /&info=p-klein$/.test(g.address), 'an address can name where the card stands (info=p-klein: Felix Klein\'s page, over the card of 237)', `(${g.name}: ${g.events.length} places)`);
  await A.tap('#about-back'); await waitFrames(A, 2);
  g = await card(A);
  ok(g.place === 'card' && g.id === '237' && g.base && /&info=1$/.test(g.address), 'and Back from it is the card of the surface on the page');
  await ac.close();

  // ---- the toy: the card comes up over it likewise
  const { ctx: tc, page: T } = await open({ viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=237&toy=1&info=1', true, true);
  await rest(T); await aboutRest(T);
  g = await card(T);
  ok((await state(T)).toy && g.id === '237' && g.modal && g.sheet.y >= 12 && Math.abs(g.sheet.b - g.vh) < 1 && g.wide <= 0, 'in the toy the card comes up over the toy likewise', `(the sheet ${Math.round(g.sheet.h)} px tall of ${g.vh})`);
  await tc.close();
}, 8);
