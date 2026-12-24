// The light tile in smaller triangles (src/open-fine.js): a copy that turns over a mirror of the disc is seen upright first, as a sliver along the arc of its side, and its triangles may not go out over that.
// (On ∗∞∞∞∞ a long side of a triangle went straight from end to end of the arc, up to 12 px outside of the copy, and along the tile there was a fringe of grey specks as each copy set off)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { apply } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';

const made = (name, pole = 1) => { const model = makeModel(parseSignature(name)); whole(makeOpen(model, pole)); return openOf(model, pole); };
/** Where a place of Poincaré's disc is seen when it is moved by M, which may be no motion of the disc (three-planes.js, partWay), px of a disc of radius 450. */
function seen(M, x, y) { const r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), w = q[2] + Math.sqrt(Math.max(0, q[2] * q[2] - q[0] * q[0] - q[1] * q[1])); return [(450 * q[0]) / w, (450 * q[1]) / w]; }
const inside = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p[1]) !== (R[j][1] > p[1]) && p[0] < ((R[j][0] - R[i][0]) * (p[1] - R[i][1])) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
const from = (p, R) => { let d = Infinity; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [a, b] = [R[j], R[i]], x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); d = Math.min(d, Math.hypot(p[0] - a[0] - k * x, p[1] - a[1] - k * y)); } return d; };
/** How far a side of a triangle goes outside of the copy's own outline as it turns over its mirrors, px, when it is seen `co` of its breadth. */
function over(o, { uv, tri }, co) {
  let most = 0;
  for (const { way } of o.ways.filter((w) => w.mirror)) {
    const M = way(1 - Math.acos(co) / Math.PI), R = o.ring.map((p) => seen(M, ...o.plane.flat(p))), at = Array.from({ length: uv.length / 2 }, (_, i) => seen(M, uv[2 * i], uv[2 * i + 1]));
    for (let t = 0; t < tri.length; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) for (let k = 1; k < 6; k++) { const a = at[tri[t + i]], b = at[tri[t + j]], p = [a[0] + ((b[0] - a[0]) * k) / 6, a[1] + ((b[1] - a[1]) * k) / 6]; if (!inside(p, R)) most = Math.max(most, from(p, R)); }
  }
  return most;
}
const areas = ({ uv, tri }) => { let all = 0, least = Infinity; for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [2 * tri[t], 2 * tri[t + 1], 2 * tri[t + 2]], s = ((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a])) / 2; all += s; least = Math.min(least, s); } return [all, least]; };

test('a copy that turns over a mirror is drawn no wider than it is seen, however upright it stands', () => {
  for (const [name, once] of [['*iiii', 8], ['*iii', 7], ['*222222', 10], ['*2223', 0.5]]) {
    const o = made(name), wide = (tile) => Math.max(...[0.02, 0.05, 0.2, 0.6].map((co) => over(o, tile, co)));
    assert.ok(wide(o.flat) > once, `${name}: in the light tile's own triangles it goes ${wide(o.flat).toFixed(1)} px out`);
    assert.ok(wide(o.fine()) < 1, `${name}: ${wide(o.fine()).toFixed(1)} px`);
  }
});

test('it is the same tile, in a few hundred triangles with no gap between them', () => {
  for (const name of ['*iiii', '*642', '2*32']) {
    const o = made(name), fine = o.fine(), [all, least] = areas(fine), [was] = areas(o.flat);
    assert.ok(Math.abs(all / was - 1) < 0.02 && least >= -1e-9, `${name}: ${all} of ${was}, the least ${least}`);
    assert.ok(fine.tri.length / 3 < 2000, `${name}: ${fine.tri.length / 3} triangles`);
    // each side inside is of two triangles, that go along it the one way and the other
    const sides = new Map();
    for (let t = 0; t < fine.tri.length; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = fine.tri[t + i], b = fine.tri[t + j]; assert.ok(!sides.has(`${a},${b}`)); sides.set(`${a},${b}`, true); }
    const alone = [...sides.keys()].filter((k) => !sides.has(k.split(',').reverse().join(','))).map((k) => k.split(',').map(Number)), next = new Map(alone);
    let n = 0, at = alone[0][0];
    do { at = next.get(at); n++; } while (at !== alone[0][0] && n <= alone.length);
    assert.equal(n, alone.length, `${name}: the sides that are of one triangle alone go once round the tile`);
  }
});

test('where nothing turns over a mirror in Poincaré\'s disc there is none', () => {
  for (const [name, pole] of [['oo', 1], ['3333', 1], ['22', 1], ['*642', 0]]) assert.equal(made(name, pole).fine(), null, `${name}, disc ${pole}`);
});
