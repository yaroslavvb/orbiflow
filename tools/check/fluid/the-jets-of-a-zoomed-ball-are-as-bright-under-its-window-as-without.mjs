import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

// (his typed ask of Thu 24 Dec 2026, 20:11: a pass over the full app for faults, Hub #570. A zoomed ball has a window of finer ink, which goes by the ball's own
// flow, and under it the ball took one step in 2 to 6 frames with the jets of one: the light of 432 at a zoom of 4 was 41 % of what it is
// without the window, and the streams were short. Now the flow goes on in every frame as it does without)
section('The Jets of a zoomed ball are as bright under its window of finer ink as they are without it, with a time reversal too', async () => {
  const err0 = errors.length, pct = (x) => `${(100 * x).toFixed(0)} %`;
  const rows = await jetsAlone('laptop', 'dark', 'lightUnderWindow', [['432', 'globe', 4], ['532', 'globe', 2], ['*532', 'globe', 3, 'tablet_high']]);
  const say = (r) => `${r.name}: ${r.light.toFixed(0)} for ${r.without.toFixed(0)} = ${pct(r.light / r.without)}, as fine ${pct(r.fine)}`;
  ok(rows.length === 3 && rows.every((r) => !r.err && r.open[0] === 1 && r.open[1] === 0), 'one of the two fluids has the window all the time, and the other none', rows.map((r) => `${r.name}: ${r.open.join(', ')}${r.err ? ` WebGL error ${r.err}` : ''}`).join(' | '));
  ok(rows.every((r) => Math.abs(r.light / r.without - 1) < 0.1), 'the light is the same within a tenth on 432, 532 and ∗532', rows.map(say).join(' | '));
  ok(rows.every((r) => r.fine > 0.8), 'and the picture is as fine, or finer', rows.map(say).join(' | '));

  // (on the page itself, with a film for the copies that run backwards: under the window the filmed ball steps in every second frame, whole)
  const [bare, under] = await Promise.all(['&opt=fluid.sphereZoom:0', ''].map(async (off) => {
    const { ctx, page } = await stepped('k=432&print=jets&tc=t2.r0.0&z=2&marks=0&theme=dark' + off);
    const r = await page.evaluate(async () => {
      const S = window.__step, shown = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055); let light = 0;
      await S.frames(420);
      for (let i = 0; i < 12; i++) { await S.frames(30); const { o } = window.__ink.grab(0.5); let sum = 0; for (const x of o) sum += shown(x); light += (255 * sum) / o.length / 12; }
      const t = window.orbiflow.jetsTurn(); return { light, film: !!t.ready && t.shown >= 1, window: !!window.orbiflow.fluid().sphereZoomActive };
    });
    await ctx.close(); return r;
  }));
  ok(bare.film && under.film && under.window && !bare.window, 'a film of 432 with a time reversal is shown on both pages, and the window on one', JSON.stringify([bare, under]));
  ok(Math.abs(under.light / bare.light - 1) < 0.1, 'and the light is the same within a tenth there too, at the size of a phone', `${under.light.toFixed(1)} for ${bare.light.toFixed(1)} = ${pct(under.light / bare.light)}`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
