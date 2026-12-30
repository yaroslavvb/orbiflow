// A colouring and a timing on a surface ("Time + Color"): the fluid's piece is the kernel's, and the jets laid on it
// are carried into themselves by every generator, with the colour and the time that the generator was given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, shift, settle, refreshView } from '../src/model.js';
import { straightStep, fromDisc, ORIGIN, apply, dist, inv, tx, ty } from '../src/hyp.js';
import { buildFluidDomain, tcSigOf, tcPlanOn, domainShapeKey, picToDomMatrix, foldPoint, foldSpherePoint, tcLatticeRemap } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo, tcParse, tcText, tcImages } from '../src/tc-store.js';
import { tcGroup, tcGens, tcGenSets, tcRows, tcCheck, tcLocate, tcViewInto, tcToldAnew, tcStanding } from '../src/tc-kernel.js';
import { buildJets, jetPackets, TC_MAX_JETS } from '../src/jets.js';
import { apply3, mul3, offsetsFit, offsetsOpen } from '../src/tc-group.js';

/** The surface `sig` with the assignment `text` on: { m, base, baseJets, d, js, gens, images }. */
function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  const base = buildFluidDomain(m), baseJets = buildJets(m, base);
  const a = tcParse(text);
  assert.ok(a, 'the text of the assignment reads');
  tcSet({ ...a, sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  const gens = tcGens(base, a.set);
  return { m, base, baseJets, d, js: d && d.tc ? buildJets(m, d) : null, gens, images: tcImages(a, gens.length), a };
}

const near = (a, b, tol) => Math.abs(a - b) <= tol;
const wrap = (x) => x - Math.floor(x);
const wrapD = (x) => x - Math.round(x);

/** Where a jet stands, in the coordinates of its domain's own plane, sphere or hyperboloid. */
function placeOf(d, j) {
  if (d.kind === 'H') return j.q;
  if (d.kind === 'S') return j.p;
  return [j.uv[0] * d.e1[0] + j.uv[1] * d.e2[0], j.uv[0] * d.e1[1] + j.uv[1] * d.e2[1], 1];
}

/** Whether the points a and b of the domain's space are one point of the fluid's piece (images by a symmetry that costs nothing). */
function samePlace(d, a, b) {
  if (d.kind === 'H') {
    const fa = foldPoint(d, a).q, fb = foldPoint(d, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) < 1e-6 * (1 + fa[2]);
  }
  if (d.kind === 'S') {
    const fa = foldSpherePoint(d, a).q, fb = foldSpherePoint(d, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1], fa[2] - fb[2]) < 1e-7;
  }
  const uv = (p) => [d.inv[0] * p[0] + d.inv[1] * p[1], d.inv[2] * p[0] + d.inv[3] * p[1]];
  const ua = uv(a), ub = uv(b);
  return d.syms.some((s) => {
    const du = wrapD(s.M[0] * ua[0] + s.M[1] * ua[1] + s.t[0] - ub[0]), dv = wrapD(s.M[2] * ua[0] + s.M[3] * ua[1] + s.t[1] - ub[1]);
    return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-7;
  });
}

/**
 * Every generator carries the jets into the jets: the image of each one stands where a copy of the same nozzle
 * stands, and that copy has the colour the generator's permutation gives and runs the generator's part of the
 * period behind.
 */
function assertCarried(lay0, label) {
  const { d, js, gens, images, a } = lay0;
  assert.ok(d && d.tc && js, `${label}: the assignment is met (${tcInfo().problem})`);
  const N = d.tc.N;
  assert.equal(js.jets.length % N, 0, `${label}: whole sets of copies`);
  for (let g = 0; g < gens.length; g++) {
    const M = gens[g].M, im = images[g];
    for (const j of js.jets) {
      const at = apply3(M, placeOf(d, j));
      const hit = js.jets.filter((o) => o.src === j.src && samePlace(d, at, placeOf(d, o)));
      assert.equal(hit.length, 1, `${label}: generator ${gens[g].name} carries the jet ${j.name} onto one copy of its nozzle (found ${hit.length})`);
      const o = hit[0];
      if (a.n > 1) assert.equal(o.tccNow, im.p[j.tccNow], `${label}: ${gens[g].name} gives the jet ${j.name} its colour`);
      assert.ok(near(wrapD(o.tph - j.tph - im.t / a.m), 0, 1e-9), `${label}: ${gens[g].name} sets the jet ${j.name} back by its part of the period`);
    }
  }
}

