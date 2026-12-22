// crosscaps.test.js — non-orientable hyperbolic orbifolds with crosscaps (×):
// exact O+(2,1) Möbius cuff transitions, tiling coverage, Gauss-Bonnet Dirichlet tiles,
// cutting around × in carve.js, and pattern/scene/rims/prints rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { I3, ORIGIN, TAU, mul, mulAll, inv, apply, det, dist, mdot, tx, rot, fromDisc, matDiff, ROT_PI } from '../src/hyp.js';
import { defaultState, geometry, stepOf, checkState, isHyperbolic, areaOf, isCross, isMirror, reroot, setTwist, setLength, pieces, partKeys, keyOf, CROSS0 } from '../src/tree.js';
import { tilesWithin, tilesNear } from '../src/tile-walk.js';
import { cut, join, canCut } from '../src/carve.js';
import { tileOf, surfaceArea } from '../src/pane.js';
import { scene, rims } from '../src/pattern.js';
import { printOf, CELL_PRINTS, rippleStep } from '../src/prints.js';
import { signatureOf } from '../src/vendor/sym/orbifold.js';
import { GH } from '../src/vendor/psu.js';
import { rng } from './support.js';

const FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const modelOf = (st) => ({ kind: 'H', st, geo: geometry(st) });

function unglued(T) {
  const { D, A } = T, n = D.n;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const e = D.edges[i], gi = inv(A.maps[i]), a = apply(gi, D.verts[i]), b = apply(gi, D.verts[(i + 1) % n]);
    if (e.mirror) { if (dist(a, D.verts[i]) > 1e-6 || dist(b, D.verts[(i + 1) % n]) > 1e-6) bad++; continue; }
    const u = D.verts[e.to], v = D.verts[(e.to + 1) % n];
    if (!(e.rev ? dist(a, u) < 1e-6 && dist(b, v) < 1e-6 : dist(a, v) < 1e-6 && dist(b, u) < 1e-6)) bad++;
  }
  return bad;
}

test('defaultState supports positional, opts, and object signatures for crosscaps and validates hyperbolicity', () => {
  assert.ok(isHyperbolic([2, 3], 0, 0, 0, 1));      // 23×
  assert.ok(isHyperbolic([], 0, 0, 0, 3));          // ×××
  assert.ok(isHyperbolic([], 1, 0, 0, 1));          // o×
  assert.ok(isHyperbolic([3, 3, 3], 0, 0, 0, 1));   // 333×
  assert.ok(isHyperbolic([3, 3, 3], 0, [[2]], 0, 1)); // 333*2×
  assert.ok(!isHyperbolic([2, 2], 0, 0, 0, 1));     // 22× is Euclidean
  assert.ok(!isHyperbolic([], 0, 0, 0, 2));         // ×× is Euclidean

  const s1 = defaultState([2, 3], 0, 0, 0, 1);
  const s2 = defaultState([2, 3], 0, 0, 0, { cross: 1 });
  const s3 = defaultState({ orders: [2, 3], cross: 1 });
  for (const st of [s1, s2, s3]) {
    assert.equal(checkState(st), null);
    assert.equal(st.X, 1);
    assert.equal(Object.keys(st.cuts).length, 1);
    assert.equal(isCross(st, 1), true);
    assert.equal(isMirror(st, 1), false);
    assert.equal(st.cuts[1].len, CROSS0);
    assert.equal(st.cuts[1].tw, 0);
    assert.equal(st.cuts[1].vis, 1);
  }
});

