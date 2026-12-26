import test from 'node:test';
import assert from 'node:assert/strict';
import { badSpec, defaultBad, featuresBad, piecesBad, badDiagram } from '../src/bad.js';
import { sphereKey } from '../src/sphere.js';
import { euclidKey } from '../src/euclid-model.js';

test('badSpec covers all 4 compact Thurston bad families and sub-$2 cusped signatures with exact rational chi', () => {
  const cases = [
    ['3',     'cone',        4,  3, '4/3'],
    ['23',    'cones',       5,  6, '5/6'],
    ['*3',    'corner',      2,  3, '2/3'],
    ['*23',   'corners',     5, 12, '5/12'],
    ['(13)',  'cone',       14, 13, '14/13'],
    ['2(13)', 'cones',      15, 26, '15/26'],
    ['*(99)', 'corner',    100, 198, '50/99'], // reduced!
    ['*2(13)','corners',    15, 52, '15/52'],
    ['∞',     'cusp',        1,  1, '1'],
    ['3∞',    'cusp',        1,  3, '1/3'],
    ['2∞',    'cusp',        1,  2, '1/2'],
    ['*∞',    'cusp-mirror', 1,  2, '1/2'],
    ['*3∞',   'cusp-mirror', 1,  6, '1/6'],
  ];

  for (const [sig, type, rawN, rawD, text] of cases) {
    const sp = badSpec(sig);
    assert.ok(sp, `should recognize bad orbifold ${sig}`);
    assert.equal(sp.type, type, `${sig} type`);
    assert.equal(sp.chiText, text, `${sig} chiText`);
    assert.ok(Math.abs(sp.chi - rawN / rawD) < 1e-12, `${sig} numeric chi`);
    assert.ok(sp.explanation.length > 20, `${sig} has mathematical explanation`);
    assert.ok(sp.tries.length >= 2, `${sig} has nearest valid suggestions`);
    for (const t of sp.tries) {
      assert.equal(badSpec(t), null, `suggestion ${t} for ${sig} must itself be valid, not bad`);
    }
  }

  // Exact tries for famous spindle 23
  const sp23 = badSpec('23');
  assert.deepEqual(sp23.tries, ['22', '33', '223', '237']);

  // Structured object inputs & permuted orders
  assert.equal(badSpec({ orders: [2, 3], handles: 0, mirrors: [] }).type, 'cones');
  assert.equal(badSpec({ orders: [], handles: 0, mirrors: [[3]] }).type, 'corner');
  assert.equal(badSpec({ orders: [Infinity], handles: 0, mirrors: [] }).type, 'cusp');
  assert.equal(badSpec('32').key, '23');
  assert.equal(badSpec('*32').key, '*23');
  assert.equal(badSpec('∞3').key, '3∞');
  assert.equal(badSpec('*∞3').key, '*3∞');
  assert.equal(badSpec('(12)3').key, '3(12)');
});

test('badSpec rejects all good spherical, Euclidean, and hyperbolic orbifolds', () => {
  const validSigs = [
    '1', '*', 'x', '22', '33', '*22', '*55', '2*', '3*', '2x', '5x',
    '222', '*222', '2*2', '3*2', '332', '*332', '432', '*432', '532', '*532',
    '2222', 'o', '*632', '632', '*442', '*333', '22i', '2*i', '*22i', 'ii', 'ix', 'i*', '*ii',
    '237', '*237', '3333', '23∞', '*23∞', '3*∞', '23x', 'o2', 'ff', '22f', '*|*|*',
  ];
  for (const sig of validSigs) {
    assert.equal(badSpec(sig), null, `valid orbifold ${sig} must not be classified as bad`);
  }
  // Sanity: every bad orbifold is also rejected by sphereKey and euclidKey
  for (const b of ['3', '23', '*3', '*23', '∞', '3∞', '*∞', '*3∞']) {
    assert.equal(sphereKey(b), null);
    assert.equal(euclidKey(b), null);
  }
});

test('piecesBad and badDiagram produce exact Contract E 3D pieces and finite holonomy obstruction diagrams', () => {
  const allBad = ['3', '23', '*3', '*23', '(12)', '3(12)', '*(12)', '*3(12)', '∞', '3∞', '*∞', '*3∞'];
  for (const sig of allBad) {
    const st = defaultBad(sig);
    assert.equal(st.kind, 'B');

    const feats = featuresBad(st);
    assert.ok(feats.length >= 1 && feats.length <= 2);

    const pcs = piecesBad(st);
    assert.equal(pcs.length, 1);
    const isMirror = st.mirrors.length > 0;
    if (isMirror) {
      assert.equal(pcs[0].shape, 'plate');
      assert.deepEqual(pcs[0].plate.corners, st.mirrors[0]);
    } else {
      assert.equal(pcs[0].shape, 'ball');
      assert.equal(pcs[0].ends.length, st.orders.length);
    }

    const diag = badDiagram(st);
    assert.equal(diag.kind, 'B');
    assert.equal(diag.mirror, isMirror);
    assert.ok(diag.wedges.length >= 2);
    for (const w of diag.wedges) {
      assert.ok(w.pts.length >= 10);
      for (const [x, y] of w.pts) assert.ok(Number.isFinite(x) && Number.isFinite(y));
    }
    assert.equal(diag.mirrorWalls.length > 0, isMirror);
    assert.ok(Number.isFinite(diag.collisionArc.cx) && Number.isFinite(diag.collisionArc.cy));
    assert.ok(Number.isFinite(diag.collisionArc.r) && diag.collisionArc.r > 0);
    assert.ok(diag.topPole.label.length > 0 && diag.botPole.label.length > 0);
    assert.ok(diag.caption.includes('Bad orbifold'));
    assert.ok(diag.tries.length >= 2);
  }
});

test('every sum that the picture of a bad orbifold writes at its poles is true, for each order from 2 to 99 and each two of them', () => {
  // (until Thu 24 Dec 2026 the sheets round 7 were told as "7 × (51°) = 360°": a seventh of a turn in whole degrees, and 78 of the 98 orders do not divide 360)
  const order = (n) => (n === Infinity ? '∞' : n > 9 ? `(${n})` : String(n)), all = [...Array.from({ length: 98 }, (_, i) => i + 2), Infinity];
  let sums = 0;
  for (const star of ['', '*']) for (const [i, p] of all.entries()) for (const q of [1, ...all.slice(i + 1)]) {
    const name = star + order(p) + (q === 1 ? '' : order(q)), { topPole, botPole } = badDiagram(defaultBad(name));
    for (const { label } of [topPole, botPole]) {
      const m = /^(\d+) × \((2?)π\/(\d+)\) ([=≈]) (?:(\d+)°|2π)/.exec(label);
      assert.ok(m || !/[=≈×]/.test(label), `${name}: "${label}"`);
      if (!m) continue;
      const [, n, two, part, is, deg = 360] = m, sum = (n * (two ? 360 : 180)) / part;
      sums++;
      assert.ok(is === '=' ? Number(deg) === sum : Number(deg) !== sum && Math.abs(deg - sum) <= 0.5, `${name}: "${label}", and it is ${sum}°`);
      assert.ok(!/≠/.test(label) || Number(deg) !== 360, `${name}: "${label}"`);
    }
  }
  assert.ok(sums > 15000, `${sums} sums`);
});
