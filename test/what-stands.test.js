// What stands on the pattern's stage while the programs of a print that has just been put on are being made: the whole page, in
// Node (tools/lib/page-twin/), by the ways from one print or surface to another. Until the frame of the first new picture
// nothing on the stage changes: not the words by which page.css shows its canvases, nor whether one is seen, nor its size, nor
// what is painted on it. A setting that wrote those words a little early, as an address was opened, showed a bare ground there;
// and the Jets' canvas, called up twice, lay over the Clocks with the picture of the surface before them.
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'what-stands-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' }));
const address = (hash) => ({ act: 'address', hash }), menu = (print) => ({ act: 'run', js: `o.setPrint("${print}")` });

const FLUID = 'canvas(#stage2>2)', RIPPLES = 'canvas(#stage2>3)', PATTERN = 'canvas(#stage2>4)';   // (the two engines' canvases, and that of the pattern's painter, by their place on the stage)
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
  // (and one that never had a picture may be given its size: nobody sees that)
  const isBare = !old.some((l) => l.startsWith(`paint ${comes} `));
  // (nor what the pattern's painter is told on a canvas that is hidden: beside a print that runs by itself its programs are made ahead of a press, page-copies.js)
  const isOut = !lines.slice(0, from + start).some((l) => l.startsWith(`style ${PATTERN} visibility =`) && !l.endsWith('hidden'));
  const unseen = (l) => (isBare && l.startsWith(`set ${comes}.`)) || (isOut && l.startsWith(`paint ${PATTERN} `));
  return {
    stood: frames.filter((i) => i < start).length, away: !!away,
    changed: after.slice(0, start).filter((l) => (onStage(l) && !unseen(l)) || putBack(l)),
    pictured: after.slice(start, end).some((l) => l.startsWith(`paint ${comes} `)),
  };
}

