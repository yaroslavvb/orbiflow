// Unfold on a surface of the sphere (his note of Thu 10 Dec 2026: "Try to implement unfolding functionality for some
// other shapes in the catalog"). src/unfold-sph.js makes the scene (a kaleidoscope's cell of the sphere doubled along
// its glued sides, opened on a globe) in the shape of unfold-hyp.js's, and unfold.js plays it. These tests hold the
// key, the geometry (the tile, the fold, the copies), the scene's shape, the first leg from the page's own figure,
// and the eye, in node; tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import { UNFOLD_IDS, canUnfold, buildUnfold, mapUnfold, tilingOf, mapTiling, tilingLines, tilingMarkers, layoutOf, stateWithLead, wordsAt } from '../src/unfold.js';
import { unfoldLines, unfoldPoints, unfoldMarkers, paperOf, pageLook } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf } from '../src/unfold-first-leg.js';
import { frameFor, frameOverPattern } from '../src/unfold-eye.js';
import { hypUnfoldKey, canUnfoldHyp } from '../src/unfold-hyp.js';
import { SPH, sphUnfoldKey, canUnfoldSph, buildUnfoldSph, sphWorld, sphPlan, sphErrors, rotCircle, rot3, motionOf } from '../src/unfold-sph.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { homeAxes, DOME_TIP } from '../src/round-plate.js';
import { FAMOUS } from '../src/famous-data.js';
import { crosscapPoint } from '../src/gl3-mesh.js';

const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const ROOM = 1.16, PI = Math.PI;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const modelOf = (s) => makeModel(parseSignature(s));
const keyOf = (s) => sphUnfoldKey(sigOf(modelOf(s)));
const scenes = new Map(), figures = new Map(), places = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
/** The page's own figure of a surface as the Surface shows it, and its features: what page.js hands the view. */
const figureOf = (s) => {
  if (!figures.has(s)) {
    const m = modelOf(s), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    figures.set(s, { pose: pose(build(view), view), feats: featuresOf(m) });
  }
  return figures.get(s);
};
const placeOf = (s) => { if (!places.has(s)) places.set(s, placeOnFigure(sceneOf(s), figureOf(s))); return places.get(s); };
/** The area of the triangle a, b, c of the unit sphere, with its sign: positive when a, b, c go counter-clockwise seen from outside. */
const sphArea = (a, b, c) => 2 * Math.atan2(a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]),
  1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + b[0] * c[0] + b[1] * c[1] + b[2] * c[2] + c[0] * a[0] + c[1] * a[1] + c[2] * a[2]);
const det3 = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
/** How far a point of the picture is from the globe's middle (the globe: the unit sphere about (0, 0, −1)). */
const fromGlobe = (p, o = 0) => Math.hypot(p[o], p[o + 1], p[o + 2] + 1);

/** A pillow: every side of the cell glued. A kaleidoscope: none. A pouch: a cone point inside one mirror. */
const PILLOWS = ['532', '432', '332', '222', '225', '22', '33', '77'], KALEIDOSCOPES = ['*532', '*432', '*332', '*222', '*226', '*22', '*33', '*'], POUCHES = ['3*2', '2*2', '2*3', '2*', '3*', '5*'];
const ALL = [...PILLOWS, ...KALEIDOSCOPES, ...POUCHES];
const CAPS = [...FAMOUS.entries.filter((e) => e.cat === 'spherical' && e.ascii.endsWith('x')).map((e) => e.ascii), '5x', '(12)x', '(60)x'];
/** The order of the group: how many tiles cover the globe. */
const ORDER = { 532: 60, 432: 24, 332: 12, 222: 4, 225: 10, 22: 2, 33: 3, 77: 7, '*532': 120, '*432': 48, '*332': 24, '*222': 8, '*226': 24, '*22': 4, '*33': 6, '*': 2, '3*2': 24, '2*2': 8, '2*3': 12, '2*': 4, '3*': 6, '5*': 10 };

for (const s of CAPS) ORDER[s] = 2 * (modelOf(s).st.orders[0] || 1);

