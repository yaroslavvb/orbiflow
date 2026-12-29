// A thing that is lit over a moving picture costs the page's thread a millisecond or two, however many copies it has: the arrowheads and the dashes of a glide, a mirror's walls, the curves about a point at infinity (src/lit-copies.js, src/smear-many.js).
//
// Until Mon 28 Dec 2026 a picture of ∗642 in motion with its glide lit had 190,000 corners told to the canvas, and took 60 ms: Play showed 16 pictures a second. What a canvas is told is counted here, for a time is another one on every machine; and what the hundreds are laid by is held against the picture at rest: nothing of it is
// missing, nothing comes or goes at once, and where many cross or crowd there is as much light as before.
import test from 'node:test';
import assert from 'node:assert/strict';

import { apartOn, copyLook, copyWidth, partOfHead } from '../src/lit-copies.js';
import { markMost } from '../src/marks.js';
import { copiesInView, figureOf, figureCopies } from '../src/tc-copies.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { tcGenShapes } from '../src/tc-over.js';
import { apply3, invIso, mul3 } from '../src/tc-group.js';
import { mdot, mcross } from '../src/hyp.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { litCanvas, LitPath, lightness } from './support/lit-canvas.js';
import { chartPane } from './support/chart-pane.js';
import { lit, BLACK } from './support/lit-view.js';

globalThis.Path2D ??= LitPath;

/** The laptop's window. */
const W = 1705, H = 1082, size = [W, H];
/** How the copies of a generator are drawn there. */
const COPIES = copyLook(markMost(W, H));

/** A canvas that draws nothing and counts what it is told: `corners`, each of them a call from the script, those of a Path2D once however often it is drawn; `closed`, how many outlines; and `draws`. */
function counting() {
  const n = { corners: 0, closed: 0, draws: 0 }, none = () => {}, corner = () => { n.corners++; }, draw = () => { n.draws++; }, path = { moveTo: corner, lineTo: corner, closePath: () => { n.closed++; }, arc: () => { n.corners += 12; } };
  const ctx = { ...path, beginPath: none, fill: draw, stroke: draw, setLineDash: none, clearRect: none, save: none, restore: none, setTransform: none, clip: none, rect: none, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '' };
  return { ctx, n, path, get ops() { return n; } };
}

// The dearest of the catalogue in its own chart and in every other one, by a sweep of all its surfaces and of all that is lit on them, and a turn on his default view. Each with how many corners a picture may tell the canvas, a quarter more than it does, and how many it had before Mon 28 Dec 2026 where the picture turns by a third of a degree and by 2.7.
// (2f∗ and 4∗2 had 8500 and 6500 until their arrowheads were twice as large, later that day: the outline of a smear has more corners then, 9756 and 7232 for 6598 and 5206. The other eleven stay within what they had)
const DEAREST = [
  ['*642', 'disc', 'glide', 58000, [189340, 36206]], ['*433', 'disc', 'glide', 98000, [393962, 61246]], ['25∞', 'disc', 'limit', 82000, [132410, 71040]], ['*642', 'disc', 'mirror', 45000, [66456, 42526]], ['2f*', 'disc', 'glide', 12200, [38308, 18972]],
  ['4*2', 'plane', 'glide', 9000, [22600, 10498]], ['*532', 'globe', 'mirror', 5000, [6956, 14190]], ['632', 'plane', 'turn', 3000, [1166, 2404]], ['23*', 'log', 'glide', 155000, [354626, 64178]], ['*335', 'area', 'glide', 85000, [499636, 83532]],
  ['*632', 'proj', 'mirror', 84000, [159222, 156168]], ['o', 'proj', 'slide', 61000, [132800, 130040]], ['3333', 'equi', 'turn', 26000, [74378, 12306]],
];
for (const [sig, chart, type, most, before] of DEAREST) test(`a picture in motion tells its canvas little of what is lit: ${sig} ${chart}, a ${type}`, () => {
  const Path = globalThis.Path2D, said = [];
  let dear = 0;
  for (const turn of [0.333, 2.667]) {
    const canvas = counting(), A = lit(sig, chart, type, { move: { turn }, canvas, size });
    globalThis.Path2D = function () { return canvas.path; };
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 3; i++) A.moved();
    // (how often the chart is asked for as it stands: reckoned anew for every point it was a third of the time)
    let asked = 0;
    const G = A.pane.hypGeom; A.pane.hypGeom = A.pane.sphereGeom = A.pane.euclidGeom = () => { asked++; return G(); };
    Object.assign(canvas.n, { corners: 0, closed: 0, draws: 0 });
    A.moved();
    globalThis.Path2D = Path;
    // (an outline is closed at rest, and so are those of the few that stand where the picture turns about them)
    const { corners, closed, draws } = canvas.n;
    said.push(`${corners} corners, ${draws} drawings, ${closed} outlines closed, the chart asked for ${asked} times`);
    if (!(A.over.state().steps > 0 && corners > 0 && corners < most && draws < 200 && closed < 40 && (asked < 60 || chart === 'globe'))) dear++;
  }
  assert.equal(dear, 0, `${said.join('; ')}; before, ${before.join(' and ')} corners`);
});

