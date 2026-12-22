// mirror-polygons.test.js — hyperbolic neck-less mirror doubles:
//   'poly'       (*237, *238, *239, *245, *642, *452, *552, *23∞, *∞∞∞, *3333, *22222, *222222, 12-16 corners)
//   'cone-crown' (3*4, 4*3, 2*32, 2*222, 3*∞, 2*∞∞, 3*23)
//   'two-border' (*3*, *22*22, *2*3, *2×, *2f, *23*)
import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, apply, inv, det, dist, mdot, fromDisc, ORIGIN } from '../src/hyp.js';
import { defaultState, geometry, checkState, isHyperbolic, areaOf, isArc, isMirror, isCross, isFunnel, funnelled, cusped, funnelAt, reroot, setTwist, setLength } from '../src/tree.js';
import { tilesWithin, tilesNear } from '../src/tile-walk.js';
import { canCut, join } from '../src/carve.js';
import { tileOf, surfaceArea } from '../src/pane.js';
import { scene, rims } from '../src/pattern.js';
import { printOf, CELL_PRINTS, rippleStep } from '../src/prints.js';
import { signatureOf } from '../src/vendor/sym/orbifold.js';
import { GH } from '../src/vendor/psu.js';
import { rng } from './support.js';

const INF = Infinity;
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

test('poly: pure reflective polygons (*237..*222222, ideal *23∞/*∞∞∞, and up to 16 corners)', () => {
  const compact = [
    ['*237', [2, 3, 7], Math.PI / 42],
    ['*238', [2, 3, 8], Math.PI / 24],
    ['*239', [2, 3, 9], Math.PI / 18],
    ['*245', [2, 4, 5], Math.PI / 20],
    ['*642', [6, 4, 2], Math.PI / 12],
    ['*452', [4, 5, 2], Math.PI / 20],
    ['*552', [5, 5, 2], Math.PI / 10],
    ['*3333', [3, 3, 3, 3], (2 * Math.PI) / 3],
    ['*22222', [2, 2, 2, 2, 2], Math.PI / 2],
    ['*222222', [2, 2, 2, 2, 2, 2], Math.PI],
  ];
  for (const [name, corners, wantArea] of compact) {
    assert.ok(isHyperbolic([], 0, [corners]), `${name}: hyperbolic`);
    const st = defaultState([], 0, [corners]);
    assert.equal(st.mirrorDouble, 'poly');
    assert.equal(checkState(st), null, name);
    assert.equal(Object.keys(st.cuts).length, corners.length - 3, `${name}: m-3 arc cuts`);
    for (const [id, cut] of Object.entries(st.cuts)) {
      assert.equal(isArc(st, id), true);
      assert.equal(cut.tw, 0);
      assert.ok(cut.vis > 0, `${name}: arc cut visible`);
      setTwist(st, id, 0.3);
      assert.equal(st.cuts[id].tw, 0, `${name}: setTwist ignored on arc`);
      assert.ok(join(st, id).cuts[id].vis > 0, `${name}: join keeps arc`);
    }
    assert.equal(canCut(st, { k: 0 }, { k: 1 }).ok, false);
    assert.ok(Math.abs(areaOf([], 0, [corners]) - wantArea) < 1e-12, `${name}: areaOf`);
    assert.ok(Math.abs(surfaceArea(st) - wantArea) < 1e-12, `${name}: surfaceArea`);

    const T = tileOf(st);
    assert.ok(T, `${name}: tileOf found Dirichlet tile`);
    const gotArea = Math.abs(GH.area(T.D.verts));
    assert.ok(Math.abs(gotArea - wantArea) < 1e-4, `${name}: Gauss-Bonnet area ${gotArea} vs ${wantArea}`);
    assert.equal(unglued(T), 0, `${name}: all edges glued`);
    const sig = signatureOf(T.A);
    assert.equal(sig.stars.length, 1, `${name}: 1 mirror boundary`);
    assert.deepEqual(sig.stars[0].slice().sort((a, b) => a - b), corners.slice().sort((a, b) => a - b), `${name}: corners match`);

    const m = modelOf(st);
    const sc = scene(m, 4.0, { cache: false });
    assert.ok(sc.segs.length >= 3, `${name}: emits mirror segments`);
    assert.ok(sc.corners.length >= 1, `${name}: emits corners`);
    const rm = rims(m);
    assert.equal(Object.keys(rm).length, corners.length, `${name}: Voronoi rims for every corner`);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
    assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0);
    for (const pk of CELL_PRINTS) assert.ok(Object.keys(printOf(m, {}, pk)).length === corners.length);
  }

  // Deformable arc sliders on *3333 and *22222 preserve Gauss-Bonnet area
  for (const [name, corners, wantArea] of [['*3333', [3, 3, 3, 3], (2 * Math.PI) / 3], ['*22222', [2, 2, 2, 2, 2], Math.PI / 2]]) {
    const st = defaultState([], 0, [corners]);
    setLength(st, 1, st.cuts[1].len * 1.35);
    if (st.cuts[2]) setLength(st, 2, st.cuts[2].len * 0.82);
    reroot(st);
    const T = tileOf(st);
    assert.ok(T, `${name} deformed: tileOf`);
    assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - wantArea) < 1e-4, `${name} deformed: exact area`);
  }

  // Ideal polygons (*23∞, *∞∞∞) and high-corner polygons (12 and 16 corners)
  for (const [name, corners] of [
    ['*23∞', [2, 3, INF]],
    ['*∞∞∞', [INF, INF, INF]],
    ['*234∞', [2, 3, 4, INF]],
    ['*2^12', Array(12).fill(2)],
    ['*3^16', Array(16).fill(3)],
  ]) {
    const st = defaultState([], 0, [corners]);
    assert.equal(checkState(st), null, name);
    assert.equal(Object.keys(st.cuts).length, corners.length - 3);
    const m = modelOf(st);
    const sc = scene(m, 3.6, { cache: false });
    assert.ok(sc.segs.length >= 3, `${name}: mirror segments`);
    if (corners.includes(INF)) {
      assert.equal(cusped(st), true);
      assert.equal(tileOf(st), null);
      assert.ok(sc.tips.length >= 1, `${name}: ideal tips`);
    } else {
      assert.ok(tilesNear(m.geo, 3.2).length > 3);
    }
    const rm = rims(m);
    assert.equal(Object.keys(rm).length, corners.length, `${name}: rims`);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }
});

