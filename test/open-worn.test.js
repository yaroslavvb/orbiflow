import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { apply } from '../src/hyp.js';
import { openedOf } from './_open-helpers.js';

// A copy of an open tile is the tile, moved by the card, which reckons in single numbers (open-plain.js, gl3-printed.js). The tile of ooooooo reaches 7.5 of the plane's own measure from its middle, and a copy
// whose middle is as far out again comes back to near the middle of the picture: what tells where it lies there is the little that is left of two great numbers. On Thu 24 Dec 2026 there were black wedges round
// the points where 28 of its tiles meet, and a splinter that stuck out of the disc; and on every surface of three handles and more, dots of the ground along the edges, for two copies side by side were each a
// tenth of a pixel off. Those copies go by their places in the mesh of them all, which is reckoned in full (open-landed.js: TORN, WORN).
const F = Math.fround;
/** Each surface is opened once. */
const made = new Map(), openingOf = (name) => { if (!made.has(name)) made.set(name, openedOf(makeModel(parseSignature(name))).o); return made.get(name); };
/** Where the card has a place of the tile, moved by M, and how far that is from where it belongs, of the disc's radius. */
function off(M, x, y) {
  const at = (r) => { const v = [r(2 * r(x)), r(2 * r(y)), r(1 + r(r(r(x) * r(x)) + r(r(y) * r(y))))], q = [0, 3, 6].map((k) => r(r(r(r(M[k]) * v[0]) + r(r(M[k + 1]) * v[1])) + r(r(M[k + 2]) * v[2]))), w = r(q[2] + r(1 - r(r(r(x) * r(x)) + r(r(y) * r(y))))); return [q[0] / w, q[1] / w]; };
  const a = at((v) => v), b = at(F);
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

test('a copy that single numbers cannot place is told as such, and the others come to lie where they belong, for a tile that reaches far and for ones that do not', () => {
  const said = [];
  for (const [name, far] of [['ooooooo', true], ['oooo'], ['ooo'], ['iii'], ['3333', false], ['*642', false]]) {
    const { flat: { uv }, copies, landed } = openingOf(name), n = uv.length / 2;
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

test('the border of a copy that would be torn is told as it lies in the disc, every stretch of it that can be seen, and of no other copy', () => {
  // (the card laid these lines by the copy's own numbers too: up to a third of the picture away, and so pale that nobody saw it. Beside them the nearer copy's was seen as a line of dashes)
  for (const name of ['ooooooo', 'ooooo*', 'ooo']) {
    const { uv, copies, landed, edges: { flat: sides } } = openingOf(name), { lines, worn } = landed;
    if (name === 'ooo') { assert.equal(lines, null, 'none of ooo is torn'); continue; }
    const at = (M, i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), w = q[2] + 1 - r; return [q[0] / w, q[1] / w]; };
    let n = 0;
    for (let c = 0; c < copies.count; c++) {
      assert.equal(lines.from[c], n, `${name}: where the border of copy ${c} begins`);
      if (worn[c] !== 2) continue;
      const M = copies.at(c, 1);
      sides.kind.forEach((kind, i) => {
        const a = at(M, sides.ends[2 * i]), b = at(M, sides.ends[2 * i + 1]), told = lines.kind[n] === kind && Math.hypot(lines.ends[8 * n] - a[0], lines.ends[8 * n + 1] - a[1], lines.ends[8 * n + 4] - b[0], lines.ends[8 * n + 5] - b[1]) < 2e-7;
        // (what is nearer the rim than half a thousandth is left out)
        if (!told && Math.max(1 - Math.hypot(...a), 1 - Math.hypot(...b)) < 5.1e-4) return;
        assert.ok(told, `${name}: stretch ${i} of copy ${c}`);
        assert.deepEqual([2, 3, 6, 7].map((k) => lines.ends[8 * n + k]), [0, 1, 0, 1]);
        n++;
      });
    }
    assert.ok(n > 1000 && lines.from[copies.count] === n && lines.kind.length === n, `${name}: ${n} stretches told of ${lines.kind.length}`);
    assert.equal(name.includes('*'), lines.kind.includes(-1), `${name}: a mirror is told as one`);
  }
});

test('of the copies that come with the end of the way, those that the card would tear are left out, and there are few of them', () => {
  // (how many of ooooooo are looked for so far out goes by the last digits of its numbers: 1,200 where it opened until Sat 2 Jan 2027, with 123 of them torn and some there twice, and 302 from the middle of its tile)
  for (const [name, some] of [['ooooooo', 1], ['ooooo*', 6], ['ooo', 0]]) {
    const { uv, copies, edges: { flat: { ends } }, landed: { tears } } = openingOf(name), all = copies.about([0, 0, 1]);
    if (!some) { assert.equal(tears, null, `${name}: none is torn`); continue; }
    let out = 0, worst = 0, area = 0;
    for (let c = copies.count; c < all.count; c++) {
      const M = all.at(c), at = (i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, q = apply(M, [2 * x, 2 * y, 1 + r]), w = q[2] + 1 - r; return [q[0] / w, q[1] / w]; };
      if (!tears(M)) { for (let i = 0; i < ends.length; i += 30) worst = Math.max(worst, off(M, uv[2 * ends[i]], uv[2 * ends[i] + 1])); continue; }
      let twice = 0;
      for (let i = 0; i < ends.length; i += 2) { const a = at(ends[i]), b = at(ends[i + 1]); twice += a[0] * b[1] - b[0] * a[1]; }
      out++; area += Math.abs(twice) / 2 / Math.PI;
    }
    assert.ok(out >= some && out < 0.15 * all.count, `${name}: ${out} of ${all.count} left out`);
    // (a five-hundredth of the radius: a pixel on his laptop. And all together they are a fiftieth of the disc: a sheet of their colour lies under them)
    assert.ok(worst < 2e-3, `${name}: one that is drawn stands ${worst.toExponential(1)} of the radius off`);
    assert.ok(area < 0.025, `${name}: what is left out is ${(100 * area).toFixed(2)} % of the disc`);
  }
});
