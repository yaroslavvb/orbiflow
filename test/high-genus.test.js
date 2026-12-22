// high-genus.test.js — balanced binary pants tree for M >= 6 (ooooooo genus-7, oooooo, 12-cone sphere),
// high orders p >= 10 (2,3,13; 2,3,30; 2,3,99), ring vertex bounds in pattern.js, and ring+badge marks in marks.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { I3, TAU, mul, dist, turnAbout, matDiff } from '../src/hyp.js';
import { defaultState, geometry, checkState, areaOf, conePoint, reroot, incidence } from '../src/tree.js';
import { tilesNear } from '../src/tile-walk.js';
import { tileOf, surfaceArea } from '../src/pane.js';
import { scene, rims } from '../src/pattern.js';
import { printOf, CELL_PRINTS, rippleStep } from '../src/prints.js';
import { commaPolys, kaleidoPolys } from '../src/commas.js';
import {
  marked, isRingOrder, MARK_RING_MIN, MARK_BADGE_R, markShape, markPath, markBadge, cornerRadius,
} from '../src/marks.js';
import { GH } from '../src/vendor/psu.js';

const modelOf = (st) => ({ kind: 'H', st, geo: geometry(st) });

function treeDepth(st) {
  const { sides } = incidence(st);
  const depth = new Array(st.pants.length).fill(-1);
  depth[st.root] = 0;
  const q = [st.root];
  while (q.length) {
    const y = q.shift();
    for (const e of st.pants[y]) {
      if (e.c === undefined || e.twin || st.cuts[e.c].o !== undefined || st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined) continue;
      for (const s of sides[e.c]) if (depth[s.y] < 0) { depth[s.y] = depth[y] + 1; q.push(s.y); }
    }
  }
  return Math.max(...depth);
}

test('balanced binary pants tree for M >= 6 (ooooooo genus-7 = 14 features, oooooo, 12-cone sphere) while keeping M <= 5 caterpillar', () => {
  // M <= 5 stays exact caterpillar rooted at 0
  for (const [orders, H] of [[[], 2], [[], 3], [[], 4], [[3, 3], 1], [[2, 2, 2, 2], 1]]) {
    const st = defaultState(orders, H);
    assert.equal(checkState(st), null);
    assert.equal(st.root, 0, `H=${H} orders=${orders}: stays caterpillar rooted at 0`);
  }

  // ooooooo (Macbeath genus-7 host: 14 features, 12 pants, 18 cuts = 36D)
  const st7 = defaultState([], 7);
  assert.equal(checkState(st7), null, 'ooooooo checkState');
  assert.equal(st7.H, 7);
  assert.equal(st7.pants.length, 12, '2g - 2 = 12 pants');
  assert.equal(Object.keys(st7.cuts).length, 18, '3g - 3 = 18 cuts (36D)');
  assert.ok(Math.abs(areaOf([], 7) - 24 * Math.PI) < 1e-12, 'genus-7 area = 24π');
  const d7 = treeDepth(st7);
  assert.ok(d7 <= 3, `balanced depth ${d7} <= 3 (vs 6+ for caterpillar)`);

  const geo7 = geometry(st7);
  for (let y = 0; y < geo7.M.length; y++) {
    assert.ok(geo7.M[y] && geo7.M[y].every(Number.isFinite), `ooooooo M[${y}] finite`);
    assert.ok(geo7.M[y][8] < 1e6, `ooooooo M[${y}] well-conditioned (z=${geo7.M[y][8]})`);
  }
  const t0 = performance.now();
  const tiles7 = tilesNear(geo7, 3.6);
  const sc7 = scene(modelOf(st7), 3.6, { cache: false });
  const dt = performance.now() - t0;
  assert.ok(tiles7.length > 20, `ooooooo tilesNear: ${tiles7.length}`);
  assert.ok(sc7.rows.length > 10 && sc7.lines.length > 4, 'ooooooo scene populated');
  assert.ok(dt < 1000, `ooooooo tilesNear + scene fast (${dt.toFixed(1)} ms)`);
  assert.ok(Number.isFinite(rippleStep(modelOf(st7))));

  // oooooo (genus 6, M = 6)
  const st6 = defaultState([], 6);
  assert.equal(checkState(st6), null);
  assert.equal(st6.pants.length, 10);
  assert.ok(treeDepth(st6) <= 2, 'oooooo balanced depth <= 2');

  // 12-cone sphere (222222222222) uses balanced tangential triangulation with exact holonomy closure
  const st12 = defaultState(Array(12).fill(2));
  assert.equal(checkState(st12), null);
  assert.equal(st12.pants.length, 10);
  assert.ok(treeDepth(st12) <= 3, `12-cone balanced depth ${treeDepth(st12)} <= 3`);
  const geo12 = geometry(st12);
  let P = I3;
  for (let f = 0; f < 12; f++) P = mul(P, turnAbout(conePoint(geo12, f), TAU / 2));
  assert.ok(matDiff(P, I3) < 1e-6, '12-cone tangential polygon turns multiply to I3');
  assert.ok(tilesNear(geo12, 3.4).length > 10);
});

