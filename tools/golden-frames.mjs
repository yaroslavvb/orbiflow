#!/usr/bin/env node
// golden-frames.mjs — a refactor is proven by its frames: the same before and after, or the list of the cells it meant to change.
//
// Why (docs/reports/skips-ghosts-refactors, sections 3 to 5 and request r1): a change of the frame path was checked by
// half an hour of browser checks and then by his eye. The "smooth drag" of Thu 10 Dec 2026 changed up to 28 % of the
// picture at every start and stop and was found two days later. Here a cell (a surface in a chart in a print, under one
// motion) is played on the stepped clock of tools/lib/frames.mjs, where the same strokes give the same pictures on
// every run, and every frame of it is kept: the light of the picture on a grid, one number for all its pixels, and
// what the page says of the frame (the painter, the shutter, the quality).
//
//   node tools/golden-frames.mjs --against <git rev>      builds that commit and the tree you stand in, each into a
//                                                         folder of its own, plays the same cells on both and compares:
//                                                         the proof a refactor is held to. --out <dir> (default
//                                                         tmp/golden/against-<commit>); stills of what differs in <dir>/stills.
//                                                         Both pages are asked what they offer (the prints listed, the
//                                                         charts stepped through, whether a cut gives sliders and what
//                                                         was said of it) and the cells of both are played; where the
//                                                         two do not offer the same it ends 1 and says what each lacks
//   node tools/golden-frames.mjs --record <dir>           plays the cells on a built page and writes <dir>/<cell>.json
//                                                         (and <dir>/_plan.json, what the page offered)
//   node tools/golden-frames.mjs --compare <dirA> <dirB>  a table of the cells of two records, A before and B after;
//                                                         where both folders say what their pages offered, that too
//                                                         (where one does not, a note says the plans were not compared)
//   node tools/golden-frames.mjs --list                   the cells, without playing them
//
//   --sample (default)   about 39 cells: every print the page lists on a hyperbolic surface, a wallpaper and a sphere,
//                        each under another motion and in one of two charts, two cells each on a frieze, a rosette and
//                        a cusp, three cells that saw spoiled pages the rest did not (the fluid dragged in the disc,
//                        the Voronoi's slider, the rosette's fluid at rest), and his views of Sun 13 Dec 2026
//                        (tools/lib/golden.mjs, sampleOf)
//   --full               every print a surface offers, in the chart it opens in and the page's next, under every motion
//   --cells a,b          these cells: <surface>-<chart>-<print>-<motion>, as 3333-uhp-scrolls-drag or
//                        star532-globe-jets-zoom (star is ∗, dot is •; any: as the page opens it). The motions: rest,
//                        drag, dragfast, play, play1, play16, zoom, zoom8, slider
//   --class desktop|tablet|phone|phone-mid|phone-low   one Chromium takes that class's path: the screen and the
//                        touch of its device (tools/lib/devices.mjs) and a graphics card that says the class's name:
//                        desktop, the laptop (desktop_high, level 0); tablet, the iPad (tablet_high, levels 0 to 1);
//                        phone, the Pixel 10 (its PowerVR D: mobile_mid from level 1); phone-mid, the Pixel 9 as it
//                        reports itself (Mali-G715: mobile_mid from level 0); phone-low, the Pixel 9's screen with a
//                        Pixel 6's card (Mali-G78: mobile_low, held at level 2), which none of his devices is today.
//                        The page's own word for its class and its levels is recorded, and a cell fails where it is
//                        not the one asked for. Default: desktop
//   --device <id>        another screen of tools/lib/devices.mjs (its class, unless --class says another)
//   --html <built page>  the page to play (default docs/index.html; build it first: node tools/build.mjs)
//   --jobs <n>           browsers at once (default 4)
//   --tol <ΔE>           how far the mean colour of a grid cell may move, in CIELAB, before a frame differs (default 0:
//                        any change that reaches a hundredth)
//   --no-facts           judge the light alone: a change of painter, shutter or quality that leaves the picture as it
//                        was is shown and not counted
//   --keep <n>           with --record: PNG stills of n frames of every cell, evenly spread, in <dir>/stills/<cell>/
//   --keep-frames 3,40   the same, of these frames
//   --no-stills          with --against: no stills of the cells that differ
//   --without time,card  leave some of what this tool owns besides the stepped clock to the machine, to show what
//                        each is for: time (the document's timeline), card (the card's answers),
//                        workers (their answers are waited for), frame (the browser's own frame after each of the
//                        clock's). --raw: all four, the page as tools/lib/frames.mjs alone leaves it. Two such
//                        records of one build differ (tools/lib/golden.mjs, goldenOwn)
//   --card-2d            the page's 2D canvases drawn by the graphics card, as Chrome draws them by itself, and not in
//                        software (below). Two records of one build then differ on a busy machine
//
// The page's 2D canvases are drawn in software (Chrome is launched with --disable-accelerated-2d-canvas): the Scrolls,
// the Clocks, the 2D painter's Weave and Voronoi, the sphere's dashed mirrors, every key and overlay. So a record's 2D
// canvases are the browser's software drawing of them, not what a device's card draws; WebGL (the Jets, the painters
// of the card, the fluid) is the card's, untouched. Why: on a busy card Chrome's drawing of a path came out a fraction
// of a pixel elsewhere in some runs (the review of Sun 13 Dec 2026, M1; on the M5 at a load of 120 to 210, the 91
// cells at rest of the phone's class recorded four times: 3 or 4 cells differed between two records of one build
// with the card drawing, 0 in software; and a lane's proof had named a cell the change had not touched). The two
// drawings give other pixels (91 of those 91 cells): a record says which it was made with, and records of the two
// are not made alike. Every record made before that day is of the card's drawing.
//
// Exit 0: the same (or recorded). 1: a cell differs, is in one record only, was asked for and played in neither (each
// folder's own list says what it asked for), failed its own checks, or the two pages do not offer the same. 2: it
// could not run.
//
// What a compare says of a cell: how many frames were compared; how many differ by more than the tolerance; the largest
// distance and the first frame that differs, with the part of the motion it is in; how many frames have other pixels
// (stricter than any tolerance); and the first fact that is not the same.
//
// What makes two records of one build the same, frame for frame and pixel for pixel: the stepped clock, and what it
// does not own, owned here (tools/lib/golden.mjs, goldenOwn). Measured on the M5, Sun 13 Dec 2026, on build b4da6ea,
// over the sample's 36 cells and 2442 frames. With all of it owned every pair of records was the same: made with 1, 4
// and 12 browsers, in each of the four classes, and of two builds of one commit. With none of it (--raw) 21 cells
// differed, in 1030 frames. Without `time` alone, 20: every drag from its first frame of coast, every zoom, every cell
// of the Clocks. Without `card` alone, 2: the Jets. Without `workers`, without `frame`, and without both under twelve
// browsers at once, none: neither changed a frame there. They are owned all the same, since a worker's answer and
// the browser's frame come when the machine has them. No cell is masked or left out. A record is the machine's and
// the browser's as well as the page's: compare records made on one machine with one browser.
// That machine was quiet. Busy, with the card drawing the 2D canvases, records of one build were seen to differ in 15
// cells in all, by hundredths or tenths of ΔE (the review's M1). With them drawn in software, on the M5 at
// a load of 100 to 540 (a dozen lanes' suites beside it), build 690b10c: the full set recorded twice at once in the
// desktop class (495 s each) and in the phone class (294 s each), 382 of 382 cells the same each time; the 91 cells
// at rest recorded three times in the tablet class and three in the phone-low class, a record of each at once, every
// pair the same.
//
// How long, there: the sample in 14 s with 12 browsers, 35 s with 4, 136 s with 1; the full set of 382 cells and
// 25,488 frames in 177 s with 8 (a quiet machine; at a load of 300 to 500, with another record beside it, 495 s).
//
// What it is not: his devices. It is Chromium at a device's size, with a card that says a class's name: the paths the
// page takes by class, not an iPad's WebKit or a phone's card. Every frame costs nothing on this clock, so the
// governor never lowers a quality because the machine was slow; what it lowers by rule (a tablet's level in a drag of
// the half-plane) is in the frames, and the same on every run. What is not a canvas (a key over the picture)
// is not in the look, and the picture is read in the dark theme. In every class the browser says it is Chrome on a
// Mac, the screen is the window, and one touch point: what asks for the browser's name takes Chrome's path on the
// "iPad". With the card owned the page is told there is no KHR_parallel_shader_compile, so the engines' path for a
// browser that has it (his laptop's and his phones' Chrome) is in no record: --without card plays it, and gives up
// the sameness of the Jets. In the touch classes a drag is a finger's, but a zoom is still a trackpad's pinch (a wheel
// with Control), not two fingers on the glass: what holds only under two fingers (the fluid's movingTouch in a pinch)
// is in no cell (the review of Sun 13 Dec 2026, C2 and C3).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { steppedClock } from './lib/frames.mjs';
import { findEsbuildBin } from './lib/esbuild.mjs';
import * as GOLD from './lib/golden.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const CHUNK = 40;                    // frames asked of the page at once
const CELL_MS = 240000;              // a cell that takes longer than this has hung
const ARGS = ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'];   // (as tools/check.mjs launches it)
const SOFT_2D = '--disable-accelerated-2d-canvas';                                                                // (the head: 2D canvases in software)

