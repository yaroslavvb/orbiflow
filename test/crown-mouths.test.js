// crown-mouths.test.js — the print of a painted figure by the mouth of an open end, where a mirror's loop has a corner at infinity (src/skin-mouth.js, skin-shown.js): a line of the pattern runs on there as it does on a plate, and
// turns no more within a few pixels; along the sliders no figure has more of its print turned over than it had, and nearly all far less; and what tells where a place is shown has no leaps, however far out in the pattern it lies.
//
// QUEUE.md, item 61 (met on Fri 25 Dec 2026): inside the mouths of 333∗∞, o∗∞ and 22∗∞, and below them on the neck, the stones of the Pebbles ended in teeth and the lines of the Quotient ran in spikes. The list is of every kind of
// figure that has such a loop: balls with one crown and with two, tubes, plates with a cone point, a cusp or a mirror's corner beside it, and the Möbius band. `was`: what it was until Tue 29 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { apply, mdot, slide, triArea, windOf } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { named, skinMap, slipsBy } from '../src/skin-map.js';
import { wornShape } from '../src/skin-sheet.js';
import { twinsOf, whereShown } from '../src/skin-shown.js';
import { areaOfState } from '../src/tree.js';
import { byMouths, turnsOf, under } from './_line-turns.js';
import { faultsOf, turnedOver } from './_worn-places.js';

const model = (name) => makeModel(parseSignature(name)), shapes = new Map(), shapeOf = (name) => { if (!shapes.has(name)) shapes.set(name, wornShape(model(name))); const s = shapes.get(name); assert.ok(s, `${name} wears its print`); return s; };
/** The surface with all its Lengths so long and all its cuts turned so far. */
const slidden = (name, len, turn) => { const m = model(name); for (const c of cutsOf(m)) { setLen(m, c.id, len); setTw(m, c.id, turn); } return m; };

test('a line of the print runs on by the mouth of an end: within a few pixels it turns there no more than on a plate of mirrors', () => {
  // (in degrees: nine places in ten are under the first number and ninety-nine in a hundred under the second. The three at the foot had no such bend, and are the measure of what is good)
  for (const [name, nine, most, was] of [
    ['333*i', 15, 32, '86 and 146'], ['o*i', 15, 30, '107 and 153'], ['22*i', 15, 30, '61 and 120'], ['22*ii', 19, 42, '39 and 77'], ['22*2i', 17, 38, '71 and 123'], ['64*2i', 19, 55, '87 and 141'], ['***i', 14, 28, '87 and 150'],
    ['i2*i', 15, 26, '73 and 142'], ['3i*3i', 18, 35, '81 and 139'], ['*i*i', 15, 42, '50 and 97'], ['**i', 11, 17, '38 and 91'], ['f*i', 11, 17, '41 and 78'], ['*2i*', 13, 21, '24 and 88'], ['*22*i', 11, 17, '40 and 94'],
    ['3*i', 12, 19, '50 and 102'], ['i*i', 13, 22, '48 and 100'], ['3*3i', 20, 34, '26 and 65'], ['2*ii', 16, 26, '40 and 80'], ['5*ii', 16, 28, '40 and 104'], ['i*2i', 18, 29, '34 and 70'], ['x*i', 12, 24, '19 and 111'],
    ['*23i', 15, 22, 'the same'], ['*iii', 20, 30, 'the same'], ['2x*i', 21, 37, 'the same'],
  ]) {
    const s = shapeOf(name), turns = turnsOf(s, byMouths(s)), [a, b] = [under(turns, 90), under(turns, 99)];
    assert.ok(a < nine && b < most, `${name}: a line turns by over ${a.toFixed(0)} degrees at a tenth of the places below its mouths, and by over ${b.toFixed(0)} at a hundredth (${was})`);
  }
});

