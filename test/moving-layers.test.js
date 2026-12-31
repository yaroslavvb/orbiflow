// The table of the layers that are drawn on a picture that moves (src/moving-layers.js), held to the source: a canvas, a layer of labels, an element that a script moves, a painter of the pane or a part of what is laid
// over it that has no row there fails here, and its row has to say through which exposure it goes. His question of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep
// finding new cases?" Whether a layer does go through it is read from pictures: tools/sharp-layers.mjs, and the browser's section "no layer rides sharp over a moving picture".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ELSEWHERE, LAYERS, OVER, PAINTERS, UNSEEN } from '../src/moving-layers.js';
import { ROWS } from '../src/plan-pane.js';

const SRC = new URL('../src/', import.meta.url), text = (f) => fs.readFileSync(new URL(f, SRC), 'utf8');
/** A file with its comments taken out, line for line. */
const code = (f) => text(f).replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, '')).replace(/(^|\s)\/\/.*$/gm, '$1');
const files = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !f.endsWith('-data.js') && f !== 'moving-layers.js');
const template = text('page.template.html'), rows = [LAYERS, PAINTERS, ...Object.values(OVER)].flatMap((t) => Object.entries(t).filter(([name]) => name !== 'in'));
const lastClass = (words) => `.${words.trim().split(/\s+/).pop()}`, strings = (expr) => [...expr.matchAll(/'([^']*)'/g)].map((m) => m[1]);
/** What stands between the braces of a function, by its name. */
function bodyOf(file, name) {
  const all = code(file), at = all.search(new RegExp(`function ${name}\\(`)); assert.ok(at >= 0, `${file} has no function ${name}: the table names it`);
  let i = all.indexOf('(', at), deep = 0;
  for (; i < all.length; i++) { if (all[i] === '(') deep++; else if (all[i] === ')' && !--deep) break; }
  const from = all.indexOf('{', i); deep = 0;
  for (i = from; i < all.length; i++) { if (all[i] === '{') deep++; else if (all[i] === '}' && !--deep) break; }
  return all.slice(from, i + 1);
}

