// jets.test.js — the Jets print (src/jets.js): the jets of every pre-coded surface, and what they send the fluid.
//
// "Pre-coded" is his list (4 Dec 2026, about noon): "everything in the famous orbifold list and also the ones which
// are listed at the top in the orbifold selector": FAMOUS.entries and the twenty chips that stood over the signature
// field then. Both lists changed that afternoon, at other asks of his: the chips left the page (the field alone is
// the selector now), so CHIPS keeps the twenty as they stood; and Thurston's four bad orbifolds left the famous list
// (they have no geometry, so no fluid and no jets), so BAD keeps them under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, featuresOf, setLen, setTw, shift } from '../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, tcSigOf, MAX_SPLAT_COPIES } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { scene } from '../src/pattern.js';
import { apply, inv, mul, mdot, tx } from '../src/hyp.js';
import * as hypMod from '../src/hyp.js';
import { FAMOUS } from '../src/famous-data.js';
import {
  buildJets, carryJets, easeJets, jetAnchors, jetNozzles, jetPackets, jetColor, wellColor, jetBase, jetRadius, bodyArea, cellAt,
  TUNE, JET_ENGINE, JET_INKS, MAX_JETS, MAX_WELLS, FADE_SEC, WIDTH_SEC, WELL_SEC,
  JET_LOOKS, setJetLook, jetLook, jetFlash, jetDarkMix, wellPhase, FLASH_SEC, FLASH_UP, FLASH_DOWN, WELL_FLASH_SEC, WELL_ON,
  sparkTint, SPARK_WELL_ON, SPARK_EMITTERS,
} from '../src/jets.js';
import { gridCarries } from '../src/jet-nozzles.js';
import { MAX_BETWEEN } from '../src/jet-between.js';

const CHIPS = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f'];
const ALL = [...new Set([...CHIPS, ...FAMOUS.entries.map((e) => e.ascii)])];

const cache = new Map();
const of = (sig) => {
  if (!cache.has(sig)) {
    const m = makeModel(parseSignature(sig)), d = m.kind === 'B' ? null : buildFluidDomain(m);
    cache.set(sig, { m, d, set: buildJets(m, d) });
  }
  return cache.get(sig);
};
/** The jets at the surface's features. (Those between them, by how much room there is: test/jets-between.test.js.) */
const isBetween = (j) => j.kind === 'cut' || j.kind === 'middle' || j.kind === 'flare';
const atFeatures = (set) => set.jets.filter((j) => !isBetween(j));
const kindsOf = (sig) => atFeatures(of(sig).set).map((j) => j.kind + (Number.isFinite(j.order) && j.order > 1 ? j.order : '')).join(' ');
const finite = (x) => (Array.isArray(x) ? x.every(finite) : Number.isFinite(x));
const BAD = ['3', '23', '*3', '*23'];
const GEOMETRIC = ALL.filter((sig) => of(sig).m.kind !== 'B' && of(sig).d !== null);

test('the pre-coded surfaces: the twenty chips of that noon and the famous list', () => {
  assert.equal(CHIPS.length, 20);
  assert.equal(new Set(CHIPS).size, 20, 'twenty different chips');
  assert.ok(FAMOUS.entries.length >= 99, `the famous list holds ${FAMOUS.entries.length}`);
  assert.ok(GEOMETRIC.length >= 108, `${GEOMETRIC.length} surfaces with a geometry`);
  for (const sig of BAD) assert.equal(of(sig).m.kind, 'B', `${sig} is a bad orbifold`);
});

test('every pre-coded surface with a geometry has jets (where fluid runs), and a bad orbifold has none', () => {
  for (const sig of [...new Set([...ALL, ...BAD])]) {
    const { m, d, set } = of(sig);
    if (m.kind === 'B' || d === null) {
      assert.equal(d, null, `${sig}: no fluid domain`);
      assert.equal(set.jets.length, 0, `${sig}: no jets`);
      assert.deepEqual(jetPackets(set, 1, 1 / 60), []);
      continue;
    }
    assert.ok(d, `${sig}: a fluid domain`);
    assert.equal(set.kind, m.kind, `${sig}: the jets' geometry is the surface's`);
    const own = atFeatures(set);
    assert.ok(own.length >= 2 && set.jets.length <= MAX_JETS + MAX_BETWEEN, `${sig}: ${set.jets.length} jets`);
    set.jets.forEach((j, i) => assert.ok(i < own.length ? j.index === i : j.index >= own.length && j.index > set.jets[i - 1].index, `${sig}: jet ${i} of ${own.length} at the features has the number ${j.index}`));
  }
});

test('every feature carries a jet in its own colour', () => {
  for (const sig of GEOMETRIC) {
    const { m, set } = of(sig);
    const feats = featuresOf(m), first = new Map();
    for (const j of set.jets) if (!first.has(j.fi)) first.set(j.fi, j);
    for (const x of feats) {
      // (of the fourteen sides of the handles of ooooooo one or two stand out where the grid carries no stream: the test after the next)
      if (feats.length > JET_INKS.length && !first.has(x.i)) continue;
      assert.ok(first.has(x.i), `${sig}: feature ${x.i} (${x.kind}) has a jet`);
      assert.equal(first.get(x.i).ink, x.i % JET_INKS.length, `${sig}: feature ${x.i} blows its own colour`);
    }
    for (const j of set.jets) assert.ok(j.ink >= 0 && j.ink < JET_INKS.length, `${sig}: an ink of the list`);
  }
});

test('the rules, on the surfaces that show them', () => {
  const rules = {
    2345: 'cone2 cone3 cone4 cone5',               // a cone point: one jet (the rotations make it a pinwheel)
    '*532': 'corner5 corner3 corner2',             // a corner: one jet in a wedge
    '23i': 'cone2 cone3 cusp cusp',                // a cusp: two, one up it and one out of it
    '22*i': 'cone2 cone2 ideal-corner ideal-corner', // a corner at infinity: the same two
    o33: 'cone3 cone3 port round',                 // a handle: two, through its waist and round it
    oo: 'port round port round',
    '333*': 'cone3 cone3 cone3 mirror',            // a mirror among other features: one
    '*3*': 'corner3 mirror mirror',                // a line with one other feature: two along it
    '*': 'mirror mirror mirror',                   // a line that is all the surface has: three
    x: 'cross cross cross',
    1: 'free free free free',                      // the bare sphere: four
    o: 'free free',                                // the torus: two
    ff: 'funnel funnel',                           // all funnel: one each side of the core
    '22f': 'cone2 cone2 funnel',
    '23f': 'cone2 cone3 funnel funnel',            // a funnel with a body: two, into the body and out along the flare
    of: 'port round funnel funnel',
    '*|*|*': 'halfFunnel halfFunnel halfFunnel halfFunnel halfFunnel halfFunnel',
    ii: 'end end',                                 // a frieze's open ends
    '33*23': 'cone3 cone3 corner2 corner3',        // a crown: a jet a corner
  };
  for (const [sig, want] of Object.entries(rules)) assert.equal(kindsOf(sig), want, sig);
  // the second jet of a cusp is its first one's colour, and so is a funnel's; the corners of one crown are told apart
  const inksOf = (sig) => atFeatures(of(sig).set).map((j) => j.ink);
  assert.deepEqual(inksOf('23i'), [0, 1, 2, 2]);
  assert.deepEqual(inksOf('23f'), [0, 1, 2, 2]);
  assert.deepEqual(inksOf('*|*|*'), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(inksOf('33*23'), [0, 1, 2, 3]);
  assert.deepEqual(inksOf('*'), [0, 1, 2]);
  // a cusp's first jet blows up the cusp, and no slower than TUNE.up however small the surface
  const up = of('23i').set.jets.filter((j) => j.up);
  assert.equal(up.length, 1);
  assert.ok(TUNE.speed * up[0].base < TUNE.up, 'on 23i the surface\'s own speed is the smaller');
});

test('no jet stands where the flow\'s grid cannot carry it, and a feature out there has none', () => {
  // (until Sun 27 Dec 2026 that went by the nozzle's own width, a cell for a radius, and eight jets at the most stood for all the handles of a large surface, on a
  // ring round the middle: the farther handles of ooooooo had none. How wide a cell may be is the same on every surface now, and the rest is filled from between)
  for (const sig of [...GEOMETRIC, 'oooooooo']) {
    const { set, d, m } = of(sig);
    if (set.kind !== 'H') continue;
    for (const j of set.jets) {
      const z = [j.q[0] / (1 + j.q[2]), j.q[1] / (1 + j.q[2])];
      assert.ok(z[0] * z[0] + z[1] * z[1] < 0.985 && cellAt(d, z) <= TUNE.coarse, `${sig}: ${j.name} stands where a cell of the grid is ${cellAt(d, z).toFixed(2)} wide`);
    }
    const all = jetNozzles(m, d), carried = all.filter((nz) => gridCarries(d, hypMod.toDisc(foldPoint(d, [nz.J[2], nz.J[5], nz.J[8]]).q)));
    assert.equal(set.jets.length, Math.min(carried.length, MAX_JETS + MAX_BETWEEN), `${sig}: ${all.length} nozzles, of which the grid carries ${carried.length}`);
  }
});

test('every jet is finite, stands in the fluid\'s domain, and is clear of its own copies', () => {
  const dH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  const dS = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  let closest = Infinity;
  for (const sig of GEOMETRIC) {
    const { d, set } = of(sig);
    for (const j of set.jets) {
      const where = `${sig}: jet ${j.index} (${j.kind})`;
      // (the narrowest: the stream of a corner of order 7 on the smallest surface there is, *237)
      assert.ok(j.radius > 0.005 && j.radius < 0.45, `${where}: radius ${j.radius}`);
      assert.ok(j.base > 0.008 && j.base <= 0.13 + 1e-12, `${where}: base ${j.base}`);
      // (how far every copy of the nozzle stands from it: one of them is the nozzle itself)
      const gaps = [];
      if (set.kind === 'H') {
        assert.ok(finite(j.q) && finite(j.ahead) && finite(j.left), where);
        assert.ok(Math.abs(j.q[2] * j.q[2] - j.q[0] * j.q[0] - j.q[1] * j.q[1] - 1) < 1e-6 * j.q[2] * j.q[2], `${where}: on the hyperboloid`);
        // folded: folding it again moves nothing
        const f = foldPoint(d, j.q).q;
        assert.ok(Math.hypot(f[0] - j.q[0], f[1] - j.q[1]) < 1e-6 * (1 + j.q[2]), `${where}: in the domain`);
        assert.ok(j.copies.length >= 1 && j.copies.length <= MAX_SPLAT_COPIES, `${where}: ${j.copies.length} copies`);
        for (const c of j.copies) {
          assert.ok(finite(c.q) && finite(c.a) && finite(c.l), `${where}: a copy`);
          gaps.push(dH(j.q, c.q));
        }
      } else if (set.kind === 'S') {
        assert.ok(finite(j.p), where);
        assert.ok(Math.abs(Math.hypot(...j.p) - 1) < 1e-9, `${where}: on the sphere`);
        assert.ok(j.copies.length >= 1 && j.copies.length <= MAX_SPLAT_COPIES, `${where}: ${j.copies.length} copies`);
        for (const c of j.copies) {
          assert.ok(finite(c.p) && finite(c.a) && finite(c.l), `${where}: a copy`);
          gaps.push(dS(j.p, c.p));
        }
      } else {
        assert.ok(finite(j.uv) && finite(j.ahead) && finite(j.left), where);
        assert.ok(j.uv[0] >= 0 && j.uv[0] < 1 && j.uv[1] >= 0 && j.uv[1] < 1, `${where}: in the cell`);
        assert.ok(Math.abs(Math.hypot(...j.ahead) - 1) < 1e-9 && Math.abs(Math.hypot(...j.left) - 1) < 1e-9, `${where}: unit directions`);
        for (const g of d.syms) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          if (d.frieze && b !== 0) continue;
          const du = g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0] - j.uv[0] + a;
          const dv = g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1] - j.uv[1] + b;
          gaps.push(Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]));
        }
      }
      // (a point is 1e-7 from itself on the hyperboloid, by rounding alone: the nozzle itself is told by 1e-4)
      assert.equal(gaps.filter((x) => x < 1e-4).length, 1, `${where}: no copy of the nozzle stands on it`);
      const sep = Math.min(Infinity, ...gaps.filter((x) => x >= 1e-4));
      // (a mirror's jet stands 1.3 radii off its line, so 2.6 from its image. A corner's stands TUNE.lean of the
      // way across its wedge, beside one of the two mirrors, and its image across that mirror is the closest any
      // jet comes to a copy: the two blow side by side along the mirror, as one stream.)
      assert.ok(sep >= (j.kind === 'corner' ? 1.9 : 2.4) * j.radius, `${where}: ${(sep / j.radius).toFixed(2)} radii from its nearest copy`);
      closest = Math.min(closest, sep / j.radius);
    }
  }
  assert.ok(closest < 2.4, 'the corners\' jets are the close ones');
});

