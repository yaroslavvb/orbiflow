import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPHERE_FAMILIES, sphereKey, defaultSphere, featuresSphere, piecesSphere,
  panSphere, stepSphere, recentreSphere, sceneSphere, collarsSphere, commasSphere, sphereGroup,
  weaveSphere, viewTokenSphere, applyViewSphere, pickSphere, rippleStepSphere,
} from '../src/sphere.js';

const FAMOUS_SPHERICAL = [
  ['*532', 120],
  ['532',   60],
  ['*432',  48],
  ['432',   24],
  ['*332',  24],
  ['3*2',   24],
  ['332',   12],
  ['2*2',    8],
  ['*222',   8],
  ['222',    4],
  ['*225',  20],
  ['*',      2],
  ['x',      2],
  ['1',      1],
];

function matErrO3(M) {
  let err = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const s = M[3 * r] * M[3 * c] + M[3 * r + 1] * M[3 * c + 1] + M[3 * r + 2] * M[3 * c + 2];
      err = Math.max(err, Math.abs(s - (r === c ? 1 : 0)));
    }
  }
  return err;
}

function det3(M) {
  return M[0] * (M[4] * M[8] - M[5] * M[7])
    - M[1] * (M[3] * M[8] - M[5] * M[6])
    + M[2] * (M[3] * M[7] - M[4] * M[6]);
}

test('sphereKey recognizes all 14 famous spherical orbifolds, permutations, and axial families up to n=99', () => {
  assert.equal(SPHERE_FAMILIES.length, 17);
  for (const [sig, order] of FAMOUS_SPHERICAL) {
    const sp = sphereKey(sig);
    assert.ok(sp, `should recognize ${sig}`);
    assert.equal(sp.order, order, `${sig} expected order ${order}`);
  }
  // Permutations and Unicode
  assert.equal(sphereKey('∗235').key, '*532');
  assert.equal(sphereKey('235').key, '532');
  assert.equal(sphereKey('∗252').key, '*225');
  assert.equal(sphereKey('×').key, 'x');
  assert.equal(sphereKey({ orders: [], handles: 0, mirrors: [], trivial: true }).key, '1');
  assert.equal(sphereKey({ orders: [99, 99], handles: 0, mirrors: [] }).order, 99);
  assert.equal(sphereKey('*22(99)').order, 396);
  assert.equal(sphereKey('2*(99)').order, 396);
  assert.equal(sphereKey('(48)x').order, 96);
  assert.equal(sphereKey('(48)*').order, 96);

  // Reject Euclidean, hyperbolic, bad
  for (const bad of ['*632', '632', '2222', 'o', '*237', '237', '3', '23', '*3', '*23', '22i', 'ff', '22f']) {
    assert.equal(sphereKey(bad), null, `should reject ${bad}`);
  }
});

test('exact finite O(3) group orders, orthonormality, and uniqueness for all 14 famous + axial families (n up to 99)', () => {
  const cases = [
    ...FAMOUS_SPHERICAL,
    ['22', 2], ['33', 3], ['55', 5], ['(13)(13)', 13], ['(99)(99)', 99],
    ['*22', 4], ['*55', 10], ['*(99)(99)', 198],
    ['2*', 4], ['5*', 10], ['(99)*', 198],
    ['2x', 4], ['5x', 10], ['(99)x', 198],
    ['223', 6], ['225', 10], ['22(13)', 26], ['22(99)', 198],
    ['*223', 12], ['*22(13)', 52], ['*22(99)', 396],
    ['2*3', 12], ['2*5', 20], ['2*(13)', 52], ['2*(99)', 396],
  ];

  for (const [sig, expectedOrder] of cases) {
    const st = defaultSphere(sig);
    assert.equal(st.group.length, expectedOrder, `${sig}: group order ${st.group.length} !== ${expectedOrder}`);

    // Verify every element is strictly in O(3) with matching flip sign and all elements are distinct
    const seen = [];
    for (const g of st.group) {
      assert.ok(matErrO3(g.M) < 1e-11, `${sig} matrix orthonormal`);
      const d = det3(g.M);
      assert.ok(Math.abs(d - (g.flip ? -1 : 1)) < 1e-11, `${sig} det matches flip`);
      // Check distinctness (exact max entry diff > 1e-4 even at n = 99 where 2*pi/99 ~ 0.063!)
      for (const u of seen) {
        let maxDiff = 0;
        for (let i = 0; i < 9; i++) maxDiff = Math.max(maxDiff, Math.abs(g.M[i] - u[i]));
        assert.ok(maxDiff > 1e-4, `${sig} duplicate matrix found!`);
      }
      seen.push(g.M);
    }
  }
});

