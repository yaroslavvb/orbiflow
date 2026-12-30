// What a step of a slider works out, function by function, beside what it was until Wed 30 Dec 2026 (_step-as-it-was.js): on thousands of drawn cases the answer is the same to the last bit. A hand on the Twist of a cut of 2222 had 19 to 25
// pictures a second on his phone (Wed 23 Dec 2026, 17:18), for each step makes the surface's shape, its print's stones, the figure's places and the names on it anew. What a mend saves is counted, never timed: here, and for a picture of the
// whole page in slider-work.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as was from './_step-as-it-was.js';
import { buildHypFillMeshData, hypOutwardPt } from '../src/chain-gl-geom.js';
import { createBodyFigure } from '../src/body-figure.js';
import { placesOf } from '../src/body-map.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { neighboursFlat } from '../src/flat.js';
import { tx } from '../src/hyp.js';
import { cutsOf, doCut, featuresOf, makeModel, refresh, setLen, setTw } from '../src/model.js';
import { collars, OVERLAP } from '../src/pattern.js';
import { nearCopies } from '../src/printed-near.js';
import { printOf } from '../src/prints.js';
import { skinPrint } from '../src/skin-print.js';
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
    for (const stones of Object.values(printOf(m, starts, 'pebbles'))) for (const poly of stones || []) if (poly?.length) same(sig, poly, rnd() < 0.2 ? { within: 0.002 } : undefined);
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

test('the collars of a pillow are the ones that they were, at every Length and Twist, and a step looks at a few hundred copies of its cone points for them and not at a hundred thousand', () => {
  const rnd = drawn(2), m = makeModel('2222'), { hypot } = Math;
  let asked = 0, most = 0, before = 0;
  const counted = (f) => { asked = 0; Math.hypot = (...v) => { asked++; return hypot(...v); }; try { return f(); } finally { Math.hypot = hypot; } };
  for (let k = 0; k < 144; k++) {
    Object.assign(m.st, { vis: 1, len: k % 10 ? 0.8 + 4.2 * rnd() : [0.8, 2, 5][k % 3], tw: k % 4 ? rnd() - 0.5 : [0, 0.5, -0.5, 0.25][k % 16 >> 2] });
    const f = k % 4, r = 0.3 + 15 * rnd(), overlap = [undefined, 1, 0.85][k % 3], starts = k % 2 ? [rnd(), rnd(), rnd(), rnd()] : null, print = { make: (info) => ({ ...info, at: [0, 7, 30].map((i) => info.pt(i, info.rs[i])), round: info.round(info.rs) }), ...(k % 3 === 1 ? { own: 1, raw: true } : k % 3 ? { own: 0.85 } : null) };
    assert.deepEqual(neighboursFlat(m.st, f, r), was.neighboursFlat(m.st, f, r));
    for (const opts of [{}, print]) {
      const had = counted(() => was.collarsE(m, overlap ?? OVERLAP, starts, opts)), then = asked, got = counted(() => collars(m, overlap, starts, opts)), plain = (list) => list.map((x) => (Array.isArray(x) ? { points: [...x], room: x.room } : { ...x, gap: x.gap(1), reach: x.reach(1), pt: x.pt(3, 0.5) }));
      assert.deepEqual(plain(got), plain(had), `${m.st.len} long, turned ${m.st.tw}`);
      most = Math.max(most, asked); before = Math.max(before, then);
    }
  }
  assert.ok(before > 100000 && most < 3000, `${most} places at the most, and ${before} before`);
});
