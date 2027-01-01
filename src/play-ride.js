// play-ride.js — the ride: one slide of Play, or one turn that a tap set going, as a record. Play's parts hand it to each
// other as `q` and keep in it what they have to know at the next frame. The tests read it too: its names are an interface.
//
//   kind             'go', a slide that goes on until it is stopped; 'turn', one turn about a point; 'round', once round a cusp
//
// What a slide goes along (rideLine). It has one of these:
//   F, Fi            H: a frame on a line, its heading along it (play-keep.js), and the inverse
//   horo, X          H: a horocycle about the ideal point X
//   orbit, p         H: a circle about the point p
//   t                E: a heading, [x, y] of length 1; and the same on Peirce's map of the sphere, where `pan` is true
//   orbit, orbitAt   E: a turn about the point orbitAt, [x, y, 1]
//   spin             E: a turn about the middle of a rosette
//   axis             S: the axis the globe turns about, as it is seen; and E on Riemann's sphere, beside the t, the spin or
//                    the orbit that it was on the plane
//   kin, over        the kind of center that the way of a dot leads from and to, and what is left of the way over to it: of a turn of the ball (play-ball.js), or of a motion of the plane (play-onto.js); null
//   about            the kind that the dial is about along any other way: S, that of the center nearest to the middle as Play set out (kinOf, play-ball.js); H and E, where the way leads by none, as somebody first looked (play-way-angle.js, dialCenter)
// and of what it goes along:
//   sense            1, or -1 the other way about (horo, orbit and spin; else F, t or axis is turned round itself)
//   len              how far it is until the pattern stands as it stood; 0 where it never does, or nobody has looked
//   genLen           how far the generator goes that the path names, once, or a line's glide. 0: `len` says it
//   lockKind         'mirror' or 'cut' where the line is one of the pattern's own: the picture is then held to it (play-line.js); null
//   legs             the ways from one place to the next one like it, and where it is on them: the pace is made from it where the path names a way or an angle (play-legs.js); null: still to be looked for
//
// Its pace, and how far it is:
//   v, customV       units a second; customV: that very pace was asked for (goOn's speed), and it stays
//   rise             ms since it began to go; for the first PLAY_RISE_MS it only gathers its pace (play.js, slideTime)
//   done, until      how far it has gone, and how far it is to go (Infinity: on and on)
//   laps, lap        the whole lengths behind it, and the one it is on: when it ends, and the poses it may end in (play-laps.js)
//   orbitAng         the angle it has turned, for the dial's hand
//   anchor           a pose, and how far it is from there: the next one is worked out from it, not from the last (play-step.js)
//   lastMs, lastS    how long the last frame was, and the step Play made in it: a motion; E: [x, y]
//   plan, preparing, prepared    the steps laid out ahead, whether that is under way, how many were taken from there (play-step.js)
//   dirDeg           its heading in degrees when it took its line (play-meters.js)
//
// While it goes over to another line:
//   lead, led        the half-plane's line is brought upright first; what that was, for playSummary (play-controller.js)
//   coast, descent   what is left of the motion before, as steps to add; it comes down a cusp, to look for a closed line there
//   blend            it is bent from one line into another (play-blend.js)
//   resync, why      it takes its line again once the picture is at rest (play-resync.js). Why: 'hand', 'path', 'descent',
//                    'numbers' (another surface, or the numbers of this one), 'blocked' (the page refused its steps)
//   blocked, _probeSkip    frames in a row that were refused; frames until it looks again how deep the cusp ahead is (play-avoid.js)
//
// Under a hand:
//   at               the surface's numbers (model.js, encode), to see that they are others now
//   viewWas, riemannWas    E and S: the view as Play left it. What is between that and the next is a hand's (play-carry.js)
//   hadDrag          a hand has moved the picture since it set out
//   farWas, rode, slipped    how far its line was from the middle before the hand; the steps of the hand that the line rode
//                    along with; the hand took the line too far, and it stays where it was (play-carry.js)
//   kept, anew, off  how often it stayed on its line after a hand, and took another; how far the kept one was from the
//                    pattern's own (-1: there was none to hold it to)
//   steered, swipeSeq, swipeDir    it turns into the way of a swipe, that one and that way (play-swipe.js)
//   heads            H and E: its heading, in degrees on the screen, as the number of the path was told; null: a line just taken by that number; false: it has turned since, and the number goes with it (play-carry.js, pathNow)
//   named            the way of the list that it goes along, by its id, where he chose one; null: its line is another one; undefined: a swipe, a cusp or an address has given it its line, and it is still to be asked whether that is a copy of the way (play-carry.js, dirNow)
//   said             `named` as it was when the address was told of it last; undefined: a swipe has led it on since (play-controller.js, stepSlide)
//   isSwiped         a swipe has given it its line since it took one by the path
//   handledSwipeSeq  the last swipe it has turned into
//   activeSwipe, measuredSwipeSeq    a swipe that the meter has still to compare with the slide's heading, and the last it has
//
// For the record of Play's motion (play-meters.js):
//   motion, measuring, motionStep    the stretch that is measured, whether it is, and the step Play made in this frame
//   dirFlips, lastDirFlip            the turns of its heading that nobody asked for
//
// Of a turn that was tapped: p or X, what it goes round; total, how far; ms, dur, the time it has taken and will take; back,
// { from, dur }, once the page has refused it and it goes back; done and at, as a slide's.

