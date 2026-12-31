import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  domainShapeKey,
  buildFluidDomain,
  foldPoint,
  foldSpherePoint,
  nearbySplatCopiesS,
  picToDomMatrix,
  picToDomBefore,
  tangentBasis,
  pushforwardVel,
  nearbySplatCopies,
  brushTargetPx,
  viewSplatRadius,
  strokeSplats,
  starterSplats,
} from '../src/fluid-domain.js';
import { FAMOUS } from '../src/famous-data.js';
import { euclidChartGeom, projectEuclid, ringCopies, ringPeriodOf } from '../src/euclid-chart.js';
import { baseFluidDomain, picToPieceRaw, tcSigOf } from '../src/fluid-domain.js';
import { clipKleinDomain, isCompactExactArea } from '../src/fluid-domain-poly.js';
import { mayCut } from '../src/fluid-domain-hyp.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { createRingWrapMeter } from '../src/ring-wrap-meter.js';
import { ringWrapConflict } from '../src/ring-wrap.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { chartGeom, defaultUhpAngle, scaleAt, unproject } from '../src/chart.js';
import {
  I3,
  ORIGIN,
  mdot,
  mul,
  apply,
  inv,
  det,
  rot,
  tx,
  reflect,
  toDisc,
  fromDisc,
  dist,
  unitPt,
} from '../src/hyp.js';
import {
  makeModel,
  parseSignature,
  cutsOf,
  piecesOf,
  doCut,
  doJoin,
  setLen,
  setTw,
  pan,
  settle,
  recentre,
  fence,
  featuresOf,
  refresh,
} from '../src/model.js';
import { cusped, geometry } from '../src/tree.js';
import { tilesWithin } from '../src/tile-walk.js';
import { scene } from '../src/pattern.js';
import { discCell } from '../src/domain-cell.js';
import { sceneByFeature } from '../src/scene-by-feature.js';
import { fluidSubstepsForQueue, buildSubstepSplatQueue } from '../src/fluid-domain-splats.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { rng } from './support.js';

const PRESETS_20 = [
  '3333', '2222', '2223', '2345', '22222',
  '33333', '222222', '234567', '23∞', '∞∞∞∞',
  'o33', 'oo', 'o2222', '333*', 'o*',
  '33*23', '22*∞', '22f', 'of', '222f',
];
const EXTRA_SIGS = ['237', 'o∞', 'o*∞', 'fff'];
const ALL_SIGS = [...PRESETS_20, ...EXTRA_SIGS];

const IDEAL_SIGS = new Set(['23∞', '∞∞∞∞', '22*∞', '22f', 'of', '222f', 'o∞', 'o*∞', 'fff']);

function assertO21(M, msg = 'matrix in O(2,1)') {
  const J = [1, 0, 0, 0, 1, 0, 0, 0, -1];
  const MtJM = mul(inv(M), M);
  for (let i = 0; i < 9; i++) {
    assert.ok(Math.abs(MtJM[i] - I3[i]) < 1e-6 * (1 + Math.abs(M[8])), `${msg}: inv(M)*M[${i}]`);
  }
  assert.ok(Math.abs(Math.abs(det(M)) - 1) < 1e-6 * (1 + Math.abs(M[8])), `${msg}: |det|=${det(M)}, J=${J[8]}`);
}

function assertInsideDomain(domain, q, tol = 1e-7, msg = 'inside Dirichlet domain') {
  for (let i = 0; i < domain.walls.length; i++) {
    const w = domain.walls[i].w;
    const zn = q[2] * w[2] - q[0] * w[0] - q[1] * w[1];
    assert.ok(zn >= q[2] - tol * (1 + q[2]), `${msg}: wall ${i} zn=${zn} < q2=${q[2]}`);
  }
}

test('constants match contract', () => {
  assert.equal(MAX_FLUID_WALLS, 96);
  assert.equal(MAX_SPLAT_COPIES, 12);
});

test('domainShapeKey is invariant to pan/settle/recentre and invalidates on shape/cut changes', () => {
  for (const sig of ['3333', 'oo', '33*23', '22f', '2222']) {
    const m = makeModel(parseSignature(sig));
    const k0 = domainShapeKey(m);
    pan(m, [0, 0], [0.35, -0.22]);
    assert.equal(domainShapeKey(m), k0, `${sig}: pan preserves key`);
    settle(m);
    assert.equal(domainShapeKey(m), k0, `${sig}: settle preserves key`);
    recentre(m);
    assert.equal(domainShapeKey(m), k0, `${sig}: recentre preserves key`);
  }

  // Hyperbolic cut/join/len/tw invalidate key
  const mH = makeModel(parseSignature('3333'));
  const kH0 = domainShapeKey(mH);
  const p = piecesOf(mH)[0];
  const { id } = doCut(mH, p.ends[0], p.ends[1]);
  const kH1 = domainShapeKey(mH);
  assert.notEqual(kH1, kH0, '3333: doCut changes key');
  setLen(mH, id, 3.1);
  const kH2 = domainShapeKey(mH);
  assert.notEqual(kH2, kH1, '3333: setLen changes key');
  setTw(mH, id, 0.25);
  const kH3 = domainShapeKey(mH);
  assert.notEqual(kH3, kH2, '3333: setTw changes key');
  doJoin(mH, id);
  const kH4 = domainShapeKey(mH);
  assert.notEqual(kH4, kH3, '3333: doJoin changes key');

  // Flat 2222 len/tw/pair invalidate key
  const mE = makeModel(parseSignature('2222'));
  const kE0 = domainShapeKey(mE);
  setLen(mE, 1, 2.7);
  const kE1 = domainShapeKey(mE);
  assert.notEqual(kE1, kE0, '2222: setLen changes key');
  setTw(mE, 1, 0.3);
  const kE2 = domainShapeKey(mE);
  assert.notEqual(kE2, kE1, '2222: setTw changes key');
  doCut(mE, { f: 0 }, { f: 2 });
  assert.notEqual(domainShapeKey(mE), kE2, '2222: doCut changes pair & key');
});

test('buildFluidDomain succeeds across all 20 presets + 237, o∞, o*∞, fff', () => {
  for (const sig of ALL_SIGS) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    assert.equal(dom.key, domainShapeKey(m), `${sig}: key matches`);

    if (sig === '2222') {
      assert.equal(dom.kind, 'E');
      assert.equal(dom.area, 2);
      assert.equal(dom.splatRadius, 0.14);
      const [a, b, c, d] = dom.inv;
      // inv * [e1 e2] = I2
      assert.ok(Math.abs(a * dom.e1[0] + b * dom.e1[1] - 1) < 1e-12);
      assert.ok(Math.abs(a * dom.e2[0] + b * dom.e2[1]) < 1e-12);
      assert.ok(Math.abs(c * dom.e1[0] + d * dom.e1[1]) < 1e-12);
      assert.ok(Math.abs(c * dom.e2[0] + d * dom.e2[1] - 1) < 1e-12);
      // Ginv = J^-1 J^-T symmetric positive definite
      assert.ok(dom.Ginv[0] > 0 && dom.Ginv[2] > 0);
      assert.ok(dom.Ginv[0] * dom.Ginv[2] - dom.Ginv[1] * dom.Ginv[1] > 0);
      continue;
    }

    assert.equal(dom.kind, 'H', `${sig}: kind H`);
    assert.ok(dom.walls.length >= 2 && dom.walls.length <= MAX_FLUID_WALLS, `${sig}: walls=${dom.walls.length}`);
    assert.ok(Math.abs(mdot(dom.p0, dom.p0) + 1) < 1e-12, `${sig}: p0 on hyperboloid`);
    assert.ok(dist(apply(dom.C0, dom.p0), ORIGIN) < 1e-12, `${sig}: C0 maps p0 to ORIGIN`);
    assert.ok(dist(apply(dom.C0inv, ORIGIN), dom.p0) < 1e-12, `${sig}: C0inv maps ORIGIN to p0`);

    for (let i = 0; i < dom.walls.length; i++) {
      const wall = dom.walls[i];
      assert.ok(wall.w[2] > 1 + 1e-6, `${sig}: wall ${i} non-identity`);
      assert.equal(det(wall.g) < 0, wall.flip, `${sig}: wall ${i} flip matches det`);
      assert.ok(dist(apply(wall.gInv, apply(wall.g, ORIGIN)), ORIGIN) < 1e-9 + 1e-11 * wall.w[2] * wall.w[2], `${sig}: wall ${i} gInv`);
      if (i > 0) {
        // (two that stand equally far are in an order of their own: fluid-domain-poly.js, nearestFirst)
        assert.ok(wall.w[2] >= dom.walls[i - 1].w[2] * (1 - 1e-7), `${sig}: walls sorted by w[2]`);
      }
    }

    // ORIGIN is strictly inside the Dirichlet domain
    const originFold = foldPoint(dom, ORIGIN);
    assert.equal(originFold.steps, 0, `${sig}: ORIGIN folds in 0 steps`);
    assertInsideDomain(dom, ORIGIN, 1e-12, `${sig}: ORIGIN strictly inside`);

    assert.equal(dom.hasIdeal, IDEAL_SIGS.has(sig), `${sig}: hasIdeal=${dom.hasIdeal}`);
    assert.ok(dom.rBox > 0 && dom.rBox <= 0.97, `${sig}: rBox=${dom.rBox}`);
    assert.ok(Array.isArray(dom.domCenter) && dom.domCenter.length === 2, `${sig}: domCenter`);
    assert.ok(Array.isArray(dom.domHalf) && dom.domHalf.length === 2, `${sig}: domHalf`);
    const [cx, cy] = dom.domCenter;
    const [hx, hy] = dom.domHalf;
    assert.ok(hx >= 0.08 - 1e-9 && hy >= 0.08 - 1e-9, `${sig}: domHalf positive`);
    assert.ok(Math.max(hx / hy, hy / hx) <= 2.5 + 1e-9, `${sig}: domHalf aspect <= 2.5`);
    assert.ok(cx - hx >= -0.981 && cx + hx <= 0.981 && cy - hy >= -0.981 && cy + hy <= 0.981, `${sig}: box inside disc`);
    assert.ok(dom.splatRadius >= 0.075 - 1e-12 && dom.splatRadius <= 0.22 + 1e-12, `${sig}: splatRadius=${dom.splatRadius}`);
  }
});

