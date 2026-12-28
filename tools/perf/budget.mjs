#!/usr/bin/env node
// budget.mjs: what a frame of every view asks of the browser, held to its budget; and two builds beside each other, with their times.
//
// Why (docs/reports/skips-ghosts-refactors, r3, r9 and r11): 99 of his requests of 2 to 12 Dec 2026 were each one view that nobody had timed, and in the two nights before this was built three more were found by chance: the glide of
// ∗642 lit under the mouse, 60 ms a frame on every build; a zoom of the Jets; and the view that the page opens with. A time cannot be held to anything on a machine that others use. So a view is gone through on a clock of the tool's own,
// at rest and under a drag, a zoom and Play, and what each frame asks for is counted: passes and pixels of the card, calls of the canvas, bytes, programs, lines of script (tools/lib/frame-count.mjs). These are the same in every run and
// on every machine, and data/budgets.json has what they were. The views come from the page's own lists: a print or a chart that is added is among them with no other edit.
//
//   node tools/perf/budget.mjs                      the gate's sample: some thirty views on a desktop, so that every stage, surface, chart and print is in one, and five of them on a tablet and a phone. `npm run gate` ends with it
//   node tools/perf/budget.mjs --all                every view
//   node tools/perf/budget.mjs --night 2026-12-28 --minutes 40 --class all --out <tonight's.json> --beside <last night's.json>    a night: every view, others first each time; none is begun after so many minutes
//     --class tablet     whose screen, touch and card (lib/golden.mjs, CLASSES): desktop, tablet, phone, or all three
//     --only 'ways/|draw'   the views with such a name;   --part 2/5   a part of them, some of every kind;   --list   them, not run
//     --view 'k=3333&print=chain&z=4|lit:glide'   a view of one's own, <address>[|<act>], as often as one likes. It has no budget, and its numbers are printed
//     --html <file>      a page built before (node tools/build.mjs --no-minify --out <file>), in place of this tree's own;   --jobs 4   browsers at once
//     --out <file>       the table as JSON;   --show   each cell's numbers, with who asked for the most of them;   --times   and how long a frame took here, script and card, ms: numbers to look at, and no budget
//   node tools/perf/budget.mjs --against <commit | page.html>     another build beside this one: the counts that moved, and the time of a frame, script and card, the two by turns
//   node tools/perf/budget.mjs --beside <table.json>              the table of an earlier run (--out) beside this one: what moved, and which painter
//     --table <file>     a table that was made before, or data/budgets.json itself, in place of a run (for --beside, --dearest, --painters, --set): no browser
//     --dearest 10       the cells that ask for the most of each number;   --painters   who draws each view, and every edge at which another painter takes over
//   node tools/perf/budget.mjs --set '<why>'        the cells that were run have what they have now for their budget. Never to get a change through: a cell that is dear has its line in QUEUE.md
//
// A cell is over when a number is a twentieth more than its budget, and a little that no one would look for (lib/budget.mjs, SLACK). It says by how much and which function asked for most of it, of which canvas. Exit 1: a cell is over, a new
// one asks for more than nine in ten of its kind, the page shows a view no more, or an error was logged. 2: it could not run.
//
// What it does not see: how long a frame takes on his devices (the counts are what the page asks, and card and engine are Chrome's on this machine); what no call and no line shows, as a slower shader over the same pixels, or the browser
// laying one pane over another; and what the page's worker does on a thread of its own (src/geo-worker-client.js). Nor a card that is late: on this clock one that is 20 to 70 ms late loses no picture (five views, two builds).
//
// What some of its cells do not hold yet (a second reader, Mon 28 Dec 2026): some 540 of the 6,447. Until the hand is mended and those views are counted anew, their numbers say nothing of what their names say:
//   lit, on a phone, drag and zoom           Play's list lies over the middle of the pane there, and the hand comes down on it: the picture stands, or goes on by itself
//   unfold, on a phone, zoom (not its end)   the wheel goes beside the window, where the Pattern's own canvas waits meanwhile
//   scissors, Play                           it does not start while they are on
//   far, on a ball                           the page lets nobody come nearer than 8 times, whatever the address says
//   far, on a ball and on Riemann's sphere   the zoom cannot go in, goes out, and does not come home: Play is counted at 3.5 and 43.5 times, on a phone at 0.9 and 11.8
//   marks, of any print but the Jets         the grid's own view once more, for the page shows the marks there anyway
// Nothing tells of such a cell by itself: a hand that moves nothing passes, and so would a view whose chart, tab or zoom the page answers otherwise (it is asked for its print alone; on that day all of the desktop's had the chart and the tab they say).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beside, cellsOf, dearest, edgesOf, judged, nightOrder, NUMBERS, overWords, packed, PHASES, sampleOf, told, unpacked, viewsOf } from '../lib/budget.mjs';
import { allShut, countView, openSite, timeViews } from '../lib/budget-run.mjs';
import { CLASSES } from '../lib/golden.mjs';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { partOf } from '../lib/sharp-layers.mjs';
import { listsOf } from '../lib/sharp-layers-lists.mjs';

