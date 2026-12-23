// The size of the picture gives way to a card that is too slow, and to nothing else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { governor } from '../governor.js';

/** Seconds until it changes the size, when so many pictures of a second come late. */
function lasts(rate, late, picture, seconds = 30) {
  const room = governor();
  for (let i = 0; i < seconds * rate; i++) {
    const comesLate = Math.floor(((i + 1) * late) / rate) > Math.floor((i * late) / rate);
    if (room.observe(comesLate ? picture : { work: picture.work }, rate)) return i / rate;
  }
  return Infinity;
}

test('a card that is too slow gets fewer pixels, the sooner the more it is behind', () => {
  assert.ok(lasts(60, 20, { cause: 'gpu', work: {} }) < 0.6);
  assert.ok(lasts(120, 20, { cause: 'gpu', work: {} }) < 0.6);
  assert.ok(lasts(120, 3, { cause: 'gpu', work: { ms: 14 } }) < 8);
  // It is behind by so much that it holds up the browser.
  assert.ok(lasts(60, 20, { cause: 'handover', work: { ms: 19 } }) < 0.6);
});

test('the late pictures are often the ones that could not be timed: the last time that was read stands for them', () => {
  const untimed = (ms) => {
    const room = governor();
    for (let i = 0; i < 120; i++) {
      if (room.observe(i % 3 ? { work: { ms } } : { cause: 'handover', work: {} }, 60)) return i / 60;
    }
    return Infinity;
  };
  assert.ok(untimed(22) < 0.6);
  assert.equal(untimed(2), Infinity);
});

test('a late picture now and then changes nothing, and neither does one that the card did not hold up', () => {
  assert.equal(lasts(60, 1, { cause: 'gpu', work: {} }), Infinity);
  assert.equal(lasts(60, 20, { cause: 'handover', work: { ms: 2 } }), Infinity);
  assert.equal(lasts(60, 20, { cause: 'handover', work: {} }), Infinity);
  assert.equal(lasts(120, 20, { cause: 'clock', work: { ms: 5 } }), Infinity);
});

test('it goes down in steps, not below a half, and begins anew when it is told to', () => {
  const room = governor();
  const sizes = [room.scale()];
  for (let i = 0; i < 600; i++) if (room.observe({ cause: 'gpu', work: {} }, 60)) sizes.push(room.scale());
  assert.deepEqual(sizes, [1, 0.85, 0.7, 0.55]);
  assert.equal(room.clear(), true);
  assert.equal(room.scale(), 1);
  assert.equal(room.clear(), false);
});
