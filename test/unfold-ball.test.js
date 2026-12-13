// The ball the folded sheet stands on before it opens is as round and as even as the page's own, from every side.
// His note of Fri 11 Dec 2026, 20:35, on the iPad, on the unfolding of 532: "When I spin the sphere, I see the
// unevenness, so I need a better rendering of the sphere there."
//
// The page's ball is shaded by its own normals, and the sheet on it by those of its flat triangles. So the unevenness is
// a number: how far the sheet's normals are off the ball's, over the part of the ball that no spike or neck takes. On
// 532 they were 10 degrees off (99 % of the ball within that): the triangles in the middle of a leaf were half the
// ball's radius long, the leaves stopped short of the ball's rim or stood past it, a seam broke in the middle of its
// leaf, and on the sphere the tile's pieces had cracks between them. The class is every ball the sheet stands on: the
// pillows of the sphere, the plane and the hyperbolic plane, the balls with necks and crowns, the spindles and the ones
// with pinched caps. (A ball with handles is laid by unfold-handle.js, by rings of its own.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { __test as stage } from '../src/vendor/zipper/render3d.js';
import { fanOf, ringsFor, along } from '../src/vendor/folding/fan.js';
import { mapLead, mapUnfold } from '../src/unfold.js';
import { CATALOGUE, keptSurface, sheetAt, sub, dot, cross, len, unit } from './_unfold-start-helpers.js';

const DEG = 180 / Math.PI;
/** Every figure that is one ball, whose sheet has a start on it: the catalogue's, and some that are typed. */
const BALLS = [...CATALOGUE, '44', '77', '22*2', '23*3', '22*ii', '2i*i', 'ff*22', '222*2i'].map((s) => keptSurface(s))
  .filter((o) => o.S && o.pl.sets && !o.endless && o.fig.pose.pieces.length === 1 && !o.fig.pose.pieces[0].shape && !(o.fig.pose.tubes || []).length);
/** The direction d is on the round part of a ball: k times as far from every end's axis as the foot of that end, at least. */
const onRound = (ball, k) => (d) => (ball.ends || []).every((e) => dot(d, e.dir) < Math.cos((e.kind === 'spike' ? e.th0 : e.thB) * k));

/**
 * How even the sheet is on the round part of its ball: the angle between the normal it is shaded by and the ball's own,
 * in degrees (mean; most: what 99 % of the part is within); its longest edge, and how deep its flat triangles lie under
 * the ball, in the ball's radius. ball: { c, R } and its ends; or the sphere that a kaleidoscope's piece is a part of.
 */
function evenness(o, ball = o.fig.pose.pieces[0]) {
  const { S } = o, W = sheetAt(o, 0), free = onRound(ball, 1.12), tri = S.M.tri, m = tri.length / 3, N = new Float64Array(W.length);
  stage.accumulateNormals(W, tri, m, N);
  const at = (i) => [W[3 * i] - ball.c[0], W[3 * i + 1] - ball.c[1], W[3 * i + 2] - ball.c[2]], normal = (i) => unit([N[3 * i], N[3 * i + 1], N[3 * i + 2]]);
  const off = [];
  let sum = 0, area = 0, longest = 0, depth = 0;
  for (let j = 0; j < m; j++) {
    const t = [tri[3 * j], tri[3 * j + 1], tri[3 * j + 2]], P = t.map(at);
    if (!P.every((q) => Math.abs(len(q) - ball.R) < 1e-4 * ball.R && free(unit(q)))) continue;
    const n = t.map(normal), part = len(cross(sub(P[1], P[0]), sub(P[2], P[0]))) / 8;
    for (let i = 0; i < 3; i++) longest = Math.max(longest, len(sub(P[i], P[(i + 1) % 3])));
    for (const k of [[0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9], [1 / 3, 1 / 3, 1 / 3]]) {
      // (either way out: a sheet with a pinched cap has one side)
      const mix = (Q) => [0, 1, 2].map((i) => k[0] * Q[0][i] + k[1] * Q[1][i] + k[2] * Q[2][i]), p = mix(P), a = DEG * Math.acos(Math.min(1, Math.abs(dot(unit(mix(n)), unit(p)))));
      off.push([a, part]); sum += a * part; area += part; depth = Math.max(depth, 1 - len(p) / ball.R);
    }
  }
  off.sort((a, b) => b[0] - a[0]);
  let most = 0, over = 0;
  for (const [a, part] of off) { over += part; if (over > 0.01 * area) { most = a; break; } }
  return { mean: sum / area, most, longest: longest / ball.R, depth, share: area / (4 * Math.PI * ball.R * ball.R) };
}

