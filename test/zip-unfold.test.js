// Zip it up plays the unfolding's own motion where Unfold shows the same thing made: the crosscap of ×.
// His notes: Sun 13 Dec 2026, 09:06, "the unfolding animation is actually nice ... maybe in the zip proof, a similar
// kind of animation is needed"; Mon 14 Dec, 10:15, "the zip proof uses a different motion, so I want to reuse the
// unfolding motion; it looks nicer".
import test from 'node:test';
import assert from 'node:assert/strict';
import { crossFilm, isCrossDisc, stagingOf, filmSheet, LEGS, EYE_EL, CAP_UP, BALL, DISC, ROUND_BY, TIP_FROM } from '../src/zip-unfold.js';
import { stepsOf } from '../src/zipview.js';
import { patchOf, sayZip } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { phaseAt, partAt } from '../src/ziprail.js';
import { projectiveSheet, rowsOnCap } from '../src/unfold-projective.js';
import { regularCorners } from '../src/vendor/zipper/zipper/parts.js';
import { slots } from '../src/vendor/zipper/zipper/view.js';
import { THEME } from '../src/vendor/zipper/theme.js';
import { flag, flagDefs } from '../src/flags.js';
import { PAGE_MIRROR, CROSS_LINE } from '../src/unfold-look.js';

const SURFACES = ['x', 'xx', 'xxx', '2x', '3x', '22x', '222x', 'ox', '*x', 'o', '*632', '3*3', '2222', '2223', 'o33', 'oo', '333*', 'o*', '**', '235', '*235', '24i'];
const patchFor = (sig) => { const r = parseSignature(sig); return r && r.orders ? patchOf(featuresOf(makeModel(r))) : null; };
const FLAT = slots(1).frame.radius * 0.8, ROUND = slots(1).frame.radius;
const film = () => crossFilm({ id: 'x', sense: 1, color: () => [0.2, 0.4, 0.6], flat: FLAT, ball: ROUND });
const { mesh, fold: FOLD } = filmSheet(), { rows, cols } = mesh, RIM = 1 + (rows - 1) * (cols + 1);
/** The sheet at the moment u of leg k, as a row plays it. */
function at(row, k, u) { row[k].set(u); return Float32Array.from(row[k].scene.update()); }
const pt = (P, v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const most = (A, B) => { let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the zip that Unfold shows made is the one pair of ×, and no pair of another surface', () => {
  const found = [];
  let seen = 0;
  for (const sig of SURFACES) {
    const p = patchFor(sig);
    if (!p) continue;
    stepsOf(p).steps.forEach((s, e) => { seen++; if (isCrossDisc(s)) found.push(sig + ':' + e); });
  }
  assert.deepEqual(found, ['x:0'], `of ${seen} zips`);
  assert.ok(seen >= 40);
  assert.equal(isCrossDisc(null), false);
  assert.equal(flag('zip.unfold'), true);
  { const def = flagDefs()['zip.unfold']; assert.ok(def && def.def === true && def.desc, 'listed with the page\'s flags, on, with a line that says what it does'); }
});

test('it begins on the flat patch as the view draws it: the same disc, its two edges where they lie', () => {
  const row = film().row, scene = row[0].scene;
  scene.finish();
  const P = at(row, 0, 0), { pts } = regularCorners(2, 1);
  for (let v = 0; v < mesh.n; v++) assert.ok(Math.abs(P[3 * v + 2]) < 1e-4, 'flat');
  assert.ok(Math.abs(Math.hypot(pts[0][0], pts[0][1]) - DISC) < 1e-12, 'the disc of a patch with two edges');
  // corner i of the flat picture is rim sample c = i cols / C of the sheet, clockwise from the left: column 3 cols / 4 - c
  // (where that is a whole sample: both outlines are round, and they need not have the same number of sides)
  const C = pts.length;
  let same = 0;
  for (let i = 0; i < C; i++) {
    if ((i * cols) % C) continue;
    const c = (i * cols) / C, j = (((3 * cols) / 4 - c) % cols + cols) % cols, q = pt(P, RIM + j);
    assert.ok(Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) < 1e-5, `corner ${i}`);
    same++;
  }
  assert.ok(same >= 8 && C >= 96, `${same} places compared; the flat patch is round too (${C} sides)`);
  // its lines are the word's: two edges, each with its arrow, bold as the pair to zip is
  const lines = scene.lines();
  assert.equal(lines.length, 4);
  assert.ok(lines.every((l) => l.width > 4 && l.alpha === 1));
  assert.equal(row[0].radius(0), FLAT, 'and the camera stands as it does on a flat patch');
  assert.equal(row[0].radius(1), ROUND);
});

