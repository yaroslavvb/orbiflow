// test-areas.test.js — the selector's graph (tools/lib/test-graph.mjs): which unit files a change reaches. On a small
// tree made here, one case of each edge (import, run, read, scan) and what must not count as one; then the edges of
// this tree that the selector exists for, such as a unit file that starts tools/check.mjs, which imports src/turn.js
// (the harness reader's case, Sun 13 Dec 2026: a change to turn.js did not pick it).
//
// Then the map (tools/test-areas.json), held to the tree: each file the page is built from has one area; each id the
// map names is a registered section (node tools/check.mjs --list-json) or retired; each registered section has a
// home; smoke and always name what is there; and the kinds of change on fixed inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  graphOf, unitsFor, whyReached, reachOf, isUnitFile, tokensOf, treeOf, withGone, readMap, srcLinesOf, kindOf,
  outlineOfCheck, idsOfOutline, sectionReachOf, sectionsReaching, sectionWhy, factsOf, selectFor, SECTIONS_START, SECTIONS_END,
  sectionUnitsOf, idsOfSections, homesOf, areasOfSection, sectionFileArea, mapOf,
} from '../tools/lib/test-graph.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The sections tools/check.mjs registers, as --list-json gives them (it does nothing under node --test's own flag). */
let listedOnce = null;
function registered() {
  if (listedOnce) return listedOnce;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'check.mjs'), '--list-json'], { encoding: 'utf8', env, maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, `node tools/check.mjs --list-json: ${r.stderr}`);
  listedOnce = JSON.parse(r.stdout);
  return listedOnce;
}
let graphOnce = null;
const treeGraph = () => (graphOnce ||= graphOf(ROOT));

