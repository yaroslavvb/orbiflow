// play-stop.js — Play stops: the picture is settled, and which way it went and along what is kept for the next press.
//
//   stopPlay()           the ride ends, or the wait for it. Outside a frame the repaint is left for the next one (deps.deferStop)
//   flushPendingStop()   what a stop left is done now: before the next frame, and before anything else that Play does
//   clearPlay()          Play is put down and nothing is told: for a move of the page, which takes it up again after that (page-places.js), or for another surface
//   lineOn(q, m)         the line of the slide q, for the next one that sets out from where the picture stands: { dir, viewKey, at, line }, as play-state.js has lastStoppedLine; null: it has yet to take one
//   tellAddress()        the address is written once a frame has time for it
//   stillPicture(but)    whatever else moved the picture, a throw or a glide, has done with it: Play sets out, or takes another way. but: 'zoom', that goes on

import { inv } from './hyp.js';
import { scale3 } from './gl-math.js';
import { encode } from './model.js';
import { pathMeant, slideOf } from './play-state.js';
import { computePlayDirDeg } from './play-meters.js';
import { rideLine } from './play-ride.js';
import { standNow } from './play-ball.js';

export function createPlayStop({ deps, state, view, meters, carryPlay, syncGo }) {
  const { playViewKey, playPoseSig, standsAt } = view;
  const repaint = () => { deps.refreshPreview(); deps.fluidMarkDirty(); deps.markDirty2(); };
  const tellAddress = () => { if (deps.deferAddress) deps.deferAddress(); else deps.address(); };

  /** (A zoom goes on under a turn that is tapped: the mark may be tapped again in the middle of one) */
  function stillPicture(but = null) {
    deps.clearGlide();
    deps.unslide();
    deps.getDisc()?.stop(but);
  }

  function flushPendingStop() {
    const fn = state.pendingStop;
    state.pendingStop = null;
    if (fn) fn();
  }

  function stopPlay() {
    flushPendingStop();
    // (a slide that waits stops as one that goes does: its line is kept for the next press)
    if (state.held) { state.play = state.held.q; state.held = null; if (!state.play) { syncGo(); tellAddress(); return; } }
    if (!state.play) return;
    const q = state.play;
    meters.finishMotion(q);
    const m = deps.page.view.m;
    state.play = null;
    // (what a hand has done to the picture since the last frame, its line has yet to go along with)
    if (m && q.kind === 'go' && !q.pan) carryPlay(q);
    if (m && m.kind === 'E' && m.euclid) deps.fenceFlat();
    // (the picture is settled before the line is kept: it is then told from the tile under its middle, other numbers
    // for the same picture, and those are the numbers it rests with)
    deps.settleAll();
    keepForNext(q, m);
    syncGo();
    if (!deps.page.hand.inTick && deps.deferStop) {
      state.pendingStop = () => { deps.panePush(false); repaint(); tellAddress(); };
      deps.markDirty2();
      deps.request();
      return;
    }
    if (!deps.page.hand.inTick) deps.panePush(false);
    repaint();
    deps.request();
    tellAddress();
  }

  function keepForNext(q, m) {
    state.lastStoppedLine = null;
    if (q.kind !== 'go' || !m) return;
    const liveDir = computePlayDirDeg(q, m.kind), viewKey = playViewKey(m);
    state.lastPlayHeading = {
      viewKey,
      viewSigAtStop: playPoseSig(m),
      dirDeg: liveDir !== null ? liveDir : (q.dirDeg ?? null),
      hadDrag: !!q.hadDrag,
    };
    keepWay(q, m);
    state.lastStoppedLine = lineOn(q, m);
  }

  function lineOn(q, m) {
    if (q.kind !== 'go' || q.resync || q.blend || (q.steered && m.kind !== 'E')) return null;
    // (the line is one of the screen's: it holds for as long as the picture has not moved. His note of Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction". Until Wed 30 Dec 2026 it was kept on the hyperbolic plane alone, and only
    // where no hand had moved the picture under Play: after a drag a stop and a start took the nearest line, and after a swipe over a wallpaper the picture went back to the way of before)
    // (on a plane it is still turning into the way of a swipe, and goes straight that way then)
    const F = q.lead?.prev || q.F, line = { ...rideLine(q), ...(q.steered ? { t: q.swipeDir.slice(), len: 0 } : null), ...(F ? { F: F.slice(), Fi: inv(F) } : null), legs: null };
    return { dir: pathMeant(state).dir, viewKey: playViewKey(m), at: standsAt(m), line: q.legs && !q.legs.list ? view.freeFar(line) : line };
  }

  /**
   * On a ball the path's angle may mean another way by now than the one that it was on: while it is still led over to that, and where a way from center to center has come to lie within a degree of the point of the compass by which it went straight. One that a hand has turned aside
   * goes by that angle from there, as in a link (play-way-angle.js). It is kept with how the ball stood in the last picture of Play: another view may have been taken before Play is put down, and Lee's triangle has the ball stand otherwise. What Play does on a map
   * of the ball changes nothing of it: he comes back to the globe, and that goes on as it went.
   */
  function keepWay(q, m) {
    if (m.kind !== 'S' || q.pan) return;
    const { dir, rate } = pathMeant(state), isIts = typeof dir === 'number' && !q.resync && q.at === encode(m) && (q.over || Math.abs(q.axis[2]) < 1e-3);
    state.stoppedWay = isIts ? { dir, at: standNow(m, q.viewWas), line: { ...rideLine(q), axis: scale3(q.axis, Math.sign(rate)), legs: null } } : null;
  }

  function clearPlay() {
    const q = slideOf(state), m = deps.page.view.m;
    if (q && m) keepWay(q, m);
    Object.assign(state, { pendingStop: null, play: null, held: null, lastStoppedLine: null });
  }

  return { stopPlay, flushPendingStop, clearPlay, lineOn, tellAddress, stillPicture };
}
