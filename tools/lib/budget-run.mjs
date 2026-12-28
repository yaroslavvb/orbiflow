// budget-run.mjs: a view of the budgets gone through in a browser: counted, or timed beside the same view of another build. For tools/perf/budget.mjs, and for the browser's section on what is planted in a frame.
import { virtualClockInitScript } from '../perf/stepped-cost.mjs';
import { budgetPage, cellOf, openedAs } from './budget.mjs';
import { contextOf, pick } from './devices.mjs';
import { countingPage, linesRun, mapOf } from './frame-count.mjs';
import { CLASSES, goldenOwn } from './golden.mjs';
import { paneReadyScript } from './pane-ready.mjs';
import { servePage } from './serve.mjs';
import { netPage } from './sharp-layers.mjs';

/** A built page served to the browsers: { url, map, close }. */
export async function openSite(html) {
  const { server, origin } = await servePage(html, { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } });
  return { url: `${origin}/`, map: mapOf(html), close: () => server.close() };
}

/**
 * A page at a view's address, on the ruler's clock, with a card that answers at once and with its picture there: { page, ask, lines (what of the script was run since it was asked last) or spent (the script's ms so far), is, opens, errors,
 * close }, and where there is nothing to count why (`note`; `stands`: the page has no such
 * print here).   counts: with the counters in it, or for its times
 */
export async function openView(browser, site, view, klass, { counts = true } = {}) {
  const K = CLASSES[klass], device = pick(K.device)[0], ctx = await browser.newContext({ ...contextOf(device), serviceWorkers: 'block' }), errors = [], close = () => ctx.close().catch(() => {});
  try {
    await ctx.addInitScript(goldenOwn, { card: K.card, vendor: K.vendor });
    // (the ruler asks the page how many pictures it drew twice a frame, which is work of the page's: here nobody asks)
    await ctx.addInitScript({ content: `(${virtualClockInitScript})({ quietWarnings: true, getDrawCount: () => null });` });
    if (counts) await ctx.addInitScript(countingPage);
    await ctx.addInitScript(budgetPage, { touch: device.touch }); await ctx.addInitScript({ content: paneReadyScript });
    const page = await ctx.newPage(), ask = (what, ...a) => page.evaluate(([what, a]) => window.__budget[what](...a), [what, a]);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
    const cdp = await ctx.newCDPSession(page), begins = new Map(); let lines = null, spent = null;
    if (counts) {
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
      lines = async () => linesRun((await cdp.send('Profiler.takePreciseCoverage')).result, site.map, site.url, begins);
    } else {
      // (the script's time in the thread's own clock: what other work on the machine takes meanwhile is not in it)
      await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
      spent = async () => 1000 * (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
    }
    await page.goto(`${site.url}${view.hash ? `#${view.hash}` : ''}`, { waitUntil: 'load' });
    await page.evaluate(netPage, { px: 24 });
    const { is, opens } = await ask('ready', view.act), asked = new URLSearchParams(view.hash).get('print');
    const off = is.lacks.length ? { note: `no picture: it still waits for ${is.lacks.join(' and ')}` } : is.gpu !== K.gpu ? { note: `the page takes this for a ${is.gpu}, not a ${K.gpu}` } : asked && is.print !== asked ? { stands: true, note: `shows the ${is.print} in place of the ${asked}` } : {};
    if (lines) await lines();
    return { page, ask, lines, spent, is, opens, errors, close, ...off };
  } catch (e) { await close(); throw e; }
}

/** The counts of a view: { is, cells: { opens, rest, … }, errors }, or { is, note, stands? } where there is nothing to count. (A page takes a second to be shut, and the next view need not wait for it: allShut.) */
export async function countView(browser, site, view, klass) {
  const v = await openView(browser, site, view, klass), cells = {};
  try {
    if (v.note) return { is: v.is, note: v.note, ...(v.stands ? { stands: true } : {}), errors: v.errors };
    cells.opens = openedAs(v.opens, site.map);
    for (const phase of view.phases) for (const cell of await v.ask('cells', phase)) {
      await v.ask('begin', phase, cell); await v.lines();
      const got = await v.ask('run'), ran = await v.lines();
      for (const k of Object.keys(ran.by)) ran.by[k] /= got.beats;
      cells[cell] = cellOf({ ...got, ...(await v.ask('end', phase, cell)), lines: { lines: ran.lines / got.beats, by: ran.by } }, site.map);
    }
    return { is: v.is, cells, errors: v.errors };
  } finally { closing.push(v.close()); }
}
const closing = [];
/** All the pages that were let go of are shut. */
export const allShut = () => Promise.all(closing.splice(0));

/**
 * The times of a view on so many builds, each phase by turns, there and back: { cell: { script: [ms a frame on each], card: [ms on each] } }; null where one of them has no such picture. The script's is the least of the rounds, the card's
 * the middle of all frames: it draws for others too, and nobody says for how long.
 */
export async function timeViews(browser, sites, view, klass, rounds = 4) {
  const pages = [], out = {}, mid = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];
  try {
    for (const site of sites) pages.push(await openView(browser, site, view, klass, { counts: false }));
    if (pages.some((p) => p.note)) return null;
    for (const phase of view.phases) {
      const lists = await Promise.all(pages.map((p) => p.ask('cells', phase))), order = pages.map((_, k) => k);
      for (const cell of lists[0].filter((c) => lists.every((l) => l.includes(c)))) {
        const script = pages.map(() => Infinity), card = pages.map(() => []);
        for (let r = 0; r < rounds; r++) for (const k of r % 2 ? order.toReversed() : order) {
          const p = pages[k]; await p.ask('begin', phase, cell);
          const from = await p.spent(), { took } = await p.ask('run'); script[k] = Math.min(script[k], (await p.spent() - from) / took.length); card[k].push(...took);
          await p.ask('end', phase, cell);
        }
        out[cell] = { script, card: card.map(mid) };
      }
    }
    return out;
  } finally { for (const p of pages) closing.push(p.close()); }
}
