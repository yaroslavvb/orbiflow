import { menuLabelsOn } from '../helpers/print-menu.mjs';
import {
  section, ok, waitFrames, openBare, open, openPrints, state, pickPrint, pickWeave, checkedPrint, rest, pick, inked, setRange,
} from '../harness.mjs';

// ---- open funnels
// ---- the list's one entry for the two weaves
// His note of Sat 5 Dec 2026, 22:22: "I should merge the weave and Kagome [categories] together. When Kagome is
// available, just use that. Just call it weave. Um, when Kagome is available, use Kagome, and when it's grayed out,
// grayed out, use weave." Until then the list had an entry "Kagome", grayed and tagged where no Kagome weave could be
// drawn. Now it has one entry for the two, "Weave", and nothing in it is grayed. Under it a surface is in the Kagome
// weave where that can be drawn and in the Weave elsewhere. Which of the two is settled when the entry is pressed and
// when a surface is picked or typed, and never under a slider (his rule of 30 Nov that nothing may jump while one
// moves); an address names either one, as before, and is shown as it says.
section('the list\'s one entry "Weave": the Kagome weave where it can be drawn, the Weave elsewhere', async () => {
  const { ctx: mc, page: M } = await open({ viewport: { width: 1280, height: 800 } }, 'k=3333&print=kagome', true, true);
  await rest(M);
  // (the long list, every print of the surface in it)
  const readList = async () => {
    if (!(await M.locator('#print-menu').isVisible())) await openPrints(M, true);
    await M.waitForSelector('#print-menu:not([hidden])');
    return M.evaluate(() => {
      const opts = [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden);
      return {
        names: opts.map((b) => b.querySelector('.print-name').textContent).join('|'),
        ticked: opts.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.print).join(),
        gray: opts.filter((b) => b.dataset.dim || b.disabled).length + document.querySelectorAll('#print-menu .print-note').length,
      };
    });
  };
  // (every line of it, and one ticked. `pants`: has the surface pairs of pants to show? Since Sat 19 Dec 2026 their line is not there where it has none, as on a wallpaper: noPrintOn, print-on.js)
  const one = (l, pants = true, mirrors = false) => l.names === menuLabelsOn(pants, mirrors).join('|') && l.ticked === 'weave' && l.gray === 0;
  const to = async (sig) => { await pick(M, sig); await M.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig); await rest(M); return state(M); };
  const chain = async () => { await pickPrint(M, 'chain'); await M.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving); };
  const note = () => M.evaluate(() => { const i = document.querySelector('#status i'); return i ? i.textContent : ''; });

  const l3333 = await readList();
  await M.keyboard.press('Escape');
  const closedEsc = await M.evaluate(() => document.getElementById('print-menu').hidden);
  const s3333 = await state(M);
  ok(one(l3333) && closedEsc && s3333.print === 'kagome' && s3333.kagomeOk, 'on 3333 in the Kagome weave the list has one entry for the two weaves, "Weave", and it is the ticked one; no entry is grayed or tagged; Escape closes the list', `(${l3333.names}; ticked: ${l3333.ticked}; grayed or tagged: ${l3333.gray})`);

  // (a surface the Kagome weave cannot be drawn on, picked while he is in it: the Weave, under the same entry)
  const s23i = await to('23∞'), l23i = await readList();
  ok(s23i.print === 'weave' && /&print=weave(&|$)/.test(s23i.address) && !s23i.kagomeOk && one(l23i), '23∞ picked from there is in the Weave (it has no simple closed geodesic: no Kagome weave), under the same ticked entry, and its address names the Weave', `(${s23i.print}, ${s23i.kagomeReason}; ${s23i.address})`);
  // (the entry pressed there: the Weave again. Named outright, as an address names it, the Kagome weave is still shown)
  await M.click('#print-menu .print-opt[data-print="weave"]'); await rest(M);
  const s23iW = await state(M);
  await M.evaluate(() => window.orbiflow.setPrint('kagome'));
  await M.waitForFunction(() => window.orbiflow.state().print === 'kagome' && !window.orbiflow.state().moving, null, { timeout: 8000 }).catch(() => null); await rest(M);
  const s23iK = await state(M), l23iK = await readList();
  await M.keyboard.press('Escape');
  ok(s23iW.print === 'weave' && s23iK.print === 'kagome' && /&print=kagome(&|$)/.test(s23iK.address) && one(l23iK), 'the entry pressed on 23∞ gives the Weave again; the Kagome weave named outright there, as an address names it, is what is shown, under the same entry', `(pressed: ${s23iW.print}; named: ${s23iK.address})`);

  // (a surface it can be drawn on: the Kagome weave)
  const s5 = await to('33333'), l5 = await readList();
  await M.mouse.click(20, 20); // (a click outside closes the list)
  const closedOut = await M.evaluate(() => document.getElementById('print-menu').hidden);
  ok(s5.print === 'kagome' && s5.kagomeOk && /&print=kagome(&|$)/.test(s5.address) && one(l5) && closedOut, '33333 picked next is in the Kagome weave, and a click outside closes the list', `(${s5.print}; ${s5.address.slice(-24)})`);
  const s22f = await to('22f'), s632 = await to('*632'), l632 = await readList();
  await M.keyboard.press('Escape');
  ok(s22f.print === 'weave' && !s22f.kagomeOk && s632.print === 'weave' && s632.kagomeReason === 'euclidean' && one(l632, false, true), '22f and the wallpaper ∗632, where no Kagome weave is drawn, are in the Weave', `(22f: ${s22f.print}, ${s22f.kagomeReason}; ∗632: ${s632.print}, ${s632.kagomeReason}; its list: ${l632.names}, ticked: ${l632.ticked})`);

  // (the entry pressed from another print)
  const back3333 = (await to('3333')).print;
  await chain();
  await pickWeave(M); await rest(M);
  const a3333 = await state(M);
  await chain();
  const chain237 = (await to('237')).print;
  await pickWeave(M); await rest(M);
  const a237 = await state(M);
  ok(back3333 === 'kagome' && a3333.print === 'kagome' && /&print=kagome(&|$)/.test(a3333.address) && chain237 === 'chain' && a237.print === 'weave' && /&print=weave(&|$)/.test(a237.address) && (await checkedPrint(M)) === 'weave', '"Weave" pressed from another print gives the Kagome weave on 3333 and the Weave on the triangle group 237, and each address names what is shown', `(3333: ${a3333.print}; 237: ${a237.print})`);

  // (a slider changes no print: o3 with its cut drawn long has no two Kagome bands that cross. Until Tue 29 Dec 2026 it was 3333 that stood here, cut, with its cuff drawn short: there two cross now, src/weave-across.js)
  await to('3333');
  await M.evaluate(() => { window.orbiflow.setDecompose(true); window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); window.orbiflow.cut(); }); await rest(M);
  await M.evaluate(() => window.orbiflow.choose(null)); await waitFrames(M, 2);
  await setRange(M, 0, 0.6); await rest(M);
  const cut3 = await state(M);
  await to('o3');
  const cut0 = await state(M);
  await setRange(M, 0, 7); await rest(M);
  // (the line under the picture is written with the next picture)
  await M.waitForFunction(() => /bands cross here/.test(document.getElementById('status').textContent), null, { timeout: 5000 }).catch(() => null);
  const drawn = await state(M), drawnNote = await note();
  await pickWeave(M); await rest(M);
  const drawnW = await state(M);
  await setRange(M, 0, 2.4); await rest(M);
  const home = await state(M);
  await pickWeave(M); await rest(M);
  const homeW = await state(M);
  ok(cut0.print === 'kagome' && cut0.cuts.length === 1 && drawn.print === 'kagome' && !drawn.kagomeOk && drawn.kagomeReason === 'no-crossings' && /bands cross here/.test(drawnNote) && !/Kagome/.test(drawnNote),
    'a slider changes no print: o3 with its cut drawn long, where no two bands of the Kagome weave cross, stays in the Kagome weave, and the line under the picture says so in the weave\'s name', `(at 7: ${drawn.print}, ${drawn.kagomeReason}; "${drawnNote}")`);
  ok(drawnW.print === 'weave' && /&print=weave(&|$)/.test(drawnW.address) && home.print === 'weave' && home.kagomeOk && homeW.print === 'kagome', 'the entry pressed there gives the Weave, which stays while the cut is drawn short again, where the Kagome weave can be drawn; pressed once more, it gives the Kagome weave', `(long, pressed: ${drawnW.print}; at 2.4: ${home.print}; pressed: ${homeW.print})`);
  ok(cut3.print === 'kagome' && cut3.kagomeOk, 'and 3333 with its cuff drawn short, 0.6 long, has a Kagome weave: its cuff and the band that crosses it', `(${cut3.print}, ${cut3.kagomeOk ? 'it can be drawn' : cut3.kagomeReason})`);
  await mc.close();

  // (an address names either one, and is shown as it says: the Weave where the Kagome weave could be drawn, the
  // Kagome weave where it cannot; a page left in "Weave" shows the next address that names no print in the surface's
  // own of the two)
  {
    const { ctx: ac, page: A } = await openBare({ viewport: { width: 1000, height: 800 } }, 'k=3333&print=weave');
    await rest(A);
    const w = await state(A), wt = await checkedPrint(A);
    await A.evaluate(() => { location.hash = 'k=23i&print=kagome'; }); await A.waitForFunction(() => window.orbiflow.state().sig === '23∞' && !window.orbiflow.state().moving); await rest(A);
    const k = await state(A), kt = await checkedPrint(A);
    await A.evaluate(() => { location.hash = 'k=2345'; }); await A.waitForFunction(() => window.orbiflow.state().sig === '2345' && !window.orbiflow.state().moving); await rest(A);
    const bare = await state(A);
    await A.evaluate(() => { location.hash = 'k=237'; }); await A.waitForFunction(() => window.orbiflow.state().sig === '237' && !window.orbiflow.state().moving); await rest(A);
    const bare2 = await state(A);
    ok(w.print === 'weave' && w.kagomeOk && wt === 'weave' && /&print=weave(&|$)/.test(w.address) && k.print === 'kagome' && !k.kagomeOk && kt === 'weave' && /&print=kagome(&|$)/.test(k.address),
      'an address that names the Weave shows the Weave, on 3333 too, where the Kagome weave can be drawn; one that names the Kagome weave shows it, on 23∞ too, where it has no band: the links made before this day show what they showed', `(${w.address.slice(-12)}: ${w.print}; ${k.address.slice(-13)}: ${k.print})`);
    ok(bare.print === 'kagome' && bare2.print === 'weave', 'and an address that names no print, opened while he is in "Weave", is shown in the surface\'s own of the two: 2345 in the Kagome weave, 237 in the Weave', `(2345: ${bare.print}; 237: ${bare2.print})`);
    await ac.close();
  }
  // (a phone: the same five entries, each large enough to tap, and the entry gives the same print)
  {
    const { ctx: pc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, 'k=2345', true, true);
    await rest(P);
    await openPrints(P, true); await P.waitForFunction(() => !document.getElementById('print-menu').hidden); await P.waitForTimeout(260); await waitFrames(P, 2);
    const g = await P.evaluate(() => { const m = document.getElementById('print-menu').getBoundingClientRect(); const o = [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { n: b.querySelector('.print-name').textContent, h: r.height, w: r.width }; }); return { names: o.map((x) => x.n).join('|'), least: Math.min(...o.map((x) => x.h)), inside: m.top >= 0 && m.left >= 0 && m.right <= innerWidth + 0.5 && m.bottom <= innerHeight + 0.5 }; });
    await P.click('#print-menu .print-opt[data-print="weave"]');
    await P.waitForFunction(() => window.orbiflow.state().print === 'kagome' && !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => null);
    await rest(P);
    const ps = await state(P);
    ok(g.names === menuLabelsOn(true).join('|') && g.least >= 40 && g.inside && ps.print === 'kagome' && (await checkedPrint(P)) === 'weave' && (await inked(P, 'c2')) > 6, 'on a phone the list has the same seven entries, each tall enough to tap and all on the screen, and "Weave" on 2345 is the Kagome weave', `(${g.names}; the least ${Math.round(g.least)} px tall; ${ps.print})`);
    await pc.close();
  }
}, 12);
