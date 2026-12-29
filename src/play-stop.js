// play-stop.js — Play stops: the picture is settled, and which way it went and along what is kept for the next press.
//
//   stopPlay()           the ride ends, or the wait for it. Outside a frame the repaint is left for the next one (deps.deferStop)
//   flushPendingStop()   what a stop left is done now: before the next frame, and before anything else that Play does

import { inv } from './hyp.js';
import { scale3 } from './gl-math.js';
import { computePlayDirDeg } from './play-meters.js';
import { rideLine } from './play-ride.js';

export function createPlayStop({ deps, state, view, meters, syncGo }) {
  const { playViewKey, playPoseSig } = view;
  const repaint = () => { deps.refreshPreview(); deps.fluidMarkDirty(); deps.markDirty2(); };
  const writeAddress = () => { if (deps.deferAddress) deps.deferAddress(); else deps.address(); };

  function flushPendingStop() {
    const fn = state.pendingStop;
    state.pendingStop = null;
    if (fn) fn();
  }

  function stopPlay() {
    flushPendingStop();
    // (a slide that waits stops as one that goes does: its line is kept for the next press)
    if (state.held) { state.play = state.held.q; state.held = null; if (!state.play) { syncGo(); writeAddress(); return; } }
    if (!state.play) return;
    const q = state.play;
    meters.finishMotion(q);
    const m = deps.page.view.m;
    state.play = null;
    if (m && m.kind === 'E' && m.euclid) deps.fenceFlat();
    // (the picture is settled before the line is kept: it is then told from the tile under its middle, other numbers
    // for the same picture, and those are the numbers it rests with)
    deps.settleAll();
    keepForNext(q, m);
    syncGo();
    if (!deps.page.hand.inTick && deps.deferStop) {
      state.pendingStop = () => { deps.panePush(false); repaint(); writeAddress(); };
      deps.markDirty2();
      deps.request();
      return;
    }
    if (!deps.page.hand.inTick) deps.panePush(false);
    repaint();
    deps.request();
    writeAddress();
  }

  function keepForNext(q, m) {
    state.lastStoppedLine = state.stoppedWay = null;
    if (q.kind !== 'go' || !m) return;
    const liveDir = computePlayDirDeg(q, m.kind), viewKey = playViewKey(m);
    state.lastPlayHeading = {
      viewKey,
      viewSigAtStop: playPoseSig(m),
      dirDeg: liveDir !== null ? liveDir : (q.dirDeg ?? null),
      hadDrag: !!q.hadDrag,
    };
    // (where the ball is still led over another way may be nearer to the path's angle by now. One that a hand has turned aside is off its way, and is led back by the next press: play-ball.js)
    const { dir, rate } = state.path;
    if (q.kin && !q.resync && (q.over || Math.abs(q.axis[2]) < 1e-3)) state.stoppedWay = { dir, at: `${viewKey}|${playPoseSig(m)}`, line: { ...rideLine(q), axis: scale3(q.axis, Math.sign(rate)), legs: null } };
    if (m.kind !== 'H' || !q.F || q.hadDrag) return;
    // (the line is one of the screen's: it holds for as long as the picture has not moved. What says so is the
    // page's record of the picture's motion, which only a motion changes. Until Wed 9 Dec 2026 it was the
    // picture's own numbers, root and view, read before the stop settled them: on 433 every stop told the
    // picture from another tile, the line was let go, and the next press looked for a line anew. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".)
    const F = q.lead?.prev || q.F;
    state.lastStoppedLine = {
      dir: state.path.dir,
      viewKey,
      gone: deps.page.view.gone.slice(),
      F: F.slice(),
      Fi: inv(F),
      len: q.len || 0,
      genLen: q.genLen || 0,
      lockKind: q.lockKind || null,
    };
  }

  return { stopPlay, flushPendingStop };
}