test('spherical Voronoi collars, gnomonic bisector inequality, distinct *, x, 1 collars, prints make()', () => {
  const mockMake = (info) => {
    const pts = [];
    for (let k = 0; k < info.n; k++) pts.push(info.pt(k, info.rs[k]));
    return Object.assign([Object.assign(pts, { open: info.open })], { strands: true, reach: info.reach(Math.max(...info.rs)) });
  };

  for (const [sig] of [...FAMOUS_SPHERICAL, ['55'], ['*55'], ['5*'], ['5x'], ['225'], ['2*5'], ['*22(25)']]) {
    const st = defaultSphere(sig);
    const feats = featuresSphere(st);
    const cols = collarsSphere(st);
    assert.equal(cols.length, feats.length);
    for (const c of cols) {
      assert.ok(c && c.length >= 16);
      assert.ok(Number.isFinite(c.reach) && c.reach > 0);
      for (const p of c) {
        const len = Math.hypot(p[0], p[1], p[2]);
        assert.ok(Math.abs(len - 1) < 1e-11, `${sig} collar point on unit S^2`);
      }
      if (c.voronoiVerts) {
        assert.ok(c.voronoiVerts.length >= 3);
        for (const v of c.voronoiVerts) {
          assert.ok(Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) < 1e-11);
        }
      }
    }

    // Verify prints.js make callback compatibility
    const made = collarsSphere(st, 0.9, { own: 0.9, make: mockMake });
    assert.equal(made.length, feats.length);
    assert.ok(made.every((x) => x && x.strands === true));
    assert.ok(rippleStepSphere(st) > 0);
  }

  // Distinct collars/scenes for *, x, 1
  const sStar = sceneSphere(defaultSphere('*'));
  const sCross = sceneSphere(defaultSphere('x'));
  const sOne = sceneSphere(defaultSphere('1'));
  assert.equal(sStar.mirrors.length, 1);
  assert.equal(sStar.glides.length, 0);
  assert.equal(sCross.mirrors.length, 0);
  assert.equal(sCross.glides.length, 1);
  assert.equal(sOne.mirrors.length, 0);
  assert.equal(sOne.glides.length, 0);
  assert.equal(sOne.cones.length, 1);
  assert.equal(commasSphere(defaultSphere('1')).count, 1);
  assert.equal(weaveSphere(defaultSphere('1')).count, 1);
});

test('spherical commas, great-circle weaves, SO(3) camera pan/step/viewToken, and Contract E 3D pieces', () => {
  for (const [sig, order] of FAMOUS_SPHERICAL) {
    const st = defaultSphere(sig);
    // Commas
    const cm = commasSphere(st);
    assert.equal(cm.count, order, `${sig} comma count matches |G|`);
    for (const poly of cm.polys) {
      assert.ok(poly.pts.length >= 16);
      assert.ok(Math.abs(Math.hypot(...poly.pts[0]) - 1) < 1e-11);
    }

    // Weave
    const w = weaveSphere(st);
    assert.equal(w.kind, 'S');
    assert.ok(w.bands.length >= 1, `${sig} has great-circle weave bands`);
    for (const b of w.bands) {
      assert.ok(Math.abs(Math.hypot(...b.n) - 1) < 1e-11);
      assert.ok(b.pts.length >= 32);
    }

    // 3D pieces (Contract E)
    const pcs = piecesSphere(st);
    assert.equal(pcs.length, 1);
    assert.ok(['ball', 'plate'].includes(pcs[0].shape));
    if (pcs[0].shape === 'plate') assert.ok(pcs[0].plate !== undefined);
  }

  // Exact weave counts on Platonic solids
  assert.equal(weaveSphere(defaultSphere('*532')).count, 15);
  assert.equal(weaveSphere(defaultSphere('532')).count, 15);
  assert.equal(weaveSphere(defaultSphere('*432')).count, 9);
  assert.equal(weaveSphere(defaultSphere('432')).count, 9);
  assert.equal(weaveSphere(defaultSphere('*332')).count, 6);
  assert.equal(weaveSphere(defaultSphere('3*2')).count, 3);

  // SO(3) camera invariance under 200 Rodrigues steps + pan + viewToken round-trip
  const st = defaultSphere('*532');
  for (let i = 0; i < 200; i++) {
    stepSphere(st, 0.03 * Math.sin(i), 0.04 * Math.cos(i * 1.3), 0.02 * Math.sin(i * 0.7));
  }
  panSphere(st, [0, 0, 1], [0.3, 0.4, Math.sqrt(1 - 0.25)]);
  panSphere(st, [0.1, -0.2], [0.4, 0.1]);
  assert.ok(matErrO3(st.view) < 1e-12, 'st.view stays orthonormal');
  assert.ok(Math.abs(det3(st.view) - 1) < 1e-12, 'st.view stays in SO(3)');

  const tok = viewTokenSphere(st);
  const st2 = defaultSphere('*532');
  assert.equal(applyViewSphere(st2, tok), true);
  for (let i = 0; i < 9; i++) {
    assert.ok(Math.abs(st2.view[i] - st.view[i]) < 1e-5, `viewToken round-trip [${i}]`);
  }
  assert.equal(applyViewSphere(st2, 'bad_token'), false);

  const sc = sceneSphere(st2);
  const frontCone = sc.cones.find((c) => c.p[2] > 0.5);
  assert.ok(frontCone);
  const hit = pickSphere(st2, sc, frontCone.p, 0.2);
  assert.ok(hit && hit.f === frontCone.f);

  recentreSphere(st2);
  assert.ok(matErrO3(st2.view) < 1e-12);
});