test('a cone point\'s jet stands TUNE.apart radii from its own next copy, where it has the room, and farther where six streams or more stand round it', () => {
  for (const [sig, order] of [['3333', 3], ['2345', 2], ['237', 7], ['642', 6], ['248', 8], ['432', 4], ['632', 6], ['226', 6]]) {
    const { set, d } = of(sig);
    const j = set.jets.find((x) => x.kind === 'cone' && x.order === order);
    assert.ok(j, sig);
    let sep = Infinity;
    if (set.kind === 'E') {
      for (const s of d.syms) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const du = s.M[0] * j.uv[0] + s.M[1] * j.uv[1] + s.t[0] - j.uv[0] + a, dv = s.M[2] * j.uv[0] + s.M[3] * j.uv[1] + s.t[1] - j.uv[1] + b;
        const dd = Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]);
        if (dd > 1e-7) sep = Math.min(sep, dd);
      }
    } else for (const c of j.copies) {
      const dd = set.kind === 'H' ? Math.acosh(Math.max(1, j.q[2] * c.q[2] - j.q[0] * c.q[0] - j.q[1] * c.q[1])) : Math.acos(Math.max(-1, Math.min(1, j.p[0] * c.p[0] + j.p[1] * c.p[1] + j.p[2] * c.p[2])));
      if (dd > 1e-7) sep = Math.min(sep, dd);
    }
    // (the chord of the ring of copies is APART radii in the geometry's own sine; the distance is a little under it)
    // (the heads of the plumes of six streams and more ran together into a ring where these stood no farther apart: Sat 26 Dec 2026)
    const wide = Math.max(1, Math.min(set.kind === 'S' ? 1.25 : 1.75, (j.order - 1) / 4)), apart = wide * TUNE.apart * j.radius;
    assert.ok(sep > 0.9 * apart && sep < 1.1 * apart, `${sig}: ${(sep / j.radius).toFixed(2)} radii, order ${j.order}`);
  }
});

test('the packets are the Fluid engine\'s own, and finite at every time', () => {
  for (const sig of GEOMETRIC) {
    const { set } = of(sig);
    for (const t of [0, 0.31, 7.7, 123.4, 3600]) {
      const pk = jetPackets(set, t, 1 / 60);
      // (a packet a jet, every frame; then the wells whose turn it is)
      assert.ok(pk.length >= set.jets.length && pk.length <= set.jets.length + set.wells.length, `${sig}: ${pk.length} packets for ${set.jets.length} jets and ${set.wells.length} wells`);
      pk.forEach((p, i) => {
        const where = `${sig} t=${t} ${i < set.jets.length ? 'jet' : 'well'} ${i}`;
        assert.equal(!!p.inkOnly, i >= set.jets.length, `${where}: a jet pushes, a well does not`);
        assert.equal(p.kind, set.kind, where);
        assert.ok(finite(p.color) && p.color.length === 3 && p.color.every((c) => c >= 0 && c <= 1), `${where}: colour`);
        assert.ok(p.radius > 0 && p.dyeRadius > 0 && p.dyeRadius <= p.radius * Math.max(1, TUNE.ink) + 1e-12, `${where}: radii`);
        if (p.kind === 'H') {
          assert.ok(p.copies.length >= 1, where);
          for (const c of p.copies) assert.ok(finite(c.q) && c.q.length === 3 && finite(c.v) && c.v.length === 2, where);
        } else if (p.kind === 'E') {
          assert.ok(finite(p.uv) && p.uv.length === 2 && finite(p.v) && p.v.length === 2, where);
        } else {
          assert.ok(p.splats.length >= 1 && p.splats === p.copies, where);
          for (const c of p.splats) assert.ok(finite(c.p) && c.p.length === 3 && finite(c.v) && c.v.length === 3, where);
        }
      });
    }
  }
});

test('a jet\'s push: by the frame\'s length, towards TUNE.speed nozzle radii a second, and never off', () => {
  const { set } = of('2222');
  const j = set.jets[0];
  const mag = (t, dt) => Math.hypot(...jetPackets(set, t, dt)[0].v);
  // twice the frame, twice the push; a long pause is not made up for in one blow
  assert.ok(Math.abs(mag(2, 1 / 30) / mag(2, 1 / 60) - 2) < 1e-9);
  assert.equal(mag(2, 5), mag(2, 1 / 20));
  assert.equal(mag(2, 0), mag(2, 1 / 240));
  // what a second of frames adds, against what the stream carries off at its settled speed u: u^2 / (2 r)
  const u = TUNE.speed * j.base * j.gain;
  let lo = Infinity, hi = 0;
  for (let t = 0; t < 40; t += 0.05) { const a = mag(t, 1 / 60) * 60; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  const full = (u * u) / (2 * j.radius);
  assert.ok(lo > 0.5 * full && hi <= full * (1 + 1e-9), `the push stays between ${(lo / full).toFixed(2)} and ${(hi / full).toFixed(2)} of full`);
  // the way it blows sways, and stays within a quarter turn of straight ahead
  let widest = 0;
  for (let t = 0; t < 60; t += 0.05) {
    const v = jetPackets(set, t, 1 / 60)[0].v;
    const along = v[0] * j.ahead[0] + v[1] * j.ahead[1], across = v[0] * j.left[0] + v[1] * j.left[1];
    assert.ok(along > 0, 'a jet never blows backwards');
    widest = Math.max(widest, Math.abs(Math.atan2(across, along)));
  }
  assert.ok(widest > 0.2 && widest < Math.PI / 2 - 0.4, `the sway is ${widest.toFixed(2)} rad at its widest`);
});

test('the ink alternates between the two tones of its colour', () => {
  const { set } = of('3333');
  for (const j of set.jets) {
    const ink = JET_INKS[j.ink];
    let sawA = false, sawB = false;
    for (let t = 0; t < 4 * TUNE.band; t += TUNE.band / 40) {
      const c = jetColor(j, t);
      const da = Math.hypot(c[0] - ink.a[0], c[1] - ink.a[1], c[2] - ink.a[2]), db = Math.hypot(c[0] - ink.b[0], c[1] - ink.b[1], c[2] - ink.b[2]);
      if (da < 1e-9) sawA = true;
      if (db < 1e-9) sawB = true;
      // on the way from one tone to the other
      assert.ok(da + db < Math.hypot(ink.a[0] - ink.b[0], ink.a[1] - ink.b[1], ink.a[2] - ink.b[2]) + 1e-9);
    }
    assert.ok(sawA && sawB, `${ink.name}: both tones are shown`);
  }
  // eight inks, all different, every channel a colour's
  assert.equal(JET_INKS.length, 8);
  assert.equal(new Set(JET_INKS.map((k) => k.name)).size, 8);
  for (const k of JET_INKS) for (const tone of [k.a, k.b]) assert.ok(tone.length === 3 && tone.every((x) => x >= 0 && x <= 1));
});

test('how wide a nozzle is: by the room each jet has', () => {
  const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
  // the body's area, -2 pi chi
  assert.ok(near(bodyArea(of('3333').m), (4 * Math.PI) / 3));
  assert.ok(near(bodyArea(of('oo').m), 4 * Math.PI));
  assert.ok(near(bodyArea(of('237').m), Math.PI / 21));
  assert.equal(bodyArea(of('ff').m), 0);
  assert.equal(bodyArea(of('22f').m), 0);
  assert.equal(bodyArea(of('2222').m), 0);
  const { m, d } = of('oo');
  // more jets on the same surface: each narrower, as the square root
  assert.ok(near(jetBase(m, d, 16) / jetBase(m, d, 4), 0.5));
  // ...but never wider than 0.13, however few
  assert.equal(jetBase(m, d, 1), 0.13);
  assert.ok(near(jetBase(m, d, 4), TUNE.room * Math.sqrt(Math.PI)));
  // a funnel's flare is room too
  const f = of('23f');
  assert.ok(jetBase(f.m, f.d, 3, 2) > jetBase(f.m, f.d, 3));
  assert.ok(f.set.jets[0].base > 1.3 * jetBase(f.m, f.d, 3), 'on 23f the funnel makes the jets wider');
  // all funnel: the Fluid print's own brush, whatever the count
  const ff = of('ff');
  assert.equal(jetBase(ff.m, ff.d, 2), jetBase(ff.m, ff.d, 8));
  assert.ok(jetBase(ff.m, ff.d, 2) >= 0.05 && jetBase(ff.m, ff.d, 2) <= 0.11);
  // the plane and the sphere: by the fluid's own scale
  for (const sig of ['2222', '*632', '532', '1']) { const s = of(sig); assert.equal(jetBase(s.m, s.d, 3), jetRadius(s.d), sig); }
  // a small surface has thin jets and a large one wide ones
  assert.ok(of('237').set.jets[0].base < 0.3 * of('oo').set.jets[0].base);
});

// The jets of a model, with the map from the fluid's domain back to the picture.
const laid = (m) => {
  const d = buildFluidDomain(m), set = buildJets(m, d), P = picToDomMatrix(m, d).M;
  return { d, set, P, Q: inv(P) };
};
const hdist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));

