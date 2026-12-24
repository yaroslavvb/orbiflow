import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { SPHERE_CHART } from '../helpers/sphere-chart.mjs';

// The view's card (src/view-pop.js): the views' key held. His typed ask of Sat 19 Dec 2026:
//   "design a menu that pops up on long-press on the perspective menu (halfsphere/band/etc), it's an in-depth dialogue
//    with many options for perspective and ways to customize it".
// The class: every screen of his times every hand that can hold a key (a mouse's hold and its right button, a finger's
// long press), on the key and on a line of its list; every geometry and every view of it for what the card holds; and
// every way a card of the page is put away (its key, Escape, a tap elsewhere, another card). A press is the list still.
const card = (P) => P.evaluate(() => window.orbiflow.viewCard.state());
/** The views the card has for a list's rows: the list's own, and beside them those that the card alone offers, by the page's own lists (src/chart.js, src/sphere-chart.js). */
const cardViews = (rows) => (rows.includes('disc') ? [...CHART.CHARTS_OFFERED, ...CHART.CHARTS_MORE]
  : rows.includes('globe') ? SPHERE_CHART.sphereChartsFor(rows.includes('projdisc') ? 'centro' : 'noncentro') : rows);
const list = (P) => P.evaluate(() => { const v = window.orbiflow.views(); return { open: v.open && !document.getElementById('views-note').hidden, now: v.now, rows: v.rows.map((r) => r.id) }; });
const addressOf = (P) => P.evaluate(() => window.orbiflow.state().address);
const rectOf = (P, sel) => P.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el || el.hidden) return null;
  const b = el.getBoundingClientRect();
  return { l: b.left, t: b.top, r: b.right, b: b.bottom };
}, sel);
async function press(P, sel, touch) { if (touch) await P.tap(sel); else await P.click(sel); await waitFrames(P, 6); }
async function hold(P, sel, touch, ms = 750) {
  const b = await P.locator(sel).boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (touch) {
    const cdp = await P.context().newCDPSession(P);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await P.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await P.mouse.move(x, y);
    await P.mouse.down();
    await P.waitForTimeout(ms);
    await P.mouse.up();
  }
  await waitFrames(P, 6);
}
/** A stroke over the picture from (x, y), by the screen's own hand. */
async function stroke(P, x, y, dx, dy, touch) {
  if (touch) {
    const cdp = await P.context().newCDPSession(P);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6, id: 1 }] }); await P.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await P.mouse.move(x, y);
    await P.mouse.down();
    await P.mouse.move(x + dx, y + dy, { steps: 6 });
    await P.mouse.up();
  }
}
/** A spot of the picture that the card and the keys do not cover. */
const freeSpot = (P) => P.evaluate(() => {
  const c = document.getElementById('c2').getBoundingClientRect();
  const pop = document.getElementById('view-pop');
  for (const [fx, fy] of [[0.25, 0.5], [0.5, 0.3], [0.3, 0.3], [0.5, 0.5], [0.2, 0.7]]) {
    const x = c.left + c.width * fx, y = c.top + c.height * fy;
    const at = document.elementFromPoint(x, y);
    if (!at || (pop && pop.contains(at)) || at.closest('button, a[href], input, [role="dialog"]')) continue;
    return { x, y };
  }
  return null;
});
/** Where the card stands: inside the window, over no key of the page, and on a narrow screen under the picture. */
const standing = (P) => P.evaluate(() => {
  const pop = document.getElementById('view-pop');
  if (!pop || pop.hidden) return null;
  const b = pop.getBoundingClientRect(), c = document.getElementById('c2').getBoundingClientRect();
  const over = [];
  for (const k of document.querySelectorAll('button, a[href], input, select')) {
    if (pop.contains(k) || k.closest('[hidden]')) continue;
    const r = k.getBoundingClientRect(), cs = getComputedStyle(k);
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
    if (r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1) {
      // (a key that is under the card and cannot be reached is a covered key; one inside a closed drawer is not there)
      const at = document.elementFromPoint((Math.max(r.left, b.left) + Math.min(r.right, b.right)) / 2, (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2);
      if (at && pop.contains(at)) over.push(k.id || k.className || k.tagName);
    }
  }
  const cut = Math.max(0, Math.min(b.right, c.right) - Math.max(b.left, c.left)) * Math.max(0, Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top));
  return {
    box: [b.left, b.top, b.right, b.bottom].map(Math.round), win: [innerWidth, innerHeight], over,
    inside: b.left >= -0.5 && b.top >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5,
    ofPicture: cut / Math.max(1, c.width * c.height), scrolls: pop.scrollHeight > pop.clientHeight + 1,
  };
});
/** The pattern's own points (cone points, mirrors' corners) where they stand on the screen, from the picture's middle: [name, dx, dy]. */
const pointsNow = (P) => P.evaluate(() => {
  const D = window.orbiflow.disc, sc = window.orbiflow.scene() || {};
  const pts = [];
  for (const c of sc.cones || []) if (c.p) pts.push(['c' + c.f, c.p]);
  for (const c of sc.corners || []) if (c.p && !c.ideal) pts.push(['k' + c.k, c.p]);
  for (const r of sc.rims || []) if (r.p) pts.push(['r' + r.f, r.p]);
  const mid = D.toScreen([0, 0, 1]);
  if (!mid) return null;
  return pts.map(([l, q]) => [l, D.toScreen(q)]).filter(([, at]) => at).map(([l, at]) => [l, at[0] - mid[0], at[1] - mid[1]]);
});
/**
 * How far the points `was`, turned by `a` about the middle (clockwise on the screen for a positive `a`: y grows
 * downward), stand from the points `now`, in px: the worst of the twelve nearest the middle (not the one at it), where
 * the pattern's points are far apart in every view, Klein's disc too.
 */
