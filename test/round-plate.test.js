// round-plate.test.js: the mirror polygon of a spherical group is drawn as the piece of the sphere it is (his note
// of Sat 5 Dec 2026, 16:25: "the star two two two, I think it's in a sphere, but the surface shows a triangular
// sheath ... double-check the math there"). The math is checked here: the polygon (round-plate.js, spherePolygon),
// how it is laid on a plate (layRound), the figure made of it (figure.js) and its mesh (gl3.js), and the words
// (describe.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spherePolygon, layRound, roundPoint, homeAxes, HOME_EYE, LUNE_DIP, DOME_TIP, DOME_SINK } from '../src/round-plate.js';
import { piecesSphere, SPHERE_FAMILIES } from '../src/sphere.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { EYE0 } from '../src/gl3.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { nameOf } from '../src/describe.js';
import { pageSrc } from './support/page-src.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const DEG = Math.PI / 180;

// Every mirror polygon the sphere holds, with the order of its group: ∗, ∗nn, ∗22n, ∗332, ∗432, ∗532.
const ALL = [[[], 2]];
for (let n = 2; n <= 9; n++) ALL.push([[n, n], 2 * n]);
for (let n = 2; n <= 9; n++) ALL.push([[2, 2, n], 4 * n]);
ALL.push([[3, 3, 2], 24], [[4, 3, 2], 48], [[5, 3, 2], 120], [[2, 3, 5], 120], [[2, 2, 12], 48], [[12, 12], 24]);
const tag = (o) => '∗' + o.join('');

test('the polygon: on the sphere, its sides great circles, its corners the angles π/order, its size one part in the group’s order', () => {
  for (const [orders, group] of ALL) {
    const P = spherePolygon(orders), K = orders.length, t = tag(orders);
    assert.ok(P, `${t}: there is one`);
    for (const side of P.sides) for (const x of side) near(len(x), 1, 1e-12, `${t}: a point of the edge is on the sphere`);
    near(len(P.mid), 1, 1e-12, `${t}: the middle is on the sphere`);
    near(P.area, (4 * Math.PI) / group, 1e-12, `${t}: one part in ${group} of the sphere`);
    assert.equal(P.verts.length, K, `${t}: corners`);
    assert.equal(P.sides.length, Math.max(1, K), `${t}: sides`);
    if (K === 0) {
      for (const x of P.sides[0]) near(x[2], 0, 1e-12, `${t}: the edge is the equator`);
      assert.deepEqual(P.mid, [0, 0, 1]);
      continue;
    }
    P.sides.forEach((side, i) => {
      const v = P.verts[i], w = P.verts[(i + 1) % K];
      near(len(side[0].map((c, k) => c - v[k])), 0, 1e-12, `${t}: side ${i} sets out from corner ${i}`);
      near(len(side[side.length - 1].map((c, k) => c - w[k])), 0, 1e-12, `${t}: side ${i} ends at the next corner`);
      // a great circle: one plane through the sphere's middle holds the whole side (for a lune, the plane of two
      // of its points and a pole)
      const nrm = unit(cross(side[0], side[Math.floor(side.length / 2)]));
      for (const x of side) near(dot(x, nrm), 0, 1e-12, `${t}: side ${i} is an arc of a great circle`);
    });
    // the angle at each corner, between the two sides that leave it (the directions in which they set out)
    P.verts.forEach((v, i) => {
      const out = P.sides[i][1], inn = P.sides[(i + K - 1) % K][P.sides[(i + K - 1) % K].length - 2];
      const dir = (x) => { const d = dot(x, v); return unit([x[0] - d * v[0], x[1] - d * v[1], x[2] - d * v[2]]); };
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(dir(out), dir(inn)))));
      near(ang, Math.PI / orders[i], 1e-9, `${t}: the angle at corner ${i} is π/${orders[i]}`);
      near(P.angles[i], Math.PI / orders[i], 1e-15, `${t}: and it is told so`);
    });
    // counter-clockwise as seen from outside: the middle is on the left of every side
    P.sides.forEach((side, i) => {
      for (let j = 0; j + 1 < side.length; j++) assert.ok(dot(cross(side[j], side[j + 1]), P.mid) > 0, `${t}: side ${i} runs counter-clockwise about the middle`);
    });
  }
});

