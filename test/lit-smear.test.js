// What is lit over a moving picture is the average of its sharp pictures along the way it came: the lines, the arrowheads, the dots and the
// marks of a generator (src/lit-exposure.js, src/smear.js). The canvas here draws nothing and can be asked what it would show (support/lit-canvas.js).
// The first form of it, of 24 Dec 2026, was held against that average in a painter of its own and in no test: a reader put five faults back, and none was noticed.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel } from '../src/model.js';
import { apply3, invIso } from '../src/tc-group.js';
import { exposureWeights } from '../src/exposure.js';
import { openShutter } from '../src/lit-exposure.js';
import { smearOf } from '../src/smear.js';
import { sphereMarkPieces, rotatedAxes } from '../src/sphere-marks.js';
import { arrowHeadHalves, markMost } from '../src/marks.js';
import { OWN } from '../src/tc-over.js';
import { euclidChartGeom, unprojectEuclid } from '../src/euclid-chart.js';
import { litCanvas, LitPath, lightness, average } from './support/lit-canvas.js';
import { lit, planOf, W, H, BLUE, BLACK, WHITE } from './support/lit-view.js';
import { baseFluidDomain } from '../src/fluid-domain.js';

globalThis.Path2D ??= LitPath;

/** Numbers that look like chance and are the same at every run, 0 to 1. */
function chances(seed = 7) { return () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; }
/**
 * The view in the midst of its motion, beside the average of sharp pictures along the last of its way, at places on and about what was laid (`within` px from the
 * middle of the window). By how much lighter or darker than the ground each of the two is there, in each channel, L*: `strength`, how much of the average is there; `alike`, 1 where they are the same but
 * for that; `off`, how far apart they are on the average.
 */
function beside(sig, chart, type, look, { within = 1e9, N = 16, count = 480 } = {}) {
  const ground = look.ground || BLUE, A = lit(sig, chart, type, look), B = lit(sig, chart, type, look), chance = chances(), at = [];
  for (let i = 0; i < 9; i++) A.sharp();
  for (let i = 0; i < 4; i++) A.moved();
  const { steps } = A.over.state(), w = exposureWeights(N, Math.max(0, steps - 1));
  B.go(4); for (let i = 0; i < 9; i++) B.sharp();
  // (a third of the places on what was laid, two on the sharp pictures along the way; by how long an outline is, and not by how many corners the painter gives it)
  const place = (rows) => {
    const r = rows[Math.floor(chance() * rows.length)], long = r.slice(1).map((p, k) => Math.hypot(p[0] - r[k][0], p[1] - r[k][1]));
    let s = chance() * long.reduce((n, l) => n + l, 0), k = 0;
    while (k < long.length - 1 && s > long[k]) s -= long[k++];
    const u = s / (long[k] || 1), p = [0, 1].map((c) => r[k][c] + u * (r[k + 1][c] - r[k][c]) + 14 * (chance() - 0.5));
    if (p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H && Math.hypot(p[0] - W / 2, p[1] - H / 2) < within) at.push(p);
  };
  const laid = A.canvas.ops.flatMap((o) => o.rows);
  for (let i = 0; i < 20000 && at.length < count / 3; i++) place(laid);
  for (let j = 0, u = 0; j < 4; j++) { const to = (j / 3) * steps; B.go(u - to); u = to; B.sharp(); const there = B.canvas.ops.flatMap((o) => o.rows); for (let i = 0; i < 20000 && at.length < count * (1 / 3 + (j + 1) / 6); i++) place(there); if (j === 3) { B.go(u); B.sharp(); } }
  const got = at.map((p) => A.canvas.at(p, ground.rgb)), all = at.map(() => []);
  for (let j = 0, u = 0; j < N; j++) { const s = ((j + 0.5) / N) * steps; B.go(u - s); u = s; B.sharp(); at.forEach((p, i) => all[i].push([B.canvas.at(p, ground.rgb), w[j]])); }
  // (each channel for itself: over blue the yellow and its dark edge are as much lighter as darker, and in one number they would be nothing together)
  const shows = (c) => c.map((x, i) => lightness([x, x, x]) - lightness([ground.rgb[i], ground.rgb[i], ground.rgb[i]])), large = (d) => Math.hypot(...d) / Math.sqrt(3);
  const both = at.map((_, i) => [shows(average(all[i])), shows(got[i])]).filter(([a, b]) => large(a) > 1 || large(b) > 1), sum = (f) => both.reduce((n, d) => n + f(d), 0), dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0), ab = sum(([a, b]) => dot(a, b));
  return { places: both.length, off: Math.sqrt(sum(([a, b]) => large(a.map((x, i) => x - b[i])) ** 2) / both.length), strength: ab / sum(([a]) => dot(a, a)), alike: ab / Math.sqrt(sum(([a]) => dot(a, a)) * sum(([, b]) => dot(b, b))), most: Math.max(...got.map(lightness)) };
}

