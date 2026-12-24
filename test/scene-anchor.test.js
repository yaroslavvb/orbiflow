// scene-anchor.test.js — the list of marks the page keeps from one view to the next is that of the view as it stands,
// whoever walked the tiles last and however the view was set.
//
// The list (pattern.js: scene) is kept in the coordinates of an anchor of the tiles (tiler.js: createIncrementalTiler)
// and moved by the steps of the view (model.js: advanceCam). Two things put it at another place, both found Sat 12 Dec
// 2026 behind the browser check "the slide goes along a closed geodesic", on oo and 33∗23. (The picture was right: a print
// the GPU draws by itself asks for no list. What next asked for the list had the old place's marks beside the new one's;
// with the cutting turned on from the console, the pattern in view, it was drawn twice.)
//   - the page walks the tiles at rest, when it has drawn without a list (page-tiler.js: tiler.epochSync). Where that
//     walk moved the anchor, the list went on in the coordinates of the anchor before;
//   - Centre is no step, so it lets the kept camera go (forgetCam), and told nobody: the next step reckoned the camera
//     from the middle of the surface, and the tiles took it for a step from wherever the page had opened.
// And of a shape that a slider only passes nothing is kept at all: its scene is told once, and is the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, recentre, refresh, viewToken, applyView } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { mul, tx, rot } from '../src/hyp.js';
import { chartGeom, viewRadius, cornerRadius } from '../src/chart.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const R = 4.2, NEAR = 2.4;
const SURFACES = ['3333', '2223', '237', 'oo', 'ooo', 'o33', 'of', 'off', '22f', '23∞', '22∞∞', '*237', '*2223', '33*23', '2*33', '3*∞', '*23∞', '23×', '2××', '2o*'];
/** What is listed within r of the middle: the marked points, the corners, the lines, the cusps, each as a key and its numbers. */
const places = (sc, r) => [
  ...sc.cones.filter((c) => c.p[2] < Math.cosh(r)).map((c) => [(c.port ? 'p' : 'f') + c.f, ...c.p]),
  ...sc.corners.filter((c) => c.p[2] < Math.cosh(r)).map((c) => ['k' + c.k, ...c.p]),
  ...sc.lines.filter((l) => Math.abs(l.n[2]) < Math.sinh(r / 2)).map((l) => ['l' + l.c, ...l.n]),
  ...sc.ideal.filter((c) => c.X[2] < Math.exp(r) / 2).map((c) => ['i' + c.f, ...c.X]),
];
/** How far the worst of `a` is from the one of `b` nearest it, of its own kind. (A line's normal may point either way.) */
const worst = (a, b) => {
  let w = 0;
  for (const q of a) {
    let best = Infinity;
    for (const r of b) if (r[0] === q[0]) best = Math.min(best, Math.hypot(q[1] - r[1], q[2] - r[2], q[3] - r[3]), q[0][0] === 'l' ? Math.hypot(q[1] + r[1], q[2] + r[2], q[3] + r[3]) : Infinity);
    w = Math.max(w, best);
  }
  return w;
};
const step = (m, phi, d) => { shift(m, mul(mul(rot(phi), tx(d)), rot(-phi))); settle(m); };
const go = (m, phi, n, d = 0.05) => { for (let i = 0; i < n; i++) step(m, phi, d); };
/** The list kept, against the list made from nothing: what either has near the middle the other has too. (It is looked for a little farther out: a point may stand on the edge of "near".) */
const off = (m) => {
  const kept = scene(m, R), anew = scene(m, R, { cache: false }), n = places(anew, NEAR).length;
  return { n, w: Math.max(worst(places(kept, NEAR), places(anew, NEAR + 0.2)), worst(places(anew, NEAR), places(kept, NEAR + 0.2))) };
};
const model = (k) => { const m = makeModel(parseSignature(k)); assert.equal(m.kind, 'H', `${k} is hyperbolic`); return m; };