test('the key: doubled cells and spherical cross-caps have one, by the signature in the page’s own order', () => {
  const want = {
    532: 's:5.3.2', 432: 's:4.3.2', 332: 's:3.3.2', 222: 's:2.2.2', 225: 's:2.2.5', 22: 's:2.2', 33: 's:3.3', 77: 's:7.7',
    '*532': 's:*5.3.2', '*432': 's:*4.3.2', '*332': 's:*3.3.2', '*222': 's:*2.2.2', '*226': 's:*2.2.6', '*22': 's:*2.2', '*33': 's:*3.3', '*': 's:*',
    '3*2': 's:3*2', '2*2': 's:2*2', '2*3': 's:2*3', '2*': 's:2*', '3*': 's:3*', '5*': 's:5*',
  };
  for (const s of CAPS) want[s] = 's:' + s.replace(/[()]/g, '');
  for (const [s, key] of Object.entries(want)) {
    assert.equal(modelOf(s).kind, 'S', `${s} is the page's sphere`);
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldSph(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    assert.equal(sphErrors.get(key), undefined, `${key}: made without an error`);
  }
  // no key: the bare sphere, or a surface the sphere does not hold
  for (const s of ['1', '22x', 'xx', '23x', '*x', '23', '3', '*3', '*23']) assert.equal(keyOf(s), null, s);
  // nor a flat surface, a hyperbolic one, one with a handle (the page asks only for a sphere's; the answer is no all the same)
  for (const sig of [
    { orders: [2, 2, 2, 2], handles: 0, mirrors: [] }, { orders: [2, 3, 6], handles: 0, mirrors: [] }, { orders: [2, 3, 7], handles: 0, mirrors: [] },
    { orders: [], handles: 0, mirrors: [[2, 3, 6]] }, { orders: [], handles: 0, mirrors: [[2, 3, 7]] }, { orders: [], handles: 1, mirrors: [] },
    { orders: [2, 3], handles: 0, mirrors: [] }, { orders: [5], handles: 0, mirrors: [[2]] }, { orders: [2, 3, 5], handles: 0, mirrors: [], bad: true },
    { orders: [2, 3, 5], handles: 0, mirrors: [], cross: 1 }, { orders: [], handles: 0, mirrors: [[]], cross: 1 }, { orders: [], handles: 0, mirrors: [[], []] },
    { orders: [], handles: 0, mirrors: [], trivial: true }, { orders: [], handles: 0, mirrors: [] }, { orders: [2, 2, Infinity], handles: 0, mirrors: [] }, null, undefined,
  ]) assert.equal(sphUnfoldKey(sig), null, JSON.stringify(sig));
  // what is no key
  for (const k of ['532', 's:', 's:2.3.6', 's:2.3.7', 's:2..3', 's:1x', 's:xx', 's:2.2x', 's:61x', 's:2.3.5 ', 'S:2.3.5', 's:2.3', 's:5*2', 's:2.3.5*2', 's:1.1', 's:*1.1', 's:2.2.61', 'h:2.3.5', '', null, undefined, 7, 'toString']) {
    assert.equal(canUnfoldSph(k), false, String(k));
    assert.equal(buildUnfoldSph(k), null, String(k));
    assert.equal(canUnfold(k), false, String(k));
  }
  // the hyperbolic key is no sphere's, the sphere's no hyperbolic surface's; the seventeen stay the seventeen
  assert.equal(hypUnfoldKey(sigOf(modelOf('532'))), null);
  assert.equal(sphUnfoldKey(sigOf(modelOf('237'))), null);
  assert.equal(canUnfoldSph('h:2.3.7'), false);
  assert.equal(UNFOLD_IDS.length, 17);
  for (const id of UNFOLD_IDS) { assert.ok(canUnfold(id)); assert.equal(canUnfoldSph(id), false); }
  // the corners go round in the order they are written: 235 written the other way round is the mirror image
  assert.notDeepEqual(sphWorld('s:2.3.5').K.verts, sphWorld('s:5.3.2').K.verts);
});

test('the tile is one of as many as the group has turns and mirrors: its area is the globe\'s over the order, T is its first piece, and every flap hangs on T by a glued side', () => {
  for (const s of ALL) {
    const W = sphWorld(keyOf(s));
    assert.ok(W, s);
    assert.equal(W.order, ORDER[s], `${s}: the order of the group`);
    near(W.area * W.order, 4 * PI, 1e-9, `${s}: the tiles cover the globe once`);
    const glued = W.glued.filter(Boolean).length;
    assert.equal(W.pieces.length, 1 + glued, `${s}: T and a flap across each glued side`);
    assert.equal(W.pieces[0].cell, 0);
    assert.equal(W.pieces[0].parent, -1);
    for (const pc of W.pieces.slice(1)) { assert.equal(pc.parent, 0, `${s}: a flap hangs on T`); assert.ok(W.glued[pc.side], `${s}: by a glued side`); assert.equal(pc.depth, 1); }
    // the tile's middle is T's, at the pole; every vertex of the mesh is on the unit sphere, and inside the tile's rim
    assert.ok(W.mesh.n > 100 && W.mesh.tri.length >= 3 * W.mesh.n * 0.9, `${s}: a mesh`);
    for (let v = 0; v < W.mesh.n; v++) near(Math.hypot(W.mesh.X[3 * v], W.mesh.X[3 * v + 1], W.mesh.X[3 * v + 2]), 1, 1e-12, `${s}: on the sphere`);
    // the mesh covers the tile once: every triangle of it the right way round, and their areas on the sphere the tile's
    let area = 0, turned = 0;
    const X = W.mesh.X, T = W.mesh.tri, at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
    for (let t = 0; t < T.length; t += 3) { const e = sphArea(at(T[t]), at(T[t + 1]), at(T[t + 2])); if (!(e > 0)) turned++; area += e; }
    assert.equal(turned, 0, `${s}: no triangle of the mesh is turned over, or flat`);
    near(area, W.area, 1e-9, `${s}: the mesh covers the tile once`);
    // the rim: a seam's two sides are one class, a mirror has none
    const kinds = new Set(W.lines.rims.map((r) => r.kind));
    assert.equal(kinds.has('zip'), glued > 0, `${s}: seams`);
    assert.equal(kinds.has('mirror'), glued < W.K.k, `${s}: mirrors`);
    assert.equal(W.lines.creases.length > 0, glued > 0, `${s}: creases where it folds`);
  }
});

test('the fold: flat, the tile lies on the globe; its flaps turn about T\'s glued sides, outward, toward the eye; closed, every seam\'s two sides lie on one another', () => {
  for (const s of [...PILLOWS, ...POUCHES]) {
    const sc = sceneOf(s), W = sc.hyp.W;
    assert.equal(sc.group.fold, 'hinge', s);
    assert.ok(sc.duration > 0 && !sc.fold.still, `${s}: it folds`);
    // flat: on the globe, to a hair
    mapUnfold(sc, 0);
    assert.equal(sc.nonFinite, 0);
    let off = 0;
    for (let v = 0; v < sc.n; v++) off = Math.max(off, Math.abs(fromGlobe(sc.pos, 3 * v) - 1));
    assert.ok(off < 1e-6, `${s}: the flat tile is on the globe (${off})`);
    // half way: every point of a flap is outside the globe, nearer the eye than the paper; T has not moved off it
    mapUnfold(sc, 0.5);
    assert.equal(sc.nonFinite, 0);
    let flapIn = 0, flapOut = 0, base = 0;
    for (let v = 0; v < sc.n; v++) {
      const r = fromGlobe(sc.pos, 3 * v);
      if (sc.M.cell[v] === 0) base = Math.max(base, r - 1); else { flapIn = Math.max(flapIn, 1 - r); flapOut = Math.max(flapOut, r - 1); }
    }
    assert.ok(flapIn < 1e-6 && flapOut > 0.02, `${s}: the flaps are off the globe, outside it (${flapIn}, ${flapOut})`);
    assert.ok(base < 1e-6, `${s}: T stays on or inside the globe (${base})`);
    // closed: the two sides of a seam lie on one another (point for point, the one run backward), and T is inside the globe, the flaps outside
    mapUnfold(sc, 1);
    assert.equal(sc.nonFinite, 0);
    const byG = new Map();
    for (const e of sc.edges) if (!e.mirror) { const b = W.lines.rims.find((r) => r.X === e.X); if (!byG.has(b.g)) byG.set(b.g, []); byG.get(b.g).push(e); }
    let seams = 0, worst = 0;
    for (const [g, runs] of byG) {
      const inv = W.G.els[g].inv, other = byG.get(inv);
      assert.ok(other, `${s}: a seam has two sides`);
      // every point of one side has a point of the other where it lies
      for (const e of runs) {
        for (let i = 0; i < e.out.length; i += 3) {
          let d = Infinity;
          for (const o of other) for (let j = 0; j + 3 < o.out.length; j += 3) {
            // (the distance to the segment j, j + 1 of the other side)
            const ax = o.out[j], ay = o.out[j + 1], az = o.out[j + 2], bx = o.out[j + 3] - ax, by = o.out[j + 4] - ay, bz = o.out[j + 5] - az;
            const px = e.out[i] - ax, py = e.out[i + 1] - ay, pz = e.out[i + 2] - az, t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
            d = Math.min(d, Math.hypot(px - t * bx, py - t * by, pz - t * bz));
          }
          worst = Math.max(worst, d);
        }
      }
      seams++;
    }
    assert.ok(seams > 0 && worst < 2e-3 * sc.size, `${s}: closed, the seams' sides meet (${worst})`);
    let tIn = -Infinity, fOut = -Infinity;
    for (let v = 0; v < sc.n; v++) { const r = fromGlobe(sc.pos, 3 * v) - 1; if (sc.M.cell[v] === 0) tIn = Math.max(tIn, r); else fOut = Math.max(fOut, -r); }
    assert.ok(tIn < 1e-6 && fOut < 1e-6, `${s}: closed, T is the leaf inside the globe and the flaps the leaf outside (${tIn}, ${fOut})`);
    assert.ok(sc.seenTop < 0.2, `${s}: closed, the eye sees the sheet's other side (it closes over the top of its tile)`);
    // the marked points: T's corners, each in its place of the cell
    assert.ok(sc.cones.every((c) => c.cell === 0 && Number.isFinite(c.p[0] + c.p[1] + c.p[2])));
  }
  // a kaleidoscope's tile is its surface: it does not fold, and lies on the globe at every t
  for (const s of KALEIDOSCOPES) {
    const sc = sceneOf(s);
    assert.equal(sc.group.fold, 'disc', s);
    assert.ok(sc.fold.still && sc.duration === 0, `${s}: still`);
    assert.equal(sc.creases.length, 0);
    assert.ok(sc.edges.every((e) => e.mirror), `${s}: every edge a mirror`);
    for (const t of [0, 0.5, 1]) { mapUnfold(sc, t); for (let v = 0; v < sc.n; v++) near(fromGlobe(sc.pos, 3 * v), 1, 1e-6, `${s} at ${t}`); }
    assert.ok(sc.seenTop > 0.9, `${s}: top side out`);
  }
  // the turn of the 3-sphere that carries a flap: by π it is the mirror in its circle, and it lifts its own side
  const n = [0, 0.6, 0.8], R = rotCircle(n, PI), p = [0.36, 0.48, 0.8, 0];
  const q = [0, 1, 2, 3].map((i) => R[4 * i] * p[0] + R[4 * i + 1] * p[1] + R[4 * i + 2] * p[2] + R[4 * i + 3] * p[3]);
  const d = p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
  for (let i = 0; i < 3; i++) near(q[i], p[i] - 2 * d * n[i], 1e-12, 'the mirror image');
  near(q[3], 0, 1e-12, 'back on the paper');
  const H = rotCircle(n, PI / 2), w = H[12] * p[0] + H[13] * p[1] + H[14] * p[2];
  near(w, d, 1e-12, 'half way, a point is as far off the paper as it was from the circle');
});

test('the scene has the shape of a flat surface\'s: what the view and unfold.js read of it is there', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), key = keyOf(s);
    assert.ok(sc && sc.hyp && sc.hyp.geo === 's' && sc.hyp.round, s);
    assert.equal(sc.id, key);
    mapUnfold(sc, 1);
    assert.equal(sc.nonFinite, 0);
    assert.ok(sc.n > 100 && sc.pos.length === 3 * sc.n && sc.M.xy.length === 2 * sc.n && sc.M.cell.length === sc.n && sc.M.tri.length % 3 === 0, `${s}: a mesh`);
    assert.ok(sc.print && sc.print.kind === 'shapes' && sc.print.tex && sc.print.tex.data.length === sc.print.tex.size ** 2, `${s}: a print`);
    assert.ok(sc.frame && sc.frame.radius > 0 && sc.size > 0 && sc.hyp.flat && sc.hyp.flat.radius > 0);
    assert.ok(Array.isArray(sc.stops) && sc.cuts.length === 0 && sc.axis.length === 0);
    for (const t of [0, 0.13, 0.5, 0.87, 1]) {
      mapUnfold(sc, t);
      assert.equal(sc.nonFinite, 0, `${s} at ${t}`);
      assert.ok(finite(sc.pos), `${s} at ${t}`);
      const lines = unfoldLines(sc, 1, pageLook(THEME));
      assert.ok(lines.length >= sc.edges.length && lines.every((l) => finite(l.points) && l.width > 0), `${s} at ${t}: lines`);
      const marks = unfoldMarkers(sc, 1), pts = unfoldPoints(sc);
      assert.equal(marks.length, pts.length);
      assert.ok(pts.every((p) => finite(p.p)));
    }
    const paper = paperOf(sc, 1, pageLook(THEME));
    assert.ok(paper && paper.style && paper.style.print, `${s}: the paper`);
    // the marked points are the surface's own: a cone point for each number before the star, a corner for each after
    const m = modelOf(s), want = m.st.orders.length + (m.st.mirrors[0] || []).length;
    assert.equal(sc.cones.length, want, `${s}: its marked points`);
    assert.deepEqual(sc.cones.filter((c) => !c.onMirror).map((c) => c.order), m.st.orders, `${s}: its cone points, in the page's order`);
    assert.deepEqual(sc.cones.filter((c) => c.onMirror).map((c) => c.order), m.st.mirrors[0] || [], `${s}: its corners, in the page's order`);
  }
});

