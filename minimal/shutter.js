import { touch } from './compute.js';
import { clamp, range } from './math.js';

// The curve chooses instants, not the content of an exposure. Another one
// can change the spacing without changing cameras, layers or telemetry.
export function shutter(curve = (i, count) => (i + 0.5) / count) {
  let moves = [];
  function clear() {
    moves = [];
  }
  function record(end, at, duration) {
    const last = moves.at(-1)?.end;
    moves.push({ start: end - last < 100 ? last : end - duration, end, at });
  }
  function expose(current, now, ms, count) {
    moves = moves.filter((move) => move.end > now - ms);
    if (!moves.length) return [current];
    return range(count).map((i) => {
      const t = now - ms * (1 - curve(i, count));
      const move = moves.find(({ end }) => t < end);
      return move ? move.at(Math.max(0, (t - move.start) / (move.end - move.start))) : current;
    });
  }
  return { clear, record, expose };
}

// Only moving exposures adapt. Neither the shutter duration nor a live
// fluid grid changes when the timing account sees missing pictures.
export const maxSamples = touch ? 12 : 24;
export function sampling(limit = maxSamples) {
  let count = limit,
    frames = 0,
    losses = 0;
  return {
    choose(run, ms) {
      const n = run('shutter', { ms, suggested: count }, (w) => w.suggested);
      return Number.isFinite(n) ? clamp(Math.floor(n), 1, maxSamples) : count;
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
