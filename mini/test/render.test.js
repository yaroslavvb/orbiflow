// render.js, render/gpu.js, render/smear.js and the uniforms of every print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { compute } from '../compute.js';
import { I3, minus, mul, placeOf, spaces, times, total } from '../math.js';
import { prints } from '../prints.js';
import { renderer } from '../render.js';
import { lay, layout } from '../render/swatch.js';
import { update } from '../viewer/state.js';
import { close, load, sampleFor, stand } from './kit.js';
import { picture, screen } from './webgl.js';

test('every shader has a value for each uniform that it reads, and none that is too long', () => {
  const { canvas } = screen();
  const display = renderer(canvas, compute(), () => {});
  function show(hash, ...ways) {
    const state = load(hash);
    display.configure(state);
    for (const moving of ways) display.draw(picture(state, moving));
  }
  for (const chart of charts)
    for (const print of prints)
      show(`#k=${sampleFor(chart)}&chart=${chart.id}&print=${print.id}`, true, false);
  for (const tc of ['c8.0.0.1', 't2.0.0.1', 'c2.0.0.1_t2.0.0.r0'])
    for (const print of ['jets', 'clocks']) show(`#k=**&print=${print}&tc=${tc}`, true);
  // What a print knows of a surface can grow with its walls. The jets are counted.
  for (const sig of catalog)
    for (const print of prints) if (!print.create) show(`#k=${sig}&print=${print.id}`, false);
});

test('most surfaces find all programs of the jets built already', () => {
  const { canvas, live } = screen();
  const display = renderer(canvas, compute(), () => {});
  const built = catalog.map((sig) => {
    const { Program: known = 0 } = live();
    display.configure(load(`#k=${sig}&print=jets`));
    return live().Program - known;
  });
  assert.ok(built[0] > 10);
  assert.ok(built.filter((n) => !n).length > 0.6 * catalog.length, `${built}`);
});

test('no point lies beyond a wall to spare', () => {
  for (const sig of catalog) {
    const { glsl, sides, walls } = load('#k=' + sig).scene;
    assert.equal(sides.length, Number(glsl.match(/WALLS = (\d+)/)[1]), sig);
    assert.deepEqual(sides.slice(0, walls.length), walls);
    for (const { normal } of sides.slice(walls.length)) assert.deepEqual(normal, [0, 0, 0]);
  }
});

test('the passes of an exposure follow the first one, down to two pixels of the screen', () => {
  const { canvas, drawn } = screen();
  const display = renderer(canvas, compute(), () => {});
  const state = load('#k=*642&print=clocks');
  display.configure(state);
  const moving = picture(state);
  // The first picture also builds what a moving one needs: three passes more.
  display.draw({ ...moving, smear: () => [] });
  assert.equal(drawn(), 4);
  // One pass draws the picture. On this screen a CSS pixel has two.
  const [pass] = moving.smear(0.01);
  for (const count of [0, 1, 2, 5]) {
    const before = drawn();
    const smear = (close) => (assert.equal(close, 1), Array(count).fill(pass));
    display.draw({ ...moving, smear });
    assert.equal(drawn() - before, 1 + count);
  }
});

test('where copies get as small as you like a picture has a swatch, which keeps the mean of all', () => {
  const { canvas, drawn } = screen();
  const display = renderer(canvas, compute(), () => {});
  for (const chart of charts) {
    const state = load(`#k=${sampleFor(chart)}&chart=${chart.id}&print=clocks`);
    display.configure(state);
    display.draw(picture(state));
    const before = drawn();
    display.draw({ ...picture(state), smear: () => [] });
    assert.equal(drawn() - before, state.chart.swatch ? 2 : 1, chart.id);
    assert.equal(!!state.chart.swatch, chart.kind === 'E' && chart.id !== 'plane', chart.id);
  }
  for (const [repeat, inradius] of [
    [[4, 4], 0.586],
    [[5.264, 9.118], 0.556],
    [[48, 4], 0.5],
  ]) {
    const { width, height, size, lens } = layout(repeat, inradius);
    // Its sides halve to one, and a picture of it shows one repeat of the plane from corner to corner.
    for (const side of [width, height]) assert.equal(2 ** Math.round(Math.log2(side)), side);
    const fine = [width, height].every((n, i) => n === 1024 || n * inradius >= 24 * repeat[i]);
    assert.ok(fine && Math.max(width, height) <= 1024, `${width} ${height}`);
    close(times(1 / lens[2], size), repeat);
  }
});

test('a swatch lies still on the pattern while the view goes home over walls', () => {
  const { E } = spaces;
  for (const [sig, tc] of [
    ['632', ''],
    ['*632', ''],
    ['*442', ''],
    ['3*3', 'c2.1.0_t2.1.0'],
    ['o', 'c5.3.1_t3.0.1'],
  ]) {
    const state = load(`#k=${sig}&tc=${tc}&chart=proj&play=1`);
    const { eye, step } = stand(state);
    const { repeat } = state.chart.swatch;
    let [ground, last, crossed] = [I3, null, 0];
    for (let i = 0; i < 400; i++) {
      eye.transform((t) => E.slide(0.05 * t, i / 60), 'drag');
      const { pose, home } = step();
      ground = lay(ground, repeat, pose, home);
      assert.equal(E.hand(ground), pose.copy[3], sig);
      const place = placeOf(E.inverse(ground));
      assert.ok(
        repeat.every((d, k) => Math.abs(place[k]) <= 0.51 * d),
        `${sig} has it at ${place}`,
      );
      // From one picture to the next the model goes a short way over the swatch, but for whole repeats.
      const onto = mul(E.inverse(ground), pose.matrix);
      const gone = last ? minus(placeOf(onto), placeOf(last)) : [0, 0];
      const far = Math.hypot(...repeat.map((d, k) => gone[k] - d * Math.round(gone[k] / d)));
      const turned = last ? Math.hypot(...[0, 1, 3, 4].map((k) => onto[k] - last[k])) : 0;
      assert.ok(far < 0.2 && turned < 0.1, `${sig} leaps by ${far} and turns by ${turned}`);
      last = onto;
      if (home !== I3) crossed++;
    }
    assert.ok(crossed > 5, `${sig} crosses ${crossed} walls`);
  }
});