test('the pattern: the copies of the tile cover the globe once; a copy sets out from the one before it and ends where it lies; a turn rides over the paper, a mirror\'s copy goes through the inside of the globe', () => {
  for (const s of [...ALL, ...CAPS]) {
    const sc = sceneOf(s), W = sc.hyp.W, T = tilingOf(sc), plan = sphPlan(W);
    assert.equal(T.copies.length, ORDER[s], `${s}: as many copies as the group's order`);
    assert.equal(T.layers, plan.layers);
    assert.ok(plan.T > 0 && plan.phases.length >= 1);
    // every copy is another element of the group, reached from one made before it
    assert.equal(new Set(T.copies.map((c) => c.g)).size, T.copies.length);
    for (const c of T.copies.slice(1)) { assert.ok(c.parent >= 0 && c.parent < c.index, `${s}: made from an earlier copy`); assert.equal(c.depth, T.copies[c.parent].depth + 1); assert.ok(c.t1 > c.t0 && c.t1 <= plan.T + 1e-9); }
    // at the end: every point on the globe, the frame the globe itself, and the mesh's area the globe's
    mapTiling(sc, 1);
    assert.ok(finite(T.pos), s);
    assert.equal(T.shown, T.copies.length);
    let off = 0, area = 0;
    for (let v = 0; v < T.n; v++) off = Math.max(off, Math.abs(fromGlobe(T.pos, 3 * v) - 1));
    assert.ok(off < 1e-6, `${s}: the pattern lies on the globe (${off})`);
    // every copy is a whole tile, all of it one way up: as the tile lies if its element is a turn, the other way up if
    // it is a mirror's; and together they are the globe, once
    const copyOf = new Int32Array(T.n), plus = new Array(T.copies.length).fill(0), minus = new Array(T.copies.length).fill(0);
    T.copies.forEach((c, i) => { assert.equal(c.index, i); for (let v = T.off[i]; v < T.off[i + 1]; v++) copyOf[v] = i; });
    const on = (i) => [T.pos[3 * i], T.pos[3 * i + 1], T.pos[3 * i + 2] + 1];
    for (let t = 0; t < T.tri.length; t += 3) { const e = sphArea(on(T.tri[t]), on(T.tri[t + 1]), on(T.tri[t + 2])), i = copyOf[T.tri[t]]; if (e > 0) plus[i] += e; else minus[i] -= e; }
    T.copies.forEach((c, i) => {
      assert.ok(Math.min(plus[i], minus[i]) < 1e-6, `${s}: copy ${i} lies one way up (${plus[i]}, ${minus[i]})`);
      assert.equal(plus[i] > minus[i], det3(W.G.els[c.g].M) > 0, `${s}: copy ${i} lies as its element says`);
      near(plus[i] + minus[i], W.area, 2e-4 * W.area + 1e-5, `${s}: copy ${i} is a whole tile`);
      area += plus[i] + minus[i];
    });
    near(area, 4 * PI, 1e-3, `${s}: the copies cover the globe once`);
    assert.deepEqual(T.frame, { center: [0, 0, -1], radius: 1 }, `${s}: the frame is the globe`);
    // the copies' middles are all different, and each is where its element takes the tile's
    const mids = T.copies.map((c) => c.centre.map((x) => x.toFixed(6)).join());
    assert.equal(new Set(mids).size, T.copies.length, `${s}: no two copies in one place`);
    // on the way: nothing but numbers; a copy a hair after it sets out lies on its parent, a hair before its end where it will lie
    const lines = tilingLines(sc, 1, 1, pageLook(THEME));
    assert.ok(lines.length > 0 && lines.every((l) => finite(l.points)));
    for (const u of [0.05, 0.21, 0.5, 0.77, 0.999]) { mapTiling(sc, u); assert.ok(finite(T.pos), `${s} at ${u}`); assert.ok(T.shown >= 1 && T.shown <= T.copies.length); tilingMarkers(sc, 1); tilingLines(sc, u, 1, pageLook(THEME)); }
    const rest = Float32Array.from((mapTiling(sc, 1), T.pos));
    for (const c of T.copies.slice(1, 9)) {
      // (a hair before its end: where it lies at rest)
      mapTiling(sc, (c.t1 - 1e-7 * plan.T) / plan.T);
      let d = 0;
      for (let k = 3 * T.off[c.index]; k < 3 * T.off[c.index + 1]; k++) d = Math.max(d, Math.abs(T.pos[k] - rest[k]));
      assert.ok(d < 2e-3, `${s}: copy ${c.index} ends where it lies (${d})`);
    }
    // half way through its move: a turn's copy is over the paper (outside the globe, by a hair), a mirror's inside it
    for (const c of T.copies.slice(1)) {
      if (c.depth !== 1) continue;
      const kind = plan.pairs[c.pair].motion.kind;
      mapTiling(sc, (0.5 * (c.t0 + c.t1)) / plan.T);
      let lo = Infinity, hi = -Infinity;
      for (let v = T.off[c.index]; v < T.off[c.index + 1]; v++) { const r = fromGlobe(T.pos, 3 * v); lo = Math.min(lo, r); hi = Math.max(hi, r); }
      if (kind === 'rotation') assert.ok(lo > 1 + 1e-4 && hi < 1.1, `${s}: a turning copy rides a hair over the paper (${lo}, ${hi})`);
      else assert.ok(hi < 1 + 1e-6 && lo < 1 - 1e-3, `${s}: a mirror's copy goes under the paper, through the inside of the globe (${lo}, ${hi})`);
    }
    mapTiling(sc, 0);
    assert.equal(T.shown, 1, `${s}: the tile alone`);
  }
  // the words for what acts
  const sc = sceneOf('532');
  const said = new Set();
  for (let i = 1; i < 200; i++) said.add(wordsAt(sc, { t: 0, tile: i / 200, w: 1 }));
  assert.ok(said.has('a half-turn about the cone point 2') && said.has('turns by ±2π/3 about the cone point 3') && said.has('turns by ±2π/5 about the cone point 5') && [...said].some((t) => /^layer \d+ of \d+$/.test(t)), [...said].join(' | '));
  assert.equal(wordsAt(sc, { t: 0.5, tile: 0, w: 1 }), '');
  const mir = new Set();
  for (let i = 1; i < 100; i++) mir.add(wordsAt(sceneOf('*532'), { t: 0, tile: i / 100, w: 1 }));
  assert.ok(mir.has('turns over its mirror, under the paper'), [...mir].join(' | '));
});

