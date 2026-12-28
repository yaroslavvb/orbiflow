// slide-within.test.js — a ball that Unfold has laid open, turned by a hand: what is seen of it from within, on its far half, goes through the shutter along its own way, as what is seen of it in front does (last-picture.js, `ways`, in its own
// words; which half a pixel shows the stage tells it, gl3.js, tellFar, which tools/check/unfold/an-open-ball-is-seen-from-within-as-it-is-from-without.mjs looks at). His note of Sun 27 Dec 2026, 20:31, was of such a ball, ∗332 half open; until
// Mon 28 Dec each pixel went as the near half does.
import test from 'node:test';
import assert from 'node:assert/strict';

import { glsl, square } from './_glsl-lines.js';
import { FAR, LAST_FRAGMENT } from '../src/last-picture.js';
import { backTo } from '../src/printed-unfold.js';
import { openSheet, pictureOn } from './_open-hand-helpers.js';
import { apply, mul } from '../src/three-planes.js';

const [W, H] = [1200, 800], about = ([x, y, z], a) => { const l = Math.hypot(x, y, z), [u, v, w] = [x / l, y / l, z / l], c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + k * u * u, k * u * v - s * w, k * u * w + s * v, k * u * v + s * w, c + k * v * v, k * v * w - s * u, k * u * w - s * v, k * v * w + s * u, c + k * w * w]; };
/** The way that the ink says, px. (blur3.js, WAY_GLSL) */
const wayOf = ([a, b, c, d]) => [[a, b], [c, d]].map(([hi, lo]) => (Math.round(255 * hi) * 256 + Math.round(255 * lo) - 32768) * (1024 / 32767));

/** A ball in the middle of an exposure in which a hand has turned it by M: { way(x, y, shown), truly(x, y, side) }: the way of the pixel (x, y) as the shader has it, where the picture shows what shown(x, y) says (1, the near half, -1, the far one, 0, bare ground), and that of the place itself. null: none */
function exposed(sig, tile, by, M) {
  const S = openSheet(sig, { tile, size: [W, H], corner: [0, 0] }); S.parts.openHand.put({ by }); S.frames(2);
  const { told } = S, half = about(M.axis, M.angle / 2), mid = pictureOn(told, 'S', S.pane), start = pictureOn({ ...told, hand: { ...told.hand, by: mul(half, told.hand.by) } }, 'S', S.pane), { back, now, then, kappa, pole } = backTo(start.f, mid.f); let shown = () => 1;
  const said = { uMoved: true, uBack: square(back), uNow: now, uThen: then, uKind: [kappa, pole], uWay: [W, H], uLast: Object.assign(([u, v]) => { const s = shown(u * W, (1 - v) * H); return [0, 0, 0, s > 0 ? 1 : s < 0 ? FAR / 255 : 0]; }, { size: [W, H] }), vAt: [0, 0] }, run = glsl(LAST_FRAGMENT, said);
  return {
    mid,
    way(x, y, what) { shown = what; said.vAt = [x / W, 1 - y / H]; const got = run('main'); return got && wayOf(got.oInk); },
    truly(x, y, side) { const f = mid.f, u = ((2 * x) / W - 1 - f.shift[0]) / f.x, v = (1 - (2 * y) / H - f.shift[1]) / f.y, [p, q] = apply(back, [u, v, side * Math.sqrt(1 - u * u - v * v)]), [a, b] = [(1 + then[2] + p * then[0]) * (W / 2), (1 - then[3] - q * then[1]) * (H / 2)]; return [2 * (x - a), -2 * (y - b)]; },
  };
}

test('each pixel of a turned ball goes as that half of it does which it shows, at every place of the globe and whichever way the hand goes', () => {
  let apart = 0;
  for (const [axis, angle] of [[[1, 0, 0], 0.12], [[0.4, 0.3, 1], 0.1], [[0.2, -1, 0.7], 0.14], [[0, 0, 1], 0.1]]) {
    const { mid: { mid: [cx, cy], r }, way, truly } = exposed('*332', 0.7, about([1, 0.2, 0], 2.6), { axis, angle });
    for (const [a, s] of [[0.3, 0.2], [1.4, 0.55], [2.6, 0.8], [4.1, 0.9], [5.5, 0.7], [0, 0.95]]) {
      const x = Math.round(cx + s * r * Math.cos(a)) + 0.5, y = Math.round(cy + s * r * Math.sin(a)) + 0.5, near = truly(x, y, 1), far = truly(x, y, -1), says = `${axis} by ${angle}, at ${s} of the radius`;
      for (const [side, want] of [[1, near], [-1, far]]) { const got = way(x, y, () => side); assert.ok(got && Math.hypot(got[0] - want[0], got[1] - want[1]) < 0.12, `${says}: what shows the ${side > 0 ? 'near' : 'far'} half goes ${got?.map((v) => v.toFixed(1))} px, and it is ${want.map((v) => v.toFixed(1))}`); }
      apart = Math.max(apart, Math.hypot(near[0] - far[0], near[1] - far[1]));
    }
  }
  assert.ok(apart > 40, `the two halves go up to ${apart.toFixed(0)} px apart`);
});

test('bare ground goes with the half that comes by there, and with none where nothing does; and the line along a border of the near half goes with that', () => {
  const { mid: { mid: [cx, cy], r }, way, truly } = exposed('*332', 0.7, about([1, 0.2, 0], 2.6), { axis: [0.3, 0.2, 1], angle: 0.16 }), X = Math.round(cx + 0.55 * r) + 0.5, Y = Math.round(cy + 0.3 * r) + 0.5, near = truly(X, Y, 1), far = truly(X, Y, -1), is = (got, want) => !!got && Math.hypot(got[0] - want[0], got[1] - want[1]) < 0.12;
  assert.ok(Math.hypot(near[0] - far[0], near[1] - far[1]) > 12);
  // (a sheet of either half that ends just beside the pixel, on the one side or the other; and none within reach)
  for (const [half, want] of [[1, near], [-1, far]]) for (const [dx, dy] of [[6, 0], [-6, 0], [0, 9], [0, -9]]) assert.ok(is(way(X, Y, (x, y) => ((x - X - dx) * dx + (y - Y - dy) * dy >= 0 ? half : 0)), want), `beside the ${half > 0 ? 'near' : 'far'} half, ${dx} ${dy}`);
  assert.equal(way(X, Y, (x) => (x > X + 200 ? 1 : 0)), null, 'nothing comes by: it stays bare, and is not smeared');
  // (its outer half has nothing of the near sheet under it, and by the picture's depth the far one is there)
  assert.ok(is(way(X, Y, (x) => (x > X + 1 ? 1 : -1)), near), 'a pixel beside the near half'); assert.ok(is(way(X, Y, (x) => (x > X + 4 ? 1 : -1)), far), 'and one farther off');
});
