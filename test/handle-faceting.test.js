// n-1214-130604. Only a round handle whose projected outline loses
// pixels qualifies. Keep corners, covers and off-screen shapes out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { decode, sigOf } from '../src/model.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { handleSilhouetteError } from '../src/handle-faceting.js';

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const { viewport } = pick('ipad-chrome')[0];

// A semicircular handle of outer radius 0.5, seen side-on. With an odd
// number of spans the top of its arch falls halfway between mesh rows.
function arch(segments, { width = viewport.width, height = viewport.height, port = 'port',
  balls = [], beads = [], sheet = false, m = identity } = {}) {
  const at = (i, n, r) => [r * Math.cos(Math.PI * i / n), r * Math.sin(Math.PI * i / n), 0];
  const V = new Float32Array(12 * ((segments + 1) * 16 + (sheet ? 4 : 0)));
  let count = 0;
  const put = p => V.set(p, 12 * count++);
  for (let i = 0; i <= segments; i++) for (let j = 0; j < 16; j++) {
    const phi = 2 * Math.PI * j / 16, p = at(i, segments, 0.4 + 0.1 * Math.cos(phi));
    p[2] = 0.1 * Math.sin(phi);
    put(p);
  }
  if (sheet) for (const x of [-0.9, 0.9]) for (const y of [-0.9, 0.9]) put([x, y, -0.4]);
  const path = Array.from({ length: 97 }, (_, i) => at(i, 96, 0.4));
  const tubes = [{ path, rho: 0.1, a: { kind: port }, b: { kind: port } }];
  return handleSilhouetteError(tubes, V, count, balls, beads, m, width, height);
}

test('o× has a handle, and Unfold as the surfaces without a cross-cap have it', () => {
  const m = decode('k=ox&p=aAb&c=2_0_1_o0/2.4_0_2_x0');
  assert.equal(sigOf(m).handles, 1);
  // (until Dec 2026 it had none: "I just noticed that o∗642 has no unfolding, so also check the completeness of the unfolding functionality")
  assert.ok(hypUnfoldKey(sigOf(m)));
  assert.ok(hypUnfoldKey(sigOf(decode('k=oo'))));
});

test('the gap on a round handle follows the projected chord error, including subpixel cases', () => {
  for (const { viewport: { width, height } } of pick('ipad-chrome,pixel-10,laptop')) {
    // A square projection keeps the mesh circles circular in this fixture.
    const size = Math.min(width, height);
    for (const segments of [7, 11, 21, 65]) {
      const px = arch(segments, { width: size, height: size });
      const expected = size / 4 * (1 - Math.cos(Math.PI / (2 * segments)));
      assert.ok(Math.abs(px - expected) < 0.011, [size, segments, px, expected].join(' '));
    }
  }
  assert.ok(arch(11, { width: viewport.height }) >= 2);
  assert.ok(arch(21, { width: viewport.height }) < 2);
});

test('intentional corners, other sheets, occlusion and clipped geometry give no evidence of faceting', () => {
  const size = { width: viewport.height };
  for (const port of ['neck', 'corner', 'mirror', 'spike']) assert.equal(arch(7, { ...size, port }), null);
  assert.equal(arch(7, { ...size, sheet: true }), 0);
  assert.equal(arch(7, { ...size, balls: [{ c: [0, 0, -0.2], R: 0.6 }] }), 0);
  assert.equal(arch(7, { ...size, beads: [{ c: [0, 0, -0.2], r: 0.6 }] }), 0);
  for (const k of [12, 13, 14]) {
    const m = identity.slice(); m[k] = 2;
    assert.equal(arch(7, { ...size, m }), 0);
  }
  const m = identity.slice(); m[15] = -1;
  assert.equal(arch(7, { ...size, m }), null);
});
