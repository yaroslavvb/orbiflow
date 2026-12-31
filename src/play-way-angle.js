// play-way-angle.js — the line Play goes along when its path is an angle of the dial: a closed line that runs that way near
// the middle, or, where there is none, straight that way through it; on a ball a way from center to center (play-ball.js).
//
//   lineAtAngle(m, deg, baseLine)    baseLine: the page's own line, for a frieze, which has one heading and its reverse
//   lineOfDot(m, deg, c)             on the disc and on a plane: the way of a dot of the dial that is pressed now, from the center c that the dial is about, to which the picture is led over (play-onto.js). null: the angle leads to no next center
//   lineBack(m, line)                the closed line of a ride or of a stop that a hand has moved aside, led back to the middle; null: it is there, or closes nowhere
//   leadsPast(m, line)               does a line of the disc go by beside the center that the dial is about? So may one that lies there by the number of an address, or by none
//   dialCenter(m)                    that center; null: the dial is about the middle
//   horoUp(angle, sense)             the half-plane's horocycles about its own point at infinity: level on the screen

import { isHalfPlane } from './plan-pattern.js';
import { sheetOf } from './sphere-chart.js';
import { liesLevel } from './chart-kinds.js';
import { frameOfLine, findLocalPatternLine } from './play-line.js';
import { pickDir } from './play-path.js';
import { reversed, inSenseOf, lineAt, flowAt, headingAt } from './play-keep.js';
import { inv, frameAt, apply, dist, mcross, unitLn, ORIGIN } from './hyp.js';
import { horoStep, pointsIn } from './play-way-near.js';
import { tiltOf, turnOf } from './play-view.js';
import { goingSlide } from './play-state.js';
import { kinOf, standNow, wayOfAngle } from './play-ball.js';
import { bandPlayLine } from './band-line.js';
import { asCentered, centerHere, inTime, ontoLine, ontoMiddle, ontoRow } from './play-onto.js';
import { rosetteLap, verticalPeriodAtOrigin } from './play-own-line.js';

/** A line runs the way that was asked if it is no more than a degree and a half off, */
const COS_NEAR = Math.cos((1.5 * Math.PI) / 180);
/** and passes near the middle if it is no further from it than this. */
const NEAR = 0.15;
/** Two points are looked for as far from the middle as this, one on either side, for a line from the one to the other: near it first, for the picture holds five times as many as far as the second. */
const AHEAD = [2.5, 4.2];

export const horoUp = (angle, sense = 1) => ({ horo: true, X: [Math.sin(angle), Math.cos(angle), 1], sense, len: 0 });