test('and the figure is still a picture of its surface, with hardly a triangle more', () => {
  // (`was`: how many triangles it had)
  for (const [name, was] of [['333*i', 8992], ['o*i', 11643], ['22*i', 8129], ['*i*i', 6794], ['i*i', 4095], ['3*3i', 4025], ['o*ii', 13909], ['o66*23ii', 21930]]) {
    const s = shapeOf(name), many = s.mesh.at(1).tri.length / 3;
    assert.deepEqual(faultsOf(model(name), s).faults, [], name);
    assert.ok(many < 1.1 * was, `${name}: ${many} triangles, and it had ${was}`);
  }
});

test('along the sliders less of its print is turned over than was, at the worst place of them and at all of them together', () => {
  const PLACES = [[7, 0.5], [7, -0.5], [6, 0.5], [6, -0.5], [5, 0.4], [5, -0.4], [4, 0.5], [4, -0.5], [3, 0], [2.7, 0.5], [2.7, -0.5], [1.8, 0.5], [1.8, -0.5], [1.1, 0.5], [1.1, -0.5], [0.8, 0.5], [0.8, -0.5], [0.6, 0]];
  // (in ten-thousandths of the figure: the most at one of these places and the sum over them, now at the most and as they were)
  for (const [name, most, sum, ...was] of [['22*i', 2, 4, 9.6, 24.4], ['333*i', 1, 2, 1, 3.4], ['o*i', 1, 3, 1, 4.2], ['22*ii', 5, 10, 59.5, 295.6], ['64*2i', 40, 90, 109.4, 363], ['23*46i', 30, 60, 89, 358.1], ['*i*ii', 12, 30, 185.5, 588.2], ['22*233i', 55, 200, 70.6, 394.6]]) {
    const over = PLACES.map(([len, turn]) => 1e4 * turnedOver(wornShape(slidden(name, len, turn)))), worst = Math.max(...over), all = over.reduce((a, b) => a + b);
    assert.ok(worst < most && all < sum, `${name}: ${worst.toFixed(1)} at the worst place and ${all.toFixed(1)} together, where it had ${was[0]} and ${was[1]}`);
  }
});

test('and so with one slider moved alone, as a hand does it: to the ends of its way and near home', () => {
  // (the most at one place, in ten-thousandths of the figure: now, as it was until Tue 29 Dec 2026, and as it was with the sheet proofed at Lengths that are all alike only)
  for (const [name, most, was, alike] of [['*i*ii', 15, 52, 44], ['*2i*3i', 70, 151, 107]]) {
    const over = cutsOf(model(name)).flatMap((_, k) => [[7, 0.5], [7, -0.5], [5.5, 0.5], [5.5, -0.5], [0.6, 0.5], [0.6, -0.5]].map(([len, turn]) => { const m = model(name), c = cutsOf(m)[k]; setLen(m, c.id, len); setTw(m, c.id, turn); return 1e4 * turnedOver(wornShape(m)); })), worst = Math.max(...over);
    assert.ok(worst < most, `${name}: ${worst.toFixed(1)} at the worst place, where it had ${was}, and ${alike}`);
  }
  // (with the first Length 1.3 times as long and the last Twist at 0.2 a triangle of either lay turned over)
  for (const name of ['*3i3224*', '*2*3i5i']) { const m = model(name), ids = cutsOf(m).map((c) => c.id), last = ids.at(-1); setLen(m, ids[0], 1.3 * m.st.cuts[ids[0]].len); setTw(m, last, (m.st.cuts[last].tw || 0) + 0.2); assert.equal(turnedOver(wornShape(m)), 0, name); }
});

