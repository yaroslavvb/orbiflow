import { section, errors, ok } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Fri 11 Dec 2026, 22:04, from the iPad ("the outline of the thing just appears and disappears"), at the iPad\'s size: the disc and Klein\'s chart change their painter at a zoom of each surface\'s own, and Voronoi\'s bands are as thick after it as before', async () => {
  const err0 = errors.length;
  // (the folding painter's atlas bears a zoom by the size of the surface's domain: 1.25 for 222222, 3.3 for 335, at this
  // size. The zooms here go by it on either side; the section says so if one no longer does. A domain of each size, a
  // mirror, handles.
  // Since Sat 12 Dec 2026 a surface with a still larger domain, oo and off here, has one painter at every zoom: domain-bake.js,
  // farTexels. With the scissors on every surface that has been cut has one painter too, so they are off here.
  // On Sun 27 Dec 2026 came the Pebbles, whose thin rims were 1 to 2 px apart in the two painters on the disc and 2 to 7 on Klein's chart; and
  // the surfaces with a funnel, a cusp and a mirror up it. What was allowed here until then has gone: beside a funnel's tint the atlas's own bands looked out
  // from under thinner ones (13% in 79 cells of `of`), a band came to a point where it bends by the rim of Klein's chart, and the strands' painter
  // left the last five pixels by the rim of the disc darker: ten cells of 222222, a hundred of 3333's Pebbles)
  const SIZES = [['222222', 1.25, 'disc'], ['o33', 1.28, 'disc'], ['o22', 1.4, 'disc'], ['3333', 1.83, 'disc'], ['22222', 2, 'disc'], ['*22222', 2.61, 'disc'], ['335', 3.31, 'disc'], ['o22', 1.4, 'klein'], ['3333', 1.83, 'klein'], ['oo', 1.32, 'disc', 1], ['off', 1.32, 'disc', 1]];
  const ENDS = [['23f', 1.3, 'disc'], ['22f', 1.3, 'disc'], ['of', 1.14, 'disc'], ['23f', 1.3, 'klein'], ['*23i', 1.3, 'disc']];
  const { ctx, page } = await stepped('k=oo&print=chain&marks=0', 'ipad-chrome');
  const across = async (print, views) => {
    const rows = [], said = [], tight = [];
    for (const [sig, at, chart, many = 2] of views) {
      const z = await page.evaluate(async ({ hash, at }) => {
        const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe();
        return { in: await window.__drive.zoom(0.85 * at, 1.15 * at, 24, 5), out: await window.__drive.zoom(1.15 * at, 0.85 * at, 24, 5), shown: [window.orbiflow.state().sig, window.orbiflow.state().chart].join(' ') };
      }, { hash: `k=${sig}&chart=${chart}&print=${print}&marks=0&dec=0`, at });
      said.push(`${sig} ${chart} ${pct(z.in.max)}/${pct(z.out.max)}`);
      for (const way of ['in', 'out']) {
        const w = z[way];
        // (`tight`: where the first check still allows more)
        const isWide = print === 'chain' && views === SIZES && (chart === 'klein' || sig === '222222'), most = !isWide ? 0.05 : chart === 'klein' ? 0.08 : 0.07;
        if (isWide && !(w.max <= 0.05)) tight.push(`${z.shown}, zooming ${way}: ${pct(w.max)} at ${w.at} (${w.was} → ${w.is})`);
        if (!(w.max <= most && w.frames > 15)) rows.push(`${z.shown}, zooming ${way}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at} (${w.was} → ${w.is}), and ${w.over} cells in all above 5% in ${w.frames} frames`);
        if (w.painters.length !== many) rows.push(`${z.shown}, zooming ${way} from ${((way === 'in' ? 0.85 : 1.15) * at).toFixed(2)}: ${w.painters.join(' and ')} painted, where ${many === 1 ? 'one painter has every zoom' : 'the painters were to change'}`);
      }
    }
    return { rows, said, tight };
  };
  const { rows, said, tight } = await across('chain', SIZES), pebbles = await across('pebbles', SIZES), ends = [await across('chain', ENDS), await across('pebbles', ENDS)];
  await ctx.close();
  ok(rows.length === 0 && said.length === 11, 'on seven surfaces on the disc and two on Klein\'s chart, by hundredths past the zoom where the painters change, in and out, and on two that have one painter at every zoom: no cell of 8 px changes its light by more than 5% beyond the zoom itself (8% on Klein\'s chart, 7% at the rim of 222222)',
    rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
  ok(pebbles.rows.length === 0 && pebbles.said.length === 11, 'and so in the Pebbles, whose thin rims are as wide after it as before',
    pebbles.rows.length ? pebbles.rows.join('; ') : `(the worst cell, in/out: ${pebbles.said.join('; ')})`);
  const left = [...tight, ...ends.flatMap((x) => x.rows)];
  ok(left.length === 0 && ends.every((x) => x.said.length === ENDS.length), 'nor by more than 5% on Klein\'s chart, at the rim of 222222, and in either print beside a funnel\'s tint and a cusp',
    left.length ? left.join('; ') : `(the worst cell, in/out: Voronoi ${ends[0].said.join('; ')}; the Pebbles ${ends[1].said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 70);