// Each kind of thing that is lit, over the grounds of the prints: marks, mirrors, a glide's dashes, the arrowheads of slides, the curve about a point at infinity.
const VIEWS = [
  ['3333', 'disc', 'turn', { move: { turn: 2.667 } }], ['3333', 'disc', 'turn', { move: { turn: 2.667 }, ground: BLACK, tc: 'c3.2.2.2' }], ['442', 'plane', 'turn', { move: { slide: 0.24 }, ground: WHITE }], ['442', 'plane', 'turn', { move: { slide: 0.24 }, ground: BLACK }],
  ['442', 'plane', 'turn', { move: { slide: 0.05 } }], ['532', 'globe', 'turn', { move: { slide: 0.05 } }], ['237', 'band', 'turn', { move: { turn: 2.667 } }],
  // (and with tails, in colors: at each corner, at every second one, and the two hooked ones of a lens. Each tail by itself, and those of the hundreds, further down)
  ['3333', 'disc', 'turn', { move: { turn: 2.667 }, tc: 'c3.1.1.1' }], ['442', 'plane', 'turn', { move: { slide: 0.24 }, ground: WHITE, tc: 'c4.3.3' }], ['632', 'plane', 'turn', { move: { slide: 0.12 }, ground: BLACK, tc: 'c2.1.0', order: 6 }], ['2222', 'plane', 'turn', { move: { slide: 0.12 }, tc: 'c2.1.1.0' }],
  ['432', 'globe', 'turn', { move: { slide: 0.05 }, tc: 'c2.1.0', order: 4 }], ['22222', 'band', 'turn', { move: { turn: 2.667 }, ground: BLACK, tc: 'c2.1.1.1.1' }],
  ['*642', 'disc', 'mirror', { move: { turn: 2 } }], ['*642', 'disc', 'mirror', { move: { turn: 2 }, ground: WHITE }], ['*642', 'disc', 'mirror', { move: { turn: 0.25 } }], ['*632', 'plane', 'mirror', { move: { turn: 2 } }], ['*632', 'plane', 'mirror', { move: { turn: 2 }, ground: WHITE }],
  ['*332', 'globe', 'mirror', { move: { slide: 0.04 } }], ['*332', 'globe', 'mirror', { move: { slide: 0.008 } }], ['22x', 'plane', 'glide', { move: { turn: 2 } }], ['22x', 'plane', 'glide', { move: { slide: 0.15 }, ground: BLACK }],
  ['o', 'plane', 'slide', { move: { slide: 0.1 } }], ['o*∞∞', 'disc', 'slide', { move: { turn: 2.667 } }, 300], ['*237', 'disc', 'mirror', { move: { turn: 2.667 } }], ['*642', 'band', 'mirror', { move: { turn: 2 } }], ['222x', 'disc', 'glide', { move: { turn: 2 } }, 300], ['∞∞∞', 'disc', 'limit', { move: { turn: 1.33 } }], ['*23∞', 'disc', 'limit', { move: { turn: 2.667 }, ground: BLACK }],
];
const named = ([sig, chart, type, { move, ground, tc }]) => `${sig} ${chart}, a ${type}${tc ? ` under ${tc}` : ''}, ${JSON.stringify(move)} over ${ground === WHITE ? 'white' : ground === BLACK ? 'black' : 'blue'}`;
for (const v of VIEWS) test(`what is lit over a moving picture is the average of its sharp pictures: ${named(v)}`, () => {
  const r = beside(v[0], v[1], v[2], v[3], { within: v[4] }), said = Object.entries(r).map(([k, x]) => `${k} ${x.toFixed(2)}`).join(', ');
  assert.ok(r.places > 100, said);
  assert.ok(r.strength > 0.68 && r.strength < 1.2, `as strong: ${said}`);
  // (one that goes two px a picture is exposed over a part of its way: lit-exposure.js, partExposed)
  assert.ok(r.alike > (v[3].move.turn === 0.25 ? 0.75 : 0.84), `and at the same places: ${said}`);
});

