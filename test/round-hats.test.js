// round-hats.test.js — the closed shapes of the hats of the sphere, 2∗2, 2∗3, 3∗2 and every typed 2∗n: a cone point in a mirror with one corner (src/unfold-figure-ways.js, hatOnGlobe). Until Wed 30 Dec 2026 a place of their sheet was told by its shares
// of a flat triangle, and all that lies between the chord of the mirror's side and the mirror itself was pressed onto the rim: a fifth of 2∗2's tile. A second pass over the page for faults found it (his ask of Sat 26 Dec 2026: "go through requests and keep
// improving the main orbiflow app").
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { sphUnfoldKey } from '../src/unfold-sph.js';
import { wornShape } from '../src/skin-sheet.js';
import { opening } from './_open-helpers.js';
import { apartOn, sewnPairs, vectorOf } from './_skin-helpers.js';

const model = (name) => makeModel(parseSignature(name));
/** Every hat with one corner that the sphere has, up to the order 10, from the page's own answers: a cone point of the one order and a corner of the other. */
const HATS = [];
for (let n = 2; n <= 10; n++) for (let k = 2; k <= 10; k++) { const name = `(${n})*(${k})`, m = model(name); if (m.kind === 'S' && sphUnfoldKey({ orders: [n], mirrors: [[k]], handles: 0 })) HATS.push(name); }
/** Longer and thinner than anybody has asked for. */
const LONG = ['2*(12)', '2*(20)', '2*(30)'];

const less = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
/** Of the sheet on its shape: `thin`, the share of the tile, by its area on the globe, whose triangles have less than a fiftieth of the room that theirs would be on the average; `over`, the share that lies the wrong way round on the plate as one looks down on it. */
function laid(w) {
  const { pos, tri } = w.mesh.at(1), at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], all = [];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], n = cross(less(at(b), at(a)), less(at(c), at(a))), x = less(vectorOf(w, b), vectorOf(w, a)), y = less(vectorOf(w, c), vectorOf(w, a));
    all.push({ there: Math.hypot(...n) / 2, up: n[1], own: Math.hypot(...cross(x, y)) / 2 });
  }
  const sum = (f) => all.reduce((s, q) => s + f(q), 0), whole = sum((q) => q.own), mean = sum((q) => q.there) / whole, way = Math.sign(sum((q) => q.up));
  return { thin: sum((q) => (q.there < 0.02 * mean * q.own ? q.own : 0)) / whole, over: sum((q) => (q.up * way < 0 ? q.own : 0)) / whole };
}
/** How sharply the mirror's rim turns, in degrees, at each of its points, but those by the surface's corner. */
function turns(w) {
  const [{ points, closed }] = w.rails, L = closed ? points.slice(0, -1) : points, tip = L.reduce((m, p) => (p[0] < m[0] ? p : m)), out = [];
  L.forEach((p, i) => { const u = less(p, L[(i + L.length - 1) % L.length]), v = less(L[(i + 1) % L.length], p), l = Math.hypot(...u) * Math.hypot(...v); if (l > 1e-12 && Math.hypot(...less(p, tip)) > 0.05 * w.radius) out.push((Math.acos(Math.max(-1, Math.min(1, dot(u, v) / l))) * 180) / Math.PI); });
  return out;
}

test('a hat of the sphere is among the shapes, and each of them wears its print', () => {
  assert.deepEqual(HATS.slice(0, 3).concat(HATS.slice(-1)), ['(2)*(2)', '(2)*(3)', '(2)*(4)', '(3)*(2)']);
  assert.equal(HATS.length, 10);
});

// (a fifth of 2∗2's tile was pressed to nothing, 22 % of 2∗3's, 8 % of 3∗2's, 29 % of 2∗8's)
test('no part of the tile is pressed to nothing on it, and none is folded over', () => {
  for (const name of [...HATS, ...LONG]) {
    const { thin, over } = laid(wornShape(model(name))), most = LONG.includes(name) ? 1e-3 : 2e-4;
    assert.ok(thin < 1e-3, `${name}: ${(100 * thin).toFixed(2)} % of the tile stands in next to no room`);
    assert.ok(over <= most, `${name}: ${(100 * over).toFixed(3)} % of the tile lies the wrong way round`);
  }
});