test('the sphere: ∗532 in two colours, every mirror changing the colour', () => {
  const L = lay('*532', 'c2.1.1.1');
  assert.equal(L.d.tc.N, 2);
  assert.equal(L.d.group.length, 60);
  assert.equal(L.js.jets.length, 2 * L.baseJets.jets.length);
  assertCarried(L, '∗532');
  tcClear();
});

test('the plane: ∗632, 333, 632, ∗442 and a torus under colours and times', () => {
  for (const [sig, text, index] of [
    ['*632', 'c2.1.0.1', 2], ['*632', 'c2.1.1.1_t2.1.1.1', 2], ['*632', 'c2.0.1.0_t2.1.0.1', 4],
    ['333', 'c3.1.1', 3], ['333', 't3.1.2', 3], ['632', 'c6.1.2', 6], ['632', 'c3.2.1', 3],
    ['*442', 'c2.1.0.1', 2], ['*442', 'c2.1.1.0_t2.0.0.1', 4], ['o', 't3.1.0', 3], ['o', 'c2.1.1_t3.0.1', 6],
    ['**', 'c2.1.0.0', 2], ['*x', 't2.0.1', 2], ['2222', 'c2.1.1.0', 2],
    ['**', 'p3.021.102.012_t5.0.0.1', 30], ['o', 'c6.1.0_t6.0.1', 36],
  ]) {
    const L = lay(sig, text);
    assert.ok(L.d.tc, `${sig} ${text}: ${tcInfo().problem}`);
    assert.equal(L.d.tc.N, index, `${sig} ${text}: as many copies as values`);
    // (the torus of the slides that cost nothing, with its symmetries, is as many of the surface's pieces as before, times the copies)
    const cell = Math.abs(L.d.e1[0] * L.d.e2[1] - L.d.e1[1] * L.d.e2[0]), cell0 = Math.abs(L.base.e1[0] * L.base.e2[1] - L.base.e1[1] * L.base.e2[0]);
    assert.ok(near(cell / L.d.syms.length, index * cell0 / L.base.syms.length, 1e-9 * cell), `${sig} ${text}: the piece is ${index} of the surface's`);
    assert.ok(L.d.Ginv && L.d.Ginv.length === 3 && !('gaussU' in L.d), `${sig} ${text}: the torus has its own metric`);
    assertCarried(L, `${sig} ${text}`);
    const pk = jetPackets(L.js, 1.234, 1 / 60);
    assert.ok(pk.length >= L.js.jets.length && pk.every((p) => p.color.every(Number.isFinite)), `${sig} ${text}: the packets are whole`);
  }
  tcClear();
});

test('the placement meter counts every requested nozzle before applying the copy budget', () => {
  try {
    // (its three corners' and one between them: jet-between.js)
    const { js } = lay('*632', 'g1_p6.103254.120453_t2.1.0');
    assert.deepEqual(js.tc.coverage, { sources: 4, copies: 24, expected: 96, placed: js.jets.length });
  } finally { tcClear(); }
});

