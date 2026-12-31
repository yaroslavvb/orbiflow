// play-lead.js — the half-plane's Play comes upright first: the closed line is brought to run straight up through the
// middle (play.js, leadUpright), and the slide along it begins there.
//
//   applyUhpLeadToPlay(q, …)   the ride's way to such a line, where the line it was given is one
//   stepLead(q, dt)            a frame of it
//   leadInFrame(q, S)          the picture is told in another frame from now on (play-carry.js, reframe), and the way there goes on

import { isHalfPlane } from './plan-pattern.js';
import { slideTime, leadUpright, PLAY_RISE_MS, approachTime, approachFraction } from './play.js';
import { UPRIGHT } from './play-line.js';
import { ORIGIN, frameAt, inv, mul } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth } from './model.js';
import { PLAY } from './play-numbers.js';
import { expmSO21 } from './play-blend.js';
import { upOf } from './play-own-line.js';

// The last accepted step belongs to Play alone, however far a hand moved the picture
// on the same frame. Continue its instantaneous motion while choosing a new approach.
// For S = exp(A dt), (S − S⁻¹) / (2 dt) is A to second order for a short step.
export function motionNow(q) {
  if (!q.lastS || !(q.lastMs > 0)) return null;
  const Si = inv(q.lastS);
  return q.lastS.map((x, i) => (x - Si[i]) / (2 * q.lastMs));
}
export function coasting(q) {
  const A = motionNow(q);
  return A && ((t) => expmSO21(A.map(x => x * (t - slideTime(t)))));
}

/** The picture is told in another frame, S from the old one to that: so are the way to the upright line and where it ends. */
export function leadInFrame(q, S) {
  const L = q.lead;
  Object.assign(L, { by: L.by ? mul(S, L.by) : S, prev: mul(S, L.prev), F1: mul(S, L.F1) });
  q.F = mul(S, q.F);
  q.Fi = inv(q.F);
}

/**
 * Past 16 times the nearest closed line may stand some windows beside the picture's middle, and more the nearer that is seen: at 60 times the picture leapt there by 130 px a frame, at 400 by 900. From half a window on Play goes straight up from
 * where it is, along a line that does not close. (Until Sun 27 Dec 2026)
 */
const LEAD_MOST = 0.5;

export function createPlayLead({ deps, state, view, ownStep, lapFrom }) {
  function applyUhpLeadToPlay(q, lineF, len, chartKind, uhpAngle, moving = false) {
    if (state.path.dir !== null || !lineF) {
      q.coast = null;
      q.descent = false;
      q.lead = null;
      q.led = null;
      lapFrom(q);
      return;
    }
    const up = upOf(uhpAngle);
    const m = deps.page.view.m;
    let lead = isHalfPlane(chartKind) && len > 0 ? leadUpright(lineF, up) : null;
    q.coast = null;
    q.descent = false;
    if (lead && tooFarBeside(m, lead)) {
      q.F = frameAt(ORIGIN, up); q.Fi = inv(q.F);
      Object.assign(q, { len: 0, genLen: 0, lockKind: null, lead: null });
      if (moving) { q.coast = coasting(q); q.rise = 0; }
      lapFrom(q);
      lead = null;
    } else if (lead && lead.ms > 0) {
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
      const pxUhp = view.playPxPerUnit(m);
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

  function tooFarBeside(m, lead) {
    const disc = deps.getDisc(), box = disc?.deep?.() ? disc.rect() : null;
    return !!box && Math.abs(lead.h) * view.playPxPerUnit(m) > LEAD_MOST * Math.max(box.width, box.height);
  }

  function stepLead(q, dt) {
    const L = q.lead;
    L.t += dt;
    const u = Math.min(1, L.t / L.ms);
    const e = approachFraction(u);
    if (e > L.e) {
      let frame = L.frame(e);
      if (L.coast && L.t < PLAY_RISE_MS) frame = mul(L.coast(L.t), mul(L.endInv, frame));
      if (L.by) frame = mul(L.by, frame);
      if (!ownStep({ S: mul(frame, inv(L.prev)) })) {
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