test('the jets follow a Length and a Twist slider without a jump', () => {
  // Each jet after a step, carried through the picture into the fluid's domain of before the step and folded
  // there, against where it was (any of its copies: which side of a wall it is on is nothing).
  for (const [sig, id] of [['3333', 1], ['2345', 1], ['o33', 2], ['222f', 2]]) {
    for (const what of ['len', 'tw']) {
      const m = makeModel(parseSignature(sig));
      const v0 = m.st.cuts[id][what];
      let prev = laid(m), worst = 0;
      const lo = what === 'len' ? Math.max(0.4, v0 - 0.9) : v0 - 0.2, hi = what === 'len' ? v0 + 1.2 : v0 + 0.2, N = what === 'len' ? 70 : 100;
      for (let k = 0; k <= N; k++) {
        const v = lo + ((hi - lo) * k) / N;
        if (what === 'len') setLen(m, id, v); else setTw(m, id, v);
        const next = laid(m), full = next.set.jets[0].base;
        assert.deepEqual(atFeatures(next.set).map((j) => j.name), atFeatures(prev.set).map((j) => j.name), `${sig} ${what}=${v.toFixed(3)}: the same jets`);
        if (k > 0) {
          const T = mul(prev.P, next.Q), were = new Map(prev.set.jets.map((j) => [j.name, j])), are = new Set(next.set.jets.map((j) => j.name));
          // (one between the features comes and goes, by degrees: it is a small one that does. And the more of them there are the narrower are the others)
          for (const j of [...prev.set.jets.filter((j) => !are.has(j.name)), ...next.set.jets.filter((j) => !were.has(j.name))]) assert.ok(isBetween(j) && j.base < 0.4 * full, `${sig} ${what}=${v.toFixed(3)}: jet ${j.name} comes or goes at ${(j.base / full).toFixed(2)} of a nozzle`);
          next.set.jets.forEach((j) => {
            const o = were.get(j.name);
            if (!o) return;
            const q = foldPoint(prev.d, apply(T, j.q)).q;
            let best = Infinity;
            for (const c of o.copies) best = Math.min(best, hdist(q, c.q));
            // (as large as it looks: toward the rim of the picture all is smaller, and out on a flare goes the faster for it)
            worst = Math.max(worst, (best * 2 / (1 + q[2])) / Math.max(full, o.radius));
            assert.ok(Math.abs(j.radius - o.radius) < (isBetween(j) ? 0.25 * full : 0.03 * o.radius), `${sig} ${what}=${v.toFixed(3)}: jet ${j.name} changes width by ${(100 * Math.abs(j.radius - o.radius) / o.radius).toFixed(1)}% in one step`);
          });
        }
        prev = next;
      }
      // (a step of the Length slider of 0.03 moves a nozzle a quarter of its radius or so; a Twist slides all
      // that lies beyond its cut, so a far nozzle moves faster, and in proportion to the step)
      assert.ok(worst < (what === 'len' ? 0.9 : 1.6), `${sig} ${what} of cut ${id}: a jet moves ${worst.toFixed(2)} radii in one step`);
    }
  }
});

test('a long drag of a slider does not shrink a cone point\'s jet', () => {
  // (4 Dec 2026: after 200 steps the picture's frame is off the hyperboloid by 1e-12, which made a cone point
  // 1e-6 from itself, and so its own nearest neighbour: its jet went thin and close at a stroke)
  const m = makeModel(parseSignature('2345'));
  const fresh = laid(m).set.jets.map((j) => j.radius);
  const v0 = m.st.cuts[1].len;
  for (let k = 0; k <= 300; k++) setLen(m, 1, v0 - 1 + (2.4 * k) / 300);
  for (let k = 0; k <= 300; k++) setLen(m, 1, v0 + 1.4 - (1.4 * k) / 300);
  assert.ok(Math.abs(m.st.cuts[1].len - v0) < 1e-12);
  const anchors = jetAnchors(m, scene(m, 3.0, { cache: false }));
  for (const a of anchors) assert.ok(a.room > 0.5, `the room of cone ${a.fi} is ${a.room}`);
  const after = laid(m).set.jets.map((j) => j.radius);
  after.forEach((r, i) => assert.ok(Math.abs(r - fresh[i]) < 1e-6 * fresh[i], `jet ${i}: ${r} against ${fresh[i]}`));
});

// One Length through a list of values; at every step each feature's jet that keeps its name keeps its width to within `tol`.
const widthsHold = (sig, id, values, tol, from = -Infinity, slid = 0) => {
  const m = makeModel(parseSignature(sig));
  if (slid) shift(m, tx(slid));
  let prev = null, steps = 0;
  for (const v of values) {
    setLen(m, id, v);
    if (v < from) continue;
    const now = new Map(atFeatures(laid(m).set).map((j) => [j.name, j.radius]));
    if (prev) for (const [name, r] of now) if (prev.has(name)) assert.ok(Math.abs(r - prev.get(name)) < tol * prev.get(name), `${sig}, Length ${v.toFixed(3)}: jet ${name} goes from ${prev.get(name).toFixed(4)} to ${r.toFixed(4)} wide in one step`);
    prev = now; steps++;
  }
  return { m, steps };
};

test('a far cone point is not taken for its own neighbour: 234567 with a Length at its low end', () => {
  // (4 Dec 2026, found by the sweep of every slider end to end: the far cone points of 234567 stand at the height
  // 40 on the hyperboloid, and one that the scene lists twice read 1e-4 to 2e-4 from itself, just over the 1e-4
  // that told a point from its neighbour then. Its jet went to 45% of its width at Length 0.66 and back at 0.68.)
  const v0 = makeModel(parseSignature('234567')).st.cuts[3].len, values = [];
  for (let v = v0 - 0.02; v > 0.6 + 1e-9; v -= 0.02) values.push(v);
  values.push(0.6);
  for (let v = 0.62; v < 0.9; v += 0.02) values.push(v);
  const { m, steps } = widthsHold('234567', 3, values, 0.05);
  assert.ok(steps > 40);
  for (const R of [3.0, 4.4]) for (const a of jetAnchors(m, scene(m, R, { cache: false }))) assert.ok(a.room > 0.5, `listed out to ${R}: the room of cone ${a.fi} is ${a.room}`);
});

test('a far corner keeps its width while a Length runs: 33*23 from 3.8 to 4.7', () => {
  // (4 Dec 2026, the same sweep: the scene was listed only as far out as held every feature, and the corner of
  // order 3 stood by the edge of that list. Its nearest neighbour, 1.37 off, was in the list up to Length 4.26 and
  // from 4.52, and not in between, where the next one, 2.71 off, was taken for it: the jet went a third wider at
  // a stroke, and back. The list one step further out has the neighbour throughout. The picture is slid aside first, for the corner to
  // come by that edge. Until Sun 27 Dec 2026 the Length carried it there by itself: slider-hold.js)
  const v0 = makeModel(parseSignature('33*23')).st.cuts[1].len, values = [];
  for (let v = v0; v < 4.7 + 1e-9; v += 0.02) values.push(v);
  const { m, steps } = widthsHold('33*23', 1, values, 0.05, 3.8, -0.3);
  assert.ok(steps > 40);
  // (and the short list still shows the fault, so this test would catch its return)
  const short = (len) => { setLen(m, 1, len); return jetAnchors(m, scene(m, 3.0, { cache: false })).find((x) => x.kind === 'corner' && x.sub === 1).room; };
  assert.ok(Math.abs(short(4.2) - 1.368) < 0.01 && short(4.4) > 2.5, 'the short list loses the neighbour at Length 4.4');
});

test('the two corners of a crown keep names of their own', () => {
  const names = atFeatures(of('33*23').set).map((j) => j.name);
  assert.deepEqual(names, ['cone:0::0', 'cone:1::0', 'corner:2::0', 'corner:2:c1:0']);
  // (a cusp's two jets, and a handle's: the second is told by its own mark or its own kind)
  assert.deepEqual(of('23i').set.jets.map((j) => j.name), ['cone:0::0', 'cone:1::0', 'cusp:2::0', 'cusp:2:s:0']);
  assert.deepEqual(atFeatures(of('oo').set).map((j) => j.name.split(':')[0]), ['port', 'round', 'port', 'round']);
});

test('a jet that appears comes up from nothing, and one that was streaming goes on as it was', () => {
  const { m, d } = of('o33');
  const first = carryJets(null, buildJets(m, d));
  // the print has just opened: no push yet, and a small dot of ink
  for (const j of first.jets) { assert.equal(j.live, 0); assert.equal(j.wide, j.radius); }
  for (const p of jetPackets(first, 0, 1 / 60)) {
    assert.equal(Math.hypot(...p.copies[0].v), 0);
    assert.ok(p.dyeRadius > 0.3 * TUNE.ink * p.radius && p.dyeRadius < 0.4 * TUNE.ink * p.radius);
  }
  // it comes up smoothly, and is full after FADE_SEC
  let last = 0;
  for (let t = 0; t < FADE_SEC + 0.1; t += 1 / 60) {
    easeJets(first, 1 / 60);
    const v = Math.hypot(...jetPackets(first, 2, 1 / 60)[0].copies[0].v);
    assert.ok(v >= last - 1e-12, 'the push only grows as the jet comes up');
    last = v;
  }
  for (const j of first.jets) assert.equal(j.live, 1);
  const full = buildJets(m, d);
  assert.ok(Math.abs(last - Math.hypot(...jetPackets(full, 2, 1 / 60)[0].copies[0].v)) < 1e-12);
  // the jets laid anew (a slider moved): the same jets go on at full strength
  const again = carryJets(first, buildJets(m, d));
  for (const j of again.jets) assert.equal(j.live, 1);
  // a jet that was not there starts from nothing, beside the others at full strength
  const fewer = { ...first, jets: first.jets.slice(1) };
  const back = carryJets(fewer, buildJets(m, d));
  assert.deepEqual(back.jets.map((j) => j.live), back.jets.map((j, i) => (i ? 1 : 0)));
  // a width that changed is followed, not jumped to
  const wider = buildJets(m, d);
  wider.jets[0].radius *= 2;
  carryJets(first, wider);
  assert.equal(wider.jets[0].wide, first.jets[0].radius);
  easeJets(wider, 1 / 60);
  assert.ok(wider.jets[0].wide > first.jets[0].radius && wider.jets[0].wide < 1.1 * first.jets[0].radius);
  for (let k = 0; k < 600; k++) easeJets(wider, 1 / 60);
  assert.equal(wider.jets[0].wide, wider.jets[0].radius);
  assert.ok(WIDTH_SEC > 0.1 && WIDTH_SEC < 1 && FADE_SEC > 0.3 && FADE_SEC < 2);
  // jets of another geometry are not carried over
  const flat = of('2222');
  assert.deepEqual(carryJets(first, buildJets(flat.m, flat.d)).jets.map((j) => j.live), [0, 0, 0, 0]);
  // the names tell the jets of one surface apart
  for (const sig of GEOMETRIC) { const names = of(sig).set.jets.map((j) => j.name); assert.equal(new Set(names).size, names.length, `${sig}: ${names.join(' ')}`); }
});

