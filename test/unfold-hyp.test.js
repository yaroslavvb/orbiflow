// Unfold on a hyperbolic surface (his note of Tue 8 Dec 2026, 13:54: "get the unfolding for the hyperbolic surfaces
// ... get some of the hyperbolic surfaces in the mix and get the similar unfolding functionality implemented for
// them"). src/unfold-hyp.js makes the scene from The Folding: hyperbolic in the shape of unfold.js's, and unfold.js
// plays it. These tests hold the key, the scene's shape, the journey from the page's figure to the pattern, and the
// eye, in node; tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UNFOLD_IDS, canUnfold, buildUnfold, mapUnfold, unfoldLines, unfoldPoints, unfoldMarkers, paperOf, pageLook, seenTop, creaseAlpha,
  tilingOf, mapTiling, tilingLines, tilingMarkers, layoutOf, stateWithLead, wordsAt,
  placeOnFigure, mapLead, leadLook, leadSecondsOf, frameFor, frameOverPattern, eyeFor,
} from '../src/unfold.js';
import { hypUnfoldKey, canUnfoldHyp, buildUnfoldHyp, patternDisc, DENSITY } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build, pose } from '../src/figure.js';

const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const ROOM = 1.16;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const keyOf = (s) => hypUnfoldKey(sigOf(makeModel(parseSignature(s))));
const scenes = new Map(), figures = new Map(), places = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
/** The page's own figure of a surface as the Surface shows it, and its features: what page.js hands the view. */
const figureOf = (s) => {
  if (!figures.has(s)) {
    const m = makeModel(parseSignature(s)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    figures.set(s, { pose: pose(build(view), view), feats: featuresOf(m) });
  }
  return figures.get(s);
};
const placeOf = (s) => { if (!places.has(s)) places.set(s, placeOnFigure(sceneOf(s), figureOf(s))); return places.get(s); };

/**
 * A pillow: every side of the cell glued. A kaleidoscope: none. Between: cone points inside one mirror; and, since
 * Fri 11 Dec 2026 (his ask that day, "try to find add unfolding animations to the missing categories"), a sphere
 * with several mirrors, whose cell has a stretch of glued sides between each two of them: ∗∗∗, the pair of pants
 * with a mirror round each leg, is a right-angled hexagon doubled along three of its sides.
 */
const SEVERAL = ['***', '*22*', '*3*', '2**'];
const PILLOWS = ['237', '2223', '3333', '22222', '433', '2,3,13'], KALEIDOSCOPES = ['*237', '*2223', '*3333'], POUCHES = ['3*4', '23*', '2*23', '33*22', ...SEVERAL];
const ALL = [...PILLOWS, ...KALEIDOSCOPES, ...POUCHES];

test('the key: a hyperbolic surface that is a kaleidoscope\'s cell doubled has one, by its signature, and no other surface', () => {
  const want = {
    237: 'h:2.3.7', 2223: 'h:2.2.2.3', 3333: 'h:3.3.3.3', 22222: 'h:2.2.2.2.2', 222222: 'h:2.2.2.2.2.2', 433: 'h:4.3.3', '2,3,13': 'h:2.3.13', '2,3,30': 'h:2.3.30',
    '*237': 'h:*2.3.7', '*2223': 'h:*2.2.2.3', '*3333': 'h:*3.3.3.3', '*22222': 'h:*2.2.2.2.2',
    '3*4': 'h:3*4', '4*3': 'h:4*3', '23*': 'h:2.3*', '333*': 'h:3.3.3*', '2*23': 'h:2*2.3', '33*22': 'h:3.3*2.2',
  };
  for (const [s, key] of Object.entries(want)) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
  // several mirrors: a star for each, with its corners
  for (const [s, key] of Object.entries({ '***': 'h:***', '*22*': 'h:*2.2*', '*3*': 'h:*3*', '2**': 'h:2**', '****': 'h:****', '*2*2*2': 'h:*2*2*2' })) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
  // funnels: an f for each, after the mirrors; half funnels on the one mirror: a bar for each
  for (const [s, key] of Object.entries({ fff: 'h:fff', '23f': 'h:2.3f', '222f': 'h:2.2.2f', ffff: 'h:ffff', '2f*': 'h:2*f', '*|*|*': 'h:*|||' })) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
  // no key: a surface that is all funnel (ff, 22f: what is left inside its waists has no area); a cross-cap; corners
  // that lie evenly about no line (round one mirror, or round one of two); a handle beside a cusp, a mirror or a
  // funnel (a closed surface with handles has its own: test/unfold-handle.test.js); the frieze 22∞, which is flat
  // (it has its own too: test/unfold-open.test.js).
  // (A cusp, and a mirror's corner at infinity, have a key since Fri 11 Dec 2026: test/unfold-cusp.test.js)
  for (const s of ['oi', 'o*', '22i', 'ff', '22f', 'of', 'off', '23x', '2*234', '*234*']) assert.equal(keyOf(s), null, s);
  assert.equal(keyOf('o33'), 'h:o3.3');
  // nor a flat surface or a sphere (the page asks only for a hyperbolic one; the answer is no all the same)
  for (const sig of [{ orders: [2, 2, 2, 2], handles: 0, mirrors: [] }, { orders: [2, 3, 6], handles: 0, mirrors: [] }, { orders: [2, 3, 5], handles: 0, mirrors: [] }, { orders: [], handles: 0, mirrors: [[2, 3, 6]] }, { orders: [], handles: 1, mirrors: [] }, { orders: [2, 3, 7], handles: 0, mirrors: [], bad: true }, null, undefined, {}]) assert.equal(hypUnfoldKey(sig), null, JSON.stringify(sig));
  // what is no key
  // (two mirrors with nothing between them and no corner are the flat tube ∗∗: no hyperbolic key)
  for (const k of ['2222', 'o', '*632', '237', 'h:', 'h:2.3.6', 'h:2..3', 'h:x', 'h:2.3.7 ', 'H:2.3.7', 'h:2.3.7*4*5', 'h:**', 'h:*2.3.4*', 'h:ff', 'h:2.2f', 'h:f', 'h:*||', 'h:2.3.7|', 'h:f*', '', null, undefined, 7, 'toString']) {
    assert.equal(canUnfoldHyp(k), false, String(k));
    assert.equal(buildUnfoldHyp(k), null, String(k));
  }
  // the seventeen stay the seventeen, and are the plane's
  assert.equal(UNFOLD_IDS.length, 17);
  for (const id of UNFOLD_IDS) { assert.ok(canUnfold(id)); assert.equal(canUnfoldHyp(id), false); }
  assert.equal(canUnfold('h:2.3.6'), false);
  assert.equal(buildUnfold('h:2.3.6'), null);
});

test('the scene has the shape of a flat surface\'s: what the view and unfold.js read of it is there', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), key = keyOf(s);
    assert.ok(sc && sc.hyp, s);
    assert.equal(sc.id, key);
    assert.equal(sc.t, 1, `${s}: left closed, as the view opens on it`);
    assert.equal(sc.nonFinite, 0);
    const pouch = POUCHES.includes(s), kal = KALEIDOSCOPES.includes(s);
    assert.equal(sc.group.fold, kal ? 'disc' : 'hinge');
    assert.ok(typeof sc.group.shape === 'string' && sc.group.shape.length > 0);
    assert.equal(sc.duration, kal ? 0 : 6);
    assert.equal(sc.fold.still, kal);
    assert.ok(sc.n > 200 && sc.pos.length === 3 * sc.n && sc.M.xy.length === 2 * sc.n && sc.M.cell.length === sc.n && sc.M.tri.length % 3 === 0 && sc.M.tri.length > 300, `${s}: the mesh`);
    assert.ok(sc.frame && sc.frame.radius > 0 && finite(sc.frame.center));
    assert.ok(sc.size > 0 && sc.hyp.flat.radius > 0 && sc.hyp.flat.radius < 1, `${s}: the flat tile's frame, inside the disc`);
    assert.deepEqual([sc.cuts, sc.cutsFlat, sc.axis], [[], [], []]);
    // every line has its points and its piece; a seam its colour and its number, a mirror neither
    assert.ok(sc.edges.length >= 3);
    for (const e of sc.edges) {
      assert.equal(e.out.length, e.X.length); assert.equal(e.cells.length, e.X.length / 3); assert.ok(finite(e.out));
      if (e.mirror) { assert.equal(e.seam, -1); assert.equal(e.color, null); } else { assert.ok(e.seam >= 0 && e.color.length === 3); assert.equal(sc.seamOf.get(e.edge), e.seam); }
    }
    assert.equal(sc.edges.some((e) => e.mirror), kal || pouch, `${s}: mirrors`);
    assert.equal(sc.edges.some((e) => !e.mirror), !kal, `${s}: seams`);
    assert.equal(sc.creases.length > 0, !kal);
    for (const c of sc.creases) assert.ok(finite(c.out) && Number.isInteger(c.cell));
    // the marked points: of the orders the signature has, each class one point of the orbifold
    const feats = featuresOf(makeModel(parseSignature(s))).filter((f) => f.kind === 'cone' || f.kind === 'corner');
    const classes = new Map();
    for (const c of sc.cones) { assert.ok(finite(c.p)); if (!classes.has(c.cls)) classes.set(c.cls, c); else { assert.equal(classes.get(c.cls).order, c.order); assert.equal(classes.get(c.cls).onMirror, c.onMirror); } }
    const count = (list, f) => list.filter(f).length;
    for (const kind of ['cone', 'corner']) for (const order of new Set(feats.map((f) => f.order))) {
      assert.equal(count([...classes.values()], (c) => c.onMirror === (kind === 'corner') && c.order === order), count(feats, (f) => f.kind === kind && f.order === order), `${s}: the ${kind}s of order ${order}`);
    }
    // the print: a print of shapes over the tile, as the renderer takes it
    assert.ok(sc.print && sc.print.mode === 3 && sc.print.kind === 'shapes' && sc.print.tex.data.length === sc.print.tex.size ** 2);
    assert.equal(sc.printU, sc.print);
    // the side of the sheet the closed surface shows: a pillow closes over the top of its tile, a kaleidoscope's tile lies as it is
    near(sc.seenTop, kal ? 1 : 0, 0.02, `${s}: seenTop`);
    assert.equal(seenTop(sc), sc.seenTop);
  }
  // (the cell's triangles: in rings, as the ball wants them: fan.js; test/unfold-ball.test.js holds how round that is)
  assert.equal(DENSITY, 'fan');
});

