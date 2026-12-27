// water.mjs — the two-way flow of water, marched. The whirls ζ of the flow V that the jets that blow make are carried by the wind W, spread by its viscosity and braked by friction:
//     dζ/dt + W · ∇ζ = curl push(t) − κ ζ + ν ∇²ζ,      W(t) = V(t) + σ V(−t),
// where V(−t), what the others catch, is read from the film of the last period. After some periods the film no longer changes, if the friction is strong enough. `hold` pulls the
// flow towards its own film of a period ago by so much a second (Pyragas, 1992): the pull is nothing once the flow comes round, so what it settles on is a flow of water still.
import { mirrorSigns } from './sht.mjs';

/** How far apart two films are, of the size of the second (rms over the period, as speeds). */
export function apart(S, A, B) { let d = 0, n = 0; A.forEach((a, i) => { const b = B[i]; for (let k = 0; k < S.n; k++) { d += S.ll[k] * (a[k] - b[k]) ** 2; n += S.ll[k] * b[k] ** 2; } }); return Math.sqrt(d / n); }
export const speedOf = (S, film) => { let n = 0; for (const a of film) for (let k = 0; k < S.n; k++) n += S.ll[k] * a[k] ** 2; return Math.sqrt(n / film.length / (4 * Math.PI)); };
/** The wind of a film of V: at each of its moments. */
export function windOf(S, V) { const sg = mirrorSigns(S.list), N = V.length; return V.map((v, i) => { const o = V[(N - i) % N]; return v.map((x, k) => x + sg[k] * o[k]); }); }

/**
 * Marches from the film `V` (or from rest) for so many periods. steps: to a period. Gives { V, log }: V[i] the stream of the blown flow at the moment i / steps of the last period,
 * log: for each period how far its film is from the one before, and how fast the wind is.
 */
export function march(S, push, { kappa = 1.5, nu = 0.0006, steps = 360, periods = 5, period = 6, hold = 0, V = null, ramp = 0, onPeriod = null } = {}) {
  const { n, ll, size } = S, h = period / steps, sg = mirrorSigns(S.list), log = [], f = S.zero(), vt = S.scratch(), vf = S.scratch(), gt = S.scratch(), gf = S.scratch(), J = S.scratch(), j = S.zero();
  let film = V ? V.map((a) => Float64Array.from(a)) : Array.from({ length: steps }, () => S.zero()), z = film[0].map((x, k) => -ll[k] * x), W = S.zero(), Z = S.zero();
  const loss = Float64Array.from(ll, (l) => Math.exp(-(kappa + nu * l) * 0.5 * h));
  // (what is caught at the step s + e, e = 0, ½ or 1, from the film: the mirrored moment)
  const caught = (s, e, k) => { const x = steps - s - e, i = Math.floor(x), g = x - i; return sg[k] * ((1 - g) * film[i % steps][k] + g * film[(i + 1) % steps][k]); };
  const rate = (zz, s, e, out) => {
    for (let k = 0; k < n; k++) W[k] = -zz[k] / ll[k] + (log.length || V ? caught(s, e, k) : 0);
    S.flow(W, vt, vf); S.slope(zz, gt, gf); for (let i = 0; i < size; i++) J[i] = vt[i] * gt[i] + vf[i] * gf[i]; S.numbers(J, j);
    push.at((s + e) * h, f); const was = film[(s + (e > 0.5 ? 1 : 0)) % steps];
    for (let k = 0; k < n; k++) out[k] = -j[k] - ll[k] * f[k] + (hold && (log.length || V) ? hold * (-ll[k] * was[k] - zz[k]) : 0);
    return out;
  };
  const a = S.zero(), b = S.zero(), y = S.zero();
  for (let p = 0; p < periods; p++) {
    const next = [];
    for (let s = 0; s < steps; s++) {
      next.push(z.map((x, k) => -x / ll[k]));
      // the midpoint rule, friction and viscosity taken exactly
      rate(z, s, 0, a); for (let k = 0; k < n; k++) y[k] = loss[k] * (z[k] + 0.5 * h * a[k]); rate(y, s, 0.5, b); for (let k = 0; k < n; k++) z[k] = loss[k] * (loss[k] * z[k] + h * b[k]);
      if (s % 60 === 59) S.third(z);
    }
    const d = apart(S, next, film); film = next; log.push({ apart: d, speed: speedOf(S, windOf(S, film)) }); onPeriod?.(p, log[p]); if (!(log[p].speed < 50)) break;
  }
  return { V: film, log };
}
