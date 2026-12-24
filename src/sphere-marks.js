// The two tangent columns of a copy's frame, projected in the chart. Canvas y
// runs down, hence the sign on the second column as in sphere-gl's drawFaceMark.
// Never normalise the two columns independently: on the orthographic globe the
// radial direction shrinks by z, the circumferential one keeps its whole length.
import { markAngleSphere } from './sphere-chart.js';
import { marked, isRingOrder, markRadius, markLocalRadius, markShape, MARK_UNIT, MARK_FADE } from './marks.js';
import { LAMBERT_ID } from './chart-ids.js';

export const globeMarkRadius = R => markRadius(R * 0.72, MARK_UNIT);

/** How strong a mark's ink is on the sphere: stronger over a fluid. */
export const sphereMarkFade = (isFluid) => (isFluid ? 0.78 : MARK_FADE);

/** The same in a flat chart, by its local scale (markLocalRadius). */
export const chartMarkSize = (k, kRef) => markLocalRadius(k * 0.72, kRef * 0.72, MARK_UNIT);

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

export function appendSphereMark(path, n, x, y, r, axes) {
  const pts = markOutline(n);
  for (let j = 0; j < pts.length; j += 2) {
    const u = r * pts[j], v = r * pts[j + 1];
    const px = x + axes[0] * u + axes[2] * v, py = y + axes[1] * u + axes[3] * v;
    if (j) path.lineTo(px, py);
    else path.moveTo(px, py);
  }
  path.closePath();
}
/** The same mark as convex pieces, each a row of points: one, or of a ring twelve. */
export function sphereMarkPieces(n, x, y, r, axes) {
  const all = [], point = (px, py) => all.push([px, py]);
  appendSphereMark({ moveTo: point, lineTo: point, closePath() {} }, n, x, y, r, axes);
  if (!isRingOrder(n)) return [all];
  // (markShape: 24 points outside, and as many inside the other way round)
  return Array.from({ length: 12 }, (_, i) => [2 * i, (2 * i + 2) % 24].flatMap((k, j) => (j ? [all[k], all[47 - k]] : [all[47 - k], all[k]])));
}
