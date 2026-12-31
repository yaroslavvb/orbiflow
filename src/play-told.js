// play-told.js — which copy of its line Play goes along, in three numbers. A way of Play that has a name (play-path.js) is a line of the surface or a point of it, and the pattern has it over and over: a link that says the name alone goes on along whichever copy is
// nearest. That was another one for every third view that a hand had moved, between this page and Orbiflow Mini and back ("When I press M, it should take me to Orbiflow Mini with the same screen", typed Mon 28 Dec 2026).
//
//   wayOf(q, m, disc)              where the ride q takes the picture in the middle of its frame: [right, up, counterclockwise], of length one (`way=` in an address, and in Mini's: mini/play/course.js); null where it goes along no such line, or has yet to take one
//   wayFrom(way, S)                the same way, in a frame that the motion S leads to (hyperbolic)
//   isSameWay(a, b)                are two of them one?
//   lengthOf(line)                 how long a line, or a ride, is until it is back; 0: it goes by the pixels
//   lineTold(m, line, way, disc, byAngle)   the line of the path, on the copy of it that goes that way. byAngle: the path is an angle of the dial
//   lineItself(m, line, way, tools)         the line that goes that way whatever the path means, `line`: along which a hand or a swipe has left Play. tools: { weaves, picks, orderAt }, by which it is looked for
//
// After a flick a ride goes along no copy of its path any more (play-swipe.js), and the path has its name yet: the way is all that a link has to tell of that. Mini goes straight that way then.
//
// The way [x, y, w] is the same all along the line. What a motion that begins so leaves where it is is [-y, x, w]: the axis of a ball's turn, w times the point of a turn of either plane, w times a cusp, or a line's normal.

import { apply3, dot3, norm3, transpose3 } from './gl-math.js';
import { apply, leftOf, mcross, mdot, rot, tx, unitLn, unitPt } from './hyp.js';
import { horoStep, nearestOf, pointsIn, refineFrameToPatternLine, unitDir } from './play-way-near.js';
import { flowAt, inSenseOf, lineAt, reversed } from './play-keep.js';
import { frameOfLine } from './play-line.js';
import { alongLine as pictureAlong } from './play-legs.js';
import { kinOn } from './play-ball.js';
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

export function wayOf(q, m, disc) {
  if (q.steered && q.swipeDir && !q.pan) return [...q.swipeDir, 0];                       // (it turns into the way of a flick)
  if (q.lead || (q.over && m.kind === 'S') || q.resync) return null;
  const still = stillUnder(q, m, disc);
  return still && still.every(Number.isFinite) && Math.hypot(...still) > 1e-9 ? wayAbout(still) : null;
}
export const wayFrom = (way, S) => wayAbout(apply(S, stillOf(way)));
export const isSameWay = (a, b) => !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5;
/** How long a line is until it is back, whatever its cusp is told by: twice the vector, and half the length. */
export const lengthOf = ({ len, horo, X }) => (len || 0) * (horo ? Math.hypot(...X) : 1);

