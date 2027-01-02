// A print that runs has a picture in every sixtieth of a second on a closed shape that stands there, on a screen of 60 Hz and on one of 120: the whole page in plain Node (tools/lib/page-twin/), at rest, and again after a hand has turned the shape.
//
// The Swirls and the page's loop are two that ask the browser for frames, each for itself, and which of them comes first in a frame is settled by who asked first. A closed shape works the Swirls out for itself from the time that it is told. Where
// the loop's turn came first it had told it already, the Swirls' own turn had nothing new to tell, and nobody asked for the next picture: until Thu 31 Dec 2026 such a shape had 30 pictures a second on his Pixel 10 and on every screen of 120 Hz,
// for as long as it stood there, and 60 on a screen of 60 Hz with a mouse. (SHAPE_PAGE: another page, to see this fail)
//
// And the page's own meter says so of itself: no count of skips had told of those pictures, for nobody had asked for them (vsync.js, owes). The class: every print that goes on by itself (runsOn), on the Pattern and on the Surface, at rest, under Play and
// after a hand, on the laptop, the iPad and the phone. Each has a picture in every sixtieth, and the meter none that was missed, not where the browser gives no frame for a while either; and with that fault put back into the page it counts what is left
// out, to the picture.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRINTS, runsOn } from '../src/print-kinds.js';
import { CanvasRenderingContext2D } from '../tools/lib/page-twin/canvas2d.mjs';
import { WebGL2RenderingContext } from '../tools/lib/page-twin/card.mjs';
import { ACTS, emptyHand } from '../tools/lib/page-twin/hand.mjs';
import { log } from '../tools/lib/page-twin/log.mjs';
import { tellTimes } from '../tools/lib/page-twin/observers.mjs';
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
/** Has the Surface's own canvas been drawn on since this was last asked, and one of the Pattern's (every other that has a name or a class but the meter's own)? */
let drawn = false, patternDrawn = false;
const drewOn = (canvas) => { if (canvas?.id === 'c3') drawn = true; else if ((canvas?.id || canvas?.className) && canvas.id !== 'fps-c') patternDrawn = true; };
for (const [{ prototype }, names] of [[WebGL2RenderingContext, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'blitFramebuffer']], [CanvasRenderingContext2D, ['drawImage', 'fill', 'stroke', 'fillRect']]]) {
  for (const name of names) {
    const own = prototype[name];
    if (own) prototype[name] = function (...args) { if (!this.target_) drewOn(this.canvas); return own.apply(this, args); };
  }
}
/** A sixtieth of a second: one beat of the screen, or two; the first of them `stop` sixtieths late, where the browser gives no frame for so long. true: the shape had a picture in it. */
async function step(act = null, stop = 0) {
  const { beats } = world.screen;
  drawn = patternDrawn = false;
  for (let i = 0; i < beats; i++) await frame(i || !act ? null : () => ACTS[act.act](act), STEP / beats + (i ? 0 : stop * STEP));
  log.lines.length = log.looked.length = 0;
  return drawn;
}
const missed = () => world.window.orbiflow.sync.get().missedPictures;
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
      if (missed() !== 0) wrong.push(`${word}, ${device} at ${hz} Hz: the page itself says that ${missed()} were missed`);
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