test('the engine under the jets: the ink stays, the flow fades slower and curls far less than the Fluid print\'s, and ink seeps into bare ground', () => {
  assert.ok(JET_ENGINE.velFade > 0.985 && JET_ENGINE.velFade < 1);
  // (his ask of 4 Dec 2026: "aimed so that fluid eventually fills everything": what a jet has filled stays filled)
  assert.equal(JET_ENGINE.dyeFade, 1);
  assert.ok(JET_ENGINE.curl >= 0 && JET_ENGINE.curl < 28);
  assert.ok(JET_ENGINE.seep > 0 && JET_ENGINE.seep <= 0.3);
  // (thinner than a stream's ink, so that a stream shows on it)
  assert.ok(JET_ENGINE.seepCap >= 0.5 && JET_ENGINE.seepCap <= 0.85);
  assert.ok(Number.isInteger(JET_ENGINE.seepReach) && JET_ENGINE.seepReach >= 1 && JET_ENGINE.seepReach <= 8);
});

// ---- the wells, and where the nozzles stand (his ask of 4 Dec 2026, about 15:45: "Redo the jets placement ... to
// ideally avoid any black space. So they should be aimed so that fluid eventually fills everything, if possible.")
const keyOf = (o) => `${o.kind}:${o.fi}:${o.part || 0}`;
const dH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
const dS = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
// (a point of a flat surface's cell, in the plane; and its images near the cell, the group's and the lattice's)
const planeOf = (d, uv) => [uv[0] * d.e1[0] + uv[1] * d.e2[0], uv[0] * d.e1[1] + uv[1] * d.e2[1]];
const imagesE = (d, uv, n = 2) => {
  const out = [];
  for (const g of d.syms) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) out.push(planeOf(d, [g.M[0] * uv[0] + g.M[1] * uv[1] + g.t[0] + a, g.M[2] * uv[0] + g.M[3] * uv[1] + g.t[1] + b]));
  return out;
};
const from = (C, pts) => pts.map((p) => [p[0] - C[0], p[1] - C[1]]);
const nearestOf = (vs) => vs.reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));

test('every cone point and corner has a well on it: at the middle of the ring of its streams, in its own ink', () => {
  let seen = 0;
  for (const sig of GEOMETRIC) {
    const { d, set } = of(sig);
    assert.ok(set.wells.length <= MAX_WELLS, `${sig}: ${set.wells.length} wells`);
    assert.equal(new Set(set.wells.map((w) => w.name)).size, set.wells.length, `${sig}: every well has a name of its own`);
    set.wells.forEach((w, i) => {
      assert.equal(w.index, i, `${sig}: the wells are numbered in order`);
      assert.ok(w.ink >= 0 && w.ink < JET_INKS.length && w.radius > 0 && w.radius <= 0.7, `${sig}: ${w.name}`);
      assert.ok(w.name.startsWith('well:' + w.key + ':'), `${sig}: ${w.name}`);
    });
    for (const j of atFeatures(set)) {
      if (j.kind !== 'cone' && j.kind !== 'corner') continue;
      const where = `${sig}: ${j.name}`, mine = set.wells.filter((w) => w.key === keyOf(j));
      assert.equal(mine.length, 1, `${where}: one well`);
      const w = mine[0];
      assert.equal(w.ink, j.ink, `${where}: the well is in the jet's ink`);
      assert.ok(!w.deep && w.radius >= TUNE.well * j.radius * (1 - 1e-9) && w.radius <= TUNE.well * 2.2 * j.base * (1 + 1e-9), `${where}: the well is ${(w.radius / j.radius).toFixed(2)} nozzle radii wide`);
      // how far the point is from each copy of the nozzle
      let gaps;
      if (set.kind === 'E') gaps = from(planeOf(d, w.uv), imagesE(d, j.uv)).map((v) => Math.hypot(...v));
      else if (set.kind === 'H') { const c = w.copies.map((k) => k.q).reduce((a, b) => (dH(b, j.q) < dH(a, j.q) ? b : a)); gaps = j.copies.map((k) => dH(c, k.q)); }
      else { const c = w.copies.map((k) => k.p).reduce((a, b) => (dS(b, j.p) < dS(a, j.p) ? b : a)); gaps = j.copies.map((k) => dS(c, k.p)); }
      const rho = Math.min(...gaps);
      // (the streams of a point of high order are thin and many, and stand in a ring that many radii round: on the
      // corner of order 9 of *239, 11.6 of their own radii out)
      assert.ok(rho > 1.15 * j.radius && rho < (3 + 1.3 * j.order) * (j.kind === 'cone' && j.order > 5 ? 1.75 : 1) * j.radius, `${where}: the point is ${(rho / j.radius).toFixed(2)} nozzle radii from its stream`);
      // (the well's own disc ends short of the nozzle's middle)
      assert.ok(w.radius < rho, `${where}: the well (${w.radius.toFixed(3)}) reaches the nozzle (${rho.toFixed(3)} off)`);
      seen++;
    }
  }
  assert.ok(seen > 150, `${seen} point features with a well`);
  // (the point is the middle of the ring: the rotations about it carry the nozzle to its copies, all as far off)
  for (const sig of ['2222', '333', '442', '632', '*632']) {
    const { d, set } = of(sig);
    for (const j of atFeatures(set)) {
      const w = set.wells.find((x) => x.key === keyOf(j)), gaps = from(planeOf(d, w.uv), imagesE(d, j.uv)).map((v) => Math.hypot(...v)).sort((a, b) => a - b);
      const ring = gaps.filter((g) => g < gaps[0] * (1 + 1e-6)).length / d.syms.length;
      // (each image is listed once for every symmetry that makes it: a cone point of order n has n streams round
      // it, a corner of order n has 2n)
      assert.ok(Math.abs(ring * d.syms.length - Math.round(ring * d.syms.length)) < 1e-9 && gaps.filter((g) => g < gaps[0] * (1 + 1e-6)).length >= (j.kind === 'corner' ? 2 : 1) * j.order, `${sig}: ${j.name} has ${gaps.filter((g) => g < gaps[0] * (1 + 1e-6)).length} copies in its ring`);
    }
  }
  // a surface with no point to stand a well on has none
  for (const sig of ['oo', 'o', '1', '*', 'x', 'ii', 'ff', 'of', '*|*|*']) assert.equal(of(sig).set.wells.length, 0, sig);
});

test('no well on a point out by the rim, where the grid cannot show it: 234567 with a Length from 0.9 down to 0.7', () => {
  // (4 Dec 2026, found by the sweep of every slider end to end, once it took the wells in: at these lengths cone
  // point 4 of 234567 stands 0.983 to 0.996 of the way to the rim of the fluid's domain, where one cell of the grid
  // is three to seven of the well's radii wide and a point does not fold to one place. Its well went 15 of its
  // radii at a stroke at Length 0.752 and back at 0.780, and 5 at Length 1.18 of the next cut.)
  const { toDisc } = hypMod;
  let left = 0, kept = 0, steps = 0;
  for (const [cut, from, to] of [[2, 0.9, 0.7], [3, 1.3, 1.1]]) {
    const m = makeModel(parseSignature('234567'));
    const v0 = m.st.cuts[cut].len;
    for (let v = v0 - 0.02; v > to - 1e-9; v -= 0.02) {
      setLen(m, cut, v);
      if (v > from) continue;
      steps++;
      const d = buildFluidDomain(m), set = buildJets(m, d);
      for (const w of set.wells) {
        if (w.deep) continue;
        const z = toDisc(w.copies[0].q);
        assert.ok(cellAt(d, z) <= TUNE.wellCoarse * w.radius + 1e-9, `cut ${cut} at ${v.toFixed(3)}: ${w.name} stands where a cell is ${(cellAt(d, z) / w.radius).toFixed(1)} of its radii wide`);
        kept++;
      }
      left += 6 - set.wells.length;
    }
  }
  assert.ok(steps > 15 && left > 10 && kept > 40, `${steps} steps, ${left} wells left out, ${kept} laid`);
});

test('a cusp has throat jets aimed into it and no synthetic deep wells flooding to infinity', () => {
  for (const [sig, kind, n] of [['23i', 'cusp', 1], ['22*i', 'ideal-corner', 1], ['fii', 'cusp', 2]]) {
    const { set } = of(sig);
    const deep = set.wells.filter((w) => w.deep > 0);
    assert.equal(deep.length, 0, `${sig}: no synthetic deep wells past the cusp mouth`);
    const ups = new Map();
    for (const j of set.jets) if (j.up && j.kind === kind) ups.set(keyOf(j), j);
    assert.equal(ups.size, n, `${sig}: ${n} ${kind}${n > 1 ? 's' : ''} with throat jet`);
  }
});

test('the streams round a corner share a width: the higher the order, the narrower each', () => {
  // (TUNE.share nozzle widths between the n of them, never more than one each, never under TUNE.thin)
  const want = (n) => Math.max(TUNE.thin, Math.min(1, TUNE.share / n));
  for (const sig of ['*2222', '*333', '*442', '*632', '*238', '*245']) {
    for (const j of atFeatures(of(sig).set)) assert.ok(Math.abs(j.radius / j.base - want(j.order)) < 1e-9, `${sig}: the jet of order ${j.order} is ${(j.radius / j.base).toFixed(3)} of a nozzle wide`);
  }
  assert.equal(want(8), TUNE.thin, 'order 8: as thin as a nozzle goes');
  assert.ok(want(2) === 1 && want(3) === 1 && want(4) < 1);
});

test('round a cone point the streams are as wide as the others, and turned the less the more of them there are', () => {
  // (Sat 26 Dec 2026: no swirl is added to the flow any more. With one turn for all, 0.9, and thinner streams the whirl of four or more shut itself,
  // and there were rings and black discs in place of the pinwheels on 5•, 442, 532 and 732)
  let n = 0;
  for (const sig of ['2222', '333', '442', '632', '2•', '3•', '4•', '5•', '6•']) {
    const { m, d } = of(sig);
    for (const x of jetNozzles(m, d).filter((x) => x.kind === 'cone')) {
      const [w] = x.wells, away = Math.atan2(x.J[5] - w.J[5], x.J[2] - w.J[2]), turn = Math.atan2(x.J[3], x.J[0]) - away;
      // (a rosette of six has not the room for the distance between six, and they are a fifth slimmer)
      if (sig === '6•') assert.ok(x.radius > 0.75 * x.base && x.radius <= x.base, sig); else assert.equal(x.radius, x.base, `${sig}: order ${x.order}`);
      assert.ok(Math.abs(turn - 2 * Math.PI * Math.round(turn / 2 / Math.PI) - 4 * TUNE.tilt / x.order ** 2) < 1e-9, `${sig}: the streams of order ${x.order} are turned by ${turn.toFixed(3)}`);
      n++;
    }
  }
  assert.equal(n, 18);
  for (const sig of GEOMETRIC) for (const j of of(sig).set.jets) if (j.kind === 'cone') assert.ok(j.radius <= 2.2 * j.base * (1 + 1e-9) && j.radius >= TUNE.thin * j.base * (1 - 1e-9), `${sig}: order ${j.order}, ${(j.radius / j.base).toFixed(2)}`);   // (wider where the grid is coarse, thinner where there is no room)
});

