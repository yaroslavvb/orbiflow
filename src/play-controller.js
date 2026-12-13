// play-controller.js — Continuous geodesic/axial Play animation (`goOn`, `goLine`, `stepPlay`,
// `relap`, `handOnPlay`, `carryPlay`, `playAt`) extracted cleanly from `page.js`.

import { PEIRCE_PERIOD } from './sphere-chart.js';
import { RING_KAPPA } from './euclid-chart.js';
import { leadUpright, lapOf, PLAY_RISE_MS, slideTime, approachTime, approachFraction } from './play.js';
import { createPlayMotion } from './play-motion.js';
import { rodrigues } from './sphere.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { uprightLine, UPRIGHT, frameOn } from './play-line.js';
import { PLAY_CACHE } from './play-cache-data.js';
import { PATH0, normPath, isOwnPath, pathCan, applyPath, dirTicks } from './play-path.js';
import { refoot, snapTo, inSenseOf, lineAt, tooFar, flowAt, reversed } from './play-keep.js';
import {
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
  tidy,
  unitPt,
  straightStep,
  partStep,
  turnAbout,
  slideRound,
} from './hyp.js';
import { cusped, funnelled, tilesWithin, standsMid, lineUnder, tileHere } from './tree.js';
import {
  encode,
  pan,
  shift,
  settle,
  refreshView,
  restand,
  cuspDepth,
  CUSP_DEPTH_MAX,
  CUSP_DEPTH_MAX_UHP,
  funnelDepth,
  FUNNEL_DEPTH_MAX,
  placed,
} from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf, cuspReach } from './weave.js';
import { marked } from './marks.js';
import { rosetteOfKey, ROSETTE_CELL } from './euclidean.js';