test('what kind of motion an isometry of the sphere is', () => {
  const a = [0.6, 0, 0.8], t = 1.1;
  assert.deepEqual(motionOf([1, 0, 0, 0, 1, 0, 0, 0, 1]), { kind: 'identity' });
  const r = motionOf(rot3(a, t));
  assert.equal(r.kind, 'rotation'); near(r.angle, t, 1e-12); for (let i = 0; i < 3; i++) near(r.axis[i], a[i], 1e-12);
  const half = motionOf(rot3(a, PI));
  assert.equal(half.kind, 'rotation'); near(half.angle, PI, 1e-9); near(Math.abs(half.axis[0] * a[0] + half.axis[1] * a[1] + half.axis[2] * a[2]), 1, 1e-9);
  const refl = (n) => [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[2], -2 * n[1] * n[0], 1 - 2 * n[1] * n[1], -2 * n[1] * n[2], -2 * n[2] * n[0], -2 * n[2] * n[1], 1 - 2 * n[2] * n[2]];
  const m = motionOf(refl(a));
  assert.equal(m.kind, 'reflection'); near(Math.abs(m.normal[0] * a[0] + m.normal[1] * a[1] + m.normal[2] * a[2]), 1, 1e-9);
  const mul = (A, B) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]); return o; };
  const rr = motionOf(mul(refl(a), rot3(a, -0.7)));
  assert.equal(rr.kind, 'rotoreflection');
  // (what it gives is the motion again: the mirror across its normal after the twist about it)
  const back = mul(refl(rr.normal), rot3(rr.normal, rr.twist)), was = mul(refl(a), rot3(a, -0.7));
  for (let i = 0; i < 9; i++) near(back[i], was[i], 1e-9, 'the turn-and-mirror');
});

