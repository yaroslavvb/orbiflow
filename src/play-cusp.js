// play-cusp.js — Play near a cusp. A slide may not go deep into one: what lies ahead of it along a line is tried on the
// surface itself and taken back, and where the line runs in too deep another is chosen.
//
//   probeLineCusp(m, F)                  how deep the picture would go along the line of F, a little way ahead
//   needsCuspRedirect(probe, d, dNow)    whether that is too deep (d: how far the line is from the middle)
//   runsTooDeep(m, line, depth)          both, of a line
//   pickCuspSafeLine(m, F)               a closed line near the middle that keeps clear, as nearly along F as there is
//   pickDirectedLine(m, dir)             the same for the way a hand has swiped

import { UPRIGHT, frameOn } from './play-line.js';
import { flowAt, inSenseOf, lineAt, reversed } from './play-keep.js';
import { apply, inv, mul, tx, frameAt, ORIGIN } from './hyp.js';
import { cusped } from './tree.js';
import { refreshView, shift, settle, cuspDepth, placed, CUSP_DEPTH_MAX } from './model.js';
import { scene } from './pattern.js';
import { cuspReach, linesOf } from './weave.js';
import { PLAY } from './play-numbers.js';

export function snapGeoPose(m) {
  return {
    view: m.st.view.slice(),
    root: m.st.root,
    cam: m.geo.cam ? m.geo.cam.slice() : null,
    camPrev: m.geo.camPrev ? m.geo.camPrev.slice() : null,
    camEpoch: m.geo.camEpoch || 0,
    expV: m.geo._expectedView ? m.geo._expectedView.slice() : null,
    expR: m.geo._expectedRoot,
    hint: m.geo._originRel,
  };
}

export function restoreGeoPose(m, s) {
  m.st.view = s.view;
  m.st.root = s.root;
  refreshView(m);
  m.geo.cam = s.cam;
  m.geo.camPrev = s.camPrev;
  m.geo.camEpoch = s.camEpoch;
  m.geo._expectedView = s.expV;
  m.geo._expectedRoot = s.expR;
  m.geo._originRel = s.hint;
}

export function stepAndSettleProbe(m, S) {
  shift(m, S);
  if (!m.st.elementary) {
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) settle(m);
  }
}

export function probeLineCusp(m, F, horizon = PLAY.CUSP_LOOK_HORIZON, steps = PLAY.CUSP_LOOK_STEPS) {
  if (!m || m.kind !== 'H' || !m.geo || !F || !cusped(m.st) || !m.st.view.every(Number.isFinite)) {
    return { d0: -Infinity, maxD: -Infinity, dEnd: -Infinity, blockedAt: Infinity };
  }
  const Fi = inv(F), fl = flowAt(F, Fi), sp = Math.hypot(fl[0], fl[1]);
  const effHorizon = Math.max(0.08, Math.min(horizon, 0.75 / Math.max(1, sp)));
  const ds = effHorizon / steps, S = mul(F, mul(tx(ds), Fi));
  const snap = snapGeoPose(m);
  const d0 = cuspDepth(m);
  let maxD = d0, dEnd = d0, blockedAt = Infinity;
  try {
    for (let k = 1; k <= steps; k++) {
      stepAndSettleProbe(m, S);
      if (!m.st.view.every(Number.isFinite) || !placed(m)) { blockedAt = k * ds; maxD = Infinity; break; }
      const dk = cuspDepth(m);
      if (dk > maxD) maxD = dk;
      dEnd = dk;
      if (dk > Math.max(CUSP_DEPTH_MAX - 0.02, d0 - 1e-4)) { blockedAt = k * ds; break; }
    }
  } finally {
    restoreGeoPose(m, snap);
  }
  return { d0, maxD, dEnd, blockedAt };
}

export function needsCuspRedirect(probe, lineDist, dNow = probe.d0) {
  if (!probe || !(dNow > -Infinity)) return false;
  if (probe.blockedAt < Infinity) return true;
  if (probe.maxD >= PLAY.CUSP_HARD_LIMIT) return true;
  if (probe.maxD > PLAY.CUSP_AVOID_DEPTH && probe.dEnd >= probe.d0 - 0.025) return true;
  if (nearCusp(dNow) && lineDist > PLAY.CUSP_FAR_LINE) return true;
  return false;
}

/** Is the picture so deep in a cusp that what lies ahead of a slide is looked at? */
export const nearCusp = (depth) => depth > PLAY.CUSP_AVOID_DEPTH - 0.45;