const CELL = 4, WIDE = Math.ceil(W / CELL) + 3;
/** Places along all that was laid as strong as `least`, one in some 3 px, in the window: [x, y, px]. `yellow`: along the lines alone. */
function places(ops, least, yellow = false) {
  const at = [];
  for (const { rows, line, a, out, rgb } of ops) if (!out && a >= least && !(yellow && rgb[0] < 0.5)) for (const row of rows) for (let k = 0; k < (line ? row.length - 1 : row.length); k++) {
    const [ax, ay] = row[k], [bx, by] = row[(k + 1) % row.length], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / 3));
    if (l < 1e5) for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; if (x > 8 && x < W - 8 && y > 8 && y < H - 8) at.push([x, y, l / n]); }
  }
  return at;
}
/** Those of the places `at` that have none of `of` within two px and more. */
function alone(at, of) {
  const cells = new Set(of.map(([x, y]) => (1 + Math.floor(y / CELL)) * WIDE + 1 + Math.floor(x / CELL))), near = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => j * WIDE + i));
  return at.filter(([x, y]) => { const c = (1 + Math.floor(y / CELL)) * WIDE + 1 + Math.floor(x / CELL); return !near.some((d) => cells.has(c + d)); });
}
// (it was laid as at rest, with the arrowheads that crowd by the rim thinned out for that one picture)
test('the first picture that goes, by less than a hair, leaves what lies there, and the next one is laid in motion', () => {
  const A = lit('*642', 'disc', 'glide', { move: { turn: 0.05 }, size });
  for (let i = 0; i < 9; i++) A.sharp();
  let was = A.canvas.ops;
  A.moved(); assert.ok(A.canvas.ops === was, 'the first one asks nothing of the canvas'); assert.deepEqual(A.over.drew(), { sharpPx: 0, exposed: false });
  A.sharp(); assert.ok(A.canvas.ops !== was, 'where the picture stands again, all is laid where it is now');
  was = A.canvas.ops; A.moved(); A.moved(); assert.ok(A.canvas.ops !== was && A.over.drew().exposed, 'and where it goes on it is laid in motion');
  // (and one that goes farther at once is laid at once)
  const B = lit('*642', 'disc', 'glide', { move: { turn: 0.5 }, size });
  for (let i = 0; i < 9; i++) B.sharp();
  B.moved(); assert.ok(B.over.drew().exposed);
});

