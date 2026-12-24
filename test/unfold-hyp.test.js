// Unfold on a hyperbolic surface (his note of Tue 8 Dec 2026, 13:54: "get the unfolding for the hyperbolic surfaces
// ... get some of the hyperbolic surfaces in the mix and get the similar unfolding functionality implemented for
// them"). src/unfold-hyp.js makes the scene from The Folding: hyperbolic in the shape of unfold.js's, and unfold.js
// plays it. These tests hold the key, the scene's shape, the journey from the page's figure to the pattern, and the
// eye, in node; tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import { UNFOLD_IDS, canUnfold, buildUnfold, mapUnfold, seenTop, tilingOf, mapTiling, tilingLines, tilingMarkers, layoutOf, stateWithLead, wordsAt } from '../src/unfold.js';
import { HORN_LOG, HORN_TOP, HORN_BLEND } from '../src/unfold-lead.js';
import { stopOf } from '../src/vendor/folding/journey.js';
import { unfoldLines, unfoldPoints, unfoldMarkers, paperOf, pageLook, creaseAlpha } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf, leadSecondsFor, skipsLead } from '../src/unfold-first-leg.js';
import { frameFor, frameOverPattern, eyeFor } from '../src/unfold-eye.js';
import { hypUnfoldKey, canUnfoldHyp, buildUnfoldHyp, patternDisc, DENSITY, HORN_MOUTH } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import * as R3 from '../src/vendor/zipper/render3d-lines.js';
import { OUTLINE, OUTLINE_MAX, OUTLINE_FAINT, OUTLINE_ALL } from '../src/vendor/folding/hyperbolic/tiling.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { marked } from '../src/marks.js';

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
  // no key: a surface that is all funnel (ff, 22f: what is left inside its waists has no area); corners that lie evenly
  // about no line (round one mirror, or round one of two); a handle beside a cusp or a mirror (handled surfaces with
  // optional funnels and cross-caps have their own: test/unfold-handle.test.js); the frieze 22∞, which is flat
  // (it has its own too: test/unfold-open.test.js).
  // (A cusp, and a mirror's corner at infinity, have a key since Fri 11 Dec 2026: the cusps' tests, below)
  for (const s of ['22i', 'ff', '22f', '2*234', '*234*']) assert.equal(keyOf(s), null, s);
  for (const [s, key] of Object.entries({ 'o**': 'h:o**', oi: 'h:oi', 'o*': 'h:o*', 'if*x': 'h:i*fx', xxx: 'h:xxx', '2xx': 'h:2xx', '*2|*|*': 'h:*2|||', '*3|*': 'h:*3||', '234567': 'h:2.3.4.5.6.7', ox: 'h:ox', oxx: 'h:oxx', o2x: 'h:ox2', of: 'h:of', off: 'h:off', oof: 'h:oof', ooff: 'h:ooff', '2of': 'h:o2f', '3of': 'h:o3f', '3off': 'h:o3ff', '23x': 'h:2.3x', '24x': 'h:2.4x', '33x': 'h:3.3x', '34x': 'h:3.4x', '222x': 'h:2.2.2x', '234x': 'h:2.3.4x' })) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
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
    assert.match(wordsAt(sc, { t: 0, tile: 0.9, w: 1 }), /^layer \d+ of \d+$/);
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
  // (a ball with mirrors: unfold-lead.js, necksPlan; a plate with one cone point on it: unfold-figure-ways.js, conePlateHyp; a tube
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
    assert.ok(over < 0.06, `${s}: over the pattern the frame steps by ${over.toFixed(4)} of itself at its worst`);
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

