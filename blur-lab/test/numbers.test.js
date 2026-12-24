// The model's answers come a little at a time, the most urgent first, and none is worked out twice.
import assert from 'node:assert/strict';
import test from 'node:test';
import { desk } from '../desk.js';
import { method, start } from '../settings.js';
import { numbers } from '../numbers.js';

/** A clock that goes on by a millisecond at each look, and a list of what waits. */
function hands() {
  let now = 0;
  const waiting = [];
  return {
    clock: () => now++,
    later: (act) => waiting.push(act),
    turn: () => waiting.shift()?.(),
    waits: () => waiting.length,
  };
}
/** A sum of so many steps, which notes when it ends. */
const sum = (name, steps, done) =>
  function* () {
    for (let i = 0; i < steps; i++) yield;
    done.push(name);
    return name + '!';
  };

test('a desk works in slices, and does what is wanted first', () => {
  const [time, done] = [hands(), []];
  let news = 0;
  const work = desk(() => news++, time);
  work.want([['a', sum('a', 3, done)], ['b', sum('b', 3, done)]]); // prettier-ignore
  assert.equal(work.get('a'), undefined);
  time.turn();
  assert.deepEqual(done, []); // not all at once
  work.want([['b', sum('b', 3, done)], ['a', sum('a', 3, done)]]); // prettier-ignore
  for (let i = 0; i < 20; i++) time.turn();
  assert.deepEqual(done.toSorted(), ['a', 'b']);
  assert.deepEqual([work.get('a'), work.get('b')], ['a!', 'b!']);
  assert.ok(news > 0);
  // Nothing is left to do, and what is known is not worked out again.
  assert.equal(time.waits(), 0);
  work.want([['a', sum('a', 1, done)]]); // prettier-ignore
  assert.equal(time.waits(), 0);
  assert.equal(done.length, 2);
});

test('a desk drops what nobody wants any more', () => {
  const [time, done] = [hands(), []];
  const work = desk(() => {}, time);
  work.want([['a', sum('a', 30, done)]]); // prettier-ignore
  time.turn();
  work.want([['b', sum('b', 1, done)]]); // prettier-ignore
  for (let i = 0; i < 9; i++) time.turn();
  assert.deepEqual(done, ['b']);
});

const look = { k: 0, size: [1381, 1082], rim: 469, unit: 177, cell: 1, lens: [690, 499, 88], dpr: 2 };
const live = (hz = 120) => ({ look: () => look, hz: () => hz });
const soon = { later: setTimeout };
const settled = async (model, ask) => {
  ask();
  for (let i = 0; i < 400 && !model.rows().every(({ shutter }) => model.of(shutter)); i++) await new Promise((next) => setTimeout(next, 5));
};

test('the methods are those that make a difference, and the picked one is always there', () => {
  const state = { ...structuredClone(start), side: 'b' };
  const model = numbers(state, live(), () => {}, soon);
  const names = () => model.rows().map(({ id }) => id);
  assert.deepEqual(names(), ['none', 'none-crisp', 'one', 'two', 'least', 'least-crisp', 'today']);
  state.kind = 'spin';
  assert.deepEqual(names(), ['none', 'one', 'two', 'least', 'half', 'eye', 'eye-crisp', 'today']);
  state.kind = 'slide';
  state.b = method('eye');
  assert.ok(names().includes('eye'));
  const guests = () => model.rows().filter(({ guest }) => guest).map(({ id }) => id); // prettier-ignore
  assert.deepEqual(guests(), ['eye']);
  // It stays when another is picked, or all below it would move up under the hand, until the list is another one.
  state.b = method('one');
  assert.deepEqual(guests(), ['eye']);
  state.kind = 'spin';
  assert.deepEqual(guests(), []);
  state.kind = 'slide';
  assert.deepEqual(guests(), []);
});