test('the sheet is as even as the ball it stands on, whatever way that is turned', () => {
  assert.ok(BALLS.length > 60 && ['532', '432', '332', '632', '2222', '237', '23i', '22', '22x', 'xx', '23*', '22*i'].every((s) => BALLS.some((o) => o.sig === s)), `balls: ${BALLS.length}`);
  for (const o of BALLS) {
    const e = evenness(o), pillow = o.pl.kind === 'morph' || o.pl.kind === 'spindle', says = `${o.sig} (${o.pl.kind})`;
    assert.ok(e.share > 0.5, `${says}: ${(100 * e.share).toFixed(0)} % of the ball looked at`);
    assert.ok(e.mean < (pillow ? 0.45 : 0.7), `${says}: the light is ${e.mean.toFixed(2)} degrees off the ball's on the mean`);
    assert.ok(e.most < (pillow ? 2.2 : o.pl.kind === 'crosscap' ? 4.5 : 3), `${says}: 99 % of the light is within ${e.most.toFixed(2)} degrees of the ball's`);
    assert.ok(e.longest < (pillow ? 0.19 : 0.3), `${says}: an edge ${e.longest.toFixed(3)} of the ball's radius long`);
    assert.ok(e.depth < (pillow ? 0.004 : 0.008), `${says}: a triangle ${(100 * e.depth).toFixed(2)} % of the radius under the ball`);
  }
});

test('a kaleidoscope\'s piece of the sphere is as even as the page\'s, which the sheet is', () => {
  // (∗532 and its kind. The piece is the sheet itself, and nothing moves; its triangles were as coarse as a ball's)
  const pieces = [...CATALOGUE, '*44', '*229'].map((s) => keptSurface(s)).filter((o) => o.S && o.pl.exact && o.fig.pose.pieces[0].plate && o.fig.pose.pieces[0].plate.round);
  assert.ok(pieces.length >= 10 && ['*532', '*432', '*332', '*222', '*'].every((s) => pieces.some((o) => o.sig === s)), `pieces of the sphere: ${pieces.map((o) => o.sig).join(' ')}`);
  for (const o of pieces) {
    // (a plate stands upright before the eye at home: its own x runs to the left there, y up, z toward the eye)
    const p = o.fig.pose.pieces[0], { c, R } = p.plate.round, e = evenness(o, { c: [p.c[0] - c[0], p.c[1] + c[2], p.c[2] + c[1]], R });
    assert.ok(e.share > 0.008 && e.depth < 0.002, `${o.sig}: the sheet lies on the page's sphere (a triangle ${(100 * e.depth).toFixed(2)} % of the radius under it)`);
    assert.ok(e.mean < 0.3 && e.most < (o.sig === '*229' ? 1.2 : 0.9), `${o.sig}: the light is ${e.mean.toFixed(2)} degrees off the sphere's on the mean, and within ${e.most.toFixed(2)} over 99 % of the piece`);
  }
});

test('the ball has no crack: each side of a triangle is a side of one more', () => {
  for (const o of BALLS) {
    // (the Pocket and the bottle pass through themselves, and the two sides of their seams have points of their own:
    //  test/unfold-starts.test.js holds those seams shut)
    if (o.pl.kind === 'crosscap' || o.pl.kind === 'bottle') continue;
    const { S, fig } = o, W = sheetAt(o, 0), ball = fig.pose.pieces[0], free = onRound(ball, 1.02), n = S.n, at = (v) => [W[3 * v], W[3 * v + 1], W[3 * v + 2]];
    /** The sides that are one triangle's alone, the points taken by the names id gives them: [a point, the other]. */
    const alone = (sides, id) => {
      const once = new Map();
      for (const [p, q] of sides) { const a = Math.min(id(p), id(q)), b = Math.max(id(p), id(q)); if (a !== b) { const k = a * n + b; if (once.has(k)) once.set(k, null); else once.set(k, [p, q]); } }
      return [...once.values()].filter(Boolean);
    };
    // the mesh's own borders: the tile's rim. Then with the points that stand on one another taken for one
    const all = [], tri = S.M.tri;
    for (let i = 0; i < tri.length; i++) all.push([tri[i], tri[i % 3 === 2 ? i - 2 : i + 1]]);
    const rim = alone(all, (v) => v), near = new Map(), seen = [];
    for (const v of new Set(rim.flat())) {
      const p = at(v), u = seen.find((x) => Math.abs(x.p[0] - p[0]) < 4e-5 * ball.R && len(sub(x.p, p)) < 4e-5 * ball.R);
      near.set(v, u ? u.v : v);
      if (!u) seen.push({ v, p });
    }
    assert.ok(rim.length > 60, `${o.sig}: ${rim.length} sides of triangles on the tile's rim`);
    const open = alone(rim, (v) => near.get(v)).filter((s) => s.every((v) => free(unit(sub(at(v), ball.c))))).length;
    assert.equal(open, 0, `${o.sig} (${o.pl.kind}): ${open} sides of triangles stand alone on the ball`);
  }
});

