// Unfold on a surface with handles (his note of Wed 9 Dec 2026: "Inspired by the unfolding example of "The Twist of
// O," can you also add more unfolding visualizations to groups with O symmetry? Groups with handles, uh, I want to
// have ability to click unfold and visualize the unfolding for them."). src/unfold-handle.js makes the scene: the
// cell, its tile, the ball with handles it closes to, the fold; unfold-hyp.js and unfold.js play it. These tests hold
// the key, the tile as a tile of its group, the closing of every cut, the motion, the pattern's copies and the first
// leg, in node; tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import { canUnfold, buildUnfold, mapUnfold, tilingOf, mapTiling, tilingLines, layoutOf, stateWithLead, wordsAt } from '../src/unfold.js';
import { unfoldLines, unfoldPoints, paperOf, pageLook, creaseAlpha, sheetIsSolid } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook } from '../src/unfold-first-leg.js';
import { frameFor, frameOverPattern } from '../src/unfold-eye.js';
import { hypUnfoldKey, canUnfoldHyp, FUNNEL_FADE } from '../src/unfold-hyp.js';
import { handleUnfoldKey, canUnfoldHandle, handleParts, handleWorld, HANDLE } from '../src/unfold-handle-cell.js';
import { buildUnfoldHandle, mapUnfoldHandle, ringsFor } from '../src/unfold-handle.js';
import { growCopies, SHOW, firstCopies, FIRST_ALL, FIRST_MANY, FIRST_LEAST } from '../src/unfold-handle-copies.js';
import { foldMesh, tileMesh, RINGS } from '../src/unfold-handle-mesh.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { form, apply, mul, inv, dist, fromDisc, toDisc } from '../src/vendor/folding/hyperbolic/h2.js';

