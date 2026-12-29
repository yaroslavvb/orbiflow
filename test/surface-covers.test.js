// "168 copies of 237 make up Klein's surface", says the information card of 237: each such line of src/surface-views.js (COVERS) that rests on a regular map, or on a sphere less the points where a surface has
// its ends, is held here to what the map's own symmetries give (tools/lib/quotients.mjs). That the Euler numbers divide is not enough: 2225 and 445 have the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, quotientsOf } from '../tools/lib/quotients.mjs';
import { copiesIn, lines, surfaceKey } from '../src/surface-views.js';
import { SHAPES } from '../src/surface-shapes.js';
import { meshOf, kindOf, linesOf } from '../src/surface-mesh.js';
import { parseSignature } from '../src/signature.js';

/** Which map each drawing is, by its corners, sides and faces. */
const IS = {
  lawson: 'lawson', eightfold_way: 'klein', klein_tetra: 'klein', klein_snub: 'klein', dyck_octahedra: 'dyck', gordan_tunnels: 'bring', dodecadodeca: 'bring', great_dodecahedron: 'great', stellated_dodeca: 'great',
  clebsch: 'stott', boole_stott: 'stott', octahemioctahedron: 'octahemi', schwarz_p: 'cell', schwarz_d: 'cell', gyroid: 'cell', mucube: 'cell',
  trinoid: 'noid_3', noid_4: 'noid_4', noid_5: 'noid_5', noid_6: 'noid_6', ideal_tetrahedron: 'tetrahedron', tetranoid: 'tetrahedron', monkey_pants: 'tetrahedron', ideal_octahedron: 'octahedron', ideal_icosahedron: 'icosahedron',
  lawson_k33: 'lawson_22', lawson_41: 'lawson_41', lawson_51: 'lawson_51', trefoil_page: 'page_23', solomon_page: 'page_24', cinquefoil_page: 'page_25', hexafoil_page: 'page_26', triple_page: 'page_33', fermat_cubic: 'page_33', sextic_page: 'page_36', calabi_yau: 'fermat_5',
};
/** Schwarz's D is his film on four edges of a tetrahedron, turned over about each of them again and again (1865): it stands over that film by how it is made. Those half-turns alone do not give all the shifts of
    the cell, so it is not among what the cell stands over. */
const AS_MADE = new Set(['*3333 schwarz_d']);
/** A funnel is a cusp to the group, and half a funnel, in a mirror, half a cusp. */
const cusped = (typed) => (typed === '*|*|*' ? '*iii' : typed.replaceAll('f', 'i'));
const keyOf = (typed) => surfaceKey(parseSignature(typed === '1' ? '' : typed));

test('the counting itself: the P surface has 131 kinds of symmetry, and the cube\'s group 33', () => {
  const cell = quotientsOf(MAPS.cell()), octahemi = quotientsOf(MAPS.octahemi());
  assert.deepEqual([cell.length, octahemi.length], [131, 33]);
  assert.ok(cell.some((q) => q.sig === 'ooo' && q.n === 1) && octahemi.some((q) => q.sig === 'o' && q.n === 1));
  // Klein's surface: 168 turns, and the largest quotients are the triangle itself and its double
  const klein = quotientsOf(MAPS.klein()).sort((a, b) => b.n - a.n);
  assert.deepEqual(klein.slice(0, 2).map((q) => [keyOf(q.sig), q.n]), [[keyOf('*237'), 336], [keyOf('237'), 168]]);
});

test('every cover that is a regular map, or a sphere less a few points, stands over the surface that it is listed under, and of so many copies', () => {
  const made = new Map();
  let held = 0;
  for (const { typed, id, base } of lines()) {
    if (!base || !IS[id] || AS_MADE.has(`${typed} ${id}`)) continue;
    const name = IS[id];
    if (!made.has(name)) made.set(name, new Set(quotientsOf(MAPS[name]()).map((q) => `${keyOf(q.sig)} ${q.n}`)));
    const all = made.get(name), key = keyOf(cusped(typed)), n = copiesIn(base, parseSignature(typed));
    // (a piece of what has no end is no number of copies)
    assert.ok(n === null ? [...all].some((q) => q.startsWith(key + ' ')) : all.has(`${key} ${n}`), `${n ?? 'no end of'} copies of ${typed} are to make up ${id}`);
    held++;
  }
  assert.ok(held > 90, `${held} lines`);
  assert.equal(made.size, new Set(Object.values(IS)).size, 'every map is asked');
});

