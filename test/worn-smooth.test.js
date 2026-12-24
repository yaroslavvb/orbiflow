// worn-smooth.test.js — a painted figure is as smooth as the figure it lies on (src/skin-smooth.js): its ball is a ball, in outline and in light; a line of its print goes on as a line from one
// triangle into the next; no triangle of it has gone over; the foot of a spike is a clean ring; and it is neither too much to move nor held up long in the making.
//
// Of the figures that a sheet was made for (worn-places.test.js has them as pictures of their surface). What it was before is in the numbers beside each bound: the sheet's new points lay flat between
// the first few, so that a ball was a body of flats (1.35 to 1.9 % of its radius under it, and the light a tenth of it 2.7 to 7.5 degrees off).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { makeModel, parseSignature } from '../src/model.js';
import { apply, fromOrigin, inv } from '../src/hyp.js';
import { wornShape } from '../src/skin-sheet.js';

const model = (name) => makeModel(parseSignature(name)), shapes = new Map();
const shapeOf = (name) => { if (!shapes.has(name)) shapes.set(name, wornShape(model(name))); const s = shapes.get(name); assert.ok(s, name + ' wears its print'); return s; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], long = (a) => Math.hypot(...a), at = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]], deg = 180 / Math.PI;
/** What a share q of the weight lies under. */
const under = (list, q) => { const l = [...list].sort((a, b) => a.v - b.v), all = l.reduce((s, x) => s + x.w, 0); let sum = 0; for (const x of l) if ((sum += x.w) >= q * all) return x.v; return l[l.length - 1].v; };
const angle = (a, b) => deg * Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (long(a) * long(b)))));

/** The figure's ball: { c, R }, and for each point of the mesh whether it stands on it. */
function onBall(s) {
  const { c, R } = s.sheet.pose.pieces[0], { pos } = s.mesh.at(1);
  return { c, R, on: Uint8Array.from({ length: pos.length / 3 }, (_, i) => (Math.abs(long(sub(at(pos, i), c)) - R) < 2e-3 * R ? 1 : 0)) };
}

test('the ball of a painted figure is round, in its outline and in its light, with few points on it and with many', () => {
  for (const name of ['3333', '2345', '7777777', 'o33', 'oooo', '333333333333333', '3333333333333333', '22222222222222222', '666666666666666666']) {
    const s = shapeOf(name), { pos, tri, norm } = s.mesh.at(1), { c, R, on } = onBall(s), deep = [], lean = [], whole = Uint8Array.from(on), room = new Float64Array(on.length);
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]];
      if (!v.every((i) => on[i])) { for (const i of v) whole[i] = 0; continue; }
      const p = v.map((i) => at(pos, i)), side = Math.max(...[0, 1, 2].map((k) => long(sub(p[k], p[(k + 1) % 3]))));
      const w = long(cross(sub(p[1], p[0]), sub(p[2], p[0])));
      deep.push({ v: 1 - Math.sqrt(1 - (side / 2 / R) ** 2), w });
      for (const i of v) room[i] += w;
    }
    // (1.35 to 1.9 %, and with 16 points and more twice what it was with 15)
    const tenth = 100 * under(deep, 0.9), most = 100 * Math.max(...deep.map((x) => x.v));
    assert.ok(tenth < 0.5 && most < 0.9, `${name}: a tenth of the ball is over ${tenth.toFixed(2)} % of its radius under it, and at most ${most.toFixed(2)}`);
    for (let i = 0; i < whole.length; i++) if (whole[i]) { const a = angle(sub(at(pos, i), c), at(norm, i)); lean.push({ v: Math.min(a, 180 - a), w: room[i] }); }
    const [half, some] = [under(lean, 0.5), under(lean, 0.98)];
    // (1.0 to 2.5 degrees at half of them, 2.7 to 7.5 at a tenth)
    assert.ok(half < 0.05 && some < 0.8, `${name}: the light on its ball is ${half.toFixed(2)} degrees off at half of the points, and ${some.toFixed(2)} at a fiftieth`);
  }
});

