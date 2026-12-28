// The flat torus o under the scissors (src/body-torus.js): open at its waist, with a bead on either rim, and a line from the one round the ring to the other while the Twist is under the hand. His note of Sun 27 Dec
// 2026, 14:58: "doing the twist on the torus. There's nothing in the actual shape in the Fenchel-Nielsen cut that shows — there's nothing moving in this cut. So maybe follow the example of the twist of O". Until then
// the donut was the one surface with a Twist whose shape showed nothing of it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { AREA } from '../src/flat.js';
import { apply } from '../src/hyp.js';
import { makeModel, setLen, setTw } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { alongWaist, isTorus, makeTorus } from '../src/body-torus.js';
import { CUFF, GAP } from '../src/body-cut.js';
import { createBodyFigure, wordOf } from '../src/body-figure.js';
import { edgesOf } from '../src/cut-band-edge.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { giveFigure, printedShape } from '../src/printed-shapes.js';
import { SHAPES, TORUS_R, TORUS_r } from '../src/surface-shapes.js';
import { MODEL_R, meshOf } from '../src/surface-mesh.js';
import { axesOf, viewOf } from '../src/turn.js';
import { HOME_EYE } from '../src/round-plate.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { torusCell } from '../src/torus-print.js';

after(tcClear);
const TAU = 2 * Math.PI, SCALE = MODEL_R / (TORUS_R + TORUS_r), wrap = (x) => x - Math.round(x), far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/** o as it stands with a Length and a Twist, turned by phi in the picture, slid, and (side −1) looked at from behind; its figure, in the repeat that it wears in this print; and how far its ends stand apart. */
function torus({ len = Math.SQRT2, tw = 0, phi = 0, side = 1, at = [0, 0] } = {}, { print = 'quotient', open = 1 } = {}) {
  const m = makeModel('o'), c = Math.cos(phi), s = Math.sin(phi);
  setLen(m, 1, len); setTw(m, 1, tw);
  m.st.view = [c, -side * s, at[0], s, side * c, at[1], 0, 0, 1];
  const f = createBodyFigure(m), show = (share = open) => { const shape = f.record(m, torusCell(m, print)); f.stand(share); return shape; };
  return { m, f, show, shape: show() };
}
const MANY = [{}, { tw: 0.37, phi: 0.72, at: [0.3, -0.2] }, { len: 3, tw: -0.49, phi: -2.2 }, { len: 0.8, tw: 0.2, phi: 3, at: [-1.1, 0.4] }, { tw: 0.2, phi: 0.3, side: -1 }];
/** How far round the tube a place at one of the rims is, in turns from its outermost line. (There the donut's own first way goes out from its middle) */
const turnOf = ([x, , z]) => Math.atan2(z, x - SCALE * TORUS_R) / TAU;

test('the figure is the page\'s donut: closed, each of its points stands on that, in its light, and wears the place of the print that is there', () => {
  assert.ok(isTorus(makeModel('o')) && !isTorus(makeModel('2222')) && !isTorus(makeModel('oo')) && !isTorus(makeModel('**')));
  const { place } = meshOf(SHAPES.torus), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(place), own = (p) => axes.map((a) => a.reduce((s, v, i) => s + v * p[i], 0) / SCALE ** 2);
  for (const how of MANY) {
    const { shape } = torus(how, { open: 0 }), { pos, norm, uv, tri } = shape.mesh.at(1), { r, u, e } = axesOf(shape.start), world = (A, i) => [0, 1, 2].map((k) => r[k] * A[3 * i] + u[k] * A[3 * i + 1] + e[k] * A[3 * i + 2]), says = JSON.stringify(how);
    assert.equal(shape.id, 'torus');
    for (let i = 0; i < uv.length / 2; i++) {
      const [x, y, z] = own(world(pos, i)), out = Math.hypot(x, y) - TORUS_R, ring = Math.atan2(y, x) / TAU, tube = Math.atan2(z, out) / TAU, n = own(world(norm, i)).map((v) => v * SCALE);
      assert.ok(Math.abs(Math.hypot(out, z) - TORUS_r) < 1e-6, `${says}: point ${i} stands ${Math.hypot(out, z)} from the middle of the tube`);
      assert.ok(far(n, [Math.cos(TAU * tube) * Math.cos(TAU * ring), Math.cos(TAU * tube) * Math.sin(TAU * ring), Math.sin(TAU * tube)]) < 1e-5, `${says}: the light of point ${i}`);
      // (gl3-model.js, emitTorus: across the picture of the repeat goes the way round the tube, and down it the way round the ring)
      const [a, b] = apply(shape.view, [uv[2 * i], uv[2 * i + 1], 1]);
      assert.ok(Math.abs(wrap(a - tube)) < 1e-5 && Math.abs(wrap(b - ring)) < 1e-5, `${says}: point ${i} is read at ${a}, ${b}, and stands at ${tube}, ${ring}`);
    }
    // (every triangle the way round that shows its outside, and none folded)
    for (let j = 0; j < tri.length; j += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [pos[3 * tri[j + k]], pos[3 * tri[j + k] + 1], pos[3 * tri[j + k] + 2]]), p = b.map((v, i) => v - a[i]), q = c.map((v, i) => v - a[i]), n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      assert.ok(n[0] * norm[3 * tri[j]] + n[1] * norm[3 * tri[j] + 1] + n[2] * norm[3 * tri[j] + 2] > 0, `triangle ${j / 3}`);
    }
  }
});