test('its three legs join with no jump, and the middle one is the unfolding\'s own fold at every moment', () => {
  const row = film().row;
  row[0].scene.finish();
  assert.ok(row[0].scene === row[1].scene && row[1].scene === row[2].scene, 'one sheet all the way');
  assert.ok(most(at(row, 0, 1), at(row, 1, 0)) < 1e-6, 'the bowl is the unfolding\'s tile');
  assert.ok(most(at(row, 1, 1), at(row, 2, 0)) < 1e-6);
  // the fold: the same shape as fold.fill gives, at the figure's size (whatever way it is turned)
  const fold = FOLD, Rb = stagingOf().ball.R, F = new Float64Array(3 * mesh.n);
  for (const u of [0, 0.2, 0.5, 0.8, 1]) {
    const P = at(row, 1, u);
    fold.fill(u, F);
    for (let k = 0; k < 400; k++) {
      const a = (k * 7919) % mesh.n, b = (k * 104729 + 13) % mesh.n;
      assert.ok(Math.abs(apart(pt(P, a), pt(P, b)) - Rb * apart(pt(F, a), pt(F, b))) < 2e-5, `u ${u}: ${a}, ${b}`);
    }
  }
  // nothing leaps from one frame to the next, in any leg (sixty frames a second)
  for (const k of [0, 1, 2]) {
    const frames = Math.round(60 * row[k].seconds);
    let last = at(row, k, 0), big = 0;
    for (let i = 1; i <= frames; i++) { const P = at(row, k, i / frames); assert.ok(P.every(Number.isFinite)); big = Math.max(big, most(P, last)); last = P; }
    assert.ok(big < 0.09, `leg ${k}: ${big.toFixed(4)} in a frame at the most`);
  }
});

test('at the fold\'s end every point of the rim lies on the opposite one; on the figure the rim is the cap\'s seam', () => {
  const row = film().row, S = stagingOf();
  row[0].scene.finish();
  const B = at(row, 1, 1), half = cols / 2;
  for (let j = 0; j < half; j++) assert.ok(apart(pt(B, RIM + j), pt(B, RIM + j + half)) < 1e-6, `rim ${j}`);
  // and not before: half-way the rim is still open
  { const M = at(row, 1, 0.5); assert.ok(apart(pt(M, RIM), pt(M, RIM + half)) > 0.2); }
  const P = at(row, 2, 1), { c, R } = S.ball, { dir, H, k } = S.cap;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= cols; j++) {
    const d = pt(P, RIM + j).map((x, i) => x - c[i]), h = dot(d, dir);
    assert.ok(Math.hypot(d[0] - h * dir[0], d[1] - h * dir[1], d[2] - h * dir[2]) < 1e-5, 'on the line of the seam');
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  assert.ok(Math.abs(lo - (R + H - k)) < 1e-4 && Math.abs(hi - (R + H + k)) < 1e-4, `the whole seam: ${lo} .. ${hi}`);
  // the patch's two corners, one point of the surface, are the top of the seam
  for (const j of [(3 * cols) / 4, cols / 4]) assert.ok(Math.abs(dot(pt(P, RIM + j).map((x, i) => x - c[i]), dir) - (R + H + k)) < 1e-4);
  // away from the cap the figure is the round ball, and all of it has room in the camera's frame
  let round = 0;
  for (let v = 0; v < mesh.n; v++) {
    const d = pt(P, v).map((x, i) => x - c[i]), l = Math.hypot(...d);
    if (Math.acos(Math.max(-1, Math.min(1, dot(d, dir) / l))) > S.cap.thB + 1e-3) { round++; assert.ok(Math.abs(l - R) < 1e-5); }
    assert.ok(Math.hypot(...pt(P, v)) < 0.85 * ROUND);
  }
  assert.ok(round > 0.5 * mesh.n, 'more than half of the sheet is the round ball');
});

