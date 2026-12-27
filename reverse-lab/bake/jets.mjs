// jets.mjs — how the app's jets push, as numbers of harmonics. The jets that blow stand in bake/scene.json (dump.mjs), with what each gives at every sixtieth of a second.
//
// Units: radians and seconds, and the flow as it is seen on his chart (the chart's pace is in it). Where V is the flow that the jets that blow make and W the wind, the app has
//     dV/dt + (W · ∇) V + ∇p = push(t) − κ V,   W = V + (what the others catch),   κ about 1.5 a second (velFade .986 at the page's viscosity).
import { readFileSync } from 'node:fs';
import { sht } from './sht.mjs';

export const scene = (path = new URL('./scene.json', import.meta.url)) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The push of the jets that blow: { at(t, out) } gives the numbers of its stream at the time t (seconds; a flow gains so much of it in a second). `wide`: the
 * jets' radius times so much. parts: one pattern for each jet's push along itself and one for its push to its side, and how strong each is through the period.
 */
export function pushOf(data, S, { wide = 1 } = {}) {
  const { jets, radius, pace, period } = data, fine = sht(S.L, { nlat: 220, nlon: 220 }), r = radius * wide, blow = jets.filter((j) => !j.back), parts = [];
  for (const j of blow) for (const [dirs, c] of [[j.ahead, 0], [j.side, 1]]) {
    const vt = fine.scratch(), vf = fine.scratch();
    for (let i = 0; i < fine.size; i++) {
      const d = fine.place(i), row = Math.floor(i / fine.nlon), s = fine.sin[row], z = d[2], cf = d[0] / s, sf = d[1] / s; let v = null;
      j.copies.forEach((p, k) => { const e = (d[0] - p[0]) ** 2 + (d[1] - p[1]) ** 2 + (d[2] - p[2]) ** 2, x = e / (r * r); if (x > 20) return; const g = Math.exp(-x), q = dirs[k], o = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; v ||= [0, 0, 0]; for (let u = 0; u < 3; u++) v[u] += g * (q[u] - o * d[u]); });
      if (v) { vt[i] = v[0] * z * cf + v[1] * z * sf - v[2] * s; vf[i] = -v[0] * sf + v[1] * cf; }
    }
    // (the push is given a sixtieth of a second at a time, in the engine's own units)
    parts.push({ a: fine.turnOf(vt, vf), by: Float64Array.from(j.push, (q) => 60 * pace * q[c]) });
  }
  const N = parts[0].by.length;
  return { parts, at(t, out = S.zero()) { out.fill(0); const x = (((t / period) % 1) + 1) % 1 * N, i = Math.floor(x), f = x - i; for (const { a, by } of parts) { const k = (1 - f) * by[i % N] + f * by[(i + 1) % N]; for (let q = 0; q < out.length; q++) out[q] += k * a[q]; } return out; } };
}