test('cone-crown: p*a_1...a_m (3*4, 4*3, 2*32, 2*222, 3*∞, 2*∞∞) exact area, mirror axis, and twin cones', () => {
  const compact = [
    ['3*4', [3], [4], Math.PI / 12, 0],
    ['4*3', [4], [3], Math.PI / 6, 0],
    ['2*32', [2], [3, 2], Math.PI / 6, 1],
    ['2*222', [2], [2, 2, 2], Math.PI / 2, 2],
    ['3*23', [3], [2, 3], Math.PI / 2, 1],
  ];
  for (const [name, orders, corners, wantArea, wantCuts] of compact) {
    assert.ok(isHyperbolic(orders, 0, [corners]), `${name}: hyperbolic`);
    const st = defaultState(orders, 0, [corners]);
    assert.equal(st.mirrorDouble, 'cone-crown');
    assert.equal(checkState(st), null, name);
    assert.equal(Object.keys(st.cuts).length, wantCuts, `${name}: m-1 arc cuts`);
    if (wantCuts > 0) {
      assert.ok(Math.abs(st.cuts[wantCuts].tw - 0.25) < 1e-12, `${name}: last arc has quarter-turn tw = 0.25`);
      setTwist(st, wantCuts, 0.1);
      assert.ok(Math.abs(st.cuts[wantCuts].tw - 0.25) < 1e-12, `${name}: setTwist preserves arc twist`);
    }
    const T = tileOf(st);
    assert.ok(T, `${name}: tileOf found Dirichlet tile`);
    const gotArea = Math.abs(GH.area(T.D.verts));
    assert.ok(Math.abs(gotArea - wantArea) < 1e-4, `${name}: Gauss-Bonnet area ${gotArea} vs ${wantArea}`);
    assert.equal(unglued(T), 0, `${name}: zero unglued edges`);
    const sig = signatureOf(T.A);
    assert.deepEqual(sig.cones, orders, `${name}: cone order matches`);
    assert.equal(sig.stars.length, 1);
    assert.deepEqual(sig.stars[0].slice().sort((a, b) => a - b), corners.slice().sort((a, b) => a - b), `${name}: corner orders match`);

    const m = modelOf(st);
    const sc = scene(m, 4.2, { cache: false });
    assert.ok(sc.segs.length >= 2, `${name}: emits symmetry axis / mirror segs`);
    assert.ok(sc.cones.some((c) => det(c.T) > 0) && sc.cones.some((c) => det(c.T) < 0), `${name}: twin cone has both hands across x=0 mirror`);
    const rm = rims(m);
    assert.ok(rm.f0 && rm.k0, `${name}: rims for cone and corners`);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }

  // Varying arc length on 2*32 keeps exact Gauss-Bonnet area π/6
  {
    const st = defaultState([2], 0, [[3, 2]]);
    setLength(st, 1, 3.4);
    reroot(st);
    const T = tileOf(st);
    assert.ok(T && Math.abs(Math.abs(GH.area(T.D.verts)) - Math.PI / 6) < 1e-4);
  }

  // Ideal cone-crowns: 3*∞, 2*∞∞
  for (const [name, orders, corners] of [['3*∞', [3], [INF]], ['2*∞∞', [2], [INF, INF]]]) {
    const st = defaultState(orders, 0, [corners]);
    assert.equal(checkState(st), null, name);
    assert.equal(cusped(st), true);
    const m = modelOf(st), sc = scene(m, 4.0, { cache: false });
    assert.ok(sc.segs.length >= 2 && sc.tips.length >= 1 && sc.cones.length >= 2, `${name}: scene populated`);
    const rm = rims(m);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }
});

