// open-crossing.test.js — the red line where a surface's sheet passes through itself while Unfold opens it (src/open-crossing.js). His note of Mon 14 Dec 2026, 10:14:59: "when I have
// unfolding where the surface self-intersects, don't mark it with an X; mark it with a red line so I can see a red line indicating where the self-intersection is happening."
import test from 'node:test';
import assert from 'node:assert/strict';
import { whole } from '../src/in-steps.js';
import { makeModel, parseSignature } from '../src/model.js';
import { makeSome, openOf, openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { createSelfCross } from '../src/self-cross.js';
import { crossingOf } from '../src/open-crossing.js';
import { countOf } from '../src/open-count.js';
import { CELL } from './_open-helpers.js';

/** The shape as the page has it once all of its opening is made. */
const made = new Map();
function shapeOf(name) {
  if (!made.has(name)) { const model = makeModel(parseSignature(name)); while (makeSome(model, 1000)); made.set(name, { shape: openShape(model, printedUnfold(model, CELL)), o: openOf(model) }); }
  return made.get(name);
}
/** How large the closed figure is, as its mesh has it. */
function sizeOf({ mesh }) { const { pos } = mesh.at(1), lo = [9, 9, 9], hi = [-9, -9, -9]; pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return Math.max(...hi.map((h, i) => h - lo[i])); }
/** The points of all the lines that are there at t, as [x, y, z]. */
const pointsAt = (crossing, t) => crossing.lay(t).filter((l) => l.much > 0).flatMap((l) => l.points.map((p) => [...p]));
const nearest = (p, list) => list.reduce((d, q) => Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])), Infinity);
/** How many lines the closed figure of each has: one to a cross-cap. */
const CAPS = { x: 1, '2x': 1, '3x': 1, '22x': 1, xx: 2 };

/** × has the whole way for its untwisting; the leaves of the others come out from one another first, and soon (src/unbend-arms.js). */
const LASTS = { x: 0.6, '2x': 0.725, '3x': 0.725, '22x': 0.725, xx: 0.7 };

test('from the figure on each cross-cap has its line, and it is gone once the sheet has come through itself', () => {
  for (const [name, caps] of Object.entries(CAPS)) {
    const { shape } = shapeOf(name), told = (t) => countOf(shape, t, 0).cross, { tri, pos } = shape.mesh.at(1), finder = createSelfCross(tri, pos.length / 3), found = (t) => finder.at(Float32Array.from(shape.mesh.at(t).pos)).length;
    assert.equal(told(1).lines, caps, `${name}: on the figure`);
    for (const t of [0.999, 0.99, 0.98, 0.97, 0.96, 0.95, 0.9, 0.85, 0.8, 0.75, 0.725, 0.7, 0.6].filter((t) => t >= LASTS[name])) { const c = told(t); assert.ok(c.lines >= 1 && c.length > 0.05 && c.at.length === 3 * c.lines, `${name} at ${t}: ${c.lines} lines, ${c.length.toFixed(2)} of the figure long`); }
    for (const t of [0.3, 0.1, 0]) assert.equal(told(t).lines, 0, `${name}: none at ${t}`);
    // (and wherever the sheet has not passed through itself for a while there is none)
    for (let t = 0.65; t > 0; t -= 0.05) if (![t - 0.025, t, t + 0.025, t + 0.05].some(found)) assert.equal(told(t).lines, 0, `${name}: none at ${t.toFixed(2)}, where the sheet does not pass through itself`);
    assert.equal(countOf(shape, 0, 0.5).cross.lines, 0, `${name}: nor in the pattern`);
  }
});

test('it lies where two parts of the sheet go through each other, also between the moments that were looked at', () => {
  for (const name of Object.keys(CAPS)) {
    const { shape } = shapeOf(name), size = sizeOf(shape), { tri, pos } = shape.mesh.at(1), finder = createSelfCross(tri, pos.length / 3);
    const foundAt = (t) => finder.at(shape.mesh.at(t).pos).flatMap((l) => Array.from({ length: l.length / 3 }, (_, i) => [l[3 * i], l[3 * i + 1], l[3 * i + 2]]));
    let worst = [0];
    for (const t of [0.963, 0.913, 0.863, 0.813, 0.763, 0.713, 0.663]) {
      // (a facet hides a piece at one moment that it shows at the next, and a line that has just gone is there for half a moment more: so the sheet is asked a moment before and after too)
      const found = [t - 1 / 40, t, t + 1 / 40].flatMap(foundAt);
      const far = pointsAt(shape.crossing, t).map((p) => nearest(p, found)).sort((a, b) => a - b), at = far[Math.floor(0.95 * (far.length - 1))] / size;
      if (at > worst[0]) worst = [at, t];
    }
    assert.ok(worst[0] < 0.04, `${name} at ${worst[1]}: ${(100 * worst[0]).toFixed(1)} % of the figure's size away from where the sheet is found to cross`);
  }
});

test('and goes over the sheet without a jump', () => {
  for (const name of Object.keys(CAPS)) {
    const { shape } = shapeOf(name), size = sizeOf(shape);
    let most = [0], steps = 0;
    for (let k = 0, was = null; k <= 80; k++) {
      const t = 1 - k / 200, now = shape.crossing.lay(t).filter((l) => l.much > 0).map((l) => ({ much: l.much, points: l.points.map((p) => [...p]) }));
      // (a line that is wholly there was there a two hundredth of the way before: it takes five times as long to come up)
      if (was) for (const line of now) if (line.much === 1) for (const p of line.points) { const far = nearest(p, was) / size; steps++; if (far > most[0]) most = [far, t]; }
      was = now.flatMap((l) => l.points);
    }
    assert.ok(steps > 1000 && most[0] < 0.03, `${name} at ${most[1]}: ${(100 * most[0]).toFixed(1)} % of the figure's size at a two hundredth of the way`);
  }
});

test('a surface that does not pass through itself has none, and nothing is looked for', () => {
  for (const name of ['*x', '333', '632', '3333']) assert.equal(shapeOf(name).o?.crossing, null, name);
  let asked = 0;
  assert.equal(whole(crossingOf({ at() { asked++; } }, [], function* () {})), null);
  assert.equal(asked, 0);
});

test('it is found in short steps, between which the page may draw the sheet as it likes', () => {
  // (one moment of ×× was one step of 8 ms: a picture of a print that plays was late for each of the first dozen)
  for (const name of ['x', 'xx']) {
    const { o } = shapeOf(name), always = function* () { yield; }, plain = whole(crossingOf(o.mesh, o.pinched, always)), steps = crossingOf(o.mesh, o.pinched, always);
    let n = 0, got;
    for (;;) { const s = steps.next(); if (s.done) { got = s.value; break; } o.mesh.at((n++ % 7) / 7); }
    assert.ok(n > 6 * 32, `${name}: ${n} steps`);
    assert.deepEqual(got.ways, plain.ways, `${name}: the same lines, whatever was drawn meanwhile`);
    const { tri, pos } = o.mesh.at(0.9), finder = createSelfCross(tri, pos.length / 3), places = pos.slice();
    assert.deepEqual(whole(finder.steps(places, always)), finder.at(places), `${name}: and in steps the finder says what it says at once`);
  }
});