const opt = { mode: '', dir: '', a: '', b: '', rev: '', set: 'sample', cells: [], device: '', klass: '', html: '', jobs: 4, tol: GOLD.DEFAULT_TOL, facts: true, keep: 0, keepFrames: [], out: '', not: [], stills: true, card2d: false };
const usage = () => { const l = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n'); return l.slice(1, l.findIndex((s, i) => i && !s.startsWith('//'))).map((s) => s.replace(/^\/\/ ?/, '')).join('\n'); };
const stop = (code, words) => { if (words) (code ? console.error : console.log)(words); process.exit(code); };
{
  const argv = process.argv.slice(2), mode = (m) => { if (opt.mode) stop(2, `--${opt.mode} and --${m}: one at a time`); opt.mode = m; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (argv[i + 1] === undefined) stop(2, `${a} needs a value (node tools/golden-frames.mjs --help)`); return argv[++i]; };
    if (a === '--record') { mode('record'); opt.dir = path.resolve(next()); }
    else if (a === '--compare') { mode('compare'); opt.a = path.resolve(next()); opt.b = path.resolve(next()); }
    else if (a === '--against') { mode('against'); opt.rev = next(); }
    else if (a === '--list') mode('list');
    else if (a === '--sample' || a === '--full') opt.set = a.slice(2);
    else if (a === '--cells') { opt.set = 'cells'; opt.cells.push(...next().split(',').map((s) => s.trim()).filter(Boolean)); }
    else if (a === '--device') opt.device = next();
    else if (a === '--class') opt.klass = next();
    else if (a === '--html') opt.html = path.resolve(next());
    else if (a === '--jobs' || a === '-j') opt.jobs = Math.max(1, Math.floor(Number(next())) || 1);
    else if (a === '--tol') { opt.tol = Number(next()); if (!(opt.tol >= 0)) stop(2, '--tol is a distance in CIELAB, 0 or more'); }
    else if (a === '--no-facts') opt.facts = false;
    else if (a === '--keep') opt.keep = Math.max(0, Math.floor(Number(next())) || 0);
    else if (a === '--keep-frames') opt.keepFrames = next().split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0);
    else if (a === '--no-stills') opt.stills = false;
    else if (a === '--card-2d') opt.card2d = true;
    else if (a === '--out') opt.out = path.resolve(next());
    else if (a === '--raw') opt.not = [...GOLD.OWNED];
    else if (a === '--without') { opt.not = next().split(',').map((s) => s.trim()).filter(Boolean); const no = opt.not.find((w) => !GOLD.OWNED.includes(w)); if (no) stop(2, `--without takes ${GOLD.OWNED.join(', ')}: not ${no}`); }
    else if (a === '-h' || a === '--help') stop(0, usage());
    else stop(2, `unknown argument ${a} (node tools/golden-frames.mjs --help)`);
  }
  if (!opt.mode) stop(2, usage());
}