/** The marks of the view as it stands, by the sharp drawing: the middles of the cores (their tails have four corners, and are thin), and how far their corners are from it, [x, y, px]. */
const middles = (ops) => ops.filter((o) => !o.line && o.rgb[0] > 0.9).map((o) => o.rows[0]).filter((r) => { const [a, b, c] = r.map((q, i) => { const p = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }); return r.length !== 4 || Math.abs(a - b) < 0.2 * a; })
  .map((r) => { const [x, y] = [0, 1].map((k) => r.reduce((n, p) => n + p[k], 0) / r.length); return [x, y, Math.hypot(r[0][0] - x, r[0][1] - y)]; });

// The integrator of the night's work saw eight lenses side by side for every copy of a turn of 237 in the band: 900 copies had shared 1500 small pictures. Whatever there
// is to draw, a thing in motion is one smear.
test('a mark in motion is one smear, from where it stands back along its way: nothing before it, no comb in it, in the charts with the most copies at Play ×8', () => {
  let marks = 0;
  for (const [sig, chart, zoom] of [['3333', 'disc'], ['3333', 'klein'], ['237', 'band'], ['237', 'uhp'], ['3333', 'log'], ['237', 'log'], ['442', 'plane'], ['2222', 'plane', 0.4], ['532', 'globe']]) {
    const kind = makeModel(sig).kind, look = { move: kind === 'S' ? { slide: 0.05 } : { turn: 2.667 }, ground: BLACK, zoom }, A = lit(sig, chart, 'turn', look), B = lit(sig, chart, 'turn', look);
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 4; i++) A.moved();
    const { steps } = A.over.state(), shows = (p) => lightness(A.canvas.at(p, BLACK.rgb)) - lightness(BLACK.rgb), view = (l) => (kind === 'H' ? l.m.geo.M[0] : l.m.st.view);
    B.go(4); for (let i = 0; i < 9; i++) B.sharp();
    const marksOf = middles(B.canvas.ops);
    let seen = 0;
    for (const at of marksOf) {
      // (a copy that is neither faint nor a speck and goes far, well inside the window, with no other near its way: by its point of the surface, taken back)
      const p = B.pane.toPoint(at[0], at[1]);
      if (!p || at[2] < 4 || lightness(B.canvas.at(at, BLACK.rgb)) < 40 || at[0] < 80 || at[0] > W - 80 || at[1] < 80 || at[1] > H - 80) continue;
      const now = view(B), way = [];
      const C = lit(sig, chart, 'turn', look); C.go(4);
      const own = apply3(invIso(kind, now), p.p);
      for (let k = 0; k <= 24; k++) { way.push(C.pane.toScreen(apply3(view(C), own))); C.go(-steps / 24); }
      const long = way.reduce((n, q, i) => n + (i ? Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1]) : 0), 0);
      if (!(long > 24) || marksOf.some((o) => o !== at && way.some((q) => Math.hypot(q[0] - o[0], q[1] - o[1]) < 40))) continue;
      const l = Math.hypot(way[1][0] - at[0], way[1][1] - at[1]), light = way.map(shows), top = light.indexOf(Math.max(...light));
      assert.ok(shows([0, 1].map((k) => at[k] - (22 * (way[1][k] - at[k])) / l)) < 0.5, `${sig} ${chart}: nothing 22 px before it`);
      assert.ok(light[top] > 6 && top > 4 && top < 20, `${sig} ${chart}: the most of it in the middle of its way, ${light.map((x) => x.toFixed(0)).join(' ')}`);
      light.forEach((x, k) => { const next = light[k + 1]; if (next !== undefined) assert.ok(k < top ? next > x - 5 : next < x + 5, `${sig} ${chart}: it rises to that and falls, ${light.map((y) => y.toFixed(0)).join(' ')}`); });
      seen++;
      if (seen > 5) break;
    }
    marks += seen;
  }
  assert.ok(marks >= 12, `${marks} marks looked at`);
});