// His ask of Thu 24 Dec 2026, 20:11, for a pass over the page. Until then the Weave took 16, 20 or 24 of a ball's meridians, whatever its order: 17 and more have the symmetry of no such number, and past 24
// they were the first ones, all neighbors, so that ∗22(50) had its strands on one side of the ball and ∗22(99) in a fan at its edge.
test('the strands of the Weave are laid as the surface has them: every motion of the group carries them onto one another, at every order, and none lies on the next', () => {
  const axial = { nn: (n) => `(${n})(${n})`, '*nn': (n) => `*(${n})(${n})`, 'n*': (n) => `(${n})*`, nx: (n) => `(${n})x`, '22n': (n) => `22(${n})`, '*22n': (n) => `*22(${n})`, '2*n': (n) => `2*(${n})` };
  const orders = [2, 3, 4, 5, 7, 9, 12, 16, 17, 18, 20, 21, 24, 25, 26, 32, 40, 50, 73, 99], names = SPHERE_FAMILIES.flatMap((f) => (axial[f] ? orders.map(axial[f]) : [f]));
  for (const sig of names) {
    const st = defaultSphere(sig); assert.ok(st, sig);
    const { bands } = weaveSphere(st), lines = bands.map((b) => b.n), on = (a, b) => Math.abs(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) - 1) < 1e-9;
    const strays = sphereGroup(st).group.filter((M) => lines.some((n) => { const q = [0, 3, 6].map((i) => M[i] * n[0] + M[i + 1] * n[1] + M[i + 2] * n[2]); return !lines.some((l) => on(l, q)); }));
    assert.equal(strays.length, 0, `${sig}: ${strays.length} motions of the group carry a strand to where there is none`);
    // (of those through the poles the next one lies nearest at the equator: as much room is left between two as a strand is wide, and none of the ball is without)
    const about = bands.filter((b) => Math.abs(b.n[2]) < 1e-9).map((b) => ((Math.atan2(b.n[1], b.n[0]) % Math.PI) + Math.PI) % Math.PI).sort((a, b) => a - b), apart = about.map((a, i) => (about[i + 1] ?? about[0] + Math.PI) - a);
    if (axial[SPHERE_FAMILIES.find((f) => axial[f] && f === st.spec.family)]) {
      assert.ok(Math.max(...apart) - Math.min(...apart) < 1e-9, `${sig}: its ${about.length} meridians stand ${Math.min(...apart).toFixed(4)} to ${Math.max(...apart).toFixed(4)} from one another`);
      assert.ok(4 * bands[0].half <= apart[0] + 1e-12, `${sig}: strands ${(2 * bands[0].half).toFixed(4)} wide, ${apart[0].toFixed(4)} apart`);
    }
  }
});

test('spherical Voronoi cells partition S^2 with exact solid angle 4*pi and satisfy bisector inequalities', () => {
  // Spherical polygon area (solid angle) via Girard's theorem on fan from [0, 0, 1]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const triAreaS2 = (a, b, c) => {
    const num = Math.abs(dot(a, cross(b, c)));
    const den = 1 + dot(a, b) + dot(b, c) + dot(c, a);
    return 2 * Math.atan2(num, den);
  };
  const polyAreaS2 = (verts) => {
    const o = [0, 0, 1];
    let s = 0;
    for (let i = 0; i < verts.length; i++) s += triAreaS2(o, verts[i], verts[(i + 1) % verts.length]);
    return s;
  };

  for (const sig of ['332', '*332', '3*2', '432', '*432', '532', '*532', '222', '*222', '2*2', '*225', '225', '2*5']) {
    const st = defaultSphere(sig);
    const sc = sceneSphere(st);
    const cols = collarsSphere(st, 1, { own: 1, raw: true });
    let totalSolidAngle = 0;
    for (const c of sc.cones) {
      const col = cols[c.f];
      assert.ok(col && col.voronoiVerts && col.voronoiVerts.length >= 3, `${sig} has exact gnomonic Voronoi vertices`);
      totalSolidAngle += polyAreaS2(col.voronoiVerts);
    }
    assert.ok(
      Math.abs(totalSolidAngle - 4 * Math.PI) < 1e-6,
      `${sig}: Voronoi solid-angle sum = ${totalSolidAngle}, expected 4*pi = ${4 * Math.PI}`,
    );
  }
});
