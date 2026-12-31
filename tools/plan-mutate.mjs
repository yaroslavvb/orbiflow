#!/usr/bin/env node
// plan-mutate.mjs — a plan module spoiled one sign at a time, and its test run on each spoiled copy: a test that
// passes on a spoiled plan proves nothing about that sign.
//
// Why (docs/reports/skips-ghosts-refactors, request r7; step 6 of the page at the head of tools/lib/plan-proof.mjs): a
// lane moves decision lines into src/plan-<lane>.js and proves, over a grid of devices by the lever's edges, that the
// plan function gives what the old lines gave. The grid is only as good as its edges: a number that no edge stands
// beside can be changed and nothing notices. So each literal, each comparison, each `&&` and `||`, each `!`, each
// Math.min and Math.max and each branch of the plan file is spoiled in turn, in a scratch copy of the tree under the
// system's temporary folder (removed afterwards), and the lane's test must fail on every one.
//
//   node tools/plan-mutate.mjs src/plan-<lane>.js                 the test is test/plan-<lane>.test.js
//   node tools/plan-mutate.mjs <plan file> --test <test file>     another test (for a plan file under …/src/ the
//                                                                 default is …/test/<its name>.test.js)
//   --list            the spoilings, by their ids, and nothing is run
//   --only <words>    the spoilings whose id holds these words (it may be given again)
//   --jobs <n>        scratch copies at once (default 4)
//   --whole           no first pass: every spoiling is run through the whole test (see below)
//   --json            the result as JSON
//
// A spoiling the test passes on is a hole in the lever's edges, or it changes nothing. The second kind the test
// lists, by the spoiling's id and with a reason a reader can check:
//   export const CHANGES_NOTHING = { 'movingLeastNext: 0.67 -> 0.66 #1': 'the ramp never goes under 0.67, so a floor below it is never the larger' };
// The list is read from the test file's text. Exit 1: a spoiling lived that the list does not name; or the list
// names an id this tool does not make, or one the test does fail on. Exit 2: it could not run, or the test fails
// before anything is spoiled.
//
// The kinds, and what each is changed into:
//   number       moved by one unit of its last written digit, up and down: 0.40 into 0.41 and 0.39, 8 into 9 and 7,
//                1.2e6 into 1.3e6 and 1.1e6. (So an edge that stands one such unit on either side of a number the
//                text compares with is what tells the spoiled copy from the true one.)
//   string       'uhp' into 'uhp~'
//   boolean      true into false and back
//   comparison   < into <= and >; <= into < and >=; > into >= and <; >= into > and <=; === into !==, and back
//   logic        && into ||; || into && and ??; ?? into ||
//   not          a `!` dropped
//   min-max      Math.min into Math.max, and back
//   branch       an `if (c)` into `if (!(c))`; the two branches of `c ? a : b` changed over
// How literals and operators are found with no parser (not inside a comment, a string, a template or a regular
// expression), where that can be wrong, and what is not reached: the head of tools/lib/plan-proof.mjs, "HOW THE
// TEXT IS READ". A spoiled copy that does not parse is not a failed test: it is counted apart ("not valid"), is this
// tool's fault, and leaves the exit as it is; the last line says how many were not tried that way (a number moved below
// zero as a key of a table, `{ 0: 1 }` into `{ (-1): 1 }`, is one). Left alone: LEVERS, BASE, and the lines that
// import or export from another module.
//
// How it is run, and why that is the same as running the whole test on each: a first pass runs the test with
// PLAN_PROOF_ONLY=<the lever the spoiling stands in> and PLAN_PROOF_QUICK=20000, which proves that lever alone on the
// first 20,000 cells of its draw. Those are cells of the whole proof, so a spoiling that fails there fails the whole
// test. A spoiling that passes there is run again through the whole test with nothing set, and only one that passes
// that too has lived. A run that does not end in ten minutes has failed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spoilingsOf, spoiled, changesNothingOf } from './lib/plan-proof.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const QUICK = 20000, RUN_MS = 600000;
const opt = { plan: '', test: '', list: false, only: [], jobs: 4, whole: false, json: false };
const usage = () => { const l = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n'); return l.slice(1, l.findIndex((s, i) => i && !s.startsWith('//'))).map((s) => s.replace(/^\/\/ ?/, '')).join('\n'); };
const stop = (code, words) => { if (words) (code ? console.error : console.log)(words); process.exit(code); };
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (argv[i + 1] === undefined) stop(2, `${a} needs a value (node tools/plan-mutate.mjs --help)`); return argv[++i]; };
    if (a === '--test') opt.test = next();
    else if (a === '--list') opt.list = true;
    else if (a === '--only') opt.only.push(next());
    else if (a === '--jobs' || a === '-j') opt.jobs = Math.max(1, Math.floor(Number(next())) || 1);
    else if (a === '--whole') opt.whole = true;
    else if (a === '--json') opt.json = true;
    else if (a === '-h' || a === '--help') stop(0, usage());
    else if (a.startsWith('--')) stop(2, `unknown argument ${a} (node tools/plan-mutate.mjs --help)`);
    else if (!opt.plan) opt.plan = a;
    else stop(2, `one plan file at a time: ${opt.plan} and ${a}`);
  }
  if (!opt.plan) stop(2, usage());
}