test('high orders p >= 10 (2,3,13; 2,3,30; 2,3,99): exact areas, Dirichlet tiles, and bounded symmetric rings', () => {
  const cases = [
    { name: '2,3,13', orders: [2, 3, 13], wantArea: (7 * Math.PI) / 39, checkTile: true },
    { name: '2,3,30', orders: [2, 3, 30], wantArea: (4 * Math.PI) / 15, checkTile: true },
    { name: '2,3,99', orders: [2, 3, 99], wantArea: (31 * Math.PI) / 99, checkTile: false },
  ];
  for (const c of cases) {
    const st = defaultState(c.orders);
    reroot(st);
    assert.equal(checkState(st), null, c.name);
    assert.ok(Math.abs(areaOf(c.orders) - c.wantArea) < 1e-12, `${c.name}: exact areaOf`);
    assert.ok(Math.abs(surfaceArea(st) - c.wantArea) < 1e-12, `${c.name}: surfaceArea`);

    if (c.checkTile) {
      const T = tileOf(st);
      assert.ok(T, `${c.name}: tileOf`);
      assert.ok(Math.abs(Math.abs(GH.area(T.D.verts)) - c.wantArea) < 1e-4, `${c.name}: Gauss-Bonnet area`);
    }

    const m = modelOf(st);
    const sc = scene(m, 3.8, { cache: false });
    assert.ok(sc.cones.length > 10, `${c.name}: cones`);

    // rims() bound vertex count safely (<= 120) while preserving exact p-fold symmetry
    const pBig = c.orders[2];
    const rm = rims(m);
    const ring = rm.f2;
    assert.ok(ring && ring.pts.length > 0, `${c.name}: rim for order ${pBig}`);
    assert.ok(ring.pts.length <= 120, `${c.name}: rim vertex count bounded (${ring.pts.length} <= 120)`);
    assert.equal(ring.pts.length % pBig, 0, `${c.name}: exact ${pBig}-fold symmetry (${ring.pts.length} % ${pBig} === 0)`);
    const P = conePoint(m.geo, 2);
    const step = ring.pts.length / pBig;
    const h = m.geo.home[2], M2 = m.geo.M[h.y];
    const d0 = dist(P, [
      M2[0] * ring.pts[0][0] + M2[1] * ring.pts[0][1] + M2[2] * ring.pts[0][2],
      M2[3] * ring.pts[0][0] + M2[4] * ring.pts[0][1] + M2[5] * ring.pts[0][2],
      M2[6] * ring.pts[0][0] + M2[7] * ring.pts[0][1] + M2[8] * ring.pts[0][2],
    ]);
    for (let k = 1; k < pBig; k++) {
      const q = ring.pts[k * step];
      const dk = dist(P, [
        M2[0] * q[0] + M2[1] * q[1] + M2[2] * q[2],
        M2[3] * q[0] + M2[4] * q[1] + M2[5] * q[2],
        M2[6] * q[0] + M2[7] * q[1] + M2[8] * q[2],
      ]);
      assert.ok(Math.abs(dk - d0) < 1e-7, `${c.name}: ${pBig}-fold radial symmetry at sector ${k}`);
    }

    // Commas & prints run cleanly for large p
    const cp = commaPolys(pBig, 0.4, 'H');
    assert.equal(cp.length, pBig);
    const kp = kaleidoPolys(pBig, 0.4);
    assert.equal(kp.length, 2 * pBig);
    for (const pk of CELL_PRINTS) assert.ok(printOf(m, {}, pk).f2.strands);
  }
});

