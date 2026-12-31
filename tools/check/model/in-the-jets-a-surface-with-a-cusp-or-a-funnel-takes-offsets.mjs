import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { jetsReady as ready, saidOf as say, pressKey as press, filmLaw as film } from '../helpers/time-color-film.mjs';

section('his note of Fri 11 Dec 2026, 22:46, from the iPad ("I\'m trying to do the time plus color modifications for the two three infinity, and it says not yet implemented. implement this functionality"): in the Jets a surface with a cusp or a funnel takes offsets in time and of the colours from the card as any other does, its film has the law of the assignment, its address opens on it, and an assignment too large for the fluid is refused by itself', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'dark' };
  // ---- the card, from his own view of 23∞ to a surface with three funnels: the keys pressed, and what must come of them.
  // [name, address, count of parts and its number, generator and part pressed, the text, copies, the generator's cost in periods, reach]
  const HIS = 'k=23i&p=012&c=&print=jets&eye=0.08_-0.357_1_-2.993', off = [], laws = [], rounds = [], said = [];
  const cases = [
    ['23∞, his view, half a period on the half turn', HIS, ['m', 2], [1, 1], 't2.0.1', 2, 1 / 2, 1.6],
    ['23∞, a third of a period on the turn of three', HIS, ['m', 3], [0, 1], 't3.1.0', 3, 1 / 3, 1.6],
    ['23∞ in three colours', HIS, ['n', 3], [0, 1], 'c3.1.0', 3, 0, 1.6],
    ['∗23∞, half a period on a mirror', 'k=*23i&print=jets', ['m', 2], [0, 1], 't2.1.0.0', 2, 1 / 2, 1.6],
    ['23 with a funnel, half a period on the half turn', 'k=23f&print=jets', ['m', 2], [1, 1], 't2.0.1', 2, 1 / 2, 1.6],
    ['three funnels, half a period on the slide along one', 'k=fff&print=jets', ['m', 2], [0, 1], 't2.1.0', 2, 1 / 2, 2.6],
    // (three copies are too large for the grid, and each time has a sheet of the fluid's pictures: src/fluid-sheets.js, since Mon 28 Dec 2026)
    ['three funnels, a third of a period on that slide', 'k=fff&print=jets', ['m', 3], [0, 1], 't3.1.0', 3, 1 / 3, 2.6],
  ];
  for (const [name, hash, [count, parts], [gen, val], text, copies, cost, reach] of cases) {
    const { ctx, page } = await openBare(ipad, hash);
    await ready(page); await rest(page);
    await page.evaluate((tab) => window.orbiflow.tcCard(tab), count === 'n' ? 'color' : 'time'); await waitFrames(page, 8);
    const before = await say(page);
    await press(page, count, null, parts);
    await press(page, count === 'n' ? 'col' : 'time', gen, val);
    await page.waitForFunction((n) => window.orbiflow.tc().index === n, copies, { timeout: 6000 }).catch(() => null);
    await waitFrames(page, 6);
    const now = await say(page);
    if (!(before.look && before.offers > 0 && !/Not yet/.test(before.words) && now.text === text && now.index === copies && !now.problem && now.jets % copies === 0 && now.jets >= 2 * copies && new RegExp('(^|&)tc=' + text.replace(/\./g, '\\.') + '(&|$)').test(now.address))) {
      off.push(`${name}: the card ${before.look ? 'open' : 'shut'}, ${before.offers} keys to press${/Not yet[^.]*\./.test(before.words) ? ', "' + before.words.match(/Not yet[^.]*\./)[0] + '"' : ''}; then "${now.text}", ${now.index} copies of ${copies}, ${now.jets} jets, "${now.problem}", ${now.address}`);
    }
    const f = now.index === copies ? await film(page, gen, cost, reach) : { law: 999, moments: 1, places: 0 };
    said.push(`${name}: ${f.law.toFixed(1)} against ${f.moments.toFixed(1)} at ${f.places} places`);
    if (!(f.places >= 150 && f.moments > 4 && f.law < 0.4 * f.moments)) laws.push(said[said.length - 1]);
    await ctx.close();
    // the address it wrote, opened anew
    const { ctx: c2, page: again } = await openBare(ipad, now.address.replace(/^.*#/, ''));
    await ready(again);
    const back = await say(again);
    if (!(back.text === text && back.index === copies && !back.problem)) rounds.push(`${name}: ${now.address} opened on "${back.text}", ${back.index} copies, "${back.problem}"`);
    await c2.close();
  }
  ok(!off.length, `the card offers its keys on ${cases.length} surfaces and settings of the class, his own view of 23∞ first, and a press on one lays the copies and writes the address: ${cases.map((c) => c[4]).join(', ')}`, off.join(' || ') || `(${cases.length} of ${cases.length})`);
  ok(!laws.length, 'the film has the assignment\'s law: the picture where the generator carries a place is the picture at that place as much of the period earlier as the generator costs, or at once in another ink as strong, to less than four tenths of what lies between two such moments, or places', `(${said.join('; ')})`);
  ok(!rounds.length, 'each address it wrote opens on the same assignment', rounds.join(' || ') || `(${cases.length} of ${cases.length})`);

  // ---- an assignment whose piece the fluid's grid cannot hold is refused, and says so for itself alone: since Mon 28 Dec 2026 one that turns time round (tc-inks.js, canHaveSheets)
  {
    const { ctx, page } = await openBare(ipad, 'k=off&print=jets&tc=t2.r0.0.0');
    await ready(page); await rest(page);
    const no = await say(page);
    await page.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(page, 8);
    const open = await say(page);
    await page.tap('#tc-pop [data-act="none"]'); await waitFrames(page, 8);
    await press(page, 'm', null, 2);
    await press(page, 'time', 0, 1);
    await page.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 6000 }).catch(() => null);
    const yes = await say(page);
    ok(no.index === 1 && no.problem === 'The piece of surface that 2 copies make is too large for the fluid.' && open.words.includes(no.problem) && open.offers > 0 && yes.index === 2 && yes.text === 't2.1.0.0' && !yes.problem,
      'a handle and two funnels with time turned round on a slide: the card says that this piece of two copies is too large for the fluid, and half a period on the same surface is taken', `("${no.problem}", ${no.index} copy; ${open.offers} keys; cleared, then ${yes.text}, ${yes.index} copies "${yes.problem}")`);
    await ctx.close();
  }
  // (a third is no number of halves. Until Sat 19 Dec 2026 another count threw such an offset away; at his word of that day, "losing time offsets and constraints being silently ignored", it stays, the card says so, and Clear is what
  //  puts it down)
  {
    const { ctx, page } = await openBare(ipad, 'k=fff&print=jets&tc=t3.1.0');
    await ready(page); await rest(page);
    await page.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(page, 8);
    await press(page, 'm', null, 2);
    const kept = await say(page);
    ok(kept.text === 't3.1.0' && kept.index === 3 && /No solution with these offsets in 2 parts\. Clear Time first/.test(kept.words), 'three funnels with a third of a period on a slide, and two parts pressed on it: the offset stays, and the card says that it is no number of halves', `(${kept.text}, ${kept.index} copies, "${(/No solution[^.]*\.[^.]*\./.exec(kept.words) || ['nothing said'])[0]}")`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 5);
