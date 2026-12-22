// What stands behind a part of a figure is not seen: the Surface's labels (gl3-names.js, labelCovered), the Unfold view's
// marks (render3d-mesh.js, hiddenBehind) and lines, and its sheet, which is solid (unfold-look.js, sheetIsSolid).
//
// His notes of Fri 11 Dec 2026, from the iPad. 22:03: "right now I have labels like O1, O2, and, right now they're
// rendered even though they're behind the handles. I think they should be more physical looking, so if they're
// behind, I shouldn't be able to see them." 22:06, on ∗532 unfolding: "the ball has opacity I think that's
// unnecessary. Generally speaking, the unfolding shapes, I don't need opacity unless it has internal surfaces like
// Klein bottle, but generally make it, solid, no transparency."
import test from 'node:test';
import assert from 'node:assert/strict';

import { labelCovered } from '../src/gl3.js';
import { hiddenBehind } from '../src/vendor/zipper/render3d-mesh.js';
import { buildUnfold, mapUnfold, tilingLines, mapTiling } from '../src/unfold.js';
import { unfoldLines, paperOf, sheetIsSolid, linesThrough, DAY_LOOK } from '../src/unfold-look.js';
import { PRINT_OPACITY } from '../src/vendor/folding/palette.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';

// ---- the Surface's labels ---------------------------------------------------------------------------------------------
const EYE = [0, 10, 0];                                        // (the eye, on the y axis: it looks down it at the middle)
const ball = (id, c, R) => ({ id, c, R });
const covered = (p, pieces, tubes = [], self = -1, selfTube = -1) => labelCovered(EYE[0], EYE[1], EYE[2], p[0], p[1], p[2], pieces, tubes, self, selfTube);

test('a label behind another piece\'s ball is covered; beside it, or in front of it, it is not', () => {
  const pieces = [ball(0, [0, 0, 0], 1), ball(1, [0, -4, 0], 1)];
  assert.equal(covered([0, -2.2, 0], pieces, [], 1), true, 'straight behind the first ball');
  assert.equal(covered([1.6, -2.2, 0], pieces, [], 1), false, 'beside it: the line of sight passes the ball');
  assert.equal(covered([0, 1.5, 0], pieces, [], 0), false, 'in front of it');
  assert.equal(covered([0, 1.02, 0], pieces, [], -1), false, 'a hair in front of the ball, of no piece: not covered by what lies behind it');
});

test('a label on the far side of its own ball is covered by it, and one on the near side is not, even inside the ball\'s sphere', () => {
  const pieces = [ball(0, [0, 0, 0], 1)];
  assert.equal(covered([0, -1.3, 0], pieces, [], 0), true, 'the tip of a spike that points straight away');
  assert.equal(covered([0.4, -1.3, 0], pieces, [], 0), true, 'and of one a little to the side of that');
  assert.equal(covered([1.25, -0.5, 0], pieces, [], 0), false, 'a spike that points away but stands out past the ball\'s outline is seen');
  assert.equal(covered([0, 1.3, 0], pieces, [], 0), false, 'on the near side');
  assert.equal(covered([0.3, 0.8, 0], pieces, [], 0), false, 'the label of a neck, inside the sphere on the near side: the neck has opened the ball there');
  // (before his note a label was never covered by its own ball: it was drawn faint, through it)
  assert.equal(covered([0, -1.3, 0], pieces, [], -1), true, 'and with no piece of its own, the ball covers it as any other does');
});

test('a label behind a handle\'s tube is covered; one beside the tube is not, nor a cut\'s number in the middle of its own tube', () => {
  const pieces = [ball(0, [0, 0, 0], 1)];
  // a tube that stands over the ball like a handle: up from (-0.6, 0, 0.8) over the top at z = 2.2 and down again
  const path = Array.from({ length: 25 }, (_, i) => { const a = (Math.PI * i) / 24; return [-0.6 * Math.cos(a) * 1, 0, 0.8 + 1.4 * Math.sin(a)]; });
  const tubes = [{ rho: 0.25, path }];
  const top = [0, 0, 2.2];
  assert.equal(covered([top[0], -0.6, top[2]], pieces, tubes), true, 'a label behind the top of the handle');
  assert.equal(covered([top[0], 0.6, top[2]], pieces, tubes), false, 'the same label in front of it');
  assert.equal(covered([top[0], -0.6, top[2] + 0.5], pieces, tubes), false, 'behind, but over the tube: the line of sight clears it');
  assert.equal(covered([0, -0.6, 1.5], pieces, tubes), false, 'seen through the handle\'s opening');
  assert.equal(covered(top, pieces, tubes, -1, 0), false, 'a cut\'s number stands in the middle of its tube, which does not cover it');
  assert.equal(covered(top, pieces, [tubes[0], { rho: 0.25, path: path.map((p) => [p[0], p[1] + 1, p[2]]) }], -1, 0), true, 'another handle in front of it does');
  // (a tube counts as thick as its waist: a label that stands off it by its own width and a little is clear of it)
  assert.equal(covered([top[0] , 0, top[2] + 0.25 + 0.17], pieces, tubes), false, 'a handle\'s own label, on the side of the tube that is turned to the eye\'s left or right');
  assert.equal(labelCovered(0, 10, 0, 0, 0, 0, null, null), false, 'no figure: nothing covers');
});

