#!/usr/bin/env node
// Walks through the built page as a visitor would, on the made-up screen of stand.mjs. A minute of the page takes some
// seconds, and nothing depends on how busy this machine is.
//
//   node blur-lab/check/walk.mjs [page.html [part of a name]]   what is not as it should be. Without a page, the one in docs/
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { servePage } from '../../tools/lib/serve.mjs';
import { stand } from './stand.mjs';

const file = resolve(process.argv[2] ?? join(import.meta.dirname, '../../docs/motion-blur-lab/index.html'));
const android = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

// Each walk runs in a page of its own, with what stand() has put there. Where it is in two parts, the page is loaded again
// between them. mouse() is a real one, and so is the finger of touch().
const walks = {
  async 'a first look at 60 Hz'() {
    const { run, should, text } = hand;
    await run(3);
    const { b, auto } = lab.state;
    should('side B', [b.rate, b.blur, auto], [60, 0, true]);
    should('the counter', text('#meter'), '60 Hz · 0 skips');
    const rows = [...document.querySelectorAll('aside .list button')].filter((row) => row.checkVisibility());
    const full = ({ children }) => children.length === 4 && [...children].every((cell) => cell.textContent);
    should('rows without a number', rows.filter((row) => !full(row)).map((row) => row.textContent), []);
    should('stars', document.querySelectorAll('aside .list i').length, 2);
    should('what they mean', text('aside .legend'), '★ sharpest,up to 8 ghostsForget');
    lab.change({ mine: [[480, 2], [3840, 9]] }); // prettier-ignore
    const [key, panel] = [hand.find('Forget'), document.querySelector('aside')].map((it) => it.getBoundingClientRect());
    should('Forget is in the panel', key.right <= panel.right - 14, true);
  },
  async 'the keys at 120 Hz'() {
    const { run, should, key, state = lab.state } = hand;
    await run(1);
    should('side B', [state.b.rate, state.b.blur, state.auto], [120, 1, true]);
    key('KeyA');
    should('A', [state.view, state.side], ['a', 'a']);
    key('KeyB');
    should('B', [state.view, state.side], ['b', 'b']);
    key('ArrowUp');
    should('↑', [state.b.blur, state.auto], [1.1, false]);
    key('ArrowDown');
    key('ArrowDown');
    should('↓ twice', state.b.blur, 0.9);
    key('KeyS');
    should('S', state.view, 'both');
    const { speed } = state;
    key('ArrowRight');
    should('→', state.speed, +(speed * 2 ** 0.25).toPrecision(3));
    key('KeyD');
    should('D', state.dot, 'stays');
    key('KeyE');
    await run(1);
    should('E', [state.eye, state.playing], [true, true]);
    key('Escape');
    should('Escape', state.eye, false);
    key('Space');
    should('Space', state.playing, false);
  },
  async 'a tap'() {
    const { run, refresh, should, pointer, state = lab.state } = hand;
    const tap = async () => {
      pointer('pointerdown', [300, 200]);
      await refresh(4);
      pointer('pointerup', [300, 200]);
    };
    await run(1);
    await tap();
    should('it swaps the sides and stops nothing', [state.swap, state.view, state.playing], [true, 'both', true]);
    lab.change({ view: 'a', side: 'a' });
    await tap();
    should('with one side it shows the other', [state.view, state.side], ['b', 'b']);
  },
  async 'every method'() {
    const { run, should } = hand;
    for (const motion of ['Slide', 'Spin', 'By hand']) {
      hand.press(motion);
      await run(1);
      const rows = [...document.querySelectorAll('aside [aria-label=Method] button')].filter((row) => row.checkVisibility());
      should(`${motion} has methods`, rows.length > 5, true);
      for (const row of rows) {
        row.click();
        await run(0.1);
        should(`${motion}, ${row.textContent} is picked`, row.ariaChecked, 'true');
      }
    }
    hand.press('Slide');
    const guest = [...document.querySelectorAll('aside [aria-label=Method] button')].find((row) => row.textContent.startsWith('Just enough, crisp'));
    guest.click();
    hand.press('Spin');
    lab.change({ speed: 700 }); // where it would be the sharpest
    await run(1);
    should('one of another motion stays while it is picked', [guest.checkVisibility(), guest.ariaChecked], [true, 'true']);
    should('and has no star', [guest, guest.parentNode].map((it) => it.querySelectorAll('i').length), [0, 2]);
  },
  async 'a slider that can do nothing'() {
    const { run, should, press, state = lab.state } = hand;
    await run(1);
    press('More');
    const of = (name) => {
      const input = document.querySelector(`aside input[aria-label="${name}"]`);
      return [input.disabled, input.closest('label').querySelector('output').textContent];
    };
    const shows = (...all) => should(all.join(), ['Blur', 'Past the dot', 'Gap', 'Sharp on top'].map((name) => of(name)[1]), all);
    const set = (patch) => lab.change({ b: { ...state.b, ...patch } });
    shows('1 frame', '0%', '0 px', '0%');
    set({ blur: 0 });
    shows('0 frames', 'needs blur', 'needs blur', 'needs blur');
    set({ blur: 1, follow: 1 }); // all of a slide goes with the dot
    shows('none passes', '100%', 'none passes', 'none passes');
    set({ blur: 0 });
    shows('none passes', '100%', 'needs blur', 'needs blur');
    lab.change({ dot: 'stays' });
    should('for a dot that stays', of('Past the dot'), [true, 'dot stays']);
    lab.change({ kind: 'hand' });
    should('By hand', of('Direction'), [true, 'by hand']);
  },
  async 'what is pressed stays under the hand'() {
    const { run, should, find, press } = hand;
    await run(1);
    if (document.body.classList.contains('bare')) press('Settings');
    const moved = [];
    async function pressed(it, what) {
      it.scrollIntoView({ block: 'nearest' });
      const { top } = it.getBoundingClientRect();
      const gone = () => Math.round(it.getBoundingClientRect().top - top);
      it.click();
      const first = gone();
      await run(0.7);
      if (first || gone()) moved.push(`${what} by ${first} and then ${gone()} px`);
    }
    const rows = () => [...document.querySelectorAll('aside [aria-label=Method] button')].filter((row) => row.checkVisibility());
    for (const motion of ['Slide', 'Spin', 'Slide', 'By hand', 'Spin']) {
      press(motion);
      await run(0.7);
      for (const name of ['∗642', 'Lines', '∗632', 'Jets', '60 fps', '120 fps']) await pressed(find(name), `${motion}, ${name}`);
      for (const row of rows()) if (row.checkVisibility()) await pressed(row, `${motion}, ${row.textContent}`);
    }
    should('moved', moved, []);
  },
  async 'each motion has its own speed'() {
    const { run, should, press, state = lab.state } = hand;
    await run(1);
    const now = () => [state.speed, state.angle];
    const { speed } = state;
    lab.change({ angle: 90 });
    press('Spin');
    const first = now();
    should('a wheel begins clockwise, with half a turn a second', first, [+(Math.PI * 0.6 * lab.live.look().rim).toPrecision(3), 0]);
    lab.change({ speed: 3000, angle: 180 });
    press('Slide');
    should('a slide has its own', now(), [speed, 90]);
    press('Spin');
    should('and so has a wheel', now(), [3000, 180]);
    press('Start over');
    should('from the start', now(), [speed, 0]);
    press('Spin');
    should('also for the wheel', now(), first);
  },
  'a hint until the first touch': [
    async () => {
      const { run, refresh, should, text, pointer } = hand;
      await run(1);
      should('at first', text('.hint'), 'Follow a white dot. Tap the picture to swap A and B');
      pointer('pointerdown', [300, 200]);
      await refresh(4);
      pointer('pointerup', [300, 200]);
      await run(0.2);
      should('after a tap', document.querySelector('.hint').checkVisibility(), false);
    },
    async () => {
      const { run, should, text, press } = hand;
      await run(1);
      should('at the next visit', document.querySelector('.hint').checkVisibility(), false);
      press('By hand');
      await run(0.2);
      should('By hand', text('.hint'), 'Drag the picture, or throw it');
      for (let i = 0; i < 60; i++) {
        if (i < 30) hand.scroll(-20, 0, 4);
        await hand.refresh();
      }
      should('after a scroll', document.querySelector('.hint').checkVisibility(), false);
    },
  ],
  'a notice': [
    async () => {
      const { run, should, find, press } = hand;
      const notice = document.querySelector('.notice');
      await run(1);
      should('none for 60 fps', notice.checkVisibility(), false);
      lab.change({ b: { ...lab.state.b, rate: 120 } });
      await run(1);
      const close = find('Close');
      should('one for 120', [notice.checkVisibility(), notice.textContent.includes('60')], [true, true]);
      lab.change({ speed: 900 });
      await run(0.5);
      should('its keys are not made anew', find('Close') === close, true);
      press('Close');
      should('closed', notice.checkVisibility(), false);
    },
    async () => {
      await hand.run(1);
      hand.should('at the next visit', [lab.state.b.rate, document.querySelector('.notice').checkVisibility()], [120, false]);
    },
  ],
  async 'a word on everything'() {
    const { run, should, press, state = lab.state } = hand;
    const [panel, note] = ['aside', 'aside .note'].map((it) => document.querySelector(it));
    const long = new Set();
    const read = () => note.scrollHeight > note.clientHeight && long.add(note.textContent);
    const point = (type, it) => it.dispatchEvent(new PointerEvent(type, { bubbles: type !== 'pointerleave', pointerType: 'mouse' }));
    await run(1);
    press('More');
    const link = panel.querySelector('a.button[target]:not(.icon)');
    for (const [motion, ...mine] of [['Slide'], ['Spin'], ['By hand'], ['Slide', [480, 6], [1920, 6]]]) {
      press(motion);
      for (const speed of [700, 9600]) {
        lab.change({ speed, mine });
        await run(1);
        for (const it of panel.querySelectorAll('[data-says]'))
          if (it.checkVisibility()) {
            point('pointerover', it);
            read();
          }
        point('pointerleave', panel);
        for (const rate of [60, 120])
          for (const row of panel.querySelectorAll('[aria-label=Method] button')) {
            if (!row.checkVisibility()) continue;
            lab.change({ [state.side]: { ...state[state.side], rate } });
            row.click();
            await run(0.1);
            read();
            point('pointerover', link);
            read();
            point('pointerleave', panel);
          }
      }
    }
    // One that is only for slides is still there on a wheel.
    press('Slide');
    [...panel.querySelectorAll('[aria-label=Method] button')].find((row) => row.textContent.startsWith('Just enough, crisp')).click();
    press('Spin');
    await run(1);
    read();
    should('too long for its two lines', [...long], []);
    // The pointer is still on what it has pressed.
    lab.change({ kind: 'spin', speed: 900, mine: [], b: { ...state.b, rate: 60, blur: 1 } });
    const enough = [...panel.querySelectorAll('[aria-label=Method] button')].find((row) => row.textContent.startsWith('Just enough'));
    enough.click();
    point('pointerover', enough);
    await run(1);
    should('the row that is picked says how it does here', note.textContent.startsWith('Even 2 frames leave ghosts'), true);
  },
  async 'the map'() {
    const { run, should, near, state = lab.state } = hand;
    await run(1);
    const map = document.querySelector('aside .pad');
    map.scrollIntoView({ block: 'center' });
    const box = map.getBoundingClientRect();
    const at = (x, y) => [box.left + x * box.width, box.top + y * box.height];
    const now = () => [state.speed, state.b.blur];
    let before = now();
    await mouse('move', ...at(0.4, 0.5));
    should('a mouse over it changes nothing', now(), before);
    await mouse('down');
    for (const [x, y] of [[0.5, 0.4], [0.7, 0.3], [0.6, 0.6]]) { // prettier-ignore
      await mouse('move', ...at(x, y));
      await run(0.2);
      const mark = map.querySelector('.side.b circle').getBoundingClientRect();
      near('the mark is under it, across', mark.left + mark.width / 2, at(x, y)[0], 3);
      near('and up', mark.top + mark.height / 2, at(x, y)[1], 3);
    }
    await mouse('up');
    // A finger that only scrolls the panel.
    Object.assign(map, { setPointerCapture() {}, hasPointerCapture: () => true });
    const touch = (type, [clientX, clientY]) => map.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX, clientY }));
    before = now();
    touch('pointerdown', at(0.3, 0.4));
    should('a finger comes down', now(), before);
    touch('pointermove', at(0.3, 0.3));
    should('it moves', now().some((x, i) => x === before[i]), false);
    touch('pointercancel', at(0.3, 0.3));
    should('and it was a scroll', now(), before);
  },
  async 'a finger on the map'() {
    const { run, should, press, state = lab.state } = hand;
    await run(1);
    press('Settings');
    const letter = document.querySelector('aside .pad .side.a text'); // which is made anew while the finger is on it
    letter.scrollIntoView({ block: 'center' });
    const { left, top, width, height } = letter.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    const { speed } = state;
    await touch('touchStart', x, y);
    for (let i = 1; i < 6; i++) {
      await touch('touchMove', x - 12 * i, y);
      await run(0.1);
    }
    await touch('touchEnd');
    await run(1);
    should('it moves the mark', state.speed < speed, true);
    should('and the address knows', new URLSearchParams(location.hash.slice(1)).get('v'), String(state.speed));
  },
  async 'a row at the foot of the panel'() {
    const { run, should, press } = hand;
    await run(1);
    press('Settings');
    const panel = document.querySelector('aside');
    const y = panel.getBoundingClientRect().bottom - 8;
    for (const by of [0, 40, 80]) {
      panel.scrollTop = by;
      await run(0.2);
      const row = document.elementFromPoint(150, y).closest('button');
      await touch('touchStart', 150, y);
      await run(0.07);
      await touch('touchEnd');
      await run(0.2);
      should(`a tap on ${row.textContent}`, [row.closest('[aria-label=Method]') !== null, row.ariaChecked], [true, 'true']);
    }
  },
  async 'a tap on a phone that hurries'() {
    const { run, should, find, screen, state = lab.state } = hand;
    await run(2);
    const { left, top, width, height } = find('Pause (Space)').getBoundingClientRect();
    await touch('touchStart', left + width / 2, top + height / 2);
    screen(120);
    await run(0.1);
    await touch('touchEnd');
    screen(60);
    await run(4);
    should('it stops', state.playing, false);
    should('and the address knows', new URLSearchParams(location.hash.slice(1)).get('play'), '0');
  },
  async 'a wheel after the finder'() {
    const { run, should, near, key, press, look, apart, state = lab.state } = hand;
    lab.change({ lines: true, view: 'b', kind: 'spin', dot: 'stays', playing: false });
    await run(1);
    const before = look();
    press('Find my numbers');
    await run(0.5);
    key('Escape');
    await run(1);
    should('it is the same wheel', [state.kind, state.playing], ['spin', false]);
    near('about the same hub', apart(before, look()), 0, 3);
  },
  async 'a wheel beside the panel'() {
    const { run, should, press } = hand;
    press('Spin');
    await run(1);
    const turn = () => lab.state.speed / lab.live.look().rim;
    const before = turn();
    press('Settings');
    await run(1);
    should('it turns as fast', turn(), before);
  },
  async 'a frame without a size at first'() {
    const { run, should, drawn } = hand;
    should('no word about it', document.querySelector('body > output').textContent, '');
    document.adoptedStyleSheets = [];
    await new Promise((go) => new ResizeObserver(go).observe(document.querySelector('canvas')));
    await run(1);
    should('then it has a picture', drawn(), true);
    should('and its numbers', document.querySelector('aside [aria-label=Method] button').children[1].textContent !== '', true);
  },
  async 'a copied link'() {
    const { run, should, press, text } = hand;
    await run(1);
    let copied;
    const copy = async (how) => {
      Object.defineProperty(navigator, 'clipboard', { value: how, configurable: true });
      copied = undefined;
      press('Copy link');
      await run(0.1);
      return [copied === lab.link(true), text('aside .note')];
    };
    document.execCommand = () => ((copied = document.activeElement.value), true);
    should('as it should be', await copy({ writeText: async (link) => void (copied = link) }), [true, 'Copied. It opens this view.']);
    should('in a frame, or over plain http', await copy(undefined), [true, 'Copied. It opens this view.']);
    document.execCommand = () => false;
    should('where that does not work either', (await copy(undefined))[1].startsWith('The browser does not let the page copy.'), true);
  },
  async 'More'() {
    const { run, should, press } = hand;
    await run(1);
    if (document.body.classList.contains('bare')) press('Settings');
    press('More');
    await run(0.2);
    for (const name of ['Gap', 'Sharp on top', 'Direction']) {
      const { left, top, width, height } = document.querySelector(`aside input[aria-label="${name}"]`).getBoundingClientRect();
      should(name, document.elementFromPoint(left + width / 2, top + height / 2).ariaLabel, name);
    }
  },
  async 'a pause'() {
    const { run, should, near, key, look, apart, steps, text } = hand;
    const none = { a: { ...lab.state.a, rate: 60, blur: 0 }, b: { ...lab.state.b, rate: 120, blur: 0 } };
    lab.change({ ...none, dot: 'stays', lines: true, view: 'a' });
    await run(2);
    const [step] = (await steps(4)).filter(Boolean);
    near('a step', step, lab.state.speed / 60, 0.3);
    // Right after a picture, and half way to the next one.
    for (const late of [0, 1]) {
      await steps(late);
      key('Space');
      const after = await steps(12);
      near('it never goes back', Math.min(...after), 0, 0.2);
      near('nor on by more than a step', Math.max(...after), step / 2, step / 2 + 0.3);
      await run(2);
      key('Space');
      await run(1);
      should('no skips from it', text('#meter'), '120 Hz · 0 skips');
      await steps(4);
    }
    key('Space');
    const seen = [];
    for (const view of ['both', 'a', 'b']) {
      lab.change({ view });
      await run(0.1);
      seen.push(look());
    }
    near('A and B in the same place', apart(seen[1], seen[2]), 0, 3);
    near('and so are the halves', apart(seen[0], seen[1]), 0, 3);
  },
  async 'a drag, a throw and a catch'() {
    const { run, should, near, steps, pointer, state = lab.state } = hand;
    lab.change({ kind: 'hand', lines: true, view: 'b', b: { ...state.b, rate: 120, blur: 0 } });
    await run(1);
    const leap = (all) => Math.max(...all.map((step) => Math.abs(step - 12)));
    let x = 200;
    pointer('pointerdown', [x, 330]);
    const drag = await steps(40, () => pointer('pointermove', [(x += 12), 330], { late: 4 }));
    near('it stays under the hand', leap(drag.slice(3)), 0, 1);
    pointer('pointerup', [x, 330], { late: 5 });
    const flight = await steps(30);
    near('it goes on as it was let go', leap(flight), 0, 1);
    near('Speed', state.speed, 1440, 30);
    should('Direction', [state.angle, state.playing], [0, true]);
    pointer('pointerdown', [400, 330]);
    const caught = await steps(40);
    near('it stops', Math.max(...caught.slice(1).map(Math.abs)), 0, 0.2);
    near('without a leap', Math.min(...caught), 0, 0.2);
    pointer('pointerup', [400, 330]);
    await run(0.3);
    near('and Speed stays', state.speed, 1440, 30);
    should('still', state.playing, false);
    let y = 150;
    pointer('pointerdown', [400, y]);
    for (let i = 0; i < 70; i++) {
      if (i < 40) pointer('pointermove', [400, (y += 8)], { late: 4 });
      await hand.refresh();
    }
    pointer('pointerup', [400, y]);
    await run(0.3);
    should('Play and Eye view go the way that a hand went before it stopped', [state.angle, state.playing], [270, false]);
    // A side of 120 fps beside one of 60.
    lab.change({ view: 'both', a: { ...state.b, rate: 60 } });
    const under = [400, 470, 540];
    x = 200;
    pointer('pointerdown', [x, 330]);
    const both = await steps(40, () => pointer('pointermove', [(x += 12), 330], { late: 4 }), under);
    pointer('pointerup', [x, 330], { late: 5 });
    both.push(...(await steps(20, undefined, under)));
    near('with both sides B does not leap either', leap(both.slice(3)), 0, 1);
  },
  async 'a scroll into a flight'() {
    const { run, refresh, should, near, steps, pointer, scroll, key, state = lab.state } = hand;
    lab.change({ kind: 'hand', lines: true, view: 'b', b: { ...state.b, rate: 120, blur: 0 } });
    await run(1);
    async function thrown() {
      pointer('pointerdown', [200, 330]);
      for (let i = 1; i < 25; i++) {
        pointer('pointermove', [200 + 9 * i, 330], { late: 4 });
        await refresh();
      }
      pointer('pointerup', [416, 330], { late: 5 });
      await run(0.3);
    }
    /** Two fingers go the other way, and the Mac lets that run out. */
    async function flick(then = () => {}) {
      for (let i = 0, by = 18; by > 0.5; i++) {
        scroll(Math.round(by), 0, 4);
        if (i === 40) then();
        if (i > 16) by *= 0.965;
        await refresh();
      }
      await run(1);
    }
    await thrown();
    should('it flies', state.playing, true);
    await flick();
    near('it comes to rest', Math.max(...(await steps(20)).map(Math.abs)), 0, 0.2);
    should('for good', state.playing, false);
    await flick(() => key('Space'));
    should('Play within a scroll goes on after it', state.playing, true);
  },
  async 'a hand on a disc'() {
    const { run, refresh, near, pointer, dots } = hand;
    lab.change({ sig: '*642', kind: 'hand' });
    await run(1);
    const [cx, cy, radius] = lab.live.look().lens;
    const middle = () => dots().sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy))[0];
    /** How far the dot in the middle goes in each of some refreshes, but for those in which another takes its place. */
    async function pace(n, act = () => {}) {
      const all = [];
      let last = middle();
      while (n-- > 0) {
        act();
        await refresh();
        const now = middle();
        all.push(Math.hypot(now[0] - last[0], now[1] - last[1]));
        last = now;
      }
      return all.sort((p, q) => p - q)[1];
    }
    let x = cx + radius / 2 - 120;
    pointer('pointerdown', [x, cy]);
    const pull = () => pointer('pointermove', [(x += 10), cy], { late: 4 });
    await pace(8, pull);
    const before = await pace(4, pull);
    pointer('pointerup', [x, cy], { late: 5 });
    await refresh();
    near('let go half way to the rim it goes on as fast', (await pace(4)) / before, 1, 0.1);
  },
  async 'a dot to follow'() {
    const { run, refresh, should, screen, dots, drawn, press, state = lab.state } = hand;
    press('Settings'); // the picture is so wide then that the dots go beyond the rim of the disc
    await run(0.5);
    const [w, h] = lab.live.look().size;
    const isSeen = () => dots().some(([x, y, strength]) => strength > 0.05 && x > 0 && y > 0 && x < w && y < h);
    function zoom(to) {
      state.zoom = to;
      lab.live.fit();
    }
    lab.change({ sig: '*642' });
    let lost = 0;
    for (const from of [3, 4, 8])
      for (let i = 0; i < 6; i++) {
        zoom(from);
        lab.change({ playing: true });
        await run(0.35);
        lab.change({ playing: false });
        await refresh(3);
        zoom(1);
        await refresh(3);
        lost += !isSeen();
      }
    should('times without one after a zoom out', lost, 0);
    lab.change({ playing: true });
    lost = 0;
    for (const angle of [0, 90])
      for (const to of [1, 4, 8]) {
        zoom(to);
        lab.change({ angle });
        for (let i = 0; i < 120; i++) {
          await refresh();
          lost += !isSeen();
        }
      }
    should('refreshes without one in a zoom in', lost, 0);
    const { speed } = state;
    lost = 0;
    for (const to of [1, 0.5, 0.25]) {
      zoom(to);
      lab.change({ speed: 24000 });
      await run(1);
      lab.change({ speed });
      await run(0.5);
      lost += !isSeen();
    }
    should('times without one after the greatest speed', lost, 0);
    // The page has had something else to do for a quarter of a second, in which the pattern would go by 20 radii.
    const { unit, lens } = lab.live.look();
    lab.change({ speed: 80 * unit });
    let black = 0;
    for (let angle = 0; angle < 360; angle += 15) {
      lab.change({ angle });
      screen(4);
      await refresh();
      screen(120);
      await run(0.1);
      black += !drawn([Math.round(lens[1])]);
    }
    should('black pictures after a long wait', black, 0);
  },
  async 'a side that was hidden'() {
    const { run, refresh, near, look, apart, pointer, state = lab.state } = hand;
    lab.change({ kind: 'hand', lines: true, view: 'b', a: { ...state.b, rate: 60, blur: 1 } });
    await run(1);
    pointer('pointerdown', [200, 330]);
    for (let i = 1; i <= 60; i++) {
      if (i <= 40) pointer('pointermove', [200 + 9 * i, 330], { late: 4 });
      await refresh();
    }
    pointer('pointerup', [560, 330]);
    await run(0.3);
    lab.change({ view: 'a' });
    await refresh();
    const first = look();
    await run(1);
    near('it begins as sharp as it is then', apart(first, look()), 0, 3);
  },
  async 'a frame that Safari begins late'() {
    const { run, refresh, should, screen, drawn, pointer, press, state = lab.state } = hand;
    press('By hand');
    await run(1);
    pointer('pointerdown', [200, 330]);
    for (let i = 1; i <= 80; i++) {
      // It begins nine tenths of a refresh late, and the next one as soon as the page is free.
      screen({ 30: 120 / 1.9, 31: 1000 / 3 }[i] ?? 120);
      if (i <= 60) pointer('pointermove', [200 + 5 * i, 330]);
      await refresh();
    }
    pointer('pointerup', [500, 330]);
    await run(0.5);
    should('Direction', state.angle, 0);
    should('there is a picture', drawn(), true);
  },
  async 'a hand on a slide'() {
    const { run, should, near, steps, pointer, scroll, key, press, state = lab.state } = hand;
    const now = () => [state.speed, state.angle, state.playing];
    lab.change({ lines: true, dot: 'stays', view: 'a', a: { ...state.a, rate: 60, blur: 0 } });
    await run(1);
    const before = now();
    const step = state.speed / 60;
    /** What the picture does while a mouse takes it, goes on a bit to the right and stops. */
    async function taken() {
      pointer('pointerdown', [300, 330]);
      for (let i = 1; i < 5; i++) pointer('pointermove', [300 + 2 * i, 330], { late: i });
      const all = await steps(20);
      pointer('pointerup', [308, 330]);
      return all;
    }
    const held = await taken();
    near('it stops under the hand', Math.max(...held.slice(4).map(Math.abs)), 0, 0.2);
    near('and never goes back', Math.min(...held), 0, 0.2);
    const on = await steps(20);
    near('let go it goes on without a leap', Math.max(...on), step, 0.5);
    near('nor back', Math.min(...on), 0, 0.2);
    should('at the speed that was set', now(), before);
    for (let i = 0; i < 40; i++) await steps(1, () => scroll(i < 20 ? 3 : 0, 0, 4));
    await run(1);
    should('and so after a small scroll', now(), before);
    key('Space');
    await run(0.5);
    await steps(2);
    near('taken from a pause it does not go back', Math.min(...(await taken())), 0, 0.2);
    key('Space');
    await run(1);
    await steps(2);
    press('By hand');
    const stops = await steps(12);
    near('By hand it stops without going back', Math.min(...stops), 0, 0.2);
    near('nor on by more than a step', Math.max(...stops), step / 2, step / 2 + 0.3);
    press('Slide');
    await run(1);
    let x = 200;
    pointer('pointerdown', [x, 330]);
    await steps(30, () => pointer('pointermove', [(x += 10), 330], { late: 4 }));
    pointer('pointerup', [x, 330], { late: 5 });
    near('thrown it goes on without a leap', Math.max(...(await steps(20))), 20, 1);
    near('and that is the speed now', state.speed, 1200, 30);
  },
  async 'two fingers'() {
    const { run, refresh, should, near, look, apart, pointer, state = lab.state } = hand;
    await run(1);
    const before = [state.speed, state.angle, state.playing, state.swap];
    const [still, other] = [{ pointerType: 'touch' }, { pointerType: 'touch', id: 2 }];
    pointer('pointerdown', [300, 300], still);
    pointer('pointerdown', [400, 300], other);
    for (let i = 1; i <= 60; i++) {
      pointer('pointermove', [400 + 3 * i, 300], other);
      await refresh();
    }
    pointer('pointerup', [580, 300], other);
    pointer('pointerup', [300, 300], still);
    await run(0.5);
    near('they change the size', state.zoom, 2.8, 0.01);
    should('and nothing else', [state.speed, state.angle, state.playing, state.swap], before);
    hand.press('By hand');
    pointer('pointerdown', [300, 300], still);
    pointer('pointerdown', [580, 300], other);
    for (let i = 1; i <= 60; i++) {
      pointer('pointermove', [580 - 3 * i, 300], other);
      await refresh();
    }
    pointer('pointerup', [400, 300], other);
    pointer('pointerup', [300, 300], still);
    await run(0.5);
    near('and back By hand', state.zoom, 1, 0.01);
    should('where that is no way to go', [state.speed, state.angle, state.swap], [before[0], before[1], before[3]]);
    lab.change({ kind: 'spin', lines: true, playing: false });
    await run(1);
    const [cx, cy] = lab.live.look().lens;
    const wheel = look();
    // Their middle goes round the hub by a quarter of a turn, close to it, while they part, and stays there on the way back.
    const at = (angle, half) => [-half, half].map((x) => [cx + 5 * Math.cos(angle) + x, cy + 5 * Math.sin(angle)]);
    const go = (angle, half) => at(angle, half).forEach((place, i) => pointer('pointermove', place, [still, other][i]));
    at(0, 50).forEach((place, i) => pointer('pointerdown', place, [still, other][i]));
    for (let i = 1; i <= 60; i++) {
      go((Math.min(1, i / 30) * Math.PI) / 2, 50 + (i < 30 ? i : 60 - i));
      await refresh();
    }
    at(Math.PI / 2, 50).forEach((place, i) => pointer('pointerup', place, [still, other][i]));
    await run(0.5);
    near('nor do they turn a wheel', apart(wheel, look()), 0, 3);
  },
  async 'a hand on the wheel'() {
    const { run, steps, should, near, pointer, press, state = lab.state } = hand;
    press('Spin');
    await run(1);
    const before = state.speed;
    const [cx, cy, rim] = [...lab.live.look().lens.slice(0, 2), lab.live.look().rim];
    /** Half a turn a second, near the hub, for half a second. */
    const at = (t) => [cx + 0.2 * rim * Math.cos(Math.PI * t), cy + 0.2 * rim * Math.sin(Math.PI * t)];
    let i = 0;
    pointer('pointerdown', at(0));
    await steps(60, () => pointer('pointermove', at(++i / 120), { late: 4 }));
    should('Speed stays while it turns by hand', state.speed, before);
    pointer('pointerup', at(i / 120), { late: 5 });
    await run(0.2);
    near('and a throw sets that of the dot', state.speed / (Math.PI * 0.6 * rim), 1, 0.05);
    for (const beside of [0, 5]) {
      pointer('pointerdown', [cx - 200, cy + beside]);
      for (let i = 1; i <= 20; i++) {
        pointer('pointermove', [cx - 200 + 10 * i, cy + beside], { late: 4 });
        await hand.refresh();
      }
      pointer('pointerup', [cx, cy + beside], { late: 5 });
      await run(0.2);
      should(`let go ${beside} px beside the hub it has some speed`, state.speed >= 30 && state.speed < 4000, true);
      should('and there is a picture', hand.drawn(), true);
    }
  },
  async 'a tap in Eye view'() {
    const { run, refresh, should, pointer, press, state = lab.state } = hand;
    for (const motion of ['Slide', 'Spin', 'By hand']) {
      press(motion);
      lab.change({ eye: true, swap: false });
      await run(0.5);
      pointer('pointerdown', [300, 200]);
      await refresh(4);
      pointer('pointerup', [300, 200]);
      await run(0.2);
      should(`${motion}: it only swaps the sides`, [state.eye, state.swap], [true, true]);
    }
  },
  async 'a scroll on a trackpad'() {
    const { run, should, near, steps, scroll, text, state = lab.state } = hand;
    lab.change({ kind: 'hand', lines: true, view: 'b', b: { ...state.b, rate: 120, blur: 0 } });
    await run(1);
    const total = (all) => all.reduce((sum, step) => sum + step, 0);
    let by = 30;
    const quick = await steps(40, () => scroll(-by, 0, 4));
    near('it goes with the fingers', Math.max(...quick.slice(3).map((step) => Math.abs(step - 30))), 0, 1);
    const slower = await steps(60, () => scroll(-Math.round((by *= 0.93)), 0, 4)); // the Mac goes on by itself
    const rest = await steps(20);
    near('and comes to rest', Math.max(...rest.slice(2).map(Math.abs)), 0, 0.2);
    near('without going back', Math.min(...slower, ...rest), 0, 0.2);
    const all = Array.from({ length: 60 }, (_, i) => Math.round(30 * 0.93 ** (i + 1)));
    near('as far as they went', total([...quick, ...slower, ...rest]), 1200 + total(all), 6);
    should('the counter', text('#meter'), '120 Hz · 0 skips');
    for (let i = 0; i < 60; i++) {
      if (i < 30) scroll(0, -20, 4);
      await hand.refresh();
    }
    should('Play and Eye view go the way of the last one', state.angle, 270);
    lab.change({ kind: 'slide', angle: 0 });
    lab.change({ kind: 'hand' });
    for (let i = 0; i < 30; i++) {
      scroll(0, -20, 4);
      await hand.refresh();
    }
    lab.change({ kind: 'slide' });
    await run(1);
    should('but a slide goes its own', state.angle, 0);
  },
  async 'another screen'() {
    const { run, refresh, should, near, screen, text, state = lab.state } = hand;
    await run(4);
    screen(60);
    let most = 0;
    for (let i = 0; i < 90; i++) {
      await refresh();
      most = Math.max(most, parseInt(text('#meter').split('· ')[1]));
    }
    near('skips for a moment', most, 0, 4);
    should('the counter', text('#meter'), '60 of 120 Hz · 0 skips');
    should('side B', [state.b.rate, state.b.blur], [120, 1]);
  },
  async 'just enough on a slower screen'() {
    const { run, should, near, look, apart, state = lab.state } = hand;
    lab.change({ view: 'b', side: 'b', dot: 'stays' });
    await run(1);
    lab.change({ playing: false });
    const seen = [60, 120].map(async (rate, i) => {
      await run(3 * i); // one after the other
      lab.change({ b: { ...state.b, rate, blur: 'least' } });
      await run(2.5);
      return [look(), lab.used.b.blur];
    });
    const [[slow, more], [fast, less]] = await Promise.all(seen);
    near('the picture has what 60 fps needs', apart(slow, fast), 0, 3);
    should('and the numbers are for 120', less < more - 0.1, true);
    should('one alone needs no rate', hand.text('.tag.b'), 'BJust enough');
    lab.change({ eye: true });
    should('Eye view is named by what it shows', hand.text('.tag.b'), 'B120 fps · Just enough');
  },
  async 'a phone that hurries under a finger'() {
    const { run, refresh, should, screen, drawn, pointer, text, state = lab.state } = hand;
    const touch = { pointerType: 'touch' };
    await run(2);
    const before = JSON.stringify([state.a, state.b]);
    lab.change({ kind: 'hand' });
    // It throws the pattern, lets it go at rest, and only touches it.
    for (const [moves, rests] of [[60, 0], [60, 12], [0, 18]]) { // prettier-ignore
      pointer('pointerdown', [220, 150], touch);
      for (let i = 1; i <= moves + rests; i++) {
        if (i === 3) screen(120);
        if (i <= moves) pointer('pointermove', [220, 150 + 5 * i], touch);
        await refresh();
      }
      pointer('pointerup', [220, 150 + 5 * moves], touch);
      screen(60);
      await run(2);
      should(`Direction after ${moves} moves and ${rests} refreshes at rest`, state.angle, 270);
      should('there is a picture', drawn(), true);
    }
    should('the sides', JSON.stringify([state.a, state.b]), before);
    should('the size', text('#meter').includes('size'), false);
  },
  async 'a key under a finger'() {
    const { run, should, find, finger, screen, state = lab.state } = hand;
    lab.change({ view: 'a', side: 'a', a: { ...state.a, rate: 120, blur: 1 } });
    await run(2);
    hand.press('Settings');
    for (const [name, pressed] of [['Close', () => !find('Close')], ['30 fps', () => state.a.rate === 30]]) {
      const key = find(name);
      finger(true);
      screen(120);
      await run(0.4);
      should(`${name} is still there`, key.checkVisibility(), true);
      key.click();
      finger(false);
      screen(60);
      await run(0.1);
      should(`${name} does what it says`, pressed(), true);
      await run(4);
      should(`${name} has done it for good`, pressed(), true);
    }
  },
  async 'the names on a phone'() {
    const { run, should, press, state = lab.state } = hand;
    const box = (it) => (typeof it === 'string' ? document.querySelector(it) : it).getBoundingClientRect();
    const meet = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    const inside = (p, q) => p.left >= q.left && p.right <= q.right && p.top >= q.top && p.bottom <= q.bottom;
    const rows = () => [...document.querySelectorAll('aside [aria-label=Method] button')].filter((row) => !row.hidden);
    await run(1);
    for (const open of [false, true]) {
      if (open === document.body.classList.contains('bare')) press('Settings');
      for (const kind of ['slide', 'spin', 'hand']) {
        lab.change({ kind });
        await run(0.1);
        // Each method on both sides, as the panel writes it, and at last the two that a visit begins with.
        const { a, b } = state;
        const all = [...rows().map((row) => (row.click(), state[state.side])).map((it) => [it, it]), [a, b]];
        for (const [a, b] of all)
          for (const angle of kind === 'slide' ? [0, 45, 90, 180, 270, 315] : [0])
            for (const [view, swap] of [['both', false], ['both', true], ['a', false]]) { // prettier-ignore
              lab.change({ a, b, angle, swap, view });
              const where = `${kind} ${angle}°${swap ? ', swapped' : ''}${view === 'a' ? ', one side' : ''}${open ? ', with the panel' : ''}: ${['.tag.a', '.tag.b'].map(hand.text)}`;
              const [picture, p, q, meter] = ['canvas', '.tag.a', '.tag.b', '#meter'].map(box);
              should(`${where}: free of each other`, [meet(p, q), meet(p, meter), meet(q, meter)], [false, false, false]);
              should(`${where}: on the picture`, [p, q, meter].map((it) => inside(it, picture)), [true, true, true]);
              const [cx, cy, r] = [...lab.live.look().lens.slice(0, 2), lab.live.meet()[2]];
              if (view !== 'both' || !r) continue;
              // The dot goes round where the two sides meet.
              const [inner, outer] = swap ? [q, p] : [p, q];
              const far = ({ left, right, top, bottom }) => [left, right].flatMap((x) => [top, bottom].map((y) => Math.hypot(x - picture.left - cx, y - picture.top - cy)));
              should(`${where}: free of the dot`, [Math.max(...far(inner)) < r, Math.min(...far(outer)) > r + 6], [true, true]);
            }
        lab.change({ a, b });
      }
    }
    for (const row of rows()) {
      row.scrollIntoView({ block: 'center' });
      const head = document.querySelector('aside .head');
      const { left, top } = box(head);
      should(`the head over ${row.textContent}`, [inside(box(head), box('aside')), head.contains(document.elementFromPoint(left + 20, top + 20))], [true, true]);
    }
  },
  async 'room for a finger'() {
    const { run, should, press } = hand;
    const small = [];
    function look(where) {
      for (const it of document.querySelectorAll('button, a.button, input')) {
        if (!it.checkVisibility() || getComputedStyle(it).pointerEvents === 'none') continue;
        const { width, height } = it.getBoundingClientRect();
        const more = it.id === 'meter' ? 16 : 0; // it takes a press beside it too
        if (Math.min(width, height) + more < 43.9) small.push(`${where}, ${it.ariaLabel || it.textContent}: ${Math.round(width)} by ${Math.round(height)}`);
      }
      if (document.documentElement.scrollWidth > innerWidth) small.push(`${where}, the page is wider than its window`);
    }
    await run(1);
    lab.change({ mine: [[480, 6]] }); // which brings a key of its own
    for (const open of [false, true]) {
      if (open === document.body.classList.contains('bare')) press('Settings');
      if (open) press('More');
      for (const [view, kind] of [['both', 'slide'], ['a', 'spin']]) { // prettier-ignore
        lab.change({ view, kind });
        look(`${kind}${open ? ' with the panel' : ''}`);
      }
    }
    lab.find.start();
    look('the finder');
    should('too small', small, []);
  },
  async 'a surface that is not for here'() {
    const { run, should, text } = hand;
    await run(1);
    const why = 'The lab takes patterns of the plane and of the hyperbolic plane.';
    const heard = new Promise((go) => addEventListener('hashchange', go, { once: true }));
    location.hash = '#k=235&v=700';
    await heard;
    should('it says why, and keeps the rest', [text('body > output'), lab.state.sig, lab.state.speed], [why, '*632', 700]);
    await run(11);
    should('for a while', text('body > output'), '');
  },
  async 'a card that is too slow'() {
    const { run, should, near, press, text } = hand;
    const size = () => parseInt(text('#meter').split(' · ')[2] ?? 100);
    await run(8);
    near('the size', size(), 77, 8);
    press(text('#meter'));
    should('and after a press', size(), 100);
  },
  async 'Find my numbers'() {
    const { run, refresh, should, near, key, press, state = lab.state } = hand;
    await run(1);
    const now = () => [state.kind, state.speed, state.view, state.dot, state.playing];
    for (const b of [state.b, { ...state.b, follow: 'most' }]) {
      if (b !== state.b) lab.change({ b });
      const all = JSON.stringify(state);
      press('Find my numbers');
      await run(0.5);
      key('Escape');
      should('Escape puts all back', JSON.stringify(state), all);
    }
    const before = now();
    press('Find my numbers');
    for (let round = 0; round < 4; round++) {
      while (state.trial.up || state.trial.blur > 1.4) await refresh();
      key('Space');
      while (state.trial?.up && state.trial.blur < 1.6) await refresh();
      if (round < 3) key('Space');
    }
    // The last answer is a press on the picture that slides, as if to throw it.
    hand.pointer('pointerdown', [300, 200]);
    for (let x = 300; x < 400; x += 10) {
      hand.pointer('pointermove', [x, 200]);
      await refresh();
    }
    hand.pointer('pointerup', [390, 200]);
    await run(1);
    should('all is as before', now(), before);
    should('four numbers', state.mine.length, 4);
    should('that side goes by them', state[state.side].blur, 'least');
    near('to the blur that hid the ghosts', lab.used[state.side].blur, 1.5, 0.3);
    const note = document.querySelector('aside .note');
    should('and the panel says them in two lines', [/^At .* you needed/.test(note.textContent), note.scrollHeight > note.clientHeight], [true, false]);
  },
  'the address': [
    async () => {
      const { run, refresh, should } = hand;
      await run(1);
      let written = 0;
      const { replaceState } = history;
      history.replaceState = (...all) => (written++, replaceState.apply(history, all));
      const slider = document.querySelector('aside input[type=range]');
      for (let i = 0; i < 100; i++) {
        slider.value = 300 + 4 * i;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        await refresh();
      }
      should('written while a slider moves', written, 0);
      await run(1);
      should('and after it', written, 1);
      const { left, top, width, height } = slider.getBoundingClientRect();
      const at = (part) => [left + part * width, top + height / 2];
      const { speed } = lab.state;
      await mouse('move', ...at(0.7));
      await mouse('down');
      await mouse('move', ...at(0.4));
      await run(2);
      should('it moves with a mouse', lab.state.speed < speed, true);
      should('written while that holds it', written, 1);
      await mouse('up');
      await run(1);
      should('and once it is let go', written, 2);
      should('kept', localStorage.getItem('motion-blur-lab'), location.hash);
      sessionStorage.before = JSON.stringify(lab.state);
    },
    async () => {
      await hand.run(1);
      hand.should('after another load', lab.state, JSON.parse(sessionStorage.before));
    },
  ],
};
const again = (name, ...others) => others.forEach((other) => (walks[other] = walks[name]));
again('a card that is too slow', 'the same in Safari');
again('what is pressed stays under the hand', 'the same on an iPad', 'the same on a phone');
again('the names on a phone', 'the names on an iPad', 'the names on a laptop');
again('room for a finger', 'room for a finger on an iPad');
again('More', 'More on an iPad');
const phone = { size: [443, 771], hz: 60, userAgent: android, hasTouch: true, isMobile: true };
const pad = { size: [1376, 894], hasTouch: true, isMobile: true };
const setups = {
  'a first look at 60 Hz': { hz: 60 },
  'every method': { size: [1705, 1082] },
  'a notice': { hz: 60 },
  'just enough on a slower screen': { hz: 60 },
  'a phone that hurries under a finger': { ...phone, cost: 10 },
  'a key under a finger': phone,
  'a finger on the map': phone,
  'a row at the foot of the panel': phone,
  'a tap on a phone that hurries': phone,
  'a wheel beside the panel': { ...pad, size: [894, 1376] },
  'a frame without a size at first': { hidden: true, hash: '#b=bleast' },
  'the names on a phone': phone,
  'the names on an iPad': { ...pad, size: [894, 1376] },
  'the names on a laptop': { size: [1440, 789] },
  'room for a finger': phone,
  'room for a finger on an iPad': pad,
  'More on an iPad': pad,
  'what is pressed stays under the hand': { size: [1440, 789] },
  'the same on an iPad': pad,
  'the same on a phone': phone,
  'a dot to follow': { size: [1300, 520] },
  'a card that is too slow': { cost: 11 },
  'the same in Safari': { cost: 11, safari: true },
  'a frame that Safari begins late': { safari: true },
};
const odd = [
  '#',
  '#k=nothing',
  '#k=235',
  '#v=NaN&d=x&z=-3',
  '#a=r0_b9999_e-5&b=&view=c',
  '#mine=1-2-3_x&tc=zzz',
  '#%E0%A4%A',
  '#k=*642&tc=c2.0.0.1_t2.0.0.1&m=spin&eye=1&show=lines&view=b',
];

