// meter-tape.mjs — the meters' tape, apart from the browser: a recorded copy of a tree, the tape's files, and the replay
// in Node. tools/meter-tape.mjs is its command; its head says what the tape is for.
//
// A copy (installShims): the tree is taken whole into a folder of its own (`git archive`, or the files of a working
// tree), with the files outside src/ that its page imports (outsideFiles: collector/src/touch-path.js since c27abddf),
// and there each meter's file X.js becomes X.real.js beside a shim X.js that re-exports it and wraps its factory
// (meter-tape-shims/door-*.js): src/vsync.js, src/fidelity.js, src/latency.js, src/skip-log.js, and src/meters.js once
// a tree has it. The fidelity tracker's GL pipe (src/fidelity-gl.js) becomes the outside's (out-fidelity-gl.js). The
// logger's files are given the page's globals through src/meter-tape-env.js by one line put before their first,
// on the same line, so that no line of theirs moves. Nothing else of the tree is changed, and the copy is built by
// its own tools/build.mjs.
//
// A tape (readTape, writeTape): gzip of lines of JSON. The first is the head (what was recorded: the cell, the class,
// the commit, the browser and the machine (machineOf), the clock's day and the wall clock's kind (wallOf), what the
// logger's globals were), then an entry of the top a line (meter-tape-shims/meter-tape-rec.js says what an entry is), and
// last the foot (the names of the references and of the inside's functions, and the tool's books of the browser's Math,
// MATH_BOOKS). Nothing in it depends on when or where it was recorded but the browser and the machine's own answers, so
// two recordings of one build on one machine are one file, byte for byte; two machines' are not (apartMachines).
//
// The replay (replay): the tree's own meters in Node, made fresh, fed the tape. Each entry of the top is made again at its
// time: a door made or called, a timer of the logger's run, a listener given its event, a promise settled. What the
// inside then does of the outside (a question, a read of an event, a call of the GL pipe) must be the next entry the
// tape has inside that one, with the same arguments, and is answered with what the tape says the page answered; what
// the outside did meanwhile (the page asked the meters inside its answer) is made again. Every answer of the inside is
// set beside the tape's. The first difference is the replay's verdict: where (the entry's place and its names), what
// the tape had and what the replay gave.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import module from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { keep, back, text, argKey } from './meter-tape-shims/meter-tape-kept.js';
import { findEsbuildBin } from './esbuild.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const SHIMS = path.join(HERE, 'meter-tape-shims');
export const TAPE_VERSION = 2;          // (2: the math table kept in ulps from the replaying engine's answer)

/** Each meter's file, and the shim that stands in its place in a copy. `optional`: a tree may not have it yet. */
export const DOORS = Object.freeze([
  { file: 'vsync.js', shim: 'door-vsync.js', factory: 'createSyncMonitor', door: 'sync' },
  { file: 'fidelity.js', shim: 'door-fidelity.js', factory: 'createFidelityTracker', door: 'fid' },
  { file: 'latency.js', shim: 'door-latency.js', factory: 'createLatencyMeter', door: 'lat' },
  { file: 'skip-log.js', shim: 'door-skip-log.js', factory: 'createSkipLogger', door: 'log' },
  { file: 'meters.js', shim: 'door-meters.js', factory: 'createMeters', door: 'meters', optional: true },
  { file: 'fidelity-gl.js', shim: 'out-fidelity-gl.js', outside: true },
]);
/** The logger's files, which are given the page's globals through the tape's door (meter-tape-env.js). */
export const ENV_FILES = Object.freeze(['skip-log.js', 'skip-log-capture.js', 'skip-log-format.js', 'telemetry-transport.js']);
export const ENV_NAMES = Object.freeze(['navigator', 'location', 'document', 'window', 'screen', 'localStorage', 'sessionStorage', 'crypto',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'fetch', 'ResizeObserver', 'MutationObserver', 'PerformanceObserver']);
/** The line put before a logger file's first, on its first line (no line of the file moves). */
export const envLine = (from) => `import { ${ENV_NAMES.join(', ')} } from '${from}'; `;
const RUNTIME = ['meter-tape-rec.js', 'meter-tape-kept.js', 'meter-tape-env.js', 'meter-tape-math.js'];
/** The line put before the first of every file of the meters' own (the inside's Math: meter-tape-math.js). */
export const mathLine = (from) => `import { Math } from '${from}'; `;

const IMPORTS = /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]/g;
/**
 * The files of the meters' own in a tree's src/: the `roots` (the doors' files) and every file they import, as paths
 * from src/; `skip`: files that are the outside's (the GL pipe) and are not followed.
 */
export function insideFiles(srcDir, roots, skip = []) {
  const out = new Set(), todo = roots.filter((r) => fs.existsSync(path.join(srcDir, r)));
  while (todo.length) {
    const rel = todo.pop();
    if (out.has(rel) || skip.includes(rel)) continue;
    out.add(rel);
    const text = fs.readFileSync(path.join(srcDir, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const m of text.matchAll(IMPORTS)) {
      const spec = m[1] || m[2];
      if (!spec || !spec.startsWith('.')) continue;
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (!to.startsWith('..') && fs.existsSync(path.join(srcDir, to))) todo.push(to);
    }
  }
  return [...out].sort();
}

/**
 * What a door's shim reads of the meters' files outside the tape, before the door is made (meter-tape-shims/door-vsync.js):
 * their answers are the tape's arguments of `sync()`, so the replay hands in the recording's and never runs them.
 */
export const DOOR_READS = Object.freeze({ 'vsync.js': Object.freeze(['defaultSlowScreens', 'defaultMaxClockHz']), 'rhythm.js': Object.freeze(['begunLate']) });

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const ID = '[\\w$]+';
/**
 * The imports and re-exports of a file's text: [{ spec, names, re }]. `names`: what it takes of the file it names, by
 * the names that file exports ('default'; '*' all of it, a namespace or a dynamic import; '' the module alone, an import
 * for its own sake). `re`, on a re-export: [[the name there, the name here]] ('*', '*' for `export * from`).
 */
export function importsOf(text) {
  const t = stripComments(text), out = [];
  const listed = (inner) => inner.split(',').map((p) => new RegExp(`^\\s*(${ID})(?:\\s+as\\s+(${ID}))?\\s*$`).exec(p)).filter(Boolean).map((m) => [m[1], m[2] || m[1]]);
  for (const m of t.matchAll(/(?:^|[\s;}])import\s+([^'"`;()]*?)\s*from\s*['"]([^'"]+)['"]/g)) {
    const c = m[1], braces = /\{([^}]*)\}/.exec(c), rest = c.replace(/\{[^}]*\}/, ''), names = braces ? listed(braces[1]).map(([a]) => a) : [];
    if (/\*\s*as\s+[\w$]+/.test(rest)) names.push('*');
    if (new RegExp(`^\\s*${ID}\\s*(,|$)`).test(rest)) names.push('default');
    out.push({ spec: m[2], names });
  }
  for (const m of t.matchAll(/(?:^|[\s;}])import\s*['"]([^'"]+)['"]/g)) out.push({ spec: m[1], names: [''] });
  for (const m of t.matchAll(/(?:^|[^\w$.])import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ spec: m[1], names: ['*'] });
  for (const m of t.matchAll(new RegExp(`(?:^|[\\s;}])export\\s*\\*\\s*(?:as\\s+(${ID})\\s*)?from\\s*['"]([^'"]+)['"]`, 'g'))) out.push({ spec: m[2], names: ['*'], re: [['*', m[1] || '*']] });
  for (const m of t.matchAll(/(?:^|[\s;}])export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) { const re = listed(m[1]); out.push({ spec: m[2], names: re.map(([a]) => a), re }); }
  return out;
}

/** The names a file makes and exports itself (not those it passes on from another file). */
function ownExports(text) {
  const t = stripComments(text), out = new Set();
  for (const m of t.matchAll(new RegExp(`(?:^|[\\s;}])export\\s+(?:async\\s+)?(?:function\\s*\\*?|class)\\s*(${ID})`, 'g'))) out.add(m[1]);
  for (const m of t.matchAll(/(?:^|[\s;}])export\s+(?:const|let|var)\s+([^;]*)/g)) {
    let depth = 0, at = 0;
    const body = m[1], parts = [];
    for (let i = 0; i < body.length; i++) { const ch = body[i]; if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === ',' && depth === 0) { parts.push(body.slice(at, i)); at = i + 1; } }
    parts.push(body.slice(at));
    for (const p of parts) { const n = new RegExp(`^\\s*(${ID})\\s*=`).exec(p); if (n) out.add(n[1]); }
  }
  for (const m of t.matchAll(/(?:^|[\s;}])export\s*\{([^}]*)\}(?!\s*from)/g)) for (const p of m[1].split(',')) { const n = new RegExp(`(${ID})\\s*$`).exec(p.trim()); if (n) out.add(n[1]); }
  if (/(?:^|[\s;}])export\s+default\b/.test(t)) out.add('default');
  return out;
}

/** Every file of a src/ folder that a page may load, as paths from it ('vendor/motion/motion-60hz.js'). */
function jsFiles(srcDir) {
  return fs.readdirSync(srcDir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => /\.m?js$/.test(f) && !/\.real\.js$/.test(f) && !RUNTIME.includes(f)).sort();
}

/**
 * What the host runs of the meters' own files (insideFiles) besides what the doors' makers make, in a tree's src/: a
 * replay never runs it. --replay feeds the tape's calls to what createSyncMonitor, createFidelityTracker,
 * createLatencyMeter, createSkipLogger (and createMeters) make, and to every function of the meters' files those call;
 * the host imports more of the same files: vsync.js's frame-end clock (loop.js), fidelity-math.js's camera motion
 * through fidelity.js (page-fidelity.js), rhythm.js's rhythm (the pacer), and the GL pipe (fidelity-gl.js, the outside)
 * fidelity-math.js's shaders. A change there reaches the page and not the replay (the second look of Mon 14 Dec 2026, N9a
 * and N9b: 195 of 195 tapes the same, and told by --record and --compare). Every file of src/ that is not the meters'
 * own counts as the host's; a name the host takes through a re-export of the meters' own is followed to the file that
 * makes it; the doors' makers are the tape's, and what a door reads outside the tape (DOOR_READS) is the host's. And,
 * file by file rather than line by line: where the host runs a name that a file of the meters' own makes itself (not one
 * it only passes on), everything that file imports of the meters' own is taken to be run by the host too (the pacer of
 * vendor/motion/motion-60hz.js runs rhythm.js's createRhythm): no line is told from another, so this may name more than
 * the host runs, never less.
 * Returns { inside: Set, reach: Map(file → Map(name → Set(the host's files, or `through <file>`))) }: only files of which
 * the host runs something are in `reach`. '*' is all of a file (a namespace, a dynamic import); '' its module alone.
 */