test('the fold: flat in the Poincaré disc at 0, the closed surface at 1, finite between, and what the lines show of it', () => {
  const look = pageLook(THEME, false);
  for (const s of ALL) {
    const sc = sceneOf(s), kal = KALEIDOSCOPES.includes(s);
    mapUnfold(sc, 0);
    assert.equal(sc.t, 0);
    for (let v = 0; v < sc.n; v++) { near(sc.pos[3 * v], sc.M.xy[2 * v], 1e-6); near(sc.pos[3 * v + 1], sc.M.xy[2 * v + 1], 1e-6); near(sc.pos[3 * v + 2], 0, 1e-7); }
    for (let v = 0; v < sc.n; v++) assert.ok(Math.hypot(sc.pos[3 * v], sc.pos[3 * v + 1]) < 1, `${s}: the tile lies in the disc`);
    const flat = { c: sc.frame.center.slice(), r: sc.frame.radius };
    near(flat.r, sc.hyp.flat.radius, 1e-12);
    for (const t of [0.15, 0.4, 0.75]) { mapUnfold(sc, t); assert.equal(sc.nonFinite, 0); assert.ok(finite(sc.pos)); for (const e of sc.edges) assert.ok(finite(e.out)); }
    mapUnfold(sc, 1);
    if (!kal) {
      // closed, the whole sheet lies over and under the one cell it was folded onto: the foot on the paper of every
      // point of it (down the line at right angles to the paper) is in that cell
      const root = sc.hyp.mesh.pieces[sc.hyp.mesh.root];
      for (let v = 0; v < sc.n; v++) {
        const X = sc.pos[3 * v], Y = sc.pos[3 * v + 1], Z = sc.pos[3 * v + 2], q = 1 + X * X + Y * Y + Z * Z, kx = (2 * X) / q, ky = (2 * Y) / q, w = 1 / Math.sqrt(1 - kx * kx - ky * ky);
        for (const nn of root.normals) assert.ok(kx * w * nn[0] + ky * w * nn[1] - w * nn[2] > -1e-5, `${s}: closed, a point of the sheet lies beside the cell`);
      }
      // (and flat, it does not: the flaps lie round the cell)
      mapUnfold(sc, 0);
      let beside = 0;
      for (let v = 0; v < sc.n; v++) {
        const X = sc.pos[3 * v], Y = sc.pos[3 * v + 1], q = 1 + X * X + Y * Y, kx = (2 * X) / q, ky = (2 * Y) / q, w = 1 / Math.sqrt(1 - kx * kx - ky * ky);
        if (root.normals.some((nn) => kx * w * nn[0] + ky * w * nn[1] - w * nn[2] < -1e-5)) beside++;
      }
      assert.ok(beside > 0.2 * sc.n, `${s}: flat, the flaps lie beside the cell (${beside} of ${sc.n} points)`);
      mapUnfold(sc, 1);
      // the marked points of one class have met, in the paper's plane where they are cone points
      for (const a of sc.cones) for (const b of sc.cones) if (a.cls === b.cls) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < 1e-6, `${s}: a point of the surface in two places`);
      for (const c of sc.cones) if (!c.onMirror) near(c.p[2], 0, 1e-7, `${s}: a cone point lies in the paper's plane`);
      // the two sides of a seam lie on each other: every sample of a seam's line has one of another line of its colour on it
      for (const e of sc.edges) {
        if (e.mirror) continue;
        const others = sc.edges.filter((o) => o !== e && o.seam === e.seam), same = others.length ? others : [e];
        let worst = 0;
        for (let i = 0; i < e.out.length; i += 3) {
          let d = Infinity;
          for (const o of same) for (let j = 0; j < o.out.length - 3; j += 3) {
            // (the distance to the other line's stretch from sample j to the next)
            const ax = o.out[j], ay = o.out[j + 1], az = o.out[j + 2], bx = o.out[j + 3] - ax, by = o.out[j + 4] - ay, bz = o.out[j + 5] - az;
            const px = e.out[i] - ax, py = e.out[i + 1] - ay, pz = e.out[i + 2] - az, L = bx * bx + by * by + bz * bz, u = L > 0 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / L)) : 0;
            d = Math.min(d, Math.hypot(px - u * bx, py - u * by, pz - u * bz));
          }
          worst = Math.max(worst, d);
        }
        assert.ok(worst < 2e-3 * sc.size, `${s}: a seam stands open by ${worst}`);
      }
    }
    // the lines: creases dashed while the sheet bends and gone when it is closed; the seams, then the mirrors
    mapUnfold(sc, 0.2);
    const bent = unfoldLines(sc, 1, look), nSeam = sc.edges.filter((e) => !e.mirror).length, nMir = sc.edges.length - nSeam;
    assert.equal(bent.filter((l) => l.dashed).length, sc.creases.length);
    assert.equal(bent.length, sc.creases.length + sc.edges.length);
    assert.equal(creaseAlpha(sc, 0.2), 1);
    mapUnfold(sc, 1);
    const shut = unfoldLines(sc, 1, look);
    assert.equal(shut.length, sc.edges.length, `${s}: closed, no crease is drawn`);
    assert.deepEqual(shut.slice(nSeam).map((l) => l.color), new Array(nMir).fill(look.mirror), 'the mirrors last, in the page\'s red');
    for (const l of shut.slice(0, nSeam)) assert.ok(look.seams.includes(l.color), 'a seam in one of the page\'s seam colours');
    // the marks for the page to draw, and The Folding's own
    const pts = unfoldPoints(sc);
    assert.equal(pts.length, new Set(sc.cones.map((c) => c.cls)).size, `${s}: closed, one mark for each point of the surface`);
    assert.equal(unfoldMarkers(sc, 1, look).length, pts.length);
    mapUnfold(sc, 0);
    assert.equal(unfoldPoints(sc).length, sc.cones.length, `${s}: flat, every copy of a point has its mark`);
    mapUnfold(sc, 1);
  }
});