test('the polygon: the sides of the triangles are the ones the solids have', () => {
  const sides = (o) => spherePolygon(o).sides.map((s) => Math.acos(dot(s[0], s[s.length - 1])));
  // ∗222: an octant, three quarter circles
  for (const s of sides([2, 2, 2])) near(s, Math.PI / 2, 1e-12, '∗222');
  // ∗22n: two quarter circles from the pole, and π/n of the equator between them (side 0 joins the two corners 2)
  for (let n = 2; n <= 9; n++) { const s = sides([2, 2, n]); near(s[0], Math.PI / n, 1e-12, `∗22${n}: the equator`); near(s[1], Math.PI / 2, 1e-12, `∗22${n}`); near(s[2], Math.PI / 2, 1e-12, `∗22${n}`); }
  // ∗332 (the tetrahedron): between its two 3-fold axes acos(1/3); from a 3-fold axis to a 2-fold one acos(1/√3)
  { const s = sides([3, 3, 2]); near(s[0], Math.acos(1 / 3), 1e-12, '∗332'); near(s[1], Math.acos(1 / Math.sqrt(3)), 1e-12, '∗332'); near(s[2], Math.acos(1 / Math.sqrt(3)), 1e-12, '∗332'); }
  // ∗432 (the cube): 4 to 3 acos(1/√3), 3 to 2 acos(√(2/3)), 2 to 4 π/4
  { const s = sides([4, 3, 2]); near(s[0], Math.acos(1 / Math.sqrt(3)), 1e-12, '∗432'); near(s[1], Math.acos(Math.sqrt(2 / 3)), 1e-12, '∗432'); near(s[2], Math.PI / 4, 1e-12, '∗432'); }
  // ∗532 (the icosahedron): 5 to 3 37.377°, 3 to 2 20.905°, 2 to 5 31.717°
  { const s = sides([5, 3, 2]), phi = (1 + Math.sqrt(5)) / 2; near(s[0] / DEG, 37.3774, 1e-4, '∗532'); near(s[1] / DEG, 20.9052, 1e-4, '∗532'); near(s[2], Math.atan(1 / phi), 1e-12, '∗532: from a 2-fold axis to a 5-fold one, atan(1/φ)'); }
});

test('the polygon: none where the sphere holds none', () => {
  for (const o of [[2, 3, 6], [2, 4, 4], [3, 3, 3], [2, 3, 7], [2, 3], [3, 2], [5], [2, 2, 2, 2], [2, Infinity], [Infinity, Infinity], [1, 1], [2, 2, 1]]) {
    assert.equal(spherePolygon(o), null, `∗${o.join(' ')}`);
    assert.equal(layRound(o), null, `∗${o.join(' ')}: nothing to lay`);
  }
});

