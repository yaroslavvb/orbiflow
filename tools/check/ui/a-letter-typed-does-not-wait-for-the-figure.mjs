import { section, errors, ok, openBare, rest } from '../harness.mjs';

// His ask of Wed 23 Dec 2026, 12:40: "problems with rendering speed, drops in frames, hitches". On the Surface's tab each letter waited until the figure of what then
// stood in the field was made: 348 ms on his phone for oooo, after those of o, oo and ooo on the way to it. (That the figure made in steps is the same one:
// test/figure-steps.test.js. This is the page itself.)
section('a letter typed on the Surface\'s tab does not wait for the figure: the surface before stands there in its own print until the new one is made', async () => {
  const err0 = errors.length, { ctx, page } = await openBare({ viewport: { width: 560, height: 640 }, colorScheme: 'dark' }, 'k=632&tab=surface');
  await rest(page);
  await page.evaluate(() => {
    const { stage, state } = window.orbiflow, field = document.getElementById('custom-in'), take = stage.setTorusUnfold;
    let print = null;
    stage.setTorusUnfold = (frame) => { print = frame && frame.shape && frame.shape.mesh; take(frame); };
    /** The letter that makes the field say `sig`, whose task ends here. -> is its figure still to be made? */
    window.__type = (sig) => { field.value = sig; field.dispatchEvent(new Event('input', { bubbles: true })); return state().settling; };
    /** The shape that stands in the Surface, and the sheet of the print it wears. */
    window.__stands = () => [stage.pose, print];
  });
  await page.evaluate(() => window.__type('442')); await rest(page);
  // (a figure of every kind: two and three holes, painted, a pillow of the disc and a flat one, a ball's, a flat plate)
  const wrong = await page.evaluate(async (KINDS) => {
    const frame = () => new Promise((f) => requestAnimationFrame(f)), out = [];
    for (const [sig, kind] of KINDS) {
      const was = window.__stands(), same = () => window.__stands().every((x, i) => x === was[i]);
      const waits = window.__type(sig), open = window.orbiflow.state().sig.replace(/∗/g, '*');
      let others = 0, pictures = 0;
      for (const end = performance.now() + 20000; window.orbiflow.state().settling && performance.now() < end; pictures++) { if (!same()) others++; await frame(); }
      for (let i = 0; i < 60 && window.__stands()[0].model !== kind; i++) await frame();
      const now = window.__stands();
      if (open !== sig || !waits || others || now[0].model !== kind || !now[1] || now[1] === was[1]) out.push(`${sig}: ${open} is open, ${waits ? `${others} of ${pictures} pictures of another figure` : 'the letter made the figure'}, then ${now[0].model}${now[1] && now[1] !== was[1] ? '' : ' without its print'}`);
    }
    return out;
  }, [['oo', 'double'], ['ooo', 'triple'], ['oooo', 'painted'], ['777', 'hyp-pillow'], ['2222', 'painted-flat'], ['*532', 'painted-round'], ['*333', 'painted-flat']]);
  ok(!wrong.length, 'seven surfaces typed, a figure of every kind: each is open when the letter\'s task ends, and its figure comes after, all at once', wrong.join(' | '));

  const at = await page.evaluate(() => {
    const O = window.orbiflow, out = [];
    for (const [what, sig, act] of [['the other tab and back', 'o333', () => { O.setMain('pattern'); O.setMain('surface'); }], ['Unfold', 'o444', () => { O.unfold.open(0); }]]) {
      const waits = window.__type(sig);
      act();
      if (!waits || O.state().settling) out.push(what);
    }
    return out;
  });
  ok(!at.length, 'pressed in the same moment, the other tab and Unfold have the whole figure', at.join(' | '));
  ok(errors.length === err0, 'nothing is thrown', errors.slice(err0).join(' | ').slice(0, 300));
  await ctx.close();
});