test('extreme sliders on oo and 2222 produce valid domains and bounded folding', () => {
  // oo extreme short and long cuts + twists
  for (const [len, tw] of [[0.1, -0.5], [0.5, 0.5], [12.5, 0.49], [13.0, -0.49]]) {
    const m = makeModel(parseSignature('oo'));
    for (const c of cutsOf(m)) {
      setLen(m, c.id, len);
      setTw(m, c.id, tw);
    }
    const dom = buildFluidDomain(m);
    assert.equal(dom.kind, 'H');
    assert.ok(dom.walls.length >= 4 && dom.walls.length <= MAX_FLUID_WALLS, `oo(${len},${tw}): walls=${dom.walls.length}`);
    assert.equal(foldPoint(dom, ORIGIN).steps, 0, `oo(${len},${tw}): ORIGIN inside`);
    const sample = fromDisc(0.4, -0.3);
    const f = foldPoint(dom, sample);
    assertInsideDomain(dom, f.q, 1e-7, `oo(${len},${tw}): folded sample inside`);
  }

  // 2222 extreme aspect ratios and twists
  for (const [len, tw] of [[0.15, -0.5], [0.8, 0.5], [5.0, -0.5], [12.0, 0.48]]) {
    const m = makeModel(parseSignature('2222'));
    setLen(m, 1, len);
    setTw(m, 1, tw);
    const dom = buildFluidDomain(m);
    assert.equal(dom.kind, 'E');
    assert.ok(dom.Ginv[0] * dom.Ginv[2] - dom.Ginv[1] * dom.Ginv[1] > 0, `2222(${len},${tw}): Ginv SPD`);
    const [a, b, c, d] = dom.inv;
    assert.ok(Math.abs(a * dom.e1[0] + b * dom.e1[1] - 1) < 1e-11);
    assert.ok(Math.abs(c * dom.e2[0] + d * dom.e2[1] - 1) < 1e-11);
  }
});

test('foldPoint invariance: g(q) and q fold to the same fundamental point, and M tracks exact motion', () => {
  const R = rng(42);
  for (const sig of ['3333', '2345', '237', 'oo', '333*', '33*23', '23∞', '22*∞', '22f']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    for (let trial = 0; trial < 12; trial++) {
      // Sample a point near ORIGIN, then displace it by random domain walls
      const ang = R() * 2 * Math.PI;
      const rP = 0.05 + 0.35 * R();
      const q0 = fromDisc(rP * Math.cos(ang), rP * Math.sin(ang));
      const f0 = foldPoint(dom, q0);
      assertInsideDomain(dom, f0.q, 1e-8, `${sig} trial ${trial}: f0 inside`);

      // Apply 1..3 random near walls to f0.q
      let qMoved = f0.q.slice();
      const nearWalls = dom.walls.filter((w) => w.w[2] < 50);
      const pool = nearWalls.length ? nearWalls : dom.walls;
      const nW = Math.min(pool.length, 10);
      const hops = 1 + Math.floor(R() * 3);
      for (let h = 0; h < hops; h++) {
        const w = pool[Math.floor(R() * nW)];
        qMoved = apply(w.g, qMoved);
        qMoved[2] = Math.hypot(1, qMoved[0], qMoved[1]);
      }

      const f1 = foldPoint(dom, qMoved);
      assertInsideDomain(dom, f1.q, 1e-7, `${sig} trial ${trial}: f1 inside`);
      assert.ok(dist(apply(f1.M, qMoved), f1.q) < 1e-8 + 1e-9 * qMoved[2], `${sig} trial ${trial}: f1.M * qMoved == f1.q`);
      assertO21(f1.M, `${sig} trial ${trial}: f1.M`);
      assert.equal(det(f1.M) < 0, f1.flip, `${sig} trial ${trial}: flip matches det`);

      // Folded point must match f0.q (for points strictly inside, unique representative)
      const foldTol = 1e-6 + 5e-6 * Math.max(0, qMoved[2] - 10);
      if (f0.steps === 0 || dist(f1.q, f0.q) < foldTol) {
        assert.ok(dist(f1.q, f0.q) < foldTol, `${sig} trial ${trial}: fold invariance dist=${dist(f1.q, f0.q)}`);
      }
      // Folding an already folded point takes 0 steps
      const f2 = foldPoint(dom, f1.q);
      assert.equal(f2.steps, 0, `${sig} trial ${trial}: idempotent fold`);
    }
  }
});

test('picToDomMatrix stays bounded after 15-unit panning + settle() and commutes with settle()', () => {
  for (const sig of ['3333', 'oo', '333*', '237', '23∞', '22f']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const probePic = fromDisc(0.25, -0.18);

    // Record initial domain position of a point near picture origin
    const T0 = picToDomMatrix(m, dom);
    assert.equal(T0.kind, 'H');
    assertO21(T0.M, `${sig}: T0`);
    const q0 = foldPoint(dom, apply(T0.M, probePic)).q;

    // Pan 15 units in 30 steps of 0.5 units with settle() (as during interactive gestures)
    const stepD = Math.tanh(0.25); // 2 * atanh(stepD) = 0.5 units per pan
    for (let k = 0; k < 30; k++) {
      pan(m, [0, 0], [stepD * Math.cos(0.3), stepD * Math.sin(0.3)]);
      fence(m);
      settle(m);
    }

    const maxBound = dom.hasIdeal ? Math.cosh(7.0) : Math.cosh(Math.atanh(dom.rBox) + 1.5);
    const T1 = picToDomMatrix(m, dom);
    assertO21(T1.M, `${sig}: T1 after 15-unit pan + settle`);
    assert.ok(T1.M[8] <= maxBound, `${sig}: T1[8]=${T1.M[8].toFixed(2)} <= ${maxBound.toFixed(2)} after 15-unit pan`);

    // Also pan 3.5 units WITHOUT settle() and verify picToDomMatrix folds T back down and matches post-settle
    for (let k = 0; k < 7; k++) {
      pan(m, [0, 0], [stepD * Math.cos(-0.7), stepD * Math.sin(-0.7)]);
      fence(m);
    }
    const TBefore = picToDomMatrix(m, dom);
    assertO21(TBefore.M, `${sig}: TBefore settle`);
    assert.ok(TBefore.M[8] <= maxBound, `${sig}: TBefore[8]=${TBefore.M[8].toFixed(2)} <= ${maxBound.toFixed(2)} before settle`);
    const q1 = foldPoint(dom, apply(TBefore.M, probePic)).q;

    settle(m);
    const T2 = picToDomMatrix(m, dom);
    assertO21(T2.M, `${sig}: T2 after settle`);
    assert.ok(T2.M[8] <= maxBound, `${sig}: T2[8]=${T2.M[8].toFixed(2)} <= ${maxBound.toFixed(2)} after settle`);

    // A picture point maps to the same folded domain point before and after settle()
    const q2 = foldPoint(dom, apply(T2.M, probePic)).q;
    assert.ok(dist(q1, q2) < 1e-6, `${sig}: settle preserves picToDom mapping (dist=${dist(q1, q2)})`);
    assert.ok(Number.isFinite(q0[0] + q1[0] + q2[0]));
  }

  // Flat 2222 pan
  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  pan(mE, [0, 0], [12, -9]);
  const TE = picToDomMatrix(mE, domE);
  assert.equal(TE.kind, 'E');
  const mappedOrigin = apply(TE.Vi, [0, 0, 1]);
  assert.ok(Math.hypot(mappedOrigin[0] - (-11.5), mappedOrigin[1] - 9.5) < 1e-9);
});

test('tangentBasis is orthonormal and pushforwardVel matches finite differences for rotations, boosts, and reflections', () => {
  const pts = [[0, 0], [0.35, -0.2], [-0.6, 0.45], [0.72, 0.31]];
  for (const z of pts) {
    const q = fromDisc(z[0], z[1]);
    const { e1, e2 } = tangentBasis(z);
    assert.ok(Math.abs(mdot(e1, e1) - 1) < 1e-12, 'e1 unit');
    assert.ok(Math.abs(mdot(e2, e2) - 1) < 1e-12, 'e2 unit');
    assert.ok(Math.abs(mdot(e1, e2)) < 1e-12, 'e1 perp e2');
    assert.ok(Math.abs(mdot(q, e1)) < 1e-12, 'e1 tangent to hyperboloid');
    assert.ok(Math.abs(mdot(q, e2)) < 1e-12, 'e2 tangent to hyperboloid');
  }

  const motions = [
    rot(0.73),
    mul(rot(0.5), tx(1.2)),
    mul(tx(0.9), reflect([Math.cos(0.4), Math.sin(0.4), 0])),
    reflect([0.6, -0.8, 0]),
  ];

  const z0 = [0.31, -0.24];
  const v0 = [1.8, -0.7];
  const eps = 1e-7;

  for (const M of motions) {
    const res = pushforwardVel(M, z0, v0);
    // Speed is preserved under every isometry & reflection
    const spd0 = Math.hypot(v0[0], v0[1]);
    const spd1 = Math.hypot(res.vTo[0], res.vTo[1]);
    assert.ok(Math.abs(spd1 - spd0) < 1e-11, `speed preserved: ${spd0} -> ${spd1}`);

    // Finite-difference check in disc coordinates (conformal scaling factor 2/(1-r^2))
    const c0 = (1 - (z0[0] * z0[0] + z0[1] * z0[1])) / 2;
    const zP = [z0[0] + eps * c0 * v0[0], z0[1] + eps * c0 * v0[1]];
    const zM = [z0[0] - eps * c0 * v0[0], z0[1] - eps * c0 * v0[1]];
    const wP = toDisc(apply(M, fromDisc(zP[0], zP[1])));
    const wM = toDisc(apply(M, fromDisc(zM[0], zM[1])));
    const c1 = 2 / (1 - (res.zTo[0] * res.zTo[0] + res.zTo[1] * res.zTo[1]));
    const fd = [c1 * (wP[0] - wM[0]) / (2 * eps), c1 * (wP[1] - wM[1]) / (2 * eps)];
    assert.ok(Math.hypot(res.vTo[0] - fd[0], res.vTo[1] - fd[1]) < 1e-6, `FD match: ${res.vTo} vs ${fd}`);

    // Orientation determinant check using two basis vectors
    const ex = pushforwardVel(M, z0, [1, 0]).vTo;
    const ey = pushforwardVel(M, z0, [0, 1]).vTo;
    const d2 = ex[0] * ey[1] - ex[1] * ey[0];
    assert.ok(Math.abs(d2 - (det(M) < 0 ? -1 : 1)) < 1e-11, `orientation det=${d2}`);
  }
});

test('nearbySplatCopies produces symmetric multi-copy packets near cone points and mirrors', () => {
  // Cone point of order 3 on 3333
  const m3 = makeModel(parseSignature('3333'));
  const dom3 = buildFluidDomain(m3);
  const sc3 = scene(m3, 3.0);
  const cone3 = sc3.cones.find((c) => c.p[2] < Math.cosh(2.5));
  assert.ok(cone3, '3333 has nearby cone point');
  const T3 = picToDomMatrix(m3, dom3);
  // Nudge slightly off the cone point inside the domain
  const qCone = foldPoint(dom3, apply(T3.M, cone3.p)).q;
  const zCone = toDisc(qCone);
  const qNearCone = foldPoint(dom3, fromDisc(zCone[0] * 0.99, zCone[1] * 0.99)).q;
  const copies3 = nearbySplatCopies(dom3, qNearCone, [2.0, 1.0], dom3.splatRadius);
  assert.ok(copies3.length >= 3 && copies3.length <= MAX_SPLAT_COPIES, `3333 near cone: ${copies3.length} copies`);
  assert.ok(dist(copies3[0].q, qNearCone) < 1e-10 || copies3.some((c) => dist(c.q, qNearCone) < 1e-10), 'includes identity');
  // Every copy preserves velocity magnitude
  for (const cp of copies3) {
    assert.ok(Math.abs(Math.hypot(cp.v[0], cp.v[1]) - Math.hypot(2.0, 1.0)) < 1e-9);
  }

  // Mirror on 333* (must include reflected copy canceling normal velocity component)
  const mMir = makeModel(parseSignature('333*'));
  const domMir = buildFluidDomain(mMir);
  const mirWall = domMir.walls.find((w) => w.flip);
  assert.ok(mirWall, '333* has a mirror wall');
  // Midpoint on mirror wall: unitPt(ORIGIN + mirWall.w) is on the mirror line!
  const qOnMirror = unitPt([ORIGIN[0] + mirWall.w[0], ORIGIN[1] + mirWall.w[1], ORIGIN[2] + mirWall.w[2]]);
  const zMir = toDisc(qOnMirror);
  const vPerp = [zMir[0], zMir[1]];
  const copiesMir = nearbySplatCopies(domMir, qOnMirror, vPerp, domMir.splatRadius);
  assert.ok(copiesMir.length >= 2, `333* on mirror: ${copiesMir.length} copies`);
  // Sum of velocities of the two mirror-paired copies at qOnMirror cancels the normal component
  const atMirror = copiesMir.filter((c) => dist(c.q, qOnMirror) < 1e-7);
  assert.equal(atMirror.length, 2, '333* has identity + reflected copy right at mirror');
  assert.ok(Math.hypot(atMirror[0].v[0] + atMirror[1].v[0], atMirror[0].v[1] + atMirror[1].v[1]) < 1e-8, 'normal velocities cancel across mirror');
});

