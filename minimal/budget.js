// Change the number of instants without shortening the physical shutter.
// Simulation sizes stay fixed for the lifetime of a field.
export const budgets = [
  { samples:24, dpr:2.5, resolution:160, dyeSize:640, iterations:14 },
  { samples:12, dpr:2.5, resolution:160, dyeSize:640, iterations:14 },
  { samples: 6, dpr:2.5, resolution:128, dyeSize:512, iterations:12 },
];

export function governor(compact) {
  const start = compact ? 1 : 0;
  let level = start, frames = 0, losses = 0;
  return {
    get level() { return level; },
    get budget() { return budgets[level]; },
    observe(frame) {
      if (frame.exposure.samples < 2) return;
      losses += frame.lost || 0;
      if (++frames < 90) return;
      if (losses > 5) level = Math.min(level+1,budgets.length-1);
      else if (!losses) level = Math.max(level-1,start);
      frames = losses = 0;
    },
  };
}
