import { section, errors, ok, open, rest, waitFrames } from '../harness.mjs';
import { apart, isSame, isUp, load, seenIn, shut, take, to } from '../helpers/opens.mjs';

// One of his complaints of old, over and over: the pattern on the shape is not the one that unfolds. On Thu 24 Dec 2026 a reader found three of the kind. With the scissors on, or put away again, a plate of
// mirrors stood under Plain in sand, its inside, and turned teal as the play began. A surface with one side changed its colour over a quarter to nearly all of itself in the first third of a second. And the
// Pebbles that the scissors bring stayed on the figure when they were put away, and gave way to the Quotient at the press.
// (src/open-shape.js, sideOf; src/open-faces.js; src/page-print.js, syncTorus)
section('what stands on the figure is what opens: under Plain a shut shape is teal wherever it is looked at, a plate under the scissors and a surface with one side too, and stays so as it begins to open; and the print that the scissors brought opens, and folds up again', async () => {
  const err0 = errors.length, { ctx, page: P } = await open({ viewport: { width: 640, height: 760 }, colorScheme: 'dark' }, 'k=*2223&tab=surface&coat=plane', true, true);
  const pct = (v) => Math.round(100 * v), scissors = async (on) => { await P.evaluate((on) => window.orbiflow.setDecompose(on), on); await rest(P); await waitFrames(P, 6); };
  // -- the plates that the scissors have a shape for: with them on, and put away
  const sand = [], said = [];
  for (const sig of ['*2223', '*22222', '*iiii', '2*ii', '*642', '4*3', '3333']) {
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface&coat=plane&dec=1`);
    // (the shape that is cut is made a little at a time, and the page's own bare figure stands there meanwhile)
    const cut = await P.waitForFunction(() => { const own = window.orbiflow.stage.pose?.named; return !!(own && own.marks && own.shade); }, null, { timeout: 30000 }).then(() => true, () => false);
    await rest(P); await waitFrames(P, 6);
    await take(P, 'closed', false); const on = await seenIn(P, 'closed');
    await scissors(false); await take(P, 'closed', false); const off = await seenIn(P, 'closed');
    // (what is not teal of it is the red of its mirrors' rails, a quarter of the narrowest. In its inside's colour it had none)
    if (!(cut && on.share > 0.01 && Math.min(on.teal, off.teal) > 0.6)) sand.push(`${sig}: ${cut ? '' : 'no cut shape came, '}${pct(on.teal)} in a hundred teal with the scissors on, ${pct(off.teal)} with them away`);
    said.push(`${sig} ${pct(on.teal)}, ${pct(off.teal)}`);
  }
  ok(sand.length === 0, 'under Plain the scissors\' shape shows its outside, teal, on four plates of mirrors, on ∗642 and 4∗3, and on the ball 3333; and so does what stands there when they are put away', sand.length ? sand.join('; ') : `(teal in a hundred: ${said.join('; ')})`);
  // -- the first hundredths of the way, before anything has moved far: no colour turns
  const turns = [], firsts = [];
  for (const [sig, least] of [['*2223', 0.9], ['ix', 0.9], ['xxx', 0.75], ['xx', 0.75], ['x', 0.75], ['2x', 0.75]]) {
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface&coat=plane&dec=0`); await rest(P);
    await take(P, 'closed', false); const whole = await seenIn(P, 'closed');
    await P.evaluate(() => window.orbiflow.unfold.open(0));
    if (!(await isUp(P))) { turns.push(`${sig}: the view did not open`); continue; }
    const by = [];
    for (const j of [0.004, 0.012, 0.03]) { await to(P, j); await take(P, 'now', false); by.push((await seenIn(P, 'now')).teal / whole.teal); }
    await to(P, 0.005); await take(P, 'before', false); await to(P, 0.01); await take(P, 'after', false);
    const d = await apart(P, 'before', 'after');
    if (!(Math.min(...by) > least && d.mean < 2)) turns.push(`${sig}: of its teal ${by.map(pct).join(', ')} in a hundred are left at .004, .012 and .03 of the way; ${d.mean.toFixed(1)} of 255 between .005 and .01`);
    firsts.push(`${sig} ${by.map(pct).join(', ')}`);
    await shut(P);
  }
  ok(turns.length === 0, 'as ∗2223, ∞×, ×××, ××, × and 2× begin to open they keep the colour that they stood there in: the cut comes up, and what it opens on', turns.length ? turns.join('; ') : `(of the teal of the shut figure, in a hundred, at .004, .012 and .03 of the way: ${firsts.join('; ')})`);
  // -- the print that the scissors brought
  const state = () => P.evaluate(() => { const s = window.orbiflow.state(); return { print: s.print, torus: document.getElementById('work').dataset.torus }; });
  await load(P, 'k=3333&tab=surface'); await rest(P);
  const own = await state();
  await scissors(true); const cut = await state();
  await scissors(false); const away = await state();
  await take(P, 'closed');
  await P.evaluate(() => window.orbiflow.unfold.open(0)); await isUp(P); await waitFrames(P, 6);
  await take(P, 'press');
  const pressed = await state(), same = await apart(P, 'closed', 'press');
  await to(P, 1); await P.waitForTimeout(600); const end = await state();
  await to(P, 0.5, 6); const back = await state();
  await shut(P); const again = await state();
  ok(own.print === 'quotient' && cut.print === 'pebbles' && [away, pressed, back, again].every((s) => s.print === 'pebbles' && s.torus === 'paint') && end.print === 'pebbles' && end.torus === 'tiled' && isSame(same),
    '3333 wears the Quotient; the scissors bring the Pebbles, which stay for a look when they are put away; and it is the Pebbles that open, to the pattern and back', `(${[own, cut, away, pressed, end, back, again].map((s) => s.print).join(', ')}; ${same.mean.toFixed(2)} of 255 at the press)`);
  // (and from Plain, which the scissors take off as they come: his note of Mon 14 Dec 2026, 10:03. It was the Quotient that opened there, too)
  await load(P, 'k=3333&tab=surface&coat=plane'); await rest(P);
  const bare = [await state()];
  for (const on of [true, false]) { await scissors(on); bare.push(await state()); }
  await take(P, 'closed'); await P.evaluate(() => window.orbiflow.unfold.open(0)); await isUp(P); await waitFrames(P, 6); await take(P, 'press'); bare.push(await state());
  const alike = await apart(P, 'closed', 'press');
  ok(bare[0].torus === 'plane' && bare.slice(1).every((s) => s.torus === 'paint' && s.print === bare[1].print) && isSame(alike), 'and from Plain the figure opens in the print that the scissors have left on it', `(${bare.map((s) => (s.torus === 'plane' ? 'Plain' : s.print)).join(', ')}; ${alike.mean.toFixed(2)} of 255 at the press)`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
  await ctx.close();
}, 45);
