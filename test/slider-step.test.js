// What a step of a slider works out, function by function, beside what it was until Wed 30 Dec 2026 (_step-as-it-was.js): on thousands of drawn cases the answer is the same to the last bit. A hand on the Twist of a cut of 2222 had 19 to 25
// pictures a second on his phone (Wed 23 Dec 2026, 17:18), for each step makes the surface's shape, its print's stones, the figure's places and the names on it anew. What a mend saves is counted, never timed: here, and for a picture of the
// whole page in slider-work.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as was from './_step-as-it-was.js';
import { buildHypFillMeshData, buildStripData, hypOutwardPt } from '../src/chain-gl-geom.js';
import { createBodyFigure } from '../src/body-figure.js';
import { placesOf } from '../src/body-map.js';
import { collarsEuclid } from '../src/euclid-collars.js';
import { frameE, modelOfEuclid } from '../src/euclid-model.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { move, neighboursFlat, sceneFlat, stepsOf } from '../src/flat.js';
import { extrudeCurve } from '../src/gl3-mesh.js';
import { mul, rot, tx } from '../src/hyp.js';
import { cutsOf, doCut, featuresOf, makeModel, refresh, setLen, setTw } from '../src/model.js';
import { collars, OVERLAP } from '../src/pattern.js';
import { createPageReport } from '../src/page-report.js';
import { nearCopies, reachesPast, reachOf } from '../src/printed-near.js';
import { printOf } from '../src/prints.js';
import { skinPrint } from '../src/skin-print.js';
import { wornShape } from '../src/skin-sheet.js';
import { curveOf, subdivideH2 } from '../src/smooth.js';
import { tcPillowMark } from '../src/tc-kernel.js';
import { TileSet } from '../src/tile-set.js';
import { hiddenBehind } from '../src/vendor/zipper/render3d-mesh.js';

/** Numbers between 0 and 1, the same in every run. */
const drawn = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
/** Where two rows of numbers part, bit for bit; '' where they do not. */
function partsAt(a, b) {
  if (a?.constructor !== b?.constructor || a.length !== b.length) return `a ${a?.constructor.name} of ${a?.length} beside a ${b?.constructor.name} of ${b?.length}`;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `at ${i} of ${a.length}: ${a[i]} and ${b[i]}`;
  return '';
}
/** The surface with one of its cuts to slide: its own, or one about its first two ends. */
function cutSurface(sig) {
  const m = makeModel(sig);
  if (!cutsOf(m).length) { const [a, b] = featuresOf(m).map((x) => x.end); doCut(m, a, b); refresh(m); }
  return m;
}
/** A slider of one of its cuts, or both, is somewhere else. */
function slid(m, rnd) {
  const all = cutsOf(m), { id, tw } = all[Math.floor(rnd() * all.length)], which = rnd();
  if (which < 0.7) setLen(m, id, 0.6 + 6.4 * rnd() ** 1.5, false);
  if (which > 0.4 && tw !== undefined) setTw(m, id, rnd() - 0.5);
  return refresh(m);
}

test('the mesh of a stone is the one that it was, closed or a strip, for every picture and for a nearer one', () => {
  const rnd = drawn(7), place = (r, phi) => [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)];
  let round = 0, strips = 0;
  const same = (what, poly, finer) => { const a = was.buildHypFillMeshData(poly, finer), b = buildHypFillMeshData(poly, finer); assert.equal(b.vertCount, a.vertCount, what); assert.equal(partsAt(a.data, b.data), '', what); if (poly.half > 0) strips++; else round++; };
  for (const sig of ['5555', '3333', '237', '2223', 'oo', 'ooo', '222i', '33*', '22*22', '*2323', 'ff', 'f*', '33f', 'xxx', 'iii', '*2*3', '4*3', '*i23', '22222']) for (let k = 0; k < 3; k++) {
    const m = makeModel(sig), starts = Object.fromEntries(featuresOf(m).map((x) => [x.key, 6 * rnd() - 3]));
    if (cutsOf(m).length) slid(m, rnd);
    for (const stones of Object.values(printOf(m, starts, 'pebbles'))) for (const poly of stones || []) if (poly?.length) same(sig, poly, rnd() < 0.2 ? { within: [1e-4, 1e-3, 0.002][k] } : undefined);
  }
  // (and outlines that no print has: with one point twice, either way round, not seen from their middle)
  for (let k = 0; k < 900; k++) {
    const n = 3 + Math.floor(40 * rnd()), way = rnd() < 0.5 ? 1 : -1, wild = rnd(), half = rnd() < 0.3 ? Math.max(2, n >> 1) : 0, poly = [];
    for (let i = 0; i < (half ? 2 * half : n); i++) { poly.push(place(rnd() < wild / 2 ? 2.5 * rnd() : 0.3 + 0.6 * rnd(), way * 2 * Math.PI * (i + 0.3 * rnd()) / n)); if (!half && rnd() < 0.08) poly.push(poly.at(-1).slice()); }
    same(`outline ${k}`, Object.assign(poly, { half }));
  }
  assert.ok(round > 700 && strips > 300, `${round} closed ones and ${strips} strips`);
  for (let k = 0; k < 4000; k++) { const p = [0, 1, 2].map(() => place(2 * rnd(), 7 * rnd())); if (k % 40 === 0) p[1] = p[0].slice(); for (const sign of [1, -1]) assert.equal(partsAt(was.hypOutwardPt(...p, sign), hypOutwardPt(...p, sign)), ''); }
});

