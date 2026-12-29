import {
  section, ok, waitFrames, settled, open, state, rest, pick, snap, diff, named, setRange,
} from '../harness.mjs';
import { pieceOf, stands, turnedApart, watchShape, watched } from '../helpers/cut-shape.mjs';
import { markPath } from '../../../src/marks.js';

section('2222, the flat one + typing a surface + crowns ("mirror with corner points is a crown")', async () => {
  const { ctx, page } = await open({ viewport: { width: 1440, height: 900 } });
  await pick(page, '2222');
  await page.waitForFunction(() => window.orbiflow.state().sig === '2222');
  await waitFrames(page, 2);
  let st = await state(page);
  ok(st.kind === 'E' && !(await page.$('#sub2')) && !(await page.$('.pane-title')), '2222 is flat: its pattern lies in the plane (no line over the picture says "Pattern", "Poincaré disc" or "plane" any more: his note of Wed 2 Dec 2026)');
  // (once the print's own painter has it: until then the 2D canvas does, whose lines between the drops are half as bright again: QUEUE.md, item 72)
  await page.waitForFunction(() => !window.orbiflow.shaders().active, null, { timeout: 20000 }); await waitFrames(page, 4);
  await snap(page, 'e0');
  await page.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 2 }); }); await waitFrames(page, 2);
  ok(await page.evaluate(() => { const l = window.orbiflow.stage.deco.loop; return !!(l && !l.cap && l.total > 3); }), 'two opposite corners: the arc between them is drawn over the front, and no loop yet (they have to lean first)');
  const opp0 = await stands(page);
  await watchShape(page); await page.evaluate(() => window.orbiflow.cut());
  const { at: opp1, seen } = await watched(page);
  await rest(page);
  st = await state(page);
  ok(st.cuts.length === 1 && Math.abs(st.cuts[0].len - 2 * Math.SQRT2) < 1e-6, 'its cut round opposite corners is 2.83 long');
  {
    // (on the bare figure of before the four corners leaned, for the loop to lie between them. The shape that is cut opens where the loop lies on it, body-pillow.js: its two halves go from each other as they are)
    const goes = seen.map((names) => turnedApart(opp0, opp1, opp0.names, names)), turn = Math.max(...goes.map((g) => g.turn)), way = Math.max(...goes.map((g) => g.way)), on = ['f0', 'f1', 'f2', 'f3'].map((k) => pieceOf(opp1, k)).join('');
    ok(seen.length > 8 && turn < 0.5 && way > 0.04 && way < 0.15 && opp1.pieces.length === 2 && /^(0101|1010)$/.test(on), 'P and R come off on the one half and Q and S on the other: the corners of a half stay as they stand to one another, and none whirls round',
      `(on the halves ${on}; ${turn.toFixed(4)} degrees at most in ${seen.length} pictures, and ${way.toFixed(3)} of the figure's size)`);
    ok((await named(page)) === 'P2 Q2 R2 S2' && (await page.locator('.fig-label.is-cut').count()) === 1, 'the far piece comes off to the side: all four corners and the cut are in sight', `(${await named(page)})`);
  }
  await snap(page, 'e1');
  // (what is new in it is the line of the cut, and that is twice as wide since Mon 28 Dec 2026)
  { const by = await diff(page, 'e0', 'e1'); ok(by < 0.005, 'and has not moved the pattern', `(${(100 * by).toFixed(3)} %)`); }
  // ---- typing a surface
  await page.fill('#custom-in', '2346'); await page.waitForFunction(() => window.orbiflow.state().sig === '2346'); await waitFrames(page, 2);
  ok((await state(page)).sig === '2346', 'typing 2346 opens it');
  await page.fill('#custom-in', '22233'); await page.waitForFunction(() => window.orbiflow.state().sig === '22233'); await waitFrames(page, 2);
  ok((await state(page)).sig === '22233', 'typing 22233 opens it');
  await page.fill('#custom-in', '236'); await page.waitForFunction(() => window.orbiflow.state().sig === '632'); await waitFrames(page, 2);
  ok((await state(page)).sig === '632' && (await state(page)).kind === 'E' && (await page.evaluate(() => document.getElementById('custom-pop').hidden)), 'typing 236 opens the hexagonal wallpaper 632 (Euclidean)');
  await page.fill('#custom-in', '3*3'); await page.waitForFunction(() => window.orbiflow.state().sig === '3*3'); await waitFrames(page, 2);
  ok((await state(page)).sig === '3*3' && (await state(page)).kind === 'E' && (await page.evaluate(() => document.getElementById('custom-pop').hidden)), 'typing 3*3 opens the Euclidean wallpaper 3*3');
  await page.fill('#custom-in', '3*4'); await page.waitForFunction(() => window.orbiflow.state().sig === '3*4'); await waitFrames(page, 2);
  ok((await state(page)).sig === '3*4' && (await state(page)).kind === 'H' && (await page.evaluate(() => document.getElementById('custom-pop').hidden)), 'typing 3*4 opens the hyperbolic cone-plus-crown orbifold');
  await page.fill('#custom-in', '23*f'); await page.waitForFunction(() => !document.getElementById('custom-pop').hidden); await waitFrames(page, 1);
  ok((await state(page)).sig === '3*4' && !(await page.evaluate(() => document.getElementById('custom-pop').hidden)), 'typing invalid 23*f is refused with a reason, and nothing changes');
  // (three features are one pair of pants: nothing is eligible for a cut, so every chip is gray from the start)
  await page.fill('#custom-in', '33*23'); await page.waitForFunction(() => window.orbiflow.state().sig === '33*23'); await waitFrames(page, 2);
  ok(await page.evaluate(() => { const c = [...document.querySelectorAll('.feat')]; return window.orbiflow.state().sig === '33*23' && c.length === 3 && c.every((b) => b.dataset.inside === '1'); }) && /nothing to cut/.test(await page.textContent('#sub3')), 'on 33*23, three features and nothing to cut, every chip is gray from the start');
  // ---- crowns ("mirror with corner points is a crown")
  await page.fill('#custom-in', '333*4'); await page.waitForFunction(() => window.orbiflow.state().sig === '333*4'); await waitFrames(page, 2);
  st = await state(page);
  ok(st.sig === '333*4' && st.feats.join() === 'f0,f1,f2,c1' && st.pieces.length === 1 && st.cuts.length === 1 && st.cuts[0].crown === 0 && st.cuts[0].corners.join() === '4', 'typing 333*4 opens it: three cone points and a crown, which hangs by its neck and is a feature');
  ok((await page.locator('.feat').allTextContents()).join(' ') === 'P3 Q3 R3 ∗4' && (await page.locator('.card input[type=range]').count()) === 2 && (await page.locator('.card .join').count()) === 0, 'the crown has a chip, and its neck a card with a Length and a Twist and no Join');
  // (with the scissors on the surface is the shape that they cut, body-figure.js: the crown is a piece of it, beyond its neck, and has its name there and the sign of its corner, in one color)
  const crown = () => page.evaluate((four) => {
    const S = window.orbiflow.stage, on = [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.style.visibility !== 'hidden'), name = on.find((el) => el.textContent.trim() === '∗4'), sign = on.find((el) => el.querySelector('path')?.getAttribute('d') === four && !el.textContent.trim());
    return { name: name ? getComputedStyle(name).color : null, sign: sign ? getComputedStyle(sign.querySelector('svg')).fill : null, at: (S.pose.named?.marks({ f: [0, 0, -1] }) ?? []).filter((q) => q.end?.key === 'c1' && !q.number).map((q) => q.x) };
  }, markPath(4, 6));
  await page.waitForFunction(() => window.orbiflow.stage.pose.named?.marks?.({ f: [0, 0, -1] }).some((q) => q.end?.key === 'c1'), null, { timeout: 20000 }).catch(() => {}); await rest(page);
  const crown0 = await crown();
  ok(await page.evaluate(() => window.orbiflow.scene().segs.length >= 1) && crown0.name && crown0.sign === crown0.name && crown0.at.length === 2, 'its mirror is in the pattern, stretch by stretch, and on the surface it has its name and the sign of its corner, in one color', `(${crown0.name}, ${crown0.sign}, ${crown0.at.length} marks)`);
  for (let i = 0; i < 3; i++) { await snap(page, 'warm'); await waitFrames(page, 2); }
  await snap(page, 'k0');
  await page.click('.feat[data-key="c1"]'); await page.click('.feat[data-key="f2"]');
  st = await state(page);
  ok(st.sel.join() === 'c1,f2' && st.canCut, 'a crown and a cone point can be cut off together');
  await page.click('#cut'); await settled(page);
  st = await state(page);
  ok(st.cuts.length === 2 && st.pieces.length === 2 && st.cuts[1].sides.map((x) => x.join()).sort().join('|') === 'f0,f1|f2,c1', 'the cut parts R and the crown from P and Q');
  await page.evaluate(() => window.orbiflow.choose(null)); await waitFrames(page, 2);
  await snap(page, 'k1');
  ok((await diff(page, 'k0', 'k1')) < 0.002, 'and has not moved the pattern', `(${((await diff(page, 'k0', 'k1')) * 100).toFixed(3)} %)`);
  const crown1 = await crown();
  await setRange(page, 1, 0.25); await waitFrames(page, 2);
  const crown2 = await crown(), off = Math.max(...crown2.at.flatMap((p, i) => p.map((v, k) => Math.abs(v - (crown1.at[i] ?? [])[k]))));
  ok(Math.abs((await state(page)).cuts[0].tw - 0.25) < 1e-9 && crown2.at.length === 2 && crown2.sign === crown2.name && off < 0.01, 'the neck\'s Twist is a quarter turn, and the crown stands on the shape where it stood, with its name and its sign', `(off by ${off.toFixed(4)})`);
  await ctx.close();
}, 14);