test('the map of such a crown runs back on itself at no place of the sliders', () => {
  // (asked of a triangle a hundredth as large about the middle of each of the mesh's own. At a Length of 4 and half a turn back 0.28 % of 22*233i lay where it did)
  for (const [name, len, turn] of [['22*233i', 4, -0.5], ['22*233i', 5.5, -0.5], ['23*46i', 5.5, -0.5], ['o*2i4i', 7, -0.5], ['22*i', 7, 0.5]]) {
    const m = slidden(name, len, turn), s = wornShape(m), { tri, cellAt, piece } = s.mesh.at(1), map = skinMap(m, s.sheet.scene, named(s.sheet.featOf), skinMap(s.sheet.home, s.sheet.scene, named(s.sheet.featOf)).fit), P = new Float64Array(9);
    let up = 0, down = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]], leaf = Math.max(...v.map((i) => piece[i])), at = v.map((i) => [cellAt[3 * i] / cellAt[3 * i + 2], cellAt[3 * i + 1] / cellAt[3 * i + 2]]), mid = [0, 1].map((k) => (at[0][k] + at[1][k] + at[2][k]) / 3);
      at.forEach((a, i) => { const x = mid[0] + 0.01 * (a[0] - mid[0]), y = mid[1] + 0.01 * (a[1] - mid[1]), z = 1 / Math.sqrt(1 - x * x - y * y); P.set(map.place([x * z, y * z, z], leaf, [0, 0, 0], map.deepIn([x * z, y * z, z], leaf) || undefined), 3 * i); });
      if (map.patches[map.patchOf([0, 1, 2].map((k) => cellAt[3 * v[0] + k] + cellAt[3 * v[1] + k] + cellAt[3 * v[2] + k]))].crown < 0) continue;
      if (windOf(P, 0, 1, 2) > 0) up++; else down++;
    }
    assert.ok(Math.min(up, down) < 2e-3 * (up + down), `${name} at Length ${len} and Twist ${turn}: at ${Math.min(up, down)} of ${up + down} places`);
  }
  // (it slides by the whole at the cut and by nothing at the collar's rim, always less the farther from the cut, and without a bend at either end)
  assert.equal(slipsBy(0), 1); assert.ok(Math.abs(slipsBy(1)) < 1e-12);
  for (let r = 0.01; r <= 1; r += 0.01) assert.ok(slipsBy(r) < slipsBy(r - 0.01));
  assert.ok(slipsBy(0.99) < 1e-5 && Math.abs(slipsBy(0.01) - (1 - (15 / 8) * 0.01)) < 1e-5);
});

test('the rim of its mirror is as round as it was, and the cut of a tube as level', () => {
  // (a sheet whose points stand where the print has them begins with sides of up to 0.8 of the radius: gone through four times, the lower rim of ∗3∞3224∗ was a polygon, with a side of 0.2)
  for (const name of ['*3i3224*', '333*i', '22*i', '*2i*3i']) {
    const { rails, radius } = shapeOf(name), most = Math.max(...rails.flatMap(({ points }) => points.slice(1).map((p, i) => Math.hypot(...p.map((x, k) => x - points[i][k]))))) / radius;
    assert.ok(most < 0.07, `${name}: a side of its rim is ${most.toFixed(3)} of the radius long`);
  }
  // (the two crowns of a tube hang on one line, along which the scissors part it. Left free it came to rest aslant: the last number is by how much of the radius one end of it was then higher than the other)
  for (const [name, free] of [['*ii*ii', 0.34], ['*3i*3i', 0.31], ['*2i*3i', 0.29]]) {
    const s = shapeOf(name), { cellAt, pos } = s.mesh.at(1), { lines } = skinMap(s.sheet.home, s.sheet.scene, named(s.sheet.featOf)), high = [];
    for (let v = 0; v < cellAt.length / 3; v++) if (lines.some((l) => Math.abs(mdot([cellAt[3 * v], cellAt[3 * v + 1], cellAt[3 * v + 2]], l)) < 1e-7 * cellAt[3 * v + 2])) high.push(pos[3 * v + 2] / s.radius);
    const by = Math.max(...high) - Math.min(...high);
    assert.ok(high.length > 20 && by < 0.06, `${name}: its cut rises by ${by.toFixed(2)} of the radius (left free, by ${free})`);
  }
});