// ---- surfaces with a cusp or a mirror's corner at infinity (until Sun 13 Dec 2026 unfold-cusp.test.js; its helpers
// were byte for byte this file's, and its lists of surfaces stay with its tests in this block)
// Unfold on a surface with a cusp (his words, Fri 11 Dec 2026: "add the Unfolding animation to surfaces with
// infinities like 23i"). A cusp, or a mirror's corner at infinity, is a corner of the kaleidoscope's cell on the rim
// of the plane; The Folding: hyperbolic's modules take such a cell since that day (its test/cusps.test.js holds the
// geometry), and src/unfold-hyp.js names the key, the tile's points at infinity and the cusps for the first leg.
// These tests hold the key, the scene, the first leg on the figure's horn, the pattern and the eye, in node;
// tools/check.mjs looks at the page.
{
  /** Spheres with cusps (pillows), kaleidoscopes with a corner at infinity, and cone points or a cusp inside one mirror. */
  const PILLOWS = ['23i', 'iii', '2ii', '3ii', '24i', '222i'], KALEIDOSCOPES = ['*23i', '*iii'], POUCHES = ['22*i', '333*i', '3*i', 'i*2'];
  const ALL = [...PILLOWS, ...KALEIDOSCOPES, ...POUCHES];

  test('the key: a doubled cell with a corner at infinity has one, the point at infinity as the letter i', () => {
    const want = {
      '23i': 'h:2.3.i', iii: 'h:i.i.i', '2ii': 'h:2.i.i', '3ii': 'h:3.i.i', iiii: 'h:i.i.i.i', '24i': 'h:2.4.i', '25i': 'h:2.5.i', '26i': 'h:2.6.i', '222i': 'h:2.2.2.i',
      '*23i': 'h:*2.3.i', '*iii': 'h:*i.i.i', '22*i': 'h:2.2*i', '333*i': 'h:3.3.3*i', '3*i': 'h:3*i', 'i*2': 'h:i*2',
    };
    for (const [s, key] of Object.entries(want)) {
      assert.equal(keyOf(s), key, s);
      assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    }
    // typed with the sign ∞ it is the same surface
    assert.equal(keyOf('23∞'), 'h:2.3.i');
    // a funnel beside the cusp, since Fri 11 Dec 2026 (his ask of that day: test/unfold-hyp.test.js, the funnels)
    assert.equal(keyOf('iif'), 'h:i.if'); assert.equal(keyOf('ffi'), 'h:iff');
    // a handle beside a cusp or mirror, and a cusp with a funnel/crosscap also unfold now
    assert.equal(keyOf('oi'), 'h:oi'); assert.equal(keyOf('o*i'), 'h:o*i'); assert.equal(keyOf('if*x'), 'h:i*fx');
    // no key: a cusp with one funnel and nothing else (all funnel: no cell), what is flat, a
    // cone point too far for the search
    for (const s of ['fi', '22i', '*22i', '2,99,i']) assert.equal(keyOf(s), null, s);
    for (const k of ['h:2.3.I', 'h:i', 'h:2.i', 'h:2.2.i', 'h:2.3.ii', 'h:2.3.i.', 'h:*2.2.i', 'h:i.i']) {
      assert.equal(canUnfoldHyp(k), false, k);
      assert.equal(buildUnfoldHyp(k), null, k);
    }
  });

  test('the scene: the tile reaches the rim, its point at infinity is a marked point of the order Infinity, and nothing is not a number', () => {
    for (const s of ALL) {
      const sc = sceneOf(s), m = makeModel(parseSignature(s));
      assert.ok(sc && sc.n > 100 && sc.M.tri.length > 300, s);
      const far = sc.cones.filter((c) => c.ideal);
      const sig = sigOf(m), want = sig.orders.filter((x) => x === Infinity).length + (sig.mirrors[0] || []).filter((x) => x === Infinity).length;
      // (a mirror's corner at infinity off the mirror line of the cell would come twice, once on each copy: none of these has one)
      assert.equal(far.length, want, `${s}: its points at infinity`);
      for (const c of far) {
        assert.equal(c.order, Infinity); assert.equal(c.h, 0);
        assert.equal(c.label, c.onMirror ? '∗∞' : '∞');
        assert.equal(marked(c.order), false, 'the page draws no mark for it');
      }
      // the page's marks: the cone points and corners, and none for a point at infinity
      assert.equal(unfoldPoints(sc).length, new Set(sc.cones.filter((c) => !c.ideal).map((c) => c.cls)).size, `${s}: the marks`);
      for (const t of [0, 0.15, 0.5, 0.85, 1]) {
        mapUnfold(sc, t);
        assert.equal(sc.nonFinite, 0, `${s} at ${t}`);
        assert.ok(finite(sc.pos) && sc.frame.radius > 0);
        for (let v = 0; v < sc.n; v++) assert.ok(Math.hypot(sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]) < 1, `${s} at ${t}: a point outside the ball`);
        for (const e of sc.edges) assert.ok(finite(e.out));
        for (const c of sc.cones) assert.ok(finite(c.p));
        assert.ok(unfoldLines(sc, 1).every((l) => finite(l.points)));
      }
      // flat, the tile's point at infinity lies on the rim of the disc
      mapUnfold(sc, 0);
      for (const c of far) near(Math.hypot(c.p[0], c.p[1]), 1, 2e-3, `${s}: the point at infinity`);
      // the cusps of a pillow, for its first leg: the rim's point, on both sides of the needle; the mouth narrower than the middle
      const cusps = sc.hyp.cusps;
      assert.equal(cusps.length, sc.group.fold === 'hinge' ? far.filter((c) => !c.onMirror).length : 0, `${s}: its cusps`);
      for (const cu of cusps) {
        near(cu.xi[0] * cu.xi[0] + cu.xi[1] * cu.xi[1], 1, 1e-9);
        for (const n of [cu.n1, cu.n2]) near(cu.xi[0] * n[0] + cu.xi[1] * n[1] - n[2], 0, 1e-8, 'the rim\'s point is on the side');
        assert.ok(cu.mouth > 0 && Math.hypot(cu.across[0], cu.across[1]) > 0.999);
        near(cu.across[0] * cu.xi[0] + cu.across[1] * cu.xi[1], 0, 1e-9, 'across is at right angles to the way to the cusp');
        assert.ok(sc.cones.some((c) => c.ideal && c.cls === cu.cls));
      }
      mapUnfold(sc, 1);
    }
    assert.ok(HORN_MOUTH > 0 && HORN_MOUTH < 1 && HORN_BLEND > 1 && HORN_TOP === 0.05 && Math.abs(HORN_LOG - Math.log(20)) < 1e-12);
  });

  test('the first leg: the pillow starts on the figure, its needle round the horn; a kaleidoscope on its plate, corner on corner; a crown and a plate with a cone point have their own motions', () => {
    // (those two faded until Sat 12 Dec 2026, his note of the evening before, 20:54: "I need smooth transitions for all
    //  examples". Where their sheets start: test/unfold-starts.test.js)
    const OTHERS = { '22*i': 'necks', '333*i': 'necks', '3*i': 'cone-plate', 'i*2': 'cone-plate' };
    for (const s of ALL) {
      const sc = sceneOf(s), fig = figureOf(s), place = placeOf(s);
      const want = PILLOWS.includes(s) ? 'morph' : KALEIDOSCOPES.includes(s) ? 'plate' : OTHERS[s];
      assert.ok(place, s);
      assert.equal(place.kind, want, `${s}: ${place.kind}`);
      assert.ok(place.sets, `${s}: every point has a start`);
      assert.equal(leadSecondsOf(place), 2.4);
      // every marked point has taken a feature of the page of its order (a cusp a cusp), and no two the same
      const got = new Set();
      for (const c of sc.cones) {
        const f = place.match.get(c.cls);
        if (!Number.isInteger(f) || f < 0) continue;
        const ft = fig.feats.find((x) => x.i === f);
        assert.ok(ft && ft.order === c.order, `${s}: a point of order ${c.order} took ${ft ? ft.kind + ' ' + ft.order : 'nothing'}`);
      }
      for (const cls of new Set(sc.cones.map((c) => c.cls))) { const f = place.match.get(cls); if (!(f >= 0)) continue; assert.ok(!got.has(f), `${s}: one feature for two points`); got.add(f); }
      // (a match gives a mark its feature's colour. A corner at infinity has no mark, and needs none where the sheet has its own motion)
      const need = sc.cones.filter((c) => !(OTHERS[s] && c.ideal && c.onMirror));
      for (const c of need) assert.ok(place.match.get(c.cls) >= 0, `${s}: a point of order ${c.order} has its feature`);
      // a motion: at its end the folded surface, to the last digit
      mapLead(sc, place, 1);
      const end = Float32Array.from(sc.pos);
      mapUnfold(sc, 1);
      for (let i = 0; i < end.length; i++) near(end[i], sc.pos[i], 1e-6);
      mapLead(sc, place, 0);
      assert.ok(finite(sc.pos));
      assert.deepEqual([leadLook(place, 0).guest, leadLook(place, 0).page], [0, 1]);
      assert.deepEqual([leadLook(place, 1).guest, leadLook(place, 1).page, leadLook(place, 1).shape], [1, 0, 1]);
      if (want !== 'morph') { mapUnfold(sc, 1); continue; }
      // at its start every point of the sheet lies on the ball, on a spike of it, or on a horn
      const one = fig.pose.pieces[0], W = [0, 0, 0];
      assert.ok(one.ends.some((e) => e.cusp), `${s}: the figure has a horn`);
      const reach = (d) => {
        let r = one.R;
        for (const e of one.ends) {
          const g = Math.acos(Math.max(-1, Math.min(1, d[0] * e.dir[0] + d[1] * e.dir[1] + d[2] * e.dir[2])));
          if (g < e.th0) r += e.cusp ? e.h * Math.pow(Math.min(1, Math.log(e.th0 / Math.max(g, 1e-12)) / HORN_LOG), 1.5) : e.h * Math.pow(1 - g / e.th0, 1.5);
        }
        return r;
      };
      const horns = one.ends.filter((e) => e.cusp).map((e) => ({ e, round: [], top: 0 }));
      let worst = 0;
      for (let v = 0; v < sc.n; v++) {
        place.toWorld([sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]], W);
        const d = [W[0] - one.c[0], W[1] - one.c[1], W[2] - one.c[2]], r = Math.hypot(d[0], d[1], d[2]);
        d[0] /= r; d[1] /= r; d[2] /= r;
        worst = Math.max(worst, Math.abs(r - reach(d)));
        for (const H of horns) {
          const cs = d[0] * H.e.dir[0] + d[1] * H.e.dir[1] + d[2] * H.e.dir[2], g = Math.acos(Math.max(-1, Math.min(1, cs)));
          if (!(g < 0.8 * H.e.th0) || !(g > 0.02 * H.e.th0)) continue;
          // where round the horn's axis this point of the sheet stands: against the eye's side of the figure (the world's y)
          const p = [d[0] - cs * H.e.dir[0], d[1] - cs * H.e.dir[1], d[2] - cs * H.e.dir[2]], side = [H.e.dir[2], 0, -H.e.dir[0]];
          H.round.push(Math.atan2(p[1], p[0] * side[0] + p[2] * side[2]));
          H.top = Math.max(H.top, r - one.R);
        }
      }
      assert.ok(worst < 2e-3 * one.R, `${s}: a point of the sheet off the figure by ${worst}`);
      for (const H of horns) {
        // the needle goes all the way round its horn: no gap of a sixth of a turn among the directions of its points
        assert.ok(H.round.length > 12, `${s}: ${H.round.length} points of the sheet on a horn`);
        H.round.sort((a, b) => a - b);
        let gap = H.round[0] + 2 * Math.PI - H.round[H.round.length - 1];
        for (let i = 1; i < H.round.length; i++) gap = Math.max(gap, H.round[i] - H.round[i - 1]);
        assert.ok(gap < Math.PI / 3 + 0.3, `${s}: the needle leaves ${(gap * 180 / Math.PI).toFixed(0)} degrees of its horn bare`);
        assert.ok(H.top > 0.8 * H.e.h, `${s}: the needle reaches ${(H.top / H.e.h).toFixed(2)} of the horn's height`);
      }
      // each marked point starts on the tip of its spike, the cusp on the top of its horn
      for (const c of sc.cones) {
        const f = place.match.get(c.cls), e = one.ends.find((x) => x.f === f);
        assert.ok(e, `${s}: a point without an end of the ball`);
        assert.equal(!!e.cusp, !!c.ideal, `${s}: a cusp on a spike, or a cone point on a horn`);
        place.toWorld(c.p, W);
        const tip = [one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]];
        assert.ok(Math.hypot(W[0] - tip[0], W[1] - tip[1], W[2] - tip[2]) < 0.06 * one.R, `${s}: a marked point off its end`);
      }
      mapUnfold(sc, 1);
    }
  });

  test('the pattern: copies in rows round the cusps, words for the motion round a cusp, and one disc for the eye', () => {
    for (const s of ALL) {
      const sc = sceneOf(s), T = tilingOf(sc), L = layoutOf(sc, leadSecondsOf(placeOf(s)));
      assert.ok(T.copies.length > 60 && T.n < 150001, `${s}: ${T.copies.length} copies, ${T.n} vertices`);
      assert.ok(L && L.lay.a > 0 && L.lay.a < 1);
      for (const u of [0, 0.05, 0.3, 0.7, 1]) {
        mapTiling(sc, u);
        assert.ok(finite(T.pos), `${s} at ${u}`);
        const d = patternDisc(T, u);
        near(d[0], T.frame.center[0], 1e-6, `${s} at ${u}: x`); near(d[1], T.frame.center[1], 1e-6, `${s} at ${u}: y`); near(d[2], T.frame.radius, 1e-6, `${s} at ${u}: radius`);
        assert.ok(tilingLines(sc, u, 1).every((l) => finite(l.points)));
      }
      // the tile's own disc alone; the whole disc once copies have landed
      assert.deepEqual(patternDisc(T, 0).map((x) => +x.toFixed(9)), T.discs[0].map((x) => +x.toFixed(9)));
      const whole = patternDisc(T, 1);
      near(whole[0], 0, 1e-12); near(whole[1], 0, 1e-12); near(whole[2], 1, 1e-12);
      const words = new Set();
      for (let i = 1; i < 300; i++) words.add(wordsAt(sc, { t: 0, tile: i / 300 }));
      const cusp = sc.cones.some((c) => c.ideal && !c.onMirror);
      assert.equal(words.has('slides round the cusp ∞'), cusp, `${s}: the words`);
      mapUnfold(sc, 1);
    }
  });

  test('the eye: from the page\'s frame on the figure to the whole disc, without a jump or a step back', () => {
    for (const s of ['23i', 'iii', '*23i', '22*i']) {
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
      let prev = f0, worst = 0, back = 0;
      const N = 400, a = L.lay.a;
      for (let i = 1; i <= N; i++) {
        const j = i / N, f = frameAt(j);
        assert.ok(finite(f.c) && f.r > 0, `${s} at ${j}`);
        worst = Math.max(worst, Math.abs(Math.log(f.r / prev.r)), Math.hypot(f.c[0] - prev.c[0], f.c[1] - prev.c[1], f.c[2] - prev.c[2]) / prev.r);
        if (j > a + 1e-9) back = Math.max(back, prev.r - f.r);
        prev = f;
      }
      assert.ok(worst < 0.06, `${s}: the frame steps by ${worst.toFixed(4)} of itself at its worst`);
      assert.ok(back < 1e-9 * prev.r, `${s}: over the pattern the eye never comes nearer (${back})`);
      const e = 1e-5, p = frameAt(a - e), q = frameAt(a + e);
      assert.ok(Math.abs(Math.log(q.r / p.r)) < 1e-3 && Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) < 1e-3 * p.r, `${s}: a jump at the tile`);
      // at the pattern the frame holds the rim of the disc
      const end = frameAt(1);
      for (let k = 0; k < 24; k++) {
        const w = place.toWorld([Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12), 0]);
        assert.ok(Math.hypot(w[0] - end.c[0], w[1] - end.c[1], w[2] - end.c[2]) <= end.r * (1 + 1e-6), `${s}: a point of the rim outside the frame`);
      }
      mapUnfold(sc, 1);
    }
  });
}

