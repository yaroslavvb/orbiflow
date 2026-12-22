import { section, errors, ok } from '../harness.mjs';
import { HIS_OO } from '../helpers/his-oo.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Fri 11 Dec 2026, 22:04, from the iPad, with Decompose on ("If I zoom out, the, the outline of the thing just appears and disappears"), and of Tue 8 Dec, 12:40 ("When it stops scrolling ... the thickness jumps"): with the scissors out, with something chosen, and with rungs or a ring\'s number among the marks, the picture a hand leaves is the picture it had', async () => {
  const err0 = errors.length, rows = [], said = [];
  // (his episode of that minute says Decompose was on, as it is on every address with cuts in it. The still picture is then
  // the other painter's at every zoom; until Sun 13 Dec 2026 the folding painter drew the moving one, so that every start
  // and every stop changed the bands' thickness, the faint outlines and the copies at the rim, and what was chosen had its
  // lit outline only while nothing moved. A name that comes in at rest is all that may change: a label's squares)
  const { ctx, page } = await stepped('k=3333&print=chain&marks=0', 'ipad-chrome'), views = [
    ['his own view', `${HIS_OO}&chart=disc&print=scrolls&marks=0`], ['his own view, zoomed out to 1.2', `${HIS_OO}&chart=disc&print=scrolls&marks=0`, { zoom: 1.2 }], ['his own view, a handle\'s end chosen', `${HIS_OO}&chart=disc&print=scrolls&marks=0`, { pick: 0 }]];
  for (const print of ['chain', 'drops', 'pebbles']) for (const chart of ['disc', 'klein', 'uhp']) views.push([`Decompose on`, `k=3333&chart=${chart}&print=${print}&marks=0&dec=1`]);
  views.push(['a cone point chosen', 'k=3333&chart=disc&print=chain&marks=0&dec=1', { pick: 0 }], ['a cone point chosen', 'k=3333&chart=uhp&print=pinwheels&marks=0&dec=1', { pick: 1 }], ['Decompose on, with the marks', 'k=*2345&chart=disc&print=chain&marks=1&dec=1'],
    ['Decompose on', 'k=632&print=chain&marks=1&dec=1'], ['a waist\'s rungs', 'k=ff&chart=disc&print=chain&marks=1&dec=0'], ['a ring\'s number', 'k=2(13)(13)&chart=disc&print=chain&marks=1&dec=0'], ['a funnel, in the half-plane', 'k=fff&chart=uhp&print=scrolls&marks=0&dec=0']);
  // (a check written ahead of its mend, so it stands by itself: the ring of an order of 10 or more is a small gray one while
  // the hand moves the picture, and a white one twice as large with the number in it when it stops. The folding painter,
  // which draws both pictures there, has the small one in its picture of one piece, and the pane lays the other over it at
  // rest alone: plan-pattern.js, ringsAtRest)
  const ahead = [];
  for (const [what, hash, o] of views) {
    const shown = await standAt(page, hash, o), w = await page.evaluate(() => window.__drive.stop());
    said.push(`${shown}, ${what}: ${w.cells}`);
    if (!(w.cells <= 40 && w.frames === 40)) (what === 'a ring\'s number' ? ahead : rows).push(`${shown}, ${what}: ${w.cells} cells, the worst (${w.eye.max.toFixed(0)} apart) at (${w.eye.x}, ${w.eye.y}) ${w.eye.at} frames after the hand stopped; by the painters ${w.was} → ${w.is}`);
  }
  await ctx.close();
  ok(rows.length === 0 && said.length === views.length, `the hand stops, stays and lets go, in ${views.length - 1} views, with Decompose on, something chosen or rungs among the marks: in no frame do more than 40 cells of 8 px, a name's label, change to an eye (4 in CIELAB)`,
    rows.length ? rows.join('; ') : `(the most cells in a frame: ${said.join('; ')})`);
  ok(ahead.length === 0, 'the same where the ring of a mark has a number in it: the ring stands while the hand moves the picture as it does at rest', ahead.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
