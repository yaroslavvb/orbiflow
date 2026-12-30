#!/usr/bin/env node
// plan-tape.mjs — the GL tape: plays the page's own engines in Node on a WebGL2 context that writes down every call,
// and says whether two trees of src/ ask the card for the same things.
//
// Its use: a refactor that moves a decision out of an engine into a plan module is right when every cell's tape is
// the same before and after.
//
//   node tools/plan-tape.mjs --base <git rev>            plays that tree and this one, cell for cell; exit 0: the same
//   node tools/plan-tape.mjs --base <rev> --head <rev>   two commits, neither of them this tree
//   node tools/plan-tape.mjs --list [--engine fluid]     the cells, and why each is there
//   node tools/plan-tape.mjs --record <dir>              a digest for every cell (tapes whole for --keep <cells>)
//   node tools/plan-tape.mjs --compare <dirA> <dirB>     two records
//   node tools/plan-tape.mjs --coverage [--json <file>]  what of the engines no cell ran, and the decisions by case in it
//
//   --engine a,b     only these engines' cells        --cells x,y,/re/   only these (an id, a part of one, an expression)
//   --jobs n         cells played at once (default 4: this is batch work; on his laptop's place, the M5, 8)
//   --keep x,/re/    keep these cells' tapes whole     --root <dir>       play another tree's src/ than this one's
//   --cells quick    the quick set (about forty cells, for edits; the whole list is the proof)
//   --cells why:triples   one family (pairs, threshold, flag, knob, card, zoom, sweep, triples, lost, governor,
//                    heat-ramp, shutter, zoom-play, levels, edge, clocks pairs, clocks governor)
//   --show n         differing cells shown in full (default 3)
//
// Exit: 0 the same (or done), 1 they differ, 2 it could not run (a cell threw, a tree could not be had).
//
// The engines: `fluid` (the Fluid, the Jets and the Ripples through src/fluid-loop.js, with the page's disc and
// governor) and `clocks` (the Clocks and the Scrolls through src/clocks-view.js, with the governor). The cells are
// tools/lib/tape-cells.mjs, the stand-in tools/lib/gl-tape.mjs and tape-page.mjs, the players tools/lib/tape-play.mjs
// and tape-play-clocks.mjs, the governor as the page drives it tools/lib/tape-governor.mjs. Under --base and --root the
// cells, the stand-in and the players are always this tree's: only src/ is the other's. What a tape is not, and what
// must not be claimed from it, is said at the head of gl-tape.mjs: no card, no compile, no pixel; a lost context only
// as the script loses it. Held fixed in every cell, so never proven by an exit 0 (the tape's review, F6, F8, F13): a
// read-back answers zeros (the pencil's picked colour is always black; the sparks read nothing back); a compile and a
// link never fail; a timer query is never disjoint; what an engine does to its canvas's style (its visibility) is not
// on the tape; the print is never paused, decomposed or changed in a run, nor the surface but by the slider; the
// governor's skip meter is the script's, and its other calls on the page (a chart, a print or a tab changed, a wake)
// have no cell. Incomplete targets, missing extensions, a slow compile and a lost context are played.
// A comparison's own value is played only by the family `edge`: a target of exactly each area the fluid family
// compares with, on the desk and tablet rows (and the phone where whole pixels give it). No other kind of threshold (a
// canvas's side, a zoom, a rate, a velocity, a count) is played at its value, so a `>` written `>=` there lives in
// every cell: a lane does not claim an edge from the tape. The levers' proof 1 (tools/lib/plan-proof.mjs: each number
// a plan's text compares with, below, at and above) holds those (the GL tape's second look, Sun 13 Dec 2026, G6).
//
// A lane's proof, in one line: with its change in the working tree, `node tools/plan-tape.mjs --base <the commit it
// started from> --jobs 8` on the M5 (one process on the mini); exit 0 is the same tape in every cell. Read it beside
// `--coverage`: a decision no cell ran, or ran on one side only, is proven by an exit 0 of nothing.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { partsWithSrc } from './lib/parts-with-src.mjs';
import { allCells, pickCells } from './lib/tape-cells.mjs';
import { diffTapes, TAPE_FORMAT } from './lib/gl-tape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const WORKER = path.join(HERE, 'lib', 'tape-worker.mjs');

