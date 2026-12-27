#!/usr/bin/env node
// meter-net.mjs: reads the page's own meters (skips, pops, ghosts, the alarms of the picture) over the net's list of views, before he reads them. lib/meter-net.mjs has why, and what is done in a view.
//
// The screen is the tool's own (check/helpers/own-screen.mjs), so no picture is late because the machine is busy, and it is known which stayed too long. A view is opened, left alone for five seconds with its print running,
// rubbed to and fro in one motion, and then the four faults come in that same motion: some fifteen seconds of a machine that is free, eleven a view with four at a time on the mini while others worked there.
//
//   node tools/meter-net.mjs --part 3/24                       a part of the list, some of every kind (some fourteen views)
//   node tools/meter-net.mjs --only 'surface/|unfold' --list   which views have such a name (without --list they are run)
//   node tools/meter-net.mjs --view 'turn:k=2222&print=clocks&tab=surface'     a view of one's own, <motion>:<address>[|<act>]; scroll, turn, zoom, place (Alt and a drag), play (at x16)
//   node tools/meter-net.mjs --night 2026-12-28 --minutes 6    what the lab on the mini runs: a fifth of the list by the date and on, and no view is begun after so many minutes
//     --out <file>   the answer as JSON;   --html <file>   another build than docs/index.html;   --device <id>   one of his screens (lib/devices.mjs; the laptop);   --jobs 2   views at a time;   --rest 5   seconds left alone;
//     --clean        without the four faults
//
// Exit 1: a meter told of what is not there, or was silent at a fault that is, in a view that KNOWN does not name. What it does not see: whether a picture is right (tools/contact-sheet.mjs, tools/sharp-layers.mjs), and his
// devices, whose looks have another rhythm.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contextOf, pick } from './lib/devices.mjs';
import { goThrough, KNOWN, meterViews, nightOrder } from './lib/meter-net.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { partOf } from './lib/sharp-layers.mjs';
import { listsOf } from './lib/sharp-layers-lists.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), opt = { html: path.join(here, '..', 'docs', 'index.html'), out: '', jobs: 2, view: [], part: '', only: '', night: '', minutes: 0, device: 'laptop', rest: 5, list: false, clean: false }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (key === 'list' || key === 'clean') opt[key] = true; else if (key === 'view') opt.view.push(argv[++i]); else if (typeof opt[key] === 'number') opt[key] = Number(argv[++i]); else if (key in opt && argv[i] !== key) opt[key] = argv[++i];
  else { console.error(`what is ${argv[i]}? (the head of this file has the options)`); process.exit(2); }
}
const all = meterViews(await listsOf());
let views = opt.view.length ? opt.view.map((v) => { const at = v.indexOf(':'), [hash, act = ''] = v.slice(at + 1).split('|'); return { name: v.slice(at + 1), hash, act, motions: [v.slice(0, at)] }; }) : opt.night ? nightOrder(all, opt.night) : all;
if (opt.only) views = views.filter((v) => new RegExp(opt.only).test(v.name));
if (opt.part) views = partOf(views, opt.part);
if (opt.list) { for (const v of views) console.log(`${v.name} (${v.motions[0]})   #${v.hash}${v.act ? `   ${v.act}` : ''}`); console.log(`${views.length} views`); process.exit(0); }

const site = await servePage(fs.readFileSync(opt.html)), bin = resolveChromeBin(), began = performance.now(), rows = [];
const browser = await (await loadPlaywright()).chromium.launch({ headless: true, ...(bin ? { executablePath: bin } : {}), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });

const context = contextOf(pick(opt.device)[0]), through = (view) => goThrough(browser, `${site.origin}/`, view, { context, rest: opt.rest, faults: !opt.clean });
// (written after every view: a run that is stopped keeps what it has)
const seconds = () => Math.round((performance.now() - began) / 1000), keep = () => { if (opt.out) fs.writeFileSync(opt.out, `${JSON.stringify({ schema: 'orbiflow-meter-net/v1', build: rows.find((r) => r.is)?.is.build ?? null, device: opt.device, listed: all.length, seconds: seconds(), rows })}\n`); };
if (opt.out) fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
const known = (view, f) => KNOWN.find((k) => k.view.test(view.name) && k.what.test(`${f.at}: ${f.what}`)), queue = views.slice(), until = opt.minutes ? began + 60000 * opt.minutes : Infinity;
await Promise.all(Array.from({ length: Math.max(1, Math.min(opt.jobs, queue.length)) }, async () => {
  while (queue.length && performance.now() < until) {
    const view = queue.shift(), t0 = performance.now();
    const got = await Promise.race([through(view), new Promise((r) => { setTimeout(() => r({ note: 'not through after two minutes' }), 120000).unref(); })]).catch((e) => ({ note: `could not be gone through: ${String(e.message).slice(0, 160)}` }));
    const row = { name: view.name, hash: view.hash, ...got, found: (got.found ?? []).map((f) => ({ ...f, ...(known(view, f) ? { known: known(view, f).why } : {}) })), ms: Math.round(performance.now() - t0) }, bad = row.found.filter((f) => !f.known);
    rows.push(row); keep();
    console.log(`${bad.length || (row.note && !row.stands) || row.errors?.length ? 'FAIL' : row.stands ? '   -' : row.unseen ? 'part' : 'ok  '} ${row.name}${row.motion ? ` (${row.motion})` : ''}${row.note ? `: ${row.note}` : ''}${row.unseen ? ': the pane is not looked at' : ''}${row.found.map((f) => `\n       ${f.at}: ${f.what}${f.known ? `   (known: ${f.known})` : ''}`).join('')}${row.errors?.length ? `\n       ERRORS ${row.errors.join(' | ')}` : ''}   ${(row.ms / 1000).toFixed(0)} s`);
  }
}));
await browser.close(); site.server.close();
const wrong = rows.filter((r) => r.errors?.length || r.found.some((f) => !f.known) || (r.note && !r.stands));
keep();
console.log(`${rows.length} of ${views.length} views in ${seconds()} s: wrong in ${wrong.length}; the pane not looked at in ${rows.filter((r) => r.unseen).length}; no such view or motion: ${rows.filter((r) => r.stands).length}`);
process.exit(wrong.length ? 1 : 0);
