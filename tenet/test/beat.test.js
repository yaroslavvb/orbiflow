// Which frames get a picture: on every clock that a screen and a browser were seen to give (tools/lib/beats.mjs), no picture is lost that
// one could keep who knew of every frame which refresh of the screen it is for, and the film keeps the true time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOCKS, capOf, drive, knowing } from '../../tools/lib/beats.mjs';
import { createBeat } from '../stage/beat.js';

/** The beat as drive() wants its pacers. */
function pacer(o) {
  const beat = createBeat({ late: !!o.webkit, most: capOf(o) });
  return { observeTs: (t) => { beat.next(t); }, resetCadence: beat.rest, div: () => 1, step(t) { const gap = beat.next(t); return { draw: gap > 0, stepSec: gap / 1000 }; } };
}

for (const engine of ['Chrome', 'WebKit', 'Android']) test(`${engine}: no picture is lost that could be kept, and the film keeps the time`, () => {
  for (const [, name, o] of CLOCKS.filter(([of]) => of === engine)) {
    const best = drive(knowing(), { ...o, told: true }), seen = drive(pacer(o), o);
    assert.ok(seen.lost < best.lost + 0.6 && seen.fps > best.fps - 1.1, `${name}: ${seen.lost} lost, ${best.lost} at best`);
    // where every drawing takes longer than a picture has, the film may run a tenth slower
    assert.ok(Math.abs(seen.speed - 1) < (o.loose ? 0.1 : 0.01), `${name}: the film runs at ${seen.speed}`);
  }
});

test('after a rest the first frame gets a picture, one picture later in the film', () => {
  const beat = createBeat({ late: false }); let t = 5000;
  for (let i = 0; i < 100; i++) beat.next(t += 1000 / 120);
  beat.rest(); assert.ok(Math.abs(beat.next(t += 3000) - 1000 / 60) < 0.01);
  assert.equal(beat.next(t += 1000 / 120), 0); assert.ok(Math.abs(beat.next(t += 1000 / 120) - 1000 / 60) < 0.01);
});