/** Would a slide along `line` ({ F, Fi }) go too deep? depth: how deep the picture is. */
export const runsTooDeep = (m, line, depth) => needsCuspRedirect(probeLineCusp(m, line.F), lineAt(line.F, line.Fi || inv(line.F)).d, depth);

export function createPlayCusp({ weaveNow, widerWeave }) {
  function pickCuspSafeLine(m, Fcur) {
    if (!m || m.kind !== 'H') return null;
    const W0 = weaveNow(m);
    if (!W0) return null;
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const curFlow = Fcur ? flowAt(Fcur, inv(Fcur)) : null;
    const curSp = curFlow ? Math.hypot(curFlow[0], curFlow[1]) : 0;
    const curDir = curSp > 1e-9 ? [curFlow[0] / curSp, curFlow[1] / curSp] : null;
    const dNow = cuspDepth(m);

    const gather = (W, R) => {
      const list = [];
      if (!W || !W.classes || !W.classes.length) return list;
      const reach = cuspReach(m, W);
      for (const l of linesOf(m, W, tiles, R)) {
        const c = W.classes[l.k];
        if (!c || !l.n) continue;
        const len = c.glide ? 2 * c.len : c.len;
        if (reach[l.k] > UPRIGHT.DEEP || len > UPRIGHT.LEN_MAX) continue;
        const Fraw = frameOn(l.n);
        const cand = Fcur ? inSenseOf({ F: Fraw, Fi: inv(Fraw), len, reach: reach[l.k] }, Fcur) : { F: Fraw, Fi: inv(Fraw), len, reach: reach[l.k] };
        const d = lineAt(cand.F, cand.Fi).d;
        const fl = flowAt(cand.F, cand.Fi);
        const sp = Math.hypot(fl[0], fl[1]) || 1;
        const dot = curDir ? (fl[0] * curDir[0] + fl[1] * curDir[1]) / sp : 1;
        const turn = curDir ? Math.acos(Math.max(-1, Math.min(1, dot))) : 0;
        const pre = 1.4 * d + 1.2 * turn + 0.35 * Math.max(0, reach[l.k] - 0.5) + 0.04 * len;
        list.push({ F: cand.F, Fi: cand.Fi, len, reach: reach[l.k], d, turn, fl, pre });
      }
      return list;
    };

    let cands = gather(W0, 3.2);
    const hasClose0 = cands.some((c) => c.d <= 1.25);
    if (nearCusp(dNow) || !hasClose0) {
      const W1 = widerWeave(3.5);
      if (W1 && W1.classes && W1.classes.length) {
        cands = cands.concat(gather(W1, 2.2));
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a.pre - b.pre);
    const shortlist = [];
    const seen = new Set();
    for (const c of cands) {
      const key = `${Math.round(c.d * 50)}:${Math.round(c.fl[0] * 30)}:${Math.round(c.fl[1] * 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shortlist.push(c);
      if (shortlist.length >= 14) break;
    }

    let bestSafe = null;
    let bestFallback = null;
    const evalCandidate = (cand, turnPenalty = 0) => {
      const p = probeLineCusp(m, cand.F);
      const isSafe = p.blockedAt === Infinity && p.maxD <= PLAY.CUSP_HARD_LIMIT && (p.maxD <= PLAY.CUSP_AVOID_DEPTH || p.dEnd < p.d0 - 0.02);
      const farPen = cand.d > PLAY.CUSP_FAR_LINE ? 1.5 * (cand.d - PLAY.CUSP_FAR_LINE) : 0;
      const score = 1.4 * cand.d + 1.2 * cand.turn + turnPenalty + 0.35 * Math.max(0, p.maxD - 1.2) + 0.04 * cand.len + farPen;
      if (isSafe) {
        if (!bestSafe || score < bestSafe.score) bestSafe = { ...cand, probe: p, score };
      } else if (p.blockedAt === Infinity) {
        const fbScore = (p.dEnd - p.d0) * 3 + p.maxD + 0.3 * cand.d + 0.2 * cand.turn;
        if (!bestFallback || fbScore < bestFallback.fbScore) bestFallback = { ...cand, probe: p, fbScore };
      }
    };

    for (const c of shortlist) evalCandidate(c, 0);
    if (!bestSafe && curDir) {
      for (const c of shortlist.slice(0, 8)) {
        const rev = reversed(c.F, c.Fi);
        const turn = Math.PI - c.turn;
        evalCandidate({ ...c, F: rev.F, Fi: rev.Fi, turn }, 0.8);
      }
    }
    const chosen = bestSafe || bestFallback;
    return chosen ? { F: chosen.F, Fi: chosen.Fi, len: chosen.len } : null;
  }

  /**
   * Choose a cusp-safe closed geodesic near ORIGIN aligned with a swipe's math direction `dir = [ux, uy]`
   * (n-1214-155443). Falls back to the exact geodesic through ORIGIN along `dir` when no closed line aligns closely.
   */
  function pickDirectedLine(m, dir) {
    if (!m || m.kind !== 'H' || !dir) return null;
    const spD = Math.hypot(dir[0], dir[1]);
    if (!(spD > 1e-9)) return null;
    const ux = dir[0] / spD, uy = dir[1] / spD;
    const exact = () => { const F = frameAt(ORIGIN, [ux, uy, 0]); return { F, Fi: inv(F), len: 0 }; };
    const W0 = weaveNow(m);
    if (!W0) return exact();
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const isCusped = cusped(m.st);
    const dNow = isCusped ? cuspDepth(m) : -Infinity;

    const gather = (W, R) => {
      const list = [];
      if (!W || !W.classes || !W.classes.length) return list;
      const reach = cuspReach(m, W);
      for (const l of linesOf(m, W, tiles, R)) {
        const c = W.classes[l.k];
        if (!c || !l.n) continue;
        const len = c.glide ? 2 * c.len : c.len;
        if (reach[l.k] > UPRIGHT.DEEP || len > UPRIGHT.LEN_MAX) continue;
        let F = frameOn(l.n), Fi = inv(F);
        let fl = flowAt(F, Fi);
        const sp = Math.hypot(fl[0], fl[1]);
        if (!(sp > 1e-9)) continue;
        if (fl[0] * ux + fl[1] * uy < 0) {
          const r = reversed(F, Fi);
          F = r.F; Fi = r.Fi;
          fl = [-fl[0], -fl[1]];
        }
        const d = lineAt(F, Fi).d;
        if (!(d <= 0.95)) continue;
        const dot = Math.max(-1, Math.min(1, (fl[0] * ux + fl[1] * uy) / sp));
        const angErr = Math.acos(dot);
        const farPen = d > 0.4 ? 2.5 * (d - 0.4) : 0;
        const score = 3.5 * angErr + 1.2 * d + 0.01 * len + farPen;
        list.push({ F, Fi, len, d, angErr, score, fl });
      }
      return list;
    };

    let cands = gather(W0, 3.2);
    const hasTight = (list, maxErr, maxD) => list.some((c) => c.angErr <= maxErr && c.d <= maxD);
    if (!hasTight(cands, 0.10, 0.45)) {
      const W1 = widerWeave(3.5);
      if (W1 && W1.classes && W1.classes.length) cands = cands.concat(gather(W1, 2.2));
    }
    if (!hasTight(cands, 0.14, 0.45)) {
      const W2 = widerWeave(4.5);
      if (W2 && W2.classes && W2.classes.length) cands = cands.concat(gather(W2, 2.2));
    }
    if (!cands.length) return exact();
    cands.sort((a, b) => a.score - b.score);

    const shortlist = [];
    const seen = new Set();
    for (const c of cands) {
      if (c.angErr > 0.38) continue;
      const key = `${Math.round(c.d * 50)}:${Math.round(c.fl[0] * 30)}:${Math.round(c.fl[1] * 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shortlist.push(c);
      if (shortlist.length >= 10) break;
    }
    if (!shortlist.length) return exact();
    if (!isCusped) return { F: shortlist[0].F, Fi: shortlist[0].Fi, len: shortlist[0].len };
    for (const c of shortlist) {
      const p = probeLineCusp(m, c.F);
      const safe = p.blockedAt === Infinity && p.maxD <= PLAY.CUSP_HARD_LIMIT && (p.maxD <= PLAY.CUSP_AVOID_DEPTH || p.dEnd < p.d0 - 0.02);
      if (safe) return { F: c.F, Fi: c.Fi, len: c.len };
    }
    if (nearCusp(dNow)) {
      const Fdir = frameAt(ORIGIN, [ux, uy, 0]);
      return pickCuspSafeLine(m, Fdir) || exact();
    }
    return exact();
  }

  return { pickCuspSafeLine, pickDirectedLine };
}