test('a cone point\'s nozzle stands off the lines to its neighbours, and off the lines midway between them', () => {
  // (his note of 4 Dec 2026, 15:14: "need to make sure that for the jets visualization that, things are offset when
  // possible". A nozzle on such a line gives the picture a mirror the surface does not have.)
  const laidE = (sig) => {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), set = buildJets(m, d);
    return set.jets.map((j) => {
      const w = set.wells.find((x) => x.key === keyOf(j)), C = planeOf(d, w.uv), N = nearestOf(from(C, imagesE(d, j.uv)));
      // the lines from this point to the nearest copies of every cone point, its own too
      const lines = [];
      for (const o of set.wells) {
        const vs = from(C, imagesE(d, o.uv)).filter((v) => Math.hypot(...v) > 1e-6), near = Math.min(...vs.map((v) => Math.hypot(...v)));
        for (const v of vs) if (Math.hypot(...v) <= 1.02 * near) lines.push(Math.atan2(v[1], v[0]));
      }
      return { name: j.name, order: j.order, at: Math.atan2(N[1], N[0]), lines };
    });
  };
  const was = TUNE.spin;
  let seen = 0;
  try {
    for (const sig of ['2222', '333', '442', '632']) {
      TUNE.spin = 0;
      const plain = laidE(sig);
      TUNE.spin = 1;
      const spun = laidE(sig);
      spun.forEach((j, k) => {
        const step = Math.PI / j.order, off = (a) => { const x = (((a % step) + step) % step) / step; return Math.min(x, 1 - x); };
        // unturned, the nozzle is on a line to a neighbour: the frame's own axis is such a line
        assert.ok(plain[k].lines.some((l) => off(plain[k].at - l) < 1e-6), `${sig}: ${j.name}, unturned, stands on a line to a neighbour`);
        // turned, it is clear of that line, of the lines the point's own rotations and a mirror would make of it,
        // and of the lines midway between those
        const x = (((j.at - plain[k].at) % step) + step) % step / step, clear = Math.min(x % 0.5, 0.5 - (x % 0.5));
        assert.ok(clear >= 0.15 - 1e-9, `${sig}: ${j.name} stands ${x.toFixed(3)} of the way from one such line to the next`);
        seen++;
      });
    }
  } finally { TUNE.spin = was; }
  assert.equal(seen, 13);
  // and no two features of a surface stand alike
  const turns = of('2222').set.jets.map((j) => j.fi).map((fi) => (fi % 2 ? 0.75 : 0.25) + 0.2 * ((((0.37 + 0.618034 * fi) % 1) + 1) % 1 - 0.5));
  assert.equal(new Set(turns.map((x) => x.toFixed(3))).size, 4);
});

test('the corners of a kaleidoscope blow one way round: each mirror has the stream of one corner beside it', () => {
  // (a nozzle on its wedge's bisector made every corner an emblem of its own, mirrored in the bisector too. Now each
  // stands TUNE.lean of the way across, beside the mirror that leads to the NEXT corner the same way round, so the
  // three streams follow one another round the triangle.)
  for (const sig of ['*333', '*442', '*632']) {
    const { d, set } = of(sig);
    const sides = [];
    for (const j of atFeatures(set)) {
      assert.equal(j.kind, 'corner', sig);
      const w = set.wells.find((x) => x.key === keyOf(j)), C = planeOf(d, w.uv), N = nearestOf(from(C, imagesE(d, j.uv))), aN = Math.atan2(N[1], N[0]);
      // the corners next to this one, each kind at its own nearest: the far ends of the mirrors through it
      let best = null;
      for (const o of set.wells) {
        if (o === w) continue;
        const vs = from(C, imagesE(d, o.uv)), near = Math.min(...vs.map((v) => Math.hypot(...v)));
        for (const v of vs) {
          if (Math.hypot(...v) > 1.02 * near) continue;
          const a = Math.abs(Math.atan2(Math.sin(Math.atan2(v[1], v[0]) - aN), Math.cos(Math.atan2(v[1], v[0]) - aN)));
          if (!best || a < best.a) best = { a, to: o.fi };
        }
      }
      assert.ok(Math.abs(best.a - (TUNE.lean * Math.PI) / j.order) < 1e-6, `${sig}: ${j.name} stands ${(best.a / (Math.PI / j.order)).toFixed(3)} of its wedge from the nearer mirror`);
      sides.push([j.fi, best.to].sort().join('-'));
    }
    assert.equal(new Set(sides).size, 3, `${sig}: the three streams run beside the mirrors ${sides.join(', ')}`);
  }
});

test('a funnel that has a body has two jets: one blows into the body, one out along the flare', () => {
  for (const [sig, kind] of [['23f', 'funnel'], ['of', 'funnel'], ['2f*', 'funnel'], ['*|*|*', 'halfFunnel']]) {
    const { m, d, set } = of(sig);
    const sc = scene(m, 3.2, { cache: false }), anchors = jetAnchors(m, sc), nozzles = jetNozzles(m, d, sc), P = picToDomMatrix(m, d).M;
    const cuffs = anchors.filter((a) => a.kind === kind);
    assert.ok(cuffs.length >= 1, `${sig}: a ${kind}`);
    for (const a of cuffs) {
      // (the cuff's own frame: the body is on its left)
      const D = mul(P, a.B), left = [D[1], D[4], D[7]];
      const mine = nozzles.filter((x) => x.kind === kind && x.fi === a.fi);
      assert.equal(mine.length, 2, `${sig}: two jets on feature ${a.fi}`);
      const [into, out] = mine;
      assert.ok(!into.sub && !into.up && out.sub === 1 && out.up === 1, `${sig}: the second is the one that blows out`);
      const side = (nz) => mdot([nz.J[2], nz.J[5], nz.J[8]], left), heads = (nz) => mdot([nz.J[0], nz.J[3], nz.J[6]], left);
      assert.ok(side(into) > 0 && side(out) < 0, `${sig}: one stands on each side of the cuff (${side(into).toFixed(3)}, ${side(out).toFixed(3)})`);
      assert.ok(heads(into) > 0.5 && heads(out) < -0.5, `${sig}: each blows away from the cuff (${heads(into).toFixed(2)}, ${heads(out).toFixed(2)})`);
    }
    // one feature, one ink, two names
    for (const j of set.jets.filter((x) => x.kind === kind && x.sub)) {
      const first = set.jets.find((x) => x.kind === kind && x.fi === j.fi && !x.sub);
      assert.ok(first && first.ink === j.ink && first.name !== j.name, `${sig}: ${j.name} beside ${first && first.name}`);
    }
  }
  // (TUNE.out off: one jet a funnel, as before)
  const m = makeModel(parseSignature('23f')), d = buildFluidDomain(m), was = TUNE.out;
  try { TUNE.out = 0; assert.equal(atFeatures(buildJets(m, d)).length, 3); } finally { TUNE.out = was; }
});

test('a well gives ink and no push, once in TUNE.every frames, and comes up from nothing', () => {
  const { m, d } = of('3333');
  const set = buildJets(m, d), turns = new Map();
  assert.equal(set.wells.length, 4);
  for (let f = 0; f < 4 * TUNE.every; f++) {
    const pk = jetPackets(set, f / 60, 1 / 60), wells = pk.slice(set.jets.length);
    assert.ok(wells.length <= Math.ceil(set.wells.length / TUNE.every), `frame ${f}: ${wells.length} wells at once`);
    for (const p of wells) {
      const w = set.wells.find((x) => x.copies === p.copies);
      assert.ok(w && p.inkOnly === true && p.radius === TUNE.ink * w.radius && p.dyeRadius === p.radius, `frame ${f}: a well's packet`);
      for (const c of p.copies) assert.equal(Math.hypot(...c.v), 0, 'no push');
      turns.set(w.name, (turns.get(w.name) || 0) + 1);
    }
  }
  for (const w of set.wells) assert.equal(turns.get(w.name), 4, `${w.name} gave ink ${turns.get(w.name)} times in ${4 * TUNE.every} frames`);
  // its colour: its feature's ink, somewhere between the two tones, and slow to change
  for (const w of set.wells) {
    const ink = JET_INKS[w.ink], span = Math.hypot(ink.a[0] - ink.b[0], ink.a[1] - ink.b[1], ink.a[2] - ink.b[2]);
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < 3 * WELL_SEC; t += 0.1) {
      const c = wellColor(w, t), da = Math.hypot(c[0] - ink.a[0], c[1] - ink.a[1], c[2] - ink.a[2]), db = Math.hypot(c[0] - ink.b[0], c[1] - ink.b[1], c[2] - ink.b[2]);
      assert.ok(Math.abs(da + db - span) < 1e-9, `${w.name}: between its two tones`);
      const n = wellColor(w, t + 1 / 60);
      assert.ok(Math.hypot(n[0] - c[0], n[1] - c[1], n[2] - c[2]) < 0.01 * span + 1e-12, `${w.name}: no blink`);
      lo = Math.min(lo, da); hi = Math.max(hi, da);
    }
    assert.ok(lo < 0.05 * span && hi > 0.95 * span, `${w.name}: it shows both tones in time`);
  }
  // just laid: nothing; then it widens to its own radius over FADE_SEC, and a new laying carries it over by its name
  const fresh = carryJets(null, buildJets(m, d));
  for (const w of fresh.wells) assert.equal(w.live, 0);
  for (let f = 0; f < 2 * TUNE.every; f++) assert.equal(jetPackets(fresh, 0, 1 / 60).length, fresh.jets.length, 'no ink from a well that is not up');
  easeJets(fresh, FADE_SEC / 2);
  const half = [];
  for (let f = 0; f < TUNE.every; f++) half.push(...jetPackets(fresh, 1, 1 / 60).slice(fresh.jets.length));
  assert.equal(half.length, 4);
  for (const p of half) assert.ok(p.radius > 0.2 * fresh.wells[0].radius && p.radius < fresh.wells[0].radius, 'a well that is coming up is narrower');
  easeJets(fresh, FADE_SEC);
  for (const w of fresh.wells) assert.equal(w.live, 1);
  const again = carryJets(fresh, buildJets(m, d));
  for (const w of again.wells) assert.equal(w.live, 1);
  assert.equal(again.tick, fresh.tick, 'the wells keep their turns');
  const fewer = { ...fresh, wells: fresh.wells.slice(1) };
  assert.deepEqual(carryJets(fewer, buildJets(m, d)).wells.map((w) => w.live), [0, 1, 1, 1]);
});

