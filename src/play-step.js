// play-step.js — one step along the ride's line, in the geometry the surface has.

import { PLAY_RISE_MS, slideTime } from './play.js';
import { rodrigues } from './gl-math.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { lockModelToLine } from './play-line.js';
import { slideRound, turnAbout, mul, tx, inv, matDiff, TAU } from './hyp.js';
import { tidyHigh } from './tree.js';
import { refreshView } from './model.js';
import { ROSETTE_CELL } from './euclidean.js';

/** Pair of S^2 unit vectors (from, to) such that stepRiemannView(R, from, to) = rodrigues(axis, by) * R. */
export function riemannAxisStep(axis, by) {
  if (!axis || !Number.isFinite(by) || Math.abs(by) < 1e-12) return null;
  const al = Math.hypot(axis[0], axis[1], axis[2]);
  if (!(al > 1e-9)) return null;
  const ux = axis[0] / al, uy = axis[1] / al, uz = axis[2] / al;
  let rx = 0, ry = 0, rz = 1;
  if (Math.abs(uz) >= 0.9) { rx = 1; ry = 0; rz = 0; }
  let e1x = ry * uz - rz * uy, e1y = rz * ux - rx * uz, e1z = rx * uy - ry * ux;
  const e1l = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= e1l; e1y /= e1l; e1z /= e1l;
  const e2x = uy * e1z - uz * e1y, e2y = uz * e1x - ux * e1z, e2z = ux * e1y - uy * e1x;
  const c = Math.cos(by), s = Math.sin(by);
  return {
    from: [e1x, e1y, e1z],
    to: [c * e1x + s * e2x, c * e1y + s * e2y, c * e1z + s * e2z],
  };
}

