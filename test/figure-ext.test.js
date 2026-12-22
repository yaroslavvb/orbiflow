import test from 'node:test';
import assert from 'node:assert/strict';
import { build, retarget, mix, layoutToken, layoutFrom } from '../src/figure-layout.js';
import { planCut, planJoin } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { bodyR, rhoOf, crossOf } from '../src/figure-sizes.js';
import { V } from '../src/figure-homes.js';
import { MAXE } from '../src/gl3.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { patchOf, linkOf, sayStart, sayZip, sayDone, whatOf, countsFor } from '../src/zipword.js';
import { piecesOf, layoutOf, centreOf, sayPieces, sayJoin, whatJoin } from '../src/zippieces.js';
import { stepsOf } from '../src/zipview.js';
import { census, fromWords, nameOf as tidyOf, zip } from '../src/vendor/zipper/zipper/engine.js';

const deg = (a, b) => (Math.atan2(Math.hypot(...V.cross(a, b)), V.dot(a, b)) * 180) / Math.PI;
const len3 = (p) => Math.hypot(p[0], p[1], p[2]);
const finiteVec = (v) => Array.isArray(v) && v.every((x) => Number.isFinite(x));

/** Assert that a pose has finite centre, positive radius, and finite piece coordinates. */
function assertFinitePose(P, label) {
  assert.ok(finiteVec(P.centre), `${label}: finite centre`);
  assert.ok(Number.isFinite(P.radius) && P.radius > 0.2 && P.radius < 30, `${label}: valid radius (${P.radius})`);
  assert.ok(P.pieces.length >= 1, `${label}: at least one piece`);
  for (const p of P.pieces) {
    assert.ok(finiteVec(p.c) && Number.isFinite(p.R) && p.R > 0, `${label}: piece finite`);
    for (const e of p.ends || []) {
      assert.ok(finiteVec(e.dir), `${label}: end ${e.key} finite dir`);
      if (e.kind === 'spike') assert.ok(finiteVec(e.tip), `${label}: spike tip finite`);
      if (e.kind === 'cross') assert.ok(finiteVec(e.rimC) && finiteVec(e.top) && Number.isFinite(e.rc + e.thB + e.H + e.k), `${label}: cross finite`);
    }
    if (p.plate) {
      assert.ok(p.plate.contour.length >= 3, `${label}: plate contour`);
      for (const q of p.plate.contour) assert.ok(Number.isFinite(q.u) && Number.isFinite(q.v), `${label}: contour finite`);
      for (const cp of p.plate.cornerPts) assert.ok(finiteVec(cp.p) && Number.isFinite(cp.angle), `${label}: corner finite`);
      for (const ic of p.plate.interiorCones) assert.ok(finiteVec(ic.base) && finiteVec(ic.tip) && finiteVec(ic.dir), `${label}: interior cone finite`);
      for (const arc of p.plate.arcs) {
        assert.ok(arc.pts.length >= 2, `${label}: arc points`);
        for (const pt of arc.pts) assert.ok(finiteVec(pt), `${label}: arc pt finite`);
      }
    }
    if (p.tube) {
      assert.ok(Number.isFinite(p.tube.waistR) && p.tube.waistR > 0 && Number.isFinite(p.tube.halfH) && p.tube.halfH > 0, `${label}: tube dims finite`);
      for (const ic of p.tube.cones) assert.ok(finiteVec(ic.base) && finiteVec(ic.tip), `${label}: tube cone finite`);
    }
  }
}

/** Assert that buildExtendedMesh produces non-empty, finite, unit-normal, in-bounds triangles. */
function assertValidMesh(P, label, deco = {}) {
  const { verts, idx, beads } = buildExtendedMesh(P, deco);
  const nv = verts.length / 12;
  assert.ok(nv > 0, `${label}: emits vertices`);
  assert.ok(idx.length > 0 && idx.length % 3 === 0, `${label}: emits triangles`);
  for (let i = 0; i < verts.length; i++) assert.ok(Number.isFinite(verts[i]), `${label}: vert[${i}] finite`);
  for (let v = 0; v < nv; v++) {
    const o = v * 12, nl = Math.hypot(verts[o + 3], verts[o + 4], verts[o + 5]);
    assert.ok(nl > 0.98 && nl < 1.02, `${label}: unit normal at v=${v} (len=${nl})`);
  }
  for (let i = 0; i < idx.length; i++) assert.ok(idx[i] >= 0 && idx[i] < nv, `${label}: index in range`);
  for (const b of beads) assert.ok(finiteVec(b.c) && Number.isFinite(b.r) && b.r > 0, `${label}: bead finite`);
  return { nv, nt: idx.length / 3, beads };
}

// ---------------------------------------------------------------------------------------------------------------
// 1. High-genus / low-end ball capacity (0, 1, 2, 11, 14 ooooooo, 24 ends)

test('MAXE is bumped to 48 and low-end balls (0, 1, 2 ends) build cleanly', () => {
  assert.equal(MAXE, 48);
  // 0 ends: bare sphere '1'
  const v0 = { orders: [], pieces: [{ ends: [] }], cuts: [] };
  const P0 = pose(build(v0), v0);
  assertFinitePose(P0, 'bare sphere 1');
  assert.equal(P0.pieces[0].ends.length, 0);
  assert.equal(P0.pieces[0].R, bodyR(0));
  assert.equal(layoutToken(build(v0), () => ''), '');

  // 1 end: teardrop '3' and cusp '∞'
  for (const ord of [3, 5, Infinity]) {
    const v1 = { orders: [ord], pieces: [{ ends: [{ f: 0 }] }], cuts: [] };
    const P1 = pose(build(v1), v1);
    assertFinitePose(P1, `teardrop ${ord}`);
    assert.equal(P1.pieces[0].ends.length, 1);
    assert.ok(P1.pieces[0].ends[0].dir[2] > 0.999, 'single spike stands upright');
  }

  // 2 ends: spindle '23' and '55'
  for (const orders of [[2, 3], [5, 5], [3, Infinity]]) {
    const v2 = { orders, pieces: [{ ends: [{ f: 0 }, { f: 1 }] }], cuts: [] };
    const P2 = pose(build(v2), v2);
    assertFinitePose(P2, `spindle ${orders.join('')}`);
    assert.equal(P2.pieces[0].ends.length, 2);
    assert.ok(Math.abs(deg(P2.pieces[0].ends[0].dir, P2.pieces[0].ends[1].dir) - 180) < 1e-6, 'spindle spikes at opposite poles');
  }

  // 2 ends: flat torus 'o' (1 handle = 2 ports arching over the top of the ball)
  const vo = (len, tw = 0) => ({ orders: [], pieces: [{ ends: [{ c: 1, s: 0 }, { c: 1, s: 1 }] }], cuts: [{ id: 1, len, tw, o: 0 }] });
  let Lo = build(vo(Math.SQRT2, 0));
  for (const len of [0.8, Math.SQRT2, 3.0, 5.0]) {
    const v = vo(len, 0.25);
    Lo = retarget(Lo, v);
    const Po = pose(Lo, v);
    assertFinitePose(Po, `torus o len=${len}`);
    assert.equal(Po.tubes.length, 1);
    const [e0, e1] = Po.pieces[0].ends;
    const sep = deg(e0.dir, e1.dir);
    assert.ok(sep > (e0.thB + e1.thB) * (180 / Math.PI) + 4.9, `torus o ports separated (${sep.toFixed(1)} deg)`);
    assert.ok(sep < 160, 'torus o ports arch over top rather than antipodal');
    // Handle tube stays clear of the ball surface
    const R = Po.pieces[0].R;
    for (const q of Po.tubes[0].path) assert.ok(len3(q) > R + 0.05, `torus o handle clears ball at len=${len}`);
  }
});