const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const keyOf = (s) => hypUnfoldKey(sigOf(makeModel(parseSignature(s))));
const scenes = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
const figureOf = (s) => { const m = makeModel(parseSignature(s)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return { pose: pose(build(view), view), feats: featuresOf(m) }; };

/** [the signature as it is typed, its key, handles, cone points] */
const CASES = [['o2', 'h:o2', 1, [2]], ['o3', 'h:o3', 1, [3]], ['o33', 'h:o3.3', 1, [3, 3]], ['o2222', 'h:o2.2.2.2', 1, [2, 2, 2, 2]], ['oo', 'h:oo', 2, []], ['oo3', 'h:oo3', 2, [3]], ['ooo', 'h:ooo', 3, []], ['oooo', 'h:oooo', 4, []], ['ooooooo', 'h:ooooooo', 7, []]];
const SIGS = CASES.map((c) => c[0]);

test('the key: a closed surface with handles and cone points has one, by its signature, and no other surface', () => {
  for (const [s, key, g, cones] of CASES) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHandle(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    assert.deepEqual(handleParts(key), { handles: g, cones });
  }
  // the flat torus is the plane's own; handles with mirrors, cusps, funnels, and cross-caps all unfold now
  for (const [s, key] of [['oi', 'h:oi'], ['oii', 'h:oi.i'], ['o*', 'h:o*'], ['o**', 'h:o**'], ['o*i', 'h:o*i'], ['o*2', 'h:o*2'], ['o*23', 'h:o*2.3'], ['o2*3', 'h:o2*3'], ['oo*', 'h:oo*']]) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHandle(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
  assert.equal(handleUnfoldKey({ orders: [], handles: 1, mirrors: [] }), null, 'the torus with no cone point is flat');
  assert.equal(handleUnfoldKey({ orders: [2, 3], handles: 0, mirrors: [] }), null, 'no handle');
  assert.equal(handleUnfoldKey({ orders: [2], handles: 1, mirrors: [[2, 3, 4]] }), null, 'asymmetric mirror corners');
  assert.equal(handleUnfoldKey({ orders: [2], handles: HANDLE.handlesMost + 1, mirrors: [] }), null, 'more handles than it draws');
  for (const k of ['o', 'h:o', 'h:', 'h:o1', 'h:o2.', 'h:o.2', 'h:2o', 'h:O2', 'h:o2 ', 'h:x2', 'h:f', 'h:of2', 'h:o2.f', '', null, undefined, 7, 'toString']) {
    assert.equal(canUnfoldHandle(k), false, String(k));
    assert.equal(buildUnfoldHandle(k), null, String(k));
  }
  // the pillows keep their keys
  assert.equal(keyOf('3333'), 'h:3.3.3.3');
  assert.equal(canUnfoldHandle('h:3.3.3.3'), false);
});

test('the tile is a tile of the surface\'s group: its area, its side pairings (every one a slide), its corners', () => {
  for (const [s, key, g, cones] of CASES) {
    const W = handleWorld(key), D = W.D, ne = D.edges.length, k = 4 * g + cones.length;
    assert.equal(W.cell.k, k, `${s}: the cell has four sides for each handle and one for each cone point`);
    assert.equal(ne, 2 * k - 4, `${s}: the tile's sides`);
    const want = 2 * Math.PI * (2 * g - 2 + cones.reduce((a, n) => a + 1 - 1 / n, 0));
    assert.ok(Math.abs(D.area - want) < 1e-6 * want, `${s}: the area ${D.area} is the orbifold's ${want}`);
    assert.ok(D.contains(D.centre) && D.radius > 0);
    for (let e = 0; e < ne; e++) {
      const E = D.edges[e], p = E.partner;
      assert.equal(E.kind, 'cut');
      assert.equal(E.motion.kind, 'translation', `${s}: side ${e} is paired by a slide`);
      assert.ok(p >= 0 && D.edges[p].partner === e && p !== e, `${s}: side ${e} has a partner, and is its partner's`);
      assert.equal(D.edges[p].cls, E.cls); assert.equal(D.edges[p].hue, E.hue);
      // the pairing takes the partner's ends onto this side's, the other way round, and its own partner's undoes it
      const a = D.verts[e], b = D.verts[(e + 1) % ne], pa = D.verts[p], pb = D.verts[(p + 1) % ne], tol = 1e-4 * (1 + D.radius ** 4);
      assert.ok(dist(apply(E.g, pa), b) < tol && dist(apply(E.g, pb), a) < tol, `${s}: side ${e}: its pairing carries its partner onto it`);
      const m = mul(E.g, D.edges[p].g), size = Math.max(...E.g.map(Math.abs));
      assert.ok(m.every((x, i) => Math.abs(x - (i % 4 === 0 ? 1 : 0)) < 1e-9 * size * size), `${s}: side ${e}: the two pairings undo one another`);
      // the copy across the side lies beyond it
      const c = apply(E.g, D.centre);
      assert.ok(form(c, E.normal) < 0 && !D.contains(c), `${s}: the copy across side ${e} lies beyond it`);
    }
    // round every corner of the surface the tile's corners make a full turn, or 2π / n at a cone point
    const seen = new Array(ne).fill(false), turns = [];
    for (let v0 = 0; v0 < ne; v0++) {
      if (seen[v0]) continue;
      let v = v0, sum = 0, len = 0;
      do { seen[v] = true; sum += D.angles[v]; len++; v = (D.edges[v].partner + 1) % ne; } while (v !== v0 && len < 99);
      turns.push(sum);
    }
    const full = turns.filter((t) => Math.abs(t - 2 * Math.PI) < 1e-6).length, coneTurns = turns.filter((t) => Math.abs(t - 2 * Math.PI) >= 1e-6).map((t) => Math.round((2 * Math.PI) / t)).sort((a, b) => a - b);
    assert.equal(full, 2 * g - 1 + cones.filter((n) => n === 1).length, `${s}: ${2 * g - 1} places where two cuts cross`);
    assert.deepEqual(coneTurns, cones.slice().sort((a, b) => a - b), `${s}: one corner class for each cone point, with its angle`);
  }
});

test('the scene has the shape unfold.js plays: mesh, lines, marks, print, stops', () => {
  for (const [s, key, g, cones] of CASES) {
    const sc = sceneOf(s), W = handleWorld(key);
    assert.ok(sc && sc.hyp && sc.hyp.handle, s);
    assert.equal(sc.id, key);
    assert.equal(sc.t, 1, `${s}: left closed, as the view opens on it`);
    assert.equal(sc.nonFinite, 0);
    assert.equal(sc.group.fold, 'handle');
    assert.ok(/^ball with (a handle|\d handles)/.test(sc.group.shape), sc.group.shape);
    assert.equal(sc.duration, HANDLE.seconds); assert.equal(sc.fold.still, false);
    assert.deepEqual(sc.stops.map((x) => x.t), [0, HANDLE.book, 1]);
    assert.ok(sc.n > 2000 && sc.pos.length === 3 * sc.n && sc.M.xy.length === 2 * sc.n && sc.M.cell.length === sc.n && sc.M.tri.length % 3 === 0, `${s}: the mesh`);
    for (let i = 0; i < sc.M.tri.length; i++) assert.ok(sc.M.tri[i] < sc.n);
    assert.ok(finite(sc.pos) && sc.frame.radius > 0 && sc.size > 0 && sc.hyp.flat.radius > 0 && sc.hyp.flat.radius <= 1);
    assert.equal(sc.edges.length, W.D.edges.length);
    for (const e of sc.edges) { assert.equal(e.mirror, false); assert.ok(e.seam >= 0 && e.seam < 2 * g && e.out.length >= 9 && finite(e.out)); assert.equal(sc.seamOf.get(e.edge), e.seam); }
    assert.equal(new Set(sc.edges.map((e) => e.seam)).size, 2 * g, `${s}: a colour for each of the ${2 * g} curves it is cut along`);
    assert.equal(sc.creases.length, 1, 'the hinge');
    assert.equal(sc.cones.length, 2 * cones.length, `${s}: every cone point twice on the tile`);
    assert.deepEqual(sc.cones.filter((c) => c.cell === 0).map((c) => c.order), cones);
    for (const c of sc.cones) assert.equal(c.onMirror, false);
    assert.equal(sc.anchors.length, g);
    assert.ok(sc.print && sc.print.mode === 3 && sc.print.kind === 'shapes' && sc.print.tex.data.length === sc.print.tex.size ** 2);
    let dark = 0, light = 0;
    for (const v of sc.print.tex.data) { if (v < 100) dark++; else if (v > 156) light++; }
    assert.ok(dark > 0.004 * sc.print.tex.data.length && light > 0.5 * sc.print.tex.data.length, `${s}: the print has its commas and its ground (${dark} dark, ${light} light)`);
    // every comma lies wholly inside the tile, so the copies carry the whole pattern
    for (const d of sc.print.marks) for (const e of W.D.edges) assert.ok(Math.asinh(form(d.c, e.normal)) > d.R, `${s}: a comma reaches over the tile's edge`);
  }
});

test('flat at 0, closed at 1: the tile lies in the Poincaré disc, and every cut lies on its partner', () => {
  for (const [s, key] of CASES) {
    const sc = sceneOf(s), D = handleWorld(key).D;
    mapUnfold(sc, 0);
    for (let v = 0; v < sc.n; v++) {
      assert.ok(Math.abs(sc.pos[3 * v + 2]) < 1e-9, `${s}: flat`);
      assert.ok(Math.abs(sc.pos[3 * v] - sc.M.xy[2 * v]) < 1e-6 && Math.abs(sc.pos[3 * v + 1] - sc.M.xy[2 * v + 1]) < 1e-6, `${s}: each point where the print is read`);
    }
    mapUnfold(sc, 1);
    assert.equal(sc.nonFinite, 0);
    let gap = 0;
    for (const E of sc.edges) {
      const P = sc.edges.find((x) => x.edge === D.edges[E.edge].partner), m = E.out.length / 3;
      assert.equal(P.out.length, E.out.length);
      for (let i = 0, j = m - 1; i < m; i++, j--) gap = Math.max(gap, Math.hypot(E.out[3 * i] - P.out[3 * j], E.out[3 * i + 1] - P.out[3 * j + 1], E.out[3 * i + 2] - P.out[3 * j + 2]));
    }
    assert.ok(gap < 2e-6 * sc.frame.radius, `${s}: the two sides of a cut are ${gap} apart on the closed surface`);
    // a cone point's two copies are one point, in the plane of the rim
    for (const c of sc.cones) { const o = sc.cones.find((x) => x.cls === c.cls && x !== c); assert.ok(Math.hypot(c.p[0] - o.p[0], c.p[1] - o.p[1], c.p[2] - o.p[2]) < 1e-9 && Math.abs(c.p[2]) < 1e-9, `${s}: a cone point`); }
    // the closed ball has a front and a back: the print is read on the front, and the eye sees the sheet's underside
    let up = 0, down = 0;
    for (let v = 0; v < sc.n; v++) { if (sc.pos[3 * v + 2] > 1e-6) up++; else if (sc.pos[3 * v + 2] < -1e-6) down++; }
    assert.ok(up > 0.3 * sc.n && down > 0.3 * sc.n && Math.abs(up - down) < 0.02 * sc.n, `${s}: as much of it in front as behind (${up}, ${down})`);
    assert.ok(sc.seenTop < 0.1, `${s}: what the eye sees of the closed ball is the underside of the sheet (${sc.seenTop})`);
  }
});

test('a handle on the closed surface: a round tube, its cuff a circle in the plane across it, clear of the ball', () => {
  for (const [s, key] of CASES) {
    const sc = sceneOf(s), W = handleWorld(key), D = W.D;
    mapUnfold(sc, 1);
    for (const U of W.units) {
      assert.ok(U.R2 - (W.mouths.find((m) => m.unit === W.units.indexOf(U)).inward) >= HANDLE.bend * U.r - 1e-9, `${s}: the tube does not pinch where it turns`);
      assert.ok(U.height > U.r && U.len > 0 && U.lean >= 0 && U.gamma > 0);
    }
    for (const E of sc.edges) {
      const de = D.edges[E.edge];
      if (de.type !== 'cuff') continue;
      const U = W.units[de.unit], M = W.mouths.find((m) => m.unit === de.unit), mid = [U.apex[0] - M.inward * U.o[0], U.apex[1] - M.inward * U.o[1], 0];
      for (let i = 0; i < E.out.length; i += 3) {
        const d = Math.hypot(E.out[i] - mid[0], E.out[i + 1] - mid[1], E.out[i + 2]);
        assert.ok(Math.abs(d - U.r) < 1e-6, `${s}: a point of a cuff is ${d} from its middle, not ${U.r}`);
        // in the plane across the handle: no part of it along the way the tube runs there
        const run = [-U.o[1], U.o[0]];
        assert.ok(Math.abs((E.out[i] - mid[0]) * run[0] + (E.out[i + 1] - mid[1]) * run[1]) < 1e-6, `${s}: the cuff lies in one plane`);
      }
    }
    // (the hole: the middle of each cuff stands off the ball's rim by more than the tube is thick)
    for (const U of W.units) assert.ok(Math.hypot(U.apex[0], U.apex[1]) > Math.tanh(W.rho / 2) + 2 * U.r, `${s}: a hole under the handle`);
  }
});

test('the motion: nothing jumps on the way, where the handles are in the ball opens at once into the book, and a handle\'s foot does not move', () => {
  for (const s of ['o2', 'o33', 'oo', 'ooo']) {
    const sc = sceneOf(s), n = sc.n, STEPS = 240;
    let prev = Float32Array.from(mapUnfold(sc, 0).pos), worst = 0, bad = 0;
    for (let i = 1; i <= STEPS; i++) {
      const now = mapUnfold(sc, i / STEPS).pos;
      bad += sc.nonFinite;
      for (let k = 0; k < 3 * n; k++) { const d = Math.abs(now[k] - prev[k]); if (d > worst) worst = d; }
      prev = Float32Array.from(now);
    }
    assert.equal(bad, 0, `${s}: a bad point on the way`);
    assert.ok(worst < 0.06, `${s}: a point moves ${worst} at one of ${STEPS} steps`);
    const b = HANDLE.book, A = Float32Array.from(mapUnfold(sc, b - 1e-7).pos), B = mapUnfold(sc, b + 1e-7).pos;
    let jump = 0;
    for (let k = 0; k < 3 * n; k++) jump = Math.max(jump, Math.abs(A[k] - B[k]));
    assert.ok(jump < 1e-5, `${s}: ${jump} where the two legs meet`);
    // while the handles go in and out the ball itself stays: the points outside every strip do not move
    const recs = sc.hyp.handle.recs, at1 = Float32Array.from(mapUnfold(sc, 1).pos), mid = mapUnfold(sc, (1 + b) / 2).pos;
    let still = 0, moved = 0;
    for (let v = 0; v < n; v++) {
      const d = Math.hypot(at1[3 * v] - mid[3 * v], at1[3 * v + 1] - mid[3 * v + 1], at1[3 * v + 2] - mid[3 * v + 2]);
      if (recs[v].c < 0) { still++; assert.ok(d === 0, `${s}: a point of the ball moved while a handle did`); } else if (d > 1e-4) moved++;
    }
    assert.ok(still > 0.3 * n && moved > 0.1 * n, `${s}: the ball (${still} points) and the handles (${moved} moving)`);
    assert.ok(creaseAlpha(sc, 0) > 0.99 && creaseAlpha(sc, 1) < 0.01 && creaseAlpha(sc, b) < 0.01, 'the hinge is drawn while the tile bends');
  }
});

test('the mesh of the fold: a grid along every handle, one sheet, no triangle turned over, the outline the tile\'s own', () => {
  for (const s of ['o2', 'oo', 'oooo']) {
    const W = handleWorld(keyOf(s)), M = foldMesh(W, ringsFor(W.cell.k)), F = tileMesh(W, 6);
    for (const mesh of [M, F]) {
      assert.ok(finite(mesh.X) && finite(mesh.uv));
      // counter-clockwise in the flat tile, every one; and their areas add up to the tile's picture
      let turned = 0;
      for (let t = 0; t < mesh.tri.length; t += 3) {
        const a = mesh.tri[t], b = mesh.tri[t + 1], c = mesh.tri[t + 2];
        const d = (mesh.uv[2 * b] - mesh.uv[2 * a]) * (mesh.uv[2 * c + 1] - mesh.uv[2 * a + 1]) - (mesh.uv[2 * b + 1] - mesh.uv[2 * a + 1]) * (mesh.uv[2 * c] - mesh.uv[2 * a]);
        if (!(d >= 0)) turned++;
      }
      assert.equal(turned, 0, `${s}: triangles turned over`);
      // every vertex in the tile, each piece on its side of the hinge
      for (let v = 0; v < mesh.n; v++) {
        const x = [mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]];
        assert.ok(W.D.contains(x, 1e-7 * x[2]), `${s}: a vertex outside the tile`);
        assert.ok(mesh.piece[v] ? x[0] > 0 : x[0] <= 0, `${s}: a vertex on the wrong side of the hinge`);
      }
      // the outline's edges are the edges used once, and every one lies on a side of the tile
      const count = new Map();
      for (let t = 0; t < mesh.tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = mesh.tri[t + e], b = mesh.tri[t + ((e + 1) % 3)], key = a < b ? a * mesh.n + b : b * mesh.n + a; count.set(key, (count.get(key) || 0) + 1); }
      for (const [key, c] of count) {
        assert.ok(c === 1 || c === 2, `${s}: an edge of ${c} triangles`);
        if (c !== 1) continue;
        for (const v of [Math.floor(key / mesh.n), key % mesh.n]) {
          const x = [mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]];
          assert.ok(W.D.edges.some((e) => Math.abs(form(x, e.normal)) < 1e-6 * x[2]), `${s}: an open edge inside the tile`);
        }
      }
      assert.equal(mesh.boundary.length, W.D.edges.length);
    }
    // the strips: a good part of the fold's vertices are a handle's, a row every sixteenth of its way
    const sc = sceneOf(s), inStrip = sc.hyp.handle.recs.filter((r) => r.c >= 0);
    assert.ok(inStrip.length > 0.2 * sc.n);
    const fs = new Set(inStrip.map((r) => Math.round(r.f * RINGS.rows)));
    assert.equal(fs.size, RINGS.rows + 1, `${s}: the rows of a strip`);
    // (a point of the mouth itself is known to be on it to a rounding only, and its share of the handle goes as the root of that)
    for (const r of inStrip) assert.ok(Math.abs(r.f * RINGS.rows - Math.round(r.f * RINGS.rows)) < 2e-2, `${s}: a point of a strip off its rows`);
  }
});