test('the lay: a piece of one sphere, moved and not bent, as far as `reach` and no farther', () => {
  for (const [orders] of ALL) {
    const P = spherePolygon(orders), L = layRound(orders, 1.06), K = orders.length, t = tag(orders);
    near(len(L.mid), 1, 1e-12, `${t}: the middle`);
    for (let k = 0; k < 3; k++) near(L.c[k], -L.R * L.off * L.mid[k], 1e-12, `${t}: the sphere's middle lies behind the plate's, along the piece's middle`);
    // every point of the edge on the sphere of radius R about c
    let far = 0;
    for (const q of L.edge) {
      near(len(q.x), 1, 1e-12, `${t}: a unit vector`);
      near(len([q.u - L.c[0], q.v - L.c[1], q.h - L.c[2]]), L.R, 1e-12, `${t}: on the sphere`);
      for (let k = 0; k < 3; k++) near([q.u, q.v, q.h][k], L.c[k] + L.R * q.x[k], 1e-12, `${t}: where its unit vector says`);
      far = Math.max(far, Math.hypot(q.u, q.v, q.h));
    }
    near(far, 1.06, 1e-9, `${t}: the edge reaches 1.06 from the plate's middle`);
    near(L.bound, 1.06, 1e-12, `${t}: and that is its bound`);
    assert.ok(L.R * (1 - L.off) <= 1.06 + 1e-12, `${t}: its middle stands no farther`);
    // not bent: the angles between the edge's points are the polygon's own, and nothing is mirrored
    const flat = [];
    P.sides.forEach((side) => { for (let j = 0; j < (K === 0 ? side.length : side.length - 1); j++) flat.push(side[j]); });
    assert.equal(flat.length, L.edge.length, `${t}: as many points as the polygon's edge has`);
    for (let i = 0; i < flat.length; i += 7) for (let j = 0; j < flat.length; j += 11) near(dot(L.edge[i].x, L.edge[j].x), dot(flat[i], flat[j]), 1e-12, `${t}: the angle between two points is kept`);
    for (let i = 0; i < flat.length; i += 7) near(dot(L.edge[i].x, L.mid), dot(flat[i], P.mid), 1e-12, `${t}: and their angle from the middle`);
    const i1 = Math.floor(flat.length / 3), i2 = Math.floor((2 * flat.length) / 3);
    assert.ok(dot(cross(L.edge[0].x, L.edge[i1].x), L.edge[i2].x) * dot(cross(flat[0], flat[i1]), flat[i2]) > 0 || Math.abs(dot(cross(flat[0], flat[i1]), flat[i2])) < 1e-9, `${t}: not mirrored`);
    for (let i = 0; i < L.edge.length; i++) assert.ok(dot(cross(L.edge[i].x, L.edge[(i + 1) % L.edge.length].x), L.mid) > 0, `${t}: the edge still runs counter-clockwise about the middle`);
    // the sides and the corners index the edge
    assert.equal(L.sides.length, Math.max(1, K));
    let next = 0;
    for (const [a, b] of L.sides) { assert.equal(a, next, `${t}: the sides follow one another`); assert.ok(b >= a); next = b + 1; }
    assert.equal(next, L.edge.length, `${t}: and cover the edge`);
    assert.equal(L.corners.length, K);
    L.corners.forEach((c, i) => {
      assert.equal(c.at, L.sides[i][0], `${t}: corner ${i} opens side ${i}`);
      assert.equal(L.edge[c.at].corner, i);
      assert.equal(c.order, orders[i]);
      near(c.angle, Math.PI / orders[i], 1e-15, `${t}: its angle`);
      for (const k of ['u', 'v', 'h']) assert.equal(c[k], L.edge[c.at][k]);
    });
    assert.equal(L.edge.filter((q) => q.corner !== undefined).length, K, `${t}: no other point is a corner`);
    for (let i = 0; i < L.edge.length; i++) { const a = L.edge[i], b = L.edge[(i + 1) % L.edge.length]; assert.ok(Math.hypot(a.u - b.u, a.v - b.v, a.h - b.h) > 1e-6, `${t}: no point of the edge twice`); }
  }
});

test('the lay of a triangle: its middle to the front, its first side along the bottom, its lowest corner in the plate’s plane', () => {
  for (const [orders] of ALL.filter(([o]) => o.length === 3)) {
    const L = layRound(orders, 1.06), t = tag(orders);
    assert.deepEqual(L.mid, [0, 0, 1], `${t}: the middle faces the front`);
    let low = Infinity, shoe = 0;
    L.edge.forEach((q, i) => { low = Math.min(low, q.h); const n = L.edge[(i + 1) % L.edge.length]; shoe += q.u * n.v - n.u * q.v; });
    near(low, 0, 1e-12, `${t}: the lowest point of the edge is in the plate's plane`);
    assert.ok(L.corners.some((c) => Math.abs(c.h) < 1e-12 && Math.abs(Math.hypot(c.u, c.v) - 1.06) < 1e-9), `${t}: and it is a corner, 1.06 from the middle`);
    assert.ok(shoe > 0, `${t}: counter-clockwise from the front`);
    near(L.corners[0].v, L.corners[1].v, 1e-12, `${t}: side 0 is level`);
    assert.ok(L.corners[0].u < L.corners[1].u, `${t}: and runs to the right`);
    assert.ok(L.corners[2].v > L.corners[0].v, `${t}: the third corner above it`);
    near(L.off, Math.min(...L.corners.map((c) => dot(L.edge[c.at].x, L.mid))), 1e-12, `${t}: the plane is that of the farthest corner`);
  }
  // ∗222: the octant. Its sphere is 1.06 / sin(acos(1/√3)) across, and its three corners are in the plate's plane.
  const O = layRound([2, 2, 2], 1.06);
  near(O.off, 1 / Math.sqrt(3), 1e-12, 'the octant: its middle is acos(1/√3) from each corner');
  near(O.R, 1.06 / Math.sqrt(2 / 3), 1e-12, 'the octant: the radius of its sphere');
  for (const c of O.corners) near(c.h, 0, 1e-12, 'the octant: every corner in the plane');
  near(O.R * (1 - O.off), 1.06 * (Math.sqrt(3) - 1) / Math.sqrt(2), 1e-12, 'the octant: its middle stands 0.55 in front of its corners (the flat sheet it replaces stood 0.18)');
});

