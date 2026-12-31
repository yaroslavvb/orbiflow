// By the far point of a ball, the one opposite the eye, on the two maps that go all the way round it: the stereographic one, which has it nowhere, for ever farther out, and the equal-area disc, whose whole rim it is (src/chart-carrier.js, `round`).
// What is laid there is held to the ball itself: does a place of the map lie inside of a scroll on the ball, and is that full there (clocks.js, clockAt)? Until Wed 30 Dec 2026 a scroll whose middle came close by that point was left out whole, though
// its body reached far into the picture, and of the others every piece with a corner there: under Play a large swirl at the picture's edge was gone for up to 37 pictures and back at a stroke, and the disc of 222 lacked ink by its rim in most views.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollLayoutDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { clocksOn, clockCopies, clockAt, SCROLLS } from '../src/clocks.js';
import { sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { carrier } from '../src/chart-carrier.js';
import { createClocksLayout } from '../src/clocks-layout.js';
import { createClocksPaint, kindsAt } from '../src/clocks-paint.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { nearestScroll } from '../src/clocks-nearest.js';
import { createDrawInk } from '../src/draw-ink.js';
import { swapGlobals } from './_dom.js';
import { Path, isIn } from './support/path.js';

const W = 1100, H = 720, MAPS = ['stereo', 'lambert'], noop = () => {}, STANDS = { open: 0, dPhi: 0, soft: 0, nSlices: 0 }, T0 = 0.9;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
/** The ball turned so that its place q stands on the far point, and by `spin` about that. */
function withFar(q, spin = 0) {
  const z = unit(q).map((v) => -v), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z)), y = cross(z, x), [c, s] = [Math.cos(spin), Math.sin(spin)];
  return [...x.map((v, i) => c * v - s * y[i]), ...x.map((v, i) => s * v + c * y[i]), ...z];
}
const turnBack = (V, p) => [0, 1, 2].map((c) => V[c] * p[0] + V[3 + c] * p[1] + V[6 + c] * p[2]);
/** What a canvas is told to fill: { rows, over: it lies over the empty bands }. */
function canvas() {
  const fills = []; let own = new Path(), op = 'source-over';
  const ctx = new Proxy({ fill: (...a) => fills.push({ rows: (a[0] instanceof Path ? a[0] : own).rows, over: op === 'lighter', odd: a.at(-1) === 'evenodd' }), beginPath: () => { own = new Path(); } }, { get: (o, k) => o[k] ?? (typeof own[k] === 'function' ? (...a) => own[k](...a) : noop), set: (_o, k, v) => { if (k === 'globalCompositeOperation') op = v; return true; } });
  return { ctx, fills };
}
/** The scrolls of a ball. lay(map, V, how): a picture of them, { drawn, at(x, y): 0 nothing, 1 an empty band, 2 a full one, far: how far from the map's middle the farthest corner of the mesh is, px }, by the mesh of a motion or by the canvas; truth(V, still, t): the same of a place of the ball. */
function ballOf(name) {
  const base = scrollLayoutDomain(makeModel(parseSignature(name))), set = clocksOn(base, tcGroup(base), null), copies = clockCopies(set, () => true), mesh = createClockMesh();
  const discOf = (map, zoom = 1, aside = [0, 0]) => { const G = sphereChartGeom(map, W, H, [0, 0], zoom, W, ...aside); return { kind: 'S', zoom, sphereChart: map, sphereGeom: () => G, rect: () => ({ width: W, height: H }), toPoint: (x, y) => unprojectSphere(G, x, y) }; };
  function lay(map, V, { byMesh = false, still = false, t = T0, zoom, aside, expo = STANDS } = {}) {
    const disc = discOf(map, zoom, aside), layout = createClocksLayout(), G = disc.sphereGeom();
    layout.lay({ set, kind: 'S', disc, chart: map, C: carrier(disc, 'S'), F: null, T: V, W, H, mesh: byMesh, still, rests: !byMesh, closed: false, zoom, chartKey: map, ox: 0, oy: 0, onDisc: false, travel: null, rehearsing: false }, copies, 0.5, null);
    const { laid } = layout, cls = kindsAt(set, still, still ? set.period / 2 : t, true, expo);
    if (!byMesh) {
      const { ctx, fills } = canvas();
      createClocksPaint({ width: W, height: H })(ctx, { W, H, dark: true, laid, still, once: true, finer: 1, discClip: null }, cls, expo, [20, 20, 24], false);
      return { G, drawn: laid.drawn, far: 0, at: (x, y) => fills.reduce((v, f) => Math.max(v, isIn(f.rows, x, y, f.odd) ? (still || f.over ? 2 : 1) : 0), 0) };
    }
    const bytes = mesh.build(laid, cls, true, -1, { emptyFirst: true, still, separateDots: false, skipCoveredEmpty: true, viewW: W, viewH: H, rimBg: [20, 20, 24], rimPad: 1 }), n = bytes.byteLength / 12, f = new Float32Array(bytes.buffer, bytes.byteOffset, 3 * n), u = new Uint32Array(bytes.buffer, bytes.byteOffset, 3 * n);
    const ink = (x) => [x & 255, (x >> 8) & 255, (x >> 16) & 255].join(), full = cls.map((k) => k.ink.map((x) => Math.round(255 * x)).join()), LINE = '255,255,255';
    /** The strip's triangles, the last first: whose ink is on top. (The lines of the outlines are left out: a place by one says nothing) */
    const at = (x, y) => {
      for (let i = 3 * (n - 1); i >= 6; i -= 3) {
        if (u[i + 2] !== u[i - 1] || u[i + 2] !== u[i - 4]) continue;
        const [ax, ay, bx, by, cx, cy] = [f[i - 6], f[i - 5], f[i - 3], f[i - 2], f[i], f[i + 1]], a = (bx - ax) * (y - ay) - (by - ay) * (x - ax), b = (cx - bx) * (y - by) - (cy - by) * (x - bx), c = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
        if ((a >= 0 && b >= 0 && c >= 0 && a + b + c > 0) || (a <= 0 && b <= 0 && c <= 0 && a + b + c < 0)) { const said = ink(u[i + 2]); if (said !== LINE) return full.includes(said) ? 2 : 1; }
      }
      return 0;
    };
    let far = 0; for (let i = 0; i < 3 * n; i += 3) far = Math.max(far, Math.hypot(f[i] - G.cx, f[i + 1] - G.cy));
    return { G, drawn: laid.drawn, far, at };
  }
  const truth = (V, still, t = T0) => (p) => { const c = clockAt(set, tcLocate, turnBack(V, p), still ? set.period / 2 : t); return !c.inside ? 0 : still || c.full ? 2 : 1; };
  return { set, copies, lay, truth, discOf };
}
/** Of so many places of the map, a third of the disc's by its rim, those that have another ink than the ball: { n, off, where }. A place within some two px of an edge on the ball says nothing. */
function apart({ G, at }, truth, places = 130) {
  const back = (x, y) => unprojectSphere(G, x, y)?.p; let n = 0; const where = [];
  for (let i = 0; i < places; i++) {
    let x = ((i * 0.7548776662) % 1) * W, y = ((i * 0.5698402910) % 1) * H;
    if (G.chart === 'lambert') { const r = G.Rpx * (i % 3 ? Math.sqrt((i * 0.61803398875) % 1) : 1 - 0.06 * ((i * 0.7548776662) % 1)), a = 2.399963 * i; x = G.cx + r * Math.cos(a); y = G.cy + r * Math.sin(a); }
    if (x < 0 || x > W || y < 0 || y > H) continue;
    const want = truth(back(x, y)), round = [[2, 0], [-2, 0], [0, 2], [0, -2], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]].map(([a, b]) => back(x + a, y + b));
    if (round.some((p) => !p || truth(p) !== want)) continue;
    n++; if (at(x, y) !== want) where.push([Math.round(x), Math.round(y), at(x, y), want].join());
  }
  return { n, off: where.length, where };
}
/** Places all over a scroll of the ball: on its line, beside its two edges, and its middle, where it is copied from. */
function placesOf(set) {
  const M = SCROLLS[0], src = set.bodies[0], at = (i) => src[((i % M.n) + M.n) % M.n], out = [set.q];
  for (let k = 0; k < M.rl.length; k += 37) for (const u of [-0.05, 0.02, 0.5, 1]) { const a = at(M.tip + k), b = at(M.tip - k); out.push(unit([0, 1, 2].map((c) => a[c] + u * (b[c] - a[c])))); }
  return out;
}

