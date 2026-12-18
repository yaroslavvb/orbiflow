import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

// A pure zoom has no turn for the shutter to follow. Both paths see the same
// frozen ink. The sharp reference changes only the radius, at a constant log rate.
section('Riemann Jets zoom follows the mean of sharp frames in both directions', async () => {
  const err0 = errors.length;
  for (const [id, views] of [
    ['laptop', [
      ['442', 'riemann', 'zoom', [15, -15], 1.823],
      ['442', 'riemann', 'zoom', [20, -20], 1.823, [0.35, 0]],
      ['442', 'riemann', 'zoom', [15, -15], 1.823, null, 0, [0.28, -0.22]],
      ['2222', 'riemann', 'zoom', [10, -10], 3, [-0.35, 0]],
    ]],
    ['pixel-10', [
      ['6•', 'riemann', 'zoom', [15, -15], 1],
    ]],
  ]) {
    // Reversing the zoom between the reference and the direct pass can
    // rebuild the fine simulation window. Use one frozen field per direction.
    const runs = views.flatMap(([sig, chart, way, rates, ...rest]) =>
      rates.map(rate => [sig, chart, way, [rate], ...rest]));
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', runs,
      { 'fluid.fastShutter': true, 'fluid.riemannSheet': true }, { 'fluid.riemannSheet': false });
    const count = views.reduce((n, view) => n + view[3].length, 0);
    const pct = (x) => (100 * x).toFixed(2) + '%';
    const describe = (r) => !r ? 'missing' : `${r.sheet ? 'sheet' : 'direct'} ${r.moments} moments over ${r.steps.toFixed(2)} steps, light ${pct(r.light)}, error ${pct(r.off)}`;
    const say = (r) => r.why ? `${r.name} ${r.why}` :
      `${r.name} ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, ${describe(r)}, sheet disabled ${describe(r.beside)}, sharp error ${pct(r.sharp)}`;
    // Apply the same light and RMS bounds as the chart sweep. A sharp frame
    // must also lose to the shutter even in a dim patch with little motion.
    const near = (r, sharp) => r && r.moments > 1 && Math.abs(r.light) < 0.075
      && r.off < 0.5 * sharp && (r.off < 0.13 * sharp || r.off < 0.013);
    const bad = rows.filter(r => r.why || !near(r, r.sharp) || !near(r.beside, r.sharp)
      || Math.abs(r.steps - r.rule) > 0.05 || Math.abs(r.beside.steps - r.rule) > 0.05);
    ok(rows.length === count && !bad.length,
      `at ${id} size the Jets follow 72 sharp frames through a zoom, with and without the sheet enabled`,
      rows.map(say).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 35);

// Exercise the input and loop as well as the renderer. The camera can
// change radius here without either an in-plane pan or a sphere turn.
section('Riemann pinch exposes the moving radius on 442 Jets', async () => {
  for (const [label, offset] of [['view centre', null], ['canvas centre', 'box'], ['off centre', [0.15, -0.10]]]) {
    const { page, ctx } = await stepped('k=442&chart=riemann&print=jets&ball=0.9585849_0.2845909_-0.0013655_0.0110099&z=1.823', 'laptop');
    try {
      const r = await page.evaluate(async (offset) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect();
        await S.frames(45);
        const pv = f.paintView();
        const x = offset === 'box' ? b.left + b.width / 2 : Array.isArray(offset) ? b.left + pv.cx + offset[0] * b.width : b.left + pv.cx;
        const y = offset === 'box' ? b.top + b.height / 2 : Array.isArray(offset) ? b.top + pv.cy + offset[1] * b.height : b.top + pv.cy;
        f.fidelity.reset();
        let moving = 0, covered = 0, sheet = 0, up = 0, down = 0;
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
            if (taps?.total > 1) covered++;
            if (taps?.sheet > 0) sheet++;
          }
        }
        const g = f.fidelity.get().ghost;
        return { moving, covered, sheet, up, down, ghosts: g.ghostFrames, measured: g.movingFrames, coverage: g.shutterCoveredPct };
      }, offset);
      ok(r.up >= 4 && r.down >= 4 && r.covered === r.moving && r.sheet > 0 && r.ghosts < r.moving / 2 && r.coverage > 90,
        `both directions of a trackpad pinch use the shutter on 442 Riemann (${label})`, JSON.stringify(r));
    } finally { await ctx.close(); }
  }
});
