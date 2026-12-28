#!/usr/bin/env node
// page-twin.mjs — the whole page, twice: a built page is run in Node on a stand-in for the browser, beside another build of
// it, under the same hand; everything each does to its browser is written down in order, and the two logs are held against
// each other line for line. Two builds that write the same log did the same, as far as the stand-in can tell.
//
// Its use: the first proof of a refactor of the page (src/page*.js, its cards, menus and panes), and the cheapest. No
// browser, no graphics card: a walk is ten thousand lines and takes a second or two of one processor, on any machine, and the
// answer is a line, not a picture that looks alike. The sample takes a quarter of a minute to a minute, all the walks three
// minutes to ten, by how busy the machine is (--jobs 7).
//
//   node tools/page-twin.mjs --against <commit>     builds that commit and the tree you stand in, and plays both; exit 0:
//                                                   the same at every address; 1: where each address parts, with the lines
//                                                   round it, and which function of src/ wrote them
//   node tools/page-twin.mjs --a <file> --b <file>  two built pages (node tools/build.mjs --no-minify --out <file>: a
//                                                   minified page plays as well; its functions have no names, and its style
//                                                   sheet is written otherwise)
//   node tools/page-twin.mjs --twice                this tree's page against itself: is a run the same every time?
//   node tools/page-twin.mjs --list                 the walks (those --sample plays are marked)
//   node tools/page-twin.mjs --coverage             what of each file of src/ no walk ran: what an exit 0 cannot prove; the
//                                                   errors the page caught; the names it asked for that the stand-in has not
//
//   --sample (default)  fourteen walks (tools/lib/page-twin/sample.mjs) that reach every geometry, each family of prints, a
//                       change of chart, Play, a cut, Zip it up and Unfold, the ball, late frames, a phone and an iPad
//   --full              all of them: sixty addresses under a hand drawn from a seed (tools/lib/page-twin/walks.mjs) and the
//                       tours, each through one part of the page on purpose (tours.mjs)
//   --filter <text>     only the walks whose name or address holds the text (of all of them, unless --sample is given too)
//   --seed <n>          another hand over the same sixty addresses (default 1)
//   --jobs <n>          pages at once, each in a thread of its own of about 300 MB (default 4)
//   --show <n>          how many of those that part are played again and shown whole (default 3)
//   --keep <dir>        the logs stay: <dir>/<walk>.a.log and .b.log
//   --rules <file>      what the change means to do otherwise, one rule each with its reason (tools/lib/page-twin/compare.mjs,
//                       checkRules). It belongs to the change, not to this tool
//   --opening-any-order the first lines of a visit may be the same lines in another order (the page building itself)
//   --minutes <n>       a page that has not ended by then has hung (default 25)
//
// Exit: 0 the same (or done), 1 they part, 2 it could not run (a tree that does not build, a page that hung or fell).
//
// WHAT IS REAL. The page as it is built, whole, its script unchanged but for the build's own name; the language (V8); the
// real numbers of WebGL. WHAT STANDS IN, in tools/lib/page-twin/: the document, read from the page's HTML, and its elements
// (nodes, elements, html, selectors); events, down and up the tree (events); a clock that moves only from frame to frame,
// timers, tasks and frames (clock), at the beat of each device's screen; a 2D canvas and a graphics card that count and hash
// what they are told (canvas2d, card, tally); the storage, the address, the window (window); workers, in a realm of their own
// (workers, realm); and every way out of the page, of which none leads anywhere (network). The page runs in a realm of its
// own, which has nothing of Node's, no clock of this machine's and no chance.
//
// WHAT A LOG HOLDS: listeners, classes, attributes, styles, HTML written, elements made, cloned and moved, events held back
// (preventDefault), timers and frames asked for and run, media queries, storage, the address, what is sent (whole: an episode,
// a beacon), what a worker is asked and answers, what each canvas was told in each frame (every argument to its last bit),
// what window.orbiflow says of the page after it, where it changed, and every so often the whole document as it stands.
// Beside the walks, the two pages' HTML and style sheets are held against each other as they are written (written.mjs).
//
// WHAT IT DOES NOT SEE, so never proven by an exit 0:
//   what is on the screen: no layout, no pixel, no shader compiled. A box has its place by a rule (layout.mjs); what the style
//     sheet comes to is not worked out, but for what hides an element and the variables;
//   time: the clock stands still while the page works, so nothing is ever slow. A search under a limit of time always ends,
//     no quality is lowered for the machine's sake. Frames are late only in the walks that stumble. What a change costs is
//     not here;
//   what the stand-in leaves out: the style sheet's animations and transitions (their events never come: the relay of
//     src/frame-clock.js in a WebKit frame among them), a shader that fails, a service worker, a network that fails half-way,
//     and a context that the browser takes: one is lost only where somebody has it lost (test/rooms-page.test.js does);
//   a limit that is moved (a distance, a wait, a share) where no walk falls between the old one and the new;
//   two listeners alike, on one thing, that changed places, but by what they do;
//   what no walk does: ask --coverage.
// tools/golden-frames.mjs has the pictures; the tapes of single parts (page-tape, pane-tape, plan-tape, meter-tape) play
// states no walk comes to.
//
// WHEN THE PAGE ASKS FOR SOMETHING NEW of its browser, one of three things tells it: a line ERROR in a log (told beside the
// walk's verdict), the page's own catch, or a name that is only `undefined`, for which the page took its way for an older
// browser; --coverage lists the last two (of an element's members it knows nothing: lacking.mjs). Give the stand-in what the
// browser has where that kind of thing stands: a member of an element in elements.mjs, a name of the window's or the
// navigator's in window.mjs (newWindow, navigatorOf), a call of the card in card.mjs, a selector in selectors.mjs. What a page
// tells its browser is a line (`say`), or a call of a canvas's tally; what it only asks is not (`looked`); what the browser
// answers is the same every time, whatever the machine. A new part of the page wants a tour (tours.mjs), and a new state of
// window.orbiflow's a question (play.mjs, AT_MARKS). test/page-twin.test.js holds the stand-in to what a browser does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findEsbuildBin } from './lib/esbuild.mjs';
import { withoutName } from './lib/page-twin/play.mjs';
import { playApart } from './lib/page-twin/thread.mjs';
import { ADDRESSES } from './lib/page-twin/walks.mjs';
import { TOURS } from './lib/page-twin/tours.mjs';
import { SAMPLE } from './lib/page-twin/sample.mjs';
import { OPENING, checkRules, compareLogs, momentOf } from './lib/page-twin/compare.mjs';
import { compareWritten } from './lib/page-twin/written.mjs';
import { coverageText, modulesOf } from './lib/page-twin/coverage.mjs';