test('the first leg: a ball with three spikes becomes its pillow by a motion, a plate with a cone point its pouch; a kaleidoscope\'s tile stands exactly on the page\'s piece of a sphere; a ball with two spikes becomes its spindle', () => {
  // (his note of Fri 11 Dec 2026, 20:54: "I need smooth transitions for all examples": until Sat 12 Dec two cone points,
  // and one in a bare mirror, went to their sheet by a fade of two shapes)
  const KIND = {
    532: 'morph', 432: 'morph', 332: 'morph', 222: 'morph', 225: 'morph', 22: 'spindle', 33: 'spindle', 77: 'spindle',
    '*532': 'fade', '*432': 'fade', '*332': 'fade', '*222': 'fade', '*226': 'fade', '*22': 'fade', '*33': 'fade', '*': 'fade',
    '3*2': 'cone-plate', '2*2': 'cone-plate', '2*3': 'cone-plate', '2*': 'cone-plate', '3*': 'cone-plate', '5*': 'cone-plate',
  };
  for (const s of ALL) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOf(s);
    assert.ok(place, s);
    assert.equal(place.kind, KIND[s], `${s}: how its first leg goes`);
    assert.equal(!!place.exact, KALEIDOSCOPES.includes(s), `${s}: exact on its figure`);
    assert.equal(leadSecondsOf(place), place.kind === 'fade' ? 1.5 : 2.4);
    // every marked point takes a feature of the page's of its kind and order
    const feats = fig.feats;
    for (const c of sc.cones) {
      const f = place.match.get(c.cls);
      assert.ok(Number.isInteger(f) && f >= 0, `${s}: the point ${c.label} has a feature`);
      const ft = feats.find((x) => x.i === f);
      assert.ok(ft && ft.kind === (c.onMirror ? 'corner' : 'cone') && ft.order === c.order, `${s}: the point ${c.label} is the page's ${ft && ft.kind} ${ft && ft.order}`);
    }
    assert.equal(new Set(sc.cones.map((c) => place.match.get(c.cls))).size, sc.cones.length, `${s}: no feature twice`);
    // the frame: on the page's figure, the page's own; and a point goes to the world and back
    mapLead(sc, place, 0);
    const f0 = frameFor(place, sc.pos, sc.n, 1);
    near(f0.r, place.home.r, 1e-9 * place.home.r, `${s}: the page's own frame at the start`);
    const p = [0.3, -0.2, 0.1], back = place.toFold(place.toWorld(p));
    for (let i = 0; i < 3; i++) near(back[i], p[i], 1e-9, `${s}: to the world and back`);
    near(Math.hypot(...place.q), 1, 1e-9, `${s}: a turn`);
    if (place.sets) {
      // a motion: it starts on the page's figure (every point within the figure's frame) and ends on the closed surface
      for (const w of [0, 0.3, 0.6, 1]) { mapLead(sc, place, w); assert.ok(finite(sc.pos), `${s} at ${w}`); }
      mapLead(sc, place, 0);
      let out = 0;
      const X = [0, 0, 0];
      for (let v = 0; v < sc.n; v++) { place.toWorld([sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]], X); out = Math.max(out, Math.hypot(X[0] - place.home.c[0], X[1] - place.home.c[1], X[2] - place.home.c[2]) / place.home.r); }
      assert.ok(out < 1.02, `${s}: the sheet starts on the page's figure, inside its frame (${out})`);
      const at0 = Float32Array.from(sc.pos);
      mapLead(sc, place, 1);
      const closed = Float32Array.from(sc.pos);
      mapUnfold(sc, 1);
      for (let k = 0; k < closed.length; k++) near(closed[k], sc.pos[k], 1e-6, `${s}: the motion ends on the closed surface`);
      let moved = 0;
      for (let k = 0; k < closed.length; k++) moved = Math.max(moved, Math.abs(closed[k] - at0[k]));
      assert.ok(moved > 0.05 * sc.size, `${s}: and it is a motion (${moved})`);
      assert.ok(leadLook(place, 0.5).shape > 0 && leadLook(place, 0.5).shape < 1);
      if (place.kind === 'morph' || place.kind === 'spindle') {
        // on the ball the flaps are the half toward the eye and T the half behind, however far round the globe a flap
        // reaches (a flap of 222 lies mostly below the height of the tile's middle: the surface says which leaf it is)
        const mid = place.toFold(fig.pose.pieces[0].c);
        mapLead(sc, place, 0);
        let wrong = 0, front = 0, behind = 0;
        for (let v = 0; v < sc.n; v++) {
          const dz = sc.pos[3 * v + 2] - mid[2], flap = sc.M.cell[v] !== 0;
          if (flap ? dz < -1e-6 * sc.size : dz > 1e-6 * sc.size) wrong++;
          if (dz > 0.02 * sc.size) front++; else if (dz < -0.02 * sc.size) behind++;
        }
        assert.equal(wrong, 0, `${s}: on the ball the flaps are the half toward the eye, T the half behind`);
        assert.ok(front > 0.2 * sc.n && behind > 0.1 * sc.n, `${s}: and the ball has both halves (${front}, ${behind} of ${sc.n})`);
      }
    }
  }
  // exact: the tile's corners are the plate's own corner points, and every point of the tile is on the plate's sphere
  for (const s of KALEIDOSCOPES) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOf(s), one = fig.pose.pieces[0], rd = one.plate.round;
    assert.ok(rd && rd.R > 0, `${s}: the page's plate is a piece of a sphere`);
    near(place.sc, rd.R, 1e-12, `${s}: the globe is the plate's sphere`);
    mapUnfold(sc, 1);
    const world = (u, v, h) => [one.c[0] - u, one.c[1] + h, one.c[2] + v];        // (figure-plate.js plateToWorld)
    const cw = world(rd.c[0], rd.c[1], rd.c[2]), X = [0, 0, 0];
    for (let v = 0; v < sc.n; v += 7) { place.toWorld([sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]], X); near(Math.hypot(X[0] - cw[0], X[1] - cw[1], X[2] - cw[2]), rd.R, 1e-5, `${s}: on the plate's sphere`); }
    const cps = one.plate.cornerPts.filter((cp) => !cp.ideal);
    assert.equal(cps.length, sc.cones.length);
    sc.cones.forEach((c, i) => {
      place.toWorld(c.p, X);
      const q = world(cps[i].u, cps[i].v, cps[i].h);
      assert.ok(Math.hypot(X[0] - q[0], X[1] - q[1], X[2] - q[2]) < 2e-3 * rd.R, `${s}: corner ${c.label} on the plate's corner (${Math.hypot(X[0] - q[0], X[1] - q[1], X[2] - q[2])})`);
    });
    // and the tile's rim is the plate's edge: every point of the plate's contour has the tile's rim within a hair
    const rim = [];
    for (const e of sc.edges) for (let i = 0; i < e.out.length; i += 3) rim.push(place.toWorld([e.out[i], e.out[i + 1], e.out[i + 2]]));
    let worst = 0;
    for (const q of one.plate.contour) {
      const w = world(q.u, q.v, q.h);
      let d = Infinity;
      for (const r of rim) d = Math.min(d, Math.hypot(r[0] - w[0], r[1] - w[1], r[2] - w[2]));
      worst = Math.max(worst, d);
    }
    assert.ok(worst < 0.03 * rd.R, `${s}: the tile's rim is the plate's edge (${worst})`);
  }
  // half the sphere stands as a dome seen from the side, its middle on top and out of sight: its comma lies on its
  // flank, all of it on the tile, and on the side of the dome that the eye at home sees (as much toward the eye as a
  // point that far from the middle can be)
  {
    const sc = sceneOf('*'), place = placeOf('*'), marks = sc.print.marks, sum = [0, 0, 0];
    for (const d of marks) for (let i = 0; i < 3; i++) sum[i] += d.c[i];
    const l = Math.hypot(...sum), mid = sum.map((x) => x / l), at = Math.acos(mid[2]);
    near(at, SPH.domeComma, 0.05, 'the comma is that far from the middle of the tile');
    for (const d of marks) assert.ok(Math.acos(d.c[2]) + d.R < PI / 2 - 0.05, 'the comma is on the tile, off its rim');
    const o = place.toWorld([0, 0, -1]), p = place.toWorld([mid[0], mid[1], mid[2] - 1]), e = homeAxes().e, ew = [-e[0], e[2], e[1]];   // (figure-plate.js plateToWorld)
    const toEye = ((p[0] - o[0]) * ew[0] + (p[1] - o[1]) * ew[1] + (p[2] - o[2]) * ew[2]) / place.sc;
    near(toEye, Math.cos(DOME_TIP - at), 0.01, 'the comma is on the side of the dome the eye sees');
    assert.ok(toEye > 0.5, `and the eye sees it (${toEye})`);
    // every other tile has its comma in its middle
    for (const s of ['*22', '*532', '532', '3*2', '22']) {
      const q = [0, 0, 0];
      for (const d of sceneOf(s).print.marks) for (let i = 0; i < 3; i++) q[i] += d.c[i];
      assert.ok(q[2] / Math.hypot(...q) > 0.999, `${s}: the comma in the middle of the tile`);
    }
  }
});

