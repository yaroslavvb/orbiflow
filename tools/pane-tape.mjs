#!/usr/bin/env node
// pane-tape.mjs — the pane's tape: the real createDisc of a tree (src/disc.js and all it imports) played in Node on
// recording stand-ins, a seeded script of steps on one pane, every event with an effect written down in order. Two
// trees that write the same tape drew their pane alike, as far as the stand-ins can tell. What is real, what stands in,
// what a line is and what a tape is not: the head of tools/lib/pane-tape.mjs. The script: tools/lib/pane-cells.mjs.
// The spec: docs/reports/refactor/design/spec-painters.md, lane T (the painters' lanes P1, P2, C, P3 are held to it).
//
//   node tools/pane-tape.mjs --base <commit>            records that tree and this one, run for run; exit 0: one tape
//   node tools/pane-tape.mjs --base <rev> --head <rev>  two commits, neither of them this tree
//   node tools/pane-tape.mjs --twice                    records this tree twice: the two must be one, byte for byte
//   node tools/pane-tape.mjs --record <dir>             the tapes of this tree (or --root <dir>, or --base <rev>) in <dir>
//   node tools/pane-tape.mjs --compare <dirA> <dirB>    two records: the first difference of each run, after its step
//   node tools/pane-tape.mjs --spoil                    D.draw spoiled one sign at a time (tools/plan-mutate.mjs's kinds,
//                                                       tools/lib/plan-proof.mjs spoilingsOf), each copy played against
//                                                       the tape of the tree as it is: every spoiling must be seen
//   node tools/pane-tape.mjs --disc <file>              this tree, and this tree with src/disc.js taken from <file>
//                                                       (a refactor tried by script, or a spoiled copy): exit 0 one tape
//   node tools/pane-tape.mjs --list                     the runs, and the steps of each with --show-steps
//   node tools/pane-tape.mjs --spoil --list             the spoilings, by their ids, and nothing is run
//
//   --runs all|quick|<id,id>   which runs (default all: tools/lib/pane-cells.mjs RUNS; quick: QUICK)
//   --seeds n,n,...            each run played under these seeds instead of its own (ids become <run>@<seed>)
//   --steps n                  each run's tour this many steps long (a wider sweep: 20,000 draws a seed is --steps
//                              6000 over the five runs, about 2 minutes a seed with four threads); the probes
//                              (tools/lib/pane-cells.mjs probeSteps, 436 steps) come after the tour in every run
//   --jobs n                   threads at once (default 4; one run to a thread, always: modules keep state)
//   --root <dir>               play another tree's src/ than this one's (the tool and the script are always this tree's)
//   --full                     (--record) a value on a line as its canonical text, not its digest: for reading one
//   --show n                   (--compare, --base) lines of context around a difference (default 6)
//   --spoil options: --lines <a-b>   spoil these lines of src/disc.js, not D.draw's;  --only <words>  the spoilings
//                    whose id holds them;  --retry <json>  only those a former --json left alive or listed;
//                    --json <file>  the verdicts;  --limit <s>  a run that takes longer has hung (default 180);
//                    --part i/n  every n-th spoiling from the i-th;  --reverse  the last first (two machines sharing
//                    one run, their verdicts put together by id).
//                    With --runs all (the default) the quick runs are played first and the whole runs after them:
//                    a spoiling stops at the first line that differs, so most never reach the whole runs.
//
// Exit: 0 the same (or done); 1 they differ, or a spoiling lived that test/pane-tape.test.js's CHANGES_NOTHING does
// not name; 2 it could not run (a tree could not be had, a clean run threw or could not be played).
//
// A lane's proof, in one line: with its change committed or in the working tree, `node tools/pane-tape.mjs --base
// <the commit it branched from>`: exit 0 is the same tape in every run. A spoiled copy of the change must give exit 1
// (spec-painters.md, section 3: "A failed proof stops the lane: report the first difference").
//
// The tape is the tree's own: under --base or --root only src/ is the other tree's; the stand-ins, the script and
// this command are this tree's. A record made by another version of the tool is not compared: record.json names the
// tool's digest, and --compare says so.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RUNS, QUICK, paneScript } from './lib/pane-cells.mjs';
import { partsWithSrc } from './lib/parts-with-src.mjs';
import { PANE_TAPE_FORMAT } from './lib/pane-tape.mjs';
import { codeOf, spoilingsOf, spoiled, changesNothingOf } from './lib/plan-proof.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const LIB = path.join(HERE, 'lib', 'pane-tape.mjs');
const TEST = path.join(REPO, 'test', 'pane-tape.test.js');

// ---------------------------------------------------------------------------------------------------- the tool's own