function treeWith(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-test-graph-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

const HEAD = "import fs from 'node:fs';\nimport os from 'node:os';\nimport path from 'node:path';\nimport { spawnSync } from 'node:child_process';\nconst ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');\n";
const SMALL = {
  'src/a.js': "import { b } from './b.js';\nexport const a = b;\n",
  'src/b.js': 'export const b = 1;\n',
  'src/c.js': "import { d } from './d.js';\nexport const c = d;\n",
  'src/d.js': 'export const d = 2;\n',
  'src/e.js': "import { e2 } from './e2.js';\nexport const e = e2;\n",
  'src/e2.js': 'export const e2 = 3;\n',
  'src/f.js': 'export const f = 4;\n',
  'tools/t.mjs': "import path from 'node:path';\nimport { fileURLToPath } from 'node:url';\nconst here = path.dirname(fileURLToPath(import.meta.url));\nconst E = await import(path.join(here, '..', 'src', 'e.js'));\nconsole.log(E.e);\n",
  // import: through every chain
  'test/imports.test.js': "import { a } from '../src/a.js';\n",
  // read: the file is reached, what it imports is not
  'test/reads.test.js': `${HEAD}const text = fs.readFileSync(path.join(ROOT, 'src', 'c.js'), 'utf8');\n`,
  // run: a tool a test starts, and what the tool imports, even by a path put together in the call
  'test/runs.test.js': `${HEAD}spawnSync(process.execPath, [path.join(ROOT, 'tools', 't.mjs')]);\n`,
  // a test that starts its tool through a helper of another file
  'test/names-a-tool.test.js': `${HEAD}import { start } from './_start.js';\nstart(path.join(ROOT, 'tools', 't.mjs'));\n`,
  'test/_start.js': "import { spawnSync } from 'node:child_process';\nexport const start = (f) => spawnSync(process.execPath, [f]);\n",
  // scan: a listing of src/, by a name set to the folder
  'test/scans.test.js': `${HEAD}const SRC = new URL('../src/', import.meta.url);\nfor (const f of fs.readdirSync(SRC)) fs.readFileSync(new URL(f, SRC));\n`,
  // no scan of the tree: a listing of a temporary folder; and a listing of a folder handed to a function by its default
  'test/temp.test.js': `${HEAD}const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));\nfs.readdirSync(tmp);\nimport '../src/f.js';\n`,
  'test/default.test.js': `${HEAD}export function cards(dir = path.join(ROOT, 'cards')) { return fs.readdirSync(dir); }\n`,
  'cards/one.json': '{}\n',
  // a module taken away still reaches the unit files that import it
  'test/gone.test.js': "import '../src/gone.js';\n",
  // a comment and a string are no import
  'test/words.test.js': "// import { e } from '../src/e.js';\nconst said = \"import { e } from '../src/e.js'\";\n/* import '../src/e.js' */\nexport { said };\n",
  // a file that imports by a path it puts together elsewhere (a lab's loader, `import(new URL(s.file, base).href)`):
  // the code files it names are imported, and what they import is followed
  'tools/lab.mjs': "const load = (href) => import(href);\nconst FILES = ['src/m.js'];\nexport const all = () => Promise.all(FILES.map((f) => load(new URL(`../${f}`, import.meta.url).href)));\n",
  'src/m.js': "import { m2 } from './m2.js';\nexport const m = m2;\n",
  'src/m2.js': 'export const m2 = 5;\n',
  'test/lab.test.js': "import { all } from '../tools/lab.mjs';\nawait all();\n",
  // a loader: a function that imports `./steps/${name}.mjs` by its parameter; the names its calls hand it are imported
  'tools/steps.mjs': "async function part(name) { return import(new URL(`./steps/${name}.mjs`, import.meta.url).href); }\nexport const go = () => part('alpha');\n",
  'tools/steps/alpha.mjs': "import { k } from '../../src/k.js';\nexport const alpha = k;\n",
  'src/k.js': 'export const k = 8;\n',
  'test/steps.test.js': "import { go } from '../tools/steps.mjs';\nawait go();\n",
  // a re-export is an import (followed: what it re-exports from imports in turn)
  'tools/re.mjs': "export { h } from '../src/h.js';\nexport * from '../src/h2.js';\n",
  'src/h.js': "import { h3 } from './h3.js';\nexport const h = h3;\n",
  'src/h3.js': 'export const h3 = 6;\n',
  'src/h2.js': "import { h4 } from './h4.js';\nexport const h2 = h4;\n",
  'src/h4.js': 'export const h4 = 7;\n',
  'test/re.test.js': "import { h } from '../tools/re.mjs';\nexport { h };\n",
};

test('each kind of edge reaches what it should, and nothing else, on a small tree', (t) => {
  const dir = treeWith(t, SMALL);
  const g = graphOf(dir);
  const reached = (file) => [...unitsFor(g, [file]).keys()].sort();
  assert.deepEqual(reached('src/a.js'), ['test/imports.test.js', 'test/scans.test.js']);
  assert.deepEqual(reached('src/b.js'), ['test/imports.test.js', 'test/scans.test.js'], 'an import is followed through every chain');
  assert.deepEqual(reached('src/c.js'), ['test/reads.test.js', 'test/scans.test.js']);
  assert.deepEqual(reached('src/d.js'), ['test/scans.test.js'], 'a file read as text is not followed');
  assert.deepEqual(reached('src/e.js'), ['test/names-a-tool.test.js', 'test/runs.test.js', 'test/scans.test.js']);
  assert.deepEqual(reached('src/e2.js'), ['test/names-a-tool.test.js', 'test/runs.test.js', 'test/scans.test.js'], "what a started tool imports is followed");
  assert.deepEqual(reached('tools/t.mjs'), ['test/names-a-tool.test.js', 'test/runs.test.js']);
  assert.deepEqual(reached('src/new.js'), ['test/scans.test.js'], 'a file the tree does not have yet is in the folder a test lists');
  assert.deepEqual(reached('src/gone.js'), ['test/gone.test.js', 'test/scans.test.js']);
  assert.deepEqual(reached('src/f.js'), ['test/scans.test.js', 'test/temp.test.js'], 'a temporary folder listed is no folder of the tree');
  assert.deepEqual(reached('cards/two.json'), ['test/default.test.js'], "a parameter's default names the folder listed");
  assert.deepEqual(reached('test/_start.js'), ['test/_start.js', 'test/names-a-tool.test.js'], 'a helper under test/ is run by node --test too');
  assert.deepEqual(reached('README.md'), []);
  assert.deepEqual(reached('src/m2.js'), ['test/lab.test.js', 'test/scans.test.js'], 'a code file named by a file that imports by a path it puts together is imported');
  assert.deepEqual(reached('src/h3.js'), ['test/re.test.js', 'test/scans.test.js'], 'export { x } from');
  assert.deepEqual(reached('src/h4.js'), ['test/re.test.js', 'test/scans.test.js'], 'export * from');
  assert.equal(whyReached(g, 'test/re.test.js', 'src/h3.js'), 'imports tools/re.mjs, which imports src/h.js, which imports src/h3.js');
  assert.equal(whyReached(g, 'test/lab.test.js', 'src/m2.js'), 'imports tools/lab.mjs, which imports src/m.js, which imports src/m2.js');
  assert.deepEqual(reached('src/k.js'), ['test/scans.test.js', 'test/steps.test.js'], "a name a loader's call hands it");
  assert.equal(whyReached(g, 'test/steps.test.js', 'src/k.js'), 'imports tools/steps.mjs, which imports tools/steps/alpha.mjs, which imports src/k.js');
  assert.equal(whyReached(g, 'test/runs.test.js', 'src/e2.js'), 'runs tools/t.mjs, which imports src/e.js, which imports src/e2.js');
  assert.equal(whyReached(g, 'test/reads.test.js', 'src/c.js'), 'reads src/c.js');
  assert.equal(whyReached(g, 'test/scans.test.js', 'src/new.js'), 'lists src/');
});

// The lane enough's trace of the whole unit suite (Mon 14 Dec 2026: every module each unit file loaded and every file
// it read or listed, put to the graph) found two reaches it did not follow. test/plan-rules.test.js lists src/ by a
// function of another file, planFilesOf(path.join(ROOT, 'src')) of tools/lib/plan-proof.mjs, and loads each plan file:
// a change of src/plan-fluid-loop.js did not bring it. test/episode-entry.test.js reads its fixtures by
// path.join(FIXTURES, `${name}.sent.jsonl`): a fixture changed did not bring it. Here on a small tree of its own.
test("a listing whose folder another file's caller hands it; a file read by a name put together and an ending", (t) => {
  const dir = treeWith(t, {
    'src/a.js': 'export const a = 1;\n',
    'src/plan-x.js': 'export const x = 1;\n',
    'cards/c.json': '{}\n',
    // a function that lists what its parameter hands it, as an arrow with an expression for its body, and one written out
    'tools/lister.mjs': "import fs from 'node:fs';\nexport const filesOf = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);\nexport function namesOf(dir) { return fs.readdirSync(dir); }\nexport function second(label, dir) { return fs.readdirSync(dir).map((f) => `${label}${f}`); }\n",
    'test/lists-by-helper.test.js': `${HEAD}import { filesOf } from '../tools/lister.mjs';\nfilesOf(path.join(ROOT, 'src'));\n`,
    'test/lists-renamed.test.js': `${HEAD}import { namesOf as names } from '../tools/lister.mjs';\nnames(path.join(ROOT, 'cards'));\n`,
    // (the folder its second parameter hands it, and not the one its first does)
    'data/d.json': '{}\n',
    'test/lists-second.test.js': `${HEAD}import { second } from '../tools/lister.mjs';\nsecond(path.join(ROOT, 'cards'), path.join(ROOT, 'data'));\n`,
    // a folder that is not there (found by ROOT alone: the top) and a temporary one hand over nothing of the tree
    'test/lists-nothing-there.test.js': `${HEAD}import { filesOf } from '../tools/lister.mjs';\nfilesOf(path.join(ROOT, 'no-such-folder'));\nfilesOf(fs.mkdtempSync(path.join(os.tmpdir(), 'x-')));\n`,
    'test/fixtures/out/one.out.json': '{}\n', 'test/fixtures/out/two.out.json': '{}\n', 'test/fixtures/out/three.in.json': '{}\n',
    'test/reads-by-ending.test.js': `${HEAD}const FIX = path.join(ROOT, 'test', 'fixtures', 'out');\nfor (const n of ['one', 'two']) fs.readFileSync(path.join(FIX, \`\${n}.out.json\`), 'utf8');\n`,
  });
  const g = graphOf(dir);
  const reached = (file) => [...unitsFor(g, [file]).keys()].sort();
  assert.deepEqual(reached('src/plan-x.js'), ['test/lists-by-helper.test.js'], 'the caller lists the folder it hands over');
  assert.deepEqual(reached('src/plan-new.js'), ['test/lists-by-helper.test.js'], 'a file not there yet, in that folder');
  assert.equal(whyReached(g, 'test/lists-by-helper.test.js', 'src/a.js'), 'lists src/');
  assert.deepEqual(reached('cards/c.json'), ['test/lists-renamed.test.js'], 'a name taken with `as`, of a function written out; not the folder of a parameter that is not listed');
  assert.deepEqual(reached('data/d.json'), ['test/lists-second.test.js'], 'the folder of the parameter that is listed, the second');
  assert.deepEqual(reached('test/another.test.js'), [], 'a folder that is not there, and a temporary one: no folder of the tree');
  assert.deepEqual(reached('test/fixtures/out/one.out.json'), ['test/reads-by-ending.test.js']);
  assert.equal(whyReached(g, 'test/reads-by-ending.test.js', 'test/fixtures/out/two.out.json'), 'reads test/fixtures/out/two.out.json');
  assert.deepEqual(reached('test/fixtures/out/three.in.json'), [], 'another ending');
});

// The review of the lane enough (Mon 14 Dec 2026, S2): reading an arrow with an expression for its body as a function
// (08fdb97) made a listing of what its parameter hands it list only the folders its calls in its own file hand over.
// Where the file exports the arrow, or hands it about, a caller the graph does not follow may hand it any folder: by a
// namespace (`L.filesOf(dir)`), through a re-export, as a member of an object it is handed in. Such a listing lists each
// folder its file names too, as before the lane; one that never leaves its file is read by its calls; and a function
// written with braces keeps what its calls and its default hand it (opened alike, it would bring test/cards.test.js to
// every file of data/).
test('an arrow that lists what its parameter hands it, which its file exports or hands about, lists each folder its file names too', (t) => {
  const named = "export const SRC_NAME = 'src';\n";
  const dir = treeWith(t, {
    'src/a.js': 'export const a = 1;\n',
    'data/d.json': '{}\n',
    'cards/c.json': '{}\n',
    // exported, and called in its own file with data/ alone
    'tools/lister.mjs': `${HEAD}export const filesOf = (dir) => fs.readdirSync(dir);\nexport const DATA = filesOf(path.join(ROOT, 'data'));\n${named}`,
    'test/ns.test.js': `${HEAD}import * as L from '../tools/lister.mjs';\nL.filesOf(path.join(ROOT, 'src'));\n`,
    'test/named.test.js': `${HEAD}import { filesOf } from '../tools/lister.mjs';\nfilesOf(path.join(ROOT, 'cards'));\n`,
    'tools/again.mjs': "export { filesOf } from './lister.mjs';\n",
    'test/re.test.js': `${HEAD}import { filesOf } from '../tools/again.mjs';\nfilesOf(path.join(ROOT, 'src'));\n`,
    // exported, handing its parameter on to a lister that never leaves the file
    'tools/passes.mjs': `${HEAD}const own = (d) => fs.readdirSync(d);\nexport const filesOf = (dir) => own(dir);\nexport const DATA = filesOf(path.join(ROOT, 'data'));\n${named}`,
    'test/passes.test.js': `${HEAD}import * as P from '../tools/passes.mjs';\nP.filesOf(path.join(ROOT, 'src'));\n`,
    // not exported, but handed about in an object that is
    'tools/handed.mjs': `${HEAD}const own = (dir) => fs.readdirSync(dir);\nown(path.join(ROOT, 'data'));\nexport const api = { own };\n${named}`,
    'test/handed.test.js': `${HEAD}import { api } from '../tools/handed.mjs';\napi.own(path.join(ROOT, 'src'));\n`,
    // never leaves its file: what its one call hands it, data/
    'tools/local.mjs': `${HEAD}const own = (dir) => fs.readdirSync(dir);\nexport const DATA = own(path.join(ROOT, 'data'));\n${named}`,
    'test/local.test.js': "import { DATA } from '../tools/local.mjs';\nexport { DATA };\n",
    // a function written with braces, exported, read by its default (cards/) as before
    'tools/braces.mjs': `${HEAD}export function cardsOf(dir = path.join(ROOT, 'cards')) { return fs.readdirSync(dir); }\n${named}`,
    'test/braces.test.js': "import { cardsOf } from '../tools/braces.mjs';\ncardsOf();\n",
  });
  const g = graphOf(dir);
  const reached = (file) => [...unitsFor(g, [file]).keys()].sort();
  assert.deepEqual(reached('src/a.js'), ['test/handed.test.js', 'test/named.test.js', 'test/ns.test.js', 'test/passes.test.js', 'test/re.test.js'], 'a namespace, a re-export, an object it is handed in, one that hands its parameter on, and any file that imports it: each folder the file names');
  assert.equal(whyReached(g, 'test/ns.test.js', 'src/a.js'), 'imports tools/lister.mjs, which lists src/');
  assert.deepEqual(reached('data/d.json'), ['test/handed.test.js', 'test/local.test.js', 'test/named.test.js', 'test/ns.test.js', 'test/passes.test.js', 'test/re.test.js'], 'what its own calls hand it');
  assert.deepEqual(reached('cards/c.json'), ['test/braces.test.js', 'test/named.test.js'], 'a caller by name, and the default of a function written with braces');
  assert.deepEqual([...g.facts.get('tools/local.mjs').scans], ['data'], 'an arrow that never leaves its file: what its calls hand it');
  assert.deepEqual([...g.facts.get('tools/braces.mjs').scans], ['cards'], 'a function written with braces: its default, as before');
});

test("on this tree: plan-rules.test.js lists src/ by planFilesOf, and episode-entry.test.js reads its fixtures by a name and an ending", () => {
  const g = treeGraph();
  assert.equal(whyReached(g, 'test/plan-rules.test.js', 'src/plan-fluid-loop.js'), 'lists src/');
  assert.equal(whyReached(g, 'test/episode-entry.test.js', 'test/fixtures/episode-entry/page.sent.jsonl'), 'reads test/fixtures/episode-entry/page.sent.jsonl');
  assert.equal(whyReached(g, 'test/episode-entry.test.js', 'test/fixtures/episode-entry/bare.stored.json'), 'reads test/fixtures/episode-entry/bare.stored.json');
});

// The second look's finding D1 (Sun 13 Dec 2026): a file the change took away brought none of what ran it, read it or
// imported it by a path put together (`rm tools/main-check.mjs` left out test/main-check.test.js, which runs it), as the
// graph counted a named file only while it was there. withGone keeps the names a change takes away: the change chooses
// what it chooses when those files are merely changed. Nothing is read from them, and none is a unit file to run.
test('a file taken away (deleted, or the old name of one renamed) brings what imports, runs, reads or lists it; it is no unit file to run', (t) => {
  const dir = treeWith(t, {
    ...SMALL,
    'test/lists-steps.test.js': `${HEAD}fs.readdirSync(path.join(ROOT, 'tools', 'steps'));\n`,
    'test/imports-tool.test.js': `${HEAD}const T = await import(path.join(ROOT, 'tools', 't.mjs'));\nexport { T };\n`,
  });
  const reached = (g, files) => [...unitsFor(g, files).keys()].sort();
  const changed = ['tools/t.mjs', 'src/c.js', 'src/c2.js', 'src/m.js', 'tools/steps/alpha.mjs', 'test/words.test.js'];
  const before = graphOf(dir);
  const want = reached(before, changed).filter((u) => u !== 'test/words.test.js');
  assert.deepEqual(want, ['test/imports-tool.test.js', 'test/lab.test.js', 'test/lists-steps.test.js', 'test/names-a-tool.test.js', 'test/reads.test.js', 'test/runs.test.js', 'test/scans.test.js', 'test/steps.test.js']);
  // a tool that is run, a module imported by a path put together, a unit file: deleted; tools/steps/ with its one file
  // (git leaves no empty folder); src/c.js, read as text, renamed to src/c2.js
  for (const f of ['tools/t.mjs', 'src/m.js', 'test/words.test.js']) fs.rmSync(path.join(dir, f));
  fs.rmSync(path.join(dir, 'tools', 'steps'), { recursive: true });
  fs.renameSync(path.join(dir, 'src', 'c.js'), path.join(dir, 'src', 'c2.js'));
  const bare = treeOf(dir), tree = withGone(bare, changed);
  assert.deepEqual([...tree.gone].sort(), ['src/c.js', 'src/m.js', 'test/words.test.js', 'tools/steps/alpha.mjs', 'tools/t.mjs'], 'the names no longer there; the new name is there');
  assert.equal(tree.files, bare.files, 'what is there stays what is there');
  assert.ok(tree.dirs.has('tools/steps') && !bare.dirs.has('tools/steps'), 'the folder of a file taken away comes back with it');
  assert.equal(withGone(bare, ['src/a.js']), bare, 'nothing taken away: the tree itself');
  const g = graphOf(dir, { tree });
  assert.deepEqual(reached(g, changed), want, 'the same unit files as for the files changed, but the unit file taken away');
  assert.ok(!g.units.includes('test/words.test.js') && !g.facts.has('tools/t.mjs'), 'a gone name is no unit file, and nothing is read from it');
  assert.equal(whyReached(g, 'test/runs.test.js', 'tools/t.mjs'), 'runs tools/t.mjs');
  assert.equal(whyReached(g, 'test/imports-tool.test.js', 'tools/t.mjs'), 'imports tools/t.mjs', 'imported by a path put together, not run');
  assert.equal(whyReached(g, 'test/reads.test.js', 'src/c.js'), 'reads src/c.js');
  assert.equal(whyReached(g, 'test/lab.test.js', 'src/m.js'), 'imports tools/lab.mjs, which imports src/m.js');
  assert.equal(whyReached(g, 'test/steps.test.js', 'tools/steps/alpha.mjs'), 'imports tools/steps.mjs, which imports tools/steps/alpha.mjs');
  assert.equal(whyReached(g, 'test/lists-steps.test.js', 'tools/steps/alpha.mjs'), 'lists tools/steps/');
});

// The sections of a tools/check.mjs, each with what its code in node reaches: its own statement, a helper between
// sections, a helper of the head made from what the head imports, and the library every section stands on; an import,
// a read, a listing, a run, and a chain two steps on. (On this tree no section reads a file directly: the case is here.)
test("the sections' reach on a small tree: what each one's code in node imports, runs, reads or lists, its own or its helpers'", (t) => {
  const dir = treeWith(t, {
    'src/x.js': "import { y } from './y.js';\nexport const x = y;\n",
    'src/y.js': "import { y2 } from './y2.js';\nexport const y = y2;\n",
    'src/y2.js': 'export const y2 = 1;\n',
    'src/z.js': 'export const z = 2;\n',
    'src/w.js': 'export const w = 3;\n',
    'tools/lib/lib.mjs': 'export const idOf = (n) => `sec:${n[0]}`;\n',
    'tools/list.mjs': 'export const precoded = [];\n',
    'tools/run-me.mjs': 'console.log(1);\n',
    'data/d.json': '{}\n',
    'cards/one.json': '{}\n',
    'tools/check.mjs': [
      "import fs from 'node:fs';",
      "import path from 'node:path';",
      "import { execFileSync } from 'node:child_process';",
      "import { idOf } from './lib/lib.mjs';",
      'const here = path.dirname(new URL(import.meta.url).pathname);',
      "const X = await import(path.join(here, '..', 'src', 'x.js'));",
      'const frame = () => X.x + 1;',
      'const SECTIONS = [];',
      'const section = (name, fn) => SECTIONS.push({ id: idOf(name), name, fn });',
      SECTIONS_START,
      "section('a: imports a tool', async () => { const { precoded } = await import(path.join(here, 'list.mjs')); return precoded; });",
      "const Z = await import(path.join(here, '..', 'src', 'z.js'));",
      "section('b: a helper between sections', async () => Z.z);",
      "section('c: a helper of the head', async () => frame());",
      "section('d: reads a file', async () => fs.readFileSync(path.join(here, '..', 'data', 'd.json'), 'utf8'));",
      "section('e: lists a folder', async () => fs.readdirSync(path.join(here, '..', 'cards')));",
      "section('f: runs a tool', async () => execFileSync(process.execPath, [path.join(here, 'run-me.mjs')]));",
      "section('g: imports by bare names', async () => { const imp = (f) => import(path.join(here, '..', 'src', f)); return Promise.all(['w'].map((f) => imp(f + '.js'))); });",
      SECTIONS_END,
      'console.log(SECTIONS.length);',
    ].join('\n') + '\n',
  });
  const g = graphOf(dir), text = fs.readFileSync(path.join(dir, 'tools', 'check.mjs'), 'utf8'), outline = outlineOfCheck(text);
  const listed = ['a: imports a tool', 'b: a helper between sections', 'c: a helper of the head', 'd: reads a file', 'e: lists a folder', 'f: runs a tool', 'g: imports by bare names'].map((name) => ({ id: `sec:${name[0]}`, name }));
  const ids = idsOfOutline(outline, listed), reach = sectionReachOf(text, g, outline);
  assert.ok(ids, 'the seven sections found in order');
  const statementOf = (id) => [...ids].find(([, l]) => l.includes(id))[0];
  const who = (file) => [...sectionsReaching(reach, file)].flatMap((i) => ids.get(i)).sort();
  const why = (file, id) => sectionWhy(reach, statementOf(id), file);
  assert.deepEqual(who('tools/list.mjs'), ['sec:a']);
  assert.equal(why('tools/list.mjs', 'sec:a'), 'imports tools/list.mjs');
  assert.deepEqual(who('src/z.js'), ['sec:b']);
  assert.equal(why('src/z.js', 'sec:b'), 'uses Z (tools/check.mjs:12), which imports src/z.js');
  assert.deepEqual(who('src/x.js'), ['sec:c']);
  assert.deepEqual(who('src/y.js'), ['sec:c'], 'one step on: what the head\'s import imports');
  assert.equal(why('src/y.js', 'sec:c'), 'uses frame (tools/check.mjs:7), which uses X (tools/check.mjs:6), which imports src/x.js, which imports src/y.js');
  // (and through every chain, not one step only: the second look's V8, Sun 13 Dec 2026)
  assert.deepEqual(who('src/y2.js'), ['sec:c'], 'two steps on');
  assert.equal(why('src/y2.js', 'sec:c'), 'uses frame (tools/check.mjs:7), which uses X (tools/check.mjs:6), which imports src/x.js, which imports src/y.js, which imports src/y2.js');
  assert.deepEqual(who('data/d.json'), ['sec:d']);
  assert.equal(why('data/d.json', 'sec:d'), 'reads data/d.json');
  assert.deepEqual(who('cards/two.json'), ['sec:e'], 'a file not there yet, in a folder a section lists');
  assert.equal(why('cards/two.json', 'sec:e'), 'lists cards/');
  assert.deepEqual(who('tools/run-me.mjs'), ['sec:f']);
  assert.equal(why('tools/run-me.mjs', 'sec:f'), 'runs tools/run-me.mjs');
  assert.deepEqual(who('src/w.js'), ['sec:g'], "a bare name given its ending where the section imports by a path it puts together");
  assert.equal(why('src/w.js', 'sec:g'), 'imports src/w.js');
  assert.deepEqual(who('tools/lib/lib.mjs'), ['sec:a', 'sec:b', 'sec:c', 'sec:d', 'sec:e', 'sec:f', 'sec:g'], 'every section stands on section(), made from idOf');
  assert.equal(why('tools/lib/lib.mjs', 'sec:d'), 'uses section (tools/check.mjs:9), which uses idOf (tools/check.mjs:4), which imports tools/lib/lib.mjs');
  assert.deepEqual(who('src/a-file-no-section-names.js'), []);
  // the files taken away (the second look's D1): each still brings the sections that import, read, run it, or import it
  // by a bare name, as when it is changed
  const away = ['tools/list.mjs', 'src/z.js', 'data/d.json', 'tools/run-me.mjs', 'src/w.js'];
  for (const f of away) fs.rmSync(path.join(dir, f));
  const reachGone = sectionReachOf(text, graphOf(dir, { tree: withGone(treeOf(dir), away) }), outline);
  for (const f of away) assert.deepEqual([...sectionsReaching(reachGone, f)].flatMap((i) => ids.get(i)).sort(), who(f), `${f}, taken away`);
  assert.equal(sectionWhy(reachGone, statementOf('sec:g'), 'src/w.js'), 'imports src/w.js');
});

// The split (the tests' spec, lane split): the sections leave tools/check.mjs for files of their own, one area a
// commit, so the selector reads both layouts. A small tree half split: two sections still in tools/check.mjs (one
// spreads a helper of the head, `...helper()`, which the reader took for a member until Sun 13 Dec 2026), three in
// files of tools/check/<area>/ (one imports a helper of tools/check/helpers/ made from src/z.js; one reads a file and
// imports a tool by paths made from the harness's `here`, tools/; one imports by bare names given an ending), loaded
// in place by tools/check.mjs as the split leaves them.
const SPLIT = {
  'package.json': '{"name":"orbiflow-fixture","type":"module"}\n',
  'src/x.js': "import { y } from './y.js';\nexport const x = y;\n",
  'src/y.js': 'export const y = 1;\n',
  'src/z.js': 'export const z = 2;\n',
  'src/w.js': 'export const w = 3;\n',
  'data/d.json': '{}\n',
  'tools/lib/lib.mjs': 'export const idOf = (n) => `sec:${n[0]}`;\n',
  'tools/list.mjs': 'export const precoded = [];\n',
  'tools/check/harness.mjs': [
    "import path from 'node:path';",
    "import { fileURLToPath } from 'node:url';",
    "import { idOf } from '../lib/lib.mjs';",
    "export const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');",
    'export const SECTIONS = [];',
    'export const section = (name, fn) => SECTIONS.push({ id: idOf(name), name, fn });',
  ].join('\n') + '\n',
  'tools/check/helpers/zed.mjs': "import path from 'node:path';\nimport { here } from '../harness.mjs';\nexport const Z = await import(path.join(here, '..', 'src', 'z.js'));\n",
  'tools/check/one/a.mjs': "import { section } from '../harness.mjs';\nimport { Z } from '../helpers/zed.mjs';\n\n// ---- a: a file that uses a helper\nsection('a: a file that uses a helper', async () => Z.z);\n",
  'tools/check/two/b.mjs': "import fs from 'node:fs';\nimport path from 'node:path';\nimport { here, section } from '../harness.mjs';\n\nsection('b: reads a file and imports a tool', async () => { const { precoded } = await import(path.join(here, 'list.mjs')); return [precoded, fs.readFileSync(path.join(here, '..', 'data', 'd.json'), 'utf8')]; });\n",
  'tools/check/two/c.mjs': "import path from 'node:path';\nimport { here, section } from '../harness.mjs';\n\nsection('c: imports by bare names', async () => { const imp = (f) => import(path.join(here, '..', 'src', f)); return Promise.all(['w'].map((f) => imp(f + '.js'))); });\n",
  'tools/check.mjs': [
    "import path from 'node:path';",
    "import { here, section, SECTIONS } from './check/harness.mjs';",
    "const X = await import(path.join(here, '..', 'src', 'x.js'));",
    'const helper = () => ({ v: X.x });',
    SECTIONS_START,
    "section('d: inline, spreads a helper of the head', async () => ({ ...helper() }));",
    "await import('./check/one/a.mjs');",
    "section('e: inline, of the first area too', async () => 1);",
    "await import('./check/two/b.mjs');",
    "await import('./check/two/c.mjs');",
    SECTIONS_END,
    "if (process.argv.includes('--list-json')) console.log(JSON.stringify(SECTIONS.map(({ id, name }) => ({ id, name }))));",
  ].join('\n') + '\n',
};
const SPLIT_NAMES = ['d: inline, spreads a helper of the head', 'a: a file that uses a helper', 'e: inline, of the first area too', 'b: reads a file and imports a tool', 'c: imports by bare names'];
const SPLIT_LISTED = SPLIT_NAMES.map((name) => ({ id: `sec:${name[0]}`, name }));
/** The fixture's map: its sections' homes first (before the split), or with `also` alone (once the folders are the homes). */
const splitMap = ({ also = false, helpersInSpine = false } = {}) => mapOf({
  about: 'a fixture', areas: ['one', 'two', 'three'],
  spine: ['package.json', 'tools/check/harness.mjs', 'tools/check/sections.mjs', ...(helpersInSpine ? ['tools/check/helpers/**'] : [])],
  src: { 'src/x.js': 'one', 'src/y.js': 'one', 'src/z.js': 'two', 'src/w.js': 'three' }, noPage: ['data/**'],
  ...(also ? { also: { 'sec:a': ['three'] } } : { sections: { 'sec:d': ['one'], 'sec:a': ['one', 'three'], 'sec:e': ['one'], 'sec:b': ['two'], 'sec:c': ['two'] } }),
  retired: {}, smoke: { sections: ['sec:e'], units: [] }, always: [],
});
function splitCtx(dir, map) {
  const g = graphOf(dir), text = fs.readFileSync(path.join(dir, 'tools', 'check.mjs'), 'utf8'), outline = outlineOfCheck(text);
  const ids = idsOfSections(sectionUnitsOf({ outline, tree: g.tree, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8') }), SPLIT_LISTED);
  return { map, graph: g, listed: SPLIT_LISTED, sections: { reach: sectionReachOf(text, g, outline), ids }, check: { outline, ids, before: outline, hunks: [] } };
}

test('the split, half done: each section is found once, in a statement of tools/check.mjs or in a file of tools/check/<area>/', (t) => {
  const dir = treeWith(t, SPLIT);
  const g = graphOf(dir), outline = outlineOfCheck(fs.readFileSync(path.join(dir, 'tools', 'check.mjs'), 'utf8'));
  const units = sectionUnitsOf({ outline, tree: g.tree, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8') });
  assert.deepEqual(units.map((u) => (typeof u.key === 'string' ? u.key : 'tools/check.mjs')), ['tools/check.mjs', 'tools/check.mjs', 'tools/check/one/a.mjs', 'tools/check/two/b.mjs', 'tools/check/two/c.mjs']);
  const ids = idsOfSections(units, SPLIT_LISTED);
  assert.ok(ids);
  assert.deepEqual(ids.get('tools/check/one/a.mjs'), ['sec:a']);
  assert.deepEqual(ids.get(units[0].key), ['sec:d']);
  assert.deepEqual([...homesOf(ids)], [['sec:a', 'one'], ['sec:b', 'two'], ['sec:c', 'two']], 'a file\'s folder is its sections\' home');
  // what the node --list-json of this tools/check.mjs says (its files loaded in place, in order)
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'check.mjs'), '--list-json'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), SPLIT_LISTED);
  // a section found twice, a section not found, a written name no one registered: no story, so the selector takes all
  assert.equal(idsOfSections([...units, { key: 'tools/check/two/again.mjs', calls: [{ name: SPLIT_NAMES[3] }] }], SPLIT_LISTED), null, 'found twice');
  assert.equal(idsOfSections(units.filter((u) => u.key !== 'tools/check/two/c.mjs'), SPLIT_LISTED), null, 'not found');
  assert.equal(idsOfSections([...units, { key: 'tools/check/two/orphan.mjs', calls: [{ name: 'f: in a file no one loads' }] }], SPLIT_LISTED), null, 'a name no one registered');
  assert.equal(sectionFileArea('tools/check/two/b.mjs'), 'two');
  for (const f of ['tools/check/helpers/zed.mjs', 'tools/check/harness.mjs', 'tools/check/sections.mjs', 'tools/check.mjs', 'tools/check/two/deeper/x.mjs']) assert.equal(sectionFileArea(f), null, f);
});

test("the split, half done: what a file of sections reaches in node, through its helpers and from the harness's `here`", (t) => {
  const dir = treeWith(t, SPLIT);
  const { sections: { reach, ids } } = splitCtx(dir, splitMap());
  const who = (file) => [...sectionsReaching(reach, file)].flatMap((i) => ids.get(i)).sort();
  const keyOf = (id) => [...ids].find(([, l]) => l.includes(id))[0];
  const why = (file, id) => sectionWhy(reach, keyOf(id), file);
  assert.deepEqual(who('src/z.js'), ['sec:a']);
  assert.equal(why('src/z.js', 'sec:a'), 'imports tools/check/helpers/zed.mjs, which imports src/z.js');
  assert.deepEqual(who('data/d.json'), ['sec:b'], 'a path made from `here` is read from tools/');
  assert.equal(why('data/d.json', 'sec:b'), 'reads data/d.json');
  assert.deepEqual(who('tools/list.mjs'), ['sec:b']);
  assert.equal(why('tools/list.mjs', 'sec:b'), 'imports tools/list.mjs');
  assert.deepEqual(who('src/w.js'), ['sec:c'], 'a bare name given its ending, in a file of sections');
  assert.deepEqual(who('src/y.js'), ['sec:d'], 'a helper of the head used by a spread, one step on');
  assert.equal(why('src/y.js', 'sec:d'), 'uses helper (tools/check.mjs:4), which uses X (tools/check.mjs:3), which imports src/x.js, which imports src/y.js');
  assert.deepEqual(who('tools/lib/lib.mjs'), ['sec:a', 'sec:b', 'sec:c', 'sec:d', 'sec:e'], 'every section stands on the harness\'s section(), made from idOf');
  assert.equal(why('tools/lib/lib.mjs', 'sec:a'), 'imports tools/check/harness.mjs, which imports tools/lib/lib.mjs');
  assert.deepEqual(who('tools/check/helpers/zed.mjs'), ['sec:a'], 'a helper: the files that import it');
});

test('the split, half done: a file of sections brings its own sections and the smoke; a helper the files that import it; the harness everything', (t) => {
  const dir = treeWith(t, SPLIT);
  const pick2 = (map, files) => selectFor(splitCtx(dir, map), files);
  const ids = (sel) => sorted(sel.sections.ids.keys());
  const own = pick2(splitMap(), ['tools/check/one/a.mjs']);
  assert.equal(own.whole, false);
  assert.deepEqual(ids(own), ['sec:a', 'sec:e'], 'its own section and the smoke, not the other sections of its area');
  assert.equal(own.sections.ids.get('sec:a'), 'its file changed (tools/check/one/a.mjs)');
  assert.deepEqual(sorted(own.areas), [], 'a file of sections is no change of an area');
  const helper = pick2(splitMap(), ['tools/check/helpers/zed.mjs']);
  assert.equal(helper.whole, false);
  assert.deepEqual(ids(helper), ['sec:a', 'sec:e'], 'the file that imports it, and the smoke');
  assert.equal(helper.sections.ids.get('sec:a'), 'it imports tools/check/helpers/zed.mjs');
  assert.ok(pick2(splitMap({ helpersInSpine: true }), ['tools/check/helpers/zed.mjs']).whole, 'while the map has the helpers in the spine: everything');
  assert.ok(pick2(splitMap(), ['tools/check/harness.mjs']).whole, 'the harness');
  // a file of the page: its area's sections, home by the folder (b, c) or by the map (d, e, still in tools/check.mjs);
  // an area a section also sweeps (a); a section that reaches it (a, by its helper)
  const page = pick2(splitMap(), ['src/z.js']);
  assert.deepEqual(ids(page), ['sec:a', 'sec:b', 'sec:c', 'sec:e']);
  assert.equal(page.sections.ids.get('sec:b'), 'area two');
  const swept = pick2(splitMap(), ['src/w.js']);
  assert.deepEqual(ids(swept), ['sec:a', 'sec:c', 'sec:e']);
  assert.equal(swept.sections.ids.get('sec:a'), 'area three (it also sweeps it)');
  assert.deepEqual(ids(pick2(splitMap(), ['src/x.js'])), ['sec:a', 'sec:d', 'sec:e'], 'area one: d and e by the map, a by its folder');
});

test("the map with its sections' homes, and with `also` alone once the folders are the homes: the same choice where the homes are files", (t) => {
  const dir = treeWith(t, SPLIT);
  const before = splitMap(), after = splitMap({ also: true });
  assert.deepEqual(areasOfSection(before, 'sec:a', 'one'), ['one', 'three']);
  assert.deepEqual(areasOfSection(after, 'sec:a', 'one'), ['one', 'three']);
  assert.deepEqual(areasOfSection(before, 'sec:d'), ['one'], 'a section still in tools/check.mjs: the map\'s first area');
  assert.deepEqual(areasOfSection(after, 'sec:d'), [], 'with `also` alone the map holds no home: every section must be in a file');
  assert.deepEqual(areasOfSection(after, 'sec:b', 'two'), ['two']);
  // (d and e, still in tools/check.mjs, have no home in a map with `also` alone: they are left out of the comparison)
  const choice = (map, files) => sorted([...selectFor(splitCtx(dir, map), files).sections.ids].filter(([id]) => !['sec:d', 'sec:e'].includes(id)).map(([id, why]) => `${id} ${why}`));
  for (const files of [['src/z.js'], ['src/w.js'], ['tools/check/two/b.mjs'], ['tools/check/helpers/zed.mjs']]) {
    assert.deepEqual(choice(after, files), choice(before, files), files.join(' '));
  }
});

// The split done: tools/check.mjs holds no section, only the loading of the registry, tools/check/sections.mjs, which
// loads the files of sections in their order. A unit file that starts tools/check.mjs reaches what a helper of a file of
// sections imports, through the registry (the registry's names are read from where it stands).
test('the split done: the registry loads every file of sections, and a unit file that starts tools/check.mjs reaches through it', (t) => {
  const dir = treeWith(t, {
    ...SPLIT,
    'tools/check.mjs': [
      "import { SECTIONS } from './check/harness.mjs';",
      SECTIONS_START,
      "await import('./check/sections.mjs');",
      SECTIONS_END,
      "if (process.argv.includes('--list-json')) console.log(JSON.stringify(SECTIONS.map(({ id, name }) => ({ id, name }))));",
    ].join('\n') + '\n',
    'tools/check/sections.mjs': "export const FILES = [\n  'one/a.mjs',\n  'two/b.mjs',\n  'two/c.mjs',\n];\nfor (const f of FILES) await import(new URL(f, import.meta.url).href);\n",
    'test/runs-check.test.js': `${HEAD}spawnSync(process.execPath, [path.join(ROOT, 'tools', 'check.mjs'), '--list-json']);\n`,
  });
  const listed = SPLIT_LISTED.filter((s) => !['sec:d', 'sec:e'].includes(s.id));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'check.mjs'), '--list-json'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), listed, 'the registry\'s order is the order they register in');
  const g = graphOf(dir), text = fs.readFileSync(path.join(dir, 'tools', 'check.mjs'), 'utf8'), outline = outlineOfCheck(text);
  const ids = idsOfSections(sectionUnitsOf({ outline, tree: g.tree, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8') }), listed);
  assert.deepEqual([...ids.keys()], ['tools/check/one/a.mjs', 'tools/check/two/b.mjs', 'tools/check/two/c.mjs'], 'no section left in tools/check.mjs');
  assert.deepEqual([...g.facts.get('tools/check/sections.mjs').imports].sort(), ['tools/check/one/a.mjs', 'tools/check/two/b.mjs', 'tools/check/two/c.mjs']);
  assert.equal(whyReached(g, 'test/runs-check.test.js', 'src/z.js'), 'runs tools/check.mjs, which imports tools/check/sections.mjs, which imports tools/check/one/a.mjs, which imports tools/check/helpers/zed.mjs, which imports src/z.js');
  const ctx = { map: splitMap(), graph: g, listed, sections: { reach: sectionReachOf(text, g, outline), ids }, check: { outline, ids, before: outline, hunks: [] } };
  assert.ok(selectFor(ctx, ['tools/check/sections.mjs']).whole, 'the registry: everything');
  for (const line of [1, 3, 5]) assert.ok(selectFor({ ...ctx, check: { ...ctx.check, hunks: at(line) } }, ['tools/check.mjs']).whole, `tools/check.mjs, line ${line}: everything`);
  assert.deepEqual(sorted(selectFor(ctx, ['tools/check/two/c.mjs']).sections.ids.keys()), ['sec:c', 'sec:e'], 'a file of sections: its own, and the smoke the map names');
});

// The selector, end to end on a repository of its own half split: tools/test-for.mjs and its library copied in, a file
// of sections changed and not committed; --json names its sections and the smoke, and --area finds the homes by the
// folders, with the map of either form.
test('test-for on a tree half split: a changed file of sections, and an area whose sections stand in files', (t) => {
  for (const also of [false, true]) {
    const dir = treeWith(t, { ...SPLIT, 'tools/test-areas.json': `${JSON.stringify(Object.fromEntries(Object.entries(splitMap({ also })).filter(([k]) => !k.endsWith('Re'))), null, 1)}\n` });
    for (const rel of ['tools/test-for.mjs', 'tools/lib/test-graph.mjs']) fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
    const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
    delete env.NODE_TEST_CONTEXT;
    const git = (...a) => { const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); };
    git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'fixture');
    fs.appendFileSync(path.join(dir, 'tools', 'check', 'two', 'b.mjs'), '// a line more\n');
    const json = (...a) => { const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'test-for.mjs'), ...a, '--json'], { cwd: dir, encoding: 'utf8', env }); assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`); return JSON.parse(r.stdout); };
    const got = json();
    assert.deepEqual(got.changed, ['tools/check/two/b.mjs']);
    assert.equal(got.whole, false);
    assert.deepEqual(sorted(got.sections.ids.map((s) => s.id)), ['sec:b', 'sec:e'], `also=${also}: its own section and the smoke`);
    if (also) assert.equal(got.leftOut.byHome.two, 1, 'left out by home: c, of the folder two');
    // (and a, whose helper imports src/z.js, a file of the area)
    const area = json('--area', 'two'), whyOf = (id) => area.sections.ids.find((s) => s.id === id).why;
    assert.deepEqual(sorted(area.sections.ids.map((s) => s.id)), ['sec:a', 'sec:b', 'sec:c', 'sec:e'], `also=${also}: --area two`);
    assert.equal(whyOf('sec:b'), 'area two', `also=${also}: the folder two/ is b's home`);
    assert.equal(whyOf('sec:a'), 'it imports tools/check/helpers/zed.mjs, which imports src/z.js');
  }
});