test('a picture that is on the screen already is not drawn again', () => {
  const { canvas, drawn } = screen();
  const display = renderer(canvas, compute(), () => {});
  function count(state, change = {}) {
    display.configure(state);
    const shot = { ...picture(state, false), delta: 0, active: false, ...change };
    return [1, 2, 3].map(() => {
      const [before, { work }] = [drawn(), shot];
      display.draw(shot);
      // The line of numbers goes on with the work of the picture that is there.
      if (drawn() === before && work) assert.equal(shot.work, work);
      return drawn() - before;
    });
  }
  const quotient = load('#k=*642&print=quotient');
  // The first picture of a chart also builds what a moving one needs.
  assert.deepEqual(count(quotient), [4, 0, 0]);
  const { uniforms, pose } = picture(quotient, false);
  for (const change of [
    { uniforms: { ...uniforms, highlight: 2 } },
    { pose: { ...pose, radius: 2 * pose.radius } },
    { size: [300, 200] },
  ])
    assert.deepEqual(count(quotient, change), [1, 0, 0]);
  assert.deepEqual(count(quotient, { active: true }), [1, 1, 1]);
  assert.deepEqual(count(quotient, { now: 5100 }), [1, 0, 0]);
  assert.deepEqual(count(quotient, { now: 5900 }), [0, 0, 0]);
  // Once a second it is, for a browser may lose it while the page is out of sight.
  assert.deepEqual(count(quotient, { now: 6000 }), [1, 0, 0]);
  assert.deepEqual(count(update(quotient, { chart: 'log' })), [4, 0, 0]);
  // A paused launch of the jets takes all of its steps in one picture, and then nothing is new.
  const [launch, ...rest] = count(load('#k=*642&tc=&print=jets'), { view: { paused: true } });
  assert.ok(launch > 100);
  assert.deepEqual(rest, [0, 0]);
});

test('a card that is too slow gets fewer pixels until there is another view', () => {
  const { canvas } = screen();
  const display = renderer(canvas, compute(), () => {});
  let state = load('#k=*642&print=clocks');
  let now = 0;
  // How wide the canvas is after so many late pictures, with a card that is through with each or not.
  function widthAfter(count, through) {
    while (count--) {
      const shot = { ...picture(state), size: [300, 200], now: (now += 1000 / 60) };
      if (through) display.poll();
      display.draw(shot);
      shot.lost = 1;
    }
    return canvas.width;
  }
  display.configure(state);
  assert.equal(widthAfter(200, true), 600);
  assert.deepEqual(
    [200, 200, 200].map((n) => widthAfter(n)),
    [420, 300, 300],
  );
  display.configure((state = update(state, { chart: 'log' })));
  assert.equal(widthAfter(200), 420);
});

test('a chart keeps the fluid, another assignment starts it again, and a bad shader changes nothing', () => {
  const { canvas, made, live } = screen();
  let changed;
  const display = renderer(canvas, compute(), () => (changed = true));
  // A program stays for the next view that has the same. All else goes with its view.
  const held = () => {
    const { Program, Shader, ...rest } = live();
    return rest;
  };
  // Whether the view changed, what was made for it, and how many programs, of two shaders each.
  const configure = (state) => {
    const [before, { Program: known = 0 }] = [made(), live()];
    changed = false;
    display.configure(state);
    const built = live().Program - known;
    return [changed, made() - before - 3 * built, built];
  };
  const jets = load('#k=*642&print=jets');
  const [, all, built] = configure(jets);
  assert.ok(built > 10);
  // The first picture makes the sheets between two passes. They stay with the page, take the size of
  // the canvas, and give back the last.
  const moving = picture(jets);
  display.draw(moving);
  const first = held();
  display.draw({ ...moving, size: [300, 200] });
  assert.deepEqual(held(), first);
  assert.deepEqual(configure({ ...jets, playing: true, rate: 4 }), [false, 0, 0]);
  const chart = update(jets, { chart: 'log' });
  assert.deepEqual(configure(chart), [true, 0, 2]);
  // Two inks have pages of their own, and so a neighbor lookup of their own.
  assert.deepEqual(configure(update(chart, { tc: 'c2.0.0.1' })).slice(0, 2), [true, all + 2]);

  const clocks = update(chart, { print: 'clocks' });
  configure(clocks);
  const kept = held();
  const print = { ...jets.print, id: 'none', glsl: 'broken' };
  assert.throws(() => display.configure({ ...clocks, print }), /broken/);
  assert.deepEqual(held(), kept);
  assert.deepEqual(configure(clocks), [false, 0, 0]);
  // Whatever is out of use has been given back, and the programs are still there.
  assert.deepEqual(configure(jets), [true, all, 0]);
  assert.deepEqual(held(), first);
  assert.ok(total(Object.values(first)) < 200);
});
