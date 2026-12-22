// draw.js — the edges round a rim: coloured arcs with arrowheads, placed by FRACTIONS of a turn so that they can
// slide smoothly round a rim whose mesh has only n samples.
//
// A ring is a function sample -> vertex index of the scene (n samples, closed). A fraction f (in turns, any real)
// names the point f * n samples along it, between two samples if need be.

import { mod, sub, scale, norm, dot, len } from '../geo/vec.js';
import { ringCentre, arrowHead } from '../geo/scene.js';
import { LINE_W } from '../geo/features.js';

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

/** An arrowhead at fraction f pointing along the ring (sense +1: toward larger fractions), whose middle is `centre`. Null where there is no room. */
function arrowAt(scene, ring, n, f, sense, size, centre) {
  const p = fracPoint(scene, ring, n, f), a = fracPoint(scene, ring, n, f - 0.6 / n), b = fracPoint(scene, ring, n, f + 0.6 / n);
  let t = sub(b, a);
  if (len(t) < 1e-7) return null;
  t = scale(norm(t), sense);
  let side = sub(p, centre);
  side = sub(side, scale(t, dot(side, t)));
  return len(side) < 1e-6 ? null : arrowHead(p, t, side, size);
}

/**
 * Lines for a word laid round a ring.
 *   edges   [{ id, s, f0, f1, color }]: s = +1 the arrow runs toward larger fractions, -1 the other way, 0 a free edge
 *   opts    { size, hot() -> id | null, arrows() }: the arrowheads' size, the zip drawn bolder, how much of the arrowheads is there
 */
export function wordLines(scene, ring, n, edges, { size, hot = null, arrows = null }) {
  const out = [], centre = ringCentre(scene, ring, n), h = hot ? hot() : null, aa = arrows ? arrows() : 1;
  for (const e of edges) {
    if (!(e.f1 - e.f0 > 1e-4)) continue;
    const isHot = h !== null && e.id === h;
    const w = e.s ? (isHot ? LINE_W + 2.2 : LINE_W) : LINE_W - 0.6;
    out.push({ points: arcPoints(scene, ring, n, e.f0, e.f1), color: e.color, width: w, alpha: 1, xray: 0.4 });
    if (e.s && aa > 0.01) {
      const span = (e.f1 - e.f0) * n;                       // in samples: a short arc gets a smaller arrowhead
      const ch = arrowAt(scene, ring, n, (e.f0 + e.f1) / 2, e.s, Math.min(size, 0.02 + 0.028 * span) * (isHot ? 1.25 : 1), centre);
      if (ch) out.push({ points: ch, color: e.color, width: w + 0.4, alpha: aa, xray: 0.4 });
    }
  }
  return out;
}