test('with the far point anywhere on a scroll, both painters have on both maps what the ball has: the Swirls and the Scrolls, near and far, and with the map moved aside', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  // (the stereographic map has room round it for what is near that point only where it is as small as it gets)
  for (const [map, zoom, aside, ...names] of [['stereo', 0.35, [0, 0], '222', 'x', '432'], ['lambert', 1, [0, 0], '222', '33', '532'], ['lambert', 3, [900, -300], '2x'], ['stereo', 1.5, [700, 0], '1']]) for (const name of names) {
    const ball = ballOf(name), all = placesOf(ball.set);
    for (const byMesh of [false, true]) {
      let n = 0, off = 0, most = 0, said = '';
      all.forEach((q, k) => {
        const V = withFar(q, 0.7 * k), still = k % 2 === 1, pic = ball.lay(map, V, { byMesh, still, zoom, aside }), r = apart(pic, ball.truth(V, still));
        n += r.n; off += r.off; if (r.off > most) { most = r.off; said = r.where.slice(0, 4).join(' | '); }
        // (nothing cuts the mesh at the rim of the disc)
        if (map === 'lambert') assert.ok(pic.far < pic.G.Rpx + 0.8, `${name} at ${zoom}: ink ${(pic.far - pic.G.Rpx).toFixed(1)} px beside the disc`);
      });
      assert.ok(n > 300 && off < 0.004 * n && most < 4, `${name}, ${map} at ${zoom}, by the ${byMesh ? 'mesh' : 'canvas'}: ${off} of ${n} places have another ink than the ball, ${most} of them in one view (x, y, has, the ball has: ${said})`);
    }
  }
  // (and two fronts close by that point, found in a sweep of them: one that goes straight away from it, by which the sides go far round it from the one rung to the next, and one that ends beside it)
  for (const [name, byMesh, t, ...V] of [['532', true, 4.32, -0.95246, 0.28394, -0.11048, 0.27899, 0.95853, 0.05824, 0.12244, 0.02465, -0.99217], ['332', false, 3.0263, 0.83437, 0.25058, -0.49096, 0.31731, -0.94666, 0.05611, -0.45071, -0.2026, -0.86937]]) {
    const ball = ballOf(name), r = apart(ball.lay('lambert', V, { byMesh, t }), ball.truth(V, false, t), 600);
    assert.ok(r.off < 4, `a front of ${name} by the far point, by the ${byMesh ? 'mesh' : 'canvas'}: ${r.off} of ${r.n} places (${r.where.slice(0, 4).join(' | ')})`);
  }
});

