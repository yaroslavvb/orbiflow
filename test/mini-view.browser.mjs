// What the controls promise, on the page as a user has it and on the real clock. Each part opens a link that
// says what it needs, so any of them can run alone.
//   node test/mini-view.browser.mjs [page.html]
//   node test/mini-view.browser.mjs nozzles book    the parts that have one of these words in their name
import assert from 'node:assert/strict';
import { bags, catalog } from '../mini/catalog.js';
import { homeOf } from '../mini/fold.js';
import { cardIn } from '../mini/full.js';
import { compose, mul, rotation } from '../mini/math.js';
import { prints } from '../mini/prints.js';
import { surface } from '../mini/surface.js';
import { probe } from './mini-probe.mjs';

// A page that runs, after its first pictures.
async function visit(open, hash, device) {
  const page = await open(hash, { device, running: true });
  page.setDefaultTimeout(10000);
  await later(page, 10);
  return page;
}
// So many pictures later.
async function later(page, pictures) {
  const id = await page.evaluate(() => window.mini?.frame()?.id ?? 0);
  await page.waitForFunction((id) => window.mini?.frame()?.id > id, id + pictures);
}
const change = (page, patch) => page.evaluate((patch) => mini.change(patch), patch);
const linkOf = (page) => page.evaluate(() => mini.link());
// Wait until the link says so, or the picture shows that surface.
const says = (page, words) => page.waitForFunction((words) => words.test(mini.link()), words);
const shows = (page, sig) => page.waitForFunction((sig) => mini.frame().view.sig === sig, sig);
// Press a key until it opens what it keeps behind it.
const hold = (page, key) => page.click(key, { delay: 620 });
// What the keys of a kind stand for, such as [data-sig], in their order.
const listed = (page, kind) =>
  page.locator(`[data-${kind}]`).evaluateAll((keys, kind) => keys.map((key) => key.dataset[kind]), kind);
// Who has the keyboard: a key by its name, a field by its type, or the picture, which is BODY.
const focusOf = (page) =>
  page.evaluate((e = document.activeElement) => e.id || e.dataset.chart || e.type || e.tagName);