test('the fluid\'s domain is a domain of the surface\'s own group on 2*32, ooo and oof', () => {
  // (the Jets print found these three out: before 4 Dec 2026 the walls of 2*32 were not symmetries of the surface,
  // and ooo and oof folded one point to two places)
  // 1. every wall carries the scene's point features onto point features of the same kind
  {
    const { m, d } = of('2*32');
    const sc = scene(m, 4.2, { cache: false });
    const P2D = picToDomMatrix(m, d).M;
    const pts = [];
    for (const c of sc.cones || []) pts.push({ k: 'c' + c.f, p: apply(P2D, c.p) });
    for (const c of sc.corners || []) if (!c.ideal) pts.push({ k: 'k' + c.k, p: apply(P2D, c.p) });
    const dist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
    const near = pts.filter((x) => x.p[2] < Math.cosh(2.2));
    assert.ok(near.length > 10 && d.walls.length >= 3);
    d.walls.forEach((w, i) => {
      let tested = 0;
      for (const x of near) {
        const q = apply(w.g, x.p);
        if (q[2] > Math.cosh(3.4)) continue;
        tested++;
        let best = Infinity;
        for (const y of pts) if (y.k === x.k) best = Math.min(best, dist(q, y.p));
        assert.ok(best < 1e-4, `2*32: wall ${i} carries a ${x.k} ${best.toExponential(1)} away from every ${x.k}`);
      }
      assert.ok(tested > 5, `2*32: wall ${i} was tested on ${tested} points`);
    });
  }
  // 2. a point and its image across any wall fold to the same place
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const sig of ['2*32', 'ooo', 'oof', 'oo', 'o33', '234567', '23i']) {
    const { d } = of(sig);
    for (let i = 0; i < 120; i++) {
      const r = 0.75 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), s = 2 / (1 - r * r);
      const f0 = foldPoint(d, [s * r * Math.cos(a), s * r * Math.sin(a), s - 1]);
      for (const w of d.walls) {
        const f1 = foldPoint(d, apply(w.g, f0.q));
        assert.ok(Math.hypot(f1.q[0] - f0.q[0], f1.q[1] - f0.q[1]) < 1e-5 * (1 + f0.q[2]), `${sig}: a point and its image across a wall fold apart`);
      }
    }
  }
});

// ---- the two looks. His words of Sat 5 Dec 2026: "I found it more artistically pleasing when I had some black
// spots ... there's less contrast, so find a way to improve contrast and keep it aesthetically pleasing", and of the
// fluid simulation he likes: "when I click, there are bright flashes of light, and then it fades out, so I want this
// kind of contrast. Current jets: things are kind of just static brightness". The even look ('fill') is the one of
// Fri 4 Dec, measured by everything above, and stays this module's own; the page opens the Jets with the flashes
// ('glow'): an ink that fades, a seep that leaves the ground dim, jets that beat and wells that flash and go out.
test('the two looks: the even one is the module\'s own; the flashes set a fading ink and a dim floor, and leave the flow alone', () => {
  assert.equal(jetLook(), 'fill');
  assert.deepEqual({ ...JET_ENGINE }, { ...JET_LOOKS.fill });
  try {
    assert.equal(setJetLook('glow'), 'glow');
    assert.equal(jetLook(), 'glow');
    assert.equal(TUNE.flash, 1);
    assert.deepEqual({ ...JET_ENGINE }, { ...JET_LOOKS.glow });
    // (the ink fades: at sixty steps a second half of it is gone in two to four seconds, so a stream that has moved
    // on leaves a trail and then the dark)
    const half = Math.log(0.5) / Math.log(JET_ENGINE.dyeFade) / 60;
    assert.ok(JET_ENGINE.dyeFade < 1 && half > 1.5 && half < 5, `half of the ink is gone in ${half.toFixed(2)} s`);
    // (the seep leaves the ground dim: far under a stream's ink, so that the dark is not flat black)
    // Even at maximum lit ink (1.18), the replenished quiet ground
    // should pick up no more than three 8-bit levels of its colour.
    assert.ok(JET_ENGINE.seepCap > 0 && JET_ENGINE.seepCap * (1.18 - 0.035) * 255 <= 3);
    assert.ok(JET_ENGINE.seepCap < JET_LOOKS.fill.seepCap / 4);
    // (the flow is the even look's)
    for (const key of ['velFade', 'curl', 'seep', 'seepReach']) assert.equal(JET_ENGINE[key], JET_LOOKS.fill[key], key);
    assert.equal(setJetLook('anything else'), 'glow');                      // (only 'fill' names the even look)
    assert.equal(setJetLook('fill'), 'fill');
    assert.equal(TUNE.flash, 0);
    assert.deepEqual({ ...JET_ENGINE }, { ...JET_LOOKS.fill });
  } finally { setJetLook('fill'); }
});

test('a flash is up at once and then falls away, and the jets beat out of step', () => {
  const N = 4000;
  let peak = 0, peakAt = -1, low = 1, bright = 0;
  for (let i = 0; i < N; i++) {
    const ph = i / N, f = jetFlash(0, ph * FLASH_SEC);                      // (jet 0: its beat is FLASH_SEC long and begins at 0)
    assert.ok(f >= 0 && f <= 1, `at ${ph} of the beat: ${f}`);
    if (f > peak) { peak = f; peakAt = ph; }
    if (f < low) low = f;
    if (f > 0.5) bright++;
  }
  assert.ok(peak > 0.999 && Math.abs(peakAt - FLASH_UP) < 0.002, `the peak ${peak} at ${peakAt} of the beat`);
  assert.ok(FLASH_UP < 0.1, 'it is up in under a tenth of the beat');
  assert.ok(Math.abs(jetFlash(0, (FLASH_UP + FLASH_DOWN) * FLASH_SEC) - Math.exp(-1)) < 1e-9, 'and falls to 1/e in FLASH_DOWN of it');
  assert.ok(low < 0.02, `between two beats it is nearly out (${low})`);
  assert.ok(bright / N > 0.1 && bright / N < 0.25, `over a half for ${(100 * bright / N).toFixed(0)} % of the beat`);
  assert.ok(FLASH_SEC > 3 && FLASH_SEC < 8, 'a beat every few seconds');
  // (out of step: over two minutes four jets are hardly ever all bright at once, some one of them is bright for a
  // good part of the time, and no two of the first eight have the same beat or begin together)
  let all = 0, some = 0;
  const M = 12000;
  for (let i = 0; i < M; i++) { const t = i * 0.01, fs = [0, 1, 2, 3].map((k) => jetFlash(k, t)); if (fs.every((f) => f > 0.5)) all++; if (fs.some((f) => f > 0.5)) some++; }
  assert.ok(all / M < 0.02, `all four bright ${(100 * all / M).toFixed(1)} % of the time`);
  assert.ok(some / M > 0.35 && some / M < 0.8, `some one of four bright ${(100 * some / M).toFixed(0)} % of the time`);
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
    let apart = 0;
    for (let i = 0; i < 400; i++) apart = Math.max(apart, Math.abs(jetFlash(a, i * 0.05) - jetFlash(b, i * 0.05)));
    assert.ok(apart > 0.5, `jets ${a} and ${b} beat together (never more than ${apart.toFixed(2)} apart)`);
  }
});

test('in the flashes a jet pushes harder, wider and whiter at its peak than between two beats; by day no white is mixed in; and a well gives ink for the first part of its round only', () => {
  const { m, d } = of('3333');
  const hot = TUNE.hot;
  try {
    setJetLook('glow');
    const set = buildJets(m, d), j = set.jets[0], k = j.index, per = FLASH_SEC + 0.43 * (k % 5);
    let tHi = 0, tLo = 0;
    for (let i = 0; i < 4000; i++) { const t = (i / 4000) * per; if (jetFlash(k, t) > jetFlash(k, tHi)) tHi = t; if (jetFlash(k, t) < jetFlash(k, tLo)) tLo = t; }
    const hi = jetPackets(set, tHi, 1 / 60)[0], lo = jetPackets(set, tLo, 1 / 60)[0];
    const pushOf = (p) => Math.hypot(...p.copies[0].v), whiteOf = (p) => Math.min(...p.color);
    assert.ok(pushOf(hi) > 2 * pushOf(lo), `the push at the peak ${pushOf(hi).toExponential(2)}, between two beats ${pushOf(lo).toExponential(2)}`);
    assert.ok(hi.dyeRadius > 1.3 * lo.dyeRadius && hi.radius === lo.radius, 'its ink is wider at the peak, the push as wide as ever');
    assert.ok(whiteOf(hi) > whiteOf(lo) + 0.3 && hi.color.every((c) => c <= 1), `its ink is whiter at the peak (${whiteOf(hi).toFixed(2)} against ${whiteOf(lo).toFixed(2)})`);
    // (between two beats the ink is the jet's own colour)
    const own = jetColor(j, tLo);
    assert.ok(lo.color.every((c, i) => Math.abs(c - own[i]) < 0.02), 'between two beats the ink is the jet\'s own');
    // (on a light ground the page sets TUNE.hot to 0: white ink on white would be no ink)
    TUNE.hot = 0;
    const day = jetPackets(set, tHi, 1 / 60)[0], ownHi = jetColor(j, tHi);
    assert.ok(day.color.every((c, i) => Math.abs(c - ownHi[i]) < 1e-12), 'by day the ink of a flash is the jet\'s own colour');
    assert.ok(Math.abs(pushOf(day) - pushOf(hi)) < 1e-12 * (1 + pushOf(hi)), 'and it pushes as hard as by night');
    TUNE.hot = hot;
    // a well: bright ink in its first part (WELL_ON), fades in the gap, then black ink in the dark half (0.42..0.94)
    const w = set.wells[0], wper = WELL_FLASH_SEC + 0.37 * (w.index % 7);
    let on = 0, gap = 0, dark = 0, gave = 0, gaveDark = 0, first = null, last = null;
    for (let f = 0; f < Math.round(wper * 60) * 3; f++) {
      const t = f / 60, ph = wellPhase(w.index, t), mine = jetPackets(set, t, 1 / 60).slice(set.jets.length).find((p) => p.copies === w.copies);
      if (ph < WELL_ON) { on++; if (mine) { gave++; if (!first || ph < first.ph) first = { ph, white: Math.min(...mine.color) }; if (!last || ph > last.ph) last = { ph, white: Math.min(...mine.color) }; } }
      else if (ph >= 0.42 && ph < 0.94) { dark++; if (mine) { gaveDark++; assert.ok(Math.max(...mine.color) < 0.05, `well dark phase is black (${mine.color})`); } }
      else { gap++; assert.ok(!mine, `a well gave ink ${t.toFixed(2)} s in, in the quiet part of its round (ph=${ph.toFixed(2)})`); }
    }
    assert.ok(gave >= 3 && gaveDark >= 3 && gap > on && dark > 2 * on, `it gave bright ink ${gave} times, black ink ${gaveDark} times in three rounds; lit ${on}, gap ${gap}, dark ${dark} frames`);
    assert.ok(first.white > last.white + 0.15, `its ink is whitest as the flash begins (${first.white.toFixed(2)}, then ${last.white.toFixed(2)})`);
    assert.ok(WELL_ON > 0.05 && WELL_ON < 0.3 && WELL_FLASH_SEC > 3 && WELL_FLASH_SEC < 12);
    // by day (hot = 0) a well gives no black ink either
    TUNE.hot = 0;
    for (let f = 0; f < Math.round(wper * 60); f++) {
      const t = f / 60, ph = wellPhase(w.index, t), mine = jetPackets(set, t, 1 / 60).slice(set.jets.length).find((p) => p.copies === w.copies);
      if (ph >= WELL_ON) assert.ok(!mine, 'by day a well emits no dark ink');
    }
    TUNE.hot = hot;
    // (and in the even look every well gives ink all the time, as before)
    setJetLook('fill');
    const even = buildJets(m, d);
    let gaveEven = 0;
    for (let f = 0; f < 6 * TUNE.every; f++) if (jetPackets(even, f / 60, 1 / 60).slice(even.jets.length).some((p) => p.copies === even.wells[0].copies)) gaveEven++;
    assert.equal(gaveEven, 6);
  } finally { TUNE.hot = hot; setJetLook('fill'); }
});