// ---- (until Sun 13 Dec 2026 unfold-rim.test.js)
// The pattern fills its rim only at the endpoint, without stretching the tiles (15 Dec 2026, 14:18).
//
// His note of Fri 11 Dec 2026, 20:44, on ∗642: "For the hyperbolic ones like star 642 I really like the fractal
// tiling. And I think maybe add the very last point, which fills in the jagged edge completely. So add a little
// bit, add an additional special thing where you go to the pattern, and it ... fills like a bleed circle."
// The copies of a tile end where their middles pass 0.99 of the disc's radius, and the end of the pattern is
// jagged, a tile deep. The class: every unfolding on the hyperbolic plane. What is checked here, with no GPU: the
// pattern's mesh itself, by which points of the disc lie in one of its triangles.
/** Of n points on each circle of these radii, how many lie in no triangle of the pattern's mesh as it stands. */
function bare(T, radii, n = 360) {
  const pos = T.pos, tri = T.tri, m = tri.length / 3, G = 128, cells = Array.from({ length: G * G }, () => []);
  const cellOf = (v) => Math.max(0, Math.min(G - 1, Math.floor(((v + 1) / 2) * G)));
  for (let t = 0; t < m; t++) {
    const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2];
    const x0 = Math.min(pos[a], pos[b], pos[c]), x1 = Math.max(pos[a], pos[b], pos[c]), y0 = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]), y1 = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
    if (!Number.isFinite(x0 + x1 + y0 + y1)) continue;
    for (let i = cellOf(x0); i <= cellOf(x1); i++) for (let j = cellOf(y0); j <= cellOf(y1); j++) cells[j * G + i].push(t);
  }
  const inTri = (px, py, t) => {
    const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2];
    const d1 = (px - pos[b]) * (pos[a + 1] - pos[b + 1]) - (pos[a] - pos[b]) * (py - pos[b + 1]);
    const d2 = (px - pos[c]) * (pos[b + 1] - pos[c + 1]) - (pos[b] - pos[c]) * (py - pos[c + 1]);
    const d3 = (px - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (py - pos[a + 1]);
    return !((d1 < -1e-12 || d2 < -1e-12 || d3 < -1e-12) && (d1 > 1e-12 || d2 > 1e-12 || d3 > 1e-12));
  };
  return radii.map((r) => {
    let miss = 0;
    for (let k = 0; k < n; k++) {
      const th = ((k + 0.37) * 2 * Math.PI) / n, px = r * Math.cos(th), py = r * Math.sin(th);
      if (!cells[cellOf(py) * G + cellOf(px)].some((t) => inTri(px, py, t))) miss++;
    }
    return miss;
  });
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
// (closed tiles: a kaleidoscope of the smallest triangles and his own, cone points alone, a cone point and
//  mirrors, four and six corners; and closed-core cusped tiles: n-1214-221333)
const CLOSED = ['h:*6.4.2', 'h:*2.3.7', 'h:6.4.2', 'h:2.2.2.3', 'h:3.3.3.3', 'h:2*3.2', 'h:*2.2.2.2.2', 'h:2.2.2.2.2.2', 'h:2.3x'];
const CUSPED_CLOSED = ['h:2.4.i', 'h:2.3.i', 'h:3.3.i', 'h:*2.3.i', 'h:2.2.2.i', 'h:i.i.i', 'h:*i.i.i', 'h:i.i.i.i', 'h:2.2*i', 'h:3.3.3*i'];
const HANDLE_CLOSED = ['h:oi.i.i', 'h:oi', 'h:o*i', 'h:oo', 'h:ooo', 'h:ooooooo', 'h:o2', 'h:o2.2', 'h:xxx', 'h:o**', 'h:2*x', 'h:2.ix'];

