// The copies that an open tile makes of itself (src/open-copies.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCopies, waysOf } from '../src/open-copies.js';
import { landedOf } from '../src/open-landed.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';
import { rot, tx } from '../src/hyp.js';
import { EDGE_VERTEX } from '../src/open-edges.js';
import { longerBy, makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { makeModel, parseSignature } from '../src/model.js';
import { ALL_OUT } from '../src/vendor/folding/journey.js';
import { opening } from './_open-helpers.js';

const noRest = function* () {}, all = (what) => whole(openCopies(what, noRest));
/** A square of the plane that slides onto its four neighbours; and one of the hyperbolic plane that slides along its two axes, whose copies never meet again. */
const TILES = {
  flat: () => ({ plane: PLANES[0], mirrors: [], reach: 6, sides: [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ g: [1, 0, x, 0, 1, y, 0, 0, 1] })), ring: [[-0.5, -0.5, 1], [0.5, -0.5, 1], [0.5, 0.5, 1], [-0.5, 0.5, 1]] }),
  bent: () => ({ plane: PLANES[1], mirrors: [], reach: 4, sides: [0, 1, 2, 3].map((k) => ({ g: mul(rot((k * Math.PI) / 2), mul(tx(1.8), rot((-k * Math.PI) / 2))) })), ring: [1, 3, 5, 7].map((k) => PLANES[1].unit(apply(rot((k * Math.PI) / 4), [Math.sinh(1), 0, Math.cosh(1)]))) }),
};
const movedBy = (M, N, ring) => Math.max(...ring.map((p) => { const a = apply(M, p), b = apply(N, p); return Math.hypot(a[0] / a[2] - b[0] / b[2], a[1] / a[2] - b[1] / b[2]); }));

test('the cross-cap\'s one copy goes through the plane of the tile\'s rim, and the rim stays in it', () => {
  const plane = PLANES[-1], ring = Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12), 0]), opposite = [-1, 0, 0, 0, -1, 0, 0, 0, -1];
  const [w, ...more] = waysOf(plane, [{ g: opposite }], [], ring);
  assert.equal(more.length, 0);
  assert.deepEqual(w.way(1).map((v) => v + 0), opposite);
  let before = 1;
  for (let k = 0; k <= 20; k++) {
    const M = w.way(k / 20), top = apply(M, [0, 0, 1]);
    for (const p of ring) { const q = apply(M, p); assert.ok(Math.abs(q[2]) < 1e-12 && Math.abs(Math.hypot(...q) - 1) < 1e-12); }
    assert.ok(Math.hypot(top[0], top[1]) < 1e-12 && top[2] <= before + 1e-12);
    before = top[2];
  }
  assert.ok(Math.abs(before + 1) < 1e-12);
});

test('the copies come in one motion: the next set off before the last ones are there, they go with the copy they hang on, and none jumps', () => {
  for (const [name, tile] of Object.entries(TILES)) {
    const what = tile(), c = all(what), { steps } = c;
    assert.ok(steps.length > 3 && steps[0].t0 === 0 && Math.abs(steps.at(-1).t1 - 1) < 1e-12, name);
    for (let k = 1; k < steps.length; k++) assert.ok(steps[k].t0 < steps[k - 1].t1 - 0.2 * (steps[k - 1].t1 - steps[k - 1].t0) && steps[k].t0 > steps[k - 1].t0 && steps[k].t1 > steps[k - 1].t1, `${name}, turn ${k}`);
    const N = 400;
    for (let s = 0; s < N; s++) {
      let most = 0;
      for (let i = 1; i < c.count; i++) {
        const a = c.at(i, s / N), b = c.at(i, (s + 1) / N);
        if (!b) continue;
        // (one that comes in now comes from where another copy is)
        if (!a) { assert.ok(Array.from({ length: c.count }, (_, k) => c.at(k, (s + 1) / N)).some((M, k) => M && k !== i && movedBy(M, b, what.ring) < 0.06), `${name}: copy ${i} comes in from nowhere at ${s / N}`); continue; }
        const by = movedBy(a, b, what.ring);
        assert.ok(by < 0.12, `${name}: copy ${i} jumps by ${by} at ${s / N}`);
        most = Math.max(most, by);
      }
      assert.ok(s < 0.02 * N || s > 0.9 * N || most > 1e-4, `${name}: all of them stand at ${s / N}`);
    }
  }
});