test('the figure stands for the eye the view opens with: the cap up the screen, its cleft to the eye', () => {
  const S = stagingOf(), eye = [0, -Math.cos(EYE_EL), Math.sin(EYE_EL)], up = [0, Math.sin(EYE_EL), Math.cos(EYE_EL)];
  assert.ok(Math.abs(dot(S.cap.dir, eye) - Math.cos(CAP_UP)) < 1e-12 && dot(S.cap.dir, up) > 0.8);
  assert.ok(dot(S.cap.front, eye) > 0.85 && Math.abs(dot(S.cap.front, S.cap.dir)) < 1e-12);
  assert.ok(Math.abs(S.ball.R - BALL) < 1e-12);
  // before any roll the sheet lies as the flat patch does: its own z up, and it rolls about the line across the screen
  assert.ok(apart(S.z0, [0, 0, 1]) < 1e-9 && apart(S.x0, [0, 1, 0]) < 1e-9 && apart(S.ay, [-1, 0, 0]) < 1e-9, JSON.stringify([S.z0, S.x0, S.ay]));
  // at the fold's beginning one looks into the bowl: its opening is within a few degrees of the eye's line
  assert.ok(dot(S.az.map((x) => -x), eye) > Math.cos((15 * Math.PI) / 180));
});

test('in the first leg the disc is half a ball before it is seen edge on, and it never shows as a line', () => {
  const row = film().row, eye = [0, -Math.cos(EYE_EL), Math.sin(EYE_EL)];
  row[0].scene.finish();
  // the pole's direction: from the sheet's middle row out to its pole, which is vertex 0
  const poleDir = (P) => { let c = [0, 0, 0]; for (let j = 0; j < cols; j++) { const q = pt(P, RIM + j); c = c.map((x, i) => x + q[i] / cols); } const d = pt(P, 0).map((x, i) => x - c[i]), l = Math.hypot(...d); return { d: d.map((x) => x / l), deep: l }; };
  let edge = -1, thin = Infinity;
  for (let i = 1; i <= 400; i++) {
    const u = i / 400, P = at(row, 0, u), { d, deep } = poleDir(P);
    // how much of the sheet the eye sees: the rim's disc seen at a slant, or the bulge beside it, whichever is more
    const slant = Math.abs(dot(d, eye)), rimR = apart(pt(P, RIM), pt(P, RIM + cols / 2)) / 2;
    thin = Math.min(thin, Math.max(slant * rimR, deep * Math.sqrt(1 - slant * slant)));
    if (edge < 0 && dot(d, eye) < 0) edge = u;
  }
  assert.ok(edge > ROUND_BY && edge < 0.8, `seen edge on at ${edge}, round by ${ROUND_BY}, tipping from ${TIP_FROM}`);
  assert.ok(thin > 0.45 * DISC, `at its thinnest the sheet is ${thin.toFixed(3)} deep to the eye (the flat disc is ${DISC} across)`);
  // half a ball at ROUND_BY: every point is the ball's radius from the middle of the rim
  { const P = at(row, 0, ROUND_BY), Rb = stagingOf().ball.R; let c = [0, 0, 0]; for (let j = 0; j < cols; j++) { const q = pt(P, RIM + j); c = c.map((x, i) => x + q[i] / cols); } for (let v = 0; v < mesh.n; v += 37) assert.ok(Math.abs(apart(pt(P, v), c) - Rb) < 1e-5); }
});

