// play-set-path.js — Play is given another path (play-path.js), at rest or while it goes: setPath, getPath; or the angle that it goes by once more, aimAgain; or, with the view brought home, the one that he chose, asChosen.

import { isHalfPlane } from './plan-pattern.js';
import { exactRate, normPath, pathCan } from './play-path.js';
import { reversed } from './play-keep.js';
import { inv } from './hyp.js';
import { computePlayDirDeg } from './play-meters.js';
import { letGoSwipe, takeActiveSwipe } from './play-swipe.js';
import { goingSlide, isLedOff, slideOf } from './play-state.js';

export function createSetPath({ deps, state, view, pathCtx, seen, lineOfPress, lineBack, leadsPast, lapFrom, flushPendingStop, stillPicture, syncGo }) {
  const getPath = () => ({ ...view.pathHere() });

  /** A hyperbolic line turned round: the same line, gone along the other way. → { F, Fi } */
  const turnedRound = (line) => reversed(line.F, line.Fi || inv(line.F));

  /** Set Play's path. A slide that goes on takes it at once: its pace now, its line when the picture is at rest. */
  function setPath(p, quiet = false) {
    const next = normPath(p); view.pathHere();
    state.told = p?.way ? { way: p.way, isItself: !!p.isItself } : null;
    // (an address tells an angle too, and that means the line which lies there: a link goes where it went. A pace hands back the angle that is there. But `quiet` it is an address in any case, and one that has the very angle to which a swipe has led Play off a way means that angle, and no way of the surface of before)
    const { chosen } = state, isNew = next.dir !== state.path.dir || (quiet && isLedOff(state)), byName = typeof next.dir === 'string' || !!p?.byName || (!isNew && chosen.byName);
    state.chosen = isNew ? { dir: next.dir, isPressed: !quiet, byName } : { ...chosen, byName };
    state.isPressed = !quiet && (isNew || state.isPressed);
    if (next.rate === state.path.rate && next.dir === state.path.dir) return false;
    // (what of a path changes the line itself: its sense, where the picture can be turned round, and the selected
    // direction/trajectory. A pace alone is the same line gone along faster or slower.)
    const can = pathCan(pathCtx(false));
    const prevRate = state.path.rate;
    const turned = (can.reverse || (deps.page.view.m?.kind === 'H' && isHalfPlane(deps.page.view.chartKind) && next.dir !== null)) && (next.rate < 0) !== (prevRate < 0);
    const aimed = can.dir && next.dir !== state.path.dir;
    state.path = next;
    // The line of a stop is kept: a hyperbolic one turned round where the path now goes the other way.
    // Until Wed 9 Dec 2026 any change of the path let it go, and so did every pace but the page's own (goOn): at
    // four times, or after the pace's slider had been touched, 433 set out another way at each press. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".
    flushPendingStop();
    if (aimed) state.lastStoppedLine = null;
    else if (state.lastStoppedLine && turned) { const { line } = state.lastStoppedLine; state.lastStoppedLine = line.F ? { ...state.lastStoppedLine, line: { ...line, ...turnedRound(line) } } : null; }
    // (a heading the visitor has changed himself is no flip for the record of Play's headings)
    if (state.lastPlayHeading && (turned || aimed)) state.lastPlayHeading.dirDeg = null;
    const q = slideOf(state);                                                // (a slide that waits takes it too)
    if (q) {
      if (!q.customV) {
        if (seen()) q.v = view.goSpeed(q);
        else if (Math.abs(exactRate(prevRate)) > 0 && q.v > 0) q.v = q.v * (Math.abs(exactRate(next.rate)) / Math.abs(exactRate(prevRate)));
      }
      goAlong(q, deps.page.view.m, turned, aimed);
      if (turned) view.forgetLegs(q);
    }
    syncGo();
    // (while Play goes the address waits until the hand has changed nothing for a moment, as it does under every other slider: page-url.js, touch. Until Fri 1 Jan 2027 each step of the pace's slider wrote one, 106 in three seconds of Play. WebKit takes a hundred in ten seconds and refuses the rest, so the bar stayed at a pace that the slider had gone past)
    if (!quiet) { (q && deps.touchAddress ? deps.touchAddress : deps.address)(); deps.request(); }
    return true;
  }

  /** The slide q goes on along what it was on, turned round if the path has turned about; or it takes its line again. */
  function goAlong(q, m, turned, aimed) {
    // (another pace is no other line: whatever a hand or a swipe has made of it, and while the picture is still led over to it. Until Wed 9 Dec 2026 a hyperbolic slide looked for its line anew at every change, which on 433 was another one as soon as a stop had told the picture
    // from another tile; and until Wed 30 Dec 2026 one of a plane did, and one round a point: after a swipe over 442 it turned from 62 degrees to 45 at another pace, and a dot that had just been pressed led no picture over any more)
    if (!turned && !aimed) { q.plan = null; return; }
    if (m && m.kind === 'H' && q.F && q.len > 0 && !q.lead && !q.blend && !q.resync && !aimed) {
      Object.assign(q, turnedRound(q), { over: null });
      q.dirDeg = computePlayDirDeg(q, m.kind);
      lapFrom(q);
    } else if (m && m.kind === 'H' && (q.horo || q.orbit) && turned && !aimed && !q.resync) {
      q.sense = -(q.sense || 1);
      q.plan = null;
      q.anchor = null;
      q.dirDeg = computePlayDirDeg(q, m.kind);
      if (q.horo && q.len > 0) lapFrom(q);
    } else if (m && m.kind === 'E' && (q.spin || q.orbit) && turned && !aimed && !q.resync) {
      q.sense = -(q.sense || 1);
      if (q.axis) q.axis = q.axis.map((v) => -v + 0);
      q.plan = null;
    } else if (m && m.kind === 'S' && q.axis && !aimed) {
      // (a ball goes back along the very circle; until Tue 29 Dec 2026 it took one through its middle anew here, at another pace too, and left the one that a hand had turned with it)
      q.axis = q.axis.map((v) => -v + 0);
      q.dirDeg = computePlayDirDeg(q, m.kind);
      q.plan = null;
    } else {
      if (aimed) {
        q.lead = null;
        q.blend = null;
        q.coast = null;
        // (a picture that a flick has thrown runs on no farther, as where Play sets out: the way is taken from where he saw it. Nor does Play turn into the way of that flick any more, or is judged by it. Until Wed 30 Dec 2026 a dot that was pressed meanwhile was let go of for that way on the planes
        // and on a ball, and on the disc the picture ran on from the line)
        if (!deps.getDisc()?.hasHand()) stillPicture();
        if (q.activeSwipe) takeActiveSwipe(q);
        letGoSwipe(q);
        q.slipped = false;
        q.plan = null;
      }
      q.lap = null;
      q.anchor = null;
      q.resync = true;
      q.why = 'path';                                                        // (the line as the path now has it, whichever way the slide was going)
    }
  }

  /**
   * The dot of the dial that Play goes by is pressed again. A ball that a hand has moved aside is led back to its way then (play-ball.js); and one that went straight by a point of the compass takes the way from center to center that lies there by now, whose larger dot was
   * meant: they have one number. So it does where it had stopped. And so is the disc and a plane (play-onto.js), also by the number of an address, which means the line that lies there or straight on: pressed, the dot means the way from center to center. Any other picture is on its line.
   */
  function aimAgain() {
    const q = goingSlide(state), m = deps.page.view.m;
    // (the dot that is lit since a swipe has led Play off a way with a name is one that he chooses now, with the pace of a dot; on a page that was opened at the address of that too)
    if (state.chosen.byName && typeof state.path.dir === 'number') state.chosen = { dir: state.path.dir, isPressed: true, byName: false };
    if (m?.kind === 'H' || m?.kind === 'E') {
      if (q && (q.resync || q.over || q.steered)) return;
      const was = q ?? view.lineStopped(m), back = was && lineBack(m, was);
      if (back && q) { Object.assign(q, { over: back.over, legs: null, plan: null, anchor: null }); deps.request(); } else if (back) state.lastStoppedLine.line = back;
      else if (!was || leadsPast(m, was)) pressAgain(q, m);
      return;
    }
    if (!q && m?.kind === 'S') { if (!state.stoppedWay?.line.kin) state.stoppedWay = null; state.lastStoppedLine = null; }
    if (!q || q.resync || q.over || m?.kind !== 'S' || (q.kin && Math.abs(q.axis[2]) < 1e-3)) return;
    goAlong(q, m, false, true);
    deps.request();
  }

  /** The path's angle is a dot of the dial from now on, pressed as if for the first time: at rest for the slide that sets out next. */
  function pressAgain(q, m) {
    Object.assign(state, { chosen: { dir: state.path.dir, isPressed: true, byName: false }, isPressed: true });
    if (!q) state.lastStoppedLine = null;
    else if (lineOfPress()) { goAlong(q, m, false, true); deps.request(); } else state.isPressed = false;
  }

  /**
   * Reload has brought the view home, or a place of its list to the middle (page-places.js): from there Play goes by the angle that he chose, a way from center to center, say, and not by what a hand had made of it. A dot that he pressed leads the picture over from there as it did when it was
   * pressed: its number alone means a line that lies near the middle, and at home on 237 that is none for eight of its twenty dots.
   */
  function asChosen() { const { dir, isPressed } = state.chosen; state.path = { ...state.path, dir }; state.isPressed = isPressed; }

  return { getPath, setPath, aimAgain, asChosen };
}
