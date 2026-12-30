// The Weave on the Surface on the whole built page in Node (tools/lib/page-twin/): which of its two pictures the page asks its painters for, where. In the shape, and in the small Pattern beside it. test/weave-strands.test.js has what the strands are; that the page
// hands them on was seen by no test: with the one line in page-loop.js out no shape had any, and every unit file passed (Tue 29 Dec 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { PARTS } from '../src/weaving.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [blue, orange, purple, green] = PARTS;
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weave-strands-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here as functions, and run there
/** From here on every picture of the weave that is asked for is kept: its colours, the lowest first. */
const LISTEN = (o) => { const { disc } = o, draw = disc.draw, seen = (globalThis.woven = []); disc.draw = (a) => { const W = a.sphereWeave; seen.push([...new Set(W ? W.bands.map((b) => b.color) : (a.weave ?? []).map((g) => g.color))]); return draw(a); }; };
const SAYS = () => JSON.stringify(globalThis.woven.splice(0));
const inPage = (fn) => ({ act: 'run', js: `return (${fn})(o)` }), run = (js) => ({ act: 'run', js }), rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), says = inPage(SAYS);
async function walk(address, steps, print = 'weave') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the strands of a weave', device: 'laptop', address: `#${address}&print=${print}&tab=surface`, theme: 'dark', steps: [...rest(60), inPage(LISTEN), ...steps.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

test('the page has a weave drawn with one colour to a strand for the closed shape, and in the colours of the Pattern as it opens past the middle of the fold; and there and back again', async () => {
  for (const [address, shut, open] of [['k=532', [orange], [blue, orange, purple]], ['k=432', [purple, orange], [orange, purple]], ['k=333', 2, 6]]) {
    const [there, back] = await walk(`${address}&unf=0.3`, [run('o.unfold.to(0.1)'), rest(30), says, run('o.unfold.to(0.4)'), rest(30), says]);
    const as = (picture, want) => (typeof want === 'number' ? assert.equal(picture.length, want, `${address}: ${picture}`) : assert.deepEqual([...picture].sort(), [...want].sort(), address));
    assert.ok(there.length && back.length, `${address}: ${there.length} and ${back.length} pictures`); as(there.at(-1), shut); as(back.at(-1), open);
  }
});

test('with the scissors on, the small Pattern beside the shape is drawn in its own colours, and the shape has a picture of its own, strand by strand', async () => {
  // (the green ways of ×× and its purple ones are one strand)
  const [seen] = await walk('k=xx&dec=1', [run('o.setTheme("light")'), rest(20), says]), whole = (p) => [blue, orange, purple, green].every((c) => p.includes(c)), strands = (p) => p.includes(purple) && !p.includes(green);
  // (the shape's, and then the pane's: test/pattern-draws-page.test.js)
  assert.ok(seen.length >= 2, `${seen.length} pictures`); assert.ok(whole(seen.at(-1)), `what stands in the pane at last has ${seen.at(-1)}`);
  assert.ok(seen.some(strands), 'and the shape is given one with a colour to each strand'); assert.ok(seen.every((p) => whole(p) || strands(p)), JSON.stringify(seen));
});

test('with the scissors on, the names of the ends stand in the small Pattern and not on the shape, in every print that is a picture', async () => {
  // (∗2222 opens so by itself, in the Pebbles, and had a star and half a number on its corners: the shape was read off the small pane, names and all)
  const NAMES = (o) => { const { disc } = o, draw = disc.draw, seen = (globalThis.woven = []); disc.draw = (a) => { seen.push((a.names ?? []).filter(Boolean).length); return draw(a); }; };
  for (const [address, print] of [['k=*2222&dec=1', 'pebbles'], ['k=2*22&dec=1', 'voronoi'], ['k=333&dec=1', 'weave']]) {
    const [seen] = await walk(address, [inPage(NAMES), run('o.setTheme("light")'), rest(20), says], print);
    assert.ok(seen.length >= 2 && seen.at(-1) > 0, `${address}, ${print}: ${seen} names in the pictures, and the last is what stands in the pane`); assert.ok(seen.includes(0), `${address}, ${print}: the shape has one with none: ${seen}`);
  }
});
