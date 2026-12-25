// The cuffs of a cut body as they stand open: as wide all along the rim as on the closed body (body-cuffs.js). Without that the cuff of a crown's neck was 27 to 54 thousandths of the body wide, where 45
// are meant, because its rim opens with the bends of the exact cut rounded and the other edge of the cuff kept them: seen on the first pictures of 333∗∞, Thu 24 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doCut, endTokens, makeModel } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { bodyAfter, bodyFor } from '../src/body-map.js';
import { cutBody, spreadOf } from '../src/body-cut.js';
import { evenCuffs } from '../src/body-cuffs.js';
import { whole } from '../src/in-steps.js';

const of = (sig) => makeModel(parseSignature(sig)), p3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
/** How far the point p is from the closed line L. */
function toLine(p, L) {
  let least = Infinity;
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length], u = [0, 1, 2].map((k) => b[k] - a[k]), w = [0, 1, 2].map((k) => p[k] - a[k]), t = Math.max(0, Math.min(1, (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1)));
    least = Math.min(least, Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]));
  }
  return least;
}
/** The points of the other edge of the cuff k: on it, and on a triangle beside it that is none of its. */
function otherEdge(C, k) {
  const its = new Set(), rest = new Set(), rim = new Set(C.sides[k].rim.map((i) => C.node[i]));
  C.tri.forEach((i, j) => (C.band[(j / 3) | 0] === k ? its : rest).add(C.node[i]));
  return [...its].filter((i) => rest.has(i) && !rim.has(i));
}
/** The widths of the cuff k, in thousandths of the body, at the points of its other edge, where the points of the body stand as P has them. */
function widths(C, k, P) { const rim = C.sides[k].rim.map((i) => p3(P, i)); return otherEdge(C, k).map((i) => (1000 * toLine(p3(P, i), rim)) / C.base.size); }

/** How thick the thinnest slab is, nearly, that the closed line L lies in: square to the area that it goes round. */
function offPlane(L) {
  const mid = [0, 1, 2].map((k) => L.reduce((sum, p) => sum + p[k], 0) / L.length), P = L.map((p) => p.map((v, k) => v - mid[k])), area = [0, 0, 0];
  P.forEach((u, i) => { const v = P[(i + 1) % P.length]; area[0] += u[1] * v[2] - u[2] * v[1]; area[1] += u[2] * v[0] - u[0] * v[2]; area[2] += u[0] * v[1] - u[1] * v[0]; });
  const off = P.map((p) => (p[0] * area[0] + p[1] * area[1] + p[2] * area[2]) / Math.hypot(...area));
  return Math.max(...off) - Math.min(...off);
}

test('a cuff that stands open is as wide everywhere as on the closed body: on the neck of a crown, about a slit, on a neck between two pairs of pants and on a curve that he cuts', () => {
  for (const [sig, two] of [['333*i', ''], ['o**234', 'Ab'], ['22*22', ''], ['o33', 'a0']]) {
    const m = of(sig);
    let body = bodyFor(m);
    if (two) { const before = { ...m }, tok = endTokens(m); doCut(m, ...[...two].map((x) => tok.end(x))); body = bodyAfter(body, before, m); }
    const C = cutBody(body, m), { D } = spreadOf(C), open = Float64Array.from(C.X, (x, i) => x + D[i]);
    assert.ok(C.sides.length, sig);
    C.sides.forEach((side, k) => {
      if (!side.rim.length) return;
      const shut = widths(C, k, C.X), now = widths(C, k, open), most = Math.max(...now.map((w, i) => Math.abs(w - shut[i])));
      assert.ok(shut.length > 8 && most < 5, `${sig} ${two}: the cuff ${side.key} is ${Math.min(...now).toFixed(1)} to ${Math.max(...now).toFixed(1)} wide, and closed ${Math.min(...shut).toFixed(1)} to ${Math.max(...shut).toFixed(1)}`);
    });
    // (and no triangle beside a rim lies the other way round for anyone to see: at most a point of the picture high)
    let high = 0;
    for (let j = 0; j < C.tri.length; j += 3) {
      const turn = (P) => { const [a, b, c] = [0, 1, 2].map((k) => p3(P, C.tri[j + k])), u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]); return { n: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], side: Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...u.map((x, k) => x - v[k]))) }; };
      const was = turn(C.X), now = turn(open);
      if (was.n[0] * now.n[0] + was.n[1] * now.n[1] + was.n[2] * now.n[2] < 0) high = Math.max(high, Math.hypot(...now.n) / now.side / C.base.size);
    }
    assert.ok(high < 4e-3, `${sig} ${two}: a triangle ${(1000 * high).toFixed(1)} thousandths high is turned over`);
    // (The thin neck of a crown stands open as a plain ring. The line of its cut goes aside at a seam of the page's sheet, and either rim had that bend: up to 27 thousandths of the body off the plane it lies in, on o∗∗234.)
    for (const { c, key, s, rim, lips } of C.sides) if (m.st.cuts[c].crown !== undefined && !lips) { const wide = 1000 * offPlane(rim.map((i) => p3(open, i))) / C.base.size; assert.ok(wide < 9, `${sig} ${two}: the rim ${key}/${s} is ${wide.toFixed(1)} thousandths of the body off a plane`); }
  }
});