/**
 * Pictures of a ball that turns under Play, in which a front goes by the far point: with what the exposure takes of it, a part of a rung to each of its slices (clocks-exposure.js), as every moving picture has it. [ball, zoom, the time, how the ball stands]
 * (Found in a sweep of 18,000: in one of a thousand on the stereographic map such a slice lay over all of the window, where the piece of the band that it is of is far beside that. Until then the fronts of these tests had stood)
 */
const SMEARED = [['224', 1, 3.41903, -0.580541, -0.525813, -0.621686, -0.573629, -0.277754, 0.770586, -0.57786, 0.803974, -0.140374], ['2x', 1, 0.10237, -0.563805, -0.383698, -0.731368, -0.711228, -0.224604, 0.666114, -0.419855, 0.895728, -0.146264], ['432', 0.4, 2.76903, -0.457948, -0.151458, -0.875982, -0.877796, -0.078766, 0.472515, -0.140563, 0.98532, -0.096879]];
test('a front that an exposure smears lies on its scroll, by the far point as well: no slice of it is laid over the window', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const expo = { open: 1 / 60, dPhi: 1 / 360, soft: 0.6, nSlices: 9 }, any = (f) => (...a) => Math.min(1, f(...a));
  for (const [name, zoom, t, ...V] of SMEARED) for (const byMesh of [false, true]) {
    const ball = ballOf(name), pic = ball.lay('stereo', V, { byMesh, zoom, t, expo }), r = apart({ G: pic.G, at: any(pic.at) }, any(ball.truth(V, false, t)), 200);
    assert.ok(r.n > 120 && r.off === 0, `${name} at ${zoom}, by the ${byMesh ? 'mesh' : 'canvas'}: ${r.off} of ${r.n} places have ink where the ball has none, or none where it has some (${r.where.slice(0, 4).join(' | ')})`);
  }
});

