import path from 'node:path';
import { here, section, ok, waitFrames, openBare, state, rest, inked } from '../harness.mjs';

// ---- the page's own keypad for a signature (his note of Sun 6 Dec 2026, 16:48)
// "Couple of times, I clicked something, and it selected the text in the Orbifold editor and allowed me to do copy
// and cut. That's actually kinda distracting. ... maybe instead of a keyboard, it pops up a user interface which is
// a reduced keyboard. So on the computer, I can just enter using keys, but mobile, it pops up a selector where I
// can type with a new Orbifold keyboard using just the Orbifold-relevant symbols. Numbers, O, F, dot, and star."
// (Until Sun 27 Dec 2026 the name in the field was dimmed as he came to it, and the first sign took its place. His note of Sun 13 Dec, 09:00: "I should be able to, append to it and press backspace". How he comes back to
// the field, on every screen, is the section back-in-the-signature-field-backspace-edits-what-he-typed.mjs)
section('his note of Sun 6 Dec 2026, 16:48: on a touch screen the signs of a signature are typed on the page\'s own pad, and the field selects nothing', async () => {
  const { PAD_ROWS } = await import(path.join(here, '..', 'src', 'sig-pad.js'));
  const padOf = (pg) => pg.evaluate(() => {
    const f = document.getElementById('custom-in'), p = document.getElementById('sig-pad'), pop = document.getElementById('custom-pop');
    const box = (el) => { const o = el.getBoundingClientRect(); return { x: Math.round(o.left), y: Math.round(o.top), r: Math.round(o.right), b: Math.round(o.bottom), w: Math.round(o.width * 10) / 10, h: Math.round(o.height * 10) / 10 }; };
    const shown = !!p && !p.hidden && getComputedStyle(p).display !== 'none';
    const keys = p ? [...p.querySelectorAll('.sig-key')].map((b) => ({ id: b.dataset.pad, kind: b.dataset.kind, say: b.getAttribute('aria-label') || '', text: b.textContent, art: !!b.querySelector('svg'), tab: b.tabIndex, ...box(b) })) : [];
    const pic = document.getElementById('slot-main'), col = document.querySelector('main.app');
    return {
      col: box(col), held: pic && getComputedStyle(pic).position === 'fixed',
      has: !!p, shown, pos: p ? getComputedStyle(p).position : '', box: p && shown ? box(p) : null, keys, role: p ? p.getAttribute('role') : '', label: p ? p.getAttribute('aria-label') : '',
      rows: p ? [...p.querySelectorAll('.sig-row')].map((r) => r.children.length) : [],
      value: f.value, sel: [f.selectionStart, f.selectionEnd], focus: document.activeElement === f,
      mode: f.getAttribute('inputmode'), font: getComputedStyle(f).fontSize, ink: getComputedStyle(f).color, on: f.dataset.on,
      pop: pop.hidden ? '' : pop.textContent, pic: pic ? box(pic) : null, field: box(f),
      vw: window.innerWidth, vh: window.innerHeight, y: Math.round(window.scrollY), picked: String(window.getSelection ? window.getSelection() : ''),
    };
  });
  const press = async (pg, id) => { await pg.tap(`#sig-pad [data-pad="${id}"]`); await waitFrames(pg, 2); };
  /** All of the name selected, as with two taps on it: the next sign takes its place. */
  const all = (pg) => pg.evaluate(() => { const f = document.getElementById('custom-in'); f.setSelectionRange(0, f.value.length); });
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

  // A phone held upright.
  {
    const { page: P } = await openBare(phone, 'k=3333');
    await rest(P);
    const a = await padOf(P);
    ok(a.has && !a.shown && a.mode === 'none' && a.font === '16px' && !a.focus, 'a phone: the field asks for no keyboard of the system\'s, its text is 16 px (under that an iPhone zooms the page in as a field is entered), and no pad is up until the field is entered', `(inputmode ${a.mode}, ${a.font})`);
    await P.tap('#custom-in'); await waitFrames(P, 3);
    const b = await padOf(P);
    ok(b.focus && b.sel.join() === '4,4' && b.picked === '' && b.value === '3333', 'a tap in the field enters it and selects nothing (his words: "it selected the text ... and allowed me to do copy and cut. That\'s actually kinda distracting"): the caret stands at the text\'s end', `(selection ${b.sel.join('–')} of "${b.value}")`);
    ok(b.ink === a.ink, 'and the name is not dimmed: it is there to be gone on with (his note of Sun 13 Dec 2026, 09:00)', `(${a.ink} to ${b.ink})`);
    ok(b.shown && b.pos === 'fixed' && b.box.x === 0 && b.box.r === b.vw && b.box.b === b.vh && b.box.h <= 0.25 * b.vh, 'and the page\'s own pad is up, across the foot of the screen, a quarter of its height at most', b.box ? `(${b.box.w} by ${b.box.h} px at ${b.box.y} of ${b.vh})` : '(not shown)');
    const want = PAD_ROWS.map((r) => r.map((k) => k.id));
    const got = b.rows.reduce((acc, n) => { acc.rows.push(b.keys.slice(acc.at, acc.at + n).map((k) => k.id)); acc.at += n; return acc; }, { rows: [], at: 0 }).rows;
    ok(JSON.stringify(got) === JSON.stringify(want) && b.keys.length === 22, 'its keys, row by row: the numbers 1 to 9 and 0 (keyboard order, Mon 14 Dec, 21:01); o, f, the star, the dot, the crosscap, ∞ and Delete; then the parentheses, the bar, the keyboard and Done', `(${got.map((r) => r.join(' ')).join(' / ')})`);
    const small = b.keys.filter((k) => k.w < 34 || k.h < 40), out = b.keys.filter((k) => k.x < 0 || k.r > b.vw || k.y < b.box.y || k.b > b.vh);
    const lap = b.keys.filter((k, i) => b.keys.some((q, j) => j > i && k.x < q.r - 0.5 && q.x < k.r - 0.5 && k.y < q.b - 0.5 && q.y < k.b - 0.5));
    ok(!small.length && !out.length && !lap.length, 'every key is at least 34 px wide (10-key top row on 390 px) and 40 px tall, in the pad, and none lies over another', `(narrowest ${Math.min(...b.keys.map((k) => k.w))} px, lowest ${Math.min(...b.keys.map((k) => k.h))} px)`);
    ok(b.role === 'group' && b.label === 'The signs of a signature' && b.keys.every((k) => k.say && k.tab === -1 && (k.art || k.text.trim())) && b.keys.filter((k) => k.art).map((k) => k.id).join() === 'back,kbd,done', 'for a reader the pad is a group with a name, every key has a name and a sign or a drawing on it, and none is a stop of the Tab key (the keyboard\'s focus stays in the field)');
    ok(b.pic && b.pic.b <= b.box.y + 1 && b.field.b < b.box.y, 'the picture and the field are in sight over the pad, whole', b.pic ? `(the picture ends at ${b.pic.b}, the pad begins at ${b.box.y})` : '');
    // typing
    await press(P, '2'); await rest(P);
    const c0 = await padOf(P), s0 = await state(P);
    await all(P); await press(P, '2');
    const c1 = await padOf(P);
    ok(c0.value === '33332' && c0.sel.join() === '5,5' && s0.sig === '33332' && c1.value === '2' && c1.focus && c1.shown && c1.sel.join() === '1,1', 'the first sign is added to the name, 33332; over a selection of all of it a 2 takes its place; the field keeps the keyboard\'s focus and the pad stays', `("${c0.value}", then "${c1.value}", caret ${c1.sel[0]})`);
    await press(P, '3');
    const c2 = await padOf(P), s2 = await state(P);
    ok(c2.value === '23' && s2.kind === 'B' && s2.sig === '23' && s2.main === 'pattern', 'the next sign follows it: 23, a bad orbifold on the way to 237, and the page does not flip to its Surface under the keys', `(${s2.sig}, kind ${s2.kind}, ${s2.main})`);
    await press(P, '7'); await rest(P);
    const c3 = await padOf(P), s3 = await state(P);
    ok(c3.value === '237' && s3.sig === '237' && c3.on === '1' && !c3.pop && c3.focus && c3.shown && (await inked(P, 'c2')) > 12, '237: the surface is on the page as its last sign is typed, with the pad still up');
    await press(P, 'back');
    const c4 = await padOf(P);
    await press(P, '∞'); await rest(P);
    const c5 = await padOf(P), s5 = await state(P);
    ok(c4.value === '23' && c5.value === '23∞' && s5.sig === '23∞', 'Delete takes the last sign, and ∞ is a key: 23∞');
    await P.evaluate(() => document.getElementById('custom-in').setSelectionRange(0, 0));
    await press(P, '∗'); await rest(P);
    const c6 = await padOf(P), s6 = await state(P);
    ok(c6.value === '∗23∞' && c6.sel.join() === '1,1' && s6.sig === '*23∞', 'a sign goes in where the caret stands: a star at the front makes ∗23∞', `("${c6.value}", ${s6.sig})`);
    // Done
    await press(P, 'done'); await rest(P);
    const d = await padOf(P);
    ok(!d.shown && !d.focus && d.value === '∗23∞', 'Done leaves the field and puts the pad away');
    // Delete takes the last sign, not the whole text (his note of Sat 12 Dec 2026, 17:28); a field left empty says the surface that is up
    await P.tap('#custom-in'); await waitFrames(P, 3);
    await press(P, 'back');
    const e1 = await padOf(P);
    await all(P);
    await press(P, 'back');
    const e1b = await padOf(P);
    await press(P, 'done'); await rest(P);
    const e2 = await padOf(P), se = await state(P);
    ok(e1.value === '∗23' && e1b.value === '' && e2.value === se.sig.replace(/\*/g, '∗') && e2.value !== '' && e2.on === '1', 'entered anew, Delete takes the last sign, ∗23; a selection goes whole; left empty, the field says the surface that is up again', `("${e1.value}", then "${e1b.value}", then "${e2.value}" with ${se.sig} up)`);
    // a tap in the field that is entered already, at the name's beginning: the caret is there
    await P.tap('#custom-in'); await waitFrames(P, 3);
    const g0 = await padOf(P);
    await P.waitForTimeout(400); await P.touchscreen.tap(g0.field.x + 4, g0.field.y + g0.field.h / 2); await waitFrames(P, 3);
    const g1 = await padOf(P);
    await press(P, 'o'); await rest(P);
    const g2 = await padOf(P);
    ok(g0.sel[0] === g0.value.length && g1.sel.join() === '0,0' && g1.shown && g2.value === `o${g0.value}`, 'a second tap in the field puts the caret where it is, here at the front, and the next sign goes in there', `(the caret ${g0.sel[0]}, then ${g1.sel[0]}; "${g2.value}")`);
    // a drag on the picture takes focus away, puts the pad away, and still moves the picture (his note of Mon 14 Dec, 20:55); a tap elsewhere also puts it away
    await press(P, 'done'); await rest(P);
    await P.tap('#custom-in'); await waitFrames(P, 3);
    const cdp = await P.context().newCDPSession(P);
    const pt = { x: 195, y: Math.round(g1.pic.y + g1.pic.h / 2) };
    const cam0 = await P.evaluate(() => window.orbiflow.state().address);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x + 10 * i, y: pt.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitFrames(P, 4);
    const h1 = await padOf(P), cam1 = await P.evaluate(() => window.orbiflow.state().address);
    ok(!h1.shown && !h1.focus && cam1 !== cam0, 'a drag on the picture blurs the field, puts the pad away, and still moves the picture (Mon 14 Dec, 20:55)', `(shown ${h1.shown}, focus ${h1.focus}, moved ${cam1 !== cam0})`);
    await P.tap('#custom-in'); await waitFrames(P, 3);
    await P.touchscreen.tap(pt.x, pt.y); await waitFrames(P, 3); await rest(P);
    const h2 = await padOf(P);
    ok(!h2.shown && !h2.focus, 'a tap elsewhere also puts it away');
    // the keyboard's key
    await P.tap('#custom-in'); await waitFrames(P, 3);
    await press(P, 'kbd');
    const k1 = await padOf(P);
    await P.keyboard.type('2'); await waitFrames(P, 2);
    const k2 = await padOf(P);
    ok(!k1.shown && k1.mode === 'text' && k1.focus && k2.value === k1.value + '2', 'the keyboard\'s key hands the field to the system\'s keyboard: the pad goes, the field stays entered and asks for a keyboard, and what is typed goes in at the caret', `(inputmode ${k1.mode}; "${k2.value}")`);
    await P.evaluate(() => document.getElementById('custom-in').blur()); await waitFrames(P, 2); await rest(P);
    const k3 = await padOf(P);
    ok(k3.mode === 'none' && !k3.shown, 'for that visit only: once the field is left it asks for no keyboard again', `(inputmode ${k3.mode})`);
    // a keyboard that is plugged in
    await P.fill('#custom-in', '3333'); await rest(P);
    await P.evaluate(() => document.getElementById('custom-in').blur()); await waitFrames(P, 2);
    await P.focus('#famous-key'); await P.keyboard.press('Shift+Tab'); await P.keyboard.press('Shift+Tab'); await waitFrames(P, 2);   // (past the cost)
    const m0 = await padOf(P);
    await P.keyboard.type('2'); await rest(P);
    const m1 = await padOf(P), sm = await state(P);
    ok(m0.focus && !m0.shown && m0.sel.join() === '4,4' && m1.value === '33332' && sm.sig === '33332', 'a keyboard that is plugged in types as ever: entered by the Tab key the field brings no pad, and a 2 is added to the name', `("${m0.value}" then "${m1.value}", the page ${sm.sig}; entered: focus ${m0.focus}, pad ${m0.shown}, caret ${m0.sel.join()})`);
    await P.keyboard.press('ArrowLeft'); await P.keyboard.type('5'); await rest(P);
    const m2 = await padOf(P);
    ok(m2.value === '333352', 'and an arrow key goes along it: a 5 then goes in at the caret, 333352', `("${m2.value}")`);
    // text that comes in with no key pressed (a paste, a dictation, a helper that types for the reader)
    await P.evaluate(() => document.getElementById('custom-in').blur()); await waitFrames(P, 2);
    await P.fill('#custom-in', '532'); await rest(P);
    const i1 = await padOf(P), si = await state(P);
    await P.evaluate(() => document.getElementById('custom-in').blur()); await waitFrames(P, 2);
    await P.focus('#custom-in'); await waitFrames(P, 2);
    await P.keyboard.insertText('22'); await rest(P);
    const i2 = await padOf(P);
    ok(i1.value === '532' && si.sig === '532' && i2.value === '53222', 'text that comes in with no key pressed (a paste, a dictation) goes in at the caret, at the name\'s end; a helper that selects the name and writes another has that other', `("${i1.value}" then "${i2.value}")`);
    await P.context().close();
  }

  // A viewer's band over the foot of the page: the pad stands on it.
  {
    const { page: V } = await openBare(phone, 'k=3333');
    await V.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-ss-colophon', ''); d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:50px;z-index:99;background:#888'; document.body.append(d); });
    await waitFrames(V, 3);
    await V.tap('#custom-in'); await waitFrames(V, 3);
    const v = await padOf(V);
    ok(v.shown && v.box.b === v.vh - 50, 'under a viewer\'s band of 50 px the pad stands on the band, not under it', v.box ? `(the pad ends at ${v.box.b} of ${v.vh})` : '');
    await V.context().close();
  }

  // The smallest phone, and a phone with the scissors on (the page on one screen).
  {
    const { page: T } = await openBare({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=2345&dec=1');
    await rest(T);
    await T.tap('#custom-in'); await waitFrames(T, 3); await all(T);
    const t = await padOf(T);
    const small = t.keys.filter((k) => k.w < 31 || k.h < 40), out = t.keys.filter((k) => k.x < 0 || k.r > t.vw || k.b > t.vh);
    ok(t.shown && t.pos === 'fixed' && t.box.b === t.vh && !small.length && !out.length && t.field.b < t.box.y, 'a phone of 360 by 640 with the scissors on, where the page keeps to one screen: the pad is across the foot, every key at least 31 px wide (10-key top row) and in the screen, the field in sight over it', t.box ? `(narrowest ${Math.min(...t.keys.map((k) => k.w))} px; the pad from ${t.box.y})` : '');
    await press(T, '2'); await press(T, '3'); await press(T, '7'); await rest(T);
    ok((await state(T)).sig === '237', 'and it types there: 237');
    await T.context().close();
  }

  // A tablet on its side: the pad in the column, under the field: on the card that the column is there, which grows by it
  // (his notes of Fri 11 Dec 2026, 16:38 and 18:24), and over no more of the picture than the card's own width.
  {
    const { page: L } = await openBare({ viewport: { width: 1180, height: 820 }, hasTouch: true }, 'k=3333');
    await rest(L);
    await L.tap('#custom-in'); await waitFrames(L, 3);
    const l = await padOf(L);
    ok(l.shown && l.pos === 'static' && l.box.x >= (l.held ? l.col.x : l.pic.r) && l.box.y >= l.field.b && l.box.r <= l.vw && l.box.b <= l.col.b && l.col.w < 0.34 * l.vw && l.sel.join() === '4,4', 'a tablet on its side: the pad stands in the column under the field, on the card, and covers no more of the picture than the column is wide; nothing is selected', l.box ? `(the pad at ${l.box.x},${l.box.y}; the column ${l.col.w} px wide from ${l.col.x})` : '');
    await all(L); await press(L, '2'); await press(L, '(' ); await press(L, '1'); await press(L, '2'); await press(L, ')'); await press(L, '∞'); await rest(L);
    const l2 = await padOf(L), sl = await state(L);
    ok(l2.value === '2(12)∞' && sl.sig === '2(12)∞', 'an order of ten or more is typed by the parentheses of the last row: 2(12)∞', `("${l2.value}", ${sl.sig})`);
    await L.context().close();
    // a tablet held upright: the pad across the foot, its rows no wider than 560 px
    const { page: U } = await openBare({ viewport: { width: 820, height: 1180 }, hasTouch: true }, 'k=3333');
    await rest(U);
    await U.tap('#custom-in'); await waitFrames(U, 3);
    const u = await padOf(U);
    const xs = u.keys.map((k) => k.x), rs = u.keys.map((k) => k.r);
    ok(u.shown && u.pos === 'fixed' && Math.max(...rs) - Math.min(...xs) <= 560 && Math.abs((Math.max(...rs) + Math.min(...xs)) / 2 - (u.box.x + u.box.r) / 2) <= 1 && u.box.x <= 0.5 && u.box.r >= u.vw - 20, 'a tablet held upright: the pad across the foot, its keys in the middle of it, 560 px across at most', `(the keys ${Math.min(...xs)} to ${Math.max(...rs)}, the pad ${u.box.x} to ${u.box.r} of ${u.vw})`);
    await U.context().close();
  }

  // A desk: as it was, with no pad.
  {
    const { page: D } = await openBare({ viewport: { width: 1280, height: 800 } }, 'k=3333');
    await rest(D);
    await D.click('#custom-in'); await waitFrames(D, 3);
    const d = await padOf(D);
    await D.keyboard.type('2'); await rest(D);
    const d2 = await padOf(D);
    ok(!d.shown && d.mode === 'text' && d.font === '15px' && d2.value === '33332', 'on a desk the keyboard types (his words: "on the computer, I can just enter using keys"): after a click beside the name a 2 is added to it, and there is no pad', `(selection ${d.sel.join('–')}, inputmode ${d.mode}; "${d2.value}")`);
    await D.context().close();
  }
}, 6);
