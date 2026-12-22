// play-motion.js — how evenly a stretch of Play went: each step is given to it, and it keeps the most of the pace, of the
// drift to the side, of the acceleration and of the jerk.
//
// The cadence meter sees the size of each step on the display. Play can lurch sideways even when
// perfectly on time. Measure the part of the motion Play itself gave the picture, excluding the
// hand. In H this is the shift of the chart's middle in its tangent plane (curvature units/s).
// Elsewhere measure the slide or turn in its native units/s. Differences belong at the midpoints
// between observations, including on displays whose frame intervals vary.
export function createPlayMotion(kind, v, angle = 0, previous = null) {
  const rightX = Math.cos(angle), rightY = -Math.sin(angle);
  let x = previous?.x ?? 0, y = previous?.y ?? 0, ax = previous?.ax ?? 0, ay = previous?.ay ?? 0;
  let lastDt = previous?.lastDt, lastSpan = previous?.lastSpan;
  let frames = 0, ms = 0, slidingMs = 0, maxSide = 0, maxSpeed = 0, maxAccel = 0, maxJerk = 0;
  return {
    summary: () => ({ kind, v, frames, ms, maxSide, maxSpeed, maxAccel, maxJerk }),
    last: () => ({ x, y, ax, ay, lastDt, lastSpan }),
    // 'S' is the step accepted by the page (never a difference of its re-centred tile coordinates).
    sample(dtMs, leading, S, distance = 0) {
      const dt = dtMs / 1000, r = S ? Math.hypot(S[2], S[5]) : 0;
      const k = r ? Math.asinh(r) / (r * dt) : 0;
      const vx = S ? S[2] * k : 0, vy = S ? S[5] * k : distance / dt;
      const span = ((lastDt ?? dt) + dt) / 2, elapsed = ((lastSpan ?? span) + span) / 2;
      const a = (vx - x) / span, b = (vy - y) / span;
      maxSide = Math.max(maxSide, Math.abs(rightX * vx + rightY * vy));
      maxSpeed = Math.max(maxSpeed, Math.hypot(vx, vy));
      maxAccel = Math.max(maxAccel, Math.hypot(a, b));
      maxJerk = Math.max(maxJerk, Math.hypot(a - ax, b - ay) / elapsed);
      x = vx; y = vy; ax = a; ay = b; lastDt = dt; lastSpan = span;
      frames++; ms += dtMs;
      if (!leading) slidingMs += dtMs;
      return slidingMs >= 500;
    },
  };
}
