import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames,
// hitches, fix the most impactful problems". Around a press in Time + Color his laptop lost pictures at fifty times the
// rate of the rest of the day: the card was written twice for each press on a chip and once more as the fluid answered,
// and the row that the pointer came to had its generator's copies found and drawn inside a picture's own callback, 3 to
// 9 ms of it for *642 on an M4. The class: every kind of chip on the card, and the three lists that light a generator
// over the picture.
// And the first press on the key for a surface: its generators' names were found inside it, where a mouse that comes to
// the key or a finger that goes down on it leaves the time for them before the press, and a page at rest the more.
// Counts, which are the same on every machine, and one time: a row that no slack has come for.

/** From now on: how often the card is written, and how often the generator's canvas is drawn, inside a picture and outside one: in a
 *  frame's callback, or in the task after it, where the page's loop draws ahead (src/ahead.js). */
const watch = (P) => P.evaluate(() => {
  const log = window.__press = { writes: 0, inside: 0, outside: 0 }, frame = window.requestAnimationFrame, clear = CanvasRenderingContext2D.prototype.clearRect;
  const inner = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  let deep = 0;
  window.requestAnimationFrame = (f) => frame.call(window, (t) => { deep++; try { f(t); } finally { deep--; } });
  CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas.id === 'tc-over') { if (deep || window.orbiflow.loop.stats().inTick) log.inside++; else log.outside++; log.ms = performance.now() - log.came; } return clear.apply(this, a); };
  window.addEventListener('pointermove', () => { log.came = performance.now(); }, true);
  Object.defineProperty(Element.prototype, 'innerHTML', { ...inner, set(v) { if (this.id === 'tc-pop') log.writes++; inner.set.call(this, v); } });
  // (what a click has to work out: the calls of Math while the page is told of it)
  const were = Object.fromEntries(Object.getOwnPropertyNames(Math).filter((k) => typeof Math[k] === 'function').map((k) => [k, Math[k]]));
  window.addEventListener('click', () => { log.sums = 0; for (const k in were) Math[k] = (...a) => { log.sums++; return were[k](...a); }; }, true);
  window.addEventListener('click', () => { Object.assign(Math, were); });
});
const take = (P) => P.evaluate(() => { const log = window.__press, got = { ...log }; log.writes = log.inside = log.outside = 0; return got; });
const NOTE = (P) => P.evaluate(() => (document.getElementById('tc-note') || {}).textContent || '');

section('a press on a chip writes Time + Color once, and the generator of the row under the pointer is drawn between two pictures, once, in all three lists', async () => {
  const err0 = errors.length, desk = contextOf(pickDevices('laptop')[0]);
  for (const sig of ['*642', '333', '*2223', '*532']) {
    const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=jets');
    await rest(P);
    await watch(P);

    // 1. The card: with a mouse that comes to its key, and with no hand before the press on a page that has rested.
    const mouse = sig === '*642' || sig === '333';
    if (mouse) { await P.hover('#print-tc'); await waitFrames(P, 30); } else await P.waitForTimeout(6000);
    await take(P);
    if (mouse) await P.click('#print-tc'); else await P.evaluate(() => document.getElementById('print-tc').click());
    await P.waitForSelector('#tc-pop .tc-gen');
    const first = await take(P);
    ok(first.writes === 1, sig + ': the card opens with one writing');
    ok(first.sums < 500, `${sig}: and what it says of the surface was worked out ${mouse ? 'while the pointer was on the key' : 'while the page rested'}`, first.sums + ' calls of Math');
    const presses = [];
    for (const [tab, acts] of [['color', ['n', 'col', 'none', 'set']], ['time', ['m', 'time', 'dir', 'none']], ['coupled', ['n', 'pair', 'step', 'none']]]) {
      await P.click('#tc-tab-' + tab);
      await waitFrames(P, 2);
      for (const act of acts) {
        const chip = P.locator(`#tc-pop [data-act="${act}"]:not([disabled]):not([aria-disabled="true"]):not([aria-checked="true"])`).first();
        if (!(await chip.count())) continue;   // (a surface with one set of generators, or none that turns time round)
        await take(P);
        await chip.click();
        await waitFrames(P, 1);
        const at = await take(P);
        await P.waitForTimeout(600);           // (the card looks again at 140 and 420 ms, when the fluid has said what it runs on)
        const later = await take(P);
        presses.push({ act, at: at.writes, later: later.writes, note: await NOTE(P) });
      }
    }
    ok(presses.length >= 6 && presses.every((p) => p.at === 1 && p.later === 0), `${sig}: each press on a chip writes the card once, and nothing more when the fluid has answered`, JSON.stringify(presses));

    // 2. The rows: Time + Color's, Play's and Reload's.
    const LISTS = [
      ['Time + Color', () => P.click('#tc-tab-color'), '#tc-pop .tc-gen .tc-name'],
      ['Play\'s list', () => P.evaluate(() => window.orbiflow.path.open()), '#path-ways [data-way^="orbit"], #path-ways [data-way^="mirror"], #path-ways [data-way^="slide"]'],
      ['Reload\'s list', () => P.evaluate(() => window.orbiflow.centre.open()), '#centre-pop [data-centre-id]'],
    ];
    for (const [list, open, rows] of LISTS) {
      await open();
      await waitFrames(P, 3);
      const n = Math.min(3, await P.locator(rows).count()), seen = [];
      for (let i = 0; i < n; i++) {
        const b = await P.locator(rows).nth(i).boundingBox();
        await P.mouse.move(6, 6);
        await P.waitForFunction(() => !window.orbiflow.tc().over.on);
        await take(P);
        await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await P.waitForFunction(() => { const o = window.orbiflow.tc().over; return o.on && o.type; }, null, { timeout: 5000 }).catch(() => {});
        await waitFrames(P, 6);
        const { inside, outside, ms } = await take(P);
        seen.push({ type: await P.evaluate(() => window.orbiflow.tc().over.type), inside, outside, ms: Math.round(ms) });
      }
      // (a page that has had no time for it in six pictures draws it inside the next after all: a machine that is busy with other work)
      ok(n > 0 && seen.every((s) => s.type && s.inside + s.outside === 1 && (!s.inside || s.ms >= 50)), `${sig}, ${list}: the generator of each row is drawn once, and not inside a picture`, JSON.stringify(seen));
      await P.mouse.move(6, 6);
      await P.keyboard.press('Escape');
    }
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0).join(' | ').slice(0, 300));
}, 14);
