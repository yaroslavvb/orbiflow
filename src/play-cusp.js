// play-cusp.js — Play near a cusp. A slide may not go deep into one: what lies ahead of it along a line is tried on the
// surface itself and taken back, and where the line runs in too deep another is chosen.
//
//   probeLineCusp(m, F)                  how deep the picture would go along the line of F, a little way ahead
//   needsCuspRedirect(probe, d, dNow)    whether that is too deep (d: how far the line is from the middle)
//   runsTooDeep(m, line, depth)          both, of a line
//   pickCuspSafeLine(m, F)               a closed line near the middle that keeps clear, as nearly along F as there is
//   pickDirectedLine(m, dir)             the same for the way a hand has swiped

import { candidates } from './play-line.js';
import { flowAt, inSenseOf, lineAt, reversed } from './play-keep.js';
import { apply, inv, mul, tx, frameAt, ORIGIN } from './hyp.js';
import { cusped } from './tree.js';
import { refreshView, shift, settle, cuspDepth, placed, CUSP_DEPTH_MAX } from './model.js';
import { scene } from './pattern.js';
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

/** Does what was probed keep clear of the cusps, or come out of one again? */
const keepsClear = (p) => p.blockedAt === Infinity && p.maxD <= PLAY.CUSP_HARD_LIMIT && (p.maxD <= PLAY.CUSP_AVOID_DEPTH || p.dEnd < p.d0 - 0.02);

/** A closed line in the sense of Fcur, how far it is from the middle (d), how far it turns from the way `dir`, and what that costs. */
function besideSlide({ F: own, len, reach }, Fcur, dir) {
  const line = { F: own, Fi: inv(own) }, { F, Fi } = Fcur ? inSenseOf(line, Fcur) : line;
  const d = lineAt(F, Fi).d, fl = flowAt(F, Fi), sp = Math.hypot(fl[0], fl[1]) || 1;
  const turn = dir ? Math.acos(Math.max(-1, Math.min(1, (fl[0] * dir[0] + fl[1] * dir[1]) / sp))) : 0;
  return { F, Fi, len, d, turn, fl, cost: 1.4 * d + 1.2 * turn + 0.35 * Math.max(0, reach - 0.5) + 0.04 * len };
}

/** A closed line in the sense that heads the way [ux, uy], how far off that way it is (angErr), and what that costs; null if it is far from the middle. */
function alongSwipe({ F: own, len }, ux, uy) {
  let F = own, Fi = inv(own), fl = flowAt(F, Fi);
  const sp = Math.hypot(fl[0], fl[1]);
  if (!(sp > 1e-9)) return null;
  if (fl[0] * ux + fl[1] * uy < 0) {
    ({ F, Fi } = reversed(F, Fi));
    fl = [-fl[0], -fl[1]];
  }
  const d = lineAt(F, Fi).d;
  if (!(d <= 0.95)) return null;
  const angErr = Math.acos(Math.max(-1, Math.min(1, (fl[0] * ux + fl[1] * uy) / sp)));
  const farPen = d > 0.4 ? 2.5 * (d - 0.4) : 0;
  return { F, Fi, len, d, angErr, fl, cost: 3.5 * angErr + 1.2 * d + 0.01 * len + farPen };
}

/** The `most` that cost least, each once: two at the same place that head the same way are one line. */
function cheapest(lines, most) {
  const list = [], seen = new Set();
  for (const c of lines.sort((a, b) => a.cost - b.cost)) {
    const key = `${Math.round(c.d * 50)}:${Math.round(c.fl[0] * 30)}:${Math.round(c.fl[1] * 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(c);
    if (list.length >= most) break;
  }
  return list;
}

export function createPlayCusp({ weaveNow, widerWeave }) {
  /** The closed lines of a weave W within R of the middle, as (W, R) → each as `weigh` gives it (null: it is not wanted). */
  const linesNear = (m, weigh) => {
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    return (W, R) => candidates(m, W, tiles, R).map(weigh).filter(Boolean);
  };

  function pickCuspSafeLine(m, Fcur) {
    if (!m || m.kind !== 'H') return null;
    const W0 = weaveNow(m);
    if (!W0) return null;
    const curFlow = Fcur ? flowAt(Fcur, inv(Fcur)) : null, curSp = curFlow ? Math.hypot(curFlow[0], curFlow[1]) : 0;
    const dir = curSp > 1e-9 ? [curFlow[0] / curSp, curFlow[1] / curSp] : null;
    const near = linesNear(m, (line) => besideSlide(line, Fcur, dir)), dNow = cuspDepth(m);
    let lines = near(W0, 3.2);
    if (nearCusp(dNow) || !lines.some((c) => c.d <= 1.25)) lines = lines.concat(near(widerWeave(3.5), 2.2));
    const list = cheapest(lines, 14), best = { safe: null, other: null };
    for (const c of list) tryLine(m, c, 0, best);
    // (none keeps clear the way the slide goes: the nearest of them are tried the other way about)
    if (!best.safe && dir) for (const c of list.slice(0, 8)) tryLine(m, { ...c, ...reversed(c.F, c.Fi), turn: Math.PI - c.turn }, 0.8, best);
    const chosen = best.safe || best.other;
    return chosen ? { F: chosen.F, Fi: chosen.Fi, len: chosen.len } : null;
  }

  /** The line is probed. best.safe is the one that keeps clear at the least cost, best.other the one that sinks least of those that do not. */
  function tryLine(m, c, turnedCost, best) {
    const p = probeLineCusp(m, c.F);
    if (keepsClear(p)) {
      const farPen = c.d > PLAY.CUSP_FAR_LINE ? 1.5 * (c.d - PLAY.CUSP_FAR_LINE) : 0;
      const score = 1.4 * c.d + 1.2 * c.turn + turnedCost + 0.35 * Math.max(0, p.maxD - 1.2) + 0.04 * c.len + farPen;
      if (!best.safe || score < best.safe.score) best.safe = { ...c, score };
    } else if (p.blockedAt === Infinity) {
      const score = (p.dEnd - p.d0) * 3 + p.maxD + 0.3 * c.d + 0.2 * c.turn;
      if (!best.other || score < best.other.score) best.other = { ...c, score };
    }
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
    const near = linesNear(m, (line) => alongSwipe(line, ux, uy)), dNow = cuspDepth(m);
    let lines = near(W0, 3.2);
    const hasTight = (maxErr) => lines.some((c) => c.angErr <= maxErr && c.d <= 0.45);
    if (!hasTight(0.10)) lines = lines.concat(near(widerWeave(3.5), 2.2));
    if (!hasTight(0.14)) lines = lines.concat(near(widerWeave(4.5), 2.2));
    const list = cheapest(lines.filter((c) => !(c.angErr > 0.38)), 10);
    if (!list.length) return exact();
    const hit = cusped(m.st) ? list.find((c) => keepsClear(probeLineCusp(m, c.F))) : list[0];
    if (hit) return { F: hit.F, Fi: hit.Fi, len: hit.len };
    return (nearCusp(dNow) && pickCuspSafeLine(m, exact().F)) || exact();
  }

  return { pickCuspSafeLine, pickDirectedLine };
}