const SELF = fileURLToPath(import.meta.url), ROOT = path.resolve(path.dirname(SELF), '../..'), BUDGETS = path.join(ROOT, 'data/budgets.json'), run = promisify(execFile);
const stop = (words, code = 2) => { console.error(words); process.exit(code); }, began = performance.now(), seconds = () => (performance.now() - began) / 1000, plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const opt = { all: false, night: '', minutes: 0, class: '', only: '', part: '', list: false, view: [], html: '', jobs: 4, out: '', show: false, times: false, against: '', beside: '', table: '', dearest: 0, painters: false, set: '', help: false }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (argv[i] === key || !(key in opt)) stop(`what is ${argv[i]}? (node tools/perf/budget.mjs --help)`);
  if (typeof opt[key] === 'boolean') opt[key] = true; else if (argv[i + 1] === undefined) stop(`${argv[i]} needs a value`); else if (key === 'view') opt.view.push(argv[++i]); else opt[key] = typeof opt[key] === 'number' ? Number(argv[++i]) : argv[++i];
}
if (opt.help) { const lines = fs.readFileSync(SELF, 'utf8').split('\n').slice(1); console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
const classes = opt.class === 'all' ? ['desktop', 'tablet', 'phone'] : (opt.class || 'desktop').split(',');
for (const k of classes) if (!CLASSES[k]) stop(`no such class: ${k} (${Object.keys(CLASSES).join(', ')}, or all)`);

const all = viewsOf(await listsOf());
let views = opt.view.length ? opt.view.map((v) => { const [hash, act = ''] = v.split('|'); return { name: v, hash, act, phases: [...PHASES] }; }) : opt.night ? nightOrder(all, opt.night) : opt.all || opt.only || opt.part ? all : sampleOf(all);
if (opt.only) views = views.filter((v) => new RegExp(opt.only).test(v.name));
if (opt.part) views = partOf(views, opt.part);
if (opt.list) { for (const v of views) console.log(`${v.name}   #${v.hash}${v.act ? `   ${v.act}` : ''}`); console.log(`${views.length} of ${plural(all.length, 'view')}`); process.exit(0); }
if (!views.length) stop('no view has such a name (--all --list has them)');
/** What is gone through: each view in each class. The gate's sample is the desktop's, with its first few on a tablet and a phone, whose levels and shutters are other ones. */
const isSample = !(opt.view.length || opt.night || opt.all || opt.only || opt.part || opt.class), todo = [...views.flatMap((view) => classes.map((klass) => ({ klass, view }))), ...(isSample ? views.slice(0, 5).flatMap((view) => ['tablet', 'phone'].map((klass) => ({ klass, view }))) : [])];

// ---------------------------------------------------------------------------------------------- the pages

const scratch = [];
process.on('exit', () => { for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true }); });
const folder = () => { const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'orbiflow-budget-')); scratch.push(dir); return dir; };
/** The page of a tree, built with its names by the tree's own builder, which leaves the tree as it is. */
async function pageOf(tree) {
  const out = folder(), env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k) && k !== 'NODE_TEST_CONTEXT'));
  await run(process.execPath, [path.join(tree, 'tools/build.mjs'), '--out-dir', out, '--no-minify', '--quiet'], { cwd: tree, env, maxBuffer: 1 << 26 }).catch((e) => stop(`the page of ${tree} does not build:\n${String(e.stderr || e.message).trim().split('\n').slice(-6).join('\n')}`));
  return path.join(out, 'index.html');
}
/** What a commit's page is built of, taken out of git into a folder of its own. */
async function treeOf(commit) {
  const dir = folder(), git = (...a) => run('git', ['-C', ROOT, ...a], { maxBuffer: 1 << 28 }), top = (await git('ls-tree', '--name-only', commit).catch(() => stop(`${commit} is no page and no commit here`))).stdout.split('\n');
  await git('archive', '--format=tar', '-o', path.join(dir, 'tree.tar'), commit, ...['src', 'cards', 'data', 'tools', 'collector', 'package.json', 'package-lock.json'].filter((f) => top.includes(f)));
  await run('tar', ['-x', '-f', path.join(dir, 'tree.tar'), '-C', dir]);
  return dir;
}
/** … served, once it is seen to have its names. */
async function siteOf(file) {
  const site = await openSite(fs.readFileSync(file, 'utf8'));
  return site.map.named ? site : stop(`${file} was built without its names, and nobody could say who asked for what: node tools/build.mjs --no-minify --out <file>`);
}