await probe({
  'typed names': async (open) => {
    const page = await visit(open, '#k=*iii', 'pixel-10');
    const field = page.locator('#symbol');
    const notice = page.locator('#notice');
    // A press in the field goes on with the symbol that stands there, so a new one takes its place by hand.
    async function name(text) {
      await field.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(text);
    }
    // A symbol that Mini cannot show changes nothing, and the notice says why.
    const before = await linkOf(page);
    for (const [text, words] of Object.entries({ '*238c': /full Orbiflow/, '22•': /end in a dot/ })) {
      await name(text);
      await field.press('Enter');
      assert.match(await notice.innerText(), words);
      assert.equal(await linkOf(page), before);
    }
    // A name starts its surface at its last key. Backspace edits the name that
    // stands there, and what is wrong with it is told after a rest.
    await field.press('Escape');
    await name('63');
    await field.press('Enter');
    await field.focus();
    await page.keyboard.type('2');
    await shows(page, '632');
    await field.press('Enter');
    await field.focus();
    await field.press('Backspace');
    await page.waitForTimeout(250); // it is read after 50 ms, and a rest is a second
    assert.deepEqual([await field.inputValue(), await notice.isHidden()], ['63', true]);
    await notice.waitFor();
    await field.blur();
    assert.deepEqual([await field.inputValue(), await notice.isHidden()], ['632', true]);
    await name('s642');
    await shows(page, '*642');
    assert.equal(await field.inputValue(), 's642');
    await field.press('Enter');
    assert.equal(await field.inputValue(), '∗642');
  },

  'the book': async (open) => {
    const page = await visit(open, '#k=*642', 'pixel-10');
    const cutOff = (e) => [e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth];
    // It opens at the wallpapers, as in the full app, and a tab leads to the surface.
    await page.click('#book');
    assert.equal(await page.getAttribute('.book [aria-selected=true]', 'title'), 'Wallpaper');
    assert.equal(await page.locator('.tray [data-sig]').count(), 17);
    await page.click('.book [title="Hyperbolic"]');
    assert.equal(await page.innerText('.book [aria-pressed=true]'), '∗642');
    await page.click('.book [title="Spherical"]');
    await page.click('.book [data-sig="532"]');
    await shows(page, '532');
    assert.ok(await page.isHidden('.book'));
    // Its key, held, opens the bags, and stays open when the hand lifts. The sign of a bag
    // leads to all that it holds, and nothing there is cut off.
    await hold(page, '#book');
    const few = bags.flatMap((bag) => bag.few.split(' ')).filter((sig) => sig !== '-');
    assert.equal(await page.locator('.bag button:not(.sign)').count(), few.length);
    const shown = [];
    for (const { name } of bags) {
      await page.click(`.bag [title="${name}"]`);
      shown.push(...(await listed(page, 'sig')));
      assert.deepEqual(await page.locator('.board').evaluate(cutOff), [0, 0], name);
      await page.click('.book [title="All kinds"]');
    }
    assert.deepEqual(shown, catalog);
    await page.click('.bag [title="Wallpaper"]');
    await page.click('.book [title="The next kind"]');
    assert.ok(await page.isVisible('.tray [data-sig="*642"]'));
    for (let i = 0; i < 4; i++) await page.click('.book [title="The kind before"]');
    assert.ok(await page.isDisabled('.book [title="The kind before"]'));
    // A press beside the sheet shuts it.
    await page.mouse.click(page.viewportSize().width / 2, 8);
    assert.ok(await page.isHidden('.book'));
    await page.click('#book', { button: 'right' });
    await page.click('.bag [data-sig="*642"]');
    await shows(page, '*642');
  },

  'Pause and Centre': async (open) => {
    const page = await visit(open, '#k=*642&rate=8', 'pixel-10');
    await page.click('#pause');
    await page.keyboard.press('g');
    // Behind Centre are the places of the surface, here three corners.
    await page.click('#centre', { button: 'right' });
    assert.equal(await page.locator('.options button').count(), 3);
    await page.locator('.options button').first().click();
    // Only the pattern is paused. The view plays, and a picture is exposed over its step, or up to two.
    await page.click('#play');
    await page.waitForFunction(() => mini.frame().blur > 1);
    const { paused, view, uniforms, step, blur } = await page.evaluate(() => mini.frame());
    assert.ok(paused && view.playing);
    assert.equal(uniforms.show, 1);
    assert.ok(blur >= step && blur <= 2 * step + 1e-9);
    // It follows a hand too, and then comes to rest.
    await page.click('#play');
    await page.hover('canvas');
    await page.mouse.wheel(0, -120);
    await page.waitForFunction(() => mini.frame().view.zoom > 1 && !mini.frame().blur);
  },

  'Play and its card': async (open) => {
    const page = await visit(open, '#k=*642', 'pixel-10');
    const way = '#play-card [data-way="mirror.1"]';
    const pressed = (key) => page.getAttribute(key, 'aria-pressed');
    const plays = async () => (await pressed('#play')) === 'true';
    // Setting the pace starts nothing. A motion starts as it is chosen, in one press, also the
    // one that is lit. The key then puts the card away, and Play goes on.
    await hold(page, '#play');
    await page.click('#play-card [title="Pace 8"]');
    assert.equal(await plays(), false);
    await page.click(way);
    assert.match(await linkOf(page), /dir=mirror.1.*play=1.*rate=8/);
    await page.click('#play');
    assert.ok((await page.isHidden('#sheet')) && (await plays()));
    await page.click('#play');
    assert.equal(await plays(), false);
    await hold(page, '#play');
    await page.click(way);
    assert.ok((await plays()) && (await pressed(way)) === 'true');
    // While Play runs, a press on it lets it go, and Play goes its own way. The dial starts it too.
    await page.click(way);
    assert.ok((await plays()) && (await pressed(way)) === 'false');
    await page.keyboard.press('Escape');
    await page.click('#play');
    assert.equal(await plays(), false);
    await hold(page, '#play');
    await page.click('#direction', { position: { x: 100, y: 56 } });
    assert.ok((await plays()) && /dir=\d+&/.test(await linkOf(page)));
    await page.click(way);
    await page.keyboard.press('Escape');
    await page.click('#play');
    assert.equal(await plays(), false);
    // With nothing chosen in its card the key starts it.
    await hold(page, '#play');
    await page.click('#play');
    assert.ok((await page.isHidden('#sheet')) && (await plays()));
  },

  'the pace of Play': async (open) => {
    const page = await visit(open, '#k=*642&rate=8', 'pixel-10');
    const lit = page.locator('[data-rate][aria-pressed=true]');
    await page.click('#play', { button: 'right' });
    for (const [pace, said] of [['0.33', /&rate=0\.33&/], ['1', /^(?!.*rate=)/]]) {
      await page.click(`[data-rate="${pace}"]`);
      assert.match(await linkOf(page), said);
      assert.equal(await lit.getAttribute('data-rate'), pace);
    }
    // Its slider goes on from there. Half of its unit doubles the pace, so no key is lit between two of them.
    const slider = page.locator('#play-card input');
    await slider.press('ArrowRight');
    assert.match(await linkOf(page), /&rate=1\.07&/);
    assert.equal(await lit.count(), 0);
    for (let i = 1; i < 10; i++) await slider.press('ArrowRight');
    assert.equal(await lit.getAttribute('data-rate'), '2');
    assert.equal(await page.innerText('#play-card output'), '2');
  },

  'the line of the meter': async (open) => {
    const page = await visit(open, '#k=*642&play=1', 'pixel-10');
    assert.match(await page.innerText('#meter'), /^\d+ fps\* · \d+ skips?$/);
    // A script that holds the page up for half a second makes more than ten skips.
    await page.evaluate(() => {
      for (const end = performance.now() + 500; performance.now() < end; );
    });
    await page.locator('#meter', { hasText: /\d\d skips$/ }).waitFor();
    // A click on the line begins its count and an episode anew.
    await page.click('#meter');
    await page.waitForFunction(() => mini.episodes().at(-1)?.reason === 'reset');
    await page.locator('#meter', { hasText: / \d skips?$/ }).waitFor();
  },

  'the address': async (open) => {
    const page = await visit(open, '#k=*642&paused=1', 'pixel-10');
    const address = () => page.evaluate(() => location.hash);
    // It follows a choice, and then waits for the view to come to rest.
    await page.click('#play');
    await page.waitForFunction(() => location.hash.includes('play=1'));
    const followed = await address();
    await later(page, 30);
    assert.equal(await address(), followed);
    // At rest it says all of the view, and opens that again.
    await page.click('#play');
    await change(page, { tc: 'c4.2.0.0_t2.0.0.1' });
    await page.waitForFunction(() => location.hash === mini.link());
    await page.reload();
    await later(page, 8);
    assert.match(await linkOf(page), /c4\.2.*_t2.0.0.1/);
    // An old duplicate-generator assignment has no unambiguous meaning.
    // Don't overwrite its URL while displaying the warning and fallback.
    const old = '#k=oooo&print=pebbles&tc=c2.0.1.0.0.0.0.0.0.0.0.0.0.0.0';
    const refused = await visit(open, old, 'pixel-10');
    await later(refused, 30);
    assert.equal(new URL(refused.url()).hash, old);
    assert.match(await refused.innerText('#notice'), /generator list/);
    await refused.keyboard.press('g');
    await refused.waitForFunction((old) => location.hash !== old, old);
  },

  'Layers and View': async (open) => {
    const page = await visit(open, '#k=*iii&chart=log', 'pixel-10');
    await later(page, 20);
    const bright = (all = look()) => all.filter(({ r, g, b }) => r + g + b > 140).length / all.length;
    assert.ok((await page.evaluate(bright)) > 0.005, 'cusped tile must emit dye');
    await page.click('#view');
    await page.click('[data-chart="band"]');
    assert.match(await linkOf(page), /chart=band/);
    // Every print fills the canvas, and only the Jets have sheets. They come last, as they are on already.
    for (const { id: print } of [...prints.slice(1), prints[0]]) {
      await page.click('#layers');
      await page.click(`[data-print="${print}"]`);
      await page.waitForFunction((id) => mini.frame().view.print === id, print);
      const drawn = await page.evaluate(() => {
        const { renderW, renderH, dyeRes, simRes } = mini.frame().gpu;
        const { width, height } = document.querySelector('canvas');
        return [renderW === width, renderH === height, dyeRes > 0 && simRes > 0];
      });
      assert.deepEqual(drawn, [true, true, print === 'jets']);
    }
  },

  'Time + Color': async (open) => {
    const page = await visit(open, '#k=*642', 'pixel-10');
    await page.click('#tc');
    // A mirror can translate the clock by half a turn, never a third.
    await page.click('#tc-tab-time');
    await page.click('[data-act=resize][data-val="3"]');
    const saved = await linkOf(page);
    await page.click('[data-act=put][data-gen="0"][data-val="1"]');
    assert.match(await page.innerText('#tc-note'), /No solution/);
    assert.equal(await linkOf(page), saved);
    await page.click('[data-act=resize][data-val="2"]');
    await page.click('[data-act=put][data-gen="2"][data-val="1"]');
    assert.match(await linkOf(page), /t2.0.0.1/);
    await page.click('#tc-tab-color');
    await page.click('[data-act=resize][data-val="4"]');
    await page.click('[data-act=put][data-gen="0"][data-val="2"]');
    assert.match(await linkOf(page), /c4\.2.*_t2.0.0.1/);
    await change(page, { sig: '*2223', tc: 'c2.1.0.1.0_t2.0.1.0.1' });
    await page.click('#tc');
    assert.equal(await page.locator('[data-act=put][aria-checked=true]').count(), 4);
    await page.keyboard.press('Escape');
    assert.equal(await page.innerText('#notice'), '');
  },

  'marks and grain': async (open) => {
    const page = await open('#k=*2223&print=quotient&paused=1', { device: 'pixel-10' });
    // These pictures are at rest, and draw() makes them. The generators are thin out to the rim, so
    // with them only a few pixels differ.
    const marked = await page.evaluate(() => {
      const [lined, plain] = [true, false].map((marks) => (mini.change({ marks }), draw(4), look()));
      return plain.filter(({ g }, i) => Math.abs(g - lined[i].g) > 40).length / plain.length;
    });
    assert.ok(marked > 0.005 && marked < 0.06, 'the marks change ' + marked);
    // Half a turn of the camera turns the picture and changes no pixel of it. So the fold keeps
    // its digits, in wide cells and far from the eye too.
    for (const [sig, print, out, angle] of [
      ['oooo', 'quotient', 2.2, 2],
      ['ooooooo', 'clocks', 2.5, 0.4],
      ['*iii', 'pebbles', 3, 1],
    ]) {
      const scene = surface(sig);
      const there = homeOf(scene, compose(scene.world, scene.G.slide(out, angle)));
      const poses = [there, mul(there, rotation(Math.PI))].map((matrix) => ({ matrix }));
      const views = poses.map((pose) => ({ sig, print, camera: { pose } }));
      const grains = await page.evaluate((views) => {
        const [still, turned] = views.map((view) => (mini.change(view), draw(4), look()));
        // Not at the rim, where a cell is smaller than a pixel.
        const { center, radius } = mini.frame().pose;
        const inside = ({ x, y }) => Math.hypot(x - center[0], y - center[1]) < 0.97 * radius;
        return still.filter((p, i) => Math.abs(p.g - turned.at(-1 - i).g) > 40 && inside(p)).length;
      }, views);
      assert.ok(grains < 20, `${sig}: ${grains} pixels of ${print} do not turn with it`);
    }
  },

  'even steps': async (open) => {
    // On the real clock every picture goes one equal step, once Play has its pace. None is
    // drawn inside a frame, and the browser and the graphics card answer for each.
    const page = await visit(open, '#k=2222&print=pebbles&play=1&rate=4', 'pixel-10');
    const { inside, steps, told } = await page.evaluate(async () => {
      const seen = new Map();
      let inside = 0;
      for (let n = 0; n < 120; n++) {
        const now = await new Promise(requestAnimationFrame),
          picture = mini.frame();
        inside += picture.now === now;
        seen.set(picture.id, picture);
      }
      const all = [...seen.values()].slice(30, -9);
      const told = all.every((p) => p.work.answered && p.taken.ms > 0 && p.fps !== null);
      return { inside, steps: all.map((p) => p.step), told };
    });
    assert.equal(inside, 0);
    assert.ok(steps.length > 20 && Math.max(...steps) < 1.02 * Math.min(...steps), steps.join(' '));
    assert.ok(told);
  },

  'the desktop': async (open) => {
    const page = await visit(open, '#k=*642&print=clocks');
    const { width, height } = page.viewportSize();
    const left = width - cardIn(width, height);
    const center = [left / 2, height / 2];
    const middleOfAll = [width / 2, height / 2];
    const stands = (at) =>
      page.waitForFunction((at) => mini.frame().pose.center.every((x, i) => Math.abs(x - at[i]) < 0.01), at);
    async function drag(from, to) {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(...to, { steps: 6 });
      await page.mouse.up();
    }
    // A disc stands beside the toolbar. Alone it has the window, and so has the band.
    await stands(center);
    await page.click('#bare');
    await stands(middleOfAll);
    await page.keyboard.press('Escape');
    await stands(center);
    await change(page, { chart: 'band' });
    await stands(middleOfAll);
    await change(page, { chart: 'disc' });
    await stands(center);
    // The full app lays a rosette with many cells by the corners of that room, so the room is known before a link
    // from there opens.
    const other = await visit(open, '#k=*7.&print=clocks&v=-3.2_-3.2_0&z=2');
    const { radius } = await other.evaluate(() => mini.frame().pose);
    assert.ok(Math.abs(radius / (2 * 1.65 * (Math.hypot(left, height) / 5.76)) - 1) < 1e-6, `${radius}`);
    await other.close();
    // An upright window has no room beside the toolbar, and the disc goes along.
    await page.setViewportSize({ width: 820, height: 1180 });
    await stands([410, 590]);
    await page.setViewportSize({ width, height });
    await stands(center);
    // An open card stays while a hand drags the picture, and a tap there puts it away.
    await page.click('#play', { button: 'right' });
    await drag(center, [center[0] + 60, center[1]]);
    assert.ok(await page.isVisible('#play-card'));
    await page.mouse.click(...center);
    assert.ok(await page.isHidden('#sheet'));
    // Time + Color goes with the prints that stand still. The keys beside it keep their places, or a
    // press where View stood would open Layers.
    const places = () => page.locator('#layers, #view').evaluateAll((keys) => keys.map((k) => k.offsetLeft));
    const stand = await places();
    const seen = new Set();
    for (const { id: print } of prints) {
      await change(page, { print });
      seen.add(await page.isVisible('#tc'));
      assert.deepEqual(await places(), stand, print);
    }
    assert.equal(seen.size, 2);
    // From the endless squares of Peirce to the globe, wherever the hand has gone.
    await change(page, { sig: '*532', chart: 'peirce', print: 'quotient' });
    for (let i = 0; i < 4; i++) await drag([300, 300], [1300, 800]);
    await page.waitForFunction(() => Math.hypot(...mini.frame().pose.pan) > 3);
    await change(page, { chart: 'globe' });
    await page.waitForTimeout(200);
    assert.deepEqual(await page.evaluate(() => mini.frame().pose.center), center);
  },

  'the nozzles': async (open) => {
    const page = await visit(open, '#k=*642&print=clocks');
    const slider = page.locator('#nozzle input');
    // Held down, also while its list is open, the key of the prints has the nozzle of the Jets under
    // them. The arrows move it, and no other print has one.
    await page.click('#layers');
    assert.equal(await page.locator('#nozzle').count(), 0);
    await hold(page, '#layers');
    assert.equal(await page.locator('[data-print]').count(), prints.length);
    assert.ok(await page.isHidden('#nozzle'));
    await change(page, { print: 'jets' });
    assert.equal(await slider.inputValue(), '0.8');
    await slider.fill('1');
    await says(page, /nozzle=1(&|$)/);
    assert.equal(await page.innerText('#nozzle output'), '1.00');
    await slider.press('ArrowLeft');
    await says(page, /nozzle=0\.95/);
    // Two fingers going sideways over it take it along, by as much as they go. Up and down they scroll.
    const { width } = await slider.boundingBox();
    await slider.hover();
    await page.mouse.wheel(0, 200);
    for (let i = 0; i < 10; i++) await page.mouse.wheel(width / 19.5, 0); // a little over nine steps
    await says(page, /nozzle=0\.5(&|$)/);
    // A low window shows it too, and scrolls the prints behind it.
    const usual = page.viewportSize();
    await page.setViewportSize({ ...usual, height: 300 });
    const low = await slider.boundingBox();
    const sheet = await page.locator('#sheet').boundingBox();
    assert.ok(low.height > 24 && low.y + low.height <= sheet.y + sheet.height, 'the slider is out of sight');
    await page.setViewportSize(usual);
    await change(page, { print: 'clocks', nozzle: 0.8 });
    assert.ok(!/nozzle/.test(await linkOf(page)));
    // Held once more the key shuts what it had opened. After a slide by the mouse the keyboard is with the
    // picture, and with the key if that had opened the list.
    await hold(page, '#layers');
    assert.ok(await page.isHidden('#sheet'));
    await change(page, { print: 'jets' });
    await hold(page, '#layers');
    await slider.click();
    assert.equal(await focusOf(page), 'range');
    await page.keyboard.press('Escape');
    assert.equal(await focusOf(page), 'BODY');
    await page.press('#layers', 'ArrowDown');
    await slider.press('Escape');
    assert.equal(await focusOf(page), 'layers');
  },

  'keys and focus': async (open) => {
    const page = await visit(open, '#k=*642&print=clocks');
    // The keyboard stays with the picture whichever key the mouse presses.
    await page.click('#layers');
    await page.click('#layers');
    assert.equal(await focusOf(page), 'BODY');
    await page.keyboard.press('g');
    await says(page, /marks=1/);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => mini.frame().paused);
    await page.keyboard.press('Space');
    // With the keyboard on a key a letter is still a shortcut, and Space presses the key.
    await page.press('#play', 'g');
    await says(page, /^(?!.*marks=1)/);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => mini.frame().view.playing && !mini.frame().paused);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !mini.frame().view.playing);
    await page.keyboard.press('g');
    await says(page, /marks=1/);
    // Arrows choose the tabs of the book, and of Time + Color.
    await page.press('#book', 'Enter');
    assert.equal(await page.locator('.book [aria-selected=true]:focus').count(), 1);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.book [title="Spherical"][aria-selected=true]:focus').count(), 1);
    // No letter reaches the picture while the book is open.
    await page.keyboard.press('g');
    assert.match(await linkOf(page), /marks=1/);
    await page.keyboard.press('Escape');
    assert.equal(await focusOf(page), 'book');
    await page.click('#tc');
    await page.press('#tc-tab-color', 'ArrowRight');
    assert.equal(await page.locator('#tc-tab-time[aria-selected=true]:focus').count(), 1);
    await page.keyboard.press('Escape');
    // Those of a list go from one key to the next, and Escape back to the one that opened it.
    await page.click('#view');
    assert.deepEqual(await listed(page, 'chart'), ['disc', 'log', 'band']);
    await page.press('[data-chart="disc"]', 'ArrowDown');
    assert.equal(await focusOf(page), 'log');
    await page.keyboard.press('Escape');
    assert.equal(await focusOf(page), 'view');
    // F opens this view in the full app, but in the field of the symbol it is a letter of fff.
    const full = 'https://yaroslavvb.github.io/orbiflow/';
    await page.route(full + '**', (route) => route.fulfill({ contentType: 'text/html', body: 'the full app' }));
    await page.focus('#symbol');
    await page.locator('#symbol').fill('');
    await page.press('#symbol', 'f');
    assert.equal(await page.inputValue('#symbol'), 'f');
    await page.press('#symbol', 'Escape');
    await page.press('#play', 'f');
    await page.waitForURL((url) => url.href.startsWith(full));
    assert.match(page.url(), /#k=\*642&print=clocks&chart=disc&.*marks=1&dec=0&v=/);
  },
});