test('lines get no crisp methods, for nobody knows what those do to them', () => {
  const state = { ...structuredClone(start), side: 'b', lines: true };
  const model = numbers(state, live(), () => {}, soon);
  const names = () => model.rows().map(({ id }) => id);
  assert.deepEqual(names(), ['none', 'one', 'two', 'least', 'today']);
  state.kind = 'spin';
  assert.deepEqual(names(), ['none', 'one', 'two', 'least', 'half', 'eye', 'today']);
  // One that is picked already is a guest, so it gets no star.
  state.b = method('eye-crisp');
  assert.ok(model.rows().find(({ id }) => id === 'eye-crisp').guest);
});

test("Orbiflow's rate is not the choice of anybody, and the next method has the one from before", () => {
  const state = { ...structuredClone(start), side: 'b', b: method('one', 30) };
  const model = numbers(state, live(), () => {}, soon);
  const rate = (id) => model.rows().find((m) => m.id === id).shutter.rate;
  assert.equal(rate('two'), 30);
  state.b = method('today');
  assert.deepEqual([rate('two'), rate('today')], [30, 60]);
  state.side = 'a'; // which has been on Orbiflow from the start
  assert.equal(rate('two'), 120);
  // Start over forgets it.
  model.forget();
  state.side = 'b';
  assert.equal(rate('two'), 120);
});

test('every method gets its numbers, and an open one what it leaves open', async () => {
  const state = { ...structuredClone(start), side: 'b', b: method('least', 120) };
  let told = 0;
  const model = numbers(state, live(), () => told++, soon);
  await settled(model, () => model.ask());
  for (const { shutter, id } of model.rows()) assert.ok(model.of(shutter).edge > 5, id);
  assert.ok(told > 0);
  const [step, blur, does] = model.of(state.b).point;
  assert.deepEqual([step, does], [1400 / 120, true]);
  assert.ok(blur > 0.6 && blur < 0.95, blur);
  assert.deepEqual(model.rule(state.b).find(([x]) => x === step)[1], blur);
  assert.equal(model.rule(state.a), undefined);
  // At another speed the curve has it before the sum is done.
  for (let i = 0; i < 400 && !model.enough(state.b); i++) await new Promise((next) => setTimeout(next, 5));
  state.speed = 1900;
  assert.ok(model.rule(state.b).length > 10);
});

/** Wait until something is so. */
const until = async (is) => {
  for (let i = 0; i < 400 && !is(); i++) await new Promise((next) => setTimeout(next, 5));
  assert.ok(is());
};

test('while a zoom goes on the curve from before does, and then its own is there', async () => {
  const state = { ...structuredClone(start), side: 'b', b: method('least', 60) };
  let cell = 1;
  const model = numbers(state, { ...live(), look: () => ({ ...look, cell }) }, () => {}, soon);
  model.ask();
  await until(() => model.enough(state.b));
  const before = model.enough(state.b);
  cell = 0.5;
  assert.equal(model.enough(state.b), before);
  assert.equal(model.of(state.b), undefined); // the exact number is not known yet, and none is made up
  model.ask();
  await until(() => model.enough(state.b) !== before);
  assert.ok(model.enough(state.b)[8][1] > before[8][1]); // smaller cells need more
});

test('the picture goes by the rate that the screen gives a side, not by the one that it asks for', async () => {
  const state = { ...structuredClone(start), side: 'b', b: method('least', 120) };
  const model = numbers(state, live(60), () => {}, soon);
  const shown = model.live(state.b);
  assert.equal(shown.rate, 60);
  model.ask();
  await until(() => model.of(state.b) && model.of(shown));
  assert.ok(Math.abs(model.of(shown).point[0] - 1400 / 60) < 1e-9);
  assert.ok(model.of(shown).blur > model.of(state.b).blur + 0.1);
});

test('on a slower screen the numbers are still those of the rate that is asked for', async () => {
  const state = { ...structuredClone(start), side: 'b', b: method('none', 120) };
  const model = numbers(state, live(60), () => {}, soon);
  await settled(model, () => model.ask());
  const [fast, slow] = [method('none', 120), method('none', 60)];
  state.b = slow;
  await settled(model, () => model.ask());
  assert.ok(Math.abs(model.of(slow).edge / model.of(fast).edge - 2) < 0.05);
});