/** Whose screen, and which class's card. */
function envOf() {
  if (opt.klass && !GOLD.CLASSES[opt.klass]) stop(2, `no such class: ${opt.klass} (${Object.keys(GOLD.CLASSES).join(', ')})`);
  let device;
  try { device = pick(opt.device || GOLD.CLASSES[opt.klass || 'desktop'].device)[0]; } catch (e) { stop(2, e.message); }
  const klass = opt.klass || GOLD.classOf(device), c = GOLD.CLASSES[klass];
  return { device, klass, card: c.card, vendor: c.vendor, gpu: c.gpu, levels: c.levels, not: opt.not, raster2d: opt.card2d ? 'card' : 'software' };
}

const secs = (ms) => (ms / 1000).toFixed(1);
/** What a log says of how the page's 2D canvases were drawn (the head). */
const RASTER_SAID = { software: '2D canvases drawn in software, not by a card (WebGL by the card)', card: '2D canvases drawn by the card (--card-2d: two records of one build may differ on a busy machine)' };

/** A built page on an address of this machine, and browsers to play it in: `run` gives each item to one of `jobs` browsers. */
async function openLab(html, jobs) {
  if (!fs.existsSync(html)) stop(2, `no built page at ${html}: node tools/build.mjs, or --html <built page>`);
  const page = fs.readFileSync(html);
  const server = http.createServer((req, res) => {
    const at = (req.url || '/').split('?')[0];
    if (at === '/' || at === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page); } else { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { chromium } = await loadPlaywright(), browsers = [];
  const launch = () => chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: opt.card2d ? ARGS : [...ARGS, SOFT_2D] });
  return {
    base: `http://127.0.0.1:${server.address().port}/index.html`,
    async run(items, work) {
      let at = 0;
      await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, items.length)) }, async (_, w) => {
        for (;;) {
          const i = at++;
          if (i >= items.length) return;
          if (!browsers[w] || !browsers[w].isConnected()) browsers[w] = await launch();
          const lost = await work(items[i], browsers[w], i);
          if (lost) { await browsers[w].close().catch(() => {}); browsers[w] = null; }     // (a browser that hung is not asked again)
        }
      }));
    },
    async close() { for (const b of browsers) if (b) await b.close().catch(() => {}); if (server.closeAllConnections) server.closeAllConnections(); await new Promise((r) => server.close(r)); },
  };
}