test('two-border: *3*, *22*22, *2*3, *2×, *2f exact Gauss-Bonnet areas, tiling, and moduli', () => {
  // *3* (1D, area 2π/3)
  {
    const st = defaultState([], 0, [[3], []]);
    assert.equal(st.mirrorDouble, 'two-border');
    assert.equal(checkState(st), null);
    assert.equal(Object.keys(st.cuts).length, 1);
    assert.equal(isMirror(st, 1), true);
    setTwist(st, 1, 0.3);
    assert.equal(st.cuts[1].tw, 0);
    for (const L of [1.8, 2.4, 3.6]) {
      setLength(st, 1, L);
      reroot(st);
      const T = tileOf(st);
      assert.ok(T, `*3* L=${L}: tileOf`);
      assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - (2 * Math.PI) / 3) < 1e-4, `*3* L=${L}: area 2π/3`);
      assert.equal(unglued(T), 0);
      const sig = signatureOf(T.A);
      assert.equal(sig.stars.length, 2);
      assert.deepEqual(sig.stars.map((s) => s.join('')).sort(), ['', '3']);
    }
  }

  // *2*3 (2D: neck Length + Twist, area 7π/6) and *22*22 (4D: neck Length+Twist + 2 collar arcs, area 2π)
  for (const [name, mirrors, wantArea, wantCuts] of [
    ['*2*3', [[2], [3]], (7 * Math.PI) / 6, 1],
    ['*22*22', [[2, 2], [2, 2]], 2 * Math.PI, 3],
  ]) {
    const st = defaultState([], 0, mirrors);
    assert.equal(st.mirrorDouble, 'two-border');
    assert.equal(checkState(st), null, name);
    assert.equal(Object.keys(st.cuts).length, wantCuts, `${name}: cut count`);
    setTwist(st, 1, 0.21);
    setLength(st, 1, 2.9);
    assert.ok(Math.abs(st.cuts[1].tw - 0.21) < 1e-12, `${name}: neck takes twist`);
    reroot(st);
    const T = tileOf(st);
    assert.ok(T, `${name}: tileOf`);
    assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - wantArea) < 1e-4, `${name}: exact area`);
    assert.equal(unglued(T), 0, `${name}: zero unglued edges`);
    const m = modelOf(st), sc = scene(m, 4.0, { cache: false });
    assert.ok(sc.segs.length >= 2 && sc.corners.length >= 2);
    const rm = rims(m);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }

  // *2× (1D, area π/2)
  {
    const st = defaultState([], 0, [[2]], 0, { cross: 1 });
    assert.equal(st.mirrorDouble, 'two-border');
    assert.equal(checkState(st), null);
    assert.equal(isCross(st, 1), true);
    const T = tileOf(st);
    assert.ok(T, '*2×: tileOf');
    assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - Math.PI / 2) < 1e-4, '*2×: area π/2');
    assert.equal(unglued(T), 0);
    const sig = signatureOf(T.A);
    assert.equal(sig.x, 1);
    assert.deepEqual(sig.stars, [[2]]);
  }

  // *2f (1D with open funnel)
  {
    const st = defaultState([], 0, [[2]], 1);
    assert.equal(st.mirrorDouble, 'two-border');
    assert.equal(checkState(st), null);
    assert.equal(funnelled(st), true);
    assert.equal(isFunnel(st, 1), true);
    assert.equal(tileOf(st), null);
    const m = modelOf(st), sc = scene(m, 4.0, { cache: false });
    assert.ok(sc.segs.length >= 1 && sc.funnels.length >= 2 && sc.corners.length >= 1);
    const R = rng(19);
    let sawFunnel = 0;
    for (let q = 0; q < 40; q++) {
      const r = 0.85 * Math.sqrt(R()), a = TAU * R();
      if (funnelAt(m.geo, fromDisc(r * Math.cos(a), r * Math.sin(a)))) sawFunnel++;
    }
    assert.ok(sawFunnel > 0, '*2f: funnelAt detects funnel region');
    const rm = rims(m);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }
});

test('mirror-double tiling covers H^2 without overlaps', () => {
  const R = rng(53);
  for (const [name, st] of [
    ['*237', defaultState([], 0, [[2, 3, 7]])],
    ['*3333', defaultState([], 0, [[3, 3, 3, 3]])],
    ['*22222', defaultState([], 0, [[2, 2, 2, 2, 2]])],
    ['3*4', defaultState([3], 0, [[4]])],
    ['2*32', defaultState([2], 0, [[3, 2]])],
    ['*3*', defaultState([], 0, [[3], []])],
    ['*2*3', defaultState([], 0, [[2], [3]])],
  ]) {
    const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4.2));
    for (let q = 0; q < 30; q++) {
      const r = 0.75 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let inside = 0, edge = false;
      for (const t of tiles) {
        const Hx = geo.hex[t.y];
        if (Hx.flat) continue;
        const loc = apply(inv(t.M), x);
        let mm = -Infinity;
        for (const s of Hx.sides) mm = Math.max(mm, mdot(loc, s.n));
        if (mm < -1e-7) inside++; else if (mm < 1e-7) edge = true;
      }
      if (!edge) assert.equal(inside, 1, `${name}: point lies in ${inside} tiles`);
    }
  }
});