test('his own surface, oo: the first copies come pink, lavender, gold, magenta: two, two, four and four', () => {
  // (the colours by their number in the page's palette of seams: 0 the first handle's cuffs, 3 the stretch under
  //  the second handle, 2 the second handle's cuffs, 1 the rim)
  const order = (s) => { const sc = sceneOf(s), D = handleWorld(keyOf(s)).D, plan = tilingOf(sc).plan; return plan.phases.filter((p) => p.layer === 1).map((ph) => [D.edges[plan.copies[ph.copies[0]].edge].hue, ph.copies.length, +(ph.t1 - ph.t0).toFixed(3)]); };
  assert.deepEqual(order('oo'), [[0, 2, 0.85], [3, 2, 0.85], [2, 4, 0.85], [1, 4, 0.85]]);
  // (one handle: its cuffs, then the rim; three: the three colours of two edges, the cuffs' first, then the fours, then the rim's six)
  assert.deepEqual(order('o2').map((x) => x.slice(0, 2)), [[0, 2], [1, 4]]);
  assert.deepEqual(order('ooo').map((x) => x.slice(0, 2)), [[0, 2], [3, 2], [5, 2], [2, 4], [4, 4], [1, 6]]);
  assert.ok(order('ooo').every((x) => Math.abs(x[2] - FIRST_ALL / 6) < 2e-3), 'six colours share the first layer\'s time');
  // (the rule by itself, on a made-up tile)
  const D = { edges: [{ hue: 4, type: 'inner' }, { hue: 2, type: 'cuff' }, { hue: 2, type: 'cuff' }, { hue: 7, type: 'outer' }, { hue: 7, type: 'outer' }, { hue: 1, type: 'outer' }] };
  const R = firstCopies(D), groups = [{ key: 'c7', edges: [3, 4] }, { key: 'c1', edges: [5] }, { key: 'c2', edges: [1, 2] }, { key: 'c4', edges: [0] }];
  assert.deepEqual(groups.sort(R.firstOrder).map((g) => g.key), ['c1', 'c4', 'c2', 'c7']);
  assert.equal(R.firstKey(D.edges[3]), 'c7');
  assert.equal(R.firstSeconds(4), 0.85);
  assert.equal(R.firstSeconds(14), FIRST_LEAST);
});

