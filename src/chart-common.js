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

export const ZOOM_MIN = 0.35;
export const ZOOM_MAX = 8.0;
export const clampZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) : 1);

/** How far the picture's farthest corner is from the middle of what is drawn in it, CSS px. */
export const farCorner = (G) => Math.hypot(Math.max(G.cx, G.W - G.cx), Math.max(G.cy, G.H - G.cy));

/** Whether the point (x, y) lies inside the polygon `poly`, a list of points. */
export function insidePoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}
