#!/usr/bin/env node
// Check the displayed skip count, not just sync.get().mark, which computes a
// fresh string on demand. No pointer enters the meter and Play never stops.
// The deliberate stalls here are for counter correctness, not for benchmarks.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';

const views = [
  'k=532&print=clocks&marks=0&v=0.6058428_-0.5491846_0.1204825_0.5628807&eye=-1.708_0.032_1_-0.41',
  'k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_2.1144689261_0.8448219468_-1.1266734665',
  'k=442&print=chain',
];
const base = pathToFileURL(resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || 'docs/index.html')).href;
const pw = await loadPlaywright();
const webkit = process.argv.includes('--webkit');
const browser = webkit ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: resolveChromeBin() });
let failed = 0;
try {
  for (const device of pick('laptop,ipad-chrome')) {
    const ctx = await browser.newContext(contextOf(device));
    await ctx.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const clear = proto.clearRect, write = proto.fillText;
      window.meterLine = '';
      proto.clearRect = function (...args) {
        if (this.canvas.id === 'fps-c') window.meterLine = '';
        return clear.apply(this, args);
      };
      proto.fillText = function (text, ...rest) {
        if (this.canvas.id === 'fps-c') window.meterLine += text;
        return write.call(this, text, ...rest);
      };
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => { console.error(e.message); failed++; });
    for (const view of views) for (const rate of [1, 16]) {
      await page.goto('about:blank');
      await page.goto(base + '?debug=1#' + view + '&rate=' + rate + '&play=1');
      await page.waitForFunction(() => window.orbiflow?.play()?.kind === 'go');
      const r = await page.evaluate(async () => {
        const api = window.orbiflow, start = performance.now(), wait = ms => new Promise(r => setTimeout(r, ms));
        const read = () => Number(/(\d+)\s*skips?\b/.exec(window.meterLine)?.[1] ?? -1);
        const changes = [], shown = [];
        let live = true, diffSince = 0, worst = 0, stalls = 0;
        while (performance.now() - start < 3600) {
          await wait(32);
          const t = Math.round(performance.now() - start);
          const n = api.sync.skips(), p = read();
          if (changes.at(-1)?.n !== n) changes.push({ t, n });
          if (shown.at(-1)?.n !== p) shown.push({ t, n: p });
          if (n !== p && t > 400) {
            if (!diffSince) diffSince = t;
            worst = Math.max(worst, t - diffSince);
          } else diffSince = 0;
          if (stalls < 3 && t > 1100 + stalls * 650) {
            live &&= api.play()?.kind === 'go';
            const until = performance.now() + 55;
            while (performance.now() < until) { /* one deliberate miss */ }
            stalls++;
          }
        }
        live &&= api.play()?.kind === 'go';
        return { live, changes, shown, worst, line: window.meterLine };
      });
      const ok = r.live && r.worst < 400 && r.shown.at(-1).n >= 3 && r.shown.length >= 4 && r.changes.every(({ t, n }) => t < 400 || t > 3200 ||
        r.shown.some(p => p.n >= n && p.t <= t + 400));
      console.log(ok ? 'ok' : 'FAIL', device.id, view.split('&')[0], rate, r.line, 'observed disagreement span', r.worst, 'ms', r.shown.length, 'distinct steps');
      if (!ok) { console.log(JSON.stringify(r)); failed++; }
    }
    await ctx.close();
  }
} finally { await browser.close(); }
if (failed) process.exitCode = 1;