test('large colour groups keep every corner, with and without the time shift', () => {
  try {
    for (const [sig, law, offset, orders] of [
      ['*632', 'g1_p6.103254.120453', '_t2.1.0', [6, 3, 2]],
      ['*2223', 'g1_p4.0123.0132.1230', '_t2.0.1.1', [2, 2, 2, 3]],
    ]) for (const text of [law, law + offset]) {
      const L = lay(sig, text), { js, d } = L, label = sig + ' ' + text;
      assertCarried(L, label);
      assert.equal(d.tc.N, 24);
      assert.equal(js.jets.filter((j) => j.kind === 'corner').length, orders.length * 24);
      assert.equal(js.tc.coverage.placed, js.tc.coverage.expected);
      assert.equal(d.tc.jetPacketsPerStep, js.jets.length + js.wells.length);
      for (const [src, order] of orders.entries()) {
        const orbit = js.jets.filter(j => j.src === src && j.order === order);
        assert.equal(new Set(orbit.map(j => j.tcv)).size, 24, label);
        assert.ok(js.wells.some(w => w.src === src), label);
      }
      const a = jetPackets(js, 1.234), b = jetPackets(js, 1.234 + js.tc.period);
      for (const i of js.jets.keys()) {
        assert.ok(!a[i].inkOnly && a[i].color.every((c, k) => near(c, b[i].color[k], 1e-9)), label);
        assert.ok(a[i].v || a[i].copies.length, label);
      }
    }
  } finally { tcClear(); }
});

test('∗2223 keeps every corner for all half-period shifts of the four-colour permutation group', () => {
  try {
    const law = 'g1_p4.1032.0213.2310';
    for (const bits of ['000', '001', '010', '011', '100', '101', '110', '111']) {
      const text = law + '_t2.' + [...bits].join('.');
      const L = lay('*2223', text), { d, js } = L;
      const copies = bits === '000' || bits === '011' ? 24 : 48;
      assertCarried(L, text);
      assert.equal(d.tc.N, copies);
      assert.deepEqual(js.tc.coverage, { sources: 4, copies, expected: 4 * copies, placed: 4 * copies });
      for (const src of [0, 1, 2, 3]) {
        assert.equal(new Set(js.jets.filter(j => j.src === src).map(j => j.tcv)).size, copies);
      }
      assert.equal(jetPackets(js, 1.234).length, d.tc.jetPacketsPerStep);
    }
  } finally { tcClear(); }
});

test('Clocks to Jets on ** keeps a complete orbit of six permutations at six times', () => {
  try {
    for (const parts of [6, 7]) {
      tcClear();
      const text = 'p3.021.102.012_t' + parts + '.0.0.1', m = decode('k=**&e=2&print=clocks&tc=' + text);
      const base = buildFluidDomain(m), a = tcParse(text);
      tcSet({ ...a, sig: tcSigOf(m) });
      assert.equal(tcPlanOn(m, base)?.index, 6 * parts);
      const d = buildFluidDomain(m);
      if (parts === 7) {
        assert.ok(!d.tc, '42 would leave an incomplete orbit');
        assert.match(tcInfo().problem, /more than 36/);
        continue;
      }
      assert.equal(d.tc?.text, text, tcInfo().problem);
      assert.equal(d.tcCells, 18);
      const js = buildJets(m, d), gens = tcGens(base, a.set);
      // (either mirror's jet, and the one between them, in all 36 copies: until Sun 27 Dec 2026 there was room for 36 jets in all, and the second mirror had none)
      assert.equal(js.jets.length, 108);
      for (const src of [0, 1, 2]) assert.equal(new Set(js.jets.filter(j => j.src === src).map(j => j.tcv)).size, 36);
      assert.equal(d.tc.hold.list.length, 3);
      assertCarried({ d, js, gens, images: tcImages(a, gens.length), a }, text);
      assert.equal(jetPackets(js, 1.234, 1 / 60).length, 108);
    }
  } finally { tcClear(); }
});

test('hyperbolic surfaces: ∗237, ∗238, 2223 and 237 under colours and times', () => {
  for (const [sig, text, index] of [
    ['*237', 'c2.1.1.1', 2], ['*237', 't2.1.1.1', 2], ['*238', 'c2.1.0.0', 2], ['*238', 'c2.0.1.1_t2.1.0.0', 4],
    ['2223', 'c2.0.1.1', 2], ['2223', 'c2.0.1.0_t2.0.0.1', 4], ['*245', 'c2.1.1.1', 2], ['2*32', 'c2.1.1.0', 2], ['*2223', 'c2.1.0.1.0', 2],
  ]) {
    const L = lay(sig, text);
    if (!L.d.tc) { assert.fail(`${sig} ${text}: ${tcInfo().problem} (rows ${JSON.stringify(tcRows(L.base, 0))})`); }
    assert.equal(L.d.tc.N, index, `${sig} ${text}: as many copies as values`);
    assert.ok(near(L.d.area, index * L.base.area, 1e-9), `${sig} ${text}: the piece is ${index} of the surface's`);
    assert.ok(L.d.walls.length >= 3 && L.d.walls.length <= 48 && L.d.rMaxP < 0.93, `${sig} ${text}: a piece the fluid can keep`);
    assertCarried(L, `${sig} ${text}`);
    const P = picToDomMatrix(L.m, L.d);
    assert.ok(P.M.every(Number.isFinite), `${sig} ${text}: the view reaches the piece`);
  }
  tcClear();
});

