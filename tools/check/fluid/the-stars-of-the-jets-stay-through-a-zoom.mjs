import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { bareSwitch, fluidLight } from '../helpers/fluid-light.mjs';

const pct = (x) => `${(100 * x).toFixed(1)} %`, JETS = '&print=jets&marks=0&dec=0';

// ---- "At the end of a zoom home the Jets are 9 to 12 % darker in one picture" (QUEUE.md, item 62: counted by the page itself on 3333, ∗237 and ∗642). As the zoom's window is put away the ink goes back to a
// smaller grid, between a step of the fluid and its picture. Two things of the picture went by the grid until Sun 27 Dec 2026:
//   - the stars, the light of the sparks and the specks, were laid over the ink of the new grid by the next step only, so one picture had none;
//   - and how much of a pixel's light is the average of the ink's own, the brighter of the two where the ink is thin. A coarser grid had less of it, from that picture on.
section('as a zoom of the Jets comes home and their ink goes back to its smaller grid, the picture in which it does is as bright as the one before it', async () => {
  const err0 = errors.length, rows = [];
  // (a window of his in which the disc rests on the smaller grid, opened under a zoom, where it has the larger one. Each on a page of its own: of a surface that comes after another the program that brings the ink to a larger grid may still be in the making as it is
  // drawn first, and once the zoom's window lies over it the ink stays on the smaller one. Then nothing changes at home, and nothing is asked here: so it was with ∗237 on both Apple cards until Thu 31 Dec 2026, and on no other)
  for (const [name, sig] of [['3333', '3333'], ['∗237', '*237'], ['∗642', '*642']]) {
    const { ctx, page } = await stepped(`k=${sig}${JETS}&z=2.4`, 'laptop-frame-wide');
    try {
      await page.evaluate(fluidLight);
      rows.push({ name, ...await page.evaluate(async () => {
        const S = window.__step, o = window.orbiflow, F = window.__fluid, seen = [], note = async (act = null) => { await S.frame(act); seen.push({ light: F.light(), grid: o.fluid().dyeRes }); };
        for (let i = 0; i < 60 && o.state().zoom > 1.02; i++) await S.frame(() => F.turn(5));
        for (let i = 0; i < 80; i++) await note();
        const at = seen.map((s, i) => i).filter((i) => i && seen[i].grid !== seen[i - 1].grid);
        return { grids: at.map((i) => `${seen[i - 1].grid} to ${seen[i].grid}`), by: at.map((i) => seen[i].light / seen[i - 1].light - 1), next: at.map((i) => seen[i + 1].light / seen[i].light - 1) };
      }) });
    } finally { await ctx.close(); }
  }
  const say = (r) => `${r.name}: ${r.grids.map((g, i) => `${g}, ${pct(r.by[i])}, and the next ${pct(r.next[i])}`).join('; ') || 'one grid'}`;
  // (3333 rests on the larger grid in this window since the same day, for the ink goes by what the view shows: it has one all the way. The two of small tiles go from the one to the other)
  ok(rows.length === 3 && rows.every((r) => (r.name === '3333' ? ['', '1024 to 512'] : ['1024 to 512']).includes(r.grids.join())), 'the ink goes to a coarser grid as the zoom comes home, where it rests on one', rows.map(say).join(' | '));
  // (before: 9.2, 5.8 and 13.1 % darker, and 1 to 2 % brighter again in the next, which had its stars)
  ok(rows.length === 3 && rows.every((r) => [...r.by, ...r.next].every((x) => Math.abs(x) < 0.025)), 'and neither that picture nor the next has another light, to 2.5 in a hundred', rows.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);

// ---- The finer window that a zoom opens steps ink alone. On the hyperbolic plane the stars are laid over it since 15 December. On a flat surface they went out as it came in, from 1.25 times on, and stayed out for
// as long as it stood (what the entry of his note of Sun 20 Dec 2026, 12:03, left open).
section('over the finer window that a zoom opens on a flat surface the stars of the Jets stand where they stand on the piece, as bright, in every chart and on every kind of piece', async () => {
  const err0 = errors.length, rows = [];
  for (const [device, views] of [['laptop', [['632', 2.4], ['442&chart=proj', 2.4], ['2222&chart=riemann', 3], ['*632', 6], ['22i', 3], ['22i&chart=ring', 1.5], ['5.', 3]]], ['pixel-10', [['632', 3]]]]) {
    const { ctx, page } = await stepped(`k=${views[0][0]}${JETS}`, device, [bareSwitch]);
    try {
      await page.evaluate(fluidLight);
      for (const [sig, z] of views) rows.push({ name: `${sig.replace('&chart=', ', ')} at ${z}, ${device}`, ...await page.evaluate(async ([address, z]) => {
        const S = window.__step, o = window.orbiflow, F = window.__fluid; if (window.location.hash !== `#${address}`) await F.go(address);
        o.setZoom(z, true); await S.frames(80);
        // (one moment, drawn with the window and without: then the stars are those of the piece's own ink)
        const open = !!o.fluid().zoomActive, over = F.stars(); window.__bare = true; const own = F.stars(); window.__bare = false;
        let same = 0, all = 0; for (let i = 0; i < own.map.length; i++) { same += Math.min(own.map[i], over.map[i]); all += own.map[i]; } return { open, stars: own.mean, light: over.mean / own.mean, same: same / all };
      }, [`k=${sig}${JETS}`, z]) });
    } finally { await ctx.close(); }
  }
  const say = (r) => `${r.name}: ${pct(r.light)} of their light, ${pct(r.same)} of it at the same places`;
  ok(rows.length === 8 && rows.every((r) => r.open && r.stars > 2e-5), 'every view has the window open, and stars', rows.map((r) => `${r.name}: ${r.open}, ${(1e3 * r.stars).toFixed(2)}`).join(' | '));
  // (before: none of it, and 74 % where the window covers a part of the projective disc. What a star adds goes by the ink under it, and that of the window has another edge: a spark that lay on a soft bright one stands
  // on the dark beside it. So a tenth less is as it should be, and a third less where sparks are thrown along the streams)
  ok(rows.length === 8 && rows.every((r) => r.light > 0.5 && r.light < 1.2 && r.same > 0.45), 'over the window the stars have the light that they have without it, at the same places', rows.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
