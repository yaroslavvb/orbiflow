// play-swipe.js — a hand's swipe while Play goes: the slide turns smoothly into the way the hand went, and is then on its own again.
//
//   takeSwipe(q, now)     what the disc says of the swipe (pattern-gestures.js, swipeInfo) is taken into the ride
//   steerLine(q, now)     hyperbolic: the line turns while the hand's motion is still going on. At rest a closed line is
//                         looked for that way (play-resync.js)
//   steerView(q, now)     flat and round: the heading or the axis turns, from frame to frame until it is there
//   judgeSwipe(q, now)    flat and round: does the slide go the way the hand went? For the record of its headings (play-meters.js)
//
// `now` is the frame, as the controller has it (play-controller.js, stepSlide).

import { flowAt } from './play-keep.js';
import { frameAt, inv, ORIGIN } from './hyp.js';
import { computePlayDirDeg } from './play-meters.js';
import { wrapPi } from './gl-math.js';
import { liesLevel } from './chart-kinds.js';
import { turnOf, turnedWay } from './play-view.js';

const STEER_TAU = 65;

/** Is a hand at the picture, or what it did still going on? */
export const handOn = (disc) => !!disc && (disc.hasHand() || disc.moving());

/** The ride follows no swipe any more. */
export const letGoSwipe = (q) => { q.steered = false; q.swipeDir = null; };

/** The swipe that the meter has not judged yet, taken from the ride. */
export function takeActiveSwipe(q) {
  const sw = q.activeSwipe;
  q.measuredSwipeSeq = sw.seq;
  q.activeSwipe = null;
  return sw;
}

/** From one heading to another the shorter way round: da, how far that is, and a, the angle a part f of the way there. */
export function between(from, to, f = 0) {
  const a0 = Math.atan2(from[1], from[0]), a1 = Math.atan2(to[1], to[0]);
  const da = wrapPi(a1 - a0);
  return { a: a0 + da * f, da };
}