test('a closed or closed-core cusped tile unfolds until the last instant, then fills only the gaps at the rim', () => {
  for (const key of [...CLOSED, ...CUSPED_CLOSED, ...HANDLE_CLOSED]) {
    const scene = buildUnfold(key), T = tilingOf(scene), plan = T.plan, last = plan.phases.at(-1);
    assert.ok(last.copies.length && last.layer === plan.layers && last.t1 === plan.T, `${key}: copies move throughout the pattern`);
    assert.equal(plan.stops.length, plan.phases.length - 1, `${key}: no extra stop before the end`);
    for (const lead of [0, 1.5]) {
      const L = layoutOf(scene, lead), ticks = L.stops.map((x) => x.t);
      assert.equal(L.lay.tile, last.t1);
      assert.equal(ticks.at(-1), 1);
      assert.equal(stopOf(L.lay, 0.99999), null);
      assert.equal(stopOf(L.lay, 1), 'pattern');
      assert.equal(wordsAt(scene, stateWithLead(L, 0.99999)), `layer ${plan.layers} of ${plan.layers}`);
      assert.equal(wordsAt(scene, stateWithLead(L, 1)), '');
      for (let i = 1; i < ticks.length; i++) assert.ok(ticks[i] - ticks[i - 1] >= 0.06 - 1e-9, `${key}: two stops too close`);
    }
    // The old fill started at 85% of the pattern. The final layer now comes out like any other.
    const mid = (last.t0 + last.t1) / (2 * plan.T);
    mapTiling(scene, mid);
    assert.ok(last.copies.every((k) => T.state[k] === 1), `${key}: last layer moves`);
    assert.equal(wordsAt(scene, { t: 0, tile: mid }), `layer ${plan.layers} of ${plan.layers}`);
    const inner = [0.5, 0.75, 0.9], outer = [0.99, 0.995, 0.998];
    const almost = 1 - Number.EPSILON;
    mapTiling(scene, almost);
    const before = T.pos.slice(), outlines = T.outlines.map((l) => l.out.slice());
    const missing = bare(T, outer);
    assert.equal(sum(bare(T, inner)), 0, `${key}: the middle is already covered`);
    assert.ok(sum(missing) > 100, `${key}: still jagged at the last instant (${missing} of 360 bare)`);
    mapTiling(scene, 1);
    const after = bare(T, [...inner, ...outer]);
    assert.equal(sum(after), 0, `${key}: the whole disc is covered at the endpoint (${after} of 360 bare)`);
    const end = 3 * T.off[T.copies.length];
    assert.ok(T.pos.subarray(0, end).every((x, i) => Math.abs(x - before[i]) < 1e-6), `${key}: no tile stretches`);
    assert.ok(T.outlines.every((l, k) => l.out.every((x, i) => Math.abs(x - outlines[k][i]) < 1e-6)), `${key}: no outline stretches`);
    let far = 0;
    for (let i = 0; i < T.pos.length; i += 3) far = Math.max(far, Math.hypot(T.pos[i], T.pos[i + 1]));
    near(far, 1, 1e-6, `${key}: the edge is on the circle`);
    mapTiling(scene, almost);
    assert.ok(T.pos.every((x, i) => x === before[i]), `${key}: moving back removes the fill and restores every vertex`);
  }
  for (const key of ['h:*6.4.2', 'h:3.3.3.3', 'h:2.3x', 'h:2.4.i', 'h:oi.i.i', 'h:oo', 'h:2.ix']) {
    const scene = buildUnfold(key, { chart: 'klein' }), T = tilingOf(scene);
    assert.ok(T.plan.fill && T.plan.fill.inner > 0.6, `${key} (klein): rim fill planned`);
    assert.equal(stopOf(layoutOf(scene).lay, 0.99999), null, `${key} (klein): stays continuous until 1`);
    mapTiling(scene, 1);
    assert.equal(sum(bare(T, [0.5, 0.9, 0.99, 0.998])), 0, `${key} (klein): full disc at endpoint`);
  }
});