test('the journey and the eye: three places, the tile in the middle; over the pattern the eye backs away, never forward, and at the end its frame is the globe\'s own, about the globe\'s middle', () => {
  for (const s of [...ALL, ...CAPS]) {
    const sc = sceneOf(s), place = placeOf(s), L = layoutOf(sc, leadSecondsOf(place));
    near(L.lay.a, 0.5, 1e-9, `${s}: the tile in the middle`);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    const st0 = stateWithLead(L, 0), stA = stateWithLead(L, L.lay.a), st1 = stateWithLead(L, 1);
    assert.deepEqual([st0.w, stA.t, stA.tile, st1.tile], [0, 0, 0, 1]);
    assert.equal(st0.t, sc.duration > 0 ? 1 : 0, `${s}: closed on its figure`);
    // over the pattern
    let prev = frameOverPattern(sc, place, ROOM, 0), step = 0, slide = 0;
    const first = prev;
    for (let i = 1; i <= 200; i++) {
      const f = frameOverPattern(sc, place, ROOM, i / 200);
      assert.ok(f.r >= prev.r * (1 - 1e-9), `${s}: the eye never comes nearer (${i})`);
      step = Math.max(step, Math.log(f.r / prev.r));
      slide = Math.max(slide, Math.hypot(f.c[0] - prev.c[0], f.c[1] - prev.c[1], f.c[2] - prev.c[2]) / prev.r);
      prev = f;
    }
    assert.ok(step < 0.08 && slide < 0.1, `${s}: by little at a step (wider by ${step}, its middle by ${slide} of its radius)`);
    // the last frame holds the whole globe, in the world
    const c = place.toWorld([0, 0, -1]), off = Math.hypot(prev.c[0] - c[0], prev.c[1] - c[1], prev.c[2] - c[2]), reach = off + place.sc;
    assert.ok(prev.r >= reach * (1 - 1e-6), `${s}: the globe is in the last frame (${prev.r} of ${reach})`);
    // and is the globe's own: about the globe's middle, with the picture's room round it, or as wide as the frame it
    // came from where the globe is smaller than that. The eye turns the picture about its frame's middle, so a globe
    // that stood off it wobbled under the fingers (his note of Fri 11 Dec 2026, 18:12, on ∗532 unfolded: "the sphere
    // is not centered, so it's wobbling"). The frame grown from the figure's stood 15 to 66 % of a radius off.
    assert.ok(off < 1e-6 * place.sc, `${s}: the last frame's middle is ${off / place.sc} of the globe's radius off the globe's`);
    near(prev.r, Math.max(place.sc * ROOM, first.r), 1e-5 * prev.r, `${s}: the last frame is the globe's with its room, never narrower than the first`);
    assert.ok(first.r <= prev.r);
    // the first frame over the pattern is the flat tile's own
    mapUnfold(sc, 0);
    const tile = frameFor(place, sc.pos, sc.n, ROOM);
    near(first.r, tile.r, 1e-6 * tile.r, `${s}: no jump from the tile to the pattern`);
    for (let i = 0; i < 3; i++) near(first.c[i], tile.c[i], 1e-6 * tile.r, `${s}: no jump from the tile to the pattern`);
  }
});