/** A page of the lab at an address, on the stepped clock, with the look and the hand in it, before its first frame. */
async function openPage(browser, base, hash, env) {
  const ctx = await browser.newContext({ ...contextOf(env.device), serviceWorkers: 'block' });
  try {
    const origin = new URL(base).origin;
    // (nothing leaves this machine: the page asks for nothing but itself, and a driven browser reports nothing)
    await ctx.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    await ctx.addInitScript(GOLD.goldenOwn, { card: env.card, vendor: env.vendor, not: env.not });
    await ctx.addInitScript(steppedClock);
    await ctx.addInitScript({ content: GOLD.pageScript({ touch: env.device.touch }) });
    const page = await ctx.newPage(), errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push(String((e && e.message) || e).slice(0, 300)));
    await page.goto(`${base}#${hash}`, { waitUntil: 'load', timeout: 60000 });
    if (!(await page.evaluate(() => !!(window.orbiflow && typeof window.orbiflow.state === 'function' && window.__golden && window.__golden.play && window.__step)))) throw new Error('the page did not come up');
    const up = await page.evaluate(() => window.__golden.begin());
    return { ctx, page, errors, up };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}

/** Within `ms`, or an error that says what hung. */
const within = (ms, what, work) => {
  let t;
  work.catch(() => {});                // (what hung fails later, when its browser is closed: nobody waits for it then)
  return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error(`${what} did not end in ${secs(ms)} s`), { hung: true })), ms); })]).finally(() => clearTimeout(t));
};

/** What the page offers on each kind of surface, asked of the page itself. */
async function planOf(lab, env) {
  const surfaces = new Array(GOLD.SURFACES.length);
  await lab.run(GOLD.SURFACES.map((s, i) => ({ ...s, i })), async (s, browser) => {
    const { ctx, page } = await within(90000, `the page at ${s.sig}`, openPage(browser, lab.base, `k=${s.sig}`, env));
    try { surfaces[s.i] = { role: s.role, ...(await within(90000, `the plan of ${s.sig}`, page.evaluate(() => window.__golden.plan()))), sig: s.sig }; } finally { await ctx.close().catch(() => {}); }
  });
  return { prints: surfaces[0].prints, surfaces };
}

/** The cells a command asks for. */
async function cellsOf(lab, env) {
  if (opt.set === 'cells') { try { return { cells: opt.cells.map(GOLD.cellOf), plan: null }; } catch (e) { stop(2, e.message); } }
  const plan = await planOf(lab, env);
  return { cells: GOLD.cellsOfPlans(opt.set, plan), plan };
}

/** What the page said of a surface's cut, where it said anything (a cut that throws gives no slider cell): a line each. */
const sayPlan = (plan, label = '') => { for (const s of plan.surfaces) if (s.said && s.said.length) console.log(`note: ${label}the cut of ${s.sig}: ${s.said.join('; ')}`); };

/** One cell played: its record, and the stills of the frames asked for, { frame, pane, png: Buffer }. */
async function playCell(browser, base, cell, env, stillsAt = []) {
  const t0 = Date.now(), steps = GOLD.framesOf(cell.motion), want = new Set(stillsAt);
  let n = 0;
  for (const s of steps) if (s.rec) { if (want.has(n)) s.png = true; n++; }
  const { ctx, page, errors, up } = await openPage(browser, base, cell.hash, env);
  try {
    const played = [], stills = [];
    for (let i = 0; i < steps.length; i += CHUNK) played.push(...(await page.evaluate((c) => window.__golden.play(c), steps.slice(i, i + CHUNK))));
    const view = await page.evaluate(() => window.__golden.view());
    played.forEach((p, frame) => {
      for (const a of p.panes) {
        if (a.png) { stills.push({ frame, pane: a.id, png: Buffer.from(a.png.slice(a.png.indexOf(',') + 1), 'base64') }); delete a.png; }
        a.grid = GOLD.gridOfText(a.grid);
      }
    });
    const { problems, notes } = GOLD.judgeCell({ cell, env, view, up, played });
    const meta = {
      tool: 'golden-frames', build: up.build, buildAt: up.buildAt, mark: up.mark, device: env.device.id, class: env.klass, gpuAsked: env.gpu, gpuSaid: view.gpuClass,
      viewport: [up.vw, up.vh], dpr: up.dpr, touch: !!env.device.touch, card: view.card, cardOwn: view.cardOwn, browser: browser.version(), on: `${os.platform()} ${os.arch()}`,
      clock: env.not.length ? `not owned: ${env.not.join(', ')}` : 'owned', raster2d: env.raster2d, at: new Date().toISOString(),
    };
    // (the view keeps the hand's words, `said`, which open the notes too: the compare reads them in the view, VIEW_SAID)
    const record = GOLD.recordOf({ cell, meta, view, played, notes, errors: errors.slice(), took: +secs(Date.now() - t0) });
    record.problems = problems;
    return { record, stills };
  } finally { await ctx.close().catch(() => {}); }
}

