// One press of Unfold goes through the tile to the pattern (his note of Thu 10 Dec 2026, 17:29: "To unfold and
// tile, it requires two presses of a button. Make it so that it's just a single press. Maybe there is like a pause in
// the middle before the tiling, but it should happen autonomously"). The legs a press plays, as the view asks for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeToPattern, TILE_REST_MS, OPEN_HOLD_MS, holdLeft } from '../src/unfoldview.js';
import { flag, flagDefs } from '../src/flags.js';

const lay = { a: 0.45 };
const shape = (pts) => pts.map((p) => (p.rest ? `rest ${p.rest}` : `to ${p.j}`)).join(', ');

test('from the surface one press is three legs: to the tile, a rest there, on to the pattern', () => {
  const pts = routeToPattern(lay, 0, true);
  assert.equal(shape(pts), `to 0.45, rest ${TILE_REST_MS}, to 1`);
  assert.ok(pts[0].gather === 1 && pts[2].gather === 1, 'both legs at their own pace');
  // part of the way up the fold the press goes on the same way
  assert.equal(shape(routeToPattern(lay, 0.2, true)), `to 0.45, rest ${TILE_REST_MS}, to 1`);
});

test('the rest is a rest one sees, and short: between half a second and a second and a half', () => {
  assert.ok(TILE_REST_MS >= 500 && TILE_REST_MS <= 1500, `the rest: ${TILE_REST_MS} ms`);
  assert.ok(TILE_REST_MS >= OPEN_HOLD_MS, 'no shorter than the wait before the first play');
});

test('from the tile, or past it, a press plays the one leg to the pattern, with no rest', () => {
  assert.equal(shape(routeToPattern(lay, 0.45, true)), 'to 1');
  assert.equal(shape(routeToPattern(lay, 0.7, true)), 'to 1');
  assert.ok(routeToPattern(lay, 0.45, true).every((p) => !p.rest));
});

test('at the pattern a press makes the copies once more: back onto the tile, quickly, and out again', () => {
  const pts = routeToPattern(lay, 1, true);
  assert.equal(shape(pts), 'to 0.45, to 1');
  assert.ok(pts[0].gather > 1, 'the copies are gathered faster than they were made');
});

test('a surface that is its own tile (a kaleidoscope: no fold) has the one leg, and no rest', () => {
  assert.equal(shape(routeToPattern({ a: 0 }, 0, true)), 'to 1');
});

test('a surface that is not cut, with a first leg from the page\'s figure: to the tile and on to the pattern, with no rest between', () => {
  // (his note of Fri 11 Dec 2026, 18:11, on ∗532: "drop the little pause ... the pause only needs for the surfaces
  //  where I need to do some cuts")
  const pts = routeToPattern(lay, 0, true, false);
  assert.equal(shape(pts), 'to 0.45, to 1');
  assert.ok(pts.every((p) => !p.rest) && pts.every((p) => p.gather === 1), 'each leg at its own pace, and nothing waits');
  assert.equal(shape(routeToPattern(lay, 0.2, true, false)), 'to 0.45, to 1');
  // (from the tile on, and at the pattern, it is as every surface's)
  assert.equal(shape(routeToPattern(lay, 0.45, true, false)), 'to 1');
  assert.equal(shape(routeToPattern(lay, 1, true, false)), 'to 0.45, to 1');
  // (with the flag off the press still stops at the tile)
  assert.equal(shape(routeToPattern(lay, 0, false, false)), 'to 0.45');
  // (a surface that is cut rests, said or not)
  assert.equal(shape(routeToPattern(lay, 0, true, true)), shape(routeToPattern(lay, 0, true)));
});

test('with the flag off the press stops at the tile, as it did', () => {
  assert.equal(shape(routeToPattern(lay, 0, false)), 'to 0.45');
  assert.equal(shape(routeToPattern(lay, 0.45, false)), 'to 1');
});

test('the flag is on as the page ships, and has a line that says what it does', () => {
  assert.equal(flag('unfold.through'), true);
  const row = flagDefs()['unfold.through'];
  assert.ok(row && row.def === true && /one press/i.test(row.desc || ''), 'the flag is listed with its words');
});

test('the hold before the first play is counted from the press: a sheet that takes longer to make does not move any later, until the making takes most of it', () => {
  assert.equal(holdLeft(0), OPEN_HOLD_MS);
  assert.equal(130 + holdLeft(130), OPEN_HOLD_MS);
  assert.equal(300 + holdLeft(300), OPEN_HOLD_MS);
  assert.ok(holdLeft(2000) >= 150, 'and the picture is drawn before it moves');
});