test('the sheet\'s rows lie evenly on the figure\'s cap: no long side on a lobe\'s outline', () => {
  const S = stagingOf(), thB = S.cap.thB, r = rowsOnCap(thB), body = 40, cap = 32;
  assert.equal(r.length, body + cap);
  assert.equal(mesh.rows, r.length);
  assert.ok(r.every((x, i) => x > (i ? r[i - 1] : 0)) && r[r.length - 1] === 1, 'rising, to the rim');
  assert.ok(Math.max(...r.map((x, i) => x - (i ? r[i - 1] : 0))) < 0.022, 'and no row far from the next on the ball either');
  assert.ok(Math.abs(r[body - 1] - (1 - thB / Math.PI)) < 1e-12, 'the body\'s last row is the foot of the cap');
  // on the figure, down any column, two rows of the cap are never far apart (with even rows of the tile: 0.13 of the ball)
  const row = film().row;
  row[0].scene.finish();
  const P = at(row, 2, 1), R = S.ball.R;
  let far = 0;
  for (let j = 0; j < cols; j++) for (let i = body; i < rows; i++) far = Math.max(far, apart(pt(P, 1 + (i - 1) * (cols + 1) + j), pt(P, 1 + i * (cols + 1) + j)));
  assert.ok(far < 0.06 * R, `the longest side down the cap is ${(far / R).toFixed(3)} of the ball's radius`);
  // a sheet with a count of rows is the unfolding's own, as it was
  { const { mesh: m } = projectiveSheet(1); assert.equal(m.rows, 48); assert.ok(Array.from(m.r).every((x, i) => x === (i + 1) / 48)); }
});

test('a moment of it is drawn the same whatever was drawn before, the rail has every place of it, and it ends in a rest', () => {
  const a = film().row, b = film().row;
  a[0].scene.finish(); b[0].scene.finish();
  for (const k of [0, 1, 2]) {
    for (const u of [0.1, 0.95, 0.4]) at(a, k, u);
    at(b, 2 - k, 0.3);
    assert.ok(most(at(a, k, 0.63), at(b, k, 0.63)) === 0, `leg ${k}`);
    assert.ok(a[k].scene.lines().every((l) => l.points.every(Number.isFinite)));
  }
  assert.deepEqual(a.map((ph) => !!ph.rest), [false, false, false, true]);
  assert.ok(Math.abs(a.reduce((s, ph) => s + ph.seconds, 0) - (LEGS.round + LEGS.fold + LEGS.draw + LEGS.rest)) < 1e-12);
  for (let i = 0; i <= 200; i++) { const p = phaseAt(a, i / 200); assert.ok(p && Math.abs(partAt(a, p.i, p.u) - i / 200) < 1e-12); }
  { const p = phaseAt(a, 1); assert.ok(p.i === 2 && Math.abs(p.u - 1) < 1e-12, 'the end is the finished figure, and not the rest after it'); }
});

test('what it rests on is the figure with its seam in the gray of a finished cross-cap; and what is said of it', () => {
  const f = film(), row = f.row, rest = f.tidy();
  row[0].scene.finish(); rest.scene.finish();
  assert.ok(most(at(row, 2, 1), Float32Array.from(rest.scene.update())) === 0, 'the motion ends on the very picture it rests on');
  const lines = rest.scene.lines();
  assert.ok(lines.length === 2 && lines.every((l) => l.width === 2.6 && Math.abs(l.alpha - 0.45) < 1e-9 && l.color.every((x, i) => Math.abs(x - THEME.soft[i]) < 1e-9)));
  assert.equal(rest.scene.markers().length, 0);
  { const end = row[2].scene.lines(); assert.ok(end.length === 2 && Math.abs(end[0].alpha - 0.45) < 1e-9 && end[0].width === 2.6, 'and the motion\'s last frame has those lines already'); }
  assert.deepEqual(rest.frame, { center: [0, 0, 0], radius: ROUND });
  const z = patchFor('x').zips.get('x');
  assert.match(sayZip(z, true, 'fold'), /^First the patch is rounded into a bowl.*crosswise, each point to the opposite one.*a crosscap\.$/);
  assert.match(sayZip(z, true), /^First the patch is blown up into a ball with a hole.*crosswise, each point to the opposite one: the rim closes twice round an oval.*a crosscap\.$/, 'the zipper\'s own motion begins with a ball, and closes the rim as this one does');
  assert.equal(sayZip(patchFor('3x').zips.get('P'), true, 'fold'), sayZip(patchFor('3x').zips.get('P'), true), 'and so does every other kind of zip');
});

