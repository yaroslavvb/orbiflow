// Infer the display interval from all callbacks, even those that draw
// nothing. Pick an integer divider to avoid uneven cadence.
export function pacing() {
  let previous,
    drawn,
    next,
    hz = 60;
  const samples = [];
  return {
    // No time passes for the pattern while the page is hidden.
    rest() {
      previous = drawn = next = undefined;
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
      const draw = !(now < next - 0.45 * nominalMs);
      const dt = drawn ? Math.min(0.05, (now - drawn) / 1000) : 0;
      if (draw) {
        drawn = now;
        next = now + nominalMs * div;
      }
      return { draw, dt, nominalMs, hz, div, drawHz: hz / div };
    },
  };
}

// How long the previous picture stood, in milliseconds and in refreshes of
// the screen. Pictures are lost only beyond the divider's intended wait.
export function interval(previous, { now, beat }) {
  const ms = now - previous.now;
  const ticks = Math.max(0, Math.round(ms / beat.nominalMs));
  return { ms, ticks, lost: Math.max(0, Math.round(ticks / beat.div) - 1) };
}