const { server, origin } = await servePage(readFileSync(file, 'utf8'));
const { chromium } = await loadPlaywright();
const args = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await chromium.launch({ headless: true, executablePath: resolveChromeBin(), args });
/** A page at an address, and what it says and asks for that it should not. */
async function open(hash, { size = [1100, 700], hz = 120, cost = 2, safari, hidden, ...how } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...how });
  await context.addInitScript(stand, { hz, cost, safari });
  if (hidden) {
    await context.addInitScript(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('html { display: none }');
      document.adoptedStyleSheets = [sheet];
    });
  }
  const page = await context.newPage();
  await page.exposeFunction('mouse', (what, ...at) => page.mouse[what](...at));
  const browserItself = await context.newCDPSession(page);
  const finger = (type, x, y) => browserItself.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await page.exposeFunction('touch', finger);
  const said = [];
  page.on('pageerror', (e) => said.push('an error: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && said.push('the console: ' + m.text()));
  page.on('request', (q) => q.url().startsWith(origin) || q.url().startsWith('data:') || said.push('it asks for ' + q.url()));
  await page.goto(origin + '/' + hash);
  return { page, said, close: () => context.close() };
}
let bad = 0;
function tell(name, wrong) {
  bad += wrong.length;
  console.log(wrong.length ? `✗ ${name}\n${wrong.map((it) => '    ' + it).join('\n')}` : '  ' + name);
}
const fault = (e) => [e.message.split('\n')[0]];
async function walk(name) {
  const { hash = '', ...setup } = setups[name] ?? {};
  const { page, said, close } = await open(hash, setup);
  const wrong = [];
  for (const [i, part] of [walks[name]].flat().entries()) {
    if (i) await page.reload();
    const steps = part.toString().replace(/^async\s*'[^']*'/, 'async function');
    wrong.push(...(await page.evaluate(`(${steps})().then(() => hand.wrong)`).catch(fault)));
  }
  tell(name, [...wrong, ...said]);
  await close();
}
async function addresses() {
  const wrong = [];
  for (const hash of odd) {
    const { page, said, close } = await open(hash);
    const seen = async () => {
      await hand.run(0.5);
      const { speed, angle, zoom } = lab.state;
      return speed > 0 && angle >= 0 && zoom > 0 && hand.drawn() ? [] : ['shows nothing'];
    };
    const it = await page.evaluate(seen).catch(fault);
    for (const what of [...it, ...said]) wrong.push(`${hash} ${what}`);
    await close();
  }
  tell('odd addresses', wrong);
}
const some = process.argv[3] ?? '';
await Promise.all([...Object.keys(walks).filter((name) => name.includes(some)).map(walk), 'odd addresses'.includes(some) && addresses()]);
console.log(bad ? bad + ' wrong' : 'All as it should be.');
await browser.close();
server.close();
process.exitCode = bad ? 1 : 0;
