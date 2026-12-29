import path from 'node:path';
import { here, section, errors, ok, waitFrames, openBare, openPrints, rest } from '../harness.mjs';

// His voice notes of Fri 11 Dec 2026, 11:36:14, 11:41:54, 11:42:32 and 11:47:37, spoken while the notes before them
// were being built: four more about the interface. (A fifth, of 12:09, has the section after this one.)
section('his notes of Fri 11 Dec 2026, 11:36 to 11:47 ("in the Time and Color selector, if a period has no possible settings, gray it out"; "for the frieze patterns, make the flat strip the default view"; "Replace the time plus color and viscosity words with appropriate icons in the jets selector"; "make the default viscosity 50% higher"): a count of the card with nothing to set is gray; a frieze opens in its flat strip; drawings stand for the two words in the list of prints; the viscosity opens at 0.75', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };

  // ---- the viscosity, and the drawings in the list
  let { ctx: xc, page: P } = await openBare(desk, 'k=3333&print=jets');
  await rest(P);
  const vis = () => P.evaluate(() => { const s = window.orbiflow.state(); return { visc: s.jetsViscosity, address: s.address, range: document.getElementById('visc-range').value, out: document.getElementById('visc-out').textContent }; });
  const v0 = await vis();
  ok(v0.visc === 0.75 && v0.range === '0.75' && v0.out === '0.75' && !/(^|&)visc=/.test(v0.address),
    'the Jets open at a viscosity of 0.75, half as much again as the 0.5 they opened at; the slider and its number stand there, and the address says nothing of it',
    `(viscosity ${v0.visc}; the slider at ${v0.range}, "${v0.out}"; ${v0.address})`);
  await openPrints(P, true); await waitFrames(P, 3);
  const ico = await P.evaluate(() => {
    const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { w: r.width, h: r.height, seen: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
    const tc = document.getElementById('print-tc'), vl = document.querySelector('#print-visc .print-visc-lab'), vw = vl.querySelector('.jsr');
    // (the words a reader of the page sees in the two rows: what is left of their text when the words kept for a reader of the screen are taken out)
    const seenText = (el) => { const c = el.cloneNode(true); for (const x of c.querySelectorAll('.jsr, [aria-hidden="true"]')) x.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };
    return { tcIcons: [...tc.querySelectorAll('svg')].map(box), tcSeen: seenText(tc), tcName: tc.getAttribute('aria-label'), tcTitle: tc.title,
      viIcon: box(vl.querySelector('svg')), viWord: box(vw), viText: vw.textContent, viSeen: seenText(vl), viTitle: vl.title, range: document.getElementById('visc-range').getAttribute('aria-label'), row: box(tc), line: box(document.getElementById('print-visc')) };
  });
  ok(ico.tcIcons.length === 1 && ico.tcIcons[0].seen && ico.tcIcons[0].w >= 16 && ico.tcSeen === '' && ico.tcName === 'Time + Color' && ico.tcTitle === 'Time + Color'
      && ico.viIcon.seen && ico.viIcon.w >= 16 && ico.viWord.w <= 1.5 && ico.viText === 'Viscosity' && ico.viSeen === '' && ico.viTitle === 'Viscosity' && /viscosity/i.test(ico.range || ''),
    'in the Jets one drawing stands for the words Time + Color ("use a single icon", his note of Sat 12 Dec), and in the list of prints a drop where Viscosity stood: neither word is in sight, and each is still said to a reader of the screen and in a title',
    `(Time + Color: ${ico.tcIcons.length} drawing of ${ico.tcIcons[0] ? Math.round(ico.tcIcons[0].w) : '?'} px, in sight "${ico.tcSeen}", named "${ico.tcName}"; Viscosity: a drawing of ${Math.round(ico.viIcon.w)} px, in sight "${ico.viSeen}", titled "${ico.viTitle}")`);

  const slide = async (val) => { await P.evaluate((val) => { const r = document.getElementById('visc-range'); r.value = String(val); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, val); await waitFrames(P, 4); };
  await slide(0.5);
  const v1 = await vis();
  await slide(0.75);
  const v2 = await vis();
  ok(v1.visc === 0.5 && /(^|&)visc=0\.5(&|$)/.test(v1.address) && v2.visc === 0.75 && !/(^|&)visc=/.test(v2.address),
    'with the slider at 0.5, where it stood before, the address says so; back at 0.75 it says nothing again', `(${v1.address}; then ${v2.address})`);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);

  // ---- the card: a count with nothing to set is gray, and a press on it is told why
  const counts = (act, pg = P) => pg.evaluate((act) => [...document.querySelectorAll(`#tc-pop .tc-row .tc-chip[data-act="${act}"]`)].map((b) => ({ v: Number(b.dataset.val), gray: b.disabled || b.getAttribute('aria-disabled') === 'true', dead: b.disabled, none: b.dataset.none === '1', on: b.getAttribute('aria-checked') === 'true', title: b.title, opacity: Number(getComputedStyle(b).opacity) })), act);
  const said = (L) => L.map((c) => c.v + (c.on ? ' on' : '') + (c.gray ? ' gray' : '')).join(', ');
  const lineOf = (pg) => pg.evaluate(() => document.getElementById('tc-note').textContent);
  // (the page's own record of presses that changed nothing hears this event: skip-log-capture.js)
  const hear = (pg) => pg.evaluate(() => { window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ':' + e.detail.reason)); });
  const at = (pg, val) => pg.evaluate((val) => { const r = document.querySelector(`#tc-pop .tc-chip[data-act="m"][data-val="${val}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, val);
  const WHY = /^No offsets in (halves|thirds|quarters|fifths|sixths|eighths|twelfths) of the period on this surface$/;
  const cardH = (pg) => pg.evaluate(() => document.getElementById('tc-pop').getBoundingClientRect().height);
  const openCard = async () => { await P.click('#print-tc'); await waitFrames(P, 6); await P.click('#tc-tab-time'); await waitFrames(P, 4); };
  const to = async (sig) => { await P.fill('#custom-in', sig); await P.waitForFunction((s) => window.orbiflow.state().sig.replace(/∗/g, '*').replace(/∞/g, 'i') === s, sig, { timeout: 8000 }).catch(() => null); await rest(P); await P.waitForFunction(() => !window.orbiflow.tc().info.wait, null, { timeout: 8000 }).catch(() => null); await waitFrames(P, 6); };
  await to('*632'); await openCard();
  const m632 = await counts('m');
  ok(said(m632) === '2 on, 3 gray, 4, 5 gray, 6, 8, 12' && m632.filter((c) => c.gray).every((c) => c.none && !c.dead && c.opacity < 0.6 && WHY.test(c.title)) && m632.filter((c) => !c.gray).every((c) => c.opacity > 0.9 && !c.none),
    'on ∗632, whose generators are mirrors, a period can be cut in halves and no generator can take a third or a fifth of it: the counts 3 and 5 are gray and say why; the others are keys as they were',
    `(${said(m632)}; "${(m632.find((c) => c.gray) || {}).title || ''}")`);
  // (a press of the mouse on the gray 3, a real one at the chip, as a hand makes it)
  const line0 = await lineOf(P), tc0 = await P.evaluate(() => window.orbiflow.tc().text), h0 = await cardH(P);
  await hear(P);
  const c3 = await at(P, 3);
  await P.mouse.click(c3.x, c3.y); await waitFrames(P, 4);
  const m632b = await counts('m'), line1 = await lineOf(P), tc1 = await P.evaluate(() => window.orbiflow.tc().text), heard = await P.evaluate(() => window.__noops.slice()), h1 = await cardH(P);
  ok(said(m632b) === said(m632) && tc1 === tc0 && line1 === 'No offsets in thirds of the period on this surface.' && heard.join() === 'tc-m:none',
    'a press on the gray 3 sets nothing and is not dead: the card\'s line says why in a few words, as the gray scissors do, and the press goes into the page\'s record of presses that changed nothing',
    `(${said(m632b)}; the assignment "${tc0}" then "${tc1}"; the line: "${line1}"; recorded: ${heard.join() || 'nothing'})`);
  ok(h0 > 100 && Math.abs(h1 - h0) < 0.5, 'and the card keeps its height while the line says it: nothing under the hand shifts', `(${h0.toFixed(1)} px before, ${h1.toFixed(1)} px with the words)`);
  await P.waitForFunction((was) => document.getElementById('tc-note').textContent === was, line0, { timeout: 6000 }).catch(() => null);
  const line2 = await lineOf(P);
  ok(line2 === line0 && line0 !== line1, 'a moment later the line says again what it said before the press', `("${line0}"; then "${line1}"; then "${line2}")`);
  // (the arrow keys go along the row and choose: they step over a gray count)
  await P.focus('#tc-pop .tc-chip[data-act="m"][aria-checked="true"]');
  await P.keyboard.press('ArrowRight'); await waitFrames(P, 4);
  const k1 = await counts('m');
  await P.keyboard.press('ArrowRight'); await waitFrames(P, 4);
  const k2 = await counts('m');
  await P.keyboard.press('ArrowLeft'); await waitFrames(P, 4); await P.keyboard.press('ArrowLeft'); await waitFrames(P, 4);
  const k3 = await counts('m');
  ok(said(k1) === '2, 3 gray, 4 on, 5 gray, 6, 8, 12' && said(k2) === '2, 3 gray, 4, 5 gray, 6 on, 8, 12' && said(k3) === said(m632),
    'the right arrow goes from 2 to 4 and from 4 to 6, over the gray 3 and 5, and the left arrow back', `(${said(k1)}; ${said(k2)}; ${said(k3)})`);
  await P.evaluate(() => window.orbiflow.tc().card && document.getElementById('tc-close').click()); await waitFrames(P, 3);
  await to('333'); await openCard();
  const m333 = await counts('m');
  await P.click('#tc-tab-color'); await waitFrames(P, 6);
  const n333 = await counts('n');
  ok(said(m333) === '2 gray, 3 on, 4 gray, 5 gray, 6, 8 gray, 12' && m333.filter((c) => c.gray).every((c) => c.none && !c.dead && WHY.test(c.title))
    && said(n333) === '2 gray, 3 on, 4 gray, 5 gray, 6, 7 gray, 8 gray' && n333[0].title === 'No coloring of this surface in 2 colors'
    && n333.filter(c => c.gray).every(c => c.none && !c.dead && c.opacity < 0.6),
    'on 333 only multiples of three allow offsets in either row',
    `(time: ${said(m333)}; colours: ${said(n333)})`);
  await P.focus('[data-act="n"][data-val="3"]'); await P.keyboard.press('ArrowRight'); await waitFrames(P, 4);
  const onSix = (await counts('n')).find(c => c.on)?.v;
  await P.check('#tc-generic'); await waitFrames(P, 4);
  const generic333 = await counts('n');
  ok(onSix === 6 && said(generic333) === '2 gray, 3, 4, 5, 6 on, 7, 8',
    'the arrow skips unusable counts and Any permutation enables four colours but keeps two grey', said(generic333));
  await P.click('#tc-close'); await to('*23i'); await openCard(); await P.click('#tc-tab-color'); await waitFrames(P, 4);
  const before = await counts('n');
  await P.evaluate(() => { window.__noops = []; });
  const odd = await P.locator('[data-act="n"][data-val="3"]').boundingBox();
  await P.mouse.click(odd.x + odd.width / 2, odd.y + odd.height / 2); await waitFrames(P, 4);
  const after = await counts('n'), why = await lineOf(P), noops = await P.evaluate(() => window.__noops.join());
  ok(said(before) === '2 on, 3 gray, 4, 5 gray, 6, 7 gray, 8' && said(after) === said(before)
    && why === 'No offsets in 3 colors.' && noops === 'tc-n:none',
    '∗23∞ mirrors have no odd offset. A press explains why, leaves the choice alone and records a single no-op',
    `(${said(after)}, "${why}", ${noops})`);
  await xc.close();
  // (a finger: a phone, where nothing hovers and a title is never read)
  {
    const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
    const { ctx, page: T } = await openBare(phone, 'k=*632&print=jets');
    await rest(T);
    await T.waitForFunction(() => !window.orbiflow.tc().info.wait, null, { timeout: 8000 }).catch(() => null);
    await T.tap('#print-tc'); await waitFrames(T, 6);
    await T.tap('#tc-tab-time'); await waitFrames(T, 4);
    const t0 = await counts('m', T), th0 = await cardH(T);
    await hear(T);
    const c5 = await at(T, 5);
    await T.touchscreen.tap(c5.x, c5.y); await waitFrames(T, 6);
    const t1 = await counts('m', T), tl1 = await lineOf(T), theard = await T.evaluate(() => window.__noops.slice()), th1 = await cardH(T);
    ok(said(t0) === '2 on, 3 gray, 4, 5 gray, 6, 8, 12' && said(t1) === said(t0) && tl1 === 'No offsets in fifths of the period on this surface.' && theard.join() === 'tc-m:none' && th0 > 100 && Math.abs(th1 - th0) < 0.5,
      'on a phone (390 by 844) a finger on the gray 5 is told the same, in the card\'s line, and the sheet keeps its height', `(${said(t0)}; after the finger ${said(t1)}; the line: "${tl1}"; recorded: ${theard.join() || 'nothing'}; the sheet ${th0.toFixed(1)} px, then ${th1.toFixed(1)} px)`);
    await ctx.close();
  }

  // ---- a frieze opens in its flat strip; the ring is its second view, and the address names it
  // (every frieze of the page's own list, src/euclid-rosette.js, and none written out here: one added there is opened here.
  //  As it opens, with no print named, and with the Weave named: the view is the surface's, whatever the print)
  const { EUCLID_FRIEZES } = await import(path.join(here, '..', 'src', 'euclid-rosette.js'));
  const friezes = [];
  for (const sig of EUCLID_FRIEZES) {
    for (const print of ['', 'chain']) {
      const { ctx, page: F } = await openBare(desk, `k=${sig}${print ? '&print=' + print : ''}`);
      await rest(F);
      const f0 = await F.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, address: s.address, print: s.print }; });
      friezes.push({ sig, ...f0 });
      await ctx.close();
    }
  }
  ok(EUCLID_FRIEZES.length >= 7 && friezes.length === 2 * EUCLID_FRIEZES.length && friezes.every((f) => f.chart === 'plane' && !/(^|&)chart=/.test(f.address)),
    'every frieze of the page\'s own list opens in the flat strip, as it opens of itself and in the Weave, and its address names no view', `(${friezes.map((f) => `${f.sig} ${f.print}: ${f.chart}`).join('; ')})`);
  {
    const { ctx, page: F } = await openBare(desk, 'k=22i&print=chain&chart=ring');
    await rest(F);
    const r0 = await F.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, address: s.address }; });
    await F.evaluate(() => window.orbiflow.setChart('plane')); await rest(F);
    const r1 = await F.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, address: s.address }; });
    await F.evaluate(() => window.orbiflow.setChart('ring')); await rest(F);
    const r2 = await F.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, address: s.address }; });
    ok(r0.chart === 'ring' && /(^|&)chart=ring(&|$)/.test(r0.address) && r1.chart === 'plane' && !/(^|&)chart=/.test(r1.address) && r2.chart === 'ring' && /(^|&)chart=ring(&|$)/.test(r2.address),
      'the ring is the second view: an address that names it opens it, and the page names it in the address while it is up', `(${r0.address}; the strip: ${r1.address}; the ring again: ${r2.address})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 8);