test('open, its two rims stand as far apart everywhere as a handle\'s, the cuffs are as wide on the inside of the ring as on its outside, and the ring\'s far side stands', () => {
  const { f, shape } = torus(), { cut } = f, { pos } = shape.mesh.at(1), at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], [one, two] = cut.sides;
  assert.deepEqual([one.key, two.key], ['c1-', 'c1+']);
  one.rim.forEach((i, k) => assert.ok(Math.abs(far(at(i), at(two.rim[k])) - GAP * MODEL_R) < 1e-6));
  for (const [s, lines] of edgesOf(cut).entries()) {
    assert.equal(lines.length, 1, 'the inside edge of a cuff is one line round the tube');
    for (const i of lines[0]) { const tube = TAU * cut.at[2 * i + 1], ring = Math.min(cut.at[2 * i], 1 - cut.at[2 * i]), wide = TAU * ring * SCALE * (TORUS_R + TORUS_r * Math.cos(tube)); assert.ok(Math.abs(wide / (CUFF * MODEL_R) - 1) < 1e-6, `side ${s}: ${wide / MODEL_R}`); }
  }
  // (and it moves from closed to open with the cuffs, and no point farther than half the gap)
  const closed = Float32Array.from(cut.X);
  let most = 0;
  for (let i = 0; i < cut.n; i++) { const d = far(at(i), [closed[3 * i], closed[3 * i + 1], closed[3 * i + 2]]); most = Math.max(most, d); if (Math.abs(cut.at[2 * i] - 0.5) < 1e-9) assert.ok(d < 1e-9); }
  assert.ok(Math.abs(most - (GAP * MODEL_R) / 2) < 1e-6);
  f.stand(0.5); assert.ok(Math.abs(far(at(one.rim[0]), at(two.rim[0])) - (GAP * MODEL_R) / 2) < 1e-6);
  const was = f.step; f.stand(0.5); assert.equal(f.step, was, 'nothing has moved');
  f.stand(0); assert.ok(pos.every((v, i) => v === closed[i]), 'and closed again each point is where it was');
});

test('it is cut where the ring comes nearest to the home eye, and there the gap is bare from rim to rim', () => {
  // ("I want the cut facing the camera", he said of The Twist of O, 28 Nov. Cut anywhere else round the ring, one looks through the gap into the end behind it, and sees no ground there)
  const { f, shape } = torus(), { cut } = f, { pos } = shape.mesh.at(1), { r, u, e } = axesOf(shape.start), eye = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)).e;
  const deep = (i) => [0, 1, 2].reduce((s, k) => s + eye[k] * (r[k] * pos[3 * i] + u[k] * pos[3 * i + 1] + e[k] * pos[3 * i + 2]), 0), rowOf = (i) => Math.round(1e6 * cut.at[2 * i]), rows = new Map();
  // (the tube's outermost line, on which every row has one point: how far round it is, and how near to the eye)
  for (let i = 0; i < cut.n; i++) if (cut.at[2 * i + 1] === 0) rows.set(rowOf(i), deep(i));
  const nearest = Math.max(...rows.values()), rims = [rows.get(0), rows.get(1e6)];
  for (const d of rims) assert.ok(nearest - d < 0.03 * f.size, `a rim lies ${(nearest - d) / f.size} behind the nearest place of the ring`);
  // (no part of either rim lies behind the other's end of the tube: the way from the eye to the middle of the gap meets nothing)
  const mid = [0, 1, 2].map((k) => (cut.sides[0].rim.reduce((s, i) => s + pos[3 * i + k], 0) + cut.sides[1].rim.reduce((s, i) => s + pos[3 * i + k], 0)) / (2 * cut.sides[0].rim.length)), to = [r, u, e].map((a) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  assert.equal(f.hit(mid.map((v, k) => v + 9 * to[k]), to.map((v) => -v)), null, 'the eye sees through the gap');
});

