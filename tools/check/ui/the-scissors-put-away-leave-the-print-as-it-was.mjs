import { section, ok, open, rest, waitFrames } from '../harness.mjs';
import { lookAt, lookedApart } from '../helpers/cut-shape.mjs';

const DESK = { viewport: { width: 1440, height: 900 } };

// His ask of Wed 23 Dec 2026, 22:45: "Basically, I kind of want more consistency." The surface looks the same before the scissors and after them.
// With the scissors on the Pattern is in sight as the small pane, and its lines are thicker there on purpose (src/torus-print.js, penOf). The figure at rest is read off several sharp pictures of the
// print (src/fine-coat.js), and until Thu 24 Dec 2026 those that had been painted under the scissors stayed on it when they were put away: its bands were a third wider, 13 to 15 % of the figure in
// another colour, until the Pattern had been in front once.
section('the scissors put away leave the print of the Surface as wide as it was', async () => {
  const said = [], far = [];
  for (const sig of ['o33', '333*', '23f']) {
    const { ctx, page } = await open(DESK, `k=${sig}&tab=surface&print=chain`, true, true);
    /** The figure stands in its frame, and is read off all of its sharp pictures. */
    const sharp = async () => {
      await rest(page); await waitFrames(page, 6); await page.waitForTimeout(400);
      await page.waitForFunction(() => { const c = window.orbiflow.motion.coat(); return c.on && c.pictures > 0 && c.painted === c.pictures && !window.orbiflow.stage.loopState(performance.now()).animating; }, null, { timeout: 30000 });
    };
    await sharp();
    const eye = await page.evaluate(() => ({ ...window.orbiflow.stage.view }));
    await lookAt(page, 'before');
    for (const on of [true, false]) { await page.evaluate((on) => window.orbiflow.setDecompose(on), on); await sharp(); }
    await page.evaluate((v) => { window.orbiflow.stage.view = v; }, eye); await lookAt(page, 'after');
    const off = await lookedApart(page, 'before', 'after');
    said.push(`${sig} ${(100 * off).toFixed(2)}%`); if (!(off < 0.02)) far.push(sig);
    await ctx.close();
  }
  ok(!far.length, 'the Chain on o33, 333∗ and 23f, the scissors on and off again: under two hundredths of the figure is another colour', `(${said.join(', ')})`);
}, 3);
