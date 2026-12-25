// test-graph.mjs — which unit files a change reaches, from a graph of the repository made fresh each time (a few
// tenths of a second). tools/test-for.mjs asks it; test/test-areas.test.js holds its rules.
//
// A unit file is a file `node --test` runs when it is given no paths (isUnitFile has its patterns). From it the graph
// follows four kinds of edge, through every chain:
//   import  a module it imports, by a written path ('../src/x.js') or by one put together in the call
//           (`await import(path.join(here, '..', 'src', 'x.js'))`); in a file that imports by a path put together
//           anywhere (`import(new URL(s.file, base).href)`), every code file it names; and the names a loader's calls
//           hand it (`part('baselines')`, where part(name) imports `${name}.mjs`): followed
//   run     a script outside src/ named by a file that starts processes (spawn, execFile, fork, new Worker) or by a
//           test: the script is run, so what it imports and runs is reached too: followed
//   read    any other file named in a string ('src/page.js'; 'src', 'page.js' side by side as path.join takes them;
//           a name beside a folder the same file names; a name put together and an ending, `${name}.sent.jsonl`, in a
//           folder the file names: each file of it that begins and ends so): the file is read as text: not followed
//   scan    a folder of the tree that a listing call lists (readdirSync, glob, git ls-files): what the call lists is
//           found in its arguments, in what the file declares them to be, and for a parameter at the calls of its
//           function, in its own file and in each file that imports it by name (planFilesOf(path.join(ROOT, 'src'))
//           lists src/ for the file that calls it); a listing whose folder is found nowhere and is not a temporary one
//           counts as every folder its file names, and so, besides, does one handed by a parameter of an arrow with an
//           expression for its body that its file exports or hands about (a call elsewhere may hand it any folder)
// A page module (src/) is only imported from: it reads no file and starts no process. A file the change takes away
// (deleted, or the old name of one renamed) still counts as there (withGone): every edge that names it stands. A file of
// the split browser checks (tools/check/: the harness, a helper, a file of sections) makes its paths from the harness's
// `here`, which is tools/ as tools/check.mjs's was: a name in it is looked for from tools/ too.
//
// It errs on the side of more: a string that only looks like a path, or a file a spawning test reads rather than
// runs, selects a unit file that did not need it. What it cannot see: a path made at run time from pieces no string
// holds whole, other than by a loader, or by a bare name and an ending in one section of tools/check.mjs
// (`['clocks', 'model'].map((f) => imp(f + '.js'))`: factsOf's `names`); and a process started by a command line in a
// string. The folder scanners that always run (tools/test-areas.json, "always") and the gate stand behind it.
import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', '.claude']);
const CODE = /\.(?:c|m)?js$/;
/** Where nothing is followed or read from: the built page and the reports (their files can still be named). */
const NOT_PARSED = /^docs\//;

/** The files `node --test` runs when it is given no paths (Node 20 and later: "Running tests from the command line"). */
export function isUnitFile(rel) {
  if (!CODE.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.some((p) => p === 'node_modules' || p.startsWith('.'))) return false;
  const base = parts[parts.length - 1];
  return /^test\.[cm]?js$/.test(base) || /^test-.+\.[cm]?js$/.test(base) || /.[.\-_]test\.[cm]?js$/.test(base)
    || parts.slice(0, -1).includes('test');
}

// ------------------------------------------------------------------------------------------------ the tokenizer
// Enough of JavaScript to tell code from strings, templates, comments and regular expressions, which is all the graph
// and the outline of tools/check.mjs need. A '/' after ')', ']', '}', a name or a value divides; anywhere else it
// opens a regular expression. A word of the language after a dot is a name like any other (`next.of / 3`): until Thu 24 Dec
// 2026 what followed was read as a regular expression, up to the next '/' of the line, and a file of sections lost those that came after it.
const WORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
const isIdStart = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 36 || c === 95 || c >= 128;
const isIdPart = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 36 || c === 95 || c >= 128;
const isDigit = (c) => c >= 48 && c <= 57;
/** A name after '.' is a member, unless the dot is the last of a spread's three (`...helper()`). */
const isMember = (toks, k) => {
  const b = toks[k - 1];
  if (!(b && b.t === 'p' && b.v === '.')) return false;
  const b2 = toks[k - 2], b3 = toks[k - 3];
  return !(b2 && b2.t === 'p' && b2.v === '.' && b3 && b3.t === 'p' && b3.v === '.');
};

/** A string's text from its source: the escapes made into what they stand for. */
export function cooked(raw) {
  if (raw.indexOf('\\') < 0) return raw;
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (m, e) => {
    if (e.startsWith('u{')) return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e.length === 5 && e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e.length === 3 && e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    switch (e) {
      case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case 'b': return '\b';
      case 'f': return '\f'; case 'v': return '\v'; case '0': return '\0';
      case '\n': case '\r\n': case ' ': case ' ': return '';
      default: return e;
    }
  });
}

/**
 * The tokens of a script: { t: 'id' | 'str' | 'tpl' | 'num' | 're' | 'p', v, line, nl, at, end } (nl: the first token
 * of its line; at and end: where it stands in the text, end past its last character). A template is one 'tpl' token
 * with its text pieces (`parts`, cooked) and `dyn` when it holds an expression; the expression's own tokens come after
 * it, and its `end` is past its closing backtick.
 */
export function tokensOf(text) {
  const out = [], n = text.length, open = [], templates = [];
  let i = 0, line = 1, fresh = true, prev = null;
  const emit = (t, v, at, end) => { const tok = { t, v, line, nl: fresh, at, end }; fresh = false; out.push(tok); prev = tok; return tok; };
  const regexMayStart = () => !prev || (prev.t === 'p' ? !(prev.v === ')' || prev.v === ']' || prev.v === '}') : prev.t === 'id' && WORDS_BEFORE_REGEX.has(prev.v) && !isMember(out, out.length - 1));
  // A template's text from i to its end or to its next ${ (then the expression is read as code, up to its }).
  // After it, what comes is read as after a value when the template ended, and as after '{' when an expression opens.
  const templateText = (tok) => {
    let start = i;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 96) { tok.parts.push(cooked(text.slice(start, i))); i++; tok.end = i; prev = tok; return; }
      if (c === 36 && text.charCodeAt(i + 1) === 123) {
        tok.parts.push(cooked(text.slice(start, i))); i += 2;
        tok.dyn = true; open.push('${'); templates.push(tok); prev = { t: 'p', v: '{' };
        return;
      }
      if (c === 92) { if (text.charCodeAt(i + 1) === 10) line++; i += 2; continue; }
      if (c === 10) line++;
      i++;
    }
    tok.parts.push(cooked(text.slice(start, i)));
    tok.end = i;
    prev = tok;
  };
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 10) { line++; fresh = true; i++; continue; }
    if (c === 32 || c === 9 || c === 13 || c === 11 || c === 12 || c === 0xfeff || c === 0xa0 || c === 0x2028 || c === 0x2029) { i++; continue; }
    if (c === 47) {
      const d = text.charCodeAt(i + 1);
      if (d === 47) { const e = text.indexOf('\n', i); i = e < 0 ? n : e; continue; }
      if (d === 42) {
        const e = text.indexOf('*/', i + 2), end = e < 0 ? n : e + 2;
        for (let k = text.indexOf('\n', i); k >= 0 && k < end; k = text.indexOf('\n', k + 1)) { line++; fresh = true; }
        i = end; continue;
      }
      if (regexMayStart()) {
        const start = i++;
        let inClass = false;
        while (i < n) {
          const r = text.charCodeAt(i);
          if (r === 10) break;
          if (r === 92) { i += 2; continue; }
          if (r === 91) inClass = true;
          else if (r === 93) inClass = false;
          else if (r === 47 && !inClass) break;
          i++;
        }
        i++;
        while (i < n && isIdPart(text.charCodeAt(i))) i++;
        emit('re', text.slice(start, i), start, i); continue;
      }
    }
    if (c === 35 && i === 0 && text.charCodeAt(1) === 33) { const e = text.indexOf('\n'); i = e < 0 ? n : e; continue; }
    if (c === 34 || c === 39) {
      const start = ++i;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (d === c || d === 10) break;
        if (d === 92) { if (text.charCodeAt(i + 1) === 10) line++; i += 2; } else i++;
      }
      emit('str', cooked(text.slice(start, i)), start - 1, i + 1);
      i++; continue;
    }
    if (c === 96) { i++; const tok = emit('tpl', '', i - 1, i); tok.parts = []; tok.dyn = false; templateText(tok); continue; }
    if (isIdStart(c)) { const start = i++; while (i < n && isIdPart(text.charCodeAt(i))) i++; emit('id', text.slice(start, i), start, i); continue; }
    if (isDigit(c) || (c === 46 && isDigit(text.charCodeAt(i + 1)))) {
      const start = i++;
      while (i < n && (isIdPart(text.charCodeAt(i)) || text.charCodeAt(i) === 46)) i++;
      emit('num', text.slice(start, i), start, i); continue;
    }
    if (c === 125 && open.length && open[open.length - 1] === '${') {
      open.pop(); i++;
      templateText(templates.pop());
      continue;
    }
    const ch = text[i];
    if (c === 123 || c === 40 || c === 91) open.push(ch);
    else if (c === 125 || c === 41 || c === 93) open.pop();
    emit('p', ch, i, i + 1); i++;
  }
  return out;
}

