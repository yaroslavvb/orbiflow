import test from 'node:test';
import assert from 'node:assert/strict';
import { apply3, dot3, invIso } from '../src/tc-group.js';
import { catalog } from '../minimal/catalog.js';
import { surface } from '../minimal/surface.js';
import { solve } from '../minimal/symmetry.js';
import { det, I3, kernel, mul } from '../minimal/geometry.js';
import { paths } from '../minimal/paths.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { FRIEZE_INFO, WALLPAPER_INFO, parseSignature } from '../src/signature.js';

const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1e-6 * (1 + Math.abs(b[i])));

function checkPaths(s) {
  const ps = paths(s);
  assert.equal(new Set(ps.map(p => p.id)).size, ps.length);
  for (const [i, g] of s.generators.entries()) {
    const p = ps.find(p => p.generator === i);
    assert.ok(p, s.sig + ' ' + g.name);
    if (!g.what.flip) assert.ok(close(p.motion(TC_PERIOD), g.matrix), s.sig + ' ' + g.name);
    if (g.what.type === 'mirror') {
      const q = apply3(p.motion(.5), p.center);
      assert.ok(!close(q, p.center) && close(apply3(g.matrix, q), q), s.sig);
    }
  }
  for (const { id, frame, center, motion } of ps) {
    const label = s.sig + ' ' + id;
    assert.ok(close([det(frame)], [1]) && close(apply3(frame, s.G.origin), center), label);
    assert.ok(close(motion(0), I3) && !close(motion(.5), I3), label);
    assert.ok(close(mul(motion(.25), motion(.25)), motion(.5)), label);
    if (id.startsWith('orbit.')) {
      assert.ok(close(apply3(motion(.5), center), center), label);
      assert.ok(s.walls.every(w => dot3(w.normal, center) <= 1e-5), label);
    }
  }
}

test('each catalog entry supplies a coherent piece, inward maps and named generators', () => {
  assert.equal(catalog.length, new Set(catalog).size);
  const kinds = new Set();
  for (const sig of catalog) {
    const s = surface(sig);
    kinds.add(s.kind);
    assert.equal(s.spec.sig, sig);
    assert.ok(s.inradius > 0 && Number.isFinite(s.scale), sig);
    assert.ok(s.vertices.flat().every(Number.isFinite), sig);
    assert.equal(solve(s).walls.length, s.walls.length);
    for (const g of s.generators) assert.ok(g.name && s.walls[g.wall], sig);
    checkPaths(kernel(s));
    for (const { normal, matrix } of s.walls) {
      const neighbor = apply3(invIso(s.kind, matrix), s.center);
      assert.ok(dot3(normal, s.center) < 0 && dot3(normal, neighbor) > 0, sig);
      const back = apply3(matrix, neighbor);
      assert.ok(back.every((v, i) => Math.abs(v - s.center[i]) < 1e-5), sig);
    }
  }
  assert.deepEqual([...kinds].sort(), ['E', 'H', 'S']);
});