test('a slide and a glide with their arrowheads ask little of the canvas in motion, and where they crowd towards the rim they are no lighter than the yellow itself', () => {
  for (const [sig, chart, type] of [['o*∞∞', 'disc', 'slide'], ['o*∞∞', 'band', 'slide'], ['o*∞∞', 'log', 'slide'], ['222x', 'disc', 'glide'], ['222x', 'band', 'glide'], ['222x', 'log', 'glide'], ['*642', 'disc', 'mirror'], ['*642', 'band', 'mirror']]) for (const move of [{ turn: 2.667 }, { turn: 0.33 }]) {
    const A = lit(sig, chart, type, { move, ground: BLACK });
    for (let i = 0; i < 9; i++) A.sharp();
    const cornersOf = (ops) => ops.reduce((n, o) => n + o.corners, 0), rest = cornersOf(A.canvas.ops);
    A.moved(); A.moved();
    const ops = A.moved(), corners = cornersOf(ops), chance = chances(), yellow = lightness([1, 0.84, 0.25]);
    assert.ok(A.over.state().steps > 0 && ops.length < 420 && corners < Math.max(50000, 1.3 * rest), `${sig} ${chart} ${move.turn}: ${ops.length} drawings with ${corners} corners, ${rest} at rest`);
    // (the first form added them up on the canvas: 20,000 px of the ring were white)
    let most = 0;
    for (let i = 0; i < 400; i++) { const a = 2 * Math.PI * chance(), r = 0.44 * H + 0.05 * H * chance(); most = Math.max(most, lightness(A.canvas.at([W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)], BLACK.rgb))); }
    assert.ok(most < yellow + 1, `${sig} ${chart}: ${most.toFixed(0)} beside the yellow's ${yellow.toFixed(0)}`);
  }
});

test('a hand that holds still for a moment keeps the blurred picture; then all is sharp, once, and as in a picture that never moved', () => {
  for (const [sig, chart, type, move] of [['3333', 'disc', 'turn', { turn: 2.667 }], ['*642', 'disc', 'mirror', { turn: 2 }], ['*632', 'plane', 'mirror', { slide: 0.1 }], ['222x', 'disc', 'glide', { turn: 1 }], ['o*∞∞', 'disc', 'slide', { turn: 1 }], ['*332', 'globe', 'mirror', { slide: 0.02 }]]) {
    const A = lit(sig, chart, type, { move }), B = lit(sig, chart, type, { move }), told = (ops) => ops.map((o) => [o.line, o.rgb.map((x) => x.toFixed(3)).join(), o.a.toFixed(4), o.corners].join(' '));
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 4; i++) A.moved();
    const blurred = A.canvas.ops;
    A.over.frame(1200, null, false);
    assert.equal(A.canvas.ops, blurred, `${sig}: a hand that holds still`);
    A.sharp();
    B.go(4); for (let i = 0; i < 9; i++) B.sharp();
    assert.notEqual(A.canvas.ops, blurred, `${sig}: sharp again`);
    assert.deepEqual(told(A.canvas.ops), told(B.canvas.ops), `${sig}: as in a picture that never moved`);
    const once = A.canvas.ops; A.sharp(); assert.equal(A.canvas.ops, once, `${sig}: once`);
  }
});

test('a motion that dies away leaves nothing of itself: where the shutter is open and nothing goes as far as a hair, all is drawn as at rest, the round ends too', () => {
  for (const [sig, type] of [['*632', 'mirror'], ['22x', 'glide'], ['442', 'turn']]) {
    const A = lit(sig, 'plane', type, { move: { slide: 0.002 } }), B = lit(sig, 'plane', type, { move: { slide: 0.002 } }), told = (ops) => ops.map((o) => `${o.line} ${o.dash} ${o.a.toFixed(4)} ${o.rows.length}`);
    for (let i = 0; i < 9; i++) A.sharp();
    A.moved();
    B.go(1); for (let i = 0; i < 9; i++) B.sharp();
    assert.ok(A.over.state().steps > 0, 'the shutter is open');
    assert.deepEqual(told(A.canvas.ops), told(B.canvas.ops), sig);
    assert.equal(A.over.drew().exposed, false, 'and no sharp picture has to follow');
  }
});