test('strokeSplats and starterSplats produce valid packets for H and E', () => {
  // Hyperbolic stroke & tap
  for (const sig of ['3333', 'o*', '23∞', '22f']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const fromPt = { z: [0.05, 0.02], p: fromDisc(0.05, 0.02) };
    const toPt = { z: [0.22, 0.14], p: fromDisc(0.22, 0.14) };
    const pkts = strokeSplats(m, dom, fromPt, toPt, [0.2, 0.8, 0.9], { maxSteps: 6 });
    assert.ok(pkts.length >= 1 && pkts.length <= 6, `${sig}: stroke substeps=${pkts.length}`);
    for (const pkt of pkts) {
      assert.equal(pkt.kind, 'H');
      assert.ok(pkt.copies.length >= 1 && pkt.copies.length <= MAX_SPLAT_COPIES);
      for (const cp of pkt.copies) {
        assert.ok(cp.q.every(Number.isFinite) && cp.v.every(Number.isFinite));
        assert.ok(Math.hypot(cp.v[0], cp.v[1]) <= 14 + 1e-9);
      }
    }
    const tap = strokeSplats(m, dom, fromPt, fromPt, [0.9, 0.4, 0.2]);
    assert.equal(tap.length, 1, `${sig}: tap produces 1 splash packet`);

    const starters = starterSplats(dom, 4);
    assert.equal(starters.length, 4, `${sig}: 4 starter splats`);
    for (const s of starters) {
      assert.equal(s.kind, 'H');
      assert.ok(s.copies.length >= 1);
      assert.ok(s.copies[0].q.every(Number.isFinite) && s.copies[0].v.every(Number.isFinite));
      assert.ok(Math.hypot(s.copies[0].v[0], s.copies[0].v[1]) > 1);
    }
  }

  // Flat 2222 stroke & starter
  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  const pktsE = strokeSplats(mE, domE, { z: [0, 0], p: [0, 0, 1] }, { z: [0.6, 0.3], p: [0.6, 0.3, 1] }, [1, 0.5, 0.1]);
  assert.ok(pktsE.length >= 2 && pktsE.length <= 6);
  for (const pkt of pktsE) {
    assert.equal(pkt.kind, 'E');
    assert.ok(pkt.uv[0] >= 0 && pkt.uv[0] < 1 && pkt.uv[1] >= 0 && pkt.uv[1] < 1);
    assert.ok(Math.hypot(pkt.v[0], pkt.v[1]) > 0 && Math.hypot(pkt.v[0], pkt.v[1]) <= 14 + 1e-9);
  }
  const startersE = starterSplats(domE, 4);
  assert.equal(startersE.length, 4);
  for (const s of startersE) {
    assert.equal(s.kind, 'E');
    assert.ok(s.uv[0] >= 0 && s.uv[0] < 1 && s.uv[1] >= 0 && s.uv[1] < 1);
    assert.ok(Math.hypot(s.v[0], s.v[1]) > 1);
  }
});

test('domPants != st.root after cut and pan/settle still maps cleanly', () => {
  for (const sig of ['234567', '22222', '222f']) {
    const m = makeModel(parseSignature(sig));
    const p = piecesOf(m).find((pc) => pc.ends.length >= 4);
    if (p) doCut(m, p.ends[0], p.ends[1]);
    pan(m, [0, 0], [0.42, -0.31]);
    settle(m);
    const dom = buildFluidDomain(m);
    assert.equal(foldPoint(dom, ORIGIN).steps, 0, `${sig}: ORIGIN inside after cut+settle`);
    const T = picToDomMatrix(m, dom);
    assertO21(T.M, `${sig}: picToDomMatrix after cut+settle`);
    const pkts = strokeSplats(m, dom, { z: [0.02, 0.01], p: fromDisc(0.02, 0.01) }, { z: [0.15, 0.09], p: fromDisc(0.15, 0.09) }, [0.3, 0.7, 0.9]);
    assert.ok(pkts.length >= 1);
  }
});

test('brushTargetPx stays bounded in [11, 20] across phone, iPad, and desktop sizes', () => {
  const sizes = [
    [320, 568],
    [375, 667],
    [390, 844],
    [500, 700],
    [768, 1024],
    [834, 1194],
    [1280, 800],
    [1440, 900],
    [2560, 1440],
    [0, 0],
  ];
  for (const [W, H] of sizes) {
    const px = brushTargetPx(W, H);
    assert.ok(px >= 11 && px <= 20, `${W}x${H}: brushTargetPx=${px} in [11, 20]`);
  }
  assert.equal(brushTargetPx(375, 667), 11);
  assert.equal(brushTargetPx(390, 844), 11);
  assert.ok(Math.abs(brushTargetPx(500, 700) - 14) < 1e-12);
  assert.equal(brushTargetPx(834, 1194), 20);
  assert.equal(brushTargetPx(1440, 900), 20);
});

test('viewSplatRadius preserves backwards-compatible fallback and enforces caps', () => {
  const m = makeModel(parseSignature('3333'));
  const dom = buildFluidDomain(m);
  const p = ORIGIN;

  assert.equal(viewSplatRadius(dom, p), dom.splatRadius);
  assert.equal(viewSplatRadius(dom, p, null), dom.splatRadius);
  assert.equal(viewSplatRadius(dom, p, {}), dom.splatRadius);
  assert.equal(viewSplatRadius(dom, p, { targetPx: 0 }), dom.splatRadius);
  assert.equal(viewSplatRadius(dom, p, { radiusScale: 1.25 }), dom.splatRadius * 1.25);
  assert.equal(viewSplatRadius(null, p, { radiusScale: 1.5 }), 0.14 * 1.5);
  assert.equal(viewSplatRadius(dom, p, { targetPx: 16, scaleAt: () => 0 }), dom.splatRadius);

  // Hard JS floor (0.006) under extreme zoom-in
  assert.equal(viewSplatRadius(dom, p, { targetPx: 16, scaleAt: () => 1e6 }), 0.006);

  // Upper cap near horizon / rim
  const rMaxExpected = Math.min(0.32, Math.max(dom.splatRadius * 1.8, 0.16));
  assert.ok(Math.abs(viewSplatRadius(dom, p, { targetPx: 16, scaleAt: () => 1 }) - rMaxExpected) < 1e-12);
  assert.ok(Math.abs(viewSplatRadius(dom, p, { targetPx: 16, radiusScale: 1.5, scaleAt: () => 1 }) - rMaxExpected * 1.5) < 1e-12);

  // Compact small-tile hyperbolic domains (*237): brush radius is bounded by fundamental domain inradius
  // so drawing leaves fine trails inside tiles rather than flooding the entire fundamental triangle.
  const dom237 = buildFluidDomain(makeModel(parseSignature('*237')));
  const geomDisc = chartGeom('disc', 1200, 900);
  const r237 = viewSplatRadius(dom237, p, { targetPx: brushTargetPx(1200, 900), geom: geomDisc });
  assert.ok(r237 <= 0.025, `*237 disc brush radius ${r237} must stay crisp inside tiny (2,3,7) triangle (inradius ~0.09)`);
  assert.ok(r237 >= 0.015, `*237 disc brush radius ${r237} remains clearly visible`);
});

test('viewSplatRadius keeps constant CSS-pixel size across UHP height on 3333 and 23∞ (834x1194)', () => {
  const targetPx = brushTargetPx(834, 1194);
  for (const sig of ['3333', '23∞']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const geom = chartGeom('uhp', 834, 1194, defaultUhpAngle(m));

    const ptTop = unproject(geom, geom.cx, geom.y0 - 2.4 * geom.S);
    const ptMid = unproject(geom, geom.cx, geom.y0 - 1.3 * geom.S);
    const ptBot = unproject(geom, geom.cx, geom.y0 - 0.5 * geom.S);
    assert.ok(ptTop && ptMid && ptBot, `${sig}: unproject top/mid/bot`);

    const rTop = viewSplatRadius(dom, ptTop.p, { targetPx, geom });
    const rMid = viewSplatRadius(dom, ptMid.p, { targetPx, geom });
    const rBot = viewSplatRadius(dom, ptBot.p, { targetPx, geom });

    const pxTop = rTop * scaleAt(geom, ptTop.p);
    const pxMid = rMid * scaleAt(geom, ptMid.p);
    const pxBot = rBot * scaleAt(geom, ptBot.p);

    assert.ok(Math.abs(pxTop - targetPx) < 1e-6, `${sig}: top px=${pxTop} ~ ${targetPx}`);
    assert.ok(Math.abs(pxMid - targetPx) < 1e-6, `${sig}: mid px=${pxMid} ~ ${targetPx}`);
    assert.ok(Math.abs(pxBot - targetPx) < 1e-6, `${sig}: bot px=${pxBot} ~ ${targetPx}`);
    assert.ok(rTop < rMid * 0.6 && rMid < rBot * 0.5, `${sig}: hyperbolic radii shrink up UHP (${rTop} < ${rMid} < ${rBot})`);
  }
});

