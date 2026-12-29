// A comma large enough for its corners to show is drawn as a curve (paint-2d.js: roundKeep, roundOutline). His note,
// Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make it smoother".
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundKeep, roundOutline, COMMA_ROUND_PX } from '../src/paint-2d.js';
import { commaPolys, kaleidoPolys } from '../src/commas.js';

const DEG = 180 / Math.PI, SIZE = 0.5;
/** An outline's points in px, for a copy `px` large at the picture's middle (the Poincare disc for the hyperbolic ones). */
function inPx(poly, hyp, px) {
  const s = (hyp ? 2 : 1) * (px / SIZE);
  return poly.map((q) => { const w = hyp ? 1 / (1 + q[2]) : 1; return [s * q[0] * w, -s * q[1] * w]; });
}
/** How much a closed line of points turns at each of them (degrees; 0 at a point given twice). */
function turns(pts) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    out.push(Math.hypot(ux, uy) < 1e-9 || Math.hypot(vx, vy) < 1e-9 ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * DEG);
  }
  return out;
}
/** The curve the page lays for those points, sampled eight times a piece; and how many pieces it has. */
function curve(pts, keep) {
  const xs = Float64Array.from(keep, (i) => pts[i][0]), ys = Float64Array.from(keep, (i) => pts[i][1]), out = [];
  let at = null, closed = 0;
  const pieces = [];
  roundOutline({
    moveTo(x, y) { at = [x, y]; out.push(at); },
    lineTo(x, y) { at = [x, y]; out.push(at); },
    quadraticCurveTo(cx, cy, x, y) {
      pieces.push([at[0], at[1], cx, cy, x, y]);
      for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * at[0] + 2 * u * t * cx + t * t * x, u * u * at[1] + 2 * u * t * cy + t * t * y]); }
      at = [x, y];
    },
    closePath() { closed++; },
  }, xs, ys, keep.length);
  assert.equal(closed, 0, 'thousands of them lie in one path, and none is closed by closePath()');
  assert.deepEqual(at, out[0], 'the curve ends where it began');
  // (that point is there twice, and so is any piece that is a point)
  return { pts: out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-9).slice(0, -1), pieces };
}
/**
 * How much the curve's direction jumps where one piece ends and the next begins (degrees). A piece that is a straight
 * line to or from its control point (the tip, given twice) has the line's direction there.
 */
function jumps(pieces) {
  const dir = (ax, ay, bx, by, cx, cy) => (Math.hypot(bx - ax, by - ay) > 1e-9 ? [bx - ax, by - ay] : [cx - ax, cy - ay]);
  return pieces.map((p, i) => {
    const q = pieces[(i + 1) % pieces.length];
    const [ux, uy] = dir(p[4], p[5], p[2], p[3], p[0], p[1]).map((v) => -v), [vx, vy] = dir(q[0], q[1], q[2], q[3], q[4], q[5]);
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * DEG;
  });
}
/** How far a point is from a closed line of points. */
function farFrom(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}
const OUTLINES = [
  ...[[1, 'H'], [2, 'E'], [2, 'H'], [3, 'E'], [4, 'H'], [6, 'E'], [7, 'H'], [12, 'H'], [20, 'H']].map(([p, kind]) => ({ name: `a comma of ${p} (${kind})`, poly: commaPolys(p, SIZE, kind)[0], hyp: kind === 'H' })),
  ...[2, 3, 6, Infinity].map((p) => ({ name: `a corner's comma of ${p}`, poly: kaleidoPolys(p, SIZE)[0], hyp: true })),
];

