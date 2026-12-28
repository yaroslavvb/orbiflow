// Where an unfolding sheet passes through itself there is a red line. His notes of Mon 14 Dec 2026, 10:14: "When I
// have unfoldings, like the X unfolding, the place where the surface self-intersects, mark it with an X", and a moment
// later: "don't mark it with an X; mark it with a red line so I can see a red line indicating where the
// self-intersection is happening."
//
// The class is every unfolding whose sheet passes through itself, so the last test here goes through the whole
// catalogue: each such sheet has its line when it is closed, and nothing is looked for on a sheet that does not pass
// through itself. Before it: the finder on shapes whose answer is known (self-cross.js), ×'s sheet through its fold,
// its first leg (the figure's seam, then the found line, which meet), and the two folds that know their own line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelfCross, warmSelfCross } from '../src/self-cross.js';
import { crossLines, crossIsFound, SEAM_UNTIL, SEAM_GONE } from '../src/unfold-cross.js';
import { mapUnfold } from '../src/unfold.js';
import { mapLead, leadLook } from '../src/unfold-first-leg.js';
import { unfoldLines, sheetIsSolid, axisIsCrossing, PAGE_MIRROR, CROSS_LINE } from '../src/unfold-look.js';
import { projectiveSheet } from '../src/unfold-projective.js';
import { CATALOGUE, surfaceOf } from './_unfold-start-helpers.js';

const LOOK = { ink: [0.1, 0.1, 0.12], mirror: PAGE_MIRROR };
/** A flat grid of (n + 1) x (n + 1) points: at(u, v) for u, v in 0..1, its triangles' corners counted from `base`. */
function grid(n, at, base = 0) {
  const pos = [], tri = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) pos.push(...at(i / n, j / n));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = base + i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1;
    tri.push(a, b, d, a, d, c);
  }
  return { pos, tri };
}
const lengthOf = (l) => { let L = 0; for (let i = 3; i < l.length; i += 3) L += Math.hypot(l[i] - l[i - 3], l[i + 1] - l[i - 2], l[i + 2] - l[i - 1]); return L; };
const pointsOf = (l) => { const out = []; for (let i = 0; i < l.length; i += 3) out.push([l[i], l[i + 1], l[i + 2]]); return out; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function toSegment(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const u = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0;
  return dist(p, [a[0] + u * ab[0], a[1] + u * ab[1], a[2] + u * ab[2]]);
}
const toPolyline = (p, pts) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, toSegment(p, pts[i - 1], pts[i])); return d; };
const sizeOf = (scene) => 2 * scene.frame.radius;
const isRed = (l) => l.cross === true && l.color === PAGE_MIRROR && !l.dashed && l.xray === CROSS_LINE.xray;

test('two sheets that cross: one line, where they cross and as long as the crossing', () => {
  // a floor in z = 0, and a wall that leans a little and stands through it: they meet on y in -0.5..0.5 at z = 0
  const floor = grid(14, (u, v) => [2 * u - 1, 2 * v - 1.03, 0]);
  const wall = grid(11, (u, v) => [0.1 + 0.2 * (1.4 * v - 0.63), u - 0.5, 1.4 * v - 0.63], floor.pos.length / 3);
  const tri = Uint32Array.from([...floor.tri, ...wall.tri]), pos = Float64Array.from([...floor.pos, ...wall.pos]);
  const X = createSelfCross(tri), lines = X.at(pos);
  assert.equal(lines.length, 1, 'one line');
  assert.ok(Math.abs(lengthOf(lines[0]) - 1) < 1e-6, `as long as the crossing (${lengthOf(lines[0])})`);
  for (const p of pointsOf(lines[0])) assert.ok(Math.abs(p[2]) < 1e-6 && Math.abs(p[0] - 0.1) < 1e-6 && Math.abs(p[1]) < 0.5 + 1e-6, `on the crossing (${p})`);
  assert.equal(X.stats.specks, 0);
  // the same wall drawn back until it stands on the floor's far side: nothing
  for (let k = floor.pos.length; k < pos.length; k += 3) pos[k + 2] += 2;
  assert.equal(X.at(pos).length, 0);
});

