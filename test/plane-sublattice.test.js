// plane-sublattice.test.js — Principle 0 sweep of colour- and time-preserving translation sublattices
// across all 17 wallpaper groups, all 7 frieze groups, cyclic/permutation colourings, time offsets,
// combined colour+time, skewed flat tori, and non-tc prints (n-1214-204632).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { modelOf } from '../src/flat.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { baseFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcGet, tcInfo, tcSetInfo, tcImages } from '../src/tc-store.js';
import { tcGens, tcCheck, tcPlan, tcLocate } from '../src/tc-kernel.js';
import { computeFlatTcSublattice, planeSublatticeVectors, resetPlaneSublatticeMemo } from '../src/plane-sublattice.js';
import { printOf } from '../src/prints.js';
import { sceneEuclid } from '../src/euclid-scene.js';

const WALLPAPERS = [
  'o', '2222', '442', '333', '632',
  '**', '*x', 'xx', '*2222', '22*', '22x', '2*22',
  '*442', '4*2', '*333', '3*3', '*632',
];
const FRIEZES = ['ii', '22i', '*ii', '2*i', '*22i', 'i*', 'ix'];

function findValidCyclicVectors(base, modN, limit = 3) {
  const gens = tcGens(base, 0);
  if (!gens || !gens.length) return [];
  const k = gens.length;
  const out = [];
  const vec = new Array(k).fill(0);
  const dfs = (idx) => {
    if (out.length >= limit) return;
    if (idx === k) {
      if (vec.every((v) => v === 0)) return;
      const a = { sig: base.tcSig, set: 0, n: modN, generic: false, col: vec.slice(), perms: [], m: 1, time: [] };
      const ok = tcCheck(base, 0, tcImages(a, k), 1);
      if (ok && ok.ok) out.push(vec.slice());
      return;
    }
    for (let v = 0; v < modN; v++) {
      vec[idx] = v;
      dfs(idx + 1);
      if (out.length >= limit) return;
    }
  };
  dfs(0);
  return out;
}

function assertSublatticeMatchesPlan(base, a, label) {
  tcClear();
  tcSet({ ...a, sig: base.tcSig });
  const plan = tcPlan(base, base.tcSig, null, true);
  assert.ok(plan && plan.tc && plan.domain, `${label}: tcPlan must succeed (${tcInfo().problem})`);

  const sub = computeFlatTcSublattice(base, tcGet());
  assert.ok(sub && sub.e1, `${label}: computeFlatTcSublattice must return a sublattice`);
  const p0 = plan.tc.p0;
  const loc1 = tcLocate(plan.tc, [p0[0] + sub.e1[0], p0[1] + sub.e1[1]]);
  assert.equal(loc1.vi, 0, `${label}: sub.e1 must preserve colour & time (got vi=${loc1.vi})`);

  if (base.frieze) {
    assert.equal(sub.frieze, true, `${label}: frieze flag`);
    assert.equal(sub.e2, null, `${label}: frieze must wrap 1D only (e2 === null)`);
    assert.equal(sub.index, plan.domain.tcCells, `${label}: frieze sublattice index matches tcPlan`);
    const ratio = Math.hypot(sub.e1[0], sub.e1[1]) / Math.hypot(base.e1[0], base.e1[1]);
    assert.ok(Math.abs(ratio - sub.index) < 1e-6, `${label}: |e1|/|base.e1|=${ratio} expected ${sub.index}`);
    return sub.index;
  }

  assert.equal(sub.frieze, false, `${label}: wallpaper frieze=false`);
  assert.ok(sub.e2, `${label}: wallpaper has two basis vectors`);
  const loc2 = tcLocate(plan.tc, [p0[0] + sub.e2[0], p0[1] + sub.e2[1]]);
  assert.equal(loc2.vi, 0, `${label}: sub.e2 must preserve colour & time (got vi=${loc2.vi})`);

  // Every small integer combination also preserves colour & time
  for (const k1 of [-1, 0, 1]) {
    for (const k2 of [-1, 0, 1]) {
      const x = p0[0] + k1 * sub.e1[0] + k2 * sub.e2[0];
      const y = p0[1] + k1 * sub.e1[1] + k2 * sub.e2[1];
      assert.equal(tcLocate(plan.tc, [x, y]).vi, 0, `${label}: (${k1},${k2}) combination in ker`);
    }
  }

  // Exact minimal index matches tcPlan's kernel cell count and determinant ratio
  const detBase = Math.abs(base.e1[0] * base.e2[1] - base.e1[1] * base.e2[0]);
  const detSub = Math.abs(sub.e1[0] * sub.e2[1] - sub.e1[1] * sub.e2[0]);
  const detRatio = detSub / detBase;
  assert.equal(sub.index, plan.domain.tcCells, `${label}: wallpaper sublattice index matches tcPlan`);
  assert.ok(Math.abs(detRatio - sub.index) < 1e-6, `${label}: det ratio ${detRatio} expected ${sub.index}`);

  // Exact lattice equality with tcPlan's (domain.e1, domain.e2): each vector of plan.domain is an integer
  // combination of (sub.e1, sub.e2)
  const d = sub.e1[0] * sub.e2[1] - sub.e1[1] * sub.e2[0];
  const inv = [sub.e2[1] / d, -sub.e2[0] / d, -sub.e1[1] / d, sub.e1[0] / d];
  for (const v of [plan.domain.e1, plan.domain.e2]) {
    const u0 = inv[0] * v[0] + inv[1] * v[1];
    const u1 = inv[2] * v[0] + inv[3] * v[1];
    assert.ok(Math.abs(u0 - Math.round(u0)) < 1e-6 && Math.abs(u1 - Math.round(u1)) < 1e-6,
      `${label}: tcPlan basis vector [${v}] must be integer combination of sublattice (${u0}, ${u1})`);
  }
  return sub.index;
}

