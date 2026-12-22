// unfold-eye-way.js — the eye's way over the pattern as it opens, in EYE_STEPS steps: from the frame of the tile to the
// frame of every copy, never nearer than a step before. Pure: no DOM, no WebGL.

import { clamp01 } from './unfold-scene.js';

export const EYE_PACE = 2.2, EYE_STEPS = 240, EYE_START = 0.015;

export function finalizeEyeWay(eye, F0, F1) {
  const dc = [F1.c[0] - F0.c[0], F1.c[1] - F0.c[1], F1.c[2] - F0.c[2]], dl = Math.hypot(dc[0], dc[1], dc[2]);
  const dr = Math.max(F1.r, F0.r + dl) - F0.r, rho = (F0.r + dr) / F0.r;
  eye.F0 = F0; eye.dc = dc; eye.dr = dr; eye.rho = rho;
  return { dl, dr, rho, A: dl * dl - dr * dr, lg: Math.log(rho) };
}

/**
 * The eye's way over the pattern, step by step (eyeWayOut, for the flat surfaces and the open ones, and the sphere's): at
 * each of the scrubber's EYE_STEPS places, the least sphere of the eye's family (eye.F0 grown along eye.dc by eye.dr)
 * that holds every point at(u) puts in buf ([x, y, z, …]: at returns how many numbers it put), and never a smaller
 * one than the step before's. Fills eye.g from 1 to EYE_STEPS; A and lg as finalizeEyeWay gives them. -> eye
 */
export function growEyeWay(eye, at, buf, A, lg) {
  const { dc, dr, rho, g } = eye, c0 = eye.F0.c, r0 = eye.F0.r;
  for (let i = 1; i <= EYE_STEPS; i++) {
    const m = at(i / EYE_STEPS);
    let x = 0;
    for (let o = 0; o < m; o += 3) {
      const px = buf[o] - c0[0], py = buf[o + 1] - c0[1], pz = buf[o + 2] - c0[2], C = px * px + py * py + pz * pz - r0 * r0;
      if (C <= 0) continue;
      const B = px * dc[0] + py * dc[1] + pz * dc[2] + r0 * dr, den = B + Math.sqrt(Math.max(0, B * B - A * C)), q = den > 0 ? C / den : 1;
      if (q > x) x = q;
    }
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  return eye;
}

/**
 * The eye's way over a flat pattern: out of the tile's frame, as the scene is mapped now, into the frame of every copy
 * made. at, buf: the points every copy out at u is framed by (growEyeWay).
 */
export function eyeWayOut(scene, place, k, frameIn, at, buf) {
  const F0 = frameIn(place, scene.pos, scene.n, k), F1 = frameIn(place, buf, at(1) / 3, k);
  const eye = { scene, k, F0: null, dc: null, dr: 0, rho: 1, g: new Float32Array(EYE_STEPS + 1) };
  const { dr, A, lg } = finalizeEyeWay(eye, F0, F1);
  return dr > 1e-9 * F0.r ? smoothEyeWay(growEyeWay(eye, at, buf, A, lg)) : eye;
}

export function smoothEyeWay(eye) {
  const g = eye.g, raw = Float32Array.from(g);
  for (let i = EYE_STEPS - 1; i >= 0; i--) g[i] = Math.max(g[i], g[i + 1] - EYE_PACE / EYE_STEPS);
  let M = 0;
  for (let i = 1; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; M = Math.max(M, (raw[i] * (u + EYE_START)) / (u * u)); }
  for (let i = 0; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; g[i] = Math.min(g[i], (M * u * u) / (u + EYE_START)); }
  eye.pace = M;
  return eye;
}

const eyes = new WeakMap();
/** The eye's way as `make` finds it, make(scene, place, k, frameIn), kept for its place: found anew for another scene, or another room (pad). */
export function eyeWayFrom(make, scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const eye = make(scene, place, k, frameIn);
  eyes.set(place, eye);
  return eye;
}

export function evalEyeFrame(E, place, u) {
  const x = clamp01(u) * EYE_STEPS, i = Math.min(EYE_STEPS - 1, Math.floor(x));
  const g = E.g[i] + (E.g[i + 1] - E.g[i]) * (x - i);
  if (!(g > 0)) return E.F0.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(E.F0.c), r: E.F0.r * E.k * place.sc };
  const lam = E.rho > 1 + 1e-9 ? (Math.pow(E.rho, g) - 1) / (E.rho - 1) : g;
  return { c: place.toWorld([E.F0.c[0] + lam * E.dc[0], E.F0.c[1] + lam * E.dc[1], E.F0.c[2] + lam * E.dc[2]]), r: (E.F0.r + lam * E.dr) * E.k * place.sc };
}
