import { section, errors, ok } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Fri 11 Dec 2026, 22:04, from the iPad ("the outline of the thing just appears and disappears"), at the iPad\'s size: the disc and Klein\'s chart change their painter at a zoom of each surface\'s own, and Voronoi\'s bands are as thick after it as before', async () => {
  const err0 = errors.length, rows = [], said = [];
  // (the folding painter's atlas bears a zoom by the size of the surface's domain: 1.25 for 222222, 3.3 for 335, at this
  // size. The zooms here go by it on either side; the section says so if one no longer does. A domain of each size, a
  // mirror, handles. Where funnels' tint lies beside the bands they are laid over the atlas's own and never narrower, so
  // where the atlas has them wider, in the middle of `of` and of ffff, a small step stays: 13% in 79 cells, of 20% in 1151.
  // Since Sat 12 Dec 2026 a surface with a still larger domain, oo and off here, has one painter at every zoom: domain-bake.js,
  // farTexels. With the scissors on every surface that has been cut has one painter too, so they are off here)
  const { ctx, page } = await stepped('k=oo&print=chain&marks=0', 'ipad-chrome');
  for (const [sig, at, chart, many = 2] of [['222222', 1.25, 'disc'], ['o33', 1.28, 'disc'], ['o22', 1.4, 'disc'], ['3333', 1.83, 'disc'], ['22222', 2, 'disc'], ['*22222', 2.61, 'disc'], ['335', 3.31, 'disc'], ['o22', 1.4, 'klein'], ['3333', 1.83, 'klein'], ['oo', 1.32, 'disc', 1], ['off', 1.32, 'disc', 1]]) {
    const z = await page.evaluate(async ({ hash, at }) => {
      const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe();
      return { in: await window.__drive.zoom(0.85 * at, 1.15 * at, 24, 5), out: await window.__drive.zoom(1.15 * at, 0.85 * at, 24, 5), shown: [window.orbiflow.state().sig, window.orbiflow.state().chart].join(' ') };
    }, { hash: `k=${sig}&chart=${chart}&print=chain&marks=0&dec=0`, at });
    said.push(`${sig} ${chart} ${pct(z.in.max)}/${pct(z.out.max)}`);
    for (const way of ['in', 'out']) {
      const w = z[way];
      // (on Klein's chart a band's sharp bend at the rim is a little fuller in the one painter than in the other: a cell or
      // two; and 222222 has the most copies at the rim of the disc, whose last five pixels the strand painter leaves a
      // little darker: ten cells)
      if (!(w.max <= (chart === 'klein' ? 0.08 : sig === '222222' ? 0.07 : 0.05) && w.frames > 15)) rows.push(`${z.shown}, zooming ${way}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at} (${w.was} → ${w.is}), and ${w.over} cells in all above 5% in ${w.frames} frames`);
      if (w.painters.length !== many) rows.push(`${z.shown}, zooming ${way} from ${((way === 'in' ? 0.85 : 1.15) * at).toFixed(2)}: ${w.painters.join(' and ')} painted, where ${many === 1 ? 'one painter has every zoom' : 'the painters were to change'}`);
    }
  }
  await ctx.close();
  ok(rows.length === 0 && said.length === 11, 'on seven surfaces on the disc and two on Klein\'s chart, by hundredths past the zoom where the painters change, in and out, and on two that have one painter at every zoom: no cell of 8 px changes its light by more than 5% beyond the zoom itself (8% on Klein\'s chart, 7% at the rim of 222222)',
    rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
