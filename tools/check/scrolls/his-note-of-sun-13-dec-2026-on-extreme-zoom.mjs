import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Sun 13 Dec 2026, 08:58, on extreme zoom in 3333 Clocks/Scrolls (n-1213-085815): scrolls never vanish at extreme zoom across charts, and a moving picture has the smooth Bézier curves it has at rest', async () => {
  const err0 = errors.length;

  // -- 1) His exact iPad view (3333 Scrolls UHP z=19.26) stays drawn at rest AND during drag, with smooth curves
  {
    const { ctx, page } = await stepped('k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=scrolls&marks=0&v=0_2.2701295372_0.5143130632_1.5602250728&z=19.26&rate=16&dec=0', 'ipad-chrome');
    const rest = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step;
      await S.frames(6);
      const c = f.clocks(), g = window.__ink.grab(2);
      let blue = 0, total = 0;
      for (let i = 0; i < g.o.length; i += 12) {
        total++;
        if (g.o[i + 2] > g.o[i] + 0.15) blue++;
      }
      return { drawn: c.drawn, copies: c.copies, blueFrac: blue / Math.max(1, total) };
    });
    ok(rest.drawn >= 1 && rest.blueFrac > 0.15, 'his z=19.26 3333 UHP Scrolls view renders visibly at rest (never blank)', `drawn=${rest.drawn} copies=${rest.copies} blue=${(100 * rest.blueFrac).toFixed(1)}%`);

    // Drag across the view so the WebGL mesh painter renders the zoomed curve; verify no disappearing & smooth edge
    const drag = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step, cv = document.getElementById('c2'), r = cv.getBoundingClientRect();
      const x0 = r.left + r.width * 0.5, y0 = r.top + r.height * 0.5;
      cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: x0, clientY: y0, pointerId: 1, bubbles: true }));
      let minDrawn = Infinity, meshSeen = false, maxMs = 0;
      for (let i = 1; i <= 10; i++) {
        cv.dispatchEvent(new PointerEvent('pointermove', { clientX: x0 + i * 18, clientY: y0 + i * 8, pointerId: 1, bubbles: true }));
        await S.frames(1);
        const c = f.clocks();
        if (c.drawn < minDrawn) minDrawn = c.drawn;
        if (c.mesh) meshSeen = true;
        if (c.ms > maxMs) maxMs = c.ms;
      }
      // Grab moving frame right before pointerup and check the blue scroll edge is smooth (no sharp straight-chord kinks). The same
      // edge once the hand holds the picture still tells how much of a kink is the curve's own bend there. (A px of light either way is
      // 0.01 to it; a straight chord for the curve, 0.08 and more.)
      const edgeNow = () => {
        const g = window.__ink.grab(2);
        // Find sub-pixel transition y(x) across columns where the blue scroll edge crosses
        const ys = [];
        for (let x = Math.floor(g.w * 0.15); x < Math.floor(g.w * 0.85); x += 4) {
          let edgeY = -1, prevV = 0;
          for (let y = 10; y < g.h - 10; y++) {
            const j = 3 * (y * g.w + x), v = g.o[j + 2] - g.o[j];
            if (v > 0.15) {
              const f = v > prevV ? (0.15 - prevV) / (v - prevV) : 0;
              edgeY = y - 1 + Math.max(0, Math.min(1, f));
              break;
            }
            prevV = v;
          }
          if (edgeY > 20 && edgeY < g.h - 20) ys.push([x, edgeY]);
        }
        // Measure max slope kink |d2 - d1| over 40 px spans along the visible silhouette
        let maxSpike = 0;
        for (let i = 10; i + 10 < ys.length; i++) {
          const d1 = (ys[i][1] - ys[i - 10][1]) / (ys[i][0] - ys[i - 10][0]);
          const d2 = (ys[i + 10][1] - ys[i][1]) / (ys[i + 10][0] - ys[i][0]);
          maxSpike = Math.max(maxSpike, Math.abs(d2 - d1));
        }
        return { edgePts: ys.length, maxSpike: +maxSpike.toFixed(4) };
      };
      const moving = edgeNow();
      await S.frames(40);
      const held = edgeNow();
      cv.dispatchEvent(new PointerEvent('pointerup', { clientX: x0 + 180, clientY: y0 + 80, pointerId: 1, bubbles: true }));
      await S.frames(6);
      return { minDrawn, meshSeen, maxMs: +maxMs.toFixed(2), ...moving, heldPts: held.edgePts, heldSpike: held.maxSpike, restDrawn: f.clocks().drawn };
    });
    await ctx.close();
    ok(drag.minDrawn >= 1 && drag.restDrawn >= 1 && drag.edgePts > 40 && drag.heldPts > 40 && drag.maxSpike < drag.heldSpike + 0.02 && drag.heldSpike < 0.05,
      'extreme-zoom drag keeps scrolls drawn with the smooth curve they have at rest (no polygonal breaks)',
      `minDrawn=${drag.minDrawn} restDrawn=${drag.restDrawn} mesh=${drag.meshSeen} edgePts=${drag.edgePts} maxSpike=${drag.maxSpike}, held still ${drag.heldSpike} maxMs=${drag.maxMs}ms`);
  }

  // -- 2) Sweep extreme zooms across hyperbolic, Euclidean and spherical charts in Clocks and Scrolls
  {
    const { ctx, page } = await stepped('k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=clocks&marks=0&v=0_2.2701295372_0.5143130632_1.5602250728&z=20&dec=0&paused=1&time=1.5', 'ipad-chrome');
    const views = [
      ['3333 uhp clocks z=20', 'k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=clocks&marks=0&v=0_2.2701295372_0.5143130632_1.5602250728&z=20&dec=0&paused=1&time=1.5'],
      ['3333 uhp scrolls z=50', 'k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=scrolls&marks=0&v=0_2.2701295372_0.5143130632_1.5602250728&z=50&dec=0'],
      ['3333 disc scrolls z=50', 'k=3333&p=01a.a23&c=2.63392_0_0&chart=disc&print=scrolls&marks=0&z=50&dec=0'],
      ['3333 klein scrolls z=50', 'k=3333&p=01a.a23&c=2.63392_0_0&chart=klein&print=scrolls&marks=0&z=50&dec=0'],
      ['o plane scrolls z=30', 'k=o&chart=plane&print=scrolls&marks=0&z=30&dec=0'],
      ['o proj clocks z=30', 'k=o&chart=proj&print=clocks&marks=0&z=30&dec=0&paused=1&time=1.5'],
      ['o riemann clocks z=30', 'k=o&chart=riemann&print=clocks&marks=0&z=30&dec=0&paused=1&time=1.5'],
      ['6• plane scrolls z=16', 'k=6.&chart=plane&print=scrolls&marks=0&z=16&dec=0'],
      ['6• riemann scrolls z=16', 'k=6.&chart=riemann&print=scrolls&marks=0&z=16&dec=0'],
      ['532 globe clocks z=15', 'k=532&chart=globe&print=clocks&marks=0&z=15&dec=0&paused=1&time=1.5'],
      ['532 stereo scrolls z=30', 'k=532&chart=stereo&print=scrolls&marks=0&z=30&dec=0'],
      ['532 peirce scrolls z=20', 'k=532&chart=peirce&print=scrolls&marks=0&z=20&dec=0'],
      ['532 projdisc scrolls z=20', 'k=532&chart=projdisc&print=scrolls&marks=0&z=20&dec=0'],
      ['532 lambert scrolls z=20', 'k=532&chart=lambert&print=scrolls&marks=0&z=20&dec=0'],
    ];
    const bad = [];
    for (const [label, hash] of views) {
      const r = await page.evaluate(async (h) => {
        const f = window.orbiflow, S = window.__step;
        location.hash = h;
        await S.breathe();
        await S.frames(6);
        const c = f.clocks();
        return { drawn: c.drawn, copies: c.copies, ball: !!c.ball, ms: +c.ms.toFixed(1) };
      }, hash);
      if (!(r.drawn >= 1 && r.copies <= 2400)) bad.push(`${label}: drawn=${r.drawn} copies=${r.copies}`);
    }
    await ctx.close();
    ok(bad.length === 0, 'extreme zoom keeps scrolls drawn across hyperbolic, Euclidean and spherical charts', bad.length ? bad.join('; ') : `(${views.length} views)`);
  }

  ok(errors.length === err0, 'no page or script errors during extreme-zoom checks', errors.slice(err0).join('; '));
});
