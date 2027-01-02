// play-resync.js — a slide that goes on takes its line again: when a hand has let go of the picture, when the path says
// another way, when the surface has other numbers, when it has come down a cusp. All but the path wait until the picture rests.
//
//   seeNumbers(q, m)    the surface's numbers are others now: its lines are other lines
//   resync(q, now)      the line, if there is one to take and the picture is at rest

import { PLAY } from './play-numbers.js';
import { findLocalPatternLine, frameOfLine } from './play-line.js';
import { cosApart, flowAt, inSenseOf, lineAt, refoot } from './play-keep.js';
import { inv } from './hyp.js';
import { cusped } from './tree.js';
import { liesLevel } from './chart-kinds.js';
import { cuspDepth, encode } from './model.js';
import { nearCusp, runsTooDeep } from './play-cusp.js';
import { computePlayDirDeg } from './play-meters.js';
import { rideLine } from './play-ride.js';
import { coastOf } from './play-onto.js';
import { between, handOn, letGoSwipe, takeActiveSwipe } from './play-swipe.js';

export function createPlayResync({ deps, state, view, weaves, cusps, meters, lineNow, lineOfPress, lapFrom, startBlend, applyUhpLeadToPlay }) {
  const { riemannViewOf, goSpeed } = view, { lineAlong } = weaves, { pickCuspSafeLine, pickDirectedLine } = cusps;
  const { watchMotion, finishMotion, recordDirFlip, swipeDirDegFor } = meters;

  function seeNumbers(q, m) {
    const at = encode(m);
    if (q.at === at) return;
    q.at = at;
    q.lap = null;
    q.resync = true;
    q.why = 'numbers';
    letGoSwipe(q);
  }

  // A short drag can finish while the old approach is still braking. Finish
  // that change of velocity before starting another from the new location.
  const atRest = (q, disc) => !(q.coast && q.why === 'hand') && !(deps.page.hand.slideUntil > performance.now()) && !handOn(disc);
  /** (Another path is taken at once, but for a dot of the dial while a hand holds the picture: from where that leaves it, it is led over to the dot's way) */
  const isTime = (q, disc) => (q.why !== 'path' ? atRest(q, disc) : !(state.isPressed && typeof state.path.dir === 'number' && handOn(disc)));

  function resync(q, now) {
    if (!q.resync || !isTime(q, now.disc)) return;
    q.resync = false;
    const { m, isUhp, uhpAngle } = now, why = q.why || 'numbers';
    const prevDirDeg = why === 'hand' ? computePlayDirDeg(q, m.kind) : null;
    if (why === 'hand' || why === 'descent') {
      finishMotion(q);
      watchMotion(q, why, isUhp ? uhpAngle : 0, q.motion.last());
    }
    q.why = null;
    q.blend = null;
    const swiped = m.kind === 'H' && !isUhp && why === 'hand' && q.steered ? q.swipeDir : null;
    if (swiped) q.handledSwipeSeq = q.swipeSeq;
    letGoSwipe(q);
    const how = swiped ? takeSwipedLine(q, m, swiped) : takeLine(q, now, why);
    if (why === 'hand') judgeTurn(q, now, prevDirDeg, how);
  }

  /** The hand gave a deliberate steering swipe (n-1214-155443): a closed line that goes that way. → 'bent' into it, or 'taken' */
  function takeSwipedLine(q, m, dir) {
    q.slipped = false;
    const picked = pickDirectedLine(m, dir);
    if (!picked || !picked.F) return 'taken';
    q.anew = (q.anew || 0) + 1;
    const turn = between(q.F ? flowAt(q.F, q.Fi || inv(q.F)) : dir, flowAt(picked.F, picked.Fi || inv(picked.F))).da;
    if ((Math.abs(turn) * 180) / Math.PI > 6) {
      // Keep hyperbolic blend travel <= ~0.18 units so parallel geodesics never diverge exponentially at x16.
      const blendDur = Math.max(45, Math.min(280, Math.round((0.18 / Math.max(0.45, q.v)) * 1000)));
      startBlend(q, picked, cuspDepth(m), blendDur);
      return 'bent';
    }
    q.F = picked.F; q.Fi = picked.Fi; q.len = picked.len; q.lockKind = null; q.lead = null;
    lapFrom(q);
    return 'taken';
  }

  /**
   * The line it was on, or one chosen anew. → 'kept', 'taken', or 'bent' into another that keeps clear of a cusp.
   *
   * His note of Mon 7 Dec 2026, 19:46: "the thing was rotating, but I just zoomed in, zoomed out, and then
   * changed directions. That was unexpected." A hand that had moved the picture made the slide choose its line
   * anew, from nothing. In the disc and in Klein's disc it now stays on the line it was on, which rode along
   * with the picture (play-carry.js, ride), unless the hand carried that line far from the middle and it slipped
   * (play-keep.js).
   */
  function takeLine(q, now, why) {
    const { m, isUhp, chartKind, uhpAngle } = now;
    const kept = m.kind === 'H' && !isUhp && why === 'hand' ? lineKept(q, m) : null;
    q.slipped = false;
    let line = kept ? null : (why === 'path' && lineOfPress()) || lineNow();
    if (why === 'path') state.isPressed = false;
    // (a line chosen anew goes the way the picture was going; one the path has just turned about goes as the
    // path says. In the half-plane the lead heads a closed line upward, and an open
    // descent must come down the cusp even if the picture had been heading up it)
    if (why !== 'path' && !isUhp && state.path.dir === null) line = inSenseOf(line, q.F);
    if (bendNearCusp(q, now, why, kept, line)) return 'bent';
    if (kept) {
      q.F = kept.F; q.Fi = kept.Fi; q.lead = null;
      countKept(q, kept);
      lapFrom(q);
      return 'kept';
    }
    if (!line) return 'taken';
    q.anew = (q.anew || 0) + 1;
    const coast = line.over && why === 'path' ? coastOf(q, m.kind) : null;
    Object.assign(q, rideLine(line), { anchor: null, plan: null });
    if (coast && q.over) q.over.coast = coast;
    if (!q.customV) q.v = goSpeed(q);
    q.dirDeg = computePlayDirDeg(q, m.kind);
    if (m.kind === 'E' || m.kind === 'S') {
      const rv = m.kind === 'E' ? riemannViewOf() : null;
      q.riemannWas = rv ? rv.slice() : null;
      q.viewWas = m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null;
    }
    if (m.kind === 'H') applyUhpLeadToPlay(q, line.F, line.len, chartKind, uhpAngle, why === 'hand' || why === 'descent');
    return 'taken';
  }

  /**
   * The line that rode along under the hand, held to the pattern's own where it lies: a line carried along a long
   * slide is known less and less well. Where the page finds no such line, the carried one is taken as it is. Null
   * where it has slipped, or was no closed line.
   */
  function lineKept(q, m) {
    const rode = !q.slipped && !q.lead && q.len > 0 ? refoot(q.F) : null;
    if (!rode) return null;
    const hit = q.lockKind ? findLocalPatternLine(m, rode.F, rode.Fi, q.lockKind, 0.02) : null;
    if (hit) return { ...inSenseOf(frameOfLine(hit.n), rode.F), off: hit.err };
    return lineAlong(rode.F, q.len) || rode;
  }

  // (off: how far the carried line was from the pattern's; -1: none was found to hold it to)
  const countKept = (q, kept) => { q.kept = (q.kept || 0) + 1; q.off = kept.off >= 0 ? kept.off : -1; };

  /**
   * Near a cusp, or far from the line it would take (the one kept, or the new one), the slide does not go over to it at
   * once: it is bent into a line that keeps clear where that one runs in too deep, and into that one itself where a hand
   * has let go and it turns away sharply. → whether it was bent
   */
  function bendNearCusp(q, { m, isUhp, chartKind }, why, kept, line) {
    const on = kept || line;
    if (!(m.kind === 'H' && !isUhp && !liesLevel(chartKind) && !q.lead && cusped(m.st) && on && on.F)) return false;
    const dNow = cuspDepth(m);
    if (!nearCusp(dNow) && !(lineAt(on.F, on.Fi || inv(on.F)).d > PLAY.CUSP_FAR_LINE)) return false;
    let to = null;
    if (runsTooDeep(m, on, dNow)) to = pickCuspSafeLine(m, q.F || on.F);
    else if (why === 'hand' && !kept && q.F && nearCusp(dNow) && cosApart(q, line) < 0.978) to = line;
    if (!to) return false;
    if (kept) countKept(q, kept); else q.anew = (q.anew || 0) + 1;
    if (why === 'hand') q.said = undefined;                                   // (the page has its address as soon as the picture rests, and the bend is not over by then: play-controller.js, stepSlide)
    startBlend(q, to, dNow);
    return true;
  }

  // Principle 10 (n-1214-155443): count post-hand heading turns and post-swipe contradictions.
  function judgeTurn(q, { m, isUhp }, prevDirDeg, how) {
    const sw = q.activeSwipe ? takeActiveSwipe(q) : null;
    if (isUhp) return;
    const nextDirDeg = computePlayDirDeg(q.blend ? { kind: 'go', F: q.blend.F1, Fi: q.blend.F1i } : q, m.kind);
    const flipped = !!sw && recordDirFlip(q, swipeDirDegFor(m, sw.dir), nextDirDeg, 'hand-swipe', { playPrevDirDeg: prevDirDeg, swipeKind: sw.kind });
    if (flipped || how === 'bent' || q.blend || q.lead) return;
    if (sw || how === 'taken') recordDirFlip(q, prevDirDeg, nextDirDeg, 'hand-resync');
  }

  return { seeNumbers, resync };
}