test('the line of a stone and the fill within it have one curve, and a strand that only begins at the same point has its own', () => {
  const rnd = drawn(13), place = (r, phi) => [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)], ring = Array.from({ length: 24 }, (_, i) => place(0.4 + 0.2 * rnd(), (2 * Math.PI * i) / 24));
  const told = ({ pts, sub, maxDs, maxZ }) => ({ points: pts.map((p) => [...p]), before: pts.prev, after: pts.next, sub, maxDs, maxZ }), curve = curveOf(ring);
  assert.ok(curve.pts.length > 40 && curveOf(ring.slice()) === curve, 'the same points, in another list: made once');
  const open = (more) => Object.assign(ring.slice(), { open: true, ...more }), beyond = { prev: place(0.9, -0.4), next: place(0.8, 6.6) };
  const others = { shorter: ring.slice(0, 15), 'another point': ring.map((p, i) => (i === 7 ? place(1, 2) : p)), 'cut open': open(), 'going on past its ends': open(beyond), 'going on elsewhere': open({ ...beyond, next: place(0.3, 6.6) }) };
  // (each after the closed one, and after the one that goes on)
  for (const [what, like] of Object.entries(others)) for (const before of [ring, others['going on past its ends']]) for (const line of [before, like]) assert.deepEqual(told(curveOf(line)), told(subdivideH2(line)), what);
});

test('the strip of a strand has two corners to each of its points, with the points before and after it, and is cut off square where nothing is told beyond its ends', () => {
  const rnd = drawn(8), spot = () => [4 * rnd() - 2, 4 * rnd() - 2, 1 + rnd()];
  for (let k = 0; k < 600; k++) {
    const poly = Array.from({ length: 2 + Math.floor(90 * rnd()) }, spot), m = poly.length, rows = [];
    if (k % 2) Object.assign(poly, { open: true, ...(k % 4 === 1 ? { prev: spot() } : null), ...(k % 8 > 4 ? { next: spot() } : null) });
    for (let i = 0; i < (poly.open ? m : m + 1); i++) {
      const j = i % m, before = poly.open && j === 0 ? poly.prev : poly[(j + m - 1) % m], after = poly.open && j === m - 1 ? poly.next : poly[(j + 1) % m];
      for (const side of [-1, 1]) rows.push(...(before ?? poly[0]), ...poly[j], ...(after ?? poly[m - 1]), side, before ? (after ? 0 : 1) : -1, 0);
    }
    const { data, vertCount } = buildStripData(poly);
    assert.equal(partsAt(Float32Array.from(rows), data), '', `strand ${k}`);
    assert.equal(vertCount, rows.length / 12);
  }
});

