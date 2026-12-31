import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest, state, viewsKeyOf } from '../harness.mjs';
import { inkAt } from '../helpers/drawing-seen.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- the conformal ring of a surface that is all funnel, ff, f×, f∗ and 22f: its band wound round, eight repeats (src/ring-chart.js; the units: test/tube-ring*.test.js)
const NOTE = 'his note of Mon 14 Dec 2026, 15:52 ("also maybe add the conformal ring. Uh, it could make sense for FX, FF, and F*, the siblings"), and his word of Tue 29 Dec 2026, 07:14, for eight repeats round and not one ("better picture")';
const TUBES = ['ff', 'fx', 'f*', '22f'], LISTED = ['disc', 'log', 'band', 'geodesic', 'ring'], NAMES = ['Poincaré disc', 'Log-radial disc', 'Band', 'Geodesic strip', 'Conformal ring'];
/** The list under the picture, opened by its key. */
const said = async (P) => { await P.click('#views-key'); await waitFrames(P, 8); return P.evaluate(() => { const v = window.orbiflow.views(); return { open: v.open, rows: v.rows.map((r) => [r.id, r.on, r.pic, r.name]) }; }); };
const go = async (P, hash, sig) => { await P.evaluate((h) => { location.hash = h; }, hash); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith(`k=${s}&`), sig, { timeout: 15000 }); await rest(P); };

