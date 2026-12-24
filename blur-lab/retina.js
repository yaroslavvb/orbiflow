// What an eye adds up over a tenth of a second.
//
// The screen shows one picture after another, each as long as the next one takes. An eye that rests gets them all on one
// place. One that follows the dot moves on under each of them, and that alone draws it out.
import { exp, move } from './flow.js';
import { rateOf } from './predict.js';

const seconds = 0.1;

/**
 * Give the retina the pictures one by one, the oldest first, and leave the sum on the board. `dot` is where the eye is
 * at the end, `second` the generator of the motion for a second, and `seen` gives the view after another motion.
 */
export function* retina(paint, { sides, hz, look, second, dot, moves, seen, aimed, lines }) {
  paint.clear();
  const { k, unit } = look;
  for (const { shutter, curve, seam } of sides) {
    const rate = rateOf(shutter, hz);
    const n = Math.max(1, Math.round(seconds * rate));
    const now = second.map((x) => x / rate);
    const back = (steps) => move(k, exp(k, now, -steps), dot); // where the dot was so many pictures ago
    // While a picture stands the eye goes on to where the dot is in the next one.
    const way = (steps) => (moves ? back(steps).map((x, i) => (x - dot[i]) * unit * (i ? -1 : 1)) : [0, 0]);
    for (let i = n - 1; i >= 0; i--) {
      const then = { ...look, pose: seen(exp(k, now, -i)) };
      const how = aimed(shutter, { now, dot: moves ? back(i) : dot, moves, curve, ahead: true });
      paint.sharp(then, lines, [how]);
      paint.expose(then, how, { seam: [0, 0, 0, 0], light: true });
      paint.add(look, way(i), way(i - 1), 1 / n, seam);
      yield;
    }
  }
  paint.sum();
}
