// place-target.js — where a named place of the surface (gen-names.js, namedPlaces) stands in the picture: its copy nearest
// the middle, for Reload's list to bring there (page-places.js), and which place stands under a point of the picture.

import { conePoint } from './tree.js';
import { isCorner } from './model.js';
import { apply, dist, footOn, horoDist, horoFoot, mcross, mdot, reflect, slide, ORIGIN } from './hyp.js';

/** Of these points the one with the least far(p), the first of equals; null for none. */
const least = (pts, far) => pts.reduce((best, p) => (best === null || far(p) < far(best) ? p : best), null);
/** The copies of a cone point or of a corner in the scene of a round or a flat surface. */
const copiesOf = (sc, f) => [...(sc?.cones || []), ...(sc?.rims || [])].filter((c) => c.f === f && c.p).map((c) => c.p);

function onSphere(pt, sc) {
  const p = least(copiesOf(sc, pt.f), (q) => -q[2]);
  return p && { kind: 'S', p };
}
/** (a mirror, a crosscap or a handle stands where its line comes nearest the middle) */
function onPlane(pt, sc) {
  const lines = pt.line === undefined ? [] : [...(sc?.lines || []), ...(sc?.glides || [])].filter((l) => l.c === pt.line && l.p && l.t);
  const feet = lines.map(({ p, t }) => { const s = -(p[0] * t[0] + p[1] * t[1]); return [p[0] + s * t[0], p[1] + s * t[1], 1]; });
  const p = least([...copiesOf(sc, pt.f), ...feet], (q) => q[0] * q[0] + q[1] * q[1]);
  return p && { kind: 'E', p };
}

const isPlace = (p) => !!p && p.every(Number.isFinite);
const nearest = (pts) => least(pts.filter((p) => isPlace(p) && p[2] >= 1), (p) => p[2]);
/** Where the surface's own pieces have a cone point, a cusp or a corner; of a cusp, and of a corner at infinity, the point of its horocycle nearest the middle. */
function ownPlace(m, pt) {
  const geo = m.st.elementary ? null : m.geo, h = pt.kind === 'cone' || pt.kind === 'cusp' ? geo?.home?.[pt.f] : geo?.corner?.[pt.k];
  if (!h) return null;
  if (pt.kind === 'cone') return conePoint(geo, pt.f);
  const e = geo.hex[h.y].end[h.i];
  return pt.kind === 'cusp' || e.kind === 'cusp' ? horoFoot(ORIGIN, apply(geo.M[h.y], e.X)) : apply(geo.M[h.y], e.P);
}
/** Its copies in the scene. */
function copiesInPlane(pt, sc) {
  if (pt.kind === 'cone') return (sc?.cones || []).filter((c) => c.f === pt.f).map((c) => c.p);
  if (pt.kind === 'cusp') return (sc?.ideal || []).filter((i) => i.f === pt.f).map((i) => horoFoot(ORIGIN, i.X));
  return [
    ...(sc?.corners || []).filter((c) => c.k === pt.k && !c.ideal).map((c) => c.p),
    ...(sc?.tips || []).filter((t) => t.k === pt.k).map((t) => horoFoot(ORIGIN, t.X)),
  ];
}
function inHyperbolicPlane(m, pt, sc) {
  const isPoint = pt.kind === 'cone' || pt.kind === 'cusp' ? pt.f !== undefined : isCorner(pt) && pt.k !== undefined;
  let p = null;
  if (isPoint) {
    p = ownPlace(m, pt);
    if (!isPlace(p)) p = nearest(copiesInPlane(pt, sc));
  } else if (pt.line !== undefined) {
    if (pt.kind === 'port') p = nearest((sc?.rows || []).filter((r) => r.c === pt.line && (pt.s === undefined || r.s === pt.s)).map((r) => r.p));
    if (!p) p = nearest([...(sc?.lines || []), ...(sc?.funnels || []), ...(sc?.glides || [])].filter((l) => l.c === pt.line && l.n).map((l) => footOn(ORIGIN, l.n)));
  }
  return p && { kind: 'H', p, S: slide(p, ORIGIN) };
}

/**
 * Where is the place `pt` of the model `m`, which stands at home? sc: its scene there (page-scene.js). { kind: 'S' | 'E' |
 * 'H', p }, and on a hyperbolic surface S, the slide that brings it to the middle; null for the origin, and for a place
 * that is not in sight.
 */
export function findSpecialTarget(m, pt, sc = null) {
  if (!m || !pt || pt.kind === 'origin') return null;
  return m.kind === 'S' ? onSphere(pt, sc) : m.kind === 'E' ? onPlane(pt, sc) : m.kind === 'H' ? inHyperbolicPlane(m, pt, sc) : null;
}

// ---- and the other way about: the place under a point