const fileOf = (dir, id) => path.join(dir, `${id}.json`);
const stillOf = (dir, id, frame, pane, tag = '') => path.join(dir, 'stills', id, `${tag}f${String(frame).padStart(3, '0')}-${pane}.png`);
const panesOf = (rec) => (rec.panes.table[0] || []).map(([id, w, h]) => `${id} ${w}×${h}`).join(', ') || 'no pane';

/**
 * The records of a folder, by their cells' names, in the order they were asked for (the folder's own list), then by
 * name. `other`: the names of files that are records of another version of this tool, which are not read.
 */
function readRecords(dir, other = []) {
  const got = new Map(), out = new Map();
  if (!fs.existsSync(dir)) stop(2, `no such folder: ${dir}`);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && !x.startsWith('_')).sort()) {
    const j = readJson(dir, f);
    if (j && j.golden === GOLD.RECORD_VERSION && j.id && typeof j.light === 'string') got.set(j.id, j);
    else if (j && j.golden !== undefined && j.id) other.push(f);
  }
  for (const c of listOf(dir)) if (got.has(c.id)) out.set(c.id, got.get(c.id));
  for (const [id, j] of got) if (!out.has(id)) out.set(id, j);
  return out;
}
const readJson = (dir, f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
/** The cells a folder's record asked for, as its own list says (_record.json): [{ id, ok, problems }]. */
const listOf = (dir) => ((readJson(dir, '_record.json') || {}).cells || []).filter((c) => c && c.id);

/** The cells played on one page and written into a folder: { done: [{ id, ok, … }], failed }. */
async function recordInto(lab, dir, cells, env, { clear = false, say = console.log, label = '' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  if (clear) { for (const [id] of readRecords(dir)) fs.rmSync(fileOf(dir, id), { force: true }); for (const f of ['stills', '_plan.json']) fs.rmSync(path.join(dir, f), { recursive: true, force: true }); }
  const t0 = Date.now(), done = new Array(cells.length);
  let build = '';
  await lab.run(cells, async (cell, browser, i) => {
    const frames = GOLD.framesOf(cell.motion).filter((s) => s.rec).length;
    const at = [...new Set([...GOLD.keptFrames(frames, opt.keep), ...opt.keepFrames.filter((f) => f < frames)])];
    fs.rmSync(fileOf(dir, cell.id), { force: true });
    try {
      const { record, stills } = await within(CELL_MS, `the cell ${cell.id}`, playCell(browser, lab.base, cell, env, at));
      fs.writeFileSync(fileOf(dir, cell.id), `${JSON.stringify(record)}\n`);
      for (const s of stills) { const f = stillOf(dir, cell.id, s.frame, s.pane); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s.png); }
      const ok = !record.problems.length;
      build = build || record.meta.build;
      done[i] = { id: cell.id, ok, frames: record.frames, panes: panesOf(record), painters: record.painters, took: record.took, problems: record.problems, notes: record.notes, errors: record.errors.length };
      say(`${ok ? 'ok  ' : 'FAIL'} ${label}${cell.id}  ${record.frames} frames, ${panesOf(record)}${record.painters.length ? `, ${record.painters.join(' → ')}` : ''}, ${record.took} s`
        + `${record.problems.length ? `\n     ${record.problems.join('\n     ')}` : ''}${record.notes.length ? `\n     note: ${record.notes.join('; ')}` : ''}${record.errors.length ? `\n     the page logged: ${record.errors[0]}${record.errors.length > 1 ? ` (and ${record.errors.length - 1} more)` : ''}` : ''}`);
    } catch (e) {
      const why = String((e && e.message) || e).split('\n')[0].slice(0, 300);
      done[i] = { id: cell.id, ok: false, frames: 0, problems: [why] };
      say(`FAIL ${label}${cell.id}  ${why}`);
      return !!(e && e.hung) || /Target .*closed|browser has been closed|crash/i.test(why);
    }
    return false;
  });
  const failed = done.filter((d) => !d.ok).length;
  const index = { golden: GOLD.RECORD_VERSION, what: 'the cells of one record', build, device: env.device.id, class: env.klass, raster2d: env.raster2d, set: opt.set, jobs: opt.jobs, took: +secs(Date.now() - t0), cells: done };
  fs.writeFileSync(path.join(dir, '_record.json'), `${JSON.stringify(index, null, 1)}\n`);
  return { done, failed, took: index.took, build: index.build };
}

/**
 * What the page said of itself after a cell (G.view) that is not the same in two records: its state, its class, its
 * levels, and the words the hand's acts drew from it (`said`: Play did not start here, no slider here, the slider's
 * start and step, no cut). Not the machine's counts (the workers asked, a late worker, the browser's frame not given in
 * time), nor the card's names, which the records' heads compare. A record made without a view is not judged by it; nor
 * by the hand's words, a record whose view does not keep them (the tool before Mon 14 Dec 2026 kept them in the notes
 * alone, which no compare reads).
 */
const VIEW_SAID = ['sig', 'kind', 'chart', 'print', 'zoom', 'main', 'dec', 'dark', 'pane', 'quality', 'fluid', 'moving', 'address', 'gpuClass', 'tier', 'floor', 'most', 'said'];
const viewApart = (va, vb) => {
  if (!va || !vb) return [];
  const said = (v) => (v === undefined ? 'nothing' : JSON.stringify(v));
  const kept = (k) => k !== 'said' || ('said' in va && 'said' in vb);
  return VIEW_SAID.filter((k) => kept(k) && said(va[k]) !== said(vb[k])).map((k) => `${k} ${said(va[k])}, then ${said(vb[k])}`);
};

/** What a folder's page said it offers (its _plan.json, written with the records of a sample or the full set), or null. */
const readPlan = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, '_plan.json'), 'utf8')); } catch { return null; } };