export function hostReach(srcDir) {
  const roots = DOORS.filter((d) => !d.outside).map((d) => d.file);
  const inside = new Set(insideFiles(srcDir, roots, ['fidelity-gl.js']));
  const files = jsFiles(srcDir), texts = new Map(files.map((f) => [f, fs.readFileSync(path.join(srcDir, f), 'utf8')]));
  const to = (from, spec) => { if (!spec.startsWith('.')) return null; const p = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)); return texts.has(p) ? p : null; };
  const stmts = new Map(files.map((f) => [f, importsOf(texts.get(f)).map((s) => ({ ...s, to: to(f, s.spec) })).filter((s) => s.to)]));
  const reach = new Map(), makers = new Map(DOORS.filter((d) => !d.outside).map((d) => [d.file, d.factory]));
  const add = (file, name, who) => {
    if (makers.get(file) === name) return false;                         // (a door's maker: the tape's)
    const m = reach.get(file) || reach.set(file, new Map()).get(file), w = m.get(name) || m.set(name, new Set()).get(name), n = w.size;
    for (const x of who) w.add(x);
    return w.size > n;
  };
  for (const f of files) if (!inside.has(f)) for (const s of stmts.get(f)) if (inside.has(s.to)) for (const n of s.names) add(s.to, n, [f]);
  for (const [f, names] of Object.entries(DOOR_READS)) if (inside.has(f)) for (const n of names) add(f, n, ['the tape\'s door of vsync.js']);
  // (a name the host takes of a file of the meters' own that passes it on from another: followed to where it is made;
  // and a name the file makes itself: what the file imports of the meters' own is the host's through it)
  const own = new Map();
  for (let more = true; more;) {
    more = false;
    for (const f of inside) {
      const u = reach.get(f);
      if (!u) continue;
      if (!own.has(f)) own.set(f, ownExports(texts.get(f)));
      const made = [...u.keys()].some((n) => n === '*' || n === '' || own.get(f).has(n));
      for (const s of stmts.get(f)) {
        if (!inside.has(s.to)) continue;
        if (!s.re) { if (made) for (const n of s.names) more = add(s.to, n, [`through ${f}`]) || more; continue; }
        for (const [there, here] of s.re) {
          const by = (n) => [...(u.get(n) || []), ...(u.get('*') || [])];
          if (there === '*' && here === '*') { for (const n of u.keys()) if (n === '*' || (n !== '' && !own.get(f).has(n))) more = add(s.to, n, by(n)) || more; }
          else if (there === '*') { if (u.has(here) || u.has('*')) more = add(s.to, '*', by(here)) || more; }
          else if (u.has(here) || u.has('*')) more = add(s.to, there, by(here)) || more;
        }
      }
    }
  }
  for (const [f, m] of reach) if (!m.size) reach.delete(f);
  return { inside, reach, files: new Set(files) };
}

/**
 * Which of the files that differ between two trees (paths from the repository's root, as git names them) --replay holds,
 * by hostReach at each: a file of src/ the meters own at both (where it is) and of which the host runs nothing at either
 * is held by the replay; any other is the host's to see (--record and --compare), with why. [ at ] are hostReach's
 * answers, one for each tree (null where a tree could not be read: the other decides alone).
 * Returns { held: [file], host: [[file, why]] }.
 */
export function heldByReplay(changed, at) {
  const sides = at.filter(Boolean), held = [], host = [];
  for (const p of changed) {
    if (!p.startsWith('src/')) { host.push([p, 'outside src/: the build\'s, the host\'s']); continue; }
    const rel = p.slice(4), there = sides.filter((s) => s.files.has(rel));
    if (!there.length) { host.push([p, 'in neither tree as a file of the page']); continue; }
    if (there.some((s) => !s.inside.has(rel))) { host.push([p, 'the host\'s own']); continue; }
    const names = new Map();
    for (const s of there) for (const [n, by] of s.reach.get(rel) || []) { const w = names.get(n) || names.set(n, new Set()).get(n); for (const x of by) w.add(x); }
    if (names.size) host.push([p, `the meters' own, and the host's too: ${reachText(names, 4)}`]); else held.push(p);
  }
  return { held, host };
}

/** hostReach's `reach` of one file in words: `createFrameEndClock (loop.js), parseSyncConfig (page-fidelity.js, …)`. */
export function reachText(names, most = 6) {
  // (the names a file of the host takes itself first, then those it runs through another of the meters' own)
  const through = ([, by]) => ([...by].every((w) => w.startsWith('through ')) ? 1 : 0);
  const list = [...names].sort((x, y) => through(x) - through(y) || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([n, by]) => `${n === '*' ? 'all of it' : n === '' ? 'its module' : n} (${[...by].sort().slice(0, 2).join(', ')}${by.size > 2 ? ', …' : ''})`);
  return `${list.slice(0, most).join(', ')}${list.length > most ? `, and ${list.length - most} more` : ''}`;
}

// ------------------------------------------------------------------------------------------------ the copy

const cleanEnv = () => { const env = { ...process.env }; for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k]; delete env.NODE_TEST_CONTEXT; return env; };
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 28, ...opts });

/** What a build reads of a tree (tools/build.mjs, READS) and what the copy needs to make one. */
const PARTS = ['src', 'cards', 'data', 'tools', 'package.json'];

/**
 * A commit of `repo`, as a folder of its own at `dest` (git archive): the parts a build reads, and the files outside src/
 * that its page imports as the commit holds them (outsideFiles, read from the commit); or `only` those parts. Returns its
 * full id.
 */
export function archiveTree(rev, dest, repo = ROOT, only = null) {
  const sha = run('git', ['-C', repo, 'rev-parse', '--verify', `${rev}^{commit}`]);
  if (sha.status !== 0) throw new Error(`${rev}: not a commit of ${repo}`);
  const id = sha.stdout.trim();
  const have = run('git', ['-C', repo, 'ls-tree', '--name-only', id]).stdout.split('\n').filter(Boolean);
  const parts = only ? only.filter((p) => have.includes(p)) : PARTS.filter((p) => have.includes(p)).concat(have.includes('package-lock.json') ? ['package-lock.json'] : []);
  fs.mkdirSync(dest, { recursive: true });
  const untar = (paths) => {
    const tar = run('git', ['-C', repo, 'archive', '--format=tar', id, '--', ...paths], { encoding: 'buffer' });
    if (tar.status !== 0) throw new Error(`git archive ${id}: ${String(tar.stderr).trim().split('\n')[0]}`);
    const x = spawnSync('tar', ['-x', '-C', dest], { input: tar.stdout, maxBuffer: 1 << 28 });
    if (x.status !== 0) throw new Error(`tar: ${String(x.stderr).trim().split('\n')[0]}`);
  };
  untar(parts);
  if (!only) {
    const held = new Map(), inCommit = (rel) => {
      if (!held.has(rel)) { const r = run('git', ['-C', repo, 'show', `${id}:${rel}`]); held.set(rel, r.status === 0 ? r.stdout : null); }
      return held.get(rel);
    };
    const here = textIn(dest), more = outsideFiles(dest, (rel) => here(rel) ?? inCommit(rel)).filter((rel) => !fs.existsSync(path.join(dest, rel)) && inCommit(rel) !== null);
    if (more.length) untar(more);
  }
  return id;
}

/** The commit a working tree stands on, and whether what a build reads differs from it: `abc1234` or `abc1234 and changes`. */
export function headOf(tree) {
  const sha = run('git', ['-C', tree, 'rev-parse', '--short=7', 'HEAD']);
  if (sha.status !== 0) return 'no commit';
  const changed = run('git', ['-C', tree, 'status', '--porcelain', '--', ...PARTS, ...outsideFiles(tree)]).stdout.trim();
  return `${sha.stdout.trim()}${changed ? ' and changes' : ''}`;
}

/** The files of a working tree as they stand (what is not committed too), as a folder of its own at `dest`. */
export function copyTree(from, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const part of [...PARTS, 'package-lock.json']) {
    const src = path.join(from, part);
    if (!fs.existsSync(src)) continue;
    fs.cpSync(src, path.join(dest, part), { recursive: true, filter: (f) => !/(^|\/)(node_modules|tmp)(\/|$)/.test(path.relative(from, f)) });
  }
  carryOutside(from, dest);
}

// ------------------------------------------------------------------------------------------------ outside src/

/** Every file of a src/ folder that may import another, as paths from it (a copy's .real.js and runtime too). */
const sourceFiles = (srcDir) => (fs.existsSync(srcDir) ? fs.readdirSync(srcDir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => /\.m?js$/.test(f)).sort() : []);
/** A reader of a tree's files by their paths from its root: the text, or null where it holds none. */
const textIn = (dir) => (rel) => { try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return null; } };

/**
 * The files outside src/ that a tree's page imports: each relative import of a file of its src/ that leads out of src/
 * (since c27abddf collector/src/touch-path.js, which src/repro.js, skip-log.js and skip-log-capture.js take), and what
 * those import in turn, found by their imports (importsOf) as insideFiles finds the meters' own. Paths from the tree's
 * root at `dir`, sorted. `text(rel)` gives such a file's text, or null where there is none (a copy of src/ alone holds
 * none): the imports of a file it cannot give are not followed. An import that leaves the tree's root is no file of the
 * tree's, and is not named. A copy of a tree carries them (archiveTree, copyTree, carryOutside), or its page neither
 * builds nor loads.
 */
export function outsideFiles(dir, text = textIn(dir)) {
  const srcDir = path.join(dir, 'src'), ownText = textIn(srcDir), out = new Set(), todo = [];
  const follow = (from, body) => {
    for (const { spec } of importsOf(body)) {
      if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
      if (to === '..' || to.startsWith('../') || to.startsWith('src/') || out.has(to)) continue;
      out.add(to);
      todo.push(to);
    }
  };
  for (const f of sourceFiles(srcDir)) { const body = ownText(f); if (body !== null) follow(`src/${f}`, body); }
  while (todo.length) { const rel = todo.pop(), body = text(rel); if (body !== null && body !== undefined) follow(rel, body); }
  return [...out].sort();
}

/**
 * The files outside src/ that the page of the tree at `from` imports (outsideFiles), those it holds, copied into the copy
 * at `dest` where it has none. Returns them.
 */