test('the sheet has the figure\'s colours and The Folding: hyperbolic\'s print', () => {
  const look = pageLook(THEME, false);
  for (const s of ['2223', '*237', '3*4']) {
    const sc = sceneOf(s), p1 = paperOf(sc, 1, look, 1), p0 = paperOf(sc, 0, look, 1);
    assert.equal(p1.style.print, sc.print);
    assert.equal(p1.style.print.mode, 3);
    assert.equal(p1.printKey, 'print|' + sc.id);
    assert.equal(p0.printKey, p1.printKey, 'one print for the whole way: it is sent to the renderer once');
    assert.equal(p1.key, p0.key, 'no side of this sheet is swapped on the way');
    // a pillow shows its outside, teal, closed, and sand when it lies open (the eye then sees the top of the sheet); a kaleidoscope's tile is teal throughout
    const kal = sc.group.fold === 'disc', top = p1.style.printFront[0];
    for (let i = 0; i < 3; i++) near(top[i], (kal ? THEME.front : THEME.back)[i], 1e-9, `${s}: the top of the sheet`);
    for (let i = 0; i < 3; i++) near(p1.style.printBack[0][i], (kal ? THEME.back : THEME.front)[i], 1e-9, `${s}: its under side`);
    // (without the page's look: The Folding's own paper, with the same print)
    assert.equal(paperOf(sc, 1).style.print, sc.print);
  }
});