// (a curve that is begun with few places and halved nine times at the most broke off in the middle of the window on 25∞; a mirror that crossed a corner of the window, told by its two ends, was not counted as in it; and on the soft disc the arrowheads beyond the ends of the lines were gone)
test('nothing that is lit at rest is missing as the picture begins to move, and nothing has come', () => {
  for (const [sig, chart, type, more = 40] of [['25∞', 'disc', 'limit'], ['∞∞∞', 'disc', 'limit'], ['*442', 'plane', 'mirror'], ['*642', 'disc', 'glide'], ['*642', 'disc', 'mirror'], ['*642', 'band', 'glide'], ['*335', 'area', 'glide'], ['o*∞∞', 'log', 'slide'], ['*642', 'soft', 'glide', 1e9], ['4*2', 'plane', 'glide'], ['*532', 'globe', 'mirror']]) {
    const A = lit(sig, chart, type, { move: { turn: chart === 'globe' ? 0.3 : 0.08 }, size });
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 4; i++) A.moved();
    assert.ok(A.over.drew().exposed, `${sig} ${chart}: it moves`);
    // (beyond the rim of a round picture nothing is seen)
    const G = A.pane.hypGeom(), round = (list) => (['disc', 'log', 'soft'].includes(chart) ? list.filter(([x, y]) => Math.hypot(x - G.cx, y - G.cy) < G.Rpx - 4) : list), was = A.canvas.ops, now = A.sharp();
    const long = (list) => list.reduce((n, [, , l]) => n + l, 0), rest = round(places(now, 0.3, true)), gone = alone(rest, places(was, 0.05)), come = alone(round(places(was, 0.12, true)), places(now, 0.05));
    assert.ok(long(rest) > 1000, `${sig} ${chart}: ${long(rest).toFixed(0)} px`);
    assert.ok(long(gone) < 40, `${sig} ${chart}: ${long(gone).toFixed(0)} px of ${long(rest).toFixed(0)} have nothing by them, as at ${gone[gone.length >> 1]}`);
    assert.ok(long(come) < more, `${sig} ${chart}: ${long(come).toFixed(0)} px that are not there at rest, as at ${come[come.length >> 1]}`);
  }
});

test('of arrowheads that crowd towards a rim some are drawn, and none of those comes or goes at once', () => {
  // (a line across the disc, an arrowhead at every 0.3 of it, that goes along by a tenth of that a picture)
  const R = 500, least = 8, at = (s) => [600 + R * Math.tanh(s / 2), 0], K = 400;
  let was = new Map(), most = 0, asked = 0, near = Infinity;
  for (let i = 0; i <= 200; i++) {
    const now = new Map();
    asked = 0;
    apartOn((k) => 0.3 * k + 0.003 * i, (s) => { asked++; return at(s); }, -K, K, least, W, H, (k, p, q, by, gap) => { const part = partOfHead(gap, least); if (part > 0) now.set(k, part); });
    const x = [...now].filter(([, part]) => part > 0.5).map(([k]) => at(0.3 * k + 0.003 * i)[0]).sort((a, b) => a - b);
    x.forEach((v, j) => { if (j) near = Math.min(near, v - x[j - 1]); });
    if (i) for (const k of new Set([...was.keys(), ...now.keys()])) most = Math.max(most, Math.abs((now.get(k) || 0) - (was.get(k) || 0)));
    was = now;
    assert.ok(now.size > 10 && now.size < 60 && asked < 200, `${now.size} of ${2 * K + 1}, for ${asked} looks`);
  }
  assert.ok(most < 0.2, `none grew or shrank by more than ${most.toFixed(2)} of itself in a picture`);
  assert.ok(near > 0.9 * least, `and none stands nearer to another than ${near.toFixed(1)} px`);
});

// (which way a glide goes along its axis is told by the copy of the piece that is met first, where a mirror stands across it)
test('the arrowheads of a copy point the same way when the copies are looked for anew', () => {
  let lines = 0;
  for (const sig of ['*335', '222x', '*433', '23*']) {
    const m = makeModel(sig), base = baseFluidDomain(m), grp = tcGroup(base), pane = chartPane(m, 'disc', { W, H }), gen = tcGenSets(base).flat().find((g) => g.what.type === 'glide' || g.what.type === 'slide');
    const fig = figureOf(grp.kind, grp.p0, gen.M, tcGenShapes(grp.kind, grp.p0, grp.faces, gen.M)), at = (x) => { const s = pane.toScreen(x); return s && [...s, x]; }, list = copiesInView(grp, at, W, H, grp.p0, 900);
    const was = figureCopies(grp, fig, list), now = figureCopies(grp, fig, list.slice().reverse(), was);
    for (const [key, dir] of was.went) { assert.deepEqual(now.went.get(key), dir, `${sig}: ${key}`); lines++; }
  }
  assert.ok(lines > 200, `${lines} lines`);
});

