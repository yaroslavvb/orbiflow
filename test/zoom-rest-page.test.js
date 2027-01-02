// zoom-rest-page.test.js — the page itself in plain Node (tools/lib/page-twin/), under the hand that brings the Jets nearer: a pinch that has only paused leaves their window of finer ink as it is, and once the fingers are lifted and the zoom has run out it is as fine as where the link of that place opens it
// (src/fluid-zoom-core.js, createSide; what tells it of the hand: D.pinched, src/pattern-gestures.js, by page-fluid-step.js and fluid-loop.js). test/zoom-rest.test.js has the rule and the class.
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
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-rest-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js });
/** What stands there: the side of the window (of its texel, in the hyperbolic plane), the zoom, the address. */
const asks = run('const f = o.fluid(), w = f.hypZoomWin; return ["stands", w ? Math.max(w.half[0] / w.dyeW, w.half[1] / w.dyeH) : f.zoomSpan, o.state().zoom, o.state().address];');
/** Its programs are made as the window comes, and it has gone again before the hand does. */
const visit = [...rest(40), run('o.setZoom(6)'), ...rest(80), run('o.setZoom(1)'), ...rest(170)], held = Array(40).fill(asks);
const seen = async (walk) => {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'zoom rest', theme: 'dark', brief: true, ...walk } }, { minutes: 4 });
  assert.equal(fell, undefined, fell);
  const at = []; let part = 0;
  for (const l of lines) { if (l.includes('-- lifted')) part = 1; const m = /^\s*gives (\["stands".*\])$/.exec(l); if (m) at.push([part, ...JSON.parse(m[1]).slice(1)]); }
  return at;
};
const linkOf = async (device, address, more = {}) => (await seen({ device, address: `#${String(address).replace(/^[^#]*#/, '')}`, steps: [...rest(120), asks], ...more })).at(-1);

for (const [name, device, sig, more, hand, lift] of [
  ['two fingers on an iPad', 'ipad-chrome', '*442', {}, [run('o.setZoom(1.8)'), ...rest(20), { act: 'down', x: 0.42, y: 0.5, id: 7, type: 'touch' }, { act: 'down', x: 0.58, y: 0.5, id: 8, type: 'touch' }, ...Array.from({ length: 36 }, (_, i) => ({ act: 'two', x: 0.5, y: 0.5, apart: 0.08 * 4 ** ((i + 1) / 36), type: 'touch' }))],
    [{ act: 'up', x: 0.18, y: 0.5, id: 7, type: 'touch' }, { act: 'up', x: 0.82, y: 0.5, id: 8, type: 'touch' }]],
  ['two fingers on a trackpad, in Safari', 'laptop', '*642', { safari: true }, [{ act: 'gesture', type: 'gesturestart', x: 0.5, y: 0.5 }, ...Array.from({ length: 30 }, (_, i) => ({ act: 'gesture', type: 'gesturechange', x: 0.5, y: 0.5, scale: 3.6 ** ((i + 1) / 30) }))], [{ act: 'gesture', type: 'gestureend', x: 0.5, y: 0.5, scale: 3.6 }]],
]) test(`${name} that have only paused leave the window as it is, and once they are lifted it is as fine as a link's`, async () => {
  const all = await seen({ device, address: `#k=${sig}&print=jets`, ...more, steps: [...visit, ...hand, ...held, { act: 'mark', words: 'lifted' }, ...lift, ...Array(150).fill(asks)] });
  const paused = all.filter(([part]) => !part), gone = all.filter(([part]) => part), [, side, , address] = gone.at(-1), was = paused[4][1];
  assert.ok(was > 0, 'there is a window');
  assert.deepEqual([...new Set(paused.slice(4).map(([, s]) => s))], [was], 'while the fingers stand still nothing is laid anew');
  const [, link] = await linkOf(device, address, more);
  assert.ok(was > 1.13 * link, `held at ${was} for a link's ${link}: there is something to win`);
  assert.ok(Math.abs(side / link - 1) < 0.07, `${side}, where a link has ${link}`);
});
