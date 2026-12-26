// disc-uhp-collar.js — the half-plane's collar radii: how far each feature's collar reaches from the copy of it the
// scene has, which pattern.js keeps with the half-plane's tiles (setUhpCollarForTiles) to tell what lies out of sight.
// These are D.draw's lines (src/disc.js, seam f of docs/reports/refactor/design/spec-painters.md: P1 step 2), moved as
// they stood but for the two hand-offs, which are now the answer: disc.js hands it to setUhpCollarForTiles; and, since
// Fri 25 Dec 2026, for how far a stone at a cusp counts. It reads what it is handed and keeps its answer in the cache it
// is handed (the disc's own, by the collar or the commas).

import { apply, mdot } from './hyp.js';

/**
 * What D.draw hands setUhpCollarForTiles for a scene of the half-plane: the radii of the collar by feature ({ maxR,
 * coneR, originR, is2D, hasWeave, complete }: kept in `uhpCollarInfoCache` by the collar, or by the commas where there
 * is no collar, and made again where it was not complete or was made for the other painter or weave); the weave's
 * alone where there is neither; null where there is nothing to hand. `usedGL`: whether a GL painter drew the frame.
 * `deep`: whether the picture had the camera of a zoom past 16 times, which has a cache of its own: no disc is laid there, and all of a stone counts.
 */
export function uhpCollarInfo(o, sc, byF, n, RIB, usedGL, uhpCollarInfoCache, deep = false) {
  if (o.collar && o.collar.byTile) return null;
  const hasWeave = !!(o.weave && o.weave.length);
  const cacheKey = (o.collar && o.collar.length ? o.collar : null) || (o.commas && o.commas.polys ? o.commas : null);
  if (cacheKey) {
    let info = uhpCollarInfoCache.get(cacheKey);
    if (!info || !info.complete || info.is2D !== !usedGL || info.hasWeave !== hasWeave) {
      const coneR = new Float64Array(n);
      const originR = new Float64Array(n);
      let maxR = 0.4;
      let complete = true;
      for (let f = 0; f < n; f++) {
        let rO = 0, rP = 0, ribF = RIB;
        const got = o.collar && o.collar[f];
        const strands = got ? (got.strands ? got : [got]) : null;
        let sample = byF[f] && byF[f].length ? byF[f][0] : null;
        if (!sample && sc.rims) {
          for (let ri = 0; ri < sc.rims.length; ri++) {
            if (sc.rims[ri] && sc.rims[ri].f === f) { sample = sc.rims[ri]; break; }
          }
        }
        if (strands && strands.length) {
          let maxZ = 1, maxChP = 1;
          for (let si = 0; si < strands.length; si++) {
            const poly = strands[si];
            if (!poly || !poly.length) continue;
            if (poly.rib > ribF) ribF = poly.rib;
            // (of a stone at a cusp the rim alone: what is past it is the disc's, which a GL painter lays wherever it shows. page-scene-reach.js, reachesOf)
            for (let pi = 0, end = usedGL && !deep && poly.cuspE > 0 ? poly.half : poly.length; pi < end; pi++) {
              const q = poly[pi];
              if (!q) continue;
              if (q[2] > maxZ) maxZ = q[2];
              if (sample && sample.T && sample.p) {
                const w = apply(sample.T, q);
                const ch = -mdot(w, sample.p);
                if (ch > maxChP) maxChP = ch;
              }
            }
          }
          rO = Math.acosh(Math.max(1, maxZ));
          if (sample && sample.T && sample.p) {
            const dP = Math.acosh(Math.max(1, maxChP));
            rP = sample.port ? Math.max(dP, rO) : dP;
          } else {
            complete = false;
            rP = rO + 1.0;
          }
        }
        if (o.commas && o.commas.size && o.commas.size[f] > 0) {
          const cs = o.commas.size[f];
          if (cs > rP) rP = cs;
          if (cs > rO) rO = cs;
        }
        coneR[f] = rP;
        originR[f] = rO;
        const rUsed = (byF[f] && byF[f].length && !byF[f][0].port) ? rP : Math.max(rP, rO);
        if (rUsed > maxR) maxR = rUsed;
      }
      info = { maxR, coneR, originR, is2D: !usedGL, hasWeave, complete };
      uhpCollarInfoCache.set(cacheKey, info);
    }
    return info;
  } else if (hasWeave) {
    return { maxR: 0.5, coneR: null, originR: null, is2D: !usedGL, hasWeave: true };
  }
  return null;
}
