// Keeps a picture inside its time. A graphics card that cannot keep up gets fewer pixels to fill. It does not get them
// back by itself, for a picture that changes its size in motion shows it.
const scales = [1, 0.85, 0.7, 0.55];
const spared = 1.5; // so many late pictures a second are let pass
const enough = 8; // and when that many more have come, the size changes

export function governor() {
  let at = 0;
  let late = 0;
  let took; // ms, the last picture that could be timed: not every one can
  return {
    /** Device pixels, as a part of those that the screen has. */
    scale: () => scales[at],
    /** Tell of each picture, at so many a second. The answer is whether the size has to change. */
    observe({ cause, work }, rate) {
      // Only what came late counts. A card with little to do slows down, and then its times say nothing. One that is far
      // behind holds up the browser too, and then the browser gets the blame.
      took = work.ms ?? took;
      const slow = cause === 'gpu' || (!!cause && took > 900 / rate);
      late = Math.max(0, late + +slow - spared / rate);
      if (late < enough || at === scales.length - 1) return false;
      at++;
      late = 0;
      took = undefined;
      return true;
    },
    /** Another screen, or a press on the counter: begin again at the full size. The answer is whether that changes it. */
    clear() {
      const changed = at > 0;
      at = late = 0;
      took = undefined;
      return changed;
    },
  };
}
