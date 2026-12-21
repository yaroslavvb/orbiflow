// Infer the display interval from callbacks, including callbacks we
// intentionally skip. Pick an integer divider to avoid uneven cadence.
export function createMotionPacer() {
  let previous,
    next,
    hz = 60;
  const samples = [];
  return {
    resetCadence() {
      previous = next = undefined;
      samples.length = 0;
    },
    step(now) {
      const elapsed = now - previous;
      previous = now;
      if (elapsed > 3 && elapsed < 24) samples.push(elapsed);
      if (samples.length === 15) {
        const median = samples.sort((a, b) => a - b)[7];
        hz = Math.round(1000 / median);
        samples.length = 0;
      }
      const nominalMs = 1000 / hz,
        div = Math.max(1, Math.round(hz / 60));
      const draw = next == null || now >= next - 0.45 * nominalMs;
      if (draw) next = now + nominalMs * div;
      return { draw, nominalMs, hz, div, drawHz: hz / div };
    },
  };
}

// Count absent pictures, not the intentional waits on a fast display.
// Episodes and the one-second rate read the same events.
export function timing() {
  let skips = 0;
  const gaps = [];
  return {
    skips: () => skips,
    stamp(frame, previous, batch) {
      const { beat, now } = frame,
        { nominalMs, div, drawHz } = beat;
      frame.lost = 0;
      if (previous == null) gaps.length = 0;
      else {
        const clockMs = now - previous.now;
        const ticks = Math.max(0, Math.round(clockMs / nominalMs));
        frame.lost = Math.max(0, Math.round(ticks / div) - 1);
        batch.interval = Math.max(batch.interval, clockMs);
        batch.stood.ms += clockMs;
        batch.stood.by[Math.min(4, ticks)]++;
        if (frame.lost) {
          skips += frame.lost;
          gaps.push({ now, lost: frame.lost });
          if (!previous.lost) batch.runs++;
          if (batch.skipEvents.length < 12)
            batch.skipEvents.push({
              tRelMs: now - batch.first.now,
              cause: 'clock',
              clockMs,
              refreshes: frame.lost,
            });
        }
      }
      while (gaps.length && now - gaps[0].now >= 1000) gaps.shift();
      frame.skips = skips;
      frame.fps = frame.active
        ? Math.max(0, Math.round(drawHz) - gaps.reduce((n, g) => n + g.lost, 0))
        : null;
    },
  };
}