test('high-genus balls (>10 ends: 11, 14 ooooooo, 24 ends) stagger on two latitudes with zero hole overlap', () => {
  const footDeg = (e) => ((e.kind === 'spike' ? e.th0 : e.thB) * 180) / Math.PI;
  // Genus 7 (ooooooo): 7 handles = 14 handle ports
  const makeGenus = (g, len) => {
    const ends = [], cuts = [];
    for (let i = 0; i < g; i++) {
      ends.push({ c: i + 1, s: 0 }, { c: i + 1, s: 1 });
      cuts.push({ id: i + 1, len, tw: 0, o: i });
    }
    return { orders: [], pieces: [{ ends }], cuts };
  };
  for (const [g, len] of [[7, 2.4], [7, 6.5], [12, 2.4], [12, 5.5]]) {
    const view = makeGenus(g, len);
    const L = build(view), P = pose(L, view);
    assertFinitePose(P, `genus-${g} len=${len}`);
    const p = P.pieces[0];
    assert.equal(p.ends.length, 2 * g);
    assert.equal(P.tubes.length, g);
    // Staggered across two latitudes (both +y and -y populated)
    assert.ok(p.ends.some((e) => e.dir[1] > 0.25) && p.ends.some((e) => e.dir[1] < -0.25), `genus-${g} staggered in latitude`);
    // Pairwise foot clearance >= PAD (5 deg, tolerate 4.9)
    for (let i = 0; i < p.ends.length; i++) {
      for (let j = i + 1; j < p.ends.length; j++) {
        const gap = deg(p.ends[i].dir, p.ends[j].dir) - footDeg(p.ends[i]) - footDeg(p.ends[j]);
        assert.ok(gap > 4.9, `genus-${g} len=${len}: ports ${i} and ${j} gap=${gap.toFixed(2)} deg`);
      }
    }
    // Every handle tube path is finite and clears the ball
    for (const t of P.tubes) {
      assert.equal(t.path.length, 49);
      for (const q of t.path) {
        assert.ok(finiteVec(q), `genus-${g} tube pt finite`);
        assert.ok(len3(q) > p.R - 1e-6, `genus-${g} tube clears ball`);
      }
    }
  }
  // Odd >10 ends (11 spikes) and large 18..24-cone orbifolds keep generous visible sphere body between cone holes
  const v11 = { orders: Array(11).fill(3), pieces: [{ ends: Array.from({ length: 11 }, (_, f) => ({ f })) }], cuts: [] };
  const P11 = pose(build(v11), v11);
  assertFinitePose(P11, '11-cone ball');
  for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) {
    assert.ok(deg(P11.pieces[0].ends[i].dir, P11.pieces[0].ends[j].dir) - footDeg(P11.pieces[0].ends[i]) - footDeg(P11.pieces[0].ends[j]) > 4.9);
  }
  for (const [nCones, ord] of [[18, 6], [24, 2]]) {
    const vn = { orders: Array(nCones).fill(ord), pieces: [{ ends: Array.from({ length: nCones }, (_, f) => ({ f })) }], cuts: [] };
    const Pn = pose(build(vn), vn);
    assertFinitePose(Pn, `${nCones}-cone ball`);
    const es = Pn.pieces[0].ends;
    assert.equal(es.length, nCones);
    for (let i = 0; i < nCones; i++) for (let j = i + 1; j < nCones; j++) {
      const gap = deg(es[i].dir, es[j].dir) - footDeg(es[i]) - footDeg(es[j]);
      assert.ok(gap > 4.9, `${nCones}-cone ball: spikes ${i},${j} clear with visible sphere gap (${gap.toFixed(2)} deg)`);
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 2. Crosscap cap mesh (cut.cross & end.kind === 'cross')

test('crosscap caps build finite Roman-cap meshes, scale live with rhoOf(len), and cover all crosscap signatures', () => {
  const cases = [
    { name: 'RP2 (×, rigid end.kind)', view: { orders: [], pieces: [{ ends: [{ kind: 'cross', x: 0 }] }], cuts: [] }, crossCount: 1 },
    { name: 'n× (spike + rigid cross)', view: { orders: [5], pieces: [{ ends: [{ f: 0 }, { kind: 'cross', x: 0 }] }], cuts: [] }, crossCount: 1 },
    { name: '×× (Klein bottle)', view: { orders: [], pieces: [{ ends: [{ c: 1 }, { c: 2 }] }], cuts: [{ id: 1, len: 2.0, tw: 0, cross: true }, { id: 2, len: 2.0, tw: 0, cross: true }] }, crossCount: 2 },
    { name: '22×', view: { orders: [2, 2], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { c: 1 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }] }, crossCount: 1 },
    { name: '23×', view: { orders: [2, 3], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { c: 1 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }] }, crossCount: 1 },
    { name: '××× (Dyck N_3)', view: { orders: [], pieces: [{ ends: [{ c: 1 }, { c: 2 }, { c: 3 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }, { id: 2, len: 2.4, tw: 0, cross: true }, { id: 3, len: 2.4, tw: 0, cross: true }] }, crossCount: 3 },
    { name: 'o×', view: { orders: [], pieces: [{ ends: [{ c: 1, s: 0 }, { c: 1, s: 1 }, { c: 2 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, o: 0 }, { id: 2, len: 2.4, tw: 0, cross: true }] }, crossCount: 1 },
    { name: '333×', view: { orders: [3, 3, 3], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }, { c: 1 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }] }, crossCount: 1 },
    { name: '333*2×', view: { orders: [3, 3, 3], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }, { c: 1 }, { c: 2 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, crown: 0, corners: [2] }, { id: 2, len: 2.4, tw: 0, cross: true }] }, crossCount: 1 },
  ];
  for (const tc of cases) {
    const L = build(tc.view), P = pose(L, tc.view);
    assertFinitePose(P, tc.name);
    const xs = P.pieces[0].ends.filter((e) => e.kind === 'cross');
    assert.equal(xs.length, tc.crossCount, `${tc.name}: crosscap end count`);
    const mesh = assertValidMesh(P, tc.name);
    // (a crown, 333*2×, has beads of its own: one at its gap, and one at each corner one can reach)
    const crowned = P.pieces[0].ends.filter((e) => e.kind === 'crown').reduce((n, e) => n + 1 + e.corners.filter(Number.isFinite).length, 0);
    assert.equal(mesh.beads.length - crowned, 2 * tc.crossCount, `${tc.name}: 2 Whitney pinch beads per crosscap`);
    // Pairwise foot separation
    const es = P.pieces[0].ends;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
      const fi = es[i].kind === 'spike' ? es[i].th0 : es[i].thB;
      const fj = es[j].kind === 'spike' ? es[j].th0 : es[j].thB;
      assert.ok(deg(es[i].dir, es[j].dir) - (fi + fj) * (180 / Math.PI) > 4.9, `${tc.name}: ends ${i},${j} clear`);
    }
  }

  // Live slider scaling with rhoOf(len)
  const mk23x = (len) => ({ orders: [2, 3], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { c: 1 }] }], cuts: [{ id: 1, len, tw: 0, cross: true }] });
  let L = build(mk23x(1.0));
  const Psmall = pose(L, mk23x(1.0));
  L = retarget(L, mk23x(5.5));
  const Pbig = pose(L, mk23x(5.5));
  const eS = Psmall.pieces[0].ends.find((e) => e.kind === 'cross');
  const eB = Pbig.pieces[0].ends.find((e) => e.kind === 'cross');
  assert.ok(Math.abs(eS.rimR - rhoOf(1.0)) < 1e-12 && Math.abs(eB.rimR - rhoOf(5.5)) < 1e-12);
  assert.ok(eB.rc > eS.rc && eB.H > eS.H && eB.k > eS.k && eB.thB > eS.thB, 'crosscap scales strictly with Length slider');
  assert.deepEqual(eB.rc, crossOf(rhoOf(5.5), Pbig.pieces[0].R).rc);

  // layoutToken / layoutFrom round-trip with a crosscap cut
  const tokMap = { f0: 'a', f1: 'b', c1: 'c' };
  const revMap = { a: { f: 0 }, b: { f: 1 }, c: { c: 1 } };
  const tok = layoutToken(L, (e) => tokMap[e.f !== undefined ? 'f' + e.f : 'c' + e.c]);
  assert.ok(tok.length > 0, 'crosscap layout serializes');
  const L2 = layoutFrom(mk23x(5.5), tok, (ch) => revMap[ch]);
  assert.ok(L2 && L2.cuts[1].cross === true, 'crosscap layout restores cleanly');

  // planCut + mix + planJoin animation on 333× (cutting off f0, f1 while f2 and crosscap c1 stay together)
  const v333x = { orders: [3, 3, 3], pieces: [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }, { c: 1 }] }], cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }] };
  const v333xCut = {
    orders: [3, 3, 3],
    pieces: [{ ends: [{ f: 0 }, { f: 1 }, { c: 2 }] }, { ends: [{ c: 2 }, { f: 2 }, { c: 1 }] }],
    cuts: [{ id: 1, len: 2.4, tw: 0, cross: true }, { id: 2, len: 2.6, tw: 0 }],
  };
  let Lx = build(v333x);
  const cutPhases = planCut(Lx, v333xCut, { x: 'f0', y: 'f1', id: 2 });
  for (const ph of cutPhases) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const Pm = pose(mix(ph.from, ph.to, t), v333xCut);
      assertFinitePose(Pm, `333× cut t=${t}`);
      assertValidMesh(Pm, `333× cut mesh t=${t}`);
    }
  }
  Lx = retarget(cutPhases[cutPhases.length - 1].to, v333xCut);
  assert.equal(pose(Lx, v333xCut).pieces.length, 2);
  const joinPhases = planJoin(Lx, v333x, 2);
  for (const ph of joinPhases) assertFinitePose(pose(mix(ph.from, ph.to, 0.5), v333x), '333× join mid');
  assert.equal(pose(joinPhases[joinPhases.length - 1].to, v333x).pieces.length, 1);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Mirror plate piece (piece.shape === 'plate')

