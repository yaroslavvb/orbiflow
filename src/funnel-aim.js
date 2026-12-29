// funnel-aim.js — the aim of a surface with an open funnel: a disc's and a half-plane's motion is kept along closed
// geodesics, so that going up or down never runs into an open funnel's cuff, and a hand that would leave the surface down
// a funnel goes along the cuff.

import { defaultUhpAngle, uhpBorelMotion } from './chart.js';
import { apply, rot, ORIGIN, inv, straightStep } from './hyp.js';
import { cusped, funnelled, funnelAt, closedLines, alongFunnel } from './tree.js';
import { encode, FUNNEL_DEPTH_MAX } from './model.js';
import { roomiestAngle } from './uhp-angle.js';
import { wrapTurn } from './gl-math.js';
import { liesLevel } from './chart-kinds.js';

export const AIM = { TOL: 1e-5, EVERY: 1.5, SEEK: 4, FINE: 1e-12, LOOK: 5.5, WIDE: 7, RAIL: 0.27, RAIL_IN: 0.7, NEAR: 0.25, HELD: 1e-9 };
/** Is this a surface that is aimed: hyperbolic, with an open funnel, no cusp, and more to it than a tube? */
export const isAimedModel = (model) => !!model && model.kind === 'H' && !!model.geo && !model.st.elementary && funnelled(model.st) && !cusped(model.st);
/** A point of the plane in the half-plane whose point at infinity is the disc's point straight up turned by -A (A = 0: straight up; pi: straight down): [u, v]; null at that point. */
const uvAt = (A, p) => { const c = Math.cos(A), sn = Math.sin(A), den = p[2] - (sn * p[0] + c * p[1]); return den > 1e-12 ? [(c * p[0] - sn * p[1]) / den, 1 / den] : null; };
/** The motion that keeps that point of the rim and takes a to b (points of the plane), as a step for moveStep; null if there is none. */
export const aimedStep = (a, b, A) => uhpBorelMotion(A, uvAt(A, a), uvAt(A, b));

/**
 * The end of a closed geodesic that stands nearest to straight up in the disc is the half-plane's point at infinity:
 * every way up the half-plane then runs to that geodesic. As the surface opens that end IS straight up (tree.js,
 * funnelView), and the angle is 0. null: the surface has no such line (a tube, 22f: uhp-angle.js).
 */
function turnToLine(model) {
  for (const reach of [AIM.LOOK, AIM.WIDE]) {
    const ends = [];
    for (const l of closedLines(model.geo, reach)) for (const X of [l.to, l.from]) ends.push({ l, d: wrapTurn(Math.atan2(X[1], X[0]) - Math.PI / 2) });
    ends.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
    // (an end that is straight up as the surface opens is found by the near look, or, fff, by the wide one alone)
    for (const e of ends.slice(0, 12)) if (!alongFunnel(model.geo, e.l) && (reach === AIM.WIDE || Math.abs(e.d) < AIM.TOL)) return Math.abs(e.d) < 1e-12 ? 0 : -e.d;
  }
  return null;
}

// When the centre would leave the allowed part of an open funnel, keep the
// component of the drag along its cuff. Project the proposed centre onto the
// curve at the depth limit, then use the same free or aimed motion as the hand.
export function funnelDragStep(m, step, home, angle = null) {
  if (!step || !funnelled(m.st)) return step;
  const f = funnelAt(m.geo, apply(inv(step.S), ORIGIN));
  if (!f || f.depth <= FUNNEL_DEPTH_MAX) return step;
  const c = Math.cosh(FUNNEL_DEPTH_MAX), s = Math.sinh(FUNNEL_DEPTH_MAX);
  const at = f.foot.map((x, i) => c * x - s * f.n[i]);
  return angle == null ? straightStep(home, at, ORIGIN) : aimedStep(at, ORIGIN, angle);
}

