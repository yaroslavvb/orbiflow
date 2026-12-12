#!/usr/bin/env node
// main-check.mjs — main as it stands on the server, checked whole; each new failure is named with its commit.
//
// Why (QUEUE.md, item 2; docs/reports/why-you-find-problems-first, section 5): where this page came from, main went
// from 2 failing browser checks to 85 in four days and nobody was told which commit did it. The ratchet refuses a new
// failure in the tree of the one who runs it; this says the same of main, whoever pushed.
//
//   node tools/main-check.mjs                  origin's main: the units, then every section of the browser checks
//   node tools/main-check.mjs --if-moved       only if main has moved since the last whole result (for a clock to call)
//   node tools/main-check.mjs --load-max 8     not while the machine is busier than that
//   node tools/main-check.mjs --all            also the live pages' telemetry (tools/telemetry-hosts.mjs) and the stills
//                                              (tools/contact-sheet.mjs)
//   node tools/main-check.mjs --filter Clocks  these sections only, and no units: not kept as the last whole result
//   node tools/main-check.mjs --ref <commit>   another commit than main's head, pushed or not (a branch of your own, before
//                                              it goes to main): not kept as main's last whole result
//   node tools/main-check.mjs --since <commit> where the search for the commit that brought a failure starts (the last
//                                              whole result's commit, unless given; with neither, no commit is named)
//   --jobs <n> (4)   --out <dir> (~/.cache/orbiflow-main-check)
//
// It works in a clone of its own under --out, never in the tree it is called from. The browser checks open the built
// page, so each commit it judges is built first. It leaves <out>/latest.md and latest.json, and each part's log in
// <out>/<commit>/. Exit 0: nothing new fails. 1: something does. 2: it could not judge.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseRun } from './lib/ratchet.mjs';
import { commitsOf, firstBad, judgeRun, plural, resultText } from './lib/main-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = { ref: '', since: '', out: path.join(os.homedir(), '.cache', 'orbiflow-main-check'), jobs: '4', filter: [], ifMoved: false, all: false, loadMax: 0, repo: path.join(here, '..') };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--ref') opt.ref = argv[++i] || '';
  else if (a === '--since') opt.since = argv[++i] || '';
  else if (a === '--out') opt.out = path.resolve(argv[++i] || '');
  else if (a === '--jobs' || a === '-j') opt.jobs = argv[++i] || '4';
  else if (a === '--filter') opt.filter.push(argv[++i] || '');
  else if (a === '--if-moved') opt.ifMoved = true;
  else if (a === '--all') opt.all = true;
  else if (a === '--load-max') opt.loadMax = Number(argv[++i]) || 0;
  else if (a === '--repo') opt.repo = path.resolve(argv[++i] || '');   // (the repository the clone is made from: the tests give one of their own)
  else if (a === '-h' || a === '--help') { const l = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n'); console.log(l.slice(1, l.findIndex((s, i) => i && !s.startsWith('//'))).map((s) => s.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
  else { console.error(`unknown argument ${a} (node tools/main-check.mjs --help)`); process.exit(2); }
}

