// page-pick.js — what stands in the pattern under a point: the mark a tap is on, and what Play would go round there.
//
//   hitAt(p, unit)       the end that a tap at p chooses (a feature or a cut), or null; `unit`: a pixel's size there
//   playable(p, unit)    the centre of a turn, or the cusp, that Play takes up from a press at p, or null
//   placeAt(p, unit)     the named place of the surface that stands at p, as near as a press that plays has to be, or null
//   mirrorAt(p, unit)    the mirror whose line runs there, as the reflection in it, or null
//   orderAt(f)           the order of the feature numbered f, or of the corner past them; 0 where it has none

import { encode } from './model.js';
import { playableNearH, pick } from './pattern.js';
import { dist, unitPt, horoDist, ORIGIN } from './hyp.js';
import { marked } from './marks.js';
import { featuresBy, cornerNo, mirrorCorners, ringOrderOf } from './scene-by-feature.js';
import { PLAY } from './play-numbers.js';
import { mirrorUnder, placeUnder } from './place-target.js';
import { specialPointsOf } from './centre-pop.js';

export function createPagePick({ page, ask, parts, dom: { still } }) {
  const { activeSphereChart, marksOn } = ask;

  const hitAt = (p, unit) => { parts.scene.ensureScene(); const scNow = activeSphereChart(); const h = page.pane.sc ? pick(page.view.m, { ...page.pane.sc, lines: page.pane.sc.lines.filter((l) => l.mirror) }, p, Math.min(1.3, Math.max(0.42, 15 * unit)), Math.max(0.1, 7 * unit), page.view.m.kind === 'S' && scNow !== 'globe' && scNow !== 'projdisc') : null; return h && h.f !== undefined ? (h.f < page.view.feats.length ? page.view.feats[h.f].end : (page.view.feats.find((x) => x.kind === 'crown' && x.corners.includes(h.f - page.view.feats.length)) || {}).end || null) : h; };

  /** How near a mark a press has to be, in the plane's own measure. */
  const reachOf = (unit) => Math.min(PLAY.REACH_MAX, Math.max(PLAY.REACH_MIN, PLAY.REACH_PX * unit));
  /** How near a line. */
  const lineReachOf = (unit) => Math.max(0.1, 7 * unit);
  function placeAt(p, unit) {
    const m = page.view.m;
    if (!p || !m || m.kind === 'B') return null;
    const reach = reachOf(unit), line = lineReachOf(unit);
    return placeUnder(m, specialPointsOf(m), parts.scene.sceneRound(p, Math.max(reach, line)), p, reach, line);
  }
  /** (within 10 px, for mirrors stand close; and where the marks are shown, for their lines are) */
  function mirrorAt(p, unit) {
    if (!p || !marksOn()) return null;
    return mirrorUnder(page.view.m, parts.scene.sceneRound(p, 10 * unit), p, 10 * unit);
  }
  const orderAt = (f) => {
    const nF = page.view.feats.length;
    if (f < nF) { const x = page.view.feats[f]; return x ? ringOrderOf(x) : 0; }
    const q = mirrorCorners(page.view.m)[f - nF];
    return Number.isFinite(q) ? q : 0;
  };
  function playable(p, unit) {
    if (still || !p || !page.view.m || page.layout.decomposing || page.view.m.kind === 'B' || !marksOn()) return null;
    const hyp = page.view.m.kind === 'H', sph = page.view.m.kind === 'S', reach = reachOf(unit);
    let conesList = null, idealList = null;
    const sceneFresh = !page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m);
    if (hyp && !page.view.m.st.elementary && !sceneFresh) {
      const loc = playableNearH(page.view.m, p, reach);
      if (loc) {
        conesList = loc.cones;
        if (loc.corners.length) {
          const by = featuresBy(page.view.m, page.view.feats, page.view.featAt);
          conesList = loc.cones.slice();
          for (const c of loc.corners) conesList.push({ f: cornerNo(by, c.k), p: c.p, port: true, corner: true });
        }
        idealList = loc.ideal;
      }
    }
    if (!conesList) { parts.scene.ensureScene(); if (!page.pane.sc || page.pane.sc.kind === 'B') return null; conesList = page.pane.sc.cones; idealList = page.pane.sc.ideal || []; }
    let best = null;
    for (const c of conesList) {
      if (c.port && !c.corner) continue;
      const n = orderAt(c.f);
      if (!marked(n)) continue;
      if (sph && (activeSphereChart() === 'globe' || activeSphereChart() === 'projdisc') && !(c.p[2] > -0.05)) continue;
      const d = hyp ? dist(c.p, p) : sph ? Math.acos(Math.max(-1, Math.min(1, c.p[0] * p[0] + c.p[1] * p[1] + c.p[2] * p[2]))) : Math.hypot(c.p[0] - p[0], c.p[1] - p[1]);
      if (!(d < reach) || (best && d >= best.d)) continue;
      const far = hyp ? Math.sinh(dist(ORIGIN, c.p)) : sph ? 0 : Math.hypot(c.p[0], c.p[1]), total = (2 * Math.PI) / n;
      if (total * far > PLAY.SWING_MAX) continue;
      best = { d, kind: 'turn', p: hyp ? unitPt(c.p) : sph ? [c.p[0], c.p[1], c.p[2]] : [c.p[0], c.p[1]], total, swing: total * far };
    }
    if (!hyp) return best;
    const coneHold = Math.min(0.25, 0.45 * reach);
    if (best && best.d <= coneHold) return best;
    let bestRound = null;
    for (const c of idealList) {
      if (c.tip) continue;
      const d = Math.max(0, horoDist(p, c.X)), deep = horoDist(p, c.X);
      if (!(d < reach) || c.X[2] > PLAY.SWING_MAX) continue;
      if (best && !(d < best.d)) continue;
      if (bestRound && (d > bestRound.d || (d === bestRound.d && deep >= bestRound.deep))) continue;
      bestRound = { d, deep, kind: 'round', X: c.X.slice(), total: 1, swing: c.X[2] };
    }
    return bestRound || best;
  }

  return { hitAt, orderAt, playable, placeAt, mirrorAt };
}