export function createPlaySwipe({ deps, meters, view }) {
  const { recordDirFlip, swipeDirDegFor } = meters;
  const follow = (q, sw) => { q.steered = true; q.swipeSeq = sw.seq; q.swipeDir = sw.dir.slice(); q.plan = null; };
  /** Off the way from center to center that a dot had given it (play-onto.js), or off one that has a name, until it is seen where the swipe leads (play-carry.js, dirNow). */
  const leaveWay = (q) => { if (q.kin) Object.assign(q, { kin: null, about: q.kin }); q.over = null; q.named = q.said = undefined; q.isSwiped = true; };

  // Steer Play smoothly into a deliberate trackpad swipe or flick (n-1214-155443) across Disc, Klein,
  // Globe/Stereo/Projdisc/Lambert/Peirce, and Flat/Frieze charts, while preserving Mon 7 Dec keeping for zooms,
  // tiny pre-pinch slides, held positioning drags, and turns.
  function takeSwipe(q, { m, disc, chartKind, isUhp }) {
    const was = disc && typeof disc.swipeInfo === 'function' ? disc.swipeInfo() : null;
    // (on the inverted plane it has slid infinity aside: round it the pattern goes every way at once, and on as it went)
    if (!was || !was.steering || !was.dir || (m.kind === 'E' && view.onInverted())) return;
    // (the hand's way over the screen, and the line's in the picture's frame)
    const sw = m.kind === 'H' ? { ...was, dir: turnedWay(was.dir, -turnOf(deps)) } : was;
    if (sw.seq !== q.measuredSwipeSeq) q.activeSwipe = { seq: sw.seq, dir: sw.dir.slice(), kind: sw.kind };
    if (sw.seq === q.handledSwipeSeq) return;
    if (m.kind === 'H') {
      if (!isUhp && !liesLevel(chartKind) && !q.lead && q.resync && q.why === 'hand') { follow(q, sw); leaveWay(q); q.slipped = false; }
    } else if (m.kind === 'S') {
      follow(q, sw);
      leaveWay(q);
    } else if (m.kind === 'E' && !q.spin && !q.axis) {
      if (!deps.isFrieze(m)) { if (q.t) { follow(q, sw); leaveWay(q); } }
      else if (Math.abs(sw.dir[0]) >= 0.4) {
        q.t = [sw.dir[0] >= 0 ? 1 : -1, 0];
        q.handledSwipeSeq = sw.seq;
        q.plan = null;
      }
    }
  }

  // While a hyperbolic steering swipe or coast is still moving, smoothly turn q.F into swipeDir so Play moves
  // with the hand rather than fighting it or reverting during the 0.3 s filter drain.
  function steerLine(q, { m, disc, isUhp, dt }) {
    if (!(m.kind === 'H' && !isUhp && q.resync && q.steered && q.swipeDir && handOn(disc))) return;
    const { a } = between(q.F ? flowAt(q.F, q.Fi || inv(q.F)) : q.swipeDir, q.swipeDir, 1 - Math.exp(-dt / STEER_TAU));
    q.F = frameAt(ORIGIN, [Math.cos(a), Math.sin(a), 0]);
    q.Fi = inv(q.F);
    // (and off the center or the cusp that it went round, whose `len` is an angle. Until Tue 29 Dec 2026 it went on round the place of the screen where that had been, 0.2 to 0.7 of a unit beside any center of the pattern)
    if (q.orbit || q.horo) Object.assign(q, { orbit: false, p: null, horo: false, X: null, len: 0 });
    q.lap = null;
    q.blend = null;
  }

  // Smoothly steer Spherical and Euclidean Play into a deliberate swipe direction.
  function steerView(q, { m, disc, dt }) {
    if (!(m.kind !== 'H' && q.steered && q.swipeDir)) return;
    const resting = !handOn(disc), f = 1 - Math.exp(-dt / STEER_TAU);
    // (whatever closed after a length, the way of a hand on the plane or on a sheet of the ball does not: len 0)
    if (m.kind === 'S' && q.pan && q.t) { steerHeading(q, f, resting); q.len = 0; }
    else if (m.kind === 'S' && q.axis) steerAxis(q, m, f, resting);
    else if (m.kind === 'E' && !q.spin && q.t) {
      steerHeading(q, f, resting);
      q.len = 0;
      q.viewWas = m.st.view.slice();
    } else letGoSwipe(q);
  }

  const arrived = (q) => { q.handledSwipeSeq = q.swipeSeq; letGoSwipe(q); };

  function steerHeading(q, f, resting) {
    const { a, da } = between(q.t, q.swipeDir, f);
    q.t = [Math.cos(a), Math.sin(a)];
    q.plan = null;
    if (resting && Math.abs(da) < 0.05) {
      q.t = q.swipeDir.slice();
      arrived(q);
    }
  }

  function steerAxis(q, m, f, resting) {
    const tx = -q.swipeDir[1], ty = q.swipeDir[0], tz = 0;
    const ax = q.axis[0], ay = q.axis[1], az = q.axis[2];
    const dot = Math.max(-1, Math.min(1, ax * tx + ay * ty + az * tz));
    const ang = Math.acos(dot);
    let nx, ny, nz;
    if (dot < -0.99) {
      const stepA = Math.PI * f;
      nx = ax * Math.cos(stepA); ny = ay * Math.cos(stepA); nz = Math.sin(stepA);
    } else {
      nx = ax + (tx - ax) * f; ny = ay + (ty - ay) * f; nz = az + (tz - az) * f;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    q.axis = [nx / nl, ny / nl, nz / nl];
    q.len = 2 * Math.PI;
    q.viewWas = m.st.view.slice();
    q.plan = null;
    if (resting && ang < 0.05) {
      q.axis = [tx, ty, 0];
      arrived(q);
    }
  }

  function judgeSwipe(q, { m, disc }) {
    if (!(m.kind !== 'H' && q.activeSwipe && !q.steered && !handOn(disc))) return;
    const sw = takeActiveSwipe(q);
    if (q.spin || (m.kind === 'E' && q.axis)) return;
    recordDirFlip(q, swipeDirDegFor(m, sw.dir), computePlayDirDeg(q, m.kind), 'hand-swipe', { swipeKind: sw.kind });
  }

  return { takeSwipe, steerLine, steerView, judgeSwipe };
}
