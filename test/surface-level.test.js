// The makers of the drawings' meshes (Mon 28 Dec 2026): an equation (src/surface-level.js), flat faces (src/surface-solid.js),
// a map of the whole sphere (src/surface-spread.js). Each is tried on shapes whose surface is known from the books, and what
// could go wrong unseen is counted: a point off the surface, a wall that touches the wall beside it, a rim with a notch, a
// face that is not sewn to the next, a line in red where nothing passes through anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { levelMesh, within } from '../src/surface-level.js';
import { solidMesh, crossingsOfFaces, facesOf } from '../src/surface-solid.js';
import { spreadMesh } from '../src/surface-spread.js';
import { meshOf, kindOf, rimsOf } from '../src/surface-mesh.js';

const cube = (r) => [[-r, -r, -r], [r, r, r]];
let made = 0;
/** The surface that a mesh is, counted: 'o1*0x0'. */
const surface = (mesh, more = {}) => { const k = kindOf(meshOf({ id: `tried-${++made}`, closed: true, sides: 2, mesh: () => mesh, ...more })); return `o${k.handles}*${k.rims}x${k.cross}`; };
const at = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
const edges = ({ pos, tri }) => { const out = []; for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = at(pos, tri[t + c]), b = at(pos, tri[t + ((c + 1) % 3)]); out.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); } return out.sort((x, y) => x - y); };

test('an equation: its points lie on it, are lit by it, and lie evenly', () => {
  const ball = levelMesh({ f: (x, y, z) => x * x + y * y + z * z - 1, box: cube(1.2), cells: 24 }), n = ball.pos.length / 3;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = at(ball.pos, i), q = at(ball.nrm, i);
    assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-7, `a point ${Math.hypot(...p) - 1} off the ball`);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5, 'its light leads straight out');
  }
  for (let t = 0; t < ball.tri.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(ball.pos, ball.tri[t + k])), u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    area += Math.hypot(...m) / 2;
    assert.ok(m[0] * a[0] + m[1] * a[1] + m[2] * a[2] > 0, 'counter-clockwise for who stands outside');
  }
  assert.ok(Math.abs(area - 4 * Math.PI) < 0.01 * 4 * Math.PI, `its size is ${area}`);
  assert.equal(surface(ball), 'o0*0x0');
  const L = edges(ball), of = (q) => L[Math.floor(q * L.length)];
  assert.ok(of(0.99) < 2 * of(0.5) && of(0.01) > 0.45 * of(0.5), `the edges run from ${of(0.01)} by ${of(0.5)} to ${of(0.99)}`);
});

test('an equation: the surface has the handles that the books give it', () => {
  assert.equal(surface(levelMesh({ f: (x, y, z) => (Math.hypot(x, y) - 1) ** 2 + z * z - 0.16, box: cube(1.5), cells: 32 })), 'o1*0x0');
  // the cube's frame, x^4 + y^4 + z^4 - 1.35 (x^2 + y^2 + z^2) + 0.62: twelve bars and eight corners, so five handles
  assert.equal(surface(levelMesh({ f: (x, y, z) => x ** 4 + y ** 4 + z ** 4 - 1.35 * (x * x + y * y + z * z) + 0.62, box: cube(1.5), cells: 44 })), 'o5*0x0');
  // two walls hardly farther apart than a cell is wide stay two (a cup's): a hollow ball is no surface in one piece, but each of its two is a ball
  const shell = levelMesh({ f: (x, y, z) => Math.abs(Math.hypot(x, y, z) - 1) - 0.065, box: cube(1.2), cells: 24 }), from = new Map();
  const top = (v) => { while (from.get(v) !== v) v = from.get(v); return v; };
  for (const v of shell.tri) if (!from.has(v)) from.set(v, v);
  for (let t = 0; t < shell.tri.length; t += 3) for (const [a, b] of [[0, 1], [1, 2]]) from.set(top(shell.tri[t + a]), top(shell.tri[t + b]));
  assert.equal(new Set([...from.keys()].map(top)).size, 2, 'the outer wall and the inner one share no point');
});

