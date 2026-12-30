// play-told.js — which copy of its line Play goes along, in three numbers. A way of Play that has a name (play-path.js) is a line of the surface or a point of it, and the pattern has it over and over: a link that says the name alone goes on along whichever copy is
// nearest. That was another one for every third view that a hand had moved, between this page and Orbiflow Mini and back ("When I press M, it should take me to Orbiflow Mini with the same screen", typed Mon 28 Dec 2026).
//
//   wayOf(q, m, disc)              where the ride q takes the picture in the middle of its frame: [right, up, counterclockwise], of length one (`way=` in an address, and in Mini's: mini/play/course.js); null where it goes along no such line, or has yet to take one
//   wayFrom(way, S)                the same way, in a frame that the motion S leads to (hyperbolic)
//   lineTold(m, line, way, disc, byAngle)   the line of the path, on the copy of it that goes that way. byAngle: the path is an angle of the dial
//
// After a flick a ride goes along no copy of its path any more (play-swipe.js), and the path has its name yet: the way is all that a link has to tell of that. Mini goes straight that way then.
//
// The way [x, y, w] is the same all along the line. What a motion that begins so leaves where it is is [-y, x, w]: the axis of a ball's turn, w times the point of a turn of either plane, w times a cusp, or a line's normal.

import { apply3, dot3, norm3, transpose3 } from './gl-math.js';
import { apply, leftOf, mdot, unitLn, unitPt } from './hyp.js';
import { horoStep, nearestOf, refineFrameToPatternLine, unitDir } from './play-way-near.js';
import { flowAt, reversed } from './play-keep.js';
import { frameOfLine } from './play-line.js';
import { scene } from './pattern.js';

const TURN = 2 * Math.PI, SAME = 1e-5, ALIKE = Math.cos(TURN / 600);                      // (as near as a whole degree tells it)
const stillOf = ([x, y, w]) => [-y, x, w], wayAbout = ([a, b, c]) => norm3([b, -a, c]);
const times = (s, v) => v.map((x) => s * x);

/** What a ride leaves where it is, as above. */
function stillUnder(q, m, disc) {
  const sense = q.sense || 1;
  if (m.kind === 'H') return q.horo ? q.X && times(sense, q.X) : q.orbit ? q.p && times(sense, q.p) : q.blend ? leftOf(q.blend.F1) : q.F ? leftOf(q.F) : null;
  if (q.pan || q.spin || m.st.rosette) return null;                                      // (a slide of a sheet of the ball, and a picture that only turns)
  if (m.kind === 'S') return q.axis;
  if (!q.orbit) return q.t && [-q.t[1], q.t[0], 0];
  if (q.orbitAt) return times(sense, q.orbitAt);
  // (Riemann's sphere is turned about the place of the point on it)
  const { riemannView, stereoR } = disc.euclidGeom(), [x, y, up] = apply3(transpose3(riemannView), q.axis);
  return [stereoR * x, stereoR * y, 1 + up];
}

/** Under a hand, and until what it threw has come to rest, a line of the hyperbolic plane goes along with the picture, and Play takes it up again (play-resync.js, lineKept). A point or a cusp is looked for anew then, and so is a line that was taken too far. */
const keepsLine = (q) => q.why === 'hand' && !!q.F && !q.slipped && !q.orbit && !q.horo && q.len > 0;

export function wayOf(q, m, disc) {
  if (q.steered && q.swipeDir && !q.pan) return [...q.swipeDir, 0];                       // (it turns into the way of a flick)
  if (q.lead || q.over || (q.resync && !keepsLine(q))) return null;
  const still = stillUnder(q, m, disc);
  return still && still.every(Number.isFinite) && Math.hypot(...still) > 1e-9 ? wayAbout(still) : null;
}
export const wayFrom = (way, S) => wayAbout(apply(S, stillOf(way)));

export function lineTold(m, line, way, disc, byAngle = false) {
  if (!line || line.pan || line.spin || m.st.frieze || m.st.rosette) return line;
  const still = stillOf(way), sense = still[2] < 0 ? -1 : 1;
  if (m.kind === 'S') return line.axis && isLike(m, line, still) ? { ...line, axis: still } : line;
  if (m.kind === 'E') return line.orbit ? aboutPoint(line, still, sense, disc) : line.t ? alongFlat(m, line, unitDir(way), disc, byAngle) : line;
  // (of a motion of the hyperbolic plane: a turn about a point, round a cusp, or along a line)
  const kind = mdot(still, still);
  if (line.orbit) return kind < -SAME ? { ...line, p: unitPt(still), sense } : line;
  if (Math.abs(kind) < SAME) return roundCusp(m, line, times(sense, still), sense);
  return kind > 0 && line.F ? alongLine(m, line, unitLn(still), way) : line;
}

/** A ball is itself after the turn that the line says about each axis like its own, and after a whole round about any. */
function isLike(m, { axis, len }, a) {
  const V = m.st.view, on = apply3(transpose3(V), axis), to = apply3(transpose3(V), a);
  return len > TURN - SAME || (m.st.group || []).some(({ M }) => dot3(apply3(M, on), to) > 1 - SAME);
}

function aboutPoint(line, still, sense, disc) {
  if (Math.abs(still[2]) < SAME) return line;
  const x = still[0] / still[2], y = still[1] / still[2];
  if (!line.axis) return { ...line, orbitAt: [x, y, 1], sense };
  const { riemannView, stereoR } = disc.euclidGeom(), a = x / stereoR, b = y / stereoR, k = 2 / (1 + a * a + b * b);
  return { ...line, axis: times(sense, apply3(riemannView, [k * a, k * b, k - 1])) };
}

/**
 * A slide of the plane goes alike along every parallel. Of a glide the axis is wanted as well, for its mirror: the nearest that lies that way. An angle means the closed line that runs nearest to it, up to twenty degrees beside it; Mini goes by the
 * angle itself, as this page does after a flick, and so does the ride, which closes nowhere then.
 */
function alongFlat(m, line, t, disc, byAngle) {
  if (byAngle && line.t[0] * t[0] + line.t[1] * t[1] > ALIKE) return line;
  const lies = (g) => g.t && Math.abs(g.t[0] * t[1] - g.t[1] * t[0]) < 1e-4 * Math.hypot(...g.t);
  const near = line.p && nearestOf(scene(m, 4, { cache: false }).glides, (g) => (lies(g) ? Math.hypot(g.p[0], g.p[1]) : Infinity));
  return { ...line, t, ...(byAngle ? { len: 0, genLen: 0 } : null), ...(near ? { p: near.p } : null), ...(line.axis ? { axis: apply3(disc.euclidGeom().riemannView, [-t[1], t[0], 0]) } : null) };
}

/** (Mini goes round the cusp of a mirror's corner too, which has no name here: any way that this page has of its own gives way to that) */
function roundCusp(m, line, X, sense) {
  const len = horoStep(m, X);
  return len > 0 ? { horo: true, X, sense, len } : line;
}

function alongLine(m, line, n, way) {
  const own = refineFrameToPatternLine(m, frameOfLine(n), line.lockKind === 'cut' ? 'cut' : 'mirror', 1e-4), flow = flowAt(own.F, own.Fi);
  return { ...line, ...(flow[0] * way[0] + flow[1] * way[1] < 0 ? reversed(own.F, own.Fi) : own) };
}