test('the pattern: the copies out to the rim of the Poincaré disc, the scrubber\'s layout, the lines and the words', () => {
  const look = pageLook(THEME, true);
  for (const s of ['237', '2223', '3333', '*2223', '3*4', '33*22']) {
    const sc = sceneOf(s), T = tilingOf(sc), kal = sc.group.fold === 'disc';
    assert.equal(tilingOf(sc), T, 'made once');
    assert.ok(T.copies === T.plan.copies && T.copies.length >= 80, `${s}: ${T.copies.length} copies`);
    assert.equal(T.layers, T.plan.layers);
    assert.equal(T.radius, sc.hyp.flat.radius);
    // the layout: the surface, the tile in the middle, the pattern; with a first leg, the place where the figure has become the sheet
    const L0 = layoutOf(sc, 0), L = layoutOf(sc, 2.4);
    near(L0.lay.a, kal ? 0 : 0.5, 1e-9, `${s}: with no first leg a kaleidoscope's tile is its surface`);
    near(L.lay.a, 0.5, 1e-9);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    near(L.lam, kal ? 1 : 2.4 / 8.4, 1e-9, `${s}: the leg's share of the fold's half`);
    assert.deepEqual(stateWithLead(L, 0), { t: kal ? 0 : 1, tile: 0, w: 0 });
    assert.deepEqual(stateWithLead(L, 0.5), { t: 0, tile: 0, w: 1 });
    assert.deepEqual(stateWithLead(L, 1), { t: 0, tile: 1, w: 1 });
    // every copy made: all in the paper, inside the disc, the frame the whole disc
    assert.equal(mapTiling(sc, 1), T);
    assert.equal(sc.t, 0, 'the tile lies flat under its copies');
    assert.equal(T.shown, T.copies.length);
    assert.ok(finite(T.pos));
    near(T.frame.radius, 1, 0.02); near(Math.hypot(T.frame.center[0], T.frame.center[1]), 0, 0.02);
    const all = tilingLines(sc, 1, 1, look), nEdge = sc.edges.length;
    assert.equal(all[0].points.length, 3 * 241, 'the rim of the disc first');
    assert.ok(all[0].alpha > 0.7);
    assert.ok(!all.some((l) => l.dashed), 'no crease under the pattern');
    assert.deepEqual(all.slice(-nEdge).map((l) => l.width), new Array(nEdge).fill(4.5), 'the tile\'s own bold edges last');
    assert.ok(all.length > 1 + nEdge + 20, `${s}: the copies' outlines (${all.length} lines)`);
    for (const l of all) assert.ok(finite(l.points) && l.color.length === 3);
    // a few copies made: the creases still there at first, a moving copy's seam in its zipper's colour, words for what moves
    mapTiling(sc, 0.02);
    const few = tilingLines(sc, 0.02, 1, look);
    assert.equal(few.filter((l) => l.dashed).length, sc.creases.length);
    if (!kal) assert.ok(few.some((l) => l.width === 2.6 && look.seams.includes(l.color)), `${s}: a copy on its way, its seam coloured`);
    assert.ok(wordsAt(sc, { t: 0, tile: 0.02, w: 1 }).length > 5, `${s}: words for the first copies`);
    // (late in the pattern: a layer, or the last step out to the rim that a closed tile's pattern ends with:
    //  his note of Fri 11 Dec 2026, 20:44; test/unfold-rim.test.js)
    assert.match(wordsAt(sc, { t: 0, tile: 0.9, w: 1 }), /^layer \d+ of \d+$|^out to the rim$|^$/);
    assert.equal(wordsAt(sc, { t: 0.5, tile: 0, w: 1 }), '');
    assert.equal(wordsAt(sc, { t: 0, tile: 0, w: 1 }), '');
    assert.equal(wordsAt(sc, { t: 0, tile: 1, w: 1 }), '');
    // the marks among the copies: the tile's own
    mapTiling(sc, 1);
    assert.equal(tilingMarkers(sc, 1, look).length, unfoldMarkers(sc, 1, look).length);
    mapUnfold(sc, 1);
  }
});