test('cusped tiling copy outlines fade smoothly toward the rim and packLines encodes fade bounds (n-1214-221333)', () => {
  for (const key of ['h:2.4.i', 'h:2.3.i', 'h:*2.3.i', 'h:i.i.i']) {
    const sc = buildUnfold(key);
    mapUnfold(sc, 0);
    mapTiling(sc, 1);
    const lines = tilingLines(sc, 1, 1, pageLook(THEME, false));
    const faded = lines.filter((l) => l.fade && l.fade[1] > l.fade[0]);
    assert.ok(faded.length >= 20, `${key}: copy outlines carry smooth radial rim fade (${faded.length})`);
    for (const l of faded) assert.ok(l.fade[0] > 0.7 && l.fade[1] < 1, `${key}: fade range inside disc (${l.fade})`);
    const state = { data: new Float32Array(0), pts: new Float32Array(0), cum: new Float32Array(0) };
    const segs = R3.packLines(faded.slice(0, 4), 1, 0.002, state);
    assert.ok(segs > 0);
    near(state.data[22], faded[0].fade[0], 1e-6);
    near(state.data[23], faded[0].fade[1], 1e-6);
  }
});

test('the pattern keeps its natural end on an open funnel edge', () => {
  for (const key of ['h:2.3f', 'h:fff', 'h:iff', 'h:i.if', 'h:of', 'h:off', 'h:oof', 'h:o2f', 'h:ffx']) {
    const scene = buildUnfold(key);
    assert.ok(scene, key);
    const T = tilingOf(scene);
    assert.equal(T.plan.fill, null, `${key}: no fill`);
    assert.equal(stopOf(layoutOf(scene).lay, 0.99999), 'pattern', `${key}: ordinary stop tolerance`);
    assert.equal(T.n, T.off[T.copies.length], `${key}: no extra vertices`);
  }
});