test('Petersen\'s graph leaves a surface with three handles in one piece, a disc with thirty sides, three at a corner: thirty copies of 2,3,30', () => {
  const mesh = meshOf(SHAPES.petersen), lines = linesOf(SHAPES.petersen), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], far = (p, q) => Math.hypot(...sub(p, q));
  // the corners: where the open lines end. Six of them lie on the closed one, which they cut into six sides
  const corners = [], cornerAt = (p) => { let i = corners.findIndex((q) => far(p, q) < 1e-6); if (i < 0) i = corners.push(p) - 1; return i; }, ring = lines.find((l) => l.closed).points;
  const sides = lines.filter((l) => !l.closed).map(({ points }) => [cornerAt(points[0]), cornerAt(points.at(-1))]), on = corners.map((p, i) => [i, ring.reduce((best, q, j) => (far(p, q) < far(p, ring[best]) ? j : best), 0)]).filter(([i, j]) => far(corners[i], ring[j]) < 0.02).sort((a, b) => a[1] - b[1]).map(([i]) => i);
  on.forEach((i, k) => sides.push([i, on[(k + 1) % on.length]]));
  const next = corners.map((_, i) => sides.filter((s) => s.includes(i)).map((s) => s[0] + s[1] - i));
  assert.deepEqual([corners.length, sides.length, on.length], [10, 15, 6]);
  assert.ok(next.every((l) => new Set(l).size === 3), 'three sides at every corner, to three others');
  // (of all such graphs with ten corners Petersen's alone has no way round of three or four sides)
  for (const [i, l] of next.entries()) for (const a of l) for (const b of l) if (a < b) assert.ok(!next[a].includes(b) && !next[a].some((c) => c !== i && next[b].includes(c)), 'no way round shorter than five');
  // what the lines leave: triangles are joined over an edge unless a line passes between their middles
  const { pos, nrm, tri } = mesh, P = (v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], n = tri.length / 3, mid = (t) => [0, 1, 2].map((k) => (pos[3 * tri[3 * t] + k] + pos[3 * tri[3 * t + 1] + k] + pos[3 * tri[3 * t + 2] + k]) / 3), W = 0.08, near = new Map(), box = (p) => p.map((x) => Math.floor(x / W)).join();
  for (const { points, closed } of lines) for (let i = closed ? 0 : 1; i < points.length; i++) {
    const a = points.at(i - 1), b = points[i], lo = a.map((x, k) => Math.floor(Math.min(x, b[k]) / W) - 1), hi = a.map((x, k) => Math.floor(Math.max(x, b[k]) / W) + 1);
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = [x, y, z].join(); near.set(k, [...(near.get(k) || []), [a, b]]); }
  }
  const passes = (p, q, N) => (near.get(box(p)) || []).some(([a, b]) => { const d = sub(q, p), e = sub(b, a); return Math.abs(dot(sub(a, p), N)) < 0.05 && dot(cross(d, sub(a, p)), N) * dot(cross(d, sub(b, p)), N) <= 0 && dot(cross(e, sub(p, a)), N) * dot(cross(e, sub(q, a)), N) <= 0; });
  const up = Array.from({ length: n }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, over = new Map();
  for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) {
    const a = tri[3 * t + e], b = tri[3 * t + ((e + 1) % 3)], k = a < b ? `${a} ${b}` : `${b} ${a}`, s = over.get(k);
    if (s === undefined) { over.set(k, t); continue; }
    const N = [0, 1, 2].map((i) => (nrm[3 * a + i] + nrm[3 * b + i]) / 2), m = P(a).map((x, i) => (x + P(b)[i]) / 2);
    if (!passes(m, mid(s), N) && !passes(m, mid(t), N)) up[top(s)] = top(t);
  }
  const size = new Map();
  for (let t = 0; t < n; t++) size.set(top(t), (size.get(top(t)) || 0) + 1);
  // (a corner may shut in the triangle that it lies in)
  const [most, ...rest] = [...size.values()].sort((a, b) => b - a);
  assert.ok(most > 0.99 * n && rest.every((k) => k < 4), `one piece, not ${size.size} of ${[most, ...rest].slice(0, 5)} triangles`);
  // -4 = 10 - 15 + 1: so the one piece counts 1, and is a disc
  assert.equal(kindOf(mesh).chi, -4);
  assert.equal(copiesIn('ooo', parseSignature('2,3,30')), 30);
});