export function carryOutside(from, dest) {
  const carried = [];
  for (const rel of outsideFiles(from)) {
    const was = path.join(from, rel), to = path.join(dest, rel);
    if (!fs.existsSync(was) || fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(was, to);
    carried.push(rel);
  }
  return carried;
}

/**
 * What a tree at `dir` lacks of the files outside src/ that its page imports, where the tree this tool stands in (ROOT)
 * holds them: a copy of src/ alone, as the tests make one. Its loads take those from ROOT (loadMeters, recordScripted),
 * and say so; a copy this tool makes carries its tree's own and lacks none. Paths from the root, sorted.
 */
export function lentFor(dir) {
  const here = textIn(dir), ours = textIn(ROOT);
  return outsideFiles(dir, (rel) => here(rel) ?? ours(rel)).filter((rel) => !fs.existsSync(path.join(dir, rel)) && fs.existsSync(path.join(ROOT, rel)));
}

/**
 * The shims put into a copy's src/: each door's file renamed X.real.js with its shim as X.js, the GL pipe's likewise,
 * the runtime beside them, and the logger's files given the env's line. Returns what was done.
 */
export function installShims(dir) {
  const src = path.join(dir, 'src'), done = [];
  if (!fs.existsSync(path.join(src, 'vsync.js'))) throw new Error(`${dir}: no src/vsync.js: not a tree of Orbiflow`);
  for (const d of DOORS) {
    const file = path.join(src, d.file), real = file.replace(/\.js$/, '.real.js');
    if (!fs.existsSync(file)) { if (d.optional) continue; throw new Error(`${dir}: no src/${d.file}`); }
    if (fs.existsSync(real)) throw new Error(`${dir}: src/${path.basename(real)} is there already: a copy is shimmed once`);
    fs.renameSync(file, real);
    fs.copyFileSync(path.join(SHIMS, d.shim), file);
    done.push(d.file);
  }
  for (const f of RUNTIME) fs.copyFileSync(path.join(SHIMS, f), path.join(src, f));
  const real = (f) => (DOORS.some((d) => d.file === f && !d.outside && done.includes(f)) ? f.replace(/\.js$/, '.real.js') : f);
  for (const f of ENV_FILES) {
    const file = path.join(src, real(f));
    // Older trees keep the transport's timers and network calls in skip-log-capture.js.
    if (f === 'telemetry-transport.js' && !fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (text.startsWith('#!')) throw new Error(`${file}: begins with #!, and the env's line cannot go before it`);
    fs.writeFileSync(file, envLine('./meter-tape-env.js') + text);
  }
  // (the GL pipe's two files are the outside's, and the shims and the runtime the tape's own)
  const inside = insideFiles(src, DOORS.filter((d) => !d.outside && done.includes(d.file)).map((d) => real(d.file)), ['fidelity-gl.js', 'fidelity-gl.real.js', ...done, ...RUNTIME]);
  for (const rel of inside) {
    const file = path.join(src, rel), up = path.posix.relative(path.posix.dirname(rel), 'meter-tape-math.js');
    fs.writeFileSync(file, mathLine(up.startsWith('.') ? up : `./${up}`) + fs.readFileSync(file, 'utf8'));
  }
  done.inside = inside;
  return done;
}

/** The page of a copy, built by the copy's own tools/build.mjs into `out`; returns what the builder said last. */
export function buildCopy(dir, out) {
  const env = cleanEnv(), esbuild = env.ESBUILD_BIN || findEsbuildBin(ROOT);
  if (esbuild) env.ESBUILD_BIN = esbuild;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'build.mjs'), '--out', out], { cwd: dir, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0 || !fs.existsSync(out)) throw new Error(`the copy at ${dir} does not build (${r.status === null ? r.signal : r.status}):\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-8).join('\n')}`);
  return (r.stdout.trim().split('\n').pop() || '').trim();
}

// ------------------------------------------------------------------------------------------------ tapes as files

/** A tape written: its head, its entries of the top (as lines of JSON, or objects), its foot. */
export function writeTape(file, { head, lines, foot }) {
  const body = [JSON.stringify(head), ...lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))), JSON.stringify(foot)].join('\n') + '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(Buffer.from(body), { level: 9 }));
  return { bytes: fs.statSync(file).size, raw: body.length };
}

/** A tape read: { head, top: [entries], foot, lines: the text of each entry of the top }. */
export function readTape(file) {
  const raw = fs.readFileSync(file);
  const body = (raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw).toString('utf8');
  const lines = body.split('\n').filter(Boolean);
  if (lines.length < 2) throw new Error(`${file}: not a tape (no head and foot)`);
  const head = JSON.parse(lines[0]), foot = JSON.parse(lines[lines.length - 1]);
  if (head.tool !== 'meter-tape') throw new Error(`${file}: not a tape of the meters`);
  if (head.version !== TAPE_VERSION) throw new Error(`${file}: a tape of version ${head.version}, and this tool reads ${TAPE_VERSION}`);
  const body2 = lines.slice(1, -1);
  return { head, foot, lines: body2, top: body2.map((l) => JSON.parse(l)) };
}

/** Every entry of a tape, depth first, with its place: [place, entry]. */
export function* entriesOf(top, at = []) {
  for (let i = 0; i < top.length; i++) { const e = top[i], p = [...at, i]; yield [p, e]; if (e.c) yield* entriesOf(e.c, p); }
}

/** What a tape holds, counted: entries by kind, the top's, the doors' calls by name. */
export function countTape(tape) {
  const out = { entries: 0, top: tape.top.length, byKind: {}, byDoor: {} };
  for (const [, e] of entriesOf(tape.top)) {
    out.entries++;
    out.byKind[e.k] = (out.byKind[e.k] || 0) + 1;
    if (e.k === 'in' && e.w) { const d = e.w.replace(/[.(].*$/, ''); out.byDoor[d] = (out.byDoor[d] || 0) + 1; }
  }
  return out;
}

/** A double's 64 bits as a whole number, and back: how many representable doubles apart two answers are. */
const F64 = new Float64Array(1), I64 = new BigInt64Array(F64.buffer);
const bitsOf = (x) => { F64[0] = x; return I64[0]; };
const ofBits = (b) => { I64[0] = b; return F64[0]; };
/** This engine's answer moved by `ulps` representable doubles (an answer kept as such: mathDiffs). */
export const movedBy = (y, ulps) => ofBits(bitsOf(y) + BigInt(ulps));

/**
 * The browser's answers to the inside's transcendental functions (TAPE.math: [argument, answer] by function), less those
 * this engine gives too: what is kept is only where Chrome and Node part (Sun 13 Dec 2026, one cell: a tenth of
 * Math.exp's arguments, a sixth of Math.log10's, none of Math.hypot's). Each is kept as [argument, ulps]: how many
 * representable doubles the browser's answer is from this engine's (one, or two: 50 of 32,016 in the Jets' cell), which
 * the replay adds to its own; where the two are of another sign or not finite, as [argument, the answer, 1].
 * Returns { math, asked, kept, engine }.
 */
export function mathDiffs(math = {}) {
  const out = {}, asked = {};
  let kept = 0;
  for (const [name, pairs] of Object.entries(math)) {
    asked[name] = pairs.length;
    const f = Math[name], keep2 = [];
    for (const [k, v] of pairs) {
      const args = k.split(',').map((x) => (x === '-0' ? -0 : Number(x))), r = back(v, { ref() {}, fn() {}, door() {} }), y = f(...args);
      if (Object.is(y, r)) continue;
      const d = Number.isFinite(y) && Number.isFinite(r) && Math.sign(y) === Math.sign(r) && y !== 0 && r !== 0 ? bitsOf(r) - bitsOf(y) : null;
      keep2.push(d !== null && d >= -1000n && d <= 1000n ? [k, Number(d)] : [k, v, 1]);
    }
    if (keep2.length) { out[name] = keep2; kept += keep2.length; }
  }
  return { math: out, asked, kept, engine: `node ${process.versions.node}, V8 ${process.versions.v8}` };
}

// ------------------------------------------------------------------------------------------------ naming entries

const short = (s, n = 160) => (s === undefined ? 'nothing' : s.length > n ? `${s.slice(0, n)}…` : s);

/** What stands at a place one value has and the other not (firstPart). */
const NONE = Object.freeze({ none: true });
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Where two kept values (plain JSON: what keep() makes) first part, key by key: { path: ['spatial', 'centerBlurRatio'],
 * was, is } with the two values at that place (NONE where one has nothing there), or null where they are one text.
 * Objects by their keys (A's order, then B's), arrays by index; two objects with the same keys and values in another
 * order part at their own place, `order` set (the order is the text's: an episode's keys are on the wire in it).
 */
export function firstPart(a, b, at = []) {
  const oa = a !== null && typeof a === 'object', ob = b !== null && typeof b === 'object';
  if (oa && ob && Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a)) {
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (i >= a.length || i >= b.length) return { path: [...at, i], was: i < a.length ? a[i] : NONE, is: i < b.length ? b[i] : NONE };
        const d = firstPart(a[i], b[i], [...at, i]);
        if (d) return d;
      }
      return null;
    }
    const ka = Object.keys(a), kb = Object.keys(b);
    for (const k of [...new Set([...ka, ...kb])]) {
      if (!own(a, k) || !own(b, k)) return { path: [...at, k], was: own(a, k) ? a[k] : NONE, is: own(b, k) ? b[k] : NONE };
      const d = firstPart(a[k], b[k], [...at, k]);
      if (d) return d;
    }
    if (ka.join('\u0000') !== kb.join('\u0000')) return { path: at, was: `the keys in the order ${ka.join(', ')}`, is: `the keys in the order ${kb.join(', ')}`, order: true };
    return null;
  }
  if (a === b || (a !== undefined && b !== undefined && text(a) === text(b))) return null;
  return { path: at, was: a === undefined ? NONE : a, is: b === undefined ? NONE : b };
}

/** A place firstPart gives, in words: `skipEvents[2].ms`, `[1]` (the second argument), or '' (the value whole). */
export const pathText = (p) => p.map((k, i) => (typeof k === 'number' ? `[${k}]` : `${i ? '.' : ''}${k}`)).join('');

/**
 * Two values where they part, as two texts to print: each value as its JSON (a string quoted, so that "1" and 1 are told
 * apart; `nothing` where one has none), and two long texts each cut around the first letter at which they differ, with
 * how far in that is: a long text cut at its head would show two texts that are still alike.
 */
export function apart(was, is, n = 160) {
  const show = (v) => (v === NONE ? 'nothing' : typeof v === 'string' && v.startsWith('the keys in the order ') ? v : text(v));
  const a = show(was), b = show(is);
  if (a.length <= n && b.length <= n) return [a, b];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 40);
  const cut = (s) => `${from ? `…(from letter ${from}) ` : ''}${s.slice(from, from + n)}${s.length > from + n ? '…' : ''}`;
  return [cut(a), cut(b)];
}
/** An entry in words, with the tape's names. */
export function describe(e, foot = {}) {
  if (!e) return 'nothing';
  const names = foot.names || {}, fnNames = foot.fnNames || {};
  const ref = (i) => (names[i] ? names[i].as : `#${i}`);
  switch (e.k) {
    case 'in': return e.w ? `${e.w}${e.g ? '' : '(…)'}` : e.f !== undefined ? `the inside's function ${e.f} (${fnNames[e.f] || '?'}) called` : `the page's promise ${e.p} (${ref(e.p)}) settled`;
    case 'out': return `${ref(e.i)}(…) asked`;
    case 'get': return `${ref(e.i)}.${e.p} read`;
    case 'set': return `${ref(e.i)}.${e.p} written`;
    case 'has': return `"${e.p}" in ${ref(e.i)}`;
    case 'keys': return `the keys of ${ref(e.i)}`;
    case 'del': return `${ref(e.i)}.${e.p} deleted`;
    case 'new': return `new ${ref(e.i)}(…)`;
    default: return `an entry ${e.k}`;
  }
}

// ------------------------------------------------------------------------------------------------ the replay's modules

const HOOKS = {
  on: false, trees: new Map(), env: pathToFileURL(path.join(SHIMS, 'replay-env.js')).href, gl: pathToFileURL(path.join(SHIMS, 'replay-gl.js')).href,
  math: pathToFileURL(path.join(SHIMS, 'replay-math.js')).href,
};
const bare = (url) => url.split('?')[0].split('#')[0];
const treeOf = (url) => { const u = bare(url); for (const [base, t] of HOOKS.trees) if (u.startsWith(base)) return t; return null; };