test('the lay of a lune and of the hemisphere: turned to the eye at home, so that all of the edge is in sight', () => {
  const H = homeAxes();
  near(len(H.e), 1, 1e-12, 'e'); near(len(H.r), 1, 1e-12, 'r'); near(len(H.up), 1, 1e-12, 'up');
  near(dot(H.e, H.r), 0, 1e-12, 'r is across the line of sight'); near(dot(H.e, H.up), 0, 1e-12, 'up too'); near(dot(H.r, H.up), 0, 1e-12, 'and they are square');
  // (on a plate: u to the right, v up, h to the front; turn.js has the eye at [-sin az cos el, cos az cos el, sin el]
  // in the world, and a plate's u is the world's -x, its v the world's z, its h the world's y)
  for (let k = 0; k < 3; k++) near(H.e[k], [Math.sin(HOME_EYE.az) * Math.cos(HOME_EYE.el), Math.sin(HOME_EYE.el), Math.cos(HOME_EYE.az) * Math.cos(HOME_EYE.el)][k], 1e-15, 'the eye');
  assert.ok(H.r[0] > 0.9 && H.up[1] > 0.9, 'the right is nearly u and up nearly v: the eye is near the front');
  for (let n = 2; n <= 12; n++) {
    const L = layRound([n, n], 1.06), t = `∗${n}${n}`;
    near(L.off, 0, 0, `${t}: the sphere's middle at the plate's`); near(L.R, 1.06, 1e-15, `${t}: its radius`);
    // both poles on the outline, at the left and the right of the picture
    near(dot(L.edge[L.corners[0].at].x, H.e), 0, 1e-12, `${t}: corner 0 on the outline`);
    near(dot(L.edge[L.corners[1].at].x, H.e), 0, 1e-12, `${t}: corner 1 on the outline`);
    near(dot(L.edge[L.corners[0].at].x, H.r), 1, 1e-12, `${t}: corner 0 at the right`);
    near(dot(L.edge[L.corners[1].at].x, H.r), -1, 1e-12, `${t}: corner 1 at the left`);
    near(Math.acos(dot(L.mid, H.e)), LUNE_DIP, 1e-12, `${t}: its middle is LUNE_DIP off the line of sight`);
    assert.ok(dot(L.mid, H.up) < 0, `${t}: below it`);
    // nothing of the piece hides its edge: the eye sees the outside of every point of it
    for (const q of L.edge) for (const s of [0.25, 0.5, 0.75, 1]) assert.ok(dot(roundPoint(L, q, s).n, H.e) > -1e-12, `${t}: a point faces the eye`);
  }
  {
    const L = layRound([], 1.06);
    near(L.off, DOME_SINK, 0, '∗: the sphere’s middle set below the plate’s'); near(L.R, 1.06 / Math.hypot(1, DOME_SINK), 1e-15, '∗: its radius');
    near(Math.acos(dot(L.mid, H.e)), DOME_TIP, 1e-12, '∗: its pole is DOME_TIP off the line of sight');
    assert.ok(DOME_TIP > Math.PI / 2 && DOME_TIP < (120 * Math.PI) / 180, '∗: past the upright, so the eye looks in under the edge');
    assert.ok(dot(L.mid, H.up) > 0.9, '∗: the dome stands up the picture');
    // the whole edge is in sight: from a point of it the line to the eye either leaves the sphere at once, or comes
    // out again below the edge, where there is no dome
    for (const q of L.edge) {
      const xe = dot(q.x, H.e);
      if (xe >= 0) continue;
      const out = [q.x[0] - 2 * xe * H.e[0], q.x[1] - 2 * xe * H.e[1], q.x[2] - 2 * xe * H.e[2]];
      assert.ok(dot(out, L.mid) < 0, '∗: a far point of the edge is seen through the opening');
    }
    // and the dome is about the middle of the picture: its top as far above the plate's middle as its edge is below
    const top = dot([L.c[0] + L.R * L.mid[0], L.c[1] + L.R * L.mid[1], L.c[2] + L.R * L.mid[2]], H.up);
    const low = Math.min(...L.edge.map((q) => dot([q.u, q.v, q.h], H.up)));
    assert.ok(top > 0.55 && low < -0.45 && Math.abs(top + low) < 0.2, `∗: the dome is about the middle of the picture (top ${top.toFixed(3)}, foot ${low.toFixed(3)})`);
  }
  // every corner of every triangle is in sight from the eye at home, too
  for (const [orders] of ALL.filter(([o]) => o.length === 3)) {
    const L = layRound(orders, 1.06), t = tag(orders);
    const X = L.corners.map((c) => L.edge[c.at].x), inside = (p) => X.every((x, i) => dot(cross(x, X[(i + 1) % 3]), p) > 1e-9);
    X.forEach((x, i) => {
      const xe = dot(x, H.e);
      if (xe >= 0) return;
      assert.ok(!inside([x[0] - 2 * xe * H.e[0], x[1] - 2 * xe * H.e[1], x[2] - 2 * xe * H.e[2]]), `${t}: corner ${i} is not behind the piece`);
    });
  }
});