/** The index of the token that closes the bracket at k (its partner), or the last token. */
export function closerOf(toks, k) {
  let depth = 0;
  for (let j = k; j < toks.length; j++) {
    const t = toks[j];
    if (t.t !== 'p') continue;
    const v = t.v;
    if (v === '(' || v === '[' || v === '{') depth++;
    else if (v === ')' || v === ']' || v === '}') { depth--; if (depth === 0) return j; }
  }
  return toks.length - 1;
}

// ------------------------------------------------------------------------------------------------ one file's facts
const SPAWNERS = new Set(['spawn', 'spawnSync', 'execFile', 'execFileSync', 'execSync', 'fork']);
const LISTERS = new Set(['readdirSync', 'readdir', 'opendirSync', 'opendir', 'globSync', 'glob']);
/** Names in a listing's argument that say it lists no folder of the tree. */
const ELSEWHERE = new Set(['tmpdir', 'mkdtempSync', 'mkdtemp', 'homedir', 'HOME', 'TMPDIR']);
const posix = path.posix;

/** Every path a string may name from a file in `dir`: beside the file, from the top of the tree, and beside a folder the file names. */
function placesOf(s, dir, bases) {
  if (!s || s.length > 300 || /[\s*?<>|"]/.test(s) || /^[a-z][\w+.-]*:/i.test(s) || s.startsWith('/') || s.startsWith('#')) return [];
  const out = [posix.normalize(posix.join(dir, s)), posix.normalize(s)];
  for (const b of bases) out.push(posix.normalize(posix.join(b, s)));
  return out.map((p) => (p === '.' ? '' : p.replace(/\/$/, ''))).filter((p) => !p.startsWith('..'));
}

/**
 * The strings of tokens a..b: each string, each text piece of a template that looks like a path, and each run of
 * strings side by side joined ('a', 'b', 'c.js'). With `joinedFirst`, the joined runs alone when there are any.
 */
function stringsIn(toks, a, b, joinedFirst = false) {
  const got = [], joined = [];
  let run = [];
  const end = () => { if (run.length > 1) joined.push(run.join('/')); run = []; };
  for (let j = a; j <= b; j++) {
    const t = toks[j];
    const s = t.t === 'str' ? t.v : t.t === 'tpl' && !t.dyn ? t.parts[0] : null;
    if (s !== null) { run.push(s); got.push(s); continue; }
    if (t.t === 'tpl' && t.dyn) for (const part of t.parts) if (/[/.]/.test(part)) got.push(part.replace(/^\//, ''));
    if (t.t === 'p' && t.v === ',' && run.length) continue;
    end();
  }
  end();
  return joinedFirst && joined.length ? joined : got.concat(joined);
}

/** The imports of a page module, read fast: they stand at the head of files that can be megabytes of data. */
const PAGE_IMPORT = /(?:\bimport\s+(?:[^'"();]*?\s+from\s+)?|\bimport\s*\(\s*|\bexport\s+(?:\*|\{[^'"}]*\})\s*(?:as\s+[\w$]+\s+)?from\s+)['"]([^'"\n]+)['"]/g;

/**
 * What one file holds of the graph: { imports, runs, reads, scans, lists, takes, calls }. Imports keep a path that is
 * not there (a module taken away still selects the unit files that import it); a named file or folder counts only when
 * it is there, or when the change took it away (the tree's `gone`, withGone).
 * `{ names: true }` for a text as short as one statement (a section of tools/check.mjs): where it imports by a path
 * put together and holds an ending ('.js', `${f}.js`), each bare name it holds, with that ending, beside a folder it
 * names, is imported too (['clocks', 'model'].map((f) => imp(f + '.js'))). A whole file holds too many words for it.
 * `lists`: the functions this file declares that list the folder a parameter hands them (name -> the parameters'
 * places); `takes`: what it imports by name (local name -> { module, name }); `calls`, with `{ listers }` (a Set of
 * `${module}\u0000${name}`, the lists of the tree's files): its calls of the listers it takes, with the folders each
 * argument names (graphOf's second pass: only the calls of a lister are worth resolving).
 */
export function factsOf(text, rel, tree, { names = false, listers = null } = {}) {
  const dir = posix.dirname(rel) === '.' ? '' : posix.dirname(rel);
  // (a file of tools/check/ builds its paths from `here`, tools/, as tools/check.mjs did: a name it holds is looked for
  // from there too; the registry's, from where it stands)
  const fromHere = rel.startsWith(`${CHECK_DIR}/`) ? ['tools'] : [];
  const there = (p) => tree.files.has(p) || Boolean(tree.gone && tree.gone.has(p));
  const imports = new Set();
  const importOf = (spec) => {
    if (typeof spec !== 'string' || !(spec.startsWith('./') || spec.startsWith('../'))) return;
    const q = posix.normalize(posix.join(dir, spec));
    if (!q.startsWith('..')) imports.add(q);
  };
  if (rel.startsWith('src/')) {
    for (const m of text.matchAll(PAGE_IMPORT)) importOf(m[1]);
    return { imports, runs: new Set(), reads: new Set(), scans: new Set() };
  }
  const toks = tokensOf(text);
  const memo = new Map();
  const where = (s, bases = []) => {
    const key = `${s}\u0000${bases.join('\u0000')}`;
    let got = memo.get(key);
    if (!got) { got = placesOf(s, dir, [...bases, ...fromHere]); memo.set(key, got); }
    return got;
  };
  let spawns = false, computed = false;
  const loads = [];             // where an import() with a path put together stands
  const listings = [];          // [from, to]: the arguments of a listing call
  const decls = new Map();      // name -> [from, to] of what it is set to (every `const|let|var name = ...`)
  const fns = [];               // { name, at (its name's token), params, body: [from, to] }
  const takes = new Map();      // a name this file imports by name from a file of the tree -> { module, name }
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t === 'str' && t.v === 'ls-files') {
      // the call around it: git ls-files lists the folder its -C or cwd names
      let depth = 0, j = k - 1;
      for (; j >= 0; j--) {
        const p = toks[j];
        if (p.t !== 'p') continue;
        if (p.v === ')' || p.v === ']' || p.v === '}') depth++;
        else if (p.v === '(' || p.v === '[' || p.v === '{') { if (depth > 0) depth--; else if (p.v === '(') break; }
      }
      if (j >= 0) listings.push([j + 1, closerOf(toks, j) - 1]);
      continue;
    }
    if (t.t !== 'id') continue;
    const before = toks[k - 1], after = toks[k + 1];
    const dotted = before && before.t === 'p' && before.v === '.';
    const call = after && after.t === 'p' && after.v === '(';
    if (t.v === 'import' && !dotted && after) {
      if (call) {                                                  // import(...)
        const end = closerOf(toks, k + 1);
        if (toks[k + 2] && toks[k + 2].t === 'str' && k + 3 === end) importOf(toks[k + 2].v);
        else {
          computed = true; loads.push(k);
          for (const s of stringsIn(toks, k + 2, end - 1)) for (const p of where(s)) if (there(p) && CODE.test(p)) imports.add(p);
        }
      } else if (after.t === 'str') importOf(after.v);             // import 'x'
      else if (!(after.t === 'p' && after.v === '.')) {            // import ... from 'x'
        for (let j = k + 1; j < toks.length && j < k + 400; j++) {
          if (toks[j].t === 'id' && toks[j].v === 'from' && toks[j + 1] && toks[j + 1].t === 'str') {
            importOf(toks[j + 1].v);
            // (the names it takes by name, `import { a, b as c } from './x.mjs'`: a call of one of them is followed into
            // that file, where a function may list the folder its caller hands it)
            const spec = toks[j + 1].v, open = toks.slice(k + 1, j).findIndex((x) => x.t === 'p' && x.v === '{');
            if ((spec.startsWith('./') || spec.startsWith('../')) && open >= 0) {
              const module = posix.normalize(posix.join(dir, spec));
              for (let q = k + 2 + open; q < j && !(toks[q].t === 'p' && toks[q].v === '}'); q++) {
                if (toks[q].t !== 'id') continue;
                const as = toks[q + 1] && toks[q + 1].t === 'id' && toks[q + 1].v === 'as' && toks[q + 2] && toks[q + 2].t === 'id';
                takes.set(as ? toks[q + 2].v : toks[q].v, { module, name: toks[q].v });
                if (as) q += 2;
              }
            }
            break;
          }
          if (toks[j].t === 'p' && toks[j].v === ';') break;
        }
      }
    } else if (t.v === 'export' && !dotted && after && after.t === 'p' && (after.v === '*' || after.v === '{')) {
      for (let j = k + 1; j < toks.length && j < k + 400; j++) {
        if (toks[j].t === 'id' && toks[j].v === 'from' && toks[j + 1] && toks[j + 1].t === 'str') { importOf(toks[j + 1].v); break; }
        if (toks[j].t === 'p' && (toks[j].v === ';' || (toks[j].v === '}' && !(toks[j + 1] && toks[j + 1].t === 'id' && toks[j + 1].v === 'from')))) break;
      }
    } else if (t.v === 'require' && !dotted && call && toks[k + 2] && toks[k + 2].t === 'str') {
      importOf(toks[k + 2].v);
    } else if (call && (SPAWNERS.has(t.v) || (t.v === 'exec' && !dotted))) spawns = true;
    else if (t.v === 'Worker' && before && before.t === 'id' && before.v === 'new') spawns = true;
    else if (call && LISTERS.has(t.v)) listings.push([k + 2, closerOf(toks, k + 1) - 1]);
    else if ((t.v === 'const' || t.v === 'let' || t.v === 'var') && after && after.t === 'id' && toks[k + 2] && toks[k + 2].t === 'p' && toks[k + 2].v === '=') {
      // what the name is set to: up to the ',' or ';' at its own depth, or the line's end at that depth
      const list = decls.get(after.v) || [];
      list.push([k + 3, endOfValue(toks, k + 3)]);
      decls.set(after.v, list);
    }
    if (t.v === 'function' && after) {                             // function name(params) { body }
      const named = after.t === 'id' ? after.v : null, open = named ? k + 2 : k + 1;
      if (toks[open] && toks[open].t === 'p' && toks[open].v === '(') {
        const close = closerOf(toks, open), body = toks[close + 1];
        if (named && body && body.t === 'p' && body.v === '{') fns.push({ name: named, at: k + 1, params: paramsOf(toks, open, close), body: [close + 1, closerOf(toks, close + 1)] });
      }
    } else if (after && after.t === 'p' && after.v === '=' && before && before.t === 'id' && (before.v === 'const' || before.v === 'let')) {
      // const name = (params) => { body }   (or async (params) =>, or one parameter without brackets; or an expression
      // for its body, `const filesOf = (dir) => fs.readdirSync(dir)`, up to where the declaration ends)
      let j = k + 2;
      if (toks[j] && toks[j].t === 'id' && toks[j].v === 'async') j++;
      let params = null, arrow = -1;
      if (toks[j] && toks[j].t === 'p' && toks[j].v === '(') { const close = closerOf(toks, j); if (toks[close + 1] && toks[close + 1].v === '=' && toks[close + 2] && toks[close + 2].v === '>') { params = paramsOf(toks, j, close); arrow = close + 3; } }
      else if (toks[j] && toks[j].t === 'id' && toks[j + 1] && toks[j + 1].v === '=' && toks[j + 2] && toks[j + 2].v === '>') { params = { names: [toks[j].v], defaults: new Map() }; arrow = j + 3; }
      if (params && toks[arrow] && toks[arrow].t === 'p' && toks[arrow].v === '{') fns.push({ name: t.v, at: k, params, body: [arrow, closerOf(toks, arrow)] });
      else if (params && toks[arrow]) fns.push({ name: t.v, at: k, expr: true, params, body: [arrow, endOfValue(toks, k + 2)] });
    }
  }
  const strings = stringsIn(toks, 0, toks.length - 1);
  const dirs = new Set();
  for (const s of strings) for (const p of where(s)) if (tree.dirs.has(p)) dirs.add(p);
  const bases = [...dirs].filter((d) => d !== '' && d !== dir);
  // a loader: a function that imports `${prefix}${name}.mjs` by its parameter `name` (jerk-daily's part('baselines'),
  // optionalPart('../../lib/notes-telemetry')): the names its calls in this file hand it, made whole, are imported
  for (const fn of fns) {
    if (!loads.some((k) => fn.body[0] < k && k < fn.body[1])) continue;
    for (let w = fn.body[0]; w < fn.body[1]; w++) {
      const tp = toks[w], nx = toks[w + 1], after = toks[w + 2];
      if (tp.t !== 'tpl' || tp.parts.length !== 2 || !/^\.[cm]?js$/.test(tp.parts[1]) || !nx || nx.t !== 'id') continue;
      const at = fn.params.names.indexOf(nx.v);
      if (at < 0 || (after && after.t === 'p' && '.([`'.includes(after.v))) continue;
      for (let c = 0; c < toks.length; c++) {
        if (toks[c].t !== 'id' || toks[c].v !== fn.name || !toks[c + 1] || toks[c + 1].v !== '(') continue;
        const prev = toks[c - 1];
        if (prev && ((prev.t === 'p' && prev.v === '.') || (prev.t === 'id' && prev.v === 'function'))) continue;
        const arg = argsOf(toks, c + 1)[at];
        if (!arg || arg[0] !== arg[1] || toks[arg[0]].t !== 'str') continue;
        for (const q of where(`${tp.parts[0]}${toks[arg[0]].v}${tp.parts[1]}`, bases)) if (q !== rel && there(q) && CODE.test(q)) imports.add(q);
      }
    }
  }
  if (names && computed) {
    const ends = [...new Set(strings.filter((s) => /^\.[cm]?js$/.test(s)))];
    for (const s of ends.length ? new Set(strings) : []) {
      if (!/^[A-Za-z_][\w-]*$/.test(s)) continue;
      for (const e of ends) for (const q of where(s + e, bases)) if (q !== rel && there(q)) imports.add(q);
    }
  }
  const runs = new Set(), reads = new Set();
  // (a test may start its tool through a helper of another file: a script a test names is taken as run; a file that
  // imports by a path it puts together, `import(new URL(s.file, base).href)`, may import any code file it names)
  const starts = spawns || rel.startsWith('test/') || isUnitFile(rel);
  for (const s of strings) {
    for (const p of where(s, /\.\w{1,5}$/.test(s) ? bases : [])) {
      if (p === rel || !there(p) || imports.has(p)) continue;
      if (starts && CODE.test(p) && !p.startsWith('src/')) runs.add(p);
      else if (computed && CODE.test(p)) imports.add(p);
      else reads.add(p);
    }
  }
  // a file named by a name put together and an ending, in a folder the file names (`path.join(FIXTURES,
  // `${name}.sent.jsonl`)`): every file of that folder that begins and ends so is read (code is imported by the rules
  // above). The lane enough's trace of the whole unit suite, Mon 14 Dec 2026: test/episode-entry.test.js read its four
  // fixtures so, and a fixture changed brought it not.
  for (const tp of toks) {
    if (tp.t !== 'tpl' || !tp.dyn) continue;
    const first = tp.parts[0], last = tp.parts[tp.parts.length - 1];
    if (!/^[\w.-]*\.[A-Za-z]\w{0,7}$/.test(last) || /\.[cm]?js$/.test(last) || first.startsWith('/')) continue;
    for (const b of bases) {
      const folder = first.includes('/') ? posix.join(b, posix.dirname(first)) : b, begins = first.includes('/') ? posix.basename(first) : first;
      for (const f of filesIn(tree, folder)) {
        if (f === rel || imports.has(f)) continue;
        const base = posix.basename(f);
        if (base.length > begins.length + last.length && base.startsWith(begins) && base.endsWith(last)) reads.add(f);
      }
    }
  }
  // what each listing lists; one whose folder is found nowhere (handed in from another file) is taken to list each
  // folder of the tree the file names, other than the top. So is one whose folder a parameter of an arrow with an
  // expression for its body hands it, where the file exports that arrow or hands it about by its name (`open`), besides
  // the folders its calls in the file hand over: a caller elsewhere may hand it any folder, by a way graphOf does not
  // follow (a namespace, `L.filesOf(dir)`; a re-export; an object it is handed in). Such an arrow was no function to the
  // graph before the lane enough (08fdb97), and its listing counted so; one that never leaves its file is read by its
  // calls. The review of that lane, Mon 14 Dec 2026 (S2): `export const filesOf = (dir) => fs.readdirSync(dir)`, called
  // in its own file with data/, had come to list data/ alone, and a unit file that listed src/ through it by a namespace
  // was left out of a change of src/. (A function written with braces is read by its calls and its default, as it was
  // before: opened alike, it brought 9,571 more unit files to 676 files of this tree, test/cards.test.js to every file of
  // data/; a caller of it by a namespace is not followed, the gap the review found older than the lane.)
  const scans = new Set();
  const ctx = { toks, decls, fns, tree, where, escapes: (fn) => escapes(toks, fn) };
  for (const [a, b] of listings) {
    const got = foldersIn(ctx, a, b, new Set(), 0);
    for (const d of got.dirs) scans.add(d);
    if (got.open || (!got.dirs.size && !got.elsewhere)) for (const d of dirs) if (d !== '') scans.add(d);
  }
  // a function that lists the folder a parameter hands it (`export const planFilesOf = (dir) => fs.readdirSync(dir)`):
  // its name and the parameter's place, for the files that import it by name (`lists`); and this file's calls of what it
  // imports by name, with the folders each argument names (`calls`): graphOf joins the two, so that the caller lists
  // the folder it hands over. The lane enough's trace, Mon 14 Dec 2026: test/plan-rules.test.js lists src/ by
  // tools/lib/plan-proof.mjs's planFilesOf(path.join(ROOT, 'src')), and src/plan-fluid-loop.js changed brought it not.
  const lists = new Map();
  for (const [a, b] of listings) {
    const fn = fns.filter((f) => f.body[0] < a && b <= f.body[1]).sort((x, y) => y.body[0] - x.body[0])[0];
    if (!fn) continue;
    for (let j = a; j <= b; j++) {
      const at = toks[j].t === 'id' && !isMember(toks, j) ? fn.params.names.indexOf(toks[j].v) : -1;
      if (at >= 0) lists.set(fn.name, [...new Set([...(lists.get(fn.name) || []), at])]);
    }
  }
  // (an argument that comes to the top of the tree alone hands over no folder: `path.join(ROOT, 'no-such-folder')` is
  // found by its ROOT, the string being no folder, and would make the caller list the whole tree)
  const calls = [];
  const lister = (local) => { const n = takes.get(local); return Boolean(n && listers && listers.has(`${n.module}\u0000${n.name}`)); };
  if (listers && [...takes.keys()].some(lister)) {
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k], nx = toks[k + 1];
      if (t.t !== 'id' || !lister(t.v) || !nx || nx.t !== 'p' || nx.v !== '(' || isMember(toks, k)) continue;
      const args = argsOf(toks, k + 1).map(([a, b]) => { const got = foldersIn(ctx, a, b, new Set(), 0); return got.elsewhere ? [] : [...got.dirs].filter((d) => d !== ''); });
      if (args.some((l) => l.length)) calls.push({ ...takes.get(t.v), args });
    }
  }
  return { imports, runs, reads, scans, lists, takes, calls };
}

/** The lists of a graph's files, as factsOf's `listers` takes them: a Set of `${module}\u0000${name}`. */
function listersOf(facts) {
  const out = new Set();
  for (const [f, fx] of facts) for (const name of (fx.lists && fx.lists.keys()) || []) out.add(`${f}\u0000${name}`);
  return out;
}
const takesLister = (fx, listers) => Boolean(fx && fx.takes && [...fx.takes.values()].some((n) => listers.has(`${n.module}\u0000${n.name}`)));

/**
 * The folders a file lists by the calls it makes of another file's functions that list what they are handed (factsOf's
 * `calls` against that file's `lists`), for graphOf and for the statements sectionReachOf reads.
 */
function listedByCalls(fx, facts) {
  const out = [];
  for (const c of (fx && fx.calls) || []) {
    const at = facts.get(c.module)?.lists?.get(c.name);
    if (at) for (const i of at) for (const d of c.args[i] || []) out.push(d);
  }
  return out;
}

/** The files that stand right in a folder of the tree (none for a folder it has not), found once a tree. */
const byFolder = new WeakMap();
function filesIn(tree, folder) {
  let m = byFolder.get(tree);
  if (!m) {
    m = new Map();
    for (const f of tree.files) { const d = posix.dirname(f) === '.' ? '' : posix.dirname(f); const l = m.get(d); if (l) l.push(f); else m.set(d, [f]); }
    byFolder.set(tree, m);
  }
  return m.get(folder) || [];
}

/** The last token of a value that begins at `from`: up to the ',' or ';' at its own depth, or the line's end at that depth. */
function endOfValue(toks, from) {
  let depth = 0, j = from;
  for (; j < toks.length; j++) {
    const p = toks[j];
    if (depth === 0 && j > from && p.nl && !(p.t === 'p' && '.?:+-*/&|,)]}'.includes(p.v))) break;
    if (p.t !== 'p') continue;
    if (p.v === '(' || p.v === '[' || p.v === '{') depth++;
    else if (p.v === ')' || p.v === ']' || p.v === '}') { if (depth === 0) break; depth--; }
    else if (depth === 0 && (p.v === ',' || p.v === ';')) break;
  }
  return j - 1;
}

/**
 * The parameters of a function, between the brackets at a and b: their names (patterns taken apart roughly) and, for
 * those that have one, where their default value stands ([from, to]).
 */
function paramsOf(toks, a, b) {
  const names = [], defaults = new Map();
  let depth = 0, fresh = true, current = null, defFrom = -1;
  const close = (j) => { if (current && defFrom >= 0 && defFrom <= j) defaults.set(current, [defFrom, j]); current = null; defFrom = -1; };
  for (let j = a + 1; j < b; j++) {
    const t = toks[j];
    if (t.t === 'p') {
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') depth--;
      else if (t.v === ',' && depth === 0) { close(j - 1); fresh = true; continue; }
      else if (t.v === '=' && depth === 0 && current && defFrom < 0) { defFrom = j + 1; continue; }
    }
    if (fresh && depth === 0 && t.t === 'id') { names.push(t.v); current = t.v; fresh = false; }
  }
  close(b - 1);
  return { names, defaults };
}

/** The arguments of a call whose '(' is at a: [from, to] of each, split at the commas of its own depth. */
function argsOf(toks, a) {
  const close = closerOf(toks, a), out = [];
  let depth = 0, from = a + 1;
  for (let j = a + 1; j < close; j++) {
    const t = toks[j];
    if (t.t !== 'p') continue;
    if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
    else if (t.v === ')' || t.v === ']' || t.v === '}') depth--;
    else if (t.v === ',' && depth === 0) { out.push([from, j - 1]); from = j + 1; }
  }
  if (from <= close - 1) out.push([from, close - 1]);
  return out;
}

/**
 * The folders of the tree that tokens a..b name: by a string; failing that, through a name the file sets (`const SRC
 * = new URL('../src/', import.meta.url)`), or, for a parameter of the function they stand in, by its default and at
 * that function's calls. A string is the nearer answer: in `path.join(root, 'src')` the folder is src, not root.
 * `elsewhere`: they name a temporary or home folder, so the listing lists nothing of the tree.
 */
function foldersIn(ctx, a, b, seen, depth) {
  const { toks, decls, fns, tree, where } = ctx;
  const out = { dirs: new Set(), elsewhere: false };
  if (depth > 6) return out;
  for (const joinedFirst of [true, false]) {
    for (const s of stringsIn(toks, a, b, joinedFirst)) for (const p of where(s)) if (tree.dirs.has(p)) out.dirs.add(p);
    if (out.dirs.size) return out;
  }
  for (let j = a; j <= b; j++) {
    const t = toks[j];
    if (t.t !== 'id') continue;
    const before = toks[j - 1], after = toks[j + 1];
    if ((before && before.t === 'p' && before.v === '.') || (after && after.t === 'p' && after.v === ':')) {
      if (ELSEWHERE.has(t.v)) out.elsewhere = true;
      continue;
    }
    if (ELSEWHERE.has(t.v)) { out.elsewhere = true; continue; }
    if (seen.has(t.v)) continue;
    seen.add(t.v);
    const set = decls.get(t.v);
    if (set) for (const [c, d] of set) merge(out, foldersIn(ctx, c, d, seen, depth + 1));
    // a parameter: its default, and what the calls of its function hand it
    const fn = fns.filter((f) => f.body[0] < j && j < f.body[1] && f.params.names.includes(t.v)).sort((x, y) => (y.body[0] - x.body[0]))[0];
    if (fn) {
      const at = fn.params.names.indexOf(t.v), def = fn.params.defaults.get(t.v);
      if (def) merge(out, foldersIn(ctx, def[0], def[1], new Set(seen), depth + 1));
      for (let k = 0; k < toks.length; k++) {
        const c = toks[k];
        if (c.t !== 'id' || c.v !== fn.name || !toks[k + 1] || toks[k + 1].v !== '(') continue;
        const prev = toks[k - 1];
        if (prev && ((prev.t === 'p' && prev.v === '.') || (prev.t === 'id' && prev.v === 'function'))) continue;
        const arg = argsOf(toks, k + 1)[at];
        if (arg) merge(out, foldersIn(ctx, arg[0], arg[1], new Set(seen), depth + 1));
      }
      // (and an arrow with an expression for its body that the file may not show every call of: what it is handed is
      // open, as before such an arrow was a function to the graph: factsOf's scans)
      if (fn.expr && ctx.escapes && ctx.escapes(fn)) out.open = true;
    }
  }
  return out;
}
const merge = (into, got) => { for (const d of got.dirs) into.dirs.add(d); if (got.elsewhere) into.elsewhere = true; if (got.open) into.open = true; };

/**
 * Whether a function of factsOf's `fns` may be called where its file does not show it: its file exports it (`export
 * const|function|async function|default function name`), or names it other than in a call of it (`export { name }`,
 * `{ name }`, `list.map(name)`, `name.call(...)`, or a name it shadows: on the side of more).
 */
const DECLARING = new Set(['const', 'let', 'var', 'function', 'async', 'default']);
function escapes(toks, fn) {
  if (fn.escapes !== undefined) return fn.escapes;
  let j = fn.at - 1;
  while (j >= 0 && ((toks[j].t === 'id' && DECLARING.has(toks[j].v)) || (toks[j].t === 'p' && toks[j].v === '*'))) j--;
  const exported = j >= 0 && j < fn.at - 1 && toks[j].t === 'id' && toks[j].v === 'export';
  fn.escapes = exported || toks.some((x, q) => q !== fn.at && x.t === 'id' && x.v === fn.name && !isMember(toks, q) && !(toks[q + 1] && toks[q + 1].t === 'p' && toks[q + 1].v === '('));
  return fn.escapes;
}

// ------------------------------------------------------------------------------------------------ the tree's graph
/** The files of the tree (relative, with '/'), without node_modules, .git and .claude; and its folders ('' is the top). */
export function treeOf(root) {
  const files = new Set(), dirs = new Set(['']);
  (function walk(rel) {
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (SKIP_DIRS.has(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { dirs.add(r); walk(r); }
      else if (e.isFile()) files.add(r);
    }
  })('');
  return { files, dirs };
}

/**
 * The tree with the names a change took out of it (a file deleted, a file's old name when it was renamed) counted as
 * there again, with their folders: { files, dirs, gone }. Every edge that names them stands as it stood before the
 * change, so the unit files and sections that import, run, read or list a file are chosen when it is taken away as
 * when it is changed (the second look's D1, Sun 13 Dec 2026: `rm tools/main-check.mjs` left out
 * test/main-check.test.js, which runs it). Nothing is read from a gone name, and it is no unit file to run: `files`
 * stays what is there.
 */
export function withGone(tree, names) {
  const gone = new Set((names || []).filter((f) => f && !tree.files.has(f) && !tree.dirs.has(f)));
  if (!gone.size) return tree;
  const dirs = new Set(tree.dirs);
  for (const f of gone) for (let d = posix.dirname(f); d !== '.' && !dirs.has(d); d = posix.dirname(d)) dirs.add(d);
  return { files: tree.files, dirs, gone };
}

/**
 * The graph of a tree: every code file's facts, and the unit files. `read(rel)` may stand in for the disk (a test).
 * A tree of withGone gives its gone names no facts and no unit file. A file of tools/check/ (a section, a helper) is as
 * short as the statement of tools/check.mjs it was: its bare names given an ending are imported too (factsOf's names).
 */
export function graphOf(root, { tree = treeOf(root), read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8') } = {}) {
  const facts = new Map();
  for (const f of tree.files) {
    if (!CODE.test(f) || NOT_PARSED.test(f)) continue;
    let text;
    try { text = read(f); } catch { continue; }
    facts.set(f, factsOf(text, f, tree, { names: f.startsWith(`${CHECK_DIR}/`) }));
  }
  // (a file that hands a folder to another file's function that lists it, lists it: factsOf's calls and lists)
  // (the second pass reads again only the files that take a lister: a call's arguments are worth resolving there alone)
  const listers = listersOf(facts);
  for (const [f, fx] of facts) {
    if (!takesLister(fx, listers)) continue;
    const again = factsOf(read(f), f, tree, { names: f.startsWith(`${CHECK_DIR}/`), listers });
    for (const d of listedByCalls(again, facts)) fx.scans.add(d);
  }
  const units = [...tree.files].filter(isUnitFile).sort();
  return { root, tree, facts, units, reach: new Map(), read, listers };
}

/**
 * What a unit file's run reaches: `via` (each file imported or run on the way, with the file and edge it came by),
 * `reads` (file -> the file that reads it) and `scans` (folder -> the file that lists it). Kept on the graph.
 */
export function reachOf(graph, unit) {
  if (graph.reach.has(unit)) return graph.reach.get(unit);
  const via = new Map([[unit, null]]), reads = new Map(), scans = new Map(), todo = [unit];
  while (todo.length) {
    const f = todo.pop(), fx = graph.facts.get(f);
    if (!fx) continue;
    for (const [kind, set] of [['imports', fx.imports], ['runs', fx.runs]]) {
      for (const q of set) if (!via.has(q)) { via.set(q, { from: f, kind }); todo.push(q); }
    }
    for (const q of fx.reads) if (!reads.has(q)) reads.set(q, f);
    for (const d of fx.scans) if (!scans.has(d)) scans.set(d, f);
  }
  const r = { via, reads, scans };
  graph.reach.set(unit, r);
  return r;
}

/** The chain by which a unit file reaches a file it imports or runs, in words: "runs tools/check.mjs, which imports src/turn.js". */
function chainOf(r, file) {
  const steps = [];
  for (let f = file, guard = 0; r.via.get(f) && guard < 50; guard++) { const e = r.via.get(f); steps.unshift(`${e.kind} ${f}`); f = e.from; }
  return steps.map((s, i) => (i === 0 ? s : `which ${s}`)).join(', ');
}

const under = (file, d) => d === '' || file === d || file.startsWith(`${d}/`);

/** Why a unit file is reached by a changed file, in words, or '' when it is not. */
export function whyReached(graph, unit, changed) {
  if (unit === changed) return 'is the changed file';
  return whyIn(reachOf(graph, unit), unit, changed);
}

/** Why the run of `from`, whose reach is r (reachOf), reaches a file, in words, or ''. */
function whyIn(r, from, changed) {
  if (r.via.has(changed)) return chainOf(r, changed);
  if (r.reads.has(changed)) { const by = r.reads.get(changed); return by === from ? `reads ${changed}` : `${chainOf(r, by)}, which reads ${changed}`; }
  for (const [d, by] of r.scans) {
    if (under(changed, d)) return `${by === from ? '' : `${chainOf(r, by)}, which `}lists ${d === '' ? 'the whole tree' : `${d}/`}`;
  }
  return '';
}

/** The unit files that changed files reach: unit file -> the first reason, in words. */
export function unitsFor(graph, changed) {
  const out = new Map();
  for (const u of graph.units) {
    for (const c of changed) { const why = whyReached(graph, u, c); if (why) { out.set(u, why); break; } }
  }
  for (const c of changed) if (isUnitFile(c) && graph.tree.files.has(c) && !out.has(c)) out.set(c, 'is the changed file');
  return out;
}

// ------------------------------------------------------------------------------------------------ the map
// tools/test-areas.json, kept by hand: its "about" says what each part is.
export const MAP_FILE = 'tools/test-areas.json';

/** A glob of the map as an expression: '*' within a folder, '**' across folders (or none), '?' one character. */
export function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** The map, read, with its globs made into expressions. */
export function mapOf(json) {
  const m = typeof json === 'string' ? JSON.parse(json) : json;
  const each = (list) => (list || []).map((g) => [g, globRe(g)]);
  return {
    ...m,
    spineRe: each(m.spine),
    noPageRe: each(m.noPage),
    srcRe: Object.entries(m.src || {}).map(([g, area]) => [g, globRe(g), area]),
  };
}
export const readMap = (root) => mapOf(fs.readFileSync(path.join(root, MAP_FILE), 'utf8'));

/** The lines of the map's src that name a file: [glob, area] each. A file the map knows has one. */
export const srcLinesOf = (map, file) => map.srcRe.filter(([, re]) => re.test(file)).map(([g, , area]) => [g, area]);

/**
 * What a changed file is to the selector, by the map:
 *   noPage    the unit files the graph reaches, no section (tests, the collector, jerk-daily, tools/perf, documents)
 *   spine     everything
 *   check     tools/check.mjs: the sections its changed lines stand in (its head and runner are the harness: everything)
 *   sections  a file of tools/check/<area>/ (after the split): the sections it registers (and the smoke)
 *   page      a file the page is built from, of one area: that area's sections
 *   tool      another file of tools/: the smoke
 *   unknown   anything else, or a page file the map names not once: everything
 */
export function kindOf(map, file) {
  if (map.noPageRe.some(([, re]) => re.test(file))) return { kind: 'noPage' };
  if (map.spineRe.some(([, re]) => re.test(file))) return { kind: 'spine' };
  if (file === 'tools/check.mjs') return { kind: 'check' };
  const home = /^tools\/check\/([\w-]+)\/[^/]+$/.exec(file);
  if (home && map.areas.includes(home[1])) return { kind: 'sections', area: home[1] };
  const lines = srcLinesOf(map, file);
  if (lines.length === 1) return { kind: 'page', area: lines[0][1] };
  if (lines.length > 1) return { kind: 'unknown', why: `${lines.length} lines of the map's src name it` };
  if (/^(src|cards|data)\//.test(file)) return { kind: 'unknown', why: "no line of the map's src names it" };
  if (file.startsWith('tools/')) return { kind: 'tool' };
  return { kind: 'unknown', why: 'the map does not say what it is' };
}

// ------------------------------------------------------------------------------------------------ tools/check.mjs
// The sections stood in one file between two markers until the split (the tests' spec, lane split): the head before
// them is the harness and the runner after them the entry, both the spine's. After it, each stands in a file of its own,
// tools/check/<area>/<name>.mjs, its folder its home (sectionFileArea); what sections share stands in
// tools/check/helpers/, what they all stand on in tools/check/harness.mjs, their order in the registry
// tools/check/sections.mjs, and tools/check.mjs keeps the options, the markers and the runner. While the split is under
// way both are read: the statements of tools/check.mjs that register sections, and the files (sectionUnitsOf).
// A section is also what its code does in node: the statements it stands on (closuresOf), or what its file imports,
// and what they import, run, read and list, through every chain (sectionReachOf); a change of a file a section reaches
// brings that section.
export const SECTIONS_START = '// ---- Registered test sections ----';
export const SECTIONS_END = '// ---- coordinator / worker pool runner';
export const CHECK_DIR = 'tools/check';
const SECTION_FILE = /^tools\/check\/([\w-]+)\/[^/]+\.mjs$/;
/** The area of a file of sections, tools/check/<area>/<name>.mjs (its folder; not the helpers'), or null. */
export function sectionFileArea(file) {
  const m = SECTION_FILE.exec(file);
  return m && m[1] !== 'helpers' ? m[1] : null;
}
const STATEMENT_WORDS = new Set(['const', 'let', 'var', 'function', 'async', 'class', 'for', 'if', 'while', 'section', 'import', 'export', 'await', 'try', 'switch', 'do', 'return', 'throw']);
const GOES_ON = new Set(['.', ',', ')', ']', '}', ';', '?', ':', '(', '[', '=', '+', '-', '*', '/', '%', '&', '|', '^', '<', '>', '!']);

/**
 * tools/check.mjs by its top-level statements: { start, end (the markers' lines), statements: [{ first, from, to,
 * region: 'head' | 'sections' | 'runner', calls: [{ name } | { head, tail }], names, refs }] }, or null without the
 * markers. A statement's lines take in the comments above it; `calls` are the section() calls it makes (a template's
 * text before its first and after its last expression); `names` what it declares; `refs` every name it uses.
 */
export function outlineOfCheck(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith(SECTIONS_START)) + 1, end = lines.findIndex((l) => l.startsWith(SECTIONS_END)) + 1;
  if (!start || !end || end < start) return null;
  const statements = statementsOf(text);
  for (const st of statements) st.region = st.first < start ? 'head' : st.first >= end ? 'runner' : 'sections';
  return { start, end, statements };
}

/**
 * A file by its top-level statements: [{ first, from, to, a, b, calls, names, refs }], as outlineOfCheck reads them (a
 * file of tools/check/ is read so); a and b are the indices of its first and last tokens in `toks` (tokensOf of text).
 */
export function statementsOf(text, toks = tokensOf(text)) {
  const statements = [];
  let depth = 0, from = 0, lastLine = 0;
  const close = (a, b) => {
    if (a > b) return;
    const first = toks[a].line, st = { first, from: Math.min(lastLine + 1, first), to: toks[b].line, a, b };
    lastLine = st.to;
    statements.push(st);
  };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k], next = toks[k + 1];
    if (t.t === 'p') {
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') depth--;
    }
    if (depth !== 0) continue;
    const ends = (t.t === 'p' && t.v === ';')
      || !next
      || (next.nl && t.t === 'p' && t.v === '}' && !(next.t === 'p' && GOES_ON.has(next.v)) && !(next.t === 'id' && /^(else|catch|finally|while)$/.test(next.v)))
      || (next.nl && t.t !== 'p' && next.t === 'id' && STATEMENT_WORDS.has(next.v))
      || (next.nl && t.t === 'p' && (t.v === ')' || t.v === ']') && next.t === 'id' && STATEMENT_WORDS.has(next.v));
    if (ends) { close(from, k); from = k + 1; }
  }
  for (const st of statements) {
    st.calls = []; st.names = new Set(); st.refs = new Set();
    for (let k = st.a; k <= st.b; k++) {
      const t = toks[k];
      if (t.t !== 'id') continue;
      const after = toks[k + 1], member = isMember(toks, k);
      if (!member) st.refs.add(t.v);
      if (t.v === 'section' && after && after.t === 'p' && after.v === '(' && !member) {
        const arg = toks[k + 2];
        if (arg && arg.t === 'str') st.calls.push({ name: arg.v });
        else if (arg && arg.t === 'tpl' && !arg.dyn) st.calls.push({ name: arg.parts[0] });
        else if (arg && arg.t === 'tpl') st.calls.push({ head: arg.parts[0], tail: arg.parts[arg.parts.length - 1] });
        else st.calls.push({ head: '', tail: '' });
      }
    }
    st.names = declaredBy(toks, st.a, st.b);
  }
  return statements;
}

/** The names a top-level statement declares (const/let/var, function, class, import). */
function declaredBy(toks, a, b) {
  const out = new Set();
  let k = a;
  if (toks[k] && toks[k].v === 'export') k++;
  const t = toks[k];
  if (!t || t.t !== 'id') return out;
  if (t.v === 'async' && toks[k + 1] && toks[k + 1].v === 'function') k++;
  if (toks[k].v === 'function' || toks[k].v === 'class') {
    let j = k + 1;
    if (toks[j] && toks[j].v === '*') j++;
    if (toks[j] && toks[j].t === 'id') out.add(toks[j].v);
    return out;
  }
  if (toks[k].v === 'import') {
    for (let j = k + 1; j <= b && !(toks[j].t === 'id' && toks[j].v === 'from'); j++) {
      const x = toks[j], after = toks[j + 1];
      if (x.t === 'id' && x.v !== 'as' && !(after && after.t === 'id' && after.v === 'as')) out.add(x.v);
    }
    return out;
  }
  if (!['const', 'let', 'var'].includes(toks[k].v)) return out;
  // each declarator at the statement's own depth: a name, or the names of a pattern (those not followed by ':')
  let depth = 0, expectName = true;
  for (let j = k + 1; j <= b; j++) {
    const x = toks[j];
    if (expectName) {
      if (x.t === 'id') { out.add(x.v); expectName = false; continue; }
      if (x.t === 'p' && (x.v === '{' || x.v === '[')) {
        const close = closerOf(toks, j);
        for (let q = j + 1; q < close; q++) {
          const y = toks[q], after = toks[q + 1];
          if (y.t === 'id' && !(after && after.t === 'p' && after.v === ':') && !isMember(toks, q)) out.add(y.v);
        }
        j = close; expectName = false; continue;
      }
      expectName = false;
    }
    if (x.t !== 'p') continue;
    if (x.v === '(' || x.v === '[' || x.v === '{') depth++;
    else if (x.v === ')' || x.v === ']' || x.v === '}') depth--;
    else if (x.v === ',' && depth === 0) expectName = true;
  }
  return out;
}

/**
 * The ids of the sections each statement registers, by its section() calls in order against the registered list
 * (node tools/check.mjs --list-json): a written name is the next name; a template takes the names that open and end
 * as it does. null when the two do not tell the same story: the selector then takes every section.
 */
export function idsOfOutline(outline, listed) {
  if (!outline) return null;
  const byStatement = new Map();
  let k = 0;
  const all = outline.statements.flatMap((st, i) => st.calls.map((c) => ({ i, c })));
  for (let n = 0; n < all.length; n++) {
    const { i, c } = all[n];
    const got = byStatement.get(i) || [];
    if ('name' in c) {
      if (!listed[k] || listed[k].name !== c.name) return null;
      got.push(listed[k++].id);
    } else {
      const nextName = all.slice(n + 1).find((x) => 'name' in x.c)?.c.name;
      let took = 0;
      while (listed[k] && listed[k].name !== nextName && listed[k].name.startsWith(c.head) && listed[k].name.endsWith(c.tail)) { got.push(listed[k++].id); took++; }
      if (!took) return null;
    }
    byStatement.set(i, got);
  }
  return k === listed.length ? byStatement : null;
}

/**
 * The ids of an outline's sections by their names alone, for a file of another day against today's list (the
 * replay): a written name that is listed today; for a template, today's names that open and end as it does.
 */
export function idsByName(outline, listed) {
  if (!outline) return null;
  const byName = new Map(listed.map((s) => [s.name, s.id])), out = new Map();
  outline.statements.forEach((st, i) => {
    const got = [];
    for (const c of st.calls) {
      if ('name' in c) { if (byName.has(c.name)) got.push(byName.get(c.name)); } else if (c.head || c.tail) for (const s of listed) if (s.name.startsWith(c.head) && s.name.endsWith(c.tail)) got.push(s.id);
    }
    if (got.length) out.set(i, got);
  });
  return out;
}

/**
 * Where the sections are registered, as the selector tells them apart: each statement of tools/check.mjs that calls
 * section() ({ key: its index in the outline }), and each file of sections under tools/check/<area>/ ({ key: its
 * path, area }), with the section() calls each makes. `read(rel)` reads a file of the tree.
 */
export function sectionUnitsOf({ outline, tree, read }) {
  const units = [];
  if (outline) outline.statements.forEach((st, i) => { if (st.calls.length) units.push({ key: i, calls: st.calls }); });
  for (const f of [...tree.files].filter((x) => sectionFileArea(x)).sort()) {
    let text;
    try { text = read(f); } catch { continue; }
    units.push({ key: f, area: sectionFileArea(f), calls: statementsOf(text).flatMap((st) => st.calls) });
  }
  return units;
}

/**
 * The ids each unit of sectionUnitsOf registers (Map(key -> ids)), by the names of its section() calls against the
 * registered list (node tools/check.mjs --list-json): a written name is the section of that name; a template takes the
 * listed names that open and end as it does and that no call writes out. null unless every registered section is
 * found once, and every call finds one: the selector then takes every section.
 */
export function idsOfSections(units, listed) {
  const byName = new Map(listed.map((s) => [s.name, s.id]));
  const written = new Set(units.flatMap((u) => u.calls.filter((c) => 'name' in c).map((c) => c.name)));
  const out = new Map(), found = new Map();
  for (const u of units) {
    const got = [];
    for (const c of u.calls) {
      if ('name' in c) {
        if (!byName.has(c.name)) return null;
        got.push(byName.get(c.name));
      } else {
        const like = listed.filter((s) => !written.has(s.name) && s.name.startsWith(c.head) && s.name.endsWith(c.tail));
        if (!like.length) return null;
        got.push(...like.map((s) => s.id));
      }
    }
    for (const id of got) found.set(id, (found.get(id) || 0) + 1);
    out.set(u.key, got);
  }
  return listed.every((s) => found.get(s.id) === 1) && found.size === listed.length ? out : null;
}

/** Each section's home by the file that registers it (a key of idsOfSections that is a file): Map(id -> area). */
export function homesOf(ids) {
  const out = new Map();
  for (const [key, list] of ids || []) if (typeof key === 'string') for (const id of list) out.set(id, sectionFileArea(key));
  return out;
}

/**
 * The map's areas for a section, its home first. The home is the folder of its file (after the split) or, for a section
 * still in tools/check.mjs, the first area the map gives it. Then the areas the map says it also sweeps: the map's
 * `sections` (id -> [home, also...], before the split) or `also` (id -> [also...], once the folders are the homes).
 */
export function areasOfSection(map, id, home) {
  const listed = map.also ? (map.also[id] || []) : ((map.sections && map.sections[id]) || []);
  const first = home || (map.also ? null : listed[0]);
  return [...new Set([first, ...listed].filter(Boolean))];
}

/** The statements a set of changed lines (inclusive [from, to] pairs) stand in. */
function statementsAt(outline, ranges) {
  const out = new Set();
  outline.statements.forEach((st, i) => { for (const [a, b] of ranges) if (a <= st.to && b >= st.from) out.add(i); });
  return out;
}

/**
 * What each statement that registers sections stands on: itself, and every top-level statement (of the head, between
 * sections, or of the runner) that declares a name one of them uses, through every chain (a helper made from a
 * helper, a helper of the head made from what the head imports). Map(statement index -> Map(statement index ->
 * { from, name } | null)): each statement it stands on, with the statement that uses its name and the name (null
 * for itself), found breadth first, so that the chain the words give is a shortest one.
 */
export function closuresOf(outline) {
  const declaring = new Map(), out = new Map();
  outline.statements.forEach((st, j) => { for (const n of st.names) { const l = declaring.get(n); if (l) l.push(j); else declaring.set(n, [j]); } });
  outline.statements.forEach((st, i) => {
    if (!st.calls.length) return;
    const on = new Map([[i, null]]), todo = [i];
    for (const j of todo) {                  // (the list grows as it is gone through: breadth first)
      for (const r of outline.statements[j].refs) for (const k of declaring.get(r) || []) if (!on.has(k)) { on.set(k, { from: j, name: r }); todo.push(k); }
    }
    out.set(i, on);
  });
  return out;
}

/** The names from a statement back to the section that stands on it, in words: ['uses middleOf (tools/check.mjs:70)', ...]. */
function namesTo(outline, on, j) {
  const out = [];
  for (let k = j, guard = 0; on.get(k) && guard < 200; guard++) { const e = on.get(k); out.unshift(`uses ${e.name} (tools/check.mjs:${outline.statements[k].first})`); k = e.from; }
  return out;
}
const inWords = (steps) => steps.map((s, k) => (k ? `which ${s}` : s)).join(', ');

/**
 * What each section of tools/check.mjs reaches in node, as a unit file's run does (reachOf): what the statements it
 * stands on (closuresOf) import, run, read and list, each statement's text read as tools/check.mjs is read, and what
 * those imports and runs reach in turn, through every chain of the graph. A section that imports src/model.js to
 * work out what the page should show, or that uses a helper of the head made from src/chart.js, reaches them, and
 * what they import. A file of sections (tools/check/<area>/, after the split) reaches what a unit file's run of it
 * would: its own facts, its helpers', the harness's, through every chain. { outline, of: Map(statement index or file
 * of sections -> { on, via, reads, scans }), files: Map(file -> Set of those keys), dirs: Map(folder -> Set of those
 * keys) }, or null without the outline.
 */
export function sectionReachOf(text, graph, outline = outlineOfCheck(text)) {
  if (!outline) return null;
  const got = statementReachOf(text, graph, outline);
  const note = (into, key, i) => { const s = into.get(key); if (s) s.add(i); else into.set(key, new Set([i])); };
  for (const f of [...graph.tree.files].filter((x) => sectionFileArea(x) && graph.facts.has(x)).sort()) {
    const r = reachOf(graph, f);
    got.of.set(f, r);
    for (const q of r.via.keys()) if (q !== f) note(got.files, q, f);
    for (const q of r.reads.keys()) note(got.files, q, f);
    for (const d of r.scans.keys()) note(got.dirs, d, f);
  }
  return got;
}

/** sectionReachOf's part for the statements of tools/check.mjs. */
function statementReachOf(text, graph, outline) {
  const lines = text.split('\n'), facts = new Map();
  const factsAt = (j) => {
    if (!facts.has(j)) {
      const st = outline.statements[j], fx = factsOf(lines.slice(st.from - 1, st.to).join('\n'), 'tools/check.mjs', graph.tree, { names: true, listers: graph.listers || null });
      for (const d of listedByCalls(fx, graph.facts)) fx.scans.add(d);
      facts.set(j, fx);
    }
    return facts.get(j);
  };
  const of = new Map(), files = new Map(), dirs = new Map();
  const note = (into, key, i) => { const s = into.get(key); if (s) s.add(i); else into.set(key, new Set([i])); };
  for (const [i, on] of closuresOf(outline)) {
    const via = new Map(), reads = new Map(), scans = new Map(), todo = [];
    for (const j of on.keys()) {             // (its own statement first, then the nearest helpers)
      const fx = factsAt(j);
      for (const [kind, set] of [['imports', fx.imports], ['runs', fx.runs]]) for (const q of set) if (q !== 'tools/check.mjs' && !via.has(q)) { via.set(q, { st: j, kind }); todo.push(q); }
      for (const q of fx.reads) if (!reads.has(q)) reads.set(q, { st: j });
      for (const d of fx.scans) if (!scans.has(d)) scans.set(d, { st: j });
    }
    while (todo.length) {
      const f = todo.pop(), fx = graph.facts.get(f);
      if (!fx) continue;
      for (const [kind, set] of [['imports', fx.imports], ['runs', fx.runs]]) for (const q of set) if (!via.has(q)) { via.set(q, { from: f, kind }); todo.push(q); }
      for (const q of fx.reads) if (!reads.has(q)) reads.set(q, { from: f });
      for (const d of fx.scans) if (!scans.has(d)) scans.set(d, { from: f });
    }
    of.set(i, { on, via, reads, scans });
    for (const q of via.keys()) note(files, q, i);
    for (const q of reads.keys()) note(files, q, i);
    for (const d of scans.keys()) note(dirs, d, i);
  }
  return { outline, of, files, dirs };
}

/** The statements and files of sections whose node side reaches a file (sectionReachOf). */
export function sectionsReaching(reach, file) {
  const out = new Set(reach.files.get(file) || []);
  for (const [d, set] of reach.dirs) if (under(file, d)) for (const i of set) out.add(i);
  return out;
}

/**
 * Why the section of statement i (or the file of sections i) reaches a file, in words: "imports tools/jets-list.mjs",
 * or "uses PICK_M (tools/check.mjs:19036), which imports src/paint-pick.js", or "uses CHART (tools/check.mjs:61),
 * which imports src/chart.js, which imports src/model.js"; of a file, "imports tools/check/helpers/chart.mjs, which
 * imports src/chart.js".
 */
export function sectionWhy(reach, i, file) {
  const r = reach.of.get(i);
  if (!r) return '';
  if (typeof i === 'string') return whyIn(r, i, file);   // a file of sections: as a unit file's run of it
  const chainTo = (f) => {                   // the steps from the statement that holds the first one to f
    const steps = [];
    let e = r.via.get(f);
    for (let guard = 0; e && guard < 200; guard++) { steps.unshift(`${e.kind} ${f}`); if ('st' in e) return { steps, j: e.st }; f = e.from; e = r.via.get(f); }
    return { steps, j: i };
  };
  let tail = [], j = i;
  const by = (e, last) => { if ('st' in e) { tail = [last]; j = e.st; } else { const c = chainTo(e.from); tail = [...c.steps, last]; j = c.j; } };
  if (r.via.has(file)) ({ steps: tail, j } = chainTo(file));
  else if (r.reads.has(file)) by(r.reads.get(file), `reads ${file}`);
  else {
    const d = [...r.scans.keys()].find((x) => under(file, x));
    if (d === undefined) return '';
    by(r.scans.get(d), `lists ${d === '' ? 'the whole tree' : `${d}/`}`);
  }
  return inWords([...namesTo(reach.outline, r.on, j), ...tail]);
}

/**
 * What a change of tools/check.mjs runs: { all, why, ids: Map(id -> why) }. `hunks` are git's (-U0): the old lines
 * [oldStart, oldCount] and the new [newStart, newCount]; `before` the outline of the file before the change. A
 * section whose lines changed; a section that stands on a helper whose lines changed (closuresOf), or on a statement
 * that uses a name a changed helper declared or declares; the head and the runner: everything.
 */
export function checkChange({ outline, ids, before, hunks }) {
  if (!outline || !ids) return { all: true, why: 'tools/check.mjs could not be read section by section', ids: new Map() };
  const newRanges = [], oldRanges = [];
  for (const h of hunks) {
    newRanges.push(h.newCount ? [h.newStart, h.newStart + h.newCount - 1] : [h.newStart, h.newStart + 1]);
    if (h.oldCount) oldRanges.push([h.oldStart, h.oldStart + h.oldCount - 1]);
  }
  const out = new Map(), names = new Set(), helpers = new Set();
  for (const i of statementsAt(outline, newRanges)) {
    const st = outline.statements[i];
    if (st.region !== 'sections') return { all: true, why: `its ${st.region === 'head' ? 'head (the harness)' : 'runner'} changed (line ${st.first})`, ids: new Map() };
    if (st.calls.length) for (const id of ids.get(i) || []) out.set(id, `its lines changed (tools/check.mjs:${st.first})`);
    else if (st.names.size) { helpers.add(i); for (const n of st.names) names.add(n); }
    else return { all: true, why: `a statement between sections that declares nothing changed (line ${st.first})`, ids: new Map() };
  }
  if (before) {
    for (const i of statementsAt(before, oldRanges)) {
      const st = before.statements[i];
      if (st.region !== 'sections') return { all: true, why: `its ${st.region === 'head' ? 'head (the harness)' : 'runner'} changed (line ${st.first} before)`, ids: new Map() };
      if (!st.calls.length) { if (!st.names.size) return { all: true, why: `a statement between sections that declared nothing changed (line ${st.first} before)`, ids: new Map() }; for (const n of st.names) names.add(n); }
    }
  }
  if (helpers.size || names.size) {
    for (const [i, on] of closuresOf(outline)) {
      let words = '';
      for (const j of on.keys()) {
        if (helpers.has(j)) { words = inWords([...namesTo(outline, on, j), 'changed']); break; }
        const used = [...outline.statements[j].refs].find((r) => names.has(r));
        if (used) { words = inWords([...namesTo(outline, on, j), `uses ${used}`, 'changed']); break; }
      }
      if (words) for (const id of ids.get(i) || []) if (!out.has(id)) out.set(id, `it ${words}`);
    }
  }
  return { all: false, why: '', ids: out };
}

/**
 * The selection for a change. ctx: { map, graph, listed (node tools/check.mjs --list-json), sections: { reach
 * (sectionReachOf of tools/check.mjs as it is, or null when it could not be read section by section), ids (statement
 * index or file of sections -> ids: idsOfSections) }, check: { outline, ids, before, hunks } when tools/check.mjs
 * changed, homes: Map(id -> area), the home of a section whose file does not give one (tools/test-for.mjs --replay:
 * a section still in the tools/check.mjs of an older tree takes the home its id has today) }. changed: the files
 * changed (a renamed file by both its names). Returns { whole, units: { all, files: Map(file -> why) }, sections: {
 * all, ids: Map(id -> why) }, areas: Set, notes: [[file, what it is, what it brings]], why (when whole) }. A file of
 * sections brings the sections it registers and the smoke, not its whole area.
 */
export function selectFor(ctx, changed) {
  const { map, graph, listed } = ctx;
  const notes = [], areas = new Set(), ids = new Map();
  const nodeReach = ctx.sections ? ctx.sections.reach : null, nodeIds = ctx.sections ? ctx.sections.ids : null;
  let all = null, smoke = false;
  for (const file of changed) {
    const k = kindOf(map, file);
    if (k.kind === 'spine') { notes.push([file, 'the spine', 'everything']); all = all || `${file} is the spine's`; continue; }
    if (k.kind === 'unknown') { notes.push([file, 'not known', `everything (${k.why})`]); all = all || `${file}: ${k.why}`; continue; }
    // a file of sections (tools/check/<area>/): the sections it registers, whatever its kind by the map
    const own = sectionFileArea(file) ? (nodeIds ? nodeIds.get(file) || [] : null) : [];
    if (own === null) { notes.push([file, 'sections', 'everything (the sections could not be told apart)']); all = all || `the sections could not be told apart, and ${file} changed`; continue; }
    for (const id of own) if (!ids.has(id)) ids.set(id, `its file changed (${file})`);
    if (k.kind === 'noPage') notes.push([file, 'no part of the page', 'its unit files']);
    else if (k.kind === 'page') {
      areas.add(k.area); smoke = true;
      notes.push([file, `the page, area ${k.area}`, `${k.area}'s sections and the smoke`]);
    } else if (k.kind === 'sections') {
      smoke = true;
      notes.push([file, `sections, area ${k.area}`, `the ${own.length} section${own.length === 1 ? '' : 's'} it registers, and the smoke`]);
    } else if (k.kind === 'tool') {
      smoke = true;
      notes.push([file, 'a tool', 'the smoke']);
    } else if (k.kind === 'check') {
      const got = checkChange(ctx.check || {});
      if (got.all) { notes.push([file, 'the harness', `everything: ${got.why}`]); all = all || `tools/check.mjs: ${got.why}`; continue; }
      smoke = true;
      for (const [id, why] of got.ids) if (!ids.has(id)) ids.set(id, why);
      notes.push([file, 'the sections', `${got.ids.size} section${got.ids.size === 1 ? '' : 's'} its lines stand in, and the smoke`]);
    }
    // the sections whose node side reaches this file: their own statement, or a helper they stand on, imports, runs,
    // reads or lists it, through every chain
    if (!nodeReach) { all = all || `what the sections of tools/check.mjs import is not known (it could not be read section by section), and ${file} changed`; continue; }
    const reaching = sectionsReaching(nodeReach, file);
    if (!reaching.size) continue;
    if (!nodeIds) { all = all || `the sections of tools/check.mjs could not be told apart, and ${reaching.size} of them reach ${file}`; continue; }
    const by = new Set();
    for (const i of reaching) for (const id of nodeIds.get(i) || []) { by.add(id); if (!ids.has(id)) ids.set(id, `it ${sectionWhy(nodeReach, i, file)}`); }
    if (by.size) notes.push([file, 'reached by sections', `the ${by.size} section${by.size === 1 ? '' : 's'} whose code in node imports, runs, reads or lists it`]);
  }
  if (!all && areas.size >= 4) all = `${areas.size} areas (${[...areas].join(', ')}): four and more run everything`;
  const units = { all: Boolean(all), files: new Map() };
  if (!all) {
    for (const [u, why] of unitsFor(graph, changed)) units.files.set(u, why);
    for (const u of map.always) if (!units.files.has(u)) units.files.set(u, 'always (a folder scanner)');
  }
  const sections = { all: Boolean(all), ids: new Map() };
  if (!all) {
    const homes = homesOf(nodeIds);
    if (ctx.homes) for (const [id, area] of ctx.homes) if (!homes.has(id)) homes.set(id, area);
    for (const s of listed) {
      const of = areasOfSection(map, s.id, homes.get(s.id));
      const hit = of.find((a) => areas.has(a));
      if (hit) sections.ids.set(s.id, of[0] === hit ? `area ${hit}` : `area ${hit} (it also sweeps it)`);
    }
    for (const [id, why] of ids) if (!sections.ids.has(id)) sections.ids.set(id, why);
    if (smoke) for (const id of map.smoke.sections) if (!sections.ids.has(id)) sections.ids.set(id, 'the smoke');
  }
  return { whole: Boolean(all), why: all || '', units, sections, areas, notes };
}