test('the disc that holds the pattern, worked out without the mesh, is the one the mesh\'s mapping gives', () => {
  for (const s of ['237', '2223', '3*4']) {
    const sc = sceneOf(s), T = tilingOf(sc);
    for (const u of [0, 0.004, 0.03, 0.11, 0.3, 0.52, 0.77, 0.95, 1]) {
      mapTiling(sc, u);
      const d = patternDisc(T, u);
      near(d[0], T.frame.center[0], 1e-6, `${s} at ${u}: x`); near(d[1], T.frame.center[1], 1e-6, `${s} at ${u}: y`); near(d[2], T.frame.radius, 1e-6, `${s} at ${u}: radius`);
    }
    mapUnfold(sc, 1);
  }
});

test('the first leg: a ball with spikes becomes the pillow, a plate of mirrors the tile, a ball with necks or crowns, a plate with a cone point or a tube the pouch, and none fades', () => {
  // (a ball with mirrors: unfold-lead.js, necksPlan; a plate with one cone point on it: unfold.js, conePlateHyp; a tube
  //  whose mirrors have corners: unfold-lead-hyp.js, sleevePlan. test/unfold-lead.test.js and test/unfold-starts.test.js
  //  hold where each one's sheet starts. 33∗22, ∗22∗ and ∗3∗ faded until Sat 12 Dec 2026, his note of the evening
  //  before, 20:54: "I need smooth transitions for all examples")
  const NECKS = ['23*', '***', '2**', '33*22'], CONE_PLATES = ['3*4', '2*23'], TUBES = ['*22*', '*3*'];
  for (const s of ALL) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOf(s);
    const want = PILLOWS.includes(s) ? 'morph' : KALEIDOSCOPES.includes(s) ? 'plate' : NECKS.includes(s) ? 'necks' : CONE_PLATES.includes(s) ? 'cone-plate' : TUBES.includes(s) ? 'tube' : 'fade';
    assert.ok(place, s);
    assert.equal(place.kind, want, `${s}: ${place.kind}`);
    assert.equal(leadSecondsOf(place), 2.4);
    assert.equal(place.id, sc.id);
    assert.ok(place.sc > 0 && finite(place.cw) && finite(place.cf) && place.home.r > 0);
    // every point of the surface has taken a feature of the page of its kind and order, and no two the same
    // (a mirror with corners that hangs from a ball is one feature of the page, a crown: its corners have none of their own)
    const feats = fig.feats, got = new Set();
    for (const c of sc.cones) {
      const f = place.match.get(c.cls), kind = c.onMirror ? 'corner' : 'cone';
      if (!feats.some((x) => x.kind === kind && x.order === c.order)) { assert.equal(f, -1, `${s}: a ${kind} the page has no feature for`); continue; }
      assert.ok(Number.isInteger(f) && f >= 0, `${s}: a point with no feature`);
      const ft = feats.find((x) => x.i === f);
      assert.ok(ft && ft.order === c.order && ft.kind === kind, `${s}: a point of order ${c.order} took ${ft ? ft.kind + ' ' + ft.order : 'nothing'}`);
    }
    for (const cls of new Set(sc.cones.map((c) => c.cls))) { const f = place.match.get(cls); if (f < 0) continue; assert.ok(!got.has(f), `${s}: one feature for two points`); got.add(f); }
    // toWorld and toFold undo each other
    const X = place.toWorld([0.1, -0.2, 0.05]), back = place.toFold(X);
    near(back[0], 0.1, 1e-9); near(back[1], -0.2, 1e-9); near(back[2], 0.05, 1e-9);
    assert.ok(place.sets, `${s}: every point has a start`);
    // a motion: at its end the folded surface, to the last digit; at its start the page's own figure
    mapLead(sc, place, 1);
    const end = Float32Array.from(sc.pos);
    mapUnfold(sc, 1);
    for (let i = 0; i < end.length; i++) near(end[i], sc.pos[i], 1e-6);
    mapLead(sc, place, 0);
    assert.ok(finite(sc.pos));
    const one = fig.pose.pieces[0], W = [0, 0, 0];
    if (want === 'morph') {
      // every point of the sheet lies on the ball, or on a spike of it
      let worst = 0, most = 0;
      for (let v = 0; v < sc.n; v++) {
        place.toWorld([sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]], W);
        const r = Math.hypot(W[0] - one.c[0], W[1] - one.c[1], W[2] - one.c[2]);
        worst = Math.max(worst, one.R - r); most = Math.max(most, r - one.R);
      }
      assert.ok(worst < 1e-3 * one.R, `${s}: a point of the sheet inside the ball by ${worst}`);
      assert.ok(most <= Math.max(...one.ends.map((e) => e.h)) * 1.001 + 1e-6, `${s}: a point beyond the spikes`);
      // each cone point starts on the tip of the spike it takes
      for (const c of sc.cones) {
        const f = place.match.get(c.cls), e = one.ends.find((x) => x.f === f);
        place.toWorld(c.p, W);
        const tip = [one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]];
        assert.ok(Math.hypot(W[0] - tip[0], W[1] - tip[1], W[2] - tip[2]) < 0.02 * one.R, `${s}: a cone point off its spike`);
      }
    }
    // the look of the leg: the page's figure alone at its start, the sheet alone at its end
    assert.deepEqual([leadLook(place, 0).guest, leadLook(place, 0).page], [0, 1]);
    assert.deepEqual([leadLook(place, 1).guest, leadLook(place, 1).page, leadLook(place, 1).shape], [1, 0, 1]);
    mapUnfold(sc, 1);
  }
});