test('a point of the piece: along the great circle from its middle to its edge, with the sphere’s own normal', () => {
  for (const [orders] of ALL) {
    const L = layRound(orders, 1.06), t = tag(orders), mid = [L.c[0] + L.R * L.mid[0], L.c[1] + L.R * L.mid[1], L.c[2] + L.R * L.mid[2]];
    const X = L.corners.map((c) => L.edge[c.at].x);
    for (let i = 0; i < L.edge.length; i += 5) {
      const q = L.edge[i], a = roundPoint(L, q, 0), b = roundPoint(L, q, 1);
      for (let k = 0; k < 3; k++) { near([a.u, a.v, a.h][k], mid[k], 1e-12, `${t}: at 0 the middle`); near([b.u, b.v, b.h][k], [q.u, q.v, q.h][k], 1e-12, `${t}: at 1 the edge`); }
      const w = Math.acos(Math.max(-1, Math.min(1, dot(L.mid, q.x))));
      for (const s of [0.2, 0.5, 0.8]) {
        const p = roundPoint(L, q, s);
        near(len(p.n), 1, 1e-12, `${t}: a unit normal`);
        for (let k = 0; k < 3; k++) near([p.u, p.v, p.h][k], L.c[k] + L.R * p.n[k], 1e-12, `${t}: on the sphere, the normal from its middle`);
        near(Math.acos(Math.max(-1, Math.min(1, dot(p.n, L.mid)))), s * w, 1e-9, `${t}: ${s} of the way`);
        near(dot(p.n, unit(cross(L.mid, q.x))), 0, 1e-12, `${t}: on the great circle of the middle and the edge point`);
        // inside the piece (a triangle: on the inner side of each of its sides)
        if (X.length === 3) X.forEach((x, j) => assert.ok(dot(cross(x, X[(j + 1) % 3]), p.n) > -1e-12, `${t}: inside side ${j}`));
      }
    }
  }
});

