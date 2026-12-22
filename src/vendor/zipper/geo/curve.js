// curve.js — a cubic Bezier curve, read by arc length. The centre line of a tube.
//
//   const C = bezier([P0, P1, P2, P3]);
//   C.length                     its arc length
//   C.at(s) -> { p, t }          point and unit tangent at arc length s (clamped to 0 .. length)

const SAMPLES = 96;

function bez(P, u) {
  const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
  return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1], a * P[0][2] + b * P[1][2] + c * P[2][2] + d * P[3][2]];
}
function bezTan(P, u) {
  const v = 1 - u, a = 3 * v * v, b = 6 * v * u, c = 3 * u * u;
  const t = [0, 1, 2].map((k) => a * (P[1][k] - P[0][k]) + b * (P[2][k] - P[1][k]) + c * (P[3][k] - P[2][k]));
  const l = Math.hypot(t[0], t[1], t[2]) || 1;
  return [t[0] / l, t[1] / l, t[2] / l];
}

export function bezier(P) {
  const cum = [0];                      // cum[k]: the arc length at parameter k / SAMPLES
  let total = 0, prev = bez(P, 0);
  for (let k = 1; k <= SAMPLES; k++) {
    const q = bez(P, k / SAMPLES);
    total += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    cum.push(total);
    prev = q;
  }
  return {
    length: total,
    at(s) {
      s = Math.min(total, Math.max(0, s));
      let lo = 0, hi = SAMPLES;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
      const a = cum[lo], b = cum[hi], u = (lo + (b > a ? (s - a) / (b - a) : 0)) / SAMPLES;
      return { p: bez(P, u), t: bezTan(P, u) };
    },
  };
}