test('strokeSplats adapts per-step radii along UHP drag and works on Disc, Klein, and 2222', () => {
  const W = 834;
  const H = 1194;
  const targetPx = brushTargetPx(W, H);

  // Vertical UHP drag on 3333 from bottom (v ~ 0.5) to top (v ~ 2.4)
  const mUhp = makeModel(parseSignature('3333'));
  const domUhp = buildFluidDomain(mUhp);
  const gUhp = chartGeom('uhp', W, H, defaultUhpAngle(mUhp));
  const fromUhp = unproject(gUhp, gUhp.cx, gUhp.y0 - 0.5 * gUhp.S);
  const toUhp = unproject(gUhp, gUhp.cx, gUhp.y0 - 2.4 * gUhp.S);
  const uhpOpts = { targetPx, geom: gUhp, scaleAt: (p) => scaleAt(gUhp, p) };
  const pktsUhp = strokeSplats(mUhp, domUhp, fromUhp, toUhp, [0.1, 0.7, 0.95], uhpOpts);

  assert.ok(pktsUhp.length >= 2 && pktsUhp.length <= 8, `UHP drag substeps=${pktsUhp.length}`);
  const first = pktsUhp[0];
  const last = pktsUhp[pktsUhp.length - 1];
  assert.notEqual(first.radius, last.radius, 'UHP vertical drag adapts per-step radius');
  assert.ok(first.radius > last.radius, `bottom-to-top drag shrinks radius (${first.radius} -> ${last.radius})`);
  assert.ok(Math.abs(last.radius * scaleAt(gUhp, toUhp.p) - targetPx) < 1e-6, 'last step matches targetPx at end point');

  // Legacy strokeSplats without targetPx retains domain.splatRadius and maxSteps=6 cap
  const pktsLegacy = strokeSplats(mUhp, domUhp, fromUhp, toUhp, [0.1, 0.7, 0.95]);
  assert.ok(pktsLegacy.length <= 6);
  for (const pkt of pktsLegacy) {
    assert.equal(pkt.radius, domUhp.splatRadius);
  }

  // Disc and Klein charts
  for (const chart of ['disc', 'klein']) {
    const m = makeModel(parseSignature('23∞'));
    const dom = buildFluidDomain(m);
    const geom = chartGeom(chart, W, H, 0);
    const pt0 = unproject(geom, geom.cx - 80, geom.cy + 40);
    const pt1 = unproject(geom, geom.cx + 160, geom.cy - 120);
    const pkts = strokeSplats(m, dom, pt0, pt1, [0.9, 0.3, 0.5], { targetPx, geom });
    assert.ok(pkts.length >= 1 && pkts.length <= 8, `${chart}: substeps=${pkts.length}`);
    for (const pkt of pkts) {
      assert.equal(pkt.kind, 'H');
      assert.ok(pkt.radius >= 0.006 && pkt.radius <= 0.32, `${chart}: valid radius=${pkt.radius}`);
      assert.ok(pkt.copies.length >= 1);
    }
    const lastR = pkts[pkts.length - 1].radius;
    assert.ok(Math.abs(lastR - viewSplatRadius(dom, pt1.p, { targetPx, geom })) < 1e-12, `${chart}: final radius matches viewSplatRadius`);
  }

  // Flat 2222 with scaleE
  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  // (400 px to the unit: the tile is large enough on the screen that the screen's measure of the brush rules, not the
  // tile's bound of 7 Dec 2026; at 240 the bound, an eighth of the tile's inradius, is the smaller)
  const scaleE = 400;
  const pktsE = strokeSplats(
    mE,
    domE,
    { z: [0, 0], p: [0, 0, 1] },
    { z: [0.65, 0.25], p: [0.65, 0.25, 1] },
    [0.4, 0.9, 0.3],
    { targetPx, scaleE }
  );
  assert.ok(pktsE.length >= 1 && pktsE.length <= 8, `2222: substeps=${pktsE.length}`);
  for (const pkt of pktsE) {
    assert.equal(pkt.kind, 'E');
    assert.ok(Math.abs(pkt.radius * scaleE - targetPx) < 1e-6, `2222: pkt.radius*scaleE=${pkt.radius * scaleE} ~ ${targetPx}`);
  }
});

test('starterSplats respects opts.radius for both H and E domains', () => {
  const mH = makeModel(parseSignature('3333'));
  const domH = buildFluidDomain(mH);
  const customR = 0.045;
  const startersH = starterSplats(domH, 4, { radius: customR });
  assert.equal(startersH.length, 4);
  for (const s of startersH) {
    assert.equal(s.kind, 'H');
    assert.equal(s.radius, customR);
    assert.ok(s.copies.length >= 1);
  }
  assert.equal(starterSplats(domH, 2, { radius: 0 })[0].radius, domH.splatRadius);
  assert.equal(starterSplats(domH, 2, { radius: NaN })[0].radius, domH.splatRadius);

  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  const startersE = starterSplats(domE, 4, { radius: 0.062 });
  assert.equal(startersE.length, 4);
  for (const s of startersE) {
    assert.equal(s.kind, 'E');
    assert.equal(s.radius, 0.062);
  }
});

test('tight domain box captures folded points and scales 23∞ texel density and starter burst', () => {
  const dom23i = buildFluidDomain(makeModel(parseSignature('23∞')));
  const dom3333 = buildFluidDomain(makeModel(parseSignature('3333')));
  assert.ok(dom23i.domHalf[0] < 0.35, `23∞ tight domHalf[0]=${dom23i.domHalf[0]}`);
  const texelGain = (dom23i.rBox * dom23i.rBox) / (dom23i.domHalf[0] * dom23i.domHalf[1]);
  assert.ok(texelGain > 4.0, `23∞ texel gain=${texelGain.toFixed(2)}`);

  const starters23i = starterSplats(dom23i, 4);
  const starters3333 = starterSplats(dom3333, 4);
  assert.ok(starters23i[0].radius < 0.055, `23∞ default starter radius=${starters23i[0].radius}`);
  const spd23i = Math.hypot(starters23i[0].copies[0].v[0], starters23i[0].copies[0].v[1]);
  const spd3333 = Math.hypot(starters3333[0].copies[0].v[0], starters3333[0].copies[0].v[1]);
  assert.ok(spd23i < 0.65 * spd3333, `23∞ starter speed=${spd23i.toFixed(2)} < 0.65 * ${spd3333.toFixed(2)}`);

  const domStarIii = buildFluidDomain(makeModel(parseSignature('*iii')));
  assert.ok(domStarIii.domHalf[0] < 0.85 && domStarIii.domHalf[1] < 0.68, `*iii core box tightened: ${domStarIii.domHalf}`);

  for (const sig of ['3333', '23∞', '*iii', 'iii', '237', '22*∞', 'of', '22f', 'oo', '333*']) {
    const dom = buildFluidDomain(makeModel(parseSignature(sig)));
    const [cx, cy] = dom.domCenter;
    const [hx, hy] = dom.domHalf;
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 20; j++) {
        const x = -0.94 + 1.88 * (i + 0.5) / 20;
        const y = -0.94 + 1.88 * (j + 0.5) / 20;
        if (x * x + y * y >= 0.94 * 0.94) continue;
        const q = foldPoint(dom, fromDisc(x, y)).q;
        const z = toDisc(q);
        if (z[0] * z[0] + z[1] * z[1] >= 0.96 * 0.96) continue;
        // Deep cusp interiors (s > 0.95) are owned 100% by fluid-cusp-gl.js, so base box tightens to the core
        let ownedByCusp = false;
        if (dom.cusps && dom.cusps.length > 0) {
          for (const c of dom.cusps) {
            const pl = apply(c.Finv, q);
            if (pl[1] + pl[2] > 1e-9 && Math.log(1 / (pl[1] + pl[2])) > 0.95) {
              ownedByCusp = true;
              break;
            }
          }
        }
        if (ownedByCusp) continue;
        assert.ok(
          Math.abs(z[0] - cx) <= hx + 1e-6 && Math.abs(z[1] - cy) <= hy + 1e-6,
          `${sig}: folded (${z[0].toFixed(3)},${z[1].toFixed(3)}) outside [${(cx - hx).toFixed(3)},${(cx + hx).toFixed(3)}]x[${(cy - hy).toFixed(3)},${(cy + hy).toFixed(3)}]`,
        );
      }
    }
  }
});

test('buildFluidDomain produces discrete exact walls across modified lengths and twists', () => {
  const verifyCase = (sig, lens, tws, needsCut = false) => {
    const m = makeModel(parseSignature(sig));
    if (needsCut) {
      const fs = featuresOf(m);
      doCut(m, fs[0].end, fs[1].end);
    }
    const cuts = cutsOf(m);
    cuts.forEach((c, i) => {
      if (lens && lens[i] !== undefined) setLen(m, c.id, lens[i]);
      if (tws && tws[i] !== undefined && c.mir === undefined) setTw(m, c.id, tws[i]);
    });
    refresh(m);
    const dom = buildFluidDomain(m);
    assert.ok(dom && dom.kind === 'H', `${sig}(${lens},${tws}): domain built`);

    const geoC = geometry({ ...m.st, root: dom.domPants, view: dom.C0 });
    const M0ci = inv(geoC.M[dom.domPants]);
    const tiles = [];
    for (const t of tilesWithin(geoC, Math.cosh(8.2))) {
      if (t.y !== dom.domPants || t.par !== 0) continue;
      const g = mul(t.M, M0ci);
      const fl = det(g) < 0;
      if (fl && !m.st.B) continue;
      tiles.push({ g, w: [g[2], g[5], g[8]], flip: fl });
    }

    let minSame = Infinity;
    for (let i = 0; i < dom.walls.length; i++) {
      const wi = dom.walls[i];
      for (let j = i + 1; j < dom.walls.length; j++) {
        if (wi.flip === dom.walls[j].flip) minSame = Math.min(minSame, dist(wi.w, dom.walls[j].w));
      }
      if (wi.w[2] <= Math.cosh(8.0)) {
        let best = Infinity;
        for (const t of tiles) if (t.flip === wi.flip) best = Math.min(best, dist(wi.w, t.w));
        assert.ok(best < 1e-3, `${sig}(${lens},${tws}): wall ${i} matches tilesWithin (best=${best})`);
      }
    }
    assert.ok(minSame >= 0.05, `${sig}(${lens},${tws}): discrete same-flip walls minSame=${minSame}`);

    for (let a = 0; a < 16; a++) {
      for (const r of [0.5, 0.85, 0.94]) {
        const ang = (a * Math.PI) / 8;
        const f = foldPoint(dom, fromDisc(r * Math.cos(ang), r * Math.sin(ang)), 48);
        assert.ok(f.steps < 28, `${sig}(${lens},${tws}): fold steps=${f.steps} < 28`);
        let minZ = f.q[2];
        for (const t of tiles) {
          const zn = f.q[2] * t.w[2] - f.q[0] * t.w[0] - f.q[1] * t.w[1];
          if (zn < minZ) minZ = zn;
        }
        assert.ok(minZ >= f.q[2] - 2e-3 * f.q[2], `${sig}(${lens},${tws}): missing closer wall minZ=${minZ} < q2=${f.q[2]}`);
      }
    }

    // Mirror symmetry across collar top mirror line when crowned.
    for (let y = 0; y < m.st.pants.length; y++) {
      if (!m.st.pants[y][1]?.twin) continue;
      const pic = picToDomMatrix(m, dom);
      const Rpic = reflect(apply(m.geo.M[y], [1, 0, 0]));
      for (const [zx, zy] of [[0.18, 0.25], [-0.32, 0.14], [0.42, -0.28], [-0.20, -0.33]]) {
        const p1 = fromDisc(zx, zy);
        const p2 = apply(Rpic, p1);
        const q2 = apply(pic.M, p2);
        const f1 = foldPoint(dom, apply(pic.M, p1), 40);
        const f2 = foldPoint(dom, q2, 40);
        assert.ok(dist(f1.q, f2.q) < 1e-5 + 1e-7 * q2[2], `${sig}(${lens},${tws}): mirror fold mismatch ${dist(f1.q, f2.q)}`);
      }
    }
  };

  for (const tw2 of [-0.48, -0.35, -0.20, 0, 0.10, 0.20, 0.35, 0.45, 0.50]) {
    verifyCase('o*∞', undefined, [0, tw2]);
  }
  verifyCase('o*∞', undefined, [0.35, 0.20]);
  verifyCase('o*∞', [5.0, 4.5], [0.4, -0.35]);
  verifyCase('o*∞', [2.0, 4.5], [0, -0.35]);
  verifyCase('o*∞', [0.6, 0.8], [0.4, -0.4]);
  verifyCase('o*∞', [6.5, 2.4], [0.35, 0.2]);

  for (const tw of [0, 0.10, 0.20, 0.45, -0.35]) {
    verifyCase('22*∞', undefined, [tw]);
  }
  verifyCase('22*∞', [4.5], [0]);
  verifyCase('22*∞', [6.0], [0.4]);

  verifyCase('∞∞∞∞', undefined, [0.35], true);
  verifyCase('222∞', undefined, [0.35], true);
  verifyCase('333∞', undefined, [0.35], true);
  verifyCase('o∞', undefined, [0.35, -0.35]);
  verifyCase('oo', [5.0, 4.0, 3.0], [0.4, -0.3, 0.2]);
  verifyCase('3333', [5.5], [0.4], true);
  verifyCase('o*', [5.0, 2.0], [0.4]);
  verifyCase('333*', [4.5, 2.0], [0.35]);
  verifyCase('33*23', [3.0, 3.0], [0.35, -0.35]);
  verifyCase('o33', [4.5, 2.5], [0.4, -0.35]);
  verifyCase('fff', [5.0, 5.0, 5.0], undefined);
});

