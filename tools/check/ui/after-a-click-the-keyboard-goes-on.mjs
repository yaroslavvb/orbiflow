import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';

// A browser leaves the keyboard on the key that a hand has pressed. Until Wed 30 Dec 2026 Space pressed that key once more (the list opened again, the whole screen went), after a slider was drawn no key did anything until the picture was
// clicked, Escape did not reach the board of the drawings after a drag on the model, and the first key after any drag put a frame round the whole window that stayed. A pass over the live page found them (Hub #664). Here they are with a real
// mouse, a finger and the Tab key; over all that can be pressed in every state of the page: test/keys-after-a-press.test.js, in Node.
const SWIRLS = 'k=632&print=clocks&dec=0', DRAW = 'k=632&print=draw&dec=0', SURFACE = 'k=oo&print=clocks&tab=surface&dec=0', CUT = 'k=oo&print=clocks&dec=1';
/** What is pressed, one thing after another: of each kind of key one, on the bar, in the lists and the cards, on the picture and in the strips. */
const PRESSES = {
  'the key of the prints, its list up': [SWIRLS, ['#print-pick']],
  'a print of that list': [SWIRLS, ['#print-pick', '#print-menu [data-print="jets"]']],
  'a view of its list': [SWIRLS, ['#views-key', '#views-rows [data-view="riemann"]']],
  'the middle key': [SWIRLS, ['#reset2']],
  'the frame meter': [SWIRLS, ['#fps-meter']],
  'the whole screen': [SWIRLS, ['#full-btn']],
  'a color of Time + Color': [SWIRLS, ['#print-tc', '#tc-pop [data-act="col"][data-val="1"]']],
  'the pencil': ['k=632&print=jets&dec=0', ['#draw-btn']],
  'the tab of the pattern': [SWIRLS, ['#tab-pattern']],
  'an ink of the drawing bar': [DRAW, ['#draw-bar [data-tool="pen"]', '#draw-bar [data-ink="c1"]']],
  'the key of Unfold\'s strip': [SURFACE, ['#unf-open', '#unf-next']],
};
/** What is drawn along, and what brings it up. */
const SLIDERS = {
  'the Length of a cut': [CUT, null, '#cards .card[data-open="1"] input[id^="len"]'],
  'the pace in Play\'s card': [SWIRLS, () => window.orbiflow.path.open(), '#path-rate'],
  'Unfold\'s own': [SURFACE, () => window.orbiflow.unfold.open(), '#unf-range'],
};

/** One of his screens. (Nothing here is judged by its pixels, and with one of them to a CSS px it is drawn in a quarter of the time.) */
const screenOf = (id) => ({ ...contextOf(pick(id)[0]), deviceScaleFactor: 1 });
const read = (page) => page.evaluate(() => {
  const o = window.orbiflow, s = o.state(), u = o.unfold.state(), at = document.activeElement;
  return { sig: s.sig, print: s.print, full: !!s.full, held: !!s.printPaused, marks: s.marksOn, zoom: s.zoom, eye: o.stage.view.zoom, unf: !!u.open, runs: !!u.playing, on: at.id || at.className || at.localName, clicks: window.clicked?.length ?? 0,
    up: ['print-menu', 'views-note', 'tc-pop', 'path-pop', 'centre-pop', 'sv-board'].filter((id) => !document.getElementById(id).hidden).join() };
});
/** The page as `hash` has it, with nothing up and nothing held. */
async function fresh(page, hash) {
  if ((await read(page)).full) await page.keyboard.press('Escape');
  await page.evaluate((h) => {
    const o = window.orbiflow;
    o.path.close(); o.tcCard(false); o.surfaceViews.close(); o.unfold.close(); o.goOn(false); o.setPrintPaused(false);
    document.activeElement?.blur(); location.hash = h;
  }, `${hash}&marks=0`);
  await rest(page);
}
const key = async (page, k, frames = 4) => { await page.keyboard.press(k); await waitFrames(page, frames); };
/** A hand of the device: a press on what a selector finds, and a way along it (or over the picture), as the browser itself tells of a mouse or of a finger. (The page's clicks are counted from here on.) */
async function handOn(page, touch) {
  await page.evaluate(() => { window.clicked = []; document.addEventListener('click', (ev) => window.clicked.push(ev.target.id || ev.target.localName), true); });
  const cdp = touch ? await page.context().newCDPSession(page) : null, finger = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
  const drag = async (a, b) => {
    if (!touch) { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 6 }); await waitFrames(page, 2); await page.mouse.up(); await waitFrames(page, 4); return; }
    await finger('touchStart', a); await waitFrames(page, 2);
    for (let i = 1; i <= 6; i++) { await finger('touchMove', [a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6]); await waitFrames(page, 1); }
    await finger('touchEnd'); await waitFrames(page, 4);
  };
  const along = async (q, from, to) => { const r = await page.locator(q).first().boundingBox(), y = r.y + r.height / 2; await drag([r.x + from * r.width, y], [r.x + to * r.width, y]); };
  // (a finger's click comes a while after it: what follows waits for it)
  const press = async (q) => { const n = await page.evaluate(() => window.clicked.length), at = page.locator(q).first(); await (touch ? at.tap() : at.click()); await page.waitForFunction((was) => window.clicked.length > was, n, { timeout: 5000 }).catch(() => {}); await waitFrames(page, 8); };
  return { press, drag, along };
}
/** The Tab key, until it stands on `id`. */
const tabTo = async (page, id) => { for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); if ((await read(page)).on === id) return true; } return false; };

