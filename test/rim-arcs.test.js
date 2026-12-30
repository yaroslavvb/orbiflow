// The rim of a round picture that a hand zooms or takes along is laid by arcs, and is what its sharp circles come to along the way (src/smear.js, layArcs). Until Tue 29 Dec 2026 it was outlined from place to place at every height of its smear, in some
// 5,500 calls of the canvas a picture in nearly every print (his note of that day, 16:44, "it's a little, uh, jittery right now", for what else a picture asks for: QUEUE.md, item 70).
import test from 'node:test';
import assert from 'node:assert/strict';
import { exposureWeights } from '../src/exposure.js';
import { openShutter } from '../src/lit-exposure.js';
import { rowsBy, cameBy } from '../src/pane-shutter.js';
import { laidFor, layArcs } from '../src/smear.js';
import { rimInk } from '../src/marks.js';
import { parseCssColor } from '../src/chain-gl-geom.js';
import { GLOBE_ID } from '../src/chart-ids.js';
import { litCanvas } from './support/lit-canvas.js';

const W = 1000, H = 760, TAU = 2 * Math.PI, WIDE = 1.3, PAGE = 0.08;
/** Where the circle of the radius R about the pane's middle was a step before: `by` times as large, and (dx, dy) aside. A zoom about a place (x, y) from the middle leaves that where it is. */
const ZOOMS = { 'a zoom about the middle': (k) => [k, 0, 0], 'a zoom about a place beside it': (k) => [k, 170 * (1 - k), -90 * (1 - k)], 'taken along': () => [1, 15, -11], 'taken along and zoomed': (k) => [k, 15, 8] };
/** The rim in such a step, as the pane strokes it (strokeWithChart), and with no arcs to lay (`arcs`: false): { canvas, calls, steps }. `middle`: where the circle's is, where that is not the pane's. */
function rimOf(R, [k, dx, dy], arcs = true, before = 18, middle = [W / 2, H / 2]) {
  const G = { chartId: GLOBE_ID, W, H, S: R, Rpx: R, cx: middle[0], cy: middle[1], originScale: R, ox: 0, oy: 0 }, shut = openShutter({ kind: 'S', G, was: { ...G, S: k * R, Rpx: k * R, cx: G.cx + dx, cy: G.cy + dy }, motion: { open: 1 / 60, step: 1 / 60, shutter: 2 }, pointAt: () => null, dpr: 2, before, held: true });
  const canvas = litCanvas(); let calls = 0;
  const ctx = new Proxy(canvas.ctx, { get: (o, name) => (typeof o[name] === 'function' ? (...a) => { calls++; return o[name](...a); } : o[name]), set: (o, name, v) => { o[name] = v; return true; } });
  ctx.lineCap = 'round';
  shut.stroke(ctx, cameBy(rowsBy((pen) => pen.arc(G.cx, G.cy, R, 0, TAU), 0.05, arcs), ([x, y]) => [G.cx + dx + k * (x - G.cx) - x, G.cy + dy + k * (y - G.cy) - y]), { width: WIDE, core: rimInk(true), ground: PAGE });
  return { canvas, calls, steps: shut.steps };
}
/** What an eye has of the rim at (x, y): by the average, as light, of the circles that it was. */
function average(R, [k, dx, dy], steps, N = 80, middle = [W / 2, H / 2]) {
  const [r, g, b, own] = parseCssColor(rimInk(true)), w = exposureWeights(N, Math.max(0, steps - 1));
  return (x, y) => {
    let share = 0;
    for (let j = 0; j < N; j++) { const s = ((j + 0.5) / N) * steps; if (Math.abs(Math.hypot(x - middle[0] - s * dx, y - middle[1] - s * dy) - R * (1 + s * (k - 1))) < WIDE / 2) share += w[j]; }
    const is = laidFor([r, g, b], own, PAGE, share);
    return is[1] + (1 - is[3]) * PAGE;
  };
}
/** Over a px about a place (a picture is laid at so many heights, and each has an edge). */
const overPx = (at) => (x, y) => { let sum = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sum += at(x + (i - 1) / 3, y + (j - 1) / 3); return sum / 9; };

test('the rim of a round picture that a hand zooms is two circles at every height of its smear, five calls of the canvas; beside the middle, or taken along, some more', () => {
  for (const R of [205, 480, 600]) for (const [name, by] of Object.entries(ZOOMS)) for (const k of [0.965, 1.03]) {
    const { calls, canvas } = rimOf(R, by(k)), before = rimOf(R, by(k), false).calls, zoom = /^a zoom/.test(name), line = `${name}, ${k > 1 ? 'out' : 'in'}, a radius of ${R}: ${calls} calls for ${canvas.ops.length} heights, and ${before} from place to place`;
    assert.ok(canvas.ops.length > 3 && canvas.ops.every((o) => !o.line), `it is a smear: ${line}`);
    if (name === 'a zoom about the middle') assert.equal(calls, 5 * canvas.ops.length, line);
    assert.ok(calls < (zoom ? 0.1 : 0.25) * before, line);
  }
});