export function createFunnelAim(deps) {
  const aim = { top: false, bot: false, loose: false, travel: 0, turns: 0 };
  const uhpAngleCache = new Map();

  // (the band is upright by its own line, and the geodesic strip: band-line.js, and bandMotion in chart.js)
  const aims = (model = deps.page.view.m) => !liesLevel(deps.page.view.chartKind) && isAimedModel(model);
  /** By how much the point the chart aims at is off the disc's straight up: the half-plane's own angle; a disc's is none. */
  const aimTilt = () => (deps.page.view.chartKind === 'uhp' ? deps.page.view.uhpAngle : 0);

  /** By how much are the nearest ends of closed geodesics off straight up and off straight down (in the half-plane: off its point at infinity, and off the point under the middle)? Infinity where there is none. */
  function aimOffs(wide = false) {
    const out = { top: Infinity, bot: Infinity };
    const m = deps.page.view.m;
    if (!aims(m)) return out;
    const up = Math.PI / 2 - aimTilt();
    for (const l of closedLines(m.geo, wide ? AIM.WIDE : AIM.LOOK)) for (const X of [l.to, l.from]) {
      const a = Math.atan2(X[1], X[0]), dT = wrapTurn(a - up), dB = wrapTurn(a - up - Math.PI);
      if (Math.abs(dT) < Math.abs(out.top)) out.top = dT;
      if (Math.abs(dB) < Math.abs(out.bot)) out.bot = dB;
    }
    return out;
  }

  /**
   * The same, looked for near, and wider where an end that is wanted is not found near: three funnels and nothing else,
   * fff, have their shortest closed geodesic that is no cuff 5.6 long, and the near look lists none of it; and a line
   * is listed from farther to the side by the wide look. (The near look costs 0.03 to 0.2 ms, the wide one 0.1 to 0.5.)
   */
  function aimLook(wantTop = true, wantBot = true) {
    const off = aimOffs();
    if ((wantTop && !(Math.abs(off.top) < AIM.TOL)) || (wantBot && !(Math.abs(off.bot) < AIM.TOL))) {
      const far = aimOffs(true);
      if (Math.abs(far.top) < Math.abs(off.top)) off.top = far.top;
      if (Math.abs(far.bot) < Math.abs(off.bot)) off.bot = far.bot;
    }
    return off;
  }

  /**
   * Look where the ends stand. One within AIM.TOL of straight up, or of straight down: the picture is moved back onto
   * it, and is aimed there. None: the picture is still aimed there only if it was and the surface has not changed
   * under it since (aim.loose): the line is then too far to the side to be seen.
   * anew: the picture has just been put where it stands.
   */
  function aimNow(anew = false) {
    aim.travel = 0;
    if (!aims()) { aim.top = aim.bot = aim.loose = false; return false; }
    const sure = !aim.loose, A = aimTilt();
    // (anew: the picture has been put somewhere, by Centre or by another chart: both ends are looked for, wide if need be.
    // As the picture goes: the ends it is aimed at)
    let off = aimLook(anew || !sure || aim.top, anew || !sure || aim.bot);
    const onT = Math.abs(off.top) < AIM.TOL;
    // (the end at the top: a turn about the middle. The end at the bottom, with the top held: a slide across, about the
    // top; alone: a turn)
    if (onT && Math.abs(off.top) > AIM.FINE) { aim.turns++; deps.moveStep({ S: rot(-off.top) }, 0, true, true); off = { top: 0, bot: off.bot - off.top }; }
    const onB = Math.abs(off.bot) < AIM.TOL;
    if (onB && Math.abs(off.bot) > AIM.FINE) {
      aim.turns++;
      if (onT) { const step = uhpBorelMotion(A, [Math.tan(off.bot / 2), 1], [0, 1]); if (step) deps.moveStep({ S: step.S }, 0, true, true); }
      else deps.moveStep({ S: rot(-off.bot) }, 0, true, true);
    }
    aim.top = onT || (aim.top && sure);
    aim.bot = onB || (aim.bot && sure);
    aim.loose = false;
    return aim.top || aim.bot;
  }

  /** A step S has been made: is each end the picture is aimed at where it was? (moveStep) */
  function aimKept(S) {
    const up = Math.PI / 2 - aimTilt(), c = Math.cos(up), sn = Math.sin(up);
    const held = (sg) => { const q = apply(S, [sg * c, sg * sn, 1]); return q[0] * sg * c + q[1] * sg * sn > 0 && Math.abs(q[0] * sn - q[1] * c) < AIM.HELD * Math.abs(q[2]); };
    if (aim.top && !held(1)) aim.top = false;
    if (aim.bot && !held(-1)) aim.bot = false;
  }

  /**
   * How is a disc to move now: about which point of the rim, as the angle for aimedStep (0: the top, pi: the bottom),
   * or null: by its own rule. eyeUp: the picture is being pulled down, the eye goes up.
   */
  function aimedDisc(eyeUp) {
    if (deps.page.view.chartKind === 'uhp' || !aims()) return null;
    if (aim.loose) aimNow();
    if (aim.top && aim.bot) return eyeUp ? 0 : Math.PI;
    return aim.top ? 0 : aim.bot ? Math.PI : null;
  }

  /**
   * The rail in a disc: how far along the line does this step go, if it is to go along the line (from, to: points of the
   * disc; a, b: the same on the plane)? null: it is no step for the rail (the picture is not aimed both ways, or the
   * step sets out far from the line, or leans).
   */
  function railAlong(from, to, a, b) {
    if (!aim.top || !aim.bot) return null;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (!(Math.abs(dy) > 0) || Math.abs(from[0]) > AIM.NEAR || Math.abs(dx) > AIM.RAIL * Math.abs(dy)) return null;
    const za = uvAt(0, a), zb = uvAt(0, b);
    if (!za || !zb) return null;
    const t = Math.log(Math.hypot(zb[0], zb[1]) / Math.hypot(za[0], za[1]));
    return Number.isFinite(t) ? t : null;
  }

  /** The rail in the half-plane: where the step from `from` is to end, if it is to go along the line (points of the half-plane, the middle at [0, 1]); `to` itself where it is no step for the rail. */
  function railUhp(from, to) {
    if (!aims()) return to;
    if (aim.loose) aimNow();
    if (!aim.top || !aim.bot || !(from[1] > 0) || !(to[1] > 0)) return to;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (!(Math.abs(dy) > 0) || dx === 0 || Math.abs(from[0]) > AIM.NEAR * from[1] || Math.abs(dx) > (dy > 0 ? AIM.RAIL_IN : AIM.RAIL) * Math.abs(dy)) return to;
    return [(from[0] * to[1]) / from[1], to[1]];
  }

  /**
   * Orientation of the upper half-plane chart for a hyperbolic surface: cusped surfaces keep their canonical cusp at
   * infinity (defaultUhpAngle), while funnelled surfaces without cusps (such as `of`, `22f`, `ff`) align vertical scroll
   * along a closed geodesic's ideal endpoint so scrolling up and down travels deep into the surface instead of hitting
   * an open funnel cuff after a few hundred pixels.
   */
  function uhpAngleFor(model, kind = deps.page.view.chartKind) {
    if (!model || model.kind !== 'H' || liesLevel(kind)) return 0;
    const base = defaultUhpAngle(model);
    if (kind !== 'uhp' || !model.geo || cusped(model.st) || !funnelled(model.st)) return base;
    const toLine = aims(model) ? turnToLine(model) : null;
    if (toLine !== null) return toLine;
    const key = encode(model);
    if (uhpAngleCache.has(key)) return uhpAngleCache.get(key);
    const A = roomiestAngle(model, base, deps.weaveOpts);
    if (uhpAngleCache.size >= 64) uhpAngleCache.clear();
    uhpAngleCache.set(key, A);
    return A;
  }

  return {
    aim,
    aims,
    aimTilt,
    aimLook,
    aimNow,
    aimKept,
    aimedDisc,
    railAlong,
    railUhp,
    uhpAngleFor,
  };
}
