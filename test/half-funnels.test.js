// half-funnels.test.js — reflection Schottky half-funnels (*|*|*, *|*|*|*, *2|*|*)
// and elementary hyperbolic 2-funnel cylinders (ff, f*, f×).
import test from 'node:test';
import assert from 'node:assert/strict';
import { I3, ORIGIN, TAU, mul, inv, apply, det, dist, mdot, mcross, unitLn, tx, ty, rot, fromDisc, matDiff } from '../src/hyp.js';
import { defaultState, geometry, checkState, isHyperbolic, isMirror, isFunnel, isHalfFunnel, isArc, isCross, isElementary, funnelled, funnelAt, reroot, setLength, setTwist, FUNNEL0 } from '../src/tree.js';
import { tileHere } from '../src/tile-locate.js';
import { tilesWithin, tilesNear, elementaryTiles } from '../src/tile-walk.js';
import { canCut, join } from '../src/carve.js';
import { tileOf } from '../src/pane.js';
import { scene, rims } from '../src/pattern.js';
import { printOf, CELL_PRINTS, rippleStep } from '../src/prints.js';
import { sizesFor, polysFor, framesOf, retie } from '../src/commas.js';
import { rng } from './support.js';
import { parseSignature, makeModel } from '../src/model.js';

const FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const modelOf = (st) => ({ kind: 'H', st, geo: geometry(st) });

test('*|*|* (3 half-funnels): 1 right-angled hexagon, 3 Length-only cuts, extended mirror seams, non-overlapping tiles', () => {
  assert.ok(isHyperbolic([], 0, [], 0, 0, 3));
  assert.ok(!isHyperbolic([], 0, [], 0, 0, 2)); // *|* has cost = 2, not > 2

  const st = defaultState([], 0, [], 0, { halfFunnels: 3 });
  assert.equal(st.mirrorDouble, 'half-funnel');
  assert.equal(st.halfFunnels, 3);
  assert.equal(funnelled(st), true);
  assert.equal(checkState(st), null);
  assert.equal(st.pants.length, 1);
  assert.equal(Object.keys(st.cuts).length, 3);
  for (const id of [1, 2, 3]) {
    assert.equal(isMirror(st, id), true);
    assert.equal(isFunnel(st, id), true);
    assert.equal(isHalfFunnel(st, id), true);
    assert.equal(st.cuts[id].len, FUNNEL0);
    assert.equal(st.cuts[id].tw, 0);
    assert.equal(st.cuts[id].vis, id);
    setTwist(st, id, 0.3);
    assert.equal(st.cuts[id].tw, 0, 'half-funnel has no twist');
    assert.ok(join(st, id).cuts[id].vis > 0, 'half-funnel cannot be joined away');
  }
  assert.equal(canCut(st, { c: 1 }, { c: 2 }).ok, false);
  assert.equal(tileOf(st), null, 'non-compact half-funnel has no compact Dirichlet tile');

  // Vary the 3 pairwise mirror distances
  setLength(st, 1, 1.8);
  setLength(st, 2, 2.7);
  setLength(st, 3, 3.2);
  reroot(st);
  const m = modelOf(st), { geo } = m;
  assert.ok(geo.open && geo.open[0].length === 3, 'all 3 cuffs marked open');

  // Reflections generate non-overlapping tiles: every point lies in 1 tile OR in a funnel, never both / >1
  // (the root tile, its three neighbours and their six make ten: more than ten is a third round of reflections.
  // The bound was 12 while the surface opened with its hexagon in the middle, where 16 tiles are within 4.5; since
  // Sat 5 Dec 2026 a surface with funnels opens standing on a closed geodesic, tree.js funnelView, and from there
  // 12 are)
  const tiles = tilesWithin(geo, Math.cosh(4.5));
  assert.ok(tiles.length > 10, 'reflection Schottky group generates many tiles');
  const R = rng(71);
  let inTile = 0, inFunnel = 0;
  for (let q = 0; q < 80; q++) {
    const r = 0.85 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
    let inside = 0, edge = false;
    for (const t of tiles) {
      const H = geo.hex[t.y], loc = apply(inv(t.M), x);
      let mm = -Infinity;
      for (const s of H.sides) mm = Math.max(mm, mdot(loc, s.n));
      if (mm < -1e-7) inside++; else if (mm < 1e-7) edge = true;
    }
    if (!edge) {
      assert.ok(inside <= 1, `point lies in ${inside} tiles (overlap!)`);
      const fa = funnelAt(geo, x);
      if (inside === 1) {
        inTile++;
        assert.equal(fa, null, 'point inside tile is not in funnel');
      } else {
        inFunnel++;
        assert.ok(fa && Number.isFinite(fa.depth) && fa.depth >= 0, 'point outside tiles detected by funnelAt');
      }
    }
  }
  assert.ok(inTile > 5 && inFunnel > 5, `saw both tiles (${inTile}) and funnels (${inFunnel})`);

  // All 3 seams are emitted as mirror segments extended orthogonally through the open cuffs into the funnel region
  const sc = scene(m, 4.2, { cache: false });
  assert.ok(sc.segs.length >= 3, 'emits extended mirror segments');
  assert.ok(sc.funnels.length >= 3, 'emits open funnel cuffs');
  assert.ok(sc.edges.length >= 3, 'emits ribbon edge frames');
  for (const [a, b] of sc.segs) {
    assert.ok(a.every(Number.isFinite) && b.every(Number.isFinite), 'extended mirror endpoints finite');
    assert.ok(dist(a, b) > 10, 'extended mirror segments run far into both funnels');
    // Line through a, b is a valid spacelike normal
    const n = unitLn(mcross(a, b));
    assert.ok(n.every(Number.isFinite) && Math.abs(mdot(a, n)) < 1e-6 && Math.abs(mdot(b, n)) < 1e-6);
  }
  // Check the root tile's 3 seams align exactly with the hexagon's 3 seam normals
  const H0 = geo.hex[0], M0 = geo.M[0];
  for (let s = 0; s < 3; s++) {
    const wWorld = apply(M0, H0.w[s]);
    const match = sc.segs.some(([a, b]) => Math.abs(mdot(a, wWorld)) < 1e-5 * a[2] && Math.abs(mdot(b, wWorld)) < 1e-5 * b[2]);
    assert.ok(match, `root seam ${s} emitted as extended mirror segment`);
  }

  // rims, prints, commas all run with zero NaNs
  const rm = rims(m);
  for (const id of [1, 2, 3]) {
    assert.ok(rm['c' + id] && rm['c' + id].pts.length > 10, `rim c${id}`);
    for (const pt of rm['c' + id].pts) assert.ok(pt.every(Number.isFinite));
  }
  assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0);
  for (const pk of CELL_PRINTS) {
    const pr = printOf(m, {}, pk);
    for (const id of [1, 2, 3]) assert.ok(pr['c' + id] && pr['c' + id].strands);
  }
  assert.ok(Array.isArray(sizesFor(m)));
});