test('the tokens: strings, templates, comments and regular expressions are told apart', () => {
  const toks = tokensOf("const r = /'[/]/g; const s = '/*'; // 'x'\nconst t = `a${b + `c${d}`}e` / 2; /* ' */ f(\"g\\\"h\");");
  const of = (k) => toks.filter((x) => x.t === k).map((x) => (k === 'tpl' ? x.parts : x.v));
  assert.deepEqual(of('re'), ["/'[/]/g"]);
  assert.deepEqual(of('str'), ['/*', 'g"h']);
  assert.deepEqual(of('tpl'), [['a', 'e'], ['c', '']]);
  assert.deepEqual(of('id'), ['const', 'r', 'const', 's', 'const', 't', 'b', 'd', 'f']);
  assert.equal(toks.find((x) => x.v === 'f').line, 2);
});

test('a word of the language after a dot is a property, and a division may follow it', () => {
  const res = (text) => tokensOf(text).filter((x) => x.t === 're').map((x) => x.v);
  assert.deepEqual(res('const a = next.of / 3, b = (it?.in / 2) + this.do / 4;'), []);
  // (as a word of the language it is as it was, and so after the three dots of a spread)
  assert.deepEqual(res('for (const x of /a,b/.source) f(x); f(...new /c/.constructor()); if (a) return /d/;'), ['/a,b/', '/c/', '/d/']);
  // (a quote that such a "regular expression" swallowed turned the text round, and the sections after it were none of the file's)
  const file = "section('one', () => { ok(next.of / 3 > a, 'it is so'); });\nsection('two', () => { ok(b / 2, 'and so'); });\nsection('three', () => {});\n";
  assert.deepEqual(tokensOf(file).filter((x, k, all) => x.t === 'str' && all[k - 2]?.v === 'section').map((x) => x.v), ['one', 'two', 'three']);
});

