// play-controller.js — Continuous geodesic/axial Play animation (`goOn`, `goLine`, `stepPlay`,
// `relap`, `handOnPlay`, `carryPlay`, `playAt`) extracted cleanly from `page.js`.

import { isHalfPlane } from './plan-pattern.js';
import { slideTime, lapOf, approachFraction, PLAY_RISE_MS, leadUpright, approachTime } from './play.js';
import { createPlayMotion } from './play-motion.js';
import { createPlayState } from './play-state.js';
import { rodrigues, apply3 } from './gl-math.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { lockModelToLine, UPRIGHT, findLocalPatternLine, frameOfLine } from './play-line.js';
import { applyPath, normPath, pathCan, exactRate } from './play-path.js';
import { flowAt, lineAt, refoot, tooFar, inSenseOf } from './play-keep.js';
import {
  inv, mul, tidy, rot, det, slideRound, tx, turnAbout, matDiff, TAU, frameAt, ORIGIN, apply, unitPt, I3, dist, straightStep,
  partStep,
} from './hyp.js';
import { tilesWithin, tidyHigh, cusped } from './tree.js';
import { restand, refreshView, cuspDepth, placed, CUSP_DEPTH_MAX, encode, pan } from './model.js';
import { straightRim } from './chart.js';
import { ROSETTE_CELL, modelOfEuclid } from './euclidean.js';
import { modelOf as modelOfFlat } from './flat.js';
import {
  createPlayCusp, snapGeoPose, stepAndSettleProbe, restoreGeoPose, probeLineCusp, needsCuspRedirect,
} from './play-cusp.js';
import { PLAY } from './play-numbers.js';
import { createOwnLine, uhpHighCuspLine } from './play-own-line.js';
import { createPlayView } from './play-view.js';
import { createPlayWeave } from './play-weave.js';
import { createPlayDial } from './play-dial.js';
import { createPlayIso } from './play-iso.js';
import { createWayLine } from './play-way-line.js';
import { createWayMatrix } from './play-way-matrix.js';
import { createWayPicks } from './play-way-near.js';
import { createPlayWays } from './play-ways.js';

const JX = [0, 0, 1, 0, 0, 0, 1, 0, 0];

function frameGen(F, Fi = inv(F)) {
  return mul(F, mul(JX, Fi));
}

