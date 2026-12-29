import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { SPHERE_CHART } from '../helpers/sphere-chart.mjs';
import { calm, hold, listNow, middleOf, shut, take } from '../helpers/views-list.mjs';

// The views' key held (src/page-views.js, src/views-stand.js). His note of Mon 28 Dec 2026, 14:03 (n-1228-140352), at × in the
// Pebbles, in a window of 1028 by 669 on the laptop:
//   "the long press on the projection view has too many controls. The zoom, turn, and center, those need to be gone. Instead,
//    just have it as an expanded list. … Yeah, simplify the extended projection view."
// From Sat 19 Dec until then a hold opened a card: every view as a drawing, and under them a zoom, a turn, the places and a
// radial view's reach.
// The class: his screens, his window of that minute, a phone on its side, with the scissors on and on the page of one
// screen; each hand that can hold a key; every kind of surface with every view it has; Unfold, which has the key too; and the
// prints' list, which has a long form as well, for what one does the other does. What each hand opens and puts away is held
// key by key in test/views-list-forms.test.js, without a browser; here are where the list stands, what can be read of it and
// what is under the finger, and on four of the screens the ways that a browser has a word in.
const ALL = [...CHART.CHARTS_OFFERED, ...CHART.CHARTS_MORE], ON_A_BALL = SPHERE_CHART.sphereChartsFor('centro');
/** How the list stands: its box, its lines with their names, the keys that it lies over (those of the bar and the picture, and those under the bar), and where its key is. */
const standing = (P) => P.evaluate(() => {
  const note = document.getElementById('views-note'), box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, n = box(note), over = [], below = [], bar = box(note.parentElement);
  const rows = [...note.querySelectorAll('.views-row')].map((b) => { const name = b.querySelector('.views-name'), s = name.getBoundingClientRect(); return { view: b.dataset.view, ...box(b), read: s.width > 4 && s.height > 4 && name.scrollWidth <= name.clientWidth, lines: Math.round(s.height / parseFloat(getComputedStyle(name).lineHeight)) }; });
  for (const k of document.querySelectorAll('button, a[href], input, select')) {
    if (note.contains(k) || k.closest('[hidden]') || !k.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = k.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.left >= n.r - 1 || r.right <= n.l + 1 || r.top >= n.b - 1 || r.bottom <= n.t + 1) continue;
    const at = document.elementFromPoint((Math.max(r.left, n.l) + Math.min(r.right, n.r)) / 2, (Math.max(r.top, n.t) + Math.min(r.bottom, n.b)) / 2);
    if (at && note.contains(at)) (r.top >= bar.b - 1 ? below : over).push(k.id || k.className);
  }
  return { ...n, rows, over, below, key: box(document.getElementById('views-key')), page: scrollY, scrolls: note.scrollHeight - note.clientHeight, controls: note.querySelectorAll('input, output, select, a, svg[role]').length + document.querySelectorAll('#view-pop').length, W: document.documentElement.clientWidth, H: innerHeight, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});
/** What is wrong with it: a line out of the window (its last 3 px may be), or too low for a finger; a name cut or in more than two lines, or more than one in two; lines out of their order; a key under it, where it does not lie over what is under the bar; a control in it. */
const wrongIn = (g, low, lies) => [
  g.rows.some((r) => !(r.l >= g.l - 0.5 && r.r <= g.r + 0.5 && r.t >= Math.max(0, g.t) - 0.5 && r.b <= Math.min(g.H, g.b) + 3)) && 'a line is out of sight',
  g.rows.some((r) => r.b - r.t < low) && `a line of ${Math.min(...g.rows.map((r) => r.b - r.t)).toFixed(0)} px`,
  g.rows.some((r) => !r.read || r.lines > 2) && `cut: ${g.rows.filter((r) => !r.read || r.lines > 2).map((r) => r.view)}`, g.rows.filter((r) => r.lines > 1).length > 1 && `in two lines: ${g.rows.filter((r) => r.lines > 1).map((r) => r.view)}`,
  g.rows.some((r, i) => i && !(r.t >= g.rows[i - 1].b - 0.5 && Math.abs(r.l - g.rows[i - 1].l) < 1) && !(r.l >= g.rows[i - 1].r - 0.5 && Math.abs(r.t - g.rows[0].t) < 1)) && 'the lines do not go down one column and then the next',
  g.over.length && `it lies over ${g.over}`, g.below.length && !lies && `it lies over ${g.below}, under the bar`, g.controls && `${g.controls} controls in it`, g.scrolls > 8 && `${g.scrolls} px to scroll`, g.sideways > 0 && 'the page is wider than the window',
].filter(Boolean);

section('his note of Mon 28 Dec 2026, 14:03: the views\' key held shows every view of the surface in the short list\'s form and place, by name, and no control beside them, on each of his screens and by every hand; a view taken there comes in front, and the list goes, as the prints\' does', async () => {
  const err0 = errors.length, ten = contextOf(pickDevices('pixel-10')[0]), laptop = contextOf(pickDevices('laptop')[0]);
  // (`all`: every way out too. With the scissors on a phone's page keeps to one screen, and its lists lie over what is under the bar)
  const SCREENS = [
    ...pickDevices('all').map((d) => [d.name, contextOf(d), { all: ['laptop', 'ipad-chrome', 'pixel-10'].includes(d.id) }]), ['his window of that minute, 1028 by 669', { ...laptop, viewport: { width: 1028, height: 669 } }, { all: true }],
    ['the Pixel 10 on its side', { ...ten, viewport: { width: ten.viewport.height, height: ten.viewport.width } }], ['a phone on its side under the browser\'s own bar, 940 by 360', { ...ten, viewport: { width: 940, height: 360 } }],
    ['the Pixel 10 with the scissors on', ten, { more: '&dec=1', lies: true }], ['the Pixel 10 on the page of one screen', ten, { more: '&toy=1' }],
  ];

  // 1. Each screen: the short list, grown by a hold; the hold alone; what is under the finger; every way out.
  for (const [name, opts, { more = '', all = false, lies = false } = {}] of SCREENS) {
    const touch = !!opts.hasTouch, bad = [], want = (cond, what, got) => { if (!cond) bad.push(`${what}: ${JSON.stringify(got)}`); };
    const { ctx, page: P } = await openBare(opts, 'k=3333&print=quotient&marks=0' + more);
    await rest(P).catch(() => {});
    const press = async (sel) => { if (touch) await P.tap(sel); else await P.click(sel); await waitFrames(P, 4); await calm(P); }, low = opts.viewport.height < 560 ? 39.5 : 43.5;
    const strokeOver = async () => {
      const b = await P.locator('#slot-main').boundingBox(), x = b.x + 0.2 * b.width, y = b.y + 0.45 * b.height, cdp = touch ? await ctx.newCDPSession(P) : null, at = (i) => [{ x: x + 9 * i, y: y + 4 * i, id: 1 }];
      if (touch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) }); for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await waitFrames(P, 1); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); }
      else { await P.mouse.move(x, y); await P.mouse.down(); await P.mouse.move(x + 54, y + 24, { steps: 6 }); await P.mouse.up(); }
      await waitFrames(P, 4); await calm(P); await rest(P).catch(() => {});
    };

    await press('#views-key');
    const s = await listNow(P), short = await standing(P);
    want(s.open && !s.whole && s.ids.join() === CHART.CHARTS_OFFERED.join(), 'a press is the short list', s.ids);
    await hold(P, '#views-key', touch);
    await P.waitForTimeout(300);
    const l = await listNow(P), long = await standing(P);
    want(l.open && l.whole && l.ids.join() === ALL.join() && l.on === 'disc' && l.head === 'Seven views of the pattern' && !l.gray.length, 'held, it grows to every view, and stays', l);
    want(!wrongIn(long, low, lies).length, 'the long list', wrongIn(long, low, lies));
    want(Math.abs(long.t - long.key.t - (short.t - short.key.t)) < 1.5 || Math.abs(long.b - long.key.t - (short.b - short.key.t)) < 1.5, 'it is not where the short one is', { short: [short.t, short.b, short.key.t], long: [long.t, long.b, long.key.t] });
    want(Math.abs(long.r - short.r) < 1.5, 'nor at the right edge that it has', [short.r, long.r]);
    await press('#views-key');
    want(!(await listNow(P)).open, 'the key pressed puts it away', true);

    // (the finger stays where it is: the page may slide under it for the list, and no view may come to stand there)
    const key = await P.locator('#views-key').boundingBox(), spot = { x: key.x + key.width / 2, y: key.y + key.height / 2 };
    await hold(P, spot, touch);
    const under = await P.evaluate((k) => { const rows = new Set(); for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const r = document.elementFromPoint(k.x + (k.width * i) / 8, k.y + (k.height * j) / 8)?.closest('.views-row'); if (r) rows.add(r.dataset.view); } return [...rows]; }, key);
    const slid = key.y - (await P.locator('#views-key').boundingBox()).y;
    want((await listNow(P)).whole && !under.length && slid <= 0.5 * key.height + 0.5, 'held at once, and what is under the finger then', { under, slid });
    if (touch) await P.touchscreen.tap(spot.x, spot.y); else await P.mouse.click(spot.x, spot.y);
    await waitFrames(P, 4); await calm(P);
    const tapped = await listNow(P);
    want(!tapped.open && tapped.chart === 'disc', 'a tap on the same spot puts it away', [tapped.open, tapped.chart]);

    if (all) {
      if (!touch) {
        await P.evaluate(() => { window.__menus = []; window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented)); });
        await P.click('#views-key', { button: 'right' }); await waitFrames(P, 4);
        want((await listNow(P)).whole && (await P.evaluate(() => window.__menus.join())) === 'true', 'the right button is a hold, and the browser\'s own menu does not come', await P.evaluate(() => window.__menus));
      } else await hold(P, '#views-key', touch);
      await P.keyboard.press('Escape'); await waitFrames(P, 4); await calm(P);
      want(!(await listNow(P)).open && await P.evaluate(() => document.activeElement?.id === 'views-key'), 'Escape puts it away, and its key has the keyboard', await P.evaluate(() => document.activeElement?.id));

      // (a stroke over the picture: the one list as the other)
      const left = [];
      for (const k of ['#print-pick', '#views-key']) {
        const { x, y } = await middleOf(P, k), cdp = touch ? await ctx.newCDPSession(P) : null;
        if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); else { await P.mouse.move(x, y); await P.mouse.down(); }
        await P.waitForTimeout(800);
        if (touch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); } else await P.mouse.up();
        await waitFrames(P, 6); await calm(P);
        const was = await P.getAttribute(k, 'aria-expanded'); await strokeOver();
        left.push([was, await P.getAttribute(k, 'aria-expanded')].join(' then '));
        if ((await P.getAttribute(k, 'aria-expanded')) === 'true') await press(k);
      }
      want(left[0] === left[1] && left[0].startsWith('true'), 'a stroke over the picture does to the one what it does to the other', left);

      await hold(P, '#views-key', touch);
      await take(P, 'soft', touch); await waitFrames(P, 4); await calm(P); await rest(P).catch(() => {});
      const t = await listNow(P), label = await P.getAttribute('#views-key', 'aria-label');
      want(!t.open && t.chart === 'soft' && /(^|&)chart=soft(&|$)/.test(t.address) && label === 'View: Soft disc', 'a view that is taken comes in front, and the list goes', [t.open, t.chart, label]);
      await press('#views-key');
      const u = await listNow(P); want(!u.whole && u.ids.join() === [...CHART.CHARTS_OFFERED, 'soft'].join() && u.on === 'soft', 'the short list has it for as long', u.ids);
      await shut(P);
    }
    // (a ball, which has one view fewer)
    if (!more) {
      await P.evaluate(() => { location.hash = 'k=x&print=pebbles'; }); await P.waitForFunction(() => window.orbiflow.state().kind === 'S'); await rest(P).catch(() => {}); await calm(P);
      await hold(P, '#views-key', touch);
      const b = await listNow(P), g = await standing(P); want(b.whole && b.ids.join() === ON_A_BALL.join() && !wrongIn(g, low, lies).length, 'on ×', [b.ids, wrongIn(g, low, lies)]);
    }
    await ctx.close();
    ok(bad.length === 0, `${name}: a press lists three views of 3333, and a hold all seven, in the same place, each to be read and large enough for a finger, with nothing else in the list${more ? '' : ', and so all six of ×'}; no view comes to stand under the finger, where a tap puts the list away${all ? `; Escape${touch ? '' : ', the right button'}, a stroke over the picture and a view that is taken do what they do to the list of prints` : ''}`, bad.length ? bad.join('; ') : `(${long.rows.length} lines from ${Math.round(long.t)} to ${Math.round(long.b)}, the page slides ${Math.round(slid)} px)`);
  }

  // 2. Every kind of surface: each view of the long list, taken by a press, is the picture.
  {
    const { ctx, page: P } = await openBare(laptop, 'k=3333&print=quotient&marks=0');
    await rest(P).catch(() => {});
    const bad = [], told = [];
    for (const [sig, family] of [['3333', 'H'], ['ff', 'H'], ['23i', 'H'], ['x', 'centro'], ['532', 'noncentro'], ['632', 'flat'], ['22i', 'flat'], ['5.', 'flat']]) {
      await P.evaluate((k) => { location.hash = `k=${k}&print=quotient&marks=0`; }, sig); await P.waitForFunction((k) => window.orbiflow.state().address.includes(`k=${k}`), sig, { timeout: 8000 }).catch(() => null); await rest(P).catch(() => {});
      await P.click('#views-key'); await calm(P); const short = (await listNow(P)).ids; await shut(P);
      await P.click('#views-key', { button: 'right' }); await waitFrames(P, 3);
      const { ids, names, pics, whole } = await listNow(P), all = family === 'H' ? null : family === 'flat' ? short : SPHERE_CHART.sphereChartsFor(family);
      if (!whole || !pics || (all && ids.join() !== all.join()) || ids.slice(0, short.length).join() !== short.join() || (family === 'H' && CHART.CHARTS_MORE.some((c) => !ids.includes(c)))) bad.push(`${sig}: ${ids}`);
      await shut(P);
      for (const [i, id] of [...ids.entries()].slice(1).concat([[0, ids[0]]])) {
        await P.click('#views-key', { button: 'right' }); await waitFrames(P, 2);
        await take(P, id); await rest(P).catch(() => {});
        const s = await listNow(P), label = await P.getAttribute('#views-key', 'aria-label'), lit = await P.evaluate(() => { const { data } = window.orbiflow.shot(); let n = 0, all = 0; for (let j = 0; j < data.length; j += 4 * 97) { all++; if (data[j] + data[j + 1] + data[j + 2] > 150) n++; } return n / all; });
        if (s.open || s.chart !== id || label !== `View: ${names[i]}` || !(lit > 0.02)) bad.push(`${sig}, ${id}: ${s.chart}, "${label}", ${(100 * lit).toFixed(0)} % lit${s.open ? ', the list is up' : ''}`);
      }
      told.push(`${sig} ${ids.length}`);
    }
    ok(bad.length === 0, 'on a hyperbolic surface, one that is all funnel, one with a cusp, the balls of both kinds, a wallpaper, a strip and a rosette the held key lists all that the surface has, the short list first (all of them where it has no more), and each view that is taken there is the picture, by its name on the key', bad.length ? bad.slice(0, 8).join('; ') : `(${told.join(', ')})`);
    await ctx.close();
  }

  // 3. In Unfold: the tile in each of them. (His note of Sat 19 Dec 2026, 12:55: "the unfolding … should also have the same perspective choices as in the pattern view")
  for (const [name, opts] of [['the laptop', laptop], ['the Pixel 10', ten]]) {
    const touch = !!opts.hasTouch, bad = [], { ctx, page: P } = await openBare(opts, 'k=3333&print=quotient&tab=surface&unf=0.5');
    await rest(P).catch(() => {}); await waitFrames(P, 20);
    for (const id of touch ? ['band', 'soft', 'disc'] : [...ALL.slice(1), ALL[0]]) {
      await hold(P, '#views-key', touch);
      const l = await listNow(P);
      if (!l.whole || l.ids.join() !== ALL.join()) bad.push(`the list has ${l.ids}`);
      await take(P, id, touch); await waitFrames(P, 12); await rest(P).catch(() => {});
      const s = await P.evaluate(() => ({ open: window.orbiflow.unfold.state().open, chart: window.orbiflow.state().chart, list: window.orbiflow.views().open }));
      if (!s.open || s.chart !== id || s.list) bad.push(`${id}: ${JSON.stringify(s)}`);
    }
    await ctx.close();
    ok(bad.length === 0, `in Unfold, on ${name}, the held key lists the same seven, and the tile goes over to ${touch ? 'the band, the soft disc and back' : 'each of them'} with the list gone`, bad.join('; '));
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