test('an assignment that fits no map is refused, and says which relation fails', () => {
  const L = lay('*632', 'c2.1.0.0');
  assert.ok(!L.d.tc, 'the surface keeps its own piece');
  assert.match(tcInfo().problem, /do not fit the group/);
  assert.equal(L.d.syms.length, 12);
  // (and the key of the fluid's piece tells the assignments apart)
  const k1 = domainShapeKey(L.m);
  tcClear();
  assert.notEqual(k1, domainShapeKey(L.m));
});

test('a smaller set of generators: ∗632 by a mirror and a sixth of a turn', () => {
  const m = makeModel('*632');
  tcClear();
  const base = buildFluidDomain(m), sets = tcGenSets(base);
  assert.equal(sets.length, 2);
  assert.deepEqual(sets[1].map((g) => g.what.type).sort(), ['mirror', 'turn']);
  const rows = tcRows(base, 1);
  // (two colours: the mirror may change them or not, and the turn too, but not every pair fits)
  const fits = [];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) if (offsetsFit(rows, [x, y], 2)) fits.push('' + x + y);
  for (const f of fits) {
    if (f === '00') continue;
    const L = lay('*632', `g1_c2.${f[0]}.${f[1]}`);
    assert.ok(L.d.tc, `g1 c2 ${f}: ${tcInfo().problem}`);
    assertCarried(L, `∗632 by two generators, ${f}`);
  }
  // (and what the rows refuse, the check refuses)
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) {
    if (fits.includes('' + x + y) || (!x && !y)) continue;
    const L = lay('*632', `g1_c2.${x}.${y}`);
    assert.ok(!L.d.tc, `g1 c2 ${x}${y} is refused`);
  }
  assert.ok(fits.length >= 3, 'the mirror, the turn, or both may change the two colours');
  tcClear();
});

test('permutations: ∗238 in three colours', () => {
  const m = makeModel('*238');
  tcClear();
  const base = buildFluidDomain(m), gens = tcGens(base, 0);
  // the three mirrors; two of them meet at the corner of order 8
  assert.deepEqual(gens.map((g) => g.what.type), ['mirror', 'mirror', 'mirror']);
  // (try every way to give each mirror nothing or one of the three swaps; some fit, and those that reach all three
  // colours make six copies)
  const swaps = ['012', '102', '021', '210'];
  let fit = 0, six = 0;
  for (const x of swaps) for (const y of swaps) for (const z of swaps) {
    if (x === '012' && y === '012' && z === '012') continue;
    const L = lay('*238', `p3.${x}.${y}.${z}`);
    if (!L.d.tc) continue;
    fit++;
    if (L.d.tc.N === 6) { six++; if (six <= 2) assertCarried(L, `∗238 ${x} ${y} ${z}`); }
  }
  assert.ok(fit > 0 && six > 0, `some permutations fit (${fit}), some with all of S3 (${six})`);
  tcClear();
});

