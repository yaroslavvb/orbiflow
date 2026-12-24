import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { makeSome, openOf } from '../src/open-unfold.js';
import { apply } from '../src/hyp.js';

// A copy of an open tile is the tile, moved by the card, which reckons in single numbers (open-plain.js, gl3-printed.js). The tile of ooooooo reaches 7.5 of the plane's own measure from its middle, and a copy
// whose middle is as far out again comes back to near the middle of the picture: what tells where it lies there is the little that is left of two great numbers. On Thu 24 Dec 2026 there were black wedges round
// the points where 28 of its tiles meet, and a splinter that stuck out of the disc; and on every surface of three handles and more, dots of the ground along the edges, for two copies side by side were each a
// tenth of a pixel off. Those copies go by their places in the mesh of them all, which is reckoned in full (open-landed.js: TORN, WORN).
const F = Math.fround;
/** Where the card has a place of the tile, moved by M, and how far that is from where it belongs, of the disc's radius. */
function off(M, x, y) {
  const at = (r) => { const v = [r(2 * r(x)), r(2 * r(y)), r(1 + r(r(r(x) * r(x)) + r(r(y) * r(y))))], q = [0, 3, 6].map((k) => r(r(r(r(M[k]) * v[0]) + r(r(M[k + 1]) * v[1])) + r(r(M[k + 2]) * v[2]))), w = r(q[2] + r(1 - r(r(r(x) * r(x)) + r(r(y) * r(y))))); return [q[0] / w, q[1] / w]; };
  const a = at((v) => v), b = at(F);
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

test('a copy that single numbers cannot place is told as such, and the others come to lie where they belong, for a tile that reaches far and for ones that do not', () => {
  const said = [];
  for (const [name, far] of [['ooooooo', true], ['oooo'], ['ooo'], ['iii'], ['3333', false], ['*642', false]]) {
    const model = makeModel(parseSignature(name));
    for (let i = 0; i < 9000 && makeSome(model, 50); i++) { /* until it is made */ }
    const { flat: { uv }, copies, landed } = openOf(model), n = uv.length / 2;
    // (by what is told of a copy: 0, nothing; 1, it leaves a crack; 2, it is torn)
    const worst = [0, 0, 0], told = [0, 0, 0];
    for (let c = 0; c < copies.count; c++) {
      const M = copies.at(c, 1), worn = landed.worn?.[c] ?? 0;
      told[worn]++;
      for (let k = 0; k < n; k++) {
        worst[worn] = Math.max(worst[worn], off(M, uv[2 * k], uv[2 * k + 1]));
        // (and what the mesh has of it is the place itself)
        if (k % 17 === 0) { const x = uv[2 * k], y = uv[2 * k + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), w = q[2] + 1 - r, i = 2 * (c * n + k); assert.ok(Math.hypot(landed.mesh.uv[i] - q[0] / w, landed.mesh.uv[i + 1] - q[1] / w) < 2e-7, `${name}: a place of copy ${c} in the mesh of them all`); }
      }
    }
    // (3e-5 of the radius: a fortieth of a pixel on a large screen)
    assert.ok(worst[0] < 3e-5 && worst[1] < 4e-4, `${name}: a copy of which nothing is told stands ${worst[0].toExponential(1)} of the radius off, one that is told to leave a crack ${worst[1].toExponential(1)}`);
    if (far === false) assert.equal(told[1] + told[2], 0, `${name}: ${told[1]} and ${told[2]} of ${copies.count} told`);
    if (far) assert.ok(worst[2] > 5e-3 && told[2] < copies.count / 2, `${name}: ${told[2]} of ${copies.count} torn, ${worst[2].toExponential(1)} off at the worst`);
    said.push(`${name}, ${copies.count} copies: ${told[2]} torn (${worst[2].toExponential(1)}), ${told[1]} beside a crack (${worst[1].toExponential(1)}), the others within ${worst[0].toExponential(1)}`);
  }
  console.log(said.join('; '));
});