const misfit = (was, now, a) => {
  if (!was || !now) return Infinity;
  const co = Math.cos(a), si = Math.sin(a);
  const near = was.map(([l, x, y]) => [l, x, y, Math.hypot(x, y)]).filter((q) => q[3] >= 40).sort((p, q) => p[3] - q[3]).slice(0, 12);
  let worst = 0;
  for (const [l, x, y] of near) {
    const X = x * co - y * si, Y = x * si + y * co;
    let best = Infinity;
    for (const [m, u, v] of now) if (m === l) best = Math.min(best, Math.hypot(u - X, v - Y));
    worst = Math.max(worst, best);
  }
  return near.length >= 3 ? worst : Infinity;
};

section('his ask of Sat 19 Dec 2026: the views\' key held opens the view\'s card (the views, the zoom, the turn, the places), on every screen and by every hand; a press is the list still', async () => {
  const err0 = errors.length;

  // 1. The hands, at each of his screens: a press, a hold, the right button, a held line of the list; and each way out.
  const SCREENS = [['laptop'], ['laptop-frame-wide'], ['ipad-chrome'], ['ipad-frame'], ['pixel-10'], ['pixel-10-frame'], ['pixel-9'], ['pixel-10', 'side']];
  for (const [id, turn] of SCREENS) {
    const dev = pickDevices(id)[0], opts = contextOf(dev), touch = !!opts.hasTouch;
    if (turn === 'side') opts.viewport = { width: opts.viewport.height, height: opts.viewport.width };
    const narrow = opts.viewport.width < 560;
    const { ctx, page: P } = await openBare(opts, 'k=*642&print=jets');
    await rest(P).catch(() => {});
    const bad = [];
    const want = (cond, what, more) => { if (!cond) bad.push(what + (more === undefined ? '' : ': ' + (typeof more === 'string' ? more : JSON.stringify(more)))); };

    // (a press is the list, and a second press puts it away)
    await press(P, '#views-key', touch);
    let l = await list(P), c = await card(P);
    const rows = l.rows;
    want(l.open && !c.open && rows.length === 3, 'a press opens the list and no card', { list: l, card: c.open });
    await press(P, '#views-key', touch);
    l = await list(P);
    want(!l.open, 'a second press puts the list away', l);

    // (a hold is the card: not the list, and the finger's leaving the key is no press)
    await hold(P, '#views-key', touch);
    l = await list(P); c = await card(P);
    want(c.open && !l.open, 'a hold opens the card and not the list', { card: c.open, list: l.open });
    await P.waitForTimeout(500);
    l = await list(P); c = await card(P);
    want(c.open && !l.open, 'half a second after the hold the card is up and the list is not', { card: c.open, list: l.open });
    want(JSON.stringify(c.views.map((v) => v.id)) === JSON.stringify(cardViews(rows)) && c.views.every((v) => v.pic) && c.views.filter((v) => v.on).length === 1 && c.views.find((v) => v.on).id === 'disc',
      'the card has the list\'s views and its own beside them, each with its drawing, the one in front marked', c.views);
    want(c.turnShown && c.places.length === 3 && Math.abs(c.zoom - 1) < 1e-6 && c.zoomText === '1', 'it has the zoom at 1, the turn and the three places', { turn: c.turnShown, places: c.places, zoom: c.zoom, text: c.zoomText });
    want(await P.getAttribute('#views-key', 'aria-expanded') === 'true', 'its key says it is open');
    const st = await standing(P);
    want(!!st && st.inside && st.over.length === 0, 'the card stands inside the window, over no key', st);
    if (narrow) want(!!st && st.ofPicture < 0.02, 'on a phone the card is under the picture, which stays whole', st);
    else want(!!st && !st.scrolls, 'on a wide screen all of the card is in sight', st);

    // (held again, the key puts the card away; nothing else opens)
    await hold(P, '#views-key', touch);
    l = await list(P); c = await card(P);
    want(!c.open && !l.open, 'held again, the key puts the card away and opens no list', { card: c.open, list: l.open });

    // (the right button and the menu key, where there is a mouse: the card, and no menu of the browser's)
    if (!touch) {
      await P.evaluate(() => { window.__cm = []; window.addEventListener('contextmenu', (e) => window.__cm.push(e.defaultPrevented)); });
      await P.click('#views-key', { button: 'right' });
      await waitFrames(P, 6);
      c = await card(P); l = await list(P);
      want(c.open && !l.open, 'the right button opens the card', { card: c.open, list: l.open });
      await P.click('#views-key', { button: 'right' });
      await waitFrames(P, 6);
      c = await card(P);
      const cm = await P.evaluate(() => window.__cm);
      want(!c.open && cm.length === 2 && cm.every(Boolean), 'the right button again puts it away, and the browser\'s own menu comes neither time', { card: c.open, cm });
    }

    // (Escape puts it away and gives the key the keyboard back)
    await hold(P, '#views-key', touch);
    want((await card(P)).open, 'a hold opens it again');
    await P.keyboard.press('Escape');
    await waitFrames(P, 4);
    c = await card(P);
    const focus = await P.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
    want(!c.open && focus === 'views-key' && await P.getAttribute('#views-key', 'aria-expanded') === 'false', 'Escape puts it away and the key has the keyboard', { card: c.open, focus });

    // (a stroke over the picture leaves the card up and moves the picture; a tap there puts the card away)
    await P.evaluate(() => window.orbiflow.viewCard.open());
    await waitFrames(P, 4);
    const spot = await freeSpot(P);
    want(!!spot, 'a spot of the picture is free of the card');
    if (spot) {
      const a0 = await addressOf(P);
      await stroke(P, spot.x, spot.y, 64, 26, touch);
      await rest(P).catch(() => {});
      const a1 = await addressOf(P);
      c = await card(P);
      want(c.open && a1 !== a0, 'a stroke over the picture moves it and leaves the card up', { card: c.open, moved: a1 !== a0 });
      const spot2 = (await freeSpot(P)) || spot;
      if (touch) await P.touchscreen.tap(spot2.x, spot2.y); else await P.mouse.click(spot2.x, spot2.y);
      await P.waitForTimeout(500);
      c = await card(P);
      want(!c.open, 'a tap on the picture puts the card away', c.open);
    }

    // (a press on the key with the card up is the list, and the card goes)
    await P.evaluate(() => window.orbiflow.viewCard.open());
    await waitFrames(P, 4);
    await press(P, '#views-key', touch);
    l = await list(P); c = await card(P);
    want(l.open && !c.open, 'a press on the key with the card up opens the list and puts the card away', { list: l.open, card: c.open });

    // (a line of the list held: that view comes in front, and its card opens)
    if (!l.open) await press(P, '#views-key', touch);
    await hold(P, '#views-rows .views-row[data-view="log"]', touch);
    await rest(P).catch(() => {});
    l = await list(P); c = await card(P);
    const chart = await P.evaluate(() => window.orbiflow.state().chart);
    want(c.open && !l.open && chart === 'log' && c.now === 'log' && (c.views.find((v) => v.on) || {}).id === 'log',
      'a held line of the list puts its view in front and opens the card', { card: c.open, list: l.open, chart, now: c.now });

    // (no two cards: Play's card, Reload's list and Time + Color each put it away, and it puts each of them away)
    const others = [
      ['Play\'s card', () => window.orbiflow.path.open(), () => window.orbiflow.path.state().open],
      ['Reload\'s list', () => window.orbiflow.centre.open(), () => window.orbiflow.centre.state().open],
      ['Time + Color', () => window.orbiflow.tcCard('time'), () => window.orbiflow.tc().card.open],
    ];
    for (const [name, open, isOpen] of others) {
      await P.evaluate(() => window.orbiflow.viewCard.open());
      await waitFrames(P, 3);
      await P.evaluate(open);
      await waitFrames(P, 4);
      const got = { other: await P.evaluate(isOpen), card: (await card(P)).open };
      want(got.other && !got.card, name + ', opened, puts the view\'s card away', got);
      await P.evaluate(() => window.orbiflow.viewCard.open());
      await waitFrames(P, 4);
      const back = { other: await P.evaluate(isOpen), card: (await card(P)).open };
      want(!back.other && back.card, 'the view\'s card, opened, puts ' + name + ' away', back);
      await P.evaluate(() => window.orbiflow.viewCard.close());
    }

    // (with the Surface's tab in front the key is away, and so is its card)
    await P.evaluate(() => window.orbiflow.setMain('surface'));
    await waitFrames(P, 6);
    const both = await P.evaluate(() => { const k = document.getElementById('views-key'); const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(k).visibility !== 'hidden'; });
    if (!both) {
      await P.evaluate(() => window.orbiflow.viewCard.open());
      await waitFrames(P, 3);
      want(!(await card(P)).open, 'with the Surface in front and the views\' key away, the card does not open');
    }
    await ctx.close();
    ok(bad.length === 0, dev.name + (turn === 'side' ? ', on its side' : '') + ': a press is the list; a hold' + (touch ? '' : ', the right button') + ' and a held line of the list open the card, in its place; the key held again, Escape, a tap on the picture, the list and each other card put it away, and a stroke over the picture does not',
      bad.join('; '));
  }

  // 2. What the card holds, on each geometry and view: the list's own views, and only the rows that apply.
  const desk = contextOf(pickDevices('laptop')[0]);
  const HOLDS = [
    // [signature, view to put in front or '', turn, least places, the zoom's marks]
    ['*642', '', true, 3, [0.5, 1, 2, 4, 8]], ['*642', 'klein', true, 3, [0.5, 1, 2, 4, 8]], ['*642', 'band', false, 3, [1, 2, 4, 8]],
    ['3333', '', true, 1, [0.5, 1, 2, 4, 8]], ['oo', '', true, 0, [0.5, 1, 2, 4, 8]], ['23i', '', true, 1, [0.5, 1, 2, 4, 8]],
    ['532', '', true, 3, null], ['532', 'stereo', true, 3, null], ['532', 'peirce', null, 3, null], ['2*', '', true, 1, null], ['1', '', true, 0, null],
    ['2222', '', true, 1, null], ['*632', '', true, 3, null], ['2222', 'riemann', true, 1, null], ['22i', '', false, 1, null], ['22i', 'ring', true, 1, null], ['ii', '', false, 0, null],
  ];
  const holdBad = [], holdTold = [];
  for (const [sig, view, turn, least, marks] of HOLDS) {
    const { ctx, page: P } = await openBare(desk, 'k=' + encodeURIComponent(sig) + '&print=jets');
    await rest(P).catch(() => {});
    const name = sig + (view ? ' ' + view : '');
    if (view) { await P.evaluate((v) => window.orbiflow.setChart(v), view); await rest(P).catch(() => {}); }
    const keyThere = await P.evaluate(() => { const k = document.getElementById('views-key'); const r = k ? k.getBoundingClientRect() : null; return !!r && r.width > 0 && r.height > 0; });
    if (!keyThere) { holdBad.push(name + ': no views\' key'); await ctx.close(); continue; }
    await P.click('#views-key');
    await waitFrames(P, 6);
    const l = await list(P);
    await P.click('#views-key');
    await waitFrames(P, 4);
    await P.click('#views-key', { button: 'right' });
    await waitFrames(P, 6);
    const c = await card(P), st = await standing(P), reload = await P.evaluate(() => { window.orbiflow.centre.open(); const s = window.orbiflow.centre.state(); window.orbiflow.centre.close(); return s.items.map((x) => x.label); });
    const why = [];
    if (!c.open) why.push('the card did not open');
    if (view && c.now !== view) why.push('the view in front is ' + c.now);
    if (JSON.stringify(c.views.map((v) => v.id)) !== JSON.stringify(cardViews(l.rows)) || !c.views.every((v) => v.pic) || (c.views.find((v) => v.on) || {}).id !== l.now) why.push('its views ' + JSON.stringify(c.views) + ' are not the list\'s ' + JSON.stringify(l));
    if (turn !== null && c.turnShown !== turn) why.push('the turn is ' + (c.turnShown ? 'there' : 'away'));
    if (JSON.stringify(c.places.map((x) => x.label)) !== JSON.stringify(reload) || c.places.length < least) why.push('its places ' + JSON.stringify(c.places.map((x) => x.label)) + ' are not Reload\'s ' + JSON.stringify(reload));
    if (marks && JSON.stringify(c.detents) !== JSON.stringify(marks)) why.push('its zoom marks are ' + JSON.stringify(c.detents));
    if (!(c.zoom >= 2 ** c.min - 1e-6 && c.zoom <= 2 ** c.max + 1e-6) || Math.abs(2 ** c.slider - c.zoom) > 0.02 * c.zoom) why.push('its slider ' + c.slider + ' is not at the zoom ' + c.zoom);
    // (names and numbers, no sentence: principle 9)
    if (!/Zoom/.test(c.words) || !/Centre/.test(c.words) || !/Home/.test(c.words) || /[.!?](\s|$)/.test(c.words) || c.words.length > 90) why.push('its words: ' + c.words);
    if (!st || !st.inside || st.over.length || st.scrolls) why.push('where it stands: ' + JSON.stringify(st));
    if (why.length) holdBad.push(name + ': ' + why.join(', '));
    holdTold.push(name + ' ' + c.views.length + '/' + (c.turnShown ? 'turn' : 'no turn') + '/' + c.places.length);
    await ctx.close();
  }
  ok(holdBad.length === 0 && holdTold.length === HOLDS.length,
    'on a hyperbolic, a round and a flat surface, in each view tried, the card holds the list\'s own views with their drawings, the zoom, Reload\'s places, and the turn except on the band and a frieze\'s strip, which cannot turn; names and no sentence',
    holdBad.length ? holdBad.slice(0, 6).join(' | ') : '(' + holdTold.join(', ') + ')');

  // 3. What its controls do: the zoom, by a mark and by the slider, and the card follows a zoom made elsewhere.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=jets');
    await rest(P).catch(() => {});
    await P.click('#views-key', { button: 'right' });
    await waitFrames(P, 6);
    const zoomNow = async () => { await rest(P).catch(() => {}); await P.waitForTimeout(350); const s = await P.evaluate(() => window.orbiflow.state()); return { z: s.zoom, a: s.address, c: await card(P) }; };
    await P.click('#view-zoom-ticks .path-detent[data-zoom="2"]');
    const two = await zoomNow();
    await P.evaluate(() => { const el = document.getElementById('view-zoom'); el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    const four = await zoomNow();
    await P.click('#view-zoom-ticks .path-detent[data-zoom="1"]');
    const one = await zoomNow();
    await P.evaluate(() => window.orbiflow.disc.zoomBy(Math.log(0.5)));
    const half = await zoomNow();
    const near = (a, b) => Math.abs(a / b - 1) < 0.01;
    ok(near(two.z, 2) && /(?:^|&)z=2(?:&|$)/.test(two.a) && two.c.zoomText === '2' && near(four.z, 4) && four.c.zoomText === '4' && near(one.z, 1) && one.c.zoomText === '1' && !/(?:^|&)z=/.test(one.a)
      && near(half.z, 0.5) && half.c.zoomText === '½' && Math.abs(half.c.slider + 1) < 0.02,
      'the mark 2 brings the picture to twice its size and the address says z=2; the slider at 4 brings it to 4; the mark 1 brings it home; and a zoom made by another hand is shown by the card, its number and its slider',
      JSON.stringify({ two: [two.z, two.c.zoomText, (two.a.match(/z=[^&]*/) || [''])[0]], four: [four.z, four.c.zoomText], one: [one.z, one.c.zoomText], half: [half.z, half.c.zoomText, half.c.slider] }));
    await ctx.close();
  }

  // 4. The turn: the picture turns as far as the card says and the way the hand goes; Home turns it back. Read from
  //    where the pattern's own points stand on the screen. (15 and 75 degrees: no pattern here is the same turned by 30
  //    or by 150, so that a turn the wrong way round cannot pass for the right one.)
  const TURNS = [['*642', ''], ['*642', 'klein'], ['2222', ''], ['532', ''], ['532', 'stereo']];
  const turnBad = [], turnTold = [];
  const deg = Math.PI / 180;
  for (const [sig, view] of TURNS) {
    const { ctx, page: P } = await openBare(desk, 'k=' + encodeURIComponent(sig) + '&print=jets');
    await rest(P).catch(() => {});
    const name = sig + (view ? ' ' + view : '');
    if (view) { await P.evaluate((v) => window.orbiflow.setChart(v), view); await rest(P).catch(() => {}); }
    await P.click('#views-key', { button: 'right' });
    await waitFrames(P, 6);
    const s0 = await pointsNow(P);
    // (by the keyboard: three steps of five degrees, clockwise)
    await P.focus('#view-dial');
    for (let k = 0; k < 3; k++) await P.keyboard.press('ArrowRight');
    await rest(P).catch(() => {});
    const s1 = await pointsNow(P), c1 = await card(P);
    // (by the hand: the knob taken from the top a quarter of the way round, anticlockwise, through small steps)
    const d = await P.locator('#view-dial').boundingBox(), cx = d.x + d.width / 2, cy = d.y + d.height / 2, R = d.width * 0.3;
    await P.mouse.move(cx, cy - R);
    await P.mouse.down();
    for (let k = 1; k <= 18; k++) { const a = -Math.PI / 2 - (k * Math.PI) / 36; await P.mouse.move(cx + R * Math.cos(a), cy + R * Math.sin(a)); }
    await P.mouse.up();
    await rest(P).catch(() => {});
    const s2 = await pointsNow(P), c2 = await card(P);
    await P.focus('#view-dial');
    await P.keyboard.press('Home');
    await rest(P).catch(() => {});
    const s3 = await pointsNow(P), c3 = await card(P);
    const got = {
      keys: [misfit(s0, s1, 15 * deg), misfit(s0, s1, -15 * deg)].map((x) => +x.toFixed(1)), card1: +(c1.turned / deg).toFixed(2),
      hand: [misfit(s0, s2, -75 * deg), misfit(s0, s2, 75 * deg)].map((x) => +x.toFixed(1)), card2: +(c2.turned / deg).toFixed(2),
      home: +misfit(s0, s3, 0).toFixed(1), card3: +(c3.turned / deg).toFixed(2),
    };
    if (!(got.keys[0] < 2.5 && got.keys[1] > 8 && Math.abs(got.card1 - 15) < 1e-6 && got.hand[0] < 2.5 && got.hand[1] > 8 && Math.abs(got.card2 + 75) < 1.5 && got.home < 2.5 && Math.abs(got.card3) < 1e-9)) turnBad.push(name + ': ' + JSON.stringify(got));
    turnTold.push(name);
    await ctx.close();
  }
  ok(turnBad.length === 0 && turnTold.length === TURNS.length,
    'the wheel turns the picture the way the hand goes: three presses of the right arrow turn it 15 degrees clockwise on the screen, the knob carried a quarter round anticlockwise turns it 90 back, and Home leaves it where it stood, on the disc, Klein\'s disc, the plane, the globe and the stereographic view',
    turnBad.length ? turnBad.join(' | ') : '(' + turnTold.join(', ') + ')');

  // 5. The places: one chosen comes to the middle and is kept, as from Reload's list; Home puts it down and goes home.
  const PLACES = [['*642', 'laptop'], ['532', 'laptop'], ['2222', 'laptop'], ['*642', 'pixel-10'], ['*642', 'ipad-chrome']];
  const placeBad = [];
  for (const [sig, id] of PLACES) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch;
    const A = await openBare(opts, 'k=' + encodeURIComponent(sig) + '&print=jets');
    await rest(A.page).catch(() => {});
    const home = await addressOf(A.page);
    await A.page.evaluate(() => window.orbiflow.viewCard.open());
    await waitFrames(A.page, 4);
    await press(A.page, '#view-places .view-place', touch);
    await rest(A.page).catch(() => {});
    const chosen = await addressOf(A.page), c1 = await card(A.page);
    const pressed = await A.page.evaluate(() => [...document.querySelectorAll('#view-places .view-place')].map((b) => b.getAttribute('aria-pressed')));
    await press(A.page, '#view-places .view-home', touch);
    await rest(A.page).catch(() => {});
    const after = await addressOf(A.page), c2 = await card(A.page);
    await A.ctx.close();
    // (the same place from Reload's list, on a page of its own)
    const B = await openBare(opts, 'k=' + encodeURIComponent(sig) + '&print=jets');
    await rest(B.page).catch(() => {});
    await B.page.evaluate(() => window.orbiflow.centre.open());
    await waitFrames(B.page, 4);
    await press(B.page, '#centre-pop [data-centre-id]', touch);
    await rest(B.page).catch(() => {});
    const byReload = await addressOf(B.page);
    await B.ctx.close();
    const strip = (a) => a.split('&').filter((w) => !/^(time|paused|play)=/.test(w)).join('&');
    if (!(c1.open && c1.kept && c1.kept === c1.places[0].id && pressed[0] === 'true' && pressed.slice(1).every((x) => x === 'false') && strip(chosen) === strip(byReload) && chosen !== home
      && c2.open && c2.kept === null && strip(after) === strip(home))) {
      placeBad.push(sig + ' at ' + id + ': ' + JSON.stringify({ kept: c1.kept, first: c1.places[0], pressed, same: strip(chosen) === strip(byReload), chosen: strip(chosen).slice(-70), byReload: strip(byReload).slice(-70), afterHome: strip(after) === strip(home), keptAfter: c2.kept }));
    }
  }
  ok(placeBad.length === 0,
    'a place of the card comes to the middle and is kept, the very view Reload\'s list gives for it, and its chip is lit; Home puts it down and brings the picture home; the card stays up through both; on a hyperbolic, a round and a flat surface, and under a finger on the phone and the iPad',
    placeBad.join(' | '));

  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