/** The module hooks of the replay: a tree's fidelity.js gets the replay's GL pipe, its logger files the replay's globals. */
function hook() {
  if (HOOKS.on) return;
  HOOKS.on = true;
  module.registerHooks({
    resolve(spec, ctx, next) {
      const parent = ctx.parentURL || '', tree = parent && treeOf(parent);
      if (!tree || !(spec.startsWith('./') || spec.startsWith('../'))) return next(spec, ctx);
      const q = parent.includes('?') ? parent.slice(parent.indexOf('?')) : '';
      if (spec === './fidelity-gl.js' && bare(parent).endsWith('/fidelity.js')) {
        // Match out-fidelity-gl.js. Keep this revision's constants (including
        // CADENCE_BURST_LEN where present) and replace only the GL factory.
        const real = new URL(spec, parent).href + q;
        const source = `export * from ${JSON.stringify(real)}; export { createFidelityGL } from ${JSON.stringify(HOOKS.gl)};`;
        return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
      }
      // (a file outside src/ that the page imports and the tree lacks, a copy of its src/ alone: this tree's, lentFor)
      const lent = tree.lent.size ? tree.lent.get(new URL(spec, bare(parent)).href) : undefined;
      if (lent) return { url: lent, shortCircuit: true };
      const r = next(spec, ctx);
      return treeOf(r.url) === tree ? { ...r, url: bare(r.url) + q } : r;
    },
    load(url, ctx, next) {
      const r = next(url, ctx), tree = treeOf(url);
      if (!tree) return r;
      const rel = bare(url).slice(tree.base.length);
      if (!tree.inside.has(rel)) return r;
      return { ...r, source: (ENV_FILES.includes(rel) ? envLine(HOOKS.env) : '') + mathLine(HOOKS.math) + String(r.source) };
    },
  });
}

let loads = 0;
const ROOTS = DOORS.filter((d) => !d.outside).map((d) => d.file);
/**
 * The meters of a tree as modules made anew for this replay: { factories: { sync, fid, lat, log, meters? }, configureEnv,
 * lent }. Every module, every time: the meters' own files keep caches of their own (src/chart.js and src/motifs.js keep
 * some), and modules kept from one tape's replay to the next gave answers the page had not (Sun 13 Dec 2026: 65 of the
 * 195 tapes of record, at fid.sampleGhosting; made anew, none). `lent`: the files outside src/ that the tree's page
 * imports and the tree lacks (a copy of its src/ alone), loaded from the tree this tool stands in (lentFor).
 */
export async function loadMeters(srcDir) {
  hook();
  const base = pathToFileURL(path.resolve(srcDir) + path.sep).href;
  if (!HOOKS.trees.has(base)) {
    const root = path.dirname(fs.realpathSync(path.resolve(srcDir))), lent = lentFor(root);
    HOOKS.trees.set(base, { base, inside: new Set(insideFiles(srcDir, ROOTS, ['fidelity-gl.js'])), lentFiles: lent,
      lent: new Map(lent.map((rel) => [pathToFileURL(path.join(root, rel)).href, pathToFileURL(path.join(ROOT, rel)).href])) });
  }
  const q = `?meter-tape=${++loads}`;
  const imp = (f) => import(base + f + q);
  const [V, F, L, K] = await Promise.all([imp('vsync.js'), imp('fidelity.js'), imp('latency.js'), imp('skip-log.js')]);
  const M = fs.existsSync(path.join(srcDir, 'meters.js')) ? await imp('meters.js') : null;
  const env = await import(HOOKS.env);
  return {
    factories: { sync: V.createSyncMonitor, fid: F.createFidelityTracker, lat: L.createLatencyMeter, log: K.createSkipLogger, ...(M ? { meters: M.createMeters } : {}) },
    configureEnv: env.configure,
    lent: HOOKS.trees.get(base).lentFiles,
  };
}

// ------------------------------------------------------------------------------------------------ the replay

/**
 * The page's wall clock (Date.now) as a tape's head says it was, from the page's clock `T`: `day + T` on a tape of the
 * first tool (before Mon 14 Dec 2026: no `wall` in its head), in whole milliseconds (`Math.floor(day + T)`) where the head
 * says `wall: 'ms'`. A browser gives Date.now in whole milliseconds, and the page's clock in fractions: on a tape where the
 * two are one clock, an episode's field moved from the one to the other (its `durationMs` from performance.now) gives the
 * same bytes and is not seen (the review of Mon 14 Dec 2026, S6a and S6b: 195 of 195 the same).
 */
export function wallOf(head) {
  const day = (head && head.day) || 0;
  return head && head.wall === 'ms' ? (T) => Math.floor(day + T) : (T) => day + T;
}

/** What ends a strict replay at its first difference (thrown through the inside, which may catch it: see `first`). */
const stop = () => Object.assign(new Error('meter-tape: the first difference ends a strict replay'), { meterTapeStop: true });
const isStop = (err) => !!(err && err.meterTapeStop);
const keyOf = (p) => (typeof p === 'symbol' ? `@@${p.description}` : String(p));

/**
 * One tape fed to one tree's meters.
 *   strict (the default)  every crossing as the tape has it, every answer the tape's: the first difference ends it
 *   webkit                the sync monitor is made as WebKit's (`late`), whatever browser the tape was recorded in. Its
 *                         answers are then not the tape's, and what the inside asks of the page may not be either: the
 *                         replay goes on by a fixed rule (an entry the inside does not ask for is passed over; one it
 *                         asks for that the tape has not got is answered `undefined`) and keeps every answer of the
 *                         inside and every difference in `log`, to be set beside another tree's replay of the same tape
 */
export class Replay {
  constructor(tape, meters, { webkit = false } = {}) {
    this.tape = tape; this.head = tape.head; this.foot = tape.foot; this.top = tape.top;
    this.meters = meters; this.webkit = webkit; this.lenient = webkit;
    this.names = tape.foot.names || {}; this.fnNames = tape.foot.fnNames || {};
    this.refs = new Map(); this.refId = new WeakMap(); this.promises = new Map();
    this.fns = new Map(); this.fnId = new WeakMap(); this.nextFn = 1;
    this.doors = new Map(); this.doorName = new WeakMap();
    this.frames = []; this.topAt = 0; this.T = 0; this.driving = false;
    this.first = null; this.compared = 0;
    this.log = this.lenient ? [] : null;
    const S = this;
    this.look = {
      door: (v) => S.doorName.get(v),
      ref: (v) => S.refId.get(v),
      fn: (v) => { let id = S.fnId.get(v); if (id === undefined) { id = S.nextFn++; S.fnId.set(v, id); S.fns.set(id, v); } return id; },
    };
    this.make = { ref: (i) => S.ref(i), fn: (i) => S.fns.get(i) ?? S.missingFn(i), door: (n) => (S.doors.get(n) || {}).wrapper };
  }

  kept(v) { return keep(v, this.look); }

  /** Where the replay is: the place of the entry open now, or of the one just made again. */
  place() { return this.frames.length ? this.frames[this.frames.length - 1].at : this.at || []; }

  /** A difference: the first ends a strict replay; a lenient one writes each in its log and goes on. */
  differ(e, what, was, is) {
    const where = [...this.frames.map((f) => f.e), ...(e && !this.frames.some((f) => f.e === e) ? [e] : [])];
    const d = {
      at: this.place(), t: this.T, entry: describe(e, this.foot), path: where.map((x) => describe(x, this.foot)),
      what, was: short(typeof was === 'string' ? was : text(was)), is: short(typeof is === 'string' ? is : text(is)),
    };
    if (this.lenient) { this.log.push(`! ${d.at.join('.')} ${d.entry}: ${what}: ${d.was} | ${d.is}`); return; }
    if (!this.first) this.first = d;
    throw stop();
  }

  /** Two kept values that must be one: where they part is named by its key (`the answer of fid.get(…), at spatial.x`). */
  same(e, what, was, is) {
    this.compared++;
    const a = text(was), b = text(is);
    if (a === b) return;
    const p = firstPart(was, is);
    if (!p) { this.differ(e, what, a, b); return; }
    const [x, y] = apart(p.was, p.is);
    this.differ(e, p.path.length ? `${what}, at ${pathText(p.path)}` : what, x, y);
  }

  missingFn(i) { this.differ(null, `the inside's function ${i} (${this.fnNames[i] || '?'}) was never handed out in the replay`, `function ${i}`, 'none'); return () => undefined; }

  /** The next entry the tape has where the replay is, which must be this one (lenient: the next such, or null). */
  expect(k, want) {
    if (this.first) throw stop();
    const f = this.frames[this.frames.length - 1], list = f ? (f.e.c || []) : this.top, at = f ? f.i : this.topAt;
    const fits = (e) => e && e.k === k && Object.entries(want).every(([key, v]) => e[key] === v);
    let j = at;
    if (!fits(list[j])) {
      if (!this.lenient) this.differ(f ? f.e : null, 'the inside did something else', list[j] ? describe(list[j], this.foot) : 'nothing more', describe({ k, ...want }, this.foot));
      while (j < list.length && !fits(list[j])) j++;
      if (j >= list.length) { this.differ(f ? f.e : null, 'the inside did what the tape has not got', 'nothing', describe({ k, ...want }, this.foot)); return null; }
      for (let s = at; s < j; s++) this.differ(f ? f.e : null, 'the tape has what the inside did not do', describe(list[s], this.foot), 'passed over');
    }
    if (f) f.i = j + 1; else this.topAt = j + 1;
    return list[j];
  }

  /** What the page answered, as a value again; or what it threw, thrown. (No entry: lenient, and nothing to give.) */
  answer(e) {
    if (!e) return undefined;
    if (e.x) throw Object.assign(new Error(e.x.m), { name: e.x.n });
    return back(e.r, this.make);
  }

  /** The entries the outside made inside one of its own (it called the inside while it answered), made again. */
  runKids(e) {
    if (!e || !e.c) return;
    const f = { e, i: 0, at: [...this.place(), 'c'] };
    this.frames.push(f);
    try {
      while (f.i < e.c.length) {
        const kid = e.c[f.i];
        f.i++;
        if (kid.k !== 'in') { this.differ(e, 'the outside made an entry that is not a call of the inside', describe(kid, this.foot), 'a call of the inside'); continue; }
        this.drive(kid, [...f.at, f.i - 1]);
      }
    } finally { this.frames.pop(); }
  }

