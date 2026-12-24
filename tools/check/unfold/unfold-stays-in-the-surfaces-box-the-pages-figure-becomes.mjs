import { section, errors, ok, waitFrames, open, state, mainTab, rest } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';
import { gvInBox } from '../helpers/gv-in-box.mjs';
import { gvLay } from '../helpers/gv-lay.mjs';
import { gvNote } from '../helpers/gv-note.mjs';
import { GV_PHONE } from '../helpers/gv-phone.mjs';
import { gvStrip } from '../helpers/gv-strip.mjs';

section('his note of Sun 6 Dec 2026, 17:23: Unfold stays in the Surface\'s box: the page\'s figure becomes the sheet, the sheet opens toward the eye, lies flat, and makes the pattern', async () => {
  let { ctx: xc, page: P } = await open(GV_PHONE, 'k=2222&tab=surface&sv=figure', true, true);
  await rest(P);
  const err0 = errors.length;
  const us = (pg = P) => pg.evaluate(() => window.orbiflow.unfold.state());
  const landed = async (pg = P) => { await pg.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding; }, null, { timeout: 40000 }); await waitFrames(pg, 2); };
  const same = (a, b) => !!a && !!b && Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]) < 1e-9 * b.r && Math.abs(a.r - b.r) < 1e-9 * b.r;
  // (one eye: where the sheet's renderer sees a point of The Folding's world, and where the Surface's own camera
  // sees the point of the page's space it lies on: px apart at most, over five points)
  const eye = () => P.evaluate(() => { let worst = 0; for (const p of [[0, 0, 0], [0.6, 0, 0], [0, 0.6, 0], [0, 0, 0.6], [-0.5, 0.3, -0.4]]) { const q = window.orbiflow.unfold.probe(p), s = q && q.world ? window.orbiflow.stage.project(q.world) : null; worst = Math.max(worst, q && q.screen && s ? Math.hypot(q.screen[0] - s.x, q.screen[1] - s.y) : 1e9); } return worst; });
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
  const eye0 = await P.evaluate(() => window.orbiflow.stage.camera());
  // (the sheet is made while the figure stands there, since Wed 23 Dec 2026: the-press-of-unfold-and-zip-waits-for-nothing.mjs has that wait)
  await P.tap('#unf-open'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.frame; });
  let g = await gvLay(P, 'unf'), u = g.view;
  // (the Surface's own camera as it stood before the tap and as it stands with the view open: where it looks, how wide,
  // how far in, how it is turned. The view's own account of its frame is not enough: a view that handed the stage a
  // frame a twelfth wider than the one it names passed this section until the camera itself was asked.)
  const eye1 = await P.evaluate(() => window.orbiflow.stage.camera());
  const eyeKept = !!eye0 && !!eye1 && Math.hypot(eye1.target[0] - eye0.target[0], eye1.target[1] - eye0.target[1], eye1.target[2] - eye0.target[2]) < 1e-3 * eye0.radius && Math.abs(eye1.radius / eye0.radius - 1) < 1e-3 && Math.abs(eye1.zoom / eye0.zoom - 1) < 1e-6 && Math.abs(Math.abs(eye0.q.reduce((a, x, i) => a + x * eye1.q[i], 0)) - 1) < 1e-9;
  ok(u.open && u.id === '2222' && u.drawn && u.nonFinite === 0 && gvInBox(g) && g.hits.tab && g.hits.field && g.hits.reset, 'a tap opens it in the Surface\'s own box ("it would be nicer if the fold unfold would actually stay in the same view"): no view over the screen, no title and no Close key, the page not held, and the rest of the page within reach as it was', `(the box ${Math.round(g.root.w)} by ${Math.round(g.root.h)} px; left of the old view: ${g.gone.join(' ') || 'nothing'})`);
  ok(u.j === 0 && u.w === 0 && u.t === 1 && u.stop === 'surface' && u.lead === 'morph' && u.page === 1 && u.guest === 0 && same(u.frame, u.home) && eyeKept && g.under === '|', 'it opens on the page\'s own figure, in the page\'s own frame: nothing in the box has changed yet', `(the page's figure at ${u.page}, the sheet at ${u.guest}; the frame ${u.frame ? (u.frame.r / u.home.r).toFixed(4) : '?'} of the figure's own; the Surface's camera ${eye0 && eye1 ? (eye1.radius / eye0.radius).toFixed(4) : '?'} as wide as before the tap, ${eyeKept ? 'looking where it looked' : 'NOT as it was'})`);
  ok(g.pressed === 'true' && g.keyKind === 'unf' && g.hits.key && g.guest === 'unf' && g.nav.left - g.stage.left < 14 && !!g.swap && g.hits.swap && /^Zip it up instead/.test(g.swapName) && !g.swapGray,
    'the key that opened it stays where it is and shows as pressed; no key of the zipper\'s stands beside the strip, which starts at the box\'s edge (his note of Tue 8 Dec 2026, 14:29: "When I click the unfold button and it opens the scroll, maybe this ... zip it up ... button can hide"); the zipper is the strip\'s last key now, the switch to the other view (his note of Mon 14 Dec 2026, 15:12: "a selector in the unfold, which can select between the zip proof and the unfolding, and it will reuse the play bar")', `(the strip starts ${Math.round(g.nav.left - g.stage.left)} px from the box's edge; the switch: "${g.swapName}")`);
  ok(gvStrip(g) && g.words === '' && !g.foldKey && /^Unfold/.test(g.names[0]) && g.names[1] === 'What Unfold does' && !g.off[0] && u.fold === '' && u.next === 'Unfold' && !u.nextQuiet && u.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') === 'surface | tile | pattern' && g.focus === 'unf-next' && g.capAway, 'one strip at the foot of the box, from the box\'s edge, where the zipper\'s key stood, to the Unfold key and as high, made of the page\'s keys, all at its left (his note of Mon 7 Dec 2026, 10:46: "only have controls on the left. I already have a scrub bar. I don\'t need a reverse play button"): the key on, lit, a small question mark, then the rail surface — tile — pattern; no key back; no word on a key (each has its name for a reader), no sentence on the screen', `(the strip ${Math.round(g.nav.w)} by ${Math.round(g.nav.h)} px, its rail ${Math.round(g.rail.w)}; ${u.ticks.length} stops; the keyboard is on ${g.focus})`);

  // -- left alone it plays once, to the tile; on the way the page's figure gives way to the sheet
  const seen = [];
  for (let i = 0; i < 600; i++) {
    const v = await P.evaluate(() => { const u = window.orbiflow.unfold.state(), op = (id) => { const o = document.getElementById(id).style.opacity; return o === '' ? 1 : Number(o); }; return { j: u.j, w: u.w, page: u.page, guest: u.guest, c3: op('c3'), l3: op('labels3'), gc: op('unfc'), gl: op('unf-labels'), playing: u.playing, holding: u.holding }; });
    seen.push(v);
    if (!v.playing && !v.holding && v.j > 0.01) break;
    await P.waitForTimeout(60);
  }
  await landed(); u = await us();
  const rising = seen.every((v, i) => i === 0 || v.j >= seen[i - 1].j - 1e-9), steps = new Set(seen.map((v) => v.j.toFixed(3))).size;
  const mid = seen.filter((v) => v.w > 0 && v.w < 1), both = mid.filter((v) => v.page > 0.02 && v.guest > 0.02), last = seen[seen.length - 1];
  const dom = seen.every((v) => Math.abs(v.c3 - v.page) < 0.002 && Math.abs(v.l3 - v.page) < 0.002 && Math.abs(v.gc - v.guest) < 0.002 && Math.abs(v.gl - v.guest) < 0.002);
  let st = await state(P);
  ok(u.stop === 'tile' && Math.abs(u.j - 0.5) < 1e-6 && u.t === 0 && u.tile === 0 && u.w === 1 && rising && steps >= 6 && u.nonFinite === 0, 'left alone, it unfolds by itself, once ("when I click it, it will just unfold"), and stops at the flat tile', `(${steps} places seen on the way, never back; ${u.leadSeconds} s for the figure to become the sheet, ${u.foldSeconds} s of fold)`);
  ok(mid.length >= 3 && both.length >= 1 && dom && last.page === 0 && last.guest === 1, 'the first leg is new ("transform from, uh, the sphere to the pillow"): the page\'s figure gives way to the sheet where it stands, the one fading as the other comes, and at the tile the sheet alone is in the box', `(${mid.length} places seen in the first leg, both pictures in ${both.length} of them)`);
  ok(u.next === 'Tile' && !u.nextQuiet && /[&]unf=0\.5(&|$)/.test(st.address), 'at the tile the key on is the one that makes the tile\'s copies ("a way to go next and do the tile"), and the address names the place', `(${st.address})`);
  const strip = g.nav.top - g.root.top;
  ok(u.marks.length === 4 && u.marks.every((m) => m.order === 2 && !m.mirror && m.alpha >= 0.99 && m.x > 0 && m.x < u.box[0] && m.y > 0 && m.y < strip) && new Set(u.marks.map((m) => m.fill)).size === 4 && u.cones === 4 && u.edges >= 4, 'its four cone points carry the page\'s mark of a half-turn, each in its feature\'s colour, and stand in the box above the strip', `(${u.marks.map((m) => Math.round(m.x) + ',' + Math.round(m.y)).join(' ')}; the strip begins at ${Math.round(strip)} of ${u.box[1]} px)`);
  await P.tap('#unf-next'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us(); st = await state(P);
  ok(u.stop === 'pattern' && u.j === 1 && u.shown === u.copies && u.copies === 23 && u.layers >= 2 && !u.nextQuiet && u.frame.r > 2 * u.home.r && /[&]unf=1(&|$)/.test(st.address), 'the key on lays the copies down layer by layer, the eye backing away to hold them: the pattern; the key stays lit, to tile again', `(${u.copies} copies in ${u.layers} layers; the frame ${(u.frame.r / u.home.r).toFixed(2)} times the figure's own)`);
  { // (back is the rail's: a drag from its right end to its left)
    const rb = await P.evaluate(() => { const b = document.getElementById('unf-scrub').getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2 }; });
    await P.mouse.move(rb.r - 9, rb.y); await P.mouse.down(); for (let k = 1; k <= 12; k++) { await P.mouse.move(rb.r - 9 - (rb.r - rb.l + 20) * k / 12, rb.y); await waitFrames(P, 1); } await P.mouse.up(); await waitFrames(P, 4);
  }
  await landed(); st = await state(P);
  g = await gvLay(P, 'unf'); u = g.view;
  ok(u.stop === 'surface' && u.j === 0 && u.t === 1 && u.w === 0 && u.next === 'Unfold' && u.shown <= 1 && u.page === 1 && u.guest === 0 && same(u.frame, u.home) && g.under === '|' && /[&]unf=0(&|$)/.test(st.address), 'a drag of the rail to its left end takes it all the way back: the copies gather, the tile folds, the sheet closes, and it is the page\'s own figure again in its own frame', `(${st.address})`);

  // -- the rail stands anywhere; in the first leg both pictures are seen by one eye
  await P.evaluate(() => window.orbiflow.unfold.to(0.25)); await waitFrames(P, 3); u = await us();
  let q = await P.evaluate(() => { const r = document.getElementById('unf-range'); return { v: +r.value, max: +r.max, p: getComputedStyle(document.getElementById('unf-scrub')).getPropertyValue('--p').trim() }; });
  ok(Math.abs(u.j - 0.25) < 1e-6 && u.w === 1 && u.t > 0.3 && u.t < 0.95 && !u.playing && u.stop === null && Math.abs(q.v / q.max - 0.25) < 0.002 && u.nonFinite === 0 && u.page === 0 && u.guest === 1, 'the rail stands anywhere between: here the sheet part open', `(the range at ${q.v} of ${q.max}, --p ${q.p}; the fold at ${u.t.toFixed(2)})`);
  await P.evaluate(() => { const v = window.orbiflow.unfold.state(); window.orbiflow.unfold.to(v.a * v.lam * 0.2); }); await waitFrames(P, 3); u = await us();
  let off = await eye();
  ok(Math.abs(u.w - 0.2) < 0.01 && u.t === 1 && u.page > 0.3 && u.guest > 0.3 && off < 0.012 * Math.min(u.box[0], u.box[1]), 'a fifth of the way through the first leg both pictures are in the box, and one eye sees both: a point of the sheet falls where the Surface\'s own camera sees the point of the page\'s space it lies on (within a hundredth of the box: the two cameras\' angles differ by a fortieth, so they agree on the plane through the middle and by that much off it)', `(the page's figure at ${u.page.toFixed(2)}, the sheet at ${u.guest.toFixed(2)}; ${off.toFixed(2)} px apart at most, in a box of ${Math.min(u.box[0], u.box[1])})`);

  // -- the question mark
  await P.tap('#unf-help'); await waitFrames(P, 2);
  let h = await gvNote(P, 'unf');
  ok(h.exp === 'true' && h.ctl === 'unf-pop' && h.role === 'note' && /Unfold/.test(h.name) && h.inBox && h.above && !h.scrolls && h.focus === 'unf-pop' && h.help && h.paras === 2 && h.text.split(/\s+/).length <= 34 && /folded shut/.test(h.text) && /opens the seams into one flat tile/.test(h.text) && /copies make the pattern/.test(h.text) && !/mirror/.test(h.text), 'the small question mark on the strip opens a note in the box, above the strip, that says in two lines what Unfold does (his note of 15:39: "have a little question mark where people can click to figure out what the ... functionality actually doing"; under thirty words since his note of Fri 11 Dec 2026, 20:37: "too wordy ... at least three times shorter"); the note takes the keyboard, and on a phone it fits without scrolling', `(${h.w} by ${h.h} px; "${h.text.slice(0, 70)}…")`);
  await P.keyboard.press('Escape'); await waitFrames(P, 2);
  h = await gvNote(P, 'unf');
  const esc1 = h.open && !h.help && h.hidden && h.exp === 'false' && h.focus === 'unf-help';
  await P.tap('#unf-help'); await waitFrames(P, 2);
  await P.touchscreen.tap(g.stage.left + g.stage.w / 2, g.stage.top + 20); await waitFrames(P, 2);
  h = await gvNote(P, 'unf');
  ok(esc1 && h.open && !h.help && h.hidden && h.exp === 'false', 'Escape shuts the note and only the note (the view stays, the keyboard back on the question mark), and so does a tap anywhere outside it');

  // -- shut by the key that opened it, or by Escape
  await P.evaluate(() => window.orbiflow.unfold.to(0.5)); await waitFrames(P, 2);
  const shut = await P.evaluate(() => { const el = (id) => document.getElementById(id); el('unf-open').click(); const v = window.orbiflow.unfold.state(), root = el('unfview'); return { open: v.open, closing: v.closing, hidden: root.hidden, mark: root.dataset.closing || '', strip: getComputedStyle(el('unf-nav')).display, pressed: el('unf-open').getAttribute('aria-pressed'), guest: el('stage3').dataset.guest || '' }; });
  await P.waitForFunction(() => document.getElementById('unfview').hidden, null, { timeout: 5000 }); await waitFrames(P, 2);
  const after = await P.evaluate(() => { const el = (id) => document.getElementById(id); return { ops: [el('c3').style.opacity, el('labels3').style.opacity, el('unfc').style.opacity, el('unf-labels').style.opacity].join('|'), closing: window.orbiflow.unfold.state().closing, address: window.orbiflow.state().address, main: window.orbiflow.state().main }; });
  ok(!shut.open && shut.closing && !shut.hidden && shut.mark === '1' && shut.strip === 'none' && shut.pressed === 'false' && shut.guest === '' && after.ops === '|||' && !after.closing && !/unf=/.test(after.address) && after.main === 'surface', 'the key that opened it shuts it: the strip goes at once, the sheet fades as the page\'s figure comes back (never at a stroke), and the page is as it was', `(${after.address})`);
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
  ok(u.open && u.id === 'xx' && u.stop === 'tile' && !u.playing && !u.holding && u.plays === 0 && u.dark && u.shape === 'Klein bottle' && u.lead === 'bottle' && u.page === 0 && u.guest === 1 && gvInBox(g) && gvStrip(g), 'an address may name the place (unf=0.5: the Klein bottle\'s flat tile), and then nothing plays by itself; by night, on a desk, it is in the same box with the same strip', `(${(await state(P)).address}; the box ${Math.round(g.root.w)} by ${Math.round(g.root.h)} px)`);
  await P.keyboard.press('ArrowLeft'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us();
  const home = u.stop === 'surface' && u.j === 0 && u.page === 1 && u.guest === 0 && u.words === 'The surface.';
  await P.evaluate(() => { const v = window.orbiflow.unfold.state(); window.orbiflow.unfold.to(v.a * v.lam); }); await waitFrames(P, 3); u = await us();
  ok(home && u.w === 1 && u.t === 1 && u.page === 0 && u.guest === 1 && /sewn through the wall/.test(u.words), 'the left arrow folds it all the way, to the page\'s own figure; and where the sheet is closed a reader hears that the Klein bottle\'s ends are sewn through the wall', `("${u.words}")`);
  await P.keyboard.press('ArrowRight'); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await P.waitForTimeout(500);
  await P.keyboard.press(' '); await waitFrames(P, 3); u = await us();
  const paused = u.j;
  await P.waitForTimeout(300);
  ok(!u.playing && paused > u.a * u.lam + 1e-4 && paused < 0.5 && Math.abs((await us()).j - paused) < 1e-9, 'the right arrow unfolds it, and the space bar holds it where it is', `(at ${paused.toFixed(3)})`);
  await P.keyboard.press(' '); await P.waitForFunction(() => window.orbiflow.unfold.state().playing); await landed(); u = await us();
  ok(u.stop === 'tile' && Math.abs(u.j - 0.5) < 1e-6, 'and lets it go on, to the tile');

  // -- a hand on the picture is a hand on the Surface's own camera
  const stillEye = async () => { let was = ''; for (let i = 0; i < 40; i++) { const now = JSON.stringify(await P.evaluate(() => [window.orbiflow.unfold.state().view, window.orbiflow.unfold.probe([0.5, 0.1, 0.2]).screen])); if (now === was) return true; was = now; await P.waitForTimeout(150); } return false; };
  const spot = () => P.evaluate(() => window.orbiflow.unfold.probe([0.5, 0.1, 0.2]).screen);
  const before = await us(), p0 = await spot(), sb = g.stage, cx = sb.left + sb.w / 2, cy = sb.top + sb.h / 2 - 50;
  // (the sheet stands over the figure here, opaque: the stage is veiled, its eye goes on and nothing of the figure is drawn)
  const veilNow = () => P.evaluate(() => ({ v: window.orbiflow.stage.veiled ? window.orbiflow.stage.veiled() : { on: false, frames: 0 }, d: window.orbiflow.stage.blurInfo().draws }));
  const v0 = await veilNow();
  await P.mouse.move(cx, cy); await P.mouse.down();
  for (let i = 1; i <= 12; i++) await P.mouse.move(cx + 9 * i, cy + 3 * i);
  await P.mouse.up(); await stillEye();
  const turned = await us(), p1 = await spot(), v1 = await veilNow();
  await P.click('#reset2'); await stillEye();   // (the row's arrow is the figure's since his note of Fri 11 Dec 2026, 16:40)
  const p2 = await spot();
  ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 20 && JSON.stringify(turned.view) !== JSON.stringify(before.view) && Math.abs(turned.j - before.j) < 1e-12 && !turned.playing && Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) < 2, 'a drag on the picture turns it: the hand is on the Surface\'s own camera, which the sheet is seen through (the journey stays where it is); the Surface\'s round arrow puts the eye back', `(a point of the tile moved ${Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(0)} px, and came back to within ${Math.hypot(p2[0] - p0[0], p2[1] - p0[1]).toFixed(2)})`);
  // (the other session's saving of Wed 9 Dec 2026, ace76304, kept: it had stopped the stage altogether there, and the sheet, seen through the stage's camera, stood still under the hand)
  ok(v0.v.on && v1.v.on && v1.v.frames - v0.v.frames >= 5 && v1.d === v0.d, 'while the sheet stands over the figure the figure is not drawn: the stage has its turns, its eye going on under the hand, and draws nothing of what is not seen', `(${v1.v.frames - v0.v.frames} turns of the stage, ${v1.d - v0.d} drawings of the figure)`);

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
  // (since his note of Wed 9 Dec 2026, 11:54, the scissors' key is away while Unfold is open: "When I'm doing the
  //  tiling and folding, the cutting thing should be turned off". The scissors put on by the page itself, as an
  //  address that names a cut does, still shut the view and take the box)
  const keyAway = await P.evaluate(() => getComputedStyle(document.getElementById('dec')).display === 'none');
  await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3);
  const cut = await who(), c1 = await gvCorner(P);
  const keyBack = await P.evaluate(() => getComputedStyle(document.getElementById('dec')).display !== 'none');
  await P.evaluate(() => window.orbiflow.unfold.open(0.5)); await waitFrames(P, 2);
  const again = await who();
  ok(keyAway && keyBack && !cut.unf && cut.dec === '1' && !/unf=/.test(cut.address) && !c1.unf && again.unf && again.dec === '0' && again.main === 'surface', 'the scissors\' key is away while it is open; the scissors put on by the page shut it and take the box (with them on the key is not on the figure), and their key is there again; a view that is opened puts the scissors away', `(${again.address})`);
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