test('by arcs it is the average of its sharp circles as it was from place to place: at every angle, in a zoom about the middle or beside it, and where a hand takes the picture along', () => {
  const far = [];
  for (const [R, k] of [[205, 0.95], [480, 1.05]]) for (const [name, by] of Object.entries(ZOOMS)) {
    const move = by(k), arcs = rimOf(R, move), places = rimOf(R, move, false), mean = overPx(average(R, move, arcs.steps)), show = ({ canvas }) => overPx((x, y) => canvas.at([x, y], [PAGE, PAGE, PAGE])[1]), [a, p] = [show(arcs), show(places)];
    let off = [0, 0], most = 0, seen = 0, n = 0;
    for (let i = 0; i < 60; i++) for (let j = 0; j < 6; j++) {
      const t = 0.03 + (TAU * i) / 60, s = ((j + 0.7 * ((i * 0.618) % 1)) / 5) * arcs.steps, r = R * (1 + s * (move[0] - 1)), x = W / 2 + s * move[1] + r * Math.cos(t), y = H / 2 + s * move[2] + r * Math.sin(t); if (!(x > 0 && x < W && y > 0 && y < H)) continue;
      const m = mean(x, y), is = [a(x, y), p(x, y)];
      off = off.map((v, q) => v + Math.abs(is[q] - m)); most = Math.max(most, Math.abs(is[0] - is[1])); seen += m - PAGE; n++;
    }
    const line = `${name}, ${k > 1 ? 'out' : 'in'}, a radius of ${R}: ${(255 * seen / n).toFixed(1)} of 255 lighter than the page, by arcs ${(255 * off[0] / n).toFixed(2)} off that and from place to place ${(255 * off[1] / n).toFixed(2)}, the two ${(255 * most).toFixed(1)} apart at the most`;
    if (!(seen / n > 4 / 255 && off[0] < 1.05 * off[1] + 0.05 * n / 255)) far.push(line);
    if (process.env.SAY) console.log(line);
  }
  assert.deepEqual(far, []);
});

test('of a rim that is larger than the window what is in sight is laid, in some 50 calls: as bright as the average of its circles, in the first picture of a zoom too, wherever the hand is', () => {
  // (the hand beside the picture's edge, so that the rim goes along itself out of sight and nowhere in it. With all of the circle laid, as it was for some hours of Wed 30 Dec 2026, that place told the heights of the smear: in the first picture of a zoom the rim in sight
  // had one or two of them, a quarter too bright here and broken off there, and every picture had some 300 calls)
  const far = [];
  for (const before of [0, 18]) for (const [R, middle, [x0, y0], k] of [[2613, [2626, 1702], [99, 364], 0.9718], [1120, [-326, -340], [724, 772], 0.968], [3472, [3250, 2104], [70, 143], 0.96], [3000, [-2260, -890], [606, 700], 1.022], [5200, [-4300, 3160], [930, 90], 0.985]]) {
    const move = [k, (x0 - middle[0]) * (1 - k), (y0 - middle[1]) * (1 - k)], arcs = rimOf(R, move, true, before, middle), places = rimOf(R, move, false, before, middle), mean = overPx(average(R, move, arcs.steps, 240, middle)), [a, p] = [arcs, places].map(({ canvas }) => overPx((x, y) => canvas.at([x, y], [PAGE, PAGE, PAGE])[1]));
    let n = 0, off = [0, 0], most = 0, seen = 0; const s = 0.5 * arcs.steps, r = R * (1 + s * (k - 1)), around = Math.round((TAU * r) / 9);
    for (let i = 0; i < around; i++) {
      const t = (TAU * i) / around, x = middle[0] + s * move[1] + r * Math.cos(t), y = middle[1] + s * move[2] + r * Math.sin(t); if (!(x > 4 && x < W - 4 && y > 4 && y < H - 4)) continue;
      const m = mean(x, y), is = [a(x, y), p(x, y)].map((v) => 255 * Math.abs(v - m)); off = off.map((v, q) => v + is[q]); most = Math.max(most, is[0]); seen += 255 * (m - PAGE); n++;
    }
    const line = `a radius of ${R}, ${k > 1 ? 'out' : 'in'}, ${before ? 'on the way' : 'the first picture'}: at ${n} places ${(seen / n).toFixed(1)} of 255 lighter than the page, by arcs ${(off[0] / n).toFixed(1)} off that, at the most ${most.toFixed(1)}, and from place to place ${(off[1] / n).toFixed(1)}; ${arcs.calls} calls for ${places.calls}`;
    if (!(n > 60 && seen / n > 10 && off[0] < 5 * n && most < 8 && arcs.calls < 60 && arcs.calls < 0.2 * places.calls)) far.push(line);
    if (process.env.SAY) console.log(line);
  }
  assert.deepEqual(far, []);
});