test('an equation: a plate thinner than a layer of the blocks that are asked first is not passed over', () => {
  // (a disc 0.1 thick half way between two layers of their corners: each corner of a block says the same number. It came out as a ring until Mon 28 Dec 2026)
  for (const [half, cells] of [[0.05, 24], [0.08, 24], [0.05, 32]]) {
    const plate = { id: `plate-${half}-${cells}`, closed: true, mesh: () => levelMesh({ f: (x, y, z) => Math.max(Math.abs(z) - half, Math.hypot(x, y) - 1), box: [[-1.2, -1.2, -0.2], [1.2, 1.2, 0.2]], cells }) }, k = kindOf(meshOf(plate));
    assert.deepEqual([k.handles, k.rims, k.cross], [0, 0, 0], plate.id);
  }
});

test('an equation cut off: it ends on clean lines, and there', () => {
  // Schwarz's P in its cube: a sphere with six rims, each on a face of the cube
  const wall = cube(Math.PI), P = levelMesh({ f: (x, y, z) => -(Math.cos(x) + Math.cos(y) + Math.cos(z)), box: cube(1.12 * Math.PI), cells: 40, keep: within(wall) });
  assert.equal(surface(P, { closed: false }), 'o0*6x0');
  const mesh = { pos: P.pos, tri: Uint32Array.from(P.tri), weld: Int32Array.from({ length: P.pos.length / 3 }, (_, i) => i), id: 'P' }, rims = rimsOf(mesh);
  for (const rim of rims) {
    const on = [0, 1, 2].filter((k) => rim.points.every((p) => Math.abs(Math.abs(p[k]) - Math.PI) < 1e-6));
    assert.equal(on.length, 1, 'a rim lies in one face');
    const steps = rim.points.map((p, i) => { const q = rim.points[(i + 1) % rim.points.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); });
    assert.ok(Math.min(...steps) > 0.1 * Math.max(...steps), `no notch: its steps run from ${Math.min(...steps)} to ${Math.max(...steps)}`);
  }
});

const signs = (p) => { const out = new Map(); for (let s = 0; s < 8; s++) { const q = p.map((v, i) => (s >> i & 1 ? -v : v)); out.set(q.map((v) => v + 0).join(), q); } return [...out.values()]; };
/** The corners of V in the plane at height h along n, in order round it. */
function ringAt(V, n, h) {
  const l = Math.hypot(...n), u = n.map((v) => v / l), on = V.filter((p) => Math.abs(p[0] * u[0] + p[1] * u[1] + p[2] * u[2] - h) < 1e-6), m = [0, 1, 2].map((k) => on.reduce((s, p) => s + p[k], 0) / on.length);
  const a = on[0].map((v, k) => v - m[k]), b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]], turn = (p) => { const d = p.map((v, k) => v - m[k]); return Math.atan2(d[0] * b[0] + d[1] * b[1] + d[2] * b[2], d[0] * a[0] + d[1] * a[1] + d[2] * a[2]); };
  return on.sort((p, q) => turn(p) - turn(q));
}