test('the pattern: the copies that reach the disc, each once, none on another, covering it; the slides that make them', () => {
  for (const s of SIGS) {
    const sc = sceneOf(s), W = handleWorld(keyOf(s)), D = W.D, T = tilingOf(sc), plan = T.plan, copies = plan.copies;
    assert.ok(copies.length >= 100 && copies.length <= 2400, `${s}: ${copies.length} copies`);
    assert.equal(copies[0].parent, -1);
    for (let i = 1; i < copies.length; i++) assert.ok(copies[i].parent < i && copies[i].depth === copies[copies[i].parent].depth + 1 && copies[i].edge >= 0);
    // no two in one place (the nearest two are a side pairing apart)
    let nearest = Infinity;
    for (let i = 0; i < copies.length; i++) for (let j = i + 1; j < copies.length; j++) nearest = Math.min(nearest, dist(copies[i].centre, copies[j].centre));
    assert.ok(nearest > 0.9, `${s}: two copies ${nearest} apart`);
    // the shown part of the disc is covered, each point by one copy
    const invs = copies.map((c) => inv(c.g));
    let hit = 0, twice = 0, all = 0;
    for (let i = 0; i < 700; i++) {
      const r = 0.97 * Math.sqrt((i + 0.5) / 700), a = i * 2.399963, p = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let c = 0;
      for (const g of invs) { const q = apply(g, p); if (D.contains(q, -1e-6 * q[2])) c++; }
      all++; if (c) hit++; if (c > 1) twice++;
    }
    assert.ok(hit >= 0.995 * all && twice === 0, `${s}: ${hit} of ${all} points of the disc are in a copy, ${twice} in two`);
    // the first layer a colour of edge at a time (his note of Fri 11 Dec 2026, 23:01; until then two crowds, the
    // copies across the cuffs and then those across the rim): every colour that a copy of the first layer crosses
    // has its own phase, every copy of a phase crosses an edge of that colour, no edge is crossed twice (and on a
    // tile of up to four handles every edge is crossed: beyond that some of the first copies lie outside what is
    // shown of the disc), and the colour with the fewest edges comes first
    {
      const first = plan.phases.filter((p) => p.layer === 1), d1 = copies.filter((c) => c.depth === 1), hues = [...new Set(d1.map((c) => D.edges[c.edge].hue))];
      const hueOf = (ph) => [...new Set(ph.copies.map((i) => D.edges[copies[i].edge].hue))];
      assert.equal(first.length, hues.length, `${s}: ${first.length} phases for ${hues.length} colours`);
      assert.ok(first.every((ph) => hueOf(ph).length === 1), `${s}: one colour to a phase`);
      const crossed = first.flatMap((ph) => ph.copies.map((i) => copies[i].edge)).sort((a, b) => a - b);
      assert.equal(crossed.length, d1.length, `${s}: every copy of the first layer has its phase`);
      assert.equal(new Set(crossed).size, crossed.length, `${s}: no edge crossed twice`);
      if (D.edges.length <= 28) assert.deepEqual(crossed, D.edges.map((_, i) => i), `${s}: a copy across every edge of the tile`);
      // (by the edges the tile has of each colour, which on a large tile is more than the copies that are shown)
      const count = new Map();
      for (const e of D.edges) count.set(e.hue, (count.get(e.hue) || 0) + 1);
      const sizes = first.map((ph) => count.get(hueOf(ph)[0]));
      assert.ok(sizes.every((n, i) => i === 0 || n >= sizes[i - 1]), `${s}: the fewest first (${sizes})`);
      assert.ok(first.every((ph, i) => Math.abs(ph.t0 - (i ? first[i - 1].t1 : 0)) < 1e-9 && ph.t1 - ph.t0 >= FIRST_LEAST - 1e-9 && ph.t1 - ph.t0 <= 0.85 + 1e-9), `${s}: one after another, none hurried`);
      assert.ok(first[first.length - 1].t1 <= Math.max(FIRST_ALL, 0.85 * (FIRST_MANY - 1), FIRST_LEAST * first.length) + 1e-9, `${s}: the first layer takes ${first[first.length - 1].t1} s`);
    }
    assert.ok(plan.T > 2 && plan.T < 11, `${s}: the pattern takes ${plan.T} s`);
    mapTiling(sc, 1);
    assert.ok(finite(T.pos) && T.shown === copies.length && T.frame.radius > 0.95 && T.frame.radius <= 1.0001, `${s}: the pattern fills the disc`);
    mapTiling(sc, 0.5);
    assert.ok(finite(T.pos) && T.shown > 1 && T.shown < copies.length);
    assert.ok(tilingLines(sc, 0.5, 1, pageLook(THEME, false)).length > sc.edges.length);
    const words = wordsAt(sc, { t: 0, tile: 0.05 });
    assert.equal(words, 'a slide along its axis');
    mapUnfold(sc, 1);
  }
  // the copies are the same however often they are asked for, and a smaller part of the disc asks for fewer
  const W = handleWorld('h:oo');
  assert.equal(growCopies(W).length, growCopies(W).length);
  assert.ok(growCopies(W, 0.9).length < growCopies(W, SHOW).length);
});