// (a thing is looked at row by row beside its way. Two corners in almost the same row had been taken for one, at which there is next to nothing of the thing: a triangle with an edge
//  along its way, to within two degrees, was gone while it moved. A still of 532 on Peirce's square under Play showed the tails of the lit mark without the mark)
test('a small thing is as large in its smear as it stands, whichever way it goes, slowly and fast', () => {
  const area = (p) => Math.abs(p.reduce((a, [x, y], i) => { const q = p[(i + 1) % p.length]; return a + x * q[1] - y * q[0]; }, 0)) / 2;
  const tail = (a) => { const x = 9 * Math.cos(a), y = 9 * Math.sin(a), u = [Math.cos(a + 2), Math.sin(a + 2)], v = [-0.8 * u[1], 0.8 * u[0]]; return [[x + v[0], y + v[1]], [x + 7 * u[0] + v[0], y + 7 * u[1] + v[1]], [x + 7 * u[0] - v[0], y + 7 * u[1] - v[1]], [x - v[0], y - v[1]]]; };
  const mark = (n) => sphereMarkPieces(n, 0, 0, 9, rotatedAxes(0.3)), shapes = { 'a triangle with its tails': [...mark(3), ...[0, 1, 2].map((k) => tail(0.3 + (k * 2 * Math.PI) / 3))], 'a square': mark(4), 'a lens': mark(2), 'a ring': mark(12), 'an arrowhead': arrowHeadHalves(0, 0, Math.cos(0.2), Math.sin(0.2), 9) };
  for (const [name, polys] of Object.entries(shapes)) for (const [far, most] of [[5, 11], [60, 11], [60, 5]]) {
    const whole = polys.reduce((n, p) => n + area(p), 0), kept = Array.from({ length: 720 }, (_, k) => {
      const c = Math.cos((k * Math.PI) / 360), s = Math.sin((k * Math.PI) / 360), d = Float64Array.from({ length: 8 }, (_, i) => (far * ((i >> 1) + 1) * (i % 2 ? s : c)) / 4);
      return smearOf(polys, 4, d, 1, most).cores.reduce((n, { places }) => n + places.slice(1).reduce((m, q, i) => { const p = places[i]; return m + (p.h + q.h) * Math.abs((q.x - p.x) * s - (q.y - p.y) * c); }, 0), 0) / whole;
    });
    const least = Math.min(...kept), top = Math.max(...kept);
    assert.ok(least > 0.85 && top < 1.12, `${name}, ${far} px, in ${most} rows: ${least.toFixed(2)} to ${top.toFixed(2)} of it, the least at ${kept.indexOf(least) / 2} degrees`);
  }
});
test('no part of a lit mark is gone while a ball turns slowly', () => {
  for (const chart of ['lambert', 'peirce', 'globe']) {
    const look = { move: { turn: 0.7 }, ground: BLACK, order: 3, tc: 'p5.24310.12034' }, A = lit('532', chart, 'turn', look), B = lit('532', chart, 'turn', look), shows = (c) => lightness(c) - lightness(BLACK.rgb), N = 8;
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 6; i++) A.moved();
    B.go(6); for (let i = 0; i < 9; i++) B.sharp();
    // (the triangles and their tails, by their middles; no specks, and none by the side of the window)
    const parts = B.canvas.ops.filter((o) => !o.line && o.rgb[0] > 0.9).flatMap((o) => o.rows).map((r) => { const at = [0, 1].map((k) => r.reduce((n, p) => n + p[k], 0) / r.length); return [...at, Math.max(...r.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1])))]; })
      .filter(([x, y, r]) => r > 3 && x > 30 && x < W - 30 && y > 30 && y < H - 30), was = parts.map(() => []), { steps } = A.over.state();
    let u = 0;
    for (let j = 0; j < N; j++) { const to = ((j + 0.5) / N) * steps; B.go(u - to); u = to; B.sharp(); parts.forEach((p, i) => was[i].push([B.canvas.at(p, BLACK.rgb), 1 / N])); }
    const lost = parts.filter((p, i) => { const want = shows(average(was[i])); return want > 20 && shows(A.canvas.at(p, BLACK.rgb)) < 0.5 * want; });
    assert.ok(parts.length > 8, `${chart}: ${parts.length} parts`);
    assert.deepEqual(lost.map((p) => p.map(Math.round).join(' ')), [], `532, ${chart}, of ${parts.length}`);
  }
});

