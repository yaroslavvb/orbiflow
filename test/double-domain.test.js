import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, frameToward, inv, mul, mulAll, pointOn, rot, toDisc, tx } from '../src/hyp.js';
import { glue } from '../src/pants.js';
import { defaultState, geometry } from '../src/tree.js';
import { foldMesh, RINGS, tileMesh } from '../src/unfold-handle-mesh.js';
import { handleWorld } from '../src/unfold-handle-cell.js';
import { onOpening, openingSheet } from '../src/handle-domain.js';
import { DOUBLE, doubleDomain } from '../src/double-domain.js';

const W = handleWorld('h:oo'), { verts: V, touch } = W.cell;
const section = (a, b, t) => pointOn(frameToward(a, b), t * dist(a, b));
const close = (a, b, tol = 1e-8) => {
  assert.ok(a.every((x, i) => Math.abs(x - b[i]) < tol), `${a} vs ${b}`);
};
function model(changed = false, twist = false) {
  const st = defaultState([], 2);
  if (changed) {
    st.root = 1; st.view = mul(rot(0.37), tx(0.8));
    [2.4, 1.73, 3.42].forEach((v, j) => { st.cuts[j + 1].len = v; });
  }
  if (twist) [-0.16, 0.23, -0.11].forEach((v, j) => { st.cuts[j + 1].tw = v; });
  return { kind: 'H', st, geo: geometry(st) };
}

// Four hexagons, every seam and mouth, both roots. Distances along the arcs
// are measured independently in the two geometries. The waist between the two
// pairs of pants lies inside the octagon. A point of it stays on it, on both
// leaves alike, but no longer keeps its share of the length: since Tue 22 Dec
// 2026 one smooth map lays the whole octagon, where each half had a map of its
// own and the two met there in a kink (handle-domain.js).
test('oo maps an unfolded octagon and its mirror to the actual Pattern hexagons', () => {
  for (const m of [model(), model(true)]) {
    const d = doubleDomain(m);
    close(d.fromTile(0, 0), [0, 0]);
    close(mul(d.camera, m.st.view), d.view);
    for (const i of [0, 1]) {
      const j = 4 * i, src = [...V.slice(j, j + 4), touch[j + 3], touch[(j + 7) % 8]];
      const dst = m.geo.hex[i].verts.map((p) => apply(d.camera, apply(m.geo.M[i], p)));
      for (let e = 0; e < 6; e++) {
        const k = (2 * i + e) % 6, waist = e === 4;
        let was = -1;
        for (const t of [0, 0.13, 0.5, 0.8, 1]) {
          const u = section(src[e], src[(e + 1) % 6], t);
          const a = dst[k], b = dst[(k + 1) % 6], along = waist ? dist(a, d.point(u, 0)) / dist(a, b) : t;
          assert.ok(!waist || along > was && Math.abs(along - t) < 0.12);
          was = along;
          const p = section(a, b, along);
          close(d.point(u, 0), p);
          close(d.point(u, 1), [-p[0], p[1], p[2]]);
        }
      }
    }
  }
});

test('oo paired edges agree under the Pattern gluing, including length and twist changes', () => {
  for (const m of [model(), model(true, true)]) {
    const d = doubleDomain(m);
    for (const i of [0, 1]) {
      const j = 4 * i, H = m.geo.hex[i], F = d.frames[i];
      for (const piece of [0, 1]) {
        const tw = m.st.cuts[1 + i].tw * (piece ? -1 : 1);
        const deck = mulAll(F[piece], glue(H, i, H, i + 1, tw), inv(F[piece]));
        for (const t of [0, 0.17, 0.5, 0.81, 1]) {
          const a = d.point(section(V[j], V[j + 1], t), piece);
          const b = d.point(section(V[j + 3], V[j + 2], t), piece);
          close(a, apply(deck, b));
        }
      }
      const seams = [[V[j + 1], V[j + 2]], [V[j + 3], touch[j + 3]], [touch[(j + 7) % 8], V[j]]];
      seams.forEach(([a, b], k) => {
        const deck = mulAll(F[0], H.refl[(k + i + 2) % 3], inv(F[1]));
        for (const t of [0, 0.12, 0.5, 0.91, 1]) {
          const u = section(a, b, t);
          close(d.point(u, 0), apply(deck, d.point(u, 1)));
        }
      });
    }
    // Approach the dividing cuff from inside each half, on both sheets.
    for (const piece of [0, 1]) for (const t of [0, 0.14, 0.5, 0.88, 1]) {
      const p = section(touch[3], touch[7], t);
      for (const side of [1, 5]) close(d.point(section(p, touch[side], 1e-9), piece), d.point(p, piece), 1e-6);
    }
  }
});

test('oo folded and flat meshes keep every triangle upright across the full default density range', () => {
  const d = doubleDomain(model());
  for (const meshOf of [foldMesh, tileMesh]) for (let n = RINGS.least; n <= RINGS.most; n++) {
    const mesh = onOpening(meshOf(W, n), openingSheet(DOUBLE)), { tri } = mesh, v = d.uv(mesh);
    assert.equal(v.length, 2 * mesh.n);
    for (let j = 0; j < v.length; j += 2) {
      assert.ok(v[j] ** 2 + v[j + 1] ** 2 < 1);
      if (n === RINGS.least) {
        const p = toDisc(d.point(mesh.U.subarray(3 * j / 2, 3 * j / 2 + 3), mesh.piece[j / 2]));
        close(p, v.subarray(j, j + 2), 1e-7);
        close(p, d.fromTile(mesh.uv[j], mesh.uv[j + 1]), 2e-7);
      }
    }
    for (let j = 0; j < tri.length; j += 3) {
      const a = 2 * tri[j], b = 2 * tri[j + 1], c = 2 * tri[j + 2];
      const area = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]);
      assert.ok(area > 0, `${meshOf.name} at ${n} rings, triangle ${j / 3}`);
    }
  }
});

test('oo mapping declines other surfaces and decompositions with a waist split across pants', () => {
  assert.equal(doubleDomain(null), null);
  assert.equal(doubleDomain({ kind: 'E' }), null);
  assert.equal(doubleDomain({ kind: 'H', st: defaultState([3], 2) }), null);
  const m = model(), [a, b] = m.st.pants;
  [a[1], b[1]] = [b[1], a[1]];
  assert.equal(doubleDomain(m), null);
});
