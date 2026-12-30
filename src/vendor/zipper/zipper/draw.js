// draw.js — the edges round a rim: coloured arcs with arrowheads, placed by FRACTIONS of a turn so that they can
// slide smoothly round a rim whose mesh has only n samples.
//
// A ring is a function sample -> vertex index of the scene (n samples, closed). A fraction f (in turns, any real)
// names the point f * n samples along it, between two samples if need be.

import { mod, sub, scale, norm, dot, len } from '../geo/vec.js';
import { ringCentre, arrowHead } from '../geo/scene.js';
import { LINE_W } from '../geo/features.js';

/** How wide the line of the pair is that is zipped next. */
export const BOLD_W = LINE_W + 2.2;

export function fracPoint(scene, ring, n, f) {
  const x = mod(f, 1) * n, j = Math.floor(x), w = x - j;
  const a = scene.point(ring(j % n));
  if (w < 1e-6) return a;
  const b = scene.point(ring((j + 1) % n));
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
}

/** The polyline along the ring from fraction f0 to f1 (f1 > f0, less than a turn apart... a full turn is fine). */
export function arcPoints(scene, ring, n, f0, f1) {
  const pts = [...fracPoint(scene, ring, n, f0)];
  const j0 = Math.floor(f0 * n + 1e-9) + 1, j1 = Math.ceil(f1 * n - 1e-9) - 1;
  for (let j = j0; j <= j1; j++) { const p = scene.point(ring(mod(j, n))); pts.push(p[0], p[1], p[2]); }
  pts.push(...fracPoint(scene, ring, n, f1));
  return Float32Array.from(pts);
}

/**
 * An arrowhead at fraction f pointing along the ring (sense +1: toward larger fractions), whose middle is `centre`: of that size, or smaller on a small ring. Null where there is no room.
 * mean: of an edge that may turn back on itself, how much of it goes to a turn on the average. Where there is less of it the head is smaller, and where it turns there is none
 */
function arrowAt(scene, ring, n, f, sense, size, centre, mean = 0) {
  const p = fracPoint(scene, ring, n, f), a = fracPoint(scene, ring, n, f - 0.6 / n), b = fracPoint(scene, ring, n, f + 0.6 / n);
  let t = sub(b, a);
  if (len(t) < 1e-7) return null;
  if (mean) size *= Math.min(1, (len(t) * n) / (1.2 * mean)) ** 1.5;
  t = scale(norm(t), sense);
  let side = sub(p, centre);
  side = sub(side, scale(t, dot(side, t)));
  return len(side) < 1e-6 ? null : arrowHead(p, t, side, Math.min(size, 0.75 * len(side)));
}

/** `edges` evenly on the stretch f0 .. f1 of a ring; color(e): the colour of an edge. */
export const laid = (edges, f0, f1, color) => edges.map((e, k) => ({ id: e.id, s: e.s, f0: f0 + ((f1 - f0) * k) / edges.length, f1: f0 + ((f1 - f0) * (k + 1)) / edges.length, color: color(e) }));

const longOf = (p) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l; };
/**
 * Lines for a word laid round a ring. An edge's own line says whose it is (edge: its id); its arrowhead's does not.
 *   edges   [{ id, s, f0, f1, color }]: s = +1 the arrow runs toward larger fractions, -1 the other way, 0 a free edge
 *   opts    { size, hot() -> id | null, heat(), arrows(), turning }: the arrowheads' size, smaller on a short edge; the zip drawn bolder, and how
 *           much bolder (0 .. 1); how much of the arrowheads is there. turning: the ring is one that loops over itself, as a crosscap's does: the middle of an edge comes to a stop and runs the other way
 *           from then on, and its arrowhead, which would leap round, is drawn smaller and smaller until then, and grows again
 */
export function wordLines(scene, ring, n, edges, { size, hot = null, heat = null, arrows = null, turning = false }) {
  const out = [], centre = ringCentre(scene, ring, n), h = hot ? hot() : null, bold = heat ? heat() : 1, aa = arrows ? arrows() : 1;
  for (const e of edges) {
    if (!(e.f1 - e.f0 > 1e-4)) continue;
    const more = h !== null && e.id === h ? bold : 0, w = e.s ? LINE_W + (BOLD_W - LINE_W) * more : LINE_W - 0.6, points = arcPoints(scene, ring, n, e.f0, e.f1);
    out.push({ edge: e.id, points, color: e.color, width: w, alpha: 1, xray: 0.4 });
    if (e.s && aa > 0.01) {
      const long = longOf(points), ch = arrowAt(scene, ring, n, (e.f0 + e.f1) / 2, e.s, Math.min(size, 0.02 + 0.5 * long) * (1 + 0.25 * more), centre, turning ? long / (e.f1 - e.f0) : 0);
      if (ch) out.push({ points: ch, color: e.color, width: w + 0.4, alpha: aa, xray: 0.4 });
    }
  }
  return out;
}
