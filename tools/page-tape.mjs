#!/usr/bin/env node
// page-tape.mjs — the page's tape: src/page-loop.js of a tree, driven by that tree's src/loop.js, played in Node on
// recording stand-ins over a script of runs, every read and write of page state, question to a part, clock read, draw
// with its arguments and timer written down in order. Two trees that write the same tape ran their loop alike, as far
// as the stand-ins can tell. What is real, what stands in, what a line is and what a tape is not: the head of
// tools/lib/page-tape.mjs. The spec: docs/reports/refactor/design/spec-state.md, lane T1 (the state lanes F, G,
// read-loop, B and S are held to it).
//
//   node tools/page-tape.mjs --against <commit>            tapes that commit's tree and this one, run for run; exit 0: one tape
//   node tools/page-tape.mjs --against <rev> --head <rev>  two commits, neither of them this tree
//   node tools/page-tape.mjs --twice                       tapes this tree (or --root, or --head) twice: one tape, byte for byte
//   node tools/page-tape.mjs --record <dir>                the tapes of this tree (or --root, or --head) into <dir>
//   node tools/page-tape.mjs --compare <dirA> <dirB>       two records, run for run
//   node tools/page-tape.mjs --list                        the runs, and what each plays
//   node tools/page-tape.mjs --coverage                    what of the loop's files (tools/lib/page-tape.mjs, COVERED_FILES)
//                                                          no run ran (V8's count of blocks, over every run): what an exit
//                                                          0 cannot prove; and what one run alone ran: proven in that one
//                                                          world only
//
//   --runs a,b       only these runs (ids of --list; default all)
//   --root <dir>     tape another tree's src/ than this one's (a folder holding src/ and package.json)
//   --jobs n         runs taped at once, one to a worker thread (default 4; the modules keep state, so never two runs
//                    in one thread)
//   --show n         lines of context before a difference (default 12)
//   --keep <dir>     (--against, --twice) the two records kept there, as --record writes them
//   --quiet          the verdicts only
//
// Exit: 0 one tape (or done); 1 the tapes differ; 2 it could not run (a tree could not be had, a worker died, an
// argument it does not know). A loop that throws is a tape too: it ends with a line `✗ threw …` and is compared as
// any other. In every mode a run's verdict is followed by what its tapes say of themselves: the names page.js's scope
// had no field for (read as undefined), and how many lines are ✗; two tapes that stop alike at an error are one tape.
// Where two lines part past the 400 characters shown of each, the two are shown again around where they part.
//
// A lane's proof, in one line: with its change committed or in the working tree, `node tools/page-tape.mjs --against
// <the commit it branched from>`: exit 0 is the same tape in every run; exit 1 names the first line that differs, in
// each run, with where in src/ each side wrote it (spec-state, section 3: "When a proof fails, stop and report the
// first difference. Never adjust a proof"). A spoiled copy of the change must give exit 1. Read it beside --coverage:
// a line of the loop that no run reaches is proven by an exit 0 of nothing.
//
// Under --against and --head only src/ (and package.json) is the other tree's, taken by `git archive` into a scratch
// folder of its own that is removed at the end: never a checkout. The stand-ins, the runs and this command are always
// this tree's.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { RUNS, PAGE_TAPE_FORMAT, COVERED_FILES, takeTree, recordTree, firstDifference, countKinds, notRun, ranInOne } from './lib/page-tape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const takenOut = new Set();

function fail(msg) {
  console.error('page-tape: ' + msg);
  for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } }
  process.exit(2);
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  });
}

function parseArgs(argv) {
  const a = { jobs: 4, show: 12, root: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => { if (i + 1 >= argv.length) fail(`${k} needs a value`); return argv[++i]; };
    if (k === '--against') a.against = next();
    else if (k === '--head') a.head = next();
    else if (k === '--twice') a.twice = true;
    else if (k === '--record') a.record = next();
    else if (k === '--compare') a.compare = [next(), next()];
    else if (k === '--list') a.list = true;
    else if (k === '--coverage') a.coverage = true;
    else if (k === '--runs') a.runs = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (k === '--root') a.root = path.resolve(next());
    else if (k === '--jobs') a.jobs = Math.max(1, Number(next()) | 0);
    else if (k === '--show') a.show = Math.max(0, Number(next()) | 0);
    else if (k === '--keep') a.keep = path.resolve(next());
    else if (k === '--quiet') a.quiet = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else fail(`an argument it does not know: ${k}`);
  }
  return a;
}

