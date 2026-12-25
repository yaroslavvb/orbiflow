// address-page.test.js — what a hand has chosen, and the page opened again at its own address, or at one that somebody typed: the whole built page in Node (tools/lib/page-twin/), so that each line that writes a word of the
// address and each that reads one is the page's own. (The words by themselves: chosen-address.test.js and its neighbours, page-url.test.js.) DESIGN_PRINCIPLES.md, 5: every piece of state is in the address, and a reload brings it back.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'address-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here, and run there
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), press = (on, n = 0) => [{ act: 'click', on, n }, ...rest(6)];
/** The words in the browser's bar, and what the page says of itself. */
const SAYS = { act: 'run', js: `const s = o.state(); return JSON.stringify({ bar: decodeURIComponent(location.hash), sig: s.sig, print: s.print, chart: s.chart, zoom: s.zoom, tab: s.main, dec: s.dec, sel: s.sel, dark: s.dark, address: String(s.address).replace(/^[^#]*#/, '') });` };
/** The page opened at an address (its # with it), and what it says at each SAYS of the steps. */
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'an address', device: 'laptop', address, theme: 'dark', steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** The page loaded again: at the words that are in its bar. */
const again = (s, ...steps) => walk(s.bar, SAYS, ...steps);

test('what is chosen in the row of features is chosen after a reload, with the scissors on: a corner of a mirror, a mirror, the ends of a tube, whatever has no letter of its own', async () => {
  // (∗642 and its like open with the scissors off, and their key is off: a hand comes there from another surface, with them on)
  const ROWS = [['*2223', 0, 2], ['*642', 0], ['*532', 1], ['*2222', 3], ['3*4', 1], ['**', 1], ['ff', 0], ['*5.', 0], ['*33x', 1, 2], ['3333', 1, 3]];
  await Promise.all(ROWS.map(async ([sig, ...at]) => {
    const [s] = await walk(`#k=${sig}&print=chain`, run('o.setDecompose(true)'), rest(10), at.map((n) => press('#feats .feat', n)), rest(20), SAYS);
    assert.equal(s.sel.length, at.length, `${sig}: ${s.sel}`);
    assert.equal(s.bar, `#${s.address}`, sig);
    const [back] = await again(s, rest(2));
    assert.deepEqual([back.sel, back.dec, back.bar], [s.sel, true, s.bar], `${sig}: the page that ${s.bar} opens`);
  }));
});
