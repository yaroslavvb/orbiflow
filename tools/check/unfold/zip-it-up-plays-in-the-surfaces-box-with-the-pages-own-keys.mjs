import { section, errors, ok, waitFrames, open, state, mainTab, rest, inPoly, layOf } from '../harness.mjs';
import { gvInBox } from '../helpers/gv-in-box.mjs';
import { gvLay } from '../helpers/gv-lay.mjs';
import { GV_PHONE } from '../helpers/gv-phone.mjs';
import { gvStrip } from '../helpers/gv-strip.mjs';

const GV_GRAY = 'rgb(138, 138, 148)';                                       // (zipview.js GRAY: two pieces brought together)
// (Since his notes of Mon 14 Dec 2026, 10:00 and 15:12, one key carries Unfold and Zip it up, the zipper's strip has no
// key back and no question mark, and its last key is the switch to Unfold. This section opens the page with Zip it up
// chosen, `gk=zip`, and, as the harness does for every section, with the key's play kept to one step a press,
// `opt=zip.through:0`; the play through all the steps is read in the section of that day's notes.)
section('his note of Sun 6 Dec 2026, 15:39: Zip it up plays in the Surface\'s box with the page\'s own keys: one key on, the rail, and the switch to Unfold (o33, step by step)', async () => {
  const { ctx: xc, page: P } = await open(GV_PHONE, 'k=o33&tab=surface&gk=zip', true, true);
  await rest(P);
  const err0 = errors.length;
  const zs = () => P.evaluate(() => window.orbiflow.zip.state());
  const landed = async () => { await P.waitForFunction(() => !window.orbiflow.zip.state().busy, null, { timeout: 30000 }); await waitFrames(P, 2); };
  const zipHit = () => P.evaluate(() => { const b = document.getElementById('unf-open'), r = b.getBoundingClientRect(); if (!(r.width > 0) || r.right <= 0 || r.left >= innerWidth || getComputedStyle(b).visibility === 'hidden') return false; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === b || b.contains(h)); });
  let g = await P.evaluate(() => { const b = document.getElementById('unf-open'), r = b.getBoundingClientRect(), s = document.getElementById('stage3').getBoundingClientRect(); return { kind: b.dataset.kind || '', right: s.right - r.right, on: r.left >= s.left && r.right <= s.right && r.top >= s.top && r.bottom <= s.bottom, text: b.textContent.trim(), name: b.getAttribute('aria-label') || '', icon: !!b.querySelector('svg'), w: r.width, h: r.height, shut: document.getElementById('zipview').hidden, pressed: b.getAttribute('aria-pressed'), controls: b.getAttribute('aria-controls'), left: r.left - s.left, foot: s.bottom - r.bottom, top: r.top - s.top, says: getComputedStyle(b, '::before').content }; });
  ok(g.on && (await zipHit()) && g.text === '' && g.icon && /^Zip it up/.test(g.name) && g.h >= 32 && g.w >= 32 && g.says === '"Zip it up!"' && g.shut && g.pressed === 'false' && g.controls === 'unfview zipview' && g.kind === 'zip' && g.top < 16, 'under Surface, with Zip it up chosen, the one key on the figure, at its top, is the zipper, with its word beside it: "Zip it up!" (his note of Mon 21 Dec 2026, 12:19, has the key at the top say "Unfold!", "so that people know to click it"; the zipper stood alone from Sat 5 Dec, "Just the zipper icon is sufficient", when it was a second key); "Zip it up" is its name for a reader', `(${Math.round(g.w)} by ${Math.round(g.h)} px; "${g.name}")`);
  await mainTab(P, 'pattern');
  ok(!(await zipHit()), 'under Pattern it is not there');
  await mainTab(P, 'surface'); await rest(P);
  await P.tap('#unf-open'); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }); await waitFrames(P, 2);
  let z = await zs();
  const labs = () => P.evaluate(() => { const c = document.getElementById('zipc').getBoundingClientRect(); return [...document.getElementById('zip-labels').children].filter((x) => x.textContent && getComputedStyle(x).display !== 'none').map((x) => { const r = x.getBoundingClientRect(); return { t: x.textContent, x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top }; }); });
  const box = () => P.evaluate(() => { const r = document.getElementById('zipc').getBoundingClientRect(); return [r.width, r.height]; });
  g = await gvLay(P, 'zip');
  ok(z.open && z.pos === 0 && z.drawn && gvInBox(g) && g.hits.tab && g.hits.field && g.hits.reset && g.root.h > 300 && g.capAway && z.cap.trim().length > 20, 'it opens in the Surface\'s own box, in place of the figure (his note of Sun 6 Dec 2026, 15:39: "the interface doesn\'t look uniform with the rest of the application, so it needs to be redesigned"): no view over the screen, no title and no Close key, the page not held, and the rest of the page within reach as it was. No line of words is on the screen (his note, Thu 3 Dec 2026: "there is some text description, but the text is unnecessary. You can just drop it"): what each step does is kept, out of sight, for a screen reader', `(the box ${Math.round(g.root.w)} by ${Math.round(g.root.h)} px; left of the old view: ${g.gone.join(' ') || 'nothing'})`);
  ok(gvStrip(g) && g.words === '' && g.pressed === 'true' && g.keyKind === 'zip' && g.hits.key && g.guest === 'zip' && g.help === null && !!g.swap && g.hits.swap && !g.swapGray && /^Unfold instead/.test(g.swapName) && z.ticks.length === z.steps && z.ticks.slice(0, z.pre).every((c) => c === GV_GRAY) && z.ticks.slice(z.pre).every((c) => /^rgb\(/.test(c) && c !== GV_GRAY) && new Set(z.ticks.slice(z.pre)).size >= 3 && z.rail && z.rail.max === 6 && z.rail.value === 0 && /^0 of 6 /.test(z.rail.text), 'one strip at the foot of the box, the same as Unfold\'s and made of the page\'s keys, in the same order (the survey of the live page, Sat 12 Dec 2026, item 6): a key on, a rail with a stop for each step in the colour of the pair it zips (gray: pieces brought together), and as its last key the switch to Unfold; no key back and no question mark (his note of Mon 14 Dec 2026, 15:12: "the question mark in the zip surface can be removed ... I don\'t need the reverse play button, just the forward"); no word on a key; the zipper stays where it is, pressed', `(the strip ${Math.round(g.nav.w)} by ${Math.round(g.nav.h)} px; stops: ${z.ticks.join(' ')}; "${z.rail ? z.rail.text : ''}")`);
  ok(z.phase === 'pieces' && z.pieces === 4 && z.apart === 3 && z.pre === 2 && z.steps === 6 && z.looks.length === 0 && z.pieceWords.join(' | ') === 'P P- c1 | Q Q- c2 | a b a- b- c3 | c1- c2- c3-' && /^Four pieces: the middle, and round it two wedges for the cone points and a five-sided piece for the handle\. First each is zipped to the middle, gray edge to gray edge\.$/.test(z.cap) && z.count === '0 of 6' && !g.off[0] && /^Zip /.test(g.names[0]) && z.nextDot === GV_GRAY && g.focus === 'zip-next', 'it opens on the pieces of o33: the middle, and round it two wedges and the handle\'s five-sided piece, nothing zipped yet', `(${z.pieceWords.join(' | ')})`);
  const wh = await box(); let lb = await labs();
  let lay = layOf(z.shapes, wh);
  ok(z.shapes.length === 4 && z.shapes.map((q) => q.length).join() === '3,3,5,3' && lay.overlaps === 0 && lay.inside && lay.gap >= 12, 'the pieces lie apart, all of them in the picture: two triangles and a five-sided piece round a triangle', `(the nearest two are ${lay.gap.toFixed(0)} px apart; the picture is ${wh.map(Math.round).join(' by ')})`);
  ok(lay.d(0, 1) < lay.d(0, 2) && lay.d(0, 1) < lay.d(1, 2) && lay.d(0, 3) < lay.d(0, 2) && lay.d(1, 3) < lay.d(1, 2) && lay.d(2, 3) < lay.d(0, 2), 'like pieces lie together and the middle between the kinds: the two wedges side by side, the handle\'s piece across the middle from them', `(wedge to wedge ${lay.d(0, 1).toFixed(0)} px, wedge to the handle's piece ${lay.d(0, 2).toFixed(0)} and ${lay.d(1, 2).toFixed(0)})`);
  ok(z.names.join(' ') === '3 3 o' && lb.length === 3 && lb.every((l, k) => inPoly([l.x, l.y], z.shapes[k]) && l.t === ['3', '3', 'o'][k]), 'each piece carries how the signature writes its feature (3, 3, o), and the middle no name', `(${lb.map((l) => l.t + ' at ' + Math.round(l.x) + ',' + Math.round(l.y)).join('; ')})`);
  const low = Math.max(...z.shapes.flat().map((q) => q[1])), stripTop = g.nav.top - g.root.top;
  ok(low < stripTop, 'and none of them lies under the strip', `(the lowest corner at ${Math.round(low)} px, the strip begins at ${Math.round(stripTop)})`);
  const more = await P.evaluate(() => ['zip-back', 'zip-help', 'zip-pop', 'zip-more'].filter((id) => document.getElementById(id)));
  ok(more.length === 0, 'the key back, the question mark and its note are not on the page any more; the note\'s link to the same patch in Classification of Surfaces went with the note', `(left of them: ${more.join(' ') || 'nothing'})`);
  let st = await state(P);
  ok(/[&]zip=0/.test(st.address), 'the address says the view is open', `(${st.address})`);
  await P.tap('#zip-next'); await P.waitForTimeout(300);
  z = await zs();
  ok(z.busy && z.plays === 1 && /^The wedges are zipped to the middle\./.test(z.cap), 'Zip brings the first kind to the middle, and says what it does as it begins', `(${z.cap.slice(0, 70)}…)`);
  await landed(); z = await zs(); st = await state(P);
  lay = layOf(z.shapes, wh);
  const onMiddle = (k) => { const a = z.shapes[k], mid = z.shapes[z.shapes.length - 1], near = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]) <= 1.5; return near(a[0], mid[k]) && near(a[a.length - 1], mid[(k + 1) % mid.length]); };
  ok(z.pos === 1 && !z.busy && z.phase === 'pieces' && z.apart === 1 && onMiddle(0) && onMiddle(1) && !onMiddle(2) && lay.inside && /[&]zip=1/.test(st.address) && (await P.evaluate(() => document.getElementById('zip-count').textContent)) === '1 of 6', 'it lands with the two wedges on the middle, gray edge on gray edge, and the handle\'s piece still apart', `(${z.cap.slice(0, 60)}…)`);
  await P.tap('#zip-next'); await P.waitForTimeout(300);
  z = await zs();
  ok(z.busy && z.plays === 2 && /^The five-sided piece is zipped to the middle\./.test(z.cap), 'the next press brings the handle\'s piece');
  await landed(); z = await zs(); st = await state(P); lb = await labs();
  g = await gvLay(P, 'zip');
  ok(z.pos === 2 && z.phase === 'patch' && z.word === 'P P- Q Q- a b a- b-' && z.looks.join() === 'poly' && z.picks === 8 && /^The five-sided piece is zipped to the middle\. .* Now it is one patch, a polygon with eight edges, to zip pair by pair\. The bold pair is next\.$/.test(z.cap) && g.capAway && z.cap.trim().length > 20 && z.nextDot === z.ticks[z.pre] && z.nextDot !== GV_GRAY && g.under === '0|0' && /[&]zip=2/.test(st.address), 'and the whole settles into the one patch of o33: an octagon, its edges in four pairs, the first pair next (a dot at the corner of the key has the colour of the pair it would zip: gray for the pieces); the Surface\'s own figure is out of sight under it', `(${z.word})`);
  ok(lb.length === 0 && z.names.length === 0 && !/[PQ]3/.test(z.cap), 'on the patch no edge is named: a pair is two edges of one colour');
  await P.tap('#zip-next'); await P.waitForTimeout(300);
  z = await zs();
  ok(z.busy && z.plays === 3 && /^First the patch is blown up into a ball/.test(z.cap), 'Zip plays the first zip, and says what it does as it begins');
  await landed(); z = await zs(); st = await state(P);
  ok(z.pos === 3 && !z.busy && z.looks.join() === 'ball' && z.picks === 6 && /[&]zip=3/.test(st.address), 'it lands one zip on: a ball with a hole, six edges left round its rim');
  await P.tap('#zip-next'); await P.waitForTimeout(200); await P.tap('#zip-next'); await P.waitForTimeout(200);
  z = await zs();
  ok(z.busy && z.plays === 5, 'a press while a zip is still in motion lands it and starts the next');
  await landed(); z = await zs();
  ok(z.pos === 5 && z.looks.join() === 'ball' && z.picks === 2, 'three zips on: two holes, an edge on the rim of each (the two ends of the handle)', `(${z.cap.slice(0, 60)}…)`);
  await P.tap('#zip-next'); await landed(); z = await zs();
  g = await gvLay(P, 'zip');
  ok(z.pos === 6 && z.done && z.picks === 0 && z.kinds.join() === 'cap,cap,cap,handle' && z.counts.length === 1 && z.counts[0].o === 1 && z.counts[0].star === 0 && g.off[0] && g.names[0] === 'All zipped' && g.words === '' && z.count === '6 of 6' && z.rail.value === 6 && z.nextDot === '' && /Nothing is left to zip\. A torus with two cone points of order 3\.$/.test(z.cap) && g.capAway, 'the last zip joins the two holes by the handle: a torus, nothing left to zip; the key on is gray and its name says so, and so do the words kept for a reader', `(${z.cap.slice(-70)})`);
  const plays0 = z.plays;
  await P.keyboard.press('ArrowLeft'); await P.waitForTimeout(250);
  z = await zs();
  ok(z.busy && z.plays === plays0 + 1, 'no key of the strip goes back (his note of Mon 14 Dec 2026, 15:12: "I don\'t need the reverse play button, just the forward"): a keyboard\'s left arrow still plays the last zip backwards, and the rail goes anywhere');
  await landed(); z = await zs();
  ok(z.pos === 5 && z.picks === 2 && !z.done, 'and lands one zip back');
  await P.keyboard.press('ArrowLeft'); await landed(); z = await zs();
  const afterLeft = z.pos;
  await P.keyboard.press('ArrowRight'); await landed(); z = await zs();
  ok(afterLeft === 4 && z.pos === 5, 'the arrow keys step back and forward');
  await P.evaluate(() => window.orbiflow.zip.to(2)); await landed();
  const plays1 = (await zs()).plays;
  await P.keyboard.press('ArrowLeft'); await P.waitForTimeout(300);
  z = await zs();
  const backBusy = z.busy && z.plays === plays1 + 1;
  await landed(); z = await zs(); lb = await labs();
  const back1 = z.pos === 1 && z.phase === 'pieces' && z.apart === 1 && lb.map((l) => l.t).join(' ') === '3 3 o' && /^The wedges are zipped to the middle\./.test(z.cap);
  await P.keyboard.press('ArrowLeft'); await landed(); z = await zs(); st = await state(P);
  lay = layOf(z.shapes, wh);
  g = await P.evaluate(() => ({ count: document.getElementById('zip-count').textContent }));
  ok(backBusy && back1 && z.pos === 0 && z.apart === 3 && lay.overlaps === 0 && lay.inside && g.count === '0 of 6' && /^Four pieces:/.test(z.cap) && /[&]zip=0/.test(st.address), 'the left arrow takes the patch apart again: first the handle\'s piece leaves the middle, then the wedges, and it is the pieces it opened on');
  await P.evaluate(() => window.orbiflow.zip.to(6)); await landed();
  await P.focus('#zip-kind'); await P.keyboard.press('Home'); await landed(); z = await zs();
  ok(z.pos === 0 && z.phase === 'pieces' && z.apart === 3 && z.looks.length === 0 && !z.busy, 'Home starts over: the pieces (the round arrow that did it went with the old view\'s head)');
  const tick = await P.evaluate(() => { const b = document.querySelectorAll('#zip-ticks > i')[3].getBoundingClientRect(), r = document.getElementById('zip-scrub').getBoundingClientRect(); return { x: b.left + b.width / 2, y: r.top + r.height / 2 }; });
  const plays2 = z.plays;
  await P.touchscreen.tap(tick.x, tick.y); await landed(); z = await zs(); st = await state(P);
  ok(z.pos === 4 && z.plays === plays2 && z.count === '4 of 6' && z.rail.value === 4 && /[&]zip=4/.test(st.address), 'a tap on the rail goes straight to the step whose stop it is, with no motion', `(${z.count}; ${st.address})`);
  await P.focus('#zip-kind'); await P.keyboard.press('End'); await landed(); z = await zs();
  ok(z.pos === 6 && z.done && z.plays === plays2, 'and End zips all of it');
  // -- the switch to the other view, and the key that opened this one
  const sides = async () => {
    const { unf, zip, chosen, address } = await P.evaluate(() => {
      const api = window.orbiflow, s = api.state();
      return { unf: api.unfold.state().open, zip: api.zip.state().open, chosen: s.guest.kind, address: s.address };
    });
    const g = await gvLay(P, unf ? 'unf' : 'zip');
    return { ...g, unf, zip, chosen, address, zipAt: unf ? g.swap?.left : g.key?.left, unfAt: unf ? g.key?.left : g.swap?.left };
  };
  const before = await sides();
  const fixed = (g) => g.zipAt < g.unfAt && Math.abs(g.zipAt - before.zipAt) <= 1 && Math.abs(g.unfAt - before.unfAt) <= 1;
  await P.tap('#zip-kind'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn; }); await waitFrames(P, 2);
  let h = await sides();
  ok(h.unf && !h.zip && h.keyKind === 'unf' && h.pressed === 'true' && h.chosen === 'unf' && !/[&]gk=/.test(h.address) && !/zip=/.test(h.address) && h.focus === 'unf-open' && fixed(h) && /^Zip it up instead/.test(h.swapName) && h.rail.w >= 60,
    'a tap on Unfold selects the sheet under the finger. The zipper stays on its left and the address drops the Zip choice.',
    `(Zip ${h.zipAt}, Unfold ${h.unfAt}, "${h.swapName}", ${h.address})`);
  await P.tap('#unf-kind'); await P.waitForFunction(() => { const v = window.orbiflow.zip.state(); return v.open && v.drawn && !v.busy; }); await waitFrames(P, 2);
  h = await sides();
  ok(!h.unf && h.zip && h.view.pos === 0 && h.keyKind === 'zip' && h.pressed === 'true' && h.chosen === 'zip' && /[&]gk=zip(&|$)/.test(h.address) && /[&]zip=0(&|$)/.test(h.address) && !/unf=/.test(h.address) && h.focus === 'unf-open' && fixed(h) && /^Unfold instead/.test(h.swapName),
    'a tap on Zip selects the zipper at its pieces without moving either icon. A link or reload keeps the choice.',
    `(Zip ${h.zipAt}, Unfold ${h.unfAt}, ${h.address})`);
  const shut = await P.evaluate(() => { const el = (id) => document.getElementById(id); el('unf-open').click(); const v = window.orbiflow.zip.state(), root = el('zipview'); return { open: v.open, closing: v.closing, hidden: root.hidden, strip: getComputedStyle(el('zip-nav')).display, pressed: el('unf-open').getAttribute('aria-pressed'), guest: el('stage3').dataset.guest || '' }; });
  await P.waitForFunction(() => document.getElementById('zipview').hidden, null, { timeout: 5000 }); await waitFrames(P, 2);
  const after = await P.evaluate(() => { const el = (id) => document.getElementById(id); return { ops: [el('c3').style.opacity, el('labels3').style.opacity, el('zip-stage').style.opacity].join('|'), closing: window.orbiflow.zip.state().closing, address: window.orbiflow.state().address, main: window.orbiflow.state().main }; });
  ok(!shut.open && shut.closing && !shut.hidden && shut.strip === 'none' && shut.pressed === 'false' && shut.guest === '' && after.ops === '||' && !after.closing && !/zip=/.test(after.address) && after.main === 'surface', 'the zipper shuts the view it opened: the strip goes at once, the patch fades as the Surface\'s figure comes back, and the page is as it was', `(${after.address})`);
  await P.tap('#unf-open'); await P.waitForFunction(() => { const v = window.orbiflow.zip.state(); return v.open && v.drawn && !v.busy; }); await waitFrames(P, 2);
  await P.keyboard.press('Escape'); await P.waitForFunction(() => document.getElementById('zipview').hidden); await waitFrames(P, 2);
  g = await P.evaluate(() => ({ hidden: document.getElementById('zipview').hidden, focus: document.activeElement && document.activeElement.id, cls: document.documentElement.classList.contains('zip-open') }));
  st = await state(P);
  ok(g.hidden && !g.cls && g.focus === 'unf-open' && !/zip=/.test(st.address) && st.main === 'surface', 'Escape closes it: the page is as it was, with the keyboard on the button it came from', `(${st.address})`);
  // (and with the keyboard elsewhere on the page, here on the Surface's round arrow, Escape is the page's own key: the
  // view hears only the keys pressed inside it)
  await P.tap('#unf-open'); await P.waitForFunction(() => { const v = window.orbiflow.zip.state(); return v.open && v.drawn && !v.busy; }); await waitFrames(P, 2);
  await P.focus('#reset2');
  const farEscAt = await P.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
  await P.keyboard.press('Escape');
  const farEscShut = await P.waitForFunction(() => document.getElementById('zipview').hidden, null, { timeout: 4000 }).then(() => true, () => false);
  st = await state(P);
  ok(farEscAt === 'reset2' && farEscShut && !/zip=/.test(st.address) && st.main === 'surface', 'and so it does with the keyboard elsewhere on the page (on the round arrow)', `(the keyboard on #${farEscAt}; ${farEscShut ? 'shut' : 'STILL OPEN'}; ${st.address})`);
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 26, { id: 'sec:5d3c7b680511' });   // (the id of the name it had while a question mark stood on the zipper's strip)
