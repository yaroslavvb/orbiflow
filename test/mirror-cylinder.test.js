import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, det, I3 } from '../src/hyp.js';
import { makeModel, rangeOf, setLen } from '../src/model.js';
import { applyViewEuclid } from '../src/euclidean.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { createCylinder } from '../src/mirror-cylinder.js';
import { SETS_OFF } from '../src/open-flat.js';

const close = (x, y) => assert.ok(Math.abs(x - y) < 2e-6, x + ' != ' + y);
function* strips() {
  const { lo, hi } = rangeOf(makeModel('**'));
  for (const length of [lo, Math.SQRT2, 2, hi]) {
    const m = makeModel('**');
    setLen(m, 1, length);
    const { v1, mirrorLines } = modelOfEuclid(m.st);
    yield { m, L: v1[0], h: mirrorLines[1].y };
  }
}

test('the closed strip has a smooth seam, two circular rims and the actual ratio of girth to height', () => {
  for (const { m, L, h } of strips()) {
    const { mesh } = createCylinder(m);
    const { pos, norm, uv, tri } = mesh.at(1);
    assert.ok(pos instanceof Float32Array && norm instanceof Float32Array);
    assert.ok(uv instanceof Float32Array && tri instanceof Uint16Array);
    const radius = Math.hypot(pos[0], pos[2]);
    close(2 * Math.PI * radius / -2 / pos[1], L / h);
    close(Math.hypot(pos[0], pos[1], pos[2]), 1);
    for (let i = 0; i < uv.length / 2; i++) {
      const j = 3 * i;
      close(Math.hypot(pos[j], pos[j + 2]), radius);
      close(pos[j], norm[j] * radius);
      close(pos[j + 2], norm[j + 2] * radius);
      if (uv[2 * i] !== 0) continue;
      let end = i + 1;
      while (uv[2 * end] > 0) end++;
      close(uv[2 * end - 2], L);
      assert.deepEqual(pos.slice(j, j + 3), pos.slice(3 * end - 3, 3 * end));
      assert.deepEqual(norm.slice(j, j + 3), norm.slice(3 * end - 3, 3 * end));
    }
    close(uv.at(-1), h);
  }
});

test('the sheet keeps its world coordinates through the bend and meets the first flat camera', () => {
  for (const { m } of strips()) for (const suffix of ['', '_f']) {
    applyViewEuclid(m.st, '35_-72_1.9' + suffix);
    const { mesh, camera, turn } = createCylinder(m), first = camera(0);
    const ink = mesh.at(1).uv.slice();
    for (const t of [1, 0.65, 0.25, 1e-10, 0, 0.5]) {
      const { pos, uv, norm, tri } = mesh.at(t);
      assert.deepEqual(uv, ink);
      for (let j = 0, k = 0; j < pos.length; j += 3, k += 2) {
        assert.ok(Math.hypot(pos[j], pos[j + 1], pos[j + 2]) <= 1.000001);
        close(Math.hypot(norm[j], norm[j + 1], norm[j + 2]), 1);
        if (t > 1e-10) continue;
        const [x, y] = apply(first, [uv[k], uv[k + 1], 1]);
        assert.ok(Math.hypot(x, y) <= 1.000001 && Math.max(Math.abs(pos[j]), Math.abs(pos[j + 1])) <= 0.820001);
        // (the sheet is turned in the picture as the strip will lie in the pattern: printed-unfold.js)
        close(Math.cos(turn) * pos[j] - Math.sin(turn) * pos[j + 1], x); close(Math.sin(turn) * pos[j] + Math.cos(turn) * pos[j + 1], y); close(pos[j + 2], 0);
        close(norm[j + 2], 1);
      }
      for (let j = 0; j < tri.length; j += 3) {
        const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
        const u = pos[b + 1] - pos[a + 1], v = pos[c + 1] - pos[a + 1];
        const nx = u * (pos[c + 2] - pos[a + 2]) - v * (pos[b + 2] - pos[a + 2]);
        const nz = v * (pos[b] - pos[a]) - u * (pos[c] - pos[a]);
        assert.ok(nx * norm[a] + nz * norm[a + 2] > 0);
      }
    }
  }
});