const inTree = (file) => { const r = path.relative(root, path.resolve(file)); if (!r || r.startsWith('..') || path.isAbsolute(r)) stop(2, `${file} is not a file of this tree (${root})`); return r.split(path.sep).join('/'); };
const planRel = inTree(opt.plan);
if (!fs.existsSync(path.join(root, planRel))) stop(2, `no such file: ${planRel}`);
const testRel = opt.test ? inTree(opt.test) : planRel.replace(/(^|\/)src\/([^/]+)\.js$/, '$1test/$2.test.js');
if (testRel === planRel || !fs.existsSync(path.join(root, testRel))) stop(2, `no test for ${planRel}${testRel === planRel ? '' : ` at ${testRel}`}: --test <test file>`);

const planText = fs.readFileSync(path.join(root, planRel), 'utf8');
const all = spoilingsOf(planText), chosen = opt.only.length ? all.filter((s) => opt.only.some((w) => s.id.includes(w))) : all;
const KINDS = ['number', 'string', 'boolean', 'comparison', 'logic', 'not', 'min-max', 'branch'];
const lineOf = (s) => planText.split('\n')[s.line - 1].trim().slice(0, 110);

if (opt.list) {
  if (opt.json) stop(0, JSON.stringify(chosen.map(({ id, kind, fn, line, col, was, text }) => ({ id, kind, in: fn, line, col, was, into: text })), null, 1));
  for (const s of chosen) console.log(`${s.id.padEnd(58)} ${String(s.line).padStart(4)}:${String(s.col).padEnd(4)} ${s.kind}`);
  stop(0, `${chosen.length} spoiling${chosen.length === 1 ? '' : 's'} of ${planRel}${opt.only.length ? ` (of ${all.length})` : ''}: ${KINDS.map((k) => `${k} ${chosen.filter((s) => s.kind === k).length}`).join(', ')}`);
}

let listed;
try { listed = changesNothingOf(fs.readFileSync(path.join(root, testRel), 'utf8')); } catch (e) { stop(2, `${testRel}: ${e.message}`); }
// (the levers by their names: the plan's own table, read where the tree stands)
const levers = new Set(Object.keys((await import(pathToFileURL(path.join(root, planRel)).href)).LEVERS || {}));

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'plan-mutate-'));
const away = () => fs.rmSync(tmp, { recursive: true, force: true });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { away(); process.exit(2); });

/** A scratch copy of the tree: what a test reads, and nothing that is built or fetched. */
function scratch(n) {
  const dir = path.join(tmp, `tree-${n}`);
  // (collector: the page's meters read a file of it, src/vsync.js, and a test that runs an engine reads those)
  for (const part of ['package.json', 'src', 'test', 'tools', 'collector'].filter((p) => fs.existsSync(path.join(root, p)))) {
    fs.cpSync(path.join(root, part), path.join(dir, part), { recursive: true, filter: (from) => !/(^|\/)(node_modules|tmp)(\/|$)/.test(path.relative(root, from)) });
  }
  if (fs.existsSync(path.join(root, 'node_modules'))) fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
  return dir;
}

