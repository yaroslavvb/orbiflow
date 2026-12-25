import { section, ok, waitFrames, aboutRest, open, state, rest } from '../harness.mjs';

// ---- his notes of the evening of Thu 3 Dec 2026, on what stands on the page and when: "if I'm in the surface
// visualizer view, maybe I don't need the pattern. The pattern button maybe should disappear. It should only appear
// when I'm in the pattern visualizer"; "when I'm cutting things, you can remove the zip it up button. it should only
// be available in the original surface browser"; and of what the ⓘ says: "in the descriptions, I don't need the
// area. Maybe instead of the area, mention some interesting facts about it, where it came up".
section('his notes of the evening of Thu 3 Dec 2026: what stands where', async () => {
  const seen = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  // (the keys that are seen: one that is not offered leaves its place empty since his note of Thu 24 Dec 2026, 11:03, and the scissors stand before the others)
  const bar = (pg) => pg.evaluate(() => [...document.querySelectorAll('.win-bar .tabs, .win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.id !== 'print-tc').map((el) => el.id || 'tabs').join(' '));
  { const { ctx: xc, page: P } = await open({ viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=o33', true, true);
    await rest(P);
    const b0 = await bar(P), p0 = await seen(P, '#print-pick');
    await P.tap('#tab-surface'); await rest(P);
    const b1 = await bar(P), p1 = await seen(P, '#print-pick'), z1 = await seen(P, '#unf-open');
    ok(p0 && b0 === 'tabs print-pick views-key info-btn' && p1 && b1 === 'tabs dec print-pick info-btn', 'a phone: the list of prints is in the bar while the pattern is the picture, and while the Surface is (his note of Tue 22 Dec 2026, 12:23: "I don\'t see the pattern selector in the 3D view"); the scissors are in it while the Surface is the picture, and gone from it while the pattern is', `(${b0} / ${b1})`);
    await P.tap('#dec'); await rest(P);
    const z2 = await seen(P, '#unf-open'), d2 = (await state(P)).dec;
    await P.tap('#dec'); await rest(P);
    const z3 = await seen(P, '#unf-open');
    ok(z1 && d2 && !z2 && z3, 'a phone: the key of Unfold and Zip it up stands on the Surface while the scissors are off; with the scissors on it is gone, and it is back when they are let go');
    await P.tap('#tab-pattern'); await rest(P);
    ok((await seen(P, '#print-pick')) && (await bar(P)) === b0 && !(await seen(P, '#unf-open')), 'a phone: back on the pattern the list of prints is in the bar again');
    await xc.close();
  }
  { // (a desk: with the scissors on both pictures are on the screen, the pattern beside the Surface)
    const { ctx: dc, page: D } = await open({ viewport: { width: 1280, height: 900 } }, 'k=o33&tab=surface', true, true);
    await rest(D);
    // (under the painted figure the small pane is there to be painted from, and is not seen: opacity 0, page.css)
    const small = (pg) => pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('.slot-small')); return cs.opacity === '0' ? 'hidden' : cs.visibility; });
    const p0 = await seen(D, '#print-pick'), z0 = await seen(D, '#unf-open'), small0 = await small(D);
    await D.click('#dec'); await rest(D);
    const p1 = await seen(D, '#print-pick'), z1 = await seen(D, '#unf-open'), small1 = await small(D);
    ok(p0 && z0 && small0 === 'hidden' && p1 && !z1 && small1 === 'visible', 'a window 1280 px wide with the Surface as the picture: the list of prints (his note of Tue 22 Dec 2026, 12:23), and the key of Unfold and Zip it up on the figure. With the scissors on the pattern is on the screen beside it, the list stays in the bar, and that key is gone');
    await dc.close();
  }
  { const { ctx: ic, page: I } = await open({ viewport: { width: 1280, height: 900 } }, 'k=237&info=1', true, true);
    await rest(I);
    // (the card is over the page: it is put away, the surface typed, and the card brought up again)
    const told = async (sig) => { if (sig) { await I.evaluate(() => window.orbiflow.about.close()); await I.fill('#custom-in', sig); await I.waitForFunction((s) => window.orbiflow.state().sig === s, sig.replace(/i/g, '∞')); await I.evaluate(() => window.orbiflow.about.open()); await waitFrames(I, 2); await aboutRest(I); } return I.evaluate(() => document.getElementById('about').innerText.replace(/\s+/g, ' ').trim()); };
    const t237 = await told(''), t23i = await told('23i'), t2346 = await told('2346');
    ok(/237/.test(t237) && /Hurwitz/.test(t237) && /Klein/.test(t237) && /23∞/.test(t23i) && /modular/i.test(t23i) && ![t237, t23i, t2346].some((t) => /\barea\b/i.test(t)) && ![t237, t23i, t2346].some((t) => /What is drawn/.test(t)), 'the ⓘ\'s card says of a surface where it has come up (237: Hurwitz, and Klein; 23∞: the modular surface), and of none its area; no card leads to "What is drawn" any more', `(237: ${t237.length} letters; 23∞: ${t23i.length}; 2346, which has no card of its own: ${t2346.length})`);
    await ic.close();
  }
}, 8);