// ---------------------------------------------------------------------------------------------- the run

/** A list of work gone through by so many browsers at once. What takes longer than two minutes has hung, and takes its browser with it. */
async function inTurn(queue, work, tell) {
  const { chromium } = await loadPlaywright(), until = opt.minutes ? began + 60000 * opt.minutes : Infinity;
  const launch = () => chromium.launch({ headless: true, executablePath: resolveChromeBin(), args: [process.platform === 'darwin' ? '--use-angle=metal' : '--enable-unsafe-swiftshader', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opt.jobs, queue.length)) }, async () => {
    let browser = null;
    while (queue.length && performance.now() < until) {
      const one = queue.shift(), t0 = performance.now(); browser ??= await launch();
      const late = new Promise((r) => { setTimeout(() => r({ note: 'not through after two minutes', hung: true }), 120000).unref(); });
      const got = await Promise.race([work(browser, one), late]).catch((e) => ({ note: `could not be gone through: ${String(e.message).split('\n')[0].slice(0, 200)}`, hung: /closed|crash/i.test(e.message) }));
      if (got?.hung) { await browser.close().catch(() => {}); browser = null; }
      tell(one, got, Math.round(performance.now() - t0));
    }
    await allShut(); await browser?.close().catch(() => {});
  }));
}

// ---------------------------------------------------------------------------------------------- the run, and what is told of it

/** A table of a run (--out), or the budgets themselves (data/budgets.json, of any commit), which have the same cells without who asked for what. */
function readTable(file) {
  const t = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (t.schema === 'orbiflow-budget-table/v1') return t;
  if (t.schema !== 'orbiflow-budgets/v1') stop(`${file} is no table of this tool`);
  const rows = new Map();
  for (const [at, { painter, n }] of unpacked(t.cells)) { const [, klass, name, phase] = /^(\S+) (.*), ([^,]+)$/.exec(at), key = `${klass} ${name}`; if (!rows.has(key)) rows.set(key, { klass, name, cells: {}, errors: [] }); rows.get(key).cells[phase] = { painter, n, by: {} }; }
  return { build: t.set[0]?.build ?? null, rows: [...rows.values()] };
}
/** What a frame of a cell took, script and card together, ms, where it was timed. */
const took = (row, phase) => { const t = row.times?.[phase]; return t ? t.script[0] + t.card[0] : 0; };
const numbers = (c) => NUMBERS.filter((k) => c.n[k]).map((k) => `${k} ${told(k, c.n[k])}`).join(', ');
const show = (row) => { for (const [phase, c] of Object.entries(row.cells || {})) console.log(`       ${phase}: ${c.painter}${took(row, phase) ? `   ${row.times[phase].script[0].toFixed(1)} ms of script, ${row.times[phase].card[0].toFixed(1)} of the card` : ''}\n         ${numbers(c)}\n${Object.entries(c.by).filter(([k]) => !['calls', 'corners', 'moments'].includes(k)).map(([k, l]) => `           ${k}: ${l.map(([who, n]) => `${told(k, n)} ${who}`).join('; ')}`).join('\n')}`); };

