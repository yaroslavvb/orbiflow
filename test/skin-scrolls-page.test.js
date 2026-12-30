// skin-scrolls-page.test.js — the Clocks on a closed figure, on the whole built page in Node (tools/lib/page-twin/): what the stage is told in each picture, and what the page paints for it (src/torus-print.js, src/skin-scrolls.js).
// Until Sun 27 Dec 2026 the Pattern's painter drew a picture of them in every frame, which was sent to the stage: one for all of the figure, and soft there. The figure works them out for itself now, closed and as it opens, and nothing
// is painted for a closed one, whether they run or stand. From the press of Unfold on the tile has its picture, for what lies flat to wear.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skin-scrolls-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js }), mark = (words) => ({ act: 'mark', words });
/** From here on it is written down what the stage is told of the figure: how far open, by which shape, and whether it works out scrolls that run or stand. */
const WATCH = run(`const S = o.stage, tell = S.setTorusUnfold, wear = S.setTorusTile, W = window.said = { told: [], worn: 0 };
  S.setTorusUnfold = (f, q) => { W.told.push(!f ? 'nothing' : [f.shape?.opens ? 'open' : 'closed', f.t < 1 || f.tile > 0 ? 'on its way' : 'shut', f.scrolls ? (f.scrolls.runs ? 'runs' : 'stands') : 'a picture'].join(', ')); return tell(f, q); };
  S.setTorusTile = (...a) => { W.worn++; return wear(...a); }`);
const SAY = run('const W = window.said, had = JSON.stringify({ told: [...new Set(W.told)], times: W.told.length, worn: W.worn, coat: o.motion.coat().painted }); W.told = []; W.worn = 0; return had');

