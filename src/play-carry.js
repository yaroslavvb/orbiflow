// play-carry.js — whose step is it? Play's own steps go along its line; every other motion of the picture is a hand's, and
// the line rides along with that.
//
//   ownStep(step)   a step of the hyperbolic plane that Play makes itself
//   ride(S)         page-camera.js tells of every step S here, whoever made it
//   carryPlay(q)    a flat or a round slide, asked at each frame how the view was turned since the last
//   leaveView(q, m) and at the end of the frame the view it leaves, to ask that by at the next

import { isHalfPlane } from './plan-pattern.js';
import { apply3 } from './gl-math.js';
import { refoot, tooFar } from './play-keep.js';
import { apply, unitPt, mul } from './hyp.js';

export function createPlayCarry({ deps, state, view }) {
  const { riemannViewOf } = view;
  // (how many steps of the picture Play itself is making just now: its line does not ride along with those; see ride)
  let own = 0;

  const ownStep = (step) => { own++; try { deps.moveStep(step, 0, true); } finally { own--; } };

  /**
   * A step S of the picture has been made (page.js, moveStep tells of every one). While a hand moves the picture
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
    const r = refoot(mul(S, q.F));
    if (!r) return;
    if (tooFar(r.d, q.farWas)) { q.slipped = true; return; }
    q.F = r.F;
    q.Fi = r.Fi;
    q.rode = (q.rode || 0) + 1;
  }

  function carryPlay(q) {
    const m = deps.page.view.m;
    if (m && m.kind === 'E' && q.axis) {
      const W = q.riemannWas;
      const V = riemannViewOf();
      if (!W || !V || W.length !== 9 || V.length !== 9) return;
      let same = true;
      for (let i = 0; i < 9; i++) if (V[i] !== W[i]) { same = false; break; }
      if (same) return;
      const g = mul(V, [W[0], W[3], W[6], W[1], W[4], W[7], W[2], W[5], W[8]]);
      const b = apply3(g, q.axis);
      const n = Math.hypot(b[0], b[1], b[2]);
      if (n > 0.5 && Number.isFinite(n)) q.axis = [b[0] / n, b[1] / n, b[2] / n];
      q.riemannWas = V.slice();
      q.plan = null;
      return;
    }
    const W = q.viewWas;
    const V = m && m.st && m.st.view;
    if (!W || !V || W.length !== 9 || V.length !== 9) return;
    let same = true;
    for (let i = 0; i < 9; i++) if (V[i] !== W[i]) { same = false; break; }
    if (same) return;
    if (m.kind === 'S' && q.axis) {
      const g = mul(V, [W[0], W[3], W[6], W[1], W[4], W[7], W[2], W[5], W[8]]);
      const a = q.axis;
      const b = [
        g[0] * a[0] + g[1] * a[1] + g[2] * a[2],
        g[3] * a[0] + g[4] * a[1] + g[5] * a[2],
        g[6] * a[0] + g[7] * a[1] + g[8] * a[2],
      ];
      const n = Math.hypot(b[0], b[1], b[2]);
      if (n > 0.5 && Number.isFinite(n)) q.axis = [b[0] / n, b[1] / n, b[2] / n];
    } else if (m.kind === 'E' && q.orbit && q.orbitAt) {
      const dt = W[0] * W[4] - W[1] * W[3];
      if (Math.abs(dt) > 1e-12) {
        const ox = ((W[4] * (q.orbitAt[0] - W[2]) - W[1] * (q.orbitAt[1] - W[5])) / dt);
        const oy = ((-W[3] * (q.orbitAt[0] - W[2]) + W[0] * (q.orbitAt[1] - W[5])) / dt);
        q.orbitAt = [V[0] * ox + V[1] * oy + V[2], V[3] * ox + V[4] * oy + V[5], 1];
        q.plan = null;
      }
    } else if (m.kind === 'E' && q.t && !q.pan && !q.spin) {
      const da = Math.atan2(V[3], V[0]) - Math.atan2(W[3], W[0]);
      if (Math.abs(da) > 1e-12) {
        const c = Math.cos(da);
        const s = Math.sin(da);
        q.t = [c * q.t[0] - s * q.t[1], s * q.t[0] + c * q.t[1]];
      }
    }
  }

  function leaveView(q, m) {
    if (m.kind === 'E' && q.axis) {
      const rv = riemannViewOf();
      if (rv) q.riemannWas = rv.slice();
    }
    if (q.axis || q.orbitAt || (q.t && !q.pan)) q.viewWas = m.st.view.slice();
  }

  return { ownStep, ride, carryPlay, leaveView };
}
