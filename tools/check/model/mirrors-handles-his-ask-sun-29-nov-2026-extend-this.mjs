import { base, section, ok, waitFrames, settled, open, state, pick, rest, snap, diff, inked, setRange } from '../harness.mjs';
import { stands, onScreen, pieceOf, movedBy, nearestEye, colorsBy } from '../helpers/cut-shape.mjs';

// (Until Thu 24 Dec 2026 the surface that is cut was made of balls, necks and tubes, and these asked how many of each there were. Now the page's own shape is cut, src/body-figure.js:
//  a mirror is an open end of it with a red rim, and a handle is open at its waist, with a name on either side of the gap. They ask the same of that)
section('mirrors + handles (his ask, Sun 29 Nov 2026: "Extend this visualizer to support handles (o)")', async () => {
  const { ctx, page } = await open({ viewport: { width: 1440, height: 900 } });
  let st;
  // ---- mirrors (the same ask: "also support handles and mirrors")
  await page.fill('#custom-in', '333*'); await page.waitForFunction(() => window.orbiflow.state().sig === '333*'); await waitFrames(page, 2);
  st = await state(page);
  ok(st.sig === '333*' && st.feats.join() === 'f0,f1,f2,c1' && st.cuts.length === 1 && st.cuts[0].mir === 0, 'typing 333* opens it: three cone points and a mirror, which is a feature');
  ok((await page.locator('.feat').allTextContents()).join(' ') === 'P3 Q3 R3 ∗' && (await page.locator('.card input[type=range]').count()) === 1 && (await page.locator('.card .join').count()) === 0, 'the mirror has a chip and a card with a Length and nothing else');
  await rest(page);
  // (red where the shape wears a print. Beside the Pattern it wears none, and has the pale rim and the pane of glass that the bare figure has: body-tints.js)
  {
    const s = await stands(page), rim = s.pieces.flatMap((p) => p.rims), at = rim[0] && await nearestEye(page, rim[0]), red = at ? (await colorsBy(page, at, 4)).filter((c) => c[3] > 200 && c[0] > 1.6 * c[1] && c[0] > 1.6 * c[2]).length : 0, pale = at ? (await colorsBy(page, at, 6)).filter((c) => c[3] > 200 && Math.min(...c.slice(0, 3)) > 150).length : 0;
    ok(await page.evaluate(() => window.orbiflow.scene().lines.filter((l) => l.mirror).length >= 2) && s.pieces.length === 1 && rim.length === 1 && !!s.names.c1 && red + pale > 10, 'its lines are in the pattern, and on the surface it is an open end with a rim, which has its name', `(${rim.length} open end; ${red} px of red at the rim, ${pale} pale)`);
  }
  await pick(page, '333*'); await settled(page);
  for (let i = 0; i < 3; i++) { await snap(page, 'warm'); await waitFrames(page, 2); }
  await snap(page, 'm0');
  {
    // a tap on the mirror's rim on the surface chooses it
    const s = await stands(page), at = await onScreen(page, await nearestEye(page, s.pieces[0].rims[0]));
    await page.mouse.click(at[0], at[1]);
    ok((await state(page)).sel.join() === 'c1', 'a tap on the mirror\'s rim chooses the mirror');
  }
  await page.click('.feat[data-key="f0"]');
  st = await state(page);
  ok(st.sel.join() === 'c1,f0' && st.canCut, 'a mirror and a cone point can be cut off together');
  await page.click('#cut'); await settled(page);
  st = await state(page);
  ok(st.cuts.length === 2 && st.pieces.length === 2 && st.cuts[1].sides.map((x) => x.join()).sort().join('|') === 'f0,c1|f1,f2', 'the cut parts P and the mirror from Q and R');
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await snap(page, 'm1');
  ok((await diff(page, 'm0', 'm1')) < 0.002, 'and has not moved the pattern', `(${((await diff(page, 'm0', 'm1')) * 100).toFixed(3)} %)`);
  await setRange(page, 0, 3.4); await waitFrames(page, 2);
  await snap(page, 'm2');
  ok(Math.abs((await state(page)).cuts[0].len - 3.4) < 1e-9 && (await diff(page, 'm1', 'm2')) > 0.01, 'the mirror\'s Length changes the pattern');
  // ---- handles (his ask, Sun 29 Nov 2026: "Extend this visualizer to support handles (o)")
  await page.fill('#custom-in', 'o33'); await page.waitForFunction(() => window.orbiflow.state().sig === 'o33'); await waitFrames(page, 2);
  st = await state(page);
  ok(st.sig === 'o33' && st.feats.join() === 'f0,f1,c1-,c1+' && st.pieces.length === 1 && st.cuts.length === 1 && st.cuts[0].o === 0, 'typing o33 opens it: two cone points and the two ends of a handle, its waist a cut that is there');
  ok((await page.locator('.feat').count()) === 4 && (await page.locator('.feat[data-key="c1-"]').textContent()) === 'o⁻' && (await page.locator('.card').count()) === 1 && (await page.locator('.card .join').count()) === 0, 'chips for o⁻ and o⁺; the handle has its card (Length, Twist) and no Join');
  await rest(page);
  {
    // (the way along the tube from the one end to the other is short at the gap, and long the other way round)
    const s = await stands(page), wide = s.names['c1-'] && s.names['c1+'] ? Math.hypot(...s.names['c1-'].x.map((v, k) => v - s.names['c1+'].x[k])) / s.size : 0;
    ok(s.pieces.length === 1 && !s.pieces[0].rims.length && Object.keys(s.numbers).join() === 'c1' && wide > 0.05 && wide < 0.25, 'the figure is one piece, open at the waist of its handle, with the number of that cut in the gap and the names of the two ends on either side', `(${wide.toFixed(3)} of its size from the one to the other)`);
  }
  await pick(page, 'o33'); await settled(page);
  for (let i = 0; i < 3; i++) { await snap(page, 'warm'); await waitFrames(page, 2); }
  // (a picture with the group's marks, `name`, and without them, `name` + 'bare')
  const both = async (name) => { await snap(page, name); await page.evaluate(() => window.orbiflow.setMarks(false)); await rest(page); await snap(page, name + 'bare'); await page.evaluate(() => window.orbiflow.setMarks(true)); await rest(page); };
  await both('h0');
  // a tap on one half of the tube chooses that end of the handle
  {
    // (beside the gap, on the tube: from the point that the name marks as far again from the other end as that is)
    const s = await stands(page), [a, b] = [s.names['c1-'].x, s.names['c1+'].x], beside = a.map((v, k) => v + 1.2 * (v - b[k])), near = s.pieces[0].its.filter((x) => Math.hypot(...x.map((v, k) => v - beside[k])) < 0.12 * s.size);
    const at = await onScreen(page, await nearestEye(page, near));
    await page.mouse.click(at[0], at[1]);
    ok((await state(page)).sel.join() === 'c1-', 'a tap on the tube near o⁻ chooses that end of the handle');
  }
  await page.click('.feat[data-key="c1+"]');
  st = await state(page);
  ok(st.sel.join() === 'c1-,c1+' && st.canCut && /3\.60 long/.test(await page.textContent('#sub3')), 'both ends chosen: Cut is ready (round the handle, 3.60 long)');
  await page.click('#cut'); await settled(page);
  st = await state(page);
  {
    const s = await stands(page);
    ok(st.cuts.length === 2 && st.pieces.length === 2 && s.pieces.length === 2 && pieceOf(s, 'c1-') === pieceOf(s, 'c1+') && pieceOf(s, 'f0') === pieceOf(s, 'f1') && pieceOf(s, 'f0') !== pieceOf(s, 'c1-') && s.pieces.every((p) => p.rims.length === 1), 'the cut round the handle: two pieces, the handle whole on one of them, and the two cone points on the other');
  }
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await snap(page, 'h1');
  ok((await diff(page, 'h0', 'h1')) < 0.002, 'and the pattern has not moved', `(${((await diff(page, 'h0', 'h1')) * 100).toFixed(3)} %)`);
  await page.click('#startover'); await settled(page);
  await page.click('.feat[data-key="c1-"]'); await page.click('.feat[data-key="f0"]');
  await page.click('#cut'); await settled(page);
  st = await state(page);
  {
    const s = await stands(page);
    ok(st.cuts.length === 2 && st.cuts[1].sides.map((x) => x.join()).sort().join('|') === 'f0,c1-|f1,c1+' && s.pieces.length === 2 && pieceOf(s, 'c1-') === pieceOf(s, 'f0') && pieceOf(s, 'c1+') === pieceOf(s, 'f1') && pieceOf(s, 'c1-') !== pieceOf(s, 'c1+'), 'a cut round o⁻ and P: the handle now runs from one piece to the other');
  }
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await both('h2');
  // (Since Mon 14 Dec 2026, 21:51, "make sure the generators are rendered properly", a handle has the lines of two translations among the marks: along its waist, and round it. The second is told where both ends of
  //  the handle are on one pair of pants (pattern.js, loopRecord), so it goes with this cut, which parts them. The print is asked by itself therefore, and the marks whether each stands where one stood)
  const newMarks = await page.evaluate(() => { const [a, a0, b, b0] = ['__h0', '__h0bare', '__h2', '__h2bare'].map((k) => window[k]), off = (u, v, i) => Math.abs(u[i] - v[i]) + Math.abs(u[i + 1] - v[i + 1]) + Math.abs(u[i + 2] - v[i + 2]); let marks = 0, fresh = 0; for (let i = 0; i < b.length; i += 4) if (off(b, b0, i) > 24) { marks++; if (off(a, a0, i) <= 24) fresh++; } return { marks: marks / (b.length / 4), fresh: fresh / (b.length / 4) }; });
  const moved2 = await diff(page, 'h0bare', 'h2bare');
  ok(moved2 < 0.002 && newMarks.marks > 0.002 && newMarks.fresh < 0.0002, 'and that cut has not moved the pattern either (its coordinates were read afresh)', `(${(moved2 * 100).toFixed(3)} % of the print; of its marks, ${(newMarks.marks * 100).toFixed(2)} % of the picture, ${(newMarks.fresh * 100).toFixed(3)} % where none stood before)`);
  {
    // the handle's own Twist: the pattern slides along the waist, no piece of the figure moves
    const c0 = await stands(page);
    await setRange(page, 1, 0.3); await waitFrames(page, 2);
    await snap(page, 'h3');
    const off = movedBy(c0, await stands(page));
    ok(Math.abs((await state(page)).cuts[0].tw - 0.3) < 1e-9 && (await diff(page, 'h2', 'h3')) > 0.0003 && off < 1e-6, 'the handle\'s Twist changes the pattern (beyond its waist) and moves no piece of the figure');
    const addrH = (await state(page)).address;
    ok(/^k=o33&p=/.test(addrH) && /_o0/.test(addrH), 'the address says which cut is the handle\'s waist');
    await page.goto(base + '#' + addrH, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state); await waitFrames(page, 2);
    st = await state(page);
    ok(st.sig === 'o33' && st.cuts.length === 2 && Math.abs(st.cuts[0].tw - 0.3) < 1e-4 && st.pieces.length === 2, 'and brings the handle, its twist and the cut back');
  }
  await pick(page, 'oo'); await page.waitForFunction(() => window.orbiflow.state().sig === 'oo'); await waitFrames(page, 2);
  st = await state(page);
  ok(st.sig === 'oo' && st.feats.length === 4 && (await page.locator('.feat').allTextContents()).join(' ') === 'o₁⁻ o₁⁺ o₂⁻ o₂⁺' && !(await page.isDisabled('#print-pick')), 'oo: two handles, four ends named o₁⁻ o₁⁺ o₂⁻ o₂⁺ (no cone points; the chainmail can be chosen all the same: every end has its rim)');
  ok((await inked(page, 'c2')) > 8, 'its pattern is painted: a comma for every end of a handle, riding on the waist');
  await page.evaluate(() => { window.orbiflow.choose({ c: 1, s: 1 }); window.orbiflow.choose({ c: 2, s: 0 }); window.orbiflow.cut(); }); await settled(page);
  st = await state(page);
  {
    const s = await stands(page);
    ok(st.cuts.length === 3 && st.pieces.length === 2 && s.pieces.length === 2 && s.pieces.every((p) => p.rims.length === 3) && ['c1', 'c2'].every((c) => pieceOf(s, c + '-') !== pieceOf(s, c + '+')), 'a cut round one end of each: two pairs of pants joined by the cut and by both handles', `(${s.pieces.map((p) => p.rims.length).join(' and ')} open ends)`);
  }
  await ctx.close();
});