test('of a circle many times as large as the pane some hundred places are looked at, all that come into it, and none of one that goes round it', () => {
  // (the ball of the inverted plane is 128 times as large as Riemann's sphere, and a zoom goes further. With a place every 64 px all the way round, as it was for some hours of Wed 30 Dec 2026, that rim had 6,300 of them, and a zoom there 7,700 calls of the canvas a picture)
  const pane = { W, H, far: 150 }, of = (x, y, r) => rowsBy((pen) => pen.arc(x, y, r, 0, TAU), 0.05, pane);
  for (const r of [300, 1500, 8000, 64000, 5e5]) for (const [u, v] of [[10, 20], [500, 380], [990, 750]]) for (const t of [0.3, 2.1, 4.4]) {
    const x = u - r * Math.cos(t), y = v - r * Math.sin(t), [row, more] = of(x, y, r), words = `a radius of ${r} through ${u}, ${v}: ${row?.length} places`;
    assert.ok(row && !more && row.arc === r && row.length < 200, words);
    for (let i = -300; i <= 300; i++) {
      const a = t + (i * Math.min(Math.PI, (W + H) / r)) / 300, p = [x + r * Math.cos(a), y + r * Math.sin(a)]; if (!(p[0] > -100 && p[0] < W + 100 && p[1] > -100 && p[1] < H + 100)) continue;
      assert.ok(row.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 40), `${words}, and none near ${p.map((c) => c.toFixed(0))}`);
    }
  }
  for (const r of [8000, 64000]) assert.deepEqual(of(500, 380, r), []);
});

test('in a fast zoom the rim is there too, on a canvas whose colors have 255 steps: none of its heights shows less than one of them', () => {
  for (const [R, k] of [[205, 0.96], [360, 0.9], [360, 0.85], [360, 0.78]]) {
    const { canvas, steps } = rimOf(R, [k, 0, 0]), mean = average(R, [k, 0, 0], steps), line = [];
    for (const s of [0.45, 0.5, 0.55]) { const r = R * (1 + s * steps * (k - 1)), x = W / 2 + 0.6 * r, y = H / 2 + 0.8 * r; line.push([255 * canvas.at([x, y], [PAGE, PAGE, PAGE], true)[1], 255 * overPx(mean)(x, y)]); }
    const [is, was] = [0, 1].map((i) => line.reduce((n, v) => n + v[i], 0) / 3), words = `a radius of ${R}, ${(R * (1 - k) * steps).toFixed(0)} px a picture: ${(is - 255 * PAGE).toFixed(1)} of 255 lighter than the page, and the average of its circles ${(was - 255 * PAGE).toFixed(1)}`;
    assert.ok(was - 255 * PAGE > 2 && Math.abs(is - was) < 2.5 && is - 255 * PAGE > 0.5 * (was - 255 * PAGE), words);
  }
});

test('a line along a circle is laid by as few arcs as go near enough to its places, either way round; where it leaps it goes straight, and nowhere does an arc go round the other way', () => {
  const told = (p, i, j, round) => { const all = []; layArcs({ arc: (...a) => all.push(a), lineTo: (...a) => all.push(a) }, p, i, j, round); return all; }, swept = ([, , r, a, b, ccw]) => { const d = ccw ? a - b : b - a; return r * (d >= TAU - 1e-9 ? TAU : ((d % TAU) + TAU) % TAU); };
  for (const way of [1, -1]) for (const from of [0, 1]) for (const [n, span] of [[1, 0.4], [2, 0.4], [9, 2], [40, 6], [60, TAU]]) {
    const p = Array.from({ length: n + 1 }, (_, k) => { const a = 0.7 + (way * span * k) / n; return [50 + 100 * Math.cos(a), 60 + 100 * Math.sin(a), 0.02]; }).flat(), all = told(p, from ? n : 0, from ? 0 : n, way * 100);
    assert.equal(all.length, 1, `${n} steps of ${span.toFixed(1)} rad`);
    assert.ok(Math.abs(all[0][0] - 50) + Math.abs(all[0][1] - 60) + Math.abs(all[0][2] - 100) < 1e-6 && Math.abs(swept(all[0]) - 100 * span) < 1e-6, all[0].join(' '));
  }
  // (half a circle, a leap of 30 px along its end, and on)
  const p = []; for (let k = 0; k <= 60; k++) { const a = (TAU * k) / 60, off = k > 30 ? 30 : 0; if (k === 30) p.push(400 + 300 * Math.cos(a), 400 + 300 * Math.sin(a), 0.05, 400 + 300 * Math.cos(a), 370 + 300 * Math.sin(a), -0.05); else p.push(400 + 300 * Math.cos(a), 400 - off + 300 * Math.sin(a), 0.05); }
  for (const [i, j] of [[0, 61], [61, 0]]) { const all = told(p, i, j, 300); assert.equal(all.filter((c) => c.length === 2).length, 1, `one leap: ${JSON.stringify(all)}`); assert.equal(all.length, 3); assert.ok(all.filter((c) => c.length > 2).every((c) => Math.abs(swept(c) - 300 * Math.PI) < 1)); }
});
