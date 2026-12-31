import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { standing, angleFor } from '../../../test/_ball-truth.js';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { ballWords } from '../../../src/ball-words.js';
import { cellScaleOf } from '../../../src/euclid-model.js';
import { makeModel } from '../../../src/model.js';
import { wholeHand } from '../helpers/whole-hand.mjs';

// His notes of Fri 18 Dec 2026, 10:02, and Mon 21 Dec, 12:50 (n-1218-100234, Hub #564): "on the Riemann sphere I should be able to keep zooming in infinitely." By the plane's infinity the pieces are as small as one likes, and since Sun 27 Dec 2026
// a hand goes there to ten thousand million times (src/ball-near.js). So near, a ball is flat to a thousandth of a px: a drag is the picture of before so far beside, whatever the print, and so is a slide of the whole picture by Alt; a frame of either is the
// mean of the sharp ones that it went through. The units of the numbers behind it are test/ball-near.test.js, ball-painters, ball-fluid and ball-page.
const DEVICE = 'ipad-chrome', PANE = contextOf(pickDevices(DEVICE)[0]).viewport;
/** An address with a cell as wide as `cell` px in the middle of the picture, on one side of infinity (side: 1, -1), Z times in. */
const farIn = (sig, print, Z, cell, side = 1) => {
  const m = makeModel(sig), W = PANE.width, H = PANE.height, S = 2.1 / cellScaleOf(m), v = standing({ W, H, Z, d: angleFor(2, S, Z, cell, 0.47 * Math.min(W, H)), side, stereoR: S });
  return `k=${sig}&chart=riemann&print=${print}&${ballWords(m, { zoom: Z, off: [(v.cx - W / 2) / v.RpxBase, (v.cy - H / 2) / v.RpxBase], ball: v.riemannView }).join('&')}&marks=0&dec=0&theme=dark`;
};
section('far in on Riemann\'s sphere, from thirty thousand times to three thousand million, every print is there as it is near by: it goes along with a drag, with Alt, and with a pinch in and out again, to the pixel; a frame of it is exposed along its way; and its address brings it back ("on the Riemann sphere I should be able to keep zooming in infinitely")', async () => {
  const err0 = errors.length, bare = [], beside = [], again = [], smeared = [], said = [];
  const { ctx, page } = await stepped(farIn('442', 'quotient', 3e4, 240), DEVICE);
  await page.evaluate(wholeHand);
  await page.evaluate(() => {
    const S = window.__step, O = window.orbiflow, W = window.__whole, canvas = () => document.getElementById('c2'), at = (u, v) => { const b = canvas().getBoundingClientRect(); return [b.left + u * b.width, b.top + v * b.height]; };
    W.stand = async (hash) => { location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe(); await S.made(); const p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (/^(jets|fields|waves)$/.test(p)) { O.setPrintPaused(false); await S.pictured(); await S.frames(60); O.setPrintPaused(true); } if (p === 'draw') { O.draw(1.5); O.drawDo('tool', 'hand'); } await S.frames(40); await S.breathe(); await S.made(); return O.state().zoom; };
    /** How far a picture is from one tone, levels of 255. */
    W.spread = (name) => { const { d } = W.grab(name); let a = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 28) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; a += v; b += v * v; n++; } return Math.sqrt(Math.max(0, b / n - (a / n) ** 2)); };
    /** A mouse's drag by (dx, dy) px, held still at its end; and a trackpad's pinch in by a half and out again. */
    W.drag = async (dx, dy) => {
      const [x, y] = at(0.45, 0.55), on = document.elementFromPoint(x, y), say = (type, i) => S.frame(() => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x + dx * i, clientY: y + dy * i, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 })));
      await say('pointerdown', 0); for (let i = 1; i <= 12; i++) await say('pointermove', i / 12); await S.frames(40); W.grab('b'); await say('pointerup', 1); await S.frames(30);
      await S.breathe(); await S.made(); await S.frames(4);   // (at rest as W.take leaves it: the picture of rest is laid by the machine's own time, and the Ripples were 0.6 to 1.8 levels off by turns where the slide began before it)
    };
    /**
     * A frame in the middle of a mouse's drag by (vx, vy) px a frame, in the 14 px of the two sides toward which the picture goes: half of what shows there in its exposure is outside of the pane by now, and all of it was inside before the drag. So: how far that
     * frame is from the mean of the picture before along its way, and how far one of its moments is, % of white.
     */
    W.side = async (vx, vy) => {
      const D = O.disc, b = canvas().getBoundingClientRect(), [x0, y0] = at(0.5, 0.5), s = D.toPoint(x0 - b.left, y0 - b.top).s2, r0 = D.euclidGeom().riemannView, q = [0, 1, 2].map((i) => r0[i] * s[0] + r0[3 + i] * s[1] + r0[6 + i] * s[2]);
      const stands = () => { const r = D.euclidGeom().riemannView, on = [0, 1].map((i) => r[3 * i] * q[0] + r[3 * i + 1] * q[1] + r[3 * i + 2] * q[2]); return [D.cx() + D.Rpx() * on[0], D.cy() - D.Rpx() * on[1]]; };
      const { w, h, k, d } = W.grab('a'), from = stands(), ways = [], on = document.elementFromPoint(x0, y0), say = (type, i) => S.frame(() => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x0 + vx * i, clientY: y0 + vy * i, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 })));
      await say('pointerdown', 0); for (let i = 1; i <= 9; i++) { await say('pointermove', i); ways.push(stands()); } const moving = W.grab('moving').d; await say('pointerup', 9); await S.frames(60);
      const [was, now] = ways.slice(-2), lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const read = (X, Y, c) => { const x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; if (x < 0 || y < 0 || x + 1 >= w || y + 1 >= h) return NaN; const i = 4 * (y * w + x) + c; return (1 - fy) * ((1 - fx) * lin(d[i]) + fx * lin(d[i + 4])) + fy * ((1 - fx) * lin(d[i + 4 * w]) + fx * lin(d[i + 4 * w + 4])); };
      const back = (X, Y, u, c) => read(X - (now[0] - from[0] - u * (now[0] - was[0])) * k, Y - (now[1] - from[1] - u * (now[1] - was[1])) * k, c);
      let off = 0, own = 0, n = 0;
      const ask = (X, Y) => { for (let c = 0; c < 3; c++) { let m = 0; for (let j = 0; j < 16; j++) m += back(X, Y, (j + 0.5) / 16, c) / 16; const one = back(X, Y, 0, c); if (!(m >= 0 && one >= 0)) continue; off += Math.abs(lin(moving[4 * (Y * w + X) + c]) - m); own += Math.abs(one - m); n++; } };
      for (let i = 2; i < 14 * k; i += 3) { for (let Y = Math.round(0.1 * h); Y < 0.7 * h; Y += 5) ask(w - 1 - i, Y); for (let X = Math.round(0.4 * w); X < 0.9 * w; X += 5) ask(X, i); }
      return { off: (100 * off) / n, own: (100 * own) / n, gone: [now[0] - was[0], now[1] - was[1]] };
    };
    W.pinch = async (n, by) => { const [x, y] = at(0.6, 0.4), on = document.elementFromPoint(x, y); for (let i = 0; i < n; i++) await S.frame(() => on.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: by, deltaMode: 0, ctrlKey: true }))); await S.frames(60); await S.breathe(); };
  });
  for (const [sig, print, Z, side] of [['442', 'quotient', 3e4, 1], ['o', 'weave', 2e8, -1], ['*632', 'pebbles', 3e9, 1], ['442', 'commas', 1e6, -1], ['2222', 'clocks', 2e8, 1], ['442', 'draw', 3e4, -1], ['442', 'waves', 2e8, 1], ['442', 'fields', 2e8, -1], ['442', 'jets', 1e6, 1]]) {
    const hash = farIn(sig, print, Z, 240, side), name = `${sig}, ${print}, ${Z.toExponential(0)}`;
    const r = await page.evaluate(async (hash) => {
      const W = window.__whole, O = window.orbiflow, zoom = await W.stand(hash), spread = W.spread('a'); await W.drag(80, -60); const drag = W.apart('a', 'b', 80, -60), stood = W.apart('a', 'b');
      W.grab('a'); await W.take(false, 60, 40); W.grab('b'); const alt = W.apart('a', 'b', 60, 40);
      W.grab('a'); const z = O.state().zoom; await W.pinch(6, -7); const nearer = O.state().zoom / z; await W.pinch(6, 7); W.grab('b'); 
      return { zoom, spread, drag, stood, alt, nearer, pinch: W.apart('a', 'b'), address: O.state().address };
    }, hash);
    const line = `${name}: ${r.spread.toFixed(0)} from one tone; a drag ${r.drag}, Alt ${r.alt}, a pinch by ${r.nearer.toFixed(2)} and back ${r.pinch}, and unmoved ${r.stood}`; said.push(line);
    if (!(Math.abs(r.zoom / Z - 1) < 1e-6 && r.spread > 5 && r.stood > 1.5)) bare.push(line);
    if (!(r.drag < 0.2 && r.alt < 0.2 && r.nearer > 1.3 && r.pinch < 0.3)) beside.push(line);
    // (what flows begins anew on a page that is opened)
    if (!/^(jets|fields|waves)$/.test(print)) { const off = await page.evaluate(async (hash) => { const W = window.__whole; await W.stand('k=333&print=pebbles&dec=0&theme=dark'); await W.stand(hash); W.grab('c'); return W.apart('b', 'c'); }, r.address); if (!(off < 0.3)) again.push(`${name}: ${off}`); }
  }
  ok(!bare.length, 'there is a print at every one of those depths, and never one tone', `(${(bare.length ? bare : said).join('; ')})`);
  ok(!beside.length, 'after a drag, a slide by Alt and a pinch in and out it is the picture of before, so far beside, to a third of a level of 255', `(${beside.join('; ')})`);
  ok(!again.length, 'and opened from its address it is the same picture', `(${again.join('; ')})`);
  for (const [sig, print, Z] of [['442', 'quotient', 1e6], ['442', 'pebbles', 1e8], ['2222', 'weave', 3e4]]) {
    const r = await page.evaluate(async (hash) => { await window.__whole.stand(hash); return window.__whole.blur(false, 9, -3, [1]); }, farIn(sig, print, Z, 240)), line = `${sig}, ${print}, ${Z.toExponential(0)}: ${r.off.toFixed(2)} off the mean, a sharp one ${r.own.toFixed(2)}`;
    if (!(r.off < 0.25 * r.own)) smeared.push(line); said.push(line);
  }
  ok(!smeared.length, 'a frame of a slide by Alt, at 9 px a frame, is the mean of the sharp ones that it went through (% of white)', `(${(smeared.length ? smeared : said.slice(-3)).join('; ')})`);
  const sides = [], torn = [];
  for (const [sig, print, Z, side] of [['442', 'quotient', 2e8, 1], ['2222', 'weave', 2e8, -1], ['*632', 'pebbles', 3e9, 1], ['2222', 'quotient', 1e6, 1]]) {
    const r = await page.evaluate(async (hash) => { await window.__whole.stand(hash); return window.__whole.side(12, -7); }, farIn(sig, print, Z, 200, side)), line = `${sig}, ${print}, ${Z.toExponential(0)}: ${r.off.toFixed(2)} off the mean, one moment ${r.own.toFixed(2)}`;
    sides.push(line); if (!(r.own > 0.5 && r.off < 0.3 * r.own)) torn.push(line);
  }
  ok(!torn.length, 'and so is a frame of a drag in the last 14 px of the pane, where half of what it is exposed to lies outside', `(${(torn.length ? torn : sides).join('; ')})`);
  await ctx.close();
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 2).join(' | '));
}, 75);
