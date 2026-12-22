// The animated pieces must tile the current Pattern, including a changed
// pants root, asymmetric lengths and either sign of each twist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, fromDisc, I3, inv, matDiff, mul, rot, toDisc, tx, unitPt } from '../src/hyp.js';
import { makeModel, refresh } from '../src/model.js';
import { handleWorld } from '../src/unfold-handle-cell.js';
import { tilesNear } from '../src/tile-walk.js';
import { doubleDomain } from '../src/double-domain.js';
import { createDoubleCopies } from '../src/double-copies.js';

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
    const domain = doubleDomain(model), { at } = createDoubleCopies(model, domain);
    const map = q => fromDisc(...domain.fromTile(...toDisc(q)));
    const used = new Set();
    for (const [i, edge] of D.edges.entries()) {
      const a = D.verts[i], b = D.verts[(i + 1) % D.edges.length];
      const samples = [0, 0.2, 0.5, 0.8, 1].map(s => {
        const q = unitPt(a.map((v, j) => (1 - s) * v + s * b[j]));
        return [map(q), map(apply(inv(edge.g), q))];
      });
      const neighbor = D.edges.findIndex((_, k) => samples.every(([p, q]) => {
        const r = apply(at(k + 1, 1), q);
        return p.every((v, j) => Math.abs(v - r[j]) < 1e-7);
      }));
      assert.ok(neighbor >= 0 && !used.has(neighbor), 'unmatched or repeated side ' + i);
      used.add(neighbor);
    }
  }
});

test('the resting copies cover Pattern’s independent walk out to 97.8% of the disc', () => {
  for (const model of surfaces()) {
    const domain = doubleDomain(model), { count, at } = createDoubleCopies(model, domain);
    assert.ok(count >= 100 && count <= 220);
    const rest = Array.from({ length: count }, (_, i) => at(i, 1));
    const from = { y: model.st.root, par: 0, M: domain.view };
    const walk = tilesNear(model.geo, 4.5, { from });
    assert.ok(walk.length > 200);
    for (const { M, y, par } of walk) {
      const expected = mul(M, inv(domain.frames[y][par]));
      assert.equal(rest.filter(g => matDiff(expected, g) < expected[8] * 1e-7).length, 1);
    }
  }
});

test('the first four colours open separately and every later slide starts from a settled neighbour', () => {
  const model = makeModel('oo'), { count, at } = createDoubleCopies(model, doubleDomain(model));
  const rest = Array.from({ length: count }, (_, i) => at(i, 1)), phases = new Set(), moving = new Set();
  assert.deepEqual(at(0, 0), I3);
  for (let i = 1; i < count; i++) assert.equal(at(i, 0), null);
  for (let frame = 0; frame <= 80; frame++) {
    const t = frame / 80;
    let active = 0;
    for (let i = 0; i < count; i++) {
      const g = at(i, t);
      if (!g) continue;
      assert.equal(active++, i);
      assert.ok(g[8] >= 1 && matDiff(mul(g, inv(g)), I3) < 1e-6);
      if (moving.has(i) || matDiff(g, rest[i]) < 1e-7) continue;
      // Both the partial and complete transform are powers of the same
      // side pairing in the parent's frame, so the two must commute.
      assert.ok(rest.slice(0, i).some((parent, j) => {
        if (matDiff(parent, at(j, t)) > 1e-7) return false;
        const step = mul(inv(parent), rest[i]), partial = mul(inv(parent), g);
        return rest.slice(1, 13).some(h => matDiff(h, step) < 1e-6) &&
          matDiff(mul(step, partial), mul(partial, step)) < 1e-5;
      }));
      moving.add(i);
    }
    phases.add(active);
  }
  assert.deepEqual([...phases].slice(0, 5), [1, 3, 5, 9, 13]);
  assert.equal(moving.size, count - 1);
  assert.equal(at(count - 1, 0), null);
});

test('extreme sliders bound the walk and the matrices sent to the renderer', () => {
  for (const [len, tw] of [[0.05, -0.45], [0.5, 0.5], [7, 0.49], [12.5, -0.49]]) {
    const model = makeModel('oo');
    for (const c of Object.values(model.st.cuts)) Object.assign(c, { len, tw });
    refresh(model);
    const { count, at } = createDoubleCopies(model, doubleDomain(model));
    assert.ok(count >= 1 && count <= 220);
    for (const t of [1, 0.82, 0.52, 0.21, 0]) for (let i = 0; i < count; i++) {
      const g = at(i, t);
      if (g) assert.ok(g.every(v => Math.abs(v) <= 16384));
    }
  }
});