/** The deepest notch of the closed line L, over the length h: the fourth difference of places so far apart, nothing where the bend of a line changes evenly. */
function notch(L, h) {
  const m = L.length, s = [0];
  for (let i = 0; i < m; i++) s.push(s[i] + Math.hypot(...L[(i + 1) % m].map((v, k) => v - L[i][k])));
  const at = (t) => { t = ((t % s[m]) + s[m]) % s[m]; let i = 0; while (i < m - 1 && s[i + 1] <= t) i++; const f = (t - s[i]) / (s[i + 1] - s[i] || 1); return L[i].map((v, k) => v + f * (L[(i + 1) % m][k] - v)); };
  let most = 0;
  for (let t = 0; t < s[m]; t += h / 6) { const [a, b, c, d, e] = [-2, -1, 0, 1, 2].map((k) => at(t + k * h)); most = Math.max(most, Math.hypot(...c.map((v, k) => v - (4 * (b[k] + d[k]) - a[k] - e[k]) / 6))); }
  return most;
}

test('the rims of a crown\'s neck and the other edges of its cuffs have no notches', () => {
  // (seen from the side at 1.8 times, Thu 24 Dec 2026: both rims of 333∗4 had one of a pixel or two where the seam of the page's sheet crosses the neck, up to 3.1 thousandths of the body deep; and the other
  // edges of the cuffs stood up to 2.8 thousandths too near to the rim, or too far)
  for (const sig of ['333*4', '333*i', '23*45']) {
    const m = of(sig), C = cutBody(bodyFor(m), m), { D } = spreadOf(C), open = Float64Array.from(C.X, (x, i) => x + D[i]);
    C.sides.forEach((side, k) => {
      const deep = (1000 * notch(side.rim.map((i) => p3(open, i)), 0.02 * C.base.size)) / C.base.size, wide = widths(C, k, open);
      assert.ok(deep < 1.9, `${sig}: a notch of ${deep.toFixed(2)} thousandths of the body in the rim ${side.key}/${side.s}`);
      assert.ok(wide.every((w) => Math.abs(w - 45) < 0.5), `${sig}: the cuff ${side.key}/${side.s} is ${Math.min(...wide).toFixed(1)} to ${Math.max(...wide).toFixed(1)} wide`);
    });
  }
});

test('a body whose pieces have not moved is left as it is', () => {
  const m = of('333*i'), C = cutBody(bodyFor(m), m), D = new Float64Array(C.X.length);
  for (const c of C.cuts) whole(evenCuffs(C, D, c, function* () {}));
  assert.ok(D.every((v) => Math.abs(v) < 1e-9 * C.base.size));
});