test('the jets under a timing keep one period', () => {
  const L = lay('*632', 'c2.1.1.1_t2.1.1.1');
  const T = L.js.tc.period;
  const a = jetPackets(L.js, 2.5, 1 / 60), b = jetPackets(L.js, 2.5 + T, 1 / 60);
  for (let i = 0; i < L.js.jets.length; i++) {
    assert.ok(Math.hypot(a[i].v[0] - b[i].v[0], a[i].v[1] - b[i].v[1]) < 1e-9, 'the push comes round');
    assert.ok(a[i].color.every((c, k) => Math.abs(c - b[i].color[k]) < 1e-9), 'the colour comes round');
  }
  // a copy half a period behind does now what the home copy did half a period ago
  const home = L.js.jets.find((j) => j.src === 0 && j.tph === 0), late = L.js.jets.find((j) => j.src === 0 && Math.abs(j.tph - 0.5) < 1e-9);
  assert.ok(home && late);
  const now = jetPackets(L.js, 4.0, 1 / 60), then = jetPackets(L.js, 4.0 - T / 2, 1 / 60);
  const sp = (p) => Math.hypot(p.v[0], p.v[1]);
  assert.ok(Math.abs(sp(now[late.index]) - sp(then[home.index])) < 1e-9, 'the late copy pushes as the home one did');
  assert.ok(L.js.jets.length <= TC_MAX_JETS);
  tcClear();
});

test('a rosette has its turn and its mirrors for generators, and an assignment runs the fluid on the rosette of the symmetries that cost nothing', () => {
  // His note of Fri 11 Dec 2026, 10:29: "for the rosette 4-dot. it says this surface has no generators to give
  // offsets to. ... There is a generator. It's a quarter turn, so it makes sense to give the time offsets".
  {
    const m = makeModel('4.'); tcClear();
    const base = buildFluidDomain(m), gens = tcGens(base, 0), rows = tcRows(base, 0);
    assert.ok(gens.length === 1 && gens[0].what.type === 'turn' && gens[0].what.order === 4, '4•: one generator, the quarter turn');
    // offsets in halves and in quarters of the period, none in thirds or fifths
    assert.deepEqual(offsetsOpen(rows, 1, 2, 0), [0, 1]);
    assert.deepEqual(offsetsOpen(rows, 1, 4, 0), [0, 1, 2, 3]);
    assert.deepEqual(offsetsOpen(rows, 1, 3, 0), [0]);
    assert.deepEqual(offsetsOpen(rows, 1, 5, 0), [0]);
    assert.deepEqual(offsetsOpen(rows, 1, 12, 0), [0, 3, 6, 9]);
  }
  // t4.1: a quarter of the period later at every quarter turn; four kinds of copy, and no symmetry left to the fluid
  let L = lay('4.', 't4.1');
  assert.ok(L.d.tc && L.d.tc.N === 4 && L.d.tc.m === 4 && tcInfo().problem === '', `4• t4.1: index 4 (${tcInfo().problem})`);
  assert.ok(L.d.rosette && L.d.rosette.n === 1 && !L.d.rosette.mirror && L.d.syms.length === 1 && L.d.e1[0] === L.base.e1[0], 'the same square, the identity alone');
  // t2.1: half a period later; the half turn costs nothing and stays
  L = lay('4.', 't2.1');
  assert.ok(L.d.tc.N === 2 && L.d.rosette.n === 2 && !L.d.rosette.mirror && L.d.syms.length === 2);
  // ∗4•: two mirrors; one a half period late: the other mirror and its turns are left
  L = lay('*4.', 't2.1.0');
  assert.ok(L.gens.length === 2 && L.gens.every((g) => g.what.type === 'mirror'), '∗4•: two mirrors');
  assert.ok(L.d.tc.N === 2 && L.d.syms.length === 4 && L.d.rosette.mirror && L.d.rosette.n === 2, 'four of the eight symmetries cost nothing');
  // colours: 6•, every color one on at each sixth of a turn, three colours
  L = lay('6.', 'c3.1');
  assert.ok(L.d.tc.N === 3 && L.d.tc.n === 3 && L.d.rosette.n === 2);
  // each copy's value is that of the turn that carries the piece's own point there
  for (const [sig, text] of [['4.', 't4.1'], ['*4.', 't2.1.0'], ['6.', 'c3.1']]) {
    L = lay(sig, text);
    const tc = L.d.tc, im = L.images;
    L.gens.forEach((g, i) => {
      const loc = tcLocate(tc, apply3(g.M, tc.p0));
      assert.equal(tc.vals[loc.vi].t, im[i].t, `${sig} ${text}: generator ${i} is ${im[i].t} parts late`);
      assert.deepEqual(Array.from(tc.vals[loc.vi].p), Array.from(im[i].p));
    });
  }
  // the rosette with no symmetry has no generator, and takes no assignment
  {
    const m = makeModel('1.'); tcClear();
    assert.deepEqual(tcGens(buildFluidDomain(m), 0), []);
  }
  tcClear();
});

