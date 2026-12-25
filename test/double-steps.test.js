// The motions across the sides of oo's open tile (src/double-steps.js) are the pattern's own, also with a changed pants root, asymmetric
// lengths and either sign of each twist: the closed figure is read off the copy of its tile that they lead to. (How that tile's copies
// come is test/open-tiling.test.js's)
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, fromDisc, inv, mul, rot, toDisc, tx, unitPt } from '../src/hyp.js';
import { makeModel, refresh } from '../src/model.js';
import { handleWorld } from '../src/unfold-handle-cell.js';
import { doubleDomain } from '../src/double-domain.js';
import { doubleSteps } from '../src/double-steps.js';

function surfaces() {
  const changed = makeModel('oo');
  changed.st.root = 1;
  changed.st.view = mul(rot(0.7), tx(-1.2));
  Object.assign(changed.st.cuts[1], { len: 1.4, tw: 0.23 });
  Object.assign(changed.st.cuts[2], { len: 3.3, tw: 0.41 });
  Object.assign(changed.st.cuts[3], { len: 3.7, tw: -0.16 });
  return [makeModel('oo'), refresh(changed)];
}

test('every side and its paired side meet at both corners and along the cut', () => {
  const { D } = handleWorld('h:oo');
  for (const model of surfaces()) {
    const domain = doubleDomain(model), steps = doubleSteps(model, domain);
    const map = q => fromDisc(...domain.fromTile(...toDisc(q)));
    const used = new Set();
    assert.equal(steps.length, D.edges.length);
    for (const [i, edge] of D.edges.entries()) {
      const a = D.verts[i], b = D.verts[(i + 1) % D.edges.length];
      const samples = [0, 0.2, 0.5, 0.8, 1].map(s => {
        const q = unitPt(a.map((v, j) => (1 - s) * v + s * b[j]));
        return [map(q), map(apply(inv(edge.g), q))];
      });
      const neighbor = steps.findIndex((g) => samples.every(([p, q]) => {
        const r = apply(g, q);
        return p.every((v, j) => Math.abs(v - r[j]) < 1e-7);
      }));
      assert.ok(neighbor >= 0 && !used.has(neighbor), 'unmatched or repeated side ' + i);
      used.add(neighbor);
    }
  }
});