test('where dashed lines cross as the picture begins to move they are no lighter than either, and where arrowheads crowd towards the rim there is as much light as at rest', () => {
  const A = lit('*642', 'disc', 'glide', { move: { turn: 0.25 }, ground: BLACK, size }), moving = litCanvas(), rest = litCanvas(), shows = (canvas, p) => lightness(canvas.at(p, BLACK.rgb));
  for (let i = 0; i < 9; i++) A.sharp();
  for (let i = 0; i < 4; i++) A.moved();
  moving.ops.push(...A.canvas.ops); rest.ops.push(...A.sharp());
  const G = A.pane.hypGeom(), far = ([x, y]) => Math.hypot(x - G.cx, y - G.cy) / G.Rpx;
  // (the crossings of the copies, well within the disc, that no arrowhead and no line of the generator itself lies on)
  const rows = rest.ops.filter((o) => o.line === COPIES.width && o.rgb[0] > 0.5).flatMap((o) => o.rows), parts = rows.flatMap((r, i) => r.slice(1).map((b, k) => [r[k], b, i])).filter(([a, b]) => far(a) < 0.93 && far(b) < 0.93), cross = [];
  for (const [i, [a, b, r]] of parts.entries()) for (const [c, d, s] of parts.slice(i + 1)) {
    if (r === s) continue;
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], z = ux * vy - uy * vx, t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / z, q = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / z;
    if (t > 0 && t < 1 && q > 0 && q < 1) cross.push([a[0] + t * ux, a[1] + t * uy]);
  }
  const line = Math.max(...parts.map(([a, b]) => shows(rest, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])).sort((p, q) => p - q).slice(0, Math.floor(0.6 * parts.length))), plain = cross.filter(([x, y]) => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([u, v]) => shows(rest, [x + u, y + v]) < line + 1)), lighter = plain.filter((p) => shows(moving, p) > line + 3);
  // (15 and more until Mon 28 Dec 2026: the arrowheads and the generator itself are twice as large since, and lie on more of them)
  assert.ok(plain.length > 4, `${plain.length} crossings of ${cross.length}`);
  assert.equal(lighter.length, 0, `${lighter.length} of ${plain.length} crossings are lighter than a line, ${line.toFixed(0)}: ${lighter.slice(0, 6).map((p) => `${shows(moving, p).toFixed(0)} at ${p.map(Math.round)}, ${shows(rest, p).toFixed(0)} at rest`).join('; ')}`);
  let still = 0, moved = 0;
  for (let i = 0; i < 1500; i++) { const a = 2.39996 * i, r = G.Rpx * (0.94 + (0.055 * ((i * 7) % 100)) / 100), p = [G.cx + r * Math.cos(a), G.cy + r * Math.sin(a)]; still += shows(rest, p); moved += shows(moving, p); }
  assert.ok(moved / still > 0.75 && moved / still < 1.25, `${(moved / still).toFixed(2)} of the light by the rim`);
});

// (they are counted from where the line begins, or from where it passes the middle of the window: one that slides in itself has them where they were. The pen had them go with the surface, and at 4 px a picture they ran together)
test('where the pattern has been brought nearer the copies of a mirror are as wide in a picture that moves as at rest: as wide as the mirror that they lie on', () => {
  const pen = 3, A = lit('*442', 'plane', 'mirror', { move: { turn: 0.02 }, ground: BLACK, size }), moving = litCanvas(), rest = litCanvas(), shows = (canvas, p) => lightness(canvas.at(p, BLACK.rgb)), width = copyWidth(markMost(W, H), pen);
  A.pane.markPen = () => pen;
  assert.ok(width > 1.5 * COPIES.width, `${width.toFixed(1)} px, and ${COPIES.width.toFixed(1)} at zoom 1`);
  for (let i = 0; i < 9; i++) A.sharp();
  for (let i = 0; i < 4; i++) A.moved();
  assert.ok(A.over.drew().exposed && A.over.state().copies.lines > 12, `${A.over.state().copies.lines} copies in motion`);
  moving.ops.push(...A.canvas.ops); rest.ops.push(...A.sharp());
  const line = rest.ops.find((o) => Math.abs(o.line - width) < 1e-6 && o.rgb[0] > 0.5); assert.ok(line, `at rest they are ${width.toFixed(1)} px wide`);
  // (beside the middle of each, by a part of its half: within it both ways, and past it none)
  let seen = 0;
  for (const r of line.rows) for (let k = 1; k < r.length; k++) {
    const [a, b] = [r[k - 1], r[k]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], at = (part) => [m[0] - (part * width * (b[1] - a[1])) / (2 * l), m[1] + (part * width * (b[0] - a[0])) / (2 * l)];
    if (!(l > 30 && m[0] > 20 && m[0] < W - 20 && m[1] > 20 && m[1] < H - 20)) continue;
    seen++;
    for (const part of [-0.7, 0.7]) assert.ok(shows(moving, at(part)) > 0.7 * shows(rest, at(part)), `${part} of its half beside a copy at ${m.map(Math.round)}: ${shows(moving, at(part)).toFixed(0)}, and ${shows(rest, at(part)).toFixed(0)} at rest`);
  }
  assert.ok(seen > 12, `${seen} places`);
});