test('the page\'s own figure: on oo each handle\'s tube covers what stands behind its top, from the front and from the back', () => {
  const m = makeModel(parseSignature('oo')), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, P = pose(build(view), view);
  assert.ok(P.tubes.length === 2 && P.tubes.every((t) => t.rho > 0 && t.path.length > 4), 'two handles, each with its middle line and its waist');
  for (const t of P.tubes) {
    const mid = t.path[t.path.length >> 1];
    for (const side of [1, -1]) {
      const eye = [mid[0], mid[1] + side * 12, mid[2]], behind = [mid[0], mid[1] - side * (t.rho + 0.3), mid[2]], before = [mid[0], mid[1] + side * (t.rho + 0.3), mid[2]];
      assert.equal(labelCovered(eye[0], eye[1], eye[2], behind[0], behind[1], behind[2], P.pieces, P.tubes), true, 'behind the tube');
      assert.equal(labelCovered(eye[0], eye[1], eye[2], before[0], before[1], before[2], P.pieces, P.tubes), false, 'in front of it');
    }
  }
});

// ---- the Unfold view's marks ------------------------------------------------------------------------------------------
// (an eye on the z axis at z = 10, looking down it: x and y as they are, and the distance along the eye's axis 10 − z)
const PV = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, 10, 10]);

test('a point behind a triangle of the surface is hidden; in front of it, beside it, or on it, it is not', () => {
  const pos = new Float32Array([-1, -1, 1, 1, -1, 1, 0, 1, 1]), tri = new Uint32Array([0, 1, 2]);
  const pts = [[0, 0, 0], [0, 0, 2], [0.9, 0.9, 0], [0, 0, 1], [0, 0, 0.995], [0, -0.2, -6]];
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, pts, 0.02), [true, false, false, false, false, true]);
  // (seen from the eye's side the far point lies inside the triangle's picture: a line of sight, not a straight drop)
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[1.3, -1.3, -5]], 0.02), [true], 'the triangle\'s picture is larger than the triangle, for a point farther off');
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[1.3, -1.3, 0.5]], 0.02), [false]);
  assert.deepEqual(hiddenBehind(pos, 3, tri, 0, PV, pts, 0.02), [false, false, false, false, false, false], 'no surface: nothing is hidden');
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [], 0.02), []);
  // (with a spread a point is hidden only if what lies beside it in the picture is hidden too: a point behind the
  //  triangle a hair inside its lower edge is seen, as a mark at a horizon of the surface is; one behind its middle is not)
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[0, -0.98, 0], [0, 0, 0]], 0.02, null, [0.05, 0.05]), [false, true]);
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[0, -0.98, 0]], 0.02), [true], 'with no spread it is hidden');
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[0, -0.98, 0]], 0.02, null, [0, 0]), [true], 'nor with a spread of nothing');
  // (a point behind the eye is not asked about, and a triangle with a corner behind the eye hides nothing)
  assert.deepEqual(hiddenBehind(pos, 3, tri, 1, PV, [[0, 0, 11]], 0.02), [false]);
  assert.deepEqual(hiddenBehind(new Float32Array([-1, -1, 1, 1, -1, 1, 0, 1, 12]), 3, tri, 1, PV, [[0, 0, 0]], 0.02), [false]);
});

test('on a globe of triangles the points of the far half are hidden and those of the near half are not', () => {
  // an octahedron's eight faces, each cut in four, pushed out to the unit sphere
  const V = [], T = [], at = new Map();
  const put = (p) => { const l = Math.hypot(p[0], p[1], p[2]), q = [p[0] / l, p[1] / l, p[2] / l], k = q.map((x) => x.toFixed(6)).join(); if (!at.has(k)) { at.set(k, V.length / 3); V.push(...q); } return at.get(k); };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const face = (a, b, c, d) => { if (!d) { T.push(put(a), put(b), put(c)); return; } const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); face(a, ab, ca, d - 1); face(ab, b, bc, d - 1); face(ca, bc, c, d - 1); face(ab, bc, ca, d - 1); };
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) face([sx, 0, 0], [0, sy, 0], [0, 0, sz], 2);
  const pos = new Float32Array(V), tri = new Uint32Array(T), n = pos.length / 3, m = tri.length / 3;
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]);
  const hid = hiddenBehind(pos, n, tri, m, PV, pts, 0.02);
  let wrong = 0, near = 0, far = 0;
  // (the eye at 10 sees a little less than half of the sphere: what lies beyond z = 1/10. The points within a
  //  triangle's size of that rim are not asked about.)
  for (let i = 0; i < n; i++) { const z = pts[i][2]; if (Math.abs(z - 0.1) < 0.25) continue; if (z > 0.1) { near++; if (hid[i]) wrong++; } else { far++; if (!hid[i]) wrong++; } }
  assert.ok(near > 20 && far > 20 && wrong === 0, `${near} points of the near half, ${far} of the far half, ${wrong} told wrongly`);
});

