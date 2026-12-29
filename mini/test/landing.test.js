// landing.js, and the picture of its flow that tools/mini-landing.mjs made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landing } from '../landing.js';
import { range } from '../math.js';
import { image } from '../prints/jets/film.js';
import { encode } from '../viewer/link.js';
import { fluidMark, jets, load } from './kit.js';

test('the picture shows the fluid as it is now', () => {
  const mark = readFileSync(new URL('landing.txt', import.meta.url), 'utf8').trim();
  const stale = 'The landing would play the flow of another fluid. Run node tools/mini-landing.mjs.';
  assert.equal(fluidMark(), mark, stale);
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
  // It is the flow of large nozzles of any size. Small ones make another, and a page that opens with
  // them shows how it comes about.
  assert.deepEqual(first('', 1), [true, false]);
  assert.deepEqual(first('', 0.2), [false, true]);
  let shown = 0;
  const { draw } = jets('', { seen: (_, { show }) => (shown += show === 1) });
  range(9).forEach(() => draw({ nozzle: 0.2 }));
  assert.equal(shown, 9);
  assert.deepEqual(first('#k=*642&tc=t2.0.0.r1'), [false, true]);
  assert.deepEqual(first('#k=*442&tc=' + landing.tc), [false, true]);
});