test('a triangle is cut the way round its signature goes: three corners written in any order begin with a motion, as a pillow and as a kaleidoscope', () => {
  // His note of Fri 11 Dec 2026, 20:54, on ∗642 unfolding: "The transition is clunky. I need smooth transitions for
  // all examples". The page's figure goes round as the signature is written; the cell was cut in ascending order
  // whatever was written, so 642 and ∗642 were their figure's mirror image, which no motion reaches, and faded.
  const perms = ([a, b, c]) => [[a, b, c], [b, c, a], [c, a, b], [a, c, b], [c, b, a], [b, a, c]];
  const way = (pts) => Math.sign((pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]));
  for (const three of [[2, 4, 6], [2, 3, 7], [2, 4, 5], [2, 3, 8], [3, 4, 5]]) {
    for (const p of perms(three)) {
      for (const [s, want] of [[p.join(''), 'morph'], ['*' + p.join(''), 'plate']]) {
        const sc = sceneOf(s), place = placeOf(s), fig = figureOf(s);
        assert.equal(place.kind, want, `${s}: its first leg is ${place.kind}`);
        assert.ok(place.sets && place.sets[0].from.every(Number.isFinite), `${s}: every point has a start`);
        // the sheet's three corners go round the way the figure's three do, each on the feature of its order
        mapUnfold(sc, 1);
        const byOrder = new Map(sc.cones.map((c) => [c.order, [c.p[0], c.p[1]]]));
        const one = fig.pose.pieces[0];
        const onFig = one.shape === 'plate'
          ? new Map(one.plate.cornerPts.map((c) => [c.order, [c.u, c.v]]))
          : new Map(one.ends.map((e) => [fig.feats[e.f].order, [-e.dir[0], e.dir[2]]]));   // (the picture's plane: x to the left, z up)
        assert.equal(way(three.map((o) => byOrder.get(o))), way(three.map((o) => onFig.get(o))), `${s}: the sheet goes round as the figure does`);
        for (const c of sc.cones) { const ft = fig.feats.find((x) => x.i === place.match.get(c.cls)); assert.ok(ft && ft.order === c.order, `${s}: a corner of order ${c.order} on its own feature`); }
      }
    }
  }
  // (a triangle with two corners alike goes round one way only, and is as it was)
  for (const s of ['433', '343', '334', '*433', '*343', '552', '255']) assert.notEqual(placeOf(s).kind, 'fade', `${s}: ${placeOf(s).kind}`);
});

test('the eye: the page\'s own frame on the figure, the whole disc at the pattern, and no jump or step back between', () => {
  const cam = { q: [0, 0, 0, 1], target: [0, 0, 0], radius: 2, zoom: 1, fov: 0.5, margin: 1.02 }, RN = { fovY: (28 * Math.PI) / 180, margin: 1.1, zoomMin: 0.5, zoomMax: 3.2 };
  for (const s of ['237', '2223', '3333', '22222', '*237', '3*4', '23*']) {
    const sc = sceneOf(s), place = placeOf(s), L = layoutOf(sc, leadSecondsOf(place));
    const frameAt = (j) => {
      const st = stateWithLead(L, j);
      if (st.t === 0 && st.tile > 0) { mapTiling(sc, st.tile); return frameOverPattern(sc, place, ROOM, st.tile); }
      if (st.w < 1) mapLead(sc, place, st.w); else mapUnfold(sc, st.t);
      const k = st.w < 1 ? 1 + (ROOM - 1) * (st.w * st.w * (3 - 2 * st.w)) : ROOM;
      return frameFor(place, sc.pos, sc.n, k);
    };
    const f0 = frameAt(0);
    assert.deepEqual(f0, { c: place.home.c.slice(), r: place.home.r }, `${s}: on the figure the frame is the page's own`);
    // along the whole way: finite, and from one four-hundredth to the next the frame moves by little
    let prev = f0, worst = 0, over = 0, back = 0;
    const N = 400, a = L.lay.a;
    for (let i = 1; i <= N; i++) {
      const j = i / N, f = frameAt(j);
      assert.ok(finite(f.c) && f.r > 0, `${s} at ${j}`);
      const step = Math.max(Math.abs(Math.log(f.r / prev.r)), Math.hypot(f.c[0] - prev.c[0], f.c[1] - prev.c[1], f.c[2] - prev.c[2]) / prev.r);
      if (j > a + 1e-9) over = Math.max(over, step); else worst = Math.max(worst, step);
      if (j > a + 1e-9) back = Math.max(back, prev.r - f.r);
      prev = f;
    }
    assert.ok(worst < 0.06, `${s}: the frame steps by ${worst.toFixed(4)} of itself at its worst`);
    // over the pattern the bound is for the same motion in the time of play: since Fri 11 Dec 2026 the pattern ends
    // with a step out to the rim (his note of 20:44 that day), which has a part of the pattern's half of the slider,
    // so the layers before it each have a little less of it and the eye crosses them as fast as it did
    const plan = tilingOf(sc).plan, layersHave = plan.fill ? plan.fill.t0 / plan.T : 1;
    assert.ok(layersHave > 0.8 && layersHave <= 1, `${s}: the layers have ${layersHave.toFixed(3)} of the pattern's time`);
    assert.ok(over * layersHave < 0.06, `${s}: over the pattern the frame steps by ${(over * layersHave).toFixed(4)} of itself at its worst, in a four-hundredth of the slider as the layers had it (${over.toFixed(4)} as it is)`);
    assert.ok(back < 1e-9 * prev.r, `${s}: over the pattern the eye never comes nearer (${back})`);
    // where the fold hands over to the pattern: no jump
    const e = 1e-5, p = frameAt(a - e), q = frameAt(a + e);
    assert.ok(Math.abs(Math.log(q.r / p.r)) < 1e-3 && Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) < 1e-3 * p.r, `${s}: a jump at the tile`);
    // at the pattern the frame holds the whole pattern (its copies reach nearly to the rim) with the room asked for,
    // the rim of the disc inside it, and not much more
    const end = frameAt(1), mid = place.toWorld([0, 0, 0]), whole = patternDisc(tilingOf(sc), 1);
    assert.ok(whole[2] > 0.98 && whole[2] <= 1, `${s}: the pattern's own disc, ${whole[2]}`);
    for (let k = 0; k < 24; k++) {
      const w = place.toWorld([Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12), 0]);
      assert.ok(Math.hypot(w[0] - end.c[0], w[1] - end.c[1], w[2] - end.c[2]) <= end.r * (1 + 1e-6), `${s}: a point of the rim outside the frame`);
    }
    assert.ok(end.r >= place.sc * ROOM * whole[2] * 0.995 && end.r <= place.sc * ROOM * 1.6 + place.home.r, `${s}: the frame at the pattern, ${end.r} for a disc of ${place.sc}`);
    assert.ok(Math.hypot(mid[0] - end.c[0], mid[1] - end.c[1], mid[2] - end.c[2]) < 0.6 * end.r);
    // the renderer's eye for the page's camera
    const eye = eyeFor(place, cam, 1.3, RN);
    assert.ok(finite(eye.q) && finite(eye.center) && eye.radius > 0 && eye.zoom === 1);
    mapUnfold(sc, 1);
  }
});