test('the figure under the scissors has each of its points where it had it, and each triangle read off the copy that it was read off', () => {
  const rnd = drawn(11);
  let steps = 0, runs = 0;
  for (const sig of ['5555', 'oo', '222i', '22*22', '33f', '*2323']) {
    const m = cutSurface(sig), figure = createBodyFigure(m);
    for (let k = 0; k < 6; k++) {
      slid(m, rnd);
      const shape = figure.record(m), mesh = shape.mesh.at(1), { cut } = figure, own = { ...cut, kept: undefined }, handed = k % 3 === 2;
      const old = was.placesOf(own, m, { uv: new Float32Array(2 * cut.n) });
      assert.equal(partsAt(old.uv, mesh.uv), '', `${sig}: the places in the disc`);
      assert.equal(partsAt(old.home, shape.home), '', `${sig}: the way home`);
      assert.equal(partsAt(was.placesOf(own, m, { places: new Float64Array(3 * cut.n), whole: true }).places, placesOf(cut, m, { places: new Float64Array(3 * cut.n), whole: true }).places), '', `${sig}: the places in one lift`);
      // (and the same mesh in the parts of a sheet that has none yet, as a shape has it that is not cut)
      const rule = skinPrint(m, 'quotient', { dark: true });
      for (const [lies, ready] of [[mesh, shape.partsOf(rule)], [{ uv: mesh.uv, tri: mesh.tri }, null]]) {
        const a = was.nearCopies(m, rule, lies, shape.home, ready, handed), b = nearCopies(m, rule, lies, shape.home, ready, handed);
        assert.equal(partsAt(a.tri, b.tri), '', `${sig}: the triangles, run by run`);
        assert.equal(partsAt(a.places, b.places), '', sig);
        assert.deepEqual(b.parts, a.parts, sig);
        assert.equal(b.reach, a.reach, `${sig}: how far they reach`);
        runs += b.parts.length; steps++;
      }
    }
  }
  assert.ok(steps === 72 && runs > 600, `${runs} runs of triangles in ${steps} steps`);
});

test('whether a place of the figure lies farther than so far is what the farthest of them says', () => {
  const rnd = drawn(12);
  let past = 0;
  for (let k = 0; k < 3000; k++) {
    const uv = Float32Array.from({ length: 2 * Math.floor(40 * rnd()) }, () => 0.69 * (2 * rnd() - 1)), M = tx(3 * rnd() - 1.5), far = reachOf({ uv }, M), reach = k % 5 ? 3 * rnd() : far - 0.05;
    const is = reachesPast({ uv }, M, reach, 0.05);
    assert.equal(is, reach < far - 0.05);
    if (is) past++;
  }
  assert.ok(past > 500 && past < 2500, `${past}`);
});

test('of two copies that show a triangle equally near the first is taken, as it was: the pillow of 3333 with no Twist, seen from a point that its symmetries leave alone', () => {
  const m = cutSurface('3333'), figure = createBodyFigure(m);
  for (const at of [[0, 0], [0.4, 0]]) {
    setTw(m, cutsOf(m)[0].id, 0); m.st.view = tx(at[0]); refresh(m);
    const shape = figure.record(m), mesh = shape.mesh.at(1), rule = skinPrint(m, 'quotient', { dark: true }), ready = shape.partsOf(rule), a = was.nearCopies(m, rule, mesh, shape.home, ready), b = nearCopies(m, rule, mesh, shape.home, ready);
    assert.equal(partsAt(a.tri, b.tri), ''); assert.deepEqual(b.parts, a.parts);
  }
});

test('what the figure hides from the eye is what it hid: a name on it, behind it, beside it, behind the eye', () => {
  const rnd = drawn(5);
  let hid = 0, seen = 0;
  for (let k = 0; k < 400; k++) {
    // a ball of so many small triangles, or a heap of large ones, before an eye that looks at its middle
    const pos = [], tri = [], ball = k % 2 === 0, n = 24;
    if (ball) for (let i = 0; i <= n; i++) for (let j = 0; j < n; j++) { const a = Math.PI * i / n, b = 2 * Math.PI * j / n; pos.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)); if (i < n) { const p = i * n + j, q = i * n + (j + 1) % n; tri.push(p, q, p + n, q, q + n, p + n); } }
    else for (let i = 0; i < 60; i++) { pos.push(3 * rnd() - 1.5, 3 * rnd() - 1.5, 3 * rnd() - 1.5); tri.push(Math.floor(60 * rnd()), Math.floor(60 * rnd()), Math.floor(60 * rnd())); }
    const near = 0.05, far = 20, f = 2.4, away = ball ? 4 : 4 * rnd(), P = [f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far) + (away * (far + near)) / (far - near), away];
    const points = Array.from({ length: Math.floor(12 * rnd()) }, () => [2.6 * rnd() - 1.3, 2.6 * rnd() - 1.3, 2.6 * rnd() - 1.3]), spread = k % 3 ? [0.02 * rnd(), 0.02 * rnd()] : null, more = [pos, pos.length / 3, tri, tri.length / 3, P, points, 0.02 * (k % 2), null, spread];
    if (k % 25 === 0 && points.length) points[0] = [NaN, 0, 0];
    if (k % 20 === 1 && points.length) points.length = 1;
    const now = hiddenBehind(...more);
    assert.deepEqual(now, was.hiddenBehind(...more), `heap ${k}`);
    for (const x of now) if (x) hid++; else seen++;
  }
  assert.ok(hid > 400 && seen > 400, `${hid} hidden, ${seen} seen`);
});

