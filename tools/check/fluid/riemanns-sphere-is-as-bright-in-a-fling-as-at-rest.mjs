import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { fluidLight } from '../helpers/fluid-light.mjs';

// By infinity, and by the ball's edge, many texels of the ink fall on a pixel, and its light comes from the average of the ink's own, which is much the brighter of the two where the ink is thin. How much
// of it a pixel takes went by the pixels of the picture, and a ball that is flung is painted at a half or a third of its size, and at a lower level of the quality on a smaller canvas: so a ring round infinity grew
// brighter with the hand, and dark again as it stopped (QUEUE.md, item 58). Since Sun 27 Dec 2026 it goes by the pixels that the window has at level 0, as on the hyperbolic plane since 24 December, and
// the levels 2 and 3 have the average too.
section('Riemann\'s sphere of the Jets is as bright in a fling as at rest, and at every level of the quality', async () => {
  const err0 = errors.length, pct = (x) => `${(100 * x).toFixed(1)} %`, INFINITY = '&ball=-0.9961947_0_0_0.0871557';   // (ten degrees from the middle of the picture)
  const flung = [], held = [], view = (sig, ball) => `k=${sig}&chart=riemann&print=jets&marks=0&dec=0${ball}`;
  for (const [device, flings, stills] of [
    ['laptop', ['2222', '442'], [['2222', ''], ['2222', INFINITY]]],
    ['ipad-chrome', ['442'], [['442', '']]],
    ['pixel-10', ['632'], [['2222', '']]],
  ]) {
    const { ctx, page } = await stepped(view(flings[0], INFINITY), device);
    try {
      await page.evaluate(fluidLight);
      for (const sig of flings) flung.push({ name: `${sig}, ${device}`, ...await page.evaluate(async (address) => {
        const S = window.__step, o = window.orbiflow, F = window.__fluid; if (window.location.hash !== `#${address}`) await F.go(address);
        // (the print is stopped, so that only the picture changes)
        o.setPrintPaused(true); await S.frames(4); const box = document.getElementById('c2').getBoundingClientRect(), pv = o.paintView(), pace = 0.26 * pv.euclidGeom.Rpx, y = box.top + pv.cy, seen = []; let x = box.left + pv.cx - 3.5 * pace, exposed = 0;
        await S.frame(() => F.hand('pointerdown', x, y));
        for (let i = 0; i < 7; i++) { x += pace; await S.frame(() => F.hand('pointermove', x, y)); if (o.fluid().flowTaps) exposed++; }
        for (let i = 0; i < 12; i++) { await S.frame(() => F.hand('pointermove', x, y)); seen.push(F.light()); }
        await S.frame(() => F.hand('pointerup', x, y)); return { exposed, pace, far: Math.max(...seen.slice(1).map((l, i) => Math.abs(l / seen[i] - 1))) };
      }, view(sig, INFINITY)) });
      for (const [sig, ball] of stills) held.push({ name: `${sig}, ${device}${ball ? ', infinity in front' : ''}`, levels: await page.evaluate(async (address) => {
        const S = window.__step, o = window.orbiflow, F = window.__fluid, out = []; await F.go(address); o.setPrintPaused(true); await S.frames(4);
        for (const level of [0, 1, 2, 3]) { o.perf.tier(level); await S.frames(24); o.shot(); out.push(F.light()); } o.perf.tier(0); return out.map((l) => l / out[0] - 1);
      }, view(sig, ball)) });
    } finally { await ctx.close(); }
  }
  ok(flung.length === 4 && flung.every((r) => r.exposed >= 5), 'each ball is flung, and its pictures are exposed', flung.map((r) => `${r.name}: ${r.exposed} of 7`).join(' | '));
  // (before: 4.1 and 6.0 % at the laptop's size, 8.0 at the iPad's; now 1.3, 3.1 and 2.9)
  ok(flung.length === 4 && flung.every((r) => r.far < 0.04), 'as the hand stops with infinity in front the light goes over to that of the still ball by no more than four in a hundred from one picture to the next', flung.map((r) => `${r.name}, ${Math.round(r.pace)} px a picture: ${pct(r.far)}`).join(' | '));
  // (before: 5.8 % brighter at the level 1 on 442 at the iPad's size, and on a page that opens on 2222 at the laptop's 17.8)
  ok(held.length === 4 && held.every((r) => r.levels.every((x) => Math.abs(x) < 0.03)), 'the still ball has the same light at the levels 1, 2 and 3 as at the full one, to three in a hundred', held.map((r) => `${r.name}: ${r.levels.slice(1).map(pct).join(', ')}`).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