test('the journey: the page\'s figure fades into the closed ball where it stands, its handles and its spikes where the figure\'s are', () => {
  for (const s of ['o2', 'o33', 'o2222', 'oo', 'ooo']) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOnFigure(sc, fig);
    assert.ok(place && place.kind === 'fade', `${s}: ${place && place.kind}`);
    assert.ok(place.sc > 0 && Number.isFinite(place.turn));
    // each cone point takes a feature of its order, each a different one
    const cls = [...new Set(sc.cones.map((c) => c.cls))], got = cls.map((c) => place.match.get(c));
    assert.equal(new Set(got).size, cls.length);
    for (const c of sc.cones) { const f = fig.feats[place.match.get(c.cls)]; assert.ok(f && f.order === c.order, `${s}: a cone point of order ${c.order} takes ${f && f.order}`); }
    // the handles point where the figure's do: each anchor, turned, lies near the far end of one of the figure's loops
    const dirs = fig.pose.tubes.map((tb) => { const q = tb.path[tb.path.length >> 1]; return Math.atan2(q[2] - place.home.c[2], -(q[0] - place.home.c[0])); });
    assert.equal(dirs.length, sc.anchors.length, `${s}: the figure has as many handles`);
    mapUnfold(sc, 1);
    const cf = sc.frame.center;
    for (const a of sc.anchors) {
      const w = place.toWorld([a.xy[0], a.xy[1], 0]), mine = Math.atan2(w[2] - place.home.c[2], -(w[0] - place.home.c[0]));
      const off = Math.min(...dirs.map((d) => Math.abs(Math.atan2(Math.sin(d - mine), Math.cos(d - mine)))));
      assert.ok(off < 0.35, `${s}: a handle stands ${off} rad from the nearest of the figure's`);
    }
    assert.ok(cf.every(Number.isFinite));
    // the layout: three places, the tile in the middle; the first leg, then the handles, then the book
    const L = layoutOf(sc, 1.5), lay = L.lay;
    assert.equal(lay.a, 0.5);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    assert.ok(L.stops.some((x) => x.label === 'handles cut'), `${s}: the place where the handles are in is on the rail`);
    const st = stateWithLead(L, 0.5 * L.lam);
    assert.ok(st.t === 1 && Math.abs(st.w - 1) < 1e-9);
    assert.ok(leadLook(place, 0).page === 1 && leadLook(place, 1).guest === 1);
    // the eye: the page's own frame on the figure, and a frame that holds the tile and then the pattern
    const f0 = frameFor(place, sc.pos, sc.n, 1.1);
    assert.ok(Math.abs(f0.r - place.home.r) < 1e-9, `${s}: the closed ball stands inside the page's own frame`);
    mapUnfold(sc, 0);
    const f1 = frameFor(place, sc.pos, sc.n, 1.1), f2 = frameOverPattern(sc, place, 1.1, 1);
    assert.ok(f1.r >= f0.r - 1e-9 && f2.r >= f1.r - 1e-9 && Number.isFinite(f2.r));
    const paper = paperOf(sc, 0, pageLook(THEME, false), 1);
    assert.ok(paper.style.print && paper.style.printFront[0].every((x, i) => Math.abs(x - THEME.back[i]) < 1e-9), `${s}: the flat tile shows the inside, sand`);
    assert.ok(unfoldLines(sc, 1, pageLook(THEME, false)).length >= sc.edges.length + 1 && unfoldPoints(sc).length === sc.cones.length);
    mapUnfold(sc, 1);
    assert.equal(unfoldPoints(sc).length, sc.cones.length / 2, `${s}: closed, each cone point is one mark`);
  }
});

test('mapUnfoldHandle is the map unfold.js hands over to, and keeps the scene\'s own time', () => {
  const sc = sceneOf('o2');
  mapUnfoldHandle(sc, 0.3);
  assert.equal(sc.t, 0.3);
  const a = Float32Array.from(sc.pos);
  mapUnfold(sc, 0.3);
  assert.deepEqual(Float32Array.from(sc.pos), a);
  mapUnfold(sc, 7); assert.equal(sc.t, 1);
  mapUnfold(sc, -1); assert.equal(sc.t, 0);
  mapUnfold(sc, 1);
  // the middle of the flat tile is the middle of its hinge, and the closed ball is seen from its own middle
  const W = handleWorld('h:o2'), d = toDisc(apply(W.A, [0, 0, 1]));
  assert.ok(d[0] < 0 && Math.abs(d[1]) < 1e-12 && Math.abs(Math.abs(d[0]) - Math.tanh(W.rho / 2)) < 1e-12, 'the cell lies to the left of the hinge, its circle a radius away');
});