test('the meter reads of the figure what it read: how many pixels one texel of its print covers', () => {
  const rnd = drawn(3), vp = (away, turn) => { const c = Math.cos(turn), s = Math.sin(turn), f = 2.2; return [f * c, 0, s, -s, 0, f, 0, 0, f * s, 0, -c, c, 0, 0, away - 0.1, away]; };
  for (const sig of ['5555', 'oo', '222i', '2222', 'o']) {
    const m = cutSurface(sig), figure = createBodyFigure(m), a = was.createPrintMeter(), b = createPrintMeter();
    let reads = 0;
    for (let k = 0; k < 10; k++) {
      slid(m, rnd);
      const shape = figure.record(m), mesh = shape.mesh.at(1), rule = skinPrint(m, 'quotient', { dark: true }), { view } = m.st, near = m.kind === 'H' && k % 3 ? nearCopies(m, rule, mesh, shape.home, shape.partsOf(rule)) : null, cell = [null, { lens: 2 }, { reach: 3.1 }][k % 3];
      const sample = { vp: vp(5 + 3 * rnd(), 6 * rnd()), corners: mesh.pos, stride: 3, frame: { shape, near, view, cell }, size: 1160, laid: k }, got = b(sample, 1080, 1080);
      assert.deepEqual(got, a(sample, 1080, 1080), `${sig}, step ${k}`);
      if (got) reads++;
    }
    assert.ok(reads > 5, `${sig}: ${reads} readings`);
  }
});

test('the pillow of 2222 has its points where it had them, and its picture the copies that it had, at every Length and Twist; and to list those a step looks at a few hundred copies of its cone points and not at a hundred thousand', () => {
  const rnd = drawn(2), m = makeModel('2222'), { hypot } = Math, counts = { was: 0, is: 0 };
  const counted = (key, f) => { let n = 0; Math.hypot = (...v) => { n++; return hypot(...v); }; try { return f(); } finally { Math.hypot = hypot; counts[key] = Math.max(counts[key], n); } };
  doCut(m, { f: 0 }, { f: 1 }); refresh(m);
  const figure = createBodyFigure(m), mark = tcPillowMark(m.st), { n, Q: of } = figure.cut, square = wornShape(makeModel('2222')).mesh.at(1).pos.length / 3;
  for (let k = 0; k < 144; k++) {
    Object.assign(m.st, { len: k % 10 ? 0.8 + 4.2 * rnd() : [0.8, 2, 5][k % 3], tw: k % 4 ? rnd() - 0.5 : [0, 0.5, -0.5, 0.25][k % 16 >> 2], view: mul(rot(7 * rnd()), move(6 * rnd() - 3, k % 3 ? 6 * rnd() - 3 : 0)) });
    // its points: where the steps have them, about the middle of those that the shape has uncut
    const { w, s, h } = stepsOf(m.st), P = Array.from({ length: n }, (_, i) => { const [a, b, c, d, x, y] = mark, u = a * of[2 * i] + b * of[2 * i + 1] + x, v = c * of[2 * i] + d * of[2 * i + 1] + y; return [u * w + v * s, v * h]; }), found = P.slice(0, square);
    const [mx, my] = [0, 1].map((q) => (Math.min(...found.map((p) => p[q])) + Math.max(...found.map((p) => p[q]))) / 2), uv = Float32Array.from(P.flatMap(([x, y]) => [x - mx, y - my])), shape = figure.record(refresh(m));
    assert.equal(partsAt(uv, shape.mesh.at(1).uv), '');
    assert.deepEqual([shape.home[2], shape.home[5], shape.wide], [mx, my, Math.max(...Array.from({ length: n }, (_, i) => hypot(uv[2 * i], uv[2 * i + 1])))]);
    // its picture, and the collars of its cone points
    const f = k % 4, r = 0.3 + 15 * rnd(), overlap = [undefined, 1, 0.85][k % 3], starts = k % 2 ? [rnd(), rnd(), rnd(), rnd()] : null, print = { make: (info) => ({ ...info, at: [0, 7, 30].map((i) => info.pt(i, info.rs[i])), round: info.round(info.rs) }), ...(k % 3 === 1 ? { own: 1, raw: true } : k % 3 ? { own: 0.85 } : null) };
    assert.deepEqual(neighboursFlat(m.st, f, r), was.neighboursFlat(m.st, f, r));
    const look = k % 2 ? { coneR: 3 + rnd(), at: [rnd(), -rnd()], reach: 2 * rnd() } : null;
    assert.deepEqual(counted('is', () => sceneFlat(m.st, 2 + 3 * rnd(), look)).cones.length > 0, true);
    for (const R of [1.5, 4.2]) assert.deepEqual(sceneFlat(m.st, R, look), was.sceneFlat(m.st, R, look));
    const plain = (list) => list.map((x) => (Array.isArray(x) ? { points: [...x], room: x.room } : { ...x, gap: x.gap(1), reach: x.reach(1), pt: x.pt(3, 0.5) }));
    for (const opts of [{}, print]) assert.deepEqual(plain(counted('is', () => collars(m, overlap, starts, opts))), plain(counted('was', () => was.collarsE(m, overlap ?? OVERLAP, starts, opts))), `${m.st.len} long, turned ${m.st.tw}`);
  }
  assert.ok(counts.was > 100000 && counts.is < 3000, `${counts.is} places at the most, and ${counts.was} before`);
});