// ---- funnels (his ask of Fri 11 Dec 2026, typed: "try to find add unfolding animations to the missing categories") ----
// A funnel's waist is an OPEN side of the cell (kaleido.js): no mirror stands in it. The tile is the Dirichlet cell
// cut at the waists (domain.js), with a collar beyond each that pales (mesh.js), and no copy lies across a waist.
const FUNNELS = ['fff', '23f', '222f', 'ffff', '2f*', 'ffi', 'iif', '*|*|*'];

test('a surface with funnels: its tile is what is left inside the waists, a waist is no seam and no mirror, and beyond it the sheet runs on in a collar that pales', async () => {
  const { form } = await import('../src/vendor/folding/hyperbolic/h2.js');
  const { COLLAR } = await import('../src/vendor/folding/hyperbolic/mesh.js');
  const look = pageLook(THEME, false);
  for (const s of FUNNELS) {
    const sc = sceneOf(s), D = sc.hyp.D, O = sc.hyp.O, K = O.K, sig = sigOf(makeModel(parseSignature(s)));
    assert.ok(sc && sc.hyp.funnels === true, s);
    // the cell: an open side for each funnel (for each half funnel), at right angles to its neighbours; none of them glued
    const opens = K.open.filter(Boolean).length;
    assert.equal(opens, (sig.funnels | 0) + (sig.halfFunnels | 0), `${s}: open sides`);
    for (let i = 0; i < K.k; i++) if (K.open[i]) { assert.equal(O.glued[i], false); assert.equal(K.orders[i], 2); assert.equal(K.orders[(i + 1) % K.k], 2); assert.equal(O.features[i], null); assert.equal(O.features[(i + 1) % K.k], null); }
    // the tile: its area is the surface's inside its waists (twice the cell's; the cell's own with no side glued)
    near(D.area, O.area, 1e-6, `${s}: the tile's area`);
    near(O.area, K.area * (O.glued.some(Boolean) ? 2 : 1), 1e-12);
    const open = D.edges.filter((e) => e.kind === 'open');
    assert.ok(open.length >= opens, `${s}: the tile's open edges (${open.length})`);
    for (const e of open) { assert.equal(e.g, null); assert.equal(e.cls, -1); assert.equal(D.edges[e.partner], e); assert.equal(e.motion.kind, 'open'); }
    // (a seam's edge has its partner: another edge of the same seam, or itself where a half-turn folds it onto itself)
    for (const e of D.edges) if (e.kind === 'cut') { assert.ok(e.g && D.edges[e.partner].kind === 'cut' && D.edges[e.partner].cls === e.cls); }
    // the scene's lines: a waist is open and a waist, with no colour and no seam's number
    const waists = sc.edges.filter((e) => e.open);
    assert.equal(waists.length, open.length);
    for (const e of waists) { assert.equal(e.waist, true); assert.equal(e.mirror, false); assert.equal(e.seam, -1); assert.equal(e.color, null); }
    assert.equal(sc.edges.some((e) => e.mirror), (sig.mirrors || []).length > 0, `${s}: mirrors`);
    // the collar: every point that has paled lies beyond a waist, no farther than COLLAR; every point that has not is in the tile
    const M = sc.hyp.mesh;
    assert.ok(sc.M.fade === M.fade && M.fade.length === sc.n);
    let paled = 0, deep = 0;
    for (let v = 0; v < sc.n; v++) {
      const x = [M.X[3 * v], M.X[3 * v + 1], M.X[3 * v + 2]], f = M.fade[v];
      assert.ok(f >= 0 && f <= 1);
      if (f > 0) {
        paled++;
        const d = Math.max(...open.map((e) => Math.asinh(-form(x, e.normal))));
        assert.ok(d > 0 && d <= COLLAR + 1e-6, `${s}: a paled point lies ${d.toFixed(3)} beyond a waist`);
        near(f, d / COLLAR, 1e-6, `${s}: it has paled by its share of the way`);
        deep = Math.max(deep, d);
      } else assert.ok(D.contains(x, 1e-6), `${s}: a point that has not paled is outside the tile`);
    }
    assert.ok(paled > 50, `${s}: the collar's points (${paled})`);
    near(deep, COLLAR, 1e-6, `${s}: the collar's rim`);
    // the renderer is told: by the vertex, as far as the page's own figures pale, into their gray
    const p = paperOf(sc, 1, look, 1);
    assert.deepEqual(p.style.fade, { mode: 3, p: [0, 0, 0], q: [0, 0, 0], k: [0, 1, 0.72], c: look.fade });
    // (the print's square holds the collars too: no comma of the next square over shows in them)
    for (let k = 0; k < sc.M.xy.length; k += 2) assert.ok(sc.M.xy[k] > sc.print.box[0] && sc.M.xy[k] < sc.print.box[0] + sc.print.box[2] && sc.M.xy[k + 1] > sc.print.box[1] && sc.M.xy[k + 1] < sc.print.box[1] + sc.print.box[2], `${s}: a point of the sheet outside its print's square`);
    // the fold: finite all the way; closed, the two sides of every seam lie on each other; the waists stay open
    for (const t of [0, 0.2, 0.5, 0.8, 1]) { mapUnfold(sc, t); assert.equal(sc.nonFinite, 0, `${s} at ${t}`); assert.ok(finite(sc.pos)); }
    mapUnfold(sc, 1);
    for (const e of sc.edges) {
      if (!(e.seam >= 0)) continue;
      const others = sc.edges.filter((o) => o !== e && o.seam === e.seam);
      if (!others.length) continue;                              // (a seam folded onto itself about a cone point of order 2)
      let worst = 0;
      for (let i = 0; i < e.out.length; i += 3) {
        let d = Infinity;
        for (const o of others) for (let j = 0; j < o.out.length; j += 3) d = Math.min(d, Math.hypot(e.out[i] - o.out[j], e.out[i + 1] - o.out[j + 1], e.out[i + 2] - o.out[j + 2]));
        worst = Math.max(worst, d);
      }
      assert.ok(worst < 0.03, `${s}: closed, a seam's two sides are ${worst.toFixed(4)} apart`);
    }
    // the lines: a bold one for every seam and mirror, a thin one in ink for every waist
    const lines = unfoldLines(sc, 1, look), thin = lines.filter((l) => l.color === look.ink && l.width < 3);
    assert.equal(thin.length, waists.length, `${s}: the waists' lines`);
    assert.equal(lines.filter((l) => !l.dashed && !thin.includes(l)).length, sc.edges.filter((e) => !e.open).length, `${s}: the bold lines`);
    // the pattern: no copy lies across a waist; every copy is another one; the far ones are shown while a corner is in the picture
    const T = tilingOf(sc), plan = T.plan;
    assert.ok(plan.copies.length >= 13, `${s}: copies (${plan.copies.length})`);
    for (const c of plan.copies) if (c.index) assert.notEqual(D.edges[c.edge].kind, 'open', `${s}: a copy across a waist`);
    assert.ok(T.fade && T.fade.length === T.n, `${s}: every copy's points say how far they have paled`);
    // (a copy large enough to carry its outline carries its waist with it: a tile as large as ffff's has no such copy)
    assert.ok(!T.outlines.length || T.outlines.some((L) => L.kind === 'open'), `${s}: a copy's waist is drawn`);
    let t = mapTiling(sc, 0);
    assert.equal(t.shown, 1);
    for (const u of [0.3, 0.7, 1]) { t = mapTiling(sc, u); assert.ok(finite(t.pos), `${s} at ${u}`); }
    assert.equal(t.shown, plan.copies.length);
    assert.ok(tilingLines(sc, 1, 1, look).every((l) => finite(l.points)));
    // the first leg: the page's figure, a ball whose funnels are bells, becomes the sheet, bell into collar
    // (unfold-lead.js, necksPlan), and a plate with half funnels its tile, skirt into collar (unfold-lead-hyp.js, skirtsPlan)
    const pl = placeOf(s);
    assert.ok(pl && pl.kind === (s === '*|*|*' ? 'plate' : 'necks') && !!pl.sets, `${s}: the first leg is ${pl && pl.kind}`);
    const L = layoutOf(sc, leadSecondsOf(pl));
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    // the eye never comes nearer over the pattern
    let last = 0;
    for (let i = 0; i <= 20; i++) { const e = frameOverPattern(sc, pl, ROOM, i / 20); assert.ok(finite(e.c) && e.r >= last - 1e-9, `${s}: the eye steps forward at ${i / 20}`); last = e.r; }
  }
  // a surface that has no funnel has no collar and no fade
  for (const s of ['237', '***', '*237']) { const sc = sceneOf(s); assert.equal(sc.fade, null); assert.equal(sc.M.fade, null); assert.equal(sc.hyp.funnels, false); assert.equal(tilingOf(sc).fade, null); }
});
