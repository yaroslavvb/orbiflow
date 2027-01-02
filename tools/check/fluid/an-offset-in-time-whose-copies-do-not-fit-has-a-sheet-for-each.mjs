import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { putOn, filmLaw, underWindow, lengthSlid, overWalls } from '../helpers/time-color-film.mjs';

// With an offset in time the fluid keeps a copy of the surface for each time. Two copies of a surface with a handle reach out of its grid, and 577 of the 1,389 settings on the catalogue's surfaces were refused, all of them on ooo and most on oo, until Mon 28 Dec
// 2026. Now each copy has a sheet of the fluid's pictures to itself (src/fluid-sheets.js). Which settings have one, in plain Node: test/tc-inks.test.js and tc-cusp.test.js; and the programs held to the group: test/fluid-sheets.test.js. Here the picture is looked at.
const LAPTOP = pick('laptop')[0];
// [name, address, parts of the period, generator, the text, the kinds of copy]
const CASES = [
  ['oo, a third of a period on a handle', 'k=oo&print=jets', 3, 0, 't3.1.0.0.0', 3],
  // (with the pair in the middle that the handle belongs to, as ooo opened until Fri 1 Jan 2027: about its middle pair the handle carries few places to a place in sight)
  ['ooo, half a period on a handle', 'k=ooo&print=jets&v=0_-1.5707963268_0.5554884231_1.5707963268', 2, 0, 't2.1.0.0.0.0.0.0', 2],
  ['o33, a quarter of a period on a handle', 'k=o33&print=jets', 4, 1, 't4.0.1.0', 4],
];
// (and where a wall between two times is in sight from where the surface opens. On ooo one handle alone has hardly any there since Fri 1 Jan 2027, for the fluid's piece lies about the middle pair as the Pattern does; so all of its handles have half a period)
const WALLS = [['k=oo&print=jets', 't3.1.0.0.0'], ['k=ooo&print=jets', 't2.1.1.1.1.1.1.0'], ['k=o33&print=jets', 't4.0.1.0']];
const pct = (v, n = 1) => `${(100 * v).toFixed(n)}%`;