/** The page at that address, stretch by stretch, [name, steps]: → by name { told, times, worn, coat, painted }: what was told, in its order and how often; how many pictures the figure was given; how many sharp ones it has; and how often a canvas of the Pattern's was painted. */
async function play(address, list, device = 'laptop') {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the Clocks on a closed figure', device, address, theme: 'dark', steps: [...rest(40), WATCH, ...list.flatMap(([name, steps]) => [mark(name), ...steps, SAY])] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  const begins = [...list.map(([name]) => lines.indexOf(`-- ${name}`)), lines.indexOf('> the page is left')];
  return Object.fromEntries(list.map(([name], i) => {
    const part = lines.slice(begins[i], begins[i + 1]), said = JSON.parse(part.filter((l) => l.startsWith('  gives ')).at(-1).slice(8).replace(/^"|"$/g, '').replaceAll('\\"', '"'));
    return [name, { ...said, painted: part.filter((l) => /^paint (#clocks|#c2|canvas\(#stage2>\d+\)) /.test(l)).length }];
  }));
}

test('while they run nothing is painted for the closed figure: it is told in every picture what they show', async () => {
  for (const [address, device] of [['#k=3333&print=clocks&tab=surface', 'laptop'], ['#k=532&print=clocks&tab=surface', 'ipad-chrome'], ['#k=o&print=clocks&tab=surface', 'pixel-10'], ['#k=2222&print=clocks&tab=surface&tc=c2.1.0.0_t2.0.0.1', 'laptop']]) {
    const { runs } = await play(address, [['runs', rest(30)]], device);
    assert.deepEqual(runs.told, ['closed, shut, runs'], address);
    assert.ok(runs.times >= 30 && runs.worn === 0 && runs.painted === 0, `${address}: ${JSON.stringify(runs)}`);
  }
});

test('from the press of Unfold on the tile has its picture, and the sheet goes on without it until it lies flat; and shut again it needs none', async () => {
  const to = (j, n = 20) => [run(`o.unfold.to(${j})`), ...rest(n)];
  const got = await play('#k=3333&print=clocks&tab=surface', [['pressed', [run('o.unfold.open(0)'), ...rest(20)]], ['opens', to(0.3)], ['flat', to(0.5)], ['its copies', to(0.8)], ['back', to(0.2)], ['shut', [run('o.unfold.close()'), ...rest(60)]], ['runs', rest(20)]]);
  assert.deepEqual(got.pressed.told, ['closed, shut, runs', 'open, shut, runs'], 'never in a picture that is soft');
  for (const name of ['opens', 'back']) assert.ok(got[name].told.at(-1) === 'open, on its way, runs' && got[name].worn >= 15, `${name}, and the picture is there for it to lie flat in: ${JSON.stringify(got[name])}`);
  for (const name of ['flat', 'its copies']) assert.equal(got[name].told.at(-1), 'open, on its way, a picture', name);
  assert.equal(got.shut.told.at(-1), 'closed, shut, runs');
  assert.ok(got.runs.worn === 0 && got.runs.painted === 0, JSON.stringify(got.runs));
});

test('stopped, and as the Scrolls, they are worked out as well, with nothing painted, and the picture of the tile is there when it is wanted', async () => {
  const got = await play('#k=3333&print=clocks&tab=surface', [['stopped', [run('o.setPrintPaused(true)'), ...rest(100)]], ['opened', [run('o.unfold.open(0)'), ...rest(20)]], ['shut', [run('o.unfold.close()'), ...rest(100)]], ['goes on', [run('o.setPrintPaused(false)'), ...rest(20)]], ['the Scrolls', [run('o.setPrint("scrolls")'), ...rest(100)]], ['the Chain', [run('o.setPrint("chain")'), ...rest(100)]]]);
  assert.equal(got.stopped.told.at(-1), 'closed, shut, stands');
  assert.deepEqual([got.stopped.worn, got.stopped.painted, got.stopped.coat], [0, 0, 0], 'no picture, and none of the sharp ones that another print has at rest');
  assert.ok(got.opened.told.at(-1) === 'open, shut, stands' && got.opened.worn >= 1, JSON.stringify(got.opened));
  assert.equal(got.shut.told.at(-1), 'closed, shut, stands');
  assert.equal(got['goes on'].told.at(-1), 'closed, shut, runs');
  assert.deepEqual([got['the Scrolls'].told.at(-1), got['the Scrolls'].coat], ['closed, shut, stands', 0]);
  assert.ok(got['the Chain'].told.at(-1) === 'closed, shut, a picture' && got['the Chain'].coat > 0, 'another print has its picture, and its sharp ones');
});

test('the Scrolls taken where the Clocks stand stopped are full in every copy, whatever its offset in time, and the Clocks taken again stand as they did', async () => {
  // (both stand at half a period in a stopped link that names no time. The figure went on showing what it had been told of the Clocks there, with half of the copies empty: found on the joined tree of Sun 27 Dec 2026)
  const SHOWS = run('const s = window.last.scrolls; return JSON.stringify({ print: o.state().print, full: s.kinds.map((k) => k.part > 0.999) })');
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the Scrolls after stopped Clocks', device: 'laptop', address: '#k=2222&print=clocks&tab=surface&paused=1&tc=c2.1.0.0_t2.0.0.1', theme: 'dark', brief: true, steps: [
    ...rest(40), run('const S = o.stage, tell = S.setTorusUnfold; S.setTorusUnfold = (f, q) => { window.last = f; return tell(f, q); }; o.setTheme("light")'), ...rest(20), SHOWS, run('o.setPrint("scrolls")'), ...rest(40), SHOWS, run('o.setPrint("clocks")'), ...rest(40), SHOWS] } });
  assert.equal(fell, undefined);
  const said = lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.deepEqual(said.map((x) => x.print), ['clocks', 'scrolls', 'clocks'], lines.filter((l) => /threw|ERROR/.test(l)).join());
  assert.ok(said[0].full.includes(false), 'an offset of half a period: some copies are empty as the others are full');
  assert.ok(said[1].full.every(Boolean), JSON.stringify(said[1]));
  assert.deepEqual(said[2].full, said[0].full);
});

test('chosen while the small Pattern still goes beside the scissors, they are on the figure at once, and not when that has come to rest', async () => {
  // (a figure that wears a picture waits there for one of the place where the repeat lies by now. These read none, and until Tue 29 Dec 2026, 13:00, they waited as well: 1.6 s after a flick. Seen by a reader before it was live)
  const slip = { type: 'mouse', dy: 0 }, flick = [{ act: 'pointerdown', on: '#c2', type: 'mouse' }, ...[8, 26, 48, 72, 98].map((dx) => ({ act: 'pointerslip', ...slip, dx })), { act: 'pointerup', ...slip, dx: 98 }];
  for (const [address, print] of [['#k=442&print=weave&tab=surface&dec=1', 'clocks'], ['#k=xx&print=pebbles&tab=surface', 'scrolls']]) {
    const got = await play(address, [['goes', [...flick, ...rest(3), run('return o.state().moving')]], ['chosen', [run(`o.setPrint("${print}")`), ...rest(6)]], ['still goes', rest(2)]]);
    assert.deepEqual(got['still goes'].told, [`closed, shut, ${print === 'clocks' ? 'runs' : 'stands'}`], `${address}, then the ${print}: ${JSON.stringify(got)}`);
  }
});