const SELF = fileURLToPath(import.meta.url), REPO = path.resolve(path.dirname(SELF), '..');
const WALKS = [...ADDRESSES, ...TOURS], inSample = new Set(SAMPLE);
class Stop extends Error {}
const stop = (words) => { throw new Stop(words); };

/** What a command line asks for; what it cannot read stops with the reason. */
export function optionsOf(argv) {
  const o = { set: '', filter: '', seed: 1, jobs: 4, show: 3, minutes: 25, rules: [], keep: '', openingAnyOrder: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i] ?? stop(`${k} needs a value (node tools/page-twin.mjs --help)`);
    const number = (least) => {
      const n = Number(next());
      return Number.isInteger(n) && n >= least ? n : stop(`${k} takes a whole number from ${least}`);
    };
    if (k === '--against') o.against = next();
    else if (k === '--a') o.a = path.resolve(next());
    else if (k === '--b') o.b = path.resolve(next());
    else if (k === '--twice') o.twice = true;
    else if (k === '--list') o.list = true;
    else if (k === '--coverage') o.coverage = true;
    else if (k === '--sample' || k === '--full') o.set = k.slice(2);
    else if (k === '--filter') o.filter = next();
    else if (k === '--seed') o.seed = number(0);
    else if (k === '--jobs' || k === '-j') o.jobs = number(1);
    else if (k === '--show') o.show = number(0);
    else if (k === '--minutes') o.minutes = number(1);
    else if (k === '--keep') o.keep = path.resolve(next());
    else if (k === '--rules') o.rulesFile = path.resolve(next());
    else if (k === '--opening-any-order') o.openingAnyOrder = true;
    else if (k === '--help' || k === '-h') o.help = true;
    else stop(`an argument it does not know: ${k} (node tools/page-twin.mjs --help)`);
  }
  if (!!o.a !== !!o.b) stop('--a and --b come together');
  const asked = ['against', 'a', 'twice', 'list', 'coverage', 'help'].filter((k) => o[k]);
  if (asked.length > 1) stop('one of --against, --a and --b, --twice, --list, --coverage at a time');
  return o;
}
function usage() {
  const head = fs.readFileSync(SELF, 'utf8').split('\n').slice(1);
  return head.slice(0, head.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n');
}

/** The walks a command asks for: the sample, all of them, or those of either whose name or address holds a text. */
export function walksOf({ set, filter }) {
  const all = set === 'sample' || (!set && !filter) ? WALKS.filter((w) => inSample.has(w.id)) : WALKS;
  const chosen = all.filter((w) => `${w.id} ${w.address}`.includes(filter));
  return chosen.length ? chosen : stop(`no walk's name or address holds "${filter}" (--list has them)`);
}

// ---------------------------------------------------------------------------------------------- the two pages

const scratch = [];
const clear = () => { for (const dir of scratch.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); };
/** A folder of this run's own, by its real name (on a Mac the temporary folder is a link, and a builder asks who it is). */
function newFolder() {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'orbiflow-page-twin-'));
  scratch.push(dir);
  return dir;
}
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k) && k !== 'NODE_TEST_CONTEXT'));
const git = (...args) => {
  const said = execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  return said.trim();
};

