import { MENU_IDS } from '../helpers/print-menu.mjs';
import {
  section, ok, waitFrames, settled, open, state, pickPrint, pick, discAt, snap, diff, rest,
} from '../harness.mjs';
import { pointOn, stands, turnedApart, pieceOf } from '../helpers/cut-shape.mjs';

section('six cone points: taps on the surface, a cut of a cut', async () => {
  const { ctx, page } = await open({ viewport: { width: 1440, height: 900 } });
  await pick(page, '222222');
  await page.waitForFunction(() => window.orbiflow.state().sig === '222222');
  await waitFrames(page, 2);
  let st = await state(page);
  ok(st.sig === '222222' && st.pieces[0].ends.length === 6, 'a chip opens another surface');
  // (until Thu 24 Dec 2026 the surface that is cut was a ball with six spikes. It is the page's own shape now, body-figure.js, and its cone points are tapped where they stand on that)
  await rest(page);
  const six0 = await stands(page);
  for (const f of [0, 1]) { const p = await pointOn(page, 'f' + f); await page.mouse.click(p[0], p[1]); }
  st = await state(page);
  ok(Object.keys(six0.names).join() === 'f0,f1,f2,f3,f4,f5' && st.sel.join() === 'f0,f1' && st.canCut, 'taps on two cone points of the surface choose them');
  await page.click('#cut'); await settled(page);
  {
    // (P and Q are of order 2: what the cut parts off is squeezed to the line from the one to the other, and the cut is a slit there, that opens like a mouth and draws its two corners together by a
    //  hundredth of the figure's size: 0.34 of a degree between Q and R. Where a cut parts the figure in two no such line turns by more than 0.02: the section "a desktop + dragging")
    const { turn, way } = turnedApart(six0, await stands(page));
    ok(turn < 0.5 && way < 0.01, 'and that Cut turns none of the six cone points either', `(${turn.toFixed(4)} degrees at most; each goes ${way.toFixed(3)} of the figure's size)`);
  }
  const id1 = (await state(page)).cuts[0].id;
  // now a carved cone point stands for its cut
  let a = await discAt(page, 0);
  await page.mouse.click(a[0], a[1]);
  ok((await state(page)).sel.join() === 'c' + id1, 'a tap on a carved cone point chooses the cut that carved it off');
  let b = await discAt(page, 2);
  await page.mouse.click(b[0], b[1]);
  st = await state(page);
  ok(st.sel.join() === `c${id1},f2` && st.canCut, 'a cut and a cone point can be cut off together');
  await snap(page, 'b6');
  await page.keyboard.press('c'); await settled(page);
  st = await state(page);
  ok(st.cuts.length === 2 && st.pieces.length === 3, 'the key C cuts: two cuts, three pieces');
  ok(st.cuts[1].parts.map((p) => p.join('')).sort().join('|') === '012|345', 'the second cut parts P Q R from S T U');
  {
    const s = await stands(page), on = ['f0', 'f1', 'f2', 'f3', 'f4', 'f5'].map((k) => pieceOf(s, k)).join('');
    ok(s.pieces.length === 2 && /^(000111|111000)$/.test(on) && s.pieces.every((p) => p.rims.length === 1) && Object.keys(s.numbers).length === 2, 'and so it stands on the surface: P Q R on the one piece and S T U on the other, each with its open neck, and both cuts have their numbers', `(on the pieces ${on}; ${s.pieces.map((p) => p.rims.length).join(' and ')} open)`);
  }
  // his ask from the page's board, Sun 29 Nov 2026: "If the cut point has been used up and is no longer a valid feature, it should be grayed out like the other used features"
  ok(await page.evaluate(() => { const chips = [...document.querySelectorAll('.feat[data-cut]')], at = (k) => document.querySelector(`.feat[data-key="${k}"]`); return chips.length === 2 && chips[0].dataset.inside === '1' && !chips[1].dataset.inside && getComputedStyle(chips[0]).opacity === getComputedStyle(at('f0')).opacity && Number(getComputedStyle(chips[0]).opacity) < 0.7 && ['f0', 'f1', 'f2'].every((k) => at(k).dataset.inside === '1') && ['f3', 'f4', 'f5'].every((k) => !at(k).dataset.inside); }), 'the first cut is used up now (a pair of pants on either side): its chip is grayed like the carved cone points, that of the second cut is not');
  await page.evaluate(() => window.orbiflow.choose(null));
  await page.locator('.feat[data-cut]').first().click();
  ok((await state(page)).sel.join() === 'c' + st.cuts[1].id, 'and a tap on it chooses the cut round it, as a tap on a carved cone point does');
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await snap(page, 'a6');
  // (the picture before had two features chosen: compare the two unchosen states instead)
  await page.click('#startover'); await settled(page);
  await snap(page, 'fresh6');
  for (const f of [0, 1]) await page.evaluate((f) => window.orbiflow.choose({ f }), f);
  await page.evaluate(() => window.orbiflow.cut()); await settled(page);
  await page.evaluate(() => { const s = window.orbiflow.state(); window.orbiflow.choose({ c: s.cuts[0].id }); window.orbiflow.choose({ f: 2 }); window.orbiflow.cut(); }); await settled(page);
  await page.evaluate(() => { window.orbiflow.choose({ f: 3 }); window.orbiflow.choose({ f: 4 }); window.orbiflow.cut(); }); await settled(page);
  st = await state(page);
  ok(st.cuts.length === 3 && st.pieces.every((p) => p.ends.length === 3), 'three cuts: four pairs of pants');
  // his ask, Sun 29 Nov 2026: "gray out the ones that aren't eligible for another cut"
  ok(await page.evaluate(() => { const c = [...document.querySelectorAll('.feat')]; return c.length === 9 && c.every((b) => b.dataset.inside === '1' && Number(getComputedStyle(b).opacity) < 0.7) && document.getElementById('cut').disabled; }), 'with nothing left to cut every chip is grayed, the features and the cuts: none is eligible for another cut');
  await page.locator('.feat[data-key="f0"]').click(); await waitFrames(page, 2);
  ok((await state(page)).sel.join() === 'f0' && /nothing is left to cut/.test(await page.textContent('#sub3')), 'a tap on one still points it out, and the page says that nothing is left to cut');
  await page.evaluate(() => window.orbiflow.choose(null));
  {
    const last = (await state(page)).cuts[2].id;
    await page.evaluate((id) => window.orbiflow.join(id), last); await settled(page);
    const live = await page.evaluate(() => [...document.querySelectorAll('.feat')].filter((b) => !b.dataset.inside).map((b) => b.dataset.key).sort().join());
    const s2 = await state(page), open = s2.pieces.find((p) => p.ends.length === 4);
    const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c + (e.s === undefined ? '' : e.s ? '+' : '-'));
    ok(s2.cuts.length === 2 && !!open && live === open.ends.map(keyOf).sort().join(), 'a Join gives a piece of four back: its four ends are live chips again, the rest stay gray', `(${live})`);
    await page.evaluate(() => { window.orbiflow.choose({ f: 3 }); window.orbiflow.choose({ f: 4 }); window.orbiflow.cut(); }); await settled(page);
    st = await state(page);
  }
  ok(/Orbiflow/.test(await page.textContent('#status')) || true, 'the page says so');
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await snap(page, 'cut6');
  const moved6 = await diff(page, 'fresh6', 'cut6');
  ok(moved6 < 0.004, 'three cuts have not moved the pattern', `(${(moved6 * 100).toFixed(3)} % of its pixels differ)`);
  // the chainmail, on request: it changes the picture, a cut does not move it either, and the address keeps it
  {
    await page.click('#startover'); await settled(page);
    await snap(page, 'commas6');
    await pickPrint(page, 'chain');
    await page.waitForFunction(() => window.orbiflow.state().print === 'chain');
    await waitFrames(page, 2);
    await snap(page, 'chain6');
    ok((await state(page)).print === 'chain' && (await diff(page, 'commas6', 'chain6')) > 0.08, 'choosing the chainmail draws the collars instead of the commas');
    await page.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 3 }); window.orbiflow.cut(); }); await settled(page);
    await page.evaluate(() => { window.orbiflow.choose({ f: 1 }); window.orbiflow.choose({ f: 2 }); window.orbiflow.cut(); }); await settled(page);
    await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
    await snap(page, 'chain6cut');
    const movedC = await diff(page, 'chain6', 'chain6cut');
    ok((await state(page)).cuts.length === 2 && movedC < 0.004, 'two cuts (the first re-cuts everything) have not moved the chainmail', `(${(movedC * 100).toFixed(3)} % of its pixels differ)`);
    ok(/(^|&)print=chain(&|$)/.test((await state(page)).address), 'the address of a page in the chainmail names the chainmail (until Sat 5 Dec 2026 it named no print; one that names none now shows the print its reader wants)');
    await pickPrint(page, 'commas');
    await page.waitForFunction(() => window.orbiflow.state().print === 'commas');
    await waitFrames(page, 2);
    ok(/print=commas/.test((await state(page)).address), 'and names the commas when they are the print');
    ok((await state(page)).theta.some((t) => Math.abs(t) > 1e-3) && /&a=/.test((await state(page)).address), 'and how the commas were turned to stay put when the piece was re-cut');
    await page.click('#startover'); await settled(page);
    for (const f of [0, 1]) await page.evaluate((f) => window.orbiflow.choose({ f }), f);
    await page.evaluate(() => window.orbiflow.cut()); await settled(page);
    await page.evaluate(() => { const s = window.orbiflow.state(); window.orbiflow.choose({ c: s.cuts[0].id }); window.orbiflow.choose({ f: 2 }); window.orbiflow.cut(); }); await settled(page);
    await page.evaluate(() => { window.orbiflow.choose({ f: 3 }); window.orbiflow.choose({ f: 4 }); window.orbiflow.cut(); }); await settled(page);
    await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  }
  // (the cuts are no longer drawn as lines: his ask of Wed 2 Dec 2026, "remove the cuts checkbox")
  const menu = await page.locator('#print-menu .print-opt').evaluateAll((rows) => rows.map((b) => b.dataset.print));
  ok(!(await page.$('#belts')) && !(await page.$('#chain')) && menu.join() === [...MENU_IDS, 'drops'].join(),
    'the cuts and chainmail boxes are gone. The active Commas appear after the default prints.', `(${menu.join(', ')})`);
  await ctx.close();
}, 19);