test('the numbers the look hangs on', () => {
  assert.ok(SPH.plump > 0.3 && SPH.plump < 0.8, 'the pillow is plump, and not a ball');
  assert.ok(SPH.edgeStep <= 0.1 && SPH.copyStep <= 0.2 && SPH.hullStep <= 0.3, 'no long chords on a globe');
  // (the tile that folds has rings of triangles instead of a step of its own: none of its edges is longer on the globe
  //  than a copy's, though a tile of 222 goes a quarter of the way round)
  for (const s of ALL) {
    const sc = sceneOf(s), { tri } = sc.M, G = sc.hyp.globe;
    mapUnfold(sc, 1);
    let long = 0;
    for (let j = 0; j < tri.length; j++) { const a = 3 * tri[j], b = 3 * tri[j % 3 === 2 ? j - 2 : j + 1]; long = Math.max(long, Math.hypot(sc.pos[a] - sc.pos[b], sc.pos[a + 1] - sc.pos[b + 1], sc.pos[a + 2] - sc.pos[b + 2])); }
    assert.ok(G && long < 0.2, `${s}: closed, an edge ${long.toFixed(3)} long`);
  }
  assert.ok(SPH.over > 0 && SPH.over < 0.05, 'a turning copy rides a hair over the paper');
  assert.equal(SPH.seconds, 6);
  assert.ok(SPH.domeComma > 0.6 && SPH.domeComma < 1.2, 'the dome\'s comma: off its top, short of its rim');
});

