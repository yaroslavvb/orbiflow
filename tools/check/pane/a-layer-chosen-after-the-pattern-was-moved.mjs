import path from 'node:path';
import { errors, here, ok, section } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

const { PRINTS, isFlow } = await import(path.join(here, '..', 'src', 'print-kinds.js'));
/** The layers that stand still while the pattern does, so that two pictures of one can be laid one on the other. */
const STILL = PRINTS.filter((p) => !isFlow(p) && !['clocks', 'waves', 'draw'].includes(p));

// ---- Found Sat 2 Jan 2027, on the page that was live: the list of layers asks a surface whether it has the Triskele as the page opens, the print is made only as it is chosen, and the places of its eyes were those of the picture that the page had
// opened with. So after one drag in any other layer it came out in cut-off cells with black between them, on every hyperbolic surface, and stayed so. An address opens the surface anew, and had always been right. The class: every layer that stands
// still, chosen from the list once a hand has moved the pattern in another one, is the picture that its own address opens.
section('a layer that is chosen from the list after the pattern was dragged is the one that its address opens: every layer that stands still, on five hyperbolic surfaces', async () => {
  const err0 = errors.length, rows = [], said = [];
  for (const sig of ['3333', '*642', '237', '23∞', 'oo']) {
    const { ctx, page } = await stepped(`k=${sig}&print=chain&marks=0&dec=0`, 'laptop');
    const got = await page.evaluate(async (prints) => {
      const S = window.__step, K = window.__ink, f = window.orbiflow, out = [], stands = async () => { await S.pictured(); await S.frames(30); await S.made(); await S.frames(20); }, go = async (hash) => { location.hash = hash; await S.breathe(); await S.frames(10); await stands(); };
      await window.__drive.drag(26, 7); await stands();
      const was = [];
      for (const print of prints) {
        const line = document.querySelector(`.print-opt[data-print="${print}"]`); if (!line || line.hidden) continue;
        line.click(); await stands();
        was.push({ print, now: f.state().print, at: f.state().address, by: f.disc.renderPath(), picture: K.grab() });
      }
      await go('k=o&print=chain');
      for (const { print, now, at, by, picture } of was) { await go(at.split('#').pop()); const here = K.grab(), d = K.beyond(picture, here); out.push({ print, now, by, then: f.disc.renderPath(), same: f.state().address === at, max: d.max, over: d.over, cells: Math.round((here.w * here.h) / 64) }); }
      return out;
    }, STILL);
    await ctx.close();
    // (the line of the Weave brings the chainmail where a surface has it)
    for (const d of got) if (!(d.now === d.print || d.now === 'kagome') || !d.same || d.over > 0.002 * d.cells) rows.push(`${d.now} on ${sig} (${d.by}, ${d.then}): ${d.over} of ${d.cells} cells above 5% of white, the worst ${pct(d.max)}${d.same ? '' : ', at another address'}`);
    said.push(`${sig} ${got.length} layers, ${Math.max(...got.map((d) => d.over))} cells`);
  }
  ok(rows.length === 0 && said.length === 5, 'the picture after the press is the one that the address opens', rows.length ? rows.join('; ') : `(the most cells of 8 px that are above 5% of white apart: ${said.join(', ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 90);