/** By how much a straight line of the pattern bends where it goes from one triangle of the figure into the next, in degrees, on the mean over the ways that it may cross: over the figure's inner edges, by their lengths. */
function bends(s) {
  const { pos, tri, places } = s.mesh.at(1), sides = new Map(), list = [];
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], c = tri[t + ((k + 2) % 3)], key = Math.min(a, b) * 1e6 + Math.max(a, b); if (sides.has(key)) sides.get(key).push([a, b, c]); else sides.set(key, [[a, b, c]]); }
  for (const both of sides.values()) {
    if (both.length !== 2) continue;
    const [[a, b, c], [, , d]] = both, A = at(pos, a), u = sub(at(pos, b), A), L = long(u), x = u.map((z) => z / L);
    if (L < 1e-9) continue;
    // (the corner across, by the way along the edge and the way from it: on the figure, and in the straight picture of the pattern about the edge's middle)
    const from = (v) => { const w = sub(at(pos, v), A), al = dot(w, x); return [al, long(sub(w, x.map((z) => z * al)))]; };
    const [pa, pb, pc, pd] = [a, b, c, d].map((v) => at(places, v)), m = pa.map((v, i) => v + pb[i]), l = Math.sqrt(m[2] * m[2] - m[0] * m[0] - m[1] * m[1]), F = inv(fromOrigin(m.map((v) => v / l))), flat = (Q) => { const q = apply(F, Q); return [q[0] / q[2], q[1] / q[2]]; };
    const [ka, kb, kc, kd] = [pa, pb, pc, pd].map(flat), along = [(kb[0] - ka[0]) / L, (kb[1] - ka[1]) / L], [cx, cy] = from(c), [dx, dy] = from(d);
    if (cy < 1e-9 || dy < 1e-9) continue;
    const one = [(kc[0] - ka[0] - cx * along[0]) / cy, (kc[1] - ka[1] - cx * along[1]) / cy], two = [-(kd[0] - ka[0] - dx * along[0]) / dy, -(kd[1] - ka[1] - dx * along[1]) / dy];
    const back = (n, w) => { const D = along[0] * n[1] - along[1] * n[0]; return [(n[1] * w[0] - n[0] * w[1]) / D, (along[0] * w[1] - along[1] * w[0]) / D]; };
    if (Math.abs(along[0] * one[1] - along[1] * one[0]) < 1e-14 || Math.abs(along[0] * two[1] - along[1] * two[0]) < 1e-14) continue;
    let sum = 0;
    for (let k = 0; k < 12; k++) { const w = [Math.cos((Math.PI * k) / 12), Math.sin((Math.PI * k) / 12)], p = back(one, w), q = back(two, w); sum += Math.abs(Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1])); }
    list.push({ v: (deg * sum) / 12, w: L });
  }
  return list;
}

test('a line of the print goes on as a line: in the mouth of a crown, over a plate with a thorn, and on a ball', () => {
  // (each by its own bound, a sixth over what it has: they were 8.4 and 13.6 on 64*2, 14.8 and 18.5 on 4*3, 13.2 and 23.4 on 7777777)
  for (const [name, most, more] of [['64*2', 5.8, 8.6], ['32*3', 4.7, 6.3], ['33*3', 5, 7], ['22*i', 4.6, 6.7], ['o*642', 6.2, 9.4], ['5*22222', 5.6, 10.8], ['4*3333', 5.6, 10], ['4*3', 7, 9.8], ['3*7', 5.2, 8], ['3333', 4.4, 5.7], ['o33', 4.4, 6], ['7777777', 8.7, 12.8], ['22222222222222222', 9.9, 13.7]]) {
    const list = bends(shapeOf(name)), [tenth, some] = [under(list, 0.9), under(list, 0.95)];
    assert.ok(tenth < most && some < more, `${name}: a line bends by over ${tenth.toFixed(1)} degrees at a tenth of the edges, and ${some.toFixed(1)} at a twentieth`);
  }
});