// (his ask of Sat 5 Dec 2026, with a picture of Pavel Dobryakov's fluid: "there's also some bright dots that are going
// in addition to just the regular streams")
test('in a flash a jet throws sparks, more the nearer its peak; a well throws them outwards as its ink comes on; none in the even look, none on a sphere', () => {
  const { m, d } = of('3333');
  const keep = { sparks: TUNE.sparks, sparkWell: TUNE.sparkWell, sparkDay: TUNE.sparkDay, sparkOff: TUNE.sparkOff };
  try {
    setJetLook('glow');
    const set = buildJets(m, d), j = set.jets[0], k = j.index, per = FLASH_SEC + 0.43 * (k % 5), ink = JET_INKS[j.ink % JET_INKS.length];
    // one beat of the first jet, frame by frame: what it asks for is the square of the flash, added up
    let born = 0, due = 0, low = 0, first = null;
    const frames = Math.round(per * 60);
    for (let f = 0; f < frames; f++) {
      const t = f / 60, fl = jetFlash(k, t), pk = jetPackets(set, t, 1 / 60)[0];
      if (fl > 0.15) due += TUNE.sparks * fl * fl / 60;
      if (pk.sparks) {
        born += pk.sparks;
        first = first || pk;
        assert.ok(fl > 0.15, `sparks ${t.toFixed(2)} s in, where the flash is at ${fl.toFixed(2)}`);
        if (fl < 0.5) low += pk.sparks;
        assert.ok(Number.isInteger(pk.sparks) && pk.sparks > 0 && pk.sparks <= 4);
        assert.equal(pk.sparkFrom, 0);
      }
    }
    assert.ok(Math.abs(born - due) <= 1.01, `a beat threw ${born} sparks; the flash's square over the beat makes ${due.toFixed(1)}`);
    assert.ok(born >= 12 && born <= 80, `${born} sparks in a beat`);
    assert.ok(low < 0.35 * born, `most of them while the flash is over half (${born - low} of ${born})`);
    // what a packet says of them
    const u = TUNE.speed * (j.base || j.radius) * j.gain;
    assert.ok(Math.abs(first.sparkKick - TUNE.sparkKick * u) < 1e-9 * (1 + u) && first.sparkKick > 0, 'thrown at a part of the stream\'s own speed');
    assert.equal(first.sparkSpread, TUNE.sparkSpread);
    assert.ok(first.sparkRho > 0 && first.sparkRho <= first.radius, 'they begin inside the nozzle');
    assert.ok(Math.abs(first.sparkSize - TUNE.sparkSize * (j.base || j.radius)) < 1e-12 && first.sparkSize > 0.05 * first.radius && first.sparkSize < 0.5 * first.radius, 'each a small part of the nozzle\'s width');
    assert.ok(!first.sparkRadial);
    // their colour: nearly white by night, never past white; a drop of the jet's own ink by day
    assert.ok(first.sparkTint.every((c, i) => c >= ink.b[i] - 1e-12 && c <= 1) && Math.min(...first.sparkTint) > 0.7, `by night ${first.sparkTint.map((c) => c.toFixed(2))}`);
    TUNE.sparkDay = 1;
    assert.deepEqual(sparkTint(ink), [...ink.a]);
    TUNE.sparkDay = 0;
    // a well: outwards, while its ink is at its hottest, under its own number
    const w = set.wells[0], wper = WELL_FLASH_SEC + 0.37 * (w.index % 7);
    let wb = 0, wOn = 0;
    for (let f = 0; f < Math.round(wper * 60) * 2; f++) {
      const t = f / 60, mine = jetPackets(set, t, 1 / 60).slice(set.jets.length).find((p) => p.copies === w.copies);
      const hot = wellPhase(w.index, t) < SPARK_WELL_ON * WELL_ON;
      if (hot) wOn++;
      if (mine && mine.sparks) {
        wb += mine.sparks;
        assert.ok(hot, 'a well\'s sparks come with the first of its ink');
        assert.equal(mine.sparkRadial, 1);
        assert.equal(mine.sparkFrom, MAX_JETS + w.index);
        assert.ok(mine.sparkKick > 0 && mine.sparkRho > 0 && mine.sparkRho < w.radius && mine.sparkSize > 0 && mine.sparkSize < 0.5 * w.radius && mine.inkOnly);
      }
    }
    assert.ok(Math.abs(wb - TUNE.sparkWell * wOn / 60) <= 2.01 && wb >= 4, `a well threw ${wb} sparks in two rounds (${(TUNE.sparkWell * wOn / 60).toFixed(1)} due)`);
    assert.ok(MAX_JETS + MAX_WELLS <= SPARK_EMITTERS);
    // none where the page turns them off
    TUNE.sparks = 0; TUNE.sparkWell = 0;
    const off = buildJets(m, d);
    for (let f = 0; f < 600; f++) assert.ok(jetPackets(off, f / 60, 1 / 60).every((p) => !p.sparks));
    TUNE.sparks = keep.sparks; TUNE.sparkWell = keep.sparkWell;
    // none at the page's lowest level of quality (it sets sparkOff there), with the rates as they are
    TUNE.sparkOff = 1;
    const lowest = buildJets(m, d);
    for (let f = 0; f < 600; f++) assert.ok(jetPackets(lowest, f / 60, 1 / 60).every((p) => !p.sparks));
    TUNE.sparkOff = 0;
    assert.ok(jetPackets(buildJets(m, d), 0.4, 1 / 60).length > 0);
    // none on a sphere (the engine keeps none there)
    const ball = of('*532'), bset = buildJets(ball.m, ball.d);
    for (let f = 0; f < 600; f++) assert.ok(jetPackets(bset, f / 60, 1 / 60).every((p) => !p.sparks));
    // and none in the even look
    setJetLook('fill');
    const even = buildJets(m, d);
    for (let f = 0; f < 600; f++) assert.ok(jetPackets(even, f / 60, 1 / 60).every((p) => !p.sparks));
  } finally { Object.assign(TUNE, keep); setJetLook('fill'); }
});

test('out-of-sync dark contrast plumes alternate with colored plumes in glow look on dark ground', () => {
  const { m, d } = of('3333');
  const keep = { hot: TUNE.hot, darkPlume: TUNE.darkPlume };
  try {
    setJetLook('glow');
    const set = buildJets(m, d);
    // Jet 0 enters dark phase in the mid-valley (ph ~ 0.67) and stays 0 at peak (ph = 0.07) and tail (ph = 0.99)
    assert.equal(jetDarkMix(0, FLASH_UP * FLASH_SEC), 0);
    assert.equal(jetDarkMix(0, 0.99 * FLASH_SEC), 0);
    assert.equal(jetDarkMix(0, 0.67 * FLASH_SEC), 1);

    const pkDark = jetPackets(set, 0.67 * FLASH_SEC, 1 / 60)[0];
    const pkPeak = jetPackets(set, FLASH_UP * FLASH_SEC, 1 / 60)[0];
    assert.deepEqual(pkDark.color, [0, 0, 0], 'the dark plateau emits no tinted pigment');
    const maxDark = Math.max(...pkDark.color);
    const maxPeak = Math.max(...pkPeak.color);
    assert.ok(maxDark < 0.08 && maxPeak > 0.75, `dark plume (${maxDark.toFixed(2)}) is truly black and contrasts with bright peak (${maxPeak.toFixed(2)})`);

    // Equal black / non-black cycling in time, push, and dyeRadius across the cycle
    let darkTime = 0, darkPush = 0, allPush = 0, darkArea = 0, allArea = 0;
    const per = FLASH_SEC, N = 2000;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * per;
      const d = jetDarkMix(0, t), pk = jetPackets(set, t, 1 / 60)[0], push = Math.hypot(...pk.copies[0].v);
      darkTime += d;
      allPush += push; darkPush += d * push;
      allArea += pk.dyeRadius; darkArea += d * pk.dyeRadius;
    }
    assert.ok(Math.abs(darkTime / N - 0.44) < 0.03, `dark duty cycle ${(darkTime / N).toFixed(3)} ≈ 0.44`);
    assert.ok(Math.abs(darkPush / allPush - 0.43) < 0.06, `dark push share ${(darkPush / allPush).toFixed(3)} balanced`);
    assert.ok(Math.abs(darkArea / allArea - 0.47) < 0.06, `dark width share ${(darkArea / allArea).toFixed(3)} balanced`);

    // Jets enter dark phase out of sync with one another
    let allDark = 0, someDark = 0;
    for (let i = 0; i < 4000; i++) {
      const t = i * 0.02;
      const ds = [0, 1, 2, 3].map((k) => jetDarkMix(k, t));
      if (ds.every((v) => v > 0.5)) allDark++;
      if (ds.some((v) => v > 0.5)) someDark++;
    }
    assert.ok(allDark / 4000 < 0.08, `all 4 jets rarely dark simultaneously (${(100 * allDark / 4000).toFixed(1)}%)`);
    assert.ok(someDark / 4000 > 0.7, 'some jet carries a dark contrast ribbon frequently');

    // Light ground (TUNE.hot = 0) and even look ('fill') disable dark plumes
    TUNE.hot = 0;
    const pkLight = jetPackets(set, 0.67 * FLASH_SEC, 1 / 60)[0];
    assert.ok(Math.max(...pkLight.color) > 0.4, 'light ground keeps colored ink');
    TUNE.hot = keep.hot;
    setJetLook('fill');
    const pkFill = jetPackets(set, 0.67 * FLASH_SEC, 1 / 60)[0];
    assert.ok(Math.max(...pkFill.color) > 0.4, 'even look keeps colored ink');
  } finally {
    Object.assign(TUNE, keep);
    setJetLook('fill');
  }
});