test('with straight sides a comma shows the corners of its head; as a curve it has one corner, its tip', () => {
  for (const { name, poly, hyp } of OUTLINES) {
    const px = 120, raw = inPx(poly, hyp, px), keep = roundKeep(poly, hyp);
    // straight sides: the round of the head has 9 smooth turns of about 18 degrees, and the tip one more
    const rawTurns = turns(raw), head = rawTurns.filter((t) => t >= 14 && t < 90).length, tips = rawTurns.filter((t) => t === 0).length;
    assert.ok(head >= 4, `${name}: ${head} corners of the head with straight sides`);
    assert.equal(tips, 2, `${name}: its tip is one point given twice`);
    // the curve: no corner anywhere but one
    const c = curve(raw, keep), j = jumps(c.pieces), corners = j.filter((t) => t > 1e-6);
    assert.equal(corners.length, 1, `${name}: the curve's direction jumps at ${corners.length} places`);
    assert.ok(corners[0] > 120, `${name}: the tip turns ${corners[0].toFixed(0)} degrees`);
    // (and no piece is itself a hairpin: sampled eight times a piece, it turns under 30 degrees from one sample to the next)
    const cT = turns(c.pts), sharp = cT.filter((t) => t > 60), most = Math.max(...cT.filter((t) => t <= 60));
    assert.equal(sharp.length, 1, `${name}: ${sharp.length} sharp bends among the curve's samples`);
    assert.ok(most < 30, `${name}: elsewhere the samples turn ${most.toFixed(1)} degrees at most`);
  }
});

test('the curve is the same comma: nowhere 3 px from its outline at 120 px, and no more pieces than the outline had sides', () => {
  for (const { name, poly, hyp } of OUTLINES) {
    const px = 120, raw = inPx(poly, hyp, px), keep = roundKeep(poly, hyp), c = curve(raw, keep);
    let off = 0, miss = 0;
    for (const p of c.pts) off = Math.max(off, farFrom(p, raw));
    for (const p of raw) miss = Math.max(miss, farFrom(p, c.pts));
    assert.ok(off < 0.025 * px, `${name}: the curve is ${off.toFixed(2)} px from the outline`);
    assert.ok(miss < 0.025 * px, `${name}: a point of the outline is ${miss.toFixed(2)} px from the curve`);
    assert.equal(c.pieces.length, keep.length, `${name}: one piece a point kept`);
    assert.ok(keep.length <= poly.length && keep.length >= 8, `${name}: ${keep.length} of ${poly.length} points lead the curve`);
    assert.ok([...keep].every((k, i) => k >= 0 && k < poly.length && (i === 0 || k > keep[i - 1])), `${name}: the points kept are in order`);
    assert.equal(roundKeep(poly, hyp), keep, `${name}: worked out once for an outline`);
  }
  // (the two long sides give up every second point or more: a comma of a cone point of order 2 or 3 is some 25 curves
  // where it is 44 lines. Since Fri 11 Dec 2026 the outline begins at the back of the head and is a ladder, its
  // point k across the comma from its point n - 1 - k: motifs.js, buildCommaPoly.)
  assert.equal(roundKeep(commaPolys(2, SIZE, 'E')[1], false).length, 24);
  assert.equal(roundKeep(commaPolys(3, SIZE, 'H')[2], true).length, 26);
  for (const poly of [commaPolys(2, SIZE, 'E')[1], commaPolys(3, SIZE, 'H')[2]]) assert.ok(poly.length === 44 && poly.half === 22, 'the outline says it is a ladder');
});

test('below the size at which a copy is drawn as a curve its straight sides are too short to show a corner', () => {
  assert.ok(COMMA_ROUND_PX <= 4.0, `COMMA_ROUND_PX (${COMMA_ROUND_PX}) rounds mid-scale commas (e.g. of at 4..15 px)`);
  for (const { name, poly, hyp } of OUTLINES) {
    const raw = inPx(poly, hyp, COMMA_ROUND_PX);
    let longest = 0;
    for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; longest = Math.max(longest, Math.hypot(b[0] - a[0], b[1] - a[1])); }
    assert.ok(longest < 2.6, `${name}: its longest side is ${longest.toFixed(2)} px at ${COMMA_ROUND_PX} px`);
  }
});

test('an outline of fewer than three points is drawn as it is', () => {
  const calls = [];
  roundOutline({ moveTo: (x, y) => calls.push(['M', x, y]), lineTo: (x, y) => calls.push(['L', x, y]), quadraticCurveTo: () => calls.push(['Q']), closePath: () => calls.push(['Z']) }, [1, 5], [2, 6], 2);
  assert.deepEqual(calls, [['M', 1, 2], ['L', 5, 6], ['L', 1, 2]]);
});