test('exact O+(2,1) crosscap transition: G_cross^2 = I3, det(gamma) = -1, gamma^2 = K_i tx(+-L) K_i^-1', () => {
  const cases = [
    { name: '23×', st: defaultState([2, 3], 0, 0, 0, { cross: 1 }) },
    { name: '×××', st: defaultState([], 0, 0, 0, { cross: 3 }) },
    { name: 'o×', st: defaultState([], 1, 0, 0, { cross: 1 }) },
    { name: '333×', st: defaultState([3, 3, 3], 0, 0, 0, { cross: 1 }) },
  ];
  for (const { name, st } of cases) {
    // Vary crosscap lengths to test general L
    for (const [id, cut] of Object.entries(st.cuts)) if (cut.cross !== undefined) cut.len = 1.7 + 0.5 * cut.cross;
    const geo = geometry(st);
    let checked = 0;
    for (let y = 0; y < st.pants.length; y++) {
      const H = geo.hex[y];
      for (let i = 0; i < 3; i++) {
        const e = st.pants[y][i];
        if (e.c === undefined || !isCross(st, e.c)) continue;
        const L = st.cuts[e.c].len, Ki = H.end[i].K, Kii = inv(Ki);
        const nb0 = geo.nb[y][0].find((r) => r.via.cross === e.c && r.via.i === i);
        const nb1 = geo.nb[y][1].find((r) => r.via.cross === e.c && r.via.i === i);
        assert.ok(nb0 && nb1, `${name}: crosscap neighbor on both parities`);
        assert.equal(nb0.y, y);
        assert.equal(nb0.par, 1);
        assert.equal(nb1.y, y);
        assert.equal(nb1.par, 0);

        const G = nb0.M;
        const wantG = mulAll(Ki, tx(L / 2), ROT_PI, Kii);
        assert.ok(matDiff(G, wantG) < 1e-12, `${name}: G_cross formula mismatch`);
        assert.ok(matDiff(mul(G, G), I3) < 1e-11, `${name}: G_cross^2 !== I3`);
        assert.ok(Math.abs(det(G) - 1) < 1e-12, `${name}: det(G_cross) !== +1`);

        // stepOf matches geometry()
        const st0 = stepOf(geo, y, 0, nb0.via);
        const st1 = stepOf(geo, y, 1, nb1.via);
        assert.ok(matDiff(st0.M, nb0.M) < 1e-12 && matDiff(st0.Mc, nb0.Mc) < 1e-12 && st0.par === 1);
        assert.ok(matDiff(st1.M, nb1.M) < 1e-12 && matDiff(st1.Mc, nb1.Mc) < 1e-12 && st1.par === 0);

        // Deck glide reflections gamma_- = refl[(i+1)%3] * G and gamma_+ = G * refl[(i+1)%3]
        const seamRefl = H.refl[(i + 1) % 3];
        const gammaMinus = mul(seamRefl, G);
        const gammaPlus = mul(G, seamRefl);
        assert.ok(Math.abs(det(gammaMinus) + 1) < 1e-11, `${name}: det(gamma_-) !== -1`);
        assert.ok(Math.abs(det(gammaPlus) + 1) < 1e-11, `${name}: det(gamma_+) !== -1`);
        assert.ok(matDiff(gammaMinus, mulAll(Ki, tx(-L / 2), FLIP_Y, Kii)) < 1e-11, `${name}: gamma_- exact form`);
        assert.ok(matDiff(gammaPlus, mulAll(Ki, tx(L / 2), FLIP_Y, Kii)) < 1e-11, `${name}: gamma_+ exact form`);
        assert.ok(matDiff(mul(gammaMinus, gammaMinus), mulAll(Ki, tx(-L), Kii)) < 1e-10, `${name}: gamma_-^2 !== tx(-L)`);
        assert.ok(matDiff(mul(gammaPlus, gammaPlus), mulAll(Ki, tx(L), Kii)) < 1e-10, `${name}: gamma_+^2 !== tx(+L)`);
        checked++;
      }
    }
    assert.equal(checked, st.X, `${name}: checked every crosscap`);
  }
});

