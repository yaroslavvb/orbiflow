import { section, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { GV_PHONE } from '../helpers/gv-phone.mjs';
import { gvPressZip } from '../helpers/gv-press.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';

section('his notes of Mon 7 Dec 2026, 10:46 and 11:40: Unfold\'s key at the lower right, its strip\'s keys at the left, no key back', async () => {
  const geo = (pg) => pg.evaluate(() => {
    const el = (id) => document.getElementById(id), g = el('stage3').getBoundingClientRect();
    const box = (id) => { const e = el(id); if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const r = e.getBoundingClientRect(); if (!(r.width > 0)) return null; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { l: r.left - g.left, t: r.top - g.top, r: g.right - r.right, b: g.bottom - r.bottom, w: r.width, h: r.height, hit: !!h && (h === e || e.contains(h)) }; };
    const pop = el('unf-pop');
    return { unf: box('unf-open'), kind: el('unf-open').dataset.kind || '', old: !!el('zip-open') || !!document.querySelector('.btn-zip'), sw: box('unf-kind'), zsw: box('zip-kind'), next: box('unf-next'), help: box('unf-help'), rail: box('unf-scrub'), nav: box('unf-nav'), znav: box('zip-nav'), fold: !!el('unf-fold'), note: pop.textContent.replace(/\s+/g, ' '), vw: innerWidth };
  });
  for (const [what, view] of [['a phone', GV_PHONE], ['a desk', { width: 1280, height: 860 }]]) {
    const { ctx: xc, page: P } = await open(view, 'k=333&tab=surface', true, true);
    await rest(P);
    let g = await geo(P);
    const shut = (await gvCorner(P)).unf;
    ok(g.unf && g.unf.hit && shut.top < 16 && Math.abs(shut.mid) <= 1.5 && g.unf.w >= 36 && g.unf.h >= 36 && g.kind === 'unf' && !g.old, `on ${what} the Unfold key stands at the top of the Surface, in the middle, while nothing is open (his note of Mon 21 Dec 2026, 12:19: "at the very top, center"; from Mon 7 Dec, 10:46, to then it stood at the lower right, "so that I can [reach] it on the phone", where it is still the last key of the strip of an open view), and no key at the lower left: the one key carries Zip it up too (his note of Mon 14 Dec 2026, 10:00: "it should be merged into a single icon")`, `(${g.unf ? Math.round(shut.top) + ' px from the top, ' + Math.round(shut.mid) + ' from the middle, ' + Math.round(g.unf.w) + ' px' : 'not there'})`);
    await P.evaluate(() => window.orbiflow.unfold.open(0.5)); await P.waitForFunction(() => window.orbiflow.unfold.state().open); await waitFrames(P, 3);
    g = await geo(P);
    const zipAt = g.sw ? g.sw.l : -99, unfAt = g.unf ? g.unf.l : -99;
    ok(!g.fold && g.unf && g.unf.r < 60 && g.unf.b < 60 && g.next && g.help && g.rail && g.next.hit && g.help.hit && g.next.l + g.next.w <= g.rail.l + 1 && g.rail.l + g.rail.w <= g.help.l + 1 && g.next.l < 0.25 * g.vw + 60 && g.sw && g.sw.hit && g.help.l + g.help.w <= g.sw.l + 1 && g.sw.l + g.sw.w <= g.unf.l + 1 && g.next.l >= 0 && g.next.l < 14, `open: the key on is at the strip\'s left, the rail after it and the question mark at its right (his note of Sat 12 Dec 2026, 17:23), and there is no key back ("only have controls on the left ... I don\'t need a reverse play button"); no key of the zipper\'s stands beside the scroll, whose keys start at the box\'s edge (his note of Tue 8 Dec 2026, 14:29): the zipper is the strip\'s last key, the switch to the other view (his note of Mon 14 Dec 2026, 15:12)`, `(keys at ${g.next ? Math.round(g.next.l) : '-'} and ${g.help ? Math.round(g.help.l) : '-'} px, the rail from ${g.rail ? Math.round(g.rail.l) : '-'})`);
    ok(g.unf && g.unf.hit && g.rail.l + g.rail.w <= g.unf.l + 1 && g.rail.w >= 100, 'the rail ends short of the Unfold key, which a press still reaches (it closes the view), and keeps a length worth dragging', `(the rail ${g.rail ? Math.round(g.rail.w) : 0} px)`);
    ok(!/key back|◀/.test(g.note) && /The rail goes back/.test(g.note), 'the note under the question mark speaks of no key back: the rail goes back');
    // (the way back, by the rail alone)
    await P.evaluate(() => window.orbiflow.unfold.to(1)); await waitFrames(P, 3);
    const rb = await P.evaluate(() => { const b = document.getElementById('unf-scrub').getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2 }; });
    await P.mouse.move(rb.r - 9, rb.y); await P.mouse.down(); for (let k = 1; k <= 10; k++) { await P.mouse.move(rb.r - 9 - (rb.r - rb.l + 20) * k / 10, rb.y); await waitFrames(P, 1); } await P.mouse.up(); await waitFrames(P, 4);
    const u = await P.evaluate(() => window.orbiflow.unfold.state());
    ok(u.open && u.j === 0 && u.stop === 'surface' && u.next === 'Unfold' && !u.nextQuiet, 'a drag of the rail from the pattern to its left end is the way back: the surface again, and the key says Unfold', `(at ${u.j})`);
    await P.click('#unf-open'); await P.waitForFunction(() => !window.orbiflow.unfold.state().open); await waitFrames(P, 3);
    await gvPressZip(P); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }); await waitFrames(P, 2);
    g = await geo(P);
    ok(g.znav && g.unf && g.unf.hit && g.kind === 'zip' && g.znav.l + g.znav.w <= g.unf.l + 1 && g.zsw && g.zsw.hit && Math.abs(g.unf.l - zipAt) <= 1 && Math.abs(g.zsw.l - unfAt) <= 1,
      'Zip it up and Unfold each keep their own place to the right of the rail when the view changes',
      `(Zip ${zipAt} → ${g.unf?.l}, Unfold ${unfAt} → ${g.zsw?.l})`);
    await xc.close();
  }
  { // (a surface with no unfolding. Until Fri 11 Dec 2026 it had no key, and the zipper's strip had the whole foot.
    // From then to Mon 14 Dec the key was there, gray, and said why (principle 6: no dead press; his ask of that day,
    // "try to find add unfolding animations to the missing categories", and the audit beside it). Since the one key
    // carries both views it brings Zip it up there, and Unfold is the gray switch at the end of the zipper's strip,
    // which says why. o33 stood here until Wed 9 Dec 2026, o∗ until n-1214-131309, and o∗234 until Thu 24 Dec 2026, when
    // every surface but those with nine cross-caps and more had an unfolding: so nine cross-caps, and beside them o∗234,
    // whose key is Unfold's now)
    const { ctx: xc, page: P } = await open(GV_PHONE, 'k=xxxxxxxxx&tab=surface', true, true);
    await rest(P);
    // (the scissors are away: one that comes with them on has the key when they are)
    await P.evaluate(() => { if (document.getElementById('work').dataset.dec === '1') window.orbiflow.setDecompose(false); }); await waitFrames(P, 4); await rest(P);
    const k0 = await P.evaluate(() => { const b = document.getElementById('unf-open'); return { kind: b.dataset.kind, none: b.dataset.none || '', off: b.getAttribute('aria-disabled') || '' }; });
    await P.click('#unf-open'); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }); await waitFrames(P, 2);
    const g = await geo(P), gray = await P.evaluate(() => { const b = document.getElementById('zip-kind'); return { none: b.dataset.none, off: b.getAttribute('aria-disabled'), why: b.dataset.why || '', name: b.getAttribute('aria-label') || '' }; });
    // (a press at the gray switch's place, as a hand's is: page.click waits for a key that is not said to be off)
    const at = await P.locator('#zip-kind').boundingBox();
    await P.mouse.click(at.x + at.width / 2, at.y + at.height / 2); await waitFrames(P, 3);
    const said = await P.evaluate(() => { const n = document.getElementById('key-note'); return { note: n ? n.textContent : '', on: n ? n.dataset.on : '', zip: window.orbiflow.zip.state().open, unf: window.orbiflow.unfold.state().open }; });
    ok(k0.kind === 'zip' && k0.none !== '1' && k0.off !== 'true' && g.unf && g.unf.hit && g.zsw && g.zsw.hit && gray.none === '1' && gray.off === 'true' && gray.why.length > 0 && /^Unfold: /.test(gray.name) && said.note === gray.why && said.on === '1' && said.zip && !said.unf && g.znav && g.znav.l + g.znav.w <= g.unf.l + 1, 'on a surface whose unfolding is not made yet (nine cross-caps) the one key brings Zip it up, and Unfold is on the zipper\'s strip all the same, the gray switch at its end: a press on it says why and the zipper stays (principle 6: no dead press); the strip ends short of the key as it does everywhere', `(the strip to ${g.znav ? Math.round(g.znav.l + g.znav.w) : '-'}, the key from ${g.unf ? Math.round(g.unf.l) : '-'}; the key ${k0.kind}, gray ${k0.none === '1'}; "${gray.why}", said: "${said.note}")`);
    // (o∗234, a handle with a mirror that has three corners of different kinds: the gray switch stood here for it)
    await P.goto(baseFor() + '#k=' + encodeURIComponent('o*234') + '&tab=surface'); await P.reload(); await rest(P);
    await P.evaluate(() => { if (document.getElementById('work').dataset.dec === '1') window.orbiflow.setDecompose(false); }); await waitFrames(P, 4); await rest(P);
    const k1 = await P.evaluate(() => { const b = document.getElementById('unf-open'); return { kind: b.dataset.kind, none: b.dataset.none || '', off: b.getAttribute('aria-disabled') || '', why: window.orbiflow.state().unfoldWhy }; });
    await P.click('#unf-open');
    const up = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.own && !window.orbiflow.zip.state().open; }, null, { timeout: 25000 }).then(() => true, () => false);
    await waitFrames(P, 3);
    const h = await geo(P), sw = await P.evaluate(() => { const b = document.getElementById('unf-kind'); return { none: b.dataset.none || '', off: b.getAttribute('aria-disabled') || '' }; });
    ok(k1.kind === 'unf' && k1.none !== '1' && k1.off !== 'true' && k1.why === '' && up && h.unf && h.unf.hit && h.sw && h.sw.hit && sw.none !== '1' && sw.off !== 'true' && h.rail && h.rail.l + h.rail.w <= h.sw.l + 1 && h.sw.l + h.sw.w <= h.unf.l + 1, 'and o∗234, which had that gray switch until Thu 24 Dec 2026, unfolds: the one key opens the page\'s own figure there, and the zipper is the last key of its strip, not gray', `(the key ${k1.kind}, "${k1.why}"; up ${up}; the rail to ${h.rail ? Math.round(h.rail.l + h.rail.w) : '-'}, the zipper from ${h.sw ? Math.round(h.sw.l) : '-'}, the key from ${h.unf ? Math.round(h.unf.l) : '-'})`);
    await xc.close();
  }
}, 6);