const READ_BY_A_BUILD = ['src', 'cards', 'data', 'tools', 'collector', 'package.json', 'package-lock.json'];
/** What a build reads, of a commit, in a folder of its own: by git archive, so that no checkout is touched. */
function treeOf(rev) {
  let sha;
  try { sha = git('rev-parse', '--verify', `${rev}^{commit}`); } catch { return stop(`${rev} is no commit here`); }
  const dir = newFolder(), tar = path.join(dir, 'tree.tar'), top = git('ls-tree', '--name-only', sha).split('\n');
  git('archive', '--format=tar', '-o', tar, sha, ...READ_BY_A_BUILD.filter((f) => top.includes(f)));
  execFileSync('tar', ['-x', '-f', tar, '-C', dir]);
  fs.rmSync(tar);
  return { dir, name: `${sha.slice(0, 8)} (${git('log', '-1', '--format=%s', sha).slice(0, 70)})` };
}
/** A tree's page by the tree's own builder, not minified, into a folder of this run's: the tree itself stays as it is. */
async function pageOf(tree) {
  const out = newFolder(), page = path.join(out, 'index.html'), env = cleanEnv();
  const esbuild = env.ESBUILD_BIN || findEsbuildBin(REPO);
  if (esbuild) env.ESBUILD_BIN = esbuild;                    // (a tree taken out of git has no packages of its own)
  const build = [path.join(tree, 'tools', 'build.mjs'), '--out-dir', out, '--no-minify', '--quiet'];
  const run = promisify(execFile)(process.execPath, build, { cwd: tree, env, maxBuffer: 1 << 26 });
  const said = await run.then(() => '', (e) => e.stderr || e.stdout || e.message);
  if (said || !fs.existsSync(page)) stop(`the page of ${tree} does not build:\n${said.trim().split('\n').slice(-8).join('\n')}`);
  return page;
}
/**
 * A page's text, to see whether two are one: without the build's name, nor the folder it was built in (esbuild writes each
 * module's path above it).
 */
const pageText = ({ file }) => withoutName(fs.readFileSync(file, 'utf8'))
  .replace(/^( *\/\/ )\S*?\/(?=(?:src|cards|data|collector|tools)\/\S+$)/gm, '$1');

// ---------------------------------------------------------------------------------------------- playing