test('mirror plate pieces cover 0/1/2/3/4/5 corners, ideal tongues, half-funnels, interior cones, live arcs and aspect', () => {
  // 0 corners: equatorial hemisphere '*'
  const vStar = { orders: [], pieces: [{ shape: 'plate', corners: [] }], cuts: [] };
  const PStar = pose(build(vStar), vStar);
  assertFinitePose(PStar, 'plate *');
  assert.equal(PStar.pieces[0].plate.hemisphere, true);
  assert.ok(PStar.pieces[0].plate.dome > 0.5);
  assert.ok(PStar.pieces[0].plate.contour.every((q) => q.mirror));
  assertValidMesh(PStar, 'plate *');

  // 1 corner: '*3', '*5', and ideal '*∞'
  for (const m of [3, 5, Infinity]) {
    const v = { orders: [], pieces: [{ shape: 'plate', corners: [m] }], cuts: [] };
    const P = pose(build(v), v);
    assertFinitePose(P, `plate *${m}`);
    const cp = P.pieces[0].plate.cornerPts[0];
    if (m === Infinity) {
      assert.equal(cp.ideal, true);
      assert.ok(P.pieces[0].plate.contour.some((q) => !q.mirror), '*∞ leaves open tip');
    } else {
      assert.ok(Math.abs(cp.angle - Math.PI / m) < 1e-6, `*${m} exact wedge angle pi/${m}`);
    }
    assertValidMesh(P, `plate *${m}`);
  }

  // 2 corners: '*23' and '2*32' / '2*22' (interior cone + live aspect + dashed arc)
  const v23 = { orders: [], pieces: [{ shape: 'plate', corners: [2, 3] }], cuts: [] };
  const P23 = pose(build(v23), v23);
  assertFinitePose(P23, 'plate *23');
  assert.ok(Math.abs(P23.pieces[0].plate.cornerPts[0].angle - Math.PI / 2) < 1e-6);
  assert.ok(Math.abs(P23.pieces[0].plate.cornerPts[1].angle - Math.PI / 3) < 1e-6);
  assertValidMesh(P23, 'plate *23');

  // Triangles & polygons: spherical (*532, *432, *332, *225), Euclidean (*632, *442, *333, *2222), hyperbolic (*237, *23∞, *∞∞∞, *3333, *22222)
  const darkTheme = { front: [0.36, 0.65, 0.63], back: [0.78, 0.70, 0.50], ink: [0.92, 0.92, 0.94], hi: [1.0, 0.80, 0.16] };
  for (const corners of [[5, 3, 2], [4, 3, 2], [3, 3, 2], [2, 2, 5], [6, 3, 2], [4, 4, 2], [3, 3, 3], [2, 2, 2, 2], [2, 3, 7], [2, 3, Infinity], [Infinity, Infinity, Infinity], [3, 3, 3, 3], [2, 2, 2, 2, 2]]) {
    const v = { orders: [], pieces: [{ shape: 'plate', plate: { corners } }], cuts: [] };
    const P = pose(build(v), v);
    assertFinitePose(P, `plate *${corners.join('')}`);
    assert.equal(P.pieces[0].plate.cornerPts.length, corners.length);
    const ct = P.pieces[0].plate.contour, nC = ct.length;
    corners.forEach((m, i) => {
      const cp = P.pieces[0].plate.cornerPts[i];
      assert.equal(cp.ideal, m === Infinity);
      assert.ok(Math.abs(cp.angle - (m === Infinity ? 0 : Math.PI / m)) < 1e-6, `*${corners.join('')} corner ${i} angle`);
      // Measure actual geometric wedge angle of the sampled contour at every finite corner
      if (m !== Infinity) {
        const cur = ct[cp.contourIdx], nxt = ct[(cp.contourIdx + 1) % nC], prv = ct[(cp.contourIdx + nC - 1) % nC];
        const aOut = [nxt.u - cur.u, nxt.v - cur.v], aIn = [prv.u - cur.u, prv.v - cur.v];
        const measured = Math.atan2(Math.abs(aOut[0] * aIn[1] - aOut[1] * aIn[0]), aOut[0] * aIn[0] + aOut[1] * aIn[1]);
        assert.ok(Math.abs(measured - Math.PI / m) < 0.08, `*${corners.join('')} corner ${i} measured ${(measured * 180 / Math.PI).toFixed(1)} deg vs ${(180 / m).toFixed(1)} deg`);
      }
    });
    if (corners.includes(Infinity)) {
      assert.ok(P.pieces[0].plate.contour.some((q) => !q.mirror && q.ideal), 'ideal corners open tongue tips');
    }
    assertValidMesh(P, `plate *${corners.join('')}`);
    // Verify dark theme shading produces clean finite meshes too
    assert.ok(buildExtendedMesh(P, {}, darkTheme).verts.every(Number.isFinite));
  }

  // Interior cone spikes on plates (3*4, 4*3, 2*32, 2*22, 4*2, 3*3, n*, 2*n, 3*2, plus multi-cone)
  for (const [label, corners, interiorCones] of [
    ['3*4', [4], [{ f: 0, order: 3 }]],
    ['4*3', [3], [{ f: 0, order: 4 }]],
    ['2*32', [3, 2], [{ f: 0, order: 2 }]],
    ['2*22', [2, 2], [{ f: 0, order: 2 }]],
    ['4*2', [2], [{ f: 0, order: 4 }]],
    ['3*3', [3], [{ f: 0, order: 3 }]],
    ['5*', [], [{ f: 0, order: 5 }]],
    ['2*5', [5], [{ f: 0, order: 2 }]],
    ['3*2', [2], [{ f: 0, order: 3 }]],
    ['22* (2 interior cones)', [], [{ f: 0, order: 2 }, { f: 1, order: 2 }]],
  ]) {
    const v = { orders: interiorCones.map((c) => c.order), pieces: [{ shape: 'plate', corners, interiorCones }], cuts: [] };
    const P = pose(build(v), v);
    assertFinitePose(P, `plate ${label}`);
    assert.equal(P.pieces[0].plate.interiorCones.length, interiorCones.length);
    for (const ic of P.pieces[0].plate.interiorCones) assert.ok(ic.tip[1] > ic.base[1] + 0.05, `${label}: spike rises above dome`);
    assertValidMesh(P, `plate ${label}`, { color: () => [0, 0.45, 0.7] });
  }

  // Live aspect & dashed arc deformation (*2222, *3333, *22222, 2*22)
  const mk2222 = (aspect) => ({ orders: [], pieces: [{ shape: 'plate', corners: [2, 2, 2, 2], aspect, arcs: true }], cuts: [{ id: 1, len: 2 * aspect, tw: 0, arc: true }] });
  let Lrect = build(mk2222(0.7));
  const Pa = pose(Lrect, mk2222(0.7));
  Lrect = retarget(Lrect, mk2222(2.0));
  const Pb = pose(Lrect, mk2222(2.0));
  assert.ok(Pb.pieces[0].plate.aspect > Pa.pieces[0].plate.aspect * 2);
  const spanU = (P) => Math.max(...P.pieces[0].plate.contour.map((q) => q.u)) - Math.min(...P.pieces[0].plate.contour.map((q) => q.u));
  const spanV = (P) => Math.max(...P.pieces[0].plate.contour.map((q) => q.v)) - Math.min(...P.pieces[0].plate.contour.map((q) => q.v));
  assert.ok(spanU(Pb) / spanV(Pb) > (spanU(Pa) / spanV(Pa)) * 1.8, '*2222 aspect deforms live');
  assertValidMesh(Pb, 'plate *2222 aspect=2');
  // Mix interpolates plate smoothly
  const Pmid = pose(mix(build(mk2222(0.7)), Lrect, 0.5), mk2222(1.35));
  assertFinitePose(Pmid, 'plate *2222 mid-mix');

  // *22222 with 2 live arc sliders
  const mkPent = (l1, l2) => ({ orders: [], pieces: [{ shape: 'plate', corners: [2, 2, 2, 2, 2] }], cuts: [{ id: 1, len: l1, tw: 0, arc: true }, { id: 2, len: l2, tw: 0, arc: true }] });
  let Lp = build(mkPent(1.4, 2.4));
  const Pp1 = pose(Lp, mkPent(1.4, 2.4));
  Lp = retarget(Lp, mkPent(4.4, 1.4));
  const Pp2 = pose(Lp, mkPent(4.4, 1.4));
  assert.equal(Pp1.pieces[0].plate.arcs.length, 2);
  assert.ok(Math.hypot(Pp1.pieces[0].plate.arcs[0].mid[0] - Pp2.pieces[0].plate.arcs[0].mid[0], Pp1.pieces[0].plate.arcs[0].mid[2] - Pp2.pieces[0].plate.arcs[0].mid[2]) > 0.02, '*22222 arcs move live with sliders');
  assertValidMesh(Pp2, 'plate *22222');

  // Half-funnels: '*|*|*' with 3 independent Length sliders + mixed '*2|*|*'
  const mkHF3 = (l1, l2, l3) => ({
    orders: [],
    pieces: [{ shape: 'plate', corners: [], halfFunnels: 3 }],
    cuts: [
      { id: 1, len: l1, tw: 0, halfFunnel: true },
      { id: 2, len: l2, tw: 0, halfFunnel: true },
      { id: 3, len: l3, tw: 0, halfFunnel: true },
    ],
  });
  let Lhf = build(mkHF3(1.2, 2.4, 2.4));
  const Phf1 = pose(Lhf, mkHF3(1.2, 2.4, 2.4));
  Lhf = retarget(Lhf, mkHF3(5.5, 2.4, 1.0));
  const Phf2 = pose(Lhf, mkHF3(5.5, 2.4, 1.0));
  assertFinitePose(Phf1, '*|*|* initial');
  assertFinitePose(Phf2, '*|*|* slid');
  assert.equal(Phf2.pieces[0].plate.halfFunnels.length, 3);
  assert.ok(Phf2.pieces[0].plate.halfFunnels[0].width > Phf1.pieces[0].plate.halfFunnels[0].width, 'half-funnel 1 widens with slider 1');
  assert.ok(Math.abs(Phf2.pieces[0].plate.halfFunnels[1].width - Phf1.pieces[0].plate.halfFunnels[1].width) < 1e-12, 'half-funnel 2 unchanged');
  assert.ok(Phf2.pieces[0].plate.halfFunnels[2].width < Phf1.pieces[0].plate.halfFunnels[2].width, 'half-funnel 3 narrows with slider 3');
  assertValidMesh(Phf2, '*|*|* mesh');

  const vMixed = { orders: [], pieces: [{ shape: 'plate', corners: [2], halfFunnels: [{ len: 2.0 }, { len: 3.5 }] }], cuts: [] };
  const Pmix = pose(build(vMixed), vMixed);
  assertFinitePose(Pmix, '*2|*|* mixed');
  assert.equal(Pmix.pieces[0].plate.cornerPts.length, 1);
  assert.equal(Pmix.pieces[0].plate.halfFunnels.length, 2);
  assertValidMesh(Pmix, '*2|*|* mesh');
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Tube / Annulus / Mobius / Frieze Strip piece (piece.shape === 'tube')

test('tube pieces cover hyperboloid, annulus, mobius, and all 5 frieze strip styles with live slider sensitivity', () => {
  // Hyperboloid: ff (live waist scaling) and ∞∞ (cylinder)
  const mkFF = (len) => ({ orders: [], pieces: [{ shape: 'tube', variant: 'hyperboloid' }], cuts: [{ id: 1, len, tw: 0 }] });
  let Lff = build(mkFF(1.0));
  const Pff1 = pose(Lff, mkFF(1.0));
  Lff = retarget(Lff, mkFF(4.5));
  const Pff2 = pose(Lff, mkFF(4.5));
  assertFinitePose(Pff1, 'ff narrow');
  assertFinitePose(Pff2, 'ff wide');
  assert.ok(Pff2.pieces[0].tube.waistR > Pff1.pieces[0].tube.waistR * 1.4, 'ff waist scales live with Length');
  assertValidMesh(Pff2, 'ff mesh');

  const vCyl = { orders: [], pieces: [{ shape: 'tube', tube: { variant: 'hyperboloid', sub: 'ii', len: 2, open: 2, flat: true } }], cuts: [] };
  const Pcyl = pose(build(vCyl), vCyl);
  assertFinitePose(Pcyl, '∞∞ cylinder');
  assert.equal(Pcyl.pieces[0].tube.style, 'cylinder');
  assertValidMesh(Pcyl, '∞∞ cylinder mesh');

  // Shared 1-cut Klein bottle 'xx' descriptor (euclidean.js shape: ends[1] carries len without a second cut in cuts[])
  const mkXX = (L) => ({
    orders: [],
    pieces: [{ ends: [{ c: 1, kind: 'cross', len: L }, { c: 2, kind: 'cross', len: L }], shape: 'ball' }],
    cuts: [{ id: 1, len: L, tw: 0, cross: 0 }],
  });
  let Lxx = build(mkXX(1.2));
  Lxx = retarget(Lxx, mkXX(4.8));
  const Pxx = pose(Lxx, mkXX(4.8));
  assert.ok(Math.abs(Pxx.pieces[0].ends[0].rimR - rhoOf(4.8)) < 1e-12 && Math.abs(Pxx.pieces[0].ends[1].rimR - rhoOf(4.8)) < 1e-12, 'xx scales both crosscaps live');

  // Numeric arc: 0 flag and numeric interiorCones auto-binding feature index f
  const vArc0 = { orders: [2], pieces: [{ ends: [], shape: 'plate', plate: { corners: [2, 2], interiorCones: [2], aspect: 1.4 } }], cuts: [{ id: 1, len: 2.2, tw: 0, arc: 0 }] };
  const Parc0 = pose(build(vArc0), vArc0);
  assert.equal(Parc0.pieces[0].plate.arcs.length, 1, 'arc: 0 flag recognized');
  assert.equal(Parc0.pieces[0].plate.interiorCones[0].f, 0, 'numeric interiorCone binds feature index 0');

  // Annulus: **, *3*, f*
  const mkAnn = (len, extra = {}) => ({ orders: [], pieces: [{ shape: 'tube', variant: 'annulus', ...extra }], cuts: [{ id: 1, len, tw: 0 }] });
  let Lann = build(mkAnn(1.0));
  const Pann1 = pose(Lann, mkAnn(1.0));
  Lann = retarget(Lann, mkAnn(3.2));
  const Pann2 = pose(Lann, mkAnn(3.2));
  assert.ok(Pann2.pieces[0].tube.waistR > Pann1.pieces[0].tube.waistR && Pann2.pieces[0].tube.halfH < Pann1.pieces[0].tube.halfH, '** annulus scales wider and shorter with Length');
  assertValidMesh(Pann2, '** annulus mesh');

  const P3star = pose(build(mkAnn(2.0, { corners: [3] })), mkAnn(2.0, { corners: [3] }));
  assertFinitePose(P3star, '*3* toothed annulus');
  assert.equal(P3star.pieces[0].tube.style, 'crown');
  const m3star = assertValidMesh(P3star, '*3* mesh');
  assert.equal(m3star.beads.length, 1, '*3* places 1 corner bead on toothed mirror rim');

  const Pfstar = pose(build(mkAnn(2.4, { flare: true, mirrors: 1 })), mkAnn(2.4, { flare: true, mirrors: 1 }));
  assertFinitePose(Pfstar, 'f* funnel annulus');
  assert.equal(Pfstar.pieces[0].tube.style, 'funnel');
  assertValidMesh(Pfstar, 'f* mesh');

  // Mobius: *×, ∞×, f×
  const mkMob = (len, extra = {}) => ({ orders: [], pieces: [{ shape: 'tube', variant: 'mobius', ...extra }], cuts: [{ id: 1, len, tw: 0 }] });
  let Lmob = build(mkMob(1.2, { mirror: true }));
  const Pmob1 = pose(Lmob, mkMob(1.2, { mirror: true }));
  Lmob = retarget(Lmob, mkMob(3.4, { mirror: true }));
  const Pmob2 = pose(Lmob, mkMob(3.4, { mirror: true }));
  assert.ok(Pmob2.pieces[0].tube.waistR > Pmob1.pieces[0].tube.waistR, '*× mobius scales live with Length');
  assertValidMesh(Pmob2, '*× mobius mesh');

  for (const [lbl, extra, wantStyle] of [
    ['∞× open mobius', { open: true }, 'open'],
    ['f× flared mobius', { flare: true }, 'funnel'],
  ]) {
    const v = mkMob(2.4, extra);
    const P = pose(build(v), v);
    assertFinitePose(P, lbl);
    assert.equal(P.pieces[0].tube.style, wantStyle);
    assertValidMesh(P, lbl);
  }

  // All 5 frieze strip styles: ∞*, *∞∞, 22∞, 2*∞, *22∞
  for (const [lbl, cfg, wantStyle] of [
    ['∞* half-cylinder', { mirrors: 1 }, 'half-cylinder'],
    ['*∞∞ parallel mirrors', { mirrors: 2 }, 'parallel'],
    ['22∞ half-pillow', { cones: [{ f: 0, order: 2 }, { f: 1, order: 2 }] }, 'half-pillow'],
    ['2*∞ cone strip', { mirrors: 1, cones: [{ f: 0, order: 2 }] }, 'cone-strip'],
    ['*22∞ corner strip', { mirrors: 1, corners: [2, 2] }, 'corner-strip'],
  ]) {
    const v = { orders: [2, 2], pieces: [{ shape: 'tube', variant: 'strip', ...cfg }], cuts: [] };
    const P = pose(build(v), v);
    assertFinitePose(P, lbl);
    assert.equal(P.pieces[0].tube.style, wantStyle);
    const m = assertValidMesh(P, lbl, { color: () => [0, 0.45, 0.7] });
    if (wantStyle === 'corner-strip') assert.equal(m.beads.length, 2, '*22∞ has 2 corner beads');
  }
});

// His note of Sat 5 Dec 2026, 22:54, of the open flat surfaces: "check if it's correct". The frieze 2∗∞ is a strip
// that runs out one way, its near end folded shut about the cone point: so its two long edges are ONE mirror, which
// runs round that end. It was drawn with a mirror across a square end and along one long edge only.
test('the frieze 2∗∞ in 3D: one mirror along both long edges and round a round near end, the cone point in the round', () => {
  const v = { orders: [2], pieces: [{ shape: 'tube', variant: 'strip', mirrors: 1, cones: [{ f: 0, order: 2 }] }], cuts: [] };
  const P = pose(build(v), v), p = P.pieces[0], t = p.tube;
  assert.equal(t.style, 'cone-strip');
  const RED = [0.85, 0.23, 0.2], FADE = 2;
  const { verts } = buildExtendedMesh(P, { color: () => [0, 0.45, 0.7] });
  const red = [], sheet = [];
  for (let o = 0; o < verts.length; o += 12) {
    const q = [verts[o] - p.c[0], verts[o + 1] - p.c[1], verts[o + 2] - p.c[2]];           // (in the piece's own frame)
    if (Math.abs(verts[o + 6] - RED[0]) + Math.abs(verts[o + 7] - RED[1]) + Math.abs(verts[o + 8] - RED[2]) < 1e-6) red.push(q);
    else if (verts[o + 11] === FADE) sheet.push(q);
  }
  assert.ok(red.length > 100 && sheet.length > 300, `the mirror and the sheet are drawn (${red.length}, ${sheet.length})`);
  // (the frame: the strip runs along x, out towards -x; z is across it; the near end is at x = 0.85 halfH)
  const far = -t.halfH, near = 0.85 * t.halfH, W = t.waistR;
  const at = (list, x, eps = 0.06) => list.filter((q) => Math.abs(q[0] - x) < eps);
  // the mirror runs along BOTH long edges, all the way out
  for (const x of [far + 0.05, -0.5, 0, near - W]) {
    const here = at(red, x), top = here.filter((q) => q[2] > W - 0.06), bot = here.filter((q) => q[2] < -(W - 0.06));
    assert.ok(top.length > 0 && bot.length > 0, `at x = ${x.toFixed(2)} the mirror is on both long edges (${top.length}, ${bot.length})`);
    assert.ok(here.every((q) => Math.abs(Math.abs(q[2]) - W) < 0.06), `at x = ${x.toFixed(2)} the mirror is nowhere but on the edges`);
  }
  // and round the near end: every point of the mirror there is half the strip's width from the cone point's foot
  const foot = t.cones[0].base;
  assert.ok(Math.abs(foot[0] - (near - W)) < 1e-12 && Math.abs(foot[2]) < 1e-12, `the cone point stands at the middle of the round (${foot})`);
  const roundRed = red.filter((q) => q[0] > foot[0] + 0.05);
  assert.ok(roundRed.length > 40, `the mirror runs round the near end (${roundRed.length} of its points there)`);
  for (const q of roundRed) assert.ok(Math.abs(Math.hypot(q[0] - foot[0], q[2] - foot[2]) - W) < 0.045, `round the end the mirror keeps ${W} from the cone point (${Math.hypot(q[0] - foot[0], q[2] - foot[2]).toFixed(3)})`);
  assert.ok(roundRed.some((q) => Math.abs(q[2]) < 0.05 && q[0] > near - 0.05), 'the mirror passes the very end of the strip, in the middle of its width');
  // the sheet is round there too: nothing of it beyond the round, so there is no corner
  for (const q of sheet) if (q[0] > foot[0]) assert.ok(Math.hypot(q[0] - foot[0], q[2] - foot[2]) < W + 1e-9, `the sheet stays inside the round end (${q})`);
  assert.ok(sheet.some((q) => q[0] > near - 0.02), 'the sheet reaches the end');
  // the other strips are as they were: *22∞ has its three straight mirror edges and two corners, *∞∞ two edges
  const v3 = { orders: [], pieces: [{ shape: 'tube', variant: 'strip', mirrors: 1, corners: [2, 2] }], cuts: [] };
  const P3 = pose(build(v3), v3), m3 = buildExtendedMesh(P3, {});
  assert.equal(m3.beads.length, 2);
  const c3 = P3.pieces[0].c, sq = [];
  for (let o = 0; o < m3.verts.length; o += 12) if (m3.verts[o + 11] === FADE) sq.push([m3.verts[o] - c3[0], m3.verts[o + 2] - c3[2]]);
  assert.ok(sq.some((q) => Math.abs(q[0] - near) < 1e-9 && Math.abs(Math.abs(q[1]) - W) < 1e-9), '∗22∞ keeps its square end, with its corners');
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Zip-It-Up compatibility (zipword.js & zippieces.js)

// His note of Sun 6 Dec 2026, 11:57, of the Surface of 22∞: "there's some caps, but they're overlapping the pillow,
// which looks unpleasant". The frieze 22∞ is a flat tube pressed shut at its near end, and its two cone points are
// the two ends of that seam: the pillow's own two corners. Each was drawn as a round spike of its own, set on the
// corner aslant and wider than the pillow is thick there, so that its foot stood out of the pillow in front and behind.
test('the frieze 22∞ in 3D: its two cone points are the pillow\'s own corners, drawn out to a point, and nothing stands on the pillow', () => {
  const v = { orders: [2, 2], pieces: [{ shape: 'tube', variant: 'strip', cones: [{ f: 0, order: 2 }, { f: 1, order: 2 }] }], cuts: [] };
  const P = pose(build(v), v), p = P.pieces[0], t = p.tube;
  assert.equal(t.style, 'half-pillow');
  const COL = [[0, 0.45, 0.7], [0.84, 0.37, 0]];
  const { verts, idx } = buildExtendedMesh(P, { color: (f) => COL[f] });
  const n = verts.length / 12, at = (k) => [verts[12 * k] - p.c[0], verts[12 * k + 1] - p.c[1], verts[12 * k + 2] - p.c[2]];   // (in the piece's own frame)
  // ONE sheet: with the points that stand in one place taken as one, every triangle hangs together with every other
  const id = new Map(), of = new Int32Array(n);
  for (let k = 0; k < n; k++) { const key = at(k).map((x) => Math.round(x * 1e6)).join(); if (!id.has(key)) id.set(key, id.size); of[k] = id.get(key); }
  const up = Array.from({ length: id.size }, (_, i) => i), find = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) up[b] = a; };
  for (let i = 0; i < idx.length; i += 3) { join(of[idx[i]], of[idx[i + 1]]); join(of[idx[i]], of[idx[i + 2]]); }
  const parts = new Set(); for (let i = 0; i < idx.length; i++) parts.add(find(of[idx[i]]));
  assert.equal(parts.size, 1, `the pillow and its two points are one sheet (${parts.size} pieces)`);
  assert.equal(t.cones.length, 2);
  // (the frame: the tube runs along x, out towards -x; z is across it, y through it; the seam is at x = seamAt * halfH)
  const seamX = t.seamAt * t.halfH, seamZ = t.seamHalf * t.waistR;
  t.cones.forEach((ic, j) => {
    const sg = j === 0 ? 1 : -1;
    assert.ok(Math.abs(ic.corner[0] - seamX) < 1e-12 && Math.abs(ic.corner[1]) < 1e-12 && Math.abs(ic.corner[2] - sg * seamZ) < 1e-12, `cone point ${j} is an end of the seam (${ic.corner})`);
    assert.ok(Math.abs(Math.hypot(...ic.dir) - 1) < 1e-12 && ic.dir[0] > 0.3 && sg * ic.dir[2] > 0.3 && Math.abs(ic.dir[1]) < 1e-12, `it points out of the corner, along the tube's end and across it (${ic.dir})`);
    assert.ok(Math.abs(Math.hypot(...V.sub(ic.tip, ic.corner)) - ic.h) < 1e-12 && ic.h > 0.12 && ic.h < 0.3, `the point is drawn ${ic.h} out of the corner`);
    // the point's tip is a point of the sheet itself, and the sheet reaches no further that way
    let near = Infinity, tipK = -1, beyond = -Infinity, thick = 0, by = 0;
    for (let k = 0; k < n; k++) {
      const q = at(k), d = Math.hypot(q[0] - ic.tip[0], q[1] - ic.tip[1], q[2] - ic.tip[2]);
      if (d < near) { near = d; tipK = k; }
      beyond = Math.max(beyond, V.dot(V.sub(q, ic.tip), ic.dir));
      if (d < 0.25) { thick = Math.max(thick, Math.abs(q[1])); by++; }
    }
    assert.ok(near < 1e-9, `the tip is a point of the sheet (${near})`);
    assert.ok(beyond < 1e-9, `and nothing of the sheet is further out that way (${beyond})`);
    // it is told in its feature's colour, as a spike is: its own colour and 0 at the tip
    const o = 12 * tipK;
    assert.ok(Math.abs(verts[o + 6] - COL[j][0]) + Math.abs(verts[o + 7] - COL[j][1]) + Math.abs(verts[o + 8] - COL[j][2]) < 1e-9 && verts[o + 10] === 0 && verts[o + 11] === 0, `the tip has the colour of feature ${j} (${[verts[o + 6], verts[o + 7], verts[o + 8], verts[o + 10], verts[o + 11]]})`);
    // and it is flat, as the pillow is at its corner: within a quarter of a unit of the tip nothing stands out of the
    // pillow's own thickness there, in front or behind (a round cap 0.16 across did)
    assert.ok(by > 20 && thick < 0.06, `the corner is flat: ${thick.toFixed(3)} at the most through the pillow, of ${by} points near the tip`);
  });
  // away from the corners the pillow is as it was: it opens into the round tube, which runs out
  let far = 0;
  for (let k = 0; k < n; k++) { const q = at(k); if (q[0] < -t.halfH + 1e-9) { far++; assert.ok(Math.abs((q[1] / 0.42) ** 2 + (q[2] / t.waistR) ** 2 - 1) < 1e-9, `the far rim is the round tube's (${q})`); } }
  assert.ok(far >= 48, `the far rim is drawn (${far} points)`);
});

test('zipword and zippieces handle crosscaps, plates, tubes, bare sphere 1, multi-digit orders, and bad orbifolds cleanly', () => {
  const C = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#d55e00', '#56b4e9'];
  const cone = (order, i) => ({ kind: order === Infinity ? 'cusp' : 'cone', order, name: 'PQRST'[i] + (order === Infinity ? '∞' : order), color: C[i % C.length] });
  const cross = (i) => ({ kind: 'cross', name: i ? '×' + i : '×', color: C[(i + 2) % C.length] });
  const port = (o, s, i) => ({ kind: 'port', o, name: s === 0 ? 'o⁻' : 'o⁺', color: C[i % C.length] });
  const mir = (i = 0) => ({ kind: 'mirror', name: '∗', color: C[i % C.length] });
  const fun = (i = 0) => ({ kind: 'funnel', name: 'f', color: C[i % C.length] });
  const crn = (orders, i = 0) => ({ kind: 'crown', orders, name: '∗' + orders.join(''), color: C[i % C.length] });
  const corner = (order, i) => ({ kind: 'corner', order, name: '∗' + order, color: C[i % C.length] });
  const hf = (i) => ({ kind: 'halfFunnel', name: '|', color: C[i % C.length] });

  // Non-orientable crosscap orbifolds: check exact census & zipping!
  for (const [label, feats, wantTidy] of [
    ['× (RP2)', [cross(0)], { o: 0, star: 0, x: 1 }],
    ['n×', [cone(5, 0), cross(0)], { o: 0, star: 0, x: 1 }],
    ['×× (Klein bottle)', [cross(0), cross(1)], { o: 0, star: 0, x: 2 }],
    ['23×', [cone(2, 0), cone(3, 1), cross(0)], { o: 0, star: 0, x: 1 }],
    ['××× (N_3)', [cross(0), cross(1), cross(2)], { o: 0, star: 0, x: 3 }],
    ['o× (Dyck N_3)', [port(0, 0, 0), port(0, 1, 1), cross(0)], { o: 0, star: 0, x: 3 }],
    ['333*2×', [cone(3, 0), cone(3, 1), cone(3, 2), crn([2], 3), cross(0)], { o: 0, star: 1, x: 1 }],
    ['*× (Mobius)', [mir(0), cross(0)], { o: 0, star: 1, x: 1 }],
    ['f× (flared Mobius)', [fun(0), cross(0)], { o: 0, star: 1, x: 1 }],
  ]) {
    const p = patchOf(feats);
    assert.ok(p.words[0].length > 0, `${label}: non-empty word`);
    assert.doesNotThrow(() => fromWords(p.words), `${label}: valid word`);
    const cen = census(p.words);
    assert.equal(cen.length, 1, `${label}: one component`);
    assert.equal(cen[0].twoSided, false, `${label}: non-orientable`);
    const tidy = tidyOf(cen[0]);
    assert.deepEqual({ o: tidy.o, star: tidy.star, x: tidy.x }, wantTidy, `${label}: exact surface topology`);
    const all = stepsOf(p);
    assert.equal(all.done, true, `${label}: stepsOf finishes`);
    assert.ok(sayStart(p).length > 0 && sayDone(p, 'Surface.').length > 0);
    for (const z of p.zips.values()) {
      assert.ok(whatOf(z).length > 0 && sayZip(z, true).length > 0 && sayZip(z, false).length > 0);
    }
    const pcs = piecesOf(p);
    if (pcs) {
      assert.deepEqual(census(pcs.words), cen, `${label}: pieces zip to same surface`);
      const lay = layoutOf(pcs, 1);
      assert.ok(Number.isFinite(lay.extent) && lay.extent > 1);
      assert.ok(sayPieces(pcs).length > 0 && sayPieces(pcs).length <= 232, `${label}: sayPieces fits phone`);
      pcs.steps.forEach((_, k) => {
        assert.ok(sayJoin(pcs, k).length > 0 && whatJoin(pcs, k).length > 0);
      });
      // Zip attach edges through engine.js
      let st = fromWords(pcs.words);
      for (const id of pcs.attach) st = zip(st, id).state;
      assert.equal(st.comps.length, 1);
    }
    assert.match(linkOf(p).slice(linkOf(p).indexOf('#')), /^#[A-Za-z0-9_.=%&/-]*$/);
  }

  // Bare sphere '1', pure plates (*532, *|*|*, *3, *23), coned plates (3*4, 2*32), tubes (**, ff, o), multi-digit (2,3,13), bad (3, 23)
  for (const [label, feats] of [
    ['bare sphere 1', []],
    ['hemisphere *', [mir(0)]],
    ['plate *532', [corner(5, 0), corner(3, 1), corner(2, 2)]],
    ['plate *|*|*', [hf(0), hf(1), hf(2)]],
    ['bad *3', [corner(3, 0)]],
    ['bad *23', [corner(2, 0), corner(3, 1)]],
    ['bad 3', [cone(3, 0)]],
    ['bad 23', [cone(2, 0), cone(3, 1)]],
    ['coned plate 3*4', [cone(3, 0), corner(4, 1)]],
    ['coned plate 2*32', [cone(2, 0), corner(3, 1), corner(2, 2)]],
    ['annulus **', [mir(0), mir(1)]],
    ['cylinder ff', [fun(0), fun(1)]],
    ['torus o', [port(0, 0, 0), port(0, 1, 1)]],
    ['multi-digit 2,3,13', [cone(2, 0), cone(3, 1), cone(13, 2)]],
    ['multi-digit 2,3,30', [cone(2, 0), cone(3, 1), cone(30, 2)]],
  ]) {
    const p = patchOf(feats);
    assert.doesNotThrow(() => fromWords(p.words), `${label}: fromWords valid`);
    const all = stepsOf(p);
    assert.equal(all.done, true, `${label}: stepsOf completes`);
    assert.ok(sayStart(p).length > 0 && sayDone(p, 'Done.').length > 0);
    for (const z of p.zips.values()) assert.ok(whatOf(z).length > 0 && sayZip(z, true).length > 0);
    const pcs = piecesOf(p);
    if (pcs) {
      const lay = layoutOf(pcs, 1);
      assert.ok(Number.isFinite(lay.extent));
      assert.ok(sayPieces(pcs).length > 0);
      pcs.steps.forEach((_, k) => assert.ok(sayJoin(pcs, k).length > 0 && whatJoin(pcs, k).length > 0));
    }
    if (label === 'multi-digit 2,3,13') {
      assert.equal(p.parts[2].sym, '(13)');
      assert.equal(whatOf(p.zips.get('R')), 'a cone point of order 13');
    }
    assert.ok(countsFor(feats) !== null);
  }
  assert.deepEqual(centreOf([]), [0, 0]);
  assert.equal(sayPieces(null), '');
  assert.equal(sayJoin(null, 0), '');
  assert.equal(whatJoin(null, 0), '');
});