const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];   // (called from a hook, git's own variables would point the clone at the caller's tree)
const clone = path.join(opt.out, 'clone'), lock = path.join(opt.out, 'lock');
const git = (args, cwd = clone) => {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || r.error?.message || '').trim().split('\n')[0]}`);
  return r.stdout.trim();
};
const say = (s) => console.log(s);
const stop = (code, words) => { if (words) (code === 2 ? console.error : console.log)(words); process.exit(code); };

/** A command in the clone, its output kept in a file and returned. */
function run(args, log) {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(log);
    const child = spawn(process.execPath, args, { cwd: clone, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', (d) => { text += d; out.write(d); });
    child.stderr.on('data', (d) => out.write(d));
    child.on('error', (e) => { out.end(); resolve({ code: 127, text: String(e.message) }); });
    child.on('close', (code) => { out.end(); resolve({ code, text }); });
  });
}

// one at a time: two runs would share the clone and spoil each other's timing
fs.mkdirSync(opt.out, { recursive: true });
try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); } catch {
  const pid = Number(fs.readFileSync(lock, 'utf8')) || 0;
  let alive = false;
  try { process.kill(pid, 0); alive = pid > 0; } catch { /* gone */ }
  if (alive) stop(2, `another run (process ${pid}) is at work in ${opt.out}`);
  fs.writeFileSync(lock, String(process.pid));
}
process.on('exit', () => { try { if (fs.readFileSync(lock, 'utf8') === String(process.pid)) fs.unlinkSync(lock); } catch { /* none */ } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(2));

const LOG = '--format=%H%x1f%h%x1f%an%x1f%cI%x1f%s';
const latest = path.join(opt.out, 'latest.json');
const before = (() => { try { return JSON.parse(fs.readFileSync(latest, 'utf8')); } catch { return null; } })();

let commit;
try {
  if (!fs.existsSync(path.join(clone, '.git'))) {
    git(['clone', '-q', '--no-checkout', opt.repo, clone], opt.out);
    let url = '';
    try { url = git(['remote', 'get-url', 'origin'], opt.repo); } catch { /* a repository with no remote is its own origin */ }
    if (url) git(['remote', 'set-url', 'origin', url]);
  }
  git(['fetch', '-q', 'origin']);
  // (--ref names a commit of the caller's, pushed or not: a branch is judged before it goes to main. A name under
  // origin/ is the server's, which the clone has just asked)
  const ref = opt.ref || 'origin/main', of = (cwd) => git(['rev-parse', '--verify', `${ref}^{commit}`], cwd);
  let sha = '', no = null;
  for (const cwd of /^origin\//.test(ref) ? [clone, opt.repo] : [opt.repo, clone]) { try { sha = of(cwd); break; } catch (e) { no ||= e; } }
  if (!sha) throw no;
  try { git(['cat-file', '-e', `${sha}^{commit}`]); } catch { git(['fetch', '-q', opt.repo, sha]); }
  commit = commitsOf(git(['log', '-1', LOG, sha]))[0];
} catch (e) { stop(2, e.message); }

if (opt.ifMoved && before && before.commit && before.commit.sha === commit.sha) stop(0, `main has not moved since ${commit.short} (checked ${before.at})`);
if (opt.loadMax && os.loadavg()[0] > opt.loadMax) stop(0, `the machine is busy (load ${os.loadavg()[0].toFixed(1)}, over ${opt.loadMax}): main at ${commit.short} is not checked now`);

const dir = path.join(opt.out, commit.short);
fs.mkdirSync(dir, { recursive: true });
let clean = '', built = '';
/** The clone at a commit, as a checkout leaves it (the units read the stamped page, if any). */
function standAt(c) {
  if (clean === c.sha) return;
  git(['checkout', '-q', '--force', '--detach', c.sha]);
  git(['clean', '-qfd']);
  clean = c.sha; built = '';
}
/** And its page built from that commit's own sources: false when it does not build. */
async function buildAt(c, log) {
  if (built === c.sha) return true;
  standAt(c);
  clean = '';
  const b = await run(['tools/build.mjs', '--out', path.join(clone, 'docs', 'index.html'), '--skip-gen'], log);
  if (b.code !== 0) return false;
  built = c.sha;
  return true;
}

const at = new Date(), two = (x) => String(x).padStart(2, '0');
const result = {
  commit, at: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`,
  on: `${os.platform()} ${os.arch()}, ${opt.jobs} workers`, filter: opt.filter, parts: [], fresh: [], mended: [], judged: true,
};
const part = (name, words, good = true) => { result.parts.push({ name, words, good }); say(`${name}: ${words}`); };

/** The units of the clone as it stands (all, or one file's): { counts, fails }, or null when the run left no count. */
async function units(name, log, file = []) {
  const events = path.join(dir, `${name}.jsonl`);
  fs.rmSync(events, { force: true });
  await run(['--test', `--test-reporter=${path.join(here, 'lib', 'units-reporter.mjs')}`, `--test-reporter-destination=${events}`, '--test-reporter=spec', '--test-reporter-destination=stdout', ...file], log);
  return unitsOf(events);
}

say(`main at ${commit.short}: ${commit.subject}`);
if (!opt.filter.length) {
  standAt(commit);
  const u = await units('units', path.join(dir, 'units.log'));
  if (!u) { result.judged = false; part('the units', `the run did not finish (${path.join(dir, 'units.log')})`, false); } else {
    part('the units', `${u.counts.tests} tests, ${u.counts.fail} fail${u.counts.skipped ? `, ${u.counts.skipped} skipped` : ''}`, !u.counts.fail);
    for (const f of u.fails) result.fresh.push({ part: 'units', section: f.file, what: f.name });
  }
}
if (!(await buildAt(commit, path.join(dir, 'build.log')))) {
  result.judged = false;
  part('the build', `the page does not build (${path.join(dir, 'build.log')})`, false);
} else {
  const r = await run(['tools/ratchet.mjs', '--jobs', opt.jobs, ...opt.filter.flatMap((f) => ['--filter', f])], path.join(dir, 'ratchet.log'));
  const baseline = JSON.parse(fs.readFileSync(path.join(clone, 'test', 'check-baseline.json'), 'utf8'));
  const j = judgeRun(r.text, baseline, { whole: !opt.filter.length });
  if (!j.finished) { result.judged = false; part('the browser checks', `the run did not finish (${path.join(dir, 'ratchet.log')})`, false); } else {
    part('the browser checks', `${plural(j.total, 'check')} in ${plural(j.sections, 'section')}, ${j.failed} fail: ${j.known} named in test/check-baseline.json, ${j.fresh.length} new${j.byTurns.length ? `, ${j.byTurns.length} that passed when run again alone` : ''}`, !j.fresh.length);
    for (const c of j.fresh) result.fresh.push({ part: 'browser', section: c.section, what: c.what, more: c.more, key: c.key });
    result.mended = j.mended.map((e) => ({ section: e.section, what: e.what }));
  }
  if (opt.all) {
    const h = await run(['tools/telemetry-hosts.mjs', '--build', 'any'], path.join(dir, 'hosts.log'));
    part('the live pages', h.code === 0 ? 'both hosts report' : `a host does not report (${path.join(dir, 'hosts.log')})`, h.code === 0);
    const s = await run(['tools/contact-sheet.mjs', '--out', path.join(dir, 'sheet')], path.join(dir, 'sheet.log'));
    part('the stills', `${s.code === 0 ? 'no page runs off its side' : `a page runs off its side, or logged an error (${path.join(dir, 'sheet.log')})`}; ${path.join(dir, 'sheet', 'index.html')}`, s.code === 0);
  }
}

