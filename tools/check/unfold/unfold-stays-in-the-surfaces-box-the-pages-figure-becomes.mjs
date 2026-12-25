import { section, errors, ok, waitFrames, open, state, mainTab, rest } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';
import { gvInBox } from '../helpers/gv-in-box.mjs';
import { gvLay } from '../helpers/gv-lay.mjs';
import { gvNote } from '../helpers/gv-note.mjs';
import { GV_PHONE } from '../helpers/gv-phone.mjs';
import { gvStrip } from '../helpers/gv-strip.mjs';
import { apart, isSame, seenIn, take } from '../helpers/opens.mjs';

// (Since Thu 24 Dec 2026 the page's own figure is what opens, on the page's own stage and under its own camera: src/open-unfold.js. Until then a sheet of paper came up over it in a frame of its own,
// and this section asked how the one gave way to the other, whether one eye saw both, and whether the figure was left undrawn under the sheet. There is one picture now: what is asked is that
// it is the same before the press and after it, that nothing else is ever laid over it, and that the camera is left alone)
section('his note of Sun 6 Dec 2026, 17:23: Unfold stays in the Surface\'s box: the page\'s figure is what opens, it lies flat, and makes the pattern', async () => {
  let { ctx: xc, page: P } = await open(GV_PHONE, 'k=2222&tab=surface&sv=figure', true, true);
  await rest(P);
  const err0 = errors.length;
  const us = (pg = P) => pg.evaluate(() => window.orbiflow.unfold.state());
  const landed = async (pg = P) => { await pg.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding; }, null, { timeout: 40000 }); await waitFrames(pg, 2); };
  const told = (d) => `${d.mean.toFixed(2)} of 255, ${d.off.toFixed(1)} in a thousand places`;
  // (the marks of the figure's cone points: each with its order, its colour, and where it stands in the box)
  const marksOf = () => P.evaluate(() => { const box = document.getElementById('stage3').getBoundingClientRect(); return [...document.querySelectorAll('#labels3 > .fig-label')].filter((el) => el.querySelector('.fig-mark') && getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0.9).map((el) => { const r = el.querySelector('.fig-mark').getBoundingClientRect(); return { order: el._c.sym, color: getComputedStyle(el).color, x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top }; }); });
  let c = await gvCorner(P);
  ok(c.key === '2222' && c.unf && c.unf.hit && c.unf.top < 16 && Math.abs(c.unf.mid) <= 1.5 && c.kind === 'unf' && !c.reset && c.unf.w >= 36 && c.unf.h >= 36 && c.text === '' && c.icon && /^Unfold/.test(c.name) && c.shut && c.pressed === 'false' && c.controls === 'unfview zipview', 'on a flat surface a key stands at the top of the Surface, in the middle (his note of Mon 21 Dec 2026, 12:19: "the Unfold button should be at the very top, center"; it stood at the lower right since his note of Mon 7 Dec, 11:40, and at the upper left before that), the one key of both views since his note of Mon 14 Dec 2026, 10:00, and no key at the upper right, where the round arrow stood till his note of Fri 11 Dec 2026, 16:40 (it is in the row over the picture): a folded sheet with a word beside it (a-key-at-the-top-of-the-surface asks which); "Unfold" is its name for a reader, and it says that nothing is open', `(${Math.round(c.unf ? c.unf.top : -1)} px from the top, ${Math.round(c.unf ? c.unf.mid : -1)} from the middle; "${c.name}")`);
  const lone = await P.evaluate(() => ({ zip: !!document.getElementById('zip-open') || !!document.querySelector('.btn-zip'), keys: [...document.querySelectorAll('#stage3 > button, #stage3 > .guest-keys > button')].filter((b) => !b.hidden && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0).map((b) => b.id) }));
  ok(!lone.zip && lone.keys.includes('unf-open') && c.guest.can.zip && c.guest.can.unf && c.guest.kind === 'unf' && !c.guest.swap.unf.hidden, 'no key of the zipper\'s own stands at the lower left corner any more: Zip it up is the same key\'s other view, one switch away (his note of Mon 14 Dec 2026, 10:00: "currently I have two indicators, the zip view and the unfolding view. I think it should be merged into a single icon")', `(keys on the figure: ${lone.keys.join(' ') || 'none'})`);
  await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 2);
  c = await gvCorner(P);
  ok(!c.unf, 'with the scissors on it is not on the figure');
  await P.evaluate(() => window.orbiflow.setDecompose(false)); await waitFrames(P, 2);
  await mainTab(P, 'pattern');
  c = await gvCorner(P);
  ok(!c.unf || !c.unf.hit, 'under Pattern it is not there');
  await mainTab(P, 'surface'); await rest(P);

  // -- a tap: the view is a layer of the box, on the figure that is there
  await take(P, 'closed');
  const eye0 = await P.evaluate(() => window.orbiflow.stage.camera());
  // (the sheet is made while the figure stands there, since Wed 23 Dec 2026: the-press-of-unfold-and-zip-waits-for-nothing.mjs has that wait)
  await P.tap('#unf-open'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.own; });
  let g = await gvLay(P, 'unf'), u = g.view;
  // (the Surface's own camera as it stood before the tap and as it stands with the view open: where it looks, how wide, how far in, how it is turned)
  const eye1 = await P.evaluate(() => window.orbiflow.stage.camera());
  const eyeKept = !!eye0 && !!eye1 && Math.hypot(eye1.target[0] - eye0.target[0], eye1.target[1] - eye0.target[1], eye1.target[2] - eye0.target[2]) < 1e-3 * eye0.radius && Math.abs(eye1.radius / eye0.radius - 1) < 1e-3 && Math.abs(eye1.zoom / eye0.zoom - 1) < 1e-6 && Math.abs(Math.abs(eye0.q.reduce((a, x, i) => a + x * eye1.q[i], 0)) - 1) < 1e-9;
  ok(u.open && u.id === '2222' && u.drawn && u.nonFinite === 0 && gvInBox(g) && g.hits.tab && g.hits.field && g.hits.reset, 'a tap opens it in the Surface\'s own box ("it would be nicer if the fold unfold would actually stay in the same view"): no view over the screen, no title and no Close key, the page not held, and the rest of the page within reach as it was', `(the box ${Math.round(g.root.w)} by ${Math.round(g.root.h)} px; left of the old view: ${g.gone.join(' ') || 'nothing'})`);
  ok(u.j === 0 && u.t === 1 && u.stop === 'surface' && u.own && u.lead === 'petals' && u.page === 1 && u.guest === 0 && u.frame === null && eyeKept && g.under === '|', 'it opens on the page\'s own figure, which is what opens: no second drawing of it is there, the camera has not moved, and nothing in the box has changed yet', `(the page's figure at ${u.page}, a guest's at ${u.guest}; the Surface's camera ${eye0 && eye1 ? (eye1.radius / eye0.radius).toFixed(4) : '?'} as wide as before the tap, ${eyeKept ? 'looking where it looked' : 'NOT as it was'})`);
  ok(g.pressed === 'true' && g.keyKind === 'unf' && g.hits.key && g.guest === 'unf' && g.nav.left - g.stage.left < 14 && !!g.swap && g.hits.swap && /^Zip it up instead/.test(g.swapName) && !g.swapGray,
    'the key that opened it stays where it is and shows as pressed; no key of the zipper\'s stands beside the strip, which starts at the box\'s edge (his note of Tue 8 Dec 2026, 14:29: "When I click the unfold button and it opens the scroll, maybe this ... zip it up ... button can hide"); the zipper is the strip\'s last key now, the switch to the other view (his note of Mon 14 Dec 2026, 15:12: "a selector in the unfold, which can select between the zip proof and the unfolding, and it will reuse the play bar")', `(the strip starts ${Math.round(g.nav.left - g.stage.left)} px from the box's edge; the switch: "${g.swapName}")`);
  ok(gvStrip(g) && g.words === '' && !g.foldKey && /^Unfold/.test(g.names[0]) && g.names[1] === 'What Unfold does' && !g.off[0] && u.fold === '' && u.next === 'Unfold' && !u.nextQuiet && u.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') === 'surface | tile | pattern' && g.focus === 'unf-next' && g.capAway, 'one strip at the foot of the box, from the box\'s edge, where the zipper\'s key stood, to the Unfold key and as high, made of the page\'s keys, all at its left (his note of Mon 7 Dec 2026, 10:46: "only have controls on the left. I already have a scrub bar. I don\'t need a reverse play button"): the key on, lit, a small question mark, then the rail surface — tile — pattern; no key back; no word on a key (each has its name for a reader), no sentence on the screen', `(the strip ${Math.round(g.nav.w)} by ${Math.round(g.nav.h)} px, its rail ${Math.round(g.rail.w)}; ${u.ticks.length} stops; the keyboard is on ${g.focus})`);

  // (held at once, its first moment is the picture that was there; then shut, and opened again to be left alone)
  await P.evaluate(() => { window.orbiflow.unfold.pause(); window.orbiflow.unfold.to(1e-5); }); await waitFrames(P, 3); await take(P, 'press');
  const press = await apart(P, 'closed', 'press');
  await P.evaluate(() => window.orbiflow.unfold.close()); await P.waitForFunction(() => document.getElementById('unfview').hidden, null, { timeout: 5000 }); await waitFrames(P, 2);
  await P.tap('#unf-open'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.own; });

  // -- left alone it plays once, to the tile; on the way there is one picture, the page's own, and nothing is laid over it
  const seen = [];
  for (let i = 0; i < 600; i++) {
    const v = await P.evaluate(() => { const u = window.orbiflow.unfold.state(), op = (id) => { const o = document.getElementById(id).style.opacity; return o === '' ? 1 : Number(o); }; return { j: u.j, own: u.own, page: u.page, guest: u.guest, c3: op('c3'), l3: op('labels3'), over: [...document.querySelectorAll('#unfview > canvas')].filter((c) => !c.hidden && Number(getComputedStyle(c).opacity) > 0.02 && (c.id !== 'unfc' || u.guest > 0)).length, playing: u.playing, holding: u.holding }; });
    seen.push(v);
    if (!v.playing && !v.holding && v.j > 0.01) break;
    await P.waitForTimeout(60);
  }
  await landed(); u = await us();
  const rising = seen.every((v, i) => i === 0 || v.j >= seen[i - 1].j - 1e-9), steps = new Set(seen.map((v) => v.j.toFixed(3))).size;
  const alone = seen.every((v) => v.own && v.page === 1 && v.guest === 0 && v.c3 === 1 && v.l3 === 1 && v.over === 0);
  let st = await state(P);
  ok(u.stop === 'tile' && Math.abs(u.j - 0.5) < 1e-6 && u.t === 0 && u.tile === 0 && rising && steps >= 6 && u.nonFinite === 0, 'left alone, it unfolds by itself, once ("when I click it, it will just unfold"), and stops at the flat tile', `(${steps} places seen on the way, never back; ${u.foldSeconds} s of fold)`);
  ok(isSame(press) && alone, 'nothing gives way to anything at the press ("transform from, uh, the sphere to the pillow"; since Wed 23 Dec 2026, "when I click unfold it teleports"): the first moment of the way is the picture of the closed figure, and to the tile there is the page\'s own picture alone, with nothing laid over it', `(the press: ${told(press)}; ${seen.length} moments looked at, ${seen.filter((v) => v.page !== 1 || v.guest !== 0 || v.c3 !== 1 || v.over).length} of them with something else in the box)`);
  ok(u.next === 'Tile' && !u.nextQuiet && /[&]unf=0\.5(&|$)/.test(st.address), 'at the tile the key on is the one that makes the tile\'s copies ("a way to go next and do the tile"), and the address names the place', `(${st.address})`);
  const strip = g.nav.top - g.root.top;
  await rest(P); await take(P, 'tile');
  const marks = await marksOf(), flat = await seenIn(P, 'tile');
  ok(marks.length === 4 && marks.every((m) => m.order === 2 && m.x > 0 && m.x < u.box[0] && m.y > 0 && m.y < strip) && new Set(marks.map((m) => m.color)).size === 4 && u.edges >= 4, 'its four cone points carry the page\'s mark of a half-turn, each in its feature\'s colour, and stand in the box above the strip', `(${marks.map((m) => Math.round(m.x) + ',' + Math.round(m.y)).join(' ')}; the strip begins at ${Math.round(strip)} of ${u.box[1]} px)`);
  await P.tap('#unf-next'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us(); st = await state(P);
  await rest(P); await take(P, 'pattern'); const full = await seenIn(P, 'pattern');
  ok(u.stop === 'pattern' && u.j === 1 && u.shown === u.copies && u.copies === 225 && u.layers >= 2 && !u.nextQuiet && flat.fields < 50 && full.fields === 64 && full.share > 2 * flat.share && /[&]unf=1(&|$)/.test(st.address), 'the key on lays the copies down layer by layer, the picture drawing back to hold them, till they fill the box: the pattern; the key stays lit, to tile again', `(${u.copies} copies in ${u.layers} layers; ink in ${flat.fields} of the box's 64 fields at the tile, ${full.fields} at the pattern; ${(100 * flat.share).toFixed(0)} and ${(100 * full.share).toFixed(0)} % of it)`);
  { // (back is the rail's: a drag from its right end to its left)
    const rb = await P.evaluate(() => { const b = document.getElementById('unf-scrub').getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2 }; });
    await P.mouse.move(rb.r - 9, rb.y); await P.mouse.down(); for (let k = 1; k <= 12; k++) { await P.mouse.move(rb.r - 9 - (rb.r - rb.l + 20) * k / 12, rb.y); await waitFrames(P, 1); } await P.mouse.up(); await waitFrames(P, 4);
  }
  await landed(); st = await state(P);
  g = await gvLay(P, 'unf'); u = g.view;
  await rest(P); await take(P, 'back');
  const back = await apart(P, 'closed', 'back'), eye2 = await P.evaluate(() => window.orbiflow.stage.camera());
  ok(u.stop === 'surface' && u.j === 0 && u.t === 1 && u.next === 'Unfold' && u.shown <= 1 && u.page === 1 && u.guest === 0 && isSame(back) && Math.abs(eye2.radius / eye0.radius - 1) < 1e-6 && Math.abs(eye2.zoom / eye0.zoom - 1) < 1e-6 && g.under === '|' && /[&]unf=0(&|$)/.test(st.address), 'a drag of the rail to its left end takes it all the way back: the copies gather, the tile closes, and it is the page\'s own figure again, as it was before the press', `(${st.address}; ${told(back)} from the figure before the tap)`);

  // -- the rail stands anywhere
  await P.evaluate(() => window.orbiflow.unfold.to(0.25)); await waitFrames(P, 3); u = await us();
  let q = await P.evaluate(() => { const r = document.getElementById('unf-range'); return { v: +r.value, max: +r.max, p: getComputedStyle(document.getElementById('unf-scrub')).getPropertyValue('--p').trim() }; });
  ok(Math.abs(u.j - 0.25) < 1e-6 && Math.abs(u.t - 0.5) < 1e-6 && !u.playing && u.stop === null && Math.abs(q.v / q.max - 0.25) < 0.002 && u.nonFinite === 0 && u.page === 1 && u.guest === 0, 'the rail stands anywhere between: here the surface half open', `(the range at ${q.v} of ${q.max}, --p ${q.p}; the opening at ${u.t.toFixed(2)})`);

  // -- the question mark
  await P.tap('#unf-help'); await waitFrames(P, 2);
  let h = await gvNote(P, 'unf');
  ok(h.exp === 'true' && h.ctl === 'unf-pop' && h.role === 'note' && /Unfold/.test(h.name) && h.inBox && h.above && !h.scrolls && h.focus === 'unf-pop' && h.help && h.paras === 2 && h.text.split(/\s+/).length <= 34 && /cut open from its front/.test(h.text) && /opens the seams into one flat tile/.test(h.text) && /copies make the pattern/.test(h.text) && !/mirror/.test(h.text), 'the small question mark on the strip opens a note in the box, above the strip, that says in two lines what Unfold does (his note of 15:39: "have a little question mark where people can click to figure out what the ... functionality actually doing"; under thirty words since his note of Fri 11 Dec 2026, 20:37: "too wordy ... at least three times shorter"); the note takes the keyboard, and on a phone it fits without scrolling', `(${h.w} by ${h.h} px; "${h.text.slice(0, 70)}…")`);
  await P.keyboard.press('Escape'); await waitFrames(P, 2);
  h = await gvNote(P, 'unf');
  const esc1 = h.open && !h.help && h.hidden && h.exp === 'false' && h.focus === 'unf-help';
  await P.tap('#unf-help'); await waitFrames(P, 2);
  await P.touchscreen.tap(g.stage.left + g.stage.w / 2, g.stage.top + 20); await waitFrames(P, 2);
  h = await gvNote(P, 'unf');
  ok(esc1 && h.open && !h.help && h.hidden && h.exp === 'false', 'Escape shuts the note and only the note (the view stays, the keyboard back on the question mark), and so does a tap anywhere outside it');

  // -- shut by the key that opened it, or by Escape
  await P.evaluate(() => window.orbiflow.unfold.to(0.5)); await waitFrames(P, 2);
  const shut = await P.evaluate(() => { const el = (id) => document.getElementById(id); el('unf-open').click(); const v = window.orbiflow.unfold.state(), root = el('unfview'), left = [...root.querySelectorAll(':scope > canvas')].filter((c) => c.id !== 'unfc'); return { open: v.open, closing: v.closing, hidden: root.hidden, mark: root.dataset.closing || '', strip: getComputedStyle(el('unf-nav')).display, pressed: el('unf-open').getAttribute('aria-pressed'), guest: el('stage3').dataset.guest || '', left: left.length, sheet: left[0] ? Number(getComputedStyle(left[0]).opacity) : 0, figure: Number(el('c3').style.opacity) }; });
  await P.waitForFunction(() => document.getElementById('unfview').hidden, null, { timeout: 5000 }); await waitFrames(P, 2);
  const after = await P.evaluate(() => { const el = (id) => document.getElementById(id); return { ops: [el('c3').style.opacity, el('labels3').style.opacity, el('unfc').style.opacity, el('unf-labels').style.opacity].join('|'), left: document.querySelectorAll('#unfview > canvas:not(#unfc)').length, closing: window.orbiflow.unfold.state().closing, address: window.orbiflow.state().address, main: window.orbiflow.state().main }; });
  ok(!shut.open && shut.closing && !shut.hidden && shut.mark === '1' && shut.strip === 'none' && shut.pressed === 'false' && shut.guest === '' && shut.left === 1 && shut.sheet > 0.98 && shut.figure < 0.02 && after.ops === '|||' && after.left === 0 && !after.closing && !/unf=/.test(after.address) && after.main === 'surface', 'the key that opened it shuts it: the strip goes at once, what was open fades as the closed figure comes back (never at a stroke), and the page is as it was', `(at the press the open sheet at ${shut.sheet.toFixed(2)}, the closed figure at ${shut.figure.toFixed(2)}; ${after.address})`);
  await P.tap('#unf-open'); await P.waitForFunction(() => window.orbiflow.unfold.state().open); await waitFrames(P, 2);
  await P.keyboard.press('Escape'); await P.waitForFunction(() => document.getElementById('unfview').hidden, null, { timeout: 5000 }); await waitFrames(P, 2);
  st = await state(P);
  const f2 = await P.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
  ok(!(await us()).open && f2 === 'unf-open' && !/unf=/.test(st.address) && st.main === 'surface', 'Escape shuts it too, with the keyboard on the key it came from', `(${st.address})`);
  await xc.close();

  // -- a desk, by night, with the keys; an address that names a place
  ({ ctx: xc, page: P } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'k=xx&tab=surface&unf=0.5', true, true));
  await P.waitForFunction(() => { const v = window.orbiflow.unfold.state(); return v.open && v.drawn; }); await waitFrames(P, 3);
  g = await gvLay(P, 'unf'); u = g.view;
  ok(u.open && u.id === 'xx' && u.stop === 'tile' && !u.playing && !u.holding && u.plays === 0 && u.dark && u.own && u.lead === 'petals' && u.page === 1 && u.guest === 0 && gvInBox(g) && gvStrip(g), 'an address may name the place (unf=0.5: the Klein bottle\'s flat tile), and then nothing plays by itself; by night, on a desk, it is in the same box with the same strip', `(${(await state(P)).address}; the box ${Math.round(g.root.w)} by ${Math.round(g.root.h)} px)`);
  await P.keyboard.press('ArrowLeft'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us();
  const home = u.stop === 'surface' && u.j === 0 && u.page === 1 && u.guest === 0 && u.words === 'The surface.';
  await P.evaluate(() => { const v = window.orbiflow.unfold.state(); window.orbiflow.unfold.to(v.a * 0.4); }); await waitFrames(P, 3); u = await us();
  ok(home && Math.abs(u.t - 0.6) < 1e-6 && u.page === 1 && u.guest === 0 && u.words === 'The surface opens along its seams.', 'the left arrow closes it all the way, to the page\'s own figure; and on the way a reader hears that the surface opens along its seams', `("${u.words}")`);
  await P.keyboard.press('ArrowRight'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await P.waitForTimeout(500);
  await P.keyboard.press(' '); await waitFrames(P, 3); u = await us();
  const paused = u.j;
  await P.waitForTimeout(300);
  ok(!u.playing && paused > 0.2 + 1e-4 && paused < 0.5 && Math.abs((await us()).j - paused) < 1e-9, 'the right arrow unfolds it, and the space bar holds it where it is', `(at ${paused.toFixed(3)})`);
  await P.keyboard.press(' '); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us();
  ok(u.stop === 'tile' && Math.abs(u.j - 0.5) < 1e-6, 'and lets it go on, to the tile');

  // -- a hand on the picture is a hand on the Surface's own camera (while the surface is open part of the way: from the flat tile on it is the Pattern's, and slides the picture: a-hand-on-the-open-tile-is-the-patterns.mjs)
  const stillEye = async () => { let was = ''; for (let i = 0; i < 40; i++) { const now = JSON.stringify(await P.evaluate(() => window.orbiflow.unfold.state().view)); if (now === was) return true; was = now; await P.waitForTimeout(150); } return false; };
  await P.evaluate(() => window.orbiflow.unfold.to(0.25)); await rest(P); await take(P, 'half');
  const before = await us(), sb = g.stage, cx = sb.left + sb.w / 2, cy = sb.top + sb.h / 2 - 50;
  await P.mouse.move(cx, cy); await P.mouse.down();
  for (let i = 1; i <= 12; i++) await P.mouse.move(cx + 9 * i, cy + 3 * i);
  await P.mouse.up(); await stillEye(); await rest(P); await take(P, 'turned');
  const turned = await us(), far = await apart(P, 'half', 'turned');
  await P.click('#reset2'); await stillEye(); await rest(P); await take(P, 'home');   // (the row's arrow is the figure's since his note of Fri 11 Dec 2026, 16:40)
  const near = await apart(P, 'half', 'home');
  ok(far.off > 20 && JSON.stringify(turned.view) !== JSON.stringify(before.view) && Math.abs(turned.j - before.j) < 1e-12 && !turned.playing && isSame(near), 'a drag on the picture turns it: the hand is on the Surface\'s own camera, which the opening surface is seen through (the journey stays where it is); the Surface\'s round arrow puts the eye back', `(the drag changed ${told(far)}; back, ${told(near)} from what it was)`);
  await P.evaluate(() => window.orbiflow.unfold.to(0.5)); await waitFrames(P, 2);

  // -- the keyboard is the view's while it is open, wherever it stands on the page (here on the round arrow, which the
  // press above left it on): the plain arrows step the view, and do not walk the famous orbifolds meanwhile
  const sigHeld = (await state(P)).sig, keyAt = await P.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
  await P.keyboard.press('ArrowLeft'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing, null, { timeout: 4000 }).catch(() => null);
  const wentBack = await us();
  await P.keyboard.press('ArrowRight'); await waitFrames(P, 3);
  const wentOn = await us();
  await P.evaluate(() => { window.orbiflow.unfold.pause(); window.orbiflow.unfold.to(0.5); }); await waitFrames(P, 2);
  ok(keyAt === 'reset2' && wentBack.playing && wentBack.going === 'surface' && wentOn.going === 'pattern' && (await state(P)).sig === sigHeld && (await us()).open && (await us()).id === 'xx',
    'with the keyboard elsewhere on the page (on the round arrow) the plain left and right arrows still step the open view, and the page does not go to another famous orbifold', `(the keyboard on #${keyAt}; ${sigHeld} before, ${(await state(P)).sig} after; going "${wentBack.going}" then "${wentOn.going}")`);

  // -- and Escape there is the page's own key, not the view's (the view hears only the keys pressed inside it): it
  // shuts the view too. Then the view is opened again where it stood, the keyboard back on the round arrow.
  await P.focus('#reset2');
  const farEscAt = await P.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
  await P.keyboard.press('Escape');
  const farEscShut = await P.waitForFunction(() => { const v = window.orbiflow.unfold.state(); return !v.open && !v.closing; }, null, { timeout: 4000 }).then(() => true, () => false);
  const farSt = await state(P);
  ok(farEscAt === 'reset2' && farEscShut && farSt.sig === sigHeld && !/[&]unf=/.test(farSt.address) && farSt.main === 'surface', 'and with the keyboard there Escape shuts the view: the page is on its own figure again, on the same surface', `(the keyboard on #${farEscAt}; ${farEscShut ? 'shut' : 'STILL OPEN'}; ${farSt.address})`);
  await P.evaluate(() => window.orbiflow.unfold.open(0.5)); await P.waitForFunction(() => { const v = window.orbiflow.unfold.state(); return v.open && v.drawn; }); await waitFrames(P, 2);
  await P.focus('#reset2');

  // -- one view at a time; the tab and the scissors shut it
  const who = () => P.evaluate(() => { const el = (id) => document.getElementById(id); return { unf: window.orbiflow.unfold.state().open, zip: window.orbiflow.zip.state().open, unfHidden: el('unfview').hidden, zipHidden: el('zipview').hidden, pressed: [el('unf-open').getAttribute('aria-pressed'), el('unf-open').dataset.kind].join(), guest: el('stage3').dataset.guest || '', address: window.orbiflow.state().address, main: window.orbiflow.state().main, dec: el('work').dataset.dec, focus: document.activeElement ? document.activeElement.id : '' }; });
  // (one key for both views: while the scroll is open the key shows Unfold's sheet and the strip's last key the
  //  zipper; the page's own call opens the zipper over it, as an address that names it does, and then the key shows
  //  the zipper and its strip's last key the sheet)
  const icons = (sw, own) => P.evaluate(([sw, own]) => { const b = document.getElementById(sw), r = b.getBoundingClientRect(), k = document.getElementById('unf-open'), other = own === 'zip' ? 'unf' : 'zip', seen = (q) => { const e = k.querySelector(q); return !!e && getComputedStyle(e).display !== 'none'; }; return !b.hidden && r.width >= 32 && !!b.querySelector('svg.ic-' + other) && k.dataset.kind === own && seen('.ic-' + own) && !seen('.ic-' + other); }, [sw, own]);
  const zipGone = await icons('unf-kind', 'unf');
  await P.evaluate(() => window.orbiflow.zip.open(0)); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }); await waitFrames(P, 2);
  let w = await who();
  const zipBack = await icons('zip-kind', 'zip');
  ok(zipGone && zipBack, 'each of the two icons is on the page once: while the scroll is open the key shows Unfold\'s sheet and the strip\'s last key the zipper; with the zipper open the key shows the zipper and its strip\'s last key the sheet', `(with the scroll open: ${zipGone ? 'so' : 'NOT SO'}; with the zipper open: ${zipBack ? 'so' : 'NOT SO'})`);
  ok(!w.unf && w.zip && w.unfHidden && !w.zipHidden && w.pressed === 'true,zip' && w.guest === 'zip' && /[&]zip=0(&|$)/.test(w.address) && !/unf=/.test(w.address), 'the zipper takes the box from it at once: one view at a time, and the pressed key says which', `(${w.address})`);
  await P.click('#zip-kind'); await P.waitForFunction(() => window.orbiflow.unfold.state().open); await P.evaluate(() => window.orbiflow.unfold.to(0.5)); await waitFrames(P, 2);
  w = await who();
  ok(w.unf && !w.zip && !w.unfHidden && w.zipHidden && w.pressed === 'true,unf' && w.guest === 'unf' && !/zip=/.test(w.address) && /[&]unf=0\.5(&|$)/.test(w.address), 'and the switch at the end of the zipper\'s strip gives it back to Unfold', `(${w.address})`);
  await P.click('#tab-pattern'); await waitFrames(P, 3);
  const tab = await who();
  await mainTab(P, 'surface'); await rest(P);
  await P.waitForFunction(() => document.getElementById('unfview').hidden, null, { timeout: 5000 });
  c = await gvCorner(P);
  ok(!tab.unf && tab.main === 'pattern' && !/unf=/.test(tab.address) && tab.pressed === 'false,unf' && c.unf && c.unf.hit && c.shut && c.pressed === 'false', 'the Pattern\'s tab shuts it; back under Surface the key is there again, not pressed', `(${tab.address})`);
  await P.evaluate(() => window.orbiflow.unfold.open(0.5)); await waitFrames(P, 2);
  // (the cutting is off while Unfold is open, by his note of Wed 9 Dec 2026, 11:54: "When I'm doing the tiling and
  //  folding, the cutting thing should be turned off". Its key stays where it is since his note of Thu 24 Dec, 11:03:
  //  "I need a better location for the cut button, so I can always activate it". A press of it folds the surface up
  //  first: the-scissors-keep-their-place-while-a-surface-unfolds.mjs. The scissors put on by the page itself, as an
  //  address that names a cut does, shut the view at once and take the box)
  const keyStays = await P.evaluate(() => { const k = document.getElementById('dec'); return k.checkVisibility({ visibilityProperty: true }) && k.getAttribute('aria-pressed') !== 'true'; });
  await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3);
  const cut = await who(), c1 = await gvCorner(P);
  const keyBack = await P.evaluate(() => document.getElementById('dec').checkVisibility({ visibilityProperty: true }));
  await P.evaluate(() => window.orbiflow.unfold.open(0.5)); await waitFrames(P, 2);
  const again = await who();
  ok(keyStays && keyBack && !cut.unf && cut.dec === '1' && !/unf=/.test(cut.address) && !c1.unf && again.unf && again.dec === '0' && again.main === 'surface', 'the scissors\' key is there while it is open, and not on; the scissors put on by the page shut it and take the box (with them on the key is not on the figure), and their key is there again; a view that is opened puts the scissors away', `(${again.address})`);
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
