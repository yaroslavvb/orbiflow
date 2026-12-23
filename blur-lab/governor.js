// Keeps a picture inside its time. A graphics card that cannot keep up gets fewer pixels to fill. It does not get them
// back by itself, for a picture that changes its size in motion shows it.
const scales = [1, 0.85, 0.7, 0.55, 0.42];

export function governor() {
  let at = 0;
  let late = 0;
  return {
    /** Device pixels, as a part of those that the screen has. */
    scale: () => scales[at],
    /** Tell of each picture. The answer is whether the size has to change. */
    observe({ cause }) {
      // Only what came late counts. A card with little to do slows down, and then its times say nothing.
      late = Math.max(0, late + (cause === 'gpu' ? 1 : -0.1));
      if (late < 12 || at === scales.length - 1) return false;
      at++;
      late = 0;
      return true;
    },
    /** Another screen or surface: begin again at the full size. The answer is whether that changes it. */
    clear() {
      const changed = at > 0;
      at = late = 0;
      return changed;
    },
  };
}
