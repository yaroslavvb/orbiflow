// play-carry.js — whose step is it? Play's own steps go along its line; every other motion of the picture is a hand's, and
// the line rides along with that.
//
//   ownStep(step)   a step of the hyperbolic plane that Play makes itself. → whether the page has let the picture move
//   ride(S)         page-camera.js tells of every step S here, whoever made it
//   reframe(S)      and that the picture is told in another frame from now on, which no hand and no Play has moved
//   carryTurn(M)    and of every motion M of any surface: a turn that was tapped goes on about its own mark
//   carryPlay(q)    a flat or a round slide, asked at each frame how the view was turned since the last
//   leaveView(q, m) and at the end of the frame the view it leaves, to ask that by at the next; and the path says where it goes: dirNow

import { isHalfPlane } from './plan-pattern.js';
import { isOfTubes } from './chart-kinds.js';
import { stripPlayLine } from './band-line.js';
import { apply3, transpose3 } from './gl-math.js';
import { refoot, tooFar } from './play-keep.js';
import { apart, numberOf } from './play-ball.js';
import { computePlayDirDeg } from './play-meters.js';
import { isAngled, turnOf } from './play-view.js';
import { sheetOf } from './sphere-chart.js';
import { rideAlong } from './play-blend.js';
import { lapInFrame } from './play-laps.js';
import { leadInFrame } from './play-lead.js';
import { wayFrom } from './play-told.js';
import { apply, inv, unitPt, mul } from './hyp.js';

/** Is the view V another than W, the one that Play left? */
function turned(W, V) {
  if (!W || !V || W.length !== 9 || V.length !== 9) return false;
  for (let i = 0; i < 9; i++) if (V[i] !== W[i]) return true;
  return false;
}

/** An axis of the globe as it is seen once the globe has been turned from the view W to V. */
function axisWith(axis, W, V) {
  const b = apply3(mul(V, transpose3(W)), axis), n = Math.hypot(b[0], b[1], b[2]);
  return n > 0.5 && Number.isFinite(n) ? [b[0] / n, b[1] / n, b[2] / n] : axis;
}

