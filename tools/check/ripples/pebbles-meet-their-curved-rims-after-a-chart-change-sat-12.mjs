import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, ok, openBare, state, rest } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { HY } from '../helpers/hy.mjs';

section('Pebbles meet their curved rims after a chart change (Sat 12 Dec, 17:52)', async () => {
  const { subdivideH2 } = await import(path.join(here, '..', 'src', 'smooth.js'));
  const { COLORS } = await import(path.join(here, '..', 'src', 'signature.js'));
  const palette = COLORS.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
  // At the projected points of the curved edge, look across its normal for the
  // fill in the actual picture. The line is at most 1.5 CSS px wide. Allow 2 px
  // for it and its antialiasing. Either hand of a mirror copy can be inside.
  const gaps = async page => {
    const { g, copies, rims } = await page.evaluate(() => {
      const o = window.orbiflow, sc = o.scene();
      return { g: o.disc.hypGeom(), copies: sc.cones.concat(sc.rims).map(c => [c.f, c.T]),
        rims: o.collar().map(c => {
          const p = c?.find(s => s.look === 'edge');
          return p && { poly: p, open: p.open, prev: p.prev, next: p.next };
        }) };
    });
    const pts = rims.map(r => r && subdivideH2(Object.assign(r.poly, { open: r.open, prev: r.prev, next: r.next })).pts);
    const probes = [];
    for (const [f, T] of copies) {
      if (!pts[f]) continue;
      const rim = pts[f].map(pt => CHART.project(g, HY.apply(T, pt)));
      const n = rim.length, skip = rims[f].open ? 1 : 0;
      for (let i = skip; i < n - skip; i++) {
        const [x, y, k] = rim[i];
        // Leave out the compressed fringe and the very small copies there.
        if (!(k > 48 && x > 4 && y > 4 && x < g.W - 4 && y < g.H - 4)) continue;
        const a = rim[(i + n - 1) % n], b = rim[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
        if (len >= 1) probes.push([x, y, -dy / len, dx / len, f % palette.length]);
      }
    }
    return page.evaluate(({ probes, palette, width }) => {
      const { w, data } = window.orbiflow.shot(), scale = w / width;
      let missed = 0;
      for (const [x, y, nx, ny, f] of probes) {
        const c = palette[f];
        const ink = t => {
          const i = 4 * (Math.floor((x + t * nx) * scale) + w * Math.floor((y + t * ny) * scale));
          return Math.abs(data[i] - c[0]) + Math.abs(data[i + 1] - c[1]) + Math.abs(data[i + 2] - c[2]) < 40;
        };
        if (!ink(-1) && !ink(1) && !ink(-2) && !ink(2)) missed++;
      }
      return { missed, count: probes.length };
    }, { probes, palette, width: g.W });
  };

  // Episode 13464 began here, before the hand moved. The address at
  // the end of the episode has a different view and already says uhp.
  const entry = 'k=22222222222222222&p=f0-f1-c1.c1-f2-c2.f3-f4-c3.c2-c3-c4.f5-f6-c5.c5-f7-c6.f8-f9-c7.c7-f10-c8.c6-c8-c9.f11-f12-c10.c10-f13-c11.f14-f15-c12.c12-f16-c13.c11-c13-c14.c4-c9-c14&c=3.42749_0_0/5.32696_0_0/3.42749_0_0/7.15_0_0/3.42749_0_0/5.32696_0_0/3.42749_0_0/5.32696_0_0/7.63296_0_0/3.42749_0_0/5.32696_0_0/3.42749_0_0/5.32696_0_0/7.63296_0_0&chart=klein&print=pebbles&marks=0&v=8_0.2832703524_1.7870505417_1.8785864224&eye=0.756_-0.16_1_0.478';
  for (const device of pickDevices('ipad-chrome,pixel-10')) {
    const { ctx, page: p } = await openBare(contextOf(device), entry);
    await rest(p);
    // (the hand's way was the half-plane's row of the list of views. The row left the list on Thu 17 Dec 2026, at his
    //  note of 16:34; the page's own change of chart, which the row called, puts the half-plane up from Klein's disc)
    await p.tap('#views-key');
    await p.evaluate(() => window.orbiflow.setChart('uhp'));
    await rest(p);
    const first = await gaps(p);
    ok((await state(p)).chart === 'uhp' && first.count > 100 && first.missed === 0,
      `${device.id} – the seventeen twos fill to their rims straight from Klein to the half plane`,
      `(${first.missed} gaps at ${first.count} points)`);

    // The half plane uses the direct mesh here. Exercise the same mesh in
    // every chart, even where the default would use the cached domain.
    await p.evaluate(() => window.orbiflow.flags.set({ 'domain.gl': false }));
    const bad = [];
    let views = 0, total = 0;
    for (const sig of ['2'.repeat(17), '2'.repeat(24), '234567', '*222222222', '3333', '23i', 'o2']) {
      for (const chart of CHART.CHARTS) {
        const h = sig.length === 17 ? entry.replace('chart=klein', 'chart=' + chart)
          : `k=${sig}&print=pebbles&marks=0&chart=${chart}`;
        await p.evaluate(h => { location.hash = h; }, h);
        await p.waitForFunction(c => window.orbiflow.state().chart === c, chart);
        await rest(p);
        const a = await gaps(p);
        views++; total += a.count;
        if (a.count < 50 || a.missed > 0) bad.push(`${sig}/${chart} ${a.missed}/${a.count}`);
      }
    }
    ok(!bad.length, `${device.id} – Pebbles fill to the curve across ${views} views with cones, mirrors, a cusp and a handle`,
      bad.length ? bad.join(', ') : `(${total} rim points)`);
    await ctx.close();
  }
}, 15);