test('the sphere of one cross-cap has its generator: the map to the point opposite', () => {
  const m = makeModel('x'); tcClear();
  const base = buildFluidDomain(m), gens = tcGens(base, 0);
  assert.equal(gens.length, 1, '×: one generator');
  const p = [0.36, 0.48, 0.8], q = apply3(gens[0].M, p);
  assert.ok(Math.hypot(q[0] + p[0], q[1] + p[1], q[2] + p[2]) < 1e-9, 'it carries every point to the point opposite');
  assert.deepEqual(offsetsOpen(tcRows(base, 0), 1, 2, 0), [0, 1]);
  const L = lay('x', 't2.1');
  assert.ok(L.d.tc && L.d.tc.N === 2 && tcInfo().problem === '', `× t2.1: index 2 (${tcInfo().problem})`);
  // and the sphere with no symmetry has none
  { const m1 = makeModel('1'); tcClear(); assert.deepEqual(tcGens(buildFluidDomain(m1), 0), []); }
  tcClear();
});

test('a change of the offsets lays the fluid\'s fields over the new torus as they lie on the surface: nothing is stretched', () => {
  // His notes of Fri 11 Dec 2026, 10:30 and 10:32, on ∞∞: "When I'm adding time offsets, my scale jumps. ... when I
  // add plus one, it just stretches things. ... find a way to make it so that visually there is no change."
  const dom = (sig, text) => { const m = makeModel(sig); tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) }); return buildFluidDomain(m); };
  const remap = (sig, a, b) => tcLatticeRemap(dom(sig, a), dom(sig, b));
  // ∞∞, its one slide half a period late: the torus is two of the surface's own, and the old fields lie over it twice
  let r = remap('ii', '', 't2.1');
  assert.ok(r && r.whole && r.det === 2, 'the new torus holds the old one twice');
  assert.deepEqual(r.U, [2, 0, 0, 1]);
  // a third of a period: three times
  assert.deepEqual(remap('ii', '', 't3.1').U, [3, 0, 0, 1]);
  // taken away again: half of the old fields is kept, at its own size
  r = remap('ii', 't2.1', '');
  assert.ok(r && !r.whole && Math.abs(r.det - 0.5) < 1e-12);
  assert.deepEqual(r.U, [0.5, 0, 0, 1]);
  // a torus with one of its slides late; the pillow 2222 with a half turn late (the torus of what costs nothing is two of the pillow's)
  r = remap('o', '', 't2.1.0');
  assert.ok(r && r.whole && Math.abs(r.det) === 2);
  r = remap('2222', '', 't2.1.0.0');
  assert.ok(r && r.whole && Math.abs(r.det) === 2);
  // what the remap says of a point: the new torus's (u, v) is the old torus's U (u, v), the same point of the plane
  {
    const a = dom('o', ''), b = dom('o', 't2.1.0'), R = tcLatticeRemap(a, b);
    for (const [u, v] of [[0.2, 0.3], [0.7, 0.9], [0.05, 0.55]]) {
      const x = u * b.e1[0] + v * b.e2[0], y = u * b.e1[1] + v * b.e2[1];
      const ou = a.inv[0] * x + a.inv[1] * y, ov = a.inv[2] * x + a.inv[3] * y;
      assert.ok(Math.abs(ou - (R.U[0] * u + R.U[1] * v)) < 1e-9 && Math.abs(ov - (R.U[2] * u + R.U[3] * v)) < 1e-9, 'one point of the plane');
    }
  }
  // offsets that leave the slides alone change no torus (∗632 with a mirror late), and two surfaces are not laid over one another
  assert.equal(remap('*632', '', 't2.1.0.1'), null);
  assert.equal(tcLatticeRemap(dom('o', ''), dom('ii', 't2.1')), null);
  assert.equal(tcLatticeRemap(dom('o', ''), dom('o', '')), null);
  tcClear();
});