test('every visible copy seam stays outlined at full opacity and clear contrast across cusped, compact, mirrored, funnel, and handled surfaces (n-1215-095544)', () => {
  const relLum = ([r, g, b]) => {
    const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (a, b) => {
    const la = relLum(a), lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const DARK_THEME = { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95] };
  for (const [label, look] of [['day', pageLook(THEME, false)], ['night', pageLook(DARK_THEME, true)]]) {
    assert.ok(contrast(look.copy, look.inside[1]) >= 2.5, `${label}: copy seam contrast against sand`);
    assert.ok(contrast(look.copy, look.outside[1]) >= 2.5, `${label}: copy seam contrast against teal`);
    assert.ok(look.rim && look.rim.length === 3, `${label}: rim keeps its own color`);
  }

  const SWEEP = [
    'h:i.i.i', 'h:*i.i.i', 'h:2.2.2.i', 'h:2.3.i',
    'h:2.3.7', 'h:*2.3.7', 'h:3*4', 'h:2.3*', 'h:***',
    'h:fff', 'h:2.3f',
    'h:oo', 'h:ooo', 'h:o2', 'h:of', 'h:off', 'h:oof', 'h:o2f',
  ];
  const SPAN_FULL = 0.045;
  for (const key of SWEEP) {
    const sc = buildUnfold(key);
    assert.ok(sc, key);
    const T = tilingOf(sc);
    const copies = T.plan.copies;
    // 1. Every depth-1 copy has all its boundary edges in T.outlines so moving seams never vanish.
    const d1 = copies.filter((c) => c.depth === 1);
    const edgeCount = sc.hyp.mesh.boundary.length;
    for (const c of d1) {
      const got = T.outlines.filter((o) => o.copy === c.index).length;
      assert.equal(got, edgeCount, `${key}: depth-1 copy ${c.index} keeps all ${edgeCount} outlines`);
    }
    // 2. Every copy edge spanning >= 0.045 disc radii is kept in T.outlines at full alpha === 1
    // (or deduplicated onto an earlier copy that also keeps it).
    mapUnfold(sc, 0);
    mapTiling(sc, 1);
    const shownByCopy = new Map();
    for (const o of T.outlines) {
      let set = shownByCopy.get(o.copy);
      if (!set) { set = new Set(); shownByCopy.set(o.copy, set); }
      set.add(o.edge);
      if (o.dup > 0) assert.ok(T.outlines.some((m) => m.copy === o.dup && m.alpha >= o.alpha - 1e-9), `${key}: dup owner ${o.dup} exists for copy ${o.copy}`);
    }
    let fullCount = 0;
    for (const o of T.outlines) {
      if (o.alpha === 1) fullCount++;
      const pts = o.out, n = pts.length / 3;
      let len = 0;
      for (let i = 1; i < n; i++) len += Math.hypot(pts[3 * i] - pts[3 * (i - 1)], pts[3 * i + 1] - pts[3 * (i - 1) + 1]);
      const fullCutoff = T.outlines.length < 2200 ? 0.06 : 0.08;
      if (len >= fullCutoff) {
        assert.equal(o.alpha, 1, `${key}: visible arc of length ${len.toFixed(3)} on copy ${o.copy} keeps alpha=1`);
      } else if (T.outlines.length < 2200 && len >= SPAN_FULL) {
        assert.ok(o.alpha >= 0.5, `${key}: arc of length ${len.toFixed(3)} on copy ${o.copy} keeps clear alpha (${o.alpha.toFixed(3)})`);
      }
    }
    assert.ok(fullCount >= 6, `${key}: expected multiple full-alpha visible copy arcs (${fullCount})`);
    for (const [label, look] of [['day', pageLook(THEME, false)], ['night', pageLook(DARK_THEME, true)]]) {
      const lines = tilingLines(sc, 1, 1, look);
      assert.ok(lines.every((l) => finite(l.points) && l.width > 0 && (l.alpha === undefined || l.alpha > 0)), `${key} (${label}): finite positive seams`);
    }
  }
  // Specifically verify ∞∞∞ depth-2 lateral arcs are all drawn at full alpha === 1.
  const iii = buildUnfold('h:i.i.i');
  mapUnfold(iii, 0);
  mapTiling(iii, 1);
  const Tiii = tilingOf(iii);
  const d2Shown = Tiii.outlines.filter((o) => Tiii.plan.copies[o.copy].depth === 2 && o.alpha === 1);
  assert.ok(d2Shown.length >= 60, `∞∞∞ depth-2 arcs at full alpha (${d2Shown.length})`);

  // Sweep non-hyperbolic unfold classes (flat, spherical, open) across t=0..1 and tile=0..1.
  for (const id of ['2222', '22x', 'xx', 's:5.3.2', 'e:22i']) {
    const sc = buildUnfold(id);
    assert.ok(sc, id);
    for (const t of [0, 0.3, 0.7, 1]) {
      mapUnfold(sc, t);
      const lines = unfoldLines(sc, 1, pageLook(DARK_THEME, true));
      assert.ok(lines.length > 0 && lines.every((l) => finite(l.points) && l.width > 0), `${id} t=${t}`);
    }
    mapUnfold(sc, 0);
    mapTiling(sc, 1);
    const tl = tilingLines(sc, 1, 1, pageLook(DARK_THEME, true));
    assert.ok(tl.length > sc.edges.length && tl.every((l) => finite(l.points) && l.width > 0 && (l.alpha === undefined || l.alpha > 0)), `${id} pattern`);
  }
});

// His note of Fri 18 Dec 2026, 13:32, on 732 unfolded on the iPad: "I'm looking at the edges between tiles and they cut
// off at some point, so I want the edges between tiles to extend all the way to infinity." The class: the pattern of
// every hyperbolic unfolding whose tile does not reach the rim (cone points, mirrors, a funnel, a handle), in the disc
// and in Klein's chart. A tile that reaches the rim keeps its cut and its fade: his note of Mon 14 Dec 2026, 22:13,
// on 24∞ ("after a couple of recursions, the edges are essentially invisible").
test('a tile that does not reach the rim has every edge of every copy out to the rim; a tile that reaches it keeps its cut (n-1218-133216)', () => {
  const spanOf = (o) => { let len = 0; for (let i = 1, n = o.out.length / 3; i < n; i++) len += Math.hypot(o.out[3 * i] - o.out[3 * (i - 1)], o.out[3 * i + 1] - o.out[3 * (i - 1) + 1]); return len; };
  const farOf = (o) => { let far = 0; for (let i = 0, n = o.out.length / 3; i < n; i++) far = Math.max(far, Math.hypot(o.out[3 * i], o.out[3 * i + 1])); return far; };
  const said = [];
  for (const [key, chart] of [['h:7.3.2', 'disc'], ['h:7.3.2', 'klein'], ['h:*7.3.2', 'disc'], ['h:2.2.2.3', 'disc'], ['h:3.3.3.3', 'disc'], ['h:3*4', 'disc'], ['h:2.3*', 'disc'], ['h:o2', 'disc'], ['h:2.3f', 'disc']]) {
    const sc = buildUnfold(key, { chart });
    assert.ok(sc, key);
    const T = tilingOf(sc), copies = T.plan.copies, per = T.levels.at(-1).mesh.boundary.length, name = `${key} (${chart})`;
    assert.equal(T.whole, true, `${name}: the tile does not reach the rim`);
    assert.ok((copies.length - 1) * per <= OUTLINE_ALL, `${name}: its edges are within the most that are drawn (${(copies.length - 1) * per})`);
    assert.equal(T.capped, false, `${name}: none is cut`);
    assert.equal(T.outlines.length, (copies.length - 1) * per, `${name}: every edge of every copy is an outline`);
    assert.ok(T.outlines.every((o) => o.alpha >= OUTLINE_FAINT && o.alpha <= 1), `${name}: none pales further than ${OUTLINE_FAINT}`);
    mapUnfold(sc, 0);
    mapTiling(sc, 1);
    const shown = T.outlines.filter((o) => o.shown);
    // every copy has its edges drawn, by itself or by the neighbour that shares one (dup)
    const drawn = new Set(shown.map((o) => o.copy));
    const lone = copies.filter((c) => c.index > 0 && !drawn.has(c.index) && !T.outlines.some((o) => o.copy === c.index && o.dup >= 0));
    assert.equal(lone.length, 0, `${name}: no copy is left without an edge`);
    const small = shown.filter((o) => spanOf(o) < OUTLINE[0]);
    if (copies.length > 1000) assert.ok(small.length > 500, `${name}: the edges shorter than ${OUTLINE[0]}, which were cut, are drawn (${small.length})`);
    const far = Math.max(...shown.map(farOf)), reach = Math.max(...copies.map((c) => Math.hypot(c.disc[0], c.disc[1]) + c.disc[2]));
    if (!sc.hyp.funnels && !key.includes('f')) assert.ok(far > 0.97 && far > Math.min(1, reach) - 0.02, `${name}: the edges go as far out as the copies do (${far.toFixed(4)} of the radius; the copies ${reach.toFixed(4)})`);
    for (const look of [pageLook(THEME, false), pageLook({ front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95] }, true)]) {
      const lines = tilingLines(sc, 1, 1, look);
      assert.ok(lines.length >= shown.length, `${name}: every shown edge is handed to the renderer (${lines.length} lines for ${shown.length})`);
      assert.ok(lines.every((l) => finite(l.points) && l.width > 0 && (l.alpha === undefined || l.alpha >= OUTLINE_FAINT - 1e-9 || l.points.length > 6)), `${name}: no hairline too faint to see`);
    }
    said.push(`${name} ${T.outlines.length} edges, ${small.length} short, out to ${far.toFixed(3)}`);
  }
  for (const key of ['h:2.3.i', 'h:2.4.i', 'h:*2.3.i', 'h:i.i.i']) {
    const sc = buildUnfold(key);
    assert.ok(sc, key);
    const T = tilingOf(sc);
    assert.equal(T.whole, false, `${key}: the tile reaches the rim`);
    assert.ok(T.outlines.length <= OUTLINE_MAX, `${key}: at most ${OUTLINE_MAX} outlines (${T.outlines.length})`);
    mapUnfold(sc, 0);
    mapTiling(sc, 1);
    assert.ok(T.outlines.every((o) => T.plan.copies[o.copy].depth === 1 || spanOf(o) > OUTLINE[0] - 1e-3), `${key}: an edge shorter than ${OUTLINE[0]} is still left out`);
  }
  assert.ok(said.length === 9, said.join('; '));
});

