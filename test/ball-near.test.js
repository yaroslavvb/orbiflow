// src/ball-near.js: Riemann's sphere told from a place of its own picture. The record in doubles and the shaders' text with a card's 24 bits, against whole numbers with 190 places (test/_ball-truth.js),
// from the smallest picture to ten thousand million times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shader } from './_glsl-card.js';
import { big, num, placeBig, stepsBig, spotBig, standing, angleFor } from './_ball-truth.js';
import { ballOf, nearOf, placeAt, screenAt, angleAt, onTheBall, edgeAt, packNear, setBall, turnFrom, turnPx, turnWay, poseAt, BALL_GLSL, BALL_STEPS_GLSL, BALL_PIXEL_GLSL, BALL_MOVED_GLSL, BALL_BACK_GLSL } from '../src/ball-near.js';
import { AREA } from '../src/flat.js';
import { euclidChartGeom } from '../src/euclid-chart.js';

const ZOOMS = [0.35, 1, 3, 8, 100, 1e3, 1e4, 1e6, 1e8, 1e10], DPR = 2;
/** Pictures of it: a cell as high as the picture down to one of 8 px, on either side of infinity and beside it, infinity in the ball's middle and by its edge, his laptop's size and a phone's. */
function* pictures(Z) {
  for (const [W, H] of [[1705, 1082], [412, 780]]) for (const px of [8, 90, 0.9 * Math.min(W, H)]) for (const [side, tilt] of [[1, 0.32], [-1, 0.32], [0, 1.2], [1, 1.5]]) {
    const d = angleFor(AREA, 2.1, Z, px, 0.47 * Math.min(W, H)) ?? 1.2; yield standing({ W, H, Z, d, side, tilt, about: 0.6 + px, spin: 0.4 + side });
  }
}
const pixels = (v, n = 4, m = 3) => Array.from({ length: n * m }, (_, k) => [Math.round((((k % n) + 0.7) / n) * v.W * DPR) / DPR + 0.25, Math.round((((k / n | 0) + 0.6) / m) * v.H * DPR) / DPR + 0.25]);
/** px of the ball to the plane's unit under a pixel, and how far the places w and t lie apart there, CSS px. */
const perPx = (v, x, y) => { const J = stepsBig(v, x, y); return J && Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])); };
const worst = (Z, of) => { let most = 0, n = 0; for (const v of pictures(Z)) for (const [x, y] of pixels(v)) { const e = of(v, x, y); if (e !== null) { most = Math.max(most, Number.isFinite(e) ? e : Infinity); n++; } } assert.ok(n > 20, `${n} places at ${Z}`); return most; };

test('a pixel\'s place on the plane, and back, by the record: a millionth of a px at a million times, and a few thousandths at ten thousand million', () => {
  for (const Z of ZOOMS) {
    const off = worst(Z, (v, x, y) => {
      const t = placeBig(v, x, y), N = ballOf(v), at = placeAt(N, x, y); if (!t || t.up < 0.05) return null;
      const there = Math.hypot(num(big(at.w[0]) + big(N.w0[0]) - t.w[0]), num(big(at.w[1]) + big(N.w0[1]) - t.w[1])) / perPx(v, x, y), back = screenAt(N, at.w);
      assert.ok(Math.abs(back.up - at.up) < 1e-9 && Math.abs(back.px / at.px - 1) < 1e-9);
      return Math.max(there, Math.hypot(back.x - x, back.y - y));
    });
    assert.ok(off < Math.max(1e-9, 5e-13 * Z), `${off} px at ${Z}`);
  }
});