/** The digest of the tool's own files: two records are compared only when one tool made both. */
export function toolDigest() {
  const h = crypto.createHash('sha256');
  for (const f of ['tools/pane-tape.mjs', 'tools/lib/pane-tape.mjs', 'tools/lib/pane-cells.mjs']) h.update(f + '\0' + fs.readFileSync(path.join(REPO, f)) + '\0');
  return h.digest('hex').slice(0, 16);
}

export function runsOf(which = 'all') {
  if (!which || which === 'all') return RUNS.map((r) => ({ ...r }));
  if (which === 'quick') return QUICK.map((r) => ({ ...r }));
  const all = [...RUNS, ...QUICK], ids = which.split(',').map((s) => s.trim()).filter(Boolean);
  const out = ids.map((id) => all.find((r) => r.id === id));
  if (out.some((r) => !r)) throw new Error(`no run ${ids.filter((id) => !all.find((r) => r.id === id)).join(', ')}: ${all.map((r) => r.id).join(', ')}`);
  return out.map((r) => ({ ...r }));
}

// ---------------------------------------------------------------------------------------------------- a tree's texts

/** Where a block of code that opens at `open` (a `{`) closes, in blanked code; -1 where it does not. */
function closeOf(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const c = code[i];
    if (c === '{' || c === '(' || c === '[') depth++;
    else if ((c === '}' || c === ')' || c === ']') && --depth === 0) return i;
  }
  return -1;
}

/**
 * What the page lays round the pane for the Clocks, as text that the recorder runs around the pane: the function that
 * lays a view of copies round it, and the Clocks' call of it (src/page-copies.js, layRound); in an older tree their
 * block of page.js, or of page-copies.js (`{ const paneDraw = disc.draw, ... }`), between its braces. Throws where the tree
 * has neither (the tape must then be taught the new seam).
 */
export function clocksBlockOf(root) {
  const read = (f) => { const file = path.join(root, f), text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''; return { file, text, code: codeOf(text) }; };
  const now = read('src/page-copies.js'), fn = now.code.indexOf('\nfunction layRound('), call = now.code.indexOf('  layRound(disc, clocksView,');
  if (fn >= 0 && call >= 0) {
    const end = closeOf(now.code, now.code.indexOf('{\n', fn)), last = closeOf(now.code, now.code.indexOf('(', call));
    if (end < 0 || last < 0) throw new Error(`${now.file}: layRound does not close`);
    return `${now.text.slice(fn + 1, end + 1)}\n${now.text.slice(call, last + 1)};\n`;
  }
  const block = (t) => t.code.indexOf('const paneDraw = disc.draw'), old = block(now) >= 0 ? now : read('src/page.js'), at = block(old);
  if (at < 0) throw new Error(`${root}: neither layRound(disc, clocksView, …) in src/page-copies.js nor a block "const paneDraw = disc.draw" in src/page.js: the tape must be taught where the Clocks are now`);
  const open = old.code.lastIndexOf('{', at), close = open < 0 ? -1 : closeOf(old.code, open);
  if (close < 0) throw new Error(`${old.file}: the Clocks' block does not close`);
  return old.text.slice(open + 1, close);
}

/** D.draw in a text of disc.js: { from, to } offsets of `D.draw = ...` up to its closing `};`, and its lines. */
export function drawSpanOf(text) {
  const code = codeOf(text);
  const at = code.indexOf('\n  D.draw = (o) => {');
  if (at < 0) throw new Error('src/disc.js: no "  D.draw = (o) => {"');
  const open = code.indexOf('{', at + 1);
  const close = closeOf(code, open);
  if (close < 0) throw new Error('src/disc.js: D.draw does not close');
  const lineAt = (i) => text.slice(0, i).split('\n').length;
  return { from: at + 1, to: close + 2, first: lineAt(at + 1), last: lineAt(close) };
}