test('no point of such a figure stands astray, however far out in the pattern its corners lie', () => {
  // (a place at the end of a needle was found on the wrong side of the crown, up to 0.8 of the figure's radius off, and a point that was given up again took one of those with it that had its number next)
  for (const name of ['oo*9iii4*22', 'o66*23ii', '89*54i72492', '24*23ii', '*2i*3i', '*3i3224*', '333*i', 'o*i']) {
    const { mesh, radius } = shapeOf(name), { pos, tri } = mesh.at(1);
    let far = 0;
    for (let h = 0; h < tri.length; h++) { const a = 3 * tri[h], b = 3 * tri[h % 3 === 2 ? h - 2 : h + 1]; far = Math.max(far, Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])); }
    assert.ok(far < 0.22 * radius, `${name}: a triangle is ${(far / radius).toFixed(2)} of the radius long`);
  }
});

test('and it opens as it did: the tile is as large as the surface, for the end of its sheet is where it was', () => {
  // (with the last row of an end aslant on the cell that row was taken for the seam going on: twelve of these did not open, and the tile of 333∗∞ was a quarter too large)
  for (const name of ['333*i', 'o*i', '22*i', '22*2i', '22*ii', 'oo*i', 'iii*i', '3i*3i', '*i*ii', '**i', 'o*23i', 'o**23i', 'o*i2', 'oi*i3', '3*i', 'i*2i', '2*ii', 'x*i']) {
    const m = model(name), O = [0, 0, 1];
    whole(makeOpen(m));
    const ring = openOf(m)?.ring;
    assert.ok(ring, `${name} opens`);
    const area = Math.abs(ring.reduce((sum, a, i) => { const b = ring[(i + 1) % ring.length]; return sum + Math.sign(a[0] * b[1] - a[1] * b[0]) * (triArea(O, a, b) || 0); }, 0)) / areaOfState(m.st);
    assert.ok(area > (name === '*i*ii' ? 0.9 : 0.97) && area < 1.05, `${name}: its tile is ${area.toFixed(2)} times as large as the surface`);
  }
  // (and so does one with a funnel beside it, where a mirror runs on for seven units between two points of the tile's border: its middle was thought to have more room than it has. And those whose corners lie so far out that the
  // border's points do not tell the tile's area to a tenth)
  for (const name of ['f*2i', '22*2i3i', '22*233i', 'oo*23ii', 'o66*23ii']) { const m = model(name); whole(makeOpen(m)); assert.ok(openOf(m), `${name} opens`); }
  // (nor does the figure go over as it opens. The rule for a plate whose tile hardly tells which way up it lies, open-shape.js, was asked of the two with a funnel too, and turned them by the last number of degrees)
  for (const [name, was] of [['f*i', 177], ['f*2i', 126], ['3*i', 29], ['i*i', 45]]) { const m = model(name); whole(makeOpen(m)); const [a, , , , b, , , , c] = openOf(m).turn3 ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], turn = (Math.acos(Math.max(-1, Math.min(1, (a + b + c - 1) / 2))) * 180) / Math.PI; assert.ok(turn < 50, `${name}: the figure turns by ${turn.toFixed(0)} degrees as it opens (${was})`); }
});