test('FAMOUS 148 geometric orbifolds: 146 build fluid domains (rosettes with >12 symmetries return null) and the 4 bad orbifolds return null', () => {
  assert.equal(FAMOUS.entries.length, 148);
  let geomCount = 0, flowCount = 0;
  for (const entry of FAMOUS.entries) {
    const m = makeModel(parseSignature(entry.sig));
    const dom = buildFluidDomain(m);
    assert.notEqual(m.kind, 'B', `bad orbifold ${entry.sig} should not be in FAMOUS selector`);
    geomCount++;
    if (entry.id === 'rosette-star-7' || entry.id === 'rosette-star-8') {
      assert.equal(dom, null, `${entry.sig} has >12 symmetries so no fluid domain`);
      continue;
    }
    flowCount++;
    assert.ok(dom, `geometric orbifold ${entry.sig} (${m.kind}) returned null`);
    assert.equal(dom.kind, m.kind, `${entry.sig}: kind mismatch`);
    const p2d = picToDomMatrix(m, dom);
    assert.ok(p2d && p2d.kind === m.kind, `${entry.sig}: invalid picToDomMatrix`);
    const burst = starterSplats(dom, 4, { scale: 200 });
    assert.ok(Array.isArray(burst) && burst.length >= 1, `${entry.sig}: empty starterSplats`);
    for (const pkt of burst) {
      assert.equal(pkt.kind, m.kind);
      assert.ok(Number.isFinite(pkt.radius) && pkt.radius > 0);
      if (m.kind === 'S') {
        assert.ok(Array.isArray(pkt.splats) && pkt.splats.length >= 1);
        for (const sp of pkt.splats) {
          assert.ok(sp.p.every(Number.isFinite) && sp.v.every(Number.isFinite));
        }
      } else if (m.kind === 'E') {
        assert.ok(pkt.uv.every(Number.isFinite) && pkt.v.every(Number.isFinite));
      } else {
        assert.ok(Array.isArray(pkt.copies) && pkt.copies.length >= 1);
        for (const cp of pkt.copies) {
          assert.ok(cp.q.every(Number.isFinite) && cp.v.every(Number.isFinite));
        }
      }
    }
    const stPkt = m.kind === 'S'
      ? strokeSplats(m, dom, { p: [0, 0, 1] }, { p: [0.12, 0.08, 0.989] }, [0.2, 0.7, 0.9])
      : strokeSplats(m, dom, { p: [0.02, 0.03, 1] }, { p: [0.14, 0.09, 1] }, [0.2, 0.7, 0.9], { scale: 200 });
    assert.ok(Array.isArray(stPkt) && stPkt.length >= 1 && stPkt[0].kind === m.kind, `${entry.sig}: strokeSplats failed`);
  }
  assert.equal(geomCount, 148);
  assert.equal(flowCount, 146);
  let badCount = 0;
  for (const sig of ['3', '23', '*3', '*23']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(m.kind, 'B');
    assert.equal(buildFluidDomain(m), null, `bad orbifold ${sig} should return null`);
    badCount++;
  }
  assert.equal(badCount, 4);
});

test('all 17 Euclidean wallpapers and 7 friezes preserve lattice and modelOfEuclid features under syms', () => {
  const wallpapers17 = ['2222', ...EUCLID_WALLPAPERS];
  const allEuclid = [...wallpapers17, ...EUCLID_FRIEZES];
  assert.equal(wallpapers17.length, 17);
  assert.equal(EUCLID_FRIEZES.length, 7);

  for (const sig of allEuclid) {
    const m = makeModel(parseSignature(sig));
    assert.equal(m.kind, 'E');
    const dom = buildFluidDomain(m);
    assert.ok(dom && dom.kind === 'E', `${sig}: missing E domain`);
    assert.ok(Array.isArray(dom.syms) && dom.syms.length >= 1 && dom.syms.length <= 12, `${sig}: invalid syms length`);

    const det1 = dom.e1[0] * dom.e2[1] - dom.e1[1] * dom.e2[0];
    assert.ok(Math.abs(det1) > 1e-6);

    for (const s of dom.syms) {
      // A is 2x2 orthogonal with det === s.det
      const ata00 = s.A[0] * s.A[0] + s.A[2] * s.A[2];
      const ata01 = s.A[0] * s.A[1] + s.A[2] * s.A[3];
      const ata11 = s.A[1] * s.A[1] + s.A[3] * s.A[3];
      assert.ok(Math.abs(ata00 - 1) < 1e-6 && Math.abs(ata11 - 1) < 1e-6 && Math.abs(ata01) < 1e-6, `${sig}: A not orthogonal`);
      const detA = s.A[0] * s.A[3] - s.A[1] * s.A[2];
      assert.ok(Math.abs(detA - s.det) < 1e-6, `${sig}: det(A) != det`);
      // M is integer matrix
      for (const mij of s.M) {
        assert.ok(Math.abs(mij - Math.round(mij)) < 1e-6, `${sig}: non-integer M entry ${mij}`);
      }
      if (dom.frieze) {
        assert.equal(s.M[1], 0, `${sig}: frieze M[1] must be 0`);
        assert.equal(s.M[2], 0, `${sig}: frieze M[2] must be 0`);
        assert.ok(Math.abs(s.M[0]) === 1 && Math.abs(s.M[3]) === 1, `${sig}: frieze diag M must be +-1`);
      }
    }

    if (m.euclid) {
      const em = modelOfEuclid(m.st);
      const vOff = dom.frieze ? 0.5 : 0;
      const wrapUV = ([u, v]) => [((u % 1) + 1) % 1, dom.frieze ? v : ((v % 1) + 1) % 1];
      const xyToUV = (x, y) => [
        dom.inv[0] * x + dom.inv[1] * y,
        dom.inv[2] * x + dom.inv[3] * y + vOff,
      ];
      const uvDist = (a, b) => {
        let du = Math.abs(a[0] - b[0]);
        du -= Math.round(du);
        let dv = Math.abs(a[1] - b[1]);
        if (!dom.frieze) dv -= Math.round(dv);
        return Math.hypot(du, dv);
      };

      const siteUVs = em.pointSites.map((p) => ({ order: p.order, uv: wrapUV(xyToUV(p.x, p.y)) }));
      for (const s of dom.syms) {
        for (const site of siteUVs) {
          const img = wrapUV([
            s.M[0] * site.uv[0] + s.M[1] * site.uv[1] + s.t[0],
            s.M[2] * site.uv[0] + s.M[3] * site.uv[1] + s.t[1],
          ]);
          const matched = siteUVs.some((other) => other.order === site.order && uvDist(img, other.uv) < 1e-4);
          assert.ok(matched, `${sig}: symmetry failed to preserve order-${site.order} pointSite`);
        }
        // Check mirror lines invariance (same line class / lattice shift + parallel direction)
        if (em.mirrorLines.length > 0) {
          const lineNormals = em.mirrorLines.map((ln) => {
            const p0 = [ln.x, ln.y];
            const nrm = [-ln.ty, ln.tx];
            const nl = Math.hypot(nrm[0], nrm[1]) || 1;
            return { p0, t: [ln.tx / nl, ln.ty / nl], n: [nrm[0] / nl, nrm[1] / nl] };
          });
          for (const ln of lineNormals) {
            const uvP = xyToUV(ln.p0[0], ln.p0[1]);
            const uvImg = wrapUV([
              s.M[0] * uvP[0] + s.M[1] * uvP[1] + s.t[0],
              s.M[2] * uvP[0] + s.M[3] * uvP[1] + s.t[1],
            ]);
            const xImg = uvImg[0] * dom.e1[0] + (uvImg[1] - vOff) * dom.e2[0];
            const yImg = uvImg[0] * dom.e1[1] + (uvImg[1] - vOff) * dom.e2[1];
            const tImg = [s.A[0] * ln.t[0] + s.A[1] * ln.t[1], s.A[2] * ln.t[0] + s.A[3] * ln.t[1]];
            const matched = lineNormals.some((other) => {
              if (Math.abs(tImg[0] * other.n[0] + tImg[1] * other.n[1]) > 1e-4) return false;
              // Check distance between xImg and line other mod lattice (e1, e2)
              const dx = xImg - other.p0[0];
              const dy = yImg - other.p0[1];
              const c1 = other.n[0] * dom.e1[0] + other.n[1] * dom.e1[1];
              const c2 = dom.frieze ? 0 : other.n[0] * dom.e2[0] + other.n[1] * dom.e2[1];
              const d0 = other.n[0] * dx + other.n[1] * dy;
              for (let i = -2; i <= 2; i++) {
                for (let j = dom.frieze ? 0 : -2; j <= (dom.frieze ? 0 : 2); j++) {
                  if (Math.abs(d0 - i * c1 - j * c2) < 1e-4) return true;
                }
              }
              return false;
            });
            assert.ok(matched, `${sig}: symmetry failed to preserve mirrorLine`);
          }
        }
      }
      if (dom.frieze) {
        assert.ok(dom.stripHalf > 0, `${sig}: frieze stripHalf must be positive`);
        const burst = starterSplats(dom, 6);
        for (const pkt of burst) {
          assert.ok(pkt.uv[1] > 0 && pkt.uv[1] < 1, `${sig}: frieze starterSplat v out of bounds`);
        }
      }
    }
  }
});

