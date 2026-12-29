import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, inked, ok, openBare, rest, state, waitFrames } from '../harness.mjs';

// His typed ask of Mon 28 Dec 2026, about 17:35 (REQUESTS.md, Hub #619), by Simone Conradi's picture of the Engel map: a view of the
// wallpaper groups with the plane's infinity in the middle, w = 1/z. test/inverted-plane.test.js has the chart by its numbers; here is
// the page with it: the list and the address that open it, where its places stand, the hand, and every print.

/** What the page says of the view, its places against w = 1/z (px, the farthest of a grid over the pane), and where infinity stands on the canvas. */
const read = (P) => P.evaluate(() => {
  const o = window.orbiflow, D = o.disc, G = D.euclidGeom(), s = o.state(), w = window.innerWidth, h = window.innerHeight, R = G.RpxBase * G.zoom, r = G.riemannView;
  let off = 0, n = 0, bad = 0;
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) {
    const x = (w * (i + 0.5)) / 13, y = (h * (j + 0.5)) / 9, p = D.toPoint(x, y)?.p;
    if (!p || !p.every(Number.isFinite)) { bad++; continue; }
    const l = (p[0] ** 2 + p[1] ** 2) * G.cellScale;
    off = Math.max(off, Math.hypot(G.cx + (R * p[0]) / l - x, G.cy + (R * p[1]) / l - y)); n++;
  }
  const mid = D.toPoint(G.cx, G.cy), scale = document.documentElement.scrollWidth - w;
  return { chart: s.chart, sig: s.sig, address: s.address, zoom: s.zoom, off, n, bad, inf: [G.cx - G.Rpx * r[2], G.cy + G.Rpx * r[5]], cx: G.cx, cy: G.cy, mid: !mid || mid.p.every(Number.isFinite), over: scale, name: document.getElementById('views-key').title };
});
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

section('his typed ask of Mon 28 Dec 2026: an inverted plane among the views of the wallpaper groups, w = 1/z, the plane\'s infinity in the middle: the list and an address open it, a drag carries infinity along, the views go round through it, and every print is there', async () => {
  const err0 = errors.length;

  // -- by the list, on the laptop and on the phone; the views' round; and no strip or rosette has it
  for (const id of ['laptop', 'pixel-10']) {
    const device = pickDevices(id)[0], { ctx, page: P } = await openBare(contextOf(device), 'k=*632&print=chain&marks=0');
    await rest(P);
    const press = async (sel) => { if (device.touch) await P.tap(sel); else await P.click(sel); };
    await press('#views-key'); await P.waitForFunction(() => { const v = window.orbiflow.views(); return v.open && !v.sliding; }, null, { timeout: 6000 }).catch(() => null);
    await press('#views-rows .views-row[data-view="inverted"]'); await rest(P);
    const g = await read(P), round = [];
    for (let i = 0; i < 4; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P); round.push((await state(P)).chart); }
    const back = await read(P);
    ok(g.chart === 'inverted' && /(^|&)chart=inverted(&|$)/.test(g.address) && !/&(ball|pan|z)=/.test(g.address) && g.name === 'Inverted plane' && apart(g.inf, [g.cx, g.cy]) < 0.01 && g.over <= 0,
      `${id}: the last row of the list opens it with infinity in the middle, and the key's name and the address say so`, `("${g.name}"; ${g.address}; infinity ${apart(g.inf, [g.cx, g.cy]).toFixed(3)} px off the middle)`);
    ok(round.join() === 'plane,proj,riemann,inverted' && back.address === g.address, `${id}: the views go round through it, and it comes back as it was`, `(${round.join(', ')}; ${back.address})`);
    const none = [];
    for (const sig of ['22i', '5.']) { await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=inverted&print=chain`); await rest(P); const s = await state(P); none.push(`${sig}: ${s.chart}`); }
    ok(none.join() === '22i: plane,5.: plane', `${id}: a strip and a rosette have no such view, and a link that asks for one opens the first`, `(${none.join(', ')})`);
    await ctx.close();
  }

  // -- by an address: its places are those of w = 1/z, and a hand slides them; what it then says opens the same again
  for (const [sig, print] of [['442', 'chain'], ['o', 'quotient']]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=${sig}&chart=inverted&print=${print}&marks=0`);
    await rest(P);
    const a = await read(P);
    ok(a.chart === 'inverted' && a.n === 13 * 9 && a.bad === 0 && a.off < 0.2 && a.mid, `${sig}: each place of the pane is where w = 1/z has it`, `(at most ${a.off.toFixed(3)} px off at ${a.n} places)`);
    const x = Math.round(a.cx - 160), y = Math.round(a.cy + 90), log = [];
    await P.mouse.move(x, y); await P.mouse.down();
    for (let i = 1; i <= 12; i++) { await P.mouse.move(x + 12 * i, y - 8 * i); await waitFrames(P, 2); log.push(apart((await read(P)).inf, [a.cx + 12 * i, a.cy - 8 * i])); }
    await P.waitForTimeout(250); await P.mouse.up(); await rest(P);
    const b = await read(P), went = apart(b.inf, [a.cx + 144, a.cy - 96]);
    ok(Math.max(...log, went) < 1.5, `${sig}: a drag carries infinity along with the hand`, `(at most ${Math.max(...log).toFixed(2)} px behind on the way, ${went.toFixed(2)} at the end of ${Math.hypot(144, 96).toFixed(0)})`);
    const { ctx: c2, page: Q } = await openBare(contextOf(pickDevices('laptop')[0]), b.address); await rest(Q);
    const c = await read(Q);
    ok(c.chart === 'inverted' && apart(c.inf, b.inf) < 0.5, `${sig}: its address opens it where the hand left it`, `(${apart(c.inf, b.inf).toFixed(3)} px off; ${b.address})`);
    await c2.close(); await ctx.close();
  }

  // -- every print, at rest, and slid with infinity off the middle
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=442&chart=inverted&print=chain&marks=0');
    await rest(P);
    const prints = (await state(P)).prints, bad = [], told = [];
    for (const [i, print] of prints.entries()) {
      const sig = print === 'pants' ? '2222' : ['442', '*632', 'o'][i % 3], was = errors.length;
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=inverted&print=${print}&marks=0`); await rest(P); await waitFrames(P, 10);
      const s = await state(P), ink = print === 'draw' ? 99 : await inked(P, 'c2');
      await P.evaluate(() => { const c = document.getElementById('c2'), b = c.getBoundingClientRect(); c.dispatchEvent(new WheelEvent('wheel', { deltaX: 40, deltaY: 30, clientX: b.left + 0.4 * b.width, clientY: b.top + 0.5 * b.height, bubbles: true, cancelable: true })); });
      await rest(P); await waitFrames(P, 4);
      const g = await read(P), slid = apart(g.inf, [g.cx, g.cy]);
      told.push(`${print} ${ink}`);
      if (s.chart !== 'inverted' || s.print !== print || !(ink > 6) || g.bad || !(slid > 5) || errors.length !== was) bad.push(`${sig} ${print}: ${s.chart}, ${s.print}, ${ink} colours, slid by ${slid.toFixed(1)} px${errors.length === was ? '' : ', ' + errors.slice(was, was + 2).join(' | ')}`);
    }
    ok(bad.length === 0 && prints.length >= 12, 'every print is drawn there, at rest and after a slide, with no error', bad.length ? bad.slice(0, 6).join('; ') : `(colours: ${told.join(', ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