test('how large a cell is there, and which way a direction goes', () => {
  for (const Z of ZOOMS) {
    const off = worst(Z, (v, x, y) => {
      const t = placeBig(v, x, y), J = t && stepsBig(v, x, y), at = J && placeAt(ballOf(v), x, y); if (!J || t.up < 0.05) return null;
      const u = J[0] * J[3] - J[1] * J[2], way = Math.atan2(-(-J[2] * 0.6 + J[0] * 0.8) / u, (J[3] * 0.6 - J[1] * 0.8) / u), a = angleAt(ballOf(v), at.w, [0.6, 0.8]) - way;
      return Math.max(Math.abs(at.px * Math.sqrt(Math.abs(u) * t.up) - 1), Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    });
    assert.ok(off < 1e-6, `${off} at ${Z}`);
  }
});

test('any place of the picture may be the anchor, and the record follows a picture that was put elsewhere', () => {
  const v = standing({ Z: 1e5, d: angleFor(AREA, 2.1, 1e5, 300) }), one = nearOf(v), at = placeAt(one, 900.25, 300.75);
  for (const p of [[0, 0], [1705, 0], [420.5, 1081.25]]) {
    const N = nearOf(v, p), b = placeAt(N, 900.25, 300.75), gap = Math.hypot(b.w[0] + N.w0[0] - at.w[0] - one.w0[0], b.w[1] + N.w0[1] - at.w[1] - one.w0[1]) * at.px;
    assert.ok(gap < 1e-7, `${gap} px from ${p}`);
  }
  const first = ballOf(v); assert.equal(ballOf(v), first); v.cx += 40; assert.notEqual(ballOf(v), first); assert.ok(Math.abs(ballOf(v).p[0] - first.p[0] + 40 / v.Rpx) < 1e-15);
});

test('with infinity itself in the middle, or under the anchor, every number is one', () => {
  for (const Z of [1, 8, 1e3, 1e10]) for (const d of [0, 1e-14, 1e-9 / Z]) {
    const v = standing({ Z, d, tilt: 0.4 }), told = packNear(nearOf(v, [v.W / 2, v.H / 2]));
    for (const x of [...told.uBall0, ...told.uBall1, ...told.uBall2, told.uBallPx]) assert.ok(Number.isFinite(x) && Math.abs(x) < 1e30, `${JSON.stringify(told)} at ${Z}`);
    const far = ballOf(v).at; assert.ok(Math.hypot(far[0] - v.W / 2, far[1] - v.H / 2) > 200, 'a corner is the anchor there');
  }
});

test('beside the ball there is no place, and the nearest of its edge is a quarter of a px inside; the edge is a line of points on it', () => {
  for (const Z of [0.5, 1, 8, 1e3, 1e6, 1e10]) {
    const v = standing({ Z, d: 1.2, tilt: 0.3 }); v.cx = v.W / 2 - 0.6 * v.Rpx - 300; v.cy = v.H / 2 + 0.8 * v.Rpx + 200;       // (its edge runs through the picture, up and to the right of its middle)
    const N = ballOf(v), out = [1600, 40], on = onTheBall(N, ...out), from = (p) => Math.hypot(p[0] - v.cx, p[1] - v.cy) - v.Rpx;
    if (from(out) > 0) { assert.equal(placeAt(N, ...out), null); assert.ok(Math.abs(from(on) + 0.25) < 0.004 && placeAt(N, ...on), `${from(on)} at ${Z}`); }
    const line = Z >= 8 && edgeAt(N, v.W, v.H); if (line) { assert.ok(line.length > 2); for (const p of line) assert.ok(Math.abs(from(p)) < 0.05 + 1e-15 * v.Rpx, `${from(p)} at ${Z}`); }
  }
});

test('the turn between two views has its digits however small it is, and its matrix is the same turn', () => {
  for (const Z of [1, 1e4, 1e8, 1e10]) {
    const v = standing({ Z, d: 0.4 }), go = [12, -20, 0.4].map((c) => c / v.Rpx), angle = Math.hypot(...go), k = go.map((c) => c / angle), s = Math.sin(angle), h = 2 * Math.sin(angle / 2) ** 2, M = v.riemannView;
    const row = (x) => { const c = [k[1] * x[2] - k[2] * x[1], k[2] * x[0] - k[0] * x[2], k[0] * x[1] - k[1] * x[0]], cc = [k[1] * c[2] - k[2] * c[1], k[2] * c[0] - k[0] * c[2], k[0] * c[1] - k[1] * c[0]]; return x.map((a, i) => a + s * c[i] + h * cc[i]); };
    const cols = [0, 1, 2].map((j) => row([M[j], M[3 + j], M[6 + j]])), B = [0, 1, 2].flatMap((i) => cols.map((c) => c[i])), turn = turnPx(turnFrom(M, B), 1, v.Rpx);
    [12, -20, 0.4].forEach((c, i) => assert.ok(Math.abs(turn[i] - c) < 1e-9 + 6e-16 * v.Rpx, `${turn[i]} at ${Z}`));
    const p = [0.3, -0.2, Math.sqrt(1 - 0.13)], way = turnWay(go, 1, v.Rpx), want = row(p).map((x, i) => (x - p[i]) * v.Rpx);
    if (Z < 1e5) want.forEach((w, r) => assert.ok(Math.abs(way[r] * p[0] + way[3 + r] * p[1] + way[6 + r] * p[2] - w) < 1e-7, `row ${r} at ${Z}`));
  }
  assert.deepEqual(turnFrom([1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0, 0, 0, 1]), [0, 0, 0]);
});

// ---- the shaders' own text, with a card's 24 bits
const HEAD = '#version 300 es\nprecision highp float;\nin vec2 aAt; uniform vec2 uInvPxScale; out vec4 o; out vec4 q;\n';
const lay = shader(`${HEAD}${BALL_GLSL}${BALL_STEPS_GLSL}${BALL_PIXEL_GLSL}void main() { float room, up, px; vec3 e = ballAt(ballD(aAt), room, up); vec2 dx, dy; q = vec4(ballPlane(e, px), px, room); ballSteps(e, up, dx, dy); o = vec4(dx, dy); q.w = ballPixel(up, px); }`);
const moved = shader(`${HEAD}uniform float uT;\n${BALL_GLSL}${BALL_MOVED_GLSL}${BALL_BACK_GLSL}void main() { float room, up, px; vec3 e = ballAt(ballD(aAt), room, up), u = ballUnit(e, up); o = vec4(ballMoved(e, u, uT), 0.0); q = vec4(ballFrom(ballPlane(e, px)) - e, ballRim(room)); }`);

test('the text by which a shader knows of the ball: a pixel\'s place is right to 0.003 device px up to a hundred million times, and its steps to a hundred-thousandth', () => {
  for (const Z of ZOOMS) {
    let step = 0;
    const off = worst(Z, (v, x, y) => {
      const t = placeBig(v, x, y), J = t && stepsBig(v, x, y); if (!J || t.up < 0.05) return null;
      const N = ballOf(v), r = lay.run({ ...packNear(N), uInvPxScale: [1 / DPR, 1 / DPR], aAt: [x, y] }), u = J[0] * J[3] - J[1] * J[2];
      if (1 / Math.sqrt(Math.abs(u)) > 1) step = Math.max(step, Math.hypot(r.o[0] - J[0], r.o[1] - J[2], r.o[2] - J[1], r.o[3] - J[3]) / Math.hypot(...J), Math.abs((r.q[3] * DPR) / Math.sqrt(Math.abs(u)) - 1));
      return (DPR * Math.hypot(num(big(r.q[0]) + big(N.w0[0]) - t.w[0]), num(big(r.q[1]) + big(N.w0[1]) - t.w[1]))) / Math.sqrt(Math.abs(u));
    });
    assert.ok(off < (Z > 1e8 ? 0.01 : 0.003), `${off} device px at ${Z}`); assert.ok(step < 2e-5, `the steps ${step} of themselves at ${Z}`);
  }
});

test('the pixel at infinity itself, the middle one of the inverted plane in a pane of an odd number of px, is told a place far out and a long step, as those beside it are, and not the anchor\'s own', () => {
  for (const [W, H] of [[1101, 761], [771, 443]]) for (const chart of ['inverted', 'riemann']) for (const zoom of [0.5, 1, 40]) {
    const G = euclidChartGeom(chart, W, H, { zoom, riemannView: [1, 0, 0, 0, -1, 0, 0, 0, -1] }), at = (x) => lay.run({ ...packNear(ballOf(G)), uInvPxScale: [1, 1], aAt: [x, H / 2] }), mid = at(W / 2), by = at(W / 2 + 1);
    assert.ok([...mid.q, ...mid.o].every(Number.isFinite), `${chart} at ${zoom}: ${mid.q}, ${mid.o}`);
    assert.ok(Math.hypot(mid.q[0], mid.q[1]) > 100 * Math.hypot(by.q[0], by.q[1]) && mid.q[2] < by.q[2] && Math.hypot(...mid.o) > 100 * Math.hypot(...by.o), `${chart} at ${zoom}: ${mid.q}, ${mid.o}, and beside it ${by.q}, ${by.o}`);
  }
});

test('beside the ball\'s edge too a pixel is told as much of the plane as it takes in, however large the ball is and however low all of the picture stands on it', () => {
  // (until Sun 27 Dec 2026 no place was told as lower than 0.003 of the radius: at a hundred thousand times a pixel there was told a fifth of what it takes in and at ten million a fiftieth, and the prints stood by the edge as a moire of dots)
  for (const Z of [1, 8, 1e3, 1e5, 1e7, 1e10]) for (const room of [30, 300]) for (const way of [0.4, 3.9]) {
    // (the picture's middle is `room` px inside of the edge. The way of the plane for a px outward: worked out without the text, by the depth that such a px has and the way that the plane goes on the ball)
    const v = standing({ W: 1705, H: 1082, Z, d: Math.min(1, 900 / (508 * Z)), tilt: 1.2 }), on = v.Rpx - room; v.cx = v.W / 2 - on * Math.cos(way); v.cy = v.H / 2 + on * Math.sin(way);
    let low = Infinity, most = 0, n = 0;
    for (const [x, y] of pixels(v)) {
      const t = placeBig(v, x, y), l = Math.hypot(x - v.cx, y - v.cy); if (!t || v.Rpx - l < 2) continue;
      const J = stepsBig(v, x, y), r = lay.run({ ...packNear(ballOf(v)), uInvPxScale: [1 / DPR, 1 / DPR], aAt: [x, y] }), o = [(x - v.cx) / l, (v.cy - y) / l], out = (a, b, c, d) => Math.hypot(a * o[0] + b * o[1], c * o[0] + d * o[1]), by = out(r.o[0], r.o[2], r.o[1], r.o[3]) / out(...J);
      low = Math.min(low, by); most = Math.max(most, by); n++;
      // (and for one that has a single length for a pixel, the Jets' and the Ripples': as wide as the area up to a pixel 256 times as long as wide, which none is up to 60 times, and from twice that on as wide as it is long)
      const one = r.q[3] * DPR, area = Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])), long = out(...J), deep = 1 / t.up;
      if (deep < 250) assert.ok(Math.abs(one / area - 1) < 0.01, `at ${Z}, a pixel ${deep} times as long as wide is told as ${one / area} of its area`); else { assert.ok(Z > 60 && one > 0.99 * area && one < 1.01 * long); if (deep > 520) assert.ok(one > 0.99 * long, `at ${Z}: ${one / long} of its length`); }
    }
    assert.ok(n > 3 && low > 0.99 && most < 1.01, `at ${Z}, ${room} px inside of the edge: told ${low} to ${most} of what a pixel takes in, over ${n}`);
  }
});