/** The spoilings of a span of disc.js (plan-mutate's kinds), renumbered within the span: 'D.draw: && -> || #3'. */
export function spoilingsOfSpan(text, span, name = 'D.draw') {
  const seen = new Map();
  return spoilingsOf(text).filter((s) => s.from >= span.from && s.to <= span.to).map((s) => {
    const what = s.id.replace(/^[^:]*: /, '').replace(/ #\d+$/, '');
    const n = (seen.get(what) || 0) + 1;
    seen.set(what, n);
    return { ...s, id: `${name}: ${what} #${n}` };
  });
}

// ---------------------------------------------------------------------------------------------------- playing

/** One run of the script on a tree, in a thread of its own. Resolves { ok, lines?, seen?, throws, error, hung, ms }. */
/**
 * The tool's files must stay as they were when this command began: a thread loads the recorder anew, and a run made
 * by another version of it would be set against a tape of this one (each would differ for no change of the tree).
 */
let TOOL_AT_START = null;
function toolUnchanged() {
  const now = toolDigest();
  if (TOOL_AT_START === null) TOOL_AT_START = now;
  if (now !== TOOL_AT_START) {
    console.error(`pane-tape: the tool's own files changed while it ran (${TOOL_AT_START} -> ${now}): its tapes would be of two tools. Run it from a copy of the tree nothing edits.`);
    removeTaken();
    process.exit(2);
  }
}

export function playRun({ root, run, clocksBlock, discText = null, against = null, full = false, limitMs = 0 }) {
  toolUnchanged();
  // (the script is made here, once, and handed whole: a thread never reads the script's module)
  const script = { ...paneScript(run), seed: run.seed };
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false, timer = null;
    const w = new Worker(LIB, { workerData: { paneTape: { root, script, clocksBlock, discText, against, full } }, stdout: false, stderr: false });
    const finish = (res) => { if (done) return; done = true; if (timer) clearTimeout(timer); w.terminate(); resolve({ ...res, ms: Date.now() - t0 }); };
    if (limitMs > 0) timer = setTimeout(() => finish({ ok: false, hung: true, error: `no tape in ${limitMs / 1000} s` }), limitMs);
    w.once('message', (m) => finish(m));
    w.once('error', (e) => finish({ ok: false, error: String((e && e.stack) || e), syntax: !!(e && e.name === 'SyntaxError') }));
    w.once('exit', (code) => finish({ ok: false, error: `the thread ended with code ${code} and no tape` }));
  });
}

/** Jobs played `jobs` at once; `each(job, res)` as each ends. Resolves the results in the jobs' order. */
export async function playAll(list, { jobs = 4, each = null } = {}) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= list.length) return;
      out[i] = await playRun(list[i]);
      if (each) each(list[i], out[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, list.length)) }, worker));
  return out;
}

// ---------------------------------------------------------------------------------------------------- trees

const takenOut = new Set();
const removeTaken = () => { for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } } takenOut.clear(); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { removeTaken(); process.exit(sig === 'SIGINT' ? 130 : 143); });

/** A commit's src/ (and package.json) in a folder of its own, by git archive: { dir, full }. */
export function takeOut(rev, repo = REPO) {
  const full = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', rev + '^{commit}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'pane-tape-'));
  takenOut.add(dir);
  // (through a file, not tar's stdin: on the loaded mini a child handed its input by execFileSync once failed with
  // EPIPE here, and once hung for good in the test; Mon 14 Dec 2026)
  const tarFile = path.join(dir, '.pane-tape-src.tar');
  execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', tarFile, full, ...partsWithSrc(repo, full)], { stdio: ['ignore', 'ignore', 'pipe'] });
  execFileSync('tar', ['-x', '-f', tarFile, '-C', dir], { stdio: ['ignore', 'ignore', 'pipe'] });
  fs.rmSync(tarFile, { force: true });
  return { dir, full };
}
const gitShort = (root) => { try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const treeState = (root) => { try { return execFileSync('git', ['-C', root, 'status', '--porcelain', '--', 'src'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() ? 'src changed since the commit' : 'clean'; } catch { return 'not a git tree'; } };

/** The tapes of a tree: { runs: [{ id, ok, lines, throws, sha, error }] }. */
export async function recordTree(root, { runs, jobs = 4, full = false, limitMs = 0, quiet = false } = {}) {
  const clocksBlock = clocksBlockOf(root);
  const t0 = Date.now();
  const res = await playAll(runs.map((run) => ({ root, run, clocksBlock, full, limitMs })), {
    jobs,
    each: (job, r) => { if (!quiet) process.stderr.write(`  ${job.run.id}: ${r.ok ? `${r.lines.length} lines, ${r.throws} throws` : 'COULD NOT BE PLAYED'} (${(r.ms / 1000).toFixed(1)} s)\n`); },
  });
  return {
    seconds: (Date.now() - t0) / 1000,
    runs: runs.map((run, i) => {
      const r = res[i];
      return { id: run.id, ok: !!r.ok, lines: r.ok ? r.lines : null, throws: r.ok ? r.throws : 0, error: r.ok ? null : r.error, sha: r.ok ? sha(r.lines) : null };
    }),
  };
}
const sha = (lines) => crypto.createHash('sha256').update(lines.join('\n') + '\n').digest('hex');
/** The digest a text is named by in CHANGES_NOTHING_FOR: the first sixteen hex digits of its SHA-256. */
export const textDigest = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);

/** The first line where two tapes part: { at, mark, a, b, context } or null. */
export function firstDifference(a, b, show = 6) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) continue;
    let k = i;
    while (k > 0 && !String(a[k]).startsWith('# ')) k--;
    const from = Math.max(k, i - show);
    return { at: i, mark: a[k], a: a.slice(from, i + show + 1), b: b.slice(from, i + show + 1), from };
  }
  return null;
}
function showDifference(id, d, nameA, nameB) {
  console.log(`\n${id}: the tapes part at line ${d.at + 1}, in the step\n  ${d.mark}`);
  const w = Math.max(...d.a.map((l) => String(l ?? '(no line)').length).concat([20]));
  for (let i = 0; i < Math.max(d.a.length, d.b.length); i++) {
    const x = d.a[i] ?? '(no line)', y = d.b[i] ?? '(no line)';
    const at = d.from + i;
    console.log(`  ${String(at + 1).padStart(6)} ${x === y ? ' ' : '≠'} ${String(x).slice(0, 150).padEnd(Math.min(w, 150))}${x === y ? '' : `\n         ${nameB.slice(0, 1)} ${String(y).slice(0, 150)}`}`);
  }
  void nameA;
}