test('a sheet that does not pass through itself: nothing, however it is bent or laid on itself', () => {
  // a ring (a torus as a grid that closes on itself both ways)
  const n = 40, m = 24, pos = [], tri = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const u = (2 * Math.PI * i) / n, v = (2 * Math.PI * j) / m;
    pos.push((1 + 0.4 * Math.cos(v)) * Math.cos(u), (1 + 0.4 * Math.cos(v)) * Math.sin(u), 0.4 * Math.sin(v));
    const a = i * m + j, b = i * m + ((j + 1) % m), c = ((i + 1) % n) * m + j, d = ((i + 1) % n) * m + ((j + 1) % m);
    tri.push(a, b, d, a, d, c);
  }
  const ring = createSelfCross(Uint32Array.from(tri), n * m);
  assert.deepEqual(ring.at(Float64Array.from(pos)), []);
  assert.equal(ring.stats.specks, 0);
  // two layers that lie on each other a hair apart, and a sheet folded flat onto itself along a crease
  const lower = grid(12, (u, v) => [u, v, 0]), upper = grid(9, (u, v) => [u, v, 1e-3], lower.pos.length / 3);
  assert.deepEqual(createSelfCross(Uint32Array.from([...lower.tri, ...upper.tri])).at(Float64Array.from([...lower.pos, ...upper.pos])), []);
  const folded = grid(16, (u, v) => [u < 0.5 ? u : 1 - u, v, u < 0.5 ? 0 : 2e-3 * (u - 0.5)]);
  assert.deepEqual(createSelfCross(Uint32Array.from(folded.tri)).at(Float64Array.from(folded.pos)), []);
});

test("x's sheet through its fold: nothing until the rim closes on itself, then one line where its two halves pass through each other", () => {
  // The sheet as the page draws it (48 rings of 96), and one four times as fine to read the true crossing off: where
  // each ring goes through the sheet's own mirror plane (y = 0), away from the two meridians that lie in it. It begins
  // on the back meridian, in a pinch point between the last ring that does not cross and the first that does, and
  // ends on the rim.
  const { mesh, fold } = projectiveSheet(1, 48, 96), X = createSelfCross(mesh.tri, mesh.n), pos = new Float64Array(3 * mesh.n);
  const ROWS = 192, COLS = 384, fine = projectiveSheet(1, ROWS, COLS), fpos = new Float64Array(3 * fine.mesh.n);
  const crossing = (t) => {
    fine.fold.fill(t, fpos);
    const at = (i, j) => { const v = 1 + (i - 1) * (COLS + 1) + j; return [fpos[3 * v], fpos[3 * v + 1], fpos[3 * v + 2]]; }, out = [];
    let first = 0;
    for (let i = 1; i <= ROWS; i++) for (let j = COLS / 2 + 1; j < COLS - 1; j++) {
      const p = at(i, j), q = at(i, j + 1);
      if (!(p[1] * q[1] < 0)) continue;
      if (!first) first = i;
      const u = p[1] / (p[1] - q[1]);
      out.push([p[0] + u * (q[0] - p[0]), 0, p[2] + u * (q[2] - p[2])]);
    }
    if (first > 1) out.unshift(at(first - 1, COLS));
    return out;
  };
  for (const t of [0, 0.3, 0.6, 0.68]) { fold.fill(t, pos); assert.deepEqual(X.at(pos), [], `nothing at ${t}`); assert.equal(crossing(t).length, 0, `nor on the fine sheet at ${t}`); }
  for (const t of [0.72, 0.75, 0.8, 0.85, 0.9, 0.95, 1]) {
    fold.fill(t, pos);
    const lines = X.at(pos), want = crossing(t);
    assert.equal(lines.length, 1, `one line at ${t} (${lines.length})`);
    assert.ok(want.length >= 2, `the rings cross the mirror plane at ${t}`);
    const pts = pointsOf(lines[0]), L = lengthOf(lines[0]), Lw = lengthOf(want.flat());
    // (measured Mon 14 Dec 2026, on a sheet 2.7 across whose facets are up to 0.07 across where the cap is drawn in:
    // the found line is at most 0.016 off the crossing, bowing that far out of the mirror plane at the rim's end; it
    // stops up to 0.042 short of an end, never past one; and it is 0.91 to 1.0 of the crossing's length)
    for (const p of pts) {
      assert.ok(Math.abs(p[1]) < 0.02, `in the mirror plane at ${t} (y ${p[1]})`);
      assert.ok(toPolyline(p, want) < 0.02, `on the crossing at ${t} (${toPolyline(p, want)} off)`);
    }
    for (const end of [want[0], want[want.length - 1]]) assert.ok(Math.min(...pts.map((p) => dist(p, end))) < 0.05, `it reaches the crossing's end at ${t}`);
    assert.ok(L / Lw > 0.88 && L / Lw < 1.03, `as long as the crossing at ${t} (${L} against ${Lw})`);
  }
});