// ---- the sheet --------------------------------------------------------------------------------------------------------
const sceneOfSig = (sig) => buildUnfold(hypUnfoldKey(sigOf(makeModel(parseSignature(sig)))));

test('an unfolding\'s sheet is solid, and no line shows through it: every flat surface but the two that pass through themselves, and those of the sphere and of the hyperbolic plane', () => {
  const FLAT = ['2222', '333', '442', '632', 'o', '**', '*x', '22*', '*2222', '*333', '*442', '*632', '2*22', '3*3', '4*2', 'xx', '22x'];
  const CLEAR = { xx: 'klein', '22x': 'crosscap' };
  for (const id of FLAT) {
    const S = buildUnfold(id);
    assert.ok(S, id);
    assert.equal(sheetIsSolid(S), !CLEAR[id], `${id}: ${S.group.fold}`);
    if (CLEAR[id]) assert.equal(S.group.fold, CLEAR[id], id);
    for (const t of [1, 0.5, 0]) {
      mapUnfold(S, t);
      const p = paperOf(S, t, DAY_LOOK, 1), lines = unfoldLines(S, 1, DAY_LOOK);
      assert.equal(p.style.opacity, CLEAR[id] ? PRINT_OPACITY : 1, `${id} at ${t}: the sheet's opacity`);
      if (p.colours) assert.equal(p.colours.opacity, p.style.opacity, `${id} at ${t}: the same when only its colours are handed over`);
      assert.ok(lines.length > 0, id);
      if (CLEAR[id]) assert.ok(lines.some((l) => l.xray > 0), `${id} at ${t}: its lines show through it, as they did`);
      else assert.ok(lines.every((l) => l.xray === 0), `${id} at ${t}: no line shows through (${lines.filter((l) => l.xray !== 0).length} do)`);
    }
    // the pattern's lines too
    mapUnfold(S, 0); mapTiling(S, 0.6);
    const tl = tilingLines(S, 0.6, 1, DAY_LOOK);
    assert.ok(tl.length > 0 && (CLEAR[id] || tl.every((l) => l.xray === 0)), `${id}: the pattern's lines`);
    mapUnfold(S, 1);
  }
  for (const sig of ['237', '*237', '3*4', '23*', 'fff', 'o2']) {
    const S = sceneOfSig(sig);
    assert.ok(S && sheetIsSolid(S), sig);
    mapUnfold(S, 1);
    assert.equal(paperOf(S, 1, DAY_LOOK, 1).style.opacity, 1, sig);
    assert.ok(unfoldLines(S, 1, DAY_LOOK).every((l) => l.xray === 0), `${sig}: the sheet's lines`);
    mapUnfold(S, 0); mapTiling(S, 0.5);
    assert.ok(tilingLines(S, 0.5, 1, DAY_LOOK).every((l) => l.xray === 0), `${sig}: the pattern's lines`);
    mapUnfold(S, 1);
  }
  for (const key of ['s:*5.3.2', 's:5.3.2', 's:2*3', 'e:5.', 'e:*5.']) {
    const S = buildUnfold(key);
    assert.ok(S && sheetIsSolid(S), key);
    mapUnfold(S, 1);
    assert.equal(paperOf(S, 1, DAY_LOOK, 1).style.opacity, 1, key);
    assert.ok(unfoldLines(S, 1, DAY_LOOK).every((l) => l.xray === 0), `${key}: the sheet's lines`);
    mapUnfold(S, 0); mapTiling(S, 0.7);
    assert.ok(tilingLines(S, 0.7, 1, DAY_LOOK).every((l) => l.xray === 0), `${key}: the pattern's lines`);
    mapUnfold(S, 1);
  }
  // (a list of lines of no scene keeps what it had; of a clear sheet too)
  assert.deepEqual(linesThrough(buildUnfold('xx'), [{ xray: 0.4 }]), [{ xray: 0.4 }]);
  assert.deepEqual(linesThrough(buildUnfold('2222'), [{ xray: 0.4 }, { xray: 0 }]), [{ xray: 0 }, { xray: 0 }]);
  assert.equal(sheetIsSolid(null), false);
});