/** The digest of the tool's own files: a record names the tool that made it. */
export function toolDigest() {
  const h = crypto.createHash('sha256');
  for (const f of ['tools/page-tape.mjs', 'tools/lib/page-tape.mjs']) h.update(f + '\0' + fs.readFileSync(path.join(REPO, f)) + '\0');
  return h.digest('hex').slice(0, 16);
}

const sha = (lines) => crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);

/** A tree to tape: { dir, name }, taken out of git for a commit. */
function treeOf(rev, fallback) {
  if (!rev) return fallback;
  let t;
  try { t = takeTree(REPO, rev); } catch (e) { fail(`the tree of ${rev} could not be taken out: ${String(e.message).split('\n')[0]}`); }
  takenOut.add(t.dir);
  return { dir: t.dir, name: `${rev} (${t.full.slice(0, 9)})` };
}

async function tape(tree, runs, jobs, coverage = false) {
  const res = await recordTree(tree.dir, { runs, jobs, coverage });
  for (const r of res) if (r.error) fail(`${tree.name}: run ${r.id} could not be taped:\n${r.error}`);
  return res;
}

function writeRecord(dir, tree, res) {
  fs.mkdirSync(dir, { recursive: true });
  const runs = [];
  for (const r of res) {
    fs.writeFileSync(path.join(dir, `${r.id}.tape`), r.lines.join('\n') + '\n');
    fs.writeFileSync(path.join(dir, `${r.id}.where`), r.places.join('\n') + '\n');
    runs.push({ id: r.id, lines: r.lines.length, sha: sha(r.lines), frames: r.meta.frames, unknown: r.meta.unknown, kinds: countKinds(r.lines) });
  }
  fs.writeFileSync(path.join(dir, 'record.json'), JSON.stringify({ format: PAGE_TAPE_FORMAT, tool: toolDigest(), node: process.version, tree: tree.name, runs }, null, 1) + '\n');
}

function readRecord(dir) {
  const rec = JSON.parse(fs.readFileSync(path.join(dir, 'record.json'), 'utf8'));
  const res = rec.runs.map((r) => {
    const lines = fs.readFileSync(path.join(dir, `${r.id}.tape`), 'utf8').replace(/\n$/, '').split('\n');
    const wf = path.join(dir, `${r.id}.where`);
    const places = fs.existsSync(wf) ? fs.readFileSync(wf, 'utf8').replace(/\n$/, '').split('\n') : [];
    return { id: r.id, lines, places, meta: { frames: r.frames, unknown: r.unknown } };
  });
  return { rec, res };
}

/** What a run's tape says of itself that a verdict alone hides: names page.js's scope had no field for, and errors. */
function notesOf(name, r) {
  const out = [];
  const unknown = (r.meta && r.meta.unknown) || [];
  if (unknown.length) out.push(`${name}: names page.js's scope had no field for, read as undefined: ${unknown.join(', ')}`);
  const errs = r.lines.filter((l) => l.startsWith('✗ '));
  if (errs.length) out.push(`${name}: ${errs.length} line${errs.length > 1 ? 's' : ''} ✗ (an error left the loop, or loop.js reported one); the first: ${clip(errs[0])}`);
  return out;
}