test('general half-funnels with h + k >= 4 (*|*|*|*, *2|*|*, *2|*|*|*) decompose along mirror arcs', () => {
  const cases = [
    ['*|*|*|*', defaultState([], 0, [], 0, { halfFunnels: 4 }), 4, 1],
    ['*2|*|*', defaultState([], 0, [[2]], 0, { halfFunnels: 2 }), 2, 0],
    ['*2|*|*|*', defaultState([], 0, [[2]], 0, { halfFunnels: 3 }), 3, 1],
    ['*2|3|', defaultState([], 0, [[2, 3]], 0, { halfFunnels: 2, halfFunnelLayout: [2, '|', 3, '|'] }), 2, 1],
  ];
  for (const [name, st, wantHF, wantArcs] of cases) {
    assert.equal(checkState(st), null, name);
    const cuts = Object.entries(st.cuts);
    assert.equal(cuts.filter(([id]) => isHalfFunnel(st, id)).length, wantHF, `${name}: half-funnel count`);
    assert.equal(cuts.filter(([id]) => isArc(st, id)).length, wantArcs, `${name}: arc count`);
    const m = modelOf(st);
    const sc = scene(m, 3.8, { cache: false });
    assert.ok(sc.segs.length >= 3 && sc.funnels.length >= wantHF, `${name}: scene`);
    const rm = rims(m);
    assert.ok(Object.keys(rm).length >= wantHF, `${name}: rims`);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
  }
});