test('spherical orbifolds (*532, 222, 1, 22(15)) fold and splat equivariantly on S^2', () => {
  for (const sig of ['*532', '222', '1', '22(15)']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(m.kind, 'S');
    const dom = buildFluidDomain(m);
    assert.ok(dom && dom.kind === 'S');
    assert.ok(dom.group.length >= 1);

    const pTest = [0.29, -0.47, Math.sqrt(1 - 0.29 * 0.29 - 0.47 * 0.47)];
    const f0 = foldSpherePoint(dom, pTest);
    assert.ok(f0.q.every(Number.isFinite));

    // Verify fold invariance for sample group elements
    for (let k = 0; k < Math.min(8, dom.group.length); k++) {
      const g = dom.group[k];
      const gp = [
        g[0] * pTest[0] + g[1] * pTest[1] + g[2] * pTest[2],
        g[3] * pTest[0] + g[4] * pTest[1] + g[5] * pTest[2],
        g[6] * pTest[0] + g[7] * pTest[1] + g[8] * pTest[2],
      ];
      const fk = foldSpherePoint(dom, gp);
      const err = Math.hypot(fk.q[0] - f0.q[0], fk.q[1] - f0.q[1], fk.q[2] - f0.q[2]);
      assert.ok(err < 1e-6, `${sig}: foldSpherePoint not equivariant (err=${err})`);
    }

    const vTan = [-0.47, -0.29, 0];
    const dotPV = pTest[0] * vTan[0] + pTest[1] * vTan[1] + pTest[2] * vTan[2];
    const vProj = [vTan[0] - dotPV * pTest[0], vTan[1] - dotPV * pTest[1], vTan[2] - dotPV * pTest[2]];
    const copies = nearbySplatCopiesS(dom, pTest, vProj);
    assert.ok(copies.length >= 1 && copies.length <= MAX_SPLAT_COPIES);
    for (const cp of copies) {
      const dot = cp.p[0] * cp.v[0] + cp.p[1] * cp.v[1] + cp.p[2] * cp.v[2];
      assert.ok(Math.abs(dot) < 1e-6, `${sig}: splat velocity not tangent to S^2`);
    }
  }
});

test('elementary (ff, f*, fx) and half-funnel (*|*|*, *2|*|*) hyperbolic orbifolds build valid domains', () => {
  for (const sig of ['ff', 'f*', 'fx', '*|*|*', '*2|*|*']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(m.kind, 'H');
    const dom = buildFluidDomain(m);
    assert.ok(dom && dom.kind === 'H', `${sig}: expected H domain`);
    assert.ok(dom.walls.length >= 1 && dom.walls.length <= MAX_FLUID_WALLS, `${sig}: bad wall count ${dom.walls.length}`);
    assert.ok(dom.domHalf[0] > 0 && dom.domHalf[1] > 0);
    const f0 = foldPoint(dom, ORIGIN, 40);
    assert.equal(f0.steps, 0, `${sig}: ORIGIN should lie in fundamental domain`);
    for (const [zx, zy] of [[0.45, 0.3], [-0.55, 0.25], [0.2, -0.6]]) {
      const p = fromDisc(zx, zy);
      const fp = foldPoint(dom, p, 48);
      assert.ok(fp.q.every(Number.isFinite));
      const fTwice = foldPoint(dom, fp.q, 48);
      assert.equal(fTwice.steps, 0, `${sig}: folded point must stay inside fundamental domain`);
    }
  }
});

// The fluid's shutter (his note of Fri 4 Dec 2026, of 3333 in the Jets: "there is no blurring on scroll. So the
// motion blur needs to be present there"): the picture a frame ago, set beside this frame's.
test('picToDomBefore: the frame before stands a small step from this one, also where the middle of the picture went over a wall', () => {
  const ring = [[0, 0], [0.5, 0.1], [-0.3, 0.45], [0.2, -0.55]];
  let carried = 0, frames = 0, jumps = 0, stepped = 0;
  for (const sig of ['3333', 'oo', '333*', '237', '23∞', '22f', '*732']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const stepD = Math.tanh(0.06); // 0.12 of a unit a frame: a fast drag
    let was = picToDomMatrix(m, dom);
    for (let k = 0; k < 90; k++) {
      const a = 0.4 + 0.02 * k;
      pan(m, [0, 0], [stepD * Math.cos(a), stepD * Math.sin(a)]);
      fence(m);
      settle(m);
      const now = picToDomMatrix(m, dom), before = picToDomBefore(now, was, dom);
      frames++;
      assert.ok(before && before.kind === 'H', `${sig} frame ${k}: the frame before was not found`);
      assertO21(before.M, `${sig} frame ${k}: before`);
      // the step of the drag and no more (0.06 in the disc at its middle, less farther out; less still where the
      // fence of a funnel holds the picture back)
      assert.ok(before.travel >= 0 && before.travel < 0.09, `${sig} frame ${k}: travel ${before.travel}`);
      if (before.travel > 0.02) stepped++;
      // it is the earlier picture, in another copy of the surface at most: every point folds to the same place
      for (const z of ring) {
        const q = fromDisc(z[0], z[1]);
        const a1 = foldPoint(dom, apply(before.M, q)).q, a0 = foldPoint(dom, apply(was.M, q)).q;
        assert.ok(dist(a0, a1) < 1e-6, `${sig} frame ${k}: the carried matrix shows another place (${dist(a0, a1)})`);
      }
      // and it stands beside this frame's: a point of the picture is a short way from where it was
      for (const z of ring) {
        const q = fromDisc(z[0], z[1]);
        assert.ok(dist(apply(now.M, q), apply(before.M, q)) < 0.4, `${sig} frame ${k}: the two frames stand apart`);
      }
      if (dist(apply(was.M, ORIGIN), apply(before.M, ORIGIN)) > 1e-6) {
        carried++;
        // (left as it was, the earlier matrix is a jump away, and no frame is made of a jump; up a cusp, where the
        // group moves a point very little, it is only farther off than the one that was carried)
        const plain = picToDomBefore(now, was, null);
        if (plain === null) jumps++;
        assert.ok(plain === null || plain.travel > before.travel + 1e-6, `${sig} frame ${k}: a wall was crossed, yet the earlier matrix stood as near (${plain && plain.travel} against ${before.travel})`);
      }
      was = now;
    }
  }
  assert.ok(carried >= 10 && jumps >= 5 && stepped > 0.8 * frames, `the drags went over a wall in ${carried} of ${frames} frames, ${jumps} of them a jump of the earlier matrix, and ${stepped} frames went a full step: too few to say anything`);
});

test('picToDomBefore: no frame is made of a jump, of two kinds of picture, or of nothing', () => {
  const m = makeModel(parseSignature('3333')), dom = buildFluidDomain(m);
  const now = picToDomMatrix(m, dom);
  assert.equal(picToDomBefore(now, null, dom), null);
  assert.equal(picToDomBefore(null, now, dom), null);
  assert.equal(picToDomBefore(now, { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dom), null);
  assert.equal(picToDomBefore(now, { kind: 'H', M: null }, dom), null);
  // the same frame twice: nothing went anywhere
  const same = picToDomBefore(now, { kind: 'H', M: now.M.slice() }, dom);
  assert.ok(same && same.travel < 1e-9, `the same frame twice: travel ${same && same.travel}`);
  // a picture set down 2.3 units away (a new place typed in, a reset): no wall of the domain brings it beside this one
  const far = picToDomBefore(now, { kind: 'H', M: mul(now.M, mul(rot(0.37), tx(2.3))) }, dom);
  assert.equal(far, null);
});

test('picToDomBefore: the flat plane and the sphere', () => {
  // flat: the view slides
  const mE = makeModel(parseSignature('2222')), domE = buildFluidDomain(mE);
  const e0 = picToDomMatrix(mE, domE);
  pan(mE, [0, 0], [0.12, -0.05]);
  const e1 = picToDomMatrix(mE, domE);
  const bE = picToDomBefore(e1, e0, domE);
  assert.ok(bE && bE.kind === 'E' && bE.Vi === e0.Vi, 'flat: the frame before is the earlier view itself');
  assert.ok(Math.abs(bE.travel - Math.hypot(0.12, 0.05)) < 1e-9, `flat: travel ${bE.travel}`);
  pan(mE, [0, 0], [2.5, 0]);
  assert.equal(picToDomBefore(picToDomMatrix(mE, domE), e1, domE), null, 'flat: a slide of 2.5 units in a frame is a jump');
  // the sphere: the view turns
  const mS = makeModel(parseSignature('532')), domS = buildFluidDomain(mS);
  const s0 = picToDomMatrix(mS, domS);
  assert.equal(s0.kind, 'S');
  const c = Math.cos(0.1), sn = Math.sin(0.1), R = [c, 0, sn, 0, 1, 0, -sn, 0, c];
  const turned = (A) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = R[3 * i] * A[j] + R[3 * i + 1] * A[3 + j] + R[3 * i + 2] * A[6 + j]; return o; };
  const s1 = { kind: 'S', view: turned(s0.view) };
  const bS = picToDomBefore(s1, s0, domS);
  assert.ok(bS && bS.kind === 'S' && bS.view === s0.view, 'sphere: the frame before is the earlier view itself');
  // (a turn of 0.1 about the upright axis moves the middle of the picture by sin 0.1)
  assert.ok(Math.abs(bS.travel - Math.sin(0.1)) < 1e-9, `sphere: travel ${bS.travel}`);
  // fast human sphere drag (0.6 rad in one frame) keeps motion-blur shutter active instead of strobing
  let sFast = s1;
  for (let k = 0; k < 5; k++) sFast = { kind: 'S', view: turned(sFast.view) };
  const bFast = picToDomBefore(sFast, s0, domS);
  assert.ok(bFast && bFast.kind === 'S' && bFast.view === s0.view, 'sphere: fast drag of 0.6 rad keeps shutter active');
  let s2 = s1;
  for (let k = 0; k < 8; k++) s2 = { kind: 'S', view: turned(s2.view) };
  assert.equal(picToDomBefore(s2, s0, domS), null, 'sphere: a turn of 0.9 in a frame is a jump');
  assert.equal(picToDomBefore(s1, e0, domS), null);
});