test('a seam goes round the ball as a line of the page does: no chord, no notch', () => {
  // (532's had chords of half the ball's radius, and where one passed the middle of a leaf it broke. The creases are not
  //  drawn before the tile bends at them)
  let n = 0;
  for (const o of BALLS) {
    const { S, fig, pl } = o, ball = fig.pose.pieces[0], free = onRound(ball, 1.02);
    mapLead(S, pl, 0);
    for (const e of S.edges.filter((x) => !x.mirror && !x.open)) {
      let last = null, way = null;
      for (let i = 0; i < e.out.length; i += 3) {
        const p = sub(pl.toWorld([e.out[i], e.out[i + 1], e.out[i + 2]]), ball.c);
        if (Math.abs(len(p) - ball.R) > 1e-4 * ball.R || !free(unit(p))) { last = way = null; continue; }
        if (last && len(sub(p, last)) > 1e-5 * ball.R) {
          n++;
          const mid = [0, 1, 2].map((k) => (p[k] + last[k]) / 2), step = unit(sub(p, last)), long = len(sub(p, last)) / ball.R;
          assert.ok(long < 0.14 && 1 - len(mid) / ball.R < 0.0025, `${o.sig} (${pl.kind}): a seam's chord ${long.toFixed(3)} of the radius long`);
          if (way) assert.ok(dot(step, way) > Math.cos(10 / DEG), `${o.sig} (${pl.kind}): a seam turns by ${(DEG * Math.acos(Math.min(1, dot(step, way)))).toFixed(0)} degrees at one of its points`);
          way = step; last = p;
        } else if (!last) last = p;
      }
    }
    mapUnfold(S, 1);
  }
  assert.ok(n > 5000, `steps of the seams: ${n}`);
});

test('the fan: a polygon in rings about its middle, whole, every triangle the same way round', () => {
  for (const k of [2, 3, 4, 5, 6, 8]) {
    const { density, parts } = ringsFor(k);
    // (a lune's two corners have no polygon in the plane: its fan is made in space, unfold-sph.js)
    const V = k === 2 ? [[1, 0, 0], [-1, 0, 0]] : Array.from({ length: k }, (_, i) => { const a = (2 * Math.PI * (i + 0.2 * Math.sin(3 * i))) / k, r = 1 + 0.2 * Math.cos(2 * i); return [r * Math.cos(a), r * Math.sin(a)]; });
    const F = fanOf(V, density, parts, k === 2 ? [0, 0, 1] : null);
    assert.equal(F.tri.length, k * parts * density * density, `${k} corners: the triangles`);
    assert.equal(F.P.length, 1 + (k * parts * density * (density + 1)) / 2);
    assert.equal(F.rim.reduce((a, b) => a + b, 0), k * parts * density, 'the points of the rim');
    if (k === 2) continue;
    const area = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    let all = 0;
    for (const t of F.tri) { const a = area(F.P[t[0]], F.P[t[1]], F.P[t[2]]); assert.ok(a > 0, `${k} corners: a triangle of area ${a}`); all += a; }
    const whole = V.reduce((s, v, i) => s + (v[0] * V[(i + 1) % k][1] - v[1] * V[(i + 1) % k][0]) / 2, 0);
    assert.ok(Math.abs(all - whole) < 1e-9 * whole, `${k} corners: it covers ${all} of ${whole}`);
    for (const v of V) assert.ok(F.P.some((p) => p[0] === v[0] && p[1] === v[1]), 'each corner is a point of it, to the last digit');
  }
  // a side's steps are the same from either end, so two leaves that share it have the same points there
  for (let i = 0; i <= 40; i++) assert.ok(Math.abs(along(i / 40) + along(1 - i / 40) - 1) < 1e-12);
  assert.ok(along(0) === 0 && Math.abs(along(1) - 1) < 1e-12);
});
