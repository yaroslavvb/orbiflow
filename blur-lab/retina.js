// What an eye adds up over a tenth of a second.
//
// The screen shows one picture after another, each as long as the next one takes. An eye that rests gets them all on one
// place. One that follows the dot moves on under each of them, and that alone draws it out.
import { exp, move } from './flow.js';
import { askedOf } from './predict.js';

const seconds = 0.1;

/**
 * Give the retina the pictures one by one, the oldest first, and leave the sum on the board. `dot` is where the eye is
 * at the end, `second` the generator of the motion for a second, and `seen` gives the view after another motion. All
 * sides end at the same moment, and at the rate they ask for, also where the screen is slower.
 */
export function* retina(paint, { sides, hz, look, second, dot, moves, seen, aimed, lines }) {
  paint.clear();
  const { k, unit, lens } = look;
  for (const { shutter, curve, seam } of sides) {
    const rate = askedOf(shutter, hz);
    const n = Math.max(1, Math.round(seconds * rate));
    const now = second.map((x) => x / rate);
    const back = (steps) => move(k, exp(k, now, -steps), dot); // where the dot was so many pictures ago
    // While a picture stands the eye goes on to where the dot is in the next one.
    const way = (steps) => (moves ? back(steps).map((x, i) => (x - dot[i]) * unit * (i ? -1 : 1)) : [0, 0]);
    for (let i = n; i > 0; i--) {
      // The window goes with the eye, or the older pictures would not reach its edges.
      const [from, to] = [way(i), way(i - 1)];
      const middle = from.map((x, j) => (x + to[j]) / 2);
      const then = { ...look, lens: [lens[0] - middle[0], lens[1] - middle[1], lens[2]], pose: seen(exp(k, now, -i)) };
      const how = aimed(shutter, { now, dot: moves ? back(i) : dot, moves, curve, ahead: true });
      paint.sharp(then, lines, [how]);
      paint.expose(then, how, { seam: [0, 0, 0, 0], light: true });
      paint.add(look, ...[from, to].map((at) => at.map((x, j) => x - middle[j])), 1 / n, seam);
      yield;
    }
  }
  paint.sum();
}