test('exact colour+time sublattice sweep across all 17 wallpaper groups and all 7 frieze groups', () => {
  let checked = 0;
  let nontrivialIndexCount = 0;

  for (const sig of [...WALLPAPERS, ...FRIEZES]) {
    tcClear();
    const m = makeModel(sig);
    assert.equal(m.kind, 'E', `${sig}: flat model`);
    const base = baseFluidDomain(m);
    assert.ok(base && !base.rosette, `${sig}: non-rosette flat base domain`);

    const vecs2 = findValidCyclicVectors(base, 2, 2);
    const vecs3 = findValidCyclicVectors(base, 3, 2);
    const vecs4 = findValidCyclicVectors(base, 4, 1);

    // Cyclic colourings c2, c3, c4
    for (const col of vecs2) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 2, generic: false, col, perms: [], m: 1, time: [] }, `${sig} c2.${col.join('.')}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }
    for (const col of vecs3) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 3, generic: false, col, perms: [], m: 1, time: [] }, `${sig} c3.${col.join('.')}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }
    for (const col of vecs4) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 4, generic: false, col, perms: [], m: 1, time: [] }, `${sig} c4.${col.join('.')}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }

    // Time-only offsets t2 and t3
    if (vecs2.length) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 1, generic: false, col: [], perms: [], m: 2, time: vecs2[0] }, `${sig} t2.${vecs2[0].join('.')}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }
    if (vecs3.length) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 1, generic: false, col: [], perms: [], m: 3, time: vecs3[0] }, `${sig} t3.${vecs3[0].join('.')}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }

    // Combined colour + time (c2 + t3 -> up to index 6)
    if (vecs2.length && vecs3.length) {
      const idx = assertSublatticeMatchesPlan(base, { set: 0, n: 2, generic: false, col: vecs2[0], perms: [], m: 3, time: vecs3[0] }, `${sig} c2+t3`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }
  }

  // Non-cyclic S3 permutation colouring (p3) on mirror & rotation wallpapers
  for (const [sig, text] of [['*442', 'p3.102.021.012'], ['*632', 'p3.102.021.012'], ['*2222', 'p3.102.021.102.021']]) {
    tcClear();
    const m = makeModel(sig);
    const base = baseFluidDomain(m);
    const parsed = tcParse(text);
    assert.ok(parsed, `${sig} ${text}: parses`);
    const ok = tcCheck(base, parsed.set, tcImages(parsed, tcGens(base, parsed.set).length), parsed.m);
    if (ok && ok.ok) {
      const idx = assertSublatticeMatchesPlan(base, parsed, `${sig} ${text}`);
      checked++;
      if (idx > 1) nontrivialIndexCount++;
    }
  }

  assert.ok(checked >= 90, `expected broad Principle 0 sweep across all 24 flat groups (checked=${checked})`);
  assert.ok(nontrivialIndexCount >= 40, `expected many nontrivial sublattice indices > 1 (got ${nontrivialIndexCount})`);
  tcClear();
});

test('his exact 442 tc=c2.1.0 view gives the index-2 diagonal checkerboard sublattice and respects print kind + memo', () => {
  tcClear();
  resetPlaneSublatticeMemo();
  const m = makeModel('442');
  const fm = modelOfEuclid(m.st);
  const baseLen = Math.hypot(fm.v1[0], fm.v1[1]);

  // Plain 442 (no tc): exact uncoloured lattice
  const [p1, p2] = planeSublatticeVectors(m, fm, 'scrolls');
  assert.deepEqual(p1, fm.v1);
  assert.deepEqual(p2, fm.v2);

  // Activate his exact tc=c2.1.0
  const parsed = tcParse('c2.1.0');
  tcSet({ ...parsed, sig: tcSigOf(m) });
  tcSetInfo({ sig: tcSigOf(m), problem: 'sentinel', index: 7 });

  // Scrolls and Clocks get the diagonal index-2 checkerboard sublattice
  const scrollVecs = planeSublatticeVectors(m, fm, 'scrolls');
  const scrollVecs2 = planeSublatticeVectors(m, fm, 'scrolls');
  assert.equal(scrollVecs, scrollVecs2, '60 Hz calls reuse memoized sublattice vectors');
  assert.equal(tcInfo().problem, 'sentinel', 'pure sublattice computation never mutates tcInfo');

  const [e1, e2] = scrollVecs;
  assert.ok(Math.abs(Math.hypot(e1[0], e1[1]) - Math.SQRT2 * baseLen) < 1e-6, 'diagonal length sqrt(2)*|v1|');
  assert.ok(Math.abs(Math.hypot(e2[0], e2[1]) - Math.SQRT2 * baseLen) < 1e-6, 'diagonal length sqrt(2)*|v2|');
  assert.ok(Math.abs(e1[0] * e2[0] + e1[1] * e2[1]) < 1e-6, 'diagonal sublattice basis is orthogonal');
  const detRatio = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) / Math.abs(fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0]);
  assert.ok(Math.abs(detRatio - 2) < 1e-6, 'exact index 2 sublattice');

  const clockVecs = planeSublatticeVectors(m, fm, 'clocks');
  assert.equal(clockVecs, scrollVecs, 'Clocks shares the same memoized colour+time sublattice');

  // Non-tc print (chain) keeps the uncoloured lattice
  const [c1, c2] = planeSublatticeVectors(m, fm, 'chain');
  assert.deepEqual(c1, fm.v1);
  assert.deepEqual(c2, fm.v2);

  tcClear();
});

test('the Pebbles of the plain torus repeat after two copies each way, as their four colours do', () => {
  tcClear();
  for (const [len, tw] of [[Math.SQRT2, 0], [3, 0.3], [0.8, -0.2]]) {
    const m = makeModel('o');
    m.st.len = len; m.st.tw = tw;
    const fm = modelOfEuclid(m.st), stones = printOf(m, null, 'pebbles'), { cones } = sceneEuclid(m.st, 6), at = new Map(cones.map((c) => [`${c.p[0].toFixed(4)},${c.p[1].toFixed(4)}`, stones[0].cosetColors[c.coset]]));
    const same = ([x, y]) => { let n = 0; for (const c of cones) { const other = at.get(`${(c.p[0] + x).toFixed(4)},${(c.p[1] + y).toFixed(4)}`); if (!other) continue; n++; if (other !== at.get(`${c.p[0].toFixed(4)},${c.p[1].toFixed(4)}`)) return false; } return n > 3; };
    for (const v of planeSublatticeVectors(m, fm, 'pebbles')) assert.ok(same(v), `len ${len}, tw ${tw}: a pebble has another colour one repeat on`);
    for (const v of [fm.v1, fm.v2]) assert.ok(!same(v), 'and it has after one copy');
    assert.deepEqual(planeSublatticeVectors(m, fm, 'quotient'), [fm.v1, fm.v2]);
  }
  const pillow = makeModel('2222'), fm = modelOf(pillow.st);
  assert.deepEqual(planeSublatticeVectors(pillow, fm, 'pebbles'), [fm.v1, fm.v2]);
});

test('skewed 2222 and o flat tori keep exact kernel sublattices under c2, c3, and t2', () => {
  for (const [sig, len, tw, text] of [
    ['2222', 2.4, 0.7, 'c2.1.0.0'],
    ['2222', 2.4, 0.7, 'c2.1.1.0'],
    ['2222', 2.4, 0.7, 't2.1.0.1'],
    ['o', 2.2, 0.6, 'c3.1.2'],
    ['o', 2.2, 0.6, 'c2.1.0_t3.0.1'],
  ]) {
    tcClear();
    resetPlaneSublatticeMemo();
    const m = makeModel(sig);
    m.st.len = len;
    m.st.tw = tw;
    const base = baseFluidDomain(m);
    const parsed = tcParse(text);
    const idx = assertSublatticeMatchesPlan(base, parsed, `${sig}(len=${len},tw=${tw}) ${text}`);
    assert.ok(idx >= 2, `${sig} ${text}: expected nontrivial index >= 2 (got ${idx})`);

    const fm = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
    const [lv1, lv2] = planeSublatticeVectors(m, fm, 'scrolls');
    assert.ok(lv1 && lv2, `${sig}: planeSublatticeVectors returns 2D basis`);
    const detFm = Math.abs(fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0]);
    const detSub = Math.abs(lv1[0] * lv2[1] - lv1[1] * lv2[0]);
    assert.ok(Math.abs(detSub / detFm - idx) < 1e-6, `${sig}: detSub/detFm matches index ${idx}`);
  }
  tcClear();
});