/**
 * Two folders compared: the table, the verdict, and the rows. A cell whose page logged an error that it had not is not
 * the same; nor are the two when both folders say what their pages offered and that is not the same.
 */
function compareDirs(a, b) {
  const otherA = [], otherB = [], before = readRecords(a, otherA), after = readRecords(b, otherB);
  if (!before.size || !after.size) stop(2, `no record in ${!before.size ? a : b}`);
  const planA = readPlan(a), planB = readPlan(b), plan = planA && planB ? GOLD.planDiff(planA, planB) : [];
  // (the cells each folder's own list asked for and it has no record of: one that neither could play is named too)
  const unplayed = (dir, got) => new Map(listOf(dir).filter((c) => !got.has(c.id)).map((c) => [c.id, String((c.problems || [])[0] || '').slice(0, 140)]));
  const rows = GOLD.compareRecords(before, after, { tol: opt.tol, facts: opt.facts, unplayed: { before: unplayed(a, before), after: unplayed(b, after) } });
  for (const r of rows) {
    if (r.only) continue;
    const was = new Set(before.get(r.id).errors || []), fresh = (after.get(r.id).errors || []).filter((e) => !was.has(e));
    if (fresh.length) { r.bad = true; r.notes.push(`the page logged an error it had not: ${fresh[0].slice(0, 140)}`); }
    // (a record that failed its own checks, as a class the page did not take, proves nothing either way)
    for (const [side, rec] of [['before', before.get(r.id)], ['after', after.get(r.id)]]) if (rec.problems && rec.problems.length) { r.bad = true; r.notes.push(`the record ${side} failed: ${String(rec.problems[0]).slice(0, 140)}`); }
    // (what the page said of itself after the cell, its class and levels among it: a page that stops saying its levels
    // turns the levels check off on its side, and is not the same page; the second review of Sun 13 Dec 2026, R2)
    const viewNot = viewApart(before.get(r.id).view, after.get(r.id).view);
    if (viewNot.length) { r.bad = true; r.notes.push(`the page said of itself ${viewNot.join(', ')}`); }
    if (r.factsNot && r.factsNot.length) r.notes.push(`not compared: ${r.factsNot.join(', ')}`);
  }
  // (a record that does not say how its 2D canvases were drawn was made before the tool said: by the card)
  const one = (m) => { const r = [...m.values()][0].meta; return { build: r.build, device: r.device, class: r.class, browser: r.browser, on: r.on, card: r.cardOwn, clock: r.clock, '2D canvases': r.raster2d || 'card' }; };
  const A = one(before), B = one(after), unlike = ['device', 'class', 'browser', 'on', 'card', 'clock', '2D canvases'].filter((k) => A[k] !== B[k]);
  const head = [`before: ${a}  (build ${A.build || '?'}, ${A.class} on ${A.device}, 2D canvases ${A['2D canvases'] === 'card' ? 'by the card' : 'in software'})`, `after:  ${b}  (build ${B.build || '?'}, ${B.class} on ${B.device}, 2D canvases ${B['2D canvases'] === 'card' ? 'by the card' : 'in software'})`];
  if (unlike.length) head.push(`NOT MADE ALIKE: ${unlike.map((k) => `${k} ${A[k]} / ${B[k]}`).join('; ')}. A record is its machine's and its browser's: what differs below may be theirs.`);
  if (plan.length) head.push(`THE TWO PAGES DO NOT OFFER THE SAME (their _plan.json):\n  ${plan.join('\n  ')}`);
  // (a folder made with --cells, by the tool before it asked the page, or topped up with --record --cells, says nothing
  // of what its page offered: its cells alone are judged, and that is said, as the second review of Sun 13 Dec 2026, R2)
  if (!planA || !planB) head.push(`note: the plans were not compared: ${planA || planB ? `${planA ? b : a} does not say` : 'neither folder says'} what its page offered (no _plan.json); the cells alone are judged`);
  for (const [dir, other] of [[a, otherA], [b, otherB]]) if (other.length) head.push(`note: ${dir}: ${other.length} file${other.length === 1 ? ' is a record' : 's are records'} of another version of this tool, not read (${other.slice(0, 3).join(', ')}${other.length > 3 ? ', …' : ''})`);
  const verdict = GOLD.verdictOf(rows, { tol: opt.tol, facts: opt.facts, plan });
  return { rows, verdict, plan, text: `${head.join('\n')}\n\n${GOLD.tableText(rows)}\n\n${verdict.text}` };
}