// ---------------------------------------------------------------------------------------------------- the command

function parseArgs(argv) {
  const a = { runs: 'all', jobs: 4, show: 6, limit: 180, only: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => { if (i + 1 >= argv.length) fail(`${k} needs a value`); return argv[++i]; };
    if (k === '--base') a.base = next();
    else if (k === '--head') a.head = next();
    else if (k === '--twice') a.twice = true;
    else if (k === '--record') a.record = next();
    else if (k === '--compare') a.compare = [next(), next()];
    else if (k === '--spoil') a.spoil = true;
    else if (k === '--list') a.list = true;
    else if (k === '--show-steps') a.showSteps = true;
    else if (k === '--runs') a.runs = next();
    else if (k === '--jobs') a.jobs = Math.max(1, Number(next()) | 0);
    else if (k === '--root') a.root = path.resolve(next());
    else if (k === '--full') a.full = true;
    else if (k === '--show') a.show = Math.max(0, Number(next()) | 0);
    else if (k === '--lines') a.lines = next();
    else if (k === '--only') a.only.push(next());
    else if (k === '--json') a.json = next();
    else if (k === '--limit') a.limit = Math.max(5, Number(next()) || 180);
    else if (k === '--retry') a.retry = next();
    else if (k === '--disc') a.disc = path.resolve(next());
    else if (k === '--reverse') a.reverse = true;
    else if (k === '--part') { const m = /^(\d+)\/(\d+)$/.exec(next()); if (!m || +m[1] < 1 || +m[1] > +m[2]) fail('--part i/n'); a.part = [+m[1], +m[2]]; }
    else if (k === '--seeds') { a.seeds = next().split(',').map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0); if (!a.seeds.length) fail('--seeds <n,n,...>'); }
    else if (k === '--steps') a.steps = Math.max(1, Number(next()) | 0);
    else if (k === '--help' || k === '-h') a.help = true;
    else fail(`an argument pane-tape does not know: ${k}`);
  }
  return a;
}
function fail(msg) { console.error('pane-tape: ' + msg); removeTaken(); process.exit(2); }

function writeRecord(dir, meta, rec) {
  fs.mkdirSync(dir, { recursive: true });
  for (const r of rec.runs) if (r.ok) fs.writeFileSync(path.join(dir, r.id + '.tape'), r.lines.join('\n') + '\n');
  const out = { format: PANE_TAPE_FORMAT, tool: toolDigest(), ...meta, seconds: rec.seconds, runs: Object.fromEntries(rec.runs.map((r) => [r.id, r.ok ? { lines: r.lines.length, throws: r.throws, sha256: r.sha } : { error: r.error }])) };
  fs.writeFileSync(path.join(dir, 'record.json'), JSON.stringify(out, null, 1) + '\n');
  return out;
}
const readRecord = (dir) => {
  const f = path.join(dir, 'record.json');
  if (!fs.existsSync(f)) fail(`no record in ${dir} (record.json)`);
  const rec = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const id of Object.keys(rec.runs)) { const t = path.join(dir, id + '.tape'); rec.runs[id].tape = fs.existsSync(t) ? fs.readFileSync(t, 'utf8').replace(/\n$/, '').split('\n') : null; }
  return rec;
};

