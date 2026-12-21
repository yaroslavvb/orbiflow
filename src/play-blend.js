// play-blend.js — a slide bent from one line into another: the picture's velocity goes from the one line's to the other's
// while it slides on, and the slide is then on the new line.

import { refoot, flowAt, lineAt } from './play-keep.js';
import { inv, mul, tidy, rot, frameAt, ORIGIN } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth, placed, CUSP_DEPTH_MAX } from './model.js';
import { snapGeoPose, stepAndSettleProbe, restoreGeoPose } from './play-cusp.js';

const JX = [0, 0, 1, 0, 0, 0, 1, 0, 0];

function frameGen(F, Fi = inv(F)) {
  return mul(F, mul(JX, Fi));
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

export function createPlayBlend({ deps, ownStep, lapFrom }) {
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

  return { startBlend, stepBlend };
}