import { slideOn, slideRound, turnAbout } from './hyp.js';
import { encode } from './model.js';
import { computePlayDirDeg } from './play-meters.js';

/** What is left of the way over to a line, told anew: it begins from rest (play-ball.js, play-onto.js). */
const overOf = (over) => (!over ? null : over.about ? { about: over.about, by: over.by } : over.to ? { to: over.to.slice(), along: over.along, own: over.own, gone: over.gone, until: over.until } : { aside: over.aside.slice(), gone: over.gone, until: over.until });

/** What a slide goes along, as its fields say it: line is what the page's own choice (play-own-line.js) or the path's gives. */
export const rideLine = (line) => ({
  F: line.F,
  Fi: line.Fi,
  t: line.t,
  axis: line.axis,
  kin: line.kin || null,
  over: overOf(line.over),
  spin: !!line.spin,
  pan: !!line.pan,
  horo: !!line.horo,
  X: line.X ? line.X.slice() : null,
  orbit: !!line.orbit,
  p: line.p ? line.p.slice() : null,
  orbitAt: line.orbitAt ? line.orbitAt.slice() : null,
  sense: line.sense || 1,
  len: line.len,
  genLen: line.genLen > 0 ? line.genLen : 0,
  lockKind: line.lockKind || null,
  legs: line.legs ? { ...line.legs } : null,
  heads: line.heads ?? null,
  named: line.named,
  isSwiped: !!line.isSwiped,
});

/** A slide along `line` that sets out now. riemannView: how Riemann's sphere is turned, where the pattern is on it. */
export const newSlide = (line, m, { until, v, customV, riemannView }) => ({
  kind: 'go',
  ...rideLine(line),
  anchor: null,
  done: 0,
  until: until > 0 ? until : Infinity,
  rise: 0,
  prepared: 0,
  v,
  customV,
  at: encode(m),
  lead: null,
  blend: null,
  lap: null,
  laps: 0,
  resync: false,
  blocked: 0,
  viewWas: m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null,
  riemannWas: riemannView,
  said: line.named,
});

/** One turn about a point, or once round a cusp (page-pick.js, playable), in `dur` ms. */
export const newTurn = (hit, m, dur) => ({
  kind: hit.kind,
  p: hit.p,
  X: hit.X,
  total: hit.total,
  left: hit.left || 0,                     // (what of that is another turn's about the same mark, which was under way as this one was tapped)
  done: 0,
  ms: 0,
  dur,
  back: null,
  at: encode(m),
});

/** The motion that takes a hyperbolic slide on by s: about its ideal point, about its point, or along its line. */
export function motionOf(q, s, sense = q.sense || 1) {
  if (q.horo && q.X) return slideRound(q.X, sense * s);
  if (q.orbit && q.p) return turnAbout(q.p, sense * s);
  return slideOn(q.F, q.Fi, s);
}

/** The ride as window.orbiflow.play() shows it and an episode carries it (skip-log-format.js). kind: the surface's geometry. */
export const rideSummary = (q, kind) => ({
  kind: q.kind,
  prepared: q.prepared || 0,
  done: q.done,
  total: q.total || 0,
  back: !!q.back,
  len: q.len || 0,
  laps: q.laps || 0,
  lead: !!q.lead,
  motion: q.motion?.summary() ?? null,
  // (the half-plane's lead before the slide as it now goes: the turn the screen showed, how far the line's foot
  // was from the middle, how long it took; null on another chart)
  led: q.led ? { turn: q.led.turn, h: q.led.h, ms: q.led.ms } : null,
  v: q.v || 0,
  dirDeg: computePlayDirDeg(q, kind),
  spin: !!q.spin,
  pan: !!q.pan,
  horo: !!q.horo,
  orbit: !!q.orbit,
  F: q.kind === 'go' && q.F ? q.F.slice() : null,
  axis: q.axis ? q.axis.slice() : null,
  // (the kind of center that it goes from and to, and how far the picture is still to be led over)
  kin: q.kin || null,
  over: !q.over ? 0 : q.over.about ? q.over.by : q.over.to ? Math.hypot(Math.asinh(q.Fi[5]), q.over.along) : Math.hypot(...q.over.aside),
  t: q.t ? q.t.slice() : null,
  X: q.X ? q.X.slice() : null,
  p: q.p ? q.p.slice() : null,
  orbitAt: q.orbitAt ? q.orbitAt.slice() : null,
  sense: q.sense || 1,
  // (from one place to the next one like it: how far that is, in how many seconds at speed 1, and how far Play has gone when it is there. play-legs.js)
  leg: q.legs?.list ? { ...q.legs.list[q.legs.k], end: q.legs.end ?? null } : null,
  resync: !!q.resync,
  blocked: q.blocked || 0,
  avoiding: !!q.blend,
  // (under a hand: how often the slide stayed on its line, how often a line was chosen anew, and how many of the
  // hand's steps the line rode along with)
  kept: q.kept || 0,
  anew: q.anew || 0,
  rode: q.rode || 0,
  slipped: !!q.slipped,
  dirFlips: q.dirFlips || 0,
  lastDirFlip: q.lastDirFlip || null,
  off: q.off === undefined ? null : q.off,                        // (the last line kept: how far the carried one was from the pattern's own; -1 if none was found)
  lap: q.lap ? { at: q.lap.at, next: q.lap.next, miss: q.lap.miss } : null,
});