test('nearbySplatCopies caches domain._nearbyGroup and matches direct depth-4 BFS across compact & ideal domains', () => {
  const R = rng(20261205);
  for (const sig of ['3333', 'o33', '*2223', '23∞', '333*', 'oo', '22*∞', '22f']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    assert.equal(dom._nearbyGroup, undefined, `${sig}: _nearbyGroup starts unpopulated`);

    // Shallow clone with maxQ2: 0 bypasses the cached scan and executes the direct depth-4 BFS path.
    const domDirect = {
      ...dom,
      _nearbyGroup: { mats: new Float64Array(0), count: 0, maxQ2: 0, maxRHyp: 99 },
    };

    let firstGroup = null;
    const rHyp = dom.splatRadius * 1.1;
    for (let k = 0; k < 10; k++) {
      const a = R() * 2 * Math.PI;
      const rr = 0.05 + 0.55 * R();
      const q = foldPoint(dom, fromDisc(rr * Math.cos(a), rr * Math.sin(a))).q;
      const v = [(R() - 0.5) * 1.2, (R() - 0.5) * 1.2];

      const got = nearbySplatCopies(dom, q, v, rHyp);
      assert.ok(dom._nearbyGroup && dom._nearbyGroup.count >= 1, `${sig} #${k}: _nearbyGroup populated`);
      if (!firstGroup) firstGroup = dom._nearbyGroup;
      else assert.equal(dom._nearbyGroup, firstGroup, `${sig} #${k}: _nearbyGroup reused without rebuild`);

      const ref = nearbySplatCopies(domDirect, q, v, rHyp);
      assert.equal(got.length, ref.length, `${sig} #${k}: copy count (${got.length} vs ${ref.length})`);
      for (let i = 0; i < got.length; i++) {
        // Match each copy (ties in z can appear in different order; verify exact set parity within 1e-7)
        const match = ref.find((r) => dist(got[i].q, r.q) < 1e-6);
        assert.ok(match, `${sig} #${k} copy ${i}: missing matching point in direct BFS`);
        const dv = Math.hypot(got[i].v[0] - match.v[0], got[i].v[1] - match.v[1]);
        assert.ok(dv < 1e-6 * (1 + Math.hypot(match.v[0], match.v[1])), `${sig} #${k} copy ${i}: velocity mismatch ${dv}`);
      }
    }
  }
});

test('the seven-handle surface retains a domain across every length and twist control', () => {
  let largest = 0;
  const model = () => makeModel(parseSignature('ooooooo'));
  for (const id of Object.keys(model().st.cuts)) {
    for (const [set, values] of [[setLen, [0.6, 1.08, 1.22, 2.4, 4.1, 4.62, 5.4, 6.1, 7]], [setTw, [-.5, -.25, .25, .5]]]) {
      const m = model();
      for (const value of values) {
        set(m, id, value);
        const d = buildFluidDomain(m);
        assert.ok(d?.walls.length, 'lost the ground on cut ' + id + ' at ' + value);
        largest = Math.max(largest, d.walls.length);
      }
    }
  }
  assert.ok(largest > 48, 'exercise the larger wall block');
});

// ---- the piece of a closed surface is whole
// On seven handles the Jets left most of the rim bare below, with gray blocks in the soft disc (Hub #570, his ask of Thu 24 Dec 2026, 20:11: a pass over the full
// app for faults). The walk for the piece ended 8.2 away and left it open, and what no wall sends home has no ink. So it was with every surface
// larger than six handles, with most rings that have corners on both edges, and on four to six handles near the ends of a Length.
const PIECES = JSON.parse(readFileSync(new URL('./fixtures/fluid-pieces.json', import.meta.url), 'utf8'));
/**
 * What is wrong with the piece `d` of a closed surface, or '': a side on the rim or another area than the surface's, a wall twice, a far point that does not
 * come home; and, `walked`, an area that is off by the least place that the piece holds twice, or a wall whose partner is another than its own inverse says
 * (a piece that was found by products is less exact far out).
 */
function notWhole(d, walked = false) {
  const { walls } = d, near = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 - (u[2] - v[2]) ** 2, poly = clipKleinDomain(walls.map(({ g, w }, id) => ({ id, g, w })));
  if (!poly || !isCompactExactArea(poly, d.bend, walked ? 2e-6 : undefined)) return `${walls.length} walls do not close it`;
  for (const { w, gInv, flip } of walls) {
    if (walls.filter((v) => v.flip === flip && near(v.w, w) < 1e-3).length !== 1) return `a wall ${Math.acosh(w[2]).toFixed(2)} away twice`;
    if (walked && !walls.some((v) => v.flip === flip && near(v.w, [gInv[2], gInv[5], gInv[8]]) < 1e-6)) return `no partner of a wall ${Math.acosh(w[2]).toFixed(2)} away`;
  }
  // (no point of the piece is farther out than its corners; 9 away is past the rim of any picture)
  const most = Math.max(...poly.P.map(([x, y]) => 1 / Math.sqrt(1 - x * x - y * y)));
  for (let i = 0; i < 240; i++) {
    const t = (2 * Math.PI * (i + 0.5)) / 240, q = foldPoint(d, [Math.sinh(9) * Math.cos(t), Math.sinh(9) * Math.sin(t), Math.cosh(9)], 600).q;
    if (q[2] > most * (1 + 1e-3)) return `the way ${i} of 240 ends ${Math.acosh(q[2]).toFixed(2)} out`;
  }
  return '';
}

/** How many walls the piece of a surface without a mirror has, by Euler's count: each corner of it is met by three sides, but for a cone point. */
const eulersWalls = ({ H, X, orders }) => 12 * (H || 0) + 6 * (X || 0) + orders.reduce((n, p) => n + (p > 2 ? 4 : 3), -6);

test('the piece of a closed surface is whole: over the catalogue and typed names, those among them that were open until 25 December', () => {
  let closed = 0, counted = 0;
  const open = [...PIECES.open, 'oooooooo', 'ooooooo**', '*23*45', '*234*234', '*2222*2222', '3'.repeat(24)];
  for (const n of new Set([...Object.keys(PIECES.pieces), 'oooooo', ...open])) {
    const m = makeModel(parseSignature(n)), { st } = m;
    if (st.elementary || cusped(st) || st.F > 0 || st.halfFunnels > 0) continue;
    const d = baseFluidDomain(m);
    assert.ok(d && d.walls.length <= MAX_FLUID_WALLS, `${n}: it has a piece`);
    // (from nine handles on the whole piece has more walls than the block holds: the open one stays)
    if (d.bend > 2 * Math.PI * 15 + 1e-6 || /^o{8}[*][*]/.test(n)) { assert.ok(notWhole(d), `${n} is whole: take it off this line`); if (n === 'ooooooooo*22') assert.deepEqual([d.walls.length, d.domPants], [49, 15], 'as it was'); continue; }
    assert.equal(notWhole(d, open.includes(n)), '', n);
    // (to a thousandth of its area the piece of seven handles was whole with 74 walls: four small places were in it twice)
    if (open.includes(n) && !st.B) { assert.equal(d.walls.length, eulersWalls(st), `${n}: as many walls as it has to have`); counted++; }
    closed++;
  }
  assert.ok(closed > 170 && counted > 8, `${closed} closed surfaces, ${counted} of them counted`);
  assert.equal(baseFluidDomain(makeModel(parseSignature('ooooooo'))).walls.length, 78);
  // (a ring with four corners on each of its edges has walls more than 14 away. It has its piece without the last one, and a fifth of a degree of the rim is open, where it was 4.3 degrees)
  const { walls } = baseFluidDomain(makeModel(parseSignature('*2345*2345'))), N = 7200, bare = (a) => !walls.some(({ w }) => w[2] - Math.cos(a) * w[0] - Math.sin(a) * w[1] < 1);
  assert.ok(Array.from({ length: N }, (_, i) => bare((2 * Math.PI * (i + 0.5)) / N)).filter(Boolean).length < N / 1000, `${walls.length} walls`);
});

// Round which of two middles the piece of a large surface is laid decides how many of its jets stand where the picture opens. oooooo2 to oooooo9 open on their cone
// point, and round the middle on the other side the disc of oooooo9 was black but for its rim (found as this mend was read, Sat 26 Dec 2026).
test('the jets of a surface of six or seven handles stand near the middle of the picture as it opens, and the piece stays round one pair of pants wherever the picture is moved', () => {
  const least = { oooooo2: 5, oooooo3: 3, oooooo4: 2, oooooo5: 1, oooooo6: 1, oooooo7: 1, oooooo8: 1, oooooo9: 1, oooooo22: 4, 'oooooo*': 8, ooooooo: 8 };
  for (const [n, want] of Object.entries(least)) {
    const m = makeModel(parseSignature(n)), d = baseFluidDomain(m), P = picToPieceRaw(m, d), mid = foldPoint(d, [P[2], P[5], P[8]]).q, off = (q) => mid[2] * q[2] - mid[0] * q[0] - mid[1] * q[1];
    // (the nearest copy of a jet is in the piece, or two walls away at the most; 2.6 from the middle is 0.86 of the disc's radius)
    const near = buildJets(m, d).jets.filter(({ q }) => off(q) < Math.cosh(2.6) || d.walls.some(({ g }) => { const p = apply(g, q); return off(p) < Math.cosh(2.6) || d.walls.some((v) => off(apply(v.g, p)) < Math.cosh(2.6)); }));
    assert.ok(near.length >= want, `${n}: ${near.length} jets near the middle, round ${d.domPants}`);
    // (as a hand moves the picture on, it is told from another pair of pants: that is not what the middle goes by)
    const roots = new Set([m.st.root]);
    for (const [x, y] of [[0.7, 0.2], [0.1, -0.8], [-0.75, 0.1], [-0.3, 0.7]]) for (let i = 0; i < 3; i++) { pan(m, [-x, -y], [x, y]); settle(m); roots.add(m.st.root); }
    const e = baseFluidDomain(m);
    assert.deepEqual([e.domPants, e.C0, e.walls.length], [d.domPants, d.C0, d.walls.length], `${n}, moved`);
    assert.ok(roots.size > 2, `${n}: told from ${[...roots]}`);
  }
});

test('and it stays whole at the ends of every Length and Twist of four, six and seven handles', () => {
  // (but for seven handles with one of three inner cuts under 1: there a wall stands more than 14 away. Of twelve cross-caps with one neck so narrow the
  //  walk does not come to its end, and the piece is the one before, whole to a thousandth)
  { const m = makeModel(parseSignature('x'.repeat(12))); setLen(m, '21', 0.6); assert.equal(notWhole(baseFluidDomain(m)), ''); }
  // (a mirror 14 away is told for one by the parity of its tile: its matrix has no digits left for a determinant. All walls of 7∗23456 that are their own partners are mirrors)
  { const m = makeModel(parseSignature('7*23456')); setLen(m, '3', 0.7); const own = baseFluidDomain(m).walls.filter(({ w, gInv }) => Math.hypot(gInv[2] - w[0], gInv[5] - w[1]) < 1e-6 * w[2]); assert.ok(own.length === 5 && own.at(-1).w[2] > Math.cosh(13.5) && own.every((x) => x.flip), `${own.map((x) => `${Math.acosh(x.w[2]).toFixed(1)} ${x.flip}`)}`); }
  for (const [n, few, least] of [['oooo', 1, 0.6], ['oooooo', 3, 0.6], ['ooooooo', 3, 1]]) for (const [set, values] of [[setLen, [least, 1.4, 2.6, 4.6, 6.4]], [setTw, [-0.4, 0.25]]]) {
    const ids = Object.keys(makeModel(parseSignature(n)).st.cuts);
    for (let k = 0; k < ids.length; k += few) for (const value of values) {
      const m = makeModel(parseSignature(n)); set(m, ids[k], value);
      assert.equal(notWhole(baseFluidDomain(m)), '', `${n}, cut ${ids[k]} at ${value}`);
    }
  }
});

