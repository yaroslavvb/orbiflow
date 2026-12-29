import {
  section, ok, waitFrames, openBare, open, state, pickPrint, pickWeave, checkedPrint, rest, pick, inked, viewsKeyOf,
} from '../harness.mjs';
import { famousStill } from '../helpers/famous-still.mjs';

// ---- his notes of Fri 4 Dec 2026 on what a surface opens with, and on one button: "for the bad orb-folds, when I
// click them, maybe the default view should be surface rather than pattern"; "There are some groups like freeze
// groups which only have one nice visualization, commas. So ... those special case visualizations should default to
// the working one because the rest aren't working"; "when zip it up has zero steps, I should just not [show] that
// button"; and "The button which [switches] between [Klein] disk, the half plane, and, Poincare disk should be at
// least 50% larger. Right now, it's kind of hard to click."
section('his notes of Fri 4 Dec 2026: what a surface opens with', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };
  const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const shown = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  /**
   * A group picked from the whole book as a visitor picks it: the book, then its symbol in a bag, or its bag's sign and its key.
   * (The whole book is what a hold of its key opens, or the right button of a mouse, since Sun 20 Dec 2026, 11:43: "the single
   * press should just give me these three, three tabs". A press opens the short one, which has no bags and no frieze.)
   */
  const fromBook = async (pg, id, cat = null) => {
    await pg.evaluate(() => window.orbiflow.famous.go(null));
    await pg.click('#famous-key', { button: 'right' }); await pg.waitForFunction(() => window.orbiflow.famous.state().open); await famousStill(pg);
    if (cat) { await pg.click(`.famous-sign[data-open="${cat}"]`); await pg.waitForFunction((c) => window.orbiflow.famous.state().cat === c, cat); await famousStill(pg); await pg.click(`.famous-tile[data-id="${id}"]`); }
    else await pg.click(`.famous-mini[data-id="${id}"]`);
    await pg.waitForFunction(() => !window.orbiflow.famous.state().open); await rest(pg);
  };
  const c3Painted = (pg) => pg.evaluate(() => {
    const c = document.getElementById('c3');
    if (!c || c.width * c.height <= 100) return false;
    window.orbiflow.stage.render(performance.now());
    const t = document.createElement('canvas'); t.width = 48; t.height = 48;
    const g = t.getContext('2d'); g.drawImage(c, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data; let lit = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 16) lit++;
    return lit > 16;
  });

  // -- a bad orbifold opens on its Surface: by its bare address, and when the field is left with it. (The four bad
  // ones have had no bag in the book since the afternoon of 4 Dec; the showcase's list still links them, by a bare
  // address.)
  {
    const { ctx, page: B } = await open(desk, 'k=23', true, true);
    await rest(B);
    let s = await state(B);
    const noBag = await B.evaluate(() => { const t = window.orbiflow.famous.tree(); return !t.cats.some((c) => c.id === 'bad-orbifolds') && !t.entries.some((e) => /^bad-/.test(e.id)); });
    ok(noBag && s.kind === 'B' && s.sig === '23' && s.main === 'surface' && !/tab=/.test(s.address) && (await B.getAttribute('#tab-surface', 'aria-selected')) === 'true' && (await c3Painted(B)), 'the bare address of a bad orbifold opens on its Surface, drawn (a bad orbifold has no pattern), and the address names no tab: it is what a bad orbifold opens with', `(${s.sig}: ${s.main}; ${s.address.slice(0, 40)})`);
    await fromBook(B, '237', 'hyperbolic-triangles');
    s = await state(B);
    ok(s.sig === '237' && s.kind === 'H' && s.main === 'pattern' && !/tab=/.test(s.address) && (await inked(B, 'c2')) > 12, 'the next surface that is not bad, picked from the book, has the Pattern in front again, painted', `(${s.sig}: ${s.main})`);
    await B.fill('#custom-in', '23'); await rest(B);
    const typing = await state(B);
    await B.keyboard.press('Enter'); await rest(B);
    s = await state(B);
    const left = await B.evaluate(() => document.activeElement !== document.getElementById('custom-in'));
    ok(typing.kind === 'B' && typing.sig === '23' && typing.main === 'pattern' && left && s.sig === '23' && s.main === 'surface' && (await c3Painted(B)), 'a bad orbifold typed into the field stays on the Pattern while the field is typed in (237 passes 2 and 23 on its way, and the page must not flip under the keys); Enter, which leaves the field, puts it on its Surface', `(typing: ${typing.main}; left: ${s.main})`);
    await B.fill('#custom-in', '237'); await rest(B);
    s = await state(B);
    await B.evaluate(() => document.getElementById('custom-in').blur()); await rest(B);
    ok(s.sig === '237' && s.main === 'pattern' && (await state(B)).main === 'pattern', 'and the next surface typed that is not bad has the Pattern in front again, as soon as it is typed', `(${s.sig}: ${s.main})`);
    await B.fill('#custom-in', '*3'); await rest(B);
    const typing2 = (await state(B)).main;
    await B.click('h1'); await rest(B);
    s = await state(B);
    ok(typing2 === 'pattern' && s.sig === '*3' && s.kind === 'B' && s.main === 'surface', 'a click elsewhere leaves the field too: the mirror teardrop ∗3 is on its Surface', `(typing: ${typing2}; left: ${s.main})`);
    await B.click('#tab-pattern'); await waitFrames(B, 2);
    const his = await state(B);
    await B.click('#tab-surface'); await waitFrames(B, 2);
    await pick(B, '237'); await rest(B);
    s = await state(B);
    ok(his.main === 'pattern' && /&tab=pattern/.test(his.address) && s.sig === '237' && s.main === 'surface' && /&tab=surface/.test(s.address), 'a tab he turns himself is his: with the bad orbifold up he looks at the Pattern (the diagram of why it is bad; the address says tab=pattern there) and goes back to the Surface, and the next surface stays on the Surface, where he left the page', `(${his.main} → ${s.main})`);
    await pick(B, '*23'); await rest(B);
    const kept = (await state(B)).main;
    await pick(B, '*237'); await rest(B);
    s = await state(B);
    ok(kept === 'surface' && s.sig === '*237' && s.main === 'surface', 'with the Surface in front by his own choice, a bad one typed changes nothing, and the next surface is on the Surface too', `(${kept} → ${s.main})`);
    const byHash = async (h, sig) => { await B.evaluate((h) => { location.hash = h; }, h); await B.waitForFunction((w) => window.orbiflow.state().sig === w, sig, { timeout: 10000 }); await rest(B); return state(B); };
    const a = [await byHash('k=*23&tab=pattern', '*23'), await byHash('k=3333', '3333'), await byHash('k=3', '3'), await byHash('k=237', '237'), await byHash('k=*3&tab=surface', '*3'), await byHash('k=2222', '2222')];
    ok(a.map((x) => x.main).join() === 'pattern,pattern,surface,pattern,surface,pattern' && /&tab=pattern/.test(a[0].address) && !/tab=/.test(a[2].address) && !/tab=/.test(a[4].address) && a[2].kind === 'B',
      'an address is as it was but for this: a bad orbifold\'s names the Pattern to have it (tab=pattern), and without a tab it has the Surface; the surface after it, by a bare address, has the Pattern', `(${a.map((x) => x.sig + ' ' + x.main).join('; ')})`);
    await ctx.close();
  }

  // -- a frieze opens in the commas (from a page in the chainmail: an address with no print in it. On the page with no
  // address, which is in the Jets since Sat 5 Dec 2026, a frieze comes up in the Jets: the section of that day's note)
  {
    const { ctx, page: F } = await open(desk, 'k=3333', true, true);
    await rest(F);
    let s = await state(F);
    const p0 = s.print;
    await fromBook(F, 'frieze-ii');
    s = await state(F);
    ok(p0 === 'chain' && s.sig === '∞∞' && s.kind === 'E' && s.print === 'scrolls' && (await checkedPrint(F)) === 'scrolls' && /(^|&)print=scrolls(&|$)/.test(s.address) && (await inked(F, 'c2')) > 6, 'a frieze picked while the page is in the chainmail opens in Scrolls, the first of the prints of figures, which show a strip as it is (the commas stood here until Sun 6 Dec 2026); the list of prints says so, and the address names it', `(${s.sig} in ${s.print}; ${s.address.slice(0, 30)})`);
    await fromBook(F, '237', 'hyperbolic-triangles');
    s = await state(F);
    ok(s.sig === '237' && s.print === 'chain' && (await checkedPrint(F)) === 'chain' && /(^|&)print=chain(&|$)/.test(s.address) && (await inked(F, 'c2')) > 12, 'the next surface that is no frieze is in the chainmail again: the page was not left in Scrolls by the visit', `(${s.sig} in ${s.print})`);
    await pickWeave(F); await rest(F);
    const on237 = (await state(F)).print;
    await fromBook(F, 'frieze-22i');
    const onStrip = (await state(F)).print;
    await pick(F, '3333'); await rest(F);
    s = await state(F);
    ok(on237 === 'weave' && onStrip === 'scrolls' && s.sig === '3333' && s.print === 'kagome' && /&print=kagome(&|$)/.test(s.address) && (await checkedPrint(F)) === 'weave', 'a print he chose himself, the Weave, comes back the same way: the frieze 22∞ in Scrolls, then 3333 under "Weave" again, which there is the Kagome weave (237, where he chose it, has none and showed the Weave)', `(237 in ${on237}; 22∞ in ${onStrip}; ${s.sig} in ${s.print})`);
    await pick(F, '∞*'); await rest(F);
    const typed = (await state(F)).print;
    await pickPrint(F, 'chain'); await F.waitForFunction(() => window.orbiflow.state().print === 'chain'); await rest(F);
    s = await state(F);
    const addr = s.address;
    ok(typed === 'scrolls' && s.sig === '∞*' && s.print === 'chain' && /&print=chain(&|$)/.test(addr), 'a typed frieze opens in Scrolls too; a print he then chooses there himself is his, and the address names it, the chainmail included', `(${addr.slice(0, 40)})`);
    await ctx.close();
    const tries = [];
    // (an address with no print in it: the page's own print, the Jets, which run on a strip too, since his note of
    // Sat 5 Dec 2026, 17:25. Until then: the commas of a frieze, the chainmail of every other surface.)
    for (const [hash, want] of [['k=ii', 'jets'], ['k=22i', 'jets'], ['k=*22i', 'jets'], ['k=ii&print=chain', 'chain'], ['k=22i&print=rings', 'rings'], ['k=ii&print=commas', 'commas'], ['k=3333', 'jets'], ['k=*632', 'jets']]) {
      const { ctx: ac, page: A } = await openBare(desk, hash);
      await A.waitForFunction((want) => window.orbiflow.state().print === want, want, { timeout: 15000 }).catch(() => null);
      if (want === 'jets') { await A.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets(), null, { timeout: 15000 }).catch(() => null); await A.evaluate(() => window.orbiflow.jetsStep(60)); await waitFrames(A, 3); } else await rest(A);
      const a = await state(A);
      if (a.print !== want || !new RegExp('(^|&)print=' + want + '(&|$)').test(a.address) || (await inked(A, 'c2')) <= 4) tries.push(`${hash}: ${a.print}, ${a.address.slice(0, 40)}`);
      await ac.close();
    }
    ok(tries.length === 0, 'a page opened on an address that names no print is in the Jets, a frieze\'s too (∞∞, 22∞, ∗22∞: the Jets stream on a strip), and 3333 and ∗632; an address that names a print is in that print, a frieze\'s in the chainmail too; and every address the page writes names its print', tries.join('; '));
  }

  // -- a tube opens on the band: his note of Mon 14 Dec 2026, 15:51, at ×f, "a best view would be a conformal bend, the point-caress strip ... wire it up where it's default for
  // appropriate OrbiFolds, like the XF". (Which surfaces those are: test/chart.test.js. A link of before, and a view that was chosen: test/address-page.test.js)
  {
    const bad = [], told = [];
    /** In how many of eight upright strips, side by side, the picture has something in it. */
    const strips = (pg) => pg.evaluate(() => { const { w, data: d } = window.orbiflow.shot(), h = d.length / 4 / w; let n = 0; for (let k = 0; k < 8; k++) { const seen = new Set(); for (let y = 0; y < h; y += 3) for (let x = Math.floor((k * w) / 8); x < ((k + 1) * w) / 8; x += 5) { const i = 4 * (y * w + x); seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); } if (seen.size > 4) n++; } return n; });
    for (const [where, how, go] of [['a wide page', desk, pick], ['a phone', phone, (pg, sig) => pg.evaluate((h) => { location.hash = h; }, 'k=' + sig)]]) {
      const { ctx, page: T } = await openBare(how, 'k=xf');
      for (const [sig, wants, shown = sig] of [['xf', 'band', 'f×'], ['f*', 'band'], ['oo', 'disc'], ['ff', 'band'], ['22f', 'band'], ['23f', 'disc']]) {
        // (in the chainmail from the second on: the Jets have ink in a few places of a phone's strip, and nothing can be counted on them)
        if (sig === 'f*') await T.evaluate(() => window.orbiflow.setPrint('chain'));
        if (sig !== 'xf') await go(T, sig);
        await T.waitForFunction((w) => window.orbiflow.state().sig === w, shown, { timeout: 15000 }).catch(() => null); await rest(T);
        const s = await state(T), on = wants === 'band', key = await viewsKeyOf(T), b = await T.evaluate(() => window.orbiflow.band()), n = await strips(T);
        told.push(`${s.sig} on ${where}: ${s.chart}, ${n} of 8 strips`);
        if (!(s.sig === shown && s.chart === wants && /&chart=band(&|$)/.test(s.address) === on && key.shown === `ic-${wants}` && !!b === on && (!on || (b.kind === 'funnel' && Math.abs(b.depth) < 1e-6 && b.off < 1e-6 && n === 8)))) bad.push(`${sig} on ${where}: ${s.sig} in the ${s.chart}, the key shows ${key.shown}, ${JSON.stringify(b)}, ${n} of 8 strips, ${s.address.slice(0, 60)}`);
      }
      await ctx.close();
    }
    ok(bad.length === 0 && told.length === 12, 'a surface whose pattern goes round one closed line opens on the band: ×f by its bare address, and f∗, ff and 22f after it; that line lies level across the middle, the picture is drawn from side to side, the key of the views shows the band, and the address names it; oo and 23f, between them, open in the disc', bad.length ? bad.join('; ') : `(${told.join('; ')})`);
  }

  // -- Zip it up has a button on every surface: on a kaleidoscope too since his note of Mon 28 Dec 2026, 14:43, "when I only have a single zip in the zip proof, I still want to include it"
  //    (until then it had none, for its one tile had nothing to zip: test/zip.test.js has the whole book)
  {
    const { ctx, page: Z } = await open(desk, 'k=3333&tab=surface', true, true);
    await rest(Z);
    let s = await state(Z);
    // (one key carries Unfold and Zip it up since his note of Mon 14 Dec 2026, 10:00: Zip it up stands on a surface
    //  where that key is on the figure and the page's predicate says the zipper can be had from it)
    const zipOn = async (pg) => (await shown(pg, '#unf-open')) && (await pg.evaluate(() => { const g = window.orbiflow.state().guest; return !g.key.hidden && g.can.zip; }));
    const on0 = [s.zipSteps, await zipOn(Z)];
    await pick(Z, '*237'); await rest(Z);
    s = await state(Z);
    const one = [s.sig, s.zipSteps, await zipOn(Z), await c3Painted(Z)];
    await pick(Z, '237'); await rest(Z);
    s = await state(Z);
    ok(on0.join() === '5,true' && one.join() === '*237,1,true,true' && s.zipSteps === 4 && (await zipOn(Z)), 'Zip it up stands on the surface of 3333 and of 237, and on the kaleidoscope ∗237, whose mirror is its single zip', `(steps: 3333 ${on0[0]}, ∗237 ${one[1]}, 237 ${s.zipSteps})`);
    const bad = [];
    for (const [sig, want] of [['*22', 1], ['*532', 1], ['*632', 1], ['*2222', 1], ['*23∞', 1], ['*∞∞', 1], ['*', 1], ['x', 1], ['1', 1], ['5.', 1], ['*5.', 1], ['.', 1], ['3*2', 3], ['oo', 5], ['22∞', 5]]) {
      await pick(Z, sig); await rest(Z);
      const z = await state(Z), up = await zipOn(Z);
      if (z.zipSteps !== want || !up) bad.push(`${sig}: ${z.zipSteps} steps, the button ${up ? 'shown' : 'not shown'}`);
    }
    ok(bad.length === 0, 'and so for the other kaleidoscopes, on the sphere and the plane too (∗22, ∗532, ∗632, ∗2222, ∗23∞), for whatever has a single zip (∗, ×, 1, 5•, ∗5•, •), and for those with more (3∗2, oo, 22∞)', bad.join('; '));
    await ctx.close();
    const { ctx: oc, page: O } = await open(desk, 'k=*237&tab=surface&zip=0', true, true);
    await O.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }); await waitFrames(O, 2);
    const z = await O.evaluate(() => window.orbiflow.zip.state());
    ok(z.open && z.steps === 1 && z.pos === 0 && z.drawn && z.word === 'h mx1! mx2! mx3! h-', 'an address written before, that opens the view on such a surface, still opens it: its one patch, with its one zip to come', `(${z.word}; ${z.steps} step)`);
    await oc.close();
  }

  // -- the key that changes the view. (Of the key that stepped through the charts he said "kind of hard to click";
  //    since his note of Mon 7 Dec 2026, 11:29, the views are chosen with the question mark under the picture and
  //    the rows of its note: "I actually like the question mark button at the bottom. It should be the default
  //    switcher for the view".)
  {
    const sizeOf = (pg) => pg.evaluate(() => {
      const r = (el) => el.getBoundingClientRect(), b = document.getElementById('views-key'), o = r(b), st = r(document.getElementById('stage2'));
      const others = ['dec', 'info-btn'].map((id) => document.getElementById(id)).filter((el) => el && el.checkVisibility({ visibilityProperty: true })).map(r);
      const meets = (p, q) => p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5;
      const rows = [...document.querySelectorAll('#views-rows .views-row')].filter((el) => el.getClientRects().length).map((el) => { const q = r(el); return { id: el.dataset.view, x: q.left, y: q.top, w: q.width, h: q.height }; });
      return { w: o.width, h: o.height, under: o.top >= st.bottom - 0.5 || (getComputedStyle(document.getElementById('slot-main')).position === 'fixed' && o.left >= document.querySelector('main.app').getBoundingClientRect().left), clear: others.every((q) => !meets(o, q)), other: others.length ? Math.min(...others.map((q) => q.width)) : 0, same: others.every((q) => Math.abs(q.width - o.width) < 0.5 && Math.abs(q.height - o.height) < 0.5), x: o.left, y: o.top, rows, open: window.orbiflow.views().open };
    });
    const up = (pg) => pg.waitForFunction(() => { const v = window.orbiflow.views(); return v.open && !v.sliding; }, null, { timeout: 4000 }).catch(() => null);
    const { ctx, page: C } = await open(desk, 'k=3333', true, true);
    await rest(C);
    const d = await sizeOf(C);
    ok(d.w >= 36 && d.h >= 36 && d.same && d.under && d.clear, 'the key that changes the view (the question mark) is 36 px or more for a mouse, at the one size of the keys beside it and clear of them, in the column over the picture\'s right side (under the picture until his notes of Fri 11 Dec 2026, 16:38 and 18:24)', `(${Math.round(d.w)} by ${Math.round(d.h)} px; its neighbours ${Math.round(d.other)} px)`);
    const c0 = (await state(C)).chart;
    await C.mouse.click(d.x + d.w - 3, d.y + d.h - 3); await up(C); await waitFrames(C, 3);
    // (the three of the list: the log-radial disc has the place that Klein's had there since Sun 20 Dec 2026, his note of 11:24)
    const n = await sizeOf(C), r1 = n.rows.find((q) => q.id === 'log'), r2 = n.rows.find((q) => q.id === 'band');
    if (r1) { await C.mouse.click(r1.x + r1.w - 3, r1.y + r1.h - 3); await rest(C); }
    const c1 = (await state(C)).chart;
    if (r2) { await C.mouse.click(r2.x + 3, r2.y + 3); await rest(C); }
    const c2 = (await state(C)).chart;
    ok(n.open && n.rows.length === 3 && n.rows.every((q) => q.h >= 44 && q.w >= 200) && c0 === 'disc' && c1 === 'log' && c2 === 'band', 'a click 3 px inside its far corner opens the note; each view\'s row there is 44 px tall or more and 200 px wide or more, a click 3 px inside the far corner of one changes the chart, and one 3 px inside the near corner of another changes it again', `(${c0} → ${c1} → ${c2}; rows ${n.rows.map((q) => Math.round(q.w) + ' by ' + Math.round(q.h)).join(', ')} px)`);
    await ctx.close();
    const { ctx: pc, page: P } = await open(phone, 'k=3333', true, true);
    await rest(P);
    const p = await sizeOf(P);
    await P.touchscreen.tap(p.x + p.w - 4, p.y + p.h - 4); await up(P); await waitFrames(P, 6);
    const pn = await sizeOf(P), pr = pn.rows.find((q) => q.id === 'log');
    if (pr) { await P.touchscreen.tap(pr.x + pr.w - 4, pr.y + pr.h - 4); await rest(P); }
    const pcChart = (await state(P)).chart;
    ok(p.w >= 38 && p.h >= 38 && p.same && p.under && p.clear && pn.open && pn.rows.length === 3 && pn.rows.every((q) => q.w >= 44 && q.h >= 44) && pcChart === 'log', 'a phone: the key is 38 px, as the bar\'s other keys are (the key at the top was 46), clear of them; a finger at its corner opens the views, each a key of 44 px or more, and a finger at the corner of one changes the chart', `(${Math.round(p.w)} by ${Math.round(p.h)} px; the views' keys ${pn.rows.map((q) => Math.round(q.w) + ' by ' + Math.round(q.h)).join(', ')} px; ${pcChart})`);
    await pc.close();
  }
}, 16);
