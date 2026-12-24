// chart-common.js — what the charts of the three geometries have in common (chart.js, sphere-chart.js, euclid-chart.js):
// how an address or a caller names one, how far a picture is zoomed, how far its farthest corner is, and what lies inside a line drawn
// in it. Imports nothing.

/**
 * The chart an address names (`chart=`, in what follows a "?" or a "#"; its last part has the say): what `read` makes of
 * the first name it makes anything of, a name in small letters ('' where a part has none). null: of none.
 */
export function chartNamed(text, read) {
  const raw = String(text || '').trim();
  const parts = raw.includes('?') || raw.includes('#') ? raw.split(/[?#]/).slice(1) : [raw];
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i]) continue;
    let q;
    try { q = new URLSearchParams(parts[i]); } catch { continue; }
    const c = read((q.get('chart') || '').toLowerCase());
    if (c) return c;
  }
  return null;
}

/** The chart of `list` that is meant, by its number there or by its name; null for anything else. */
export function chartMeant(list, chart) {
  if (typeof chart === 'number') return list[chart] || null;
  if (typeof chart !== 'string') return null;
  const s = chart.trim().toLowerCase();
  return list.includes(s) ? s : null;
}

/** The least that a picture is magnified; and the most, where its chart says no other (chart.js, chartZoomMax; euclid-chart.js, euclidZoomEnd). */
export const ZOOM_MIN = 0.35;
export const ZOOM_MAX = 8.0;
/** A zoom as a chart takes it, 1 for what is none. How far in one may go is the page's to say (page-ask.js, patZoomMax). */
export const clampZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(ZOOM_MIN, z) : 1);

/** The last stretch before a zoom's end, half as far again, in logarithm. */
const SOFT = Math.log(1.5);
/**
 * The zoom that a hand comes to which stands at `was` and asks for `factor`. The end is soft: over the last stretch
 * the picture comes nearer more and more slowly, as a wheel under the brake, and stands at `end`. A picture that stands past
 * the end already, zoomed in about another place, is left where it is. Out of either it comes as fast as the hand goes.
 *   held   how far in this hand has had it: so far it goes back in at the hand's own pace, and fingers that tremble at the
 *          end do not wear the zoom down
 */
export function zoomToward(was, factor, end, held = was) {
  const asked = was * factor, free = Math.max(was, held, end * Math.exp(-SOFT));
  if (!(asked > free) || free >= end) return Math.min(asked, free);
  const left = Math.sqrt(Math.log(end / free)) - Math.log(asked / free) / (2 * Math.sqrt(SOFT));
  return left > 0 ? end * Math.exp(-left * left) : end;
}

/** How far the farthest corner of a picture of W by H is from the place (cx, cy) in it. */
export const cornerFrom = (cx, cy, W, H) => Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
/** How far the picture's farthest corner is from the middle of what is drawn in it, CSS px. */
export const farCorner = (G) => cornerFrom(G.cx, G.cy, G.W, G.H);

/** Whether the point (x, y) lies inside the polygon `poly`, a list of points. */
export function insidePoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}

/** The point of the unit sphere over the place (x, y) of its disc, on the side towards the eye; outside the disc, over the nearest place of its edge. */
export function onBall(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [x / r, y / r, 0];
  }
  return [x, y, Math.sqrt(1 - r2)];
}