// (`QUEUE.md`, item 23, had it from Sun 13 to Tue 29 Dec 2026 that the folding painter gives the two corners of ∗22∗ each other's colors, so that they change where the other painter takes over in a zoom. The page of that Sunday, 04:17, does not
//  do so, nor any since that was asked: 44 surfaces in the Voronoi and the Pebbles, on the disc and on Klein's chart, changed no cell by more than their lines' width. This is what holds it)
test('the piece that the folding painter bakes has each corner and each cone point where the plane has it: on every surface with two mirrors or two corners, with its sliders moved', () => {
  const nearest = (list, p) => list.reduce((best, c) => { const d = c.port && !c.corner ? Infinity : dist(c.p, p); return d < best.d ? { f: c.f, d } : best; }, { f: -1, d: Infinity }), rand = rng(23);
  let surfaces = 0, places = 0;
  for (const sig of [...FAMOUS.entries.map((e) => e.ascii || e.id), '*22**', '*22*22', '*23*23', '*22*33', 'o*22', '*222*', '2*22*', '*33*', '*24*', '*32*', '*2223*', 'x*22', '*22*234']) {
    let m = null;
    try { m = makeModel(parseSignature(sig)); } catch { continue; }
    if (m.kind !== 'H' || !((m.st.B || 0) > 1 || (m.st.corners || []).length > 1)) continue;
    for (const c of cutsOf(m)) if (c.len) { setLen(m, c.id, c.len * (0.8 + 0.6 * rand())); if (c.tw !== undefined) setTw(m, c.id, 0.6 * rand() - 0.3); }
    const base = baseFluidDomain(m), P = picToDomMatrix(m, base).M, feats = featuresOf(m);
    const plane = sceneByFeature(scene(m, 4.4, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), []).cones, cell = discCell({ model: m, W: 1180, H: 820, collar: [], marks: true }, base, 1024, false, 1).cones;
    surfaces++;
    for (let i = 0; i < 40; i++) {
      const r = 1.6 * Math.sqrt((i + 0.5) / 40), a = 2.399963 * i, x = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)], want = nearest(plane, x), got = nearest(cell, foldPoint(base, apply(P, x)).q);
      if (!(want.d < 2)) continue;
      assert.ok(want.f === got.f && Math.abs(want.d - got.d) < 1e-3, `${sig}: at place ${i} the feature ${want.f} is ${want.d.toFixed(3)} away, and in the piece ${got.f} is ${got.d.toFixed(3)}`);
      places++;
    }
  }
  assert.ok(surfaces > 35 && places > 1000, `${surfaces} surfaces, ${places} places`);
});

// The walk for the whole piece asks this of some 25,000 tiles at each step of a slider. With a look at each of the 78 corners it was half of what seven handles took there, and a Length was dragged with a jerk (found as the pass was read, Sat 26 Dec 2026).
test('whether a tile may still cut the piece is told by a few of its corners, as it is by all of them', () => {
  for (const [n, most] of [['ooooooo', 9], ['oooooo22', 9], ['*345*345', 9], ['23456789', 9], ['ooooo', 9]]) {
    const { P } = clipKleinDomain(baseFluidDomain(makeModel(parseSignature(n))).walls);
    let seed = 7, looks = 0, tiles = 0, may = 0, at = 0, far = 3;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const slack of [1.5, 4, 30]) {
      const near = { corners: new Proxy(P, { get: (t, k) => { if (k !== 'length') looks++; return t[k]; } }), slack };
      // (from each tile to one beside it, as the walk goes, and now and then to one anywhere)
      for (let i = 0; i < 4000; i++, tiles++) {
        at += i % 40 ? 0.3 * (next() - 0.5) : 2 * Math.PI * next(); far = Math.min(14, Math.max(0.1, far + 1.2 * (next() - 0.5)));
        const c = [Math.sinh(far) * Math.cos(at), Math.sinh(far) * Math.sin(at), Math.cosh(far)], byAll = P.some(([x, y]) => c[2] - x * c[0] - y * c[1] <= slack);
        assert.equal(mayCut(near, c), byAll, `${n}, ${far.toFixed(2)} away at ${at.toFixed(3)}, slack ${slack}`); may += byAll;
      }
    }
    assert.ok(may > 1000 && may < tiles - 1000, `${n}: ${may} of ${tiles} may`);
    assert.ok(looks / 2 / tiles < most, `${n}: ${(looks / 2 / tiles).toFixed(1)} looks a tile, of ${P.length} corners`);
  }
});

test('a piece that was whole before is the very piece that it was, for the offsets of a link hang on its walls and on where it stands', () => {
  for (const [n, was] of Object.entries(PIECES.pieces)) {
    const d = baseFluidDomain(makeModel(parseSignature(n))), s = [0, 0, 0];
    for (const { w } of d.walls) if (w[2] < 40) for (let i = 0; i < 3; i++) s[i] += w[i];
    assert.deepEqual([d.walls.length, d.domPants], was.slice(0, 2), `${n}: its walls, and the pair of pants it is laid round`);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(s[i] - was[2 + i]) < 1e-7 * (1 + Math.abs(was[4])), `${n}: where its walls stand (${s[i]} for ${was[2 + i]})`);
  }
  // (o67 with a cut at 0.71: the walk left a side of its polygon open, and the walls with their partners were whole all the same. Found anew by the farther walk it would have had two of them the other way round; since Wed 30 Dec 2026 either walk has them in this
  // order, as every browser does: fluid-domain-poly.js, nearestFirst)
  const m = makeModel(parseSignature('o67')); setLen(m, '2', 0.71);
  const { walls } = baseFluidDomain(m), ways = walls.map(({ w }) => +Math.atan2(w[1], w[0]).toFixed(2));
  assert.deepEqual([ways.slice(4, 6), notWhole({ walls, bend: baseFluidDomain(m).bend })], [[2.98, -1.66], ''], `${ways}`);
});

test('fluidSubstepsForQueue and buildSubstepSplatQueue: substep fast narrow corner/cone jets at 60 Hz without doubling wells or sparks', () => {
  for (const sig of ['*248', '*238', '*237', '*288']) {
    const m = makeModel(parseSignature(sig));
    const d = buildFluidDomain(m);
    const set = buildJets(m, d);
    const q = jetPackets(set, 1.0, 1 / 60);
    assert.equal(fluidSubstepsForQueue(q, d, 1 / 60), 2, `${sig}: fast narrow jets trigger 2 substeps at 60 Hz`);
    assert.equal(fluidSubstepsForQueue(q, d, 1 / 120), 1, `${sig}: 120 Hz step stays single-step`);

    const first = buildSubstepSplatQueue(q, 0.5, false);
    const last = buildSubstepSplatQueue(q, 0.5, true);
    assert.equal(last.length, q.length, `${sig}: final substep retains wells and jets`);
    const wells = q.filter((p) => p.inkOnly).length;
    assert.equal(first.length, q.length - wells, `${sig}: first substep omits inkOnly wells`);
    for (let i = 0; i < q.length; i++) {
      if (q[i].inkOnly) continue;
      const origCp = q[i].copies[0];
      const scaledCp = last[i].copies[0];
      assert.ok(Math.abs(scaledCp.v[0] - origCp.v[0] * 0.5) < 1e-12);
      assert.ok(Math.abs(scaledCp.v[1] - origCp.v[1] * 0.5) < 1e-12);
    }
    for (const p of first) assert.ok(!p.sparks, `${sig}: first substep does not spawn sparks`);
  }

  // (the streams about a cone point are as wide as any other since Sat 26 Dec 2026)
  for (const sig of ['248', '237', '336', '23∞', '24∞', '33∞', '3333', '2222', '333']) {
    const m = makeModel(parseSignature(sig));
    const d = buildFluidDomain(m);
    const set = buildJets(m, d);
    const q = jetPackets(set, 1.0, 1 / 60);
    assert.equal(fluidSubstepsForQueue(q, d, 1 / 60), 1, `${sig}: wider/slower orbifold stays single-step`);
  }

  const fakeWells = [{ kind: 'H', inkOnly: true, radius: 0.01, copies: [{ q: [0, 0, 1], v: [5, 0] }] }];
  const domH = buildFluidDomain(makeModel(parseSignature('3333')));
  assert.equal(fluidSubstepsForQueue(fakeWells, domH, 1 / 60), 1, 'inkOnly wells never trigger substepping');
  const fakeS = { kind: 'S', inkOnly: false, radius: 0.01, copies: [{ p: [0, 0, 1], v: [1, 0, 0] }] };
  const sSub1 = buildSubstepSplatQueue([fakeS], 0.5, false);
  assert.deepEqual(sSub1[0].copies[0].v, [0.5, 0, 0], '3D sphere copy velocities scale uniformly');
});

test('all seven friezes on conformal ring choose closed copy counts for Time+Color and wrap splats seamlessly across theta = +-pi', () => {
  const cases = [
    ['ii', 'c3.1_t5.1', 15],
    ['ix', 'c3.1', 3],
    ['i*', 'c3.0.1_t5.0.1', 15],
    ['i*', 'c4.0.1_t4.0.1', 4],
    ['*ii', 'p3.102.021', 3],
    ['22i', 'p3.102.021', 3],
    ['2*i', 'p3.102.021', 3],
    ['*22i', 'p3.021.102.012_t2.0.0.1', 3],
  ];
  try {
    for (const [sig, tcText, expectedPeriod] of cases) {
      tcClear();
      const m = makeModel(parseSignature(sig));
      tcSet({ ...tcParse(tcText), sig: tcSigOf(m) });
      const d = buildFluidDomain(m);
      const period = ringPeriodOf(d);
      assert.equal(period, expectedPeriod, `${sig} ${tcText} lattice period`);
      const copies = ringCopies(period);
      assert.equal(copies % period, 0, `${sig} ${tcText} copies=${copies} divides period=${period}`);
      const geom = euclidChartGeom('ring', 800, 600, { subtype: 'frieze', ringPeriod: period });
      const meter = createRingWrapMeter();
      meter.frame({ t: 0, domain: d, geom, width: 800, height: 600, view: m.st.view, inspect: true });
      const snap = meter.snapshot();
      assert.equal(snap.copies, copies, `${sig} ${tcText} meter copies`);
      assert.equal(snap.period, period, `${sig} ${tcText} meter period`);
      assert.equal(snap.shift, 0, `${sig} ${tcText} zero color shift at seam`);
      assert.equal(snap.moved, 0, `${sig} ${tcText} zero time shift at seam`);
      assert.equal(ringWrapConflict(snap), false, `${sig} ${tcText} no ring-wrap conflict`);

      // Stroke crossing 6 o'clock seam (from theta = pi - 0.03 to -pi + 0.03) must wrap modulo 2*copies, not 16.
      const p0 = projectEuclid(geom, [copies - 0.1, 0]);
      const p1 = projectEuclid(geom, [-copies + 0.1, 0]);
      const fromPt = { z: [copies - 0.1, 0], p: [copies - 0.1, 0, 1], px: [p0[0], p0[1]] };
      const toPt = { z: [-copies + 0.1, 0], p: [-copies + 0.1, 0, 1], px: [p1[0], p1[1]] };
      const splats = strokeSplats(m, d, fromPt, toPt, { chart: 'ring', euclidGeom: geom });
      assert.ok(splats.length >= 1 && splats.length <= 6, `${sig} ${tcText} seam-crossing stroke stays short (${splats.length} steps)`);
    }
  } finally {
    tcClear();
  }
});
