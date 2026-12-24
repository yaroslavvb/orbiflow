// The seams of a figure that the stage opens, for the telemetry's meter (src/open-seams.js): his note of Tue 15 Dec 2026, 09:55, on ∞∞∞ in the Jets, "some of the seams are not visible".
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { printedNow } from '../src/body-figure.js';
import { seamsSeen } from '../src/open-seams.js';
import { seamContrast } from '../src/unfold-probe.js';
import { createUnfoldSeamMeter } from '../src/unfold-seam-meter.js';

const shapeOf = (sig) => { const m = makeModel(parseSignature(sig)); for (const _ of makeOpen(m)); return openShape(m, printedNow(m, null)); };
const box = { width: 900, height: 700 }, spot = ([x, y]) => ({ x: 450 + 300 * x, y: 350 - 300 * y });
const at = (shape, tile, more = {}) => seamsSeen({ shape, tile, camera: shape.camera(tile), lined: true, ...box, ...more }, spot);

test('every side of the open tile is looked at, and at the pattern the sides of the copies beside it, each at places in the box with the way across', () => {
  for (const sig of ['iii', '*iii', '2222', '532', 'oo', '*22222', '3*', 'xx']) {
    const shape = shapeOf(sig), tile = at(shape, 0), pattern = at(shape, 1);
    assert.ok(tile.expected >= 2 && tile.sites.length >= 2, `${sig}: ${JSON.stringify(tile)?.slice(0, 200)}`);
    assert.ok(pattern.expected > tile.expected || sig === '3*', `${sig}: ${tile.expected} and ${pattern.expected}`);
    for (const { missing, faint, sites } of [tile, pattern]) {
      assert.equal(missing + faint, 0); assert.ok(sites.length <= 16);
      for (const { x, y, nx, ny } of sites) assert.ok(x >= 6 && y >= 6 && x <= 894 && y <= 694 && Math.abs(Math.hypot(nx, ny) - 1) < 1e-9, sig);
    }
  }
});
test('where the edges were not drawn all of them are missing', () => {
  const seen = at(shapeOf('532'), 0, { lined: false });
  assert.ok(seen.expected > 0 && seen.missing === seen.expected && !seen.sites.length);
});
test('the meter takes what the stage says of them; and at the end, where the lines stand alone on the canvas, ink is all that is asked', () => {
  const meter = createUnfoldSeamMeter({ probe: (gl, w, h, sites, done) => { done({ sampled: sites.length, weak: 0 }); return () => {}; } }), outline = at(shapeOf('532'), 1);
  meter.frame({ gl: {}, ...box, outline, phase: 3, at: 1000, now: 10, still: true, sheet: true, print: true });
  assert.deepEqual(meter.snapshot(), { v: 1, phase: 3, at: 1000, checks: 1, expected: outline.expected, missing: 0, faint: 0, sampled: outline.sites.length, weak: 0 });
  const bytes = new Uint8Array(4 * 9 * 9 * 3), patches = [0, 1, 2].map(() => ({ x: 0, y: 0, dx: 1, dy: 0 }));
  for (const [i, ink] of [255, 40, 0].entries()) bytes.set([ink, ink, ink, ink], ((9 * i + 4) * 9 + 4) * 4);
  assert.deepEqual(seamContrast(bytes, 9, patches), { sampled: 2, weak: 1 }, 'one that is all there, one of little ink, and none');
});
