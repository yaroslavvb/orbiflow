// Sat 12 Dec 17:52, episode 13464. The half plane brought the sides of the
// seventeen twos' pebbles close enough to see daylight under the curved rim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHypFillMeshData } from '../src/chain-gl-geom.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { chartGeom } from '../src/chart.js';
import { dist, tx } from '../src/hyp.js';
import { makeModel } from '../src/model.js';
import { rims } from '../src/pattern.js';
import { PEBBLE, printOf } from '../src/prints.js';
import { subdivideH2 } from '../src/smooth.js';
import { pick } from '../tools/lib/devices.mjs';

test('the antialias fringe of each hyperbolic Pebble follows every segment of its smooth rim', () => {
  const key = p => Array.from(p, Math.fround).join(',');
  const edge = (p, q) => [key(p), key(q)].sort().join('/');
  let closed = 0, open = 0;
  for (const sig of ['2'.repeat(17), '2'.repeat(24), '234567', '*222222222', '3333', '23i', 'o2', 'off']) {
    const cells = printOf(makeModel(sig), {}, 'pebbles');
    for (const [feature, [body, rim]] of Object.entries(cells)) {
      const { data } = buildHypFillMeshData(body), sides = new Set();
      // The first triangle of each fringe quad has two full-strength corners.
      for (let i = 0; i < data.length; i += 24) {
        if (!data[i + 6] && !data[i + 14] && data[i + 22]) {
          sides.add(edge(data.subarray(i, i + 3), data.subarray(i + 8, i + 11)));
        }
      }
      const { pts } = subdivideH2(rim);
      const end = pts.length - (rim.open ? 1 : 0);
      for (let i = 0; i < end; i++) {
        assert.ok(sides.has(edge(pts[i], pts[(i + 1) % pts.length])), `${sig} ${feature}, rim segment ${i}`);
      }
      if (rim.open) open++; else closed++;
    }
  }
  assert.ok(closed && open);
});

test('rounding a long cell leaves its Pebble inside the wall, without flattening its shoulders', () => {
  let oversized = 0;
  for (const sig of ['3333', '234567', '222f', ...Array.from({ length: 20 }, (_, i) => '2'.repeat(i + 5))]) {
    const m = makeModel(sig), cells = printOf(m, {}, 'pebbles');
    const walls = rims(m, {}, 1, { own: 1, make: info => info });
    for (const [key, info] of Object.entries(walls)) {
      if (info.open) continue;
      const origin = info.pt(0, 0), rim = cells[key][1];
      const rounded = info.round(info.rs);
      const scale = dist(origin, rim[0]) / rounded[0];
      if (scale < PEBBLE - 1e-6) oversized++;
      assert.ok(scale > 0 && scale <= PEBBLE + 1e-6);
      for (let i = 0; i < rim.length; i++) {
        const r = dist(origin, rim[i]);
        assert.ok(r < info.rs[i], `${sig} ${key} ray ${i} crosses the wall`);
        assert.ok(Math.abs(r - scale * rounded[i]) < 1e-6, `${sig} ${key} ray ${i} changed the outline`);
      }
    }
  }
  assert.ok(oversized > 0);
});

test('a distant copy in the fill list cannot displace a near copy in the high-detail rim list', () => {
  const { width: W, height: H } = pick('ipad-chrome')[0].viewport;
  const G = chartGeom('disc', W, H, 0, 1);
  const cell = printOf(makeModel('3333'), {}, 'pebbles').f0;
  const copies = [tx(5), tx(0)].map(T => ({ p: [T[2], T[5], T[8]], T }));
  // Retain the data in the GPU buffers between draws, just as WebGL does.
  const draws = {};
  let target, read;
  const bind = (slot, buffer, offset) => { read = { name: slot.name, buffer, offset }; };
  const gl = {
    bindBuffer(_, buf) { target = buf; },
    bufferSubData(_, offset, data) { target.set(data, offset / 4); },
    drawArraysInstanced(_, first, count, instances) {
      const { name, buffer, offset } = read;
      draws[name] = Array.from({ length: instances }, (_, i) => buffer[offset / 4 + 9 * i + 8]);
    },
    useProgram() {}, uniform1f() {}, uniform2f() {}, uniform4f() {},
  };
  const ctx = {
    gl, commaP: { u: {} }, ribbonP: { u: {} }, _strandCounts: {},
    getFillPolyEntry: () => ({ slot: { name: 'fill' } }),
    getPolyEntry: () => ({ hi: { name: 'near' }, lo: { name: 'far' }, hiFactor: 0.1 }),
    bindCommaInstAttrib: bind, bindInstAttrib: bind, ensureInstCap() {}, setChartUniforms() {},
    strandWmaxPad: () => 2, ribbonWmax: () => 2,
  };
  for (const tier of ['inst', 'loInst', 'midInst', 'tinyInst']) {
    ctx[tier + 'Buf'] = new Float32Array(36);
    ctx[tier + 'Vbo'] = new Float32Array(36);
  }
  drawRibbonsLayer(ctx, {
    collar: [cell], n: 1, byF: [copies], W, H, G, isDisc: true, lod: 0,
    colors: ['#0072B2'], edgeRgb: [0, 0, 0], selC: new Set(),
  });
  const far = Math.fround(Math.cosh(5));
  assert.deepEqual(draws, { fill: [far, 1], far: [far], near: [1] });
});