test('spherical cross-caps start on the posed cap and spike, and keep opposite rim points together until the cut', () => {
  for (const s of CAPS) {
    const sc = sceneOf(s), pl = placeOf(s), ball = figureOf(s).pose.pieces[0];
    const cap = ball.ends.find((e) => e.kind === 'cross'), spike = ball.ends.find((e) => e.kind === 'spike');
    const at = crosscapPoint(ball, cap), { cols, rows } = sc.hyp.W.mesh;
    assert.equal(pl.kind, 'projective', s);
    assert.ok(pl.sets && pl.sets[0].arr === sc.pos);
    mapLead(sc, pl, 0);
    const on = (i) => pl.toWorld(sc.pos.subarray(3 * i, 3 * i + 3));
    const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
    if (spike) {
      near(distance(on(0), spike.tip), 0, 1e-6, s);
      near(distance(pl.toWorld(sc.cones[0].p), spike.tip), 0, 1e-6, s);
      assert.equal(pl.match.get(sc.cones[0].cls), spike.f);
    }
    for (let j = 0; j <= cols; j++) {
      const v = 1 + (rows - 1) * (cols + 1) + j;
      near(distance(on(v), at(0, PI * (1 - 2 * j / cols))), 0, 1e-6, s + ' on the double line');
      const eq = on(v - rows / 2 * (cols + 1));
      near(distance(eq, ball.c), ball.R, 1e-6, s + ' on the ball');
    }
    for (const w of [0, 0.25, 0.5, 0.9, 1]) {
      mapLead(sc, pl, w);
      assert.ok(finite(sc.pos));
      for (let i = 0; i < 2; i++) {
        const a = sc.edges[i], b = sc.edges[i + 2];
        for (let j = 0; j < a.out.length; j++) near(a.out[j], b.out[j], 1e-6, s + ' the two rims are still zipped');
        assert.equal(a.seam, b.seam);
      }
    }
    const end = sc.pos.slice();
    mapUnfold(sc, 1);
    for (let i = 0; i < end.length; i++) near(sc.pos[i], end[i], 1e-7, s + ' same sheet at the handover');
  }
});

test('one projective rim opens into two matching directed halves, then the meridians part at the cone', () => {
  for (const s of CAPS) {
    const sc = sceneOf(s), W = sc.hyp.W, n = ORDER[s] / 2;
    assert.equal(W.order, 2 * n);
    assert.equal(sc.edges.length, n > 1 ? 6 : 4);
    assert.notEqual(sc.edges[0].seam, sc.edges[1].seam);
    const open = n === 1 ? 0 : sc.stops.find((p) => p.label === 'hemisphere').t;
    let gap = -1;
    for (let k = 0; k <= 24; k++) {
      mapUnfold(sc, 1 - (1 - open) * k / 24);
      assert.ok(finite(sc.pos) && sc.nonFinite === 0);
      const [a, b, c, d, left, right] = sc.edges.map((e) => e.out);
      const dist = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
      assert.ok(dist > gap, s + ' each pair separates gradually');
      gap = dist;
      for (const [x, y] of [[a, c], [b, d]]) for (let j = 0; j < x.length; j += 3)
        near(Math.hypot(x[j] - y[j], x[j + 1] - y[j + 1], x[j + 2] - y[j + 2]), gap, 1e-6, s);
      if (n > 1) for (let j = 0; j < left.length; j++) near(left[j], right[j], 1e-6, s + ' meridian stays shut');
    }
    near(gap, 2, 1e-6, s + ' opposite points of a hemisphere');
    const half = sc.pos.slice();
    mapUnfold(sc, 0);
    for (const [i, e] of sc.edges.entries()) {
      const mate = sc.edges[i < 4 ? (i + 2) % 4 : 9 - i];
      const M = W.G.els[W.lines.rims[i].g].M;
      for (let j = 0; j < e.X.length; j += 3) for (let h = 0; h < 3; h++) {
        const u = mate.X;
        near(e.X[j + h], M[3 * h] * u[j] + M[3 * h + 1] * u[j + 1] + M[3 * h + 2] * u[j + 2], 1e-9, s + ' a matched edge goes to its mate');
      }
      if (i < 4) assert.ok(e.arrowAlpha === 1 && finite(e.arrow));
    }
    assert.match(wordsAt(sc, { t: 0.75, tile: 0 }), /opposite points/);
    const tile = sc.pos.slice();
    mapTiling(sc, 0.4);
    assert.deepEqual(tilingOf(sc).pos.slice(0, tile.length), tile, s + ' same tile as the copies move out');
    mapUnfold(sc, open);
    assert.deepEqual(sc.pos, half, s + ' the return journey retraces the sheet');
  }
});
