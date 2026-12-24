// render.js, render/gpu.js, render/smear.js and the uniforms of every print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { compute } from '../compute.js';
import { total } from '../math.js';
import { prints } from '../prints.js';
import { renderer } from '../render.js';
import { update } from '../viewer/state.js';
import { load, sampleFor } from './kit.js';
import { picture, screen } from './webgl.js';

test('every shader has a value for each uniform that it reads, and none that is too long', () => {
  const { canvas } = screen();
  const display = renderer(canvas, compute());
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

test('no two places on the way of a point are more than two pixels apart, however fast it goes', () => {
  const { canvas, drawn } = screen();
  const display = renderer(canvas, compute());
  const state = load('#k=*642&print=clocks');
  display.configure(state);
  const moving = picture(state);
  const { over } = moving.smear;
  // The first picture also builds what a moving one needs: three passes more.
  display.draw({ ...moving, smear: null });
  assert.equal(drawn(), 4);
  // One pass draws the instants, a gap of so many pixels apart. On this screen a CSS
  // pixel has two.
  function passes(pixels, fades) {
    const parts = [];
    const before = drawn();
    display.draw({ ...moving, smear: { pixels, fades, over: (part) => (parts.push(part), over(part)) } });
    assert.equal(drawn() - before, 1 + parts.length);
    if (parts.length) assert.ok(2 * pixels * parts[0] <= 2 && parts.at(-1) === (fades ? 1 / 2 : 1 / 3));
    return parts.length;
  }
  assert.deepEqual(
    [1, 2, 6, 60, 400].map((pixels) => passes(pixels, true)),
    [0, 1, 2, 5, 6],
  );
  assert.deepEqual(
    [1, 3, 9].map((pixels) => passes(pixels, false)),
    [0, 1, 2],
  );
});

test('a chart keeps the fluid, another assignment starts it again, and a bad shader changes nothing', () => {
  const { canvas, made, live } = screen();
  const display = renderer(canvas, compute());
  const configure = (state) => {
    const before = made();
    const changed = display.configure(state);
    return [!!changed, made() - before];
  };
  const jets = load('#k=*642&print=jets');
  const [, all] = configure(jets);
  const held = live();
  assert.deepEqual(configure({ ...jets, playing: true, rate: 4 }), [false, 0]);
  const chart = update(jets, { chart: 'klein' });
  const [, few] = configure(chart);
  assert.ok(few > 0 && few < 10 && all > 60);
  assert.deepEqual(configure(update(chart, { tc: 'c2.0.0.1' })), [true, all]);

  const clocks = update(chart, { print: 'clocks' });
  configure(clocks);
  const kept = live();
  const print = { ...jets.print, id: 'none', glsl: 'broken' };
  assert.throws(() => display.configure({ ...clocks, print }), /broken/);
  assert.deepEqual(live(), kept);
  assert.deepEqual(configure(clocks), [false, 0]);
  // The light between two passes takes the size of the canvas, and gives back the last.
  const moving = picture(clocks);
  display.draw(moving);
  const drawn = live();
  display.draw({ ...moving, size: [300, 200] });
  assert.deepEqual(live(), drawn);
  // Whatever is out of use has been given back.
  configure(jets);
  assert.deepEqual(live(), held);
  assert.ok(total(Object.values(held)) < 200);
});