section('his note of Sun 27 Dec 2026, 15:01, for the offsets in time ("The piece of the surface that two copies make is too large for the fluid. Maybe try to solve it. I want to be able to see what it looks like."): where the grid does not hold the copies each time has a sheet of the fluid\'s pictures: put on by the card, by the law, with no wall that is seen, zoomed in, moving and under a slider', async () => {
  const err0 = errors.length;

  // ---- the card's keys, and what comes of them
  const off = [], laws = [], said = [];
  for (const [name, hash, parts, gen, text, kinds] of CASES) {
    const { ctx, page } = await openBare({ ...contextOf(LAPTOP), colorScheme: 'dark' }, hash), wrong = await putOn(page, 'm', parts, gen, 1, { text, kinds, copies: kinds });
    const sheets = await page.evaluate(() => window.orbiflow.tc().sheets), f = await filmLaw(page, gen, 1 / parts, 3);
    if (wrong || sheets !== kinds) off.push(`${name}: ${wrong}, ${sheets} sheets`);
    said.push(`${name}: ${f.law.toFixed(1)} against ${f.moments.toFixed(1)} at ${f.places} places`);
    if (!(f.places >= 100 && f.moments > 3 && f.law < 0.4 * f.moments)) laws.push(said[said.length - 1]);
    await ctx.close();
  }
  ok(!off.length, `a press on the card puts it on, with a sheet for each time, on ${CASES.length} surfaces where the copies are too large`, off.join(' || ') || `(${CASES.map((c) => `${c[1].slice(2, -11)} ${c[4]}`).join(', ')})`);
  ok(!laws.length, 'the picture where the generator carries a place is the picture at that place as much of the period earlier as the generator costs, to less than four tenths of what lies between two such moments', `(${said.join('; ')})`);

  // ---- over a wall between two copies of different times there is no more to be seen than within one copy
  {
    const rows = [];
    for (const [hash, text] of WALLS) {
      const { ctx, page } = await steppedAt(LAPTOP, `${hash}&tc=${text}`, '');
      rows.push({ hash, ...await overWalls(page) });
      await ctx.close();
    }
    ok(rows.every((r) => r.between >= 60 && r.over <= 1.6 * r.within + 1), 'no wall between two times is seen: over one the light changes as much from a pixel to the next as anywhere', `(${rows.map((r) => `${r.hash.slice(2, -11)}: ${r.over.toFixed(1)} of 255 at ${r.between} places, ${r.within.toFixed(1)} elsewhere`).join('; ')})`);
  }

  // ---- zoomed in: the window of finer ink has what the sheets have under it
  {
    const rows = [];
    for (const [name, hash] of [['oo in thirds of a period', 'k=oo&print=jets&tc=t3.1.0.0.0&z=3'], ['ooo in two colours and halves', 'k=ooo&print=jets&tc=c2.0.0.1.0.0.0.0_t2.1.0.0.0.0.0.0&z=3']]) {
      const { ctx, page } = await steppedAt(LAPTOP, hash, '');
      rows.push({ name, ...await underWindow(page) });
      await ctx.close();
    }
    ok(rows.every((r) => r.on && r.seen > 2000 && r.other <= 0.01 * r.seen), 'zoomed in, the window of finer ink shows each place in the ink that the piece itself has there', `(${rows.map((r) => `${r.name}: ${r.other} of ${r.seen} in another${r.on ? '' : ', and no window'}`).join('; ')})`);
  }

  // ---- moving: the shutter's picture is the mean, as light, of the sharp ones that go by, over the walls between two times too
  for (const [id, views] of [['laptop', [['oo|t3.1.0.0.0', 'disc', 'drag', [14, 50], 1, [0.5, 0]], ['oo|t3.1.0.0.0', 'uhp', 'drag', [30]]]], ['pixel-10', [['oo|t3.1.0.0.0', 'disc', 'drag', [30]]]]]) {
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', views), say = (r) => (r.why ? `${r.name}: ${r.why}` : `${r.name}: light ${pct(r.light)}, ${pct(r.off, 2)} of white apart where a sharp picture is ${pct(r.sharp, 2)}`);
    ok(rows.length > 0 && rows.every((r) => !r.why && Math.abs(r.light) < 0.075 && (r.off < 0.13 * r.sharp || r.off < 0.013)), `at the size of ${id} a moving picture is the mean of 72 sharp ones, over a wall between two times too`, rows.map(say).join('; '));
  }

  // ---- a Length moved from end to end: the copies grow too large on the way and each time gets a sheet, and the picture makes no leap there
  {
    const slide = async (tc) => { const { ctx, page } = await steppedAt(LAPTOP, `k=oo&p=aAc.cbB&c=1.2_0_1_o0/2_0_2_o1/3.6_0_0&print=jets&dec=1${tc && '&tc=' + tc}`, ''), rows = await lengthSlid(page, 4); await ctx.close(); return rows; };
    const film = await slide('t2.1.0.0.0'), bare = await slide(''), most = (rows) => Math.max(...rows.map((r) => r.far)), at = film.findIndex((r) => r.sheets === 2), near = Math.max(...film.slice(Math.max(0, at - 4), at + 5).filter((_, k) => k !== Math.min(4, at)).map((r) => r.far));
    ok(film.every((r) => !r.problem) && film[0].copies === 2 && !film[0].sheets && at > 0 && film.slice(at).every((r) => r.sheets === 2), 'a Length of oo with half a period moved from 1.2 to 4: never refused, on two copies side by side at first and with a sheet for each time from some Length on', `(from step ${at} of ${film.length}; ${film.filter((r) => r.problem).length} refused)`);
    ok(at > 0 && film[at].far <= 1.5 * near + 0.005 && most(film) <= 1.5 * most(bare) + 0.01, 'and the picture makes no leap where the one takes the place of the other, nor anywhere', `(${pct(film[at].far)} of it changes in that step, ${pct(near)} at the most in the steps about it; at the most ${pct(most(film))} in one, and ${pct(most(bare))} without the offset)`);
  }
  // ---- a press that brings another number of sheets leaves the specks afloat (all of them went out in that frame at first, and came back one by one over three seconds)
  {
    const { ctx, page } = await steppedAt(LAPTOP, 'k=oo&print=jets', '');
    const rows = await page.evaluate(async () => {
      const O = window.orbiflow, S = window.__step, out = [], afloat = () => O.specks().at.filter((x) => x[2] >= 0 && x[2] < 1e4).length; await S.frames(420);
      for (const law of ['t3.1.0.0.0', 't5.0.0.1.0', 't2.1.0.0.0', '']) { const was = afloat(); O.tc(law); await S.frames(1); out.push({ law, was, is: afloat(), sheets: O.tc().sheets }); await S.frames(30); }
      return out;
    });
    await ctx.close();
    ok(rows.every((r) => r.was >= 30 && r.is >= r.was - 2) && rows[0].sheets === 3 && rows[1].sheets === 5, 'the specks afloat stay as an offset is put on, changed and taken off', `(${rows.map((r) => `"${r.law}", ${r.sheets} sheets: ${r.was} before, ${r.is} in the next picture`).join('; ')})`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
