// Unfold hyperbolic Paisley print (n-1216-124234, Hub #379):
// Every hyperbolic orbifold (both GROWN and fallback) places a crisp Paisley comma motif strictly inside its
// fundamental domain with zero overlap across cell walls, G-copies, or peer commas.
import test from 'node:test';
import assert from 'node:assert/strict';

import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature, sigOf } from '../src/model.js';
import { hypUnfoldKey, buildUnfoldHyp } from '../src/unfold-hyp.js';
import { defFor, defForMirrors, defForRims, buildOrbifold } from '../src/vendor/folding/hyperbolic/orbifolds.js';
import { buildDomain } from '../src/vendor/folding/hyperbolic/domain.js';
import { lambertPolygon } from '../src/vendor/folding/hyperbolic/kaleido.js';
import { form, dist, apply } from '../src/vendor/folding/hyperbolic/h2.js';
import { GROWN, marksOf, commaDiscs, bakePrint } from '../src/vendor/folding/hyperbolic/print.js';

function assertDomainPaisley(O, D, label) {
  const ms = marksOf(O);
  assert.ok(ms.length >= 1, `${label}: expected at least 1 comma mark`);

  const allDiscs = [];
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    for (const v of [m.x, m.y, m.turn, m.sigma, m.e, m.tip]) {
      assert.ok(Number.isFinite(v), `${label} mark ${i}: non-finite field`);
    }
    assert.ok(Math.hypot(m.x, m.y) < 1, `${label} mark ${i}: head outside Poincaré disc`);
    assert.ok(m.sigma > 0, `${label} mark ${i}: sigma must be positive`);
    allDiscs.push(commaDiscs(m, 96));
  }

  let minWall = Infinity;
  let far = 0;
  for (const ds of allDiscs) {
    for (const d of ds) {
      far = Math.max(far, Math.acosh(Math.max(1, d.c[2])) + d.R);
      for (const e of D.edges) {
        const cl = Math.asinh(form(d.c, e.normal)) - d.R;
        if (cl < minWall) minWall = cl;
      }
    }
  }
  assert.ok(minWall > 1e-3, `${label}: comma crosses or touches fundamental domain wall (minWall=${minWall})`);

  const cells = O.K.cellsNear([0, 0, 1], 2 * far + 0.5).filter((c) => O.inG(c));
  let minGap = Infinity;
  for (const cell of cells) {
    const isId = cell.word.length === 0;
    for (let i = 0; i < allDiscs.length; i++) {
      for (let j = 0; j < allDiscs.length; j++) {
        if (isId && i === j) continue;
        for (const d1 of allDiscs[i]) {
          for (const d2 of allDiscs[j]) {
            const gap = dist(d1.c, apply(cell.M, d2.c)) - (d1.R + d2.R);
            if (gap < minGap) minGap = gap;
          }
        }
      }
    }
  }
  assert.ok(minGap > 1e-3, `${label}: comma overlaps a G-copy or peer comma (minGap=${minGap})`);
  return { ms, minWall, minGap };
}

test('GROWN orbifolds (237, 2223, 3*4, *237) remain intact and non-overlapping', () => {
  assert.deepEqual(Object.keys(GROWN).sort(), ['*237', '2223', '237', '3*4']);
  for (const sig of ['237', '2223', '3*4', '*237']) {
    const key = hypUnfoldKey(sigOf(makeModel(parseSignature(sig))));
    const sc = buildUnfoldHyp(key);
    assert.ok(sc && sc.hyp && sc.hyp.O && sc.hyp.D);
    const { ms } = assertDomainPaisley(sc.hyp.O, sc.hyp.D, sig);
    assert.equal(ms.length, GROWN[sc.hyp.O.id].length, `${sig}: GROWN count preserved`);
  }
});

test('2225 and every FAMOUS + defFor* hyperbolic orbifold has non-overlapping Paisley commas inside its fundamental domain', () => {
  const keys = new Set();
  for (const entry of FAMOUS.entries) {
    const k = hypUnfoldKey(sigOf(makeModel(parseSignature(entry.sig))));
    if (k && k.startsWith('h:')) keys.add(k);
  }
  for (const sig of ['2225', '2224', '2226', '238', '334', '2,3,50', '*2,3,50', '*2224', '2*4', '234567', '*2*3', 'i*2']) {
    const k = hypUnfoldKey(sigOf(makeModel(parseSignature(sig))));
    if (k && k.startsWith('h:')) keys.add(k);
  }

  let swept = 0;
  for (const key of keys) {
    const sc = buildUnfoldHyp(key);
    if (!sc || !sc.hyp || !sc.hyp.O || !sc.hyp.D || sc.hyp.crosscap || sc.group.fold === 'handle') continue;
    if (!sc.hyp.O.K || !sc.hyp.O.inG) continue;
    swept++;
    const { ms } = assertDomainPaisley(sc.hyp.O, sc.hyp.D, key);
    if (key === 'h:2.2.2.5') {
      assert.ok(ms.length >= 2, `h:2.2.2.5 should have a multi-comma Paisley motif (got ${ms.length})`);
    }
  }
  assert.ok(swept >= 65, `expected broad sweep of >= 65 hyperbolic orbifolds, got ${swept}`);

  // Direct defFor / defForMirrors / defForRims definitions (including multi-mirror and half-funnel)
  const directDefs = [
    defFor({ cones: [2, 4], corners: [3] }),
    defForMirrors({ cones: [], mirrors: [[2], [3]] }),
    defForRims({ cones: [2], mirrors: [[3]], funnels: 1 }),
    defForRims({ mirrors: [[]], halves: 4 }),
  ];
  for (const def of directDefs) {
    assert.ok(def, 'direct defFor* definition must exist');
    const O = buildOrbifold(def);
    const D = buildDomain(O, O.seedOf(def.presets[0]));
    assertDomainPaisley(O, D, `def:${O.id}`);
  }
});

test('fallback respects non-zero O.turn and bakePrint produces valid shape textures', () => {
  const O = buildOrbifold({
    id: '2225-turned',
    label: '2225-turned',
    surface: 'sphere',
    shape: 'pillow',
    topology: 'turned 2225',
    polygon: () => lambertPolygon(5),
    glued: [1, 1, 1, 1],
    turn: 0.9,
    presets: [{ name: 'Envelope', at: 'centre' }],
  });
  const D = buildDomain(O, O.seedOf(O.presets[0]));
  assertDomainPaisley(O, D, '2225-turned');

  for (const key of ['h:2.2.2.5', 'h:*2.2.2.3', 'h:2.3.i', 'h:fff']) {
    const sc = buildUnfoldHyp(key);
    const p = bakePrint(sc.hyp.O, sc.hyp.D, { size: 128 });
    assert.equal(p.mode, 3);
    assert.equal(p.kind, 'shapes');
    assert.equal(p.tex.data.length, 128 * 128);
    let inside = 0, outside = 0;
    for (let i = 0; i < p.tex.data.length; i++) {
      if (p.tex.data[i] < 128) inside++;
      else if (p.tex.data[i] > 128) outside++;
    }
    assert.ok(inside > 50 && outside > 50, `${key}: baked print should have both comma interior (${inside}) and exterior (${outside})`);
  }
});