test('a walk of the tiles that is not the list\'s own (the page\'s, at rest) may move their anchor: the list is made anew', () => {
  let seen = 0;
  for (const k of SURFACES) {
    for (const [phi, n] of [[0.6, 44], [2.1, 60], [-1.3, 90]]) {
      const m = model(k);
      scene(m, R);
      go(m, phi, n);
      const own = m._tiler.update(m.geo, R, null, null, { needM: true });          // (page-tiler.js: tiler.epochSync)
      const { n: many, w } = off(m);
      assert.ok(w < 1e-6, `${k}, ${(n * 0.05).toFixed(1)} on, the tiles walked ${own.rebuilt ? 'anew' : 'on'} by another: the list is ${w.toExponential(1)} off`);
      if (many && own.rebuilt) seen++;
    }
  }
  assert.ok(seen > 12, `the walk moved the anchor with something listed near the middle in ${seen} cases`);
});

test('the same where the tiles were made ahead of the change of anchor, and that walk took them', () => {
  for (const k of ['3333', 'oo', '33*23', '23∞']) {
    const m = model(k), jobs = [], defer = (fn) => jobs.push(fn);
    let swaps = 0;
    scene(m, R);
    for (let i = 0; i < 120; i++) {
      step(m, 0.3, 0.06);
      if (m._tiler.update(m.geo, R, null, null, { needM: true, defer }).swapped) swaps++;
      while (jobs.length) { const fn = jobs.shift(); if (fn(4) === true) jobs.push(fn); }
      if (i % 10 === 9) { const { w } = off(m); assert.ok(w < 1e-5, `${k}, step ${i}: the list is ${w.toExponential(1)} off`); }
    }
    assert.ok(swaps > 0, `${k}: a set made ahead was taken`);
  }
});

test('Centre and then a motion, with no list asked for in between, on a page opened at another place: the list is that of the view', () => {
  let seen = 0;
  for (const k of SURFACES) {
    for (const [phi, n, after, m2] of [[0.6, 8, 0.6, 10], [2.1, 12, -1.0, 1], [-0.4, 18, 1.9, 20]]) {
      const far = model(k); go(far, phi, n);
      const m = model(k); applyView(m, viewToken(far));          // (an address with a view in it: the link of a place he was at)
      scene(m, R);
      recentre(m);
      go(m, after, m2);
      const { n: many, w } = off(m);
      assert.ok(w < 1e-6, `${k}, opened ${(n * 0.05).toFixed(1)} from the middle, ${m2} steps after Centre: the list is ${w.toExponential(1)} off`);
      if (many) seen++;
    }
  }
  assert.ok(seen > 30, `something was listed near the middle in ${seen} cases`);
});

test('Centre twice, and Centre a long way on: the list is that of the view', () => {
  for (const k of ['3333', 'oo', '33*23', '23∞']) {
    const m = model(k);
    scene(m, R);
    go(m, 0.3, 70, 0.15);             // (far enough for the camera to be reckoned from another place: model.js, advanceCam)
    recentre(m); step(m, 1.2, 0.2); recentre(m); step(m, 1.2, 0.1);
    const w1 = off(m).w;
    go(m, 0.3, 70, 0.15);
    const w2 = off(m).w;
    assert.ok(w1 < 1e-6 && w2 < 1e-5, `${k}: ${w1.toExponential(1)} off after Centre twice, ${w2.toExponential(1)} a long way on from there`);
  }
});

test('recycled tiles contribute the same lines with the rest of the marks hidden', () => {
  const motion = mul(rot(0.07), tx(0.21));
  for (const sig of ['*2223', '2*32', 'xxx', '*2233', 'oo', '23x', 'off']) {
    const all = model(sig), slim = model(sig);
    for (let i = 0; i < 17; i++) {
      shift(all, motion); shift(slim, motion);
      const full = scene(all, 3.8);
      const lines = scene(slim, 3.8, { onlyLines: true });
      assert.deepEqual(lines.lines, full.lines, `${sig} lines at step ${i}`);
      assert.deepEqual(lines.funnels, full.funnels, `${sig} funnels at step ${i}`);
    }
  }
});