test('where a mesh shows a place is told to the same digits however far out in the pattern the mesh lies', () => {
  // (a patch of nine by nine points, 0.15 apart, on a bowl: read at its own points, and between them)
  const N = 9, U = [], pos = [], tri = [], bowl = (x, y) => [x, y, 0.4 * (x * x + y * y)], up = (x, y) => [x, y, Math.hypot(1, x, y)];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = 0.15 * (i - 4) + 0.02 * ((i * j) % 3), y = 0.15 * (j - 4) + 0.02 * ((i + j) % 3); U.push(up(x, y)); pos.push(...bowl(x, y)); }
  for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) { const a = j * N + i; tri.push(a, a + 1, a + N + 1, a, a + N + 1, a + N); }
  for (const far of [0, 6, 12]) {
    const M = slide([0, 0, 1], up(0.6 * Math.sinh(far), 0.8 * Math.sinh(far))), Q = Float64Array.from(U.flatMap((p) => apply(M, p))), mesh = { tri, twin: twinsOf(tri, U.length), pos, piece: new Uint8Array(U.length), crown: new Uint8Array(tri.length / 3) };
    const shown = whole(whereShown(mesh, Q, [], { amid: (v, as) => { const [x, y] = [0, 1].map((k) => v.reduce((s, i, j) => s + as[j] * U[i][k], 0)); return bowl(x, y); }, onto: (p) => p, spikes: [] }));
    let own = 0, amid = 0;
    U.forEach((_, i) => { const p = shown([Q[3 * i], Q[3 * i + 1], Q[3 * i + 2]], 0, 0); own = Math.max(own, Math.hypot(...p.map((x, k) => x - pos[3 * i + k]))); });
    for (let i = 0; i < 40; i++) { const x = 0.5 * Math.cos(7 * i), y = 0.5 * Math.sin(3 * i), p = shown(apply(M, up(x, y)), 0, 0); amid = Math.max(amid, Math.hypot(...p.map((z, k) => z - bowl(x, y)[k]))); }
    assert.ok(own < 1e-4 && amid < 0.008, `${far} out: its own points are ${own.toExponential(1)} off, and what lies between them ${amid.toExponential(1)}`);
  }
});

test('and it is told with no fold in it where a long triangle lies beside short ones, and with rests on the way', () => {
  // (columns of a strip, how far along they are in the pattern and on the figure: slow over the long one, and nine and more times as fast beyond it. By the slopes at its corners alone the way over the long one began backward)
  const AT = [-0.4, 0, 1, 1.2, 1.5], ON = [-0.04, 0, 0.1, 1, 2.3], ROWS = [-0.3, 0, 0.3], n = 15, U = [], pos = [], tri = [];
  for (const y of ROWS) AT.forEach((x, i) => { U.push([x, y, Math.hypot(1, x, y)]); pos.push(ON[i], y, 0); });
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const a = 5 * j + i; tri.push(a, a + 1, a + 6, a, a + 6, a + 5); }
  const mesh = { tri, twin: twinsOf(tri, n), pos, piece: new Uint8Array(n), crown: new Uint8Array(tri.length / 3) }, steps = whereShown(mesh, Float64Array.from(U.flat()), [], { amid: (v, as) => [0, 1, 2].map((k) => v.reduce((s, i, j) => s + as[j] * pos[3 * i + k], 0)), onto: (p) => p, spikes: [] }, function* () { yield; });
  let rests = 0, last = -Infinity, got = steps.next();
  for (; !got.done; got = steps.next()) rests++;
  assert.ok(rests > 1, `${rests} rests`);
  for (let x = 0; x < 1.18; x += 0.04) { const [now] = got.value([x, 0.06, Math.hypot(1, x, 0.06)], 0, 0); assert.ok(now > last, `at ${x.toFixed(2)} the place is shown at ${now.toFixed(3)}, and the one before it at ${last.toFixed(3)}`); last = now; }
});

test('a figure that kept its old sheet has the same print when the page has forgotten that sheet and not its mesh', () => {
  // (the mesh was then told by the lines that a crown laid out once more slides by: another print as soon as a slider moved)
  const told = () => Array.from(wornShape(slidden('89*54i72492', 2, 0.4)).mesh.at(1).places), first = told();
  for (const name of ['x*2', 'x*3', 'x*4', 'x*5', 'x*6', 'x*7', 'x*8']) wornShape(model(name));
  const again = told();
  assert.ok(first.length === again.length && first.every((x, i) => x === again[i]), 'another print than before');
});
