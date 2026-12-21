// A sampler chooses instants, not the content of an exposure. Custom curves
// can change the spacing here without changing cameras, layers or telemetry.
export const uniform = (i, count) => (i + 0.5) / count;

export function shutter(curve = uniform) {
  const moves = [];
  const clear = () => {
    moves.length = 0;
  };
  function record(end, at, duration) {
    const previous = moves.at(-1)?.end;
    const start = previous != null && end - previous < 100 ? previous : end - duration;
    moves.push({ start, end, at });
  }
  function expose(current, now, ms, count) {
    while (moves.length && moves[0].end <= now - ms) moves.shift();
    if (!ms || !moves.length) return [current];
    return Array.from({ length: count }, (_, i) => {
      const t = now - ms * (1 - curve(i, count));
      const segment = moves.find((move) => t < move.end);
      if (!segment) return current;
      const { start, end, at } = segment;
      return at(t <= start ? 0 : (t - start) / (end - start));
    });
  }
  return { clear, record, expose };
}

// Only moving exposures adapt. Neither the shutter duration nor a live
// fluid grid changes when the timing account sees missing pictures.
export const maxSamples = 24;
export function sampling(compact) {
  const limit = compact ? 12 : maxSamples;
  let count = limit,
    frames = 0,
    losses = 0;
  return {
    choose(run, ms) {
      const n = run('shutter', { ms, suggested: count }, (w) => w.suggested);
      return Number.isFinite(n) ? Math.max(1, Math.min(maxSamples, Math.floor(n))) : count;
    },
    observe({ exposure, lost }) {
      if (exposure.samples < 2) return;
      losses += lost;
      if (++frames < 90) return;
      if (losses > 5) count = Math.max(6, count / 2);
      else if (!losses) count = Math.min(limit, count * 2);
      frames = losses = 0;
    },
  };
}