  /** A reference of the tape's, as the inside is handed it: a proxy that answers from the tape. */
  ref(i) {
    if (this.refs.has(i)) return this.refs.get(i);
    const kind = (this.names[i] || {}).k || 'o', S = this;
    if (kind === 'p') {
      let ok, no;
      const p = new Promise((y, n) => { ok = y; no = n; });
      this.promises.set(i, { ok, no });
      this.refs.set(i, p); this.refId.set(p, i);
      return p;
    }
    const target = kind === 'f' ? function () {} : {};
    const proxy = new Proxy(target, {
      get(t, p) { return S.answer(S.expect('get', { i, p: keyOf(p) })); },
      set(t, p, x) { const e = S.expect('set', { i, p: keyOf(p) }); if (e) S.same(e, `what was written to ${keyOf(p)}`, e.a, S.kept(x)); return true; },
      has(t, p) { const e = S.expect('has', { i, p: keyOf(p) }); return e ? e.r : false; },
      ownKeys(t) {
        const e = S.expect('keys', { i }), keys = e ? e.r.slice() : [];
        for (const k of Reflect.ownKeys(t)) { const d = Reflect.getOwnPropertyDescriptor(t, k); if (d && !d.configurable && !keys.includes(k)) keys.push(k); }
        return keys;
      },
      deleteProperty(t, p) { const e = S.expect('del', { i, p: keyOf(p) }); return e ? e.r : true; },
      apply(t, self, args) {
        const e = S.expect('out', { i });
        if (!e) return undefined;
        S.same(e, `what ${describe(e, S.foot)} was asked on`, e.o === undefined ? { $: 'u' } : e.o, self !== undefined && self !== globalThis ? S.kept(self) : { $: 'u' });
        S.same(e, `the arguments of ${describe(e, S.foot)}`, e.a, args.map((x) => S.kept(x)));
        S.runKids(e);
        return S.answer(e);
      },
      construct(t, args) {
        const e = S.expect('new', { i });
        if (!e) return {};
        S.same(e, `the arguments of ${describe(e, S.foot)}`, e.a, args.map((x) => S.kept(x)));
        S.runKids(e);
        return S.answer(e);
      },
    });
    this.refs.set(i, proxy); this.refId.set(proxy, i);
    return proxy;
  }

  /**
   * The browser's answer to the inside's Math.<name>(...a) (replay-math.js): the tape keeps it where it is not this
   * engine's own (mathDiffs); elsewhere this engine's is the browser's.
   */
  math(name, a, f) {
    if (!this.mathTables) this.mathTables = {};
    let t = this.mathTables[name];
    if (!t) t = this.mathTables[name] = new Map(((this.foot.math || {})[name] || []).map(([k, v, whole]) => [k, whole ? { v: back(v, this.make) } : { d: v }]));
    if (!t.size) return f(...a);
    const got = t.get(argKey(a));
    return !got ? f(...a) : 'v' in got ? got.v : movedBy(f(...a), got.d);
  }

  /** A global of the logger's as the recording had it (replay-env.js). */
  global(k) {
    const shape = (this.head.env || {})[k];
    if (shape === undefined || shape === 'undefined') return undefined;
    if (shape === 'null') return null;
    return this.ref(k);
  }

  /** A door made: the inside's own object, and the replay's wrapper of it, through which the inside's own calls of it are checked. */
  register(name, real) {
    const S = this, w = {};
    for (const key of Object.keys(real)) {
      const desc = Object.getOwnPropertyDescriptor(real, key);
      const via = (f) => function (...args) {
        if (S.driving) { S.driving = false; return f.apply(real, args); }
        // (a call the inside made of a door: meters.js asking a meter. The tape has it inside the call it was made in)
        const e = S.expect('in', { w: `${name}.${key}` });
        if (!e) return f.apply(real, args);
        S.same(e, `the arguments of ${e.w}`, e.a || [], args.map((x) => S.kept(x)));
        const fr = { e, i: 0, at: [...S.place(), 'in'] };
        S.frames.push(fr);
        let r;
        try { r = f.apply(real, args); } finally { S.frames.pop(); }
        if (e.c && fr.i < e.c.length) S.differ(e, 'the tape has more inside this call', describe(e.c[fr.i], S.foot), 'nothing');
        S.answered(e, r);
        return r;
      };
      if ('value' in desc) {
        if (typeof desc.value === 'function') w[key] = via(desc.value);
        else Object.defineProperty(w, key, { enumerable: true, configurable: true, get: via(() => real[key]) });
      } else Object.defineProperty(w, key, { enumerable: desc.enumerable, configurable: true, get: desc.get ? via(desc.get) : undefined, set: desc.set ? (v) => { real[key] = v; } : undefined });
    }
    this.doors.set(name, { real, wrapper: w });
    this.doorName.set(w, name); this.doorName.set(real, name);
    return w;
  }

  /** An answer of the inside: set beside the tape's (strict), or written in the log (lenient). */
  answered(e, r) {
    const got = this.kept(r);
    if (this.lenient) {
      const t = text(got), other = t !== text(e.r);
      if (other) this.otherAnswers = (this.otherAnswers || 0) + 1;
      this.log.push(`${other ? '≠ ' : ''}${describe(e, this.foot)} → ${t}`);
      return;
    }
    this.same(e, `the answer of ${describe(e, this.foot)}`, e.r, got);
  }

  /** What an entry `in` calls: a door's maker or method, the inside's function, a promise's settling. */
  targetOf(e) {
    if (e.w && e.w.endsWith('()')) {
      const name = e.w.slice(0, -2), base = name.replace(/\d+$/, ''), make = this.meters.factories[base];
      if (!make) { this.differ(e, `this tree has no maker of the door ${base}`, e.w, 'none'); return () => undefined; }
      return (...args) => {
        if (base === 'sync' && this.webkit && args[0] && typeof args[0] === 'object') args[0] = { ...args[0], late: true };
        return this.register(name, make(...args));
      };
    }
    if (e.w) {
      const dot = e.w.indexOf('.'), name = e.w.slice(0, dot), key = e.w.slice(dot + 1), d = this.doors.get(name);
      if (!d) { this.differ(e, `the door ${name} was never made in the replay`, e.w, 'none'); return () => undefined; }
      if (e.g) return () => { this.driving = true; try { return d.wrapper[key]; } finally { this.driving = false; } };
      const m = d.wrapper[key];
      if (typeof m !== 'function') { this.differ(e, `the door ${name} has no method ${key} in this tree`, e.w, 'none'); return () => undefined; }
      return (...args) => { this.driving = true; try { return m(...args); } finally { this.driving = false; } };
    }
    if (e.f !== undefined) return this.fns.get(e.f) ?? this.missingFn(e.f);
    if (e.p !== undefined) {
      this.ref(e.p);
      const pr = this.promises.get(e.p);
      return (v) => (e.x ? pr.no(Object.assign(new Error(e.x.m), { name: e.x.n })) : pr.ok(v));
    }
    this.differ(e, 'an entry of the tape that calls nothing', JSON.stringify(e).slice(0, 80), '');
    return () => undefined;
  }

  /** An entry `in` made again: the call, what the inside does of the outside inside it, its answer. */
  drive(e, at) {
    const T0 = this.T;
    if (e.t !== undefined) this.T = e.t;
    try {
      const target = this.targetOf(e);
      const args = (e.a || []).map((x) => back(x, this.make));
      const f = { e, i: 0, at };
      this.frames.push(f);
      let r, threw = null;
      try { r = e.p !== undefined ? target(e.x ? undefined : args[0]) : target(...args); } catch (err) { if (isStop(err)) throw err; threw = err; } finally { this.frames.pop(); this.at = at; }
      if (e.c && f.i < e.c.length) this.differ(e, 'the tape has more inside this call: the inside did not do it', describe(e.c[f.i], this.foot), 'nothing');
      if (e.p !== undefined) return;
      if (e.x || threw) {
        const was = e.x ? `threw ${e.x.n}: ${e.x.m}` : 'answered', is = threw ? `threw ${threw.name}: ${threw.message}` : 'answered';
        if (was !== is) this.differ(e, `what ${describe(e, this.foot)} did`, was, is);
        else if (this.lenient) this.log.push(`${describe(e, this.foot)} ${is}`);
        return;
      }
      this.answered(e, r);
    } finally { this.T = T0; if (e.t !== undefined && !this.frames.length) this.T = e.t; }
  }

  /**
   * The whole tape: each entry of the top made again at its time, with the page's clock its. The wall clock is the
   * recording's: `day` and the page's clock, in whole milliseconds where the head says `wall: 'ms'` (wallOf).
   */
  async run() {
    const saved = { now: performance.now, dnow: Date.now };
    const wall = wallOf(this.head);
    globalThis.__meterTapeReplay = this;
    this.meters.configureEnv(this);
    performance.now = () => this.T;
    Date.now = () => wall(this.T);
    try {
      while (this.topAt < this.top.length && !this.first) {
        const e = this.top[this.topAt];
        this.topAt++;
        if (e.k !== 'in') {
          try { this.differ(e, 'the tape has, between the page\'s calls, an entry the inside did not make', describe(e, this.foot), 'nothing'); } catch (err) { if (isStop(err)) break; throw err; }
          continue;
        }
        try { this.drive(e, [this.topAt - 1]); } catch (err) {
          if (!isStop(err)) { this.lenient = false; try { this.differ(e, 'the replay failed', '', String((err && err.stack) || err).split('\n').slice(0, 3).join(' | ')); } catch { /* the first, kept */ } }
          break;
        }
        // (a promise of the page's settled: what the inside chained to it runs now, as it ran after it in the page)
        if (e.p !== undefined) await new Promise((r) => setImmediate(r));
      }
    } finally {
      performance.now = saved.now; Date.now = saved.dnow;
      if (globalThis.__meterTapeReplay === this) delete globalThis.__meterTapeReplay;
    }
    return { first: this.first, compared: this.compared, top: this.top.length, done: this.topAt, log: this.log, otherAnswers: this.otherAnswers || 0 };
  }

  /** The doors' own state at the end: the inside's objects asked outside the tape (what they ask of the page then is
   *  answered with nothing, and not counted as a difference). */
  end() {
    const d = (n) => (this.doors.get(n) || {}).real;
    const sync = d('sync'), fid = d('fid');
    const was = { lenient: this.lenient, log: this.log, first: this.first, frames: this.frames, topAt: this.topAt };
    this.lenient = true; this.log = []; this.first = null; this.frames = []; this.topAt = this.top.length;
    const ask = (f) => { try { return f(); } catch { return null; } };
    try {
      return {
        frames: ask(() => sync.frames()), skips: ask(() => sync.skips()), pops: ask(() => fid.pops()), grade: ask(() => fid.grade()),
        ghostFrames: ask(() => fid.get().ghost.ghostFrames),
      };
    } finally { Object.assign(this, was); }
  }
}

/**
 * A tape replayed through a tree's meters: { first, compared, top, done, log, end, lent }. The tree's modules are made
 * anew for it, with the replay already in place: what they compute as they are made (a constant of Math.exp) is made with
 * the browser's math too. `lent`: the files outside src/ the tree lacks, loaded from the tree this tool stands in
 * (loadMeters).
 */
export async function replay(tape, srcDir, opts = {}) {
  const r = new Replay(tape, null, opts);
  globalThis.__meterTapeReplay = r;
  try { r.meters = await loadMeters(srcDir); } catch (e) {
    if (globalThis.__meterTapeReplay === r) delete globalThis.__meterTapeReplay;
    if (r.first) return { first: r.first, compared: 0, top: tape.top.length, done: 0, log: r.log, end: null, lent: [] };
    throw e;
  }
  const out = await r.run();
  return { ...out, end: r.end(), lent: r.meters.lent };
}

/** Two lenient replays' logs (webkit), set beside each other: the first line that differs, or null. */
export function compareLogs(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return { at: i, was: short(a[i] === undefined ? 'nothing' : a[i], 300), is: short(b[i] === undefined ? 'nothing' : b[i], 300) };
  return null;
}

// ------------------------------------------------------------------------------------------------ what a replay runs

/**
 * What of each of `files` (paths from src/) a replay of each tape runs, by V8's block coverage: { [tape]: { [file]:
 * ranges } }, each range [from, to, count] in the file's own text (the replay's line before its first taken off). And
 * the first difference of any tape that does not replay clean ({ dirty: [[tape, first]] }).
 */
