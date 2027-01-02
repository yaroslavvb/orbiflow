// film-word.test.js — the page's own word on how sharp the Jets are where time is turned round ("Time + Color" with a time reversal) and a zoom's window lies over their film: it goes by the edges that the window draws, and not by the cells of the film (src/fluid-shaders-common.js, edgeTexel; test/film-on-charts.test.js holds that beside
// the shader). His words, Mon 7 Dec 2026: "The measurement of blurriness may need to be updated". Until Thu 31 Dec 2026 his ∗442 on the inverted plane was called soft at 1.75 times, 2.7 px of the screen to a texel, where half of its edges are 1.9 px wide; and on his phone, at places that are crisp, soft and blurry.
//
// The whole built page is played in Node (tools/lib/page-twin/), at the addresses that the telemetry had, in his window and on the card that his laptop names. Each word was held against a still of that view.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { pick } from '../tools/lib/devices.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-word-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}

/** The twin's own top line takes so many px of a window; in a browser it lies over the picture. */
const LINE = 56, MAX = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)';
/** What the page says of itself on a device, in a window of `size` where that is given, once the film of the view has long been whole: { grade, ppt, film, isWindowed, filter }, the last how strong the filter is that sharpens a stopped picture. `stops`: the print has stopped by then. */
async function wordAt(device, address, size = null, stops = false) {
  const own = pick(device)[0].viewport, sized = size ? [{ act: 'size', dw: size[0] - own.width, dh: size[1] + LINE - own.height }] : [], rest = Array.from({ length: 700 }, () => ({ act: 'rest' }));
  const js = 'const f = o.fidelity.get(), t = o.jetsTurn(), l = o.fluid(); return JSON.stringify({ grade: f.grade, ppt: f.ppt, film: t.ready && t.shown === 1, isWindowed: !!(l.zoomActive || l.sphereZoomActive), filter: l.shockStrength });', stop = stops ? [{ act: 'run', js: 'o.setPrintPaused(true); return 1;' }, ...rest.slice(0, 40)] : [];
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a word', device, address: `#${address}`, theme: 'dark', brief: true, person: true, named: device === 'laptop' ? MAX : '', steps: [...sized, ...rest, ...stop, { act: 'run', js }] } }, { minutes: 4 });
  assert.equal(fell, undefined, fell); assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return JSON.parse(JSON.parse(lines.find((l) => l.startsWith('  gives "{')).slice(8)));
}

const INVERTED = 'k=*442&chart=inverted&print=jets&tc=c2.1.0.0_t2.r0.0.0&v=-2_0_0', HIS = [1717, 908];
/** [the view, the device, its address, its window, the word, the most (or, for a blurry one, the least) px of the screen to a texel]: his, of 25 to 30 December, and those that are to keep their word. */
const VIEWS = [
  ['∗442 on the inverted plane at 1.75 times', 'laptop', `${INVERTED}&ball=0.999999_0.0000028_-0.0013702_0.0001575&z=1.751&pan=-0.2133567_-0.0049849&at=k2`, HIS, 'sharp', 1.1],
  ['the same on his phone, at three places', 'pixel-10', `${INVERTED}&z=1.751&pan=-0.2133567_-0.0049849&ball=0.9999989_0.0000072_-0.0010027_0.0010856`, null, 'sharp', 1.3],
  ['the second', 'pixel-10', `${INVERTED}&z=1.751&pan=-0.2133567_-0.0049849&ball=-0.9999943_0.0000055_-0.0028656_0.0017916`, null, 'sharp', 1.3],
  ['the third', 'pixel-10', `${INVERTED}&z=1.751&pan=-0.2133567_-0.0049849&ball=0.9999993_-0.0000085_-0.0010833_0.0004994`, null, 'sharp', 1.3],
  ['432 in Peirce\'s chart at 4.6 times', 'laptop', 'k=432&chart=peirce&print=jets&tc=t2.r0.0&v=-0.1675271_0.1375316_-0.0236082_0.9759418_-0.0354141_-0.1591706&z=4.625', [1230, 908], 'sharp', 1.1],
  ['∗2222 in sixths of a period on Riemann\'s sphere', 'laptop', 'k=*2222&e=1.41421&chart=riemann&print=jets&tc=g0.1_c2_t6.0.r1.r0.0&v=1.8449783_2.3802288_0&ball=-0.9721671_-0.2269666_-0.0406158_0.041565&z=1.887&pan=0.2678943_0.0136722&dec=0', [1557, 852], 'sharp', 1.2],
  ['∗∞∞ in sixths on its ring', 'laptop', 'k=*ii&chart=ring&print=jets&tc=g0.1_c2.1.1_t6.r1.r0', HIS, 'sharp', 0.8],
  // (its outer parts have edges of 5 to 11 px)
  ['∗442 on the inverted plane, pulled out', 'laptop', `${INVERTED}&ball=0.9999926_0.0000055_0.0022113_0.0031467&z=0.35&pan=0.7697765_0.3109473&at=k2`, HIS, 'blurry', 2.6],
];

test('a film under a zoom\'s window is called sharp where its edges are drawn sharp, in his views on the laptop and on the phone; and the outer parts of a picture that lie beside the window are told as they are', async () => {
  // (before, in this order: 2.72, 2.22, 7.03, 1.83, 1.88, 4.42, 2.23 and 15.90 px to a texel, of which none was called sharp)
  const left = VIEWS.map((v, i) => [v, i]), said = [];
  await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) { const [[, device, address, size], i] = left.shift(); said[i] = await wordAt(device, address, size); } }));
  for (const [i, [name, , , , word, px]] of VIEWS.entries()) {
    const { grade, ppt, film, isWindowed } = said[i], at = `${name}: ${grade}, ${ppt.toFixed(2)} px to a texel`;
    assert.ok(film && isWindowed, `${at}: a film, under a window`);
    assert.equal(grade, word, at); assert.ok(word === 'sharp' ? ppt < px : ppt > px, at);
  }
});

test('where no window lies over a film, and where a window has the fluid\'s own ink, the word is what it was: his iPad\'s inverted plane at home and the same surface with time not turned round are not called sharp', async () => {
  const [home, forth] = await Promise.all([wordAt('ipad-chrome', 'k=*442&chart=inverted&print=jets&tc=c2.1.0.0_t2.r0.0.0'), wordAt('laptop', 'k=*442&chart=inverted&print=jets&tc=c2.1.0.0', HIS)]);
  assert.deepEqual([home.film, home.isWindowed, forth.film, forth.isWindowed], [true, false, false, true]);
  // (the numbers of the build before, to four digits)
  for (const [{ grade, ppt }, was] of [[home, 2.3094], [forth, 2.2325]]) { assert.equal(grade, 'soft'); assert.ok(Math.abs(ppt - was) < 1e-3, `${ppt} px to a texel, and ${was} before`); }
});

test('a ball that is stopped under a zoom keeps the filter that sharpens its picture, whatever the page says of it: that goes by the cells of its film, as it did', async () => {
  // (226 on his iPad, whose edges the window draws some five times shorter than those cells are. With the page's word, sharp since Thu 31 Dec 2026, the filter would have gone out and the stopped picture been another)
  const { grade, film, isWindowed, filter } = await wordAt('ipad-chrome', 'k=226&print=jets&tc=t2.r0.0&z=6', null, true);
  assert.deepEqual([grade, film, isWindowed, filter], ['sharp', true, true, 1]);
});