test('flat faces: the surface is the one that its corners, edges and faces count to, and red is where faces pass through each other', () => {
  const V = signs([1, 1, 1]), box = facesOf(V, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].map((r) => r.map((i) => V.findIndex((p) => p.join() === [i & 4 ? 1 : -1, i & 2 ? 1 : -1, i & 1 ? 1 : -1].join()))));
  assert.equal(surface(solidMesh(box)), 'o0*0x0');
  assert.deepEqual(crossingsOfFaces(box), [], 'an edge is no crossing');
  // the heptahedron (Reinhardt, 1885): four triangles and the three squares of an octahedron. 6 - 12 + 7 = 1: the projective plane, which passes through itself along the three axes
  const O = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(signs), hepta = [...signs([1, 1, 1]).filter((d) => d[0] * d[1] * d[2] > 0).map((n) => ringAt(O, n, 1 / Math.sqrt(3))), ...[[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((n) => ringAt(O, n, 0))];
  assert.equal(surface(solidMesh(hepta), { sides: 1 }), 'o0*0x1');
  const lines = crossingsOfFaces(hepta);
  assert.equal(lines.length, 3);
  for (const { points: [a, b] } of lines) assert.ok(Math.abs(Math.hypot(...a.map((v, k) => v - b[k])) - 2) < 1e-4, 'an axis from corner to corner');
  // the cuboctahedron's hexagons with its triangles, 12 - 24 + 12 = 0, two-sided: a torus; with its squares, 12 - 24 + 10 = -2, one-sided: four cross-caps
  const C = [[1, 1, 0], [1, 0, 1], [0, 1, 1]].flatMap(signs), diag = signs([1, 1, 1]), hexa = diag.filter((d) => d[0] > 0).map((n) => ringAt(C, n, 0));
  assert.equal(surface(solidMesh([...diag.map((n) => ringAt(C, n, 2 / Math.sqrt(3))), ...hexa])), 'o1*0x0');
  assert.equal(surface(solidMesh([...[[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(signs).map((n) => ringAt(C, n, 1)), ...hexa]), { sides: 1 }), 'o0*0x4');
  // and a box with its lid off is refused
  assert.throws(() => solidMesh(box.slice(1)), /has 1 faces/);
});

test('flat faces: the edges are rounded by a hair, inside the solid, and every point is lit', () => {
  const T = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], faces = T.map((_, i) => { const r = T.filter((__, k) => k !== i), n = T[i].map((v) => -v), m = ringAt(T, n, 1 / Math.sqrt(3)); return m.length === 3 ? m : r; }), mesh = solidMesh(faces, { round: 0.06 });
  assert.equal(surface(mesh), 'o0*0x0');
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const p = mesh.pos.slice(i, i + 3), n = mesh.nrm.slice(i, i + 3);
    assert.ok(T.every((t) => -(p[0] * t[0] + p[1] * t[1] + p[2] * t[2]) / Math.sqrt(3) < 1 / Math.sqrt(3) + 1e-6), 'inside its four faces');
    assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
    assert.ok(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > 0, 'lit from outside');
  }
});

test('a map of the whole sphere: the points come where it is drawn out', () => {
  // (a ball with a long nose: the nose gets its points, and no edge is longer than asked)
  const nose = ([x, y, z]) => { const s = 1 + 3 * Math.exp(-12 * (1 - z)); return [x, y, z * s]; }, mesh = spreadMesh(nose, { long: 0.2 }), L = edges(mesh);
  assert.equal(surface(mesh), 'o0*0x0');
  assert.ok(L.at(-1) <= 0.2 * 1.0001, `an edge of ${L.at(-1)}`);
  assert.ok(mesh.pos.filter((v, i) => i % 3 === 2 && v > 1.2).length > 60, 'the nose has its own points');
});

test('flat faces: every triangle runs counter-clockwise for who stands outside, and no corner stands out', () => {
  // (until the afternoon of Mon 28 Dec 2026 the caps on the corners ran either way, so that a carton cut open showed specks of its inside; and each was a knob in the outline)
  const V = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z]))), cube = facesOf(V, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]), { pos, nrm, tri } = solidMesh(cube, { round: 0.1 });
  const at = (L, v) => [L[3 * v], L[3 * v + 1], L[3 * v + 2]];
  for (let k = 0; k < tri.length; k += 3) {
    const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]], [p, q, r] = [a, b, c].map((v) => at(pos, v)), u = q.map((x, i) => x - p[i]), v = r.map((x, i) => x - p[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const light = [a, b, c].map((w) => at(nrm, w)).reduce((s, w) => s.map((x, i) => x + w[i]));
    assert.ok(n[0] * light[0] + n[1] * light[1] + n[2] * light[2] >= -1e-9, `triangle ${k / 3}`);
  }
  // seen along a diagonal the corner is rounded off: nothing reaches past where a ball of that radius would, by more than a hair
  let far = 0;
  for (let i = 0; i < pos.length / 3; i++) far = Math.max(far, Math.hypot(...at(pos, i)));
  assert.ok(far < Math.sqrt(3) - 0.3 * 0.1 && far > Math.sqrt(3) * 0.9 , String(far));
});
