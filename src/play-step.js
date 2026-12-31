// play-step.js — one step along the ride's line, in the geometry the surface has.
//
//   playStep(q, by)    the picture is moved on by `by` along what the ride goes on. → whether it moved (the page refuses a
//                      step that would go too deep into a cusp or a funnel)

import { PLAY_RISE_MS, slideTime } from './play.js';
import { motionOf } from './play-ride.js';
import { leadOver } from './play-ball.js';
import { asideOnto, stepOnto, whereItIs } from './play-onto.js';
import { rodrigues } from './gl-math.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { lockModelToLine } from './play-line.js';
import { restand, standAt } from './model.js';
import { slideRound, turnAbout, mul, inv, matDiff, TAU, tidyHigh } from './hyp.js';
import { rosetteMiddle } from './euclid-rosette.js';
import { slideLevel } from './band-line.js';
import { ringTurn } from './ring-chart.js';

/** Pair of S^2 unit vectors (from, to) such that stepRiemannView(R, from, to) = rodrigues(axis, by) * R. */
export function riemannAxisStep(axis, by) {
  if (!axis || !Number.isFinite(by) || by === 0) return null;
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

/** A step d of a slide across a flat picture, or across Peirce's map. In a frieze closed to a ring it is an angle: rk of its units go to a radian. */
const across = (t, d, ring, rk) => (ring ? [(t[0] * d) / rk, 0] : [t[0] * d, t[1] * d]);

export function createPlayStep({ deps, state, view, ownStep, syncPaneRebase, lapFrom }) {
  const { inRing, ringKappaNow, onTubeRing, onInverted } = view;

  function playStep(q, by) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return false;
    const ring = m.kind === 'E' && inRing(), rk = ring ? ringKappaNow() : 0;
    const ready = q.kind === 'go' ? preparedStep(q, m, by, ring, rk) : null;
    if (m.kind === 'H') return stepHyperbolic(q, m, by, ready);
    if (m.kind === 'E') stepFlat(q, m, by, ready, ring, rk);
    else if (q.kind === 'go' && q.pan) deps.movePattern([0, 0], ready?.to || across(q.t, by), true);
    else {
      deps.turnPattern(q.kind === 'go' ? q.axis : q.p, by, false, false, ready?.rotation);
      if (q.over) deps.turnPattern(...leadOver(q, q.lastMs, Math.abs(state.path.rate)));
    }
    return true;
  }

  function stepFlat(q, m, by, ready, ring, rk) {
    const sense = q.sense || 1;
    if (q.kind === 'turn') deps.turnPattern(q.p, by, true);
    else if (q.kind === 'go' && q.axis) {
      const step = ready?.riemann || riemannAxisStep(q.axis, by);
      if (step) deps.movePattern(step.from, step.to, true);
    } else if (q.orbit && q.orbitAt) {
      deps.turnPattern(q.orbitAt, sense * by, true, false, ready?.rotation);
    } else if (q.spin) {
      deps.turnPattern(rosetteMiddle(m.st.view), sense * by, true, false, ready?.rotation);
    } else {
      const to = ready?.to || across(q.t, by, ring, rk), aside = q.over && asideOnto(q, by, q.lastMs, Math.abs(state.path.rate));
      if (aside) aside.forEach((v, i) => { to[i] += v; });
      q.lastS = to;
      // (a hand slides the inverted plane in its pane, and Play the pattern on the plane)
      if (onInverted()) deps.movePlane(...to); else deps.movePattern([0, 0], to, true);
    }
  }

  /** The picture is led over to the way that it goes along. Till it is there no lap is counted: it is another one after each length of its line. */
  function stepOver(q, by) {
    const { S, F, isThere } = stepOnto(q, by, q.lastMs, Math.abs(state.path.rate));
    q.lap = q.anchor = null;
    // (where the page refuses it, by a cusp or a funnel's end, the slide goes on along its line as it lies)
    if (!ownStep({ S, allowExcursion: false })) { q.over = null; view.forgetLegs(q); return false; }
    q.F = F; q.Fi = inv(F);
    if (!isThere) return true;
    const m = deps.page.view.m, was = m.st.view, there = q.over.own && whereItIs(q.over, q.len);
    if (there && restand(m, there.view, there.root, 1e-2)) syncPaneRebase(was, m.st.view);        // (the same picture, with all its digits)
    q.over = null; lapFrom(q, there && there.lap);
    if (q.lap) q.lap.at -= by;                                               // (the frame has yet to count this step: relap)
    return true;
  }

  function stepHyperbolic(q, m, by, ready) {
    if (q.over) return stepOver(q, by);
    const viewBefore = m.st.view.slice(), rootBefore = m.st.root;
    // (under a tap on a point of a tube's ring the ring turns by as much, as the flat strips' does: page-camera.js, turnFlat)
    let S = ready ? ready.S : q.kind === 'turn' ? (onTubeRing() ? slideLevel(m, -by / ringTurn()) : turnAbout(q.p, by)) : q.kind === 'round' ? slideRound(q.X, by) : motionOf(q, by);
    if (q.coast) {                                                           // (no step is laid out ahead for a ride that still has another motion in it)
      S = mul(q.coast(q.rise), mul(inv(q.coast(q.rise - q.lastMs)), S));
      if (q.rise >= PLAY_RISE_MS) q.coast = null;
    }
    if (!ownStep(ready || { S, allowExcursion: q.kind !== 'go' })) return false;
    if (q.kind === 'go' && !m.st.elementary && !q.coast && !q.blend && !q.lead && !q.resync) standByAnchor(q, m, by, S, viewBefore, rootBefore);
    return true;
  }

  /**
   * The pose is worked out again as one motion from the anchor, so that the steps' rounding does not add up. Where the
   * picture has been told from another tile, or the anchor is far, the anchor is dropped here instead: on the pattern's
   * own line, if the slide is on one.
   */
  function standByAnchor(q, m, by, S, viewBefore, rootBefore) {
    const sameTile = m.st.root === rootBefore;
    // Mock moveStep rigs (such as unit tests that leave m.st.view unchanged) stay untouched.
    if (sameTile && matDiff(m.st.view, viewBefore) === 0) return;
    const turns = !!(q.orbit && q.p), a = q.anchor;
    if (!turns && !(q.horo && q.X) && !(q.F && q.Fi)) return;
    if (!(sameTile && matDiff(m.st.view, tidyHigh(mul(S, viewBefore))) < 1e-6 && a && a.root === m.st.root && (turns || Math.abs(a.at + by) < 2.6))) {
      if (!turns && q.lockKind && q.F && !q.horo) lockModelToLine(m, q.F, q.Fi, q.lockKind, syncPaneRebase);
      q.anchor = { root: m.st.root, view: m.st.view.slice(), at: 0 };
      return;
    }
    a.at = turns ? ((a.at + by) % TAU + TAU) % TAU : a.at + by;
    const V = tidyHigh(mul(motionOf(q, a.at), a.view));
    if (!V.every(Number.isFinite) || !(matDiff(V, m.st.view) < 1e-4)) return;
    standAt(m, V);
  }

  // A line's steps depend on the heading and distance alone. Use the loop's spare
  // time after the first tick to lay out the rest of the acceleration and the one
  // step repeated at speed. A new line always replaces its frame, axis or vector.
  // Store no image or absolute pose: the hand and the live print still go first.
  function preparedStep(q, m, by, ring, rk) {
    if (!deps.deferPlay || q.coast || q.over || q.resync || q.blend || q.blocked) return null;
    const plan = q.plan, sense = q.sense || 1;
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
        if (state.play !== q || m !== deps.page.view.m || q.coast || q.over || q.resync || q.blend || q.lead || q.blocked) return;
        q.plan = layOut(q, m, sense);
      });
    }
    return null;
  }

  /** The steps that a slide will want, by their length. sense: as it was when they were asked for; a slide turned round since asks again. */
  function layOut(q, m, sense) {
    const { F, Fi, t, axis, spin, pan, horo, X, orbit, p, orbitAt, lastMs: dt, v } = q;
    const steps = new Map(), ring = inRing(), rk = ring ? ringKappaNow() : 0;
    const stepBy = (d) => {
      if (m.kind === 'H') { const S = motionOf(q, d, sense); return { S, psu: so21StepToPSU(S) }; }
      if (m.kind === 'S' && !pan) return { rotation: rodrigues(axis[0] * d, axis[1] * d, axis[2] * d) };
      if (m.kind === 'E' && axis) return { riemann: riemannAxisStep(axis, d) };
      if (spin || (orbit && orbitAt)) return { rotation: [Math.cos(sense * d), Math.sin(sense * d)] };
      return { to: across(t, d, ring, rk) };
    };
    const add = (ms) => { const d = (v * ms) / 1000; steps.set(d, stepBy(d)); };
    // Bound the preparation even for a synthetic clock with tiny intervals.
    for (let r = q.rise, i = 0; r < PLAY_RISE_MS && i < 80; r += dt, i++) add(slideTime(r + dt) - slideTime(r));
    add(dt);
    return { m, F, Fi, t, axis, spin, pan, horo: !!horo, X, orbit: !!orbit, p, orbitAt, sense, ring, rk, dt, v, steps };
  }

  return { playStep };
}
