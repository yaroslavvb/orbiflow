import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { euclidZoomEnd } from '../../../src/euclid-chart.js';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His notes of Fri 18 Dec 2026, 10:02 ("nice to have Infinite Zoom at some point, especially zooming into the Riemann sphere"), and Mon
// 21 Dec, 12:50 (n-1218-100234, Hub #564): "The infinite zoom should be point-dependent, so on the Riemann sphere I should be able to keep
// zooming in infinitely. But on a flat wallpaper group, it doesn't make sense to zoom beyond a certain point". Until then every flat and
// round picture ended at 8. Every hand goes in here on Riemann's sphere and comes out again: a mouse's wheel, a trackpad's pinch, two
// fingers, the slider of the view's card and the keys. test/zoom-end.test.js has the ends by themselves, and the camera without a browser;
// what is seen so far in, ../pane/riemanns-sphere-ten-thousand-times-in-and-more.mjs.

/** What the page's own functions say while a hand is at work: `own(x, y)`, the place of the ball at a point of the window, which no turn of the view changes; `log`, each frame's zoom and how far that place has gone from the point it was held at, px. */
const watch = (P) => P.evaluate(() => {
  const o = window.orbiflow, D = o.disc, c = document.getElementById('c2'), box = () => c.getBoundingClientRect();
  const own = (x, y) => { const b = box(), s = D.toPoint(x - b.left, y - b.top)?.s2, r = D.euclidGeom().riemannView; return s && [0, 1, 2].map((i) => r[i] * s[0] + r[3 + i] * s[1] + r[6 + i] * s[2]); };
  const w = window.__ball = {
    log: [], held: null,
    hold(x, y, was = own(x, y)) { w.held = { x, y, was }; w.log = []; },
    far() { const b = box(), r = D.euclidGeom().riemannView; return [b.left + D.cx() - D.Rpx() * r[2], b.top + D.cy() + D.Rpx() * r[5]]; },
    off(x, y, was) { const p = own(x, y); return p && was ? Math.hypot(...p.map((v, i) => v - was[i])) * D.Rpx() : -1; },
    own, middle() { const b = box(), m = D.middle(); return [m[0] + b.left, m[1] + b.top]; }, ball() { const b = box(); return [D.cx() + b.left, D.cy() + b.top]; },
  };
  const look = () => { requestAnimationFrame(look); if (w.held) w.log.push([o.state().zoom, w.off(w.held.x, w.held.y, w.held.was)]); };
  requestAnimationFrame(look);
});
const far = (P) => P.evaluate(() => window.__ball.far());
const zoomOf = (P) => P.evaluate(() => window.orbiflow.state().zoom);
/** The end of the place at (x, y) of the window, by the rule itself. */
const endAt = async (P, x, y) => { const g = await P.evaluate(() => { const b = document.getElementById('c2').getBoundingClientRect(); return { G: window.orbiflow.disc.euclidGeom(), l: b.left, t: b.top }; }); return euclidZoomEnd(g.G, x - g.l, y - g.t); };
/** A way of the zoom as its frames saw it: from, to, how far the place went off, and the longest step of a frame before it stood still, in logarithm. */
const way = async (P) => {
  const log = await P.evaluate(() => window.__ball.log), z = log.map((l) => l[0]), by = z.slice(1).map((v, i) => Math.abs(Math.log(v / z[i])));
  const stop = Math.max(0, ...by.slice(1).map((v, i) => (v < 1e-9 ? by[i] : 0)));
  return { from: z[0], to: z.at(-1), off: Math.max(...log.map((l) => l[1])), stop, fast: Math.max(0, ...by) };
};
const near = (a, b, by = 1e-3) => Math.abs(a / b - 1) < by;
/** ∗632 with a sixfold point in the picture, the zoom's end there 600. */
const FAR_IN = { ball: '0.9830407_0_-0.1525878_0.1017252', pan: '-245.3116848_177.3612557' };

