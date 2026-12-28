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
  // On Sun 27 Dec 2026 came what is laid by the same two painters beside Voronoi, and what either has beside its bands:
  //   by the disc's rim the strands' painter's list ends seven pixels short, and its ground was bare there: the disc's outline came and went with it, by 7.2% in 26 cells on 222222, which had a limit of its own here for it, and by 14.7%
  //     in 230 in the Pebbles, on a light ground by 14 to 16%. Both have the print's own light there now, src/chain-gl-rim.js;
  //   the Pebbles' thin rims were 1 to 2 px apart in the two on the disc and 2 to 7 on Klein's chart, and by day the thin lines round stones and figures came out all over the picture in one step, by up to 19%;
  //   beside a funnel's tint the atlas's own bands looked out from under thinner ones, 11% in 40 cells of `of`, and the line at its waist was three times as wide beside the Pebbles on Klein's chart: src/domain-gl.js, goesOver.
  //   What is left: by the rim the one painter lets the small stones go and keeps those at a cusp and round an open end, and the other can only pale them all alike, by as much: 6% in eight cells of ∗23∞, and 8% in 51 before. By day, where a
  //     stone stands out three times as much, 20% in 260 cells of 23∞, and 29% in 1,800 before.
  // On Mon 28 Dec 2026 came the size of the screen: at his laptop's the painters of 222222 changed at 1.02 times, where the bands had no way to go by from zoom 1 on, and all of them were nearly twice as wide in the next picture. They change
  // at 1.2 times at the soonest now: src/domain-cell.js, bearsTo)
  const SIZES = [['222222', 1.25, 'disc'], ['o33', 1.28, 'disc'], ['o22', 1.4, 'disc'], ['3333', 1.83, 'disc'], ['22222', 2, 'disc'], ['*22222', 2.61, 'disc'], ['335', 3.31, 'disc'], ['o22', 1.4, 'klein'], ['3333', 1.83, 'klein'], ['oo', 1.32, 'disc', 1], ['off', 1.32, 'disc', 1]];
  const FIGURES = [['222222', 1.25, 'disc'], ['3333', 1.83, 'disc'], ['3333', 1.83, 'klein']], DAY = [['222222', 1.25, 'disc'], ['22222', 2, 'disc'], ['3333', 1.83, 'disc']];
  const ENDS = [['23f', 1.3, 'disc'], ['22f', 1.3, 'disc'], ['of', 1.2, 'disc'], ['23f', 1.3, 'klein'], ['*23i', 1.3, 'disc']];
  const DAY_ENDS = [['23f', 1.3, 'disc'], ['23i', 1.3, 'disc'], ['3333', 1.83, 'klein']], LAPTOP = [['222222', 1.2, 'disc'], ['o33', 1.2, 'disc'], ['23f', 1.2, 'disc']];
  /** Those zooms in one print, in and out: what is wrong, and the worst cell of each. */
  const across = async (page, print, views, { most = () => 0.05, theme = 'dark' } = {}) => {
    const rows = [], said = [];
    for (const [sig, at, chart, many = 2] of views) {
      const z = await page.evaluate(async ({ hash, at }) => {
        const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe();
        return { in: await window.__drive.zoom(0.85 * at, 1.15 * at, 24, 5), out: await window.__drive.zoom(1.15 * at, 0.85 * at, 24, 5), shown: [window.orbiflow.state().sig, window.orbiflow.state().chart, window.orbiflow.state().print].join(' ') };
      }, { hash: `k=${sig}&chart=${chart}&print=${print}&marks=0&dec=0&theme=${theme}`, at });
      said.push(`${sig} ${chart} ${pct(z.in.max)}/${pct(z.out.max)}`);
      for (const way of ['in', 'out']) {
        const w = z[way], row = `${z.shown}, zooming ${way}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at} (${w.was} → ${w.is}), and ${w.over} cells in all above 5% in ${w.frames} frames`;
        if (!(w.max <= most(chart) && w.frames > 15)) rows.push(row);
        if (w.painters.length !== many) rows.push(`${z.shown}, zooming ${way} from ${((way === 'in' ? 0.85 : 1.15) * at).toFixed(2)}: ${w.painters.join(' and ')} painted, where ${many === 1 ? 'one painter has every zoom' : 'the painters were to change'}`);
      }
    }
    return { rows, said };
  };
  const { ctx, page } = await stepped('k=oo&print=chain&marks=0', 'ipad-chrome');
  const { rows, said } = await across(page, 'chain', SIZES, { most: (chart) => (chart === 'klein' ? 0.08 : 0.05) }), stones = await across(page, 'pebbles', SIZES), figures = await across(page, 'drops', FIGURES);
  const ends = [await across(page, 'chain', ENDS), await across(page, 'pebbles', ENDS, { most: () => 0.07 })];
  await ctx.close();
  const { ctx: day, page: dayPage } = await stepped('k=oo&print=chain&marks=0&theme=light', 'ipad-chrome'), byDay = (most) => ({ theme: 'light', most: () => most });
  const light = [await across(dayPage, 'chain', DAY, byDay(0.1)), await across(dayPage, 'pebbles', DAY, byDay(0.12)), await across(dayPage, 'drops', DAY.slice(0, 1), byDay(0.12))], dayEnds = [await across(dayPage, 'pebbles', DAY_ENDS, byDay(0.24))];
  await day.close();
  const { ctx: wide, page: widePage } = await stepped('k=oo&print=chain&marks=0', 'laptop'), large = [await across(widePage, 'chain', LAPTOP)];
  await wide.close();
  const all = (list, n) => list.every((x) => x.rows.length === 0) && list.reduce((sum, x) => sum + x.said.length, 0) === n, told = (list, names) => { const left = list.flatMap((x) => x.rows); return left.length ? left.join('; ') : `(the worst cell, in/out: ${list.map((x, i) => `${names[i]} ${x.said.join('; ')}`).join('; ')})`; };
  ok(rows.length === 0 && said.length === 11, 'on seven surfaces on the disc and two on Klein\'s chart, by hundredths past the zoom where the painters change, in and out, and on two that have one painter at every zoom: no cell of 8 px changes its light by more than 5% beyond the zoom itself (8% on Klein\'s chart)',
    rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
  ok(all([stones, figures], 14), 'and so with stones and figures, Pebbles and Drops: no cell changes its light by more than 5%, and their thin rims are as wide after it as before', told([stones, figures], ['Pebbles', 'Drops']));
  ok(all(ends, 10), 'nor in either print beside a funnel\'s tint and a cusp, on the disc and on Klein\'s chart: the bands by no more than 5%, the stones by 7%', told(ends, ['Voronoi', 'Pebbles']));
  ok(all(light, 7), 'and on a light ground the bands by no more than 10%, the stones and the figures by 12%, whose thin lines came out all over the picture in one step', told(light, ['Voronoi', 'Pebbles', 'Drops']));
  ok(all(dayEnds, 3), 'there the stones beside a funnel and a cusp and on Klein\'s chart change in the last pixels by the rim, by no more than 24%', told(dayEnds, ['Pebbles']));
  ok(all(large, 3), 'and at his laptop\'s size, where the atlas is as good as worn at zoom 1, the bands change by no more than 5% too', told(large, ['Voronoi']));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 110);