/** Two sets of tapes, run for run. Exit code: 0 the same, 1 a difference, 2 a run could not be played. */
function compareTapes(A, B, { nameA, nameB, show }) {
  let differ = 0, bad = 0, same = 0;
  const ids = [...new Set([...A.map((r) => r.id), ...B.map((r) => r.id)])];
  for (const id of ids) {
    const x = A.find((r) => r.id === id), y = B.find((r) => r.id === id);
    if (!x || !y) { console.log(`${id}: in one record only`); differ++; continue; }
    if (!x.ok || !y.ok) { console.log(`${id}: could not be played on ${!x.ok ? nameA : nameB}: ${String((!x.ok ? x : y).error).split('\n').slice(0, 3).join(' | ')}`); bad++; continue; }
    const d = firstDifference(x.lines, y.lines, show);
    if (!d) { same++; continue; }
    differ++;
    showDifference(id, d, nameA, nameB);
  }
  const lines = A.reduce((n, r) => n + (r.lines ? r.lines.length : 0), 0);
  console.log(`\n${ids.length} runs (${lines} lines on ${nameA}): ${same} the same, ${differ} differ${bad ? `, ${bad} could not be played` : ''}`);
  return bad ? 2 : differ ? 1 : 0;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help || !(a.base || a.twice || a.record || a.compare || a.spoil || a.list || a.disc)) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    return 0;
  }
  let runs;
  try { runs = runsOf(a.runs); } catch (e) { fail(e.message); }
  // (a wider sweep: each run played again under other seeds, or longer)
  if (a.seeds) runs = runs.flatMap((r) => a.seeds.map((seed) => ({ ...r, id: `${r.id}@${seed}`, seed })));
  if (a.steps) runs = runs.map((r) => ({ ...r, steps: a.steps }));
  const limitMs = a.limit * 1000;

  if (a.list && a.spoil) return spoil(a, runs, limitMs);
  if (a.list) {
    for (const r of runs) {
      const s = paneScript(r);
      const ops = new Map();
      for (const st of s.steps) ops.set(st.op, (ops.get(st.op) || 0) + 1);
      console.log(`${r.id}: seed ${r.seed}, the ${r.pane} pane (${s.pane.W} x ${s.pane.H} at ${s.pane.dpr}${s.pane.noWebGL2 ? ', no WebGL2' : ''}), ${s.steps.length} steps: ${[...ops].map(([k, n]) => `${k} ${n}`).join(', ')}`);
      if (a.showSteps) s.steps.forEach((st, i) => console.log(`  ${String(i).padStart(4)} ${st.label || st.op}`));
    }
    return 0;
  }

  if (a.compare) {
    const A = readRecord(a.compare[0]), B = readRecord(a.compare[1]);
    if (A.tool !== B.tool) console.log(`note: the two records were made by different versions of the tool (${A.tool}, ${B.tool}): a difference may be the tool's`);
    if (A.node !== B.node) console.log(`note: the two records were made by different versions of Node (${A.node}, ${B.node}): a number of a Math function may differ in its last bit between them`);
    const asList = (R) => Object.entries(R.runs).map(([id, r]) => ({ id, ok: !!r.tape && !r.error, lines: r.tape, error: r.error }));
    return compareTapes(asList(A), asList(B), { nameA: a.compare[0], nameB: a.compare[1], show: a.show });
  }

  if (a.record) {
    let root = a.root || REPO, label = 'this tree';
    if (a.base) { const t = takeOut(a.base); root = t.dir; label = `${a.base} (${t.full.slice(0, 9)})`; }
    console.error(`recording ${label}: ${runs.length} runs, ${a.jobs} at once`);
    const rec = await recordTree(root, { runs, jobs: a.jobs, full: a.full, limitMs });
    const meta = { root: a.base ? `commit ${a.base}` : root, commit: a.base ? execFileSync('git', ['-C', REPO, 'rev-parse', '--short', a.base], { encoding: 'utf8' }).trim() : gitShort(root), tree: a.base ? 'clean' : treeState(root), node: process.version, full: !!a.full };
    const out = writeRecord(a.record, meta, rec);
    const bad = rec.runs.filter((r) => !r.ok);
    for (const r of bad) console.error(`${r.id} could not be played:\n  ${String(r.error).split('\n').slice(0, 6).join('\n  ')}`);
    const throws = rec.runs.reduce((n, r) => n + r.throws, 0);
    console.log(`${rec.runs.length - bad.length} runs recorded in ${a.record} (${rec.seconds.toFixed(1)} s): ${rec.runs.reduce((n, r) => n + (r.lines ? r.lines.length : 0), 0)} lines, ${throws} steps threw; tool ${out.tool}`);
    removeTaken();
    return bad.length ? 2 : 0;
  }

  if (a.twice) {
    const root = a.root || REPO;
    console.error(`recording ${root} twice: ${runs.length} runs, ${a.jobs} at once`);
    const one = await recordTree(root, { runs, jobs: a.jobs, limitMs, quiet: true });
    const two = await recordTree(root, { runs, jobs: a.jobs, limitMs, quiet: true });
    for (const r of one.runs) console.log(`  ${r.id}: ${r.ok ? `${r.lines.length} lines, sha256 ${r.sha.slice(0, 16)}` : 'could not be played'}`);
    const code = compareTapes(one.runs, two.runs, { nameA: 'the first recording', nameB: 'the second', show: a.show });
    const bytes = one.runs.every((r, i) => r.ok && two.runs[i].ok && r.sha === two.runs[i].sha);
    console.log(bytes ? 'the two recordings are one tape, byte for byte' : 'THE TWO RECORDINGS DIFFER');
    return code;
  }

  if (a.disc) {
    // this tree, and this tree with src/disc.js served from a file (a refactor tried by script, or a spoiled copy)
    const root = a.root || REPO;
    const text = fs.readFileSync(a.disc, 'utf8');
    console.error(`${root} with and without src/disc.js from ${a.disc}: ${runs.length} runs, ${a.jobs} at once`);
    const clocksBlock = clocksBlockOf(root);
    const before = await recordTree(root, { runs, jobs: a.jobs, limitMs, quiet: true });
    const res = await playAll(runs.map((run) => ({ root, run, clocksBlock, discText: text, limitMs })), { jobs: a.jobs });
    const after = runs.map((run, i) => ({ id: run.id, ok: !!res[i].ok, lines: res[i].ok ? res[i].lines : null, error: res[i].error, sha: res[i].ok ? sha(res[i].lines) : null }));
    return compareTapes(before.runs, after, { nameA: 'src/disc.js', nameB: a.disc, show: a.show });
  }

  if (a.base && !a.spoil) {
    const base = takeOut(a.base);
    const head = a.head ? takeOut(a.head) : null;
    const headRoot = head ? head.dir : (a.root || REPO);
    const headName = a.head ? `${a.head} (${head.full.slice(0, 9)})` : `this tree (${gitShort(headRoot) || '?'}, ${treeState(headRoot)})`;
    try {
      console.error(`the base: ${a.base} (${base.full.slice(0, 9)}); the head: ${headName}; ${runs.length} runs, ${a.jobs} at once`);
      const before = await recordTree(base.dir, { runs, jobs: a.jobs, limitMs });
      const after = await recordTree(headRoot, { runs, jobs: a.jobs, limitMs });
      return compareTapes(before.runs, after.runs, { nameA: a.base, nameB: headName, show: a.show });
    } finally { removeTaken(); }
  }

  if (a.spoil) return spoil(a, runs, limitMs);
  return 0;
}

