import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest, settled, state } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { printsOn } from '../helpers/prints-on.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- the band, the fourth chart of the hyperbolic plane (src/chart.js, src/band-line.js; the units: test/band.test.js)
const BAND_NOTE = 'his note of Sat 12 Dec 2026, 22:03, at of, from the iPad ("maybe add some extra interesting views for weird surfaces like OF ... Maybe there is a surface uniquely suited for OF, symmetry, so feel free to add it if so")';

section(`${BAND_NOTE}: on the band a surface with a funnel is a frieze: the line round the waist lies level across the middle, the funnel's empty side over it and the pattern under it, and a slide by the way round lays the picture on itself`, async () => {
  const err0 = errors.length, rows = [], said = [];
  // (a funnel and two, beside handles, beside cone points, beside a mirror (f*), and alone; the Moebius strip fx, and 22f with two half turns on its line; and a surface with none, cut
  // once: its line is the cut's waist. The hand slides the picture along the strip by the whole way round, in strokes that
  // stop before they let go, and then by a half, where the picture is another one)
  for (const device of ['ipad-chrome', 'pixel-10']) for (const [sig, cut = ''] of [['of'], ['f*'], ['oof'], ['off'], ['ff'], ['fx', '&dec=0'], ['22f'], ['23f'], ['3333', '&p=01a.a23&c=2.9_0.2_1']]) {
    const { ctx, page } = await stepped(`k=${sig}${cut}&chart=band&print=chain&marks=1`, device);
    const r = await page.evaluate(async () => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, b = fn.band ? fn.band() : null; if (!b) return { chart: fn.state().chart };
      const pane = document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2'), box = pane.getBoundingClientRect(), unit = box.height / Math.PI;
      const hand = (type, x, y, down) => pane.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
      const slide = async (px) => { for (let left = px; left > 1e-6;) { const d = Math.min(left, 0.5 * box.width), x = box.left + 0.25 * box.width, y = box.top + 0.7 * box.height; await S.frame(() => hand('pointerdown', x, y, 1)); for (let i = 1; i <= 16; i++) await S.frame(() => hand('pointermove', x + (d * i) / 16, y, 1)); for (let i = 0; i < 30; i++) await S.frame(() => hand('pointermove', x + d, y, 1)); await S.frame(() => hand('pointerup', x + d, y, 0)); await S.frames(40); left -= d; } };
      // (how much the light of the cells of a row goes up and down: nothing of the pattern in the upper half)
      const stir = (A, f0, f1) => { let m = 0; for (let y = Math.round(f0 * A.h); y < f1 * A.h; y += 8) { let lo = 9, hi = -9; for (let x = 40; x < A.w - 40; x += 3) { const v = A.o[3 * (y * A.w + x) + 1]; if (v < lo) lo = v; if (v > hi) hi = v; } m = Math.max(m, hi - lo); } return m; };
      const A = K.grab(), g0 = fn.gone(); await slide(b.len * unit); const b1 = fn.band(), whole = K.beyond(A, K.grab()), g1 = fn.gone(); await slide(0.5 * b.len * unit);
      return { b, b1, whole, half: K.beyond(A, K.grab()), up: stir(A, 0.06, 0.4), down: stir(A, 0.6, 0.94), went: Math.acosh(Math.max(1, g0[8] * g1[8] - g0[2] * g1[2] - g0[5] * g1[5])), chart: fn.state().chart };
    });
    await ctx.close();
    const name = `${sig} on the ${device}`; if (!r.b) { rows.push(`${name}: there is no band, it shows ${r.chart}`); continue; }
    said.push(`${name} ${r.b.len.toFixed(2)} round: ${pct(r.whole.max)}, by a half ${pct(r.half.max)}`);
    const funnel = /f/.test(sig), tube = ['ff', 'f*', 'fx', '22f'].includes(sig);
    if (!(r.b.kind === (funnel ? 'funnel' : 'cut') && Math.abs(r.b.depth) < 1e-6 && Math.abs(r.b1.depth) < 1e-6 && Math.abs(r.b1.len - r.b.len) < 1e-6)) rows.push(`${name}: it stands by ${JSON.stringify(r.b)}, and after the slide by ${JSON.stringify(r.b1)}`);
    if (!(r.went > 0.9 * r.b.len)) rows.push(`${name}: the hand slid the picture by ${r.went.toFixed(2)} of ${r.b.len.toFixed(2)}`);
    if (!(r.whole.max <= 0.02 && r.half.max > 0.1)) rows.push(`${name}: after a slide by the whole way round the picture is ${pct(r.whole.max)} off itself at (${r.whole.x}, ${r.whole.y}), ${r.whole.over} cells by more than 5%; after one and a half, ${pct(r.half.max)}`);
    if (funnel && !tube && !(r.up < 0.02 && r.down > 0.1)) rows.push(`${name}: over the waist the light of a row goes up and down by ${pct(r.up)}, under it by ${pct(r.down)}`);
  }
  ok(rows.length === 0 && said.length === 18, 'of, f∗, oof, off, ff, f×, 22f, 23f and 3333 cut once, at the iPad\'s size and the phone\'s: slid by a finger along the strip by the length of its line, the picture is the one it was, no cell of 8 px off by more than 2% of white; by half of it, it is another; and over a funnel\'s waist, but where there is a second on its other side, there is the funnel\'s tint and nothing of the pattern',
    rows.length ? rows.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 38);

section(`${BAND_NOTE}: every print is drawn on the band, at rest, while the picture slides and where a hand leaves it, on his three kinds of screen, out to its two edges`, async () => {
  const err0 = errors.length, rows = [], said = [];
  // (every print the page has. Along the strip a slide moves the whole sheet, so from frame to frame nothing changes but
  // the place: what a frame has beyond the shift is the painter's own, a band that comes or goes, a mark that jumps. And
  // the two edges are the half-plane's rim twice over: the last of the picture is as even there as it is at the half-plane's
  // foot, and there is none of the page's own ground: his notes of Fri 11 Dec 2026, 20:44, "add the very last point, which
  // fills in the jagged edge completely", and 16:40, of the black strip under the half-plane)
  for (const [device, sigs] of [['ipad-chrome', ['3333', 'of']], ['laptop', ['3333']], ['pixel-10', ['of']]]) for (const sig of sigs) {
    const { ctx, page } = await stepped(`k=${sig}&chart=band&print=chain&marks=0`, device), prints = await page.evaluate(() => window.orbiflow.state().prints);
    for (const print of printsOn(sig, prints)) {
      const r = await page.evaluate(async (print) => {
        const S = window.__step, K = window.__ink, fn = window.orbiflow, flows = /jets|fluid|fields|waves|draw/.test(print), LIN = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        const put = async (chart) => { if (fn.state().chart !== chart) fn.setChart(chart); fn.setPrint(print); await S.breathe(); await S.frames(flows ? 150 : 50); await S.breathe(); if (print === 'clocks') { fn.clocks(1.5); await S.frames(10); }
          // (the Clocks and the Scrolls are drawn by the older painter until the program of the one at every pixel is made, behind the page's back and by
          //  the real clock; the two differ by a rim, and change places when no hand is at the picture: a visit's first seconds, not this check's matter)
          if (/scrolls|clocks/.test(print)) for (let i = 0; i < 300 && !fn.clocks().fold; i++) { await S.breathe(); await S.frames(2); }
          return K.grab(); };
        const g = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).map((v) => LIN(Number(v) / 255));
        // (the share of some rows that is not the page's own ground; and how much the light goes up and down along them, from one cell of 4 px to the next)
        const inked = (A, y0, y1) => { let n = 0, all = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < A.w; x += 2) { const i = 3 * (y * A.w + x); all++; if (Math.abs(A.o[i] - g[0]) + Math.abs(A.o[i + 1] - g[1]) + Math.abs(A.o[i + 2] - g[2]) > 0.004) n++; } return n / all; };
        const uneven = (A, y0) => { const c = []; for (let x = 0; x + 4 <= A.w; x += 4) { let v = 0; for (let y = y0; y < y0 + 3; y++) for (let k = 0; k < 4; k++) { const i = 3 * (y * A.w + x + k); v += A.o[i] + A.o[i + 1] + A.o[i + 2]; } c.push(v / 36); } let m = 0; for (let i = 1; i < c.length; i++) m += Math.abs(c[i] - c[i - 1]); return m / (c.length - 1); };
        const A = await put('band'), st = fn.state();
        const out = { chart: st.chart, print: st.print, ink: inked(A, Math.round(A.h / 2), A.h - 4), rim: Math.min(inked(A, 0, 3), inked(A, A.h - 3, A.h)), edge: Math.max(uneven(A, 1), uneven(A, A.h - 4)), drag: null, stop: null };
        if (st.chart === 'band' && !flows) { out.drag = await window.__drive.drag(24, 2); out.stop = await window.__drive.stop(2); }
        const U = await put('uhp'); out.foot = uneven(U, U.h - 4);
        return out;
      }, print);
      const name = `${sig} in ${print} on the ${device}`; if (r.chart !== 'band') { rows.push(`${name}: it shows ${r.chart}`); break; }
      said.push({ name, print, ...r });
      if (r.print !== print) rows.push(`${name}: it shows ${r.print}`);
      if (print === 'draw') { if (!(r.ink > 0.02)) rows.push(`${name}: ${pct(r.ink)} of the lower half is drawn`); continue; }
      if (!(r.ink > 0.1)) rows.push(`${name}: ${pct(r.ink)} of the lower half is drawn`);
      if (!/scrolls|clocks/.test(print) && !(r.rim > 0.85)) rows.push(`${name}: ${pct(1 - r.rim)} of an edge is the page's bare ground`);
      // (of's half-plane stands with a funnel over half of its foot, an even tint: 3333, all pattern, is what can be set beside it)
      if (sig === '3333' && !/jets|fluid/.test(print) && !(r.edge <= 1.5 * r.foot + 0.005)) rows.push(`${name}: along an edge the light goes up and down by ${pct(r.edge)} a cell, at the half-plane's foot by ${pct(r.foot)}`);
      if (r.drag && !(r.drag.max <= 0.04 && r.drag.frames === 24)) rows.push(`${name}, sliding: ${pct(r.drag.max)} of white beyond the slide in the cell at (${r.drag.x}, ${r.drag.y}), ${r.drag.at}`);
      if (r.stop && !(r.stop.max <= 0.01 && r.stop.frames === 40)) rows.push(`${name}, the hand stopped: ${pct(r.stop.max)} in the cell at (${r.stop.x}, ${r.stop.y}), ${r.stop.at} frames later (${r.stop.was} → ${r.stop.is})`);
    }
    await ctx.close();
  }
  const most = (f) => { const b = said.reduce((a, r) => (f(r) > f(a) ? r : a), said[0]); return b ? `${pct(f(b))}, ${b.name}` : 'none'; };
  ok(rows.length === 0 && said.length >= 4 * 14, 'each of the fourteen prints on 3333 and on of: the band is drawn out to both its edges, on 3333 as evenly there as the half-plane is at its foot; slid by a finger no cell of 8 px changes its light by more than 4% beyond the slide, and where the hand stops and lets go nothing changes by 1%',
    rows.length ? `${rows.length}: ${rows.slice(0, 8).join('; ')}` : `(${said.length} pictures; the most beyond a slide ${most((r) => (r.drag ? r.drag.max : 0))}; after a stop ${most((r) => (r.stop ? r.stop.max : 0))}; along an edge ${most((r) => r.edge)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
  if (process.env.BAND_SAYS) console.log(said.map((r) => `${r.name}: ink ${pct(r.ink)} rim ${pct(r.rim)} edge ${pct(r.edge)} foot ${pct(r.foot)} drag ${r.drag ? pct(r.drag.max) : '-'} stop ${r.stop ? pct(r.stop.max) : '-'}`).join('\n'));
}, 60);

section(`${BAND_NOTE}: a hand on the band: the place it takes stays under it, along the strip and across it, under a mouse, a finger and two fingers, and the picture is never left turned`, async () => {
  const err0 = errors.length, rows = [], said = [];
  // (a place of the pattern is known by the point of the plane it stood at as the page opened: `gone` is the motion since)
  const INV = '(g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]]', by = (M, q) => [0, 3, 6].map((i) => M[i] * q[0] + M[i + 1] * q[1] + M[i + 2] * q[2]);
  for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=of&chart=band&print=chain&marks=0');
    await rest(P);
    const cdp = device.touch ? await ctx.newCDPSession(P) : null, r = await P.evaluate(() => { const b = document.getElementById('c2').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
    const X = (f) => r[0] + f * r[2], Y = (f) => r[1] + f * r[3], finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) });
    const taken = async (at) => { const t = await P.evaluate(([x, y]) => ({ p: window.orbiflow.disc.toPoint(x, y).p, g: window.orbiflow.gone() }), [at[0] - r[0], at[1] - r[1]]); return by(eval(INV)(t.g), t.p); };
    const off = async (q, at) => { const g = await P.evaluate(() => window.orbiflow.gone()), s = await P.evaluate((p) => window.orbiflow.disc.toScreen(p), by(g, q)); return Math.hypot(s[0] + r[0] - at[0], s[1] + r[1] - at[1]); };
    const down = (at) => (device.touch ? finger('touchStart', [at]) : P.mouse.move(...at).then(() => P.mouse.down())), to = (at) => (device.touch ? finger('touchMove', [at]) : P.mouse.move(...at)), up = () => (device.touch ? finger('touchEnd', []) : P.mouse.up());
    let most = 0, after = 0, tilt = 0, strokes = 0, turned = 0;
    for (const sig of ['of', 'f*', 'fx', '3333', '*642', '23i']) {
      if (sig !== 'of') { await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=band&print=chain&marks=0&dec=0`); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&'), sig, { timeout: 15000 }); await rest(P); }
      if (!(await P.evaluate(() => !!window.orbiflow.band && !!window.orbiflow.band()))) { rows.push(`${device.id}, ${sig}: there is no band`); continue; }
      for (const path of [[[0.4, 0.7], [0.62, 0.7]], [[0.5, 0.76], [0.46, 0.57]], [[0.6, 0.34], [0.42, 0.62]], [[0.35, 0.45], [0.5, 0.45], [0.5, 0.7], [0.35, 0.7], [0.35, 0.45]]]) {
        const at = path.map(([a, b]) => [X(a), Y(b)]), q = await taken(at[0]), g0 = await P.evaluate(() => window.orbiflow.gone());
        await down(at[0]);
        for (let k = 1; k < at.length; k++) for (let i = 1; i <= 10; i++) { await to([at[k - 1][0] + ((at[k][0] - at[k - 1][0]) * i) / 10, at[k - 1][1] + ((at[k][1] - at[k - 1][1]) * i) / 10]); await P.waitForTimeout(12); }
        await P.waitForTimeout(260); await waitFrames(P, 3);
        const end = at[at.length - 1], held = await off(q, end); await up(); await rest(P); const left = await off(q, end), b = await P.evaluate(() => window.orbiflow.band()), g1 = await P.evaluate(() => window.orbiflow.gone());
        most = Math.max(most, held); after = Math.max(after, left); tilt = Math.max(tilt, b.off); strokes++;
        if (!(held <= 0.6 && left <= 0.6)) rows.push(`${device.id}, ${sig}, from ${path[0]} to ${path[path.length - 1]}: the place taken is ${held.toFixed(2)} px from the ${device.touch ? 'finger' : 'pointer'}, ${left.toFixed(2)} px once it has let go`);
        if (!(b.off < 1e-6)) rows.push(`${device.id}, ${sig}, after the way ${path.join(' ')}: its line is ${b.off.toExponential(1)} off the level place it is told at`);
        // (the hand has gone round and back to where it came down: so has the picture)
        if (path.length > 3) { const d = Math.max(...g0.map((v, i) => Math.abs(v - g1[i]))) / Math.max(...g0.map(Math.abs)); turned = Math.max(turned, d); if (!(d < 1e-6)) rows.push(`${device.id}, ${sig}: the hand went round and came back, and the picture is ${d.toExponential(1)} off what it was`); }
      }
    }
    // two fingers, or the wheel of the mouse: the place between them, the place along the strip under the pointer
    await P.evaluate(() => { location.hash = 'k=of&chart=band&print=chain&marks=0'; }); await P.waitForFunction(() => window.orbiflow.state().address.startsWith('k=of&'), null, { timeout: 15000 }); await rest(P);
    const c = [X(0.6), Y(device.touch ? 0.65 : 0.5)], q = await taken(c); let zoomed = 0;
    if (device.touch) {
      await finger('touchStart', [[c[0] - 30, c[1]], [c[0] + 30, c[1]]]); for (let i = 1; i <= 20; i++) { await finger('touchMove', [[c[0] - 30 - 2 * i, c[1]], [c[0] + 30 + 2 * i, c[1]]]); await P.waitForTimeout(14); }
      await P.waitForTimeout(260); zoomed = await off(q, c); await finger('touchEnd', []); await rest(P);
    } else {
      // (a mouse's notches as Chrome on a Mac tells of them: 40 px each, and one notch in the old count)
      await P.mouse.move(...c);
      await P.evaluate(async ([x, y]) => { for (let i = 0; i < 6; i++) { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: 0, deltaY: -40, deltaMode: 0 }); Object.defineProperty(e, 'wheelDeltaY', { value: 120 }); Object.defineProperty(e, 'wheelDeltaX', { value: 0 }); document.elementFromPoint(x, y).dispatchEvent(e); await new Promise((r) => setTimeout(r, 34)); } }, c);
      await P.waitForTimeout(400); await rest(P); zoomed = await off(q, c);
    }
    const z = await P.evaluate(() => window.orbiflow.state().zoom), b = await P.evaluate(() => (window.orbiflow.band ? window.orbiflow.band() : null));
    if (!(z > 1.3 && zoomed <= 1.5 && b && b.off < 1e-6)) rows.push(`${device.id}: ${device.touch ? 'two fingers' : 'the wheel'} to zoom ${z.toFixed(2)}: the place under ${device.touch ? 'them' : 'the pointer'} is ${zoomed.toFixed(2)} px off`);
    said.push(`${device.id}: ${strokes} strokes, ${most.toFixed(2)} px under the hand, ${after.toFixed(2)} after it, ${turned.toExponential(0)} off after a round, zoomed ${z.toFixed(2)} times ${zoomed.toFixed(2)} px`);
    await ctx.close();
  }
  ok(rows.length === 0 && said.length === 3, 'of, f∗, f×, 3333, ∗642 and 23∞, on the laptop under the mouse, on the iPad and the Pixel 10 under a finger: along the strip, up, down and aslant the place taken is within 0.6 px of the hand, held and let go; the line it stands by is level after every stroke; a hand that goes round and comes back leaves the picture as it was; and two fingers, or the wheel, zoom about the place they are at',
    rows.length ? `${rows.length}: ${rows.slice(0, 6).join('; ')}` : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

section(`${BAND_NOTE}: the band in an address, beside the other charts, at Centre, under a cut's sliders and under Play`, async () => {
  const err0 = errors.length, rows = [], said = [], bandOf = (pg) => pg.evaluate(() => (window.orbiflow.band ? window.orbiflow.band() : null)), addr = async (pg) => (await state(pg)).address.replace(/_-3\.14159\d*(?=&|$)/, (a) => a.replace('-', ''));   // (a half turn either way is one view)
  const { ctx, page: P } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), 'k=of&print=chain&marks=0');
  await rest(P);
  const drag = async (from, to) => { await P.mouse.move(...from); await P.mouse.down(); await P.mouse.move(...to, { steps: 10 }); await P.waitForTimeout(260); await P.mouse.up(); await rest(P); };
  for (const sig of ['of', 'f*', 'oof', '22f', '3333', '237', '*642', '23i', 'oo']) {
    await P.evaluate((h) => { location.hash = h; }, `k=${sig}&print=chain&marks=0`); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&') && window.orbiflow.state().chart === 'disc', sig, { timeout: 15000 }).catch(() => null); await rest(P);
    await P.evaluate(() => window.orbiflow.setChart('band')); await rest(P);
    const b0 = await bandOf(P); if (!b0) { rows.push(`${sig}: there is no band`); continue; }
    if (!(Math.abs(b0.depth) < 1e-6 && b0.off < 1e-6 && /&chart=band(&|$)/.test(await addr(P)))) rows.push(`${sig}: put on the band from the disc it stands by ${JSON.stringify(b0)}, at ${await addr(P)}`);
    await P.click('#reset2'); await rest(P); const home = await addr(P);
    if (/[&]v=/.test(home)) rows.push(`${sig}: at Centre the address names a view, ${home}`);
    await drag([600, 500], [520, 380]); await drag([700, 600], [760, 640]);
    const a1 = await addr(P), b1 = await bandOf(P); if (!/[&]v=/.test(a1)) rows.push(`${sig}: moved, its address says nothing of it`);
    // (the address opened anew, on a page of its own: the same picture, by the same line; and Centre there is Centre)
    const { ctx: c2, page: Q } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), a1); await rest(Q);
    const a2 = await addr(Q), b2 = await bandOf(Q); await Q.click('#reset2'); await rest(Q); const a3 = await addr(Q); await c2.close();
    if (!(a2 === a1 && b2 && Math.abs(b2.depth - b1.depth) < 1e-3 && b2.off < 1e-3)) rows.push(`${sig}: ${a1} opens as ${a2}, ${b1.depth.toFixed(3)} over its line and then ${b2 && b2.depth.toFixed(3)}`);
    if (a3 !== home) rows.push(`${sig}: Centre on a page opened at a moved view gives ${a3}, not ${home}`);
    // (there and back through each of the other charts: what another chart shows does not depend on how often)
    for (const other of ['disc', 'uhp', 'klein']) {
      const go = async (k) => { await P.evaluate((k) => window.orbiflow.setChart(k), k); await rest(P); return addr(P); };
      await go(other); await go('band'); const one = await go(other); await go('band'); const two = await go(other); await go('band');
      if (one !== two) rows.push(`${sig}: from the band to the ${other} and back, twice: ${one}, then ${two}`);
    }
    said.push(`${sig} ${b0.kind} ${b0.len.toFixed(2)}`);
  }
  ok(rows.length === 0 && said.length === 9, 'of, f∗, oof, 22f, 3333, 237, ∗642, 23∞ and oo: put on the band from the disc each stands with its line level in the middle; the address says chart=band, and a view once a hand has moved it; opened anew it is the same picture; Centre takes it back to its first place, with no view in the address; and the other charts show the same each time they are gone to',
    rows.length ? `${rows.length}: ${rows.slice(0, 5).join('; ')}` : `(${said.join(', ')})`);
  // ---- a cut's sliders: the line that the picture stands by lies level, and in the middle where it lay there; and a slider that is taken back brings back the very picture
  // (his rule of Mon 30 Nov 2026, DESIGN_PRINCIPLES.md: what stands in the middle of the picture stays there. test/slider-hold.test.js has it for all charts. Until Sun 27 Dec 2026 the line was held at its depth wherever it lay,
  // and the picture came back slid along it, at 57 sliders of 66)
  {
    const bad = [], told = []; let most = 0;
    /** The lines of its cuts that pass by the middle: each one's cut, and its place that is nearest to the middle, px. */
    const lines = () => P.evaluate(() => { const o = window.orbiflow; return o.scene().lines.filter((l) => Math.abs(l.n[2]) < 3).map(({ c, n: [a, b, z] }) => [String(c), ...o.disc.toScreen([z * a, z * b, 1 + z * z].map((v) => v / Math.hypot(1, z)))]); });
    const put = (i, v, type) => P.evaluate(([i, v, type]) => { const e = document.querySelectorAll('#cards input[type="range"]')[i]; e.value = v; e.dispatchEvent(new Event(type, { bubbles: true })); }, [i, v, type]);
    for (const [sig, depth] of [['of', 0], ['of', 1], ['oo', 0], ['oo', 1]]) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=band&print=chain&marks=0&dec=1`); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&') && window.orbiflow.state().dec, sig, { timeout: 15000 }).catch(() => null); await P.click('#reset2'); await rest(P);
      if (depth) await drag([400, 500], [400, 420]);
      const all = await P.evaluate(() => [...document.querySelectorAll('#cards input[type="range"]')].map((e) => ({ v: e.value, lo: Number(e.min), hi: Number(e.max) }))), b0 = await bandOf(P); if (!b0) { bad.push(`${sig}: there is no band`); continue; }
      for (const [i, { v, lo, hi }] of all.entries()) {
        const was = await lines(), says = `${sig}, its line ${b0.depth.toFixed(2)} under the middle, slider ${i}`;
        for (const f of [0.35, 0.6, 0.5, null]) {
          const to = f === null ? v : String(lo + f * (hi - lo)); await put(i, to, 'input'); await waitFrames(P, 4);
          const b = await bandOf(P); if (!(b.off < 1e-6 && (depth || Math.abs(b.depth) < 1e-6))) bad.push(`${says} at ${to}: ${b.depth.toFixed(4)} over its line, which is ${b.off.toExponential(1)} off`);
          if (f === 0.5 || f === null) { await put(i, to, 'change'); await rest(P); }
          if (f === 0.5) told.push(b.len.toFixed(2));
        }
        const now = await lines(), off = Math.max(...was.map(([c, x, y]) => Math.min(...now.filter((l) => l[0] === c).map((l) => Math.hypot(l[1] - x, l[2] - y))))); most = Math.max(most, off);
        if (!(was.length > 0 && off < 0.01)) bad.push(`${says}, taken back: of the ${was.length} lines by the middle one is ${off.toFixed(2)} px from where it was`);
      }
    }
    ok(bad.length === 0 && told.length === 14, 'every slider of of and of oo, with its waist in the middle and with it moved up: the line that the picture stands by lies level while its length changes, and in the middle where it lay there; and the slider let go of and taken back brings its lines back to a hundredth of a px', bad.length ? `${bad.length}: ${bad.slice(0, 4).join('; ')}` : `(${told.length} sliders, ${most.toExponential(1)} px off at the most; round after: ${told.join(', ')})`);
  }
  // ---- a cut's target: that cut's waist comes to lie level in the middle, and Play goes round it
  {
    const bad = [], told = [];
    for (const [sig, two] of [['oo', []], ['ooo', []], ['33333', [['f', 0], ['f', 1], ['c', 0], ['f', 2]]]]) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=band&print=chain&marks=0&dec=1`); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&') && window.orbiflow.state().dec, sig, { timeout: 15000 }).catch(() => null); await rest(P);
      if (!(await bandOf(P))) { bad.push(`${sig}: there is no band`); continue; }
      for (let i = 0; i < two.length; i += 2) { await P.evaluate((two) => { const o = window.orbiflow; for (const [k, n] of two) o.choose(k === 'f' ? { f: n } : { c: o.state().cuts[n].id }); o.cut(); }, two.slice(i, i + 2)); await settled(P); await rest(P); }
      for (const cut of (await state(P)).cuts.filter((c) => !c.open && c.len > 0)) {
        await P.evaluate((id) => window.orbiflow.show(id), cut.id); await P.waitForFunction(() => window.orbiflow.state().gliding == null, null, { timeout: 5000 }).catch(() => null); await rest(P);
        const b = await bandOf(P), q = await P.evaluate((id) => { const o = window.orbiflow, l = o.goLine(); return { len: l && l.len, n: Math.min(...o.scene().lines.filter((l) => String(l.c) === String(id)).map((l) => Math.max(Math.abs(l.n[0]), Math.abs(Math.abs(l.n[1]) - 1), Math.abs(l.n[2])))) }; }, cut.id);
        if (!(q.n < 1e-6 && Math.abs(b.depth) < 1e-9 && Math.abs(q.len - cut.len) < 1e-4)) bad.push(`${sig}, cut ${cut.id}: its waist lies ${q.n.toExponential(1)} off the middle line, the picture ${b.depth} over it, and Play would come round after ${q.len}, where the cut is ${cut.len} round`);
        told.push(`${sig} ${cut.id}: ${cut.len.toFixed(2)}`);
      }
    }
    ok(bad.length === 0 && told.length >= 6, 'the target on the card of each cut of oo, of ooo and of 33333 cut twice lays the band on that cut: its waist level in the middle, and Play as long as the way round it', bad.length ? bad.join('; ') : `(${told.join(', ')})`);
  }
  // ---- Play: a steady slide along the line, to the left, as long as the way round
  {
    const bad = [], told = [];
    for (const sig of ['of', 'f*', 'ff', 'fx', '22f', '3333', '237', '*642', '23i']) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&chart=band&print=chain&marks=0&dec=0`); await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&'), sig, { timeout: 15000 }); await rest(P);
      const b0 = await bandOf(P); if (!b0) { bad.push(`${sig}: there is no band`); continue; }
      const g0 = await P.evaluate(() => window.orbiflow.gone()); await P.click('#go2'); await P.waitForFunction(() => { const q = window.orbiflow.play(); return !!q && q.kind === 'go' && q.done > 0.35; }, null, { timeout: 8000 }).catch(() => null);
      const q = await P.evaluate(() => ({ ...window.orbiflow.play(), g: window.orbiflow.gone(), b: window.orbiflow.band() })); await P.click('#go2'); await rest(P);
      // (the motion since the key was pressed: a slide along the strip's middle line and nothing else)
      const gi = eval('(g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]]')(g0), M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(q.g[3 * i] * gi[j] + q.g[3 * i + 1] * gi[3 + j] + q.g[3 * i + 2] * gi[6 + j]);
      const skew = Math.max(Math.abs(M[1]), Math.abs(M[3]), Math.abs(M[5]), Math.abs(M[7]), Math.abs(M[4] - 1));
      if (!(q.kind === 'go' && q.done > 0.3 && M[2] < -0.3 && skew < 1e-6 && Math.abs(q.len - b0.len) < 1e-6 && Math.abs(q.b.depth) < 1e-6)) bad.push(`${sig}: Play is ${q.kind}, ${(q.done || 0).toFixed(2)} of ${(q.len || 0).toFixed(3)} gone; the picture went ${M[2].toFixed(2)} along, ${skew.toExponential(1)} across or round; its line is ${b0.len.toFixed(3)} round`);
      told.push(`${sig} ${q.len && q.len.toFixed(2)}`);
    }
    ok(bad.length === 0 && told.length === 9, 'Play on of, f∗, ff, f×, 22f, 3333, 237, ∗642 and 23∞: the sheet slides along the strip to the left, with nothing across it and no turn, and comes round after the length of its line', bad.length ? bad.join('; ') : `(${told.join(', ')})`);
  }
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