test('as the ball is turned a fifth of a degree a picture, no scroll goes out or comes in at a stroke', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const spots = Array.from({ length: 160 }, (_, i) => [((i * 0.7548776662) % 1) * W, ((i * 0.5698402910) % 1) * H]);
  // (the middle of a scroll comes to the far point, and by the distance from there, in degrees, at which the chart tells of no place for it any more)
  for (const [map, zoom, from] of [['stereo', 0.35, 2.4], ['lambert', 1, 6.3]]) for (const name of ['222', '432']) for (const byMesh of [false, true]) {
    const ball = ballOf(name), q = unit(ball.set.q), side = unit(cross(q, [0.3, -0.5, 0.8])); let was = null, most = 0, drawn = null;
    for (let k = 0; k < 7; k++) {
      const a = (from - 0.2 * k) * Math.PI / 180, pic = ball.lay(map, withFar(q.map((v, i) => Math.cos(a) * v + Math.sin(a) * side[i]), 1), { byMesh, still: true, zoom }), now = spots.map((p) => pic.at(...p));
      assert.equal(pic.drawn, drawn ?? pic.drawn, `${name}, ${map}, by the ${byMesh ? 'mesh' : 'canvas'}, ${(from - 0.2 * k).toFixed(1)} degrees from the far point: ${pic.drawn} scrolls are drawn, and ${drawn} were in the picture before`);
      if (was) most = Math.max(most, now.filter((v, i) => v !== was[i]).length);
      was = now; drawn = pic.drawn;
    }
    assert.ok(most < 5, `${name}, ${map}, by the ${byMesh ? 'mesh' : 'canvas'}: from a picture to the next ${most} of 160 places change their ink`);
  }
});

test('the scroll that is told as the nearest to a place inside of one is that one, on every map of a ball', () => {
  for (const map of [...MAPS, 'globe', 'projdisc']) for (const name of ['222', '33', '532']) {
    const { set, copies, discOf } = ballOf(name), disc = discOf(map), C = carrier(disc, 'S'); let n = 0, other = 0;
    placesOf(set).slice(0, 12).forEach((q, k) => {
      const V = withFar(q, k), look = { set, C, disc, T: V, side: W, t: null }, middle = [0, 0, 0, 0];
      for (let i = 0; i < 30; i++) {
        const x = W * ((i * 0.7548776662 + 0.1 * k) % 1), y = H * ((i * 0.5698402910 + 0.1 * k) % 1), p = disc.toPoint(x, y)?.p, on = p && turnBack(V, p); if (!on || !clockAt(set, tcLocate, on, T0).inside) continue;
        const { g } = tcLocate(set.tc, on), said = nearestScroll(look, copies, x, y);
        // (the one that the place lies in, by where its middle is)
        if (C.put(V, [0, 1, 2].map((r) => g[3 * r] * set.q[0] + g[3 * r + 1] * set.q[1] + g[3 * r + 2] * set.q[2]), middle) !== 1) continue;
        n++; if (!said || !(Math.hypot(said.x - middle[0], said.y - middle[1]) < 1)) other++;
      }
    });
    assert.ok(n > 15 && other === 0, `${name}, ${map}: at ${other} of ${n} places another scroll`);
  }
});