// ---------------------------------------------------------------------------------------------------- --spoil

async function spoil(a, runsIn, limitMs) {
  let runs = runsIn;
  const root = a.root || REPO;
  const file = path.join(root, 'src', 'disc.js');
  const text = fs.readFileSync(file, 'utf8');
  let span;
  if (a.lines) {
    const m = /^(\d+)-(\d+)$/.exec(a.lines);
    if (!m) fail('--lines <a-b>');
    const L = text.split('\n'), from = L.slice(0, +m[1] - 1).join('\n').length + (+m[1] > 1 ? 1 : 0), to = L.slice(0, +m[2]).join('\n').length;
    span = { from, to, first: +m[1], last: +m[2] };
  } else span = drawSpanOf(text);
  const name = a.lines ? `disc.js:${span.first}-${span.last}` : 'D.draw';
  const all = spoilingsOfSpan(text, span, name);
  let chosen = a.only.length ? all.filter((s) => a.only.some((w) => s.id.includes(w))) : all;
  if (a.retry) {
    // (a former --json, or the verdicts it kept so far: <json>.partial, a list of rows)
    const was = JSON.parse(fs.readFileSync(a.retry, 'utf8'));
    const again = new Set(Array.isArray(was) ? was.filter((r) => r.verdict === 'lived').map((r) => r.id) : (was.livedIds || []).map((r) => r.id).concat((was.listedIds || []).map((r) => r.id)));
    chosen = chosen.filter((s) => again.has(s.id));
  }
  // (a run shared between two machines: one takes them in their order, the other from the last; --part i/n takes
  // every n-th from the i-th)
  if (a.part) chosen = chosen.filter((_, i) => i % a.part[1] === a.part[0] - 1);
  if (a.reverse) chosen = chosen.slice().reverse();
  if (a.list) {
    for (const x of chosen) console.log(`${x.id.padEnd(44)} ${String(x.line).padStart(4)}:${String(x.col).padEnd(4)} ${x.kind.padEnd(10)} ${text.split('\n')[x.line - 1].trim().slice(0, 100)}`);
    console.log(`${chosen.length} spoiling${chosen.length === 1 ? '' : 's'} of ${name} (src/disc.js:${span.first}-${span.last})${chosen.length !== all.length ? ` (of ${all.length})` : ''}`);
    return 0;
  }
  // (the quick runs first: most spoilings are seen there, at a tenth of the cost; only those that live go on)
  if (a.runs === 'all') runs = [...runsOf('quick'), ...runs];
  let listed = {};
  try { listed = fs.existsSync(TEST) ? changesNothingOf(fs.readFileSync(TEST, 'utf8')) : {}; } catch (e) { fail(`${path.relative(REPO, TEST)}: ${e.message}`); }
  // (the list is of one text of D.draw, named by its digest: CHANGES_NOTHING_FOR. Another text has other spoilings)
  const listFor = fs.existsSync(TEST) ? (/export const CHANGES_NOTHING_FOR = '([0-9a-f]+)'/.exec(fs.readFileSync(TEST, 'utf8')) || [])[1] : undefined;
  const drawDigest = textDigest(text.slice(span.from, span.to));
  if (!a.lines && Object.keys(listed).length && listFor !== drawDigest) {
    console.error(`  CHANGES_NOTHING is of another text of D.draw (${listFor || 'not named'}; this one is ${drawDigest}): it is not applied, and what lives is listed as lived`);
    listed = {};
  }
  const clocksBlock = clocksBlockOf(root);
  const t0 = Date.now();
  console.error(`pane-tape --spoil: ${chosen.length} spoilings of ${name} (src/disc.js:${span.first}-${span.last}) against ${runs.length} runs; the clean tapes first`);
  const clean = await recordTree(root, { runs, jobs: a.jobs, limitMs, quiet: true });
  const cleanBad = clean.runs.filter((r) => !r.ok || r.throws);
  if (cleanBad.length) {
    for (const r of cleanBad) console.error(`  ${r.id}: ${r.ok ? `${r.throws} steps threw on the unspoiled tree` : r.error}`);
    fail('the unspoiled tree does not play cleanly: nothing can be told by its spoilings');
  }
  const cleanMs = Math.max(...clean.runs.map(() => 0), (Date.now() - t0));
  console.error(`  clean: ${clean.runs.map((r) => `${r.id} ${r.lines.length}`).join(', ')} lines (${(cleanMs / 1000).toFixed(1)} s)`);
  // a spoiling is played run by run, each against the clean tape, and stops at the first line that differs
  let next = 0, doneN = 0;
  const lastTick = { t: 0 };
  const one = async (s) => {
    const discText = spoiled(text, s);
    for (const run of runs) {
      const r = await playRun({ root, run, clocksBlock, discText, against: clean.runs.find((x) => x.id === run.id).lines, limitMs });
      if (r.seen) {
        const lines = clean.runs.find((x) => x.id === run.id).lines;
        let k = r.seen.at;
        while (k > 0 && !lines[Math.min(k, lines.length - 1)].startsWith('# ')) k--;
        return { verdict: String(r.seen.line).startsWith('throw') ? 'seen (throws)' : 'seen', run: run.id, at: r.seen.at + 1, step: lines[Math.min(k, lines.length - 1)], got: r.seen.line, want: r.seen.want };
      }
      if (!r.ok) return r.hung ? { verdict: 'hung', run: run.id } : r.syntax || /SyntaxError/.test(r.error || '') ? { verdict: 'not valid', error: String(r.error).split('\n')[0] } : { verdict: 'seen (fails)', run: run.id, error: String(r.error).split('\n')[0] };
    }
    return { verdict: 'lived' };
  };
  const results = new Array(chosen.length);
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= chosen.length) return;
      results[i] = { ...(await one(chosen[i])) };
      doneN++;
      // (what is known so far, kept on disk: a run cut off leaves its verdicts)
      if (a.json && doneN % 25 === 0) fs.writeFileSync(a.json + '.partial', JSON.stringify(chosen.map((x, k) => (results[k] ? { id: x.id, line: x.line, col: x.col, was: x.was, into: x.text, ...results[k] } : null)).filter(Boolean), null, 0) + '\n');
      const now = Date.now();
      if (now - lastTick.t > 15000 || doneN === chosen.length) { lastTick.t = now; process.stderr.write(`  ${doneN}/${chosen.length} (${((now - t0) / 1000).toFixed(0)} s)\n`); }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(a.jobs, chosen.length)) }, worker));

  const rows = chosen.map((s, i) => ({ id: s.id, kind: s.kind, line: s.line, col: s.col, was: s.was, into: s.text, ...results[i] }));
  const lived = rows.filter((r) => r.verdict === 'lived');
  const unlisted = lived.filter((r) => !(r.id in listed)), named = lived.filter((r) => r.id in listed);
  const wrong = rows.filter((r) => r.id in listed && r.verdict !== 'lived');
  const ids = new Set(all.map((s) => s.id));
  const stale = a.only.length || a.lines ? [] : Object.keys(listed).filter((id) => !ids.has(id));
  const notValid = rows.filter((r) => r.verdict === 'not valid'), hung = rows.filter((r) => r.verdict === 'hung');
  const seen = rows.filter((r) => r.verdict.startsWith('seen'));
  const lineText = (r) => text.split('\n')[r.line - 1].trim().slice(0, 120);
  const by = (key) => { const t = new Map(); for (const r of rows) { if (r.verdict === 'not valid') continue; const k = r[key]; const e = t.get(k) || { all: 0, seen: 0, lived: 0, listed: 0, hung: 0 }; e.all++; if (r.verdict.startsWith('seen')) e.seen++; else if (r.verdict === 'hung') e.hung++; else if (r.id in listed) e.listed++; else e.lived++; t.set(k, e); } return t; };
  const out = {
    span: `src/disc.js:${span.first}-${span.last}`, name, runs: runs.map((r) => r.id), spoilings: chosen.length, of: all.length,
    seen: seen.length, lived: unlisted.length, listed: named.length, hung: hung.length, notValid: notValid.length,
    seconds: +((Date.now() - t0) / 1000).toFixed(1), tool: toolDigest(),
    byKind: Object.fromEntries(by('kind')),
    livedIds: unlisted.map((r) => ({ id: r.id, line: r.line, col: r.col, was: r.was, into: r.into, text: lineText(r) })),
    listedIds: named.map((r) => ({ id: r.id, why: listed[r.id] })),
    listedButSeen: wrong.map((r) => r.id), stale,
    notValidIds: notValid.map((r) => ({ id: r.id, line: r.line, error: r.error })),
    hungIds: hung.map((r) => r.id),
    rows: rows.map((r) => ({ id: r.id, verdict: r.verdict, run: r.run, at: r.at, step: r.step })),
  };
  if (a.json) fs.writeFileSync(a.json, JSON.stringify(out, null, 1) + '\n');
  console.log(`pane-tape --spoil: ${name} (src/disc.js:${span.first}-${span.last}), ${chosen.length} spoilings${a.only.length ? ` of ${all.length}` : ''}, ${runs.length} runs, ${a.jobs} at once, ${out.seconds} s`);
  console.log(`  ${'kind'.padEnd(12)}${'made'.padStart(6)}${'seen'.padStart(7)}${'listed'.padStart(8)}${'lived'.padStart(7)}${'hung'.padStart(6)}`);
  for (const [k, e] of by('kind')) console.log(`  ${k.padEnd(12)}${String(e.all).padStart(6)}${String(e.seen).padStart(7)}${String(e.listed).padStart(8)}${String(e.lived).padStart(7)}${String(e.hung).padStart(6)}`);
  console.log(`  in all: ${seen.length} seen (${rows.filter((r) => r.verdict === 'seen (throws)').length} by a throw), ${named.length} listed, ${unlisted.length} lived, ${hung.length} hung, ${notValid.length} not valid (not tried)`);
  if (unlisted.length) {
    console.log(`\n  LIVED (${unlisted.length}): the tape is the same on these spoiled copies. A cell is missing, or the spoiling changes nothing and belongs in CHANGES_NOTHING (test/pane-tape.test.js) with its reason:`);
    for (const r of unlisted) console.log(`    '${r.id}'  ${r.line}:${r.col}  ${lineText(r)}`);
  }
  if (wrong.length) { console.log(`\n  LISTED AS CHANGING NOTHING, AND SEEN: take them out of CHANGES_NOTHING (${wrong.length}):`); for (const r of wrong) console.log(`    '${r.id}'`); }
  if (stale.length) { console.log(`\n  CHANGES_NOTHING NAMES SPOILINGS NOT MADE HERE (${stale.length}):`); for (const id of stale) console.log(`    '${id}'`); }
  if (hung.length) console.log(`\n  hung (counted as seen: a run that does not end is no tape): ${hung.map((r) => `'${r.id}'`).join(', ')}`);
  const bad = unlisted.length > 0 || wrong.length > 0 || stale.length > 0;
  console.log(`\n${bad ? 'pane-tape --spoil: NOT EVERY SPOILING IS SEEN' : 'pane-tape --spoil: every spoiling that parses is seen, or listed with its reason'}${notValid.length ? `; ${notValid.length} did not parse and were NOT TRIED` : ''}`);
  return bad ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { removeTaken(); process.exitCode = code; }, (err) => { console.error('pane-tape: ' + ((err && err.stack) || err)); removeTaken(); process.exitCode = 2; });
}
