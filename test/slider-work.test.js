// How much the page works out anew for a picture under a slider: the lines of its script that are run, by the engine's own count of how often each block was (tools/lib/frame-count.mjs, linesRun), which is the same on every machine, however
// busy it is. The whole page in plain Node (tools/lib/page-twin/), as his phone has it with the Surface in front: the Length and then the Twist of a cut pulled from end to end.
//
// On Wed 23 Dec 2026, 17:18, the Twist of 2222 went by there at 19 to 25 pictures a second. Until Wed 30 Dec such a picture ran 1,213 thousand lines there and 2,150 on 5555; a mend of one of its functions is held to the last bit in slider-step.test.js, and here is
// what all of them came to. A change that makes a picture of these views dearer by a tenth fails: look which function it is (the message names the ten that are run most), and whether that is asked for more than once.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Session } from 'node:inspector/promises';
import { fileURLToPath } from 'node:url';
import { linesRun, mapOf } from '../tools/lib/frame-count.mjs';
import { ACTS, emptyHand } from '../tools/lib/page-twin/hand.mjs';
import { SCRIPT, log } from '../tools/lib/page-twin/log.mjs';
import { placeOf, withoutName } from '../tools/lib/page-twin/play.mjs';
import { closePage, frame, openPage } from '../tools/lib/page-twin/window.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PICTURES = 12;
/** The views, by what their cut's two sliders ask at the most, in thousands of lines a picture: [the Length, the Twist]. (Until Wed 30 Dec 2026: 2,075 and 2,150; 795 and 1,213. As this was written: 1,584 and 1,560; 411 and 552) */
const VIEWS = {
  'k=5555&p=01a.a23&c=3.23384_0.244_1&print=pebbles&marks=0&tab=surface': [1740, 1720],
  'k=2222&e=01.32_2_0_1&print=pebbles&marks=0&tab=surface': [430, 570],
};
let dir = '';
after(() => { closePage(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
/** The page of this tree, with the names of its functions. (SLIDER_PAGE: another page, to see this fail) */
function builtPage() {
  if (process.env.SLIDER_PAGE) return fs.readFileSync(process.env.SLIDER_PAGE, 'utf8');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slider-work-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
}

test('a picture under a slider of the shape runs no more of the page than it needs', async () => {
  const html = withoutName(builtPage()), map = mapOf(html), engine = new Session();
  const next = async (step) => { await frame(step ? () => ACTS[step.act](step) : null); log.lines.length = log.looked.length = 0; };
  const pulled = (id, share, last = false) => next({ act: 'range', on: `#${id}`, f: share, last });
  engine.connect(); await engine.post('Profiler.enable'); await engine.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const run = async (begins) => linesRun((await engine.post('Profiler.takePreciseCoverage')).result, map, SCRIPT, begins);
  for (const [address, most] of Object.entries(VIEWS)) {
    log.lines.length = log.looked.length = 0;
    await openPage(html, placeOf({ device: 'pixel-10', address: `#${address}`, theme: 'dark' })); emptyHand();
    for (let i = 0; i < 50; i++) await next();
    const begins = new Map(); await run(begins);
    for (const [k, id] of ['len1', 'tw1'].entries()) {
      await pulled(id, 0.05); await run(begins);
      for (let i = 1; i <= PICTURES; i++) await pulled(id, 0.05 + 0.45 * (1 - Math.cos((Math.PI * i) / PICTURES)));
      const { lines, by } = await run(begins), thousands = lines / PICTURES / 1000;
      const names = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, n]) => `${name.replace('src/', '')} ${Math.round(n / PICTURES / 1000)}`).join(', ');
      console.log(`${address.slice(0, 6)} ${id}: ${thousands.toFixed(0)} thousand lines a picture (${names})`);
      assert.ok(thousands > 50, `${id} of ${address} moves the shape`);
      assert.ok(thousands < most[k], `${address}, ${id}: ${thousands.toFixed(0)} thousand lines a picture, ${most[k]} at the most. The most run: ${names}`);
      await pulled(id, 0.5, true); for (let i = 0; i < 20; i++) await next();
    }
    closePage();
  }
  engine.disconnect();
});