test('the six families of the sphere whose surface is a mirror polygon are drawn round, and no other', () => {
  const round = ['*', '*nn', '*22n', '*332', '*432', '*532'];
  const fams = Array.isArray(SPHERE_FAMILIES) ? SPHERE_FAMILIES.map((f) => (typeof f === 'string' ? f : f.family || f.key || f.id)) : Object.keys(SPHERE_FAMILIES);
  for (const f of round) assert.ok(fams.includes(f), `${f} is a family`);
  for (const family of fams) {
    const pcs = piecesSphere({ spec: { family, n: 5 } });
    assert.equal(pcs.length, 1, family);
    const isRound = !!(pcs[0].plate && pcs[0].plate.round);
    assert.equal(isRound, round.includes(family), `${family}: ${round.includes(family) ? 'round' : 'not round'}`);
    if (isRound) {
      assert.equal(pcs[0].shape, 'plate');
      assert.ok(!pcs[0].plate.interiorCones && !pcs[0].ends.length, `${family}: a mirror polygon and nothing else`);
      assert.ok(layRound(pcs[0].plate.corners), `${family}: the sphere holds its polygon`);
    }
  }
});

const figureOf = (text) => {
  const r = parseSignature(text), m = makeModel(r.sig || r), view = { orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) };
  const P = pose(build(view), view);
  return { m, P, plate: P.pieces[0].plate, piece: P.pieces[0] };
};

test('the figure: the plate of a mirror polygon of the sphere is the piece of the sphere, and its mesh lies on that sphere', () => {
  for (const [text, orders] of [['*', []], ['*22', [2, 2]], ['*33', [3, 3]], ['*77', [7, 7]], ['*222', [2, 2, 2]], ['*223', [2, 2, 3]], ['*229', [2, 2, 9]], ['*332', [3, 3, 2]], ['*432', [4, 3, 2]], ['*532', [5, 3, 2]]]) {
    const { P, plate, piece } = figureOf(text), L = layRound(orders, 1.06, orders.length === 2 ? 48 : orders.length === 3 ? 32 : 24);
    assert.equal(P.pieces.length, 1, `${text}: one piece`);
    assert.equal(piece.shape, 'plate', `${text}: a plate`);
    assert.ok(plate.round, `${text}: round`);
    near(plate.round.R, L.R, 1e-12, `${text}: the sphere's radius`);
    assert.equal(plate.hemisphere, false, `${text}: not the flattened dome`);
    assert.equal(plate.contour.length, 96, `${text}: 96 points of edge`);
    assert.equal(plate.contour.length, L.edge.length);
    plate.contour.forEach((q, i) => {
      for (const k of ['u', 'v', 'h']) near(q[k], L.edge[i][k], 1e-12, `${text}: the edge point ${i}`);
      assert.equal(q.mirror, true, `${text}: all of the edge is mirror`);
    });
    assert.equal(plate.cornerPts.length, orders.length, `${text}: corners`);
    plate.cornerPts.forEach((cp, i) => {
      assert.equal(cp.order, orders[i]); assert.equal(cp.ideal, false); near(cp.angle, Math.PI / orders[i], 1e-15, `${text}: corner angle`);
      // (a plate's u is the world's -x, its h the world's y, its v the world's z)
      for (let k = 0; k < 3; k++) near(cp.p[k], [-L.corners[i].u, L.corners[i].h, L.corners[i].v][k], 1e-12, `${text}: corner ${i} where the piece has it`);
      assert.equal(plate.contour[cp.contourIdx].corner, orders[i], `${text}: and the edge says so`);
    });
    assert.ok(plate.boundR >= 1.06 - 1e-9 && plate.boundR < 1.07, `${text}: bound ${plate.boundR}`);
    assert.equal(plate.interiorCones.length, 0); assert.equal(plate.arcs.length, 0); assert.equal(plate.halfFunnels.length, 0);
    // the mesh: its first 25 rows of 96 are the sheet. Every point of it on the sphere, with the sphere's normal.
    const mesh = buildExtendedMesh(P, {}), centre = [piece.c[0] - L.c[0], piece.c[1] + L.c[2], piece.c[2] + L.c[1]];
    assert.ok(mesh.verts.length / 12 >= 25 * 96, `${text}: a sheet of 25 rows`);
    for (let i = 0; i < 25 * 96; i++) {
      const o = 12 * i, p = [mesh.verts[o] - centre[0], mesh.verts[o + 1] - centre[1], mesh.verts[o + 2] - centre[2]];
      near(len(p), L.R, 1e-9, `${text}: a point of the sheet is on the sphere`);
      for (let k = 0; k < 3; k++) near(mesh.verts[o + 3 + k], p[k] / L.R, 1e-9, `${text}: and has the sphere's normal`);
    }
    // the rim and the beads follow the edge: nothing of the mesh is more than a bead from the sphere
    for (let i = 25 * 96; i < mesh.verts.length / 12; i++) {
      const o = 12 * i, d = len([mesh.verts[o] - centre[0], mesh.verts[o + 1] - centre[1], mesh.verts[o + 2] - centre[2]]);
      assert.ok(Math.abs(d - L.R) < 0.06, `${text}: the rim keeps to the edge (${d} against ${L.R})`);
    }
    for (const b of mesh.beads) near(len([b.c[0] - centre[0], b.c[1] - centre[1], b.c[2] - centre[2]]), L.R, 1e-9, `${text}: a corner's bead on the sphere`);
    assert.equal(mesh.beads.length, orders.length, `${text}: a bead at each corner`);
    for (let i = 0; i < mesh.verts.length; i++) assert.ok(Number.isFinite(mesh.verts[i]), `${text}: finite`);
  }
});