test('the dashes of a line that slides along itself stay as far apart as they are at rest', () => {
  for (const [sig, chart, slide] of [['4*2', 'plane', 0.045], ['22x', 'plane', 0.045], ['*642', 'disc', 0.014]]) {
    const A = lit(sig, chart, 'glide', { move: { slide }, ground: BLACK, size }), B = lit(sig, chart, 'glide', { move: { slide }, ground: BLACK, size }), shows = (X, p) => lightness(X.canvas.at(p, BLACK.rgb)) - lightness(BLACK.rgb);
    for (let i = 0; i < 9; i++) A.sharp();
    for (let i = 0; i < 4; i++) A.moved();
    // (the other one stands where the first was in the middle of its exposure)
    B.go(4 - A.over.state().steps / 2); for (let i = 0; i < 9; i++) B.sharp();
    const on = [], off = [];
    for (const { rows, dash } of B.canvas.ops.filter((o) => o.line && o.dash.length && o.rgb[0] > 0.5)) for (const row of rows) for (let k = 1, run = 0, next = dash[0] / 2; k < row.length; k++) {
      const [ax, ay] = row[k - 1], [bx, by] = row[k], l = Math.hypot(bx - ax, by - ay), lap = dash[0] + dash[1];
      for (; next < run + l; next += lap / 2) {
        const p = [ax + ((bx - ax) * (next - run)) / l, ay + ((by - ay) * (next - run)) / l], gap = Math.round((next - dash[0] / 2) / (lap / 2)) % 2 === 1;
        // (well inside: by a rim they crowd)
        if (Math.hypot(p[0] - W / 2, p[1] - H / 2) < 330) (gap ? off : on).push([p, shows(B, p)]);
      }
      run += l;
    }
    const mean = (list, least, most) => { const all = list.filter(([, at]) => at >= least && at < most).map(([p]) => shows(A, p)); return [all.length, all.reduce((n, x) => n + x, 0) / Math.max(1, all.length)]; }, [n, dark] = mean(off, -1, 1), [, light] = mean(on, 20, 200);
    // (their dashes are twice as long since Mon 28 Dec 2026, so there are half as many places between two)
    assert.ok(n > 20 && light > 8 && dark < 0.35 * light, `${sig} ${chart}: between two dashes there is ${dark.toFixed(1)} of the light on them, ${light.toFixed(1)}, at ${n} places`);
  }
});

// (as a picture slides its middle goes over one wall of the piece after another, and the frame that the copies are told in is another one from there on. Laid by that one, a list that waits to be made anew was turned over: on the band of ∗237 the lines of a third of the window were gone for one picture in three)
test('as another copy of the piece comes to the middle, no copies go out for a picture', () => {
  for (const [sig, chart, type, slide] of [['*237', 'band', 'mirror', 0.054], ['*642', 'band', 'mirror', 0.022], ['*642', 'uhp', 'glide', 0.054], ['*642', 'band', 'glide', 0.022]]) {
    const slack = [], put = (f) => slack.push(f), looked = () => { while (slack.length) slack.shift()(); }, A = lit(sig, chart, type, { move: { slide }, size, deps: { soon: put, defer: put, again() {} } }), B = lit(sig, chart, type, { move: { slide }, size });
    for (let i = 0; i < 9; i++) { A.sharp(); looked(); B.sharp(); }
    // (B has no place to put off what it looks for: each of its pictures looks for the copies itself, and has them all)
    let folds = 0, looks = 0;
    for (let i = 0; i < 16; i++) {
      A.moved(); B.moved(); looks += slack.length;
      const all = places(B.canvas.ops, 0.05, true), gone = alone(all, places(A.canvas.ops, 0.02)), long = (list) => list.reduce((n, [, , l]) => n + l, 0);
      assert.ok(long(gone) < 0.05 * long(all), `${sig} ${chart}, picture ${i}: ${long(gone).toFixed(0)} px of ${long(all).toFixed(0)} are gone, as at ${gone[gone.length >> 1]}`);
      const at = A.over.state().at, own = B.over.state().at; if (Math.hypot(at[0] - own[0], at[1] - own[1]) > 1) folds++;
      looked();
    }
    assert.ok(folds > 0 && looks > 1, `${sig} ${chart}: ${folds} pictures in which another copy had come to the middle, and ${looks} looks`);
  }
});

