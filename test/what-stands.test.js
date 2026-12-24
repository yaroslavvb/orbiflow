// What stands on the pattern's stage while the programs of a print that has just been put on are being made: the whole page, in
// Node (tools/lib/page-twin/), by the ways from one print or surface to another. Until the frame of the first new picture
// nothing on the stage changes: not the words by which page.css shows its canvases, nor whether one is seen, nor its size, nor
// what is painted on it. A setting that wrote those words a little early, as an address was opened, showed a bare ground there;
// and the Jets' canvas, called up twice, lay over the Clocks with the picture of the surface before them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' }));
const address = (hash) => ({ act: 'address', hash }), menu = (print) => ({ act: 'run', js: `o.setPrint("${print}")` });

const FLUID = 'canvas(#stage2>2)', RIPPLES = 'canvas(#stage2>3)';   // (the two engines' canvases, by their place on the stage)
/**
 * What is done to the stage, in the words of the twin's log. (The two engines' own calls say nothing here: their programs are drawn with, and
 * the fields of the one that goes are emptied. That neither draws on its canvas meanwhile, fluid-first-draws.test.js tries.)
 */
const onStage = (line) => /^(data #stage2 (print|fluidMode|programme|pane) |style (canvas\(#stage2>\d\)|#c2|#p2) visibility = hidden|set (canvas\(#stage2>\d\)|#c2|#p2)\.|paint (canvas\(#stage2>4\)|#c2|#p2) )/.test(line);

/** From the opened page `at`, by way of `first` where there is one, through `change` after `n` frames: the frames that what stood before stands for, what is changed on the stage in them, and whether the frame that ends it has a picture. */
async function through(file, at, change, comes, first = null, n = 40) {
  const before = first ? [...rest(n), first, ...rest(30)] : rest(n);
  const walk = { id: 'what stands', device: 'laptop', address: at, theme: 'dark', steps: [...before, { act: 'mark', words: 'the change' }, change, ...rest(24)] };
  const { lines, fell } = await playApart({ file, walk });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.error)/.test(l)), [], `${at}: the page runs without an error`);
  const from = lines.indexOf('-- the change'), after = lines.slice(from);
  // (it ends in the frame in which the canvas that comes is told a whole picture; its programs' first draws are fewer calls)
  const isFrame = (l) => /^== frame/.test(l), frames = after.flatMap((l, i) => (isFrame(l) ? [i] : []));
  const drawn = after.findIndex((l) => l.startsWith(`data #stage2 programme = ${comes === FLUID ? 'jets' : 'waves'}`));
  assert.ok(from > 0 && drawn > 0, `${at}: the change, and the words of the print that comes`);
  const start = frames.filter((i) => i < drawn).at(-1) ?? 0, end = frames.find((i) => i > drawn);
  // (the Jets' canvas that was put away holds a picture still, of the surface that had it. The Ripples' is hidden by the stage's words too)
  const old = lines.slice(0, from), away = old.findLast((l) => l.startsWith(`style ${FLUID} visibility =`))?.endsWith('hidden') && old.some((l) => l.startsWith(`paint ${FLUID} `));
  const putBack = (l) => away && l.startsWith(`style ${FLUID} visibility =`) && !l.endsWith('hidden');
  return {
    stood: frames.filter((i) => i < start).length, away: !!away,
    changed: after.slice(0, start).filter((l) => onStage(l) || putBack(l)),
    pictured: after.slice(start, end).some((l) => l.startsWith(`paint ${comes} `)),
  };
}

test('by an address and by the menu, nothing on the stage changes until the Jets, or the Ripples, have their first picture', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'what-stands-'));
  try {
    const file = path.join(dir, 'index.html'), env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;                            // (the runner would take the build for a test)
    const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
    const WAYS = [
      ['#k=2345&print=weave', address('k=2222&print=jets'), FLUID, 'the Weave, and an address with the Jets on another surface'],
      ['#k=632&print=waves', address('k=632&print=jets'), FLUID, 'the Ripples, and an address with the Jets'],
      // (as soon as that: a flat surface that has stood for a moment has begun all of it, fluid-first-draws.test.js)
      ['#k=632&print=jets', address('k=3333&print=jets'), FLUID, 'the Jets on a flat surface just opened, and an address with one of negative curvature', null, 3],
      ['#k=3333&print=chain', menu('jets'), FLUID, 'the Chains, and the Jets from the menu'],
      ['#k=3333&print=jets', menu('waves'), RIPPLES, 'the Jets, and the Ripples from the menu'],
      ['#k=3333&print=jets', address('k=532&print=jets'), FLUID, 'the Jets, then the Clocks on a ball, and an address with the Jets there', address('k=532&print=clocks')],
    ];
    const told = await Promise.all(WAYS.map(([at, change, comes, , first, n]) => through(file, at, change, comes, first, n)));
    WAYS.forEach(([, , , name, first], i) => {
      const { stood, away, changed, pictured } = told[i];
      if (first) assert.ok(away, `${name}: the Jets' canvas was put away with a picture on it, or nothing is tried here`);
      assert.deepEqual(changed, [], `${name}: what is done to the stage before the first picture`);
      assert.ok(stood >= 1, `${name}: what stood before stands for a frame at least, or nothing is tried here`);
      assert.ok(pictured, `${name}: the first picture comes in the frame that ends it`);
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
