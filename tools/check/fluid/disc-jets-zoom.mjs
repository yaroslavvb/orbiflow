import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('Disc and Klein Jets zoom follows the mean of sharp frames in both directions', async () => {
  const err0 = errors.length;
  for (const id of ['laptop', 'pixel-10']) {
    // One frozen field per direction. The square stays inside the smallest
    // disc in the exposure, including for the off-centre pan with zoom.
    const views = [15, -15].flatMap(rate => [
      ['*642', 'disc', 'zoom', [rate], 1.29],
      // Compare the same ink in both projections. A 3333 Klein zoom-out
      // barely changes the central patch, even off axis.
      ['*642', 'klein', 'zoom', [rate], 1, [0.35, 0]],
      // Both signs of each offset catch a flipped Y in the flow texture.
      ['3333', 'disc', 'zoom', [rate], 1, null, 0, [0.28, -0.22]],
      ['*642', 'klein', 'zoom', [rate], 1, null, 0, [-0.26, 0.21]],
    ]);
    if (id === 'laptop') views.push(['3333', 'disc', 'zoom', [15], 1, [0.3, 0], 0.025]);
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', views, { 'fluid.fastShutter': true });
    const pct = x => (100 * x).toFixed(2) + '%';
    const say = r => r.why ? `${r.name} ${r.why}` :
      `${r.name} ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, light ${pct(r.light)}, error ${pct(r.off)}, sharp error ${pct(r.sharp)}`;
    // Keep the Riemann zoom thresholds. A stationary frame must also lose
    // to the shutter on patches where the absolute error alone is small.
    // (The light is a share of what there is. Without the added swirl, since Sat 26 Dec 2026, *642 has half the
    // ink on this patch by then, and the same exposure is 7.5 % of it off where it was 6.4, the picture nearer.)
    const good = r => !r.why && r.passes >= 2 && Math.abs(r.steps - r.rule) <= 0.05
      && Math.abs(r.light) < (r.off < 0.01 ? 0.1 : 0.075) && r.off < 0.5 * r.sharp && (r.off < 0.13 * r.sharp || r.off < 0.013);
    ok(rows.length === views.length && rows.every(good),
      `at ${id} size the Jets follow 72 sharp frames through a disc or Klein zoom`, rows.map(say).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

section('Jets exposes the final pinch movement on lift exactly once', async () => {
  const err0 = errors.length;
  for (const [id, hash, offset, width] of [
    ['ipad-chrome', 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_c2.0.0.1&dec=0', 36, 80],
    ['pixel-10', 'k=*642&print=jets&chart=klein', 0, 44],
    ['ipad-chrome', 'k=442&chart=riemann&print=jets', 0, 80],
  ]) {
    const { page, ctx } = await stepped(hash, id);
    try {
      const r = await page.evaluate(async ([offset, width]) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2');
        await S.frames(55);
        const b = c.getBoundingClientRect(), pv = f.paintView();
        const x = Math.round(b.left + pv.cx) + offset, y = Math.round(b.top + pv.cy);
        const send = (type, id, dx) => c.dispatchEvent(new PointerEvent(type, {
          pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true,
          cancelable: true, clientX: x + dx, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
        }));
        const z = f.state().zoom;
        f.fidelity.reset();
        await S.frame(() => { send('pointerdown', 1, -60); send('pointerdown', 2, 60); });
        // Lift one finger before the frame has consumed either movement.
        await S.frame(() => {
          send('pointermove', 1, -width); send('pointermove', 2, width);
          send('pointerup', 2, width);
        });
        const g = f.fidelity.get().ghost, fl = f.fluid();
        const ratio = f.state().zoom / z;
        await S.frame();
        const held = f.fluid();
        send('pointerup', 1, -width);
        return { ratio, travel: fl.flowTaps?.tentTravel, shutter: !!fl.shut, held: !!held.shut, moving: g.movingFrames, covered: g.shutterCoveredFrames };
      }, [offset, width]);
      ok(Math.abs(r.ratio - width / 60) < 1e-5 && r.travel > 10 && r.shutter && !r.held &&
        r.moving === 1 && r.covered === 1,
        id + ' ' + hash + ' exposes the radius change, then holds sharp', JSON.stringify(r));
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
});