test('no triangle has gone over as its corners were put on the figure, but for slivers that nobody sees', () => {
  // (the last three went through themselves, along up to one and a half radii in all, and two red wedges stood on 6666666666666: it had 0.75 % of itself the wrong way round, and 3333333333333333 1 %)
  for (const name of ['4*3', '4*3333', 'i*23', '2345', '23i', 'o33', 'o*642', '46***', '22*i', '7777777', '22222222222222222', '66666666666', '6666666666666', '3333333333333333']) {
    const { pos, tri, norm } = shapeOf(name).mesh.at(1);
    let over = 0, all = 0, largest = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], N = cross(sub(at(pos, b), at(pos, a)), sub(at(pos, c), at(pos, a))), A = long(N) / 2, light = [a, b, c].map((i) => at(norm, i)).reduce((p, q) => p.map((x, k) => x + q[k]));
      all += A;
      if (dot(N, light) < 0) { over += A; largest = Math.max(largest, A); }
    }
    assert.ok(over < 3e-4 * all, `${name}: ${((100 * over) / all).toFixed(4)} % of the figure faces the other way, the largest of it ${largest.toExponential(1)}`);
  }
});

test('the sheet is cut along the foot of every spike and thorn, where the light turns all at once', () => {
  for (const [name, many] of [['3333', 4], ['2345', 4], ['iiii', 4], ['o33', 2], ['22222222222222222', 17], ['4*3', 1], ['i*23', 1]]) {
    const s = shapeOf(name), { pos, tri } = s.mesh.at(1), { spikes } = s.sheet;
    assert.equal(spikes.length, many, name);
    spikes.forEach(({ up }, k) => {
      const high = Float64Array.from({ length: pos.length / 3 }, (_, i) => up(at(pos, i)));
      let across = 0, ring = 0;
      for (let t = 0; t < tri.length; t += 3) for (let j = 0; j < 3; j++) { const a = high[tri[t + j]], b = high[tri[t + ((j + 1) % 3)]]; if (Math.min(a, b) < -0.02 && Math.max(a, b) > 0.02) across++; if (Math.abs(a) < 2e-3 && Math.abs(b) < 2e-3) ring++; }
      assert.ok(ring >= 16 && across < 0.03 * ring, `${name}, its spike ${k}: ${across} edges run across its foot, and ${ring} along it`);
    });
  }
});

test('it has no more points than a step of a slider can place in time, and is made in short steps', () => {
  // (each has its place told anew at every step, in 0.25 µs on his laptop; the sheet of oooo had 32,689)
  for (const name of ['oooo', 'o*642', '22222222222222222', '666666666666666666', '3333333333333333333']) { const n = shapeOf(name).mesh.at(1).pos.length / 3; assert.ok(n < 33500, `${name}: ${n} points`); }
  // (as the page first meets one, with nothing of the program warm yet: in a process of its own, by the processor's own time, so that a busy machine does not count, and the lesser of two. The page has
  // asked before whether there is a figure, which is most of what the first step would be)
  const first = (name) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    const { makeModel, parseSignature } = await import('${new URL('../src/model.js', import.meta.url)}'), { placesOf, wearsPrint } = await import('${new URL('../src/skin-sheet.js', import.meta.url)}');
    const cpu = () => { const { user, system } = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (user + system) / 1000; }, m = makeModel(parseSignature('${name}')), t0 = cpu();
    wearsPrint(m);
    const asked = cpu() - t0, steps = placesOf(m), long = [];
    for (let done = false; !done;) { const t = cpu(); ({ done } = steps.next()); long.push(cpu() - t); }
    console.log(JSON.stringify([Math.max(...long), long.reduce((a, b) => a + b, 0), asked]));`], { encoding: 'utf8' }));
  for (const name of ['2*234', '4*3333', 'oooo', 'oo*23ii']) {
    const [most, all, asked] = [0, 1].map(() => first(name)).sort((a, b) => a[0] - b[0])[0];
    // (a quarter of the whole was one step on 2*234, and the cell's mesh one of 19 ms on oo*23ii)
    assert.ok(most < Math.max(0.06 * all, 9), `${name}: the longest step takes ${most.toFixed(1)} of ${all.toFixed(0)} ms`);
    assert.ok(asked < Math.max(0.12 * all, 12), `${name}: whether it has a figure is said in ${asked.toFixed(1)} ms, and the figure is made in ${all.toFixed(0)}`);
  }
});