test('crosscap surfaces tile H^2 once with both orientations, across default and randomized parameters', () => {
  const R = rng(41);
  const cases = [
    ['23×', [2, 3], 0, 0, 1],
    ['×××', [], 0, 0, 3],
    ['o×', [], 1, 0, 1],
    ['333×', [3, 3, 3], 0, 0, 1],
    ['222×', [2, 2, 2], 0, 0, 1],
    ['333*2×', [3, 3, 3], 0, [[2]], 1],
  ];
  for (const [name, orders, H, mirrors, X] of cases) {
    for (let trial = 0; trial < 2; trial++) {
      const st = defaultState(orders, H, mirrors, 0, { cross: X });
      if (trial) {
        for (const c of Object.values(st.cuts)) {
          c.len = 1.2 + 2.5 * R();
          if (c.mir === undefined && c.cross === undefined && c.arc === undefined) c.tw = R() - 0.5;
        }
      }
      reroot(st);
      assert.equal(checkState(st), null, name);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(name === '333*2×' ? 5.6 : 4.4));
      assert.ok(tiles.some((t) => det(t.M) < 0 && t.par === 0), `${name}: has orientation-reversing par=0 deck copies`);
      assert.ok(tiles.some((t) => det(t.M) > 0 && t.par === 0), `${name}: has orientation-preserving par=0 deck copies`);
      for (let q = 0; q < 35; q++) {
        const r = 0.78 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const Hx = geo.hex[t.y];
          if (Hx.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of Hx.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${name} trial ${trial}: point lies in ${inside} tiles`);
      }
    }
  }
});

test('exact Gauss-Bonnet Dirichlet tile area via tileOf(st) on 23×, ×××, 333×, o×, 222×, 333*2×', () => {
  const cases = [
    { name: '23×', st: defaultState([2, 3], 0, 0, 0, { cross: 1 }), wantArea: Math.PI / 3, wantX: 1, wantCones: [2, 3], wantStars: 0 },
    { name: '×××', st: defaultState([], 0, 0, 0, { cross: 3 }), wantArea: 2 * Math.PI, wantX: 3, wantCones: [], wantStars: 0 },
    { name: '333×', st: defaultState([3, 3, 3], 0, 0, 0, { cross: 1 }), wantArea: 2 * Math.PI, wantX: 1, wantCones: [3, 3, 3], wantStars: 0 },
    { name: 'o×', st: defaultState([], 1, 0, 0, { cross: 1 }), wantArea: 2 * Math.PI, wantX: 3, wantCones: [], wantStars: 0 }, // Dyck's theorem: o× = ×××
    { name: '222×', st: defaultState([2, 2, 2], 0, 0, 0, { cross: 1 }), wantArea: Math.PI, wantX: 1, wantCones: [2, 2, 2], wantStars: 0 },
    { name: '333*2×', st: defaultState([3, 3, 3], 0, [[2]], 0, { cross: 1 }), wantArea: 4.5 * Math.PI, wantX: 1, wantCones: [3, 3, 3], wantStars: 1 },
  ];
  for (const c of cases) {
    reroot(c.st);
    assert.ok(Math.abs(surfaceArea(c.st) - c.wantArea) < 1e-12, `${c.name}: surfaceArea`);
    const T = tileOf(c.st);
    assert.ok(T, `${c.name}: tileOf returned a Dirichlet tile`);
    const gotArea = Math.abs(GH.area(T.D.verts));
    assert.ok(Math.abs(gotArea - c.wantArea) < 1e-4, `${c.name}: Gauss-Bonnet area ${gotArea} vs ${c.wantArea}`);
    assert.equal(unglued(T), 0, `${c.name}: zero unglued edges`);
    const sig = signatureOf(T.A);
    assert.equal(sig.x + 2 * sig.o, c.wantX, `${c.name}: non-orientable genus matches`);
    assert.deepEqual(sig.cones.slice().sort((a, b) => a - b), c.wantCones, `${c.name}: cones match`);
    assert.equal(sig.stars.length, c.wantStars, `${c.name}: mirrors match`);
  }
});

test('cutting around × works in carve.js (333×, 222×, ××××), setTwist ignores isCross, join keeps isCross', () => {
  for (const [name, st0] of [
    ['333×', reroot(defaultState([3, 3, 3], 0, 0, 0, { cross: 1 }))],
    ['222×', reroot(defaultState([2, 2, 2], 0, 0, 0, { cross: 1 }))],
    ['××××', reroot(defaultState([], 0, 0, 0, { cross: 4 }))],
  ]) {
    const ends = pieces(st0).list[0].ends;
    assert.equal(ends.length, 4, `${name}: 4 features in the piece`);
    const crossEnd = ends.find((e) => e.c !== undefined && isCross(st0, e.c));
    assert.ok(crossEnd, `${name}: crosscap is a feature end`);
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        assert.equal(canCut(st0, ends[i], ends[j]).ok, true);
        const r = cut(st0, ends[i], ends[j]);
        assert.equal(checkState(r.st), null, `${name} cut ${keyOf(ends[i])}+${keyOf(ends[j])}`);
        if (r.fresh) assert.ok(r.slip < 1e-5, `${name}: slip ${r.slip}`);
        // Separating cut has Length + Twist; crosscap keeps tw = 0 and cannot be joined away
        assert.equal(r.st.cuts[crossEnd.c].tw, 0);
        setTwist(r.st, crossEnd.c, 0.35);
        assert.equal(r.st.cuts[crossEnd.c].tw, 0, `${name}: setTwist ignores isCross`);
        assert.ok(join(r.st, crossEnd.c).cuts[crossEnd.c].vis > 0, `${name}: join refuses to hide isCross`);
        // Separating cut CAN take a twist and CAN be joined away
        setTwist(r.st, r.id, 0.25);
        assert.ok(Math.abs(r.st.cuts[r.id].tw - 0.25) < 1e-12);
        assert.equal(join(r.st, r.id).cuts[r.id].vis, 0);
        const pk = partKeys(r.st, r.id);
        assert.equal(pk[0].length + pk[1].length, 4);
      }
    }
  }
});

test('scene, rims, prints, and reroot across crosscaps produce finite values with zero NaNs', () => {
  for (const st of [
    defaultState([2, 3], 0, 0, 0, { cross: 1 }),
    defaultState([], 0, 0, 0, { cross: 3 }),
    defaultState([3, 3, 3], 0, 0, 0, { cross: 1 }),
    defaultState([], 1, 0, 0, { cross: 1 }),
  ]) {
    reroot(st);
    const m = modelOf(st);
    const sc = scene(m, 4.2, { cache: false });
    assert.ok(sc.lines.some((l) => l.cross), 'emits crosscap core line');
    assert.ok(sc.edges.length > 0, 'emits crosscap edges on both sides of core');
    assert.ok(sc.edges.some((e) => det(e.F) > 0) && sc.edges.some((e) => det(e.F) < 0), 'edges have both hands across glide reflection');
    const rm = rims(m);
    const crossId = Object.keys(st.cuts).find((id) => isCross(st, id));
    assert.ok(rm['c' + crossId] && rm['c' + crossId].pts.length > 10);
    for (const pt of rm['c' + crossId].pts) assert.ok(pt.every(Number.isFinite));
    assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0);
    for (const pk of CELL_PRINTS) {
      const pr = printOf(m, {}, pk);
      assert.ok(pr['c' + crossId] && pr['c' + crossId].strands);
    }
    // Pan across a crosscap and reroot cleanly
    const st2 = defaultState([2, 3], 0, 0, 0, { cross: 1 });
    setLength(st2, 1, 3.1);
    st2.view = mul(tx(2.2), st2.view);
    reroot(st2);
    assert.ok(st2.view.every(Number.isFinite));
    assert.ok(tilesNear(geometry(st2), 3.5).length > 4);
  }
});