/** `work` over the items, `jobs` at once; `tell` hears each result in the items' own order. */
async function inTurn(items, jobs, work, tell = () => {}) {
  const results = [];
  let at = 0, told = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, async () => {
    while (at < items.length) {
      const i = at++;
      results[i] = await work(items[i], i);
      while (results[told]) tell(results[told++]);
    }
  }));
  return results;
}
/** At most `n` pieces of work at a time, whoever asks: the two sides of a walk are two. */
function gate(n) {
  const waiting = [];
  let free = n;
  return async (work) => {
    if (free > 0) free--; else await new Promise((go) => { waiting.push(go); });
    try { return await work(); } finally { if (waiting.length) waiting.shift()(); else free++; }
  };
}
/** A play that ended, or the run stops: a page that hung or a thread that died says nothing of the change. */
async function played(job, o, side) {
  const r = await playApart({ seed: o.seed, ...job }, { minutes: o.minutes });
  return r.fell ? stop(`${side}: ${job.walk.id} could not be played: ${r.fell}`) : r;
}
/** One walk on both pages → { walk, a, b, verdict }: the two logs, and what compareLogs says of them. */
async function playBoth(walk, files, o, through, { where = false, writeOut = {} } = {}) {
  const side = (k) => through(() => played({ file: files[k].file, walk, where, writeOut: writeOut[k] }, o, files[k].name));
  const [a, b] = await Promise.all([side('a'), side('b')]);
  return { walk, a, b, verdict: compareLogs(a.lines, b.lines, o) };
}

// ---------------------------------------------------------------------------------------------- telling

const CLIP = 400, ROUND = 150, WRITTEN_SHOWN = 12, MOVED_SHOWN = 30;
const clip = (l) => (l.length > CLIP ? `${l.slice(0, CLIP)} … (${l.length} characters)` : l);
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const seconds = (ms) => `${Math.round(ms / 1000)} s`;
const ERROR = /^(?:ERROR|REJECTED|console\.error)/;

function tellRow({ walk, a, b, verdict: { same, apart, orders } }) {
  const [n, m] = [a.lines.length, b.lines.length], frames = a.lines.filter((l) => l.startsWith('== frame ')).length;
  const what = apart ? `PARTS in ${apart.part}, at line ${apart.a + 1} of ${n} and ${apart.b + 1} of ${m}`
    : same ? 'the same' : `the same lines, but ${orders.map((x) => x.part).join(' and ')} in ANOTHER ORDER`;
  console.log(`  ${walk.id}: ${what}, ${n} lines, ${frames} frames, ${seconds(a.ms + b.ms)}`);
  // (two pages that throw alike are the same, and only this says so)
  const [x, y] = [a, b].map((r) => r.lines.filter((l) => ERROR.test(l)));
  if (x.length || y.length) console.log(`      errors in the page: ${x.length} and ${y.length}, the first: ${clip(x[0] || y[0])}`);
}
/** What of the two pages is written and never run, held against each other: whether it is the same. */
function sameWritten(files, o) {
  const [a, b] = [files.a, files.b].map(({ file }) => withoutName(fs.readFileSync(file, 'utf8')));
  const { same, lines, gone, come, turned, passed } = compareWritten(a, b, o.rules);
  const other = turned ? 'the same lines, but in ANOTHER ORDER' : `PART: ${count(gone.length, 'line')} gone, ${come.length} come`;
  console.log(`  the HTML and the style sheet: ${same ? 'the same' : other}, ${lines} lines`);
  for (const [name, n] of passed) console.log(`      let pass: ${name}: ${count(n, 'line')}`);
  if (turned) console.log(`      the first that stands elsewhere: ${clip(turned)}`);
  for (const [sign, list] of [['-', gone], ['+', come]]) {
    for (const l of list.slice(0, WRITTEN_SHOWN)) console.log(`    ${sign} ${clip(l)}`);
    if (list.length > WRITTEN_SHOWN) console.log(`    ${sign} … and ${list.length - WRITTEN_SHOWN} more`);
  }
  return same;
}
/** What the verdicts alone hide, over all the walks: what was let pass and how often; how much each page asks. */
function tellPassed(rows) {
  const passed = new Map(), sum = (side) => rows.reduce((n, r) => n + r.asked[side], 0);
  for (const [name, n] of rows.flatMap((r) => [...r.passed])) {
    const [walks, lines] = passed.get(name) ?? [0, 0];
    passed.set(name, [walks + 1, lines + n]);
  }
  for (const [name, [walks, lines]] of passed) {
    console.log(`  let pass: ${name}: ${count(lines, 'line')} in ${count(walks, 'walk')}`);
    if (name !== OPENING) continue;
    const moved = [...new Set(rows.flatMap((r) => r.moved))];       // (what stands elsewhere is for whoever let it pass to look at)
    for (const l of moved.slice(0, MOVED_SHOWN)) console.log(`      ${clip(l)}`);
    if (moved.length > MOVED_SHOWN) console.log(`      … and ${moved.length - MOVED_SHOWN} more lines`);
  }
  if (sum(0) !== sum(1)) console.log(`  the pages asked their document and their card ${sum(0)} and ${sum(1)} times (not judged)`);
}
/** The page's functions that stood behind a line, the innermost first. */
const behind = (side, at) => { const names = side.where?.[at] ?? []; return names.length ? `    «${names.slice(0, 5).join(' < ')}»` : ''; };

