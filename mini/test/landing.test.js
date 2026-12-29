// landing.js, and the picture of its flow that tools/mini-landing.mjs made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landing } from '../landing.js';
import { range } from '../math.js';
import { image } from '../prints/jets/image.js';
import { encode } from '../viewer/link.js';
import { fluidMark, jets, load } from './kit.js';

test('the picture shows the fluid as it is now', () => {
  const saved = readFileSync(new URL('landing.txt', import.meta.url), 'utf8');
  const [then, now] = [saved, fluidMark()].map((text) => text.trim().split(/\s+/));
  const alike = (a, b) => a === b || Math.abs(a - b) <= 1e-3 * Math.abs(a);
  const apart = then.findIndex((word, i) => !alike(word, now[i]));
  const name = then.slice(0, apart + 1).findLast((word) => isNaN(word)); // of its line
  const stale = 'The landing would play the flow of another fluid. Run node tools/mini-landing.mjs.';
  assert.ok(apart < 0 && then.length === now.length, `${stale} See ${name}`);
});

test('the landing plays from its first picture on, and any other reversal is solved first', (t) => {
  t.after(() => (landing.flow = null));
  // Whether the first picture plays, and whether the flow is solved for.
  function first(hash, nozzle) {
    const names = [];
    const seen = (target, { at }, name) => names.push(name) && assert.ok(!(at >= image.shots));
    const { solved } = jets(hash, { seen }).draw({ nozzle });
    return [solved === 1, names.includes('press(p)')];
  }
  assert.deepEqual(first(''), [false, true]);
  landing.flow = { width: 452, height: 3390 };
  assert.deepEqual(first(''), [true, false]);
  assert.deepEqual(first(encode(load(''))), [true, false]);
  // The flow does not know how large the nozzles are.
  for (const nozzle of [0.1, 1]) assert.deepEqual(first('', nozzle), [true, false]);
  assert.deepEqual(first('#k=*642&tc=t2.0.0.r1'), [false, true]);
  assert.deepEqual(first('#k=*442&tc=' + landing.tc), [false, true]);
});