function parseArgs(argv) {
  const a = { jobs: 4, show: 3, cells: 'all', engine: null, keep: '', root: REPO };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => { if (i + 1 >= argv.length) fail(`${k} needs a value`); return argv[++i]; };
    if (k === '--list') a.list = true;
    else if (k === '--record') a.record = next();
    else if (k === '--compare') { a.compare = [next(), next()]; }
    else if (k === '--base') a.base = next();
    else if (k === '--head') a.head = next();
    else if (k === '--coverage') a.coverage = true;
    else if (k === '--json') a.json = next();
    else if (k === '--engine') a.engine = next();
    else if (k === '--cells') a.cells = next();
    else if (k === '--jobs') a.jobs = Math.max(1, Number(next()) | 0);
    else if (k === '--keep') a.keep = next();
    else if (k === '--root') a.root = path.resolve(next());
    else if (k === '--show') a.show = Math.max(0, Number(next()) | 0);
    else if (k === '--quiet') a.quiet = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else fail(`an argument plan-tape does not know: ${k}`);
  }
  return a;
}
function fail(msg) {
  console.error('plan-tape: ' + msg);
  // (a tree already taken out for --base goes too: an exit skips a finally; the review's F7, a --head that is no commit)
  for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } }
  process.exit(2);
}

/**
 * Play cells on a tree, `jobs` at once, each in a thread of its own. Gives a Map id -> result (ok or not). One cell to a
 * thread, always: the page's modules keep state (a dressed row's module hook, the module cache, knobs, flags, caches),
 * and a cell played after another in the same thread is not the cell played alone (the tape's review, F10: a dressed
 * cell, then a plain one, gave the plain one another tape). Reusing threads to go faster would invent differences.
 */
export function playAll(cells, { root, jobs = 4, keep = () => false, coverage = false, onDone = null } = {}) {
  return new Promise((resolve) => {
    const results = new Map();
    let next = 0, running = 0;
    const pump = () => {
      if (next >= cells.length && running === 0) { resolve(results); return; }
      while (running < jobs && next < cells.length) {
        const cell = cells[next++];
        running++;
        let settled = false;
        const done = (res) => {
          if (settled) return;
          settled = true;
          results.set(cell.id, res);
          running--;
          if (onDone) onDone(cell, res, results.size, cells.length);
          pump();
        };
        const w = new Worker(WORKER, { workerData: { cell, root, keep: !!keep(cell), coverage }, stdout: false, stderr: false });
        w.once('message', (msg) => { done(msg); w.terminate(); });
        w.once('error', (err) => done({ ok: false, id: cell.id, error: String((err && err.stack) || err) }));
        w.once('exit', (code) => done({ ok: false, id: cell.id, error: `the cell's thread ended with code ${code} and no tape` }));
      }
    };
    pump();
  });
}

const safeName = (id) => id.replace(/[^A-Za-z0-9._-]+/g, '_');

function writeRecord(dir, meta, results, cells) {
  fs.mkdirSync(path.join(dir, 'tapes'), { recursive: true });
  const out = { format: TAPE_FORMAT, ...meta, cells: {}, errors: {} };
  for (const c of cells) {
    const r = results.get(c.id);
    if (!r || !r.ok) { out.errors[c.id] = r ? r.error : 'not played'; continue; }
    out.cells[c.id] = { digest: r.digest, ...r.stats, ms: Math.round(r.ms), facts: r.facts };
    if (r.lines) fs.writeFileSync(path.join(dir, 'tapes', safeName(c.id) + '.tape'), r.lines.join('\n') + '\n');
  }
  fs.writeFileSync(path.join(dir, 'digests.json'), JSON.stringify(out, null, 1) + '\n');
  return out;
}

const readRecord = (dir) => {
  const f = path.join(dir, 'digests.json');
  if (!fs.existsSync(f)) fail(`no record in ${dir} (digests.json)`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
};
const readTape = (dir, id) => {
  const f = path.join(dir, 'tapes', safeName(id) + '.tape');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\n$/, '').split('\n') : null;
};

