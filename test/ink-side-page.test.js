// ink-side-page.test.js — the side that a closed figure is seen from in the Swirls and with a first drawing, on the whole built page in Node (tools/lib/page-twin/): what the views of these prints tell of their ink, what the page has for
// the closed shape, its tabs, its links and its address. (The stage and the law by themselves: test/ink-side.test.js, whose stand-ins would hide a word that one of these does not hand on)
//
// Until the evening of Wed 30 Dec 2026, before any of it was live, a link opened in a page that stood on another side had the bare one again, for the eye of the link was taken for his; the way from the Surface with
// the scissors on over the Pattern's tab and back left 222222 on the side that shows a sixth of its ink; and the address said an eye that no hand had moved, so that the same link opened later in the chainmail stood turned round for good.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-side-page-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

const run = (js) => ({ act: 'run', js }), rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' }));
const LOOK = run('(window.eyes ??= []).push([o.stage.view.az * 57.29578, o.stage.view.el, o.stage.view.zoom]);'), SAY = run('return JSON.stringify([window.eyes.splice(0), String(o.state().address), o.state().surfacePrint]);');
/** What is done, and `n` pictures of it. */
const act = (what, n = 100) => [typeof what === 'string' ? run(what) : what, ...Array.from({ length: n }, () => LOOK), SAY];
async function walk(address, ...acts) {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the side of the ink', device: 'laptop', address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(90), LOOK, SAY, ...acts.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => { const [eyes, said, worn] = JSON.parse(JSON.parse(l.slice(8))); return { at: eyes.at(-1)[0], eyes, said, worn }; });
}
// (22 opens to the usual eye, and oo to one of its own since Sat 2 Jan 2027: printed-shapes.js, firstEye)
const HOME = -18.33, FIRST = 17.19, near = (a, b, by = 1.5) => Math.abs(((a - b + 540) % 360) - 180) < by, saysEye = ({ said }) => /&eye=/.test(said);
/** Where the ink of oo and of 222222 is seen from, degrees round (eyeTo). That of oo from as high as the usual eye stands, for there is more of it in sight than from its own first one. */
const OO = 120, DRAWN = -146.3, SIX = -149.7;

test('the page opens on the side that the ink is on, goes round to it as such a print is put on, when the one before has gone from over it, and back; and the address says no eye that no hand has moved', async () => {
  const [opens, chain, swirls, his, stays] = await walk('k=oo&print=clocks&tab=surface', act("o.setPrint('chain')"), act("o.setPrint('clocks')"), act('o.stage.zoomBy(1.3)', 40), act("o.setPrint('chain')"));
  assert.ok(near(opens.at, OO) && opens.worn === 'clocks' && !saysEye(opens), JSON.stringify(opens));
  assert.ok(near(chain.at, FIRST) && !saysEye(chain), `${chain.at} ${chain.said}`);
  assert.ok(near(swirls.at, OO) && !saysEye(swirls), `${swirls.at} ${swirls.said}`);
  // (and once a hand has brought it nearer it is his: it stays so, and the address has all of it)
  assert.ok(near(his.at, OO) && near(stays.at, OO) && /&eye=2\.09\d_0\.2_1\.3&?/.test(stays.said), stays.said);
  const [, first] = await walk('k=oo&print=chain&tab=surface', act("o.setPrint('clocks')")), sets = first.eyes.findIndex(([az]) => !near(az, FIRST, 0.5));
  assert.ok(near(first.at, OO) && sets >= 8 && sets < 45, `the chainmail goes over the Swirls first, and the figure sets out after ${sets} pictures`);
  const [draws] = await walk('k=oo&print=draw&tab=surface'), [bare] = await walk('k=oo&print=chain&tab=surface');
  // (a first drawing stands on the middle of the tile, which is the middle of the back)
  assert.ok(near(draws.at, DRAWN, 4) && near(bare.at, FIRST), `with a first drawing from ${draws.at}, and in the chainmail from ${bare.at}`);
});

test('a link that is opened in a page which stands on another side, the tabs, and the scissors beside the Pattern: a figure that no hand has turned is never left with its ink out of sight', async () => {
  const to = (hash) => ({ act: 'address', hash });
  const [, six, back, chain] = await walk('k=oo&print=clocks&tab=surface', act(to('#k=222222&print=clocks&tab=surface')), act(to('#k=oo&print=clocks&tab=surface')), act(to('#k=oo&print=chain&tab=surface')));
  assert.ok(near(six.at, SIX) && near(back.at, OO) && near(chain.at, FIRST), JSON.stringify([six.at, back.at, chain.at]));
  const [, cut, beside, front, whole] = await walk('k=222222&print=clocks&tab=surface', act('o.setDecompose(true)', 60), act("o.setMain('pattern')", 60), act("o.setMain('surface')", 60), act('o.setDecompose(false)', 80));
  for (const [what, { eyes }] of Object.entries({ cut, beside, front, whole })) assert.ok(eyes.every(([az]) => near(az, SIX)), `${what}: ${eyes.map(([az]) => az.toFixed(0)).join(' ')}`);
  // (22 has no shape that the scissors cut, and stands bare for as long as they are on: it turned round by itself at the press, and back)
  const [ball, ...under] = await walk('k=22&print=draw&tab=surface', act('o.setDecompose(true)', 60), act('o.setDecompose(false)', 60));
  assert.ok(!near(ball.at, HOME, 60) && under.every(({ eyes }) => eyes.every(([az]) => near(az, ball.at))), under.map(({ eyes }) => eyes.map(([az]) => az.toFixed(0)).join(' ')).join(' | '));
  // (another drawing of the surface is another thing in its place: it has the usual home, and nothing turns)
  const [, lawson, own] = await walk('k=oo&print=clocks&tab=surface', act("o.surfaceViews.set('lawson')", 120), act("o.surfaceViews.set('double')", 60));
  assert.ok(near(lawson.at, HOME) && near(own.at, OO) && [...lawson.eyes, ...own.eyes].every(([az]) => near(az, HOME) || near(az, FIRST) || near(az, OO)), `${lawson.at} ${own.at}`);
  // (the tab pressed on the way, another print put on there, and what the address says of it)
  const [, , away, there, again] = await walk('k=oo&print=chain&tab=surface', act("o.setPrint('clocks')", 40), act("o.setMain('pattern')", 20), act("o.setPrint('chain')", 40), act("o.setMain('surface')", 60));
  assert.ok(near(away.at, OO) && !saysEye(away) && !saysEye(there), `${away.at} ${there.said}`);
  assert.ok(near(again.at, FIRST) && again.eyes.every(([az]) => near(az, FIRST) || near(az, OO)), `${again.at}`);
});

// (Unfold opens in a print of its own, and a page that its link opens knows nothing of the one before. Until Sat 2 Jan 2027 the address said no eye there either, and the link opened the figure from its other side: another side than the one that lay open)
test('a link with Unfold up says the eye where the print of before has brought it, and opens there', async () => {
  const [, opened] = await walk('k=oo&print=clocks&tab=surface', act('o.unfold.open(0.1)')), [again] = await walk(opened.said.replace(/^#/, ''));
  assert.ok(near(opened.at, OO) && saysEye(opened) && near(again.at, OO) && again.said === opened.said, JSON.stringify([opened, again]));
  const [, first] = await walk('k=oo&print=quotient&tab=surface', act('o.unfold.open(0.1)')); assert.ok(near(first.at, FIRST) && !saysEye(first), `and nothing of its own first one: ${first.said}`);
});