export function createPlayCarry({ deps, state, view, isOnChosen }) {
  const { riemannViewOf } = view;
  // (how many steps of the picture Play itself is making just now: its line does not ride along with those; see ride)
  let own = 0;

  function ownStep(step) {
    const before = deps.page.view.gone;
    own++;
    try { deps.moveStep(step, 0, true); } finally { own--; }
    deps.resetHome();
    return deps.page.view.gone !== before;
  }

  /**
   * A step S of the picture has been made (page-camera.js, moveStep tells of every one). While a hand moves the picture
   * under a slide that goes on, in the disc or in Klein's disc, the slide's line rides along with the picture, as
   * what Cut would do and the names in the picture do: the slide is then still on the same closed line of the
   * pattern when the hand lets go (play-keep.js; his note of Mon 7 Dec 2026, 19:46). Play's own steps carry nothing:
   * they are along the line. In the half-plane the line stays where it is on the screen: there the slide is the
   * chart's own zoom.
   * The line rides only as far as a slide stays on a line (tooFar). A step that would carry it further is not
   * ridden, nor is any after it while this hand is at work: the line has slipped, it stays where it is on the
   * screen, and a line is chosen anew once the hand has let go. Far from its line the picture would whirl.
   * A surface with no closed line to its name (len 0: the slide goes level through the middle) is as it was: its
   * line stays where it is on the screen, and one is looked for again when the hand lets go.
   */
  function ride(S) {
    const q = state.play;
    if (own && q?.measuring) q.motionStep = S;
    if (own && q?.kind === 'go') q.lastS = S;
    if (own || !q || q.kind !== 'go' || q.lead || q.why !== 'hand' || q.steered || !S) return;
    const m = deps.page.view.m;
    if (!m || m.kind !== 'H') return;
    if (q.horo && q.X) {
      const nx = apply(S, q.X), r = Math.hypot(nx[0], nx[1]);
      if (r > 1e-12 && Number.isFinite(r)) q.X = [nx[0], nx[1], r];
      return;
    }
    if (q.orbit && q.p) {
      const np = unitPt(apply(S, q.p));
      if (np.every(Number.isFinite)) q.p = np;
      return;
    }
    if (!q.F || !(q.len > 0) || q.slipped || isHalfPlane(deps.page.view.chartKind)) return;
    // (named from the foot of the middle at each step: a long slide along the line, two fingers going on and on,
    // would otherwise take the frame's own point far off, where a step along the line loses its digits)
    const r = isOfTubes(deps.page.view.chartKind) ? stripPlayLine(q.F) : refoot(mul(S, q.F));
    if (!r) return;
    if (tooFar(r.d, q.farWas)) { q.slipped = true; return; }
    q.F = r.F;
    q.Fi = r.Fi;
    q.rode = (q.rode || 0) + 1;
  }

  /**
   * The picture has gone by the motion M, whoever made it. A turn that a tap has begun goes on about its own mark, wherever that is now; its own steps leave the mark where it is. (A zoom about a place slides the plane, and turns the
   * ball, so that this stays under the hand, and where a mark is tapped twice it comes in the middle of that turn: two-taps.js. Until Mon 28 Dec 2026 the turn went on about where the mark had been on the screen.)
   */
  function carryTurn(M) {
    const q = state.play;
    // (on a tube's ring it is the ring that turns, about its own middle: play-step.js)
    if (!q || q.kind === 'go' || view.onTubeRing()) return;
    if (q.kind === 'round') {
      const x = apply(M, q.X), r = Math.hypot(x[0], x[1]);
      if (r > 1e-12 && Number.isFinite(r)) q.X = [x[0], x[1], r];
      return;
    }
    const { kind } = deps.page.view.m, p = kind === 'E' ? apply(M, [q.p[0], q.p[1], 1]).slice(0, 2) : kind === 'S' ? apply3(M, q.p) : unitPt(apply(M, q.p));
    if (p.every(Number.isFinite)) q.p = p;
  }

  /**
   * The picture is told in another frame (page-camera.js, applyDeepShift: S from the old one to the new), as at each step of a zoom past 16 times and where its pane has changed. It is the same picture, and what Play goes along or about, and
   * where its lap set out, are told in the new frame like it. Until Sun 27 Dec 2026 they stood in the old one: Play left its line there, and no lap closed.
   */
  function reframe(S) {
    const q = state.play, m = deps.page.view.m;
    if (state.told && S && m?.kind === 'H') state.told = { ...state.told, way: wayFrom(state.told.way, S) };
    if (!q || !S || m?.kind !== 'H') return;
    // (what is left of the motion before, and the last step, are motions told in it)
    const Si = inv(S), was = q.coast;
    if (q.lastS) q.lastS = mul(S, mul(q.lastS, Si));
    if (was) q.coast = (t) => mul(S, mul(was(t), Si));
    if (q.lead) { leadInFrame(q, S); return; }
    if (q.X) { const x = apply(S, q.X), r = Math.hypot(x[0], x[1]); if (r > 1e-12 && Number.isFinite(r)) q.X = [x[0], x[1], r]; }
    if (q.p) { const p = unitPt(apply(S, q.p)); if (p.every(Number.isFinite)) q.p = p; }
    if (q.F) { const r = refoot(mul(S, q.F)); if (r) { q.F = r.F; q.Fi = r.Fi; } }
    if (q.over?.to) { const { to, coast } = q.over; q.over = { ...q.over, to: mul(S, to), coast: coast && mul(S, mul(coast, Si)), own: null, gone: 0 }; }
    if (q.blend) rideAlong(q.blend, S);
    if (q.lap) lapInFrame(q.lap, S);
    q.anchor = null;
    q.plan = null;
  }

  function carryPlay(q) {
    const m = deps.page.view.m;
    if (m && m.kind === 'E' && q.axis) {
      const W = q.riemannWas, V = riemannViewOf();
      if (!turned(W, V)) return;
      q.axis = axisWith(q.axis, W, V);
      q.riemannWas = V.slice();
      q.plan = null;
      return;
    }
    const W = q.viewWas, V = m && m.st && m.st.view;
    if (!turned(W, V)) return;
    // (and a ball that he moves is his to place: it is led over to its way no farther)
    if (m.kind === 'S' && q.axis) {
      q.axis = axisWith(q.axis, W, V); q.over = null;
      if (state.chosen.dir === 'spin') q.named = undefined;                  // (it goes on about the same axis of the ball, his word of 14 Dec 2026, and that may be the middle's no more)
    } else if (m.kind === 'E' && q.orbit && q.orbitAt) {
      const dt = W[0] * W[4] - W[1] * W[3];
      if (Math.abs(dt) > 1e-12) {
        const ox = ((W[4] * (q.orbitAt[0] - W[2]) - W[1] * (q.orbitAt[1] - W[5])) / dt);
        const oy = ((-W[3] * (q.orbitAt[0] - W[2]) + W[0] * (q.orbitAt[1] - W[5])) / dt);
        q.orbitAt = [V[0] * ox + V[1] * oy + V[2], V[3] * ox + V[4] * oy + V[5], 1];
        q.plan = null;
      }
    } else if (m.kind === 'E' && q.t && !q.pan && !q.spin) {
      // (a strip goes along its own line, and that comes to lie level again: strip-level.js)
      if (deps.isFrieze(m)) { q.t = [q.t[0] < 0 ? -1 : 1, 0]; return; }
      const da = Math.atan2(V[3], V[0]) - Math.atan2(W[3], W[0]);
      if (Math.abs(da) > 1e-12) {
        const c = Math.cos(da), s = Math.sin(da);
        q.t = [c * q.t[0] - s * q.t[1], s * q.t[0] + c * q.t[1]];
      }
    }
  }

  /**
   * The path's angle while Play goes along q on the disc or on a plane: what it was for as long as Play goes the way that it went when it was told, and where Play goes now once a hand has turned the picture, or a swipe that way. The card lights its dot by it, and the address says it:
   * until Wed 30 Dec 2026 both had the angle of before, and opened again, or stopped and set going, the picture went another way. (On a ball they say it since the day before.) What counts is how far the heading has turned, for an angle means the closed line that runs nearest to it;
   * once it has turned the number goes with it, also while the picture still runs on from a swipe. A dot's number stands for the way that the picture is led over to: a hand may end that half way, and then Play goes on another one.
   * (On Riemann's sphere the angle is that of a line of the plane, which a hand on the ball leaves as it is)
   */
  function pathNow(q, m, { dir, rate }) {
    // (on the band and in the half-plane an angle is the chart's own, and no number of the path's goes with Play. But where a cusp on its way has bent it off a way with a name that one has to go out there too, and then it is the angle that is said)
    if (dir === null || (!isAngled(deps, m) && typeof state.chosen.dir !== 'string') || q.axis || q.lead || q.blend) return dir;
    const to = q.over?.to, way = computePlayDirDeg(to ? { kind: 'go', F: to, Fi: inv(to) } : q, m.kind), now = way === null ? null : way + (m.kind === 'H' ? (turnOf(deps) * 180) / Math.PI : 0) + (rate < 0 ? 180 : 0);
    if (typeof dir === 'number') q.heads ??= now; else q.heads = false;
    if (now === null || q.over || (q.heads !== false && apart(now, q.heads) <= 0.75)) return dir;
    q.heads = false;
    return Math.round((now + 720) % 360) % 360;
  }
  /** The same on a ball, whose ways lead from center to center (play-ball.js). */
  const ballPathNow = (q, path) => (path.dir !== null && !q.over ? numberOf(q, path, q.pan ? sheetOf(deps.getSphereChart()) : null) : path.dir);

  /**
   * What the path says of the way that Play goes. It has the name that he chose in the list for as long as Play goes along that way of the surface: along any copy of it, for a hand may turn the picture, slide it or bring a nearer copy, and either way round. Else it has the angle, like
   * the path of a dot. Until Thu 31 Dec 2026 a name stayed whatever a swipe had done: ∗642 round ∗6, 532 round P5 and oo along o₁ all went on at −56 degrees after one, with the old name lit in the list and in the address, and an older page and Orbiflow Mini went by that.
   * And Left and Right of a strip change places as a swipe turns it about.
   */
  function dirNow(q, m) {
    const { path, chosen } = state;
    if (typeof chosen.dir === 'string') {
      // (while a swipe still turns it into its way it is on none)
      if (q.named === undefined && !(q.steered || q.blend || q.lead)) q.named = isOnChosen(q) ? chosen.dir : null;
      if (/^c?cw$/.test(q.named) && q.t && deps.isFrieze(m)) q.named = q.t[0] > 0 === path.rate > 0 ? 'cw' : 'ccw';
      if (q.named) return q.named;
    }
    return m.kind === 'S' ? ballPathNow(q, path) : pathNow(q, m, path);
  }

  function leaveView(q, m) {
    // (a dot that has just been pressed has yet to be taken: while a hand is at the picture, or what that threw runs on)
    const { path } = state, dir = q.resync && !q.steered ? path.dir : dirNow(q, m);
    if (dir !== path.dir) state.path = { ...path, dir };
    if (m.kind === 'E' && q.axis) {
      const rv = riemannViewOf();
      if (rv) q.riemannWas = rv.slice();
    }
    if (q.axis || q.orbitAt || (q.t && !q.pan)) q.viewWas = m.st.view.slice();
  }

  return { ownStep, ride, carryTurn, reframe, carryPlay, leaveView };
}
