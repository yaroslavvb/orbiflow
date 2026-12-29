// The page as a user has it, on the real clock: the field, the keys, the sheets, the cards
// and what an address brings back.
//   node test/mini-view.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { bags, catalog } from '../mini/catalog.js';
import { homeOf } from '../mini/fold.js';
import { compose, mul, rotation } from '../mini/math.js';
import { prints } from '../mini/prints.js';
import { surface } from '../mini/surface.js';
import { probe } from './mini-probe.mjs';

await probe(async (open) => {
  const page = await open('#k=*iii&chart=log&print=jets', { device: 'pixel-10', running: true });
  page.setDefaultTimeout(10000);
  const { width, height } = page.viewportSize(),
    middle = [width / 2, height / 2];
  await page.waitForFunction(() => window.mini?.frame()?.id > 30);
  // Sample the drawing buffer while it is still valid, before compositing.
  const pixels = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => {
            const gl = document.querySelector('canvas').getContext('webgl2');
            const w = gl.drawingBufferWidth,
              h = gl.drawingBufferHeight;
            const rgba = new Uint8Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            let bright = 0;
            for (let i = 0; i < rgba.length; i += 4) if (rgba[i] + rgba[i + 1] + rgba[i + 2] > 140) bright++;
            resolve(gl.getError() ? -1 : bright / (w * h));
          });
        }),
    );
  assert.ok((await pixels()) > 0.005, 'cusped tile must emit dye');
  const field = page.locator('#symbol');
  // A press in the field goes on with the symbol that stands there, so a new one takes its place by hand.
  async function name(text) {
    await field.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(text);
  }
  const before = await page.evaluate(() => mini.link());
  for (const [text, words] of [
    ['*238c', /full Orbiflow/],
    ['22•', /end in a dot/],
  ]) {
    await name(text);
    await field.press('Enter');
    assert.match(await page.innerText('#notice'), words);
    assert.equal(await page.evaluate(() => mini.link()), before);
  }
  // A name starts its surface at its last key. Backspace edits the name that
  // stands there, and what is wrong with it is told after a rest.
  const notice = page.locator('#notice');
  await field.press('Escape');
  await name('63');
  await field.press('Enter');
  await field.focus();
  await page.keyboard.type('2');
  await page.waitForFunction(() => mini.frame().view.sig === '632');
  await field.press('Enter');
  await field.focus();
  await field.press('Backspace');
  assert.deepEqual([await field.inputValue(), await notice.isHidden()], ['63', true]);
  await notice.waitFor();
  await field.blur();
  assert.deepEqual([await field.inputValue(), await notice.isHidden()], ['632', true]);
  await name('s642');
  await page.waitForFunction(() => mini.frame().view.sig === '*642');
  assert.equal(await field.inputValue(), 's642');
  await field.press('Enter');
  assert.equal(await field.inputValue(), '∗642');
  // The book opens at the wallpapers, as in the full app, and a tab leads to the surface.
  const isOpen = () => page.evaluate(() => document.querySelector('.book').open);
  await page.click('#book');
  assert.equal(await page.getAttribute('.book [aria-selected=true]', 'title'), 'Wallpaper');
  assert.equal(await page.locator('.tray [data-sig]').count(), 17);
  await page.click('.book [title="Hyperbolic"]');
  assert.equal(await page.innerText('.book [aria-pressed=true]'), '∗642');
  await page.click('.book [title="Spherical"]');
  await page.click('.book [data-sig="532"]');
  await page.waitForFunction(() => mini.frame().view.sig === '532');
  assert.equal(await isOpen(), false);
  // Its key, held, opens the bags, and stays open when the hand lifts. The sign of a bag
  // leads to all that it holds, and nothing there is cut off.
  await page.click('#book', { delay: 620 });
  const few = bags.flatMap((bag) => bag.few.split(' ')).filter((sig) => sig !== '-');
  assert.equal(await page.locator('.bag button:not(.sign)').count(), few.length);
  const shown = [];
  for (const { name } of bags) {
    await page.click(`.bag [title="${name}"]`);
    shown.push(
      ...(await page.locator('.tray [data-sig]').evaluateAll((keys) => keys.map((k) => k.dataset.sig))),
    );
    const room = await page.evaluate(() => {
      const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.querySelector('.board');
      return [scrollHeight - clientHeight, scrollWidth - clientWidth];
    });
    assert.deepEqual(room, [0, 0], name);
    await page.click('.book [title="All kinds"]');
  }
  assert.deepEqual(shown, catalog);
  await page.click('.bag [title="Wallpaper"]');
  await page.click('.book [title="The next kind"]');
  assert.ok(await page.isVisible('.tray [data-sig="*642"]'));
  for (let i = 0; i < 4; i++) await page.click('.book [title="The kind before"]');
  assert.ok(await page.isDisabled('.book [title="The kind before"]'));
  // A press beside the sheet shuts it.
  await page.mouse.click(width / 2, 8);
  assert.equal(await isOpen(), false);
  await page.click('#book', { button: 'right' });
  await page.click('.bag [data-sig="*642"]');
  await page.waitForFunction(() => mini.frame().view.sig === '*642');
  await page.click('#pause');
  await page.keyboard.press('g');
  await page.click('#centre', { button: 'right' });
  assert.equal(await page.locator('.options button').count(), 3);
  await page.locator('.options button').first().click();
  await page.click('#play', { delay: 620 });
  // Setting the pace starts nothing. A motion starts as it is chosen, in one press, also the
  // one that is lit. The key then puts the card away, and Play goes on.
  const plays = async () => (await page.getAttribute('#play', 'aria-pressed')) === 'true';
  const way = '#play-card [data-way="mirror.1"]';
  await page.click('#play-card [title="Pace 8"]');
  assert.equal(await plays(), false);
  await page.click(way);
  assert.match(await page.evaluate(() => mini.link()), /dir=mirror.1.*play=1.*rate=8/);
  await page.click('#play');
  assert.ok((await page.isHidden('#sheet')) && (await plays()));
  await page.click('#play');
  assert.equal(await plays(), false);
  await page.click('#play', { delay: 620 });
  await page.click(way);
  assert.ok((await plays()) && (await page.getAttribute(way, 'aria-pressed')) === 'true');
  // While Play runs, a press on it lets it go, and Play goes its own way. The dial starts it too.
  await page.click(way);
  assert.ok((await plays()) && (await page.getAttribute(way, 'aria-pressed')) === 'false');
  await page.keyboard.press('Escape');
  await page.click('#play');
  assert.equal(await plays(), false);
  await page.click('#play', { delay: 620 });
  await page.click('#direction', { position: { x: 100, y: 56 } });
  assert.ok((await plays()) && /dir=\d+&/.test(await page.evaluate(() => mini.link())));
  await page.click(way);
  await page.keyboard.press('Escape');
  await page.click('#play');
  assert.equal(await plays(), false);
  await page.click('#play', { delay: 620 });
  await page.click('#play');
  assert.ok((await page.isHidden('#sheet')) && (await plays()));
  await page.waitForFunction(() => mini.frame().blur > 1);
  const frame = await page.evaluate(() => mini.frame());
  assert.ok(frame.view.paused && frame.view.playing);
  assert.equal(frame.uniforms.show, 1);
  assert.ok(frame.blur >= frame.step && frame.blur <= 2 * frame.step + 1e-9);
  // The address follows a choice, and then waits for the view to come to rest.
  await page.waitForFunction(() => location.hash.includes('play=1'));
  const address = page.url();
  const { id } = await page.evaluate(() => mini.frame());
  await page.waitForFunction((id) => mini.frame().id > id + 30, id);
  assert.equal(page.url(), address);
  assert.match(await page.innerText('#meter'), /^\d+ fps\* · \d+ skips?$/);
  // A click on the line begins its count and an episode anew.
  const skips = (most) => +document.querySelector('#meter').textContent.match(/(\d+) skip/)[1] <= most;
  const counted = +(await page.innerText('#meter')).match(/(\d+) skip/)[1];
  await page.click('#meter');
  await page.waitForFunction(() => mini.episodes().at(-1)?.reason === 'reset');
  await page.waitForFunction(skips, counted / 2); // the line is written some times a second
  await page.click('#play');
  await page.mouse.move(...middle);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(() => mini.frame().view.zoom > 1 && !mini.frame().blur);
  await page.click('#play', { button: 'right' });
  for (const [pace, said] of [
    ['0.33', /&rate=0\.33&/],
    ['1', /^(?!.*rate=)/],
  ]) {
    await page.click(`[data-rate="${pace}"]`);
    assert.match(await page.evaluate(() => mini.link()), said);
    assert.equal(await page.locator('[data-rate][aria-pressed=true]').getAttribute('data-rate'), pace);
  }
  // Its slider goes on from there. Half of its unit doubles the pace, so no key is lit between two of them.
  const pace = page.locator('#play-card input');
  await pace.press('ArrowRight');
  assert.match(await page.evaluate(() => mini.link()), /&rate=1\.07&/);
  assert.equal(await page.locator('[data-rate][aria-pressed=true]').count(), 0);
  for (let i = 1; i < 10; i++) await pace.press('ArrowRight');
  assert.equal(await page.locator('[data-rate][aria-pressed=true]').getAttribute('data-rate'), '2');
  assert.equal(await page.innerText('#play-card output'), '2');
  await page.click('[data-rate="1"]');
  await page.keyboard.press('Escape');
  await page.click('#view');
  await page.click('[data-chart="band"]');
  for (const { id: print } of [...prints.slice(1), prints[0]]) {
    await page.click('#layers');
    await page.click('[data-print="' + print + '"]');
    await page.waitForFunction((id) => mini.frame().view.print === id, print);
    const drawn = await page.evaluate(() => {
      const { gpu } = mini.frame();
      const gl = document.querySelector('canvas').getContext('webgl2');
      return [
        gpu.renderW === gl.drawingBufferWidth,
        gpu.renderH === gl.drawingBufferHeight,
        gpu.dyeRes > 0 && gpu.simRes > 0,
      ];
    });
    assert.deepEqual(drawn, [true, true, print === 'jets']);
  }
  await page.click('#tc');
  // A mirror can translate the clock by half a turn, never a third.
  await page.click('#tc-tab-time');
  await page.click('[data-act=resize][data-val="3"]');
  const saved = await page.evaluate(() => mini.link());
  await page.click('[data-act=put][data-gen="0"][data-val="1"]');
  assert.match(await page.innerText('#tc-note'), /No solution/);
  assert.equal(await page.evaluate(() => mini.link()), saved);
  await page.click('[data-act=resize][data-val="2"]');
  await page.click('[data-act=put][data-gen="2"][data-val="1"]');
  assert.match(await page.evaluate(() => mini.link()), /t2.0.0.1/);
  await page.click('#tc-tab-color');
  await page.click('[data-act=resize][data-val="4"]');
  await page.click('[data-act=put][data-gen="0"][data-val="2"]');
  assert.match(await page.evaluate(() => mini.link()), /c4\.2.*_t2.0.0.1/);
  // The address follows once nothing has changed for a moment.
  await page.waitForFunction(() => location.hash === mini.link());
  await page.reload();
  await page.waitForFunction(() => window.mini?.frame()?.id > 8);
  assert.match(await page.evaluate(() => mini.link()), /c4\.2.*_t2.0.0.1/);
  await page.evaluate(() => mini.change({ sig: '*2223', tc: 'c2.1.0.1.0_t2.0.1.0.1' }));
  await page.click('#tc');
  assert.equal(await page.locator('[data-act=put][aria-checked=true]').count(), 4);
  await page.keyboard.press('Escape');
  assert.equal(await page.innerText('#notice'), '');
  // The generators are thin out to the rim. With them only a few pixels differ.
  const marked = await page.evaluate(async () => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight;
    async function shot(marks) {
      mini.change({ sig: '*2223', print: 'quotient', chart: 'disc', playing: false, paused: true, marks });
      for (let n = 0; n < 4; n++) await new Promise(requestAnimationFrame);
      const rgba = new Uint8Array(4 * w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba;
    }
    const [plain, lined] = [await shot(false), await shot(true)];
    return plain.filter((v, i) => i % 4 === 1 && Math.abs(v - lined[i]) > 40).length / (w * h);
  });
  assert.ok(marked > 0.005 && marked < 0.06, 'the marks change ' + marked);
  await page.evaluate(() => mini.change({ marks: false }));
  // Half a turn of the camera turns the picture and changes no pixel of it. So the fold keeps
  // its digits, in wide cells and far from the eye too.
  const halfTurn = rotation(Math.PI);
  for (const [k, print, out, angle] of [
    ['oooo', 'quotient', 2.2, 2],
    ['ooooooo', 'clocks', 2.5, 0.4],
    ['*iii', 'pebbles', 3, 1],
  ]) {
    const scene = surface(k);
    const there = homeOf(scene, compose(scene.world, scene.G.slide(out, angle)));
    const links = [there, mul(there, halfTurn)].map(
      (matrix) => `#k=${k}&print=${print}&paused=1&camera=${[1, 0, 0, ...matrix, 0, 0, 1, 1].join('_')}`,
    );
    const grains = await page.evaluate(async (links) => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight,
        shots = [];
      for (const link of links) {
        // Tell of it at once. A view at rest can write its own address over this one before the
        // browser does.
        location.hash = link;
        dispatchEvent(new Event('hashchange'));
        for (let n = 0; n < 4; n++) await new Promise(requestAnimationFrame);
        const pixels = new Uint32Array(w * h);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
        shots.push(pixels);
      }
      const green = (v) => (v >> 8) & 255;
      const [still, turned] = shots;
      // Not at the rim, where a cell is smaller than a pixel.
      const { center, radius } = mini.frame().pose;
      const inside = (i) =>
        Math.hypot(((i % w) + 0.5) / (w / innerWidth) - center[0], i / w / (h / innerHeight) - center[1]) <
        0.97 * radius;
      return still.filter((v, i) => Math.abs(green(v) - green(turned.at(-1 - i))) > 40 && inside(i)).length;
    }, links);
    assert.ok(grains < 20, `${k}: ${grains} pixels of ${print} do not turn with it`);
  }
  // On the real clock every picture goes one equal step, once Play has its pace. None is
  // drawn inside a frame, and the browser and the graphics card answer for each.
  await page.evaluate(() =>
    mini.change({ sig: '2222', print: 'pebbles', rate: 4, playing: true, paused: false }),
  );
  const flow = await page.evaluate(async () => {
    const seen = new Map();
    let inside = 0;
    for (let n = 0; n < 120; n++) {
      const now = await new Promise(requestAnimationFrame),
        picture = mini.frame();
      inside += picture.now === now;
      seen.set(picture.id, picture);
    }
    const all = [...seen.values()].slice(30, -9);
    return {
      inside,
      steps: all.map((p) => p.step),
      told: all.every((p) => p.work.answered && p.taken.ms > 0 && p.fps !== null),
    };
  });
  assert.equal(flow.inside, 0);
  assert.ok(
    flow.steps.length > 20 && Math.max(...flow.steps) < 1.02 * Math.min(...flow.steps),
    flow.steps.join(' '),
  );
  assert.ok(flow.told);
  // An old duplicate-generator assignment has no unambiguous meaning.
  // Don't overwrite its URL while displaying the warning and fallback.
  const old = '#k=oooo&print=pebbles&tc=c2.0.1.0.0.0.0.0.0.0.0.0.0.0.0';
  await page.goto(page.url().split('#')[0] + old);
  await page.reload();
  await page.waitForFunction(() => window.mini?.frame()?.id > 3);
  assert.equal(new URL(page.url()).hash, old);
  assert.match(await page.innerText('#notice'), /generator list/);
  await page.keyboard.press('g');
  await page.waitForFunction((old) => location.hash !== old, old);
  // On a desktop. The keyboard stays with the picture whichever key the mouse presses.
  const desk = await open('#k=*642&print=clocks', { running: true });
  desk.setDefaultTimeout(10000);
  await desk.waitForFunction(() => mini.frame()?.id > 10);
  const view = () => desk.evaluate(() => mini.frame().view);
  const has = (test, value) => desk.waitForFunction(test, value);
  const { width: across, height: down } = desk.viewportSize();
  const left = await desk.evaluate(() => document.querySelector('#dock').getBoundingClientRect().left);
  const center = [left / 2, down / 2];
  // A disc stands beside the toolbar. Alone it has the window, and so has the band.
  const stands = (at) =>
    desk.waitForFunction((at) => mini.frame().pose.center.every((x, i) => Math.abs(x - at[i]) < 0.01), at);
  const middleOfAll = [across / 2, down / 2];
  await stands(center);
  await desk.click('#bare');
  await stands(middleOfAll);
  await desk.keyboard.press('Escape');
  await stands(center);
  await desk.evaluate(() => mini.change({ chart: 'band' }));
  await stands(middleOfAll);
  await desk.evaluate(() => mini.change({ chart: 'disc' }));
  await stands(center);
  // An upright window has no room beside the toolbar, and the disc goes along.
  await desk.setViewportSize({ width: 820, height: 1180 });
  await stands([410, 590]);
  await desk.setViewportSize({ width: across, height: down });
  await stands(center);
  await desk.click('#layers');
  await desk.click('#layers');
  assert.equal(await desk.evaluate(() => document.activeElement.tagName), 'BODY');
  // Held down, also while its list is open, the key of the prints has the nozzle of the Jets under
  // them. The arrows move it, and no other print has one.
  await desk.click('#layers');
  assert.equal(await desk.locator('#nozzle').count(), 0);
  await desk.click('#layers', { delay: 650 });
  assert.equal(await desk.locator('[data-print]').count(), prints.length);
  assert.ok(await desk.isHidden('#nozzle'));
  await desk.evaluate(() => mini.change({ print: 'jets' }));
  assert.equal(await desk.inputValue('#nozzle input'), '0.8');
  await desk.fill('#nozzle input', '1');
  await has(() => /nozzle=1(&|$)/.test(mini.link()));
  assert.equal(await desk.innerText('#nozzle output'), '1.00');
  await desk.focus('#nozzle input');
  await desk.keyboard.press('ArrowLeft');
  await has(() => /nozzle=0\.95/.test(mini.link()));
  // Two fingers going sideways over it take it along, by as much as they go. Up and down they scroll.
  const slider = await desk.locator('#nozzle input').boundingBox();
  await desk.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2);
  await desk.mouse.wheel(0, 200);
  for (let i = 0; i < 10; i++) await desk.mouse.wheel(slider.width / 19.5, 0); // a little over nine steps
  await has(() => /nozzle=0\.5(&|$)/.test(mini.link()));
  // A low window shows it too, and scrolls the prints behind it.
  await desk.setViewportSize({ width: across, height: 300 });
  const low = await desk.locator('#nozzle input').boundingBox();
  const sheet = await desk.locator('#sheet').boundingBox();
  assert.ok(low.height > 24 && low.y + low.height <= sheet.y + sheet.height, 'the slider is out of sight');
  await desk.setViewportSize({ width: across, height: down });
  await desk.evaluate(() => mini.change({ print: 'clocks', nozzle: 0.8 }));
  assert.ok(!/nozzle/.test(await desk.evaluate(() => mini.link())));
  // Held once more the key shuts what it had opened. After a slide by the mouse the keyboard is with the
  // picture, and with the key if that had opened the list.
  await desk.click('#layers', { delay: 650 });
  assert.ok(await desk.isHidden('#sheet'));
  await desk.evaluate(() => mini.change({ print: 'jets' }));
  await desk.click('#layers', { delay: 650 });
  await desk.click('#nozzle input');
  assert.equal(await desk.evaluate(() => document.activeElement.type), 'range');
  await desk.keyboard.press('Escape');
  assert.equal(await desk.evaluate(() => document.activeElement.tagName), 'BODY');
  await desk.focus('#layers');
  await desk.keyboard.press('ArrowDown');
  await desk.focus('#nozzle input');
  await desk.keyboard.press('Escape');
  assert.equal(await desk.evaluate(() => document.activeElement.id), 'layers');
  await desk.evaluate(() => (document.activeElement.blur(), mini.change({ print: 'clocks', nozzle: 0.8 })));
  await desk.keyboard.press('g');
  await has(() => /marks=1/.test(mini.link()));
  await desk.keyboard.press('Space');
  await has(() => mini.frame().view.paused);
  await desk.keyboard.press('Space');
  // With the keyboard on a key a letter is still a shortcut, and Space presses the key.
  await desk.focus('#play');
  await desk.keyboard.press('g');
  await has(() => !/marks=1/.test(mini.link()));
  await desk.keyboard.press('Space');
  await has(() => mini.frame().view.playing && !mini.frame().view.paused);
  await desk.keyboard.press('Space');
  await has(() => !mini.frame().view.playing);
  await desk.keyboard.press('g');
  await has(() => /marks=1/.test(mini.link()));
  // Arrows choose the tabs of the book, and of Time + Color.
  await desk.focus('#book');
  await desk.keyboard.press('Enter');
  assert.equal(await desk.locator('.book [aria-selected=true]:focus').count(), 1);
  await desk.keyboard.press('ArrowRight');
  assert.equal(await desk.locator('.book [title="Spherical"][aria-selected=true]:focus').count(), 1);
  // No letter reaches the picture while the book is open.
  await desk.keyboard.press('g');
  assert.match(await desk.evaluate(() => mini.link()), /marks=1/);
  await desk.keyboard.press('Escape');
  assert.equal(await desk.evaluate(() => document.activeElement.id), 'book');
  await desk.click('#tc');
  await desk.focus('#tc-tab-color');
  await desk.keyboard.press('ArrowRight');
  assert.equal(await desk.locator('#tc-tab-time[aria-selected=true]:focus').count(), 1);
  await desk.keyboard.press('Escape');
  // An open card stays while a hand drags the picture, and a tap there puts it away.
  await desk.click('#play', { button: 'right' });
  await desk.mouse.move(...center);
  await desk.mouse.down();
  await desk.mouse.move(center[0] + 60, center[1], { steps: 4 });
  await desk.mouse.up();
  assert.ok(await desk.isVisible('#play-card'));
  await desk.mouse.click(...center);
  assert.ok(await desk.isHidden('#sheet'));
  await desk.click('#view');
  assert.deepEqual(
    await desk.locator('[data-chart]').evaluateAll((keys) => keys.map((k) => k.dataset.chart)),
    ['disc', 'log', 'band'],
  );
  // The arrows go from one to the next, and Escape back to the key.
  await desk.focus('[data-chart="disc"]');
  await desk.keyboard.press('ArrowDown');
  assert.equal(await desk.evaluate(() => document.activeElement.dataset.chart), 'log');
  await desk.keyboard.press('Escape');
  assert.equal(await desk.evaluate(() => document.activeElement.id), 'view');
  await desk.click('#view');
  await desk.click('[data-chart="disc"]');
  // Time + Color goes with the prints that stand still. The keys beside it keep their places, or a
  // press where View stood would open Layers.
  const places = () => desk.locator('#layers, #view').evaluateAll((keys) => keys.map((k) => k.offsetLeft));
  const stand = await places();
  const seen = new Set();
  for (const { id: print } of prints) {
    await desk.evaluate((id) => mini.change({ print: id }), print);
    seen.add(await desk.isVisible('#tc'));
    assert.deepEqual(await places(), stand, print);
  }
  assert.equal(seen.size, 2);
  // From the endless squares of Peirce to the globe, wherever the hand has gone.
  await desk.evaluate(() => mini.change({ sig: '*532', chart: 'peirce', print: 'quotient' }));
  await desk.mouse.move(...center);
  for (let i = 0; i < 4; i++) {
    await desk.mouse.move(300, 300);
    await desk.mouse.down();
    await desk.mouse.move(1300, 800, { steps: 6 });
    await desk.mouse.up();
  }
  await has(() => Math.hypot(...mini.frame().pose.pan) > 3);
  await desk.evaluate(() => mini.change({ chart: 'globe' }));
  await desk.waitForTimeout(200);
  assert.deepEqual(await desk.evaluate(() => mini.frame().pose.center), center);
  console.log(
    'Mini viewer OK. Cusp dye, typed names, the book, paused camera, marks, wheel, charts, four prints, solver, keyboard and cards.',
  );
});