export function createPlayStep({ deps, state, view, ownStep, syncPaneRebase }) {
  const { inRing, ringKappaNow } = view;
  // A line's steps depend on the heading and distance alone. Use the loop's spare
  // time after the first tick to lay out the rest of the acceleration and the one
  // step repeated at speed. A new line always replaces its frame, axis or vector.
  // Store no image or absolute pose: the hand and the live print still go first.
  function preparedStep(q, m, by, ring, rk) {
    if (!deps.deferPlay || q.coast || q.resync || q.blend || q.blocked) return null;
    const plan = q.plan;
    const sense = q.sense || 1;
    if (plan && plan.m === m && plan.F === q.F && plan.Fi === q.Fi && plan.t === q.t && plan.axis === q.axis &&
        plan.spin === q.spin && plan.pan === q.pan && plan.horo === !!q.horo && plan.X === q.X &&
        plan.orbit === !!q.orbit && plan.p === q.p && plan.orbitAt === q.orbitAt && plan.sense === sense &&
        plan.ring === ring && (!ring || plan.rk === rk) && plan.dt === q.lastMs && plan.v === q.v) {
      const step = plan.steps.get(by);
      if (step) { q.prepared++; return step; }
    }
    if (!q.preparing) {
      q.preparing = true;
      deps.deferPlay(() => {
        q.preparing = false;
        if (state.play !== q || m !== deps.page.view.m || q.coast || q.resync || q.blend || q.lead || q.blocked) return;
        const { F, Fi, t, axis, spin, pan, horo, X, orbit, p, orbitAt, lastMs: dt, v } = q;
        const steps = new Map(), ring = inRing(), curRk = ring ? ringKappaNow() : 0;
        const add = (ms) => {
          const d = (v * ms) / 1000;
          if (m.kind === 'H') {
            const S = horo && X ? slideRound(X, sense * d) : orbit && p ? turnAbout(p, sense * d) : mul(F, mul(tx(d), Fi));
            steps.set(d, { S, psu: so21StepToPSU(S) });
          } else if (m.kind === 'S' && !pan) {
            steps.set(d, { rotation: rodrigues(axis[0] * d, axis[1] * d, axis[2] * d) });
          } else if (m.kind === 'E' && axis) {
            steps.set(d, { riemann: riemannAxisStep(axis, d) });
          } else if (spin || (orbit && orbitAt)) steps.set(d, { rotation: [Math.cos(sense * d), Math.sin(sense * d)] });
          else steps.set(d, { to: ring ? [(t[0] * d) / curRk, 0] : [t[0] * d, t[1] * d] });
        };
        // Bound the preparation even for a synthetic clock with tiny intervals.
        for (let r = q.rise, i = 0; r < PLAY_RISE_MS && i < 80; r += dt, i++) add(slideTime(r + dt) - slideTime(r));
        add(dt);
        q.plan = { m, F, Fi, t, axis, spin, pan, horo: !!horo, X, orbit: !!orbit, p, orbitAt, sense, ring, rk: curRk, dt, v, steps };
      });
    }
    return null;
  }

  function playStep(q, by) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return false;
    const ring = m.kind === 'E' && inRing();
    const rk = ring ? ringKappaNow() : 0;
    const ready = q.kind === 'go' ? preparedStep(q, m, by, ring, rk) : null;
    const sense = q.sense || 1;
    if (m.kind === 'S') {
      if (q.kind === 'go' && q.pan) deps.movePattern([0, 0], ready?.to || [q.t[0] * by, q.t[1] * by], true);
      else deps.turnPattern(q.kind === 'go' ? q.axis : q.p, by, false, false, ready?.rotation);
      return true;
    }
    if (m.kind === 'E') {
      if (q.kind === 'turn') deps.turnPattern(q.p, by, true);
      else if (q.kind === 'go' && q.axis) {
        const step = ready?.riemann || riemannAxisStep(q.axis, by);
        if (step) deps.movePattern(step.from, step.to, true);
      } else if (q.orbit && q.orbitAt) {
        deps.turnPattern(q.orbitAt, sense * by, true, false, ready?.rotation);
      } else if (q.spin) {
        const c = 0.5 * ROSETTE_CELL;
        const V = m.st.view;
        deps.turnPattern([V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1], sense * by, true, false, ready?.rotation);
      } else {
        deps.movePattern([0, 0], ready?.to || (ring ? [(q.t[0] * by) / rk, 0] : [q.t[0] * by, q.t[1] * by]), true);
      }
      return true;
    }
    const before = deps.page.view.gone;
    const viewBefore = m.st.view.slice();
    const rootBefore = m.st.root;
    let Sused = null;
    if (ready) {
      Sused = ready.S;
      ownStep(ready);
      deps.resetHome();
    } else {
      let S = q.kind === 'turn'
        ? turnAbout(q.p, by)
        : (q.kind === 'round' || q.horo)
          ? slideRound(q.X, (q.kind === 'go' ? sense : 1) * by)
          : q.orbit
            ? turnAbout(q.p, sense * by)
            : mul(q.F, mul(tx(by), q.Fi));
      if (q.coast) {
        S = mul(q.coast(q.rise), mul(inv(q.coast(q.rise - q.lastMs)), S));
        if (q.rise >= PLAY_RISE_MS) q.coast = null;
      }
      Sused = S;
      ownStep({ S, allowExcursion: q.kind !== 'go' });
      deps.resetHome();
    }
    const stepped = deps.page.view.gone !== before;
    if (!stepped) return false;
    if (q.kind === 'go' && !m.st.elementary && !q.coast && !q.blend && !q.lead && !q.resync && Sused) {
      // Mock moveStep rigs (such as unit tests that leave m.st.view unchanged) stay untouched.
      if (m.st.root !== rootBefore || matDiff(m.st.view, viewBefore) !== 0) {
        const expectedStep = tidyHigh(mul(Sused, viewBefore));
        const sameRootNoReroot = m.st.root === rootBefore && matDiff(m.st.view, expectedStep) < 1e-6;
        if (q.orbit && q.p) {
          if (sameRootNoReroot && q.anchor && q.anchor.root === m.st.root) {
            q.anchor.at = ((q.anchor.at + by) % TAU + TAU) % TAU;
            const Vdirect = tidyHigh(mul(turnAbout(q.p, sense * q.anchor.at), q.anchor.view));
            if (Vdirect.every(Number.isFinite) && matDiff(Vdirect, m.st.view) < 1e-4) {
              m.st.view = Vdirect;
              refreshView(m);
              if (m.geo) { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; }
            }
          } else {
            q.anchor = { root: m.st.root, view: m.st.view.slice(), at: 0 };
          }
        } else if ((q.horo && q.X) || (q.F && q.Fi)) {
          if (sameRootNoReroot && q.anchor && q.anchor.root === m.st.root && Math.abs(q.anchor.at + by) < 2.6) {
            q.anchor.at += by;
            const Tdirect = q.horo
              ? slideRound(q.X, sense * q.anchor.at)
              : mul(q.F, mul(tx(q.anchor.at), q.Fi));
            const Vdirect = tidyHigh(mul(Tdirect, q.anchor.view));
            if (Vdirect.every(Number.isFinite) && matDiff(Vdirect, m.st.view) < 1e-4) {
              m.st.view = Vdirect;
              refreshView(m);
              if (m.geo) { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; }
            }
          } else {
            if (q.lockKind && q.F && !q.horo) lockModelToLine(m, q.F, q.Fi, q.lockKind, syncPaneRebase);
            q.anchor = { root: m.st.root, view: m.st.view.slice(), at: 0 };
          }
        }
      }
    }
    return true;
  }

  return { playStep };
}
