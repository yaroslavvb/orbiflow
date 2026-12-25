import {
  section, ok, waitFrames, settled, open, state, pickPrint, checkedPrint, scissors, rest, pick, discAt, snap, diff, box,
  inked, viewQ, setRange, mainTab,
} from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';
import { shapeOf, watchShape, watched, stands, gapOf, turnedApart, movedBy, lookAt, lookedApart } from '../helpers/cut-shape.mjs';

// ---- a desktop + dragging: the pattern slides, the surface turns
section('a desktop + dragging: the pattern slides, the surface turns', async () => {
  let { ctx, page } = await open({ viewport: { width: 1440, height: 900 } }, '', true, true);
  let st = await state(page);
  ok(st.sig === '*642' && st.kind === 'H' && st.cuts.length === 0 && st.pieces.length === 1, 'opens on *642, one piece, no cut');
  // his note, Sat 5 Dec 2026, 16:31: "Make the jets the default view, so when I open the app, it opens in jets right
  // away". An address with no print in it is still a page in the chainmail, so a fresh page's address names the Jets.
  ok(st.address === 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1', 'a fresh page has a short address: the surface, its cuts, the print it opens in, and its default Time + Color assignment, nothing else a fresh page shows anyway', `(${st.address})`);
  ok(st.print === 'jets' && (await checkedPrint(page)) === 'jets', 'the Jets are the print it opens with');
  await pick(page, '3333'); await rest(page);
  // his ask, Mon 30 Nov 2026: "also make the chainmail setting the default visualizer": what an address with no print
  // in it shows, and one tap away in the list
  await pickPrint(page, 'chain');
  await page.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(page, 2);
  st = await state(page);
  ok(st.print === 'chain' && (await checkedPrint(page)) === 'chain' && /(^|&)print=chain(&|$)/.test(st.address) && !st.pane && (await page.evaluate(() => (window.orbiflow.collar() || []).filter((c) => c && c.length > 20).length)) === 4, 'chosen from the list, the print is the chainmail: a collar round each of the four cone points, and an address that names it (every address names its print since Sat 5 Dec 2026)', `(${st.address})`);
  ok((await inked(page, 'c2')) > 12, 'and it is painted');
  await pickPrint(page, 'commas');
  await page.waitForFunction(() => window.orbiflow.state().print === 'commas');
  await waitFrames(page, 2);
  st = await state(page);
  // (the page opened in the Jets, bare: the key stays as it is through the prints picked after them, since his note
  // of Sat 5 Dec 2026, 23:18, and the address of a print that would have its marks says that it has none)
  ok(st.print === 'commas' && /&print=commas&marks=0$/.test(st.address) && st.pane, 'set by name (they left the list on Sun 6 Dec 2026), the print is the old commas, and the address says so; the marks are off as the Jets left them, and it says that too', `(${st.address})`);
  // (what cuts the surface is behind the scissors since Thu 3 Dec 2026, and the scissors are on the Surface tab
  // since Fri 4 Dec: pressed there, for all that follows)
  await scissors(page);
  await page.waitForFunction(() => window.orbiflow.state().dec);
  await waitFrames(page, 2);
  st = await state(page);
  ok(st.dec && /&print=commas&marks=0&dec=1$/.test(st.address), 'Decompose pressed: the address says so, for as long as nothing is chosen and no cut is made', `(${st.address})`);
  ok(await page.evaluate(() => window.orbiflow.stage.ok), 'the surface has WebGL2');
  ok((await inked(page, 'c2')) > 12, 'the pattern is painted');
  ok(await page.evaluate(() => document.getElementById('cut').disabled), 'Cut waits for two features');
  ok((await page.locator('.feat').count()) === 4, 'a chip for every cone point');
  // his asks from the page's board. Sun 29 Nov 2026: Cut right below the row of features, flashing when it can be used;
  // Reset view a little icon. Tue 1 Dec 2026: "currently it cuts off the top bit because of "Cut" button, the Cut button
  // should be on canvas, so there's extra vertical space for the diagram"
  // Since Thu 3 Dec 2026 the pattern is the main picture, with the surface on a tab and, on a wide screen, small beside
  // it (his note of Wed 2 Dec: "the Poincaré disk should be the main window, and I should have a tab to see the
  // surface, maybe on the right somewhere"): Cut stands on the main picture, whichever of the two that is.
  // Later that day the tabs and the row of features went under the picture (his ask from the Pixel 10 XL: "The
  // "Pattern", and "Surface" selectors should be at the bottom ... selection below orbifold"), and Cut with them: it
  // stands at the picture's foot, right over them.
  // On a wide window the picture ends where the column of keys begins, and the features are in that column (his notes
  // of Fri 11 Dec 2026, 16:38 and 18:24): Cut at the picture's foot still, and they beside it.
  {
    const g = await page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), c = r('cut'), f = r('feats'), m = r('slot-main'), c2 = r('c2'), c3 = r('c3'), at = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2); return { on: c.top >= m.top - 1 && c.bottom <= m.bottom && c.left >= m.left && c.right <= m.right, row: f.left - m.right, foot: m.bottom - c.bottom, left: c.left - m.left, top: at && at.id, host: document.getElementById('cut').parentElement.id, main: window.orbiflow.state().main, big: c2.width, small: c3.width, inSight: ['slot-main', 'feats', 'slot-small', 'startover'].every((id) => { const b = r(id); return b.height > 0 && b.top >= -1 && b.bottom <= window.innerHeight + 1; }), beside: c3.left >= c2.right }; });
    ok(g.on && g.top === 'cut' && g.host === 'stage2' && g.foot >= 0 && g.foot < 20 && g.left >= 0 && g.left < 20 && g.row >= 0 && g.row < 30, 'Cut stands on the main picture, at its foot on the left, and the row of features in the column beside it', `(${Math.round(g.foot)} px from the picture's foot, ${Math.round(g.left)} px from its left edge, the row ${Math.round(g.row)} px to the right of it; on ${g.host})`);
    ok(g.main === 'pattern' && g.big > 1.5 * g.small && g.beside && g.inSight, 'the pattern is the main picture; all of its window is in sight, the features and the line under it too; and the surface stands small beside it', `(the pattern ${Math.round(g.big)} px wide, the surface ${Math.round(g.small)})`);
  }
  ok(await page.evaluate(() => { const b = document.getElementById('reset3'), r = b.getBoundingClientRect(); return r.width <= 34 && r.height <= 34 && !!b.querySelector('svg') && b.textContent.trim() === '' && !!b.getAttribute('aria-label') && b.title === 'Reset view'; }), 'Reset view is a little icon (named for a reader, and on hover)');
  await page.click('.feat[data-key="f2"]');
  ok((await state(page)).sel.join() === 'f2' && (await page.getAttribute('.feat[data-key="f2"]', 'aria-pressed')) === 'true', 'a tap on a chip chooses its cone point');
  await page.click('.feat[data-key="f2"]');
  ok((await state(page)).sel.length === 0, 'and a second tap lets it go');
  // (Chrome moves a canvas that is read back several times from the GPU to the CPU, and the two do not round alike:
  // read it a few times first, so that every picture compared below was painted the same way)
  for (let i = 0; i < 4; i++) { await snap(page, 'warm'); await page.evaluate(() => window.orbiflow.choose(null)); await page.waitForTimeout(80); }
  // taps in the pattern
  let a = await discAt(page, 0), b = await discAt(page, 1);
  await page.mouse.click(a[0], a[1]);
  ok((await state(page)).sel.join() === 'f0', 'a tap on a collar chooses its cone point');
  await page.mouse.click(b[0], b[1]);
  st = await state(page);
  ok(st.sel.join() === 'f0,f1' && st.canCut, 'two chosen: Cut is ready');
  ok(await page.evaluate(() => { const b = document.getElementById('cut'), cs = getComputedStyle(b); return b.classList.contains('flash') && cs.animationName === 'cut-ready' && cs.boxShadow !== 'none'; }), 'Cut flashes when the cut becomes possible, and stays ringed while it is');
  await page.waitForTimeout(120);
  ok(await page.evaluate(() => { const l = window.orbiflow.stage.deco.loop; return !!(l && l.cap && l.cap[3] > 0.6 && l.cap[3] < 1.5); }), 'the loop Cut will pinch is drawn round the two (they stand side by side: nothing has to move)');
  ok(/2\.63 long/.test(await page.textContent('#sub3')), 'the cut that would be made is announced (2.63 long)');
  await page.keyboard.press('Escape');
  ok((await state(page)).sel.length === 0, 'Escape lets go');
  await page.waitForTimeout(350);
  ok(await page.evaluate(() => { const b = document.getElementById('cut'); return b.disabled && !b.classList.contains('flash') && getComputedStyle(b).boxShadow === 'none'; }), 'and Cut is plain again');
  await snap(page, 'before');
  await page.mouse.click(a[0], a[1]); await page.mouse.click(b[0], b[1]);
  // (until Thu 24 Dec 2026 the figure that was cut was two balls on a neck, and these asked how each spike pointed. Now the page's own shape is cut, body-figure.js, and they ask how its cone points stand)
  const before = await shapeOf(page);
  await watchShape(page);
  await page.click('#cut');
  await rest(page);
  const { at: cut, seen } = await watched(page);
  {
    // (how far the cone points have gone, of their whole way, picture by picture)
    const far = seen.map((names) => turnedApart(before, cut, before.names, names)), whole = turnedApart(before, cut), share = far.map((w) => w.way / whole.way);
    ok(whole.way > 0.02 && share[0] < 0.05 && share.some((v) => v > 0.05 && v < 0.95) && share.every((v, i) => !i || v > share[i - 1] - 0.01), 'the figure starts to come apart, and goes on by degrees until its two pieces stand', `(${share.filter((v) => v > 0.05 && v < 0.95).length} pictures of it on the way, of ${share.length})`);
    // his ask of 29 Nov: "excessive rotations ... rotate the corners less"
    // (the balls went as they were, and the limit was 1e-4 of a degree. The shape's rims are rounded as they open, and what lies near goes along a little: 0.003 here, and 0.02 at the most on the surfaces tried)
    const t = Math.max(whole.turn, ...far.map((w) => w.turn));
    ok(t < 0.05 && whole.way < 0.1, 'Cut turns no cone point of the figure: it parts where the two stand', `(${t.toFixed(4)} degrees at most between two of one piece; each goes ${whole.way.toFixed(3)} of the figure's size)`);
  }
  st = await state(page);
  ok(st.cuts.length === 1 && st.pieces.length === 2 && st.sel.length === 0, 'one cut, two pieces, nothing chosen');
  ok(Math.abs(st.cuts[0].len - 2.6339) < 1e-3 && Math.abs(st.cuts[0].tw) < 1e-9, 'the cut round P and Q of the default 3333: length 2.634, twist 0');
  await snap(page, 'after');
  const moved = await diff(page, 'before', 'after');
  ok(moved < 0.002, 'Cut does not move the pattern', `(${(moved * 100).toFixed(3)} % of its pixels differ${moved ? ', within ' + (await box(page)) : ''})`);
  ok((await page.locator('.card').count()) === 1 && (await page.locator('.card input[type=range]').count()) === 2, 'a card with a Length and a Twist');
  ok((await page.locator('.feat[data-cut]').count()) === 1, 'and a chip for the cut, as a feature');
  {
    const gap = gapOf(cut);
    ok(cut.pieces.length === 2 && cut.pieces.every((p) => p.rims.length === 1) && gap > 0.05 && gap < 0.2 && Object.keys(cut.numbers).length === 1, 'the figure is two pieces, each with an open neck, and the number of the cut stands between them', `(${cut.pieces.map((p) => p.rims.length).join(' and ')} open; ${gap.toFixed(3)} of its size from one to the other)`);
  }
  // sliders
  await setRange(page, 1, 0.2); await waitFrames(page, 2);
  st = await state(page);
  ok(Math.abs(st.cuts[0].tw - 0.2) < 1e-9, 'the Twist slider sets the twist');
  await snap(page, 'twisted');
  ok((await diff(page, 'after', 'twisted')) > 0.02, 'a twist changes the pattern');
  {
    // (it turned the far ball. On the page's own shape a slider moves the print, and the shape stands. Beside the Pattern the shape is bare: the print is looked at with the Surface in front)
    const off = movedBy(cut, await stands(page));
    // (each time once the line of the Twist has gone, 0.9 s after the hand: src/body-twist.js)
    const look = async (name) => { await page.waitForTimeout(1100); await rest(page); await lookAt(page, name); };
    await mainTab(page, 'surface'); await look('by .2');
    await setRange(page, 1, 0); await look('by 0');
    await setRange(page, 1, 0.2); await look('by .2 again');
    const [slid, back] = [await lookedApart(page, 'by .2', 'by 0'), await lookedApart(page, 'by .2', 'by .2 again')];
    ok(off < 1e-6 && slid > 0.02 && back < 0.002, 'and slides the print round the far piece of the figure, and no piece moves', `(${(100 * slid).toFixed(1)} % of the figure is another color, ${(100 * back).toFixed(2)} % with the twist as it was; the pieces go ${off.toExponential(0)} of its size)`);
    await mainTab(page, 'pattern'); await rest(page);
  }
  await setRange(page, 0, 3.4); await waitFrames(page, 2);
  ok(Math.abs((await state(page)).cuts[0].len - 3.4) < 1e-9, 'the Length slider sets the length');
  const addr = (await state(page)).address;
  // a tap on a carved cone point stands for its cut; nothing is left to cut in 3333
  a = await discAt(page, 0);
  await page.mouse.click(a[0], a[1]);
  st = await state(page);
  ok(st.sel.join() === 'f0' && !st.canCut, 'with every piece a pair of pants a tap still chooses, and Cut stays off');
  await page.keyboard.press('Escape');
  // the address brings it back
  await ctx.close();
  ({ ctx, page } = await open({ viewport: { width: 1440, height: 900 } }, addr));
  st = await state(page);
  ok(st.cuts.length === 1 && Math.abs(st.cuts[0].len - 3.4) < 1e-4 && Math.abs(st.cuts[0].tw - 0.2) < 1e-4, 'the address brings the shape and the cut back');
  // join
  await page.click('.card .join'); await settled(page);
  st = await state(page);
  ok(st.cuts.length === 0 && st.pieces.length === 1, 'Join makes one piece of the two');
  // ---- dragging: the pattern slides, the surface turns
  {
    const r2 = await page.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await snap(page, 'p0');
    await page.mouse.move(r2[0], r2[1]); await page.mouse.down(); await page.mouse.move(r2[0] + 60, r2[1] + 25, { steps: 6 }); await page.mouse.up();
    await settled(page); await snap(page, 'p1');
    ok((await diff(page, 'p0', 'p1')) > 0.05 && (await state(page)).sel.length === 0, 'a drag slides the pattern (and chooses nothing)');
    await page.mouse.move(r2[0], r2[1]); await page.mouse.wheel(40, -30); await page.waitForTimeout(350); await snap(page, 'p2');
    ok((await diff(page, 'p1', 'p2')) > 0.02, 'two fingers on a trackpad slide it too');
    await page.click('#reset2'); await settled(page);
    const v0 = await viewQ(page);
    const r3 = await page.evaluate(() => { const r = document.getElementById('c3').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.3]; });
    await page.mouse.move(r3[0], r3[1]); await page.mouse.down(); await page.mouse.move(r3[0] + 80, r3[1] + 30, { steps: 6 }); await page.waitForTimeout(100); await page.mouse.up();
    const v1 = await viewQ(page), tv = turnBy(v0, v1);
    ok(tv[1] > 0.5 && Math.abs(tv[0] / tv[1] - 30 / 80) < 0.02 && Math.abs(tv[2]) < 1e-9 && (await state(page)).sel.length === 0, 'a drag turns the surface the way it goes, about the line across it on the screen (and chooses nothing)', `(by ${Math.hypot(...tv).toFixed(3)}; the stroke is 0.684 long)`);
    await page.click('#reset3');
    ok(Math.hypot(...turnBy(v0, await viewQ(page))) < 1e-9, 'Reset view turns it back');
  }
  await ctx.close();
}, 14);
