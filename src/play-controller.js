// play-controller.js — Continuous geodesic/axial Play animation (`goOn`, `goLine`, `stepPlay`,
// `relap`, `handOnPlay`, `carryPlay`, `playAt`) extracted cleanly from `page.js`.

import { isHalfPlane } from './plan-pattern.js';
import { PEIRCE_PERIOD, PEIRCE_TILE } from './sphere-chart.js';
import { RING_KAPPA, euclidChartGeom } from './euclid-chart.js';
import { leadUpright, lapOf, PLAY_RISE_MS, slideTime, approachTime, approachFraction } from './play.js';
import { createPlayMotion } from './play-motion.js';
import { apply3, rodrigues } from './gl-math.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { uprightLine, UPRIGHT, frameOn, findLocalPatternLine, lockModelToLine, findGeodesicPeriod } from './play-line.js';
import { PLAY_CACHE } from './play-cache-data.js';
import { PATH0, normPath, isOwnPath, pathCan, applyPath, dirTicks, parseWayDir, pickDir, exactRate } from './play-path.js';
import { TC_PERIOD } from './tc-store.js';
import { refoot, snapTo, inSenseOf, lineAt, tooFar, flowAt, reversed } from './play-keep.js';
import {
  TAU,
  I3,
  ORIGIN,
  apply,
  mul,
  inv,
  det,
  rot,
  frameAt,
  mcross,
  tx,
  dist,
  footOn,
  horoFoot,
  slide,
  tidy,
  matDiff,
  unitPt,
  unitLn,
  straightStep,
  partStep,
  turnAbout,
  slideRound,
} from './hyp.js';
import { cusped, funnelled, tilesWithin, standsMid, lineUnder, tileHere, tidyHigh } from './tree.js';
import {
  encode,
  pan,
  shift,
  settle,
  refreshView,
  restand,
  cutsOf,
  featuresOf,
  cuspDepth,
  CUSP_DEPTH_MAX,
  CUSP_DEPTH_MAX_UHP,
  funnelDepth,
  FUNNEL_DEPTH_MAX,
  placed,
} from './model.js';
import { scene } from './pattern.js';
import { straightRim } from './chart.js';
import { bandPlayLine } from './band-line.js';
import { weave, linesOf, cuspReach } from './weave.js';
import { marked } from './marks.js';
import { rosetteOfKey, ROSETTE_CELL, modelOfEuclid } from './euclidean.js';
import { modelOf as modelOfFlat } from './flat.js';
import { baseFluidDomain, picToDomMatrix } from './fluid-domain.js';
import { tcGroup, tcGenSets } from './tc-kernel.js';
import { describeIso, invIso, mul3 } from './tc-group.js';
import { createGenNamer, namedPlaces, namesOf, tellApart, handleName, placeIcon, wordName } from './gen-names.js';

export const PLAY = {
  REACH_PX: 26,
  REACH_MIN: 0.12,
  REACH_MAX: 1.3,
  SWING_MAX: 24,
  MS: [520, 420, 110, 3200],
  // Starting Play speed at x1 in screen CSS pixels per second at the middle of the picture (n-1214-204449,
  // Principle 4): normalizes every surface, geometry, chart, zoom, and device to one screen-pixel pace.
  PX_PER_SEC: 100,
  V: 0.45,
  UHP: 0.45,
  // The band's middle line has 1.35 times as many pixels to the unit as the disc's middle: by this part of the pace the
  // sheet goes as many pixels a second there as the disc's middle does.
  BAND: 0.74,
  INK_FLAT: 2,
  // A frieze's ring under Play, as a part of the pace its numbers give. His note of Sun 6 Dec 2026, 22:19, at 2∗∞:
  // "the rotation speed on the rosette is too fast for the two-star infinity ... when I'm rotating automatically,
  // make it rotate twice as slow". The ring turned by V radians a second, and in the Jets by twice that (INK_FLAT):
  // a whole turn in 7 seconds. Now by half of each: in the Jets the ring turns as fast as a rosette does.
  RING: 0.5,
  CUSP_AVOID_DEPTH: CUSP_DEPTH_MAX - 0.35,
  CUSP_HARD_LIMIT: CUSP_DEPTH_MAX - 0.08,
  CUSP_LOOK_HORIZON: 0.55,
  CUSP_LOOK_STEPS: 5,
  CUSP_FAR_LINE: 1.35,
};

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

function snapGeoPose(m) {
  return {
    view: m.st.view.slice(),
    root: m.st.root,
    cam: m.geo.cam ? m.geo.cam.slice() : null,
    camPrev: m.geo.camPrev ? m.geo.camPrev.slice() : null,
    camEpoch: m.geo.camEpoch || 0,
    expV: m.geo._expectedView ? m.geo._expectedView.slice() : null,
    expR: m.geo._expectedRoot,
    hint: m.geo._originRel,
  };
}
function restoreGeoPose(m, s) {
  m.st.view = s.view;
  m.st.root = s.root;
  refreshView(m);
  m.geo.cam = s.cam;
  m.geo.camPrev = s.camPrev;
  m.geo.camEpoch = s.camEpoch;
  m.geo._expectedView = s.expV;
  m.geo._expectedRoot = s.expR;
  m.geo._originRel = s.hint;
}
function stepAndSettleProbe(m, S) {
  shift(m, S);
  if (!m.st.elementary) {
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) settle(m);
  }
}
function frameOfLine(n) {
  const foot = footOn(ORIGIN, n);
  let T = mcross(foot, n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T);
  return { F, Fi: inv(F) };
}

/**
 * Find the shortest exact vertical periodic length L along the UHP upright ray through ORIGIN
 * (for kaleidoscopes like *642, *238, *237, *245, *22222 and symmetric surfaces like 3333, 2f*).
 */
export function verticalPeriodAtOrigin(model, angle) {
  if (!model || model.kind !== 'H' || !model.geo || model.st.elementary) return 0;
  const R = rot(-angle), Ri = rot(angle), M0i = inv(model.st.view);
  let best = Infinity;
  const flips = [];
  for (const t of tilesWithin(model.geo, 6.0)) {
    if (t.y !== model.st.root || t.par !== 0) continue;
    const U = mul(R, mul(mul(t.M, M0i), Ri));
    if (Math.abs(U[2]) > 1e-4 || Math.abs(U[3]) > 1e-4) continue;
    if (U[0] > 0.999 && U[4] > 1.001) {
      const L = Math.abs(Math.asinh(U[5]));
      if (L > 0.05 && L < best) best = L;
    } else if (U[0] < -0.999 && U[4] > 1.001) {
      const L = 2 * Math.abs(Math.asinh(U[5]));
      if (L > 0.05 && L < best) best = L;
    } else if (U[0] < -0.999 && U[4] < -0.999) {
      flips.push(Math.asinh(U[5]));
    }
  }
  for (let i = 0; i < flips.length; i++) {
    for (let j = i + 1; j < flips.length; j++) {
      const L = Math.abs(flips[i] - flips[j]);
      if (L > 0.05 && L < best) best = L;
    }
  }
  if (!(best < 5.5)) return 0;
  if (cusped(model.st) || funnelled(model.st)) {
    const F = frameAt(ORIGIN, [Math.sin(angle), Math.cos(angle), 0]), Fi = inv(F);
    const snap = snapGeoPose(model);
    let safe = true;
    try {
      const steps = 8, ds = best / steps, S = mul(F, mul(tx(ds), Fi));
      for (let k = 0; k < steps; k++) {
        stepAndSettleProbe(model, S);
        if (!model.st.view.every(Number.isFinite) || cuspDepth(model) > CUSP_DEPTH_MAX_UHP - 0.1 || funnelDepth(model) > FUNNEL_DEPTH_MAX - 0.1) {
          safe = false; break;
        }
      }
    } finally {
      restoreGeoPose(model, snap);
    }
    if (!safe) return 0;
  }
  return best;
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

/** Cusp-safe UHP fallback line when ORIGIN sits deep inside a cusp with no nearby closed geodesic. */
function uhpHighCuspLine(m, uhpAngle, preferDescent = false) {
  if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !cusped(m.st)) return null;
  const t = tileHere(m.geo);
  if (!t) return null;
  const H = m.geo.hex[t.y];
  let bestX = null, bestD = -Infinity;
  for (let i = 0; i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const X = apply(t.M, H.end[i].X);
    const d = -Math.log(Math.max(1e-15, X[2]));
    if (d > bestD) { bestD = d; bestX = X; }
  }
  if (!bestX || !(bestD > CUSP_DEPTH_MAX - 0.5)) return null;
  const r = Math.hypot(bestX[0], bestX[1]);
  if (!(r > 1e-12)) return null;
  const F = frameAt(ORIGIN, [bestX[0] / r, bestX[1] / r, 0]);
  return { F, Fi: inv(F), len: 0 };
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

/** Target point (and hyperbolic centering slide) for a described isometry (`describeIso`). */
export function isoTargetOf(kind, what, { withLimit = false } = {}) {
  if (!what) return null;
  const fin = (q) => Array.isArray(q) && q.every(Number.isFinite);
  if (kind === 'H') {
    const raw = what.type === 'turn' ? what.centre
      : (what.type === 'mirror' || what.type === 'glide' || what.type === 'slide') && what.axis ? footOn(ORIGIN, what.axis)
        : withLimit && what.type === 'limit' && fin(what.centre) ? horoFoot(ORIGIN, what.centre) : null;
    if (!fin(raw)) return null;
    // (onto the sheet: the centre of ∗238's 8-fold turn came out at z = 1 − 1e-16, which is no point of the plane)
    const p = [raw[0], raw[1], Math.hypot(1, raw[0], raw[1])];
    return { kind: 'H', p, S: slide(p, ORIGIN) };
  }
  if (kind === 'E') {
    if (what.type === 'turn' && fin(what.centre)) return { kind: 'E', p: [what.centre[0], what.centre[1], 1] };
    const ax = what.axis;
    if ((what.type === 'mirror' || what.type === 'glide') && ax && fin(ax.at) && fin(ax.dir)) {
      const t = -(ax.at[0] * ax.dir[0] + ax.at[1] * ax.dir[1]);
      return { kind: 'E', p: [ax.at[0] + t * ax.dir[0], ax.at[1] + t * ax.dir[1], 1] };
    }
    return null;
  }
  if (kind === 'S') {
    if ((what.type === 'turn' || what.type === 'roto') && fin(what.centre)) {
      const c = what.centre;
      return { kind: 'S', p: c[2] >= 0 ? c.slice() : [-c[0], -c[1], -c[2]] };
    }
    if (what.type === 'mirror' && fin(what.axis)) {
      // (the point of the mirror's circle nearest the middle of the view; the rim itself where the mirror is the rim)
      const n = what.axis, q = [-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]], l = Math.hypot(q[0], q[1], q[2]);
      return { kind: 'S', p: l > 1e-6 ? [q[0] / l, q[1] / l, q[2] / l] : [1, 0, 0] };
    }
  }
  return null;
}

function normVec3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 && Number.isFinite(l) ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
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

const round9 = (v) => {
  const r = Math.round(v * 1e9) / 1e9;
  return r === 0 ? 0 : r;
};