function gitRev(root, rev = 'HEAD') {
  try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', rev], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
}
function treeState(root) {
  try { return execFileSync('git', ['-C', root, 'status', '--porcelain', '--', 'src'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() ? 'src changed since the commit' : 'clean'; } catch { return ''; }
}

// (the trees taken out for --base and --head: removed when the run ends, and on a signal, which skips a finally)
const takenOut = new Set();
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(sig, () => {
    for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  });
}

/** A tree of src/ at a commit, in a folder of its own beside nothing: src/ and package.json, taken with git archive. */
function checkoutBase(rev) {
  let full;
  try { full = execFileSync('git', ['-C', REPO, 'rev-parse', '--verify', rev + '^{commit}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { fail(`no such commit here: ${rev}`); }
  // (by its full path: git is run in the repository, -C, and would take a relative TMPDIR's folder for one of its own)
  const dir = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-tape-base-')));
  takenOut.add(dir);
  try {
    // (the archive goes through a file in the tree's own folder, never tar's stdin: bsdtar stops reading at the
    // archive's end marker, and the zeros git archive pads its last record with, written after that, met a closed pipe:
    // "spawnSync tar EPIPE" now and then under load, Mon 14 Dec 2026; test/take-tree.test.js makes it certain)
    const tarFile = path.join(dir, '.plan-tape-src.tar');
    execFileSync('git', ['-C', REPO, 'archive', '--format=tar', '-o', tarFile, full, ...partsWithSrc(REPO, full)]);
    execFileSync('tar', ['-x', '-f', tarFile, '-C', dir]);
    fs.rmSync(tarFile, { force: true });
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    fail(`the tree of ${rev} could not be taken out: ${String(e.message).split('\n')[0]}`);
  }
  return { dir, full };
}

function progress(quiet) {
  const t0 = Date.now();
  let last = 0;
  return (cell, res, n, of) => {
    if (!res.ok) process.stderr.write(`  could not play ${cell.id}\n`);
    if (quiet) return;
    const now = Date.now();
    if (n === of || now - last > 5000) { last = now; process.stderr.write(`  ${n}/${of} cells, ${((now - t0) / 1000).toFixed(0)} s\n`); }
  };
}

function reportErrors(results, cells, label) {
  const bad = cells.filter((c) => { const r = results.get(c.id); return !r || !r.ok; });
  if (!bad.length) return 0;
  console.error(`\n${bad.length} of ${cells.length} cells could not be played${label ? ' on ' + label : ''}:`);
  for (const c of bad.slice(0, 12)) {
    const r = results.get(c.id);
    console.error(`  ${c.id}\n    ${String(r ? r.error : 'not played').split('\n').slice(0, 4).join('\n    ')}`);
  }
  if (bad.length > 12) console.error(`  … and ${bad.length - 12} more`);
  return bad.length;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help || (!a.list && !a.record && !a.compare && !a.base && !a.coverage)) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    return 0;
  }
  const cells = pickCells(a.cells, a.engine);
  const keepSet = a.keep ? new Set(pickCells(a.keep, a.engine).map((c) => c.id)) : new Set();

  if (a.list) {
    const by = new Map();
    for (const c of cells) { if (!by.has(c.engine)) by.set(c.engine, []); by.get(c.engine).push(c); }
    for (const [engine, list] of by) {
      console.log(`${engine}: ${list.length} cells`);
      // (by family, the part of why before its colon; a family's cells at a level the row's class never reaches by itself)
      const fam = new Map();
      for (const c of list) {
        const f = c.why.split(':')[0];
        if (!fam.has(f)) fam.set(f, { n: 0, held: 0, why: c.why });
        const e = fam.get(f);
        e.n++;
        if (c.reach === 'held only') e.held++;
      }
      for (const [f, e] of fam) console.log(`  ${String(e.n).padStart(5)}  ${f}${e.held ? ` (${e.held} at a level the class reaches only when it is held)` : ''}`);
    }
    console.log(`${cells.length} cells in all (of ${allCells().length}); quick: ${cells.filter((c) => c.quick).length}`);
    if (!a.quiet) for (const c of cells) console.log(c.id + (c.reach === 'held only' ? '   (a level held: the class never reaches it by itself)' : ''));
    return 0;
  }

  if (a.compare) {
    const A = readRecord(a.compare[0]), B = readRecord(a.compare[1]);
    const ids = [...new Set([...Object.keys(A.cells), ...Object.keys(B.cells)])];
    const differ = [], only = [];
    for (const id of ids) {
      if (!A.cells[id] || !B.cells[id]) only.push(id);
      else if (A.cells[id].digest !== B.cells[id].digest) differ.push(id);
    }
    const errs = Object.keys(A.errors || {}).length + Object.keys(B.errors || {}).length;
    console.log(`${ids.length} cells: ${ids.length - differ.length - only.length} the same, ${differ.length} differ, ${only.length} in one record only, ${errs} could not be played`);
    for (const id of differ.slice(0, a.show)) {
      const ta = readTape(a.compare[0], id), tb = readTape(a.compare[1], id);
      console.log(`\n${id}\n  ${A.cells[id].digest.slice(0, 16)} (${A.cells[id].lines} lines)   ${B.cells[id].digest.slice(0, 16)} (${B.cells[id].lines} lines)`);
      if (ta && tb) console.log(diffTapes(ta, tb, { nameA: a.compare[0], nameB: a.compare[1] }).text);
      else console.log('  (no whole tape kept for it in both records: record again with --keep)');
    }
    for (const id of differ.slice(a.show)) console.log(`differs: ${id}`);
    for (const id of only) console.log(`in one record only: ${id}`);
    return errs ? 2 : (differ.length || only.length) ? 1 : 0;
  }

  if (a.record) {
    const t0 = Date.now();
    const results = await playAll(cells, { root: a.root, jobs: a.jobs, keep: (c) => keepSet.has(c.id), onDone: progress(a.quiet) });
    const rec = writeRecord(a.record, { root: a.root, commit: gitRev(a.root), tree: treeState(a.root), node: process.version, platform: `${process.platform} ${process.arch}`, jobs: a.jobs, seconds: (Date.now() - t0) / 1000 }, results, cells);
    const bad = reportErrors(results, cells, '');
    const n = Object.keys(rec.cells).length;
    let lines = 0, draws = 0, faults = 0;
    for (const v of Object.values(rec.cells)) { lines += v.lines; draws += v.draws; faults += v.faults; }
    console.log(`${n} cells recorded in ${a.record} (${((Date.now() - t0) / 1000).toFixed(1)} s, ${a.jobs} at once): ${lines} lines, ${draws} draws, ${faults} calls a card would refuse${bad ? `; ${bad} could not be played` : ''}`);
    return bad ? 2 : 0;
  }

  if (a.head && !a.base) fail('--head goes with --base');
  if (a.base) {
    const base = checkoutBase(a.base);
    const head = a.head ? checkoutBase(a.head) : null;
    if (head) a.root = head.dir;
    const headName = a.head || 'this tree';
    let code = 0;
    try {
      const t0 = Date.now();
      console.error(`the base: ${a.base} (${base.full.slice(0, 9)}); ${head ? `the head: ${a.head} (${head.full.slice(0, 9)})` : `this tree: ${gitRev(a.root) || '?'} (${treeState(a.root) || 'not a commit'})`}; ${cells.length} cells`);
      const before = await playAll(cells, { root: base.dir, jobs: a.jobs, onDone: progress(a.quiet) });
      const after = await playAll(cells, { root: a.root, jobs: a.jobs, onDone: progress(a.quiet) });
      const bad = reportErrors(before, cells, 'the base') + reportErrors(after, cells, headName);
      const differ = cells.filter((c) => { const x = before.get(c.id), y = after.get(c.id); return x && y && x.ok && y.ok && x.digest !== y.digest; });
      const same = cells.filter((c) => { const x = before.get(c.id), y = after.get(c.id); return x && y && x.ok && y.ok && x.digest === y.digest; }).length;
      console.log(`${cells.length} cells against ${a.base}: ${same} the same, ${differ.length} differ${bad ? `, ${bad} could not be played` : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      if (differ.length) {
        // the cells that differ are played again with their tapes kept, and set side by side
        const show = differ.slice(0, a.show);
        const keepAll = () => true;
        const [tb, ta] = [await playAll(show, { root: base.dir, jobs: a.jobs, keep: keepAll }), await playAll(show, { root: a.root, jobs: a.jobs, keep: keepAll })];
        for (const c of show) {
          const x = tb.get(c.id), y = ta.get(c.id);
          console.log(`\n${c.id}`);
          if (x && y && x.ok && y.ok && x.lines && y.lines) console.log(diffTapes(x.lines, y.lines, { nameA: a.base, nameB: headName }).text);
        }
        for (const c of differ.slice(a.show)) console.log(`differs: ${c.id}`);
      }
      if (a.json) fs.writeFileSync(a.json, JSON.stringify({ base: a.base, head: a.head || null, differ: differ.map((c) => c.id), same, bad, cells: cells.length }, null, 1) + '\n');
      code = bad ? 2 : differ.length ? 1 : 0;
    } finally {
      fs.rmSync(base.dir, { recursive: true, force: true });
      if (head) fs.rmSync(head.dir, { recursive: true, force: true });
    }
    return code;
  }

  if (a.coverage) {
    const { coverageReport } = await import('./lib/tape-coverage.mjs');
    return coverageReport({ cells, root: a.root, jobs: a.jobs, json: a.json, quiet: a.quiet, playAll, progress });
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (err) => { console.error('plan-tape: ' + ((err && err.stack) || err)); process.exitCode = 2; });
}
