// The walk of the tiles that is kept from picture to picture (src/tiler.js) where the page goes from view to view at a stroke, as for the sharp pictures of a figure (torus-print.js, through): each picture has all its tiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, refreshView } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { mul, rot, tx } from '../src/hyp.js';

/** How many tiles the picture seen from `view` has within R, by the walk that the model keeps and by one of its own. */
function tilesAt(m, view, R) {
  m.st.view = view; refreshView(m);
  return [scene(m, R, {}).tiles.length, scene(m, R, { cache: false }).tiles.length];
}

test('a view gone out to by a step and left by a jump, over and over, has all its tiles each time, and so has the one come back to', () => {
  // (the camera that the tiles go by took the step each time and never the way back. After a dozen rests of o∗642 in Drops it stood so far out that its numbers told nothing any more, and one of the six sharp pictures had
  // nothing on it but its ground: found Thu 24 Dec 2026)
  for (const name of ['o*642', 'oo', '2345']) {
    const m = makeModel(parseSignature(name)), own = m.st.view.slice(), out = mul(mul(rot(0.7), tx(1.05)), own), cam = [];
    for (let k = 0; k < 40; k++) {
      for (const [view, R, word] of [[own, 6.6, 'its own'], [out, 3, 'the near one']]) {
        const [kept, all] = tilesAt(m, view.slice(), R);
        assert.equal(kept, all, `${name}, round ${k + 1}, ${word}`);
      }
      cam.push(m.geo.cam[8]);
    }
    assert.ok(Math.max(...cam) < 50, `${name}: the camera stands at ${Math.max(...cam)}`);
  }
});