section(`${NOTE}: it is the last in the list under the picture of these four surfaces and of no other of the plane's, and in the round of the key; each still opens on the band; a link that names it elsewhere opens what that surface has, and a frieze has the ring of its own`, async () => {
  const err0 = errors.length, bad = [];
  const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=ff');
  await rest(P);
  for (const sig of TUBES) {
    if (sig !== 'ff') { await P.evaluate(() => window.orbiflow.setChart('band')); await go(P, `k=${sig}`, sig); }
    const opens = (await state(P)).chart, l = await said(P);
    if (!(l.open && JSON.stringify(l.rows.map((r) => [r[0], r[2], r[3]])) === JSON.stringify(LISTED.map((id, i) => [id, true, NAMES[i]])))) bad.push(`${sig}: the list is ${JSON.stringify(l)}`);
    await P.click('#views-rows .views-row[data-view="ring"]'); await rest(P);
    const s = await state(P), key = await viewsKeyOf(P);
    if (!(s.chart === 'ring' && /(^|&)chart=ring(&|$)/.test(s.address) && key.chart === 'ring' && key.shown === 'ic-ring' && key.label === 'View: Conformal ring')) bad.push(`${sig}: chosen from the list it is ${s.chart}, at ${s.address}, and the key says ${JSON.stringify(key)}`);
    const round = []; for (let i = 0; i < LISTED.length; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P); round.push((await state(P)).chart); }
    if (opens !== 'band') bad.push(`${sig} opens in ${opens}`);
    if (round.join() !== LISTED.join()) bad.push(`${sig}: the key goes round by ${round}`);
    await P.keyboard.press('Escape'); await waitFrames(P, 4);
  }
  // (what has a body beside its funnels, what has none, a flat surface and a ball: a link names it there)
  for (const [sig, chart] of [['of', 'disc'], ['23f', 'disc'], ['3333', 'disc'], ['*642', 'disc'], ['23i', 'disc'], ['333', ''], ['532', '']]) {
    await go(P, `k=${sig}&chart=ring&print=chain&marks=0&dec=0`, sig);
    const s = await state(P), l = await said(P);
    if ((chart && s.chart !== chart) || /chart=ring/.test(s.address) || l.rows.some((r) => r[0] === 'ring')) bad.push(`${sig}, whose link names it: ${s.chart}, ${s.address}, with ${l.rows.map((r) => r[0])} in its list`);
    await P.keyboard.press('Escape'); await waitFrames(P, 4);
  }
  // (and a frieze has its own by that name, as before)
  await go(P, 'k=22i&chart=ring&print=chain&marks=0', '22i'); const flat = await state(P); if (!(flat.chart === 'ring' && flat.kind === 'E')) bad.push(`22∞ from a link to its ring: ${flat.chart}, ${flat.address}`);
  // (his choice stays his: chosen on a tube, away over a surface that has it not, and there again on the next tube)
  await go(P, 'k=ff&chart=ring&print=chain&marks=0', 'ff');
  const way = []; for (const sig of ['3333', 'f*']) { await P.fill('#custom-in', sig); await P.keyboard.press('Enter'); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith(`k=${s}&`), sig, { timeout: 15000 }); await rest(P); way.push(`${sig} ${(await state(P)).chart}`); }
  if (way.join() !== '3333 disc,f* ring') bad.push(`chosen on ff, and then ${way}`);
  await ctx.close();
  ok(bad.length === 0, 'ff, f×, f∗ and 22f: the list ends with the geodesic strip and the conformal ring, each with its drawing and its name, and the key goes round the five; they open on the band; elsewhere in the plane, on a flat surface and on a ball it is in no list, and a link that names it opens the surface\'s own view; a frieze has its own; chosen once it is there again on the next tube', bad.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

// (a hand turns the picture about the ring's middle, all of it by one angle: from frame to frame nothing changes but that. What a frame has beyond the turn is the painter's own, a copy that comes or goes, a line that jumps, a seam where the ring closes)
for (const [device, sig] of [['laptop', 'ff'], ['ipad-chrome', 'fx'], ['ipad-chrome', '22f'], ['pixel-10', 'f*']]) section(`${NOTE}, ${sig} on the ${device}: every print goes all the way round, eight times the same with no seam; a finger turns the picture by the angle that it goes round the middle, and nothing else changes as it goes, stops and lets go; a pull straight out does nothing`, async () => {
  const err0 = errors.length, rows = [], told = [], { ctx, page } = await stepped(`k=${sig}&chart=ring&print=chain&marks=1&dec=0`, device), prints = await page.evaluate(() => window.orbiflow.state().prints);
  for (const print of prints) {
    const r = await page.evaluate(async (print) => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, flows = /jets|fluid|fields|waves|draw/.test(print);
      fn.setPrint(print); for (let k = 0; k < 2; k++) { fn.setZoom(1, true); await S.frames(24); } document.getElementById('reset2').click(); await S.breathe(); await S.frames(flows ? 320 : 50); await S.breathe(); if (print === 'clocks') { fn.clocks(1.5); await S.frames(10); }
      if (/scrolls|clocks/.test(print)) for (let i = 0; i < 300 && !fn.clocks().fold; i++) { await S.breathe(); await S.frames(2); }
      const pane = document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2'), box = pane.getBoundingClientRect(), stage = document.getElementById('stage2').getBoundingClientRect(), G = fn.paintView().geom, eighth = (2 * Math.PI) / G.repeats, R = G.S / G.rn;
      // (the middle, as the picture that is read counts its pixels: the one at 0 has its own middle at a half)
      const about = { cX: box.left - stage.left + G.cx - 0.5, cY: box.top - stage.top + G.cy - 0.5 }, at = (a, far = R) => [box.left + G.cx + far * Math.sin(a), box.top + G.cy - far * Math.cos(a)];
      const hand = (type, [x, y], down) => pane.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
      const still = async (place, n = 24) => { for (let i = 0; i < n; i++) await S.frame(() => hand('pointermove', place, 1)); };
      /** Round by `da` a frame, the finger `far` from the middle: the worst change beyond the turn once it goes evenly, and the worst after the finger has stopped and let go. */
      const turn = async (da, far, n = 10) => {
        let a = 0.5, go = { max: 0 }, stop = { max: 0 };
        await S.frame(() => hand('pointerdown', at(a, far), 1)); for (let i = 0; i < 12; i++) { a += da; await S.frame(() => hand('pointermove', at(a, far), 1)); }
        let A = K.grab(); for (let i = 0; i < n; i++) { a += da; await S.frame(() => hand('pointermove', at(a, far), 1)); const B = K.grab(), d = K.beyond(A, B, { turn: da, ...about }); if (d.max > go.max) go = { ...d, at: i }; A = B; }
        await still(at(a, far));
        A = K.grab(); for (let i = 0; i < 16; i++) { await S.frame(i === 8 ? () => hand('pointerup', at(a, far), 0) : null); const B = K.grab(), d = K.beyond(A, B); if (d.max > stop.max) stop = { ...d, at: i }; A = B; }
        return { go, stop };
      };
      const A = K.grab(), out = { chart: fn.state().chart, print: fn.state().print, repeats: G.repeats, eighth: K.beyond(A, A, { turn: eighth, ...about }), half: K.beyond(A, A, { turn: eighth / 2, ...about }).max };
      /** How much the light changes over each eighth of the ring. */
      out.stirs = Array.from({ length: 8 }, (_, k) => { let lo = 9, hi = -9; for (let i = 0; i < 60; i++) for (let j = 1; j < 24; j++) { const a = ((k + i / 60) * Math.PI) / 4, far = G.Rpx * (G.hole + ((1 - G.hole) * j) / 24), x = Math.round(about.cX + far * Math.sin(a)), y = Math.round(about.cY - far * Math.cos(a)); if (x < 0 || y < 0 || x >= A.w || y >= A.h) continue; const q = 3 * (y * A.w + x), v = (A.o[q] + A.o[q + 1] + A.o[q + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; });
      if (flows) return out;
      Object.assign(out, { on: await turn(3 / R, R), back: await turn(-3 / R, 0.94 * G.Rpx) });
      document.getElementById('reset2').click(); await S.frames(40); await S.breathe(); await S.frames(10);
      // (a finger straight out over the waist: 40 px, and the picture stands)
      const before = K.grab(); await S.frame(() => hand('pointerdown', at(1, R - 20), 1)); for (let i = 1; i <= 12; i++) await S.frame(() => hand('pointermove', at(1, R - 20 + (40 * i) / 12), 1)); await still(at(1, R + 20), 8); await S.frame(() => hand('pointerup', at(1, R + 20), 0)); await S.frames(30); out.pulled = K.beyond(before, K.grab());
      // (an eighth of the way round by a hand, and the picture is itself again)
      for (let i = 0; i <= 40; i++) await S.frame(() => hand(i ? 'pointermove' : 'pointerdown', at(0.4 + (eighth * i) / 40), 1)); await still(at(0.4 + eighth)); await S.frame(() => hand('pointerup', at(0.4 + eighth), 0)); await S.frames(40); out.whole = K.beyond(before, K.grab());
      out.zoom = await window.__drive.zoom(1, 1.12, 24, 2);
      return out;
    }, print);
    const name = `${sig} in ${print} on the ${device}`;
    if (print === 'pants' && r.print !== print) continue;                       // (no pair of pants is on a tube)
    if (r.chart !== 'ring' || r.print !== print || r.repeats !== 8) { rows.push(`${name}: it shows ${r.chart} in ${r.print}, ${r.repeats} repeats round`); continue; }
    told.push({ name, ...r });
    if (Math.min(...r.stirs) < 0.25 * Math.max(...r.stirs) || !(r.stirs[1] > 0.02)) rows.push(`${name}: over the eighths of the ring its light goes up and down by ${r.stirs.map(pct)}`);
    // (the light on the Jets' ink comes from one side of the screen, and so it lies on another side of each of the eight: up to 9 % of white in a few cells)
    if (!(r.eighth.max <= (r.on ? 0.05 : 0.12))) rows.push(`${name}: turned by an eighth the picture is ${pct(r.eighth.max)} off itself at (${r.eighth.x}, ${r.eighth.y})`);
    // (a print of lines along the waist is the same at every place of it, and is no witness of the half)
    if (!(r.half > 0.05 || !/pebbles|commas|drops|scrolls|clocks/.test(print))) rows.push(`${name}: and by half of that ${pct(r.half)}`);
    if (!r.on) continue;
    for (const [how, d] of [['on', r.on], ['back', r.back]]) {
      if (!(d.go.max <= 0.05)) rows.push(`${name}, turned ${how}: ${pct(d.go.max)} of white beyond the turn in the cell at (${d.go.x}, ${d.go.y}), in frame ${d.go.at}`);
      if (!(d.stop.max <= 0.015)) rows.push(`${name}, turned ${how}, the hand stopped: ${pct(d.stop.max)} in the cell at (${d.stop.x}, ${d.stop.y}), ${d.stop.at} frames later`);
    }
    if (!(r.pulled.max <= 0.015)) rows.push(`${name}: a finger straight out has changed it by ${pct(r.pulled.max)} at (${r.pulled.x}, ${r.pulled.y})`);
    if (!(r.whole.max <= 0.02)) rows.push(`${name}: turned by a hand as far as an eighth it is ${pct(r.whole.max)} off itself at (${r.whole.x}, ${r.whole.y})`);
    if (!(r.zoom.max <= 0.09)) rows.push(`${name}: in a pinch to 1.12 a cell changes by ${pct(r.zoom.max)} beyond the zoom, at (${r.zoom.x}, ${r.zoom.y}) and ${r.zoom.at}`);
  }
  await ctx.close();
  const most = (f, of = told) => { const b = of.reduce((a, r) => (f(r) > f(a) ? r : a)); return `${pct(f(b))}, ${b.name}`; }, moved = told.filter((r) => r.on);
  ok(rows.length === 0 && told.length >= 14, `every print on ${sig} on the ${device}: the pattern is there all the way round, and turned by an eighth it is itself; under a finger either way round no cell of 8 px changes its light by more than 5% beyond the turn, and by 1.5% where the hand stops and lets go, or pulls straight out; after an eighth by hand it is itself again; and a pinch grows it and nothing else`,
    rows.length ? `${rows.length}: ${rows.slice(0, 9).join('; ')}` : `(${told.length} pictures; an eighth on ${most((r) => r.eighth.max)}; beyond a turn ${most((r) => Math.max(r.on.go.max, r.back.go.max), moved)}; after a stop ${most((r) => Math.max(r.on.stop.max, r.back.stop.max), moved)}; by an eighth of the hand ${most((r) => r.whole.max, moved)}; in a pinch ${most((r) => r.zoom.max, moved)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) section(`${NOTE}, on the ${device.id}: what a hand takes of it goes round with the hand, its address opens it again, Centre is home, and it comes back from the other views as it was`, async () => {
  const err0 = errors.length, rows = [], told = [], ROUND = 2 * Math.PI;
  const INV = (g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]], by = (M, q) => [0, 3, 6].map((i) => M[i] * q[0] + M[i + 1] * q[1] + M[i + 2] * q[2]);
  const { ctx, page: P } = await openBare(contextOf(device), 'k=ff&chart=ring&print=pebbles&marks=0');
  await rest(P);
  const cdp = device.touch ? await ctx.newCDPSession(P) : null, r = await P.evaluate(() => { const b = document.getElementById('c2').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
  const finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) }), ring = () => P.evaluate(() => { const { cx, cy, Rpx, S, rn } = window.orbiflow.paintView().geom; return { cx, cy, Rpx, R: S / rn }; });
  // (a place of the pattern, by the point of the plane that it stood at as the page opened: `gone` is the plane's own motion since)
  const taken = async (p) => { const t = await P.evaluate(([x, y]) => ({ p: window.orbiflow.disc.toPoint(x, y).p, g: window.orbiflow.gone() }), [p[0] - r[0], p[1] - r[1]]); return by(INV(t.g), t.p); };
  /** How far from the finger's own direction out of the middle that place stands now, px along the finger's circle; and from its own circle. */
  const off = async (q, p, far, g) => { const now = await P.evaluate(() => window.orbiflow.gone()), [x, y] = await P.evaluate((p) => window.orbiflow.disc.toScreen(p), by(now, q)), to = [p[0] - r[0] - g.cx, p[1] - r[1] - g.cy], a = Math.atan2(y - g.cy, x - g.cx) - Math.atan2(to[1], to[0]); return [Math.abs(a - ROUND * Math.round(a / ROUND)) * Math.hypot(...to), Math.abs(Math.hypot(x - g.cx, y - g.cy) - far)]; };
  const down = (p) => (device.touch ? finger('touchStart', [p]) : P.mouse.move(...p).then(() => P.mouse.down())), to = (p) => (device.touch ? finger('touchMove', [p]) : P.mouse.move(...p)), up = () => (device.touch ? finger('touchEnd', []) : P.mouse.up());
  let most = 0, strokes = 0;
  for (const sig of TUBES) {
    if (sig !== 'ff') await go(P, `k=${sig}&chart=ring&print=pebbles&marks=0&dec=0`, sig);
    // (round along the waist, the other way and inwards over the seam, and by the rim: the angle, and how far out it is, of the waist's radius)
    for (const [from, there] of [[[0.3, 1], [1.4, 1]], [[-2.6, 1.3], [-3.9, 0.8]], [[2, 1.5], [1.2, 1.5]]]) {
      const g = await ring(), at = ([a, f]) => { const far = Math.min(f * g.R, 0.96 * g.Rpx); return [r[0] + g.cx + far * Math.sin(a), r[1] + g.cy - far * Math.cos(a)]; }, far = Math.min(from[1] * g.R, 0.96 * g.Rpx), way = (t) => at([from[0] + (there[0] - from[0]) * t, from[1] + (there[1] - from[1]) * t]), q = await taken(way(0));
      await down(way(0)); for (let i = 1; i <= 14; i++) { await to(way(i / 14)); await P.waitForTimeout(12); }
      await P.waitForTimeout(240); await waitFrames(P, 3); const held = await off(q, way(1), far, g); await up(); await rest(P); const left = await off(q, way(1), far, g), b = await P.evaluate(() => window.orbiflow.band());
      most = Math.max(most, ...held, ...left); strokes++;
      if (!(Math.max(...held, ...left) <= 0.6 && b.off < 1e-6 && Math.abs(b.depth) < 1e-6)) rows.push(`${device.id}, ${sig}, from ${from} to ${there}: the place taken is ${held.map((v) => v.toFixed(2))} px from the hand's way out and its own circle, and ${left.map((v) => v.toFixed(2))} once it has let go, and its waist ${b.off.toExponential(1)} off its circle`);
    }
    // the address of where a hand has left it, zoomed, on a page of its own: the same picture; and Centre
    await P.evaluate(() => window.orbiflow.setZoom(1.4)); await rest(P);
    const snap = (Q) => Q.evaluate(() => { const D = window.orbiflow.disc, w = document.getElementById('c2').getBoundingClientRect(), G = window.orbiflow.paintView().geom; return [-0.4, 0.3].flatMap((a) => { const at = D.toPoint(G.cx + (G.S / G.rn) * Math.sin(a), G.cy - (G.S / G.rn) * Math.cos(a)); return at ? at.p.slice(0, 2) : [NaN, w.width]; }); }), mine = (await state(P)).address, here = await snap(P);
    const { ctx: c2, page: Q } = await openBare(contextOf(device), mine); await rest(Q);
    const theirs = (await state(Q)).address, there = await snap(Q); await Q.click('#reset2'); await rest(Q); const home = (await state(Q)).address; await c2.close();
    // (a view that lies half a turn on is told by pi or by its opposite, and is one)
    const oneWay = (a) => a.replaceAll('-3.1415926536', '3.1415926536');
    if (!(oneWay(theirs) === oneWay(mine) && here.every((v, i) => Math.abs(v - there[i]) < 2e-3 * (1 + Math.abs(v))))) rows.push(`${device.id}, ${sig}: ${mine} opens as ${theirs}, ${here.map((v) => v.toFixed(3))} for ${there.map((v) => v.toFixed(3))}`);
    if (/[&](v|pan|z)=/.test(home)) rows.push(`${device.id}, ${sig}: at Centre its address is ${home}`);
    // through the other views and back
    for (const other of ['disc', 'band', 'log', 'geodesic']) { await P.evaluate((k) => window.orbiflow.setChart(k), other); await rest(P); await P.evaluate(() => window.orbiflow.setChart('ring')); await rest(P); const b = await P.evaluate(() => window.orbiflow.band()); if (!(b.off < 1e-6 && Math.abs(b.depth) < 1e-6 && (await state(P)).chart === 'ring')) rows.push(`${device.id}, ${sig}: back from ${other} its waist stands ${JSON.stringify(b)}`); }
  }
  told.push(`${device.id}: ${strokes} strokes, ${most.toFixed(2)} px under the hand`);
  await ctx.close();
  ok(rows.length === 0 && told.length === 1, `ff, f×, f∗ and 22f under ${device.touch ? 'a finger' : 'the mouse'} on the ${device.id}: round either way, in and out and over the seam the place taken stands within 0.6 px of the hand's way out of the middle and on its own circle, held and let go; the address of what a hand has left opens as the same picture, and Centre is home; and from the other views it comes back on its waist`,
    rows.length ? `${rows.length}: ${rows.slice(0, 7).join('; ')}` : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);

// (under a slider the fluid's piece is of a moment ago in most pictures, src/fluid-ring-round.js, ownScale. By the Length of now it did not go round: the ring was cut from rim to hole at its foot, and all but its top leapt with every new piece; and on the strip each repeat but the middle one
//  leapt half as far as it is long, or left its balls behind in a row, until Tue 29 Dec 2026)
section(`${NOTE}, and of the geodesic strip, under the slider of the Length in the Jets: in every picture of a pull each repeat is the likeness of the next, all the way round and out to both ends of the pane, and none leaps when the fluid has a new piece`, async () => {
  const err0 = errors.length, rows = [], told = [];
  for (const [sig, chart, to] of [['ff', 'ring', 2.9], ['ff', 'geodesic', 2.9], ['22f', 'ring', 2], ['fx', 'geodesic', 2]]) {
    const { ctx, page } = await stepped(`k=${sig}&chart=${chart}&print=jets&marks=0&dec=0`, 'laptop');
    const r = await page.evaluate(async (to) => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, el = document.querySelector('.card input[type=range]'), from = Number(el.value), out = { from, steps: [], off: { max: 0 }, windows: 0 }; await S.frames(240);
      const about = () => { const G = fn.paintView().geom, box = document.getElementById('c2').getBoundingClientRect(), stage = document.getElementById('stage2').getBoundingClientRect(); return G.len ? { turn: (2 * Math.PI) / G.repeats, cX: box.left - stage.left + G.cx - 0.5, cY: box.top - stage.top + G.cy - 0.5 } : { dx: Number(el.value) * G.S }; };
      let A = K.grab();
      for (let i = 1; i <= 44; i++) {
        await S.frame(() => { if (i > 40) return; el.value = String(from + ((to - from) * i) / 40); el.dispatchEvent(new Event('input', { bubbles: true })); if (i === 40) el.dispatchEvent(new Event('change', { bubbles: true })); });
        const B = K.grab(); let sum = 0; for (let k = 0; k < B.o.length; k += 7) sum += Math.abs(B.o[k] - A.o[k]); out.steps.push((7 * sum) / B.o.length); if (i % 4 === 1) { const d = K.beyond(B, B, about()); if (d.max > out.off.max) out.off = { ...d, at: i }; } A = B;
      }
      return { ...out, chart: fn.state().chart, to: Number(el.value) };
    }, to);
    await ctx.close();
    const name = `${sig} on the ${chart === 'ring' ? 'ring' : 'strip'} from ${r.from} to ${r.to}`, pull = r.steps.slice(1, 40), middle = [...pull].sort((a, b) => a - b)[20], worst = Math.max(...pull), after = Math.max(...r.steps.slice(40));
    told.push(`${name}: a repeat is ${pct(r.off.max)} off the next at the most; a picture changes by ${pct(middle)}, at the most ${pct(worst)}, and by ${pct(after)} once the slider stands`);
    if (r.chart !== chart || !(Math.abs(r.to - to) < 0.02)) rows.push(`${name}: it shows ${r.chart}`);
    // (the light on the ink comes from one side of the screen: on the ring it lies on another side of each repeat, up to 9 % of white in a few cells)
    if (!(r.off.max <= (chart === 'ring' ? 0.15 : 0.07))) rows.push(`${name}: in picture ${r.off.at} a repeat is ${pct(r.off.max)} off the next one at (${r.off.x}, ${r.off.y})`);
    // (the slider goes by hundredths, so one picture in three or four goes twice as far as the others)
    if (!(worst < 2.6 * middle && after < 1.5 * middle)) rows.push(`${name}: a picture leaps, ${pct(worst)} for ${pct(middle)} in the pull, ${pct(after)} after it`);
  }
  ok(rows.length === 0 && told.length === 4, 'ff, 22f and f× in the Jets under the slider of the Length, on the ring and on the strip: in each picture every repeat is the next one\'s likeness, and none changes by much more than the others do', rows.length ? rows.slice(0, 7).join('; ') : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);

// (Play: round, as many px of the waist a second as along the band's; by a way of its list a repeat in a period at speed 1, either way round; and the waist stays on its circle)
for (const sigs of [['ff', 'fx'], ['f*', '22f']]) section(`${NOTE}, on ${sigs.join(' and ')}: Play goes round, as fast on the screen as along the band, and by a way of its list a repeat in a period, either way; and nothing changes but the turn`, async () => {
  const err0 = errors.length, rows = [], told = [];
  for (const sig of sigs) {
    const { ctx, page } = await stepped(`k=${sig}&chart=ring&print=pebbles&marks=1&dec=0`, 'laptop');
    const r = await page.evaluate(async () => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, along = (g) => Math.asinh(g[2] / Math.hypot(1, g[5])), out = {};
      /** How far along the waist it goes a picture, over 60 of them, and once more by the way `chosen` in the list. */
      const pace = async () => { const a = along(fn.gone()); await S.frames(60); return (along(fn.gone()) - a) / 60; }, choose = async (chosen) => { fn.path.open(); await S.frames(30); const row = [...document.querySelectorAll('#path-ways .path-way')].find((b) => b.textContent.trim().endsWith(chosen)); row?.click(); await S.frames(200); return !!row; };
      fn.setChart('band'); await S.frames(40); document.getElementById('go2').click(); await S.frames(200); out.band = 60 * (await pace()) * fn.paintView().geom.S; document.getElementById('go2').click(); await S.frames(60);
      fn.setChart('ring'); await S.frames(40); document.getElementById('reset2').click(); await S.frames(60); document.getElementById('go2').click(); await S.frames(600);
      const G = fn.paintView().geom, box = document.getElementById('c2').getBoundingClientRect(), stage = document.getElementById('stage2').getBoundingClientRect(), about = { cX: box.left - stage.left + G.cx - 0.5, cY: box.top - stage.top + G.cy - 0.5 };
      out.stands = fn.band(); out.ring = 60 * (await pace()) * G.S; out.len = G.len; let A = K.grab(); out.worst = 0;
      for (let i = 0; i < 20; i++) { const a = along(fn.gone()); await S.frames(1); const B = K.grab(), turn = G.rn * (along(fn.gone()) - a); out.worst = Math.max(out.worst, K.beyond(A, B, { turn, ...about }).max); A = B; }
      for (const way of ['CW', 'CCW']) out[way] = (await choose(way)) ? await pace() : null;
      return out;
    });
    await ctx.close();
    // (a period is six seconds)
    const legs = (v) => (v === null ? NaN : (360 * v) / r.len);
    told.push(`${sig}: ${r.band.toFixed(0)} px a second along the band, ${r.ring.toFixed(0)} of the waist round the ring; clockwise ${legs(r.CW).toFixed(2)} of a repeat in a period, and the other way ${legs(r.CCW).toFixed(2)}; ${pct(r.worst)} beyond the turn`);
    if (!(Math.abs(r.stands.off) < 1e-6 && Math.abs(r.stands.depth) < 1e-6 && Math.abs(r.ring) > 50 && Math.abs(r.ring - r.band) < 0.02 * Math.abs(r.band) && Math.abs(legs(r.CW) - 1) < 0.03 && Math.abs(legs(r.CCW) + 1) < 0.03 && r.worst <= 0.05)) rows.push(`${sig}: its waist stands ${JSON.stringify(r.stands)}; ${told.at(-1)}`);
  }
  ok(rows.length === 0 && told.length === 2, `${sigs.join(' and ')}: Play turns the ring as fast on the screen as it takes the band along, by a way of its list a repeat in a period, both ways, with the waist on its circle, and nothing changes but the turn`,
    rows.length ? `${rows.length}: ${rows.slice(0, 7).join('; ')}` : `(${told.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);

// (what is drawn is told by its steps, and twenty units round those have no digits left: a third of a long ring took no mark, and a wheel stopped at 59 degrees with the hand gone on; and the copy under the hand has a color of its own. test/tube-ring-draw.test.js has it at every
// Length, under every assignment)
section(`${NOTE}, in Draw with three colors at a Length of 7: every place all the way round takes a mark, in the ink that was chosen, and a wheel goes round with the hand that carries it, and back`, async () => {
  const err0 = errors.length, rows = [], { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=ff&c=7_0_1&chart=ring&print=draw&marks=0&dec=0&tc=c3.1');
  await P.waitForFunction(() => window.orbiflow.draw().on, null, { timeout: 15000 }); await rest(P);
  const act = (what, arg) => P.evaluate(([w, v]) => window.orbiflow.drawDo(w, v), [what, arg]), many = async () => (await act('items')).length, g = await P.evaluate(() => { const { cx, cy, S, rn } = window.orbiflow.paintView().geom, b = document.getElementById('c2').getBoundingClientRect(); return [b.x + cx, b.y + cy, S / rn]; });
  const at = (deg) => [g[0] + g[2] * Math.sin((deg * Math.PI) / 180), g[1] - g[2] * Math.cos((deg * Math.PI) / 180)], turn = (from, by, n = Math.ceil(Math.abs(by) / 4)) => Array.from({ length: n + 1 }, (_, i) => at(from + (by * i) / n));
  const drag = async (way) => { await P.mouse.move(...way[0]); await P.mouse.down(); for (const p of way.slice(1)) { await P.mouse.move(...p); await waitFrames(P, 1); } await P.mouse.up(); await waitFrames(P, 3); };
  await act('clear'); await act('tool', 'pen'); await act('ink', 'c1'); await act('set', { sizePx: 16 });
  // (each by itself: the copies of a mark have the other two colors. At 60 and at 180 degrees the places are the farthest from where the colors come again)
  const inks = [];
  for (let deg = -180; deg < 180; deg += 30) { await act('clear'); await drag(turn(deg, 6)); const ink = await inkAt(P, at(deg + 3)); if ((await many()) !== 1 || !(ink?.[3] > 200)) rows.push(`at ${deg} degrees ${await many()} marks are made, and there is ${ink} there`); else inks.push([deg, ink]); }
  for (const [deg, ink] of inks) if (Math.max(...ink.map((v, i) => Math.abs(v - inks[0][1][i]))) > 6) rows.push(`the mark at ${deg} degrees is ${ink}, and the one at ${inks[0][0]} is ${inks[0][1]}`);
  const other = await inkAt(P, at(inks.at(-1)?.[0] + 3 + 40));
  if (inks.length && !(other?.[3] > 200 && Math.max(...other.map((v, i) => Math.abs(v - inks[0][1][i]))) > 40)) rows.push(`the next copy of the last mark is ${other}`);
  await act('clear'); await act('tool', 'wheel'); await drag(turn(20, 5));
  for (const [from, by] of [[20, 200], [220, -310]]) { await drag(turn(from, by)); const said = await act('grip', at(from + by)); if ((await many()) !== 1 || said !== 'move') rows.push(`carried from ${from} degrees by ${by}: ${await many()} wheels, and the place under the hand takes it by "${said}"`);
    // (one step back it has its two places where he took it, and one on where he left it)
    for (const [step, deg] of [['undo', from], ['redo', from + by]]) { await act(step); const is = await act('grip', at(deg)); if (is !== 'move') rows.push(`${step} after that: the wheel's place at ${deg} degrees takes it by "${is}"`); } }
  // (and by the next copy, that a tap has chosen)
  await P.mouse.click(...at(-50)); await waitFrames(P, 3); await drag(turn(-50, 240)); { const said = await act('grip', at(190)); if ((await many()) !== 1 || said !== 'move') rows.push(`its next copy carried from -50 degrees by 240: ${await many()} wheels, and the place under the hand takes it by "${said}"`); }
  // (a line that goes in to the hole and out on the other side: two lines, and nothing half-way round the ring between them, where 125 degrees is between two copies of either)
  await act('clear'); await act('tool', 'pen'); { const [a, b] = [at(100), at(270)]; await drag(Array.from({ length: 21 }, (_, i) => [0, 1].map((j) => a[j] + ((b[j] - a[j]) * i) / 20))); const ink = await inkAt(P, at(125)); if ((await many()) !== 2 || ink?.[3] > 60) rows.push(`over the hole: ${await many()} lines, and ${ink} on the waist beside them`); }
  await ctx.close();
  ok(rows.length === 0 && inks.length === 12, 'ff at a Length of 7 with three colors: the pen makes its mark at each of twelve places round the ring, in the color that was chosen and with the next copy in another; a wheel is under the hand that has carried it 200 degrees round, and 310 back, and by its next copy 240; and a line over the hole is two, with nothing between', rows.length ? `${rows.length}: ${rows.slice(0, 7).join('; ')}` : `(${inks[0][1].slice(0, 3)}, and beside it ${other.slice(0, 3)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