export function playViewSig(m) {
  if (!m || !m.st || !Array.isArray(m.st.view)) return '';
  const root = Number.isFinite(m.st.root) ? m.st.root : 0;
  return `${root}:${m.st.view.map(round9).join(',')}`;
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

export function playCacheKey(m, chartKind, uhpAngle = 0) {
  if (!m || m.kind === 'B') return '';
  const a = m.kind === 'H' && isHalfPlane(chartKind) ? round9(uhpAngle) : 0;
  return `${encode(m)}|${chartKind}|${a}|${playViewSig(m)}`;
}

function cloneCachedPlayLine(c) {
  if (!c) return null;
  if (c.pan) return { t: c.t.slice(), len: c.len, pan: true };
  if (c.axis) return { axis: c.axis.slice(), len: c.len };
  if (c.spin) return { spin: true, len: c.len };
  if (c.t) return { t: c.t.slice(), len: c.len };
  if (c.F) return { F: c.F.slice(), Fi: inv(c.F), len: c.len };
  return null;
}

/**
 * Create the Play controller managing continuous geodesic/spherical/Euclidean Play & tapped turns.
 */
export function createPlayController(deps) {
  let play = null;
  // Play while the pattern is out of sight waits. Its control is sticky: his notes of Fri 4 Dec 2026, 18:04 ("if I
  // start the play animation, that control should be sticky ... even, switching to different [orbifolds], should not
  // turn it off"), and Sun 6 Dec 2026, 18:40 ("the play should continue playing even if I interact with it"). Until
  // Sat 12 Dec 2026 the first frame drawn without the pattern stopped it for good: a look at the Surface and back, and
  // Play was off, though nobody had stopped it; and so was a bad orbifold between two surfaces (its picture is a
  // diagram, with nothing to slide). Now the slide is set aside as it stands, { q, until, speed }, and taken up from
  // there: the same line, the same pace, the same place. `q` is null where the slide it would go on with is not made
  // yet (the surface or the chart changed meanwhile, an address opened on the Surface): its line is chosen when the
  // pattern is there. While it waits nothing moves, so nothing that reads `play` (the loop, the meters, the telemetry)
  // sees a motion; the key and the address, which say what was asked for, say that Play is on (isOn).
  let held = null;
  const isOn = () => !!held || (!!play && play.kind === 'go');
  const seen = () => { const m = deps.page.view.m; return !!m && m.kind !== 'B' && deps.isShown2() && !deps.page.layout.decomposing && !(deps.isCovered && deps.isCovered()); };
  let printPaused = false;                              // (the print itself held still: Space, pausePattern)
  let lastPlayHeading = null;
  let lastStoppedLine = null;
  let pendingStop = null;
  const flushPendingStop = () => {
    const fn = pendingStop;
    pendingStop = null;
    if (fn) fn();
  };
  const playViewKey = (m) => {
    if (!m || m.kind === 'B') return '';
    const ck = typeof deps.getChartKind === 'function' ? deps.getChartKind() : '';
    const sc = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : '';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : '';
    const ua = m.kind === 'H' && isHalfPlane(ck) && typeof deps.getUhpAngle === 'function' ? round9(deps.getUhpAngle()) : 0;
    return `${m.kind}|${encode(m)}|${ck}|${sc}|${ec}|${ua}`;
  };
  const riemannViewOf = () => {
    const disc = deps.getDisc();
    if (!disc) return null;
    if (typeof disc.euclidGeom === 'function') {
      const ge = disc.euclidGeom();
      if (ge && ge.chartId === 2 && Array.isArray(ge.riemannView) && ge.riemannView.length === 9) return ge.riemannView;
    }
    if (typeof disc.paintView === 'function') {
      const pv = disc.paintView();
      const ge = pv && pv.euclidGeom;
      if (ge && ge.chartId === 2 && Array.isArray(ge.riemannView) && ge.riemannView.length === 9) return ge.riemannView;
    }
    return null;
  };
  const playPoseSig = (m) => {
    const base = playViewSig(m);
    if (m && m.kind === 'S' && m.st && Array.isArray(m.st.peircePan)) {
      return `${base}|${round9(m.st.peircePan[0])},${round9(m.st.peircePan[1])}`;
    }
    if (m && m.kind === 'E') {
      const rv = riemannViewOf();
      if (rv) return `${base}|${rv.map(round9).join(',')}`;
    }
    return base;
  };
  // (how many steps of the picture Play itself is making just now: its line does not ride along with those; see ride)
  let own = 0;
  const ownStep = (step) => { own++; try { deps.moveStep(step, 0, true); } finally { own--; } };
  let cachedWeave = null;
  const prewarmCache = new Map();

  /**
   * Every closed line of the surface up to `cut` times its shortest, simple or not: for the half-plane's Play, which
   * looks among them for a line that is nearly upright already (play-line.js). Kept, each by its cut, while the
   * surface's numbers stand: a search takes some tens of milliseconds, and a slide that goes on asks again each time
   * a hand lets go. kept: only one made before is asked for (null if there is none).
   */
  let wideW = { at: '', by: new Map() };
  function widerWeave(cut, kept = false) {
    const m = deps.page.view.m, at = encode(m);
    if (wideW.at !== at) wideW = { at, by: new Map() };
    let W = wideW.by.get(cut) || null;
    if (!W && !kept) { W = weave(m, null, { ...deps.getWeaveOpts(), simple: false, CUT: cut, FADE0: cut - 0.1 }); wideW.by.set(cut, W); }
    return W;
  }

  const inRing = () => {
    const m = deps.page.view.m;
    return !!m && m.kind === 'E' && deps.isFrieze(m)
      && typeof deps.activeEuclidChart === 'function' && deps.activeEuclidChart() === 'ring';
  };
  const ringKappaNow = () => {
    const disc = deps.getDisc?.();
    const ge = (disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null) || deps.page.view.euclidGeom;
    return ge && ge.ringKappa > 0 ? ge.ringKappa : RING_KAPPA;
  };

  function playPxPerUnit(m, line = null) {
    const disc = deps.getDisc();
    const pv = disc && typeof disc.paintView === 'function' ? disc.paintView() : null;
    if (!pv || !m || m.kind === 'B') return 0;
    if (m.kind === 'H') {
      const G = pv.geom;
      const base = G && G.originScale > 0 ? G.originScale : pv.originScale;
      if (!(base > 0)) return 0;
      let flow = 1;
      if (line && line.horo && line.X) {
        flow = Math.max(1e-4, line.X[2]);
      } else if (line && line.orbit && line.p) {
        flow = Math.max(0.5, Math.hypot(line.p[0], line.p[1]));
      } else if (G && G.chartId !== 1 && line && line.F && !line.lead) {
        const fl = flowAt(line.F, line.Fi || inv(line.F));
        const sp = fl ? Math.hypot(fl[0], fl[1]) : 1;
        if (Number.isFinite(sp) && sp > 1) flow = sp;
      }
      return base * flow;
    }
    if (m.kind === 'S') {
      const Gs = pv.sphereGeom;
      if (Gs && Gs.chartId === 2) {
        const base = line && !line.pan ? Gs.originScale : Gs.S;
        return base > 0 ? base : 0;
      }
      const base = Gs && Gs.originScale > 0 ? Gs.originScale : pv.originScale;
      return base > 0 ? base : 0;
    }
    if (m.kind === 'E') {
      const Ge = pv.euclidGeom;
      if (line && line.orbit && line.orbitAt) {
        const base = Ge && Ge.chartId !== 0 ? (Ge.originScale > 0 ? Ge.originScale : 0) : (pv.scaleE > 0 ? pv.scaleE : 0);
        if (!(base > 0)) return 0;
        return base * Math.max(0.5, Math.hypot(line.orbitAt[0], line.orbitAt[1]));
      }
      if (Ge && Ge.chartId !== 0) {
        if (Ge.chartId === 3) return Ge.ringMid > 0 && Ge.ringKappa > 0 ? Ge.ringMid / Ge.ringKappa : 0;
        if (Ge.chartId === 2 && deps.isRosette(m)) return Ge.Rpx > 0 ? 0.55 * Ge.Rpx : 0;
        return Ge.originScale > 0 ? Ge.originScale : 0;
      }
      if (deps.isRosette(m)) return pv.Rpx > 0 ? 0.5 * pv.Rpx : 0;
      return pv.scaleE > 0 ? pv.scaleE : 0;
    }
    return 0;
  }

  const goSpeed = (line = null) => {
    const m = deps.page.view.m;
    const ref = line || (play && play.kind === 'go' ? play : null);
    const rate = Math.abs(exactRate(path.rate));
    // Named generators traverse 1 generator period per base animation period (TC_PERIOD) at 1x,
    // completely decoupled from zoom and viewport pixel scale (n-1216-123314, n-1217-123109).
    if (typeof path.dir === 'string' && ref) {
      const genLen = ref.genLen > 0 ? ref.genLen : ref.len;
      if (genLen > 0 && Number.isFinite(genLen)) {
        return (rate * genLen) / TC_PERIOD;
      }
    }
    const pxPer = playPxPerUnit(m, ref);
    if (pxPer > 0) return (rate * PLAY.PX_PER_SEC) / pxPer;
    const chartKind = deps.page.view.chartKind;
    const sphereChart = deps.getSphereChart();
    const fluidy = deps.isFluidy();
    const isRosette = deps.isRosette(m);
    return rate * PLAY.V * (inRing() ? ringKappaNow() * PLAY.RING : 1) * (
      m && m.kind === 'H' && isHalfPlane(chartKind)
        ? PLAY.UHP
        : m && m.kind === 'H' && chartKind === 'band'
          ? PLAY.BAND
        : (m && m.kind === 'S' && sphereChart === 'peirce')
          ? (fluidy ? 1.6 : 0.9)
          : isRosette
            ? 1
            : fluidy && m && m.kind === 'E'
              ? PLAY.INK_FLAT
              : 1
    );
  };

  function lookupCachedLine(m, chartKey, uhpAngle, vSig) {
    if (!m || m.kind === 'B') return null;
    if (m.kind === 'S' && chartKey === 'peirce') return { t: [-1, 0], len: PEIRCE_PERIOD, pan: true };
    const axis = m.kind === 'H' && isHalfPlane(chartKey) && deps.getCatalogLine?.();
    if (axis) return cloneCachedPlayLine(axis);
    const ck = playCacheKey(m, chartKey, uhpAngle);
    if (ck && prewarmCache.has(ck)) return cloneCachedPlayLine(prewarmCache.get(ck));
    if (chartKey === 'band') return null;                                   // (the lines made with the build are the disc's and the half-plane's)
    const staticEntry = PLAY_CACHE[encode(m)];
    if (staticEntry && staticEntry.v === vSig) {
      if (m.kind === 'H') {
        const sub = isHalfPlane(chartKey) ? staticEntry.uhp : staticEntry.disc;
        if (sub && (!isHalfPlane(chartKey) || Math.abs((sub.ang || 0) - uhpAngle) < 1e-6)) {
          return cloneCachedPlayLine(sub);
        }
      } else if (m.kind === 'E' && staticEntry.plane) {
        return cloneCachedPlayLine(staticEntry.plane);
      } else if (m.kind === 'S' && staticEntry.globe) {
        return cloneCachedPlayLine(staticEntry.globe);
      }
    }
    return null;
  }

  function storeWarmLine(ck, out) {
    if (!ck || !out) return;
    if (prewarmCache.size >= 32 && !prewarmCache.has(ck)) {
      const oldest = prewarmCache.keys().next().value;
      if (oldest !== undefined) prewarmCache.delete(oldest);
    }
    prewarmCache.set(ck, cloneCachedPlayLine(out));
  }

  // Play's path (play-path.js): canonical directions relative to the current view plus surface-specific paths.
  let path = PATH0;
  const CANONICAL_8 = [0, 45, 90, 135, 180, 225, 270, 315];
  const CANONICAL_4 = [0, 90, 180, 270];
  let tcMemo = { key: '', base: null, grp: null };
  function getTcBase(m, customBase = null) {
    if (customBase) {
      let grp = null;
      try { grp = tcGroup(customBase); } catch { grp = null; }
      return { base: customBase, grp };
    }
    if (!m || m.kind === 'B') return { base: null, grp: null };
    const key = encode(m);
    if (tcMemo.key !== key) {
      let base = null, grp = null;
      try { base = baseFluidDomain(m); grp = base ? tcGroup(base) : null; } catch { base = null; grp = null; }
      tcMemo = { key, base, grp };
    }
    return tcMemo;
  }
  function toPicIso(m, P, M) {
    if (!P || !M) return null;
    if (m.kind === 'H') { const Mi = inv(P.M); return tidy(mul(Mi, mul(M, P.M))); }
    if (m.kind === 'E') { const V = invIso('E', P.Vi); return mul3(V, mul3(M, P.Vi)); }
    if (m.kind === 'S') { const Vi = invIso('S', P.view); return mul3(P.view, mul3(M, Vi)); }
    return null;
  }
  function toDomIso(m, P, M) {
    if (!P || !M) return null;
    if (m.kind === 'H') return tidy(mul(P.M, mul(M, inv(P.M))));
    if (m.kind === 'E') return mul3(P.Vi, mul3(M, invIso('E', P.Vi)));
    if (m.kind === 'S') return mul3(invIso('S', P.view), mul3(M, P.view));
    return null;
  }
  const periodCache = new Map();
  function cachedGeodesicPeriod(m, F, lockKind) {
    if (!m || m.kind !== 'H' || !F) return 0;
    const fKey = `${Math.round(F[0] * 1e5)},${Math.round(F[1] * 1e5)},${Math.round(F[2] * 1e5)},${Math.round(F[3] * 1e5)},${Math.round(F[4] * 1e5)},${Math.round(F[5] * 1e5)}`;
    const key = `${encode(m)}|${lockKind || ''}|${playPoseSig(m)}|${fKey}`;
    if (periodCache.has(key)) return periodCache.get(key);
    const len = findGeodesicPeriod(m, F, { maxLen: 24, lockKind });
    if (periodCache.size >= 128) periodCache.clear();
    periodCache.set(key, len);
    return len;
  }
  const syncPaneRebase = (before, after) => {
    const ps = deps.getPaneState();
    if (ps && ps.paneOn && ps.paneB) ps.setPaneB(mul(ps.paneB, mul(inv(before), after)));
  };
  function refineFrameToPatternLine(m, fr, kind, tol = 1e-3) {
    if (!fr || !fr.F || !m || m.kind !== 'H' || m.st.elementary) return fr;
    const hit = findLocalPatternLine(m, fr.F, fr.Fi || inv(fr.F), kind, tol);
    if (!hit) return fr;
    const exact = frameOfLine(hit.n);
    const aligned = inSenseOf(exact, fr.F);
    return { F: aligned.F, Fi: aligned.Fi };
  }
  const pathCtx = (withDirs = true) => {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return { kind: 'B' };
    const ctx = {
      kind: m.kind,
      uhp: m.kind === 'H' && isHalfPlane(deps.page.view.chartKind),
      rosette: !!deps.isRosette(m),
      frieze: m.kind === 'E' && !!deps.isFrieze(m),
    };
    if (withDirs) {
      if (m.kind === 'E' && !ctx.rosette && !ctx.frieze) ctx.dirs = pathDirs();
      ctx.resolveDir = (parsed, baseLine) => resolvePlayDir(parsed, baseLine);
    }
    return ctx;
  };
  /** A wallpaper's closed lines by direction, both ways along each: [{ t: [x, y] of length 1, len }], as the picture stands. */
  function pathDirs() {
    const m = deps.page.view.m;
    if (!m || m.kind !== 'E' || deps.isRosette(m) || deps.isFrieze(m)) return [];
    const W = weaveNow(m);
    if (!W) return [];
    const out = [], seen = new Set();
    for (const l of linesOf(m, W, null, 4)) {
      if (seen.has(l.k)) continue;
      seen.add(l.k);
      const c = W.classes[l.k], h = Math.hypot(l.t[0], l.t[1]);
      if (!c || !(h > 0)) continue;
      const len = c.glide ? 2 * c.len : c.len;
      out.push({ t: [l.t[0] / h, l.t[1] / h], len }, { t: [-l.t[0] / h + 0, -l.t[1] / h + 0], len });
    }
    return out;
  }
  /** Closed geodesics near ORIGIN on a hyperbolic surface in disc/Klein, oriented both ways. */
  function hypLineDirs(m) {
    if (!m || m.kind !== 'H' || isHalfPlane(deps.page.view.chartKind)) return [];
    if (m.st.elementary) {
      const sc0 = scene(m, 3.2, { cache: false });
      const fn = sc0?.funnels?.[0] || sc0?.lines?.[0];
      if (!fn?.n) return [];
      const fr = frameOfLine(fn.n), fl = flowAt(fr.F, fr.Fi), sp = Math.hypot(fl[0], fl[1]);
      if (!(sp > 1e-9)) return [];
      const rev = reversed(fr.F, fr.Fi);
      return [
        { t: [fl[0] / sp, fl[1] / sp], F: fr.F, Fi: fr.Fi, len: 0, d: Math.asinh(Math.abs(fn.n[2])) },
        { t: [-fl[0] / sp + 0, -fl[1] / sp + 0], F: rev.F, Fi: rev.Fi, len: 0, d: Math.asinh(Math.abs(fn.n[2])) },
      ];
    }
    const W = weaveNow(m);
    if (!W) return [];
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const reach = cuspReach(m, W);
    const out = [], seenDeg = new Set();
    for (const l of linesOf(m, W, tiles, 3.2)) {
      const c = W.classes[l.k];
      if (!c || !l.n || reach[l.k] > UPRIGHT.DEEP || c.len > UPRIGHT.LEN_MAX) continue;
      const len = c.glide ? 2 * c.len : c.len;
      const F = frameOn(l.n), Fi = inv(F), d = lineAt(F, Fi).d;
      if (d > 0.85) continue;
      const fl = flowAt(F, Fi), sp = Math.hypot(fl[0], fl[1]);
      if (!(sp > 1e-9)) continue;
      const ux = fl[0] / sp, uy = fl[1] / sp;
      const deg = ((Math.round((Math.atan2(uy, ux) * 180) / Math.PI) % 360) + 360) % 360;
      const key = `${l.k}:${deg}`;
      if (seenDeg.has(key)) continue;
      seenDeg.add(key);
      const rev = reversed(F, Fi);
      out.push({ t: [ux, uy], F, Fi, len, d }, { t: [-ux + 0, -uy + 0], F: rev.F, Fi: rev.Fi, len, d });
    }
    return out;
  }
  const dirAngle = (d) => ((Math.atan2(d.t[1], d.t[0]) * 180) / Math.PI + 360) % 360;
  let dialCache = { key: '', dirs: null, lineTicks: [], ticks: [], tickPoints: [] };
  function computeDialData(m) {
    if (!m || m.kind === 'B') return { lineTicks: [], ticks: [], tickPoints: [] };
    const key = `${playViewKey(m)}|${playPoseSig(m)}`;
    if (dialCache.key === key) return dialCache;
    let lineTicks = [], ticks = [], tickPoints = [];
    if (m.kind === 'H') {
      if (deps.page.view.chartKind === 'band') {
        ticks = [0, 180]; lineTicks = [0, 180];
        tickPoints = [{ deg: 0, angle: 0, line: true }, { deg: 180, angle: 180, line: true }];
      } else if (isHalfPlane(deps.page.view.chartKind)) {
        ticks = CANONICAL_4.slice();
        tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
      } else {
        const dirs = hypLineDirs(m);
        const byDeg = new Map();
        for (const d of dirs) {
          const ang = dirAngle(d), deg = Math.round(ang) % 360;
          if (!byDeg.has(deg)) byDeg.set(deg, ang);
        }
        lineTicks = [...byDeg.keys()].sort((a, b) => a - b);
        ticks = [...new Set([...CANONICAL_8, ...lineTicks])].sort((a, b) => a - b);
        tickPoints = ticks.map((deg) => ({ deg, angle: byDeg.has(deg) ? byDeg.get(deg) : deg, line: byDeg.has(deg) }));
      }
    } else if (m.kind === 'E') {
      if (deps.isRosette(m)) {
        const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
        ticks = ec === 'riemann' ? CANONICAL_8.slice() : [];
        tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
      } else if (deps.isFrieze(m)) {
        ticks = [0, 180]; lineTicks = [0, 180];
        tickPoints = [{ deg: 0, angle: 0, line: true }, { deg: 180, angle: 180, line: true }];
      } else {
        const dirs = pathDirs();
        const byDeg = new Map();
        for (const d of dirs) {
          const ang = dirAngle(d), deg = Math.round(ang) % 360;
          if (!byDeg.has(deg)) byDeg.set(deg, ang);
        }
        lineTicks = [...byDeg.keys()].sort((a, b) => a - b);
        ticks = lineTicks.slice();
        tickPoints = ticks.map((deg) => ({ deg, angle: byDeg.get(deg), line: true }));
      }
    } else if (m.kind === 'S') {
      ticks = CANONICAL_8.slice();
      tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
    }
    dialCache = { key, lineTicks, ticks, tickPoints };
    return dialCache;
  }
  const pathLineTicks = () => computeDialData(deps.page.view.m).lineTicks.slice();
  const pathTicks = () => computeDialData(deps.page.view.m).ticks.slice();

  function coneFeaturesOf(m) {
    if (!m || m.kind === 'B') return [];
    const items = [];
    if (m.kind === 'H') {
      if (m.st.mirrorDouble === 'poly' || m.st.mirrorDouble === 'half-funnel') {
        (m.st.corners || []).forEach((ord, k) => { if (marked(ord)) items.push({ source: 'corner', key: k, order: ord }); });
      } else {
        (m.st.orders || []).forEach((ord, f) => { if (marked(ord)) items.push({ source: 'cone', key: f, order: ord }); });
        (m.st.corners || []).forEach((ord, k) => { if (marked(ord)) items.push({ source: 'corner', key: k, order: ord }); });
      }
    } else {
      featuresOf(m).forEach((ft, f) => {
        if ((ft.kind === 'cone' || ft.kind === 'corner') && marked(ft.order)) items.push({ source: 'cone', key: f, order: ft.order });
      });
    }
    return items;
  }

  let waysCache = { key: '', list: [], meta: null };
  // Play's list of paths. Each way has the name of the generator it follows (gen-names.js: the Fenchel–Nielsen name of
  // the feature it belongs to), so that a point reads the same here, in Reload's list of places and beside a generator of
  // Time + Color: his word of Thu 17 Dec 2026, "I should use the same names everywhere". Until then: "Orbit 3",
  // "Mirror A", "Handle #1". The ids are as they were (an address holds them: dir=orbit.2.1).
  // The points come first, in the order of the cut cards; then the lines.
  // "Auto", the page's own path, is no longer in the list (his note of Thu 17 Dec 2026, 11:53: "auto and origin
  // options; it's unclear what they do, maybe they need to be removed"): the path that is on is put down by pressing
  // its own key again (path-pop.js). A cut that ends on mirrors is not listed either (his note of Wed 16 Dec 2026,
  // 13:43, of ∗2223: "they look like the same thing, so why do I have cut there? Simplify this"), nor one that runs
  // along a generator the list already has (a handle's waist, a crosscap's line).
  // `wantList`: the list is wanted (the dialog's, pathWays). Play itself reads `meta` alone, at every frame of a
  // surface that a slider reshapes, and is not made to pay for the names: they ask the picture's scene which feature
  // each generator belongs to.
  function buildOrbifoldWays(m, wantList = false) {
    if (!m || m.kind === 'B') return { list: [], meta: null };
    const key = playViewKey(m);
    if (waysCache.key === key && (waysCache.list || !wantList)) return waysCache;
    const { grp, base } = getTcBase(m);
    const sc = scene(m, 3.6, { cache: false });
    const uhp = m.kind === 'H' && isHalfPlane(deps.page.view.chartKind);
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
    const scChart = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : 'globe';
    const isRos = deps.isRosette(m), isFr = m.kind === 'E' && deps.isFrieze(m);
    const meta = { mirrors: [], orbits: new Map(), cuts: [], handles: [], slides: [], glides: [], horos: [] };
    let namer;
    try { namer = createGenNamer(m, base, grp ? grp.p0 : null); } catch { namer = createGenNamer(m, null); }
    const places = namer.places, feats = featuresOf(m);
    const points = [], lines = [], moves = [];
    const named = (M) => { if (!wantList || !M) return null; try { return namer.name(M); } catch { return null; } };
    const plain = (label, shape) => ({ label, parts: [{ text: label, color: null }], icon: { shape, colors: [] }, ends: [] });
    const ofPlace = (pl, kind) => ({ kind, label: pl.label, parts: [{ text: pl.label, color: pl.color }], icon: placeIcon(pl), ends: [pl.id] });

    const addMirrors = () => {
      let stdMirrors = grp ? grp.std.filter((g) => g.what.type === 'mirror') : [];
      if (isFr && ec === 'plane') {
        stdMirrors = stdMirrors.filter((g) => g.what.axis?.dir && Math.abs(g.what.axis.dir[1]) < 0.25);
      }
      if (stdMirrors.length > 0) {
        meta.mirrors = stdMirrors.map((g) => ({ M: g.M }));
      } else {
        const hasFallbackMir = m.kind === 'H'
          ? ((m.st.B || 0) > (m.st.F || 0) || !!m.st.mirrorDouble || (sc.lines || []).some((l) => l.mirror) || (sc.segs || []).length > 0)
          : m.kind === 'S'
            ? (sc.mirrors || []).length > 0
            : (sc.lines || []).some((l) => l.mirror && (!isFr || ec !== 'plane' || Math.abs((l.t && l.t[1]) || 0) < 0.25));
        if (hasFallbackMir) meta.mirrors = [{ M: null }];
      }
      const one = meta.mirrors.length === 1, mirrorPlaces = places.filter((pl) => pl.kind === 'mirror');
      const names = meta.mirrors.map((item) => named(item.M) || (one && mirrorPlaces.length === 1 ? ofPlace(mirrorPlaces[0], 'mirror') : null)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.mirrors.forEach((item, i) => {
        const nm = names[i] || wordName('mirror', bare > 1 ? ++k : 0);
        const title = m.kind === 'S' ? `Roll along the mirror ${nm.label}` : (isRos ? `Roll along the mirror ${nm.label}` : `Slide along the mirror ${nm.label}`);
        lines.push({ id: one ? 'mirror' : `mirror.${i}`, title, kind: 'line', name: nm });
      });
    };

    const addOrbits = () => {
      const items = coneFeaturesOf(m);
      const ordersDesc = [...new Set(items.map((x) => x.order))].sort((a, b) => b - a);
      const made = [];
      for (const ord of ordersDesc) {
        const group = items.filter((x) => x.order === ord);
        meta.orbits.set(ord, group);
        group.forEach((it, idx) => {
          const id = group.length === 1 ? `orbit.${ord}` : `orbit.${ord}.${idx}`;
          // (the point's own place: a cone or a corner of the hyperbolic plane by its number, of the plane and the sphere by its feature)
          const pid = m.kind === 'H' ? (it.source === 'corner' ? 'k' : 'f') + it.key : (feats[it.key] ? feats[it.key].key : null);
          const pl = pid ? namer.byId.get(pid) : null;
          const nm = pl ? ofPlace(pl, 'turn') : plain(m.kind === 'S' ? `${ord}-fold${group.length > 1 ? ' #' + (idx + 1) : ''}` : `Orbit ${ord}${group.length > 1 ? ' #' + (idx + 1) : ''}`, 'turn');
          const title = m.kind === 'S' ? `Turn about the ${ord}-fold axis ${nm.label}` : `Orbit the ${ord}-fold point ${nm.label}`;
          made.push({ id, title, kind: 'orbit', name: nm, at: pl ? places.indexOf(pl) : 1e9 });
        });
      }
      made.sort((a, b) => a.at - b.at);
      for (const w of made) points.push({ id: w.id, title: w.title, kind: w.kind, name: w.name });
    };

    const addHoros = () => {
      if (m.kind !== 'H') return;
      const ideals = places.filter((pl) => pl.kind === 'cusp' || pl.kind === 'ideal-corner');
      if (cusped(m.st)) {
        const cusps = featuresOf(m).map((ft, f) => (ft.kind === 'cusp' ? f : -1)).filter((f) => f >= 0);
        const way = (id, f) => {
          const pl = f !== null ? namer.byId.get('f' + f) : (ideals.length === 1 ? ideals[0] : null);
          const nm = pl ? ofPlace(pl, 'limit') : plain('Horocycle', 'ideal');
          points.push({ id, title: pl ? `Glide along the horocycle of ${nm.label}` : 'Glide along cusp horocycle', kind: uhp ? 'line' : 'orbit', name: nm });
        };
        if (cusps.length <= 1) {
          meta.horos = [{ f: cusps[0] ?? null }];
          way('horo', cusps[0] ?? null);
        } else {
          cusps.forEach((f, idx) => { meta.horos.push({ f }); way(`horo.${idx}`, f); });
        }
      } else if (uhp) {
        meta.horos = [{ f: null }];
        moves.push({ id: 'horo', title: 'Glide along horocycle', kind: 'line', name: plain('Horocycle', 'ideal') });
      }
    };

    const addHandles = () => {
      if (!grp) return;
      const isHandleSurf = (m.kind === 'H' && (m.st.H || 0) > 0) || (m.kind === 'E' && !isRos && !isFr && m.st.key === 'o');
      if (!isHandleSurf) return;
      const slides = grp.std.filter((g) => g.what.type === 'slide');
      if (!slides.length) return;
      meta.handles = slides.map((g) => ({ M: g.M }));
      const names = slides.map((g) => named(g.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      slides.forEach((_, idx) => {
        const nm = names[idx] || wordName('slide', bare > 1 ? ++k : 0);
        lines.push({ id: slides.length === 1 ? 'handle' : `handle.${idx}`, title: names[idx] ? `Slide round the handle ${nm.label}` : 'Slide along a loop of the handle', kind: 'line', name: nm });
      });
    };

    const addSlides = () => {
      if (!grp || !base || isRos || isFr) return;
      if (m.kind !== 'H' && m.kind !== 'E') return;
      if (m.kind === 'H' && m.st.elementary) return;
      const P = picToDomMatrix(m, base);
      if (!P) return;
      let sets = [];
      try { sets = tcGenSets(base) || []; } catch { sets = []; }
      if (!sets.length) return;
      const sameAxisH = (a, b) => Math.min(
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
        Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2]),
      ) < 1e-3;
      const sameAxisE = (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-3;
      const sameSlide = (a, b) => Math.abs(a.len - b.len) < 1e-3
        && (m.kind === 'H' ? sameAxisH(a.axis, b.axis) : sameAxisE(a.dir, b.dir));
      const slideInfo = (M) => {
        const Mpic = toPicIso(m, P, M);
        const wp = Mpic ? describeIso(m.kind, Mpic) : null;
        if (!wp || wp.type !== 'slide' || !(wp.length > 1e-6)) return null;
        return m.kind === 'H' ? { axis: wp.axis, len: wp.length } : { dir: wp.axis.dir, len: wp.length };
      };
      const seenSlides = [];
      for (const h of meta.handles) {
        const info = h.M ? slideInfo(h.M) : null;
        if (info) seenSlides.push(info);
      }
      const listedCuts = cutsOf(m).filter((c) => c.arc === undefined && !(m.kind === 'H' && c.mir !== undefined && !c.open));
      const cutMap = new Map(listedCuts.map((c) => [c.id, c.len || 0]));
      const cutLines = [];
      for (const l of [...(sc.lines || []), ...(sc.funnels || [])]) {
        if (l.c === undefined || l.mirror || !cutMap.has(l.c)) continue;
        const len = cutMap.get(l.c);
        if (m.kind === 'H' && l.n) cutLines.push({ axis: unitLn(l.n), len });
        else if (m.kind === 'E' && l.t) {
          const h = Math.hypot(l.t[0], l.t[1]) || 1;
          cutLines.push({ dir: [l.t[0] / h, l.t[1] / h], len });
        }
      }
      for (const set of sets) {
        for (const g of set) {
          if (g.what?.type !== 'slide') continue;
          const info = slideInfo(g.M);
          if (!info) continue;
          if (seenSlides.some((s) => sameSlide(s, info))) continue;
          if (cutLines.some((c) => (c.len === 0 || Math.abs(c.len - info.len) < 1e-3)
            && (m.kind === 'H' ? sameAxisH(c.axis, info.axis) : sameAxisE(c.dir, info.dir)))) continue;
          seenSlides.push(info);
          meta.slides.push({ M: g.M });
        }
      }
      if (!meta.slides.length) return;
      const names = meta.slides.map((s) => named(s.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.slides.forEach((_, idx) => {
        const nm = names[idx] || wordName('slide', bare > 1 ? ++k : 0);
        lines.push({ id: meta.slides.length === 1 ? 'slide' : `slide.${idx}`, title: `Slide along translation ${nm.label}`, kind: 'line', name: nm });
      });
    };

    const addGlides = () => {
      if (m.kind === 'H' && !m.st.elementary) {
        const stdGlides = grp ? grp.std.filter((g) => g.what.type === 'glide') : [];
        if (stdGlides.length > 0) {
          meta.glides = stdGlides.map((g) => ({ M: g.M }));
        } else {
          const W = weaveNow(m);
          if ((m.st.X || 0) > 0 || (W && W.classes && W.classes.some((c) => c.glide))) {
            meta.glides = [{ M: null }];
          }
        }
      } else if (m.kind === 'E' && !isRos) {
        if (isFr) {
          if (ec !== 'ring' && (sc.glides || []).length > 0) {
            const gm = grp ? grp.std.find((g) => g.what.type === 'glide') : null;
            meta.glides = [{ M: gm ? gm.M : null, t: [1, 0] }];
          }
        } else {
          const stdGlides = grp ? grp.std.filter((g) => g.what.type === 'glide') : [];
          if (stdGlides.length > 0) {
            meta.glides = stdGlides.map((g) => ({ M: g.M }));
          } else if ((sc.glides || []).length > 0) {
            const seen = new Set();
            for (const g of sc.glides) {
              if (!g.t) continue;
              const h = Math.hypot(g.t[0], g.t[1]) || 1;
              let ux = g.t[0] / h, uy = g.t[1] / h;
              if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) { ux = -ux; uy = -uy; }
              const k = `${Math.round(ux * 100)}:${Math.round(uy * 100)}`;
              if (seen.has(k)) continue;
              seen.add(k);
              meta.glides.push({ M: null, t: [ux, uy] });
            }
          }
        }
      }
      const names = meta.glides.map((g) => named(g.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.glides.forEach((_, idx) => {
        const nm = names[idx] || wordName('glide', bare > 1 ? ++k : 0);
        lines.push({ id: meta.glides.length === 1 ? 'glide' : `glide.${idx}`, title: names[idx] ? `Slide along the crosscap ${nm.label}` : 'Slide along a glide axis', kind: 'line', name: nm });
      });
    };

    const addCuts = () => {
      const cuts = cutsOf(m);
      if (!cuts.length) return;
      let eligible = [];
      if (m.kind === 'H') {
        eligible = cuts.filter((c) => !(c.mir !== undefined && !c.open));
      } else if (m.kind === 'E' && !isRos && !isFr) {
        const hasNonMirrorCut = (sc.lines || []).some((l) => (l.c !== undefined || l.waist) && !l.mirror);
        if (hasNonMirrorCut) eligible = cuts;
      }
      if (!eligible.length) return;
      // (the ids count every cut that could be followed, as they did: dir=cut.1 of an address still means the same cut)
      meta.cuts = eligible;
      const has = new Set(lines.map((w) => w.name.label));
      eligible.forEach((c, idx) => {
        if (c.arc !== undefined) return;
        const port = c.o !== undefined ? places.find((pl) => pl.kind === 'port' && pl.cut === c.id) : null;
        const owns = port ? [] : places.filter((pl) => (pl.kind === 'funnel' || pl.kind === 'halfFunnel' || pl.kind === 'cross') && pl.cut === c.id), own = owns[0] || null;
        // (a handle's waist is both its ports'; the waist of the cylinder ff is both its funnels', and has the first one's name)
        const nm = port ? { kind: 'slide', label: handleName(port.label), parts: [{ text: handleName(port.label), color: port.color }], icon: { shape: 'slide', colors: [port.color].filter(Boolean) }, ends: places.filter((pl) => pl.kind === 'port' && pl.cut === c.id).map((pl) => pl.id) }
          : own ? { ...ofPlace(own, own.kind === 'cross' ? 'glide' : 'slide'), ends: owns.map((pl) => pl.id) }
            : plain(cuts.length > 1 ? `Cut ${cuts.indexOf(c) + 1}` : 'Cut', 'cut');
        if (has.has(nm.label)) return;
        has.add(nm.label);
        lines.push({ id: eligible.length === 1 ? 'cut' : `cut.${idx}`, title: own ? `Slide round ${nm.label}` : 'Slide along the cut', kind: 'line', name: nm });
      });
    };

    if (m.kind === 'H') {
      addOrbits();
      addHoros();
      addMirrors();
      addHandles();
      addSlides();
      addGlides();
      addCuts();
    } else if (m.kind === 'E') {
      if (isRos) {
        moves.push({ id: 'ccw', title: 'Turn counter-clockwise', kind: 'orbit', name: plain('CCW', 'turn') });
        moves.push({ id: 'cw', title: 'Turn clockwise', kind: 'orbit', name: plain('CW', 'turn') });
        if (ec === 'riemann') addMirrors();
      } else if (isFr) {
        if (ec === 'ring') {
          moves.push({ id: 'cw', title: 'Turn clockwise around ring', kind: 'orbit', name: plain('CW', 'turn') });
          moves.push({ id: 'ccw', title: 'Turn counter-clockwise around ring', kind: 'orbit', name: plain('CCW', 'turn') });
        } else {
          if (ec === 'riemann') addOrbits();
          addGlides();
          addMirrors();
          moves.push({ id: 'ccw', title: 'Slide left along strip', kind: 'line', name: plain('Left', 'slide') });
          moves.push({ id: 'cw', title: 'Slide right along strip', kind: 'line', name: plain('Right', 'slide') });
        }
      } else {
        addOrbits();
        addMirrors();
        addHandles();
        addSlides();
        addGlides();
        addCuts();
        if (ec === 'riemann') moves.push({ id: 'spin', title: 'Spin around pole axis', kind: 'orbit', name: plain('Spin', 'turn') });
      }
    } else if (m.kind === 'S') {
      addOrbits();
      addMirrors();
      if (scChart !== 'peirce') moves.push({ id: 'spin', title: 'Spin around view center', kind: 'orbit', name: plain('Spin', 'turn') });
    }
    const list = [...points, ...lines, ...moves];
    tellApart(list.map((w) => w.name));
    for (const w of list) w.label = w.name.label;
    waysCache = { key, list: wantList ? list : null, meta };
    return waysCache;
  }
  const pathWays = () => (buildOrbifoldWays(deps.page.view.m, true).list || []).slice();

  function pickMirrorLine(m, meta, idx, customBase = null) {
    const { base } = getTcBase(m, customBase);
    if (base && meta.mirrors.length > 0) {
      const P = picToDomMatrix(m, base);
      if (P) {
        if (idx !== null && meta.mirrors[idx]?.M) {
          const Mpic = toPicIso(m, P, meta.mirrors[idx].M);
          const what = Mpic ? describeIso(m.kind, Mpic) : null;
          if (what && what.type === 'mirror') return { what, Mdom: meta.mirrors[idx].M };
        }
        // Bare 'mirror': pick whichever mirror in tcGroup is nearest ORIGIN in view space
        let best = null, bestD = Infinity;
        for (const item of meta.mirrors) {
          if (!item.M) continue;
          const Mpic = toPicIso(m, P, item.M);
          const what = Mpic ? describeIso(m.kind, Mpic) : null;
          if (!what || what.type !== 'mirror') continue;
          const d = m.kind === 'H'
            ? Math.abs(what.axis[2])
            : m.kind === 'S'
              ? Math.abs(what.axis[2])
              : Math.abs((what.axis.at[0]) * (-what.axis.dir[1]) + (what.axis.at[1]) * (what.axis.dir[0]));
          if (d < bestD) { bestD = d; best = { what, Mdom: item.M }; }
        }
        if (best) return best;
      }
    }
    return null;
  }

  function pickOrbitTarget(m, meta, order, idx) {
    const group = order !== null ? (meta.orbits.get(order) || []) : [];
    const wantedFeats = idx !== null && group[idx] ? [group[idx]] : group.length ? group : coneFeaturesOf(m);
    if (!wantedFeats.length) return null;
    const sc = scene(m, 6, { cache: false });
    const wantSet = new Set(wantedFeats.map((x) => `${x.source}:${x.key}`));
    let cands = [];
    if (m.kind === 'H') {
      for (const c of sc.cones || []) {
        if (c.port && !c.corner) continue;
        if (wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
      }
      for (const c of sc.corners || []) {
        if (wantSet.has(`corner:${c.k}`)) cands.push({ p: c.p, order: (m.st.corners && m.st.corners[c.k]) || order || 2 });
      }
      if (!cands.length) {
        const scFar = scene(m, 10, { cache: false });
        for (const c of scFar.cones || []) if (!(c.port && !c.corner) && wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
        for (const c of scFar.corners || []) if (wantSet.has(`corner:${c.k}`)) cands.push({ p: c.p, order: (m.st.corners && m.st.corners[c.k]) || order || 2 });
      }
      if (!cands.length) return null;
      cands.sort((a, b) => a.p[2] - b.p[2] || b.order - a.order);
      return cands[0];
    }
    for (const c of sc.cones || []) {
      if (c.port && !c.corner) continue;
      if (wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
    }
    if (!cands.length) return null;
    if (m.kind === 'S') cands.sort((a, b) => b.p[2] - a.p[2] || Math.abs(b.p[1]) - Math.abs(a.p[1]));
    else cands.sort((a, b) => Math.hypot(a.p[0], a.p[1]) - Math.hypot(b.p[0], b.p[1]));
    return cands[0];
  }

  function pickCutTarget(m, meta, idx) {
    const cuts = cutsOf(m);
    const targetCut = idx !== null && meta.cuts[idx] ? meta.cuts[idx] : (meta.cuts[0] || cuts[0] || null);
    const wantId = targetCut ? targetCut.id : null;
    const sc = scene(m, 4.5, { cache: false });
    if (m.kind === 'H') {
      let best = null, bestD = Infinity;
      for (const row of sc.rows || []) {
        if (!row.F || (wantId !== null && row.c !== wantId)) continue;
        const d = lineAt(row.F, inv(row.F)).d;
        const len = cuts.find((c) => c.id === row.c)?.len || 0;
        if (d < bestD) { bestD = d; best = { F: row.F.slice(), Fi: inv(row.F), len, isArc: false }; }
      }
      if (!best) {
        for (const l of (sc.lines || []).concat(sc.funnels || [])) {
          if (!l.n || l.mirror) continue;
          if (wantId !== null && l.c !== undefined && l.c !== wantId) continue;
          const d = Math.abs(l.n[2]);
          const len = cuts.find((c) => c.id === l.c)?.len || targetCut?.len || 0;
          if (d < bestD) { bestD = d; best = { ...frameOfLine(l.n), len, isArc: !!l.arc }; }
        }
      }
      if (!best && wantId !== null) {
        for (const l of sc.lines || []) {
          if (!l.n || l.c !== wantId) continue;
          const d = Math.abs(l.n[2]);
          const len = targetCut?.len || 0;
          if (d < bestD) { bestD = d; best = { ...frameOfLine(l.n), len, isArc: !!l.arc }; }
        }
      }
      if (best && best.F) {
        best.lockKind = 'cut';
        if (!(best.len > 0)) best.len = cachedGeodesicPeriod(m, best.F, 'cut');
      }
      return best;
    }
    if (m.kind === 'E') {
      let best = null, bestD = Infinity;
      for (const l of sc.lines || []) {
        if ((l.c === undefined && !l.waist) || !l.t) continue;
        if (wantId !== null && l.c !== undefined && l.c !== wantId) continue;
        const d = l.p ? Math.hypot(l.p[0], l.p[1]) : 0;
        if (d < bestD) { bestD = d; best = l; }
      }
      if (best) {
        const h = Math.hypot(best.t[0], best.t[1]) || 1;
        return { t: [best.t[0] / h, best.t[1] / h], len: targetCut?.len || best.step || 0, p: best.p };
      }
    }
    return null;
  }

  function wayMatrix(wayId, customBase = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || wayId === null || wayId === undefined || wayId === '') return null;
    const parsed = parseWayDir(wayId);
    if (!parsed || parsed.kind === 'deg') return null;
    const { base, grp } = getTcBase(m, customBase);
    if (!base || !grp) return null;
    const P = picToDomMatrix(m, base);
    if (!P) return null;
    const { meta } = buildOrbifoldWays(m);

    if (parsed.kind === 'mirror') {
      const hit = pickMirrorLine(m, meta, parsed.param, base);
      return hit ? hit.Mdom : null;
    }
    if (parsed.kind === 'orbit') {
      const target = pickOrbitTarget(m, meta, parsed.param, parsed.index);
      if (!target) return null;
      const a = (2 * Math.PI) / target.order;
      let Rpic = null;
      if (m.kind === 'H') Rpic = turnAbout(unitPt(target.p), a);
      else if (m.kind === 'E') {
        const c = Math.cos(a), s = Math.sin(a), px = target.p[0], py = target.p[1];
        Rpic = [c, -s, px - c * px + s * py, s, c, py - s * px - c * py, 0, 0, 1];
      } else if (m.kind === 'S') {
        const al = Math.hypot(target.p[0], target.p[1], target.p[2]) || 1;
        Rpic = rodrigues((target.p[0] / al) * a, (target.p[1] / al) * a, (target.p[2] / al) * a);
      }
      return toDomIso(m, P, Rpic);
    }
    if (parsed.kind === 'handle') {
      const item = parsed.param !== null ? meta.handles[parsed.param] : meta.handles[0];
      return item?.M || null;
    }
    if (parsed.kind === 'slide' || parsed.kind === 'trans') {
      const item = parsed.param !== null ? meta.slides[parsed.param] : meta.slides[0];
      return item?.M || null;
    }
    if (parsed.kind === 'glide') {
      const item = parsed.param !== null ? meta.glides[parsed.param] : meta.glides[0];
      if (item?.M) return item.M;
      if (m.kind === 'E') {
        const sc = scene(m, 4, { cache: false });
        let best = null, bestD = Infinity;
        for (const g of sc.glides || []) {
          if (!g.t) continue;
          if (item?.t && Math.abs(g.t[0] * item.t[0] + g.t[1] * item.t[1]) < 0.9) continue;
          const d = g.p ? Math.hypot(g.p[0], g.p[1]) : 0;
          if (d < bestD) { bestD = d; best = g; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const ux = best.t[0] / h, uy = best.t[1] / h, step = best.step || 1;
          const px = best.p ? best.p[0] : 0, py = best.p ? best.p[1] : 0;
          const T0 = [1, 0, -px, 0, 1, -py, 0, 0, 1], T1 = [1, 0, px, 0, 1, py, 0, 0, 1];
          const M0 = [ux * ux - uy * uy, 2 * ux * uy, step * ux, 2 * ux * uy, uy * uy - ux * ux, step * uy, 0, 0, 1];
          return toDomIso(m, P, mul3(T1, mul3(M0, T0)));
        }
      } else if (m.kind === 'H' && !m.st.elementary) {
        const W = weaveNow(m);
        const tiles = scene(m, 3.6, { cache: false }).tiles || [];
        if (W) {
          const reach = cuspReach(m, W);
          let best = null;
          for (const l of linesOf(m, W, tiles, 3.2)) {
            const c = W.classes[l.k];
            if (!c || !c.glide || !l.n || reach[l.k] > UPRIGHT.DEEP) continue;
            const d = Math.abs(l.n[2]);
            if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && c.len < best.len)) best = { d, len: c.len, n: l.n };
          }
          if (best) {
            const fr = frameOfLine(best.n);
            const Gpic = mul(fr.F, mul(tx(best.len), mul([1, 0, 0, 0, -1, 0, 0, 0, 1], fr.Fi)));
            return toDomIso(m, P, Gpic);
          }
        }
      }
      return null;
    }
    if (parsed.kind === 'cut') {
      const target = pickCutTarget(m, meta, parsed.param);
      if (!target) return null;
      if (m.kind === 'H' && target.F) {
        const stepLen = target.len > 0 ? (target.isArc || m.st.mirrorDouble ? 2 * target.len : target.len) : 1;
        return toDomIso(m, P, mul(target.F, mul(tx(stepLen), target.Fi)));
      }
      if (m.kind === 'E' && target.t) {
        const stepLen = target.len > 0 ? target.len : 1;
        return toDomIso(m, P, [1, 0, target.t[0] * stepLen, 0, 1, target.t[1] * stepLen, 0, 0, 1]);
      }
      return null;
    }
    if (parsed.kind === 'horo' && m.kind === 'H') {
      const stdLim = grp.std.find((g) => g.what.type === 'limit');
      if (stdLim && (parsed.param === null || parsed.param === 0)) return stdLim.M;
      const sc = scene(m, 6, { cache: false });
      const wantF = parsed.param !== null && meta.horos[parsed.param] ? meta.horos[parsed.param].f : null;
      const ideal = (sc.ideal || []).filter((c) => !c.tip && (wantF === null || c.f === wantF)).sort((a, b) => a.X[2] - b.X[2]);
      // (no cusp, and the way is listed all the same: the surface's point at infinity is a mirror's corner, ∗∞ of ∗23∞)
      const tips = ideal.length || wantF !== null ? [] : [...(sc.ideal || []).filter((c) => c.tip), ...(sc.tips || [])].filter((c) => c.X && c.X.every(Number.isFinite)).sort((a, b) => a.X[2] - b.X[2]);
      const pick = ideal[0] || tips[0];
      if (pick && pick.X) return toDomIso(m, P, slideRound(pick.X, 1));
      return null;
    }
    if ((parsed.kind === 'cw' || parsed.kind === 'ccw') && m.kind === 'E') {
      if (deps.isRosette(m)) {
        const stdTurn = grp.std.find((g) => g.what.type === 'turn');
        if (stdTurn) return parsed.kind === 'cw' ? invIso('E', stdTurn.M) : stdTurn.M;
      } else if (deps.isFrieze(m)) {
        const stdSlide = grp.std.find((g) => g.what.type === 'slide' || g.what.type === 'glide');
        if (stdSlide) return parsed.kind === 'ccw' ? invIso('E', stdSlide.M) : stdSlide.M;
      }
    }
    return null;
  }

  /** What a place's own generator is: a turn about a point, a horocycle about a point at infinity, the mirror, a glide along a crosscap, a slide round a waist. */
  const PLACE_GEN = { cone: 'turn', corner: 'turn', cusp: 'limit', 'ideal-corner': 'limit', mirror: 'mirror', crown: 'mirror', cross: 'glide', port: 'slide', funnel: 'slide', halfFunnel: 'slide' };
  /**
   * The generator of a named place (gen-names.js, namedPlaces), for Reload's list to light as Play's list lights its
   * own. It is the generator that has the place's name: of Play's ways first, and where Play follows none there (a
   * frieze's and a rosette's points, a round surface's crosscap), of the generators Time + Color lists. A mirror's
   * corner that has no turn of its own in either (∗∞ of ∗23∞, a frieze's corner) is gone round by the two mirrors that
   * meet there, one after the other. Null where no generator is the place's.
   */
  function placeMatrix(placeId, customBase = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || placeId === null || placeId === undefined) return null;
    const { base, grp } = getTcBase(m, customBase);
    let namer;
    try { namer = createGenNamer(m, base, grp ? grp.p0 : null); } catch { namer = createGenNamer(m, null); }
    const place = namer.byId.get(placeId);
    if (!place) return null;
    const want = PLACE_GEN[place.kind] || null, corner = place.kind === 'corner' || place.kind === 'ideal-corner';
    // `cands`: [{ kind, M() }] of one list, the generators named after the place
    const from = (cands) => {
      for (const c of cands) if (c.kind === want) { const M = c.M(); if (M) return M; }
      if (corner) {
        const mirrors = cands.filter((c) => c.kind === 'mirror');
        if (mirrors.length === 2) { const A = mirrors[0].M(), B = mirrors[1].M(); if (A && B) return mul3(A, B); }
      }
      return null;
    };
    const ofWays = (buildOrbifoldWays(m, true).list || [])
      .filter((w) => w.name && Array.isArray(w.name.ends) && w.name.ends.includes(placeId))
      .map((w) => ({ kind: w.name.kind, M: () => wayMatrix(w.id, customBase) }));
    const M = from(ofWays);
    if (M || !base || !grp) return M;
    let sets = [];
    try { sets = tcGenSets(base) || []; } catch { sets = []; }
    if (!sets.length) sets = [grp.std];
    for (const set of sets) {
      const names = namesOf(namer, set), cands = [];
      names.forEach((n, i) => { if (n.ends.includes(placeId)) cands.push({ kind: n.kind, M: () => set[i].M }); });
      const Ms = from(cands);
      if (Ms) return Ms;
    }
    return null;
  }

  /** The place a way is named after, where it is one place's own (the turn about Q3, the horocycle of R∞, the mirror ∗): its id, or null. */
  function wayPlace(wayId) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || wayId === null || wayId === undefined || typeof wayId === 'number') return null;
    const ways = buildOrbifoldWays(m, true).list || [];
    const w = ways.find((x) => x.id === wayId) || ways.find((x) => x.id === wayId + '.0');
    if (!w || !w.name || !Array.isArray(w.name.ends) || w.name.ends.length !== 1) return null;
    return PLACE_GEN[(namedPlaces(m).find((pl) => pl.id === w.name.ends[0]) || {}).kind] === w.name.kind ? w.name.ends[0] : null;
  }

  /**
   * Where a way's generator is in the picture as it stands: the point a turn keeps, a horocycle's foot, the foot of
   * the picture's middle on the line of a mirror, a glide or a slide. As centre-pop.js's findSpecialTarget gives a
   * place: { kind, p }, and on the hyperbolic plane the slide S that brings p to the middle. Null where the way
   * follows no generator, or one with no place of its own (a slide of the plane), or a horocycle: a point at infinity
   * is brought near by its place (wayPlace, and centre-pop.js's findSpecialTarget, which knows how deep it may go).
   * His note of Wed 16 Dec 2026, 13:03: "if I selected a trajectory like orbit 4 or orbit 6, then just a single click
   * on the reset should center on the generator, so I can orbit it more clearly."
   */
  function wayTarget(wayId, customBase = null) {
    const m = deps.page.view.m;
    const M = wayMatrix(wayId, customBase);
    if (!M) return null;
    const { base } = getTcBase(m, customBase);
    let what = null;
    try {
      const P = base ? picToDomMatrix(m, base) : null, Mpic = P ? toPicIso(m, P, M) : null;
      what = Mpic ? describeIso(m.kind, Mpic) : null;
    } catch { what = null; }
    return isoTargetOf(m.kind, what);
  }

  function horoPeriod(m, X) {
    if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !X || !(X[2] > 1e-9)) return 1;
    const Mi = inv(m.st.view);
    let best = Infinity;
    for (const t of tilesWithin(m.geo, 4.5)) {
      if (t.y !== m.st.root || t.par !== 0) continue;
      const G = mul(t.M, Mi);
      if (Math.abs(G[0] + G[4] + G[8] - 3) > 1e-4) continue;
      const gx = apply(G, X);
      const k = gx[2] / X[2];
      if (!(k > 0.5 && k < 2)) continue;
      if (Math.hypot(gx[0] - k * X[0], gx[1] - k * X[1]) > 1e-3 * (1 + Math.abs(gx[2]))) continue;
      const s = Math.sqrt(Math.max(0, 2 * (G[8] - 1))) / X[2];
      if (s > 0.05 && s < best) best = s;
    }
    return Number.isFinite(best) ? best : 1;
  }

  function resolveSlideLine(m, item) {
    const { base } = getTcBase(m);
    if (!base || !item?.M) return null;
    const P = picToDomMatrix(m, base);
    const Mpic = P ? toPicIso(m, P, item.M) : null;
    const what = Mpic ? describeIso(m.kind, Mpic) : null;
    if (!what || what.type !== 'slide') return null;
    if (m.kind === 'H') {
      let fr = frameOfLine(what.axis);
      const len = what.length || 0;
      if (len > 0) {
        const fwd = mul(fr.F, mul(tx(len), fr.Fi));
        const rev = mul(fr.F, mul(tx(-len), fr.Fi));
        if (matDiff(rev, Mpic) < matDiff(fwd, Mpic)) fr = reversed(fr.F, fr.Fi);
      }
      const mirHit = !m.st.elementary ? findLocalPatternLine(m, fr.F, fr.Fi, 'mirror', 1e-3) : null;
      return mirHit ? { ...fr, len, lockKind: 'mirror' } : { ...fr, len };
    }
    if (m.kind === 'E') return { t: what.axis.dir.slice(), len: what.length || 0 };
    return null;
  }

  function resolvePlayDir(parsed, baseLine) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || !parsed) return null;
    const chartKind = deps.page.view.chartKind;
    const uhp = m.kind === 'H' && isHalfPlane(chartKind);
    const uhpAngle = deps.page.view.uhpAngle || 0;
    const sphereChart = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : 'globe';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
    const { meta } = buildOrbifoldWays(m);

    if (parsed.kind === 'deg') {
      const rad = (parsed.deg * Math.PI) / 180;
      const ux = Math.cos(rad), uy = Math.sin(rad);
      if (m.kind === 'H') {
        if (uhp) {
          if (Math.abs(uy) < 0.15) {
            return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: ux >= 0 ? 1 : -1, len: 0 };
          }
          const cosA = Math.cos(uhpAngle), sinA = Math.sin(uhpAngle);
          const tx0 = cosA * ux + sinA * uy, ty0 = -sinA * ux + cosA * uy;
          const F = frameAt(ORIGIN, [tx0, ty0, 0]);
          const vLen = Math.abs(ux) < 1e-3 ? verticalPeriodAtOrigin(m, uhpAngle) : 0;
          return { F, Fi: inv(F), len: vLen };
        }
        if (chartKind === 'band') {
          const bLine = bandPlayLine(m);
          if (!bLine || !bLine.F) return null;
          return ux >= 0 ? bLine : { ...reversed(bLine.F, bLine.Fi || inv(bLine.F)), len: bLine.len };
        }
        const hDirs = hypLineDirs(m);
        let best = null;
        for (const d of hDirs) {
          if (d.d > 0.15) continue;
          const dot = d.t[0] * ux + d.t[1] * uy;
          if (dot >= Math.cos((1.5 * Math.PI) / 180) && (!best || d.d < best.d - 1e-6 || (Math.abs(d.d - best.d) <= 1e-6 && d.len < best.len))) {
            best = d;
          }
        }
        if (best) return { F: best.F.slice(), Fi: best.Fi.slice(), len: best.len };
        const F = frameAt(ORIGIN, [ux, uy, 0]);
        const Fi = inv(F);
        const mirHit = findLocalPatternLine(m, F, Fi, 'mirror', 0.03);
        const patHit = mirHit || findLocalPatternLine(m, F, Fi, 'cut', 0.03);
        if (patHit) {
          const lockKind = mirHit ? 'mirror' : 'cut';
          const exact = inSenseOf(frameOfLine(patHit.n), F);
          const d = lineAt(exact.F, exact.Fi).d;
          const fl = flowAt(exact.F, exact.Fi);
          const sp = Math.hypot(fl[0], fl[1]);
          const dot = sp > 1e-9 ? (fl[0] * ux + fl[1] * uy) / sp : 0;
          if (d <= 0.15 && dot >= Math.cos((1.5 * Math.PI) / 180)) {
            const len = cachedGeodesicPeriod(m, exact.F, lockKind);
            return { F: exact.F, Fi: exact.Fi, len, lockKind };
          }
        }
        return { F, Fi, len: 0 };
      }
      if (m.kind === 'S') {
        if (sphereChart === 'peirce') {
          const len = parsed.deg % 90 === 0 ? PEIRCE_PERIOD : parsed.deg % 45 === 0 ? PEIRCE_TILE * Math.SQRT2 : 0;
          return { t: [ux, uy], len, pan: true };
        }
        return { axis: [-uy, ux, 0], len: 2 * Math.PI };
      }
      if (m.kind === 'E') {
        if (deps.isFrieze(m)) {
          return { t: [ux >= 0 ? 1 : -1, 0], len: baseLine?.len || 0 };
        }
        if (deps.isRosette(m)) {
          if (ec === 'riemann') return { t: [ux, uy], len: 2 * Math.PI };
          const ro = rosetteOfKey(m.st.rosette);
          return { spin: true, sense: ux >= 0 ? -1 : 1, len: (2 * Math.PI) / (ro ? ro.n : 1) };
        }
        const pick = pickDir(pathDirs(), parsed.deg);
        if (pick) return { t: [pick.t[0], pick.t[1]], len: pick.len };
        return { t: [ux, uy], len: 0 };
      }
    }

    if (parsed.kind === 'horo' && m.kind === 'H') {
      const wantF = parsed.param !== null && meta.horos[parsed.param] ? meta.horos[parsed.param].f : null;
      if (uhp && ((parsed.param === null && !cusped(m.st)) || !cusped(m.st))) {
        return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: 1, len: 0 };
      }
      const sc = scene(m, 6, { cache: false });
      const ideal = (sc.ideal || []).filter((c) => !c.tip && (wantF === null || c.f === wantF)).sort((a, b) => a.X[2] - b.X[2]);
      const pick = ideal[0] || (sc.ideal || []).filter((c) => !c.tip).sort((a, b) => a.X[2] - b.X[2])[0];
      if (pick && pick.X) return { horo: true, X: pick.X.slice(), sense: 1, len: horoPeriod(m, pick.X) };
      if (uhp) return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: 1, len: 0 };
      return null;
    }

    if (parsed.kind === 'orbit') {
      const target = pickOrbitTarget(m, meta, parsed.param, parsed.index);
      if (!target) return null;
      const n = target.order || 1;
      if (m.kind === 'H') return { orbit: true, p: unitPt(target.p), sense: 1, len: (2 * Math.PI) / n };
      if (m.kind === 'S') return { axis: [target.p[0], target.p[1], target.p[2]], len: (2 * Math.PI) / n, pan: false };
      if (m.kind === 'E') {
        if (ec === 'riemann') {
          const R = riemannViewOf();
          const disc = deps.getDisc();
          const pv = disc?.paintView?.();
          const ge = pv?.euclidGeom || euclidChartGeom('riemann', pv?.W || 800, pv?.H || 600, { subtype: deps.isRosette(m) ? 'rosette' : 'wallpaper' });
          const stR = ge?.stereoR || 2.1;
          const ax = target.p[0] / stR, ay = target.p[1] / stR, a2 = ax * ax + ay * ay, iv = 1 / (1 + a2);
          const q = [2 * ax * iv, 2 * ay * iv, (1 - a2) * iv];
          const axis = R ? normVec3(apply3(R, q)) : q;
          return { axis, len: (2 * Math.PI) / n, orbit: true };
        }
        return { orbit: true, orbitAt: [target.p[0], target.p[1], 1], sense: 1, len: (2 * Math.PI) / n };
      }
    }

    if (parsed.kind === 'mirror') {
      const hit = pickMirrorLine(m, meta, parsed.param);
      if (hit) {
        if (m.kind === 'H') {
          const fr = refineFrameToPatternLine(m, frameOfLine(hit.what.axis), 'mirror', 1e-3);
          const len = cachedGeodesicPeriod(m, fr.F, 'mirror');
          return { ...fr, len, lockKind: 'mirror' };
        }
        if (m.kind === 'E') {
          const t = hit.what.axis.dir;
          const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
          return { t: [t[0], t[1]], len: match && match.off < 2 ? match.len : (baseLine?.len || 0) };
        }
        if (m.kind === 'S') return { axis: hit.what.axis.slice(), len: 2 * Math.PI, pan: false };
      }
      const sc = scene(m, 4, { cache: false });
      if (m.kind === 'H') {
        let bestN = null, bestD = Infinity;
        for (const l of sc.lines || []) {
          if (!l.mirror || !l.n) continue;
          const d = Math.abs(l.n[2]);
          if (d < bestD) { bestD = d; bestN = l.n; }
        }
        if (!bestN) {
          for (const sg of sc.segs || []) {
            if (!Array.isArray(sg) || sg.length < 2) continue;
            const n = unitLn(mcross(sg[0], sg[1]));
            const d = Math.abs(n[2]);
            if (Number.isFinite(d) && d < bestD) { bestD = d; bestN = n; }
          }
        }
        if (bestN) {
          const fr = refineFrameToPatternLine(m, frameOfLine(bestN), 'mirror', 1e-3);
          const len = cachedGeodesicPeriod(m, fr.F, 'mirror');
          return { ...fr, len, lockKind: 'mirror' };
        }
      } else if (m.kind === 'E') {
        let best = null, bestD = Infinity;
        for (const l of sc.lines || []) {
          if (!l.mirror || !l.t) continue;
          const d = l.p ? Math.hypot(l.p[0], l.p[1]) : 0;
          if (d < bestD) { bestD = d; best = l; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const t = [best.t[0] / h, best.t[1] / h];
          const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
          return { t, len: match && match.off < 2 ? match.len : (baseLine?.len || 0) };
        }
      } else if (m.kind === 'S') {
        let best = null, bestD = Infinity;
        for (const mr of sc.mirrors || []) {
          const d = Math.abs(mr.n[2]);
          if (d < bestD) { bestD = d; best = mr; }
        }
        if (best) return { axis: [best.n[0], best.n[1], best.n[2]], len: 2 * Math.PI, pan: false };
      }
    }

    if (parsed.kind === 'handle') {
      const item = parsed.param !== null ? meta.handles[parsed.param] : meta.handles[0];
      const sl = resolveSlideLine(m, item);
      if (sl) return sl;
    }

    if (parsed.kind === 'slide' || parsed.kind === 'trans') {
      const item = parsed.param !== null ? meta.slides[parsed.param] : meta.slides[0];
      const sl = resolveSlideLine(m, item);
      if (sl) return sl;
    }

    if (parsed.kind === 'glide') {
      const { base } = getTcBase(m);
      const item = parsed.param !== null ? meta.glides[parsed.param] : meta.glides[0];
      if (base && item?.M) {
        const P = picToDomMatrix(m, base);
        const Mpic = P ? toPicIso(m, P, item.M) : null;
        const what = Mpic ? describeIso(m.kind, Mpic) : null;
        if (what && what.type === 'glide') {
          const stepLen = what.length || 0;
          if (m.kind === 'H') return { ...frameOfLine(what.axis), len: 2 * stepLen, genLen: stepLen };
          if (m.kind === 'E') {
            const t = what.axis.dir;
            const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
            return { t: [t[0], t[1]], len: match && match.off < 2 ? match.len : 2 * stepLen, genLen: stepLen };
          }
        }
      }
      if (m.kind === 'H' && !m.st.elementary) {
        const W = weaveNow(m);
        const tiles = scene(m, 3.6, { cache: false }).tiles || [];
        if (W) {
          const reach = cuspReach(m, W);
          let best = null;
          for (const l of linesOf(m, W, tiles, 3.2)) {
            const c = W.classes[l.k];
            if (!c || !c.glide || !l.n || reach[l.k] > UPRIGHT.DEEP) continue;
            const d = Math.abs(l.n[2]), len = 2 * c.len;
            if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && len < best.len)) best = { d, len, genLen: c.len, n: l.n };
          }
          if (best) return { ...frameOfLine(best.n), len: best.len, genLen: best.genLen };
        }
      } else if (m.kind === 'E') {
        const sc = scene(m, 4, { cache: false });
        let best = null, bestD = Infinity;
        for (const g of sc.glides || []) {
          if (!g.t) continue;
          if (item?.t && Math.abs(g.t[0] * item.t[0] + g.t[1] * item.t[1]) < 0.9) continue;
          const d = g.p ? Math.hypot(g.p[0], g.p[1]) : 0;
          if (d < bestD) { bestD = d; best = g; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const len = baseLine?.len || 0;
          return { t: [best.t[0] / h, best.t[1] / h], len, genLen: best.step || (len > 0 ? len / 2 : 0) };
        }
      }
    }

    if (parsed.kind === 'cut') {
      const target = pickCutTarget(m, meta, parsed.param);
      if (target) return target;
    }

    if (parsed.kind === 'spin' || parsed.kind === 'cw' || parsed.kind === 'ccw') {
      const sense = parsed.kind === 'cw' ? -1 : 1;
      if (m.kind === 'S') return { axis: [0, 0, sense], len: 2 * Math.PI, pan: false };
      if (m.kind === 'E') {
        if (deps.isFrieze(m)) return { t: [parsed.kind === 'ccw' ? -1 : 1, 0], len: baseLine?.len || 0 };
        if (deps.isRosette(m)) {
          const ro = rosetteOfKey(m.st.rosette);
          return { spin: true, sense, len: ec === 'riemann' ? 2 * Math.PI : (2 * Math.PI) / (ro ? ro.n : 1) };
        }
        if (ec === 'riemann') return { spin: true, sense, len: 2 * Math.PI };
      }
    }

    return null;
  }
  /** Convert a flat Play line into a sphere-fixed 3D rotation axis in view space on Riemann's sphere (n-1214-213820). */
  function riemannizeLine(line, m) {
    if (!line || !m || m.kind !== 'E') return line;
    const R = riemannViewOf();
    if (!R) return line;
    if (line.spin) {
      return { ...line, axis: normVec3(apply3(R, [0, 0, line.sense || 1])), len: line.len || 2 * Math.PI };
    }
    if (line.axis) return line;
    if (line.t) {
      return { ...line, axis: normVec3(apply3(R, [-line.t[1], line.t[0], 0])), len: 2 * Math.PI };
    }
    return line;
  }
  const lineNow = (opts = null) => {
    const line = goLine(opts);
    const applied = isOwnPath(path) ? line : applyPath(line, path, pathCtx());
    return riemannizeLine(applied, deps.page.view.m);
  };
  /** A hyperbolic line turned round: the same line, gone along the other way (play-path.js, applyPath). */
  const turnedRound = (line) => applyPath({ F: line.F, Fi: line.Fi || inv(line.F), len: line.len }, { rate: -1, dir: null }, { kind: 'H' });
  const getPath = () => ({ rate: path.rate, dir: path.dir });
  /** Set Play's path. A slide that goes on takes it at once: its pace now, its line when the picture is at rest. */
  function setPath(p, quiet = false) {
    const next = normPath(p);
    if (next.rate === path.rate && next.dir === path.dir) return false;
    // (what of a path changes the line itself: its sense, where the picture can be turned round, and the selected
    // direction/trajectory. A pace alone is the same line gone along faster or slower.)
    const can = pathCan(pathCtx(false));
    const prevRate = path.rate;
    const turned = (can.reverse || (deps.page.view.m?.kind === 'H' && isHalfPlane(deps.page.view.chartKind) && next.dir !== null)) && (next.rate < 0) !== (path.rate < 0);
    const aimed = can.dir && next.dir !== path.dir;
    path = next;
    // The line of a stop (a hyperbolic surface's) is kept: turned round where the path now goes the other way.
    // Until Wed 9 Dec 2026 any change of the path let it go, and so did every pace but the page's own (goOn): at
    // four times, or after the pace's slider had been touched, 433 set out another way at each press. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".
    flushPendingStop();
    if (aimed) lastStoppedLine = null;
    else if (lastStoppedLine && turned) lastStoppedLine = { ...lastStoppedLine, ...turnedRound(lastStoppedLine) };
    // (a heading the visitor has changed himself is no flip for the record of Play's headings)
    if (lastPlayHeading && (turned || aimed)) lastPlayHeading.dirDeg = null;
    const q = play && play.kind === 'go' ? play : held ? held.q : null;       // (a slide that waits takes it too)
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

  /** The closed lines of the surface as its numbers stand (the picture's weave, or one made for Play): null if it knows none. */
  function weaveNow(m) {
    const wv = deps.getWeave();
    const WEAVE = deps.getWeaveOpts();
    const atKey = encode(m);
    let W = wv && wv.W && wv.at === atKey && wv.W.classes
      ? wv.W
      : cachedWeave && cachedWeave.at === atKey && cachedWeave.W && cachedWeave.W.classes
        ? cachedWeave.W
        : weave(m, null, WEAVE);
    if (!(W.lmin > 0)) W = deps.looseWeave();
    if (W && W.classes && W.classes.length) cachedWeave = { at: atKey, W };
    if (!W.classes || !W.classes.length) return null;
    return W;
  }

  /**
   * The pattern's own closed line that the frame F lies along, to the last digit and in F's sense (play-keep.js,
   * snapTo): of the lines `len` long in sight of the middle, as the disc's Play looks for them. Null if none is there.
   */
  function lineAlong(F, len) {
    const m = deps.page.view.m;
    const W = weaveNow(m);
    if (!W) return null;
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    return snapTo(F, linesOf(m, W, tiles, 3.2).filter((l) => { const c = W.classes[l.k]; return Math.abs((c.glide ? 2 * c.len : c.len) - len) < 1e-6; }));
  }

  const chartKeyFor = (m) => (m.kind === 'S' ? deps.getSphereChart() : m.kind === 'E' ? 'plane' : deps.page.view.chartKind);

  function goLine(opts = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return null;
    const sphereChart = deps.getSphereChart(), chartKind = deps.page.view.chartKind, uhpAngle = deps.page.view.uhpAngle;
    const chartKey = chartKeyFor(m), ck = playCacheKey(m, chartKey, uhpAngle);
    if (!(opts && opts.uncached)) {
      const hit = lookupCachedLine(m, chartKey, uhpAngle, playViewSig(m));
      if (hit) return hit;
    }
    const cacheRet = (v) => { storeWarmLine(ck, v); return v; };
    if (m.kind === 'S') {
      if (sphereChart === 'peirce') return cacheRet({ t: [-1, 0], len: PEIRCE_PERIOD, pan: true });
      let top = null;
      for (const c of scene(m, 2).cones) {
        if (c.port && !c.corner) continue;
        const n = deps.orderAt(c.f);
        if (!marked(n)) continue;
        if (!top || n > top.n || (n === top.n && Math.abs(c.p[1]) > Math.abs(top.p[1]) + 1e-9)) top = { n, p: c.p };
      }
      const a = top ? top.p : [0, 1, 0], sg = a[1] > 0 ? -1 : 1;
      return cacheRet({ axis: [sg * a[0], sg * a[1], sg * a[2]], len: (2 * Math.PI) / (top ? top.n : 1) });
    }
    // (on the band the sheet slides along the strip: by the line the picture stands on, whose repeat is the picture's)
    if (m.kind === 'H' && chartKind === 'band') return cacheRet(bandPlayLine(m));
    if (m.kind === 'H' && isHalfPlane(chartKind)) {
      // High in the pointed end even the closest closed line can be several units
      // sideways. Come back down the cusp first, then look for the upright circuit.
      if (cusped(m.st) && cuspDepth(m) > CUSP_DEPTH_MAX) {
        const descent = uhpHighCuspLine(m, uhpAngle);
        if (descent) return cacheRet(descent);
      }
      const vLen = verticalPeriodAtOrigin(m, uhpAngle);
      if (vLen > 0) {
        const F = frameAt(ORIGIN, [Math.sin(uhpAngle), Math.cos(uhpAngle), 0]);
        return cacheRet({ F, Fi: inv(F), len: vLen });
      }
    }
    if (deps.isRosette(m)) {
      const ro = rosetteOfKey(m.st.rosette);
      return cacheRet({ spin: true, len: (2 * Math.PI) / (ro ? ro.n : 1) });
    }
    if (m.kind === 'H' && standsMid(m.st, m.st.home)) {
      const on = lineUnder(m.geo);
      if (on) return cacheRet({ ...frameOfLine(on.n), len: on.len });
    }
    const W = weaveNow(m);
    if (!W) return null;
    if (m.kind === 'E') {
      let k0 = 0;
      W.classes.forEach((c, k) => { if (c.len < W.classes[k0].len - 1e-9) k0 = k; });
      const l = linesOf(m, W, null, 4).find((q) => q.k === k0);
      if (!l) return null;
      const s = l.t[0] > 1e-9 || (Math.abs(l.t[0]) <= 1e-9 && l.t[1] < 0) ? -1 : 1;
      const h = Math.hypot(l.t[0], l.t[1]) || 1;
      return cacheRet({ t: [(s * l.t[0]) / h, (s * l.t[1]) / h], len: W.classes[k0].len });
    }
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    if (isHalfPlane(chartKind)) {
      const pick = uprightLine(m, W, tiles, [Math.sin(uhpAngle), Math.cos(uhpAngle), 0], widerWeave);
      if (pick) return cacheRet({ F: pick.F, Fi: inv(pick.F), len: pick.len });
      return uhpHighCuspLine(m, uhpAngle, false);
    }
    // Disc & Klein: shortest cusp-safe closed geodesic nearest the middle (fallback within UPRIGHT.DEEP).
    const reach = cuspReach(m, W);
    let best = null, bestAny = null;
    for (const l of linesOf(m, W, tiles, 3.2)) {
      const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, off = Math.abs(l.n[2]);
      if (!bestAny || len < bestAny.len - 1e-6 || (len < bestAny.len + 1e-6 && off < bestAny.off)) bestAny = { len, off, n: l.n };
      if (!(reach[l.k] > UPRIGHT.DEEP) && (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off))) best = { len, off, n: l.n };
    }
    best = best || bestAny;
    return best ? cacheRet({ ...frameOfLine(best.n), len: best.len }) : null;
  }

  function hasWarmLine() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return true;
    return !!lookupCachedLine(m, chartKeyFor(m), deps.page.view.uhpAngle, playViewSig(m));
  }

  function prewarmPlay() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || hasWarmLine()) return false;
    return !!goLine();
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
        if (play !== q || m !== deps.page.view.m || q.coast || q.resync || q.blend || q.lead || q.blocked) return;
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
    if (held) { play = held.q; held = null; if (!play) { syncGo(); if (deps.deferAddress) deps.deferAddress(); else deps.address(); return; } }
    if (!play) return;
    const prevPlay = play;
    finishMotion(prevPlay);
    const m = deps.page.view.m;
    play = null;
    if (m && m.kind === 'E' && m.euclid) deps.fenceFlat();
    // (the picture is settled before the line is kept: it is then told from the tile under its middle, other numbers
    // for the same picture, and those are the numbers it rests with)
    deps.settleAll();
    if (prevPlay.kind === 'go' && m) {
      const liveDir = computePlayDirDeg(prevPlay, m.kind);
      const vk = playViewKey(m);
      const ps = playPoseSig(m);
      lastPlayHeading = {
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
        lastStoppedLine = {
          dir: path.dir,
          viewKey: vk,
          gone: deps.page.view.gone.slice(),
          F: (prevPlay.lead?.prev || prevPlay.F).slice(),
          Fi: inv(prevPlay.lead?.prev || prevPlay.F),
          len: prevPlay.len || 0,
          genLen: prevPlay.genLen || 0,
          lockKind: prevPlay.lockKind || null,
        };
      } else {
        lastStoppedLine = null;
      }
    } else {
      lastStoppedLine = null;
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
      pendingStop = () => {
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
    if (lastPlayHeading) lastPlayHeading.hadDrag = true;
    lastStoppedLine = null;
    if (!play) return;
    play.hadDrag = true;
    if (play.kind !== 'go') { stopPlay(); return; }
    const m = deps.page.view.m;
    if (m && m.kind === 'H') {
      // (the hand finds the slide on a line this far from the middle: ride asks, at each step the hand makes)
      if (!play.resync) { play.why = 'hand'; play.farWas = play.F && !play.lead ? lineAt(play.F, play.Fi).d : 0; }
      // The old target has moved. Drift out of its approach into the chart's own
      // upright slide while the hand is down. Release will choose from the new pose.
      if (play.lead && isHalfPlane(deps.page.view.chartKind)) {
        play.coast = coasting(play);
        play.rise = 0;
        play.F = play.lead.F1; play.Fi = inv(play.F);
        play.lead = null;
      }
      play.blend = null;
      play._probeSkip = 0;
      play.lap = null;
      play.anchor = null;
      play.resync = true;
    }
  }

  function probeLineCusp(m, F, horizon = PLAY.CUSP_LOOK_HORIZON, steps = PLAY.CUSP_LOOK_STEPS) {
    if (!m || m.kind !== 'H' || !m.geo || !F || !cusped(m.st) || !m.st.view.every(Number.isFinite)) {
      return { d0: -Infinity, maxD: -Infinity, dEnd: -Infinity, blockedAt: Infinity };
    }
    const Fi = inv(F), fl = flowAt(F, Fi), sp = Math.hypot(fl[0], fl[1]);
    const effHorizon = Math.max(0.08, Math.min(horizon, 0.75 / Math.max(1, sp)));
    const ds = effHorizon / steps, S = mul(F, mul(tx(ds), Fi));
    const snap = snapGeoPose(m);
    const d0 = cuspDepth(m);
    let maxD = d0, dEnd = d0, blockedAt = Infinity;
    try {
      for (let k = 1; k <= steps; k++) {
        stepAndSettleProbe(m, S);
        if (!m.st.view.every(Number.isFinite) || !placed(m)) { blockedAt = k * ds; maxD = Infinity; break; }
        const dk = cuspDepth(m);
        if (dk > maxD) maxD = dk;
        dEnd = dk;
        if (dk > Math.max(CUSP_DEPTH_MAX - 0.02, d0 - 1e-4)) { blockedAt = k * ds; break; }
      }
    } finally {
      restoreGeoPose(m, snap);
    }
    return { d0, maxD, dEnd, blockedAt };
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
    if (path.dir !== null || !lineF) {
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

  function needsCuspRedirect(probe, lineDist, dNow = probe.d0) {
    if (!probe || !(dNow > -Infinity)) return false;
    if (probe.blockedAt < Infinity) return true;
    if (probe.maxD >= PLAY.CUSP_HARD_LIMIT) return true;
    if (probe.maxD > PLAY.CUSP_AVOID_DEPTH && probe.dEnd >= probe.d0 - 0.025) return true;
    if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45 && lineDist > PLAY.CUSP_FAR_LINE) return true;
    return false;
  }

  function pickCuspSafeLine(m, Fcur) {
    if (!m || m.kind !== 'H') return null;
    const W0 = weaveNow(m);
    if (!W0) return null;
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const curFlow = Fcur ? flowAt(Fcur, inv(Fcur)) : null;
    const curSp = curFlow ? Math.hypot(curFlow[0], curFlow[1]) : 0;
    const curDir = curSp > 1e-9 ? [curFlow[0] / curSp, curFlow[1] / curSp] : null;
    const dNow = cuspDepth(m);

    const gather = (W, R) => {
      const list = [];
      if (!W || !W.classes || !W.classes.length) return list;
      const reach = cuspReach(m, W);
      for (const l of linesOf(m, W, tiles, R)) {
        const c = W.classes[l.k];
        if (!c || !l.n) continue;
        const len = c.glide ? 2 * c.len : c.len;
        if (reach[l.k] > UPRIGHT.DEEP || len > UPRIGHT.LEN_MAX) continue;
        const Fraw = frameOn(l.n);
        const cand = Fcur ? inSenseOf({ F: Fraw, Fi: inv(Fraw), len, reach: reach[l.k] }, Fcur) : { F: Fraw, Fi: inv(Fraw), len, reach: reach[l.k] };
        const d = lineAt(cand.F, cand.Fi).d;
        const fl = flowAt(cand.F, cand.Fi);
        const sp = Math.hypot(fl[0], fl[1]) || 1;
        const dot = curDir ? (fl[0] * curDir[0] + fl[1] * curDir[1]) / sp : 1;
        const turn = curDir ? Math.acos(Math.max(-1, Math.min(1, dot))) : 0;
        const pre = 1.4 * d + 1.2 * turn + 0.35 * Math.max(0, reach[l.k] - 0.5) + 0.04 * len;
        list.push({ F: cand.F, Fi: cand.Fi, len, reach: reach[l.k], d, turn, fl, pre });
      }
      return list;
    };

    let cands = gather(W0, 3.2);
    const hasClose0 = cands.some((c) => c.d <= 1.25);
    if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45 || !hasClose0) {
      const W1 = widerWeave(3.5);
      if (W1 && W1.classes && W1.classes.length) {
        cands = cands.concat(gather(W1, 2.2));
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a.pre - b.pre);
    const shortlist = [];
    const seen = new Set();
    for (const c of cands) {
      const key = `${Math.round(c.d * 50)}:${Math.round(c.fl[0] * 30)}:${Math.round(c.fl[1] * 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shortlist.push(c);
      if (shortlist.length >= 14) break;
    }

    let bestSafe = null;
    let bestFallback = null;
    const evalCandidate = (cand, turnPenalty = 0) => {
      const p = probeLineCusp(m, cand.F);
      const isSafe = p.blockedAt === Infinity && p.maxD <= PLAY.CUSP_HARD_LIMIT && (p.maxD <= PLAY.CUSP_AVOID_DEPTH || p.dEnd < p.d0 - 0.02);
      const farPen = cand.d > PLAY.CUSP_FAR_LINE ? 1.5 * (cand.d - PLAY.CUSP_FAR_LINE) : 0;
      const score = 1.4 * cand.d + 1.2 * cand.turn + turnPenalty + 0.35 * Math.max(0, p.maxD - 1.2) + 0.04 * cand.len + farPen;
      if (isSafe) {
        if (!bestSafe || score < bestSafe.score) bestSafe = { ...cand, probe: p, score };
      } else if (p.blockedAt === Infinity) {
        const fbScore = (p.dEnd - p.d0) * 3 + p.maxD + 0.3 * cand.d + 0.2 * cand.turn;
        if (!bestFallback || fbScore < bestFallback.fbScore) bestFallback = { ...cand, probe: p, fbScore };
      }
    };

    for (const c of shortlist) evalCandidate(c, 0);
    if (!bestSafe && curDir) {
      for (const c of shortlist.slice(0, 8)) {
        const rev = reversed(c.F, c.Fi);
        const turn = Math.PI - c.turn;
        evalCandidate({ ...c, F: rev.F, Fi: rev.Fi, turn }, 0.8);
      }
    }
    const chosen = bestSafe || bestFallback;
    return chosen ? { F: chosen.F, Fi: chosen.Fi, len: chosen.len } : null;
  }

  /**
   * Choose a cusp-safe closed geodesic near ORIGIN aligned with a swipe's math direction `dir = [ux, uy]`
   * (n-1214-155443). Falls back to the exact geodesic through ORIGIN along `dir` when no closed line aligns closely.
   */
  function pickDirectedLine(m, dir) {
    if (!m || m.kind !== 'H' || !dir) return null;
    const spD = Math.hypot(dir[0], dir[1]);
    if (!(spD > 1e-9)) return null;
    const ux = dir[0] / spD, uy = dir[1] / spD;
    const exact = () => { const F = frameAt(ORIGIN, [ux, uy, 0]); return { F, Fi: inv(F), len: 0 }; };
    const W0 = weaveNow(m);
    if (!W0) return exact();
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const isCusped = cusped(m.st);
    const dNow = isCusped ? cuspDepth(m) : -Infinity;

    const gather = (W, R) => {
      const list = [];
      if (!W || !W.classes || !W.classes.length) return list;
      const reach = cuspReach(m, W);
      for (const l of linesOf(m, W, tiles, R)) {
        const c = W.classes[l.k];
        if (!c || !l.n) continue;
        const len = c.glide ? 2 * c.len : c.len;
        if (reach[l.k] > UPRIGHT.DEEP || len > UPRIGHT.LEN_MAX) continue;
        let F = frameOn(l.n), Fi = inv(F);
        let fl = flowAt(F, Fi);
        const sp = Math.hypot(fl[0], fl[1]);
        if (!(sp > 1e-9)) continue;
        if (fl[0] * ux + fl[1] * uy < 0) {
          const r = reversed(F, Fi);
          F = r.F; Fi = r.Fi;
          fl = [-fl[0], -fl[1]];
        }
        const d = lineAt(F, Fi).d;
        if (!(d <= 0.95)) continue;
        const dot = Math.max(-1, Math.min(1, (fl[0] * ux + fl[1] * uy) / sp));
        const angErr = Math.acos(dot);
        const farPen = d > 0.4 ? 2.5 * (d - 0.4) : 0;
        const score = 3.5 * angErr + 1.2 * d + 0.01 * len + farPen;
        list.push({ F, Fi, len, d, angErr, score, fl });
      }
      return list;
    };

    let cands = gather(W0, 3.2);
    const hasTight = (list, maxErr, maxD) => list.some((c) => c.angErr <= maxErr && c.d <= maxD);
    if (!hasTight(cands, 0.10, 0.45)) {
      const W1 = widerWeave(3.5);
      if (W1 && W1.classes && W1.classes.length) cands = cands.concat(gather(W1, 2.2));
    }
    if (!hasTight(cands, 0.14, 0.45)) {
      const W2 = widerWeave(4.5);
      if (W2 && W2.classes && W2.classes.length) cands = cands.concat(gather(W2, 2.2));
    }
    if (!cands.length) return exact();
    cands.sort((a, b) => a.score - b.score);

    const shortlist = [];
    const seen = new Set();
    for (const c of cands) {
      if (c.angErr > 0.38) continue;
      const key = `${Math.round(c.d * 50)}:${Math.round(c.fl[0] * 30)}:${Math.round(c.fl[1] * 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shortlist.push(c);
      if (shortlist.length >= 10) break;
    }
    if (!shortlist.length) return exact();
    if (!isCusped) return { F: shortlist[0].F, Fi: shortlist[0].Fi, len: shortlist[0].len };
    for (const c of shortlist) {
      const p = probeLineCusp(m, c.F);
      const safe = p.blockedAt === Infinity && p.maxD <= PLAY.CUSP_HARD_LIMIT && (p.maxD <= PLAY.CUSP_AVOID_DEPTH || p.dEnd < p.d0 - 0.02);
      if (safe) return { F: c.F, Fi: c.Fi, len: c.len };
    }
    if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
      const Fdir = frameAt(ORIGIN, [ux, uy, 0]);
      return pickCuspSafeLine(m, Fdir) || exact();
    }
    return exact();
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
    const q = play;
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
    const q = play && play.kind === 'go' ? play : held ? held.q || held : null;
    return q ? { until: q.until, speed: q.customV ? q.v : q.speed || 0 } : null;
  }

  /** The slide that goes on, set aside as it stands. */
  function waitNow() {
    finishMotion(play);
    held = { q: play, ...asked() };
    play = null;
  }

  /** What is in sight may have changed (page.js: the pane in front, the book over it): Play waits while the pattern is not, and goes on when it is. */
  function sightChanged() {
    if (!seen()) { if (play && play.kind === 'go' && !deps.page.layout.decomposing) waitNow(); return; }
    if (!held) return;
    const h = held;
    held = null;
    if (!h.q) { goOn(true, h.until, h.speed); return; }
    play = h.q;
    play.rise = 0; play.coast = null; play.lastS = null;                      // (it stood still: it takes up its pace as any start does)
    watchMotion(play, 'start', isHalfPlane(deps.page.view.chartKind) ? deps.page.view.uhpAngle : 0);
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
    held = { q: null, until, speed };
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
    if (play) {
      if (!canPlay()) return;
      if (play.kind === 'go') toggleByHand();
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
      && lastStoppedLine
      && lastStoppedLine.dir === path.dir
      && lastStoppedLine.viewKey === stopVk
      && lastStoppedLine.gone.every((v, i) => v === goneNow[i])
      && !(lastPlayHeading && lastPlayHeading.hadDrag)
    ) {
      line = {
        F: lastStoppedLine.F.slice(),
        Fi: lastStoppedLine.Fi.slice(),
        len: lastStoppedLine.len,
        genLen: lastStoppedLine.genLen || 0,
        lockKind: lastStoppedLine.lockKind || null,
      };
    }
    lastStoppedLine = null;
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
    play = {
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
    if (m.kind === 'H') applyUhpLeadToPlay(play, line.F, line.len, chartKind, uhpAngle);
    watchMotion(play, 'start', isHalfPlane(chartKind) ? uhpAngle : 0);
    const dirDeg = computePlayDirDeg(play, m.kind);
    play.dirDeg = dirDeg;
    const nextViewKey = playViewKey(m);
    const nextPoseSig = playPoseSig(m);
    const sl = deps.getSkipLog();
    if (
      lastPlayHeading
      && lastPlayHeading.viewKey === nextViewKey
      && lastPlayHeading.viewSigAtStop === nextPoseSig
      && !lastPlayHeading.hadDrag
      && lastPlayHeading.dirDeg !== null
      && dirDeg !== null
    ) {
      const deltaDeg = Math.round(playAngleDeltaDeg(lastPlayHeading.dirDeg, dirDeg) * 10) / 10;
      if (deltaDeg > 20) {
        const flipDetail = { prevDirDeg: lastPlayHeading.dirDeg, nextDirDeg: dirDeg, deltaDeg };
        if (sl && typeof sl.recordEvent === 'function') sl.recordEvent('play-dir-flip', flipDetail);
        if (typeof deps.onPlayDirFlip === 'function') deps.onPlayDirFlip(flipDetail);
      }
    }
    lastPlayHeading = { viewKey: nextViewKey, viewSigAtStop: null, dirDeg, hadDrag: false };
    if (sl && typeof sl.recordEvent === 'function') {
      sl.recordEvent('play', { to: 'on', startedAt, v: Number(play.v.toFixed(3)), ...(dirDeg !== null ? { dirDeg } : {}) });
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
    play = {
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
    const q = play;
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
          if (why !== 'path' && !isUhp && path.dir === null) line = inSenseOf(line, q.F);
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
    getPlay: () => play,
    pausePattern, togglePrintPaused, setPrintPaused, isPrintPaused: () => printPaused, syncAnimPause,
    clearPlay: () => { pendingStop = null; play = null; held = null; lastStoppedLine = null; },
    /** Play is on: it goes, or it waits for the pattern to be in sight. */
    isOn,
    isWaiting: () => !!held,
    asked,
    sightChanged,
    takeUp,
    refreshSpeed: () => {
      if (!seen()) return;
      const q = play && play.kind === 'go' ? play : held ? held.q : null;
      if (q && !q.customV) q.v = goSpeed(q);
    },
    playSummary: () => (play ? {
      kind: play.kind,
      prepared: play.prepared || 0,
      done: play.done,
      total: play.total || 0,
      back: !!play.back,
      len: play.len || 0,
      laps: play.laps || 0,
      lead: !!play.lead,
      motion: play.motion?.summary() ?? null,
      // (the half-plane's lead before the slide as it now goes: the turn the screen showed, how far the line's foot
      // was from the middle, how long it took; null on another chart)
      led: play.led ? { turn: play.led.turn, h: play.led.h, ms: play.led.ms } : null,
      v: play.v || 0,
      dirDeg: computePlayDirDeg(play, deps.page.view.m?.kind),
      spin: !!play.spin,
      pan: !!play.pan,
      horo: !!play.horo,
      orbit: !!play.orbit,
      F: play.kind === 'go' && play.F ? play.F.slice() : null,
      axis: play.axis ? play.axis.slice() : null,
      t: play.t ? play.t.slice() : null,
      X: play.X ? play.X.slice() : null,
      p: play.p ? play.p.slice() : null,
      orbitAt: play.orbitAt ? play.orbitAt.slice() : null,
      sense: play.sense || 1,
      resync: !!play.resync,
      blocked: play.blocked || 0,
      avoiding: !!play.blend,
      // (under a hand: how often the slide stayed on its line, how often a line was chosen anew, and how many of the
      // hand's steps the line rode along with)
      kept: play.kept || 0,
      anew: play.anew || 0,
      rode: play.rode || 0,
      slipped: !!play.slipped,
      dirFlips: play.dirFlips || 0,
      lastDirFlip: play.lastDirFlip || null,
      off: play.off === undefined ? null : play.off,                        // (the last line kept: how far the carried one was from the pattern's own; -1 if none was found)
      lap: play.lap ? { at: play.lap.at, next: play.lap.next, miss: play.lap.miss } : null,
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
      const q = play && play.kind === 'go' && !play.resync ? play : lineNow();
      const ownDeg = computePlayDirDeg({ kind: 'go', ...goLine() }, m?.kind);
      const activeDeg = computePlayDirDeg({ kind: 'go', ...q }, m?.kind);
      const orbitDeg = play && play.kind === 'go' ? -(((play.orbitAng || 0) * 180) / Math.PI) : 0;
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
      const q = play && play.kind === 'go' && !play.resync ? play : lineNow();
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