test('o× and its class (handles with cross-caps and cone points): key, tile, glide pairings, closed seams, red self-intersection line, first leg and tiling', () => {
  const CROSS_CASES = [
    ['ox', 'h:ox', 1, 1, []],
    ['o2x', 'h:ox2', 1, 1, [2]],
    ['o3x', 'h:ox3', 1, 1, [3]],
    ['o22x', 'h:ox2.2', 1, 1, [2, 2]],
    ['oxx', 'h:oxx', 1, 2, []],
    ['oox', 'h:oox', 2, 1, []],
    ['o2xx', 'h:oxx2', 1, 2, [2]],
  ];
  for (const [s, key, g, c, cones] of CROSS_CASES) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHandle(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    assert.deepEqual(handleParts(key), { handles: g, cross: c, cones });
    const W = handleWorld(key), D = W.D, ne = D.edges.length, k = 4 * g + 2 * c + cones.length;
    assert.equal(W.cell.k, k);
    assert.equal(ne, 2 * k - 4);
    const wantArea = 2 * Math.PI * (2 * g - 2 + c + cones.reduce((a, n) => a + 1 - 1 / n, 0));
    assert.ok(Math.abs(D.area - wantArea) < 1e-6 * wantArea, `${s}: area`);
    for (let e = 0; e < ne; e++) {
      const E = D.edges[e], p = E.partner;
      assert.equal(E.kind, 'cut');
      assert.equal(E.motion.kind, E.type === 'cross' ? 'glide' : 'translation', `${s}: side ${e}`);
      assert.equal(E.flip, E.type === 'cross' ? 1 : 0);
      assert.ok(p >= 0 && D.edges[p].partner === e && p !== e);
      const a = D.verts[e], b = D.verts[(e + 1) % ne], pa = D.verts[p], pb = D.verts[(p + 1) % ne], tol = 1e-4 * (1 + D.radius ** 4);
      if (E.flip) assert.ok(dist(apply(E.g, pa), a) < tol && dist(apply(E.g, pb), b) < tol, `${s}: glide side ${e}`);
      else assert.ok(dist(apply(E.g, pa), b) < tol && dist(apply(E.g, pb), a) < tol, `${s}: slide side ${e}`);
    }

    const sc = buildUnfold(key);
    assert.ok(sc && sc.hyp && sc.hyp.handle, s);
    assert.equal(sheetIsSolid(sc), false, `${s}: sheet passes through itself`);
    assert.equal(sc.axis.length, c, `${s}: ${c} red self-intersection line(s) at t=1`);
    assert.ok(sc.print && sc.print.tex && sc.print.tex.data.length > 0, `${s}: print`);

    // Smooth motion from 0 to 1, zero nonFinite, closed cuts (including antipodal cross-cap seams).
    let prev = Float32Array.from(mapUnfold(sc, 0).pos), worst = 0, bad = 0;
    assert.equal(sc.axis.length, 0, `${s}: no self-intersection line when flat`);
    for (let i = 1; i <= 120; i++) {
      const now = mapUnfold(sc, i / 120).pos;
      bad += sc.nonFinite;
      for (let j = 0; j < now.length; j++) worst = Math.max(worst, Math.abs(now[j] - prev[j]));
      prev = Float32Array.from(now);
    }
    assert.equal(bad, 0, `${s}: nonFinite`);
    assert.ok(worst < 0.09, `${s}: max step ${worst}`);
    mapUnfold(sc, HANDLE.book);
    assert.equal(sc.axis.length, 0, `${s}: no self-intersection line at cuts open`);

    mapUnfold(sc, 1);
    assert.equal(sc.axis.length, c);
    for (const ax of sc.axis) assert.ok(finite(ax) && ax.length === 27);
    let gap = 0;
    for (const E of sc.edges) {
      const de = D.edges[E.edge], P = sc.edges.find((x) => x.edge === de.partner), m = E.out.length / 3;
      for (let i = 0; i < m; i++) {
        const j = de.flip ? i : m - 1 - i;
        gap = Math.max(gap, Math.hypot(E.out[3 * i] - P.out[3 * j], E.out[3 * i + 1] - P.out[3 * j + 1], E.out[3 * i + 2] - P.out[3 * j + 2]));
      }
    }
    assert.ok(gap < 2e-6 * sc.frame.radius, `${s}: closed seam gap ${gap}`);

    // First leg places onto the figure smoothly and tracks the cross-cap red line(s).
    const fig = figureOf(s), pl = placeOnFigure(sc, fig);
    assert.ok(pl && Array.isArray(pl.sets) && pl.sets.length > 0 && pl.pinch.length === c, `${s}: lead sets and pinch`);
    for (const w of [0, 0.25, 0.5, 0.85, 1]) {
      mapLead(sc, pl, w);
      assert.equal(sc.nonFinite, 0, `${s}: mapLead nonFinite at ${w}`);
      assert.equal(sc.axis.length, c, `${s}: axis kept at w=${w}`);
    }

    // Tiling fills the disc and covers it without overlap.
    mapUnfold(sc, 0);
    const T = tilingOf(sc);
    assert.ok(T.plan.copies.length >= 100 && T.plan.copies.length <= 2400, `${s}: ${T.plan.copies.length} copies`);
    assert.ok(T.plan.copies.some((cp) => cp.flip === 1), `${s}: tiling has orientation-reversing copies`);
    mapTiling(sc, 1);
    assert.ok(finite(T.pos) && T.shown === T.plan.copies.length && T.frame.radius > 0.95);
    const invs = T.plan.copies.map((cp) => inv(cp.g));
    let hit = 0, twice = 0;
    for (let i = 0; i < 400; i++) {
      const r = 0.97 * Math.sqrt((i + 0.5) / 400), a = i * 2.399963, p = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let cnt = 0;
      for (const gm of invs) { const q = apply(gm, p); if (D.contains(q, -1e-6 * q[2])) cnt++; }
      if (cnt) hit++;
      if (cnt > 1) twice++;
    }
    assert.ok(hit >= 0.99 * 400 && twice === 0, `${s}: disc coverage ${hit}/400, twice ${twice}`);
    mapUnfold(sc, 1);
  }
});