test('cross-orbifold default-view speed normalization keeps spheres, wallpapers, and hyperbolic groups in a calm common band', () => {
  const speedOf = (sig) => {
    const { set } = of(sig);
    const screenScale = set.kind === 'S' ? Math.SQRT1_2 : set.kind === 'E' ? 1 / 2.35 : 0.5;
    const j = set.jets[0];
    const u = TUNE.speed * (j.base || j.radius) * j.gain;
    return { gain: j.gain, u, uScreen: u * screenScale, accel: (u * u) / (2 * j.radius) };
  };
  const base2222 = speedOf('2222');
  assert.ok(Math.abs(base2222.gain - 1) < 1e-9, `2222 baseline gain stays 1 (${base2222.gain})`);
  // (oo has more jets, and so smaller ones, since Sun 27 Dec 2026: there is less to damp)
  for (const [sig, most] of [['2*2', 0.75], ['*22', 0.75], ['x', 0.75], ['22', 0.75], ['1', 0.75], ['oo', 1]]) {
    const s = speedOf(sig);
    assert.ok(s.gain < most, `${sig}: expected damped gain, got ${s.gain.toFixed(3)}`);
  }
  for (const sig of ['2*2', '*432', '*532', '532', '332', '*22', 'x', '22', '1', 'oo']) {
    const s = speedOf(sig);
    assert.ok(s.uScreen < base2222.uScreen * 1.75 && s.uScreen > base2222.uScreen * 0.55,
      `${sig}: nominal screen speed ${s.uScreen.toFixed(3)} out of band around 2222 (${base2222.uScreen.toFixed(3)})`);
    // Nozzle acceleration u^2/(2r) must stay strong enough not to stall on low-order spheres without blowing up high-order spheres
    assert.ok(s.accel >= base2222.accel * 0.55 && s.accel <= base2222.accel * 1.15,
      `${sig}: nozzle accel ${s.accel.toFixed(2)} out of band around 2222 (${base2222.accel.toFixed(2)})`);
  }
  // Rosettes preserve full open-plane reach so streams still illuminate all four corners of the 2.88 plane
  for (const sig of ['3.', '5.', '*5.']) {
    const { set } = of(sig);
    assert.ok(set.jets[0].gain >= 0.99, `${sig}: rosette preserves calibrated corner reach (${set.jets[0].gain})`);
  }
  // Tiny hyperbolic triangles (*642, *237) get lifted above 1.0 without overshooting
  assert.ok(speedOf('*642').gain > 1.3 && speedOf('*642').gain <= 1.85);
});

test('the jets of oo and its kin are near one another: one gets from any of them to any other by steps no longer than on 3333', () => {
  // His note of Tue 15 Dec 2026, 12:31 (n-1215-123140), of oo: "The jets are very far apart, like they don't interact at all." (Then the four at its handles were
  // drawn together until those of one handle came within 1.4 of the other's; since Sun 27 Dec 2026 they stand on all sides of the waists, with others between.)
  const near = (a, b) => Math.min(...a.copies.flatMap((x) => b.copies.map((y) => hdist(x.q, y.q))));
  /** The longest step that one has to go, from jet to jet, to reach them all. */
  const longest = ({ jets }) => {
    const left = new Set(jets.slice(1)), way = new Map(jets.map((j) => [j, near(j, jets[0])]));
    let most = 0;
    while (left.size) {
      const next = [...left].reduce((a, b) => (way.get(b) < way.get(a) ? b : a));
      most = Math.max(most, way.get(next));
      left.delete(next);
      for (const j of left) way.set(j, Math.min(way.get(j), near(j, next)));
    }
    return most;
  };
  const good = longest(of('3333').set);
  assert.ok(good > 1.4 && good < 1.6, `3333: ${good.toFixed(2)}`);
  for (const sig of ['oo', 'ooo', 'oooo', 'ooooooo']) assert.ok(longest(of(sig).set) < good, `${sig}: a step of ${longest(of(sig).set).toFixed(2)}`);

  // At the ends of the Lengths of oo, its waist's and its neck's, the jets at the waists stay clear of one another
  for (const [cut, len] of [[1, 0.6], [1, 7.0], [3, 0.6], [3, 7.0]]) {
    const m = makeModel(parseSignature('oo'));
    setLen(m, cut, len);
    const jets = atFeatures(buildJets(m, buildFluidDomain(m)));
    // (beyond a neck .6 round one of the farther handle's two is out where the grid carries no stream)
    assert.ok(jets.length === 4 || (jets.length === 3 && cut === 3 && len === 0.6), `oo cut ${cut}=${len}: ${jets.length} jets at the waists`);
    jets.forEach((a, i) => jets.slice(i + 1).forEach((b) => assert.ok(near(a, b) > 4 * a.radius, `oo cut ${cut}=${len}: ${a.name} and ${b.name} are ${(near(a, b) / a.radius).toFixed(1)} radii apart`)));
  }
});

test('336 with colorings (c6.2.2, c3.1.2) and peer cone-point orbifolds deduplicate overlapping wells and cycle black and color equally', () => {
  const keep = { hot: TUNE.hot, darkPlume: TUNE.darkPlume };
  try {
    setJetLook('glow');
    tcClear();
    // 1. Overlapping tc wells on shared fixed cone points are deduplicated and marked mixedTc when colors differ
    for (const [sig, text, wantWells, wantMixed] of [
      ['336', 'c6.2.2', 3, 3],
      ['336', 'c3.1.2', 5, 2],
      ['632', 'c3.2.1', 5, 2],
      ['444', 'c2.1.0', 4, 2],
      ['333', 'c3.1.1', 3, 3],
    ]) {
      const m = makeModel(parseSignature(sig));
      tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const d = buildFluidDomain(m), set = buildJets(m, d);
      assert.equal(set.wells.length, wantWells, `${sig} ${text}: deduplicated wells (${set.wells.length})`);
      const mixed = set.wells.filter((w) => w.mixedTc);
      assert.equal(mixed.length, wantMixed, `${sig} ${text}: ${mixed.length} color-permuting fixed-point wells`);
      // Color-permuting fixed-point wells never emit bright multi-color mud in glow mode, only black in the dark half
      const T = set.tc.period;
      for (const w of mixed) {
        let sawBright = false, sawBlack = false;
        for (let f = 0; f < Math.round(T * 60); f++) {
          const p = jetPackets(set, f / 60, 1 / 60).slice(set.jets.length).find((pk) => (w.uv ? pk.uv === w.uv : pk.copies === w.copies));
          if (!p) continue;
          if (Math.max(...p.color) < 0.05) sawBlack = true;
          else sawBright = true;
        }
        assert.ok(!sawBright && sawBlack, `${sig} ${text} ${w.name}: emits black without multi-color blend`);
      }
      // Separated single-color wells (e.g. cone:1 on 336 c3.1.2) still cycle both bright flash and black
      for (const w of set.wells.filter((x) => !x.mixedTc)) {
        let sawBright = false, sawBlack = false;
        for (let f = 0; f < Math.round(T * 60); f++) {
          const p = jetPackets(set, f / 60, 1 / 60).slice(set.jets.length).find((pk) => (w.uv ? pk.uv === w.uv : pk.copies === w.copies));
          if (!p) continue;
          if (Math.max(...p.color) < 0.05) sawBlack = true;
          else sawBright = true;
        }
        assert.ok(sawBright && sawBlack, `${sig} ${text} ${w.name}: cycles both bright and black`);
      }
      tcClear();
    }

    // 2. Peer cone-point orbifolds (336, 444, 632, 248, 237, 3333, 432, 6.) all cycle black and color equally
    for (const sig of ['336', '444', '632', '248', '237', '3333', '432', '6.']) {
      const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), set = buildJets(m, d);
      for (const j of set.jets) {
        const per = FLASH_SEC + 0.43 * (j.index % 5);
        let darkTime = 0, darkPush = 0, allPush = 0;
        for (let i = 0; i < 600; i++) {
          const t = (i / 600) * per, dm = jetDarkMix(j.index, t), pk = jetPackets(set, t, 1 / 60)[j.index];
          const v = pk.v ? Math.hypot(...pk.v) : Math.hypot(...(pk.copies[0].v));
          darkTime += dm; allPush += v; darkPush += dm * v;
        }
        assert.ok(Math.abs(darkTime / 600 - 0.44) < 0.03, `${sig} jet ${j.index}: dark duty ${(darkTime / 600).toFixed(3)}`);
        assert.ok(Math.abs(darkPush / allPush - 0.43) < 0.06, `${sig} jet ${j.index}: dark push share ${(darkPush / allPush).toFixed(3)}`);
      }
      for (const w of set.wells) {
        const wper = WELL_FLASH_SEC + 0.37 * (w.index % 7);
        let sawBright = false, sawBlack = false;
        for (let f = 0; f < Math.round(wper * 60); f++) {
          const pk = jetPackets(set, f / 60, 1 / 60).slice(set.jets.length).find((p) => (w.uv ? p.uv === w.uv : p.copies === w.copies));
          if (!pk) continue;
          if (Math.max(...pk.color) < 0.05) sawBlack = true;
          else sawBright = true;
        }
        assert.ok(sawBright && sawBlack, `${sig} ${w.name}: well cycles bright and black`);
      }
    }
  } finally {
    tcClear();
    Object.assign(TUNE, keep);
    setJetLook('fill');
  }
});

test('*2223 tc and peer hyperbolic Jets preserve pure-black dark plumes alternating with bright color plumes', () => {
  assert.equal(TUNE.darkPlume, 1);
  const keep = { darkPlume: TUNE.darkPlume };
  try {
    setJetLook('glow');
    for (const [sig, text] of [['*2223', 'g1_c2.0.0.1_t2.0.0.1'], ['*2223', null], ['*642', null], ['3333', null], ['2223', null]]) {
      tcClear();
      const m = makeModel(parseSignature(sig));
      if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const d = buildFluidDomain(m), set = buildJets(m, d);
      const T = set.tc && set.tc.period > 0 ? set.tc.period : FLASH_SEC;
      let sawDark = false, sawBright = false;
      for (let f = 0; f < Math.round(T * 60); f++) {
        const pks = jetPackets(set, f / 60, 1 / 60);
        for (const p of pks) {
          const mx = Math.max(...p.color);
          if (mx === 0) sawDark = true;
          if (mx > 0.75) sawBright = true;
        }
      }
      assert.ok(sawDark && sawBright, `${sig}${text ? ' ' + text : ''}: emits pure-black dark plumes and bright colored plumes`);
    }
  } finally {
    tcClear();
    Object.assign(TUNE, keep);
    setJetLook('fill');
  }
});