section('his notes of Fri 18 and Mon 21 Dec 2026: on Riemann\'s sphere every hand goes in as far as the place under it lets one, to ten thousand million times at infinity, and the place stays under it, in, at the end and out again; a place that allows less never throws the picture about; an address opens it as it was; and the plane ends at 8', async () => {
  const err0 = errors.length;

  // -- a mouse's wheel and a trackpad's pinch, at infinity and beside it, on the laptop
  for (const [sig, print] of [['442', 'jets'], ['*632', 'quotient']]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=${sig}&chart=riemann&print=${print}&ball=${ballAt(0.5)}`);
    await rest(P); await watch(P);
    const R0 = await P.evaluate(() => window.orbiflow.disc.RpxBase()), said = [], bad = [];
    for (const [what, dx, step] of [['a wheel at infinity', 0, 'notch'], ['a wheel beside it', 0.34, 'notch'], ['a pinch beside it', -0.2, 'pinch']]) {
      const f = await far(P), x = Math.round(f[0] + dx * R0), y = Math.round(f[1]);
      await P.mouse.move(x, y);
      const end = await endAt(P, x, y);
      const go = (n, up) => P.evaluate(async ([x, y, n, up, step]) => {
        const c = document.getElementById('c2');
        for (let i = 0; i < n; i++) {
          const ev = new WheelEvent('wheel', { deltaY: (up ? -1 : 1) * (step === 'notch' ? 4.000244 : 4), deltaMode: 0, ctrlKey: step === 'pinch', clientX: x, clientY: y, bubbles: true, cancelable: true });
          if (step === 'notch') Object.defineProperty(ev, 'wheelDeltaY', { value: up ? 120 : -120 });
          c.dispatchEvent(ev);
          for (let k = 0; k < (step === 'notch' ? 3 : 1); k++) await new Promise((r) => requestAnimationFrame(() => r()));
        }
      }, [x, y, n, up, step]);
      const was = await P.evaluate(([x, y]) => { window.__ball.hold(x, y); return window.__ball.held.was; }, [x, y]);
      await go(!dx ? 172 : step === 'notch' ? 62 : 250, true); await rest(P);
      const inn = await way(P);
      await P.evaluate(([x, y, was]) => window.__ball.hold(x, y, was), [x, y, was]);
      await go(step === 'notch' ? 50 : 175, false); await rest(P);
      const out = await way(P);
      said.push(`${what}: ${inn.from.toFixed(1)} to ${inn.to.toFixed(1)} of ${end.toFixed(1)}, out to ${out.to.toFixed(2)}; the place ${Math.max(inn.off, out.off).toFixed(3)} px off; the longest step ${inn.fast.toFixed(3)}, the last before it stands ${inn.stop.toFixed(4)}`);
      if (!(near(inn.to, end) && end > 30 && out.to < end / 500 + 1 && Math.max(inn.off, out.off) < 0.2 && inn.stop < 0.25 * inn.fast && inn.fast > 0.03)) bad.push(said.at(-1));
      await P.keyboard.press('0'); await rest(P);
      await P.evaluate((b) => { window.__ball.held = null; const h = window.orbiflow.state().address.replace(/&(?:z|pan|ball)=[^&]*/g, ''); location.hash = h + '&ball=' + b; }, ballAt(0.5)); await rest(P);
    }
    ok(!bad.length, `${sig}, ${print}: a wheel and a trackpad's pinch go in to the end of the place, softly, and out again, and what stands under the pointer stays there`, (bad.length ? bad : said).join('; '));

    // -- far in, the picture is slid to where one may go less far (some thirteen times across it), and the wheel turned there: it stands, and comes out by the hand's own steps
    const f = await far(P); await P.mouse.move(f[0], f[1]);
    await P.evaluate(() => { window.orbiflow.setZoom(1); });
    await P.keyboard.down('Control'); for (let i = 0; i < 21; i++) { await P.mouse.wheel(0, -120); await waitFrames(P, 2); } await P.keyboard.up('Control'); await rest(P);
    const deep = await zoomOf(P), slid = [];
    for (let i = 0; i < 15; i++) { await P.mouse.move(400, 300); await P.mouse.down(); await P.mouse.move(1100, 800, { steps: 8 }); await P.waitForTimeout(120); await P.mouse.up(); await rest(P); slid.push(await zoomOf(P)); }
    const x = 520, y = 420, end = await endAt(P, x, y), was = await P.evaluate(([x, y]) => window.__ball.own(x, y), [x, y]);
    await P.mouse.move(x, y); await P.keyboard.down('Control'); for (let i = 0; i < 3; i++) { await P.mouse.wheel(0, -120); await waitFrames(P, 4); } await P.keyboard.up('Control'); await rest(P);
    const there = await zoomOf(P), off = await P.evaluate(([x, y, was]) => window.__ball.off(x, y, was), [x, y, was]);
    await P.keyboard.down('Control'); await P.mouse.wheel(0, 40); await P.keyboard.up('Control'); await rest(P);
    const back = await zoomOf(P);
    ok(deep > 15 && slid.every((z) => z === deep) && end < 0.7 * deep && near(there, deep) && off < 0.5 && back < 0.96 * deep && back > 0.5 * deep, `${sig}: ${deep.toFixed(0)} times in, the picture is slid to where the end is ${end.toFixed(0)}: it keeps its size, a wheel in there leaves it and a wheel out takes it out a step`, `(${there.toFixed(1)}, ${off.toFixed(2)} px off, then ${back.toFixed(1)})`);

    // -- the address of it, opened anew
    const kept = await P.evaluate(async () => { await new Promise((r) => setTimeout(r, 400)); const o = window.orbiflow, b = document.getElementById('c2').getBoundingClientRect(); return { a: o.state().address, z: o.state().zoom, own: [[0.2, 0.3], [0.5, 0.5], [0.8, 0.7]].map(([u, v]) => window.__ball.own(b.left + u * b.width, b.top + v * b.height)) }; });
    const { ctx: c2, page: Q } = await openBare(contextOf(pickDevices('laptop')[0]), kept.a); await rest(Q); await watch(Q);
    const again = await Q.evaluate((was) => { const o = window.orbiflow, b = document.getElementById('c2').getBoundingClientRect(); return { z: o.state().zoom, off: [[0.2, 0.3], [0.5, 0.5], [0.8, 0.7]].map(([u, v], i) => window.__ball.off(b.left + u * b.width, b.top + v * b.height, was[i])) }; }, kept.own);
    ok(near(again.z, kept.z) && again.off.every((d) => d >= 0 && d < 0.7), `${sig}: its address opens it at ${kept.z.toFixed(0)} times, on the same place`, `(${again.off.map((d) => d.toFixed(2)).join(', ')} px off at three places)`);
    await c2.close();

    // -- another view of it: the plane has its end at 8
    await P.evaluate(() => window.orbiflow.setChart('plane')); await rest(P);
    const flat = await zoomOf(P); await P.mouse.move(700, 500); await P.keyboard.down('Control'); for (let i = 0; i < 4; i++) { await P.mouse.wheel(0, -120); await waitFrames(P, 4); } await P.keyboard.up('Control'); await rest(P);
    ok(flat === 8 && (await zoomOf(P)) === 8, `${sig}: in the plane it opens at 8 and goes no nearer`, `(${flat})`);
    await ctx.close();
  }

  // -- two fingers, on the phone: they part four times, slide and turn as they do
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('pixel-10')[0]), `k=2222&chart=riemann&print=clocks&ball=${ballAt(0.1)}`);
    await rest(P); await watch(P);
    const cdp = await ctx.newCDPSession(P), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })) });
    let [x, y] = await far(P), off = 0; x += 12;
    const end = await endAt(P, x, y);
    const part = async (r0, r1, way) => {
      const n = 20, pair = (i) => { const r = r0 * (r1 / r0) ** (i / n), a = 0.4 + 0.25 * i / n, px = x + way * 0.5 * i, py = y - way * 0.4 * i; return [[px - r * Math.cos(a), py - r * Math.sin(a)], [px + r * Math.cos(a), py + r * Math.sin(a)]]; };
      const was = await P.evaluate(([x, y]) => window.__ball.own(x, y), [x, y]);
      await send('touchStart', [pair(0)[0]]); await send('touchStart', pair(0));
      for (let i = 1; i <= n; i++) { await send('touchMove', pair(i)); await waitFrames(P, 1); }
      await waitFrames(P, 14); x += way * 0.5 * n; y -= way * 0.4 * n;
      off = Math.max(off, await P.evaluate(([x, y, was]) => window.__ball.off(x, y, was), [x, y, was]));
      await send('touchEnd', [pair(n)[0]]); await send('touchEnd', []); await rest(P);
      // (the fingers come down again on the place that they had)
      [x, y] = await P.evaluate(([was]) => { const D = window.orbiflow.disc, r = D.euclidGeom().riemannView, b = document.getElementById('c2').getBoundingClientRect(), s = [0, 1, 2].map((i) => r[3 * i] * was[0] + r[3 * i + 1] * was[1] + r[3 * i + 2] * was[2]); return [b.left + D.cx() + D.Rpx() * s[0], b.top + D.cy() - D.Rpx() * s[1]]; }, [was]);
    };
    for (let i = 0; i < 6; i++) await part(24, 120, i % 2 ? -1 : 1);
    const inn = await zoomOf(P);
    for (let i = 0; i < 7; i++) await part(120, 24, i % 2 ? -1 : 1);
    const out = await zoomOf(P);
    ok(near(inn, end, 0.02) && end > 60 && out < 1.2 && off < 2.5, '2222, the Clocks on the phone: two fingers that part, slide and turn go in to the end of the place and out again, and hold what is between them', `(${inn.toFixed(0)} of ${end.toFixed(0)}, out to ${out.toFixed(2)}; at most ${off.toFixed(2)} px off)`);
    await cdp.detach(); await ctx.close();
  }

  // -- the card's slider and the keys, about the middle of the picture
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=442&chart=riemann&print=pebbles&ball=${ballAt(0)}`);
    await rest(P); await watch(P);
    const card = () => P.evaluate(() => window.orbiflow.viewCard.state()), mid = await P.evaluate(() => window.__ball.middle());
    await P.click('#views-key', { button: 'right' }); await waitFrames(P, 4);
    const at1 = await card(), box = await P.locator('#view-zoom').boundingBox();
    await P.evaluate(([x, y]) => window.__ball.hold(x, y), mid);
    await P.mouse.move(box.x + 8 + (box.width - 16) * (0 - at1.min) / (at1.max - at1.min), box.y + box.height / 2); await P.mouse.down();
    await P.mouse.move(box.x + box.width + 6, box.y + box.height / 2, { steps: 24 }); await P.waitForTimeout(500);
    const full = await card(); await P.mouse.up(); await rest(P);
    const up = await way(P);
    await P.click('#view-zoom-ticks .path-detent[data-zoom="8"]'); await rest(P); const at8 = await zoomOf(P);
    await P.click('#view-zoom-ticks .path-detent[data-zoom="100"]'); await rest(P); const at100 = await zoomOf(P);
    await P.keyboard.press('Escape');
    for (let i = 0; i < 16; i++) { await P.keyboard.press('+'); await waitFrames(P, 3); } await rest(P); const keys = await zoomOf(P);
    await P.click('#views-key', { button: 'right' }); await waitFrames(P, 4); const past = await card(); await P.keyboard.press('Escape');
    for (let i = 0; i < 44; i++) { await P.keyboard.press('-'); await waitFrames(P, 3); } await rest(P); const low = await zoomOf(P);
    const all = await way(P);
    ok(JSON.stringify(at1.detents) === '[1,8,100,1000]' && near(full.zoom, 1000) && full.zoomText === '1000' && near(at8, 8) && near(at100, 100) && near(keys, 100 * 1.2 ** 16) && near(2 ** past.slider, 1000, 0.01) && past.zoomText === '1849' && low < 1.2 && all.off < 0.3 && up.off < 0.3,
      'with infinity in the middle the slider of the view\'s card goes on to a thousand, its marks too, and the keys past it, where the slider stands at its end; and the middle of the picture stays where it is', `(marks ${JSON.stringify(at1.detents)}; the slider's end ${full.zoom.toFixed(1)}, "${full.zoomText}"; 8: ${at8.toFixed(3)}, 100: ${at100.toFixed(2)}; keys to ${keys.toFixed(1)}, the slider at ${(2 ** past.slider).toFixed(0)}, and back to ${low.toFixed(2)}; the middle at most ${Math.max(all.off, up.off).toFixed(3)} px off)`);
    // (with infinity behind the ball it has the same scale, and the picture and the slider end at 8 together; under Play the place in the middle is another at every step, and nothing of the slider moves)
    await P.evaluate(() => { location.hash = 'k=442&chart=riemann&print=pebbles'; }); await rest(P);
    await P.click('#views-key', { button: 'right' }); await waitFrames(P, 4); const front = await card();
    await P.click('#view-zoom-ticks .path-detent[data-zoom="1000"]'); await rest(P); const most = { ...(await card()), z: await zoomOf(P) };
    await P.click('#view-zoom-ticks .path-detent[data-zoom="1"]'); await rest(P);
    const turned = await P.evaluate(async () => {
      const o = window.orbiflow, seen = new Set(), view = () => o.disc.euclidGeom().riemannView, was = view();
      document.getElementById('go2').click();
      let far = 0;
      for (let i = 0; i < 150; i++) { await new Promise((r) => requestAnimationFrame(() => r())); const { min, max, slider, detents } = o.viewCard.state(), R = view(); seen.add(JSON.stringify([min.toFixed(2), max.toFixed(2), Math.abs(slider) < 0.02 ? 0 : slider, detents])); far = Math.max(far, Math.hypot(...R.map((v, k) => v - was[k]))); }
      document.getElementById('go2').click();
      return { seen: [...seen], far };
    });
    ok(JSON.stringify([front.min, front.max, front.detents]) === JSON.stringify([at1.min, at1.max, at1.detents]) && near(most.z, 8) && Math.abs(most.slider - 3) < 0.01 && turned.seen.length === 1 && turned.far > 0.1,
      'the slider has one scale on the ball wherever it is turned: with infinity behind it the picture and the slider end at 8, and under Play neither its marks nor its knob move', `(marks ${JSON.stringify(front.detents)}; 1000 goes to ${most.z.toFixed(2)}, the slider at ${(2 ** most.slider).toFixed(2)}; under Play ${turned.seen.join(' ')}, the ball turned by ${turned.far.toFixed(2)})`);
    await ctx.close();
  }

  // -- Shift and a mouse's drag turns the ball where it stands (n-1219-125937); and an address far in has its mirrors by the painter that folds the plane, before anything is touched: the canvas's first picture of them was not drawn again
  for (const [sig, print] of [['442', 'quotient'], ['5.', 'quotient']]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=${sig}&chart=riemann&print=${print}`);
    await rest(P); await watch(P);
    const [cx, cy] = await P.evaluate(() => window.__ball.ball()), at = (a) => [cx + 260 * Math.cos(a), cy + 260 * Math.sin(a)], own = (p) => P.evaluate(([x, y]) => window.__ball.own(x, y), p), off = (p, was) => P.evaluate(([x, y, was]) => window.__ball.off(x, y, was), [...p, was]);
    const held = await own(at(0)), mid = await own([cx, cy]);
    await P.keyboard.down('Shift'); await P.mouse.move(...at(0)); await P.mouse.down();
    for (let i = 1; i <= 24; i++) await P.mouse.move(...at((Math.PI / 2) * i / 24));
    await P.mouse.up(); await P.keyboard.up('Shift'); await rest(P);
    const drift = [await off(at(Math.PI / 2), held), await off([cx, cy], mid)];
    ok(drift.every((d) => d >= 0 && d < 0.5), `${sig}: Shift and a mouse's drag round the ball turns it where it stands, and the place taken hold of stays under the pointer`, `(${drift[0].toFixed(2)} px from it after a quarter, the middle ${drift[1].toFixed(2)})`);
    await ctx.close();
  }
  for (const print of ['jets', 'fluid']) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=*632&chart=riemann&print=${print}&marks=1&ball=${FAR_IN.ball}&z=600&pan=${FAR_IN.pan}`);
    await rest(P);
    await P.evaluate(() => window.orbiflow.waitShaders()); await waitFrames(P, 2);      // (on a first visit the canvas has them until that painter is made)
    const said = await P.evaluate(() => { const o = window.orbiflow, D = o.disc; return { zoom: o.state().zoom, over: D.marksOver(), lines: D.marksShown().lines }; });
    ok(said.zoom === 600 && said.over && said.lines > 0, `∗632, ${print}: opened at 600 times its mirrors are those of the painter that has the whole plane, before a hand has touched it`, JSON.stringify(said));
    await ctx.close();
  }
  // -- infinity itself, a thousand times in: nothing there is as large as a pixel, and the picture is one even tone
  {
    const rows = [], bad = [];
    for (const print of ['jets', 'clocks', 'draw', 'weave']) {
      const { ctx, page: P } = await stepped(`k=442&chart=riemann&print=${print}&ball=${ballAt(0)}&z=1000&marks=0`, 'laptop');
      const r = await P.evaluate(() => {
        const g = window.__ink.grab(2), byte = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), n = 300, x0 = (g.w - n) >> 1, y0 = (g.h - n) >> 1, lo = [255, 255, 255], hi = [0, 0, 0];
        for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) for (let c = 0; c < 3; c++) { const v = byte(g.o[3 * (y * g.w + x) + c]); lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
        return { zoom: window.orbiflow.state().zoom, apart: Math.max(...hi.map((v, c) => v - lo[c])), tone: lo.map((v, c) => Math.round((v + hi[c]) / 2)) };
      });
      await ctx.close();
      rows.push(`${print}: ${r.tone}, ${r.apart.toFixed(0)} of 255 from the darkest to the lightest`);
      if (!(r.zoom === 1000 && r.apart <= 6)) bad.push(rows.at(-1));
    }
    ok(!bad.length, 'infinity itself at a thousand times is one even tone', (bad.length ? bad : rows).join('; '));
  }
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 2).join(' | '));
}, 75);