/** The tails of the lit marks as the sharp drawing has them, those of a copy that a mirror makes too: the middle of each, and of a hooked one that of its first half (it is laid in two, with a hair between them). (The dark edge is one stroke for a mark, and so says how many it has.) No specks, and none by the side of the window. */
function tailsOf(ops) {
  const edges = ops.filter((o) => o.line), fills = ops.filter((o) => !o.line).map((o) => o.rows), out = [], middle = (r) => [0, 1].map((k) => r.reduce((n, p) => n + p[k], 0) / r.length);
  for (const { rows } of edges) {
    const core = fills.shift(), [x, y] = middle(core[0]), tails = fills.splice(0, rows.length - core.length);
    if (Math.hypot(core[0][0][0] - x, core[0][0][1] - y) > 5 && x > 40 && x < W - 40 && y > 40 && y < H - 40) out.push(...tails.map(([q]) => middle(q.length === 4 ? q : [q[1], q[q.length - 2]])));
  }
  return out;
}
// (a mark's tails are a small part of it, and the average of the whole picture did not see it when they were gone: by the painter of the hundreds, that of a sheet's many copies, or with the generator's own in place of those of a copy that a
//  mirror makes. Found by putting those faults in, Mon 28 Dec 2026)
test('each tail of a lit mark is there in motion, where the average of the sharp pictures has it: of a few marks and of more than forty, which have a painter of their own; on the copies that a mirror makes the way that theirs go; and as the colors come while the picture goes', () => {
  for (const [sig, chart, order, tc, zoom, slide, more = 0] of [['2222', 'plane', 2, 'c2.1.1.0', 1, 0.12], ['2222', 'plane', 2, 'c2.1.1.0', 0.4, 0.12, 40], ['2222', 'plane', 2, 'c2.1.1.0', 0.4, 0.04, 40], ['4*2', 'plane', 4, 'c4.0.1', 0.35, 0.12, 40], ['3*3', 'plane', 3, 'c3.0.1', 0.4, 0.12, 40],
    ['442', 'plane', 4, 'c2.1.0', 0.3, 0.12, 40], ['3333', 'disc', 3, 'c3.2.2.2', 1, 0.04], ['432', 'peirce', 4, 'c2.1.0', 0.415, 0.05, 40]]) for (const late of [false, true]) {
    // (`late`: nothing is on as the picture sets out)
    const plan = { now: null }, look = { move: { slide }, ground: BLACK, order, zoom, deps: { planNow: () => plan.now } }, [A, B] = [0, 1].map(() => lit(sig, chart, 'turn', look)), on = planOf(A.m, baseFluidDomain(A.m), tc), is = `${sig} ${chart} under ${tc}, ${slide} a picture${late ? ', put on as it goes' : ''}`;
    if (!late) plan.now = on;
    for (let i = 0; i < 9; i++) { A.sharp(); B.sharp(); }
    for (let i = 0; i < 6; i++) { if (i === 5) plan.now = on; A.moved(); B.go(1); if (i === 5) B.sharp(); }
    const { steps, copies } = A.over.state(), N = 96, w = exposureWeights(N, steps - 1), light = (at) => at.map((v, c) => v - BLACK.rgb[c]);
    // (half of the way back it is there for the longest time. It is less than two px wide: by few pictures along the way it would be missed)
    B.go(-steps / 2); const at = tailsOf(B.sharp()), was = at.map(() => []);
    for (let j = 0, u = -steps / 2; j < N; j++) { const to = -((j + 0.5) / N) * steps; B.go(to - u); u = to; B.sharp(); at.forEach((p, i) => was[i].push([B.canvas.at(p, BLACK.rgb), w[j]])); }
    // (or a px beside the place: a mark by a corner of Peirce's square goes round a little, and its smear is laid straight. Larger ones have their tails so much farther out: on 432 one in twelve was a hair beside, Mon 28 Dec 2026)
    const there = at.map((p, i) => {
      const want = light(average(was[i])), of = ([x, y]) => { const got = light(A.canvas.at([p[0] + x, p[1] + y], BLACK.rgb)); return want.reduce((n, v, c) => n + v * got[c], 0) / want.reduce((n, v) => n + v * v, 0); }, own = of([0, 0]);
      return own > 0.4 ? own : Math.min(1, Math.max(...[[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(of)));
    });
    assert.ok(copies.marks > more && at.length >= 3, `${is}: ${copies.marks} copies, ${at.length} tails looked at`);
    assert.deepEqual(there.filter((x) => !(x > 0.4 && x < 2)).map((x) => x.toFixed(2)), [], `${is}: of ${at.length} tails`);
  }
});

// (lines that had come to stand were drawn on with cut ends, as the painter of the moving ones had left the pen, and stood so at rest)
test('what stands while the picture moves is drawn as at rest, its ends too', () => {
  for (const [sig, chart, type] of [['*632', 'plane', 'mirror'], ['22x', 'plane', 'glide'], ['*642', 'disc', 'mirror']]) {
    const A = lit(sig, chart, type, { move: { slide: -0.0004 } }), told = (ops) => ops.filter((o) => o.line).map((o) => [o.line, o.cap, o.a.toFixed(3), o.dash.join(' '), o.rows.length].join(', '));
    for (let i = 0; i < 9; i++) A.sharp();
    const rest = told(A.canvas.ops), moving = told(A.moved());
    assert.ok(A.over.state().steps > 0 && rest.length > 1, `${sig}: a shutter is open`);
    assert.deepEqual(moving, rest, `${sig} ${chart}`);
    assert.ok(rest.every((t) => t.includes('round')), rest[0]);
  }
});

// (sixteen places on a whole circle made a polygon of it from the first moving picture to the last)
test('a curve keeps its bend in motion: a turn about a point at infinity and a great circle are where they are at rest, all along', () => {
  for (const [sig, chart, type, move] of [['∞∞∞', 'disc', 'limit', { turn: 0.1 }], ['*23∞', 'disc', 'limit', { turn: 0.1 }], ['*332', 'globe', 'mirror', { slide: 0.01 }], ['*532', 'stereo', 'mirror', { slide: 0.005 }], ['*642', 'band', 'mirror', { turn: 0.1 }]]) {
    const A = lit(sig, chart, type, { move, ground: BLACK }), B = lit(sig, chart, type, { move, ground: BLACK });
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 3; i++) A.moved();
    B.go(3); for (let i = 0; i < 9; i++) B.sharp();
    assert.ok(A.over.drew().exposed, `${sig} ${chart}: it moves`);
    const own = B.canvas.ops.filter((o) => (o.line === OWN.line * markMost(W, H) || o.line === OWN.wall * markMost(W, H)) && o.a === 1).flatMap((o) => o.rows);
    let n = 0;
    for (const row of own) for (let i = 1; i < row.length; i++) for (const u of [0.25, 0.75]) {
      const p = [0, 1].map((k) => row[i - 1][k] + u * (row[i][k] - row[i - 1][k]));
      if (p[0] < 5 || p[0] > W - 5 || p[1] < 5 || p[1] > H - 5 || lightness(B.canvas.at(p, BLACK.rgb)) < 80) continue;      // (an arrowhead's dark edge lies over it there)
      n++;
      assert.ok(lightness(A.canvas.at(p, BLACK.rgb)) > 60, `${sig} ${chart}: the line is where it is at rest, ${p.map((x) => x.toFixed(0))}`);
    }
    assert.ok(n > 15, `${sig} ${chart}: ${n} places`);
  }
});

// (how far a place of a line went is told by the way across the line there. Told by how far it is now from the whole of the line, a small circle that
//  goes as far as it is large had blotches where its places land on its other side: the copies of a turn about a point at infinity of o∗∞∞, at Play ×8)
test('a circle that turns about its middle stands, however fast; one that goes as far as it is large is one smear, as strong at its two sides as the truth and nowhere spotted', () => {
  const G = euclidChartGeom('plane', W, H, { subtype: 'wallpaper', zoom: 1, scaleE: 100 }), pointAt = (x, y) => unprojectEuclid(G, x, y).p, step = 1 / 60;
  const circle = (r) => { const row = Array.from({ length: 97 }, (_, i) => [W / 2 + r * Math.cos((i * Math.PI) / 48), H / 2 + r * Math.sin((i * Math.PI) / 48)]); return row.map(([x, y]) => [x, y, pointAt(x, y)]); };
  const look = { width: 1.5, edge: 2, core: '#ffd640', halo: 'rgba(0,0,0,0.6)' }, shut = (X, before) => openShutter({ kind: 'E', G, was: G, motion: { kind: 'E', X, open: 2 / 60, step, frameT: step, shutter: 2 }, pointAt, before, ground: 0.04, dpr: 2 });
  const sets = (r) => [{ rows: [circle(r)], alpha: 1 }];
  for (const angle of [0.02, 0.05, 0.1]) assert.equal(shut({ k: angle / step, br: 0, bi: 0 }, 30).lines(litCanvas().ctx, sets(200), look).length, 1, `turned by ${angle}`);
  // sideways by 24 px a step: 48 while the shutter is open, over a circle 40 px across
  const canvas = litCanvas(), D = 24, shutter = shut({ k: 0, br: D / G.scaleE / step, bi: 0 }, D);
  assert.equal(shutter.lines(canvas.ctx, sets(20), look).length, 0);
  const N = 200, w = exposureWeights(N, shutter.steps - 1), L0 = lightness(BLACK.rgb), want = (x, y) => { let lit = 0; for (let j = 0; j < N; j++) { const s = ((j + 0.5) / N) * shutter.steps * D; if (Math.abs(Math.hypot(x - (W / 2 - s), y - H / 2) - 20) < 0.75) lit += w[j]; } return lightness(average([[[1, 0.84, 0.25], lit], [BLACK.rgb, 1 - lit]])) - L0; };
  let worst = 0, a = 0, b = 0;
  for (let y = -26; y <= 26; y += 2) for (let x = -80; x <= 30; x += 2) { const t = want(W / 2 + x, H / 2 + y), g = lightness(canvas.at([W / 2 + x, H / 2 + y], BLACK.rgb)) - L0; worst = Math.max(worst, g - t); a += t; b += g; }
  assert.ok(b / a > 0.6 && b / a < 1.3 && worst < 22, `${(b / a).toFixed(2)} of its light, nowhere more than ${worst.toFixed(0)} too light`);
});

// (a mouse that goes slowly goes a px in the one picture and two in the next, and what lay over the picture was sharp and smeared by turns: test/pane-shutter.test.js)
test('under a slow and uneven hand the marks of a generator change their drawing once, as it sets out', () => {
  const move = { slide: 0 }, A = lit('442', 'plane', 'turn', { move, ground: BLACK }), px = 1 / A.pane.euclidGeom().scaleE, drawn = [];
  for (let i = 0; i < 9; i++) A.sharp();
  // (the pen strokes the dark edge of a mark, and a smear is filled)
  for (let i = 0; i < 24; i++) { move.slide = px * [1, 1.41, 2, 1, 1, 2.24][i % 6]; drawn.push(A.moved().some((o) => o.line) ? 'S' : 'm'); }
  assert.ok(/^S*m+$/.test(drawn.join('')) && drawn[2] === 'm', drawn.join(''));
});

test('the dashes of a glide stand where they stood when a motion begins', () => {
  for (const move of [{ slide: 0.004 }, { turn: 0.06 }]) {
    const A = lit('22x', 'plane', 'glide', { move, ground: BLACK }), B = lit('22x', 'plane', 'glide', { move, ground: BLACK });
    for (let i = 0; i < 9; i++) A.sharp();
    A.moved();
    B.go(1); for (let i = 0; i < 9; i++) B.sharp();
    const [row] = B.canvas.ops.filter((o) => o.line === OWN.line * markMost(W, H)).flatMap((o) => o.rows);
    let same = 0, n = 0;
    for (let i = 1; i < row.length; i++) { const l = Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]); for (let s = 0; s < l; s += 2) { const p = [0, 1].map((k) => row[i - 1][k] + (s / l) * (row[i][k] - row[i - 1][k])); if (p[0] < 5 || p[0] > W - 5) continue; n++; if (lightness(A.canvas.at(p, BLACK.rgb)) > 40 === lightness(B.canvas.at(p, BLACK.rgb)) > 40) same++; } }
    assert.ok(n > 300 && same / n > 0.85, `${JSON.stringify(move)}: ${same} of ${n} places along it`);
  }
});