/** Every view of the list counted on a page: the table. */
async function table(site, words = '') {
  const queue = [...todo], rows = [], from = performance.now(), since = () => Math.round((performance.now() - from) / 1000);
  // (written after every view: a run that is stopped keeps what it has)
  const as = () => ({ schema: 'orbiflow-budget-table/v1', build: rows.find((r) => r.is)?.is.build ?? null, seconds: since(), rows }), keep = () => { if (opt.out && !words) fs.writeFileSync(opt.out, `${JSON.stringify(as())}\n`); };
  if (opt.out) fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
  await inTurn(queue, async (browser, { klass, view }) => { const got = await countView(browser, site, view, klass); return opt.times && got.cells ? { ...got, times: await timeViews(browser, [site], view, klass, 2) } : got; }, ({ klass, view }, got, ms) => {
    const row = { klass, name: view.name, hash: view.hash, ...got, ms }; rows.push(row); keep();
    console.log(`${row.stands ? '   -' : row.note || row.errors?.length ? 'FAIL' : 'ok  '} ${words}${klass} ${view.name}${row.note ? `: ${row.note}` : ''}   ${(ms / 1000).toFixed(1)} s${row.errors?.length ? `\n       ERRORS ${row.errors.slice(0, 3).join(' | ').slice(0, 400)}` : ''}`);
    if (opt.show || opt.view.length) show(row);
  });
  keep();
  const blind = cellsOf(rows).filter((c) => c.blind); if (blind.length) console.log(`${plural(blind.length, 'cell')} with meshes that nobody could count the pixels of: ${blind.slice(0, 5).map((c) => c.at).join('; ')}`);
  console.log(`${words}${rows.length} of ${plural(rows.length + queue.length, 'view')} in ${since()} s`);
  return as();
}

const site = opt.table ? null : await siteOf(opt.html || await pageOf(ROOT)), now = opt.table ? readTable(opt.table) : await table(site), cells = cellsOf(now.rows);
let bad = now.rows.filter((r) => (r.note && !r.stands) || r.errors?.length).length;