/** Set two tapes of each run side by side; print the first difference of each; true when every run is one tape. */
function compare(nameA, resA, nameB, resB, show, quiet) {
  let same = true, total = 0;
  const byId = new Map(resB.map((r) => [r.id, r]));
  for (const a of resA) {
    const b = byId.get(a.id);
    if (!b) { console.log(`  ${a.id}: not taped in ${nameB}`); same = false; continue; }
    total += a.lines.length;
    const i = firstDifference(a.lines, b.lines);
    // (said in every mode: a tape that reads a name the stand-ins lack, or that stops at an error, is one tape with
    //  another that does the same, and only these lines say so)
    const notes = [...notesOf(nameA, a), ...notesOf(nameB, b)];
    if (i < 0) {
      if (!quiet) console.log(`  ${a.id}: one tape, ${a.lines.length} lines, ${a.meta.frames} frames (${sha(a.lines)})`);
      else if (notes.length) console.log(`  ${a.id}: one tape`);
      for (const n of notes) console.log(`    ${n}`);
      continue;
    }
    same = false;
    console.log(`  ${a.id}: DIFFER at line ${i + 1} of ${a.lines.length} and ${b.lines.length}`);
    // where in the run: the frame, the last event of the loop's or the browser's, and the script's motion before it
    let frame = '', event = '', motion = '';
    for (let j = i - 1; j >= 0 && !(frame && event && motion); j--) {
      const l = a.lines[j];
      if (!frame && l.startsWith('── frame ')) frame = l.replace(/^── /, '');
      if (!event && l.startsWith('── ')) event = l;
      if (!motion && l.startsWith('══ ')) motion = l.replace(/^══ /, '');
    }
    console.log(`    in ${frame || 'no frame yet'}${event && !event.startsWith('── frame ') ? `; after ${event}` : ''}`);
    if (motion) console.log(`    during ${clip(motion)}`);
    for (let j = Math.max(0, i - show); j < i; j++) console.log(`      ${j + 1}  ${clip(a.lines[j])}`);
    const la = a.lines[i], lb = b.lines[i];
    console.log(`    ${nameA}:`);
    console.log(`    - ${i + 1}  ${clip(la ?? '(the tape ends)')}${a.places[i] ? `    «${a.places[i]}»` : ''}`);
    console.log(`    ${nameB}:`);
    console.log(`    + ${i + 1}  ${clip(lb ?? '(the tape ends)')}${b.places[i] ? `    «${b.places[i]}»` : ''}`);
    // (a long line, a draw's arguments, may differ past what is shown of it: then the two around the first character
    //  that differs)
    if (la !== undefined && lb !== undefined) {
      let c = 0;
      while (c < la.length && c < lb.length && la[c] === lb[c]) c++;
      if (c >= CLIP - 20) {
        const from = Math.max(0, c - WINDOW);
        console.log(`    the two part at character ${c + 1}; around it:`);
        console.log(`    - …${la.slice(from, c + WINDOW)}${c + WINDOW < la.length ? '…' : ''}`);
        console.log(`    + …${lb.slice(from, c + WINDOW)}${c + WINDOW < lb.length ? '…' : ''}`);
      }
    }
    for (const n of notes) console.log(`    ${n}`);
  }
  for (const b of resB) if (!resA.some((a) => a.id === b.id)) { console.log(`  ${b.id}: not taped in ${nameA}`); same = false; }
  console.log(same ? `one tape: ${resA.length} runs, ${total} lines` : 'the tapes DIFFER');
  return same;
}
const CLIP = 400, WINDOW = 150;
const clip = (s) => (s.length > CLIP ? s.slice(0, CLIP) + ` … (${s.length} characters)` : s);

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help) {
    const head = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
    console.log(head.slice(0, head.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  const runs = a.runs || RUNS.map((r) => r.id);
  for (const id of runs) if (!RUNS.some((r) => r.id === id)) fail(`no run ${id} (--list names them)`);
  if (a.list) {
    for (const r of RUNS) console.log(`${r.id.padEnd(10)} ${r.says}`);
    return 0;
  }
  const here = { dir: a.root || REPO, name: a.root ? a.root : 'this tree' };
  try {
    if (a.compare) {
      const A = readRecord(path.resolve(a.compare[0])), B = readRecord(path.resolve(a.compare[1]));
      if (A.rec.format !== B.rec.format) fail(`two formats of tape (${A.rec.format}, ${B.rec.format}): record both with one tool`);
      if (A.rec.tool !== B.rec.tool) console.log(`(two versions of the tool made these: ${A.rec.tool}, ${B.rec.tool}; a difference may be the tool's)`);
      if (A.rec.node !== B.rec.node) console.log(`(two versions of Node made these: ${A.rec.node}, ${B.rec.node}; a difference in a number may be Node's)`);
      return compare(A.rec.tree, A.res, B.rec.tree, B.res, a.show, a.quiet) ? 0 : 1;
    }
    if (a.coverage && !a.record) {
      const tree = treeOf(a.head, here);
      const res = await tape(tree, runs, a.jobs, true);
      let code = 0;
      for (const f of COVERED_FILES.filter((x) => fs.existsSync(path.join(tree.dir, 'src', x)))) {
        const per = res.map((r) => (r.covered && r.covered[f]) || []);
        const text = fs.readFileSync(path.join(tree.dir, 'src', f), 'utf8').split('\n');
        const n = per[0].length;
        let codeLines = 0, ran = 0;
        for (let i = 0; i < n; i++) { const st = per.map((x) => x[i]); if (st.includes(1)) { ran++; codeLines++; } else if (st.includes(0)) codeLines++; }
        const gaps = notRun(per);
        console.log(`src/${f}: ${ran} of ${codeLines} lines of code ran in some run (${(100 * ran / Math.max(1, codeLines)).toFixed(1)} %); ${gaps.length} stretches ran in none:`);
        for (const g of gaps) console.log(`  ${g.from === g.to ? g.from : `${g.from}-${g.to}`}`.padEnd(14) + clip(text[g.from - 1].trim()).slice(0, 110));
        // (and the lines one run alone reaches: a fault there is seen in that one world, and in no other)
        const ones = ranInOne(per);
        let oneLines = 0;
        for (const g of ones) for (let i = g.from; i <= g.to; i++) if (per[g.run][i - 1] === 1) oneLines++;
        console.log(`src/${f}: ${oneLines} lines of code ran in one run only, in ${ones.length} stretches${ones.length ? ':' : ''}`);
        for (const g of ones) console.log(`  ${g.from === g.to ? g.from : `${g.from}-${g.to}`}`.padEnd(14) + `${res[g.run].id.padEnd(13)}` + clip(text[g.from - 1].trim()).slice(0, 96));
        code += gaps.length;
      }
      return 0;
    }
    if (a.record) {
      const tree = treeOf(a.head, here);
      const res = await tape(tree, runs, a.jobs);
      writeRecord(path.resolve(a.record), tree, res);
      for (const r of res) console.log(`  ${r.id}: ${r.lines.length} lines, ${r.meta.frames} frames (${sha(r.lines)})${r.meta.unknown.length ? `; names page.js's scope gave nothing for: ${r.meta.unknown.join(', ')}` : ''}`);
      return 0;
    }
    if (a.twice) {
      const tree = treeOf(a.head, here);
      const first = await tape(tree, runs, a.jobs), second = await tape(tree, runs, a.jobs);
      if (a.keep) { writeRecord(path.join(a.keep, 'first'), tree, first); writeRecord(path.join(a.keep, 'second'), tree, second); }
      console.log(`${tree.name}, taped twice:`);
      return compare('the first', first, 'the second', second, a.show, a.quiet) ? 0 : 1;
    }
    if (a.against) {
      const base = treeOf(a.against, null), head = treeOf(a.head, here);
      const [ra, rb] = await Promise.all([tape(base, runs, Math.max(1, a.jobs >> 1)), tape(head, runs, Math.max(1, a.jobs - (a.jobs >> 1)))]);
      if (a.keep) { writeRecord(path.join(a.keep, 'base'), base, ra); writeRecord(path.join(a.keep, 'head'), head, rb); }
      console.log(`${base.name} against ${head.name}:`);
      return compare(base.name, ra, head.name, rb, a.show, a.quiet) ? 0 : 1;
    }
    console.log('page-tape: say what to do (--against <commit>, --twice, --record <dir>, --compare <a> <b>, --list; --help)');
    return 2;
  } finally {
    for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => { console.error(e && e.stack || e); for (const dir of takenOut) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* as it is */ } } process.exit(2); });
}
