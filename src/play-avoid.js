// play-avoid.js — a hyperbolic slide that runs into a cusp: it is bent into another line before it is too deep, and where
// the page has refused its step all the same, there or at the end of a funnel, it finds a way on, or stops.
//
//   lookAhead(q, now)         before a step: how deep the line goes from here, looked at the more often the deeper it is
//   stepAround(q, now, by)    after a refused step of `by`: another way on. False where there is none

import { PLAY } from './play-numbers.js';
import { dist, ORIGIN, partStep, posOf, straightStep, unitPt } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth } from './model.js';
import { nearCusp, runsTooDeep } from './play-cusp.js';
import { inSenseOf } from './play-keep.js';
import { roundFunnel, uhpHighCuspLine } from './play-own-line.js';
import { straightRim } from './chart-kinds.js';

export function createPlayAvoid({ cusps, goLine, lineNow, ownStep, playStep, startBlend, stepBlend, lapFrom }) {
  const { pickCuspSafeLine } = cusps;

  function lookAhead(q, { m, chartKind }) {
    if (!(m.kind === 'H' && !straightRim(chartKind) && !q.blend && !q.over && q.F && cusped(m.st))) return;
    const depth = cuspDepth(m);
    if (!nearCusp(depth)) return;
    if (!(depth > PLAY.CUSP_AVOID_DEPTH) && q._probeSkip > 0) { q._probeSkip--; return; }
    if (runsTooDeep(m, q, depth)) {
      const safe = pickCuspSafeLine(m, q.F);
      if (safe) startBlend(q, safe, depth);
      else q._probeSkip = 2;
    } else {
      q._probeSkip = depth > PLAY.CUSP_AVOID_DEPTH - 0.15 ? 1 : 3;
    }
  }

  // (eight frames in a row and no more: a slide that is refused every step has nowhere to go)
  const stepAround = (q, now, by) => now.m.kind === 'H' && !!(q.F || q.horo || q.orbit) && ++q.blocked <= 8
    && (atFunnelsEnd(q, now, by) || alongSafeLine(q, now, by) || backToLine(q, by) || alongNewLine(q, now, by));

  /** At the end of a funnel half a step round it, whatever line led there: the path's own may lead deeper again, and the band's, which is level, does so both ways. (In the half-plane Play goes up, and finds a way on) */
  function atFunnelsEnd(q, { m, isUhp }, by) {
    if (isUhp || !goesAlong(q, inSenseOf(roundFunnel(m), q.F), by)) return false;
    q.blocked = 0;                                                         // (this way does not end: a run that presses on against the funnel's end may take the line away again at every frame)
    return true;
  }

  /** Half a step along a closed line that keeps clear of the cusp. */
  function alongSafeLine(q, { m, dt }, by) {
    const safe = cusped(m.st) ? pickCuspSafeLine(m, q.F) : null;
    if (!safe) return false;
    if (q.F) { if (!startBlend(q, safe, cuspDepth(m))) return false; }
    else { q.F = safe.F; q.Fi = safe.Fi; q.len = safe.len; q.lockKind = null; q.anchor = null; q.horo = false; q.orbit = false; q.legs = null; q.heads = false; q.named = undefined; }
    return q.blend ? stepBlend(q, dt, by * 0.5) : playStep(q, by * 0.5);
  }

  /** A step straight to the line, where the middle has come off it. The slide then takes its line again (play-resync.js). */
  function backToLine(q, by) {
    if (!q.F) return false;
    const on = unitPt(posOf(q.F));
    if (!(dist(ORIGIN, on) > 0.02)) return false;
    const pull = straightStep(ORIGIN, on, ORIGIN);
    if (!pull || !(pull.d > 0)) return false;
    if (!ownStep(partStep(pull, Math.min(pull.d, by)))) return false;
    q.lap = null; q.anchor = null; q.resync = true; q.why = 'blocked';
    return true;
  }

  /** Half a step along the line that the path would take from here: high in a cusp of the half-plane, the one down again. */
  const alongNewLine = (q, { m, isUhp }, by) => goesAlong(q, (isUhp && cusped(m.st) && uhpHighCuspLine(m)) || lineNow() || goLine(), by);

  function goesAlong(q, line, by) {
    if (!line || !(line.F || line.horo || line.orbit)) return false;
    q.F = line.F; q.Fi = line.Fi; q.horo = !!line.horo; q.X = line.X || null;
    q.orbit = !!line.orbit; q.p = line.p || null; q.sense = line.sense || 1;
    q.len = line.len; q.genLen = line.genLen > 0 ? line.genLen : 0; q.lockKind = line.lockKind || null; q.anchor = null; q.lap = null; q.plan = null; q.legs = null; q.heads = false; q.named = line.named;
    if (!playStep(q, by * 0.5)) return false;
    lapFrom(q);
    return true;
  }

  return { lookAhead, stepAround };
}