/** How far the point x of the plane or the sphere is from the nearest copy of the place `pt` in the scene sc: { point } from one that is a point (or a cusp), { line } from one that is a line; Infinity where it has none there. */
function farFrom(m, pt, sc, x) {
  const far = (list, of) => (list || []).reduce((d, c) => Math.min(d, of(c)), Infinity), its = (l) => pt.line !== undefined && l.c === pt.line;
  if (m.kind === 'S') {
    const angle = (p) => Math.acos(Math.max(-1, Math.min(1, p[0] * x[0] + p[1] * x[1] + p[2] * x[2])));
    // (a mirror's circle, or a crosscap's, is known by its pole)
    return { point: far(sc.cones, (c) => (c.f === pt.f ? angle(c.p) : Infinity)), line: far(sc.rims, (r) => (r.f === pt.f && r.p ? Math.abs(Math.PI / 2 - angle(r.p)) : Infinity)) };
  }
  if (m.kind === 'E') {
    const off = (l) => Math.abs((x[0] - l.p[0]) * l.t[1] - (x[1] - l.p[1]) * l.t[0]) / (Math.hypot(l.t[0], l.t[1]) || 1);
    return { point: far(copiesOf(sc, pt.f), (p) => Math.hypot(p[0] - x[0], p[1] - x[1])), line: far([...(sc.lines || []), ...(sc.glides || [])], (l) => (its(l) && l.p && l.t ? off(l) : Infinity)) };
  }
  const inHoroball = (X) => Math.max(0, horoDist(x, X));
  const points = pt.kind === 'cone' ? far(sc.cones, (c) => (c.f === pt.f ? dist(c.p, x) : Infinity))
    : pt.kind === 'cusp' ? far(sc.ideal, (i) => (i.f === pt.f && !i.tip ? inHoroball(i.X) : Infinity))
      : Math.min(far(sc.corners, (c) => (c.k === pt.k && !c.ideal ? dist(c.p, x) : Infinity)), far(sc.tips, (t) => (t.k === pt.k ? inHoroball(t.X) : Infinity)));
  // (a funnel: anywhere in it, or that near to its waist)
  const lines = Math.min(far([...(sc.lines || []), ...(sc.glides || [])], (l) => (its(l) && l.n ? Math.abs(Math.asinh(mdot(x, l.n))) : Infinity)), far(sc.funnels, (l) => (its(l) && l.n ? Math.max(0, Math.asinh(mdot(x, l.n))) : Infinity)));
  return { point: isCorner(pt) || pt.kind === 'cone' || pt.kind === 'cusp' ? points : Infinity, line: lines };
}
/**
 * Which of the places `pts` stands under the point x of the model m's picture? sc: the scene as it stands. The nearest that is
 * a point and within `reach`; with none, the nearest that is a line and within `line`; null.
 */
export function placeUnder(m, pts, sc, x, reach, line) {
  if (!m || m.kind === 'B' || !sc || !x) return null;
  const all = pts.map((pt) => ({ pt, ...farFrom(m, pt, sc, x) }));
  const best = (kind, most) => all.reduce((b, a) => (a[kind] < most && (!b || a[kind] < b[kind]) ? a : b), null);
  return (best('point', reach) || best('line', line) || { pt: null }).pt;
}

/** Across the straight line of the plane through p, along t. */
function flipE(p, t) {
  const l = Math.hypot(t[0], t[1]) || 1, c = (t[0] * t[0] - t[1] * t[1]) / (l * l), s = (2 * t[0] * t[1]) / (l * l);
  return [c, s, p[0] - c * p[0] - s * p[1], s, -c, p[1] - s * p[0] + c * p[1], 0, 0, 1];
}
/**
 * The mirror whose line runs at the point x of the picture, within `line` of it, as the reflection across that line (a mirror
 * between two corners has no name of its own among the places; Play's list has it: play-way-matrix.js, mirrorWay). Null where none does.
 */
export function mirrorUnder(m, sc, x, line) {
  if (!m || !sc || !x) return null;
  const all = [], off = ([ax, ay], [bx, by]) => Math.abs((x[0] - ax) * by - (x[1] - ay) * bx) / (Math.hypot(bx, by) || 1);
  if (m.kind === 'H') {
    // (a stretch of a mirror lies on the mirror's whole line)
    const normals = [...(sc.lines || []).filter((l) => l.mirror && l.n).map((l) => l.n), ...(sc.segs || []).map(([a, b]) => mcross(a, b))];
    for (const n of normals) { const l = Math.sqrt(mdot(n, n)); if (l > 1e-9) all.push({ d: Math.abs(Math.asinh(mdot(x, n) / l)), R: () => reflect(n.map((v) => v / l)) }); }
  } else if (m.kind === 'E') {
    for (const { p, t } of [...(sc.lines || []).filter((l) => l.mirror && l.p && l.t), ...(sc.segs || []).map(([a, b]) => ({ p: a, t: [b[0] - a[0], b[1] - a[1]] }))]) all.push({ d: off(p, t), R: () => flipE(p, t) });
  } else if (m.kind === 'S') {
    for (const { n } of sc.mirrors || []) all.push({ d: Math.abs(Math.asin(Math.max(-1, Math.min(1, n[0] * x[0] + n[1] * x[1] + n[2] * x[2])))), R: () => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) - 2 * n[i] * n[j])) });
  }
  const best = least(all, (a) => a.d);
  return best && best.d < line ? best.R() : null;
}
