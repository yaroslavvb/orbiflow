// The walk of the tiles that is kept from picture to picture (src/tiler.js) where the page goes from view to view at a stroke, as for the sharp pictures of a figure (torus-print.js, through): each picture has all its tiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comeBack, makeModel, pan, parseSignature, refreshView, settle } from '../src/model.js';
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

/** How far the marks that the kept walk has for the view as it stands lie from those of one walked anew, at the most: the ones that are near enough to be seen. */
function marksOff(m, R = 4) {
  const near = (sc) => [...sc.cones, ...sc.corners].filter((c) => c.p && c.p[2] < 6), kept = near(scene(m, R, {})), all = near(scene(m, R + 0.5, { cache: false }));
  assert.ok(kept.length > 3);
  return Math.max(...kept.map((c) => Math.min(...all.map((d) => Math.hypot(c.p[0] - d.p[0], c.p[1] - d.p[1])))));
}

test('a picture that is drawn from a place of its own between two steps of a hand leaves the page its camera: the Pattern has its own marks after it, and not those of the other place', () => {
  // (torus-print.js, through: what the open tile wears is drawn so. At the end of Unfold the Pattern itself was drawn with the marks of the tile's own picture, two units off. Found Fri 25 Dec 2026)
  for (const name of ['3333', '642', '*642', '23i']) for (const [how, out] of [['turned', (V) => mul(rot(-2.356), V)], ['beside', (V) => mul(mul(rot(0.4), tx(0.6)), V)], ['turned and beside', (V) => mul(mul(rot(1.2), tx(0.3)), V)]]) {
    const m = makeModel(parseSignature(name)); assert.ok(marksOff(m) < 1e-9);
    for (let k = 0; k < 24; k++) {
      const was = m.st.view; m.st.view = out(was); refreshView(m); scene(m, 4, {}); m.st.view = was; refreshView(m); comeBack(m);
      pan(m, [0, 0], [0.05, 0.02 * ((k % 3) - 1)]); if (k % 6 === 5) settle(m);
      const off = marksOff(m); assert.ok(off < 1e-9, `${name}, drawn ${how}, step ${k + 1}: a mark ${off} off`);
    }
  }
});

test('nor does it lose its marks where the view is a motion to nine digits only, as the plain product of all that a hand has done is, and is told from a tile far off', () => {
  // (open-hand.js, moved. The parts of an open picture are drawn from it turned: each had its marks three in ten thousand of a unit farther off than the one before, and at a zoom of 16 that is as many px)
  const m = makeModel(parseSignature('3333')), own = m.st.view.slice(), worn = [1 + 3e-9, 0, 0, 0, 1 - 2e-9, 0, 0, 0, 1], far = mul(mul(mul(rot(0.7), tx(6.3)), worn), own);
  m.st.view = far; refreshView(m); assert.ok(marksOff(m) < 1e-7);
  for (const a of [0.4, -1.2, 2.1, 0.9]) { m.st.view = mul(rot(a), far); refreshView(m); const off = marksOff(m); assert.ok(off < 1e-6, `turned by ${a}: a mark ${off} off`); }
});