test('a unit file is what node --test runs with no paths given: this tool and its library among them', () => {
  for (const f of ['test/a.test.js', 'test/support.js', 'test/_gl-mock.js', 'tools/jerk-daily/test/x.mjs', 'collector/test/w.js', 'tools/test-for.mjs', 'tools/lib/test-graph.mjs', 'x/y-test.cjs', 'x/y_test.mjs', 'x/test.js']) {
    assert.ok(isUnitFile(f), f);
  }
  for (const f of ['src/latest.js', 'tools/check.mjs', 'test/check-baseline.json', 'node_modules/p/test/a.test.js', '.claude/w/test/a.test.js', 'tools/contest.mjs']) {
    assert.ok(!isUnitFile(f), f);
  }
});

test('on this tree: a tool a test starts brings what it imports, and the folder scanners take every file of their folder', () => {
  const g = treeGraph();
  const why = (unit, file) => whyReached(g, unit, file);
  // (the unit files are found, not named: the ids lane folds test/ratchet.test.js into gate-verdicts, which then starts
  // tools/check.mjs itself; the reviewer's finding M2, Sun 13 Dec 2026)
  const starts = (u, tool) => Boolean(g.facts.get(u)?.runs.has(tool));
  const first = g.units.filter((u) => starts(u, 'tools/check.mjs'));
  assert.ok(first.length >= 1, 'a unit file that starts tools/check.mjs');
  for (const u of first) {
    assert.deepEqual(reachOf(g, u).via.get('tools/check.mjs'), { from: u, kind: 'runs' }, u);
    assert.ok(reachOf(g, u).via.has('src/turn.js'), `${u}: what tools/check.mjs imports (src/turn.js), itself or through the files it loads`);
  }
  // (tools/check.mjs imported src/turn.js itself until the split; since, it loads the files of sections, which import
  // the helper that imports src/turn.js: the chain's words name the files between)
  const throughCheck = /^runs tools\/check\.mjs, which (?:.+, which )?imports src\/turn\.js$/;
  assert.ok(first.some((u) => throughCheck.test(why(u, 'src/turn.js'))), first.map((u) => `${u}: ${why(u, 'src/turn.js')}`).join('\n'));
  // two steps on: a unit file that starts tools/ratchet.mjs, which starts tools/check.mjs
  const second = g.units.filter((u) => starts(u, 'tools/ratchet.mjs') && !starts(u, 'tools/check.mjs'));
  assert.ok(second.length >= 1, 'a unit file that starts tools/ratchet.mjs and not tools/check.mjs');
  for (const u of second) assert.match(why(u, 'src/turn.js'), /runs tools\/check\.mjs, which (?:.+, which )?imports src\/turn\.js$/, u);
  assert.ok(second.some((u) => /^runs tools\/ratchet\.mjs, which runs tools\/check\.mjs, which (?:.+, which )?imports src\/turn\.js$/.test(why(u, 'src/turn.js'))), second.map((u) => `${u}: ${why(u, 'src/turn.js')}`).join('\n'));
  assert.match(why('test/by-case.test.js', 'src/a-file-not-there-yet.js'), /lists src\//);
  assert.match(why('test/stage-none.test.js', 'src/a-file-not-there-yet.js'), /lists src\//);
  assert.match(why('test/pacer-beats.test.js', 'src/vendor/motion/a-file-not-there-yet.js'), /lists src\//);
  assert.match(why('test/no-device-ids.test.js', 'cards/a-file-not-there-yet.json'), /lists the whole tree/);
  assert.match(why('test/fluid-sphere-gl.test.js', 'src/fluid-sphere-gl.js'), /^imports src\/fluid-sphere-gl\.js$/);
  assert.equal(why('test/fluid-sphere-gl.test.js', 'collector/src/worker.js'), '');
  // what the listing of a cache in the home folder lists is not the tree (tools/lib/playwright.mjs)
  assert.equal(why('test/test-browser.test.js', 'src/fluid-sphere-gl.js'), '');
});

test('the map: each file the page is built from has one area, and the map names no area it does not list', () => {
  const map = readMap(ROOT), { files } = treeOf(ROOT);
  const page = [...files].filter((f) => /^(src|cards|data)\//.test(f) && kindOf(map, f).kind !== 'noPage');
  assert.ok(page.length > 200, `${page.length} files of the page`);
  const wrong = page.map((f) => [f, srcLinesOf(map, f)]).filter(([, lines]) => lines.length !== 1).map(([f, lines]) => `${f}: ${lines.length ? lines.map((l) => l[0]).join(', ') : 'no line'}`);
  assert.deepEqual(wrong, [], 'a file the page is built from needs one line in the src of tools/test-areas.json');
  const named = new Set([...Object.values(map.src), ...Object.values(map.also || map.sections).flat()]);
  assert.deepEqual([...named].filter((a) => !map.areas.includes(a)), []);
  // (a folder of tools/check/ that holds sections is the home of its files: an area of the map)
  const folders = new Set([...files].map(sectionFileArea).filter(Boolean));
  assert.deepEqual([...folders].filter((a) => !map.areas.includes(a)), [], 'a folder of sections that is no area of the map');
});

// (the map gives each section its areas, its home first, under `sections`; once every section stands in a file of
// tools/check/<area>/, whose folder is its home, the map keeps the areas a section also sweeps, under `also`: both are
// read, areasOfSection)
test("the map: its ids are registered sections or retired ones, and every registered section has a home, its file's folder or the map's first area", () => {
  const map = readMap(ROOT), listed = registered(), ids = new Set(listed.map((s) => s.id)), lists = map.also || map.sections;
  assert.ok(listed.length > 200, `${listed.length} sections`);
  const unknown = Object.keys(lists).filter((id) => !ids.has(id) && !(id in map.retired));
  assert.deepEqual(unknown, [], 'an id of the map that tools/check.mjs does not register is a mistake, or retired with its reason');
  assert.deepEqual(Object.keys(map.retired).filter((id) => ids.has(id)), [], 'a retired id is registered again');
  const homes = homesOf(real().ids);
  const homeless = listed.filter((s) => !map.areas.includes(areasOfSection(map, s.id, homes.get(s.id))[0]));
  assert.deepEqual(homeless.map((s) => `${s.id} ${s.name.slice(0, 80)}`), [], 'a new section needs a home: a file of tools/check/<area>/, or while it stands in tools/check.mjs a line in the sections of tools/test-areas.json');
  // while the map gives the homes, a file of sections stands in the folder of its sections' home
  if (!map.also) {
    const astray = listed.filter((s) => homes.has(s.id) && homes.get(s.id) !== (map.sections[s.id] || [])[0]);
    assert.deepEqual(astray.map((s) => `${s.id} in ${homes.get(s.id)}/, its home ${(map.sections[s.id] || [])[0]}: ${s.name.slice(0, 60)}`), [], 'a section whose file stands in another area than its home');
  }
  assert.deepEqual(map.smoke.sections.filter((id) => !ids.has(id)), [], 'smoke names a section that is not registered');
});

test('the map: smoke and always name unit files that are there', () => {
  const map = readMap(ROOT);
  for (const f of [...map.smoke.units, ...map.always]) assert.ok(isUnitFile(f) && fs.existsSync(path.join(ROOT, f)), f);
  // (the four that list a folder; the sweep that keeps every driven browser away from the collector, which reads every tool and test; and the finder of names that nobody declares and of a merge's marks,
  // which reads every file there is)
  assert.deepEqual(map.always, ['test/pacer-beats.test.js', 'test/stage-none.test.js', 'test/no-device-ids.test.js', 'tools/jerk-daily/test/no-private.test.mjs', 'test/collector-guard.test.js', 'test/undeclared.test.js']);
});

test('the map: what a changed file is, on fixed inputs', () => {
  const map = readMap(ROOT);
  const cases = {
    'src/page.js': 'spine', 'src/vsync.js': 'spine', 'src/vendor/motion/motion-60hz.js': 'spine', 'src/page.template.html': 'spine',
    'tools/build.mjs': 'spine', 'tools/build-famous.mjs': 'spine', 'tools/lib/playwright.mjs': 'spine', 'package.json': 'spine',
    'tools/check/harness.mjs': 'spine',
    'src/fluid-sphere-gl.js': 'page fluid', 'src/skip-account.js': 'page meters', 'src/page-cards.js': 'page ui',
    'src/vendor/folding/groups.js': 'page unfold', 'cards/surfaces.json': 'page ui', 'data/famous-own.json': 'page ui',
    'test/drag.test.js': 'noPage', 'collector/src/worker.js': 'noPage', 'tools/perf/traces.mjs': 'noPage',
    'tools/jerk-daily/run.mjs': 'noPage', 'docs/index.html': 'noPage', 'AGENTS.md': 'noPage', 'cards/BRIEF.md': 'noPage',
    'tools/check.mjs': 'check', 'tools/check/fluid/jets.mjs': 'sections fluid',
    'tools/golden-frames.mjs': 'tool', 'tools/lib/ratchet.mjs': 'tool', 'tools/ratchet.mjs': 'tool',
    'src/a-module-the-map-does-not-name.js': 'unknown', 'LICENSE': 'unknown',
  };
  for (const [file, want] of Object.entries(cases)) {
    const k = kindOf(map, file);
    assert.equal([k.kind, k.area].filter(Boolean).join(' '), want, file);
  }
});

// ------------------------------------------------------------------------------------------------ the rules
let realOnce = null;
function real() {
  if (realOnce) return realOnce;
  const map = readMap(ROOT), graph = treeGraph(), listed = registered();
  const text = fs.readFileSync(path.join(ROOT, 'tools', 'check.mjs'), 'utf8'), outline = outlineOfCheck(text);
  const ids = idsOfSections(sectionUnitsOf({ outline, tree: graph.tree, read: (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8') }), listed);
  realOnce = { map, graph, listed, text, outline, ids, reach: sectionReachOf(text, graph, outline) };
  return realOnce;
}
/** The selector's choice for changed files; `hunks` as git gives them for tools/check.mjs. */
function pick(files, hunks = []) {
  const r = real();
  return selectFor({ map: r.map, graph: r.graph, listed: r.listed, sections: { reach: r.reach, ids: r.ids }, check: { outline: r.outline, ids: r.ids, before: r.outline, hunks } }, files);
}
const lineOf = (pred) => real().outline.statements.find(pred).first;
const at = (line) => [{ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }];
const areaIds = (area) => { const homes = homesOf(real().ids); return real().listed.filter((s) => areasOfSection(real().map, s.id, homes.get(s.id)).includes(area)).map((s) => s.id); };
const sorted = (it) => [...it].sort();

test('the rules: every registered section is found once, in a statement of tools/check.mjs or in a file of tools/check/<area>/', () => {
  const r = real();
  assert.ok(r.outline, 'the two markers are there');
  assert.ok(r.ids, 'the section() calls of its statements and of the files of sections tell the same story as --list-json');
  assert.deepEqual(sorted([...r.ids.values()].flat()), sorted(r.listed.map((s) => s.id)));
});

test('the rules: with nothing changed, the four folder scanners and no section', () => {
  const sel = pick([]);
  assert.equal(sel.whole, false);
  assert.deepEqual(sorted(sel.units.files.keys()), sorted(real().map.always));
  assert.equal(sel.sections.ids.size, 0);
});

test("the rules: a file of the page brings the unit files that reach it, its area's sections and the smoke", () => {
  const sel = pick(['src/fluid-sphere-gl.js']);
  assert.equal(sel.whole, false);
  assert.deepEqual(sorted(sel.sections.ids.keys()), sorted(new Set([...areaIds('fluid'), ...real().map.smoke.sections])));
  for (const u of ['test/fluid-sphere-gl.test.js', 'test/fluid-gl.test.js', 'test/tc-hold.test.js', ...real().map.always]) assert.ok(sel.units.files.has(u), u);
  assert.ok(!sel.units.files.has('test/drag.test.js'));
  assert.deepEqual(sorted(pick(['src/fluid-sphere-gl.js', 'src/skip-account.js', 'src/carve.js']).areas), ['fluid', 'meters', 'unfold'], 'three areas are a part');
});

test('the rules: a file that has part of what a hand does on the open tile of Unfold brings all three sections of that, whatever its own area is', () => {
  // (the first six of them brought none until Fri 25 Dec 2026)
  const three = real().listed.filter((s) => s.name.includes('from the flat tile of Unfold on the hand is the Pattern')).map((s) => s.id);
  assert.equal(three.length, 3);
  for (const f of 'torus-print gl3 gl3-printed disc page-charts page-print page-camera page-open-hand open-hand open-wall printed-unfold pattern-gestures hand-chart'.split(' ')) {
    const { all, ids } = pick([`src/${f}.js`]).sections;
    assert.ok(all || three.every((id) => ids.has(id)), f);
  }
});

test('the rules: the spine, a file the map does not know, and four areas run everything', () => {
  for (const files of [['src/page.js'], ['src/vendor/motion/motion-60hz.js'], ['tools/build.mjs'], ['package.json'], ['src/a-module-the-map-does-not-name.js'], ['LICENSE'],
    ['src/fluid-sphere-gl.js', 'src/skip-account.js', 'src/carve.js', 'src/page-cards.js']]) {
    const sel = pick(files);
    assert.ok(sel.whole && sel.units.all && sel.sections.all, files.join(' '));
  }
});

test('the rules: a test, the collector, a document bring their unit files and no section', () => {
  for (const f of ['test/drag.test.js', 'collector/src/worker.js', 'AGENTS.md', 'tools/jerk-daily/run.mjs']) {
    const sel = pick([f]);
    assert.ok(!sel.whole && sel.sections.ids.size === 0, f);
  }
  // (the selector's own test and files come too: its graph lists the tree, and its tests read this tree; and so does
  // every unit file that imports its library, as the split's test does)
  const g = real().graph, own = ['tools/lib/test-graph.mjs', ...g.units.filter((u) => reachOf(g, u).via.has('tools/lib/test-graph.mjs'))];
  assert.ok(own.includes('test/test-areas.test.js') && own.includes('tools/test-for.mjs'));
  assert.deepEqual(sorted([...pick(['test/drag.test.js']).units.files.keys()].filter((u) => !own.includes(u))), sorted(['test/drag.test.js', ...real().map.always]));
});

test('the rules: another tool brings the smoke, and the sections that use what tools/check.mjs takes from it', () => {
  assert.deepEqual(sorted(pick(['tools/golden-frames.mjs']).sections.ids.keys()), sorted(real().map.smoke.sections));
  const sel = pick(['tools/lib/stepped-page.mjs']);
  const more = [...sel.sections.ids].filter(([id]) => !real().map.smoke.sections.includes(id));
  assert.ok(more.length > 0, 'the sections that use steppedInit, pictureOf, picturesApart or sharpnessOf');
  for (const [, why] of more) assert.match(why, /^it .*imports tools\/lib\/stepped-page\.mjs$/);
});

// The reviewer's finding M1 (Sun 13 Dec 2026): sections whose own code imported or read the changed file were left out
// ("tools/jets-list.mjs" took the smoke and none of the four sections that import it). The rule is swept here over
// every section, against an oracle worked out in this test. A section still in tools/check.mjs: the files each
// statement names in node (factsOf of its text: imports, runs, reads), gathered over the section's own statement and
// every statement it uses by name (of the head, between sections, of the runner), to a fixed point. A file of sections
// (the split): the files it and every file of tools/check/ it imports (its helpers, the harness), to a fixed point,
// name. Then, for both, one step on: what each of those imports and runs imports.
test("the rules: a section comes with every file its code in node imports, runs or reads, its helpers' (in the head, between sections, or the files of helpers it imports) and one step on", () => {
  const r = real(), lines = r.text.split('\n'), sts = r.outline.statements;
  const textOf = (st) => lines.slice(st.from - 1, st.to).join('\n');
  const declares = new Map();
  sts.forEach((st, j) => { for (const n of st.names) declares.set(n, [...(declares.get(n) || []), j]); });
  const want = new Map();
  const add = (file, key) => { if (file === 'tools/check.mjs' || file === key) return; const s = want.get(file) || new Set(); for (const id of r.ids.get(key)) s.add(id); want.set(file, s); };
  const named = (f, key) => {
    for (const p of [...f.imports, ...f.runs, ...f.reads]) add(p, key);
    for (const p of [...f.imports, ...f.runs]) for (const q of r.graph.facts.get(p)?.imports || []) add(q, key);
  };
  let sections = 0;
  sts.forEach((st, i) => {
    if (!st.calls.length) return;
    sections++;
    const seen = new Set([i]), todo = [i];
    while (todo.length) { const j = todo.pop(); for (const n of sts[j].refs) for (const k of declares.get(n) || []) if (!seen.has(k)) { seen.add(k); todo.push(k); } }
    for (const j of seen) named(factsOf(textOf(sts[j]), 'tools/check.mjs', r.graph.tree), i);
  });
  for (const key of [...r.ids.keys()].filter((k) => typeof k === 'string')) {
    sections++;
    const seen = new Set([key]), todo = [key];
    while (todo.length) { const f = todo.pop(); for (const q of r.graph.facts.get(f)?.imports || []) if (q.startsWith('tools/check/') && !seen.has(q)) { seen.add(q); todo.push(q); } }
    for (const f of seen) named(r.graph.facts.get(f), key);
  }
  assert.ok(sections > 200 && want.size > 20, `${sections} section statements and files, ${want.size} files they reach`);
  const missing = [];
  for (const [file, ids] of want) {
    const sel = pick([file]);
    if (sel.whole) continue;
    for (const id of ids) if (!sel.sections.ids.has(id)) missing.push(`${file}: ${id}`);
  }
  assert.deepEqual(missing, [], 'a section left out though its code in node imports, runs or reads the changed file');
  // the reviewer's cases, in words: a section's own import; a helper between sections (PICK_M); a helper of the head
  // made from what the head imports (uhpFrame, from CHART); the harness's library, which every section stands on. The
  // words name the files between as the split has left them: "uses PICK_M (tools/check.mjs:19036), which imports
  // src/paint-pick.js" in tools/check.mjs; "uses uhpFrame (tools/check.mjs:70), which imports
  // tools/check/helpers/uhp-frame.mjs, ..." where the entry loads the helper; "imports tools/check/helpers/..." in a file
  const own = [
    ...sts.filter((st) => st.calls.length && textOf(st).includes("'jets-list.mjs'")).flatMap((st) => r.ids.get(sts.indexOf(st))),
    ...[...r.ids].filter(([k]) => typeof k === 'string' && fs.readFileSync(path.join(ROOT, k), 'utf8').includes("'jets-list.mjs'")).flatMap(([, l]) => l),
  ];
  assert.ok(own.length >= 1);
  const jets = pick(['tools/jets-list.mjs']);
  for (const id of own) assert.match(jets.sections.ids.get(id) || '', /^it imports tools\/jets-list\.mjs$/, id);
  const through = (why, name, file, src) => /^it (?:uses|imports) /.test(why) && (why.includes(`uses ${name} (tools/check.mjs:`) || why.includes(`imports tools/check/helpers/${file}.mjs,`)) && why.endsWith(`, which imports ${src}`);
  // (PICK_M, which one section alone uses, goes with it into its file: there the section imports src/paint-pick.js
  // itself)
  const pickers = [
    ...sts.filter((st) => st.calls.length && st.refs.has('PICK_M')).flatMap((st) => r.ids.get(sts.indexOf(st))),
    ...[...r.ids].filter(([k]) => typeof k === 'string' && /\bPICK_M\b/.test(fs.readFileSync(path.join(ROOT, k), 'utf8'))).flatMap(([, l]) => l),
  ];
  assert.ok(pickers.length >= 1, 'a section that uses PICK_M');
  const paint = pick(['src/paint-pick.js']).sections.ids;
  for (const id of pickers) {
    const why = paint.get(id) || '';
    assert.ok(through(why, 'PICK_M', 'pick-m', 'src/paint-pick.js') || (why === 'it imports src/paint-pick.js' && !sts.some((st) => st.names.has('PICK_M'))), `PICK_M, a helper between sections: ${id} ${why}`);
  }
  const chart = [...pick(['src/chart.js']).sections.ids.values()];
  assert.ok(chart.some((why) => through(why, 'uhpFrame', 'uhp-frame', 'src/chart.js') && /CHART|helpers\/chart\.mjs/.test(why)), 'uhpFrame, a helper of the head made from CHART');
  const lib = pick(['tools/lib/ratchet.mjs']);
  assert.equal(lib.whole, false);
  assert.deepEqual(sorted(lib.sections.ids.keys()), sorted(r.listed.map((s) => s.id)), 'every section stands on section(), made from its sectionIdOf');
});

// (while the split is under way tools/check.mjs holds some sections and the files of tools/check/<area>/ the others:
// each part of this rule is held on the tree as far as it has gone, and on the fixtures above in full)
test("the rules: a change of tools/check.mjs brings the sections its lines stand in, the users of a name they declare, and the smoke; its head and runner everything; a file of sections the sections it registers and the smoke", () => {
  const r = real(), smoke = r.map.smoke.sections, sts = r.outline.statements;
  const statementOf = (id) => [...r.ids].find(([k, l]) => typeof k === 'number' && l.includes(id))?.[0];
  const inCheck = r.listed.filter((s) => statementOf(s.id) !== undefined), inFiles = [...r.ids].filter(([k]) => typeof k === 'string');
  assert.ok(inCheck.length + inFiles.reduce((n, [, l]) => n + l.length, 0) === r.listed.length);
  // a section of tools/check.mjs, of the smoke or not: a line of it brings it and the smoke
  for (const s of [inCheck.find((x) => smoke.includes(x.id)), inCheck.find((x) => !smoke.includes(x.id) && !x.solo)].filter(Boolean)) {
    const st = sts[statementOf(s.id)];
    assert.deepEqual(sorted(pick(['tools/check.mjs'], at(Math.min(st.first + 3, st.to))).sections.ids.keys()), sorted(new Set([s.id, ...smoke])), s.name.slice(0, 60));
  }
  // a helper between sections: the sections that use it, and those that use the helpers made from it
  const helperSt = sts.find((st) => st.region === 'sections' && st.names.has('secondNoteHelpers'));
  if (helperSt) {
    const helpers = pick(['tools/check.mjs'], at(helperSt.first));
    assert.equal(helpers.whole, false);
    const only = sts.filter((st) => st.calls.length && !st.refs.has('secondNoteHelpers') && (st.refs.has('runSecondNoteMain') || st.refs.has('runSecondNoteSlides')));
    assert.ok(only.length >= 1, 'a section that names only a helper made from secondNoteHelpers');
    for (const st of sts.filter((x) => x.calls.length && ['secondNoteHelpers', 'runSecondNoteMain', 'runSecondNoteSlides'].some((n) => x.refs.has(n)))) {
      for (const id of r.ids.get(sts.indexOf(st))) assert.match(helpers.sections.ids.get(id) || '', /^it uses /, id);
    }
  }
  // the harness (the head) and the runner: a line changed there, a line added there, a line taken out there
  const headSt = sts.find((st) => st.region === 'head' && st.names.has('section')) || sts.find((st) => st.region === 'head');
  for (const line of [headSt.first, lineOf((st) => st.region === 'runner')]) {
    for (const hunks of [at(line), [{ oldStart: line, oldCount: 0, newStart: line + 1, newCount: 1 }], [{ oldStart: line, oldCount: 1, newStart: line - 1, newCount: 0 }]]) {
      const sel = pick(['tools/check.mjs'], hunks);
      assert.ok(sel.whole && sel.sections.all, `line ${line}: ${JSON.stringify(hunks)}`);
    }
  }
  // lines taken out between two sections bring both (git names the line before the gap)
  const j = sts.findIndex((st, i) => i > 0 && st.calls.length && sts[i - 1].calls.length && sts[i - 1].region === 'sections');
  if (j > 0) {
    const [one, two] = [r.ids.get(j - 1), r.ids.get(j)], from = sts[j].from;
    assert.equal(sts[j - 1].to, from - 1);
    const gap = pick(['tools/check.mjs'], [{ oldStart: from, oldCount: 2, newStart: from - 1, newCount: 0 }]);
    assert.equal(gap.whole, false);
    for (const id of [...one, ...two]) assert.ok(gap.sections.ids.has(id), `${id}, on a side of the gap`);
  }
  // a file of sections: the sections it registers and the smoke, not its whole area
  for (const [file, list] of inFiles) {
    const sel = pick([file]);
    assert.equal(sel.whole, false, file);
    assert.deepEqual(sorted(sel.sections.ids.keys()), sorted(new Set([...list, ...smoke])), file);
  }
});

// ------------------------------------------------------------------------------------------------ the default path
// The reviewer's finding M3 (Sun 13 Dec 2026): what `npm run t` does with no file named (the change since where HEAD and
// main part, committed or not, files not yet added included) had no test: a copy that read only what was committed, or
// no file not yet added, or that handed the ratchet one section fewer than it named, passed everything. Here on a
// repository of its own, with this tree's tools/test-for.mjs and its library: a file modified, one staged, one not yet
// added, one deleted, one renamed, and a line changed inside a section of its tools/check.mjs. The choice by --json;
// then --run, whose unit files run and whose sections go to a stand-in for tools/ratchet.mjs that writes down what it
// was handed. The deleted tool is run by a unit file and imported by a path put together in a section, and the renamed
// file is read by a unit file: each comes as for a change of the file (the second look's D1). A helper between sections
// is taken out whole: the section that uses a helper made from it comes (its V1, V2). Then each mode once: --units,
// --smoke, --area (its V4, V5, V7).
test('the default path: the change since the base, committed or not, files not yet added included; --run hands on every section it names; the modes', (t) => {
  const idOf = (name) => `sec:${crypto.createHash('sha256').update(name).digest('hex').slice(0, 12)}`;
  const body = (k) => `async () => {\n  const k = ${k};\n  return k;\n}`;
  const NAMES = { one: 'one: of the first area', two: 'two: of the second', three: 'three: of the third', smoke: 'smoke: of the fourth, in the smoke', lines: 'lines: of the fourth, its line changed', four: 'four: of the fourth, left out', gone: 'gone: of the fourth, imports a tool by a path put together', far: 'far: of the fourth, uses a helper made from one taken out' };
  const bodies = { gone: "async () => import(path.join(here, 'gone.mjs'))", far: 'async () => viaHelper()' };
  // (the helper `takenOut` stands between two sections before the change, and is taken out by it; `viaHelper`, made
  // from it, stays, and the section `far` uses only viaHelper)
  const checkOf = (k, helper) => [
    "import crypto from 'node:crypto';",
    "import path from 'node:path';",
    'const here = path.dirname(new URL(import.meta.url).pathname);',
    'const SECTIONS = [];',
    "const section = (name, fn) => SECTIONS.push({ id: 'sec:' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 12), name, fn });",
    SECTIONS_START,
    ...Object.entries(NAMES).flatMap(([key, name]) => [
      ...(key === 'lines' && helper ? ['const takenOut = () => 1;'] : []),
      ...(key === 'far' ? ['const viaHelper = () => takenOut();'] : []),
      `section(${JSON.stringify(name)}, ${bodies[key] || body(key === 'lines' ? k : 1)});`,
    ]),
    SECTIONS_END,
    "if (process.argv.includes('--list-json')) console.log(JSON.stringify(SECTIONS.map(({ id, name }) => ({ id, name }))));",
  ].join('\n') + '\n';
  const map = {
    about: 'a fixture', areas: ['one', 'two', 'three', 'four'], spine: ['package.json'],
    src: { 'src/a.js': 'one', 'src/d.js': 'one', 'src/r*.js': 'one', 'src/b.js': 'two', 'src/three/*': 'three', 'src/e.js': 'four' },
    noPage: ['**/*.md', 'test/**'],
    sections: { [idOf(NAMES.one)]: ['one'], [idOf(NAMES.two)]: ['two'], [idOf(NAMES.three)]: ['three'], [idOf(NAMES.smoke)]: ['four'], [idOf(NAMES.lines)]: ['four'], [idOf(NAMES.four)]: ['four'], [idOf(NAMES.gone)]: ['four'], [idOf(NAMES.far)]: ['four'] },
    retired: {}, smoke: { sections: [idOf(NAMES.smoke)], units: ['test/a.test.js'] }, always: ['test/scan.test.js'],
  };
  // (a unit file of the fixture writes down that it ran, outside the tree)
  const unit = (name, what) => `import test from 'node:test';\nimport fs from 'node:fs';\n${what}\nfs.appendFileSync(process.env.FIXTURE_UNITS_RAN, '${name}\\n');\ntest('fine', () => {});\n`;
  const ROOT_OF = "import path from 'node:path';\nconst ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');";
  const dir = treeWith(t, {
    'package.json': '{"name":"orbiflow-fixture","type":"module"}\n',
    'src/a.js': 'export const a = 1;\n', 'src/b.js': 'export const b = 1;\n', 'src/d.js': 'export const d = 1;\n',
    'src/r1.js': 'export const r = 1;\n', 'src/e.js': 'export const e = 1;\n',
    'test/a.test.js': unit('test/a.test.js', "import { a } from '../src/a.js';"),
    'test/scan.test.js': unit('test/scan.test.js', "fs.readdirSync(new URL('../src/', import.meta.url));"),
    // (each names its file in code it does not call: it passes with the file gone)
    'test/spawns.test.js': unit('test/spawns.test.js', `${ROOT_OF}\nimport { spawnSync } from 'node:child_process';\nexport const later = () => spawnSync(process.execPath, [path.join(ROOT, 'tools', 'gone.mjs')]);`),
    'test/reads-r.test.js': unit('test/reads-r.test.js', `${ROOT_OF}\nexport const later = () => fs.readFileSync(path.join(ROOT, 'src', 'r1.js'), 'utf8');`),
    'tools/gone.mjs': "console.log('a tool the change deletes');\n",
    'tools/check.mjs': checkOf(1, true),
    'tools/test-areas.json': `${JSON.stringify(map, null, 1)}\n`,
    // (the stand-in writes down the arguments it was handed, outside the tree, and holds)
    'tools/ratchet.mjs': "import fs from 'node:fs';\nfs.writeFileSync(process.env.FIXTURE_RATCHET_ARGS, JSON.stringify(process.argv.slice(2)));\n",
  });
  for (const rel of ['tools/test-for.mjs', 'tools/lib/test-graph.mjs']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
  const argsFile = path.join(path.dirname(dir), `${path.basename(dir)}-ratchet-args.json`), unitsFile = path.join(path.dirname(dir), `${path.basename(dir)}-units-ran.txt`);
  t.after(() => { fs.rmSync(argsFile, { force: true }); fs.rmSync(unitsFile, { force: true }); });
  const env = { ...process.env, FIXTURE_RATCHET_ARGS: argsFile, FIXTURE_UNITS_RAN: unitsFile, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  delete env.NODE_TEST_CONTEXT;
  // (no hook of the machine's: a commit hook set for every repository would refuse the fixture's commit)
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'fixture');
  // the change, none of it committed
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'export const a = 2;\n');                       // modified
  fs.writeFileSync(path.join(dir, 'src', 'b.js'), 'export const b = 2;\n'); git('add', 'src/b.js');  // staged
  fs.mkdirSync(path.join(dir, 'src', 'three'));
  fs.writeFileSync(path.join(dir, 'src', 'three', 'c.js'), 'export const c = 1;\n');                // not yet added
  fs.rmSync(path.join(dir, 'src', 'd.js'));                                                          // deleted
  fs.rmSync(path.join(dir, 'tools', 'gone.mjs'));                                                    // deleted, run and imported
  git('mv', 'src/r1.js', 'src/r2.js');                                                               // renamed
  fs.writeFileSync(path.join(dir, 'tools', 'check.mjs'), checkOf(2, false));                         // a line in a section; a helper out
  const run = (...a) => spawnSync(process.execPath, [path.join(dir, 'tools', 'test-for.mjs'), ...a], { cwd: dir, encoding: 'utf8', env, maxBuffer: 1 << 26 });
  const want = sorted(['one', 'two', 'three', 'smoke', 'lines', 'gone', 'far'].map((k) => idOf(NAMES[k])));
  const r = run('--json');
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const got = JSON.parse(r.stdout);
  assert.match(got.what, /^the change since [0-9a-f]{7}, where HEAD and main part$/);
  assert.deepEqual(got.changed, ['src/a.js', 'src/b.js', 'src/d.js', 'src/r1.js', 'src/r2.js', 'src/three/c.js', 'tools/check.mjs', 'tools/gone.mjs']);
  assert.equal(got.whole, false);
  assert.deepEqual(sorted(got.areas), ['one', 'three', 'two']);
  assert.deepEqual(sorted(got.sections.ids.map((s) => s.id)), want);
  assert.match(got.sections.ids.find((s) => s.id === idOf(NAMES.lines)).why, /^its lines changed \(tools\/check\.mjs:\d+\)$/);
  assert.equal(got.sections.ids.find((s) => s.id === idOf(NAMES.gone)).why, 'it imports tools/gone.mjs', 'a section that imports the deleted tool by a path put together');
  assert.match(got.sections.ids.find((s) => s.id === idOf(NAMES.far)).why, /^it uses viaHelper \(tools\/check\.mjs:\d+\), which uses takenOut, which changed$/, 'a section that uses a helper made from one taken out');
  assert.equal(got.leftOut.sections, 1, 'the fourth area\'s other section');
  const chosenUnits = got.units.files.map((u) => u.file), unitWhy = (f) => (got.units.files.find((u) => u.file === f) || {}).why;
  assert.ok(chosenUnits.includes('test/a.test.js') && chosenUnits.includes('test/scan.test.js'), 'the unit file that imports the modified file, and the scanner');
  assert.equal(unitWhy('test/spawns.test.js'), 'runs tools/gone.mjs', 'the unit file that runs the deleted tool');
  assert.equal(unitWhy('test/reads-r.test.js'), 'reads src/r1.js', 'the unit file that reads the renamed file by its old name');
  // --base names the same base; --run runs the unit files, then hands the ratchet every section it named
  const ran = run('--run', '--base', 'HEAD');
  assert.equal(ran.status, 0, `${ran.stdout}\n${ran.stderr}`);
  const handed = JSON.parse(fs.readFileSync(argsFile, 'utf8'));
  const ids = handed.flatMap((a, k) => (handed[k - 1] === '--section-id' ? [a] : []));
  assert.equal(handed.filter((a) => a === '--section-id').length, ids.length);
  assert.deepEqual(sorted(ids), want, 'the ratchet is handed every section the choice named, and no other');
  const ranUnits = fs.readFileSync(unitsFile, 'utf8').split('\n').filter(Boolean);
  assert.deepEqual(sorted(ranUnits), sorted(chosenUnits.filter((f) => f.startsWith('test/'))), 'node --test is handed every unit file the choice named');
  assert.match(ran.stdout, /^test-for: unit files passed; sections held; partial$/m);
  // the modes, each once (the second look's V4, V5, V7): --units, the same unit files and no section, the ratchet not
  // started; --smoke, its sections and its unit files with the scanners; --area, the area's own sections and the smoke
  const json = (...a) => { const x = run(...a, '--json'); assert.equal(x.status, 0, `${a.join(' ')}: ${x.stdout}\n${x.stderr}`); return JSON.parse(x.stdout); };
  const unitsOnly = json('--units');
  assert.deepEqual(unitsOnly.sections.ids, [], '--units names no section');
  assert.deepEqual(sorted(unitsOnly.units.files.map((u) => u.file)), sorted(chosenUnits), '--units: the same unit files');
  fs.rmSync(argsFile, { force: true }); fs.rmSync(unitsFile, { force: true });
  const ranUnitsOnly = run('--units', '--run', '--base', 'HEAD');
  assert.equal(ranUnitsOnly.status, 0, `${ranUnitsOnly.stdout}\n${ranUnitsOnly.stderr}`);
  assert.ok(!fs.existsSync(argsFile), '--units --run starts no ratchet');
  assert.deepEqual(sorted(fs.readFileSync(unitsFile, 'utf8').split('\n').filter(Boolean)), sorted(ranUnits), '--units --run runs the same unit files');
  assert.match(ranUnitsOnly.stdout, /^test-for: unit files passed; no section run; partial$/m);
  const smoke = json('--smoke');
  assert.deepEqual(smoke.sections.ids.map((s) => s.id), [idOf(NAMES.smoke)]);
  assert.deepEqual(sorted(smoke.units.files.map((u) => u.file)), ['test/a.test.js', 'test/scan.test.js'], "--smoke: the smoke's unit files and the scanners");
  const area = json('--area', 'two');
  assert.deepEqual(sorted(area.sections.ids.map((s) => s.id)), sorted([idOf(NAMES.two), idOf(NAMES.smoke)]), "--area: the area's own sections and the smoke");
  assert.equal(area.sections.ids.find((s) => s.id === idOf(NAMES.two)).why, 'area two');
  // (the selector's own two files, unit files by their names, list the tree's folders and come too)
  assert.deepEqual(sorted(area.units.files.map((u) => u.file)).filter((f) => !f.startsWith('tools/')), ['test/scan.test.js'], "--area: the unit files that reach the area's files, and the scanners");
});

// ------------------------------------------------------------------------------------------------ a commit replayed
// The lane `enough` of the tests' spec (Mon 14 Dec 2026): a commit that broke a check, replayed through the selector,
// says whether `npm run t` would have run what caught it. On a repository of its own whose history goes as this one's
// went: first one tools/check.mjs with its sections in it, which knew --list and no --list-json (and, as the old one
// did, ran every section on an option it did not know: here it writes that down); then the split, a map with `also`.
// The replay must read the commit's own tree (today a.test.js no longer imports src/a.js), list that tree's sections by
// what its tools/check.mjs answers, give a section still in it the home its id has today, take the commit's own change
// (to its first parent), and say a catcher left out, or not yet there. The review of Mon 14 Dec 2026 (F1, F2) found two
// of its verdicts held by nothing: a unit file of that tree that the change does not reach (a copy that called every
// unit catcher caught passed), and a section of a commit that changed the old tools/check.mjs, whose lines are read one
// by one (a copy that took everything for such a commit, and so called every catcher of it caught, passed). Both are
// here, and a commit that takes a file away, which a unit file runs (its note on withGone).
test('--replay: a commit that broke a check, its own change in its own tree; what the selector chose, and whether the catcher was among it', (t) => {
  const OLD_CHECK = [
    "import fs from 'node:fs';",
    'const SECTIONS = [];',
    'const section = (name, fn) => SECTIONS.push({ name, fn });',
    SECTIONS_START,
    "section('one: of a', async () => 1);",
    "section('two: of b', async () => 2);",
    "section('three: taken out since', async () => 3);",
    SECTIONS_END,
    "if (process.argv.includes('--list')) { for (const s of SECTIONS) console.log(s.name); process.exit(0); }",
    "fs.writeFileSync(process.env.FIXTURE_RAN_ALL, 'every section ran, on an option it did not know');",
  ].join('\n') + '\n';
  const unit = (name, what) => `import test from 'node:test';\n${what}\ntest('${name}', () => {});\n`;
  const idOf = (name) => `sec:${crypto.createHash('sha256').update(name).digest('hex').slice(0, 12)}`;
  // (the map of that day kept homes: a home it gave a section that is registered today loses to today's, the folder of
  // its file; the home of one taken out since is the only one there is)
  const oldMap = { about: 'the map of that day', areas: ['one', 'two'], spine: ['package.json'], src: { 'src/a.js': 'one', 'src/b.js': 'two' }, noPage: ['test/**'], sections: { [idOf('one: of a')]: ['two'], [idOf('two: of b')]: ['two'], [idOf('three: taken out since')]: ['one'] }, retired: {}, smoke: { sections: [], units: [] }, always: [] };
  const dir = treeWith(t, {
    'package.json': '{"name":"orbiflow-fixture","type":"module"}\n',
    'src/a.js': 'export const a = 1;\n', 'src/b.js': 'export const b = 1;\n',
    'test/a.test.js': unit('a', "import { a } from '../src/a.js';"),
    'test/b.test.js': unit('b', "import { b } from '../src/b.js';"),
    // (a tool that a later commit takes away, and a unit file that runs it by a path put together, in code it does not
    // call: the edge stands only while the tool is there, or the change that took it away keeps its name, withGone)
    'tools/gone.mjs': "console.log('a tool a later commit takes away');\n",
    'test/runs-gone.test.js': unit('runs gone', "import path from 'node:path';\nimport { spawnSync } from 'node:child_process';\nconst ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');\nexport const later = () => spawnSync(process.execPath, [path.join(ROOT, 'tools', 'gone.mjs')]);"),
    'tools/check.mjs': OLD_CHECK,
    'tools/test-areas.json': `${JSON.stringify(oldMap, null, 1)}\n`,
  });
  for (const rel of ['tools/test-for.mjs', 'tools/lib/test-graph.mjs']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
  const ranAll = path.join(path.dirname(dir), `${path.basename(dir)}-ran-all.txt`);
  t.after(() => fs.rmSync(ranAll, { force: true }));
  const env = { ...process.env, FIXTURE_RAN_ALL: ranAll, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  delete env.NODE_TEST_CONTEXT;
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'one tools/check.mjs, --list alone');
  // the culprit: a change of src/a.js, of area one
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'export const a = 2;\n');
  git('commit', '-q', '-am', 'the culprit'); const culprit = git('rev-parse', 'HEAD');
  // a culprit of the old tools/check.mjs: the line of the section `two: of b` changed, and nothing else (before the
  // split, a commit that touched a check touched that file, and its lines are read one by one: the review's F2)
  const twoLine = OLD_CHECK.split('\n').findIndex((l) => l.startsWith("section('two: of b'")) + 1;
  fs.writeFileSync(path.join(dir, 'tools', 'check.mjs'), OLD_CHECK.replace("section('two: of b', async () => 2);", "section('two: of b', async () => 22);"));
  git('commit', '-q', '-am', 'a culprit in the old tools/check.mjs'); const checkCulprit = git('rev-parse', 'HEAD');
  // a culprit that takes a tool away, which a unit file runs
  git('rm', '-q', 'tools/gone.mjs'); git('commit', '-q', '-m', 'a culprit that takes a tool away'); const goneCulprit = git('rev-parse', 'HEAD');
  // then the split, the map with `also` (no homes), the section `three` taken out, a unit file that no longer imports
  // src/a.js, and a new one
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  write('tools/check.mjs', [
    "import { SECTIONS } from './check/harness.mjs';", SECTIONS_START, "await import('./check/sections.mjs');", SECTIONS_END,
    "if (process.argv.includes('--list-json')) console.log(JSON.stringify(SECTIONS.map(({ id, name }) => ({ id, name }))));",
  ].join('\n') + '\n');
  write('tools/check/harness.mjs', "import crypto from 'node:crypto';\nexport const SECTIONS = [];\nexport const section = (name, fn) => SECTIONS.push({ id: 'sec:' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 12), name, fn });\n");
  write('tools/check/sections.mjs', "for (const f of ['one/s1.mjs', 'two/s2.mjs']) await import(new URL(f, import.meta.url).href);\n");
  write('tools/check/one/s1.mjs', "import { section } from '../harness.mjs';\nsection('one: of a', async () => 1);\n");
  write('tools/check/two/s2.mjs', "import { section } from '../harness.mjs';\nsection('two: of b', async () => 2);\n");
  write('tools/test-areas.json', `${JSON.stringify({ about: 'a fixture', areas: ['one', 'two'], spine: ['package.json', 'tools/check/harness.mjs', 'tools/check/sections.mjs'], src: { 'src/a.js': 'one', 'src/b.js': 'two' }, noPage: ['test/**'], also: {}, retired: {}, smoke: { sections: [], units: [] }, always: [] }, null, 1)}\n`);
  write('test/a.test.js', unit('a, which no longer imports src/a.js', ''));
  write('test/new.test.js', unit('new', "import { a } from '../src/a.js';"));
  git('add', '-A'); git('commit', '-q', '-m', 'the split, and the map with also');
  const replay = (...a) => spawnSync(process.execPath, [path.join(dir, 'tools', 'test-for.mjs'), ...a], { cwd: dir, encoding: 'utf8', env, maxBuffer: 1 << 26 });
  const caught = replay('--replay', culprit.slice(0, 7), '--caught-by', 'test/a.test.js', '--caught-by', 'one: of a', '--caught-by', 'three: taken out since', '--caught-by', 'test/new.test.js', '--caught-by', 'test/b.test.js', '--json');
  // (exit 1 for the one unit file of that tree left out, and for nothing else: the review's F1)
  assert.equal(caught.status, 1, `${caught.stdout}\n${caught.stderr}`);
  const got = JSON.parse(caught.stdout), row = got.rows[0];
  assert.equal(row.commit, culprit.slice(0, 7));
  assert.deepEqual(row.files, ['src/a.js'], "the commit's own change, to its first parent");
  assert.equal(row.whole, false);
  assert.deepEqual(row.areas, ['one']);
  assert.equal(row.sections.listedBy, '--list', 'its tools/check.mjs knew --list alone, and was asked that');
  assert.ok(!fs.existsSync(ranAll), 'an older tools/check.mjs is never handed an option it does not know');
  const [unitA, sectionOne, sectionThree, unitNew, unitB] = row.catchers;
  assert.deepEqual([unitA.caught, unitA.why], [true, 'imports src/a.js'], "the unit file, by the commit's own tree (today it imports nothing)");
  assert.deepEqual([sectionOne.caught, sectionOne.why, sectionOne.ids], [true, 'area one', [idOf('one: of a')]], 'a section still in its tools/check.mjs, by the home its id has today (its map then said two)');
  assert.deepEqual([sectionThree.caught, sectionThree.why], [true, 'area one'], 'a section taken out since, by the home its own map gave it');
  assert.deepEqual([unitNew.there, unitNew.caught], [false, false], 'a unit file the commit did not have');
  assert.deepEqual([unitB.kind, unitB.there, unitB.caught, unitB.why], ['unit', true, false, 'its run reaches none of the changed files, by the graph'], 'a unit file of that tree that the change does not reach: left out, though another unit file was chosen and the change is of an area');
  assert.equal(row.homeless, 0);
  assert.deepEqual(got.summary, { commits: 1, catchers: 5, caught: 3, leftOut: 1, notThere: 1, whole: 0 });
  // a catcher left out: exit 1, and the words say the areas apart; a list of commits and catchers by a file
  const list = path.join(path.dirname(dir), `${path.basename(dir)}-culprits.txt`);
  t.after(() => fs.rmSync(list, { force: true }));
  // (and words that match two sections: `of` the first area's and the second's, one chosen and one not, left out; `e` the
  // first area's two, both chosen, caught: the review's S3, where one chosen had made them all caught)
  fs.writeFileSync(list, `# a comment\n${culprit.slice(0, 7)}\ttest/a.test.js\n${culprit}\ttwo: of b\tof\te\n${culprit}\ttest/b.test.js\n`);
  const missed = replay('--replay', list);
  assert.equal(missed.status, 1, `${missed.stdout}\n${missed.stderr}`);
  assert.match(missed.stdout, /^ {2}two: of b: LEFT OUT \(its areas two; the change's one; no section's code in node reaches a changed file of it\)$/m);
  assert.match(missed.stdout, /^ {2}test\/a\.test\.js: caught \(imports src\/a\.js\)$/m);
  assert.match(missed.stdout, /^ {2}test\/b\.test\.js: LEFT OUT \(its run reaches none of the changed files, by the graph\)$/m);
  const [idOne, idTwo, idThree] = ['one: of a', 'two: of b', 'three: taken out since'].map(idOf);
  assert.ok(missed.stdout.split('\n').includes(`  of: LEFT OUT (2 sections match its words, 1 left out: ${idTwo} "two: of b" (its areas two; the change's one; no section's code in node reaches a changed file of it); a section's id, or more of its words, judges the one that caught it)`), missed.stdout);
  assert.ok(missed.stdout.split('\n').includes(`  e: caught (2 sections match its words, each chosen: ${idOne} by area one; ${idThree} by area one)`), missed.stdout);
  assert.match(missed.stdout, /^in all: 2 of 5 catchers chosen; 3 left out; 0 not in their commit's tree; 0 of 3 commits chose everything$/m);
  // a commit that changed one line of the old tools/check.mjs: the section that line stands in, and no other (the
  // review's F2: taken whole, the change would call every section caught); and a commit that took a tool away: the unit
  // file that runs it, as for a change of it
  const lines = replay('--replay', checkCulprit, '--caught-by', 'two: of b', '--caught-by', 'one: of a', '--replay', goneCulprit, '--caught-by', 'test/runs-gone.test.js', '--json');
  assert.equal(lines.status, 1, `${lines.stdout}\n${lines.stderr}`);
  const byLines = JSON.parse(lines.stdout), [checkRow, goneRow] = byLines.rows;
  assert.ok(!fs.existsSync(ranAll), 'an older tools/check.mjs is never handed an option it does not know');
  assert.deepEqual([checkRow.commit, checkRow.files, checkRow.whole, checkRow.areas], [checkCulprit.slice(0, 7), ['tools/check.mjs'], false, []]);
  assert.deepEqual([checkRow.sections.chosen, checkRow.sections.of], [1, 3], 'the one section whose line changed, of the three of that tree');
  const [two, one] = checkRow.catchers;
  assert.deepEqual([two.caught, two.why], [true, `its lines changed (tools/check.mjs:${twoLine})`]);
  assert.deepEqual([one.there, one.caught, one.why], [true, false, "its areas one; the change's none; no section's code in node reaches a changed file of it"]);
  assert.deepEqual([goneRow.commit, goneRow.files, goneRow.whole], [goneCulprit.slice(0, 7), ['tools/gone.mjs'], false]);
  assert.deepEqual([goneRow.catchers[0].caught, goneRow.catchers[0].why], [true, 'runs tools/gone.mjs'], 'a tool taken away brings the unit file that runs it');
  assert.deepEqual(byLines.summary, { commits: 2, catchers: 3, caught: 2, leftOut: 1, notThere: 0, whole: 0 });
  const wrong = replay('--replay', culprit, '--run');
  assert.equal(wrong.status, 2, '--replay runs nothing');
});

// ------------------------------------------------------------------------------------------------ the ratchet's build
// tools/ratchet.mjs keeps the page it built by its source and serves it again to a run of the same source (the
// spec's lane select, step 4). Shown on a small page of its own, with a temporary folder of its own: the same source
// serves the same bytes; a file tools/build.mjs reads, changed, makes a new build; so does a new commit (the build
// names its commit); a file the build does not read changes nothing; --fresh keeps nothing.
test('the ratchet keeps a build by its source, and serves it again to the same source', async (t) => {
  const { findEsbuildBin } = await import('../tools/lib/esbuild.mjs');
  const LIB = await import('../tools/lib/ratchet.mjs');
  const esbuild = findEsbuildBin(ROOT);
  if (!esbuild) { t.skip('no esbuild binary on this machine'); return; }
  const dir = treeWith(t, {
    'package.json': '{"name":"orbiflow-fixture","type":"module"}\n',
    'src/page.template.html': '<!doctype html><html><head><meta charset="utf-8"><style>/*__INLINE_CSS__*/</style></head><body><script>/*__INLINE_JS__*/</script></body></html>\n',
    'src/page.css': 'body { margin: 0; }\n',
    'src/page.js': 'window.SENTINEL = "one";\n',
    'src/orbiflow-coi-sw.js': 'self.addEventListener("fetch", () => {});\n',
    'tools/check.mjs': '// a stand-in that takes --serve-dir and --filter-exact\nif (process.argv.includes("--list")) console.log("a section");\n',
    'test/a.test.js': '// not read by the build\n',
  });
  for (const rel of ['tools/build.mjs', 'tools/ratchet.mjs', 'tools/lib/ratchet.mjs', 'tools/lib/esbuild.mjs']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
  fs.writeFileSync(path.join(dir, 'test', 'check-baseline.json'), LIB.baselineText({ about: 'fixture', recorded: { at: '2026-12-13', build: 'fixture', on: 'test' }, failing: [] }));
  const tmp = path.join(dir, 'tmp');
  fs.mkdirSync(tmp);
  const env = { ...process.env, TMPDIR: tmp, ESBUILD_BIN: esbuild, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  delete env.NODE_TEST_CONTEXT;
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'fixture');
  const built = (...more) => {
    const r = spawnSync(process.execPath, [path.join(dir, 'tools', 'ratchet.mjs'), '--build-only', '--skip-gen', ...more], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const how = /^build: (made afresh|reused)/m.exec(r.stdout), sha = /index\.html sha256 ([0-9a-f]{64}), build (\S+)/.exec(r.stdout), at = /^build: (\/\S+?),/m.exec(r.stdout);
    assert.ok(how && sha && at, r.stdout);
    return { how: how[1], sha: sha[1], name: sha[2], dir: at[1], out: r.stdout };
  };
  const first = built();
  assert.equal(first.how, 'made afresh');
  assert.match(first.out, /^build: made afresh in \d+\.\d s, kept for the next run of the same source$/m, 'B is printed');
  const again = built();
  assert.equal(again.how, 'reused');
  assert.equal(again.sha, first.sha, 'the same bytes');
  assert.equal(again.dir, first.dir);
  assert.match(again.out, /^build: reused, made at \d\d:\d\d:\d\d from the same source \(\d+\.\d s then; \d+\.\d s now to find it\)$/m);
  // the options are in the key: a build not minified is another build, and the minified one stays kept (the review's K2)
  const plain = built('--no-minify');
  assert.equal(plain.how, 'made afresh', '--no-minify: other bytes');
  assert.notEqual(plain.sha, first.sha);
  assert.equal(built().sha, first.sha, 'the minified build, still kept');
  assert.equal(built('--no-minify').how, 'reused');
  fs.writeFileSync(path.join(dir, 'test', 'a.test.js'), '// changed, and still not read by the build\n');
  assert.equal(built().how, 'reused', 'a file the build does not read changes nothing');
  fs.writeFileSync(path.join(dir, 'src', 'page.js'), 'window.SENTINEL = "two";\n');
  const changed = built();
  assert.equal(changed.how, 'made afresh', 'a file the build reads, changed');
  assert.notEqual(changed.sha, first.sha);
  fs.writeFileSync(path.join(dir, 'src', 'page.js'), 'window.SENTINEL = "three";\n');
  const again2 = built();
  assert.equal(again2.how, 'made afresh', 'the same file changed again, with no commit between (the build calls both "@dirty")');
  assert.notEqual(again2.sha, changed.sha);
  fs.writeFileSync(path.join(dir, 'src', 'page.js'), 'window.SENTINEL = "one";\n');
  assert.equal(built().sha, first.sha, 'the first source again: its build, kept');
  git('commit', '-q', '-am', 'a test changed');
  const committed = built();
  assert.equal(committed.how, 'made afresh', 'a new commit: the build names it');
  assert.notEqual(committed.sha, first.sha);
  // the name the build gives itself is in the key (the review's K1): main moves on by a commit to the page and nothing
  // here changes, yet the build now calls itself behind, and is made again under that name
  fs.writeFileSync(path.join(dir, 'src', 'page.js'), 'window.SENTINEL = "main";\n');
  git('commit', '-q', '-am', 'main moves on');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('reset', '-q', '--hard', 'HEAD~1');
  assert.doesNotMatch(committed.name, /behind/);
  const behind = built();
  assert.equal(behind.how, 'made afresh', 'the same commit and files, main moved: a build of another name');
  assert.match(behind.name, /@behind$/);
  assert.equal(built().how, 'reused');
  const fresh = built('--fresh');
  assert.equal(fresh.how, 'made afresh');
  assert.match(fresh.out, /for this run alone \(--fresh\)/);
  assert.ok(!fs.existsSync(fresh.dir), 'a --fresh build is gone after its run');
  // a tools/build.mjs whose source cannot be read for a key (here: it does not export buildNameOf) builds for the run alone
  const buildPath = path.join(dir, 'tools', 'build.mjs');
  fs.writeFileSync(buildPath, fs.readFileSync(buildPath, 'utf8').replace('export async function buildNameOf', 'async function buildNameOf'));
  const unread = built();
  assert.equal(unread.how, 'made afresh');
  assert.match(unread.out, /for this run alone \(its source could not be read: /);
});