export async function coverageOf(tapes, srcDir, files) {      // tapes: [[name, file or tape]]
  const { Session } = await import('node:inspector/promises');
  const session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const base = pathToFileURL(path.resolve(srcDir) + path.sep).href, out = {}, dirty = [];
  const shift = (f) => (ENV_FILES.includes(f) ? envLine(HOOKS.env).length : 0) + mathLine(HOOKS.math).length;
  try {
    for (const [name, one] of tapes) {
      const tape = typeof one === 'string' ? readTape(one) : one;
      const r = await replay(tape, srcDir);       // (every module made anew: a constant a file makes as it is made is run by every tape)
      if (r.first) dirty.push([name, r.first]);
      const { result } = await session.post('Profiler.takePreciseCoverage');
      const per = {};
      for (const sc of result) {
        const rel = bare(sc.url).startsWith(base) ? bare(sc.url).slice(base.length) : null;
        if (!rel || !files.includes(rel)) continue;
        const d = shift(rel), ranges = per[rel] || (per[rel] = []);
        for (const fn of sc.functions) for (const rg of fn.ranges) ranges.push([rg.startOffset - d, rg.endOffset - d, rg.count]);
      }
      out[name] = per;
    }
  } finally {
    await session.post('Profiler.stopPreciseCoverage').catch(() => {});
    session.disconnect();
  }
  return { runs: out, dirty };
}

/**
 * How often a replay ran the text at `offset`, by its ranges: the innermost range that holds it says. (A file made anew
 * for each tape is in the coverage once a making, the makings before with nothing run: of ranges alike, the most.)
 */
export function countAt(ranges, offset) {
  let size = Infinity, most = 0;
  for (const [from, to, count] of ranges || []) {
    if (offset < from || offset >= to) continue;
    if (to - from < size) { size = to - from; most = count; } else if (to - from === size && count > most) most = count;
  }
  return most;
}
export const ranAt = (ranges, offset) => countAt(ranges, offset) > 0;

// ------------------------------------------------------------------------------------------------ two tapes

/**
 * The keys of a tape's foot that are the tool's books of the browser's Math (mathDiffs), not a crossing of the meters'
 * doors: which arguments the inside asked of Math.sin, exp, log10 … (`mathAsked`), the browser's answers kept where this
 * engine's part from them (`math`), and the engine they were kept against (`mathEngine`). They change where every entry
 * is the same: the inside asks Math of other arguments as its modules are made, or inside a call, and answers the same
 * (791c7f8 against 5aa81b8, both recorded on the mini, Mon 14 Dec 2026: every head and entry of 39 cells the same, and
 * `mathAsked` 15 more of Math.sin and Math.cos at 791c7f8, asked by code the take-outs between them removed); or the
 * recording's Node is another. A difference of these alone is a note, never a difference of the cell.
 */
export const MATH_BOOKS = Object.freeze(['math', 'mathAsked', 'mathEngine']);

/** A difference of the foot's Math books (MATH_BOOKS) in words: { key, what }. */
function mathNote(k, a = {}, b = {}) {
  if (k === 'mathEngine') return { key: k, what: `the Math kept against ${a || 'nothing'} and ${b || 'nothing'}` };
  const count = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
  const by = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].sort()
    .filter((f) => text((a || {})[f]) !== text((b || {})[f]))
    .map((f) => `${f} ${count((a || {})[f])} against ${count((b || {})[f])}`);
  return { key: k, what: k === 'mathAsked' ? `the arguments the inside asked of Math (${by.join(', ')})` : `the browser's answers kept where this engine's part (${by.join(', ')})` };
}

/**
 * The first place where two tapes differ (heads but for what says where they were made, entries, feet), or null: where
 * it is (`head`, the entry's place, `foot`), what differs, named by its key down to the value where the two part, and
 * the two texts there. A difference only of the foot's Math books (MATH_BOOKS) is no difference: each is pushed to
 * `notes` ({ key, what }), when given.
 */
export function compareTapes(A, B, { heads = true, notes = null } = {}) {
  const ignore = new Set(['commit', 'took', 'tree']);
  const named = (base, p) => (p.path.length ? `${base}, at ${pathText(p.path)}` : base);
  const shown = (p) => { const [was, is] = apart(p.was, p.is); return { was, is }; };
  if (heads) {
    for (const k of new Set([...Object.keys(A.head), ...Object.keys(B.head)])) {
      if (ignore.has(k)) continue;
      const p = firstPart(own(A.head, k) ? A.head[k] : undefined, own(B.head, k) ? B.head[k] : undefined);
      if (p) return { at: 'head', what: named(`the head's ${k}`, p), ...shown(p) };
    }
  }
  const walk = (a, b, at) => {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const x = a[i], y = b[i];
      if (!x || !y) return { at: [...at, i], what: 'one tape has an entry here and the other none', was: describe(x, A.foot), is: describe(y, B.foot) };
      const { c: cx, ...ex } = x, { c: cy, ...ey } = y;
      if (text(ex) !== text(ey)) {
        const keyDiff = [...new Set([...Object.keys(ex), ...Object.keys(ey)])].find((k) => text(ex[k]) !== text(ey[k]));
        const base = keyDiff === undefined ? 'the order of the entry\'s keys' : keyDiff === 'r' ? 'the answer' : keyDiff === 'a' ? 'the arguments' : `the entry's ${keyDiff}`;
        const p = keyDiff === undefined ? firstPart(ex, ey) : firstPart(ex[keyDiff], ey[keyDiff]);
        return { at: [...at, i], entry: describe(x, A.foot), what: p ? named(base, p) : base, ...(p ? shown(p) : { was: short(text(ex)), is: short(text(ey)) }) };
      }
      const d = walk(cx || [], cy || [], [...at, i]);
      if (d) return d;
    }
    return null;
  };
  const d = walk(A.top, B.top, []);
  if (d) return d;
  for (const k of new Set([...Object.keys(A.foot), ...Object.keys(B.foot)])) {
    const x = own(A.foot, k) ? A.foot[k] : undefined, y = own(B.foot, k) ? B.foot[k] : undefined;
    if (text(x) === text(y)) continue;
    if (MATH_BOOKS.includes(k)) { if (notes) notes.push(mathNote(k, x, y)); continue; }
    const p = firstPart(x, y) || { path: [], was: x, is: y };
    return { at: 'foot', what: named(`the foot's ${k}`, p), ...shown(p) };
  }
  return null;
}

/**
 * The machine a recording is made on, as its tape's head says it (Mon 14 Dec 2026): the system, the processor, and the
 * graphics card as the browser names it (`gpu`, its WebGL renderer, read before golden frames' card stands in for it). A
 * tape is the machine's and the browser's as well as the page's: a recording made on the mini parted from one of the same
 * commit made on the M5 in 39 of 39 desktop cells (the browser's version and hints, and in 15 cells the pixels the GPU
 * gives the fidelity tracker, and all it makes of them). No host name, no address, no serial.
 */
export function machineOf(gpu = null) {
  const cpus = os.cpus();
  return { os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: (cpus[0] && cpus[0].model) || '?', ...(gpu ? { gpu } : {}) };
}

/**
 * Why two tapes may not be set beside each other, or null: their browsers differ, or their machines (heads' `machine`),
 * or one says its machine and the other, a tape of the first tool, does not. Two tapes that both say none are judged by
 * their browsers alone.
 */
export function apartMachines(a, b) {
  if (text(a.browser) !== text(b.browser)) return `they were recorded with two browsers (${a.browser} and ${b.browser})`;
  const ma = a.machine, mb = b.machine;
  if (ma === undefined && mb === undefined) return null;
  if (ma === undefined || mb === undefined) return `${ma === undefined ? 'A' : 'B'} does not say which machine recorded it (a tape of the tool before Mon 14 Dec 2026), and ${ma === undefined ? 'B' : 'A'} was recorded on ${text(ma === undefined ? mb : ma)}`;
  const p = firstPart(ma, mb);
  return p ? `they were recorded on two machines (${pathText(p.path) || 'machine'}: ${apart(p.was, p.is).join(' and ')})` : null;
}

/** A tape's head alone (its first line). */
export function readHead(file) {
  const raw = fs.readFileSync(file);
  const body = (raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw).toString('utf8');
  const head = JSON.parse(body.slice(0, body.indexOf('\n') < 0 ? body.length : body.indexOf('\n')));
  if (head.tool !== 'meter-tape') throw new Error(`${file}: not a tape of the meters`);
  return head;
}

export const tmpDir = (tag) => fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `meter-tape-${tag}-`));

// ------------------------------------------------------------------------------------------------ the scripted host

/**
 * A tape recorded in Node, with no browser: the page's own host of the meters (src/page-fidelity.js, createPageFidelity)
 * on stand-ins for the page, in a shimmed copy at `dir` (installShims), driven by a script through 175 frames on a
 * clock the script steps: a drag under the shutter, a faster one, a step of quality, late frames and late handovers, a
 * stretch with no shutter, looks at the picture, a rest, two episodes flushed. (The steps architect's trial of Sun 13 Dec
 * 2026, design/meters-steps/tape_try.mjs, made a function.) The logger's timers run on that clock, and the browser's
 * random numbers are the script's, so two runs give one tape. Returns { head, lines, foot } (writeTape), and `lent`: the
 * files outside src/ that its page imports and the copy lacked (a copy of src/ alone, as the tests make one), put into
 * it from the tree this tool stands in (lentFor).
 */
