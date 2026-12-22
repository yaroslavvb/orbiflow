// place-target.js — where a named place of the surface (gen-names.js, namedPlaces) stands in the picture: its copy nearest
// the middle, for Reload's list to bring there (page-places.js).

import { conePoint } from './tree.js';
import { apply, footOn, horoFoot, slide, ORIGIN } from './hyp.js';

/** Of these points the one with the least far(p), the first of equals; null for none. */
const least = (pts, far) => pts.reduce((best, p) => (best === null || far(p) < far(best) ? p : best), null);
/** The copies of a cone point or of a corner in the scene of a round or a flat surface. */
const copiesOf = (sc, f) => [...(sc?.cones || []), ...(sc?.rims || [])].filter((c) => c.f === f && c.p).map((c) => c.p);

function onSphere(pt, sc) {
  const p = least(copiesOf(sc, pt.f), (q) => -q[2]);
  return p && { kind: 'S', p };
}
/** (a cut stands where its line comes nearest the middle) */
function onPlane(pt, sc) {
  const lines = pt.cut === undefined ? [] : [...(sc?.lines || []), ...(sc?.glides || [])].filter((l) => l.c === pt.cut && l.p && l.t);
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
  const isPoint = pt.kind === 'cone' || pt.kind === 'cusp' ? pt.f !== undefined : (pt.kind === 'corner' || pt.kind === 'ideal-corner') && pt.k !== undefined;
  let p = null;
  if (isPoint) {
    p = ownPlace(m, pt);
    if (!isPlace(p)) p = nearest(copiesInPlane(pt, sc));
  } else if (pt.cut !== undefined) {
    if (pt.kind === 'port') p = nearest((sc?.rows || []).filter((r) => r.c === pt.cut && (pt.s === undefined || r.s === pt.s)).map((r) => r.p));
    if (!p) p = nearest([...(sc?.lines || []), ...(sc?.funnels || []), ...(sc?.glides || [])].filter((l) => l.c === pt.cut && l.n).map((l) => footOn(ORIGIN, l.n)));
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