test('the other plates are as they were: no flat or hyperbolic polygon is drawn round, nor a plate with a cone point', () => {
  for (const text of ['*2222', '*632', '*442', '*333', '*237', '*2223', '3*', '5*', '2*3', '2*5', '3*2', '*3*', '22*', '4*2']) {
    const { P } = figureOf(text);
    for (const p of P.pieces) if (p.shape === 'plate') {
      assert.equal(p.plate.round, undefined, `${text}: not round`);
      for (const q of p.plate.contour) assert.equal(q.h, undefined, `${text}: its edge in the plate's plane`);
    }
  }
});

test('the words: a mirror polygon of the sphere is said to be the part of the sphere it is', () => {
  const name = (t) => { const r = parseSignature(t); return nameOf(r.sig || r); };
  assert.equal(name('*'), 'A disc: half of the sphere. Its edge is a mirror.');
  assert.equal(name('*22'), 'A disc: a quarter of the sphere. Its edge is a mirror with two corners of order 2.');
  assert.equal(name('*33'), 'A disc: a sixth of the sphere. Its edge is a mirror with two corners of order 3.');
  assert.equal(name('*222'), 'A disc: an eighth of the sphere. Its edge is a mirror with three corners of order 2.');
  assert.equal(name('*223'), 'A disc: a twelfth of the sphere. Its edge is a mirror with corners of orders 2, 2 and 3.');
  assert.equal(name('*55'), 'A disc: a tenth of the sphere. Its edge is a mirror with two corners of order 5.');
  assert.equal(name('*332'), 'A disc: one part in 24 of the sphere. Its edge is a mirror with corners of orders 3, 3 and 2.');
  assert.equal(name('*432'), 'A disc: one part in 48 of the sphere. Its edge is a mirror with corners of orders 4, 3 and 2.');
  assert.equal(name('*532'), 'A disc: one part in 120 of the sphere. Its edge is a mirror with corners of orders 5, 3 and 2.');
  // (the page's line joins the name and "Spherical orbifolds are rigid: no number changes its shape." when both fit in
  // 155 characters: they do, to two corners of order 99 and to ∗22(99))
  for (const t of ['*', '*22', '*222', '*532', '*(12)(12)', '*22(12)', '*(99)(99)', '*22(99)']) assert.ok(name(t).length + 60 <= 155, `${t}: the line has room (${name(t).length})`);
  // and no other disc is: flat and hyperbolic polygons, discs with a cone point
  for (const t of ['*2222', '*632', '*237', '3*', '2*3', '3*2', '22*']) assert.doesNotMatch(name(t), /of the sphere/, t);
});

test('the eye at home is told in one place', () => {
  assert.deepEqual(EYE0, { az: HOME_EYE.az, el: HOME_EYE.el, zoom: 1 }, 'the stage takes its home view from round-plate.js');
  // (the page's own copy, for the address: the same two numbers. page.js is the page itself, which no test can import)
  const page = pageSrc();
  assert.ok(page.includes(`const EYE0 = { az: ${HOME_EYE.az}, el: ${HOME_EYE.el}, zoom: 1, roll: 0 };`), 'and the page’s copy agrees');
});
