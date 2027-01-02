// The engine in plain Node: nets, the averaging, the picture of a cell, and what the page claims of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { catalog } from '../../mini/catalog.js';
import { apply, placeOf } from '../../mini/math.js';
import { surface } from '../../mini/surface.js';
import { bake, carried, covered } from '../bake.js';
import { PLANES, mirrorsOf, pointIn, valuesOf } from '../carry.js';
import choices from '../choices.json' with { type: 'json' };
import counts from '../counts.json' with { type: 'json' };

const SIGS = ['632', '*632', '442', '4*2', '333', '3*3', '2222', 'o', 'xx', '532', '*532', '432', '2x', '237', '*642', '3333', '22222', '23i', '*iii', 'o2'];
const made = new Map(SIGS.map((s) => [s, surface(s)]));

test('on its own wallpaper a pattern arrives as it was drawn', () => {
  for (const [sig, kind] of [['632', 6], ['*632', 6], ['333', 6], ['3*3', 6], ['442', 4], ['4*2', 4]]) {
    const own = carried(made.get(sig), kind), { G } = made.get(sig);
    assert.ok(Math.abs(own.strain - 1) < 1e-6, `${sig}: ${own.strain}`);
    // one scale from everywhere to everywhere
    const scales = own.net.flags.flatMap(({ corners }, f) => { const u = valuesOf(own.w, f), at = own.w.nodes.map((t) => pointIn(G, corners, t)); return [[0, 5], [3, 40], [20, 100]].map(([i, j]) => Math.hypot(u[i][0] - u[j][0], u[i][1] - u[j][1]) / G.dist(at[i], at[j])); });
    assert.ok(Math.max(...scales) / Math.min(...scales) < 1 + 1e-5, sig);
  }
});

test('angles are kept where the symmetry of the surface fixes the map', () => {
  for (const sig of ['532', '*532', '432', '237', '*642', '3333', '23i', '*iii']) for (const kind of [6, 4]) {
    const own = carried(made.get(sig), kind);
    assert.ok(own.strain < 1.006 && own.strain > 1 - 1e-9 && own.most === 1, `${sig} ${kind}: ${own.strain}, ${own.most}`);
  }
});

test('the numbers of the net: a vertex has as many arms as its cone asks, and no side lacks a neighbor', () => {
  assert.deepEqual([...new Set(carried(made.get('532'), 6).net.flags.map((f) => f.degree.join()))], ['5,3']);
  assert.deepEqual([...new Set(carried(made.get('237'), 6).net.flags.map((f) => f.degree.join()))], ['7,3']);
  for (const [sig, scene] of made) for (const { net } of [carried(scene, 6), carried(scene, 4)]) net.flags.forEach((f, i) => f.to.forEach((k, side) => assert.equal(net.flags[k].to[side], i, sig)));
  const great = carried(surface('2.3.99'), 6);
  assert.ok(great.net.flags.every((f) => f.degree[0] % 99 === 0 || f.degree[0] === 6), 'a cone of order 99 has all its copies');
});

test('the picture covers the cell and goes on over its walls, also over a glide', () => {
  for (const [sig, scene] of made) for (const kind of [6, 4]) {
    const N = 512, { numbers, box } = bake(scene, kind, N), { corners: [v, , c], degree } = PLANES[kind], over = mirrorsOf(PLANES[kind].corners)[1];
    if (scene.kind !== 'H') assert.ok(covered(numbers) > 0.999, sig);
    const look = (p) => { const q = apply(scene.local, p), h = scene.kind === 'E' ? 1 : 1 + q[2], [x, y] = [q[0] / h - box.x, q[1] / h - box.y].map((t) => Math.round((t / box.size) * N - 0.5)), i = 4 * (y * N + x); return x >= 0 && y >= 0 && x < N && y < N && numbers[i + 3] ? [numbers[i], numbers[i + 1]] : null; };
    const turn = ([x, y], [a, b], t) => { const k = Math.cos(t), s = Math.sin(t); return [a + k * (x - a) - s * (y - b), b + s * (x - a) + k * (y - b)]; };
    // (into the one triangle, mirrors and all: what fails there is a tear whatever is drawn)
    const home = (p) => [p, [over[0] * p[0] + over[1] * p[1] + over[2], over[3] * p[0] + over[4] * p[1] + over[5]]].flatMap((q) => [q, turn(q, v, (2 * Math.PI) / degree[0]), turn(q, v, (-2 * Math.PI) / degree[0]), turn(q, c, (2 * Math.PI) / degree[1]), turn(q, c, (-2 * Math.PI) / degree[1])]);
    let seen = 0;
    for (const w of scene.walls) for (const t of [-0.3, -0.12, 0.07, 0.21]) {
      const foot = scene.G.mix(scene.center, apply(w.outward ?? w.inward, scene.center), 0.5), p = placeOf(scene.G.frame(foot, scene.center)), q = apply(w.inward, p);
      const side = apply(scene.G.frame(foot, scene.center, Math.PI / 2), scene.G.polar(t * Math.min(1, scene.inradius), 0)), beyond = apply(w.inward, side);
      if (Math.max(...scene.walls.map((x) => x.normal.reduce((a, n, i) => a + n * side[i], 0))) > 1e-6 || !q) continue;
      const a = look(side), b = look(beyond);
      if (!a || !b) continue;
      seen++;
      const gap = Math.min(...home(b).map((x) => Math.hypot(x[0] - a[0], x[1] - a[1])));
      assert.ok(gap < 0.03, `${sig} ${kind}: ${gap.toFixed(3)} over a wall`);
    }
    assert.ok(seen > 0 || !scene.walls.length, sig);
  }
});

test('on a surface with a hand neighbors take turns all over, and a glide or a mirror breaks that somewhere', () => {
  for (const [sig, scene] of made) { const { flags } = carried(scene, 6).net, meets = flags.some((f) => f.to.some((k) => flags[k].side === f.side)); assert.equal(meets, /[*x]/.test(sig), sig); }
});

test('the page says how many surfaces can wear these, and a surface that runs out for ever says no', () => {
  assert.equal(counts.wears, catalog.filter((s) => choices[s]).length);
  assert.equal(counts.oo, Math.round(100 * (carried(surface('oo'), 6).strain - 1)));
  for (const sig of ['fff', '22f', '1', '22']) assert.equal(carried(surface(sig), 6), null, sig);
});