export const PLAY = {
  REACH_PX: 26,
  REACH_MIN: 0.12,
  REACH_MAX: 1.3,
  SWING_MAX: 24,
  MS: [520, 420, 110, 3200],
  V: 0.45,
  UHP: 0.45,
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
  if (kind === 'H' || (!kind && q.F)) {
    if (!q.F) return null;
    const fl = flowAt(q.F, q.Fi || inv(q.F));
    if (!fl || !Number.isFinite(fl[0]) || !Number.isFinite(fl[1])) return null;
    fx = fl[0]; fy = fl[1];
  } else if (kind === 'E') {
    if (q.spin || !q.t) return null;
    fx = q.t[0]; fy = q.t[1];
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
  const deg = Math.round((Math.atan2(fy, fx) * 180 / Math.PI) * 10) / 10;
  return deg === 0 ? 0 : deg;
}

function playAngleDeltaDeg(a, b) {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return Math.abs(d);
}

export function playCacheKey(m, chartKind, uhpAngle = 0) {
  if (!m || m.kind === 'B') return '';
  const a = m.kind === 'H' && chartKind === 'uhp' ? round9(uhpAngle) : 0;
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
  const seen = () => { const m = deps.getModel(); return !!m && m.kind !== 'B' && deps.isShown2() && !deps.isDecomposing() && !(deps.isCovered && deps.isCovered()); };
  let printPaused = false;                              // (the print itself held still: Space, pausePattern)
  let lastPlayHeading = null;
  let lastStoppedLine = null;
  const playViewKey = (m) => {
    if (!m || m.kind === 'B') return '';
    const ck = typeof deps.getChartKind === 'function' ? deps.getChartKind() : '';
    const sc = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : '';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : '';
    const ua = m.kind === 'H' && ck === 'uhp' && typeof deps.getUhpAngle === 'function' ? round9(deps.getUhpAngle()) : 0;
    return `${m.kind}|${encode(m)}|${ck}|${sc}|${ec}|${ua}`;
  };
  const playPoseSig = (m) => {
    const base = playViewSig(m);
    if (m && m.kind === 'S' && m.st && Array.isArray(m.st.peircePan)) {
      return `${base}|${round9(m.st.peircePan[0])},${round9(m.st.peircePan[1])}`;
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
    const m = deps.getModel(), at = encode(m);
    if (wideW.at !== at) wideW = { at, by: new Map() };
    let W = wideW.by.get(cut) || null;
    if (!W && !kept) { W = weave(m, null, { ...deps.getWeaveOpts(), simple: false, CUT: cut, FADE0: cut - 0.1 }); wideW.by.set(cut, W); }
    return W;
  }

  const inRing = () => {
    const m = deps.getModel();
    return !!m && m.kind === 'E' && deps.isFrieze(m)
      && typeof deps.activeEuclidChart === 'function' && deps.activeEuclidChart() === 'ring';
  };

  const goSpeed = () => {
    const m = deps.getModel();
    const chartKind = deps.getChartKind();
    const sphereChart = deps.getSphereChart();
    const fluidy = deps.isFluidy();
    const isRosette = deps.isRosette(m);
    return Math.abs(path.rate) * PLAY.V * (inRing() ? RING_KAPPA * PLAY.RING : 1) * (
      m && m.kind === 'H' && chartKind === 'uhp'
        ? PLAY.UHP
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
    const ck = playCacheKey(m, chartKey, uhpAngle);
    if (ck && prewarmCache.has(ck)) return cloneCachedPlayLine(prewarmCache.get(ck));
    const staticEntry = PLAY_CACHE[encode(m)];
    if (staticEntry && staticEntry.v === vSig) {
      if (m.kind === 'H') {
        const sub = chartKey === 'uhp' ? staticEntry.uhp : staticEntry.disc;
        if (sub && (chartKey !== 'uhp' || Math.abs((sub.ang || 0) - uhpAngle) < 1e-6)) {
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

  // Play's path (play-path.js): his note of Sun 6 Dec 2026, 18:41. The pace, the sense and, on a wallpaper, the
  // closed line Play takes; the page's own choice (goLine) stays as it was, and the path is laid over it.
  let path = PATH0;
  const pathCtx = (withDirs = true) => {
    const m = deps.getModel();
    if (!m || m.kind === 'B') return { kind: 'B' };
    const ctx = { kind: m.kind, uhp: m.kind === 'H' && deps.getChartKind() === 'uhp', rosette: !!deps.isRosette(m), frieze: m.kind === 'E' && !!deps.isFrieze(m) };
    if (withDirs && pathCan(ctx).dir) ctx.dirs = pathDirs();
    return ctx;
  };
  /** A wallpaper's closed lines by direction, both ways along each: [{ t: [x, y] of length 1, len }], as the picture stands. */
  function pathDirs() {
    const m = deps.getModel();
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
  const lineNow = (opts = null) => { const line = goLine(opts); return isOwnPath(path) ? line : applyPath(line, path, pathCtx()); };
  /** A hyperbolic line turned round: the same line, gone along the other way (play-path.js, applyPath). */
  const turnedRound = (line) => applyPath({ F: line.F, Fi: line.Fi || inv(line.F), len: line.len }, { rate: -1, dir: null }, { kind: 'H' });
  const getPath = () => ({ rate: path.rate, dir: path.dir });
  /** Set Play's path. A slide that goes on takes it at once: its pace now, its line when the picture is at rest. */
  function setPath(p, quiet = false) {
    const next = normPath(p);
    if (next.rate === path.rate && next.dir === path.dir) return false;
    // (what of a path changes the line itself: its sense, where the picture can be turned round, and on a wallpaper
    // its direction. A pace alone is the same line gone along faster or slower.)
    const can = pathCan(pathCtx(false));
    const turned = can.reverse && (next.rate < 0) !== (path.rate < 0), aimed = can.dir && next.dir !== path.dir;
    path = next;
    // The line of a stop (a hyperbolic surface's) is kept: turned round where the path now goes the other way.
    // Until Wed 9 Dec 2026 any change of the path let it go, and so did every pace but the page's own (goOn): at
    // four times, or after the pace's slider had been touched, 433 set out another way at each press. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".
    if (lastStoppedLine && turned) lastStoppedLine = { ...lastStoppedLine, ...turnedRound(lastStoppedLine) };
    // (a heading the visitor has changed himself is no flip for the record of Play's headings)
    if (lastPlayHeading && (turned || aimed)) lastPlayHeading.dirDeg = null;
    const q = play && play.kind === 'go' ? play : held ? held.q : null;       // (a slide that waits takes it too)
    if (q) {
      if (!q.customV) q.v = goSpeed();
      const m = deps.getModel();
      if (m && m.kind === 'H' && q.F && q.len > 0 && !q.lead && !q.blend && !q.resync) {
        // (a hyperbolic slide that goes on keeps its line too: it looked for one anew at every change, which on 433
        // was another line as soon as a stop had told the picture from another tile)
        if (turned) {
          const r = turnedRound(q);
          q.F = r.F; q.Fi = r.Fi;
          q.dirDeg = computePlayDirDeg(q, m.kind);
          lapFrom(q);
        }
      } else {
        q.lap = null;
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
    const m = deps.getModel();
    const W = weaveNow(m);
    if (!W) return null;
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    return snapTo(F, linesOf(m, W, tiles, 3.2).filter((l) => { const c = W.classes[l.k]; return Math.abs((c.glide ? 2 * c.len : c.len) - len) < 1e-6; }));
  }

  const chartKeyFor = (m) => (m.kind === 'S' ? deps.getSphereChart() : m.kind === 'E' ? 'plane' : deps.getChartKind());

  function goLine(opts = null) {
    const m = deps.getModel();
    if (!m || m.kind === 'B') return null;
    const sphereChart = deps.getSphereChart(), chartKind = deps.getChartKind(), uhpAngle = deps.getUhpAngle();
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
    if (m.kind === 'H' && chartKind === 'uhp') {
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
    if (chartKind === 'uhp') {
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
    const m = deps.getModel();
    if (!m || m.kind === 'B') return true;
    return !!lookupCachedLine(m, chartKeyFor(m), deps.getUhpAngle(), playViewSig(m));
  }

  function prewarmPlay() {
    const m = deps.getModel();
    if (!m || m.kind === 'B' || hasWarmLine()) return false;
    return !!goLine();
  }

  function lapFrom(q) {
    const m = deps.getModel();
    q.lap = m && m.kind === 'H' && q.len > 0
      ? { alts: lapAlts(m), at: 0, next: q.len, miss: 0, len: q.len }
      : null;
  }

  function relap(q, by) {
    const m = deps.getModel();
    const lap = q.lap;
    lap.at += by;
    if (lap.at < lap.next) return;
    const period = lap.len || q.len;
    const { laps, into } = lapOf(lap.at, period);
    const Sinto = mul(q.F, mul(tx(into), q.Fi));
    const tryAlts = () => {
      const before = m.st.view;
      for (const alt of lap.alts) {
        if (restand(m, tidy(mul(Sinto, alt.view)), alt.root)) {
          const ps = deps.getPaneState();
          if (ps && ps.paneOn && ps.paneB) ps.setPaneB(mul(ps.paneB, mul(inv(before), m.st.view)));
          return true;
        }
      }
      return false;
    };
    let ok = tryAlts();
    if (!ok) { deps.settleAll(); ok = tryAlts(); }
    if (ok) {
      if (laps >= 2 && lap.miss > 0) lap.len = period * laps;
      lap.at = into;
      lap.next = lap.len || q.len;
      lap.miss = 0;
      q.laps += laps;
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
      const before = deps.getGone();
      ownStep({ S: mul(frame, inv(L.prev)) });
      deps.resetHome();
      if (deps.getGone() === before) {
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
  function preparedStep(q, m, by, ring) {
    if (!deps.deferPlay || q.coast || q.resync || q.blend || q.blocked) return null;
    const plan = q.plan;
    if (plan && plan.m === m && plan.F === q.F && plan.Fi === q.Fi && plan.t === q.t && plan.axis === q.axis &&
        plan.spin === q.spin && plan.pan === q.pan && plan.ring === ring && plan.dt === q.lastMs && plan.v === q.v) {
      const step = plan.steps.get(by);
      if (step) { q.prepared++; return step; }
    }
    if (!q.preparing) {
      q.preparing = true;
      deps.deferPlay(() => {
        q.preparing = false;
        if (play !== q || m !== deps.getModel() || q.coast || q.resync || q.blend || q.lead || q.blocked) return;
        const { F, Fi, t, axis, spin, pan, lastMs: dt, v } = q;
        const steps = new Map(), ring = inRing();
        const add = (ms) => {
          const d = (v * ms) / 1000;
          if (m.kind === 'H') {
            const S = mul(F, mul(tx(d), Fi));
            steps.set(d, { S, psu: so21StepToPSU(S) });
          } else if (m.kind === 'S' && !pan) {
            steps.set(d, { rotation: rodrigues(axis[0] * d, axis[1] * d, axis[2] * d) });
          } else if (spin) steps.set(d, { rotation: [Math.cos(d), Math.sin(d)] });
          else steps.set(d, { to: ring ? [(t[0] * d) / RING_KAPPA, 0] : [t[0] * d, t[1] * d] });
        };
        // Bound the preparation even for a synthetic clock with tiny intervals.
        for (let r = q.rise, i = 0; r < PLAY_RISE_MS && i < 80; r += dt, i++) add(slideTime(r + dt) - slideTime(r));
        add(dt);
        q.plan = { m, F, Fi, t, axis, spin, pan, ring, dt, v, steps };
      });
    }
    return null;
  }

  function playStep(q, by) {
    const m = deps.getModel();
    if (!m || m.kind === 'B') return false;
    const ring = m.kind === 'E' && inRing();
    const ready = q.kind === 'go' ? preparedStep(q, m, by, ring) : null;
    if (m.kind === 'S') {
      if (q.kind === 'go' && q.pan) deps.movePattern([0, 0], ready?.to || [q.t[0] * by, q.t[1] * by], true);
      else deps.turnPattern(q.kind === 'go' ? q.axis : q.p, by, false, false, ready?.rotation);
      return true;
    }
    if (m.kind === 'E') {
      if (q.kind === 'turn') deps.turnPattern(q.p, by, true);
      else if (q.spin) {
        const c = 0.5 * ROSETTE_CELL;
        const V = m.st.view;
        deps.turnPattern([V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1], by, true, false, ready?.rotation);
      } else {
        deps.movePattern([0, 0], ready?.to || (ring ? [(q.t[0] * by) / RING_KAPPA, 0] : [q.t[0] * by, q.t[1] * by]), true);
      }
      return true;
    }
    const before = deps.getGone();
    if (ready) {
      ownStep(ready);
      deps.resetHome();
      return deps.getGone() !== before;
    }
    let S = q.kind === 'turn'
      ? turnAbout(q.p, by)
      : q.kind === 'round'
        ? slideRound(q.X, by)
        : mul(q.F, mul(tx(by), q.Fi));
    if (q.coast) {
      S = mul(q.coast(q.rise), mul(inv(q.coast(q.rise - q.lastMs)), S));
      if (q.rise >= PLAY_RISE_MS) q.coast = null;
    }
    ownStep({ S });
    deps.resetHome();
    return deps.getGone() !== before;
  }

  function syncGo() {
    const b = deps.getGoBtn();
    if (!b) return;
    const m = deps.getModel();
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
    // (a slide that waits stops as one that goes does: its line is kept for the next press)
    if (held) { play = held.q; held = null; if (!play) { deps.address(); syncGo(); return; } }
    if (!play) return;
    const prevPlay = play;
    finishMotion(prevPlay);
    const m = deps.getModel();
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
          viewKey: vk,
          gone: deps.getGone().slice(),
          F: (prevPlay.lead?.prev || prevPlay.F).slice(),
          Fi: inv(prevPlay.lead?.prev || prevPlay.F),
          len: prevPlay.len || 0,
        };
      } else {
        lastStoppedLine = null;
      }
    } else {
      lastStoppedLine = null;
    }
    if (!deps.isInTick()) deps.panePush(false);
    deps.refreshPreview();
    deps.fluidMarkDirty();
    deps.markDirty2();
    deps.request();
    deps.address();
    syncGo();
  }

  function handOnPlay() {
    if (lastPlayHeading) lastPlayHeading.hadDrag = true;
    lastStoppedLine = null;
    if (!play) return;
    play.hadDrag = true;
    if (play.kind !== 'go') { stopPlay(); return; }
    const m = deps.getModel();
    if (m && m.kind === 'H') {
      // (the hand finds the slide on a line this far from the middle: ride asks, at each step the hand makes)
      if (!play.resync) { play.why = 'hand'; play.farWas = play.F && !play.lead ? lineAt(play.F, play.Fi).d : 0; }
      // The old target has moved. Drift out of its approach into the chart's own
      // upright slide while the hand is down. Release will choose from the new pose.
      if (play.lead && deps.getChartKind() === 'uhp') {
        play.coast = coasting(play);
        play.rise = 0;
        play.F = play.lead.F1; play.Fi = inv(play.F);
        play.lead = null;
      }
      play.blend = null;
      play._probeSkip = 0;
      play.lap = null;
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
    const up = [Math.sin(uhpAngle), Math.cos(uhpAngle), 0];
    const m = deps.getModel();
    let lead = chartKind === 'uhp' && len > 0 ? leadUpright(lineF, up) : null;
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
      const ms = Math.max(PLAY_RISE_MS, approachTime(lead, q.v / (PLAY.V * PLAY.UHP)));
      q.F = F0; q.Fi = inv(F0); q.lead = { ...lead, F0, ms, prev: F0, coast, endInv, e: 0, t: 0 };
      q.rise = 0;
      q.lap = null;
    } else {
      if (lead) { q.F = lead.F1; q.Fi = inv(lead.F1); }
      if (!len && chartKind === 'uhp' && cusped(m.st) && cuspDepth(m) > UPRIGHT.DEEP) {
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

  function startBlend(q, target, dNow = cuspDepth(deps.getModel())) {
    if (!q || !target || !target.F) return false;
    const m = deps.getModel();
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
    let dur = 520;
    if (cusped(m.st) && Number.isFinite(dNow)) {
      let bestDur = 90;
      let bestMax = Infinity;
      for (const candDur of [520, 380, 260, 150, 90]) {
        const peak = probeBlendCusp(m, F0r.F, F1r.F, candDur, q.v);
        if (peak < CUSP_DEPTH_MAX - 0.008) { bestDur = candDur; bestMax = peak; break; }
        if (peak < bestMax) { bestMax = peak; bestDur = candDur; }
      }
      dur = bestDur;
    }
    q.blend = { F0: F0r.F, F0i: F0r.Fi, F1: F1r.F, F1i: F1r.Fi, len: target.len, t: 0, dur };
    q.lap = null;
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
    const before = deps.getGone();
    ownStep({ S });
    deps.resetHome();
    if (deps.getGone() === before) {
      const S1 = blendStepMatrix(B, 1, by * 0.5);
      if (S1) {
        ownStep({ S: S1 });
        deps.resetHome();
        if (deps.getGone() !== before) {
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
    if (own || !q || q.kind !== 'go' || !q.F || q.lead || !(q.len > 0) || q.why !== 'hand' || q.slipped || !S) return;
    const m = deps.getModel();
    if (!m || m.kind !== 'H' || deps.getChartKind() === 'uhp') return;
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
    const m = deps.getModel();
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
    if (!seen()) { if (play && play.kind === 'go' && !deps.isDecomposing()) waitNow(); return; }
    if (!held) return;
    const h = held;
    held = null;
    if (!h.q) { goOn(true, h.until, h.speed); return; }
    play = h.q;
    play.rise = 0; play.coast = null; play.lastS = null;                      // (it stood still: it takes up its pace as any start does)
    watchMotion(play, 'start', deps.getChartKind() === 'uhp' ? deps.getUhpAngle() : 0);
    syncGo();
    deps.request();
  }

  /**
   * Play as it was asked for (asked), taken up again after a change of the page: another surface, another chart, an
   * address that says play=1. It goes on at once where the pattern is in sight, and waits for it where it is not.
   * Says whether it goes.
   */
  function takeUp({ until = Infinity, speed = 0 } = {}) {
    if (deps.isStill() || deps.isDecomposing() || !deps.getModel()) return false;
    if (seen()) return goOn(true, until, speed);
    held = { q: null, until, speed };
    syncGo();
    return false;
  }

  const canPlay = () => !deps.isStill() && seen();

  function setPrintPaused(on, time) {
    if (printPaused === !!on && (!on || time === undefined)) return;
    printPaused = !!on;
    deps.onPrintPause?.(printPaused, time);
  }

  // Only the button (including Enter) and Space call this. A link and
  // automatic restarts also use goOn, but have no hand on the control.
  function toggleByHand() {
    const was = isOn();                                                       // (on, and waiting for the pattern to be in sight, too)
    goOn();
    if (was !== isOn()) deps.getSkipLog()?.recordPlayControl?.();
  }

  // Sat 12 Dec, 16:25 and 17:24. Space stops the ride first, like Pause.
  // Once at rest it can hold the animation too. Only Play starts them again.
  function pausePattern() {
    if (!canPlay()) return;
    if (play) {
      if (play.kind === 'go') toggleByHand();
      else {
        stopPlay();
        const sl = deps.getSkipLog();
        sl?.recordAction('play-gen');
        sl?.recordPlayControl?.();
      }
      return;
    }
    if (printPaused || !deps.isAnimatedPrint?.()) return;
    setPrintPaused(true);
    deps.address();
    deps.getSkipLog()?.recordEvent?.('print-pause', { to: 'on' });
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
    const m = deps.getModel();
    if (!canPlay()) return false;
    const startedAt = performance.now();
    setPrintPaused(false);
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
    const goneNow = deps.getGone();
    if (
      m.kind === 'H'
      && lastStoppedLine
      && lastStoppedLine.viewKey === stopVk
      && lastStoppedLine.gone.every((v, i) => v === goneNow[i])
      && !(lastPlayHeading && lastPlayHeading.hadDrag)
    ) {
      line = {
        F: lastStoppedLine.F.slice(),
        Fi: lastStoppedLine.Fi.slice(),
        len: lastStoppedLine.len,
      };
    }
    lastStoppedLine = null;
    if (!line) line = lineNow() || (m.kind === 'H' ? { F: I3.slice(), Fi: I3.slice(), len: 0 } : { t: [-1, 0], len: 0 });
    const chartKind = deps.getChartKind();
    const uhpAngle = deps.getUhpAngle();
    if (m.kind === 'H' && chartKind !== 'uhp' && cusped(m.st) && line.F) {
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
      len: line.len,
      done: 0,
      until: until > 0 ? until : Infinity,
      rise: 0,
      prepared: 0,
      v: customV ? speed : goSpeed(),
      customV,
      at: encode(m),
      lead: null,
      blend: null,
      lap: null,
      laps: 0,
      resync: false,
      blocked: 0,
    };
    if (m.kind === 'H') applyUhpLeadToPlay(play, line.F, line.len, chartKind, uhpAngle);
    watchMotion(play, 'start', chartKind === 'uhp' ? uhpAngle : 0);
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
      at: encode(deps.getModel()),
    };
    syncGo();
    deps.request();
    return true;
  }

  function stepPlay(t, dtMs = NaN) {
    const q = play;
    if (!q) return false;
    if (!deps.isShown2() || deps.isDecomposing()) { if (q.kind === 'go' && !deps.isDecomposing()) waitNow(); else stopPlay(); return false; }
    const m = deps.getModel();
    const curAt = encode(m);
    const disc = deps.getDisc();
    const chartKind = deps.getChartKind();
    const uhpAngle = deps.getUhpAngle();
    if (q.kind !== 'go') {
      if (q.at !== curAt) { stopPlay(); return false; }
    } else {
      if (q.at !== curAt) {
        q.at = curAt;
        q.lap = null;
        q.resync = true;
        q.why = 'numbers';                                                   // (another surface: its lines are other lines)
      }
      // A short drag can finish while the old approach is still braking. Finish
      // that change of velocity before starting another from the new location.
      if (q.resync && !(q.coast && q.why === 'hand') && !(deps.getSlideUntil() > performance.now()) && !(disc && disc.hasHand()) && !(disc && disc.moving())) {
        q.resync = false;
        const why = q.why || 'numbers';
        if (why === 'hand' || why === 'descent') {
          finishMotion(q);
          watchMotion(q, why, chartKind === 'uhp' ? uhpAngle : 0, q.motion.last());
        }
        q.why = null;
        q.blend = null;
        // His note of Mon 7 Dec 2026, 19:46: "the thing was rotating, but I just zoomed in, zoomed out, and then
        // changed directions. That was unexpected." A hand that had moved the picture made the slide choose its line
        // anew, from nothing. In the disc and in Klein's disc it now stays on the line it was on, which rode along
        // with the picture (ride), unless the hand carried that line far from the middle and it slipped (play-keep.js).
        const flat = m.kind === 'H' && chartKind !== 'uhp';
        const rode = flat && why === 'hand' && !q.slipped && !q.lead && q.len > 0 ? refoot(q.F) : null;
        // (held to the pattern's own line where the carried one lies: a line carried along a long slide is known
        // less and less well. Where the page finds no such line, the carried one is taken as it is)
        const kept = rode ? (lineAlong(rode.F, q.len) || rode) : null;
        q.slipped = false;
        let line = kept ? null : lineNow();
        // (a line chosen anew goes the way the picture was going; one the path has just turned about goes as the
        // path says. In the half-plane the lead heads a closed line upward, and an open
        // descent must come down the cusp even if the picture had been heading up it)
        if (why !== 'path' && chartKind !== 'uhp') line = inSenseOf(line, q.F);
        const cand = kept ? { F: kept.F, Fi: kept.Fi, len: q.len } : line;
        let blended = false;
        if (flat && !q.lead && cusped(m.st) && cand && cand.F) {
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
          q.off = kept.off >= 0 ? kept.off : -1;                              // (how far the carried line was from the pattern's; -1: none was found to hold it to)
          lapFrom(q);
        } else if (!blended && line) {
          q.anew = (q.anew || 0) + 1;
          q.F = line.F; q.Fi = line.Fi; q.t = line.t; q.axis = line.axis; q.spin = !!line.spin; q.pan = !!line.pan; q.len = line.len;
          if (m.kind === 'H') applyUhpLeadToPlay(q, line.F, line.len, chartKind, uhpAngle, why === 'hand' || why === 'descent');
        }
      }
    }
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 1000 / 60;
    if (q.kind === 'go') {
      carryPlay(q);
      q.lastMs = dt;
      if (q.lead) { stepLead(q, dt); measureMotion(q, dt, true); return true; }
      let stride = dt;
      if (q.rise < PLAY_RISE_MS) {
        stride = slideTime(q.rise + dt) - slideTime(q.rise);
        q.rise += dt;
      }
      const by = Math.min((q.v * stride) / 1000, q.until - q.done);
      if (!(by > 0)) { stopPlay(); return false; }
      if (m.kind === 'H' && chartKind !== 'uhp' && !q.blend && q.F && cusped(m.st)) {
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
        if (m.kind === 'H' && q.F && ++q.blocked <= 8) {
          const safe = cusped(m.st) ? pickCuspSafeLine(m, q.F) : null;
          if (safe && startBlend(q, safe, cuspDepth(m))) {
            if (q.blend ? stepBlend(q, dt, by * 0.5) : playStep(q, by * 0.5)) {
              recovered = true;
            }
          }
          if (!recovered) {
            const axisPt = unitPt([q.F[2], q.F[5], q.F[8]]);
            const dAxis = dist(ORIGIN, axisPt);
            if (dAxis > 0.02) {
              const pull = straightStep(ORIGIN, axisPt, ORIGIN);
              if (pull && pull.d > 0) {
                const before = deps.getGone();
                ownStep(partStep(pull, Math.min(pull.d, by)));
                deps.resetHome();
                if (deps.getGone() !== before) { recovered = true; q.lap = null; q.resync = true; q.why = 'blocked'; }
              }
            }
          }
          if (!recovered) {
            const freshLine = (chartKind === 'uhp' && cusped(m.st) && uhpHighCuspLine(m, uhpAngle, true)) || lineNow();
            if (freshLine && freshLine.F) {
              q.F = freshLine.F; q.Fi = freshLine.Fi; q.len = freshLine.len; q.lap = null;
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
      if (q.descent && !q.resync && cuspDepth(m) <= UPRIGHT.DEEP - 0.25) {
        q.descent = false;
        q.resync = true;
        q.why = 'descent';
      }
      if (q.lap) relap(q, by);
      if (m.kind === 'S' && q.len > 0 && q.done >= (q.laps + 1) * q.len) {
        q.laps = Math.floor(q.done / q.len);
        orthonormalize3(m.st.view);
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
      }
      if (q.axis || (q.t && !q.pan)) q.viewWas = m.st.view.slice();
      if (q.done >= q.until) { stopPlay(); return false; }
      if (!(Math.abs(deps.getGone()[8]) < 1e9)) deps.resetGone();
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
    pausePattern, setPrintPaused, isPrintPaused: () => printPaused,
    clearPlay: () => { play = null; held = null; lastStoppedLine = null; },
    /** Play is on: it goes, or it waits for the pattern to be in sight. */
    isOn,
    isWaiting: () => !!held,
    asked,
    sightChanged,
    takeUp,
    refreshSpeed: () => {
      const q = play && play.kind === 'go' ? play : held ? held.q : null;
      if (q && !q.customV) q.v = goSpeed();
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
      dirDeg: computePlayDirDeg(play, deps.getModel()?.kind),
      spin: !!play.spin,
      pan: !!play.pan,
      F: play.kind === 'go' && play.F ? play.F.slice() : null,
      axis: play.axis ? play.axis.slice() : null,
      t: play.t ? play.t.slice() : null,
      resync: !!play.resync,
      blocked: play.blocked || 0,
      avoiding: !!play.blend,
      // (under a hand: how often the slide stayed on its line, how often a line was chosen anew, and how many of the
      // hand's steps the line rode along with)
      kept: play.kept || 0,
      anew: play.anew || 0,
      rode: play.rode || 0,
      slipped: !!play.slipped,
      off: play.off === undefined ? null : play.off,                        // (the last line kept: how far the carried one was from the pattern's own; -1 if none was found)
      lap: play.lap ? { at: play.lap.at, next: play.lap.next, miss: play.lap.miss } : null,
    } : null),
    goLine,
    getPath,
    setPath,
    pathCan: () => pathCan(pathCtx(false)),
    pathTicks: () => dirTicks(pathDirs()),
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
