// A print that runs has a picture in every sixtieth of a second on a closed shape that stands there, on a screen of 60 Hz and on one of 120: the whole page in plain Node (tools/lib/page-twin/), at rest, and again after a hand has turned the shape.
//
// The Swirls and the page's loop are two that ask the browser for frames, each for itself, and which of them comes first in a frame is settled by who asked first. A closed shape works the Swirls out for itself from the time that it is told. Where
// the loop's turn came first it had told it already, the Swirls' own turn had nothing new to tell, and nobody asked for the next picture: until Thu 31 Dec 2026 such a shape had 30 pictures a second on his Pixel 10 and on every screen of 120 Hz,
// for as long as it stood there, and 60 on a screen of 60 Hz with a mouse. (SHAPE_PAGE: another page, to see this fail)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebGL2RenderingContext } from '../tools/lib/page-twin/card.mjs';
import { ACTS, emptyHand } from '../tools/lib/page-twin/hand.mjs';
import { log } from '../tools/lib/page-twin/log.mjs';
import { placeOf, withoutName } from '../tools/lib/page-twin/play.mjs';
import { closePage, frame, openPage } from '../tools/lib/page-twin/window.mjs';
import { world } from '../tools/lib/page-twin/world.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), STEP = 1000 / 60;
let dir = '';
after(() => { closePage(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
function builtPage() {
  if (process.env.SHAPE_PAGE) return fs.readFileSync(process.env.SHAPE_PAGE, 'utf8');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-keeps-pace-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
}
/** Has the Surface's own canvas been drawn on since this was last asked? */
let drawn = false;
for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
  const own = WebGL2RenderingContext.prototype[name];
  WebGL2RenderingContext.prototype[name] = function (...args) { if (!this.target_ && this.canvas?.id === 'c3') drawn = true; return own.apply(this, args); };
}
/** A sixtieth of a second: one beat of the screen, or two. true: the shape had a picture in it. */
async function step(act = null) {
  const { beats } = world.screen;
  drawn = false;
  for (let i = 0; i < beats; i++) await frame(i || !act ? null : () => ACTS[act.act](act), STEP / beats);
  log.lines.length = log.looked.length = 0;
  return drawn;
}
async function some(n) { let had = ''; for (let i = 0; i < n; i++) had += (await step()) ? '#' : '.'; return had; }

test('a closed shape in the Swirls has a picture in every sixtieth of a second on every screen, from its first one on, at rest and after a hand', async () => {
  const html = withoutName(builtPage()), wrong = [];
  // (one of each kind that works them out for itself: a ball, a shape with a cusp, and a flat pillow)
  for (const word of ['*532', '23i', '2222']) {
    for (const [device, hz] of [['laptop', 60], ['laptop', 120], ['pixel-10', 60], ['ipad-chrome', 120]]) {
      if (hz === 60 && device === 'laptop' && word !== '23i') continue;
      const place = placeOf({ device, address: `#k=${word}&print=clocks&tab=surface`, theme: 'dark' }), type = place.touches ? 'touch' : 'mouse';
      log.lines.length = log.looked.length = 0;
      await openPage(html, { ...place, screen: { ...place.screen, beats: hz / 60 } }); emptyHand();
      const opens = (await some(200)).replace(/^\.+/, ''), rest = await some(24), eye = () => JSON.stringify(world.window.orbiflow.stage.camera?.() ?? null), was = eye();
      await step({ act: 'down', x: 0.45, y: 0.5, type });
      for (let i = 1; i <= 12; i++) await step({ act: 'move', x: 0.45 + 0.012 * i, y: 0.5 + 0.004 * i, type });
      for (let i = 0; i < 8; i++) await step();               // (it stands before it lets go: nothing is thrown)
      await step({ act: 'up', x: 0.45 + 0.144, y: 0.548, type });
      assert.notEqual(eye(), was, `${word} on ${device}: the hand has turned the shape`);
      await some(90);
      const later = await some(24);
      for (const [when, had] of [['from its first picture on', opens], ['at rest', rest], ['after a hand', later]]) if (had.includes('.')) wrong.push(`${word}, ${device} at ${hz} Hz, ${when}: ${had}`);
      closePage();
    }
  }
  assert.deepEqual(wrong, [], 'steps of a sixtieth in which the shape had no picture');
  // (and one that stands asks for none: a print that has been stopped, and one that never goes. On the strips the page took the place from which the shape's picture is painted for a strip that lies aslant, and drew the Surface of 22∞ in the
  // Pebbles 30 times a second for as long as it was up: found and mended on Thu 31 Dec 2026, before it was live)
  const drawnAt = [];
  for (const address of ['k=23i&print=clocks&paused=1', 'k=22i&print=pebbles', 'k=*22i&print=chain&dec=0&unf=0.5']) {
    const { screen, ...place } = placeOf({ device: 'pixel-10', address: `#${address}&tab=surface`, theme: 'dark' });
    await openPage(html, { ...place, screen: { ...screen, beats: 2 } }); emptyHand();
    await some(250);
    const had = await some(24);
    if (had.includes('#')) drawnAt.push(`${address}: ${had}`);
    closePage();
  }
  assert.deepEqual(drawnAt, [], 'shapes that are drawn though nothing goes on there');
});

test('so has one in Draw while something of the drawing moves, and under a drawing that stands it is not painted at all', async () => {
  const html = withoutName(builtPage()), page = () => world.window.orbiflow;
  for (const [device, hz] of [['laptop', 60], ['pixel-10', 60], ['ipad-chrome', 120]]) {
    const { screen, ...place } = placeOf({ device, address: '#k=3333&print=draw', theme: 'dark' }), type = place.touches ? 'touch' : 'mouse', tell = `Draw, ${device} at ${hz} Hz`;
    await openPage(html, { ...place, screen: { ...screen, beats: hz / 60 } }); emptyHand();
    await some(60);
    page().setMain('surface');
    await some(160);
    assert.doesNotMatch(await some(24), /\./, `${tell}: what it opens with has things that move`);
    // (stopped, or asleep, it wears the sharp pictures of that moment. As it goes on again they go, or the shape would stand while its drawing moves)
    const { motion, idleSleep } = page(), sharp = () => motion.coat().on;
    for (const [what, stop, go] of [['stopped', () => page().setPrintPaused(true), () => page().setPrintPaused(false)], ['asleep', idleSleep.pause, idleSleep.wake]]) {
      assert.equal(sharp(), false, `${tell}: as it moves it is read off one picture`);
      stop(); await some(100);
      assert.equal(sharp(), true, `${tell}, ${what}: it stands sharp`);
      go(); await some(6);
      assert.equal(sharp(), false, `${tell}, ${what} and gone on: it is read off the picture of now again`);
      assert.doesNotMatch(await some(24), /\./, `${tell}, ${what} and gone on`);
    }
    // (all of it away, and a stroke in its place, with no beads that run along it)
    page().setMain('pattern'); page().drawDo('clear'); page().drawDo('tool', 'pen');
    await some(30);
    await step({ act: 'down', x: 0.45, y: 0.5, type });
    for (let i = 1; i <= 12; i++) await step({ act: 'move', x: 0.45 + 0.012 * i, y: 0.5 + 0.004 * i, type });
    await step({ act: 'up', x: 0.594, y: 0.548, type });
    assert.equal(page().drawDo('items').map((it) => `${it.type} ${it.beads}`).join(), 'stroke 0', tell);
    page().setMain('surface');
    await some(200);
    assert.doesNotMatch(await some(40), /#/, `${tell}: nothing moves in it`);
    // (what is undone goes from the shape at once, as it goes from the Pattern, and not when the sharp pictures are painted the next time)
    const had = [];
    page().drawDo('undo');
    for (let i = 0; i < 90; i++) { await step(); had.push(sharp()); }
    assert.deepEqual([had[2], had.at(-1)], [false, true], `${tell}: a stroke is undone, and then the shape is sharp again`);
    // (and beside the scissors, where the small Pattern can be drawn on, the shape has a stroke as it grows, and not when it is done)
    if (device !== 'pixel-10') {
      page().setDecompose(true); await some(150);
      assert.equal(sharp(), true, `${tell}: the shape beside the scissors stands sharp`);
      const grows = [];
      await step({ act: 'pointerdown', on: '#c2', type });
      for (let i = 1; i <= 10; i++) { await step({ act: 'pointerslip', dx: 3 * i, dy: i, type }); grows.push(sharp()); }
      await step({ act: 'pointerup', dx: 30, dy: 10, type });
      assert.deepEqual(grows.slice(2), Array(8).fill(false), `${tell}: a stroke as it is drawn`);
    }
    closePage();
  }
});