test('elementary hyperbolic 2-funnel cylinders: ff, f*, f× deck groups, funnelAt, reroot, scene, rims, prints, commas', () => {
  const cases = [
    { name: 'ff', st: defaultState([], 0, 0, 2), elem: 'ff', lineFlag: null },
    { name: 'f*', st: defaultState([], 0, 1, 1), elem: 'f*', lineFlag: 'mirror' },
    { name: 'f×', st: defaultState([], 0, 0, 1, { cross: 1 }), elem: 'fx', lineFlag: 'cross' },
  ];
  for (const { name, st, elem, lineFlag } of cases) {
    assert.equal(isElementary(st), true);
    assert.equal(st.elementary, elem);
    assert.equal(funnelled(st), true);
    assert.equal(checkState(st), null, name);
    assert.equal(Object.keys(st.cuts).length, 1);
    assert.equal(st.cuts[1].tw, 0);
    setTwist(st, 1, 0.4);
    assert.equal(st.cuts[1].tw, 0, `${name}: waist has no twist`);
    assert.equal(canCut(st, { c: 1 }, { c: 1 }).ok, false);
    assert.ok(join(st, 1).cuts[1].vis > 0);
    assert.equal(tileOf(st), null);

    // Vary waist length L
    const L = 1.9;
    setLength(st, 1, L);
    assert.ok(Math.abs(st.cuts[1].len - L) < 1e-12);
    const geo = geometry(st);

    // Check periodic deck group along x-axis
    const tiles = elementaryTiles(geo, 5.0);
    assert.ok(tiles.length >= 5, `${name}: periodic tiles`);
    for (const t of tiles) {
      if (elem === 'ff') {
        assert.ok(matDiff(t.M, tx(t.k * L)) < 1e-12, 'ff deck is tx(k*L)');
      } else if (elem === 'f*') {
        const want = t.par ? mul(tx(t.k * L), FLIP_Y) : tx(t.k * L);
        assert.ok(matDiff(t.M, want) < 1e-12, 'f* deck is tx(k*L) * FLIP_Y^par');
      } else {
        const par = ((t.k % 2) + 2) % 2;
        const want = par ? mul(tx((t.k * L) / 2), FLIP_Y) : tx((t.k * L) / 2);
        assert.ok(matDiff(t.M, want) < 1e-12, 'f× deck is (tx(L/2) FLIP_Y)^k');
        assert.ok(Math.abs(det(t.M) - (par ? -1 : 1)) < 1e-10 * (1 + t.M[8] * t.M[8]));
      }
    }
    assert.ok(tilesWithin(geo, Math.cosh(4)).length >= 3);
    assert.ok(tilesNear(geo, 4).length >= 3);

    // Exact signed distance asinh(|y|) from waist via funnelAt
    for (const yDist of [-1.4, -0.5, 0, 0.35, 1.8]) {
      const pt = [0, Math.sinh(yDist), Math.cosh(yDist)];
      const fa = funnelAt(geo, pt);
      assert.ok(fa, `${name} y=${yDist}: funnelAt`);
      assert.ok(Math.abs(fa.depth - Math.abs(yDist)) < 1e-12, `${name}: exact depth ${fa.depth} vs ${Math.abs(yDist)}`);
      assert.ok(Math.abs(mdot(fa.foot, [0, 1, 0])) < 1e-12, `${name}: foot lies on waist`);
    }
    assert.equal(tileHere(geo), null);

    // Pan far along waist in steps (staying 0.4 off waist) and verify reroot keeps view compact and preserves distance
    st.view = ty(0.4);
    for (let step = 0; step < 20; step++) {
      st.view = mul(st.view, tx(-0.865));
      reroot(st);
      assert.ok(st.view.every(Number.isFinite));
      assert.ok(st.view[8] < Math.cosh(L + 1.5), `${name}: reroot kept view compact (z=${st.view[8]})`);
    }
    const faAfter = funnelAt(geometry(st), ORIGIN);
    assert.ok(Math.abs(faAfter.depth - 0.4) < 1e-10, `${name}: reroot preserved distance from waist (${faAfter.depth})`);

    // scene, rims, prints, commas
    const m = modelOf(st);
    const sc = scene(m, 4.5);
    assert.equal(sc.lines.length, 1, `${name}: waist geodesic emitted`);
    if (lineFlag) assert.equal(sc.lines[0][lineFlag], true, `${name}: line flagged ${lineFlag}`);
    assert.equal(sc.funnels.length, 2, `${name}: both funnel sides emitted`);
    assert.ok(sc.edges.length >= 4 && sc.rows.length >= 4 && sc.rungs.length >= 3, `${name}: periodic edges, rows, rungs`);
    for (const e of sc.edges) assert.ok(e.F.every(Number.isFinite) && e.p.every(Number.isFinite));
    for (const rg of sc.rungs) assert.ok(rg.a.every(Number.isFinite) && rg.b.every(Number.isFinite));

    const rm = rims(m);
    assert.ok(rm.c1 && rm.c1.pts.length > 10);
    if (elem === 'ff') assert.ok(rm['c1-'] && rm['c1+']);
    for (const r of Object.values(rm)) for (const pt of r.pts) assert.ok(pt.every(Number.isFinite));
    assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0);
    for (const pk of CELL_PRINTS) {
      const pr = printOf(m, {}, pk);
      assert.ok(pr.c1 && pr.c1.strands);
    }
    const sz = sizesFor(m), pl = polysFor(m, sz), fr = framesOf(m, [0]);
    assert.ok(sz.length >= 1 && pl.length >= 1 && fr.length >= 1);
    assert.ok(Array.isArray(retie(m, m, [0])));
  }
});

test('a bar beside anything but its own mirror is refused in words, and what has a mirror alone opens', () => {
  // (3*|* threw as it was built, and was answered "Cannot read properties of undefined"; o*|*|* was drawn as *|*|*, with no handle)
  for (const s of ['3*|*', '2*|*2', '22*|*', '3*|*|*', 'i*|*|*', '3**|*', 'f*|*', 'o*|*|*', 'x*|*|*', '**|*', '*2|*|**']) {
    const r = parseSignature(s);
    assert.match(r.error || `read as ${JSON.stringify(r)}`, /stands alone on this page/, s);
  }
  for (const s of ['*|*|*', '*3|*', '*2|*2|*2', '*|*2|*3', '*|*|*|*']) assert.equal(makeModel(s).st.mirrorDouble, 'half-funnel', s);
  assert.match(parseSignature('*|*').error, /too few/);
});
