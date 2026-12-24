#!/usr/bin/env node
// webkit-sweep.mjs — every print in every chart, opened in this Mac's own WebKit at his iPad's size: does it draw, and
// does it say an error?
//
// Why: his iPad draws the page with WebKit. A shader, a picture format or a rule of style that Chromium takes and WebKit
// refuses shows as a blank or a half picture there, and every other check here runs in Chromium. This asks the one
// question a machine can answer: the picture has ink, it goes on having it while it plays, and the page logged nothing.
//
//   node tools/webkit-sweep.mjs                        the local build, the iPad's size
//   node tools/webkit-sweep.mjs --url <page url>       any copy (a local server's; the network is otherwise shut)
//   node tools/webkit-sweep.mjs --only jets,clocks     some prints;  --sigs 3333,532,442  other surfaces
//   node tools/webkit-sweep.mjs --stills <dir>         and a still of each
//
// Exit 0: all draw. 1: a blank one, or an error logged. 2: no WebKit here, or a wrong call.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWebKit, sweepPrints, whyNoWebKit } from './lib/webkit.mjs';
import { pick } from './lib/devices.mjs';
import { servePage } from './lib/serve.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), opt = { url: '', only: null, sigs: ['3333', '23i', '442', '22i', '532', '*432', '5.'], stills: '', device: 'ipad-chrome', settle: 1600 };
const argv = process.argv.slice(2), list = (t) => String(t || '').split(',').map((s) => s.trim()).filter(Boolean);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--url') opt.url = argv[++i] || '';
  else if (a === '--only') opt.only = list(argv[++i]);
  else if (a === '--sigs') opt.sigs = list(argv[++i]);
  else if (a === '--stills') opt.stills = path.resolve(argv[++i] || '');
  else if (a === '--device') opt.device = argv[++i] || '';
  else if (a === '--settle') opt.settle = Math.max(200, Number(argv[++i]) || 1600);
  else { console.error(`unknown argument ${a}\nusage: node tools/webkit-sweep.mjs [--url URL] [--only PRINTS] [--sigs SURFACES] [--stills DIR] [--device ID] [--settle MS]`); process.exit(2); }
}
if (whyNoWebKit()) { console.error(`no WebKit here: ${whyNoWebKit()}`); process.exit(2); }
let server = null;
if (!opt.url) {
  const srv = await servePage(fs.readFileSync(path.join(here, '..', 'docs', 'index.html')));
  server = srv.server; opt.url = `${srv.origin}/index.html`;
}
if (opt.stills) fs.mkdirSync(opt.stills, { recursive: true });

/** How much of the picture is not its ground: the page's own photograph, every ninth pixel, against its commonest colour. */
const inked = (page) => page.evaluate(() => {
  const s = window.orbiflow.shot(), d = s.data, seen = new Map(); let n = 0;
  for (let i = 0; i < d.length; i += 36) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4; seen.set(k, (seen.get(k) || 0) + 1); n++; }
  return { ink: 1 - Math.max(...seen.values()) / n, colours: seen.size, w: s.w };
});
const page = await openWebKit({ device: pick(opt.device)[0], hosts: [new URL(opt.url).hostname] });
let bad = 0, n = 0;
const missing = new Set(opt.only);
for (const sig of opt.sigs) {
  await page.goto(`${opt.url}#k=${encodeURIComponent(sig)}&print=chain`);
  await page.waitForFunction(() => !!(window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig));
  const { prints, supported, charts } = await page.evaluate(() => {
    const O = window.orbiflow, first = O.state().chart, seen = [first];
    for (let i = 0; i < 8; i++) { O.nextView(); const c = O.state().chart; if (c === first) break; seen.push(c); }
    // (the half-plane is out of the page's steps since Thu 17 Dec 2026, and a link still opens it: it is swept where it stood)
    if (O.state().kind === 'H' && !seen.includes('uhp')) seen.splice(Math.min(1, seen.length), 0, 'uhp');
    // (so is the equal-area disc since Wed 23 Dec 2026, on a ball that has it: the page puts another view in front on one that has not)
    if (O.state().kind === 'S' && !seen.includes('lambert')) { O.setChart('lambert'); if (O.state().chart === 'lambert') seen.push('lambert'); }
    const options = [...document.querySelectorAll('.print-opt[data-print]')];
    const active = options.filter(b => !b.hidden && b.getAttribute('aria-disabled') !== 'true');
    return { prints: [...new Set(active.map(b => b.dataset.print))], supported: O.state().prints, charts: seen };
  });
  const selected = sweepPrints(prints, supported, opt.only);
  for (const chart of charts) {
    const row = [];
    for (const print of selected) {
      const notes = [];
      try {
        await page.goto(`${opt.url}#k=${encodeURIComponent(sig)}&print=${print}&chart=${chart}&play=1`);
        await page.waitForFunction(() => !!(window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig));
        await page.waitForTimeout(opt.settle);
        const at = await page.evaluate(() => { const s = window.orbiflow.state(); return { print: s.print, chart: s.chart }; });
        if (at.print !== print) { row.push(`${print} (not here)`); continue; }
        if (at.chart !== chart) notes.push(`the chart is ${at.chart}`);
        const a = await inked(page);
        missing.delete(print);
        if (!(a.ink > 0.004 && a.colours > 2)) notes.push(`blank (${(100 * a.ink).toFixed(2)} % ink, ${a.colours} colours)`);
        const said = await page.said();
        if (said.length) notes.push(`it said: ${said[0].slice(0, 200)}`);
        if (opt.stills) await page.screenshot({ path: path.join(opt.stills, `${sig.replace(/\*/g, 's').replace(/\./g, 'd')}-${chart}-${print}.jpg`) });
      } catch (e) { notes.push(String(e.message).slice(0, 160)); }
      n++;
      if (notes.length) { bad++; console.log(`FAIL ${sig} ${chart} ${print}: ${notes.join('; ')}`); }
      row.push(print);
    }
    console.log(`${sig} in ${chart}: ${row.join(', ')}`);
  }
}
for (const e of page.events()) { console.log(`the view: ${JSON.stringify(e)}`); if (e.event === 'died') bad++; }
await page.close();
if (server) server.close();
if (!n || missing.size) {
  console.error('No picture checked for ' + ([...missing].join(', ') || 'the requested sweep'));
  process.exit(1);
}
console.log(`${n} pictures in WebKit, ${bad ? `${bad} with a fault` : 'all drawn, nothing said'}`);
process.exit(bad ? 1 : 0);