section('his note of Sat 12 Dec 2026, 17:24 ("basically, space is there to pause things"): after a click or a tap on a key Space pauses what is in front, and presses nothing', async () => {
  const err0 = errors.length;
  const tour = async (id) => {
    const { ctx, page } = await openBare(screenOf(id), SWIRLS), hand = await handOn(page, pick(id)[0].touch), bad = [];
    for (const [name, [hash, presses]] of Object.entries(PRESSES)) {
      await fresh(page, hash);
      for (const q of presses) await hand.press(q);
      const a = await read(page); await key(page, 'Space'); const b = await read(page), did = a.unf ? a.runs !== b.runs : a.held !== b.held;
      if (!did || b.clicks !== a.clicks || a.up !== b.up || a.full !== b.full || a.sig !== b.sig || a.print !== b.print) bad.push(`${name} (the keyboard on ${a.on}): ${JSON.stringify(a)} then ${JSON.stringify(b)}`);
    }
    // (for a sixth of a second after a tap Chrome has the key lit, and presses a lit key as Space comes up)
    if (pick(id)[0].touch) {
      await fresh(page, SWIRLS); const n = (await read(page)).clicks;
      await page.locator('#reset2').tap(); await page.keyboard.press('Space'); await waitFrames(page, 24);
      const b = await read(page); if (b.clicks !== n + 1 || !b.held) bad.push(`Space at once after a tap on the middle key: ${b.clicks - n} clicks, held ${b.held}`);
    }
    await ctx.close();
    return bad;
  };
  /** By the Tab key a key has Space, as whoever goes about by the keyboard expects; and once a hand has pressed anything it is the page's again. */
  const byTab = async () => {
    const { ctx, page } = await openBare(screenOf('laptop'), SWIRLS);
    const there = await tabTo(page, 'print-pick'); await key(page, 'Space', 8); const a = await read(page);
    await key(page, 'Escape', 8); await key(page, 'ArrowDown', 8); await key(page, 'ArrowDown'); await key(page, 'Enter', 12); const b = await read(page);
    await fresh(page, SWIRLS); await page.click('#print-pick'); await key(page, 'ArrowDown'); await key(page, 'ArrowDown'); const c = await read(page); await key(page, 'Space', 12); const d = await read(page);
    await ctx.close();
    return { there, up: a.up, chosen: b.print, along: c.on, line: d.print };
  };
  const [mouse, finger, tab] = await Promise.all([tour('laptop'), tour('ipad-chrome'), byTab()]), n = Object.keys(PRESSES).length;
  ok(!mouse.length, `the laptop: after a click on each of ${n} kinds of key Space pauses what is in front, or goes on with it, and presses nothing`, mouse.slice(0, 3).join(' | '));
  ok(!finger.length, `the iPad: so it is after a tap on each of the ${n}`, finger.slice(0, 3).join(' | '));
  ok(tab.there && tab.up === 'print-menu' && tab.chosen !== 'clocks', 'a key that the Tab key has gone to is still pressed by Space, and a line of its list by Enter', JSON.stringify(tab));
  ok(tab.line !== 'clocks', 'and where an arrow has gone along a list that was opened by a click, Space chooses the line that it stands on', JSON.stringify(tab));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 18);

section('after a slider was drawn G, + and 0 do what they say, and the slider keeps the arrows', async () => {
  const err0 = errors.length;
  const tour = async (id) => {
    const { ctx, page } = await openBare(screenOf(id), SWIRLS), { touch } = pick(id)[0], hand = await handOn(page, touch), all = [];
    for (const [name, [hash, open, slider]] of Object.entries(SLIDERS)) {
      await fresh(page, hash); if (open) { await page.evaluate(open); await waitFrames(page, 30); }
      const at = () => page.evaluate((q) => document.querySelector(q).value, slider), first = await at(), bad = [];
      await hand.along(slider, 0.4, 0.55); const a = await read(page), was = await at(), near = (r) => r.zoom * r.eye;      // (past the middle of Unfold the pattern has the hand, and + brings that nearer)
      await key(page, 'g'); const g = await read(page); await key(page, '+', 30); const plus = await read(page); await key(page, '0', 50); const zero = await read(page), still = await at();
      if (was === first || still !== was) bad.push(`the hand has drawn it from ${first} to ${was}, and the keys to ${still}`);
      // (G is for a pattern in sight: Unfold has one at its end alone)
      if (g.marks === a.marks && !a.unf) bad.push('G does nothing');
      if (!(near(plus) > near(g) + 0.01)) bad.push(`+ does nothing (${near(g)} then ${near(plus)})`);
      if (!(near(zero) < near(plus) - 0.01)) bad.push('0 does nothing');
      // (a finger that has drawn a Length leaves the keyboard on nothing: then the arrow is the page's)
      if (/^(len2|path-rate|unf-range)$/.test(a.on)) { await key(page, 'ArrowRight', 6); const moved = await at(), end = await read(page); if (moved === still || end.sig !== a.sig) bad.push(`the arrow is not the slider's (${still} then ${moved}; ${a.sig} then ${end.sig})`); } else if (!touch) bad.push(`the keyboard is on ${a.on}`);
      if (bad.length) all.push(`${name}: ${bad.join(', ')}`);
    }
    await ctx.close();
    return all;
  };
  const [mouse, finger] = await Promise.all([tour('laptop'), tour('ipad-chrome')]), names = Object.keys(SLIDERS).join(', ');
  ok(!mouse.length, `the laptop, by a mouse: ${names}`, mouse.join(' | '));
  ok(!finger.length, `the iPad, by a finger: ${names}`, finger.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 12);

section('after a drag on the model Escape reaches the board of the drawings and what its star tells; and no frame stands round the window: the Tab key alone puts a ring round the picture that has the keyboard, and the next press takes it away', async () => {
  const err0 = errors.length;
  /** Has the canvas a frame of its own, and is there a ring round the middle of its picture? */
  const marked = (page, id) => page.evaluate((q) => {
    const e = document.getElementById(q), own = getComputedStyle(e), s = getComputedStyle(e.parentElement, '::after'), r = e.parentElement.getBoundingClientRect(), rung = s.content !== 'none' && (s.boxShadow !== 'none' || (s.borderTopStyle === 'solid' && parseFloat(s.borderTopWidth) >= 2));
    return { on: document.activeElement === e, frame: own.outlineStyle !== 'none' && parseFloat(own.outlineWidth) > 0 || s.outlineStyle !== 'none', ring: rung, inside: rung && parseFloat(s.width) < r.width && parseFloat(s.height) < r.height && Math.abs(parseFloat(s.width) - parseFloat(s.height)) < 1 };
  }, id);
  const tour = async (id) => {
    const device = pick(id)[0], { ctx, page } = await openBare(screenOf(id), `${SURFACE}&sv=jacobs_ladder`), hand = await handOn(page, device.touch), bad = [];
    const middle = (q) => page.evaluate((x) => { const r = document.getElementById(x).getBoundingClientRect(); return [r.x + 0.3 * r.width, r.y + 0.6 * r.height]; }, q);
    const over = async (q) => { const [x, y] = await middle(q); await hand.drag([x, y], [x + 60, y + 10]); };
    const up = () => page.evaluate(() => [!document.getElementById('sv-board').hidden, document.getElementById('sv-star').getAttribute('aria-expanded') === 'true']);
    await rest(page);
    await hand.press('#sv-key'); await over('c3'); const [there] = await up(); await key(page, 'Escape'); const [stays] = await up();
    if (!there || stays) bad.push(`the board: up ${there} after the drag, ${stays} after Escape`);
    // (a press beside the star puts its words away by itself: only the keyboard can be elsewhere while they stand)
    await hand.press('#sv-star'); const [, tells] = await up(); await page.evaluate(() => document.getElementById('c3').focus()); await key(page, 'Escape'); const [, told] = await up();
    if (!tells || told) bad.push(`the star: ${tells}, then ${told}`);
    for (const [hash, canvas, open] of [[SURFACE, 'c3', null], ['k=3333&print=commas&dec=0', 'p2', null], ['k=o&print=clocks&tab=surface&dec=0', 'zipc', () => window.orbiflow.zip.open()]]) {
      await fresh(page, hash); if (open) { await page.evaluate(open); await waitFrames(page, 20); }
      await over(canvas); await key(page, 'Shift'); await key(page, 'g'); const dragged = await marked(page, canvas);
      // (a finger's drag gives the keyboard to nothing in some browsers: then there is nothing to mark)
      if (dragged.frame || dragged.ring) bad.push(`${canvas}: marked after a drag and a key, ${JSON.stringify(dragged)}`);
      if (device.touch) continue;
      const came = await tabTo(page, canvas), tabbed = await marked(page, canvas);
      if (!came || tabbed.frame || !tabbed.inside) bad.push(`${canvas}: by the Tab key ${came}, ${JSON.stringify(tabbed)}`);
      await over(canvas); const after = await marked(page, canvas); await key(page, 'g'); const later = await marked(page, canvas);
      if (after.ring || after.frame || later.ring || later.frame) bad.push(`${canvas}: marked still after the next drag, ${JSON.stringify([after, later])}`);
    }
    await ctx.close();
    return bad;
  };
  /** With the scissors on the pane stands beside the controls and the other picture is a small pane among them, and in Spacesheep's frame on the laptop neither is as wide as it is high: until later that day the ring's sides lay beyond them, and two lines were left, all along the top and the foot. */
  const narrow = async () => {
    const { ctx, page } = await openBare(screenOf('laptop-frame'), 'k=3333&print=commas&dec=1'), all = {};
    for (const [name, hash, canvas] of [['the pane', 'k=3333&print=commas&dec=1', 'p2'], ['the small one', 'k=oo&print=clocks&dec=1', 'c3']]) {
      await fresh(page, hash); const came = await tabTo(page, canvas); all[name] = { came, ...(await marked(page, canvas)) };
      // (where the system has the browser draw in a few strong colors of its own, shadows go)
      await page.emulateMedia({ forcedColors: 'active' }); all[name].strong = (await marked(page, canvas)).inside; await page.emulateMedia({ forcedColors: 'none' });
    }
    await ctx.close();
    return all;
  };
  const [mouse, finger, beside] = await Promise.all([tour('laptop'), tour('ipad-chrome'), narrow()]);
  ok(!mouse.length, 'the laptop, by a mouse: the figure, the Commas and the patch of Zip it up', mouse.join(' | '));
  for (const [name, it] of Object.entries(beside)) ok(it.came && it.inside && !it.frame && it.strong, `the laptop in Spacesheep's frame, with the scissors on, ${name}: the ring stands whole in it, and in a browser that draws in strong colors alone too`, JSON.stringify(it));
  ok(!finger.length, 'the iPad, by a finger', finger.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 19);
