import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('Spherical Jets zoom follows the mean of sharp frames across all five charts', async () => {
  const err0 = errors.length;
  const views = [
    ['432', 'globe', 'zoom', [15, -15], 1.2],
    ['432', 'globe', 'zoom', [15], 1.2, null, 0.04],
    ['*432', 'stereo', 'zoom', [15, -15], 1.2],
    ['*432', 'projdisc', 'zoom', [15, -15], 1.2],
    ['432', 'lambert', 'zoom', [15, -15], 1.2],
    ['*432', 'peirce', 'zoom', [15, -15], 1.2],
    ['*432', 'peirce', 'zoom', [15], 1.2, null, 0.04],
  ];
  const runs = views.flatMap(([sig, chart, way, rates, ...rest]) =>
    rates.map(rate => [sig, chart, way, [rate], ...rest]));
  const rows = await jetsAlone('laptop', 'dark', 'movingAgainstSharp', runs, { 'fluid.fastShutter': true });
  const pct = (x) => (100 * x).toFixed(2) + '%';
  const say = (r) => r.why ? `${r.name} ${r.why}` :
    `${r.name} ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, ${r.moments} moments, light ${pct(r.light)}, error ${pct(r.off)}, sharp ${pct(r.sharp)}`;
  const good = (r) => !r.why && r.moments > 1 && Math.abs(r.steps - r.rule) <= 0.05
    && Math.abs(r.light) < 0.075 && r.off < 0.5 * r.sharp && (r.off < 0.13 * r.sharp || r.off < 0.013);
  ok(rows.length === runs.length && rows.every(good),
    'all five spherical charts follow 72 sharp frames through radial and mixed zooms', rows.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

section('Spherical pinch exposes radial zoom on all five charts', async () => {
  for (const [sig, chart, off] of [
    ['432', 'globe', [0, 0]],
    ['432', 'globe', [0.15, -0.10]],
    ['*432', 'stereo', [0, 0]],
    ['*432', 'projdisc', [0, 0]],
    ['432', 'lambert', [0, 0]],
    ['*432', 'peirce', [0, 0]],
  ]) {
    const { page, ctx } = await stepped(`k=${sig}&chart=${chart}&print=jets&z=1.2`, 'laptop');
    try {
      const r = await page.evaluate(async ([ox, oy]) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect();
        await S.frames(45);
        const pv = f.paintView();
        const x = b.left + pv.cx + ox * b.width, y = b.top + pv.cy + oy * b.height;
        f.fidelity.reset();
        let moving = 0, covered = 0, up = 0, down = 0;
        for (const dir of [-1, 1]) {
          for (let i = 0; i < 15; i++) {
            const prev = f.state().zoom;
            await S.frame(() => c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true,
              ctrlKey: true, deltaY: dir * 24, deltaMode: 0, clientX: x, clientY: y })));
            const delta = Math.log(f.state().zoom / prev);
            if (Math.abs(delta) < 0.005) continue;
            if (delta > 0) up++; else down++;
            moving++;
            const taps = f.fluid().flowTaps;
            if (f.fluid().shut && taps?.total > 1) covered++;
          }
        }
        const g = f.fidelity.get().ghost;
        return { moving, covered, up, down, coverage: g.shutterCoveredPct };
      }, off);
      ok(r.up >= 4 && r.down >= 4 && r.covered === r.moving && r.coverage === 100,
        `${sig} ${chart} (${off.join(',')}) exposes every moving zoom frame`, JSON.stringify(r));
    } finally { await ctx.close(); }
  }
});