export function lineTold(m, line, way, disc, byAngle = false) {
  if (!line || line.pan || line.spin || m.st.frieze || m.st.rosette) return line;
  const still = stillOf(way), sense = still[2] < 0 ? -1 : 1;
  if (m.kind === 'S') return line.axis && isLike(m, line, still) ? { ...line, axis: still } : line;
  if (m.kind === 'E') return line.orbit ? aboutPoint(line, still, sense, disc) : line.t ? alongFlat(m, line, unitDir(way), disc, byAngle) : line;
  // (of a motion of the hyperbolic plane: a turn about a point, round a cusp, or along a line)
  const kind = mdot(still, still);
  if (line.orbit) return kind < -SAME ? { ...line, p: unitPt(still), sense } : line;
  if (Math.abs(kind) < SAME) return roundCusp(m, times(sense, still), sense);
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

/**
 * Round a cusp, and how far a step of it is. One that a hand has carried far aside has none among the tiles about the middle: it is looked for from nearer and nearer to that. (Mini goes round the cusp of a mirror's corner too, which has no name here: where none is found it goes
 * round by the pixels, as along a line that does not close)
 */
function roundCusp(m, X, sense) {
  const to = pictureAlong(m, { Fi: rot(-Math.atan2(X[1], X[0])) });
  let len = 0; for (let s = 0; s < 10 && !len; s++) len = (horoStep(to(-s), [1, 0, 1], 30) * Math.exp(s)) / X[2];
  return { horo: true, X, sense, len };
}

function alongLine(m, line, n, way) {
  return { ...line, ...refineFrameToPatternLine(m, frameAlong(n, way), line.lockKind === 'cut' ? 'cut' : 'mirror', 1e-4) };
}

/** The frame on the line of that normal which goes that way. */
const frameAlong = (n, way) => { const { F, Fi } = frameOfLine(n), flow = flowAt(F, Fi); return flow[0] * way[0] + flow[1] * way[1] < 0 ? reversed(F, Fi) : { F, Fi }; };

/** So far along a told line on either side two points are looked for that are alike, in stands so far apart, and so far about each (as play-legs.js looks a way over). Beside it they may lie by the digits that an address leaves out. */
const REACH = 8, STAND = 2, SIGHT = 1.55, BESIDE = 1e-4;

/**
 * The closed line of the pattern that lies where the line `own`, { F, Fi }, does, in its sense and with its length: one of the weave, a mirror or a cut, one that leads from a point to another like it, as an angle of the dial finds it, or one of the longer weaves in which a swipe looks. What an address says of a line is off by a
 * ten thousand millionth, and after fifteen units that is e to the fifteenth times as much: so it is held to what the pattern has there. Where it is none of these it closes nowhere, and Play goes along it by the pixels.
 */
function closedLineAt(m, own, { weaves, picks, orderAt }) {
  const known = weaves.lineThere(own.F);
  if (known) return known;
  for (const lockKind of ['mirror', 'cut']) { const line = refineFrameToPatternLine(m, own, lockKind, BESIDE); if (line !== own) return { ...line, len: picks.cachedGeodesicPeriod(m, line.F, lockKind), lockKind }; }
  const to = pictureAlong(m, own), { s: foot } = lineAt(own.F, own.Fi), on = [];
  for (let s = 0; s <= REACH; s += STAND) for (const at of s ? [s, -s] : [0]) for (const { p, id } of pointsIn(to(at), SIGHT, orderAt)) {
    if (Math.abs(p[0] / p[2]) <= Math.tanh(STAND / 2) && Math.abs(p[1]) < BESIDE * p[2]) on.push({ id, s: Math.asinh(p[0]) - at, p: apply(own.F, apply(tx(foot - at), p)) });
  }
  const ends = on.flatMap((a) => on.filter((b) => b.id === a.id && b.s > a.s + STAND / 4).map((b) => ({ a, b, far: Math.max(Math.abs(a.s), Math.abs(b.s)) }))).sort((x, y) => x.far - y.far)[0];
  // (a line that closes nowhere may come ever nearer to one that does, and lie as near to that eight units on: here it is another one)
  const line = ends && inSenseOf(frameOfLine(unitLn(mcross(ends.a.p, ends.b.p))), own.F), n = leftOf(own.F);
  if (line && leftOf(line.F).every((v, i) => Math.abs(v - n[i]) < BESIDE * (1 + Math.abs(n[i])))) return { ...line, len: picks.cachedGeodesicPeriod(m, line.F, null) };
  return weaves.lineThere(own.F, weaves.widerWeave(3.5)) || weaves.lineThere(own.F, weaves.widerWeave(4.5)) || { ...own, len: 0 };
}

/** A ball goes about that very axis, from center to center where that leads over some, and a plane straight on; and a strip has the way of the path, to the one side or to the other. */
export function lineItself(m, line, way, tools) {
  const still = stillOf(way);
  if (!line || line.pan || line.spin || m.st.rosette) return line;
  if (m.kind === 'S') return { axis: norm3(still), len: TURN, kin: kinOn(m, norm3(still)) };
  if (m.kind === 'E') return m.st.frieze ? { ...line, t: [Math.sign(way[0]), 0] } : { t: unitDir(way), len: 0, ...(line.axis ? { axis: line.axis } : null) };
  return mdot(still, still) > SAME ? closedLineAt(m, frameAlong(unitLn(still), way), tools) : lineTold(m, line, way, null);
}
