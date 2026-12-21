// play-lead.js — the half-plane's Play comes upright first: the closed line is brought to run straight up through the
// middle (play.js, leadUpright), and the slide along it begins there.

import { isHalfPlane } from './plan-pattern.js';
import { slideTime, leadUpright, PLAY_RISE_MS, approachTime, approachFraction } from './play.js';
import { UPRIGHT } from './play-line.js';
import { inv, mul } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth } from './model.js';
import { PLAY } from './play-numbers.js';
import { expmSO21 } from './play-blend.js';

// The last accepted step belongs to Play alone, however far a hand moved the picture
// on the same frame. Continue its instantaneous motion while choosing a new approach.
// For S = exp(A dt), (S − S⁻¹) / (2 dt) is A to second order for a short step.
export function coasting(q) {
  if (!q.lastS || !(q.lastMs > 0)) return null;
  const Si = inv(q.lastS);
  const A = q.lastS.map((x, i) => (x - Si[i]) / (2 * q.lastMs));
  return (t) => expmSO21(A.map(x => x * (t - slideTime(t))));
}

export function createPlayLead({ deps, state, ownStep, lapFrom, playPxPerUnit }) {
  function applyUhpLeadToPlay(q, lineF, len, chartKind, uhpAngle, moving = false) {
    if (state.path.dir !== null || !lineF) {
      q.coast = null;
      q.descent = false;
      q.lead = null;
      q.led = null;
      lapFrom(q);
      return;
    }
    const up = [Math.sin(uhpAngle), Math.cos(uhpAngle), 0];
    const m = deps.page.view.m;
    let lead = isHalfPlane(chartKind) && len > 0 ? leadUpright(lineF, up) : null;
    q.coast = null;
    q.descent = false;
    if (lead && lead.ms > 0) {
      // Plan on the same closed line at the place it will reach as the incoming motion
      // dies away. Pull the plan back by just the coast still to come at each frame.
      const coast = moving ? coasting(q) : null;
      let endInv = null;
      if (coast) {
        const end = coast(PLAY_RISE_MS);
        lead = leadUpright(mul(end, lineF), up);
        endInv = inv(end);
      }
      const F0 = coast ? mul(endInv, lead.F0) : lead.F0;
      const pxUhp = playPxPerUnit(m);
      const baseUhp = pxUhp > 0 ? PLAY.PX_PER_SEC / pxUhp : PLAY.V * PLAY.UHP;
      const ms = Math.max(PLAY_RISE_MS, approachTime(lead, q.v / baseUhp));
      q.F = F0; q.Fi = inv(F0); q.lead = { ...lead, F0, ms, prev: F0, coast, endInv, e: 0, t: 0 };
      q.rise = 0;
      q.lap = null;
    } else {
      if (lead) { q.F = lead.F1; q.Fi = inv(lead.F1); }
      if (!len && isHalfPlane(chartKind) && cusped(m.st) && cuspDepth(m) > UPRIGHT.DEEP) {
        q.descent = true;
        if (moving) { q.coast = coasting(q); q.rise = 0; }
      }
      q.lead = null;
      lapFrom(q);
    }
    q.led = lead ? { turn: lead.turn, h: lead.h, ms: q.lead?.ms || 0 } : null;
  }

  function stepLead(q, dt) {
    const L = q.lead;
    L.t += dt;
    const u = Math.min(1, L.t / L.ms);
    const e = approachFraction(u);
    if (e > L.e) {
      let frame = L.frame(e);
      if (L.coast && L.t < PLAY_RISE_MS) frame = mul(L.coast(L.t), mul(L.endInv, frame));
      const before = deps.page.view.gone;
      ownStep({ S: mul(frame, inv(L.prev)) });
      deps.resetHome();
      if (deps.page.view.gone === before) {
        q.F = L.prev;
        q.Fi = inv(q.F);
        q.lead = null;
        lapFrom(q);
        return;
      }
      L.e = e;
      L.prev = frame;
    }
    if (u >= 1) {
      q.F = L.F1;
      q.Fi = inv(L.F1);
      q.lead = null;
      lapFrom(q);
    }
  }

  return { applyUhpLeadToPlay, stepLead };
}