test('a surface with handles and funnels (o^g f^m with optional cone points / cross-caps): tile, collars, fade, lead, and disc tiling', () => {
  const FUNNEL_CASES = [
    ['of', 'h:of', 1, 0, 1, []],
    ['off', 'h:off', 1, 0, 2, []],
    ['oof', 'h:oof', 2, 0, 1, []],
    ['ooff', 'h:ooff', 2, 0, 2, []],
    ['2of', 'h:o2f', 1, 0, 1, [2]],
    ['3of', 'h:o3f', 1, 0, 1, [3]],
    ['3off', 'h:o3ff', 1, 0, 2, [3]],
    ['23of', 'h:o2.3f', 1, 0, 1, [2, 3]],
    ['oxf', 'h:oxf', 1, 1, 1, []],
  ];
  for (const [s, key, g, c, f, cones] of FUNNEL_CASES) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHandle(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    const parts = handleParts(key);
    assert.equal(parts.handles, g, `${s}: handles`);
    assert.equal(parts.cross || 0, c, `${s}: cross`);
    assert.equal(parts.funnels || 0, f, `${s}: funnels`);
    assert.deepEqual(parts.cones, cones, `${s}: cones`);

    const W = handleWorld(key), D = W.D;
    assert.equal(W.cell.k, 4 * g + 2 * c + 2 * f + cones.length, `${s}: cell sides`);
    assert.equal(D.edges.filter((e) => e.kind === 'open').length, 2 * f, `${s}: open funnel sides`);
    const want = 2 * Math.PI * (2 * g + c + f - 2 + cones.reduce((a, n) => a + 1 - 1 / n, 0));
    assert.ok(Math.abs(D.area - want) < 1e-6 * want, `${s}: area ${D.area} vs ${want}`);

    const sc = buildUnfold(key);
    assert.ok(sc, `${s}: buildUnfold`);
    assert.deepEqual(sc.fade?.k, [0, 1, FUNNEL_FADE], `${s}: keeps FUNNEL_FADE`);
    assert.ok(sc.M.fade && sc.M.fade.some((v) => v > 0.9), `${s}: collar vertices have fade`);

    // Smooth motion from flat tile to closed surface with open funnel collars and zero nonFinite.
    let bad = 0, worst = 0;
    mapUnfold(sc, 0);
    let prev = Float32Array.from(sc.pos);
    for (let i = 1; i <= 240; i++) {
      const m = mapUnfold(sc, i / 240);
      bad += m.nonFinite;
      let d = 0;
      for (let q = 0; q < m.pos.length; q += 3) d = Math.max(d, Math.hypot(m.pos[q] - prev[q], m.pos[q + 1] - prev[q + 1], m.pos[q + 2] - prev[q + 2]));
      worst = Math.max(worst, d / sc.frame.radius);
      prev = Float32Array.from(m.pos);
    }
    assert.equal(bad, 0, `${s}: nonFinite`);
    assert.ok(worst < 0.07, `${s}: max step ${worst}`);
    const b = HANDLE.book, A = Float32Array.from(mapUnfold(sc, b - 1e-7).pos), B = mapUnfold(sc, b + 1e-7).pos;
    let jump = 0;
    for (let k = 0; k < 3 * sc.n; k++) jump = Math.max(jump, Math.abs(A[k] - B[k]));
    assert.ok(jump < 1e-5, `${s}: ${jump} where the two legs meet`);

    // Closed handle and cross-cap seams meet at t=1 (open funnel rims remain open).
    mapUnfold(sc, 1);
    let gap = 0;
    for (const E of sc.edges) {
      const de = D.edges[E.edge];
      if (de.kind === 'open') continue;
      const P = sc.edges.find((x) => x.edge === de.partner), m = E.out.length / 3;
      for (let i = 0; i < m; i++) {
        const j = de.flip ? i : m - 1 - i;
        gap = Math.max(gap, Math.hypot(E.out[3 * i] - P.out[3 * j], E.out[3 * i + 1] - P.out[3 * j + 1], E.out[3 * i + 2] - P.out[3 * j + 2]));
      }
    }
    assert.ok(gap < 2e-6 * sc.frame.radius, `${s}: closed seam gap ${gap}`);

    // First leg places onto the 3D Surface mesh cleanly with zero nonFinite.
    const fig = figureOf(s), pl = placeOnFigure(sc, fig);
    assert.ok(pl && Array.isArray(pl.sets) && pl.sets.length > 0, `${s}: lead sets`);
    for (const w of [0, 0.25, 0.5, 0.85, 1]) {
      mapLead(sc, pl, w);
      assert.equal(sc.nonFinite, 0, `${s}: mapLead nonFinite at ${w}`);
    }

    // Tiling fills the disc cleanly without overlap and carries open edges + no fill.
    mapUnfold(sc, 0);
    const T = tilingOf(sc);
    assert.equal(T.plan.fill, null, `${s}: no fill when open funnel sides exist`);
    assert.ok(T.plan.copies.length >= 100 && T.plan.copies.length <= 2400, `${s}: ${T.plan.copies.length} copies`);
    mapTiling(sc, 1);
    assert.ok(finite(T.pos) && T.shown === T.plan.copies.length && T.frame.radius > 0.95);
    const invs = T.plan.copies.map((cp) => inv(cp.g));
    let twice = 0, inCore = 0, coreHit = 0;
    for (let i = 0; i < 400; i++) {
      const r = 0.97 * Math.sqrt((i + 0.5) / 400), a = i * 2.399963, p = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let cnt = 0;
      for (const gm of invs) { const q = apply(gm, p); if (D.contains(q, -1e-6 * q[2])) cnt++; }
      if (cnt > 1) twice++;
      if (cnt && r < 0.7) coreHit++;
      if (r < 0.7) inCore++;
    }
    assert.equal(twice, 0, `${s}: tiling overlap count ${twice}`);
    assert.ok(coreHit >= 0.35 * inCore, `${s}: convex-core coverage ${coreHit}/${inCore}`);
    mapUnfold(sc, 1);
  }
});