test('the beads face each other over the gap at Twist 0, and stand off by the Twist, a turn of the tube to a turn; at any Length, however the pattern lies', () => {
  for (const how of MANY) for (const tw of [0, 0.001, 0.1, 0.25, 0.5, -0.1, -0.5]) {
    const { f } = torus({ ...how, tw }), [a, b] = f.twists(null).beads, says = `${JSON.stringify(how)} at ${tw}`;
    assert.deepEqual([a.key, b.key], ['c1-', 'c1+']);
    assert.ok(Math.abs(wrap(turnOf(a.at) - turnOf(b.at) - tw)) < 1e-9, `${says}: they stand off by ${turnOf(a.at) - turnOf(b.at)} of a turn`);
    assert.ok(Math.abs(a.at[1] - (GAP * MODEL_R) / 2) < 1e-9 && Math.abs(b.at[1] + (GAP * MODEL_R) / 2) < 1e-9, `${says}: each on its own rim`);
    // (the place half way between them stays, on the very top of the tube: they go to either side of it, and neither goes under the donut)
    for (const [{ at }, s] of [[a, 1], [b, -1]]) assert.ok(Math.abs(wrap(turnOf(at) - 0.25 - (s * tw) / 2)) < 1e-6, `${says}: ${turnOf(at)}`);
  }
});

test('the line goes once round the ring from the one bead to the other, and it is the straight way across the tile, square to the waist: so it leans as the print does', () => {
  for (const how of MANY) for (const tw of [0, 0.1, 0.5, -0.3]) {
    const { m, f, shape } = torus({ ...how, tw }), { beads: [a, b], lines } = f.twists(1), says = `${JSON.stringify(how)} at ${tw}`;
    assert.equal(lines.length, 1, says);
    const { points } = lines[0], { cut } = f, { uv } = shape.mesh.at(1);
    assert.ok(far(points[0], a.at) < 1e-12 && far(points.at(-1), b.at) < 1e-12, `${says}: from bead to bead`);
    let round = 0;
    points.forEach((p, k) => {
      const [x, y, z] = p, before = points[k - 1];
      if (before) { const d = wrap((Math.atan2(y, x) - Math.atan2(before[1], before[0])) / TAU); assert.ok(d > 0 && d < 0.02, `${says}: it goes on round the ring`); round += d; assert.ok(far(p, before) < 0.1, `${says}: with no leap`); }
      // (as the ends draw apart the ring goes aside from the closed one, by a third of the gap at the most)
      assert.ok(Math.abs(Math.hypot(Math.hypot(x, y) - SCALE * TORUS_R, z) - SCALE * TORUS_r) < (GAP * MODEL_R) / 3, `${says}: on the tube`);
    });
    assert.ok(round > 0.94 && round < 1, `${says}: ${round} of the ring`);
    /** Where the place `turn` of a rim lies in the pattern. */
    const placeOn = ({ rim }, turn) => { const j = (turn - Math.floor(turn)) * rim.length, k = Math.floor(j) % rim.length, i = rim[k]; return [0, 1].map((q) => uv[2 * i + q] + (j - Math.floor(j)) * (uv[2 * (i + 1) + q] - uv[2 * i + q])); };
    const [p, q] = [placeOn(cut.sides[0], turnOf(a.at)), placeOn(cut.sides[1], turnOf(b.at))], { v1 } = modelOfEuclid(m.st), V = m.st.view, way = [V[0] * v1[0] + V[1] * v1[1], V[3] * v1[0] + V[4] * v1[1]];
    const along = ((q[0] - p[0]) * way[0] + (q[1] - p[1]) * way[1]) / m.st.len ** 2;
    assert.ok(Math.abs(wrap(along)) < 1e-4, `${says}: it comes back ${wrap(along)} of the waist beside where a line square to that does`);
  }
});

