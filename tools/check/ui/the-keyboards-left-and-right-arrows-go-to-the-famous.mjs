import { section, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- the book walked from the page (his note of Sun 6 Dec 2026, 12:54)
section('his note of Sun 6 Dec 2026, 12:54: the keyboard\'s left and right arrows go to the famous orbifold before the page\'s and to the next; two faint arrows on the title\'s line do the same', async () => {
  // (Since Mon 7 Dec 2026 a step of these arrows slides the picture out and the next in, and the picture is changed
  //  half-way: his note of 16:22, which has its own section. Here the pages ask for less motion, so that a step is
  //  made at once and what it leads to can be read at once, as when these checks were written.)
  const hereOf = (pg) => pg.evaluate(() => ({ sig: window.orbiflow.state().sig, main: window.orbiflow.state().main, address: window.orbiflow.state().address, w: window.orbiflow.famous.where(), arrows: document.querySelectorAll('#book-prev, #book-next, #book-steps, .book-step').length, field: document.getElementById('custom-in').value, focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '', open: window.orbiflow.famous.state().open }));
  const keyOn = async (pg, k) => { await pg.keyboard.press(k); await rest(pg); return hereOf(pg); };
  // (the list that is walked, made here from what the catalog holds: its kinds one after another, each kind's
  // families in their order, each family's groups as the list has them, and of those the ones the page opens)
  const listOf = (pg) => pg.evaluate(() => { const t = window.orbiflow.famous.tree(); return t.cats.flatMap((c) => c.subs.flatMap((s) => t.entries.filter((e) => e.cat === c.id && e.sub === s.id && e.live))).map((e) => ({ id: e.id, text: e.text })); });
  const view = (a) => (/[&]v=([^&]*)/.exec(a) || [])[1] || '';
  let { ctx, page: B } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, 'k=3333', true, true);
  await rest(B);
  const list = await listOf(B), at = (sig) => list.findIndex((e) => e.text === sig), i0 = at('3333');
  let s = await hereOf(B);
  ok(list.length > 100 && i0 > 0 && i0 < list.length - 3 && s.w.at === i0 && s.w.n === list.length && s.w.before === list[i0 - 1].id && s.w.after === list[i0 + 1].id && !s.prev && !s.next,
    'the page knows where its surface stands in the book: the catalog\'s kinds one after another, each kind\'s keys as its trays hold them, those the page opens', `(${list.length} of them; 3333 is number ${i0 + 1}, between ${list[i0 - 1].text} and ${list[i0 + 1].text}; the page says ${s.w.at + 1} of ${s.w.n}, between ${s.w.before} and ${s.w.after})`);
  const r1 = await keyOn(B, 'ArrowRight'), r2 = await keyOn(B, 'ArrowRight'), l1 = await keyOn(B, 'ArrowLeft'), l2 = await keyOn(B, 'ArrowLeft'), l3 = await keyOn(B, 'ArrowLeft');
  ok(r1.sig === list[i0 + 1].text && r2.sig === list[i0 + 2].text && l1.sig === list[i0 + 1].text && l2.sig === '3333' && l3.sig === list[i0 - 1].text && l3.w.at === i0 - 1 && l3.field.length > 0 && !l3.open,
    'the right arrow key goes to the next famous orbifold and the left one to the one before, with no catalog opened (his note: "the arrows left and right should go to next or previous symmetries from the famous symmetries list")', `(${[r1, r2, l1, l2, l3].map((q) => q.sig).join(', ')}; the field says ${l3.field})`);
  // a press on the picture, and the arrows still walk; nothing but the surface changes place
  await B.mouse.click(...(await B.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width * 0.3, r.top + r.height * 0.3]; }))); await rest(B);
  const sh = await keyOn(B, 'Shift+ArrowRight');
  s = await keyOn(B, 'ArrowRight');
  ok(sh.sig === l3.sig && s.sig === '3333', 'after a press on the picture the arrows still walk the book, and with Shift they leave the surface as it is', `(${sh.sig} with Shift, then ${s.sig} without; the keyboard on ${s.focus})`);
  await ctx.close();
  // the keyboard on the pattern itself (the commas' pane takes it): left and right walk, and slide it with Shift; up and down slide it as before
  ({ ctx, page: B } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, 'k=3333&print=commas', true, true));
  await rest(B);
  await B.focus('#p2');
  const v0 = view((await hereOf(B)).address);
  s = await keyOn(B, 'Shift+ArrowRight');
  const v1 = view(s.address), sigShift = s.sig;
  s = await keyOn(B, 'ArrowUp');
  const v2 = view(s.address), sigUp = s.sig;
  s = await keyOn(B, 'ArrowRight');
  ok(sigShift === '3333' && sigUp === '3333' && v1 !== v0 && v2 !== v1 && s.sig === list[i0 + 1].text,
    'with the keyboard on the pattern, Shift and an arrow slide it as the plain arrow did, up and down slide it as before, and the plain right arrow goes to the next famous orbifold', `(the view ${v0 || 'at home'} → ${v1} → ${v2}; then ${s.sig})`);
  await ctx.close();
  // the keyboard on the 3D figure: the same there (it turned by the plain arrows)
  ({ ctx, page: B } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, 'k=3333&tab=surface', true, true));
  await rest(B);
  await B.focus('#c3');
  const eye = () => B.evaluate(() => { const v = window.orbiflow.stage.view; return [v.az, v.el]; });
  const e0 = await eye();
  await B.keyboard.press('Shift+ArrowRight'); await waitFrames(B, 3);
  const e1 = await eye(), sigTurn = (await hereOf(B)).sig;
  await B.keyboard.press('ArrowUp'); await waitFrames(B, 3);
  const e2 = await eye();
  s = await keyOn(B, 'ArrowRight');
  ok(sigTurn === '3333' && Math.abs(e1[0] - e0[0]) > 0.02 && Math.abs(e2[1] - e1[1]) > 0.02 && s.sig === list[i0 + 1].text && s.main === 'surface',
    'with the keyboard on the 3D figure, Shift and an arrow turn it as the plain arrow did, up and down move the eye as before, and the plain right arrow goes to the next famous orbifold, the Surface still shown', `(the eye ${e0.map((x) => x.toFixed(2))} → ${e1.map((x) => x.toFixed(2))} → ${e2.map((x) => x.toFixed(2))}; then ${s.sig})`);
  // where the arrows are something's own they stay its own: the field, the two tabs, a slider, the open catalog
  await B.focus('#custom-in');
  const f1 = await keyOn(B, 'ArrowLeft');
  await B.focus('#tab-surface');
  const t1 = await keyOn(B, 'ArrowLeft');
  ok(f1.sig === s.sig && f1.focus === 'custom-in' && t1.sig === s.sig && t1.main === 'pattern', 'in the field an arrow moves along the signature, and on the two tabs it goes to the other tab: the surface stays', `(${f1.sig} with the keyboard in ${f1.focus}; then ${t1.sig}, the ${t1.main} shown)`);
  await B.click('#famous-key', { button: 'right' }); await B.waitForFunction(() => window.orbiflow.famous.state().open);
  await B.waitForFunction(() => document.getElementById('famous').getAnimations({ subtree: true }).length === 0, null, { timeout: 8000 }); await waitFrames(B, 2);
  await B.keyboard.press('ArrowRight'); await waitFrames(B, 2);
  const c1 = await hereOf(B);
  await B.keyboard.press('Escape'); await B.waitForFunction(() => !window.orbiflow.famous.state().open); await rest(B);
  ok(c1.open && c1.sig === s.sig, 'in the open catalog the arrows are the catalog\'s: the page\'s surface stays', `(${c1.sig})`);
  await ctx.close();
  ({ ctx, page: B } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, 'k=o33&p=aAb.01b&c=2_0.3_1_o0,3.6_0.1_2', true, true));
  await rest(B);
  // (two cuts: tabs since his note of Fri 11 Dec 2026, 18:15. The slider in sight is the open card's)
  const sl0 = await B.evaluate(() => { const el = document.querySelector('.card[data-open="1"] input[type=range]'); el.focus(); return el.value; });
  s = await keyOn(B, 'ArrowRight');
  const sl1 = await B.evaluate(() => document.querySelector('.card[data-open="1"] input[type=range]').value);
  ok(s.sig === 'o33' && sl1 !== sl0, 'on a slider an arrow moves the slider: the surface stays', `(${s.sig}; the slider ${sl0} → ${sl1})`);
  await ctx.close();
  // the two faint arrows that stood at the end of the title's line (his note of Sun 6 Dec 2026: "a very faint user
  // interface to go to next previous ... in a non-obtrusive fashion") went at his later word (his note of Fri 11 Dec 2026, 18:10: "The two left and right arrows and the question mark in the main interface should be removed").
  // The walk is the arrow keys' and a swipe's across the head, and the title's line holds the title alone.
  ({ ctx, page: B } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, 'k=3333', true, true));
  await rest(B);
  await B.waitForFunction(() => window.orbiflow.famous.where().at >= 0 && window.orbiflow.famous.where().before);
  const geo = (pg) => pg.evaluate(() => {
    const row = document.querySelector('.title-row').getBoundingClientRect(), h1 = document.querySelector('.title-row h1').getBoundingClientRect(), c2 = document.getElementById('c2').getBoundingClientRect();
    return { row: { h: row.height }, h1: { h: h1.height }, kids: [...document.querySelectorAll('.title-row > *')].map((el) => el.tagName.toLowerCase()).join(' '), c2: [c2.left, c2.top, c2.width, c2.height].map((x) => Math.round(x * 10) / 10).join(), wide: window.innerWidth };
  });
  let g = await geo(B);
  s = await hereOf(B);
  ok(g.kids === 'h1' && s.arrows === 0 && Math.abs(g.row.h - g.h1.h) < 0.6, 'the title\'s line holds the title alone, and is as tall as the title: no arrows after it', `(the line: ${g.kids}, ${g.row.h.toFixed(1)} px tall, the title ${g.h1.h.toFixed(1)}; ${s.arrows} arrows on the page)`);
  const n1 = await keyOn(B, 'ArrowRight');
  await keyOn(B, 'ArrowLeft');
  const p2 = await keyOn(B, 'ArrowLeft'), g2 = await geo(B);
  ok(n1.sig === list[i0 + 1].text && p2.sig === list[i0 - 1].text && g2.c2 === g.c2, 'the right arrow key is the next famous orbifold, the left one the one before; the picture\'s place and size do not change', `(${n1.sig}; then ${p2.sig}; the picture ${g.c2} and ${g2.c2})`);
  // the two ends of the book: the key that way does nothing
  await B.evaluate(() => { let n = 0; while (window.orbiflow.famous.walk(-1) && n++ < 400); }); await rest(B);
  s = await hereOf(B);
  const first = s.sig, firstOff = !s.w.before && !!s.w.after;
  s = await keyOn(B, 'ArrowLeft');
  const firstStays = s.sig === first;
  await B.evaluate(() => { let n = 0; while (window.orbiflow.famous.walk(1) && n++ < 400); }); await rest(B);
  s = await hereOf(B);
  const last = s.sig, lastOff = !!s.w.before && !s.w.after;
  s = await keyOn(B, 'ArrowRight');
  ok(first === list[0].text && firstOff && firstStays && last === list[list.length - 1].text && lastOff && s.sig === last, 'at the book\'s first orbifold nothing is before it and the left arrow key does nothing; at the last, the right one: the book does not go round', `(${first} and ${last}; ${list.length} in all)`);
  // a surface that is not the book's: nothing before, and going on is to the book's first
  const own = ['2357', '23579', '2377'].find((x) => at(x) < 0);
  await B.fill('#custom-in', own); await B.keyboard.press('Enter'); await B.waitForFunction((x) => window.orbiflow.state().sig === x, own); await rest(B);
  await B.evaluate(() => document.activeElement && document.activeElement.blur());
  s = await hereOf(B);
  const ownOk = s.w.at === -1 && !s.w.before && !!s.w.after;
  s = await keyOn(B, 'ArrowLeft');
  const ownLeft = s.sig;
  s = await keyOn(B, 'ArrowRight');
  ok(ownOk && ownLeft === own && s.sig === list[0].text, 'from a surface that is not the book\'s nothing is before, the left arrow key does nothing, and the right one goes to the book\'s first', `(${own}: ${ownLeft}, then ${s.sig})`);
  // a key pressed in the catalog: the walk goes on from that key
  const pick = list[Math.min(list.length - 2, i0 + 7)], cat = await B.evaluate((id) => window.orbiflow.famous.tree().entries.find((e) => e.id === id).cat, pick.id);
  await B.click('#famous-key', { button: 'right' }); await B.waitForFunction(() => window.orbiflow.famous.state().open);
  await B.evaluate((c) => window.orbiflow.famous.go(c), cat);
  await B.waitForFunction(() => document.getElementById('famous').getAnimations({ subtree: true }).length === 0, null, { timeout: 8000 }); await waitFrames(B, 2);
  await B.click(`#famous [data-id="${pick.id}"]`); await B.waitForFunction(() => !window.orbiflow.famous.state().open); await rest(B);
  const picked = (await hereOf(B)).sig;
  s = await keyOn(B, 'ArrowRight');
  ok(picked === pick.text && s.sig === list[list.findIndex((e) => e.id === pick.id) + 1].text, 'a key pressed in the catalog, then the right arrow: the one after that key', `(${picked}, then ${s.sig})`);
  await ctx.close();
  // a phone: no arrows on the title's line there either; a finger swept across the head goes on (the section of the
  // slide holds the sweep itself), and the picture keeps its place
  ({ ctx, page: B } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }, 'k=3333', true, true));
  await rest(B);
  await B.waitForFunction(() => window.orbiflow.famous.where().at >= 0 && window.orbiflow.famous.where().before);
  g = await geo(B);
  s = await hereOf(B);
  const phoneRow = g.kids === 'h1' && s.arrows === 0;
  await B.evaluate(() => window.orbiflow.famous.walk(1)); await rest(B);
  s = await hereOf(B);
  const g3 = await geo(B);
  ok(phoneRow && s.sig === list[i0 + 1].text && g3.c2 === g.c2, 'on a phone the title\'s line holds the title alone too, and a step to the next famous orbifold leaves the picture in its place', `(the line: ${g.kids}; ${s.sig}; the picture ${g.c2} and ${g3.c2})`);
  await ctx.close();
}, 10);