export async function recordScripted(dir, { seed = 7 } = {}) {
  const src = path.join(dir, 'src'), lent = lentFor(dir);
  for (const rel of lent) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel)); }
  let T = 20000;
  const DAY = Date.UTC(2026, 11, 13, 12), timers = new Map();
  let nextTimer = 1, rnd = seed >>> 0;
  const saved = { now: performance.now, dnow: Date.now, st: globalThis.setTimeout, ct: globalThis.clearTimeout, si: globalThis.setInterval, ci: globalThis.clearInterval, uuid: Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID') };
  const later = (cb, ms, every, a) => { const id = nextTimer++; timers.set(id, { at: T + Math.max(every ? 1 : 0, Number(ms) || 0), cb, a, every: every ? Math.max(1, Number(ms) || 0) : 0 }); return id; };
  globalThis.setTimeout = (cb, ms, ...a) => later(cb, ms, false, a);
  globalThis.setInterval = (cb, ms, ...a) => later(cb, ms, true, a);
  globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
  performance.now = () => T;
  Date.now = () => Math.floor(DAY + T);                         // (whole milliseconds, as a browser gives it: wallOf)
  Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, writable: true, value: () => {
    const h = [];
    for (let i = 0; i < 4; i++) { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; h.push(rnd.toString(16).padStart(8, '0')); }
    const s = h.join('');
    return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
  } });
  /** The clock moved on by ms, the timers that fall due run at their times (as tools/lib/frames.mjs, steppedClock). */
  const advance = (ms) => {
    const end = T + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null;
      for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      T = Math.max(T, t.at);
      if (t.every) t.at += t.every; else timers.delete(id);
      t.cb(...t.a);
    }
    T = end;
  };
  try {
    const base = pathToFileURL(src + path.sep).href;
    const REC = await import(base + 'meter-tape-rec.js');
    const { createPageFidelity } = await import(base + 'page-fidelity.js');
    const { createCameraAccumulator } = await import(base + (fs.existsSync(path.join(src, 'camera-accumulator.js')) ? 'camera-accumulator.js' : 'page-loop.js'));
    const { createPageState } = await import(base + 'page-state.js');
    const P = { path: '2d', blur: null, scale: 1, moving: false, holding: false };
    const el = (w, h) => ({ width: w, height: h, clientWidth: w / 2, clientHeight: h / 2, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: w / 2, height: h / 2 }), parentElement: { dataset: {}, querySelector: () => null } });
    const c2El = el(1800, 1400), c3El = el(800, 800);
    const disc = {
      rect: () => ({ left: 0, top: 0, width: 900, height: 700 }), Rpx: () => 330, scaleE: 120, cellScale: 1,
      moving: () => P.moving, holding: () => P.holding, renderPath: () => P.path,
      blurInfo: () => (P.blur
        ? { blurActive: true, blurTaps: P.blur.taps, effectiveTaps: P.blur.taps, blurPasses: P.blur.passes, blurSteps: P.blur.steps, blurJitter: false, drewCones: true, drsScale: P.scale }
        : { blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false, drsScale: P.scale, pxPerCss: 0 }),
      lodInfo: () => ({ ...disc.blurInfo(), patScale: 1 }),
      lodState: () => ({ reduced: P.scale < 0.985, scale: P.scale, ppt: +(1 / P.scale).toFixed(3), drsTier: P.scale < 1 ? 1 : 0, coarseCollar: false, domainStretched: false, reprojected: false, renderPath: P.path, source: P.scale < 0.985 ? 'drs' : 'full' }),
      marksShown: () => ({ off: true }), names: () => [], commaStats: () => ({ maxSpanFrac: 0 }),
      wheelKind: () => '', getGpuMetrics: () => null, isGlActive: () => false, clearGlFrameDrawn() {},
    };
    const fstate = { didMove: false, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, keepMoving: false, animating: false, fluidRunning: false, fluidShutNow: false, drewNonFluid2: false, drewPattern2: false, drewSurface3: false, notifiedSurface3: false, consumedInputSeq: 0, hasConsumedInputSeq: false };
    const lodGov = { drsTier: 0, justRestored: false, velEma: 0 };
    let frameDraws = 0;
    // (the page's state: its rows' first values, but for a flat surface in the plane, and an address)
    const page = createPageState();
    Object.assign(page.view, { m: { kind: 'E', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, riemannView: null });
    page.hand.lastWheelAt = -1e9;
    page.layout.addrLast = 's=2222&p=chain';
    const pf = createPageFidelity({
      page,
      rootEl: { classList: { contains: () => false, add() {}, remove() {}, toggle() {} } },
      fpsBtn: null, fpsHideBtn: null, fpsCanvas: null, c2El, c3El, isDark: () => false,
      getPrint: () => ({ kind: 'chain' }),
      getDisc: () => disc,
      getFluid: () => ({ hasDomain: () => false, isActive: () => false, isPainting: () => false, isRunning: () => false, stats: () => null, painted: () => null, getMode: () => '', getJetsLook: () => '' }),
      getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1 }),
      getStage: () => ({ ok: false, loopState: () => ({ wantTick: false, animating: false }), meshStats: () => null }),
      getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => null, playSummary: () => null }),
      getFluidInitStats: () => null, getFstate: () => fstate, getLodGov: () => lodGov,
      getSlideSettleFrames: () => 0, decSlideSettleFrames() {},
      getFrameDrawCount: () => frameDraws, getLastFrameBlurred: () => !!P.blur,
      isShown2: () => true, isShown3: () => false,
      fluidy: () => false, activeChart: () => 'plane', isRosette: () => false,
      getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }), fitMain() {}, request() {},
    });
    const { skipLog, idleSleepCtrl } = pf.initTelemetry({
      app: 'orbiflow', search: '?skiplog=off', hash: '',
      perf: { summary: () => ({ stages: { 'disc.draw': { n: 10, mean: 2.4, p95: 3.1, max: 4.0 } } }), ring: () => [] },
      loop: { setPaused() {} }, cardsEl: null, getCatalogOpenSnap: () => null, handAt: () => -1e9,
      getUiFlags: () => ({ mainTab: 'pattern', marksOn: false, full: false, visc: 0, multiscale: false }),
      onSleep() {}, onWake() {},
    });
    // (a look at the picture, as the probe hands it over: 32 x 32, stripes `ink` wide on a light ground)
    const look = (ink, shift) => {
      const px = new Uint8ClampedArray(32 * 32 * 4);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const on = ((x + shift) % 8) < ink, o = 4 * (y * 32 + x);
        px[o] = on ? 30 : 236; px[o + 1] = on ? 60 : 232; px[o + 2] = on ? 140 : 224; px[o + 3] = 255;
      }
      return px;
    };
    const camAcc = createCameraAccumulator(), sync = pf.syncMon, fid = pf.fidelity;
    let serialNow = -1, frames = 0;
    const beat = ({ stepPx = 0, blur = null, scale = 1, dt = 1000 / 60, late = 1.1, work = 3.2 }) => {
      advance(dt);
      const t = T;
      sync.clock(t, 0);
      if (serialNow >= 0) sync.handed(t, late);
      P.blur = blur; P.scale = scale; P.path = blur ? '2d-blur' : '2d'; P.moving = stepPx > 0; P.holding = stepPx > 0;
      fstate.didMove = stepPx > 0; fstate.keepMoving = stepPx > 0; fstate.animating = stepPx > 0; fstate.drewNonFluid2 = true;
      fstate.restSnap = stepPx === 0 && frames > 0 && frames < 3;
      if (stepPx > 0) camAcc.addE([1, 0, stepPx / disc.scaleE, 0], true);
      frameDraws++; frames++;
      pf.afterFrameFidelity({ t, dtSec: dt / 1000, pace: { hz: 60, div: 1, stepSec: 1 / 60 } }, { blurNow: !!blur, activeDraw: stepPx > 0 || fstate.restSnap, camAcc, cameraSnap: {} });
      serialNow = sync.cursor().serial;
      T += work;
      sync.ended(serialNow, T);
      T -= work;
    };
    const meta = (stepPx, extra = {}) => ({ source: 'chain', renderPath: P.path, moving: stepPx > 0, blurActive: !!P.blur, drsScale: P.scale, ppt: +(1 / P.scale).toFixed(3), discMask: null, isHyperbolicDisc: false, isUhPlane: false, isCircularOrRosette: false, stepPx, zooming: false, sliding: false, t: T, flipY: false, ...extra });
    const even = { taps: 16, passes: 2, steps: 1 }, tent = { taps: 32, passes: 2, steps: 2 };
    advance(1500);                                                 // (past the meter's first second, in which it counts nothing)
    for (let i = 0; i < 40; i++) { beat({ stepPx: 14, blur: even }); if (i % 6 === 5) fid.sampleCanvasPixels(look(2, i), 32, 32, meta(14)); }
    for (let i = 0; i < 15; i++) { beat({ stepPx: 30, blur: tent, dt: i === 9 || i === 10 ? 33.4 : 1000 / 60 }); if (i % 6 === 5) fid.sampleCanvasPixels(look(2, i), 32, 32, meta(30)); }
    for (let i = 0; i < 25; i++) { beat({ stepPx: 30, blur: tent, scale: 0.75, late: i === 12 ? 13.5 : i === 16 ? 9 : 1.1, work: i === 20 ? 24 : 3.2 }); if (i === 0 || i % 6 === 5) fid.sampleCanvasPixels(look(i === 0 ? 4 : 2, i), 32, 32, meta(30, i === 0 ? { drsChanged: true, lodChanged: true } : {})); }
    skipLog.flush('marker');
    // A covered step no longer earns a ghost grade. Slow the unexposed
    // pan before it stops to exercise both severe and mild ghosting.
    for (let i = 0; i < 38; i++) beat({ stepPx: 30 });
    for (let i = 0; i < 2; i++) beat({ stepPx: 3.6 });
    for (let i = 0; i < 4; i++) beat({ stepPx: 0 });
    pf.endStreak('pattern');
    advance(700);
    for (let i = 0; i < 26; i++) beat({ stepPx: 14, blur: even, dt: i === 14 ? 50.1 : 1000 / 60 });
    pf.endStreak('pattern');
    for (let i = 0; i < 20; i++) beat({ stepPx: 0, dt: 1000 / 60 });
    advance(9000);                                                 // (the logger's own timers: an idle flush, a visit)
    skipLog.flush('marker');
    skipLog.list();                                                // (every episode whole, those of its own timers too)
    sync.stats(); fid.get();
    idleSleepCtrl?.destroy?.();
    skipLog.close();
    const TAPE = REC.TAPE, st = TAPE.state();
    const lines = TAPE.take().split('\n').filter(Boolean);
    const head = { tool: 'meter-tape', version: TAPE_VERSION, cell: 'scripted', class: 'node', device: 'none', browser: `node ${process.version}`, machine: machineOf(), day: DAY, wall: 'ms', env: st.env, plants: [], frames };
    const m = mathDiffs(st.math);
    const foot = { names: st.names, fnNames: st.fnNames, math: m.math, mathAsked: m.asked, mathEngine: m.engine, orphans: st.orphans, open: st.open, refs: st.refs, fns: st.fns };
    return { head, lines, foot, lent };
  } finally {
    performance.now = saved.now; Date.now = saved.dnow;
    globalThis.setTimeout = saved.st; globalThis.clearTimeout = saved.ct; globalThis.setInterval = saved.si; globalThis.clearInterval = saved.ci;
    if (saved.uuid) Object.defineProperty(globalThis.crypto, 'randomUUID', saved.uuid); else delete globalThis.crypto.randomUUID;
  }
}

// ------------------------------------------------------------------------------------------------ in the page

/**
 * The plants, and what else the tape owns, put into the page after golden frames' stepped clock (tools/lib/frames.mjs)
 * and before the page's own scripts. `from`: the step of the cell from which drawn frames are counted (golden frames'
 * SETTLE: the motion's own part). `plants`: [{ kind, at, ms }], each at the `at`th frame the page draws from then on:
 *   beat       the next frame's time comes `ms` after its refresh, as WebKit gives a frame the moment it began with it
 *              (src/rhythm.js: on his iPad, beats begun 4 to 13 ms late); the frame after is on its refresh again
 *   handover   the frame's handover task runs `ms` late: the clock is moved on by ms before it (a frame handed over
 *              late, the drawing after it late as well)
 *   draw       the frame's end task runs `ms` late: its drawing took that long; the next beat is missed, and the clock
 *              stands until it has caught up
 *   episode    before the next step, the logger is asked for an episode (`window.orbiflow.skipLog.flush('marker')`, as
 *              the tool asks for the cell's last), once the page has drawn `at` frames or more
 * The clock stays the stepped clock's: a plant moves performance.now and Date.now on within a frame, and the next frame
 * is again on the beat (or one late), never before a time the page has read. `own`: the build's stamp (one name and one
 * time for every build, so that two builds of a commit tape alike) and the browser's high-entropy hints (answered at
 * once with what the browser gave beforehand: its own answer comes from its other process, at no fixed frame), its
 * chance (Math.random, crypto's random values and ids: one seeded sequence, so that the logger's ids are the same), and
 * its long tasks (an observer of them alone is told of none: on the stepped clock a long task is the machine's), the
 * CPU's pressure (an observer of it is told of none, and never begun), the logger's ResizeObserver (it tells of no
 * resize: meter-tape-env.js), and the window's resize (the page is told of none).
 */
