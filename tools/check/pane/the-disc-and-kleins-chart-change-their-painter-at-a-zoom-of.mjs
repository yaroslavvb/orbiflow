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
  /** That zoom, in and out: { in, out } as the drive tells them, and what was shown. */
  const over = (page, sig, at, chart, look = 'print=chain') => page.evaluate(async ({ hash, at }) => {
    const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe();
    return { in: await window.__drive.zoom(0.85 * at, 1.15 * at, 24, 5), out: await window.__drive.zoom(1.15 * at, 0.85 * at, 24, 5), shown: [window.orbiflow.state().sig, window.orbiflow.state().chart].join(' ') };
  }, { hash: `k=${sig}&chart=${chart}&marks=0&dec=0&${look}`, at });
  for (const [sig, at, chart, many = 2] of [['222222', 1.25, 'disc'], ['o33', 1.28, 'disc'], ['o22', 1.4, 'disc'], ['3333', 1.83, 'disc'], ['22222', 2, 'disc'], ['*22222', 2.61, 'disc'], ['335', 3.31, 'disc'], ['o22', 1.4, 'klein'], ['3333', 1.83, 'klein'], ['oo', 1.32, 'disc', 1], ['off', 1.32, 'disc', 1]]) {
    const z = await over(page, sig, at, chart);
    said.push(`${sig} ${chart} ${pct(z.in.max)}/${pct(z.out.max)}`);
    for (const way of ['in', 'out']) {
      const w = z[way];
      // (on Klein's chart a band's sharp bend at the rim is a little fuller in the one painter than in the other: a cell or
      // two. And by the disc's rim the strands' painter has the light of the copies that its list leaves out,
      // src/chain-gl-rim.js. Until Sun 27 Dec 2026 its last seven pixels were dark there, and the disc's outline came and
      // went with the painter: by 7.2% in 26 cells on 222222, which had a limit of its own here for it, 7%, and by 5.1%
      // on 22222, whose rim is in sight at that zoom since the disc stands beside the controls, 16 Dec 2026)
      if (!(w.max <= (chart === 'klein' ? 0.08 : 0.05) && w.frames > 15)) rows.push(`${z.shown}, zooming ${way}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at} (${w.was} → ${w.is}), and ${w.over} cells in all above 5% in ${w.frames} frames`);
      if (w.painters.length !== many) rows.push(`${z.shown}, zooming ${way} from ${((way === 'in' ? 0.85 : 1.15) * at).toFixed(2)}: ${w.painters.join(' and ')} painted, where ${many === 1 ? 'one painter has every zoom' : 'the painters were to change'}`);
    }
  }
  // (stones and figures are laid by the same list, and ended in the same ring: Pebbles changed by 14.7% in 230 cells on 222222, and by 9.4% on 3333. And on a light ground the ring stood out more: the bands of
  // 222222, 22222 and 3333 changed by 14 to 16%, and by 5 to 9% since. The Pebbles of 222222 read 4.5 to 5.1% in four runs, as the pictures of the sweep fall)
  const more = [], light = [];
  for (const [sig, at, print] of [['222222', 1.25, 'pebbles'], ['3333', 1.83, 'pebbles'], ['222222', 1.25, 'drops']]) more.push([`${sig} ${print}`, await over(page, sig, at, 'disc', `print=${print}`)]);
  await ctx.close();
  const { ctx: day, page: dayPage } = await stepped('k=oo&print=chain&marks=0&theme=light', 'ipad-chrome');
  for (const [sig, at] of [['222222', 1.25], ['22222', 2], ['3333', 1.83]]) light.push([sig, await over(dayPage, sig, at, 'disc', 'print=chain&theme=light')]);
  await day.close();
  const both = (list) => list.map(([what, z]) => `${what} ${pct(z.in.max)}/${pct(z.out.max)}`).join('; '), within = (list, most) => list.every(([, z]) => ['in', 'out'].every((way) => z[way].max <= most && z[way].frames > 15 && z[way].painters.length === 2));
  ok(rows.length === 0 && said.length === 11, 'on seven surfaces on the disc and two on Klein\'s chart, by hundredths past the zoom where the painters change, in and out, and on two that have one painter at every zoom: no cell of 8 px changes its light by more than 5% beyond the zoom itself (8% on Klein\'s chart)',
    rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
  ok(within(more, 0.06), 'and so with stones and figures on the disc, Pebbles and Drops: no cell changes its light by more than 6%', `(the worst cell, in/out: ${both(more)})`);
  ok(within(light, 0.1), 'and on a light ground the bands by no more than 10%', `(the worst cell, in/out: ${both(light)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
