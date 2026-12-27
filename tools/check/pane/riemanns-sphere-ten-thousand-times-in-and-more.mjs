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
    W.stand = async (hash) => { location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe(); await S.made(); const p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (p === 'jets' || p === 'waves') { O.setPrintPaused(false); await S.pictured(); await S.frames(60); O.setPrintPaused(true); } if (p === 'draw') { O.draw(1.5); O.drawDo('tool', 'hand'); } await S.frames(40); await S.breathe(); await S.made(); return O.state().zoom; };
    /** How far a picture is from one tone, levels of 255. */
    W.spread = (name) => { const { d } = W.grab(name); let a = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 28) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; a += v; b += v * v; n++; } return Math.sqrt(Math.max(0, b / n - (a / n) ** 2)); };
    /** A mouse's drag by (dx, dy) px, held still at its end; and a trackpad's pinch in by a half and out again. */
    W.drag = async (dx, dy) => {
      const [x, y] = at(0.45, 0.55), on = document.elementFromPoint(x, y), say = (type, i) => S.frame(() => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x + dx * i, clientY: y + dy * i, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 })));
      await say('pointerdown', 0); for (let i = 1; i <= 12; i++) await say('pointermove', i / 12); await S.frames(40); W.grab('b'); await say('pointerup', 1); await S.frames(30);
    };
    W.pinch = async (n, by) => { const [x, y] = at(0.6, 0.4), on = document.elementFromPoint(x, y); for (let i = 0; i < n; i++) await S.frame(() => on.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: by, deltaMode: 0, ctrlKey: true }))); await S.frames(60); await S.breathe(); };
  });
  for (const [sig, print, Z, side] of [['442', 'quotient', 3e4, 1], ['o', 'weave', 2e8, -1], ['*632', 'pebbles', 3e9, 1], ['442', 'commas', 1e6, -1], ['2222', 'clocks', 2e8, 1], ['442', 'draw', 3e4, -1], ['442', 'waves', 2e8, 1], ['442', 'jets', 1e6, 1]]) {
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
    // (the Jets begin anew on a page that is opened)
    if (print !== 'jets' && print !== 'waves') { const off = await page.evaluate(async (hash) => { const W = window.__whole; await W.stand('k=333&print=pebbles&dec=0&theme=dark'); await W.stand(hash); W.grab('c'); return W.apart('b', 'c'); }, r.address); if (!(off < 0.3)) again.push(`${name}: ${off}`); }
  }
  ok(!bare.length, 'there is a print at every one of those depths, and never one tone', `(${(bare.length ? bare : said).join('; ')})`);
  ok(!beside.length, 'after a drag, a slide by Alt and a pinch in and out it is the picture of before, so far beside, to a third of a level of 255', `(${beside.join('; ')})`);
  ok(!again.length, 'and opened from its address it is the same picture', `(${again.join('; ')})`);
  for (const [sig, print, Z] of [['442', 'quotient', 1e6], ['442', 'pebbles', 1e8], ['2222', 'weave', 3e4]]) {
    const r = await page.evaluate(async (hash) => { await window.__whole.stand(hash); return window.__whole.blur(false, 9, -3, [1]); }, farIn(sig, print, Z, 240)), line = `${sig}, ${print}, ${Z.toExponential(0)}: ${r.off.toFixed(2)} off the mean, a sharp one ${r.own.toFixed(2)}`;
    if (!(r.off < 0.25 * r.own)) smeared.push(line); said.push(line);
  }
  ok(!smeared.length, 'a frame of a slide by Alt, at 9 px a frame, is the mean of the sharp ones that it went through (% of white)', `(${(smeared.length ? smeared : said.slice(-3)).join('; ')})`);
  await ctx.close();
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 2).join(' | '));
}, 75);
