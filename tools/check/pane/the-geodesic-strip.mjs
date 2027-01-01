import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest, state, viewsKeyOf } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- the geodesic strip, the view of a surface that is all funnel: ff, f×, f∗ and 22f (src/strip-chart.js; the units: test/strip-chart, strip-hand and strip-painters.test.js)
const NOTE = 'his comment of Mon 28 Dec 2026, 12:38, at ff in the Pebbles ("I wanted to get maybe a specialized view for this kind of surface, like Exact Geodesic Strip. Find an appropriate view and add it to show in the main menu, not the extended menu")';
const TUBES = ['ff', 'fx', 'f*', '22f'], LISTED = ['disc', 'log', 'band', 'geodesic', 'ring'], NAMES = ['Poincaré disc', 'Log-radial disc', 'Band', 'Geodesic strip', 'Conformal ring'];
/** The list under the picture, opened by its key. */
const said = async (P) => { await P.click('#views-key'); await waitFrames(P, 8); return P.evaluate(() => { const v = window.orbiflow.views(); return { open: v.open, rows: v.rows.map((r) => [r.id, r.on, r.pic, r.name]) }; }); };
const go = async (P, hash, sig) => { await P.evaluate((h) => { location.hash = h; }, hash); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith(`k=${s}&`), sig, { timeout: 15000 }); await rest(P); };