/** What Draw lays, by the canvas or by the chip, of what `lay(ink, PM)` draws on such a map whose copy stands as PM has it: the round dots, those that a stroke is made of among them, [x, y, r]. */
function dotsOf(map, PM, zoom, byChip, lay) {
  const G = sphereChartGeom(map, W, H, [0, 0], zoom), disc = { kind: 'S', zoom, sphereChart: map, sphereGeom: () => G }, ink = createDrawInk(), dots = [], tris = [];
  const own = { fill: (path) => { for (const row of path.rows) if (row.round) { const xs = row.map((p) => p[0]), ys = row.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; dots.push([(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2]); } else tris.push(row); }, stroke(path) { for (const [x, y] of path.rows.flat()) dots.push([x, y, 0.5 * this.lineWidth]); }, lineWidth: 1 };
  const sink = byChip ? { group: () => ({ cap: (x, y, u, v, r) => dots.push([u, v, r]), line: noop, tri: (...a) => tris.push([[a[0], a[1]], [a[2], a[3]], [a[4], a[5]]]) }), flush: noop } : null;
  ink.begin({ W, H, C: carrier(disc, 'S'), kind: 'S' }, 0.1, 0.5, sink);
  lay(ink, PM); ink.flush(own);
  return { G, dots, tris };
}
test('a ball of a drawing goes over the far point with nothing of it on the picture, and so does a wide stroke: it does not lie over the window on the stereographic map, and on the equal-area disc it gets small by the rim', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const q = unit([0.3, -0.5, 0.7]), side = unit(cross(q, [0, 0, 1])), r = 0.06, wayTo = (a) => q.map((v, i) => Math.cos(a) * v + Math.sin(a) * side[i]), stroke = Array.from({ length: 9 }, (_, i) => wayTo(0.03 * (i - 4))).flat();
  for (const byChip of [false, true]) for (const zoom of [0.35, 1, 3]) {
    let last = null;
    for (let k = -60; k <= 60; k++) {
      // (its middle a fifth of a degree nearer, or farther, with every picture; laid as one that stands, as one that flies, among the balls of several copies, and as the end of a wide stroke)
      const a = k * 0.2 * Math.PI / 180, PM = withFar(wayTo(a)), flown = (ink) => ink.dots([{ PM }], q, wayTo(0.01), 0.01, r, '#fff', 1, [1]);
      for (const lay of [(ink) => ink.dot(PM, q, null, r, '#fff', 1), flown, (ink) => ink.line(PM, 300, stroke, 0.1, '#fff', 1)]) for (const [x, y, px] of dotsOf('stereo', PM, zoom, byChip, lay).dots) assert.ok(Math.hypot(Math.max(0, Math.abs(x - W / 2) - W / 2), Math.max(0, Math.abs(y - H / 2) - H / 2)) > px, `stereo at ${zoom}, ${(0.2 * k).toFixed(1)} degrees from the far point: ${px.toFixed(0)} px of ink at ${x.toFixed(0)}, ${y.toFixed(0)}`);
      const { G, dots } = dotsOf('lambert', PM, zoom, byChip, (ink) => ink.dot(PM, q, null, r, '#fff', 1)), px = dots[0]?.[2];
      assert.ok(px >= 0 && px <= Math.max(0.61, 1.01 * G.Rpx * Math.sin(Math.abs(a) / 2)) && Math.abs(px - (last ?? px)) < 0.02 * G.Rpx, `the disc at ${zoom}, ${(0.2 * k).toFixed(1)} degrees: ${px} px, and ${last} before`);
      last = px;
    }
  }
  // (away from there it is laid as ever: where its middle is, as large as the map has a length there)
  for (const map of MAPS) { const PM = withFar(wayTo(1.4)), { G, dots: [[x, y, px]] } = dotsOf(map, PM, 1, false, (ink) => ink.dot(PM, q, null, r, '#fff', 1)), o = [0, 0, 0, 0]; carrier({ kind: 'S', sphereChart: map, sphereGeom: () => G }, 'S').put(PM, q, o); assert.ok(Math.abs(x - o[0]) + Math.abs(y - o[1]) + Math.abs(px - r * o[2]) < 1e-3, map); }
  // (and by the far point a ball as large as one may be is the circle that the map has of it, from the one end of it to the other on the way out)
  for (const far of [0.6, 0.8, 1.2]) for (const byChip of [false, true]) {
    const PM = withFar(wayTo(far)), { G, dots: [[x, y, px]] } = dotsOf('stereo', PM, 1, byChip, (ink) => ink.dot(PM, q, null, 0.5, '#fff', 1)), out = Math.hypot(x - G.cx, y - G.cy), [near, end] = [far + 0.5, far - 0.5].map((d) => G.S / Math.tan(0.5 * d));
    assert.ok(Math.abs(out - px - near) < 0.01 * G.S && Math.abs(out + px - end) < 0.01 * end, `a ball of 0.5 at ${far} from there: from ${(out - px).toFixed(0)} to ${(out + px).toFixed(0)} px, and the map has it from ${near.toFixed(0)} to ${end.toFixed(0)}`);
  }
  // (nor does the way that a spoke went, with that point inside of it, fill the picture: on the disc it is a line of ink along the rim)
  const wedge = [[0.1, 0.1], [0.1, -0.1], [-0.1, -0.1], [-0.1, 0.1]].map(([u, v]) => unit([u, v, 1])), spots = Array.from({ length: 80 }, (_, i) => [W / 2 + 330 * Math.sqrt(i / 80) * Math.cos(2.4 * i), H / 2 + 330 * Math.sqrt(i / 80) * Math.sin(2.4 * i)]);
  for (const map of MAPS) for (const byChip of [false, true]) { const over = (far) => { const PM = withFar(far), { tris } = dotsOf(map, PM, 1, byChip, (ink) => ink.wedge(PM, ...wedge, '#fff', 1)); return spots.filter(([x, y]) => tris.some((row) => isIn([row], x, y))).length; }; assert.deepEqual([over([0, 0, 1]) > 0, over([0, 0, -1]) > 0], [false, true], `${map}: a wedge over the far point, and one over the near one`); }
});

