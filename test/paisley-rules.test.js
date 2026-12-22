// paisley-rules.test.js — the rules of a shape print (the top of src/vendor/folding/shapes.js), held for the seventeen
// prints the page draws. A mark that touches itself, or two that touch or lie in each other, would show a hairline in
// 3D; two nearer than two texels of the print's texture would run together there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS } from '../src/vendor/folding/groups.js';
import { printFor, printUniforms, DEFAULT_PATTERN } from '../src/vendor/folding/pattern.js';
import { copiesIn } from '../src/vendor/folding/shapes.js';
import { boxOfXY } from '../src/vendor/folding/geom.js';

const side = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
const toSegment = (x, y, ax, ay, bx, by) => {
  const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - ax - t * ex, y - ay - t * ey);
};
/** The distance between edge i of the outline P and edge j of Q (points x, y, x, y, …): 0 where they cross. */
function apart(P, i, Q, j) {
  const k = (2 * i + 2) % P.length, l = (2 * j + 2) % Q.length;
  const a = [P[2 * i], P[2 * i + 1]], b = [P[k], P[k + 1]], c = [Q[2 * j], Q[2 * j + 1]], d = [Q[l], Q[l + 1]];
  if (side(...a, ...b, ...c) * side(...a, ...b, ...d) < 0 && side(...c, ...d, ...a) * side(...c, ...d, ...b) < 0) return 0;
  return Math.min(toSegment(...a, ...c, ...d), toSegment(...b, ...c, ...d), toSegment(...c, ...a, ...b), toSegment(...d, ...a, ...b));
}
const inside = (P, x, y) => {
  let inn = false;
  for (let i = 0, n = P.length; i < n; i += 2) {
    const k = (i + 2) % n;
    if ((P[i + 1] > y) !== (P[k + 1] > y) && x < P[i] + ((y - P[i + 1]) * (P[k] - P[i])) / (P[k + 1] - P[i + 1])) inn = !inn;
  }
  return inn;
};

test('every mark of the seventeen prints keeps clear of itself and of every other mark', () => {
  for (const g of GROUPS) {
    const print = printFor(g, DEFAULT_PATTERN), { tex } = printUniforms(print);
    const gap = (2 * Math.max(Math.hypot(...tex.e1), Math.hypot(...tex.e2))) / tex.size;
    for (const { pts: P } of print.polys) {
      const n = P.length / 2, [x0, y0, x1, y1] = boxOfXY(P);
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;                          // (they share a corner)
        assert.ok(apart(P, i, P, j) > 1e-9 * print.size, `${g.id}: a mark touches itself`);
      }
      const near = copiesIn(print, [x0 - gap, y0 - gap, x1 + gap, y1 + gap]), others = near.filter((Q) => Q[0] !== P[0] || Q[1] !== P[1]);
      assert.equal(others.length, near.length - 1, `${g.id}: no element of the group but the identity leaves the mark as it is`);
      for (const Q of others) {
        assert.ok(!inside(P, Q[0], Q[1]) && !inside(Q, P[0], P[1]), `${g.id}: a mark lies inside another`);
        for (let j = 0; j < Q.length / 2; j++) {
          const x = Q[2 * j], y = Q[2 * j + 1], far = gap + 0.05;      // (an edge is shorter than 0.05: one that starts farther off than this stays clear)
          if (x < x0 - far || x > x1 + far || y < y0 - far || y > y1 + far) continue;
          for (let i = 0; i < n; i++) assert.ok(apart(P, i, Q, j) >= gap, `${g.id}: two marks run together`);
        }
      }
    }
  }
});
