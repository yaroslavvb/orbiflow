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

const FLAT = ['o', '2222', '442', '333', '632', '**', '*x', 'xx', '*2222', '22*', '22x', '2*22', '*442', '4*2', '*333', '3*3', '*632', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
/** The card at a tab, by itself: how much of it is under its foot, where its line stands at both ends of that, what a press on its first gray key has the line say, and whether the last thing in it comes clear of the foot. */
const footOf = (tab) => {
  const O = window.orbiflow, pop = document.getElementById('tc-pop'); O.tcCard(false); O.tcCard(tab);
  const note = () => document.getElementById('tc-note'), isIn = () => { const a = pop.getBoundingClientRect(), b = note().getBoundingClientRect(); return b.top >= a.top && b.bottom <= Math.min(a.bottom, innerHeight); }, more = pop.scrollHeight - pop.clientHeight, top = isIn(), fades = pop.dataset.goesOn === '1';
  pop.scrollTop = more; const last = document.getElementById('tc-panel').lastElementChild.getBoundingClientRect().bottom - pop.querySelector('.tc-foot').getBoundingClientRect().top, end = isIn(); pop.scrollTop = 0;
  const gray = pop.querySelector('[data-none="1"]'), why = gray?.title; gray?.click();
  return { tab, more, top, end, fades, last, why, said: gray ? note().textContent : null, seen: isIn() };
};
section('n-1231-210050: the foot of Time + Color stands at the card\'s edge. With the rows of the translations his phone has no room for all of a wallpaper\'s card, and its line is all that comes of a press on a gray key: it is in sight on every wallpaper and strip, and on surfaces with more generators; what goes on under it fades there, and the last thing in the card comes clear of it', async () => {
  const err0 = errors.length;
  for (const device of pickDevices('pixel-10,pixel-10-frame,ipad-frame')) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=442&print=clocks'), bad = [], seen = { looks: 0, slide: 0, said: 0 };
    await rest(P);
    for (const sig of device.viewport.width > 700 ? ['2222&tc=t12.r0.r0.r0', '*2222&tc=t12.r1.0.r1.0', '*2223&tc=t12.r0.0.r0.0'] : [...FLAT, '*2223', '*22222', '3*4', 'oo', '*532']) {
      await P.evaluate((s) => { window.orbiflow.tcCard(false); location.hash = `#k=${s}&print=clocks`; }, sig);
      await P.waitForFunction((s) => window.orbiflow.state().address.includes(`k=${s.split('&')[0]}&`) && !window.orbiflow.state().settling && !window.orbiflow.tc().info.wait, sig, { timeout: 15000 }).catch(() => bad.push(`${sig}: not there`));
      for (const tab of device.viewport.width > 700 ? ['time'] : ['color', 'time', 'coupled']) {
        const c = await P.evaluate(footOf, tab); seen.looks++; if (c.more > 10) seen.slide++; if (c.why) seen.said++;
        if (!c.top || !c.end || !c.seen || (c.why && c.said !== c.why + '.') || c.fades !== c.more > 10 || c.last > 0.5) bad.push(`${sig}: ${JSON.stringify(c)}`);
      }
    }
    ok(!bad.length && seen.slide > (device.viewport.width > 700 ? 1 : 30) && (seen.said > 20 || device.viewport.width > 700), `${device.name}: the card's line is in sight as the card opens, slid to its end, and after a press on a gray key, whose reason it says`, `${JSON.stringify(seen)} ${bad.slice(0, 4).join('; ')}`);
    if (device.viewport.width > 700) {
      // (the iPad's keyboard: what it comes to is not left under the foot)
      await P.evaluate(() => { location.hash = '#k=2222&print=clocks&tc=t12.r0.r0.r0'; }); await waitFrames(P, 8); await P.evaluate(() => { window.orbiflow.tcCard(false); window.orbiflow.tcCard('time'); }); await P.focus('#tc-tab-time');
      const stops = [];
      for (let i = 0; i < 30; i++) { await P.keyboard.press('Tab'); const at = await P.evaluate(() => { const e = document.activeElement, foot = document.querySelector('.tc-foot'); return !document.getElementById('tc-pop').contains(e) || foot.contains(e) ? null : [e.dataset.act, e.dataset.gen ?? '', Math.round(foot.getBoundingClientRect().top - e.getBoundingClientRect().bottom)]; }); if (!at) break; stops.push(at); }
      ok(stops.length > 9 && stops.every(([, , over]) => over >= 0), `${device.name}: the Tab key goes down the rows and each key that it comes to stands over the foot`, stops.map((x) => x.join(' ')).join(', '));
    }
    await ctx.close();
  }
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

/** Each row's permutation that is on, and how much of its chip is past the ends of the strip that it stands in; and how far the card is slid. */
const strips = (P) => P.evaluate(() => ({
  slid: document.getElementById('tc-pop').scrollTop, text: window.orbiflow.tc().text, note: document.getElementById('tc-note').textContent,
  rows: [...document.querySelectorAll('#tc-pop .tc-perm-strip')].map((s) => { const on = s.querySelector('[aria-checked="true"]'), a = s.getBoundingClientRect(), b = on.getBoundingClientRect(); return [on.dataset.val, Math.round(Math.max(0, a.left - b.left, b.right - a.right))]; }),
}));
section('n-1231-210050: with any permutation each row of Time + Color shows the one that it has, the translations\' as the generators\': at a link, after a press on another row, and when the tab comes back; and the card does not slide from under the finger for it', async () => {
  const err0 = errors.length;
  for (const device of pickDevices('laptop,pixel-10')) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=442&print=clocks&tc=p5.34210.34201'), press = device.touch ? 'tap' : 'click', seen = [], all = (c) => c.rows.length === 4 && c.rows.every(([, past]) => past <= 1);
    await rest(P);
    await P[press]('#print-tc'); await waitFrames(P, 6); await P[press]('#tc-tab-color'); await waitFrames(P, 4);
    seen.push(['at a link', await strips(P)]);
    // (by hand: a chip far along the first strip, and one of the second)
    for (const [gen, at] of [[0, -3], [1, 5], [1, -2]]) {
      const val = await P.evaluate(([gen, at]) => { const chips = [...document.querySelectorAll(`.tc-perm-strip[data-gen="${gen}"] .tc-pchip`)], chip = chips.at(at); chip.parentElement.scrollLeft = chip.offsetLeft - chip.parentElement.offsetLeft - 40; document.getElementById('tc-pop').scrollTop = 0; return chip.dataset.val; }, [gen, at]);
      await P[press](`.tc-perm-strip[data-gen="${gen}"] [data-val="${val}"]`); await waitFrames(P, 5);
      const c = await strips(P); seen.push([`row ${gen} = ${val}`, c]);
      ok(c.rows[gen][0] === val && !/Translation/.test(c.note), `${device.name}: a press on ${val} in row ${gen} puts that on, and the card's line names no translation`, JSON.stringify(c));
    }
    await P[press]('#tc-tab-time'); await waitFrames(P, 4); await P[press]('#tc-tab-color'); await waitFrames(P, 4);
    seen.push(['the tab again', await strips(P)]);
    ok(seen.every(([, c]) => all(c)) && new Set(seen.map(([, c]) => c.text)).size > 2, `${device.name}: the permutation that each of the four rows has is in sight every time`, seen.map(([what, c]) => `${what}: ${c.rows.map(([val, past]) => val + (past > 1 ? ` ${past} px out` : '')).join(' ')}`).join('; '));
    await ctx.close();
  }
  // (a mirror of ∗3222 that follows the first one stands under the edge of the card on his phone. Until Sat 2 Jan 2027 the card went up for it, and the strip that was pressed with it)
  const { ctx, page: T } = await openBare(contextOf(pickDevices('pixel-10')[0]), 'k=*3222&print=clocks&tc=p3.012.012.012.102');
  await rest(T); await T.tap('#print-tc'); await waitFrames(T, 6); await T.tap('#tc-tab-color'); await waitFrames(T, 4);
  const was = await strips(T); await T.tap('.tc-perm-strip[data-gen="0"] [data-val="2.1.0"]'); await waitFrames(T, 5);
  const now = await strips(T);
  ok(now.slid === was.slid && was.rows[3][0] === '1.0.2' && now.rows[3][0] === '0.1.2' && / follow, to fit the group/.test(now.note), 'on the phone the card stands still under the finger, though a row that is under its edge follows; the line says which', JSON.stringify([was, now]));
  await ctx.close();
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 15);