test('the way that a spoke went in a picture lies on the map where the ball has it, however long the spoke is, and wherever by it or in it the far point stands: none of it over the window', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const hub = unit([0.2, -0.4, 0.8]), u = unit(cross(hub, [0, 0, 1])), v = cross(hub, u), on = (far, a) => hub.map((x, i) => Math.cos(far) * x + Math.sin(far) * (Math.cos(a) * u[i] + Math.sin(a) * v[i])), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const holds = ([a, b, c], p) => { const s = Math.sign(dot(cross(a, b), c)); return s * dot(cross(a, b), p) >= 0 && s * dot(cross(b, c), p) >= 0 && s * dot(cross(c, a), p) >= 0; };
  for (const [map, zoom, most] of [['stereo', 1, 0.05], ['stereo', 0.35, 0.09], ['lambert', 1, 0.15]]) for (const byChip of [false, true]) {
    let n = 0, off = 0; const G = sphereChartGeom(map, W, H, [0, 0], zoom), back = (x, y) => unprojectSphere(G, x, y)?.p;
    for (let k = 0; k < 60; k++) {
      // (a wheel as wide as he may draw one, that turns fast; the far point anywhere from its middle to a little beyond its rim, in the wedge and to either side of it)
      const long = [0.25, 0.5, 0.7, 0.9][k % 4], sweep = [0.08, 0.3, 0.5][k % 3], [b, c, d] = [0, 0.5, 1].map((f) => on(long, f * sweep)), PM = withFar(on(1.15 * long * ((k * 0.618034) % 1), sweep * (1.6 * ((k * 0.7548777) % 1) - 0.3)), k), { tris } = dotsOf(map, PM, zoom, byChip, (ink) => ink.wedge(PM, hub, b, c, d, '#fff', 1));
      const is = (p) => holds([hub, b, c], p) || holds([hub, c, d], p), at = (x, y) => { const p = back(x, y); return p && is(turnBack(PM, p)); }; let here = 0, bad = 0;
      for (let i = 0; i < 160; i++) { const x = W * ((i * 0.7548776662) % 1), y = H * ((i * 0.5698402910) % 1), want = at(x, y); if (want === undefined || want === null || [[4, 0], [-4, 0], [0, 4], [0, -4]].some(([a, b]) => at(x + a, y + b) !== want)) continue; here++; if (tris.some((row) => isIn([row], x, y)) !== want) bad++; }
      n += here; off += bad; assert.ok(bad <= most * here, `${map} at ${zoom}, by the ${byChip ? 'chip' : 'canvas'}, a spoke of ${long} that went ${sweep}, the ${k}th: ${bad} of ${here} places are not as the ball has them`);
    }
    assert.ok(n > 3000 && off < 0.005 * n, `${map} at ${zoom}, by the ${byChip ? 'chip' : 'canvas'}: ${off} of ${n} places`);
  }
});