if (opt.dearest) {
  const timed = now.rows.flatMap((r) => Object.keys(r.times || {}).map((phase) => ({ at: `${r.klass} ${r.name}, ${phase}`, ms: took(r, phase), ...r.times[phase] }))).sort((a, b) => b.ms - a.ms);
  if (timed.length) { console.log('\nthe dearest by the time of a frame here, script and card, ms'); for (const t of timed.slice(0, opt.dearest)) console.log(`  ${t.ms.toFixed(1).padStart(14)}  ${t.at}   (${t.script[0].toFixed(1)} and ${t.card[0].toFixed(1)})`); }
  for (const unit of ['lines', 'paint', 'px', 'passes', 'corners', 'sent', 'waits', 'programs', 'allotted']) {
    console.log(`\nthe dearest by ${unit}`);
    for (const c of dearest(cells, unit, opt.dearest)) console.log(`  ${told(unit, c.n[unit]).padStart(14)}  ${c.at}${c.by[unit]?.[0] ? `   (${told(unit, c.by[unit][0][1])} by ${c.by[unit][0][0]})` : ''}`);
  }
}
if (opt.painters) {
  const by = new Map(); for (const c of cells) if (c.phase !== 'opens') { const view = c.at.slice(0, c.at.lastIndexOf(', ')); by.set(view, [...(by.get(view) || []), `${c.phase} ${c.painter || '-'}`]); }
  for (const [view, l] of by) console.log(`${view}: ${l.join(' | ')}`);
  const edges = edgesOf(cells), kinds = new Map(); for (const e of edges) { const kind = `${e.from} -> ${e.to} ${e.by}`; kinds.set(kind, (kinds.get(kind) || 0) + 1); }
  console.log(`\n${plural(edges.length, 'edge')} at which another painter takes over`);
  for (const e of edges) console.log(`  ${e.at}: ${e.from} -> ${e.to} ${e.by}`);
  console.log('\nof each kind'); for (const [kind, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${kind}`);
}
const named = ({ build }) => (build && build !== 'dev' ? ` (build ${build})` : '');
/** What moved between two tables, in words. */
const tellMoved = ({ both, moved }) => {
  for (const m of moved) console.log(`  ${m.at}${m.painter ? `\n       drawn by ${m.painter[1] || 'nobody'}, where it was ${m.painter[0] || 'nobody'}` : ''}${m.more.map((o) => `\n       more, ${overWords({ ...o, may: null })}`).join('')}${m.less.map((o) => `\n       less, ${overWords({ ...o, may: null })}`).join('')}`);
  console.log(`${moved.length} of ${plural(both, 'cell')} moved`);
};
if (opt.beside && !fs.existsSync(opt.beside)) console.log(`\nno table at ${opt.beside} to set beside this one`);
else if (opt.beside) { const was = readTable(opt.beside); console.log(`\n${opt.beside}${named(was)} before, this one${named(now)} after`); tellMoved(beside(was.rows, now.rows)); }

if (opt.against) {
  const other = await siteOf(fs.existsSync(opt.against) ? opt.against : await pageOf(await treeOf(opt.against))), was = await table(other, 'the other: ');
  console.log(`\n${opt.against}${named(was)} before, this one${named(now)} after`); tellMoved(beside(was.rows, now.rows));
  console.log('\nthe time of a frame, ms, the two builds by turns on this machine, script by the thread\'s own clock and card: numbers to look at, and no budget');
  const ms = (x) => x.toFixed(x < 10 ? 2 : 1), ratio = ([a, b]) => (a + b > 0.4 ? `${ms(a)} -> ${ms(b)} (${Math.round((100 * b) / Math.max(a, 1e-9))} %)` : 'none');
  await inTurn([...todo], (browser, { klass, view }) => timeViews(browser, [other, site], view, klass), ({ klass, view }, got) => { console.log(`  ${klass} ${view.name}${!got || got.note ? `: ${got?.note || 'no such picture on one of them'}` : Object.entries(got).map(([cell, t]) => `\n       ${cell.padEnd(8)} script ${ratio(t.script)}, card ${ratio(t.card)}`).join('')}`); });
  other.close();
}
site?.close();

const file = fs.existsSync(BUDGETS) ? JSON.parse(fs.readFileSync(BUDGETS, 'utf8')) : { schema: 'orbiflow-budgets/v1', numbers: NUMBERS, set: [], cells: {} };
if (opt.set) {
  // (what the page shows no more, and what is on none of its lists, has none)
  const fresh = packed(now.rows), listed = new Set(all.map((v) => v.name)), gone = new Set(now.rows.filter((r) => r.stands).map((r) => `${r.klass} ${r.name}`));
  file.cells = Object.fromEntries(Object.entries({ ...file.cells, ...fresh }).filter(([at]) => listed.has(at.slice(at.indexOf(' ') + 1)) && !gone.has(at)).sort(([a], [b]) => (a < b ? -1 : 1)));
  file.set = [{ at: new Date().toISOString().slice(0, 10), build: now.build, views: Object.keys(fresh).length, why: opt.set }, ...file.set].slice(0, 20);
  // (a line a view, so that a change of one is a line of a diff)
  const { cells: kept, ...head } = file;
  fs.writeFileSync(BUDGETS, `${JSON.stringify(head, null, 1).replace(/\n\}$/, ',')}\n "cells": {\n${Object.entries(kept).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n }\n}\n`);
  console.log(`\nthe budgets of ${plural(Object.keys(fresh).length, 'view')} are set to what build ${now.build} asks for: ${path.relative(process.cwd(), BUDGETS)}`);
} else if (!opt.view.length) {
  const j = judged(now.rows, unpacked(file.cells)), tell = (list, word) => { for (const { at, over } of list) console.log(`${word} ${at}${over.map((o) => `\n       ${overWords(o)}`).join('')}`); };
  console.log('');
  tell(j.over, 'OVER'); tell(j.fresh.filter((f) => f.over.length), 'NEW, and dearer than nine in ten of its kind:'); for (const g of j.gone) console.log(`GONE ${g}`);
  if (j.painters.length) { console.log(`${plural(j.painters.length, 'cell')} drawn by another painter than when the budgets were set (no fault by itself):`); for (const p of j.painters.slice(0, 40)) console.log(`       ${p.at}: ${p.was} -> ${p.is}`); }
  bad += j.over.length + j.gone.length + j.fresh.filter((f) => f.over.length).length;
  console.log(`${plural(j.cells, 'cell')} of ${plural(now.rows.length, 'view')} in ${seconds().toFixed(0)} s: ${j.over.length} over their budget, ${j.fresh.length} with none yet, ${plural(j.gone.length, 'view')} gone (budgets of ${file.set[0]?.build || 'no build'}, ${file.set[0]?.at || '-'})`);
}
process.exit(bad ? 1 : 0);