test('where the sheet passes through itself the film carries the red line: from the fold\'s last third through the draw, paling as the seam settles', () => {
  // His note of Mon 14 Dec 2026, 10:14: "mark it with a red line so I can see a red line indicating where the
  // self-intersection is happening." Unfold draws it on this sheet (unfold-cross.js); the film is that motion.
  const row = film().row, scene = row[0].scene, S = stagingOf();
  scene.finish();
  const red = (k, u) => { at(row, k, u); return scene.lines().filter((l) => l.cross); };
  const len = (p) => { let L = 0; for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return L; };
  for (const u of [0, 0.5, 1]) assert.equal(red(0, u).length, 0, `none at ${u} of the first leg: a disc that rounds crosses nothing`);
  for (const u of [0, 0.3, 0.6, 0.66]) assert.equal(red(1, u).length, 0, `none at ${u} of the fold: the rim has not yet met itself`);
  let last = 0;
  for (const u of [0.72, 0.8, 0.9, 1]) {
    const r = red(1, u);
    assert.equal(r.length, 1, `one line at ${u} of the fold`);
    const l = r[0];
    assert.ok(l.color === PAGE_MIRROR && l.width === CROSS_LINE.width && l.xray === CROSS_LINE.xray && l.alpha === 1 && !l.dashed, 'red and plain, as Unfold draws it');
    // (the crossing lies in the sheet's plane of symmetry: the fold's y = 0, which stands across the stage)
    let off = 0;
    for (let i = 0; i < l.points.length; i += 3) off = Math.max(off, Math.abs(dot([l.points[i] - S.ball.c[0], l.points[i + 1] - S.ball.c[1], l.points[i + 2] - S.ball.c[2]], S.ay)));
    // (its end at the pinch point is the noisiest point of it: up to 0.025 of the ball aside, half a facet)
    assert.ok(off < 0.03 * S.ball.R, `it lies where the two halves of the rim pass through each other (${(off / S.ball.R).toFixed(4)} of the ball off the plane of symmetry)`);
    assert.ok(len(l.points) > last, `and it grows as the rim closes (${len(l.points).toFixed(3)} at ${u})`);
    last = len(l.points);
  }
  assert.ok(last > 0.5 * S.ball.R, `at the fold's end it reaches across the oval (${(last / S.ball.R).toFixed(3)} of the ball)`);
  const d0 = red(2, 0);
  assert.ok(d0.length === 1 && d0[0].alpha === 1 && Math.abs(len(d0[0].points) - last) < 1e-6, 'the draw begins on the fold\'s last line');
  const d6 = red(2, 0.6), d8 = red(2, 0.8);
  assert.ok(d6.length === 1 && d6[0].alpha === 1, 'the line goes with the sheet as it is drawn onto the figure');
  assert.ok(d8.length === 1 && d8[0].alpha > 0 && d8[0].alpha < 0.5, `and pales as the seam settles (${d8.length ? d8[0].alpha.toFixed(3) : 'none'} at 0.8)`);
  assert.equal(red(2, 1).length, 0, 'on the last frame there is none: the sheets only touch there, along the seam the view draws gray');
  at(row, 1, 0.9);
  const a = scene.lines().filter((l) => l.cross), b = scene.lines().filter((l) => l.cross);
  assert.ok(a.length === 1 && a[0].points === b[0].points, 'one moment is looked through once, however often it is drawn');
});