// (it turned by 90 degrees opposite the corner of 2∗3 and 3∗2, and by 59 and 31 on 2∗2: a step as wide as the rail)
test('its rim is whole where the surface has no corner, and the sheet comes up to it', () => {
  for (const name of HATS) {
    const w = wornShape(model(name)), { pos, tri } = w.mesh.at(1), n = pos.length / 3, most = Math.max(...turns(w)), once = new Map(), rail = w.rails[0].points;
    assert.equal(w.rails.length, 1, name);
    assert.ok(most < 10, `${name}: the rim turns by ${most.toFixed(1)} degrees at a point that is no corner`);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); once.set(key, !once.has(key)); }
    // the border of the sheet that is no cut: the middle of each of its edges lies by the rail
    const off = (p) => { let best = Infinity; for (let j = 1; j < rail.length; j++) { const a = rail[j - 1], u = less(rail[j], a), s = Math.max(0, Math.min(1, dot(less(p, a), u) / Math.max(1e-18, dot(u, u)))); best = Math.min(best, Math.hypot(...a.map((v, i) => v + s * u[i] - p[i]))); } return best / w.radius; };
    let rim = 0, far = 0;
    for (const [key, alone] of once) if (alone) { const [a, b] = [Math.floor(key / n), key % n].map((i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]); if (off(a) > 1e-3 || off(b) > 1e-3) continue; rim++; far = Math.max(far, off(a.map((v, i) => (v + b[i]) / 2))); }
    assert.ok(rim > 80 && far < 2e-3, `${name}: ${rim} edges of the sheet lie on the rim, and one of them ${far.toFixed(4)} inside it`);
  }
});

// (along the line from the cone point to the corner the triangles of the two leaves did not meet, and the print was broken there: its two sides were up to .21 of the globe's radius apart)
test('its print goes on over the line that it is sewn along', () => {
  for (const name of HATS) {
    const m = model(name), w = wornShape(m), pairs = sewnPairs(w, 60), off = Math.max(...pairs.map(([a, b]) => apartOn(m, w, a, b)));
    assert.ok(pairs.length > 20 && off < 1e-4, `${name}: at ${pairs.length} points of the seam, up to ${off.toFixed(4)} apart`);
  }
});

// (half as much again of the length of its edges were folds of over 60 degrees as the sheet of 2∗8 opened, and 35 % of those of 2∗2 while it was shut)
test('it opens as one smooth sheet, and shuts the same way: at nine places between', () => {
  const faceOf = (P, tri, i) => { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => P[3 * tri[i + k] + d])); return cross(less(b, a), less(c, a)); };
  for (const name of HATS) {
    const { o } = opening(name), { tri, n } = o, sides = new Map(), at = (t) => Float64Array.from(o.mesh.at(t).pos), areas = (P) => Array.from({ length: tri.length / 3 }, (_, i) => Math.hypot(...faceOf(P, tri, 3 * i)) / 2), ends = [areas(at(1)), areas(at(0))], there = [];
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); if (sides.has(key)) sides.get(key).push(t); else sides.set(key, [t]); }
    for (let q = 10; q >= 0; q--) {
      const P = at(q / 10), now = areas(P);
      let long = 0, bent = 0, small = 0;
      for (const [key, its] of sides) {
        if (its.length < 2) continue;
        const [u, v] = its.map((t) => faceOf(P, tri, t)), a = Math.floor(key / n), b = key % n, l = Math.hypot(...[0, 1, 2].map((d) => P[3 * a + d] - P[3 * b + d]));
        long += l;
        if (dot(u, v) < 0.5 * Math.hypot(...u) * Math.hypot(...v)) bent += l;
      }
      now.forEach((v, k) => { if (v < 0.3 * Math.min(ends[0][k], ends[1][k])) small += ends[1][k]; });
      assert.ok(bent < 5e-3 * long, `${name}: ${((100 * bent) / long).toFixed(2)} % of its edges are folds at ${q / 10}`);
      assert.ok(small < 2e-3 * ends[1].reduce((s, v) => s + v, 0), `${name}: a part of it shrinks on its way, at ${q / 10}`);
      there.push(P);
    }
    for (let q = 0; q <= 10; q++) assert.deepEqual(at(q / 10), there[10 - q], `${name}: at ${q / 10} it stands elsewhere on the way back`);
  }
});
