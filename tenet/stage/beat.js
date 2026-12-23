// beat.js — which of the browser's frames get a picture: sixty a second on every screen, by Orbiflow's own rule. It counts the
// screen's refreshes, for WebKit, and so every browser on an iPad, gives a frame the time at which it began with it, and that may be late.
import { begunLate } from '../../src/rhythm.js';
import { createMotionPacer } from '../../src/vendor/motion/motion-60hz.js';

/** @param {{ late?: boolean, most?: number }} o  whether the browser is of that kind; the fastest that its screen can be (an iPad: 120 a second) */
export function createBeat({ late = begunLate(), most = late && navigator.maxTouchPoints > 1 ? 120 : Infinity } = {}) {
  const pacer = createMotionPacer({ late });
  let at = 0; // how far the refreshes had gone on by the last picture, in milliseconds
  pacer.stepUp(() => true, most); pacer.probeDisplayHz();
  return {
    /** How many milliseconds after the last picture the one of this frame comes; 0 where the frame gets none. */
    next(t) {
      const { draw, gap, nominalMs } = pacer.step(t), before = at;
      if (!draw) return 0;
      at = pacer.placeOf.gone;
      return before ? at - before : gap * nominalMs;
    },
    /** Nothing moved for a while: the pictures begin anew. */
    rest() { at = 0; pacer.resetCadence(); },
  };
}