test('the cells of the other flat surfaces are the ones that they were: how far a ray goes from a feature among all that lies round it, and the walls of a cell that is a polygon', () => {
  const rnd = drawn(9), OWNS = [[1, 1], [0.84, 1.08], [0.85, 0.85]];
  let rays = 0, walls = 0;
  for (const sig of ['22*', '22x', 'xx', '**', '*x', '*2222', '2*22', 'o', '442', '*632', '3*3', '*ii', '2*i']) for (let k = 0; k < 5; k++) {
    const m = makeModel(sig), [own, overlap] = OWNS[k % 3], hold = Math.min(own, overlap);
    if (cutsOf(m).length) slid(m, rnd);
    const e = modelOfEuclid(m.st), far = e.frieze ? 3 * e.L : 3.5 * Math.max(Math.hypot(...e.v1), Math.hypot(...e.v2));
    // (raw: a cell as it is measured, its corners as they are)
    collarsEuclid(m.st, overlap, null, { own, raw: true, make: (info) => {
      const f = e.features.findIndex((x) => x.key === info.key), kind = e.features[f].siteKind, site = (kind === 'point' ? e.pointSites : e.bandSites).find((x) => x.f === f), round = was.gatherNeighbors(e, frameE(site.x, site.y, site.ang, site.flip), f, kind, far);
      if (kind === 'point' && !round.lines.length && round.pts.length >= 3) {
        const poly = was.voronoiPolyE(round.pts, hold, overlap, Math.max(5, far)), n = info.n;
        for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, dx = Math.cos(a), dy = Math.sin(a); let best = 5; for (let q = 0; q < poly.length; q++) { const p = poly[q], r = poly[(q + 1) % poly.length], ex = r[0] - p[0], ey = r[1] - p[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-14) continue; const t = (p[0] * ey - p[1] * ex) / den, u = (p[0] * dy - p[1] * dx) / den; if (t > 0 && u >= -1e-7 && u <= 1 + 1e-7 && t < best) best = t; } assert.equal(info.rs[i], best, `${sig}: the wall ${i} of ${info.key}`); }
        walls++;
      } else {
        const n = info.n, span = site.span, at = (i) => (kind === 'point' ? was.rayDistance(0, 0, Math.cos((2 * Math.PI / n) * i), Math.sin((2 * Math.PI / n) * i), round.pts, round.lines) : was.rayDistance(-0.5 * span + i * (span / n), 0, 0, 1, round.pts, round.lines));
        for (let i = 0; i < n; i++) { const [a, b] = at(i); assert.equal(info.rs[i], Math.min(hold * a, overlap * b), `${sig}: the ray ${i} of ${info.key}`); }
        rays += n;
      }
      return Object.assign([], { rs: info.rs });
    } });
  }
  assert.ok(rays > 5000 && walls > 15, `${rays} rays and ${walls} polygons`);
});

