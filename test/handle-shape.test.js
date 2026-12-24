// The closed surface with two or three holes as the printed drawing has it (src/handle-shape.js, handle-sheet.js). How it opens, and its open tile's
// copies: test/open-way.test.js, test/open-tiling.test.js. His notes of Tue 22 Dec 2026, 12:04 ("the OOO, the torus with 3 holes: first of all, maybe I need a more
// aesthetically pleasing shape") and 12:28 ("for the triple O the pattern is not being used").
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, refresh } from '../src/model.js';
import { handleShape } from '../src/handle-shape.js';
import { doubleDomain } from '../src/double-domain.js';
import { createDoubleMesh } from '../src/double-mesh.js';
import { createTripleMesh, tripleDomain } from '../src/triple-domain.js';
import { apply, fromDisc, inv, matDiff, mdot } from '../src/hyp.js';

const SURFACES = [['oo', 2, doubleDomain, createDoubleMesh], ['ooo', 3, tripleDomain, createTripleMesh]];
const closedOf = (sig, domainOf, meshOf) => { const m = makeModel(sig), d = domainOf(m); return { m, d, mesh: meshOf(d) }; };
const reach = (pos, a) => { let m = -Infinity; for (let j = 0; j < pos.length; j += 3) m = Math.max(m, pos[j] * Math.cos(a) + pos[j + 1] * Math.sin(a)); return m; };
/** The closed figure about its own middle, its handles' tips at 1 (it stands a little off that middle, to stand well in the picture: double-mesh.js). */
function aboutItsMiddle(pos, g) {
  const ways = Array.from({ length: g }, (_, i) => (2 * Math.PI * i) / g), far = ways.map((a) => reach(pos, a)), size = far.reduce((s, v) => s + v, 0) / g;
  const c = [Math.cos, Math.sin].map((f) => (2 / g) * ways.reduce((s, a, i) => s + (1 - far[i] / size) * f(a), 0) * (g === 2 ? 0.5 : 1));
  return pos.map((v, j) => v / size + (j % 3 < 2 ? c[j % 3] : 0));
}
/** The turn between the normals of two triangles that share an edge, and the edges themselves, of a welded mesh. */
function edgesOf({ pos, tri }) {
  const ids = new Map(), weld = [], edges = new Map(), normals = [];
  for (let j = 0; j < pos.length; j += 3) { const k = pos[j] + ',' + pos[j + 1] + ',' + pos[j + 2]; if (!ids.has(k)) ids.set(k, j / 3); weld.push(ids.get(k)); }
  for (let j = 0; j < tri.length; j += 3) {
    const [a, b, c] = [tri[j], tri[j + 1], tri[j + 2]].map((v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    normals.push(n.map((v) => v / l));
    for (let k = 0; k < 3; k++) { const p = weld[tri[j + k]], q = weld[tri[j + (k + 1) % 3]], key = Math.min(p, q) * weld.length + Math.max(p, q); if (!edges.has(key)) edges.set(key, []); edges.get(key).push(j / 3); }
  }
  return { edges, normals, points: ids.size, weld };
}

test('the closed surface is one sheet with its holes, smooth at every seam and fine enough to show no facet', () => {
  for (const [sig, g, domainOf, meshOf] of SURFACES) {
    const { mesh } = closedOf(sig, domainOf, meshOf), closed = mesh.at(1), { edges, normals, points } = edgesOf(closed);
    assert.equal(points - edges.size + closed.tri.length / 3, 2 - 2 * g, sig + ': the Euler characteristic of its genus');
    let turn = 0;
    for (const [a, b, ...more] of edges.values()) {
      assert.ok(b !== undefined && !more.length, sig + ': an edge is not shared by two triangles');
      turn = Math.max(turn, Math.acos(Math.min(1, normals[a].reduce((s, v, i) => s + v * normals[b][i], 0))));
    }
    // (the fold's mesh had creases of 40 degrees and more where two pairs of pants met)
    assert.ok(turn < 0.3, `${sig}: two triangles meet at ${(turn * 180 / Math.PI).toFixed(1)} degrees`);
    // How far an outline of the mesh can stand off the surface: a step's square over eight radii. The figure is some 965 device pixels
    // from its middle to a tip at his laptop (1082 px high, two to one).
    const body = handleShape(g).body, out = [0, 0, 0], pos = aboutItsMiddle(closed.pos, g);
    let off = 0;
    for (const key of edges.keys()) {
      const n = pos.length / 3, p = Math.floor(key / n), q = key % n, mid = [0, 1, 2].map((i) => (pos[3 * p + i] + pos[3 * q + i]) / 2);
      body.at(mid[0], mid[1], out);
      off = Math.max(off, Math.abs(out[0] - mid[2] ** 2) / Math.hypot(out[1], out[2], 2 * mid[2]));
    }
    assert.ok(965 * off < 1.3, `${sig}: ${(965 * off).toFixed(2)} device pixels off the surface`);
  }
});

test('its holes are round, as wide as its tubes are thick, and it has the symmetry of its handles', () => {
  for (const [sig, g, domainOf, meshOf] of SURFACES) {
    const closed = closedOf(sig, domainOf, meshOf).mesh.at(1).pos, pos = aboutItsMiddle(closed, g), { body } = handleShape(g), out = [0, 0, 0], V = (x, y) => body.at(x, y, out)[0];
    const root = (lo, hi, f) => { for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if ((f(m) > 0) === (f(lo) > 0)) lo = m; else hi = m; } return (lo + hi) / 2; };
    const near = root(0.15, 0.4, (x) => V(x, 0)), far = root(0.6, 0.9, (x) => V(x, 0)), tip = root(0.8, 1.05, (x) => V(x, 0)), c = (near + far) / 2, r = (far - near) / 2;
    assert.ok(Math.abs(tip - 1) < 2e-3 && V(c + r / 2, 0) < 0 && V(c - r / 2, 0) < 0, `${sig}: ${near} ${far} ${tip}`);
    for (let a = 0; a < 2 * Math.PI; a += 0.3) { const q = root(0.5 * r, 1.6 * r, (s) => V(c + s * Math.cos(a), s * Math.sin(a))); assert.ok(Math.abs(q / r - 1) < 0.02, `${sig}: a hole is not round (${q / r})`); }
    assert.ok(Math.abs((tip - far) / (2 * r) - 0.8) < 0.15, `${sig}: tube ${tip - far}, hole ${2 * r}`);
    // front and back, and hole for hole: the farthest point from the middle in each direction of the symmetry is alike
    for (let i = 1; i < g; i++) for (const a of [0, 0.4, 0.9]) assert.ok(Math.abs(reach(pos, a) - reach(pos, a + (2 * Math.PI * i) / g)) < 1e-4);
    // it fills the ball it is seen in, and stands in the middle of the picture to a tenth of that
    assert.ok(Math.abs(Math.max(...Array.from({ length: closed.length / 3 }, (_, i) => Math.hypot(...closed.slice(3 * i, 3 * i + 3)))) - 1) < 1e-6);
    for (const a of [0, Math.PI / 2]) assert.ok(Math.abs(reach(closed, a) - reach(closed, a + Math.PI)) < 0.2, `${sig}: ${reach(closed, a)} and ${reach(closed, a + Math.PI)}`);
    let up = 0, down = 0; for (let j = 2; j < pos.length; j += 3) { up = Math.max(up, pos[j]); down = Math.min(down, pos[j]); }
    assert.ok(Math.abs(up + down) < 1e-6);
  }
});

test('each pair of pants lies round its own hole, the front hexagons in front and the back ones behind', () => {
  for (const [sig, g, domainOf, meshOf] of SURFACES) {
    const { m, d, mesh } = closedOf(sig, domainOf, meshOf), { pos, uv } = mesh.at(1), n = pos.length / 3;
    const inHex = (y, piece, p) => { const q = apply(inv(d.frames[y][piece]), p); return Math.max(...m.geo.hex[y].sides.map((s) => mdot(q, s.n))) < 1e-7; };
    const count = new Map();
    for (let i = 0; i < n; i++) {
      const p = fromDisc(uv[2 * i], uv[2 * i + 1]), z = pos[3 * i + 2];
      if (Math.abs(z) < 0.02 || g === 2 && Math.abs(pos[3 * i]) < 1e-3) continue;                     // (on the outline; on the waist of oo)
      const y = m.st.pants.findIndex((_, k) => inHex(k, z > 0 ? 1 : 0, p));
      if (y < 0) continue;                                                           // (on a side, to the last digit)
      const a = Math.atan2(pos[3 * i + 1], pos[3 * i]), hole = ((Math.round((a * g) / (2 * Math.PI)) % g) + g) % g;
      if (y < g) assert.equal(y, hole, `${sig}: a point of the pair of pants ${y} lies at the hole ${hole}`);
      count.set(y, (count.get(y) || 0) + 1);
    }
    assert.equal(count.size, m.st.pants.length);
    let inside = 0; for (const c of count.values()) inside += c;
    assert.ok(inside > 0.9 * n, `${sig}: ${inside} of ${n} in a hexagon of their own side`);
  }
});

test('the Lengths and the Twists move the pattern on the body, and never the body', () => {
  for (const [sig, , domainOf, meshOf] of SURFACES) {
    const a = closedOf(sig, domainOf, meshOf), was = a.mesh.at(1).pos.slice(), m = makeModel(sig);
    Object.values(m.st.cuts).forEach((c, i) => { c.len *= 1 + 0.15 * (i % 3); c.tw = [0.1, -0.2, 0.15, 0, 0.1, -0.1][i]; });
    refresh(m);
    const mesh = meshOf(domainOf(m));
    assert.deepEqual(mesh.at(1).pos, was);
    assert.notDeepEqual(mesh.at(1).uv, a.mesh.at(1).uv);
    // At the opening Lengths nothing kinks at a waist: the smooth map lays the sheet alone (handle-domain.js, step 1).
    assert.ok(matDiff(a.d.frames[0][0], domainOf(makeModel(sig)).frames[0][0]) < 1e-12);
  }
});