test('standard, cusped, and funnel hyperbolic tilings keep staggered non-colliding z tiers and ball bounds (n-1214-160818)', () => {
  for (const key of ['h:2.3.7', 'h:2.2.2.3', 'h:3*4', 'h:2.3*', 'h:*2.3.7', 'h:2.3.i', 'h:i.i.i', 'h:fff', 'h:2.3f']) {
    const sc = buildUnfold(key), T = tilingOf(sc), plan = T.plan, D = plan.D;
    mapUnfold(sc, 0);
    for (const u of [0.15, 0.5, 0.85]) {
      mapTiling(sc, u);
      const cruising = [];
      for (let k = 1; k < plan.copies.length; k++) {
        if (T.state[k] !== 1) continue;
        const c = plan.copies[k], kind = D.edges[c.edge].motion.kind;
        if (kind === 'reflection' || kind === 'glide') {
          assert.equal(c.lift, 0, `${key}: under-paper copy ${k} has no upward lift`);
          continue;
        }
        assert.ok(c.lift > 0, `${key}: over-paper copy ${k} has pseudo-3D lift`);
        if (D.cusped) {
          for (let v = T.off[k]; v < T.off[k + 1]; v++) {
            const x = T.pos[3 * v], y = T.pos[3 * v + 1], z = T.pos[3 * v + 2];
            assert.ok(Math.hypot(x, y, z) < 1, `${key} u=${u}: cusped vertex stays inside unit ball`);
          }
        }
        if (T.sOf[k] >= 0.2 && T.sOf[k] <= 0.8) cruising.push(c);
      }
      for (let i = 0; i < cruising.length; i++) {
        for (let j = i + 1; j < cruising.length; j++) {
          assert.notEqual(cruising[i].lift, cruising[j].lift, `${key} u=${u}: simultaneous cruising copies differ in lift`);
        }
      }
    }
    mapTiling(sc, 1);
    for (let i = 2; i < T.pos.length; i += 3) assert.equal(T.pos[i], 0, `${key}: landed flat`);
    mapUnfold(sc, 1);
  }
});

