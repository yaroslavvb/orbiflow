// open-end-page.test.js — where the picture stands at the end of Unfold, from behind a figure too, and where the Pattern stands after it: on the whole built page in Node (tools/lib/page-twin/), by its tabs, its keys, its sliders and its links.
// (The rule by itself is in test/open-side.test.js, over the kinds of surfaces. What of the page's own asks for it, no test there sees: the Pattern's tab, src/page-layout.js; Reload, src/page-places.js; the zoom and the Lengths that the page has)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-end-page-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` });
/** What the stage is told of the open tile is kept. */
const LISTEN = run('const { stage } = o, tell = stage.setTorusUnfold; stage.setTorusUnfold = (f) => { globalThis.__told = f; return tell(f); }; if (o.unfold.state().open) o.unfold.to(o.unfold.state().j);');
/** Which side lies open, how far the middle of its tile ends from that of the picture, how the Pattern stands, and the address. */
const says = { act: 'run', js: `const s = globalThis.__told?.shape, { st, kind } = o.model(); return JSON.stringify({ behind: s?.behind ?? null, far: s?.goes ? (kind === 'H' ? Math.acosh(Math.max(1, s.goes[8])) : Math.hypot(s.goes[2], s.goes[5])) : null, view: [...st.view], address: String(o.state().address).replace(/^#/, '') });` };
const BEHIND = '&eye=2.8_0.3_1', eye = (az, el) => run(`o.stage.view = { ...o.stage.view, az: ${az}, el: ${el} }`), to = (j) => [run(`o.unfold.to(${j})`), rest(40)], open = (j) => [run(`o.unfold.open(${j})`), rest(70)], tab = (name) => [run(`o.setMain('${name}')`), rest(40)], away = [to(0), run('o.unfold.close()'), rest(60)];
async function walk(address, ...steps) {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the end', device: 'laptop', address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(60), LISTEN, ...rest(60), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const same = (a, b, by = 1e-6) => a.view.every((v, i) => Math.abs(v - b.view[i]) < by * (1 + Math.abs(v))), word = (s, name) => new URLSearchParams(s.address).get(name);

// (Until the last build before it was live the Pattern was his from there on, and the way from the front ended 4.2 of the plane's units aside)
test('from the end, seen from behind, he goes to the Pattern and finds it as he saw it; and as he opens the figure from its front after that, the way ends in the middle, and the Pattern is home', async () => {
  await Promise.all([['ooo', 'quotient'], ['3333', 'pebbles']].map(async ([sig, print]) => {
    const [home, end, tabbed, front, shut] = await walk(`k=${sig}&print=${print}&tab=surface${BEHIND}`, says, open(1), says, tab('pattern'), says, tab('surface'), eye(-0.3, 0.3), rest(100), open(0.7), says, away, says), what = `${sig}: ${[home, end, tabbed, front, shut].map((s) => `${s.behind} ${s.far?.toFixed(3)}`)}`;
    assert.ok(end.behind && end.far < 1e-5 && !same(end, home, 1e-3), what);
    assert.ok(same(tabbed, end), `${what}: the Pattern stands as it was seen at the end`);
    assert.ok(front.behind === false && front.far < 0.03 && word(front, 'v') === null, `${what}; ${front.address}`);
    assert.ok(same(shut, home), `${what}: and shut`);
  }));
});

test('nearer, by another Length, and by Reload at the end, it ends in the middle from behind, and its link opens so', async () => {
  const again = async (s, what) => { const [is] = await walk(s.address, says); assert.ok(is.behind === s.behind && Math.abs(is.far - s.far) < 1e-4 && same(is, s, 1e-4) && is.address === s.address, `${what}: ${s.far} and in its link ${is.far}; ${s.address} and ${is.address}`); };
  await Promise.all([
    (async () => { const [near] = await walk(`k=oo&print=quotient${BEHIND}`, run('o.setZoom(2)'), rest(30), tab('surface'), open(0.7), says); assert.ok(near.behind && near.far < 1e-5 && word(near, 'v') === null, near.address); await again(near, 'twice as near'); })(),
    (async () => {
      const [had, long, shut] = await walk(`k=ooo&print=quotient${BEHIND}&dec=1`, ...[false, true].map((last) => ({ act: 'range', on: '#len3', f: 0.6, last })), rest(60), run('o.setDecompose(false)'), rest(40), says, tab('surface'), rest(100), open(0.7), says, away, says);
      assert.ok(word(long, 'c') && word(had, 'v') && word(long, 'v') === word(had, 'v'), `the slider has moved the picture by a hair, and the address says it as it stood then: ${had.address}; ${long.address}`);
      assert.ok(long.behind && long.far < 0.1 && same(shut, had), `with another Length it ends ${long.far} aside; ${long.address}`); await again(long, 'with another Length');
    })(),
    (async () => { const [end] = await walk(`k=3333&print=pebbles&tab=surface${BEHIND}`, open(1), { act: 'key', key: '0' }, rest(90), says); assert.ok(end.behind && end.far < 1e-5 && word(end, 'v') === null, `by Reload: ${end.far}; ${end.address}`); })(),
  ]);
});