// (and so were the arrowheads of one line in ten, wherever a mirror or a half turn takes a line to itself)
test('the arrowheads of a copy point the same way, and are counted from the same place, when another copy of the piece has come to the middle', () => {
  let lines = 0, others = 0;
  for (const sig of ['*2223', '23*', '2223', '*335']) {
    const m = makeModel(sig), base = baseFluidDomain(m), grp = tcGroup(base), pane = chartPane(m, 'disc', { W, H }), at = (x) => { const s = pane.toScreen(x); return s && [...s, x]; }, list = copiesInView(grp, at, W, H, grp.p0, 300);
    /** Which way the direction goes along the line of the normal n. */
    const sense = (n, [a, b]) => Math.sign(mdot(b, mcross(a, n))), near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3 * (1 + Math.abs(v))), said = (v) => v.map((x) => x.toFixed(2));
    for (const gen of tcGenSets(base).flat()) {
      if (gen.what.type !== 'glide' && gen.what.type !== 'slide') continue;
      const fig = figureOf(grp.kind, grp.p0, gen.M, tcGenShapes(grp.kind, grp.p0, grp.faces, gen.M)), was = figureCopies(grp, fig, list);
      for (const g of grp.faces) {
        // (the same copies, met the other way round, in the frame that the wall leads to; and there with nothing said of the frame)
        const M = Array.from(g), back = invIso('H', M), moved = list.map((c) => ({ ...c, M: mul3(M, c.M) })).reverse(), now = figureCopies(grp, fig, moved, was, M), plain = figureCopies(grp, fig, moved, was);
        now.lines.forEach((n, i) => {
          const then = apply3(back, n), j = was.lines.findIndex((k) => near(k, then) || near(k, then.map((v) => -v)));
          if (j < 0) return;
          const goes = was.lineDirs[j].map((x) => apply3(M, x));
          assert.equal(sense(n, now.lineDirs[i]), sense(n, goes), `${sig}: the line ${said(n)}`);
          assert.ok(goes[0][2] > 74 || near(now.lineDirs[i][0], goes[0]), `${sig}: the line ${said(n)} is counted from ${said(now.lineDirs[i][0])}, and was from ${said(goes[0])}`);
          lines++; if (sense(n, plain.lineDirs[i]) !== sense(n, goes)) others++;
        });
      }
    }
  }
  assert.ok(lines > 1000 && others > 60, `${lines} lines, and ${others} go the other way where nothing is said of the frame`);
});

// (at Play ×8 one picture in three looked for them itself, and was late)
test('as a picture slides the copies are looked for between two pictures, and by none of them', () => {
  const slack = [], A = lit('*642', 'disc', 'glide', { move: { slide: 0.02 }, size, deps: { soon: (f) => slack.push(f), defer: (f) => slack.push(f), again: () => {} } }), looked = () => { while (slack.length) slack.shift()(); };
  for (let i = 0; i < 9; i++) { A.sharp(); looked(); }
  let looks = 0;
  // (how many points a picture puts on the canvas: a look for the copies walks over the surface, from piece to piece)
  let walked = 0;
  const G = A.pane.hypGeom; let asked = 0;
  A.pane.hypGeom = () => { asked++; return G(); };
  for (let i = 0; i < 60; i++) {
    asked = 0; A.moved(); walked = Math.max(walked, asked);
    assert.ok(slack.length <= 1, 'one look is asked for at a time');
    looks += slack.length; looked();
    assert.ok(A.over.state().copies.lines > 60, `${A.over.state().copies.lines} copies in picture ${i}`);
  }
  assert.ok(looks > 4, `${looks} looks in sixty pictures`);
});