test('named paths centre on the requested features and distinguish repeated orders', () => {
  for (const [sig, ids] of [
    ['*642', ['orbit.6', 'orbit.4', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2']],
    ['733', ['orbit.7', 'orbit.3.0', 'orbit.3.1']], ['*iii', ['horo.0', 'horo.1', 'horo.2']],
    ['**', ['mirror.0', 'mirror.1', 'slide']], ['oo', ['handle.0', 'handle.1']],
  ]) {
    const s = kernel(surface(sig)), ps = paths(s);
    for (const id of ids) assert.ok(ps.some(p => p.id === id), id);
    if (sig === '*642') for (const p of ps.filter(p => p.id.startsWith('orbit.'))) {
      assert.ok(s.vertices.some(v => close(p.center, v)), p.id);
    }
  }
});

test('the flat menu and typed notation share the wallpaper-only boundary', () => {
  for (const sig of catalog) {
    const parsed = parseSignature(sig);
    assert.ok(!parsed.rosette && !parsed.frieze, sig);
  }
  for (const { key, sig } of Object.values(FRIEZE_INFO)) {
    for (const text of [key,sig]) assert.throws(()=>surface(text),/Friezes/);
  }
  for (const text of ['.', '*.', '5.', '∗7•']) assert.throws(()=>surface(text),/Rosettes/);
  for (const sig of Object.keys(WALLPAPER_INFO)) assert.equal(surface(sig).kind,'E',sig);
  for (const sig of ['*iii','*23i','23i']) assert.equal(surface(sig).kind,'H',sig);
});

test('typed notation goes through the parser, including groups outside the menu', () => {
  assert.equal(surface('∗∞∞∞').sig, '*iii');
  assert.equal(surface('2,3,11').sig, '2.3.11');
  assert.equal(surface('○').sig, 'o');
  for (const sig of ['', 'invalid', '23', '*238c']) assert.throws(() => surface(sig));
});

test('length, twist and flat metric change the walls and survive the address', () => {
  for (const spec of [
    { sig: '3333', p: '01a.a23', c: '2.63392_0_0' },
    { sig: '3333', p: '02a.a13', c: '2.8_0.1_0' },
    { sig: '**', e: '2' }, { sig: '**', e: '3' }, { sig: 'o', e: '1.7_0.18' },
    { sig: '2222', e: '12.30_2.5_0_1' },
  ]) {
    const s = surface(spec);
    assert.deepEqual(s.spec, spec);
    assert.deepEqual(surface(s.spec).walls, s.walls);
    const original = surface(spec.sig);
    if (original.spec.c !== spec.c || original.spec.e !== spec.e) assert.notDeepEqual(original.walls, s.walls);
  }
  for (const spec of [
    { sig: '3333', p: '012' }, { sig: '3333', c: '2_9_0' }, { sig: '**', e: 'bad' },
    { sig: '**', e: ['2'] }, { sig: '*532', e: '2' }, { sig: 'o', p: '012' },
  ]) assert.throws(() => surface(spec), /Invalid|construct/);
});

test('the solver fills only free entries and checks every fixed offset', () => {
  const s = surface('*642');
  const token = 'c2.0.0.1_t2.0.0.1';
  const tc = solve(s, token);
  assert.equal(tc.token, token);
  assert.deepEqual(tc.walls[s.generators[2].wall], { perm: [1, 0], time: 1, reverse: 0 });
  for (const sig of ['*237', '*532']) {
    const scene = surface(sig);
    const solved = solve(scene, { n: 2, col: [1, null, null], m: 12, time: [6, null, null] });
    assert.equal(solved.token, 'c2.1.1.1_t12.6.6.6');
    assert.throws(() => solve(scene, { n: 2, col: [1, null, 0] }), /No solution/);
    assert.throws(() => solve(scene, 't2.1.0.0'), /No solution/);
  }
});

test('opposite walls undo shifts, and time reversal changes the relation', () => {
  const strip = solve(surface('**'), 't6.0.0.1');
  assert.deepEqual(strip.walls.map(w => w.time).sort(), [0, 0, 1, 5]);
  const torus = surface('o');
  assert.equal(solve(torus, 'p3.120.201_t4.r2.2').token, 'c3.1.2_t4.r2.2');
  assert.equal(solve(torus, 'c3.0.0_t4.0.0').token, 'c3.0.0_t4.0.0');
  assert.throws(() => solve(torus, 't4.r2.1'), /No solution/);
  const quad = surface('*2223');
  const reduced = solve(quad, 'g1_t2.1.0.0');
  assert.equal(reduced.time.length, quad.generators.length);
  assert.ok(reduced.time.includes(1));
  assert.deepEqual(solve(quad, reduced.token).walls, reduced.walls);
  for (const request of ['t2.1', 'c2.0.3', 'p3.021.102', { n: 2, col: '11' }, { m: 2, time: [0, 2] },
    { n: 2, perms: [[1, 0], [1, 0]] }, { rev: 1 }, { n: 2, col: Array(2) }]) {
    assert.throws(() => solve(torus, request));
  }
});
