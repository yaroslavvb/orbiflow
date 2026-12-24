import assert from 'node:assert/strict';
import test from 'node:test';
import { finder } from '../finder.js';

/** Eyes that see ghosts under `low` frames of blur, and press so many ms late. */
function eyes(low, { late = 400, presses = true } = {}) {
  let answer;
  const asked = [];
  const run = finder([500, 1000], { side: 'b', begin: (speed) => asked.push(speed), done: (points) => (answer = points) });
  let since;
  for (let now = 0; answer === undefined && now < 60_000; now += 1000 / 60) {
    run.step(now);
    const { up, blur } = run.trial;
    if (!presses || (up ? blur < low : blur > low)) since = undefined;
    else if (now - (since ??= now) >= late) [since] = [undefined, run.press()];
  }
  return { answer, asked, run };
}
const blurs = ({ answer }) => answer.map(([, blur]) => blur);

test('two presses that come late cancel out', () => {
  const it = eyes(1.2);
  assert.deepEqual(it.asked, [500, 1000]);
  assert.deepEqual(it.answer.map(([speed]) => speed), [500, 1000]); // prettier-ignore
  for (const blur of blurs(it)) assert.ok(Math.abs(blur - 1.2) < 0.03, blur);
});

test('at an end of the scale the answer is that end, and the finder goes on by itself', () => {
  assert.deepEqual(blurs(eyes(0, { presses: false })), [0, 0]); // who never sees a ghost needs no blur
  assert.deepEqual(blurs(eyes(9)), [2, 2]); // and who always sees them all of it
});

test('a press that comes twice counts once', () => {
  let answer;
  const run = finder([500], { side: 'b', begin() {}, done: (points) => (answer = points) });
  run.press(); // the one that began it
  assert.equal(run.trial.up, false);
  for (let now = 0; now < 500; now += 10) run.step(now);
  run.press();
  run.press();
  assert.equal(run.trial.up, true);
  assert.equal(answer, undefined);
  for (let now = 500; now < 1000; now += 10) run.step(now);
  run.press();
  assert.equal(answer.length, 1);
});

test('to stop it leaves nothing behind, and a late press does no harm', () => {
  let answer = 'none';
  const run = finder([500], { side: 'a', begin() {}, done: (points) => (answer = points) });
  run.step(0);
  run.stop();
  assert.equal(answer, null);
  run.press();
  run.stop();
  assert.equal(run.trial.round, 1);
});