test('by an address and by the menu, nothing on the stage changes until the Jets, or the Ripples, have their first picture', async () => {
  const file = builtPage();
  const WAYS = [
    // (once all is linked that a press may bring: a program that is made paints nothing, and is a line of that canvas all the same)
    ['#k=2345&print=weave', address('k=2222&print=jets'), FLUID, 'the Weave, and an address with the Jets on another surface', null, 60],
    ['#k=632&print=waves', address('k=632&print=jets'), FLUID, 'the Ripples, and an address with the Jets'],
    // (as soon as that: a flat surface that has stood for a moment has begun all of it, fluid-first-draws.test.js)
    ['#k=632&print=jets', address('k=3333&print=jets'), FLUID, 'the Jets on a flat surface just opened, and an address with one of negative curvature', null, 3],
    ['#k=3333&print=chain', menu('jets'), FLUID, 'the Chains, and the Jets from the menu', null, 60],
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
});

// On the Surface it is the figure that stands. That of a surface just typed is up as soon as it is made, in the print's ground, and has its picture when the programs are there: until 24 Dec 2026
// it wore the picture of the surface before meanwhile, by a map of its own. Where only the print changes, the figure goes on in the print before.
test('on the Surface a typed figure is up in the ground of the Jets, or the Ripples, before their first picture, and after a change of print it comes with it', async () => {
  const file = builtPage(), typed = (sig) => `const f = document.getElementById('custom-in'); f.value = '${sig}'; f.dispatchEvent(new Event('input', { bubbles: true }))`;
  const look = 'console.log("seen", o.state().settling ? "the figure before," : "the figure,", o.fluid().awaited ? "no picture" : "a picture", o.state().surfacePrint);';
  const GROUND = /^set canvas~\d+\.width = 8$/;
  const WAYS = [
    ['#k=*642&print=jets&tab=surface', [typed('333')], 'jets', 'a flat surface is typed'],
    ['#k=333&print=waves&tab=surface', [typed('532')], 'waves', 'a ball, under the Ripples'],
    ['#k=*642&print=jets&tab=surface', [typed('333'), typed('532')], 'jets', 'one and the next'],
    ['#k=*642&print=jets&tab=surface', [typed('33'), typed('333')], 'jets', 'letter by letter'],
    ['#k=*642&print=quotient&tab=surface', [menu('jets').js], 'jets', 'the Jets after a rule', 'the print alone'],
    ['#k=oo&print=pants&tab=surface', [menu('waves').js], 'waves', 'the Ripples after another', 'the print alone'],
  ];
  await Promise.all(WAYS.map(async ([at, acts, print, name, printAlone]) => {
    const steps = [...rest(8), ...[...acts, ...Array(24).fill('')].map((js) => ({ act: 'run', js: `${js}; ${look}` }))];
    const { lines, fell } = await playApart({ file, walk: { id: 'what stands', device: 'laptop', address: at, theme: 'dark', steps } });
    assert.equal(fell, undefined);
    assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.error)/.test(l)), [], `${name}: the page runs without an error`);
    const isSeen = (l) => /^console\.log seen/.test(l), seen = lines.filter(isSeen).map((l) => l.replace('console.log seen ', '')), up = `the figure, no picture ${print}`;
    if (printAlone) {
      assert.ok(seen.includes(`the figure before, no picture ${print}`), `${name}: the figure before stands meanwhile, or nothing is tried here: ${seen}`);
      assert.ok(!seen.includes(up), `${name}: a figure stands without its picture: ${seen}`);
    } else {
      const first = lines.findIndex((l) => isSeen(l) && l.endsWith(up)), before = lines.findIndex(isSeen);
      // (on a machine with much else to do the programs may be there before the figure: test/figure-steps.test.js has the rule by itself)
      if (first > 0) assert.ok(lines.slice(before, first).some((l) => GROUND.test(l)), `${name}: in its ground, a tile of 8 by 8`);
    }
    assert.equal(seen.at(-1), `the figure, a picture ${print}`, name);
  }));
  // (an address puts its figure up at once: on the ground, a tile of 8 by 8, and not bare)
  const { lines } = await playApart({ file, walk: { id: 'what stands', device: 'laptop', address: '#k=*442&print=commas', theme: 'dark', steps: [...rest(8), address('k=333&print=jets&tab=surface'), ...rest(12)] } });
  const from = lines.findIndex((l) => l.startsWith('> {"act":"address"')), to = lines.findIndex((l, i) => i > from && l === 'data #stage2 programme = jets');
  assert.ok(from > 0 && to > from && lines.slice(from, to).some((l) => /^set canvas~\d+\.width = 8$/.test(l)), 'by an address');
});

// Until Fri 25 Dec 2026 only the chart that was up had its programs made ahead, and the globe has none: with the marks off (with them on, each is made for the marks) the first picture of a flat chart was
// the canvas's painter's, its bands two and three times as wide, and the right one came a tenth of a second later. The programs are of two makings: the three discs' and Peirce's, and the two sheets'.
test('the first picture of a ball\'s flat chart is the painter\'s that draws it from then on, with the marks off too', async () => {
  const file = builtPage(), chart = (name) => ({ act: 'run', js: `o.setChart("${name}")` }), by = { act: 'run', js: 'return o.disc.renderPath()' };
  for (const [at, charts] of [['#k=33&print=chain&marks=0', ['stereo', 'mercator']], ['#k=*432&print=weave&marks=0', ['lee', 'projdisc']]]) {
    const { lines, fell } = await playApart({ file, walk: { id: 'what stands', device: 'laptop', address: at, theme: 'dark', steps: [...rest(100), ...charts.flatMap((name) => [chart(name), ...Array(8).fill(by)])] } });
    assert.equal(fell, undefined);
    assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.error)/.test(l)), [], `${at}: the page runs without an error`);
    assert.deepEqual(lines.filter((l) => l.startsWith('  gives ')), Array(16).fill('  gives "sphere-gl"'), `${at}: ${charts}`);
  }
});
