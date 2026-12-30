// The page's own address says along which copy of its line Play goes, where a page opened there would take another (src/play-controller.js, pathTold): the whole built page in Node (tools/lib/page-twin/), so that what writes the word and what reads it are the page's own.
//
// QUEUE.md, item 72, until Wed 30 Dec 2026: after a drag a reload or the browser's Back took the nearest. The class, every kind of surface, way and hand, without a page: test/play-hand-way.test.js. Here what the page adds: a hand that it hears itself, the address that it writes once that rests, the camera past
// 16 times, whose frame is another than the address's, and how a surface is opened. DESIGN_PRINCIPLES.md, 5: a link reopens what he saw.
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
/** The page of this tree, built for this file; or one that is there already (PAGE), to see these fail on a build of before. */
function builtPage() {
  if (process.env.PAGE) return process.env.PAGE;
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'play-way-link-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** Its address, and what Play goes along: a line of the hyperbolic plane by its frame in the picture, a slide of a plane by its way. */
const SAYS = `const q = o.play(); return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), on: !!q, len: q?.len ?? null, F: q?.F ?? null, t: q?.t ?? null, zoom: o.state().zoom });`;
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), says = { act: 'run', js: SAYS };
/** A mouse drags by dx, dy (parts of the pane), and holds still before it lifts: so nothing is thrown. */
const drag = (dx, dy, x = 0.45, y = 0.48) => [{ act: 'down', x, y, type: 'mouse' }, ...Array.from({ length: 12 }, (_, k) => ({ act: 'move', x: x + (dx * (k + 1)) / 12, y: y + (dy * (k + 1)) / 12, type: 'mouse' })), ...rest(14), { act: 'up', x: x + dx, y: y + dy, type: 'mouse' }];
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a link', device: 'laptop', address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(50), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** Shift is held, and the wheel turns the picture. */
const turn = [{ act: 'holdkey', key: 'Shift' }, ...Array.from({ length: 6 }, () => ({ act: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 120, notch: true, shift: true })), ...rest(40), { act: 'letkey', key: 'Shift' }];
const word = (s, name) => new URLSearchParams(s.address).get(name), normal = ({ F }) => [F[1], F[4], F[7]];

test('a hand drags the picture under Play, and the address that the page writes then opens a page where Play goes along that very line: the page\'s own, a dot and a mirror, on the disc, past 16 times and on a wallpaper that is turned', async () => {
  let told = 0;
  for (const [address, ...hand] of [
    ['k=*642&print=chain&play=1', drag(0.1, 0.16)], ['k=3333&print=chain&play=1', drag(-0.12, 0.14)], ['k=*642&print=chain&dir=300&play=1', drag(0.09, 0.12)], ['k=*642&print=chain&dir=mirror.0&play=1', drag(0.02, 0.21)],
    ['k=*642&print=chain&dir=mirror.0&play=1', drag(0.02, 0.21), run('o.setZoom(30)'), rest(40), drag(0.05, 0.1)], ['k=442&print=chain&dir=0&play=1', turn, drag(0.1, 0)],
  ]) {
    const [made] = await walk(address, hand, rest(70), says), [again] = await walk(made.address, says), what = `${address}, opened again at ${made.address}`;
    assert.ok(made.on && again.on, `${what}: Play goes`);
    if (word(made, 'way')) told++;
    if (address.includes('442')) assert.ok(Math.abs(made.t[1]) > 0.1 && word(made, 'dir') !== '0', `${what}: it was turned, ${made.t}`);
    // (the frames of the two pages are one: the normal of the line in the picture says which it is, and which way it goes)
    if (made.F) { const a = normal(made), b = normal(again); assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 2e-4 * (1 + Math.abs(v))), `${what}: along ${b.map((v) => v.toFixed(4))}, and it went along ${a.map((v) => v.toFixed(4))}`); assert.ok(Math.abs(made.len - again.len) < 1e-4, `${what}: ${again.len} long, and it was ${made.len}`); }
    else assert.ok(Math.hypot(made.t[0] - again.t[0], made.t[1] - again.t[1]) < 1e-3, `${what}: ${again.t}, and it went ${made.t}`);
  }
  assert.ok(told >= 3, `${told} of them say the way`);
});

test('an address stays short: with Play off, and as long as the path leads to the line that Play goes along, there is no word of the way', async () => {
  for (const address of ['k=*642&print=chain&dir=300&play=1', 'k=442&print=chain&play=1', 'k=*532&print=chain&dir=orbit.5&play=1']) { const [s] = await walk(address, rest(70), says); assert.equal(word(s, 'way'), null, s.address); assert.ok(s.on); }
  const [off] = await walk('k=*642&print=chain&play=1', drag(0.1, 0.16), rest(60), run('o.goOn(false)'), rest(40), says); assert.equal(word(off, 'way'), null, off.address); assert.ok(!off.on && word(off, 'play') === null);
});
