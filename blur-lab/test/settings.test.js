import assert from 'node:assert/strict';
import test from 'node:test';
import { besides, inOrbiflow, method, methodOf, methods, read, speedScale, speeds, start, startFor, write } from '../settings.js';

test('an address brings back every choice', () => {
  const state = {
    ...structuredClone(start),
    ...{ kind: 'spin', speed: 2350, angle: 285, playing: false, dot: 'stays', sig: '*642', tc: 'c2.0.0.1_t2.0.0.1', lines: true },
    ...{ zoom: 1.375, view: 'a', swap: true, side: 'a', eye: true, mine: [[480, 7.5], [1920, 14]] }, // prettier-ignore
    a: { rate: 30, blur: 0.35, gap: 2.5, follow: 0.6, crisp: 1.5, layer: 0.2 },
    b: method('half', 60),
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
  const state = read('#v=abc&d=-90&m=fly&z=99&a=b900_q7_r&b=bleast_emost&mine=x_800-0.5_3-9&view=c');
  assert.deepEqual([state.speed, state.angle, state.kind, state.zoom, state.view], [start.speed, 270, 'slide', 8, 'both']); // prettier-ignore
  assert.equal(state.a.blur, 2);
  assert.deepEqual([state.b.blur, state.b.follow], ['least', 0]); // one number can be open, not two
  assert.deepEqual(state.mine, [[800, 0.5]]);
  assert.equal(read('#d=1e400').angle, 0);
});

test('each method knows itself at any rate, and no other', () => {
  for (const { id } of methods) assert.equal(methodOf(method(id, 60)).id, id);
  assert.equal(methodOf(method('two', 120)).id, 'two');
  assert.equal(methodOf(method('today', 120)).id, 'today'); // which is at 60, whatever is asked
  assert.equal(methodOf({ ...method('two'), gap: 1 }), undefined);
});

test('a small window starts with one side, and slides along its long way', () => {
  const [wide, tall] = [startFor([1705, 1082]), startFor([443, 771])];
  assert.deepEqual([wide.view, wide.angle, tall.view, tall.angle], ['both', 0, 'a', 270]);
  assert.deepEqual([wide.speed, tall.speed], [1400, 550]);
});

test('the slider of the speed has both ends, and twice as fast is as far everywhere', () => {
  assert.deepEqual(speeds.map(speedScale.to), [0, 1]);
  const far = (v) => speedScale.to(2 * v) - speedScale.to(v);
  assert.ok(Math.abs(far(300) - far(3000)) < 1e-9);
  for (const v of speeds) assert.ok(Math.abs(speedScale.from(speedScale.to(v)) - v) < 1e-6);
});

test('Orbiflow gets the same blur at the same speed, or nothing', () => {
  const at = { look: { k: 0, rim: 469 }, hub: { order: 6, alone: true } };
  const link = (shutter, blur, more, where = at) => inOrbiflow(shutter, blur, { ...start, ...more }, where);
  const slide = link(method('one', 120), 1, { speed: 1400, angle: 30 }).href;
  assert.match(slide, /mrate=native&mblur=1&msoft=0#k=\*632/);
  assert.match(slide, /&dir=30&rate=14&play=1$/);
  assert.doesNotMatch(link(method('today'), 1.4, {}).href, /mblur|mrate/);
  // The dot goes round .6 of the way to the rim, a turn in 2 pi of that.
  const round = (turns) => turns * 2 * Math.PI * 0.6 * 469;
  assert.match(link(method('two', 60), 2, { kind: 'spin', speed: round(0.25) }).href, /&dir=orbit\.6&rate=-9&/);
  assert.match(link(method('two', 60), 2, { kind: 'spin', speed: round(0.25), angle: 180 }, { ...at, hub: { order: 4, alone: false } }).href, /&dir=orbit\.4\.0&rate=6&/);
  // The disc keeps its colors.
  assert.match(link(method('one', 60), 1, { sig: '*642', tc: 'c2.0.0.1_t2.0.0.1' }).href, /#k=\*642&p=k0-k1-k2&tc=c2\.0\.0\.1_t2\.0\.0\.1&/);
  assert.doesNotMatch(slide, /tc=/);
  // It has a fastest turn, and says so.
  assert.match(link(method('two', 60), 2, { kind: 'spin', speed: round(0.5) }).says, /89%/);
  for (const id of ['none-crisp', 'half', 'eye']) assert.equal(link(method(id), 1, {}), null);
  assert.equal(link(method('one', 30), 1, {}), null);
  // It turns a pattern about a corner only, and has none in the middle of some.
  assert.equal(link(method('one', 60), 1, { kind: 'spin' }, { ...at, hub: {} }), null);
  assert.ok(link(method('one', 60), 1, {}, { ...at, hub: {} }));
});
