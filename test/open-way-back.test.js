// The way back from the end of Unfold, on the whole built page in Node (tools/lib/page-twin/): how much of the picture of the end lies over the next ones, and where on the way it has gone (src/torus-print.js, GONE_BY; src/gl3.js, standAt).
// Since Mon 28 Dec 2026 that picture goes by and by, for all the marks of the group went with it at a stroke. It took 420 ms however far the way had come by then. Play is at the tile again in 520: for a third of a second the whole Pattern
// stood behind the copies that were leaving it, every one of them seen twice, and a press on the rail showed it over a few of them. The check in the browser of the way back (tools/check/unfold/holes-and-pillows-open-in-their-print.mjs) said so.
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-way-back-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here as functions, and run there
/**
 * From here on it is written down how much of its last picture the stage lays over the one that it draws (src/last-picture.js, draw: so much of the one and the rest of the other).
 * drawn: how many pictures it has drawn by the time that was last asked
 */
const LISTEN = (o) => {
  const gl = o.stage.canvas.getContext('webgl2'), { blendColor, blendFunc } = gl, S = (globalThis.last = { much: 0, over: 0, drawn: o.stage.blurInfo().draws });
  gl.blendColor = (r, g, b, a) => { S.much = a; return blendColor.call(gl, r, g, b, a); };
  gl.blendFunc = (from, to) => { if (from === gl.CONSTANT_ALPHA) S.over = S.much; return blendFunc.call(gl, from, to); };
};
/** Of the picture that this frame has drawn: [how far the copies are on their way, how much of the last one lies over it, was there one] */
const SAYS = (o) => { const S = globalThis.last, { draws } = o.stage.blurInfo(), says = [o.unfold.state().tile, S.over, draws > S.drawn]; S.over = 0; S.drawn = draws; return JSON.stringify(says); };
// (each of these is a frame of the page's)
const inPage = (fn) => ({ act: 'run', js: `return (${fn})(o)` }), run = (js) => ({ act: 'run', js }), rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), pictures = (n) => Array.from({ length: n }, () => inPage(SAYS));
/** The page at its end; then `steps`. -> for each picture that was asked for, how far the copies are on their way, and how much of the last picture lies over it */
async function walk(address, steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the way back from the end of Unfold', device: 'laptop', address: `#${address}&marks=1&tab=surface&unf=1`, theme: 'dark', steps: [...rest(70), inPage(LISTEN), ...steps.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8)))).map(([tile, over, isDrawn]) => ({ tile, over, isDrawn }));
}

/** Each geometry in a chart that Unfold ends in and in one that it does not; and a tile that is not cut, a strip, and the donut, which rolls out by a way of its own. until: where the copies begin to leave; on the globe, where they are seen to. */
const VIEWS = [
  ['k=3333&print=quotient', 0.8], ['k=3333&print=quotient&chart=uhp', 0.8], ['k=*642&print=weave', 0.8], ['k=442&print=quotient&chart=riemann', 0.8], ['k=2*i&print=quotient&chart=plane', 0.8], ['k=o&print=weave', 0.8],
  ['k=532&print=quotient', 0.9], ['k=*432&print=weave&chart=mercator', 0.9],
];
const told = (list) => list.map(({ tile, over, isDrawn }) => `${tile.toFixed(3)}: ${isDrawn ? over.toFixed(2) : 'none'}`).join('  ');

test('under Play the picture of the end goes over the first ones of the way back, a little at a time, and has gone when the copies leave', async () => {
  for (const [address, until] of VIEWS) {
    const way = await walk(address, [run("o.unfold.play('pattern')"), pictures(26)]), back = way.filter(({ tile, isDrawn }) => isDrawn && tile < 1), says = `${address}: ${told(way)}`;
    assert.ok(back.length > 20 && back.at(-1).tile < 0.3, `it goes back: ${says}`);
    assert.ok(back[0].over > 0.9, `the first picture of the way is as the last one at the end, its marks with it: ${says}`);
    back.forEach(({ over }, i) => assert.ok(!i || (over <= back[i - 1].over && back[i - 1].over - over < 0.4), `it goes a little at a time: ${says}`));
    for (const { tile, over } of back) if (tile <= until) assert.equal(over, 0, `and nothing of it lies over the copies on their way: ${says}`);
  }
});

test('a press on the rail from the end in among the copies shows them alone, in its first picture; and near the end the picture of that goes by the time, where the thumb stands', async () => {
  for (const [address] of VIEWS.filter((_, i) => i % 3 === 0)) {
    const all = await walk(address, [run('o.unfold.to(0.7)'), pictures(4), run('o.unfold.to(1)'), rest(60), run('o.unfold.to(0.985)'), pictures(30)]), [among, near] = [all.slice(0, 4), all.slice(4)].map((l) => l.filter(({ isDrawn }) => isDrawn));
    assert.ok(among.length && among.every(({ tile, over }) => tile < 0.7 && over === 0), `${address}: ${told(among)}`);
    assert.ok(near[0].over > 0.7 && near[12].over > 0.2 && near[12].over < near[0].over && near.at(-1).over === 0, `${address}: ${told(near)}`);
  }
});
