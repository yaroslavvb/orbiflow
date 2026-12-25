// Every name that a file of src/ uses is declared in it, imported, or the browser's own (tools/undeclared.cjs, with the reason); and no file holds what a merge left in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GENERATED } from '../tools/lib/by-case.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TOOL = path.join(root, 'tools', 'undeclared.cjs');
const ask = (files = []) => spawnSync(process.execPath, ['--expose-internals', TOOL, ...files], { encoding: 'utf8' });

test('no file of src/ uses a name that it neither declares nor imports', () => {
  const { status, stdout, stderr } = ask();
  assert.equal(status, 0, `${stdout}${stderr}`);
  // (and it reads all of them but the four that the build writes)
  const text = fs.readFileSync(TOOL, 'utf8');
  for (const f of GENERATED) assert.ok(text.includes(`'${path.basename(f)}'`), f);
});

test('it finds the one that broke every address with `unf=`, and lets pass what only looks like one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'undeclared-')), file = path.join(dir, 'a.js');
  fs.writeFileSync(file, "import { a as b } from './x.js';\nexport const f = ({ c, d: { e = b } = {} }, ...g) => { const { h } = c; label: for (const i of g) { if (i) break label; } return { h, e, stage: opensOnStage(h) }; };\nclass K { m() { return K.name; } }\nexport { K };\n");
  const { status, stdout } = ask([file]);
  fs.rmSync(dir, { recursive: true });
  assert.equal(status, 1);
  assert.deepEqual(stdout.trim().split('\n').map((l) => l.replace(/^.*?:(?=\d)/, '')), ['2: opensOnStage', '1 undeclared']);
});

test('no file of src/, test/ or tools/ holds the marks of a merge that was not ended', () => {
  // (in a comment they are no fault of syntax: a page was built and filmed with them on Thu 24 Dec 2026)
  const left = [];
  const read = (dir) => { for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') read(p); } else if (/\.(m?js|cjs|css|html|json|md)$/.test(e.name) && /^(<{7} |>{7} )/m.test(fs.readFileSync(path.join(root, p), 'utf8'))) left.push(p); } };
  ['src', 'test', 'tools'].forEach(read);
  for (const f of fs.readdirSync(root)) if (f.endsWith('.md') && /^(<{7} |>{7} )/m.test(fs.readFileSync(path.join(root, f), 'utf8'))) left.push(f);
  assert.deepEqual(left, []);
});