test('under a slider the line and the beads alone are laid anew, and come last in the mesh; and a Length moves the print alone, as on a handle', () => {
  const { m, f, show } = torus({ tw: 0.1 }), mesh = createFigureMesh(), th = { hi: [1, 0.8, 0.2], ink: [1, 1, 1], cut: [1, 1, 1], front: [0, 0, 0], back: [0, 0, 0] }, tubeLines = [];
  const deco = (twisting) => ({ twisting, selected: new Set(), port: () => ({ color: [0, 1, 0] }) }), printed = show();
  mesh.clear(); mesh.lay({ pieces: [{ shape: 'model', model: printed.id }], tubes: [] }, deco(null), th, { cuff: 1, coarse: false, printed, tubeLines });
  const without = mesh.pn, hull = mesh.pverts.slice(0, 12 * f.cut.n);
  assert.equal(mesh.again(deco(null), th, { printed }), null, 'nothing has changed');
  const from = mesh.again(deco(1), th, { printed });
  assert.ok(from && from.pn < without && mesh.pn > without, 'the line has come');
  const many = mesh.pn, before = mesh.pverts.slice(0, 12 * many), { body, step, pos } = printed.mesh.at(1);
  setTw(m, 1, 0.3);
  const next = show(), its = next.mesh.at(1);
  assert.ok(its.body === body && its.step === step && its.pos === pos, 'the shape stays on the card as it is');
  assert.ok(mesh.again(deco(1), th, { printed: next }) && before.some((v, i) => i >= 12 * from.pn && Math.abs(v - mesh.pverts[i]) > 1e-3), 'the slider goes on, and the line goes along');
  assert.ok(hull.every((v, i) => v === mesh.pverts[i]), 'and nothing of the shape is laid anew');
  assert.ok(many - from.pn < 1700, `a handful of points: ${many - from.pn}`);
  const stood = f.twists(null).beads.map((b) => b.at), { uv } = next.mesh.at(1), was = uv.slice();
  setLen(m, 1, 3);
  const long = show();
  f.twists(null).beads.forEach((b, k) => assert.ok(far(b.at, stood[k]) < 1e-9, 'the beads say the Twist, and not the Length'));
  assert.ok(long.mesh.at(1).uv.some((v, i) => Math.abs(v - was[i]) > 0.1), 'the print is drawn out along the waist');
  assert.ok(mesh.again(deco(null), th, { printed: long })); assert.equal(mesh.pn, without, 'and it goes when the hand is gone');
});

