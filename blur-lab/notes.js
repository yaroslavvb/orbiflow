// The best rate that each screen has shown. A page that misses every second refresh looks like a screen of 60 Hz, and
// only this tells the two apart.
const settle = 3000; // ms after a move to another screen, in which the rate may still be that of the one before

/** A name for the screen that the window is on. */
export const screenNow = () => screen.width + 'x' + screen.height;

export function bestRate(where = screenNow) {
  const best = {};
  let here;
  let since = 0;
  /** Tell of the rate now and then. The answer is the best one here so far. */
  return (hz, now) => {
    if (where() !== here) [here, since] = [where(), now];
    if (now - since > settle) best[here] = Math.max(best[here] ?? 0, hz);
    return Math.max(best[here] ?? 0, hz);
  };
}