test('an independent upper half-plane walk cannot replace the main walk’s cached lines', () => {
  const read = (m, apart = false) => scene(m, 3.8, {
    onlyLines: true, uhpCull: { apart, cosA: 1, sinA: 0, maxDen: 10, uMax: 7 },
  });
  for (const sig of ['*2223', '2*32', '*22*', 'xxx', '*2233', 'off']) {
    const m = model(sig), reference = model(sig);
    read(m); read(reference);
    shift(m, tx(0.25)); shift(reference, tx(0.25));
    read(m, true);
    const after = read(m), expected = read(reference);
    assert.deepEqual(after.lines, expected.lines, sig);
    assert.deepEqual(after.funnels, expected.funnels, sig);
  }
});

// (Until Thu 24 Dec 2026 every step of a slider had its tiles and its marks laid out to be kept, for a picture whose surface the
// next step threw away: half of what the scene cost, in every frame of it.)
test('a shape that a slider only passes is told once and not laid out to be kept, and its scene is the kept one, mark by mark, in every chart', () => {
  const LISTS = ['cones', 'rows', 'corners', 'segs', 'edges', 'cusps', 'ideal', 'tips', 'funnels'], no = () => false;
  // (a line may be told from either side, with its way turned round)
  const oneSide = (ls) => ls.map((l) => { const s = Math.sign(l.n[2] || l.n[0] || l.n[1]); return { ...l, n: l.n.map((v) => v * s), orient: l.orient * s }; });
  const told = (sc) => ({ ...Object.fromEntries(LISTS.map((k) => [k, sc[k]])), lines: oneSide(sc.lines), tiles: sc.tiles.map((t) => [t.y, t.par, t.Mc]) });
  let tiles = 0, mirrors = 0;
  for (const [marks, { viewport: { width, height } }] of [[true, DEVICES[0]], [false, DEVICES[1]]]) for (const chart of ['disc', 'uhp', 'klein', 'band']) for (const k of SURFACES) {
    const m = model(k), G = chartGeom(chart, width, height, 0, 1), what = `${k} on the ${chart}, ${width} by ${height}, marks ${marks ? 'on' : 'off'}`;
    const page = { view: { m, chartKind: chart, uhpAngle: 0, patZoom: 1 }, print: { kind: 'chain', size: [], cornerSize: [] }, pane: { collar: [Object.assign([[0, 0, 1]], { reach: 0.9 })] }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
    const disc = { Rpx: () => G.Rpx, radius: () => Math.min(5.2, viewRadius(G)), cornerAt: () => cornerRadius(G), chainGL: () => true, hasChainGL: () => true, rect: () => ({ width, height }) };
    const R0 = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: no, strandy: () => true, figured: no, marksOn: () => marks, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null });
    // (the slider's picture with the walk as the page asks for it, and the same picture asked for without a slider)
    const walk = R0.walkOf({ m, disc, sliding: true, moving: true, fluid: { hasDomain: no }, governor: { tier: 0 }, lodGov: { jsEma: 1, lod: 0, hasDir: false } }), at = Math.min(5, walk.rBase);
    scene(m, at, { ...walk, sliding: false });
    const cut = Object.values(m.st.cuts).find((c) => c.len > 0), first = m._tiler && m._tiler.anchorNo;
    if (!cut || !m._tiler) continue;
    for (let i = 0; i < 3; i++) {
      cut.len *= 1.01; if (cut.tw !== undefined && cut.mir === undefined && cut.cross === undefined) cut.tw += 0.01;
      refresh(m);
      const passed = scene(m, at, walk);
      assert.equal(m._tiler.anchorNo, first, `${what}: step ${i} of the slider laid its tiles out to be kept`);
      const own = { ...m }; delete own._tiler; delete own._featCache; delete own._lineCache; delete own._anchorNo;
      assert.deepEqual(told(passed), told(scene(own, at, { ...walk, sliding: false })), `${what}: step ${i} of the slider`);
      tiles += passed.tiles.length; mirrors += passed.segs.length;
    }
    // (the slider stands still, or the picture moves by itself while it is held: the shape stays, and is kept)
    scene(m, at, walk);
    assert.notEqual(m._tiler.anchorNo, first, `${what}: a shape asked for a second time is kept`);
  }
  assert.ok(tiles > 1e5 && mirrors > 1e4, `${tiles} tiles and ${mirrors} stretches of mirror were compared`);
});
