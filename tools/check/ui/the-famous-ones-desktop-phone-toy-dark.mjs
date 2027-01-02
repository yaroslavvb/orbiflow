import { section, ok, waitFrames, open, state, rest, pick, inked } from '../harness.mjs';
import { famousStill, holdBook } from '../helpers/famous-still.mjs';

// ---- the famous ones (his ask, Thu 3 Dec 2026: a book at the field's end that opens the list of famous groups to
// browse; his ask of Fri 4 Dec 2026: "redo the catalog button to get rid of words. The "categories" should be
// larger (need 2 tier rather than 3 tier depth). Top level category should look like a bag/collection of icons. And
// the choice interface should be more futuristic/toy-like not the current flat list. And after after picking the
// category the list should just be just orbifold symbols, arranged in a pleasing manner. Both choices should be
// two-dimensional."; and his ask of that noon: "Get rid of all the previous orbifold symbols. Just have a text box,
// and then the only way to get orbifold is to type into the text box or to click the book icon at the end. And for
// the book icon, when it pops up, clicking on any of the icons with the orbifold symbol should just select that
// symbol. Then clicking on the icon in the center will open up the category with more choices ... If there are no
// more groups, then maybe have the symbol a little bit grayed out to indicate that there is nothing more to see ...
// inside each group, have a more visually appealing layout. Right now, just doing it in rows is kind of boring, so
// maybe look up more about the properties of those groups and then visually arrange them separately ... I want a
// better selector for the second stage of the orbifolds.") The sheet is two boards: the kinds, each a bag whose
// symbols are keys and whose sign opens it; then the groups of one bag, on trays sorted by what the groups are.
// This whole book opens at a hold on the key, or at its right button, since Sun 20 Dec 2026 (his note of 11:43: "the single
// press should just give me these three, three tabs"): a press opens the short book, whose trays have no sign.
const famousSheet = (pg) => pg.evaluate(() => {
  const d = document.getElementById('famous'), s = window.orbiflow.famous.state(), r = (el) => el.getBoundingClientRect();
  const box = d.open ? r(d.querySelector('.famous-sheet')) : null, body = document.getElementById('famous-body'), back = document.getElementById('famous-back'), head = d.querySelector('.famous-head');
  const things = [...d.querySelectorAll('.famous-bag, .famous-tile')], rects = things.map(r), br = r(body), a = document.activeElement;
  // (what is read in the sheet: every piece of text that has a place on the screen)
  const texts = [];
  if (d.open) { const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); if (t && n.parentElement.getClientRects().length) texts.push(t); } }
  const sigs = new Set(window.orbiflow.famous.tree().entries.map((e) => e.sig));
  // (the room a symbol has in its key, or in its place in a bag: the least of them, px; under 0 it would be cut)
  const roomOf = (el) => { const g = document.createRange(); g.selectNodeContents(el); const t = g.getBoundingClientRect(), o = r(el); return Math.min(o.width - t.width, o.height - t.height); };
  const marks = [...d.querySelectorAll('.famous-tile, .famous-mini')];
  const meet = (p, q) => p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5;
  let overlap = 0;
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (meet(rects[i], rects[j])) overlap++;
  const tops = [...new Set(rects.map((q) => Math.round(q.top)))].sort((x, y) => x - y), rowOf = (t) => rects.filter((q) => Math.round(q.top) === t);
  // (an open bag's trays: each one's keys inside it and under its sign, the sign a disc on the middle of the tray's
  // upper edge; no tray over another, none out of the board's room)
  const trays = [...d.querySelectorAll('.famous-tray')].map((x) => {
    const o = r(x), mk = x.querySelector('.famous-mark'), tiles = [...x.querySelectorAll('.famous-tile')].map(r);
    if (!mk) return { id: x.dataset.tray, sign: '', at: x.dataset.at, box: o, n: tiles.length, mark: 0, good: false };      // (the short book's: none of these checks reads one)
    const m = r(mk);
    return {
      id: x.dataset.tray, sign: x.dataset.sign, at: x.dataset.at, box: o, n: tiles.length, mark: Math.round(Math.min(m.width, m.height) * 10) / 10,
      good: tiles.length > 0 && tiles.every((q) => q.left >= o.left + 8 && q.right <= o.right - 8 && q.top >= m.bottom - 0.5 && q.bottom <= o.bottom - 8)
        && !!mk.querySelector('svg') && Math.abs((m.left + m.right) / 2 - (o.left + o.right) / 2) < 1 && Math.abs((m.top + m.bottom) / 2 - o.top) < 2.5
        && o.left >= br.left - 0.5 && o.right <= br.right + 0.5,
    };
  });
  let trayOver = 0;
  for (let i = 0; i < trays.length; i++) for (let j = i + 1; j < trays.length; j++) if (meet(trays[i].box, trays[j].box)) trayOver++;
  // (how far a row's middle is from the sheet's, the worst of the rows, px: a row of bags, or a row of trays)
  const spans = s.level === 1
    ? [...d.querySelectorAll('.famous-row')].map((row) => [...row.querySelectorAll('.famous-tray')].map(r))
    : tops.map((t) => rowOf(t));
  return {
    ...s, up: d.open, modal: d.open && d.matches(':modal'), W: Math.round(document.documentElement.getBoundingClientRect().width * 10) / 10, H: window.innerHeight,
    box: box ? [box.left, box.top, box.right, box.bottom].map((v) => Math.round(v * 10) / 10) : null,
    n: things.length, least: rects.length ? Math.round(Math.min(...rects.map((q) => Math.min(q.width, q.height))) * 10) / 10 : 0, most: rects.length ? Math.round(Math.max(...rects.map((q) => Math.max(q.width, q.height))) * 10) / 10 : 0,
    // (rows: how many bags, or keys, stand at each height; cut: how the trays are cut into rows, "trays/lines" for each)
    rows: tops.map((t) => rowOf(t).length), cut: s.rows.map((row) => row.trays.length + '/' + row.lines).join(' '),
    mid: spans.length && box ? Math.round(Math.max(...spans.map((row) => Math.abs((Math.min(...row.map((q) => q.left)) + Math.max(...row.map((q) => q.right))) / 2 - (box.left + box.right) / 2))) * 10) / 10 : 0,
    inside: rects.every((q) => q.left >= br.left - 0.5 && q.right <= br.right + 0.5), overlap,
    trayOk: trays.every((t) => t.good) && trayOver === 0, trayAt: trays.map((t) => t.at).join(), trayMark: trays.length ? Math.min(...trays.map((t) => t.mark)) : 0,
    fits: body.scrollHeight <= body.clientHeight + 1, more: body.scrollHeight - body.clientHeight, at: body.scrollTop,
    wide: Math.max(body.scrollWidth - body.clientWidth, document.documentElement.scrollWidth - window.innerWidth),
    backUp: !back.hidden,
    // (the sheet's head. headSigns: the pictures in sight in it beside the two keys' own; there is none since his notes of
    // Fri 4 Dec 2026, till when an open bag's sign stood in its middle. back: the key back. What is drawn of it is its
    // face, a disc in the head's middle since his note of Sun 6 Dec 2026, 12:14 (till then at its left end); its
    // place to press is the head between the two arrows. So: the face's size, whether it is filled, the chevron's
    // colour, whether it stands on the face and points up, how far the face is from the head's middle (mid), how
    // far the place to press is from the arrow at the right (reach) and from the one at the left (reach0), how near
    // the nearest tray or tray's sign comes to the face, and what else stands in the head)
    headSigns: [...head.querySelectorAll('svg, [data-sign]')].filter((el) => el.getClientRects().length && !el.closest('#famous-back, #famous-steps, #famous-down')).length,
    back: back.hidden ? null : (() => {
      const q = r(back), hd = r(head), face = getComputedStyle(back, '::before'), near = [...d.querySelectorAll('.famous-tray, .famous-mark')].map(r), x = r(document.getElementById('famous-next')), x0 = r(document.getElementById('famous-prev'));
      const fw = parseFloat(face.width), k = { left: q.left + parseFloat(face.left), top: q.top + parseFloat(face.top) }; k.right = k.left + fw; k.bottom = k.top + parseFloat(face.height);
      const gap = (t) => Math.max(t.left - k.right, k.left - t.right, t.top - k.bottom, k.top - t.bottom);
      const between = [...head.children].filter((el) => el !== back && el.id !== 'famous-steps' && el.getClientRects().length), chev = r(back.querySelector('svg'));
      return { size: Math.min(q.width, q.height), left: Math.round((k.left - hd.left) * 10) / 10, mid: Math.round(Math.abs((k.left + k.right) / 2 - (hd.left + hd.right) / 2) * 10) / 10, reach0: Math.round(q.left - x0.right), up: (() => { const c = back.querySelector('svg path').getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number); return c[1] > c[3]; })(), name: back.getAttribute('aria-label') || '', face: Math.round(fw), filled: /gradient/.test(face.backgroundImage), ink: getComputedStyle(back).color, onFace: chev.left >= k.left && chev.right <= k.right && chev.top >= k.top && chev.bottom <= k.bottom, reach: Math.round(x.left - q.right), clear: near.length ? Math.round(Math.min(...near.map(gap)) * 10) / 10 : null, between: between.map((el) => el.id || el.className).join(' ') };
    })(),
    // (the focus: a symbol or a key by its group's id, a bag's sign as "sign:" and its kind)
    focus: a && d.contains(a) ? (a.dataset.open ? 'sign:' + a.dataset.open : a.dataset.id || a.id || '?') : (a && a.id) || '', ring: !!a && d.contains(a) && a.matches(':focus-visible'),
    texts, words: texts.filter((t) => !sigs.has(t)), tips: d.querySelectorAll('[title]').length,
    tight: marks.length ? Math.round(Math.min(...marks.map(roomOf)) * 10) / 10 : 0,
    scrollY: window.scrollY,
  };
});
section('the famous ones: desktop, phone, toy, dark', async () => {
  const waitFamousClosed = async (pg) => {
    await pg.waitForFunction(() => !window.orbiflow.famous.state().open && !document.getElementById('famous').open);
    await waitFrames(pg, 2);
  };
  const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const openBy = async (pg, how = 'click') => {
    if (how === 'tap') await pg.evaluate(() => window.orbiflow.famous.open());
    else await pg.click('#famous-key', { button: 'right' });
    await pg.waitForFunction(() => window.orbiflow.famous.state().open);
    await famousStill(pg);
  };
  /** Into a bag, by the sign in its middle. */
  const toBag = async (pg, cat, how = 'click') => { await pg[how](`.famous-sign[data-open="${cat}"]`); await pg.waitForFunction((c) => window.orbiflow.famous.state().cat === c, cat); await famousStill(pg); };
  const toBags = async (pg, how = 'click') => { await pg[how]('#famous-back'); await pg.waitForFunction(() => window.orbiflow.famous.state().level === 0); await famousStill(pg); };
  /** The sheet, up at a bag's trays (a kind's id) or at the bags (null), by the page's own interface. */
  const sheetAt = async (pg, cat) => { await pg.evaluate((c) => { window.orbiflow.famous.go(c); window.orbiflow.famous.open(); }, cat); await pg.waitForFunction(() => window.orbiflow.famous.state().open); await famousStill(pg); };
  /** What the page's list has of a kind: { id, sig } each. */
  const ofKind = (pg, cat) => pg.evaluate((c) => window.orbiflow.famous.tree().entries.filter((e) => e.cat === c).map((e) => ({ id: e.id, sig: e.sig })), cat);
  const focusOf = (pg) => pg.evaluate(() => { const x = document.activeElement; return x ? (x.dataset.open ? 'sign:' + x.dataset.open : x.dataset.id || x.id || '') : ''; });
  const bagsOf = (pg) => pg.evaluate(() => [...document.querySelectorAll('.famous-bag')].map((b) => {
    const r = (el) => el.getBoundingClientRect(), o = r(b), sg = b.querySelector('.famous-sign'), q = r(sg), minis = [...b.querySelectorAll('.famous-mini')], cs = getComputedStyle(b), ss = getComputedStyle(sg), boxes = [q, ...minis.map(r)];
    let over = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const p = boxes[i], t = boxes[j]; if (p.left < t.right - 0.5 && t.left < p.right - 0.5 && p.top < t.bottom - 0.5 && t.top < p.bottom - 0.5) over++; }
    const on = cs.backgroundImage; let off = on;
    if (b.dataset.here === '1') { b.removeAttribute('data-here'); off = getComputedStyle(b).backgroundImage; b.dataset.here = '1'; }
    const rgb = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(ss.backgroundColor) || [0, 0, 0, 0];
    return {
      cat: b.dataset.cat, w: o.width, h: o.height, signMid: Math.hypot((q.left + q.right) / 2 - (o.left + o.right) / 2, (q.top + q.bottom) / 2 - (o.top + o.bottom) / 2), signSize: Math.min(q.width, q.height), svg: !!sg.querySelector('svg'), n: minis.length, over,
      inside: boxes.every((p) => p.left >= o.left && p.right <= o.right && p.top >= o.top && p.bottom <= o.bottom), opacity: cs.opacity, transform: cs.transform, label: b.getAttribute('aria-label') || '', role: b.getAttribute('role'), tag: b.tagName,
      // (its symbols: each a button of its own with its group's name; the least of them, px)
      named: minis.every((m) => m.tagName === 'BUTTON' && (m.getAttribute('aria-label') || '').startsWith(m.textContent + ', ')), miniW: minis.length ? Math.min(...minis.map((m) => r(m).width)) : 0, miniH: minis.length ? Math.min(...minis.map((m) => r(m).height)) : 0,
      // (its sign: a button; where the bag shows all it has, one that cannot be pressed, gray and flat)
      sign: { tag: sg.tagName, off: sg.disabled, more: sg.dataset.more, label: sg.getAttribute('aria-label') || '', flat: ss.backgroundImage === 'none' && ss.boxShadow === 'none', gray: Math.max(rgb[1], rgb[2], rgb[3]) - Math.min(rgb[1], rgb[2], rgb[3]), cursor: ss.cursor },
      stronger: on !== off, outline: cs.outlineStyle,
    };
  }));
  const keysOf = (pg) => pg.evaluate(() => [...document.querySelectorAll('.famous-tile')].map((b) => { const o = b.getBoundingClientRect(), cs = getComputedStyle(b); return { id: b.dataset.id, tag: b.tagName, w: o.width, h: o.height, x: Math.round(o.left), y: Math.round(o.top), label: b.getAttribute('aria-label') || '', opacity: cs.opacity, transform: cs.transform, bg: cs.backgroundImage, color: cs.color, font: Math.round(parseFloat(cs.fontSize) * 10) / 10 }; }));
  const lumOf = (c) => { const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(c); return m ? (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 : -1; };
  /** The header's field: what it says, whether it is lit, what the line under it says. */
  const fieldOf = (pg) => pg.evaluate(() => { const f = document.getElementById('custom-in'), p = document.getElementById('custom-pop'); return { value: f.value, on: f.dataset.on, pop: p.hidden ? '' : p.textContent, focus: document.activeElement === f, sel: [f.selectionStart, f.selectionEnd] }; });
  // (the page is dark whatever the device asks for since Fri 11 Dec 2026, his words of 14:26 that day, "it's showing us a
  //  white background, which is wrong", and his notes of Fri 4 Dec, 20:13, "I've been going on dark", and Mon 7 Dec, 21:16.
  //  This section was written on the light page that a light device had. A hue is filled dark there, with light on it, and
  //  light on the dark page, with dark on it; the light page, theme=light in the address, is held at the section's end)
  const { ctx: fc, page: F } = await open({ viewport: { width: 1280, height: 860 } }, '', true, true);
  await rest(F);
  const key = await F.evaluate(() => {
    const k = document.getElementById('famous-key'), f = document.getElementById('custom-in'), kb = k.getBoundingClientRect(), fb = f.getBoundingClientRect();
    return {
      none: !document.getElementById('inf-key') && !document.querySelector('.inf-key'), only: [...f.parentElement.querySelectorAll('button')].map((b) => b.id).join() === 'sig-cost,famous-key' && f.parentElement.lastElementChild === k,
      inField: kb.left > fb.left && kb.right <= fb.right + 1 && kb.top >= fb.top - 1 && kb.bottom <= fb.bottom + 1, end: fb.right - kb.right,
      pop: k.getAttribute('aria-haspopup'), label: k.getAttribute('aria-label') || '', svg: !!k.querySelector('svg'), text: k.textContent.trim(), shut: !document.getElementById('famous').open && !window.orbiflow.famous.state().open,
    };
  });
  ok(key.none && key.only && key.inField && key.end >= 0 && key.end <= 6 && key.pop === 'dialog' && key.svg && key.text === '' && /famous/i.test(key.label) && key.shut, 'the field has no ∞ key any more: beside the price the one control in it, at its end, is a book, and no sheet is up yet', `(the book ends ${Math.round(key.end)} px from the field's end)`);
  {
    // (his ask of the noon of Fri 4 Dec 2026: "Get rid of all the previous orbifold symbols. Just have a text box")
    const head = await F.evaluate(() => { const seg = document.querySelector('.ctrl-bar .seg'), f = document.getElementById('custom-in'); return { chips: document.querySelectorAll('.chip').length, presets: document.querySelectorAll('[data-sig]').length, kids: [...seg.children].filter((el) => el.getClientRects().length).map((el) => el.className).join(), lit: getComputedStyle(f).boxShadow !== 'none', hint: f.placeholder }; });
    const f0 = await fieldOf(F);
    ok(head.chips === 0 && head.presets === 0 && head.kids === 'custom-field,bar-keys,btn-icon bar-key' && f0.value === '∗642' && f0.on === '1' && head.lit && f0.pop === '' && !/type one/.test(head.hint), 'the row of preset surfaces is gone: under the title stands the field, with the book at its end, and it says the surface that is up, ∗642, lit; after it in that row, the keys of the pattern and the key for the whole screen (his note of Sat 5 Dec 2026, 10:52), and nothing else', `(in the row: ${head.kids}; the field "${f0.value}")`);
    await F.click('#custom-in', { clickCount: 3 }); await waitFrames(F, 2);
    const f1 = await fieldOf(F);
    await F.keyboard.type('237'); await rest(F);
    const f2 = await fieldOf(F), s2 = await state(F);
    ok(f1.focus && f1.sel.join() === '0,4' && f2.value === '237' && s2.sig === '237' && f2.on === '1' && (await inked(F, 'c2')) > 12, 'three clicks in the field select its whole text, as in any field, and what is typed next takes its place: 237 typed over ∗642 is on the page', `(selected ${f1.sel.join('–')}; then "${f2.value}")`);
    await F.keyboard.type('q'); await waitFrames(F, 2);
    const f3 = await fieldOf(F), s3 = await state(F);
    await F.keyboard.press('Backspace'); await rest(F);
    const f4 = await fieldOf(F);
    ok(f3.value === '237q' && f3.on === '0' && f3.pop.length > 3 && s3.sig === '237' && f4.value === '237' && f4.on === '1' && f4.pop === '', 'text that is no surface leaves the page as it is: the field is no longer lit, and the line under it says why; put right, it is lit again', `("${f3.pop.slice(0, 60)}")`);
    await F.keyboard.press('Enter'); await waitFrames(F, 2);
    const f5 = await fieldOf(F);
    await F.fill('#custom-in', ''); await waitFrames(F, 2);
    const f6 = await fieldOf(F), s6 = await state(F);
    await F.evaluate(() => document.getElementById('custom-in').blur()); await waitFrames(F, 2);
    const f7 = await fieldOf(F);
    ok(!f5.focus && f5.value === '237' && f6.value === '' && s6.sig === '237' && f7.value === '237' && f7.on === '1' && !f7.focus, 'Enter leaves the field (and puts a phone\'s keyboard away); a field left empty says the surface that is up again', `(emptied: "${f6.value}"; left: "${f7.value}")`);
    await pick(F, '3333'); await rest(F);
  }
  const hist0 = await F.evaluate(() => [history.length, location.hash]);
  await F.click('#famous-key', { button: 'right' }); await F.waitForFunction(() => window.orbiflow.famous.state().open);
  const moving = await F.evaluate(() => document.getElementById('famous').getAnimations({ subtree: true }).length);
  await famousStill(F);
  let s = await famousSheet(F), bags = await bagsOf(F);
  ok(s.up && s.modal && s.level === 0 && s.bags.length === 8 && s.n === 8 && !s.bags.some((b) => b.cat === 'bad-orbifolds') && !s.backUp && s.headSigns === 0 && moving > 0, 'the book opens a sheet over the page: eight bags, one for each kind the sheet has (the bad orbifolds have none), which pop into their places', `(${s.bags.map((b) => b.cat).join(' ')}; ${moving} things moving as it opened)`);
  ok(s.words.length === 0 && s.tips === 0 && s.texts.length === 63 && bags.every((b) => /: \d+ groups?$/.test(b.label) && b.role === 'group' && b.tag === 'DIV' && b.named), 'there is no word in it: all that is written there is 63 symbols of the list, a few in each bag, and nothing has a tooltip; a bag\'s name and count, and each symbol\'s group, are said to a screen reader only', s.words.length ? `(words: ${s.words.slice(0, 6).join(' | ')})` : `("${bags[0].label}", "${bags[1].label}", "${bags[bags.length - 1].label}")`);
  ok(s.box[0] >= 0 && s.box[1] >= 0 && s.box[2] <= s.W && s.box[3] <= s.H && s.box[2] - s.box[0] <= 700 && Math.abs((s.box[0] + s.box[2]) / 2 - s.W / 2) < 1 && s.box[1] > 40 && s.wide <= 0 && s.cols === 4 && s.rows.join() === '4,4' && s.fits && s.overlap === 0 && s.inside && s.mid <= 1, 'on a desk it is a card in the middle of the window: the bags in two rows of four, each row in the middle, all in sight with nothing to scroll', `(${s.box.join(', ')} of ${s.W} by ${s.H})`);
  ok(new Set(s.bags.map((b) => b.sign)).size === 8 && bags.every((b) => b.svg && b.signMid < 1.5 && b.signSize >= 30 && b.over === 0 && b.inside && b.opacity === '1' && b.transform === 'none') && s.bags.map((b) => b.peek.length).join() === '8,8,7,8,8,8,8,8' && bags.map((b) => b.n).join() === '8,8,7,8,8,8,8,8' && s.tight >= 0, 'each bag is a tray: a sign of its own in the middle, and round it up to eight of its groups\' symbols, none over another and none cut', `(signs: ${s.bags.map((b) => b.sign).join(' ')}; the tightest symbol has ${s.tight} px to spare)`);
  {
    const opens = bags.filter((b) => !b.sign.off), shut = bags.filter((b) => b.sign.off);
    ok(bags.every((b) => b.sign.tag === 'BUTTON' && b.sign.label.length > 8) && opens.map((b) => b.cat).join() === 'spherical,rosettes,friezes,wallpapers,hyperbolic-triangles,modular-cusped,funnels-schottky,surfaces-moduli' && opens.every((b) => !b.sign.flat && b.sign.cursor === 'pointer' && /all \d+ groups$/.test(b.sign.label))
      && shut.length === 0 && s.bags.map((b) => (b.more ? 1 : 0)).join('') === '11011111',
    'the sign in a bag\'s middle is the button that opens it, in all eight bags: also in the one that shows all it has, the friezes\' seven, since his note of Sun 6 Dec 2026, 06:56 ("when in frieze groups, I wanna go right to get the wallpaper groups or left to go to rosette groups")', `(${opens.length} open)`);
  }
  ok(s.bags.filter((b) => b.here).map((b) => b.cat).join() === 'surfaces-moduli' && s.focus === '3333' && !s.ring && bags.find((b) => b.cat === 'surfaces-moduli').stronger && bags.every((b) => b.outline === 'none')
    && (await F.evaluate(() => { const m = [...document.querySelectorAll('.famous-mini[aria-current="true"]')]; return m.length === 1 && m[0].textContent === '3333' && m[0].closest('.famous-bag').dataset.cat === 'surfaces-moduli'; })),
  'the group on the page, 3333, is said by colour: the bag that holds it is the stronger one, and its symbol there is filled; that symbol has the focus, with no ring round it for a pointer');
  // (the wallpapers' bag: ○ stands where ∗632 stood. His note of Sat 5 Dec 2026, 09:41: "in the catalog, top-level
  // selector, O or Wonder should be one of the eight groups that I can choose from ... the star six three two, replace
  // that with O". ∗632 is in the open bag as before: test/famous.test.js.)
  const wp = await F.evaluate(() => [...document.querySelectorAll('.famous-bag[data-cat="wallpapers"] .famous-mini')].map((b) => ({ id: b.dataset.id, text: b.textContent.trim(), seen: b.getClientRects().length > 0 })));
  ok(wp.length === 8 && wp.every((b) => b.seen) && wp.some((b) => b.id === 'wp-o' && b.text === '○') && !wp.some((b) => b.id === 'wp-star-632'), 'the wallpapers\' bag has ○ among its eight, in the place of ∗632', `(${wp.map((b) => b.text).join(' ')})`);
  await F.click('.famous-mini[data-id="wp-o"]'); await rest(F);
  // (the page opens in Jets since 0f8a3fc2; with fast catalog close/load, torus ○ needs a few frames for its first plume)
  await waitFrames(F, 4);
  s = await famousSheet(F);
  let fst = await state(F);
  {
    const field = await F.inputValue('#custom-in'), ink = await inked(F, 'c2');
    ok(!s.up && !s.open && fst.sig === 'o' && fst.kind === 'E' && field === '○' && ink > 12 && s.focus === 'famous-key', 'a tap on a symbol in a bag selects that group at once: ○ is on the page, painted, its symbol in the field, the sheet shut and the book with the focus again', `(${fst.sig}, ${fst.kind}; the field "${field}"; ${ink} colours; the sheet ${s.up ? 'up' : 'down'}${s.open ? ', a bag open' : ''}; the focus on ${s.focus})`);
  }
  await openBy(F);
  s = await famousSheet(F);
  ok(s.up && s.level === 0 && s.focus === 'wp-o' && s.bags.filter((b) => b.here).map((b) => b.cat).join() === 'wallpapers', 'opened again, the sheet shows the bags, and the symbol of the group now on the page is the filled one, with the focus');
  await F.click('.famous-sign[data-open="friezes"]'); await waitFrames(F, 2);
  const gray = await famousSheet(F);
  await F.evaluate(() => window.orbiflow.famous.go('no-such-kind')); await waitFrames(F, 2);
  const gray2 = await famousSheet(F);
  await toBag(F, 'modular-cusped');
  s = await famousSheet(F);
  let keys = await keysOf(F);
  // (how many a kind has is the list's to say, and how many trays they take: eighteen on four until Wed 16 Dec 2026, when o∞∞∞ came in at his note of Mon 14 Dec, 09:13, "Costa's minimal surface ... included in the orbifold list", and the handles took a tray of their own)
  const cusped = await ofKind(F, 'modular-cusped'), sorted = (a) => a.slice().sort().join();
  ok(gray.level === 1 && gray.cat === 'friezes' && gray.keys.length === 7 && gray.up && gray2.level === 0 && s.level === 1 && s.cat === 'modular-cusped' && cusped.length >= 19 && sorted(s.keys.map((k) => k.id)) === sorted(cusped.map((e) => e.id)) && s.n === cusped.length && s.backUp
    && s.trays.length >= 5 && s.trays.every((t) => t.n > 0 && t.sign && t.sign !== 'dots') && new Set(s.trays.map((t) => t.sign)).size === s.trays.length && s.cut.split(' ').reduce((a, row) => a + parseInt(row, 10), 0) === s.trays.length && s.focus === 'star-23i', 'the friezes\' sign opens their seven; a kind the list does not have opens nothing; the sign of a bag with more opens it: all the groups the list has of that kind, each a key, once, on trays each of which stands under a sign of its own', `(${s.trays.map((t) => t.id + ' ' + t.n).join(', ')}; rows of trays/lines: ${s.cut})`);
  // (his notes of Fri 4 Dec 2026. 14:08: "there's an icon at the top signifying the class. clicking on the icon should
  // take me back to the higher level of the catalog." About 14:30: "there's an icon of the group category at the top, but
  // the icon is sort of crowding the rest of the group. Maybe get rid of the icon and just have something that indicates
  // that clicking there takes you back." The bag's sign is gone from the head; the arrow back is a key that is plain to
  // see; and a press anywhere on the head but on the cross leads back)
  ok(s.headSigns === 0 && s.back && s.back.size >= 44 && s.back.face === 38 && s.back.filled && s.back.onFace && s.back.up && /^Up/.test(s.back.name) && lumOf(s.back.ink) < 0.2 && s.back.mid <= 1 && s.back.between === '' && s.back.clear >= 24, 'the head of an open bag carries no sign of the bag: in its middle a round key Up, filled light in the bag\'s hue with a dark chevron that points up (his note of Sun 6 Dec 2026, 12:14: "a left and right button and up in the middle"), and the kinds\' down arrow is not shown there; no tray and no tray\'s sign comes near the key', s.back ? `(the key drawn ${s.back.face} px, ${s.back.mid} px off the head's middle, named "${s.back.name}"; the nearest tray or tray's sign ${s.back.clear} px from it; beside it in the head: ${s.back.between || 'nothing but the two arrows'})` : '(no key Up)');
  {
    const press = async (where) => {
      const q = await F.evaluate(() => { const o = document.getElementById('famous-back').getBoundingClientRect(); return [o.left, o.top, o.width, o.height]; });
      await F.mouse.click(where === 'side' ? q[0] + 22 : q[0] + q[2] / 2, q[1] + q[3] / 2);
      const went = await F.waitForFunction(() => window.orbiflow.famous.state().level === 0, null, { timeout: 3000 }).then(() => true, () => false);
      await famousStill(F);
      const f = (await famousSheet(F)).focus;
      await toBag(F, 'modular-cusped');
      return went && f === 'sign:modular-cusped';
    };
    const byKey = await press('key'), bySide = await press('side'), again = await famousSheet(F);
    ok(s.back && s.back.reach === 0 && s.back.reach0 === 0 && byKey && bySide && again.level === 1 && again.cat === 'modular-cusped', 'a press on the key leads up to the bags, and so does a press beside it: the whole head between the two arrows is the key\'s place to press', `(the key: ${byKey}; beside it: ${bySide}; its place ends ${s.back ? s.back.reach0 : '?'} px from the left arrow and ${s.back ? s.back.reach : '?'} px from the right one)`);
  }
  ok(s.words.length === 0 && s.tips === 0 && sorted(s.texts) === sorted(cusped.map((e) => e.sig)) && s.texts.join(' ') === s.keys.map((k) => k.text).join(' ') && keys.every((k, i) => k.tag === 'BUTTON' && k.label.startsWith(s.keys[i].text + ', ') && k.label.length > s.keys[i].text.length + 6), 'what is written there is those groups\' orbifold symbols and nothing else; each key has its group\'s name for a screen reader', s.words.length ? `(words: ${s.words.slice(0, 6).join(' | ')})` : `(${s.texts.join(' ')}; "${keys[0].label}")`);
  ok(s.fits && s.wide <= 0 && s.overlap === 0 && s.inside && s.mid <= 1 && s.least === s.most && s.least >= 44 && s.least <= 68 && s.least === s.key && s.tight >= 0 && s.trayOk && s.trayMark >= 36 && keys.every((k) => k.opacity === '1' && k.transform === 'none') && new Set(keys.map((k) => k.font)).size >= 3, 'the keys are squares of one size, each inside its tray and under the tray\'s sign, a disc on the middle of its upper edge; no tray lies over another, each row of trays is in the middle of the sheet, all in sight; a longer symbol has smaller letters, and none is cut', `(keys of ${s.least} px; signs of ${s.trayMark} px; the tightest symbol has ${s.tight} px to spare; letters of ${[...new Set(keys.map((k) => k.font))].sort((x, y) => y - x).join(', ')} px)`);
  {
    // (the rule of a tray, as it stands on the screen: mirrors in the upper line, and ∗S straight over S)
    const by = new Map(keys.map((k, i) => [s.keys[i].text, { ...k, ...s.keys[i] }]));
    const upper = s.keys.filter((k) => k.line === 1), lower = s.keys.filter((k) => k.line === 2);
    const over = (a, b) => by.get(a).tray === by.get(b).tray && Math.abs(by.get(a).x - by.get(b).x) < 1 && by.get(a).y < by.get(b).y - 20;
    ok(upper.length >= 5 && lower.length >= 14 && upper.length + lower.length === s.keys.length && upper.every((k) => /∗/.test(k.text)) && lower.every((k) => !/∗/.test(k.text)) && over('∗23∞', '23∞') && over('∗∞∞∞', '∞∞∞') && over('22∗∞', '222∞') && over('o∗∞', 'o∞')
      && ['23∞', '24∞', '25∞', '26∞'].every((t, i, all) => i === 0 || (by.get(all[i - 1]).y === by.get(t).y && by.get(all[i - 1]).x < by.get(t).x)),
    'a tray sorts its groups: those with a mirror in its upper line, those without in its lower one, a group straight over its own rotations (∗23∞ over 23∞, ∗∞∞∞ over ∞∞∞); and the Hecke groups 23∞, 24∞, 25∞, 26∞ stand in one line, in order', `(upper: ${upper.map((k) => k.text).join(' ')}; lower: ${lower.map((k) => k.text).join(' ')})`);
  }
  await F.click('.famous-tile[data-id="star-23i"]'); await rest(F);
  s = await famousSheet(F);
  ok(!s.up && !s.open && (await state(F)).sig === '*23∞' && (await inked(F, 'c2')) > 12, 'a tap on the key ∗23∞ opens it on the page, painted, and shuts the sheet');
  await openBy(F);
  s = await famousSheet(F); keys = await keysOf(F);
  {
    const cur = keys.find((k) => k.id === 'star-23i'), other = keys.find((k) => k.id === '23i');
    ok(s.up && s.level === 1 && s.cat === 'modular-cusped' && s.keys.filter((k) => k.here).map((k) => k.id).join() === 'star-23i' && s.focus === 'star-23i' && !s.ring && cur.bg !== other.bg && lumOf(cur.color) < 0.2 && lumOf(other.color) > 0.7, 'opened again, the sheet stands where it was left, and the group now on the page is said by colour: its key is filled light, with dark letters, where the others have light letters, and no ring is drawn round it', `(its letters ${cur.color}, the others' ${other.color})`);
    await F.keyboard.press('ArrowDown');
    const s2 = await famousSheet(F);
    ok(s2.focus === '23i' && s2.ring && s2.level === 1 && s2.cat === 'modular-cusped', 'an arrow key down goes on to the key under it, and for the keyboard the key that has the focus shows it', `(on ${s2.focus})`);
  }
  await F.click('.famous-tile[data-id="23i"]'); await rest(F);
  fst = await state(F);
  s = await famousSheet(F);
  ok(!s.up && !s.open && fst.sig === '23∞' && (await F.inputValue('#custom-in')) === '23∞' && (await F.getAttribute('#custom-in', 'data-on')) === '1' && (await inked(F, 'c2')) > 12 && s.focus === 'famous-key', 'a tap on 23∞ puts it on the page and shuts the sheet: the field says 23∞, lit, and the book has the focus again');
  await openBy(F);
  await toBags(F);
  s = await famousSheet(F);
  ok(s.level === 0 && !s.backUp && s.headSigns === 0 && s.focus === 'sign:modular-cusped' && s.bags.filter((b) => b.here).map((b) => b.cat).join() === 'modular-cusped' && (await F.evaluate(() => { const m = [...document.querySelectorAll('.famous-mini[aria-current="true"]')]; return m.length === 1 && m[0].textContent === '23∞'; })), 'the key at the head leads back to the bags, and is gone there: the focus is on the sign of the bag it came out of, which is now the bag that holds the group on the page');
  {
    const walk = [];
    for (const k of ['Home', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'End', 'ArrowUp', 'ArrowDown']) { await F.keyboard.press(k); walk.push(await focusOf(F)); }
    ok(walk.join() === 'star-532,532,sign:spherical,222,star-222,432,xxx,3333,xxx', 'the keys go in two directions over the bags\' symbols and signs, by where they stand: left and right along a line, up and down between the lines, Home and End to the first and the last (a gray sign is passed over)', `(${walk.join(' → ')})`);
    await F.keyboard.press('Home'); await F.keyboard.press('ArrowRight'); await F.keyboard.press('ArrowDown');
    const onSign = await focusOf(F);
    await F.keyboard.press('Enter'); await F.waitForFunction(() => window.orbiflow.famous.state().level === 1); await famousStill(F);
    s = await famousSheet(F);
    const walk2 = [await focusOf(F)];
    for (const k of ['ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'End', 'ArrowUp', 'Home']) { await F.keyboard.press(k); walk2.push(await focusOf(F)); }
    ok(onSign === 'sign:spherical' && s.level === 1 && s.cat === 'spherical' && s.cut === '4/2 3/2' && walk2.join() === 'star-532,532,star-532,532,2-star-2,2x,33,star-33,star-532' && (await famousSheet(F)).level === 1, 'Enter on a sign opens its bag, and over the trays the arrows up and down go by where the keys stand: a line down or up to the nearest key (of two as near, the left one); End and Home (left and right are the head\'s two arrows there: the section of his notes of Sun 6 Dec)', `(${walk2.join(' → ')})`);
    await F.keyboard.press('Backspace'); await F.waitForFunction(() => window.orbiflow.famous.state().level === 0); await famousStill(F);
    s = await famousSheet(F);
    const stepOut = [s.level, s.focus];
    await F.keyboard.press('ArrowRight'); await F.keyboard.press('Space'); await waitFamousClosed(F); await rest(F);
    s = await famousSheet(F); fst = await state(F);
    ok(stepOut.join() === '0,sign:spherical' && !s.up && fst.sig === '2*2' && fst.kind === 'S' && (await inked(F, 'c2')) > 4 && s.focus === 'famous-key', 'Backspace is a step out, to the bags; and a symbol is pressed with the space bar as with a finger: 2∗2, the one after the sign, is on the page, and the sheet is shut', `(${fst.sig})`);
  }
  await openBy(F);
  await F.keyboard.press('Escape'); await waitFamousClosed(F);
  s = await famousSheet(F);
  ok(!s.up && !s.open && s.focus === 'famous-key' && (await state(F)).sig === '2*2', 'Escape shuts the sheet, and the page is as it was');
  await openBy(F);
  s = await famousSheet(F);
  await F.mouse.click(Math.max(8, s.box[0] - 60), s.box[1] + 30); await waitFamousClosed(F);
  const beside = await famousSheet(F);
  await openBy(F);
  const cross = await F.evaluate(() => !!document.getElementById('famous-close') || !!document.querySelector('#famous .famous-shut'));
  await F.keyboard.press('Escape'); await waitFamousClosed(F);
  s = await famousSheet(F);
  ok(!beside.up && !s.up && !cross && (await state(F)).sig === '2*2', 'a tap beside the card shuts it, and so does Escape; there is no cross at its head (his note of Sun 6 Dec 2026, 07:00: "get rid of the close button ... clicking outside of the card closes the card")');
  await sheetAt(F, 'hyperbolic-triangles');
  s = await famousSheet(F);
  const tri = [s.keys.length, s.trays.map((t) => t.sign).join(' '), s.cut, s.trayAt, s.fits && s.trayOk && s.overlap === 0 && s.mid <= 1];
  await F.click('.famous-tile[data-id="237"]'); await rest(F);
  fst = await state(F);
  const f237 = [fst.sig, await F.inputValue('#custom-in'), fst.main];
  await sheetAt(F, 'funnels-schottky');
  await F.click('.famous-tile[data-id="ffi"]'); await rest(F);
  fst = await state(F);
  ok(tri.join('|') === '24|gon6x gon7 gon8 gon30 gon5x gon43|3/2 3/2|top,top,top,bottom,top,top|true' && f237.join() === '237,237,pattern' && fst.sig === '∞ff' && (await F.inputValue('#custom-in')) === 'ff∞' && /^k=iff&/.test(fst.address) && (await inked(F, 'c2')) > 12, 'the triangle groups\' twenty-four keys (Bulatov\'s triangle groups among them) stand on six trays, a polygon of their tiling over each; a tray of one line beside a taller one keeps its own height, level with the upper line where its groups have mirrors and with the lower where they have none. A key there writes its symbol into the field: 237; and ff∞, which the page writes ∞ff, stands in the field as the list has it', `(${tri.slice(1, 4).join(' | ')}; ${fst.address.slice(0, 30)})`);
  await F.evaluate(() => window.orbiflow.famous.open()); await F.waitForFunction(() => window.orbiflow.famous.state().open); await famousStill(F);
  s = await famousSheet(F); keys = await keysOf(F);
  {
    const cur = keys.find((k) => k.id === 'ffi');
    ok(s.keys.find((k) => k.id === 'ffi').here && s.keys.filter((k) => k.here).length === 1 && s.focus === 'ffi' && s.keys.find((k) => k.id === 'ff').live === true && s.cat === 'funnels-schottky' && lumOf(cur.color) < 0.2 && s.back && s.back.filled && lumOf(s.back.ink) < 0.2, 'and its key is the filled one all the same (ff, a cylinder, has a key on the tray beside it); this bag is a yellow, which is filled bright, with dark letters, and so is the key back at its head, with a dark chevron', `(its letters ${cur.color}; the chevron ${s.back ? s.back.ink : '?'})`);
  }
  await F.keyboard.press('Escape'); await waitFamousClosed(F);
  const hist1 = await F.evaluate(() => [history.length, location.hash]);
  ok(hist1[0] === hist0[0] && !/famous/.test(hist1[1]), 'the sheet is not in the address and adds nothing to the history: Back in the browser still leaves the page', `(history ${hist0[0]} before, ${hist1[0]} after)`);
  {
    // (the window made narrow under the open sheet, and wide again: the boards are measured and laid again)
    await sheetAt(F, 'hyperbolic-triangles');
    await F.focus('.famous-tile[data-id="245"]');
    s = await famousSheet(F);
    const wide0 = [s.cut, s.key, s.focus];
    await F.setViewportSize({ width: 500, height: 860 }); await waitFrames(F, 3); await famousStill(F);
    s = await famousSheet(F);
    const narrow = [s.cut, s.key, s.focus, s.fits, s.wide <= 0, s.box[0] === 0 && s.box[2] === s.W, Math.abs(s.box[3] - s.H) <= 0.5, s.overlap === 0 && s.inside && s.tight >= 0 && s.trayOk];
    await toBags(F);
    s = await famousSheet(F);
    const narrowBags = [s.cols, s.rows.join(), s.fits, s.focus];
    await F.setViewportSize({ width: 1280, height: 860 }); await waitFrames(F, 3); await famousStill(F);
    s = await famousSheet(F);
    ok(wide0.join('|') === '3/2 3/2|61|245' && narrow.join('|') === '2/2 2/2 2/2|68|245|true|true|true|true|true' && narrowBags.join('|') === '2|2,2,2,2|true|sign:hyperbolic-triangles' && s.cols === 4 && s.rows.join() === '4,4' && s.fits && s.overlap === 0, 'the window made narrow under the open sheet: the trays are cut into rows again (three rows there, of larger keys), the key that had the focus keeps it, and the sheet stands on the window\'s foot; the bags are two a row there, and four a row when the window is wide again', `(${wide0.join(' | ')} → ${narrow.join(' | ')}; the bags ${narrowBags.slice(0, 2).join(' | ')} → ${s.cols} | ${s.rows.join()})`);
    await F.keyboard.press('Escape'); await waitFamousClosed(F);
  }
  await pick(F, '3333'); await rest(F);
  await F.evaluate(() => window.orbiflow.setDecompose(true)); await F.waitForFunction(() => window.orbiflow.state().dec === true);
  await F.click('.feat[data-key="f0"]'); await F.click('.feat[data-key="f1"]'); await F.waitForFunction(() => window.orbiflow.state().canCut);
  const c0 = await state(F);
  await openBy(F);
  await F.keyboard.press('c'); await waitFrames(F, 2);
  const c1 = await state(F);
  await F.keyboard.press('Escape'); await waitFamousClosed(F);
  const c2 = await state(F);
  s = await famousSheet(F);
  ok(c0.sel.length === 2 && c0.canCut && c1.cuts.length === 0 && !c1.moving && !s.up && c2.sel.length === 2 && c2.canCut && c2.cuts.length === 0, 'with two features chosen and Cut ready, the key c cuts nothing behind the sheet, and Escape shuts the sheet without letting go of the two');
  await F.evaluate(() => document.activeElement && document.activeElement.blur());
  await F.keyboard.press('c'); await rest(F);
  ok((await state(F)).cuts.length === 1, 'with the sheet shut, c cuts as before');
  await fc.close();

  {
    const { ctx: pc, page: P } = await open(phone, '', true, true);
    await rest(P);
    const kb = await P.evaluate(() => { const b = document.getElementById('famous-key').getBoundingClientRect(), f = document.getElementById('custom-in').getBoundingClientRect(); return { x: b.left + b.width / 2, top: b.top, w: b.width, h: b.height, inField: b.left > f.left && b.right <= f.right + 1, wide: document.documentElement.scrollWidth - window.innerWidth }; });
    await P.touchscreen.tap(kb.x, kb.top - 4); await P.waitForFunction(() => window.orbiflow.famous.state().open); await famousStill(P);
    let p = await famousSheet(P);
    ok(kb.inField && kb.w >= 36 && kb.h >= 30 && kb.wide <= 0 && p.up && p.modal && p.level === 0 && p.mode === 'tabs' && p.tabs.map((t) => t.id).join() === 'wallpapers,spherical,hyperbolic', 'a phone: the book stands in the field, and a tap that lands 4 px over it still opens the sheet: the short book, with its three tabs', `(the book ${Math.round(kb.w)} by ${Math.round(kb.h)} px; the sheet's tabs ${p.tabs.map((t) => t.id).join(' ') || 'none'})`);
    const low = (q) => q.box[0] === 0 && q.box[2] === q.W && Math.abs(q.box[3] - q.H) <= 0.5 && q.box[1] >= 28 && q.box[1] <= q.H * 0.45, short = p;
    await P.keyboard.press('Escape'); await waitFamousClosed(P);
    await holdBook(P); p = await famousSheet(P);
    ok(low(short) && low(p), 'there it comes up from the foot of the screen, as wide as the screen, with the page still in sight over it, and so does the whole book', `(the short book from ${short.box[1]} to ${short.box[3]} of ${short.H} px, the whole one from ${p.box ? p.box[1] : '?'} to ${p.box ? p.box[3] : '?'})`);
    const pb = await bagsOf(P);
    ok(p.up && p.mode === 'all' && p.bags.length === 8 && p.cols === 2 && p.rows.join() === '2,2,2,2' && p.fits && p.wide <= 0 && p.overlap === 0 && p.inside && p.mid <= 1 && p.words.length === 0 && p.tight >= 0 && pb.every((b) => b.h >= 118 && b.w >= 150 && b.over === 0 && b.inside && b.signMid < 1.5), 'the book held under a finger opens the whole of it, and it stays as the finger leaves: the eight bags stand two a row and fill the sheet with nothing to scroll; nothing in one is cut or sticks out', `(bags of ${Math.round(pb[0].w)} by ${Math.round(pb[0].h)} px; the tightest symbol has ${p.tight} px to spare)`);
    ok(pb.every((b) => b.miniW >= 44 && b.miniH >= 40 && b.signSize >= 40), 'a symbol in a bag is pressed by itself, and so is the bag\'s sign: each is as large as a finger needs', `(symbols of ${Math.round(Math.min(...pb.map((b) => b.miniW)))} by ${Math.round(Math.min(...pb.map((b) => b.miniH)))} px, signs of ${Math.round(Math.min(...pb.map((b) => b.signSize)))} px, at their smallest)`);
    const hit = await P.evaluate(() => { const st = document.getElementById('famous-steps'), bk = document.getElementById('famous-back'), was = [st.hidden, bk.hidden]; st.hidden = false; bk.hidden = false; const out = ['famous-back', 'famous-prev', 'famous-next'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return Math.min(r.width, r.height); }); st.hidden = was[0]; bk.hidden = was[1]; return out; });
    ok(hit.every((d) => d >= 44), 'the key back and the two arrows at its head are 44 px across', `(${hit.join(', ')} px)`);
    await P.tap('.famous-mini[data-id="frieze-22i"]'); await rest(P);
    const fr = await state(P);
    p = await famousSheet(P);
    const one = [!p.up, fr.sig, fr.kind, await P.inputValue('#custom-in'), (await inked(P, 'c2')) > 4];
    await openBy(P, 'tap');
    await toBag(P, 'funnels-schottky', 'tap');
    p = await famousSheet(P);
    const lv1 = [p.level, p.keys.length, p.cut, p.trays.map((t) => t.sign).join(' '), p.least >= 48 && p.least === p.most, p.wide <= 0, p.backUp, p.fits, p.overlap === 0 && p.inside && p.tight >= 0 && p.trayOk && p.mid <= 1, p.words.length], keyPx = p.least;
    ok(p.headSigns === 0 && p.back && p.back.size >= 44 && p.back.face === 38 && p.back.filled && p.back.onFace && p.back.up && p.back.mid <= 1 && p.back.reach === 0 && p.back.reach0 === 0 && p.back.between === '' && p.back.clear >= 24, 'on a phone too the head of an open bag has the key Up in its middle, between the two arrows, and no sign of the bag; no tray and no tray\'s sign comes near the key', p.back ? `(the nearest tray or tray's sign ${p.back.clear} px from the key)` : '(no key Up)');
    await P.tap('.famous-tile[data-id="oof"]'); await rest(P);
    const pst = await state(P);
    p = await famousSheet(P);
    ok(one.join() === 'true,22∞,E,22∞,true' && lv1.join('|') === '1|14|1/2 1/1 1/2 1/1|flare flarecusp flarecone flarehandle|true|true|true|true|true|0' && !p.up && pst.sig === 'oof' && (await P.inputValue('#custom-in')) === 'oof' && (await inked(P, 'c2')) > 4 && p.wide <= 0, 'one tap there chooses a group that a bag shows (22∞, a frieze); two taps any other: a bag\'s sign, then a key (the funnels\' fourteen, on four trays in four rows, each key larger than a finger); and oof, the genus-2 surface with one funnel, is on the page', `(keys of ${keyPx} px; ${pst.address.slice(0, 24)})`);
    await openBy(P, 'tap');
    await toBags(P, 'tap');
    p = await famousSheet(P);
    const b1 = [p.level, p.focus];
    await P.touchscreen.tap(p.W / 2, Math.max(6, p.box[1] / 2)); await waitFamousClosed(P);
    p = await famousSheet(P);
    ok(b1.join() === '0,sign:funnels-schottky' && !p.up && (await state(P)).sig === 'oof', 'the arrow steps out under a finger too, and a tap on the page over the sheet shuts it');
    await pc.close();
  }
  {
    // (a page with three cuts. Since Sun 6 Dec 2026 a phone that cuts has its page on one screen, so nothing is
    // scrolled here; the wheel over the sheet is turned further down, on a window whose page can move)
    const { ctx: sc, page: S } = await open({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=234567&p=01a.b45.23c.cba&c=3.53323_0_1/4.29601_0_3/4.18903_0_2', true, true);
    await rest(S);
    await S.evaluate(() => window.scrollTo(0, 120)); await waitFrames(S, 2);
    const y0 = await S.evaluate(() => window.scrollY);
    await sheetAt(S, null);
    let q = await famousSheet(S);
    const sb = await bagsOf(S);
    const small0 = [q.cols, q.rows.join(), q.fits, q.wide <= 0, q.overlap === 0 && q.inside, q.tight >= 0, q.box[0] === 0 && q.box[2] === q.W && q.box[1] >= 28 && Math.abs(q.box[3] - q.H) <= 0.5, q.least >= 118, sb.every((b) => b.miniW >= 40 && b.miniH >= 30)], bagPx = q.least, bagTight = q.tight;
    const sizes = [];
    for (const cat of ['wallpapers', 'hyperbolic-triangles', 'surfaces-moduli', 'modular-cusped']) {
      await S.evaluate((c) => window.orbiflow.famous.go(c), cat); await famousStill(S);
      q = await famousSheet(S);
      sizes.push({ cat, n: q.keys.length, of: (await ofKind(S, cat)).length, cut: q.cut, ok: q.fits && q.wide <= 0 && q.overlap === 0 && q.inside && q.mid <= 1 && q.tight >= 0 && q.trayOk && q.least >= 44 && q.least === q.most && q.words.length === 0, key: q.least, tight: q.tight });
    }
    ok(y0 === 0 && small0.join() === '2,2,2,2,2,true,true,true,true,true,true,true', 'a phone 360 by 640: the eight bags, two a row, fit the sheet with nothing to scroll and no symbol cut; a symbol in one is 30 px tall or more', `(the page ${y0} px down; ${small0.join()}; bags ${bagPx} px at their narrowest; symbols of ${Math.round(Math.min(...sb.map((b) => b.miniW)))} by ${Math.round(Math.min(...sb.map((b) => b.miniH)))} px; the tightest has ${bagTight} px to spare)`);
    ok(sizes.every((x) => x.ok && x.n === x.of && x.n >= 17), 'and so do the trays of its largest bags: every group of theirs a key of 44 px or more, every symbol whole (∗3333 and ∗2223 among them), nothing to scroll', `(${sizes.map((x) => `${x.cat} ${x.n} keys of ${x.key} px in rows ${x.cut}, ${x.tight} to spare${x.ok ? '' : ' (not right)'}`).join('; ')})`);
    await S.evaluate(() => window.orbiflow.famous.go('surfaces-moduli')); await famousStill(S);
    // (a dot at the foot of the key marked the entries with a history until Fri 11 Dec 2026. His note of Thu 10 Dec,
    //  17:31: "Instead of using a dot, maybe make it a little bit highlighted or make the other ones a little bit
    //  less prominent": no dot now; the sign of an entry with a history is in a lifted ink of its own, and the sign
    //  of one without in the ink every sign had, in a thinner hand. Neither is faded.)
    const dotCheck = await S.evaluate(() => {
      const yes = document.querySelector('.famous-tile[data-id="star-2223"]');
      const no = document.querySelector('.famous-tile[data-id="2225"]');
      const aYes = getComputedStyle(yes, '::after'), aNo = getComputedStyle(no, '::after');
      const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 1; const p = m[1].split(/[,/ ]+/).filter(Boolean); return p.length >= 4 ? Number(p[3]) : 1; };
      const cy = getComputedStyle(yes), cn = getComputedStyle(no);
      return { yesStory: yes.dataset.story, noStory: no.dataset.story || '', yesContent: aYes.content, noContent: aNo.content, yesInk: cy.color, noInk: cn.color, yesAlpha: alpha(cy.color), noAlpha: alpha(cn.color), yesWeight: Number(cy.fontWeight), noWeight: Number(cn.fontWeight) };
    });
    ok(dotCheck.yesStory === '1' && dotCheck.noStory === '' && dotCheck.yesContent === 'none' && dotCheck.noContent === 'none' && dotCheck.yesInk !== dotCheck.noInk && dotCheck.yesAlpha > 0.99 && dotCheck.noAlpha > 0.99 && dotCheck.yesWeight >= 700 && dotCheck.noWeight <= 520,
      'an entry with a history is marked without a dot: its sign is in a lifted ink of its own, and the sign of an entry without one is in the ink every sign had, in a thinner hand; neither is faded', `(${JSON.stringify(dotCheck)})`);
    await S.evaluate(() => window.orbiflow.famous.go('hyperbolic-triangles')); await famousStill(S);
    await S.tap('.famous-tile[data-id="2-3-30"]'); await rest(S);
    const lastS = await state(S), lastSh = await famousSheet(S);
    ok(!lastSh.up && lastS.sig === '23(30)' && (await inked(S, 'c2')) > 4 && (await S.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)), 'the last of the triangles, 2,3,30, opens from its key on the small phone, painted, with no overflow', `(${lastS.sig})`);
    await sc.close();
  }
  {
    // (the wheel over the sheet, on a page that can move: a touch window 680 px wide with three cuts, whose cards make
    // the page taller than the screen. Until Sun 6 Dec 2026 this was the small phone above.)
    const { ctx: wc7, page: W7 } = await open({ viewport: { width: 680, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=234567&p=01a.b45.23c.cba&c=3.53323_0_1/4.29601_0_3/4.18903_0_2', true, true);
    await rest(W7);
    await W7.evaluate(() => window.scrollTo(0, 120)); await waitFrames(W7, 2);
    const y7 = await W7.evaluate(() => window.scrollY);
    await sheetAt(W7, null);
    let q7 = await famousSheet(W7);
    await W7.mouse.move(q7.W / 2, (q7.box[1] + q7.box[3]) / 2 + 60);
    await W7.mouse.wheel(0, 300); await W7.waitForTimeout(250);
    await W7.mouse.move(q7.W / 2, q7.box[1] + 20);
    await W7.mouse.wheel(0, 300); await W7.waitForTimeout(250);
    await W7.mouse.move(q7.W / 2, Math.max(4, q7.box[1] / 2));
    await W7.mouse.wheel(0, 300); await W7.waitForTimeout(250);
    q7 = await famousSheet(W7);
    ok(y7 > 50 && q7.scrollY === y7 && q7.at === 0 && q7.up, 'a wheel turned over the sheet does not move the page under it: not over the keys, not over the sheet\'s head, not over the dimmed page', `(the page at ${q7.scrollY} px as before, ${y7}; a touch window 680 px wide, where the page with its cuts is longer than the screen)`);
    await wc7.close();
  }
  {
    const { ctx: lc, page: Lw } = await open({ viewport: { width: 360, height: 480 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '', true, true);
    await rest(Lw);
    const y0 = await Lw.evaluate(() => window.scrollY);
    await sheetAt(Lw, null);
    let q = await famousSheet(Lw);
    const first = { ...q };
    await Lw.mouse.move(q.W / 2, (q.box[1] + q.box[3]) / 2 + 40);
    await Lw.mouse.wheel(0, 300); await Lw.waitForTimeout(250);
    q = await famousSheet(Lw);
    const last = await Lw.evaluate(() => { const b = [...document.querySelectorAll('.famous-bag')].pop().getBoundingClientRect(), body = document.getElementById('famous-body').getBoundingClientRect(); return b.bottom <= body.bottom + 0.5; });
    ok(first.bags.length === 8 && !first.fits && first.more > 8 && first.least >= 118 && first.wide <= 0 && q.at > 8 && q.scrollY === y0 && last, 'a window too low for the eight bags (360 by 480): they keep their least height, the board scrolls inside the sheet down to the last bag, and the page under it does not move', `(${Math.round(first.more)} px more than fit; bags ${first.least} px tall)`);
    await lc.close();
  }
  {
    const { ctx: wc, page: Wd } = await open({ viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '', true, true);
    await rest(Wd);
    await sheetAt(Wd, null);
    let q = await famousSheet(Wd);
    const lb = [q.cols, q.rows.join(), q.fits, q.wide <= 0, q.overlap === 0 && q.inside && q.tight >= 0];
    await toBag(Wd, 'hyperbolic-triangles', 'tap');
    q = await famousSheet(Wd);
    const lt = { n: q.keys.length, key: q.least, cut: q.cut, fits: q.fits, more: q.more };
    await Wd.mouse.move(q.W / 2, (q.box[1] + q.box[3]) / 2 + 30);
    await Wd.mouse.wheel(0, 400); await Wd.waitForTimeout(250);
    const lt2 = await famousSheet(Wd);
    const lastKey = await Wd.evaluate(() => { const b = document.querySelector('.famous-tile[data-id="245"]').getBoundingClientRect(), body = document.getElementById('famous-body').getBoundingClientRect(); return b.bottom <= body.bottom + 0.5 && b.top >= body.top - 0.5; });
    ok(lb.join() === '4,4,4,true,true,true' && lt.n === 24 && q.wide <= 0 && q.overlap === 0 && q.inside && q.tight >= 0 && q.trayOk && lt.key === 44 && !lt.fits && lt.more > 8 && lt2.at > 8 && lastKey && lt2.scrollY === 0, 'a phone held on its side (740 by 360): the bags in two rows of four, all in sight; an open bag\'s twenty-four keys keep their least size, 44 px, on trays in two rows, and that board scrolls inside the sheet down to its last key', `(keys of ${lt.key} px, rows of trays/lines ${lt.cut}; ${Math.round(lt.more)} px more than fit)`);
    await wc.close();
  }
  {
    const { ctx: tc, page: T } = await open(phone, 'k=3333&toy=1', true, true);
    await rest(T);
    const tk = await T.evaluate(() => { const b = document.getElementById('famous-key').getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), seg = document.querySelector('.ctrl-bar .seg'); return { inSight: b.left >= 0 && b.right <= window.innerWidth, hit: !!at && !!at.closest('#famous-key'), slides: seg.scrollWidth > seg.clientWidth + 1 }; });
    await openBy(T, 'tap');
    const t = await famousSheet(T);
    const over = await T.evaluate(() => { const b = document.querySelector('.famous-bag').getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!at && !!at.closest('#famous'); });
    await toBag(T, 'surfaces-moduli', 'tap');
    await T.tap('.famous-tile[data-id="ooo"]'); await rest(T);
    const ts = await state(T);
    ok(ts.toy && tk.inSight && tk.hit && !tk.slides && t.up && t.bags.length === 8 && t.fits && over && Math.abs(t.box[3] - t.H) <= 0.5 && ts.sig === 'ooo' && (await T.inputValue('#custom-in')) === 'ooo' && (await inked(T, 'c2')) > 4 && (await T.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)), 'the toy: the book is at the end of the field, which is all its row holds; its sheet lies over the toy, and a group chosen there is on the one screen (ooo, genus 3)');
    await tc.close();
  }
  {
    const of = {};
    for (const theme of ['dark', 'light']) {
      const { ctx: dc, page: D } = await open({ ...phone, colorScheme: theme }, 'k=23i' + (theme === 'light' ? '&theme=light' : ''), true, true);
      await rest(D);
      await openBy(D, 'tap');
      const col = await D.evaluate(() => { const g = (q, k) => getComputedStyle(document.querySelector(q))[k], d = document.getElementById('famous'); return { dark: getComputedStyle(d).getPropertyValue('--f-dark').trim(), top: getComputedStyle(d).getPropertyValue('--f-top').trim(), ink: g('.famous-mini:not([aria-current])', 'color'), ground: g('.famous-mini:not([aria-current])', 'backgroundColor'), here: g('.famous-mini[aria-current="true"]', 'color') }; });
      await toBag(D, 'modular-cusped', 'tap');
      const colK = await D.evaluate(() => { const g = (q, k) => getComputedStyle(document.querySelector(q))[k]; return { key: g('.famous-tile:not([aria-current])', 'color'), cur: g('.famous-tile[aria-current="true"]', 'color'), mark: g('.famous-mark', 'color') }; });
      of[theme] = { ...col, ...colK, up: ((await famousSheet(D)).back || {}).ink || '' };
      await dc.close();
    }
    const D = of.dark, L = of.light, says = (c) => `a symbol ${c.ink} on ${c.ground}; the filled key's letters ${c.cur}, another's ${c.key}; the chevron ${c.up}`;
    ok(D.dark === '1' && D.top === '#1e1e26' && lumOf(D.ground) < 0.45 && lumOf(D.ink) > 0.7 && lumOf(D.ink) - lumOf(D.ground) > 0.4 && lumOf(D.here) < 0.2 && lumOf(D.key) > 0.7 && lumOf(D.cur) < 0.2 && lumOf(D.mark) < 0.2 && lumOf(D.up) < 0.2, 'the sheet is dark with light symbols, as the page is; the group on the page is filled light, with dark letters, the trays\' signs and the key Up likewise (no bag has a gray sign since Sun 6 Dec 2026: every bag opens)', `(${says(D)})`);
    ok(L.dark === '0' && lumOf(L.ground) > 0.85 && lumOf(L.ink) < 0.5 && lumOf(L.here) > 0.9 && lumOf(L.key) < 0.45 && lumOf(L.cur) > 0.9 && lumOf(L.mark) > 0.8 && lumOf(L.up) > 0.8, 'where the address asks for the light page (theme=light) the sheet is light, with dark symbols: there the group on the page is filled dark, with white letters, and the trays\' signs and the key Up have light on them', `(${says(L)})`);
  }
  {
    const { ctx: bc, page: B } = await open(phone, '', true, true);
    await B.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-ss-chrome', '1'); d.setAttribute('data-ss-colophon', ''); d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;pointer-events:none;height:50px;line-height:50px;text-align:center;font-size:13px'; d.textContent = 'Made by asking an agent'; document.body.appendChild(d); });
    await openBy(B, 'tap');
    const b = await famousSheet(B);
    const band = await B.evaluate(() => document.querySelector('[data-ss-colophon]').getBoundingClientRect().top);
    ok(b.up && b.box[3] <= band + 0.5 && b.box[3] >= band - 1 && b.bags.length === 8 && b.fits && b.box[1] >= 28, 'under the host\'s band at the screen\'s foot the sheet ends where the band begins: its last bags are not under it', `(the sheet ends at ${b.box[3]} px, the band begins at ${Math.round(band)})`);
    await bc.close();
  }
  {
    const { ctx: rc, page: R } = await open({ ...phone, reducedMotion: 'reduce' }, '', true, true);
    await rest(R);
    await R.evaluate(() => window.orbiflow.famous.open()); await R.waitForFunction(() => window.orbiflow.famous.state().open);
    const calm = await R.evaluate(() => { const d = document.getElementById('famous'); return { moving: d.getAnimations({ subtree: true }).length, set: [...d.querySelectorAll('.famous-sheet, .famous-bag, .famous-mini, .famous-sign')].every((el) => { const cs = getComputedStyle(el); return cs.opacity === '1' && cs.transform === 'none'; }) }; });
    await R.tap('.famous-sign[data-open="wallpapers"]'); await R.waitForFunction(() => window.orbiflow.famous.state().cat === 'wallpapers');
    const calm2 = await R.evaluate(() => { const d = document.getElementById('famous'), ks = [...d.querySelectorAll('.famous-tile')], all = [...ks, ...d.querySelectorAll('.famous-tray')]; return { moving: d.getAnimations({ subtree: true }).length, set: all.every((el) => { const cs = getComputedStyle(el); return cs.opacity === '1' && cs.transform === 'none'; }), n: ks.length }; });
    ok(calm.moving === 0 && calm.set && calm2.moving === 0 && calm2.set && calm2.n === 17, 'for a visitor who asked for less motion nothing pops: the bags, the trays and the keys stand in their places at once', `(${calm.moving} and ${calm2.moving} things moving)`);
    await rc.close();
  }
}, 24);
