// deep-link.test.js — a link to a place past 16 times on a hyperbolic surface, made on the page and opened in another: the whole built page in Node (tools/lib/page-twin/). DESIGN_PRINCIPLES.md, 5: a link reopens
// what he saw.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { PLAIN } from '../src/weaving.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-link-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** What the page says of itself: its address, the zoom and the camera, and each band by its length and its colour, with how much of its width the Kagome draws. (A band's name may
 * be another one in another page.) */
const SAYS = `const s = o.state(), d = o.disc.deep(), w = o.weave(); return JSON.stringify({ address: String(s.address).replace(/^#/, ''), zoom: s.zoom, mode: d ? d.mode : 0,
  bands: (w ? w.classes : []).filter((c) => c.half > 0).map((c) => c.len.toFixed(2) + ' ' + c.kind).sort(), kagome: (o.kagome() || []).flatMap((g) => g.classes.map((c) => c.len.toFixed(2) + ' ' + g.color + ' ' + c.drawn.toFixed(2))).sort() });`;
const says = { act: 'run', js: SAYS }, rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), wheel = (n, x, y) => Array.from({ length: n }, () => ({ act: 'wheel', x, y, dx: 0, dy: -100, pinch: true }));
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a deep link', device: 'laptop', address: `#${address}`, theme: 'dark', steps: [...rest(20), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

// (The view stands in such a link in six digits, by which a cone point that lies on a band's line is a little beside it, one copy to the left and another to the right: every band was gray, and stayed so. Until Fri 25
// Dec 2026)
test('a link to a place deep in the Weave or the Kagome opens it in the colours that it was left in, with the same bands, and says the same words again', async () => {
  // (from the camera by the rim, 1, and from the one far inside, 2)
  await Promise.all([['k=3333&p=01a.a23&c=2.63392_0_0&print=weave&marks=0', 34, 2, 0.42, 0.55], ['k=22222&print=kagome&marks=0', 12, 1, 0.56, 0.44], ['k=o22&print=weave&marks=0&chart=klein', 34, 2, 0.6, 0.6]].map(async ([address, notches, camera, x, y]) => {
    const [whole, left] = await walk(address, says, wheel(notches, x, y), rest(8), says), at = `${address} at ${left.zoom.toFixed(0)} times`;
    assert.ok(left.mode === camera && whole.bands.length > 3, `${at}: by the camera ${left.mode}`);
    const [opened] = await walk(left.address, says);
    assert.deepEqual([left.bands, left.kagome], [whole.bands, whole.kagome], `${at}: zoomed in to`);
    assert.deepEqual([opened.bands, opened.kagome], [whole.bands, whole.kagome], `${at}: opened`);
    assert.equal(opened.address, left.address, `${at}: the page writes the same words again`);
  }));
  // (the reader's own link, 1,808 times in)
  const [its] = await walk('k=3333&p=01a.a23&c=2.63392_0_0&print=weave&v=0_-2.3962954365_0.6063665979_2.2672262063&lz=7.5&dr=1399.815448&da=1.052161&ls=6.753514&dm=1.081036_0.235567_-0.473424_-0.046251_1.090294_-0.4369_-0.413252_-0.4942_1.189543', says);
  assert.ok(its.zoom > 1800 && its.bands.length === 4 && !its.bands.some((b) => b.endsWith(PLAIN)), `${its.bands}`);
});