// ------------------------------------------------------------------------------------------------ the commands

const git = (args, cwd = root) => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || (r.error && r.error.message) || '').trim().split('\n')[0]}`);
  return r.stdout.trim();
};

/** The page of a tree, built by that tree's own builder into `out`. */
function build(tree, out) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  const esbuild = env.ESBUILD_BIN || findEsbuildBin(root);       // (a tree checked out for this has no packages of its own)
  if (esbuild) env.ESBUILD_BIN = esbuild;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync(process.execPath, [path.join(tree, 'tools', 'build.mjs'), '--out', out], { cwd: tree, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0 || !fs.existsSync(out)) throw new Error(`the page of ${tree} does not build (its builder ended with ${r.status === null ? r.signal : r.status}${fs.existsSync(out) ? '' : ' and wrote no page'}):\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n')}`);
  return (r.stdout.trim().split('\n').pop() || '').trim();
}

async function main() {
  if (opt.mode === 'compare') {
    const c = compareDirs(opt.a, opt.b);
    console.log(c.text);
    return c.verdict.bad ? 1 : 0;
  }
  const env = envOf();
  if (opt.mode === 'list' || opt.mode === 'record') {
    const html = opt.html || path.join(root, 'docs', 'index.html'), lab = await openLab(html, opt.jobs);
    try {
      const { cells, plan } = await cellsOf(lab, env);
      if (opt.mode === 'list') {
        for (const c of cells) console.log(`${c.id.padEnd(40)} #${c.hash}  ${GOLD.framesOf(c.motion).filter((s) => s.rec).length} frames${c.his ? '  (his view of Sun 13 Dec 2026)' : ''}`);
        if (plan) sayPlan(plan);
        console.log(`${cells.length} cells (${opt.set})${plan ? `; the page lists ${plan.prints.join(', ')}; ${plan.surfaces.map((s) => `${s.sig}: ${s.charts.join('/')}${s.sliders ? `, ${s.sliders} sliders` : ''}`).join('; ')}` : ''}`);
        return 0;
      }
      if (plan) sayPlan(plan);
      console.log(`golden frames: ${cells.length} cells (${opt.set}) of ${path.relative(process.cwd(), html) || html}, ${env.klass} on ${env.device.id} (${env.device.viewport.width}×${env.device.viewport.height} at ${env.device.dpr}×), ${opt.jobs} browsers${env.not.length ? `, without ${env.not.join(', ')}` : ''}; ${RASTER_SAID[env.raster2d]}`);
      const r = await recordInto(lab, opt.dir, cells, env, { clear: opt.set !== 'cells' });
      if (plan) fs.writeFileSync(path.join(opt.dir, '_plan.json'), `${JSON.stringify(plan, null, 1)}\n`);
      console.log(`${r.done.length - r.failed} of ${r.done.length} cells recorded of build ${r.build || '?'}, ${r.done.reduce((t, d) => t + (d.frames || 0), 0)} frames, in ${r.took} s: ${opt.dir}${r.failed ? `; ${r.failed} FAILED` : ''}`);
      return r.failed ? 1 : 0;
    } finally { await lab.close(); }
  }
  // --against: that commit's page and this tree's, the same cells on both
  let sha, short;
  try { sha = git(['rev-parse', '--verify', `${opt.rev}^{commit}`]); short = sha.slice(0, 7); } catch (e) { stop(2, `${opt.rev}: ${e.message}`); }
  const out = opt.out || path.join(root, 'tmp', 'golden', `against-${short}`), dirA = path.join(out, 'before'), dirB = path.join(out, 'after');
  // (the folder by its own name, not by a link to it: a builder asks whether it is the file that was run, by its path,
  // and on a Mac the temporary folder is reached through a link. It then built nothing and said nothing)
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'orbiflow-golden-')), tree = path.join(tmp, 'tree');
  const away = () => { try { git(['worktree', 'remove', '--force', tree]); } catch { /* not made */ } fs.rmSync(tmp, { recursive: true, force: true }); try { git(['worktree', 'prune']); } catch { /* as it is */ } };
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { away(); process.exit(2); });
  try {
    git(['worktree', 'add', '--detach', tree, sha]);
    console.log(`before: ${short} (${git(['log', '-1', '--format=%s', sha]).slice(0, 80)}): ${build(tree, path.join(dirA, 'index.html'))}`);
  } catch (e) { away(); stop(2, e.message); }
  away();
  try { console.log(`after:  the tree at ${root}: ${build(root, path.join(dirB, 'index.html'))}`); } catch (e) { stop(2, e.message); }
  const labA = await openLab(path.join(dirA, 'index.html'), opt.jobs), labB = await openLab(path.join(dirB, 'index.html'), opt.jobs);
  let cells, failed = 0, plans = null, closedA = false;
  try {
    if (opt.set === 'cells') ({ cells } = await cellsOf(labB, env));
    else {
      // (both pages are asked what there is to play, and the cells of both are played: what the page after no longer
      // offers would be in no cell of its own plan, and the two would be "the same" over fewer cells)
      plans = { before: await planOf(labA, env), after: await planOf(labB, env) };
      cells = GOLD.cellsOfPlans(opt.set, plans.before, plans.after);
      sayPlan(plans.before, 'before, '); sayPlan(plans.after, 'after, ');
      const differs = GOLD.planDiff(plans.before, plans.after);
      if (differs.length) console.log(`THE TWO PAGES DO NOT OFFER THE SAME (the cells of both plans are played on both):\n  ${differs.join('\n  ')}`);
    }
    console.log(`golden frames: ${cells.length} cells (${opt.set}${plans ? ', of what both pages offer' : ''}), ${env.klass} on ${env.device.id}, ${opt.jobs} browsers; ${RASTER_SAID[env.raster2d]}`);
    failed += (await recordInto(labA, dirA, cells, env, { clear: true, label: 'before  ' })).failed;
    // (the page before's browsers are closed before the page after is played, as when only the page after was asked)
    await labA.close(); closedA = true;
    failed += (await recordInto(labB, dirB, cells, env, { clear: true, label: 'after   ' })).failed;
    if (plans) for (const [dir, p] of [[dirA, plans.before], [dirB, plans.after]]) fs.writeFileSync(path.join(dir, '_plan.json'), `${JSON.stringify(p, null, 1)}\n`);
  } finally { if (!closedA) await labA.close(); await labB.close(); }
  const c = compareDirs(dirA, dirB);
  console.log(`\n${c.text}`);
  fs.writeFileSync(path.join(out, 'compare.txt'), `${c.text}\n`);
  fs.writeFileSync(path.join(out, 'compare.json'), `${JSON.stringify({ before: sha, tol: opt.tol, facts: opt.facts, raster2d: env.raster2d, plan: c.plan, rows: c.rows }, null, 1)}\n`);
  // a still of each cell that differs, before and after: the first frame that differs and the one furthest apart
  const differ = c.rows.filter((r) => r.bad && !r.only && (r.first >= 0 || r.firstFact));
  fs.rmSync(path.join(out, 'stills'), { recursive: true, force: true });
  if (opt.stills && differ.length) {
    const some = differ.slice(0, 12), byId = new Map(cells.map((x) => [x.id, x]));
    for (const [dir, tag] of [[dirA, 'before-'], [dirB, 'after-']]) {
      const lab = await openLab(path.join(dir, 'index.html'), opt.jobs), kept = readRecords(dir);
      try {
        await lab.run(some, async (r, browser) => {
          const at = [...new Set([r.first, r.maxAt && Number.isFinite(r.max) ? r.maxAt.frame : -1, r.firstFact ? r.firstFact.frame : -1].filter((f) => f >= 0))];
          try {
            const { record, stills } = await within(CELL_MS, `the cell ${r.id}`, playCell(browser, lab.base, byId.get(r.id), env, at));
            for (const s of stills) { const f = stillOf(out, r.id, s.frame, s.pane, tag); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s.png); }
            // (the frames played again must be the frames that were compared)
            const was = kept.get(r.id);
            if (was && at.some((f) => record.pixels[f] !== was.pixels[f])) console.log(`note: ${r.id}, played again for its stills, gave other pixels than it had: its frames are not the same on every run`);
          } catch (e) { console.log(`no still of ${r.id}: ${String((e && e.message) || e).split('\n')[0]}`); return !!(e && e.hung); }
          return false;
        });
      } finally { await lab.close(); }
    }
    console.log(`stills of ${some.length} cell${some.length === 1 ? '' : 's'} that differ${some.length === 1 ? 's' : ''}, before and after: ${path.join(out, 'stills')}${differ.length > some.length ? ` (the first ${some.length} of ${differ.length})` : ''}`);
  }
  return c.verdict.bad || failed ? 1 : 0;
}

// (the process ends in the write's callback: a reader that is slow has every line. tools/check.mjs, leave)
const code = await main().catch((e) => { console.error(String((e && e.stack) || e)); return 2; });
process.exitCode = code;
process.stdout.write('', () => process.exit(code));
