// place-target.js — where a named place of the surface (gen-names.js, namedPlaces) stands in the picture: its copy nearest
// the middle, for Reload's list to bring there (page-places.js).

import { conePoint } from './tree.js';
import { apply, footOn, horoFoot, slide, ORIGIN } from './hyp.js';

/**
 * Find the nearest concrete geometry target for a special point `pt` in freshly-centred model `m` (and `sc`).
 * Returns `{ kind: 'S'|'E'|'H', p }` or `null` when `pt` is `'origin'` or unavailable.
 */
export function findSpecialTarget(m, pt, sc = null) {
  if (!m || !pt || pt.kind === 'origin') return null;

  if (m.kind === 'S') {
    const cands = [];
    for (const c of sc?.cones || []) if (c.f === pt.f && c.p) cands.push(c.p);
    for (const r of sc?.rims || []) if (r.f === pt.f && r.p) cands.push(r.p);
    if (!cands.length) return null;
    let best = cands[0];
    for (const p of cands) if (p[2] > best[2]) best = p;
    return { kind: 'S', p: best };
  }

  if (m.kind === 'E') {
    const cands = [];
    for (const c of sc?.cones || []) if (c.f === pt.f && c.p) cands.push(c.p);
    for (const r of sc?.rims || []) if (r.f === pt.f && r.p) cands.push(r.p);
    if (pt.cut !== undefined) {
      for (const l of [...(sc?.lines || []), ...(sc?.glides || [])]) {
        if (l.c !== pt.cut || !l.p || !l.t) continue;
        const t = -(l.p[0] * l.t[0] + l.p[1] * l.t[1]);
        cands.push([l.p[0] + t * l.t[0], l.p[1] + t * l.t[1], 1]);
      }
    }
    if (!cands.length) return null;
    let best = cands[0], bestD = cands[0][0] ** 2 + cands[0][1] ** 2;
    for (const p of cands) {
      const d = p[0] * p[0] + p[1] * p[1];
      if (d < bestD) { best = p; bestD = d; }
    }
    return { kind: 'E', p: best };
  }

  if (m.kind === 'H') {
    const pickNear = (pts) => {
      let best = null;
      for (const p of pts) if (p && p.every(Number.isFinite) && p[2] >= 1 && (!best || p[2] < best[2])) best = p;
      return best;
    };
    const hyp = (p) => (p ? { kind: 'H', p, S: slide(p, ORIGIN) } : null);
    if (pt.kind === 'cone' && pt.f !== undefined) {
      if (!m.st.elementary && m.geo?.home?.[pt.f]) {
        const p = conePoint(m.geo, pt.f);
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      return hyp(pickNear((sc?.cones || []).filter((c) => c.f === pt.f).map((c) => c.p)));
    }
    if ((pt.kind === 'corner' || pt.kind === 'ideal-corner') && pt.k !== undefined) {
      if (!m.st.elementary && m.geo?.corner?.[pt.k]) {
        const h = m.geo.corner[pt.k], e = m.geo.hex[h.y].end[h.i];
        const raw = apply(m.geo.M[h.y], e.kind === 'cusp' ? e.X : e.P);
        const p = e.kind === 'cusp' ? horoFoot(ORIGIN, raw) : raw;
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      const cands = [
        ...(sc?.corners || []).filter((c) => c.k === pt.k && !c.ideal).map((c) => c.p),
        ...(sc?.tips || []).filter((t) => t.k === pt.k).map((t) => horoFoot(ORIGIN, t.X)),
      ];
      return hyp(pickNear(cands));
    }
    if (pt.kind === 'cusp' && pt.f !== undefined) {
      if (!m.st.elementary && m.geo?.home?.[pt.f]) {
        const h = m.geo.home[pt.f], X = apply(m.geo.M[h.y], m.geo.hex[h.y].end[h.i].X);
        const p = horoFoot(ORIGIN, X);
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      return hyp(pickNear((sc?.ideal || []).filter((i) => i.f === pt.f).map((i) => horoFoot(ORIGIN, i.X))));
    }
    if (pt.kind === 'port' && pt.cut !== undefined) {
      const rows = (sc?.rows || []).filter((r) => r.c === pt.cut && (pt.s === undefined || r.s === pt.s)).map((r) => r.p);
      const pRow = pickNear(rows);
      if (pRow) return hyp(pRow);
    }
    if (pt.cut !== undefined) {
      const cands = [];
      for (const l of [...(sc?.lines || []), ...(sc?.funnels || []), ...(sc?.glides || [])]) {
        if (l.c === pt.cut && l.n) cands.push(footOn(ORIGIN, l.n));
      }
      return hyp(pickNear(cands));
    }
  }
  return null;
}