/** The number of the copy that the view of the state `st` stands on under this plan's assignment. */
const copyOf = (st, tc) => tcStanding(st).get(tc.uid).vi;

test('a view told from another tile in the same picture stands on the copy that the symmetry between the two leads to, and so back', () => {
  // The reported *642 view, independent colour and time, a cusp and turns of order three.
  try {
    for (const [hash, text] of [
      ['k=*642&p=k0-k1-k2&c=&v=0_-2.2051584284_0.2587302591_-0.4523156227&z=1.053', 'c2.0.0.1_t2.0.0.1'],
      ['k=2223', 'c2.0.1.0_t2.0.0.1'], ['k=23∞', 'c2.0.1'], ['k=3333', 'c3.0.1.2'],
    ]) {
      tcClear();
      const m = decode(hash);
      tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const dom = buildFluidDomain(m), tc = dom.tc, { C0, C0inv, domPants } = tc.base;
      assert.ok(tc, hash);
      const st = {}, T = [mul3(tx(0.3), ty(-0.2))], frames = (V) => { const M = []; M[domPants] = mul3(inv(V), C0); return M; };
      let vi = 0;
      const seen = () => tcViewInto(tc, T.at(-1), st);
      const first = seen();
      assert.deepEqual(first, T[0], `${hash}: a plan begins on the first copy`);
      // (T carries the picture into the piece's frame: told from the tile across a wall it has the wall's symmetry in front, and reps[vi] takes that away again, up to one that costs nothing)
      for (const w of [...tc.walls, ...tc.walls.slice().reverse()]) {
        const was = T.at(-1), now = mul3(w.g, was);
        tcToldAnew(st, frames(was), { hex: tc.shape.hex, M: frames(now) }); T.push(now);
        const cost = mul3(seen(), inv(first)), { vi: left } = tcLocate(tc, apply3(cost, tc.p0));
        assert.equal(left, 0, `${hash}: what is left between the two pictures costs nothing`);
        vi = tc.mul[vi * tc.N + tc.inv[w.vi]];
        assert.equal(copyOf(st, tc), vi, hash);
      }
      while (T.length > 1) { const was = T.pop(); tcToldAnew(st, frames(was), { hex: tc.shape.hex, M: frames(T.at(-1)) }); }
      assert.deepEqual(seen(), first, `${hash}: and back`);
      assert.ok(C0inv && tcStanding(st), hash);
    }
  } finally { tcClear(); }
});