test('and of its turns: where a spot stood within a step, back from the plane, and how far the edge is', () => {
  for (const Z of ZOOMS) {
    let back = 0, rim = 0;
    const off = worst(Z, (v, x, y) => {
      const t = placeBig(v, x, y); if (!t || t.up < 0.05) return null;
      const turn = [90, 50, 20].map((c) => c / v.Rpx), N = ballOf(v), r = moved.run({ ...packNear(N), aAt: [x, y], uBallTurn: turnPx(turn, 1, v.Rpx), uT: 0.7 }), s = spotBig(v, x, y, turn, 0.7), far = Math.hypot(x - v.cx, y - v.cy);
      back = Math.max(back, DPR * Math.hypot(r.q[0], r.q[1])); if (Z <= 1e6) rim = Math.max(rim, Math.abs(r.q[3] - (far - v.Rpx)) / Math.max(1, v.Rpx - far));
      return DPR * Math.hypot(N.at[0] + r.o[0] - s.x, N.at[1] - r.o[1] - s.y);
    });
    assert.ok(off < 0.003, `a turn by 100 px is ${off} device px off at ${Z}`); assert.ok(back < 0.005, `there and back ${back} at ${Z}`);
    assert.ok(rim < 2e-4, `the edge ${rim} at ${Z}`);
  }
});