/** The motions, turns and reflections both, that carry a list of points to itself, as matrices of three rows. */
function symmetriesOf(P) {
  const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mid = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length), Q = P.map((p) => sub(p, mid)), size = Math.max(...Q.map((p) => Math.hypot(...p))), near = (x) => Math.abs(x) < 1e-4 * size * size;
  // (three points that are not in a plane with the middle: where they go says all)
  const most = (of) => Q.reduce((s, q) => (of(q) > of(s) ? q : s)), first = most((q) => dot(q, q)), second = most((q) => Math.hypot(...cross(first, q))), base = [first, second, most((q) => Math.abs(dot(cross(first, second), q)))];
  const G = base.map((a) => base.map((b) => dot(a, b))), [a, b, c] = base, det = dot(cross(a, b), c), dual = [cross(b, c), cross(c, a), cross(a, b)].map((v) => v.map((x) => x / det)), out = [];
  for (const x of Q) {
    if (!near(dot(x, x) - G[0][0])) continue;
    for (const y of Q) {
      if (!near(dot(y, y) - G[1][1]) || !near(dot(x, y) - G[0][1])) continue;
      for (const z of Q) {
        if (!near(dot(z, z) - G[2][2]) || !near(dot(x, z) - G[0][2]) || !near(dot(y, z) - G[1][2])) continue;
        const M = [0, 1, 2].map((i) => [0, 1, 2].map((j) => x[i] * dual[0][j] + y[i] * dual[1][j] + z[i] * dual[2][j]));
        if (Q.every((q) => { const p = M.map((r) => dot(r, q)); return Q.some((w) => Math.hypot(...sub(w, p)) < 1e-3 * size); })) out.push(M);
      }
    }
  }
  return out;
}
/** The surface that a ball leaves under a group of motions, as one types it: the points that some turn holds are cone points, or corners where a mirror goes through them too. */
function ofBall(all) {
  const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]), trace = (M) => M[0][0] + M[1][1] + M[2][2];
  const go = (M, p) => M.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-2, turns = all.filter((M) => det(M) > 0 && trace(M) < 2.999), mirrors = all.filter((M) => det(M) < 0 && Math.abs(trace(M) - 1) < 1e-3), poles = [];
  for (const M of turns) {
    // (the axis: a turn plus its inverse, plus so much of standing still, sends everything along it)
    const t = trace(M), A = M.map((r, i) => r.map((x, j) => x + M[j][i] + (i === j ? 1 - t : 0))), v = A.reduce((s, r) => (Math.hypot(...r) > Math.hypot(...s) ? r : s)), l = Math.hypot(...v);
    for (const s of [1, -1]) { const p = v.map((x) => (s * x) / l); if (!poles.some((q) => same(p, q))) poles.push(p); }
  }
  const cones = [], corners = [], done = [];
  for (const p of poles) {
    if (done.some((q) => same(p, q))) continue;
    for (const M of all) done.push(go(M, p));
    const n = 1 + turns.filter((M) => same(go(M, p), p)).length;
    (mirrors.some((M) => same(go(M, p), p)) ? corners : cones).push(n);
  }
  const word = (l) => l.sort((a, b) => b - a).map((v) => (v > 9 ? `(${v})` : v)).join('');
  return (word(cones) + (mirrors.length ? '*' + word(corners) : all.length > turns.length + 1 ? 'x' : '')) || '1';
}

test('a solid that stands for a surface of the ball has just the turns and mirrors that the surface is named for', () => {
  let held = 0;
  for (const { typed, id, base } of lines()) {
    const { faces } = SHAPES[id];
    if (base !== '1' || !faces) continue;
    const points = [...new Map(faces().flat().map((p) => [p.map((x) => Math.round(x * 1e4)).join(), p])).values()], all = symmetriesOf(points), whole = ofBall(all), det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]), turned = ofBall(all.filter((M) => det(M) > 0));
    // (the cube stands under *432 with its mirrors, and under 432 by its turns alone)
    assert.ok([whole, turned].some((s) => keyOf(s) === keyOf(typed)), `${id} has the symmetries of ${whole}, by its turns ${turned}, and is listed under ${typed}`);
    held++;
  }
  assert.ok(held >= 16, `${held} lines`);
});