export function tapePage({ from = 120, plants = [], hints = null, build = { id: 'meter-tape', ts: '2026-12-12T18:00:00.000Z', mark: '' } } = {}) {
  for (const [k, v] of [['__ORBIFLOW_BUILD__', build.id], ['__ORBIFLOW_BUILD_TS__', build.ts], ['__ORBIFLOW_BUILD_MARK__', build.mark]]) {
    Object.defineProperty(window, k, { configurable: false, enumerable: true, get: () => v, set: () => {} });
  }
  if (hints && typeof NavigatorUAData !== 'undefined' && NavigatorUAData.prototype.getHighEntropyValues) {
    NavigatorUAData.prototype.getHighEntropyValues = function () { return Promise.resolve(JSON.parse(JSON.stringify(hints))); };
  }
  // (a task that took long is the machine's, on the stepped clock: an observer of long tasks alone is told of none, as on
  // a machine that has none. The logger watches them: src/skip-log.js, episodeLongTasks)
  if (typeof PerformanceObserver === 'function') {
    const observe = PerformanceObserver.prototype.observe;
    PerformanceObserver.prototype.observe = function (o) {
      const types = [o && o.type, ...((o && o.entryTypes) || [])].filter(Boolean);
      if (types.length && types.every((t) => t === 'longtask')) return undefined;
      return observe.call(this, o);
    };
  }
  // (the CPU's pressure is the machine's, as a long task is: an observer of it is told of none, as on a machine whose
  // pressure never changes, and is never begun: the promise observe() gives never settles, for one settled at once
  // settles among the inside's own first tasks, in an order a replay does not make again (every tape parted there,
  // Tue 15 Dec 2026). The logger watches it since 0032d7e2 (src/load-context.js, made by src/skip-log.js), and two
  // recordings of one build parted at its records, their times and their places among the page's tasks: 41 of 42
  // desktop cells. Its timer's numbers are the logger's own: meter-tape-env.js)
  if (typeof PressureObserver === 'function') {
    PressureObserver.prototype.observe = function () { return new Promise(() => {}); };
    PressureObserver.prototype.takeRecords = function () { return []; };
  }
  // (the logger's ResizeObserver tells of no resize: meter-tape-env.js says why. Nor is the page told of a resize of its
  // window: in a cell the window keeps its size, and the browser of a phone's class tells of one as its viewport settles,
  // at no fixed place among the page's first tasks, and in some runs not at all: two recordings of a cell parted there,
  // 10 of 39 in the phone's class, Sun 13 Dec 2026. The page then paints its meter, and the logger forgets a rect)
  window.__meterTapeQuietResize = true;
  window.addEventListener('resize', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  // (the browser's chance, one sequence for every run: the logger names its device, its visit and each episode by it)
  let seed = 0x6d65746e;
  const next = () => { seed = (seed + 0x6d2b79f5) >>> 0; let x = seed; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0); };
  Math.random = () => next() / 4294967296;
  if (typeof Crypto !== 'undefined') {
    Crypto.prototype.getRandomValues = function (a) { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) b[i] = next() & 255; return a; };
    Crypto.prototype.randomUUID = function () {
      const h = Array.from({ length: 4 }, () => next().toString(16).padStart(8, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[next() & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
    };
  }
  const S = window.__step;
  // (the wall clock in whole milliseconds, as a browser gives it, beside the page's clock in fractions: two clocks, so
  // that an episode's field taken from the one where it was the other's is seen. The head says so, `wall: 'ms'`, and the
  // replay keeps the same clock: wallOf)
  const basePerf = performance.now, day = Date.now() - basePerf();
  const P = (window.__meterTapePlants = { off: 0, floor: 0, hold: false, holdNext: false, late: 0, lateNext: 0, drawn: 0, step: -1, fired: [], episodes: [], day, wall: 'ms' });
  performance.now = () => Math.max(basePerf() + P.off, P.floor);
  Date.now = () => Math.floor(day + performance.now());
  const rawRaf = window.requestAnimationFrame, rawCancel = window.cancelAnimationFrame, live = new Map();
  let ids = 1 << 24, inRaf = false, inFlush = false;
  window.requestAnimationFrame = (cb) => {
    const id = ids++;
    const run = (t) => {
      if (P.hold) { live.set(id, rawRaf(run)); return; }
      live.delete(id);
      if (P.late) { t += P.late; P.floor = Math.max(P.floor, t); }
      inRaf = true;
      try { cb(t); } finally { inRaf = false; }
    };
    live.set(id, rawRaf(run));
    return id;
  };
  window.cancelAnimationFrame = (id) => { if (live.has(id)) { rawCancel(live.get(id)); live.delete(id); } else rawCancel(id); };
  const due = (kind) => plants.findIndex((p, i) => p.kind === kind && p.at === P.drawn && !P.fired.includes(i));
  if (window.scheduler && typeof scheduler.postTask === 'function') {
    const post0 = scheduler.postTask.bind(scheduler);
    // (a task posted from a frame of the page's is its handover (src/ahead.js); one posted while that runs, its end (src/vsync.js, createFrameEndClock))
    scheduler.postTask = (fn, o) => {
      const kind = inRaf ? 'flush' : inFlush ? 'end' : '';
      return post0(() => {
        if (kind === 'flush') {
          if (P.step >= from) P.drawn++;
          const h = due('handover'); if (h >= 0) { P.off += plants[h].ms; P.fired.push(h); }
          const b = due('beat'); if (b >= 0) { P.lateNext = plants[b].ms; P.fired.push(b); }
          inFlush = true;
          try { return fn(); } finally { inFlush = false; }
        }
        if (kind === 'end') { const d = due('draw'); if (d >= 0) { P.off += plants[d].ms; P.holdNext = true; P.fired.push(d); } }
        return fn();
      }, o);
    };
  }
  const frame0 = S.frame;
  S.frame = async (act) => {
    P.step++;
    P.floor = Math.max(P.floor, basePerf() + P.off); P.off = 0;
    P.hold = P.holdNext; P.holdNext = false;
    P.late = P.lateNext; P.lateNext = 0;
    // (an episode asked for between two frames, as the tool asks for the cell's last: the logger's own visit episode, at
    // the motion's first step, holds nothing, and the episode after this one counts "since the episode before" from it)
    const ep = plants.findIndex((p, i) => p.kind === 'episode' && P.drawn >= p.at && !P.fired.includes(i));
    if (ep >= 0) {
      P.fired.push(ep);
      try { P.episodes.push(!!window.orbiflow.skipLog.flush('marker')); } catch (e) { P.episodes.push(String((e && e.message) || e)); }
    }
    return frame0(act);
  };
}

/**
 * The plants of a recording (spec-meters.md, lane T): a late beat; handovers 4, 9 and 14 ms late; a 22 ms drawing. And,
 * since Mon 14 Dec 2026 (the reviews' findings), more kinds of late beat and an episode in the middle:
 *   - three beats on end begun 4, 9 and 13 ms late, as WebKit gives them (his iPad's, src/rhythm.js): steps of 20.7,
 *     21.7 and 20.7 ms, one within a millisecond of the next; under WebKit's rule (--webkit) the rhythm gives way to
 *     each by its FOLLOW, and a spoiled own-time count (own < 2) or FOLLOW of 0.5 books them otherwise. The one late beat
 *     of 7 ms moved no answer of any rule of rhythm.js;
 *   - a beat 6 ms late: 22.7 ms after the one before, past the account's loss of a step (22.0 ms) and short of the
 *     clock's slip (23.3 ms): a loss booked without a slip, which no other plant makes (a late beat counted on time);
 *   - an episode asked for once 26 frames are drawn (the second look of Mon 14 Dec 2026, must 2): the logger's own visit
 *     episode comes at the motion's first step and holds nothing, so without it the cell's last episode counted "since
 *     the episode before" from nothing, and a count not moved on at a flush was the same either way;
 *   - six beats on end begun 2.2, 5.1, 7.3, 10.2, 12.4 and 15.3 ms late (his iPad's page that is full: beats 18.9 and
 *     19.6 ms apart in turn, src/rhythm.js's head), then one on its refresh: under WebKit's rule the fourth like step makes
 *     the rhythm keep the beats' own time (own >= 3: OWN_TIME, SAME), which the three of 4, 9 and 13 ms never reach (the
 *     second look's should 1); in Chrome the skip account's drift books a loss at the fourth. After the 52nd beat, well
 *     past a zoom's turn (about the 40th): at the 30th they fell on it, and the zoom's one still sample at the turn, which
 *     the fidelity tracker's rule of a stalled camera reads, and some of its near misses were gone (13 spoilings of
 *     src/fidelity.js and src/skip-log-format.js that the tapes before told lived, Mon 14 Dec 2026);
 *   - two handovers 5.25 and 5.4 ms late, either side of LATE_SHARE's 5.33 ms (0.32 of a 60 Hz picture, src/vsync.js and
 *     src/skip-account.js): one in time, one late, so that the share moved by a hundredth either way is seen (spec-meters.md,
 *     risk 4: in the end architect's trial a spoiled LATE_SHARE passed, and on the first tapes 0.31 and 0.33 lived). Not
 *     just after the six beats: their last is followed 1.4 ms later by a beat at which the page draws nothing and hands
 *     the picture over, and a picture's second handover is no one's to judge (src/vsync.js, handed: `first`).
 * (`at` counts the beats at which the page hands a picture over, as the plants count `drawn`: a beat at which the pacer
 * lets the page draw nothing but the picture is handed over counts too.)
 * The tool asks for the cell's last episode at its end, and then for every episode the logger made (`list()`), so that
 * each is on the tape whole: the visit's, the one asked for in the middle, and the last.
 */
export const PLANTS = Object.freeze([
  { kind: 'beat', at: 3, ms: 7 },
  { kind: 'handover', at: 6, ms: 4 },
  { kind: 'handover', at: 9, ms: 9 },
  { kind: 'handover', at: 12, ms: 14 },
  { kind: 'draw', at: 15, ms: 22 },
  { kind: 'beat', at: 18, ms: 4 },
  { kind: 'beat', at: 19, ms: 9 },
  { kind: 'beat', at: 20, ms: 13 },
  { kind: 'beat', at: 24, ms: 6 },
  { kind: 'episode', at: 26 },
  { kind: 'handover', at: 44, ms: 5.25 },
  { kind: 'handover', at: 48, ms: 5.4 },
  { kind: 'beat', at: 52, ms: 2.2 },
  { kind: 'beat', at: 53, ms: 5.1 },
  { kind: 'beat', at: 54, ms: 7.3 },
  { kind: 'beat', at: 55, ms: 10.2 },
  { kind: 'beat', at: 56, ms: 12.4 },
  { kind: 'beat', at: 57, ms: 15.3 },
].map((p) => Object.freeze(p)));