export function createWayAngle({ deps, state, view, weaves, picks }) {
  function lineAtAngle(m, deg, baseLine) {
    const rad = (deg * Math.PI) / 180 - (m.kind === 'H' ? turnOf(deps) : 0), ux = Math.cos(rad), uy = Math.sin(rad);
    if (m.kind === 'S') return onSphere(m, deg, ux, uy);
    if (m.kind === 'E') return onPlane(m, deg, ux, uy, baseLine);
    if (isHalfPlane(deps.page.view.chartKind)) return onHalfPlane(m, ux, uy);
    if (!liesLevel(deps.page.view.chartKind)) return onDisc(m, ux, uy);
    const line = bandPlayLine(m);
    if (!line || !line.F) return null;
    // (by itself it goes to the left. Until Tue 29 Dec 2026 the dial's right end had it do that here too, and its left end to the right, where on every other chart each goes its own way)
    return (ux >= 0) === (line.F[0] < 0) ? { ...reversed(line.F, line.Fi || inv(line.F)), len: line.len } : line;
  }

  function onHalfPlane(m, ux, uy) {
    const angle = tiltOf(deps);
    if (Math.abs(uy) < 0.15) { const level = horoUp(angle, ux >= 0 ? 1 : -1); return { ...level, len: horoStep(m, level.X) }; }
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    const F = frameAt(ORIGIN, [cosA * ux + sinA * uy, -sinA * ux + cosA * uy, 0]);
    return { F, Fi: inv(F), len: Math.abs(ux) < 1e-3 ? verticalPeriodAtOrigin(m, angle) : 0 };
  }

  function onDisc(m, ux, uy) {
    let best = null, isDot = false;
    for (const d of weaves.hypLineDirs(m)) {
      if (!(d.t[0] * ux + d.t[1] * uy >= COS_NEAR)) continue;
      isDot = true;                                                          // (with a center in the middle the dial has one there, for a line that runs beside that it may be: play-dial.js)
      if (d.d > NEAR) continue;
      if (!best || d.d < best.d - 1e-6 || (Math.abs(d.d - best.d) <= 1e-6 && d.len < best.len)) best = d;
    }
    if (best) return { F: best.F.slice(), Fi: best.Fi.slice(), len: best.len, genLen: best.genLen };
    const F = frameAt(ORIGIN, [ux, uy, 0]), Fi = inv(F);
    return alongPattern(m, F, Fi, ux, uy) || (isDot && fromLikeToLike(m, F, Fi, ux, uy)) || { F, Fi, len: 0 };
  }

  /**
   * The closed line that leads from a point near the middle to the next one like it. The weave knows the shorter lines of a surface, and those that run to and fro between two points only here and there: with a center in the middle a fifth of
   * the dial's dots led straight on, past the next center by a little, and never came back to one. (His note of Sun 27 Dec 2026, 20:27: "I select the dot to go to the next six center".)
   */
  function fromLikeToLike(m, F, Fi, ux, uy) {
    const key = `${view.playViewKey(m)}|${view.playPoseSig(m)}|${ux}|${uy}`;
    if (between.key !== key) between = { key, line: lookBetween(m, F, Fi, ux, uy, AHEAD[0]) || lookBetween(m, F, Fi, ux, uy, AHEAD[1]) };
    return between.line && { ...between.line };
  }
  let between = { key: '', line: null };

  function lookBetween(m, F, Fi, ux, uy, R) {
    // (the points that a line within these bounds may lead over: it leaves F the more, the farther it is gone)
    const points = pointsIn(m, R, deps.orderAt).map((c) => { const y = apply(Fi, c.p), s = Math.atanh(y[0] / y[2]); return { ...c, s, off: Math.abs(y[1]) - (NEAR * Math.cosh(s) + 0.03 * Math.sinh(Math.abs(s))) }; }).filter(({ off }) => off < 0);
    const lines = [];
    for (const a of points) for (const b of points) {
      if (a.id !== b.id || !(a.s < NEAR && b.s > -NEAR && b.s - a.s > 2 * NEAR)) continue;
      const own = inSenseOf(frameOfLine(unitLn(mcross(a.p, b.p))), F), t = headingAt(own.F, own.Fi), { d } = lineAt(own.F, own.Fi);
      if (t && d <= NEAR && t[0] * ux + t[1] * uy >= COS_NEAR) lines.push({ ...own, far: Math.round(d * 1e3) + 1e-2 * dist(a.p, b.p) });
    }
    for (const { F: G, Fi: Gi } of lines.sort((x, y) => x.far - y.far).slice(0, 3)) {
      const len = picks.cachedGeodesicPeriod(m, G, null);
      if (len > 0) return { F: G, Fi: Gi, len };
    }
    return null;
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

  function onSphere(m, deg, ux, uy) {
    if (view.onMap()) return { ...sheetOf(deps.getSphereChart()).lap(deg, ux, uy), pan: true };
    // (at rest, and as the ball stood when Play stopped, it is what that was on: "Every time I press play and stop, it starts scrolling in a different direction", his note of Tue 8 Dec 2026, 13:35)
    const q = goingSlide(state), was = !q && state.stoppedWay;
    if (was && was.dir === deg && was.at === standNow(m)) return { ...was.line };
    return { axis: [-uy, ux, 0], ...wayOfAngle(m, deg, kinOf(m, q)), len: 2 * Math.PI };
  }

  function onPlane(m, deg, ux, uy, baseLine) {
    if (deps.isFrieze(m)) return { t: [ux >= 0 ? 1 : -1, 0], len: baseLine?.len || 0 };
    if (deps.isRosette(m)) return view.onBall() ? { t: [ux, uy], len: 2 * Math.PI } : { spin: true, sense: ux >= 0 ? -1 : 1, len: rosetteLap(m) };
    const closed = pickDir(weaves.pathDirs(), deg);
    return closed ? { t: [closed.t[0], closed.t[1]], len: closed.len } : { t: [ux, uy], len: 0 };
  }

  /**
   * On the disc and on a plane the dial is about the center that is nearest to the middle; and while Play goes about the nearest of one kind, that by which it keeps the beat on its way, or of the one that was nearest as somebody first asked: or the dots would be others at every press, and every second or so. (Past 16 times the next centers
   * are far outside the pane. In the half-plane, on the band and on Riemann's sphere an angle is the chart's own, and the plane never comes back on that)
   */
  function dialCenter(m) {
    if (m.kind === 'S' || !view.isOwnView(m) || (m.kind === 'E' && (deps.isFrieze(m) || deps.isRosette(m))) || deps.getDisc()?.deep?.()) return null;
    const q = goingSlide(state), id = q?.kin ?? q?.legs?.id ?? q?.about ?? null, c = centerHere(m, id, deps.orderAt) ?? (id && centerHere(m, null, deps.orderAt));
    if (q && c && !id) q.about = c.id;
    return c;
  }

  function lineOfDot(m, deg, c) {
    const rad = (deg * Math.PI) / 180 - (m.kind === 'H' ? turnOf(deps) : 0), ux = Math.cos(rad), uy = Math.sin(rad);
    if (m.kind === 'E') { const row = onPlane(m, deg, ux, uy); return row.len > 0 ? ontoRow(row, c) : null; }
    const there = asCentered(m, c), line = onDisc(there.m, ux, uy);
    return line.len > 0 ? ontoLine(line, there, c.id) : null;
  }

  function lineBack(m, line) {
    const c = line.len > 0 ? dialCenter(m) : null, over = !c ? null : m.kind === 'H' ? line.F && ontoMiddle(line.F) : line.t && inTime(ontoRow(line, c)).over;
    return over ? { ...line, over, legs: null } : null;                      // (its legs are told of where it comes to lie)
  }

  function leadsPast(m, { Fi }) {
    const c = m.kind === 'H' && Fi ? dialCenter(m) : null;
    return !!c && Math.abs(apply(Fi, c.p)[1]) > 1e-4 * c.p[2];
  }

  return { lineAtAngle, lineOfDot, lineBack, leadsPast, dialCenter };
}