test('n-1214-152434: a drag along the rim, and one far enough for the view to be told from other tiles, keeps the fountains\' colours on *642, 23∞, and 3333', () => {
  // 1. Single-frame rim steps (~0.23-0.6 units), told from one tile.
  for (const [label, hash, tcStr] of [
    ['*642', 'k=*642&p=k0-k1-k2&c=&v=0_-2.7129055245_0.0109833009_1.4205737957&z=1.002', 'c2.0.0.1'],
    ['23inf', 'k=23∞', 'c2.0.1'],
    ['3333', 'k=3333', 'c3.0.1.2'],
  ]) {
    const m = decode(hash);
    tcClear();
    tcSet({ ...tcParse(tcStr), sig: tcSigOf(m) });
    const dom = buildFluidDomain(m);
    assert.ok(dom.tc, `${label} tc built`);
    const P0 = picToDomMatrix(m, dom);
    assert.equal(copyOf(m.st, dom.tc), 0);

    let home = ORIGIN.slice();
    const pts = [[0.985, -0.08], [0.985, 0.08], [0.985, -0.08]];
    for (let i = 1; i < pts.length; i++) {
      const st = straightStep(home, fromDisc(pts[i - 1][0], pts[i - 1][1]), fromDisc(pts[i][0], pts[i][1]));
      shift(m, st.S);
      home = st.mid;
      picToDomMatrix(m, dom);
    }
    const stBack = straightStep(home, fromDisc(0.985, -0.08), fromDisc(0.985, -0.08));
    assert.equal(stBack.d, 0);
    assert.equal(copyOf(m.st, dom.tc), 0, `${label}: round trip kept vi=0`);
    const PEnd = picToDomMatrix(m, dom);
    const maxDiff = Math.max(...P0.M.map((v, i) => Math.abs(v - PEnd.M[i])));
    assert.ok(maxDiff < 1e-10, `${label}: picToDomMatrix preserved (${maxDiff})`);
  }

  // 2. Rim jumps (>2 units + off-center home + settle reroots) return to exact coset & matrix.
  for (const [label, hash, tcStr] of [
    ['*642', 'k=*642&p=k0-k1-k2&c=&v=0_-2.7129055245_0.0109833009_1.4205737957&z=1.002', 'c2.0.0.1'],
    ['23inf', 'k=23∞', 'c2.0.1'],
    ['3333', 'k=3333', 'c3.0.1.2'],
  ]) {
    const m = decode(hash);
    tcClear();
    tcSet({ ...tcParse(tcStr), sig: tcSigOf(m) });
    const dom = buildFluidDomain(m);
    const P0 = picToDomMatrix(m, dom);

    let home = ORIGIN.slice();
    const history = [];
    const waypoints = [[0.90, 0], [0.985, 0], [0.985, 0.12], [0.95, 0.15], [0.90, 0]];
    for (let i = 1; i < waypoints.length; i++) {
      const st = straightStep(home, fromDisc(waypoints[i - 1][0], waypoints[i - 1][1]), fromDisc(waypoints[i][0], waypoints[i][1]));
      history.push(st.S);
      shift(m, st.S);
      home = st.mid;
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (c[2] >= Math.cosh(2.2)) { settle(m); refreshView(m); }
      picToDomMatrix(m, dom);
    }
    for (let i = history.length - 1; i >= 0; i--) {
      const Si = inv(history[i]);
      shift(m, Si);
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (c[2] >= Math.cosh(2.2)) { settle(m); refreshView(m); }
      picToDomMatrix(m, dom);
    }
    const PEnd = picToDomMatrix(m, dom);
    const maxDiff = Math.max(...P0.M.map((v, i) => Math.abs(v - PEnd.M[i])));
    assert.ok(maxDiff < 1e-8, `${label}: carried rim+reroot round trip restored matrix & coset (${maxDiff})`);
  }
  tcClear();
});

test('tcCheck reuses _checkBall on tcGroup, or needs none, and tcLocate preserves identity & multi-step inverses', () => {
  const m = makeModel('*642');
  // (on the hyperbolic plane the corners of the piece say all the relations there are, and no ball is made: tcChecker)
  for (const [sig, needs] of [['*442', true], ['*642', false]]) {
    const base = buildFluidDomain(makeModel(sig)), grp = tcGroup(base), gens = tcGens(base, 0);
    const good = gens.map((_, i) => ({ p: [1, 0], t: i === 2 ? 1 : 0 }));
    const bad = gens.map(() => ({ p: [1, 2, 0], t: 0 }));
    assert.equal(tcCheck(base, 0, good, 2).ok, true);
    const ball1 = grp._checkBall;
    assert.equal(!!ball1 && ball1.list.length > 0, needs, `${sig}: _checkBall cached on grp`);
    assert.equal(tcCheck(base, 0, bad, 2).ok, false);
    assert.equal(grp._checkBall, ball1, 'second tcCheck reuses cached _checkBall');
  }

  tcClear();
  tcSet({ ...tcParse('c2.0.0.1_t2.0.0.1'), sig: tcSigOf(m) });
  const dom = buildFluidDomain(m);
  const home = tcLocate(dom.tc, [0, 0, 1]);
  assert.equal(home.vi, 0);
  assert.deepEqual(home.f, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const far = fromDisc(0.92, 0.25);
  const loc = tcLocate(dom.tc, far);
  const back = apply3(loc.f, far);
  const round = apply3(loc.g, back);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(round[i] - far[i]) < 1e-9, 'loc.g * loc.f restores crossed point');
  tcClear();
});