/** The share of what is covered of the picture where the copy in front is on its way and lies over another one, on the mean of the way, and the most kinds of them that are on their way at once. */
function crossing(name) {
  const { o } = opening(name), { copies: c, plane } = o, k = plane.kappa, ring = o.ring, end = k ? 1 : ALL_OUT, G = 96, F = 24;
  let sum = 0;
  for (let f = 1; f < F; f++) {
    const shapes = []; let reach = 0;
    for (let i = 0; i < c.count; i++) {
      const g = c.at(i, (f / F) * end); if (!g) continue;
      const P = ring.map((p) => { const q = apply(g, p), w = k > 0 ? 1 + Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]) : k < 0 ? 1 : q[2]; reach = Math.max(reach, Math.hypot(q[0], q[1])); return [q[0] / w, q[1] / w, q[2]]; });
      if (k >= 0 || P.every((p) => p[2] >= 0)) shapes.push({ P, rests: c.at(i, end) === g });
    }
    // (front to back: a place is of the first that holds it)
    const R = k ? 1 : Math.min(reach, 4 * o.reach), seen = new Uint8Array(G * G);
    for (const { P, rests } of shapes) for (let y = 0; y < G; y++) {
      const yy = ((2 * y + 1) / G - 1) * R, xs = [];
      P.forEach((a, i) => { const b = P[(i + 1) % P.length]; if ((a[1] > yy) !== (b[1] > yy)) xs.push(a[0] + ((yy - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(((xs[i] / R + 1) * G - 1) / 2)); x < G && ((2 * x + 1) / G - 1) * R < xs[i + 1]; x++) { const n = y * G + x; seen[n] = seen[n] ? (seen[n] === 1 ? 1 : 3) : rests ? 1 : 2; }
    }
    let all = 0, over = 0; for (const v of seen) { if (v) all++; if (v === 3) over++; }
    sum += over / all;
  }
  return sum / (F - 1);
}

test('no more than two kinds of edge bring their copies at once, and little of the picture is copies over copies', () => {
  // (his note of Fri 11 Dec 2026, 23:01, on oo: "it's too crowded. I think I should unfold one edge type at a time". With three turns under way at once a sixth of the picture was that, on the mean, on 442)
  for (const [name, most] of [['oo', 0.045], ['3333', 0.06], ['442', 0.12], ['532', 0.09]]) {
    const { steps } = opening(name).o.copies, share = crossing(name);
    for (let k = 2; k < steps.length; k++) assert.ok(steps[k].t0 >= steps[k - 2].t1 - 1e-9, `${name}: turn ${k} sets off with two on their way`);
    assert.ok(share < most, `${name}: ${(100 * share).toFixed(1)} % of the picture`);
  }
});

test('the copies are not hurried: over each kind of edge they come in half a second or more, as far as three seconds hold it', () => {
  for (const [name, kinds] of [['oo', 6], ['3333', 3], ['442', 3], ['ooo', 6], ['*642', 3], ['532', 3]]) {
    const { o } = opening(name), { steps, seconds } = o.copies, all = seconds * (o.plane.kappa < 0 ? 1 : ALL_OUT);
    for (let k = 0; k < kinds; k++) assert.ok((steps[k].t1 - steps[k].t0) * all > 0.499, `${name}, kind ${k}: ${((steps[k].t1 - steps[k].t0) * all).toFixed(2)} s`);
    assert.ok(seconds >= 3 && seconds < 5.2, `${name}: ${seconds} s in all`);
  }
});

test('the edges go one kind at a time, the ones that give the fewest tiles first and then the shortest, and their colours are in that order', () => {
  // (his note of Fri 11 Dec 2026, 23:01: "I should unfold one edge type at a time ... starting with the smallest edges ... the pink edge, which will give two tiles, then ... the gold, which has four")
  const plane = PLANES[0], ring = [[-0.5, -0.5, 1], [0.5, -0.5, 1], [0.5, 0.5, 1], [-0.5, 0.5, 1]], by = (x, y, long) => ({ g: [1, 0, x, 0, 1, y, 0, 0, 1], long }), about = (x, y, long) => ({ g: [-1, 0, 2 * x, 0, -1, 2 * y, 0, 0, 1], long }), flip = (x, long) => ({ g: [-1, 0, 2 * x, 0, 1, 0, 0, 0, 1], long });
  const order = (sides, mirrors = []) => waysOf(plane, sides, mirrors, ring).map(({ g, seam, mirror }) => `${mirror ? 'm' : ''}${seam}:${Math.round(g[0])},${Math.round(g[2])},${Math.round(g[5])}`);
  // two edges that turn about their middles, one tile each, before the pair that slides, though that is the shortest
  assert.deepEqual(order([by(0, 1, 1), by(0, -1, 1), about(0.5, 0, 4), about(-0.5, 0, 3)]), ['0:-1,-1,0', '1:-1,1,0', '2:1,0,1', '2:1,0,-1']);
  // of two pairs the one whose edge is shorter
  assert.deepEqual(order([by(1, 0, 2), by(-1, 0, 2), by(0, 1, 1), by(0, -1, 1)]), ['0:1,0,1', '0:1,0,-1', '1:1,1,0', '1:1,-1,0']);
  // edges of one length stay as they stand; and mirrors, whose rims are red, take no edge's colour
  assert.deepEqual(order([by(1, 0, 1), by(-1, 0, 1), by(0, 1, 1 + 1e-7), by(0, -1, 1 + 1e-7)]), ['0:1,1,0', '0:1,-1,0', '1:1,0,1', '1:1,0,-1']);
  assert.deepEqual(order([by(0, 1, 1), by(0, -1, 1)], [flip(0.5, 5), flip(-0.5, 5)]), ['m1:-1,1,0', 'm2:-1,-1,0', '0:1,0,1', '0:1,0,-1']);
  // (on the surfaces themselves: the first copies of 22222 are five of a kind each alone; ooo has nine kinds of two)
  for (const [name, kinds, each] of [['22222', 5, 1], ['ooo', 9, 2], ['oo', 6, 2]]) {
    const model = makeModel(parseSignature(name));
    whole(makeOpen(model));
    const { ways } = openOf(model);
    assert.deepEqual(ways.map((w) => w.seam), Array.from({ length: kinds * each }, (_, i) => Math.floor(i / each)), name);
  }
});

test('they are told in the order that they come to rest', () => {
  for (const tile of Object.values(TILES)) {
    const c = all(tile());
    assert.equal(c.landed(0), 1); assert.equal(c.landed(1), c.count);
    for (const share of [0, 0.1, 0.33, 0.5, 0.77, 0.9, 1]) for (let i = 0; i < c.count; i++) assert.equal(c.at(i, share) === c.at(i, 1), i < c.landed(share), `copy ${i} at ${share}`);
  }
});

test('those at rest are one mesh, and so many of its numbers draw them', () => {
  const c = all(TILES.bent()), { plane, ring } = TILES.bent(), at = ring.map((p) => plane.flat(p)), flat = { uv: Float32Array.from(at.flat()), tri: Uint16Array.of(0, 1, 2, 0, 2, 3) };
  const { mesh, at: until } = whole(landedOf(flat, c, noRest));
  assert.equal(mesh.uv.length, 8 * c.count);
  for (let i = 0; i < c.count; i++) for (let k = 0; k < 4; k++) {
    const [x, y] = plane.flat(plane.unit(apply(c.at(i, 1), ring[k])));
    assert.ok(Math.hypot(mesh.uv[8 * i + 2 * k] - x, mesh.uv[8 * i + 2 * k + 1] - y) < 1e-6);
  }
  for (const share of [0, 0.4, 0.8, 1]) {
    const { count, indices } = until(share);
    assert.equal(count, c.landed(share)); assert.equal(indices, 6 * count);
    assert.ok(mesh.tri.subarray(0, indices).every((v) => v < 4 * count));
  }
});

test('no more of a small tile is line than of a large one, or not much, and the edges never go', () => {
  const line = EDGE_VERTEX.match(/ pale = (clamp.*min\(1\., size\/6\.\))/)[1], clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // (how strong the shader draws an edge of a tile that is `size` px large on the screen: read from the program itself)
  const of = new Function('size', 'aInk', 'clamp', 'min', `return ${line};`);
  for (const wide of [1.1, 1.5]) {
    const share = (size) => (2 * wide * of(size, { w: wide }, clamp, Math.min)) / size;
    for (let size = 400; size > 0.5; size *= 0.9) { assert.ok(share(size) < 0.16, `${size} px: ${share(size)}`); assert.ok(of(size, { w: wide }, clamp, Math.min) > 0.02); }
  }
});

const shapeOf = (name) => { const m = makeModel(parseSignature(name)); whole(makeOpen(m)); return { o: openOf(m), shape: openShape(m, printedUnfold(m, { inverse: [1, 0, 0, 1] })) }; };

test('a small tile\'s edges go on to the rim: their net has every tile there is about the picture\'s middle, wherever that is, and stays on the card as the picture slides', () => {
  const O = [0, 0, 1], onDisc = (p) => { const k = 1 / (1 + p[2]); return [p[0] * k, p[1] * k]; };
  for (const [name, rim] of [['*732', 0.98], ['237', 0.985], ['*642', 0.985]]) {
    const { o } = opening(name), { plane, copies, ways } = o, sets = new Set(), placeOf = (g) => plane.unit(apply(g, O));
    for (const [far, way] of [[0, 0], [0.7, 1], [2.5, 4], [6, 2.2]]) {
      const mid = [Math.sinh(far) * Math.cos(way), Math.sinh(far) * Math.sin(way), Math.cosh(far)], net = copies.net(mid);
      sets.add(net.of);
      // the middle lies in the tile that they are about, or it is nearer to none of the neighbours' middles
      for (const w of ways) assert.ok(plane.dist(mid, placeOf(mul(net.by, w.g))) > plane.dist(mid, placeOf(net.by)) - 1e-5, `${name}: ${far} out they are about another tile`);
      // those of the way are among them, each once
      const mine = []; for (let i = 0; i < net.count; i++) if (net.mine(i)) mine.push(placeOf(mul(net.by, net.at(i))));
      const own = Array.from({ length: copies.count }, (_, i) => placeOf(copies.at(i, 1)));
      if (far < 1) assert.equal(mine.length, copies.count, `${name}: ${mine.length} of the ${copies.count} copies of the way are in the net`);
      for (const p of mine) assert.ok(own.some((q) => plane.dist(p, q) < 1e-3), `${name}: one is told as a copy of the way that is none`);
    }
    assert.equal(sets.size, 1, `${name}: another set for another middle`);
    // Every tile there is, as far out as the net goes: it has the tile itself, and with each of its tiles all the neighbours of that
    const net = copies.net(O), grid = new Map(), key = (x, y) => `${x},${y}`, S = 2e4, at = (p) => onDisc(p).map((v) => Math.round(v * S));
    for (let i = 0; i < net.count; i++) { const [x, y] = at(placeOf(net.at(i))); grid.set(key(x, y), i); }
    const there = (p) => { const [x, y] = at(p); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (grid.has(key(x + a, y + b))) return true; return false; };
    assert.equal(grid.size, net.count, `${name}: two of them in one place`);
    let edge = 0; for (let i = 0; i < net.count; i++) edge = Math.max(edge, plane.dist(O, placeOf(net.at(i))));
    assert.ok(Math.tanh(edge / 2) > rim, `${name}: the net ends at ${Math.tanh(edge / 2).toFixed(4)} of the disc`);
    for (let i = 0; i < net.count; i++) for (const w of ways) { const p = placeOf(mul(net.at(i), w.g)); assert.ok(plane.dist(O, p) > edge - 1e-6 || there(p), `${name}: a tile is missing ${plane.dist(O, p).toFixed(2)} out`); }
  }
  // (a tile that is not so small has all its copies about a middle in one go: oo's are 371)
  for (const name of ['oo', '2223']) assert.equal(opening(name).o.copies.net(O), null, name);
});

test('the picture sets off for the page\'s own view while the last copies come, and gets there without a jerk', () => {
  for (const name of ['*642', '3*3']) {
    const { o, shape } = shapeOf(name), H = o.plane.kappa > 0, seconds = o.copies.seconds ?? 3, more = H ? longerBy(Math.acosh(shape.near[8]), seconds) : 0, last = (1 - ALL_OUT) * seconds + more, all = ALL_OUT * seconds + last, N = 2400;
    // (what the clock gives each share of the way: journey.js)
    const at = (k) => { const t = (all * k) / N; return shape.camera(Math.min(1, t < ALL_OUT * seconds ? t / seconds : ALL_OUT + ((1 - ALL_OUT) * (t - ALL_OUT * seconds)) / last), 0.8); };
    const place = (M) => [M[2] / M[8], M[5] / M[8], Math.log(Math.hypot(M[0], M[3]))], speed = [];
    for (let k = 0; k < N; k++) { const a = place(at(k)), b = place(at(k + 1)); speed.push(a.map((v, i) => ((b[i] - v) * N) / all)); }
    let moved = false;
    for (let k = 1; k < N; k++) speed[k].slice(0, 2).forEach((v, i) => { assert.ok(Math.abs(v - speed[k - 1][i]) < 0.015, `${name}: it jumps from ${speed[k - 1][i]} to ${v} a second at ${k / N}`); if (k < (0.99 * N * ALL_OUT * seconds) / all && Math.abs(v) > 0.05) moved = true; });
    assert.ok(moved, `${name}: it waits until all of them are there`);
    at(N).forEach((v, i) => assert.ok(Math.abs(v - shape.near[i]) < 1e-9));
  }
});

test('in the plane the tile goes to a place of the pattern that is in the picture', () => {
  // (a small picture reaches some 2.4 to each side of its middle)
  for (const name of ['22x', '3*3', '22*', '632']) { const { near } = shapeOf(name).shape, far = Math.hypot(near[2], near[5]); assert.ok(far < 1.6, `${name}: ${far}`); }
});
