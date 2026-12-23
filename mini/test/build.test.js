// build.mjs, and the rules that the folder as a whole keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bundle, sourceSize } from '../build.mjs';
import { prints } from '../prints.js';

const root = new URL('../', import.meta.url);
const { html, size, inputs } = await bundle();
const files = Object.keys(inputs).filter((file) => !file.startsWith('<'));

test('the entire viewer is local, self-contained and within the line budget', () => {
  assert.ok(files.every((file) => !/^\/|\.\.|node_modules/.test(file)));
  assert.ok(size.total < 10000, 'Orbiflow Mini stays small. Make room before you add more.');
  assert.ok(html.includes(size.label));
  assert.doesNotMatch(html, /<script[^>]+\bsrc=|<link[^>]+rel="stylesheet"|__SOURCE_SIZE__|__BUILD__/i);
});

test('source size counts the template and each local import once', async () => {
  const files = {
    'page.html': '<title>Demo</title>\n',
    'main.js': '// Comment\n\nimport "./shared.js";',
    'shared.js': 'export const unused = 1;\n',
    'style.css': '',
  };
  const count = await sourceSize({ ...files, '<define:__BUILD__>': {} }, (path) => files[path]);
  assert.deepEqual(count, { total: 5, files: 4, label: '0k lines' });
  for (const [lines, label] of [
    [37499, '37k lines'],
    [37500, '38k lines'],
  ])
    assert.equal((await sourceSize({}, () => 'x\n'.repeat(lines))).label, label);
});

// What each file imports, by the path from the root of the folder.
const imports = (file) => inputs[file].imports.map(({ path }) => path).filter((path) => path in inputs);

test('a folder holds the private parts of the module that it is named after', () => {
  for (const file of files)
    for (const path of imports(file)) {
      const folder = path.slice(0, path.lastIndexOf('/') + 1);
      const owner = folder.slice(0, -1) + '.js';
      assert.ok(!folder || file === owner || file.startsWith(folder), `${file} reaches into ${path}`);
    }
});

test('no module needs itself, and only main.js joins the page to the viewer', () => {
  const done = new Set();
  function walk(file, way = []) {
    assert.ok(!way.includes(file), 'a circle through ' + [...way, file].join(' → '));
    if (done.has(file)) return;
    for (const path of imports(file)) walk(path, [...way, file]);
    done.add(file);
  }
  walk('main.js');
  assert.deepEqual([...done].sort(), files.sort());
  for (const [file, users] of Object.entries({
    'ui.js': ['main.js'],
    'viewer.js': ['main.js'],
    'render.js': ['main.js'],
    'meter.js': ['main.js'],
  }))
    assert.deepEqual(
      files.filter((f) => imports(f).includes(file)),
      users,
      file,
    );
});

test('each module begins with what it is for, and each print is in the list', () => {
  for (const file of files) {
    const text = readFileSync(new URL(file, root), 'utf8');
    assert.match(text, /^\/[/*] [A-Z][^]*?[.:]/, file);
  }
  const folder = readdirSync(new URL('prints/', root)).filter((name) => name.endsWith('.js'));
  assert.deepEqual(prints.map((p) => p.id + '.js').sort(), folder.sort());
});
