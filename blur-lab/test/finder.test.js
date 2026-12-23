import assert from 'node:assert/strict';
import test from 'node:test';
import { finder } from '../finder.js';

/** Eyes that see ghosts under `low` frames of blur, and press so many ms late. */
function eyes(low, { late = 300, presses = true } = {}) {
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

test('two presses that come late cancel out', () => {
  const { answer, asked } = eyes(1.2);
  assert.deepEqual(asked, [500, 1000]);
  assert.deepEqual(answer.map(([speed]) => speed), [500, 1000]); // prettier-ignore
  for (const [, blur] of answer) assert.ok(Math.abs(blur - 1.2) < 0.03, blur);
});

test('eyes that never see a ghost need no blur, and the finder goes on by itself', () => {
  for (const [, blur] of eyes(-1, { presses: false }).answer) assert.ok(blur <= 1); // 0 on the way down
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
