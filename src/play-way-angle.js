// play-way-angle.js — the line Play goes along when its path is an angle of the dial: a closed line that runs that way near
// the middle, or, where there is none, straight that way through it.
//
//   lineAtAngle(m, deg, baseLine)    baseLine: the page's own line, for a frieze, which has one heading and its reverse
//   horoUp(angle, sense)             the half-plane's horocycles about its own point at infinity: level on the screen

import { isHalfPlane } from './plan-pattern.js';
import { PEIRCE_PERIOD, PEIRCE_TILE } from './sphere-chart.js';
import { frameOfLine, findLocalPatternLine } from './play-line.js';
import { pickDir } from './play-path.js';
import { reversed, inSenseOf, lineAt, flowAt } from './play-keep.js';
import { inv, frameAt, ORIGIN } from './hyp.js';
import { bandPlayLine } from './band-line.js';
import { rosetteLap, verticalPeriodAtOrigin } from './play-own-line.js';

/** A line runs the way that was asked if it is no more than a degree and a half off, */
const COS_NEAR = Math.cos((1.5 * Math.PI) / 180);
/** and passes near the middle if it is no further from it than this. */
const NEAR = 0.15;

export const horoUp = (angle, sense = 1) => ({ horo: true, X: [Math.sin(angle), Math.cos(angle), 1], sense, len: 0 });

export function createWayAngle({ deps, view, weaves, picks }) {
  function lineAtAngle(m, deg, baseLine) {
    const rad = (deg * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad);
    if (m.kind === 'S') return onSphere(deg, ux, uy);
    if (m.kind === 'E') return onPlane(m, deg, ux, uy, baseLine);
    if (isHalfPlane(deps.page.view.chartKind)) return onHalfPlane(m, ux, uy);
    if (deps.page.view.chartKind !== 'band') return onDisc(m, ux, uy);
    const line = bandPlayLine(m);
    if (!line || !line.F) return null;
    return ux >= 0 ? line : { ...reversed(line.F, line.Fi || inv(line.F)), len: line.len };
  }

  function onHalfPlane(m, ux, uy) {
    const angle = deps.page.view.uhpAngle || 0;
    if (Math.abs(uy) < 0.15) return horoUp(angle, ux >= 0 ? 1 : -1);
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    const F = frameAt(ORIGIN, [cosA * ux + sinA * uy, -sinA * ux + cosA * uy, 0]);
    return { F, Fi: inv(F), len: Math.abs(ux) < 1e-3 ? verticalPeriodAtOrigin(m, angle) : 0 };
  }

  function onDisc(m, ux, uy) {
    let best = null;
    for (const d of weaves.hypLineDirs(m)) {
      if (d.d > NEAR || !(d.t[0] * ux + d.t[1] * uy >= COS_NEAR)) continue;
      if (!best || d.d < best.d - 1e-6 || (Math.abs(d.d - best.d) <= 1e-6 && d.len < best.len)) best = d;
    }
    if (best) return { F: best.F.slice(), Fi: best.Fi.slice(), len: best.len };
    const F = frameAt(ORIGIN, [ux, uy, 0]), Fi = inv(F);
    return alongPattern(m, F, Fi, ux, uy) || { F, Fi, len: 0 };
  }

  /** The mirror or the cut that F lies along, or nearly, held to the pattern's own numbers. Null if there is none. */
  function alongPattern(m, F, Fi, ux, uy) {
    const mirror = findLocalPatternLine(m, F, Fi, 'mirror', 0.03), hit = mirror || findLocalPatternLine(m, F, Fi, 'cut', 0.03);
    if (!hit) return null;
    const own = inSenseOf(frameOfLine(hit.n), F), fl = flowAt(own.F, own.Fi), sp = Math.hypot(fl[0], fl[1]);
    const dot = sp > 1e-9 ? (fl[0] * ux + fl[1] * uy) / sp : 0;
    if (!(lineAt(own.F, own.Fi).d <= NEAR && dot >= COS_NEAR)) return null;
    const lockKind = mirror ? 'mirror' : 'cut';
    return { F: own.F, Fi: own.Fi, len: picks.cachedGeodesicPeriod(m, own.F, lockKind), lockKind };
  }

  function onSphere(deg, ux, uy) {
    if (view.sphereChart() !== 'peirce') return { axis: [-uy, ux, 0], len: 2 * Math.PI };
    return { t: [ux, uy], len: deg % 90 === 0 ? PEIRCE_PERIOD : deg % 45 === 0 ? PEIRCE_TILE * Math.SQRT2 : 0, pan: true };
  }

  function onPlane(m, deg, ux, uy, baseLine) {
    if (deps.isFrieze(m)) return { t: [ux >= 0 ? 1 : -1, 0], len: baseLine?.len || 0 };
    if (deps.isRosette(m)) return view.euclidChart() === 'riemann' ? { t: [ux, uy], len: 2 * Math.PI } : { spin: true, sense: ux >= 0 ? -1 : 1, len: rosetteLap(m) };
    const closed = pickDir(weaves.pathDirs(), deg);
    return closed ? { t: [closed.t[0], closed.t[1]], len: closed.len } : { t: [ux, uy], len: 0 };
  }

  return { lineAtAngle };
}
