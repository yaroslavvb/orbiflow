import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Thu 31 Dec 2026, 21:00 (n-1231-210050): "I'm looking at four star two, and I'm realizing one of the generators is translation. Actually, this is the case for all wallpapers. So in my color and time symmetries, also add the
// translation generators." The card in his own view, by a mouse, and on his phone where the rows are the most. What every row says and offers on every wallpaper and strip is held to all that there is in Node (test/tc-translations.test.js),
// and that the picture does what a row says is read off the Waves (the-waves-keep-to-the-colors-and-the-times.mjs).
const HIS = 'k=4*2&print=fields&marks=1&eq=crystal&size=1.25&v=-1.2237136_-0.9384787_-1.5707963';

/** The card as it stands: its rows in words, with what each offers, and where it stands. */
const read = (P) => P.evaluate(() => {
  const pop = document.getElementById('tc-pop'), { text, card, over } = window.orbiflow.tc(), r = pop.getBoundingClientRect(), stage = document.getElementById('stage2').getBoundingClientRect();
  return {
    text, tab: card.tab, on: over.on, type: over.type, at: over.at, to: over.to, w: stage.width, h: stage.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right, vw: innerWidth, vh: innerHeight, scroll: pop.scrollHeight - pop.clientHeight,
    rows: [...pop.querySelectorAll('.tc-gen')].map((e) => [e.querySelector('.tc-name').textContent, e.querySelector('.tc-what').textContent].filter(Boolean).join(' ')),
    offers: [...pop.querySelectorAll('.tc-gen')].map((e) => [...e.querySelectorAll('.tc-chip')].map((b) => b.textContent.replace(/\s+/g, '') + (b.getAttribute('aria-checked') === 'true' ? '!' : '') + (b.disabled ? '-' : '')).join(' ')),
    tabs: [...pop.querySelectorAll('.tc-tab')].map((e) => e.getBoundingClientRect().top + pop.scrollTop),
  };
});
const step = (c) => [c.to[0] - c.at[0], c.to[1] - c.at[1]];

section('n-1231-210050, his note of Thu 31 Dec 2026, 21:00, at 4∗2 in the Waves ("in my color and time symmetries, also add the translation generators"): under the generators stand the two translations in every tab, each lights its step over the picture and comes to the middle at a right press, and a press on one moves the generators that it follows from', async () => {
  const err0 = errors.length, { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), HIS);
  await rest(P);
  await P.click('#print-tc'); await waitFrames(P, 6);
  const ROWS = ['∗ mirror', 'P4 4-fold rotation', 'translation 1', 'translation 2'], seen = {};
  for (const tab of ['color', 'time', 'coupled']) { await P.click('#tc-tab-' + tab); await waitFrames(P, 4); seen[tab] = await read(P); }
  ok(Object.values(seen).every((c) => c.rows.join() === ROWS.join()), 'at his 4∗2 each of the three tabs has the mirror, the quarter of a turn and under them two translations', JSON.stringify(Object.values(seen).map((c) => c.rows)));
  ok(seen.color.offers.join('; ') === '0! +1; 0! +1; 0!-; 0!-', 'with two colors the mirror and the turn leave neither of them a choice, and its one chip says so', seen.color.offers.join('; '));

  // ---- what a row lights
  await P.click('#tc-tab-color'); await waitFrames(P, 4);
  const lit = [];
  for (const i of [2, 3]) { await P.hover(`.tc-gen[data-gen="${i}"] .tc-what`); await P.waitForFunction(() => window.orbiflow.tc().over.type === 'slide', null, { timeout: 5000 }).catch(() => null); await waitFrames(P, 6); lit.push(await read(P)); }
  const [a, b] = lit.map((c) => (c.at && c.to ? step(c) : [0, 0])), far = (v) => Math.hypot(...v);
  ok(lit.every((c) => c.on && c.type === 'slide') && far(a) > 60 && Math.abs(far(a) - far(b)) < 0.5 && Math.abs(a[0] * b[0] + a[1] * b[1]) < 1, 'the pointer on a row lights a step of that translation: the two are as long, a cell of the pattern, and at right angles', JSON.stringify([a, b]));

  // ---- a right press
  await P.mouse.move(500, 500); await P.mouse.down(); await P.mouse.move(610, 430, { steps: 6 }); await P.mouse.up(); await rest(P);
  if (!(await P.evaluate(() => window.orbiflow.tc().card.open))) { await P.click('#print-tc'); await waitFrames(P, 6); }
  await P.click('.tc-gen[data-gen="2"] .tc-what', { button: 'right' }); await rest(P); await waitFrames(P, 8);
  const mid = await read(P);
  ok(mid.at && Math.hypot((mid.at[0] + mid.to[0]) / 2 - mid.w / 2, (mid.at[1] + mid.to[1]) / 2 - mid.h / 2) < 1.5, 'a right press on its row brings that step to the middle', JSON.stringify([mid.at, mid.to, mid.w, mid.h]));

  // ---- four colors, where a translation can have two
  await P.click('[data-act="n"][data-val="4"]'); await waitFrames(P, 6);
  const four = await read(P);
  await P.click('.tc-gen[data-gen="2"] [data-act="col"][data-val="2"]'); await waitFrames(P, 8);
  const two = await read(P);
  ok(four.offers.slice(2).join('; ') === '0! +2; 0! +2' && two.text === 'c4.0.1' && two.offers.slice(1).join('; ') === '0 +1! +2 +3; 0 +2!; 0 +2!', 'with four colors each can move them by none or by two; a press on two moves the quarter of a turn one on, and the other translation goes with it; the address says the generators alone', JSON.stringify([four.offers, two.text, two.offers]));
  await ctx.close();

  // ---- his phone: ∗2222 has the most rows, four mirrors and the two
  for (const device of pickDevices('pixel-10,pixel-10-frame')) {
    const { ctx: small, page: T } = await openBare(contextOf(device), 'k=*2222&print=jets&tc=c4.2.0.2.0');
    await rest(T);
    await T.tap('#print-tc'); await waitFrames(T, 6);
    const all = [];
    for (const tab of ['color', 'time', 'coupled']) { await T.tap('#tc-tab-' + tab); await waitFrames(T, 4); all.push(await read(T)); }
    ok(all.every((c) => c.rows.length === 6 && c.top > c.vh / 3 && c.bottom <= c.vh + 0.5 && c.left >= 0 && c.right <= c.vw + 0.5) && new Set(all.map((c) => c.top)).size === 1 && all.every((c) => c.tabs.every((t) => Math.abs(t - all[0].tabs[0]) < 0.6)),
      `${device.name}: the card with the six rows of ∗2222 leaves the upper third of the picture free, and stands still from tab to tab`, JSON.stringify(all.map((c) => [c.rows.length, c.top, c.bottom, c.scroll])));
    await T.locator('.tc-gen[data-gen="5"] [data-act="pair"]').last().scrollIntoViewIfNeeded();
    await T.tap('.tc-gen[data-gen="5"] [data-act="pair"][data-val="2"]'); await waitFrames(T, 8);
    const last = await read(T);
    ok(/!$/.test(last.offers[5]) && last.text !== 'c4.2.0.2.0', `${device.name}: and the last row is a finger's way off`, `${last.text}; ${last.offers.join('; ')}`);
    await small.close();
  }
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