section(`${NOTE}: it is in the list under the picture, in the round of the key and in the view's card of these four surfaces and of no other, with its own drawing; each still opens on the band, and a link that names it elsewhere opens what that surface has`, async () => {
  const err0 = errors.length, bad = [];
  const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=ff');
  await rest(P);
  for (const sig of TUBES) {
    if (sig !== 'ff') { await P.evaluate(() => window.orbiflow.setChart('band')); await go(P, `k=${sig}`, sig); }
    const opens = (await state(P)).chart;
    const l = await said(P);
    if (!(l.open && JSON.stringify(l.rows.map((r) => [r[0], r[2], r[3]])) === JSON.stringify(LISTED.map((id, i) => [id, true, NAMES[i]])))) bad.push(`${sig}: the list is ${JSON.stringify(l)}`);
    await P.click('#views-rows .views-row[data-view="geodesic"]'); await rest(P);
    const s = await state(P), key = await viewsKeyOf(P);
    if (!(s.chart === 'geodesic' && /(^|&)chart=geodesic(&|$)/.test(s.address) && key.chart === 'geodesic' && key.shown === 'ic-geodesic' && key.label === 'View: Geodesic strip')) bad.push(`${sig}: chosen from the list it is ${s.chart}, at ${s.address}, and the key says ${JSON.stringify(key)}`);
    // (the round of the key, from here: the ring, the disc, the log-radial disc, the band, and here again)
    const round = []; for (let i = 0; i < LISTED.length; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P); round.push((await state(P)).chart); }
    if (opens !== 'band') bad.push(`${sig} opens in ${opens}`);
    if (round.join() !== ['ring', 'disc', 'log', 'band', 'geodesic'].join()) bad.push(`${sig}: the key goes round by ${round}`);
    await P.click('#views-key', { button: 'right' }); await waitFrames(P, 6);
    // (the view's card; and once a hold on the key opens the list grown longer in its place, his note of 14:03 that day, that list)
    const c = await P.evaluate(() => {
      const O = window.orbiflow, card = O.viewCard?.state(), { rows: list } = O.views();
      if (!card) return { ids: list.map((r) => r.id), pics: list.every((r) => r.pic && !r.why), now: (list.find((r) => r.on) || {}).name, rows: 1 };
      const tops = new Set([...document.querySelectorAll('#view-views .view-opt')].map((e) => Math.round(e.getBoundingClientRect().top)));
      return { ids: card.views.map((v) => v.id), pics: card.views.every((v) => v.pic && !v.why), now: card.nowName, rows: tops.size, param: card.param };
    });
    if (!(c.ids.join() === [...LISTED, 'klein', 'equi', 'area', 'soft'].join() && c.pics && c.now === 'Geodesic strip' && c.rows === 1 && !c.param)) bad.push(`${sig}: the view's card has ${JSON.stringify(c)}`);
    await P.keyboard.press('Escape'); await waitFrames(P, 4);
  }
  // (what has a body beside its funnels, and what has none; and a flat strip, a ball, a cusp: a link names it there)
  for (const [sig, chart] of [['of', 'disc'], ['23f', 'disc'], ['3333', 'disc'], ['*642', 'disc'], ['23i', 'disc'], ['333', ''], ['532', ''], ['ii', '']]) {
    await go(P, `k=${sig}&chart=geodesic&print=chain&marks=0&dec=0`, sig);
    const s = await state(P), l = await said(P);
    if ((chart && s.chart !== chart) || /geodesic/.test(s.address) || l.rows.some((r) => r[0] === 'geodesic')) bad.push(`${sig}, whose link names it: ${s.chart}, ${s.address}, with ${l.rows.map((r) => r[0])} in its list`);
    await P.keyboard.press('Escape'); await waitFrames(P, 4);
  }
  // (his choice stays his: chosen on a tube, away over a surface that has it not, and there again on the next tube)
  await go(P, 'k=ff&chart=geodesic&print=chain&marks=0', 'ff');
  const way = []; for (const sig of ['3333', 'f*']) { await P.fill('#custom-in', sig); await P.keyboard.press('Enter'); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith(`k=${s}&`), sig, { timeout: 15000 }); await rest(P); way.push(`${sig} ${(await state(P)).chart}`); }
  if (way.join() !== '3333 disc,f* geodesic') bad.push(`chosen on ff, and then ${way}`);
  await ctx.close();
  ok(bad.length === 0, 'ff, f×, f∗ and 22f: the list has the disc, the log-radial disc, the band, the geodesic strip and the conformal ring, each with its drawing and its name; the key goes round the five; the card has it after the band in one row; they open on the band; on a surface with a body, on a flat one and on a ball it is in no list, and a link that names it opens the surface\'s own view; chosen once it is there again on the next tube', bad.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

// (each of the four, on his laptop and his iPad, where the strip lies, and on his phone in full screen, where it stands. A hand's step moves every place as far, so from frame to frame nothing changes but the place: what a frame has beyond that
// is the painter's own, a copy that comes or goes, a line that jumps)
for (const [device, sigs] of [['laptop', ['ff']], ['ipad-chrome', ['fx']], ['ipad-chrome', ['22f']], ['pixel-10', ['f*']], ['pixel-10', ['ff']]]) section(`${NOTE}, ${sigs.join(' and ')} on the ${device}: every print is drawn on it from side to side; a hand moves the whole picture with it, along the line and up and down the ends, and nothing else changes as it goes, stops and lets go; and by the length of its line the picture is itself again`, async () => {
  const err0 = errors.length, rows = [], told = [];
  for (const sig of sigs) {
    const { ctx, page } = await stepped(`k=${sig}&chart=geodesic&print=chain&marks=1&dec=0`, device), prints = await page.evaluate(async (full) => { if (full) { window.orbiflow.setFull(true); await window.__step.frames(30); } return window.orbiflow.state().prints; }, device === 'pixel-10');
    for (const print of prints) {
      const r = await page.evaluate(async (print) => {
        const S = window.__step, K = window.__ink, fn = window.orbiflow, flows = /jets|fluid|fields|waves|draw/.test(print);
        // (the pinch of the print before still coasts as the zoom is set: it is set again once that has run out)
        fn.setPrint(print); for (let k = 0; k < 2; k++) { fn.setZoom(1, true); await S.frames(24); } document.getElementById('reset2').click(); await S.breathe(); await S.frames(flows ? 320 : 50); await S.breathe(); if (print === 'clocks') { fn.clocks(1.5); await S.frames(10); }
        if (/scrolls|clocks/.test(print)) for (let i = 0; i < 300 && !fn.clocks().fold; i++) { await S.breathe(); await S.frames(2); }
        const pane = document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2'), box = pane.getBoundingClientRect(), G = fn.paintView().geom, stands = G.upright, len = fn.band().len * G.S;
        const hand = (type, x, y, down) => pane.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        /** A drag by (dx, dy) in n frames after some to come to its pace: the worst change beyond it, and the worst after the hand has stopped and let go. */
        const drag = async (dx, dy, n = 10) => {
          let x = box.left + 0.45 * box.width, y = box.top + 0.5 * box.height, go = { max: 0 }, stop = { max: 0 };
          await S.frame(() => hand('pointerdown', x, y, 1)); for (let i = 0; i < 10; i++) { x += dx; y += dy; await S.frame(() => hand('pointermove', x, y, 1)); }
          let A = K.grab();
          for (let i = 0; i < n; i++) { x += dx; y += dy; await S.frame(() => hand('pointermove', x, y, 1)); const B = K.grab(), d = K.beyond(A, B, { dx, dy }); if (d.max > go.max) go = { ...d, at: i }; A = B; }
          for (let i = 0; i < 24; i++) await S.frame(() => hand('pointermove', x, y, 1));
          A = K.grab(); for (let i = 0; i < 16; i++) { await S.frame(i === 8 ? () => hand('pointerup', x, y, 0) : null); const B = K.grab(), d = K.beyond(A, B); if (d.max > stop.max) stop = { ...d, at: i }; A = B; }
          return { go, stop };
        };
        /** By `px` along the line, in strokes that stop before they let go. */
        const slide = async (px) => { const long = stands ? box.height : box.width; for (let left = px; left > 1e-6;) { const d = Math.min(left, 0.4 * long), at = (t) => (stands ? [box.left + 0.4 * box.width, box.top + 0.7 * box.height - d * t] : [box.left + 0.3 * box.width + d * t, box.top + 0.6 * box.height]); await S.frame(() => hand('pointerdown', ...at(0), 1)); for (let i = 1; i <= 16; i++) await S.frame(() => hand('pointermove', ...at(i / 16), 1)); for (let i = 0; i < 26; i++) await S.frame(() => hand('pointermove', ...at(1), 1)); await S.frame(() => hand('pointerup', ...at(1), 0)); await S.frames(24); left -= d; } await S.breathe(); await S.frames(20); };
        const out = { chart: fn.state().chart, print: fn.state().print, stands };
        /** How much the light changes over a stretch of the picture along the line, `from` to `to` of its length: some of the pattern is there. */
        const stir = (A, from, to) => { let lo = 9, hi = -9; const n = stands ? A.h : A.w; for (let a = Math.round(from * n); a < to * n; a += 3) for (let b = 20; b < (stands ? A.w : A.h) - 20; b += 5) { const i = 3 * (stands ? a * A.w + b : b * A.w + a), v = A.o[i] + A.o[i + 1] + A.o[i + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return (hi - lo) / 3; };
        const A = K.grab(); out.stirs = [0.01, 0.35, 0.73].map((f) => stir(A, f, f + 0.26));
        if (!flows) {
          Object.assign(out, { along: await drag(stands ? 0 : 3, stands ? 3 : 0), aside: await drag(stands ? 3 : 0, stands ? 0 : 3), aslant: await drag(2, -2) });
          document.getElementById('reset2').click(); await S.frames(40); await S.breathe(); await S.frames(10); const B = K.grab(); await slide(len); out.whole = K.beyond(B, K.grab()); await slide(len / 2); out.half = K.beyond(B, K.grab()).max;
          out.zoom = await window.__drive.zoom(1, 1.12, 24, 2);
        }
        return out;
      }, print);
      const name = `${sig} in ${print} on the ${device}`;
      if (print === 'pants' && r.print !== print) continue;                       // (no pair of pants is on a tube)
      if (r.chart !== 'geodesic' || r.print !== print || r.stands !== (device === 'pixel-10')) { rows.push(`${name}: it shows ${r.chart} in ${r.print}, ${r.stands ? 'upright' : 'level'}`); continue; }
      told.push({ name, ...r });
      if (Math.min(...r.stirs) < 0.25 * Math.max(...r.stirs) || !(r.stirs[1] > 0.02)) rows.push(`${name}: from one side to the other its light goes up and down by ${r.stirs.map(pct)}`);
      if (!r.along) continue;
      for (const [how, d] of [['along the line', r.along], ['off it', r.aside], ['aslant', r.aslant]]) {
        if (!(d.go.max <= 0.04)) rows.push(`${name}, ${how}: ${pct(d.go.max)} of white beyond the slide in the cell at (${d.go.x}, ${d.go.y}), in frame ${d.go.at}`);
        if (!(d.stop.max <= 0.015)) rows.push(`${name}, ${how}, the hand stopped: ${pct(d.stop.max)} in the cell at (${d.stop.x}, ${d.stop.y}), ${d.stop.at} frames later`);
      }
      // (a print of lines along the strip is the same at every place of it, and is no witness of the half)
      if (!(r.whole.max <= 0.02 && (r.half > 0.03 || !/pebbles|commas|drops|scrolls|clocks/.test(print)))) rows.push(`${name}: slid by the length of its line the picture is ${pct(r.whole.max)} off itself at (${r.whole.x}, ${r.whole.y}), and by half of it ${pct(r.half)}`);
      // (as of a slide. Nine in a hundred were let pass until Thu 31 Dec 2026, for the last px at the pane's side, whose exposure has nothing to read beyond it: 8.8% off on the band too, and in the Scrolls 9.2 to 15.8 by the machine's own clock, so that this failed on most of them. Those are not
      // measured any more, tools/lib/frames.mjs, beyond; all others change by 2.6 at the most)
      if (!(r.zoom.max <= 0.04)) rows.push(`${name}: in a pinch to 1.12 a cell changes by ${pct(r.zoom.max)} beyond the zoom, at (${r.zoom.x}, ${r.zoom.y}) and ${r.zoom.at}`);
    }
    await ctx.close();
  }
  const most = (f) => { const b = told.filter((r) => r.along).reduce((a, r) => (f(r) > f(a) ? r : a)); return `${pct(f(b))}, ${b.name}`; };
  ok(rows.length === 0 && told.length >= sigs.length * 14, `every print on ${sigs.join(' and ')}${device === 'pixel-10' ? ', on a phone in full screen, where the strip stands upright' : ` on the ${device}`}: the pattern is there from side to side; under a finger along the line, off it and aslant no cell of 8 px changes its light by more than 4% beyond the slide, and by 1.5% where the hand stops and lets go; by the length of its line it is itself again; and a pinch grows it and nothing else`,
    rows.length ? `${rows.length}: ${rows.slice(0, 9).join('; ')}` : `(${told.length} pictures; beyond a slide ${most((r) => Math.max(r.along.go.max, r.aside.go.max, r.aslant.go.max))}; after a stop ${most((r) => Math.max(r.along.stop.max, r.aside.stop.max, r.aslant.stop.max))}; by the whole length ${most((r) => r.whole.max)}; in a pinch ${most((r) => r.zoom.max)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) section(`${NOTE}, on the ${device.id}: a hand on it, its address, Centre, and another view and back`, async () => {
  const err0 = errors.length, rows = [], told = [];
  const INV = (g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]], by = (M, q) => [0, 3, 6].map((i) => M[i] * q[0] + M[i + 1] * q[1] + M[i + 2] * q[2]);
  const { ctx, page: P } = await openBare(contextOf(device), 'k=ff&chart=geodesic&print=pebbles&marks=0');
  await rest(P);
  const cdp = device.touch ? await ctx.newCDPSession(P) : null, r = await P.evaluate(() => { const b = document.getElementById('c2').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
  const at = (a, b) => [r[0] + a * r[2], r[1] + b * r[3]], finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) });
  // (a place of the pattern, by the point of the plane that it stood at as the page opened: `gone` is the plane's own motion since)
  const taken = async (p) => { const t = await P.evaluate(([x, y]) => ({ p: window.orbiflow.disc.toPoint(x, y).p, g: window.orbiflow.gone() }), [p[0] - r[0], p[1] - r[1]]); return by(INV(t.g), t.p); };
  const off = async (q, p) => { const g = await P.evaluate(() => window.orbiflow.gone()), s = await P.evaluate((p) => window.orbiflow.disc.toScreen(p), by(g, q)); return Math.hypot(s[0] + r[0] - p[0], s[1] + r[1] - p[1]); };
  const down = (p) => (device.touch ? finger('touchStart', [p]) : P.mouse.move(...p).then(() => P.mouse.down())), to = (p) => (device.touch ? finger('touchMove', [p]) : P.mouse.move(...p)), up = () => (device.touch ? finger('touchEnd', []) : P.mouse.up());
  let most = 0, strokes = 0;
  for (const sig of TUBES) {
    if (sig !== 'ff') await go(P, `k=${sig}&chart=geodesic&print=pebbles&marks=0&dec=0`, sig);
    for (const path of [[[0.4, 0.6], [0.66, 0.6]], [[0.5, 0.7], [0.48, 0.5]], [[0.6, 0.4], [0.42, 0.62]]]) {
      const ps = path.map(([a, b]) => at(a, b)), q = await taken(ps[0]);
      await down(ps[0]); for (let i = 1; i <= 10; i++) { await to(ps[0].map((v, k) => v + ((ps[1][k] - v) * i) / 10)); await P.waitForTimeout(12); }
      await P.waitForTimeout(240); await waitFrames(P, 3); const held = await off(q, ps[1]); await up(); await rest(P); const left = await off(q, ps[1]), b = await P.evaluate(() => window.orbiflow.band());
      most = Math.max(most, held, left); strokes++;
      if (!(held <= 0.6 && left <= 0.6 && b.off < 1e-6 && Math.abs(b.depth) < 1e-6)) rows.push(`${device.id}, ${sig}, from ${path[0]} to ${path[1]}: the place taken is ${held.toFixed(2)} px from the hand and ${left.toFixed(2)} once it has let go, and its line ${b.off.toExponential(1)} off level`);
    }
    // the address of where a hand has left it, zoomed, on a page of its own: the same picture; and Centre
    await P.evaluate(() => window.orbiflow.setZoom(1.4)); await rest(P);
    const snap = (Q) => Q.evaluate(() => { const D = window.orbiflow.disc, w = document.getElementById('c2').getBoundingClientRect(); return [[0.3, 0.3], [0.7, 0.6]].flatMap(([a, b]) => D.toPoint(a * w.width, b * w.height).p.slice(0, 2)); }), mine = (await state(P)).address, here = await snap(P);
    const { ctx: c2, page: Q } = await openBare(contextOf(device), mine); await rest(Q);
    const theirs = (await state(Q)).address, there = await snap(Q); await Q.click('#reset2'); await rest(Q); const home = (await state(Q)).address; await c2.close();
    if (!(theirs === mine && here.every((v, i) => Math.abs(v - there[i]) < 2e-3 * (1 + Math.abs(v))))) rows.push(`${device.id}, ${sig}: ${mine} opens as ${theirs}, ${here.map((v) => v.toFixed(3))} for ${there.map((v) => v.toFixed(3))}`);
    if (/[&](v|pan)=/.test(home)) rows.push(`${device.id}, ${sig}: at Centre its address is ${home}`);
    // through the other views and back
    for (const other of ['disc', 'band', 'log']) { await P.evaluate((k) => window.orbiflow.setChart(k), other); await rest(P); await P.evaluate(() => window.orbiflow.setChart('geodesic')); await rest(P); const b = await P.evaluate(() => window.orbiflow.band()); if (!(b.off < 1e-6 && Math.abs(b.depth) < 1e-6 && (await state(P)).chart === 'geodesic')) rows.push(`${device.id}, ${sig}: back from ${other} its line stands ${JSON.stringify(b)}`); }
  }
  told.push(`${device.id}: ${strokes} strokes, ${most.toFixed(2)} px under the hand`);
  await ctx.close();
  ok(rows.length === 0 && told.length === 1, `ff, f×, f∗ and 22f under ${device.touch ? 'a finger' : 'the mouse'} on the ${device.id}: along the line, off it and aslant the place taken is within 0.6 px of the hand, held and let go, and the line is level; the address of what a hand has left opens as the same picture, and Centre is home; and from the other views it comes back on its line`,
    rows.length ? `${rows.length}: ${rows.slice(0, 7).join('; ')}` : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);

// (Play: along the line, a repeat after another, and the line stays level)
for (const sigs of [['ff', 'fx'], ['f*', '22f']]) section(`${NOTE}, on ${sigs.join(' and ')}: Play`, async () => {
  const err0 = errors.length, rows = [], told = [];
  for (const sig of sigs) {
    const { ctx, page } = await stepped(`k=${sig}&chart=geodesic&print=pebbles&marks=1&dec=0`, 'laptop');
    const r = await page.evaluate(async () => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, g0 = fn.gone(); document.getElementById('go2').click();
      await S.frames(1200); const b1 = fn.band(), g1 = fn.gone(), pv = fn.paintView().geom; let A = K.grab(), worst = 0; const steps = [];
      for (let i = 0; i < 20; i++) { const a = fn.gone(); await S.frames(1); const B = K.grab(), c = fn.gone(), s = Math.asinh(c[2] / Math.hypot(1, c[5])) - Math.asinh(a[2] / Math.hypot(1, a[5])); steps.push(s * pv.S); worst = Math.max(worst, K.beyond(A, B, { dx: s * pv.S }).max); A = B; }
      return { b1, went: Math.acosh(Math.max(1, g0[8] * g1[8] - g0[2] * g1[2] - g0[5] * g1[5])), worst, step: steps[10] };
    });
    await ctx.close();
    told.push(`${sig} plays ${r.step.toFixed(2)} px a picture, ${pct(r.worst)} beyond it`);
    if (!(r.went > 0.5 && Math.abs(r.b1.off) < 1e-6 && Math.abs(r.b1.depth) < 1e-6 && Math.abs(r.step) > 0.2 && r.worst <= 0.04)) rows.push(`${sig} under Play for 20 s: its line stands ${JSON.stringify(r.b1)}, it goes ${r.step.toFixed(2)} px a picture and ${pct(r.worst)} of white beyond that`);
  }
  ok(rows.length === 0 && told.length === 2, `${sigs.join(' and ')}: Play goes along the line for 20 s with the line level, and nothing changes but the place`,
    rows.length ? `${rows.length}: ${rows.slice(0, 7).join('; ')}` : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);

// (the Jets' and the Fluid's fine window is one round of the picture, read again and again as far as the pane goes: src/fluid-child-plan.js, stripWindow. For an hour on Tue 29 Dec 2026 it was read by the card's own asinh, and from seven units out to the left the strip was noise)
section('The geodesic strip zoomed out as far as it goes, in the Jets: each repeat is the picture that the next one is, out to both ends of the pane, lying on the laptop and upright on the phone; and the finer window is what is read', async () => {
  const err0 = errors.length, rows = [], told = [];
  for (const [device, sig, more, by] of [['laptop', 'ff', '', 1], ['laptop', 'fx', '', 2], ['laptop', 'ff', '&tc=c3.1', 3], ['pixel-10', 'ff', '', 1]]) {
    const { ctx, page } = await stepped(`k=${sig}&chart=geodesic&print=jets&z=0.5&marks=0&dec=0${more}`, device), name = `${sig}${more} on the ${device}`;
    const r = await page.evaluate(async (by) => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow; await S.frames(240); await S.breathe();
      const G = fn.paintView().geom, len = by * fn.band().len * G.S, A = K.grab(2), d = K.beyond(A, A, G.upright ? { dy: 2 * len } : { dx: 2 * len }); let light = 0; for (const v of A.o) light = Math.max(light, v);
      return { chart: fn.state().chart, ...d, repeats: Math.max(G.W, G.H) / len, light, round: fn.fluid().hypZoomWin?.round || 0 };
    }, by);
    await ctx.close();
    told.push(`${name} ${r.repeats.toFixed(1)} rounds, ${pct(r.max)}`);
    // (a speck afloat is a pixel or two, and may be 5% of white in its cell; the noise was half of white in six hundred cells)
    if (!(r.chart === 'geodesic' && r.over <= 3 && r.light > 0.5 && r.round > 0)) rows.push(`${name}: a repeat is ${pct(r.max)} off the next one in the cell at (${r.x / 2}, ${r.y / 2}), ${r.over} cells by more than 5%; the window's round is ${r.round}`);
  }
  ok(rows.length === 0, 'ff, f× and ff in three colors at half the size: no more than three cells of 4 px are off their place in the next repeat by more than 5% of white', rows.length ? rows.join('; ') : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);