test('the first leg of x, 2x and 3x: the figure\'s own seam while the sheet lies on it, then the found line, and the two meet', () => {
  for (const sig of ['x', '2x', '3x']) {
    const S = surfaceOf(sig), sc = S.S, pl = S.pl;
    assert.ok(crossIsFound(sc), `${sig}: the line is looked for on the sheet`);
    assert.equal(pl.pinch.length, 1, `${sig}: one seam on the figure`);
    const seam = pointsOf(pl.pinch[0]), ask = (w) => { mapLead(sc, pl, w); return crossLines(sc, { place: pl, lead: true, shape: leadLook(pl, w).shape, at: w - 2, k: 1, look: LOOK }); };
    // at rest: the seam, whole, in the figure's red
    for (const w of [0, 0.1, 0.22]) {
      const lines = ask(w);
      assert.equal(lines.length, 1, `${sig} at ${w}`);
      assert.equal(lines[0].points, pl.pinch[0]);
      assert.ok(isRed(lines[0]) && lines[0].alpha === undefined && lines[0].width === CROSS_LINE.width);
    }
    // the sheet's rim lies on that seam: every point of the rim that is on the cap's cleft is on the segment
    mapLead(sc, pl, 0);
    const size = sizeOf(sc);
    // the hand-over: the first found line is the seam, to well under a pixel of the picture
    let w = 0.22; while (leadLook(pl, w).shape < SEAM_UNTIL) w += 0.0005;
    const first = ask(w);
    assert.equal(first.length, 1, `${sig}: one found line as the sheet starts to move`);
    assert.notEqual(first[0].points, pl.pinch[0]);
    const pts = pointsOf(first[0].points);
    for (const p of pts) assert.ok(toSegment(p, seam[0], seam[1]) < 0.002 * size, `${sig}: the first found line lies on the seam`);
    for (const end of seam) assert.ok(Math.min(...pts.map((p) => dist(p, end))) < 0.003 * size, `${sig}: and reaches its ends`);
    assert.ok(Math.abs(lengthOf(first[0].points) / dist(seam[0], seam[1]) - 1) < 0.03, `${sig}: as long as the seam`);
    // and on: one line all the way, which grows as the cap opens into the fold's
    let before = 0;
    for (const v of [0.3, 0.45, 0.6, 0.8, 1]) {
      const lines = v < 1 ? ask(v) : (mapUnfold(sc, 1), crossLines(sc, { place: pl, at: 1, k: 1, look: LOOK }));
      assert.equal(lines.length, 1, `${sig}: one line at ${v} (${lines.length})`);
      assert.ok(isRed(lines[0]));
      const L = lengthOf(lines[0].points);
      assert.ok(L > before, `${sig}: longer at ${v}`);
      before = L;
    }
    // the same pose is looked through once
    mapUnfold(sc, 1);
    const a = crossLines(sc, { place: pl, at: 1, k: 1, look: LOOK }), asked = sc.cross.X.stats.asked, b = crossLines(sc, { place: pl, at: 1, k: 1, look: LOOK });
    assert.equal(a[0].points, b[0].points);
    assert.equal(sc.cross.X.stats.asked, asked);
    // through the fold: there while the rim is closed on itself, gone when it has opened
    mapUnfold(sc, 0.9); assert.equal(crossLines(sc, { place: pl, at: 0.9, look: LOOK }).length, 1);
    mapUnfold(sc, 0.4); assert.deepEqual(crossLines(sc, { place: pl, at: 0.4, look: LOOK }), []);
    mapUnfold(sc, 1);
  }
});