/** The test run in a scratch copy: { ok, out, hung }. */
function runTest(dir, more = {}) {
  const env = { ...process.env, PLAN_PROOF_NO_GIT: '1', ...more };
  for (const k of ['NODE_TEST_CONTEXT', 'PLAN_PROOF_ONLY', 'PLAN_PROOF_QUICK', 'PLAN_PROOF_SEED']) if (!(k in more)) delete env[k];
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--test', testRel], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', hung = false;
    const timer = setTimeout(() => { hung = true; child.kill('SIGKILL'); }, RUN_MS);
    child.stdout.on('data', (d) => { if (out.length < 1 << 20) out += d; });
    child.stderr.on('data', (d) => { if (out.length < 1 << 20) out += d; });
    child.on('close', (code) => { clearTimeout(timer); done({ ok: code === 0 && !hung, out, hung }); });
  });
}

async function main() {
  const t0 = Date.now(), jobs = Math.max(1, Math.min(opt.jobs, chosen.length || 1));
  const dirs = [scratch(0)];
  // the test as it stands: whole, and as the first pass runs it
  const clean = await runTest(dirs[0]);
  if (!clean.ok) { console.error(`${testRel} fails before anything is spoiled:\n${clean.out.split('\n').filter((l) => /^✖|Error|not ok/.test(l)).slice(0, 12).join('\n')}`); return 2; }
  const quickClean = opt.whole ? clean : await runTest(dirs[0], { PLAN_PROOF_QUICK: String(QUICK) });
  if (!quickClean.ok) { console.error(`${testRel} fails on a part of its grid (PLAN_PROOF_QUICK=${QUICK}) before anything is spoiled:\n${quickClean.out.split('\n').filter((l) => /^✖|Error|not ok/.test(l)).slice(0, 12).join('\n')}`); return 2; }
  const cleanSecs = ((Date.now() - t0) / 1000).toFixed(1);
  for (let j = 1; j < jobs; j++) dirs.push(scratch(j));

  let at = 0, done = 0;
  const tick = () => { if (!opt.json && process.stderr.isTTY) process.stderr.write(`\r${done} of ${chosen.length}`); };
  await Promise.all(dirs.map(async (dir) => {
    const file = path.join(dir, planRel);
    for (;;) {
      const s = chosen[at++];
      if (!s) return;
      fs.writeFileSync(file, spoiled(planText, s));
      let r = opt.whole ? await runTest(dir) : await runTest(dir, { PLAN_PROOF_QUICK: String(QUICK), ...(levers.has(s.fn) ? { PLAN_PROOF_ONLY: s.fn } : {}) });
      s.pass = 'first';
      if (r.ok && !opt.whole) { r = await runTest(dir); s.pass = 'whole'; }
      s.result = r.ok ? 'lived' : (/SyntaxError/.test(r.out) ? 'not valid' : 'failed');
      if (r.hung) s.hung = true;
      fs.writeFileSync(file, planText);
      done++;
      tick();
    }
  }));
  if (!opt.json && process.stderr.isTTY) process.stderr.write('\r');

  // the verdict
  const ids = new Set(all.map((s) => s.id));
  const lived = chosen.filter((s) => s.result === 'lived'), unlisted = lived.filter((s) => !(s.id in listed)), named = lived.filter((s) => s.id in listed);
  const notValid = chosen.filter((s) => s.result === 'not valid');
  const stale = Object.keys(listed).filter((id) => !ids.has(id));
  const wrong = chosen.filter((s) => s.result === 'failed' && s.id in listed);
  const bad = unlisted.length > 0 || stale.length > 0 || wrong.length > 0;
  const rows = KINDS.map((kind) => {
    const of = chosen.filter((s) => s.kind === kind);
    return { kind, made: of.length, failed: of.filter((s) => s.result === 'failed').length, listed: of.filter((s) => s.result === 'lived' && s.id in listed).length, lived: of.filter((s) => s.result === 'lived' && !(s.id in listed)).length, notValid: of.filter((s) => s.result === 'not valid').length };
  });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  if (opt.json) {
    console.log(JSON.stringify({
      plan: planRel, test: testRel, spoilings: chosen.length, of: all.length, rows,
      lived: unlisted.map((s) => ({ id: s.id, line: s.line, col: s.col, text: lineOf(s) })),
      listed: named.map((s) => ({ id: s.id, why: listed[s.id] })), stale, listedButFailed: wrong.map((s) => s.id),
      notValid: notValid.map((s) => ({ id: s.id, line: s.line, col: s.col })), seconds: +((Date.now() - t0) / 1000).toFixed(1), ok: !bad,
    }, null, 1));
    return bad ? 1 : 0;
  }
  const pad = (v, n) => String(v).padStart(n);
  console.log(`plan-mutate: ${planRel} against ${testRel}`);
  console.log(`  ${chosen.length} spoiling${chosen.length === 1 ? '' : 's'}${opt.only.length ? ` of ${all.length}` : ''} in ${new Set(chosen.map((s) => s.fn)).size} function${new Set(chosen.map((s) => s.fn)).size === 1 ? '' : 's'}; unspoiled the test passes (${cleanSecs} s); ${jobs} scratch cop${jobs === 1 ? 'y' : 'ies'}; ${((Date.now() - t0) / 1000).toFixed(1)} s in all`);
  console.log(`\n  ${'kind'.padEnd(12)}${pad('made', 6)}${pad('failed', 8)}${pad('listed', 8)}${pad('lived', 7)}${pad('not valid', 11)}`);
  for (const r of rows) if (r.made) console.log(`  ${r.kind.padEnd(12)}${pad(r.made, 6)}${pad(r.failed, 8)}${pad(r.listed, 8)}${pad(r.lived, 7)}${pad(r.notValid, 11)}`);
  console.log(`  ${'in all'.padEnd(12)}${pad(sum('made'), 6)}${pad(sum('failed'), 8)}${pad(sum('listed'), 8)}${pad(sum('lived'), 7)}${pad(sum('notValid'), 11)}`);
  console.log('  (failed: the test fails on the spoiled copy, as it must. listed: it passes, and CHANGES_NOTHING names the spoiling with a reason. lived: it passes, and nothing says why.)');
  if (unlisted.length) {
    console.log(`\n  LIVED: the test passes on ${unlisted.length} spoiled cop${unlisted.length === 1 ? 'y' : 'ies'}. An edge is missing, or the spoiling changes nothing and belongs in CHANGES_NOTHING with its reason:`);
    for (const s of unlisted) console.log(`    '${s.id}'\n        ${planRel}:${s.line}:${s.col}  ${lineOf(s)}`);
  }
  if (named.length) { console.log(`\n  listed as changing nothing, and the test does pass on them (${named.length}):`); for (const s of named) console.log(`    '${s.id}': ${listed[s.id]}`); }
  if (wrong.length) { console.log(`\n  LISTED AS CHANGING NOTHING, AND THE TEST FAILS ON THEM: take them out of CHANGES_NOTHING (${wrong.length}):`); for (const s of wrong) console.log(`    '${s.id}'`); }
  if (stale.length) { console.log(`\n  CHANGES_NOTHING NAMES SPOILINGS THIS TOOL DOES NOT MAKE (${stale.length}): the plan's text has changed, or the id is misspelt:`); for (const id of stale) console.log(`    '${id}'`); }
  if (notValid.length) { console.log(`\n  not valid: ${notValid.length} spoiled cop${notValid.length === 1 ? 'y does' : 'ies do'} not parse. That is this tool's fault and no failed test; they were not tried:`); for (const s of notValid) console.log(`    '${s.id}'  ${planRel}:${s.line}:${s.col}`); }
  const hung = chosen.filter((s) => s.hung);
  if (hung.length) console.log(`\n  ${hung.length} did not end in ${RUN_MS / 60000} minutes and count as failed: ${hung.map((s) => `'${s.id}'`).join(', ')}`);
  // (a spoiling that does not parse was not tried: the verdict says how many, so that it is never read as "every one")
  const untried = notValid.length ? `; ${notValid.length} of ${chosen.length} did not parse and ${notValid.length === 1 ? 'was' : 'were'} NOT TRIED (this tool's reading, not the test: 'not valid' above)` : '';
  console.log(`\n${bad ? `plan-mutate: NOT PROVEN${untried}` : `plan-mutate: every spoiling ${notValid.length ? 'that parses ' : ''}fails the test, or is listed with its reason${untried}`}`);
  return bad ? 1 : 0;
}

let code = 2;
try { code = await main(); } catch (e) { console.error(String((e && e.stack) || e)); } finally { away(); }
process.exitCode = code;
