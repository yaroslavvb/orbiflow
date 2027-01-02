import { menuLabelsOn } from '../helpers/print-menu.mjs';
import { section, errors, ok, waitFrames, openBare, openPrints, rest, inked } from '../harness.mjs';

// His voice note of Fri 11 Dec 2026, 12:09:09, spoken on his iPad with 23∞ up. The page's own record has him in the
// list of prints from 12:09:02 to 12:09:24: the Ripples, the Clocks, the Geodesics, then Scrolls and Voronoi.
// "I can get rid of the geodesics. Geodesics looks kind of weird." The entry left the list that day; asked that
// afternoon whether the print should go from the page altogether, he typed "remove geodesics". The page knows it no
// more: an address that names it opens the surface's own print, as one that names any print the page does not know.
section('his note of Fri 11 Dec 2026, 12:09 ("I can get rid of the geodesics. Geodesics looks kind of weird.") and his word that afternoon, "remove geodesics": the Geodesics are in no list of prints, on a desk, a tablet or a phone; the page does not know them, and an address that names them opens the surface\'s own print', async () => {
  const err0 = errors.length;
  // (neither surface has a mirror, and so neither shows the Checkerboard)
  const WANT = menuLabelsOn(true).join('|');
  const listOf = (pg) => pg.evaluate(() => {
    const m = document.getElementById('print-menu'), o = [...m.querySelectorAll('.print-opt')], up = o.filter((b) => !b.hidden);
    return { all: o.map((b) => b.dataset.print).join(), names: up.map((b) => b.querySelector('.print-name').textContent.trim()).join('|'), ticked: (o.find((b) => b.getAttribute('aria-checked') === 'true') || { dataset: {} }).dataset.print || '',
      shown: !m.hidden && m.getBoundingClientRect().height > 0 && up.every((b) => { const q = b.getBoundingClientRect(); return q.height >= 20 && q.top >= -0.5 && q.bottom <= innerHeight + 0.5; }),
      prints: window.orbiflow.state().prints, print: window.orbiflow.state().print, address: window.orbiflow.state().address };
  });
  const sizes = [
    ['a desk (1280 by 800)', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, false],
    ['a tablet on its side (1376 by 836, touch)', { viewport: { width: 1376, height: 836 }, hasTouch: true, colorScheme: 'dark' }, true],
    ['a phone (390 by 844)', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, true],
  ];
  const seen = [];
  for (const [name, ctxOpts, touch] of sizes) {
    const { ctx, page: P } = await openBare(ctxOpts, 'k=2345&print=jets');
    await rest(P);
    await openPrints(P, true);                                              // (the long list, and on a phone it slides open)
    if (touch) await P.waitForTimeout(300);
    await waitFrames(P, 6);
    seen.push({ name, ...(await listOf(P)) });
    await ctx.close();
  }
  ok(seen.every((l) => l.names === WANT && !/geodesics/.test(l.all) && l.shown),
    'the list of prints holds the same lines on a desk, on a tablet on its side and on a phone, all in sight, and no Geodesics among them',
    `(${seen.map((l) => `${l.name}: ${l.names}${l.shown ? '' : ', not all in sight'}`).join('; ')})`);
  ok(seen.every((l) => !(l.prints || []).includes('geodesics')), 'and the page does not know the print', `(${(seen[0].prints || []).join(' ')})`);

  // (an address of before, that names them: the surface's own print comes up, and the list is the same)
  const { ctx, page: A } = await openBare({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'k=3333&print=geodesics');
  await rest(A);
  await A.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets(), null, { timeout: 20000 }).catch(() => null);
  await openPrints(A, true); await waitFrames(A, 4);
  const a = await listOf(A), lit = await inked(A, 'c2');
  ok(a.print === 'jets' && /(^|&)print=jets(&|$)/.test(a.address) && !/geodesics/.test(a.address) && a.names === WANT && a.ticked === 'jets' && a.shown && lit > 6,
    'an address of before that names the Geodesics opens the surface\'s own print, the Jets on 3333, lit; the address names the Jets, and the list is the same',
    `(${a.print}; ${a.address}; ${a.names}; ticked ${a.ticked}; ink ${lit})`);
  await ctx.close();
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 5);
