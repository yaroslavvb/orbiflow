import assert from 'node:assert/strict';
import test from 'node:test';
import { besides, preset, presetOf, presets, read, start, startFor, write } from '../settings.js';

test('an address brings back every choice', () => {
  const state = {
    ...structuredClone(start),
    ...{ kind: 'spin', speed: 2350, angle: 285, playing: false, dot: 'stays', sig: '*642', tc: 'c2.0.0.1_t2.0.0.1', lines: true },
    ...{ zoom: 1.375, view: 'a', swap: true, side: 'a', eye: true, most: 5.5, mine: [[8, 0.75], [32, 1.4]] }, // prettier-ignore
    a: { rate: 30, blur: 0.35, gap: 2.5, follow: 0.6, crisp: 1.5, layer: 0.2 },
    b: preset('least', 60),
    auto: false,
  };
  assert.deepEqual(read(write(state)), state);
  assert.match(write(state), /k=\*642/); // as in every other address of Orbiflow
});

test('an address without side B leaves it to the screen', () => {
  const state = startFor([1705, 1082]);
  assert.ok(state.auto && !/[#&]b=/.test(write(state)));
  assert.ok(read(write(state)).auto);
  assert.equal(read('#b=r60_b50').auto, false);
  assert.deepEqual([60, 120].map((hz) => besides(hz).rate), [60, 120]); // prettier-ignore
});

test('a wrong address is taken as far as it goes', () => {
  const state = read('#v=abc&d=-90&m=fly&z=99&a=b900_q7_r&mine=x_8-0.5_3-9&view=c');
  assert.deepEqual([state.speed, state.angle, state.kind, state.zoom, state.view], [start.speed, 270, 'slide', 8, 'both']); // prettier-ignore
  assert.equal(state.a.blur, 2);
  assert.deepEqual(state.mine, [[8, 0.5]]);
});

test('each method knows itself at any rate, and no other', () => {
  for (const { id } of presets) assert.equal(presetOf(preset(id, 60)).id, id);
  assert.equal(presetOf(preset('two', 120)).id, 'two');
  assert.equal(presetOf({ ...preset('two'), gap: 1 }), undefined);
});

test('a small window starts with one side, and slides along its long way', () => {
  const [wide, tall] = [startFor([1705, 1082]), startFor([443, 771])];
  assert.deepEqual([wide.view, wide.angle, tall.view, tall.angle], ['both', 0, 'a', 270]);
  assert.deepEqual([wide.speed, tall.speed], [1400, 640]);
});