/** The place where two logs part: the lines before it, then each side's own from there on, and who wrote them. */
function tellApart({ a, b, verdict: { apart } }, names) {
  const { visit, frame, hand } = momentOf(a.lines, apart.a);
  console.log(`    visit ${visit}, frame ${frame}${hand ? `, after ${clip(hand)}` : ''}`);
  for (let i = Math.max(0, apart.a - 6); i < apart.a; i++) console.log(`      ${i + 1}  ${clip(a.lines[i])}`);
  for (const [sign, side, from, name] of [['-', a, apart.a, names.a], ['+', b, apart.b, names.b]]) {
    console.log(`    ${name}:`);
    const shown = side.lines.slice(from, from + 3);
    for (const [i, l] of shown.entries()) console.log(`    ${sign} ${from + i + 1}  ${clip(l)}${behind(side, from + i)}`);
    if (!shown.length) console.log(`    ${sign} (its log ends here)`);
  }
  // (two long lines may part past what is shown of them)
  const x = a.lines[apart.a] ?? '', y = b.lines[apart.b] ?? '';
  let c = 0;
  while (c < x.length && x[c] === y[c]) c++;
  if (c < CLIP - 40) return;
  const round = (l) => `…${l.slice(c - ROUND, c + ROUND)}${l.length > c + ROUND ? '…' : ''}`;
  console.log(`    the two lines part at character ${c + 1}:\n    - ${round(x)}\n    + ${round(y)}`);
}
function tellOrders({ a, verdict }) {
  for (const { part, moved } of verdict.orders) {
    console.log(`    ${part}: ${count(moved.length, 'line')} moved; the first:`);
    for (const at of moved.slice(0, 6)) console.log(`      ${at + 1}  ${clip(a.lines[at])}${behind(a, at)}`);
  }
}

// ---------------------------------------------------------------------------------------------- the commands

function keepLogs(dir, { walk, a, b }) {
  fs.mkdirSync(dir, { recursive: true });
  const name = walk.id.replace(/[^\w.=*-]+/g, '_');
  for (const [side, r] of Object.entries({ a, b })) fs.writeFileSync(path.join(dir, `${name}.${side}.log`), `${r.lines.join('\n')}\n`);
}