test('22x and the Klein bottle: the fold\'s own line, in red where the sheet passes through itself along it', () => {
  const own = (sc) => unfoldLines(sc, 1, LOOK).filter((l) => sc.axis.includes(l.points));
  {
    const S = surfaceOf('22x'), sc = S.S, pl = S.pl;
    assert.ok(!crossIsFound(sc) && !sheetIsSolid(sc));
    mapUnfold(sc, 1);
    assert.ok(sc.axis.length >= 1);
    for (const l of own(sc)) assert.ok(isRed(l) && l.alpha === undefined && l.width === CROSS_LINE.width, '22x closed: red, plain');
    assert.equal(own(sc).length, sc.axis.length);
    // through its first leg the line is the fold's own from the start, on the figure's seam: no second line on it
    for (const w of [0, 0.22, 0.5, 0.9]) {
      mapLead(sc, pl, w);
      assert.deepEqual(crossLines(sc, { place: pl, lead: true, shape: leadLook(pl, w).shape, at: w - 2, look: LOOK }), [], `22x at ${w}`);
      assert.ok(own(sc).length >= 1 && own(sc).every(isRed));
    }
    mapLead(sc, pl, 0);
    const seam = pointsOf(pl.pinch[0]);
    for (const p of pointsOf(sc.axis[0])) assert.ok(toSegment(p, seam[0], seam[1]) < 0.004 * sizeOf(sc), '22x: its own line starts on the figure\'s seam');
    mapUnfold(sc, 1);
    assert.equal(sc.cross, undefined, '22x: nothing is looked for on its sheet');
  }
  {
    const S = surfaceOf('xx'), sc = S.S, pl = S.pl;
    assert.ok(!crossIsFound(sc) && !sheetIsSolid(sc));
    mapUnfold(sc, 1);
    assert.equal(axisIsCrossing(sc, 1), 1);
    assert.ok(sc.axis.length >= 1 && own(sc).length === sc.axis.length && own(sc).every((l) => isRed(l) && l.alpha === undefined), 'the bottle closed: red');
    // opened, its lines are the tile's own again: ink, dashed, as they were
    mapUnfold(sc, 0.5);
    assert.equal(axisIsCrossing(sc, 0.5), 0);
    assert.ok(own(sc).length === sc.axis.length && own(sc).every((l) => l.dashed && l.color === LOOK.ink && l.alpha === undefined), 'the bottle open: ink, dashed');
    // and between the two nothing jumps: both, their shares adding up to one
    mapUnfold(sc, 0.995);
    const both = own(sc), red = both.filter(isRed), ink = both.filter((l) => l.dashed);
    assert.ok(red.length === sc.axis.length && ink.length === sc.axis.length);
    assert.ok(Math.abs(red[0].alpha + ink[0].alpha - 1) < 1e-9 && red[0].alpha > 0.2 && red[0].alpha < 0.8);
    // its first leg: the two caps' seams while the sheet lies on the ball, paling as it leaves; then the bottle's own curve
    assert.equal(pl.pinch.length, 2);
    const ask = (w) => { mapLead(sc, pl, w); return crossLines(sc, { place: pl, lead: true, shape: leadLook(pl, w).shape, at: w - 2, look: LOOK }); };
    const rest = ask(0);
    assert.ok(rest.length === 2 && rest.every((l) => isRed(l) && l.alpha === undefined) && rest[0].points === pl.pinch[0]);
    let w = 0.22; while (leadLook(pl, w).shape < SEAM_GONE / 2) w += 0.001;
    const leaving = ask(w);
    assert.ok(leaving.length === 2 && leaving[0].alpha > 0.2 && leaving[0].alpha < 0.8, `paling as the sheet leaves (${leaving[0] && leaving[0].alpha})`);
    while (leadLook(pl, w).shape < SEAM_GONE) w += 0.001;
    assert.deepEqual(ask(w + 0.01), []);
    mapLead(sc, pl, 0.999);
    assert.ok(own(sc).length === sc.axis.length && own(sc).every(isRed), 'at the end of the leg, the bottle\'s own curve in red');
    mapUnfold(sc, 1);
    assert.equal(sc.cross, undefined, 'the bottle: nothing is looked for on its sheet');
  }
});

test('the catalogue: every sheet that passes through itself has its red line when closed, and nothing is looked for on any other', () => {
  const through = [], found = [];
  for (const sig of CATALOGUE) {
    const S = surfaceOf(sig), sc = S.S;
    if (!sc) continue;
    mapUnfold(sc, 1);
    const lines = [...unfoldLines(sc, 1, LOOK), ...crossLines(sc, { place: S.pl, at: 1, look: LOOK })], red = lines.filter(isRed);
    if (sheetIsSolid(sc)) {
      assert.equal(red.length, 0, `${sig}: no red line on a sheet that does not pass through itself`);
      assert.equal(sc.cross, undefined, `${sig}: nothing looked for`);
      assert.ok(!crossIsFound(sc));
      // (nor in its first leg)
      if (S.pl) { mapLead(sc, S.pl, 0); assert.deepEqual(crossLines(sc, { place: S.pl, lead: true, shape: 0, at: -2, look: LOOK }), [], `${sig}: first leg`); mapUnfold(sc, 1); }
      continue;
    }
    through.push(sig);
    if (crossIsFound(sc)) found.push(sig);
    assert.ok(red.length >= 1, `${sig}: a red line where the closed sheet passes through itself`);
    for (const l of red) assert.ok(lengthOf(l.points) > 0.05 * sizeOf(sc), `${sig}: a line one can see (${lengthOf(l.points) / sizeOf(sc)} of the size)`);
  }
  assert.deepEqual(through, ['x', '2x', '3x', '22x', 'xx', '23x', 'xxx', '**xx'], 'the sheets that pass through themselves');
  assert.deepEqual(found, ['x', '2x', '3x'], 'the ones whose line is found on the sheet');
});

test('the warm-up sheet crosses itself along one line, the same at every call', () => {
  // (self-cross.js, warmSelfCross: what the views run before they need a line, so that the first one is not slow)
  const a = warmSelfCross(), b = warmSelfCross();
  assert.equal(a.length, 1, 'a square that waves and one standing across it: one line');
  assert.ok(lengthOf(a[0]) > 1.6, `across the whole of the square (${lengthOf(a[0]).toFixed(3)} of its side of 2)`);
  assert.ok(a[0] !== b[0] && a[0].length === b[0].length && a[0].every((x, i) => x === b[0][i]), 'and a call changes nothing for the next');
});
