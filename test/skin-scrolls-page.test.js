// skin-scrolls-page.test.js — the Clocks on a closed figure, on the whole built page in Node (tools/lib/page-twin/): what the stage is told in each picture, and what the page paints for it (src/torus-print.js, src/skin-scrolls.js).
// Until Sun 27 Dec 2026 the Pattern's painter drew a picture of them in every frame, which was sent to the stage: one for all of the figure, and soft there. The figure works them out for itself now, and nothing is painted while they
// run; a press of Unfold has the picture of the tile, as before; and where they stand one is painted, and the sharp ones of a rest, for the figure to open in.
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

test('from the press of Unfold on it goes on so until the picture of the open tile is there, and shut again at once', async () => {
  const got = await play('#k=3333&print=clocks&tab=surface', [['pressed', [run('o.unfold.open(0)'), ...rest(20)]], ['open', [run('o.unfold.to(0.3)'), ...rest(20)]], ['shut', [run('o.unfold.close()'), ...rest(60)]], ['runs', rest(20)]]);
  assert.deepEqual(got.pressed.told, ['closed, shut, runs', 'open, shut, a picture'], 'never closed and bare, and never closed in a picture that is soft');
  assert.ok(got.open.told.every((s) => s === 'open, on its way, a picture') && got.open.worn >= 15, JSON.stringify(got.open));
  assert.equal(got.shut.told.at(-1), 'closed, shut, runs');
  assert.ok(got.runs.worn === 0 && got.runs.painted === 0, JSON.stringify(got.runs));
});

test('stopped, and as the Scrolls, they are worked out as well, and the figure has its sharp pictures to open in', async () => {
  const got = await play('#k=3333&print=clocks&tab=surface', [['stopped', [run('o.setPrintPaused(true)'), ...rest(100)]], ['opened', [run('o.unfold.open(0)'), ...rest(20)]], ['shut', [run('o.unfold.close()'), ...rest(100)]], ['goes on', [run('o.setPrintPaused(false)'), ...rest(20)]], ['the Scrolls', [run('o.setPrint("scrolls")'), ...rest(100)]], ['the Chain', [run('o.setPrint("chain")'), ...rest(100)]]]);
  assert.equal(got.stopped.told.at(-1), 'closed, shut, stands');
  assert.ok(got.stopped.worn >= 1 && got.stopped.coat > 0, `a picture, and the sharp ones: ${JSON.stringify(got.stopped)}`);
  assert.equal(got.opened.told.at(-1), 'open, shut, a picture');
  assert.equal(got.shut.told.at(-1), 'closed, shut, stands');
  assert.deepEqual([got['goes on'].told.at(-1), got['goes on'].coat], ['closed, shut, runs', 0], 'and those of before are none of what runs');
  assert.equal(got['the Scrolls'].told.at(-1), 'closed, shut, stands');
  assert.equal(got['the Chain'].told.at(-1), 'closed, shut, a picture', 'another print has its picture');
});