test('marks.js: orders 2..9 and ∞ unchanged; orders >= 10 draw clean ring + crisp integer badge when r >= 1.5', () => {
  assert.equal(MARK_RING_MIN, 10);
  assert.equal(MARK_BADGE_R, 1.5);
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    assert.equal(marked(n), true);
    assert.equal(isRingOrder(n), false);
  }
  assert.equal(marked(Infinity), false);
  assert.equal(isRingOrder(Infinity), false);
  for (const n of [10, 13, 30, 99]) {
    assert.equal(marked(n), true);
    assert.equal(isRingOrder(n), true);
  }

  // markShape for orders >= 10 emits 2 opposite-winding subpaths (clean ring), with or without path.arc
  const arcPen = () => {
    const ops = [];
    return {
      ops,
      moveTo: (x, y) => ops.push(['M', x, y]),
      lineTo: (x, y) => ops.push(['L', x, y]),
      arc: (x, y, r, a0, a1, ccw) => ops.push(['A', x, y, r, a0, a1, !!ccw]),
      closePath: () => ops.push(['Z']),
    };
  };
  const linePen = () => {
    const ops = [];
    return {
      ops,
      moveTo: (x, y) => ops.push(['M', x, y]),
      lineTo: (x, y) => ops.push(['L', x, y]),
      closePath: () => ops.push(['Z']),
    };
  };
  for (const n of [13, 30, 99]) {
    const ap = arcPen();
    markShape(ap, n, 50, 60, 4, 0.2);
    const arcs = ap.ops.filter((o) => o[0] === 'A');
    assert.equal(arcs.length, 2, `order ${n}: outer + inner circle`);
    assert.equal(arcs[0][6], false, 'outer CW');
    assert.equal(arcs[1][6], true, 'inner CCW (hollow ring under nonzero fill)');
    assert.ok(arcs[0][3] > arcs[1][3] && Math.abs(arcs[0][3] - cornerRadius(n, 4)) < 1e-12);

    const lp = linePen();
    markShape(lp, n, 50, 60, 4, 0.2);
    assert.equal(lp.ops.filter((o) => o[0] === 'Z').length, 2, `order ${n}: fallback polygon ring has 2 closed loops`);

    // SVG markPath has 2 closed arcs with opposite sweep
    const svg = markPath(n, 6);
    assert.equal((svg.match(/Z/g) || []).length, 2, `order ${n}: SVG ring path has 2 closed contours`);
    assert.ok(svg.includes(' 0 1 0 ') && svg.includes(' 0 1 1 '), `order ${n}: opposite SVG arc sweeps`);
  }

  // markBadge draws ring + integer text when r >= 3.5 and returns false when small or n < 10
  const mockCtx = () => {
    const calls = [];
    return {
      calls,
      save: () => calls.push(['save']),
      restore: () => calls.push(['restore']),
      beginPath: () => calls.push(['beginPath']),
      arc: (...a) => calls.push(['arc', ...a]),
      fill: () => calls.push(['fill']),
      stroke: () => calls.push(['stroke']),
      fillText: (text, x, y) => calls.push(['fillText', text, x, y]),
    };
  };
  assert.equal(markBadge(mockCtx(), 7, 10, 20, 5, '#000'), false, 'order < 10 does not use badge');
  assert.equal(markBadge(mockCtx(), 13, 10, 20, 1.0, '#000'), false, 'small radius < 1.5 falls back to clean ring');
  for (const n of [13, 30, 99]) {
    const ctx = mockCtx();
    assert.equal(markBadge(ctx, n, 100, 80, 4.5, '#111', '#fff'), true);
    const ft = ctx.calls.find((c) => c[0] === 'fillText');
    assert.ok(ft && ft[1] === String(n), `order ${n}: renders crisp integer badge "${n}"`);
    assert.ok(ctx.calls.some((c) => c[0] === 'stroke'), `order ${n}: strokes ring border`);
  }
});