test('copies open from the mirrors, slide by one period and cover each grid cell exactly once', () => {
  for (const { m, L, h } of strips()) for (const suffix of ['', '_f']) {
    applyViewEuclid(m.st, '35_-72_1.9' + suffix);
    const { copies, camera, turn } = createCylinder(m), { count, at, steps } = copies, up = (y) => { const [px, py] = apply(camera(0), [L / 2, y, 1]); return Math.cos(turn) * py - Math.sin(turn) * px; };
    // (as many as every other tile of the plane has: open-flat.js)
    assert.ok(count > 100 && count <= 700);
    assert.deepEqual(at(0, 0), I3);
    const cells = new Set(), active = new Set(), top = up(h) > up(0) ? h : 0;
    let turns = 0, slides = 0;
    for (let frame = 0; frame <= 80; frame++) {
      let n = 0;
      for (let i = 0; i < count; i++) {
        const g = at(i, frame / 100);
        if (!g) continue;
        assert.equal(n++, i);
        if (Math.abs(g[4]) < 0.99) {
          turns++;
          if (i <= 2) {
            const hinge = i === 1 ? top : h - top;
            close(apply(g, [0, hinge, 1])[1], hinge);
          }
        }
        if (Math.abs(g[2] / L - Math.round(g[2] / L)) > 0.01) slides++;
      }
      active.add(n);
    }
    assert.deepEqual([...active].slice(0, 4), [1, 2, 3, 5], 'over the mirror above (the strip lying as it runs, from left to right), over the one below, and then along it, both ways at once');
    assert.ok(turns && slides);
    // (until Thu 24 Dec 2026 each of the first two was over in a twentieth of a second: a stroke. The copies have three seconds)
    for (const { t0, t1 } of steps.slice(0, 2)) assert.ok(3 * (t1 - t0) > 0.35, `a page turns in ${(3 * (t1 - t0)).toFixed(2)} s`);
    for (let i = 0; i < count; i++) {
      const g = at(i, 0.8);
      assert.deepEqual(g, at(i, 1));
      const [cx, cy] = apply(g, [L / 2, h / 2, 1]);
      const x = Math.round(cx / L - 0.5), y = Math.round(cy / h - 0.5);
      close(cx, (x + 0.5) * L); close(cy, (y + 0.5) * h);
      close(g[0], 1); close(g[4], y % 2 ? -1 : 1);
      cells.add(x + ',' + y);
    }
    assert.equal(cells.size, count);
    // (round the tile they leave no gap)
    const out = Math.max(...[...cells].map((c) => { const [x, y] = c.split(',').map(Number); return Math.hypot(x * L, y * h); })) - Math.hypot(L, h);
    for (let x = -Math.ceil(out / L); x * L <= out; x++) for (let y = -Math.ceil(out / h); y * h <= out; y++) assert.ok(Math.hypot(x * L, y * h) > out || cells.has(x + ',' + y), `length ${L}: nothing at ${x},${y}`);
  }
});

test('under Plain the strip lies with its outside to the eye, and what has come over a mirror with its inside, whichever way round the Pattern has it', () => {
  // (until Thu 24 Dec 2026 the open strip changed from the one colour to the other at a stroke, as its first copy set off)
  for (const { m, L, h } of strips()) for (const suffix of ['', '_f']) {
    applyViewEuclid(m.st, '35_-72_1.9' + suffix);
    const { flat, side, turns, copies, camera, comma } = createCylinder(m), C = camera(1);
    assert.deepEqual([side, turns, flat.uv.length], [1, true, 8]);
    assert.ok(comma?.every(Number.isFinite));
    for (let i = 0; i < copies.count; i++) {
      const g = copies.at(i, 1), over = Math.round(apply(g, [L / 2, h / 2, 1])[1] / h - 0.5) % 2 !== 0;
      for (let k = 0; k < 6; k += 3) {
        const [a, b, c] = [0, 1, 2].map((q) => apply(C, apply(g, [flat.uv[2 * flat.tri[k + q]], flat.uv[2 * flat.tri[k + q] + 1], 1])));
        assert.equal((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, !over, `length ${L}${suffix}, copy ${i}`);
      }
    }
  }
});

test('a saved pan waits till most of the copies have come, and the strip lies turned as saved from the first, including reflected views', () => {
  assert.equal(createCylinder(makeModel('o')), null);
  for (const { m, L, h } of strips()) for (const suffix of ['', '_f']) {
    applyViewEuclid(m.st, '35_-72_1.9' + suffix);
    const view = m.st.view.slice(), { camera } = createCylinder(m);
    for (const t of [0, 0.1, 0.5, 0.8, 0.85, 0.95, 1]) {
      const g = camera(t);
      assert.ok(det(g) * det(view) > 0);
      close(g[0] * g[1] + g[3] * g[4], 0);
      close(Math.hypot(g[0], g[3]), Math.hypot(g[1], g[4]));
      close(Math.atan2(g[3], g[0]), Math.atan2(view[3], view[0]));
      if (t <= SETS_OFF) {
        const [x, y] = apply(g, [L / 2, h / 2, 1]);
        close(x, 0); close(y, 0);
      }
    }
    assert.deepEqual(camera(1), view);
    assert.deepEqual(m.st.view, view);
  }
});

test('it opens like every other surface: its two cut sides coloured, its mirrors red from the closed figure to the end, and no step back on the way', () => {
  for (const { m, L, h } of strips()) {
    const { camera, edges, brims, rims } = createCylinder(m), wide = (g) => 1 / Math.hypot(g[0], g[3]);
    assert.ok(edges.opening && edges.flat && brims.length === 2 && rims.tri.length, 'coloured edges and red rims');
    assert.deepEqual(brims.map((ring) => new Set(ring.map((p) => p[1])).size), [1, 1], 'each mirror goes round the figure on one level');
    // (how much of the plane is in the picture: from the sheet to the strip as the page has it, one way alone)
    const way = [0, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 1].map((t) => wide(camera(t))), up = way.at(-1) >= way[0];
    for (let i = 1; i < way.length; i++) assert.ok(up ? way[i] >= way[i - 1] - 1e-9 : way[i] <= way[i - 1] + 1e-9, `length ${L}: ${way.map((x) => x.toFixed(2))}`);
  }
});

test('under Plain the open strip has the motif in its middle, whole, as every other tile has', () => {
  for (const { m, L, h } of strips()) {
    const [x, y, k] = createCylinder(m).comma;
    // (the arc of the motif has the radius 1/k there, and its circle a little more: open-comma.js)
    assert.ok(Math.min(x, L - x) >= 1 / k && Math.min(y, h - y) >= 1 / k && 1 / k > 0.3 * Math.min(L, h) / 2, `length ${L}: at ${x.toFixed(2)}, ${y.toFixed(2)}, ${(1 / k).toFixed(2)} large, in ${L.toFixed(2)} by ${h.toFixed(2)}`);
  }
});
