// fluid-substeps.js — how many steps of the fluid a frame needs for its narrowest jets, and the splats of one of them.

import { toldOf } from './fluid-domain-copies.js';

/**
 * Determine how many simulation substeps a frame needs so narrow, high-speed
 * jets (such as those of orbifold corners of order >= 7, `*248`, `*238`)
 * do not advect past their nozzle width in one velocity/pressure step and
 * oscillate into periodic ribs. Returns 1 for normal jets and strokes.
 */
export function fluidSubstepsForQueue(queue, domain, dt = 1 / 60) {
  if (!Array.isArray(queue) || queue.length === 0 || !domain || (domain.kind !== 'H' && domain.kind !== 'E')) return 1;
  const stepDt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dt) && dt > 0 ? dt : 1 / 60));
  if (stepDt <= 1 / 95) return 1;
  const defR = domain.splatRadius || 0.14;
  let maxRatio = 0;

  for (let qi = 0; qi < queue.length; qi++) {
    const pkt = queue[qi];
    if (!pkt || pkt.inkOnly || pkt.kind !== domain.kind) continue;
    const r = pkt.radius || defR;
    // Wide jets (e.g. 336, 23∞, 3333) and starter/stroke splats stay single-step;
    // only narrow high-order jets (r <= 0.015: *248, *238) need substepping.
    if (r > 0.015) continue;
    // (by the ink's width at the page's own size of nozzle: the flow is the same at any other)
    const dyeR = (pkt.dyeRadius || r) * (pkt.inkRate || 1);
    let pushMag = 0;
    if (pkt.kind === 'E') {
      if (pkt.v) pushMag = Math.hypot(pkt.v[0], pkt.v[1]);
    } else {
      const cp = pkt.copies && pkt.copies[0];
      if (cp && cp.v) pushMag = Math.hypot(cp.v[0], cp.v[1]);
    }
    if (pushMag > 1e-9 && dyeR > 1e-9) {
      const ds = Math.sqrt(2 * r * pushMag * stepDt);
      const ratio = ds / dyeR;
      if (ratio > maxRatio) maxRatio = ratio;
    }
  }
  return maxRatio > 1.05 ? 2 : 1;
}

/**
 * Build per-substep splat queue copies with velocity scaled by `velScale`.
 * Wells (`inkOnly`) and spark emission (`sparks`) are kept only on the final
 * substep (`includeOnce === true`) so ink wells and particle spawns keep their
 * once-per-frame rate.
 */
export function buildSubstepSplatQueue(queue, velScale, includeOnce = true) {
  const out = [];
  for (let qi = 0; qi < queue.length; qi++) {
    const pkt = queue[qi];
    if (!pkt) continue;
    if (pkt.inkOnly) {
      if (includeOnce) out.push(pkt);
      continue;
    }
    const copyPkt = { ...pkt };
    if (!includeOnce && copyPkt.sparks) copyPkt.sparks = 0;
    if (pkt.kind === 'E') {
      copyPkt.v = pkt.v ? [pkt.v[0] * velScale, pkt.v[1] * velScale] : [0, 0];
    } else if (Array.isArray(pkt.copies)) {
      const copies = pkt.copies;
      const scaled = new Array(copies.length);
      for (let ci = 0; ci < copies.length; ci++) {
        const cp = copies[ci];
        if (!cp) {
          scaled[ci] = cp;
          continue;
        }
        const v = cp.v ? [cp.v[0] * velScale, cp.v[1] * velScale] : [0, 0];
        if (cp.p !== undefined) {
          const v3 = cp.v && cp.v.length > 2 ? [v[0], v[1], cp.v[2] * velScale] : v;
          scaled[ci] = { p: cp.p, v: v3 };
        } else {
          scaled[ci] = toldOf(cp, { q: cp.q, v });
        }
      }
      copyPkt.copies = scaled;
      if (pkt.splats === copies) copyPkt.splats = scaled;
    }
    out.push(copyPkt);
  }
  return out;
}
