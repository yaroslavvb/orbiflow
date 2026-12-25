// The side of the pattern that a closed figure wears (src/skin-hand.js): the very tile that it opens into. Until Thu 24 Dec 2026 a hat, a dome and a ball with a cross-cap wore that tile's mirror
// image, and the Pebbles, which have other colours in a mirror image, changed them all at the press of Unfold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, det, mul } from '../src/hyp.js';
import { PLANES } from '../src/three-planes.js';
import { overIn } from '../src/skin-rigid.js';
import { seenOver } from '../src/skin-hand.js';
import { wornShape } from '../src/skin-sheet.js';
import { makeModel, parseSignature } from '../src/model.js';
import { opening } from './_open-helpers.js';

/** All 23 of his 411 that wore the other side; and some that never did: plates, balls, a tube, a strip, a rosette, handles, cross-caps with other ends. */
const TURNED = ['4*2', '3*3', '2*22', 'xx', '22x', '2*2', '3*2', '2*3', '2*', '3*', '4*', '*', 'x', '2x', '3x', '2*32', '3*4', '4*3', '2*23', '3*22', '3*7', '3*i', 'i*i'];
const NEVER = ['*632', '*532', '*237', '632', '532', '237', '2222', '*x', '*ii', '*4.', '5.', 'o2', 'o*642', '*642*', 'xxx', '22*', '23*', '*22i', 'iii'];

test('a closed figure is the tile that it opens into, place for place, and not its mirror image', () => {
  for (const name of [...TURNED, ...NEVER]) {
    const { model, o } = opening(name), w = wornShape(model);
    assert.equal(o.beyond, false, `${name}: the tile is told as another one than the figure wears`);
    assert.ok(det(w.home) > 0, `${name}: the figure's own places are the pattern seen from behind`);
    mul(w.home, w.from).forEach((v, i) => assert.ok(Math.abs(v - (i % 4 ? 0 : 1)) < 1e-9, `${name}: home and from do not belong together`));
    assert.equal(seenOver(w.mesh.at(1), w.sheet), false, `${name}: the eye sees the pattern on it as a mirror image`);
  }
});

test('told as the tile beyond the mirror, its rim still lies on mirrors of the pattern', () => {
  for (const name of TURNED.filter((n) => /\*/.test(n))) {
    const model = makeModel(parseSignature(name));
    if (model.kind === 'H') continue;                                            // (there the pattern's hexagons say it: worn-places.test.js)
    const w = wornShape(model), plane = PLANES[w.kappa], { places, pos, tri } = w.mesh.at(1), n = pos.length / 3, once = new Map(), rail = w.rails.flatMap(({ points: l, closed }) => l.map((q, j) => [l[j ? j - 1 : l.length - 1], q]).slice(closed ? 0 : 1)), tol = 2e-3 * w.radius;
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], key = Math.min(a, b) * n + Math.max(a, b); once.set(key, !once.has(key)); }
    // (on 2∗2, 2∗3 and 3∗2 a patch of the sheet stands in one spot, where the cut comes to the rim: those are no points of the rim)
    const spots = new Map(), spotOf = (i) => [0, 1, 2].map((d) => Math.round((pos[3 * i + d] / w.radius) * 1e4)).join(); for (let i = 0; i < n; i++) spots.set(spotOf(i), (spots.get(spotOf(i)) || 0) + 1);
    let on = 0;
    for (const [key, alone] of once) if (alone) {
      const i = key % n, at = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
      if (spots.get(spotOf(i)) > 1) continue;
      // (a cut to a cone point is a border too, and leaves the rim)
      const off = ([a, b]) => { const u = b.map((v, d) => v - a[d]), s = Math.max(0, Math.min(1, u.reduce((m, v, d) => m + v * (at[d] - a[d]), 0) / Math.max(1e-18, u.reduce((m, v) => m + v * v, 0)))); return Math.hypot(...u.map((v, d) => a[d] + s * v - at[d])); };
      if (!rail.some((l) => off(l) < tol)) continue;
      const p = plane.unit(apply(w.home, [places[3 * i], places[3 * i + 1], places[3 * i + 2]])), g = overIn(model, p);
      assert.ok(plane.dist(p, plane.unit(apply(g, p))) < 0.02, `${name}: a point of the rim lies on no mirror`);
      on++;
    }
    assert.ok(on > 40, `${name}: ${on} points of the rim were asked`);
  }
});

test('the motion that turns the pattern over is one of the pattern, the nearest', () => {
  for (const [name, p] of [['4*2', [0.3, 0.2, 1]], ['*442', [0.1, 0.4, 1]], ['22x', [0.2, 0.1, 1]], ['3*', [0, 0, 1]], ['x', [0, 0, 1]]]) {
    const model = makeModel(parseSignature(name)), g = overIn(model, p);
    assert.ok(det(g) < 0, name);
  }
  for (const name of ['632', '532', '2222', 'o']) assert.equal(overIn(makeModel(parseSignature(name)), [0, 0, 1]), null, `${name} has no such motion`);
});
