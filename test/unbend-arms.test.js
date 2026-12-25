// A cross-cap's leaves come out from one another before the sheet lies down (src/unbend-arms.js): round the end of its line a whole turn is left over, and without that the sheet curled up along a line from
// there to its border, half-way through Unfold: the arms of xxx and of xx went by with loops, holes and creases in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { matesOf } from '../src/open-mates.js';
import { unbendOf } from '../src/unbend.js';
import { PARTED } from '../src/unbend-arms.js';
import { whole } from '../src/in-steps.js';

const never = function* () {};
/** How long all the sharp creases of a sheet are (its sides over which it bends by more than one radian), as a share of how far it reaches. */
function creased(tri, mates, pos) {
  const m = tri.length / 3, N = new Float64Array(3 * m), at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  let far = 0, sum = 0;
  for (let i = 0; i < pos.length; i += 3) far = Math.max(far, Math.hypot(pos[i] - pos[0], pos[i + 1] - pos[1], pos[i + 2] - pos[2]));
  for (let f = 0; f < m; f++) {
    const [a, b, c] = [at(tri[3 * f]), at(tri[3 * f + 1]), at(tri[3 * f + 2])], u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    N.set(n.map((x) => x / l), 3 * f);
  }
  for (let x = 0; x < 3 * m; x++) {
    if (mates[x] <= x) continue;
    const f = 3 * Math.floor(x / 3), g = 3 * Math.floor(mates[x] / 3), a = at(tri[x]), b = at(tri[f + (x + 1) % 3]);
    if (N[f] * N[g] + N[f + 1] * N[g + 1] + N[f + 2] * N[g + 2] < Math.cos(1)) sum += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  return sum / far;
}
const made = (name) => { const model = makeModel(parseSignature(name)); whole(makeOpen(model)); return openOf(model); };
/** The sheet of a surface as open-shape.js hands it over, and its two ways: with the arms first, and all at once. */
function ways(o) {
  const { closed, tri, n, unbend } = o, open = Float64Array.from(unbend.at(1));
  return { closed, open, tri, mates: whole(matesOf(tri, n, never)), first: unbend, once: whole(unbendOf({ closed, open, tri, root: 0, alone: true }, never)) };
}

test('the sheets whose leaves would turn their backs to one another have their arms out by half of the way, and are smooth from there on', () => {
  for (const [name, most] of [['xx', 0.4], ['xxx', 1.2], ['xxxx', 1], ['22x', 0.3], ['2x', 0.3]]) {
    const { tri, mates, first, once } = ways(made(name));
    assert.ok(first.jump > PARTED && first.arms, `${name}: neighbours differ by ${first.jump.toFixed(2)}`);
    const sharp = (way, s) => creased(tri, mates, way.at(s)), after = [0.5, 0.6, 0.75].map((s) => sharp(first, s)), before = [0.5, 0.6, 0.75].map((s) => sharp(once, s));
    assert.ok(Math.max(...after) < most, `${name}: creases as long as ${after.map((v) => v.toFixed(2)).join(', ')} of the sheet (all at once: ${before.map((v) => v.toFixed(2)).join(', ')})`);
    assert.ok(after[0] < 0.6 * before[0] || before[0] < 0.1, `${name}: ${after[0].toFixed(2)} beside ${before[0].toFixed(2)}`);
  }
});

test('its triangles have the size of the open tile by then: from there on it only bends', () => {
  for (const name of ['xxx', '22x']) {
    const { open, tri, first } = ways(made(name)), half = first.at(0.55), long = (P, i, j) => Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]);
    let off = 0, all = 0;
    for (let t = 0; t < tri.length; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const l = long(open, tri[t + i], tri[t + j]); off += Math.abs(long(half, tri[t + i], tri[t + j]) - l); all += l; }
    assert.ok(off < 0.05 * all, `${name}: ${((100 * off) / all).toFixed(1)} %`);
  }
});

test('it begins as the closed figure and ends flat, and nothing leaps between', () => {
  for (const name of ['xx', '2xx']) {
    const { closed, open, first } = ways(made(name)), n = closed.length / 3, reach = Math.max(...open.map(Math.abs));
    for (const [s, form] of [[0, closed], [1, open]]) { const at = first.at(s); let off = 0; for (let i = 0; i < 3 * n; i++) off = Math.max(off, Math.abs(at[i] - form[i])); assert.ok(off < 1e-3 * reach, `${name} at ${s}: ${off}`); }
    let was = null, most = 0;
    for (let k = 0; k <= 200; k++) { const at = first.at(k / 200); if (was) for (let i = 0; i < 3 * n; i += 3) most = Math.max(most, Math.hypot(at[i] - was[i], at[i + 1] - was[i + 1], at[i + 2] - was[i + 2])); was = at; }
    assert.ok(most < 0.05 * reach, `${name}: ${((100 * most) / reach).toFixed(1)} % of its size in a two hundredth of the way`);
  }
});

test('a sheet that has no such line opens as it did; and ×, whose untwisting is all there is to see, has the whole way for it', () => {
  for (const name of ['oo', '3333', '532', '*642', '2222', 'xi', 'x']) {
    const { arms, jump } = made(name).unbend;
    assert.equal(arms, false, `${name}: ${jump.toFixed(2)}`);
    if (name !== 'x') assert.ok(jump < PARTED - 0.5, `${name}: ${jump.toFixed(2)}`);
  }
});

/** How far the border goes to and fro on the way at s, where closed and flat it is one smooth line: the least of two neighbours that stand off it to opposite sides, in thousandths of the figure's size. */
function ragged({ closed, tri, n, unbend }, s) {
  const mates = whole(matesOf(tri, n, never)), after = new Map(), flat = Float64Array.from(unbend.at(1)), now = unbend.at(s), long = (a) => Math.hypot(...a);
  for (let x = 0; x < tri.length; x++) if (mates[x] < 0) after.set(tri[x], tri[x % 3 === 2 ? x - 2 : x + 1]);
  const at = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], less = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0);
  const smooth = (P, a, b, c) => { const u = less(at(P, b), at(P, a)), v = less(at(P, c), at(P, b)), l = long(u) * long(v); return l > 1e-12 && dot(u, v) / l > Math.cos(0.5); };
  let most = 0;
  for (const [a, b] of after) {
    const c = after.get(b), d = after.get(c);
    if (c === undefined || d === undefined || ![closed, flat].every((P) => smooth(P, a, b, c) && smooth(P, b, c, d))) continue;
    const off = (p, q, r) => { const way = less(at(now, r), at(now, p)), from = less(at(now, q), at(now, p)), k = dot(from, way) / (dot(way, way) || 1); return less(from, way.map((v) => k * v)); }, one = off(a, b, c), two = off(b, c, d);
    if (dot(one, two) < 0) most = Math.max(most, Math.min(long(one), long(two)));
  }
  return 1000 * most;
}
test('a cut that is one smooth line closed and flat is one on its way: not drawn to and fro by the slivers beside it', () => {
  // (until Thu 24 Dec 2026, 15:00: 10.7, 2.4, 0.64, 6.6, 12.3 and 12.9)
  for (const [name, most] of [['i*i', 2], ['i*3', 1], ['oo', 0.4], ['xxx', 3], ['3*2', 2], ['iiix', 4]]) {
    const o = made(name), found = [0.25, 0.5, 0.75].map((s) => ragged(o, s));
    assert.ok(Math.max(...found) < most, `${name}: ${found.map((v) => v.toFixed(2)).join(', ')}`);
  }
});