// which commit brought each: halved between the last whole result and here
const since = opt.since || (before && before.commit ? before.commit.sha : '');
if (result.fresh.length) {
  let commits = [], why = '';
  if (!since) why = 'no earlier result to look back to (give --since <commit>)';
  else {
    try {
      commits = commitsOf(git(['log', '--reverse', '--first-parent', LOG, `${git(['rev-parse', '--verify', `${since}^{commit}`])}..${commit.sha}`]));
      if (!commits.length) why = `nothing was pushed between ${since.slice(0, 7)} and here`;
    } catch (e) { why = e.message; }
  }
  const known = new Set(((before && before.fresh) || []).map((f) => `${f.part}\u0001${f.section}\u0001${f.what}`));
  const asked = new Map();   // (one run of a section, or of a file of tests, answers for every check in it)
  const failsAt = async (c, f) => {
    const key = `${c.sha} ${f.part} ${f.section}`;
    if (!asked.has(key)) {
      const n = asked.size + 1, log = path.join(dir, `look-${n}.log`);
      say(`  looking at ${c.short} (${f.section.slice(0, 70)})`);
      let fails = null;
      if (f.part === 'units') {
        standAt(c);
        const u = fs.existsSync(path.join(clone, f.section)) ? await units(`look-${n}`, log, [f.section]) : { fails: [] };
        fails = u && new Set(u.fails.map((x) => x.name));
      } else if (await buildAt(c, log)) {
        const list = await run(['tools/check.mjs', '--list'], log);
        if (list.code === 0 && !list.text.split('\n').some((l) => l.trim() === f.section)) fails = new Set();   // (no such section yet: nothing of it fails there)
        else {
          const seen = parseRun((await run(['tools/check.mjs', '--jobs', '1', '--filter', f.section], log)).text);
          fails = seen.said ? new Set(seen.checks.filter((x) => x.status === 'FAIL').map((x) => x.key)) : null;
        }
      }
      asked.set(key, fails);
    }
    const fails = asked.get(key);
    return fails === null ? null : fails.has(f.part === 'units' ? f.what : f.key);
  };
  for (const f of result.fresh) {
    if (known.has(`${f.part}\u0001${f.section}\u0001${f.what}`)) { f.by = (before.fresh.find((x) => x.part === f.part && x.section === f.section && x.what === f.what) || {}).by || []; f.why = `it failed already at ${before.commit.short}`; continue; }
    if (why) { f.why = why; continue; }
    f.by = (await firstBad(commits, (c) => failsAt(c, f))).by;
  }
}
for (const f of result.fresh) delete f.key;

const text = resultText(result);
fs.writeFileSync(path.join(dir, 'result.json'), `${JSON.stringify(result, null, 1)}\n`);
fs.writeFileSync(path.join(dir, 'result.md'), text);
// (the last whole result of main itself is what the next run looks back to)
if (!opt.filter.length && !opt.ref && result.judged) {
  fs.writeFileSync(latest, `${JSON.stringify(result, null, 1)}\n`);
  fs.writeFileSync(path.join(opt.out, 'latest.md'), text);
}
say(`\n${text}`);
process.exit(!result.judged ? 2 : result.fresh.length || result.parts.some((p) => !p.good) ? 1 : 0);

/** The lines of tools/lib/units-reporter.mjs, read: null when the run left no count. */
function unitsOf(file) {
  if (!fs.existsSync(file)) return null;
  const fails = [];
  let counts = null;
  for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const j = JSON.parse(l);
    if (j.fail) fails.push(j.fail);
    if (j.counts) counts = j.counts;
  }
  return counts && { counts, fails };
}