test('Klein chart (n-1213-144039): compacts, cusps, funnels, and crosscaps fold, tile, morph, and match Klein ball coordinates', () => {
  const KLEIN_SIGS = ['3333', '*642', '237', '*237', '3*4', '23i', '*23i', 'iii', '22*i', 'i*2', 'fff', '2f*', 'f*2', '*22*', '*|*|*', '23f', '***', '23x'];
  const DARK_THEME = { front: [0.22, 0.56, 0.54], back: [0.68, 0.58, 0.36], ink: [0.9, 0.9, 0.92] };
  const look = pageLook(DARK_THEME, true);
  for (const s of KLEIN_SIGS) {
    const k = keyOf(s);
    assert.ok(k, `${s}: unfold key`);
    const sd = buildUnfold(k, { chart: 'disc' });
    const sk = buildUnfold(k, { chart: 'klein' });
    assert.ok(sd && sk, `${s}: disc & klein scenes`);
    assert.equal(sk.hyp.chart, 'klein', `${s}: chart set`);
    assert.equal(sk.n, sd.n, `${s}: vertex count matches`);

    // Flat tile & closed sheet match 2 / (1 + |p|^2) * p of Poincaré ball coordinates.
    for (const t of [0, 0.5, 1]) {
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
      const ul = unfoldLines(sk, 1, look);
      assert.ok(ul.length > 0 && ul.every((l) => finite(l.points) && l.width > 0), `${s} t=${t}: finite unfoldLines`);
    }

    // Tiling plan, vertex landing, bounding frame, and lines in Klein coordinates.
    mapUnfold(sk, 0);
    const T = tilingOf(sk);
    assert.equal(T.plan.chart, 'klein', `${s}: tiling plan chart`);
    assert.ok(T.copies.length >= 20, `${s}: Klein tiling copies (${T.copies.length})`);
    mapTiling(sk, 0.4);
    assert.ok(finite(T.pos) && T.frame && T.frame.radius > 0 && T.frame.radius <= 1.05, `${s} u=0.4: frame in Klein disc`);
    const tlMid = tilingLines(sk, 0.4, 1, look);
    assert.ok(tlMid.length > sk.edges.length && tlMid.every((l) => finite(l.points) && l.width > 0), `${s} u=0.4: finite tilingLines`);
    mapTiling(sk, 1);
    assert.ok(finite(T.pos));
    for (let i = 2; i < T.pos.length; i += 3) assert.equal(T.pos[i], 0, `${s}: landed flat on z=0`);
    const d = patternDisc(T, 1);
    near(d[0], T.frame.center[0], 1e-5, `${s}: patternDisc x`);
    near(d[1], T.frame.center[1], 1e-5, `${s}: patternDisc y`);
    near(d[2], T.frame.radius, 1e-5, `${s}: patternDisc r`);
    mapUnfold(sk, 1);

    // Lead leg morph onto the page's figure in Klein coordinates without fading or NaNs.
    const fig = figureOf(s);
    const pl = placeOnFigure(sk, fig);
    assert.ok(pl, `${s}: placeOnFigure`);
    if (s !== '23x') assert.ok(pl.sets || pl.exact, `${s}: smooth morph/plate lead in Klein (${pl.kind})`);
    for (const w of [0, 0.5, 1]) {
      mapLead(sk, pl, w);
      assert.ok(finite(sk.pos), `${s} lead w=${w}: finite pos`);
    }
    mapUnfold(sk, 1);
  }
});

test('still kaleidoscope plates skip the leftover plain figure leg and open directly on the painted tile (n-1219-130019)', () => {
  const PLATES = [
    '*238', '*237', '*245', '*248', '*642', '*3333', '*552', '*288', '*433', '*335',
    '*23i', '*iii', '*|*|*', '*22222', '*222222', '*2223', '*2225', '*2233',
    '*632', '*442', '*333', '*2222',
  ];
  for (const s of PLATES) {
    const m = makeModel(parseSignature(s));
    const key = m.kind === 'H' ? keyOf(s) : s;
    const sc = buildUnfold(key);
    const fig = { pose: pose(build({ orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) }), { orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) }), feats: featuresOf(m) };
    const pl = placeOnFigure(sc, fig);
    assert.ok(sc && pl, `${s}: scene and place`);
    assert.equal(skipsLead(sc, pl), true, `${s}: skips leftover plain plate`);
    assert.equal(leadSecondsFor(sc, pl), 0, `${s}: 0 s lead`);
    const L = layoutOf(sc, leadSecondsFor(sc, pl));
    assert.equal(L.lam, 0, `${s}: lam=0`);
    assert.equal(L.lay.a, 0, `${s}: tile=surface at j=0`);
    assert.deepEqual(stateWithLead(L, 0), { t: 0, tile: 0, w: 1 }, `${s}: opens on painted tile`);
    assert.equal(leadLook(pl, 1).guest, 1, `${s}: painted sheet fully shown`);
    assert.equal(leadLook(pl, 1).page, 0, `${s}: plain page figure hidden`);
    assert.equal(L.stops[0].label, 'tile = surface', `${s}: first stop label`);
  }
  // Hinge pillows still keep their smooth morph lead leg.
  for (const s of ['238', '237', '3333', '2222']) {
    const m = makeModel(parseSignature(s));
    const key = m.kind === 'H' ? keyOf(s) : s;
    const sc = buildUnfold(key);
    const fig = { pose: pose(build({ orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) }), { orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) }), feats: featuresOf(m) };
    const pl = placeOnFigure(sc, fig);
    assert.equal(skipsLead(sc, pl), false, `${s}: hinge pillow keeps lead`);
    assert.equal(leadSecondsFor(sc, pl), 2.4, `${s}: 2.4 s morph`);
  }
});

test('in every chart the pattern lies where its place on the journey puts it, however often it was drawn on the way', () => {
  // (the copies at rest were put into the six charts that are neither the disc nor Klein's again at every drawing: in the
  // logarithmic disc the tile of ∗642 was a point after a second of the journey. Found on Wed 23 Dec 2026)
  const apart = (a, b) => { let d = Math.abs(a.length - b.length); for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
  for (const [s, charts] of [['*642', ['disc', 'klein', 'log', 'band', 'equi', 'area', 'soft', 'uhp']], ['23i', ['log', 'band', 'uhp']], ['o2', ['log', 'band', 'uhp']]]) for (const chart of charts) {
    const often = buildUnfold(keyOf(s), { chart });
    for (const u of [0, 0.3, 0.6]) mapTiling(often, u);
    for (const u of [1, 0.6]) {
      mapTiling(often, u);
      const T = mapTiling(often, u), once = mapTiling(buildUnfold(keyOf(s), { chart }), u);
      const edges = T.outlines.map((L, i) => (L.shown || once.outlines[i].shown ? apart(L.out, once.outlines[i].out) : 0));
      near(Math.max(apart(T.pos, once.pos), apart(T.frame.center, once.frame.center), ...edges), 0, 1e-6, `${s} in the ${chart} at ${u}:`);
    }
  }
});