test('what lies round a feature is put in order for rays alone: a cell that is a polygon, as on the torus and on 442, asks for none', () => {
  const { from } = Float64Array, made = (sig, len) => {
    let rows = 0;
    Float64Array.from = (...of) => { rows++; return from.apply(Float64Array, of); };
    try { assert.ok(collarsEuclid({ ...makeModel(sig).st, len }).some((c) => c?.length)); return rows; } finally { Float64Array.from = from; }
  };
  assert.deepEqual([made('o', 1.71), made('442', 1.72), made('632', 1.73)], [0, 0, 0]);
  assert.ok(made('22*', 1.71) >= 2);
});

test('a rail of the figure is laid as it was, and goes into the mesh point by point through one list', () => {
  const rnd = drawn(4), laid = (way, r, pts) => { const V = [], T = []; let much = 0; way({ put: (p, n, c, t, kind) => { V.push(p[0], p[1], p[2], n[0], n[1], n[2], ...c, t, kind); return V.length / 12 - 1; }, tri: (...t) => T.push(...t), room: (v, t) => { much += v + t; }, pn: () => V.length / 12 }, pts, r % 2 === 0, r % 3 ? 0.03 : pts.map((_, i) => 0.02 + 0.001 * i), [0.1, 0.2, 0.3], [6, 8, 12][r % 3], r % 4 ? null : pts.map((_, i) => i / pts.length)); return [V, T, much]; };
  for (let r = 0; r < 1200; r++) {
    // (some with a point twice, some that turn back on themselves, some all in one line)
    const pts = Array.from({ length: 1 + Math.floor(30 * rnd()) }, (_, i) => [Math.cos(i / 5) + 0.2 * rnd(), r % 7 ? Math.sin(i / 4) : 0, r % 5 ? 0.3 * rnd() : 0]);
    for (let i = 1; i < pts.length; i++) if (rnd() < 0.1) pts[i] = pts[i - 1].slice(); else if (rnd() < 0.05 && i > 1) pts[i] = pts[i - 2].slice();
    const a = laid(was.extrudeCurve, r, pts), b = laid(extrudeCurve, r, pts);
    for (const q of [0, 1]) assert.equal(partsAt(a[q], b[q]), '', `rail ${r}`);
    assert.equal(a[2], b[2]);
  }
});

test('a set of tiles that is first asked whether it knows one, and then told it, is the set that is told it at once', () => {
  const rnd = drawn(6), a = new TileSet(64), b = new TileSet(64);
  let news = 0;
  for (let round = 0; round < 3; round++) {
    a.clear(); b.clear();
    const seen = [];
    for (let k = 0; k < 4000; k++) {
      const again = seen.length && rnd() < 0.5 ? seen[Math.floor(rnd() * seen.length)] : null, r = 9 * rnd(), phi = 7 * rnd(), at = again ?? [k % 5, k % 2, Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)], near = TileSet.slack(at[4]);
      const is = a.addXYZ(...at, near), known = b.isKnown(...at, near);
      assert.equal(known, !is);
      if (!known) { b.addAsked(); seen.push(at); news++; }
      assert.equal(b.n, a.n);
    }
    assert.equal(b.isKnown(0, 0, NaN, 0, 1), true, 'what is no place is not to be put there');
  }
  assert.ok(news > 4000);
});

test('an event of the hand asks for the box of the Pattern, whose canvases take their new size when somebody asks: what Unfold draws as it opens goes by that', () => {
  const asked = [], ui = { unfoldOpen: false, zipOpen: undefined }, page = createPageReport({ page: { layout: {} }, getDisc: () => ({ rect: () => { asked.push('the box'); ui.unfoldOpen = true; } }) }, {}, { getUiFlags: () => { asked.push('the sheets'); return { ...ui }; } });
  assert.deepEqual(page.getOpenNow(), { unfoldOpen: true, zipOpen: false });
  assert.deepEqual(asked, ['the box', 'the sheets'], 'and first, as the whole state of the page has it');
});