test('a pose is told at the anchor, less whole steps of the cell; and a program without the text is told nothing', () => {
  const v = standing({ Z: 1e6, d: angleFor(AREA, 2.1, 1e6, 400) }), N = ballOf(v), V = [0.8, -0.6, 0.31, 0.6, 0.8, -0.2], cell = { e1: [1.2, 0], e2: [0.4, 1.7], inv: [1 / 1.2, -0.4 / (1.2 * 1.7), 0, 1 / 1.7] };
  const at = [V[0] * N.w0[0] + V[1] * N.w0[1] + V[2], V[3] * N.w0[0] + V[4] * N.w0[1] + V[5]], P = poseAt(V, N.w0, cell), d = [at[0] - P[2], at[1] - P[5]], ij = [cell.inv[0] * d[0] + cell.inv[1] * d[1], cell.inv[2] * d[0] + cell.inv[3] * d[1]];
  assert.ok(Math.hypot(...at) > 100 && Math.hypot(P[2], P[5]) < 1.6); ij.forEach((n) => assert.ok(Math.abs(n - Math.round(n)) < 1e-9));
  assert.deepEqual(poseAt(V, N.w0, null), [V[0], V[1], at[0], V[3], V[4], at[1], 0, 0]); assert.deepEqual([P[6], P[7]], [at[0] - P[2], at[1] - P[5]].map((c, i) => (Math.abs(c - P[6 + i]) < 1e-9 ? P[6 + i] : NaN)), 'and it says what was taken off');
  const told = [], gl = { uniform4f: (u) => told.push(u), uniform1f: (u) => told.push(u) }; setBall(gl, { uBall0: null }, N); assert.equal(told.length, 0); setBall(gl, { uBall0: 0, uBall1: 1, uBall2: 2, uBallPx: 3 }, N); assert.deepEqual(told, [0, 1, 2, 3]);
});

test('the text is written once: whoever needs it takes it from src/ball-near.js', () => {
  const src = new URL('../src/', import.meta.url), has = fs.readdirSync(src).filter((f) => f.endsWith('.js') && /uniform vec4 uBall0/.test(fs.readFileSync(new URL(f, src), 'utf8')));
  assert.deepEqual(has, ['ball-near.js']);
});
