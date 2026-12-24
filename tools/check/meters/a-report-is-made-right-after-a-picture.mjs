import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { base, browser, section, errors, ok, recordError, waitFrames } from '../harness.mjs';

// His ask of Wed 23 Dec 2026 ("drops in frames, hitches"). The page's reports of what it shows cost pictures themselves: a
// report is one piece of work, and a timer made it at any moment of a frame. In the telemetry of 12 to 23 Dec 2026 one in six
// lost a picture on his Pixel, one in twelve on visitors' devices, one in twenty-four on his iPads; the first of them two seconds
// after the page opens. The class: the reports that a timer calls for, the visit's, the one after a quiet, and the ones after
// a count. By count: none is made inside a timer's own task while pictures are moving.

/** Runs in the page before its own script: every report that is sealed, and whether a timer's task was running. */
const watch = () => {
  const W = window.__reports = { made: [] }, ids = new Set(), later = window.setTimeout, write = JSON.stringify;
  let inTimer = 0;
  window.setTimeout = (fn, ms, ...a) => later(typeof fn !== 'function' ? fn : () => { inTimer++; try { fn(...a); } finally { inTimer--; } }, ms);
  JSON.stringify = function (v, ...a) {
    if (v && v.episodeId && v.cursorRange && !ids.has(v.episodeId)) { ids.add(v.episodeId); W.made.push({ reason: v.reason, inTimer: inTimer > 0 }); }
    return write.call(this, v, ...a);
  };
};

section('a report of the page\'s own is made right after a picture, not at a timer\'s own moment', async () => {
  const desk = await browser.newContext(contextOf(pickDevices('laptop')[0])), pg = await desk.newPage(), err0 = errors.length;
  pg.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
  await pg.addInitScript(watch);
  await pg.goto(`${base}#k=*642&print=jets`);
  await pg.waitForFunction(() => window.orbiflow?.state);
  await waitFrames(pg, 10);
  const made = (n) => pg.waitForFunction((n) => window.__reports.made.length >= n, n, { timeout: 20000 }).then(() => pg.evaluate(() => window.__reports.made), () => pg.evaluate(() => window.__reports.made));
  const said = (r) => r.map((x) => `${x.reason}${x.inTimer ? ' in a timer' : ''}`).join(', ') || 'none';
  const first = await made(1);
  ok(first.length >= 1 && first[0].reason === 'visit', 'the Jets open on *642 and flow: the visit is reported after two seconds', said(first));
  ok(first.every((r) => !r.inTimer), 'and it is not made in the timer that called for it, in the middle of a frame', said(first));
  // a hand on the pattern, and the quiet after it
  const box = await pg.locator('#c2').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 60, y + 20, { steps: 8 }); await pg.mouse.up();
  const then = (await made(first.length + 1)).slice(first.length);
  ok(then.length >= 1 && then.every((r) => !r.inTimer), 'nor is the one after a drag, once a quiet or a count has called for it', said(then));
  ok(errors.length === err0, 'and the page reports no error', errors.slice(err0).join(' ').slice(0, 300));
  await desk.close();
}, 12);