test('the donut that is cut wears its print with the waist round the tube, also where the copies have colours by turns; and no slider lays it another way', () => {
  // (the repeat of two colours is told by its shortest sides, and in half of its cases the waist went round the ring: the cut would have run across it, and past a Length of 1 the two changed places at a stroke)
  let turned = 0;
  for (const colours of ['c2.1.0', 'c2.0.1', 'c2.1.1', 'c3.1.2', 'c4.1.2', 'c6.2.3']) {
    const m = makeModel('o'), f = makeTorus(), steps = ([ax, ay, bx, by]) => { const { v1, v2 } = modelOfEuclid(m.st), all = v1[0] * v2[1]; return [[ax, -ay], [bx, -by]].map(([x, y]) => [(x * v2[1] - y * v2[0]) / all, y / v2[1]]); };
    tcSet({ ...tcParse(colours), sig: tcSigOf(m) });
    const plain = steps(torusCell(m, 'jets').basis);
    giveFigure(m, f);
    let first = null;
    for (const len of [0.8, 0.95, 1.05, Math.SQRT2, 2, 3.3, 5]) for (const tw of [-0.5, -0.2, 0, 0.3, 0.5]) {
      setLen(m, 1, len); setTw(m, 1, tw);
      tcSet({ ...tcParse(colours), sig: tcSigOf(m) });
      const cell = torusCell(m, 'jets'), [round, on] = steps(cell.basis), says = `${colours} at Length ${len}, Twist ${tw}: ${JSON.stringify([round, on])}`;
      if (!cell) continue;
      assert.ok(Math.abs(round[1]) < 1e-9 && round[0] > 0.5, `${says}: once round the tube is so many waists`);
      assert.ok([...round, ...on].every((v) => Math.abs(v - Math.round(v)) < 1e-6) && on[1] > 0.5, says);
      if (first === null || first.of !== colours) first = { of: colours, area: round[0] * on[1] };
      assert.ok(Math.abs(round[0] * on[1] - first.area) < 1e-6, `${says}: as many copies as before`);
      // (n waists round the tube and m of them round the ring, each with the one Twist)
      f.record(m, cell); f.stand(1);
      const [a, b] = f.twists(null).beads;
      assert.ok(Math.abs(wrap(turnOf(a.at) - turnOf(b.at) - (tw * on[1]) / round[0])) < 1e-9, `${says}: the beads`);
      f.stand(0);
    }
    if (Math.abs(plain[0][1]) > 0.5) turned++;
    // (and a slide of either slider goes on evenly: from step to step the sides go no farther than the pattern does)
    let was = null;
    for (let k = 0; k <= 60; k++) { setLen(m, 1, 0.8 + (4.2 * k) / 60); setTw(m, 1, 0.3); const { basis } = torusCell(m, 'quotient'); if (was) assert.ok(far(basis, was) < 0.35, `${colours}: a leap of ${far(basis, was)} at ${k}`); was = basis; }
  }
  assert.ok(turned >= 1, 'one of them at least lies the other way without the scissors');
  tcClear();
  const fm = { v1: [2, 0], v2: [0.4, 1] };
  assert.deepEqual(alongWaist(fm, [fm.v1, fm.v2]), [fm.v1, fm.v2], 'and where it lies so it is left as it is');
  assert.deepEqual(alongWaist(fm, [[-0.4, -1], [2, 0]]), [fm.v1, fm.v2]);
});

test('a tap means the end whose part of the ring is there, and none on the far side; its names stand clear of it; and it is known by one word, whatever its sliders say', () => {
  const { m, f } = torus(), { cut } = f, { pos } = f.record(m).mesh.at(1), at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  /** What a tap means straight above the ring, so far round it. */
  const tap = (ring) => { const a = TAU * ring, h = f.hit([SCALE * TORUS_R * Math.cos(a), SCALE * TORUS_R * Math.sin(a), 9], [0, 0, -1]); return h && (h.none ? 'none' : h.key); };
  assert.deepEqual([0.03, 0.12, 0.3, 0.5, 0.7, 0.88, 0.97].map(tap), ['c1-', 'c1-', 'none', 'none', 'none', 'c1+', 'c1+']);
  assert.equal(f.hit([0, 0, 9], [0, 0, -1]), null, 'nor in the hole');
  assert.deepEqual(f.rims().map((x) => [x.key, x.points.length]), [['c1-', 56], ['c1+', 56]]);
  const marks = f.marks([0.7, 0, 0.7]), names = marks.filter((q) => !q.number);
  assert.deepEqual(marks.map((q) => [q.key, !!q.number]), [['c1-', false], ['c1+', false], ['w1', true]]);
  for (const q of names) { const least = Math.min(...Array.from({ length: cut.n }, (_, i) => far(at(i), q.at))); assert.ok(least > 0.05 * f.size, `${q.key} stands ${least / f.size} off`); }
  assert.ok(far(names[0].at, names[1].at) > 0.2 * f.size);
  const word = wordOf(m); setTw(m, 1, 0.3); setLen(m, 1, 3); assert.equal(wordOf(m), word);
  assert.equal(printedShape(m), 'torus'); giveFigure(m, f); assert.equal(printedShape(m), 'torus');
  assert.equal(f.twists(1).lines.length + f.twists(1).beads.length, 3); f.stand(0); assert.equal(f.twists(1).lines.length + f.twists(1).beads.length, 0, 'closed there is neither');
  assert.ok(Math.abs(AREA - 2) < 1e-12);
});