test('every canvas of the page has a row, or is none that is seen', () => {
  const ids = [...template.matchAll(/<canvas\b[^>]*?\bid="([^"]+)"/g)].map((m) => `#${m[1]}`);
  assert.ok(ids.length >= 8, `${ids.length} canvases were read`);
  assert.deepEqual(ids.filter((id) => !LAYERS[id] && id !== '#fps-c'), [], 'a canvas of page.template.html with no row (the top line has one of its own, over no picture)');
  let made = 0;
  for (const f of files) {
    const all = code(f), here = [...all.matchAll(/(\w+) = (?:\w+ = )?(?:document|doc)\.createElement\('canvas'\)|(?:document|doc)\.createElement\('canvas'\)|new OffscreenCanvas\(/g)];
    assert.equal(here.length, (all.match(/createElement\(\s*['"`]canvas|<canvas\b|OffscreenCanvas\(/g) || []).length, `src/${f} makes a canvas in a way that this test does not read`);
    let unnamed = 0;
    for (const m of here) {
      made++;
      const said = m[1] && new RegExp(`\\b${m[1]}\\.className = ([^;]+);`).exec(all.slice(m.index, m.index + 400));
      if (!said) { unnamed++; continue; }
      // (a print that is worked out at every pixel names its canvas's class in its own record, `css`: pixel-print.js)
      const names = said[1] === 'print.css' ? files.flatMap((g) => [...code(g).matchAll(/\bcss: '([\w-]+)'/g)].map((c) => c[1])) : strings(said[1]);
      assert.ok(names.length, `src/${f}: a canvas's class that this test does not read`);
      assert.deepEqual(names.map(lastClass).filter((c) => !LAYERS[c]), [], `src/${f} makes a canvas that has no row in src/moving-layers.js`);
    }
    // (one is made in one file and named in another)
    const elsewhere = Object.entries(LAYERS).filter(([name, r]) => name[0] === '.' && r.by === f && unnamed && !all.includes(name.slice(1))).length;
    assert.equal(unnamed, (UNSEEN[f] || 0) + elsewhere, `src/${f} makes ${unnamed} canvases with no class. One that is seen needs a class and a row in src/moving-layers.js; one that is not is counted under UNSEEN there`);
  }
  assert.ok(made >= 25, `${made} canvases that scripts make were read`);
  assert.deepEqual(Object.keys(UNSEEN).filter((f) => !files.includes(f)), []);
});

test('every layer of labels over a picture has one, and so has every element that a script moves', () => {
  const ids = [...template.matchAll(/<\w+ class="([^"]*)" id="([^"]+)"/g)].filter((m) => /\blabels\b/.test(m[1])).map((m) => `#${m[2]}`);
  assert.ok(ids.length >= 3, ids.join(' '));
  assert.deepEqual(ids.filter((id) => !LAYERS[id]), []);
  for (const f of files) for (const m of code(f).matchAll(/\.className = ([^;]*\blabels\b[^;]*);/g)) assert.deepEqual(strings(m[1]).map(lastClass).filter((c) => !LAYERS[c]), [], `src/${f} makes a layer of labels with no row`);
  const by = new Set(Object.values(LAYERS).map((r) => r.by)), moves = files.filter((f) => /translate(?:3d)?\(\$\{|\.style\.(?:left|top) = /.test(code(f)));
  assert.ok(moves.length >= 8, moves.join(' '));
  assert.deepEqual(moves.filter((f) => !by.has(f) && !ELSEWHERE[f]), [], 'these move an element of the page: does it go with the picture? Then it is a layer, and has a row');
});

test('every painter of the pane has one', () => {
  assert.deepEqual(Object.keys(ROWS).filter((name) => !PAINTERS[name]), [], 'a row of src/plan-pane.js that says nothing of its exposure');
  assert.deepEqual(Object.keys(PAINTERS).filter((name) => !ROWS[name]), []);
});

test('and so has everything that is laid on the pane\'s own canvas and on the stage\'s', () => {
  const WORDS = new Set(['if', 'for', 'while', 'switch', 'function', 'return', 'catch']);
  for (const [file, parts] of Object.entries(OVER)) {
    const called = new Set();
    for (const name of parts.in) {
      let body = bodyOf(file, name);
      // (of the stage's frame the part that draws, and there its painters, by what they are called: it asks and sets other things too)
      if (file === 'gl3.js') { body = body.slice(body.indexOf('gpuFence.poll();') + 16, body.indexOf('gpuFence.push();')); assert.ok(body.length > 100, 'the drawing part of the stage\'s frame'); }
      const calls = file === 'gl3.js' ? /(?<![.\w])((?:expose|paint|draw|lay|stroke|smear|render)\w*)\(/g : /(?<![.\w])([A-Za-z]\w*)\((?=[^()]*\bctx\b)/g;
      for (const m of body.matchAll(calls)) if (!WORDS.has(m[1])) called.add(m[1]);
    }
    assert.ok(called.size >= 4, `${file}: ${[...called].join(' ')}`);
    assert.deepEqual([...called].filter((name) => !parts[name]), [], `${file}, ${parts.in.join(' and ')}: these are laid over a picture that may have been exposed, and say nothing of an exposure`);
    assert.deepEqual(Object.keys(parts).filter((name) => name !== 'in' && !called.has(name)), [], `${file}: rows of what is laid there no more`);
  }
});

test('a row says one thing, of files that are there, and an exposure is where it says', () => {
  for (const [name, r] of rows) {
    assert.equal(['shut', 'stands', 'open'].filter((k) => r[k]).length, 1, name);
    assert.ok(files.includes(r.by), `${name}: src/${r.by}`);
    if (r.shut) assert.ok(files.includes(r.shut) && /expos|shutter|smear|blur/i.test(code(r.shut)), `${name}: is there an exposure in src/${r.shut}?`);
  }
});

// (what rode sharp on Sat 26 Dec 2026: the names, what is chosen, the preview and the rim in three painters, the edges of the tiles at the end of Unfold, the marks on a figure that opens, and Zip's names, sixteen rows. Mended, a row
// says `shut`, and the number goes down. The two that are left: the lines of the cells and of what is chosen, over the Commas' own pane)
const OPEN = 2;
test('and no more ride sharp than are known to', () => {
  const open = rows.filter(([, r]) => r.open).map(([name]) => name);
  assert.ok(open.length <= OPEN, `${open.length} rows are open: ${open.join(' ')}`);
});