function expmSO21(M) {
  let maxAbs = 0;
  for (let i = 0; i < 9; i++) {
    const a = Math.abs(M[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const splits = maxAbs > 0.2 ? Math.min(8, Math.ceil(Math.log2(maxAbs / 0.2))) : 0;
  const scale = splits ? Math.pow(0.5, splits) : 1;
  const H = splits ? M.map((v) => v * scale) : M;
  const S = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let term = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 1; k <= 7; k++) {
    term = mul(term, H);
    const invk = 1 / k;
    for (let i = 0; i < 9; i++) {
      term[i] *= invk;
      S[i] += term[i];
    }
  }
  let T = tidy(S);
  for (let s = 0; s < splits; s++) T = tidy(mul(T, T));
  return T;
}

function blendGenerator(B, e) {
  const A0 = frameGen(B.F0, B.F0i);
  const A1 = frameGen(B.F1, B.F1i);
  const v0 = [A0[2], A0[5]];
  const v1 = [A1[2], A1[5]];
  const s0 = Math.hypot(v0[0], v0[1]);
  const s1 = Math.hypot(v1[0], v1[1]);
  const sTarget = (1 - e) * s0 + e * s1;
  const dot = s0 > 1e-9 && s1 > 1e-9 ? (v0[0] * v1[0] + v0[1] * v1[1]) / (s0 * s1) : 1;
  let A;
  if (dot < -0.65 && s0 > 1e-9 && s1 > 1e-9) {
    const ang0 = Math.atan2(v0[1], v0[0]);
    const ang1 = Math.atan2(v1[1], v1[0]);
    const dAng = Math.atan2(Math.sin(ang1 - ang0), Math.cos(ang1 - ang0));
    const R = rot(e * dAng);
    const Ri = rot(-e * dAng);
    const A0r = mul(R, mul(A0, Ri));
    const k0 = (1 - e) * (sTarget / s0);
    A = new Array(9);
    for (let i = 0; i < 9; i++) A[i] = k0 * A0r[i] + e * A1[i];
  } else {
    A = new Array(9);
    for (let i = 0; i < 9; i++) A[i] = (1 - e) * A0[i] + e * A1[i];
  }
  const vr = Math.hypot(A[2], A[5]);
  if (vr > 1e-9 && sTarget > 1e-9) {
    const scale = sTarget / vr;
    for (let i = 0; i < 9; i++) A[i] *= scale;
  }
  return A;
}

function blendStepMatrix(B, e, by) {
  const A = blendGenerator(B, e);
  if (!A.every(Number.isFinite)) return null;
  const M = new Array(9);
  for (let i = 0; i < 9; i++) M[i] = by * A[i];
  return expmSO21(M);
}

// The last accepted step belongs to Play alone, however far a hand moved the picture
// on the same frame. Continue its instantaneous motion while choosing a new approach.
// For S = exp(A dt), (S − S⁻¹) / (2 dt) is A to second order for a short step.
function coasting(q) {
  if (!q.lastS || !(q.lastMs > 0)) return null;
  const Si = inv(q.lastS);
  const A = q.lastS.map((x, i) => (x - Si[i]) / (2 * q.lastMs));
  return (t) => expmSO21(A.map(x => x * (t - slideTime(t))));
}

/**
 * Collect the closest standing tile for each (pants, orientation) class near ORIGIN at lap start,
 * so glide-reflection laps (e.g. 22*∞) and mid-lap Play restarts always find a matching `restand` tile.
 */
export function lapAlts(model) {
  if (!model || model.kind !== 'H' || !model.geo) return [];
  const primary = { view: model.st.view.slice(), root: model.st.root };
  if (model.st.elementary) return [primary];
  const map = new Map();
  const k0 = `${model.st.root}:${det(model.st.view) < 0 ? -1 : 1}`;
  map.set(k0, { z: model.st.view[8], view: primary.view, root: primary.root });
  for (const t of tilesWithin(model.geo, 4.5)) {
    if (t.par !== 0) continue;
    const k = `${t.y}:${det(t.M) < 0 ? -1 : 1}`;
    const prev = map.get(k);
    if (!prev || t.M[8] < prev.z) map.set(k, { z: t.M[8], view: t.M.slice(), root: t.y });
  }
  return [...map.values()].map(({ view, root }) => ({ view, root }));
}

/** Re-orthonormalize a 3×3 SO(3) view matrix so multi-hour spherical Play stays drift-free. */
export function orthonormalize3(V) {
  if (!V || V.length !== 9) return;
  const r0l = Math.hypot(V[0], V[1], V[2]) || 1;
  const a0 = V[0] / r0l;
  const a1 = V[1] / r0l;
  const a2 = V[2] / r0l;
  const d01 = a0 * V[3] + a1 * V[4] + a2 * V[5];
  let b0 = V[3] - d01 * a0;
  let b1 = V[4] - d01 * a1;
  let b2 = V[5] - d01 * a2;
  const r1l = Math.hypot(b0, b1, b2) || 1;
  b0 /= r1l;
  b1 /= r1l;
  b2 /= r1l;
  const c0 = a1 * b2 - a2 * b1;
  const c1 = a2 * b0 - a0 * b2;
  const c2 = a0 * b1 - a1 * b0;
  V[0] = a0; V[1] = a1; V[2] = a2;
  V[3] = b0; V[4] = b1; V[5] = b2;
  V[6] = c0; V[7] = c1; V[8] = c2;
}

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

export function computePlayDirDeg(q, kind = '') {
  if (!q || q.kind !== 'go') return null;
  let fx = 0, fy = 0;
  if (kind === 'H' || (!kind && (q.F || q.horo || q.orbit))) {
    if (q.horo && q.X) {
      const s = q.sense || 1;
      fx = s * q.X[1]; fy = -s * q.X[0];
    } else if (q.orbit) {
      return null;
    } else if (q.F) {
      const fl = flowAt(q.F, q.Fi || inv(q.F));
      if (!fl || !Number.isFinite(fl[0]) || !Number.isFinite(fl[1])) return null;
      fx = fl[0]; fy = fl[1];
    } else {
      return null;
    }
  } else if (kind === 'E') {
    if (q.spin || q.orbit) return null;
    if (q.axis) {
      fx = q.axis[1]; fy = -q.axis[0];
    } else if (q.t) {
      fx = q.t[0]; fy = q.t[1];
    } else {
      return null;
    }
  } else if (kind === 'S') {
    if (q.pan && q.t) {
      fx = q.t[0]; fy = q.t[1];
    } else if (q.axis) {
      fx = q.axis[1]; fy = -q.axis[0];
    } else {
      return null;
    }
  } else if (q.t) {
    fx = q.t[0]; fy = q.t[1];
  } else if (q.axis) {
    fx = q.axis[1]; fy = -q.axis[0];
  } else {
    return null;
  }
  if (Math.hypot(fx, fy) < 1e-9) return null;
  const deg = Math.round(((Math.atan2(fy, fx) * 180) / Math.PI) * 10) / 10;
  return deg === 0 ? 0 : deg;
}

function playAngleDeltaDeg(a, b) {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return Math.abs(d);
}

/**
 * Create the Play controller managing continuous geodesic/spherical/Euclidean Play & tapped turns.
 */
export function createPlayController(deps) {
  const state = createPlayState();
  const { playViewKey, riemannViewOf, playPoseSig, inRing, ringKappaNow, playPxPerUnit, goSpeed } = createPlayView({ deps, state });
  const weaves = createPlayWeave({ deps }), { weaveNow, widerWeave, lineAlong, pathDirs, hypLineDirs } = weaves;
  const { pickCuspSafeLine, pickDirectedLine } = createPlayCusp({ weaveNow, widerWeave });
  const { goLine, hasWarmLine, prewarmPlay } = createOwnLine({ deps, weaveNow, widerWeave });
  const { getTcBase } = createPlayIso();
  const picks = createWayPicks({ deps, playPoseSig, getTcBase });
  const { buildOrbifoldWays, pathWays } = createPlayWays({ deps, playViewKey, getTcBase, weaveNow });
  const { wayMatrix, placeMatrix, wayPlace, wayTarget } = createWayMatrix({ deps, getTcBase, buildOrbifoldWays, weaveNow, picks });
  const { pathCtx, riemannizeLine, lineNow } = createWayLine({ deps, state, goLine, riemannViewOf, getTcBase, buildOrbifoldWays, weaves, picks });
  const { computeDialData, pathLineTicks, pathTicks } = createPlayDial({ deps, playViewKey, playPoseSig, pathDirs, hypLineDirs });
  const isOn = () => !!state.held || (!!state.play && state.play.kind === 'go');
  const seen = () => { const m = deps.page.view.m; return !!m && m.kind !== 'B' && deps.isShown2() && !deps.page.layout.decomposing && !(deps.isCovered && deps.isCovered()); };
  let printPaused = false;                              // (the print itself held still: Space, pausePattern)
  const flushPendingStop = () => {
    const fn = state.pendingStop;
    state.pendingStop = null;
    if (fn) fn();
  };
  // (how many steps of the picture Play itself is making just now: its line does not ride along with those; see ride)
  let own = 0;
  const ownStep = (step) => { own++; try { deps.moveStep(step, 0, true); } finally { own--; } };
  const syncPaneRebase = (before, after) => {
    const ps = deps.getPaneState();
    if (ps && ps.paneOn && ps.paneB) ps.setPaneB(mul(ps.paneB, mul(inv(before), after)));
  };
  /** A hyperbolic line turned round: the same line, gone along the other way (play-path.js, applyPath). */
  const turnedRound = (line) => applyPath({ F: line.F, Fi: line.Fi || inv(line.F), len: line.len }, { rate: -1, dir: null }, { kind: 'H' });
  const getPath = () => ({ rate: state.path.rate, dir: state.path.dir });
  /** Set Play's path. A slide that goes on takes it at once: its pace now, its line when the picture is at rest. */
  function setPath(p, quiet = false) {
    const next = normPath(p);
    if (next.rate === state.path.rate && next.dir === state.path.dir) return false;
    // (what of a path changes the line itself: its sense, where the picture can be turned round, and the selected
    // direction/trajectory. A pace alone is the same line gone along faster or slower.)
    const can = pathCan(pathCtx(false));
    const prevRate = state.path.rate;
    const turned = (can.reverse || (deps.page.view.m?.kind === 'H' && isHalfPlane(deps.page.view.chartKind) && next.dir !== null)) && (next.rate < 0) !== (state.path.rate < 0);
    const aimed = can.dir && next.dir !== state.path.dir;
    state.path = next;
    // The line of a stop (a hyperbolic surface's) is kept: turned round where the path now goes the other way.
    // Until Wed 9 Dec 2026 any change of the path let it go, and so did every pace but the page's own (goOn): at
    // four times, or after the pace's slider had been touched, 433 set out another way at each press. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".
    flushPendingStop();
    if (aimed) state.lastStoppedLine = null;
    else if (state.lastStoppedLine && turned) state.lastStoppedLine = { ...state.lastStoppedLine, ...turnedRound(state.lastStoppedLine) };
    // (a heading the visitor has changed himself is no flip for the record of Play's headings)
    if (state.lastPlayHeading && (turned || aimed)) state.lastPlayHeading.dirDeg = null;
    const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q : null;       // (a slide that waits takes it too)
    if (q) {
      if (!q.customV) {
        if (seen()) q.v = goSpeed(q);
        else if (Math.abs(exactRate(prevRate)) > 0 && q.v > 0) q.v = q.v * (Math.abs(exactRate(next.rate)) / Math.abs(exactRate(prevRate)));
      }
      const m = deps.page.view.m;
      if (m && m.kind === 'H' && q.F && q.len > 0 && !q.lead && !q.blend && !q.resync && !aimed) {
        // (a hyperbolic slide that goes on keeps its line too: it looked for one anew at every change, which on 433
        // was another line as soon as a stop had told the picture from another tile)
        if (turned) {
          const r = turnedRound(q);
          q.F = r.F; q.Fi = r.Fi;
          q.dirDeg = computePlayDirDeg(q, m.kind);
          lapFrom(q);
        }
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
      } else if (m && m.kind === 'E' && q.axis && !turned && !aimed) {
        q.plan = null;
      } else {
        if (aimed) {
          q.lead = null;
          q.blend = null;
          q.coast = null;
          q.steered = false;
          q.swipeDir = null;
          q.slipped = false;
          q.plan = null;
        }
        q.lap = null;
        q.anchor = null;
        q.resync = true;
        q.why = 'path';                                                      // (the line as the path now has it, whichever way the slide was going)
      }
    }
    if (!quiet) { deps.address(); deps.request(); }
    return true;
  }

  function lapFrom(q) {
    const m = deps.page.view.m;
    q.anchor = null;
    q.lap = m && m.kind === 'H' && q.len > 0 && !q.orbit && (!q.horo || !!q.X)
      ? { alts: lapAlts(m), at: 0, next: q.len, miss: 0, len: q.len }
      : null;
  }

  function relap(q, by) {
    const m = deps.page.view.m;
    const lap = q.lap;
    lap.at += by;
    if (lap.at < lap.next) return;
    const period = lap.len || q.len;
    const { laps, into } = lapOf(lap.at, period);
    const Sinto = q.horo && q.X
      ? slideRound(q.X, (q.sense || 1) * into)
      : mul(q.F, mul(tx(into), q.Fi));
    let hitAlt = null;
    const tryAlts = () => {
      const before = m.st.view;
      for (const alt of lap.alts) {
        if (restand(m, tidy(mul(Sinto, alt.view)), alt.root)) {
          hitAlt = alt;
          syncPaneRebase(before, m.st.view);
          return true;
        }
      }
      return false;
    };
    let ok = tryAlts();
    if (!ok) {
      deps.settleAll();
      if (q.lockKind && q.F && !q.horo && !q.orbit) lockModelToLine(m, q.F, q.Fi, q.lockKind, syncPaneRebase);
      ok = tryAlts();
    }
    if (ok) {
      if (laps >= 2 && lap.miss > 0) lap.len = period * laps;
      lap.at = into;
      lap.next = lap.len || q.len;
      lap.miss = 0;
      q.laps += laps;
      q.anchor = hitAlt && !m.st.elementary ? { root: hitAlt.root, view: hitAlt.view.slice(), at: into } : null;
    } else if (++lap.miss >= 8) {
      q.lap = null;
    } else {
      lap.next = (laps + 1) * period;
    }
  }

  function watchMotion(q, kind, angle, previous = null) {
    q.motion = createPlayMotion(kind, q.v, angle, previous);
    q.measuring = true;
  }

  function finishMotion(q) {
    if (!q.measuring) return;
    q.measuring = false;
    const motion = q.motion.summary();
    if (motion.frames) deps.getSkipLog()?.recordPlayMotion?.(motion);
  }

  function measureMotion(q, dt, leading, by = 0) {
    if (!q.measuring) return;
    const enough = q.motion.sample(dt, leading, q.motionStep, by);
    q.motionStep = null;
    if (enough) finishMotion(q);
  }

  function stepLead(q, dt) {
    const L = q.lead;
    L.t += dt;
    const u = Math.min(1, L.t / L.ms);
    const e = approachFraction(u);
    if (e > L.e) {
      let frame = L.frame(e);
      if (L.coast && L.t < PLAY_RISE_MS) frame = mul(L.coast(L.t), mul(L.endInv, frame));
      const before = deps.page.view.gone;
      ownStep({ S: mul(frame, inv(L.prev)) });
      deps.resetHome();
      if (deps.page.view.gone === before) {
        q.F = L.prev;
        q.Fi = inv(q.F);
        q.lead = null;
        lapFrom(q);
        return;
      }
      L.e = e;
      L.prev = frame;
    }
    if (u >= 1) {
      q.F = L.F1;
      q.Fi = inv(L.F1);
      q.lead = null;
      lapFrom(q);
    }
  }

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

  function syncAnimPause() {
    const b = deps.getAnimPauseBtn?.();
    if (!b) return;
    const m = deps.page.view.m;
    const show = !!m && m.kind !== 'B' && !!deps.isAnimatedPrint?.();
    b.hidden = !show;
    if (!show) return;
    b.setAttribute('aria-pressed', String(printPaused));
    const label = printPaused ? 'Resume animation' : 'Pause animation';
    b.setAttribute('aria-label', label);
    b.title = `${label} (Space)`;
  }

  function syncGo() {
    syncAnimPause();
    const b = deps.getGoBtn();
    if (!b) return;
    const m = deps.page.view.m;
    const sphereChart = deps.getSphereChart();
    const on = isOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const globe = !!m && m.kind === 'S';
    const rosette = deps.isRosette(m);
    const map = globe && sphereChart === 'peirce';
    b.setAttribute('aria-label', on ? 'Stop the pattern' : map ? 'Let the map slide on' : globe ? 'Let the globe turn on' : rosette ? 'Let the rosette turn on' : 'Let the pattern slide on');
    b.title = on ? 'Stop the pattern' : map ? 'Let the map slide on, across the picture' : globe ? 'Let the globe turn on, about its axis' : rosette ? 'Let the rosette turn on, about its point' : 'Let the pattern slide on, along its shortest closed geodesic';
  }

  function stopPlay() {
    flushPendingStop();
    // (a slide that waits stops as one that goes does: its line is kept for the next press)
    if (state.held) { state.play = state.held.q; state.held = null; if (!state.play) { syncGo(); if (deps.deferAddress) deps.deferAddress(); else deps.address(); return; } }
    if (!state.play) return;
    const prevPlay = state.play;
    finishMotion(prevPlay);
    const m = deps.page.view.m;
    state.play = null;
    if (m && m.kind === 'E' && m.euclid) deps.fenceFlat();
    // (the picture is settled before the line is kept: it is then told from the tile under its middle, other numbers
    // for the same picture, and those are the numbers it rests with)
    deps.settleAll();
    if (prevPlay.kind === 'go' && m) {
      const liveDir = computePlayDirDeg(prevPlay, m.kind);
      const vk = playViewKey(m);
      const ps = playPoseSig(m);
      state.lastPlayHeading = {
        viewKey: vk,
        viewSigAtStop: ps,
        dirDeg: liveDir !== null ? liveDir : (prevPlay.dirDeg ?? null),
        hadDrag: !!prevPlay.hadDrag,
      };
      if (m.kind === 'H' && prevPlay.F && !prevPlay.hadDrag) {
        // (the line is one of the screen's: it holds for as long as the picture has not moved. What says so is the
        // page's record of the picture's motion, which only a motion changes. Until Wed 9 Dec 2026 it was the
        // picture's own numbers, root and view, read before the stop settled them: on 433 every stop told the
        // picture from another tile, the line was let go, and the next press looked for a line anew. His note of
        // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".)
        state.lastStoppedLine = {
          dir: state.path.dir,
          viewKey: vk,
          gone: deps.page.view.gone.slice(),
          F: (prevPlay.lead?.prev || prevPlay.F).slice(),
          Fi: inv(prevPlay.lead?.prev || prevPlay.F),
          len: prevPlay.len || 0,
          genLen: prevPlay.genLen || 0,
          lockKind: prevPlay.lockKind || null,
        };
      } else {
        state.lastStoppedLine = null;
      }
    } else {
      state.lastStoppedLine = null;
    }
    syncGo();
    const finishStop = (fromTick) => {
      if (!fromTick) deps.panePush(false);
      deps.refreshPreview();
      deps.fluidMarkDirty();
      deps.markDirty2();
      deps.request();
      if (deps.deferAddress) deps.deferAddress();
      else deps.address();
    };
    if (!deps.page.hand.inTick && deps.deferStop) {
      state.pendingStop = () => {
        deps.panePush(false);
        deps.refreshPreview();
        deps.fluidMarkDirty();
        deps.markDirty2();
        if (deps.deferAddress) deps.deferAddress();
        else deps.address();
      };
      deps.markDirty2();
      deps.request();
      return;
    }
    finishStop(deps.page.hand.inTick);
  }

  function handOnPlay() {
    flushPendingStop();
    if (state.lastPlayHeading) state.lastPlayHeading.hadDrag = true;
    state.lastStoppedLine = null;
    if (!state.play) return;
    state.play.hadDrag = true;
    if (state.play.kind !== 'go') { stopPlay(); return; }
    const m = deps.page.view.m;
    if (m && m.kind === 'H') {
      // (the hand finds the slide on a line this far from the middle: ride asks, at each step the hand makes)
      if (!state.play.resync) { state.play.why = 'hand'; state.play.farWas = state.play.F && !state.play.lead ? lineAt(state.play.F, state.play.Fi).d : 0; }
      // The old target has moved. Drift out of its approach into the chart's own
      // upright slide while the hand is down. Release will choose from the new pose.
      if (state.play.lead && isHalfPlane(deps.page.view.chartKind)) {
        state.play.coast = coasting(state.play);
        state.play.rise = 0;
        state.play.F = state.play.lead.F1; state.play.Fi = inv(state.play.F);
        state.play.lead = null;
      }
      state.play.blend = null;
      state.play._probeSkip = 0;
      state.play.lap = null;
      state.play.anchor = null;
      state.play.resync = true;
    }
  }

  function probeBlendCusp(m, F0, F1, dur, v) {
    if (!m || m.kind !== 'H' || !m.geo || !cusped(m.st)) return -Infinity;
    const F0r = refoot(F0) || { F: F0, Fi: inv(F0) };
    const F1r = refoot(F1) || { F: F1, Fi: inv(F1) };
    const B = { F0: F0r.F, F0i: F0r.Fi, F1: F1r.F, F1i: F1r.Fi };
    const nSteps = Math.max(3, Math.ceil(dur / 35)), ds = ((v * dur) / 1000) / nSteps;
    const snap = snapGeoPose(m);
    let maxD = cuspDepth(m);
    try {
      for (let k = 1; k <= nSteps; k++) {
        const u = k / nSteps, e = u >= 1 ? 1 : u * u * (3 - 2 * u), S = blendStepMatrix(B, e, ds);
        if (!S || !S.every(Number.isFinite)) return Infinity;
        stepAndSettleProbe(m, S);
        if (!m.st.view.every(Number.isFinite) || !placed(m)) return Infinity;
        const dk = cuspDepth(m);
        if (dk > maxD) maxD = dk;
        const r0 = refoot(mul(S, B.F0)); if (r0) { B.F0 = r0.F; B.F0i = r0.Fi; }
        const r1 = refoot(mul(S, B.F1)); if (r1) { B.F1 = r1.F; B.F1i = r1.Fi; }
      }
    } finally {
      restoreGeoPose(m, snap);
    }
    return maxD;
  }

  function applyUhpLeadToPlay(q, lineF, len, chartKind, uhpAngle, moving = false) {
    if (state.path.dir !== null || !lineF) {
      q.coast = null;
      q.descent = false;
      q.lead = null;
      q.led = null;
      lapFrom(q);
      return;
    }
    const up = [Math.sin(uhpAngle), Math.cos(uhpAngle), 0];
    const m = deps.page.view.m;
    let lead = isHalfPlane(chartKind) && len > 0 ? leadUpright(lineF, up) : null;
    q.coast = null;
    q.descent = false;
    if (lead && lead.ms > 0) {
      // Plan on the same closed line at the place it will reach as the incoming motion
      // dies away. Pull the plan back by just the coast still to come at each frame.
      const coast = moving ? coasting(q) : null;
      let endInv = null;
      if (coast) {
        const end = coast(PLAY_RISE_MS);
        lead = leadUpright(mul(end, lineF), up);
        endInv = inv(end);
      }
      const F0 = coast ? mul(endInv, lead.F0) : lead.F0;
      const pxUhp = playPxPerUnit(m);
      const baseUhp = pxUhp > 0 ? PLAY.PX_PER_SEC / pxUhp : PLAY.V * PLAY.UHP;
      const ms = Math.max(PLAY_RISE_MS, approachTime(lead, q.v / baseUhp));
      q.F = F0; q.Fi = inv(F0); q.lead = { ...lead, F0, ms, prev: F0, coast, endInv, e: 0, t: 0 };
      q.rise = 0;
      q.lap = null;
    } else {
      if (lead) { q.F = lead.F1; q.Fi = inv(lead.F1); }
      if (!len && isHalfPlane(chartKind) && cusped(m.st) && cuspDepth(m) > UPRIGHT.DEEP) {
        q.descent = true;
        if (moving) { q.coast = coasting(q); q.rise = 0; }
      }
      q.lead = null;
      lapFrom(q);
    }
    q.led = lead ? { turn: lead.turn, h: lead.h, ms: q.lead?.ms || 0 } : null;
  }

  function startBlend(q, target, dNow = cuspDepth(deps.page.view.m), maxDur = 520) {
    if (!q || !target || !target.F) return false;
    const m = deps.page.view.m;
    const F0r = q.F ? (refoot(q.F) || { F: q.F, Fi: q.Fi || inv(q.F) }) : null;
    const F1r = refoot(target.F) || { F: target.F, Fi: target.Fi || inv(target.F) };
    if (!F0r) {
      q.F = F1r.F; q.Fi = F1r.Fi; q.len = target.len; q.blend = null; lapFrom(q);
      return true;
    }
    const f0 = flowAt(F0r.F, F0r.Fi), f1 = flowAt(F1r.F, F1r.Fi);
    const sp0 = Math.hypot(f0[0], f0[1]) || 1, sp1 = Math.hypot(f1[0], f1[1]) || 1;
    const dot = (f0[0] * f1[0] + f0[1] * f1[1]) / (sp0 * sp1);
    const d0 = lineAt(F0r.F, F0r.Fi).d, d1 = lineAt(F1r.F, F1r.Fi).d;
    if (dot > 0.999 && Math.abs(d0 - d1) < 0.02) {
      q.F = F1r.F; q.Fi = F1r.Fi; q.len = target.len; q.blend = null; lapFrom(q);
      return true;
    }
    let dur = maxDur;
    if (cusped(m.st) && Number.isFinite(dNow)) {
      let bestDur = Math.min(90, maxDur);
      let bestMax = Infinity;
      for (const candDur of [520, 380, 260, 150, 90].filter((x) => x <= maxDur).concat(maxDur < 90 ? [maxDur] : [])) {
        const peak = probeBlendCusp(m, F0r.F, F1r.F, candDur, q.v);
        if (peak < CUSP_DEPTH_MAX - 0.008) { bestDur = candDur; bestMax = peak; break; }
        if (peak < bestMax) { bestMax = peak; bestDur = candDur; }
      }
      dur = bestDur;
    }
    q.blend = { F0: F0r.F, F0i: F0r.Fi, F1: F1r.F, F1i: F1r.Fi, len: target.len, lockKind: target.lockKind || null, t: 0, dur };
    q.lap = null;
    q.anchor = null;
    return true;
  }

  function carryBlendFrames(B, q, S) {
    const r0 = refoot(mul(S, B.F0));
    if (r0) { B.F0 = r0.F; B.F0i = r0.Fi; }
    const r1 = refoot(mul(S, B.F1));
    if (r1) { B.F1 = r1.F; B.F1i = r1.Fi; }
    const u = Math.min(1, B.t / B.dur);
    const e = u >= 1 ? 1 : u * u * (3 - 2 * u);
    const A = blendGenerator(B, e);
    const vr = Math.hypot(A[2], A[5]);
    if (vr > 1e-9) {
      q.F = frameAt(ORIGIN, [A[2] / vr, A[5] / vr, 0]);
      q.Fi = inv(q.F);
    }
  }

  function finishBlend(q, B) {
    q.F = B.F1;
    q.Fi = B.F1i;
    q.len = B.len;
    q.lockKind = B.lockKind || null;
    q.blend = null;
    lapFrom(q);
  }

  function stepBlend(q, dt, by) {
    const B = q.blend;
    B.t += dt;
    const u = Math.min(1, B.t / B.dur);
    const e = u >= 1 ? 1 : u * u * (3 - 2 * u);
    const S = blendStepMatrix(B, e, by);
    if (!S) { q.blend = null; return false; }
    const before = deps.page.view.gone;
    ownStep({ S });
    deps.resetHome();
    if (deps.page.view.gone === before) {
      const S1 = blendStepMatrix(B, 1, by * 0.5);
      if (S1) {
        ownStep({ S: S1 });
        deps.resetHome();
        if (deps.page.view.gone !== before) {
          carryBlendFrames(B, q, S1);
          if (u >= 1) finishBlend(q, B);
          return true;
        }
      }
      q.blend = null;
      return false;
    }
    carryBlendFrames(B, q, S);
    if (u >= 1) finishBlend(q, B);
    return true;
  }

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

  /** What was asked of Play, while it goes or waits: how far and how fast, where either was said. Null while it is off. */
  function asked() {
    const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q || state.held : null;
    return q ? { until: q.until, speed: q.customV ? q.v : q.speed || 0 } : null;
  }

  /** The slide that goes on, set aside as it stands. */
  function waitNow() {
    finishMotion(state.play);
    state.held = { q: state.play, ...asked() };
    state.play = null;
  }

  /** What is in sight may have changed (page.js: the pane in front, the book over it): Play waits while the pattern is not, and goes on when it is. */
  function sightChanged() {
    if (!seen()) { if (state.play && state.play.kind === 'go' && !deps.page.layout.decomposing) waitNow(); return; }
    if (!state.held) return;
    const h = state.held;
    state.held = null;
    if (!h.q) { goOn(true, h.until, h.speed); return; }
    state.play = h.q;
    state.play.rise = 0; state.play.coast = null; state.play.lastS = null;                      // (it stood still: it takes up its pace as any start does)
    watchMotion(state.play, 'start', isHalfPlane(deps.page.view.chartKind) ? deps.page.view.uhpAngle : 0);
    syncGo();
    deps.request();
  }

  /**
   * Play as it was asked for (asked), taken up again after a change of the page: another surface, another chart, an
   * address that says play=1. It goes on at once where the pattern is in sight, and waits for it where it is not.
   * Says whether it goes.
   */
  function takeUp({ until = Infinity, speed = 0 } = {}) {
    if (deps.isStill() || deps.page.layout.decomposing || !deps.page.view.m) return false;
    if (seen()) return goOn(true, until, speed);
    state.held = { q: null, until, speed };
    syncGo();
    return false;
  }

  const canPlay = () => !deps.isStill() && seen();
  const canPausePrint = () => {
    const m = deps.page.view.m;
    return !!m && m.kind !== 'B' && deps.isShown2() && !(deps.isCovered && deps.isCovered()) && !!deps.isAnimatedPrint?.();
  };

  function setPrintPaused(on, time) {
    if (printPaused === !!on && (!on || time === undefined)) return;
    printPaused = !!on;
    deps.onPrintPause?.(printPaused, time);
    syncAnimPause();
  }

  function togglePrintPaused() {
    if (!canPausePrint()) return false;
    setPrintPaused(!printPaused);
    deps.address();
    deps.getSkipLog()?.recordEvent?.('print-pause', { to: printPaused ? 'on' : 'off' });
    return true;
  }

  // Only the button (including Enter) and Space call this. A link and
  // automatic restarts also use goOn, but have no hand on the control.
  function toggleByHand() {
    const was = isOn();                                                       // (on, and waiting for the pattern to be in sight, too)
    goOn();
    if (was !== isOn()) deps.getSkipLog()?.recordPlayControl?.();
  }

  // Space stops active plane Play (or a generator turn) first.
  // Once the plane is at rest, Space toggles pause/resume of animated prints
  // without starting plane Play.
  function pausePattern() {
    if (state.play) {
      if (!canPlay()) return;
      if (state.play.kind === 'go') toggleByHand();
      else {
        stopPlay();
        const sl = deps.getSkipLog();
        sl?.recordAction('play-gen');
        sl?.recordPlayControl?.();
      }
      return;
    }
    togglePrintPaused();
  }

  function goOn(on = !isOn(), until = Infinity, speed = 0) {
    if (!on) {
      if (isOn()) {
        stopPlay();
        const slOff = deps.getSkipLog();
        if (slOff && typeof slOff.recordEvent === 'function') slOff.recordEvent('play', { to: 'off' });
      }
      return false;
    }
    const m = deps.page.view.m;
    if (!canPlay()) return false;
    const startedAt = performance.now();
    stopPlay();
    deps.clearGlide();
    deps.unslide();
    const disc = deps.getDisc();
    if (disc) disc.stop();
    deps.finishMoves();
    let line = null;
    const stopVk = playViewKey(m);
    // (the line Play stopped on is taken up again where the surface, the chart and the picture are what they were:
    // the picture has not moved if the page's record of its motion is the one of the stop, number for number)
    const goneNow = deps.page.view.gone;
    if (
      m.kind === 'H'
      && state.lastStoppedLine
      && state.lastStoppedLine.dir === state.path.dir
      && state.lastStoppedLine.viewKey === stopVk
      && state.lastStoppedLine.gone.every((v, i) => v === goneNow[i])
      && !(state.lastPlayHeading && state.lastPlayHeading.hadDrag)
    ) {
      line = {
        F: state.lastStoppedLine.F.slice(),
        Fi: state.lastStoppedLine.Fi.slice(),
        len: state.lastStoppedLine.len,
        genLen: state.lastStoppedLine.genLen || 0,
        lockKind: state.lastStoppedLine.lockKind || null,
      };
    }
    state.lastStoppedLine = null;
    if (!line) line = lineNow() || (m.kind === 'H' ? { F: I3.slice(), Fi: I3.slice(), len: 0 } : riemannizeLine({ t: [-1, 0], len: 0 }, m));
    const chartKind = deps.page.view.chartKind;
    const uhpAngle = deps.page.view.uhpAngle;
    if (m.kind === 'H' && !straightRim(chartKind) && cusped(m.st) && line.F) {
      const dNow = cuspDepth(m);
      if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
        const dLine = lineAt(line.F, line.Fi || inv(line.F)).d;
        const probe = probeLineCusp(m, line.F);
        if (needsCuspRedirect(probe, dLine, dNow)) {
          const safe = pickCuspSafeLine(m, line.F);
          if (safe) line = safe;
        }
      }
    }
    const customV = speed > 0 && Number.isFinite(speed);
    state.play = {
      kind: 'go',
      F: line.F,
      Fi: line.Fi,
      t: line.t,
      axis: line.axis,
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
      anchor: null,
      done: 0,
      until: until > 0 ? until : Infinity,
      rise: 0,
      prepared: 0,
      v: customV ? speed : goSpeed(line),
      customV,
      at: encode(m),
      lead: null,
      blend: null,
      lap: null,
      laps: 0,
      resync: false,
      blocked: 0,
      viewWas: m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null,
      riemannWas: m.kind === 'E' && line.axis ? (riemannViewOf()?.slice() || null) : null,
    };
    if (m.kind === 'H') applyUhpLeadToPlay(state.play, line.F, line.len, chartKind, uhpAngle);
    watchMotion(state.play, 'start', isHalfPlane(chartKind) ? uhpAngle : 0);
    const dirDeg = computePlayDirDeg(state.play, m.kind);
    state.play.dirDeg = dirDeg;
    const nextViewKey = playViewKey(m);
    const nextPoseSig = playPoseSig(m);
    const sl = deps.getSkipLog();
    if (
      state.lastPlayHeading
      && state.lastPlayHeading.viewKey === nextViewKey
      && state.lastPlayHeading.viewSigAtStop === nextPoseSig
      && !state.lastPlayHeading.hadDrag
      && state.lastPlayHeading.dirDeg !== null
      && dirDeg !== null
    ) {
      const deltaDeg = Math.round(playAngleDeltaDeg(state.lastPlayHeading.dirDeg, dirDeg) * 10) / 10;
      if (deltaDeg > 20) {
        const flipDetail = { prevDirDeg: state.lastPlayHeading.dirDeg, nextDirDeg: dirDeg, deltaDeg };
        if (sl && typeof sl.recordEvent === 'function') sl.recordEvent('play-dir-flip', flipDetail);
        if (typeof deps.onPlayDirFlip === 'function') deps.onPlayDirFlip(flipDetail);
      }
    }
    state.lastPlayHeading = { viewKey: nextViewKey, viewSigAtStop: null, dirDeg, hadDrag: false };
    if (sl && typeof sl.recordEvent === 'function') {
      sl.recordEvent('play', { to: 'on', startedAt, v: Number(state.play.v.toFixed(3)), ...(dirDeg !== null ? { dirDeg } : {}) });
    } else if (sl) sl.recordAction('play');
    syncGo();
    deps.address();
    deps.request();
    return true;
  }

  function playAt(p, unit) {
    const hit = deps.playable(p, unit);
    if (!hit) return false;
    const sl = deps.getSkipLog();
    sl?.recordAction('play-gen');
    sl?.recordPlayControl?.();
    deps.clearGlide();
    deps.unslide();
    const disc = deps.getDisc();
    if (disc) disc.stop();
    const dur = Math.min(PLAY.MS[3], PLAY.MS[0] + PLAY.MS[1] * (hit.kind === 'turn' ? hit.total / Math.PI : 0.25) + PLAY.MS[2] * hit.swing);
    state.play = {
      kind: hit.kind,
      p: hit.p,
      X: hit.X,
      total: hit.total,
      done: 0,
      ms: 0,
      dur,
      back: null,
      at: encode(deps.page.view.m),
    };
    syncGo();
    deps.request();
    return true;
  }

  function recordDirFlip(q, prevDirDeg, nextDirDeg, reason, extra = null) {
    if (prevDirDeg === null || nextDirDeg === null) return false;
    const deltaDeg = Math.round(playAngleDeltaDeg(prevDirDeg, nextDirDeg) * 10) / 10;
    const limit = reason === 'hand-swipe' ? 35 : 20;
    if (!(deltaDeg > limit)) return false;
    const detail = { prevDirDeg, nextDirDeg, deltaDeg, reason, ...(extra || {}) };
    if (q) {
      q.dirFlips = (q.dirFlips || 0) + 1;
      q.lastDirFlip = detail;
    }
    const sl = deps.getSkipLog();
    if (sl && typeof sl.recordEvent === 'function') sl.recordEvent('play-dir-flip', detail);
    if (typeof deps.onPlayDirFlip === 'function') deps.onPlayDirFlip(detail);
    return true;
  }

  function swipeDirDegFor(m, sw) {
    if (!m || !sw || !sw.steering || !sw.dir) return null;
    if (m.kind === 'E' && deps.isFrieze(m)) {
      if (Math.abs(sw.dir[0]) < 0.4) return null;
      return sw.dir[0] >= 0 ? 0 : 180;
    }
    const deg = Math.round((Math.atan2(sw.dir[1], sw.dir[0]) * 180 / Math.PI) * 10) / 10;
    return deg === 0 ? 0 : deg;
  }

  function stepPlay(t, dtMs = NaN) {
    flushPendingStop();
    const q = state.play;
    if (!q) return false;
    if (!deps.isShown2() || deps.page.layout.decomposing) { if (q.kind === 'go' && !deps.page.layout.decomposing) waitNow(); else stopPlay(); return false; }
    const m = deps.page.view.m;
    const curAt = encode(m);
    const disc = deps.getDisc();
    const chartKind = deps.page.view.chartKind;
    const isUhp = isHalfPlane(chartKind);
    const uhpAngle = deps.page.view.uhpAngle;
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 1000 / 60;
    const STEER_TAU = 65;
    if (q.kind !== 'go') {
      if (q.at !== curAt) { stopPlay(); return false; }
    } else {
      const swInfo = disc && typeof disc.swipeInfo === 'function' ? disc.swipeInfo() : null;
      if (swInfo && swInfo.steering && swInfo.dir && swInfo.seq !== q.measuredSwipeSeq) {
        q.activeSwipe = { seq: swInfo.seq, dir: swInfo.dir.slice(), kind: swInfo.kind };
      }
      // Steer Play smoothly into a deliberate trackpad swipe or flick (n-1214-155443) across Disc, Klein,
      // Globe/Stereo/Projdisc/Lambert/Peirce, and Flat/Frieze charts, while preserving Mon 7 Dec keeping for zooms,
      // tiny pre-pinch slides, held positioning drags, and turns.
      if (swInfo && swInfo.steering && swInfo.dir && swInfo.seq !== q.handledSwipeSeq) {
        if (m.kind === 'H' && !isUhp && chartKind !== 'band' && !q.lead && q.resync && q.why === 'hand') {
          q.steered = true;
          q.swipeSeq = swInfo.seq;
          q.swipeDir = swInfo.dir.slice();
          q.slipped = false;
          q.plan = null;
        } else if (m.kind === 'S') {
          q.steered = true;
          q.swipeSeq = swInfo.seq;
          q.swipeDir = swInfo.dir.slice();
          q.plan = null;
        } else if (m.kind === 'E' && !q.spin && !q.axis) {
          if (deps.isFrieze(m)) {
            if (Math.abs(swInfo.dir[0]) >= 0.4) {
              q.t = [swInfo.dir[0] >= 0 ? 1 : -1, 0];
              q.handledSwipeSeq = swInfo.seq;
              q.plan = null;
            }
          } else if (q.t) {
            q.steered = true;
            q.swipeSeq = swInfo.seq;
            q.swipeDir = swInfo.dir.slice();
            q.plan = null;
          }
        }
      }
      if (q.at !== curAt) {
        q.at = curAt;
        q.lap = null;
        q.resync = true;
        q.why = 'numbers';                                                   // (another surface: its lines are other lines)
        q.steered = false;
        q.swipeDir = null;
      }
      // While a hyperbolic steering swipe or coast is still moving, smoothly turn q.F into swipeDir so Play moves
      // with the hand rather than fighting it or reverting during the 0.3 s filter drain.
      if (m.kind === 'H' && !isUhp && q.resync && q.steered && q.swipeDir && ((disc && disc.hasHand()) || (disc && disc.moving()))) {
        const fl = q.F ? flowAt(q.F, q.Fi || inv(q.F)) : q.swipeDir;
        const a0 = Math.atan2(fl[1], fl[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
        const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
        const a = a0 + da * (1 - Math.exp(-dt / STEER_TAU));
        q.F = frameAt(ORIGIN, [Math.cos(a), Math.sin(a), 0]);
        q.Fi = inv(q.F);
        q.lap = null;
        q.blend = null;
      }
      // A short drag can finish while the old approach is still braking. Finish
      // that change of velocity before starting another from the new location.
      if (q.resync && (q.why === 'path' || (!(q.coast && q.why === 'hand') && !(deps.page.hand.slideUntil > performance.now()) && !(disc && disc.hasHand()) && !(disc && disc.moving())))) {
        q.resync = false;
        const why = q.why || 'numbers';
        const prevDirDeg = why === 'hand' ? computePlayDirDeg(q, m.kind) : null;
        if (why === 'hand' || why === 'descent') {
          finishMotion(q);
          watchMotion(q, why, isUhp ? uhpAngle : 0, q.motion.last());
        }
        q.why = null;
        q.blend = null;
        // His note of Mon 7 Dec 2026, 19:46: "the thing was rotating, but I just zoomed in, zoomed out, and then
        // changed directions. That was unexpected." A hand that had moved the picture made the slide choose its line
        // anew, from nothing. In the disc and in Klein's disc it now stays on the line it was on, which rode along
        // with the picture (ride), unless the hand carried that line far from the middle and it slipped (play-keep.js),
        // or the hand gave a deliberate steering swipe (n-1214-155443).
        const flat = m.kind === 'H' && !isUhp;
        const steeredDir = flat && why === 'hand' && q.steered && q.swipeDir ? q.swipeDir : null;
        if (steeredDir) q.handledSwipeSeq = q.swipeSeq;
        q.steered = false;
        q.swipeDir = null;
        let blended = false;
        let kept = null;
        if (steeredDir) {
          q.slipped = false;
          const picked = pickDirectedLine(m, steeredDir);
          if (picked && picked.F) {
            q.anew = (q.anew || 0) + 1;
            const curFl = q.F ? flowAt(q.F, q.Fi || inv(q.F)) : steeredDir;
            const nxtFl = flowAt(picked.F, picked.Fi || inv(picked.F));
            const curA = Math.atan2(curFl[1], curFl[0]), nxtA = Math.atan2(nxtFl[1], nxtFl[0]);
            const diffDeg = (Math.abs(Math.atan2(Math.sin(nxtA - curA), Math.cos(nxtA - curA))) * 180) / Math.PI;
            if (diffDeg > 6) {
              // Keep hyperbolic blend travel <= ~0.18 units so parallel geodesics never diverge exponentially at x16.
              const blendDur = Math.max(45, Math.min(280, Math.round((0.18 / Math.max(0.45, q.v)) * 1000)));
              startBlend(q, picked, cuspDepth(m), blendDur);
              blended = true;
            } else {
              q.F = picked.F; q.Fi = picked.Fi; q.len = picked.len; q.lockKind = picked.lockKind || null; q.lead = null;
              lapFrom(q);
            }
          }
        } else {
          const rode = flat && why === 'hand' && !q.slipped && !q.lead && q.len > 0 ? refoot(q.F) : null;
          // (held to the pattern's own line where the carried one lies: a line carried along a long slide is known
          // less and less well. Where the page finds no such line, the carried one is taken as it is)
          let keptLock = null;
          if (rode) {
            if (q.lockKind) {
              const hit = findLocalPatternLine(m, rode.F, rode.Fi, q.lockKind, 0.02);
              if (hit) {
                const aligned = inSenseOf(frameOfLine(hit.n), rode.F);
                kept = { F: aligned.F, Fi: aligned.Fi, off: hit.err };
                keptLock = q.lockKind;
              }
            }
            if (!kept) kept = lineAlong(rode.F, q.len) || rode;
          }
          q.slipped = false;
          let line = kept ? null : lineNow();
          // (a line chosen anew goes the way the picture was going; one the path has just turned about goes as the
          // path says. In the half-plane the lead heads a closed line upward, and an open
          // descent must come down the cusp even if the picture had been heading up it)
          if (why !== 'path' && !isUhp && state.path.dir === null) line = inSenseOf(line, q.F);
          const cand = kept ? { F: kept.F, Fi: kept.Fi, len: q.len, lockKind: keptLock || q.lockKind || null } : line;
          if (flat && chartKind !== 'band' && !q.lead && cusped(m.st) && cand && cand.F) {
            const dNow = cuspDepth(m);
            const dLine = lineAt(cand.F, cand.Fi || inv(cand.F)).d;
            if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45 || dLine > PLAY.CUSP_FAR_LINE) {
              const probe = probeLineCusp(m, cand.F);
              if (needsCuspRedirect(probe, dLine, dNow)) {
                const safe = pickCuspSafeLine(m, q.F || cand.F);
                if (safe) {
                  if (kept) { q.kept = (q.kept || 0) + 1; q.off = kept.off >= 0 ? kept.off : -1; }
                  else q.anew = (q.anew || 0) + 1;
                  startBlend(q, safe, dNow);
                  blended = true;
                }
              } else if (why === 'hand' && !kept && q.F && dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
                const f0 = flowAt(q.F, q.Fi || inv(q.F)), f1 = flowAt(cand.F, cand.Fi || inv(cand.F));
                const sp0 = Math.hypot(f0[0], f0[1]) || 1, sp1 = Math.hypot(f1[0], f1[1]) || 1;
                if ((f0[0] * f1[0] + f0[1] * f1[1]) / (sp0 * sp1) < 0.978) {
                  q.anew = (q.anew || 0) + 1;
                  startBlend(q, cand, dNow);
                  blended = true;
                }
              }
            }
          }
          if (!blended && kept) {
            q.F = kept.F; q.Fi = kept.Fi; q.lead = null; q.kept = (q.kept || 0) + 1;
            q.lockKind = keptLock || q.lockKind || null;
            q.off = kept.off >= 0 ? kept.off : -1;                              // (how far the carried line was from the pattern's; -1: none was found to hold it to)
            lapFrom(q);
          } else if (!blended && line) {
            q.anew = (q.anew || 0) + 1;
            q.F = line.F; q.Fi = line.Fi; q.t = line.t; q.axis = line.axis; q.spin = !!line.spin; q.pan = !!line.pan;
            q.horo = !!line.horo; q.X = line.X ? line.X.slice() : null;
            q.orbit = !!line.orbit; q.p = line.p ? line.p.slice() : null; q.orbitAt = line.orbitAt ? line.orbitAt.slice() : null;
            q.sense = line.sense || 1; q.len = line.len; q.genLen = line.genLen > 0 ? line.genLen : 0; q.lockKind = line.lockKind || null; q.anchor = null; q.plan = null;
            if (!q.customV) q.v = goSpeed(q);
            q.dirDeg = computePlayDirDeg(q, m.kind);
            if (m.kind === 'E' || m.kind === 'S') {
              const rv = m.kind === 'E' ? riemannViewOf() : null;
              q.riemannWas = rv ? rv.slice() : null;
              q.viewWas = m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null;
              q.plan = null;
            }
            if (m.kind === 'H') applyUhpLeadToPlay(q, line.F, line.len, chartKind, uhpAngle, why === 'hand' || why === 'descent');
          }
        }
        // Principle 10 (n-1214-155443): count post-hand heading turns and post-swipe contradictions.
        if (why === 'hand' && !isUhp) {
          const nextDirDeg = q.blend
            ? computePlayDirDeg({ kind: 'go', F: q.blend.F1, Fi: q.blend.F1i }, m.kind)
            : computePlayDirDeg(q, m.kind);
          const swNow = q.activeSwipe;
          if (swNow) {
            q.measuredSwipeSeq = swNow.seq;
            q.activeSwipe = null;
            const handDirDeg = swipeDirDegFor(m, { ...swNow, steering: true });
            const flipped = recordDirFlip(q, handDirDeg, nextDirDeg, 'hand-swipe', { playPrevDirDeg: prevDirDeg, swipeKind: swNow.kind });
            if (!flipped && !q.blend && !q.lead && !blended) recordDirFlip(q, prevDirDeg, nextDirDeg, 'hand-resync');
          } else if (!q.blend && !q.lead && !blended && !kept) {
            recordDirFlip(q, prevDirDeg, nextDirDeg, 'hand-resync');
          }
        } else if (why === 'hand' && q.activeSwipe) {
          q.measuredSwipeSeq = q.activeSwipe.seq;
          q.activeSwipe = null;
        }
      }
    }
    if (q.kind === 'go') {
      carryPlay(q);
      // Smoothly steer Spherical and Euclidean Play into a deliberate swipe direction.
      if (m.kind !== 'H' && q.steered && q.swipeDir) {
        const resting = !(disc && disc.hasHand()) && !(disc && disc.moving());
        const f = 1 - Math.exp(-dt / STEER_TAU);
        if (m.kind === 'S' && q.pan && q.t) {
          const a0 = Math.atan2(q.t[1], q.t[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
          const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
          const a = a0 + da * f;
          q.t = [Math.cos(a), Math.sin(a)];
          q.plan = null;
          if (resting && Math.abs(da) < 0.05) {
            q.t = q.swipeDir.slice();
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else if (m.kind === 'S' && q.axis) {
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
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else if (m.kind === 'E' && !q.spin && q.t) {
          const a0 = Math.atan2(q.t[1], q.t[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
          const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
          const a = a0 + da * f;
          q.t = [Math.cos(a), Math.sin(a)];
          q.len = 0;
          q.viewWas = m.st.view.slice();
          q.plan = null;
          if (resting && Math.abs(da) < 0.05) {
            q.t = q.swipeDir.slice();
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else {
          q.steered = false;
          q.swipeDir = null;
        }
      }
      if (m.kind !== 'H' && q.activeSwipe && !q.steered && !(disc && disc.hasHand()) && !(disc && disc.moving())) {
        const swNow = q.activeSwipe;
        q.measuredSwipeSeq = swNow.seq;
        q.activeSwipe = null;
        if (!q.spin && !(m.kind === 'E' && q.axis)) {
          const handDirDeg = swipeDirDegFor(m, { ...swNow, steering: true });
          const nextDirDeg = computePlayDirDeg(q, m.kind);
          recordDirFlip(q, handDirDeg, nextDirDeg, 'hand-swipe', { swipeKind: swNow.kind });
        }
      }
      q.lastMs = dt;
      if (q.lead) { stepLead(q, dt); measureMotion(q, dt, true); return true; }
      let stride = dt;
      if (q.rise < PLAY_RISE_MS) {
        stride = slideTime(q.rise + dt) - slideTime(q.rise);
        q.rise += dt;
      }
      if (!q.customV) {
        const wantV = goSpeed(q);
        if (wantV > 0 && Math.abs(wantV - q.v) > 1e-9) { q.v = wantV; q.plan = null; }
      }
      const by = Math.min((q.v * stride) / 1000, q.until - q.done);
      if (!(by > 0)) { stopPlay(); return false; }
      if (m.kind === 'H' && !straightRim(chartKind) && !q.blend && q.F && cusped(m.st)) {
        const dNow = cuspDepth(m);
        if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
          if (dNow > PLAY.CUSP_AVOID_DEPTH || !(q._probeSkip > 0)) {
            const probe = probeLineCusp(m, q.F);
            const dLine = lineAt(q.F, q.Fi || inv(q.F)).d;
            if (needsCuspRedirect(probe, dLine, dNow)) {
              const safe = pickCuspSafeLine(m, q.F);
              if (safe) startBlend(q, safe, dNow);
              else q._probeSkip = 2;
            } else {
              q._probeSkip = dNow > PLAY.CUSP_AVOID_DEPTH - 0.15 ? 1 : 3;
            }
          } else {
            q._probeSkip--;
          }
        }
      }
      const stepped = q.blend ? stepBlend(q, dt, by) : playStep(q, by);
      if (!stepped) {
        let recovered = false;
        if (m.kind === 'H' && (q.F || q.horo || q.orbit) && ++q.blocked <= 8) {
          const safe = cusped(m.st) ? pickCuspSafeLine(m, q.F) : null;
          if (safe && (!q.F ? ((q.F = safe.F), (q.Fi = safe.Fi), (q.len = safe.len), (q.lockKind = safe.lockKind || null), (q.anchor = null), (q.horo = false), (q.orbit = false), true) : startBlend(q, safe, cuspDepth(m)))) {
            if (q.blend ? stepBlend(q, dt, by * 0.5) : playStep(q, by * 0.5)) {
              recovered = true;
            }
          }
          if (!recovered && q.F) {
            const axisPt = unitPt([q.F[2], q.F[5], q.F[8]]);
            const dAxis = dist(ORIGIN, axisPt);
            if (dAxis > 0.02) {
              const pull = straightStep(ORIGIN, axisPt, ORIGIN);
              if (pull && pull.d > 0) {
                const before = deps.page.view.gone;
                ownStep(partStep(pull, Math.min(pull.d, by)));
                deps.resetHome();
                if (deps.page.view.gone !== before) { recovered = true; q.lap = null; q.anchor = null; q.resync = true; q.why = 'blocked'; }
              }
            }
          }
          if (!recovered) {
            const freshLine = (isUhp && cusped(m.st) && uhpHighCuspLine(m, uhpAngle, true)) || lineNow() || goLine();
            if (freshLine && (freshLine.F || freshLine.horo || freshLine.orbit)) {
              q.F = freshLine.F; q.Fi = freshLine.Fi; q.horo = !!freshLine.horo; q.X = freshLine.X || null;
              q.orbit = !!freshLine.orbit; q.p = freshLine.p || null; q.sense = freshLine.sense || 1;
              q.len = freshLine.len; q.genLen = freshLine.genLen > 0 ? freshLine.genLen : 0; q.lockKind = freshLine.lockKind || null; q.anchor = null; q.lap = null; q.plan = null;
              if (playStep(q, by * 0.5)) { recovered = true; lapFrom(q); }
            }
          }
        }
        if (!recovered) { stopPlay(); return false; }
      } else {
        q.blocked = 0;
      }
      measureMotion(q, dt, false, m.kind === 'H' ? 0 : by);
      q.done += by;
      if (q.orbit || q.spin || (q.horo && m.kind === 'H') || (m.kind === 'S' && !q.pan)) {
        q.orbitAng = (q.orbitAng || 0) + (q.sense || 1) * by;
      }
      if (q.descent && !q.resync && cuspDepth(m) <= UPRIGHT.DEEP - 0.25) {
        q.descent = false;
        q.resync = true;
        q.why = 'descent';
      }
      if (q.lap) relap(q, by);
      if (m.kind === 'S' && q.len > 0 && q.done >= (q.laps + 1) * q.len) {
        q.laps = Math.floor(q.done / q.len);
        orthonormalize3(m.st.view);
      } else if (m.kind === 'E' && q.axis) {
        if (q.len > 0 && q.done >= (q.laps + 1) * q.len) q.laps = Math.floor(q.done / q.len);
      } else if (m.kind === 'E' && q.spin && q.len > 0 && q.done >= (q.laps + 1) * q.len) {
        q.laps = Math.floor(q.done / q.len);
        const V = m.st.view;
        const a = Math.atan2(V[3] - V[1], V[0] + V[4]);
        const c = Math.cos(a);
        const sn = Math.sin(a);
        m.st.view = [c, -sn, V[2], sn, c, V[5], 0, 0, 1];
      } else if (m.kind === 'E' && q.len > 0 && q.t) {
        const vx = m.st.view[2];
        const vy = m.st.view[5];
        // A whole lap can only shorten the offset along this heading.
        // A large perpendicular offset survives every lap. Counting it
        // made 442 hop between equivalent copies on every single frame.
        const proj = vx * q.t[0] + vy * q.t[1];
        if (Math.abs(proj) > 32) {
          const stepLaps = Math.max(Math.ceil(4 / q.len), Math.floor(Math.abs(proj) / q.len));
          const d = (proj >= 0 ? -1 : 1) * stepLaps * q.len;
          pan(m, [0, 0], [q.t[0] * d, q.t[1] * d]);
          if (deps.isFrieze(m)) m.st.view[5] = 0;
          q.laps += stepLaps;
        }
      } else if (m.kind === 'E' && !q.spin && !deps.isFrieze(m) && q.t && !(q.len > 0)) {
        const vx = m.st.view[2], vy = m.st.view[5];
        if (Math.hypot(vx, vy) > 32) {
          const lat = m.euclid ? modelOfEuclid(m.st) : modelOfFlat(m.st);
          if (lat && lat.v1 && lat.v2) {
            const V = m.st.view, { v1, v2 } = lat;
            const e1x = V[0] * v1[0] + V[1] * v1[1], e1y = V[3] * v1[0] + V[4] * v1[1];
            const e2x = V[0] * v2[0] + V[1] * v2[1], e2y = V[3] * v2[0] + V[4] * v2[1];
            const det = e1x * e2y - e1y * e2x;
            if (Math.abs(det) > 1e-9) {
              const a = Math.round((vx * e2y - vy * e2x) / det);
              const b = Math.round((e1x * vy - e1y * vx) / det);
              if (a || b) {
                pan(m, [0, 0], [-(a * e1x + b * e2x), -(a * e1y + b * e2y)]);
                q.laps += Math.abs(a) + Math.abs(b);
              }
            }
          }
        }
      }
      if (m.kind === 'E' && q.axis) {
        const rv = riemannViewOf();
        if (rv) q.riemannWas = rv.slice();
      }
      if (q.axis || q.orbitAt || (q.t && !q.pan)) q.viewWas = m.st.view.slice();
      if (q.done >= q.until) { stopPlay(); return false; }
      if (!(Math.abs(deps.page.view.gone[8]) < 1e9)) deps.resetGone();
      return true;
    }
    q.ms += dt;
    const u = Math.min(1, q.ms / (q.back ? q.back.dur : q.dur));
    const e = u * u * (3 - 2 * u);
    const want = q.back ? q.back.from * (1 - e) : q.total * e;
    const by = want - q.done;
    if (by !== 0) {
      if (playStep(q, by)) q.done = want;
      else if (q.back) { stopPlay(); return false; }
      else { q.back = { from: q.done, dur: Math.max(260, 0.6 * q.ms) }; q.ms = 0; return true; }
    }
    if (u >= 1) { stopPlay(); return false; }
    return true;
  }

  return {
    getPlay: () => state.play,
    pausePattern, togglePrintPaused, setPrintPaused, isPrintPaused: () => printPaused, syncAnimPause,
    clearPlay: () => { state.pendingStop = null; state.play = null; state.held = null; state.lastStoppedLine = null; },
    /** Play is on: it goes, or it waits for the pattern to be in sight. */
    isOn,
    isWaiting: () => !!state.held,
    asked,
    sightChanged,
    takeUp,
    refreshSpeed: () => {
      if (!seen()) return;
      const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q : null;
      if (q && !q.customV) q.v = goSpeed(q);
    },
    playSummary: () => (state.play ? {
      kind: state.play.kind,
      prepared: state.play.prepared || 0,
      done: state.play.done,
      total: state.play.total || 0,
      back: !!state.play.back,
      len: state.play.len || 0,
      laps: state.play.laps || 0,
      lead: !!state.play.lead,
      motion: state.play.motion?.summary() ?? null,
      // (the half-plane's lead before the slide as it now goes: the turn the screen showed, how far the line's foot
      // was from the middle, how long it took; null on another chart)
      led: state.play.led ? { turn: state.play.led.turn, h: state.play.led.h, ms: state.play.led.ms } : null,
      v: state.play.v || 0,
      dirDeg: computePlayDirDeg(state.play, deps.page.view.m?.kind),
      spin: !!state.play.spin,
      pan: !!state.play.pan,
      horo: !!state.play.horo,
      orbit: !!state.play.orbit,
      F: state.play.kind === 'go' && state.play.F ? state.play.F.slice() : null,
      axis: state.play.axis ? state.play.axis.slice() : null,
      t: state.play.t ? state.play.t.slice() : null,
      X: state.play.X ? state.play.X.slice() : null,
      p: state.play.p ? state.play.p.slice() : null,
      orbitAt: state.play.orbitAt ? state.play.orbitAt.slice() : null,
      sense: state.play.sense || 1,
      resync: !!state.play.resync,
      blocked: state.play.blocked || 0,
      avoiding: !!state.play.blend,
      // (under a hand: how often the slide stayed on its line, how often a line was chosen anew, and how many of the
      // hand's steps the line rode along with)
      kept: state.play.kept || 0,
      anew: state.play.anew || 0,
      rode: state.play.rode || 0,
      slipped: !!state.play.slipped,
      dirFlips: state.play.dirFlips || 0,
      lastDirFlip: state.play.lastDirFlip || null,
      off: state.play.off === undefined ? null : state.play.off,                        // (the last line kept: how far the carried one was from the pattern's own; -1 if none was found)
      lap: state.play.lap ? { at: state.play.lap.at, next: state.play.lap.next, miss: state.play.lap.miss } : null,
    } : null),
    goLine,
    getPath,
    setPath,
    pathCan: () => pathCan(pathCtx(false)),
    pathTicks,
    pathLineTicks,
    pathWays,
    wayMatrix,
    placeMatrix,
    wayPlace,
    wayTarget,
    pathDial: () => {
      const m = deps.page.view.m;
      const d = computeDialData(m);
      const q = state.play && state.play.kind === 'go' && !state.play.resync ? state.play : lineNow();
      const ownDeg = computePlayDirDeg({ kind: 'go', ...goLine() }, m?.kind);
      const activeDeg = computePlayDirDeg({ kind: 'go', ...q }, m?.kind);
      const orbitDeg = state.play && state.play.kind === 'go' ? -(((state.play.orbitAng || 0) * 180) / Math.PI) : 0;
      return {
        ticks: d.ticks,
        lineTicks: d.lineTicks,
        tickPoints: d.tickPoints,
        ownDir: ownDeg,
        activeDir: activeDeg,
        orbitDeg,
      };
    },
    ownDir: () => computePlayDirDeg({ kind: 'go', ...goLine() }, deps.page.view.m?.kind),
    activeDir: () => {
      const m = deps.page.view.m;
      const q = state.play && state.play.kind === 'go' && !state.play.resync ? state.play : lineNow();
      return computePlayDirDeg({ kind: 'go', ...q }, m?.kind);
    },
    hasWarmLine,
    prewarmPlay,
    goSpeed,
    goOn,
    toggleByHand,
    playAt,
    lapFrom,
    relap,
    stepLead,
    playStep,
    handOnPlay,
    ride,
    carryPlay,
    stopPlay,
    stepPlay,
    syncGo,
  };
}