test('every print that goes on by itself has one in each pane, and the page says of itself that none was missed', async () => {
  const html = withoutName(builtPage()), kinds = PRINTS.filter(runsOn), SCREENS = [['laptop', 120], ['ipad-chrome', 120], ['pixel-10', 120]], wrong = [];
  assert.ok(kinds.length >= 6, kinds.join());
  let turn = 0;
  // (the Swirls and the Jets on every screen, the others by turns; and each once under Play)
  for (const kind of kinds) for (const pane of ['pattern', 'surface']) for (const plays of [false, true]) {
    const all = !plays && /^(?:clocks|jets)$/.test(kind);
    for (const [device, hz] of all ? SCREENS : [SCREENS[turn++ % 3]]) {
      const place = placeOf({ device, address: `#k=3333&print=${kind}${pane === 'surface' ? '&tab=surface' : ''}${plays ? '&play=1' : ''}`, theme: 'dark' }), type = place.touches ? 'touch' : 'mouse';
      log.lines.length = log.looked.length = 0;
      await openPage(html, { ...place, screen: { ...place.screen, beats: hz / 60 } }); emptyHand();
      const steps = async (n, act = () => null) => { let had = ''; for (let i = 0; i < n; i++) { await step(act(i)); had += (pane === 'surface' ? drawn : patternDrawn) ? '#' : '.'; } return had; };
      const says = [['as it opens', (await steps(60)).slice(12)], ['at rest', await steps(24)]];
      says.push(['under a hand', await steps(12, (i) => (i ? { act: 'move', x: 0.45 + 0.012 * i, y: 0.5 + 0.004 * i, type } : { act: 'down', x: 0.45, y: 0.5, type }))], ['a hand that holds it', await steps(8)]);
      says.push(['after it', await steps(40, (i) => (i ? null : { act: 'up', x: 0.582, y: 0.544, type }))]);
      for (const [when, had] of says) if (had.includes('.')) wrong.push(`${kind}, ${pane}${plays ? ' under Play' : ''}, ${device} at ${hz} Hz, ${when}: ${had}`);
      if (missed() !== 0) wrong.push(`${kind}, ${pane}${plays ? ' under Play' : ''}, ${device} at ${hz} Hz: the page says that ${missed()} were missed`);
      // (a flick, a finger that catches it as it glides, and another, while the browser stops for a while in every third step: what it held had been asked for. In a real Chrome on a busy machine some of these stood here at first)
      const was = missed(), stops = async (n, act) => { for (let i = 0; i < n; i++) await step(act(i), i % 3 === 1 ? 2 + (7 * i) % 10 : 0); };
      for (let k = 0; k < 3; k++) {
        await stops(8, (i) => (i ? { act: 'move', x: 0.45 + 0.03 * i, y: 0.5 + 0.01 * i, type } : { act: 'down', x: 0.45, y: 0.5, type }));
        await stops(11 + k, (i) => (i ? null : { act: 'up', x: 0.69, y: 0.58, type }));
      }
      if (missed() !== was) wrong.push(`${kind}, ${pane}${plays ? ' under Play' : ''}, ${device} at ${hz} Hz: the browser stopped, and the page says that ${missed() - was} were missed`);
      // (and each loss of those stops says what its own picture took, whichever loop drew it: the Swirls and Draw at rest have their own. Until Fri 1 Jan 2027 theirs were laid to the script by any slow picture near them: late-picture.js)
      const { events } = world.window.orbiflow.sync.get(), untimed = events.filter((e) => !(e.ownMs >= 0));
      if (!events.length || untimed.length) wrong.push(`${kind}, ${pane}${plays ? ' under Play' : ''}, ${device} at ${hz} Hz: ${untimed.length} of ${events.length} losses do not say what their picture took`);
      closePage();
    }
  }
  assert.deepEqual(wrong, []);
});

test('with the fault of before put back the page counts what is left out, and still no skip', async () => {
  const html = withoutName(builtPage()), asks = /onGoingOn: \(\) => \{[^}]*\}/;
  assert.match(html, asks, 'who asks for the next picture of the Surface (page-copies.js)');
  for (const [device, hz] of [['laptop', 120], ['ipad-chrome', 120], ['pixel-10', 60]]) {
    const { screen, ...place } = placeOf({ device, address: '#k=3333&print=clocks&tab=surface', theme: 'dark' });
    log.lines.length = log.looked.length = 0;
    await openPage(html.replace(asks, 'onGoingOn: () => {}'), { ...place, screen: { ...screen, beats: hz / 60 } }); emptyHand();
    await some(120);
    const was = missed(), { skips } = world.window.orbiflow.sync.get(), had = await some(60);
    assert.deepEqual([had.replaceAll('#', '').length, missed() - was, world.window.orbiflow.sync.get().skips - skips], [30, 30, 0], `${device} at ${hz} Hz, a second of it: ${had}`);
    closePage();
  }
});

test('and a press of the Surface\'s tab says in the visit\'s next episode how long it held the page, and how long it was until the Surface had a picture', async () => {
  const html = withoutName(builtPage());
  for (const [device, gives] of [['laptop', true], ['pixel-10', false]]) {
    log.lines.length = log.looked.length = 0;
    await openPage(html, placeOf({ device, address: '#k=3333&print=jets', theme: 'dark', person: true, live: true, answered: true })); emptyHand();
    await some(150);
    const at = world.now, was = world.window.orbiflow.skipLog.list().length;
    ACTS.click({ on: '#tab-surface' });
    if (gives) tellTimes('event', [{ entryType: 'event', name: 'click', startTime: at, processingStart: at + 1.5, processingEnd: at + 21, duration: 40 }]);
    let steps = 0;
    do { await step(); steps++; } while (!drawn && steps < 100);
    assert.ok(drawn, `${device}: the Surface has a picture`);
    await some(40);
    const { diagnostics } = world.window.orbiflow.skipLog.flush('manual'), closed = world.window.orbiflow.skipLog.list().slice(was);
    assert.equal(diagnostics.pressMs, gives ? 19.5 : undefined, `${device}: the click's own time`);
    assert.ok(Math.abs(diagnostics.pressToPictureMs - steps * STEP) <= STEP + 0.1, `${device}: ${diagnostics.pressToPictureMs} ms to the first picture, which came ${steps} sixtieths after the press`);
    assert.ok(closed.length >= 2 && !('pressToPictureMs' in closed[0].diagnostics), 'and not in the episode that the press closed');
    closePage();
  }
});
