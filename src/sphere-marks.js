// The two tangent columns of a copy's frame, projected in the chart. Canvas y
// runs down, hence the sign on the second column as in sphere-gl's drawFaceMark.
// Never normalise the two columns independently: on the orthographic globe the
// radial direction shrinks by z, the circumferential one keeps its whole length.
import { markAngleSphere } from './sphere-chart.js';
import { marked, isRingOrder, isPort, markRadius, markLocalRadius, markShape, markGrown, cornerRadius, MARK_UNIT } from './marks.js';
import { LAMBERT_ID } from './chart-ids.js';
import { dot3 } from './gl-math.js';

/** A mark's radius, px, on a globe of the radius R px, `most` the picture's largest mark; and the same in a flat chart, by its local scale (markLocalRadius). */
export const globeMarkRadius = (R, most) => markRadius(R * 0.72, MARK_UNIT, most);
export const chartMarkSize = (k, kRef, most) => markLocalRadius(k * 0.72, kRef * 0.72, MARK_UNIT, { most });

/** Of the way from a point of the ball to the next one its mark takes this share at most: two lenses that lie along it end to end are a third of the way apart. */
const BALL_ROOM = 0.33;
const rooms = new WeakMap();
/**
 * How large each point's mark may be on the ball for no two of them to touch, in radians, by the number of its feature: a third of the way to the nearest other marked point. The two points of order 30 of 2 2 30 have thirty lenses between them, one every six degrees,
 * and with marks of 7.5 px they would lie on one another on a phone. `list`: the scene's points, whose answer is kept.
 */
export function roomOnBall(list) {
  let room = rooms.get(list);
  if (room) return room;
  room = [];
  // (`obj`: a point of a sheet's list, which has its place on the ball by that name: sphere-draw.js, buildPeirceCache)
  const at = (c) => c.p || c.obj, all = list.filter((c) => at(c) && !isPort(c));
  for (const a of all) {
    if (room[a.f] !== undefined) continue;
    let near = -1;
    for (const b of all) { const c = dot3(at(a), at(b)); if (c < 1 - 1e-9 && c > near) near = c; }
    room[a.f] = BALL_ROOM * Math.acos(near);
  }
  for (const c of list) room[c.f] ??= Infinity;
  rooms.set(list, room);
  return room;
}

export function sphereMarkAxes(G, T, p) {
  if (T && !G?.chartId) return [T[0], -T[3], -T[1], T[4]];
  if (T && G?.chartId === LAMBERT_ID) {
    // Lambert azimuthal equal-area. Differentiate (x,y) / sqrt(2 (1 + z)),
    // in units of the chart's central scale R/2.
    const w = 2 * Math.max(1e-6, 1 + p[2]), s = 2 / Math.sqrt(w);
    return [s * (T[0] - p[0] * T[6] / w), -s * (T[3] - p[1] * T[6] / w),
      -s * (T[1] - p[0] * T[7] / w), s * (T[4] - p[1] * T[7] / w)];
  }
  // Stereographic, the projective disc and Peirce are conformal.
  return rotatedAxes(T ? markAngleSphere(G, T, p) : 0);
}

export function rotatedAxes(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c, s, -s, c];
}

// A small, convex outline in unit tangent coordinates, kept once per order.
// The lens is two quadratic arcs. At a 5px radius eight chords per arc
// put their midpoints within 0.04 CSS pixels of the curve.
const outlines = new Map();
function markOutline(n) {
  const key = marked(n) ? n : 0;
  if (!outlines.has(key)) {
    const xy = [];
    const point = (x, y) => xy.push(x, y);
    if (!key) {
      for (let i = 0; i < 24; i++) point(Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12));
    } else {
      markShape({
        moveTo: point, lineTo: point, closePath() {},
        quadraticCurveTo(cx, cy, x, y) {
          const a = xy[xy.length - 2], b = xy[xy.length - 1];
          for (let i = 1; i <= 8; i++) {
            const u = i / 8, v = 1 - u;
            point(v*v*a + 2*v*u*cx + u*u*x, v*v*b + 2*v*u*cy + u*u*y);
          }
        },
      }, key, 0, 0, 1, 0);
      if (key === 2) xy.length -= 2;
    }
    outlines.set(key, xy);
  }
  return outlines.get(key);
}

/** (`grown`: so many times longer and wider: marks.js, markGrown) */
export function appendSphereMark(path, n, x, y, r, axes, grown = null) {
  const pts = markOutline(n), ru = grown ? r * grown[0] : r, rv = grown ? r * grown[1] : r;
  for (let j = 0; j < pts.length; j += 2) {
    const u = ru * pts[j], v = rv * pts[j + 1];
    const px = x + axes[0] * u + axes[2] * v, py = y + axes[1] * u + axes[3] * v;
    if (j) path.lineTo(px, py);
    else path.moveTo(px, py);
  }
  path.closePath();
}
/** What is seen of the line round a mark (marks.js, markRim), `half` px beyond it on every side: laid before the mark (by `append`, as that is), and as the ball has it there. A ring's is a disc. */
export function appendMarkRim(path, n, x, y, r, axes, half, append = appendSphereMark) {
  if (isRingOrder(n)) append(path, 0, x, y, cornerRadius(n, r) + half, axes);
  else append(path, n, x, y, r, axes, markGrown(n, half / r));
}
const traced = new Map();
/** A mark as appendSphereMark has it, by one call: its outline, traced once at the size of one, is laid as the ball has it there. For a picture that moves: 140 marks of Lee's triangle, each with its rim, were 7,200 calls. */
export function layMark(path, n, x, y, r, axes, grown = null) {
  const key = marked(n) ? n : 0, ru = grown ? r * grown[0] : r, rv = grown ? r * grown[1] : r; let one = traced.get(key);
  if (!one) { traced.set(key, (one = new Path2D())); appendSphereMark(one, key, 0, 0, 1, [1, 0, 0, 1]); }
  path.addPath(one, { a: axes[0] * ru, b: axes[1] * ru, c: axes[2] * rv, d: axes[3] * rv, e: x, f: y });
}
/** The same mark as convex pieces, each a row of points: one, or of a ring twelve. */
export function sphereMarkPieces(n, x, y, r, axes) {
  const all = [], point = (px, py) => all.push([px, py]);
  appendSphereMark({ moveTo: point, lineTo: point, closePath() {} }, n, x, y, r, axes);
  if (!isRingOrder(n)) return [all];
  // (markShape: 24 points outside, and as many inside the other way round)
  return Array.from({ length: 12 }, (_, i) => [2 * i, (2 * i + 2) % 24].flatMap((k, j) => (j ? [all[k], all[47 - k]] : [all[47 - k], all[k]])));
}