test('staggered unfolding tiles and pseudo-3D z tiers prevent crossing across handle surfaces (n-1214-160818)', () => {
  const SWEEP = ['oo', 'ooo', 'oooo', 'ooooooo', 'of', 'off', 'ox', 'o2', 'o33'];
  for (const s of SWEEP) {
    const sc = buildUnfold(keyOf(s)), T = tilingOf(sc), plan = T.plan, D = plan.D;
    // 1. Multi-copy phases stagger their copies' [t0, t1] across [ph.t0, ph.t1] and assign positive lift to over-paper copies.
    for (let pIdx = 0; pIdx < plan.phases.length; pIdx++) {
      const ph = plan.phases[pIdx];
      if (ph.copies.length < 2) continue;
      const cs = ph.copies.map((i) => plan.copies[i]);
      const t0s = new Set(cs.map((c) => c.t0.toFixed(6)));
      assert.equal(t0s.size, cs.length, `${s} phase ${pIdx}: every copy has its own launch time`);
      for (const c of cs) {
        assert.ok(c.t0 >= ph.t0 - 1e-9 && c.t1 <= ph.t1 + 1e-9 && c.t1 > c.t0, `${s} copy ${c.index}: within phase bounds`);
        const kind = D.edges[c.edge].motion.kind;
        if (kind === 'reflection' || kind === 'glide') assert.equal(c.lift, 0, `${s} copy ${c.index}: under-paper copy stays unlifted`);
        else assert.ok(c.lift > 0.005, `${s} copy ${c.index}: over-paper copy has pseudo-3D lift (${c.lift})`);
      }
      // 2-copy non-final phases (e.g., oooo's c0/c3/c5/c7) do not fly simultaneously.
      if (cs.length === 2 && pIdx < plan.phases.length - 1) {
        const sorted = cs.slice().sort((a, b) => a.t0 - b.t0);
        assert.ok(sorted[1].t0 >= sorted[0].t1 - 1e-9, `${s} phase ${pIdx}: 2-copy phase flies sequentially`);
      }
    }

    // 2. Along the pattern, cruising over-paper copies never share a lift height while simultaneously in flight,
    //    their z stays strictly above the z=0 plane, and outlines match their tiles' lifted z.
    mapUnfold(sc, 0);
    for (const u of [0.05, 0.142, 0.3, 0.45, 0.6, 0.72, 0.85, 0.95]) {
      mapTiling(sc, u);
      const tau = u * plan.T;
      const cruising = [];
      for (let k = 1; k < plan.copies.length; k++) {
        if (T.state[k] !== 1) continue;
        const c = plan.copies[k], sVal = T.sOf[k];
        if (!(c.lift > 0)) continue;
        let zmin = Infinity, zmax = -Infinity;
        for (let v = T.off[k]; v < T.off[k + 1]; v++) {
          const z = T.pos[3 * v + 2];
          if (z < zmin) zmin = z;
          if (z > zmax) zmax = z;
        }
        assert.ok(zmin > 0 && zmax < 0.2, `${s} u=${u} copy ${k}: lifted cleanly above z=0 (${zmin.toFixed(5)}..${zmax.toFixed(5)})`);
        if (sVal >= 0.2 && sVal <= 0.8) cruising.push(c);
      }
      for (let i = 0; i < cruising.length; i++) {
        for (let j = i + 1; j < cruising.length; j++) {
          const minGap = cruising[i].depth === 1 && cruising[j].depth === 1 ? 4e-3 : 1e-4;
          assert.ok(Math.abs(cruising[i].lift - cruising[j].lift) > minGap,
            `${s} u=${u} (tau=${tau.toFixed(2)}): simultaneous cruising copies ${cruising[i].index} & ${cruising[j].index} have distinct heights (${cruising[i].lift.toFixed(5)} vs ${cruising[j].lift.toFixed(5)})`);
        }
      }
      // Outlines sit at their own copy's lifted z, never flat at z=0 while the copy is lifted.
      for (const L of T.outlines) {
        if (!L.shown || !L.moving) continue;
        const c = plan.copies[L.copy];
        if (!(c.lift > 0)) continue;
        let maxOz = 0;
        for (let i = 2; i < L.out.length; i += 3) maxOz = Math.max(maxOz, L.out[i]);
        assert.ok(maxOz > 0, `${s} u=${u}: moving outline for copy ${L.copy} carries pseudo-3D z`);
      }
    }
    // At rest (u=1), every copy and outline lands flat on z=0.
    mapTiling(sc, 1);
    for (let i = 2; i < T.pos.length; i += 3) assert.equal(T.pos[i], 0, `${s}: landed pos flat`);
    mapUnfold(sc, 1);
  }
});

test('Klein chart (n-1213-144039): handle, funnel, and cross-cap handle scenes fold, tile, and morph in Klein coordinates', () => {
  const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
  for (const s of ['oo', 'oooo', 'of', 'ox']) {
    const k = keyOf(s);
    const sd = buildUnfold(k, { chart: 'disc' });
    const sk = buildUnfold(k, { chart: 'klein' });
    assert.ok(sd && sk && sk.hyp.chart === 'klein', `${s}: Klein handle scene`);
    for (const t of [0, 0.6, 1]) {
      mapUnfold(sd, t);
      mapUnfold(sk, t);
      assert.equal(sk.nonFinite, 0, `${s} t=${t}: finite`);
      for (let v = 0; v < sk.n; v += Math.max(1, Math.floor(sk.n / 40))) {
        const px = sd.pos[3 * v], py = sd.pos[3 * v + 1], pz = sd.pos[3 * v + 2];
        const f = 2 / (1 + px * px + py * py + pz * pz);
        near(sk.pos[3 * v], px * f, 1e-4, `${s} t=${t} v=${v}: x`);
        near(sk.pos[3 * v + 1], py * f, 1e-4, `${s} t=${t} v=${v}: y`);
        near(sk.pos[3 * v + 2], pz * f, 1e-4, `${s} t=${t} v=${v}: z`);
      }
    }
    mapUnfold(sk, 0);
    const T = tilingOf(sk);
    assert.equal(T.plan.chart, 'klein', `${s}: Klein handle plan`);
    assert.ok(T.copies.length >= 100, `${s}: copies (${T.copies.length})`);
    mapTiling(sk, 0.35);
    assert.ok(finite(T.pos) && T.frame.radius > 0);
    mapTiling(sk, 1);
    for (let i = 2; i < T.pos.length; i += 3) assert.equal(T.pos[i], 0, `${s}: landed flat`);
    mapUnfold(sk, 1);
    const pl = placeOnFigure(sk, figureOf(s));
    assert.ok(pl && pl.sets, `${s}: handleLeadSets in Klein`);
    mapLead(sk, pl, 0);
    assert.ok(finite(sk.pos), `${s}: finite lead w=0`);
    mapUnfold(sk, 1);
  }
});

test('handles with mirrors, cusps, funnels, and cross-caps (n-1214-131309 o∗∗ and peers): tile, disc/Klein fold, tiling, and 3D lead', () => {
  for (const s of ['o**', 'o*', 'oi', 'oii', 'o*i', 'o*2', 'o*2i', 'o*23', 'o2*3', 'oo*', 'ox*', 'of*']) {
    const key = keyOf(s);
    assert.ok(key && canUnfoldHandle(key), `${s} -> ${key}`);
    const W = handleWorld(key), D = W.D;
    assert.ok(D.contains(D.centre) && D.area > 0, `${s}: positive area`);
    for (let e = 0; e < D.edges.length; e++) {
      const E = D.edges[e];
      if (E.kind === 'mirror' || E.kind === 'open') assert.equal(E.partner, e, `${s}: mirror/open self-partner`);
      else assert.ok(E.partner >= 0 && D.edges[E.partner].partner === e, `${s}: cut partner`);
    }
    for (const chart of ['disc', 'klein']) {
      const sc = buildUnfold(key, { chart });
      assert.ok(sc, `${s} (${chart}): builds`);
      for (const t of [0, 0.35, 0.6, 0.85, 1]) {
        mapUnfold(sc, t);
        assert.equal(sc.nonFinite, 0, `${s} (${chart}) t=${t}: finite`);
      }
      const T = tilingOf(sc);
      assert.ok(T.copies.length >= 40, `${s} (${chart}): copies (${T.copies.length})`);
      mapTiling(sc, 1);
      assert.ok(finite(T.pos), `${s} (${chart}): tiling finite`);
      const pl = placeOnFigure(sc, figureOf(s));
      assert.ok(pl && pl.sets && pl.sets.length > 0, `${s} (${chart}): handleLeadSets`);
      for (const u of [0, 0.5, 1]) {
        mapLead(sc, pl, u);
        assert.equal(sc.nonFinite, 0, `${s} (${chart}) lead u=${u}: finite`);
      }
    }
  }
});
