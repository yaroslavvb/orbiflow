// play-blend.js — a slide bent from one line into another: the picture's velocity goes from the one line's to the other's
// while it slides on, and the slide is then on the new line.

import { refoot, cosApart, lineAt } from './play-keep.js';
import { inv, mul, tidy, rot, frameAt, ORIGIN } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth, placed, CUSP_DEPTH_MAX } from './model.js';
import { snapGeoPose, stepAndSettleProbe, restoreGeoPose } from './play-cusp.js';
import { wrapPi } from './gl-math.js';

const JX = [0, 0, 1, 0, 0, 0, 1, 0, 0];

function frameGen(F, Fi = inv(F)) {
  return mul(F, mul(JX, Fi));
}

/** From rest to rest: 0 at u = 0, 1 at u = 1 and after. */
export const smooth = (u) => (u >= 1 ? 1 : u * u * (3 - 2 * u));

/** A line's frame at the foot of the middle on it, or as it is where that cannot be told (play-keep.js, refoot). */
const footed = (line) => refoot(line.F) || { F: line.F, Fi: line.Fi || inv(line.F) };

/** Both lines of a blend ride along with a step of the picture. */
export function rideAlong(B, S) {
  const r0 = refoot(mul(S, B.F0)); if (r0) { B.F0 = r0.F; B.F0i = r0.Fi; }
  const r1 = refoot(mul(S, B.F1)); if (r1) { B.F1 = r1.F; B.F1i = r1.Fi; }
}

export function expmSO21(M) {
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
    const dAng = wrapPi(ang1 - ang0);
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
  // (as fast as a line through the middle, by which the pace is told while it bends. At the two lines' own speeds there, the cosh of how far off they lie, the picture leapt ahead as the bend began and back as it ended: by a cusp, past
  // 16 times, from 1.7 to 6.6 px a frame. Until Sun 27 Dec 2026)
  const vr = Math.hypot(A[2], A[5]);
  if (vr > 1e-9) for (let i = 0; i < 9; i++) A[i] /= vr;
  return A;
}

function blendStepMatrix(B, e, by) {
  const A = blendGenerator(B, e);
  if (!A.every(Number.isFinite)) return null;
  const M = new Array(9);
  for (let i = 0; i < 9; i++) M[i] = by * A[i];
  return expmSO21(M);
}

function probeBlendCusp(m, F0, F1, dur, v) {
  if (!m || m.kind !== 'H' || !m.geo || !cusped(m.st)) return -Infinity;
  const from = footed({ F: F0 }), to = footed({ F: F1 }), B = { F0: from.F, F0i: from.Fi, F1: to.F, F1i: to.Fi };
  const nSteps = Math.max(3, Math.ceil(dur / 35)), ds = ((v * dur) / 1000) / nSteps;
  const snap = snapGeoPose(m);
  let maxD = cuspDepth(m);
  try {
    for (let k = 1; k <= nSteps; k++) {
      const S = blendStepMatrix(B, smooth(k / nSteps), ds);
      if (!S || !S.every(Number.isFinite)) return Infinity;
      stepAndSettleProbe(m, S);
      if (!m.st.view.every(Number.isFinite) || !placed(m)) return Infinity;
      const dk = cuspDepth(m);
      if (dk > maxD) maxD = dk;
      rideAlong(B, S);
    }
  } finally {
    restoreGeoPose(m, snap);
  }
  return maxD;
}

function carryBlendFrames(B, q, S) {
  rideAlong(B, S);
  const A = blendGenerator(B, smooth(Math.min(1, B.t / B.dur)));
  const vr = Math.hypot(A[2], A[5]);
  if (vr > 1e-9) {
    q.F = frameAt(ORIGIN, [A[2] / vr, A[5] / vr, 0]);
    q.Fi = inv(q.F);
  }
}

/** How long the blend may take beside a cusp: the longest time that keeps out of it, or the one that goes least deep. */
function shallowTime(m, F0, F1, v, maxDur) {
  let best = Math.min(90, maxDur), least = Infinity;
  for (const dur of [520, 380, 260, 150, 90].filter((x) => x <= maxDur).concat(maxDur < 90 ? [maxDur] : [])) {
    const peak = probeBlendCusp(m, F0, F1, dur, v);
    if (peak < CUSP_DEPTH_MAX - 0.008) return dur;
    if (peak < least) { least = peak; best = dur; }
  }
  return best;
}

export function createPlayBlend({ deps, ownStep, lapFrom }) {
  function startBlend(q, target, dNow = cuspDepth(deps.page.view.m), maxDur = 520) {
    if (!q || !target || !target.F) return false;
    q.heads = false; q.named = target.named;                                 // (another way than the path's number stands for, and maybe than its name: play-carry.js, dirNow)
    const m = deps.page.view.m, from = q.F ? footed(q) : null, to = footed(target);
    // (there is no line to come from, or it is on that line already)
    if (!from || (cosApart(from, to) > 0.999 && Math.abs(lineAt(from.F, from.Fi).d - lineAt(to.F, to.Fi).d) < 0.02)) {
      q.F = to.F; q.Fi = to.Fi; q.len = target.len; q.blend = null; lapFrom(q);
      return true;
    }
    const dur = cusped(m.st) && Number.isFinite(dNow) ? shallowTime(m, from.F, to.F, q.v, maxDur) : maxDur;
    q.blend = { F0: from.F, F0i: from.Fi, F1: to.F, F1i: to.Fi, len: target.len, lockKind: target.lockKind || null, t: 0, dur };
    q.lap = null;
    q.anchor = null;
    return true;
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
    let S = blendStepMatrix(B, smooth(u), by), moved = !!S && ownStep({ S });
    if (S && !moved) {                                                       // (the page has refused it: half as far, along the new line)
      S = blendStepMatrix(B, 1, by * 0.5);
      moved = !!S && ownStep({ S });
    }
    if (!moved) { q.blend = null; return false; }
    carryBlendFrames(B, q, S);
    if (u >= 1) finishBlend(q, B);
    return true;
  }

  return { startBlend, stepBlend };
}