/** The same walks on two pages, held against each other: the exit code. */
async function against(files, o) {
  const walks = walksOf(o), from = Date.now(), through = gate(o.jobs), differ = [], rows = [];
  if (!o.twice && pageText(files.a) === pageText(files.b)) {
    console.log('one page, byte for byte but for the build\'s name: nothing to play');
    return 0;
  }
  console.log(`${files.a.name}\nagainst ${files.b.name}: ${count(walks.length, 'walk')}, ${o.jobs} at once`);
  const written = sameWritten(files, o);
  let lines = 0;
  await inTurn(walks, o.jobs, async (walk) => {
    const r = await playBoth(walk, files, o, through);
    if (o.keep) keepLogs(o.keep, r);
    lines += r.a.lines.length;
    return r;
  }, (r) => {
    tellRow(r);
    const { apart, same, orders, passed } = r.verdict;
    const moved = orders.flatMap((x) => x.moved.map((at) => r.a.lines[at]));
    rows.push({ passed, moved, asked: [r.a.looked.length, r.b.looked.length] });
    const frameOf = (side, at) => { const { visit, frame } = momentOf(side.lines, at); return [visit, frame]; };
    const writeOut = apart ? { a: frameOf(r.a, apart.a), b: frameOf(r.b, apart.b) } : {};
    if (!same) differ.push({ walk: r.walk, apart: !!apart, writeOut });
    r.a = r.b = null;                                        // (a log is a megabyte or two: it goes when it is told)
  });
  // the first of those that part, once more: with the functions behind each line, and that frame's canvas calls written out
  for (const { walk, writeOut } of differ.slice(0, o.show)) {
    const again = await playBoth(walk, files, o, through, { where: true, writeOut });
    console.log(`\n  ${walk.id}, once more:`);
    if (again.verdict.same) console.log('    this time the two are the same: a run is not the same every time here (--twice)');
    tellOrders(again);
    if (again.verdict.apart) tellApart(again, { a: files.a.name, b: files.b.name });
  }
  const parted = differ.filter((d) => d.apart).length, orders = differ.length - parted;
  console.log('');
  tellPassed(rows);
  console.log([
    `${walks.length - differ.length} of ${walks.length} the same`, ...(parted ? [`${parted} part`] : []),
    ...(orders ? [`${orders} open in another order (--opening-any-order lets that pass)`] : []),
    ...(written ? [] : ['the HTML or the style sheet is another']),
  ].join(', ') + `; ${lines} lines, ${seconds(Date.now() - from)}`);
  return differ.length || !written ? 1 : 0;
}

/** What no walk ran, file by file. */
async function coverage(o) {
  const file = await pageOf(REPO), modules = modulesOf(fs.readFileSync(file, 'utf8')), walks = walksOf({ ...o, set: o.set || 'full' });
  const lacks = new Set();
  await inTurn(walks, o.jobs, async (walk) => {
    const { covered, lacking } = await played({ file, walk, coverage: true }, o, 'this tree');
    modules.add(covered);
    for (const name of lacking) lacks.add(name);
    return true;
  });
  console.log(coverageText(modules));
  console.log(`names of a browser the page asked for that the stand-in has not: ${[...lacks].sort().join(', ') || 'none'}`);
  console.log(`over ${count(walks.length, 'walk')}`);
  return 0;
}
function list(o) {
  for (const w of walksOf({ ...o, set: o.set || 'full' })) {
    const more = [
      w.device, w.safari && 'Safari', w.theme === 'light' && 'light', w.still && 'little motion', w.stumbles && 'late frames',
      w.person && 'a visitor',
    ].filter(Boolean).join(', ');
    console.log(`${inSample.has(w.id) ? '*' : ' '} ${w.id.padEnd(66)} ${more}${w.steps ? `  ${clip(w.address)}` : ''}`);
  }
  return 0;
}

async function main(o) {
  if (o.help) { console.log(usage()); return 0; }
  if (o.list) return list(o);
  if (o.coverage) return coverage(o);
  if (o.rulesFile) o.rules = checkRules((await import(pathToFileURL(o.rulesFile).href)).rules, o.rulesFile);
  if (o.a) {
    for (const f of [o.a, o.b]) if (!fs.existsSync(f)) stop(`no page at ${f}`);
    return against({ a: { file: o.a, name: o.a }, b: { file: o.b, name: o.b } }, o);
  }
  if (o.twice) {
    const file = await pageOf(REPO);
    return against({ a: { file, name: 'this tree' }, b: { file, name: 'itself' } }, o);
  }
  if (o.against) {
    const tree = treeOf(o.against), [a, b] = await Promise.all([pageOf(tree.dir), pageOf(REPO)]);
    return against({ a: { file: a, name: tree.name }, b: { file: b, name: 'this tree' } }, o);
  }
  return stop('say what to do: --against <commit>, --a <file> --b <file>, --twice, --list, --coverage (--help)');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(SELF)) {
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { clear(); process.exit(2); });
  let code = 2;
  try { code = await main(optionsOf(process.argv.slice(2))); } catch (e) {
    console.error(`page-twin: ${e instanceof Stop ? e.message : e?.stack || e}`);
  }
  clear();
  process.stdout.write('', () => process.exit(code));          // (when the last line is out: a reader may be slow)
}
