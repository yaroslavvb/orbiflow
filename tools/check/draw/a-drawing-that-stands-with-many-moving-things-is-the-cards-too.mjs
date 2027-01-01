import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { inkOfDrawing } from '../helpers/drawing-seen.mjs';
import { manyThings } from '../helpers/many-things.mjs';
import { patternShot, picturesBeside } from '../helpers/pictures-beside.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// ---- Draw while the pattern stands (QUEUE.md, item 27) ----
// The canvas painted the wheels, the balls and the rings copy by copy: 38 to 49 ms of script a picture for his drawing on
// ∗642 of Sat 19 Dec 2026, where a picture has 16.7, and half of that in motion, which the graphics card lays. Since Sun 27
// Dec 2026 it lays the picture that stands too, where much of it moves by itself (src/draw-view.js, layAtRest). Here: on each
// kind of surface that picture is the canvas's of the same moment, as it stands on the screen, with the mirrors' lines and the
// marks over it; one canvas has it and never two; the card's is made in less time; and a light drawing asks for no context.
section('Draw at rest: a drawing with many things that move is laid by the graphics card while the pattern stands, it is the canvas\'s picture on every kind of surface, and it takes less of the page\'s time (his drawing on ∗642 of Sat 19 Dec 2026 took 38 to 49 ms a picture)', async () => {
  const err0 = errors.length, device = pickDevices('laptop')[0];
  const up = (P) => P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 20000 });
  const said = (P) => P.evaluate(() => { const d = window.orbiflow.draw(); return { atRest: !!d.mesh.atRest, why: d.mesh.why, count: d.balls + d.prims, cards: document.querySelectorAll('canvas.clocks-gl').length, shown: [...document.querySelectorAll('canvas.clocks-gl')].filter((c) => !c.hidden).length, items: d.ui.items }; });
  /** The picture of one moment by the card ('auto') or by the canvas ('off'): what the page says of it, how much ink its canvases have, and the screen. */
  const still = async (P, way) => {
    await P.evaluate((w) => { const o = window.orbiflow; o.drawDo('mesh', w); o.draw(1.7); }, way); await waitFrames(P, 2);
    // (the canvas lays the strokes of a heavy drawing from tiles, as the card does, once it has the program for it, which is begun as it is first asked for: src/draw-tiles.js, tilePlan. Until then it lays them one by one, and on ∗632 in the projective chart that is a mean of 3.9 of 255 from
    // the card's picture, where that from tiles is 1.6. Until Thu 31 Dec 2026 the page kept those of a picture that was laid just before the program was there, src/draw-tile-gl.js, firstTile, and this failed in half of its runs on his laptop's chip)
    await P.evaluate(() => window.orbiflow.waitShaders());
    await P.evaluate(() => window.orbiflow.draw(1.7)); await waitFrames(P, 3);
    const own = await P.evaluate(() => { const c = document.getElementById('drawing'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 64) if (d[i] > 8) n++; return n; });
    return { ...await said(P), own, ink: await inkOfDrawing(P), shot: await patternShot(P) };
  };
  /** How long the page's script takes over a picture, ms: the middle one of thirty, while the things move. */
  const time = (P, way) => P.evaluate(async (w) => {
    const o = window.orbiflow, ms = [];
    o.drawDo('mesh', w); o.draw(null);
    for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); if (i >= 10) ms.push(o.draw().ms); }
    return ms.sort((a, b) => a - b)[15];
  }, way);
  const VIEWS = [['*237', ['disc', 'klein', 'log'], 'marks=1', {}], ['*642', ['disc'], 'marks=0&tc=c2.1.0.0', { alpha: 0.55 }], ['3333', ['disc'], 'marks=1', { cannons: 14 }], ['*632', ['plane', 'proj'], 'marks=1', { cannons: 14, balls: 12 }], ['632', ['riemann'], 'marks=1', { cannons: 14, balls: 12 }], ['*532', ['globe', 'stereo'], 'marks=1', { cannons: 14, balls: 12 }]];
  const apart = [], both = [], slow = [], rows = [];
  for (const [sig, charts, hash, many] of VIEWS) {
    const { ctx, page: P } = await openBare(contextOf(device), `k=${encodeURIComponent(sig)}&print=draw&${hash}&drawn=${manyThings(sig, many)}`);
    await up(P); await rest(P);
    for (const chart of charts) {
      await P.evaluate((c) => window.orbiflow.setChart(c), chart); await P.waitForTimeout(500); await rest(P);
      await P.waitForFunction(() => window.orbiflow.draw().mesh.atRest, null, { timeout: 8000 }).catch(() => null);
      const at = `${sig} ${chart}`, usual = await said(P), card = await still(P, 'auto'), canvas = await still(P, 'off'), d = await picturesBeside(P, card.shot, canvas.shot);
      rows.push({ at, usual, d });
      if (!(usual.atRest && card.atRest && !canvas.atRest && d.ink > 0.05 && d.block < 40 && d.mean < 2.5 && d.over < 0.03)) apart.push(`${at}: ${usual.atRest ? '' : `the canvas has it (${usual.count} dots and lines${usual.why ? `, ${usual.why}` : ''}), `}mean ${d.mean.toFixed(2)} of 255, a block of 8 by 8 at most ${d.block.toFixed(0)}, ${(100 * d.over).toFixed(2)} % of the pixels apart, ink ${(100 * d.ink).toFixed(0)} %`);
      if (!(card.shown === 1 && card.own === 0 && card.ink > 0 && canvas.shown === 0 && canvas.own > 0)) both.push(`${at}: by the card ${card.shown} of its canvases and ink at ${card.own} places of the other; by the canvas ${canvas.shown} and ${canvas.own}`);
      if (chart === charts[0] && sig[0] === '*' && sig !== '*532') { const b = await time(P, 'off'), a = await time(P, 'auto'); if (!(a < 0.75 * b)) slow.push(at); rows.at(-1).ms = [a, b]; }
      await P.evaluate(() => { window.orbiflow.drawDo('mesh', 'auto'); window.orbiflow.draw(null); });
    }
    await ctx.close();
  }
  const far = [...rows].sort((x, y) => y.d.block - x.d.block)[0], times = rows.filter((r) => r.ms).map((r) => `${r.at}, ${r.usual.count} dots and lines: ${r.ms.map((x) => x.toFixed(1)).join(' ms against ')}`).join('; ');
  ok(apart.length === 0 && rows.length === 10, 'the card\'s picture is the canvas\'s of the same moment, as it stands on the screen: in the disc, Klein\'s chart and the log-radial one with their mirrors and marks, in ink that lets the ground through and in two colours, in the plane, the projective chart and on Riemann\'s sphere, and on a ball in two charts',
    apart.slice(0, 5).join('; ') || `(${rows.length} views; the farthest: ${far.at}, a block of 8 by 8 pixels ${far.d.block.toFixed(0)} of 255, the mean ${far.d.mean.toFixed(2)}; ${Math.min(...rows.map((r) => r.usual.count))} dots and lines at the least)`);
  ok(both.length === 0, 'one canvas has the drawing at any time: the card\'s, with nothing on the other, or the print\'s own', both.slice(0, 4).join('; '));
  ok(slow.length === 0 && times, 'and the script of such a picture takes less than three quarters of what the canvas takes', `(${times})`);
  // -- a few things: the canvas's, and no context is opened for them
  {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=2222&print=draw&marks=0');
    await up(P); await rest(P); await P.waitForTimeout(1200);
    const few = await said(P);
    ok(!few.atRest && few.cards === 0 && few.count < 4000 && await inkOfDrawing(P) > 0, 'a drawing of a few things is the canvas\'s as before, and the page opens no context for it', `(2222 as it opens: ${few.count} dots and lines, ${few.cards} canvases of the card's)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);
