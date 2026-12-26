import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, setLen } from '../src/model.js';
import { printOf } from '../src/prints.js';
import { FRIEZES, WALLPAPERS } from '../src/signature.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { collars } from '../src/pattern.js';
import { SPHERE_FAMILIES, sceneSphere, ordStr } from '../src/sphere.js';
import { apply, I3 } from '../src/vendor/sym/geom.js';

function stones(entry, name) {
  assert.ok(entry?.strands && entry.length && entry.length % 2 === 0, name);
  const rims = [];
  for (let i = 0; i < entry.length; i += 2) {
    const fill = entry[i], edge = entry[i + 1];
    assert.ok(fill.look === 'fill' && edge.look === 'edge' && !fill.open && !edge.open, name + ' closed');
    assert.ok(edge.length >= 12 && edge.every((q, j) => q === fill[j] && q.every(Number.isFinite)), name + ' shared outline');
    rims.push(edge);
  }
  return rims;
}

test('Pebbles split sparse globes into small stones, invariant under the whole spherical group', () => {
  const keys = SPHERE_FAMILIES.flatMap(f => f.includes('n')
    ? [2, 3, 5, 12, 19].map(n => f.replaceAll('n', ordStr(n))) : [f]);
  for (const key of keys) {
    const m = makeModel(key), scene = sceneSphere({ ...m.st, view: I3 });
    if (scene.cones.length > 2) continue; // Rich point orbits already partition the sphere.
    const print = printOf(m, {}, 'pebbles'), loops = print.map(e => stones(e, key));
    const world = scene.cones.concat(scene.rims).flatMap(({ f, T }) => loops[f].map(rim => ({
      f, points: rim.map(q => apply(T, q)),
    })));
    assert.ok(world.length >= 12, key + ' has more than two caps');
    const id = (f, p) => f + ':' + p.map(x => Math.round(x * 1e6)).join(',');
    const vertices = new Set();
    for (const { f, points } of world) {
      const mean = [0, 1, 2].map(i => points.reduce((sum, q) => sum + q[i], 0));
      const centre = mean.map(x => x / Math.hypot(...mean));
      const radii = points.map(p => Math.acos(p.reduce((sum, x, i) => sum + x * centre[i], 0)));
      assert.ok(Math.max(...radii) < 0.65 && Math.max(...radii) / Math.min(...radii) < 2.4, key + ' compact');
      for (const p of points) {
        assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-10, key + ' on the sphere');
        vertices.add(id(f, p));
      }
    }
    for (const { M } of scene.tiles) for (const { f, points } of world) {
      for (const q of points) assert.ok(vertices.has(id(f, apply(M, q))), key + ' same shape and colour');
    }
  }
});

// His ask of Thu 24 Dec 2026, 20:11, for a pass over the page: the gap round a stone was 0.022 however narrow its cell, so the stones of the 2-fold points went out by an eighth of their room on ∗22(60), and from ∗22(70) on there were none:
// one blue cap on a black ball.
test('a 2-fold point has a stone at every order, with a gap round it', () => {
  for (const sig of ['22', '*22', '2*']) for (const n of [3, 5, 9, 12, 20, 24, 31, 40, 55, 69, 70, 71, 86, 99]) {
    const key = `${sig}(${n})`, m = makeModel(key), cells = collars(m, 1, {}, { own: 1, make: (x) => x }), print = printOf(m, {}, 'pebbles');
    let two = 0;
    cells.forEach((cell, f) => {
      const [rim] = stones(print[f], key), at = cell.pt(0, 0), out = rim.map((q) => 2 * Math.asin(Math.min(1, Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) / 2))), k = cell.rs.indexOf(Math.min(...cell.rs));
      for (let i = 0; i < cell.n; i++) assert.ok(cell.rs[i] - out[i] >= Math.min(0.022, 0.25 * cell.rs[i]) - 1e-9, `${key}, stone ${f}: ${out[i].toFixed(4)} out of ${cell.rs[i].toFixed(4)}`);
      assert.ok(out[k] > 0.35 * cell.rs[k], `${key}, stone ${f}: ${out[k].toFixed(4)} of the ${cell.rs[k].toFixed(4)} to the nearest wall`);
      if (cell.rs[k] < 1.01 * Math.PI / (2 * n)) two++;
    });
    assert.ok(two >= 1, `${key}: ${two} stones in cells as narrow as the order makes them`);
  }
});

test('Pebbles separate at every frieze and wallpaper band, even where a mirror tapers to zero', () => {
  for (const key of [...Object.keys(FRIEZES), ...WALLPAPERS]) {
    const m = makeModel(key);
    if (!m.euclid) continue;
    for (const len of m.st.dim ? [null, 1.4, 2.75] : [null]) {
      if (len) setLen(m, 1, len);
      const print = printOf(m, {}, 'pebbles');
      for (const { f, span } of modelOfEuclid(m.st).bandSites) {
        const rims = stones(print[f], key);
        assert.ok(rims.length > 1, key + ' splits the band');
        let last = -span / 2;
        for (const rim of rims) {
          const xs = rim.map(q => q[0]);
          assert.ok(Math.min(...xs) > last && Math.max(...xs) < span / 2, key + ' gap across repeats');
          assert.ok(rim.every(q => q[1] > 0 && q[2] === 1), key + ' gap across the feature');
          last = Math.max(...xs);
        }
      }
    }
  }
});

test('Elementary funnels have closed Pebbles on either side of the waist at every length', () => {
  for (const key of ['ff', 'f*', 'fx']) {
    const m = makeModel(key);
    for (const len of [0.6, 1.4, 3, 7]) {
      setLen(m, 1, len);
      for (const e of Object.values(printOf(m, {}, 'pebbles'))) {
        const rims = stones(e, key);
        assert.ok(rims.length > 1, key + ' splits the band');
        let last = -Infinity;
        for (const rim of rims) {
          const us = rim.map(q => Math.atanh(q[0] / q[2]));
          assert.ok(Math.min(...us) > last, key + ' gap');
          assert.ok(rim.every(([x, y, z]) => y > 0 && Math.abs(x * x + y * y + 1 - z * z) < 1e-9), key + ' on H²');
          last = Math.max(...us);
        }
      }
    }
  }
});
