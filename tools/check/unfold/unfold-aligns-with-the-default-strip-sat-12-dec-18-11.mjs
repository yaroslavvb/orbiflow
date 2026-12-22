import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, ok, open } from '../harness.mjs';

section('Unfold aligns with the default strip (Sat 12 Dec 18:11, ∞∗ and every frieze)', async () => {
  const { EUCLID_FRIEZES } = await import(path.join(here, '..', 'src', 'euclid-rosette.js')), { defaultEuclid } = await import(path.join(here, '..', 'src', 'euclidean.js'));
  const { modelOfEuclid } = await import(path.join(here, '..', 'src', 'euclid-model.js'));
  const { openWorld } = await import(path.join(here, '..', 'src', 'unfold-open.js'));
  for (const sig of EUCLID_FRIEZES) {
    const { ctx, page: P } = await open(contextOf(pickDevices('ipad-chrome')[0]), 'k=' + sig + '&print=clocks&tab=surface', true, true);
    try {
      const W = openWorld('e:' + sig);
      // Measure the projected repeat on the finished drawing. The tube can lie on either side in 3D.
      const { dx, dy, done } = await P.evaluate(({ centre, along, period }) => {
        const U = window.orbiflow.unfold;
        U.open(1);
        const u = U.state(), point = (t) => {
          const p = [...centre, 0];
          p[along] += t * period;
          return U.probe(p).screen;
        };
        const a = point(-0.5), b = point(0.5);
        return { dx: b[0] - a[0], dy: a[1] - b[1], done: u.drawn && u.stop === 'pattern' && u.shown === u.copies && u.shown > 1 };
      }, { centre: W.centre, along: W.along, period: W.period });
      const [x, y] = modelOfEuclid(defaultEuclid(sig)).v1;
      const off = Math.abs(dx * y - dy * x) / Math.hypot(x, y);
      ok(done && Math.hypot(dx, dy) > 1 && off < 0.1, sig + ' unfolds parallel to the default repeat', '(' + off.toFixed(2) + ' px off over one period)');
    } finally { await ctx.close(); }
  }
});
